// Smooth skin: a portrait's skin evened out the way a retoucher does it, with the face's edges and the skin's own
// fine texture kept. Under Smooth skin: Amount (0 off, up to 100), Texture % (how much of the skin's finest grain,
// its pores, comes back on top, so it never looks like plastic), Radius px (how big a blemish it evens out) and
// Skin only (on: only colours like skin are touched, found by their hue and kept soft at the edges; off: the whole
// layer). It works as frequency separation does: an edge-keeping blur (a guided filter, which stops at edges like
// an eye or a lip) for the light and colour, and the finest detail laid back over it. Pictures, clips, any layer, and
// adjustment layers for everything under them. Agents use smooth_skin.
const SkinSmooth = (() => {
  if (typeof Subject === 'undefined' || !Subject.guided) return { on: () => false, wants: () => false, apply() {} };
  const KEYS = ['skAmt', 'skTex', 'skRad', 'skOnly'];
  Object.assign(DEFAULTS, { skAmt: 0, skTex: 40, skRad: 8, skOnly: true });
  Object.assign(LABEL, { skAmt: 'Amount %', skTex: 'Texture %', skRad: 'Radius px', skOnly: 'Skin only' });
  ANIM.push('skAmt', 'skTex', 'skRad');
  window.FLAGS?.add('skOnly');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Smooth skin', KEYS]);

  const on = o => +o.skAmt > .5;
  const wants = L => +L.p.skAmt > .5 || !!L.keys.skAmt?.length;
  // how much a colour is like skin, 0 to 1: its chroma (Cb, Cr) inside the band skin of every tone falls in, soft at
  // the band's edge, and neither near black nor blown out
  function skinness(r, g, b) {
    const y = .299 * r + .587 * g + .114 * b, cb = 128 - .168736 * r - .331264 * g + .5 * b, cr = 128 + .5 * r - .418688 * g - .081312 * b;
    const soft = (v, lo, hi, e) => Math.max(0, Math.min(1, Math.min((v - lo) / e + 1, (hi - v) / e + 1)));
    return soft(cb, 80, 125, 8) * soft(cr, 136, 172, 8) * soft(y, 40, 250, 25);
  }
  // A: the sheet; RG: the part of it to change; K: sheet pixels to the layer's own
  function apply(A, rg, o, k) {
    if (!on(o) || rg.w < 4 || rg.h < 4) return;
    const W = rg.w, H = rg.h, N = W * H, img = A.c.getImageData(rg.x, rg.y, W, H), D = img.data;
    const amt = Math.min(100, +o.skAmt) / 100, tex = Math.max(0, Math.min(100, +o.skTex || 0)) / 100, R = Math.max(1, Math.round(Math.max(1, +o.skRad || 8) * k));
    const fine = Math.max(1, Math.round(1.2 * k)), eps = .012, only = o.skOnly !== false && o.skOnly !== 'false';
    // the mask: how much each pixel is skin, smoothed a little so its edge never shows
    let M = new Float32Array(N);
    if (only) { for (let i = 0, j = 0; i < N; i++, j += 4) M[i] = D[j + 3] ? skinness(D[j], D[j + 1], D[j + 2]) : 0; M = Subject.boxMean(Subject.boxMean(M, W, H, Math.max(1, Math.round(R / 3))), W, H, Math.max(1, Math.round(R / 3))); }
    else M.fill(1);
    const ch = new Float32Array(N), out = [];
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < N; i++) ch[i] = D[i * 4 + c] / 255;
      // the even light and colour (stops at edges), and the finest grain (what a small blur takes away)
      const smooth = Subject.guided(ch, ch, W, H, R, eps), soft = Subject.boxMean(Subject.boxMean(ch, W, H, fine), W, H, fine);
      const o2 = new Float32Array(N); for (let i = 0; i < N; i++) o2[i] = smooth[i] + tex * (ch[i] - soft[i]); out.push(o2);
    }
    for (let i = 0, j = 0; i < N; i++, j += 4) { const m = M[i] * amt; if (m < .002 || !D[j + 3]) continue;
      for (let c = 0; c < 3; c++) D[j + c] = D[j + c] + (out[c][i] * 255 - D[j + c]) * m; }
    A.c.putImageData(img, rg.x, rg.y);
  }

  Object.assign(LIVE.ops, {
    smooth_skin: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('skAmt')) throw new Error(`${L.name} cannot take skin smoothing`);
      const set = { skAmt: a.amount, skTex: a.texture, skRad: a.radius }, lim = { skAmt: [0, 100], skTex: [0, 100], skRad: [1, 100] };
      for (const [k, v] of Object.entries(set)) if (v != null && !(+v >= lim[k][0] && +v <= lim[k][1])) throw new Error(`${LABEL[k]} is ${lim[k][0]} to ${lim[k][1]}`);
      for (const [k, v] of Object.entries(set)) if (v != null) setProp(L, k, +v);
      if (a.skin_only != null) setProp(L, 'skOnly', !!a.skin_only);
      refresh(); return { ok: true, message: on(L.p) ? `${L.name}: skin smoothed ${L.p.skAmt}%, texture ${L.p.skTex}%${L.p.skOnly === false ? ', the whole layer' : ''}` : `${L.name}: no skin smoothing` };
    },
  });
  return { apply, on, wants, skinness };
})();
