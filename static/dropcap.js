// Drop caps: the first letter of a text drawn large, down through its first few lines, with the lines beside it
// moved over to make room, as an article or a chapter opens in a magazine or a book. Set Drop cap lines (2 to 8) on a
// wrapped text; Drop cap gap is the room after the letter. The big letter takes the text's own font, weight and
// colour (and a styled first letter's). SVG gets the text as a picture; decks too, as slides have no drop caps.
// Agents set dropN and dropGap with update_layer.
const DropCap = (() => {
  Object.assign(DEFAULTS, { dropN: 0, dropGap: 8 });
  Object.assign(LABEL, { dropN: 'Drop cap lines', dropGap: 'Drop cap gap' });
  if (PROPS.text && !PROPS.text.includes('dropN')) PROPS.text.splice(PROPS.text.indexOf('wrapW') + 1, 0, 'dropN', 'dropGap');
  for (const g of GROUPS) if (g[0] === 'Text' && !g[1].includes('dropN')) g[1].splice(g[1].indexOf('wrapW') + 1, 0, 'dropN', 'dropGap');
  window.PROP_SHOW = window.PROP_SHOW || {};
  PROP_SHOW.dropN = (L, o) => +o.wrapW > 0 && !o.words && (o.align === 'left' || o.align === 'justify');
  PROP_SHOW.dropGap = (L, o) => PROP_SHOW.dropN(L, o) && +o.dropN >= 2;
  const lines = o => Math.max(0, Math.min(8, Math.round(+o.dropN || 0)));
  const fits = o => lines(o) >= 2 && +o.wrapW > 0 && !o.words && !o.along && !(+o.wordGap > 0) && !(+o.cols > 1) && (o.align === 'left' || o.align === 'justify');

  // the text with its first letter taken out to be drawn big; the styled words shifted with it
  function apply(L, o) {
    if (L.type !== 'text' || !fits(o) || typeof o.text !== 'string' || (typeof editingId !== 'undefined' && editingId === L.id)) return o;
    // an opening quote or bracket goes down with the letter, as typesetters set it
    const m = /^\s*([\p{Pi}\p{Ps}"']*(?:\p{L}|\p{N}))/u.exec(o.text); if (!m) return o;
    const at = m.index + m[0].length - m[1].length, cut = at + m[1].length, ch = m[1];
    const mark = Array.isArray(o.marks) ? o.marks.find(k => k.a <= at && k.b >= cut) : null;
    const marks = Array.isArray(o.marks) ? o.marks.map(k => ({ ...k, a: k.a >= cut ? k.a - cut : Math.min(k.a, 0), b: k.b >= cut ? k.b - cut : 0 })).filter(k => k.b > k.a) : o.marks;
    const fields = Array.isArray(o._fields) ? o._fields.map(f => ({ ...f, a: Math.max(0, f.a - cut), b: Math.max(0, f.b - cut) })).filter(f => f.b > f.a) : o._fields;
    return { ...o, text: o.text.slice(cut), marks, _fields: fields, _drop: { ch: o.tcase === 'lower' ? ch.toLowerCase() : o.tcase === 'upper' || o.tcase === 'title' ? ch.toUpperCase() : ch, n: lines(o), mark } };
  }
  // the big letter's size, place and the room it takes, in the text's own space (the block's top at `top`)
  const MZ = document.createElement('canvas').getContext('2d');
  function geom(o) {
    const d = o._drop; if (!d) return null;
    const lh = lineH(o), size = +o.size || 16, n = d.n;
    setFont(MZ, { ...o, ...(d.mark || {}), size }); MZ.textBaseline = 'alphabetic';
    const hM = MZ.measureText('H'), capR = hM.actualBoundingBoxAscent / size || .7;
    // the first line's cap top to the n-th line's baseline: the letter's capital height
    MZ.textBaseline = 'middle'; const mid = MZ.measureText('H'), down = mid.actualBoundingBoxDescent, up = mid.actualBoundingBoxAscent;
    const span = (n - 1) * lh + up + down, S = span / capR;
    setFont(MZ, { ...o, ...(d.mark || {}), size: S }); MZ.textBaseline = 'alphabetic'; const cm = MZ.measureText(d.ch);
    const w = (cm.actualBoundingBoxRight ?? cm.width) + Math.max(0, +o.dropGap || 0), left = cm.actualBoundingBoxLeft || 0;
    return { S, w, left, up, down, lh, n, ink: cm };
  }
  // the room the letter takes, for the wrap (runaround.js) to set the lines beside
  function poly(o) {
    const g = geom(o); if (!g) return null; const W = +o.wrapW, x0 = -W / 2 - 1, x1 = -W / 2 + g.w;
    return top => { const y1 = top + g.n * g.lh - .5; return [[x0, top - 1], [x1, top - 1], [x1, y1], [x0, y1]]; };
  }
  // drawn after the lines, from the left of the block, its foot on the n-th line's baseline
  function draw(c, L, o, Y) {
    const g = geom(o); if (!g || !Y?.ys?.length) return;
    const d = o._drop, foot = Y.ys[0] + (g.n - 1) * g.lh + g.down;
    c.save(); setFont(c, { ...o, ...(d.mark || {}), size: g.S }); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    if (d.mark?.fill) c.fillStyle = d.mark.fill;
    const x = -(+o.wrapW) / 2 + g.left;
    if (o.strokeWidth > 0) c.strokeText(d.ch, x, foot); c.fillText(d.ch, x, foot); c.restore();
  }
  (window.TEXT_DRAWN ||= []).push(draw);
  return { apply, geom, poly, draw, fits };
})();
