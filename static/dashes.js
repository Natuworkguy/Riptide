// Dashes and line ends: any shape's line dashed, dotted or dash-and-dot, and a drawn line, an arc or a wave ending
// in an arrow, a triangle, a circle, a square, a diamond or a bar, at either end or both. Dashes in a shape's panel
// (Dashes and ends) picks the kind; Dash and Gap are their lengths as seen (0 sets them from the line's width), and
// Dash shift slides the dashes along the line, so keying it makes them march. Start and End pick the ends and End
// size % scales them. A line drawn on over time carries its end on the pen's tip. Kept in SVG and slide decks, and a
// deck's dashed lines and arrows come in as these. Agents use line_style.
const Dashes = (() => {
  const KINDS = [['', 'Solid'], ['dash', 'Dashed'], ['dot', 'Dotted'], ['dashdot', 'Dash and dot'], ['long', 'Long dashes']];
  const ENDS = [['', 'None'], ['arrow', 'Arrow'], ['triangle', 'Triangle'], ['circle', 'Circle'], ['square', 'Square'], ['diamond', 'Diamond'], ['bar', 'Bar']];
  const DASHED = ['rect', 'ellipse', 'star', 'polygon', 'arc', 'wave', 'path', 'blob'], ENDED = new Set(['arc', 'wave', 'path']);
  const DKEYS = ['dashKind', 'dash', 'dashGap', 'dashShift'], EKEYS = ['endStart', 'endEnd', 'endSize'];
  Object.assign(DEFAULTS, { dashKind: '', dash: 0, dashGap: 0, dashShift: 0, endStart: '', endEnd: '', endSize: 100 });
  Object.assign(LABEL, { dashKind: 'Dashes', dash: 'Dash', dashGap: 'Gap', dashShift: 'Dash shift', endStart: 'Start', endEnd: 'End', endSize: 'End size %' });
  FRAME_CHOICES.dashKind = KINDS; FRAME_CHOICES.endStart = ENDS; FRAME_CHOICES.endEnd = ENDS;
  for (const k of ['dash', 'dashGap', 'dashShift', 'endSize']) if (!ANIM.includes(k)) ANIM.push(k);
  for (const t of DASHED) { const P = PROPS[t]; if (!P || P.includes('dashKind')) continue; P.splice(P.indexOf('strokeWidth') + 1 + (P[P.indexOf('strokeWidth') + 1] === 'wprof' ? 1 : 0), 0, ...DKEYS, ...(ENDED.has(t) ? EKEYS : [])); }
  { const at = GROUPS.findIndex(g => g[0] === 'Style'); GROUPS.splice(at + 1, 0, ['Dashes and ends', [...DKEYS, ...EKEYS]]); }
  window.PROP_SHOW = window.PROP_SHOW || {};
  for (const k of ['dash', 'dashGap', 'dashShift']) PROP_SHOW[k] = (L, o) => !!o.dashKind && !(k === 'dash' && o.dashKind === 'dot');
  PROP_SHOW.endSize = (L, o) => !!(o.endStart || o.endEnd);

  const sw = o => Math.max(.5, +o.strokeWidth || 0);
  const on = o => !!o.dashKind && +o.strokeWidth > 0;
  const ends = (L, o) => ENDED.has(L?.type ?? 'path') && +o.strokeWidth > 0 && !!(o.endStart || o.endEnd);
  const wants = (L, o) => DASHED.includes(L.type) && (on(o) || ends(L, o));
  // the dash pattern as the canvas wants it, in layer pixels: Dash and Gap are what is seen, so round or square line
  // ends (which reach half the width past each dash) are taken off the dash and put on the gap
  const roundish = o => !!o.dashKind && (o.dashKind === 'dot' || o.dashKind === 'dashdot');
  // the dash and gap as seen
  const sizes = o => { const w = sw(o); return { w, d: +o.dash > 0 ? +o.dash : o.dashKind === 'long' ? w * 8 : w * 3, g: +o.dashGap > 0 ? +o.dashGap : o.dashKind === 'long' ? w * 3 : w * 2 }; };
  function pattern(o, cap) {
    if (!on(o)) return null; const { w, d, g } = sizes(o), capped = roundish(o) || (cap || 'round') !== 'butt', c = capped ? w : 0;
    const D = Math.max(0, d - c), G = g + c;
    if (o.dashKind === 'dot') return [0, Math.max(.5, g + w)];
    if (o.dashKind === 'dashdot') return [D, G, 0, G];
    return [D, G];
  }
  const capOf = (o, cap) => roundish(o) ? 'round' : cap;
  // the pattern laid along a line `len` long, showing only a to b of it (a line drawn on or cut short at an end), the
  // dashes as far along as Dash shift sets: a dash list and an offset for the canvas or SVG. Null when nothing shows.
  function laid(len, a, b, pat, shift) {
    a = Math.max(0, a); b = Math.min(len, b); if (b - a <= 1e-6) return null;
    const big = len * 2 + 10;
    if (!pat) return { list: [b - a, big], offset: -a };
    const P = pat.reduce((s, v) => s + v, 0); if (!(P > 0)) return { list: [b - a, big], offset: -a };
    let pos = (((a - shift) % P) + P) % P, i = 0;
    while (pos > pat[i] || (pos === pat[i] && pat[i] > 0)) { pos -= pat[i]; i = (i + 1) % pat.length; }
    const pieces = []; let x = a, left = pat[i] - pos;
    while (x < b - 1e-9 && pieces.length < 8000) { const l = Math.min(left, b - x); pieces.push([i % 2 === 0, l]); x += l; i = (i + 1) % pat.length; left = pat[i]; if (left === 0 && i % 2 === 0 && x >= b - 1e-9) pieces.push([true, 0]); }
    let start = a; while (pieces.length && !pieces[0][0]) start += pieces.shift()[1];
    if (!pieces.length) return null;
    const list = []; for (const [isOn, l] of pieces) { const want = list.length % 2 === 0; if (isOn === want) list.push(l); else list[list.length - 1] += l; }
    if (list.length % 2 === 0) list[list.length - 1] += big; else list.push(big);
    return { list, offset: -start };
  }
  // how far a line is cut short where an end sits, so it does not poke out past a triangle's or an arrow's tip
  function trim(o, kind) { const w = sw(o), k = Math.max(.1, (+o.endSize || 100) / 100);
    return kind === 'triangle' ? Math.max(8, w * 3.5) * k * .8 : kind === 'arrow' ? w * .5 : 0; }
  // an end at (x, y) pointing along (ux, uy): what is filled and what is stroked, as SVG path text in layer pixels
  const f = v => Math.round(v * 100) / 100;
  function headD(o, kind, x, y, ux, uy) {
    const w = sw(o), k = Math.max(.1, (+o.endSize || 100) / 100), nx = -uy, ny = ux, P = (a, b) => `${f(x + ux * a + nx * b)} ${f(y + uy * a + ny * b)}`;
    if (kind === 'arrow') { const L = Math.max(6, w * 3.2) * k, c = Math.cos(.5), s = Math.sin(.5); return { stroke: `M${P(-L * c, L * s)} L${P(0, 0)} L${P(-L * c, -L * s)}` }; }
    if (kind === 'triangle') { const L = Math.max(8, w * 3.5) * k, W = L * .62; return { fill: `M${P(0, 0)} L${P(-L, W)} L${P(-L, -W)} Z` }; }
    if (kind === 'circle') { const r = Math.max(4, w * 1.7) * k; return { fill: `M${P(r, 0)} A${f(r)} ${f(r)} 0 1 1 ${P(-r, 0)} A${f(r)} ${f(r)} 0 1 1 ${P(r, 0)} Z` }; }
    if (kind === 'square') { const s = Math.max(6, w * 3) * k / 2; return { fill: `M${P(s, s)} L${P(-s, s)} L${P(-s, -s)} L${P(s, -s)} Z` }; }
    if (kind === 'diamond') { const L = Math.max(8, w * 4) * k / 2, W = L * .7; return { fill: `M${P(L, 0)} L${P(0, W)} L${P(-L, 0)} L${P(0, -W)} Z` }; }
    if (kind === 'bar') { const L = Math.max(8, w * 4) * k / 2; return { stroke: `M${P(0, L)} L${P(0, -L)}` }; }
    return {};
  }
  function drawHeads(c, o, list) {
    if (!list.length) return; c.save(); c.setLineDash([]); c.shadowColor = 'transparent';
    // in the line's colour: where a line in two colours (strokegrad.js) is at that end, or its gradient across the box
    const G = typeof StrokeGrad !== 'undefined' && StrokeGrad.on(o), across = G && list.some(h => h.at == null) ? StrokeGrad.style(c, o, Math.abs(o.w), Math.abs(o.h)) : null;
    c.lineWidth = sw(o); c.lineJoin = 'round'; c.lineCap = 'round';
    for (const h of list) { const col = G ? (h.at != null && o.sgrad === 'along' ? StrokeGrad.at(o, h.at) : across || o.stroke) : o.stroke; c.fillStyle = col; c.strokeStyle = col;
      const d = headD(o, h.kind, h.x, h.y, h.ux, h.uy); try { if (d.fill) c.fill(new Path2D(d.fill)); if (d.stroke) c.stroke(new Path2D(d.stroke)); } catch (_) { } }
    c.restore();
  }
  // points along a path's text, by length (an SVG path element measures it)
  const EL = new Map();
  function measurer(d) { let el = EL.get(d); if (!el) { el = document.createElementNS('http://www.w3.org/2000/svg', 'path'); el.setAttribute('d', d); el._len = el.getTotalLength(); EL.set(d, el); if (EL.size > 300) EL.delete(EL.keys().next().value); } return el; }
  // where an end sits u of the way along, and which way the line runs there
  function along(d, u, map = (x, y) => [x, y]) {
    const el = measurer(d), len = el._len || 0, at = Math.max(0, Math.min(len, len * u)), h = Math.max(.01, Math.min(len / 50, 1.5));
    const p = el.getPointAtLength(at), a = el.getPointAtLength(Math.max(0, at - h)), b = el.getPointAtLength(Math.min(len, at + h));
    const [x, y] = map(p.x, p.y), [ax, ay] = map(a.x, a.y), [bx, by] = map(b.x, b.y), dx = bx - ax, dy = by - ay, n = Math.hypot(dx, dy) || 1;
    return { x, y, ux: dx / n, uy: dy / n };
  }
  const closed = d => /z\s*$/i.test(String(d).trim());
  // a drawn line's strokes: which one carries the start end and which the end, at what share of each the pen is (the
  // line drawn on and erased over time, as drawPath works it out)
  function tips(o, strokes, r, e) {
    const total = strokes.reduce((n, s) => n + s.len, 0) || 1; let at = 0, first = null, last = null;
    strokes.forEach((s, i) => { const from = at / total, to = (at + s.len) / total; at += s.len;
      const sr = Math.max(0, Math.min(1, (r - from) / (to - from || 1))), se = Math.max(0, Math.min(1, (e - from) / (to - from || 1)));
      if (sr > se) { if (!first) first = { i, u: se }; last = { i, u: sr }; } });
    return { first, last };
  }

  // ----- a drawn line (drawPath): the dashes of stroke i, and the ends after -----
  // k is layer pixels per unit of the drawing; returns false when nothing of the stroke shows
  function span(c, o, s, i, se, sr, k, T) {
    const tS = T?.first?.i === i && o.endStart && !closed(s.d) ? trim(o, o.endStart) / k : 0, tE = T?.last?.i === i && o.endEnd && !closed(s.d) ? trim(o, o.endEnd) / k : 0;
    const pat = pattern(o, o.cap); if (pat) c.lineCap = capOf(o, o.cap || 'round');
    if (!pat && !tS && !tE) { if (sr < 1 || se > 0) strokeSpan(c, s.len, se, sr); else { c.setLineDash([]); c.lineDashOffset = 0; } return true; }
    const q = laid(s.len, s.len * se + tS, s.len * sr - tE, pat && pat.map(v => v / k), (+o.dashShift || 0) / k);
    if (!q) return false; c.setLineDash(q.list); c.lineDashOffset = q.offset; return true;
  }
  function pathHeads(c, o, strokes, T, map) {
    const out = [], total = strokes.reduce((n, s) => n + s.len, 0) || 1, share = q => (strokes.slice(0, q.i).reduce((n, s) => n + s.len, 0) + strokes[q.i].len * q.u) / total;
    if (o.endStart && T.first && !closed(strokes[T.first.i].d)) { const a = along(strokes[T.first.i].d, T.first.u, map); out.push({ kind: o.endStart, x: a.x, y: a.y, ux: -a.ux, uy: -a.uy, at: share(T.first) }); }
    if (o.endEnd && T.last && !closed(strokes[T.last.i].d)) { const a = along(strokes[T.last.i].d, T.last.u, map); out.push({ kind: o.endEnd, ...a, at: share(T.last) }); }
    drawHeads(c, o, out);
  }
  // ----- an arc or a wave, and closed shapes -----
  function lineD(L, o) {
    const w = o.w, h = o.h;
    if (L.type === 'wave') { const X = x => f((x - 16) / 20 * w), Y = y => f((y - 18.5) / 10 * h);
      return `M${X(6)} ${Y(18.5)} C${X(8.6)} ${Y(13.5)} ${X(10.4)} ${Y(13.5)} ${X(12.6)} ${Y(18.5)} C${X(14.8)} ${Y(23.5)} ${X(16.6)} ${Y(23.5)} ${X(19.2)} ${Y(18.5)} C${X(21.8)} ${Y(13.5)} ${X(23.2)} ${Y(13.5)} ${X(26)} ${Y(18.5)}`; }
    if (L.type === 'arc') { const sw0 = Math.max(0, Math.min(360, o.sweep)) * Math.PI / 180, from = sw0 * Math.max(0, Math.min(1, +o.erase || 0)), a0 = -Math.PI / 2 + from, a1 = -Math.PI / 2 + sw0;
      if (a1 - a0 <= 1e-6) return null; const rx = Math.abs(w / 2), ry = Math.abs(h / 2), pt = a => `${f(rx * Math.cos(a))} ${f(ry * Math.sin(a))}`;
      if (a1 - a0 >= Math.PI * 2 - 1e-4) { const m = a0 + Math.PI; return `M${pt(a0)} A${f(rx)} ${f(ry)} 0 0 1 ${pt(m)} A${f(rx)} ${f(ry)} 0 0 1 ${pt(a0)}`; }
      return `M${pt(a0)} A${f(rx)} ${f(ry)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(a1)}`; }
    return null;
  }
  const fullArc = (L, o) => L.type === 'arc' && Math.max(0, Math.min(360, o.sweep)) * (1 - Math.max(0, Math.min(1, +o.erase || 0))) >= 359.99;
  // stroke the shape drawContent has just traced (closed shapes), or its own line (an arc, a wave), dashed and ended
  function strokeShape(c, L, o) {
    if (L.type === 'arc' || L.type === 'wave') {
      const d = lineD(L, o); if (!d) return; const el = measurer(d), len = el._len || 0, P = new Path2D(d);
      const r = L.type === 'wave' ? Math.max(0, Math.min(1, o.reveal)) : 1, e = L.type === 'wave' ? Math.max(0, Math.min(r, +o.erase || 0)) : 0;
      const open = !fullArc(L, o), tS = open && o.endStart ? trim(o, o.endStart) : 0, tE = open && o.endEnd ? trim(o, o.endEnd) : 0, pat = pattern(o, 'round');
      if (pat) c.lineCap = capOf(o, 'round');
      const q = laid(len, len * e + tS, len * r - tE, pat, +o.dashShift || 0);
      if (q) { c.setLineDash(q.list); c.lineDashOffset = q.offset; if (typeof StrokeGrad !== 'undefined' && StrokeGrad.along(L, o)) StrokeGrad.strokeAlong(c, o, d, len, 0, 1); else c.stroke(P); }
      c.setLineDash([]); c.lineDashOffset = 0;
      if (open && r > e) { const out = [];
        if (o.endStart) { const a = along(d, e); out.push({ kind: o.endStart, x: a.x, y: a.y, ux: -a.ux, uy: -a.uy, at: e }); }
        if (o.endEnd) { const a = along(d, r); out.push({ kind: o.endEnd, ...a, at: r }); }
        drawHeads(c, o, out); }
      return;
    }
    const pat = pattern(o, 'round'); if (pat) { c.lineCap = capOf(o, 'round'); c.setLineDash(pat); c.lineDashOffset = -(+o.dashShift || 0); }
    c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
  }

  // ----- SVG: the dash list on the line, and the ends as their own shapes -----
  // d and k as the layer's SVG path has them (k: layer pixels per unit of its drawing)
  function svgDash(o, d, k = 1, cap = 'round', ended = false, L = null) {
    const pat = pattern(o, cap), open = ended && !closed(d) && !(L && fullArc(L, o));
    const tS = open && o.endStart ? trim(o, o.endStart) / k : 0, tE = open && o.endEnd ? trim(o, o.endEnd) / k : 0;
    if (!pat && !tS && !tE) return '';
    if (!tS && !tE && pat && !ended) return ` stroke-dasharray="${pat.map(v => f(v / k)).join(' ')}" stroke-dashoffset="${f(-(+o.dashShift || 0) / k)}"`;
    // a drawn line with several strokes is dashed stroke by stroke in the editor; SVG lays one list over the whole
    const len = measurer(d)._len || 0, q = laid(len, tS, len - tE, pat && pat.map(v => v / k), (+o.dashShift || 0) / k);
    return q ? ` stroke-dasharray="${q.list.map(f).join(' ')}" stroke-dashoffset="${f(q.offset)}"` : ' stroke-opacity="0"';
  }
  // the ends of the whole line, drawn on all the way, in the layer's own pixels: [{kind, x, y, ux, uy}]
  function headList(L, o, map) {
    if (!ends(L, o)) return []; const d = L.type === 'path' ? null : lineD(L, o), list = [];
    if (L.type === 'path') { const strokes = strokesOf(o.pathd); if (!strokes?.length) return []; const T = tips(o, strokes, 1, 0);
      map ||= (() => { const [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh; return (x, y) => [(x - vx) * kx - o.w / 2, (y - vy) * ky - o.h / 2]; })();
      if (o.endStart && T.first && !closed(strokes[T.first.i].d)) { const a = along(strokes[T.first.i].d, 0, map); list.push({ kind: o.endStart, x: a.x, y: a.y, ux: -a.ux, uy: -a.uy }); }
      if (o.endEnd && T.last && !closed(strokes[T.last.i].d)) list.push({ kind: o.endEnd, ...along(strokes[T.last.i].d, 1, map) }); }
    else if (d && !fullArc(L, o)) { if (o.endStart) { const a = along(d, 0); list.push({ kind: o.endStart, x: a.x, y: a.y, ux: -a.ux, uy: -a.uy }); } if (o.endEnd) list.push({ kind: o.endEnd, ...along(d, 1) }); }
    return list;
  }
  // an end as outlines: shapes to fill and lines to stroke, as point lists in the layer's own pixels
  function headPolys(o, h) {
    const d = headD(o, h.kind, h.x, h.y, h.ux, h.uy), out = { fill: [], stroke: [] }, w = sw(o), k = Math.max(.1, (+o.endSize || 100) / 100);
    if (h.kind === 'circle') { const r = Math.max(4, w * 1.7) * k, pts = []; for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; pts.push([h.x + Math.cos(a) * r, h.y + Math.sin(a) * r]); } out.fill.push(pts); return out; }
    const nums = s => (String(s).match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || []).map(Number), pairs = s => { const v = nums(s), q = []; for (let i = 0; i + 1 < v.length; i += 2) q.push([v[i], v[i + 1]]); return q; };
    if (d.fill) out.fill.push(pairs(d.fill)); if (d.stroke) out.stroke.push(pairs(d.stroke));
    return out;
  }
  // the dashes laid along a line `len` long as the stretches that show, [from, to] each (a dot is a stretch of none)
  function intervals(len, a, b, pat, shift) {
    a = Math.max(0, a); b = Math.min(len, b); if (b - a <= 1e-9) return [];
    if (!pat) return [[a, b]];
    const P = pat.reduce((s2, v) => s2 + v, 0); if (!(P > 0)) return [[a, b]];
    let pos = (((a - shift) % P) + P) % P, i = 0; while (pos > pat[i] || (pos === pat[i] && pat[i] > 0)) { pos -= pat[i]; i = (i + 1) % pat.length; }
    const out = []; let x = a, left = pat[i] - pos;
    while (x <= b + 1e-9 && out.length < 20000) { const l = Math.min(left, b - x); if (i % 2 === 0) out.push([x, x + l]); x += l; if (x >= b - 1e-9 && i % 2 === 0 && l === left) { } i = (i + 1) % pat.length; left = pat[i]; if (x >= b - 1e-9 && !(left === 0 && i % 2 === 0)) break; }
    return out.filter(([p, q], j, A) => q >= p && (j === 0 || p > A[j - 1][0] + 1e-9 || q > p));
  }
  function svgHeads(L, o, tr, col, map) {
    const list = headList(L, o, map); if (!list.length) return '';
    return list.map(h => { const q = headD(o, h.kind, h.x, h.y, h.ux, h.uy);
      return (q.fill ? `<path transform="${tr}" d="${q.fill}" fill="${col}"/>` : '') + (q.stroke ? `<path transform="${tr}" d="${q.stroke}" fill="none" stroke="${col}" stroke-width="${f(sw(o))}" stroke-linecap="round" stroke-linejoin="round"/>` : ''); }).join('');
  }

  // ----- slide decks: DrawingML's dash list and arrow heads -----
  const DECK_END = { arrow: 'arrow', triangle: 'triangle', circle: 'oval', diamond: 'diamond' };
  // the lengths as seen, with flat ends on the dashes so every presentation app draws them alike (dots go square)
  const deckCap = o => on(o) ? 'flat' : null;
  function deckLine(o, L) {
    if (!on(o)) return ''; const { w, d, g } = sizes(o), list = o.dashKind === 'dot' ? [w, g] : o.dashKind === 'dashdot' ? [d, g, w, g] : [d, g], pairs = [];
    for (let i = 0; i < list.length; i += 2) pairs.push(`<a:ds d="${Math.max(1, Math.round(list[i] / w * 1e5))}" sp="${Math.max(1, Math.round(list[i + 1] / w * 1e5))}"/>`);
    return `<a:custDash>${pairs.join('')}</a:custDash>`;
  }
  function deckEnds(o, L) {
    if (!ends(L, o) || (L && fullArc(L, o))) return ''; const sz = (+o.endSize || 100) < 80 ? 'sm' : (+o.endSize || 100) < 140 ? 'med' : 'lg';
    return (DECK_END[o.endStart] ? `<a:headEnd type="${DECK_END[o.endStart]}" w="${sz}" len="${sz}"/>` : '') + (DECK_END[o.endEnd] ? `<a:tailEnd type="${DECK_END[o.endEnd]}" w="${sz}" len="${sz}"/>` : '');
  }
  // a deck's line settings as these: preset or own dash lists, and its head and tail ends
  const PRST = { dash: [4, 3], sysDash: [3, 1], lgDash: [8, 3], dot: [1, 3], sysDot: [1, 1], dashDot: [4, 3, 1, 3], sysDashDot: [3, 1, 1, 1], lgDashDot: [8, 3, 1, 3], lgDashDotDot: [8, 3, 1, 3, 1, 3], sysDashDotDot: [3, 1, 1, 1, 1, 1] };
  const FROM_DECK = { triangle: 'triangle', stealth: 'triangle', arrow: 'arrow', oval: 'circle', diamond: 'diamond' };
  function fromDeck(ln, w) {
    if (!ln) return {}; const out = {}, kid = (e, n) => e && [...e.children].find(c => c.localName === n), pd = kid(ln, 'prstDash'), cd = kid(ln, 'custDash');
    let list = null; if (pd && PRST[pd.getAttribute('val')]) list = PRST[pd.getAttribute('val')].map(v => v * w);
    else if (cd) { list = []; for (const ds of [...cd.children].filter(c => c.localName === 'ds')) list.push(+ds.getAttribute('d') / 1e5 * w, +ds.getAttribute('sp') / 1e5 * w); if (!list.length) list = null; }
    if (list) { const dotty = list[0] <= w * 1.01; Object.assign(out, list.length >= 4 ? { dashKind: 'dashdot' } : dotty ? { dashKind: 'dot' } : { dashKind: 'dash' });
      if (!dotty || list.length >= 4) out.dash = Math.round(list[0] * 100) / 100; out.dashGap = Math.round(list[1] * 100) / 100; }
    for (const [n, k] of [['headEnd', 'endStart'], ['tailEnd', 'endEnd']]) { const e = kid(ln, n), t = e?.getAttribute('type'); if (FROM_DECK[t]) { out[k] = FROM_DECK[t]; const s = e.getAttribute('len') || e.getAttribute('w'); if (s === 'sm') out.endSize = 70; if (s === 'lg') out.endSize = 150; } }
    return out;
  }

  // ----- the palette and agents -----
  function setStyle(L, a) {
    if (!PROPS[L.type]?.includes('stroke')) throw new Error(`"${L.name}" has no line`);
    if (['dashes', 'dash', 'gap', 'shift', 'march', 'start', 'end', 'end_size'].some(k => a[k] != null) && !DASHED.includes(L.type)) throw new Error(`"${L.name}" has no line to dash (rectangles, ellipses, polygons, stars, blobs, arcs, waves and drawn lines do)`);
    if (a.dashes != null) { const v = a.dashes === 'solid' ? '' : a.dashes; if (!KINDS.some(([k]) => k === v)) throw new Error('dashes: solid, dash, dot, dashdot or long'); L.p.dashKind = v; }
    for (const [k, p] of [['dash', 'dash'], ['gap', 'dashGap'], ['shift', 'dashShift'], ['end_size', 'endSize']]) if (a[k] != null) { const v = +a[k]; if (!Number.isFinite(v) || (k !== 'shift' && v < 0)) throw new Error(`${k} must be a number${k !== 'shift' ? ' 0 or more' : ''}`); L.p[p] = v; }
    for (const [k, p] of [['start', 'endStart'], ['end', 'endEnd']]) if (a[k] != null) { if (!ENDED.has(L.type)) throw new Error(`"${L.name}" is a closed shape: ends go on drawn lines, arcs and waves`);
      const v = a[k] === 'none' ? '' : a[k]; if (!ENDS.some(([e]) => e === v)) throw new Error(`${k}: none, arrow, triangle, circle, square, diamond or bar`); L.p[p] = v; }
    if (a.march != null) { const per = +a.march; if (!Number.isFinite(per)) throw new Error('march is pixels a second'); L.keys.dashShift = []; if (per) { setKey(L, 'dashShift', lin(L), 0, 'linear'); setKey(L, 'dashShift', lout(L), per * (lout(L) - lin(L)), 'linear'); } }
    if (!(+L.p.strokeWidth > 0)) L.p.strokeWidth = 4;
    const g = typeof StrokeGrad !== 'undefined' ? StrokeGrad.setStyle(L, a) : {};
    const sa = typeof StrokeAlign !== 'undefined' ? StrokeAlign.setStyle(L, a) : {};
    return { ...g, ...sa, dashes: L.p.dashKind || 'solid', dash: L.p.dash, gap: L.p.dashGap, start: L.p.endStart || 'none', end: L.p.endEnd || 'none', end_size: L.p.endSize };
  }
  document.addEventListener('DOMContentLoaded', () => {
    const find = a => { const L = a.layer != null ? S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) : selLayers()[0]; if (!L) throw new Error(a.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'No layer picked'); return L; };
    const pick = fn => () => { const ls = selLayers().filter(L => DASHED.includes(L.type)); if (!ls.length) return status('Pick a shape or a line'); for (const L of ls) fn(L); commit(); refresh(); };
    COMMANDS.push({ group: 'Layer', label: 'Dashed line', keys: [], run: pick(L => { L.p.dashKind = 'dash'; if (!(+L.p.strokeWidth > 0)) L.p.strokeWidth = 4; }) });
    COMMANDS.push({ group: 'Layer', label: 'Dotted line', keys: [], run: pick(L => { L.p.dashKind = 'dot'; if (!(+L.p.strokeWidth > 0)) L.p.strokeWidth = 4; }) });
    COMMANDS.push({ group: 'Layer', label: 'Arrow at the end of the line', keys: [], run: pick(L => { if (ENDED.has(L.type)) L.p.endEnd = 'triangle'; }) });
    Object.assign(LIVE.ops, { line_style: a => { const L = find(a), r = setStyle(L, a); commit(); refresh(); return { ok: true, layer: L.id, ...r }; } });
  });

  return { KINDS, ENDS, deckCap, headList, headPolys, intervals, sizes: o => sizes(o), roundish: o => roundish(o), on, ends, wants, pattern, laid, trim, headD, drawHeads, along, tips, span, pathHeads, strokeShape, lineD, svgDash, svgHeads, deckLine, deckEnds, fromDeck, setStyle };
})();
