// Glow: the bright parts of a picture or clip spread soft light round them, as a lens and film do with a lamp, a
// window or a neon sign (and, on an adjustment layer, everything under it). Under Glow: Amount %, Threshold (how
// bright a part has to be to glow), Size (how far the light reaches, on a 1080 tall frame), Tint and Tint % (the
// glow's own colour, or the picture's), and Lens dirt %, the smudges and specks on a lens that light up where the
// glow falls, the way a camera pointed at the sun shows them (Variation picks other dirt). The light can spread
// past the layer's own edges. Agents use glow.
const Bloom = (() => {
  const KEYS = ['glowAmt', 'glowThr', 'glowSize', 'glowTint', 'glowTintAmt', 'glowDirt', 'glowSeed'];
  Object.assign(DEFAULTS, { glowAmt: 0, glowThr: 70, glowSize: 40, glowTint: '#ffffff', glowTintAmt: 0, glowDirt: 0, glowSeed: 1 });
  Object.assign(LABEL, { glowAmt: 'Amount %', glowThr: 'Threshold %', glowSize: 'Size px', glowTint: 'Tint', glowTintAmt: 'Tint %', glowDirt: 'Lens dirt %', glowSeed: 'Variation' });
  for (const [t, ks] of Object.entries(PROPS)) if ((ks.includes('blur') && t !== 'group' && t !== 'camera' || t === 'adjust') && !ks.includes('glowAmt')) ks.push(...KEYS);
  if (typeof COLORS !== 'undefined' && Array.isArray(COLORS) && !COLORS.includes('glowTint')) COLORS.push('glowTint');
  GROUPS.push(['Glow', KEYS]); ANIM.push('glowAmt', 'glowThr', 'glowSize', 'glowDirt');
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => +L.p.glowAmt > 0 || !!L.keys.glowAmt?.length;
  const on = o => +o.glowAmt > 0;
  (window.FINISH_WANTS ||= []).push(L => +L.p.glowAmt > 0 || !!L.keys.glowAmt?.length);
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  // three box blurs in a row, across then down, on one channel: close to a soft round blur of radius R
  function blur(d, w, h, R) {
    R = Math.max(1, Math.round(R)); const t = new Float32Array(d.length);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let x = -R; x <= R; x++) s += d[o + Math.min(w - 1, Math.max(0, x))];
        for (let x = 0; x < w; x++) { t[o + x] = s / (2 * R + 1); s += d[o + Math.min(w - 1, x + R + 1)] - d[o + Math.max(0, x - R)]; } }
      for (let x = 0; x < w; x++) { let s = 0; for (let y = -R; y <= R; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (let y = 0; y < h; y++) { d[y * w + x] = s / (2 * R + 1); s += t[Math.min(h - 1, y + R + 1) * w + x] - t[Math.max(0, y - R) * w + x]; } }
    }
    return d;
  }
  // a lens's dirt: soft smudges, a few rings where a drop dried, and fine specks, 0 to 1
  const DIRT = new Map();
  function dirt(w, h, seed) {
    const key = `${w}x${h}|${seed}`; if (DIRT.has(key)) return DIRT.get(key);
    let s = (seed * 9301 + 49297) % 233280 || 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, m = Math.min(w, h), D = new Float32Array(w * h);
    const blot = (cx, cy, rad, a, ring) => { const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(w - 1, Math.ceil(cx + rad)), y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(h - 1, Math.ceil(cy + rad));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const q = Math.hypot(x - cx, y - cy) / rad; if (q >= 1) continue; const v = ring ? Math.exp(-(((q - .82) / .07) ** 2)) * .9 + (1 - q) * .15 : (1 - q * q) ** 2; D[y * w + x] += a * v; } };
    for (let i = 0; i < 46; i++) blot(r() * w, r() * h, m * (.03 + r() * .13), .15 + r() * .35, false);
    for (let i = 0; i < 7; i++) blot(r() * w, r() * h, m * (.03 + r() * .05), .5 + r() * .4, true);
    for (let i = 0; i < 260; i++) blot(r() * w, r() * h, m * (.003 + r() * .008), .4 + r() * .6, false);
    let mx = 0; for (const v of D) if (v > mx) mx = v; for (let i = 0; i < D.length; i++) D[i] = Math.min(1, D[i] / (mx * .7 || 1));
    DIRT.set(key, D); if (DIRT.size > 6) DIRT.delete(DIRT.keys().next().value); return D;
  }
  const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); const v = m ? parseInt(m[1], 16) : 0xffffff; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  let SMALL = null;
  function apply(A, rg, o, box, k, L, t) {
    const W = A.cv.width, H = A.cv.height, amt = Math.max(0, num(o.glowAmt, 0)) / 100; if (!amt) return;
    const R = Math.max(1, num(o.glowSize, 40)) * (typeof S !== 'undefined' ? S.h / 1080 : 1) * k, pad = Math.ceil(R * 2.5);
    // the light can reach past the layer's own pixels
    const x0 = Math.max(0, rg.x - pad), y0 = Math.max(0, rg.y - pad), x1 = Math.min(W, rg.x + rg.w + pad), y1 = Math.min(H, rg.y + rg.h + pad), gw = x1 - x0, gh = y1 - y0; if (gw < 2 || gh < 2) return;
    const q = Math.max(1, Math.min(8, Math.round(R / 6))), w = Math.max(2, Math.ceil(gw / q)), h = Math.max(2, Math.ceil(gh / q));
    if (!SMALL) SMALL = document.createElement('canvas'); if (SMALL.width !== w || SMALL.height !== h) { SMALL.width = w; SMALL.height = h; }
    const g = SMALL.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.imageSmoothingQuality = 'high'; g.drawImage(A.cv, x0, y0, gw, gh, 0, 0, w, h);
    const im = g.getImageData(0, 0, w, h), d = im.data, n = w * h, thr = Math.max(0, Math.min(99, num(o.glowThr, 70))) / 100 * 255, [tr, tg, tb] = hex(o.glowTint), ta = Math.max(0, Math.min(100, num(o.glowTintAmt, 0))) / 100;
    // the part bright enough to glow, with a soft knee, in the glow's colour
    const ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0, p = 0; i < n; i++, p += 4) { const a = d[p + 3] / 255, l = (.2126 * d[p] + .7152 * d[p + 1] + .0722 * d[p + 2]) * a, b = Math.max(0, (l - thr) / Math.max(1, 255 - thr));
      const f = b * b * (3 - 2 * Math.min(1, b)) * a; ch[0][i] = (d[p] * (1 - ta) + tr * ta) * f; ch[1][i] = (d[p + 1] * (1 - ta) + tg * ta) * f; ch[2][i] = (d[p + 2] * (1 - ta) + tb * ta) * f; }
    // a tight core, a wider spread and a wide haze, added
    const r = R / q, out = [new Float32Array(n), new Float32Array(n), new Float32Array(n)], dirtAmt = Math.max(0, num(o.glowDirt, 0)) / 100, D = dirtAmt ? dirt(w, h, Math.round(num(o.glowSeed, 1))) : null;
    for (let c = 0; c < 3; c++) { const src = ch[c];
      for (const [rr, wt] of [[r * .25, .45], [r * .7, .35], [r * 1.6, .3]]) { const b = blur(src.slice(), w, h, rr); for (let i = 0; i < n; i++) out[c][i] += b[i] * wt; }
      // the dirt shows where the widest light falls on it
      if (D) { const b = blur(src.slice(), w, h, r * 4); for (let i = 0; i < n; i++) out[c][i] += b[i] * D[i] * dirtAmt * 6; } }
    // as light with no backing of its own: as opaque as its brightest channel, its colour that light over that
    for (let i = 0, p = 0; i < n; i++, p += 4) { const R2 = Math.min(255, out[0][i] * amt * 3), G2 = Math.min(255, out[1][i] * amt * 3), B2 = Math.min(255, out[2][i] * amt * 3), m = Math.max(R2, G2, B2);
      if (m < .5) { d[p] = d[p + 1] = d[p + 2] = d[p + 3] = 0; continue; } const al = m / 255; d[p] = R2 / al; d[p + 1] = G2 / al; d[p + 2] = B2 / al; d[p + 3] = m; }
    g.putImageData(im, 0, 0);
    const a = A.c; a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'screen'; a.globalAlpha = 1; a.imageSmoothingQuality = 'high'; a.drawImage(SMALL, 0, 0, w, h, x0, y0, w * q, h * q); a.restore();
    rg.x = x0; rg.y = y0; rg.w = gw; rg.h = gh;
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  const addCmd = (group, label, run) => COMMANDS.push({ group, label, keys: [], run });
  addCmd('Colour', 'Glow on the whole frame', () => { commit(); const L = makeLayer('adjust', { ...(NEW_LAYER.adjust || {}), x: S.w / 2, y: S.h / 2, w: S.w, h: S.h }, 'Glow'); L.p.glowAmt = 60; sel = L.id; refresh(true); });
  Object.assign(LIVE.ops, {
    glow: a => {
      let L = a?.layer != null ? S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer) : null; if (a?.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L && !PROPS[L.type]?.includes('glowAmt')) throw new Error(`${L.name} cannot glow`);
      if (a?.tint != null && !/^#[0-9a-f]{6}$/i.test(a.tint)) throw new Error('tint is a colour such as #ffd08a');
      for (const [k, lo, hi] of [['amount', 0, 400], ['threshold', 0, 99], ['size', 1, 600], ['tint_amount', 0, 100], ['dirt', 0, 100]]) if (a?.[k] != null && !(+a[k] >= lo && +a[k] <= hi)) throw new Error(`${k} is ${lo} to ${hi}`);
      commit(); if (!L) L = makeLayer('adjust', { ...(NEW_LAYER.adjust || {}), x: S.w / 2, y: S.h / 2, w: S.w, h: S.h }, a?.name || 'Glow');
      const set = { glowAmt: a?.amount ?? (+L.p.glowAmt > 0 ? undefined : 60), glowThr: a?.threshold, glowSize: a?.size, glowTint: a?.tint, glowTintAmt: a?.tint_amount, glowDirt: a?.dirt, glowSeed: a?.variation };
      for (const [k2, v] of Object.entries(set)) if (v != null) L.p[k2] = v;
      refresh(true); return { ok: true, layer: L.name, id: L.id, amount: L.p.glowAmt, threshold: L.p.glowThr, size: L.p.glowSize, dirt: L.p.glowDirt };
    },
  });
  return { on, apply, blur, dirt };
})();
