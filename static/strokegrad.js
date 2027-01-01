// Gradient lines: a shape's or a text's line in two colours, from Stroke to Stroke 2, Across the layer at an angle,
// Radial from its middle out, or Along the line from its start to its end (drawn lines, arcs and waves; on other
// layers Along goes across). Along keeps its colours on the line as it is drawn on, dashed or ended, so a line drawn
// over time can run from one colour into another. Kept in SVG and slide decks (Along goes in as a picture). Agents
// use line_style with color2 and gradient.
const StrokeGrad = (() => {
  const KINDS = [['', 'None'], ['linear', 'Across'], ['radial', 'Radial'], ['along', 'Along the line']];
  const LINED = new Set(['path', 'arc', 'wave']);
  Object.assign(DEFAULTS, { sgrad: '', stroke2: '#4c8dff', sgradAngle: 0 });
  Object.assign(LABEL, { sgrad: 'Line gradient', stroke2: 'Stroke 2', sgradAngle: 'Line angle°' });
  FRAME_CHOICES.sgrad = KINDS;
  if (!COLORS.includes('stroke2')) COLORS.push('stroke2');
  for (const k of ['stroke2', 'sgradAngle']) if (!ANIM.includes(k)) ANIM.push(k);
  for (const [t, P] of Object.entries(PROPS)) { if (!P.includes('stroke') || P.includes('sgrad') || t === 'figure') continue; P.splice(P.indexOf('stroke') + 1, 0, 'sgrad', 'stroke2', 'sgradAngle'); }
  for (const g of GROUPS) if (g[0] === 'Style' && g[1].includes('stroke') && !g[1].includes('sgrad')) g[1].splice(g[1].indexOf('stroke') + 1, 0, 'sgrad', 'stroke2', 'sgradAngle');
  window.PROP_SHOW = window.PROP_SHOW || {};
  PROP_SHOW.stroke2 = (L, o) => !!o.sgrad; PROP_SHOW.sgradAngle = (L, o) => o.sgrad === 'linear' || (o.sgrad === 'along' && !LINED.has(L.type));

  const on = o => !!o.sgrad && +o.strokeWidth > 0 && isColor(resolveColor(o.stroke2));
  const along = (L, o) => on(o) && o.sgrad === 'along' && LINED.has(L?.type ?? 'path');
  // the two colours as red, green, blue and alpha
  function rgba(c) {
    const s = String(resolveColor(c) || '').trim(); let m;
    if ((m = /^#([0-9a-f]{3})$/i.exec(s))) return [...m[1]].map(h => parseInt(h + h, 16)).concat(1);
    if ((m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s))) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).concat(m[2] ? parseInt(m[2], 16) / 255 : 1);
    if ((m = /^rgba?\(([^)]+)\)$/i.exec(s))) { const v = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return [v[0] || 0, v[1] || 0, v[2] || 0, v[3] ?? 1]; }
    return [0, 0, 0, 1];
  }
  const mix = (a, b, t) => { const q = a.map((v, i) => v + (b[i] - v) * t); return `rgba(${Math.round(q[0])},${Math.round(q[1])},${Math.round(q[2])},${Math.round(q[3] * 1000) / 1000})`; };
  const at = (o, t) => mix(rgba(o.stroke), rgba(o.stroke2), Math.max(0, Math.min(1, t)));
  // Across or Radial over a box w × h about (cx, cy), in whatever space the line is drawn
  function style(c, o, w, h, cx = 0, cy = 0) {
    if (!on(o)) return o.stroke;
    if (o.sgrad === 'radial') { const g = c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, Math.hypot(w, h) / 2)); g.addColorStop(0, resolveColor(o.stroke)); g.addColorStop(1, resolveColor(o.stroke2)); return g; }
    const a = (+o.sgradAngle || 0) * Math.PI / 180, L = Math.max(1, Math.abs(w / 2 * Math.cos(a)) + Math.abs(h / 2 * Math.sin(a))), dx = Math.cos(a) * L, dy = Math.sin(a) * L;
    const g = c.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy); g.addColorStop(0, resolveColor(o.stroke)); g.addColorStop(1, resolveColor(o.stroke2)); return g;
  }
  // a stroke of a drawn line, its colour changing along it: short pieces each in its own colour, over the dash list
  // and the drawing on already set on the canvas (each piece takes the list from where it starts along the line).
  // u0 and u1: the share of the whole line where this stroke starts and ends
  // points along a line's path text, measured once at a fine step and kept
  const PTS = new Map();
  function points(d, N) {
    const key = N + '|' + d; let q = PTS.get(key); if (q) return q;
    const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', d); const L = e.getTotalLength();
    const xs = new Float64Array(N + 1), ys = new Float64Array(N + 1); for (let i = 0; i <= N; i++) { const p = e.getPointAtLength(L * i / N); xs[i] = p.x; ys[i] = p.y; }
    q = { L, xs, ys, N }; PTS.set(key, q); if (PTS.size > 200) PTS.delete(PTS.keys().next().value); return q;
  }
  const LEN = new Map();
  function lengthOf(d) { let L = LEN.get(d); if (L == null) { const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', d); L = e.getTotalLength(); LEN.set(d, L); if (LEN.size > 300) LEN.delete(LEN.keys().next().value); } return L; }
  function strokeAlong(c, o, d, len, se, sr, u0 = 0, u1 = 1, px = 1) {
    const L0 = lengthOf(d) || len || 0; if (!(L0 > 0) || sr <= se) return;
    const N = Math.max(8, Math.min(1200, Math.ceil(L0 * px / 3))), P = points(d, N), L = P.L;
    const dash = c.getLineDash(), off = c.lineDashOffset, a = dash.length ? 0 : L * se, b = dash.length ? L : L * sr, step = L / N, ov = Math.min(step * .5, 1 / Math.max(.01, px));
    const A = rgba(o.stroke), B = rgba(o.stroke2), pt = s => { const f = Math.max(0, Math.min(N, s / step)), i = Math.min(N - 1, Math.floor(f)), t = f - i; return [P.xs[i] + (P.xs[i + 1] - P.xs[i]) * t, P.ys[i] + (P.ys[i + 1] - P.ys[i]) * t]; };
    for (let i = Math.max(0, Math.floor(a / step)); i < N && i * step < b; i++) {
      const s0 = Math.max(a, i * step), s1 = Math.min(b, (i + 1) * step); if (s1 <= s0) continue;
      // each piece starts a little back over the last, so no seam shows between them
      const [x0, y0] = pt(s0 > a ? Math.max(a, s0 - ov) : s0), [x1, y1] = pt(s1);
      c.strokeStyle = mix(A, B, Math.max(0, Math.min(1, u0 + (u1 - u0) * ((s0 + s1) / 2 / L)))); if (dash.length) c.lineDashOffset = off + (s0 > a ? Math.max(a, s0 - ov) : s0);
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
    if (dash.length) c.lineDashOffset = off;
  }

  // ----- SVG -----
  let n = 0;
  function svgPaint(o, w, h, defs, cx = 0, cy = 0) {
    if (!on(o) || o.sgrad === 'along') return null; const id = 'sg' + (++n) + Math.random().toString(36).slice(2, 6), c1 = resolveColor(o.stroke), c2 = resolveColor(o.stroke2), f = v => Math.round(v * 100) / 100;
    const stops = `<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>`;
    if (o.sgrad === 'radial') defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${f(cx)}" cy="${f(cy)}" r="${f(Math.max(1, Math.hypot(w, h) / 2))}">${stops}</radialGradient>`);
    else { const a = (+o.sgradAngle || 0) * Math.PI / 180, L = Math.max(1, Math.abs(w / 2 * Math.cos(a)) + Math.abs(h / 2 * Math.sin(a))), dx = Math.cos(a) * L, dy = Math.sin(a) * L;
      defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f(cx - dx)}" y1="${f(cy - dy)}" x2="${f(cx + dx)}" y2="${f(cy + dy)}">${stops}</linearGradient>`); }
    return `url(#${id})`;
  }

  // ----- for an agent: through line_style -----
  function setStyle(L, a) {
    if (a.gradient != null) { const v = a.gradient === 'none' ? '' : a.gradient === 'across' ? 'linear' : a.gradient; if (!KINDS.some(([k]) => k === v)) throw new Error('gradient: none, across, radial or along'); L.p.sgrad = v; }
    if (a.color2 != null) { if (!isColor(resolveColor(a.color2))) throw new Error('color2 is a colour'); L.p.stroke2 = a.color2; if (a.gradient == null && !L.p.sgrad) L.p.sgrad = LINED.has(L.type) ? 'along' : 'linear'; }
    if (a.color != null) { if (!isColor(resolveColor(a.color))) throw new Error('color is a colour'); L.p.stroke = a.color; }
    if (a.gradient_angle != null) L.p.sgradAngle = +a.gradient_angle || 0;
    return { gradient: L.p.sgrad || 'none', color: L.p.stroke, color2: L.p.stroke2 };
  }
  return { KINDS, on, along, rgba, at, style, strokeAlong, svgPaint, setStyle };
})();
