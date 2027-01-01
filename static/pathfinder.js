// ---------- Shapes into one: Union, Subtract, Intersect and Exclude as a real drawn shape ----------
// Pick two or more shapes (rectangles, ellipses, polygons, stars, blobs or filled drawn shapes) and Shapes into one
// (the palette, or a shape's right-click menu) makes them one drawn shape, its outline worked out exactly: Union is
// everything any of them covers, Subtract is the bottom shape with the others cut out of it, Intersect is only where
// they all overlap, and Exclude is where an odd number of them overlap. The curves stay curves (cut where outlines
// cross, never turned into many little lines), holes stay holes, and the new shape takes the look of the top shape
// (the bottom one for Subtract), in its place in the stack; the shapes it was made from are taken out, and undo puts
// them back. A group set to Combine can be made into its one shape the same way. It is taken at the playhead, so
// keys on the shapes it was made from do not carry over. Outline stroke (the palette, or the right-click menu) makes a
// layer's line into a filled drawn shape of the same width, ends and corners, in the line's colour, just above it; the
// layer keeps its fill without the line, and a line with no fill is replaced. Text into shapes makes a text layer's
// words one drawn shape, letter for letter, in its place, for logos and for cutting words out of shapes. Agents use
// shapes_into_one, outline_stroke and text_to_shapes.
const Pathfinder = (() => {
  const OK = new Set(['rect', 'ellipse', 'polygon', 'star', 'blob', 'path']);
  const MODES = [['union', 'Union'], ['subtract', 'Subtract'], ['intersect', 'Intersect'], ['exclude', 'Exclude']];
  const KAPPA = 0.5522847498307936;
  // ----- a layer's outline: closed loops of cubic curves, in canvas pixels -----
  function outline(L, t, local = false) {
    const o = L.type === 'path' && typeof ArtBrush !== 'undefined' ? ArtBrush.look(L, state(L, t), t) : state(L, t), loops = []; let loop = null, cx = 0, cy = 0, sx = 0, sy = 0, fresh = true;
    const seg = (a, b, c, d, e, f) => { if (!loop) { loop = []; loops.push(loop); sx = cx; sy = cy; } loop.push([cx, cy, a, b, c, d, e, f]); cx = e; cy = f; };
    const line = (x, y) => seg(cx + (x - cx) / 3, cy + (y - cy) / 3, cx + (x - cx) * 2 / 3, cy + (y - cy) * 2 / 3, x, y);
    const close = () => { if (loop && loop.length && Math.hypot(cx - sx, cy - sy) > 1e-9) line(sx, sy); loop = null; cx = sx; cy = sy; };
    const rec = {
      beginPath() { fresh = true; }, closePath: close,
      moveTo(x, y) { if (loop?.length) close(); loop = null; cx = sx = x; cy = sy = y; fresh = false; },
      lineTo(x, y) { if (fresh) return this.moveTo(x, y); line(x, y); },
      bezierCurveTo(a, b, c, d, x, y) { if (fresh) this.moveTo(a, b); seg(a, b, c, d, x, y); },
      quadraticCurveTo(qx, qy, x, y) { if (fresh) this.moveTo(qx, qy); seg(cx + 2 / 3 * (qx - cx), cy + 2 / 3 * (qy - cy), x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x, y); },
      ellipse(x, y, rx, ry) { this.moveTo(x + rx, y); const k = KAPPA;
        seg(x + rx, y + k * ry, x + k * rx, y + ry, x, y + ry); seg(x - k * rx, y + ry, x - rx, y + k * ry, x - rx, y); seg(x - rx, y - k * ry, x - k * rx, y - ry, x, y - ry); seg(x + k * rx, y - ry, x + rx, y - k * ry, x + rx, y); close(); fresh = true; },
      arc(x, y, r) { this.ellipse(x, y, r, r); },
      rect(x, y, w, h) { this.moveTo(x, y); line(x + w, y); line(x + w, y + h); line(x, y + h); close(); fresh = true; },
      roundRect(x, y, w, h, r) { if (Array.isArray(r)) return Corners.path(this, x, y, w, h, r); r = Math.max(0, Math.min(+r || 0, Math.abs(w) / 2, Math.abs(h) / 2)); if (!r) return this.rect(x, y, w, h);
        if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; } const k = (1 - KAPPA) * r;
        this.moveTo(x + r, y); line(x + w - r, y); seg(x + w - k, y, x + w, y + k, x + w, y + r); line(x + w, y + h - r); seg(x + w, y + h - k, x + w - k, y + h, x + w - r, y + h);
        line(x + r, y + h); seg(x + k, y + h, x, y + h - k, x, y + h - r); line(x, y + r); seg(x, y + k, x + k, y, x + r, y); close(); fresh = true; },
    };
    if (L.type === 'path') { const [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh, P = (x, y) => [(x - vx) * kx - o.w / 2, (y - vy) * ky - o.h / 2];
      for (const sub of Design.parse(o.pathd)) { const n = sub.nodes; if (n.length < 2) continue; rec.moveTo(...P(n[0][0], n[0][1]));
        const c = (a, b) => rec.bezierCurveTo(...P(a[4], a[5]), ...P(b[2], b[3]), ...P(b[0], b[1]));
        for (let i = 1; i < n.length; i++) c(n[i - 1], n[i]); if (sub.closed) c(n[n.length - 1], n[0]); close(); } }
    else plainShape(rec, L, o);
    if (loop?.length) close();
    const M = local ? new DOMMatrix() : Puppet.mat(L, t);
    return loops.filter(l => l.length).map(l => l.map(s => { const out = []; for (let i = 0; i < 8; i += 2) { const q = M.transformPoint({ x: s[i], y: s[i + 1] }); out.push(q.x, q.y); } return out; }));
  }
  // ----- cubic curves -----
  const at = (s, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [a * s[0] + b * s[2] + c * s[4] + d * s[6], a * s[1] + b * s[3] + c * s[5] + d * s[7]]; };
  const tan = (s, t) => { const u = 1 - t; return [3 * u * u * (s[2] - s[0]) + 6 * u * t * (s[4] - s[2]) + 3 * t * t * (s[6] - s[4]), 3 * u * u * (s[3] - s[1]) + 6 * u * t * (s[5] - s[3]) + 3 * t * t * (s[7] - s[5])]; };
  function split(s, t) { // de Casteljau: the two halves of s at t
    const l = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p0 = [s[0], s[1]], p1 = [s[2], s[3]], p2 = [s[4], s[5]], p3 = [s[6], s[7]];
    const a = l(p0, p1), b = l(p1, p2), c = l(p2, p3), d = l(a, b), e = l(b, c), f = l(d, e);
    return [[...p0, ...a, ...d, ...f], [...f, ...e, ...c, ...p3]];
  }
  const flatness = s => { const dx = s[6] - s[0], dy = s[7] - s[1], L = Math.hypot(dx, dy) || 1e-12; return Math.max(Math.abs((s[2] - s[0]) * dy - (s[3] - s[1]) * dx), Math.abs((s[4] - s[0]) * dy - (s[5] - s[1]) * dx)) / L; };
  const isLine = s => flatness(s) < 1e-7;
  // points along a curve, close enough that no part strays more than TOL from the line through them
  function flat(s, tol) { if (isLine(s)) return [[0, s[0], s[1]], [1, s[6], s[7]]];
    const n = Math.max(2, Math.min(600, Math.ceil(Math.sqrt(flatness(s) / tol)))), out = []; for (let i = 0; i <= n; i++) { const p = at(s, i / n); out.push([i / n, p[0], p[1]]); } return out; }
  const box = P => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of P) { if (p[1] < a) a = p[1]; if (p[2] < b) b = p[2]; if (p[1] > c) c = p[1]; if (p[2] > d) d = p[2]; } return [a, b, c, d]; };
  // where two curves cross: found on their flattened forms, then made exact by Newton's method
  function crossings(A, B, FA, FB, same) {
    const out = [];
    for (let i = 0; i < FA.length - 1; i++) for (let j = 0; j < FB.length - 1; j++) {
      const p = FA[i], q = FA[i + 1], r = FB[j], s = FB[j + 1];
      const d = (q[1] - p[1]) * (s[2] - r[2]) - (q[2] - p[2]) * (s[1] - r[1]);
      if (Math.abs(d) < 1e-12) { // parallel: where they lie on one another, each one's ends cut the other
        const cr = (r[1] - p[1]) * (q[2] - p[2]) - (r[2] - p[2]) * (q[1] - p[1]); if (Math.abs(cr) > 1e-6 * Math.hypot(q[1] - p[1], q[2] - p[2])) continue;
        const L2 = (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2 || 1e-12, M2 = (s[1] - r[1]) ** 2 + (s[2] - r[2]) ** 2 || 1e-12;
        for (const e of [r, s]) { const u = ((e[1] - p[1]) * (q[1] - p[1]) + (e[2] - p[2]) * (q[2] - p[2])) / L2; if (u > 1e-9 && u < 1 - 1e-9) out.push([p[0] + (q[0] - p[0]) * u, e[0]]); }
        for (const e of [p, q]) { const u = ((e[1] - r[1]) * (s[1] - r[1]) + (e[2] - r[2]) * (s[2] - r[2])) / M2; if (u > 1e-9 && u < 1 - 1e-9) out.push([e[0], r[0] + (s[0] - r[0]) * u]); }
        continue; }
      const u = ((r[1] - p[1]) * (s[2] - r[2]) - (r[2] - p[2]) * (s[1] - r[1])) / d, v = ((r[1] - p[1]) * (q[2] - p[2]) - (r[2] - p[2]) * (q[1] - p[1])) / d;
      if (u < -1e-9 || u > 1 + 1e-9 || v < -1e-9 || v > 1 + 1e-9) continue;
      let ta = p[0] + (q[0] - p[0]) * u, tb = r[0] + (s[0] - r[0]) * v;
      for (let k = 0; k < 12; k++) { const a = at(A, ta), b = at(B, tb), fx = a[0] - b[0], fy = a[1] - b[1]; if (fx * fx + fy * fy < 1e-20) break;
        const da = tan(A, ta), db = tan(B, tb), det = -da[0] * db[1] + db[0] * da[1]; if (Math.abs(det) < 1e-14) break;
        ta -= (-fx * db[1] + db[0] * fy) / det; tb -= (da[0] * fy - da[1] * fx) / det; ta = Math.max(0, Math.min(1, ta)); tb = Math.max(0, Math.min(1, tb)); }
      out.push([ta, tb]);
    }
    return same ? out.filter(([a, b]) => Math.abs(a - b) > 1e-6) : out;
  }
  // ----- inside or out: winding round a point, by each shape's own fill rule -----
  function winding(P, x, y) { let w = 0;
    for (const poly of P) for (let i = 0, n = poly.length; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n];
      if (a[1] <= y) { if (b[1] > y && (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]) > 0) w++; } else if (b[1] <= y && (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]) < 0) w--; }
    return w; }
  const RULES = { union: ins => ins.some(Boolean), intersect: ins => ins.every(Boolean), subtract: ins => ins[0] && !ins.slice(1).some(Boolean), exclude: ins => ins.filter(Boolean).length % 2 === 1 };
  // ----- the shapes as one: their outlines cut where they cross, the parts on the edge of the result kept and joined -----
  function combine(shapes, mode) {
    const rule = RULES[mode]; if (!rule) throw new Error(`mode is ${MODES.map(m => m[0]).join(', ')}`);
    return loopsFor(arrange(shapes), rule);
  }
  // every outline cut where it crosses another, each part knowing which shapes are on its right and on its left
  function arrange(shapes) {
    const segs = [];   // every curve of every shape: [curve, shape]
    shapes.forEach((sh, k) => { for (const l of sh.loops) for (const s of l) segs.push({ s, k, ts: [] }); });
    const size = Math.max(1, ...shapes.flatMap(sh => sh.loops.flat().map(s => Math.max(Math.abs(s[6]), Math.abs(s[7]))))), eps = Math.max(0.01, size * 2e-5);
    const F = segs.map(g => flat(g.s, Math.max(0.05, size * 1e-4))), B = F.map(box);
    for (let i = 0; i < segs.length; i++) for (let j = i; j < segs.length; j++) {
      const a = B[i], b = B[j]; if (a[2] < b[0] - eps || b[2] < a[0] - eps || a[3] < b[1] - eps || b[3] < a[1] - eps) continue;
      for (const [ta, tb] of crossings(segs[i].s, segs[j].s, F[i], F[j], i === j)) { if (ta > 1e-7 && ta < 1 - 1e-7) segs[i].ts.push(ta); if (tb > 1e-7 && tb < 1 - 1e-7) segs[j].ts.push(tb); }
    }
    // the fine outlines used to tell inside from out
    const polys = shapes.map(sh => sh.loops.map(l => l.flatMap(s => flat(s, Math.max(0.002, size * 2e-6)).slice(1).map(p => [p[1], p[2]]))));
    const inside = (x, y) => shapes.map((sh, k) => { const w = winding(polys[k], x, y); return sh.evenodd ? w % 2 !== 0 : w !== 0; });
    // cut each curve where it crosses, and note which shapes are on each side of each part
    const cut = [];
    for (const g of segs) {
      const ts = [...new Set(g.ts.map(t => Math.round(t * 1e9) / 1e9))].sort((a, b) => a - b); let rest = g.s, done = 0;
      const parts = []; for (const t of ts) { const [a, b] = split(rest, (t - done) / (1 - done)); parts.push(a); rest = b; done = t; } parts.push(rest);
      for (const p of parts) {
        const [mx, my] = at(p, .5), [tx, ty] = tan(p, .5), L = Math.hypot(tx, ty); if (L < 1e-12 || Math.hypot(p[6] - p[0], p[7] - p[1]) + Math.hypot(p[2] - p[0], p[3] - p[1]) < 1e-9) continue;
        const nx = -ty / L * eps, ny = tx / L * eps;
        cut.push({ p, R: inside(mx + nx, my + ny), L: inside(mx - nx, my - ny) });
      }
    }
    return { cut, eps, size, inside };
  }
  // the outlines of what a rule keeps: a part stays where the rule holds on one side of it and not the other
  function loopsFor(arr, rule) {
    const { eps, size } = arr, pieces = [];
    for (const { p, R, L } of arr.cut) { const r = rule(R), l = rule(L); if (r === l) continue;
      pieces.push(r ? p : [p[6], p[7], p[4], p[5], p[2], p[3], p[0], p[1]]); }   // the result always on the right
    // ends that meet are made one point, and a piece laid twice (two shapes sharing an edge) kept once
    const snap = Math.max(1e-6, eps * .05), grid = new Map(), key = (x, y) => `${Math.round(x / snap)},${Math.round(y / snap)}`;
    const pin = (x, y) => { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const k = `${Math.round(x / snap) + dx},${Math.round(y / snap) + dy}`, hit = grid.get(k); if (hit && Math.hypot(hit[0] - x, hit[1] - y) < snap * 2) return hit; }
      const p = [x, y]; grid.set(key(x, y), p); return p; };
    const seen = new Set(), list = [];
    for (const p of pieces) { const a = pin(p[0], p[1]), b = pin(p[6], p[7]); if (a === b && Math.hypot(p[2] - p[0], p[3] - p[1]) < snap) continue;
      const m = at(p, .5), id = `${a[0]},${a[1]}|${b[0]},${b[1]}|${Math.round(m[0] / snap)},${Math.round(m[1] / snap)}`; if (seen.has(id)) continue; seen.add(id);
      list.push({ s: [a[0], a[1], p[2], p[3], p[4], p[5], b[0], b[1]], a, b, used: false }); }
    // join the pieces into loops, end to start; where several leave one point, take the sharpest turn to the right
    const from = new Map(); for (const q of list) { if (!from.has(q.a)) from.set(q.a, []); from.get(q.a).push(q); }
    const loops = [];
    for (const q0 of list) { if (q0.used) continue; const loop = []; let q = q0;
      while (q && !q.used) { q.used = true; loop.push(q.s); if (q.b === q0.a) break;
        const din = tan(q.s, 1), next = (from.get(q.b) || []).filter(c => !c.used);
        q = next.length <= 1 ? next[0] : next.map(c => { const d = tan(c.s, 0); return [Math.atan2(din[0] * d[1] - din[1] * d[0], din[0] * d[0] + din[1] * d[1]), c]; }).sort((x, y) => y[0] - x[0])[0][1]; }
      if (loop.length) loops.push(merged(loop)); }
    // slivers left by rounding (no wider than a hair) are dropped
    const areaOf = l => { let a = 0; for (const sg of l) for (const [, x0, y0, x1, y1] of flat(sg, Math.max(.05, size * 1e-4)).map((q, i, A) => i ? [0, A[i - 1][1], A[i - 1][2], q[1], q[2]] : null).filter(Boolean)) a += x0 * y1 - x1 * y0; return a / 2; };
    const per = l => l.reduce((n, sg) => n + Math.hypot(sg[6] - sg[0], sg[7] - sg[1]), 0);
    return loops.filter(l => Math.abs(areaOf(l)) > eps * per(l) * .5);
  }
  // straight pieces one after another in one line are made one
  function merged(loop) {
    const lineOf = (a, b) => [a[0], a[1], a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3, a[0] + (b[0] - a[0]) * 2 / 3, a[1] + (b[1] - a[1]) * 2 / 3, b[0], b[1]];
    const onLine = (p, q) => { if (!isLine(p) || !isLine(q)) return false; const ux = p[6] - p[0], uy = p[7] - p[1], vx = q[6] - q[0], vy = q[7] - q[1], lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      return lu > 0 && lv > 0 && Math.abs(ux * vy - uy * vx) / (lu * lv) < 1e-7 && ux * vx + uy * vy > 0; };
    let out = [...loop], changed = true;
    while (changed && out.length > 2) { changed = false;
      for (let i = 0; i < out.length && out.length > 2; i++) { const j = (i + 1) % out.length; if (onLine(out[i], out[j])) { out[i] = lineOf([out[i][0], out[i][1]], [out[j][6], out[j][7]]); out.splice(j, 1); if (j < i) i--; changed = true; } } }
    return out;
  }
  // ----- the result as a drawn shape layer -----
  const r3 = v => Math.round(v * 1000) / 1000;
  function dOf(loops, M) {
    const P = (x, y) => { const q = M.transformPoint({ x, y }); return `${r3(q.x)} ${r3(q.y)}`; };
    return loops.map(l => `M${P(l[0][0], l[0][1])}` + l.map(s => isLine(s) ? ` L${P(s[6], s[7])}` : ` C${P(s[2], s[3])} ${P(s[4], s[5])} ${P(s[6], s[7])}`).join('') + ' Z').join(' ');
  }
  const groupM = G => { const g = groupScale(G, time); return new DOMMatrix().translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-(G.p.ax || 0), -(G.p.ay || 0)); };
  // outlines (in canvas pixels) as a drawn shape layer in a look's fill and line, in the parent's own space, so the
  // shape stands where the shapes stood
  function shapeLayer(loops, look, parent, name, t = time) {
    const M = parent ? groupM(parent).inverse() : new DOMMatrix(), pts = loops.flat().flatMap(s => [0, 2, 4, 6].map(i => M.transformPoint({ x: s[i], y: s[i + 1] })));
    const fine = loops.flat().flatMap(s => flat(s, .5).map(p => M.transformPoint({ x: p[1], y: p[2] })));
    const xs = (fine.length ? fine : pts).map(p => p.x), ys = (fine.length ? fine : pts).map(p => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
    const o = state(look, t), lp = look.p;
    const N = makeLayer('path', { x: x0 + w / 2, y: y0 + h / 2, w, h, vb: `${r3(x0)} ${r3(y0)} ${r3(w)} ${r3(h)}`, pathd: dOf(loops, M), pfill: true, prule: 'nonzero',
      fill: o.fill, fill2: lp.fill2, grad: lp.grad, gradAngle: lp.gradAngle, gradMorph: lp.gradMorph, mid1: lp.mid1, mid2: lp.mid2, mid3: lp.mid3, opacity: o.opacity,
      stroke: o.stroke, strokeWidth: o.strokeWidth || 0, cap: 'round', join: 'round', ...Object.fromEntries(Object.keys(lp).filter(k => /^pat[A-Z]|^mesh[A-Z]/.test(k)).map(k => [k, lp[k]])) }, name);
    if (parent) N.parent = parent.id;
    return N;
  }
  function make(layers, mode, opt = {}) {
    const use = layers.filter(L => OK.has(L.type) && (L.type !== 'path' || L.p.pfill || opt.lines));
    if (use.length < (opt.min ?? 2)) throw new Error('Pick two or more shapes: rectangles, ellipses, polygons, stars, blobs or filled drawn shapes');
    const order = [...use].sort((a, b) => S.layers.indexOf(a) - S.layers.indexOf(b)), t = time;
    const shapes = order.map(L => ({ L, loops: outline(L, t), evenodd: L.type === 'path' && L.p.prule === 'evenodd' }));
    const loops = combine(shapes, mode);
    const top = order[order.length - 1], look = mode === 'subtract' ? order[0] : top, parent = order.every(L => L.parent === top.parent) ? groupOf(top) : null;
    if (!loops.length) throw new Error(mode === 'intersect' ? 'Those shapes do not all overlap, so nothing is left' : 'Nothing is left of those shapes');
    commit(); const h0 = hi;
    const N = shapeLayer(loops, look, parent, opt.name || `${MODES.find(m => m[0] === mode)[1]} of ${order.length}`, t);
    // in the top shape's place in the stack; the shapes it came from taken out
    S.layers.splice(S.layers.indexOf(N), 1); S.layers.splice(S.layers.indexOf(top) + 1, 0, N);
    if (!opt.keep) S.layers = S.layers.filter(L => !order.includes(L) && !(opt.drop || []).includes(L));
    tidyGroups(); setSelection([N.id]); refresh(true); commit();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    const nodes = loops.reduce((n, l) => n + l.length, 0);
    status(`${N.name}: one drawn shape, ${loops.length} outline${loops.length === 1 ? '' : 's'} and ${nodes} points`);
    return { layer: N.id, name: N.name, outlines: loops.length, points: nodes, made_from: order.map(L => L.name) };
  }
  // a group set to Combine, made into its one shape
  function flattenGroup(G) { const mode = combineOf(G); if (!mode) throw new Error(`${G.name} is not set to Combine`);
    return make(groupKids(G), mode, { name: G.name, drop: [G] }); }
  const run = mode => { try { const ls = selLayers(); if (ls.length === 1 && ls[0].type === 'group' && combineOf(ls[0])) return flattenGroup(ls[0]); make(ls, mode); } catch (e) { status(e.message); } };
  for (const [m, label] of MODES) COMMANDS.push({ group: 'Layer', label: `Shapes into one: ${label}`, keys: [], run: () => run(m) });
  COMMANDS.push({ group: 'Layer', label: 'Make the combined group one shape', keys: [], run: () => { const G = selLayers().find(L => L.type === 'group'); if (!G) return status('Pick a group set to Combine'); try { flattenGroup(G); } catch (e) { status(e.message); } } });
  // ----- Outline stroke: a layer's line made into a filled drawn shape of the same width, ends and corners -----
  // the lines a layer strokes, as runs of points in canvas pixels (open where a drawn line is open)
  // The pen's own space: where the editor's pen is round. A drawn line's pen is round in its drawing's own units and is
  // stretched with the drawing; a shape's pen is round in the shape's own units. RUNS are in that space, PEN maps it to
  // the canvas, and R is half the line's width there.
  function strokeRuns(L, t) {
    const o = state(L, t), M = Puppet.mat(L, t), runs = [];
    let pen = M, r = (+o.strokeWidth || 0) / 2;
    if (L.type === 'path') { const [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh; pen = M.translate(-o.w / 2, -o.h / 2).scale(kx, ky).translate(-vx, -vy); r = (+o.strokeWidth || 0) / Math.sqrt(Math.abs(kx * ky) || 1) / 2; }
    const tol = .05 / (Math.sqrt(Math.abs(pen.a * pen.d - pen.b * pen.c)) || 1);
    const add = (segs, closed) => { if (!segs.length) return; const pts = [[segs[0][0], segs[0][1]]];
      for (const sg of segs) for (const q of flat(sg, tol).slice(1)) pts.push([q[1], q[2]]);
      if (closed && pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop();
      runs.push({ pts, closed }); };
    if (L.type === 'path') for (const sub of Design.parse(o.pathd)) { const n = sub.nodes; if (n.length < 2) continue; const segs = [];
      const c = (a, b) => segs.push([a[0], a[1], a[4], a[5], b[2], b[3], b[0], b[1]]);
      for (let i = 1; i < n.length; i++) c(n[i - 1], n[i]); if (sub.closed) c(n[n.length - 1], n[0]); add(segs, !!sub.closed); }
    else for (const loop of outline(L, t, true)) add(loop, true);
    return { runs, pen, r };
  }
  // one run's stroke as an outline: along one side and back the other, with round (or the line's own) ends and corners;
  // the inner side of a corner goes through the corner itself, so the overlaps there keep the same winding
  function strokeLoops(run, r, cap, join) {
    const P = run.pts.filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-9), n = P.length; if (n < 2) return [];
    const arcN = a => Math.max(2, Math.ceil(Math.abs(a) / (Math.PI / 36)));
    const arc = (out, c, a0, a1) => { let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; const m = arcN(d); for (let i = 1; i < m; i++) { const a = a0 + d * i / m; out.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); } };
    const nrm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; return [-dy / L, dx / L]; };
    // one side of the line: offset by +r along each piece's normal, with the corners joined
    function side(Q, closed) { const out = [], m = Q.length, segs = closed ? m : m - 1;
      for (let i = 0; i < segs; i++) { const a = Q[i], b = Q[(i + 1) % m], nv = nrm(a, b);
        const pa = [a[0] + nv[0] * r, a[1] + nv[1] * r], pb = [b[0] + nv[0] * r, b[1] + nv[1] * r];
        if (i === 0 && !closed) out.push(pa); else if (i === 0) out.push(pa);
        out.push(pb);
        if (i < segs - 1 || closed) { const c = Q[(i + 2) % m], nw = nrm(b, c), turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
          const qb = [b[0] + nw[0] * r, b[1] + nw[1] * r], bend = Math.atan2(nv[0] * nw[1] - nv[1] * nw[0], nv[0] * nw[0] + nv[1] * nw[1]);
          // along a curve the pieces bend a little at each point: one point on the bisector, no corner
          if (Math.abs(bend) < .25) { const bx = nv[0] + nw[0], by = nv[1] + nw[1], bl = Math.hypot(bx, by) || 1, f = r / Math.cos(bend / 2);
            out[out.length - 1] = [b[0] + bx / bl * f, b[1] + by / bl * f]; continue; }
          if (turn < 0) { // the outside of this corner on this side
            if (join === 'miter') { const cosh = Math.max(.1, Math.sqrt(Math.max(0, (1 + nv[0] * nw[0] + nv[1] * nw[1]) / 2))), mx = (nv[0] + nw[0]), my = (nv[1] + nw[1]), ml = Math.hypot(mx, my) || 1;
              if (1 / cosh < 10) out.push([b[0] + mx / ml * r / cosh, b[1] + my / ml * r / cosh]); }
            else if (join !== 'bevel') arc(out, b, Math.atan2(nv[1], nv[0]), Math.atan2(nw[1], nw[0])); }
          else out.push([b[0], b[1]]);
          out.push(qb); } }
      return out; }
    const capAt = (out, c, from, to) => { // from the end of one side round to the start of the other
      if (cap === 'butt') return; const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]);
      if (cap === 'square') { const dx = (from[0] - c[0]) / r, dy = (from[1] - c[1]) / r, ex = dy, ey = -dx;
        out.push([from[0] + ex * r, from[1] + ey * r], [to[0] + ex * r, to[1] + ey * r]); return; }
      for (let i = 1; i < 18; i++) { const a = a0 - Math.PI * i / 18; out.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); } };
    if (run.closed) { const back = [...P].reverse(); return [side(P, true), side(back, true)]; }
    const A = side(P, false), Bk = side([...P].reverse(), false), loop = [...A];
    capAt(loop, P[n - 1], A[A.length - 1], Bk[0]); loop.push(...Bk); capAt(loop, P[0], Bk[Bk.length - 1], A[0]);
    return [loop];
  }
  // points to a smooth outline: fewer points, curves through the middles of gentle bends, corners kept
  function smoothD(loop, M, tol) {
    const pts = Trace.simplify(loop, tol), n = pts.length; if (n < 3) return '';
    const P = p => { const q = M.transformPoint({ x: p[0], y: p[1] }); return `${r3(q.x)} ${r3(q.y)}`; }, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let d = `M${P(mid(pts[n - 1], pts[0]))}`;
    for (let i = 0; i < n; i++) { const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], m = mid(b, c);
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], cos = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1);
      d += cos < .9 ? ` L${P(b)} L${P(m)}` : ` Q${P(b)} ${P(m)}`; }
    return d + ' Z';
  }
  function outlineStroke(L) {
    if (!OK.has(L.type)) throw new Error('Outline stroke works on rectangles, ellipses, polygons, stars, blobs and drawn lines');
    const o = state(L, time);
    if (!(+o.strokeWidth > 0) || !isColor(resolveColor(o.stroke))) throw new Error(`${L.name} has no line to outline`);
    if ((typeof Widths !== 'undefined' && Widths.on(o)) || +o.ink > 0 || +o.marker > 0 || +o.reveal < 1 || +o.erase > 0) throw new Error(`${L.name}'s line changes as it goes (width, ink, marker or drawing on): outline a plain line`);
    const { runs, pen, r } = strokeRuns(L, time), k = Math.sqrt(Math.abs(pen.a * pen.d - pen.b * pen.c)) || 1;
    const cap = L.type === 'path' ? (o.cap || 'round') : 'round', join = L.type === 'path' ? (o.join || 'round') : 'round';
    // stroked in the pen's space, then put on the canvas
    // dashes, ends and where the line sits (dashes.js, strokealign.js): the dashes cut from each run, the line short of a
    // triangle's or an arrow's tip, the ends as shapes of their own, and a line inside or outside twice as wide
    const D = typeof Dashes !== 'undefined', SA = typeof StrokeAlign !== 'undefined' && StrokeAlign.on(L, o), rr = SA ? r * 2 : r, u = r / (+o.strokeWidth / 2 || 1);
    const pat = D && Dashes.on(o) ? Dashes.pattern(o, cap) : null, dcap = pat && Dashes.roundish(o) ? 'round' : cap, heads = D && Dashes.ends(L, o) ? Dashes.headList(L, o) : [];
    const tS = heads.some(h => h.kind === o.endStart) && o.endStart ? Dashes.trim(o, o.endStart) * u : 0, tE = heads.some(h => h.kind === o.endEnd) && o.endEnd ? Dashes.trim(o, o.endEnd) * u : 0;
    const cut = (pts, a, b) => { const out = []; let at = 0;
      for (let i = 0; i + 1 < pts.length; i++) { const p = pts[i], q = pts[i + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]), lerp = s2 => [p[0] + (q[0] - p[0]) * (s2 - at) / (l || 1), p[1] + (q[1] - p[1]) * (s2 - at) / (l || 1)];
        if (at + l >= a && at <= b) { if (!out.length) out.push(lerp(Math.max(a, at))); if (at + l <= b) out.push(q); else { out.push(lerp(b)); break; } }
        at += l; }
      // points closer than a thousandth of a pixel make a piece with no direction: drop them
      for (let i = out.length - 1; i > 0; i--) if (Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]) < 1e-3 * u) out.splice(i, 1);
      if (out.length === 1) { const p = out[0], i = Math.max(0, Math.min(pts.length - 2, pts.findIndex((_, j) => j > 0) - 1)), dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], n = Math.hypot(dx, dy) || 1; out.push([p[0] + dx / n * 1e-3 * u, p[1] + dy / n * 1e-3 * u]); }
      return out; };
    const lenOf = pts => { let t = 0; for (let i = 0; i + 1 < pts.length; i++) t += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); return t; };
    const pieces = runs.flatMap((run, j) => {
      const first = j === 0 && !run.closed, last = j === runs.length - 1 && !run.closed; if (!pat && !(first && tS) && !(last && tE)) return strokeLoops(run, rr, cap, join);
      const pts = run.closed ? [...run.pts, run.pts[0]] : run.pts, Lr = lenOf(pts);
      const iv = Dashes.intervals(Lr, first ? tS : 0, Lr - (last ? tE : 0), pat && pat.map(v => v * u), (+o.dashShift || 0) * u);
      return iv.flatMap(([a, b]) => strokeLoops({ pts: cut(pts, a, b), closed: false }, rr, dcap, join)); });
    const raw = pieces.map(l => l.map(p => { const q = pen.transformPoint({ x: p[0], y: p[1] }); return [q.x, q.y]; }));
    // a line in two colours along it becomes a fill from its start to its end
    const ends0 = runs.length ? [pen.transformPoint({ x: runs[0].pts[0][0], y: runs[0].pts[0][1] }), (q => pen.transformPoint({ x: q[0], y: q[1] }))(runs[runs.length - 1].pts[runs[runs.length - 1].pts.length - 1])] : null;
    const alongAngle = ends0 ? Math.round(Math.atan2(ends0[1].y - ends0[0].y, ends0[1].x - ends0[0].x) * 180 / Math.PI) : 0;
    if (heads.length) { const M0 = Puppet.mat(L, time), ks = Math.sqrt(Math.abs(M0.a * M0.d - M0.b * M0.c)) || 1, tp = l => l.map(p => { const q = M0.transformPoint({ x: p[0], y: p[1] }); return [q.x, q.y]; });
      for (const h of heads) { const q = Dashes.headPolys(o, h); for (const f of q.fill) raw.push(tp(f)); for (const st of q.stroke) raw.push(...strokeLoops({ pts: tp(st), closed: false }, +o.strokeWidth / 2 * ks, 'round', 'round')); } }
    // the overlaps cleaned away: the outline of everything the stroke covers
    const asSegs = poly => poly.map((p, i) => { const q = poly[(i + 1) % poly.length]; return [p[0], p[1], p[0] + (q[0] - p[0]) / 3, p[1] + (q[1] - p[1]) / 3, p[0] + (q[0] - p[0]) * 2 / 3, p[1] + (q[1] - p[1]) * 2 / 3, q[0], q[1]]; });
    // points on top of each other give pieces of no length, which the joining cannot place: keep one of each
    const tidy = l => l.filter((p, i) => { const q = l[(i + l.length - 1) % l.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4; });
    // A dashed or ended line is many small shapes that do not cross one another, save an end over its line's tip, which
    // the fill covers just the same: each simple one goes as it is, turned the same way round, and only one that crosses
    // itself is joined. A plain line is one shape whose overlaps are cleaned away.
    const crosses = l => { const n = l.length, cr = (o2, p2, q2) => (p2[0] - o2[0]) * (q2[1] - o2[1]) - (p2[1] - o2[1]) * (q2[0] - o2[0]);
      for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const A = l[i], B = l[(i + 1) % n], C = l[j], E = l[(j + 1) % n];
        if (cr(A, B, C) * cr(A, B, E) < 0 && cr(C, E, A) * cr(C, E, B) < 0) return true; } return false; };
    const signed = l => { let t = 0; for (let i = 0; i < l.length; i++) { const p2 = l[i], q2 = l[(i + 1) % l.length]; t += p2[0] * q2[1] - q2[0] * p2[1]; } return t; };
    const polys0 = raw.map(tidy).filter(l => l.length > 2);
    let loops = !pat && !heads.length ? combine([{ loops: polys0.map(asSegs), evenodd: false }], 'union')
      : polys0.flatMap(l => crosses(l) ? combine([{ loops: [asSegs(l)], evenodd: false }], 'union') : [asSegs(signed(l) < 0 ? [...l].reverse() : l)]);
    // inside: what of the twice-wide line is in the shape; outside: what is not
    if (SA && loops.length) loops = combine([{ loops, evenodd: false }, { loops: outline(L, time), evenodd: o.prule === 'evenodd' }], o.salign === 'in' ? 'intersect' : 'subtract');
    if (!loops.length) throw new Error(`${L.name}'s line is too thin to outline`);
    const parent = groupOf(L), Mp = parent ? groupM(parent).inverse() : new DOMMatrix();
    // curves (a shape's own rounded corners, cut against it) as points along them, lines as their start
    const polys = loops.map(l => l.flatMap(s => isLine(s) ? [[s[0], s[1]]] : flat(s, Math.max(.05, r * k * .01)).slice(0, -1).map(q => [q[1], q[2]]))), all = polys.flat().map(p => Mp.transformPoint({ x: p[0], y: p[1] }));
    const xs = all.map(p => p.x), ys = all.map(p => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
    const ds = polys.map(pl => smoothD(pl, Mp, Math.max(.02, r * k * .004))).filter(Boolean);
    commit(); const h0 = hi;
    const N = makeLayer('path', { x: x0 + w / 2, y: y0 + h / 2, w, h, vb: `${r3(x0)} ${r3(y0)} ${r3(w)} ${r3(h)}`, pathd: ds.join(' '), pfill: true, prule: 'nonzero',
      fill: o.stroke, opacity: o.opacity, strokeWidth: 0, ...(typeof StrokeGrad !== 'undefined' && StrokeGrad.on(o) ? { grad: o.sgrad === 'radial' ? 'radial' : 'linear', fill2: o.stroke2, gradAngle: o.sgrad === 'along' ? alongAngle : +o.sgradAngle || 0 } : {}) }, `${L.name} outline`);
    if (parent) N.parent = parent.id;
    S.layers.splice(S.layers.indexOf(N), 1); S.layers.splice(S.layers.indexOf(L) + 1, 0, N);
    // the layer keeps its fill without the line; a line with no fill is replaced
    const filled = L.type !== 'path' || L.p.pfill; if (filled) { L.p.strokeWidth = 0; delete L.keys.strokeWidth; } else S.layers = S.layers.filter(x => x !== L);
    tidyGroups(); setSelection([N.id]); refresh(true); commit();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    status(`${N.name}: the line made into a filled shape${filled ? `; ${L.name} keeps its fill` : ''}`);
    return { layer: N.id, name: N.name, outlines: ds.length, kept: filled ? L.name : null };
  }
  // ----- Text into shapes: the words as one filled drawn shape, letter for letter -----
  // The words are drawn alone, many times their size, and their outline is traced off that drawing: any font the
  // browser can show works, with its kerning, spacing and lines as they stand; at that size the outline is within a
  // small part of a pixel of the letters. Curves come out as curves and corners as corners.
  function textToShapes(L) {
    if (L?.type !== 'text') throw new Error('Pick a text layer');
    const o = state(L, time);
    const b = bounds(L, time), M = Puppet.mat(L, time), pad = Math.max(4, o.size * .3) + (+o.strokeWidth || 0);
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => M.transformPoint({ x: u * (b.w / 2 + pad), y: v * (b.h / 2 + pad) }));
    const x0 = Math.floor(Math.min(...cs.map(q => q.x))), y0 = Math.floor(Math.min(...cs.map(q => q.y))), x1 = Math.ceil(Math.max(...cs.map(q => q.x))), y1 = Math.ceil(Math.max(...cs.map(q => q.y)));
    const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0), K = Math.max(2, Math.min(16, 4096 / Math.max(bw, bh), Math.sqrt(16e6 / (bw * bh))));
    const W = Math.ceil(bw * K), H = Math.ceil(bh * K), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    // only this layer, solid, with nothing round it that would change its edge
    const was = S.layers.map(X => X.hidden), keep = { ...L.p }, keys = L.keys;
    try {
      S.layers.forEach(X => { if (X !== L) X.hidden = true; });
      Object.assign(L.p, { fill: '#000000', grad: 'none', opacity: 1, strokeWidth: 0, shadow: 0, blur: 0, rgb: 0, boil: 0, echo: 0, rep: 0 });
      L.keys = Object.fromEntries(Object.entries(keys).filter(([k]) => !['fill', 'opacity', 'strokeWidth', 'shadow', 'blur'].includes(k)));
      renderScene(g, time, K, { frame: true, transparent: true, dx: -x0 * K, dy: -y0 * K });
    } finally { S.layers.forEach((X, i) => { if (was[i] === undefined) delete X.hidden; else X.hidden = was[i]; }); L.p = keep; L.keys = keys; }
    const d = g.getImageData(0, 0, W, H).data, mask = new Float32Array(W * H); let any = 0;
    for (let i = 0; i < mask.length; i++) { mask[i] = d[i * 4 + 3] / 255; any += mask[i] > .5; }
    if (!any) throw new Error(`${L.name} draws nothing here to turn into shapes`);
    const raw = Trace.contours(mask, W, H).map(lp => lp.map(([x, y]) => [x0 + (x + .5) / K, y0 + (y + .5) / K]));
    const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
    const loops = raw.filter(P => Math.abs(area(P)) > 4 / (K * K));
    const parent = groupOf(L), Mp = parent ? groupM(parent).inverse() : new DOMMatrix();
    const ds = loops.map(P => smoothD(P, Mp, .35 / K)).filter(Boolean); if (!ds.length) throw new Error(`${L.name} is too small to turn into shapes`);
    const pts = loops.flat().map(p => Mp.transformPoint({ x: p[0], y: p[1] })), xs = pts.map(q => q.x), ys = pts.map(q => q.y);
    const px0 = Math.min(...xs), py0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - px0), h = Math.max(1, Math.max(...ys) - py0);
    commit(); const h0 = hi;
    const N = makeLayer('path', { x: px0 + w / 2, y: py0 + h / 2, w, h, vb: `${r3(px0)} ${r3(py0)} ${r3(w)} ${r3(h)}`, pathd: ds.join(' '), pfill: true, prule: 'evenodd',
      fill: o.fill, fill2: L.p.fill2, grad: L.p.grad, gradAngle: L.p.gradAngle, gradMorph: L.p.gradMorph, mid1: L.p.mid1, mid2: L.p.mid2, mid3: L.p.mid3, opacity: o.opacity,
      stroke: o.stroke, strokeWidth: 0, ...Object.fromEntries(Object.keys(L.p).filter(k => /^pat[A-Z]|^mesh[A-Z]/.test(k)).map(k => [k, L.p[k]])) }, `${L.name} shapes`);
    if (parent) N.parent = parent.id;
    N.in = L.in; N.out = L.out;
    S.layers.splice(S.layers.indexOf(N), 1); S.layers.splice(S.layers.indexOf(L), 1, N);
    tidyGroups(); setSelection([N.id]); refresh(true); commit();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    status(`${N.name}: the words as one drawn shape, ${ds.length} outline${ds.length === 1 ? '' : 's'}`);
    return { layer: N.id, name: N.name, outlines: ds.length };
  }
  // the right-click menu: with two or more shapes picked, or a group set to Combine
  const items = L => { const ls = selLayers();
    if (L?.type === 'group' && combineOf(L)) return [{ label: 'Make the combined group one shape', act: () => { try { flattenGroup(L); } catch (e) { status(e.message); } } }];
    const out = [];
    if (L?.type === 'text') out.push({ label: 'Text into shapes', act: () => { try { textToShapes(L); } catch (e) { status(e.message); } } });
    if (OK.has(L?.type) && +L.p.strokeWidth > 0) out.push({ label: 'Outline stroke', act: () => { try { outlineStroke(L); } catch (e) { status(e.message); } } });
    if (OK.has(L?.type) && ls.filter(x => OK.has(x.type)).length >= 2) out.push({ label: 'Shapes into one', sub: MODES.map(([m, label]) => ({ label, act: () => run(m) })) });
    if (OK.has(L?.type) && ls.filter(x => OK.has(x.type)).length >= 2 && typeof ShapeBuilder !== 'undefined') out.push({ label: 'Shape builder', act: () => ShapeBuilder.start() });
    if (OK.has(L?.type) && (L.type !== 'path' || L.p.pfill) && typeof VectorCut !== 'undefined') out.push({ label: 'Vector eraser', act: () => VectorCut.start('erase') }, { label: 'Knife', act: () => VectorCut.start('knife') });
    return out; };
  COMMANDS.push({ group: 'Layer', label: 'Text into shapes (the words as one drawn shape)', keys: [], run: () => { const L = cur(); if (!L) return status('Pick a text layer'); try { textToShapes(L); } catch (e) { status(e.message); } } });
  COMMANDS.push({ group: 'Layer', label: 'Outline stroke (the line made into a filled shape)', keys: [], run: () => { const L = cur(); if (!L) return status('Pick a shape or a line'); try { outlineStroke(L); } catch (e) { status(e.message); } } });
  Object.assign(LIVE.ops, {
    text_to_shapes: a => { const L = a.layer != null ? S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) : cur(); if (!L) throw new Error(a.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'No layer picked');
      return { ok: true, ...textToShapes(L) }; },
    outline_stroke: a => { const L = a.layer != null ? S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) : cur(); if (!L) throw new Error(a.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'No layer picked');
      return { ok: true, ...outlineStroke(L) }; },
    shapes_into_one: a => {
      const find = v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v);
      if (a.group != null) { const G = find(a.group); if (!G) throw new Error(`No layer ${JSON.stringify(a.group)}`); return { ok: true, ...flattenGroup(G) }; }
      const ls = (a.layers || []).map(v => { const L = find(v); if (!L) throw new Error(`No layer ${JSON.stringify(v)}`); return L; });
      return { ok: true, ...make(ls.length ? ls : selLayers(), a.mode || 'union', { name: a.name }) };
    },
  });
  return { OK, outline, combine, arrange, loopsFor, flat, winding, dOf, groupM, shapeLayer, strokeLoops, make, flattenGroup, outlineStroke, textToShapes, items, MODES };
})();
