// ---------- Slides in: a .pptx deck opens as frames ----------
// Dropping or picking a slide deck (.pptx, from any presentation app) opens every slide as a frame of the deck's slide
// size, laid out in rows, with what is on it as layers to edit and animate. Words come in as text layers, one for each
// run of paragraphs that look alike (font, size, bold, italic, colour, alignment, spacing, bullets and levels, with
// what the layout, master and theme give them); shapes as rectangles, ellipses or drawn shapes (fills, gradients,
// outlines, turns and flips); pictures as pictures, cropped as on the slide; lines as lines; tables as cells coloured
// by the table's style; groups taken apart in place; and the shapes the layout and master put on every slide (a logo,
// a band). A chart comes in as a chart layer of its first series, from the numbers the deck keeps with it; a diagram or
// an embedded object as a labelled stand-in. Opening a deck is one step of undo. Agents use import_slides.
const SlidesIn = (() => {
  const EMU = 9525, R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const dec = new TextDecoder();
  const unzip = ZipRead.open;
  // ----- walking the XML by local names, whatever the prefixes -----
  const kids = (el, name) => el ? [...el.children].filter(c => c.localName === name) : [];
  const kid = (el, name) => el ? [...el.children].find(c => c.localName === name) || null : null;
  const at = (el, path) => { for (const n of path.split('/')) { el = kid(el, n); if (!el) return null; } return el; };
  const num = (el, a, d = 0) => { const v = el?.getAttribute(a); return v == null || v === '' ? d : +v; };
  const dir = p => p.slice(0, p.lastIndexOf('/') + 1);
  const norm = p => { const out = []; for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
  async function relsOf(zip, part) {
    const r = await zip.xml(dir(part) + '_rels/' + part.slice(part.lastIndexOf('/') + 1) + '.rels'), m = new Map();
    for (const x of kids(r, 'Relationship')) { const t = x.getAttribute('Target'); if (x.getAttribute('TargetMode') === 'External') continue;
      m.set(x.getAttribute('Id'), { type: x.getAttribute('Type').split('/').pop(), path: t.startsWith('/') ? norm(t) : norm(dir(part) + t) }); }
    return m;
  }
  const relOfType = (rels, type) => [...rels.values()].find(r => r.type === type)?.path || null;
  // ----- colours: the theme's, mapped by the master, changed by lighter, darker and see-through -----
  const hex2 = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  const PRST = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080', orange: 'FFA500', purple: '800080' };
  function rgbHsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
    if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
    return [h, s, l]; }
  function hslRgb(h, s, l) { if (!s) return [l * 255, l * 255, l * 255]; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]; }
  function colourOf(el, T, ph) {
    if (!el) return null;
    const c = [...el.children].find(x => ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr'].includes(x.localName)); if (!c) return null;
    let base = null;
    if (c.localName === 'srgbClr') base = c.getAttribute('val');
    else if (c.localName === 'sysClr') base = c.getAttribute('lastClr') || (c.getAttribute('val') === 'window' ? 'FFFFFF' : '000000');
    else if (c.localName === 'prstClr') base = PRST[c.getAttribute('val')] || '808080';
    else if (c.localName === 'scrgbClr') base = ['r', 'g', 'b'].map(k => hex2(255 * Math.pow(num(c, k) / 1e5, 1 / 2.2))).join('');
    else if (c.localName === 'hslClr') base = hslRgb(num(c, 'hue') / 216e5, num(c, 'sat') / 1e5, num(c, 'lum') / 1e5).map(hex2).join('');
    else { const v = c.getAttribute('val'); base = v === 'phClr' ? (ph || '000000') : T.scheme[T.map[v] || v] || '000000'; }
    let r = parseInt(base.slice(0, 2), 16), g = parseInt(base.slice(2, 4), 16), b = parseInt(base.slice(4, 6), 16), a = base.length >= 8 ? parseInt(base.slice(6, 8), 16) / 255 : 1;
    for (const m of c.children) { const v = num(m, 'val') / 1e5;
      if (m.localName === 'alpha') a = v;
      else if (m.localName === 'tint' || m.localName === 'shade') { // toward white or black, in linear light
        const lin = c8 => { const c = c8 / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }, srgb = c => 255 * (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055);
        [r, g, b] = [r, g, b].map(c8 => srgb(m.localName === 'tint' ? lin(c8) * v + 1 - v : lin(c8) * v)); }
      else if (['lumMod', 'lumOff', 'satMod'].includes(m.localName)) { const [h, s, l] = rgbHsl(r, g, b);
        [r, g, b] = m.localName === 'lumMod' ? hslRgb(h, s, l * v) : m.localName === 'lumOff' ? hslRgb(h, s, Math.min(1, l + v)) : hslRgb(h, Math.min(1, s * v), l); } }
    return '#' + hex2(r) + hex2(g) + hex2(b) + (a < .999 ? hex2(a * 255) : '');
  }
  // a fill: solid, gradient, picture, none, or not said (null), with a style's colour for phClr
  function fillOf(el, T, ph) {
    if (!el) return null;
    for (const c of el.children) {
      if (c.localName === 'noFill') return { kind: 'none' };
      if (c.localName === 'solidFill') return { kind: 'solid', c: colourOf(c, T, ph) || '#000000' };
      if (c.localName === 'gradFill') { const st = kids(kid(c, 'gsLst'), 'gs').map(g => ({ pos: num(g, 'pos') / 1e5, c: colourOf(g, T, ph) || '#000000' })).sort((a, b) => a.pos - b.pos);
        if (!st.length) return null; const lin = kid(c, 'lin'), path = kid(c, 'path');
        return { kind: 'grad', stops: st, radial: !!path && !lin, angle: lin ? num(lin, 'ang') / 6e4 : 90 }; }
      if (c.localName === 'blipFill') return { kind: 'pic', rid: kid(c, 'blip')?.getAttributeNS(R_NS, 'embed') };
      if (c.localName === 'pattFill') return { kind: 'solid', c: colourOf(kid(c, 'fgClr'), T, ph) || '#808080' };
      if (c.localName === 'grpFill') return { kind: 'group' };
    }
    return null;
  }
  // a fill as a layer's own settings
  const fillProps = f => !f || f.kind === 'none' || f.kind === 'pic' ? { fill: '#00000000' } : f.kind === 'solid' ? { fill: f.c }
    : { fill: f.stops[0].c, fill2: f.stops[f.stops.length - 1].c, grad: f.radial ? 'radial' : 'linear', gradAngle: Math.round(f.angle * 100) / 100,
      ...Object.fromEntries(f.stops.slice(1, -1).slice(0, 3).map((s, i) => ['mid' + (i + 1), s.c])) };
  // ----- the theme -----
  async function themeOf(zip, masterPart, master) {
    const tp = relOfType(await relsOf(zip, masterPart), 'theme'), th = tp ? await zip.xml(tp) : null, scheme = {}, fonts = {}, lines = [];
    const cs = at(th, 'themeElements/clrScheme');
    for (const c of cs ? [...cs.children] : []) { const s = kid(c, 'srgbClr'), y = kid(c, 'sysClr'); scheme[c.localName] = s ? s.getAttribute('val') : y ? (y.getAttribute('lastClr') || '000000') : '000000'; }
    for (const [k, n] of [['mj', 'majorFont'], ['mn', 'minorFont']]) fonts[k] = at(th, `themeElements/fontScheme/${n}/latin`)?.getAttribute('typeface') || '';
    for (const l of kids(at(th, 'themeElements/fmtScheme/lnStyleLst'), 'ln')) lines.push(num(l, 'w', 9525) / EMU);
    const cm = kid(master, 'clrMap'), map = {}; if (cm) for (const a of cm.attributes) map[a.name] = a.value;
    return { scheme, fonts, lines, map: { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2', ...map } };
  }
  const fontName = (f, T) => !f ? '' : f === '+mj-lt' || f === '+mj-ea' ? T.fonts.mj : f === '+mn-lt' || f === '+mn-ea' ? T.fonts.mn : f;
  // ----- placing: a box in slide pixels, through every group around it -----
  function boxOf(xf) {
    if (!xf) return null; const o = kid(xf, 'off'), e = kid(xf, 'ext'); if (!o || !e) return null;
    return { x: num(o, 'x') / EMU, y: num(o, 'y') / EMU, w: num(e, 'cx') / EMU, h: num(e, 'cy') / EMU, rot: num(xf, 'rot') / 6e4, fh: xf.getAttribute('flipH') === '1', fv: xf.getAttribute('flipV') === '1' };
  }
  // a group's own map from its children's space to its parent's
  function groupMap(xf) {
    const b = boxOf(xf); if (!b) return M => M; const co = kid(xf, 'chOff'), ce = kid(xf, 'chExt');
    const cx = num(co, 'x') / EMU, cy = num(co, 'y') / EMU, cw = num(ce, 'cx') / EMU || b.w, ch = num(ce, 'cy') / EMU || b.h, kx = cw ? b.w / cw : 1, ky = ch ? b.h / ch : 1;
    const gx = b.x + b.w / 2, gy = b.y + b.h / 2, a = b.rot * Math.PI / 180;
    return box => { // the child's middle into the group's space, then the group's turn and flips about its own middle
      let mx = b.x + (box.x + box.w / 2 - cx) * kx - gx, my = b.y + (box.y + box.h / 2 - cy) * ky - gy, rot = box.rot, fh = box.fh, fv = box.fv;
      if (b.fh) { mx = -mx; rot = -rot; fh = !fh; } if (b.fv) { my = -my; rot = -rot; fv = !fv; }
      const rx = mx * Math.cos(a) - my * Math.sin(a), ry = mx * Math.sin(a) + my * Math.cos(a), w = box.w * kx, h = box.h * ky;
      return { x: gx + rx - w / 2, y: gy + ry - h / 2, w, h, rot: rot + b.rot, fh, fv, k: (box.k || 1) * Math.sqrt(Math.abs(kx * ky)) };
    };
  }
  // ----- shapes the deck names, drawn as paths in their own box -----
  function preset(prst, w, h, adj) {
    const A = (n, d) => (adj[n] ?? d) / 1e5, m = Math.min(w, h), P = pts => 'M' + pts.map(p => p.map(v => Math.round(v * 100) / 100).join(' ')).join(' L') + ' Z';
    const reg = (n, r0 = 1, star = 0) => { const out = []; for (let i = 0; i < (star ? n * 2 : n); i++) { const t = i * 2 * Math.PI / (star ? n * 2 : n) - Math.PI / 2, r = star && i % 2 ? star : r0; out.push([w / 2 + Math.cos(t) * w / 2 * r, h / 2 + Math.sin(t) * h / 2 * r]); } return P(out); };
    switch (prst) {
      case 'triangle': { const x = w * A('adj', 50000); return P([[x, 0], [w, h], [0, h]]); }
      case 'rtTriangle': return P([[0, 0], [w, h], [0, h]]);
      case 'diamond': return P([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
      case 'parallelogram': { const d = m * A('adj', 25000); return P([[d, 0], [w, 0], [w - d, h], [0, h]]); }
      case 'trapezoid': { const d = m * A('adj', 25000); return P([[d, 0], [w - d, 0], [w, h], [0, h]]); }
      case 'pentagon': return P([[w / 2, 0], [w, h * .382], [w * .809, h], [w * .191, h], [0, h * .382]]);
      case 'hexagon': { const d = m * A('adj', 25000); return P([[d, 0], [w - d, 0], [w, h / 2], [w - d, h], [d, h], [0, h / 2]]); }
      case 'octagon': { const d = m * A('adj', 29289); return P([[d, 0], [w - d, 0], [w, d], [w, h - d], [w - d, h], [d, h], [0, h - d], [0, d]]); }
      case 'homePlate': { const d = m * A('adj', 50000); return P([[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h]]); }
      case 'chevron': { const d = m * A('adj', 50000); return P([[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h], [d, h / 2]]); }
      case 'plus': { const d = m * A('adj', 25000); return P([[d, 0], [w - d, 0], [w - d, d], [w, d], [w, h - d], [w - d, h - d], [w - d, h], [d, h], [d, h - d], [0, h - d], [0, d], [d, d]]); }
      case 'rightArrow': case 'leftArrow': { const t = h * A('adj1', 50000), hd = m * A('adj2', 50000), y0 = (h - t) / 2, y1 = (h + t) / 2;
        const pts = [[0, y0], [w - hd, y0], [w - hd, 0], [w, h / 2], [w - hd, h], [w - hd, y1], [0, y1]]; return P(prst === 'leftArrow' ? pts.map(([x, y]) => [w - x, y]) : pts); }
      case 'upArrow': case 'downArrow': { const t = w * A('adj1', 50000), hd = m * A('adj2', 50000), x0 = (w - t) / 2, x1 = (w + t) / 2;
        const pts = [[x0, h], [x0, hd], [0, hd], [w / 2, 0], [w, hd], [x1, hd], [x1, h]]; return P(prst === 'downArrow' ? pts.map(([x, y]) => [x, h - y]) : pts); }
      case 'star4': return reg(4, 1, A('adj', 12500) * 2);
      case 'star5': return reg(5, 1, .382);
      case 'star6': return reg(6, 1, .577);
      case 'star7': return reg(7, 1, .55);
      case 'star8': return reg(8, 1, A('adj', 38250) * 2);
      case 'star10': return reg(10, 1, .65);
      case 'star12': return reg(12, 1, A('adj', 37500) * 2);
      case 'decagon': return reg(10); case 'heptagon': return reg(7); case 'dodecagon': return reg(12);
      default: return null;
    }
  }
  // a drawn outline (custGeom) as SVG path data in the box's own pixels
  function custom(geom, w, h) {
    let d = '';
    for (const p of kids(at(geom, 'pathLst'), 'path')) {
      const pw = num(p, 'w') || w * EMU, ph = num(p, 'h') || h * EMU, sx = w / (pw || 1), sy = h / (ph || 1); let cx = 0, cy = 0;
      const pt = el => [num(el, 'x') * sx, num(el, 'y') * sy], r2 = v => Math.round(v * 100) / 100;
      for (const c of p.children) {
        const ps = kids(c, 'pt').map(pt);
        if (c.localName === 'moveTo' && ps[0]) { d += ` M${r2(ps[0][0])} ${r2(ps[0][1])}`; [cx, cy] = ps[0]; }
        else if (c.localName === 'lnTo' && ps[0]) { d += ` L${r2(ps[0][0])} ${r2(ps[0][1])}`; [cx, cy] = ps[0]; }
        else if (c.localName === 'cubicBezTo' && ps.length === 3) { d += ` C${ps.map(q => r2(q[0]) + ' ' + r2(q[1])).join(' ')}`; [cx, cy] = ps[2]; }
        else if (c.localName === 'quadBezTo' && ps.length === 2) { d += ` Q${ps.map(q => r2(q[0]) + ' ' + r2(q[1])).join(' ')}`; [cx, cy] = ps[1]; }
        else if (c.localName === 'arcTo') { // an arc of an ellipse through the pen, as curves of a quarter turn at most
          const rx = num(c, 'wR') * sx, ry = num(c, 'hR') * sy, st = num(c, 'stAng') / 6e4 * Math.PI / 180, sw = num(c, 'swAng') / 6e4 * Math.PI / 180;
          const ox = cx - rx * Math.cos(st), oy = cy - ry * Math.sin(st), n = Math.max(1, Math.ceil(Math.abs(sw) / (Math.PI / 2))), da = sw / n, k = 4 / 3 * Math.tan(da / 4);
          for (let i = 0; i < n; i++) { const a0 = st + da * i, a1 = a0 + da, x0 = ox + rx * Math.cos(a0), y0 = oy + ry * Math.sin(a0), x1 = ox + rx * Math.cos(a1), y1 = oy + ry * Math.sin(a1);
            d += ` C${r2(x0 - k * rx * Math.sin(a0))} ${r2(y0 + k * ry * Math.cos(a0))} ${r2(x1 + k * rx * Math.sin(a1))} ${r2(y1 - k * ry * Math.cos(a1))} ${r2(x1)} ${r2(y1)}`; cx = x1; cy = y1; } }
        else if (c.localName === 'close') d += ' Z';
      }
    }
    return d.trim() || null;
  }
  // ----- text: the run's look, else the placeholder's, the layout's, the master's and the deck's -----
  const LVL = n => `lvl${n + 1}pPr`;
  // A text box comes in as one text layer for each run of paragraphs that look alike (a title line, a level of
  // bullets), stacked in the box as the deck spaces them; each takes the look of its first run.
  function textLayer(txBody, box, chain, T, defaults) {
    const body = kid(txBody, 'bodyPr'), paras = kids(txBody, 'p'); if (!paras.length) return null;
    const styleOf = lvl => [kid(kid(txBody, 'lstStyle'), LVL(lvl)), ...chain.map(c => kid(c, LVL(lvl)))].filter(Boolean);
    const fit = kid(body, 'normAutofit'), shrink = fit ? num(fit, 'fontScale', 1e5) / 1e5 : 1, spcRed = fit ? num(fit, 'lnSpcReduction') / 1e5 : 0;
    const groups = []; let autonum = 0, cur = null;
    for (const p of paras) {
      const ppr = kid(p, 'pPr'), lvl = num(ppr, 'lvl'), st = [ppr, ...styleOf(lvl)].filter(Boolean);
      let s = '', r0 = null; const rr = [];
      for (const c of p.children) { if (c.localName === 'r' || c.localName === 'fld') { const ft = c.localName === 'fld' ? c.getAttribute('type') || '' : '', t = ft === 'slidenum' ? '{page}' : /^datetime/.test(ft) ? '{date}' : kid(c, 't')?.textContent || ''; rr.push([s.length, t.length, kid(c, 'rPr')]); s += t; r0 ||= kid(c, 'rPr'); } else if (c.localName === 'br') s += '\n'; }
      const attr = a => st.map(x => x.getAttribute(a)).find(v => v != null), algn = attr('algn') || defaults.algn || 'l';
      const bu = st.map(x => [...x.children].find(c => ['buNone', 'buChar', 'buAutoNum'].includes(c.localName))).find(Boolean);
      // bullets and numbers as a list (lists.js): the mark hangs in front, the words in by the deck's indent
      const s0 = s.length; let listLook = null, startAt = null;
      if (s.trim() && bu?.localName === 'buChar') { const ch = bu.getAttribute('char') || '•', kind = ch === '•' ? 'bullet' : ch === '◦' || ch === 'o' ? 'circle' : /[▪■§]/.test(ch) ? 'square' : 'custom';
        listLook = { list: kind, ...(kind === 'custom' ? { listMark: ch } : {}) }; }
      else if (s.trim() && bu?.localName === 'buAutoNum') { startAt = +(bu.getAttribute('startAt') || 0) || ++autonum; autonum = startAt; listLook = { list: /^alpha/.test(bu.getAttribute('type') || '') ? 'letter' : 'number' }; }
      else if (!bu || bu.localName === 'buNone') autonum = 0;
      if (listLook) { const hang = -(+attr('indent') || 0) / EMU; listLook.listIndent = hang > 0 ? Math.round(hang * 100) / 100 : 0; }
      const lead = s.length - s0;
      const marL = (+attr('marL') || 0) / EMU + (bu && bu.localName !== 'buNone' && s.trim() ? Math.min(0, (+attr('indent') || 0) / EMU) : 0);
      // the look a run gives, from its own settings outward
      const lookFor = r0 => {
        const rs = [r0, ...st.map(x => kid(x, 'defRPr'))].filter(Boolean), pick = a => { for (const r of rs) { const v = r.getAttribute(a); if (v != null) return v; } return a === 'b' && defaults.b ? '1' : null; };
        const pt = (+pick('sz') || defaults.sz || 1800) / 100 * shrink, size = pt / 0.75;
        let colour = null; for (const r of rs) { const f = fillOf(r, T, defaults.ph); if (f) { colour = f; break; } }
        const font = fontName(rs.map(r => kid(r, 'latin')?.getAttribute('typeface')).find(Boolean), T) || fontName(defaults.font, T) || T.fonts.mn || 'Inter';
        const ls = st.map(x => kid(x, 'lnSpc')).find(Boolean), lineh = ls && kid(ls, 'spcPts') ? num(kid(ls, 'spcPts'), 'val') / 100 / 0.75 / size * 100
          : (ls && kid(ls, 'spcPct') ? num(kid(ls, 'spcPct'), 'val') / 1e5 : 1) * (1 - spcRed) * 120;
        const sb = st.map(x => kid(x, 'spcBef')).find(Boolean), before = sb && kid(sb, 'spcPts') ? num(kid(sb, 'spcPts'), 'val') / 100 / 0.75 : sb && kid(sb, 'spcPct') ? num(kid(sb, 'spcPct'), 'val') / 1e5 * size * 1.2 : 0;
        // tab stops (tabs.js), for a paragraph with a tab in it: the deck's own, and its every so far (an inch unless set)
        const tl = st.map(x => kid(x, 'tabLst')).find(Boolean), tabbed = s.includes('\t') && typeof Tabs !== 'undefined';
        const tabLook = tabbed ? { tabs: Tabs.text((tl ? kids(tl, 'tab') : []).map(q => ({ x: Math.round(num(q, 'pos') / EMU * 100) / 100, al: { r: 'right', ctr: 'center', dec: 'decimal' }[q.getAttribute('algn')] || 'left' })).filter(q => q.x > 0)), tabW: Math.round((+attr('defTabSz') || 914400) / EMU * 100) / 100 } : {};
        const look = { ...(listLook || {}), ...tabLook, font, size: Math.round(size * 100) / 100, weight: pick('b') === '1' ? 700 : 400, italic: pick('i') === '1', tcase: pick('cap') === 'all' ? 'upper' : pick('cap') === 'small' ? 'small' : 'none',
          align: algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' || algn === 'dist' || algn === 'thaiDist' ? 'justify' : 'left', lineh: Math.round(Math.max(60, lineh) * 10) / 10, spacing: (+pick('spc') || 0) / 100 / 0.75,
          ...fillProps(colour && colour.kind !== 'none' ? colour : { kind: 'solid', c: defaults.hex || colourOf(defaults.colour, T) || '#' + (T.scheme[T.map.tx1] || '000000') }) };
        return { look, before, key: JSON.stringify([look, marL]) };
      };
      // the paragraph takes the look of most of its letters, or the look of the paragraphs above it when one of its
      // runs has it, so a styled word at the start of a line keeps its own
      const sigOf = rp => [...rp.attributes].map(q => q.name + '=' + q.value).sort().join() + rp.innerHTML, cands = new Map();
      for (const [, n, rp] of rr) if (rp) { const k = sigOf(rp), q = cands.get(k) || { rp, n: 0 }; q.n += n; cands.set(k, q); }
      let chosen = lookFor([...cands.values()].sort((x, y) => y.n - x.n)[0]?.rp || kid(p, 'endParaRPr') || r0);
      if (cur && chosen.key !== cur.key) for (const q of cands.values()) { const c2 = lookFor(q.rp); if (c2.key === cur.key) { chosen = c2; break; } }
      const { look, before, key } = chosen;
      // styled words (marks.js): a run whose own weight, slant, colour, font or lines differ from the paragraph's look
      const lm = [];
      for (const [at, n, rp] of rr) { if (!rp || !n) continue; const m = {}, b = rp.getAttribute('b'), it = rp.getAttribute('i'), u = rp.getAttribute('u'), str = rp.getAttribute('strike');
        if (b != null && (b === '1' || b === 'true' ? 700 : 400) !== look.weight) m.weight = b === '1' || b === 'true' ? 700 : 400;
        if (it != null && (it === '1' || it === 'true') !== look.italic) m.italic = it === '1' || it === 'true';
        if (u && u !== 'none') m.underline = true; if (str && str !== 'noStrike') m.strike = true;
        const tr = Math.round(+(rp.getAttribute('spc') || 0) / 100 / 0.75 * 100) / 100; if (Math.abs(tr - (look.spacing || 0)) > .05) m.track = tr;
        const bl = +(rp.getAttribute('baseline') || 0); if (bl > 0) m.pos = 'sup'; else if (bl < 0) m.pos = 'sub';
        const rsz = rp.getAttribute('sz'); if (rsz != null) { const sp = Math.round(+rsz / 100 * shrink / 0.75 * 100) / 100; if (Math.abs(sp - look.size) > .5) m.size = sp; }
        const hl = kid(rp, 'highlight'), hc = hl && kid(hl, 'srgbClr')?.getAttribute('val'); if (hc && /^[0-9a-f]{6}$/i.test(hc)) m.highlight = '#' + hc.toLowerCase();
        const f = fillOf(rp, T, defaults.ph); if (f?.kind === 'solid' && f.c && f.c.toLowerCase() !== String(look.fill).toLowerCase()) m.fill = f.c;
        const tf = kid(rp, 'latin')?.getAttribute('typeface'), fn = tf && fontName(tf, T); if (fn && fn !== look.font) m.font = fn;
        if (Object.keys(m).length) lm.push({ a: at + lead, b: at + lead + n, ...m }); }
      if (!s.trim() && cur) { cur.lines.push(''); cur.lm.push([]); continue; }          // an empty paragraph is a blank line in what it follows
      if (cur && cur.key === key) { cur.lines.push(s); cur.lm.push(lm); cur.gap = Math.max(cur.gap, before); }
      else { cur = { key, p: { ...look, ...(startAt ? { listStart: startAt } : {}) }, marL: Math.max(0, marL), before: groups.length ? before : 0, gap: 0, lines: [s], lm: [lm] }; groups.push(cur); }
    }
    // the space before each paragraph of a run is the layer's Paragraph gap, so one layer keeps the run's rhythm
    for (const g of groups) { while (g.lines.length && !g.lines[g.lines.length - 1].trim()) g.lines.pop(); g.p.text = g.lines.join('\n');
      { let at = 0; const ms = []; g.lines.forEach((l, i) => { for (const m of g.lm[i] || []) ms.push({ ...m, a: m.a + at, b: m.b + at }); at += l.length + 1; }); if (ms.length) g.p.marks = ms; }
      if (g.gap > 0 && g.lines.length > 1) g.p.paraGap = Math.round(g.gap * 100) / 100; }
    const kept = groups.filter(g => g.p.text.trim()); if (!kept.length) return null;
    const ins = { l: num(body, 'lIns', 91440) / EMU, t: num(body, 'tIns', 45720) / EMU, r: num(body, 'rIns', 91440) / EMU, b: num(body, 'bIns', 45720) / EMU };
    // the box's own columns (columns.js), when it has them
    const nCol = Math.max(1, Math.min(12, Math.round(num(body, 'numCol', 1)))), cols = nCol > 1 ? { cols: nCol, colGap: Math.round(num(body, 'spcCol') / EMU * 100) / 100 } : null;
    return { groups: kept, box, ins, wrapNone: body?.getAttribute('wrap') === 'none', anchor: body?.getAttribute('anchor') || defaults.anchor || 't', cols };
  }
  // ----- one slide's layers -----
  async function slideParts(zip, part, ctx) {
    const sl = await zip.xml(part), rels = await relsOf(zip, part), tree = at(sl, 'cSld/spTree'), out = [];
    await walk(tree, rels, part, b => b, out, ctx, part);
    return { root: sl, rels, out };
  }
  // the placeholder a slide's shape stands in for, on the layout and the master
  const phOf = sp => at(sp, 'nvSpPr/nvPr/ph') || at(sp, 'nvPicPr/nvPr/ph') || at(sp, 'nvGraphicFramePr/nvPr/ph');
  function findPh(tree, ph) {
    if (!tree || !ph) return null; const type = ph.getAttribute('type') || 'body', idx = ph.getAttribute('idx');
    const all = []; const dig = el => { for (const c of el.children) { if (c.localName === 'grpSp') dig(c); else if (c.localName === 'sp') { const q = phOf(c); if (q) all.push([c, q]); } } }; dig(tree);
    return (idx != null && all.find(([, q]) => q.getAttribute('idx') === idx && (q.getAttribute('type') || 'body') === type))?.[0]
      || all.find(([, q]) => (q.getAttribute('type') || 'body') === type)?.[0]
      || (idx != null && all.find(([, q]) => q.getAttribute('idx') === idx))?.[0]
      || (['ctrTitle', 'title'].includes(type) && all.find(([, q]) => ['ctrTitle', 'title'].includes(q.getAttribute('type')))?.[0])
      || (['subTitle', 'obj', 'body'].includes(type) && all.find(([, q]) => ['body', 'obj', 'subTitle'].includes(q.getAttribute('type') || 'body'))?.[0]) || null;
  }
  async function walk(tree, rels, part, map, out, ctx, where) {
    for (const el of tree.children) {
      const n = el.localName;
      if (n === 'grpSp') { const inner = groupMap(at(el, 'grpSpPr/xfrm')); await walk(el, rels, part, b => map(inner(b)), out, ctx, where); continue; }
      if (n === 'AlternateContent') { const ch = kid(el, 'Choice'), fb = kid(el, 'Fallback'); await walk(fb || ch || el, rels, part, map, out, ctx, where); continue; }
      if (!['sp', 'cxnSp', 'pic', 'graphicFrame'].includes(n)) continue;
      const ph = phOf(el); if (ph && ctx.layoutish(where)) continue;  // the layout's and master's prompts are not drawn
      const lay = ph ? findPh(ctx.layoutTree, ph) : null, mas = ph ? findPh(ctx.masterTree, ph) || (lay ? findPh(ctx.masterTree, phOf(lay)) : null) : null;
      const xf = n === 'graphicFrame' ? kid(el, 'xfrm') : at(el, n === 'pic' ? 'spPr/xfrm' : 'spPr/xfrm') || at(el, 'grpSpPr/xfrm');
      let b0 = boxOf(xf) || boxOf(at(lay, 'spPr/xfrm')) || boxOf(at(mas, 'spPr/xfrm')); if (!b0) continue;
      const box = map(b0), name = (at(el, 'nvSpPr/cNvPr') || at(el, 'nvPicPr/cNvPr') || at(el, 'nvCxnSpPr/cNvPr') || at(el, 'nvGraphicFramePr/cNvPr'))?.getAttribute('name') || n;
      const T = ctx.T, style = kid(el, 'style'), spPr = kid(el, 'spPr');
      if (n === 'pic') { out.push({ kind: 'pic', name, box, rid: at(el, 'blipFill/blip')?.getAttributeNS(R_NS, 'embed'), crop: at(el, 'blipFill/srcRect'), rels, part,
        alpha: (() => { const a = at(el, 'blipFill/blip/alphaModFix'); return a ? num(a, 'amt', 1e5) / 1e5 : 1; })(), line: lineOf(kid(spPr, 'ln'), style, T), geom: at(spPr, 'prstGeom')?.getAttribute('prst') }); continue; }
      if (n === 'graphicFrame') {
        const tbl = at(el, 'graphic/graphicData/tbl');
        if (tbl) { tableParts(tbl, box, T, out, name, ctx.tableStyles); continue; }
        const what = at(el, 'graphic/graphicData')?.getAttribute('uri') || '';
        if (/chart/.test(what)) { const rid = at(el, 'graphic/graphicData/chart')?.getAttributeNS(R_NS, 'id'), cp = rels.get(rid)?.path, ch = cp ? await chartOf(ctx.zip, cp, T, box, name) : null;
          if (ch) { out.push(...ch); continue; } }
        out.push({ kind: 'standin', name, box, what: /chart/.test(what) ? 'Chart' : /diagram/.test(what) ? 'Diagram' : 'Embedded object' }); continue;
      }
      // a shape: its fill and outline from itself, else from its style's references
      const f0 = fillOf(spPr, T), fRef = kid(style, 'fillRef'), fill = f0 || (fRef && num(fRef, 'idx') > 0 ? { kind: 'solid', c: colourOf(fRef, T) || '#808080' } : null)
        || (lay || mas ? fillOf(kid(lay || mas, 'spPr'), T) : null);
      const line = lineOf(kid(spPr, 'ln'), style, T), geom = kid(spPr, 'prstGeom'), cust = kid(spPr, 'custGeom'), prst = geom?.getAttribute('prst') || (cust ? 'custom' : ph || n === 'sp' ? 'rect' : 'line');
      const adj = {}; for (const g of kids(kid(geom, 'avLst'), 'gd')) { const m = /val\s+(-?\d+)/.exec(g.getAttribute('fmla') || ''); if (m) adj[g.getAttribute('name')] = +m[1]; }
      const drawn = fill && fill.kind !== 'none' || line;
      if (drawn) out.push({ kind: 'shape', name, box, prst: n === 'cxnSp' && !geom ? 'line' : prst, adj, cust, fill, line, picFill: fill?.kind === 'pic' ? fill.rid : null, rels });
      // its words, on top
      const tx = kid(el, 'txBody');
      if (tx) {
        const type = ph?.getAttribute('type') || (ph ? 'body' : null), kindStyle = ['title', 'ctrTitle'].includes(type) ? 'titleStyle' : type && type !== 'sldNum' && type !== 'dt' && type !== 'ftr' ? 'bodyStyle' : 'otherStyle';
        const chain = [kid(kid(lay, 'txBody'), 'lstStyle'), kid(kid(mas, 'txBody'), 'lstStyle'), at(ctx.masterRoot, 'txStyles/' + kindStyle), ctx.deckStyle].filter(Boolean);
        const fRefT = kid(style, 'fontRef'), lb = kid(lay, 'txBody') || kid(mas, 'txBody'), lbBody = kid(lb, 'bodyPr');
        const bodyEl = kid(tx, 'bodyPr'); if (lbBody && bodyEl) for (const a of ['anchor', 'lIns', 'tIns', 'rIns', 'bIns', 'wrap']) if (!bodyEl.hasAttribute(a) && lbBody.hasAttribute(a)) bodyEl.setAttribute(a, lbBody.getAttribute(a));
        const t = textLayer(tx, box, chain, T, { colour: fRefT, font: fRefT?.getAttribute('idx') === 'major' ? '+mj-lt' : fRefT ? '+mn-lt' : null, anchor: ['title', 'ctrTitle'].includes(type) ? 'ctr' : null });
        if (t) out.push({ kind: 'text', name: name.replace(/ \d+$/, ''), title: ['title', 'ctrTitle'].includes(type), ...t });
      }
    }
  }
  function lineOf(ln, style, T) {
    const ref = kid(style, 'lnRef'), refIdx = num(ref, 'idx');
    if (ln && kid(ln, 'noFill')) return null;
    const f = fillOf(ln, T), c = f?.kind === 'solid' ? f.c : f?.kind === 'grad' ? f.stops[0].c : refIdx > 0 ? colourOf(ref, T) : null; if (!c) return null;
    const w = ln?.hasAttribute('w') ? num(ln, 'w') / EMU : refIdx > 0 ? T.lines[refIdx - 1] || 1 : 1;
    // a line in two colours keeps them, across or from its middle out
    const inside = ln?.getAttribute('algn') === 'in' ? { salign: 'in' } : {};
    const two = f?.kind === 'grad' && f.stops.length > 1 ? { sgrad: f.radial ? 'radial' : 'linear', stroke2: f.stops[f.stops.length - 1].c, sgradAngle: Math.round(f.angle * 100) / 100 } : {};
    return { c, w: Math.max(0.5, w), cap: { flat: 'butt', sq: 'square', rnd: 'round' }[ln?.getAttribute('cap')] || null, look: { ...(typeof Dashes !== 'undefined' ? Dashes.fromDeck(ln, Math.max(0.5, w)) : {}), ...two, ...inside } };
  }
  // a chart: its first series as a chart layer (columns, bars, a line, an area, a pie or a donut), from the numbers the
  // deck keeps with it, in its colours, with its title above it
  const CHART_KIND = { barChart: 'bar', bar3DChart: 'bar', lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', ofPieChart: 'pie', doughnutChart: 'donut', radarChart: 'line', scatterChart: 'line' };
  async function chartOf(zip, part, T, box, name) {
    const cs = await zip.xml(part), chart = kid(cs, 'chart'), plot = kid(chart, 'plotArea'); if (!plot) return null;
    const group = [...plot.children].find(c => CHART_KIND[c.localName]), ser = kid(group, 'ser'); if (!group || !ser) return null;
    let kind = CHART_KIND[group.localName]; if (kind === 'bar' && kid(group, 'barDir')?.getAttribute('val') === 'bar') kind = 'hbar';
    const pts = (el, cache) => { const c = el && (at(el, cache) || kid(el, cache.split('/')[0].replace('Ref', 'Lit'))); if (!c) return [];
      const out = []; for (const p of kids(c, 'pt')) out[num(p, 'idx')] = kid(p, 'v')?.textContent ?? ''; return out; };
    const cat = kid(ser, 'cat'), labels = pts(cat, 'strRef/strCache').length ? pts(cat, 'strRef/strCache') : pts(cat, 'numRef/numCache').length ? pts(cat, 'numRef/numCache') : pts(cat, 'multiLvlStrRef/multiLvlStrCache');
    const valEl = kid(ser, 'val') || kid(ser, 'yVal'), vals = pts(valEl, 'numRef/numCache'), fmt = at(valEl, 'numRef/numCache/formatCode')?.textContent || '';
    if (!vals.length) return null;
    const pct = /%/.test(fmt), places = (/\.(0+)/.exec(fmt) || [, ''])[1].length;
    const data = vals.map((v, i) => v === undefined || v === '' ? null : `${String(labels[i] ?? i + 1).replace(/[,\t:;]/g, ' ').trim()}, ${Math.round(+v * (pct ? 100 : 1) * 1e6) / 1e6}`).filter(Boolean).join('\n');
    const spColour = el => { const f = fillOf(kid(el, 'spPr'), T); return f?.kind === 'solid' ? f.c.slice(0, 7) : f?.kind === 'grad' ? f.stops[0].c.slice(0, 7) : null; };
    const main = spColour(ser) || '#' + (T.scheme.accent1 || '4472C4'), pie = kind === 'pie' || kind === 'donut';
    const each = pie ? vals.map((_, i) => { const dp = kids(ser, 'dPt').find(d => num(kid(d, 'idx'), 'val') === i); return (dp && spColour(dp)) || '#' + (T.scheme['accent' + (i % 6 + 1)] || '808080'); }) : null;
    const lbl = kid(ser, 'dLbls') || kid(group, 'dLbls'), showVal = kid(lbl, 'showVal')?.getAttribute('val') === '1' || (pie && kid(lbl, 'showPercent')?.getAttribute('val') === '1');
    const grid = !!at(plot, 'valAx/majorGridlines'), txt = fillOf(at(cs, 'txPr/p/pPr/defRPr'), T), ink = txt?.kind === 'solid' ? txt.c.slice(0, 7) : '#595959';
    // the title: the chart's own words, or its one series' name when the deck shows that
    const titled = kid(chart, 'title'), auto = kid(chart, 'autoTitleDeleted')?.getAttribute('val') !== '1' && kids(group, 'ser').length === 1;
    const title = titled ? [...titled.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('') || pts(kid(ser, 'tx'), 'strRef/strCache')[0] || '' : auto ? pts(kid(ser, 'tx'), 'strRef/strCache')[0] || '' : '';
    const th = title ? Math.min(box.h * .2, Math.max(16, box.h * .09)) : 0, parts = [];
    if (title) parts.push({ kind: 'text', name: `${name} title`, groups: [{ p: { text: title, font: T.fonts.mn || 'Inter', size: Math.round(th * .62 * 100) / 100, weight: 700, italic: false, tcase: 'none', align: 'center', lineh: 120, spacing: 0, fill: ink }, marL: 0, before: 0 }],
      box: { ...box, h: th }, ins: { l: 0, t: 0, r: 0, b: 0 }, wrapNone: false, anchor: 'ctr' });
    parts.push({ kind: 'chart', name, box: { ...box, y: box.y + th, h: box.h - th }, p: { ckind: kind, cdata: data, fill: main, ccolors: each ? each.join(' ') : '', ctext: ink, cgrow: 0,
      clabels: true, cvalues: showVal, cgrid: grid, csuf: pct ? '%' : '', cdec: pct ? Math.max(0, places - 2) : places } });
    return parts;
  }
  // a table: each cell a box with its fill and border, and its words, coloured by the table's style where the cell
  // says nothing itself. The style is the deck's own (tableStyles.xml), or the presentation apps' default one.
  const DEFAULT_TABLE = '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}';
  const ln = (w, c) => `<a:ln w="${w}"><a:solidFill><a:schemeClr val="${c}"/></a:solidFill></a:ln>`, fillX = (c, mod = '') => `<a:fill><a:solidFill><a:schemeClr val="${c}">${mod}</a:schemeClr></a:solidFill></a:fill>`;
  const BUILT_IN = `<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:tblStyle styleId="${DEFAULT_TABLE}">
    <a:wholeTbl><a:tcTxStyle><a:schemeClr val="dk1"/></a:tcTxStyle><a:tcStyle><a:tcBdr><a:insideH>${ln(12700, 'lt1')}</a:insideH><a:insideV>${ln(12700, 'lt1')}</a:insideV></a:tcBdr>${fillX('accent1', '<a:tint val="20000"/>')}</a:tcStyle></a:wholeTbl>
    <a:band1H><a:tcStyle><a:tcBdr/>${fillX('accent1', '<a:tint val="40000"/>')}</a:tcStyle></a:band1H><a:band1V><a:tcStyle><a:tcBdr/>${fillX('accent1', '<a:tint val="40000"/>')}</a:tcStyle></a:band1V>
    <a:lastCol><a:tcTxStyle b="on"><a:schemeClr val="lt1"/></a:tcTxStyle><a:tcStyle><a:tcBdr/>${fillX('accent1')}</a:tcStyle></a:lastCol>
    <a:firstCol><a:tcTxStyle b="on"><a:schemeClr val="lt1"/></a:tcTxStyle><a:tcStyle><a:tcBdr/>${fillX('accent1')}</a:tcStyle></a:firstCol>
    <a:lastRow><a:tcTxStyle b="on"><a:schemeClr val="lt1"/></a:tcTxStyle><a:tcStyle><a:tcBdr><a:top>${ln(38100, 'lt1')}</a:top></a:tcBdr>${fillX('accent1')}</a:tcStyle></a:lastRow>
    <a:firstRow><a:tcTxStyle b="on"><a:schemeClr val="lt1"/></a:tcTxStyle><a:tcStyle><a:tcBdr><a:bottom>${ln(38100, 'lt1')}</a:bottom></a:tcBdr>${fillX('accent1')}</a:tcStyle></a:firstRow>
  </a:tblStyle></a:tblStyleLst>`;
  function tableStyles(root) { const m = new Map(); for (const r of [root, new DOMParser().parseFromString(BUILT_IN, 'application/xml').documentElement]) for (const t of kids(r, 'tblStyle')) if (!m.has(t.getAttribute('styleId'))) m.set(t.getAttribute('styleId'), t); return m; }
  // how a table's words sit: the alignment most words have, and whether its numbers sit to the right on their own
  function alignOf(cells, head) {
    const NUM = typeof Table !== 'undefined' ? Table.NUM : /^[-+]?[\d.,]+%?$/, words = cells.filter(c => c.look && c.text.trim()), count = {};
    const nums = words.filter(c => c.ri >= head && NUM.test(c.text.trim())), rest = words.filter(c => !nums.includes(c));
    for (const c of rest) count[c.look.align || 'left'] = (count[c.look.align || 'left'] || 0) + 1;
    const talign = Object.entries(count).sort((x, y) => y[1] - x[1])[0]?.[0] || 'left';
    return { talign: talign === 'justify' ? 'left' : talign, tnum: nums.length > 0 && nums.every(c => c.look.align === 'right') && talign !== 'right' };
  }
  function tableParts(tbl, box, T, out, name, styles) {
    const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map(c => num(c, 'w') / EMU), rows = kids(tbl, 'tr'), pr0 = kid(tbl, 'tblPr'), on = a => pr0?.getAttribute(a) === '1';
    const style = styles?.get(kid(pr0, 'tableStyleId')?.textContent?.trim()) || null;
    // the style's parts that reach a cell, weakest first
    const partsAt = (ri, ci) => { if (!style) return []; const ps = ['wholeTbl'], hr = on('firstRow') ? 1 : 0, fc = on('firstCol') ? 1 : 0;
      if (on('bandRow') && ri >= hr) ps.push((ri - hr) % 2 ? 'band2H' : 'band1H'); if (on('bandCol') && ci >= fc) ps.push((ci - fc) % 2 ? 'band2V' : 'band1V');
      if (on('lastCol') && ci === cols.length - 1) ps.push('lastCol'); if (on('firstCol') && ci === 0) ps.push('firstCol');
      if (on('lastRow') && ri === rows.length - 1) ps.push('lastRow'); if (on('firstRow') && ri === 0) ps.push('firstRow');
      return ps.map(n => kid(style, n)).filter(Boolean); };
    let y = box.y; const cells = [], grid = rows.map(() => cols.map(() => '')), at0 = out.length;
    rows.forEach((tr, ri) => { const h = num(tr, 'h') / EMU; let x = box.x;
      kids(tr, 'tc').forEach((tc, ci) => { const span = num(tc, 'gridSpan', 1), rspan = num(tc, 'rowSpan', 1), w = cols.slice(ci, ci + span).reduce((s, v) => s + v, 0) || cols[ci] || 0;
        if (tc.getAttribute('hMerge') === '1' || tc.getAttribute('vMerge') === '1') { if (grid[ri]) grid[ri][ci] = tc.getAttribute('hMerge') === '1' ? '<' : '^'; x += cols[ci] || 0; return; }
        const hh = rows.slice(ri, ri + rspan).reduce((s, r) => s + num(r, 'h') / EMU, 0) || h, pr = kid(tc, 'tcPr'), cb = { x, y, w, h: hh, rot: 0, fh: false, fv: false }, sp = partsAt(ri, ci);
        let fill = fillOf(pr, T), line = lineOf(kid(pr, 'lnB') || kid(pr, 'lnT') || kid(pr, 'lnL'), null, T), hex = null, bold = false;
        for (const part of sp) { const ts = kid(part, 'tcStyle'), tx = kid(part, 'tcTxStyle');
          if (!kid(pr, 'solidFill') && !kid(pr, 'gradFill') && !kid(pr, 'noFill')) { const f = fillOf(kid(ts, 'fill'), T); if (f) fill = f; }
          const bd = kid(ts, 'tcBdr'), e = bd && ['bottom', 'insideH', 'top', 'insideV', 'left'].map(n => at(bd, n + '/ln')).find(Boolean); if (e && !kid(pr, 'lnB')) line = lineOf(e, null, T);
          if (tx) { hex = colourOf(tx, T) || hex; if (tx.getAttribute('b') === 'on') bold = true; } }
        const cell = { ri, ci, span, rspan, fill: fill || { kind: 'none' }, line: line || (style ? null : { c: '#bfbfbf', w: 1 }), hex, bold, pad: num(pr, 'marL', 91440) / EMU, text: '' }; cells.push(cell);
        for (let a = 0; a < rspan; a++) for (let b = 0; b < span; b++) if ((a || b) && grid[ri + a]) grid[ri + a][ci + b] = b ? '<' : '^';
        out.push({ kind: 'shape', name: `${name} cell ${ri + 1}.${ci + 1}`, box: cb, prst: 'rect', adj: {}, fill: cell.fill, line: cell.line });
        const tx = kid(tc, 'txBody');
        if (tx) { let bp = kid(tx, 'bodyPr'); if (!bp) { bp = tx.ownerDocument.createElementNS(tx.namespaceURI, 'a:bodyPr'); tx.prepend(bp); }
          for (const [a, m] of [['lIns', 'marL'], ['rIns', 'marR'], ['tIns', 'marT'], ['bIns', 'marB']]) if (pr?.hasAttribute(m)) bp.setAttribute(a, pr.getAttribute(m));
          if (pr?.getAttribute('anchor')) bp.setAttribute('anchor', pr.getAttribute('anchor'));
          const t = textLayer(tx, cb, [], T, { sz: 1800, hex, b: bold }); if (t) { out.push({ kind: 'text', name: `${name} ${ri + 1}.${ci + 1}`, ...t }); cell.text = t.groups.map(g => g.p.text).join('\n'); cell.look = t.groups[0].p; } }
        grid[ri][ci] = cell.text; x += w; });
      y += h; });
    // a table whose cells look as one table layer can show them (one fill for its header, one or two for its rows
    // in turn, one line, one look of words) comes in as one: its cells stay a table to edit
    const solidOf = f => f?.kind === 'solid' ? f.c : f?.kind === 'none' ? '#ffffff00' : null;
    // a header the table does not mark as one: a first row all in a fill no other row has (as some apps write it)
    const fillRow = r => new Set(cells.filter(c => c.ri === r).map(c => String(solidOf(c.fill)).toLowerCase())), rest = new Set(cells.filter(c => c.ri > 0).map(c => String(solidOf(c.fill)).toLowerCase()));
    const head = on('firstRow') ? 1 : rows.length > 1 && fillRow(0).size === 1 && !rest.has([...fillRow(0)][0]) ? 1 : 0;
    const role = c => c.ri < head ? 'h' : (c.ri - head) % 2 ? 'b2' : 'b1', fills = {}, inks = {}, sizes = [], lines = new Map(), fonts = new Set(); let ok = cells.length > 0;
    for (const c of cells) { const f = solidOf(c.fill); if (f == null) { ok = false; break; } (fills[role(c)] ||= new Set()).add(f.toLowerCase());
      if (c.look) { (inks[c.ri < head ? 'h' : 'b'] ||= new Set()).add(String(c.look.fill).toLowerCase()); sizes.push(+c.look.size || 0); fonts.add(c.look.font); }
      const lk = c.line ? `${String(c.line.c).toLowerCase()}|${Math.round((c.line.w || 1) * 4) / 4}` : 'none'; if (c.ri >= head) lines.set(lk, (lines.get(lk) || 0) + 1); }
    // the lines the body's cells have most (a header's heavier rule under it is a style's, not the grid's)
    if (ok && Object.values(fills).every(x => x.size === 1) && Object.values(inks).every(x => x.size === 1) && fonts.size <= 1) {
      const one = k => [...(fills[k] || [])][0], ln = [...lines.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || 'none', [lc, lw] = ln === 'none' ? ['#d5dae2', 0] : ln.split('|'), sz = sizes.length ? sizes.sort((a, b) => a - b)[sizes.length >> 1] : 18 / 0.75;
      const body = one('b1') || '#ffffff', band = one('b2') && one('b2') !== body ? one('b2') : '';
      const write = typeof Table !== 'undefined' ? Table.write(grid) : grid.map(r => r.join(' | ')).join('\n');
      out.length = at0;
      out.push({ kind: 'table', name, box: { x: box.x, y: box.y, w: cols.reduce((a, b) => a + b, 0) || box.w, h: rows.reduce((a, r) => a + num(r, 'h') / EMU, 0) || box.h, rot: 0, fh: false, fv: false },
        p: { tcells: write, thead: head, tfill: body, tband: band, theadFill: one('h') || body, ttext: [...(inks.b || ['#000000'])][0], theadText: [...(inks.h || inks.b || ['#000000'])][0],
          tline: lc, tlineW: +lw, tgrid: +lw > 0 ? 'all' : 'none', tcols: cols.map(c => Math.round(c * 100) / 100).join(' '), tpad: Math.round((cells[0].pad || 9.6) * 100) / 100,
          tsize: Math.round(sz * 100) / 100, font: [...fonts][0] || 'Inter', ...alignOf(cells, head), tradius: 0 } });
    }
  }
  // ----- making the layers -----
  async function asset(zip, rels, rid, crop, cache) {
    const r = rels.get(rid); if (!r) return null; if (cache.has(r.path + '|' + crop)) return cache.get(r.path + '|' + crop);
    const ext = r.path.split('.').pop().toLowerCase(), type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' }[ext];
    if (!type) { cache.set(r.path + '|' + crop, null); return null; }
    let bytes = await zip.read(r.path); if (!bytes) return null;
    const c = crop ? ['l', 't', 'r', 'b'].map(k => num(crop, k) / 1e5) : null;
    if (c && c.some(v => v)) { // cut to what the slide shows of it
      const im = await createImageBitmap(new Blob([bytes], { type })), x0 = c[0] * im.width, y0 = c[1] * im.height, w = Math.max(1, im.width * (1 - c[0] - c[2])), h = Math.max(1, im.height * (1 - c[1] - c[3]));
      const cv = document.createElement('canvas'); cv.width = Math.round(w); cv.height = Math.round(h); cv.getContext('2d').drawImage(im, x0, y0, w, h, 0, 0, cv.width, cv.height);
      bytes = new Uint8Array(await (await new Promise(res => cv.toBlob(res, 'image/png'))).arrayBuffer());
    }
    const [id] = await addAssets([new File([bytes], r.path.split('/').pop().replace(/\.\w+$/, '') + (c && c.some(v => v) ? '.png' : '.' + ext), { type: c && c.some(v => v) ? 'image/png' : type })]);
    cache.set(r.path + '|' + crop, id ?? null); return id ?? null;
  }
  const centre = (b, ox, oy) => ({ x: ox + b.x + b.w / 2, y: oy + b.y + b.h / 2, rotation: Math.round(b.rot * 100) / 100, ...(b.fh ? { sx: -1 } : {}), ...(b.fv ? { sy: -1 } : {}) });
  async function make(parts, F, ox, oy, zip, cache, notes) {
    const put = (type, p, name) => { const L = makeLayer(type, p, name); L.parent = F.id; return L; };
    for (const q of parts) {
      const b = q.box, w = Math.max(1, Math.abs(b.w)), h = Math.max(1, Math.abs(b.h)), pos = centre(b, ox, oy);
      if (q.kind === 'pic') {
        const id = await asset(zip, q.rels, q.rid, q.crop, cache);
        if (id == null) { notes.pictures++; put('rect', { ...pos, w, h, fill: '#d9d9d9', radius: 0 }, `${q.name} (picture this browser cannot show)`); continue; }
        put('image', { asset: id, ...pos, w, h, opacity: q.alpha, radius: q.geom === 'ellipse' ? Math.min(w, h) / 2 : 0,
          ...(q.line ? { stroke: q.line.c, strokeWidth: q.line.w } : { strokeWidth: 0 }) }, q.name);
      } else if (q.kind === 'table') {
        put('table', { ...pos, w, h, ...q.p }, q.name);
      } else if (q.kind === 'chart') {
        put('chart', { ...NEW_LAYER.chart, ...pos, w, h, ...q.p }, q.name);
      } else if (q.kind === 'standin') {
        notes.standins.push(q.what);
        put('rect', { ...pos, w, h, fill: '#ececec', stroke: '#b3b3b3', strokeWidth: 2, radius: 6 }, `${q.what} (stand-in)`);
        put('text', { ...pos, rotation: 0, text: `${q.what}: not brought in`, size: Math.max(12, Math.min(28, h / 6)), weight: 400, fill: '#6b6b6b', font: 'Inter' }, `${q.what} label`);
      } else if (q.kind === 'shape') {
        const fp = q.fill?.kind === 'group' ? { fill: '#00000000' } : fillProps(q.fill), st = q.line ? { stroke: q.line.c, strokeWidth: Math.round(q.line.w * 100) / 100, ...(q.line.cap ? { cap: q.line.cap } : {}), ...(q.line.look || {}) } : { strokeWidth: 0 };
        if (q.picFill) { const id = await asset(zip, q.rels, q.picFill, null, cache); if (id != null) { put('image', { asset: id, ...pos, w, h, ...st }, q.name); continue; } }
        if (q.prst === 'rect' || q.prst === 'roundRect' || q.prst === 'snip1Rect' || q.prst === 'flowChartProcess' || q.prst === 'flowChartAlternateProcess') {
          put('rect', { ...pos, w, h, radius: q.prst === 'roundRect' || q.prst === 'flowChartAlternateProcess' ? Math.round((q.adj.adj ?? 16667) / 1e5 * Math.min(w, h) * 100) / 100 : 0, ...fp, ...st }, q.name); continue; }
        if (q.prst === 'ellipse' || q.prst === 'flowChartConnector') { put('ellipse', { ...pos, w, h, ...fp, ...st }, q.name); continue; }
        if (q.prst === 'line' || q.prst === 'straightConnector1' || /^(bent|curved)Connector/.test(q.prst)) {
          const W = Math.max(1, b.w), H = Math.max(1, b.h);
          put('path', { ...pos, rotation: pos.rotation, w: W, h: H, vb: `0 0 ${W} ${H}`, pathd: `M0 0 L${W} ${H}`, pfill: false, stroke: q.line?.c || '#000000', strokeWidth: q.line?.w || 1, cap: q.line?.cap || 'butt', join: 'miter', ...(q.line?.look || {}) }, q.name); continue; }
        const d = q.prst === 'custom' ? custom(q.cust, w, h) : preset(q.prst, w, h, q.adj);
        if (!d) notes.approx++;
        put('path', { ...pos, w, h, vb: `0 0 ${w} ${h}`, pathd: d || `M0 0 L${w} 0 L${w} ${h} L0 ${h} Z`, pfill: !!fp.fill && fp.fill !== '#00000000', ...fp, ...st, cap: q.line?.cap || 'round', join: 'miter' }, q.name);
      } else if (q.kind === 'text') {
        const inner = Math.max(10, w - q.ins.l - q.ins.r), made = [];
        for (const g of q.groups) {
          const avail = Math.max(10, inner - g.marL), L = put('text', { ...pos, ...g.p, ...(q.cols && !q.wrapNone ? q.cols : {}), wrapW: q.wrapNone ? 0 : Math.round(avail) }, q.name + (q.groups.length > 1 ? ` ${made.length + 1}` : ''));
          await Fonts.ready?.([L]);
          const bx = bounds(L, 0); if (!q.wrapNone || bx.w <= avail) L.p.wrapW = Math.round(Math.max(avail, bx.w)); else L.p.wrapW = 0;
          made.push({ L, g, w: bounds(L, 0).w, h: bounds(L, 0).h, avail });
        }
        // stacked from the top of the box, the middle or the bottom, as the box anchors its words; turned with the box
        const total = made.reduce((t, m) => t + m.g.before + m.h, 0), a = b.rot * Math.PI / 180;
        let y = q.anchor === 'ctr' ? (q.ins.t - q.ins.b) / 2 - total / 2 : q.anchor === 'b' ? h / 2 - q.ins.b - total : -h / 2 + q.ins.t;
        for (const m of made) {
          y += m.g.before; const left = -w / 2 + q.ins.l + m.g.marL, L = m.L;
          const lx = L.p.wrapW > 0 ? left + L.p.wrapW / 2 : L.p.align === 'center' ? (left + w / 2 - q.ins.r) / 2 : L.p.align === 'right' ? w / 2 - q.ins.r - m.w / 2 : left + m.w / 2, ly = y + m.h / 2;
          L.p.x = Math.round((pos.x + lx * Math.cos(a) - ly * Math.sin(a)) * 100) / 100; L.p.y = Math.round((pos.y + lx * Math.sin(a) + ly * Math.cos(a)) * 100) / 100;
          delete L.p.sx; delete L.p.sy; y += m.h;
        }
      }
    }
  }
  // ----- the deck -----
  async function read(bytes) {
    const zip = await unzip(bytes), pres = await zip.xml('ppt/presentation.xml'); if (!pres) throw new Error('That is not a slide deck: it has no presentation in it');
    const prels = await relsOf(zip, 'ppt/presentation.xml'), sz = kid(pres, 'sldSz'), W = num(sz, 'cx', 12192000) / EMU, H = num(sz, 'cy', 6858000) / EMU;
    const ids = kids(kid(pres, 'sldIdLst'), 'sldId').map(s => prels.get(s.getAttributeNS(R_NS, 'id'))?.path).filter(Boolean);
    const deckStyle = kid(pres, 'defaultTextStyle'), tsp = relOfType(prels, 'tableStyles');
    return { zip, W, H, slides: ids, deckStyle, tableStyles: tableStyles(tsp ? await zip.xml(tsp) : null) };
  }
  async function openDeck(bytes, name = 'deck.pptx') {
    const D = await read(bytes); if (!D.slides.length) throw new Error('The deck has no slides');
    commit(); const h0 = hi;
    const empty = !S.layers.length, gap = Math.round(Math.max(60, D.W * .06)), cols = Math.max(1, Math.min(D.slides.length, empty ? 3 : 3, Math.floor((8192 - gap) / (D.W + gap)) || 1));
    const rows = Math.ceil(D.slides.length / cols), gw = cols * D.W + (cols + 1) * gap, gh = rows * D.H + (rows + 1) * gap;
    let top = gap, left = gap;
    if (empty) resizeComp(Math.min(8192, gw), Math.min(8192, gh), 'keep');
    else { top = S.h + gap; S.w = Math.min(8192, Math.max(S.w, Math.round(gw))); S.h = Math.min(8192, Math.round(top + gh - gap)); }
    const cache = new Map(), notes = { pictures: 0, standins: [], approx: 0 }, frames = [];
    for (let i = 0; i < D.slides.length; i++) {
      const part = D.slides[i], srels = await relsOf(D.zip, part), lp = relOfType(srels, 'slideLayout'), layout = lp ? await D.zip.xml(lp) : null;
      const mp = lp ? relOfType(await relsOf(D.zip, lp), 'slideMaster') : null, master = mp ? await D.zip.xml(mp) : null, T = await themeOf(D.zip, mp || part, master);
      const ctx = { zip: D.zip, T, layoutTree: at(layout, 'cSld/spTree'), masterTree: at(master, 'cSld/spTree'), masterRoot: master, deckStyle: D.deckStyle, tableStyles: D.tableStyles, layoutish: w => w !== part };
      const sl = await D.zip.xml(part);
      // the slide's ground: its own, else the layout's, else the master's
      let bg = null; for (const r of [sl, layout, master]) { const b = at(r, 'cSld/bg'); if (!b) continue; const pr = kid(b, 'bgPr'), ref = kid(b, 'bgRef');
        bg = pr ? fillOf(pr, T) : ref ? { kind: 'solid', c: colourOf(ref, T) || '#ffffff' } : null; if (bg) { bg.rels = r === sl ? srels : r === layout ? await relsOf(D.zip, lp) : await relsOf(D.zip, mp); break; } }
      const c = i % cols, r = Math.floor(i / cols), fx = left + c * (D.W + gap), fy = top + r * (D.H + gap), title = `Slide ${i + 1}`;
      const F = makeLayer('group', { x: fx + D.W / 2, y: fy + D.H / 2, w: D.W, h: D.H, ax: fx + D.W / 2, ay: fy + D.H / 2, w0: D.W, h0: D.H, frame: true, clip: true,
        ffill: bg?.kind === 'solid' ? bg.c : bg?.kind === 'grad' ? bg.stops[0].c : '#ffffff' }, title); frames.push(F);
      const parts = [];
      if (bg?.kind === 'grad') parts.push({ kind: 'shape', name: 'Background', box: { x: 0, y: 0, w: D.W, h: D.H, rot: 0 }, prst: 'rect', adj: {}, fill: bg, line: null });
      if (bg?.kind === 'pic') parts.push({ kind: 'pic', name: 'Background', box: { x: 0, y: 0, w: D.W, h: D.H, rot: 0 }, rid: bg.rid, rels: bg.rels, alpha: 1, line: null });
      // what the master and the layout put on every slide, unless the slide or the layout hides it
      const show = el => el?.getAttribute('showMasterSp') !== '0';
      if (show(sl) && show(layout) && master) { const o = []; await walk(ctx.masterTree, await relsOf(D.zip, mp), mp, x => x, o, ctx, mp); parts.push(...o); }
      if (show(sl) && layout) { const o = []; await walk(ctx.layoutTree, await relsOf(D.zip, lp), lp, x => x, o, ctx, lp); parts.push(...o); }
      const own = []; await walk(at(sl, 'cSld/spTree'), srels, part, x => x, own, ctx, part); parts.push(...own);
      await make(parts, F, fx, fy, D.zip, cache, notes);
      const head = own.find(q => q.kind === 'text' && q.title); if (head) F.name = `${i + 1}. ${head.groups[0].p.text.split('\n')[0].slice(0, 48)}`;
    }
    tidyGroups(); setSelection(frames.map(F => F.id)); refresh(true); commit();
    // the whole deck is one step of undo
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    const st = notes.standins.length, said = [`Opened ${name}: ${D.slides.length} slide${D.slides.length === 1 ? '' : 's'} as frames`];
    if (st) said.push(`${st} chart${st === 1 ? ' or diagram' : 's or diagrams'} came in as ${st === 1 ? 'a stand-in' : 'stand-ins'}`);
    if (notes.pictures) said.push(`${notes.pictures} picture${notes.pictures === 1 ? '' : 's'} in a kind this browser cannot show came in as grey boxes`);
    if (notes.approx) said.push(`${notes.approx} shape${notes.approx === 1 ? '' : 's'} with no drawing of ${notes.approx === 1 ? 'its' : 'their'} own came in as rectangles`);
    status(said.join('; '));
    return { slides: D.slides.length, size: [Math.round(D.W), Math.round(D.H)], frames: frames.map(F => F.name), standins: notes.standins, pictures_not_shown: notes.pictures, approximated: notes.approx, layers: S.layers.filter(L => frames.some(F => F.id === L.parent)).length };
  }
  async function open(files) {
    for (const f of files.filter(takes)) { try { await openDeck(new Uint8Array(await f.arrayBuffer()), f.name); } catch (e) { UI.alert('Could not open ' + f.name, e.message); } }
    const rest = files.filter(f => !takes(f)); if (rest.length) await importAt(rest);
  }
  const takes = f => /\.pptx$/i.test(f.name);
  (window.FILE_OPENERS ||= []).push({ takes, open, accept: '.pptx' });
  COMMANDS.push({ group: 'File', label: 'Open a slide deck (.pptx) as frames…', keys: [], run: () => { const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.pptx' });
    inp.onchange = () => inp.files.length && open([...inp.files]); inp.click(); } });
  Object.assign(LIVE.ops, {
    import_slides: async a => {
      const bytes = a?.url ? new Uint8Array(await (await fetch(a.url)).arrayBuffer()) : Uint8Array.from(atob(a?.pptx || ''), c => c.charCodeAt(0));
      return { ok: true, ...(await openDeck(bytes, a?.name || 'deck.pptx')) };
    },
  });
  return { openDeck, read, takes };
})();
