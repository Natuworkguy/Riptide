// Merge exposures (HDR): two or more photos of the same scene taken darker and brighter (a camera's bracketing) made
// into one that keeps the detail in the bright sky and in the dark shadows alike. Each pixel is taken most from the
// photos where it is well exposed (near the middle), has colour and has detail, blended through a pyramid of sizes
// so no seams show (exposure fusion, as photo apps do it). Photos taken by hand that moved a little are lined up
// first. Select the picture layers and run Merge exposures; the merged photo comes in as a new picture layer above
// them, at up to 3000 pixels on its long edge, and they are hidden (show them again to compare).
// Focus stack: the same for photos focused at different depths (close-ups where only a slice is ever sharp): each part
// is taken from the photo where it is sharpest, so the whole subject comes out in focus.
const HDR = (() => {
  const LONG = 3000;
  // ----- planes: Float32Array images with their width and height -----
  const plane = (w, h) => ({ w, h, d: new Float32Array(w * h) });
  function down(p) {                       // blurred with 1 4 6 4 1, then every other pixel
    const { w, h, d } = p, W = Math.max(1, (w + 1) >> 1), H = Math.max(1, (h + 1) >> 1), t = new Float32Array(W * h), o = plane(W, H), k = [1, 4, 6, 4, 1];
    for (let y = 0; y < h; y++) for (let X = 0; X < W; X++) { let s = 0; for (let i = -2; i <= 2; i++) { const x = Math.min(w - 1, Math.max(0, 2 * X + i)); s += d[y * w + x] * k[i + 2]; } t[y * W + X] = s / 16; }
    for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { let s = 0; for (let i = -2; i <= 2; i++) { const y = Math.min(h - 1, Math.max(0, 2 * Y + i)); s += t[y * W + X] * k[i + 2]; } o.d[Y * W + X] = s / 16; }
    return o;
  }
  function up(p, w, h) {                   // back to w x h, filling between the samples
    const o = plane(w, h), { w: W, h: H, d } = p;
    for (let y = 0; y < h; y++) { const fy = Math.min(H - 1, y / 2), y0 = Math.floor(fy), y1 = Math.min(H - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) { const fx = Math.min(W - 1, x / 2), x0 = Math.floor(fx), x1 = Math.min(W - 1, x0 + 1), tx = fx - x0;
        o.d[y * w + x] = (d[y0 * W + x0] * (1 - tx) + d[y0 * W + x1] * tx) * (1 - ty) + (d[y1 * W + x0] * (1 - tx) + d[y1 * W + x1] * tx) * ty; } }
    return o;
  }
  const levelsFor = (w, h) => Math.max(1, Math.floor(Math.log2(Math.min(w, h))) - 3);
  function gauss(p, n) { const g = [p]; for (let i = 1; i < n; i++) g.push(down(g[i - 1])); return g; }
  function lap(p, n) { const g = gauss(p, n), l = []; for (let i = 0; i < n - 1; i++) { const u = up(g[i + 1], g[i].w, g[i].h), o = plane(g[i].w, g[i].h); for (let j = 0; j < o.d.length; j++) o.d[j] = g[i].d[j] - u.d[j]; l.push(o); } l.push(g[n - 1]); return l; }
  function collapse(l) { let p = l[l.length - 1]; for (let i = l.length - 2; i >= 0; i--) { const u = up(p, l[i].w, l[i].h); for (let j = 0; j < u.d.length; j++) u.d[j] += l[i].d[j]; p = u; } return p; }
  const tick = () => new Promise(r => setTimeout(r));

  // ----- lining the photos up: the shift that best matches their edges (edges look alike however bright) -----
  // what the photos are lined up by: log brightness less its local average (a band of detail, over 17 pixels). Changing
  // the exposure only adds to log brightness, which the local average takes away, and a soft copy of a texture still
  // peaks at no move (a blur spreads light evenly round each point; slopes and edges would peak off to the side)
  function edges(img, w, h) {
    const g = new Float32Array(w * h), m = new Float32Array(w * h), t = new Float32Array(w * h), R = 8, e = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = Math.log(1 + .299 * img[i * 4] + .587 * img[i * 4 + 1] + .114 * img[i * 4 + 2]);
    // softened first (3x3, three times), so the detail compared is the kind that survives in a soft photo too
    for (let pass = 0; pass < 3; pass++) { const q = g.slice();
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; g[i] = (q[i - w - 1] + q[i - w] + q[i - w + 1] + q[i - 1] + q[i] + q[i + 1] + q[i + w - 1] + q[i + w] + q[i + w + 1]) / 9; } }
    for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = -R; x < w; x++) { if (x + R < w) { s += g[y * w + x + R]; n++; } if (x - R - 1 >= 0) { s -= g[y * w + x - R - 1]; n--; } if (x >= 0) t[y * w + x] = s / n; } }
    for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -R; y < h; y++) { if (y + R < h) { s += t[(y + R) * w + x]; n++; } if (y - R - 1 >= 0) { s -= t[(y - R - 1) * w + x]; n--; } if (y >= 0) m[y * w + x] = s / n; } }
    for (let i = 0; i < w * h; i++) e[i] = g[i] - m[i];
    return [e];
  }
  // how alike two detail maps are with one moved by dx, dy: normalized over the part they share, so a big move that
  // leaves only a sliver to compare can't win by chance
  function score(ref, mov, w, h, dx, dy) {
    let s = 0, a = 0, b = 0; const x0 = Math.max(1, dx + 1), x1 = Math.min(w - 1, w - 1 + dx), y0 = Math.max(1, dy + 1), y1 = Math.min(h - 1, h - 1 + dy);
    if ((x1 - x0) * (y1 - y0) < w * h * .5) return -Infinity;
    for (let c = 0; c < ref.length; c++) { const R = ref[c], M = mov[c];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const p = R[y * w + x], q = M[(y - dy) * w + (x - dx)]; s += p * q; a += p * p; b += q * q; } }
    return s / Math.sqrt(a * b + 1e-12);
  }
  function shiftOf(ref, mov, w, h, cx, cy, r) {
    let best = [cx, cy], bs = -Infinity;
    for (let dy = cy - r; dy <= cy + r; dy++) for (let dx = cx - r; dx <= cx + r; dx++) { const v = score(ref, mov, w, h, dx, dy); if (v > bs) { bs = v; best = [dx, dy]; } }
    return [best, bs];
  }
  // coarse to fine: a quarter size within 6% of the frame (fine texture still shows there), then half and full size
  // within two pixels
  function align(imgs, W, H) {
    const out = [[0, 0]], ref = imgs[Math.floor(imgs.length / 2)], scores = []; api.lastScores = scores;
    const small = (img, k) => { const w = Math.max(8, Math.round(W / k)), h = Math.max(8, Math.round(H / k)), c = document.createElement('canvas'); c.width = w; c.height = h;
      const s = document.createElement('canvas'); s.width = W; s.height = H; s.getContext('2d').putImageData(new ImageData(img, W, H), 0, 0); c.getContext('2d').drawImage(s, 0, 0, w, h);
      return { d: c.getContext('2d').getImageData(0, 0, w, h).data, w, h }; };
    const ks = [4, 2, 1].filter(k => W / k >= 64), R = {}; for (const k of ks) R[k] = small(ref, k);
    out.length = 0;
    for (const img of imgs) {
      if (img === ref) { out.push([0, 0]); continue; }
      let s = [0, 0], fine = null, coarse = 0;
      ks.forEach((k, i) => { const a = R[k], b = small(img, k), ea = edges(a.d, a.w, a.h), eb = edges(b.d, b.w, b.h);
        const prev = i ? [s[0] * ks[i - 1] / k, s[1] * ks[i - 1] / k] : [0, 0], r = i ? 2 : Math.max(2, Math.round(Math.min(a.w, a.h) * .06));
        let v; [s, v] = shiftOf(ea, eb, a.w, a.h, Math.round(prev[0]), Math.round(prev[1]), r); if (!i) coarse = v;
        if (i === ks.length - 1) fine = { ea, eb, w: a.w, h: a.h, here: v }; });
      // a photo that didn't move stays put: at the finest size the best match near no move at all has to lose clearly
      // and with too little shared detail to go by, even at the smallest size, nothing is moved (at full size a sharp
      // photo and a soft one share little fine detail, so that is judged at the smallest size, where they look alike)
      if (coarse < .15) s = [0, 0];
      else if (fine) { const [z, zs] = shiftOf(fine.ea, fine.eb, fine.w, fine.h, 0, 0, 2); if (zs >= fine.here * .97) s = z; }
      scores.push(+coarse.toFixed(3));
      const k = ks.at(-1) || 1; out.push([Math.round(s[0] * k), Math.round(s[1] * k)]);
    }
    return out;
  }

  // ----- the merge -----
  // how sharp each pixel is: the size of its Laplacian, averaged over a small window, so a sharp patch wins as a whole
  function sharpness(gr, W, H) {
    const lap = new Float32Array(W * H), out = new Float32Array(W * H), R = Math.max(2, Math.round(Math.min(W, H) / 300));
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; lap[i] = Math.abs(gr[i - 1] + gr[i + 1] + gr[i - W] + gr[i + W] - 4 * gr[i]); }
    // a box average, rows then columns, with running sums
    const tmp = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { let s = 0; for (let x = -R; x < W; x++) { if (x + R < W) s += lap[y * W + x + R]; if (x - R - 1 >= 0) s -= lap[y * W + x - R - 1]; if (x >= 0) tmp[y * W + x] = s; } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = -R; y < H; y++) { if (y + R < H) s += tmp[(y + R) * W + x]; if (y - R - 1 >= 0) s -= tmp[(y - R - 1) * W + x]; if (y >= 0) out[y * W + x] = s; } }
    return out;
  }
  async function merge(Ls, say = status, mode = 'exposure') {
    const pics = Ls.map(L => imageFor(L.p.asset)).filter(Boolean);
    if (pics.length < 2) throw new Error(mode === 'focus' ? 'Select two or more picture layers: the same subject, focused at different depths' : 'Select two or more picture layers: the same scene, darker and brighter');
    const iw = pics[0].naturalWidth || pics[0].width, ih = pics[0].naturalHeight || pics[0].height, k = Math.min(1, LONG / Math.max(iw, ih)), W = Math.round(iw * k), H = Math.round(ih * k);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true });
    const imgs = pics.map(p => { g.clearRect(0, 0, W, H); g.drawImage(p, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; });
    say('Lining the photos up…'); await tick();
    const sh = align(imgs, W, H);
    // each photo moved onto the middle one (edges it does not cover are filled from its own nearest pixel)
    const moved = imgs.map((img, n) => { const [dx, dy] = sh[n]; if (!dx && !dy) return img; const o = new Uint8ClampedArray(img.length);
      for (let y = 0; y < H; y++) { const sy = Math.min(H - 1, Math.max(0, y - dy)); for (let x = 0; x < W; x++) { const sx = Math.min(W - 1, Math.max(0, x - dx)), i = (y * W + x) * 4, j = (sy * W + sx) * 4; o[i] = img[j]; o[i + 1] = img[j + 1]; o[i + 2] = img[j + 2]; o[i + 3] = 255; } }
      return o; });
    say('Weighing each photo…'); await tick();
    // weights: detail (how much it differs from its neighbours), colour (spread of red, green and blue) and how near
    // the middle each channel is, multiplied, then each pixel's weights made to add up to 1
    const N = W * H, ws = moved.map(img => {
      const w = plane(W, H), gr = new Float32Array(N);
      for (let i = 0; i < N; i++) gr[i] = (.299 * img[i * 4] + .587 * img[i * 4 + 1] + .114 * img[i * 4 + 2]) / 255;
      // focus: the sharpest photo wins outright (sharpness to the fourth power), nothing else counts
      if (mode === 'focus') { const sh = sharpness(gr, W, H); for (let i = 0; i < N; i++) w.d[i] = Math.pow(sh[i] + 1e-6, 4) + 1e-30; return w; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, l = x > 0 ? gr[i - 1] : gr[i], r = x < W - 1 ? gr[i + 1] : gr[i], u = y > 0 ? gr[i - W] : gr[i], dn = y < H - 1 ? gr[i + W] : gr[i];
        const C = Math.abs(l + r + u + dn - 4 * gr[i]), R = img[i * 4] / 255, G = img[i * 4 + 1] / 255, B = img[i * 4 + 2] / 255, m = (R + G + B) / 3;
        const Sa = Math.sqrt(((R - m) ** 2 + (G - m) ** 2 + (B - m) ** 2) / 3), E = Math.exp(-((R - .5) ** 2 + (G - .5) ** 2 + (B - .5) ** 2) / (2 * .04));
        w.d[i] = (C + .002) * (Sa + .02) * E + 1e-12;
      }
      return w; });
    for (let i = 0; i < N; i++) { let s = 0; for (const w of ws) s += w.d[i]; for (const w of ws) w.d[i] /= s; }
    const n = levelsFor(W, H), wp = []; for (const w of ws) { wp.push(gauss(w, n)); await tick(); }
    const out = new Uint8ClampedArray(N * 4);
    for (let c = 0; c < 3; c++) {
      say(`Blending ${['red', 'green', 'blue'][c]}…`); await tick();
      let acc = null;
      for (const [k, img] of moved.entries()) {
        const p = plane(W, H); for (let i = 0; i < N; i++) p.d[i] = img[i * 4 + c] / 255;
        const l = lap(p, n);
        if (!acc) acc = l.map(x => plane(x.w, x.h));
        for (let lv = 0; lv < n; lv++) { const a = acc[lv].d, b = l[lv].d, w = wp[k][lv].d; for (let j = 0; j < a.length; j++) a[j] += b[j] * w[j]; }
        await tick();
      }
      const r = collapse(acc).d; for (let i = 0; i < N; i++) out[i * 4 + c] = Math.round(Math.max(0, Math.min(1, r[i])) * 255);
    }
    for (let i = 0; i < N; i++) out[i * 4 + 3] = 255;
    g.putImageData(new ImageData(out, W, H), 0, 0);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    return { blob, w: W, h: H, shifts: sh };
  }
  async function run(Ls = selLayers().filter(L => L.type === 'image'), mode = 'exposure') {
    const title = mode === 'focus' ? 'Focus stack' : 'HDR merge';
    if (Ls.length < 2) return status(mode === 'focus' ? 'Select two or more picture layers of the same subject, focused at different depths' : 'Select two or more picture layers of the same scene, darker and brighter');
    try {
      const r = await merge(Ls, status, mode), name = `${title}.png`;
      const [id] = await addAssets([new File([r.blob], name, { type: 'image/png' })]); if (!id) throw new Error('the merged photo could not be read');
      const top = Ls.reduce((a, b) => S.layers.indexOf(a) > S.layers.indexOf(b) ? a : b), o = state(top, time);
      const L = makeLayer('image', { asset: id, x: o.x, y: o.y, w: top.p.w, h: top.p.h, radius: 0, strokeWidth: 0 }, title); L.in = lin(top); L.out = lout(top);
      for (const X of Ls) X.hidden = true;
      setSelection([L.id]); refresh(true);
      const moved = r.shifts.filter(([x, y]) => x || y).length;
      status(`${mode === 'focus' ? `Stacked ${Ls.length} photos into Focus stack` : `Merged ${Ls.length} exposures into HDR merge`} (${r.w}×${r.h})${moved ? `, ${moved} lined up` : ''}; the photos are hidden`);
      return { layer: L.id, shifts: r.shifts, w: r.w, h: r.h };
    } catch (e) { status(e.message); throw e; }
  }
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Colour', 'Merge exposures (HDR) of the selected photos', '', () => run().catch(() => {}));
  addCmd('Colour', 'Focus stack the selected photos', '', () => run(undefined, 'focus').catch(() => {}));
  Object.assign(LIVE.ops, {
    merge_exposures: async a => {
      const Ls = (a.layers || []).map(x => S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x) || (() => { throw new Error(`No layer ${JSON.stringify(x)}`); })());
      if (Ls.some(L => L.type !== 'image')) throw new Error('merge_exposures takes picture layers');
      if (Ls.length < 2) throw new Error('give two or more picture layers of the same scene, darker and brighter');
      const r = await run(Ls); return { ok: true, message: `merged ${Ls.length} exposures into the layer HDR merge`, ...r };
    },
    focus_stack: async a => {
      const Ls = (a.layers || []).map(x => S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x) || (() => { throw new Error(`No layer ${JSON.stringify(x)}`); })());
      if (Ls.some(L => L.type !== 'image')) throw new Error('focus_stack takes picture layers');
      if (Ls.length < 2) throw new Error('give two or more picture layers of the same subject, focused at different depths');
      const r = await run(Ls, 'focus'); return { ok: true, message: `stacked ${Ls.length} photos into the layer Focus stack`, ...r };
    },
  });
  const api = { merge, run, align, lastScores: [], pyramid: { levelsFor, gauss, lap, collapse } };
  return api;
})();
