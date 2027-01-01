// Replace the sky: a photo's sky found and a new one put in its place, as photo editors do. The sky is found from the
// top of the picture down: smooth, sky-coloured parts joined to the top edge, stopped by the edges of hills, roofs
// and trees, then its border worked out pixel by pixel from the colours either side of it, so thin branches and
// leaves against the sky keep their shape. The new sky is one of five made here (Blue day, Golden hour, Dusk,
// Overcast, Night with stars) or any picture in the project. It comes in as layers over the photo: Sky edge colours
// (the photo's own colours along the sky's border with the old sky taken out, so no pale rim shows), New sky and Sky
// mask (the sky's shape, which New sky shows through), so the new sky can be moved, scaled or graded on its own; and the photo is given some of the new sky's light (Lighting %, on its Warmth, Tint and Exposure), so the
// ground and the sky look lit alike. Agents use replace_sky.
const SkyReplace = (() => {
  const WORK = 720, MASKMAX = 2000;
  const SKIES = [['blue', 'Blue day'], ['golden', 'Golden hour'], ['dusk', 'Dusk'], ['overcast', 'Overcast'], ['night', 'Night with stars']];
  const tick = () => new Promise(r => setTimeout(r));
  const ctx = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
  // value noise for clouds, the same every time
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const sm = t => t * t * (3 - 2 * t);
  const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi); return (hash(xi, yi) * (1 - fx) + hash(xi + 1, yi) * fx) * (1 - fy) + (hash(xi, yi + 1) * (1 - fx) + hash(xi + 1, yi + 1) * fx) * fy; };
  const fbm = (x, y) => { let s = 0, a = 1, n = 0; for (let o = 0; o < 5; o++) { s += a * vn(x * (1 << o), y * (1 << o)); n += a; a *= .5; } return s / n; };
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const PALETTES = { blue: [['#2a62b8', 0], ['#5f97d8', .55], ['#b8d6f2', 1]], golden: [['#33456f', 0], ['#c98a63', .6], ['#ffd28c', 1]], dusk: [['#151a3a', 0], ['#5b3b78', .55], ['#e3825e', 1]],
    overcast: [['#737b86', 0], ['#a7adb5', .6], ['#cfd3d8', 1]], night: [['#03050e', 0], ['#0b1430', .7], ['#1d2a4a', 1]] };
  // a made sky, W x H, light toward the bottom (the horizon)
  function makeSky(kind, W, H) {
    const [c, g] = ctx(W, H), im = g.createImageData(W, H), d = im.data, P = PALETTES[kind].map(([h, t]) => [hex(h), t]);
    const col = t => { for (let i = 1; i < P.length; i++) if (t <= P[i][1]) { const a = P[i - 1], b = P[i], f = (t - a[1]) / (b[1] - a[1] || 1); return a[0].map((v, k) => v + (b[0][k] - v) * f); } return P[P.length - 1][0]; };
    const cl = { blue: [.45, 235], golden: [.38, 250], dusk: [.32, 200], overcast: [.95, 210], night: [0, 0] }[kind], sc = 3.2 / Math.max(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = y / Math.max(1, H - 1), base = col(t), i = (y * W + x) * 4;
      // clouds: stretched sideways, thinning out toward the horizon
      let k = 0; if (cl[0]) { const n = fbm(x * sc * .55, y * sc * 1.6); k = Math.max(0, Math.min(1, (n - (1 - cl[0])) * 3.2)) * (1 - t * .55); }
      const cc = kind === 'overcast' ? base.map(v => v * (.92 + .16 * k)) : base.map((v, j) => v + (cl[1] * (kind === 'golden' ? [1, .86, .72][j] : kind === 'dusk' ? [1, .72, .78][j] : 1) - v) * k * .85);
      d[i] = cc[0]; d[i + 1] = cc[1]; d[i + 2] = cc[2]; d[i + 3] = 255;
    }
    if (kind === 'night') for (let n = 0; n < W * H / 900; n++) { const x = Math.floor(hash(n, 7) * W), y = Math.floor(hash(n, 11) ** 1.3 * H * .85), b = 120 + hash(n, 3) * 135, i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = b; }
    g.putImageData(im, 0, 0); return c;
  }

  // ----- finding the sky -----
  function findSky(img) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = Math.min(1, WORK / Math.max(iw, ih)), W = Math.max(8, Math.round(iw * k)), H = Math.max(8, Math.round(ih * k));
    const [, g] = ctx(W, H); g.drawImage(img, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, N = W * H;
    const L = new Float32Array(N); for (let i = 0; i < N; i++) L[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2];
    // how busy each spot is: its edges, smoothed a little
    const E = new Float32Array(N), Es = new Float32Array(N);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; E[i] = Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + W] - L[i - W]) + .5 * Math.abs(L[i + W + 1] - L[i - W - 1]) + .5 * Math.abs(L[i + W - 1] - L[i - W + 1]); }
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { let s = 0; for (let j = -2; j <= 2; j++) for (let q = -2; q <= 2; q++) s += E[(y + j) * W + x + q]; Es[y * W + x] = s / 25; }
    // the sky's colours, from the calm parts of the top rows
    const top = Math.max(2, Math.round(H * .08)), smp = [];
    for (let y = 2; y < top; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x; if (Es[i] < 14) smp.push(i); }
    if (smp.length < W * top * .25) throw new Error('no sky found at the top of the picture: it needs open sky along its top edge');
    const mean = [0, 1, 2].map(c => smp.reduce((s, i) => s + d[i * 4 + c], 0) / smp.length), sd = [0, 1, 2].map(c => Math.sqrt(smp.reduce((s, i) => s + (d[i * 4 + c] - mean[c]) ** 2, 0) / smp.length) + 6);
    const busy = Math.max(10, smp.reduce((s, i) => s + Es[i], 0) / smp.length * 3.2);
    // grown down from the top: calm neighbours alike in colour, not too far from the sky's own (allowing for the sky
    // getting lighter toward the horizon and for clouds)
    const sky = new Uint8Array(N), q = new Int32Array(N); let h = 0, t = 0;
    const alike = (i, j) => Math.abs(d[i * 4] - d[j * 4]) + Math.abs(d[i * 4 + 1] - d[j * 4 + 1]) + Math.abs(d[i * 4 + 2] - d[j * 4 + 2]) < 26;
    const mL = .299 * mean[0] + .587 * mean[1] + .114 * mean[2], warmTop = mean[0] > mean[2] + 10;
    const skyish = i => { const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2]; const z = Math.abs(r - mean[0]) / sd[0] + Math.abs(gg - mean[1]) / sd[1] + Math.abs(b - mean[2]) / sd[2];
      if (z < 9) return true;
      // a sky lightens and pales toward the horizon: still bluish (or, under a warm sky, warm) and not darker
      if (L[i] > mL * .6 && (warmTop ? r >= b - 10 : b >= r - 5 && b >= gg - 25)) return true;
      // clouds: light and grey
      return L[i] > mL * .75 && Math.max(r, gg, b) - Math.min(r, gg, b) < 60; };
    for (let x = 0; x < W; x++) for (let y = 0; y < 2; y++) { const i = y * W + x; if (Es[i] < busy * 1.5 && skyish(i)) { sky[i] = 1; q[t++] = i; } }
    while (h < t) { const i = q[h++], x = i % W, y = (i / W) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (j < 0 || sky[j]) continue; if (Es[j] > busy || !alike(i, j) || !skyish(j)) continue; sky[j] = 1; q[t++] = j; } }
    // then into busy places too (the gaps between branches and leaves), by colour alone: a pixel next to the sky whose
    // colour is near the sky's round it
    const R = Math.max(6, Math.round(Math.max(W, H) / 45)), ch = [0, 1, 2].map(c => { const a = new Float32Array(N); for (let i = 0; i < N; i++) if (sky[i]) a[i] = d[i * 4 + c]; return boxBlur(a, W, H, R); });
    const wt = (() => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = sky[i]; return boxBlur(a, W, H, R); })();
    h = 0; t = 0; for (let i = 0; i < N; i++) if (sky[i]) q[t++] = i;
    while (h < t) { const i = q[h++], x = i % W, y = (i / W) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (j < 0 || sky[j] || wt[j] < .05) continue; const w = wt[j], dd = Math.abs(d[j * 4] - ch[0][j] / w) + Math.abs(d[j * 4 + 1] - ch[1][j] / w) + Math.abs(d[j * 4 + 2] - ch[2][j] / w);
        if (dd > 34) continue; sky[j] = 1; q[t++] = j; } }
    // pockets of sky closed in by branches: sky-coloured patches whose edge lies, for the most part, just across a
    // thin line from the sky (a blue car or a lake far from the sky is left alone)
    { const R2 = Math.max(10, Math.round(Math.max(W, H) / 12)), c2 = [0, 1, 2].map(c => { const a = new Float32Array(N); for (let i = 0; i < N; i++) if (sky[i]) a[i] = d[i * 4 + c]; return boxBlur(a, W, H, R2); });
      const w2 = (() => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = sky[i]; return boxBlur(a, W, H, R2); })();
      const near = (() => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = sky[i]; return boxBlur(a, W, H, Math.max(6, Math.round(Math.max(W, H) / 50))); })();
      const cand = new Uint8Array(N); for (let i = 0; i < N; i++) { if (sky[i] || w2[i] < .02) continue; const w = w2[i];
        // a cloud: lighter than the sky round it and grey (an edge mixed with a dark branch is darker, so it isn't one)
        const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2], ls = (.299 * c2[0][i] + .587 * c2[1][i] + .114 * c2[2][i]) / w, cloud = (L[i] > ls + 10 || L[i] > mL * 1.05) && Math.max(r, gg, b) - Math.min(r, gg, b) < 50;
        if (cloud || Math.abs(r - c2[0][i] / w) + Math.abs(gg - c2[1][i] / w) + Math.abs(b - c2[2][i] / w) < 34) cand[i] = 1; }
      const seen = new Uint8Array(N), comp = new Int32Array(N);
      for (let s0 = 0; s0 < N; s0++) { if (!cand[s0] || seen[s0]) continue; let hh = 0, tt = 0, edge = 0, close = 0; comp[tt++] = s0; seen[s0] = 1;
        while (hh < tt) { const i = comp[hh++], x = i % W, y = (i / W) | 0; let rim = false;
          for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) { if (j < 0) continue; if (cand[j]) { if (!seen[j]) { seen[j] = 1; comp[tt++] = j; } } else rim = true; }
          if (rim) { edge++; if (near[i] > 0) close++; } }
        if (edge && close / edge > .6) for (let k = 0; k < tt; k++) sky[comp[k]] = 1; } }
    // small holes in the sky (a bird, a wire) filled, flecks of sky in the ground let go
    const filled = fillHoles(sky, W, H, Math.round(N * .0015));
    let count = 0; for (let i = 0; i < N; i++) count += filled[i];
    if (count < N * .04) throw new Error('too little sky found: the picture needs open sky along its top');
    return { m: filled, W, H, d, mean, frac: count / N };
  }
  function fillHoles(m, W, H, maxArea) {
    const out = m.slice(), seen = new Uint8Array(W * H), q = new Int32Array(W * H);
    for (let s = 0; s < W * H; s++) { if (m[s] || seen[s]) continue; let h = 0, t = 0, edge = false; q[t++] = s; seen[s] = 1;
      while (h < t) { const i = q[h++], x = i % W, y = (i / W) | 0; if (x === 0 || x === W - 1 || y === H - 1) edge = true;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && !m[j] && !seen[j]) { seen[j] = 1; q[t++] = j; } }
      if (!edge && t <= maxArea) for (let k = 0; k < t; k++) out[q[k]] = 1; }
    return out;
  }
  // the sky's soft shape at mask size: the found sky blown up, and along its border each pixel's share of sky worked
  // out from how near its colour is to the sky's and to the ground's round it
  function softMask(img, S0, MW, MH, feather) {
    const [, g] = ctx(MW, MH); g.drawImage(img, 0, 0, MW, MH); const d = g.getImageData(0, 0, MW, MH).data, N = MW * MH;
    // the found sky, at this size
    const [sc, sg] = ctx(S0.W, S0.H), si = sg.createImageData(S0.W, S0.H); for (let i = 0; i < S0.W * S0.H; i++) { si.data[i * 4 + 3] = 255; si.data[i * 4] = si.data[i * 4 + 1] = si.data[i * 4 + 2] = S0.m[i] * 255; } sg.putImageData(si, 0, 0);
    const [, bg] = ctx(MW, MH); bg.imageSmoothingEnabled = true; bg.drawImage(sc, 0, 0, MW, MH); const big = bg.getImageData(0, 0, MW, MH).data;
    const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = big[i * 4] / 255;
    // local sky and ground colours: averages over a window, of the pixels that are surely one or the other
    const R = Math.max(4, Math.round(Math.max(MW, MH) / 90)), sum = (pick) => { const s = [new Float32Array(N), new Float32Array(N), new Float32Array(N), new Float32Array(N)];
      for (let i = 0; i < N; i++) { const w = pick(a[i]); if (!w) continue; s[0][i] = d[i * 4]; s[1][i] = d[i * 4 + 1]; s[2][i] = d[i * 4 + 2]; s[3][i] = 1; }
      return s.map(ch => boxBlur(ch, MW, MH, R)); };
    const SK = sum(v => v > .97), GR = sum(v => v < .03);
    const out = new Float32Array(N), fg = new Uint8ClampedArray(N * 4);
    for (let i = 0; i < N; i++) {
      const v = a[i]; if (v >= .995 || v <= .005) { out[i] = v > .5 ? 1 : 0; continue; }
      const ns = SK[3][i], ng = GR[3][i]; if (ns < 1e-3 || ng < 1e-3) { out[i] = v; continue; }
      const s = [SK[0][i] / ns, SK[1][i] / ns, SK[2][i] / ns], gr = [GR[0][i] / ng, GR[1][i] / ng, GR[2][i] / ng], c = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];
      const sg2 = [s[0] - gr[0], s[1] - gr[1], s[2] - gr[2]], den = sg2[0] ** 2 + sg2[1] ** 2 + sg2[2] ** 2;
      if (den < 300) { out[i] = v; continue; }
      const f = ((c[0] - gr[0]) * sg2[0] + (c[1] - gr[1]) * sg2[1] + (c[2] - gr[2]) * sg2[2]) / den;
      out[i] = Math.max(0, Math.min(1, f));
      // lighter and greyer than the sky beside it, and nearer the sky than the ground: a cloud, so sky
      const lum = q => .299 * q[0] + .587 * q[1] + .114 * q[2];
      if (lum(c) > lum(s) + 12 && lum(c) > lum(gr) + 12 && Math.max(...c) - Math.min(...c) < 50) out[i] = 1;
      // the edge pixel's own colour with the old sky's share taken out (so no pale rim of old sky shows against the
      // new one); where it is nearly all sky that is too unsure, so the ground's colour round it is used
      const al = out[i]; if (al > .01 && al < .99) { const k = Math.min(1, Math.max(0, (al - .6) / .3));
        const F = [0, 1, 2].map(ch => (c[ch] - al * s[ch]) / (1 - al) * (1 - k) + gr[ch] * k);
        // a colour lighter than both the pixel and the ground round it means the sky there wasn't the sky beside it
        // (a cloud): the ground's colour is safer
        const lum = q => .299 * q[0] + .587 * q[1] + .114 * q[2], use = lum(F) > Math.max(lum(c), lum(gr)) + 20 ? gr : F;
        for (let ch = 0; ch < 3; ch++) fg[i * 4 + ch] = use[ch]; fg[i * 4 + 3] = 255; }
    }
    // a little softening, as Fade edge
    if (feather > 0) { const b = boxBlur(out, MW, MH, Math.round(feather)); for (let i = 0; i < N; i++) out[i] = b[i]; }
    // the edge colours reach a pixel beyond the edge either side, so softening can't uncover the old rim
    for (let pass = 0; pass < 2; pass++) { const src = fg.slice(); for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const i = y * MW + x; if (src[i * 4 + 3] || out[i] <= .002 || out[i] >= .998) continue;
      for (const j of [x > 0 ? i - 1 : -1, x < MW - 1 ? i + 1 : -1, y > 0 ? i - MW : -1, y < MH - 1 ? i + MW : -1]) if (j >= 0 && src[j * 4 + 3]) { fg.set(src.subarray(j * 4, j * 4 + 4), i * 4); break; } } }
    return { alpha: out, edge: fg };
  }
  function boxBlur(src, W, H, r) {
    const t = new Float32Array(W * H), o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { let s = 0, n = 0; for (let x = -r; x < W; x++) { if (x + r < W) { s += src[y * W + x + r]; n++; } if (x - r - 1 >= 0) { s -= src[y * W + x - r - 1]; n--; } if (x >= 0) t[y * W + x] = s / n; } }
    for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let y = -r; y < H; y++) { if (y + r < H) { s += t[(y + r) * W + x]; n++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * W + x]; n--; } if (y >= 0) o[y * W + x] = s / n; } }
    return o;
  }
  const meanOf = (cv) => { const g = cv.getContext('2d', { willReadFrequently: true }), w = cv.width, h = cv.height, d = g.getImageData(0, 0, w, h).data; let r = 0, gg = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 16) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; } return [r / n, gg / n, b / n]; };

  async function replace(L, { sky = 'blue', lighting = 50, feather = 1, follow = true } = {}, say = status) {
    if (L?.type === 'video' && typeof SkyClip !== 'undefined') return SkyClip.replace(L, { sky, lighting, feather, follow }, say);
    if (!L || L.type !== 'image') throw new Error('pick a photo or a clip to give a new sky');
    const img = imageFor(L.p.asset); if (!img?.naturalWidth) throw new Error('that picture is not loaded yet');
    say('Finding the sky…'); await tick();
    const S0 = findSky(img), iw = img.naturalWidth, ih = img.naturalHeight, k = Math.min(1, MASKMAX / Math.max(iw, ih)), MW = Math.round(iw * k), MH = Math.round(ih * k);
    say('Shaping its edge…'); await tick();
    const { alpha: A, edge: EC } = softMask(img, S0, MW, MH, Math.max(0, +feather || 0));
    const [mc, mg] = ctx(MW, MH), mi = mg.createImageData(MW, MH); for (let i = 0; i < MW * MH; i++) { mi.data[i * 4] = mi.data[i * 4 + 1] = mi.data[i * 4 + 2] = 255; mi.data[i * 4 + 3] = Math.round(A[i] * 255); } mg.putImageData(mi, 0, 0);
    // the new sky: a made one the photo's size, or a picture already in the project
    let skyCanvas = null, skyAsset = null, skyName = '';
    if (PALETTES[sky]) { skyCanvas = makeSky(sky, MW, MH); skyName = SKIES.find(s => s[0] === sky)[1]; }
    else { const P = S.layers.find(l => l.type === 'image' && (l.id === +sky || l.name === sky)); if (!P) throw new Error(`sky is ${SKIES.map(s => s[0]).join(', ')} or the name of a picture layer`); skyAsset = P.p.asset; skyName = P.name;
      const si = imageFor(skyAsset), [c, g] = ctx(MW, MH), f = Math.max(MW / si.naturalWidth, MH / si.naturalHeight); g.drawImage(si, (MW - si.naturalWidth * f) / 2, 0, si.naturalWidth * f, si.naturalHeight * f); skyCanvas = c; }
    const blob = cv => new Promise(r => cv.toBlob(b => r(b), 'image/png'));
    const [ec, eg] = ctx(MW, MH); eg.putImageData(new ImageData(EC, MW, MH), 0, 0);
    const [maskId, edgeId, skyId] = await addAssets([new File([await blob(mc)], 'Sky mask.png', { type: 'image/png' }), new File([await blob(ec)], 'Sky edge colours.png', { type: 'image/png' }), ...(skyAsset ? [] : [new File([await blob(skyCanvas)], `${skyName}.png`, { type: 'image/png' })])]);
    const o = state(L, time), base = { x: o.x, y: o.y, w: L.p.w, h: L.p.h, rotation: L.p.rotation || 0, radius: 0, strokeWidth: 0 };
    const EL = makeLayer('image', { ...base, asset: edgeId }, 'Sky edge colours'), SL = makeLayer('image', { ...base, asset: skyAsset || skyId, matte: 'alpha' }, 'New sky'), ML = makeLayer('image', { ...base, asset: maskId }, 'Sky mask');
    for (const X of [EL, SL, ML]) { X.in = lin(L); X.out = lout(L); if (L.parent != null) X.parent = L.parent; }
    // in the stack: the photo, the edge colours on it, its new sky above them, the mask above that
    S.layers = S.layers.filter(X => X !== EL && X !== SL && X !== ML); const at = S.layers.indexOf(L); S.layers.splice(at + 1, 0, EL, SL, ML);
    // the photo lit a little by the new sky: warmth, tint and exposure moved toward the new sky's against the old
    const old = S0.mean, neu = meanOf(skyCanvas), amt = Math.max(0, Math.min(100, +lighting || 0)) / 100;
    if (amt > 0) { const warm = Math.log((neu[0] + 1) / (neu[2] + 1)) - Math.log((old[0] + 1) / (old[2] + 1)), green = Math.log((neu[1] + 1) / ((neu[0] + neu[2]) / 2 + 1)) - Math.log((old[1] + 1) / ((old[0] + old[2]) / 2 + 1));
      const lum = c => .299 * c[0] + .587 * c[1] + .114 * c[2];
      L.p.temp = Math.round(Math.max(-60, Math.min(60, (+L.p.temp || 0) + warm * 120 * amt)));
      L.p.tint = Math.round(Math.max(-40, Math.min(40, (+L.p.tint || 0) - green * 100 * amt)));
      L.p.expo = Math.round(Math.max(-1.5, Math.min(1, (+L.p.expo || 0) + Math.log2((lum(neu) + 8) / (lum(old) + 8)) * .35 * amt)) * 100) / 100;
      // the edge colours are the photo's own, so they take the same light
      Object.assign(EL.p, { temp: L.p.temp, tint: L.p.tint, expo: L.p.expo }); }
    setSelection([SL.id]); refresh(true);
    return { sky: SL.id, mask: ML.id, edge: EL.id, share: +S0.frac.toFixed(3), lighting: { temp: L.p.temp, tint: L.p.tint, expo: L.p.expo }, maskSize: [MW, MH] };
  }
  async function run(L = cur(), opts = {}) {
    try { const r = await replace(L, opts); status(`New sky in: ${Math.round(r.share * 100)}% of the picture was sky; move or scale New sky to frame it`); return r; }
    catch (e) { status(e.message); throw e; }
  }
  const items = L => L?.type === 'image' || L?.type === 'video' ? [{ label: 'Replace the sky', sub: SKIES.map(([v, l]) => ({ label: l, act: () => run(L, { sky: v }).catch(() => {}) })) }] : [];
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Colour', 'Replace the sky of the selected photo or clip', '', () => { const L = cur(); if (L?.type !== 'image' && L?.type !== 'video') return status('Select a photo or a clip first');
    UI.menu(document.getElementById('cv') || document.body, SKIES.map(([value, label]) => ({ value, label })), null, v => run(L, { sky: v }).catch(() => {})); });
  Object.assign(LIVE.ops, {
    replace_sky: async a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      const r = await run(L, { sky: a.sky ?? 'blue', lighting: a.lighting ?? 50, feather: a.feather ?? 1, follow: a.follow_camera ?? true });
      return { ok: true, message: `${L.name} has a new sky (${Math.round(r.share * 100)}% of it was sky)`, ...r };
    },
  });
  return { replace, run, items, findSky, makeSky, softMask, meanOf, SKIES, PALETTES };
})();
