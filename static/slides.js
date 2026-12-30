// ---------- Slides out: frames as an editable .pptx deck ----------
// Export as slides (the palette or File) writes a .pptx, the slide deck the office's presentation apps open and
// edit: each frame on the canvas (or each frame picked) becomes a slide, in the PDF export's reading order; with no
// frames, the canvas at the playhead is one. Text stays text (its font, size, weight, colour, alignment, tracking
// and leading), rectangles, ellipses and drawn shapes stay shapes (fills, linear and radial gradients, outlines,
// see-through; an angular, diamond or mesh fill as a picture inside the shape), pictures stay pictures. Whatever a
// deck cannot hold as such (effects, styles, 3D, video, fluids) goes in as a picture of how it looks at the playhead,
// in its place. Agents use export_slides.
const Slides = (() => {
  const EMU = 9525;                        // one pixel at 96 a inch, in the deck's units
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const X = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const E = v => Math.round(v * EMU);
  const hex = c => { const s = resolveColor(c); const m = /^#?([0-9a-f]{6})/i.exec(s || ''); if (m) return m[1].toUpperCase();
    const x = document.createElement('canvas').getContext('2d'); x.fillStyle = s || '#000'; const v = x.fillStyle; return /^#/.test(v) ? v.slice(1).toUpperCase() : '000000'; };
  const alphaOf = c => { const s = String(resolveColor(c) || ''); const m = /^#?[0-9a-f]{6}([0-9a-f]{2})$/i.exec(s); if (m) return parseInt(m[1], 16) / 255; const q = /rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/.exec(s); return q ? +q[1] : 1; };
  const solid = (c, op = 1) => { const a = Math.max(0, Math.min(1, alphaOf(c) * op)); return `<a:solidFill><a:srgbClr val="${hex(c)}">${a < .999 ? `<a:alpha val="${Math.round(a * 1e5)}"/>` : ''}</a:srgbClr></a:solidFill>`; };
  // ----- where a layer is: its whole chain of groups, as one matrix to the canvas -----
  function chain(L, t) {
    const o = state(L, t); let m = new DOMMatrix().translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6);
    for (let G = groupOf(L); G; G = groupOf(G)) { const g = groupScale(G, t); m = new DOMMatrix().translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax || 0, -G.p.ay || 0).multiply(m); }
    return m;
  }
  // a box of w by h round the layer's own middle, as the deck places it: top left, size, turn and flips
  function place(M, w, h, ox, oy, k) {
    const sx = Math.hypot(M.a, M.b) || 1e-6, det = M.a * M.d - M.b * M.c, sy = det / sx, rot = Math.atan2(M.b, M.a) * 180 / Math.PI;
    const cw = Math.abs(w * sx) * k, ch = Math.abs(h * sy) * k, cx = (M.e - ox) * k, cy = (M.f - oy) * k;
    return { x: cx - cw / 2, y: cy - ch / 2, w: cw, h: ch, rot: ((rot % 360) + 360) % 360, flipV: sy < 0, scale: Math.sqrt(Math.abs(det)) };
  }
  const xfrm = (b, tag = 'a:xfrm') => `<${tag}${b.rot > .01 ? ` rot="${Math.round(b.rot * 6e4)}"` : ''}${b.flipV ? ' flipV="1"' : ''}><a:off x="${E(b.x)}" y="${E(b.y)}"/><a:ext cx="${Math.max(1, E(b.w))}" cy="${Math.max(1, E(b.h))}"/></${tag}>`;
  // ----- what can go in as itself -----
  // a layer goes in as itself only when nothing but these differs from a new layer's settings; any other setting
  // (an effect, a style, a crop, a reveal, a module's own) and it goes in as a picture of how it looks
  const SHAPES = new Set(['rect', 'ellipse', 'polygon', 'star', 'blob', 'path', 'text', 'image', 'arc', 'wave']);
  const SAFE = new Set(['marks', 'hyph', 'paraGap', 'tabs', 'tabW', 'cols', 'colGap', 'runaround', 'runGap', 'rEach', 'rTL', 'rTR', 'rBR', 'rBL', 'flowH', 'flowTo', 'flowFrom', 'list', 'listIndent', 'listStart', 'listMark', 'salign', 'sweep', 'sgrad', 'stroke2', 'sgradAngle', 'dashKind', 'dash', 'dashGap', 'endStart', 'endEnd', 'endSize', 'x', 'y', 'rotation', 'scale', 'sx', 'sy', 'opacity', 'w', 'h', 'radius', 'fill', 'fill2', 'grad', 'gradAngle', 'mid1', 'mid2', 'mid3',
    'stroke', 'strokeWidth', 'points', 'wobble', 'morph', 'seed', 'form', 'pathd', 'vb', 'pfill', 'text', 'font', 'size', 'weight', 'italic', 'align', 'tcase',
    'lineh', 'wrapW', 'spacing', 'asset', 'fit', 'fitPad', 'meshPts', 'meshFlow', 'meshSpeed', 'cap', 'join',
    'patKind', 'patAsset', 'patSize', 'patMark', 'patAngle', 'patX', 'patY', 'patScrollX', 'patScrollY']);
  const same = (a, b) => a === b || (a == null && b == null) || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));
  function plain(L, o, t) {
    // tab stops with leader dots: a deck's tab stops take none, so it goes in as it looks
    if (L.type === 'text' && typeof Tabs !== 'undefined' && Tabs.on(o) && Tabs.stops(o).some(q => q.lead)) return false;
    if (!SHAPES.has(L.type) || o.sgrad === 'along' || (o.salign === 'out' && +o.strokeWidth > 0) || maskOn(L) || L.pmask?.paint?.length || transitionAt(L, t) || R3D.wants(L) || L.mbend) return false;
    for (const k in L.p) if (!SAFE.has(k) && !same(L.p[k], DEFAULTS[k])) return false;
    for (const k in L.keys) if (L.keys[k]?.length && !SAFE.has(k)) return false;
    if (o.grad === 'linear' || o.grad === 'radial' || !o.grad || o.grad === 'none') return true;
    // a fill drawn as a picture goes inside a shape; words filled with one go in as a picture of them, as not every
    // presentation app can fill letters with a picture
    return L.type !== 'text' && (!!window.FILL_PICTURE?.[o.grad] || (typeof Gradients !== 'undefined' && (o.grad === 'mesh' || o.grad === 'conic' || o.grad === 'diamond')));
  }
  // a fill as the deck writes it: solid, linear or radial gradient, or a picture of the fill (the other kinds)
  function fill(o, w, h, media) {
    if (o.grad === 'linear' || o.grad === 'radial') {
      const stops = [o.fill, ...MIDS.map(k => o[k]).filter(v => isColor(resolveColor(v))), o.fill2];
      if (isColor(resolveColor(o.fill2))) return `<a:gradFill rotWithShape="1"><a:gsLst>${stops.map((c, i) => `<a:gs pos="${Math.round(i / (stops.length - 1) * 1e5)}"><a:srgbClr val="${hex(c)}"${alphaOf(c) < .999 ? `><a:alpha val="${Math.round(alphaOf(c) * 1e5)}"/></a:srgbClr>` : '/>'}</a:gs>`).join('')}</a:gsLst>${o.grad === 'linear' ? `<a:lin ang="${Math.round((((+o.gradAngle || 0) % 360) + 360) % 360 * 6e4)}" scaled="0"/>` : '<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>'}</a:gradFill>`;
    }
    const picOf = window.FILL_PICTURE?.[o.grad] || (typeof Gradients !== 'undefined' && (o.grad === 'mesh' || (['conic', 'diamond'].includes(o.grad) && isColor(resolveColor(o.fill2)))) ? Gradients.url : null);
    if (picOf) {
      const id = media(dataBytes(picOf(o, w, h)), 'png'); return `<a:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>`;
    }
    return isColor(resolveColor(o.fill)) ? solid(o.fill) : '<a:noFill/>';
  }
  // an outline, its ends and corners as the editor draws them: round unless a drawing brought in from a file says otherwise
  const CAP = { butt: 'flat', square: 'sq', round: 'rnd' }, JOIN = { miter: '<a:miter lim="800000"/>', bevel: '<a:bevel/>', round: '<a:round/>' };
  // dashes and ends (dashes.js) go in as the deck's own dash list and arrow heads
  const line = (o, k = 1, L = null) => +o.strokeWidth > 0 && isColor(resolveColor(o.stroke)) ? `<a:ln w="${E(+o.strokeWidth * k)}"${o.salign === 'in' && typeof StrokeAlign !== 'undefined' && StrokeAlign.on(L, o) ? ' algn="in"' : ''} cap="${(typeof Dashes !== 'undefined' && Dashes.deckCap(o)) || CAP[o.cap] || 'rnd'}">${typeof StrokeGrad !== 'undefined' && StrokeGrad.on(o) && o.sgrad !== 'along' ? fill({ fill: o.stroke, fill2: o.stroke2, grad: o.sgrad, gradAngle: +o.sgradAngle || 0 }, 1, 1, null) : solid(o.stroke)}${typeof Dashes !== 'undefined' ? Dashes.deckLine(o, L) : ''}${JOIN[o.join] || JOIN.round}${typeof Dashes !== 'undefined' ? Dashes.deckEnds(o, L) : ''}</a:ln>` : '<a:ln><a:noFill/></a:ln>';
  const dataBytes = url => { const b = atob(String(url).split(',')[1] || ''); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  // a shape's outline, as the editor draws it, written down by a pretend canvas, in the deck's own path terms
  function outline(L, o) {
    const cmds = [], k = 4 * (Math.SQRT2 - 1) / 3; let cx = 0, cy = 0;
    let fresh = true;
    const rec = { beginPath() { fresh = true; }, closePath() { cmds.push(['Z']); }, moveTo(x, y) { cmds.push(['M', x, y]); cx = x; cy = y; fresh = false; }, lineTo(x, y) { if (fresh) return this.moveTo(x, y); cmds.push(['L', x, y]); cx = x; cy = y; },
      bezierCurveTo(a, b, c, d, x, y) { cmds.push(['C', a, b, c, d, x, y]); cx = x; cy = y; },
      quadraticCurveTo(qx, qy, x, y) { cmds.push(['C', cx + 2 / 3 * (qx - cx), cy + 2 / 3 * (qy - cy), x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x, y]); cx = x; cy = y; },
      ellipse(x, y, rx, ry) { fresh = false; cmds.push(['M', x + rx, y], ['C', x + rx, y + k * ry, x + k * rx, y + ry, x, y + ry], ['C', x - k * rx, y + ry, x - rx, y + k * ry, x - rx, y], ['C', x - rx, y - k * ry, x - k * rx, y - ry, x, y - ry], ['C', x + k * rx, y - ry, x + rx, y - k * ry, x + rx, y], ['Z']); },
      arc(x, y, r) { this.ellipse(x, y, r, r); }, rect(x, y, w, h) { fresh = false; cmds.push(['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']); },
      roundRect(x, y, w, h, r) { if (Array.isArray(r) && typeof Corners !== 'undefined') { fresh = false; return Corners.path(this, x, y, w, h, r); } this.rect(x, y, w, h); } };
    if (L.type === 'path') { const [vx, vy, vw, vh] = viewBox(o.vb), sx = o.w / vw, sy = o.h / vh;
      for (const sub of Design.parse(o.pathd)) { const n = sub.nodes; if (!n.length) continue; const P = (x, y) => [(x - vx) * sx - o.w / 2, (y - vy) * sy - o.h / 2];
        cmds.push(['M', ...P(n[0][0], n[0][1])]);
        const seg = (a, b) => cmds.push(['C', ...P(a[4], a[5]), ...P(b[2], b[3]), ...P(b[0], b[1])]);
        for (let i = 1; i < n.length; i++) seg(n[i - 1], n[i]); if (sub.closed && n.length > 1) { seg(n[n.length - 1], n[0]); cmds.push(['Z']); } } }
    else if (L.type === 'arc') {
      // an arc as curves a quarter turn or less each, from the top round by Sweep
      const span = Math.max(0, Math.min(360, o.sweep)) * Math.PI / 180, rx = Math.abs(o.w / 2), ry = Math.abs(o.h / 2), n = Math.max(1, Math.ceil(span / (Math.PI / 2)));
      let a = -Math.PI / 2; const P = t => [rx * Math.cos(t), ry * Math.sin(t)]; cmds.push(['M', ...P(a)]);
      for (let i = 0; i < n; i++) { const b = a + span / n, q = 4 / 3 * Math.tan((b - a) / 4), [x0, y0] = P(a), [x3, y3] = P(b);
        cmds.push(['C', x0 - q * rx * Math.sin(a), y0 + q * ry * Math.cos(a), x3 + q * rx * Math.sin(b), y3 - q * ry * Math.cos(b), x3, y3]); a = b; } }
    else plainShape(rec, L, o);
    return cmds;
  }
  function custGeom(cmds, w, h) {
    const W = Math.max(1, Math.round(w * 100)), H = Math.max(1, Math.round(h * 100)), p = (x, y) => `<a:pt x="${Math.round((x + w / 2) * 100)}" y="${Math.round((y + h / 2) * 100)}"/>`;
    let body = '', open = false;
    for (const c of cmds) {
      if (c[0] === 'M') { if (open) body += '</a:path>'; body += `<a:path w="${W}" h="${H}"><a:moveTo>${p(c[1], c[2])}</a:moveTo>`; open = true; }
      else if (!open) continue;
      else if (c[0] === 'L') body += `<a:lnTo>${p(c[1], c[2])}</a:lnTo>`;
      else if (c[0] === 'C') body += `<a:cubicBezTo>${p(c[1], c[2])}${p(c[3], c[4])}${p(c[5], c[6])}</a:cubicBezTo>`;
      else if (c[0] === 'Z') body += '<a:close/>';
    }
    if (open) body += '</a:path>';
    return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst>${body}</a:pathLst></a:custGeom>`;
  }
  // ----- one layer, as slide XML -----
  // a table (table.js) as the deck's own table: its columns, rows, joined cells, fills, lines and words; turned, with
  // effects, or part way through growing in, it goes in as a picture. Its corners go in square.
  function tableXML(L, o, M, ox, oy, k, id, nm) {
    const Y = Table.layout(o), b = place(M, Y.W, Y.H, ox, oy, k), s = b.scale * k, lw = Math.max(0, +o.tlineW || 0), grid = o.tgrid || 'rows';
    // the box is where the layer's middle is: a table taller than its box hangs down from the box's top
    const top = place(M.translate(0, (Y.H - Math.abs(o.h)) / 2), Y.W, Y.H, ox, oy, k);
    const lnX = (tag, on) => on && lw > 0 ? `<a:${tag} w="${Math.max(1, Math.round(lw * s * EMU))}">${solid(o.tline)}</a:${tag}>` : `<a:${tag} w="0"><a:noFill/></a:${tag}>`;
    const sz = hd => Math.max(100, Math.round(Y.sz * s * 0.75 * 100)), font = X(o.font || 'Inter'), cover = new Map();
    for (const q of Y.cells) for (let r = q.r; r < q.r + q.rs; r++) for (let c = q.c; c < q.c + q.cs; c++) cover.set(`${r},${c}`, q);
    const band = o.tband ? o.tband : null, rows = Y.R.length;
    const tr = Y.R.map((row, r) => `<a:tr h="${E((Y.ys[r + 1] - Y.ys[r]) * s)}">${row.map((_, c) => {
      const q = cover.get(`${r},${c}`); if (!q) return '<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p/></a:txBody><a:tcPr/></a:tc>';
      if (q.r !== r || q.c !== c) return `<a:tc${q.r !== r ? ' vMerge="1"' : ''}${q.c !== c ? ' hMerge="1"' : ''}><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></a:txBody><a:tcPr/></a:tc>`;
      const hd = r < Y.head, num = o.tnum !== false && !hd && Table.NUM.test(String(q.text).trim()), al = num ? 'r' : o.talign === 'center' ? 'ctr' : o.talign === 'right' ? 'r' : 'l';
      const last = r + q.rs >= rows, lastC = c + q.cs >= Y.n;
      const sides = { lnL: grid === 'all' || (grid === 'outer' && c === 0), lnR: grid === 'all' || (grid === 'outer' && lastC), lnT: grid === 'all' || (grid === 'outer' && r === 0),
        lnB: grid === 'all' || (grid === 'rows' && !last) || (grid === 'header' && r + q.rs === Y.head) || (grid === 'outer' && last) };
      const fillC = hd ? o.theadFill : band && (r - Y.head) % 2 === 1 ? band : o.tfill;
      const paras = String(q.text).split('\n').map(line => `<a:p><a:pPr algn="${al}"/>${line ? `<a:r><a:rPr lang="en-US" sz="${sz(hd)}" b="${hd ? 1 : 0}" dirty="0">${solid(hd ? o.theadText : o.ttext)}<a:latin typeface="${font}"/><a:cs typeface="${font}"/></a:rPr><a:t>${X(line)}</a:t></a:r>` : ''}<a:endParaRPr lang="en-US" sz="${sz(hd)}"/></a:p>`).join('');
      const m = E(Y.pad * s);
      return `<a:tc${q.cs > 1 ? ` gridSpan="${q.cs}"` : ''}${q.rs > 1 ? ` rowSpan="${q.rs}"` : ''}><a:txBody><a:bodyPr/><a:lstStyle/>${paras}</a:txBody><a:tcPr marL="${m}" marR="${m}" marT="${m}" marB="${m}" anchor="ctr">${lnX('lnL', sides.lnL)}${lnX('lnR', sides.lnR)}${lnX('lnT', sides.lnT)}${lnX('lnB', sides.lnB)}${solid(fillC)}</a:tcPr></a:tc>`;
    }).join('')}</a:tr>`).join('');
    const cols = Y.xs.slice(1).map((x, i) => `<a:gridCol w="${E((x - Y.xs[i]) * s)}"/>`).join('');
    return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="${nm}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm(top, 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${Y.head ? ' firstRow="1"' : ''}${band ? ' bandRow="1"' : ''}/><a:tblGrid>${cols}</a:tblGrid>${tr}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  }
  const tablePlain = (L, o, t) => { if (typeof Table === 'undefined' || maskOn(L) || transitionAt(L, t) || (+o.tgrow > 0 && t - lin(L) < +o.tgrow)) return false;
    const ok = new Set([...SAFE, ...Table.KEYS, 'w', 'h', 'tgrow', 'name']); for (const k in L.p) if (!ok.has(k) && !same(L.p[k], DEFAULTS[k])) return false;
    for (const k in L.keys) if (L.keys[k]?.length && !ok.has(k)) return false; return true; };
  async function layerXML(L, t, ox, oy, k, ctx) {
    const o0 = state(L, t), o = L.type === 'path' && typeof ArtBrush !== 'undefined' ? ArtBrush.look(L, o0, t) : o0, M = chain(L, t), id = ++ctx.n, nm = X(L.name || L.type);
    if (L.type === 'table') { const b0 = place(M, 1, 1, ox, oy, k); return tablePlain(L, o, t) && b0.rot < .01 && !b0.flipV && M.a > 0 ? tableXML(L, o, M, ox, oy, k, id, nm) : picture(L, t, ox, oy, k, ctx); }
    if (L.type === 'image') { if (!plain(L, o, t) || !S.assets?.[L.p.asset] || (typeof Corners !== 'undefined' && Array.isArray(Corners.of(o, Math.abs(o.w), Math.abs(o.h))))) return picture(L, t, ox, oy, k, ctx);
      const A = S.assets[L.p.asset], m = /^data:image\/(png|jpe?g|gif|webp)/i.exec(A.src || ''); if (!m) return picture(L, t, ox, oy, k, ctx);
      const ext = m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase();
      if (ext === 'webp') return picture(L, t, ox, oy, k, ctx);
      const rid = ctx.media(dataBytes(A.src), ext === 'jpeg' ? 'jpeg' : ext), b = place(M, Math.abs(o.w), Math.abs(o.h), ox, oy, k), op = Math.max(0, Math.min(1, o.opacity ?? 1));
      return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${nm}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}">${op < .999 ? `<a:alphaModFix amt="${Math.round(op * 1e5)}"/>` : ''}</a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(b)}<a:prstGeom prst="${+o.radius > 0 ? 'roundRect' : 'rect'}"><a:avLst>${+o.radius > 0 ? `<a:gd name="adj" fmla="val ${Math.round(Math.min(50000, +o.radius / Math.max(1, Math.min(Math.abs(o.w), Math.abs(o.h))) * 1e5))}"/>` : ''}</a:avLst></a:prstGeom>${line(op < .999 ? { ...o, stroke: withAlpha(o.stroke, op) } : o, b.scale * k)}</p:spPr></p:pic>`;
    }
    if (!plain(L, o, t)) return picture(L, t, ox, oy, k, ctx);
    const op = Math.max(0, Math.min(1, o.opacity ?? 1)), oo = op < .999 ? { ...o, fill: withAlpha(o.fill, op), fill2: withAlpha(o.fill2, op), stroke: withAlpha(o.stroke, op), ...Object.fromEntries(MIDS.map(m2 => [m2, withAlpha(o[m2], op)])) } : o;
    if (L.type === 'text') {
      // justified text goes in as its paragraphs, for the deck to wrap and spread; the rest as the lines the editor drew
      // a list with a width goes in as its items too, for the deck to wrap each after its mark
      // set round what it wraps around (runaround.js): line by line, each with the margins of the room beside it
      const RM = typeof Runaround !== 'undefined' ? Runaround.inner(L, o, t)._run || null : null;
      const just = o.align === 'justify' && +o.wrapW > 0 && !RM, CO = typeof Columns !== 'undefined' && Columns.on(o) ? Columns.inner(o)._cols : null, whole = !RM && (just || !!CO || ((typeof Lists !== 'undefined' && Lists.on(o) || +o.paraGap > 0) && +o.wrapW > 0));
      const bx = bounds(L, t), b = place(M, bx.w, bx.h, ox, oy, k), sz = Math.max(100, Math.round(+o.size * b.scale * k * 0.75 * 100)), lines = (RM ? RM.text : whole ? caseOnly(o) : caseText(o)).split('\n');
      const algn = o.align === 'left' || (o.align === 'justify' && !just) ? 'l' : o.align === 'right' ? 'r' : just ? 'just' : 'ctr', bold = Math.round(+o.weight || 400) >= 600 ? ' b="1"' : ' b="0"', ital = o.italic ? ' i="1"' : '';
      const spc = +o.spacing ? ` spc="${Math.round(+o.spacing * b.scale * k * 0.75 * 100)}"` : '', font = X(o.font || 'Inter'), tf = fill(oo, bx.w, bx.h, ctx.media);
      // styled words (marks.js): a run for each stretch, in its own weight, slant, colour, font and lines
      const mk = typeof Marks !== 'undefined' && Marks.on(o) ? Marks.starts(lines) : null;
      // fields (fields.js): the page number and the date as the deck's own, which it keeps up to date
      const FS = typeof Fields !== 'undefined' && Fields.ranges(o).length ? Marks.starts(lines) : null, FT = { page: 'slidenum', date: 'datetime4' };
      const fld = (t2, st, kind) => { const r = run(t2, st); if (!FT[kind]) return r; const g = (crypto.randomUUID?.() || '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12)).toUpperCase();
        return r.replace(/^<a:r>/, `<a:fld id="{${g}}" type="${FT[kind]}">`).replace(/<\/a:r>$/, '</a:fld>'); };
      const pieces = (s, li) => { let g = mk ? Marks.segs(o, mk[li], s.length) : [{ a: 0, b: s.length, st: null }]; if (FS) g = Fields.cut(o, FS[li], s.length, g);
        return g.map(q => q.field ? fld(s.slice(q.a, q.b), q.st, q.field) : run(s.slice(q.a, q.b), q.st)).join(''); };
      const run = (t2, st) => { const B = st?.weight != null ? (Math.round(+st.weight) >= 600 ? ' b="1"' : ' b="0"') : bold, I = st?.italic != null ? (st.italic ? ' i="1"' : ' i="0"') : ital;
        const U = st?.underline ? ' u="sng"' : '', St = st?.strike ? ' strike="sngStrike"' : '', fn = st?.font ? X(st.font) : font;
        const tf2 = st?.fill ? solid(st.fill, op) : tf, Bl = st?.pos === 'sup' ? ' baseline="30000"' : st?.pos === 'sub' ? ' baseline="-25000"' : '';
        const SZ = +st?.size > 0 ? Math.max(100, Math.round(+st.size * b.scale * k * 0.75 * 100)) : sz;
        const Hl = st?.highlight ? `<a:highlight><a:srgbClr val="${(resolveColor(st.highlight) || '#ffff00').replace('#', '').slice(0, 6).toUpperCase()}"/></a:highlight>` : '';
        const Sp = st?.track != null ? ` spc="${Math.round(+st.track * b.scale * k * 0.75 * 100)}"` : spc;
        return `<a:r><a:rPr lang="en-US" sz="${SZ}"${B}${I}${U}${St}${Bl}${Sp}${o.tcase === 'small' ? ' cap="small"' : ''} dirty="0">${tf2}${Hl}<a:latin typeface="${fn}"/><a:cs typeface="${fn}"/></a:rPr><a:t>${X(whole && typeof Hyph !== 'undefined' ? Hyph.soft(t2) : String(t2).replace(/\u00AD/g, ''))}</a:t></a:r>`; };
      // a list (lists.js): the deck's own bullets and numbers, the words in by the indent, wrapped lines with no mark
      const LI = typeof Lists !== 'undefined' && Lists.on(o) ? (whole ? (() => { let n = 0; return { indent: Lists.indent(o), first: lines.map(() => true), mark: lines.map(l => l.trim() ? Lists.markOf(o, n++) : null) }; })() : Lists.info(o, lines)) : null;
      const NUM = { number: 'arabicPeriod', letter: 'alphaLcPeriod' };
      const R1 = RM && !RM.multi ? RM : null, roomL = li => R1 ? Math.max(0, R1.room[li].a + R1.Y.w / 2) : 0, roomR = li => R1 ? Math.max(0, R1.Y.w / 2 - R1.room[li].b) : 0;
      const rm = li => R1 ? `${LI ? '' : ` marL="${E(roomL(li) * b.scale * k)}" indent="0"`} marR="${E(roomR(li) * b.scale * k)}"` : '';
      const bu = li => { if (!LI) return ''; const m = LI.mark[li], ind = E((LI.indent + roomL(li)) * b.scale * k), hang = E(LI.indent * b.scale * k);
        if (!m) return [' marL="' + ind + '" indent="0"', '<a:buNone/>'];
        const nth = (() => { let c2 = 0; for (let j = 0; j <= li; j++) if (LI.mark[j]) c2++; return c2; })();
        return [` marL="${ind}" indent="-${hang}"`, NUM[o.list] ? `<a:buAutoNum type="${NUM[o.list]}" startAt="${Math.round(+o.listStart || 1) + nth - 1}"/>` : `<a:buFont typeface="Arial"/><a:buChar char="${X(m)}"/>`]; };
      // Paragraph gap: room before each paragraph after the first, each paragraph its own for the deck to wrap
      const aft = li => { const gp = RM ? (R1 && li > 0 ? R1.room[li].y - R1.room[li - 1].y - R1.lh : 0) : +o.paraGap > 0 && li > 0 ? +o.paraGap : 0; return gp > .5 ? `<a:spcBef><a:spcPts val="${Math.round(gp * b.scale * k * 0.75 * 100)}"/></a:spcBef>` : ''; };
      // a line with bigger words of its own is spaced for them
      const lsc = li => mk ? Marks.lineScale(o, lines[li], mk[li]) : 1;
      // tab stops (tabs.js): the deck's own, and its own every so far past them
      const tabA = typeof Tabs !== 'undefined' && (Tabs.on(o) || Tabs.stops(o).length) ? ` defTabSz="${E(Tabs.every(o) * b.scale * k)}"` : '', tabL = tabA && Tabs.stops(o).length ? `<a:tabLst>${Tabs.stops(o).map(q => `<a:tab pos="${E(q.x * b.scale * k)}" algn="${{ right: 'r', center: 'ctr', decimal: 'dec' }[q.al] || 'l'}"/>`).join('')}</a:tabLst>` : '';
      const paras = lines.map((s, li) => `<a:p><a:pPr algn="${algn}"${LI ? bu(li)[0] : ''}${rm(li)}${tabA}><a:lnSpc><a:spcPts val="${Math.max(100, Math.round(lineH(o) * lsc(li) * b.scale * k * 0.75 * 100))}"/></a:lnSpc>${aft(li)}${LI ? bu(li)[1] : ''}${tabL}</a:pPr>${s ? pieces(s, li) : ''}<a:endParaRPr lang="en-US" sz="${sz}"/></a:p>`), runs = paras.join('');
      // words on both sides of a thing in the middle: each stretch of a line its own box where it sits
      if (RM?.multi) return paras.map((P, li) => { const q = RM.room[li], bb = place(M.translate((q.a + q.b) / 2, q.y), Math.max(1, q.b - q.a), RM.lh, ox, oy, k), id2 = li ? ++ctx.n : id;
        return `<p:sp><p:nvSpPr><p:cNvPr id="${id2}" name="${nm} ${li + 1}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(bb)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/>${P}</p:txBody></p:sp>`; }).join('');
      return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${nm}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(b)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="${+o.wrapW > 0 ? 'square' : 'none'}" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${CO || o._flow?.h > 0 ? 't' : 'ctr'}" rtlCol="0"${CO ? ` numCol="${CO.n}" spcCol="${E(CO.gap * b.scale * k)}"` : ''}><a:noAutofit/></a:bodyPr><a:lstStyle/>${runs}</p:txBody></p:sp>`;
    }
    const w = Math.abs(o.w), h = Math.abs(o.h), b = place(M, w, h, ox, oy, k);
    let geom;
    // corners rounded one by one (corners.js): the outline itself; all alike: the deck's own rounded rectangle
    const rr = typeof Corners !== 'undefined' ? Corners.of(o, w, h) : +o.radius || 0;
    if (L.type === 'rect' && Array.isArray(rr)) geom = custGeom(outline(L, o), w, h);
    else if (L.type === 'rect') geom = rr > 0 ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${Math.round(Math.min(50000, rr / Math.max(1, Math.min(w, h)) * 1e5))}"/></a:avLst></a:prstGeom>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
    else if (L.type === 'ellipse') geom = '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>';
    else geom = custGeom(outline(L, o), w, h);
    const filled = L.type === 'path' ? o.pfill : L.type !== 'arc' && L.type !== 'wave';
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${nm}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(b)}${geom}${filled ? fill(oo, w, h, ctx.media) : '<a:noFill/>'}${line(oo, b.scale * k, L)}</p:spPr><p:txBody><a:bodyPr rtlCol="0" anchor="ctr"/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`;
  }
  const withAlpha = (c, op) => { if (!isColor(resolveColor(c))) return c; const a = Math.round(Math.max(0, Math.min(1, alphaOf(c) * op)) * 255).toString(16).padStart(2, '0'); return '#' + hex(c) + a; };
  // a layer the deck cannot hold as itself: a picture of it, drawn alone, in its place
  async function picture(L, t, ox, oy, k, ctx) {
    const pic = await ctx.render(L, t); if (!pic) return ''; ctx.stood();
    const rid = ctx.media(pic.png, 'png'), id = ++ctx.n, b = { x: (pic.x - ox) * k, y: (pic.y - oy) * k, w: pic.w * k, h: pic.h * k, rot: 0 };
    return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${X(L.name || L.type)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(b)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  }
  // one layer (a group with all that is in it) drawn alone at twice the size, cut to what it draws
  async function renderAlone(L, t) {
    const keep = new Set([L.id]); const add = G => { for (const C of groupKids(G)) { keep.add(C.id); if (C.type === 'group') add(C); } }; if (L.type === 'group') add(L);
    for (let G = groupOf(L); G; G = groupOf(G)) keep.add(G.id);
    const was = S.layers.map(Y => Y.hidden), frames = S.layers.filter(Y => Y.type === 'group' && Y.p.frame).map(Y => [Y, Y.p.ffill, Y.p.fstroke]);
    try {
      S.layers.forEach(Y => { if (!keep.has(Y.id)) Y.hidden = true; });
      for (const [Y] of frames) if (Y !== L) { Y.p.ffill = ''; Y.p.fstroke = ''; }
      await seekVideos(t);
      const kk = 2, W = Math.round(S.w * kk), H = Math.round(S.h * kk), c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true }); renderScene(g, t, kk, { frame: true, transparent: true });
      const d = g.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) return null; x1++; y1++;
      const out = document.createElement('canvas'); out.width = x1 - x0; out.height = y1 - y0; out.getContext('2d').drawImage(c, -x0, -y0);
      const blob = await new Promise(r => out.toBlob(r, 'image/png'));
      return { x: x0 / kk, y: y0 / kk, w: (x1 - x0) / kk, h: (y1 - y0) / kk, png: new Uint8Array(await blob.arrayBuffer()) };
    } finally { S.layers.forEach((Y, i) => { if (was[i] === undefined) delete Y.hidden; else Y.hidden = was[i]; }); for (const [Y, f, s] of frames) { Y.p.ffill = f; Y.p.fstroke = s; } }
  }
  // ----- the slides: frames in reading order, or the canvas -----
  function plan(t) {
    const picked = selLayers().filter(L => L.type === 'group' && L.p.frame);
    const frames = picked.length ? picked : S.layers.filter(L => L.type === 'group' && L.p.frame && !groupOf(L) && visibleAt(L, t));
    if (!frames.length) return [{ name: projectName || 'Slide', x: 0, y: 0, w: S.w, h: S.h, bg: S.bg, layers: S.layers.filter(L => !groupOf(L)) }];
    const box = G => { const o = state(G, t), w = Math.abs(o.w * o.scale * o.sx), h = Math.abs(o.h * o.scale * o.sy); return { G, x: o.x - w / 2, y: o.y - h / 2, w, h, o }; };
    const B = frames.map(box);
    // rows of frames, top to bottom, each row left to right
    B.sort((a, b) => Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x);
    return B.map(b => ({ name: b.G.name, x: b.x, y: b.y, w: b.w, h: b.h, bg: b.o.ffill && isColor(resolveColor(b.o.ffill)) ? b.o.ffill : isColor(resolveColor(S.bg)) ? S.bg : '#ffffff', layers: groupKids(b.G) }));
  }
  async function deck(t = time) {
    await Fonts.ready?.(S.layers);
    const P = plan(t); if (!P.length) throw new Error('there is nothing to put on a slide');
    // one slide size for the deck (the first slide's, within what the apps take); the others fit inside it
    let SW = P[0].w, SH = P[0].h; const lim = Math.max(SW, SH) / 5376, small = Math.min(SW, SH) / 96; if (lim > 1) { SW /= lim; SH /= lim; } if (small < 1) { SW /= small; SH /= small; }
    const files = [], media = [], slides = []; let stood = 0;
    for (let i = 0; i < P.length; i++) {
      const sl = P[i], k = Math.min(SW / sl.w, SH / sl.h), ox = sl.x - (SW / k - sl.w) / 2, oy = sl.y - (SH / k - sl.h) / 2, rels = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']];
      const ctx = { n: 1, render: renderAlone, stood: () => stood++, media: (bytes, ext) => { const name = `image${media.length + 1}.${ext === 'jpeg' ? 'jpeg' : ext}`; media.push([`ppt/media/${name}`, bytes, ext]); const rid = 'rId' + (rels.length + 1); rels.push([rid, 'image', `../media/${name}`]); return rid; } };
      const parts = [], walk = async Ls => { for (const L of S.layers.filter(Y => Ls.includes(Y))) {
        if (!visibleAt(L, t) || L.type === 'camera' || L.type === 'adjust') continue;
        if (L.type === 'group' && !(typeof Styles !== 'undefined' && Styles.on?.(L)) && !combineOf(L) && !filterOf(state(L, t))) { await walk(groupKids(L)); continue; }
        parts.push(await layerXML(L, t, ox, oy, k, ctx)); } };
      await walk(sl.layers);
      slides.push({ xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld ${NS}><p:cSld name="${X(sl.name)}"><p:bg><p:bgPr>${solid(sl.bg)}<a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${parts.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`, rels });
    }
    const R = (list) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type.startsWith('http') ? type : `http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}`}" Target="${target}"/>`).join('')}</Relationships>`;
    const exts = [...new Set(media.map(m => m[2]))];
    files.push(['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${exts.map(e => `<Default Extension="${e}" ContentType="image/${e}"/>`).join('')}<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/><Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/><Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}</Types>`]);
    files.push(['_rels/.rels', R([['rId1', 'officeDocument', 'ppt/presentation.xml'], ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'], ['rId3', 'extended-properties', 'docProps/app.xml']])]);
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    files.push(['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${X(projectName || 'Slides')}</dc:title><dc:creator>Riptide</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`]);
    files.push(['docProps/app.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Riptide</Application><Slides>${slides.length}</Slides></Properties>`]);
    const sldIds = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('');
    files.push(['ppt/presentation.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${sldIds}</p:sldIdLst><p:sldSz cx="${E(SW)}" cy="${E(SH)}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:defaultTextStyle></p:presentation>`]);
    const n = slides.length;
    files.push(['ppt/_rels/presentation.xml.rels', R([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ...slides.map((_, i) => [`rId${i + 2}`, 'slide', `slides/slide${i + 1}.xml`]), [`rId${n + 2}`, 'presProps', 'presProps.xml'], [`rId${n + 3}`, 'viewProps', 'viewProps.xml'], [`rId${n + 4}`, 'theme', 'theme/theme1.xml'], [`rId${n + 5}`, 'tableStyles', 'tableStyles.xml']])]);
    files.push(['ppt/presProps.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentationPr ${NS}/>`]);
    files.push(['ppt/viewProps.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:viewPr ${NS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`]);
    files.push(['ppt/tableStyles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`]);
    const emptyTree = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>';
    files.push(['ppt/slideMasters/slideMaster1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${emptyTree}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:otherStyle></p:txStyles></p:sldMaster>`]);
    files.push(['ppt/slideMasters/_rels/slideMaster1.xml.rels', R([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']])]);
    files.push(['ppt/slideLayouts/slideLayout1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank">${emptyTree}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`]);
    files.push(['ppt/slideLayouts/_rels/slideLayout1.xml.rels', R([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']])]);
    files.push(['ppt/theme/theme1.xml', THEME]);
    slides.forEach((s, i) => { files.push([`ppt/slides/slide${i + 1}.xml`, s.xml]); files.push([`ppt/slides/_rels/slide${i + 1}.xml.rels`, R(s.rels)]); });
    for (const [name, bytes] of media) files.push([name, bytes]);
    return { bytes: Cad.zip(files), slides: slides.length, pictures: media.length, stood, size: [Math.round(SW), Math.round(SH)] };
  }
  const THEME = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Riptide"><a:themeElements><a:clrScheme name="Riptide"><a:dk1><a:srgbClr val="141413"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="2B2B2A"/></a:dk2><a:lt2><a:srgbClr val="F4F3EE"/></a:lt2><a:accent1><a:srgbClr val="D97757"/></a:accent1><a:accent2><a:srgbClr val="6A9BCC"/></a:accent2><a:accent3><a:srgbClr val="788C5D"/></a:accent3><a:accent4><a:srgbClr val="BCD1CA"/></a:accent4><a:accent5><a:srgbClr val="CBCADB"/></a:accent5><a:accent6><a:srgbClr val="E8B84A"/></a:accent6><a:hlink><a:srgbClr val="2F6FDB"/></a:hlink><a:folHlink><a:srgbClr val="7A4FB5"/></a:folHlink></a:clrScheme><a:fontScheme name="Riptide"><a:majorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Riptide"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
  async function exportNow() {
    status('Making the slides…');
    try { const r = await deck(time), name = `${String(projectName || 'Slides').replace(/\.rip$/i, '').replace(/[\\/:*?"<>|]+/g, '-')}.pptx`;
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.bytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })), download: name });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      status(`Saved ${name}: ${r.slides} slide${r.slides === 1 ? '' : 's'}${r.stood ? `; ${r.stood} layer${r.stood === 1 ? '' : 's'} went in as ${r.stood === 1 ? 'a picture' : 'pictures'}, as a deck cannot hold ${r.stood === 1 ? 'its' : 'their'} effects` : ''}`); }
    catch (e) { status(`Could not make the slides: ${e.message || e}`); }
  }
  COMMANDS.push({ group: 'File', label: 'Export as slides (.pptx, for presentation apps)…', keys: [], run: exportNow });
  Object.assign(LIVE.ops, {
    export_slides: async a => { const t = Math.max(0, Math.min(S.dur, beatTime(a.time ?? time))), r = await deck(t);
      let bin = ''; for (let i = 0; i < r.bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, r.bytes.subarray(i, i + 0x8000));
      return { ok: true, slides: r.slides, pictures: r.pictures, as_pictures: r.stood, size: r.size, pptx: btoa(bin), bytes: r.bytes.length }; },
  });
  return { deck, exportNow, plan };
})();
