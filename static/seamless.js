// Make it tile: a photo of stones, grass, bark, cloth or a wall made into a tile that repeats with no seams, for a
// pattern fill, a 3D surface or a background. The picture is turned half its width round (so its left and right
// edges now meet in the middle and its new edges are its own middle, which already repeat), then the seam in the
// middle is healed with the picture's own unturned middle: a cut is found through the overlap where the two agree
// best (a graph cut, so it winds between stones rather than through them), with a soft edge of a few pixels. The same
// is then done top to bottom, the cut there wrapping round the sides, and the picture is turned back so most of it is
// where it was. Even out the light first takes away a slow brightening across the picture (light from one side), the
// thing that shows most when a tile repeats. A new picture in its place, one step to undo; agents use make_seamless.
const Seamless = (() => {
  const canDo = L => !!L && L.type === 'image' && !!L.p.asset;
  async function pixels(L) {
    const im = imageFor(L.p.asset); for (let i = 0; i < 100 && !(im.complete && im.naturalWidth); i++) await new Promise(r => setTimeout(r, 50));
    const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height; if (!w) throw new Error(`${L.name}'s picture is still loading`);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return { data: g.getImageData(0, 0, w, h).data, w, h };
  }
  // ----- the light evened: a very soft picture of the brightness (worked small, edges held), divided out in log terms -----
  function evenLight(D, W, H, amt = 1) {
    const s = Math.min(1, 128 / Math.max(W, H)), w = Math.max(4, Math.round(W * s)), h = Math.max(4, Math.round(H * s));
    const sum = new Float64Array(w * h), n = new Float64Array(w * h);
    for (let y = 0; y < H; y++) { const by = Math.min(h - 1, (y * h / H) | 0); for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, b = by * w + Math.min(w - 1, (x * w / W) | 0); sum[b] += Math.log(1 + .299 * D[i] + .587 * D[i + 1] + .114 * D[i + 2]); n[b]++; } }
    let G = new Float64Array(w * h); for (let k = 0; k < w * h; k++) G[k] = sum[k] / Math.max(1, n[k]);
    const R = Math.max(1, Math.round(Math.min(w, h) / 5)), blur = (A, horiz) => { const B = new Float64Array(w * h), len = horiz ? w : h, other = horiz ? h : w;
      for (let o = 0; o < other; o++) for (let k = 0; k < len; k++) { let t = 0; for (let d = -R; d <= R; d++) { const kk = Math.max(0, Math.min(len - 1, k + d)); t += A[horiz ? o * w + kk : kk * w + o]; } B[horiz ? o * w + k : k * w + o] = t / (2 * R + 1); } return B; };
    for (let r = 0; r < 3; r++) G = blur(blur(G, true), false);
    let mean = 0; for (const v of G) mean += v; mean /= G.length;
    const gain = new Float32Array(w * h); for (let k = 0; k < w * h; k++) gain[k] = Math.exp((mean - G[k]) * amt);
    const O = new Uint8ClampedArray(D.length);
    for (let y = 0; y < H; y++) { const fy = Math.max(0, Math.min(h - 1, (y + .5) * h / H - .5)), y0 = Math.min(h - 2, fy | 0), ty = fy - y0;
      for (let x = 0; x < W; x++) { const fx = Math.max(0, Math.min(w - 1, (x + .5) * w / W - .5)), x0 = Math.min(w - 2, fx | 0), tx = fx - x0;
        const g = (gain[y0 * w + x0] * (1 - tx) + gain[y0 * w + x0 + 1] * tx) * (1 - ty) + (gain[(y0 + 1) * w + x0] * (1 - tx) + gain[(y0 + 1) * w + x0 + 1] * tx) * ty, i = (y * W + x) * 4;
        O[i] = D[i] * g; O[i + 1] = D[i + 1] * g; O[i + 2] = D[i + 2] * g; O[i + 3] = D[i + 3]; } }
    return O;
  }
  const transpose = (D, W, H) => { const O = new Uint8ClampedArray(D.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, j = (x * H + y) * 4; O[j] = D[i]; O[j + 1] = D[i + 1]; O[j + 2] = D[i + 2]; O[j + 3] = D[i + 3]; } return O; };
  // ----- one direction: the picture turned half its width round, its middle seam healed by a cut through the overlap -----
  // Returns the turned picture with the seam healed (it now repeats side to side). wrapAlong: the cut may run off the
  // bottom and come back at the top, for a picture that already repeats top to bottom.
  function healAcross(A, W, H, frac, wrapAlong) {
    const W2 = W >> 1, r = Math.max(4, Math.min(W2 - 2, Math.round(frac * W))), x0 = W2 - r, bandW = 2 * r;
    const B = new Uint8ClampedArray(A.length);
    for (let y = 0; y < H; y++) { const row = y * W * 4; B.set(A.subarray(row + W2 * 4, row + W * 4), row); B.set(A.subarray(row, row + W2 * 4), row + (W - W2) * 4); }
    // the cut is found on a small grid over the band: each cell the average of the full-size pixels it covers
    const s = Math.min(1, 700 / Math.max(H, bandW)), bw = Math.max(6, Math.round(bandW * s)), bh = Math.max(4, Math.round(H * s)), N = bw * bh;
    const dA = new Float32Array(N * 3), dB = new Float32Array(N * 3), cnt = new Float32Array(N);
    for (let y = 0; y < H; y++) { const j = Math.min(bh - 1, (y * bh / H) | 0); for (let x = x0; x < x0 + bandW; x++) { const i = Math.min(bw - 1, ((x - x0) * bw / bandW) | 0), k = j * bw + i, p = (y * W + x) * 4;
      dA[k * 3] += A[p]; dA[k * 3 + 1] += A[p + 1]; dA[k * 3 + 2] += A[p + 2]; dB[k * 3] += B[p]; dB[k * 3 + 1] += B[p + 1]; dB[k * 3 + 2] += B[p + 2]; cnt[k]++; } }
    const diff = new Float32Array(N); for (let k = 0; k < N; k++) { const c = Math.max(1, cnt[k]); diff[k] = (Math.abs(dA[k * 3] - dB[k * 3]) + Math.abs(dA[k * 3 + 1] - dB[k * 3 + 1]) + Math.abs(dA[k * 3 + 2] - dB[k * 3 + 2])) / c; }
    // A (the unturned middle) on the source's side, B (the turned picture) on the sink's; the band's sides must be B,
    // the seam's two columns must be A; cutting between two cells costs how much the two pictures differ there
    const G = Subject.Graph(N, N * 5 + 16), BIG = 1e12, mid = bw >> 1;
    for (let j = 0; j < bh; j++) { G.addT(j * bw, 0, BIG); G.addT(j * bw + bw - 1, 0, BIG); G.addT(j * bw + mid - 1, BIG, 0); G.addT(j * bw + mid, BIG, 0); }
    // a cut along an edge in either picture (between stones, along mortar) shows least, so its cost is divided by how
    // strong the edges are there
    const lumA = new Float32Array(N), lumB = new Float32Array(N); for (let k = 0; k < N; k++) { const c = Math.max(1, cnt[k]); lumA[k] = (dA[k * 3] + dA[k * 3 + 1] + dA[k * 3 + 2]) / c; lumB[k] = (dB[k * 3] + dB[k * 3 + 1] + dB[k * 3 + 2]) / c; }
    const w = (a, b) => (diff[a] + diff[b] + 1) / (1 + (Math.abs(lumA[a] - lumA[b]) + Math.abs(lumB[a] - lumB[b])) / 30);
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const k = j * bw + i;
      if (i + 1 < bw) { const c = w(k, k + 1); G.addEdge(k, k + 1, c, c); }
      if (j + 1 < bh) { const c = w(k, k + bw); G.addEdge(k, k + bw, c, c); } else if (wrapAlong && bh > 2) { const c = w(k, i); G.addEdge(k, i, c, c); } }
    G.maxflow();
    // which picture each cell takes, softened by a cell so the cut has an edge of a few pixels, its ends held
    let a = new Float32Array(N); for (let k = 0; k < N; k++) a[k] = G.side(k);
    const sm = new Float32Array(N);
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { let t = 0, m = 0;
      for (let dj = -1; dj <= 1; dj++) { let jj = j + dj; if (jj < 0 || jj >= bh) { if (!wrapAlong) continue; jj = (jj + bh) % bh; } for (let di = -1; di <= 1; di++) { const ii = i + di; if (ii < 0 || ii >= bw) continue; t += a[jj * bw + ii]; m++; } }
      sm[j * bw + i] = i === 0 || i === bw - 1 ? 0 : i === mid - 1 || i === mid ? 1 : t / m; }
    a = sm;
    const O = B; let taken = 0;
    for (let y = 0; y < H; y++) { let fy = (y + .5) * bh / H - .5, ja, jb, ty;
      if (wrapAlong) { fy = (fy + bh) % bh; ja = Math.floor(fy); ty = fy - ja; jb = (ja + 1) % bh; } else { fy = Math.max(0, Math.min(bh - 1, fy)); ja = Math.min(bh - 2, fy | 0); ty = fy - ja; jb = ja + 1; }
      for (let x = x0; x < x0 + bandW; x++) { const fx = Math.max(0, Math.min(bw - 1, (x - x0 + .5) * bw / bandW - .5)), ia = Math.min(bw - 2, fx | 0), tx = fx - ia;
        const al = (a[ja * bw + ia] * (1 - tx) + a[ja * bw + ia + 1] * tx) * (1 - ty) + (a[jb * bw + ia] * (1 - tx) + a[jb * bw + ia + 1] * tx) * ty;
        if (al <= 0) continue; const p = (y * W + x) * 4; taken++;
        O[p] = A[p] * al + B[p] * (1 - al); O[p + 1] = A[p + 1] * al + B[p + 1] * (1 - al); O[p + 2] = A[p + 2] * al + B[p + 2] * (1 - al); O[p + 3] = A[p + 3] * al + B[p + 3] * (1 - al); } }
    return O;
  }
  // how visible the join is when the picture repeats: the step across its edges against the steps inside it
  function seams(D, W, H) {
    const lum = i => .299 * D[i] + .587 * D[i + 1] + .114 * D[i + 2];
    let edge = 0, ne = 0, inside = 0, ni = 0;
    for (let y = 0; y < H; y++) { edge += Math.abs(lum((y * W + W - 1) * 4) - lum(y * W * 4)); ne++; for (const x of [W >> 2, W >> 1, (3 * W) >> 2]) { inside += Math.abs(lum((y * W + x) * 4) - lum((y * W + x - 1) * 4)); ni++; } }
    for (let x = 0; x < W; x++) { edge += Math.abs(lum(((H - 1) * W + x) * 4) - lum(x * 4)); ne++; for (const y of [H >> 2, H >> 1, (3 * H) >> 2]) { inside += Math.abs(lum((y * W + x) * 4) - lum(((y - 1) * W + x) * 4)); ni++; } }
    const e = edge / ne, i = inside / ni; return { edge: +e.toFixed(2), inside: +i.toFixed(2), ratio: +(e / Math.max(.01, i)).toFixed(2) };
  }
  // the whole job on pixels: { overlap 0.05..0.3 of the side, light 0..1 }
  function tile(D, W, H, o = {}) {
    const frac = Math.max(.04, Math.min(.3, +o.overlap || .15)), light = o.light == null ? 1 : Math.max(0, Math.min(1, +o.light));
    if (W < 24 || H < 24) throw new Error('The picture is too small to make into a tile');
    let P = light > 0 ? evenLight(D, W, H, light) : new Uint8ClampedArray(D);
    P = healAcross(P, W, H, frac, false);                                    // repeats side to side, turned by half its width
    P = transpose(healAcross(transpose(P, W, H), H, W, frac, true), H, W);   // and top to bottom, turned by half its height
    // turned back, so the middle of the picture is where it was and the healed parts are near its edges
    const W2 = W >> 1, H2 = H >> 1, O = new Uint8ClampedArray(P.length);
    for (let y = 0; y < H; y++) { const sy = (y - H2 + H) % H; for (let x = 0; x < W; x++) { const sx = (x - W2 + W) % W, i = (y * W + x) * 4, j = (sy * W + sx) * 4; O[i] = P[j]; O[i + 1] = P[j + 1]; O[i + 2] = P[j + 2]; O[i + 3] = P[j + 3]; } }
    return O;
  }
  const toURL = (px, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0); return c; };
  async function makeTile(L, o = {}, say = status) {
    if (!canDo(L)) throw new Error('Pick a picture layer');
    const { data, w, h } = await pixels(L); if (w * h > 40e6) throw new Error(`${w} × ${h} px is more than this can do here (40 million pixels)`);
    const before = seams(data, w, h); say(`Making ${L.name} into a tile…`); await new Promise(r => setTimeout(r, 20));
    const out = tile(data, w, h, o), after = seams(out, w, h), c = toURL(out, w, h);
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), base = String(S.assets[L.p.asset]?.name || L.name).replace(/\.[a-z0-9]+$/i, '');
    const [id] = await addAssets([new File([blob], `${base} (tile).png`, { type: 'image/png' })]);
    L.p.asset = id;
    let fill = null;
    if (o.fill) { // a box over the canvas filled with the tile repeated, the size the tile is shown at now
      const b = canvasBox(L, time), size = Math.max(8, Math.round(2 * b.ex));
      fill = makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, grad: 'pattern', patKind: 'picture', patAsset: id, patSize: size, strokeWidth: 0 }, `${base} repeated`);
      S.layers.splice(S.layers.indexOf(fill), 1); S.layers.splice(S.layers.indexOf(L) + 1, 0, fill); setSelection([fill.id]);
    }
    commit(); refresh(true);
    const msg = `${L.name} now repeats with no seams (the step at its edges went from ${before.ratio} to ${after.ratio} times a step inside it)`; say(msg);
    return { ok: true, message: msg, layer: L.id, asset: id, before, after, ...(fill ? { fill: fill.id } : {}) };
  }

  // ----- the window: the picture repeated two by two, before and after -----
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  async function open(L) {
    let P; try { P = await pixels(L); } catch (e) { return status(e.message); }
    const o = { overlap: .15, light: 1, fill: false }; let shown = null, busy = false;
    // worked on a copy at most 420 px a side, to see quickly
    const s = Math.min(1, 420 / Math.max(P.w, P.h)), sw = Math.max(24, Math.round(P.w * s)), sh = Math.max(24, Math.round(P.h * s));
    const small = (() => { const c = document.createElement('canvas'); c.width = sw; c.height = sh; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(toURL(P.data, P.w, P.h), 0, 0, sw, sh); return g.getImageData(0, 0, sw, sh).data; })();
    const twoByTwo = px => { const t = toURL(px, sw, sh), c = document.createElement('canvas'); c.width = sw * 2; c.height = sh * 2; const g = c.getContext('2d'); for (const [x, y] of [[0, 0], [sw, 0], [0, sh], [sw, sh]]) g.drawImage(t, x, y); return c.toDataURL('image/jpeg', .85); };
    const look = () => { shown = [twoByTwo(small), twoByTwo(tile(small, sw, sh, o))]; };
    const w = document.createElement('div'); w.className = 'modal-wrap'; document.body.appendChild(w);
    const draw = () => {
      w.innerHTML = `<div class="modal seamless"><h3>Make it tile</h3><p>${esc(L.name)} is made into a tile that repeats with no seams, as a new picture in its place.</p>
        <div class="ff"><label>Overlap</label><div class="seg">${[[.08, 'Narrow'], [.15, 'Normal'], [.25, 'Wide']].map(([v, n]) => `<button class="tb small${o.overlap === v ? ' on' : ''}" data-o="${v}">${n}</button>`).join('')}</div></div>
        <div class="ff"><label>Light</label><div class="seg">${[[1, 'Even it out'], [.5, 'A little'], [0, 'Leave it']].map(([v, n]) => `<button class="tb small${o.light === v ? ' on' : ''}" data-l="${v}">${n}</button>`).join('')}</div></div>
        <label class="sl-check"><input type="checkbox" data-f="fill"${o.fill ? ' checked' : ''}> Also fill the canvas with it, repeated</label>
        ${shown ? `<div class="sl-two"><figure><img src="${shown[0]}" alt=""><figcaption>Repeated now</figcaption></figure><figure><img src="${shown[1]}" alt=""><figcaption>As a tile</figcaption></figure></div>` : ''}
        <div class="mbtns"><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="go"${busy ? ' disabled' : ''}>Make it tile</button></div></div>`;
    };
    look(); draw();
    w.addEventListener('change', e => { if (e.target.dataset.f === 'fill') o.fill = e.target.checked; });
    w.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || busy) return; const d = b.dataset;
      if (d.o) { o.overlap = +d.o; look(); return draw(); } if (d.l) { o.light = +d.l; look(); return draw(); }
      if (d.a === 'cancel') return w.remove();
      if (d.a === 'go') { busy = true; draw(); try { await makeTile(L, { ...o }); w.remove(); } catch (err) { busy = false; draw(); status(err.message); } }
    });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') w.remove(); e.stopPropagation(); }, true);
  }
  (window.LAYER_MENU ||= []).push(L => canDo(L) ? [{ label: 'Make it tile…', act: () => open(L) }] : []);
  COMMANDS.push({ group: 'Image', label: 'Make the picture tile with no seams…', keys: [], run: () => { const L = cur(); if (!canDo(L)) return status('Pick a picture layer'); open(L); } });
  LIVE.ops.make_seamless = async a => {
    const L = S.layers.find(l => l.id === +a?.layer) || S.layers.find(l => l.name === String(a?.layer)) || (a?.layer == null ? cur() : null); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    if (!canDo(L)) throw new Error(`"${L.name}" is not a picture layer`);
    if (a?.check_only) { const P = await pixels(L); return { ok: true, layer: L.id, seams: seams(P.data, P.w, P.h) }; }
    return makeTile(L, { overlap: a?.overlap, light: a?.even_light, fill: !!a?.fill_canvas }, () => {});
  };
  return { tile, seams, evenLight, makeTile, open };
})();
