// Sharpen: an unsharp mask on any layer that draws, as photo and video tools sharpen. Under Sharpen: Amount % (0 off,
// up to 500), Radius px (how wide an edge it works on: under 1 for fine detail, a few for a soft picture) and
// Threshold (how different neighbouring pixels must be before they are sharpened, 0 to 255, so smooth skin and sky
// stay smooth while edges get crisp). It sharpens the light only, so no coloured fringes come up, and see-through
// edges get no dark rim. Pictures, clips, text, shapes, groups, and adjustment layers for everything under them;
// every setting keys. Agents use sharpen.
const Sharpen = (() => {
  const KEYS = ['usmAmt', 'usmRad', 'usmThr'];
  Object.assign(DEFAULTS, { usmAmt: 0, usmRad: 1.5, usmThr: 0 });
  Object.assign(LABEL, { usmAmt: 'Amount %', usmRad: 'Radius px', usmThr: 'Threshold' });
  ANIM.push(...KEYS);
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Sharpen', KEYS]);
  const on = o => +o.usmAmt > .5;
  const wants = L => +L.p.usmAmt > .5 || !!L.keys.usmAmt?.length;
  // a soft copy of A (W by H): a true bell curve for small radii, three box passes for bigger ones; every pass runs
  // along rows, with the edges held, so a 1080p sheet takes a few milliseconds a pass
  function boxPass(A, W, H, r, O, T) {
    const inv = 1 / (2 * r + 1);
    for (let y = 0; y < H; y++) { const o = y * W, last = o + W - 1; let s = 0;
      for (let i = -r; i <= r; i++) s += A[i < 0 ? o : i >= W ? last : o + i];
      for (let x = 0; x < W; x++) { T[o + x] = s * inv; const a = x + r + 1, b = x - r; s += (a < W ? A[o + a] : A[last]) - (b > 0 ? A[o + b] : A[o]); } }
    const C = new Float32Array(W);
    for (let i = -r; i <= r; i++) { const o = (i < 0 ? 0 : i >= H ? H - 1 : i) * W; for (let x = 0; x < W; x++) C[x] += T[o + x]; }
    for (let y = 0; y < H; y++) { const o = y * W, a = (y + r + 1 < H ? y + r + 1 : H - 1) * W, b = (y - r > 0 ? y - r : 0) * W;
      for (let x = 0; x < W; x++) { O[o + x] = C[x] * inv; C[x] += T[a + x] - T[b + x]; } }
    return O;
  }
  function soften(A, W, H, sigma) {
    if (sigma >= 1.2) { const r = Math.max(1, Math.round(Math.sqrt(12 * sigma * sigma / 3 + 1) / 2)); const T = new Float32Array(W * H), B1 = boxPass(A, W, H, r, new Float32Array(W * H), T), B2 = boxPass(B1, W, H, r, new Float32Array(W * H), T); return boxPass(B2, W, H, r, B1, T); }
    const R = Math.max(1, Math.ceil(sigma * 3)), K = new Float32Array(2 * R + 1); let s = 0;
    for (let i = -R; i <= R; i++) { K[i + R] = Math.exp(-i * i / (2 * sigma * sigma)); s += K[i + R]; } for (let i = 0; i < K.length; i++) K[i] /= s;
    const T = new Float32Array(W * H), O = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { const o = y * W; for (let x = 0; x < W; x++) { let v = 0; if (x >= R && x < W - R) for (let i = -R; i <= R; i++) v += A[o + x + i] * K[i + R]; else for (let i = -R; i <= R; i++) { const xx = x + i < 0 ? 0 : x + i >= W ? W - 1 : x + i; v += A[o + xx] * K[i + R]; } T[o + x] = v; } }
    for (let y = 0; y < H; y++) { const o = y * W; for (let i = -R; i <= R; i++) { const q = (y + i < 0 ? 0 : y + i >= H ? H - 1 : y + i) * W, kk = K[i + R]; for (let x = 0; x < W; x++) O[o + x] += T[q + x] * kk; } }
    return O;
  }
  // A: the sheet; RG: the part of it to change; K: sheet pixels to the layer's own
  function apply(A, rg, o, k) {
    if (!on(o) || rg.w < 3 || rg.h < 3 || typeof Subject === 'undefined') return;
    const W = rg.w, H = rg.h, N = W * H, img = A.c.getImageData(rg.x, rg.y, W, H), D = img.data;
    const amt = Math.min(500, +o.usmAmt) / 100, sig = Math.max(.2, Math.min(64, +o.usmRad || 1.5)) * k, thr = Math.max(0, Math.min(255, +o.usmThr || 0));
    // the light, and how solid each pixel is, so see-through edges are softened without the clear part
    const Y = new Float32Array(N), Al = new Float32Array(N); let solid = true;
    for (let i = 0, j = 0; i < N; i++, j += 4) { const a = D[j + 3] / 255; Al[i] = a; if (a < 1) solid = false; Y[i] = (.299 * D[j] + .587 * D[j + 1] + .114 * D[j + 2]) * a; }
    // a sheet with nothing see-through (an adjustment layer over the picture) needs no softened coverage
    const sY = soften(Y, W, H, sig), sA = solid ? null : soften(Al, W, H, sig);
    for (let i = 0, j = 0; i < N; i++, j += 4) { const a = Al[i]; if (a <= 0) continue;
      const y = Y[i] / a, by = solid ? sY[i] : sA[i] > 1e-4 ? sY[i] / sA[i] : y, d = y - by; if (Math.abs(d) <= thr) continue;
      // past the threshold the sharpening fades in, so there is no hard step
      const add = amt * (thr > 0 ? d * Math.min(1, (Math.abs(d) - thr) / Math.max(1, thr)) : d);
      D[j] = D[j] + add; D[j + 1] = D[j + 1] + add; D[j + 2] = D[j + 2] + add; }
    A.c.putImageData(img, rg.x, rg.y);
  }
  document.addEventListener('DOMContentLoaded', () => {
    Object.assign(LIVE.ops, {
      sharpen: a => { const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) || (a.layer == null ? cur() : null);
        if (!L) throw new Error(a.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'Pick a layer');
        if (!PROPS[L.type]?.includes('usmAmt')) throw new Error(`${L.name} is a ${L.type} layer, which does not take Sharpen`);
        for (const [k, v, lo, hi] of [['usmAmt', a.amount, 0, 500], ['usmRad', a.radius, .2, 64], ['usmThr', a.threshold, 0, 255]]) if (v != null) { if (!Number.isFinite(+v)) throw new Error(`${k}: a number from ${lo} to ${hi}`); setProp(L, k, Math.max(lo, Math.min(hi, +v))); }
        commit(); refresh(); return { ok: true, layer: L.id, amount: L.p.usmAmt, radius: L.p.usmRad, threshold: L.p.usmThr }; },
    });
  });
  return { KEYS, on, wants, apply };
})();
