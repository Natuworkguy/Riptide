// Focus blur: a picture sharp in one place and blurred away from it, as a lens with little depth of field (or a
// tilted lens) leaves it. Tilt-shift keeps a band across the picture sharp and blurs more and more above and below
// it, so a city from above looks like a model; Round (iris) keeps an oval sharp and blurs round it, for a portrait
// look. Under Focus blur: Blur px at its most, Centre X and Y (% across and down the layer), Sharp % (the band's half
// height, or the oval's size), Fade % (how far the blur takes to build) and Angle (the band's tilt). All key, so the
// focus can move through a shot. Pictures, clips, any layer, and adjustment layers for everything under them.
// Agents use focus_blur.
const FocusBlur = (() => {
  const KEYS = ['fbKind', 'fbBlur', 'fbX', 'fbY', 'fbSize', 'fbFall', 'fbAngle', 'fbPins'];
  Object.assign(DEFAULTS, { fbKind: '', fbBlur: 12, fbX: 50, fbY: 50, fbSize: 15, fbFall: 35, fbAngle: 0 });
  Object.assign(LABEL, { fbKind: 'Focus blur', fbBlur: 'Blur px', fbX: 'Centre X %', fbY: 'Centre Y %', fbSize: 'Sharp %', fbFall: 'Fade %', fbAngle: 'Angle°' });
  FRAME_CHOICES.fbKind = [['', 'Off'], ['tilt', 'Tilt-shift (a band)'], ['iris', 'Round (an oval)'], ['field', 'Field (pins, each its own blur)']];
  // Field: pins placed on the picture, each with its own blur (0 for sharp), and the blur between them blended
  // smoothly from the nearest ones, so focus can fall off any way at all (sharp in the middle and the bottom left)
  DEFAULTS.fbPins = null; LABEL.fbPins = 'Pins';
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of ['fbX', 'fbY', 'fbSize', 'fbFall', 'fbAngle']) { const was = SHOW[k]; SHOW[k] = (L, o) => L.p.fbKind !== 'field' && (!was || was(L, o)); }
  SHOW.fbBlur = (L, o) => L.p.fbKind !== 'field'; SHOW.fbPins = L => L.p.fbKind === 'field';
  const pinsOf = o => Array.isArray(o.fbPins) ? o.fbPins.filter(p => Array.isArray(p) && p.length >= 3 && p.every(Number.isFinite)) : [];
  (window.PANEL_HTML ||= {}).fbPins = L => `<div class="btnrow wide fbpins"><button class="tb small${pinMode?.L === L ? ' on' : ''}" data-fbpins title="Click the picture to add a pin, drag a pin to move it, and set the blur of the pin you picked">Place pins</button><span class="note">${pinsOf(L.p).length} pin${pinsOf(L.p).length === 1 ? '' : 's'}</span></div>`;
  ANIM.push('fbBlur', 'fbX', 'fbY', 'fbSize', 'fbFall', 'fbAngle');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Focus blur', KEYS]);

  const on = o => ((o.fbKind === 'tilt' || o.fbKind === 'iris') && +o.fbBlur > .2) || (o.fbKind === 'field' && pinsOf(o).some(p => p[2] > .2));
  const wants = L => ((L.p.fbKind === 'tilt' || L.p.fbKind === 'iris') && (+L.p.fbBlur > .2 || !!L.keys.fbBlur?.length)) || (L.p.fbKind === 'field' && pinsOf(L.p).some(p => p[2] > .2));
  // the region blurred by R pixels, as its own canvas (the edges kept by drawing the region into a padded sheet)
  function blurred(src, rg, r) {
    const pad = Math.ceil(r * 2.5), c = document.createElement('canvas'); c.width = rg.w; c.height = rg.h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.filter = `blur(${r}px)`; g.drawImage(src, rg.x - pad, rg.y - pad, rg.w + 2 * pad, rg.h + 2 * pad, -pad, -pad, rg.w + 2 * pad, rg.h + 2 * pad);
    return g.getImageData(0, 0, rg.w, rg.h).data;
  }
  // A: the sheet; RG: the part of it to change; BOX: the layer's box on the sheet; K: sheet pixels to the layer's own
  function apply(A, rg, o, box, k) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    if (o.fbKind === 'field') return field(A, rg, o, box, k);
    const R = Math.max(.3, +o.fbBlur) * k, cx = box.x + box.w * (+o.fbX || 0) / 100, cy = box.y + box.h * (+o.fbY || 0) / 100;
    const LV = 4, levels = [A.c.getImageData(rg.x, rg.y, rg.w, rg.h)];
    for (let i = 1; i <= LV; i++) levels.push({ data: blurred(A.cv, rg, R * i / LV) });
    const out = levels[0], D = out.data, a = (+o.fbAngle || 0) * Math.PI / 180, nx = -Math.sin(a), ny = Math.cos(a);
    const iris = o.fbKind === 'iris', sharp = Math.max(0, +o.fbSize) / 100, fall = Math.max(.01, +o.fbFall / 100);
    const hw = box.w / 2 || 1, hh = box.h / 2 || 1;
    for (let y = 0; y < rg.h; y++) for (let x = 0; x < rg.w; x++) {
      const px = rg.x + x + .5 - cx, py = rg.y + y + .5 - cy;
      // how far from sharp: across the band (as a share of the box's height), or out of the oval (its own shape)
      let d = iris ? Math.hypot(px / hw, py / hh) : Math.abs(px * nx + py * ny) / hh;
      const m = Math.max(0, Math.min(1, (d - sharp) / fall)), f = m * m * (3 - 2 * m) * LV;
      if (f <= 1e-3) continue;
      const i0 = Math.floor(f), i1 = Math.min(LV, i0 + 1), t = f - i0, j = (y * rg.w + x) * 4, A0 = levels[i0].data, A1 = levels[i1].data;
      for (let q = 0; q < 4; q++) D[j + q] = A0[j + q] + (A1[j + q] - A0[j + q]) * t;
    }
    A.c.putImageData(out, rg.x, rg.y);
  }

  // the field: each pixel's blur from the pins, weighted by one over the distance squared (a pin's own spot takes its
  // own blur), worked out on a coarse grid and eased between, then drawn from a few blurred copies as above
  function field(A, rg, o, box, k) {
    const P = pinsOf(o).map(([x, y, b]) => [box.x + box.w * x / 100, box.y + box.h * y / 100, Math.max(0, b) * k]); if (!P.length) return;
    const most = Math.max(...P.map(p => p[2])); if (most <= .2) return;
    const LV = Math.max(2, Math.min(6, Math.ceil(most / 6))), levels = [A.c.getImageData(rg.x, rg.y, rg.w, rg.h)];
    for (let i = 1; i <= LV; i++) levels.push({ data: blurred(A.cv, rg, most * i / LV) });
    const G = 16, gw = Math.ceil(rg.w / G) + 1, gh = Math.ceil(rg.h / G) + 1, grid = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const x = rg.x + gx * G, y = rg.y + gy * G; let s = 0, w = 0, hit = -1;
      for (const [px, py, b] of P) { const d2 = (x - px) ** 2 + (y - py) ** 2; if (d2 < 1) { hit = b; break; } const q = 1 / d2; s += q * b; w += q; }
      grid[gy * gw + gx] = hit >= 0 ? hit : s / w; }
    const out = levels[0], D = out.data;
    for (let y = 0; y < rg.h; y++) { const fy = y / G, y0 = Math.floor(fy), ty = fy - y0;
      for (let x = 0; x < rg.w; x++) { const fx = x / G, x0 = Math.floor(fx), tx = fx - x0, i00 = y0 * gw + x0;
        const b = (grid[i00] * (1 - tx) + grid[i00 + 1] * tx) * (1 - ty) + (grid[i00 + gw] * (1 - tx) + grid[i00 + gw + 1] * tx) * ty, f = b / most * LV;
        if (f <= 1e-3) continue; const i0 = Math.min(LV - 1, Math.floor(f)), i1 = Math.min(LV, i0 + 1), t = Math.min(1, f - i0), j = (y * rg.w + x) * 4, A0 = levels[i0].data, A1 = levels[i1].data;
        for (let q = 0; q < 4; q++) D[j + q] = A0[j + q] + (A1[j + q] - A0[j + q]) * t; } }
    A.c.putImageData(out, rg.x, rg.y);
  }
  // placing pins on the canvas: a bar at its top left with the picked pin's blur
  let pinMode = null;
  function placePins(L) {
    stopPins(); if (L.p.fbKind !== 'field') { L.p.fbKind = 'field'; }
    const bar = document.createElement('div'); bar.className = 'weave-bar fbpin-bar';
    bar.innerHTML = `<span>Field blur: click to add a pin, drag one to move it</span><label class="fbpin-lab">Blur of this pin <input type="range" min="0" max="60" step="1" data-fbb><em data-fbv></em></label><button class="btn" data-a="del">Remove pin</button><button class="btn primary" data-a="done">Done</button>`;
    document.body.appendChild(bar); { const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px'; }
    const box = () => { const b = canvasBox(L, time); return { x: b.x - b.ex, y: b.y - b.ey, w: 2 * b.ex, h: 2 * b.ey }; };
    const toPin = ([x, y]) => { const b = box(); return [Math.round((x - b.x) / b.w * 1000) / 10, Math.round((y - b.y) / b.h * 1000) / 10]; };
    const fromPin = p => { const b = box(); return [b.x + b.w * p[0] / 100, b.y + b.h * p[1] / 100]; };
    const show = () => { const P = pinsOf(L.p), i = pinMode.i, r = bar.querySelector('[data-fbb]'), v = bar.querySelector('[data-fbv]'); r.disabled = !(i >= 0 && P[i]); r.value = P[i]?.[2] ?? pinMode.last; v.textContent = `${Math.round(+r.value)} px`; render(); };
    const down = e => { if (e.button !== 0) return; e.preventDefault(); e.stopImmediatePropagation(); const q = toCanvas(e), P = pinsOf(L.p), r = cv.getBoundingClientRect(), k = r.width / S.w;
      let i = P.findIndex(p => { const [x, y] = fromPin(p); return Math.hypot(x - q[0], y - q[1]) * k < 12; });
      commit(); if (i < 0) { L.p.fbPins = [...P, [...toPin(q), P.length ? pinMode.last : 0]]; i = L.p.fbPins.length - 1; }
      pinMode.i = i; pinMode.drag = true; try { cv.setPointerCapture(e.pointerId); } catch {} refresh(); show(); };
    const move = e => { if (!pinMode?.drag) return; e.stopImmediatePropagation(); const P = pinsOf(L.p).map(p => p.slice()), i = pinMode.i; if (!P[i]) return; const [x, y] = toPin(toCanvas(e)); P[i][0] = x; P[i][1] = y; L.p.fbPins = P; render(); };
    const up = e => { if (!pinMode?.drag) return; e.stopImmediatePropagation(); pinMode.drag = false; refresh(); };
    const key = e => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); stopPins(); } if ((e.key === 'Backspace' || e.key === 'Delete') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); e.stopPropagation(); del(); } };
    const del = () => { const P = pinsOf(L.p), i = pinMode.i; if (!P[i]) return; commit(); L.p.fbPins = P.filter((_, j) => j !== i); pinMode.i = -1; refresh(); show(); };
    bar.addEventListener('input', e => { if (!e.target.matches('[data-fbb]')) return; const P = pinsOf(L.p).map(p => p.slice()), i = pinMode.i; pinMode.last = +e.target.value; if (P[i]) { P[i][2] = +e.target.value; L.p.fbPins = P; render(); } bar.querySelector('[data-fbv]').textContent = `${Math.round(+e.target.value)} px`; });
    bar.addEventListener('change', e => { if (e.target.matches('[data-fbb]')) { commit(); refresh(); } });
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'done') stopPins(); if (b.dataset.a === 'del') del(); });
    cv.addEventListener('pointerdown', down, true); cv.addEventListener('pointermove', move, true); cv.addEventListener('pointerup', up, true); addEventListener('keydown', key, true); cv.style.cursor = 'crosshair';
    pinMode = { L, bar, down, move, up, key, i: -1, last: 20, fromPin }; refresh(); show(); status('Click the picture to put a pin, then set how blurred it is there (0 for sharp)');
  }
  function stopPins() { if (!pinMode) return; const m = pinMode; cv.removeEventListener('pointerdown', m.down, true); cv.removeEventListener('pointermove', m.move, true); cv.removeEventListener('pointerup', m.up, true); removeEventListener('keydown', m.key, true); m.bar.remove(); cv.style.cursor = ''; pinMode = null; refresh(); }
  // the pins drawn over the canvas while they are being placed: a ring each, the picked one filled, its blur beside it
  (window.UI_MARKS ||= []).push((c, k) => {
    if (!pinMode) return; const P = pinsOf(pinMode.L.p);
    P.forEach((p, i) => { const [x, y] = pinMode.fromPin(p); c.save(); c.lineWidth = 2 * k; c.strokeStyle = '#ffffff'; c.fillStyle = i === pinMode.i ? 'rgba(80,140,255,.9)' : 'rgba(0,0,0,.45)';
      c.beginPath(); c.arc(x, y, 9 * k, 0, Math.PI * 2); c.fill(); c.stroke(); c.beginPath(); c.arc(x, y, (4 + Math.min(20, p[2]) * .4) * k, 0, Math.PI * 2); c.stroke();
      c.font = `${12 * k}px sans-serif`; c.fillStyle = '#fff'; c.fillText(`${Math.round(p[2])}`, x + 13 * k, y + 4 * k); c.restore(); });
  });
  document.getElementById('props')?.addEventListener('click', e => { if (!e.target.closest('[data-fbpins]')) return; e.stopPropagation(); const L = cur(); if (!L) return; pinMode?.L === L ? stopPins() : placePins(L); });

  Object.assign(LIVE.ops, {
    focus_blur: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('fbKind')) throw new Error(`${L.name} cannot take a focus blur`);
      const kind = a.kind === 'off' ? '' : a.kind; if (kind != null && !FRAME_CHOICES.fbKind.some(c => c[0] === kind)) throw new Error('kind is tilt, iris, field or off');
      if (a.pins != null) { if (!Array.isArray(a.pins) || !a.pins.every(q => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite))) throw new Error('pins is a list of [x %, y %, blur px], x and y as shares of the layer (0 to 100)');
        commit(); L.p.fbPins = a.pins.map(([x, y, b]) => [Math.max(-50, Math.min(150, +x)), Math.max(-50, Math.min(150, +y)), Math.max(0, Math.min(200, +b))]); if (kind == null && !L.p.fbKind) L.p.fbKind = 'field'; }
      const set = { fbKind: kind, fbBlur: a.blur, fbX: a.x, fbY: a.y, fbSize: a.sharp, fbFall: a.fade, fbAngle: a.angle };
      const lim = { fbBlur: [0, 200], fbX: [-100, 200], fbY: [-100, 200], fbSize: [0, 200], fbFall: [1, 200], fbAngle: [-360, 360] };
      for (const [k, v] of Object.entries(set)) if (v != null) { if (k !== 'fbKind' && !(+v >= lim[k][0] && +v <= lim[k][1])) throw new Error(`${LABEL[k]} is ${lim[k][0]} to ${lim[k][1]}`); setProp(L, k, k === 'fbKind' ? v : +v); }
      refresh(); return { ok: true, message: L.p.fbKind === 'field' ? `${L.name}: a field blur from ${pinsOf(L.p).length} pins` : L.p.fbKind ? `${L.name}: ${FRAME_CHOICES.fbKind.find(c => c[0] === L.p.fbKind)[1].toLowerCase()} focus blur, ${L.p.fbBlur} px` : `${L.name}: no focus blur` };
    },
  });
  return { apply, on, wants };
})();
