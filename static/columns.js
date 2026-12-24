// Columns: a text layer with a width (Wrap at) set in two or more columns, as a newsletter, a menu or a programme is.
// The words wrap to each column's width and the lines are shared out so the columns end as level as they can, left
// to right, with Column gap between them (keyable). Styled words, lists, tab stops, justified lines, paragraph gaps
// and letter motion all work in them; the edit box, SVG and CSS (column-count) keep them, and slide decks get the
// deck's own columns, both ways. Agents set cols and colGap with update_layer.
const Columns = (() => {
  Object.assign(DEFAULTS, { cols: 1, colGap: 32 });
  Object.assign(LABEL, { cols: 'Columns', colGap: 'Column gap' });
  if (!PROPS.text.includes('cols')) PROPS.text.splice(PROPS.text.indexOf('wrapW') + 1, 0, 'cols', 'colGap');
  for (const g of GROUPS) if (g[0] === 'Text' && !g[1].includes('cols')) g[1].splice(g[1].indexOf('wrapW') + 1, 0, 'cols', 'colGap');
  if (!ANIM.includes('colGap')) ANIM.push('colGap');
  window.PROP_SHOW = window.PROP_SHOW || {};
  // shown once the text wraps (columns need a width to share), the gap once there are columns
  PROP_SHOW.cols = (L, o) => +o.wrapW > 0 || +o.cols > 1;
  PROP_SHOW.colGap = (L, o) => +o.cols > 1;
  const count = o => Math.max(1, Math.min(12, Math.round(+o.cols || 1)));
  const on = o => count(o) > 1 && +o.wrapW > 0 && !o.words && !o.along;
  // the layer as one column of it: wrapped to a column's width, with the whole width kept aside
  function inner(o) {
    if (o._cols || !on(o)) return o;
    const n = count(o), gap = Math.max(0, +o.colGap || 0), W = +o.wrapW, cw = Math.max(10, (W - gap * (n - 1)) / n);
    return { ...o, wrapW: cw, _cols: { n, gap, w: W, cw } };
  }
  // the lines shared out: each one's height and the room after it, and the fewest columns no taller than `top`
  function share(hs, aft, top) {
    const col = []; let c = 0, y = 0;
    for (let i = 0; i < hs.length; i++) { if (y > 0 && y + hs[i] > top + .5) { c++; y = 0; } col.push([c, y]); y += hs[i] + aft[i]; }
    return { col, n: c + 1 };
  }
  // where each line sits, as lineYs gives it, and how far across its column is (ys.cx); columns start at the top
  function ys(o, lines) {
    const C = o._cols, lh = lineH(o), gap = +o.paraGap || 0, N = lines.length;
    const sc = typeof Marks !== 'undefined' && Marks.on(o) && (o.marks || []).some(m => +m.size > 0) ? (() => { const st = Marks.starts(lines); return lines.map((l, i) => Marks.lineScale(o, l, st[i])); })() : null;
    const soft = gap > 0 ? softEnds(o) : null, hs = lines.map((_, i) => lh * (sc ? sc[i] : 1)), aft = lines.map((_, i) => gap > 0 && i < N - 1 && !soft[i] ? gap : 0);
    const total = hs.reduce((a, b) => a + b, 0) + aft.reduce((a, b) => a + b, 0);
    // as level as they can be: the lowest column height that the lines fit in, found a little at a time
    let top = Math.max(total / C.n, ...hs), S2 = share(hs, aft, top); const step = Math.max(1, Math.min(...hs) / 8);
    for (let k = 0; S2.n > C.n && k < 4000; k++) { top += step; S2 = share(hs, aft, top); }
    const heights = new Array(C.n).fill(0); S2.col.forEach(([c, y], i) => { heights[c] = Math.max(heights[c], y + hs[i]); });
    const h = Math.max(lh, ...heights), out = S2.col.map(([c, y], i) => -h / 2 + y + hs[i] / 2), cx = S2.col.map(([c]) => -C.w / 2 + c * (C.cw + C.gap) + C.cw / 2);
    out.cx = cx; return { ys: out, h, sc, cx, w: C.w, col: S2.col.map(q => q[0]) };
  }
  return { on, count, inner, ys, share };
})();
