// Connectors: a line that joins two layers and stays joined as they move, as a whiteboard's or a diagram app's
// connectors do, for flowcharts, mind maps, org charts and explainers. Pick two layers, right-click, Connect with a
// line: Straight, Elbow (across, down, across, with rounded bends) or Curved, and it runs from the edge of one to the
// edge of the other with an arrow at its end. Move, key or animate either layer and the line follows every frame. It
// is a drawn line like any other: its colour, width, dashes and ends (an arrow at both ends, a circle, none) are in
// its panel, and Route and Gap in its Connector section change how it runs and how far it keeps from the boxes. If
// either layer is deleted the line goes quiet. Agents use connect.
const Connectors = (() => {
  const ROUTES = [['straight', 'Straight'], ['elbow', 'Elbow'], ['curve', 'Curved']];
  Object.assign(DEFAULTS, { cRoute: 'straight', cGap: 8 });
  Object.assign(LABEL, { cRoute: 'Route', cGap: 'Gap' });
  FRAME_CHOICES.cRoute = ROUTES;
  if (PROPS.path && !PROPS.path.includes('cRoute')) PROPS.path.push('cRoute', 'cGap');
  GROUPS.splice(1, 0, ['Connector', ['cRoute', 'cGap']]);
  (window.GROUP_SHOW ||= {}).Connector = L => !!L?.conn;
  const byId = id => S.layers.find(l => l.id === id);
  const r3 = v => Math.round(v * 100) / 100;

  // where a line from the box's middle towards (tx, ty) leaves the box, GAP further on
  function edge(b, tx, ty, gap) {
    const dx = tx - b.x, dy = ty - b.y; if (!dx && !dy) return [b.x, b.y];
    const s = Math.min(dx ? b.ex / Math.abs(dx) : Infinity, dy ? b.ey / Math.abs(dy) : Infinity), l = Math.hypot(dx, dy);
    return [b.x + dx * s + dx / l * gap, b.y + dy * s + dy / l * gap];
  }
  // the line's path in canvas pixels for two boxes ({x, y, ex, ey}: middle and half sizes)
  function route(A, B, how, gap) {
    const sep = (a, b, ax) => Math.abs(a[ax] - b[ax]) - (ax === 'x' ? a.ex + b.ex : a.ey + b.ey);
    if (how === 'elbow' || how === 'curve') {
      // across if they are further apart across than down, else down
      const across = sep(A, B, 'x') >= sep(A, B, 'y'), sx = Math.sign(B.x - A.x) || 1, sy = Math.sign(B.y - A.y) || 1;
      const p0 = across ? [A.x + sx * (A.ex + gap), A.y] : [A.x, A.y + sy * (A.ey + gap)], p3 = across ? [B.x - sx * (B.ex + gap), B.y] : [B.x, B.y - sy * (B.ey + gap)];
      if (how === 'curve') { const k = across ? Math.abs(p3[0] - p0[0]) / 2 : Math.abs(p3[1] - p0[1]) / 2, c1 = across ? [p0[0] + sx * k, p0[1]] : [p0[0], p0[1] + sy * k], c2 = across ? [p3[0] - sx * k, p3[1]] : [p3[0], p3[1] - sy * k];
        return { d: `M${r3(p0[0])} ${r3(p0[1])} C${r3(c1[0])} ${r3(c1[1])} ${r3(c2[0])} ${r3(c2[1])} ${r3(p3[0])} ${r3(p3[1])}`, pts: [p0, c1, c2, p3] }; }
      // the bends, rounded by up to 14 px where there is room
      const m = across ? (p0[0] + p3[0]) / 2 : (p0[1] + p3[1]) / 2, P = across ? [p0, [m, p0[1]], [m, p3[1]], p3] : [p0, [p0[0], m], [p3[0], m], p3];
      let d = `M${r3(P[0][0])} ${r3(P[0][1])}`;
      for (let i = 1; i < P.length - 1; i++) { const a = P[i - 1], c = P[i], b = P[i + 1], la = Math.hypot(c[0] - a[0], c[1] - a[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]), r = Math.min(14, la / 2, lb / 2);
        if (r < .5) { d += ` L${r3(c[0])} ${r3(c[1])}`; continue; }
        const s0 = [c[0] - (c[0] - a[0]) / la * r, c[1] - (c[1] - a[1]) / la * r], s1 = [c[0] + (b[0] - c[0]) / lb * r, c[1] + (b[1] - c[1]) / lb * r];
        d += ` L${r3(s0[0])} ${r3(s0[1])} Q${r3(c[0])} ${r3(c[1])} ${r3(s1[0])} ${r3(s1[1])}`; }
      d += ` L${r3(P[3][0])} ${r3(P[3][1])}`; return { d, pts: P };
    }
    const p0 = edge(A, B.x, B.y, gap), p1 = edge(B, A.x, A.y, gap);
    return { d: `M${r3(p0[0])} ${r3(p0[1])} L${r3(p1[0])} ${r3(p1[1])}`, pts: [p0, p1] };
  }
  // what a connector draws at T: its path and box from where its two layers are then
  function shape(L, o, t) {
    const A = byId(L.conn.from), B = byId(L.conn.to); if (!A || !B) return { opacity: 0 };
    const r = route(canvasBox(A, t), canvasBox(B, t), o.cRoute || 'straight', Math.max(0, +(o.cGap ?? 8)));
    const xs = r.pts.map(p => p[0]), ys = r.pts.map(p => p[1]), pad = 2, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) - x0 + pad, h = Math.max(...ys) - y0 + pad;
    return { x: x0 + w / 2, y: y0 + h / 2, w, h, vb: `${r3(x0)} ${r3(y0)} ${r3(w)} ${r3(h)}`, pathd: r.d, rotation: 0, scale: 1, sx: 1, sy: 1, pfill: false };
  }
  const state0 = state;
  state = function (L, t) { const o = state0(L, t); if (!L?.conn || L.type !== 'path') return o; try { return Object.assign(o, shape(L, o, t)); } catch (e) { return o; } };

  function connect(A, B, o = {}) {
    if (!A || !B || A === B) throw new Error('Pick two layers to connect');
    if (A.type === 'audio' || B.type === 'audio') throw new Error('A sound has no place on the canvas to connect');
    const how = o.route || 'straight'; if (!ROUTES.some(r => r[0] === how)) throw new Error(`route is ${ROUTES.map(r => r[0]).join(', ')}`);
    const L = makeLayer('path', { ...NEW_LAYER.path, pathd: 'M0 0 L1 1', vb: '0 0 1 1', w: 1, h: 1, stroke: o.colour || '#141413', strokeWidth: o.width ?? 3, pfill: false, fill: '', cap: 'round', join: 'round',
      cRoute: how, cGap: o.gap ?? 8, endEnd: o.arrow === false ? '' : (o.end || 'arrow'), endStart: o.start || '' }, `${A.name} to ${B.name}`);
    L.conn = { from: A.id, to: B.id }; L.in = Math.min(A.in ?? 0, B.in ?? 0); L.out = Math.max(A.out ?? S.dur, B.out ?? S.dur);
    // under both, so the boxes sit over its ends
    S.layers.splice(S.layers.indexOf(L), 1); S.layers.splice(Math.min(S.layers.indexOf(A), S.layers.indexOf(B)), 0, L);
    commit(); refresh(); return L;
  }
  // links between layers point at the copies when both ends were copied
  (window.ON_COPIES ||= []).push(made => { for (const [, c] of made) if (c.conn) { const f = made.get(c.conn.from), t = made.get(c.conn.to); if (f) c.conn.from = f.id; if (t) c.conn.to = t.id; } });
  (window.LAYER_MENU ||= []).push(L => {
    const ls = selLayers(); if (ls.length !== 2 || !ls.some(x => x.id === L?.id) || ls.some(x => x.type === 'audio')) return [];
    return [{ label: 'Connect with a line', sub: ROUTES.map(([v, l]) => ({ label: l, act: () => { try { const C = connect(ls[0], ls[1], { route: v }); setSelection([C.id]); refresh(); status(`${C.name}: follows both as they move`); } catch (e) { status(e.message); } } })) }];
  });
  LIVE.ops.connect = async a => {
    const find = q => S.layers.find(l => String(l.id) === String(q) || l.name === q);
    const A = find(a?.from), B = find(a?.to); if (!A) throw new Error(`No layer ${JSON.stringify(a?.from)}`); if (!B) throw new Error(`No layer ${JSON.stringify(a?.to)}`);
    const ENDS = ['none', '', 'arrow', 'triangle', 'circle', 'square', 'diamond', 'bar'];
    for (const k of ['end', 'start']) if (a[k] != null && !ENDS.includes(a[k])) throw new Error(`${k} is arrow, triangle, circle, square, diamond, bar or none`);
    const L = connect(A, B, { route: a.route, colour: a.colour, width: a.width, gap: a.gap, end: a.end === 'none' ? '' : a.end, start: a.start === 'none' ? '' : a.start });
    const o = state(L, time); return { ok: true, layer: L.id, message: `${L.name}: a ${a.route || 'straight'} line that follows both`, path: o.pathd };
  };
  return { ROUTES, route, connect, shape };
})();
