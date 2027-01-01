// Lens blur: a picture or clip blurred the way a camera lens blurs what is out of focus, not the way a soft-focus
// filter does: every point of light spreads into a disc (or the six-sided shape of an iris's blades), so lamps,
// fairy lights and glints on water turn into the round or hexagonal balls of light called bokeh, and bright things
// stay bright. Under Lens blur: Radius px (0 off), Iris (Round or Six blades), Highlights % (how much the brightest
// points bloom into bright balls) and Turn° (the six-sided iris's angle). Radius keys, so focus can pull in and
// out. Worked in linear light. Pictures, clips, any layer, and adjustment layers for everything under them. Agents use
// lens_blur.
const LensBlur = (() => {
  const KEYS = ['lbRad', 'lbIris', 'lbHigh', 'lbTurn'];
  Object.assign(DEFAULTS, { lbRad: 0, lbIris: 'round', lbHigh: 50, lbTurn: 0 });
  Object.assign(LABEL, { lbRad: 'Radius px', lbIris: 'Iris', lbHigh: 'Highlights %', lbTurn: 'Turn°' });
  FRAME_CHOICES.lbIris = [['round', 'Round'], ['hex', 'Six blades']];
  ANIM.push('lbRad', 'lbHigh', 'lbTurn');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Lens blur', KEYS]);
  const on = o => +o.lbRad >= .5;
  const wants = L => +L.p.lbRad >= .5 || !!L.keys.lbRad?.length;
  const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const v = i / 255; LIN[i] = v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }
  const SN = 16384, SRGB = new Uint8Array(SN + 1); for (let i = 0; i <= SN; i++) { const v = i / SN; SRGB[i] = Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)); }
  const toS = v => SRGB[v <= 0 ? 0 : v >= 1 ? SN : (v * SN + .5) | 0];
  // the shape of the iris, R pixels from its middle to its edge, as one span of x for each row (both shapes are convex,
  // so a row of the shape is one unbroken run): [dy, x from, x to, ...]
  const shapes = new Map();
  function iris(R, kind, turn) {
    const key = `${R}|${kind}|${Math.round(turn)}`; let s = shapes.get(key); if (s) return s;
    const pts = [], a0 = turn * Math.PI / 180, cos30 = Math.cos(Math.PI / 6);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      let inside;
      if (kind === 'hex') { const c = Math.cos(-a0), si = Math.sin(-a0), u = x * c - y * si, v = x * si + y * c; inside = true;
        for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; if (Math.abs(u * Math.cos(a) + v * Math.sin(a)) > R * cos30 + .35) inside = false; } }
      else inside = x * x + y * y <= R * R + R * .6;
      if (inside) { const last = pts.length - 3; if (last >= 0 && pts[last] === y) pts[last + 2] = x; else pts.push(y, x, x); }
    }
    s = Int16Array.from(pts); if (shapes.size > 24) shapes.clear(); shapes.set(key, s); return s;
  }
  // A: the sheet; RG: the part of it to change; K: sheet pixels to the layer's own
  function apply(A, rg, o, k) {
    if (!on(o) || rg.w < 4 || rg.h < 4) return;
    const W = rg.w, H = rg.h, rad = Math.max(.5, +o.lbRad * k), img = A.c.getImageData(rg.x, rg.y, W, H), D = img.data;
    // worked small enough that the iris is at most 16 pixels across its radius, then brought back up
    const s = Math.min(1, 16 / rad), w = Math.max(2, Math.round(W * s)), h = Math.max(2, Math.round(H * s)), R = Math.max(1, Math.round(rad * s));
    const hi = Math.max(0, Math.min(100, +o.lbHigh || 0)) / 100, gain = 1 + hi * 14, knee = .72;
    // the small picture in linear light, its brightest points lifted (light the sensor clipped was brighter still)
    const Rr = new Float32Array(w * h), Gg = new Float32Array(w * h), Bb = new Float32Array(w * h), Aa = new Float32Array(w * h);
    if (w === W && h === H) for (let i = 0, j = 0; i < w * h; i++, j += 4) { const al = D[j + 3] / 255; let lr = LIN[D[j]], lg = LIN[D[j + 1]], lb = LIN[D[j + 2]];
      if (hi) { const m = lr > lg ? (lr > lb ? lr : lb) : (lg > lb ? lg : lb); if (m > knee) { const f = 1 + (gain - 1) * ((m - knee) / (1 - knee)) ** 2; lr *= f; lg *= f; lb *= f; } }
      Rr[i] = lr * al; Gg[i] = lg * al; Bb[i] = lb * al; Aa[i] = al; }
    else for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * W / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * W / w)), y0 = Math.floor(y * H / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / h));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const j = (yy * W + xx) * 4, al = D[j + 3] / 255; let lr = LIN[D[j]], lg = LIN[D[j + 1]], lb = LIN[D[j + 2]];
        const m = Math.max(lr, lg, lb); if (hi && m > knee) { const f = 1 + (gain - 1) * ((m - knee) / (1 - knee)) ** 2; lr *= f; lg *= f; lb *= f; }
        r += lr * al; g += lg * al; b += lb * al; a += al; n++; }
      const i = y * w + x; Rr[i] = r / n; Gg[i] = g / n; Bb[i] = b / n; Aa[i] = a / n;
    }
    // every point spread over the iris's shape: running sums along each row, so a row of the shape costs two reads
    const sp = iris(R, o.lbIris === 'hex' ? 'hex' : 'round', +o.lbTurn || 0), w1 = w + 1;
    const run = B => { const P = new Float64Array(w1 * h); for (let y = 0; y < h; y++) { let acc = 0; for (let x = 0; x < w; x++) { acc += B[y * w + x]; P[y * w1 + x + 1] = acc; } } return P; };
    const PR = run(Rr), PG = run(Gg), PB = run(Bb), PA = run(Aa);
    const oR = new Float32Array(w * h), oG = new Float32Array(w * h), oB = new Float32Array(w * h), oA = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let q = 0; q < sp.length; q += 3) { const Y = y + sp[q]; if (Y < 0 || Y >= h) continue;
        const X0 = Math.max(0, x + sp[q + 1]), X1 = Math.min(w - 1, x + sp[q + 2]); if (X1 < X0) continue;
        const lo = Y * w1 + X0, hi2 = Y * w1 + X1 + 1; r += PR[hi2] - PR[lo]; g += PG[hi2] - PG[lo]; b += PB[hi2] - PB[lo]; a += PA[hi2] - PA[lo]; n += X1 - X0 + 1; }
      const i = y * w + x; oR[i] = r / n; oG[i] = g / n; oB[i] = b / n; oA[i] = a / n;
    }
    // back to full size (bilinear), out of linear light, the lift on highlights kept as brightness
    for (let y = 0; y < H; y++) { const sy = Math.max(0, Math.min(h - 1.001, (y + .5) * h / H - .5)), iy = sy | 0, fy = sy - iy;
      for (let x = 0; x < W; x++) { const sx = Math.max(0, Math.min(w - 1.001, (x + .5) * w / W - .5)), ix = sx | 0, fx = sx - ix, i0 = iy * w + ix, i1 = i0 + 1, i2 = i0 + w, i3 = i2 + 1;
        const w0 = (1 - fx) * (1 - fy), w1b = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy, j = (y * W + x) * 4;
        const a = oA[i0] * w0 + oA[i1] * w1b + oA[i2] * w2 + oA[i3] * w3;
        if (a < 1e-4) { D[j + 3] = 0; continue; }
        D[j] = toS((oR[i0] * w0 + oR[i1] * w1b + oR[i2] * w2 + oR[i3] * w3) / a); D[j + 1] = toS((oG[i0] * w0 + oG[i1] * w1b + oG[i2] * w2 + oG[i3] * w3) / a);
        D[j + 2] = toS((oB[i0] * w0 + oB[i1] * w1b + oB[i2] * w2 + oB[i3] * w3) / a); D[j + 3] = Math.round(a * 255); } }
    A.c.putImageData(img, rg.x, rg.y);
  }
  Object.assign(LIVE.ops, {
    lens_blur: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('lbRad')) throw new Error(`${L.name} cannot take a lens blur`);
      if (a.iris != null && !['round', 'hex'].includes(a.iris)) throw new Error('iris is round or hex');
      const set = { lbRad: a.radius, lbHigh: a.highlights, lbTurn: a.turn }, lim = { lbRad: [0, 400], lbHigh: [0, 100], lbTurn: [-360, 360] };
      for (const [k, v] of Object.entries(set)) if (v != null && !(+v >= lim[k][0] && +v <= lim[k][1])) throw new Error(`${LABEL[k]} is ${lim[k][0]} to ${lim[k][1]}`);
      for (const [k, v] of Object.entries(set)) if (v != null) setProp(L, k, +v); if (a.iris != null) setProp(L, 'lbIris', a.iris);
      refresh(); return { ok: true, message: on(L.p) ? `${L.name}: lens blur ${L.p.lbRad} px, ${L.p.lbIris === 'hex' ? 'six blades' : 'round'}, highlights ${L.p.lbHigh}%` : `${L.name}: no lens blur` };
    },
  });
  return { apply, on, wants, iris };
})();
