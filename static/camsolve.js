// Camera tracking: the real camera's move worked out from a clip, so 3D layers put into it stay put in the scene, as a
// motion app's 3D camera tracker does. Many small features are followed through the clip (tracker in track.js); two
// frames far enough apart give the first guess at where the camera went and where the features are in depth (the
// essential matrix, five candidates out of eight-point samples, the one that puts the features in front); every other
// frame's camera is then found from the features it sees, new features are placed in depth as they come into view,
// and the lot is refined together until every feature lands where it was seen (to a pixel or so). The lens's field of
// view is found too, by trying a range and keeping the one that fits best, unless it is given. A camera that only
// turns on a tripod (no move at all) is found as turns alone. The result is a Camera layer keyed every frame (place,
// orbit, tilt, dolly, zoom and roll, so the 3D layers on the page are filmed as the clip was) and a few hidden Track
// point layers at features in the scene: show one, or put a 3D layer at its place, and it stays stuck there.
const CamSolve = (() => {
  // ----- small linear algebra: 3x3 matrices as 9 numbers, row by row -----
  const mul = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C; };
  const tr = A => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
  const mv = (A, x) => [A[0] * x[0] + A[1] * x[1] + A[2] * x[2], A[3] * x[0] + A[4] * x[1] + A[5] * x[2], A[6] * x[0] + A[7] * x[1] + A[8] * x[2]];
  const det = A => A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
  // a turn from its axis times its angle (Rodrigues)
  function rot(w) {
    const th = Math.hypot(w[0], w[1], w[2]); if (th < 1e-12) return [1, -w[2], w[1], w[2], 1, -w[0], -w[1], w[0], 1];
    const k = [w[0] / th, w[1] / th, w[2] / th], s = Math.sin(th), c = 1 - Math.cos(th);
    const K = [0, -k[2], k[1], k[2], 0, -k[0], -k[1], k[0], 0], K2 = mul(K, K);
    return [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => (i % 4 === 0 ? 1 : 0) + s * K[i] + c * K2[i]);
  }
  // eigenvalues and eigenvectors of a symmetric n x n matrix (Jacobi), vectors as columns of V
  function jacobi(A0, n) {
    const A = A0.slice(), V = new Array(n * n).fill(0); for (let i = 0; i < n; i++) V[i * n + i] = 1;
    for (let sweep = 0; sweep < 60; sweep++) {
      let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i * n + j] ** 2; if (off < 1e-22) break;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q]; if (Math.abs(apq) < 1e-30) continue;
        const th = (A[q * n + q] - A[p * n + p]) / (2 * apq), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const akp = A[k * n + p], akq = A[k * n + q]; A[k * n + p] = c * akp - s * akq; A[k * n + q] = s * akp + c * akq; }
        for (let k = 0; k < n; k++) { const apk = A[p * n + k], aqk = A[q * n + k]; A[p * n + k] = c * apk - s * aqk; A[q * n + k] = s * apk + c * aqk; }
        for (let k = 0; k < n; k++) { const vkp = V[k * n + p], vkq = V[k * n + q]; V[k * n + p] = c * vkp - s * vkq; V[k * n + q] = s * vkp + c * vkq; }
      }
    }
    return { vals: Array.from({ length: n }, (_, i) => A[i * n + i]), V };
  }
  // the vector that least breaks every row (rows of length n): the smallest eigenvector of their sum of squares
  function nullVec(rows, n) {
    const M = new Array(n * n).fill(0); for (const r of rows) for (let i = 0; i < n; i++) for (let j = i; j < n; j++) M[i * n + j] += r[i] * r[j];
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) M[i * n + j] = M[j * n + i];
    const { vals, V } = jacobi(M, n); let k = 0; for (let i = 1; i < n; i++) if (vals[i] < vals[k]) k = i;
    return Array.from({ length: n }, (_, i) => V[i * n + k]);
  }
  // singular values of a 3x3, from the eigen of its square: A = U diag(s) V^T, largest first
  function svd3(A) {
    const { vals, V } = jacobi(mul(tr(A), A), 3), ord = [0, 1, 2].sort((a, b) => vals[b] - vals[a]);
    const v = ord.map(k => [V[k], V[3 + k], V[6 + k]]), s = ord.map(k => Math.sqrt(Math.max(0, vals[k])));
    const u = [norm(mv(A, v[0])), null, null]; const u1 = mv(A, v[1]); u[1] = norm(u1.map((x, i) => x - dot(u1, u[0]) * u[0][i])); u[2] = cross(u[0], u[1]);
    const U = [u[0][0], u[1][0], u[2][0], u[0][1], u[1][1], u[2][1], u[0][2], u[1][2], u[2][2]], Vm = [v[0][0], v[1][0], v[2][0], v[0][1], v[1][1], v[2][1], v[0][2], v[1][2], v[2][2]];
    return { U, s, V: Vm };
  }
  function solve(H, g, n) {   // H x = g, Gaussian elimination with pivots
    const A = H.map((r, i) => [...r, g[i]]);
    for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; if (Math.abs(A[p][c]) < 1e-18) return null;
      [A[c], A[p]] = [A[p], A[c]]; for (let r = c + 1; r < n; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; } }
    const x = new Array(n).fill(0); for (let r = n - 1; r >= 0; r--) { let s = A[r][n]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; } return x;
  }

  // ----- geometry: cameras [R, t] (a point X is at R X + t from the camera, which looks down +z, y down) -----
  const proj = (P, X) => { const p = mv(P.R, X); p[0] += P.t[0]; p[1] += P.t[1]; p[2] += P.t[2]; return p; };
  function triangulate(views) {      // views: [{P, x: [nx, ny]}] in normalized coordinates
    const rows = [];
    for (const { P, x } of views) { const R = P.R, t = P.t, r0 = [R[0], R[1], R[2], t[0]], r1 = [R[3], R[4], R[5], t[1]], r2 = [R[6], R[7], R[8], t[2]];
      rows.push(r2.map((v, i) => x[0] * v - r0[i])); rows.push(r2.map((v, i) => x[1] * v - r1[i])); }
    const h = nullVec(rows, 4); if (Math.abs(h[3]) < 1e-12) return null; return [h[0] / h[3], h[1] / h[3], h[2] / h[3]];
  }
  // the essential matrix from eight or more matches (x2^T E x1 = 0), squared to two equal singular values and a zero
  function essential(a, b) {
    const rows = a.map((p, i) => { const q = b[i]; return [q[0] * p[0], q[0] * p[1], q[0], q[1] * p[0], q[1] * p[1], q[1], p[0], p[1], 1]; });
    const e = nullVec(rows, 9), { U, s, V } = svd3(e), m = (s[0] + s[1]) / 2;
    return mul(mul(U, [m, 0, 0, 0, m, 0, 0, 0, 0]), tr(V));
  }
  const sampson = (E, p, q) => { const a = [p[0], p[1], 1], b = [q[0], q[1], 1], Ea = mv(E, a), Etb = mv(tr(E), b), n = dot(b, Ea);
    return n * n / (Ea[0] ** 2 + Ea[1] ** 2 + Etb[0] ** 2 + Etb[1] ** 2 + 1e-18); };
  // the four ways an essential matrix splits into a turn and a direction of move
  function poses(E) {
    let { U, V } = svd3(E); if (det(U) < 0) U = U.map(v => -v); if (det(V) < 0) V = V.map(v => -v);
    const W = [0, -1, 0, 1, 0, 0, 0, 0, 1], R1 = mul(mul(U, W), tr(V)), R2 = mul(mul(U, tr(W)), tr(V)), t = [U[2], U[5], U[8]];
    return [[R1, t], [R1, t.map(v => -v)], [R2, t], [R2, t.map(v => -v)]];
  }

  // ----- refining one camera from points it sees, and one point from the cameras that see it -----
  function refinePose(P, pairs, f, iters = 8) {
    let R = P.R.slice(), t = P.t.slice(); const k = 2 / f;
    for (let it = 0; it < iters; it++) {
      const H = Array.from({ length: 6 }, () => new Array(6).fill(0)), g = new Array(6).fill(0); let n = 0;
      for (const [X, x] of pairs) {
        const a = mv(R, X), p = [a[0] + t[0], a[1] + t[1], a[2] + t[2]]; if (p[2] <= 1e-6) continue;
        const iz = 1 / p[2], ru = p[0] * iz - x[0], rv = p[1] * iz - x[1], e = Math.hypot(ru, rv), w = e < k ? 1 : k / e;
        const Du = [iz, 0, -p[0] * iz * iz], Dv = [0, iz, -p[1] * iz * iz];
        // a point moves by -[a]x times the turn and by the shift
        const dW = [[0, a[2], -a[1]], [-a[2], 0, a[0]], [a[1], -a[0], 0]];
        const Ju = [0, 1, 2].map(j => Du[0] * dW[0][j] + Du[1] * dW[1][j] + Du[2] * dW[2][j]).concat(Du), Jv = [0, 1, 2].map(j => Dv[0] * dW[0][j] + Dv[1] * dW[1][j] + Dv[2] * dW[2][j]).concat(Dv);
        for (let i = 0; i < 6; i++) { g[i] -= w * (Ju[i] * ru + Jv[i] * rv); for (let j = 0; j < 6; j++) H[i][j] += w * (Ju[i] * Ju[j] + Jv[i] * Jv[j]); }
        n++;
      }
      if (n < 4) break;
      for (let i = 0; i < 6; i++) H[i][i] *= 1.0001;
      const d = solve(H, g, 6); if (!d) break;
      R = mul(rot([d[0], d[1], d[2]]), R); t = [t[0] + d[3], t[1] + d[4], t[2] + d[5]];
      if (Math.hypot(...d) < 1e-9) break;
    }
    return { R, t };
  }
  function refinePoint(X, views, f, iters = 5) {
    let x = X.slice(); const k = 2 / f;
    for (let it = 0; it < iters; it++) {
      const H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0]; let n = 0;
      for (const { P, x: o } of views) {
        const p = proj(P, x); if (p[2] <= 1e-6) continue; const iz = 1 / p[2], ru = p[0] * iz - o[0], rv = p[1] * iz - o[1], e = Math.hypot(ru, rv), w = e < k ? 1 : k / e, R = P.R;
        const Du = [iz, 0, -p[0] * iz * iz], Dv = [0, iz, -p[1] * iz * iz];
        const Ju = [0, 1, 2].map(j => Du[0] * R[j] + Du[1] * R[3 + j] + Du[2] * R[6 + j]), Jv = [0, 1, 2].map(j => Dv[0] * R[j] + Dv[1] * R[3 + j] + Dv[2] * R[6 + j]);
        for (let i = 0; i < 3; i++) { g[i] -= w * (Ju[i] * ru + Jv[i] * rv); for (let j = 0; j < 3; j++) H[i][j] += w * (Ju[i] * Ju[j] + Jv[i] * Jv[j]); } n++;
      }
      if (n < 2) break; const d = solve(H, g, 3); if (!d) break; x = [x[0] + d[0], x[1] + d[1], x[2] + d[2]]; if (Math.hypot(...d) < 1e-10) break;
    }
    return x;
  }
  const err = (P, X, o, f) => { const p = proj(P, X); return p[2] <= 1e-6 ? Infinity : Math.hypot(p[0] / p[2] - o[0], p[1] / p[2] - o[1]) * f; };

  // ----- following features through the frames -----
  async function trackAll(list, W, H, say) {
    const tracks = [], active = []; let prev = Track.pyramid(list[0].im);
    const seed = (f, im) => { const have = active.map(T => T.obs.get(f)); for (const [x, y] of Track.corners(im, 500, 11, 12)) {
      if (active.length >= 360) break; if (have.some(p => p && (p[0] - x) ** 2 + (p[1] - y) ** 2 < 100)) continue;
      const T = { id: tracks.length, obs: new Map([[f, [x, y]]]), X: null }; tracks.push(T); active.push(T); have.push([x, y]); } };
    seed(0, list[0].im);
    for (let f = 1; f < list.length; f++) {
      const next = Track.pyramid(list[f].im);
      for (let i = active.length - 1; i >= 0; i--) {
        const T = active[i], p = T.obs.get(f - 1), q = Track.lk(prev, next, p[0], p[1], 6);
        const back = q && Track.lk(next, prev, q[0], q[1], 6);
        if (!q || !back || Math.hypot(back[0] - p[0], back[1] - p[1]) > .8 || q[0] < 4 || q[1] < 4 || q[0] > W - 5 || q[1] > H - 5) { active.splice(i, 1); continue; }
        T.obs.set(f, q);
      }
      if (active.length < 240) seed(f, list[f].im);
      prev = next;
      if (f % 6 === 0) { say(`Following features: frame ${f + 1} of ${list.length}…`); await new Promise(r => setTimeout(r)); }
    }
    return tracks.filter(T => T.obs.size >= 3);
  }

  // ----- solving: every frame's camera and the features' places, for one lens -----
  function solveWith(tracks0, n, W, H, f, tripodHint = null) {
    const cx = W / 2, cy = H / 2, N = (p) => [(p[0] - cx) / f, (p[1] - cy) / f];
    const P = new Array(n).fill(null); P[0] = { R: I3(), t: [0, 0, 0] };
    // a copy of the tracks of its own, since sightings that don't fit this lens are dropped along the way
    const tracks = tracks0.map(T => ({ id: T.id, obs: new Map(T.obs), X: null }));
    // the second frame for the first guess: the first one where the features seen in both have moved enough
    let k = -1, best = null;
    for (let j = Math.min(n - 1, 4); j < n; j++) {
      const common = tracks.filter(T => T.obs.has(0) && T.obs.has(j)); if (common.length < 30) break;
      const d = common.map(T => Math.hypot(T.obs.get(j)[0] - T.obs.get(0)[0], T.obs.get(j)[1] - T.obs.get(0)[1])).sort((a, b) => a - b)[common.length >> 1];
      best = { j, common }; k = j; if (d > W * .07) break;
    }
    if (k < 1 || !best) return null;
    const A = best.common.map(T => N(T.obs.get(0))), B = best.common.map(T => N(T.obs.get(k)));
    // a tripod: turning alone explains the matches (decided once for the clip, or here for this lens)
    const tripod = tripodHint ?? (turnMiss(A, B, f) < .7);
    let E = null, inl = [], thr = (1.5 / f) ** 2;
    if (!tripod) {
      let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let it = 0; it < 160; it++) {
        const s = new Set(); while (s.size < 8) s.add(Math.floor(rnd() * A.length)); const ix = [...s], e = essential(ix.map(i => A[i]), ix.map(i => B[i]));
        const ok = A.map((_, i) => i).filter(i => sampson(e, A[i], B[i]) < thr); if (ok.length > inl.length) { inl = ok; E = e; }
      }
      if (inl.length < 15) return null;
      E = essential(inl.map(i => A[i]), inl.map(i => B[i]));
      let pick = null;
      for (const [R, t] of poses(E)) { const Pk = { R, t }; let good = 0;
        for (const i of inl) { const X = triangulate([{ P: P[0], x: A[i] }, { P: Pk, x: B[i] }]); if (X && X[2] > 0 && proj(Pk, X)[2] > 0) good++; }
        if (!pick || good > pick.good) pick = { Pk, good }; }
      P[k] = pick.Pk;
      for (const i of inl) { const T = best.common[i], X = triangulate([{ P: P[0], x: A[i] }, { P: P[k], x: B[i] }]); if (X && X[2] > 0 && proj(P[k], X)[2] > 0) T.X = X; }
    } else {
      // seen from where it stands, at one depth: a turn moves them all alike
      for (const T of tracks) if (T.obs.has(0)) { const a = N(T.obs.get(0)); T.X = norm([a[0], a[1], 1]).map(v => v * 10); }
    }
    // every frame in turn, from the one before
    const seen = (T, j) => T.X && T.obs.has(j);
    for (let j = 1; j < n; j++) {
      const guess = P[j - 1], pairs = tracks.filter(T => seen(T, j)).map(T => [T.X, N(T.obs.get(j))]);
      if (pairs.length < 8) return { lostAt: j, P, tracks, k, tripod };
      P[j] = tripod ? refineTurn(guess, pairs, f) : refinePose(guess, pairs, f, 10);
      // features seen now and earlier, far enough apart in angle, placed in depth
      for (const T of tracks) { if (T.X || !T.obs.has(j)) continue;
        if (tripod) { const a = N(T.obs.get(j)), b = mv(tr(P[j].R), norm([a[0], a[1], 1])); T.X = b.map(v => v * 10); continue; }
        let first = -1; for (const [fi] of T.obs) if (fi < j && P[fi] && (first < 0 || fi < first)) first = fi; if (first < 0) continue;
        const a = N(T.obs.get(first)), b = N(T.obs.get(j)), Ca = center(P[first]), Cb = center(P[j]), ra = mv(tr(P[first].R), norm([a[0], a[1], 1])), rb = mv(tr(P[j].R), norm([b[0], b[1], 1]));
        if (Math.acos(Math.min(1, dot(ra, rb))) < 1.2 * Math.PI / 180 || Math.hypot(Ca[0] - Cb[0], Ca[1] - Cb[1], Ca[2] - Cb[2]) < 1e-6) continue;
        const X = triangulate([{ P: P[first], x: a }, { P: P[j], x: b }]); if (!X || proj(P[first], X)[2] <= 0 || proj(P[j], X)[2] <= 0) continue;
        if (err(P[first], X, a, f) < 2 && err(P[j], X, b, f) < 2) T.X = X;
      }
    }
    // all of it refined together: features from the cameras, cameras from the features, the outliers let go
    for (let round = 0; round < 6; round++) {
      if (!tripod) for (const T of tracks) if (T.X) T.X = refinePoint(T.X, [...T.obs].filter(([j]) => P[j]).map(([j, o]) => ({ P: P[j], x: N(o) })), f);
      for (let j = 1; j < n; j++) { const pairs = tracks.filter(T => seen(T, j)).map(T => [T.X, N(T.obs.get(j))]); if (pairs.length >= 8) P[j] = tripod ? refineTurn(P[j], pairs, f) : refinePose(P[j], pairs, f, 6); }
      if (round >= 2) for (const T of tracks) if (T.X) for (const [j, o] of [...T.obs]) if (P[j] && err(P[j], T.X, N(o), f) > (round >= 4 ? 2.5 : 4)) T.obs.delete(j);
      for (const T of tracks) if (T.X && [...T.obs.keys()].filter(j => P[j]).length < 2) T.X = null;
    }
    const es = []; for (const T of tracks) if (T.X) for (const [j, o] of T.obs) if (P[j]) es.push(err(P[j], T.X, N(o), f));
    es.sort((a, b) => a - b);
    // how well this lens fits every sighting there was (one that had to be dropped counts as 5 px off), so a lens
    // that fits by throwing sightings away doesn't win
    let fit = 0, all = 0; const byId = new Map(tracks.map(T => [T.id, T]));
    for (const T0 of tracks0) for (const [j, o] of T0.obs) { all++; const T = byId.get(T0.id); fit += T?.X && P[j] && T.obs.has(j) ? Math.min(5, err(P[j], T.X, N(o), f)) : 5; }
    return { P, tracks, k, tripod, f, error: es.length ? es[es.length >> 1] : Infinity, mean: es.length ? es.reduce((a, b) => a + b, 0) / es.length : Infinity, count: es.length, fit: all ? fit / all : Infinity };
  }
  const center = P => { const Rt = tr(P.R), c = mv(Rt, P.t); return [-c[0], -c[1], -c[2]]; };
  // the turn that best brings one set of directions onto another (Kabsch), and whether a turn alone explains them
  function kabsch(a, b) {
    const M = new Array(9).fill(0); for (let i = 0; i < a.length; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M[r * 3 + c] += b[i][r] * a[i][c];
    const { U, V } = svd3(M); let R = mul(U, tr(V)); if (det(R) < 0) { const U2 = U.slice(); U2[2] = -U2[2]; U2[5] = -U2[5]; U2[8] = -U2[8]; R = mul(U2, tr(V)); } return R;
  }
  // how far (in pixels, the middle sighting) a turn alone leaves the matches from where they are
  function turnMiss(A, B, f) {
    const a = A.map(p => norm([p[0], p[1], 1])), b = B.map(p => norm([p[0], p[1], 1])), R = kabsch(a, b);
    const e = a.map((v, i) => Math.acos(Math.min(1, dot(mv(R, v), b[i]))) * f).sort((x, y) => x - y);
    return e[e.length >> 1];
  }
  // a plane-to-plane map (homography) from four or more pixel matches, in coordinates centred and scaled for accuracy
  function homography(P, Q) {
    const nz = pts => { const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length, d = pts.reduce((s, p) => s + Math.hypot(p[0] - mx, p[1] - my), 0) / pts.length || 1, k = Math.SQRT2 / d;
      return { f: p => [(p[0] - mx) * k, (p[1] - my) * k], inv: [1 / k, 0, mx, 0, 1 / k, my, 0, 0, 1], fwd: [k, 0, -mx * k, 0, k, -my * k, 0, 0, 1] }; };
    const a = nz(P), b = nz(Q), rows = [];
    P.forEach((p0, i) => { const p = a.f(p0), q = b.f(Q[i]); rows.push([-p[0], -p[1], -1, 0, 0, 0, q[0] * p[0], q[0] * p[1], q[0]]); rows.push([0, 0, 0, -p[0], -p[1], -1, q[1] * p[0], q[1] * p[1], q[1]]); });
    const h = nullVec(rows, 9); return mul(mul(b.inv, h), a.fwd);
  }
  const hMiss = (Hm, p, q) => { const v = mv(Hm, [p[0], p[1], 1]); return Math.abs(v[2]) < 1e-12 ? Infinity : Math.hypot(v[0] / v[2] - q[0], v[1] / v[2] - q[1]); };
  // a camera on a tripod (only turning): one plane-to-plane map fits every match between the first frame and a far
  // one to well under a pixel; a camera that moves sees near things slide against far ones, which no such map fits
  function onTripod(tracks, n) {
    let j = n - 1; while (j > 1 && tracks.filter(T => T.obs.has(0) && T.obs.has(j)).length < 30) j--;
    const common = tracks.filter(T => T.obs.has(0) && T.obs.has(j)); if (common.length < 12) return false;
    const P = common.map(T => T.obs.get(0)), Q = common.map(T => T.obs.get(j));
    const moved = P.map((p, i) => Math.hypot(Q[i][0] - p[0], Q[i][1] - p[1])).sort((x, y) => x - y)[P.length >> 1]; if (moved < 3) return true;
    let seed = 7, best = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let it = 0; it < 200; it++) { const s = new Set(); while (s.size < 4) s.add(Math.floor(rnd() * P.length)); const ix = [...s], Hm = homography(ix.map(i => P[i]), ix.map(i => Q[i]));
      const ok = P.filter((p, i) => hMiss(Hm, p, Q[i]) < 1.5).length; if (ok > best) best = ok; }
    // refit on the inliers of the best and look at the middle miss
    return best / P.length > .9;
  }
  // for a camera on a tripod the lens shows itself: the one for which a turn alone fits the first frame and the far
  // one best (a lens too wide or too long bends the matches so no turn fits)
  function tripodLens(tracks, n, W, H) {
    let j = n - 1; while (j > 1 && tracks.filter(T => T.obs.has(0) && T.obs.has(j)).length < 30) j--;
    const common = tracks.filter(T => T.obs.has(0) && T.obs.has(j)); if (common.length < 12) return null;
    let best = null;
    for (let d = 12; d <= 120; d += .5) { const f = (H / 2) / Math.tan(d * Math.PI / 360), N = p => [(p[0] - W / 2) / f, (p[1] - H / 2) / f];
      const m = turnMiss(common.map(T => N(T.obs.get(0))), common.map(T => N(T.obs.get(j))), f); if (!best || m < best.miss) best = { fov: d, miss: m }; }
    return best;
  }
  function refineTurn(P, pairs, f) {
    const a = pairs.map(([X]) => norm(X)), b = pairs.map(([, x]) => norm([x[0], x[1], 1])); return { R: kabsch(a, b), t: [0, 0, 0] };
  }

  // ----- the whole job for a clip -----
  async function solveClip(V, { from, to, fov = 'auto', fps = 24 } = {}, say = status) {
    if (!V || V.type !== 'video') throw new Error('pick a video clip to track the camera in');
    const t0 = Math.max(from ?? lin(V), lin(V)), t1 = Math.min(to ?? lout(V), lout(V)); if (t1 - t0 < .4) throw new Error('the clip is too short to track (half a second at least)');
    say('Reading the clip…');
    const F = await Track.frames(V, t0, t1, fps, 640, p => say(`Reading the clip… ${Math.round(p * 100)}%`));
    const tracks = await trackAll(F.list, F.W, F.H, say), n = F.list.length;
    say('Working out the camera…'); await new Promise(r => setTimeout(r));
    const still = onTripod(tracks, n);
    const fOf = deg => (F.H / 2) / Math.tan(deg * Math.PI / 360), tryFov = d => { const r = solveWith(tracks, n, F.W, F.H, fOf(d), still); return r && !r.lostAt ? { ...r, fov: d } : r ? { ...r, fov: d, error: Infinity, fit: Infinity } : null; };
    let best = null; const tried = [];
    const tp = fov === 'auto' && still ? tripodLens(tracks, n, F.W, F.H) : null;
    if (tp) {
      // on a tripod: the lens that a turn alone fits, and those either side
      for (const d of [tp.fov - .5, tp.fov, tp.fov + .5]) { const r = tryFov(d); tried.push([d, r ? +r.fit.toFixed(3) : null]); if (r && (!best || r.fit < best.fit)) best = r; }
    } else if (fov === 'auto') {
      for (const d of [20, 25, 30, 35, 40, 45, 50, 55, 62, 70, 80, 90]) { const r = tryFov(d); tried.push([d, r ? +r.fit.toFixed(3) : null]); if (r && (!best || r.fit < best.fit)) best = r; say(`Working out the camera: trying a ${d}° lens…`); await new Promise(q => setTimeout(q)); }
      // narrowed in round the best
      if (best && isFinite(best.fit)) for (const step of [4, 2, 1, .5]) { const c = best.fov; for (const d of [c - step, c + step]) { if (d < 15 || d > 120) continue; const r = tryFov(d); tried.push([d, r ? +r.fit.toFixed(3) : null]); if (r && r.fit < best.fit) best = r; } await new Promise(q => setTimeout(q)); }
    } else best = tryFov(Math.max(10, Math.min(120, +fov || 40)));
    if (!best || !isFinite(best.fit)) throw new Error(best?.lostAt ? `the camera was lost at ${(F.list[best.lostAt].t).toFixed(2)} s: too few features stay in view there` : 'too few features to follow: the clip needs texture that stays in view, and some camera move');
    return { ...best, frames: F.list.map(x => x.t), W: F.W, H: F.H, tried };
  }

  // ----- into the editor: a camera layer keyed every frame and a few track points -----
  function apply(V, r) {
    const FOV = 40, d0 = (S.h / 2) / Math.tan(FOV * Math.PI / 360), f = (r.H / 2) / Math.tan(r.fov * Math.PI / 360);
    // the clip's pixels to the canvas's (the clip as it is placed at its first frame), and so the lens in canvas pixels
    const t0 = r.frames[0], c0 = Track.toCanvas(V, t0, [0, 0]), c1 = Track.toCanvas(V, t0, [1, 1]), kx = (c1[0] - c0[0]) / r.W;
    const fC = f * kx;
    // depth: the features' middle depth in the first frame sits on the canvas's own plane, as a 3D layer at depth 0
    const depths = r.tracks.filter(T => T.X).map(T => proj(r.P[0], T.X)[2]).sort((a, b) => a - b), zmed = depths[depths.length >> 1] || 1;
    // (the first camera stands at depth d0 looking straight in; a feature at depth zmed lands on depth 0, where the
    // canvas's own lens and the clip's, through the zoom, see it at the same place)
    const s = d0 / zmed, toW = X => [s * X[0], -s * X[1], d0 - s * X[2]];
    const Fm = [1, 0, 0, 0, -1, 0, 0, 0, -1];
    const keys = r.P.map((P, i) => {
      if (!P) return null;
      const C = center(P), Cw = [s * C[0], -s * C[1], d0 - s * C[2]], R3 = mul(mul(Fm, tr(P.R)), Fm);
      const fwd = mv(R3, [0, 0, -1]), up = mv(R3, [0, 1, 0]);
      // what it looks at, on the canvas's plane (depth 0)
      let dist = fwd[2] < -.05 ? -Cw[2] / fwd[2] : d0; if (!(dist > 1)) dist = d0;
      const Tg = [Cw[0] + fwd[0] * dist, Cw[1] + fwd[1] * dist, Cw[2] + fwd[2] * dist];
      const D = Math.hypot(Cw[0] - Tg[0], Cw[1] - Tg[1], Cw[2] - Tg[2]), tilt = Math.asin(Math.max(-1, Math.min(1, (Cw[1] - Tg[1]) / D))) * 180 / Math.PI, orbit = Math.atan2(Cw[0] - Tg[0], Cw[2] - Tg[2]) * 180 / Math.PI;
      // its roll: the turn about the line of sight from an upright camera aimed the same way
      const back = fwd.map(v => -v), right0 = norm(cross([0, 1, 0], back)), up0 = cross(back, right0), roll = Math.atan2(dot(cross(up0, up), back), dot(up0, up)) * 180 / Math.PI;
      // the zoom: the real lens against the canvas's own (40 degrees up and down at zoom 1)
      const zoom = Math.tan(FOV * Math.PI / 360) * fC / (S.h / 2);
      return { t: r.frames[i], x: Tg[0] + S.w / 2, y: S.h / 2 - Tg[1], orbit, tilt, dolly: d0 - D, zoom, rotation: -roll };
    }).filter(Boolean);
    const L = makeLayer('camera', {}, 'Tracked camera'); L.in = lin(V); L.out = lout(V);
    for (const k of keys) for (const p of ['x', 'y', 'orbit', 'tilt', 'dolly', 'zoom', 'rotation']) setKey(L, p, k.t, Math.round(k[p] * 1000) / 1000, 'linear');
    // track points: features seen longest and best, spread out, as small hidden 3D balls where they are
    const good = r.tracks.filter(T => T.X && T.obs.size >= 8 && proj(r.P[0], T.X)[2] > 0).sort((a, b) => b.obs.size - a.obs.size), pts = [];
    for (const T of good) { const w = toW(T.X); if (pts.every(q => Math.hypot(q[0] - w[0], q[1] - w[1], q[2] - w[2]) > S.w * .08)) pts.push(w); if (pts.length >= 8) break; }
    const made = pts.map((w, i) => { const P = makeLayer('shape3d', { shape: 'sphere', x: w[0] + S.w / 2, y: S.h / 2 - w[1], z: -w[2], w: 24, h: 24, d: 24, fill: '#ff7a1a', material: 'matte' }, `Track point ${i + 1}`);
      P.in = lin(V); P.out = lout(V); P.hidden = true; return P; });
    setSelection([L.id]); refresh(true);
    return { camera: L, points: made };
  }
  async function run(V = cur(), opts = {}) {
    try {
      if (!V || V.type !== 'video') { const u = S.layers.filter(L => L.type === 'video' && visibleAt(L, time)); V = u[u.length - 1]; }
      const r = await solveClip(V, opts), made = apply(V, r);
      status(`Tracked the camera over ${r.frames.length} frames: ${Math.round(r.fov)}° lens, features within ${r.error.toFixed(1)} px${r.tripod ? ', turning on the spot' : ''}; ${made.points.length} track points (hidden)`);
      return { layer: made.camera.id, points: made.points.map(P => P.id), frames: r.frames.length, fov: r.fov, error: r.error, tripod: r.tripod, features: r.tracks.filter(T => T.X).length, tried: r.tried };
    } catch (e) { status(e.message); throw e; }
  }
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Edit', 'Track the camera in this clip (for 3D layers)', '', () => run().catch(() => {}));
  Object.assign(LIVE.ops, {
    track_camera: async a => {
      const V = a.clip != null ? (S.layers.find(l => l.id === +a.clip) || S.layers.find(l => l.name === a.clip)) : null;
      if (a.clip != null && !V) throw new Error(`No layer ${JSON.stringify(a.clip)}`);
      if (V && V.type !== 'video') throw new Error(`${V.name} is not a video clip`);
      const r = await run(V || undefined, { from: a.from, to: a.to, fov: a.fov ?? 'auto' });
      return { ok: true, message: `the camera layer ${r.layer} films as the clip's camera did (${Math.round(r.fov)}° lens, ${r.error.toFixed(2)} px)`, ...r };
    },
  });
  return { solveClip, apply, run, _: { essential, poses, triangulate, refinePose, kabsch, svd3, solveWith, trackAll, tripodLens, onTripod, homography } };
})();
