// ---------- Shape builder: join and take out the areas overlapping shapes make ----------
// Pick two or more shapes (rectangles, ellipses, polygons, stars, blobs or filled drawn shapes) and Shape builder (the
// palette, Alt+Shift+M, or a shape's right-click menu). Every area their outlines cut the canvas into shows when the
// pointer is over it. Drag across areas to join them into one shape; click one area to make it a shape of its own;
// hold Alt (Option) and click or drag to take areas out; click a marked area again to unmark it. Done (or Enter)
// makes the shapes: each joined set is one drawn shape in the look of the area it was started on, and what is left
// of each shape stays one shape in that shape's look, cut where areas were joined or taken out. Cancel (or Esc)
// leaves everything as it was. One undo step puts the shapes back. Agents use shape_builder, which can also list the
// areas with a point inside each.
const ShapeBuilder = (() => {
  const P = () => Pathfinder;
  let A = null;   // the open session
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const usable = L => P().OK.has(L?.type) && (L.type !== 'path' || L.p.pfill);

  // ----- the areas: for each set of shapes that overlap, the outlines of where exactly those shapes are -----
  function areasOf(layers, t) {
    const order = layers.filter(usable).sort((a, b) => S.layers.indexOf(a) - S.layers.indexOf(b));
    if (order.length < 2) throw new Error('Pick two or more shapes: rectangles, ellipses, polygons, stars, blobs or filled drawn shapes');
    const shapes = order.map(L => ({ L, loops: P().outline(L, t), evenodd: L.type === 'path' && L.p.prule === 'evenodd' }));
    const arr = P().arrange(shapes), pats = new Map();
    for (const c of arr.cut) for (const q of [c.R, c.L]) if (q.some(Boolean)) pats.set(q.map(Number).join(''), q);
    const tol = Math.max(.05, arr.size * 1e-4), polyOf = l => l.flatMap(s => P().flat(s, tol).slice(1).map(p => [p[1], p[2]]));
    const area = poly => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
    const out = [];
    for (const pat of pats.values()) {
      const loops = P().loopsFor(arr, ins => same(ins, pat)); if (!loops.length) continue;
      const ls = loops.map(l => ({ l, poly: polyOf(l) })).map(x => ({ ...x, a: area(x.poly) }));
      // each outline round the outside, with the holes inside it, is one area
      const outer = ls.filter(x => x.a > 0).sort((a, b) => a.a - b.a), holes = ls.filter(x => x.a <= 0), parts = outer.map(x => ({ loops: [x.l], polys: [x.poly], a: x.a }));
      for (const h of holes) { const [x, y] = h.poly[0], s = h.poly[1] || h.poly[0], mx = (x + s[0]) / 2, my = (y + s[1]) / 2, d = Math.hypot(s[0] - x, s[1] - y) || 1;
        const px = mx + (s[1] - y) / d * arr.eps * 2, py = my - (s[0] - x) / d * arr.eps * 2;   // just into the hole
        const k = outer.findIndex(o => P().winding([o.poly], px, py) !== 0); if (k >= 0) { parts[k].loops.push(h.l); parts[k].polys.push(h.poly); parts[k].a += h.a; } }
      const top = pat.lastIndexOf(true);
      for (const q of parts) out.push({ pat, look: top, ...q, box: boxOf(q.polys[0]) });
    }
    return { order, shapes, areas: out };
  }
  const boxOf = poly => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; };
  const hit = (areas, x, y) => { let best = -1, ba = Infinity;
    areas.forEach((r, i) => { const b = r.box; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return; if (P().winding(r.polys, x, y) !== 0 && r.a < ba) { ba = r.a; best = i; } }); return best; };
  // a point well inside an area (the middle of its widest stretch across), for agents
  function inner(r) {
    const [x0, y0, x1, y1] = r.box; let best = null, bw = -1;
    for (let k = 1; k < 24; k++) { const y = y0 + (y1 - y0) * k / 24, xs = [];
      for (const poly of r.polys) for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) { const m = (xs[i] + xs[i + 1]) / 2; if (xs[i + 1] - xs[i] > bw && P().winding(r.polys, m, y) !== 0) { bw = xs[i + 1] - xs[i]; best = [m, y]; } } }
    return best || [(x0 + x1) / 2, (y0 + y1) / 2];
  }

  // ----- making the shapes: marks per area, 0 left as it is, -1 taken out, n > 0 joined set n -----
  function build(S0, mark, looks = {}) {
    const { order, areas } = S0, top = order[order.length - 1], parent = order.every(L => L.parent === top.parent) ? groupOf(top) : null;
    if (!mark.some(m => m !== 0)) return { made: [], note: 'Nothing was marked, so nothing changed' };
    const sets = new Map();   // key: what the shape is, its areas and its look
    areas.forEach((r, i) => { const m = mark[i]; if (m < 0) return; const key = m > 0 ? 'j' + m : 's' + r.look;
      if (!sets.has(key)) sets.set(key, { areas: [], look: m > 0 ? (looks[m] ?? r.look) : r.look, joined: m > 0 }); sets.get(key).areas.push(r); });
    commit(); const h0 = hi, made = []; let n = 0;
    const list = [...sets.values()].sort((a, b) => a.look - b.look || a.joined - b.joined);
    for (const s of list) {
      const loops = s.areas.length === 1 ? s.areas[0].loops : P().combine(s.areas.map(r => ({ loops: r.loops })), 'union'); if (!loops.length) continue;
      const look = order[s.look], N = P().shapeLayer(loops, look, parent, s.joined ? `Joined ${++n}` : look.name);
      S.layers.splice(S.layers.indexOf(N), 1); made.push(N);
    }
    // in the top shape's place in the stack, the shapes they came from taken out
    S.layers.splice(S.layers.indexOf(top) + 1, 0, ...made);
    S.layers = S.layers.filter(L => !order.includes(L));
    tidyGroups(); setSelection(made.map(L => L.id)); refresh(true); commit();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    const gone = mark.filter(m => m < 0).length;
    status(`Shape builder: ${made.length} shape${made.length === 1 ? '' : 's'}${gone ? `, ${gone} area${gone === 1 ? '' : 's'} taken out` : ''}`);
    return { made: made.map(L => ({ layer: L.id, name: L.name })), taken_out: gone };
  }

  // ----- on the canvas -----
  function start() {
    if (A) return; let s0; try { s0 = areasOf(selLayers(), time); } catch (e) { return status(e.message); }
    A = { ...s0, mark: new Array(s0.areas.length).fill(0), looks: {}, next: 1, hover: -1, drag: null, picked: selLayers().map(L => L.id) };
    setSelection([]); refresh();   // the areas show without the picked shapes' handles over them
    const bar = A.bar = document.createElement('div'); bar.className = 'findbar sbbar';
    bar.innerHTML = `<b>Shape builder</b><span class="sbhint">Drag across areas to join them, click one to make it its own shape, Alt to take out</span><button type="button" data-a="done">Done</button><button type="button" data-a="cancel" title="Esc">Cancel</button>`;
    document.body.appendChild(bar); const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px';
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.dataset.a === 'done' ? done() : stop('Shape builder closed; nothing changed'); });
    status(`Shape builder: ${A.areas.length} areas from ${A.order.length} shapes`); render();
  }
  function stop(msg, back = true) { if (!A) return; const ids = A.picked.filter(id => S.layers.some(L => L.id === id)); A.bar.remove(); A = null; cv.classList.remove('overpath');
    if (back) { setSelection(ids); refresh(); } else render(); if (msg) status(msg); }
  function done() { if (!A) return; const s0 = A, mark = [...A.mark], looks = { ...A.looks }; stop('', !mark.some(m => m !== 0)); try { const r = build(s0, mark, looks); if (r.note) status(r.note); } catch (e) { status(e.message); } }

  const trace = (c, r) => { c.beginPath(); for (const l of r.loops) { c.moveTo(l[0][0], l[0][1]); for (const s of l) c.bezierCurveTo(s[2], s[3], s[4], s[5], s[6], s[7]); c.closePath(); } };
  // eslint-disable-next-line no-global-assign
  const render0 = render; render = function (showUI = true, ...a) {
    const r = render0.call(this, showUI, ...a); if (!A || !showUI) return r;
    if (A.order.some(L => !S.layers.includes(L))) { stop('Shape builder closed: the shapes changed', false); return r; }
    const k = S.w / (cv.getBoundingClientRect().width || 1), c = ctx; c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    A.areas.forEach((ar, i) => { const m = A.mark[i]; trace(c, ar);
      if (m > 0) { c.fillStyle = `hsla(${(m * 67) % 360 + 200},85%,60%,.32)`; c.fill('nonzero'); }
      if (m < 0) { c.fillStyle = 'rgba(235,64,52,.32)'; c.fill('nonzero'); }
      if (i === A.hover) { c.fillStyle = 'rgba(76,141,255,.22)'; c.fill('nonzero'); }
      c.setLineDash([4 * k, 3 * k]); c.lineWidth = 1.2 * k; c.strokeStyle = i === A.hover ? '#4c8dff' : 'rgba(76,141,255,.7)'; c.stroke(); });
    c.restore(); return r;
  };
  const enter = i => { const d = A.drag; if (i < 0 || i === d.last) return; d.last = i;
    if (d.mode === 'out') { if (i !== d.start) d.moved = true; A.mark[i] = -1; return; }
    if (i === d.start) return; d.moved = true;
    if (!d.group) { d.group = A.mark[d.start] > 0 ? A.mark[d.start] : A.next++; A.mark[d.start] = d.group; A.looks[d.group] ??= A.areas[d.start].look; }
    const old = A.mark[i]; if (old > 0 && old !== d.group) { for (let j = 0; j < A.mark.length; j++) if (A.mark[j] === old) A.mark[j] = d.group; } else A.mark[i] = d.group; };
  cv.addEventListener('pointerdown', e => {
    if (!A) return; e.stopImmediatePropagation(); e.preventDefault(); if (e.button !== 0) return;
    const [x, y] = toCanvas(e), i = hit(A.areas, x, y); if (i < 0) return;
    A.drag = { mode: e.altKey ? 'out' : 'join', start: i, last: i, was: A.mark[i], moved: false, group: 0 };
    if (A.drag.mode === 'out') A.mark[i] = -1;
    cv.setPointerCapture(e.pointerId); render();
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!A) return; e.stopImmediatePropagation(); const [x, y] = toCanvas(e), i = hit(A.areas, x, y);
    if (A.drag) enter(i); if (i !== A.hover || A.drag) { A.hover = i; render(); }
  }, true);
  cv.addEventListener('pointerup', e => {
    if (!A || !A.drag) return; e.stopImmediatePropagation(); const d = A.drag; A.drag = null;
    // a click (no other area crossed) marks or unmarks that one area
    if (!d.moved) { const i = d.start;
      if (d.mode === 'out') A.mark[i] = d.was === -1 ? 0 : -1;
      else if (d.was !== 0) A.mark[i] = 0; else { A.mark[i] = A.next++; A.looks[A.mark[i]] = A.areas[i].look; } }
    render();
  }, true);
  document.addEventListener('keydown', e => { if (!A) return; if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop('Shape builder closed; nothing changed'); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); done(); } }, true);

  // ----- for agents: list the areas, or join and take them out by points inside them -----
  function forAgent(a) {
    const find = v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v);
    const ls = (a.layers || []).map(v => { const L = find(v); if (!L) throw new Error(`No layer ${JSON.stringify(v)}`); return L; });
    const s0 = areasOf(ls.length ? ls : selLayers(), time), mark = new Array(s0.areas.length).fill(0), looks = {}; let next = 1;
    const at = (pt, what) => { if (!Array.isArray(pt) || pt.length < 2) throw new Error(`${what}: give a point as [x, y]`); const i = hit(s0.areas, +pt[0], +pt[1]);
      if (i < 0) throw new Error(`${what}: no area of those shapes is at ${Math.round(pt[0])}, ${Math.round(pt[1])}`); return i; };
    if (a.list || (!a.join?.length && !a.remove?.length))
      return { areas: s0.areas.map(r => { const [x, y] = inner(r); return { point: [Math.round(x * 10) / 10, Math.round(y * 10) / 10], shapes: s0.order.filter((_, k) => r.pat[k]).map(L => L.name), area: Math.round(r.a) }; }) };
    for (const set of a.join || []) { const pts = Array.isArray(set[0]) ? set : [set], g = next++; pts.forEach((pt, j) => { const i = at(pt, 'join'); if (!j) looks[g] = s0.areas[i].look;
      const old = mark[i]; if (old > 0 && old !== g) { for (let q = 0; q < mark.length; q++) if (mark[q] === old) mark[q] = g; } else mark[i] = g; }); }
    for (const pt of a.remove || []) mark[at(pt, 'remove')] = -1;
    return build(s0, mark, looks);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const c = { group: 'Layer', label: 'Shape builder (join and take out the areas overlapping shapes make)', keys: ['alt+shift+m'], run: start };
    COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c);
    Object.assign(LIVE.ops, { shape_builder: a => ({ ok: true, ...forAgent(a || {}) }) });
  });
  return { start, stop, done, areasOf, build, forAgent, active: () => !!A };
})();
