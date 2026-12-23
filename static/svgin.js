// ---------- SVG files as shapes ----------
// An SVG file (a logo, an icon, an illustration from another design or drawing tool) comes in as shapes you can
// change: each path, rectangle, circle, ellipse, line, polyline and polygon becomes a line layer with its own fill and
// outline, its colours from the file's attributes, its style sheet and its inline styles, and every transform worked
// into its points, so it looks as it did. Linear and radial gradients come in as two-colour gradients, text as text
// layers, and <use> copies as their shapes. They land in one group named after the file, at the file's own size (or
// smaller, to fit the canvas). A file that leans on what shapes cannot carry (clip paths, masks, filters, patterns,
// embedded pictures) comes in as a picture instead, and the status says why. Dropping an .svg on the window or
// pasting SVG text does this; agents use import_svg.
const SvgIn = (() => {
  const MAX = 600;                                       // shapes at most; past that it comes in as a picture
  const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
  const len = (v, d = 0) => { const s = String(v ?? '').trim(); if (!s) return d; const n = parseFloat(s); if (!Number.isFinite(n)) return d;
    return /pt$/.test(s) ? n * 4 / 3 : /pc$/.test(s) ? n * 16 : /mm$/.test(s) ? n * 96 / 25.4 : /cm$/.test(s) ? n * 96 / 2.54 : /in$/.test(s) ? n * 96 : n; };
  // ----- matrices [a b c d e f] -----
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ID = [1, 0, 0, 1, 0, 0];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  function parseTransform(s) {
    let m = ID; const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g; let r;
    while ((r = re.exec(String(s || '')))) {
      const a = r[2].split(/[\s,]+/).filter(Boolean).map(Number), k = r[1];
      let t = ID;
      if (k === 'matrix' && a.length >= 6) t = a.slice(0, 6);
      else if (k === 'translate') t = [1, 0, 0, 1, a[0] || 0, a[1] || 0];
      else if (k === 'scale') t = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
      else if (k === 'rotate') { const q = (a[0] || 0) * Math.PI / 180, c = Math.cos(q), sn = Math.sin(q), cx = a[1] || 0, cy = a[2] || 0;
        t = mul(mul([1, 0, 0, 1, cx, cy], [c, sn, -sn, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]); }
      else if (k === 'skewX') t = [1, 0, Math.tan((a[0] || 0) * Math.PI / 180), 1, 0, 0];
      else if (k === 'skewY') t = [1, Math.tan((a[0] || 0) * Math.PI / 180), 0, 1, 0, 0];
      m = mul(m, t);
    }
    return m;
  }
  // ----- path data: every command as absolute moves, lines and cubic curves -----
  function segments(d) {
    const tok = String(d || '').match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    const out = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lc = null, lq = null;
    const n = () => +tok[i++], more = () => i < tok.length && !/[A-Za-z]/.test(tok[i]);
    const C = (x1, y1, x2, y2, px, py) => out.push(['C', x1, y1, x2, y2, px, py]);
    function arc(rx, ry, rot, large, sweep, px, py) {
      if (!rx || !ry) return out.push(['L', px, py]);
      const ph = rot * Math.PI / 180, cp = Math.cos(ph), sp = Math.sin(ph), dx = (x - px) / 2, dy = (y - py) / 2;
      const x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy; rx = Math.abs(rx); ry = Math.abs(ry);
      const lam = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
      const sgn = large === sweep ? -1 : 1, nn = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, dd = rx * rx * y1 * y1 + ry * ry * x1 * x1;
      const co = sgn * Math.sqrt(Math.max(0, nn / (dd || 1))), cx1 = co * rx * y1 / ry, cy1 = -co * ry * x1 / rx;
      const cx = cp * cx1 - sp * cy1 + (x + px) / 2, cy = sp * cx1 + cp * cy1 + (y + py) / 2;
      const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry); let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
      if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
      const k = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2))), d1 = dt / k, h = 4 / 3 * Math.tan(d1 / 4);
      const at = a => [cx + rx * Math.cos(a) * cp - ry * Math.sin(a) * sp, cy + rx * Math.cos(a) * sp + ry * Math.sin(a) * cp];
      const dv = a => [-rx * Math.sin(a) * cp - ry * Math.cos(a) * sp, -rx * Math.sin(a) * sp + ry * Math.cos(a) * cp];
      for (let j = 0; j < k; j++) { const a0 = t1 + j * d1, a1 = a0 + d1, p0 = at(a0), p1 = at(a1), v0 = dv(a0), v1 = dv(a1);
        C(p0[0] + h * v0[0], p0[1] + h * v0[1], p1[0] - h * v1[0], p1[1] - h * v1[1], p1[0], p1[1]); }
    }
    while (i < tok.length) {
      if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++]; else if (!cmd) { i++; continue; }
      const rel = cmd !== cmd.toUpperCase(), K = cmd.toUpperCase(), ox = () => rel ? x : 0, oy = () => rel ? y : 0;
      if (K === 'Z') { out.push(['Z']); x = sx; y = sy; lc = lq = null; continue; }
      if (!more()) { i++; continue; }
      do {
        if (K === 'M') { x = ox() + n(); y = oy() + n(); sx = x; sy = y; out.push(['M', x, y]); lc = lq = null; cmd = rel ? 'l' : 'L'; break; }
        else if (K === 'L') { x = ox() + n(); y = oy() + n(); out.push(['L', x, y]); lc = lq = null; }
        else if (K === 'H') { x = ox() + n(); out.push(['L', x, y]); lc = lq = null; }
        else if (K === 'V') { y = oy() + n(); out.push(['L', x, y]); lc = lq = null; }
        else if (K === 'C') { const a = [ox() + n(), oy() + n()], b = [ox() + n(), oy() + n()], p = [ox() + n(), oy() + n()]; C(...a, ...b, ...p); x = p[0]; y = p[1]; lc = b; lq = null; }
        else if (K === 'S') { const a = lc ? [2 * x - lc[0], 2 * y - lc[1]] : [x, y], b = [ox() + n(), oy() + n()], p = [ox() + n(), oy() + n()]; C(...a, ...b, ...p); x = p[0]; y = p[1]; lc = b; lq = null; }
        else if (K === 'Q' || K === 'T') {
          const q = K === 'Q' ? [ox() + n(), oy() + n()] : lq ? [2 * x - lq[0], 2 * y - lq[1]] : [x, y], p = [ox() + n(), oy() + n()];
          C(x + 2 / 3 * (q[0] - x), y + 2 / 3 * (q[1] - y), p[0] + 2 / 3 * (q[0] - p[0]), p[1] + 2 / 3 * (q[1] - p[1]), p[0], p[1]); x = p[0]; y = p[1]; lq = q; lc = null; }
        else if (K === 'A') { const rx = n(), ry = n(), rot = n(), la = n(), sw = n(), p = [ox() + n(), oy() + n()]; arc(rx, ry, rot, !!la, !!sw, p[0], p[1]); x = p[0]; y = p[1]; lc = lq = null; }
        else { i++; break; }
      } while (more());
    }
    return out;
  }
  const r3 = v => Math.round(v * 1000) / 1000;
  // the segments through a matrix, as path data, and the box round them
  // (the path's own units start at the box's top left, as a drawn line's do, so fills and gradients line up)
  function place(segs, m) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const pts = segs.map(s => { const q = []; for (let i = 1; i < s.length; i += 2) { const [a, b] = ap(m, s[i], s[i + 1]); q.push(a, b);
      if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; } return [s[0], q]; });
    if (!(x1 >= x0)) return { d: '', box: null };
    const P = (q, i) => `${r3(q[i] - x0)} ${r3(q[i + 1] - y0)}`;
    const d = pts.map(([k, q]) => k === 'Z' ? 'Z' : k === 'C' ? `C${P(q, 0)} ${P(q, 2)} ${P(q, 4)}` : `${k}${P(q, 0)}`).join(' ');
    return { d, box: { x0, y0, x1, y1 } };
  }
  // ----- a shape element's geometry as path data -----
  function geometry(el) {
    const a = k => el.getAttribute(k), t = el.localName;
    if (t === 'path') return a('d') || '';
    if (t === 'rect') {
      const x = len(a('x')), y = len(a('y')), w = len(a('width')), h = len(a('height')); if (!(w > 0 && h > 0)) return '';
      let rx = a('rx') != null ? len(a('rx')) : a('ry') != null ? len(a('ry')) : 0, ry = a('ry') != null ? len(a('ry')) : rx;
      rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
      if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
    }
    if (t === 'circle' || t === 'ellipse') {
      const cx = len(a('cx')), cy = len(a('cy')), rx = t === 'circle' ? len(a('r')) : len(a('rx')), ry = t === 'circle' ? rx : len(a('ry')); if (!(rx > 0 && ry > 0)) return '';
      return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
    }
    if (t === 'line') return `M${len(a('x1'))} ${len(a('y1'))}L${len(a('x2'))} ${len(a('y2'))}`;
    if (t === 'polyline' || t === 'polygon') { const p = (a('points') || '').trim().split(/[\s,]+/).map(Number); if (p.length < 4) return '';
      let d = `M${p[0]} ${p[1]}`; for (let i = 2; i + 1 < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`; return t === 'polygon' ? d + 'Z' : d; }
    return '';
  }
  // ----- styles: attributes, then the style sheet, then the inline style -----
  const INHERIT = ['fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-anchor', 'visibility', 'color', 'stroke-linecap', 'stroke-linejoin'];
  const OWN = ['opacity', 'display', 'transform', 'clip-path', 'mask', 'filter'];
  function sheet(doc) {
    const rules = [];
    for (const st of doc.querySelectorAll('style')) {
      const css = st.textContent.replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
        const decl = Object.fromEntries(m[2].split(';').map(s => s.split(':')).filter(p => p.length >= 2).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()]));
        for (const sel of m[1].split(',').map(s => s.trim()).filter(Boolean)) rules.push({ sel, decl, spec: (sel.match(/#/g) || []).length * 100 + (sel.match(/\./g) || []).length * 10 + 1 });
      }
    }
    return rules.sort((a, b) => a.spec - b.spec);
  }
  function styleOf(el, rules) {
    const s = {};
    for (const k of [...INHERIT, ...OWN]) { const v = el.getAttribute(k); if (v != null) s[k] = v; }
    for (const r of rules) { try { if (el.matches(r.sel)) Object.assign(s, r.decl); } catch { /* a selector the browser cannot read */ } }
    for (const part of (el.getAttribute('style') || '').split(';')) { const [k, ...v] = part.split(':'); if (k && v.length) s[k.trim().toLowerCase()] = v.join(':').trim(); }
    return s;
  }
  // a colour as #rrggbb with its alpha, or a gradient's id, or none
  const ctx = document.createElement('canvas').getContext('2d');
  function paint(v, color) {
    v = String(v ?? '').trim(); if (!v || v === 'none' || v === 'transparent') return null;
    const u = /^url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/.exec(v); if (u) return { ref: u[1] };
    if (v === 'currentColor') v = color || '#000000';
    ctx.fillStyle = '#000000'; ctx.fillStyle = v; const c = ctx.fillStyle;
    if (c.startsWith('#')) return { hex: c, a: 1 };
    const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(',').map(Number);
    return { hex: '#' + [r, g, b].map(q => Math.round(q).toString(16).padStart(2, '0')).join(''), a };
  }
  // a gradient as two colours and an angle (its first and last stops)
  function gradient(doc, id, seen = new Set()) {
    const el = doc.getElementById(id); if (!el || seen.has(id)) return null; seen.add(id);
    let stops = [...el.querySelectorAll('stop')];
    const href = el.getAttribute('href') || el.getAttribute('xlink:href');
    if (!stops.length && href?.startsWith('#')) { const g = gradient(doc, href.slice(1), seen); if (g) return { ...g, kind: el.localName === 'radialGradient' ? 'radial' : g.kind }; }
    if (!stops.length) return null;
    const col = s => { const st = styleOf(s, []); return paint(st['stop-color'] || s.getAttribute('stop-color') || '#000', null)?.hex || '#000000'; };
    const kind = el.localName === 'radialGradient' ? 'radial' : 'linear';
    const x1 = num(el.getAttribute('x1'), 0), y1 = num(el.getAttribute('y1'), 0), x2 = num(el.getAttribute('x2'), 1), y2 = num(el.getAttribute('y2'), 0);
    return { kind, c1: col(stops[0]), c2: col(stops[stops.length - 1]), angle: Math.round(Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI) };
  }
  // ----- reading the file -----
  function read(text) {
    const doc = new DOMParser().parseFromString(String(text || ''), 'image/svg+xml'), root = doc.documentElement;
    if (!root || root.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('It is not an SVG file this can read');
    const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const hasVB = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0;
    const W = len(root.getAttribute('width')) || (hasVB ? vb[2] : 300), H = len(root.getAttribute('height')) || (hasVB ? vb[3] : 150);
    // the viewBox fitted into the file's own size, centred (the default way SVG fits it)
    let base = ID; if (hasVB) { const s = Math.min(W / vb[2], H / vb[3]); base = [s, 0, 0, s, (W - vb[2] * s) / 2 - vb[0] * s, (H - vb[3] * s) / 2 - vb[1] * s]; }
    const rules = sheet(doc), shapes = [], why = new Set();
    for (const k of ['pattern', 'foreignObject']) if (doc.querySelector(k)) why.add(k === 'pattern' ? 'patterns' : 'embedded web content');
    function walk(el, m, inh, alpha, depth) {
      if (depth > 40) return;
      const st = { ...inh, ...Object.fromEntries(Object.entries(styleOf(el, rules)).filter(([k]) => INHERIT.includes(k))) }, own = styleOf(el, rules);
      if (own.display === 'none' || ['defs', 'symbol', 'clipPath', 'mask', 'marker', 'title', 'desc', 'metadata', 'style', 'linearGradient', 'radialGradient', 'pattern', 'filter', 'script'].includes(el.localName) && depth > 0) return;
      if (own['clip-path'] && own['clip-path'] !== 'none') why.add('clip paths');
      if (own.mask && own.mask !== 'none') why.add('masks');
      if (own.filter && own.filter !== 'none') why.add('filters');
      const mm = own.transform ? mul(m, parseTransform(own.transform)) : m, a = alpha * (own.opacity != null ? num(own.opacity, 1) : 1);
      const t = el.localName;
      if (t === 'svg' && depth > 0) { const x = len(el.getAttribute('x')), y = len(el.getAttribute('y')); for (const c of el.children) walk(c, mul(mm, [1, 0, 0, 1, x, y]), st, a, depth + 1); return; }
      if (t === 'g' || (t === 'svg' && depth === 0) || t === 'a' || t === 'switch') { for (const c of el.children) walk(c, mm, st, a, depth + 1); return; }
      if (t === 'use') {
        const href = el.getAttribute('href') || el.getAttribute('xlink:href'); const ref = href?.startsWith('#') && doc.getElementById(href.slice(1)); if (!ref) return;
        const um = mul(mm, [1, 0, 0, 1, len(el.getAttribute('x')), len(el.getAttribute('y'))]);
        if (ref.localName === 'symbol') { for (const c of ref.children) walk(c, um, st, a, depth + 1); } else walk(ref, um, st, a, depth + 1);
        return;
      }
      if (t === 'image') { why.add('embedded pictures'); return; }
      if (t === 'text') {
        const words = el.textContent.replace(/\s+/g, ' ').trim(); if (!words) return;
        const tspan = el.querySelector('tspan'), x = len(el.getAttribute('x') ?? tspan?.getAttribute('x')), y = len(el.getAttribute('y') ?? tspan?.getAttribute('y'));
        const f = paint(st.fill ?? '#000000', st.color);
        shapes.push({ kind: 'text', name: el.getAttribute('id') || words.slice(0, 24), text: words, m: mm, x, y, size: len(st['font-size'], 16), font: (st['font-family'] || 'Inter').split(',')[0].replace(/['"]/g, '').trim(),
          weight: st['font-weight'] === 'bold' ? 700 : num(st['font-weight'], 400), anchor: st['text-anchor'] || 'start', fill: f?.hex || '#000000', alpha: a * (f?.a ?? 1) * num(st['fill-opacity'], 1) });
        return;
      }
      const d = geometry(el); if (!d) return;
      if (st.visibility === 'hidden') return;
      const fill = paint(st.fill ?? '#000000', st.color), stroke = paint(st.stroke, st.color), sw = st['stroke-width'] != null ? len(st['stroke-width'], 1) : 1;
      if (!fill && !(stroke && sw > 0)) return;
      shapes.push({ kind: 'shape', name: el.getAttribute('id') || el.getAttribute('inkscape:label') || (el.getAttribute('class') || '').split(' ')[0] || ({ path: 'Path', rect: 'Rectangle', circle: 'Circle', ellipse: 'Ellipse', line: 'Line', polyline: 'Polyline', polygon: 'Polygon' })[t],
        d, m: mm, fill, stroke, sw, rule: st['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero', alpha: a, fo: num(st['fill-opacity'], 1), so: num(st['stroke-opacity'], 1),
        open: t === 'line' || t === 'polyline', cap: st['stroke-linecap'], join: st['stroke-linejoin'] });
    }
    walk(root, base, {}, 1, 0);
    return { doc, W, H, shapes, why: [...why] };
  }
  // ----- into layers -----
  function build(r, name, at = {}) {
    const placed = [];
    for (const s of r.shapes) {
      if (s.kind === 'text') { placed.push({ s }); continue; }
      const g = place(segments(s.d), s.m); if (!g.box) continue;
      placed.push({ s, g });
    }
    if (!placed.length) throw new Error('It has no shapes to bring in');
    // the whole drawing's box (outlines included), then its size on the canvas: its own, or smaller to fit
    let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
    for (const { s, g } of placed) { const b = g ? g.box : (() => { const [px, py] = ap(s.m, s.x, s.y); return { x0: px, y0: py - s.size, x1: px + s.size * s.text.length * .5, y1: py }; })();
      const pad = g && s.stroke ? s.sw * Math.sqrt(Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2])) / 2 : 0;
      X0 = Math.min(X0, b.x0 - pad); Y0 = Math.min(Y0, b.y0 - pad); X1 = Math.max(X1, b.x1 + pad); Y1 = Math.max(Y1, b.y1 + pad); }
    const bw = Math.max(1, X1 - X0), bh = Math.max(1, Y1 - Y0);
    const k = at.width ? +at.width / bw : Math.min(1, S.w * .9 / bw, S.h * .9 / bh);
    const cx = at.x ?? S.w / 2, cy = at.y ?? S.h / 2, to = (x, y) => [cx + (x - (X0 + X1) / 2) * k, cy + (y - (Y0 + Y1) / 2) * k];
    const made = [];
    for (const { s, g } of placed) {
      if (s.kind === 'text') {
        const [px, py] = ap(s.m, s.x, s.y), sc = Math.sqrt(Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2])) || 1, size = s.size * sc * k;
        ctx.font = `${s.weight} ${size}px ${s.font}`; const tw = ctx.measureText(s.text).width;
        const [lx, by] = to(px, py), mid = s.anchor === 'middle' ? lx : s.anchor === 'end' ? lx - tw / 2 : lx + tw / 2;
        const L = makeLayer('text', { x: r3(mid), y: r3(by - size * .35), text: s.text, size: r3(size), font: s.font, weight: s.weight, fill: s.fill, align: 'center', opacity: r3(Math.max(0, Math.min(1, s.alpha))) }, s.name);
        made.push(L); continue;
      }
      const b = g.box, det = Math.sqrt(Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2])) || 1;
      // a box with no width or height (a straight line) gets a hair of room so it can be drawn
      const vw = Math.max(b.x1 - b.x0, 1e-3), vh = Math.max(b.y1 - b.y0, 1e-3), [mx, my] = to((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
      const p = { x: r3(mx), y: r3(my), w: r3(Math.max(.01, vw * k)), h: r3(Math.max(.01, vh * k)), pathd: g.d, vb: `0 0 ${r3(vw)} ${r3(vh)}`, reveal: 1, erase: 0, ink: 0, marker: 0,
        pfill: !!s.fill && !s.open, strokeWidth: s.stroke ? r3(s.sw * det * k) : 0, stroke: s.stroke?.hex || '#000000', opacity: r3(Math.max(0, Math.min(1, s.alpha))) };
      if (s.fill?.hex) p.fill = s.fill.hex;
      if (s.fill?.ref) { const gr = gradient(r.doc, s.fill.ref); if (gr) Object.assign(p, { fill: gr.c1, fill2: gr.c2, grad: gr.kind, gradAngle: gr.angle }); else p.fill = '#000000'; }
      if (s.stroke?.ref) { const gr = gradient(r.doc, s.stroke.ref); p.stroke = gr?.c1 || '#000000'; }
      // a see-through fill or outline (the layer has one opacity: the fill's goes into it when there is no outline)
      const fa = (s.fill?.a ?? 1) * s.fo; if (!s.stroke && fa < 1) p.opacity = r3(p.opacity * fa);
      if (s.rule === 'evenodd') p.prule = 'evenodd';
      p.cap = s.cap === 'round' || s.cap === 'square' ? s.cap : 'butt';
      p.join = s.join === 'round' || s.join === 'bevel' ? s.join : 'miter';
      made.push(makeLayer('path', p, s.name));
    }
    const G = makeLayer('group', { x: cx, y: cy, w: bw * k, h: bh * k, ax: cx, ay: cy, w0: bw * k, h0: bh * k, fill: '#8b8b98' }, name);
    for (const L of made) L.parent = G.id;
    tidyGroups();
    return { G, n: made.length, width: Math.round(bw * k), height: Math.round(bh * k), scale: k };
  }
  // a file, or SVG text: as shapes when it can be, else as a picture
  async function bring(text, name = 'Drawing', at = {}) {
    const base = String(name).replace(/\.svgz?$/i, '') || 'Drawing';
    let r; try { r = read(text); } catch (e) { return { picture: true, why: e.message }; }
    if (r.why.length && !at.force) return { picture: true, why: `it uses ${r.why.join(', ')}` };
    if (r.shapes.length > MAX) return { picture: true, why: `it has ${r.shapes.length} shapes, more than ${MAX}` };
    commit();
    const out = build(r, base, at);
    setSelection([out.G.id]); refresh();
    return { ...out, picture: false, left_out: r.why };
  }
  async function asPicture(file) { await addAssets([file]); }
  async function open(file, at) {
    const text = await file.text(), r = await bring(text, file.name, at);
    if (r.picture) { await asPicture(file); status(`Brought ${file.name} in as a picture: ${r.why}`); return r; }
    status(`Brought in ${file.name}: ${r.n} shape${r.n === 1 ? '' : 's'} in a group, ${r.width}×${r.height}`);
    return r;
  }
  const isSvg = f => /\.svgz?$/i.test(f?.name || '') || f?.type === 'image/svg+xml';
  // pasting SVG text (as other design tools copy it) brings in its shapes
  addEventListener('paste', async e => {
    if (e.target.matches?.('input,textarea,[contenteditable]')) return;
    const t = e.clipboardData?.getData('text/plain') || ''; if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(t)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const r = await bring(t, 'Pasted drawing');
    status(r.picture ? `Could not paste it as shapes: ${r.why}` : `Pasted ${r.n} shape${r.n === 1 ? '' : 's'} in a group`);
  }, true);
  COMMANDS.push({ group: 'File', label: 'Import an SVG as shapes…', keys: [], run: () => {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.svg,image/svg+xml' });
    inp.onchange = () => { const f = inp.files[0]; if (f) open(f).catch(err => UI.alert('Could not bring in ' + f.name, err.message)); }; inp.click(); } });
  LIVE.ops.import_svg = async a => {
    const name = a?.name || 'Drawing', r = await bring(String(a?.text || ''), name, { x: a?.x, y: a?.y, width: a?.width });
    if (r.picture) {
      if (a?.picture_ok === false) throw new Error(`It cannot come in as shapes: ${r.why}`);
      await asPicture(new File([String(a?.text || '')], /\.svg$/i.test(name) ? name : name + '.svg', { type: 'image/svg+xml' }));
      return { ok: true, message: `brought in as a picture: ${r.why}`, picture: true };
    }
    return { ok: true, message: `${r.n} shape${r.n === 1 ? '' : 's'} in the group "${r.G.name}"`, group: r.G.id, shapes: groupKids(r.G).map(L => ({ id: L.id, name: L.name, type: L.type })), width: r.width, height: r.height,
      ...(r.left_out.length ? { left_out: r.left_out } : {}) };
  };
  return { read, segments, bring, open, isSvg, build };
})();
