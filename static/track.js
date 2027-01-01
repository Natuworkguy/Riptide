// ---------- Tracking and stabilizing: following what moves in a clip ----------
// Track a point: the selected layer is pinned to the spot in the video under it, and follows it from the playhead on,
// frame by frame (its place keyed every frame, its first offset from the spot kept). Two points (the selected layer
// and the one picked before it) also turn and scale it with the spot, as a sign on a wall seen by a moving camera.
// Stabilize: the shake taken out of a clip. Many small features are followed from frame to frame, the camera's move is
// worked out from where they all went (moved, turned, zoomed, the odd one that moved on its own left out), the smooth
// part of that move is kept and the rest undone by keying the clip's place, turn and size, grown just enough that its
// edges never show. "Lock" takes out the camera's move altogether, as on a tripod.
// The tracker is Lucas and Kanade's, on a pyramid of the frames (so fast moves are found as well as slow ones), checked
// back against where it started so a point that slips is let go rather than followed off.
const Track = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  // ----- images: grey, W x H, Float32 0..255 -----
  const grey = (data, W, H) => { const g = new Float32Array(W * H); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = data[j] * .299 + data[j + 1] * .587 + data[j + 2] * .114; return { g, W, H }; };
  function half(im) {
    const W = im.W >> 1, H = im.H >> 1, g = new Float32Array(W * H), s = im.g, w = im.W;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * 2 * w + x * 2; g[y * W + x] = (s[i] + s[i + 1] + s[i + w] + s[i + w + 1]) * .25; }
    return { g, W, H };
  }
  function blur(im) { // a light 1-2-1 blur, so the gradients are steady
    const { W, H, g } = im, a = new Float32Array(W * H), b = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; a[i] = (g[y * W + Math.max(0, x - 1)] + 2 * g[i] + g[y * W + Math.min(W - 1, x + 1)]) * .25; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; b[i] = (a[Math.max(0, y - 1) * W + x] + 2 * a[i] + a[Math.min(H - 1, y + 1) * W + x]) * .25; }
    return { g: b, W, H };
  }
  function pyramid(im, levels = 4) { const p = [blur(im)]; while (p.length < levels && p[p.length - 1].W >= 40 && p[p.length - 1].H >= 40) p.push(half(p[p.length - 1])); return p; }
  const at = (im, x, y) => { // bilinear, clamped at the edges
    x = clamp(x, 0, im.W - 1.001); y = clamp(y, 0, im.H - 1.001); const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * im.W + x0, g = im.g;
    return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + im.W] * (1 - fx) + g[i + im.W + 1] * fx) * fy;
  };
  // ----- following one point from one frame to the next -----
  // [x, y] in A to where it is in B, on their pyramids; null when it cannot be found
  function lk(PA, PB, x, y, r = 7) {
    let gx = 0, gy = 0;
    for (let l = PA.length - 1; l >= 0; l--) {
      const A = PA[l], B = PB[l], k = 1 / (1 << l), px = x * k, py = y * k;
      gx *= 2; gy *= 2;
      if (l === PA.length - 1) { // on the smallest frames, look round first, so a big jump is found
        gx = 0; gy = 0; let best = Infinity;
        for (let oy = -6; oy <= 6; oy++) for (let ox = -6; ox <= 6; ox++) { let e = 0;
          for (let j = -r; j <= r; j += 2) for (let i = -r; i <= r; i += 2) { const d = at(A, px + i, py + j) - at(B, px + ox + i, py + oy + j); e += d * d; if (e >= best) break; }
          if (e < best) { best = e; gx = ox; gy = oy; } }
      }
      // the window's gradients in A, once
      let a = 0, b = 0, c = 0; const n = (2 * r + 1) ** 2, IX = new Float32Array(n), IY = new Float32Array(n), I0 = new Float32Array(n);
      for (let j = -r, q = 0; j <= r; j++) for (let i = -r; i <= r; i++, q++) {
        const ix = (at(A, px + i + 1, py + j) - at(A, px + i - 1, py + j)) / 2, iy = (at(A, px + i, py + j + 1) - at(A, px + i, py + j - 1)) / 2;
        IX[q] = ix; IY[q] = iy; I0[q] = at(A, px + i, py + j); a += ix * ix; b += ix * iy; c += iy * iy;
      }
      const det = a * c - b * b; if (det < 1e-3 * n) return null;
      for (let it = 0; it < 12; it++) {
        let ex = 0, ey = 0;
        for (let j = -r, q = 0; j <= r; j++) for (let i = -r; i <= r; i++, q++) { const d = I0[q] - at(B, px + gx + i, py + gy + j); ex += d * IX[q]; ey += d * IY[q]; }
        const dx = (c * ex - b * ey) / det, dy = (a * ey - b * ex) / det; gx += dx; gy += dy;
        if (dx * dx + dy * dy < .0009) break;
      }
    }
    const nx = x + gx, ny = y + gy, B = PB[0];
    if (nx < 1 || ny < 1 || nx > B.W - 2 || ny > B.H - 2) return null;
    return [nx, ny];
  }
  // how alike the patch round A's point and B's point are, -1 to 1 (normalised cross-correlation)
  function ncc(A, ax, ay, B, bx, by, r = 7) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const p = at(A, ax + i, ay + j), q = at(B, bx + i, by + j); sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q; n++; }
    const va = saa - sa * sa / n, vb = sbb - sb * sb / n; return va < 1e-6 || vb < 1e-6 ? 0 : (sab - sa * sb / n) / Math.sqrt(va * vb);
  }
  // where to follow: points with texture both ways (Shi and Tomasi's corners), spread out, strongest first
  function corners(im, count = 60, gap = 18, margin = 16) {
    const { W, H } = im, step = 3, r = 3, found = [];
    for (let y = margin; y < H - margin; y += step) for (let x = margin; x < W - margin; x += step) {
      let a = 0, b = 0, c = 0;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const ix = (at(im, x + i + 1, y + j) - at(im, x + i - 1, y + j)) / 2, iy = (at(im, x + i, y + j + 1) - at(im, x + i, y + j - 1)) / 2; a += ix * ix; b += ix * iy; c += iy * iy; }
      const e = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b); if (e > 50) found.push([x, y, e]);
    }
    found.sort((p, q) => q[2] - p[2]); const out = [];
    for (const p of found) { if (out.every(q => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 >= gap * gap)) out.push(p); if (out.length >= count) break; }
    return out.map(([x, y]) => [x, y]);
  }
  // ----- the camera's move from where many points went: a turn, a scale and a shift (least squares, outliers out) -----
  function similarity(from, to) {
    const fit = idx => { let mx = 0, my = 0, nx = 0, ny = 0; for (const i of idx) { mx += from[i][0]; my += from[i][1]; nx += to[i][0]; ny += to[i][1]; }
      const n = idx.length; mx /= n; my /= n; nx /= n; ny /= n; let sxx = 0, sxy = 0, ss = 0;
      for (const i of idx) { const ax = from[i][0] - mx, ay = from[i][1] - my, bx = to[i][0] - nx, by = to[i][1] - ny; sxx += ax * bx + ay * by; sxy += ax * by - ay * bx; ss += ax * ax + ay * ay; }
      const a = ss ? sxx / ss : 1, b = ss ? sxy / ss : 0; return { a, b, tx: nx - (a * mx - b * my), ty: ny - (b * mx + a * my) }; };
    let idx = from.map((_, i) => i); if (idx.length < 2) return idx.length ? { a: 1, b: 0, tx: to[0][0] - from[0][0], ty: to[0][1] - from[0][1] } : { a: 1, b: 0, tx: 0, ty: 0 };
    let m = fit(idx);
    for (let pass = 0; pass < 3; pass++) {
      const err = idx.map(i => Math.hypot(m.a * from[i][0] - m.b * from[i][1] + m.tx - to[i][0], m.b * from[i][0] + m.a * from[i][1] + m.ty - to[i][1]));
      const med = [...err].sort((p, q) => p - q)[err.length >> 1], keep = idx.filter((_, k) => err[k] <= Math.max(1, med * 2.5));
      if (keep.length < 3 || keep.length === idx.length) break; idx = keep; m = fit(idx);
    }
    return m;
  }
  // ----- smoothing a path: a Gaussian of SIGMA frames, the ends held -----
  function smooth(vals, sigma) {
    if (!(sigma > 0)) return vals.map(() => vals[0]);
    const r = Math.ceil(sigma * 3), w = []; for (let k = -r; k <= r; k++) w.push(Math.exp(-k * k / (2 * sigma * sigma)));
    return vals.map((_, i) => { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const j = clamp(i + k, 0, vals.length - 1); s += vals[j] * w[k + r]; n += w[k + r]; } return s / n; });
  }

  // ----- frames of a video layer -----
  // its frames from T0 to T1, FPS a second, as grey pictures at most MAXW wide: [{t, im}] (timeline times)
  async function frames(L, t0, t1, fps, maxW = 480, progress) {
    const a = S.assets[L.p.asset], url = VURL[L.p.asset]; if (!a || !url) throw new Error('that video is not loaded');
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
    await new Promise((ok, no) => { v.addEventListener('loadeddata', ok, { once: true }); v.addEventListener('error', () => no(new Error('could not read the video')), { once: true }); });
    const k = Math.min(1, maxW / v.videoWidth), W = Math.max(16, Math.round(v.videoWidth * k)), H = Math.max(16, Math.round(v.videoHeight * k));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true }), out = [];
    const n = Math.max(2, Math.round((t1 - t0) * fps) + 1);
    for (let i = 0; i < n; i++) {
      const t = Math.min(t1, t0 + i / fps), ct = clipT(L, t);
      await new Promise(res => { if (Math.abs(v.currentTime - ct) < .001 && v.readyState >= 2) return res(); const to = setTimeout(res, 3000); v.addEventListener('seeked', () => { clearTimeout(to); res(); }, { once: true }); v.currentTime = ct; });
      g.drawImage(v, 0, 0, W, H); out.push({ t, im: grey(g.getImageData(0, 0, W, H).data, W, H) });
      progress?.(i / n);
    }
    v.removeAttribute('src'); v.load();
    return { list: out, W, H, srcW: v.videoWidth || a.w, srcH: v.videoHeight || a.h };
  }
  // a point on the canvas to a place in the video's picture (0..1 across and down), and back, through the layer's
  // place, turn and size at T
  function toClip(L, t, [x, y]) { const o = state(L, t), r = -(o.rotation || 0) * Math.PI / 180, dx = x - o.x, dy = y - o.y, sx = (o.scale || 1) * (o.sx || 1), sy = (o.scale || 1) * (o.sy || 1);
    const lx = (dx * Math.cos(r) - dy * Math.sin(r)) / sx, ly = (dx * Math.sin(r) + dy * Math.cos(r)) / sy; return [lx / o.w + .5, ly / o.h + .5]; }
  function toCanvas(L, t, [u, v]) { const o = state(L, t), r = (o.rotation || 0) * Math.PI / 180, lx = (u - .5) * o.w * (o.scale || 1) * (o.sx || 1), ly = (v - .5) * o.h * (o.scale || 1) * (o.sy || 1);
    return [o.x + lx * Math.cos(r) - ly * Math.sin(r), o.y + lx * Math.sin(r) + ly * Math.cos(r)]; }
  // follow points (in the small frames' pixels) through a list of frames: their paths, null where lost
  function follow(list, pts, r = 7) {
    const paths = pts.map(p => [p.slice()]); let prev = pyramid(list[0].im);
    const first = list[0].im;
    for (let f = 1; f < list.length; f++) {
      const next = pyramid(list[f].im);
      paths.forEach((path, i) => {
        const p = path[f - 1]; if (!p) { path.push(null); return; }
        const q = lk(prev, next, p[0], p[1], r); if (!q) { path.push(null); return; }
        // back again: a point that does not come back to where it was has slipped
        const back = lk(next, prev, q[0], q[1], r);
        if (!back || Math.hypot(back[0] - p[0], back[1] - p[1]) > 1.2 || ncc(first, path[0][0], path[0][1], list[f].im, q[0], q[1], r) < .5) { path.push(null); return; }
        path.push(q);
      });
      prev = next;
    }
    return paths;
  }
  const videoUnder = (x, y, t) => [...S.layers].reverse().find(L => L.type === 'video' && visibleAt(L, t) && (() => { const [u, v] = toClip(L, t, [x, y]); return u >= 0 && u <= 1 && v >= 0 && v <= 1; })());

  // ----- Track a point -----
  // pin layer ID to what is under it in the video (or "video": an id), from T0 to T1 (the clip's end), sampled FPS a
  // second. With "with": a second layer's id, both are tracked and ID also turns and scales with the pair.
  async function trackPoint({ id = sel, video, from = time, to, fps = 24, with: other, rotate = true } = {}, progress) {
    const T = S.layers.find(L => L.id === id); if (!T) throw new Error('pick the layer to pin first');
    if (T.type === 'video') throw new Error('pick the layer to pin, over the video, not the video itself');
    const o0 = state(T, from), V = video ? S.layers.find(L => L.id === video) : videoUnder(o0.x, o0.y, from);
    if (!V || V.type !== 'video') throw new Error('put the layer over a video clip, on the frame you want to start from');
    const end = Math.min(to ?? lout(V), lout(V)), t0 = Math.max(from, lin(V));
    if (end - t0 < .05) throw new Error('there is no more of the clip after the playhead to follow');
    const F = await api.frames(V, t0, end, fps, 480, progress), pick = L => { const s = state(L, t0), [u, v] = toClip(V, t0, [s.x, s.y]); return [u * F.W, v * F.H]; };
    const O = other ? S.layers.find(L => L.id === other) : null, pts = [pick(T), ...(O ? [pick(O)] : [])];
    const paths = follow(F.list, pts, 9), base = state(T, t0), got = [];
    // keys: where the spot is now, plus the offset the layer had from it at the start
    const c0 = toCanvas(V, t0, [pts[0][0] / F.W, pts[0][1] / F.H]), off = [base.x - c0[0], base.y - c0[1]];
    let lost = null;
    for (let f = 0; f < F.list.length; f++) {
      const p = paths[0][f]; if (!p) { lost = F.list[f].t; break; }
      const t = F.list[f].t, c = toCanvas(V, t, [p[0] / F.W, p[1] / F.H]); let ang = 0, k = 1;
      if (O && paths[1][f] && rotate) { const a0 = paths[1][0], a1 = paths[1][f], d0 = [a0[0] - pts[0][0], a0[1] - pts[0][1]], d1 = [a1[0] - p[0], a1[1] - p[1]];
        ang = (Math.atan2(d1[1], d1[0]) - Math.atan2(d0[1], d0[0])) * 180 / Math.PI; k = Math.hypot(...d1) / Math.max(1e-3, Math.hypot(...d0)); }
      const rr = ang * Math.PI / 180, ox = (off[0] * Math.cos(rr) - off[1] * Math.sin(rr)) * k, oy = (off[0] * Math.sin(rr) + off[1] * Math.cos(rr)) * k;
      got.push({ t, x: c[0] + ox, y: c[1] + oy, ang, k });
    }
    if (got.length < 2) throw new Error('the spot could not be followed: pick one with texture (a corner, a mark, an edge crossing), not a plain patch');
    for (const p of ['x', 'y', ...(O && rotate ? ['rotation', 'scale'] : [])]) { if (T.keys?.[p]) T.keys[p] = T.keys[p].filter(kf => kf.t < t0 - 1e-6 || kf.t > got[got.length - 1].t + 1e-6); }
    for (const g of got) { setKey(T, 'x', g.t, Math.round(g.x * 10) / 10, 'linear'); setKey(T, 'y', g.t, Math.round(g.y * 10) / 10, 'linear');
      if (O && rotate) { setKey(T, 'rotation', g.t, Math.round(((base.rotation || 0) + g.ang) * 100) / 100, 'linear'); setKey(T, 'scale', g.t, Math.round((base.scale || 1) * g.k * 1000) / 1000, 'linear'); } }
    T.track = { video: V.id, from: t0, to: got[got.length - 1].t, points: O ? 2 : 1 };
    return { frames: got.length, from: t0, to: got[got.length - 1].t, lost, video: V.name };
  }

  // ----- Stabilize -----
  // take the shake out of video ID from T0 to T1: SMOOTH seconds of the camera's own move are kept ("lock": true keeps
  // none); "rotate" false leaves its turn alone
  async function stabilize({ id = sel, from, to, fps = 24, smooth: sm = 1, lock = false, rotate = true } = {}, progress) {
    const V = S.layers.find(L => L.id === id); if (!V || V.type !== 'video') throw new Error('pick a video clip to steady');
    const t0 = Math.max(from ?? lin(V), lin(V)), t1 = Math.min(to ?? lout(V), lout(V)); if (t1 - t0 < .2) throw new Error('the clip is too short to steady');
    const F = await api.frames(V, t0, t1, fps, 400, progress), n = F.list.length;
    // the camera's move, frame to frame, from many points, found again where too many are lost
    const acc = [{ a: 1, b: 0, tx: 0, ty: 0 }]; let pts = corners(F.list[0].im, 80), prev = pyramid(F.list[0].im);
    let used = 0;
    for (let f = 1; f < n; f++) {
      const next = pyramid(F.list[f].im), A = [], B = [];
      for (const p of pts) { const q = lk(prev, next, p[0], p[1], 7); if (q) { const back = lk(next, prev, q[0], q[1], 7); if (back && Math.hypot(back[0] - p[0], back[1] - p[1]) < 1) { A.push(p); B.push(q); } } }
      const m = A.length >= 3 ? similarity(A, B) : { a: 1, b: 0, tx: 0, ty: 0 }; used += A.length;
      const c = acc[f - 1]; acc.push({ a: c.a * m.a - c.b * m.b, b: c.a * m.b + c.b * m.a, tx: m.a * c.tx - m.b * c.ty + m.tx, ty: m.b * c.tx + m.a * c.ty + m.ty });
      pts = B.length >= 25 ? B : corners(F.list[f].im, 80); prev = next;
    }
    // the move as a path of the picture's middle: where it goes, how far it turns, how big it gets
    const cx = F.W / 2, cy = F.H / 2, X = [], Y = [], R = [], K = [];
    for (const m of acc) { X.push(m.a * cx - m.b * cy + m.tx - cx); Y.push(m.b * cx + m.a * cy + m.ty - cy); R.push(Math.atan2(m.b, m.a)); K.push(Math.log(Math.hypot(m.a, m.b) || 1)); }
    const sig = lock ? 0 : Math.max(.5, sm * fps / 2), SX = smooth(X, sig), SY = smooth(Y, sig), SR = smooth(R, sig), SK = smooth(K, sig);
    // what to do to each frame: G = (the smooth move) after (the real move undone), so a point the camera saw at p in
    // the first frame shows where the smooth camera would have put it. G is a turn and scale B about the middle and a
    // shift T (in the small frames' pixels): G(q) = c + T + B (q - c).
    // a clip steadied before is steadied again from scratch: its old steadying keys go first
    for (const p of ['x', 'y', 'rotation', 'scale']) if (V.keys?.[p]) V.keys[p] = V.keys[p].filter(kf => kf.t < t0 - 1e-6 || kf.t > t1 + 1e-6);
    const o = state(V, t0), S0 = (o.scale || 1), px = o.w * S0 / F.W, rot0 = (o.rotation || 0) * Math.PI / 180, corr = [];
    for (let f = 0; f < n; f++) {
      const m = acc[f], k = Math.hypot(m.a, m.b) || 1, ks = Math.exp(SK[f]), dphi = SR[f] - R[f], bk = ks / k;
      const Bc = bk * Math.cos(dphi), Bs = bk * Math.sin(dphi);
      // m(c) = c + (X, Y) and the smooth one's ms(c) = c + (SX, SY); G(m(c)) = ms(c), so T = ms(c) - c - B (m(c) - c)
      const Tx = SX[f] - (Bc * X[f] - Bs * Y[f]), Ty = SY[f] - (Bs * X[f] + Bc * Y[f]);
      corr.push({ Tx, Ty, ang: rotate ? dphi : 0, k: rotate ? bk : bk });
    }
    // grown just enough that the moves never show an edge: how far each frame's corners come in
    let need = 1; const hw = F.W / 2, hh = F.H / 2;
    for (const c of corr) for (const [qx, qy] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      // where the frame's corner lands, and how much bigger it must be so the frame still covers that corner
      const bx = c.k * (Math.cos(c.ang) * qx - Math.sin(c.ang) * qy) + c.Tx, by = c.k * (Math.sin(c.ang) * qx + Math.cos(c.ang) * qy) + c.Ty;
      need = Math.max(need, Math.abs(qx) / Math.max(1, hw - Math.abs(c.Tx)) / c.k, Math.abs(qy) / Math.max(1, hh - Math.abs(c.Ty)) / c.k);
      void bx; void by;
    }
    const grow = Math.min(1.6, need * 1.01), capped = need * 1.01 > 1.6;
    F.list.forEach(({ t }, f) => { const c = corr[f], tx = c.Tx * grow * px, ty = c.Ty * grow * px;
      // the shift turned by the clip's own turn, into the canvas
      setKey(V, 'x', t, Math.round((o.x + tx * Math.cos(rot0) - ty * Math.sin(rot0)) * 10) / 10, 'linear');
      setKey(V, 'y', t, Math.round((o.y + tx * Math.sin(rot0) + ty * Math.cos(rot0)) * 10) / 10, 'linear');
      if (rotate) setKey(V, 'rotation', t, Math.round(((o.rotation || 0) + c.ang * 180 / Math.PI) * 100) / 100, 'linear');
      setKey(V, 'scale', t, Math.round(S0 * grow * c.k * 10000) / 10000, 'linear'); });
    V.steady = { from: t0, to: t1, lock, smooth: sm };
    const shake = Math.max(...corr.map(c => Math.hypot(c.Tx, c.Ty))) * px;
    return { frames: n, from: t0, to: t1, grown: Math.round((grow - 1) * 1000) / 10, edges_may_show: capped, biggest_shift_px: Math.round(shake), points_followed: Math.round(used / Math.max(1, n - 1)) };
  }

  // ----- Track a mask -----
  // a mask (a box, an oval or a pen outline) that follows what it is drawn round in a video clip, as an oval over a
  // face to blur it: its middle, and its size as the thing comes closer or goes away, is keyed every frame from FROM
  // (the playhead) to TO (the clip's end), or back to the clip's start with "back". The layer with the mask can be the
  // clip itself or a layer over it, such as an adjustment layer with a blur. Many points inside the mask are followed
  // and their shared move (a shift and a scale, the odd point that slips left out) moves the mask; points are found
  // again as old ones are lost, so it holds through a turn of the head.
  const toLocal = (L, t, [x, y]) => { const o = state(L, t), r = -(o.rotation || 0) * Math.PI / 180, dx = x - o.x, dy = y - o.y, sx = (o.scale || 1) * (o.sx || 1), sy = (o.scale || 1) * (o.sy || 1);
    return [(dx * Math.cos(r) - dy * Math.sin(r)) / sx, (dx * Math.sin(r) + dy * Math.cos(r)) / sy]; };
  const fromLocal = (L, t, [lx, ly]) => { const o = state(L, t), r = (o.rotation || 0) * Math.PI / 180, X = lx * (o.scale || 1) * (o.sx || 1), Y = ly * (o.scale || 1) * (o.sy || 1);
    return [o.x + X * Math.cos(r) - Y * Math.sin(r), o.y + X * Math.sin(r) + Y * Math.cos(r)]; };
  const sizeOf = (L, t) => { const o = state(L, t); return Math.abs((o.scale || 1) * Math.sqrt(Math.abs((o.sx || 1) * (o.sy || 1)))); };
  const inside = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  async function trackMask({ layer, id = layer ?? sel, video, from = time, to, back = false, fps = 24, size = true } = {}, progress) {
    const L = S.layers.find(l => l.id === +id) || S.layers.find(l => l.name === String(id)); if (!L) throw new Error(id == null ? 'pick the layer with the mask first' : `No layer ${JSON.stringify(id)}`);
    const o0 = state(L, from), kind = o0.mask || 'none';
    if (kind === 'none') throw new Error(`"${L.name}" has no mask: give it a box, oval or pen mask under Mask in its panel first`);
    if (kind === 'pen' && (L.p.mpts?.length || 0) < 3) throw new Error('the pen mask needs at least three points');
    // the mask's outline in the layer's own frame
    const hw = Math.abs(o0.mw) / 2, hh = Math.abs(o0.mh) / 2;
    const outline = kind === 'pen' ? L.p.mpts.map(([x, y]) => [o0.mx + x, o0.my + y])
      : kind === 'ellipse' ? Array.from({ length: 32 }, (_, i) => [o0.mx + hw * Math.cos(i * Math.PI / 16), o0.my + hh * Math.sin(i * Math.PI / 16)])
      : [[o0.mx - hw, o0.my - hh], [o0.mx + hw, o0.my - hh], [o0.mx + hw, o0.my + hh], [o0.mx - hw, o0.my + hh]];
    const mid = fromLocal(L, from, [o0.mx, o0.my]);
    const V = video != null ? S.layers.find(l => l.id === +video) || S.layers.find(l => l.name === String(video)) : L.type === 'video' ? L : videoUnder(mid[0], mid[1], from);
    if (!V || V.type !== 'video') throw new Error('put the mask over a video clip, on the frame you want to start from');
    let t0, t1;
    if (back) { t1 = Math.min(from, lout(V)); t0 = Math.max(to ?? lin(V), lin(V)); } else { t0 = Math.max(from, lin(V)); t1 = Math.min(to ?? lout(V), lout(V)); }
    if (t1 - t0 < .05) throw new Error(back ? 'there is none of the clip before the playhead to follow' : 'there is no more of the clip after the playhead to follow');
    const F = await api.frames(V, t0, t1, fps, 480, progress), list = back ? [...F.list].reverse() : F.list, tS = list[0].t;
    // the outline and its middle in the small frames' pixels
    const px = q => { const [u, v] = toClip(V, tS, fromLocal(L, tS, q)); return [u * F.W, v * F.H]; };
    const poly = outline.map(px), c0 = px([o0.mx, o0.my]);
    const xs = poly.map(q => q[0]), ys = poly.map(q => q[1]), span = Math.max(4, Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)));
    const gap = Math.max(3, Math.min(14, span / 7));
    const seed = (im, P, near = []) => corners(im, 400, gap, 6).filter(([x, y]) => inside(P, x, y) && near.every(q => Math.hypot(q[0] - x, q[1] - y) >= gap)).slice(0, 120);
    // each point: where it is now, and where it was on the first frame (ref); the move is fitted from the refs each frame,
    // so it does not drift as small errors add up
    let pts = seed(list[0].im, poly).map(p => ({ p, ref: p }));
    const want = pts.length;
    if (want < 3) throw new Error('there is too little inside the mask to follow: draw it round something with texture (a face, a sign, a car), not a plain patch');
    const moves = [{ a: 1, b: 0, tx: 0, ty: 0 }]; let prev = pyramid(list[0].im), lost = null, used = 0;
    const apply = (m, [x, y]) => [m.a * x - m.b * y + m.tx, m.b * x + m.a * y + m.ty];
    for (let f = 1; f < list.length; f++) {
      const next = pyramid(list[f].im), keep = [];
      for (const q of pts) { const n = lk(prev, next, q.p[0], q.p[1], 7); if (!n) continue; const b = lk(next, prev, n[0], n[1], 7);
        if (b && Math.hypot(b[0] - q.p[0], b[1] - q.p[1]) < 1) keep.push({ p: n, ref: q.ref }); }
      if (keep.length < 3) { lost = list[f].t; break; }
      const m = similarity(keep.map(q => q.ref), keep.map(q => q.p));
      // points that do not move with the rest (the background, a hand passing) are dropped
      const err = keep.map(q => { const e = apply(m, q.ref); return Math.hypot(e[0] - q.p[0], e[1] - q.p[1]); }), med = [...err].sort((a, b) => a - b)[err.length >> 1];
      pts = keep.filter((_, i) => err[i] <= Math.max(1.5, med * 3)); used += pts.length;
      moves.push(m);
      // found again inside where the mask is now, when many have gone
      if (pts.length < Math.max(8, want * .6)) {
        const k2 = m.a * m.a + m.b * m.b || 1, inv = ([x, y]) => { const dx = x - m.tx, dy = y - m.ty; return [(m.a * dx + m.b * dy) / k2, (-m.b * dx + m.a * dy) / k2]; };
        pts = pts.concat(seed(list[f].im, poly.map(q => apply(m, q)), pts.map(q => q.p)).map(p => ({ p, ref: inv(p) })));
      }
      prev = next;
    }
    // keys: the middle (and the size) in the masked layer's own frame
    const K0 = smooth(moves.map(m => Math.log(Math.hypot(m.a, m.b) || 1)), 1.5), K = K0.map(v => v - K0[0]), ends = [];
    for (const p of ['mx', 'my', ...(size && kind !== 'pen' ? ['mw', 'mh'] : [])]) if (L.keys?.[p]) {
      const a = Math.min(list[0].t, list[moves.length - 1].t) - 1e-6, b = Math.max(list[0].t, list[moves.length - 1].t) + 1e-6; L.keys[p] = L.keys[p].filter(kf => kf.t < a || kf.t > b); }
    const sV0 = sizeOf(V, tS), sL0 = sizeOf(L, tS);
    moves.forEach((m, f) => {
      const t = list[f].t, c = apply(m, c0), [lx, ly] = toLocal(L, t, toCanvas(V, t, [c[0] / F.W, c[1] / F.H]));
      setKey(L, 'mx', t, Math.round(lx * 10) / 10, 'linear'); setKey(L, 'my', t, Math.round(ly * 10) / 10, 'linear');
      if (size && kind !== 'pen') { const g = Math.exp(K[f]) * (sizeOf(V, t) / sV0) / (sizeOf(L, t) / sL0);
        setKey(L, 'mw', t, Math.round(o0.mw * g * 10) / 10, 'linear'); setKey(L, 'mh', t, Math.round(o0.mh * g * 10) / 10, 'linear'); }
      ends.push(t);
    });
    return { frames: moves.length, from: Math.min(...ends), to: Math.max(...ends), back: !!back, lost, video: V.name, layer: L.name,
      points_followed: Math.round(used / Math.max(1, moves.length - 1)), sized: !!(size && kind !== 'pen'),
      grew: Math.round((Math.exp(K[K.length - 1]) - 1) * 1000) / 10 };
  }

  // ----- in the editor -----
  async function run(label, job) {
    status(`${label}: reading the clip's frames…`);
    try { const r = await job(p => status(`${label}: ${Math.round(p * 100)}%`)); commit?.(); refresh(); return r; }
    catch (e) { status(e.message); throw e; }
  }
  COMMANDS.push({ group: 'Edit', label: 'Track a point (pin the selected layer to the clip under it)', keys: [], run: async () => {
    const r = await run('Tracking', p => trackPoint({}, p)).catch(() => null);
    if (r) status(`Pinned for ${(r.to - r.from).toFixed(1)} s, ${r.frames} frames${r.lost != null ? `; the spot was lost at ${r.lost.toFixed(2)} s` : ''}`); } });
  COMMANDS.push({ group: 'Edit', label: 'Track two points (pin, turn and scale with them)', keys: [], run: async () => {
    const two = selLayers?.() || []; if (two.length !== 2) return status('Select two layers over the clip: the one to pin, and a second spot (Shift-click)');
    const r = await run('Tracking', p => trackPoint({ id: two[0].id, with: two[1].id }, p)).catch(() => null);
    if (r) status(`Pinned, turning and scaling with the clip for ${(r.to - r.from).toFixed(1)} s`); } });
  for (const [label, opts] of [['Stabilize clip', {}], ['Stabilize clip: lock it (as on a tripod)', { lock: true }], ['Stabilize clip: gently (keep more of the move)', { smooth: 2.5 }]])
    COMMANDS.push({ group: 'Edit', label, keys: [], run: async () => {
      const r = await run('Steadying', p => stabilize(opts, p)).catch(() => null);
      if (r) status(`Steadied ${(r.to - r.from).toFixed(1)} s: up to ${r.biggest_shift_px} px of shake undone, the clip grown ${r.grown}% to hide its edges`); } });
  for (const [label, back] of [['Track mask forward (it follows what it is drawn round, to the clip\'s end)', false], ['Track mask backward (to the clip\'s start)', true]])
    COMMANDS.push({ group: 'Edit', label, keys: [], run: () => trackMaskNow(back) });
  async function trackMaskNow(back) {
    const r = await run('Tracking the mask', p => trackMask({ back }, p)).catch(() => null);
    if (r) status(`The mask follows for ${(r.to - r.from).toFixed(1)} s, ${r.frames} frames${r.lost != null ? `; it was lost at ${r.lost.toFixed(2)} s` : ''}`);
  }
  Object.assign(LIVE.ops, {
    track_mask: async a => { const r = await trackMask(a || {}); refresh(); return { ok: true, message: `the mask on "${r.layer}" follows "${r.video}" for ${(r.to - r.from).toFixed(2)} s (${r.frames} frames)${r.lost != null ? `, lost at ${r.lost.toFixed(2)} s` : ''}`, ...r }; },
    track_point: async a => { const r = await trackPoint(a || {}); refresh(); return { ok: true, message: `pinned for ${(r.to - r.from).toFixed(2)} s (${r.frames} frames)${r.lost != null ? `, lost at ${r.lost.toFixed(2)} s` : ''}`, ...r }; },
    stabilize: async a => { const r = await stabilize(a || {}); refresh(); return { ok: true, message: `steadied ${(r.to - r.from).toFixed(2)} s, grown ${r.grown}%`, ...r }; },
  });
  // (frames is looked up here when it is used, so a test can hand in frames of its own)
  const api = { grey, pyramid, lk, ncc, corners, similarity, smooth, follow, frames, trackPoint, trackMask, trackMaskNow, stabilize, toClip, toCanvas };
  return api;
})();
