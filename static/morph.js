// ---------- Path morphing: a drawn line that changes shape between keyframes ----------
// A drawn line's Path can be keyframed like anything else: key it, move the playhead, and edit the points (or paste
// other path data), and the line changes smoothly from one shape to the next, even when the two have different numbers
// of points or pieces. The pieces are paired in order, the one with fewer points has its longest curves split until
// both match, and a closed outline is turned (and flipped, if that fits better) so each point travels the least; a
// piece with no partner grows from, or shrinks to, its own middle. Morph into (two lines selected, the palette) keys the
// first line from its own shape now to the second's a second later, colours too. Agents use morph_path.
const Morph = (() => {
  const r2 = v => Math.round(v * 100) / 100;
  // path data as pieces: { closed, s: [x, y], c: [[c1x, c1y, c2x, c2y, x, y], ...] }, every line made a curve
  function pieces(d) {
    const segs = typeof SvgIn !== 'undefined' ? SvgIn.segments(d) : [], out = []; let cur = null, x = 0, y = 0;
    for (const g of segs) {
      if (g[0] === 'M') { cur = { closed: false, s: [g[1], g[2]], c: [] }; out.push(cur); x = g[1]; y = g[2]; }
      else if (g[0] === 'Z') { if (cur) { const [sx, sy] = cur.s; if (Math.hypot(x - sx, y - sy) > 1e-6) cur.c.push(line(x, y, sx, sy)); cur.closed = true; x = sx; y = sy; cur = null; } }
      else { if (!cur) { cur = { closed: false, s: [x, y], c: [] }; out.push(cur); }
        if (g[0] === 'L') { cur.c.push(line(x, y, g[1], g[2])); x = g[1]; y = g[2]; } else if (g[0] === 'C') { cur.c.push(g.slice(1)); x = g[5]; y = g[6]; } }
    }
    return out.filter(p => p.c.length);
  }
  const line = (x0, y0, x1, y1) => [x0 + (x1 - x0) / 3, y0 + (y1 - y0) / 3, x0 + 2 * (x1 - x0) / 3, y0 + 2 * (y1 - y0) / 3, x1, y1];
  // the curve from P0 through C cut at T
  function split(p0, c, t = .5) {
    const L = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], P1 = [c[0], c[1]], P2 = [c[2], c[3]], P3 = [c[4], c[5]];
    const a = L(p0, P1), b = L(P1, P2), e = L(P2, P3), ab = L(a, b), be = L(b, e), m = L(ab, be);
    return [[...a, ...ab, ...m], [...be, ...e, ...P3]];
  }
  // the curve in K equal steps along it
  function cut(p0, c, k) { const out = []; let from = p0, rest = c;
    for (let j = k; j > 1; j--) { const [x, y] = split(from, rest, 1 / j); out.push(x); from = [x[4], x[5]]; rest = y; } out.push(rest); return out; }
  const ends = p => { const out = [p.s]; for (const c of p.c) out.push([c[4], c[5]]); return out; };
  const len = (p0, c) => Math.hypot(c[0] - p0[0], c[1] - p0[1]) + Math.hypot(c[2] - c[0], c[3] - c[1]) + Math.hypot(c[4] - c[2], c[5] - c[3]);
  // the piece with N curves: each curve cut into steps in proportion to its length, so the points spread evenly
  function grow(p, n) {
    const m = p.c.length; if (m >= n) return { closed: p.closed, s: p.s.slice(), c: p.c.map(c => c.slice()) };
    const st = ends(p), ls = p.c.map((c, i) => Math.max(1e-6, len(st[i], c))), tot = ls.reduce((a, b) => a + b, 0);
    const want = ls.map(l => l / tot * n), k = want.map(w => Math.max(1, Math.floor(w)));
    let left = n - k.reduce((a, b) => a + b, 0);
    const order = want.map((w, i) => [w - Math.floor(w), i]).sort((a, b) => b[0] - a[0]);
    for (let j = 0; left > 0; j = (j + 1) % m, left--) k[order[j][1]]++;
    while (k.reduce((a, b) => a + b, 0) > n) { const i = k.indexOf(Math.max(...k)); k[i]--; }
    return { closed: p.closed, s: p.s.slice(), c: p.c.flatMap((c, i) => cut(st[i], c, k[i])) };
  }
  const middle = p => { const e = ends(p); return [e.reduce((s, q) => s + q[0], 0) / e.length, e.reduce((s, q) => s + q[1], 0) / e.length]; };
  const point = (m, n) => ({ closed: true, s: m.slice(), c: Array.from({ length: n }, () => [m[0], m[1], m[0], m[1], m[0], m[1]]) });
  // a closed piece started at its Kth point, and run backwards
  function turn(p, k) {
    if (!k) return p; const st = ends(p).slice(0, p.c.length);
    return { closed: true, s: st[k].slice(), c: [...p.c.slice(k), ...p.c.slice(0, k)] };
  }
  function back(p) {
    const st = ends(p), n = p.c.length, c = [];
    for (let i = n - 1; i >= 0; i--) { const q = p.c[i], from = st[i]; c.push([q[2], q[3], q[0], q[1], from[0], from[1]]); }
    return { closed: p.closed, s: st[n].slice(), c };
  }
  // B turned (and perhaps flipped) so its points are nearest A's
  function align(A, B) {
    if (!A.closed || !B.closed) return B;
    const a = ends(A).slice(0, A.c.length); let best = B, bd = Infinity;
    for (const cand of [B, back(B)]) for (let k = 0; k < cand.c.length; k++) {
      const t = turn(cand, k), b = ends(t); let d = 0; for (let i = 0; i < a.length && d < bd; i++) d += (a[i][0] - b[i][0]) ** 2 + (a[i][1] - b[i][1]) ** 2;
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }
  // two paths made into pairs of pieces with the same points, ready to blend
  const CACHE = new Map();
  function pair(a, b) {
    const key = a + '\u0000' + b; let r = CACHE.get(key); if (r) return r;
    const A = pieces(a), B = pieces(b), n = Math.max(A.length, B.length), out = [];
    for (let i = 0; i < n; i++) {
      let p = A[i], q = B[i];
      if (!p) p = point(middle(q), q.c.length); if (!q) q = point(middle(p), p.c.length);
      const m = Math.max(p.c.length, q.c.length); p = grow(p, m); q = align(p, grow(q, m));
      out.push([p, q]);
    }
    r = out; if (CACHE.size > 300) CACHE.delete(CACHE.keys().next().value); CACHE.set(key, r); return r;
  }
  // one piece K of the way from P to Q (they have the same curves)
  const mix = (p, q, k) => { const m = (u, v) => u + (v - u) * k; return { closed: k < .5 ? p.closed : q.closed, s: [m(p.s[0], q.s[0]), m(p.s[1], q.s[1])], c: p.c.map((c, i) => c.map((v, j) => m(v, q.c[i][j]))) }; };
  // the path K of the way from A to B
  function between(a, b, k) {
    if (k <= 0 || a === b) return a; if (k >= 1) return b;
    if (typeof SvgIn === 'undefined' || !a || !b) return k < .5 ? a : b;
    const P = (x, y) => `${r2(x)} ${r2(y)}`;
    return pair(a, b).map(([p, q]) => { const m = mix(p, q, k); let d = `M${P(...m.s)}`;
      m.c.forEach(c => { d += ` C${P(c[0], c[1])} ${P(c[2], c[3])} ${P(c[4], c[5])}`; }); return d + (m.closed ? ' Z' : ''); }).join(' ');
  }
  // a piece as the Lottie format keeps an outline: points, with handles relative to them
  function lottie(p) {
    const st = ends(p), n = p.c.length, closed = p.closed && n > 0, vs = closed ? st.slice(0, n) : st;
    const v = vs.map(q => [r2(q[0]), r2(q[1])]), i = vs.map(() => [0, 0]), o = vs.map(() => [0, 0]);
    p.c.forEach((c, j) => { const a = j, b = (j + 1) % vs.length; o[a] = [r2(c[0] - vs[a][0]), r2(c[1] - vs[a][1])]; if (closed || j + 1 < vs.length) i[b] = [r2(c[2] - vs[b][0]), r2(c[3] - vs[b][1])]; });
    return { i, o, v, c: closed };
  }
  return { between, pieces, pair, mix, lottie, point: m => point(m, 1) };
})();
