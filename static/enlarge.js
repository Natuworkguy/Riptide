// Enlarge a picture: two, three or four times the pixels, with its detail kept as well as plain maths can. The
// picture is first spread out smoothly (Lanczos), then put right again and again so that, shrunk back, it gives the
// picture it came from (back-projection); Crisp edges also keep each new pixel within the colours of the pixels it
// came from, so edges stay hard and no light or dark rim grows round them. It doesn't invent detail that was never
// there, as a learned model might. Worked in tiles, so large pictures don't run the editor out of memory.
// Right-click a picture layer > Enlarge the picture…; the layer keeps its place and size on the canvas and gets the
// new, larger picture (one undo step). Agents use enlarge_picture.
const Enlarge = (() => {
  const MOST_SIDE = 16384, MOST_AREA = 100e6, T = 128, M = 12, ITERS = 3;
  const lanczos = x => { if (x === 0) return 1; if (x <= -3 || x >= 3) return 0; const p = Math.PI * x; return 3 * Math.sin(p) * Math.sin(p / 3) / (p * p); };
  // for each of m new samples from n: where its taps start and their weights (the kernel widened when shrinking)
  const TAPS = new Map();
  function taps(n, m) {
    const key = n + ':' + m; if (TAPS.has(key)) return TAPS.get(key);
    const s = m / n, k = s < 1 ? 1 / s : 1, out = [];
    for (let i = 0; i < m; i++) { const c = (i + .5) / s - .5, r = 3 * k, a = Math.floor(c - r) + 1, b = Math.floor(c + r); const ws = new Float32Array(b - a + 1); let t = 0;
      for (let j = a; j <= b; j++) { const w = lanczos((j - c) / k); ws[j - a] = w; t += w; } for (let j = 0; j < ws.length; j++) ws[j] /= t; out.push({ a, ws }); }
    if (TAPS.size > 64) TAPS.clear(); TAPS.set(key, out); return out;
  }
  function resample(src, w, h, W, H) {
    const tx = taps(w, W), ty = taps(h, H), mid = new Float32Array(W * h), out = new Float32Array(W * H);
    for (let y = 0; y < h; y++) { const row = y * w, o = y * W; for (let i = 0; i < W; i++) { const { a, ws } = tx[i]; let v = 0; for (let k = 0; k < ws.length; k++) { const j = a + k; v += ws[k] * src[row + (j < 0 ? 0 : j >= w ? w - 1 : j)]; } mid[o + i] = v; } }
    for (let i = 0; i < H; i++) { const { a, ws } = ty[i], o = i * W; for (let x = 0; x < W; x++) { let v = 0; for (let k = 0; k < ws.length; k++) { const j = a + k; v += ws[k] * mid[(j < 0 ? 0 : j >= h ? h - 1 : j) * W + x]; } out[o + x] = v; } }
    return out;
  }
  // one plane of one tile, s times larger
  function plane(L, w, h, s, crisp) {
    const W = w * s, H = h * s; let X = resample(L, w, h, W, H);
    // the colours each new pixel may take, from the four it lies between
    let LO = null, HI = null;
    if (crisp) { LO = new Float32Array(W * H); HI = new Float32Array(W * H);
      for (let Y = 0; Y < H; Y++) { const cy = (Y + .5) / s - .5, y0 = Math.min(h - 1, Math.max(0, Math.floor(cy))), y1 = Math.min(h - 1, y0 + 1);
        for (let Xx = 0; Xx < W; Xx++) { const cx = (Xx + .5) / s - .5, x0 = Math.min(w - 1, Math.max(0, Math.floor(cx))), x1 = Math.min(w - 1, x0 + 1);
          const a = L[y0 * w + x0], b = L[y0 * w + x1], c = L[y1 * w + x0], d = L[y1 * w + x1], i = Y * W + Xx; LO[i] = Math.min(a, b, c, d); HI[i] = Math.max(a, b, c, d); } } }
    const keep = () => { if (crisp) for (let i = 0; i < X.length; i++) { if (X[i] < LO[i]) X[i] = LO[i]; else if (X[i] > HI[i]) X[i] = HI[i]; } };
    keep();
    for (let it = 0; it < ITERS; it++) { const D = resample(X, W, H, w, h); for (let i = 0; i < D.length; i++) D[i] = L[i] - D[i]; const U = resample(D, w, h, W, H); for (let i = 0; i < X.length; i++) X[i] += U[i]; keep(); }
    return X;
  }
  const tick = () => new Promise(r => setTimeout(r, 0));
  // the picture (anything drawable, iw x ih) s times larger, as RGBA bytes
  async function enlarge(im, iw, ih, s, crisp = true, progress = () => {}) {
    const c = document.createElement('canvas'); c.width = iw; c.height = ih; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, iw, ih);
    const src = g.getImageData(0, 0, iw, ih).data, W = iw * s, H = ih * s, out = new Uint8ClampedArray(W * H * 4);
    let opaque = true; for (let i = 3; i < src.length; i += 4) if (src[i] < 255) { opaque = false; break; }
    const tiles = Math.ceil(iw / T) * Math.ceil(ih / T); let done = 0;
    for (let ty = 0; ty < ih; ty += T) for (let tx = 0; tx < iw; tx += T) {
      const ax = Math.max(0, tx - M), ay = Math.max(0, ty - M), bx = Math.min(iw, tx + T + M), by = Math.min(ih, ty + T + M), w = bx - ax, h = by - ay;
      const P = [0, 1, 2, 3].map(() => new Float32Array(w * h));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((ay + y) * iw + ax + x) * 4, a = opaque ? 1 : src[i + 3] / 255, j = y * w + x;
        P[0][j] = src[i] * a; P[1][j] = src[i + 1] * a; P[2][j] = src[i + 2] * a; P[3][j] = src[i + 3]; }
      const R = [0, 1, 2].map(k => plane(P[k], w, h, s, crisp)), A = opaque ? null : plane(P[3], w, h, s, crisp), Wt = w * s;
      // only the tile's own part goes out; the margin was there so its edges match the next tile's
      const ox = (tx - ax) * s, oy = (ty - ay) * s, ow = Math.min(T, iw - tx) * s, oh = Math.min(T, ih - ty) * s;
      for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) { const j = (oy + y) * Wt + ox + x, o = ((ty * s + y) * W + tx * s + x) * 4, a = A ? Math.max(0, Math.min(255, A[j])) : 255, k = a ? 255 / a : 0;
        out[o] = R[0][j] * (A ? k : 1); out[o + 1] = R[1][j] * (A ? k : 1); out[o + 2] = R[2][j] * (A ? k : 1); out[o + 3] = a; }
      progress(++done / tiles); await tick();
    }
    return { data: out, w: W, h: H };
  }
  const sizeOf = im => [im.naturalWidth || im.videoWidth || im.width, im.naturalHeight || im.videoHeight || im.height];
  const canDo = L => L?.type === 'image' && !!L.p.asset && !S.assets[L.p.asset]?.kind;
  // the layer's picture made s times larger, put on the layer in place of the old one
  async function enlargeLayer(L, s, crisp = true, say = status) {
    if (!canDo(L)) throw new Error('Pick a picture layer');
    s = Math.round(+s); if (![2, 3, 4].includes(s)) throw new Error('scale is 2, 3 or 4');
    const im = imageFor(L.p.asset); for (let i = 0; i < 100 && !sizeOf(im)[0]; i++) await new Promise(r => setTimeout(r, 50));
    const [iw, ih] = sizeOf(im); if (!iw) throw new Error(`${L.name}'s picture is still loading`);
    if (iw * s > MOST_SIDE || ih * s > MOST_SIDE || iw * ih * s * s > MOST_AREA) throw new Error(`${iw * s} × ${ih * s} px is more than a picture can be here (${MOST_SIDE} px a side, ${MOST_AREA / 1e6} million pixels)`);
    const t0 = performance.now(), r = await enlarge(im, iw, ih, s, crisp, f => say(`Enlarging ${L.name}… ${Math.round(f * 100)}%`));
    const c = document.createElement('canvas'); c.width = r.w; c.height = r.h; c.getContext('2d').putImageData(new ImageData(r.data, r.w, r.h), 0, 0);
    const blob = await new Promise(res => c.toBlob(res, 'image/png')), base = String(S.assets[L.p.asset]?.name || L.name).replace(/\.[a-z0-9]+$/i, '');
    const [id] = await addAssets([new File([blob], `${base} ×${s}.png`, { type: 'image/png' })]);
    L.p.asset = id; refresh();
    const msg = `${L.name} is ${r.w} × ${r.h} px now (was ${iw} × ${ih})`; say(msg);
    return { ok: true, message: msg, layer: L.id, asset: id, width: r.w, height: r.h, was: [iw, ih], seconds: +((performance.now() - t0) / 1000).toFixed(1) };
  }

  // ----- the window -----
  function open(L) {
    const im = imageFor(L.p.asset), [iw, ih] = sizeOf(im); let s = 2, crisp = true;
    const w = document.createElement('div'); w.className = 'modal-wrap'; document.body.appendChild(w);
    const draw = () => {
      const big = iw * s > MOST_SIDE || ih * s > MOST_SIDE || iw * ih * s * s > MOST_AREA;
      w.innerHTML = `<div class="modal enl"><h3>Enlarge the picture</h3><p>${String(L.name).replace(/</g, '&lt;')} is ${iw} × ${ih} px. It keeps its place and size on the canvas, with more pixels in it.</p>
        <div class="ff"><label>Scale</label><div class="seg">${[2, 3, 4].map(k => `<button class="tb small${k === s ? ' on' : ''}" data-s="${k}">${k}×</button>`).join('')}</div></div>
        <div class="ff"><label>Edges</label><div class="seg"><button class="tb small${crisp ? ' on' : ''}" data-c="1" title="Each new pixel kept within the colours it came from: hard edges, no rims">Crisp</button><button class="tb small${crisp ? '' : ' on'}" data-c="0" title="Softer, as the maths gives it">Natural</button></div></div>
        <p class="enl-size">${big ? `${iw * s} × ${ih * s} px is more than a picture can be here.` : `It will be ${iw * s} × ${ih * s} px.`}</p>
        <div class="mbtns"><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="go"${big ? ' disabled' : ''}>Enlarge</button></div></div>`;
    };
    draw();
    w.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.s) { s = +b.dataset.s; return draw(); }
      if (b.dataset.c) { crisp = b.dataset.c === '1'; return draw(); }
      if (b.dataset.a === 'cancel') return w.remove();
      if (b.dataset.a === 'go') { w.remove(); try { await enlargeLayer(L, s, crisp); } catch (err) { status(err.message); } }
    });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') w.remove(); e.stopPropagation(); }, true);
  }
  (window.LAYER_MENU ||= []).push(L => canDo(L) ? [{ label: 'Enlarge the picture…', act: () => open(L) }] : []);
  COMMANDS.push({ group: 'Image', label: 'Enlarge the picture…', keys: [], run: () => { const L = cur(); if (!canDo(L)) return status('Pick a picture layer to enlarge'); open(L); } });
  LIVE.ops.enlarge_picture = async a => {
    const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === String(a.layer)); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
    return enlargeLayer(L, a.scale ?? 2, a.edges !== 'natural', () => {});
  };
  return { enlarge, enlargeLayer, open };
})();
