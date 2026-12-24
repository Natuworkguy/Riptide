// ---------- Copy as CSS: a layer's look as the CSS a web page would use ----------
// Copy as CSS (the palette, or a layer's right-click menu) puts the picked layers' CSS on the clipboard, a block for
// each, at the playhead: place and size (from the frame or canvas they are on), turning, see-through, the fill as a
// colour or gradient, corners, the line as a border, shadows and glows, blurs and colour filters, the blend mode;
// text with its font, size, weight, line height, spacing, case, alignment and colour; and a frame's own fill,
// border, corners, clipping and auto layout as flexbox. What CSS cannot say (a pattern, a mesh, a 3D look) is left
// out with a note. Agents use layer_css.
const LayerCSS = (() => {
  const px = v => `${Math.round(v * 100) / 100}px`, n2 = v => Math.round(v * 100) / 100;
  const colour = v => { const c = resolveColor(v); return typeof c === 'string' ? (c.length === 9 && c.endsWith('ff') ? c.slice(0, 7) : c).toUpperCase() : c; };
  const rgba = (v, a) => { const c = resolveColor(v); if (typeof c !== 'string' || !/^#[0-9a-f]{6}/i.test(c)) return c; const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16), al = (c.length === 9 ? parseInt(c.slice(7, 9), 16) / 255 : 1) * a; return al >= .999 ? colour(c) : `rgba(${r}, ${g}, ${b}, ${n2(al)})`; };
  const VECTOR = new Set(['rect', 'ellipse', 'polygon', 'star', 'blob', 'path', 'arc', 'wave']);
  // the fill: one colour, or a linear, radial or round gradient through its stops
  function paint(o, notes) {
    const stops = [o.fill, ...MIDS.map(k => o[k]).filter(isColor), o.fill2].filter(Boolean).map(colour).join(', ');
    if (o.grad === 'linear' && isColor(o.fill2)) return `linear-gradient(${n2(((+o.gradAngle || 0) + 90) % 360)}deg, ${stops})`;
    if (o.grad === 'radial' && isColor(o.fill2)) return `radial-gradient(circle, ${stops})`;
    if (o.grad === 'conic' && isColor(o.fill2)) return `conic-gradient(from ${n2(((+o.gradAngle || 0) + 90) % 360)}deg, ${stops})`;
    if (o.grad && o.grad !== 'none') notes.push(`its ${o.grad} fill has no CSS of its own; the first colour is used`);
    return colour(o.fill);
  }
  // shadows and glows from Layer styles and the plain Shadow setting
  function shadows(o, text) {
    const out = [], ang = a => (+a || 0) * Math.PI / 180;
    if (+o.dsOpacity > 0) { const d = +o.dsDist || 0; out.push(`${px(-Math.cos(ang(o.dsAngle)) * d)} ${px(Math.sin(ang(o.dsAngle)) * d)} ${px(+o.dsSize || 0)} ${rgba(o.dsColor, o.dsOpacity / 100)}`); }
    if (+o.ogOpacity > 0) out.push(`0 0 ${px(+o.ogSize || 0)} ${rgba(o.ogColor, o.ogOpacity / 100)}`);
    if (+o.shadow > 0) out.push(`0 ${px(o.shadow / 3)} ${px(o.shadow)} rgba(0, 0, 0, 0.45)`);
    if (!text && +o.isOpacity > 0) { const d = +o.isDist || 0; out.push(`inset ${px(-Math.cos(ang(o.isAngle)) * d)} ${px(Math.sin(ang(o.isAngle)) * d)} ${px(+o.isSize || 0)} ${rgba(o.isColor, o.isOpacity / 100)}`); }
    if (!text && +o.igOpacity > 0) out.push(`inset 0 0 ${px(+o.igSize || 0)} ${rgba(o.igColor, o.igOpacity / 100)}`);
    if (!text && +o.olWidth > 0) out.push(`0 0 0 ${px(+o.olWidth)} ${colour(o.olColor)}`);
    return out.join(', ');
  }
  function cssOf(L, t = time) {
    const o = state(L, t), b = bounds(L, t), w = Math.abs(b.w), h = Math.abs(b.h), G = groupOf(L), lines = [], notes = [], add = (k, v) => { if (v != null && v !== '') lines.push(`${k}: ${v};`); };
    // where it is: from the top left of the frame or group it is in, or of the canvas
    let x0 = o.x - w / 2, y0 = o.y - h / 2; if (G) { const gb = bounds(G, t), go = state(G, t); x0 -= go.x - Math.abs(gb.w) / 2; y0 -= go.y - Math.abs(gb.h) / 2; }
    add('position', 'absolute'); add('left', px(x0)); add('top', px(y0));
    if (L.type !== 'text' || +o.wrapW > 0) add('width', px(w)); if (L.type !== 'text') add('height', px(h));
    const tr = []; if (+o.rotation) tr.push(`rotate(${n2(+o.rotation)}deg)`); const sx = (o.scale ?? 1) * (o.sx ?? 1), sy = (o.scale ?? 1) * (o.sy ?? 1); if (sx !== 1 || sy !== 1) tr.push(sx === sy ? `scale(${n2(sx)})` : `scale(${n2(sx)}, ${n2(sy)})`);
    if (tr.length) add('transform', tr.join(' '));
    if ((o.opacity ?? 1) < 1) add('opacity', n2(o.opacity));
    if (L.type === 'text') {
      const fam = typeof Fonts !== 'undefined' && Fonts.stack ? Fonts.stack(o.font) : `'${o.font}'`;
      add('font-family', fam); add('font-size', px(+o.size)); add('font-weight', Math.round(+o.weight || 400)); if (o.italic) add('font-style', 'italic');
      if (o.fstretch && o.fstretch !== 'normal') add('font-stretch', o.fstretch);
      add('line-height', `${n2((o.lineh ?? 110) / 100)}`); if (+o.spacing) add('letter-spacing', px(+o.spacing));
      add('white-space', +o.wrapW > 0 ? 'pre-wrap' : 'pre'); if (typeof Columns !== 'undefined' && Columns.on(o)) { add('column-count', Columns.count(o)); add('column-gap', Math.round(Math.max(0, +o.colGap || 0) * 100) / 100 + 'px'); } if (typeof Tabs !== 'undefined' && Tabs.on(o)) add('tab-size', Math.round(Tabs.every(o) * 100) / 100 + 'px'); add('text-align', o.align || 'center'); const tc = { upper: 'uppercase', lower: 'lowercase', title: 'capitalize' }[o.tcase]; if (tc) add('text-transform', tc); if (o.tcase === 'small') add('font-variant', 'small-caps');
      if (+o.paraGap > 0) notes.push(`paragraphs have ${px(+o.paraGap)} between them (margin-bottom on each)`);
      const fill = paint(o, notes); if (fill.includes('gradient')) { add('background', fill); add('-webkit-background-clip', 'text'); add('background-clip', 'text'); add('color', 'transparent'); } else add('color', fill);
      if (+o.strokeWidth > 0) add('-webkit-text-stroke', `${px(+o.strokeWidth)} ${colour(o.stroke)}`);
      const sh = shadows(o, true); if (sh) add('text-shadow', sh);
      if (o.marks?.length) notes.push('styled words go in their own spans');
    } else if (L.type === 'group') {
      if (o.frame) { if ((o.fopacity ?? 100) > 0 && isColor(o.ffill)) add('background', rgba(o.ffill, (o.fopacity ?? 100) / 100)); if (isColor(o.fstroke)) add('border', `1px solid ${colour(o.fstroke)}`);
        if (+o.fradius) add('border-radius', px(+o.fradius)); if (o.clip) add('overflow', 'hidden'); }
      if (o.layout && o.layout !== 'none') { add('display', 'flex'); add('flex-direction', o.layout === 'col' ? 'column' : 'row'); if (o.layout === 'wrap') add('flex-wrap', 'wrap');
        add('gap', px(+o.gap || 0)); if (+o.pad) add('padding', px(+o.pad)); add('align-items', { start: 'flex-start', center: 'center', end: 'flex-end' }[o.alignItems || 'start']); }
      const sh = shadows(o, false); if (sh) add('box-shadow', sh);
    } else {
      if (VECTOR.has(L.type) && (L.type !== 'path' || o.pfill)) add('background', paint(o, notes));
      if (L.type === 'ellipse') add('border-radius', '50%'); else if (L.type === 'rect' || L.type === 'image' || L.type === 'video') { const r = typeof Corners !== 'undefined' ? Corners.of(o, Math.abs(+o.w), Math.abs(+o.h)) : +o.radius; if (Array.isArray(r)) add('border-radius', r.map(px).join(' ')); else if (+r) add('border-radius', px(+r)); }
      if (+o.strokeWidth > 0 && isColor(o.stroke)) { add('border', `${px(+o.strokeWidth)} ${o.dashKind === 'dot' ? 'dotted' : o.dashKind ? 'dashed' : 'solid'} ${colour(o.stroke)}`); if (o.salign === 'in') add('box-sizing', 'border-box'); }
      if (['polygon', 'star', 'blob', 'path', 'arc', 'wave'].includes(L.type)) notes.push(`a ${L.type === 'path' ? 'drawn shape' : L.type} is not a box: use its SVG (Copy as SVG) for the outline`);
      if (L.type === 'image' || L.type === 'video') { add('object-fit', 'cover'); notes.push(`the ${L.type === 'image' ? 'picture' : 'video'} itself goes in an ${L.type === 'image' ? 'img' : 'video'} element`); }
      const sh = shadows(o, false); if (sh) add('box-shadow', sh);
    }
    const f = filterOf(o).split(/ (?=\w+\()/).filter(s => s && !s.startsWith('url(')).join(' '); if (f) add('filter', f);
    if (L.blend && L.blend !== 'source-over') add('mix-blend-mode', L.blend);
    if (typeof R3D !== 'undefined' && R3D.is3d?.(L)) notes.push('its 3D turn is not in this CSS');
    return `/* ${String(L.name).replace(/\*\//g, '* /')} */\n${lines.join('\n')}${notes.length ? '\n' + notes.map(s => `/* ${s} */`).join('\n') : ''}`;
  }
  async function copy(ls) {
    if (!ls.length) return status('Pick the layers to copy as CSS');
    const css = ls.map(L => cssOf(L)).join('\n\n');
    try { await navigator.clipboard.writeText(css); status(`Copied ${ls.length === 1 ? ls[0].name : ls.length + ' layers'} as CSS`); } catch { status('The clipboard is closed to this page'); }
    return css;
  }
  document.addEventListener('DOMContentLoaded', () => {
    COMMANDS.push({ group: 'Edit', label: 'Copy as CSS (the picked layers)', keys: [], run: () => copy(selLayers()) });
    (window.LAYER_MENU ||= []).push(L => [{ label: 'Copy as CSS', act: () => copy(selIds().has(L.id) ? selLayers() : [L]) }]);
    Object.assign(LIVE.ops, {
      layer_css: a => { const find = v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v);
        const ls = (a.layers || []).map(v => { const L = find(v); if (!L) throw new Error(`No layer ${JSON.stringify(v)}`); return L; }), use = ls.length ? ls : selLayers();
        if (!use.length) throw new Error('Pick layers, or name them in layers'); const t = a.time != null ? +a.time : time;
        return { ok: true, css: use.map(L => cssOf(L, t)).join('\n\n') }; },
    });
  });
  return { cssOf, copy };
})();
