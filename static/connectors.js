// Connectors: a line that joins two layers and stays joined as they move, as a whiteboard's or a diagram app's
// connectors do, for flowcharts, mind maps, org charts and explainers. Pick two layers, right-click, Connect with a
// line: Straight, Elbow (across, down, across, with rounded bends) or Curved, and it runs from the edge of one to the
// edge of the other with an arrow at its end. Move, key or animate either layer and the line follows every frame. It
// is a drawn line like any other: its colour, width, dashes and ends (an arrow at both ends, a circle, none) are in
// its panel, and Route and Gap in its Connector section change how it runs and how far it keeps from the boxes. If
// either layer is deleted the line goes quiet. Tidy the diagram (right-click any joined layer) lays the whole of it
// out in rows or columns with the lines crossing as little as they can, and with a joined layer picked Tab adds one
// after it and Enter one beside it, for a mind map typed as fast as it is thought. Agents use connect, tidy_diagram
// and grow_diagram.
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
  function route(A, B, how, gap, axis = 'auto') {
    const sep = (a, b, ax) => Math.abs(a[ax] - b[ax]) - (ax === 'x' ? a.ex + b.ex : a.ey + b.ey);
    if (how === 'elbow' || how === 'curve') {
      // across if they are further apart across than down, else down
      const across = axis === 'across' ? true : axis === 'down' ? false : sep(A, B, 'x') >= sep(A, B, 'y'), sx = Math.sign(B.x - A.x) || 1, sy = Math.sign(B.y - A.y) || 1;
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
    const r = route(canvasBox(A, t), canvasBox(B, t), o.cRoute || 'straight', Math.max(0, +(o.cGap ?? 8)), L.conn.axis || 'auto');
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
  // ----- tidying a diagram -----
  // Tidy the diagram lays out the layers joined by connectors in rows (top to bottom) or columns (left to right): each
  // in the row after the furthest of those leading to it, each row ordered so lines cross as little as they can, each
  // under the middle of those leading to it where there is room, and the whole kept where it was. Lines that turned
  // back (a loop) still join, though their row is the one their other links put them in.
  function graphOf(L) {
    const edges = S.layers.filter(C => C.conn && byId(C.conn.from) && byId(C.conn.to) && C.conn.from !== C.conn.to).map(C => [C.conn.from, C.conn.to, C]);
    const seen = new Set([L.conn ? L.conn.from : L.id]), q = [...seen];
    while (q.length) { const v = q.shift(); for (const [a, b] of edges) { if (a === v && !seen.has(b)) { seen.add(b); q.push(b); } if (b === v && !seen.has(a)) { seen.add(a); q.push(a); } } }
    return { nodes: [...seen].map(byId).filter(Boolean), edges: edges.filter(([a, b]) => seen.has(a) && seen.has(b)) };
  }
  function tidy(L, o = {}) {
    const { nodes, edges } = graphOf(L); if (nodes.length < 2 || !edges.length) throw new Error('Nothing joined to it: connect layers with lines first');
    if (nodes.some(N => N.parent != null)) throw new Error('A layer in the diagram is inside a group or frame: take it out first');
    const down = o.direction !== 'right', gap = Math.max(10, +(o.gap ?? 70)), side = Math.max(6, +(o.spacing ?? 40)), t = time;
    // rows: a walk that never follows a line back into a layer it is still inside (so loops can't go round forever)
    const out = new Map(nodes.map(N => [N.id, []])), inn = new Map(nodes.map(N => [N.id, []]));
    const state2 = new Map(), keep = [];
    const order0 = [...nodes].sort((a, b) => (down ? canvasBox(a, t).y - canvasBox(b, t).y : canvasBox(a, t).x - canvasBox(b, t).x) || S.layers.indexOf(a) - S.layers.indexOf(b));
    const visit = v => { state2.set(v, 1); for (const [a, b] of edges) if (a === v) { if (state2.get(b) === 1) continue; keep.push([a, b]); if (!state2.has(b)) visit(b); } state2.set(v, 2); };
    const roots = order0.filter(N => !edges.some(([, b]) => b === N.id)); for (const r of (roots.length ? roots : [order0[0]])) if (!state2.has(r.id)) visit(r.id);
    for (const N of order0) if (!state2.has(N.id)) visit(N.id);
    for (const [a, b] of keep) { out.get(a).push(b); inn.get(b).push(a); }
    const rank = new Map(); const rk = v => { if (rank.has(v)) return rank.get(v); rank.set(v, 0); const r = inn.get(v).length ? Math.max(...inn.get(v).map(u => rk(u) + 1)) : 0; rank.set(v, r); return r; };
    nodes.forEach(N => rk(N.id));
    const rows = []; for (const N of order0) (rows[rank.get(N.id)] ||= []).push(N.id);
    // fewer crossings: each row ordered by the middle of its neighbours in the row before, then after, a few times
    const pos = () => { const m = new Map(); rows.forEach(r => r.forEach((v, i) => m.set(v, i))); return m; };
    for (let it = 0; it < 6; it++) {
      const P = pos(), fwd = it % 2 === 0;
      for (let k = fwd ? 1 : rows.length - 2; fwd ? k < rows.length : k >= 0; k += fwd ? 1 : -1) {
        const nb = v => (fwd ? inn.get(v) : out.get(v)).filter(u => P.has(u)), bc = v => { const n = nb(v); return n.length ? n.reduce((s, u) => s + P.get(u), 0) / n.length : P.get(v); };
        rows[k].sort((a, b) => bc(a) - bc(b)); rows[k].forEach((v, i) => P.set(v, i)); }
    }
    // sizes: across the row and along the way the diagram runs
    const size = new Map(nodes.map(N => { const b = canvasBox(N, t); return [N.id, down ? [b.ex * 2, b.ey * 2] : [b.ey * 2, b.ex * 2]]; }));
    const before = nodes.map(N => canvasBox(N, t)), cx0 = before.reduce((s, b) => s + b.x, 0) / nodes.length, cy0 = before.reduce((s, b) => s + b.y, 0) / nodes.length;
    // along: each row after the deepest of the one before, GAP apart
    const along = []; let at = 0; rows.forEach((r, k) => { const depth = Math.max(...r.map(v => size.get(v)[1])); along[k] = at + depth / 2; at += depth + gap; });
    // across: each row as near as it can be to where its layers want to be (under the middle of what leads to them,
    // or over the middle of what they lead to) without touching, in its order: the least squared move that keeps them
    // apart, found by pooling neighbours that would overlap (as isotonic regression does)
    const across = new Map();
    function place(r, want) {
      const c = [0]; for (let i = 1; i < r.length; i++) c[i] = c[i - 1] + (size.get(r[i - 1])[0] + size.get(r[i])[0]) / 2 + side;
      const blocks = []; r.forEach((v, i) => { blocks.push({ sum: want[i] - c[i], n: 1, from: i }); while (blocks.length > 1 && blocks.at(-2).sum / blocks.at(-2).n > blocks.at(-1).sum / blocks.at(-1).n) { const b = blocks.pop(); blocks.at(-1).sum += b.sum; blocks.at(-1).n += b.n; } });
      for (const b of blocks) for (let i = b.from; i < b.from + b.n; i++) across.set(r[i], b.sum / b.n + c[i]);
    }
    // the first row side by side round 0, then down the rows to what leads to each, then up them so each sits over the
    // middle of what it leads to
    { const r = rows[0]; let x = 0; place(r, r.map(v => { const w = size.get(v)[0], at = x + w / 2; x += w + side; return at; }).map((v, i, a) => v - (a.at(-1) + size.get(r.at(-1))[0] / 2) / 2)); }
    const mean = (vs, f) => { const u = vs.filter(x => across.has(x)); return u.length ? u.reduce((s, x) => s + across.get(x), 0) / u.length : f; };
    const sweep = (k, from) => { const r = rows[k]; place(r, r.map((v, i) => mean(from(v), across.has(v) ? across.get(v) : (i ? across.get(r[i - 1]) ?? 0 : 0)))); };
    for (let k = 1; k < rows.length; k++) sweep(k, v => inn.get(v));
    for (let k = rows.length - 2; k >= 0; k--) sweep(k, v => out.get(v).length ? out.get(v) : [v]);
    // the whole kept where it was
    const ax = nodes.map(N => across.get(N.id)), al = nodes.map(N => along[rank.get(N.id)]);
    const mx = ax.reduce((s, v) => s + v, 0) / nodes.length, ml = al.reduce((s, v) => s + v, 0) / nodes.length;
    nodes.forEach((N, i) => { const b = before[i], nx = (down ? ax[i] - mx : al[i] - ml) + cx0, ny = (down ? al[i] - ml : ax[i] - mx) + cy0;
      const dx = nx - b.x, dy = ny - b.y;
      if (o.animate) { const t0 = time; for (const [k, d] of [['x', dx], ['y', dy]]) { const v0 = state(N, t0)[k]; setKey(N, k, t0, v0); setKey(N, k, t0 + .6, v0 + d); N.keys[k].forEach(q => { if (Math.abs(q.t - t0 - .6) < 1e-6) q.ease = 'easeOut'; }); } }
      else { for (const k of ['x', 'y']) delete N.keys[k]; N.p.x += dx; N.p.y += dy; } });
    // the bends follow the way the diagram runs: out of the bottom and into the top, or out of the side and into the side
    for (const [, , C] of edges) { if (o.route) C.p.cRoute = o.route; C.conn.axis = down ? 'down' : 'across'; }
    commit(); refresh();
    return { layers: nodes.length, rows: rows.length, lines: edges.length, direction: down ? 'down' : 'right' };
  }
  (window.LAYER_MENU ||= []).push(L => {
    if (!L || !(L.conn || S.layers.some(C => C.conn && (C.conn.from === L.id || C.conn.to === L.id)))) return [];
    return [{ label: 'Tidy the diagram', sub: [['down', 'Top to bottom'], ['right', 'Left to right']].map(([d, l]) => ({ label: l, act: () => {
      try { const r = tidy(L, { direction: d, route: 'elbow' }); status(`Tidied ${r.layers} layers into ${r.rows} ${d === 'down' ? 'rows' : 'columns'}`); } catch (e) { status(e.message); } } })) }];
  });
  LIVE.ops.tidy_diagram = async a => {
    const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    if (a.direction != null && !['down', 'right'].includes(a.direction)) throw new Error('direction is down or right');
    if (a.route != null && !ROUTES.some(r => r[0] === a.route)) throw new Error(`route is ${ROUTES.map(r => r[0]).join(', ')}`);
    const r = tidy(L, { direction: a.direction, gap: a.gap, spacing: a.spacing, route: a.route, animate: !!a.animate });
    return { ok: true, ...r, message: `tidied ${r.layers} layers into ${r.rows} ${r.direction === 'down' ? 'rows' : 'columns'}` };
  };
  // ----- growing a mind map from the keyboard -----
  // With a joined layer picked, Tab adds one more after it (a copy of its look, joined by a line) and Enter one more
  // beside it (after the one before it), the chart tidied round them and the new one picked, and a word in it ready to
  // type over; so a mind map or a plan grows as fast as it can be typed. With a layer that is joined to nothing,
  // Connect a new one (its right-click menu) starts it.
  const joined = L => !!L && S.layers.some(C => C.conn && (C.conn.from === L.id || C.conn.to === L.id));
  function grow(L, sibling = false) {
    if (!L || L.conn || L.type === 'audio' || L.parent != null) throw new Error('Pick a layer of the chart');
    const lead = sibling ? S.layers.find(C => C.conn && C.conn.to === L.id && byId(C.conn.from)) : null, P = lead ? byId(lead.conn.from) : L;
    const axis = S.layers.find(C => C.conn && (C.conn.from === P.id || C.conn.to === P.id))?.conn.axis || 'across';
    const N = JSON.parse(JSON.stringify(L)); N.id = uid++; delete N.parent; for (const k of ['x', 'y']) delete N.keys[k];
    const n = S.layers.filter(x => x.type === L.type && /^Idea \d+$/.test(x.name)).length + 1; N.name = `Idea ${n}`;
    if (N.type === 'text') N.p.text = 'New idea';
    const b = canvasBox(P, time); N.p.x = b.x + (axis === 'down' ? 0 : b.ex * 2 + 120); N.p.y = b.y + (axis === 'down' ? b.ey * 2 + 90 : 0);
    S.layers.splice(S.layers.indexOf(L) + 1, 0, N);
    const look = S.layers.find(C => C.conn && C.conn.from === P.id) || S.layers.find(C => C.conn && C.conn.to === P.id);
    const C = makeLayer('path', { ...NEW_LAYER.path, pathd: 'M0 0 L1 1', vb: '0 0 1 1', w: 1, h: 1, ...(look ? Object.fromEntries(['stroke', 'strokeWidth', 'endEnd', 'endStart', 'dashKind', 'cRoute', 'cGap'].map(k => [k, look.p[k]])) : { stroke: '#141413', strokeWidth: 3, endEnd: 'arrow', cRoute: 'curve', cGap: 8 }),
      pfill: false, fill: '', cap: 'round', join: 'round' }, `${P.name} to ${N.name}`);
    C.conn = { from: P.id, to: N.id, axis }; S.layers.splice(S.layers.indexOf(C), 1); S.layers.splice(Math.min(S.layers.indexOf(P), S.layers.indexOf(N)), 0, C);
    try { tidy(N, { direction: axis === 'down' ? 'down' : 'right' }); } catch (e) { commit(); refresh(); }
    setSelection([N.id]); refresh(); return N;
  }
  addEventListener('keydown', e => {
    if (e.key !== 'Tab' && e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.target.matches?.('input,textarea,select,[contenteditable]') || document.querySelector('.modal-wrap, .palette, .ctx')) return;
    const L = cur(); if (!joined(L) || L.conn || selLayers().length !== 1) return;
    e.preventDefault(); e.stopPropagation();
    try { const N = grow(L, e.key === 'Enter' || e.shiftKey); status(`${N.name}: Tab for one after it, Enter for one beside it`); if (N.type === 'text' && typeof editText === 'function') editText(N); } catch (err) { status(err.message); }
  }, true);
  (window.LAYER_MENU ||= []).push(L => !L || L.conn || L.type === 'audio' || L.parent != null || selLayers().length !== 1 ? [] : [{ label: joined(L) ? 'Add one after it (Tab)' : 'Connect a new one', act: () => { try { grow(L); } catch (e) { status(e.message); } } }]);
  LIVE.ops.grow_diagram = async a => {
    const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    const N = grow(L, !!a.beside); if (a.text != null && N.type === 'text') { N.p.text = String(a.text); commit(); refresh(); }
    return { ok: true, layer: N.id, name: N.name, message: `${N.name} added ${a.beside ? 'beside' : 'after'} ${L.name}` };
  };
  return { ROUTES, route, connect, shape, tidy, grow };
})();
