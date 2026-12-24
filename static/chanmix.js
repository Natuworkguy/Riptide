// Channel mixer: each colour of a picture made again from a mix of its red, green and blue. Under Channel mixer, nine
// percentages: Red from red, from green, from blue, and the same for Green and Blue (100, 0, 0 for each of its own
// leaves it as it was). Monochrome makes a black and white from the Red row's mix, the way a filter in front of a
// black and white film picks which colours come out light (a red filter darkens a blue sky); Keep brightness puts each
// pixel back to its own brightness after the mix, so a colour swap does not darken or lighten it. Every value keys.
// Pictures, clips, any layer, and adjustment layers for everything under them. Agents use channel_mixer.
const ChanMix = (() => {
  const ROWS = ['R', 'G', 'B'], NUM = ROWS.flatMap(o => ROWS.map(i => 'cm' + o + i)), KEYS = [...NUM, 'cmMono', 'cmKeep'];
  const NAME = { R: 'Red', G: 'Green', B: 'Blue' };
  Object.assign(DEFAULTS, Object.fromEntries(NUM.map(k => [k, k[2] === k[3] ? 100 : 0])), { cmMono: false, cmKeep: false });
  Object.assign(LABEL, Object.fromEntries(NUM.map(k => [k, `${NAME[k[2]]} from ${NAME[k[3]].toLowerCase()} %`])), { cmMono: 'Monochrome', cmKeep: 'Keep brightness' });
  ANIM.push(...NUM);
  const F = window.FLAGS || (window.FLAGS = new Set()); F.add('cmMono'); F.add('cmKeep');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Channel mixer', KEYS]);
  const mat = o => NUM.map(k => (Number.isFinite(+o[k]) ? +o[k] : DEFAULTS[k]) / 100);
  const on = o => !!o.cmMono || NUM.some(k => Math.abs((Number.isFinite(+o[k]) ? +o[k] : DEFAULTS[k]) - DEFAULTS[k]) > .01);
  const wants = L => on(L.p) || NUM.some(k => L.keys[k]?.length);
  // the mix on the region RG of the sheet's context A
  function apply(a, rg, o) {
    if (!on(o) || rg.w < 1 || rg.h < 1) return;
    const m = mat(o), mono = !!o.cmMono, keep = !!o.cmKeep, img = a.getImageData(rg.x, rg.y, rg.w, rg.h), D = img.data;
    const c8 = v => v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
    for (let j = 0; j < D.length; j += 4) { if (!D[j + 3]) continue;
      const r = D[j], g = D[j + 1], b = D[j + 2];
      let R = m[0] * r + m[1] * g + m[2] * b, G, B;
      if (mono) G = B = R; else { G = m[3] * r + m[4] * g + m[5] * b; B = m[6] * r + m[7] * g + m[8] * b; }
      if (keep) { const y0 = .299 * r + .587 * g + .114 * b, y1 = .299 * R + .587 * G + .114 * B;
        if (y1 > 1e-3) { const f = y0 / y1; R *= f; G *= f; B *= f; } else R = G = B = y0;
        // what went over 255 is spread back so the brightness stays
        const hi = Math.max(R, G, B); if (hi > 255) { const t = (hi - 255) / Math.max(1e-6, hi - y0); R -= (R - y0) * t; G -= (G - y0) * t; B -= (B - y0) * t; } }
      D[j] = c8(R); D[j + 1] = c8(G); D[j + 2] = c8(B); }
    a.putImageData(img, rg.x, rg.y);
  }
  Object.assign(LIVE.ops, {
    // RED, GREEN, BLUE: each [from red, from green, from blue] in percent (-200 to 200)
    channel_mixer: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('cmRR')) throw new Error(`${L.name} cannot take a channel mix`);
      for (const k of ['red', 'green', 'blue']) if (a[k] != null && !(Array.isArray(a[k]) && a[k].length === 3 && a[k].every(v => Number.isFinite(+v) && +v >= -200 && +v <= 200)))
        throw new Error(`${k} is three percentages, from red, green and blue, each -200 to 200`);
      if (a.reset) NUM.forEach(k => setProp(L, k, DEFAULTS[k]));
      [['red', 'R'], ['green', 'G'], ['blue', 'B']].forEach(([k, o]) => { if (a[k]) ROWS.forEach((i, n) => setProp(L, 'cm' + o + i, +a[k][n])); });
      if (a.monochrome != null) L.p.cmMono = !!a.monochrome; if (a.keep_brightness != null) L.p.cmKeep = !!a.keep_brightness;
      refresh(); const p = L.p, row = o => ROWS.map(i => p['cm' + o + i]).join('/');
      return { ok: true, message: on(p) ? `${L.name}: ${p.cmMono ? `black and white from ${row('R')}` : `red ${row('R')}, green ${row('G')}, blue ${row('B')}`}${p.cmKeep ? ', brightness kept' : ''}` : `${L.name}: no channel mix` };
    },
  });
  return { apply, on, wants };
})();
