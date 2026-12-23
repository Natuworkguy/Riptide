// ---------- Layer styles: shadow, glow, outline, inner shadow, inner glow, colour overlay and bevel ----------
// Each style works from the layer's finished shape (text, a picture's own pixels, a shape, a whole group), so it
// follows the letters or the cut-out as they change. Each one is off at 0 and on with its amount; the rest of its
// settings show once it's on. Angles are where the light comes from, counted like a clock face turned on its side:
// 0° from the right, 90° from straight above, 120° from the upper left, so shadows fall the other way.
const Styles = (() => {
  // the amount that turns each style on, and the settings that belong to it
  const PARTS = {
    dsOpacity: ['dsColor', 'dsAngle', 'dsDist', 'dsSize'],
    ogOpacity: ['ogColor', 'ogSize'],
    olWidth: ['olColor'],
    isOpacity: ['isColor', 'isAngle', 'isDist', 'isSize'],
    igOpacity: ['igColor', 'igSize'],
    coOpacity: ['coColor'],
    bvDepth: ['bvSize', 'bvAngle'],
  };
  const ON = Object.keys(PARTS), KEYS = ON.flatMap(k => [k, ...PARTS[k]]), SUB = {};
  for (const k of ON) for (const s of PARTS[k]) SUB[s] = k;
  const COLORS = ['dsColor', 'ogColor', 'olColor', 'isColor', 'igColor', 'coColor'];
  const DEFAULTS = { dsOpacity: 0, dsColor: '#000000', dsAngle: 120, dsDist: 8, dsSize: 12, ogOpacity: 0, ogColor: '#ffe680', ogSize: 18,
    olWidth: 0, olColor: '#111111', isOpacity: 0, isColor: '#000000', isAngle: 120, isDist: 5, isSize: 8, igOpacity: 0, igColor: '#ffffff', igSize: 12,
    coOpacity: 0, coColor: '#e8483c', bvDepth: 0, bvSize: 10, bvAngle: 120 };
  const LABEL = { dsOpacity: 'Shadow %', dsColor: 'Colour', dsAngle: 'Light from °', dsDist: 'Distance', dsSize: 'Softness',
    ogOpacity: 'Outer glow %', ogColor: 'Glow colour', ogSize: 'Glow size', olWidth: 'Outline px', olColor: 'Outline colour',
    isOpacity: 'Inner shadow', isColor: 'Colour', isAngle: 'Light from °', isDist: 'Distance', isSize: 'Softness',
    igOpacity: 'Inner glow %', igColor: 'Glow colour', igSize: 'Glow size', coOpacity: 'Overlay %', coColor: 'Colour',
    bvDepth: 'Bevel %', bvSize: 'Bevel size', bvAngle: 'Light from °' };
  const on = L => ON.some(k => +L.p[k] > 0 || L.keys?.[k]?.length);
  const live = o => ON.some(k => +o[k] > 0);
  // how far past the layer's own pixels the shadow, glow and outline can reach, in canvas units
  function pad(o) {
    let p = 0;
    if (o.dsOpacity > 0) p = Math.max(p, Math.abs(+o.dsDist || 0) + Math.max(0, +o.dsSize || 0) * 1.6);
    if (o.ogOpacity > 0) p = Math.max(p, Math.max(0, +o.ogSize || 0) * 1.6);
    if (o.olWidth > 0) p = Math.max(p, +o.olWidth + 2);
    return p;
  }
  // scratch canvases the size of the region, a set for each level of drawing
  const POOL = [];
  function tmp(i, w, h) {
    let s = POOL[i]; if (!s) { const cv = document.createElement('canvas'); s = POOL[i] = { cv, c: cv.getContext('2d', i % 5 >= 3 ? { willReadFrequently: true } : undefined) }; }
    if (s.cv.width !== w || s.cv.height !== h) { s.cv.width = w; s.cv.height = h; }
    const c = s.c; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.filter = 'none'; c.shadowColor = 'transparent'; c.clearRect(0, 0, w, h);
    return s;
  }
  const off = (a, d) => { const r = (+a || 0) * Math.PI / 180; return [-Math.cos(r) * d, Math.sin(r) * d]; };
  // a colour, or the colour a linked swatch stands for
  const col = v => typeof resolveColor === 'function' ? resolveColor(v) : v;
  const pct = v => Math.max(0, Math.min(1, (+v || 0) / 100));
  // the shape in one colour
  function tint(S, shape, color) { S.c.drawImage(shape.cv, 0, 0); S.c.globalCompositeOperation = 'source-in'; S.c.fillStyle = color; S.c.fillRect(0, 0, S.cv.width, S.cv.height); S.c.globalCompositeOperation = 'source-over'; }
  // A is the sheet the finished layer is on; rg the part of it the layer can reach; k canvas pixels per unit
  function apply(A, o, k, rg, depth = 0) {
    if (!live(o)) return;
    const { x: X, y: Y, w, h } = rg, a = A.c, base = depth * 5;
    const shape = tmp(base, w, h); shape.c.drawImage(A.cv, X, Y, w, h, 0, 0, w, h);
    a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.filter = 'none'; a.shadowColor = 'transparent';
    // on the layer itself: a colour laid over it, a glow in from its edges, a shadow cast inside it, then the bevel
    if (o.coOpacity > 0) { a.globalCompositeOperation = 'source-atop'; a.globalAlpha = pct(o.coOpacity); a.fillStyle = col(o.coColor); a.fillRect(X, Y, w, h); }
    if (o.igOpacity > 0) {
      const T = tmp(base + 1, w, h), G = tmp(base + 2, w, h);
      T.c.fillStyle = col(o.igColor); T.c.fillRect(0, 0, w, h); T.c.globalCompositeOperation = 'destination-out'; T.c.drawImage(shape.cv, 0, 0);
      G.c.filter = `blur(${Math.max(.1, +o.igSize * k / 2)}px)`; G.c.drawImage(T.cv, 0, 0); G.c.drawImage(T.cv, 0, 0); G.c.filter = 'none';
      G.c.globalCompositeOperation = 'destination-in'; G.c.drawImage(shape.cv, 0, 0);
      a.globalCompositeOperation = 'source-atop'; a.globalAlpha = pct(o.igOpacity); a.drawImage(G.cv, X, Y);
    }
    if (o.isOpacity > 0) {
      const T = tmp(base + 1, w, h), G = tmp(base + 2, w, h), [dx, dy] = off(o.isAngle, (+o.isDist || 0) * k);
      T.c.fillStyle = col(o.isColor); T.c.fillRect(0, 0, w, h); T.c.globalCompositeOperation = 'destination-out'; T.c.drawImage(shape.cv, dx, dy);
      G.c.filter = `blur(${Math.max(.1, +o.isSize * k / 2)}px)`; G.c.drawImage(T.cv, 0, 0); G.c.filter = 'none';
      G.c.globalCompositeOperation = 'destination-in'; G.c.drawImage(shape.cv, 0, 0);
      a.globalCompositeOperation = 'source-atop'; a.globalAlpha = pct(o.isOpacity); a.drawImage(G.cv, X, Y);
    }
    a.globalAlpha = 1; a.globalCompositeOperation = 'source-over';
    if (o.bvDepth > 0) bevel(A, shape, o, k, rg, base);
    // behind it: the shadow it casts, a glow round it and an outline, the outline nearest
    if (o.dsOpacity > 0 || o.ogOpacity > 0 || o.olWidth > 0) {
      const E = tmp(base + 1, w, h), T = tmp(base + 2, w, h);
      if (o.dsOpacity > 0) {
        tint(T, shape, col(o.dsColor)); const [dx, dy] = off(o.dsAngle, (+o.dsDist || 0) * k);
        E.c.globalAlpha = pct(o.dsOpacity); E.c.filter = `blur(${Math.max(0, +o.dsSize * k / 2)}px)`; E.c.drawImage(T.cv, dx, dy); E.c.filter = 'none'; E.c.globalAlpha = 1;
      }
      if (o.ogOpacity > 0) {
        T.c.clearRect(0, 0, w, h); tint(T, shape, col(o.ogColor));
        // soft far out and stronger near the edge: one wide blur laid twice, then a tight one
        const G = tmp(base + 4, w, h); G.c.filter = `blur(${Math.max(.1, +o.ogSize * k / 2)}px)`; G.c.drawImage(T.cv, 0, 0); G.c.filter = 'none';
        E.c.globalAlpha = pct(o.ogOpacity); E.c.drawImage(G.cv, 0, 0); E.c.drawImage(G.cv, 0, 0);
        E.c.filter = `blur(${Math.max(.1, +o.ogSize * k / 5)}px)`; E.c.drawImage(T.cv, 0, 0); E.c.filter = 'none'; E.c.globalAlpha = 1;
      }
      if (o.olWidth > 0) {
        // the shape grown by the outline's width: every pixel within that distance of it, edges smoothed
        const O = tmp(base + 3, w, h); O.c.putImageData(grow(shape, w, h, o.olWidth * k, col(o.olColor)), 0, 0); E.c.drawImage(O.cv, 0, 0);
      }
      a.globalCompositeOperation = 'destination-over'; a.drawImage(E.cv, X, Y); a.globalCompositeOperation = 'source-over';
    }
    a.restore();
  }
  // distance from each pixel to the nearest solid one, two passes of the exact squared distance along rows and columns
  const BIG = 1e20;
  function pass(f, n, d, v, z) {
    let k = 0; v[0] = 0; z[0] = -BIG; z[1] = BIG;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = BIG;
    }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  }
  function grow(shape, w, h, r, color) {
    const src = shape.c.getImageData(0, 0, w, h).data, D = new Float64Array(w * h), n = Math.max(w, h);
    const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let i = 0; i < w * h; i++) D[i] = src[i * 4 + 3] >= 128 ? 0 : BIG;
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = D[y * w + x]; pass(f, h, d, v, z); for (let y = 0; y < h; y++) D[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { const row = y * w; for (let x = 0; x < w; x++) f[x] = D[row + x]; pass(f, w, d, v, z); for (let x = 0; x < w; x++) D[row + x] = d[x]; }
    const out = new ImageData(w, h), od = out.data, c = parseInt(String(color).slice(1, 7), 16) || 0, R = c >> 16 & 255, G = c >> 8 & 255, B = c & 255;
    for (let i = 0; i < w * h; i++) {
      const cover = Math.max(src[i * 4 + 3] / 255, Math.min(1, Math.max(0, r + .5 - Math.sqrt(D[i]))));
      if (cover > 0) { const j = i * 4; od[j] = R; od[j + 1] = G; od[j + 2] = B; od[j + 3] = cover * 255; }
    }
    return out;
  }
  // a raised edge: the shape's softened outline read as height, lit from Light from
  function bevel(A, shape, o, k, rg, base) {
    const { x: X, y: Y, w, h } = rg, H = tmp(base + 3, w, h), s = Math.max(1, +o.bvSize * k);
    H.c.filter = `blur(${s / 2}px)`; H.c.drawImage(shape.cv, 0, 0); H.c.filter = 'none';
    const hd = H.c.getImageData(0, 0, w, h).data, img = A.c.getImageData(X, Y, w, h), d = img.data;
    const r = (+o.bvAngle || 0) * Math.PI / 180, el = 30 * Math.PI / 180, lx = Math.cos(r) * Math.cos(el), ly = -Math.sin(r) * Math.cos(el), lz = Math.sin(el);
    const steep = pct(o.bvDepth) * 3 * s / 255;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4; if (!d[i + 3]) continue;
      const gx = (hd[i + 7] - hd[i - 1]) / 2 * steep, gy = (hd[i + w * 4 + 3] - hd[i - w * 4 + 3]) / 2 * steep;
      const n = Math.hypot(gx, gy, 1), sh = ((-gx * lx - gy * ly + lz) / n - lz) * 2;
      if (sh > 0) { const m = Math.min(1, sh) * .75; d[i] += (255 - d[i]) * m; d[i + 1] += (255 - d[i + 1]) * m; d[i + 2] += (255 - d[i + 2]) * m; }
      else if (sh < 0) { const m = 1 - Math.min(1, -sh) * .75; d[i] *= m; d[i + 1] *= m; d[i + 2] *= m; }
    }
    A.c.putImageData(img, X, Y);
  }
  return { KEYS, ON, SUB, COLORS, DEFAULTS, LABEL, on, live, pad, apply };
})();
