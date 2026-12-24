// Dither: a picture or clip in a handful of colours, the in-between shades made of patterns of dots, as old
// computers, handheld game screens and printers made them, for a pixel-art or retro-print look. Under Dither:
// Pattern (Off; Grid, an even ordered pattern that holds still from frame to frame; Diffused, the error spread to
// the neighbours, finer and grainier), Colours (Black and white, Four greens like an old handheld, Four of an old PC,
// Sixteen of a fantasy console, or Its own 8 or 16, picked from the picture itself) and Pixel px (how big each dot
// is). The pattern sits on the layer and moves with it. Pictures, clips, any layer, and adjustment layers for
// everything under them. Agents use dither.
const Dither = (() => {
  const KEYS = ['dtKind', 'dtPal', 'dtPix'];
  Object.assign(DEFAULTS, { dtKind: '', dtPal: 'bw', dtPix: 3 });
  Object.assign(LABEL, { dtKind: 'Pattern', dtPal: 'Colours', dtPix: 'Pixel px' });
  FRAME_CHOICES.dtKind = [['', 'Off'], ['bayer', 'Grid'], ['diffuse', 'Diffused']];
  FRAME_CHOICES.dtPal = [['bw', 'Black and white'], ['green4', 'Four greens'], ['pc4', 'Four, old PC'], ['console16', 'Sixteen, console'], ['own8', 'Its own 8'], ['own16', 'Its own 16']];
  ANIM.push('dtPix');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Dither', KEYS]);
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const PAL = {
    bw: ['#000000', '#ffffff'], green4: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'], pc4: ['#000000', '#55ffff', '#ff55ff', '#ffffff'],
    console16: ['#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8', '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa'],
  };
  const on = o => (o.dtKind === 'bayer' || o.dtKind === 'diffuse') && +o.dtPix >= 1;
  const wants = L => L.p.dtKind === 'bayer' || L.p.dtKind === 'diffuse';
  // the 8 by 8 ordered pattern, -0.5 to 0.5
  const BAYER = (() => { const m = [[0]]; let b = m; for (let s = 1; s < 8; s *= 2) { const n = []; for (let y = 0; y < s * 2; y++) { n.push([]); for (let x = 0; x < s * 2; x++) n[y].push(4 * b[y % s][x % s] + [[0, 2], [3, 1]][Math.floor(y / s)][Math.floor(x / s)]); } b = n; } return b.map(r => r.map(v => (v + .5) / 64 - .5)); })();
  // a palette of N picked from the picture's own colours (median cut over a sample)
  function ownPalette(d, n) {
    const px = []; for (let i = 0; i < d.length; i += 4 * 7) if (d[i + 3] > 16) px.push([d[i], d[i + 1], d[i + 2]]);
    if (!px.length) return [[0, 0, 0], [255, 255, 255]];
    let boxes = [px];
    while (boxes.length < n) {
      let bi = -1, bc = -1, br = -1; boxes.forEach((b, i) => { if (b.length < 2) return; for (let c = 0; c < 3; c++) { let lo = 255, hi = 0; for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; } if (hi - lo > br) { br = hi - lo; bi = i; bc = c; } } });
      if (bi < 0) break; const b = boxes[bi].sort((p, q) => p[bc] - q[bc]), h = b.length >> 1; boxes.splice(bi, 1, b.slice(0, h), b.slice(h));
    }
    return boxes.map(b => [0, 1, 2].map(c => Math.round(b.reduce((s, p) => s + p[c], 0) / b.length)));
  }
  const nearest = (P, r, g, b) => { let bi = 0, bd = Infinity; for (let i = 0; i < P.length; i++) { const p = P[i], d = (p[0] - r) ** 2 * .3 + (p[1] - g) ** 2 * .59 + (p[2] - b) ** 2 * .11; if (d < bd) { bd = d; bi = i; } } return P[bi]; };
  // A: the sheet; RG: the part of it to change; BOX: the layer's box on the sheet (the pattern's origin); K: sheet
  // pixels to the layer's own
  function apply(A, rg, o, box, k) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const img = A.c.getImageData(rg.x, rg.y, rg.w, rg.h), D = img.data, W = rg.w, H = rg.h;
    const P = PAL[o.dtPal] ? PAL[o.dtPal].map(hex) : ownPalette(D, o.dtPal === 'own16' ? 16 : 8);
    const px = Math.max(1, +o.dtPix * k), ox = box.x - rg.x, oy = box.y - rg.y;
    // the picture in dots PX across, each dot the average under it, on a grid fixed to the layer
    const gx0 = Math.floor((0 - ox) / px), gy0 = Math.floor((0 - oy) / px), gw = Math.ceil((W - ox) / px) - gx0 + 1, gh = Math.ceil((H - oy) / px) - gy0 + 1;
    const C = new Float32Array(gw * gh * 3), N = new Float32Array(gw * gh);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = (y * W + x) * 4; if (!D[j + 3]) continue; const cx = Math.floor((x - ox) / px) - gx0, cy = Math.floor((y - oy) / px) - gy0, c = cy * gw + cx;
      C[c * 3] += D[j]; C[c * 3 + 1] += D[j + 1]; C[c * 3 + 2] += D[j + 2]; N[c]++; }
    for (let c = 0; c < gw * gh; c++) if (N[c]) { C[c * 3] /= N[c]; C[c * 3 + 1] /= N[c]; C[c * 3 + 2] /= N[c]; }
    // each dot's colour from the palette: the ordered pattern nudges it before the nearest is taken, or the error is
    // passed on to the dots to the right and below (Floyd and Steinberg's shares)
    const out = new Uint8ClampedArray(gw * gh * 3), spread = 255 / Math.max(1, Math.cbrt(P.length) * 1.4);
    for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
      const c = cy * gw + cx; if (!N[c]) continue;
      let r = C[c * 3], g = C[c * 3 + 1], b = C[c * 3 + 2];
      if (o.dtKind === 'bayer') { const t = BAYER[((cy + gy0) % 8 + 8) % 8][((cx + gx0) % 8 + 8) % 8] * spread; r += t; g += t; b += t; }
      const q = nearest(P, r, g, b); out[c * 3] = q[0]; out[c * 3 + 1] = q[1]; out[c * 3 + 2] = q[2];
      if (o.dtKind === 'diffuse') { const er = r - q[0], eg = g - q[1], eb = b - q[2];
        for (const [dx, dy, w] of [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]]) { const X = cx + dx, Y = cy + dy; if (X < 0 || X >= gw || Y >= gh) continue; const n = Y * gw + X; if (!N[n]) continue; C[n * 3] += er * w; C[n * 3 + 1] += eg * w; C[n * 3 + 2] += eb * w; } }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = (y * W + x) * 4; if (!D[j + 3]) continue; const c = (Math.floor((y - oy) / px) - gy0) * gw + Math.floor((x - ox) / px) - gx0;
      if (!N[c]) continue; D[j] = out[c * 3]; D[j + 1] = out[c * 3 + 1]; D[j + 2] = out[c * 3 + 2]; }
    A.c.putImageData(img, rg.x, rg.y);
  }
  Object.assign(LIVE.ops, {
    dither: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('dtKind')) throw new Error(`${L.name} cannot take a dither`);
      const kind = a.pattern === 'off' ? '' : a.pattern; if (kind != null && !FRAME_CHOICES.dtKind.some(c => c[0] === kind)) throw new Error('pattern is bayer, diffuse or off');
      if (a.colours != null && !FRAME_CHOICES.dtPal.some(c => c[0] === a.colours)) throw new Error(`colours is ${FRAME_CHOICES.dtPal.map(c => c[0]).join(', ')}`);
      if (a.pixel != null && !(+a.pixel >= 1 && +a.pixel <= 64)) throw new Error('pixel is 1 to 64 px');
      if (kind != null) setProp(L, 'dtKind', kind); if (a.colours != null) setProp(L, 'dtPal', a.colours); if (a.pixel != null) setProp(L, 'dtPix', +a.pixel);
      refresh(); return { ok: true, message: on(L.p) ? `${L.name}: dithered (${FRAME_CHOICES.dtKind.find(c => c[0] === L.p.dtKind)[1].toLowerCase()}) to ${FRAME_CHOICES.dtPal.find(c => c[0] === L.p.dtPal)[1].toLowerCase()}, ${L.p.dtPix} px dots` : `${L.name}: no dither` };
    },
  });
  return { apply, on, wants, PAL };
})();
