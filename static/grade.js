// Pixel work for finishing a layer: keying out a green (or any) screen, colour grading (white balance, exposure,
// levels and curves), and 3D LUTs from .cube files. Each runs over a layer's pixels after it is drawn, so it sees
// exactly what the layer shows, its effects included.
const Grade = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const hexRGB = c => /^#[0-9a-f]{6}$/i.test(c || '') ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : [0, 177, 64];

  // ---------- curves ----------
  // A curve is points [x, y] from 0 to 1, joined by a smooth line that never overshoots between two points
  // (monotone cubic), so a curve that only rises never dips.
  const IDENTITY = [[0, 0], [1, 1]];
  const isIdentity = pts => !pts || pts.length < 2 || pts.every(([x, y]) => Math.abs(x - y) < 1e-4);
  function curveTable(pts) {
    const T = new Float32Array(256);
    const P = (pts && pts.length >= 2 ? pts : IDENTITY).slice().sort((a, b) => a[0] - b[0]);
    const n = P.length, xs = P.map(p => p[0]), ys = P.map(p => p[1]), d = [], m = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]);
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
    }
    for (let v = 0, i = 0; v < 256; v++) {
      const x = v / 255; let y;
      if (x <= xs[0]) y = ys[0];
      else if (x >= xs[n - 1]) y = ys[n - 1];
      else {
        while (i < n - 2 && x > xs[i + 1]) i++;
        const h = xs[i + 1] - xs[i] || 1e-6, t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
        y = (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
      }
      T[v] = clamp(y, 0, 1);
    }
    return T;
  }
  // a curve at any x from 0 to 1, between its table's steps
  const sample = (T, x) => { const f = clamp(x, 0, 1) * 255, i = Math.min(254, f | 0); return T[i] + (T[i + 1] - T[i]) * (f - i); };

  // ---------- grading ----------
  const GRADE = ['temp', 'tint', 'expo', 'lvBlack', 'gamma', 'lvWhite', 'outBlack', 'outWhite'];
  const NEUTRAL = { temp: 0, tint: 0, expo: 0, lvBlack: 0, gamma: 1, lvWhite: 255, outBlack: 0, outWhite: 255 };
  // Colour wheels, the way colourists balance a shot: Lift moves the shadows, Gamma the mids, Gain the highlights and
  // Offset everything at once. Each wheel pushes towards a colour (its hue, in degrees round the wheel, and how far,
  // 0 to 100) and has its own brightness (-100 to 100). Neutral is a wheel left in its middle.
  const WHEELS = ['liftHue', 'liftAmt', 'liftLum', 'gammaHue', 'gammaAmt', 'gammaLum', 'gainHue', 'gainAmt', 'gainLum', 'offHue', 'offAmt', 'offLum'];
  const WHEELS_NEUTRAL = Object.fromEntries(WHEELS.map(k => [k, 0]));
  const WHEEL_NAMES = ['lift', 'gamma', 'gain', 'off'];
  // a hue as a push on each channel: its colour less its own grey, so a push never changes brightness by itself
  const huePush = h => { const f = n => { const k = (n + h / 60) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)); };
    const c = [f(5), f(3), f(1)], m = (c[0] + c[1] + c[2]) / 3; return c.map(v => (v - m) * 1.5); };
  // the four wheels as one set of numbers per channel: lift, gamma, gain and offset
  function wheelParts(o) {
    const part = w => { const a = (+o[w + 'Amt'] || 0) / 100, l = (+o[w + 'Lum'] || 0) / 100, v = huePush(+o[w + 'Hue'] || 0); return [0, 1, 2].map(c => [a * v[c], l]); };
    const [lf, gm, gn, of] = WHEEL_NAMES.map(part);
    return [0, 1, 2].map(c => ({ lift: lf[c][1] * .5 + lf[c][0] * .25, gamma: 2 ** (gm[c][1] + gm[c][0] * .6), gain: 2 ** (gn[c][1] + gn[c][0] * .6), off: of[c][1] * .25 + of[c][0] * .15 }));
  }
  const wheelsOn = o => WHEELS.some(k => k.endsWith('Hue') ? false : Math.abs(+o[k] || 0) > 1e-4);
  // one channel through the wheels: out = gain * (x + lift * (1 - x)) ^ (1 / gamma) + offset
  const wheel = (x, w) => w.gain * Math.max(0, x + w.lift * (1 - x)) ** (1 / w.gamma) + w.off;
  const curvesOn = c => !!c && ['rgb', 'r', 'g', 'b'].some(k => !isIdentity(c[k]));
  // keeping one colour (below): how much, which hue, how wide either side of it, how soft its edge
  const KEEP = ['keep', 'keepHue', 'keepRange', 'keepSoft'];
  const KEEP_NEUTRAL = { keep: 0, keepHue: 0, keepRange: 20, keepSoft: 15 };
  // Tone: a gradient map (the picture's light from dark to light laid on two colours of one's own, Gradient map % of
  // the way), posterize (Posterize levels a channel, 2 to 32; 0 is off) and threshold (black below Threshold, white
  // above; 0 is off), each after the grade and any LUT, as adjustments stacked on top
  const TONE = ['gmap', 'gmapLo', 'gmapHi', 'poster', 'thresh'];
  const TONE_NEUTRAL = { gmap: 0, gmapLo: '#000000', gmapHi: '#ffffff', poster: 0, thresh: 0 };
  const toneOn = o => +o.gmap > 0 || +o.poster >= 2 || +o.thresh > 0;
  function tone(d, o) {
    const gm = clamp((+o.gmap || 0) / 100, 0, 1), lo = hexRGB(o.gmapLo || '#000000'), hi = hexRGB(o.gmapHi || '#ffffff'), lv = Math.round(+o.poster || 0), th = +o.thresh || 0;
    const P = lv >= 2 ? new Uint8Array(256).map((_, v) => Math.round(Math.round(v / 255 * (Math.min(32, lv) - 1)) * 255 / (Math.min(32, lv) - 1))) : null;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      if (gm > 0) { const y = (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 255; for (let c = 0; c < 3; c++) d[i + c] += (lo[c] + (hi[c] - lo[c]) * y - d[i + c]) * gm; }
      if (P) { d[i] = P[d[i]]; d[i + 1] = P[d[i + 1]]; d[i + 2] = P[d[i + 2]]; }
      if (th > 0) { const v = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2] >= th ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; }
    }
  }
  // Change one colour (a qualifier, what colourists call a secondary): the pixels near one hue (Hue°, Hue width° either
  // side, at least Min sat % saturated, fading out over Soft°) are picked out, and only they are turned (Shift hue°),
  // made richer or greyer (Saturation %) and lighter or darker (Lightness): a red shirt made blue, a sky made deeper,
  // the grass greener, nothing else touched. Invert changes everything but that colour; Show selection shows what is
  // picked in white and the rest in black, to set the edges by.
  const QUAL = ['qual', 'qHue', 'qWidth', 'qSatMin', 'qSoft', 'qShift', 'qSat', 'qLum', 'qInvert', 'qShow'];
  const QUAL_NEUTRAL = { qual: false, qHue: 0, qWidth: 25, qSatMin: 15, qSoft: 15, qShift: 0, qSat: 100, qLum: 0, qInvert: false, qShow: false };
  const qualOn = o => !!o.qual && (!!o.qShow || Math.abs(+o.qShift || 0) > 1e-3 || Math.abs((o.qSat ?? 100) - 100) > 1e-3 || Math.abs(+o.qLum || 0) > 1e-3);
  // how much of a colour is picked: 0 to 1, by its hue's distance from Hue° and its saturation
  function qualPick(o) {
    const hue = (((+o.qHue || 0) % 360) + 360) % 360, wd = clamp(+(o.qWidth ?? 25), 0, 180), soft = Math.max(1, clamp(+(o.qSoft ?? 15), 0, 180));
    const smin = clamp(+(o.qSatMin ?? 15), 0, 100) / 100, sSoft = Math.max(.02, soft / 360), inv = !!o.qInvert;
    const T = new Float32Array(360);
    for (let h = 0; h < 360; h++) { const dd = Math.abs(((h - hue + 540) % 360) - 180); T[h] = clamp(1 - (dd - wd) / soft, 0, 1); }
    return (h, sat) => { let m = T[h | 0] * clamp((sat - smin) / sSoft + .5, 0, 1); m = m * m * (3 - 2 * m); return inv ? 1 - m : m; };
  }
  function qualify(d, o) {
    const pick = qualPick(o), show = !!o.qShow, shift = +o.qShift || 0, sk = Math.max(0, (o.qSat ?? 100) / 100), lk = clamp(+o.qLum || 0, -100, 100) / 100;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), ch = mx - mn;
      let h = 0; if (ch > 1e-6) { h = mx === r ? (g - b) / ch : mx === g ? 2 + (b - r) / ch : 4 + (r - g) / ch; h *= 60; if (h < 0) h += 360; }
      const l = (mx + mn) / 2, sat = ch < 1e-6 ? 0 : ch / (1 - Math.abs(2 * l - 1) || 1e-6), m = pick(h, mx > 0 ? ch / mx : 0);
      if (show) { d[i] = d[i + 1] = d[i + 2] = m * 255; continue; }
      if (m < 1e-3) continue;
      // the colour turned, its saturation and lightness changed, in HSL, then mixed in by how much it was picked
      const H = ((h + shift) % 360 + 360) % 360, S2 = clamp(sat * sk, 0, 1), L2 = clamp(lk >= 0 ? l + (1 - l) * lk : l * (1 + lk), 0, 1);
      const C = (1 - Math.abs(2 * L2 - 1)) * S2, X = C * (1 - Math.abs((H / 60) % 2 - 1)), M = L2 - C / 2, sx = (H / 60) | 0;
      const [rr, gg, bb] = sx === 0 ? [C, X, 0] : sx === 1 ? [X, C, 0] : sx === 2 ? [0, C, X] : sx === 3 ? [0, X, C] : sx === 4 ? [X, 0, C] : [C, 0, X];
      d[i] += ((rr + M) * 255 - d[i]) * m; d[i + 1] += ((gg + M) * 255 - d[i + 1]) * m; d[i + 2] += ((bb + M) * 255 - d[i + 2]) * m;
    }
  }
  // whether the grade changes anything: a layer left neutral is drawn straight, with no pixel work
  const graded = (o, curves) => GRADE.some(k => Math.abs((+o[k] || 0) - NEUTRAL[k]) > 1e-4 && o[k] != null) || wheelsOn(o) || curvesOn(curves) || +o.keep > 0 || toneOn(o) || qualOn(o);
  // The grade, as one table per channel: white balance and exposure, then levels, then the colour wheels, then the
  // channel's own curve, then the RGB curve. Built once per change, so grading a frame is three lookups a pixel.
  const tableCache = new Map();
  function tables(o, curves) {
    const key = [...GRADE, ...WHEELS].map(k => (+o[k] || 0).toFixed(3)).join(',') + JSON.stringify(curves || null);
    if (tableCache.has(key)) return tableCache.get(key);
    const ct = { rgb: curveTable(curves?.rgb), r: curveTable(curves?.r), g: curveTable(curves?.g), b: curveTable(curves?.b) };
    // warmer is more red and less blue; a positive tint is magenta (less green)
    const t = (+o.temp || 0) / 100, ti = (+o.tint || 0) / 100, ex = 2 ** (+o.expo || 0);
    const wb = [1 + t * .25, 1 - ti * .2, 1 - t * .25];
    const lb = clamp(+o.lvBlack || 0, 0, 254), lw = clamp(o.lvWhite ?? 255, lb + 1, 255), g = clamp(o.gamma ?? 1, .05, 10);
    const ob = clamp(+o.outBlack || 0, 0, 255), ow = clamp(o.outWhite ?? 255, 0, 255);
    const wl = wheelsOn(o) ? wheelParts(o) : null;
    const out = ['r', 'g', 'b'].map((ch, c) => {
      const T = new Uint8ClampedArray(256);
      for (let v = 0; v < 256; v++) {
        let x = v * wb[c] * ex;
        x = clamp((x - lb) / (lw - lb), 0, 1) ** (1 / g);
        x = (ob + x * (ow - ob)) / 255;
        if (wl) x = clamp(wheel(x, wl[c]), 0, 1);
        T[v] = Math.round(sample(ct.rgb, sample(ct[ch], x)) * 255);
      }
      return T;
    });
    if (tableCache.size > 64) tableCache.clear();
    tableCache.set(key, out); return out;
  }

  // ---------- keeping one colour ----------
  // Everything but one colour goes grey: the red of a tie, a sign or a door in a world gone to concrete. Keep (%) is
  // how far the rest is taken to grey, Keep hue the colour kept (degrees round the colour wheel: 0 red, 30 orange,
  // 60 yellow, 120 green, 200 sky blue, 240 blue, 300 magenta), Hue range how far either side of it still counts, and
  // Edge soft how gently it fades out past that. Pale pixels have little colour to keep (skin, a cream wall), so
  // they go grey with the rest however close their hue is.
  const keepTables = new Map();
  function keepTable(hue, range, soft) {
    const key = `${hue}|${range}|${soft}`; let T = keepTables.get(key); if (T) return T;
    T = new Float32Array(361);
    for (let h = 0; h <= 360; h++) { let d = Math.abs(h - hue) % 360; if (d > 180) d = 360 - d; T[h] = 1 - clamp((d - range) / soft, 0, 1); }
    if (keepTables.size > 32) keepTables.clear(); keepTables.set(key, T); return T;
  }
  function keepOne(d, o) {
    const amt = clamp(+o.keep || 0, 0, 100) / 100; if (!amt) return;
    const hue = Math.round((((+o.keepHue || 0) % 360) + 360) % 360), range = clamp(+(o.keepRange ?? 20), 0, 180), soft = Math.max(1, clamp(+(o.keepSoft ?? 15), 0, 180));
    const T = keepTable(hue, range, soft);
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2], mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b), ch = mx - mn;
      const l = .2126 * r + .7152 * g + .0722 * b;
      let k = 0;
      if (ch > 8) {
        let h = mx === r ? (g - b) / ch : mx === g ? 2 + (b - r) / ch : 4 + (r - g) / ch; h *= 60; if (h < 0) h += 360;
        const sat = ch / mx, f = clamp((sat - .3) / .25, 0, 1);
        k = T[h | 0] * f * f * (3 - 2 * f);
      }
      const keep = 1 - amt * (1 - k);
      d[i] = l + (r - l) * keep; d[i + 1] = l + (g - l) * keep; d[i + 2] = l + (b - l) * keep;
    }
  }

  // ---------- 3D LUTs ----------
  // A .cube file: LUT_3D_SIZE N, then N³ lines of "r g b" with red changing fastest.
  function parseCube(text) {
    let size = 0, min = [0, 0, 0], max = [1, 1, 1]; const vals = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim(); if (!line || line[0] === '#') continue;
      const parts = line.split(/\s+/), head = parts[0].toUpperCase();
      if (head === 'LUT_3D_SIZE') size = parseInt(parts[1], 10);
      else if (head === 'LUT_1D_SIZE') throw new Error('This is a 1D LUT. Riptide reads 3D LUTs (LUT_3D_SIZE).');
      else if (head === 'DOMAIN_MIN') min = parts.slice(1, 4).map(Number);
      else if (head === 'DOMAIN_MAX') max = parts.slice(1, 4).map(Number);
      else if (/^[-+.\d]/.test(parts[0]) && parts.length >= 3) vals.push(+parts[0], +parts[1], +parts[2]);
    }
    if (!(size >= 2 && size <= 129)) throw new Error('No LUT_3D_SIZE in this file, so it is not a 3D .cube LUT.');
    if (vals.length !== size ** 3 * 3) throw new Error(`The file has ${vals.length / 3} colours where a size ${size} LUT has ${size ** 3}.`);
    // stored as 0..1, whatever its domain; four decimals is far finer than 8-bit colour
    const data = vals.map((v, i) => Math.round(clamp((v - min[i % 3]) / ((max[i % 3] - min[i % 3]) || 1), 0, 1) * 1e4) / 1e4);
    return { size, data };
  }
  const lutArrays = new WeakMap();
  const lutArray = lut => { let a = lutArrays.get(lut); if (!a) { a = Float32Array.from(lut.data); lutArrays.set(lut, a); } return a; };

  // ---------- keying ----------
  // Pixels near the key colour, judged by colour alone (their brightness ignored, so a shadow on the screen keys
  // out too), go clear: fully within Tolerance, fading out over Softness. Spill takes the key's colour out of the
  // edges and reflections it left on the subject.
  function key(d, o) {
    const [kr, kg, kb] = hexRGB(o.keyColor);
    const kcb = -.168736 * kr - .331264 * kg + .5 * kb, kcr = .5 * kr - .418688 * kg - .081312 * kb;
    const thr = clamp(+o.keyTol || 0, 0, 100) * 1.4, soft = Math.max(1, clamp(+o.keySoft || 0, 0, 100) * 1.4);
    const dom = kr >= kg && kr >= kb ? 0 : kg >= kb ? 1 : 2, o1 = (dom + 1) % 3, o2 = (dom + 2) % 3;
    const spill = clamp(+o.spill || 0, 0, 100) / 100;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const cb = -.168736 * r - .331264 * g + .5 * b, cr = .5 * r - .418688 * g - .081312 * b;
      const a = clamp((Math.hypot(cb - kcb, cr - kcr) - thr) / soft, 0, 1);
      if (a < 1) d[i + 3] = d[i + 3] * a;
      if (spill) { const lim = Math.max(d[i + o1], d[i + o2]), v = d[i + dom]; if (v > lim) d[i + dom] = v - (v - lim) * spill; }
    }
  }

  // Luma key: pixels darker than Level % (or, keying the brights, lighter than 100 − Level %) go, fading in over Softness %
  function lumaKey(d, o) {
    const cut = clamp(+o.lumaCut || 0, 0, 100) / 100 * 255, soft = Math.max(1, clamp(+o.lumaSoft || 0, 0, 100) / 100 * 255), dark = o.lumaKey !== 'light';
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const l = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2], a = dark ? clamp((l - cut) / soft, 0, 1) : clamp((255 - cut - l) / soft, 0, 1);
      if (a < 1) d[i + 3] = d[i + 3] * a;
    }
  }

  // Everything, in order, over one layer's pixels: key, grade, LUT.
  function apply(d, o, curves, lut) {
    if (o.chroma) key(d, o);
    if (o.lumaKey && o.lumaKey !== 'none') lumaKey(d, o);
    // the colour wheels are in the same tables: on their own they need them too
    if (GRADE.some(k => Math.abs((+o[k] || 0) - NEUTRAL[k]) > 1e-4 && o[k] != null) || wheelsOn(o) || curvesOn(curves)) {
      const [R, G, B] = tables(o, curves);
      for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; d[i] = R[d[i]]; d[i + 1] = G[d[i + 1]]; d[i + 2] = B[d[i + 2]]; }
    }
    if (+o.keep > 0) keepOne(d, o);
    const mix = clamp((o.lutMix ?? 100) / 100, 0, 1);
    if (lut && mix > 0) {
      const N = lut.size, L = lutArray(lut), s = (N - 1) / 255, N2 = N * N;
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue;
        const fr = d[i] * s, fg = d[i + 1] * s, fb = d[i + 2] * s;
        const r0 = Math.min(N - 2, fr | 0), g0 = Math.min(N - 2, fg | 0), b0 = Math.min(N - 2, fb | 0);
        const dr = fr - r0, dg = fg - g0, db = fb - b0;
        // the eight corners of the cell the colour falls in
        const p000 = (r0 + g0 * N + b0 * N2) * 3, p100 = p000 + 3, p010 = p000 + N * 3, p110 = p010 + 3;
        const p001 = p000 + N2 * 3, p101 = p001 + 3, p011 = p001 + N * 3, p111 = p011 + 3;
        for (let c = 0; c < 3; c++) {
          const c00 = L[p000 + c] + (L[p100 + c] - L[p000 + c]) * dr, c10 = L[p010 + c] + (L[p110 + c] - L[p010 + c]) * dr;
          const c01 = L[p001 + c] + (L[p101 + c] - L[p001 + c]) * dr, c11 = L[p011 + c] + (L[p111 + c] - L[p011 + c]) * dr;
          const lo = c00 + (c10 - c00) * dg, hi = c01 + (c11 - c01) * dg, v = (lo + (hi - lo) * db) * 255;
          d[i + c] = d[i + c] + (v - d[i + c]) * mix;
        }
      }
    }
    if (qualOn(o)) qualify(d, o);
    if (toneOn(o)) tone(d, o);
  }

  return { QUAL, QUAL_NEUTRAL, qualOn, qualPick, TONE, TONE_NEUTRAL, toneOn, GRADE, NEUTRAL, WHEELS, WHEELS_NEUTRAL, WHEEL_NAMES, wheelsOn, wheelParts, huePush, KEEP, KEEP_NEUTRAL, keepOne, IDENTITY, graded, curvesOn, isIdentity, curveTable, sample, parseCube, apply, key, tables };
})();
