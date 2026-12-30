// Take things out of footage: a passer-by, a boom mic, a sign, a logo, a mark on the lens, taken out of a clip and
// the background put back where it was, as a compositor's clean plate does. Draw a shape over the thing (a box, an
// oval or a drawn outline; key it or make it follow the thing so it covers it all the way through), pick the clip,
// and under Take out choose the shape, then Make the clean background. The clip is read through once: its frames are
// lined up with one another by how the background moves (a still camera, a pan, a tilt, a zoom or a hand-held
// wobble), and where the shape is over the thing in one frame, the frames where it is not show what is behind it.
// The background found that way is kept with the project, and each frame takes it, moved as the camera moved and
// matched to that frame's light, inside the shape with a soft edge. What no frame shows (a thing that never moves) is
// filled from round it. Exports and the paused preview show the clip with the thing gone. Agents use take_out.
const TakeOut = (() => {
  Object.assign(DEFAULTS, { toArea: '', toOn: true, toFeather: 6 });
  Object.assign(LABEL, { toArea: 'Take out', toOn: 'Apply', toFeather: 'Soft edge px' });
  PROPS.video.push('toArea', 'toOn', 'toFeather');
  GROUPS.push(['Take out', ['toArea', 'toOn', 'toFeather']]);
  if (typeof FLAGS !== 'undefined' && FLAGS.add) FLAGS.add('toOn');
  const AREAS = ['rect', 'ellipse', 'star', 'polygon', 'path', 'blob'];
  const areaOf = V => { const id = String(V.p.toArea || ''); return id ? S.layers.find(l => String(l.id) === id && AREAS.includes(l.type)) || null : null; };
  Object.defineProperty(FRAME_CHOICES, 'toArea', { enumerable: false, configurable: true, get: () => [['', 'Nothing'], ...S.layers.filter(x => AREAS.includes(x.type)).map(x => [String(x.id), x.name || x.type])] });
  const SHOW = (window.PROP_SHOW ||= {});
  SHOW.toOn = SHOW.toFeather = L => !!areaOf(L);
  const PANEL = (window.PANEL_HTML ||= {});
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  PANEL.toFeather = (L, o) => `<div class="row"><label data-scrub="1">Soft edge px</label><input data-p="toFeather" value="${+o.toFeather || 0}" inputmode="decimal"></div>`
    + `<div class="btnrow wide"><button class="tb small" data-takeout="make" title="Read the clip and find what is behind the shape">${L.p.toPlate ? 'Make the clean background again' : 'Make the clean background'}</button></div>`
    + (L.p.toPlate ? `<div class="to-say">${esc(L.p.toPlate.say || 'Made')}</div>` : '');

  // ----- the shape over the thing, in the clip's own pixels, at a moment -----
  const flat = segs => { const out = []; for (const s of segs) { const f = Pathfinder.flat(s, 0.5); for (let i = out.length ? 1 : 0; i < f.length; i++) out.push([f[i][1], f[i][2]]); } return out; };
  function areaPoly(V, A, t, W, H) {
    return Pathfinder.outline(A, t).map(flat).filter(l => l.length > 2).map(l => l.map(p => { const [u, v] = Track.toClip(V, t, p); return [u * W, v * H]; }));
  }
  function polyMask(polys, W, H, grow = 0) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = grow * 2;
    g.beginPath(); for (const l of polys) { l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); } g.fill('nonzero'); if (grow > 0) g.stroke();
    const d = g.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H); for (let i = 0; i < m.length; i++) m[i] = d[i * 4] > 127 ? 1 : 0; return m;
  }
  // ----- the frames, in colour and as grey for following the background -----
  async function grab(V, fps, W, progress) {
    const url = VURL[V.p.asset]; if (!url) throw new Error('that clip is not loaded');
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
    await new Promise((ok, no) => { v.addEventListener('loadeddata', ok, { once: true }); v.addEventListener('error', () => no(new Error('could not read the clip')), { once: true }); });
    const k = Math.min(1, W / v.videoWidth), w = Math.max(16, Math.round(v.videoWidth * k)), h = Math.max(16, Math.round(v.videoHeight * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true });
    const t0 = lin(V), t1 = lout(V), n = Math.max(3, Math.min(160, Math.round((t1 - t0) * fps) + 1)), out = [];
    for (let i = 0; i < n; i++) { const t = t0 + (t1 - t0) * i / (n - 1) - (i === n - 1 ? 1e-3 : 0), ct = clipT(V, t);
      await new Promise(res => { if (Math.abs(v.currentTime - ct) < .001 && v.readyState >= 2) return res(); const to = setTimeout(res, 3000); v.addEventListener('seeked', () => { clearTimeout(to); res(); }, { once: true }); v.currentTime = ct; });
      g.drawImage(v, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data; out.push({ t, rgba: new Uint8ClampedArray(d), im: Track.grey(d, w, h) }); progress?.(0.5 * (i + 1) / n); }
    const srcW = v.videoWidth, srcH = v.videoHeight; v.removeAttribute('src'); v.load();
    return { list: out, W: w, H: h, srcW, srcH };
  }
  const mul = (P, Q) => ({ a: P.a * Q.a - P.b * Q.b, b: P.a * Q.b + P.b * Q.a, tx: P.a * Q.tx - P.b * Q.ty + P.tx, ty: P.b * Q.tx + P.a * Q.ty + P.ty });
  const inv = M => { const d = M.a * M.a + M.b * M.b || 1, a = M.a / d, b = -M.b / d; return { a, b, tx: -(a * M.tx - b * M.ty), ty: -(b * M.tx + a * M.ty) }; };
  const ap = (M, x, y) => [M.a * x - M.b * y + M.tx, M.b * x + M.a * y + M.ty];

  // ----- the clean background -----
  async function make(V, progress) {
    const A = areaOf(V); if (!A) throw new Error(`pick the shape over the thing under Take out in ${V.name}'s panel first`);
    const F = await grab(V, 12, 960, progress), { list, W, H } = F, n = list.length, r = n >> 1;
    const masks = list.map(q => polyMask(areaPoly(V, A, q.t, W, H), W, H, Math.max(3, W / 120)));
    // how the background moves from frame to frame (points outside the shape), chained to the middle frame
    const pyr = list.map(q => Track.pyramid(q.im)), step = [null];
    for (let i = 1; i < n; i++) { const pts = Track.corners(list[i - 1].im, 220, Math.max(8, W / 60), 12).filter(([x, y]) => !masks[i - 1][(y | 0) * W + (x | 0)]), from = [], to = [];
      for (const [x, y] of pts) { const q = Track.lk(pyr[i - 1], pyr[i], x, y); if (q && !masks[i][(q[1] | 0) * W + (q[0] | 0)]) { from.push(q); to.push([x, y]); } }
      step.push(from.length >= 3 ? Track.similarity(from, to) : { a: 1, b: 0, tx: 0, ty: 0 }); progress?.(0.5 + 0.2 * i / n); }
    // each frame's place to the first, then to the middle: M[i] takes a point of frame i to the middle frame
    const toFirst = [{ a: 1, b: 0, tx: 0, ty: 0 }]; for (let i = 1; i < n; i++) toFirst.push(mul(toFirst[i - 1], step[i]));
    const midInv = inv(toFirst[r]), M = toFirst.map(T => mul(midInv, T)), Minv = M.map(inv);
    // the part of the middle frame the shape ever covers, with room round it
    let x0 = W, y0 = H, x1 = 0, y1 = 0; const pad = Math.ceil(W / 40) + 8;
    for (let i = 0; i < n; i++) for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (masks[i][y * W + x]) { const [u, v] = ap(M[i], x, y); x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); }
    if (x1 < x0) throw new Error('the shape is not over the clip at any moment');
    x0 = Math.max(0, Math.floor(x0 - pad)); y0 = Math.max(0, Math.floor(y0 - pad)); x1 = Math.min(W - 1, Math.ceil(x1 + pad)); y1 = Math.min(H - 1, Math.ceil(y1 + pad));
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, plate = new Uint8ClampedArray(bw * bh * 4), known = new Uint8Array(bw * bh);
    // each pixel: the middle of what the frames that see it show (a median, so a thing passing through drops out)
    const use = n <= 40 ? [...Array(n).keys()] : Array.from({ length: 40 }, (_, k) => Math.round(k * (n - 1) / 39));
    const cr = new Float32Array(use.length), cg = new Float32Array(use.length), cb = new Float32Array(use.length);
    const med = (arr, m) => { const s = Array.from(arr.subarray(0, m)).sort((p, q) => p - q); return m & 1 ? s[m >> 1] : (s[m / 2 - 1] + s[m / 2]) / 2; };
    for (let y = 0; y < bh; y++) { for (let x = 0; x < bw; x++) { let m = 0;
        for (const i of use) { const [sx, sy] = ap(Minv[i], x0 + x, y0 + y); if (sx < 0 || sy < 0 || sx > W - 2 || sy > H - 2) continue; const ix = sx | 0, iy = sy | 0; if (masks[i][iy * W + ix]) continue;
          const fx = sx - ix, fy = sy - iy, d = list[i].rgba, o = (iy * W + ix) * 4, o2 = o + W * 4;
          const L2 = c => (d[o + c] * (1 - fx) + d[o + 4 + c] * fx) * (1 - fy) + (d[o2 + c] * (1 - fx) + d[o2 + 4 + c] * fx) * fy;
          cr[m] = L2(0); cg[m] = L2(1); cb[m] = L2(2); m++; }
        const j = y * bw + x; if (m) { plate[j * 4] = med(cr, m); plate[j * 4 + 1] = med(cg, m); plate[j * 4 + 2] = med(cb, m); plate[j * 4 + 3] = 255; known[j] = 1; } }
      if (!(y % 16)) { progress?.(0.7 + 0.25 * y / bh); await new Promise(res => setTimeout(res, 0)); } }
    // what no frame shows: filled from round it, ring by ring from the edge in
    let holes = 0; for (const k of known) if (!k) holes++;
    if (holes) { let left = holes, guard = 0;
      while (left && guard++ < bw + bh) { const nowK = known.slice();
        for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const j = y * bw + x; if (known[j]) continue; let s0 = 0, s1 = 0, s2 = 0, w = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue; const q = yy * bw + xx; if (!known[q]) continue; const ww = dx && dy ? .7 : 1; s0 += plate[q * 4] * ww; s1 += plate[q * 4 + 1] * ww; s2 += plate[q * 4 + 2] * ww; w += ww; }
          if (w) { plate[j * 4] = s0 / w; plate[j * 4 + 1] = s1 / w; plate[j * 4 + 2] = s2 / w; plate[j * 4 + 3] = 255; nowK[j] = 1; left--; } }
        known.set(nowK); } }
    const c = document.createElement('canvas'); c.width = bw; c.height = bh; c.getContext('2d').putImageData(new ImageData(plate, bw, bh), 0, 0);
    const blob = await new Promise(res => c.toBlob(res, 'image/png')), [asset] = await addAssets([new File([blob], `${V.name} clean background.png`, { type: 'image/png' })]);
    if (!asset) throw new Error('the clean background could not be kept');
    // the middle frame to each frame, by time, in the small frames' pixels
    const moves = list.map((q, i) => [Math.round(q.t * 1000) / 1000, ...['a', 'b', 'tx', 'ty'].map(k => Math.round(Minv[i][k] * 1e5) / 1e5)]);
    const seen = Math.round(100 * (1 - holes / (bw * bh)));
    V.p.toPlate = { asset, box: [x0, y0, bw, bh], W, H, moves, area: A.id, say: `${n} frames read, ${seen}% of it seen behind the thing${holes ? ', the rest filled from round it' : ''}` };
    progress?.(1); return V.p.toPlate;
  }

  // ----- each frame with the thing taken out -----
  const moveAt = (P, t) => { const ms = P.moves; if (t <= ms[0][0]) return ms[0]; if (t >= ms[ms.length - 1][0]) return ms[ms.length - 1];
    let i = 1; while (ms[i][0] < t) i++; const A = ms[i - 1], B = ms[i], f = (t - A[0]) / ((B[0] - A[0]) || 1); return A.map((v, k) => v + (B[k] - v) * f); };
  const works = new Map();
  function frame(L, o, img, t) {
    if (L.type !== 'video' || !o.toOn || !L.p.toPlate) return null; const A = areaOf(L), P = L.p.toPlate; if (!A) return null;
    const plate = imageFor(P.asset); if (!plate?.complete || !plate.naturalWidth) return null;
    const W = img.videoWidth || img.naturalWidth || img.width, H = img.videoHeight || img.naturalHeight || img.height; if (!W || !H) return null;
    if (!works.has(L.id)) works.set(L.id, { c: document.createElement('canvas'), m: document.createElement('canvas'), p: document.createElement('canvas') });
    const { c, m, p } = works.get(L.id); for (const x of [c, m, p]) if (x.width !== W || x.height !== H) { x.width = W; x.height = H; }
    const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
    const polys = areaPoly(L, A, t, W, H); if (!polys.length) return c;
    // the background moved as the camera moved, scaled from the small frames to the clip's own size
    const k = W / P.W, [, a, b, tx, ty] = moveAt(P, t), gp = p.getContext('2d', { willReadFrequently: true });
    gp.setTransform(1, 0, 0, 1, 0, 0); gp.globalCompositeOperation = 'source-over'; gp.clearRect(0, 0, W, H);
    gp.setTransform(k * a, k * b, -k * b, k * a, k * tx, k * ty); gp.drawImage(plate, P.box[0], P.box[1], P.box[2], P.box[3]); gp.setTransform(1, 0, 0, 1, 0, 0);
    // matched to this frame's light: each colour scaled so the ring just outside the shape agrees
    let bx0 = W, by0 = H, bx1 = 0, by1 = 0; for (const l of polys) for (const [x, y] of l) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
    const fe = Math.max(0, +o.toFeather || 0) * W / Math.max(1, Math.abs(o.w) || W), ring = Math.max(4, fe * 2 + 4);
    const rx = Math.max(0, Math.floor(bx0 - ring * 2)), ry = Math.max(0, Math.floor(by0 - ring * 2)), rw = Math.min(W, Math.ceil(bx1 + ring * 2)) - rx, rh = Math.min(H, Math.ceil(by1 + ring * 2)) - ry;
    if (rw > 0 && rh > 0) {
      const inside = polyMask(polys.map(l => l.map(([x, y]) => [x - rx, y - ry])), rw, rh, fe), out = polyMask(polys.map(l => l.map(([x, y]) => [x - rx, y - ry])), rw, rh, fe + ring);
      const F = g.getImageData(rx, ry, rw, rh).data, Q = gp.getImageData(rx, ry, rw, rh), Pd = Q.data, s = [0, 0, 0], q = [0, 0, 0]; let n = 0;
      for (let i = 0; i < inside.length; i++) if (out[i] && !inside[i] && Pd[i * 4 + 3] > 200) { for (let ch = 0; ch < 3; ch++) { s[ch] += F[i * 4 + ch]; q[ch] += Pd[i * 4 + ch]; } n++; }
      if (n > 8) { const gain = s.map((v, ch) => Math.max(0.6, Math.min(1.6, (v + 1) / (q[ch] + 1)))); for (let i = 0; i < Pd.length; i += 4) { Pd[i] *= gain[0]; Pd[i + 1] *= gain[1]; Pd[i + 2] *= gain[2]; } gp.putImageData(Q, rx, ry); }
    }
    // inside the shape, with a soft edge
    const gm = m.getContext('2d'); gm.setTransform(1, 0, 0, 1, 0, 0); gm.globalCompositeOperation = 'source-over'; gm.filter = 'none'; gm.clearRect(0, 0, W, H);
    gm.filter = fe > 0 ? `blur(${fe / 2}px)` : 'none'; gm.fillStyle = '#fff'; gm.strokeStyle = '#fff'; gm.lineJoin = 'round'; gm.lineWidth = fe * 2;
    gm.beginPath(); for (const l of polys) { l.forEach(([x, y], i) => (i ? gm.lineTo(x, y) : gm.moveTo(x, y))); gm.closePath(); } gm.fill(); if (fe > 0) gm.stroke(); gm.filter = 'none';
    gp.globalCompositeOperation = 'destination-in'; gp.drawImage(m, 0, 0); gp.globalCompositeOperation = 'source-over';
    g.drawImage(p, 0, 0); return c;
  }
  (window.FRAME_FIXES ||= []).push(frame);

  // ----- doing it -----
  async function run(V) {
    try { status('Reading the clip for its clean background…'); await make(V, f => status(`Making the clean background… ${Math.round(f * 100)}%`)); commit(); refresh(true); status(`${V.name}: ${V.p.toPlate.say}`); }
    catch (e) { UI.alert('Take out', e.message || String(e)); }
  }
  document.getElementById('props')?.addEventListener('click', e => { const b = e.target.closest('[data-takeout]'), L = cur(); if (!b || !L || L.type !== 'video') return; run(L); });
  (window.LAYER_MENU ||= []).push(L => L.type === 'video' && areaOf(L) ? [{ label: L.p.toPlate ? 'Make the clean background again' : 'Make the clean background', act: () => run(L) }] : []);
  COMMANDS.push({ group: 'Edit', label: 'Take out what is under a shape (pick the clip and the shape)', keys: [], run: () => {
    const ls = selLayers(), V = ls.find(l => l.type === 'video'), A = ls.find(l => AREAS.includes(l.type));
    if (!V || !A) return UI.alert('Take out', 'Draw a box, oval or outline over the thing, then pick it together with the clip and run this again.');
    V.p.toArea = String(A.id); V.p.toOn = true; A.hidden = true; commit(); run(V); } });

  Object.assign(LIVE.ops, {
    take_out: async a => {
      const V = S.layers.find(l => String(l.id) === String(a?.clip) || l.name === a?.clip); if (!V || V.type !== 'video') throw new Error(`No clip ${JSON.stringify(a?.clip)}`);
      if (a.off) { V.p.toOn = false; commit(); refresh(); return { ok: true, message: `${V.name} shows everything again` }; }
      let A = a.area != null ? S.layers.find(l => String(l.id) === String(a.area) || l.name === a.area) : areaOf(V);
      if (!A && a.box) { const [x, y, w, h] = a.box; A = makeLayer('rect', { x: x + w / 2, y: y + h / 2, w, h, fill: '#ff3366', strokeWidth: 0, radius: 0 }, a.name || 'Take out'); A.hidden = true; }
      if (!A || !AREAS.includes(A.type)) throw new Error('give area (a shape layer over the thing) or box [x, y, w, h] on the canvas');
      V.p.toArea = String(A.id); V.p.toOn = true; if (a.feather != null) V.p.toFeather = Math.max(0, +a.feather || 0);
      const P = await make(V); commit(); refresh(true);
      return { ok: true, message: `${V.name}: ${P.say}`, area: A.name };
    },
  });
  return { make, frame, areaOf };
})();
