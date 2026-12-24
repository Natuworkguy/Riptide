// Where a line sits: a shape's line On the edge (half in, half out, as it always was), Inside it or Outside it, as
// a design app's stroke alignment does. Inside keeps a shape's size the size it is set to, the way a card's border or
// a photo's frame is drawn; Outside leaves the whole shape showing. For rectangles, ellipses, polygons, stars, blobs,
// pictures, footage and closed drawn lines, with dashes and line gradients too. Kept in SVG, and slide decks take
// Inside (Outside goes to a deck as a picture). Agents use line_style with position.
const StrokeAlign = (() => {
  const KINDS = [['', 'On the edge'], ['in', 'Inside'], ['out', 'Outside']];
  const TYPES = ['rect', 'ellipse', 'star', 'polygon', 'blob', 'image', 'video', 'path'];
  Object.assign(DEFAULTS, { salign: '' }); LABEL.salign = 'Line sits'; FRAME_CHOICES.salign = KINDS;
  for (const t of TYPES) { const P = PROPS[t]; if (!P || P.includes('salign') || !P.includes('strokeWidth')) continue; let at = P.indexOf('strokeWidth') + 1; if (P[at] === 'wprof') at++; P.splice(at, 0, 'salign'); }
  for (const g of GROUPS) if (g[0] === 'Style' && g[1].includes('strokeWidth') && !g[1].includes('salign')) { let at = g[1].indexOf('strokeWidth') + 1; if (g[1][at] === 'wprof') at++; g[1].splice(at, 0, 'salign'); }
  const closed = d => { const s = String(d || '').trim(); return !!s && s.split(/(?=[Mm])/).filter(x => x.trim()).every(x => /[zZ]\s*$/.test(x)); };
  window.PROP_SHOW = window.PROP_SHOW || {};
  PROP_SHOW.salign = (L, o) => +o.strokeWidth > 0 && (L.type !== 'path' || closed(o.pathd));
  const on = (L, o) => (o.salign === 'in' || o.salign === 'out') && +o.strokeWidth > 0 && TYPES.includes(L?.type) && (L.type !== 'path' || (closed(o.pathd) && !(+o.ink > 0) && !(+o.marker > 0) && !(typeof Widths !== 'undefined' && Widths.on(o))));
  // the shape's outline as a path of its own (the canvas keeps its traced path for the stroke)
  function outline(L, o) { const P = new Path2D(); P.beginPath = () => {}; try { shapePath(P, L, o); return P; } catch (_) { return null; } }
  // the line twice as wide, cut to inside or outside the outline P (in the space the line is drawn in)
  function clipTo(c, o, P, rule = 'nonzero') {
    if (o.salign === 'in') c.clip(P, rule);
    else { const Q = new Path2D(); Q.rect(-1e6, -1e6, 2e6, 2e6); Q.addPath(P); c.clip(Q, 'evenodd'); }
  }
  function stroke(c, L, o, go) {
    const P = outline(L, o); if (!P) return go();
    c.save(); clipTo(c, o, P); c.lineWidth = o.strokeWidth * 2; go(); c.restore();
  }
  // SVG: the fill and the line apart, the line cut by a clip path (inside) or a mask (outside), in local space
  let n = 0;
  function svg(o, d, defs, fillPart, strokePart, f = v => Math.round(v * 100) / 100) {
    const id = 'sa' + (++n) + Math.random().toString(36).slice(2, 6);
    defs.push(o.salign === 'in' ? `<clipPath id="${id}"><path d="${d}"/></clipPath>`
      : `<mask id="${id}" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000"><rect x="-100000" y="-100000" width="200000" height="200000" fill="white"/><path d="${d}" fill="black"/></mask>`);
    return fillPart + strokePart.replace('<path ', `<path ${o.salign === 'in' ? `clip-path="url(#${id})"` : `mask="url(#${id})"`} `);
  }
  function setStyle(L, a) {
    if (a.position == null) return {};
    const v = { edge: '', center: '', centre: '', inside: 'in', outside: 'out' }[a.position]; if (v == null) throw new Error('position: edge, inside or outside');
    if (!TYPES.includes(L.type)) throw new Error(`"${L.name}" has no outline for its line to sit inside or outside`);
    if (L.type === 'path' && !closed(L.p.pathd)) throw new Error(`"${L.name}" is an open line: inside and outside go on closed shapes`);
    L.p.salign = v; return { position: v === 'in' ? 'inside' : v === 'out' ? 'outside' : 'edge' };
  }
  return { KINDS, on, closed, outline, clipTo, stroke, svg, setStyle };
})();
