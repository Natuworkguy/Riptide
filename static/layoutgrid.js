// ---------- layout grids on frames ----------
// A frame (a screen, a card, a slide) can carry a layout grid while you design on it: columns (12 across with a
// gutter between and a margin at each side, say), rows, or a square grid. It is drawn faintly over the frame on the
// canvas, layers snap to its columns' and rows' edges as they are moved or resized, and it never shows in an export.
// Set it in the frame's panel under Layout grid; Show layout grids in the palette hides or shows them all. Agents use
// set_layout_grid.
const LayoutGrid = (() => {
  let shown = true;
  const frames = () => S.layers.filter(L => L.type === 'group' && L.p.frame && (L.p.lgKind || 'none') !== 'none' && !L.hidden && visibleAt(L, time));
  // the bands of a frame's grid, in canvas pixels: [{x0, x1, y0, y1}] for columns or rows, or the line step for squares
  function bands(F) {
    const b = canvasBox(F), x0 = b.x - b.ex, y0 = b.y - b.ey, W = b.ex * 2, H = b.ey * 2, o = F.p;
    const n = Math.max(1, Math.round(+o.lgCount || 1)), gut = Math.max(0, +o.lgGutter || 0), mar = Math.max(0, +o.lgMargin || 0);
    if (o.lgKind === 'grid') return { box: { x0, y0, W, H }, step: Math.max(1, +o.lgSize || 8) };
    const across = o.lgKind === 'columns', total = across ? W : H, size = (total - 2 * mar - gut * (n - 1)) / n;
    if (!(size > 0)) return { box: { x0, y0, W, H }, list: [] };
    const list = []; for (let i = 0; i < n; i++) { const a = mar + i * (size + gut);
      list.push(across ? { x0: x0 + a, x1: x0 + a + size, y0, y1: y0 + H } : { x0, x1: x0 + W, y0: y0 + a, y1: y0 + a + size }); }
    return { box: { x0, y0, W, H }, list, across, size };
  }
  // the lines a layer snaps to: the edges of every column (x) or row (y), and a square grid's lines
  function lines(axis) {
    if (!shown) return [];
    const out = [];
    for (const F of frames()) {
      const g = bands(F);
      if (g.step) { const { x0, y0, W, H } = g.box; if ((axis === 'x' ? W : H) / g.step > 400) continue;
        for (let v = 0; v <= (axis === 'x' ? W : H) + 1e-6; v += g.step) out.push((axis === 'x' ? x0 : y0) + v); continue; }
      if ((axis === 'x') !== g.across) continue;
      for (const c of g.list) out.push(axis === 'x' ? c.x0 : c.y0, axis === 'x' ? c.x1 : c.y1);
    }
    return out;
  }
  // eslint-disable-next-line no-global-assign
  const render0 = render; render = function (showUI = true, ...a) {
    const r = render0.call(this, showUI, ...a);
    if (!showUI || !shown) return r;
    const fs = frames(); if (!fs.length) return r;
    const k = S.w / (cv.getBoundingClientRect().width || 1), c = cv.getContext('2d');
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    for (const F of fs) {
      const g = bands(F), { x0, y0, W, H } = g.box;
      c.save(); c.beginPath(); c.rect(x0, y0, W, H); c.clip();
      if (g.step) {
        c.strokeStyle = 'rgba(242,72,34,.22)'; c.lineWidth = k; c.beginPath();
        for (let v = 0; v <= W + 1e-6; v += g.step) { c.moveTo(x0 + v, y0); c.lineTo(x0 + v, y0 + H); }
        for (let v = 0; v <= H + 1e-6; v += g.step) { c.moveTo(x0, y0 + v); c.lineTo(x0 + W, y0 + v); }
        c.stroke();
      } else { c.fillStyle = 'rgba(242,72,34,.1)'; for (const q of g.list) c.fillRect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0); }
      c.restore();
    }
    c.restore();
    return r;
  };
  COMMANDS.push({ group: 'View', label: 'Show layout grids', keys: [], run: () => { shown = !shown; render(); status(shown ? 'Layout grids shown' : 'Layout grids hidden'); } });

  const KINDS = ['none', 'columns', 'rows', 'grid'];
  LIVE.ops.set_layout_grid = a => {
    const F = S.layers.find(l => l.id === +a?.frame) || S.layers.find(l => l.name === String(a?.frame));
    if (!F) throw new Error(`No frame ${JSON.stringify(a?.frame)}. Call get_project for ids.`);
    if (!(F.type === 'group' && F.p.frame)) throw new Error(`"${F.name}" is not a frame`);
    const kind = a.kind ?? 'columns'; if (!KINDS.includes(kind)) throw new Error(`kind is one of ${KINDS.join(', ')}`);
    commit();
    F.p.lgKind = kind;
    for (const [k, p, lo, hi] of [['count', 'lgCount', 1, 48], ['gutter', 'lgGutter', 0, 1000], ['margin', 'lgMargin', 0, 2000], ['size', 'lgSize', 1, 1000]])
      if (a[k] != null) { const v = +a[k]; if (!Number.isFinite(v)) throw new Error(`${k} is a number`); F.p[p] = Math.max(lo, Math.min(hi, k === 'count' ? Math.round(v) : v)); }
    refresh();
    const g = kind === 'none' ? null : bands(F), r2 = v => Math.round(v * 100) / 100;
    return { ok: true, message: kind === 'none' ? `"${F.name}" has no layout grid now` : `"${F.name}" has a layout grid of ${kind}`,
      ...(g?.list ? { bands: g.list.map(q => g.across ? [r2(q.x0), r2(q.x1)] : [r2(q.y0), r2(q.y1)]), band_size: r2(g.size), note: 'canvas pixels: each column from left to right edge (or row from top to bottom)' } : {}),
      ...(g?.step ? { step: g.step } : {}) };
  };
  return { lines, bands, get shown() { return shown; } };
})();
