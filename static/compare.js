// Compare: the frame seen against how it was, as when grading or retouching. View > Compare (or the picked layer's
// right-click menu) splits the canvas with a line you drag: one side shows the frame with the picked picture or clip
// as it was before its looks (its grade, curves, develop, LUT and every effect from the Effects section down; its
// place, mask and key stay as they are), the other as it is now; or one side shows a still. Grab a still keeps the
// frame as it shows now, so a grade can be matched to it later, as many stills as you like, kept with the project.
// The bar at the canvas's top left picks what to compare with, splits across or down, swaps the sides, grabs a still
// and ends it (Esc too). It is only a way of looking: nothing changes, and exports never show it. Agents use compare.
const Compare = (() => {
  // the sections whose settings are a layer's looks, not its place or shape
  const LOOK_GROUPS = new Set(['Effects', 'Light rays', '16 mm film', 'Pixel smear', 'Fluted glass', 'Adjust', 'Grade', 'Colour decision', 'Colour wheels', 'Develop', 'Curves',
    'Colour mixer', 'Healing', 'Local adjustments', 'Change one colour', 'Tone', 'Keep one colour', 'Vignette and LUT', 'Deflicker', 'Noise over time', 'Focus blur', 'Relight',
    'Halftone', 'Kaleidoscope', 'Smooth skin', 'Sharpen', 'Retro screen', 'Dither', 'Lens blur', 'Channel mixer', 'Selective colour', 'Photo filter', 'Hue curves', 'Pixel sort',
    'Slit-scan', 'Displace', 'Distort', 'Paint look']);
  let st = null, bar = null, cache = { key: null, c: null };
  const lookKeys = () => new Set([...GROUPS.filter(g => LOOK_GROUPS.has(g[0])).flatMap(g => g[1]), 'curves', 'lut', 'lutMix']);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  // the frame with layer L's looks set aside, drawn once for each moment and change
  function before(L) {
    const key = [time, hi, hist.length, L.id, S.w, S.h].join('|'); if (cache.key === key && cache.c) return cache.c;
    const c = cache.c && cache.c.width === S.w && cache.c.height === S.h ? cache.c : Object.assign(document.createElement('canvas'), { width: S.w, height: S.h });
    const ks = lookKeys(), saveP = {}, saveK = {};
    for (const k of ks) { if (k in L.p) { saveP[k] = L.p[k]; if (k in DEFAULTS) L.p[k] = DEFAULTS[k]; else delete L.p[k]; } if (L.keys[k]) { saveK[k] = L.keys[k]; delete L.keys[k]; } }
    const g = c.getContext('2d');
    try { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S.w, S.h); renderScene(g, time); }
    finally { for (const k of ks) { if (k in saveP) L.p[k] = saveP[k]; if (k in saveK) L.keys[k] = saveK[k]; } }
    cache = { key, c }; return c;
  }
  const stillImg = new Map();
  function stillOf(id) { const s = (S.stills || []).find(x => x.id === id); if (!s) return null; let im = stillImg.get(id); if (!im) { im = new Image(); im.onload = () => render(); im.src = s.src; stillImg.set(id, im); } return im.complete && im.naturalWidth ? im : null; }

  // ----- over the canvas -----
  (window.UI_MARKS ||= []).push((c, k) => {
    if (!st) return; const L = S.layers.find(l => l.id === st.layer);
    const src = st.what === 'before' ? (L ? before(L) : null) : stillOf(st.what); if (!src) return;
    const across = st.dir !== 'down', at = Math.max(0, Math.min(1, st.split)), cut = across ? S.w * at : S.h * at;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath();
    // the other side shows how it was: the left (or top), or the right (or bottom) when swapped
    if (across) st.swap ? c.rect(cut, 0, S.w - cut, S.h) : c.rect(0, 0, cut, S.h); else st.swap ? c.rect(0, cut, S.w, S.h - cut) : c.rect(0, 0, S.w, cut);
    c.clip(); c.drawImage(src, 0, 0, S.w, S.h); c.restore();
    // the line, a round grip on it, and tiny names on each side
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 2 * k; c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 4 * k; c.beginPath();
    if (across) { c.moveTo(cut, 0); c.lineTo(cut, S.h); } else { c.moveTo(0, cut); c.lineTo(S.w, cut); } c.stroke();
    const gx = across ? cut : S.w / 2, gy = across ? S.h / 2 : cut; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(gx, gy, 9 * k, 0, 2 * Math.PI); c.fill(); c.shadowBlur = 0;
    const was = st.what === 'before' ? 'Before' : ((S.stills || []).find(x => x.id === st.what)?.name || 'Still'), now = 'Now';
    const tag = (s, x, y, right) => { c.font = `600 ${11 * k}px Inter, sans-serif`; const w = c.measureText(s).width + 12 * k, h = 18 * k, x0 = right ? x - w : x;
      c.fillStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.roundRect(x0, y, w, h, 5 * k); c.fill(); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(s, x0 + 6 * k, y + h / 2); };
    const [a, b] = st.swap ? [now, was] : [was, now], m = 10 * k;
    if (across) { const y = S.h - 18 * k - m; tag(a, Math.max(m, cut - m), y, true); tag(b, Math.min(S.w - m, cut + m), y, false); } else { tag(a, m, Math.max(m, cut - m - 18 * k), false); tag(b, m, Math.min(S.h - 18 * k - m, cut + m), false); }
    c.restore();
  });
  // dragging the line
  const near = e => { const [px, py] = toCanvas(e), k = S.w / cv.getBoundingClientRect().width || 1; return st.dir !== 'down' ? Math.abs(px - S.w * st.split) < 14 * k : Math.abs(py - S.h * st.split) < 14 * k; };
  function down(e) { if (!st || e.button !== 0 || !near(e)) return; e.preventDefault(); e.stopImmediatePropagation();
    const move = ev => { const [px, py] = toCanvas(ev); st.split = Math.max(0, Math.min(1, st.dir !== 'down' ? px / S.w : py / S.h)); render(); };
    const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); };
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); }
  const hover = e => { if (st) cv.style.cursor = near(e) ? (st.dir !== 'down' ? 'ew-resize' : 'ns-resize') : ''; };

  // ----- the bar -----
  function drawBar() {
    if (!st) return; if (!bar) { bar = document.createElement('div'); bar.className = 'weave-bar cmp-bar'; document.body.appendChild(bar);
      bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a;
        if (a === 'done') stop(); else if (a === 'dir') { st.dir = st.dir === 'down' ? 'across' : 'down'; drawBar(); render(); } else if (a === 'swap') { st.swap = !st.swap; render(); }
        else if (a === 'grab') { const s = grab(); status(`Kept ${s.name}`); drawBar(); }
        else if (a === 'with') { const opts = [['before', 'Before its looks'], ...(S.stills || []).map(x => [x.id, x.name])];
          UI.menu(b, opts.map(([v, l]) => ({ label: l, check: st.what === v, act: () => { st.what = v; drawBar(); render(); } }))); } }); }
    const what = st.what === 'before' ? 'Before its looks' : ((S.stills || []).find(x => x.id === st.what)?.name || 'Still');
    bar.innerHTML = `<span>Compare with</span><button class="btn" data-a="with">${esc(what)}</button><button class="btn" data-a="dir">${st.dir === 'down' ? 'Split across' : 'Split down'}</button><button class="btn" data-a="swap">Swap sides</button><button class="btn" data-a="grab">Grab a still</button><button class="btn primary" data-a="done">Done</button>`;
    const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px';
  }
  const key = e => { if (st && e.key === 'Escape' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); e.stopPropagation(); stop(); } };
  function start(o = {}) {
    const L = o.layer != null ? S.layers.find(l => l.id === o.layer) : cur();
    const what = o.what || (L && ['image', 'video', 'adjust'].includes(L.type) ? 'before' : (S.stills || []).at(-1)?.id);
    if (!what) throw new Error('Pick a picture or clip to see it before its looks, or grab a still first');
    if (what === 'before' && !L) throw new Error('Pick the layer to see before its looks');
    if (what !== 'before' && !(S.stills || []).some(x => x.id === what)) throw new Error(`No still ${what}`);
    const was = !!st; st = { what, layer: L?.id ?? null, split: o.split ?? .5, dir: o.dir || 'across', swap: !!o.swap };
    if (!was) { cv.addEventListener('pointerdown', down, true); cv.addEventListener('pointermove', hover); addEventListener('keydown', key, true); }
    drawBar(); render(); return st;
  }
  function stop() { if (!st) return; st = null; cv.removeEventListener('pointerdown', down, true); cv.removeEventListener('pointermove', hover); removeEventListener('keydown', key, true); cv.style.cursor = ''; bar?.remove(); bar = null; cache = { key: null, c: null }; render(); }
  // the frame as it shows now (no marks), kept with the project as a smaller picture
  function grab(name) {
    const c = document.createElement('canvas'), sc = Math.min(1, 1600 / Math.max(S.w, S.h)); c.width = Math.round(S.w * sc); c.height = Math.round(S.h * sc);
    const g = c.getContext('2d'); g.scale(sc, sc); renderScene(g, time);
    S.stills ||= []; const n = S.stills.length + 1, id = 'st' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const s = { id, name: name || `Still ${n} at ${fmtTime(time)}`, t: time, src: c.toDataURL('image/jpeg', .9) }; S.stills.push(s); commit(); return s;
  }
  (window.LAYER_MENU ||= []).push(L => L && ['image', 'video', 'adjust'].includes(L.type) ? [{ label: st ? 'Stop comparing' : 'Compare before and after', act: () => { try { st ? stop() : start({ layer: L.id }); } catch (e) { status(e.message); } } }] : []);
  COMMANDS.push({ group: 'View', label: 'Compare: before and after, or with a still', keys: [], run: () => { try { st ? stop() : start(); } catch (e) { status(e.message); } } },
    { group: 'View', label: 'Grab a still of this frame (to compare with)', keys: [], run: () => { const s = grab(); status(`Kept ${s.name}: compare with it from View > Compare`); if (st) drawBar(); } });

  LIVE.ops.compare = a => {
    a ||= {};
    if (a.grab) { const s = grab(a.name); return { ok: true, message: `Kept ${s.name}`, still: s.id, stills: (S.stills || []).map(x => ({ id: x.id, name: x.name, t: x.t })) }; }
    if (a.forget) { const n = (S.stills || []).length; S.stills = (S.stills || []).filter(x => x.id !== a.forget && x.name !== a.forget); if (S.stills.length === n) throw new Error(`No still ${a.forget}`); if (st && !S.stills.some(x => x.id === st.what) && st.what !== 'before') stop(); commit(); return { ok: true, stills: S.stills.map(x => ({ id: x.id, name: x.name, t: x.t })) }; }
    if (a.stop) { stop(); return { ok: true, comparing: false }; }
    if (a.with != null || a.layer != null || a.split != null || a.direction != null) {
      const L = a.layer != null ? S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer) : null; if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      const w = a.with == null || a.with === 'before' ? (a.with == null && st ? st.what : 'before') : ((S.stills || []).find(x => x.id === a.with || x.name === a.with)?.id || a.with);
      const s = start({ what: w, layer: L?.id ?? st?.layer, split: a.split != null ? Math.max(0, Math.min(1, +a.split)) : st?.split, dir: a.direction === 'down' ? 'down' : a.direction === 'across' ? 'across' : st?.dir, swap: a.swap ?? st?.swap });
      return { ok: true, comparing: true, with: s.what, layer: s.layer, split: s.split, direction: s.dir };
    }
    return { ok: true, comparing: !!st, ...(st ? { with: st.what, layer: st.layer, split: st.split, direction: st.dir } : {}), stills: (S.stills || []).map(x => ({ id: x.id, name: x.name, t: x.t })) };
  };
  return { start, stop, grab, before, state: () => st, LOOK_GROUPS };
})();
