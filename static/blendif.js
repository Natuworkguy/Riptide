// Blend if: how bright a layer is, and how bright what is under it is, decide where it shows, with no mask drawn.
// Under Blend if: Channel (Off, Grey, Red, Green or Blue) and two ranges, 0 to 255. This layer shows where its own
// brightness is between This shows from and This shows to, fully between This full from and This full to and
// fading in between, so a sky's white drops out of a picture of clouds, or the black of fire or sparks. Under it does
// the same with the brightness of what is beneath, so text sits only on the dark parts of a wall, or a tattoo only in
// the skin's mid-tones. Every value keys. Agents use blend_if.
const BlendIf = (() => {
  const THIS = ['bifT0', 'bifT1', 'bifT2', 'bifT3'], UNDER = ['bifU0', 'bifU1', 'bifU2', 'bifU3'], KEYS = ['bifCh', ...THIS, ...UNDER];
  Object.assign(DEFAULTS, { bifCh: '', bifT0: 0, bifT1: 0, bifT2: 255, bifT3: 255, bifU0: 0, bifU1: 0, bifU2: 255, bifU3: 255 });
  Object.assign(LABEL, { bifCh: 'Channel', bifT0: 'This shows from', bifT1: 'This full from', bifT2: 'This full to', bifT3: 'This shows to',
    bifU0: 'Under shows from', bifU1: 'Under full from', bifU2: 'Under full to', bifU3: 'Under shows to' });
  FRAME_CHOICES.bifCh = [['', 'Off'], ['gray', 'Grey'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']];
  ANIM.push(...THIS, ...UNDER);
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Blend if', KEYS]);
  const CH = new Set(['gray', 'r', 'g', 'b']);
  // the four points of a range, kept in order and within 0 to 255
  const pts = (o, K) => { const v = K.map(k => Math.max(0, Math.min(255, +o[k] || 0))); for (let i = 1; i < 4; i++) if (v[i] < v[i - 1]) v[i] = v[i - 1]; return v; };
  const open = v => v[0] <= 0 && v[1] <= 0 && v[2] >= 255 && v[3] >= 255;
  const on = o => CH.has(o.bifCh) && !(open(pts(o, THIS)) && open(pts(o, UNDER)));
  const wants = L => CH.has(L.p.bifCh);
  // how much shows, 0 to 1, at brightness X for a range [a, b, c, d]
  const table = v => { const T = new Float32Array(256);
    for (let x = 0; x < 256; x++) T[x] = x < v[0] || x > v[3] ? 0 : x < v[1] ? (v[1] - v[0] < 1e-6 ? 1 : (x - v[0]) / (v[1] - v[0])) : x <= v[2] ? 1 : (v[3] - v[2] < 1e-6 ? 1 : (v[3] - x) / (v[3] - v[2]));
    return T; };
  // A: the layer's own sheet; UNDER: what has been laid down before it; RG: the part of the sheet to change
  function apply(a, under, rg, o) {
    if (!on(o) || rg.w < 1 || rg.h < 1) return;
    const ch = o.bifCh, TT = table(pts(o, THIS)), TU = table(pts(o, UNDER)), useU = !open(pts(o, UNDER));
    const img = a.getImageData(rg.x, rg.y, rg.w, rg.h), D = img.data, U = useU ? under.getImageData(rg.x, rg.y, rg.w, rg.h).data : null;
    const lev = (P, j) => ch === 'r' ? P[j] : ch === 'g' ? P[j + 1] : ch === 'b' ? P[j + 2] : Math.round(.299 * P[j] + .587 * P[j + 1] + .114 * P[j + 2]);
    for (let j = 0; j < D.length; j += 4) { if (!D[j + 3]) continue;
      let f = TT[lev(D, j)]; if (useU && f) f *= U[j + 3] ? TU[lev(U, j)] : 1;
      if (f < 1) D[j + 3] = Math.round(D[j + 3] * f); }
    a.putImageData(img, rg.x, rg.y);
  }
  Object.assign(LIVE.ops, {
    blend_if: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('bifCh')) throw new Error(`${L.name} cannot blend this way`);
      const chs = { off: '', grey: 'gray', gray: 'gray', red: 'r', green: 'g', blue: 'b', r: 'r', g: 'g', b: 'b' };
      if (a.channel != null && !(String(a.channel) in chs)) throw new Error('channel is off, grey, red, green or blue');
      for (const k of ['this', 'under']) if (a[k] != null && !(Array.isArray(a[k]) && a[k].length === 4 && a[k].every(v => +v >= 0 && +v <= 255) && a[k].every((v, i, A) => !i || +v >= +A[i - 1])))
        throw new Error(`${k} is four levels from 0 to 255, in order: shows from, full from, full to, shows to`);
      if (a.channel != null) setProp(L, 'bifCh', chs[String(a.channel)]); else if (!CH.has(L.p.bifCh) && (a.this || a.under)) setProp(L, 'bifCh', 'gray');
      if (a.this) THIS.forEach((k, i) => setProp(L, k, +a.this[i])); if (a.under) UNDER.forEach((k, i) => setProp(L, k, +a.under[i]));
      refresh(); const p = L.p;
      return { ok: true, message: CH.has(p.bifCh) ? `${L.name} blends if ${FRAME_CHOICES.bifCh.find(([v]) => v === p.bifCh)[1].toLowerCase()}: this ${THIS.map(k => p[k]).join(', ')}; under ${UNDER.map(k => p[k]).join(', ')}` : `${L.name}: blend if off` };
    },
  });
  return { apply, on, wants, table };
})();
