// Content-aware scale: a picture made wider, narrower, taller or shorter without squashing what is in it, as photo
// editors do. Instead of stretching every pixel alike, the least noticed lines of pixels (seams: a crooked path from
// edge to edge through the plainest parts, the sky, a wall, the ground) are taken out one by one to make it smaller,
// or doubled to make it bigger, so people, faces and buildings keep their shape. A layer can be named to protect
// (a box or an oval drawn over what must not change, which can be hidden), so seams go round it. The result comes in
// as a new picture layer of the new size and the original is hidden. Agents use content_aware_scale.
const Carve = (() => {
  const WORK = 900;
  const tick = () => new Promise(r => setTimeout(r));
  const ctx = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
  // ----- an image as rows of RGBA, with a grey copy and a protection weight per pixel -----
  function transpose(img) { const { w, h, d, p } = img, o = new Uint8ClampedArray(d.length), q = new Float32Array(p.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * w + x), b = (x * h + y); o.set(d.subarray(a * 4, a * 4 + 4), b * 4); q[b] = p[a]; } return { w: h, h: w, d: o, p: q }; }
  const grey = img => { const g = new Float32Array(img.w * img.h); for (let i = 0; i < g.length; i++) g[i] = .299 * img.d[i * 4] + .587 * img.d[i * 4 + 1] + .114 * img.d[i * 4 + 2]; return g; };
  // the cheapest top-to-bottom seam, by forward energy: what removing a pixel would make its new neighbours differ by
  // (so the seam avoids making new edges), plus the protection
  function seam(img, G) {
    const { w, h, p } = img, M = new Float32Array(w * h), B = new Int8Array(w * h), at = (x, y) => G[y * w + Math.max(0, Math.min(w - 1, x))];
    for (let x = 0; x < w; x++) M[x] = Math.abs(at(x + 1, 0) - at(x - 1, 0)) + p[x];
    for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) {
      const cu = Math.abs(at(x + 1, y) - at(x - 1, y)), cl = cu + Math.abs(at(x, y - 1) - at(x - 1, y)), cr = cu + Math.abs(at(x, y - 1) - at(x + 1, y)), i = y * w + x;
      let best = M[i - w] + cu, b = 0;
      if (x > 0 && M[i - w - 1] + cl < best) { best = M[i - w - 1] + cl; b = -1; }
      if (x < w - 1 && M[i - w + 1] + cr < best) { best = M[i - w + 1] + cr; b = 1; }
      M[i] = best + p[i]; B[i] = b;
    }
    let x = 0; for (let k = 1; k < w; k++) if (M[(h - 1) * w + k] < M[(h - 1) * w + x]) x = k;
    const path = new Int32Array(h); for (let y = h - 1; y >= 0; y--) { path[y] = x; x += B[y * w + x]; }
    return path;
  }
  function removeSeam(img, G, path) {
    const { w, h, d, p } = img, nw = w - 1, nd = new Uint8ClampedArray(nw * h * 4), np = new Float32Array(nw * h), ng = new Float32Array(nw * h);
    for (let y = 0; y < h; y++) { const s = path[y], r0 = y * w, r1 = y * nw;
      nd.set(d.subarray(r0 * 4, (r0 + s) * 4), r1 * 4); nd.set(d.subarray((r0 + s + 1) * 4, (r0 + w) * 4), (r1 + s) * 4);
      np.set(p.subarray(r0, r0 + s), r1); np.set(p.subarray(r0 + s + 1, r0 + w), r1 + s); ng.set(G.subarray(r0, r0 + s), r1); ng.set(G.subarray(r0 + s + 1, r0 + w), r1 + s); }
    return [{ w: nw, h, d: nd, p: np }, ng];
  }
  // narrower by n seams
  async function shrink(img, n, say, what) {
    let G = grey(img);
    for (let k = 0; k < n; k++) { const path = seam(img, G); [img, G] = removeSeam(img, G, path); if (k % 25 === 0) { say(`${what}: ${k} of ${n}…`); await tick(); } }
    return img;
  }
  // wider by n: the n seams that shrinking would take, found on a copy and their places in the original kept, then
  // each doubled (the new pixel the mean of it and its neighbour); more than half the width is done in rounds
  async function grow(img, n, say, what) {
    while (n > 0) {
      const m = Math.min(n, Math.floor(img.w * .45)), idx = []; let cp = { ...img, d: img.d.slice(), p: img.p.slice() }, G = grey(cp);
      // where each column of the copy came from in the original
      const map = Array.from({ length: img.h }, () => Int32Array.from({ length: img.w }, (_, x) => x));
      for (let k = 0; k < m; k++) { const path = seam(cp, G), row = new Int32Array(img.h);
        for (let y = 0; y < img.h; y++) { row[y] = map[y][path[y]]; map[y].copyWithin(path[y], path[y] + 1); }
        idx.push(row); [cp, G] = removeSeam(cp, G, path); if (k % 25 === 0) { say(`${what}: ${k} of ${n}…`); await tick(); } }
      // each row's doubled columns
      const W = img.w + m, d = new Uint8ClampedArray(W * img.h * 4), p = new Float32Array(W * img.h);
      for (let y = 0; y < img.h; y++) {
        const dup = new Uint8Array(img.w); for (const row of idx) dup[row[y]]++;
        let o = 0; for (let x = 0; x < img.w; x++) { const i = (y * img.w + x) * 4;
          for (let c = 0; c <= dup[x]; c++) { const j = (y * W + o) * 4; if (c === 0) d.set(img.d.subarray(i, i + 4), j); else { const nx = Math.min(img.w - 1, x + 1), i2 = (y * img.w + nx) * 4; for (let k = 0; k < 4; k++) d[j + k] = (img.d[i + k] + img.d[i2 + k]) / 2; }
            p[y * W + o] = img.p[y * img.w + x]; o++; } }
      }
      img = { w: W, h: img.h, d, p }; n -= m;
    }
    return img;
  }

  async function scale(L, { width, height, protect } = {}, say = status) {
    if (!L || L.type !== 'image') throw new Error('pick a picture layer to scale');
    const pic = imageFor(L.p.asset); if (!pic?.naturalWidth) throw new Error('that picture is not loaded yet');
    const iw = pic.naturalWidth, ih = pic.naturalHeight, k = Math.min(1, WORK / Math.max(iw, ih)), w0 = Math.max(8, Math.round(iw * k)), h0 = Math.max(8, Math.round(ih * k));
    const tw = Math.round(+width || iw), th = Math.round(+height || ih);
    if (!(tw >= 8 && th >= 8)) throw new Error('give the new width and height in pixels (8 or more)');
    if (tw > iw * 3 || th > ih * 3 || tw < iw * .2 || th < ih * .2) throw new Error('keep the new size between a fifth and three times the picture\'s own');
    const [, g] = ctx(w0, h0); g.drawImage(pic, 0, 0, w0, h0); let img = { w: w0, h: h0, d: g.getImageData(0, 0, w0, h0).data, p: new Float32Array(w0 * h0) };
    // what to protect: a layer's box or oval (or its mask, as drawn) on the picture, heavy so no seam crosses it
    if (protect) {
      const P = S.layers.find(l => l.id === +protect || l.name === protect); if (!P) throw new Error(`No layer ${JSON.stringify(protect)} to protect`); if (P === L) throw new Error('protect another layer, drawn over what must keep its shape');
      const [, pg] = ctx(w0, h0), o = state(L, time), sx = w0 / o.w, sy = h0 / o.h; pg.setTransform(sx, 0, 0, sy, w0 / 2 - o.x * sx, h0 / 2 - o.y * sy);
      const q = state(P, time); pg.translate(q.x, q.y); pg.rotate((q.rotation || 0) * Math.PI / 180); pg.fillStyle = '#fff'; pg.beginPath();
      if (P.type === 'ellipse') pg.ellipse(0, 0, Math.abs(q.w) / 2, Math.abs(q.h) / 2, 0, 0, Math.PI * 2); else pg.rect(-Math.abs(q.w) / 2, -Math.abs(q.h) / 2, Math.abs(q.w), Math.abs(q.h)); pg.fill();
      const pd = pg.getImageData(0, 0, w0, h0).data; for (let i = 0; i < w0 * h0; i++) if (pd[i * 4 + 3] > 127) img.p[i] = 1e6;
    }
    // the work size's share of the change, across then down
    const dw = Math.round(tw * k) - w0, dh = Math.round(th * k) - h0;
    if (dw < 0) img = await shrink(img, -dw, say, 'Taking out columns'); else if (dw > 0) img = await grow(img, dw, say, 'Adding columns');
    if (dh) { img = transpose(img); img = dh < 0 ? await shrink(img, -dh, say, 'Taking out rows') : await grow(img, dh, say, 'Adding rows'); img = transpose(img); }
    const [c, cg] = ctx(img.w, img.h); cg.putImageData(new ImageData(img.d, img.w, img.h), 0, 0);
    // back to full size: the result made at the work size, scaled up to the size asked for
    const [o, og] = ctx(tw, th); og.imageSmoothingQuality = 'high'; og.drawImage(c, 0, 0, tw, th);
    return { blob: await new Promise(r => o.toBlob(r, 'image/png')), w: tw, h: th };
  }
  async function run(L = cur(), opts = {}) {
    try {
      const r = await scale(L, opts), [id] = await addAssets([new File([r.blob], `${L.name} (content-aware).png`, { type: 'image/png' })]);
      if (!id) throw new Error('the result could not be read');
      const pic = imageFor(L.p.asset), o = state(L, time), kx = L.p.w / (pic.naturalWidth || r.w), ky = L.p.h / (pic.naturalHeight || r.h);
      const N = makeLayer('image', { asset: id, x: o.x, y: o.y, w: Math.round(r.w * kx), h: Math.round(r.h * ky), rotation: o.rotation || 0, radius: 0, strokeWidth: 0 }, `${L.name} (content-aware)`);
      N.in = lin(L); N.out = lout(L); S.layers = S.layers.filter(X => X !== N); S.layers.splice(S.layers.indexOf(L) + 1, 0, N); L.hidden = true;
      setSelection([N.id]); refresh(true); status(`Scaled to ${r.w}×${r.h} without squashing; the original is hidden`);
      return { layer: N.id, w: r.w, h: r.h };
    } catch (e) { status(e.message); throw e; }
  }
  const items = L => { if (L?.type !== 'image') return []; const pic = imageFor(L.p.asset), iw = pic?.naturalWidth || 0, ih = pic?.naturalHeight || 0; if (!iw) return [];
    const to = (w, h) => () => run(L, { width: Math.round(w), height: Math.round(h) }).catch(() => {});
    return [{ label: 'Scale without squashing', sub: [
      { label: 'To the frame\'s shape', act: S.w / S.h > iw / ih ? to(ih * S.w / S.h, ih) : to(iw, iw * S.h / S.w) },
      { label: 'Wider by a quarter', act: to(iw * 1.25, ih) }, { label: 'Narrower by a quarter', act: to(iw * .75, ih) },
      { label: 'Taller by a quarter', act: to(iw, ih * 1.25) }, { label: 'Square', act: iw > ih ? to(ih, ih) : to(iw, iw) },
      { label: 'Another size…', act: async () => { const v = await UI.prompt('New size in pixels, width x height', `${iw} x ${ih}`, 'Scale'); const m = String(v || '').match(/(\d+)\s*[x×,]\s*(\d+)/); if (m) to(+m[1], +m[2])(); } },
    ] }]; };
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Colour', 'Scale the selected picture to the frame\'s shape without squashing', '', () => { const L = cur(); if (L?.type !== 'image') return status('Select a picture layer first'); items(L)[0].sub[0].act(); });
  Object.assign(LIVE.ops, {
    content_aware_scale: async a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      const r = await run(L, { width: a.width, height: a.height, protect: a.protect }); return { ok: true, message: `${L.name} scaled to ${r.w}×${r.h} as a new layer`, ...r };
    },
  });
  return { scale, run, items };
})();
