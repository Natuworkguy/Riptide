// ---------- Along a path: a layer that travels a drawn line, and words that sit on one ----------
// Any layer's Along a path section names a line layer (one drawn with the pen or by hand). The layer then sits on
// that line at Along % of its length (key it, 0 to 100, to send it along), turned to face the way the line goes when
// Turn with it is on. Text on a line is laid out on it, letter by letter, each standing on the line and turned with
// it, starting at Along %. The line can move, turn and be reshaped, and what is on it follows.
const Along = (() => {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), el = document.createElementNS(NS, 'path');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.cssText = 'position:absolute;left:-9px;top:-9px;visibility:hidden';
  svg.append(el); document.body.append(svg);
  // a line's path, measured once: points every so often along it, in its own drawing's units
  const TAB = new Map();
  function table(d) {
    let T = TAB.get(d); if (T) return T;
    el.setAttribute('d', d); let len = 0; try { len = el.getTotalLength(); } catch { len = 0; }
    const n = Math.max(2, Math.min(2000, Math.ceil(len / 2))), xs = new Float64Array(n + 1), ys = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) { const p = el.getPointAtLength(len * i / n); xs[i] = p.x; ys[i] = p.y; }
    T = { len, n, xs, ys }; TAB.set(d, T); if (TAB.size > 200) TAB.delete(TAB.keys().next().value); return T;
  }
  // the line layer's own frame on the canvas: its group, then its place, turn and size
  function matOf(L, o, t) {
    let m = new DOMMatrix(); const G = groupOf(L);
    if (G) { const g = groupScale(G, t); m = m.translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax, -G.p.ay); }
    return m.translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6);
  }
  const busy = new Set();
  // the line at T: its length on the canvas, and where a distance along it is (a point, and which way it goes)
  function lineAt(P, t) {
    if (busy.has(P.id)) return null; busy.add(P.id);
    try {
      const o = state(P, t); if (!o.pathd) return null;
      const T = table(o.pathd); if (!T.len) return null;
      const [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh, M = matOf(P, o, t);
      const put = i => M.transformPoint({ x: -o.w / 2 + (T.xs[i] - vx) * kx, y: -o.h / 2 + (T.ys[i] - vy) * ky });
      const pts = Array.from({ length: T.n + 1 }, (_, i) => put(i)), cum = new Float64Array(T.n + 1);
      for (let i = 1; i <= T.n; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); cum[i] = cum[i - 1] + (d > 40 ? 0 : d); }   // a jump between strokes is no distance
      return { len: cum[T.n], at(s) {
        s = Math.max(0, Math.min(cum[T.n], s)); let lo = 0, hi = T.n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m; else hi = m; }
        const f = (s - cum[lo]) / ((cum[hi] - cum[lo]) || 1), a = pts[lo], b = pts[hi];
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, angle: Math.atan2(b.y - a.y, b.x - a.x) };
      } };
    } finally { busy.delete(P.id); }
  }
  const lineOf = o => { const P = o.along && layerRef(o.along); return P && P.type === 'path' ? P : null; };
  // a layer on a line: put where Along % says, turned with it if asked
  function apply(L, t, o) {
    const P = lineOf(o); if (!P || P === L || busy.has(L.id)) return o;
    busy.add(L.id);
    try {
      const line = lineAt(P, t); if (!line) return o;
      const p = line.at(Math.max(0, Math.min(100, +o.alongAt || 0)) / 100 * line.len);
      o.x = p.x; o.y = p.y; if (o.alongTurn) o.rotation = (o.rotation || 0) + p.angle * 180 / Math.PI;
    } finally { busy.delete(L.id); }
    return o;
  }
  // words on a line: each letter stood on it and turned with it, from Along %; drawn in the layer's own frame
  function text(c, L, o, t) {
    const P = lineOf(o); if (!P) return false;
    const line = lineAt(P, t); if (!line) return false;
    // undo the frame drawLayer set (the layer's place on the line), so the letters can go where the line is
    const own = matOf(L, o, t).inverse();
    setFont(c, o); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    const words = caseText(o).replace(/\s*\n\s*/g, ' '), gap = +o.spacing || 0, ws = [...words].map(ch => c.measureText(ch).width + gap), total = ws.reduce((a, b) => a + b, 0);
    let s = Math.max(0, Math.min(100, +o.alongAt || 0)) / 100 * line.len;
    if (o.align === 'center') s -= total / 2; else if (o.align === 'right') s -= total;
    const shown = Math.max(0, Math.min(1, o.reveal ?? 1)), last = Math.ceil(ws.length * shown);
    c.fillStyle = fillOf(c, o, Math.max(1, total), +o.size || 40);
    const strokeOn = o.strokeWidth > 0 && o.stroke; if (strokeOn) { c.strokeStyle = o.stroke; c.lineWidth = o.strokeWidth; c.lineJoin = 'round'; }
    [...words].forEach((ch, i) => {
      if (i >= last) return;
      const mid = s + ws[i] / 2; s += ws[i]; if (ch === ' ' || mid < 0 || mid > line.len) return;
      const p = line.at(mid), q = own.transformPoint({ x: p.x, y: p.y }), r = own.transformPoint({ x: p.x + Math.cos(p.angle), y: p.y + Math.sin(p.angle) });
      c.save(); c.translate(q.x, q.y); c.rotate(Math.atan2(r.y - q.y, r.x - q.x)); c.translate(0, -(+o.alongLift || 0));
      if (strokeOn) c.strokeText(ch, -(ws[i] - gap) / 2, 0); c.fillText(ch, -(ws[i] - gap) / 2, 0); c.restore();
    });
    return true;
  }
  return { apply, text, lineAt, table };
})();
