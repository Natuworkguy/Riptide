// Make a slideshow: pictures from Media laid one after another on the timeline, each filling the frame and slowly
// panning and zooming toward its busiest part (where the detail is, found by itself), zooming in and out in turn, with
// cuts or dissolves between them. With a song, the pictures share its length and change on its beats. Tall pictures
// on a wide canvas (or the other way round) can sit whole over a softened copy of themselves. Every picture is an
// ordinary layer with ordinary keys, to change by hand afterwards. One step to undo; agents use make_slideshow.
const Slideshow = (() => {
  const howLong = t => t < 59.5 ? `${Math.round(t)} seconds` : `${Math.floor(t / 60)} min ${Math.round(t % 60)} s`;
  const pics = () => Object.entries(S.assets || {}).filter(([, a]) => a && !a.kind && a.w && a.h && a.src).map(([id]) => id);
  // where the detail is: a small copy's edges, softened, weighted a little toward the middle, their centre of weight
  const FOCUS = new Map();
  function focusOf(id) {
    if (FOCUS.has(id)) return FOCUS.get(id);
    const im = imageFor(id), w0 = im?.naturalWidth || im?.width, h0 = im?.naturalHeight || im?.height; if (!w0) return { x: .5, y: .5 };
    const s = 96 / Math.max(w0, h0), w = Math.max(8, Math.round(w0 * s)), h = Math.max(8, Math.round(h0 * s));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
    const D = g.getImageData(0, 0, w, h).data, Y = new Float32Array(w * h); for (let k = 0; k < w * h; k++) Y[k] = .299 * D[k * 4] + .587 * D[k * 4 + 1] + .114 * D[k * 4 + 2];
    const E = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; E[k] = Math.abs(Y[k + 1] - Y[k - 1]) + Math.abs(Y[k + w] - Y[k - w]); }
    const B = new Float32Array(w * h), R = 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = 0, n = 0; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; t += E[yy * w + xx]; n++; }
      const cx = (x + .5) / w - .5, cy = (y + .5) / h - .5; B[y * w + x] = t / n * (1 - .8 * (cx * cx + cy * cy)); }
    const sorted = Array.from(B).sort((a, b) => b - a), cut = sorted[Math.floor(sorted.length * .15)];
    let sx = 0, sy = 0, sw = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = B[y * w + x] - cut; if (v <= 0) continue; sx += v * (x + .5) / w; sy += v * (y + .5) / h; sw += v; }
    const f = sw > 0 ? { x: sx / sw, y: sy / sw } : { x: .5, y: .5 }; FOCUS.set(id, f); return f;
  }
  // when each picture starts: even shares of the length, moved to the nearest beat when there is one close enough
  function times(n, total, beats) {
    const T = [0]; for (let i = 1; i < n; i++) {
      let t = total * i / n; const slot = total / n;
      if (beats?.length) { let best = null; for (const b of beats) if (Math.abs(b - t) <= slot * .4 && b > T[i - 1] + slot * .35 && (best == null || Math.abs(b - t) < Math.abs(best - t))) best = b; if (best != null) t = best; }
      T.push(frame(t)); }
    T.push(frame(total)); return T;
  }
  // o: { assets, seconds, fade (0 cuts), motion 'move'|'still', song (sound id), beats, start, whole ('auto'|'never') }
  async function make(o = {}) {
    const ids = (o.assets || []).filter(id => S.assets[id]); if (!ids.length) throw new Error('Pick some pictures for the slideshow');
    for (const id of ids) { const im = imageFor(id); for (let i = 0; i < 100 && !(im?.complete && im.naturalWidth); i++) await new Promise(r => setTimeout(r, 30)); }
    const start = frame(Math.max(0, +o.start || 0)), fade = Math.max(0, Math.min(2, o.fade == null ? .6 : +o.fade)), move = o.motion !== 'still';
    let total = ids.length * Math.max(.5, Math.min(60, +o.seconds || 4)), beats = null, songClip = null;
    if (o.song) {
      const snd = S.sounds?.[o.song]; if (!snd) throw new Error('No such song in Media');
      total = Math.min(600 - start, snd.dur);
      if (o.beats !== false) { try { const buf = await decodeSound(o.song); beats = await beatsIn(buf, 0, total); } catch { beats = null; } }
    }
    commit(); const h0 = hi;   // everything below is one step to undo, however many times the editor records on the way
    if (start + total > S.dur) setDuration(start + total);
    const T = times(ids.length, total, beats), made = [], seed = ids.length * 7 + 3;
    const half = fade / 2, aspC = S.w / S.h;
    ids.forEach((id, i) => {
      const a = S.assets[id], asp = a.w / a.h, t0 = start + T[i], t1 = start + T[i + 1], nm = String(a.name || 'picture').replace(/\.[^.]+$/, '');
      const inT = frame(i ? Math.max(start, t0 - half) : t0), outT = frame(i < ids.length - 1 ? Math.min(S.dur, t1 + half) : t1);
      // a picture much taller or wider than the canvas sits whole over a softened copy of itself
      const whole = o.whole !== 'never' && Math.max(asp / aspC, aspC / asp) > 1.3;
      const cover = asp > aspC ? [S.h * asp, S.h] : [S.w, S.w / asp], fit = asp > aspC ? [S.w, S.w / asp] : [S.h * asp, S.h];
      const add = (name, w, h, extra = {}) => { const L = makeLayer('image', { asset: id, x: S.w / 2, y: S.h / 2, w: Math.round(w), h: Math.round(h), radius: 0, strokeWidth: 0, ...extra }, name); L.in = inT; L.out = outT; made.push(L); return L; };
      const fadeIn = L => { if (i && fade > 0) { setKey(L, 'opacity', inT, 0, 'linear'); setKey(L, 'opacity', frame(Math.min(outT, inT + fade)), 1, 'linear'); } };
      if (whole) { const Bk = add(`Slide ${i + 1} behind: ${nm}`, cover[0] * 1.06, cover[1] * 1.06, { blur: 30, bright: 85 }); fadeIn(Bk); }
      const L = add(`Slide ${i + 1}: ${nm}`, ...(whole ? fit : cover)); fadeIn(L);
      if (!move) return;
      // in on the even ones, out on the odd ones, a little more or less each time, toward where the detail is
      const r = Math.abs(Math.sin((i + 1) * 12.9898 + seed) * 43758.5453) % 1, zMax = 1.12 + .06 * r, zin = i % 2 === 0;
      const z0 = zin ? 1 : zMax, z1 = zin ? zMax : 1, f = whole ? { x: .5, y: .5 } : focusOf(id), [bw, bh] = whole ? fit : cover;
      const place = (z, pull) => { const W = bw * z, H = bh * z, sx = Math.max(0, (W - S.w) / 2), sy = Math.max(0, (H - S.h) / 2);
        return [S.w / 2 + Math.max(-sx, Math.min(sx, -(f.x - .5) * W * pull)), S.h / 2 + Math.max(-sy, Math.min(sy, -(f.y - .5) * H * pull))]; };
      const [x0, y0] = place(z0, zin ? .2 : 1), [x1, y1] = place(z1, zin ? 1 : .2), e0 = frame(i ? t0 - half : t0), e1 = outT;
      for (const [k, v0, v1] of [['scale', z0, z1], ['x', x0, x1], ['y', y0, y1]]) { setKey(L, k, Math.max(inT, e0), +v0.toFixed(4), 'linear'); setKey(L, k, e1, +v1.toFixed(4), 'linear'); }
    });
    if (o.song) { songClip = addClip(o.song, start); songClip.len = Math.min(songClip.len, total); if (fade > 0) songClip.fadeOut = Math.min(2, total / 4); }
    setSelection(made.filter(L => !/ behind: /.test(L.name)).map(L => L.id)); refresh(true);
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    const msg = `Made a slideshow of ${ids.length} picture${ids.length > 1 ? 's' : ''}, ${howLong(total)} long` + (beats?.length ? ', changing on the beat' : '');
    status(msg);
    return { ok: true, message: msg, layers: made.map(L => ({ id: L.id, name: L.name, in: L.in, out: L.out })), changes: T.slice(1, -1).map(t => +(start + t).toFixed(3)), beats: beats?.length || 0, length: total };
  }

  // ----- the window: which pictures, in what order, how long, how they change -----
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  function open() {
    const all = pics(); if (!all.length) return status('Import some pictures into Media first');
    const picked = new Set(selLayers().filter(L => L.type === 'image' && L.p.asset).map(L => L.p.asset));
    const songs = Object.keys(S.sounds || {}).filter(k => SND[k]);
    const o = { order: all.filter(id => !picked.size || picked.has(id)), seconds: 4, fade: .6, motion: 'move', song: songs.length === 1 ? songs[0] : '', beats: true };
    const w = document.createElement('div'); w.className = 'modal-wrap'; document.body.appendChild(w);
    const draw = () => {
      const on = new Set(o.order), list = [...o.order, ...all.filter(id => !on.has(id))];
      w.innerHTML = `<div class="modal slideshow"><h3>Make a slideshow</h3><p>Ticked pictures play in this order, each filling the frame. Use the arrows to change the order.</p>
        <div class="ssh-list">${list.map(id => { const a = S.assets[id], i = o.order.indexOf(id); return `<div class="ssh-pic${i < 0 ? ' off' : ''}"><label><input type="checkbox" data-p="${id}"${i >= 0 ? ' checked' : ''}><img src="${esc(a.src)}" alt=""><span>${i >= 0 ? i + 1 : ''}</span></label>
          ${i >= 0 ? `<div class="ssh-mv"><button class="tb small" data-up="${id}" title="Earlier"${i === 0 ? ' disabled' : ''}>‹</button><button class="tb small" data-dn="${id}" title="Later"${i === o.order.length - 1 ? ' disabled' : ''}>›</button></div>` : ''}</div>`; }).join('')}</div>
        <div class="ff"><label>Song</label><select data-f="song"><option value="">None</option>${songs.map(k => `<option value="${k}"${o.song === k ? ' selected' : ''}>${esc(S.sounds[k].name)}</option>`).join('')}</select>
          ${o.song ? `<label class="ssh-check"><input type="checkbox" data-f="beats"${o.beats ? ' checked' : ''}> Change on the beat</label>` : ''}</div>
        ${o.song ? `<p class="ssh-note">The pictures share the song's ${howLong(Math.min(600, S.sounds[o.song].dur))}.</p>` : `<div class="ff"><label>Each picture</label><input type="number" data-f="seconds" min="0.5" max="60" step="0.5" value="${o.seconds}"><span class="ssh-u">seconds</span></div>`}
        <div class="ff"><label>Between</label><div class="seg"><button class="tb small${o.fade ? '' : ' on'}" data-fade="0">Cut</button><button class="tb small${o.fade ? ' on' : ''}" data-fade="0.6">Dissolve</button></div></div>
        <div class="ff"><label>Motion</label><div class="seg"><button class="tb small${o.motion === 'move' ? ' on' : ''}" data-m="move">Pan and zoom</button><button class="tb small${o.motion === 'still' ? ' on' : ''}" data-m="still">Still</button></div></div>
        <div class="mbtns"><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="go"${o.order.length ? '' : ' disabled'}>Make it</button></div></div>`;
    };
    draw();
    w.addEventListener('change', e => { const t = e.target, d = t.dataset;
      if (d.p) { o.order = t.checked ? [...o.order, d.p] : o.order.filter(x => x !== d.p); return draw(); }
      if (d.f === 'song') { o.song = t.value; return draw(); } if (d.f === 'beats') o.beats = t.checked; if (d.f === 'seconds') o.seconds = +t.value; });
    w.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset, mv = (id, by) => { const i = o.order.indexOf(id), j = i + by; if (j < 0 || j >= o.order.length) return; [o.order[i], o.order[j]] = [o.order[j], o.order[i]]; draw(); };
      if (d.up) return mv(d.up, -1); if (d.dn) return mv(d.dn, 1);
      if (d.fade != null) { o.fade = +d.fade; return draw(); } if (d.m) { o.motion = d.m; return draw(); }
      if (d.a === 'cancel') return w.remove();
      if (d.a === 'go') { w.remove(); try { await make({ assets: o.order, seconds: o.seconds, fade: o.fade, motion: o.motion, song: o.song || null, beats: o.beats, start: time }); } catch (err) { status(err.message); } }
    });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') w.remove(); e.stopPropagation(); }, true);
  }
  COMMANDS.push({ group: 'Film', label: 'Make a slideshow from pictures…', keys: [], run: open });
  (window.LAYER_MENU ||= []).push(L => L?.type === 'image' && selLayers().filter(x => x.type === 'image').length >= 2 ? [{ label: 'Make a slideshow…', act: open }] : []);
  LIVE.ops.make_slideshow = async a => {
    const byName = x => S.assets[x] ? x : Object.keys(S.assets).find(id => S.assets[id].name === x || String(S.assets[id].name).replace(/\.[^.]+$/, '') === x)
      || S.layers.find(l => (String(l.id) === String(x) || l.name === x) && l.p.asset)?.p.asset;
    const ids = (a?.pictures?.length ? a.pictures : pics()).map(x => { const id = byName(String(x)); if (!id) throw new Error(`No picture ${JSON.stringify(x)} in Media`); return id; });
    let song = null; if (a?.song != null) { song = S.sounds?.[a.song] ? a.song : Object.keys(S.sounds || {}).find(k => S.sounds[k].name === a.song || S.sounds[k].name.replace(/\.[^.]+$/, '') === a.song); if (!song) throw new Error(`No song ${JSON.stringify(a.song)} in Media`); }
    return make({ assets: ids, seconds: a?.seconds, fade: a?.transition === 'cut' ? 0 : a?.fade, motion: a?.motion, song, beats: a?.on_beats !== false, start: a?.start ?? time, whole: a?.whole_pictures === false ? 'never' : 'auto' });
  };
  return { make, open, focusOf, times };
})();
