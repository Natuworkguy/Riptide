// The magnetic lasso's line: it clings to the strongest edges in the picture between the points it has fixed and the
// pointer, so a rough line drawn near an outline lands right on it. The picture's edges become a cost to walk over
// (low on an edge, high on flat ground), and each piece of the line is the cheapest walk between its two ends,
// worked out in a window round them. Points are fixed as the line grows, so the part behind the pointer stays put.
const Livewire = (() => {
  const MAX = 1024, CACHE = new WeakMap();
  // the cost of standing on each pixel of a picture, on a copy at most MAX a side
  function costOf(pic) {
    const w0 = pic.naturalWidth || pic.width, h0 = pic.naturalHeight || pic.height, sig = pic._sig ?? '', had = CACHE.get(pic);
    if (had && had.sig === sig && had.w0 === w0 && had.h0 === h0) return had;
    const k = Math.min(1, MAX / Math.max(w0, h0)), W = Math.max(2, Math.round(w0 * k)), H = Math.max(2, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(pic, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, Y = new Float32Array(W * H);
    for (let i = 0, j = 0; j < Y.length; i += 4, j++) Y[j] = (.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]) * (d[i + 3] / 255);
    // a light blur first, so grain and jpeg blocks don't pull the line about
    const B = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0;
      for (let v = -1; v <= 1; v++) { const yy = y + v; if (yy < 0 || yy >= H) continue; for (let u = -1; u <= 1; u++) { const xx = x + u; if (xx < 0 || xx >= W) continue; const q = (u === 0 ? 2 : 1) * (v === 0 ? 2 : 1); s += Y[yy * W + xx] * q; n += q; } }
      B[y * W + x] = s / n; }
    const G = new Float32Array(W * H), GX = new Float32Array(W * H), GY = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x;
      const gx = B[i - W + 1] + 2 * B[i + 1] + B[i + W + 1] - B[i - W - 1] - 2 * B[i - 1] - B[i + W - 1];
      const gy = B[i + W - 1] + 2 * B[i + W] + B[i + W + 1] - B[i - W - 1] - 2 * B[i - W] - B[i - W + 1]; G[i] = Math.hypot(gx, gy); GX[i] = gx; GY[i] = gy; }
    // edges measured against the picture's own strong edges (its 97th percentile), so one hard edge doesn't flatten the rest
    const s = []; for (let i = 0; i < G.length; i += 7) s.push(G[i]); s.sort((a, b) => a - b); const ref = Math.max(8, s[Math.floor(s.length * .97)] || 1);
    const C = new Float32Array(W * H); for (let i = 0; i < C.length; i++) { const e = Math.min(1, G[i] / ref); C[i] = .04 + .96 * (1 - e) ** 2; }
    const out = { W, H, k, C, G, GX, GY, sig, w0, h0 }; CACHE.set(pic, out); return out;
  }
  // the strongest edge within R grid pixels of a point (nearer ones a little favoured), in grid pixels
  function snap(cm, p, R = 6) {
    const { W, H, G } = cm, x0 = Math.round(p[0]), y0 = Math.round(p[1]); let best = [Math.max(0, Math.min(W - 1, x0)), Math.max(0, Math.min(H - 1, y0))], bv = -1;
    for (let y = Math.max(1, y0 - R); y <= Math.min(H - 2, y0 + R); y++) for (let x = Math.max(1, x0 - R); x <= Math.min(W - 2, x0 + R); x++) {
      const r = Math.hypot(x - x0, y - y0); if (r > R) continue; const v = G[y * W + x] * (1 - .5 * r / (R + 1)); if (v > bv) { bv = v; best = [x, y]; } }
    return best;
  }
  // the cheapest walk from A to B (grid pixels) inside a window round them; a list of grid points from A to B
  function path(cm, A, B) {
    const { W, H, C } = cm, a = [Math.round(A[0]), Math.round(A[1])], b = [Math.round(B[0]), Math.round(B[1])], dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (dist < 1) return [a];
    const m = Math.round(Math.max(12, dist * .35)), x0 = Math.max(0, Math.min(a[0], b[0]) - m), y0 = Math.max(0, Math.min(a[1], b[1]) - m);
    const x1 = Math.min(W - 1, Math.max(a[0], b[0]) + m), y1 = Math.min(H - 1, Math.max(a[1], b[1]) + m), w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h;
    const D = new Float32Array(n).fill(Infinity), P = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    const ia = (a[1] - y0) * w + (a[0] - x0), ib = (b[1] - y0) * w + (b[0] - x0);
    // a binary heap of [cost, index]
    let hk = new Float32Array(1024), hv = new Int32Array(1024), hn = 0;
    const push = (k, v) => { if (hn === hk.length) { const k2 = new Float32Array(hn * 2), v2 = new Int32Array(hn * 2); k2.set(hk); v2.set(hv); hk = k2; hv = v2; }
      let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
    const pop = () => { const v = hv[0], k = hk[--hn], x = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = x; return v; };
    D[ia] = 0; push(0, ia); const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1], LEN = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
    while (hn) { const i = pop(); if (done[i]) continue; done[i] = 1; if (i === ib) break;
      const x = i % w, y = (i - x) / w, di = D[i];
      for (let q = 0; q < 8; q++) { const xx = x + DX[q], yy = y + DY[q]; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (done[j]) continue;
        const nd = di + C[(yy + y0) * W + xx + x0] * LEN[q]; if (nd < D[j]) { D[j] = nd; P[j] = i; push(nd, j); } } }
    if (P[ib] < 0) return [a, b];
    const out = []; for (let i = ib; i >= 0; i = i === ia ? -1 : P[i]) out.push([i % w + x0, Math.floor(i / w) + y0]);
    return out.reverse();
  }
  // fewer points along a walk, none more than TOL grid pixels off it; a walk that comes back near its start is thinned
  // in two halves, split at the point farthest from the start, since a line from the start to itself measures nothing
  function thin(pts, tol = .7) {
    if (pts.length < 3) return pts.slice();
    if (Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) < 2 * tol + 2) {
      let m = 0, md = -1; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > md) { md = d; m = i; } }
      if (m > 0 && m < pts.length - 1) return thin(pts.slice(0, m + 1), tol).concat(thin(pts.slice(m), tol).slice(1));
    } const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
    while (st.length) { const [i, j] = st.pop(); const [ax, ay] = pts[i], [bx, by] = pts[j], L = Math.hypot(bx - ax, by - ay) || 1; let bd = -1, bk = -1;
      for (let k = i + 1; k < j; k++) { const d = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / L; if (d > bd) { bd = d; bk = k; } }
      if (bd > tol) { keep[bk] = 1; st.push([i, bk], [bk, j]); } }
    return pts.filter((_, i) => keep[i]);
  }
  const lenOf = pts => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
  // a line being drawn: points fixed so far, and the live piece from the last fixed point to the pointer
  function start(pic, p, o = {}) {
    const cm = costOf(pic), a = snap(cm, [p[0] * cm.k - .5, p[1] * cm.k - .5], o.reach ?? 6);
    return { cm, anchors: [a], fixed: [a], live: [], every: o.every ?? 40, reach: o.reach ?? 6 };
  }
  // the pointer at P (picture pixels): the live piece follows it, and its older part is fixed once it is long enough
  function move(st, p) {
    const { cm } = st, to = snap(cm, [p[0] * cm.k - .5, p[1] * cm.k - .5], st.reach); let live = path(cm, st.anchors[st.anchors.length - 1], to);
    if (lenOf(live) > st.every) {
      // fix the walk up to where it is half the spacing from the pointer, which has stopped changing by then
      let s = 0, cut = live.length - 1; const L0 = lenOf(live); for (let i = 1; i < live.length; i++) { s += Math.hypot(live[i][0] - live[i - 1][0], live[i][1] - live[i - 1][1]); if (s >= L0 - st.every / 2) { cut = i; break; } }
      st.fixed.push(...live.slice(1, cut + 1)); st.anchors.push(live[cut]); live = path(cm, live[cut], to);
    }
    st.live = live; return st;
  }
  // a point fixed by hand, where the pointer is now
  function pin(st) { if (st.live.length > 1) { st.fixed.push(...st.live.slice(1)); st.anchors.push(st.live[st.live.length - 1]); st.live = []; } return st; }
  // a point of the walk set where the edge is strongest across it, to a fraction of a pixel: the walk steps from pixel
  // to pixel, and an edge lies between two of them
  function onEdge(cm, [x, y]) {
    const { W, H, G, GX, GY } = cm, i = y * W + x; if (x < 2 || y < 2 || x > W - 3 || y > H - 3) return [x, y];
    const m = Math.hypot(GX[i], GY[i]); if (m < 1e-6) return [x, y]; const nx = GX[i] / m, ny = GY[i] / m;
    const at = (u, v) => { const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, j = y0 * W + x0; return G[j] * (1 - fx) * (1 - fy) + G[j + 1] * fx * (1 - fy) + G[j + W] * (1 - fx) * fy + G[j + W + 1] * fx * fy; };
    const a = at(x - nx, y - ny), b = G[i], c = at(x + nx, y + ny), den = a - 2 * b + c; if (!(den < -1e-6)) return [x, y];
    const o = Math.max(-1, Math.min(1, .5 * (a - c) / den)); return [x + o * nx, y + o * ny];
  }
  // the outline so far, in picture pixels; CLOSE walks back to the start along the edges too
  function points(st, close = false) {
    let g = st.fixed.concat(st.live.slice(1));
    if (close && g.length > 2) { const back = path(st.cm, g[g.length - 1], g[0]); g = g.concat(back.slice(1, -1)); }
    // a grid pixel's middle is half a pixel in from its corner, in the picture's own measure as on the canvas
    const k = st.cm.k, at = v => Math.round((v + .5) / k * 10) / 10; return thin(g.map(q => onEdge(st.cm, q)), close ? .7 : .5).map(([x, y]) => [at(x), at(y)]);
  }
  // a rough outline (picture pixels) laid onto the picture's edges in one go, closed: for agents and tests
  function trace(pic, rough, o = {}) {
    if (!Array.isArray(rough) || rough.length < 3) throw new Error('A magnetic lasso needs at least three points round the thing');
    const st = start(pic, rough[0], o); for (let i = 1; i < rough.length; i++) {
      // the walk between two given points is fixed at each one, the rough points standing for clicks
      const a = rough[i - 1], b = rough[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * st.cm.k / (st.every / 2)));
      for (let s = 1; s <= n; s++) move(st, [a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n]);
      pin(st);
    }
    return points(st, true);
  }
  return { costOf, snap, path, thin, start, move, pin, points, trace };
})();
