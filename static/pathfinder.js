// ---------- Shapes into one: Union, Subtract, Intersect and Exclude as a real drawn shape ----------
// Pick two or more shapes (rectangles, ellipses, polygons, stars, blobs or filled drawn shapes) and Shapes into one
// (the palette, or a shape's right-click menu) makes them one drawn shape, its outline worked out exactly: Union is
// everything any of them covers, Subtract is the bottom shape with the others cut out of it, Intersect is only where
// they all overlap, and Exclude is where an odd number of them overlap. The curves stay curves (cut where outlines
// cross, never turned into many little lines), holes stay holes, and the new shape takes the look of the top shape
// (the bottom one for Subtract), in its place in the stack; the shapes it was made from are taken out, and undo puts
// them back. A group set to Combine can be made into its one shape the same way. It is taken at the playhead, so
// keys on the shapes it was made from do not carry over. Agents use shapes_into_one.
const Pathfinder = (() => {
  const OK = new Set(['rect', 'ellipse', 'polygon', 'star', 'blob', 'path']);
  const MODES = [['union', 'Union'], ['subtract', 'Subtract'], ['intersect', 'Intersect'], ['exclude', 'Exclude']];
  const KAPPA = 0.5522847498307936;
  // ----- a layer's outline: closed loops of cubic curves, in canvas pixels -----
  function outline(L, t) {
    const o = state(L, t), loops = []; let loop = null, cx = 0, cy = 0, sx = 0, sy = 0, fresh = true;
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
      roundRect(x, y, w, h, r) { r = Math.max(0, Math.min(+r || 0, Math.abs(w) / 2, Math.abs(h) / 2)); if (!r) return this.rect(x, y, w, h);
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
    const M = Puppet.mat(L, t);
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
    // cut each curve where it crosses, and keep a piece only where the result is on one side of it and not the other
    const pieces = [];
    for (const g of segs) {
      const ts = [...new Set(g.ts.map(t => Math.round(t * 1e9) / 1e9))].sort((a, b) => a - b); let rest = g.s, done = 0;
      const parts = []; for (const t of ts) { const [a, b] = split(rest, (t - done) / (1 - done)); parts.push(a); rest = b; done = t; } parts.push(rest);
      for (const p of parts) {
        const [mx, my] = at(p, .5), [tx, ty] = tan(p, .5), L = Math.hypot(tx, ty); if (L < 1e-12 || Math.hypot(p[6] - p[0], p[7] - p[1]) + Math.hypot(p[2] - p[0], p[3] - p[1]) < 1e-9) continue;
        const nx = -ty / L * eps, ny = tx / L * eps, r = rule(inside(mx + nx, my + ny)), l = rule(inside(mx - nx, my - ny));
        if (r === l) continue;
        pieces.push(r ? p : [p[6], p[7], p[4], p[5], p[2], p[3], p[0], p[1]]);   // the result always on the right
      }
    }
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
    return loops;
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
  function make(layers, mode, opt = {}) {
    const use = layers.filter(L => OK.has(L.type) && (L.type !== 'path' || L.p.pfill || opt.lines));
    if (use.length < (opt.min ?? 2)) throw new Error('Pick two or more shapes: rectangles, ellipses, polygons, stars, blobs or filled drawn shapes');
    const order = [...use].sort((a, b) => S.layers.indexOf(a) - S.layers.indexOf(b)), t = time;
    const shapes = order.map(L => ({ L, loops: outline(L, t), evenodd: L.type === 'path' && L.p.prule === 'evenodd' }));
    const loops = combine(shapes, mode);
    const top = order[order.length - 1], look = mode === 'subtract' ? order[0] : top, parent = order.every(L => L.parent === top.parent) ? groupOf(top) : null;
    if (!loops.length) throw new Error(mode === 'intersect' ? 'Those shapes do not all overlap, so nothing is left' : 'Nothing is left of those shapes');
    // in the parent's own space, so the shape stands where the shapes stood
    const M = parent ? groupM(parent).inverse() : new DOMMatrix(), pts = loops.flat().flatMap(s => [0, 2, 4, 6].map(i => M.transformPoint({ x: s[i], y: s[i + 1] })));
    const fine = loops.flat().flatMap(s => flat(s, .5).map(p => M.transformPoint({ x: p[1], y: p[2] })));
    const xs = (fine.length ? fine : pts).map(p => p.x), ys = (fine.length ? fine : pts).map(p => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
    const o = state(look, t), lp = look.p;
    commit(); const h0 = hi;
    const N = makeLayer('path', { x: x0 + w / 2, y: y0 + h / 2, w, h, vb: `${r3(x0)} ${r3(y0)} ${r3(w)} ${r3(h)}`, pathd: dOf(loops, M), pfill: true, prule: 'nonzero',
      fill: o.fill, fill2: lp.fill2, grad: lp.grad, gradAngle: lp.gradAngle, gradMorph: lp.gradMorph, mid1: lp.mid1, mid2: lp.mid2, mid3: lp.mid3, opacity: o.opacity,
      stroke: o.stroke, strokeWidth: o.strokeWidth || 0, cap: 'round', join: 'round', ...Object.fromEntries(Object.keys(lp).filter(k => /^pat[A-Z]|^mesh[A-Z]/.test(k)).map(k => [k, lp[k]])) },
      opt.name || `${MODES.find(m => m[0] === mode)[1]} of ${order.length}`);
    if (parent) N.parent = parent.id;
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
  // the right-click menu: with two or more shapes picked, or a group set to Combine
  const items = L => { const ls = selLayers();
    if (L?.type === 'group' && combineOf(L)) return [{ label: 'Make the combined group one shape', act: () => { try { flattenGroup(L); } catch (e) { status(e.message); } } }];
    if (!OK.has(L?.type) || ls.filter(x => OK.has(x.type)).length < 2) return [];
    return [{ label: 'Shapes into one', sub: MODES.map(([m, label]) => ({ label, act: () => run(m) })) }]; };
  Object.assign(LIVE.ops, {
    shapes_into_one: a => {
      const find = v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v);
      if (a.group != null) { const G = find(a.group); if (!G) throw new Error(`No layer ${JSON.stringify(a.group)}`); return { ok: true, ...flattenGroup(G) }; }
      const ls = (a.layers || []).map(v => { const L = find(v); if (!L) throw new Error(`No layer ${JSON.stringify(v)}`); return L; });
      return { ok: true, ...make(ls.length ? ls : selLayers(), a.mode || 'union', { name: a.name }) };
    },
  });
  return { outline, combine, make, flattenGroup, items, MODES };
})();
