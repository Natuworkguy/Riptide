// Warp: a layer bent like cloth or a printed label, through a grid of sixteen points (four across, four down) that
// pull its picture, words or shape smoothly with them. Pick a ready bend (Arc, Arch, Bulge, Flag, Wave, Rise,
// Squeeze, Inflate, Twist) and set how far with Bend %, or drag the grid's points on the canvas for a bend of your
// own. Bend % and the grid both key, so a flag can wave. It works with Corner pin (the warp first, then the corners).
// The grid's sixteen points are a smooth patch (a bicubic Bezier surface): the corners stay on the layer's corners
// until moved, and each point pulls the layer near it most. L.p.warp holds each point's offset from where it rests,
// [dx, dy] sixteen times as 32 numbers in the layer's own units, row by row from the top left; L.p.warpStyle says
// which bend makes them ('custom' for the grid as it is), and L.p.warpBend how far a ready bend goes.
const Warp = (() => {
  const STYLES = [['none', 'Off'], ['custom', 'My own (drag the grid)'], ['arc', 'Arc'], ['arch', 'Arch'], ['bulge', 'Bulge'], ['flag', 'Flag'], ['wave', 'Wave'],
    ['rise', 'Rise'], ['squeeze', 'Squeeze'], ['inflate', 'Inflate'], ['twist', 'Twist']];
  const can = L => typeof Puppet !== 'undefined' && Puppet.can(L);
  const on = (L, o) => !!o.warpStyle && o.warpStyle !== 'none' && can(L);
  const half = (L, t) => { const b = bounds(L, t); return [Math.max(1e-3, Math.abs(b.w) / 2), Math.max(1e-3, Math.abs(b.h) / 2)]; };
  const Bz = u => [(1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3];

  // the sixteen offsets a style gives, for a box HW by HH from its middle
  function offsets(o, hw, hh) {
    const s = o.warpStyle, b = (+o.warpBend || 0) / 100, W = hw * 2, H = hh * 2, out = [];
    if (s === 'custom') { const g = Array.isArray(o.warp) ? o.warp : []; for (let i = 0; i < 16; i++) out.push([+g[i * 2] || 0, +g[i * 2 + 1] || 0]); return out; }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const u = i / 3, v = j / 3, cu = 2 * u - 1, cv = 2 * v - 1, hump = 1 - cu * cu, belly = 1 - cv * cv;
      let dx = 0, dy = 0;
      if (s === 'arc') dy = -b * H * .5 * hump;
      else if (s === 'arch') dy = -b * H * .5 * hump * (1 - v);
      else if (s === 'bulge') dy = -b * H * .5 * hump * -cv;
      else if (s === 'flag') dy = b * H * .35 * Math.sin(2 * Math.PI * u);
      else if (s === 'wave') dy = b * H * .35 * Math.sin(2 * Math.PI * u) * -cv;
      else if (s === 'rise') dy = -b * H * .35 * Math.sin(Math.PI * (u - .5));
      else if (s === 'squeeze') dx = -b * W * .3 * cu * belly;
      else if (s === 'inflate') { dx = b * W * .25 * cu * belly; dy = b * H * .25 * cv * hump; }
      else if (s === 'twist') { const a = b * Math.PI / 4 * cv, x = cu * hw, y = cv * hh; dx = x * Math.cos(a) - y * Math.sin(a) - x; dy = x * Math.sin(a) + y * Math.cos(a) - y; }
      out.push([dx, dy]);
    }
    return out;
  }
  // where a point of the layer goes: its offset is the patch's blend of the sixteen, by how near each one rests
  function mapper(o, hw, hh) {
    const D = offsets(o, hw, hh); if (D.every(([x, y]) => Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6)) return null;
    return (x, y) => {
      const bu = Bz(Math.max(0, Math.min(1, (x + hw) / (2 * hw)))), bv = Bz(Math.max(0, Math.min(1, (y + hh) / (2 * hh))));
      let dx = 0, dy = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const w = bu[i] * bv[j], d = D[j * 4 + i]; dx += w * d[0]; dy += w * d[1]; }
      return [x + dx, y + dy];
    };
  }
  function map(L, o, t) { if (!on(L, o)) return null; const [hw, hh] = half(L, t); return mapper(o, hw, hh); }
  // the points of the grid where they are now, in the layer's own units
  const grid = (L, o, t) => { const [hw, hh] = half(L, t), D = offsets(o, hw, hh); return D.map(([dx, dy], q) => [(q % 4 / 3 * 2 - 1) * hw + dx, (Math.floor(q / 4) / 3 * 2 - 1) * hh + dy]); };

  // ----- dragging the grid on the canvas -----
  let editing = null, drag = null;
  const M1 = document.createElement('canvas').getContext('2d');
  // the layer's own units to the canvas and back
  function frameOf(L, t) { const o = state(L, t); M1.setTransform(1, 0, 0, 1, 0, 0); if (groupOf(L)) groupTransform(M1, groupOf(L), t);
    M1.translate(o.x, o.y); M1.rotate((o.rotation || 0) * Math.PI / 180); M1.scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6); return M1.getTransform(); }
  const after = (L, o, t) => typeof CornerPin !== 'undefined' ? CornerPin.map(L, o, t) : null;
  function shownPoints(L) { const o = state(L, time), cm = after(L, o, time), M = frameOf(L, time);
    return grid(L, o, time).map(([x, y]) => { const q = cm ? cm(x, y) : [x, y]; const p = M.transformPoint(new DOMPoint(q[0], q[1])); return [p.x, p.y]; }); }
  // eslint-disable-next-line no-global-assign
  const render0 = render; render = function (showUI = true, ...a) {
    const r = render0.call(this, showUI, ...a);
    const L = editing && S.layers.find(l => l.id === editing); if (!showUI || !L || !visibleAt(L, time)) return r;
    const o = state(L, time); if (!on(L, o)) return r;
    const k = S.w / (cv.getBoundingClientRect().width || 1), P = shownPoints(L), c = ctx, [hw, hh] = half(L, time), m = mapper(o, hw, hh), cm = after(L, o, time), M = frameOf(L, time);
    const toCv = (x, y) => { let q = m ? m(x, y) : [x, y]; if (cm) q = cm(q[0], q[1]); const p = M.transformPoint(new DOMPoint(q[0], q[1])); return [p.x, p.y]; };
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.lineWidth = 1 * k; c.strokeStyle = 'rgba(76,141,255,.9)';
    // the warped grid's lines, every third of the way across and down
    for (let a2 = 0; a2 <= 3; a2++) for (const across of [true, false]) { c.beginPath();
      for (let s = 0; s <= 24; s++) { const u = s / 24 * 2 - 1, f = a2 / 3 * 2 - 1, [x, y] = toCv(across ? u * hw : f * hw, across ? f * hh : u * hh); s ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
    for (const [i, [x, y]] of P.entries()) { const s = 4.5 * k; c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2); c.fillStyle = drag?.i === i ? '#4c8dff' : '#ffffff'; c.fill(); c.lineWidth = 1.5 * k; c.stroke(); }
    c.restore(); return r;
  };
  const hit = (L, px, py) => { const k = S.w / (cv.getBoundingClientRect().width || 1); let best = -1, bd = 10 * k; shownPoints(L).forEach(([x, y], i) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } }); return best; };
  // the grid made the layer's own (a ready bend baked in), then point I moved by (dx, dy) in its own units
  function movePoint(L, i, ux, uy) {
    const o = state(L, time), [hw, hh] = half(L, time), D = offsets(o, hw, hh).flat();
    if (L.p.warpStyle !== 'custom') { L.p.warpStyle = 'custom'; delete L.keys.warpStyle; }
    D[i * 2] = Math.round(ux * 10) / 10; D[i * 2 + 1] = Math.round(uy * 10) / 10; setProp(L, 'warp', D);
  }
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0) return; const L = editing && S.layers.find(l => l.id === editing); if (!L || L.locked || !on(L, state(L, time))) return;
    const [px, py] = toCanvas(e), i = hit(L, px, py); if (i < 0) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const o = state(L, time), [hw, hh] = half(L, time), d = offsets(o, hw, hh)[i];
    drag = { i, L, x0: px, y0: py, d0: d, inv: frameOf(L, time).inverse() }; cv.setPointerCapture(e.pointerId); render();
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!drag) return; e.stopImmediatePropagation();
    const [px, py] = toCanvas(e), a = drag.inv.transformPoint(new DOMPoint(drag.x0, drag.y0)), b = drag.inv.transformPoint(new DOMPoint(px, py));
    movePoint(drag.L, drag.i, drag.d0[0] + b.x - a.x, drag.d0[1] + b.y - a.y); render();
  }, true);
  const end = e => { if (!drag) return; e.stopImmediatePropagation(); drag = null; refresh(); status('Moved a point of the warp grid'); };
  cv.addEventListener('pointerup', end, true); cv.addEventListener('pointercancel', end, true);
  addEventListener('keydown', e => { if (editing && (e.key === 'Escape' || e.key === 'Enter')) { editing = null; render(); renderProps(); } });

  // the inspector: Drag the grid and Reset under the Warp fields
  function panel(L) {
    const o = state(L, time); if (!on(L, o)) return '';
    return `<div class="btnrow wide"><button class="tb small${editing === L.id ? ' on' : ''}" data-warp="grid" title="Drag its sixteen points on the canvas (Esc when done)">Drag the grid</button><button class="tb small" data-warp="reset">Reset</button></div>`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-warp]'); if (!b) return; const L = cur(); if (!L) return;
    if (b.dataset.warp === 'grid') { editing = editing === L.id ? null : L.id; render(); renderProps(); if (editing) status('Drag the points of the grid; Esc or Enter when done'); }
    else if (b.dataset.warp === 'reset') { L.p.warp = []; delete L.keys.warp; if (L.p.warpStyle === 'custom') L.p.warpStyle = 'none'; editing = null; refresh(); status('Warp taken off'); }
  });
  function menu(anchor, L) {
    UI.menu(anchor, STYLES.map(([value, label]) => ({ value, label })), L.p.warpStyle || 'none', v => {
      if (v === 'custom' && L.p.warpStyle !== 'custom' && L.p.warpStyle !== 'none') { const o = state(L, time), [hw, hh] = half(L, time); L.p.warp = offsets(o, hw, hh).flat().map(x => Math.round(x * 10) / 10); }
      L.p.warpStyle = v; if (v === 'none') editing = null; else if (v === 'custom') editing = L.id; refresh();
    });
  }

  // agents
  const find = x => S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x);
  LIVE.ops.warp_layer = a => {
    const L = find(a?.id ?? a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.id ?? a?.layer)}. Call get_project for ids.`);
    if (!can(L)) throw new Error(`${L.name} cannot be warped (a camera, group, world, adjustment or 3D layer)`);
    const style = a.style ?? (a.grid ? 'custom' : L.p.warpStyle); if (!STYLES.some(([v]) => v === style)) throw new Error(`style: one of ${STYLES.map(([v]) => v).join(', ')}`);
    if (a.grid != null) { const g = [].concat(a.grid); if (g.length !== 16 || !g.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))) throw new Error('grid: sixteen [dx, dy] offsets, four across and four down from the top left, in the layer\'s own pixels'); setProp(L, 'warp', g.flat()); }
    L.p.warpStyle = style; if (a.bend != null) { if (!Number.isFinite(+a.bend)) throw new Error('bend: a percent, -200 to 200'); setProp(L, 'warpBend', Math.max(-200, Math.min(200, +a.bend))); }
    refresh();
    return { ok: true, message: style === 'none' ? `${L.name} is not warped` : `${L.name} warped: ${STYLES.find(([v]) => v === style)[1]}${style !== 'custom' ? `, bend ${L.p.warpBend}%` : ''}`, grid: grid(L, state(L, time), time).map(p => p.map(v => Math.round(v * 10) / 10)) };
  };

  return { STYLES, on, map, offsets, mapper, grid, panel, menu, shownPoints, get editing() { return editing; }, set editing(v) { editing = v; } };
})();
