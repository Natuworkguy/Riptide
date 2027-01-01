// Selective colour and Photo filter, as a photo editor has them. Selective colour: pick a range in Colours (reds,
// yellows, greens, cyans, blues, magentas, whites, neutrals or blacks) and move its Cyan, Magenta, Yellow and Black
// (-100 to 100): more cyan takes red out of that range, more magenta takes green out, more yellow takes blue out, and
// more black darkens it. Each range keeps its own four, so the reds can go warmer while the blues go deeper. Relative
// changes each by how much of that ink the colour already has (gentle on pale colours); Absolute changes them all by
// the same. Photo filter lays a coloured glass over the picture: Filter colour, Density % (0 off) and Keep brightness,
// which puts every pixel back to its own brightness so the glass only tints. Pictures, clips, any layer, and
// adjustment layers for everything under them; every amount keys. Agents use selective_colour and photo_filter.
const SelColour = (() => {
  const RANGES = [['reds', 'Reds'], ['yellows', 'Yellows'], ['greens', 'Greens'], ['cyans', 'Cyans'], ['blues', 'Blues'], ['magentas', 'Magentas'], ['whites', 'Whites'], ['neutrals', 'Neutrals'], ['blacks', 'Blacks']];
  const INKS = [['C', 'Cyan'], ['M', 'Magenta'], ['Y', 'Yellow'], ['K', 'Black']];
  const key = (r, i) => `sc_${r}_${i}`, NUM = RANGES.flatMap(([r]) => INKS.map(([i]) => key(r, i)));
  const SC = ['scPick', 'scMode', ...NUM], PF = ['pfColor', 'pfDensity', 'pfKeep'];
  Object.assign(DEFAULTS, Object.fromEntries(NUM.map(k => [k, 0])), { scPick: 'reds', scMode: 'relative', pfColor: '#ec8a00', pfDensity: 0, pfKeep: true });
  Object.assign(LABEL, Object.fromEntries(NUM.map(k => [k, `${INKS.find(i => i[0] === k.split('_')[2])[1]} %`])), { scPick: 'Colours', scMode: 'Method', pfColor: 'Filter colour', pfDensity: 'Density %', pfKeep: 'Keep brightness' });
  FRAME_CHOICES.scPick = RANGES; FRAME_CHOICES.scMode = [['relative', 'Relative'], ['absolute', 'Absolute']];
  ANIM.push(...NUM, 'pfDensity'); COLORS.push('pfColor');
  (window.FLAGS ||= new Set()).add('pfKeep');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...SC, ...PF);
  GROUPS.push(['Selective colour', SC], ['Photo filter', PF]);
  // only the picked range's four show; the method once anything is moved
  const SHOW = window.PROP_SHOW || (window.PROP_SHOW = {});
  for (const k of NUM) SHOW[k] = (L, o) => k.split('_')[1] === (o.scPick || 'reds');
  for (const k of ['pfColor', 'pfKeep']) SHOW[k] = (L, o) => +o.pfDensity > 0 || !!L.keys.pfDensity?.length;

  const val = (o, k) => Number.isFinite(+o[k]) ? +o[k] : 0;
  const scOn = o => NUM.some(k => Math.abs(val(o, k)) > .05);
  const pfOn = o => +o.pfDensity > .05;
  const on = o => scOn(o) || pfOn(o);
  const wants = L => on(L.p) || [...NUM, 'pfDensity'].some(k => L.keys[k]?.length);
  // how much of a colour (0 to 1 each) is in each range
  function weights(r, g, b, w) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), md = r + g + b - mx - mn;
    w.fill(0);
    if (mx > mn) {
      if (mx === r) w[0] = mx - md; if (mx === g) w[2] = mx - md; if (mx === b) w[4] = mx - md;   // reds, greens, blues
      if (mn === b) w[1] = md - mn; if (mn === r) w[3] = md - mn; if (mn === g) w[5] = md - mn;   // yellows, cyans, magentas
    }
    w[6] = Math.max(0, mn * 2 - 1);                                            // whites
    w[8] = Math.max(0, 1 - mx * 2);                                            // blacks
    w[7] = Math.max(0, 1 - Math.abs(mx - .5) - Math.abs(mn - .5));             // neutrals
    return w;
  }
  // the sheet's region RG through both, in that order
  function apply(a, rg, o) {
    if (!on(o) || rg.w < 1 || rg.h < 1) return;
    const img = a.getImageData(rg.x, rg.y, rg.w, rg.h), D = img.data, rel = o.scMode !== 'absolute', w = new Float32Array(9);
    const amt = RANGES.map(([r]) => INKS.map(([i]) => val(o, key(r, i)) / 100)), sc = scOn(o);
    const pf = pfOn(o), dens = Math.min(100, +o.pfDensity || 0) / 100, keep = o.pfKeep !== false && o.pfKeep !== 'false';
    const fc = (() => { const c = resolveColor(o.pfColor) || '#ec8a00'; return [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255]; })();
    const c8 = v => v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
    for (let j = 0; j < D.length; j += 4) { if (!D[j + 3]) continue;
      let r = D[j] / 255, g = D[j + 1] / 255, b = D[j + 2] / 255;
      if (sc) { weights(r, g, b, w); let dr = 0, dg = 0, db = 0, dk = 0;
        for (let q = 0; q < 9; q++) { const wq = w[q]; if (wq <= 0) continue; const A = amt[q]; dr += A[0] * wq; dg += A[1] * wq; db += A[2] * wq; dk += A[3] * wq; }
        // more of an ink is less of the light it takes away; Relative goes by how much ink is there already
        if (rel) { r -= dr > 0 ? dr * (1 - r) : dr * r; g -= dg > 0 ? dg * (1 - g) : dg * g; b -= db > 0 ? db * (1 - b) : db * b; }
        else { r -= dr; g -= dg; b -= db; }
        if (dk) { const f = rel ? 1 - dk : 1; if (rel) { r *= f; g *= f; b *= f; } else { r -= dk; g -= dk; b -= dk; } }
        r = Math.max(0, Math.min(1, r)); g = Math.max(0, Math.min(1, g)); b = Math.max(0, Math.min(1, b)); }
      if (pf) { const y0 = .299 * r + .587 * g + .114 * b; let R = r * (1 - dens) + r * fc[0] * dens * 2, G = g * (1 - dens) + g * fc[1] * dens * 2, B = b * (1 - dens) + b * fc[2] * dens * 2;
        if (keep) { const y1 = .299 * R + .587 * G + .114 * B; if (y1 > 1e-4) { const f = y0 / y1; R *= f; G *= f; B *= f; } }
        r = R; g = G; b = B; }
      D[j] = c8(r); D[j + 1] = c8(g); D[j + 2] = c8(b); }
    a.putImageData(img, rg.x, rg.y);
  }
  document.addEventListener('DOMContentLoaded', () => {
    const find = a => { const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) || (a.layer == null ? cur() : null);
      if (!L) throw new Error(a.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'Pick a layer'); if (!PROPS[L.type]?.includes('scPick')) throw new Error(`${L.name} is a ${L.type} layer, which does not take colour work`); return L; };
    const num = (v, lo, hi, what) => { if (!Number.isFinite(+v)) throw new Error(`${what}: a number from ${lo} to ${hi}`); return Math.max(lo, Math.min(hi, +v)); };
    Object.assign(LIVE.ops, {
      selective_colour: a => { const L = find(a), r = String(a.colours || a.range || '').toLowerCase();
        if (!RANGES.some(x => x[0] === r)) throw new Error(`colours: ${RANGES.map(x => x[0]).join(', ')}`);
        if (a.method) { if (!['relative', 'absolute'].includes(a.method)) throw new Error('method: relative or absolute'); L.p.scMode = a.method; }
        for (const [i, n] of [['C', 'cyan'], ['M', 'magenta'], ['Y', 'yellow'], ['K', 'black']]) if (a[n] != null) setProp(L, key(r, i), num(a[n], -100, 100, n));
        L.p.scPick = r; commit(); refresh(); return { ok: true, layer: L.id, colours: r, ...Object.fromEntries(INKS.map(([i, n]) => [n.toLowerCase(), L.p[key(r, i)]])) }; },
      photo_filter: a => { const L = find(a);
        if (a.color != null) { if (!isColor(a.color)) throw new Error('color: a colour such as #ec8a00'); L.p.pfColor = a.color; }
        if (a.density != null) setProp(L, 'pfDensity', num(a.density, 0, 100, 'density'));
        if (a.keep_brightness != null) L.p.pfKeep = !!a.keep_brightness;
        commit(); refresh(); return { ok: true, layer: L.id, color: L.p.pfColor, density: L.p.pfDensity, keep_brightness: L.p.pfKeep }; },
    });
  });
  return { RANGES, weights, on, wants, apply };
})();
