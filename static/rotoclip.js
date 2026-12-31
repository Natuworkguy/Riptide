// Cut out the subject through a clip: drag a box round a person or thing on one frame of a video clip, and Riptide
// finds its outline there (the same colour learning and edge finding as Select subject), then follows it frame by
// frame, forward and back through the whole clip: each frame's box is the last outline moved as the picture moved,
// and the outline is found again inside it. The clip then shows only the subject, with what was round it see-through
// (or the other way round), so anything can go behind it. The outlines are kept as one picture in the media, so the
// work is done once. Right-click a video clip > Cut out the subject through the clip…; agents use cut_out_subject.
const RotoClip = (() => {
  const WORK = 480, MOST = 400;
  async function grab(V, fps, progress) {
    const url = VURL[V.p.asset]; if (!url) throw new Error('that clip is not loaded');
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
    await new Promise((ok, no) => { v.addEventListener('loadeddata', ok, { once: true }); v.addEventListener('error', () => no(new Error('could not read the clip')), { once: true }); });
    const k = Math.min(1, WORK / v.videoWidth), w = Math.max(16, Math.round(v.videoWidth * k)), h = Math.max(16, Math.round(v.videoHeight * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true });
    const t0 = lin(V), t1 = lout(V), n = Math.max(2, Math.min(MOST, Math.round((t1 - t0) * fps) + 1)), out = [];
    for (let i = 0; i < n; i++) { const t = t0 + (t1 - t0) * i / (n - 1) - (i === n - 1 ? 1e-3 : 0), ct = clipT(V, t);
      await new Promise(res => { if (Math.abs(v.currentTime - ct) < .001 && v.readyState >= 2) return res(); const to = setTimeout(res, 3000); v.addEventListener('seeked', () => { clearTimeout(to); res(); }, { once: true }); v.currentTime = ct; });
      g.drawImage(v, 0, 0, w, h); out.push({ t, ct, rgba: new Uint8ClampedArray(g.getImageData(0, 0, w, h).data) }); progress?.(.4 * (i + 1) / n); }
    const srcW = v.videoWidth, srcH = v.videoHeight; v.removeAttribute('src'); v.load();
    return { list: out, W: w, H: h, srcW, srcH };
  }
  // a quarter-size grey picture, for following the move
  const small = (d, W, H) => { const w = W >> 2, h = H >> 2, g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const j = ((y * 4 + v) * W + x * 4 + u) * 4; s += d[j] * .299 + d[j + 1] * .587 + d[j + 2] * .114; } g[y * w + x] = s / 16; }
    return { g, w, h }; };
  const boxOf = (A, W, H) => { let x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A[y * W + x] > 127) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return n ? { x0, y0, x1: x1 + 1, y1: y1 + 1, n } : null; };
  // how far the subject moved from frame A to frame B: its own pixels, looked for round where they were
  function moved(SA, SB, A, W, b) {
    const { w, h } = SA, R = 14, px = []; for (let y = b.y0 >> 2; y < Math.min(h, (b.y1 >> 2) + 1); y++) for (let x = b.x0 >> 2; x < Math.min(w, (b.x1 >> 2) + 1); x++) if (A[(y * 4 + 2) * W + x * 4 + 2] > 127) px.push(y * w + x);
    if (px.length < 6) return [0, 0];
    const step = Math.max(1, Math.floor(px.length / 1500)); let best = Infinity, bd = [0, 0];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { let s = 0, n = 0;
      for (let k = 0; k < px.length; k += step) { const i = px[k], x = i % w + dx, y = (i - i % w) / w + dy; if (x < 0 || y < 0 || x >= w || y >= h) { s += 60; n++; continue; } s += Math.abs(SA.g[i] - SB.g[y * w + x]); n++; }
      const v = s / n + .02 * (dx * dx + dy * dy); if (v < best) { best = v; bd = [dx, dy]; } }
    return [bd[0] * 4, bd[1] * 4];
  }
  function cutIn(fr, W, H, b) {
    const m = 3, x0 = Math.max(m, Math.floor(b[0])), y0 = Math.max(m, Math.floor(b[1])), x1 = Math.min(W - m, Math.ceil(b[2])), y1 = Math.min(H - m, Math.ceil(b[3]));
    if (x1 - x0 < 6 || y1 - y0 < 6) return null;
    try { return Subject.cut({ width: W, height: H, data: fr.rgba }, [x0, y0, x1, y1], { rounds: 4 }).alpha; } catch (_) { return null; }
  }
  // the subject's outline on every frame, from a box (in the clip's own pixels) on the frame at AT
  async function cutThrough(V, box, at = time, fps = 12, progress = () => {}) {
    if (V?.type !== 'video') throw new Error('Pick a video clip');
    const F = await grab(V, fps, progress), { list, W, H } = F, n = list.length, k = W / F.srcW, b0 = box.map(v => v * k);
    if (b0[2] - b0[0] < 8 || b0[3] - b0[1] < 8) throw new Error('Draw a bigger box round the subject');
    let i0 = 0; for (let i = 1; i < n; i++) if (Math.abs(list[i].t - at) < Math.abs(list[i0].t - at)) i0 = i;
    const masks = new Array(n), S4 = list.map(f => small(f.rgba, W, H));
    masks[i0] = cutIn(list[i0], W, H, b0); if (!masks[i0] || !boxOf(masks[i0], W, H)) throw new Error('No subject found in that box: draw it round the person or thing, with some of what is behind it showing');
    let done = 1, lost = 0;
    // the last outline moved along, and the room it may grow into: that outline widened a little all round
    const shift = (A, dx, dy) => { const S = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const sx = x - dx, sy = y - dy; if (sx >= 0 && sy >= 0 && sx < W && sy < H) S[y * W + x] = A[sy * W + sx]; } return S; };
    const widen = (A, r) => { const T = new Uint8Array(W * H), O = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) { let last = -1e9; for (let x = 0; x < W; x++) { if (A[y * W + x] > 127) last = x; T[y * W + x] = x - last <= r ? 1 : 0; } last = 1e9; for (let x = W - 1; x >= 0; x--) { if (A[y * W + x] > 127) last = x; if (last - x <= r) T[y * W + x] = 1; } }
      for (let x = 0; x < W; x++) { let last = -1e9; for (let y = 0; y < H; y++) { if (T[y * W + x]) last = y; O[y * W + x] = y - last <= r ? 1 : 0; } last = 1e9; for (let y = H - 1; y >= 0; y--) { if (T[y * W + x]) last = y; if (last - y <= r) O[y * W + x] = 1; } }
      return O; };
    // the outline on frame TO from the one on FROM: the subject's colours and the colours round it, learned on FROM;
    // where it was, moved along with the picture, as a strong hint; and an outline that runs along the picture's own
    // edges (a graph cut), only near where it was
    const BIN = 16, NB = BIN ** 3, binOf = (d, j) => ((d[j] >> 4) << 8) | ((d[j + 1] >> 4) << 4) | (d[j + 2] >> 4);
    function track(from, to, S, r) {
      const A = masks[from], dA = list[from].rgba, dB = list[to].rgba, room = widen(S, r), ring = widen(A, r * 2);
      const hf = new Float64Array(NB), hb = new Float64Array(NB); let nf = 0, nb = 0;
      for (let i = 0; i < W * H; i++) { if (A[i] > 127) { hf[binOf(dA, i * 4)]++; nf++; } else if (ring[i]) { hb[binOf(dA, i * 4)]++; nb++; } }
      if (nf < 20 || nb < 20) return null;
      const cost = (h, n, b) => Math.min(12, -Math.log((h[b] + .5) / (n + .5 * NB)));
      let x0 = W, y0 = H, x1 = 0, y1 = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (room[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < x0) return null; x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
      const w = x1 - x0 + 1, h = y1 - y0 + 1, N = w * h, Q = 64, BIG = Q * 1000;
      let sum = 0, cnt = 0; const at = (x, y) => ((y0 + y) * W + x0 + x) * 4, dc = (a, b) => (dB[a] - dB[b]) ** 2 + (dB[a + 1] - dB[b + 1]) ** 2 + (dB[a + 2] - dB[b + 2]) ** 2;
      for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) { sum += dc(at(x, y), at(x + 1, y)); cnt++; }
      const beta = 1 / (2 * Math.max(1e-6, sum / Math.max(1, cnt))), gamma = 25, G = Subject.Graph(N, N * 8);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, g = (y0 + y) * W + x0 + x;
        if (!room[g]) { G.addT(i, 0, BIG); continue; }
        const b = binOf(dB, g * 4), hint = S[g] > 127 ? -1.2 : 1.2;
        G.addT(i, Math.round(Q * Math.max(0, cost(hb, nb, b) - Math.min(0, hint))), Math.round(Q * Math.max(0, cost(hf, nf, b) + Math.max(0, hint))));
        for (const [dx, dy, f] of [[1, 0, 1], [0, 1, 1], [1, 1, .7071], [-1, 1, .7071]]) { const X = x + dx, Y = y + dy; if (X < 0 || X >= w || Y >= h) continue;
          const c = Math.round(Q * gamma * f * Math.exp(-beta * dc(at(x, y), at(X, Y)))); if (c > 0) G.addEdge(i, Y * w + X, c, c); } }
      G.maxflow();
      const M = new Uint8Array(W * H); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (G.side(y * w + x)) M[(y0 + y) * W + x0 + x] = 255;
      // only the pieces that touch where it was; holes it closes round are its own
      // (and big enough: a sliver of background that came loose from it is dropped, not carried on)
      const lab = new Int32Array(W * H).fill(-1), keep = [], size = [], st = []; let id = 0;
      for (let i = 0; i < W * H; i++) if (M[i] && lab[i] < 0) { let touch = false, c = 0; st.push(i); lab[i] = id; while (st.length) { const q = st.pop(), qx = q % W; c++; if (S[q] > 127) touch = true;
          for (const n2 of [qx > 0 ? q - 1 : -1, qx < W - 1 ? q + 1 : -1, q - W, q + W]) if (n2 >= 0 && n2 < W * H && M[n2] && lab[n2] < 0) { lab[n2] = id; st.push(n2); } } keep.push(touch); size.push(c); id++; }
      const big = Math.max(0, ...size.filter((_, k) => keep[k]));
      for (let i = 0; i < W * H; i++) if (M[i] && (!keep[lab[i]] || size[lab[i]] < big / 12)) M[i] = 0;
      // a soft edge that follows the picture's own edges
      const I = new Float32Array(w * h), P = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const g = (y0 + y) * W + x0 + x, j = g * 4; I[y * w + x] = (dB[j] * .299 + dB[j + 1] * .587 + dB[j + 2] * .114) / 255; P[y * w + x] = M[g] / 255; }
      const q = Subject.guided(I, P, w, h, 2, 2e-3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) M[(y0 + y) * W + x0 + x] = Math.round(Math.max(0, Math.min(1, (q[y * w + x] - .5) * 2 + .5)) * 255);
      return M;
    }
    const follow = (from, to) => { const A = masks[from], b = boxOf(A, W, H); if (!b) { masks[to] = A; return; }
      const [dx, dy] = moved(S4[from], S4[to], A, W, b), S = shift(A, dx, dy), r = Math.round(Math.max(4, Math.min(b.x1 - b.x0, b.y1 - b.y0) * .12));
      const M = track(from, to, S, r), bb = M && boxOf(M, W, H);
      // an outline that loses most of the subject, or finds far more, is taken as lost: the last outline moved along instead
      if (!bb || bb.n < b.n * .6 || bb.n > b.n * 1.5) { lost++; masks[to] = S; }
      else masks[to] = M; };
    for (let i = i0 + 1; i < n; i++) { follow(i - 1, i); progress(.4 + .55 * ++done / n); await new Promise(r => setTimeout(r, 0)); }
    for (let i = i0 - 1; i >= 0; i--) { follow(i + 1, i); progress(.4 + .55 * ++done / n); await new Promise(r => setTimeout(r, 0)); }
    // kept as one picture: the outlines side by side, white where the subject is
    const cols = Math.max(1, Math.ceil(Math.sqrt(n * H / W))), rows = Math.ceil(n / cols), at2 = document.createElement('canvas'); at2.width = cols * W; at2.height = rows * H;
    const ag = at2.getContext('2d'); for (let i = 0; i < n; i++) { const im = new ImageData(W, H), d = im.data, A = masks[i]; for (let j = 0; j < W * H; j++) { d[j * 4] = d[j * 4 + 1] = d[j * 4 + 2] = 255; d[j * 4 + 3] = A[j]; }
      ag.putImageData(im, (i % cols) * W, Math.floor(i / cols) * H); }
    const blob = await new Promise(r => at2.toBlob(r, 'image/png')), [id] = await addAssets([new File([blob], `${V.name} outlines.png`, { type: 'image/png' })]);
    V.p.roto = { asset: id, W, H, cols, n, ts: list.map(f => +f.ct.toFixed(4)), box: box.map(v => Math.round(v)), say: `${n} frames${lost ? `, ${lost} followed by the move alone` : ''}${lost > n / 2 ? '; it was hard to follow, so draw the box closer round the subject, on a frame where it stands clear' : ''}` };
    V.p.rotoOn = true; progress(1);
    return { frames: n, lost, at: list[i0].t, asset: id, masks, W, H };
  }

  // ----- the clip, shown through its outlines -----
  const work = new Map(), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function frame(L, o, img, t) {
    if (L.type !== 'video' || !L.p.roto || !L.p.rotoOn) return null; const R = L.p.roto, atlas = imageFor(R.asset); if (!atlas?.complete || !atlas.naturalWidth) return null;
    const W = img.videoWidth || img.naturalWidth || img.width, H = img.videoHeight || img.naturalHeight || img.height; if (!W || !H) return null;
    if (!work.has(L.id)) work.set(L.id, { c: document.createElement('canvas'), m: document.createElement('canvas') });
    const { c, m } = work.get(L.id); for (const x of [c, m]) if (x.width !== W || x.height !== H) { x.width = W; x.height = H; }
    const ct = clipT(L, t), ts = R.ts; let j = 0; while (j < ts.length - 1 && ts[j + 1] <= ct) j++;
    const i2 = Math.min(ts.length - 1, j + 1), f = i2 === j ? 0 : clamp((ct - ts[j]) / ((ts[i2] - ts[j]) || 1), 0, 1);
    const gm = m.getContext('2d'); gm.setTransform(1, 0, 0, 1, 0, 0); gm.globalCompositeOperation = 'source-over'; gm.globalAlpha = 1; gm.clearRect(0, 0, W, H);
    const fe = Math.max(0, +L.p.rotoFeather || 0); gm.filter = fe ? `blur(${fe}px)` : 'none'; gm.imageSmoothingQuality = 'high';
    const tile = i => [(i % R.cols) * R.W, Math.floor(i / R.cols) * R.H, R.W, R.H];
    gm.globalAlpha = 1 - f; gm.drawImage(atlas, ...tile(j), 0, 0, W, H);
    if (f > 0) { gm.globalCompositeOperation = 'lighter'; gm.globalAlpha = f; gm.drawImage(atlas, ...tile(i2), 0, 0, W, H); }
    gm.filter = 'none'; gm.globalAlpha = 1; gm.globalCompositeOperation = 'source-over';
    const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
    g.globalCompositeOperation = L.p.rotoInvert ? 'destination-out' : 'destination-in'; g.drawImage(m, 0, 0); g.globalCompositeOperation = 'source-over';
    return c;
  }
  (window.FRAME_FIXES ||= []).unshift(frame);

  // ----- a box dragged on the canvas -----
  function pickBox(V) {
    return new Promise(res => {
      const host = cv.parentElement, ov = document.createElement('div'); ov.className = 'roto-pick'; const r0 = cv.getBoundingClientRect(), hr = host.getBoundingClientRect();
      Object.assign(ov.style, { left: r0.left - hr.left + 'px', top: r0.top - hr.top + 'px', width: r0.width + 'px', height: r0.height + 'px' });
      const bx = document.createElement('div'); bx.className = 'roto-box'; ov.appendChild(bx); host.appendChild(ov); status('Drag a box round the subject on this frame (Esc to stop)');
      let a = null; const pt = e => toCanvas(e);
      const done = v => { ov.remove(); removeEventListener('keydown', key, true); res(v); };
      const key = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); status('Stopped'); done(null); } };
      addEventListener('keydown', key, true);
      ov.addEventListener('pointerdown', e => { a = pt(e); ov.setPointerCapture(e.pointerId); e.preventDefault(); });
      ov.addEventListener('pointermove', e => { if (!a) return; const b = pt(e), k = r0.width / S.w; Object.assign(bx.style, { left: Math.min(a[0], b[0]) * k + 'px', top: Math.min(a[1], b[1]) * k + 'px', width: Math.abs(b[0] - a[0]) * k + 'px', height: Math.abs(b[1] - a[1]) * k + 'px', display: 'block' }); });
      ov.addEventListener('pointerup', e => { if (!a) return; const b = pt(e); done([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]); });
    });
  }
  // a box on the canvas into the clip's own pixels
  function toClip(V, b) {
    const o = state(V, time), v = videoEl(V), sw = v?.videoWidth || V.p.vw || o.w, sh = v?.videoHeight || V.p.vh || o.h;
    const corners = [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map(([x, y]) => { const [lx, ly] = local(V, x, y); return [(lx / Math.abs(o.w) + .5) * sw, (ly / Math.abs(o.h) + .5) * sh]; });
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    return [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys)), Math.min(sw, Math.max(...xs)), Math.min(sh, Math.max(...ys))];
  }
  async function run(V) {
    const b = await pickBox(V); if (!b) return;
    try { const r = await cutThrough(V, toClip(V, b), time, 12, f => status(`Cutting out the subject… ${Math.round(f * 100)}%`)); refresh();
      status(`${V.name} shows only the subject now: ${V.p.roto.say}`); } catch (e) { status(e.message); }
  }
  (window.LAYER_MENU ||= []).push(L => L.type !== 'video' ? [] : [
    { label: L.p.roto ? 'Cut out the subject again…' : 'Cut out the subject through the clip…', act: () => run(L) },
    ...(L.p.roto ? [{ label: L.p.rotoOn ? 'Show the whole clip' : 'Show only the cut-out', act: () => { L.p.rotoOn = !L.p.rotoOn; refresh(); } },
      { label: L.p.rotoInvert ? 'Keep the subject' : 'Keep what is round the subject', act: () => { L.p.rotoInvert = !L.p.rotoInvert; refresh(); } },
      { label: 'Soften the cut-out\'s edge…', act: async () => { const v = await UI.prompt('Soften the edge by (px, 0 for none)', String(L.p.rotoFeather || 0), 'Soften'); if (v == null) return; L.p.rotoFeather = Math.max(0, Math.min(40, +v || 0)); refresh(); } }] : [])]);
  LIVE.ops.cut_out_subject = async a => {
    const V = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === String(a.layer)); if (!V || V.type !== 'video') throw new Error(`No video clip ${JSON.stringify(a.layer)}`);
    if (a.show != null || a.keep != null || a.soften != null) {
      if (!V.p.roto) throw new Error(`${V.name} has no cut-out yet: give box first`);
      if (a.show != null) V.p.rotoOn = a.show !== 'whole'; if (a.keep != null) V.p.rotoInvert = a.keep === 'around'; if (a.soften != null) V.p.rotoFeather = Math.max(0, Math.min(40, +a.soften || 0)); refresh();
      if (!a.box) return { ok: true, message: `${V.name}: ${V.p.rotoOn ? (V.p.rotoInvert ? 'what is round the subject' : 'only the subject') : 'the whole clip'}` };
    }
    if (!Array.isArray(a.box) || a.box.length !== 4 || !a.box.every(v => Number.isFinite(+v))) throw new Error('box is [x0, y0, x1, y1] round the subject, in the clip\'s own pixels');
    const at = a.at != null ? +a.at : time, r = await cutThrough(V, a.box.map(Number), at, Math.max(4, Math.min(30, +a.fps || 12)), () => {}); refresh();
    return { ok: true, message: `${V.name} shows only the subject: ${V.p.roto.say}`, frames: r.frames, followed_by_move_alone: r.lost, outlines: r.asset };
  };
  return { cutThrough, frame, grab, pickBox, toClip };
})();
