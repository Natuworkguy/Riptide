// Select subject: draw a box round what you want and the selection finds its outline, as the object selection tools
// do. It learns the colours inside the box and the colours outside it (a handful of colour clusters each), then
// splits the box into subject and background so that each pixel goes with the colours it is most like and the
// outline runs along the picture's own edges, a few rounds over (graph cut). It works small and fast, then the edge
// is brought back to the picture's full size along its edges (a guided filter), so hair and fur keep some softness.
// Used by the Subject selection in Paint and select (pixels.js) and by agents through paint_pixels. Plain JavaScript
// with no page needed, so it is tested on its own.
const Subject = (() => {
  // ---------- max flow, min cut (Boykov and Kolmogorov's search trees) ----------
  // Nodes 0..n-1, each with a capacity from the source (+) or to the sink (-); edges in pairs (e, e ^ 1), each with its
  // own residual capacity. Integers kept in doubles, so the sums are exact.
  function Graph(n, edgeHint = n * 8) {
    const TERMINAL = -2, ORPHAN = -3, NONE = -1;
    let cap = edgeHint, E = 0;
    let head = new Int32Array(cap), next = new Int32Array(cap), rcap = new Float64Array(cap);
    const first = new Int32Array(n).fill(-1), tr = new Float64Array(n), parent = new Int32Array(n).fill(NONE);
    const sink = new Uint8Array(n), ts = new Int32Array(n), dist = new Int32Array(n), inQ = new Uint8Array(n);
    const grow = () => { cap *= 2; const h = new Int32Array(cap), nx = new Int32Array(cap), r = new Float64Array(cap); h.set(head); nx.set(next); r.set(rcap); head = h; next = nx; rcap = r; };
    function addEdge(i, j, cij, cji) {
      if (E + 2 > cap) grow();
      head[E] = j; next[E] = first[i]; rcap[E] = cij; first[i] = E; E++;
      head[E] = i; next[E] = first[j]; rcap[E] = cji; first[j] = E; E++;
    }
    function addT(i, toSource, toSink) { tr[i] += toSource - toSink; }
    function maxflow() {
      let flow = 0, TIME = 0;
      // active nodes: a ring of indices
      let Q = new Int32Array(Math.max(16, n * 2)), qh = 0, qt = 0, qn = 0;
      const push = i => { if (inQ[i]) return; inQ[i] = 1; if (qn === Q.length) { const R = new Int32Array(Q.length * 2); for (let k = 0; k < qn; k++) R[k] = Q[(qh + k) % Q.length]; Q = R; qh = 0; qt = qn; } Q[qt] = i; qt = (qt + 1) % Q.length; qn++; };
      const pop = () => { while (qn) { const i = Q[qh]; qh = (qh + 1) % Q.length; qn--; inQ[i] = 0; if (parent[i] !== NONE) return i; } return -1; };
      const orphans = []; let oh = 0;
      const orphan = i => { parent[i] = ORPHAN; orphans.push(i); };
      for (let i = 0; i < n; i++) {
        if (tr[i] > 0) { sink[i] = 0; parent[i] = TERMINAL; ts[i] = 0; dist[i] = 1; push(i); }
        else if (tr[i] < 0) { sink[i] = 1; parent[i] = TERMINAL; ts[i] = 0; dist[i] = 1; push(i); }
      }
      let cur = -1;
      for (;;) {
        let i = cur; if (i >= 0 && parent[i] === NONE) i = -1;
        if (i < 0) { i = pop(); if (i < 0) break; }
        // grow the tree i is in, until it meets the other
        let mid = -1;
        if (!sink[i]) {
          for (let e = first[i]; e >= 0; e = next[e]) if (rcap[e] > 0) {
            const j = head[e];
            if (parent[j] === NONE) { sink[j] = 0; parent[j] = e ^ 1; ts[j] = ts[i]; dist[j] = dist[i] + 1; push(j); }
            else if (sink[j]) { mid = e; break; }
            else if (ts[j] <= ts[i] && dist[j] > dist[i]) { parent[j] = e ^ 1; ts[j] = ts[i]; dist[j] = dist[i] + 1; }
          }
        } else {
          for (let e = first[i]; e >= 0; e = next[e]) if (rcap[e ^ 1] > 0) {
            const j = head[e];
            if (parent[j] === NONE) { sink[j] = 1; parent[j] = e ^ 1; ts[j] = ts[i]; dist[j] = dist[i] + 1; push(j); }
            else if (!sink[j]) { mid = e ^ 1; break; }
            else if (ts[j] <= ts[i] && dist[j] > dist[i]) { parent[j] = e ^ 1; ts[j] = ts[i]; dist[j] = dist[i] + 1; }
          }
        }
        TIME++;
        if (mid < 0) { cur = -1; continue; }
        cur = i;
        // augment along source ... head[mid ^ 1] -mid-> head[mid] ... sink
        let b = rcap[mid];
        for (let k = head[mid ^ 1]; ; ) { const a = parent[k]; if (a === TERMINAL) { b = Math.min(b, tr[k]); break; } b = Math.min(b, rcap[a ^ 1]); k = head[a]; }
        for (let k = head[mid]; ; ) { const a = parent[k]; if (a === TERMINAL) { b = Math.min(b, -tr[k]); break; } b = Math.min(b, rcap[a]); k = head[a]; }
        rcap[mid ^ 1] += b; rcap[mid] -= b;
        for (let k = head[mid ^ 1]; ; ) { const a = parent[k]; if (a === TERMINAL) { tr[k] -= b; if (!tr[k]) orphan(k); break; } rcap[a] += b; rcap[a ^ 1] -= b; if (!rcap[a ^ 1]) orphan(k); k = head[a]; }
        for (let k = head[mid]; ; ) { const a = parent[k]; if (a === TERMINAL) { tr[k] += b; if (!tr[k]) orphan(k); break; } rcap[a ^ 1] += b; rcap[a] -= b; if (!rcap[a]) orphan(k); k = head[a]; }
        flow += b;
        // adopt the orphans, or free them
        TIME++;
        while (oh < orphans.length) {
          const o = orphans[oh++]; const S0 = !sink[o];
          let best = NONE, dmin = Infinity;
          for (let a0 = first[o]; a0 >= 0; a0 = next[a0]) {
            if (!(S0 ? rcap[a0 ^ 1] : rcap[a0])) continue;
            let j = head[a0]; if (sink[j] === (S0 ? 1 : 0) || parent[j] === NONE) continue;
            let d = 0;
            for (;;) {
              if (ts[j] === TIME) { d += dist[j]; break; }
              const a = parent[j]; d++;
              if (a === TERMINAL) { ts[j] = TIME; dist[j] = 1; break; }
              if (a === ORPHAN) { d = Infinity; break; }
              j = head[a];
            }
            if (d < Infinity) {
              if (d < dmin) { best = a0; dmin = d; }
              for (j = head[a0]; ts[j] !== TIME; j = head[parent[j]]) { ts[j] = TIME; dist[j] = d--; }
            }
          }
          parent[o] = best;
          if (best !== NONE) { ts[o] = TIME; dist[o] = dmin + 1; continue; }
          for (let a0 = first[o]; a0 >= 0; a0 = next[a0]) {
            const j = head[a0], a = parent[j]; if (sink[j] === (S0 ? 1 : 0) || a === NONE) continue;
            if (S0 ? rcap[a0 ^ 1] : rcap[a0]) push(j);
            if (a !== TERMINAL && a !== ORPHAN && head[a] === o) orphan(j);
          }
        }
        orphans.length = 0; oh = 0;
      }
      return flow;
    }
    // after maxflow: on the source's side (1) or the sink's (0); a node in neither tree goes with the sink
    const side = i => parent[i] !== NONE && !sink[i] ? 1 : 0;
    return { addEdge, addT, maxflow, side };
  }

  // ---------- colour clusters (a Gaussian mixture of K) ----------
  function mixture(K) {
    const w = new Float64Array(K), mu = new Float64Array(K * 3), inv = new Float64Array(K * 9), lnorm = new Float64Array(K);
    let used = 0;
    // fit to samples (3 numbers each) given each one's cluster
    function fit(X, lab, n) {
      const cnt = new Float64Array(K), s = new Float64Array(K * 3), ss = new Float64Array(K * 9);
      for (let i = 0; i < n; i++) { const k = lab[i], r = X[i * 3], g = X[i * 3 + 1], b = X[i * 3 + 2]; cnt[k]++; s[k * 3] += r; s[k * 3 + 1] += g; s[k * 3 + 2] += b;
        const v = [r, g, b]; for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) ss[k * 9 + p * 3 + q] += v[p] * v[q]; }
      used = 0;
      for (let k = 0; k < K; k++) {
        w[k] = n ? cnt[k] / n : 0; if (!cnt[k]) { lnorm[k] = -Infinity; continue; } used++;
        const m = [s[k * 3] / cnt[k], s[k * 3 + 1] / cnt[k], s[k * 3 + 2] / cnt[k]]; mu.set(m, k * 3);
        const C = new Float64Array(9); for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) C[p * 3 + q] = ss[k * 9 + p * 3 + q] / cnt[k] - m[p] * m[q];
        for (let p = 0; p < 3; p++) C[p * 4] += 4;   // a little spread, so a flat colour is not a point
        const det = C[0] * (C[4] * C[8] - C[5] * C[7]) - C[1] * (C[3] * C[8] - C[5] * C[6]) + C[2] * (C[3] * C[7] - C[4] * C[6]);
        const I = [C[4] * C[8] - C[5] * C[7], C[2] * C[7] - C[1] * C[8], C[1] * C[5] - C[2] * C[4], C[5] * C[6] - C[3] * C[8], C[0] * C[8] - C[2] * C[6], C[2] * C[3] - C[0] * C[5], C[3] * C[7] - C[4] * C[6], C[1] * C[6] - C[0] * C[7], C[0] * C[4] - C[1] * C[3]];
        for (let q = 0; q < 9; q++) inv[k * 9 + q] = I[q] / det;
        lnorm[k] = Math.log(w[k]) - .5 * Math.log(Math.max(1e-12, det)) - 1.5 * Math.log(2 * Math.PI);
      }
    }
    // the log of each cluster's share of a colour, the best cluster, and -log of the mixture's
    const lk = new Float64Array(K);
    function score(r, g, b) {
      let best = 0, top = -Infinity;
      for (let k = 0; k < K; k++) {
        if (lnorm[k] === -Infinity) { lk[k] = -Infinity; continue; }
        const x = r - mu[k * 3], y = g - mu[k * 3 + 1], z = b - mu[k * 3 + 2], o = k * 9;
        const q = x * (inv[o] * x + inv[o + 1] * y + inv[o + 2] * z) + y * (inv[o + 3] * x + inv[o + 4] * y + inv[o + 5] * z) + z * (inv[o + 6] * x + inv[o + 7] * y + inv[o + 8] * z);
        lk[k] = lnorm[k] - .5 * q; if (lk[k] > top) { top = lk[k]; best = k; }
      }
      let s = 0; for (let k = 0; k < K; k++) if (lk[k] > -Infinity) s += Math.exp(lk[k] - top);
      return { best, cost: -(top + Math.log(s)) };
    }
    return { fit, score, get used() { return used; } };
  }
  // K clusters for n samples by k-means (seeded from far-apart samples), as each sample's cluster
  function kmeans(X, n, K) {
    const lab = new Int32Array(n); if (!n) return lab;
    const C = new Float64Array(K * 3), D = new Float64Array(n).fill(Infinity);
    C.set([X[0], X[1], X[2]], 0);
    for (let k = 1; k < K; k++) {
      let far = 0;
      for (let i = 0; i < n; i++) { const p = k - 1, d = (X[i * 3] - C[p * 3]) ** 2 + (X[i * 3 + 1] - C[p * 3 + 1]) ** 2 + (X[i * 3 + 2] - C[p * 3 + 2]) ** 2; if (d < D[i]) D[i] = d; if (D[i] > D[far]) far = i; }
      C.set([X[far * 3], X[far * 3 + 1], X[far * 3 + 2]], k * 3);
    }
    for (let it = 0; it < 8; it++) {
      const s = new Float64Array(K * 3), c = new Float64Array(K);
      for (let i = 0; i < n; i++) { let b = 0, bd = Infinity; for (let k = 0; k < K; k++) { const d = (X[i * 3] - C[k * 3]) ** 2 + (X[i * 3 + 1] - C[k * 3 + 1]) ** 2 + (X[i * 3 + 2] - C[k * 3 + 2]) ** 2; if (d < bd) { bd = d; b = k; } } lab[i] = b; c[b]++; s[b * 3] += X[i * 3]; s[b * 3 + 1] += X[i * 3 + 1]; s[b * 3 + 2] += X[i * 3 + 2]; }
      for (let k = 0; k < K; k++) if (c[k]) { C[k * 3] = s[k * 3] / c[k]; C[k * 3 + 1] = s[k * 3 + 1] / c[k]; C[k * 3 + 2] = s[k * 3 + 2] / c[k]; }
    }
    return lab;
  }

  // ---------- the cut ----------
  // IMG: { data (RGBA), width, height }; BOX: [x0, y0, x1, y1] in its pixels. The answer: a Uint8Array of how much
  // each pixel is the subject (0 to 255), and the box it was worked in.
  function cut(img, box, { rounds = 5, work = 300, K = 5 } = {}) {
    const W = img.width, H = img.height, D = img.data;
    let [x0, y0, x1, y1] = box.map(Number); if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0];
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
    if (x1 - x0 < 4 || y1 - y0 < 4) throw new Error('Draw a bigger box round the subject');
    if ((x1 - x0) * (y1 - y0) > W * H * .98) throw new Error('Draw the box round the subject, a little inside the picture\'s edges, so some background shows round it');
    // the part worked in: the box and a margin round it, made small
    const mx = Math.max(6, Math.round((x1 - x0) * .08)), my = Math.max(6, Math.round((y1 - y0) * .08));
    const cx0 = Math.max(0, x0 - mx), cy0 = Math.max(0, y0 - my), cx1 = Math.min(W, x1 + mx), cy1 = Math.min(H, y1 + my), CW = cx1 - cx0, CH = cy1 - cy0;
    const s = Math.min(1, work / Math.max(CW, CH)), w = Math.max(4, Math.round(CW * s)), h = Math.max(4, Math.round(CH * s)), N = w * h;
    const px = new Float32Array(N * 3), fixedBg = new Uint8Array(N);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // the average of the full-size pixels this one covers
      const ax = cx0 + Math.floor(x * CW / w), bx = Math.max(ax + 1, cx0 + Math.floor((x + 1) * CW / w)), ay = cy0 + Math.floor(y * CH / h), by = Math.max(ay + 1, cy0 + Math.floor((y + 1) * CH / h));
      let r = 0, g = 0, b = 0, c = 0; for (let yy = ay; yy < by; yy++) for (let xx = ax; xx < bx; xx++) { const j = (yy * W + xx) * 4; r += D[j]; g += D[j + 1]; b += D[j + 2]; c++; }
      const i = y * w + x; px[i * 3] = r / c; px[i * 3 + 1] = g / c; px[i * 3 + 2] = b / c;
      const fx = cx0 + (x + .5) * CW / w, fy = cy0 + (y + .5) * CH / h; if (fx < x0 || fx >= x1 || fy < y0 || fy >= y1) fixedBg[i] = 1;
    }
    // background colours: everything outside the box, sampled over the whole picture
    const step = Math.max(1, Math.round(Math.sqrt(W * H / 30000))), outS = [];
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) if (x < x0 || x >= x1 || y < y0 || y >= y1) { const j = (y * W + x) * 4; outS.push(D[j], D[j + 1], D[j + 2]); }
    const nOut = outS.length / 3; if (nOut < 20) throw new Error('Leave some background round the subject inside the picture');
    // neighbours: right, down, down-right, down-left, with how alike they are
    const NB = [[1, 0, 1], [0, 1, 1], [1, 1, Math.SQRT1_2], [-1, 1, Math.SQRT1_2]];
    let sum = 0, cnt = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [dx, dy] of NB) { const X = x + dx, Y = y + dy; if (X < 0 || X >= w || Y >= h) continue; const i = y * w + x, j = Y * w + X; sum += (px[i * 3] - px[j * 3]) ** 2 + (px[i * 3 + 1] - px[j * 3 + 1]) ** 2 + (px[i * 3 + 2] - px[j * 3 + 2]) ** 2; cnt++; }
    const beta = 1 / (2 * Math.max(1e-6, sum / cnt)), gamma = 50, Q = 64;
    const nl = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [dx, dy, f] of NB) { const X = x + dx, Y = y + dy; if (X < 0 || X >= w || Y >= h) continue; const i = y * w + x, j = Y * w + X;
      const d = (px[i * 3] - px[j * 3]) ** 2 + (px[i * 3 + 1] - px[j * 3 + 1]) ** 2 + (px[i * 3 + 2] - px[j * 3 + 2]) ** 2; nl.push(i, j, Math.round(Q * gamma * f * Math.exp(-beta * d))); }
    const BIG = Q * gamma * 16;
    let fg = new Uint8Array(N); for (let i = 0; i < N; i++) fg[i] = fixedBg[i] ? 0 : 1;
    const fgM = mixture(K), bgM = mixture(K);
    for (let r = 0; r < rounds; r++) {
      // learn the two sets of colours from the pixels as they stand (the background also from outside the box)
      const fs = [], bs = outS.slice();
      for (let i = 0; i < N; i++) (fg[i] ? fs : bs).push(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
      if (fs.length < 3 * 8) break;
      const FX = Float64Array.from(fs), BX = Float64Array.from(bs), nf = FX.length / 3, nb = BX.length / 3;
      if (r === 0) { fgM.fit(FX, kmeans(FX, nf, K), nf); bgM.fit(BX, kmeans(BX, nb, K), nb); }
      else {
        const lf = new Int32Array(nf), lb = new Int32Array(nb);
        for (let i = 0; i < nf; i++) lf[i] = fgM.score(FX[i * 3], FX[i * 3 + 1], FX[i * 3 + 2]).best;
        for (let i = 0; i < nb; i++) lb[i] = bgM.score(BX[i * 3], BX[i * 3 + 1], BX[i * 3 + 2]).best;
        fgM.fit(FX, lf, nf); bgM.fit(BX, lb, nb);
      }
      const G = Graph(N, nl.length / 3 * 2 + 16);
      for (let i = 0; i < N; i++) {
        if (fixedBg[i]) { G.addT(i, 0, BIG); continue; }
        const r_ = px[i * 3], g_ = px[i * 3 + 1], b_ = px[i * 3 + 2], cf = Math.min(60, fgM.score(r_, g_, b_).cost), cb = Math.min(60, bgM.score(r_, g_, b_).cost);
        // the cost of calling it background goes to the source's side, of calling it subject to the sink's
        G.addT(i, Math.round(Q * cb), Math.round(Q * cf));
      }
      for (let k = 0; k < nl.length; k += 3) if (nl[k + 2] > 0) G.addEdge(nl[k], nl[k + 1], nl[k + 2], nl[k + 2]);
      G.maxflow();
      const nf2 = new Uint8Array(N); let changed = 0; for (let i = 0; i < N; i++) { nf2[i] = fixedBg[i] ? 0 : G.side(i); if (nf2[i] !== fg[i]) changed++; }
      fg = nf2; if (changed < N * .001) break;
    }
    // specks dropped: only pieces of the subject at least a fiftieth the size of the biggest stay
    {
      const lab = new Int32Array(N).fill(-1), sizes = []; let id = 0;
      for (let i = 0; i < N; i++) if (fg[i] && lab[i] < 0) { const st = [i]; lab[i] = id; let c = 0; while (st.length) { const q = st.pop(); c++; const x = q % w, y = (q - x) / w; for (const n2 of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1]) if (n2 >= 0 && fg[n2] && lab[n2] < 0) { lab[n2] = id; st.push(n2); } } sizes.push(c); id++; }
      const big = Math.max(0, ...sizes); for (let i = 0; i < N; i++) if (fg[i] && sizes[lab[i]] < big / 50) fg[i] = 0;
    }
    // back to full size: the small answer stretched (bilinear), then its edge pulled onto the picture's own edges
    const P = new Float32Array(CW * CH), I = new Float32Array(CW * CH);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const sx = Math.max(0, Math.min(w - 1, (x + .5) * w / CW - .5)), sy = Math.max(0, Math.min(h - 1, (y + .5) * h / CH - .5)), ix = Math.min(w - 2, sx | 0), iy = Math.min(h - 2, sy | 0), fx = sx - ix, fy = sy - iy;
      const a = fg[iy * w + ix], b = fg[iy * w + ix + 1], c = fg[(iy + 1) * w + ix], d = fg[(iy + 1) * w + ix + 1];
      P[y * CW + x] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
      const j = ((cy0 + y) * W + cx0 + x) * 4; I[y * CW + x] = (.299 * D[j] + .587 * D[j + 1] + .114 * D[j + 2]) / 255;
    }
    const q = s < 1 ? guided(I, P, CW, CH, Math.max(2, Math.round(1.5 / s)), 2e-3) : P;
    const out = new Uint8Array(W * H);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const v = Math.max(0, Math.min(1, (q[y * CW + x] - .5) * 2.5 + .5)), X = cx0 + x, Y = cy0 + y;
      out[Y * W + X] = X >= x0 && X < x1 && Y >= y0 && Y < y1 ? Math.round(v * 255) : 0;
    }
    return { alpha: out, box: [cx0, cy0, cx1, cy1], work: [w, h] };
  }
  // a box filter of radius R over a W by H grid, by running sums (the mean of the pixels in reach)
  function boxMean(A, W, H, R) {
    const T = new Float32Array(W * H), O = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { let s = 0, c = 0; const o = y * W; for (let x = 0; x < Math.min(R, W); x++) { s += A[o + x]; c++; }
      for (let x = 0; x < W; x++) { if (x + R < W) { s += A[o + x + R]; c++; } if (x - R - 1 >= 0) { s -= A[o + x - R - 1]; c--; } T[o + x] = s / c; } }
    for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let y = 0; y < Math.min(R, H); y++) { s += T[y * W + x]; c++; }
      for (let y = 0; y < H; y++) { if (y + R < H) { s += T[(y + R) * W + x]; c++; } if (y - R - 1 >= 0) { s -= T[(y - R - 1) * W + x]; c--; } O[y * W + x] = s / c; } }
    return O;
  }
  // a guided filter: P smoothed but made to follow the edges of I
  function guided(I, P, W, H, R, eps) {
    const n = W * H, IP = new Float32Array(n), II = new Float32Array(n); for (let i = 0; i < n; i++) { IP[i] = I[i] * P[i]; II[i] = I[i] * I[i]; }
    const mI = boxMean(I, W, H, R), mP = boxMean(P, W, H, R), mIP = boxMean(IP, W, H, R), mII = boxMean(II, W, H, R);
    const A = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = mII[i] - mI[i] * mI[i], cv = mIP[i] - mI[i] * mP[i]; A[i] = cv / (v + eps); B[i] = mP[i] - A[i] * mI[i]; }
    const mA = boxMean(A, W, H, R), mB = boxMean(B, W, H, R), Q = new Float32Array(n);
    for (let i = 0; i < n; i++) Q[i] = mA[i] * I[i] + mB[i];
    return Q;
  }
  return { cut, Graph, guided, boxMean };
})();
if (typeof module !== 'undefined') module.exports = Subject;
