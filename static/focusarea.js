// In focus: a selection of the parts of a photo that are sharp, leaving out what the lens left soft (a portrait's
// background, the far end of a close-up). In Paint, pick Select > Range and In focus; Fuzziness says how soft a part
// may be and still count. Agents use paint_pixels with select range "focus".
//
// How: at the middle of each edge, how much sharper the picture is than a copy blurred by a known amount says how
// blurred that edge already is (Zhuo and Sim); those readings are spread across the picture along its own colours
// (a domain transform filter), so a plain area takes the readings of the edges it joins without a change of colour.
// A plain area right beside a sharp subject, with nothing of its own to read, can come with the subject.
const FocusArea = (() => {
  // a 1D gaussian blur of a W x H field, across then down
  function gauss(A, W, H, s) {
    const r = Math.max(1, Math.ceil(s * 3)), k = new Float32Array(2 * r + 1); let t = 0; for (let i = -r; i <= r; i++) t += k[i + r] = Math.exp(-i * i / (2 * s * s)); for (let i = 0; i < k.length; i++) k[i] /= t;
    const T = new Float32Array(W * H), O = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * A[y * W + Math.min(W - 1, Math.max(0, x + i))]; T[y * W + x] = v; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * T[Math.min(H - 1, Math.max(0, y + i)) * W + x]; O[y * W + x] = v; }
    return O;
  }
  const grad = (Y, W, H, D) => { const G = new Float32Array(W * H); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, gx = Y[i + 1] - Y[i - 1], gy = Y[i + W] - Y[i - W]; G[i] = Math.hypot(gx, gy) / 2;
    // which way the edge crosses, in four: across, down and the two diagonals
    if (D) { const a = (Math.atan2(gy, gx) * 180 / Math.PI + 180) % 180; D[i] = a < 22.5 || a >= 157.5 ? 1 : a < 67.5 ? W + 1 : a < 112.5 ? W : W - 1; } } return G; };

  // a recursive domain transform filter of A and B together (W x H) guided by the colours C (RGB, 0..1), reach SS px,
  // colour step SR
  function rf(A, B, C, W, H, SS, SR, N = 3) {
    const J = Float32Array.from(A), K = Float32Array.from(B), dx = new Float32Array(W * H), dy = new Float32Array(W * H), r = SS / SR;
    for (let y = 0; y < H; y++) for (let x = 1; x < W; x++) { const i = y * W + x, j = i - 1; dx[i] = 1 + r * (Math.abs(C[i * 3] - C[j * 3]) + Math.abs(C[i * 3 + 1] - C[j * 3 + 1]) + Math.abs(C[i * 3 + 2] - C[j * 3 + 2])); }
    for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, j = i - W; dy[i] = 1 + r * (Math.abs(C[i * 3] - C[j * 3]) + Math.abs(C[i * 3 + 1] - C[j * 3 + 1]) + Math.abs(C[i * 3 + 2] - C[j * 3 + 2])); }
    const wx = new Float32Array(W * H), wy = new Float32Array(W * H);
    for (let it = 0; it < N; it++) {
      const sh = SS * Math.sqrt(3) * Math.pow(2, N - it - 1) / Math.sqrt(Math.pow(4, N) - 1), la = -Math.sqrt(2) / sh;
      for (let i = 0; i < W * H; i++) { wx[i] = Math.exp(la * dx[i]); wy[i] = Math.exp(la * dy[i]); }
      for (let y = 0; y < H; y++) { const o = y * W;
        for (let x = 1; x < W; x++) { const i = o + x, w = wx[i]; J[i] += w * (J[i - 1] - J[i]); K[i] += w * (K[i - 1] - K[i]); }
        for (let x = W - 2; x >= 0; x--) { const i = o + x, w = wx[i + 1]; J[i] += w * (J[i + 1] - J[i]); K[i] += w * (K[i + 1] - K[i]); } }
      for (let x = 0; x < W; x++) {
        for (let y = 1; y < H; y++) { const i = y * W + x, w = wy[i]; J[i] += w * (J[i - W] - J[i]); K[i] += w * (K[i - W] - K[i]); }
        for (let y = H - 2; y >= 0; y--) { const i = y * W + x, w = wy[i + W]; J[i] += w * (J[i + W] - J[i]); K[i] += w * (K[i + W] - K[i]); } }
    }
    return [J, K];
  }
  // how blurred each place is, in pixels of the work copy (0 sharp), and that copy's size
  function blurMap(d, w, h) {
    const k = Math.min(1, 1600 / Math.max(w, h)), W = Math.max(8, Math.round(w * k)), H = Math.max(8, Math.round(h * k));
    // brightness at the work size (a box average of the pixels each covers)
    const Y = new Float32Array(W * H), C3 = new Float32Array(W * H * 3), cnt = new Float32Array(W * H);
    for (let y = 0; y < h; y++) { const yy = Math.min(H - 1, (y * k) | 0); for (let x = 0; x < w; x++) { const xx = Math.min(W - 1, (x * k) | 0), j = (y * w + x) * 4, i = yy * W + xx; Y[i] += (.299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2]) / 255; C3[i * 3] += d[j] / 255; C3[i * 3 + 1] += d[j + 1] / 255; C3[i * 3 + 2] += d[j + 2] / 255; cnt[i]++; } }
    for (let i = 0; i < Y.length; i++) { const c = cnt[i] || 1; Y[i] /= c; C3[i * 3] /= c; C3[i * 3 + 1] /= c; C3[i * 3 + 2] /= c; }
    // edges and how they compare with a copy blurred by s0
    // (both from a lightly smoothed copy, so grain does not make a soft edge look sharp)
    const p0 = .8, s0 = 1.2, Dn = new Int32Array(W * H), G1 = grad(gauss(Y, W, H, p0), W, H, Dn), G2 = grad(gauss(Y, W, H, Math.hypot(p0, s0)), W, H);
    const sorted = Float32Array.from(G1).sort(), T = Math.max(.012, sorted[Math.floor(sorted.length * .85)]);
    const num = new Float32Array(W * H), wt = new Float32Array(W * H);
    // read only at the middle of each edge, where it is steepest across (on its flanks the ratio means nothing)
    for (let i = W + 1; i < W * H - W - 1; i++) { if (G1[i] < T || G2[i] < 1e-4 || G1[i] < G1[i - Dn[i]] || G1[i] < G1[i + Dn[i]]) continue; const R = G1[i] / G2[i], se = R > 1.02 ? s0 / Math.sqrt(R * R - 1) : 8, s = Math.min(8, Math.sqrt(Math.max(0, se * se - p0 * p0))); num[i] = s; wt[i] = 1; }
    // spread from the edges along the picture's own colours (a domain transform filter): a plain area takes the
    // readings of edges it joins without crossing a change of colour, so a plain background next to a sharp subject
    // takes the background's softness, not the subject's
    // (the colours smoothed first, so grain is no change of colour)
    const SC = new Float32Array(W * H * 3); for (let c = 0; c < 3; c++) { const one = new Float32Array(W * H); for (let i = 0; i < W * H; i++) one[i] = C3[i * 3 + c]; const g = gauss(one, W, H, 1.5); for (let i = 0; i < W * H; i++) SC[i * 3 + c] = g[i]; }
    const [dn, dw] = rf(num, wt, SC, W, H, 60, .3), F = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) F[i] = dw[i] > 1e-6 ? dn[i] / dw[i] : 8;
    return { S: F, W, H, k };
  }

  // the selection into o (RGBA, white with alpha), how soft a place may be set by fuzziness 0 to 100
  let memo = null;
  function into(d, o, w, h, fz) {
    let sum = 0; for (let i = 0; i < d.length; i += Math.max(4, (d.length >> 12) & ~3)) sum = (sum * 31 + d[i]) >>> 0;
    const key = w + 'x' + h + ':' + sum; if (!memo || memo.key !== key) memo = { key, ...blurMap(d, w, h) };
    // (a perfectly sharp edge reads under 1 px here)
    const { S, W, H, k } = memo, lim = .8 + fz / 100 * 2;
    for (let y = 0; y < h; y++) { const fy = Math.min(H - 1.001, Math.max(0, y * k - .5 + k / 2)), y0 = fy | 0, ty = fy - y0;
      for (let x = 0; x < w; x++) { const fx = Math.min(W - 1.001, Math.max(0, x * k - .5 + k / 2)), x0 = fx | 0, tx = fx - x0, i = y0 * W + x0;
        const s = S[i] * (1 - tx) * (1 - ty) + S[i + 1] * tx * (1 - ty) + S[i + W] * (1 - tx) * ty + S[i + W + 1] * tx * ty, v = Math.max(0, Math.min(1, (lim + .3 - s) / .6)), j = (y * w + x) * 4;
        if (!d[j + 3] || v <= 0) continue; o[j] = o[j + 1] = o[j + 2] = 255; o[j + 3] = Math.round(v * d[j + 3]); } }
  }
  return { blurMap, into };
})();
