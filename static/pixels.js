// ---------- Painting and selecting on a picture's own pixels ----------
// A brush, an eraser and a paint bucket, and selections (a rectangle, an ellipse, a lasso, a magic wand that takes
// colours like the one clicked, and a colour range that takes them anywhere, softly) that keep paint inside them; a
// selection can be refined (fitted to hair, smoothed, moved, hardened or feathered), filled, cleared, turned inside
// out, saved under a name and brought back later, or copied to a layer of its own. Nothing is painted over the file itself: a painted picture is the file and the list of
// what was done to it (its "paint"), replayed when it is drawn, so every stroke is one step of undo and the project
// keeps one copy of the picture. Crops, healing and development stay on top of the paint. Any layer can first be
// turned into a picture of what it shows, to paint on that.
// The same tools paint a layer's mask: a picture of its own over the layer's box, white where the layer shows and
// black where it is hidden (grey in between), kept as its steps of paint like a painted picture. It works on any
// layer that draws, footage, text and 3D included, and never changes the layer itself.
const Pixels = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, r1 = v => Math.round(v * 10) / 10;
  const TOOLS = [['brush', 'Brush', 'B'], ['erase', 'Eraser', 'E'], ['bgerase', 'Background eraser', 'E twice'], ['bucket', 'Bucket', 'G'], ['gradient', 'Gradient', 'G'], ['rect', 'Rectangle', 'M'], ['ellipse', 'Ellipse', 'M'], ['lasso', 'Lasso', 'L'], ['wand', 'Wand', 'W'], ['subject', 'Subject', 'K'], ['range', 'Colour range', 'Y'], ['liquify', 'Liquify', 'Q'],
    ['clone', 'Clone', 'S'], ['heal', 'Heal', 'J'], ['redeye', 'Red eye', 'J'], ['tone', 'Light and dark', 'O'], ['focus', 'Soften, sharpen and smudge', 'R'], ['mixer', 'Mixer brush', 'B twice']];
  // brushes that work on what is already there: copy from another spot, mend it to match, lighten or darken, soften or sharpen
  const RETOUCH = new Set(['clone', 'heal', 'tone', 'focus', 'mixer']), STROKING = new Set(['brush', 'erase', 'bgerase', 'liquify', ...RETOUCH]);
  const TONE = [['dodge', 'Lighten'], ['burn', 'Darken'], ['saturate', 'More colour'], ['desaturate', 'Less colour'], ['colour', 'Paint colour'], ['original', 'Back to the original']], FOCUS = [['blur', 'Soften'], ['sharpen', 'Sharpen'], ['smudge', 'Smudge']];
  const LIQ = [['push', 'Push'], ['pucker', 'Pucker'], ['bloat', 'Bloat'], ['twirl', 'Twirl']];
  const GRAD = [['linear', 'Straight'], ['radial', 'Round']];
  // Mirror: brush and eraser strokes copied across the picture's middle as they are painted (left and right, top and
  // bottom, four ways, or turned round its middle Sides times, as a mandala), kept with the stroke
  const SYM = [['off', 'Off'], ['x', 'Left and right'], ['y', 'Top and bottom'], ['xy', 'Four ways'], ['radial', 'Round']];
  function symSets(P, sym) {
    if (!sym || !Array.isArray(sym.at)) return [P];
    const [cx, cy] = sym.at, f = (sx, sy) => P.map(q => [cx + (q[0] - cx) * sx, cy + (q[1] - cy) * sy, ...q.slice(2)]);
    if (sym.kind === 'x') return [P, f(-1, 1)];
    if (sym.kind === 'y') return [P, f(1, -1)];
    if (sym.kind === 'xy') return [P, f(-1, 1), f(1, -1), f(-1, -1)];
    if (sym.kind === 'radial') { const n = clamp(Math.round(+sym.n || 6), 2, 32), out = [];
      for (let k = 0; k < n; k++) { const a = k * 2 * Math.PI / n, co = Math.cos(a), si = Math.sin(a); out.push(P.map(q => [cx + (q[0] - cx) * co - (q[1] - cy) * si, cy + (q[0] - cx) * si + (q[1] - cy) * co, ...q.slice(2)])); }
      return out; }
    return [P];
  }
  // Perspective: guide lines running to one, two or three vanishing points over the picture, their rings dragged to move
  // them; while it is on, a brush or eraser stroke runs straight toward whichever point (or straight up, or across for
  // one point) its first move heads for, so drawn edges meet where the picture's own lines do. ⇧ draws freely
  const PERSP = [['off', 'Off'], ['1', 'One point'], ['2', 'Two point'], ['3', 'Three point']];
  const VP0 = { 1: [[.5, .42]], 2: [[.08, .42], [.92, .42]], 3: [[.08, .35], [.92, .35], [.5, 1.15]] };
  const SELECTING = new Set(['rect', 'ellipse', 'lasso', 'wand', 'subject', 'range']);
  const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
  const ready = im => !!im && (im.complete !== false) && (im.naturalWidth || im.width) > 0;
  const sizeOf = im => [im.naturalWidth || im.width, im.naturalHeight || im.height];

  // ===== replaying a picture's paint =====
  // a selection as a mask the size of the picture: white where it is selected
  function maskOf(c, op, w, h) {
    const m = canvasOf(w, h), g = m.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff';
    if (op.kind === 'rect' || op.kind === 'ellipse') {
      const [x0, y0, x1, y1] = op.box, x = Math.min(x0, x1), y = Math.min(y0, y1), bw = Math.abs(x1 - x0), bh = Math.abs(y1 - y0);
      if (op.kind === 'rect') g.fillRect(x, y, bw, bh); else { g.beginPath(); g.ellipse(x + bw / 2, y + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2); g.fill(); }
    } else if (op.kind === 'lasso') {
      const P = op.points || []; if (P.length >= 3) { g.beginPath(); g.moveTo(P[0][0], P[0][1]); for (const p of P.slice(1)) g.lineTo(p[0], p[1]); g.closePath(); g.fill(); }
    } else if (op.kind === 'wand') {
      const hit = similar(c, w, h, op.at, op.tolerance ?? 32, op.all), img = g.createImageData(w, h);
      for (let i = 0; i < hit.length; i++) if (hit[i]) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = img.data[i * 4 + 3] = 255; }
      g.putImageData(img, 0, 0);
    } else if (op.kind === 'range') {
      const img = g.createImageData(w, h); rangeInto(c.getImageData(0, 0, w, h).data, img.data, op, w, h); g.putImageData(img, 0, 0);
    } else if (op.kind === 'subject') {
      // found when it was made (subject.js) and kept with the step as a picture of its own
      const im = patchOf(op.px); if (ready(im)) g.drawImage(im, 0, 0); else WAIT = true;
    }
    if (op.feather > 0) { const f = canvasOf(w, h), fg = f.getContext('2d'); fg.filter = `blur(${op.feather}px)`; fg.drawImage(m, 0, 0); return f; }
    return m;
  }
  // the pixels whose colour is within TOL (0 to 100) of the one at AT: those joined to it, or ALL of them anywhere
  function similar(c, w, h, at, tol, all) {
    const d = c.getImageData(0, 0, w, h).data, hit = new Uint8Array(w * h), x0 = clamp(Math.round(at[0]), 0, w - 1), y0 = clamp(Math.round(at[1]), 0, h - 1);
    const i0 = (y0 * w + x0) * 4, R = d[i0], G = d[i0 + 1], B = d[i0 + 2], A = d[i0 + 3], lim = tol * 2.55;
    const near = i => { const j = i * 4; return Math.max(Math.abs(d[j] - R), Math.abs(d[j + 1] - G), Math.abs(d[j + 2] - B), Math.abs(d[j + 3] - A)) <= lim; };
    if (all) { for (let i = 0; i < w * h; i++) if (near(i)) hit[i] = 1; return hit; }
    const stack = [y0 * w + x0]; hit[stack[0]] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (n >= 0 && !hit[n] && near(n)) { hit[n] = 1; stack.push(n); }
    }
    return hit;
  }
  // ----- Colour range: every pixel of the colours asked for, anywhere in the picture, softly -----
  // The colours are those clicked (sampled from the picture as it is painted so far, or given as colours), a band of
  // hues (the reds, the yellows, and so on), the skin tones, or the highlights, midtones or shadows. A pixel is taken
  // as far as it is like them, so the edge of what is chosen fades as the colour does: a sky with its haze, a dress
  // with its folds. Fuzziness widens how far "like" reaches. Colours are compared as the eye sees them (CIE Lab).
  const CRANGES = [['sampled', 'Sampled colours'], ['reds', 'Reds'], ['yellows', 'Yellows'], ['greens', 'Greens'], ['cyans', 'Cyans'], ['blues', 'Blues'], ['magentas', 'Magentas'],
    ['skin', 'Skin tones'], ['highlights', 'Highlights'], ['midtones', 'Midtones'], ['shadows', 'Shadows'], ['focus', 'In focus']];
  const HUES = { reds: 0, yellows: 60, greens: 120, cyans: 180, blues: 240, magentas: 300 };
  const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const v = i / 255; LIN[i] = v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }
  const fLab = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  function lab(r, g, b) { const R = LIN[r], G = LIN[g], B = LIN[b];
    const x = fLab((R * .4124 + G * .3576 + B * .1805) / .95047), y = fLab(R * .2126 + G * .7152 + B * .0722), z = fLab((R * .0193 + G * .1192 + B * .9505) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  const smooth01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // the colours a sampled range is made of: each point's 3 by 3 average, then any given as #rrggbb
  function rangeColours(d, op, w, h) {
    const out = [];
    for (const q of op.at || []) { const x0 = clamp(Math.round(q[0]), 0, w - 1), y0 = clamp(Math.round(q[1]), 0, h - 1); let r = 0, g = 0, b = 0, n = 0;
      for (let y = Math.max(0, y0 - 1); y <= Math.min(h - 1, y0 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(w - 1, x0 + 1); x++) { const j = (y * w + x) * 4; r += d[j]; g += d[j + 1]; b += d[j + 2]; n++; }
      out.push(lab(Math.round(r / n), Math.round(g / n), Math.round(b / n))); }
    for (const c of op.colors || []) { const m = /^#?([0-9a-f]{6})$/i.exec(String(c)); if (m) { const v = parseInt(m[1], 16); out.push(lab(v >> 16, (v >> 8) & 255, v & 255)); } }
    return out;
  }
  function rangeInto(d, o, op, w, h) {
    const kind = op.range || 'sampled', fz = clamp(op.fuzz ?? 40, 0, 100), n = w * h;
    // the sharp parts of a photo (focusarea.js), from how blurred each edge already is
    if (kind === 'focus' && typeof FocusArea !== 'undefined') return FocusArea.into(d, o, w, h, fz);
    let weigh;
    if (kind === 'sampled') {
      const C = rangeColours(d, op, w, h); if (!C.length) return;
      const F = 4 + fz * .8, core = F * .4, memo = new Map();
      weigh = (r, g, b) => { const key = (r << 16) | (g << 8) | b; let v = memo.get(key); if (v != null) return v;
        const [L, A, B] = lab(r, g, b); let best = 1e9; for (const c of C) { const e = (L - c[0]) ** 2 + (A - c[1]) ** 2 + (B - c[2]) ** 2; if (e < best) best = e; }
        v = clamp((F - Math.sqrt(best)) / (F - core), 0, 1); if (memo.size < 1 << 20) memo.set(key, v); return v; };
    } else if (HUES[kind] != null) {
      const H0 = HUES[kind], wd = 30 + fz * .3;
      weigh = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn; if (!dl) return 0;
        let hh = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; hh *= 60; if (hh < 0) hh += 360;
        const dh = Math.min(Math.abs(hh - H0), 360 - Math.abs(hh - H0)), sat = dl / mx;
        return clamp((wd - dh) / (wd * .5), 0, 1) * smooth01(.08, .22, sat) * smooth01(.04, .12, mx / 255); };
    } else if (kind === 'skin') {
      const k = 1 + (fz - 40) / 100;
      weigh = (r, g, b) => { const cb = 128 - .168736 * r - .331264 * g + .5 * b, cr = 128 + .5 * r - .418688 * g - .081312 * b, y = (.299 * r + .587 * g + .114 * b) / 255;
        const e = Math.hypot((cb - 104) / 22, (cr - 152) / 17) / Math.max(.3, k); return clamp((1 - e) / .35, 0, 1) * smooth01(.08, .2, y); };
    } else {
      const sp = .05 + fz * .002;
      const tone = kind === 'highlights' ? y => smooth01(.5 - sp, .72, y) : kind === 'shadows' ? y => 1 - smooth01(.28, .5 + sp, y) : y => 1 - smooth01(.12, .22 + sp, Math.abs(y - .5));
      weigh = (r, g, b) => tone((.2126 * r + .7152 * g + .0722 * b) / 255);
    }
    for (let i = 0; i < n; i++) { const j = i * 4; if (!d[j + 3]) continue; const v = weigh(d[j], d[j + 1], d[j + 2]); if (v <= 0) continue;
      o[j] = o[j + 1] = o[j + 2] = 255; o[j + 3] = Math.round(v * d[j + 3]); }
  }
  // ----- Refine edge: the selection's edge made smoother, softer, harder, moved in or out, or fitted to the picture -----
  // Smooth rounds off a jagged edge; Edge follows the picture's own edges within that many pixels, so hair and fur
  // come out strand by strand (by colour, against what is surely in and surely out nearby); Shift edge moves it out or in by pixels,
  // measured as true distance; Contrast hardens a soft edge; Feather softens it.
  const REFINE = ['smooth', 'edge', 'shift', 'contrast', 'feather'];
  function blurArr(A, w, h, r) {
    const c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }), img = g.createImageData(w, h);
    for (let i = 0; i < A.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = Math.round(A[i] * 255); }
    g.putImageData(img, 0, 0); const o = canvasOf(w, h), og = o.getContext('2d', { willReadFrequently: true }); og.filter = `blur(${r}px)`; og.drawImage(c, 0, 0);
    const d = og.getImageData(0, 0, w, h).data, B = new Float32Array(A.length); for (let i = 0; i < B.length; i++) B[i] = d[i * 4 + 3] / 255; return B;
  }
  // squared distance to the nearest set pixel, exact (Felzenszwalb and Huttenlocher), a row pass then a column pass
  function edt(on, w, h) {
    const INF = 1e20, D = new Float32Array(w * h), N = Math.max(w, h), f = new Float32Array(N), z = new Float32Array(N + 1), v = new Int32Array(N), o = new Float32Array(N);
    const pass = n => { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < n; q++) { let s; do { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k]) k--; else break; } while (k >= 0); k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
      k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; o[q] = (q - p) * (q - p) + f[p]; } };
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = on[y * w + x] ? 0 : INF; pass(w); for (let x = 0; x < w; x++) D[y * w + x] = o[x]; }
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = D[y * w + x]; pass(h); for (let y = 0; y < h; y++) D[y * w + x] = o[y]; }
    return D;
  }
  // the selection fitted to the picture: within EDGE pixels of its edge, each pixel is taken as far as its colour is
  // that of what is selected near it rather than of what is not (each found by averaging the sure parts round it), so
  // strands of hair against a sky come out one by one; where the two colours are alike it keeps the edge it had
  function matte(A, d, w, h, r) {
    const n = w * h, inn = new Uint8Array(n), out = new Uint8Array(n); for (let i = 0; i < n; i++) { if (A[i] >= .5) inn[i] = 1; else out[i] = 1; }
    const dOut = edt(out, w, h), dIn = edt(inn, w, h), side = new Int8Array(n);   // 1 sure, -1 surely not, 0 to work out
    for (let i = 0; i < n; i++) { const sd = inn[i] ? Math.sqrt(dOut[i]) - .5 : .5 - Math.sqrt(dIn[i]); side[i] = sd > r ? 1 : sd < -r ? -1 : 0; }
    const near = want => { const c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }), img = g.createImageData(w, h);
      for (let i = 0; i < n; i++) if (side[i] === want) { const j = i * 4; img.data[j] = d[j]; img.data[j + 1] = d[j + 1]; img.data[j + 2] = d[j + 2]; img.data[j + 3] = 255; }
      g.putImageData(img, 0, 0); const o = canvasOf(w, h), og = o.getContext('2d', { willReadFrequently: true }); og.filter = `blur(${r}px)`; og.drawImage(c, 0, 0); return og.getImageData(0, 0, w, h).data; };
    const F = near(1), B = near(-1), M = new Float32Array(n), lim = 48 * 48;
    for (let i = 0; i < n; i++) {
      if (side[i]) { M[i] = side[i] > 0 ? 1 : 0; continue; }
      const j = i * 4; if (F[j + 3] < 3 || B[j + 3] < 3) { M[i] = A[i]; continue; }
      const fr = F[j] - B[j], fg = F[j + 1] - B[j + 1], fb = F[j + 2] - B[j + 2], den = fr * fr + fg * fg + fb * fb;
      const al = clamp(((d[j] - B[j]) * fr + (d[j + 1] - B[j + 1]) * fg + (d[j + 2] - B[j + 2]) * fb) / Math.max(1, den), 0, 1), conf = clamp(den / lim, 0, 1);
      M[i] = conf * al + (1 - conf) * A[i];
    }
    return M;
  }
  function refine(c, op, sel, w, h) {
    if (!sel) return sel;
    let A = new Float32Array(w * h); { const d = sel.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data; for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3] / 255; }
    const sm = clamp(+op.smooth || 0, 0, 100), ed = clamp(+op.edge || 0, 0, 100), sh = clamp(+op.shift || 0, -200, 200), ct = clamp(+op.contrast || 0, 0, 100), fe = clamp(+op.feather || 0, 0, 250);
    if (sm > 0) { A = blurArr(A, w, h, sm); const k = Math.max(1, sm * 1.2); for (let i = 0; i < A.length; i++) A[i] = clamp((A[i] - .5) * k + .5, 0, 1); }
    if (sh) { const inn = new Uint8Array(A.length), out = new Uint8Array(A.length); for (let i = 0; i < A.length; i++) { if (A[i] >= .5) inn[i] = 1; else out[i] = 1; }
      const dOut = edt(out, w, h), dIn = edt(inn, w, h);
      for (let i = 0; i < A.length; i++) { const sd = inn[i] ? Math.sqrt(dOut[i]) - .5 : .5 - Math.sqrt(dIn[i]); A[i] = clamp(.5 + sd + sh, 0, 1); } }
    if (ed > 0) A = matte(A, c.getImageData(0, 0, w, h).data, w, h, Math.max(1, Math.round(ed)));
    if (ct > 0) { const k = 1 + ct / 12.5; for (let i = 0; i < A.length; i++) A[i] = clamp((A[i] - .5) * k + .5, 0, 1); }
    if (fe > 0) A = blurArr(A, w, h, fe);
    const o = canvasOf(w, h), g = o.getContext('2d'), img = g.createImageData(w, h);
    for (let i = 0; i < A.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = Math.round(A[i] * 255); }
    g.putImageData(img, 0, 0); return o;
  }
  const invert = (m, w, h) => { const o = canvasOf(w, h), g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-out'; g.drawImage(m, 0, 0); return o; };
  // a brush tip: a disc, hard to HARD (0 to 1) of its radius and fading out past that
  function tip(size, hard, color) {
    const r = Math.max(.5, size / 2), n = Math.ceil(r * 2) + 2, t = canvasOf(n, n), g = t.getContext('2d'), gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, r);
    gr.addColorStop(0, color); gr.addColorStop(clamp(hard, 0, .999), color); gr.addColorStop(1, color.length === 7 ? color + '00' : 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(n / 2, n / 2, r, 0, Math.PI * 2); g.fill(); return t;
  }
  // a stroke of stamps along POINTS, on a sheet of its own (so its opacity is the stroke's, not each stamp's)
  // A point may carry a third number, how hard a pen pressed there (0 to 1): the stamps there are that much of the
  // brush's size (a tenth at the lightest touch), the stamps between two points eased from one to the other.
  const PRESS_MIN = .1, wide = p => PRESS_MIN + (1 - PRESS_MIN) * clamp(p, 0, 1);
  // ----- brush tips: Round (the plain disc), Pencil and Chalk (dragged over a paper grain, Chalk with a broken edge),
  // Spray (a mist of dots) and Marker (a flat chisel held at 45°, thin one way and wide the other). Everything random
  // in them is worked out from where the paint lands, so a stroke replays exactly the same.
  const TIPS = [['round', 'Round'], ['pencil', 'Pencil'], ['chalk', 'Chalk'], ['spray', 'Spray'], ['marker', 'Marker']];
  // with brushes of the user's own (brushes.js: window.BRUSH_TIPS gives list() and get(value) for each)
  const allTips = () => [...TIPS, ...(window.BRUSH_TIPS?.list() || [])];
  // a stroke with an own brush keeps the brush's settings as they were, so changing them later leaves it as painted
  const withBand = op => tool && tool.band && tool.band !== 'whole' && op && BANDED.has(op.do) && !op.band && !onMask() ? { ...op, band: tool.band, bandSize: Math.round(tool.bandSize || 6) } : op;
  const fixOp = op => { if (op && typeof op.tip === 'string' && op.tip.startsWith('b:') && !op.bs && window.BRUSH_TIPS?.settings) { const b = window.BRUSH_TIPS.settings(op.tip); if (b) op.bs = b; } return op; };
  const hash3 = (a, b, c) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2246822519)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const rngAt = (x, y, i) => { let s = hash3(Math.round(x * 8), Math.round(y * 8), i) * 4294967296 >>> 0 || 1; return () => (s = Math.imul(s ^ (s >>> 15), 2246822519) ^ (s + 0x9e3779b9), ((s >>> 0) % 1000003) / 1000003); };
  // the paper: a tile of grain, its see-through-ness how much paint the bumps take (Pencil catches more of it than Chalk)
  const GRAIN = {};
  function grainOf(kind) {
    if (GRAIN[kind]) return GRAIN[kind];
    const N = 256, c = canvasOf(N, N), g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
    // value noise on a wrapping lattice, two sizes of tooth
    const lat = (s, period) => { const L = new Float32Array(period * period); for (let i = 0; i < L.length; i++) L[i] = hash3(i, period, s); return L; };
    const oct = kind === 'chalk' ? [[lat(1, 32), 32, .6], [lat(2, 64), 64, .4]] : [[lat(3, 64), 64, .5], [lat(4, 128), 128, .5]];   // pencil's tooth is finer
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0; for (const [L, P, wgt] of oct) { const fx = x * P / N, fy = y * P / N, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const at = (a, b) => L[((b + P) % P) * P + ((a + P) % P)]; v += wgt * ((at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) + (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy); }
      const a = kind === 'chalk' ? clamp((v - .36) / .22, 0, 1) : clamp(.15 + (v - .3) * 1.8, 0, 1);
      const j = (y * N + x) * 4; d[j] = d[j + 1] = d[j + 2] = 255; d[j + 3] = Math.round(a * 255);
    }
    g.putImageData(img, 0, 0); return GRAIN[kind] = c;
  }
  // a chisel: an oval three times as wide as it is thick, turned 45°
  function chisel(size, color) {
    const r = Math.max(.5, size / 2), n = Math.ceil(r * 2) + 2, t = canvasOf(n, n), g = t.getContext('2d');
    g.translate(n / 2, n / 2); g.rotate(-Math.PI / 4); g.scale(1, .3); g.fillStyle = color; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); return t;
  }
  // a chalk tip: a disc whose edge is broken, one of a few
  function roughTip(size, color, v) {
    const r = Math.max(.5, size / 2), n = Math.ceil(r * 2) + 2, t = canvasOf(n, n), g = t.getContext('2d'), K = 28;
    g.fillStyle = color; g.beginPath();
    for (let k = 0; k <= K; k++) { const a = k / K * Math.PI * 2, rr = r * (.72 + .28 * hash3(k % K, v, 7)); k ? g.lineTo(n / 2 + Math.cos(a) * rr, n / 2 + Math.sin(a) * rr) : g.moveTo(n / 2 + Math.cos(a) * rr, n / 2 + Math.sin(a) * rr); }
    g.fill(); return t;
  }
  function strokeSheet(op, w, h) {
    const s = canvasOf(w, h), g = s.getContext('2d'), size = Math.max(1, op.size || 20), hard = (op.hardness ?? 80) / 100, col = op.do === 'erase' ? '#000000' : op.color || '#000000';
    let P = op.points || []; const pressed = P.some(q => q.length > 2), tips = new Map(), kind = allTips().some(([k]) => k === op.tip) ? op.tip : 'round';
    // a brush of the user's own: its picture stamped along, spaced, turned, scattered and sized as it says
    const own = window.BRUSH_TIPS?.get(kind, op.bs) || null;
    // a point with no pressure in a pressed stroke takes the one before it
    if (pressed) { let last = P.find(q => q.length > 2)[2]; P = P.map(q => q.length > 2 ? (last = q[2], q) : [q[0], q[1], last]); }
    const make = (k, v) => own ? own.tip(k, col) : kind === 'marker' ? chisel(k, col) : kind === 'chalk' ? roughTip(k, col, v) : tip(k, kind === 'pencil' ? .92 : hard, col);
    const tipOf = (sz, v = 0) => { const k = Math.max(1, Math.round(sz * 2) / 2), key = k + ':' + v; let t = tips.get(key); if (!t) { t = make(k, v); tips.set(key, t); } return t; };
    let stamp = 0;
    const put = (x, y, pr, dir = 0) => {
      let sz = pressed ? size * wide(pr) : size; stamp++;
      if (own) {
        const rnd = rngAt(x, y, stamp); sz *= 1 - own.jitter * rnd(); const a = rnd() * Math.PI * 2, d = own.scatter * size * rnd();
        const T = tipOf(sz), ang = (own.angle || 0) * Math.PI / 180 + (own.follow ? dir : 0) + (own.spin ? (rnd() - .5) * 2 * own.spin * Math.PI / 180 : 0);
        g.save(); g.translate(x + Math.cos(a) * d, y + Math.sin(a) * d); g.rotate(ang); g.drawImage(T, -T.width / 2, -T.height / 2); g.restore(); return;
      }
      if (kind === 'spray') {
        // a mist: dots spread over the brush, more of them towards its middle
        const rnd = rngAt(x, y, stamp), R = sz / 2, dots = Math.round(6 + sz * .6), dr = Math.max(.5, sz * .022);
        g.fillStyle = col; g.beginPath();
        for (let i = 0; i < dots; i++) { const a = rnd() * Math.PI * 2, rr = R * Math.pow(rnd(), .75), px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; g.moveTo(px + dr, py); g.arc(px, py, dr * (.6 + rnd() * .8), 0, Math.PI * 2); }
        g.fill(); return;
      }
      const T = tipOf(sz, kind === 'chalk' ? Math.floor(hash3(Math.round(x), Math.round(y), 3) * 4) : 0); g.drawImage(T, x - T.width / 2, y - T.height / 2);
    };
    // the stroke, and its mirror copies, on the one sheet (so where they cross is one stroke, not two)
    for (const Q of symSets(P, op.sym)) {
      if (Q.length) put(Q[0][0], Q[0][1], Q[0][2] ?? 1, Q.length > 1 ? Math.atan2(Q[1][1] - Q[0][1], Q[1][0] - Q[0][0]) : 0);
      // an own brush is spaced along the line as it says, the rest close enough to read as one line
      let left = 0;
      for (let i = 1; i < Q.length; i++) {
        const [ax, ay, ap = 1] = Q[i - 1], [bx, by, bp = 1] = Q[i], L = Math.hypot(bx - ax, by - ay), dir = Math.atan2(by - ay, bx - ax);
        const step = Math.max(1, (pressed ? size * wide(Math.min(ap, bp)) : size) * (own ? own.spacing : kind === 'spray' ? .25 : kind === 'chalk' ? .16 : .12));
        if (own) { let t = step - left; for (; t <= L; t += step) { const f = t / L; put(ax + (bx - ax) * f, ay + (by - ay) * f, ap + (bp - ap) * f, dir); } left = L - (t - step); continue; }
        const n = Math.floor(L / step);
        for (let k = 1; k <= n; k++) put(ax + (bx - ax) * k / n, ay + (by - ay) * k / n, ap + (bp - ap) * k / n, dir);
      }
    }
    // pencil and chalk: only the paper's bumps take the paint
    if (kind === 'pencil' || kind === 'chalk') { g.globalCompositeOperation = 'destination-in'; g.fillStyle = g.createPattern(grainOf(kind), 'repeat'); g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }
    return s;
  }
  // a sheet laid onto the picture, inside the selection when there is one
  function lay(c, sheet, sel, alpha, op) {
    if (sel) { const g = sheet.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.drawImage(sel, 0, 0); g.globalCompositeOperation = 'source-over'; }
    c.save(); c.globalAlpha = clamp(alpha, 0, 1); c.globalCompositeOperation = op; c.drawImage(sheet, 0, 0); c.restore();
  }
  // the patch tool: what is selected filled with the picture FROM away ([dx, dy]), its texture kept and its light and
  // colour bent to meet what is round the selection, as a membrane: the difference along the edge spread smoothly over
  // the inside (worked small first, then settled at full size), so no edge shows where it was put
  function patch(c, op, sel, w, h) {
    if (!sel || !Array.isArray(op.from)) return; const [dx, dy] = op.from.map(v => Math.round(+v || 0)); if (!dx && !dy) return;
    const SA = sel.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (SA[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return; x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(w - 1, x1 + 2); y1 = Math.min(h - 1, y1 + 2);
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, T = c.getImageData(x0, y0, bw, bh), Sx = canvasOf(bw, bh), sg = Sx.getContext('2d', { willReadFrequently: true });
    sg.drawImage(c.canvas, -(x0 + dx), -(y0 + dy)); const Sd = sg.getImageData(0, 0, bw, bh).data, D = T.data, n = bw * bh;
    const inside = new Uint8Array(n), A = new Float32Array(n); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const a = SA[((y + y0) * w + x + x0) * 4 + 3] / 255; A[y * bw + x] = a; if (a > .02) inside[y * bw + x] = 1; }
    for (let q = 0; q < 3; q++) {
      // the membrane: zero laplacian inside, the target minus the source on the ring round it
      const solve = (W, H, inn, bnd, init) => { const m = init || new Float32Array(W * H); for (let i = 0; i < W * H; i++) if (!inn[i]) m[i] = bnd[i];
        const it = Math.min(400, 2 * Math.max(W, H) + 20); for (let k = 0; k < it; k++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!inn[i]) continue;
          let s = 0, c2 = 0; if (x > 0) { s += m[i - 1]; c2++; } if (x < W - 1) { s += m[i + 1]; c2++; } if (y > 0) { s += m[i - W]; c2++; } if (y < H - 1) { s += m[i + W]; c2++; } if (c2) m[i] += 1.9 * (s / c2 - m[i]); }
        return m; };
      const bnd = new Float32Array(n); for (let i = 0; i < n; i++) bnd[i] = D[i * 4 + q] - Sd[i * 4 + q];
      // a quarter size first, its answer the start at full size
      const k = 4, W2 = Math.max(1, Math.ceil(bw / k)), H2 = Math.max(1, Math.ceil(bh / k)), inn2 = new Uint8Array(W2 * H2), b2 = new Float32Array(W2 * H2), cnt = new Float32Array(W2 * H2);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const j = Math.floor(y / k) * W2 + Math.floor(x / k), i = y * bw + x; if (inside[i]) inn2[j] = 1; else { b2[j] += bnd[i]; cnt[j]++; } }
      for (let j = 0; j < b2.length; j++) { if (cnt[j]) { b2[j] /= cnt[j]; if (cnt[j] > 2) inn2[j] = 0; } }
      const m2 = solve(W2, H2, inn2, b2), init = new Float32Array(n);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) init[y * bw + x] = m2[Math.min(H2 - 1, Math.floor(y / k)) * W2 + Math.min(W2 - 1, Math.floor(x / k))];
      const m = (() => { const mm = init; for (let i = 0; i < n; i++) if (!inside[i]) mm[i] = bnd[i]; const W = bw, H = bh; for (let it = 0; it < 80; it++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!inside[i]) continue;
        let s = 0, c2 = 0; if (x > 0) { s += mm[i - 1]; c2++; } if (x < W - 1) { s += mm[i + 1]; c2++; } if (y > 0) { s += mm[i - W]; c2++; } if (y < H - 1) { s += mm[i + W]; c2++; } if (c2) mm[i] += 1.9 * (s / c2 - mm[i]); } return mm; })();
      for (let i = 0; i < n; i++) if (inside[i]) { const v = Sd[i * 4 + q] + m[i], a = A[i]; D[i * 4 + q] = Math.max(0, Math.min(255, Math.round(D[i * 4 + q] * (1 - a) + v * a))); }
    }
    c.putImageData(T, x0, y0);
  }
  // the background eraser: under the brush, only the colour that was under its middle as the stroke began (or, with
  // Sample as it goes, wherever the middle is) is erased, within Tolerance, and only where it touches the middle
  // without crossing other colours (Joined), so a stroke along a person's edge takes the sky and leaves the hair. Pixels
  // that are partly that colour keep the rest, with the background's colour taken out of them, so no fringe is left
  function bgErase(c, op, sel, w, h) {
    const P = (op.points || []).filter(q => Number.isFinite(q[0]) && Number.isFinite(q[1])); if (!P.length) return;
    const R = Math.max(1, (op.size || 40) / 2), hard = Math.max(0, Math.min(1, (op.hardness ?? 80) / 100)), tol = Math.max(1, (op.tolerance ?? 32) / 100 * 160), any = op.join === 'any';
    const x0 = Math.max(0, Math.floor(Math.min(...P.map(q => q[0])) - R - 1)), y0 = Math.max(0, Math.floor(Math.min(...P.map(q => q[1])) - R - 1));
    const x1 = Math.min(w, Math.ceil(Math.max(...P.map(q => q[0])) + R + 1)), y1 = Math.min(h, Math.ceil(Math.max(...P.map(q => q[1])) + R + 1)), bw = x1 - x0, bh = y1 - y0; if (bw <= 0 || bh <= 0) return;
    const img = c.getImageData(x0, y0, bw, bh), d = img.data, m = new Float32Array(bw * bh);
    const SM = sel ? sel.getContext('2d').getImageData(x0, y0, bw, bh).data : null;
    const colAt = (x, y) => { let r = 0, g = 0, b = 0, n = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const xx = Math.round(x) + u - x0, yy = Math.round(y) + v - y0; if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue; const i = (yy * bw + xx) * 4; if (d[i + 3] < 8) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return n ? [r / n, g / n, b / n] : null; };
    // colour difference weighted as the eye sees it
    const diff = (i, B) => { const dr = d[i] - B[0], dg = d[i + 1] - B[1], db = d[i + 2] - B[2], rm = (d[i] + B[0]) / 2; return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db) / 3; };
    const step = Math.max(1, R * .25), stamps = [P[0]]; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step); for (let s = 1; s <= n; s++) stamps.push([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n]); }
    const once = op.sample !== 'move', B0 = colAt(P[0][0], P[0][1]); let bg = B0; const BG = new Float32Array(bw * bh * 3), seen = new Int32Array(bw * bh).fill(-1);
    stamps.forEach(([sx, sy], si) => {
      if (!once) bg = colAt(sx, sy) || bg; if (!bg) return;
      const cx = Math.round(sx) - x0, cy = Math.round(sy) - y0, r2 = R * R;
      const take = (xx, yy) => { const dx = xx + x0 + .5 - sx, dy = yy + y0 + .5 - sy, dd = dx * dx + dy * dy; if (dd > r2) return -1; const j = yy * bw + xx, i = j * 4; if (d[i + 3] < 2) return 0;
        const e = diff(i, bg), match = e <= tol ? 1 : e >= tol * 1.35 ? 0 : 1 - (e - tol) / (tol * .35); if (match <= 0) return -1;
        const rr = Math.sqrt(dd) / R, fall = rr <= hard ? 1 : Math.max(0, (1 - rr) / Math.max(1e-3, 1 - hard)); return match * fall; };
      const put = (j, v) => { if (v > m[j]) { m[j] = v; BG[j * 3] = bg[0]; BG[j * 3 + 1] = bg[1]; BG[j * 3 + 2] = bg[2]; } };
      if (any) { for (let yy = Math.max(0, Math.floor(cy - R)); yy <= Math.min(bh - 1, Math.ceil(cy + R)); yy++) for (let xx = Math.max(0, Math.floor(cx - R)); xx <= Math.min(bw - 1, Math.ceil(cx + R)); xx++) { const v = take(xx, yy); if (v > 0) put(yy * bw + xx, v); } return; }
      // joined: a fill from the middle through matching pixels, inside the brush
      if (cx < 0 || cy < 0 || cx >= bw || cy >= bh) return; const st = [cy * bw + cx]; seen[st[0]] = si;
      while (st.length) { const j = st.pop(), xx = j % bw, yy = (j - xx) / bw, v = take(xx, yy); if (v < 0) continue; if (v > 0) put(j, v);
        for (const [u, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = xx + u, Y = yy + q; if (X < 0 || Y < 0 || X >= bw || Y >= bh) continue; const k = Y * bw + X; if (seen[k] === si) continue; seen[k] = si; st.push(k); } }
    });
    const op_ = Math.max(0, Math.min(1, (op.opacity ?? 100) / 100));
    for (let j = 0; j < m.length; j++) { let v = m[j] * op_; if (!v) continue; if (SM) v *= SM[j * 4 + 3] / 255; if (!v) continue; const i = j * 4, a0 = d[i + 3] / 255, keep = 1 - v;
      // the rest of a part-background pixel, with the background's colour taken out of it
      if (keep > .02 && v < .98) for (let q = 0; q < 3; q++) d[i + q] = Math.max(0, Math.min(255, (d[i + q] - v * BG[j * 3 + q]) / keep));
      d[i + 3] = Math.round(a0 * keep * 255); }
    c.putImageData(img, x0, y0);
  }
  // Liquify: the pixels under the brush pushed along the stroke, pulled in (pucker), pushed out (bloat) or turned
  // (twirl), each stamp read from the picture as the last one left it, so strokes build up as on wet paint
  function liquify(c, op, w, h) {
    const P = op.points || []; if (!P.length) return;
    const r = Math.max(2, (op.size || 60) / 2), k = Math.max(0, Math.min(100, op.strength ?? 50)) / 100, mode = op.mode || 'push';
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const m = Math.ceil(r * 2 + 2), bx = Math.max(0, Math.floor(x0 - m)), by = Math.max(0, Math.floor(y0 - m)), bw = Math.min(w, Math.ceil(x1 + m)) - bx, bh = Math.min(h, Math.ceil(y1 + m)) - by;
    if (bw <= 0 || bh <= 0) return;
    const img = c.getImageData(bx, by, bw, bh), d = img.data, cp = new Uint8ClampedArray(d.length);
    const sample = (sx, sy, o) => {   // bilinear, from the copy, held at the box's edge
      sx = Math.max(0, Math.min(bw - 1.001, sx)); sy = Math.max(0, Math.min(bh - 1.001, sy));
      const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, a = (iy * bw + ix) * 4, b = a + 4, c2 = a + bw * 4, e = c2 + 4;
      for (let q = 0; q < 4; q++) d[o + q] = (cp[a + q] * (1 - fx) + cp[b + q] * fx) * (1 - fy) + (cp[c2 + q] * (1 - fx) + cp[e + q] * fx) * fy;
    };
    const step = Math.max(1, r * .2), stamps = [];
    stamps.push([P[0][0], P[0][1], 0, 0]);
    for (let i = 1; i < P.length; i++) { const [ax, ay] = P[i - 1], [qx, qy] = P[i], L = Math.hypot(qx - ax, qy - ay), n = Math.max(1, Math.ceil(L / step));
      for (let j = 1; j <= n; j++) stamps.push([ax + (qx - ax) * j / n, ay + (qy - ay) * j / n, (qx - ax) / n, (qy - ay) / n]); }
    for (const [cx0, cy0, dx, dy] of stamps) {
      if (mode === 'push' && !dx && !dy) continue;
      const cx = cx0 - bx, cy = cy0 - by, X0 = Math.max(0, Math.floor(cx - r)), X1 = Math.min(bw - 1, Math.ceil(cx + r)), Y0 = Math.max(0, Math.floor(cy - r)), Y1 = Math.min(bh - 1, Math.ceil(cy + r));
      // the copy reaches as far as this stamp can read
      { const g = (mode === 'push' ? Math.ceil(Math.hypot(dx, dy) * k * 1.5) : Math.ceil(r * .1)) + 2, gy0 = Math.max(0, Y0 - g), gy1 = Math.min(bh - 1, Y1 + g), gx0 = Math.max(0, X0 - g), gx1 = Math.min(bw - 1, X1 + g);
        for (let y = gy0; y <= gy1; y++) cp.set(d.subarray((y * bw + gx0) * 4, (y * bw + gx1 + 1) * 4), (y * bw + gx0) * 4); }
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        const ex = x - cx, ey = y - cy, dd = Math.hypot(ex, ey); if (dd >= r) continue;
        const f = (1 - (dd / r) ** 2) ** 2; let sx, sy;
        if (mode === 'push') { sx = x - dx * k * f * 1.5; sy = y - dy * k * f * 1.5; }
        else if (mode === 'pucker') { const z = 1 + .08 * k * f; sx = cx + ex * z; sy = cy + ey * z; }
        else if (mode === 'bloat') { const z = 1 - .08 * k * f; sx = cx + ex * z; sy = cy + ey * z; }
        else { const a = .06 * k * f, co = Math.cos(a), si = Math.sin(a); sx = cx + ex * co - ey * si; sy = cy + ex * si + ey * co; }
        sample(sx, sy, (y * bw + x) * 4);
      }
    }
    c.putImageData(img, bx, by);
  }
  // Smudge: the colour under the brush where the stroke starts picked up and dragged along it, as a finger through wet
  // paint: each stamp lays what the brush carries over what is under it (Strength: how far it carries before it runs
  // out), then the brush takes on a little of what it passed over. Worked on light-weighted colour, so a clear edge
  // smears as clear and never as a dark fringe.
  // Mixer brush: paint that mixes with the paint already there, as a loaded brush through wet paint. The brush holds
  // its colour (Load: how much, so how far it goes before it runs out) and picks up what it passes over (Wet: how
  // much), and each stamp lays what it holds, the two mixed. Dry and fully loaded it paints as the brush does; with
  // no load it only moves the colours that are there, as Smudge.
  function mixer(c, op, sel, w, h) {
    const P = op.points || []; if (!P.length) return;
    const size = Math.max(2, op.size || 30), r = size / 2, wet = Math.max(0, Math.min(100, op.wet ?? 50)) / 100, load = Math.max(0, Math.min(100, op.load ?? 50)) / 100, n = Math.ceil(r) * 2 + 1, half = n >> 1;
    const hx = String(resolveColor(op.color || '#000000') || '#000000').replace('#', ''), pc = [0, 2, 4].map(k => parseInt(hx.length === 3 ? hx[k / 2] + hx[k / 2] : hx.slice(k, k + 2), 16) || 0), paint = [pc[0], pc[1], pc[2], 255];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const bx = Math.max(0, Math.floor(x0 - r - 2)), by = Math.max(0, Math.floor(y0 - r - 2)), bw = Math.min(w, Math.ceil(x1 + r + 2)) - bx, bh = Math.min(h, Math.ceil(y1 + r + 2)) - by;
    if (bw <= 0 || bh <= 0) return;
    const img = c.getImageData(bx, by, bw, bh), d = img.data, F = new Float32Array(bw * bh * 4);
    // light-weighted colour, so mixing never makes a dark fringe
    for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; F[i] = d[i] * a; F[i + 1] = d[i + 1] * a; F[i + 2] = d[i + 2] * a; F[i + 3] = d[i + 3]; }
    const carry = new Float32Array(n * n * 4);
    const step = Math.max(.75, r * .12), stamps = [[P[0][0], P[0][1]]];
    for (let i = 1; i < P.length; i++) { const [ax, ay] = P[i - 1], [qx, qy] = P[i], L = Math.hypot(qx - ax, qy - ay), m = Math.max(1, Math.ceil(L / step)); for (let j = 1; j <= m; j++) stamps.push([ax + (qx - ax) * j / m, ay + (qy - ay) * j / m]); }
    // by distance moved: how much a stamp lays down, how much of what it passes it picks up, and how its paint runs out
    const put = 1 - .5 ** (step / (r * .12)), pick = 1 - .5 ** (step / (size * (.06 + .9 * (1 - wet)))), runs = .5 ** (step / (size * (.6 + 30 * load * load)));
    let held = load;
    // the brush starts holding its paint, mixed with what is under its first stamp as much as it is wet
    { const cx = stamps[0][0] - bx, cy = stamps[0][1] - by; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = Math.max(0, Math.min(bw - 1, Math.round(cx + i - half))), y = Math.max(0, Math.min(bh - 1, Math.round(cy + j - half))), o = (y * bw + x) * 4, cb = (j * n + i) * 4;
      for (let z = 0; z < 4; z++) carry[cb + z] = F[o + z]; } }
    for (const [px, py] of stamps) {
      const cx = px - bx, cy = py - by, ox = Math.round(cx) - half, oy = Math.round(cy) - half, fx = cx - Math.round(cx), fy = cy - Math.round(cy);
      for (let j = 0; j < n; j++) { const y = oy + j; if (y < 0 || y >= bh) continue;
        for (let i = 0; i < n; i++) { const x = ox + i; if (x < 0 || x >= bw) continue;
          const q = Math.hypot(i - half - fx, j - half - fy) / r; if (q >= 1) continue; const f = (1 - q * q) ** 2, o = (y * bw + x) * 4, cb = (j * n + i) * 4, t = put * f, kk = pick * f;
          for (let z = 0; z < 4; z++) { const under = F[o + z], lay = paint[z] * held + carry[cb + z] * (1 - held); F[o + z] = under + (lay - under) * t; carry[cb + z] += (under - carry[cb + z]) * kk; }
        } }
      held *= runs;
    }
    for (let i = 0; i < d.length; i += 4) { const a = F[i + 3]; d[i + 3] = a; if (a > .5) { const s2 = 255 / a; d[i] = F[i] * s2; d[i + 1] = F[i + 1] * s2; d[i + 2] = F[i + 2] * s2; } }
    if (!sel) { c.putImageData(img, bx, by); return; }
    const E = canvasOf(w, h); E.getContext('2d').putImageData(img, bx, by);
    const M = canvasOf(w, h), mg = M.getContext('2d'); mg.drawImage(sel, 0, 0); mg.globalCompositeOperation = 'source-in'; mg.drawImage(E, 0, 0);
    c.save(); c.beginPath(); c.rect(bx, by, bw, bh); c.clip(); c.globalCompositeOperation = 'destination-out'; c.drawImage(sel, 0, 0); c.globalCompositeOperation = 'source-over'; c.drawImage(M, 0, 0); c.restore();
  }
  function smudge(c, op, sel, w, h) {
    const P = op.points || []; if (P.length < 2) return;
    const size = Math.max(4, op.size || 40), r = size / 2, sv = Math.max(0, Math.min(100, op.strength ?? 50)) / 100, n = Math.ceil(r) * 2 + 1;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const bx = Math.max(0, Math.floor(x0 - r - 2)), by = Math.max(0, Math.floor(y0 - r - 2)), bw = Math.min(w, Math.ceil(x1 + r + 2)) - bx, bh = Math.min(h, Math.ceil(y1 + r + 2)) - by;
    if (bw <= 0 || bh <= 0) return;
    const img = c.getImageData(bx, by, bw, bh), d = img.data, F = new Float32Array(bw * bh * 4);
    for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; F[i] = d[i] * a; F[i + 1] = d[i + 1] * a; F[i + 2] = d[i + 2] * a; F[i + 3] = d[i + 3]; }
    const fall = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = Math.hypot(i - (n >> 1), j - (n >> 1)) / r; fall[j * n + i] = q >= 1 ? 0 : (1 - q * q) ** 2; }
    const carry = new Float32Array(n * n * 4); let have = false;
    // bilinear read of the working colour, held at the box's edge
    const read = (sx, sy, o) => { sx = Math.max(0, Math.min(bw - 1.001, sx)); sy = Math.max(0, Math.min(bh - 1.001, sy)); const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, a = (iy * bw + ix) * 4, b = a + 4, c2 = a + bw * 4, e = c2 + 4;
      for (let q = 0; q < 4; q++) carry[o + q] = (F[a + q] * (1 - fx) + F[b + q] * fx) * (1 - fy) + (F[c2 + q] * (1 - fx) + F[e + q] * fx) * fy; };
    const step = Math.max(.75, r * .12), stamps = [[P[0][0], P[0][1]]];
    // how far the brush carries what it picked up before half of it is gone, and how much it lays down for each
    // stamp, both by distance moved, so a quick stroke and a slow one smear the same
    const H = size * (.08 + 1.2 * sv * sv), keep = .5 ** (step / H), put = 1 - .5 ** (step / (r * .5));
    for (let i = 1; i < P.length; i++) { const [ax, ay] = P[i - 1], [qx, qy] = P[i], L = Math.hypot(qx - ax, qy - ay), m = Math.max(1, Math.ceil(L / step)); for (let j = 1; j <= m; j++) stamps.push([ax + (qx - ax) * j / m, ay + (qy - ay) * j / m]); }
    const half = n >> 1;
    for (const [px, py] of stamps) {
      const cx = px - bx, cy = py - by;
      if (!have) { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) read(cx + i - half, cy + j - half, (j * n + i) * 4); have = true; continue; }
      const ox = Math.round(cx) - half, oy = Math.round(cy) - half, fx = cx - Math.round(cx), fy = cy - Math.round(cy);
      for (let j = 0; j < n; j++) { const y = oy + j; if (y < 0 || y >= bh) continue;
        for (let i = 0; i < n; i++) { const x = ox + i; if (x < 0 || x >= bw) continue;
          // the falloff at this pixel's place in the brush (the brush sits between pixels)
          const q = Math.hypot(i - half - fx, j - half - fy) / r; if (q >= 1) continue; const f = (1 - q * q) ** 2, t = put * f, o = (y * bw + x) * 4, cb = (j * n + i) * 4, kk = 1 - (1 - keep) * f;
          for (let z = 0; z < 4; z++) { const under = F[o + z]; F[o + z] = under + (carry[cb + z] - under) * t; carry[cb + z] = carry[cb + z] * kk + under * (1 - kk); }
        } }
    }
    for (let i = 0; i < d.length; i += 4) { const a = F[i + 3]; d[i + 3] = a; if (a > .5) { const s = 255 / a; d[i] = F[i] * s; d[i + 1] = F[i + 1] * s; d[i + 2] = F[i + 2] * s; } }
    if (!sel) { c.putImageData(img, bx, by); return; }
    // inside a selection: the smear laid on through it
    const E = canvasOf(w, h); E.getContext('2d').putImageData(img, bx, by);
    const g = c; g.save(); g.globalCompositeOperation = 'destination-out'; const cut = canvasOf(w, h), cg = cut.getContext('2d'); cg.fillRect(bx, by, bw, bh); cg.globalCompositeOperation = 'destination-in'; cg.drawImage(sel, 0, 0); g.drawImage(cut, 0, 0); g.restore();
    lay(c, E, sel, 1, 'source-over');
  }
  // Clone, Heal, Light and dark, Soften and sharpen: what the stroke does, worked out in the box round it and laid on
  // through the stroke itself. Clone copies from FROM away (the source minus where it lands); Heal copies the same and
  // then takes on the colour and light of what is round the stroke, so a spot or a crease goes and the skin stays.
  let BASE_NOW = null;   // the unpainted picture under the steps being replayed, for the history brush
  const hexRGB = h => { const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(String(h)); if (!m) return [255, 0, 0]; let x = m[1]; if (x.length === 3) x = [...x].map(ch => ch + ch).join(''); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); };
  function retouch(c, op, sel, w, h) {
    const P = op.points || []; if (!P.length) return;
    const size = Math.max(1, op.size || 40), r = size / 2 + 2, k = Math.max(0, Math.min(100, op.strength ?? 50)) / 100;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const reach = op.do === 'heal' ? r * 2.5 : r + 2, bx = Math.max(0, Math.floor(x0 - reach)), by = Math.max(0, Math.floor(y0 - reach));
    const bw = Math.min(w, Math.ceil(x1 + reach)) - bx, bh = Math.min(h, Math.ceil(y1 + reach)) - by; if (bw <= 0 || bh <= 0) return;
    const soft = op.do === 'tone' || op.do === 'focus', M = strokeSheet({ ...op, do: 'brush', color: '#ffffff', hardness: soft ? 0 : op.hardness ?? 60 }, w, h);
    const E = canvasOf(w, h), g = E.getContext('2d', { willReadFrequently: true }), box = (cv, f) => { const b = canvasOf(bw, bh), bg = b.getContext('2d', { willReadFrequently: true }); if (f) bg.filter = f; bg.drawImage(cv, -bx, -by); bg.filter = 'none'; return b; };
    if (op.do === 'clone' || op.do === 'heal') {
      const [fx, fy] = op.from || [0, 0];
      g.drawImage(c.canvas, -fx, -fy);
      if (op.do === 'heal') {
        // the light and colour round the stroke, for where it lands and where it came from: each blurred with the
        // stroke itself cut out, so what is being mended never shows through
        const ring = cv => { const b = canvasOf(bw, bh), bg = b.getContext('2d'); bg.drawImage(cv, -bx, -by); bg.globalCompositeOperation = 'destination-out'; bg.drawImage(M, -bx, -by); return b; };
        const blur = `blur(${Math.max(1, r / 1.5)}px)`, soft = b => { const o = canvasOf(bw, bh), og = o.getContext('2d', { willReadFrequently: true }); og.filter = blur; og.drawImage(b, 0, 0); return o; };
        const LD = soft(ring(c.canvas)), LS = soft(ring(E));
        const d = LD.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, bw, bh).data, sd = LS.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, bw, bh).data;
        const img = g.getImageData(bx, by, bw, bh), e = img.data;
        for (let i = 0; i < e.length; i += 4) for (let q = 0; q < 3; q++) e[i + q] = e[i + q] + d[i + q] - sd[i + q];
        g.putImageData(img, bx, by);
      }
    } else if (op.do === 'tone' && op.mode === 'original') {
      // the history brush: the picture as it was before any painting, painted back where the stroke goes
      g.globalAlpha = k; g.drawImage(BASE_NOW && (BASE_NOW.naturalWidth || BASE_NOW.width) ? BASE_NOW : c.canvas, 0, 0, w, h); g.globalAlpha = 1;
    } else if (op.do === 'tone' && (op.mode === 'saturate' || op.mode === 'desaturate' || op.mode === 'colour')) {
      // the sponge: colour pushed away from grey or toward it, the light kept; or a new colour painted in at the same
      // lightness, so the shading and texture under it stay (a colour replacement brush)
      g.drawImage(c.canvas, 0, 0); const img = g.getImageData(bx, by, bw, bh), e = img.data, a = k * (op.mode === 'colour' ? 1 : .6);
      const col = op.mode === 'colour' ? hexRGB(op.color || '#ff0000') : null, cl = col && (.2126 * col[0] + .7152 * col[1] + .0722 * col[2]);
      for (let i = 0; i < e.length; i += 4) {
        const y = .2126 * e[i] + .7152 * e[i + 1] + .0722 * e[i + 2];
        if (col) { for (let q = 0; q < 3; q++) { const want = cl > 1 ? col[q] * y / cl : y; e[i + q] = e[i + q] + (want - e[i + q]) * a; } continue; }
        const f = op.mode === 'saturate' ? 1 + a : 1 - a; for (let q = 0; q < 3; q++) e[i + q] = y + (e[i + q] - y) * f;
      }
      g.putImageData(img, bx, by);
    } else if (op.do === 'tone') {
      g.drawImage(c.canvas, 0, 0); const img = g.getImageData(bx, by, bw, bh), e = img.data, a = k * .5, up = op.mode !== 'burn';
      for (let i = 0; i < e.length; i += 4) {
        const x = (.2126 * e[i] + .7152 * e[i + 1] + .0722 * e[i + 2]) / 255, wt = a * (.25 + 3 * x * (1 - x));
        for (let q = 0; q < 3; q++) e[i + q] = up ? e[i + q] + (255 - e[i + q]) * wt : e[i + q] * (1 - wt);
      }
      g.putImageData(img, bx, by);
    } else if (op.do === 'focus') {
      if (op.mode === 'sharpen') {
        const B = box(c.canvas, `blur(${Math.max(.8, size * .03)}px)`), bd = B.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, bw, bh).data;
        g.drawImage(c.canvas, 0, 0); const img = g.getImageData(bx, by, bw, bh), e = img.data, a = k * 2;
        for (let i = 0; i < e.length; i += 4) for (let q = 0; q < 3; q++) e[i + q] = e[i + q] + (e[i + q] - bd[i + q]) * a;
        g.putImageData(img, bx, by);
      } else g.drawImage(box(c.canvas, `blur(${Math.max(.5, size * .12 * k)}px)`), bx, by);
    }
    g.globalCompositeOperation = 'destination-in'; g.drawImage(M, 0, 0); g.globalCompositeOperation = 'source-over';
    lay(c, E, sel, (op.opacity ?? 100) / 100, 'source-over');
  }
  // a filled hole's pixels (Fill from around), kept as a picture in the step itself; drawn once it has loaded
  const PATCH = new Map(); let WAIT = false;
  function patchOf(url) {
    let im = PATCH.get(url); if (im) return im;
    im = new Image(); im.onload = () => render(); im.src = url; PATCH.set(url, im); return im;
  }
  // one step of paint on the picture C (W by H); the selection after it
  // saved selections: a step keeps the selection under a name, and a later step brings it back (in place of what is
  // selected, with it, taken from it, or only where both are), so they replay with the rest. Kept per surface.
  const SLOTS = new Map(); let SLOTS_NOW = null;
  const copyOf = (m, w, h) => { const o = canvasOf(w, h); o.getContext('2d').drawImage(m, 0, 0); return o; };
  function slotsFor(key, fresh) { if (fresh || !SLOTS.has(key)) SLOTS.set(key, new Map()); return SLOTS.get(key); }
  const savedNames = paint => { const out = []; for (const op of paint || []) { if (op.do === 'savesel' && op.name && !out.includes(op.name)) out.push(op.name); if (op.do === 'delsel') { const i = out.indexOf(op.name); if (i >= 0) out.splice(i, 1); } } return out; };
  // ----- texture and tone apart (what retouchers call frequency separation) -----
  // A brush, clone, heal, light and dark or soften stroke can work on only the picture's tone (its broad colour and
  // light: blotches, shadows, uneven skin) or only its texture (the fine detail on top: pores, grain, fibres), the
  // other left exactly as it was. The two are parted at Detail size: the tone is the picture blurred that much, the
  // texture what the blur took away. The stroke runs on that one part, and only the change it made goes back.
  const BANDED = new Set(['brush', 'clone', 'heal', 'tone', 'focus']);
  function blurred(src, w, h, r) {
    // the edges carried on outward first, so the blur doesn't pull in nothing round the picture
    const m = Math.ceil(r * 3), big = canvasOf(w + m * 2, h + m * 2), g = big.getContext('2d');
    g.drawImage(src, m, m); g.drawImage(src, 0, 0, 1, h, 0, m, m, h); g.drawImage(src, w - 1, 0, 1, h, m + w, m, m, h);
    g.drawImage(big, 0, m, w + m * 2, 1, 0, 0, w + m * 2, m); g.drawImage(big, 0, m + h - 1, w + m * 2, 1, 0, m + h, w + m * 2, m);
    const o = canvasOf(w, h), og = o.getContext('2d', { willReadFrequently: true }); og.filter = `blur(${r}px)`; og.drawImage(big, -m, -m); og.filter = 'none'; return og.getImageData(0, 0, w, h).data;
  }
  function bandApply(c, op, sel, w, h) {
    const r = Math.max(1, Math.min(60, +op.bandSize || 6)), orig = c.getImageData(0, 0, w, h), O = orig.data, low = blurred(c.canvas, w, h, r), N = w * h * 4;
    const part = new Uint8ClampedArray(N);
    if (op.band === 'tone') for (let i = 0; i < N; i += 4) { part[i] = low[i]; part[i + 1] = low[i + 1]; part[i + 2] = low[i + 2]; part[i + 3] = 255; }
    else for (let i = 0; i < N; i += 4) { part[i] = O[i] - low[i] + 128; part[i + 1] = O[i + 1] - low[i + 1] + 128; part[i + 2] = O[i + 2] - low[i + 2] + 128; part[i + 3] = 255; }
    const t = canvasOf(w, h), tg = t.getContext('2d', { willReadFrequently: true }); tg.putImageData(new ImageData(part, w, h), 0, 0);
    // a coloured brush on the texture would paint flat grey into it; there it paints the colour's own difference from grey
    apply0(tg, { ...op, band: undefined }, sel, w, h);
    const after = tg.getImageData(0, 0, w, h).data;
    for (let i = 0; i < N; i += 4) { const a = O[i + 3]; if (!a) continue; O[i] += after[i] - part[i]; O[i + 1] += after[i + 1] - part[i + 1]; O[i + 2] += after[i + 2] - part[i + 2]; }
    c.putImageData(orig, 0, 0);
  }
  function apply(c, op, sel, w, h) {
    if (op.band && op.band !== 'whole' && BANDED.has(op.do)) { bandApply(c, op, sel, w, h); return sel; }
    return apply0(c, op, sel, w, h);
  }
  function apply0(c, op, sel, w, h) {
    const a = (op.opacity ?? 100) / 100;
    switch (op.do) {
      case 'savesel': if (SLOTS_NOW && sel && op.name) SLOTS_NOW.set(String(op.name), copyOf(sel, w, h)); return sel;
      case 'delsel': SLOTS_NOW?.delete(String(op.name)); return sel;
      case 'loadsel': {
        const m = SLOTS_NOW?.get(String(op.name)); if (!m) return sel;
        if (!sel || !op.mode || op.mode === 'new') return copyOf(m, w, h);
        const o = copyOf(sel, w, h), g = o.getContext('2d'); g.globalCompositeOperation = op.mode === 'subtract' ? 'destination-out' : op.mode === 'intersect' ? 'destination-in' : 'source-over'; g.drawImage(m, 0, 0); return o;
      }
      case 'select': {
        let m = maskOf(c, op, w, h); if (op.invert) m = invert(m, w, h);
        if ((op.mode === 'add' || op.mode === 'subtract') && sel) {
          const o = canvasOf(w, h), g = o.getContext('2d'); g.drawImage(sel, 0, 0);
          if (op.mode === 'subtract') g.globalCompositeOperation = 'destination-out'; g.drawImage(m, 0, 0); return o;
        }
        return m;
      }
      case 'deselect': return null;
      case 'refine': return refine(c, op, sel, w, h);
      case 'invert': return sel ? invert(sel, w, h) : sel;
      case 'brush': lay(c, strokeSheet(op, w, h), sel, a, 'source-over'); return sel;
      case 'erase': lay(c, strokeSheet(op, w, h), sel, a, 'destination-out'); return sel;
      case 'bgerase': bgErase(c, op, sel, w, h); return sel;
      case 'patch': patch(c, op, sel, w, h); return sel;
      case 'fill': { const s = canvasOf(w, h), g = s.getContext('2d'); g.fillStyle = op.color || '#000000'; g.fillRect(0, 0, w, h); lay(c, s, sel, a, 'source-over'); return sel; }
      case 'clear': { if (!sel) return sel; const s = canvasOf(w, h); s.getContext('2d').drawImage(sel, 0, 0); lay(c, s, null, 1, 'destination-out'); return sel; }
      case 'liquify': liquify(c, op, w, h); return sel;
      case 'redeye': redEye(c, op, sel, w, h); return sel;
      case 'clone': case 'heal': case 'tone': case 'focus': if (op.do === 'focus' && op.mode === 'smudge') smudge(c, op, sel, w, h); else retouch(c, op, sel, w, h); return sel;
      case 'mixer': mixer(c, op, sel, w, h); return sel;
      case 'fillaround': {
        const im = patchOf(op.px); if (!ready(im)) { WAIT = true; return sel; }
        const s = canvasOf(w, h); s.getContext('2d').drawImage(im, op.at[0], op.at[1]); lay(c, s, sel, 1, 'source-over'); return sel;
      }
      // a gradient dragged from A to B: the colour at A fading to clear at B (to Color2 if given), straight or round
      case 'gradient': {
        const [ax, ay] = op.a, [bx, by] = op.b, s = canvasOf(w, h), g = s.getContext('2d');
        const G = op.kind === 'radial' ? g.createRadialGradient(ax, ay, 0, ax, ay, Math.max(1, Math.hypot(bx - ax, by - ay))) : g.createLinearGradient(ax, ay, bx, by);
        const c1 = op.color || '#000000', c2 = op.color2 || (c1.length === 7 ? c1 + '00' : 'transparent');
        G.addColorStop(0, c1); G.addColorStop(1, c2); g.fillStyle = G; g.fillRect(0, 0, w, h); lay(c, s, sel, a, 'source-over'); return sel;
      }
      case 'bucket': {
        const m = maskOf(c, { kind: 'wand', at: op.at, tolerance: op.tolerance ?? 32, all: op.all }, w, h);
        const s = canvasOf(w, h), g = s.getContext('2d'); g.fillStyle = op.color || '#000000'; g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0); lay(c, s, sel, a, 'source-over'); return sel;
      }
    }
    return sel;
  }
  // ----- red eye: a flash's red in a pupil, found round where it was clicked, put back to the eye's own dark -----
  // how red a pixel is against its other two colours, 0 to 1
  const redness = (r, g, b) => r < 40 ? 0 : Math.max(0, r - Math.max(g, b)) / r;
  // the red patch round (cx, cy): its reddest spot within the circle of reach R, grown through the red up to twice as
  // far; an RGBA block bw x bh. A mask 0 to 1 and how red its reddest part is, or null when there is no pupil there
  function redPatch(d, bw, bh, cx, cy, R) {
    const N = bw * bh, s = new Float32Array(N), F = R * 2; let best = -1, bs = 0;
    const hist = new Float64Array(64); let cnt = 0;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = y * bw + x, q = Math.hypot(x - cx, y - cy); if (q > F) continue;
      const v = s[i] = redness(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); hist[Math.min(63, v * 64 | 0)]++; cnt++;
      if (q <= R) { const sc = v * (1 - .5 * q / R); if (sc > bs) { bs = sc; best = i; } } }
    if (best < 0 || s[best] < .3) return null;
    // the cut that best parts the red from the rest round it (the two groups as far apart as they can be), so a brown iris
    // round a red pupil, or a face round it, stays out
    let sum = 0; for (let k = 0; k < 64; k++) sum += (k + .5) * hist[k];
    let wB = 0, sB = 0, bestV = -1, cutK = 32; for (let k = 0; k < 63; k++) { wB += hist[k]; sB += (k + .5) * hist[k]; const wF = cnt - wB; if (!wB || !wF) continue;
      const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > bestV) { bestV = v; cutK = k + 1; } }
    const top = s[best], cut = Math.max(.18, Math.min(top * .8, cutK / 64)), inside = new Uint8Array(N), stack = [best]; inside[best] = 1; let n = 0, x0 = bw, y0 = bh, x1 = 0, y1 = 0, edge = false;
    while (stack.length) { const i = stack.pop(), x = i % bw, y = (i - x) / bw; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (Math.hypot(x - cx, y - cy) > F - 1.5) edge = true;
      for (const j of [x > 0 ? i - 1 : -1, x < bw - 1 ? i + 1 : -1, y > 0 ? i - bw : -1, y < bh - 1 ? i + bw : -1]) if (j >= 0 && !inside[j] && s[j] >= cut && Math.hypot(j % bw - cx, (j - j % bw) / bw - cy) <= F) { inside[j] = 1; stack.push(j); } }
    // red that runs on past twice the circle is not a pupil (lips, a red shirt, a red wall)
    if (n < 4 || edge) return null;
    // the light caught in the eye, left out by the red, is taken in too: the patch closed over small gaps (grown two pixels
    // and shrunk back), then what of its box can't be reached from the box's edge
    const X0 = Math.max(0, x0 - 3), Y0 = Math.max(0, y0 - 3), X1 = Math.min(bw - 1, x1 + 3), Y1 = Math.min(bh - 1, y1 + 3);
    const step = (a, keep) => { const o = new Uint8Array(N); for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { let all = true, any = false;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v, on = X >= X0 && Y >= Y0 && X <= X1 && Y <= Y1 && a[Y * bw + X]; if (on) any = true; else all = false; }
      o[y * bw + x] = keep ? +all : +any; } return o; };
    const shut = step(step(inside, 0), 0), reach = new Uint8Array(N), st = [];
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) if ((x === X0 || x === X1 || y === Y0 || y === Y1) && !shut[y * bw + x]) { reach[y * bw + x] = 1; st.push(y * bw + x); }
    while (st.length) { const i = st.pop(), x = i % bw, y = (i - x) / bw;
      for (const [xx, yy] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (xx < X0 || xx > X1 || yy < Y0 || yy > Y1) continue; const j = yy * bw + xx; if (!shut[j] && !reach[j]) { reach[j] = 1; st.push(j); } } }
    const whole = new Uint8Array(N); for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) whole[y * bw + x] = +!reach[y * bw + x];
    const back = step(step(whole, 1), 1), m = new Float32Array(N); for (let i = 0; i < N; i++) if (inside[i] || back[i]) m[i] = 1;
    // a soft edge: two small box blurs over a patch one pixel bigger
    const blur = a => { const o = new Float32Array(N); for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { let t = 0, k = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= bw || Y >= bh) continue; t += a[Y * bw + X]; k++; } o[y * bw + x] = t / k; } return o; };
    const grow = new Float32Array(N); for (let i = 0; i < N; i++) grow[i] = m[i]; for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) if (m[y * bw + x]) for (const j of [y * bw + x - 1, y * bw + x + 1, (y - 1) * bw + x, (y + 1) * bw + x]) if (j >= 0 && j < N) grow[j] = Math.max(grow[j], .5);
    const soft = blur(grow); for (let i = 0; i < N; i++) soft[i] = Math.max(m[i], Math.min(1, soft[i]));
    return { m: soft, hard: m, s, top, n };
  }
  function redEye(c, op, sel, w, h) {
    const [ax, ay] = op.at || [], R = Math.max(2, (+op.size || 24) / 2); if (!Number.isFinite(ax) || !Number.isFinite(ay)) return;
    const bx = Math.max(0, Math.floor(ax - 2 * R - 3)), by = Math.max(0, Math.floor(ay - 2 * R - 3)), bw = Math.min(w, Math.ceil(ax + 2 * R + 4)) - bx, bh = Math.min(h, Math.ceil(ay + 2 * R + 4)) - by; if (bw < 2 || bh < 2) return;
    const im = c.getImageData(bx, by, bw, bh), d = im.data, P = redPatch(d, bw, bh, ax - bx, ay - by, R); if (!P) return;
    const dark = Math.max(0, Math.min(100, op.darken ?? 50)) / 100, out = new ImageData(bw, bh), o = out.data;
    for (let i = 0; i < bw * bh; i++) { const a = P.m[i]; if (!a) continue; const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2];
      // the red drops to the other two's level: all of it inside the pupil (a pink rim round the light in the eye too), and
      // on its soft edge as much as the pixel is red; then the red part darkens, the light in the eye kept
      const k = Math.min(1, P.s[i] / Math.max(.2, P.top * .6)), r2 = r - Math.max(0, r - (gg + b) / 2) * (P.hard[i] ? 1 : k), f = 1 - dark * k * .85;
      o[i * 4] = r2 * f; o[i * 4 + 1] = gg * f; o[i * 4 + 2] = b * f; o[i * 4 + 3] = Math.round(a * 255 * (d[i * 4 + 3] / 255)); }
    const sh = canvasOf(w, h); sh.getContext('2d').putImageData(out, bx, by); lay(c, sh, sel, 1, 'source-over');
  }
  // whether a click at AT with the circle SIZE finds a red pupil on the layer's picture as it is now
  function redAt(L, at, size) {
    const im = imageFor(L.p.asset); if (!ready(im)) return false; const R = Math.max(2, size / 2), c = canvasOf(Math.ceil(R * 4 + 8), Math.ceil(R * 4 + 8)), g = c.getContext('2d', { willReadFrequently: true });
    const bx = Math.floor(at[0] - 2 * R - 3), by = Math.floor(at[1] - 2 * R - 3); g.drawImage(im, -bx, -by); const d = g.getImageData(0, 0, c.width, c.height).data;
    return !!redPatch(d, c.width, c.height, at[0] - bx, at[1] - by, R);
  }

  // the picture with its paint, kept until the paint changes
  const SIG = new WeakMap(), SEL = new Map();
  const sigOf = list => { let s = SIG.get(list); if (s == null) { s = list.length + ':' + hash(JSON.stringify(list)); SIG.set(list, s); } return s; };
  const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
  function painted(id, a, plain) {
    const base = plain(a.base); if (!ready(base)) return base;
    const sig = sigOf(a.paint), have = IMG[id];
    if (have && have._sig === sig && have._base === base) return have;
    const [w, h] = sizeOf(base), cv = canvasOf(w, h), c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(base, 0, 0);
    let sel = null; WAIT = false; SLOTS_NOW = slotsFor(id, true); BASE_NOW = base; try { for (const op of a.paint) sel = apply(c, op, sel, w, h); } finally { SLOTS_NOW = null; BASE_NOW = null; }
    // a filled hole still loading: drawn again once it is in
    Object.assign(cv, { complete: true, naturalWidth: w, naturalHeight: h, _sig: WAIT ? 'wait:' + sig : sig, _base: base });
    IMG[id] = cv; SEL.set(id, sel); return cv;
  }
  const plainImage = imageFor;
  // eslint-disable-next-line no-global-assign
  imageFor = function (id) { const a = S.assets?.[id]; return a?.kind === 'painted' && a.base ? painted(id, a, plainImage) : plainImage(id); };

  // a layer's picture made paintable: its own painted copy of the file (other layers with the same file keep theirs)
  function paintable(L) {
    const A = S.assets[L.p.asset]; if (!A) return null;
    if (A.kind === 'painted') return L.p.asset;
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[id] = { kind: 'painted', name: A.name, base: L.p.asset, w: A.w, h: A.h, paint: [] };
    L.p.asset = id; return id;
  }
  // one step added to a layer's paint, drawn at once
  function add(L, op) {
    const id = paintable(L), A = S.assets[id]; A.paint.push(fixOp(withBand(op))); SIG.delete(A.paint);
    const im = IMG[id];
    if (im?._sig && ready(im._base)) { const [w, h] = sizeOf(im); SLOTS_NOW = slotsFor(id); BASE_NOW = im._base; try { SEL.set(id, apply(im.getContext('2d', { willReadFrequently: true }), op, SEL.get(id) || null, w, h)); } finally { SLOTS_NOW = null; BASE_NOW = null; } im._sig = sigOf(A.paint); }
    return A;
  }
  // ===== painted masks =====
  const MASKS = new Map(), MAXM = 2048;   // layer id: { cv (white shows, black hides), sig, alpha }
  const onMask = () => tool?.target === 'mask';
  const keyOf = (L, mask = onMask()) => mask ? 'm' + L.id : L.p.asset;
  // a new mask's size: the layer's box, in its own units, at most MAXM on its longer side
  function maskSize(L) {
    const b = bounds(L, time), w = Math.max(1, Math.round(b.w)), h = Math.max(1, Math.round(b.h)), k = Math.min(1, MAXM / Math.max(w, h));
    return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
  }
  const ensureMask = L => { if (!L.pmask) { const [w, h] = maskSize(L); L.pmask = { w, h, paint: [] }; } return L.pmask; };
  function maskSurface(L) {
    const P = L.pmask; if (!P) return null;
    const sig = sigOf(P.paint); let m = MASKS.get(L.id);
    if (m && m.sig === sig && m.cv.width === P.w && m.cv.height === P.h) return m;
    const c0 = canvasOf(P.w, P.h), c = c0.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#fff'; c.fillRect(0, 0, P.w, P.h);
    let sel = null; SLOTS_NOW = slotsFor('m' + L.id, true); try { for (const op of P.paint) sel = apply(c, op, sel, P.w, P.h); } finally { SLOTS_NOW = null; }
    m = { cv: c0, sig, alpha: null }; MASKS.set(L.id, m); SEL.set('m' + L.id, sel); return m;
  }
  // how much of the layer shows, as the alpha of a sheet: the mask's brightness (a cleared part hides too)
  function maskAlpha(L) {
    if (!L.pmask?.paint?.length) return null;
    const m = maskSurface(L); if (m.alpha) return m.alpha;
    const w = m.cv.width, h = m.cv.height, img = m.cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h), d = img.data;
    for (let j = 0; j < d.length; j += 4) { d[j + 3] = (.2126 * d[j] + .7152 * d[j + 1] + .0722 * d[j + 2]) * d[j + 3] / 255; d[j] = d[j + 1] = d[j + 2] = 0; }
    const a = canvasOf(w, h); a.getContext('2d').putImageData(img, 0, 0); m.alpha = a; return a;
  }
  function addMask(L, op) {
    const P = ensureMask(L); P.paint.push(fixOp(op)); SIG.delete(P.paint);
    const m = MASKS.get(L.id);
    if (m && m.cv.width === P.w && m.cv.height === P.h) { SLOTS_NOW = slotsFor('m' + L.id); try { SEL.set('m' + L.id, apply(m.cv.getContext('2d', { willReadFrequently: true }), op, SEL.get('m' + L.id) || null, P.w, P.h)); } finally { SLOTS_NOW = null; } m.sig = sigOf(P.paint); m.alpha = null; }
    return P;
  }
  // the step goes to whatever the tool paints on: the mask, or the picture
  const addTo = (L, op) => onMask() ? addMask(L, op) : add(L, op);
  const selection = (L, mask = onMask()) => L && SEL.get(keyOf(L, mask)) || null;

  // ===== where the picture is on the canvas =====
  function matOf(L, t = time) {
    const o = state(L, t); let m = new DOMMatrix(); const G = groupOf(L);
    if (G) { const g = groupScale(G, t); m = m.translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax, -G.p.ay); }
    return m.translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6);
  }
  const frameOf = L => onMask() ? (L.pmask ? { mask: true } : null) : Photo.frameOf(L, state(L, time), imageFor(L.p.asset));
  // a mask's pixels lie over the layer's box: (0,0) its top left corner, its size the mask's
  const boxOf = L => { const b = bounds(L, time), P = L.pmask; return { bw: Math.max(1e-6, b.w), bh: Math.max(1e-6, b.h), mw: P.w, mh: P.h }; };
  const toSrc = (L, x, y) => {
    const F = frameOf(L); if (!F) return null; const q = matOf(L).inverse().transformPoint({ x, y });
    if (F.mask) { const B = boxOf(L); return [(q.x + B.bw / 2) / B.bw * B.mw, (q.y + B.bh / 2) / B.bh * B.mh]; }
    return Photo.toSrc(F, q.x, q.y);
  };
  const toCanvasPt = (L, px, py) => {
    const F = frameOf(L); let lx, ly;
    if (F?.mask) { const B = boxOf(L); lx = px / B.mw * B.bw - B.bw / 2; ly = py / B.mh * B.bh - B.bh / 2; } else [lx, ly] = Photo.fromSrc(F, px, py);
    const q = matOf(L).transformPoint({ x: lx, y: ly }); return [q.x, q.y];
  };
  // canvas pixels to one of the picture's own
  const scaleOf = L => { const F = frameOf(L), M = matOf(L); if (!F) return 1; if (F.mask) { const B = boxOf(L); return Math.hypot(M.a, M.b) * B.bw / B.mw; } return Math.hypot(M.a, M.b) * F.ux; };
  // the picture the tool paints on: the mask's own, or the layer's painted picture
  const surface = L => onMask() ? maskSurface(L)?.cv : imageFor(L.p.asset);

  // ===== the tool on the canvas =====
  const stage = document.getElementById('stage');
  document.head.append(Object.assign(document.createElement('style'), { textContent: `
#pixover{position:absolute;pointer-events:none;z-index:5}
#pixover[hidden],#pixbar[hidden],#pixbar .grp[hidden],#pixbar button[hidden]{display:none}
#pixbar{position:absolute;left:16px;right:16px;bottom:16px;z-index:6;display:flex;align-items:center;flex-wrap:wrap;gap:12px;
  padding:10px 14px;background:var(--panel);border:1px solid var(--line-2);border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
#pixbar .grp{display:flex;align-items:center;gap:8px}
#pixbar .lab{color:var(--dim);font-size:11px;white-space:nowrap}
#pixbar input[type=range]{width:96px;accent-color:var(--accent)}
#pixbar input[type=color]{width:28px;height:24px;padding:0;border:1px solid var(--line-2);border-radius:5px;background:none}
#pixbar .val{min-width:34px;font:11px var(--mono);color:var(--text);text-align:right}
#pixbar .seg{display:flex;gap:4px}
#pixbar .seg button{flex:none;padding:0 8px}
#pixbar .tb.small.on{background:var(--accent);color:#fff}
#pixbar .end{margin-left:auto}
#pixbar .pmenu{display:flex;align-items:center;gap:6px;padding:0 8px}#pixbar .pmenu em{font-style:normal;color:var(--dim);font-size:10px}
` }));
  const over = Object.assign(document.createElement('canvas'), { id: 'pixover', hidden: true }); stage.append(over);
  const bar = Object.assign(document.createElement('div'), { id: 'pixbar', hidden: true }); stage.append(bar);
  let tool = null;   // { id, mode, color, size, hard, opacity, tol, drag, hover }
  const layerOf = () => tool && S.layers.find(l => l.id === tool.id) || null;
  const keep = { mode: 'brush', color: '#e8553d', size: 24, dark: 50, band: 'whole', bandSize: 6, hard: 80, opacity: 100, smooth: 0, press: true, tol: 32, liq: 'push', strength: 50, wet: 50, load: 50, tone: 'dodge', focus: 'blur', grad: 'linear', gradTo: 'clear', color2: '#ffffff', sym: 'off', symN: 6, tip: 'round', persp: 'off', vps: {}, fuzz: 40, crange: 'sampled' };
  function place() {
    const r = cv.getBoundingClientRect(), s = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - s.left + 'px', top: r.top - s.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
  }
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { if (tool && !layerOf()) end(true); const r = rendered.apply(this, a); if (tool) { place(); paintOver(); } return r; };
  new ResizeObserver(() => { if (tool) { place(); paintOver(); } }).observe(cv);

  // the overlay: the brush's ring, the selection's edge, the shape being drawn
  let ants = 0;
  function paintOver() {
    const g = over.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.width, over.height);
    const L = layerOf(); if (!L) return; const F = frameOf(L); if (!F) return;
    const k = over.width / S.w, d = devicePixelRatio || 1;
    // the picture's own pixels onto the overlay: its corners give the matrix
    const p0 = toCanvasPt(L, 0, 0), px = toCanvasPt(L, 1, 0), py = toCanvasPt(L, 0, 1);
    const M = [px[0] - p0[0], px[1] - p0[1], py[0] - p0[0], py[1] - p0[1], p0[0], p0[1]].map(v => v * k);
    if (onMask()) { const A = maskAlpha(L); if (A) { g.save(); g.setTransform(...M); g.globalAlpha = .35; g.drawImage(hidden(A), 0, 0); g.restore(); } }
    const sel = selection(L);
    if (sel) {
      g.save(); g.setTransform(...M); g.globalAlpha = .28; g.drawImage(tint(sel), 0, 0); g.restore();
      // and its edge, where it is half selected, dashed light on dark so it shows on any colour (a soft selection's tint alone can vanish into a sky)
      const E = edgeOf(sel); if (E) { const z = Math.hypot(M[0], M[1]); g.save(); g.setTransform(...M); g.lineWidth = 1.2 * d / z; g.setLineDash([4 * d / z, 4 * d / z]);
        g.lineDashOffset = -ants * d / z; g.strokeStyle = 'rgba(255,255,255,.95)'; g.stroke(E); g.lineDashOffset = (4 - ants) * d / z; g.strokeStyle = 'rgba(0,0,0,.85)'; g.stroke(E); g.restore();
        // the outline being dragged onto the part to mend it with
        if (tool.drag?.mode === 'patch') { const [ox, oy] = [tool.drag.to[0] - tool.drag.from[0], tool.drag.to[1] - tool.drag.from[1]]; g.save(); g.setTransform(...M); g.translate(ox, oy); g.lineWidth = 2 * d / z; g.setLineDash([]); g.strokeStyle = 'rgba(80,150,255,.95)'; g.stroke(E); g.restore(); } }
    }
    // the mirror's lines through the picture's middle, while the brush or eraser mirrors
    if (tool.sym && tool.sym !== 'off' && (tool.mode === 'brush' || tool.mode === 'erase')) {
      const pic = onMask() ? MASKS.get(L.id)?.cv : imageFor(L.p.asset), [w, h] = pic && ready(pic) ? sizeOf(pic) : [0, 0];
      if (w && h) { const cx = w / 2, cy = h / 2, R = Math.hypot(w, h) / 2, z = Math.hypot(M[0], M[1]);
        // inside the picture, dashed light on dark so it shows on any picture
        g.save(); g.setTransform(...M); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.lineWidth = d / z; g.setLineDash([6 * d / z, 5 * d / z]); g.beginPath();
        if (tool.sym === 'x' || tool.sym === 'xy') { g.moveTo(cx, 0); g.lineTo(cx, h); }
        if (tool.sym === 'y' || tool.sym === 'xy') { g.moveTo(0, cy); g.lineTo(w, cy); }
        if (tool.sym === 'radial') { const n = Math.round(tool.symN || 6); for (let k = 0; k < n; k++) { const a = k * 2 * Math.PI / n - Math.PI / 2; g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); } }
        g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke(); g.lineDashOffset = 5.5 * d / z; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke(); g.restore(); }
    }
    // the perspective guides: lines fanning out of each vanishing point over the picture, the horizon, and a ring on
    // each point to drag
    if (perspOn()) {
      const pic = surface(L), [w, h] = pic && ready(pic) ? sizeOf(pic) : [0, 0];
      if (w && h) { const V = vpsOf(w, h), z = Math.hypot(M[0], M[1]), R = Math.hypot(w, h) * 3, line = (a, b) => { g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); };
        g.save(); g.setTransform(...M); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.lineWidth = d / z; g.beginPath();
        // the picture's edge in 32 steps: a line from each point through each step
        const edge = []; for (let i = 0; i < 32; i++) { const u = i / 32 * 4, s4 = Math.floor(u), f = u - s4; edge.push(s4 === 0 ? [f * w, 0] : s4 === 1 ? [w, f * h] : s4 === 2 ? [w - f * w, h] : [0, h - f * h]); }
        for (const v of V) for (const q of edge) { const dx = q[0] - v[0], dy = q[1] - v[1], n = Math.hypot(dx, dy) || 1; line(v, [v[0] + dx / n * R, v[1] + dy / n * R]); }
        g.strokeStyle = 'rgba(80,170,255,.35)'; g.stroke();
        if (tool.persp !== '3') { g.beginPath(); line([0, V[0][1]], [w, V[tool.persp === '2' ? 1 : 0][1]]); g.setLineDash([6 * d / z, 5 * d / z]); g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke(); g.lineDashOffset = 5.5 * d / z; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke(); }
        g.restore();
        g.save(); g.lineWidth = 2 * d;
        for (const v of V) { const x = M[0] * v[0] + M[2] * v[1] + M[4], y = M[1] * v[0] + M[3] * v[1] + M[5]; g.beginPath(); g.arc(x, y, 7 * d, 0, Math.PI * 2); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 4 * d; g.stroke(); g.strokeStyle = '#ffffff'; g.lineWidth = 2 * d; g.stroke(); }
        g.restore(); }
    }
    const dr = tool.drag;
    if (dr && (dr.mode === 'rect' || dr.mode === 'ellipse' || dr.mode === 'lasso' || dr.mode === 'subject')) {
      g.save(); g.setTransform(...M); g.lineWidth = 1.5 * d / Math.hypot(M[0], M[1]); g.setLineDash([5 * d / Math.hypot(M[0], M[1]), 4 * d / Math.hypot(M[0], M[1])]); g.lineDashOffset = -ants;
      g.strokeStyle = '#fff'; g.beginPath();
      if (dr.mode === 'lasso') { dr.points.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); }
      else { const [x0, y0] = dr.from, [x1, y1] = dr.to, x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
        if (dr.mode === 'rect' || dr.mode === 'subject') g.rect(x, y, w, h); else g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); }
      g.stroke(); g.strokeStyle = '#000'; g.lineDashOffset = -ants + 4 * d / Math.hypot(M[0], M[1]); g.stroke(); g.restore();
    }
    if (dr?.mode === 'gradient') {
      g.save(); g.setTransform(...M); const u = 1 / Math.hypot(M[0], M[1]);
      g.lineWidth = 3 * d * u; g.strokeStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.moveTo(...dr.from); g.lineTo(...dr.to); g.stroke();
      g.lineWidth = 1.5 * d * u; g.strokeStyle = '#fff'; g.stroke();
      for (const [q, f] of [[dr.from, true], [dr.to, false]]) { g.beginPath(); g.arc(q[0], q[1], 4 * d * u, 0, Math.PI * 2); g.fillStyle = f ? '#fff' : '#000'; g.fill(); g.strokeStyle = f ? '#000' : '#fff'; g.lineWidth = 1.5 * d * u; g.stroke(); }
      g.restore();
    }
    if (tool.hover && (STROKING.has(tool.mode) || tool.mode === 'redeye')) {
      const [x, y] = tool.hover, r = tool.size / 2 * scaleOf(L) * k;
      g.lineWidth = 1.5 * d; g.strokeStyle = 'rgba(0,0,0,.7)'; g.beginPath(); g.arc(x * k, y * k, Math.max(2, r) + d, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#fff'; g.beginPath(); g.arc(x * k, y * k, Math.max(2, r), 0, Math.PI * 2); g.stroke();
    }
  }
  const TINT = new WeakMap(), HID = new WeakMap();
  // red where a mask hides its layer, to see what is hidden while painting
  function hidden(a) { let t = HID.get(a); if (t) return t; t = canvasOf(a.width, a.height); const g = t.getContext('2d'); g.fillStyle = '#ff2a2a'; g.fillRect(0, 0, t.width, t.height); g.globalCompositeOperation = 'destination-out'; g.drawImage(a, 0, 0); HID.set(a, t); return t; }
  // a selection's edge as a path, found once for each selection (at most 1024 pixels across, for speed)
  const EDGES = new WeakMap();
  function edgeOf(m) {
    if (EDGES.has(m)) return EDGES.get(m); if (typeof Trace === 'undefined') return null;
    const q = Math.max(1, Math.max(m.width, m.height) / 1024), w = Math.max(1, Math.round(m.width / q)), h = Math.max(1, Math.round(m.height / q)), c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(m, 0, 0, w, h); const a = g.getImageData(0, 0, w, h).data, k = new Float32Array(w * h); for (let i = 0; i < k.length; i++) k[i] = a[i * 4 + 3] / 255;
    const P = new Path2D(), sx = m.width / w, sy = m.height / h;
    for (const lp of Trace.contours(k, w, h)) { if (lp.length < 3) continue; lp.forEach(([x, y], i) => i ? P.lineTo((x + .5) * sx, (y + .5) * sy) : P.moveTo((x + .5) * sx, (y + .5) * sy)); P.closePath(); }
    EDGES.set(m, P); return P;
  }
  function tint(m) { let t = TINT.get(m); if (t) return t; t = canvasOf(m.width, m.height); const g = t.getContext('2d'); g.drawImage(m, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#4c8dff'; g.fillRect(0, 0, t.width, t.height); TINT.set(m, t); return t; }

  function barHTML() {
    const range = (lab, key, min, max, show, step = 1) => `<div class="grp" data-show="${show}"><span class="lab">${lab}</span><input type="range" min="${min}" max="${max}" step="${step}" data-set="${key}"><span class="val" data-val="${key}"></span></div>`;
    bar.innerHTML = `<div class="grp"><div class="seg">${TOOLS.map(([k, l, key]) => `<button class="tb small" data-mode="${k}" title="${l} (${key})">${l}</button>`).join('')}</div></div>
      <div class="grp" data-show="brush bucket gradient mixer tone" data-pic><input type="color" data-color title="Colour (⌥-click the picture with the brush to pick one)"></div>
      <div class="grp" data-show="gradient"><div class="seg">${GRAD.map(([k, l]) => `<button class="tb small" data-grad="${k}">${l}</button>`).join('')}</div></div>
      <div class="grp" data-show="gradient" data-pic><div class="seg"><button class="tb small" data-gradto="clear" title="The colour fading out to nothing">To clear</button><button class="tb small" data-gradto="color" title="The colour blending into a second colour">To colour</button></div><input type="color" data-color2 title="The second colour"></div>
      <div class="grp" data-show="brush bucket gradient sel" data-mask><div class="seg"><button class="tb small" data-paint="#000000" title="Paint black: hides the layer there (X swaps)">Hide</button><button class="tb small" data-paint="#ffffff" title="Paint white: shows the layer there (X swaps)">Show</button></div></div>
      <div class="grp" data-show="brush erase"><span class="lab">Tip</span><button class="tb small pmenu" data-pmenu="tip"><span></span><em>▾</em></button><span class="lab">Mirror</span><button class="tb small pmenu" data-pmenu="sym"><span></span><em>▾</em></button><span class="lab">Perspective</span><button class="tb small pmenu" data-pmenu="persp"><span></span><em>▾</em></button></div>
      <div class="grp" data-show="brush erase" data-symn><span class="lab">Sides</span><input type="range" min="2" max="16" step="1" data-set="symN"><span class="val" data-val="symN"></span></div>
      <div class="grp" data-show="liquify" data-pic><div class="seg">${LIQ.map(([k, l]) => `<button class="tb small" data-liq="${k}">${l}</button>`).join('')}</div></div>
      <div class="grp" data-show="bgerase" data-pic><span class="lab">Sample</span><div class="seg"><button class="tb small" data-bgs="once" title="Erase the colour that was under the brush's middle when the stroke began">Once</button><button class="tb small" data-bgs="move" title="Erase whatever colour is under the brush's middle as it moves">As it goes</button></div><span class="lab">Erase</span><div class="seg"><button class="tb small" data-bgj="joined" title="Only that colour where it touches the middle without crossing other colours">Joined</button><button class="tb small" data-bgj="any" title="That colour anywhere under the brush">Anywhere</button></div></div>
      <div class="grp" data-show="lasso" data-pic><div class="seg"><button class="tb small" data-lasso="free" title="The line goes where you drag">Freehand</button><button class="tb small" data-lasso="magnetic" title="The line clings to the nearest edge in the picture as you drag along it (L again)">Magnetic</button></div></div>
      <div class="grp" data-show="tone" data-pic><div class="seg">${TONE.map(([k, l]) => `<button class="tb small" data-tone="${k}">${l}</button>`).join('')}</div></div>
      <div class="grp" data-show="focus" data-pic><div class="seg">${FOCUS.map(([k, l]) => `<button class="tb small" data-focus="${k}">${l}</button>`).join('')}</div></div>
      <div class="grp" data-show="clone heal" data-pic><span class="lab" data-src></span></div>
      <div class="grp" data-show="brush clone heal tone focus" data-pic><span class="lab">Work on</span><div class="seg">${[['whole', 'All of it', 'The whole picture'], ['tone', 'Tone', 'Only the broad colour and light (blotches, shadows), the fine detail kept'], ['texture', 'Texture', 'Only the fine detail (pores, grain), the colour and light kept']].map(([k, l, t]) => `<button class="tb small" data-band="${k}" title="${t}">${l}</button>`).join('')}</div></div>
      <div class="grp" data-show="brush clone heal tone focus" data-pic data-bandsize><span class="lab">Detail size</span><input type="range" min="1" max="60" step="1" data-set="bandSize" title="Detail finer than this is texture, broader is tone"><span class="val" data-val="bandSize"></span></div>
      ${range('Size', 'size', 1, 400, 'brush erase liquify clone heal redeye tone focus mixer bgerase')}${range('Wet', 'wet', 0, 100, 'mixer')}${range('Load', 'load', 0, 100, 'mixer')}${range('Darken', 'dark', 0, 100, 'redeye')}${range('Strength', 'strength', 1, 100, 'liquify tone focus')}${range('Hardness', 'hard', 0, 100, 'brush erase bgerase clone heal')}${range('Smoothing', 'smooth', 0, 100, 'brush erase clone heal tone focus liquify mixer')}<div class="grp" data-show="brush erase"><button class="tb small" data-act="press" title="With a pen or a stylus, pressing harder paints a wider line">Pen pressure</button></div>${range('Opacity', 'opacity', 1, 100, 'brush erase bucket gradient clone heal')}${range('Tolerance', 'tol', 0, 100, 'bucket wand bgerase')}
      <div class="grp" data-show="range"><span class="lab">Range</span><button class="tb small pmenu" data-pmenu="crange"><span></span><em>▾</em></button></div>${range('Fuzziness', 'fuzz', 0, 100, 'range')}
      <div class="grp" data-show="sel"><button class="tb small pmenu" data-saved title="Keep this selection under a name, and bring back one kept before">Saved<em>▾</em></button><button class="tb small" data-act="invert" title="Select what is not selected (⇧⌘I)">Invert</button><button class="tb small" data-act="deselect" title="Select nothing (⌘D)">Deselect</button>
        <button class="tb small" data-act="fill" title="Fill the selection with the colour">Fill</button><button class="tb small" data-act="clear" title="Clear what is selected (⌫)">Delete</button>
        <button class="tb small" data-act="around" data-pic title="Take out what is selected and rebuild it from what is round it (⇧⌫)">Fill from around</button>
        <button class="tb small" data-act="patch" data-pic title="Then drag the selection onto the part of the picture to mend it with: its texture comes over, matched to the light and colour round the selection">Patch</button>
        <button class="tb small" data-act="lift" data-pic title="Lift what is selected onto a layer of its own to drag somewhere else, with what was behind it filled from around">Move it</button>
        <button class="tb small" data-act="words" data-pic title="Fill what is selected with a picture made from your words, by a picture maker that is plugged in">Fill from words</button>
        <button class="tb small" data-act="copy" data-pic title="Copy what is selected to a layer of its own (⌘J)">To a layer</button>
        <button class="tb small" data-act="refine" data-pic title="Make the selection's edge smoother, softer or harder, move it, or fit it to the picture's edges (hair, fur)">Refine edge</button></div>
      ${[['Edge', 'edge', 0, 60], ['Smooth', 'smooth', 0, 50], ['Shift edge', 'shift', -50, 50], ['Contrast', 'contrast', 0, 100], ['Feather', 'feather', 0, 60]].map(([l, k, a, b]) =>
        `<div class="grp" data-refinebar hidden><span class="lab">${l}</span><input type="range" min="${a}" max="${b}" step="1" data-rf="${k}"><span class="val" data-rfval="${k}"></span></div>`).join('')}<div class="grp" data-refinebar hidden><button class="tb small" data-act="refined" title="Keep the refined edge">Refine done</button></div>
      <div class="grp" data-mask><span class="lab">Mask</span><button class="tb small" data-act="showall" title="Show the whole layer again">Show all</button><button class="tb small" data-act="nomask" title="Take the painted mask off the layer">Remove</button></div>
      <div class="grp end"><button class="tb small on" data-act="done">Done</button></div>`;
    sync();
  }
  function sync() {
    if (!tool) return;
    bar.querySelectorAll('[data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === tool.mode); b.hidden = onMask() && !MASK_TOOLS.has(b.dataset.mode); });
    bar.querySelectorAll('[data-paint]').forEach(b => b.classList.toggle('on', b.dataset.paint === tool.color));
    const c = bar.querySelector('[data-color]'); if (c && document.activeElement !== c) c.value = tool.color;
    bar.querySelectorAll('[data-liq]').forEach(b => b.classList.toggle('on', b.dataset.liq === tool.liq));
    bar.querySelectorAll('[data-grad]').forEach(b => b.classList.toggle('on', b.dataset.grad === tool.grad));
    bar.querySelectorAll('[data-gradto]').forEach(b => b.classList.toggle('on', b.dataset.gradto === tool.gradTo));
    const c2 = bar.querySelector('[data-color2]'); if (c2) { c2.hidden = tool.gradTo !== 'color'; if (document.activeElement !== c2) c2.value = tool.color2; }
    bar.querySelectorAll('[data-tone]').forEach(b => b.classList.toggle('on', b.dataset.tone === tool.tone));
    bar.querySelectorAll('[data-bgs]').forEach(b => b.classList.toggle('on', b.dataset.bgs === (tool.bgSample || 'once')));
    bar.querySelectorAll('[data-bgj]').forEach(b => b.classList.toggle('on', b.dataset.bgj === (tool.bgJoin || 'joined')));
    bar.querySelectorAll('[data-lasso]').forEach(b => b.classList.toggle('on', b.dataset.lasso === (tool.lassoKind || 'free')));
    bar.querySelectorAll('[data-focus]').forEach(b => b.classList.toggle('on', b.dataset.focus === tool.focus));
    bar.querySelectorAll('[data-band]').forEach(b => b.classList.toggle('on', b.dataset.band === (tool.band || 'whole')));
    for (const [k, list] of [['tip', allTips()], ['sym', SYM], ['persp', PERSP], ['crange', CRANGES]]) { const b = bar.querySelector(`[data-pmenu="${k}"] span`); if (b) b.textContent = (list.find(([v]) => v === (tool[k] || list[0][0])) || list[0])[1]; }
    const sl = bar.querySelector('[data-src]'); if (sl) sl.textContent = tool.src ? 'Copying from the spot you ⌥-clicked' : '⌥-click where to copy from';
    bar.querySelector('[data-act="press"]')?.classList.toggle('on', !!tool.press);
    for (const k of ['size', 'hard', 'opacity', 'tol', 'strength', 'smooth', 'symN', 'fuzz', 'dark', 'bandSize']) {
      const el = bar.querySelector(`[data-set="${k}"]`); if (el && document.activeElement !== el) el.value = tool[k];
      const v = bar.querySelector(`[data-val="${k}"]`); if (v) v.textContent = k === 'size' || k === 'bandSize' ? `${Math.round(tool[k])} px` : k === 'symN' ? `${Math.round(tool[k])}` : `${Math.round(tool[k])}%`;
    }
    const has = !!selection(layerOf());
    const rop = refining(); bar.querySelectorAll('[data-refinebar]').forEach(g => { g.hidden = !rop; });
    if (rop) for (const k of REFINE) { const el = bar.querySelector(`[data-rf="${k}"]`); if (el && document.activeElement !== el) el.value = +rop[k] || 0; const v = bar.querySelector(`[data-rfval="${k}"]`); if (v) v.textContent = `${Math.round(+rop[k] || 0)}${k === 'contrast' ? '%' : ' px'}`; }
    bar.querySelectorAll('[data-show]').forEach(g => { const w = g.dataset.show.split(' '); g.hidden = !(w.includes(tool.mode) || (w.includes('sel') && (has || SELECTING.has(tool.mode)))); });
    bar.querySelectorAll('[data-pic]').forEach(g => { if (onMask()) g.hidden = true; });
    const bs = bar.querySelector('[data-bandsize]'); if (bs && (tool.band || 'whole') === 'whole') bs.hidden = true;
    const sn = bar.querySelector('[data-symn]'); if (sn && tool.sym !== 'radial') sn.hidden = true;
    bar.querySelectorAll('[data-mask]').forEach(g => { if (!onMask()) g.hidden = true; else if (!g.dataset.show) g.hidden = false; });
    bar.querySelectorAll('[data-act="invert"],[data-act="deselect"],[data-act="clear"],[data-act="copy"],[data-act="around"],[data-act="words"]').forEach(b => b.disabled = !has && b.dataset.act !== 'copy');
  }
  bar.addEventListener('pointerdown', e => e.stopPropagation());
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !tool) return;
    if (b.dataset.mode) { tool.mode = keep.mode = b.dataset.mode; sync(); return paintOver(); }
    if (b.dataset.paint) { tool.color = b.dataset.paint; sync(); return paintOver(); }
    if (b.dataset.liq) { tool.liq = keep.liq = b.dataset.liq; sync(); return paintOver(); }
    if (b.dataset.grad) { tool.grad = keep.grad = b.dataset.grad; sync(); return paintOver(); }
    if (b.dataset.gradto) { tool.gradTo = keep.gradTo = b.dataset.gradto; sync(); return paintOver(); }
    if (b.dataset.tone) { tool.tone = keep.tone = b.dataset.tone; sync(); return paintOver(); }
    if (b.dataset.bgs) { tool.bgSample = keep.bgSample = b.dataset.bgs; sync(); return paintOver(); }
    if (b.dataset.bgj) { tool.bgJoin = keep.bgJoin = b.dataset.bgj; sync(); return paintOver(); }
    if (b.dataset.lasso) { tool.lassoKind = keep.lassoKind = b.dataset.lasso; sync(); return paintOver(); }
    if (b.dataset.band) { tool.band = keep.band = b.dataset.band; sync(); return paintOver(); }
    if (b.dataset.focus) { tool.focus = keep.focus = b.dataset.focus; sync(); return paintOver(); }
    // Tip and Mirror: a short menu each, so the bar stays small over the picture
    if (b.dataset.saved != null) return savedMenu(b);
    if (b.dataset.pmenu) { const k = b.dataset.pmenu, list = k === 'tip' ? allTips() : k === 'sym' ? SYM : k === 'crange' ? CRANGES : PERSP;
      const more = k === 'tip' ? (window.BRUSH_TIPS?.menu?.(tool.tip) || []) : [];
      UI.menu(b, [...list.map(([value, label]) => ({ value, label, ...(String(value).startsWith('b:') ? { group: 'Your brushes' } : {}) })), ...more], tool[k] || list[0][0], async v => {
        const m = more.find(x => x.value === v); if (m) { const got = await m.run(); if (got) { tool.tip = keep.tip = got; sync(); } return; }
        tool[k] = keep[k] = v; sync(); paintOver();
        if (k === 'crange') { if (v === 'sampled') status('Click a colour in the picture to select it everywhere; ⇧-click adds another, ⌥-click takes one away'); else rangeSelect(layerOf(), null); }
        if (k === 'persp' && v !== 'off') status('Perspective: a stroke runs straight toward the point it heads for. Drag a ring to move its point; hold ⇧ to draw freely'); }); return; }
    act(b.dataset.act);
  });
  bar.addEventListener('input', e => {
    if (!tool) return; const t = e.target;
    if (t.dataset.color != null && !onMask()) tool.color = keep.color = t.value;
    if (t.dataset.color2 != null) tool.color2 = keep.color2 = t.value;
    if (t.dataset.set) tool[t.dataset.set] = keep[t.dataset.set] = +t.value;
    if (t.dataset.rf) { const v = bar.querySelector(`[data-rfval="${t.dataset.rf}"]`); if (v) v.textContent = `${t.value}${t.dataset.rf === 'contrast' ? '%' : ' px'}`; return; }
    sync(); paintOver();
  });
  // a slider let go: Fuzziness redoes the colour range just made, a Refine edge slider redoes the refine being made
  bar.addEventListener('change', e => {
    if (!tool) return; const t = e.target, L = layerOf(); if (!L) return;
    if (t.dataset.set === 'fuzz') { const P = lastOp(L); if (P?.do === 'select' && P.kind === 'range') { redoLast(L, { ...P, fuzz: tool.fuzz }); } return; }
    if (t.dataset.rf) { const P = refining(); if (P) redoLast(L, { ...P, [t.dataset.rf]: +t.value }); }
  });
  // the picture's last step of paint, and that step done again another way, as one step of undo
  function lastOp(L) { const A = S.assets[L?.p?.asset]; return A?.paint?.[A.paint.length - 1] || null; }
  function redoLast(L, op) {
    const id = paintable(L), A = S.assets[id]; A.paint = [...A.paint.slice(0, -1), op]; SEL.delete(id); const im = IMG[id]; if (im) im._sig = null;
    refresh(); imageFor(id); sync(); paintOver();
  }
  // the Refine edge step being set, while its sliders are out
  let refineOpen = false;
  const refining = () => { if (!refineOpen || onMask()) return null; const P = lastOp(layerOf()); return P?.do === 'refine' ? P : null; };
  // a colour range: the colours clicked, or the band of hues or tones picked in Range
  function rangeSelect(L, at, sm) {
    if (!L || onMask()) return;
    const op = { do: 'select', kind: 'range', range: tool.crange || 'sampled', fuzz: tool.fuzz, ...(at ? { at: [at] } : {}), ...(sm ? { mode: sm } : {}) };
    if (op.range === 'sampled' && !at) return;
    add(L, op); refresh(); sync(); paintOver();
    const lab = (CRANGES.find(c => c[0] === op.range) || CRANGES[0])[1].toLowerCase();
    status(op.range === 'sampled' ? `Selected that colour everywhere it is${sm === 'add' ? ', with what was selected' : sm === 'subtract' ? ', taken from what was selected' : ''}; Fuzziness widens it` : `Selected the ${lab}; Fuzziness widens it`);
  }
  function act(what) {
    const L = layerOf(); if (!L) return;
    if (what === 'done') return end();
    if (what === 'press') { tool.press = keep.press = !tool.press; sync(); return status(tool.press ? 'Pen pressure on: pressing harder with a pen paints wider' : 'Pen pressure off: every stroke keeps the brush\'s size'); }
    if (what === 'copy') return onMask() ? null : toLayer(L);
    if (what === 'refine') { if (onMask()) return; if (!selection(L)) return status('Select something first');
      if (lastOp(L)?.do !== 'refine') add(L, { do: 'refine', smooth: 0, edge: 0, shift: 0, contrast: 0, feather: 0 });
      refineOpen = true; refresh(); sync(); return status('Refine edge: Edge fits the selection to hair and fur in the picture; Smooth, Shift edge, Contrast and Feather shape it'); }
    if (what === 'refined') { refineOpen = false; const P = lastOp(L);
      if (P?.do === 'refine' && REFINE.every(k => !+P[k])) { const id = paintable(L), A = S.assets[id]; A.paint = A.paint.slice(0, -1); SEL.delete(id); const im = IMG[id]; if (im) im._sig = null; refresh(); imageFor(id); }
      sync(); return paintOver(); }
    if (what === 'nomask') { delete L.pmask; MASKS.delete(L.id); SEL.delete('m' + L.id); end(true); refresh(); return status(`${L.name} has no painted mask now`); }
    if (what === 'showall') { addMask(L, { do: 'deselect' }); addMask(L, { do: 'fill', color: '#ffffff' }); refresh(); sync(); return paintOver(); }
    if (what === 'patch') { if (onMask()) return; if (!selection(L)) return status('Select what to mend first'); tool.patchArm = true; sync(); return status('Now drag the selection onto the part of the picture to mend it with'); }
    const sel = selection(L);
    if (what === 'fill') addTo(L, { do: 'fill', color: tool.color, opacity: tool.opacity });
    else if (!sel) return status('Select something first');
    else if (what === 'invert') addTo(L, { do: 'invert' });
    else if (what === 'deselect') addTo(L, { do: 'deselect' });
    else if (what === 'clear') addTo(L, onMask() ? { do: 'fill', color: '#000000' } : { do: 'clear' });
    else if (what === 'words') return fillFromWordsAsk(L);
    else if (what === 'lift') {
      // what is selected lifted onto a layer of its own, and the hole it leaves filled from what is round it
      status('Lifting it out…');
      return setTimeout(async () => { try { const P = await toLayer(L, L.name + ' moved'); if (!P) return status(`${L.name}'s picture is still loading`);
        fillAround(L); end(true); setSelection([P.id]); refresh(); status(`Lifted onto ${P.name}, and what was behind it is filled from around: drag it where it goes`); } catch (e) { status(e.message); } }, 30);
    }
    else if (what === 'around') {
      status('Filling from around…');
      return setTimeout(() => { try { const r = fillAround(L); refresh(); sync(); paintOver(); status(`Filled ${r.pixels.toLocaleString()} pixels from what is round them`); } catch (e) { status(e.message); } }, 30);
    }
    refresh(); sync(); paintOver();
  }
  // ----- saved selections, from the bar -----
  const paintOf = L => (onMask() ? L.pmask?.paint : S.assets[L.p.asset]?.paint) || [];
  function savedMenu(b) {
    const L = layerOf(); if (!L) return; const names = savedNames(paintOf(L)), has = !!selection(L), items = [];
    if (has) items.push({ value: 'save', label: 'Save the selection…' });
    for (const n of names) { items.push({ value: 'new:' + n, label: n, group: 'Bring back' });
      if (has) items.push({ value: 'add:' + n, label: `Add ${n}`, group: 'With what is selected' }, { value: 'subtract:' + n, label: `Take away ${n}`, group: 'With what is selected' }, { value: 'intersect:' + n, label: `Only where ${n} is too`, group: 'With what is selected' });
      items.push({ value: 'del:' + n, label: `Forget ${n}`, group: 'Forget' }); }
    if (!items.length) return status('Select something first, then Saved keeps it under a name');
    UI.menu(b, items, '', async v => {
      if (v === 'save') { const n = await UI.prompt('Name for this selection', `Selection ${names.length + 1}`, 'Save'); if (!n?.trim()) return;
        addTo(L, { do: 'savesel', name: n.trim() }); refresh(); sync(); paintOver(); return status(`Saved the selection as ${n.trim()}`); }
      const [m, ...rest] = v.split(':'), n = rest.join(':');
      if (m === 'del') { addTo(L, { do: 'delsel', name: n }); refresh(); sync(); return status(`Forgot ${n}`); }
      addTo(L, { do: 'loadsel', name: n, mode: m }); refresh(); sync(); paintOver();
      status(m === 'new' ? `${n} is selected again` : m === 'add' ? `Added ${n} to the selection` : m === 'subtract' ? `Took ${n} out of the selection` : `Kept only where ${n} is selected too`);
    });
  }
  // ----- a picture put into the selection: one made elsewhere, or by a picture maker from words -----
  // Riptide makes no picture from words itself. A program that does can be plugged in (window.PICTURE_MAKERS: each
  // { name, make({ prompt, picture, mask, box, width, height }) gives a picture Blob }, where picture is the whole
  // picture as a PNG, mask a PNG white where it is selected, and box [x, y, w, h] the part to fill).
  const selBox = (sel, w, h) => { const d = sel.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1]; };
  async function fillWithPicture(L, src, fit = 'cover') {
    const sel = selection(L, false), id = paintable(L), pic = imageFor(id); if (!ready(pic)) throw new Error(`${L.name}'s picture is still loading`);
    const [w, h] = sizeOf(pic), box = sel ? selBox(sel, w, h) : [0, 0, w, h]; if (!box) throw new Error('The selection is empty');
    const im = src instanceof Blob ? await createImageBitmap(src) : src, [bx, by, bw, bh] = box, iw = im.width, ih = im.height;
    // the picture over the selected part: covering it (cut to fit), or stretched to it
    const pc = canvasOf(bw, bh), g = pc.getContext('2d'), k = fit === 'stretch' ? null : Math.max(bw / iw, bh / ih);
    if (k) g.drawImage(im, (bw - iw * k) / 2, (bh - ih * k) / 2, iw * k, ih * k); else g.drawImage(im, 0, 0, bw, bh);
    const px = pc.toDataURL('image/png'); PATCH.set(px, pc); add(L, { do: 'fillaround', at: [bx, by], px });
    return { x: bx, y: by, w: bw, h: bh };
  }
  async function fillFromWords(L, prompt, makerName) {
    const makers = window.PICTURE_MAKERS || []; if (!makers.length) throw new Error('No picture maker is plugged in: Riptide makes no picture from words itself (see PICTURE_MAKERS in the docs)');
    const M = makerName ? makers.find(m => m.name === makerName) : makers[0]; if (!M) throw new Error(`No picture maker called ${makerName}; there are ${makers.map(m => m.name).join(', ')}`);
    const sel = selection(L, false), id = paintable(L), pic = imageFor(id); if (!ready(pic)) throw new Error(`${L.name}'s picture is still loading`);
    const [w, h] = sizeOf(pic), box = sel ? selBox(sel, w, h) : [0, 0, w, h]; if (!box) throw new Error('The selection is empty');
    const whole = canvasOf(w, h); whole.getContext('2d').drawImage(pic, 0, 0);
    const mask = canvasOf(w, h), mg = mask.getContext('2d'); mg.fillStyle = '#000'; mg.fillRect(0, 0, w, h); if (sel) { mg.globalCompositeOperation = 'source-over'; const t = canvasOf(w, h), tg = t.getContext('2d'); tg.drawImage(sel, 0, 0); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = '#fff'; tg.fillRect(0, 0, w, h); mg.drawImage(t, 0, 0); } else { mg.fillStyle = '#fff'; mg.fillRect(0, 0, w, h); }
    const blob = c => new Promise(r => c.toBlob(r, 'image/png'));
    const out = await M.make({ prompt: String(prompt || ''), picture: await blob(whole), mask: await blob(mask), box, width: w, height: h });
    if (!(out instanceof Blob)) throw new Error(`${M.name} gave back no picture`);
    // a maker may give the whole picture or just the part: either way the selected part is taken from it
    const im = await createImageBitmap(out); let part = im;
    if (im.width === w && im.height === h && (box[2] !== w || box[3] !== h)) { const c2 = canvasOf(box[2], box[3]); c2.getContext('2d').drawImage(im, -box[0], -box[1]); part = c2; }
    return { maker: M.name, ...(await fillWithPicture(L, part, 'stretch')) };
  }
  async function fillFromWordsAsk(L) {
    if (!(window.PICTURE_MAKERS || []).length) return status('No picture maker is plugged in: Riptide makes no picture from words itself. Fill from around rebuilds the selection from what is round it');
    const prompt = await UI.prompt('What should fill the selection?', '', 'Fill'); if (!prompt?.trim()) return;
    status('Making the picture…');
    try { const r = await fillFromWords(L, prompt.trim()); refresh(); sync(); paintOver(); status(`Filled the selection with ${r.maker}'s picture`); } catch (e) { status(e.message); }
  }
  // what is selected, taken out and rebuilt from what is round it (inpaint.js)
  function fillAround(L) {
    const sel = selection(L, false); if (!sel) throw new Error('Select what to take out first');
    const id = paintable(L), pic = imageFor(id); if (!ready(pic)) throw new Error(`${L.name}'s picture is still loading`);
    const [w, h] = sizeOf(pic), c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(pic, 0, 0);
    const img = g.getImageData(0, 0, w, h), m = sel.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, hole = new Uint8Array(w * h);
    let n = 0; for (let i = 0; i < w * h; i++) if (m[i * 4 + 3] > 8) { hole[i] = 1; n++; }
    if (!n) throw new Error('The selection is empty');
    if (n > w * h * .6) throw new Error('That is most of the picture: select only what to take out');
    const seed = (S.assets[id].paint.length + 1) * 7919, got = Inpaint.fill(img, hole, { seed }); if (!got) throw new Error('Nothing to fill');
    const pc = canvasOf(got.img.width, got.img.height); pc.getContext('2d').putImageData(got.img, 0, 0);
    const px = pc.toDataURL('image/png'); PATCH.set(px, pc);
    add(L, { do: 'fillaround', at: [got.x, got.y], px });
    return { x: got.x, y: got.y, w: got.img.width, h: got.img.height, pixels: n };
  }
  // a picture kept in the project, quietly: the step of undo is the layer made with it
  async function keepPicture(blob, name) {
    const src = await readURL(blob), im = new Image(); im.src = src; await im.decode();
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[id] = { name, src, w: im.naturalWidth, h: im.naturalHeight }; im._src = src; IMG[id] = im; return id;
  }
  // ----- dust spots: the small soft dark marks a dirty sensor leaves in smooth places (sky, walls), found and filled -----
  // A spot is darker than what is round it by more than the picture's own grain there, small and roughly round, in a
  // place smooth enough that it is not detail (hair, leaves, an edge). Each one is filled from what is round it.
  function findSpots(pic, w, h, sens = 'normal') {
    const k = Math.min(1, 2000 / Math.max(w, h)), W = Math.max(8, Math.round(w * k)), H = Math.max(8, Math.round(h * k));
    const c = canvasOf(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(pic, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, N = W * H;
    const Y = new Float32Array(N); for (let i = 0; i < N; i++) Y[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114;
    const bm = (A, r) => Subject.boxMean(A, W, H, r), sm = bm(bm(Y, 1), 1), big = bm(bm(Y, 6), 6);
    const sq = new Float32Array(N); for (let i = 0; i < N; i++) sq[i] = (sm[i] - big[i]) ** 2; const sd = bm(sq, 10);
    const K = { low: 5.5, normal: 4, high: 3 }[sens] || 4, cand = new Uint8Array(N);
    // the grain: what is typical of the picture's own small changes (the median), so a spot must stand well above it
    const all = Float32Array.from(sd).sort(), grain = Math.sqrt(all[all.length >> 1]) || 1;
    for (let i = 0; i < N; i++) { const dd = big[i] - sm[i]; if (dd > Math.max(5, K * grain)) cand[i] = 1; }
    const lab = new Int32Array(N).fill(-1), spots = [], st = [];
    for (let i = 0; i < N; i++) if (cand[i] && lab[i] < 0) {
      let n = 0, x0 = W, y0 = H, x1 = 0, y1 = 0, sx = 0, sy = 0, depth = 0; st.push(i); lab[i] = spots.length;
      while (st.length) { const q = st.pop(), x = q % W, y = (q - x) / W; n++; sx += x; sy += y; depth = Math.max(depth, big[q] - sm[q]); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const j of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W]) if (j >= 0 && j < N && cand[j] && lab[j] < 0) { lab[j] = spots.length; st.push(j); } }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, R = Math.max(bw, bh) / 2, round = n / (Math.PI * R * R);
      spots.push({ n, cx: sx / n, cy: sy / n, R, ok: n >= 3 && bw <= 30 && bh <= 30 && round > .45 && Math.max(bw, bh) / Math.max(1, Math.min(bw, bh)) < 2.2, depth });
    }
    // in a smooth place: the grain just round it no more than the picture's usual
    const out = [];
    // (the picture just round it, in a ring, changes little: no edge or detail runs through it)
    for (const sp of spots) { if (!sp.ok) continue; const rr = sp.R + 6, ring = [];
      for (let a = 0; a < 16; a++) { const x = Math.round(sp.cx + Math.cos(a * Math.PI / 8) * rr), y = Math.round(sp.cy + Math.sin(a * Math.PI / 8) * rr); if (x < 0 || y < 0 || x >= W || y >= H) continue; ring.push(sm[y * W + x]); }
      if (ring.length < 10) continue; const mean = ring.reduce((t, v) => t + v, 0) / ring.length, spread = Math.sqrt(ring.reduce((t, v) => t + (v - mean) ** 2, 0) / ring.length);
      if (spread <= Math.max(3, grain * 3) && sp.depth < mean) out.push({ x: sp.cx / k, y: sp.cy / k, r: (sp.R + 1.5) / k, depth: Math.round(sp.depth) }); }
    return out;
  }
  function removeDust(L, sens = 'normal') {
    const id = paintable(L), pic = imageFor(id); if (!ready(pic)) throw new Error(`${L.name}'s picture is still loading`);
    const [w, h] = sizeOf(pic), spots = findSpots(pic, w, h, sens); if (!spots.length) return { spots: [] };
    const c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(pic, 0, 0); const img = g.getImageData(0, 0, w, h), hole = new Uint8Array(w * h);
    for (const s of spots) { const r = s.r + 1.5; for (let y = Math.max(0, Math.floor(s.y - r)); y <= Math.min(h - 1, Math.ceil(s.y + r)); y++) for (let x = Math.max(0, Math.floor(s.x - r)); x <= Math.min(w - 1, Math.ceil(s.x + r)); x++) if ((x - s.x) ** 2 + (y - s.y) ** 2 <= r * r) hole[y * w + x] = 1; }
    const got = Inpaint.fill(img, hole, { seed: (S.assets[id].paint.length + 3) * 7919 }); if (!got) return { spots: [] };
    // only the spots take the fill
    const pc = canvasOf(got.img.width, got.img.height), pg = pc.getContext('2d', { willReadFrequently: true }); pg.putImageData(got.img, 0, 0);
    const pd = pg.getImageData(0, 0, pc.width, pc.height); for (let y = 0; y < pc.height; y++) for (let x = 0; x < pc.width; x++) if (!hole[(got.y + y) * w + got.x + x]) pd.data[(y * pc.width + x) * 4 + 3] = 0; pg.putImageData(pd, 0, 0);
    const px = pc.toDataURL('image/png'); PATCH.set(px, pc); add(L, { do: 'fillaround', at: [got.x, got.y], px });
    return { spots: spots.map(s => ({ x: Math.round(s.x), y: Math.round(s.y), size: Math.round(s.r * 2) })) };
  }
  const dustCan = L => L?.type === 'image' && !!L.p.asset;
  (window.LAYER_MENU ||= []).push(L => dustCan(L) ? [{ label: 'Take out dust spots', act: () => { try { const r = removeDust(L); refresh(); status(r.spots.length ? `Took out ${r.spots.length} dust spot${r.spots.length === 1 ? '' : 's'} (undo puts them back)` : 'No dust spots found'); } catch (e) { status(e.message); } } }] : []);
  COMMANDS.push({ group: 'Image', label: 'Take out dust spots', keys: [], run: () => { const L = cur(); if (!dustCan(L)) return status('Pick a picture layer'); try { const r = removeDust(L); refresh(); status(r.spots.length ? `Took out ${r.spots.length} dust spot${r.spots.length === 1 ? '' : 's'}` : 'No dust spots found'); } catch (e) { status(e.message); } } });
  LIVE.ops.remove_dust = async a => {
    const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === String(a.layer)); if (!dustCan(L)) throw new Error(`No picture layer ${JSON.stringify(a.layer)}`);
    if (!ready(imageFor(L.p.asset))) await new Promise(r => setTimeout(r, 400));
    const sens = ['low', 'normal', 'high'].includes(a.sensitivity) ? a.sensitivity : 'normal';
    if (a.find_only) { const pic = imageFor(paintable(L)), [w, h] = sizeOf(pic); const sp = findSpots(pic, w, h, sens); return { ok: true, found: sp.length, spots: sp.map(s => ({ x: Math.round(s.x), y: Math.round(s.y), size: Math.round(s.r * 2) })) }; }
    const r = removeDust(L, sens); refresh(); return { ok: true, message: r.spots.length ? `Took out ${r.spots.length} dust spots on ${L.name}` : 'No dust spots found', taken_out: r.spots.length, spots: r.spots };
  };

  // what is selected (or the whole picture), as an image layer of its own right above, in the same place
  async function toLayer(L, name) {
    const id = L.p.asset, im = imageFor(id); if (!ready(im)) return null;
    const [w, h] = sizeOf(im), sel = selection(L), c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    if (sel) { g.globalCompositeOperation = 'destination-in'; g.drawImage(sel, 0, 0); }
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), nid = await keepPicture(blob, (name || L.name + ' piece') + '.png');
    const X = JSON.parse(JSON.stringify(L)); X.id = uid++; X.name = name || L.name + ' piece'; X.p.asset = nid;
    S.layers.splice(S.layers.indexOf(L) + 1, 0, X); refresh(); status(`Copied ${sel ? 'the selection' : 'the picture'} to ${X.name}`);
    return X;
  }

  const MASK_TOOLS = new Set(['brush', 'bucket', 'gradient', 'rect', 'ellipse', 'lasso']);
  // paint a layer's mask: black hides, white shows
  function enterMask(L) {
    if (!L) return status('Select a layer to paint its mask');
    if (['group', 'camera'].includes(L.type)) return status(`A ${L.type} has no mask to paint`);
    if (L.locked) return status(`${L.name} is locked`);
    if (typeof PhotoTools !== 'undefined') PhotoTools.end(true);
    if (tool) end(true);
    ensureMask(L);
    tool = { id: L.id, target: 'mask', ...keep, mode: MASK_TOOLS.has(keep.mode) ? keep.mode : 'brush', color: '#000000', drag: null, hover: null };
    barHTML(); bar.hidden = false; over.hidden = false; place(); render(); paintOver();
    status('Mask: paint black to hide the layer, white to show it (X swaps); B brush, G bucket, M or L to select; red shows what is hidden. Esc when done');
  }
  function enter(L) {
    if (!L) return status('Select a picture to paint on it');
    if (L.type !== 'image') return status(`${L.name} is not a picture: turn it into one first (Turn into a picture)`);
    if (L.locked) return status(`${L.name} is locked`);
    if (!ready(imageFor(L.p.asset))) return status(`${L.name}'s picture is still loading: try again in a moment`);
    if (typeof PhotoTools !== 'undefined') PhotoTools.end(true);
    if (tool) end(true);
    tool = { id: L.id, target: 'picture', ...keep, drag: null, hover: null };
    barHTML(); bar.hidden = false; over.hidden = false; place(); paintOver();
    status('Paint: B brush, E eraser (twice: background eraser), G bucket, M rectangle or ellipse, L lasso (twice: magnetic), W wand, K subject, Y colour range, Q liquify, S clone, J heal, O light and dark, R soften, sharpen and smudge; ⇧ adds to a selection, ⌥ takes away; [ and ] size. Esc when done');
  }
  function end(quiet) { if (!tool) return; tool = null; over.hidden = true; bar.hidden = true; paintOver(); if (!quiet) status('Done painting'); }

  // ----- pointer -----
  const srcAt = (L, e) => { const [x, y] = toCanvas(e); return toSrc(L, x, y); };
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !tool) return; const L = layerOf(); if (!L) return end();
    e.stopImmediatePropagation(); e.preventDefault(); place();
    if (onMask()) ensureMask(L);
    const p = srcAt(L, e); if (!p) return;
    const m = tool.mode, sm = e.shiftKey ? 'add' : e.altKey ? 'subtract' : undefined;
    // a vanishing point's ring, picked up to move
    if (perspOn()) { const pic = surface(L), [w, h] = pic && ready(pic) ? sizeOf(pic) : [0, 0], r = cv.getBoundingClientRect(), [ex, ey] = toCanvas(e);
      const i = w ? vpsOf(w, h).findIndex(v => { const [x, y] = toCanvasPt(L, v[0], v[1]); return Math.hypot((x - ex) * r.width / S.w, (y - ey) * r.height / S.h) <= 11; }) : -1;
      if (i >= 0) { tool.drag = { mode: 'vp', i, w, h }; try { cv.setPointerCapture(e.pointerId); } catch {} return paintOver(); } }
    if ((m === 'brush') && e.altKey) {
      // the colour under the brush, as the brush's colour
      if (onMask()) { tool.color = tool.color === '#000000' ? '#ffffff' : '#000000'; sync(); return; }
      const im = imageFor(L.p.asset), c = canvasOf(1, 1), g = c.getContext('2d'); g.drawImage(im, -Math.round(p[0]), -Math.round(p[1])); const d = g.getImageData(0, 0, 1, 1).data;
      tool.color = keep.color = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''); sync(); return;
    }
    if ((m === 'clone' || m === 'heal') && e.altKey && !onMask()) {
      // where to copy from; the first stroke after it sets how far away that is, and later strokes keep the same distance
      tool.src = keep.src = [r1(p[0]), r1(p[1])]; tool.from = keep.from = null; sync(); return status('Now paint where it should go');
    }
    if ((m === 'clone' || m === 'heal') && !tool.src) return status('⌥-click the spot to copy from first');
    if (m === 'redeye' && !onMask()) { const at = [r1(p[0]), r1(p[1])]; if (!redAt(L, at, tool.size)) return status('No red pupil in the circle there: click in the middle of the red, with the circle round the eye');
      add(L, { do: 'redeye', at, size: Math.round(tool.size), darken: Math.round(tool.dark ?? 50) }); refresh(); sync(); return paintOver(); }
    if (m === 'bucket') { addTo(L, { do: 'bucket', at: [r1(p[0]), r1(p[1])], color: tool.color, tolerance: tool.tol, opacity: tool.opacity }); refresh(); sync(); return paintOver(); }
    if (m === 'range' && !onMask()) return rangeSelect(L, [r1(p[0]), r1(p[1])], sm);
    if (m === 'wand' && !onMask()) { add(L, { do: 'select', kind: 'wand', at: [r1(p[0]), r1(p[1])], tolerance: tool.tol, ...(sm ? { mode: sm } : {}) }); refresh(); sync(); return paintOver(); }
    if (onMask() && m === 'brush') {
      const S0 = maskSurface(L), before = canvasOf(S0.cv.width, S0.cv.height); before.getContext('2d').drawImage(S0.cv, 0, 0);
      tool.drag = { mode: m, points: [ptOf(p, e, m)], before, id: 'm' + L.id, mask: true, lazy: p.slice(), sym: symFor(before.width, before.height), persp: perspFor(e, before.width, before.height) };
      try { cv.setPointerCapture(e.pointerId); } catch {}
      drawLive(L); return;
    }
    if (onMask() && !MASK_TOOLS.has(m)) return;
    // the patch tool, armed: this drag moves the selection's outline onto the part to mend it with
    if (tool.patchArm && !onMask() && selection(L)) { tool.drag = { mode: 'patch', from: p, to: p }; try { cv.setPointerCapture(e.pointerId); } catch {} return paintOver(); }
    if (STROKING.has(m)) {
      if ((m === 'clone' || m === 'heal') && !tool.from) tool.from = keep.from = [r1(tool.src[0] - p[0]), r1(tool.src[1] - p[1])];
      const id = paintable(L), im = imageFor(id); if (!ready(im) || !im._sig) { refresh(false, false); }
      const pic = imageFor(id), [w, h] = sizeOf(pic), before = canvasOf(w, h); before.getContext('2d').drawImage(pic, 0, 0);
      tool.drag = { mode: m, points: [ptOf(p, e, m)], before, id, lazy: p.slice(), ...(m === 'brush' || m === 'erase' ? { sym: symFor(w, h), persp: perspFor(e, w, h) } : {}) };
      try { cv.setPointerCapture(e.pointerId); } catch {}
      // pucker, bloat and twirl go on while the brush is held still
      if (m === 'liquify' && tool.liq !== 'push') tool.drag.hold = setInterval(() => { const d = tool?.drag; if (!d) return; d.points.push(d.points[d.points.length - 1].slice()); drawLive(L); }, 60);
      drawLive(L); return;
    }
    tool.drag = { mode: m, from: p, to: p, points: [[r1(p[0]), r1(p[1])]], sm };
    // the magnetic lasso: the line clings to the picture's edges (livewire.js)
    if (m === 'lasso' && tool.lassoKind === 'magnetic' && !onMask() && typeof Livewire !== 'undefined') {
      const pic = imageFor(L.p.asset); if (ready(pic)) { tool.drag.mag = Livewire.start(pic, p); tool.drag.points = Livewire.points(tool.drag.mag); }
    }
    try { cv.setPointerCapture(e.pointerId); } catch {}
  }, true);
  // the perspective guides: on for the brush and eraser while one is chosen; its points on a W by H picture
  function perspOn() { return !!tool && tool.persp && tool.persp !== 'off' && (tool.mode === 'brush' || tool.mode === 'erase') && !!VP0[tool.persp]; }
  function vpsOf(w, h) { const k = tool.persp, f = tool.vps?.[k]?.length === VP0[k].length ? tool.vps[k] : VP0[k]; return f.map(([x, y]) => [x * w, y * h]); }
  // what a stroke may run along, from the guides as it starts (none with ⇧ held)
  const perspFor = (e, w, h) => perspOn() && !e.shiftKey ? { vps: vpsOf(w, h), kind: tool.persp } : null;
  // a stroke held to its line: the line is picked once the pointer has moved far enough to tell which way it heads,
  // the one closest in angle among the lines to each point (and straight up for one and two points, across for one)
  function snapTo(d, f) {
    const P = d.persp, s0 = d.points[0]; if (!P || !f) return f;
    if (!d.dir) { const dx = f[0] - s0[0], dy = f[1] - s0[1], n = Math.hypot(dx, dy); if (n < Math.max(6, tool.size * .3)) return null;
      const dirs = P.vps.map(v => [v[0] - s0[0], v[1] - s0[1]]); if (P.kind !== '3') dirs.push([0, 1]); if (P.kind === '1') dirs.push([1, 0]);
      let best = null, bd = -1; for (const q of dirs) { const m = Math.hypot(q[0], q[1]); if (m < 1e-6) continue; const c = Math.abs((q[0] * dx + q[1] * dy) / (m * n)); if (c > bd) { bd = c; best = [q[0] / m, q[1] / m]; } }
      if (!best) return f; d.dir = best; }
    const t = (f[0] - s0[0]) * d.dir[0] + (f[1] - s0[1]) * d.dir[1];
    return [r1(s0[0] + t * d.dir[0]), r1(s0[1] + t * d.dir[1]), ...f.slice(2)];
  }
  // the mirror for a stroke on a W by H picture, about its middle
  const symFor = (w, h) => tool.sym && tool.sym !== 'off' ? { kind: tool.sym, at: [r1(w / 2), r1(h / 2)], ...(tool.sym === 'radial' ? { n: Math.round(tool.symN || 6) } : {}) } : null;
  // a point as kept: a pen's pressure goes with it on brush and eraser strokes, when Pen pressure is on
  const r2 = v => Math.round(v * 100) / 100;
  const ptOf = (p, e, mode) => e.pointerType === 'pen' && tool.press && (mode === 'brush' || mode === 'erase') && e.pressure > 0 ? [r1(p[0]), r1(p[1]), r2(e.pressure)] : [r1(p[0]), r1(p[1])];
  // Smoothing: the line follows the pointer on a string as long as SMOOTH% of the brush (and at least a few pixels),
  // so a shaky hand draws a steady line; the stroke catches up with the pointer where it is let go
  function follow(d, p, e) {
    if (!(tool.smooth > 0)) return ptOf(p, e, d.mode);
    const R = tool.smooth / 100 * Math.max(12, tool.size * 1.5), q = d.lazy || p, dx = p[0] - q[0], dy = p[1] - q[1], L = Math.hypot(dx, dy);
    if (L <= R) return null;
    d.lazy = [q[0] + dx * (L - R) / L, q[1] + dy * (L - R) / L]; return ptOf(d.lazy, e, d.mode);
  }
  // the step a stroke makes, as drawn and as kept
  function strokeOp(d, kept) {
    const n = v => kept ? Math.round(v) : v;
    if (d.mode === 'liquify') return { do: 'liquify', mode: tool.liq, points: d.points, size: n(tool.size), strength: n(tool.strength) };
    if (d.mode === 'clone' || d.mode === 'heal') return { do: d.mode, points: d.points, from: tool.from, size: n(tool.size), hardness: n(tool.hard), opacity: n(tool.opacity) };
    if (d.mode === 'tone') return { do: 'tone', mode: tool.tone, points: d.points, size: n(tool.size), strength: n(tool.strength), ...(tool.tone === 'colour' ? { color: tool.color } : {}) };
    if (d.mode === 'focus') return { do: 'focus', mode: tool.focus, points: d.points, size: n(tool.size), strength: n(tool.strength) };
    if (d.mode === 'mixer') return { do: 'mixer', points: d.points, size: n(tool.size), color: tool.color, wet: n(tool.wet), load: n(tool.load) };
    if (d.mode === 'bgerase') return { do: 'bgerase', points: d.points, size: n(tool.size), hardness: n(tool.hard), tolerance: n(tool.tol), sample: tool.bgSample || 'once', join: tool.bgJoin || 'joined' };
    return { do: d.mode, points: d.points, size: n(tool.size), hardness: n(tool.hard), opacity: n(tool.opacity), ...(d.mode === 'brush' || !kept ? { color: tool.color } : {}), ...(d.sym ? { sym: d.sym } : {}), ...(tool.tip && tool.tip !== 'round' ? { tip: tool.tip } : {}) };
  }
  // the stroke as it is drawn: the picture before it, with the stroke so far laid on
  function drawLive(L) {
    const d = tool.drag, M0 = d.mask ? MASKS.get(L.id) : null, pic = d.mask ? M0?.cv : IMG[d.id]; if (!pic?.getContext) return;
    if (M0) M0.alpha = null;
    const [w, h] = sizeOf(pic), c = pic.getContext('2d', { willReadFrequently: true });
    c.globalCompositeOperation = 'copy'; c.drawImage(d.before, 0, 0); c.globalCompositeOperation = 'source-over';
    BASE_NOW = d.mask ? null : plainImage(S.assets?.[d.id]?.base || d.id); try { apply(c, strokeOp(d, false), SEL.get(d.id) || null, w, h); } finally { BASE_NOW = null; } render();
  }
  cv.addEventListener('pointermove', e => {
    if (!tool) return; const L = layerOf(); if (!L) return; e.stopImmediatePropagation();
    tool.hover = toCanvas(e); const d = tool.drag;
    if (d?.mode === 'vp') { const p = srcAt(L, e); if (p) { const k = tool.persp, cur0 = vpsOf(d.w, d.h).map(([x, y]) => [x / d.w, y / d.h]);
      cur0[d.i] = [Math.round(p[0] / d.w * 1000) / 1000, Math.round(p[1] / d.h * 1000) / 1000]; tool.vps = keep.vps = { ...tool.vps, [k]: cur0 }; } paintOver(); return; }
    if (d) { const p = srcAt(L, e); if (p) {
      if (STROKING.has(d.mode) || d.mask) { const f = snapTo(d, follow(d, p, e)), q = d.points[d.points.length - 1]; if (f && Math.hypot(f[0] - q[0], f[1] - q[1]) >= Math.max(1, tool.size * .1)) { d.points.push(f); drawLive(L); } }
      else if (d.mode === 'lasso' && d.mag) { Livewire.move(d.mag, p); d.points = Livewire.points(d.mag); }
      else if (d.mode === 'lasso') d.points.push([r1(p[0]), r1(p[1])]);
      else d.to = p; } }
    ants = (ants + 1) % 64; paintOver();
  }, true);
  cv.addEventListener('pointerup', e => {
    if (!tool) return; const L = layerOf(); if (!L) return; e.stopImmediatePropagation();
    const d = tool.drag; tool.drag = null; if (!d) return;
    if (d.mode === 'vp') return paintOver();
    if ((STROKING.has(d.mode) || d.mask) && tool.smooth > 0) { const p0 = srcAt(L, e), q = d.points[d.points.length - 1], p = p0 && d.persp ? (d.dir ? snapTo(d, p0) : null) : p0; if (p && Math.hypot(p[0] - q[0], p[1] - q[1]) >= 1) d.points.push(q.length > 2 ? [r1(p[0]), r1(p[1]), q[2]] : [r1(p[0]), r1(p[1])]); }
    if (d.mask) {
      const P = L.pmask, op = { do: 'brush', points: d.points, size: Math.round(tool.size), hardness: Math.round(tool.hard), opacity: Math.round(tool.opacity), color: tool.color, ...(d.sym ? { sym: d.sym } : {}), ...(tool.tip && tool.tip !== 'round' ? { tip: tool.tip } : {}) };
      P.paint.push(fixOp(op)); SIG.delete(P.paint); const m = MASKS.get(L.id); if (m) { m.sig = sigOf(P.paint); m.alpha = null; }
      refresh(); sync(); return paintOver();
    }
    if (d.hold) clearInterval(d.hold);
    if (STROKING.has(d.mode)) {
      const A = S.assets[d.id], op = strokeOp(d, true);
      A.paint.push(fixOp(withBand(op))); SIG.delete(A.paint); const im = IMG[d.id]; if (im) im._sig = sigOf(A.paint);
      refresh(); sync(); return paintOver();
    }
    if (d.mode === 'gradient') {
      if (Math.hypot(d.to[0] - d.from[0], d.to[1] - d.from[1]) < 1) { sync(); return paintOver(); }
      const two = onMask() ? (tool.color === '#000000' ? '#ffffff' : '#000000') : tool.gradTo === 'color' ? tool.color2 : null;
      addTo(L, { do: 'gradient', kind: tool.grad, a: [r1(d.from[0]), r1(d.from[1])], b: [r1(d.to[0]), r1(d.to[1])], color: tool.color, ...(two ? { color2: two } : {}), opacity: Math.round(tool.opacity) });
      refresh(); sync(); return paintOver();
    }
    if (d.mode === 'patch') { tool.patchArm = false; const by = [Math.round(d.to[0] - d.from[0]), Math.round(d.to[1] - d.from[1])];
      if (Math.hypot(by[0], by[1]) < 2) { sync(); status('Patch: drag the selection further, onto the part to mend it with'); return paintOver(); }
      add(L, { do: 'patch', from: by }); refresh(); sync(); status(`Mended from ${Math.round(Math.hypot(by[0], by[1]))} px away`); return paintOver(); }
    if (d.mag) { const p = srcAt(L, e); if (p) Livewire.move(d.mag, p); d.points = Livewire.points(d.mag, true); }
    const box = [r1(d.from[0]), r1(d.from[1]), r1(d.to[0]), r1(d.to[1])];
    if (d.mode === 'lasso' ? d.points.length < 3 : Math.abs(box[2] - box[0]) < 1 || Math.abs(box[3] - box[1]) < 1) {
      // a click with a selecting tool: nothing selected
      if (selection(L)) { addTo(L, { do: 'deselect' }); refresh(); } sync(); return paintOver();
    }
    if (d.mode === 'subject') {
      status('Finding the subject in the box…'); paintOver();
      setTimeout(() => { try { const t0 = performance.now(), op = subjectOp(L, box, d.sm); add(L, op); refresh(); sync(); paintOver(); status(`Subject selected (${Math.round(performance.now() - t0)} ms): add to it with ⇧, take away with ⌥, or draw the box again`); }
        catch (e) { status(e.message); sync(); paintOver(); } }, 30);
      return;
    }
    addTo(L, { do: 'select', kind: d.mode, ...(d.mode === 'lasso' ? { points: d.points } : { box }), ...(d.sm ? { mode: d.sm } : {}) });
    refresh(); sync(); paintOver();
  }, true);
  // a Subject selection step: the subject inside BOX found in the picture as it stands (subject.js), kept as a picture
  function subjectOp(L, box, sm) {
    const id = paintable(L), pic = imageFor(id); if (!ready(pic)) throw new Error(`${L.name}'s picture is still loading`);
    const [w, h] = sizeOf(pic), c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(pic, 0, 0);
    const r = Subject.cut(g.getImageData(0, 0, w, h), box), m = canvasOf(w, h), mg = m.getContext('2d'), img = mg.createImageData(w, h), D = img.data;
    let n = 0; for (let i = 0; i < w * h; i++) { const a = r.alpha[i]; if (a) { D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = 255; D[i * 4 + 3] = a; if (a > 127) n++; } }
    if (!n) throw new Error('No subject found in that box: draw it round the subject, with a little background inside its edges');
    mg.putImageData(img, 0, 0); const px = m.toDataURL('image/png'); PATCH.set(px, m);
    return { do: 'select', kind: 'subject', box: box.map(r1), px, ...(sm ? { mode: sm } : {}) };
  }
  cv.addEventListener('pointerleave', () => { if (tool && !tool.drag) { tool.hover = null; paintOver(); } });
  addEventListener('keydown', e => {
    if (!tool || document.querySelector('.modal-wrap, .palette') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    const k = e.key, mod = e.metaKey || e.ctrlKey, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === 'Escape' || k === 'Enter') { stop(); return end(); }
    if (mod && k.toLowerCase() === 'd') { stop(); return act('deselect'); }
    if (mod && e.shiftKey && k.toLowerCase() === 'i') { stop(); return act('invert'); }
    if (mod && k.toLowerCase() === 'j') { stop(); return act('copy'); }
    if (!mod && k.toLowerCase() === 'x' && onMask()) { stop(); tool.color = tool.color === '#000000' ? '#ffffff' : '#000000'; sync(); return paintOver(); }
    if (mod && k.toLowerCase() === 'z') { stop(); undoRedo(e.shiftKey ? 1 : -1); sync(); return paintOver(); }
    if (mod) return;
    if ((k === 'Backspace' || k === 'Delete') && e.shiftKey && !onMask()) { stop(); return act('around'); }
    if (k === 'Backspace' || k === 'Delete') { stop(); return act('clear'); }
    if (k === '[' || k === ']') { stop(); tool.size = keep.size = clamp(tool.size * (k === ']' ? 1.2 : 1 / 1.2), 1, 400); sync(); return paintOver(); }
    if (k.toLowerCase() === 'g') { stop(); tool.mode = keep.mode = tool.mode === 'bucket' ? 'gradient' : 'bucket'; sync(); return paintOver(); }
    if (k.toLowerCase() === 'l' && tool.mode === 'lasso' && !onMask()) { stop(); tool.lassoKind = keep.lassoKind = tool.lassoKind === 'magnetic' ? 'free' : 'magnetic'; sync(); return paintOver(); }
    const pick = { b: tool.mode === 'brush' ? 'mixer' : 'brush', e: tool.mode === 'erase' ? 'bgerase' : 'erase', l: 'lasso', w: 'wand', k: 'subject', y: 'range', q: 'liquify', s: 'clone', j: tool.mode === 'heal' ? 'redeye' : 'heal', o: 'tone', r: 'focus' }[k.toLowerCase()];
    if (pick && (!onMask() || MASK_TOOLS.has(pick))) { stop(); tool.mode = keep.mode = pick; sync(); return paintOver(); }
    if (k.toLowerCase() === 'm') { stop(); tool.mode = keep.mode = tool.mode === 'rect' ? 'ellipse' : 'rect'; sync(); return paintOver(); }
  }, true);

  // ===== any layer as a picture of what it shows =====
  async function rasterize(L, t = time) {
    if (!L || ['group', 'camera', 'adjust'].includes(L.type)) throw new Error('Pick a layer that draws something');
    await Fonts.ready?.(S.layers); await seekVideos(t);
    const W = S.w, H = S.h, c = canvasOf(W, H), g = c.getContext('2d', { willReadFrequently: true }), i = S.layers.indexOf(L);
    g.save(); if (finishes(L)) finishLayer(g, L, t, i); else drawLayer(g, L, t); g.restore();
    const { data } = g.getImageData(0, 0, W, H); let l = W, tp = H, r = -1, b = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3]) { if (x < l) l = x; if (x > r) r = x; if (y < tp) tp = y; if (y > b) b = y; }
    if (r < 0) throw new Error(`${L.name} shows nothing at ${fmtTime(t)}`);
    const w = r - l + 1, h = b - tp + 1, cut = canvasOf(w, h); cut.getContext('2d').drawImage(c, -l, -tp);
    const blob = await new Promise(res => cut.toBlob(res, 'image/png')), id = await keepPicture(blob, L.name + '.png');
    const P = makeLayer('image', { asset: id, x: l + w / 2, y: tp + h / 2, w, h, radius: 0, strokeWidth: 0 }, L.name);
    S.layers.pop(); S.layers.splice(i, 1, P);
    Object.assign(P, { in: L.in, out: L.out, parent: L.parent, hidden: L.hidden, ...(L.blend ? { blend: L.blend } : {}) });
    if (sel === L.id) sel = P.id;
    return P;
  }

  // ===== commands, the inspector's button, and the agents' side =====
  const paintCmd = { group: 'Image', label: 'Paint and select on the picture', keys: ['shift+i'], run: () => tool ? end() : enter(cur()) };
  COMMANDS.push(paintCmd); BINDINGS.set('shift+i', paintCmd);
  document.getElementById('props')?.addEventListener('click', e => {
    if (e.target.closest('[data-pixels]')) { e.stopPropagation(); enter(cur()); }
    if (e.target.closest('[data-pmask]')) { e.stopPropagation(); enterMask(cur()); }
    if (e.target.closest('[data-pmask-off]')) { e.stopPropagation(); const L = cur(); if (L?.pmask) { if (tool?.id === L.id && onMask()) end(true); delete L.pmask; MASKS.delete(L.id); refresh(); status(`${L.name} has no painted mask now`); } }
  });
  COMMANDS.push({ group: 'Layer', label: 'Paint a mask on the layer', keys: [], run: () => tool && onMask() ? end() : enterMask(cur()) });
  COMMANDS.push({ group: 'Image', label: 'Turn into a picture (to paint on it)', keys: [], run: async () => {
    const L = cur(); try { const P = await rasterize(L); refresh(); status(`${P.name} is a picture now: paint on it with Paint and select`); } catch (e) { status(e.message); } } });
  const findL = ref => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === String(ref)); if (!L) throw new Error(`No layer ${JSON.stringify(ref)}`); return L; };
  const OPS = new Set(['brush', 'erase', 'bgerase', 'patch', 'bucket', 'gradient', 'select', 'deselect', 'invert', 'refine', 'fill', 'clear', 'liquify', 'clone', 'heal', 'tone', 'focus', 'savesel', 'loadsel', 'delsel', 'redeye', 'mixer']);
  const STEP_NAMES = { save_selection: 'savesel', load_selection: 'loadsel', forget_selection: 'delsel' };
  let filled = null;
  Object.assign(LIVE.ops, {
    // the perspective guides painting shows: KIND off, one, two or three; POINTS the vanishing points as shares of the
    // picture's width and height ([0.5, 0.4] is the middle, a little above), one for each, or left out to keep them
    perspective_guides: a => {
      const kind = { off: 'off', one: '1', two: '2', three: '3', 1: '1', 2: '2', 3: '3' }[String(a.kind ?? '')];
      if (!kind) throw new Error('kind is off, one, two or three');
      if (a.points != null) { const n = kind === 'off' ? 0 : +kind;
        if (!Array.isArray(a.points) || a.points.length !== n || !a.points.every(q => Array.isArray(q) && q.length === 2 && q.every(v => Number.isFinite(+v) && Math.abs(+v) <= 20)))
          throw new Error(`points is ${n} [x, y] pair${n === 1 ? '' : 's'}, as shares of the picture (0 to 1 inside it)`);
        if (n) keep.vps = { ...keep.vps, [kind]: a.points.map(q => q.map(Number)) }; }
      keep.persp = kind; if (tool) { tool.persp = kind; tool.vps = keep.vps; sync(); paintOver(); }
      return { ok: true, message: kind === 'off' ? 'No perspective guides' : `${PERSP.find(([k]) => k === kind)[1]} perspective guides at ${JSON.stringify((keep.vps[kind] || VP0[kind]))}; brush and eraser strokes follow them` };
    },
    // steps of paint on a picture layer, in the picture's own pixels (0,0 its top left)
    paint_pixels: async a => {
      const L = findL(a.layer); if (L.type !== 'image') throw new Error(`"${L.name}" is a ${L.type} layer: turn it into a picture first (rasterize_layer)`);
      if (!ready(imageFor(L.p.asset))) await new Promise(r => setTimeout(r, 400));
      const im = imageFor(L.p.asset); if (!ready(im)) throw new Error(`${L.name}'s picture is still loading`);
      const [w, h] = sizeOf(im); let n = 0, piece = null;
      for (const s of a.steps || []) {
        const op = { ...s, do: STEP_NAMES[s.do] || s.do };
        if (['savesel', 'loadsel', 'delsel'].includes(op.do)) { if (!String(op.name || '').trim()) throw new Error(`A ${s.do} step needs name`); op.name = String(op.name).trim();
          if (op.do === 'loadsel') { op.mode = op.mode || 'new'; if (!['new', 'add', 'subtract', 'intersect'].includes(op.mode)) throw new Error('mode is new, add, subtract or intersect');
            if (!savedNames(S.assets[L.p.asset]?.paint).includes(op.name)) throw new Error(`No saved selection "${op.name}" on ${L.name}`); } }
        if (op.do === 'copy_to_layer') { imageFor(L.p.asset); piece = await toLayer(L, s.name); continue; }
        if (op.do === 'fill_around') { imageFor(L.p.asset); filled = fillAround(L); n++; continue; }
        if (op.do === 'move_out') { if (!selection(L)) throw new Error('A move_out step needs something selected first (a select step)');
          const by = Array.isArray(s.by) && s.by.length === 2 && s.by.every(v => Number.isFinite(+v)) ? s.by.map(Number) : [0, 0];
          imageFor(L.p.asset); piece = await toLayer(L, s.name || L.name + ' moved'); filled = fillAround(L); n++;
          piece.p.x += by[0] * Math.abs(L.p.w) / w; piece.p.y += by[1] * Math.abs(L.p.h) / h; continue; }
        if (op.do === 'fill_with_picture') { if (!s.picture && !s.url) throw new Error('A fill_with_picture step needs picture (a PNG or JPEG as base64) or url');
          const blob = s.url ? await (await fetch(s.url)).blob() : new Blob([Uint8Array.from(atob(String(s.picture).replace(/^data:[^,]*,/, '')), c => c.charCodeAt(0))]);
          imageFor(L.p.asset); filled = await fillWithPicture(L, blob, s.fit === 'stretch' ? 'stretch' : 'cover'); n++; continue; }
        if (op.do === 'fill_from_words') { if (!String(s.prompt || '').trim()) throw new Error('A fill_from_words step needs prompt');
          imageFor(L.p.asset); filled = await fillFromWords(L, s.prompt, s.maker); n++; continue; }
        if (!OPS.has(op.do)) throw new Error(`Unknown step "${op.do}": brush, erase, bucket, gradient, liquify, clone, heal, tone, focus, select, deselect, invert, refine, fill, clear, redeye, fill_around, move_out, fill_with_picture, fill_from_words, copy_to_layer, save_selection, load_selection or forget_selection`);
        if (op.do === 'select' && op.kind === 'range') { op.range ||= 'sampled'; if (!CRANGES.some(([k]) => k === op.range)) throw new Error(`range is ${CRANGES.map(([k]) => k).join(', ')}`);
          if (op.range === 'sampled' && !(op.at?.length || op.colors?.length)) throw new Error('A sampled colour range needs at: [[x, y], ...] points to take the colours from, or colors: ["#rrggbb", ...]'); }
        if (op.do === 'gradient' && !([op.a, op.b].every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)))) throw new Error('A gradient step needs a: [x, y] where it starts and b: [x, y] where it ends');
        if (op.band_size != null) { op.bandSize = op.band_size; delete op.band_size; }
        if (op.band != null) { if (!['whole', 'tone', 'texture'].includes(op.band)) throw new Error('band is whole, tone or texture');
          if (!BANDED.has(op.do)) throw new Error(`band works with brush, clone, heal, tone and focus steps, not ${op.do}`); op.bandSize = Math.max(1, Math.min(60, +op.bandSize || 6)); }
        if (op.do === 'redeye') { if (!(Array.isArray(op.at) && op.at.length === 2 && op.at.every(Number.isFinite))) throw new Error('A redeye step needs at: [x, y], the middle of the red pupil');
          op.size = Math.max(4, Math.min(800, +op.size || 40)); op.darken = Math.max(0, Math.min(100, op.darken ?? 50)); imageFor(L.p.asset);
          if (!redAt(L, op.at, op.size)) throw new Error(`No red pupil within ${op.size / 2} px of ${JSON.stringify(op.at)}: give at the middle of the red, and a size that takes in the whole eye`); }
        if (op.tip != null && !allTips().some(([k]) => k === op.tip)) throw new Error(`tip is ${allTips().map(([k]) => k).join(', ')}`);
        if ((op.do === 'clone' || op.do === 'heal') && !(Array.isArray(op.from) && op.from.length === 2 && op.from.every(Number.isFinite)))
          throw new Error(`A ${op.do} step needs from: [dx, dy], how far the spot to copy from is from where the stroke goes`);
        if (op.do === 'select' && !['rect', 'ellipse', 'lasso', 'magnetic', 'wand', 'subject', 'range'].includes(op.kind)) throw new Error('A select step needs kind: rect, ellipse, lasso, magnetic, wand, subject or range');
        if (op.do === 'patch' && !(Array.isArray(op.from) && op.from.length === 2 && op.from.every(Number.isFinite))) throw new Error('A patch step needs from: [dx, dy], how far away the part to mend the selection with is');
        if (op.do === 'select' && op.kind === 'magnetic') {
          // a rough outline laid onto the picture's edges, kept as the lasso it makes
          const pic = imageFor(L.p.asset); if (!ready(pic)) throw new Error(`${L.name}'s picture is still loading`);
          op.points = Livewire.trace(pic, op.points, { reach: Math.max(1, Math.min(30, +op.reach || 6)) }); op.kind = 'lasso'; delete op.reach;
        }
        if (op.do === 'select' && op.kind === 'subject') {
          if (!(Array.isArray(op.box) && op.box.length === 4 && op.box.every(Number.isFinite))) throw new Error('A subject step needs box: [x0, y0, x1, y1], a box round the subject');
          imageFor(L.p.asset); Object.assign(op, subjectOp(L, op.box, op.mode));
        }
        add(L, op); imageFor(L.p.asset); n++;
      }
      refresh();
      const r = { ok: true, message: `${n} step${n === 1 ? '' : 's'} of paint on ${L.name}`, layer: L.id, width: w, height: h, steps: S.assets[L.p.asset]?.paint?.length || 0, selected: !!selection(L, false), saved_selections: savedNames(S.assets[L.p.asset]?.paint), ...(piece ? { new_layer: piece.id } : {}), ...(filled ? { filled } : {}) };
      filled = null; return r;
    },
    // steps of paint on a layer's mask, in the mask's own pixels over the layer's box (its size is in the answer):
    // black (or show: false) hides, white (or show: true) shows; remove: true takes the mask off
    paint_mask: async a => {
      const L = findL(a.layer); if (['group', 'camera'].includes(L.type)) throw new Error(`A ${L.type} has no mask to paint`);
      if (a.remove) { delete L.pmask; MASKS.delete(L.id); refresh(); return { ok: true, message: `${L.name} has no painted mask now`, layer: L.id }; }
      const P = ensureMask(L); let n = 0;
      for (const s of a.steps || []) {
        const op = { ...s }; if ('show' in op) { op.color = op.show ? '#ffffff' : '#000000'; delete op.show; }
        if (op.do === 'erase' || op.do === 'copy_to_layer' || op.do === 'redeye') throw new Error(`On a mask, paint black to hide and white to show: "${op.do}" isn't a mask step`);
        if (!OPS.has(op.do)) throw new Error(`Unknown step "${op.do}": brush, bucket, gradient, select, deselect, invert, fill or clear`);
        if (op.do === 'gradient') { if (![op.a, op.b].every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))) throw new Error('A gradient step needs a: [x, y] where it starts and b: [x, y] where it ends');
          op.color ||= '#000000'; op.color2 ||= op.color === '#ffffff' ? '#000000' : '#ffffff'; }
        if (op.do === 'select' && !['rect', 'ellipse', 'lasso'].includes(op.kind)) throw new Error('A select step on a mask needs kind: rect, ellipse or lasso');
        if (op.do === 'clear') { op.do = 'fill'; op.color = '#000000'; }
        if ((op.do === 'brush' || op.do === 'fill' || op.do === 'bucket' || op.do === 'mixer') && !op.color) op.color = '#000000';
        addMask(L, op); n++;
      }
      refresh(); const A = maskAlpha(L);
      let shown = 1; if (A) { const d = A.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, A.width, A.height).data; let s = 0; for (let j = 3; j < d.length; j += 4) s += d[j]; shown = s / (d.length / 4) / 255; }
      return { ok: true, message: `${n} step${n === 1 ? '' : 's'} on ${L.name}'s mask`, layer: L.id, width: P.w, height: P.h, steps: P.paint.length, shown_percent: Math.round(shown * 1000) / 10 };
    },
    rasterize_layer: async a => { const L = findL(a.layer), P = await rasterize(L, a.time != null ? beatTime(a.time) : time); refresh(); return { ok: true, message: `${P.name} is a picture now`, layer: P.id, width: P.p.w, height: P.p.h }; },
  });

  // steps of paint already drawn on a painted picture (by a brush somewhere else, such as on a model in 3D), kept
  function keepOps(id, ops) { const A = S.assets[id]; if (!A?.paint) return; A.paint.push(...ops.map(fixOp)); SIG.delete(A.paint); const im = IMG[id]; if (im) im._sig = sigOf(A.paint); }
  return { enter, enterMask, end, rasterize, toLayer, apply, maskAlpha, fillAround, keep: keepOps, selectionOf: L => selection(L, false), get tool() { return tool ? { id: tool.id, mode: tool.mode, target: tool.target } : null } };
})();
