// ---------- hair that moves ----------
// A made person's hair is combed as it lies when they stand still (humanhair.js). Here it is let go: a few dozen of its
// guides are followed as strings of points that swing, lag behind the head, fall the way down is and lie on the head
// and shoulders, and every other guide goes with the ones nearest it. Hair that hangs swings slowly, as a pendulum of
// its length does; hair against the scalp hardly stirs; short hair is left alone. Steps are a sixtieth of a second on
// the scene's own clock and a jump to another moment runs up to it first, so playing and exporting step the same way.
if (typeof Human !== 'undefined' && Human) (() => {
  const T = window.RiptideThree, { clamp, num } = Human, CM = Human.CM, DT = 1 / 60, RUN_UP = 60, MANY = 40;
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const states = new Map(), m0 = new T.Matrix4(), m1 = new T.Matrix4();
  const put = (e, x, y, z, o) => { o[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; o[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; o[2] = e[2] * x + e[6] * y + e[10] * z + e[14]; return o; };

  // what never changes while the hair is the same: which guides are followed, how each point is held, who goes with whom
  function strings(h, chest) {
    const { G, n } = h, S = [], end = g => { const k = (n - 1) * 4; return [g.pts[k], g.pts[k + 1], g.pts[k + 2]]; }, ends = G.map(end), far = (a, b) => { let d = 0; for (let k = 0; k < 3; k++) d += (G[a].pts[k] - G[b].pts[k]) ** 2 + .45 * (ends[a][k] - ends[b][k]) ** 2; return d; };
    // spread over the head: each next one is the furthest from all so far
    const near = new Float64Array(G.length).fill(1e9); let at = 0; for (let i = 0; i < Math.min(MANY, G.length); i++) { S.push(at); let b = 0, d = -1; for (let q = 0; q < G.length; q++) { near[q] = Math.min(near[q], far(q, at)); if (near[q] > d) { d = near[q]; b = q; } } at = b; }
    const m = S.length, P = new Float32Array(m * n * 3), len = new Float32Array(m * n), hold = new Float32Array(m * n), low = new Float32Array(m * n), off = new Float32Array(m * n), reach = new Float32Array(m * n);
    S.forEach((q, s) => { const p = G[q].pts, L = p[(n - 1) * 4 + 3] * CM, slow = clamp(9.81 / Math.max(.03, .62 * L), 24, 420); let free = 0;
      for (let i = 0; i < n; i++) { const o = i * 4, j = s * n + i, x = p[o], y = p[o + 1], z = p[o + 2]; P[j * 3] = x; P[j * 3 + 1] = y; P[j * 3 + 2] = z; if (i) len[j] = Math.hypot(x - p[o - 4], y - p[o - 3], z - p[o - 2]) * CM;
        off[j] = h.near ? h.near(x, y, z) : 1; const lies = y > -1 ? 1 - sm(.8, 2.4, off[j]) : 0; free = lies > .5 ? 0 : free + len[j]; hold[j] = slow + 900 * lies + 420 * Math.exp(-free / .035);
        low[j] = sm(-4, -20, y) * sm(4, 16, p[o + 3]); reach[j] = (.004 + .55 * free) * (1 - .6 * low[j]); } });
    // each guide's three nearest followed ones, and how much it goes with each
    const who = new Uint8Array(G.length * 3), much = new Float32Array(G.length * 3); G.forEach((g, q) => { const l = S.map((s, i) => [far(q, s) + .5, i]).sort((a, b) => a[0] - b[0]).slice(0, 3); let t = 0; for (const e of l) t += 1 / e[0]; l.forEach((e, k) => { who[q * 3 + k] = e[1]; much[q * 3 + k] = 1 / e[0] / t; }); });
    return { m, n, P, len, hold, low, off, reach, who, much, G, chest: new T.Matrix4().fromArray(chest), field: h.near };
  }
  // where the head and the chest are: two matrices, hair's own centimetres to metres in the world
  function frames(g, at, c) { let hair = null, spine = null; g.updateMatrixWorld(true); g.traverse(n => { if (n.name === 'HairStrands') hair = n; if (n.name === 'mixamorigSpine2') spine = n; }); if (!hair || !spine) return null;
    m0.copy(hair.matrixWorld); m1.multiplyMatrices(spine.matrixWorld, c.chest); if (at) { m0.premultiply(at); m1.premultiply(at); } return [Float64Array.from(m0.elements), Float64Array.from(m1.elements)]; }
  const o1 = [0, 0, 0], o2 = [0, 0, 0], grad = [0, 0, 0];
  const aims = (c, F, A) => { for (let j = 0; j < c.m * c.n; j++) { const q = j * 3, x = c.P[q], y = c.P[q + 1], z = c.P[q + 2], w = c.low[j]; put(F[0], x, y, z, o1); if (w > 0) { put(F[1], x, y, z, o2); for (let r = 0; r < 3; r++) o1[r] += (o2[r] - o1[r]) * w; } A[q] = o1[0]; A[q + 1] = o1[1]; A[q + 2] = o1[2]; } };
  function start(s, F) { const c = s.c, N = c.m * c.n * 3; s.A = new Float32Array(N); s.B = new Float32Array(N); s.X = new Float32Array(N); s.V = new Float32Array(N); s.W = new Float32Array(N); s.C = new Float32Array(N); aims(c, F, s.A); s.X.set(s.A); s.F = F; }
  function step(s, F, time) {
    const { c, X, V, A, B, W, C } = s, { m, n, len, hold, low, off } = c, SUB = 2, h = time / SUB; B.set(A); aims(c, F, A); s.F = F;
    // which way down is for hair that already lies as it does with the head upright
    const e = F[0], k = Math.hypot(e[4], e[5], e[6]) || 1, gx = 9.81 * e[4] / k, gy = 9.81 * (e[5] / k - 1), gz = 9.81 * e[6] / k; m0.fromArray(e).invert(); const I = Array.from(m0.elements), I2 = (m1.fromArray(F[1]).invert(), Array.from(m1.elements)), E = F[0], E2 = F[1];
    for (let u = 1; u <= SUB; u++) { const f = u / SUB;
      for (let g = 0; g < m; g++) for (let i = 0; i < n; i++) { const j = g * n + i, q = j * 3, K = hold[j], stop = 2 * .42 * Math.sqrt(K); W[q] = X[q]; W[q + 1] = X[q + 1]; W[q + 2] = X[q + 2]; if (i < 2) { for (let r = 0; r < 3; r++) { X[q + r] = B[q + r] + (A[q + r] - B[q + r]) * f; V[q + r] = (A[q + r] - B[q + r]) / time; } continue; }
        for (let r = 0; r < 3; r++) { const want = B[q + r] + (A[q + r] - B[q + r]) * f, go = (A[q + r] - B[q + r]) / time, a = (want - X[q + r]) * K + (go * .7 - V[q + r]) * stop + (r ? r === 1 ? gy : gz : gx) * (1 - low[j]); V[q + r] = (V[q + r] + a * h) ; X[q + r] += V[q + r] * h; }
        // it never stretches (what each point is moved by for that is taken from the one before it, or strings throw themselves about)
        const x = X[q] - X[q - 3], y = X[q + 1] - X[q - 2], z = X[q + 2] - X[q - 1], l = Math.hypot(x, y, z) || 1e-6, d = len[j] * s.big / l - 1; C[q] = x * d; C[q + 1] = y * d; C[q + 2] = z * d; X[q] += x * d; X[q + 1] += y * d; X[q + 2] += z * d;
        // no further than hair of its length can swing out from how it lies, eased to that
        { const ax = X[q] - (B[q] + (A[q] - B[q]) * f), ay = X[q + 1] - (B[q + 1] + (A[q + 1] - B[q + 1]) * f), az = X[q + 2] - (B[q + 2] + (A[q + 2] - B[q + 2]) * f), a = Math.hypot(ax, ay, az), most = c.reach[j] * s.big; if (a > most * .5) { const k = (most * .5 + most * .5 * Math.tanh((a - most * .5) / (most * .5 + 1e-6))) / a - 1; X[q] += ax * k; X[q + 1] += ay * k; X[q + 2] += az * k; } }
        // and lies on the head and shoulders, not in them
        if (c.field) { const on = low[j] > .5, t = put(on ? I2 : I, X[q], X[q + 1], X[q + 2], o1), least = Math.min(off[j], .55) - .04, s_ = c.field(t[0], t[1], t[2], grad); if (s_ < least && s_ > -4) { for (let r = 0; r < 3; r++) t[r] += grad[r] * (least - s_); put(on ? E2 : E, t[0], t[1], t[2], o2); X[q] = o2[0]; X[q + 1] = o2[1]; X[q + 2] = o2[2]; } }
        if (!(Math.abs(X[q] - A[q]) + Math.abs(X[q + 1] - A[q + 1]) + Math.abs(X[q + 2] - A[q + 2]) < 1.2)) { for (let r = 0; r < 3; r++) { X[q + r] = W[q + r] = A[q + r]; C[q + r] = 0; } } }
      for (let j = 0; j < m * n; j++) { if (j % n < 2) continue; const q = j * 3, last = j % n === n - 1; for (let r = 0; r < 3; r++) V[q + r] = (X[q + r] - W[q + r] - (last ? 0 : .92 * C[q + 3 + r])) / h; } }
  }
  // every guide where the followed ones near it have gone
  function show(s) {
    const { c, X, A, F } = s, { m, n, who, much, G, low } = c; m0.fromArray(F[0]).invert(); const I = m0.elements, D = s.D ||= new Float32Array(m * n * 3), t = s.map.image.data;
    for (let q = 0; q < m * n * 3; q += 3) { const x = X[q] - A[q], y = X[q + 1] - A[q + 1], z = X[q + 2] - A[q + 2]; D[q] = I[0] * x + I[4] * y + I[8] * z; D[q + 1] = I[1] * x + I[5] * y + I[9] * z; D[q + 2] = I[2] * x + I[6] * y + I[10] * z; }
    for (let q = 0; q < G.length; q++) { const p = G[q].pts, a = who[q * 3] * n * 3, b = who[q * 3 + 1] * n * 3, e = who[q * 3 + 2] * n * 3, wa = much[q * 3], wb = much[q * 3 + 1], we = much[q * 3 + 2]; for (let i = 0; i < n; i++) { const o = (q * n + i) * 4; for (let r = 0; r < 3; r++) t[o + r] = p[i * 4 + r] + D[a + i * 3 + r] * wa + D[b + i * 3 + r] * wb + D[e + i * 3 + r] * we; } } s.map.needsUpdate = true;
  }
  const drop = s => { s.mat?.dispose(); s.map?.dispose(); };

  // G is the person as they stand at T; POSE(t) is them at any other time, and AT(t) where they are
  function live(g, P, t, pose, at) {
    let kit = null, mesh = null; g.traverse(n => { kit ||= n.userData.human; if (n.name === 'HairStrands') mesh = n; }); const h = kit?.hair; if (!h?.G?.length || !mesh || h.G.length > 4096 || +kit.W.hair?.still) return;
    let long = h.long; if (long == null) { long = 0; for (const q of h.G) long = Math.max(long, q.pts[(h.n - 1) * 4 + 3]); h.long = long; } if (long < 6) return;
    const id = `${P.id || 'person'}|${kit.key ||= Human.keyOf(kit.W)}`, K = Math.round(t / DT); let s = states.get(id); if (s && s.kit !== kit) { drop(s); s = null; }
    if (!s) { s = { kit, c: strings(h, mesh.userData.chest), k: null }; const own = Human.hair.ownGuides(mesh.material); s.mat = own.mat; s.map = own.map; }
    states.delete(id); states.set(id, s); if (states.size > 12) { const k = states.keys().next().value; drop(states.get(k)); states.delete(k); }
    if (s.k == null || K < s.k || K > s.k + 15) {
      const now = frames(g, at(K * DT), s.c), k0 = Math.max(0, K - RUN_UP); if (!now) return;
      // (how the head is turned to look at something is laid over the pose afterwards: a moment ago it was turned the same)
      const here = pose(K * DT), plain = here && frames(here, at(K * DT), s.c); if (!plain) return; const turn = new T.Matrix4().fromArray(plain[0]).invert().multiply(new T.Matrix4().fromArray(now[0])), was = k => { const f = frames(pose(k * DT), at(k * DT), s.c); f[0] = Float64Array.from(new T.Matrix4().fromArray(f[0]).multiply(turn).elements); return f; };
      let F = was(k0), k = k0; s.big = Math.hypot(F[0][0], F[0][1], F[0][2]) / CM; start(s, F); while (k < K) { const to = Math.min(K, k + 4), next = to === K ? now : was(to), from = F; for (let i = 1; i <= to - k; i++) { const f = i / (to - k); step(s, from.map((a, r) => a.map((v, q) => v + (next[r][q] - v) * f)), DT); } F = next; k = to; }
      s.k = K; s.shown = null;
    } else if (K > s.k) { const next = frames(g, at(K * DT), s.c), from = s.F, n = K - s.k; for (let i = 1; i <= n; i++) { const f = i / n; step(s, from.map((a, r) => a.map((v, q) => v + (next[r][q] - v) * f)), DT); } s.k = K; }
    if (s.shown !== K) { show(s); s.shown = K; } mesh.material = s.mat;
  }
  Human.hairMoves = { live, forget: () => { for (const s of states.values()) drop(s); states.clear(); }, states };
})();
