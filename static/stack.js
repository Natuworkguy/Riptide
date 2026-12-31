// Stack photos and long exposures: many shots of one scene made into one. Select two or more picture layers (shots
// from a tripod, or by hand: they are lined up first) and in the layer menu pick a Stack: Take out what moves (each
// pixel from the shots that agree there, so people walking through, cars and birds go and the empty scene is left),
// Average (noise smoothed away, water and clouds blurred as a long exposure blurs them) or Lighten (the brightest of
// each, for star trails and light painting); Darken keeps the darkest. On a clip, Long exposure from this clip
// averages its frames (silky water, a crowd turned to a blur) and Light trails from this clip keeps the brightest
// (car lights drawn as lines); they need a still camera. The result comes in as a new picture layer above, and
// stacked photos are hidden. Agents use stack_photos and long_exposure.
const Stack = (() => {
  const MODES = [['median', 'Take out what moves'], ['mean', 'Average'], ['lighten', 'Lighten'], ['darken', 'Darken']];
  const LONG = 3000, CLIP_LONG = 1920, MEDIAN_LONG = 1600, MEDIAN_MAX = 40;
  const tick = () => new Promise(r => setTimeout(r, 0));
  // RGBA images all W x H into one, by MODE
  function combine(imgs, W, H, mode) {
    const N = imgs.length, n = W * H, out = new Uint8ClampedArray(n * 4);
    if (mode === 'mean') { const acc = new Float32Array(n * 3); for (const d of imgs) for (let i = 0, j = 0; i < n * 4; i += 4, j += 3) { acc[j] += d[i]; acc[j + 1] += d[i + 1]; acc[j + 2] += d[i + 2]; }
      for (let i = 0, j = 0; i < n * 4; i += 4, j += 3) { out[i] = acc[j] / N; out[i + 1] = acc[j + 1] / N; out[i + 2] = acc[j + 2] / N; out[i + 3] = 255; } return out; }
    if (mode === 'lighten' || mode === 'darken') { const hi = mode === 'lighten'; out.set(imgs[0]);
      for (let k = 1; k < N; k++) { const d = imgs[k]; for (let i = 0; i < n * 4; i += 4) for (let c = 0; c < 3; c++) { const v = d[i + c]; if (hi ? v > out[i + c] : v < out[i + c]) out[i + c] = v; } }
      for (let i = 3; i < n * 4; i += 4) out[i] = 255; return out; }
    // take out what moves: the middle brightness of the shots at each pixel, then the colour of the shots near it
    // averaged (whatever passes through is far from it in all but a few, so it is left out and the noise evens out)
    const L = new Float32Array(N), ix = new Int32Array(N);
    const select = (lo, hi, k) => { while (hi > lo) { const pv = L[ix[(lo + hi) >> 1]]; let i = lo, j = hi;
      while (i <= j) { while (L[ix[i]] < pv) i++; while (L[ix[j]] > pv) j--; if (i <= j) { const t = ix[i]; ix[i] = ix[j]; ix[j] = t; i++; j--; } }
      if (k <= j) hi = j; else if (k >= i) lo = i; else break; } return L[ix[k]]; };
    for (let p = 0, i = 0; p < n; p++, i += 4) {
      for (let k = 0; k < N; k++) { const d = imgs[k]; L[k] = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]; ix[k] = k; }
      const m = select(0, N - 1, N >> 1), tol = 6 + m * .04; let r = 0, g = 0, b = 0, c = 0;
      for (let k = 0; k < N; k++) if (Math.abs(L[k] - m) <= tol) { const d = imgs[k]; r += d[i]; g += d[i + 1]; b += d[i + 2]; c++; }
      out[i] = r / c; out[i + 1] = g / c; out[i + 2] = b / c; out[i + 3] = 255;
    }
    return out;
  }
  // a photo moved by [dx, dy], its edges filled from its own nearest pixel
  function shift(img, W, H, dx, dy) {
    if (!dx && !dy) return img; const o = new Uint8ClampedArray(img.length);
    for (let y = 0; y < H; y++) { const sy = Math.min(H - 1, Math.max(0, y - dy)); for (let x = 0; x < W; x++) { const sx = Math.min(W - 1, Math.max(0, x - dx)), i = (y * W + x) * 4, j = (sy * W + sx) * 4;
      o[i] = img[j]; o[i + 1] = img[j + 1]; o[i + 2] = img[j + 2]; o[i + 3] = img[j + 3]; } }
    return o;
  }
  async function toLayer(out, W, H, name, at, span, hide) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d').putImageData(new ImageData(out, W, H), 0, 0);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png')), [id] = await addAssets([new File([blob], `${name}.png`, { type: 'image/png' })]); if (!id) throw new Error('the result could not be read');
    commit(); const o = state(at, time), L = makeLayer('image', { asset: id, x: o.x, y: o.y, w: at.p.w, h: at.p.h, radius: 0, strokeWidth: 0 }, name); L.in = span[0]; L.out = span[1];
    for (const X of hide) X.hidden = true; setSelection([L.id]); refresh(true); return L;
  }
  const label = m => MODES.find(q => q[0] === m)?.[1] || m;
  async function photos(Ls, mode = 'median', say = status) {
    if (!MODES.some(q => q[0] === mode)) throw new Error(`mode is ${MODES.map(q => q[0]).join(', ')}`);
    const pics = Ls.map(L => imageFor(L.p.asset)).filter(Boolean); if (pics.length < 2) throw new Error('Select two or more picture layers of the same scene');
    const iw = pics[0].naturalWidth || pics[0].width, ih = pics[0].naturalHeight || pics[0].height, k = Math.min(1, (mode === 'median' ? MEDIAN_LONG : LONG) / Math.max(iw, ih)), W = Math.round(iw * k), H = Math.round(ih * k);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true });
    const imgs = pics.map(p => { g.clearRect(0, 0, W, H); g.drawImage(p, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; });
    say('Lining the shots up…'); await tick();
    const sh = typeof HDR !== 'undefined' ? HDR.align(imgs, W, H) : imgs.map(() => [0, 0]), moved = imgs.map((d, i) => shift(d, W, H, sh[i][0], sh[i][1]));
    say(`${label(mode)}: stacking ${Ls.length} shots…`); await tick();
    const out = combine(moved, W, H, mode), top = Ls.reduce((a, b) => S.layers.indexOf(a) > S.layers.indexOf(b) ? a : b);
    const L = await toLayer(out, W, H, mode === 'median' ? 'Stack, moving things out' : `Stack, ${label(mode).toLowerCase()}`, top, [Math.min(...Ls.map(lin)), Math.max(...Ls.map(lout))], Ls);
    const lined = sh.filter(([x, y]) => x || y).length; status(`Stacked ${Ls.length} shots into ${L.name}${lined ? `, ${lined} lined up` : ''}; the shots are hidden`);
    return { layer: L.id, name: L.name, shots: Ls.length, shifts: sh, w: W, h: H };
  }
  // a clip's frames from T0 to T1 (timeline times), COUNT of them, each handed to EACH as RGBA as it is read
  async function readFrames(V, t0, t1, count, maxLong, each) {
    const url = VURL[V.p.asset]; if (!url) throw new Error('that clip is not loaded');
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
    await new Promise((ok, no) => { v.addEventListener('loadeddata', ok, { once: true }); v.addEventListener('error', () => no(new Error('could not read the clip')), { once: true }); });
    const k = Math.min(1, maxLong / Math.max(v.videoWidth, v.videoHeight)), W = Math.max(16, Math.round(v.videoWidth * k)), H = Math.max(16, Math.round(v.videoHeight * k));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < count; i++) { const t = count > 1 ? t0 + (t1 - t0) * i / (count - 1) - (i === count - 1 ? 1e-3 : 0) : t0, ct = clipT(V, t);
      await new Promise(res => { if (Math.abs(v.currentTime - ct) < .001 && v.readyState >= 2) return res(); const to = setTimeout(res, 3000); v.addEventListener('seeked', () => { clearTimeout(to); res(); }, { once: true }); v.currentTime = ct; });
      g.drawImage(v, 0, 0, W, H); each(g.getImageData(0, 0, W, H).data, i, W, H); if (i % 4 === 3) await tick(); }
    v.removeAttribute('src'); v.load(); return { W, H };
  }
  async function clip(V, mode = 'mean', opt = {}, say = status) {
    if (V?.type !== 'video') throw new Error('Pick a clip'); if (!MODES.some(q => q[0] === mode)) throw new Error(`mode is ${MODES.map(q => q[0]).join(', ')}`);
    const a0 = lin(V), a1 = lout(V), t0 = Math.max(a0, opt.start ?? a0), t1 = Math.min(a1, opt.end ?? a1); if (!(t1 > t0)) throw new Error('start and end have to be inside the clip, start first');
    const fps = Math.min(60, S.assets[V.p.asset]?.fps || FPS || 30), cap = mode === 'median' ? MEDIAN_MAX : 150, count = Math.max(2, Math.min(cap, Math.round(opt.frames || (t1 - t0) * fps + 1)));
    say(`${mode === 'lighten' ? 'Light trails' : mode === 'mean' ? 'Long exposure' : label(mode)}: reading ${count} frames…`); await tick();
    let acc = null, keep = [], out = null, dims = null;
    dims = await readFrames(V, t0, t1, count, mode === 'median' ? MEDIAN_LONG : CLIP_LONG, (d, i, W, H) => {
      if (mode === 'median') return void keep.push(new Uint8ClampedArray(d));
      if (mode === 'mean') { if (!acc) acc = new Float32Array(W * H * 3); for (let p = 0, j = 0; p < d.length; p += 4, j += 3) { acc[j] += d[p]; acc[j + 1] += d[p + 1]; acc[j + 2] += d[p + 2]; } return; }
      if (!out) { out = new Uint8ClampedArray(d); return; } const hi = mode === 'lighten'; for (let p = 0; p < d.length; p += 4) for (let c = 0; c < 3; c++) { const v = d[p + c]; if (hi ? v > out[p + c] : v < out[p + c]) out[p + c] = v; }
    });
    const { W, H } = dims;
    if (mode === 'median') { say('Taking out what moves…'); await tick(); out = combine(keep, W, H, 'median'); keep = null; }
    else if (mode === 'mean') { out = new Uint8ClampedArray(W * H * 4); for (let p = 0, j = 0; p < out.length; p += 4, j += 3) { out[p] = acc[j] / count; out[p + 1] = acc[j + 1] / count; out[p + 2] = acc[j + 2] / count; out[p + 3] = 255; } }
    else for (let p = 3; p < out.length; p += 4) out[p] = 255;
    const name = mode === 'mean' ? 'Long exposure' : mode === 'lighten' ? 'Light trails' : mode === 'median' ? 'Clip, moving things out' : 'Clip, darkest';
    const L = await toLayer(out, W, H, name, V, [a0, a1], []);
    status(`${name}: ${count} frames of ${V.name} over ${(t1 - t0).toFixed(1)} s, as a new picture above it`);
    return { layer: L.id, name: L.name, frames: count, from: +t0.toFixed(3), to: +t1.toFixed(3), w: W, h: H };
  }
  (window.LAYER_MENU ||= []).push(L => {
    if (L?.type === 'video') return [{ label: 'Long exposure from this clip', act: () => clip(L, 'mean').catch(e => status(e.message)) }, { label: 'Light trails from this clip', act: () => clip(L, 'lighten').catch(e => status(e.message)) }];
    const Ls = typeof selLayers === 'function' ? selLayers().filter(x => x.type === 'image') : [];
    if (L?.type !== 'image' || Ls.length < 2) return [];
    return [['median', 'Stack: take out what moves'], ['mean', 'Stack: average (smooth noise)'], ['lighten', 'Stack: lighten (light trails)']].map(([m, label]) => ({ label, act: () => photos(Ls, m).catch(e => status(e.message)) }));
  });
  const addCmd = (group, label, run) => COMMANDS.push({ group, label, keys: [], run });
  addCmd('Colour', 'Stack the selected photos, taking out what moves', () => photos(selLayers().filter(x => x.type === 'image'), 'median').catch(e => status(e.message)));
  addCmd('Colour', 'Long exposure from the selected clip', () => { const L = cur(); if (L?.type !== 'video') return status('Select a clip'); clip(L, 'mean').catch(e => status(e.message)); });
  const find = x => S.layers.find(l => String(l.id) === String(x) || l.name === x) || (() => { throw new Error(`No layer ${JSON.stringify(x)}`); })();
  Object.assign(LIVE.ops, {
    stack_photos: async a => {
      const Ls = (a?.layers || []).map(find); if (Ls.some(L => L.type !== 'image')) throw new Error('stack_photos takes picture layers'); if (Ls.length < 2) throw new Error('give two or more picture layers of the same scene');
      return { ok: true, ...(await photos(Ls, a.mode || 'median')) };
    },
    long_exposure: async a => {
      const V = find(a?.clip); if (V.type !== 'video') throw new Error(`${V.name} is not a clip`);
      if (a.frames != null && !(+a.frames >= 2 && +a.frames <= 150)) throw new Error('frames is 2 to 150');
      return { ok: true, ...(await clip(V, a.mode || 'mean', { start: a.start, end: a.end, frames: a.frames })) };
    },
  });
  return { combine, photos, clip, MODES };
})();
