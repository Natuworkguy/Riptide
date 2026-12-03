// Photo work on pictures and, where it fits, video: developing (highlights, shadows, whites, blacks, clarity,
// texture, dehaze, vibrance, noise reduction and a colour mixer), cropping and straightening, healing and cloning
// spots away, and adjustments painted on, or laid as a radial or a linear gradient over, one part of a picture.
// Develop and the local adjustments run over a layer's pixels after its grade, like the rest of finishing. Crop,
// straighten and healing change the picture itself, before anything else sees it.
const Photo = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const RAD = Math.PI / 180;

  // ---------- what there is ----------
  const DEV = ['hl', 'sh', 'whites', 'blacks', 'clarity', 'texture', 'dehaze', 'vibrance', 'denoise'];
  const DEV_NEUTRAL = Object.fromEntries(DEV.map(k => [k, 0]));
  const LABELS = { hl: 'Highlights', sh: 'Shadows', whites: 'Whites', blacks: 'Blacks', clarity: 'Clarity', texture: 'Texture',
    dehaze: 'Dehaze', vibrance: 'Vibrance', denoise: 'Denoise', straighten: 'Straighten°' };
  // the colour mixer's eight colours, each at its hue round the wheel (0 red, 120 green, 240 blue)
  const BANDS = [['red', 0, '#e5484d'], ['orange', 30, '#f08c3a'], ['yellow', 60, '#e2bd2f'], ['green', 120, '#46a758'],
    ['aqua', 180, '#3fb8c4'], ['blue', 240, '#3e63dd'], ['purple', 270, '#8e4ec6'], ['magenta', 300, '#d6409f']];
  // what one local adjustment can change, each -100 to 100 but Exposure, in stops
  const LOCAL_FIELDS = ['expo', 'contrast', 'hl', 'sh', 'temp', 'tint', 'sat', 'clarity', 'dehaze'];
  const LOCAL_LABELS = { amount: 'Amount', expo: 'Exposure', contrast: 'Contrast', hl: 'Highlights', sh: 'Shadows', temp: 'Warmth', tint: 'Tint',
    sat: 'Saturation', clarity: 'Clarity', dehaze: 'Dehaze', feather: 'Feather', size: 'Brush size %', soft: 'Softness %', flow: 'Flow %' };
  const CROPPABLE = new Set(['image', 'video']), LOCALABLE = new Set(['image', 'video']);

  const num = v => +v || 0;
  const hslOn = h => !!h && typeof h === 'object' && BANDS.some(([n]) => Array.isArray(h[n]) && h[n].some(v => Math.abs(num(v)) > .01));
  const developed = o => DEV.some(k => Math.abs(num(o[k])) > .01) || hslOn(o.hsl);
  const adjOn = a => !!a && !a.off && num(a.amount ?? 100) > 0 && LOCAL_FIELDS.some(k => Math.abs(num(a[k])) > .001);
  const localOn = o => Array.isArray(o.local) && o.local.some(adjOn);
  const active = (L, o) => developed(o) || (LOCALABLE.has(L.type) && localOn(o));
  // whether a layer needs its pixels finished for any of this, at any moment
  const needs = L => active(L, L.p) || DEV.some(k => L.keys?.[k]?.length);

  // ---------- blurring, for the local work ----------
  function boxPass(src, dst, w, h, r, horiz) {
    const n = horiz ? w : h, m = horiz ? h : w, step = horiz ? 1 : w, line = horiz ? w : 1, inv = 1 / (2 * r + 1);
    for (let j = 0; j < m; j++) {
      const base = j * line; let acc = 0;
      for (let i = -r; i <= r; i++) acc += src[base + clamp(i, 0, n - 1) * step];
      for (let i = 0; i < n; i++) {
        dst[base + i * step] = acc * inv;
        acc += src[base + Math.min(n - 1, i + r + 1) * step] - src[base + Math.max(0, i - r) * step];
      }
    }
  }
  // a box blur run a few times, which comes out close to a gaussian
  function blur(a, w, h, r, passes = 2) {
    r = Math.max(0, Math.round(r)); const A = Float32Array.from(a); if (!r) return A;
    const B = new Float32Array(a.length);
    for (let p = 0; p < passes; p++) { boxPass(A, B, w, h, r, true); boxPass(B, A, w, h, r, false); }
    return A;
  }
  function upsample(b, dw, dh, w, h, f) {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const fy = clamp((y + .5) / f - .5, 0, dh - 1), y0 = fy | 0, y1 = Math.min(dh - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = clamp((x + .5) / f - .5, 0, dw - 1), x0 = fx | 0, x1 = Math.min(dw - 1, x0 + 1), tx = fx - x0;
        const a0 = b[y0 * dw + x0] + (b[y0 * dw + x1] - b[y0 * dw + x0]) * tx, a1 = b[y1 * dw + x0] + (b[y1 * dw + x1] - b[y1 * dw + x0]) * tx;
        out[y * w + x] = a0 + (a1 - a0) * ty;
      }
    }
    return out;
  }
  // a wide blur, done small and scaled back up: the soft base that clarity and the tone controls work against
  function blurBig(a, w, h, r) {
    const f = Math.max(1, Math.floor(r / 6)); if (f === 1) return blur(a, w, h, r / 1.7, 3);
    const dw = Math.ceil(w / f), dh = Math.ceil(h / f), s = new Float32Array(dw * dh), n = new Float32Array(dw * dh);
    for (let y = 0; y < h; y++) { const yy = (y / f | 0) * dw; for (let x = 0; x < w; x++) { const k = yy + (x / f | 0); s[k] += a[y * w + x]; n[k]++; } }
    for (let i = 0; i < s.length; i++) s[i] /= n[i] || 1;
    return upsample(blur(s, dw, dh, r / f / 1.7, 3), dw, dh, w, h, f);
  }
  // The edge-keeping blur, done small (a fast guided filter): the local means and the fit worked out on a picture
  // shrunk by a few times the radius, and only the fit scaled back up, so a big photo takes a few passes at full size.
  function guidedFast(I, w, h, r, eps) {
    const f = Math.max(1, Math.floor(r / 8)), dw = Math.ceil(w / f), dh = Math.ceil(h / f), M = dw * dh;
    const s = new Float32Array(M), s2 = new Float32Array(M), n = new Float32Array(M);
    for (let y = 0; y < h; y++) { const yy = (y / f | 0) * dw, row = y * w; for (let x = 0; x < w; x++) { const k = yy + (x / f | 0), v = I[row + x]; s[k] += v; s2[k] += v * v; n[k]++; } }
    for (let i = 0; i < M; i++) { const q = n[i] || 1; s[i] /= q; s2[i] /= q; }
    const rr = r / f / 1.7, mI = blur(s, dw, dh, rr, 3), mII = blur(s2, dw, dh, rr, 3), a = new Float32Array(M), b = new Float32Array(M);
    for (let i = 0; i < M; i++) { const v = Math.max(0, mII[i] - mI[i] * mI[i]); a[i] = v / (v + eps); b[i] = mI[i] * (1 - a[i]); }
    const A = upsample(blur(a, dw, dh, rr, 3), dw, dh, w, h, f), B = upsample(blur(b, dw, dh, rr, 3), dw, dh, w, h, f);
    for (let i = 0; i < A.length; i++) A[i] = A[i] * I[i] + B[i];
    return A;
  }
  // the darkest round about, for dehaze: the smallest in blocks, softened, scaled back up
  function minBig(a, w, h, r) {
    const f = Math.max(1, Math.round(r)), dw = Math.ceil(w / f), dh = Math.ceil(h / f), s = new Float32Array(dw * dh).fill(1);
    for (let y = 0; y < h; y++) { const yy = (y / f | 0) * dw; for (let x = 0; x < w; x++) { const k = yy + (x / f | 0); if (a[y * w + x] < s[k]) s[k] = a[y * w + x]; } }
    const t = new Float32Array(s.length);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let m = 1; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = s[clamp(y + j, 0, dh - 1) * dw + clamp(x + i, 0, dw - 1)]; if (v < m) m = v; }
      t[y * dw + x] = m;
    }
    return upsample(blur(t, dw, dh, 1, 2), dw, dh, w, h, f);
  }

  // ---------- the colour mixer ----------
  // one table round the wheel, every degree, of how far that hue turns, how much more colour it gets and how much
  // brighter it goes, eased from each of the eight colours to the next
  const mixTables = new Map();
  function mixTable(hsl) {
    const key = JSON.stringify(hsl); let T = mixTables.get(key); if (T) return T;
    T = { h: new Float32Array(361), s: new Float32Array(361), l: new Float32Array(361) };
    const v = BANDS.map(([n, at]) => { const b = Array.isArray(hsl[n]) ? hsl[n] : []; return [at, clamp(num(b[0]), -100, 100), clamp(num(b[1]), -100, 100), clamp(num(b[2]), -100, 100)]; });
    for (let d = 0; d <= 360; d++) {
      const x = d % 360; let i = v.length - 1; while (i > 0 && v[i][0] > x) i--;
      const a = v[i], b = v[(i + 1) % v.length], span = ((b[0] - a[0]) + 360) % 360 || 360, t = (((x - a[0]) + 360) % 360) / span, e = t * t * (3 - 2 * t);
      T.h[d] = (a[1] + (b[1] - a[1]) * e) * .3; T.s[d] = (a[2] + (b[2] - a[2]) * e) / 100; T.l[d] = (a[3] + (b[3] - a[3]) * e) / 100;
    }
    if (mixTables.size > 32) mixTables.clear(); mixTables.set(key, T); return T;
  }

  // ---------- developing ----------
  // Over w × h pixels (RGBA, 0 to 255), in place.
  function develop(d, w, h, o) {
    const N = w * h; if (!N) return;
    const pc = k => clamp(num(o[k]) / 100, -1, 1);
    const HL = pc('hl'), SH = pc('sh'), WH = pc('whites'), BL = pc('blacks'), CL = pc('clarity'), TX = pc('texture'), DH = pc('dehaze'), VB = pc('vibrance');
    const DN = clamp(num(o.denoise) / 100, 0, 1), size = Math.max(w, h);
    const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), A = new Float32Array(N), Y = new Float32Array(N);
    let opaque = true;
    for (let i = 0, j = 0; i < N; i++, j += 4) { R[i] = d[j] / 255; G[i] = d[j + 1] / 255; B[i] = d[j + 2] / 255; A[i] = d[j + 3] / 255; if (d[j + 3] < 255) opaque = false; }
    const lum = () => { for (let i = 0; i < N; i++) Y[i] = .2126 * R[i] + .7152 * G[i] + .0722 * B[i]; };
    // a blur that clear pixels do not darken
    const blurA = {};
    const wblur = (arr, r, big) => {
      const f = big ? blurBig : (a, ww, hh, rr) => blur(a, ww, hh, rr);
      if (opaque) return f(arr, w, h, r);
      const m = new Float32Array(N); for (let i = 0; i < N; i++) m[i] = arr[i] * A[i];
      const key = r + (big ? 'b' : 's'), ba = blurA[key] ||= f(A, w, h, r), bm = f(m, w, h, r);
      for (let i = 0; i < N; i++) bm[i] = ba[i] > 1e-3 ? bm[i] / ba[i] : arr[i];
      return bm;
    };
    // An edge-keeping blur (a guided filter): smooth inside each shape, sharp where shapes meet, so lifting the
    // shadows or adding clarity puts no glow along a skyline.
    const guided = (I, r, eps) => {
      if (opaque) return guidedFast(I, w, h, r, eps);
      const II = new Float32Array(N); for (let i = 0; i < N; i++) II[i] = I[i] * I[i];
      const mI = wblur(I, r, true), mII = wblur(II, r, true), a = new Float32Array(N), b = new Float32Array(N);
      for (let i = 0; i < N; i++) { const v = Math.max(0, mII[i] - mI[i] * mI[i]); a[i] = v / (v + eps); b[i] = mI[i] * (1 - a[i]); }
      const ma = wblur(a, r, true), mb = wblur(b, r, true);
      for (let i = 0; i < N; i++) ma[i] = ma[i] * I[i] + mb[i];
      return ma;
    };
    lum();

    // Noise reduction: the colour of each pixel from its neighbourhood (colour noise is the blotchy kind), and its
    // brightness smoothed where the picture is flat while edges keep theirs.
    if (DN > 0) {
      const Cr = new Float32Array(N), Cb = new Float32Array(N);
      for (let i = 0; i < N; i++) { Cr[i] = R[i] - Y[i]; Cb[i] = B[i] - Y[i]; }
      const rc = 1 + DN * Math.max(2, size / 260), bCr = wblur(Cr, rc), bCb = wblur(Cb, rc);
      // how noisy it is: the typical step between a pixel and its neighbours, read from a few thousand of them
      const Y1 = wblur(Y, 1), st = Math.max(1, Math.floor(N / 20000)), dev = [];
      for (let i = 0; i < N; i += st) dev.push(Math.abs(Y[i] - Y1[i]));
      dev.sort((a, b) => a - b); const sigma = Math.max(.004, 1.4826 * 1.9 * (dev[dev.length >> 1] || 0));
      // brightness: an edge-keeping blur that smooths steps the size of the noise and keeps bigger ones (edges)
      const rad = Math.max(1, Math.round((1 + DN * 3) * Math.max(1, size / 1400))), Ys = guided(Y, rad, (sigma * (1 + 2.5 * DN)) ** 2), kk = Math.min(1, DN * 1.4);
      for (let i = 0; i < N; i++) {
        const y = Y[i] + (Ys[i] - Y[i]) * kk;
        const cr = Cr[i] + (bCr[i] - Cr[i]) * DN, cb = Cb[i] + (bCb[i] - Cb[i]) * DN;
        R[i] = y + cr; B[i] = y + cb; G[i] = (y - .2126 * R[i] - .0722 * B[i]) / .7152; Y[i] = y;
      }
    }

    // Dehaze: the haze is how far the darkest of red, green and blue round about stays from black. Taking it out
    // gives back contrast and colour to what is far off; a negative dehaze lays haze on.
    if (DH) {
      const dc = new Float32Array(N); for (let i = 0; i < N; i++) dc[i] = Math.min(R[i], G[i], B[i]);
      const dm = minBig(dc, w, h, Math.max(2, size * .012));
      // the haze's own colour: that of the haziest half per cent
      const hist = new Uint32Array(256); for (let i = 0; i < N; i++) hist[clamp(dm[i] * 255 | 0, 0, 255)]++;
      let cut = 255, seen = 0; while (cut > 0 && (seen += hist[cut]) < N * .005) cut--;
      let ar = 0, ag = 0, ab = 0, n = 0;
      for (let i = 0; i < N; i++) if (dm[i] * 255 >= cut) { ar += R[i]; ag += G[i]; ab += B[i]; n++; }
      ar = ar / (n || 1) * .7 + .3; ag = ag / (n || 1) * .7 + .3; ab = ab / (n || 1) * .7 + .3;
      const aa = Math.max(.2, (ar + ag + ab) / 3);
      if (DH > 0) for (let i = 0; i < N; i++) {
        const t = Math.max(.15, 1 - .92 * DH * dm[i] / aa);
        R[i] = (R[i] - ar) / t + ar; G[i] = (G[i] - ag) / t + ag; B[i] = (B[i] - ab) / t + ab;
        // what comes out brighter than it went in pulls back a little, as the haze lifted it
        const k = 1 - .12 * DH; R[i] *= k; G[i] *= k; B[i] *= k;
      }
      else { const k = -DH * .6; for (let i = 0; i < N; i++) { const f = k * (.55 + .45 * (1 - Y[i])); R[i] += (ar - R[i]) * f; G[i] += (ag - G[i]) * f; B[i] += (ab - B[i]) * f; } }
      lum();
    }

    // Tone: shadows and highlights lift or hold back the dark and the bright parts, judged against their
    // surroundings so a dark area is lifted whole; whites and blacks move the ends; clarity is contrast at the scale
    // of shapes, texture at the scale of fine detail. The colour follows the brightness.
    if (HL || SH || WH || BL || CL || TX) {
      const Bb = SH || HL || CL ? guided(Y, size * .025, .012) : null, Bs = TX ? wblur(Y, Math.max(1.5, size * .0035)) : null;
      // the shadow and highlight curves, worked out once for 33 surroundings and 1024 levels, then looked up
      const curves = (on, f) => { if (!on) return null; const T = new Float32Array(33 * 1025);
        for (let q = 0; q <= 32; q++) for (let j = 0; j <= 1024; j++) T[q * 1025 + j] = f(j / 1024, q / 32); return T; };
      const TS = curves(SH, (v, b) => Math.pow(v, Math.pow(2, -.9 * SH * (1 - sstep(.04, .62, b))))),
        TH = curves(HL, (v, b) => 1 - Math.pow(1 - v, Math.pow(2, .9 * HL * sstep(.35, .96, b))));
      const look = (T, v, b) => { const q = Math.round(clamp(b, 0, 1) * 32) * 1025, x = v * 1024, j = x | 0, f = x - j; return j >= 1024 ? T[q + 1024] : T[q + j] + (T[q + j + 1] - T[q + j]) * f; };
      for (let i = 0; i < N; i++) {
        const y = Y[i], b = Bb ? Bb[i] * .7 + y * .3 : y; let v = clamp(y, 0, 1);
        if (TS) v = look(TS, v, b);
        if (TH) v = look(TH, v, b);
        if (WH) v *= 1 + .32 * WH * v * v;
        if (BL) { const u = 1 - v; v += .16 * BL * u * u * u * u; }
        if (CL) v += CL * 1.15 * (y - Bb[i]) * Math.max(0, 4 * v * (1 - v));
        if (TX) v += TX * 1.5 * (y - Bs[i]);
        v = clamp(v, 0, 1.25);
        if (y < 2e-3) { R[i] += v - y; G[i] += v - y; B[i] += v - y; }
        else { const rt = clamp(v / y, 0, 2.5), cs = rt === 1 ? 1 : Math.exp(.7 * Math.log(rt)); R[i] = v + (R[i] - y) * cs; G[i] = v + (G[i] - y) * cs; B[i] = v + (B[i] - y) * cs; }
        Y[i] = v;
      }
    }

    // Vibrance: more colour where there is little, less added where there is much and on skin's hues
    if (VB) for (let i = 0; i < N; i++) {
      const r = R[i], g = G[i], b = B[i], mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx <= 1e-4) continue;
      const s = (mx - mn) / mx; let boost;
      if (VB > 0) {
        let hh = 0; const c = mx - mn; if (c > 1e-4) { hh = mx === r ? (g - b) / c : mx === g ? 2 + (b - r) / c : 4 + (r - g) / c; hh = (hh * 60 + 360) % 360; }
        const skin = hh > 8 && hh < 55 && s > .12 && s < .65 ? .45 : 1;
        boost = VB * 1.15 * (1 - s) * Math.sqrt(1 - s) * skin;
      } else boost = VB * .85;
      const y = .2126 * r + .7152 * g + .0722 * b;
      R[i] = y + (r - y) * (1 + boost); G[i] = y + (g - y) * (1 + boost); B[i] = y + (b - y) * (1 + boost);
    }

    // The colour mixer: each of eight colours turned round the wheel, given more or less colour, made brighter or
    // darker, by itself. Greys have no colour to change, so they stay as they are.
    if (hslOn(o.hsl)) {
      const T = mixTable(o.hsl);
      for (let i = 0; i < N; i++) {
        const r = R[i], g = G[i], b = B[i], mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn; if (c < .01) continue;
        let hh = mx === r ? (g - b) / c : mx === g ? 2 + (b - r) / c : 4 + (r - g) / c; hh = (hh * 60 + 360) % 360;
        const w8 = sstep(.02, .16, c), k = hh | 0, f = hh - k;
        const dh = (T.h[k] + (T.h[k + 1] - T.h[k]) * f) * w8 * RAD, sf = 1 + (T.s[k] + (T.s[k + 1] - T.s[k]) * f) * w8,
          dl = (T.l[k] + (T.l[k + 1] - T.l[k]) * f) * w8 * Math.min(1, c * 2.2);
        const y = .2126 * r + .7152 * g + .0722 * b, cb = (b - y) / 1.8556, cr = (r - y) / 1.5748, co = Math.cos(dh), si = Math.sin(dh);
        const cb2 = (cb * co - cr * si) * Math.max(0, sf), cr2 = (cb * si + cr * co) * Math.max(0, sf), y2 = y + dl * .32 * (dl > 0 ? 1 - y : y + .25);
        R[i] = y2 + 1.5748 * cr2; B[i] = y2 + 1.8556 * cb2; G[i] = (y2 - .2126 * R[i] - .0722 * B[i]) / .7152;
      }
    }

    for (let i = 0, j = 0; i < N; i++, j += 4) { d[j] = R[i] * 255; d[j + 1] = G[i] * 255; d[j + 2] = B[i] * 255; }
  }

  // ---------- the picture's own frame: crop and straighten ----------
  const natural = img => img ? (img.videoWidth ? [img.videoWidth, img.videoHeight] : [img.naturalWidth || img.width || 0, img.naturalHeight || img.height || 0]) : [0, 0];
  const cropOf = o => { const c = Array.isArray(o.crop) && o.crop.length === 4 && o.crop.every(v => isFinite(+v)) ? o.crop.map(Number) : null;
    return c && c[2] > 1e-4 && c[3] > 1e-4 ? c : [0, 0, 1, 1]; };
  // the picture's size in its own pixels: from the asset, or the image itself
  function dims(L, img) {
    const a = typeof S !== 'undefined' && S.assets?.[L.p.asset];
    if (a?.w && a?.h) return [a.w, a.h];
    return natural(img || (L.type === 'image' && typeof imageFor === 'function' ? imageFor(L.p.asset) : null));
  }
  // how the layer's box (centred on 0, its own units) sits over the picture's pixels: the crop's middle C, units
  // per pixel, and the straightening turn
  function frameOf(L, o, img) {
    const [iw, ih] = dims(L, img); if (!iw || !ih) return null;
    const [x, y, cw, ch] = cropOf(o), th = num(o.straighten) * RAD;
    return { iw, ih, ux: num(o.w) / (cw * iw) || 1e-6, uy: num(o.h) / (ch * ih) || 1e-6, cx: (x + cw / 2) * iw, cy: (y + ch / 2) * ih, th, cos: Math.cos(th), sin: Math.sin(th) };
  }
  // a point of the layer's box to the picture's pixels, and back
  const toSrc = (F, lx, ly) => { const x = lx / F.ux, y = ly / F.uy; return [F.cx + x * F.cos + y * F.sin, F.cy - x * F.sin + y * F.cos]; };
  const fromSrc = (F, px, py) => { const dx = px - F.cx, dy = py - F.cy; return [(dx * F.cos - dy * F.sin) * F.ux, (dx * F.sin + dy * F.cos) * F.uy]; };
  // the largest box of half size (a·s, s) round C, turned by th, that stays inside the picture
  function fitScale(iw, ih, cx, cy, hw, hh, th) {
    const co = Math.cos(th), si = Math.sin(th); let s = Infinity;
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = sx * hw, y = sy * hh, ox = x * co + y * si, oy = -x * si + y * co;
      if (ox > 1e-9) s = Math.min(s, (iw - cx) / ox); else if (ox < -1e-9) s = Math.min(s, cx / -ox);
      if (oy > 1e-9) s = Math.min(s, (ih - cy) / oy); else if (oy < -1e-9) s = Math.min(s, cy / -oy);
    }
    return Math.max(0, s);
  }
  // the biggest crop of an aspect (width over height, in the picture's pixels) at a straightening angle, centred
  // where it was or on the picture; as fractions of the picture [x, y, w, h], as the crop is kept
  function maxCrop(iw, ih, aspect, deg, at) {
    const th = num(deg) * RAD, cx = at ? at[0] : iw / 2, cy = at ? at[1] : ih / 2, a = aspect > 0 ? aspect : iw / ih;
    const s = fitScale(iw, ih, cx, cy, a, 1, th), hw = a * s, hh = s;
    return [(cx - hw) / iw, (cy - hh) / ih, 2 * hw / iw, 2 * hh / ih];
  }

  // ---------- healing ----------
  // The picture with its spots healed: worked out once for each set of spots and kept.
  const healCache = new Map();
  function healed(L, img) {
    const spots = L.p.heal; if (!Array.isArray(spots) || !spots.length) return img;
    const [iw, ih] = natural(img); if (!iw || !img.complete) return img;
    const key = `${L.p.asset}|${iw}x${ih}|${(img.src || '').length}|${JSON.stringify(spots)}`;
    let c = healCache.get(key); if (c) return c;
    c = document.createElement('canvas'); c.width = iw; c.height = ih;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    for (const s of spots) { try { healSpot(g, iw, ih, s); } catch (_) { /* a spot off the picture heals nothing */ } }
    if (healCache.size > 8) healCache.delete(healCache.keys().next().value);
    healCache.set(key, c); return c;
  }
  // One spot: what is round its source laid over it. Clone copies it as it is; heal carries only its texture
  // across and takes its brightness and colour from the spot's own edge, so the patch melts in.
  function healSpot(g, iw, ih, s) {
    const R = Math.max(1.5, num(s.r) * iw), cx = num(s.x) * iw, cy = num(s.y) * ih;
    const sx = (s.sx ?? s.x + 3 * num(s.r)) * iw, sy = (s.sy ?? s.y) * ih, dx = sx - cx, dy = sy - cy;
    const f = Math.max(1.5, R * (s.mode === 'clone' ? .3 : .45)), E = R + f + 3;
    const x0 = clamp(Math.floor(Math.min(cx, sx) - E), 0, iw - 1), y0 = clamp(Math.floor(Math.min(cy, sy) - E), 0, ih - 1);
    const x1 = clamp(Math.ceil(Math.max(cx, sx) + E), x0 + 1, iw), y1 = clamp(Math.ceil(Math.max(cy, sy) + E), y0 + 1, ih), W = x1 - x0, H = y1 - y0;
    const im = g.getImageData(x0, y0, W, H), D = im.data, O = D.slice();
    const at = (x, y, ch) => {
      const fx = clamp(x - x0, 0, W - 1.001), fy = clamp(y - y0, 0, H - 1.001), ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, p = (iy * W + ix) * 4 + ch;
      const a = O[p] + (O[p + 4] - O[p]) * tx, b = O[p + W * 4] + (O[p + W * 4 + 4] - O[p + W * 4]) * tx; return a + (b - a) * ty;
    };
    const avg = (x, y, ch) => { let v = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += at(x + i, y + j, ch); return v / 9; };
    const heal = s.mode !== 'clone', K = heal ? 48 : 0, bx = [], by = [], dif = [];
    for (let k = 0; k < K; k++) {
      const a = k / K * Math.PI * 2, px = cx + (R + 1) * Math.cos(a), py = cy + (R + 1) * Math.sin(a);
      bx.push(px); by.push(py); dif.push([0, 1, 2].map(ch => avg(px, py, ch) - avg(px + dx, py + dy, ch)));
    }
    const ys = Math.max(y0, Math.floor(cy - R - f)), ye = Math.min(y1 - 1, Math.ceil(cy + R + f)), xs = Math.max(x0, Math.floor(cx - R - f)), xe = Math.min(x1 - 1, Math.ceil(cx + R + f));
    for (let y = ys; y <= ye; y++) for (let x = xs; x <= xe; x++) {
      const dd = Math.hypot(x - cx, y - cy); if (dd > R + f) continue;
      const m = dd <= R ? 1 : 1 - sstep(0, 1, (dd - R) / f), p = ((y - y0) * W + (x - x0)) * 4;
      let c0 = 0, c1 = 0, c2 = 0;
      if (heal) { let ws = 0; for (let k = 0; k < K; k++) { const ex = x - bx[k], ey = y - by[k], wk = 1 / (ex * ex + ey * ey + .5); ws += wk; c0 += dif[k][0] * wk; c1 += dif[k][1] * wk; c2 += dif[k][2] * wk; }
        c0 /= ws; c1 /= ws; c2 /= ws; }
      const v = [at(x + dx, y + dy, 0) + c0, at(x + dx, y + dy, 1) + c1, at(x + dx, y + dy, 2) + c2];
      for (let ch = 0; ch < 3; ch++) D[p + ch] = O[p + ch] + (v[ch] - O[p + ch]) * m;
    }
    g.putImageData(im, x0, y0);
  }
  // Where to heal a spot from: the patch nearby, at sixteen angles and two distances, whose surroundings match the
  // spot's own surroundings best and whose inside is no busier than they are.
  function autoSource(L, img, x, y, r) {
    const src = healed(L, img), [iw, ih] = natural(src); if (!iw) return [x + 3 * r, y];
    const R = Math.max(2, r * iw), cx = x * iw, cy = y * ih, E = Math.ceil(R * 5.2);
    const x0 = clamp(Math.floor(cx - E), 0, iw - 1), y0 = clamp(Math.floor(cy - E), 0, ih - 1), x1 = clamp(Math.ceil(cx + E), x0 + 1, iw), y1 = clamp(Math.ceil(cy + E), y0 + 1, ih);
    let D; try { const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0; const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(src, x0, y0, c.width, c.height, 0, 0, c.width, c.height); D = g.getImageData(0, 0, c.width, c.height).data; } catch (_) { return [x + 3 * r, y]; }
    const W = x1 - x0, H = y1 - y0, lum = (px, py) => { const ix = clamp(Math.round(px - x0), 0, W - 1), iy = clamp(Math.round(py - y0), 0, H - 1), p = (iy * W + ix) * 4; return .2126 * D[p] + .7152 * D[p + 1] + .0722 * D[p + 2]; };
    const ring = [], inner = [];
    for (let k = 0; k < 32; k++) { const a = k / 32 * Math.PI * 2; for (const rr of [1.15, 1.45]) ring.push([Math.cos(a) * R * rr, Math.sin(a) * R * rr]); }
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; for (const rr of [.3, .65]) inner.push([Math.cos(a) * R * rr, Math.sin(a) * R * rr]); }
    const tRing = ring.map(([ox, oy]) => lum(cx + ox, cy + oy)), mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    const varOf = a => { const m = mean(a); return a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length; }, tVar = varOf(tRing);
    let best = null;
    for (const dist of [2.2, 3.5]) for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2, px = cx + Math.cos(a) * R * dist, py = cy + Math.sin(a) * R * dist;
      if (px - R * 1.5 < 0 || py - R * 1.5 < 0 || px + R * 1.5 > iw || py + R * 1.5 > ih) continue;
      let diff = 0; ring.forEach(([ox, oy], i) => { diff += Math.abs(lum(px + ox, py + oy) - tRing[i]); }); diff /= ring.length;
      const iv = varOf(inner.map(([ox, oy]) => lum(px + ox, py + oy)));
      const score = diff + .35 * Math.sqrt(Math.max(0, iv - tVar)) + dist * .8;
      if (!best || score < best.score) best = { score, px, py };
    }
    return best ? [best.px / iw, best.py / ih] : [clamp(x + 3 * r, 0, 1), y];
  }

  // ---------- drawing the picture ----------
  let wideId = null;                      // the layer being cropped: its whole picture shows, past its box
  // what drawLayer would draw for a picture or a video with a crop, a straightening turn or healed spots, in the
  // layer's box (the path already set on c); false when there is none of that, for drawLayer to draw it as before
  function draw(c, L, o, img) {
    const th = num(o.straighten), heals = L.type === 'image' && Array.isArray(L.p.heal) && L.p.heal.length;
    if (!Array.isArray(o.crop) && !th && !heals && wideId !== L.id) return false;
    const F = frameOf(L, o, img); if (!F) return false;
    let src = img;
    if (o.cutout && typeof Cutout !== 'undefined') { src = Cutout.frame(L, img, o); if (!src) return true; }
    else if (heals) src = healed(L, img);
    c.save(); if (wideId !== L.id) c.clip();
    c.scale(F.ux, F.uy); c.rotate(F.th); c.drawImage(src, -F.cx, -F.cy, F.iw, F.ih);
    c.restore(); return true;
  }

  // ---------- local adjustments ----------
  // A local adjustment is a mask and what it changes where the mask is: a brush's strokes, an oval fading out from
  // its middle, or a gradient fading from one line to another. Its points are the picture's own (fractions of its
  // width and height), so it stays on the face or the sky through a crop.
  const maskCanvas = document.createElement('canvas'), mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
  function drawMask(g, adj, F, k) {
    // k: canvas pixels for one of the picture's pixels, for blur in screen terms
    const iw = F.iw, ih = F.ih;
    if (adj.kind === 'radial') {
      const cx = num(adj.cx ?? .5) * iw, cy = num(adj.cy ?? .5) * ih, rx = Math.max(1, num(adj.rx ?? .25) * iw), ry = Math.max(1, num(adj.ry ?? .25) * ih);
      const fe = clamp(num(adj.feather ?? 50) / 100, 0, 1);
      g.save(); g.translate(cx, cy); g.rotate(num(adj.angle) * RAD); g.scale(rx, ry);
      const gr = g.createRadialGradient(0, 0, Math.max(0, 1 - fe) * .999, 0, 0, 1);
      gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
    } else if (adj.kind === 'linear') {
      const x0 = num(adj.x0 ?? .5) * iw, y0 = num(adj.y0 ?? .2) * ih, x1 = num(adj.x1 ?? .5) * iw, y1 = num(adj.y1 ?? .6) * ih;
      const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      // full before the first line, none past the second
      g.save(); g.fillStyle = gr; g.fillRect(-iw * 2, -ih * 2, iw * 5, ih * 5); g.restore();
    } else {
      for (const s of adj.strokes || []) {
        const pts = s.pts || []; if (!pts.length) continue;
        const size = Math.max(.5, num(s.size ?? .05) * iw), soft = clamp(num(s.soft ?? 50) / 100, 0, 1), flow = clamp(num(s.flow ?? 100) / 100, .01, 1);
        g.save(); g.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over'; g.globalAlpha = flow;
        const core = size * (1 - soft * .55), bl = size * soft * .45 * k;
        if (bl > .3) g.filter = `blur(${bl.toFixed(2)}px)`;
        g.strokeStyle = g.fillStyle = '#000'; g.lineWidth = core; g.lineCap = g.lineJoin = 'round';
        g.beginPath(); pts.forEach(([u, v], i) => i ? g.lineTo(u * iw, v * ih) : g.moveTo(u * iw, v * ih));
        if (pts.length === 1) { g.arc(pts[0][0] * iw, pts[0][1] * ih, core / 2, 0, Math.PI * 2); g.fill(); } else g.stroke();
        g.restore();
      }
    }
  }
  // how much of the adjustment each pixel of the region gets, 0 to 1
  function maskOf(adj, L, o, M, rg, F) {
    maskCanvas.width = rg.w; maskCanvas.height = rg.h; const g = mctx;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, rg.w, rg.h); g.filter = 'none'; g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.setTransform(M.a, M.b, M.c, M.d, M.e - rg.x, M.f - rg.y);
    g.translate(o.x, o.y); g.rotate(num(o.rotation) * RAD); g.scale(num(o.scale ?? 1) * num(o.sx ?? 1) || 1e-6, num(o.scale ?? 1) * num(o.sy ?? 1) || 1e-6);
    // only inside the layer's box
    g.beginPath(); g.rect(-o.w / 2, -o.h / 2, o.w, o.h); g.clip();
    g.scale(F.ux, F.uy); g.rotate(F.th); g.translate(-F.cx, -F.cy);
    const k = Math.hypot(M.a, M.b) * Math.abs(num(o.scale ?? 1) * num(o.sx ?? 1)) * F.ux;
    drawMask(g, adj, F, k);
    const D = g.getImageData(0, 0, rg.w, rg.h).data, m = new Float32Array(rg.w * rg.h);
    for (let i = 0; i < m.length; i++) m[i] = D[i * 4 + 3] / 255;
    if (adj.invert) for (let i = 0; i < m.length; i++) m[i] = 1 - m[i];
    return m;
  }
  function applyLocal(d, w, h, m, adj, base) {
    const p = k => clamp(num(adj[k]) / 100, -1, 1), amt = clamp(num(adj.amount ?? 100) / 100, 0, 2);
    const ex = 2 ** clamp(num(adj.expo), -5, 5), CT = p('contrast'), HL = p('hl'), SH = p('sh'), T = p('temp'), TI = p('tint'), SA = p('sat'), CL = p('clarity'), DZ = p('dehaze');
    const wb = [1 + T * .3, 1 - TI * .22, 1 - T * .3];
    for (let i = 0, j = 0; i < m.length; i++, j += 4) {
      const mk = m[i] * amt; if (mk < .002 || !d[j + 3]) continue;
      let r = d[j] / 255 * wb[0] * ex, g = d[j + 1] / 255 * wb[1] * ex, b = d[j + 2] / 255 * wb[2] * ex;
      const y = .2126 * r + .7152 * g + .0722 * b; let v = clamp(y, 0, 1.5);
      if (CT || DZ) { const c = CT + .4 * DZ; v = v + c * 1.1 * (v - .5) * Math.max(0, 1 - Math.abs(2 * v - 1)); }
      if (DZ) v -= .06 * DZ * v;
      if (SH) v = Math.pow(clamp(v, 0, 1), Math.pow(2, -.9 * SH * (1 - sstep(.04, .62, v))));
      if (HL) v = 1 - Math.pow(clamp(1 - v, 0, 1), Math.pow(2, .9 * HL * sstep(.35, .96, v)));
      if (CL && base) v += CL * 1.15 * (d[j] * .2126 + d[j + 1] * .7152 + d[j + 2] * .0722 - base[i] * 255) / 255 * Math.max(0, 4 * v * (1 - v));
      // brightening rolls off toward white rather than clipping, so a lifted sky keeps its shading
      if (ex > 1 && v > y && y < 1) { const gn = v - y; v = y + gn * (1 - y) / (1 - y + gn); }
      v = clamp(v, 0, 1.25);
      const cs = (y > 2e-3 ? Math.pow(clamp(v / y, 0, 2.5), .7) : 1) * Math.max(0, 1 + SA + .3 * DZ);
      if (y < 2e-3) { r += v - y; g += v - y; b += v - y; } else { r = v + (r - y) * cs; g = v + (g - y) * cs; b = v + (b - y) * cs; }
      d[j] += (r * 255 - d[j]) * Math.min(1, mk); d[j + 1] += (g * 255 - d[j + 1]) * Math.min(1, mk); d[j + 2] += (b * 255 - d[j + 2]) * Math.min(1, mk);
    }
  }

  // ---------- finishing: after the grade, before a LUT ----------
  // img: the region's ImageData; rg: where it is on the canvas; M: the canvas's transform for this layer
  // The last finished pixels of each layer, kept: the same pixels in with the same settings give the same pixels out,
  // so redrawing the canvas for anything else (a selection, a guide, another layer) does not work the photo again.
  const done = new Map();
  function hashOf(d) {
    const u = new Uint32Array(d.buffer, d.byteOffset, d.byteLength >> 2); let a = 2166136261, b = 5381;
    for (let i = 0; i < u.length; i++) { const v = u[i]; a = Math.imul(a ^ v, 16777619); b = (Math.imul(b, 33) + v) | 0; }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36) + u.length;
  }
  // On screen, a photo bigger than it is shown is finished at the size it is shown (a 12-megapixel photo on a
  // 1000-pixel-wide canvas is worked at about that), then scaled back up: the same look, many times sooner.
  let preview = false;
  const cA = document.createElement('canvas'), xA = cA.getContext('2d', { willReadFrequently: true });
  const cB = document.createElement('canvas'), xB = cB.getContext('2d', { willReadFrequently: true });
  function shownScale() {
    if (!preview || typeof cv === 'undefined' || typeof S === 'undefined') return 1;
    const b = cv.getBoundingClientRect(), s = b.width * (window.devicePixelRatio || 1) / (S.w || 1);
    return s > 0 && s < .8 ? Math.max(.08, s * 1.1) : 1;
  }
  // While it is redrawn many times a second (a slider dragged, a crop turned, a video playing) it is finished at half
  // that again, and once it settles, at the size shown.
  let lastAt = 0, settle = 0;
  function finish(img, rg, o, L, M, srcImg) {
    let k = rg.w * rg.h > 4e5 ? shownScale() : 1;
    if (preview && rg.w * rg.h > 4e5) {
      const now = performance.now(), busy = now - lastAt < 200; lastAt = now;
      if (busy) { k = Math.max(.06, Math.min(k, 1) * .5); clearTimeout(settle); settle = setTimeout(() => { lastAt = 0; if (typeof render === 'function') render(); }, 260); }
    }
    try { finishAt(img, rg, o, L, M, srcImg, k); } finally { if (preview) lastAt = performance.now(); }
  }
  function finishAt(img, rg, o, L, M, srcImg, k) {
    const key = JSON.stringify([rg.x, rg.y, rg.w, rg.h, k.toFixed(3), DEV.map(n => o[n]), o.hsl, o.local, o.x, o.y, o.w, o.h, o.rotation, o.scale, o.sx, o.sy, o.crop, o.straighten,
      M && [M.a, M.b, M.c, M.d, M.e, M.f]]) + hashOf(img.data);
    const hit = done.get(L.id);
    if (hit && hit.key === key) { img.data.set(hit.out); return; }
    if (k < 1) {
      const w = rg.w, h = rg.h, sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k)), kx = sw / w, ky = sh / h;
      cA.width = w; cA.height = h; xA.putImageData(img, 0, 0);
      cB.width = sw; cB.height = sh; xB.imageSmoothingQuality = 'high'; xB.drawImage(cA, 0, 0, sw, sh);
      const small = xB.getImageData(0, 0, sw, sh);
      finishWork(small, { x: rg.x * kx, y: rg.y * ky, w: sw, h: sh }, o, L, M && { a: M.a * kx, b: M.b * ky, c: M.c * kx, d: M.d * ky, e: M.e * kx, f: M.f * ky }, srcImg);
      xB.putImageData(small, 0, 0); xA.clearRect(0, 0, w, h); xA.imageSmoothingQuality = 'high'; xA.drawImage(cB, 0, 0, w, h);
      img.data.set(xA.getImageData(0, 0, w, h).data);
      cA.width = cB.width = 1;
    } else finishWork(img, rg, o, L, M, srcImg);
    done.delete(L.id); done.set(L.id, { key, out: img.data.slice() });
    // a few layers' worth at most
    while (done.size > 6) done.delete(done.keys().next().value);
  }
  function finishWork(img, rg, o, L, M, srcImg) {
    const d = img.data, w = rg.w, h = rg.h;
    if (developed(o)) develop(d, w, h, o);
    if (LOCALABLE.has(L.type) && localOn(o)) {
      const F = frameOf(L, o, srcImg); if (!F) return;
      let base = null;
      if (o.local.some(a => adjOn(a) && num(a.clarity))) {
        const Y = new Float32Array(w * h); for (let i = 0, j = 0; i < Y.length; i++, j += 4) Y[i] = (.2126 * d[j] + .7152 * d[j + 1] + .0722 * d[j + 2]) / 255;
        base = blurBig(Y, w, h, Math.max(w, h) * .025);
      }
      for (const adj of o.local) if (adjOn(adj)) applyLocal(d, w, h, maskOf(adj, L, o, M, rg, F), adj, base);
    }
  }

  // ---------- auto tone ----------
  // From the picture's own histogram: exposure to bring its middle to a middle grey, highlights and shadows to
  // hold the ends, whites and blacks to reach them, and a little vibrance. Returns the values; nothing is set.
  function autoTone(L) {
    const img = L.type === 'video' ? null : imageFor(L.p.asset); const [iw, ih] = natural(img); if (!iw) return null;
    const k = Math.min(1, 256 / Math.max(iw, ih)), w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
    let D; try { g.drawImage(healed(L, img), 0, 0, w, h); D = g.getImageData(0, 0, w, h).data; } catch (_) { return null; }
    const hist = new Uint32Array(256); let n = 0, sat = 0;
    for (let i = 0; i < D.length; i += 4) { if (D[i + 3] < 128) continue; const r = D[i], gg = D[i + 1], b = D[i + 2], mx = Math.max(r, gg, b);
      hist[Math.round(.2126 * r + .7152 * gg + .0722 * b)]++; sat += mx ? (mx - Math.min(r, gg, b)) / mx : 0; n++; }
    if (!n) return null;
    const pct = q => { let s = 0; for (let v = 0; v < 256; v++) { s += hist[v]; if (s >= n * q) return v / 255; } return 1; };
    const p1 = pct(.01), p10 = pct(.1), p50 = pct(.5), p90 = pct(.9), p99 = pct(.99), avgSat = sat / n;
    // exposure in stops: a dark middle comes up toward 0.45, a very bright one comes down a little, one in between stays
    const expo = clamp(p50 < .4 ? Math.log2(.45 / Math.max(.03, p50)) * .7 : p50 > .66 ? Math.log2(.6 / p50) * .6 : 0, -1.5, 1.5), lift = 2 ** expo;
    const top = Math.min(1, p99 * lift), mid10 = Math.min(1, p10 * lift), bot = Math.min(1, p1 * lift), hi90 = Math.min(1, p90 * lift);
    const r = v => Math.round(v);
    return { expo: Math.round(expo * 100) / 100, hl: r(clamp(hi90 > .82 ? -(hi90 - .82) * 300 : 0, -70, 0)), sh: r(clamp(mid10 < .12 ? (.12 - mid10) * 320 : 0, 0, 60)),
      whites: r(clamp((.96 - top) * 160, -40, 50)), blacks: r(clamp((bot - .02) * -260, -40, 30)), vibrance: r(clamp((.32 - avgSat) * 80, 0, 25)) };
  }

  return { DEV, DEV_NEUTRAL, LABELS, BANDS, LOCAL_FIELDS, LOCAL_LABELS, CROPPABLE, LOCALABLE, CUSTOM: ['hsl', 'crop', 'heal', 'local'],
    hslOn, developed, localOn, adjOn, active, needs, develop, finish, draw, healed, autoSource, autoTone, natural, dims, cropOf, frameOf,
    toSrc, fromSrc, fitScale, maxCrop, maskOf, drawMask, blur, blurBig,
    get wide() { return wideId; }, set wide(id) { wideId = id; }, get preview() { return preview; }, set preview(v) { preview = !!v; } };
})();
