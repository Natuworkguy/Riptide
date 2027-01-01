// Match colours: one clip or picture made to look like another, as two shots of the same scene from different cameras,
// or one filmed at noon and one at four, should cut together. The layer and the one it is matched to are each looked
// at alone (the layer as it is, without its curves; the other with its whole look), and for red, green and blue the
// layer's darkest to brightest values are mapped onto the other's: what is the darkest 5% of the layer's red becomes
// the darkest 5% of the other's red, its middle the other's middle, and so on up. The result goes into the layer's
// Curves (red, green and blue), where it can be seen and changed like any curve; Strength under 100% moves it only part
// of the way. A clip is looked at where the playhead is if it shows there, otherwise at its middle.
const ColourMatch = (() => {
  const QS = [0, .01, .04, .1, .2, .35, .5, .65, .8, .9, .96, .99, 1];
  const pictured = L => L && (L.type === 'video' || L.type === 'image') && L.p.asset && S.assets[L.p.asset];
  const when = L => visibleAt(L, time) ? time : (lin(L) + lout(L)) / 2;
  // the layer drawn alone at T, small, and its own pixels (where it is solid)
  async function look(L, t, without) {
    const saved = without ? L.p.curves : null; if (without) L.p.curves = null;
    try {
      await seekVideos(t);
      const k = Math.min(1, 480 / Math.max(S.w, S.h)), W = Math.max(8, Math.round(S.w * k)), H = Math.max(8, Math.round(S.h * k));
      const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
      g.setTransform(k, 0, 0, k, 0, 0); const i = S.layers.indexOf(L); if (finishes(L)) finishLayer(g, L, t, i); else drawLayer(g, L, t);
      const d = g.getImageData(0, 0, W, H).data, hist = [new Float64Array(256), new Float64Array(256), new Float64Array(256)]; let n = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; hist[0][d[i]]++; hist[1][d[i + 1]]++; hist[2][d[i + 2]]++; n++; }
      return { hist, n };
    } finally { if (without) L.p.curves = saved; }
  }
  // the value below which a share Q of the pixels fall
  function quantile(h, n, q) {
    const want = q * n; let s = 0;
    for (let v = 0; v < 256; v++) { const next = s + h[v]; if (next >= want && h[v] > 0) return v + (h[v] ? Math.min(1, Math.max(0, (want - s) / h[v])) : 0) - .5; s = next; }
    return 255;
  }
  // one channel's curve: the layer's quantiles onto the other's, rising, with the ends tied to black and white
  function curveFor(a, na, b, nb, strength) {
    let pts = QS.map(q => [Math.max(0, Math.min(1, quantile(a, na, q) / 255)), Math.max(0, Math.min(1, quantile(b, nb, q) / 255))]);
    pts = pts.map(([x, y]) => [x, x + (y - x) * strength]);
    const out = [];
    for (const [x, y] of pts) { const last = out.at(-1); if (last && x - last[0] < 1.5 / 255) { last[1] = Math.max(last[1], y); continue; } out.push([x, Math.max(y, last ? last[1] : 0)]); }
    if (out[0][0] > .01) out.unshift([0, Math.max(0, Math.min(out[0][1], out[0][1] - out[0][0]))]);
    const end = out.at(-1); if (end[0] < .99) out.push([1, Math.min(1, Math.max(end[1], end[1] + (1 - end[0])))]);
    return out.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]);
  }
  async function match(L, R, strength = 1) {
    if (!pictured(L)) throw new Error(`${L?.name || 'That layer'} is not a clip or a picture`);
    if (!pictured(R)) throw new Error(`${R?.name || 'That layer'} is not a clip or a picture`);
    if (L === R) throw new Error('Pick another layer to match to');
    const back = time;
    try {
      const A = await look(L, when(L), true), B = await look(R, when(R), false);
      if (A.n < 50) throw new Error(`${L.name} has too little showing to measure`);
      if (B.n < 50) throw new Error(`${R.name} has too little showing to measure`);
      const s = Math.max(0, Math.min(1, strength));
      const [r, g, b] = [0, 1, 2].map(c => curveFor(A.hist[c], A.n, B.hist[c], B.n, s));
      L.p.curves = { rgb: Grade.IDENTITY.map(p => p.slice()), r, g, b };
      return { r, g, b };
    } finally { await seekVideos(back); refresh(); }
  }
  // the right-click menu: every other clip and picture to match to
  function items(L) {
    if (!pictured(L)) return [];
    const others = S.layers.filter(o => o !== L && pictured(o));
    return [{ label: 'Match colours to', disabled: !others.length, sub: others.slice(0, 30).map(o => ({ label: o.name, act: () => run(L, o) })) }];
  }
  async function run(L, R) {
    status(`Matching ${L.name} to ${R.name}…`);
    try { await match(L, R); setSelection([L.id]); status(`${L.name} matched to ${R.name}: it's in the layer's Curves, to change or take off`); }
    catch (e) { status(e.message); }
  }
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Colour', 'Match colours to another layer (select both: the one to change is the one picked last)', '', () => {
    const ls = selLayers().filter(pictured);
    if (ls.length !== 2) return status('Select two clips or pictures: the one to match to, then Shift-click the one to change');
    const L = ls.find(l => l === cur()) || ls[0]; run(L, ls.find(l => l !== L));
  });

  const find = a => a == null ? null : S.layers.find(l => l.id === +a) || S.layers.find(l => l.name === a);
  Object.assign(LIVE.ops, {
    match_colour: async a => {
      const L = find(a.id ?? a.layer), R = find(a.to);
      if (!L) throw new Error(`No layer ${JSON.stringify(a.id ?? a.layer)}. Call get_project for ids.`);
      if (!R) throw new Error(`No layer ${JSON.stringify(a.to)} to match to`);
      if (a.strength != null && !(+a.strength >= 0 && +a.strength <= 100)) throw new Error('strength: 0 to 100 (%)');
      const r = await match(L, R, a.strength != null ? +a.strength / 100 : 1);
      return { ok: true, message: `matched ${L.name}'s colours to ${R.name}; the change is in its curves (red, green and blue)`, curves: r };
    },
  });
  return { match, items, curveFor, quantile };
})();
