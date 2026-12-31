// Keyframe helpers, as an animator reaches for them: on the picked keyframes (or, with none picked, every keyframe of
// the picked layers), from Keyframes in the command palette, the timeline's right-click menu or an agent's keyframe_helpers tool.
//   Easy ease, Easy ease in, Easy ease out: the move slows into and out of each key (in: slows as it arrives; out:
//     starts slowly as it leaves), as a gentle curve, keeping the other end of each piece as it was.
//   Reverse in time: the picked keys play backwards over the same stretch of time, their curves turned round too.
//   Smooth out keys: a run of many keys (from recording a move, tracking, or by hand) thinned to the few that keep
//     within a small tolerance of it, so it is easy to change and plays smoothly.
//   Wiggle: shaking added to a property over a stretch of time, keys so many times a second, up to so far either way
//     (both ways at once for a position), the same each time for the same seed.
//   Even speed: the keys between a move's first and last spread out in time so the layer goes along its path at one
//     speed.
//   Sequence layers: the picked layers one after another in their order in the layer list, each starting as the one
//     before ends (or that long before, crossfading, or after, with a gap), their keys going with them.
//   Bake into keyframes: a layer's music links and formulas made into the keyframes they give, thinned to the few
//     that keep within a 250th of how far each moves, so the move can be changed by hand and goes to formats that only
//     take keys.
const KeyAssist = (() => {
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const byLayer = id => S.layers.find(l => l.id === id);
  // the keys to work on: {L, prop, keys: [key objects in time order]}
  function chosen() {
    const sel = selKeys.length ? selKeys : selKey ? [selKey] : [], out = new Map();
    const add = (L, p, k) => { const id = L.id + '|' + p; if (!out.has(id)) out.set(id, { L, prop: p, keys: [] }); const g = out.get(id); if (!g.keys.includes(k)) g.keys.push(k); };
    if (sel.length) for (const s of sel) { const L = byLayer(s.id); if (!L) continue; for (const p of s.prop ? [s.prop] : Object.keys(L.keys)) for (const k of L.keys[p] || []) if (near(k.t, s.t)) add(L, p, k); }
    else for (const L of selLayers()) for (const [p, ks] of Object.entries(L.keys)) for (const k of ks) add(L, p, k);
    for (const g of out.values()) g.keys.sort((a, b) => a.t - b.t);
    return [...out.values()].filter(g => typeof g.keys[0]?.v === 'number' || isFinite(+g.keys[0]?.v));
  }
  const LIN = [1 / 3, 1 / 3, 2 / 3, 2 / 3], GENTLE = .33;
  // ----- easy ease -----
  function easy(how) {
    const gs = chosen(); let n = 0;
    for (const g of gs) { const ks = g.L.keys[g.prop], pick = new Set(g.keys);
      for (let i = 0; i < ks.length - 1; i++) { const a = ks[i], b = ks[i + 1], outA = pick.has(a) && how !== 'in', inB = pick.has(b) && how !== 'out'; if (!outA && !inB) continue;
        if (a.ease === 'step') continue; const h = [...handlesOf(a)];
        if (outA) { h[0] = GENTLE; h[1] = 0; } if (inB) { h[2] = 1 - GENTLE; h[3] = 1; }
        a.ease = 'bezier'; a.bz = h.map(v => Math.round(v * 1000) / 1000); n++; } }
    if (!n) throw new Error('Pick keyframes with others after or before them');
    commit(); refresh(); return { pieces: n, keys: gs.reduce((s, g) => s + g.keys.length, 0) };
  }
  // ----- reverse -----
  function reverse() {
    const gs = chosen().filter(g => g.keys.length >= 2); if (!gs.length) throw new Error('Pick two or more keyframes of one property');
    for (const g of gs) { const K = g.keys, n = K.length, t0 = K[0].t, t1 = K[n - 1].t, T = K.map(k => k.t), vals = K.map(k => k.v), hs = K.map(k => [...handlesOf(k)]), steps = K.map(k => k.ease === 'step');
      // with the times turned round, key i now holds the value of key n-1-i, and the piece after it is the piece
      // that came before that one, played backwards
      const ts = K.map((k, i) => t0 + t1 - T[n - 1 - i]);
      for (let i = 0; i < n; i++) { const src = n - 1 - i, k = K[i]; k.t = +ts[i].toFixed(6); k.v = vals[src];
        if (i < n - 1) { const hb = hs[src - 1]; if (steps[src - 1]) { k.ease = 'step'; delete k.bz; } else { k.ease = 'bezier'; k.bz = [1 - hb[2], 1 - hb[3], 1 - hb[0], 1 - hb[1]].map(v => Math.round(v * 1000) / 1000); } } }
      g.L.keys[g.prop].sort((a, b) => a.t - b.t); }
    commit(); refresh(); return { properties: gs.length };
  }
  // ----- smoothing out: keep the fewest keys whose smooth curve stays within TOL (a share of the property's range) of
  // the run; the curve through what is left keeps its speed through each key, as a hand-drawn curve would
  // the fewest of the points (T, V) whose smooth curve keeps within TOL of all of them: their places, and each piece's
  // timing curve
  function fit(T, V, tol, span) {
    const n = T.length;
    // how fast it changes at each point, from the points right round it (a little wider over many, against wobble)
    const w = n > 20 ? 2 : 1, slope = i => { const a = Math.max(0, i - w), b = Math.min(n - 1, i + w); return (V[b] - V[a]) / ((T[b] - T[a]) || 1); };
    const curveOf = idx => { const m = idx.map(i => slope(i));
      return idx.slice(0, -1).map((i, q) => { const j = idx[q + 1], dt = T[j] - T[i], dv = V[j] - V[i];
        if (Math.abs(dv) < 1e-9 * span) return [1 / 3, 1 / 3, 2 / 3, 2 / 3];
        const cl = v => Math.max(-2, Math.min(3, v)); return [1 / 3, cl(m[q] * dt / dv / 3), 2 / 3, cl(1 - m[q + 1] * dt / dv / 3)]; }); };
    // the timing curve with its handles a third of the way along, as cubic: y(s) at s of the way
    const hermite = h => s => 3 * (1 - s) * (1 - s) * s * h[1] + 3 * (1 - s) * s * s * h[3] + s * s * s;
    const worstOf = (idx, bz) => { let worst = 0, at = -1;
      for (let q = 0; q < idx.length - 1; q++) { const i = idx[q], j = idx[q + 1], f = hermite(bz[q]);
        for (let r = i + 1; r < j; r++) { const v = V[i] + (V[j] - V[i]) * f((T[r] - T[i]) / ((T[j] - T[i]) || 1)), d = Math.abs(V[r] - v) / span; if (d > worst) { worst = d; at = r; } } }
      return [worst, at]; };
    // from the two ends, the point the smooth curve misses most added each time, until it is close enough
    const keep = new Set([0, n - 1]);
    let idx = [...keep].sort((a, b) => a - b), bz = curveOf(idx);
    for (let guard = 0; guard < n; guard++) { const [w, at] = worstOf(idx, bz); if (w <= tol || at < 0) break; keep.add(at); idx = [...keep].sort((a, b) => a - b); bz = curveOf(idx); }
    return { idx, bz: bz.map(h => h.map(v => Math.round(v * 10000) / 10000)) };
  }
  // ----- smoothing out: keep the fewest keys whose smooth curve stays within TOL (a share of the property's range) of
  // the run; the curve through what is left keeps its speed through each key, as a hand-drawn curve would
  function smooth(tol = .02) {
    const gs = chosen().filter(g => g.keys.length >= 3); if (!gs.length) throw new Error('Pick three or more keyframes of one property');
    let before = 0, after = 0;
    for (const g of gs) { const K = g.keys, T = K.map(k => k.t), V = K.map(k => +k.v), { idx, bz } = fit(T, V, tol, (Math.max(...V) - Math.min(...V)) || 1);
      before += K.length; after += idx.length;
      const kept = new Set(idx.map(i => K[i])), gone = new Set(K.filter(k => !kept.has(k)));
      g.L.keys[g.prop] = g.L.keys[g.prop].filter(k => !gone.has(k));
      idx.slice(0, -1).forEach((i, q) => { const k = K[i]; if (k.ease === 'step') return; k.ease = 'bezier'; k.bz = bz[q]; }); }
    commit(); refresh(); return { keys_before: before, keys_after: after };
  }
  // ----- baking: a layer's music links and formulas made into keyframes you can see and change -----
  // sampled every frame over the layer's time, then thinned to the keys whose curve keeps within a 250th of the range
  // it moves over; the link or formula is then taken off
  async function bake(L, { music = true, formulas = true } = {}) {
    if (!L) throw new Error('Pick a layer');
    const fromMusic = music ? (L.react || []).filter(r => r.source !== 'mic').map(r => r.prop) : [];
    const fromExpr = formulas && L.ex && typeof Expr !== 'undefined' ? String(L.ex).split('\n').map(s => /^\s*([A-Za-z]\w*)\s*=/.exec(s)?.[1]).filter(Boolean) : [];
    const props = [...new Set([...fromMusic, ...fromExpr])].filter(p => ANIM.includes(p)); if (!props.length) throw new Error(`${L.name} has no music links or formulas to bake`);
    if (fromMusic.length && typeof Reactive !== 'undefined') await Reactive.ready();
    const t0 = lin(L), t1 = Math.min(S.dur, lout(L)), n = Math.max(1, Math.round((t1 - t0) * FPS)), T = [], rows = props.map(() => []);
    for (let i = 0; i <= n; i++) { const t = t0 + (t1 - t0) * i / n, o = state(L, t); T.push(+t.toFixed(4)); props.forEach((p, j) => rows[j].push(+o[p] || 0)); }
    const made = {};
    props.forEach((p, j) => { const V = rows[j], span = Math.max(...V) - Math.min(...V), { idx, bz } = fit(T, V, .004, span || 1);
      L.keys[p] = idx.map((i, q) => ({ t: T[i], v: +V[i].toFixed(4), ...(q < idx.length - 1 ? { ease: 'bezier', bz: bz[q] } : { ease: 'linear' }) })); made[p] = idx.length; });
    if (music && L.react) { L.react = L.react.filter(r => r.source === 'mic' || !props.includes(r.prop)); if (!L.react.length) delete L.react; }
    if (formulas && L.ex) { const left = String(L.ex).split('\n').filter(s => { const m = /^\s*([A-Za-z]\w*)\s*=/.exec(s); return !(m && props.includes(m[1])); }).join('\n').trim(); if (left) L.ex = left; else delete L.ex; }
    commit(); refresh(); return { keys: made, frames: n + 1 };
  }
  // ----- wiggle -----
  const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 2147483647.5 - 1; };
  function wiggle(L, props, { from, to, perSecond = 4, amount = 20, seed = 1 } = {}) {
    if (!L) throw new Error('Pick a layer'); props = props.filter(p => ANIM.includes(p)); if (!props.length) throw new Error('That property cannot be keyed');
    from = Math.max(0, from ?? lin(L)); to = Math.min(S.dur, to ?? lout(L)); if (!(to > from)) throw new Error('Give a stretch of time to wiggle over');
    const step = 1 / Math.max(.1, Math.min(60, perSecond)), n = Math.max(1, Math.round((to - from) / step)); let made = 0;
    for (const p of props) { const base = []; for (let i = 0; i <= n; i++) { const t = from + (to - from) * i / n; base.push([t, +state(L, t)[p] || 0]); }
      const ks = (L.keys[p] ||= []).filter(k => k.t < from - 1e-6 || k.t > to + 1e-6);
      base.forEach(([t, v], i) => { const edge = i === 0 || i === n, w = edge ? 0 : hash(i + 7919 * props.indexOf(p), seed) * amount; ks.push({ t: +t.toFixed(4), v: +(v + w).toFixed(3), ease: 'sineInOut' }); made++; });
      L.keys[p] = ks.sort((a, b) => a.t - b.t); }
    commit(); refresh(); return { keys: made, from, to };
  }
  // ----- even speed along a move -----
  function evenSpeed(L) {
    if (!L) throw new Error('Pick a layer'); const X = L.keys.x || [], Y = L.keys.y || [];
    const times = [...new Set([...X, ...Y].map(k => +k.t.toFixed(6)))].sort((a, b) => a - b); if (times.length < 3) throw new Error(`${L.name} needs three or more position keys`);
    const at = times.map(t => { const o = state(L, t); return [o.x, o.y]; });
    // the path's length up to each key, along the move as it plays (sampled finely between keys)
    const cum = [0]; for (let i = 1; i < times.length; i++) { let d = 0, prev = at[i - 1]; for (let s = 1; s <= 24; s++) { const t = times[i - 1] + (times[i] - times[i - 1]) * s / 24, o = state(L, t); d += Math.hypot(o.x - prev[0], o.y - prev[1]); prev = [o.x, o.y]; } cum.push(cum[i - 1] + d); }
    const T0 = times[0], T1 = times[times.length - 1], Ltot = cum[cum.length - 1]; if (!(Ltot > 0)) throw new Error(`${L.name} does not move`);
    const map = new Map(times.map((t, i) => [t, i === 0 || i === times.length - 1 ? t : +(T0 + (T1 - T0) * cum[i] / Ltot).toFixed(4)]));
    for (const p of ['x', 'y']) for (const k of L.keys[p] || []) { const nt = map.get(+k.t.toFixed(6)); if (nt != null) { k.t = nt; if (k.t > T0 - 1e-9 && k.t < T1 - 1e-9) { k.ease = 'linear'; delete k.bz; } } }
    for (const p of ['x', 'y']) L.keys[p]?.sort((a, b) => a.t - b.t);
    commit(); refresh(); return { keys: times.length, path_px: Math.round(Ltot) };
  }
  // ----- sequence layers -----
  function sequence(Ls, overlap = 0, fade = false) {
    Ls = S.layers.filter(l => Ls.includes(l)).reverse(); if (Ls.length < 2) throw new Error('Pick two or more layers');
    let end = lout(Ls[0]); const out = [];
    Ls.forEach((L, i) => { if (i === 0) { out.push([L.name, lin(L)]); return; } const d = end - overlap - lin(L);
      if (d) { const i0 = lin(L), o0 = lout(L); L.in = Math.max(0, i0 + d); L.out = o0 + d; for (const ks of Object.values(L.keys)) ks.forEach(k => k.t = Math.max(0, +(k.t + d).toFixed(6))); }
      // a crossfade: the later one fades in over the overlap
      if (fade && overlap > 0) { const t0 = lin(L), op = L.keys.opacity || []; const v1 = op.length ? +state(L, t0 + overlap).opacity : (L.p.opacity ?? 1);
        L.keys.opacity = [...op.filter(k => k.t > t0 + overlap + 1e-6), { t: +t0.toFixed(4), v: 0, ease: 'linear' }, { t: +(t0 + overlap).toFixed(4), v: v1, ease: 'linear' }].sort((a, b) => a.t - b.t); }
      end = lout(L); out.push([L.name, +lin(L).toFixed(3)]); });
    if (end > S.dur) S.dur = Math.ceil(end * 100) / 100;
    commit(); refresh(); return { order: out, ends: +end.toFixed(3) };
  }

  // ----- where they are reached -----
  const run = (f, said) => { try { const r = f(); status(said(r)); } catch (e) { status(e.message); } };
  // a property, then how many times a second and how far either way, as words: "position 4 20", "rotation 2 15"
  const askWiggle = go => UI.prompt('Wiggle: the property, times a second, and how far either way', 'position 4 20').then(v => { if (v == null) return; const [what, per, amt] = String(v).trim().split(/[\s,]+/); go({ what: what || 'position', per: +per || 4, amount: +amt || 20 }); });
  const CMDS = [
    ['Easy ease', () => run(() => easy('both'), r => `Easy ease on ${r.pieces} piece${r.pieces === 1 ? '' : 's'} of the move`)],
    ['Easy ease in (slow as it arrives)', () => run(() => easy('in'), r => `Eased into ${r.keys} key${r.keys === 1 ? '' : 's'}`)],
    ['Easy ease out (start slowly)', () => run(() => easy('out'), r => `Eased out of ${r.keys} key${r.keys === 1 ? '' : 's'}`)],
    ['Reverse keyframes in time', () => run(reverse, r => `Reversed the keys of ${r.properties} propert${r.properties === 1 ? 'y' : 'ies'}`)],
    ['Smooth out keyframes', () => run(() => smooth(), r => `${r.keys_before} keys smoothed out to ${r.keys_after}`)],
    ['Even speed along the move', () => run(() => evenSpeed(cur()), r => `${r.keys} position keys spread out for one speed along ${r.path_px} px`)],
    ['Wiggle…', () => { const L = cur(); if (!L) return status('Pick a layer'); askWiggle(
      v => run(() => wiggle(L, String(v.what).trim() === 'position' ? ['x', 'y'] : [String(v.what).trim()], { perSecond: +v.per || 4, amount: +v.amount || 20, seed: Date.now() % 1000 }), r => `${r.keys} wiggle keys from ${fmtTime(r.from)} to ${fmtTime(r.to)}`)); }],
    ['Sequence layers (one after another)', () => run(() => sequence(selLayers()), r => `${r.order.length} layers one after another, ending at ${fmtTime(r.ends)}`)],
    ['Bake music links and formulas into keyframes', () => bake(cur()).then(r => status(`Baked into keyframes: ${Object.entries(r.keys).map(([p, n]) => `${p} ${n} keys`).join(', ')}`)).catch(e => status(e.message))],
  ];
  for (const [label, act] of CMDS) COMMANDS.push({ group: 'Keyframes', label, keys: [], run: act });
  (window.LAYER_MENU ||= []).push(L => L && Object.values(L.keys).some(ks => ks.length) ? [{ label: 'Keyframe helpers', sub: CMDS.map(([label, act]) => ({ label, act })) }] : []);

  // ----- for agents -----
  LIVE.ops.keyframe_helpers = a => {
    a ||= {}; const L = a.layer != null ? S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer) : cur(); if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
    const pickKeys = () => { if (!L) throw new Error('Give layer'); const props = a.property ? [].concat(a.property) : Object.keys(L.keys); const from = a.from ?? -Infinity, to = a.to ?? Infinity;
      selKeys = []; selKey = null; for (const p of props) for (const k of L.keys[p] || []) if (k.t >= from - 1e-6 && k.t <= to + 1e-6) selKeys.push({ id: L.id, t: k.t, prop: p }); if (!selKeys.length) throw new Error('No keyframes there'); };
    const tidy = r => { selKeys = []; selKey = null; return { ok: true, ...r }; };
    switch (a.do) {
      case 'easy_ease': case 'ease_in': case 'ease_out': pickKeys(); return tidy(easy(a.do === 'ease_in' ? 'in' : a.do === 'ease_out' ? 'out' : 'both'));
      case 'reverse': pickKeys(); return tidy(reverse());
      case 'smooth': pickKeys(); return tidy(smooth(a.tolerance != null ? Math.max(.001, Math.min(.5, +a.tolerance / 100)) : .02));
      case 'wiggle': { const p = a.property === 'position' || !a.property ? ['x', 'y'] : [].concat(a.property); return { ok: true, ...wiggle(L, p, { from: a.from, to: a.to, perSecond: a.per_second ?? 4, amount: a.amount ?? 20, seed: a.seed ?? 1 }) }; }
      case 'even_speed': return { ok: true, ...evenSpeed(L) };
      case 'bake': return bake(L, { music: a.music !== false, formulas: a.formulas !== false }).then(r => ({ ok: true, ...r }));
      case 'sequence': { const Ls = [].concat(a.layers || []).map(v => S.layers.find(l => String(l.id) === String(v) || l.name === v)); if (Ls.some(x => !x)) throw new Error('One of the layers is not there');
        return { ok: true, ...sequence(Ls, Math.max(0, +a.overlap || 0), !!a.crossfade) }; }
    }
    throw new Error('do is easy_ease, ease_in, ease_out, reverse, smooth, wiggle, even_speed, bake or sequence');
  };
  return { easy, reverse, smooth, wiggle, evenSpeed, sequence, bake, fit, chosen };
})();
