// Paint looks: a picture or clip made to look painted or drawn by hand. Under Paint look: Look (Off, Oil paint,
// Watercolour, Pencil, Ink, Cartoon), Brush px (how big the strokes and patches are), Detail (oil: how thick the
// paint stands; watercolour: how dark the pigment pools at the edges of each wash; pencil: how much shading;
// ink and cartoon: how many lines and, for cartoon, how many tones), Paper % (the canvas weave or the paper's grain
// showing through), Amount % (mixed over the picture as it was), and Ink and Paper colours for pencil and ink.
// The colours are first simplified with an edge-keeping smoothing, so shapes keep their edges and lose their small
// detail; oil paint is then smeared along the direction of the shapes, as a brush follows them, and lit as thick
// paint; watercolour is lightened as pigment in water, darker where washes meet, grainy and a little wet at its
// edges; pencil and ink draw the lines and shade with strokes. The grain and strokes are fixed to the layer's own
// box, so they stay put on a still picture and move with the layer. Brush px and Amount key. Pictures, clips, any
// layer, and adjustment layers for everything under them. Agents use paint_look.
const PaintLook = (() => {
  const KEYS = ['pLook', 'pSize', 'pDetail', 'pPaper', 'pAmt', 'pInk', 'pPaperCol'];
  Object.assign(DEFAULTS, { pLook: '', pSize: 8, pDetail: 50, pPaper: 40, pAmt: 100, pInk: '#2a2622', pPaperCol: '#f6f1e6' });
  Object.assign(LABEL, { pLook: 'Look', pSize: 'Brush px', pDetail: 'Detail %', pPaper: 'Paper %', pAmt: 'Amount %', pInk: 'Ink', pPaperCol: 'Paper' });
  FRAME_CHOICES.pLook = [['', 'Off'], ['oil', 'Oil paint'], ['water', 'Watercolour'], ['pencil', 'Pencil'], ['ink', 'Ink'], ['cartoon', 'Cartoon']];
  ANIM.push('pSize', 'pAmt'); COLORS.push('pInk', 'pPaperCol');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Paint look', KEYS]);
  const LOOKS = new Set(['oil', 'water', 'pencil', 'ink', 'cartoon']);
  const on = o => LOOKS.has(o.pLook) && +o.pAmt > 0;
  (window.FINISH_WANTS ||= []).push(L => LOOKS.has(L.p.pLook));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rgbOf = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(resolveColor?.(h) || h || '').trim()); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

  // ----- pieces -----
  // three box passes, about a Gaussian of spread S
  function gauss(src, W, H, s) {
    const out = new Float32Array(src); if (!(s > .4)) return out;
    // a small spread with its own kernel, as box passes only come in whole pixels
    if (s < 3) { const r = Math.ceil(s * 3), K = new Float32Array(2 * r + 1); let ks = 0; for (let i = -r; i <= r; i++) ks += K[i + r] = Math.exp(-i * i / (2 * s * s)); for (let i = 0; i < K.length; i++) K[i] /= ks;
      const tmp = new Float32Array(W * H);
      for (let y = 0; y < H; y++) { const o = y * W; for (let x = 0; x < W; x++) { let acc = 0; for (let i = -r; i <= r; i++) acc += K[i + r] * out[o + clamp(x + i, 0, W - 1)]; tmp[o + x] = acc; } }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let acc = 0; for (let i = -r; i <= r; i++) acc += K[i + r] * tmp[clamp(y + i, 0, H - 1) * W + x]; out[y * W + x] = acc; }
      return out; }
    const r = Math.max(1, Math.round(Math.sqrt(s * s + .25) - .5)), tmp = new Float32Array(Math.max(W, H)), n = 2 * r + 1;
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < H; y++) { const o = y * W; let acc = 0; for (let k = -r; k <= r; k++) acc += out[o + clamp(k, 0, W - 1)];
        for (let x = 0; x < W; x++) { tmp[x] = acc / n; acc += out[o + Math.min(W - 1, x + r + 1)] - out[o + Math.max(0, x - r)]; } out.set(tmp.subarray(0, W), o); }
      for (let x = 0; x < W; x++) { let acc = 0; for (let k = -r; k <= r; k++) acc += out[clamp(k, 0, H - 1) * W + x];
        for (let y = 0; y < H; y++) { tmp[y] = acc / n; acc += out[Math.min(H - 1, y + r + 1) * W + x] - out[Math.max(0, y - r) * W + x]; } for (let y = 0; y < H; y++) out[y * W + x] = tmp[y]; }
    }
    return out;
  }
  // edge-keeping smoothing (a recursive domain transform): CH smoothed over about SS pixels, but not across a change
  // in the guide's colour much bigger than SR; channels are weighted by A so nothing bleeds in from empty space
  function keepEdges(CH, A, G, W, H, sS, sR, iters = 3) {
    const N = W * H, dx = new Float32Array(N), dy = new Float32Array(N), k = sS / sR;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x;
      if (x > 0) dx[i] = 1 + k * (Math.abs(G[0][i] - G[0][i - 1]) + Math.abs(G[1][i] - G[1][i - 1]) + Math.abs(G[2][i] - G[2][i - 1]));
      if (y > 0) dy[i] = 1 + k * (Math.abs(G[0][i] - G[0][i - W]) + Math.abs(G[1][i] - G[1][i - W]) + Math.abs(G[2][i] - G[2][i - W])); }
    const V = [...CH.map((c, j) => { const v = new Float32Array(N); for (let i = 0; i < N; i++) v[i] = c[i] * A[i]; return v; }), new Float32Array(A)], nc = V.length;
    for (let it = 0; it < iters; it++) {
      const sH = sS * Math.sqrt(3) * Math.pow(2, iters - it - 1) / Math.sqrt(Math.pow(4, iters) - 1), la = -Math.SQRT2 / sH;
      for (let y = 0; y < H; y++) { const o = y * W;
        for (let x = 1; x < W; x++) { const i = o + x, w = Math.exp(la * dx[i]); for (let c = 0; c < nc; c++) V[c][i] += w * (V[c][i - 1] - V[c][i]); }
        for (let x = W - 2; x >= 0; x--) { const i = o + x, w = Math.exp(la * dx[i + 1]); for (let c = 0; c < nc; c++) V[c][i] += w * (V[c][i + 1] - V[c][i]); } }
      for (let x = 0; x < W; x++) {
        for (let y = 1; y < H; y++) { const i = y * W + x, w = Math.exp(la * dy[i]); for (let c = 0; c < nc; c++) V[c][i] += w * (V[c][i - W] - V[c][i]); }
        for (let y = H - 2; y >= 0; y--) { const i = y * W + x, w = Math.exp(la * dy[i + W]); for (let c = 0; c < nc; c++) V[c][i] += w * (V[c][i + W] - V[c][i]); } }
    }
    const a = V[nc - 1]; return V.slice(0, nc - 1).map(v => { for (let i = 0; i < N; i++) v[i] = a[i] > 1e-4 ? v[i] / a[i] : 0; return v; });
  }
  // the direction the shapes run at each pixel (across their edges' slope), smoothed over about S pixels
  function flow(Y, W, H, s, ang = Math.PI / 9) {
    const N = W * H, E = new Float32Array(N), F = new Float32Array(N), Gg = new Float32Array(N), Ys = gauss(Y, W, H, 1);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x;
      const gx = (Ys[i - W + 1] + 2 * Ys[i + 1] + Ys[i + W + 1] - Ys[i - W - 1] - 2 * Ys[i - 1] - Ys[i + W - 1]) / 8, gy = (Ys[i + W - 1] + 2 * Ys[i + W] + Ys[i + W + 1] - Ys[i - W - 1] - 2 * Ys[i - W] - Ys[i - W + 1]) / 8;
      E[i] = gx * gx; F[i] = gx * gy; Gg[i] = gy * gy; }
    const e = gauss(E, W, H, s), f = gauss(F, W, H, s), g = gauss(Gg, W, H, s), tx = new Float32Array(N), ty = new Float32Array(N), an = new Float32Array(N);
    // where nothing much changes the strokes lie one steady way (slightly tilted), not in swirls from the grain
    let mean = 0; for (let i = 0; i < N; i++) mean += e[i] + g[i]; mean = mean / N || 1e-9; const du = Math.cos(ang), dv = -Math.sin(ang);
    for (let i = 0; i < N; i++) { const d = Math.sqrt((e[i] - g[i]) ** 2 + 4 * f[i] * f[i]), l1 = (e[i] + g[i] + d) / 2, l2 = (e[i] + g[i] - d) / 2;
      let u = l1 - e[i], v = -f[i]; const m = Math.hypot(u, v); if (m > 1e-12) { u /= m; v /= m; } else { u = du; v = dv; }
      const sure = (l1 - l2) / (l1 - l2 + .6 * mean); if (u * du + v * dv < 0) { u = -u; v = -v; }
      u = u * sure + du * (1 - sure); v = v * sure + dv * (1 - sure); const m2 = Math.hypot(u, v) || 1;
      tx[i] = u / m2; ty[i] = v / m2; an[i] = l1 + l2 > 1e-12 ? (l1 - l2) / (l1 + l2) : 0; }
    return { tx, ty, an };
  }
  // each of SRC's values averaged along the flow, L pixels each way (a line integral); with STOP, a stroke stops
  // where the first three (the colour) change by more than that, so it does not drag one shape into the next
  function along(SRC, fl, W, H, L, stop = 0) {
    const n = Math.max(1, Math.min(24, Math.round(L))), out = SRC.map(() => new Float32Array(W * H)), nc = SRC.length;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i0 = y * W + x; let wsum = 1; for (let c = 0; c < nc; c++) out[c][i0] = SRC[c][i0];
      for (const dir of [1, -1]) { let px = x + .5, py = y + .5, lu = fl.tx[i0] * dir, lv = fl.ty[i0] * dir;
        for (let k = 1; k <= n; k++) { const xi = px | 0, yi = py | 0; if (xi < 0 || yi < 0 || xi >= W || yi >= H) break; const j = yi * W + xi;
          let u = fl.tx[j], v = fl.ty[j]; if (u * lu + v * lv < 0) { u = -u; v = -v; } px += u; py += v; lu = u; lv = v;
          const xj = px | 0, yj = py | 0; if (xj < 0 || yj < 0 || xj >= W || yj >= H) break; const q = yj * W + xj, w = 1 - k / (n + 1);
          if (stop && Math.abs(SRC[0][q] - SRC[0][i0]) + Math.abs(SRC[1][q] - SRC[1][i0]) + Math.abs(SRC[2][q] - SRC[2][i0]) > stop) break; wsum += w;
          for (let c = 0; c < nc; c++) out[c][i0] += SRC[c][q] * w; } }
      for (let c = 0; c < nc; c++) out[c][i0] /= wsum; }
    return out;
  }
  // a seeded grain fixed to the layer: value noise of cells CELL layer pixels across
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function grain(W, H, rg, box, k, cell, seed) {
    const out = new Float32Array(W * H), c = Math.max(.3, cell * k);
    for (let y = 0; y < H; y++) { const v = (rg.y + y - box.y) / c, vi = Math.floor(v), fv = v - vi, sv = fv * fv * (3 - 2 * fv);
      for (let x = 0; x < W; x++) { const u = (rg.x + x - box.x) / c, ui = Math.floor(u), fu = u - ui, su = fu * fu * (3 - 2 * fu);
        const a = hash(ui, vi, seed), b = hash(ui + 1, vi, seed), d = hash(ui, vi + 1, seed), e = hash(ui + 1, vi + 1, seed);
        out[y * W + x] = a + (b - a) * su + (d - a) * sv + (a - b - d + e) * su * sv; } }
    return out;
  }
  // grain without the cells' grid: softened over half a cell and stretched back to its full range
  function soft(W, H, rg, box, k, cell, seed) {
    const g = gauss(grain(W, H, rg, box, k, cell, seed), W, H, Math.max(.5, cell * k * .5)); let lo = 1, hi = 0; for (const v of g) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const r = hi - lo || 1; for (let i = 0; i < g.length; i++) g[i] = (g[i] - lo) / r; return g;
  }
  // straight pencil strokes at ANG: grain long along the stroke and thin across it, fixed to the layer
  function streaks(W, H, rg, box, k, ang, across, alongPx, seed) {
    const out = new Float32Array(W * H), c = Math.cos(ang), s = Math.sin(ang), ca = Math.max(.4, across * k), cl = Math.max(1, alongPx * k); out.id = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = rg.x + x - box.x, Y = rg.y + y - box.y, u = (X * c + Y * s) / cl, v = (-X * s + Y * c) / ca;
      const vi = Math.floor(v), fv = v - vi, ui = Math.floor(u + hash(vi, 0, seed) * 7), fu = u + hash(vi, 0, seed) * 7 - ui;
      // each thin row a run of strokes, each stroke fading in and out along its length, rows softly apart
      out.id[y * W + x] = hash(ui, vi, seed); out[y * W + x] = Math.sin(Math.PI * fu) ** .5 * Math.sin(Math.PI * fv); }
    return out;
  }
  // lines where the brightness turns, drawn as an artist would outline (a difference of blurs, softly thresholded)
  function lines(Y, W, H, s, keen) {
    const a = gauss(Y, W, H, s), b = gauss(Y, W, H, s * 1.6), out = new Float32Array(W * H), thr = .03 + .12 * (1 - keen);
    for (let i = 0; i < out.length; i++) { const d = 20 * (a[i] - b[i]) + thr; out[i] = d >= 0 ? 0 : Math.min(1, Math.tanh(-d * 12)); }
    return out;
  }

  // ----- the looks -----
  const memo = new Map();
  function apply(A, rg, o, box, k) {
    if (!on(o) || rg.w < 3 || rg.h < 3) return;
    const W = rg.w, H = rg.h, N = W * H, img = A.c.getImageData(rg.x, rg.y, W, H), D = img.data;
    // a still picture is the same frame after frame: its look is kept for it
    let sum = 0; const step = Math.max(1, (N * 4 / 6000) | 0); for (let i = 0; i < D.length; i += step) sum = (sum * 31 + D[i]) | 0;
    const key = [o.pLook, +o.pSize, +o.pDetail, +o.pPaper, +o.pAmt, o.pInk, o.pPaperCol, W, H, Math.round(box.x - rg.x), Math.round(box.y - rg.y), k.toFixed(3), sum].join('|');
    const hit = memo.get(key); if (hit) { A.c.putImageData(hit, rg.x, rg.y); return; }
    const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), Al = new Float32Array(N), Y = new Float32Array(N);
    for (let i = 0; i < N; i++) { const a = D[i * 4 + 3] / 255; Al[i] = a; R[i] = D[i * 4] / 255; G[i] = D[i * 4 + 1] / 255; B[i] = D[i * 4 + 2] / 255; Y[i] = .2126 * R[i] + .7152 * G[i] + .0722 * B[i]; }
    const size = clamp(+o.pSize || 8, 1, 60) * k, det = clamp(+(o.pDetail ?? 50), 0, 100) / 100, paper = clamp(+(o.pPaper ?? 40), 0, 100) / 100;
    let out;
    if (o.pLook === 'oil') {
      // simplified colours, smeared along the shapes as a brush follows them, lit as paint standing off a woven canvas
      const S0 = keepEdges([R, G, B], Al, [R, G, B], W, H, size * 1.2, .22, 3), fl = flow(Y, W, H, size * 1.5);
      const dab = soft(W, H, rg, box, k, Math.max(.8, size / k / 3), 7), hair = grain(W, H, rg, box, k, .7, 8), paint = new Float32Array(N);
      for (let i = 0; i < N; i++) paint[i] = .65 * dab[i] + .35 * hair[i];
      const [r, g, b, h] = along([...S0, paint], fl, W, H, size * 1.4, .3), weave = grain(W, H, rg, box, k, 1.6, 3), relief = det;
      out = [r, g, b];
      for (let i = 0; i < N; i++) { const hx = h[Math.min(N - 1, i + 1)] - h[Math.max(0, i - 1)], hy = h[Math.min(N - 1, i + W)] - h[Math.max(0, i - W)];
        const lit = 1 + relief * clamp(-(hx + hy) * 2.8, -.22, .22) + paper * .1 * (weave[i] - .5);
        for (const c of out) c[i] = clamp(c[i] * lit, 0, 1); }
    } else if (o.pLook === 'water') {
      // washes: simplified colours with wet, wandering edges, lightened as pigment in water, pooled darker where
      // washes meet, granulating in the paper's tooth
      const wob = soft(W, H, rg, box, k, Math.max(2, size / k * 2), 11), wob2 = soft(W, H, rg, box, k, Math.max(2, size / k * 2), 12), amt = size * .45;
      const Rw = new Float32Array(N), Gw = new Float32Array(N), Bw = new Float32Array(N), Aw = new Float32Array(N);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, sx = clamp(Math.round(x + (wob[i] - .5) * 2 * amt), 0, W - 1), sy = clamp(Math.round(y + (wob2[i] - .5) * 2 * amt), 0, H - 1), j = sy * W + sx;
        Rw[i] = R[j]; Gw[i] = G[j]; Bw[i] = B[j]; Aw[i] = Al[j]; }
      const S0 = keepEdges([Rw, Gw, Bw], Aw, [Rw, Gw, Bw], W, H, size * 2.5, .25, 3), Ys = new Float32Array(N);
      for (let i = 0; i < N; i++) Ys[i] = .2126 * S0[0][i] + .7152 * S0[1][i] + .0722 * S0[2][i];
      const near = gauss(Ys, W, H, Math.max(1, size * .3)), fine = grain(W, H, rg, box, k, .9, 21), broad = soft(W, H, rg, box, k, 18, 22), pc = rgbOf(o.pPaperCol);
      out = S0;
      for (let i = 0; i < N; i++) { const edge = clamp(Math.abs(Ys[i] - near[i]) * 7, 0, 1), dark = 1 - Ys[i];
        for (let c = 0; c < 3; c++) { let pig = 1 - out[c][i]; pig = pig * .72 * (1 + det * 1.2 * edge) * (1 + (broad[i] - .5) * .3) * (1 + paper * dark * (fine[i] - .5) * 1.1);
          out[c][i] = clamp(pc[c] * (1 - clamp(pig, 0, 1)), 0, 1); } }
    } else {
      // drawn: lines where the brightness turns, then (pencil) straight hatching that builds up in the shadows or
      // (ink) solid black in the deepest ones, or (cartoon) a few flat tones
      const ink = rgbOf(o.pInk), pc = rgbOf(o.pPaperCol), toon = o.pLook === 'cartoon', S0 = keepEdges([R, G, B], Al, [R, G, B], W, H, size * (toon ? 1.5 : 1), toon ? .15 : .25, 3);
      const Ys = new Float32Array(N); for (let i = 0; i < N; i++) Ys[i] = .2126 * S0[0][i] + .7152 * S0[1][i] + .0722 * S0[2][i];
      const Ln = lines(Ys, W, H, Math.max(.7, size * .15), det), tooth = grain(W, H, rg, box, k, .8, 31);
      if (toon) {
        const lv = Math.round(3 + det * 5); out = S0;
        for (let i = 0; i < N; i++) { const y = Ys[i], q = Math.floor(y * lv) / lv, sx = y - q, qt = q + (1 / lv) * (.5 + .5 * Math.tanh((sx * lv - .5) * 8)), f = y > 1e-3 ? qt / y : 0;
          for (let c = 0; c < 3; c++) out[c][i] = clamp(out[c][i] * f * (1 - Ln[i]) + ink[c] * Ln[i], 0, 1); }
      } else {
        const tone = new Float32Array(N);
        if (o.pLook === 'pencil') {
          // the outline sketch: the picture dodged by its own blurred negative, dark only where it changes
          const inv = new Float32Array(N); for (let i = 0; i < N; i++) inv[i] = 1 - Ys[i]; const bi = gauss(inv, W, H, Math.max(1, size * .5));
          const h1 = streaks(W, H, rg, box, k, .87, 2.4, size / k * 6, 41), h2 = streaks(W, H, rg, box, k, -.7, 2.4, size / k * 6, 42);
          for (let i = 0; i < N; i++) { const sk = clamp(Ys[i] / Math.max(.02, 1 - bi[i]), 0, 1), line = clamp((1 - sk) * (1.6 + det * 2.4), 0, 1);
            // how dark: light parts left as paper, shadows built up stroke on stroke over a soft smudge of graphite
            const d = clamp(clamp((.8 - Ys[i]) / .65, 0, 1) ** 1.5 * (.6 + det * .8), 0, 1), sh1 = h1[i] ** 3, sh2 = h2[i] ** 3;
            const p1 = sh1 * clamp((d - h1.id[i]) * 6 + .5, 0, 1), p2 = sh2 * clamp(((d - .5) / .5 - h2.id[i]) * 6 + .5, 0, 1), smudge = d * d * .65;
            tone[i] = clamp(Math.max(line * .9, smudge + (1 - smudge) * Math.max(p1, p2) * .85), 0, 1) * clamp(1 - paper * .45 * (1 - 2 * tooth[i]), 0, 1); }
        } else {
          const a = gauss(Ys, W, H, Math.max(.7, size * .15)), b = gauss(Ys, W, H, Math.max(.7, size * .15) * 1.6), eps = .22 + det * .3;
          for (let i = 0; i < N; i++) { const X = 21 * a[i] - 20 * b[i], fill = X >= eps ? 0 : Math.tanh((eps - X) * 30);
            tone[i] = Math.max(Ln[i], fill) * clamp(1 - paper * .25 * (1 - 2 * tooth[i]), 0, 1); }
        }
        out = [0, 1, 2].map(c => { const v = new Float32Array(N); for (let i = 0; i < N; i++) v[i] = clamp(pc[c] * (1 - tone[i]) + ink[c] * tone[i], 0, 1); return v; });
      }
    }
    const amt = clamp(+o.pAmt, 0, 100) / 100;
    for (let i = 0; i < N; i++) { if (!D[i * 4 + 3]) continue; for (let c = 0; c < 3; c++) D[i * 4 + c] = Math.round(255 * (amt * out[c][i] + (1 - amt) * D[i * 4 + c] / 255)); }
    A.c.putImageData(img, rg.x, rg.y);
    memo.set(key, img); if (memo.size > 6) memo.delete(memo.keys().next().value);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });

  // ----- for agents -----
  LIVE.ops.paint_look = a => {
    const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    if (!PROPS[L.type]?.includes('pLook')) throw new Error(`${L.name} cannot take a paint look`);
    const look = a.look == null ? null : a.look === 'off' || a.look === '' ? '' : { oil: 'oil', oil_paint: 'oil', water: 'water', watercolour: 'water', watercolor: 'water', pencil: 'pencil', ink: 'ink', cartoon: 'cartoon' }[a.look];
    if (look === undefined) throw new Error('look is off, oil, watercolour, pencil, ink or cartoon');
    const num = (v, lo, hi) => Math.max(lo, Math.min(hi, +v || 0));
    if (look != null) L.p.pLook = look; if (a.brush != null) L.p.pSize = num(a.brush, 1, 60); if (a.detail != null) L.p.pDetail = num(a.detail, 0, 100);
    if (a.paper != null) L.p.pPaper = num(a.paper, 0, 100); if (a.amount != null) L.p.pAmt = num(a.amount, 0, 100);
    if (a.ink != null) L.p.pInk = String(a.ink); if (a.paper_colour != null) L.p.pPaperCol = String(a.paper_colour);
    commit(); refresh();
    return { ok: true, message: `${L.name}: ${L.p.pLook ? FRAME_CHOICES.pLook.find(c => c[0] === L.p.pLook)[1] : 'no paint look'}`, look: L.p.pLook || 'off', brush: L.p.pSize, detail: L.p.pDetail, paper: L.p.pPaper, amount: L.p.pAmt };
  };
  return { KEYS, apply, on, keepEdges, flow, along, gauss, lines, clear: () => memo.clear() };
})();
