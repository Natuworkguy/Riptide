// ---------- Perspective grid: one, two or three point perspective to place things in ----------
// Edit > Perspective grid… shows a grid in one, two or three point perspective over the canvas: walls running to
// their vanishing points and a floor between them, made from one true camera so every cell is the same size in the
// scene. Drag its vanishing points, the corner where the walls meet the floor (the ground point) and the height of
// one cell on the canvas. Put the picked layers on a wall or the floor and they lie flat on it in true perspective:
// moving a layer then slides it along that wall or floor, its size and turn stay its own on the wall, keys move it
// across the wall, and moving the grid takes everything on it along. Pictures, footage, text and shapes go on it;
// it is a corner pin worked out for them, so it draws everywhere a corner pin does. Agents use perspective_grid.
const PerspGrid = (() => {
  const KINDS = [['1', 'One point'], ['2', 'Two point'], ['3', 'Three point']];
  const PLANES = { left: 'Left wall', right: 'Right wall', floor: 'Floor', front: 'Facing you' };
  const COLOURS = { left: 'rgba(76, 141, 255, 0.55)', right: 'rgba(232, 140, 60, 0.6)', floor: 'rgba(80, 190, 120, 0.55)', front: 'rgba(190, 120, 230, 0.55)' };
  const planesOf = kind => kind === '1' ? ['front', 'floor', 'left', 'right'] : ['left', 'right', 'floor'];

  // the grid as it starts on a W by H canvas, for each kind
  function fresh(kind = '2', W = S.w, H = S.h) {
    const hz = .42 * H, o = [.5 * W, .84 * H], eye = 5;
    const vp = kind === '1' ? [[.5 * W, hz]] : kind === '2' ? [[.03 * W, hz], [.97 * W, hz]] : [[.02 * W, .3 * H], [.98 * W, .3 * H], [.5 * W, 2.4 * H]];
    return { kind, vp, o, cell: Math.max(4, (o[1] - (kind === '3' ? .3 * H : hz)) / eye), n: 10, depth: Math.max(W, H), show: true, plane: kind === '1' ? 'front' : 'left', hide: {} };
  }
  const cfg = () => (S.pgrid ||= Object.assign(fresh(), { show: false }));

  // ----- the camera the grid is seen through -----
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], unit = a => { const l = Math.hypot(...a) || 1; return mul(a, 1 / l); };
  // the principal point (where the camera looks), its focal length in canvas pixels and the scene's three directions
  function camera(g = cfg()) {
    const V = g.vp;
    if (g.kind === '1') { const c = V[0]; return { c, f: Math.max(50, +g.depth || S.w), X: [1, 0, 0], Z: [0, 0, 1], U: [0, -1, 0] }; }
    if (g.kind === '2') {
      const [l, r] = V[0][0] <= V[1][0] ? [V[0], V[1]] : [V[1], V[0]], y = (V[0][1] + V[1][1]) / 2;
      const cx = Math.min(r[0] - 1, Math.max(l[0] + 1, S.w / 2)), f = Math.sqrt(Math.max(1, (cx - l[0]) * (r[0] - cx)));
      return { c: [cx, y], f, A: unit([l[0] - cx, 0, f]), B: unit([r[0] - cx, 0, f]), U: [0, -1, 0] };
    }
    // three point: the camera looks at the orthocentre of the three points, and the three directions meet square
    const [p, q] = V[0][0] <= V[1][0] ? [V[0], V[1]] : [V[1], V[0]], w = V[2];
    const c = ortho(p, q, w); if (!c) return null;
    const f2 = -((p[0] - c[0]) * (q[0] - c[0]) + (p[1] - c[1]) * (q[1] - c[1])); if (!(f2 > 1)) return null;
    const f = Math.sqrt(f2), D = v => unit([v[0] - c[0], v[1] - c[1], f]), d3 = D(w), below = w[1] > (p[1] + q[1]) / 2;
    return { c, f, A: D(p), B: D(q), U: below ? mul(d3, -1) : d3 };
  }
  function ortho(a, b, c) {   // where the three heights of a triangle meet
    const d = (b[0] - c[0]) * (a[1] - c[1]) - (a[0] - c[0]) * (b[1] - c[1]); if (Math.abs(d) < 1e-6) return null;
    // solve (h - a)·(b - c) = 0 and (h - b)·(a - c) = 0
    const m = [[b[0] - c[0], b[1] - c[1]], [a[0] - c[0], a[1] - c[1]]], r = [a[0] * (b[0] - c[0]) + a[1] * (b[1] - c[1]), b[0] * (a[0] - c[0]) + b[1] * (a[1] - c[1])];
    const det = m[0][0] * m[1][1] - m[0][1] * m[1][0]; if (Math.abs(det) < 1e-9) return null;
    return [(r[0] * m[1][1] - m[0][1] * r[1]) / det, (m[0][0] * r[1] - r[0] * m[1][0]) / det];
  }
  const proj = (C, P) => P[2] > 1e-6 ? [C.c[0] + C.f * P[0] / P[2], C.c[1] + C.f * P[1] / P[2]] : null;
  const ray = (C, q) => [q[0] - C.c[0], q[1] - C.c[1], C.f];

  // the scene: the ground point (the camera stands one unit above the floor) and the size of one cell there
  function scene(g = cfg()) {
    const C = camera(g); if (!C) return null;
    const R = ray(C, g.o), d = dot(R, C.U); if (!(d < -1e-9)) return null;     // the ground point has to be below the horizon
    const P0 = mul(R, -1 / d), px = u => { const a = proj(C, P0), b = proj(C, add(P0, mul(C.U, u))); return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : Infinity; };
    let lo = 0, hi = 1e-3; while (px(hi) < g.cell && hi < 1e6) hi *= 2;
    for (let i = 0; i < 48; i++) { const m = (lo + hi) / 2; if (px(m) < g.cell) lo = m; else hi = m; }
    const u = (lo + hi) / 2, n = Math.max(1, Math.round(+g.n || 10)), h = n / 2, s = v => mul(v, u);
    // each plane: where it starts, its across and up (one cell long) and how far it reaches each way, in cells
    const P = g.kind === '1' ? {
      front: { o: P0, x: s(C.X), up: s(C.U), sr: [-h, h], tr: [0, n] },
      floor: { o: P0, x: s(C.X), up: s(C.Z), sr: [-h, h], tr: [0, n] },
      left: { o: add(P0, s(mul(C.X, -h))), x: s(C.Z), up: s(C.U), sr: [0, n], tr: [0, n] },
      right: { o: add(P0, s(mul(C.X, h))), x: s(mul(C.Z, -1)), up: s(C.U), sr: [-n, 0], tr: [0, n] },
    } : {
      left: { o: P0, x: s(mul(C.A, -1)), up: s(C.U), sr: [-n, 0], tr: [0, n] },
      right: { o: P0, x: s(C.B), up: s(C.U), sr: [0, n], tr: [0, n] },
      floor: { o: P0, x: s(C.B), up: s(C.A), sr: [0, n], tr: [0, n] },
    };
    return { C, P0, u, planes: P };
  }
  const at = (pl, s, t) => add(add(pl.o, mul(pl.x, s)), mul(pl.up, t));
  // where a canvas point lands on a plane, in cells (none when the plane is behind it there)
  function onPlane(Sc, pl, q) {
    const R = ray(Sc.C, q), M = [R, mul(pl.x, -1), mul(pl.up, -1)], b = pl.o;
    const det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[2][1] * m[1][2]) - m[1][0] * (m[0][1] * m[2][2] - m[2][1] * m[0][2]) + m[2][0] * (m[0][1] * m[1][2] - m[1][1] * m[0][2]);
    const D = det3(M); if (Math.abs(D) < 1e-12) return null;
    const col = (i, v) => M.map((c, j) => j === i ? v : c), lam = det3(col(0, b)) / D, s = det3(col(1, b)) / D, t = det3(col(2, b)) / D;
    return lam > 1e-6 ? { s, t, P: mul(R, lam) } : null;
  }
  // a plane's canvas pixels per cell across, at a place on it
  function pxPerCell(Sc, pl, s, t) {
    const a = proj(Sc.C, at(pl, s - .5, t)), b = proj(Sc.C, at(pl, s + .5, t));
    return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
  }

  // ----- a layer on the grid: its corners pinned where its box lies on the wall or floor -----
  const can = L => typeof Puppet !== 'undefined' && Puppet.can(L);
  const NUM = CPIN.slice(1), busy = new Set();
  function matOf(L, o, t) {    // the layer's own frame on the canvas, as Puppet's, from a state already worked out
    let m = new DOMMatrix(); const G = groupOf(L);
    if (G) { const g = groupScale(G, t); m = m.translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax, -G.p.ay); }
    return m.translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6);
  }
  function pins(L, o, t) {
    const pg = L.p.pg, Sc = scene(), pl = Sc?.planes[pg.plane]; if (!pl) return null;
    const M = matOf(L, o, t), mid = M.transformPoint({ x: 0, y: 0 }), hit = onPlane(Sc, pl, [mid.x, mid.y]); if (!hit) return null;
    const b = bounds(L, t), hw = Math.max(1e-3, Math.abs(b.w) / 2), hh = Math.max(1e-3, Math.abs(b.h) / 2);
    const sw = 2 * hw * pg.k * Math.abs(o.scale * o.sx), sh = 2 * hh * pg.k * Math.abs(o.scale * o.sy);
    // its turn stays its own, on the wall: the box's across and up on the plane
    const r = (+o.rotation || 0) * Math.PI / 180, e1 = add(mul(pl.x, Math.cos(r)), mul(pl.up, -Math.sin(r))), e2 = add(mul(pl.x, Math.sin(r)), mul(pl.up, Math.cos(r)));
    const corner = (a, c) => proj(Sc.C, add(add(hit.P, mul(e1, a * sw / 2)), mul(e2, c * sh / 2)));
    const C = [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)]; if (C.some(p => !p)) return null;
    const inv = M.inverse(), rest = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], out = [];
    C.forEach(([x, y], i) => { const q = inv.transformPoint({ x, y }); out.push(q.x - rest[i][0], q.y - rest[i][1]); });
    return out.every(Number.isFinite) ? out : null;
  }
  // eslint-disable-next-line no-global-assign
  const plain = state; state = function (L, t) {
    const o = plain.apply(this, arguments);
    if (!o || !L?.p?.pg || !S.pgrid || busy.has(L.id) || !can(L)) return o;
    busy.add(L.id);
    try { const r = pins(L, o, t); if (r) { o.cpin = true; NUM.forEach((k, i) => { o[k] = r[i]; }); o._pg = L.p.pg.plane; } } finally { busy.delete(L.id); }
    return o;
  };

  function put(Ls, plane = cfg().plane, t = time) {
    const Sc = scene(), pl = Sc?.planes[plane]; if (!pl) throw new Error('The grid has no such wall or floor now: its ground point has to be below the horizon');
    const done = [], skipped = [];
    for (const L of Ls) {
      if (!can(L)) { skipped.push(`${L.name} (${L.type})`); continue; }
      const was = L.p.pg; delete L.p.pg;
      const o = state(L, t), mid = matOf(L, o, t).transformPoint({ x: 0, y: 0 }), hit = onPlane(Sc, pl, [mid.x, mid.y]), ppc = hit && pxPerCell(Sc, pl, hit.s, hit.t);
      if (!hit || !(ppc > 1e-6)) { if (was) L.p.pg = was; skipped.push(`${L.name} (behind the ${PLANES[plane].toLowerCase()})`); continue; }
      L.p.pg = { plane, k: 1 / ppc }; done.push(L.name);
    }
    return { done, skipped };
  }
  function off(Ls) { const n = Ls.filter(L => L.p.pg).length; for (const L of Ls) delete L.p.pg; return n; }
  const onGrid = () => S.layers.filter(L => L.p.pg);

  // ----- the grid over the canvas, and its handles -----
  function handles(g = cfg()) {
    const out = g.vp.slice(0, g.kind === '1' ? 1 : g.kind === '2' ? 2 : 3).map((p, i) => ({ id: 'v' + i, p }));
    out.push({ id: 'o', p: g.o });
    const Sc = scene(g); if (Sc) { const top = proj(Sc.C, add(Sc.P0, mul(Sc.C.U, Sc.u))); if (top) out.push({ id: 'cell', p: top }); }
    return out;
  }
  function segment(c, C, a, b) {   // a straight line in the scene, cut where it goes behind the camera
    const e = 1e-4; if (a[2] < e && b[2] < e) return;
    if (a[2] < e) a = add(a, mul(add(b, mul(a, -1)), (e - a[2]) / (b[2] - a[2])));
    if (b[2] < e) b = add(b, mul(add(a, mul(b, -1)), (e - b[2]) / (a[2] - b[2])));
    const p = proj(C, a), q = proj(C, b); if (p && q) { c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); }
  }
  (window.UI_MARKS ||= []).push((c, k) => {
    const g = S.pgrid; if (!g?.show) return;
    const Sc = scene(g); c.save();
    if (Sc) for (const id of planesOf(g.kind)) {
      if (g.hide?.[id]) continue; const pl = Sc.planes[id];
      c.beginPath();
      for (let s = pl.sr[0]; s <= pl.sr[1] + 1e-9; s++) segment(c, Sc.C, at(pl, s, pl.tr[0]), at(pl, s, pl.tr[1]));
      for (let t = pl.tr[0]; t <= pl.tr[1] + 1e-9; t++) segment(c, Sc.C, at(pl, pl.sr[0], t), at(pl, pl.sr[1], t));
      c.lineWidth = (id === g.plane ? 1.4 : 1) * k; c.strokeStyle = COLOURS[id]; c.stroke();
    }
    // the horizon, through the points it runs to
    const V = g.vp; c.beginPath();
    if (g.kind === '3') { const [p, q] = V, dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1, far = 4 * Math.max(S.w, S.h); c.moveTo(p[0] - dx / L * far, p[1] - dy / L * far); c.lineTo(q[0] + dx / L * far, q[1] + dy / L * far); }
    else { const y = g.kind === '1' ? V[0][1] : (V[0][1] + V[1][1]) / 2; c.moveTo(-S.w, y); c.lineTo(2 * S.w, y); }
    c.setLineDash([6 * k, 5 * k]); c.lineWidth = k; c.strokeStyle = 'rgba(255, 255, 255, 0.6)'; c.stroke(); c.setLineDash([]);
    for (const h of handles(g)) {
      const [x, y] = h.p, r = 6 * k; c.beginPath();
      if (h.id === 'o') { c.moveTo(x, y - r * 1.3); c.lineTo(x + r * 1.3, y); c.lineTo(x, y + r * 1.3); c.lineTo(x - r * 1.3, y); c.closePath(); }
      else if (h.id === 'cell') c.rect(x - r * .8, y - r * .8, r * 1.6, r * 1.6);
      else c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = drag?.id === h.id ? '#4c8dff' : '#ffffff'; c.fill(); c.lineWidth = 1.5 * k; c.strokeStyle = 'rgba(0, 0, 0, 0.7)'; c.stroke();
    }
    if (!Sc) { c.font = `${12 * k}px Inter, system-ui, sans-serif`; c.fillStyle = '#ff8a7a'; c.fillText('Move the ground point below the horizon', g.o[0] + 12 * k, g.o[1] - 10 * k); }
    c.restore();
  });
  let drag = null;
  cv.addEventListener('pointerdown', e => {
    const g = S.pgrid; if (!g?.show || e.button !== 0 || e.altKey) return;
    const [x, y] = toCanvas(e), k = S.w / cv.getBoundingClientRect().width, r = 10 * k;
    const h = handles(g).find(h => Math.hypot(h.p[0] - x, h.p[1] - y) <= r); if (!h) return;
    e.preventDefault(); e.stopImmediatePropagation();
    drag = { id: h.id, before: JSON.stringify(g) }; cv.setPointerCapture(e.pointerId); render();
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!drag) return; e.stopImmediatePropagation();
    const g = cfg(), [x, y] = toCanvas(e);
    if (drag.id === 'o') g.o = [x, y];
    else if (drag.id === 'cell') { const Sc = scene(g); if (Sc) { const o = proj(Sc.C, Sc.P0); if (o) g.cell = Math.max(2, Math.hypot(x - o[0], y - o[1])); } }
    else { const i = +drag.id.slice(1); g.vp[i] = [x, y];
      // in two point both points stay on one horizon; in one point the horizon goes with the point
      if (g.kind === '2') g.vp[1 - i][1] = y; }
    render();
  }, true);
  const up = e => { if (!drag) return; e.stopImmediatePropagation(); const ch = JSON.stringify(cfg()) !== drag.before; drag = null; if (ch) commit(); render(); };
  cv.addEventListener('pointerup', up, true); cv.addEventListener('pointercancel', up, true);

  // ----- the window -----
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const draw = () => { const g = cfg(), n = onGrid().length, picked = selLayers().filter(can).length, ok = !!scene(g);
      w.innerHTML = `<div class="modal pgrid"><h3>Perspective grid</h3>
        <p class="pg-note">Drag the round points, the ground point (the diamond) and the square (one cell's height) on the canvas. ${n ? `${n} layer${n === 1 ? ' is' : 's are'} on the grid and move${n === 1 ? 's' : ''} with it.` : 'Layers put on it lie flat on a wall or the floor, and slide along it when moved.'}</p>
        <div class="pg-row"><span>Perspective</span><div class="seg">${KINDS.map(([v, t]) => `<button data-kind="${v}" class="${g.kind === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
        <div class="pg-row"><span>Cells each way</span><input class="mfield" type="number" min="1" max="60" step="1" data-g="n" value="${g.n}"></div>
        <div class="pg-row"><span>A cell at the ground point</span><input class="mfield" type="number" min="2" step="1" data-g="cell" value="${Math.round(g.cell)}"></div>
        ${g.kind === '1' ? `<div class="pg-row"><span>Depth (lens)</span><input class="mfield" type="number" min="50" step="10" data-g="depth" value="${Math.round(g.depth)}"></div>` : ''}
        <div class="pg-row"><span>Put layers on</span><select class="mfield" data-g="plane">${planesOf(g.kind).map(p => `<option value="${p}" ${g.plane === p ? 'selected' : ''}>${PLANES[p]}</option>`).join('')}</select></div>
        <div class="pg-flags"><label><input type="checkbox" data-g="show" ${g.show ? 'checked' : ''}> Show the grid</label>${planesOf(g.kind).map(p => `<label><input type="checkbox" data-hide="${p}" ${g.hide?.[p] ? '' : 'checked'}> ${PLANES[p]}</label>`).join('')}</div>
        ${ok ? '' : '<p class="pg-warn">The ground point is above the horizon, so there is no floor to stand on. Drag the diamond down.</p>'}
        <div class="mbtns"><button class="btn" data-a="reset">Reset the grid</button><button class="btn" data-a="off" ${n ? '' : 'disabled'}>${selLayers().some(L => L.p.pg) ? 'Take the picked off' : 'Take every layer off'}</button><button class="btn" data-a="put" ${picked && ok ? '' : 'disabled title="Pick pictures, footage, text or shapes first"'}>Put the picked on it</button><button class="btn primary" data-a="close">Done</button></div></div>`; };
    const g0 = cfg(); if (!g0.show) { g0.show = true; render(); }
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('change', e => { const g = cfg(), k = e.target.dataset.g, hd = e.target.dataset.hide;
      if (hd) { g.hide ||= {}; if (e.target.checked) delete g.hide[hd]; else g.hide[hd] = true; }
      else if (k === 'show') g.show = e.target.checked;
      else if (k === 'plane') g.plane = e.target.value;
      else if (k) { const v = +e.target.value; if (Number.isFinite(v)) g[k] = k === 'n' ? Math.max(1, Math.min(60, Math.round(v))) : Math.max(k === 'depth' ? 50 : 2, v); }
      commit(); refresh(); draw(); });
    w.addEventListener('click', e => {
      const kb = e.target.closest('[data-kind]'); if (kb) { setKind(kb.dataset.kind); commit(); refresh(); draw(); return; }
      const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
      if (b.dataset.a === 'close') return w.remove();
      if (b.dataset.a === 'reset') { const g = cfg(), keep = { show: true, plane: g.plane, hide: g.hide }; S.pgrid = Object.assign(fresh(g.kind), keep); }
      if (b.dataset.a === 'put') { const r = put(selLayers()); status(r.done.length ? `On the ${PLANES[cfg().plane].toLowerCase()}: ${r.done.join(', ')}${r.skipped.length ? `; not ${r.skipped.join(', ')}` : ''}` : `Nothing put on it: ${r.skipped.join(', ')}`); }
      if (b.dataset.a === 'off') { const mine = selLayers().filter(L => L.p.pg), m = off(mine.length ? mine : onGrid()); status(`${m} off the grid`); }
      commit(); refresh(); draw(); });
  }
  // another kind keeps the ground point and the cell size, and puts layers on a plane it has
  function setKind(kind) {
    const g = cfg(); if (g.kind === kind) return;
    const f = fresh(kind); Object.assign(g, { kind, vp: f.vp, plane: planesOf(kind).includes(g.plane) ? g.plane : f.plane });
    for (const L of onGrid()) if (!planesOf(kind).includes(L.p.pg.plane)) L.p.pg.plane = f.plane;
  }
  // a layer on the grid has its corners from the grid, so its own corner pin waits until it comes off
  { const was = (window.GROUP_SHOW ||= {})['Corner pin']; window.GROUP_SHOW['Corner pin'] = L => !L.p.pg && (!was || was(L)); }
  COMMANDS.push({ group: 'Edit', label: 'Perspective grid…', keys: [], run: open });
  COMMANDS.push({ group: 'View', label: 'Show the perspective grid', keys: [], run: () => { const g = cfg(); g.show = !g.show; commit(); render(); status(g.show ? 'Perspective grid on' : 'Perspective grid hidden'); } });
  (window.LAYER_MENU ||= []).push(L => {
    if (!can(L)) return [];
    if (L.p.pg) return [{ label: `Off the perspective grid (${PLANES[L.p.pg.plane].toLowerCase()})`, act: () => { off([L]); commit(); refresh(); } }];
    if (!S.pgrid?.show) return [];
    return [{ label: `Put on the ${PLANES[cfg().plane].toLowerCase()}`, act: () => { const r = put([L]); if (!r.done.length) status(`Not put on it: ${r.skipped.join(', ')}`); commit(); refresh(); } }];
  });

  // ----- for agents -----
  const pick = v => v === 'all' || v === true ? S.layers.filter(can) : [].concat(v).map(x => S.layers.find(l => String(l.id) === String(x) || l.name === x)).filter(Boolean);
  Object.assign(LIVE.ops, {
    perspective_grid: a => {
      a ||= {}; if (a.reset) S.pgrid = Object.assign(fresh(a.kind || cfg().kind), { show: true });
      const g = cfg();
      if (a.kind != null) { const k = String(a.kind)[0]; if (!['1', '2', '3'].includes(k)) throw new Error('kind is 1, 2 or 3 (points)'); setKind(k); }
      if (a.vanishing_points) { const v = a.vanishing_points; if (!Array.isArray(v) || v.some(p => !Array.isArray(p) || p.length < 2)) throw new Error('vanishing_points is a list of [x, y]');
        v.slice(0, g.vp.length).forEach((p, i) => { g.vp[i] = [+p[0], +p[1]]; }); if (g.kind === '2' && v.length === 1) g.vp[1][1] = g.vp[0][1]; }
      if (a.ground_point) g.o = [+a.ground_point[0], +a.ground_point[1]];
      if (a.cell != null) g.cell = Math.max(2, +a.cell || 40); if (a.cells != null) g.n = Math.max(1, Math.min(60, Math.round(+a.cells) || 10));
      if (a.depth != null) g.depth = Math.max(50, +a.depth || S.w); if (a.show != null) g.show = !!a.show;
      if (a.plane != null) { if (!planesOf(g.kind).includes(a.plane)) throw new Error(`plane is one of ${planesOf(g.kind).join(', ')} for this kind`); g.plane = a.plane; }
      let r = null; if (a.put != null) r = put(pick(a.put), a.plane || g.plane);
      const taken = a.off != null ? off(pick(a.off)) : 0;
      commit(); refresh();
      const Sc = scene(g);
      return { ok: true, kind: g.kind, vanishing_points: g.vp.map(p => p.map(v => +v.toFixed(1))), ground_point: g.o.map(v => +v.toFixed(1)), cell: +(+g.cell).toFixed(1), cells: g.n,
        showing: !!g.show, planes: planesOf(g.kind), put_on: g.plane, usable: !!Sc, ...(r ? { put: r.done, not_put: r.skipped } : {}), ...(taken ? { taken_off: taken } : {}),
        on_grid: onGrid().map(L => ({ layer: L.name, on: L.p.pg.plane })) };
    },
  });
  return { open, put, off, scene, camera, onPlane, cfg, fresh };
})();
