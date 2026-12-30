// Simplify a line: the same shape with far fewer points, for lines that came in with too many (a traced picture, a
// placed PDF or SVG, a shaky pen line). Each part of the line between sharp corners is followed closely and drawn
// again with as few smooth curves as stay within the amount allowed, corners kept sharp (or smoothed over when Keep
// sharp corners is off). Right-click a drawn line (or the command search, for every picked line): Simplify the
// line… shows it live as Amount moves, with the points before and after, in one step of undo. Lines made with the
// Draw tool keep their strokes, so they still draw on stroke by stroke. Agents use simplify_lines.
const Simplify2D = (() => {
  const D = () => Design;
  const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]], add2 = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = a => Math.hypot(a[0], a[1]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
  const bez = (P, t) => { const u = 1 - t; return [u * u * u * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t * t * t * P[3][0], u * u * u * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t * t * t * P[3][1]]; };
  const bezD = (P, t) => { const u = 1 - t; return [3 * u * u * (P[1][0] - P[0][0]) + 6 * u * t * (P[2][0] - P[1][0]) + 3 * t * t * (P[3][0] - P[2][0]), 3 * u * u * (P[1][1] - P[0][1]) + 6 * u * t * (P[2][1] - P[1][1]) + 3 * t * t * (P[3][1] - P[2][1])]; };
  const bezDD = (P, t) => { const u = 1 - t; return [6 * u * (P[2][0] - 2 * P[1][0] + P[0][0]) + 6 * t * (P[3][0] - 2 * P[2][0] + P[1][0]), 6 * u * (P[2][1] - 2 * P[1][1] + P[0][1]) + 6 * t * (P[3][1] - 2 * P[2][1] + P[1][1])]; };
  const nodeBez = (a, b) => [[a[0], a[1]], [a[4], a[5]], [b[2], b[3]], [b[0], b[1]]];

  // ----- a subpath as close points, with where each of its own points falls -----
  function dense(sub, step) {
    const n = sub.nodes, segs = sub.closed ? n.length : n.length - 1, pts = [], at = [];
    for (let s = 0; s < segs; s++) {
      const P = nodeBez(n[s], n[(s + 1) % n.length]);
      let L = 0; for (let k = 1; k <= 8; k++) L += len(sub2(bez(P, k / 8), bez(P, (k - 1) / 8)));
      const m = Math.max(1, Math.ceil(L / step)); at.push(pts.length);
      for (let k = 0; k < m; k++) pts.push(bez(P, k / m));
    }
    if (!sub.closed) { const l = n[n.length - 1]; at.push(pts.length); pts.push([l[0], l[1]]); }
    return { pts, at };
  }
  // the points where the line turns sharply, judged over a stretch R either side, so a shaky hand is no corner
  function cornersOf(pts, at, closed, R) {
    const n = pts.length, turn = [];
    const walk = (i, dir) => { let d = 0, j = i; for (let k = 0; k < n; k++) { const q = closed ? (j + dir + n) % n : j + dir; if (q < 0 || q >= n) return null; d += len(sub2(pts[q], pts[j])); j = q; if (d >= R) return j; } return null; };
    for (const i of at) {
      const b = walk(i, -1), f = walk(i, 1); if (b == null || f == null) continue;
      const c = dot(unit(sub2(pts[i], pts[b])), unit(sub2(pts[f], pts[i]))); if (c < Math.cos(35 * Math.PI / 180)) turn.push([i, c]);
    }
    // the points round one corner all turn: keep the sharpest, and none within the stretch of it
    turn.sort((a, b) => a[1] - b[1]); const keep = [];
    for (const [i] of turn) if (!keep.some(k => len(sub2(pts[k], pts[i])) < R)) keep.push(i);
    return new Set(keep);
  }

  // ----- fitting curves to points (the classic least-squares fit, split where it strays) -----
  function chord(pts) { const u = [0]; for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + len(sub2(pts[i], pts[i - 1]))); const T = u[u.length - 1] || 1; return u.map(v => v / T); }
  function fitOne(pts, u, t1, t2) {
    const p0 = pts[0], p3 = pts[pts.length - 1]; let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < pts.length; i++) {
      const t = u[i], s = 1 - t, b0 = s * s * s, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b3 = t * t * t, A1 = mul(t1, b1), A2 = mul(t2, b2);
      c00 += dot(A1, A1); c01 += dot(A1, A2); c11 += dot(A2, A2);
      const tmp = sub2(pts[i], add2(add2(mul(p0, b0 + b1), mul(p3, b2 + b3)), [0, 0])); x0 += dot(A1, tmp); x1 += dot(A2, tmp);
    }
    const det = c00 * c11 - c01 * c01, seg = len(sub2(p3, p0));
    let a1 = Math.abs(det) > 1e-12 ? (x0 * c11 - x1 * c01) / det : 0, a2 = Math.abs(det) > 1e-12 ? (c00 * x1 - c01 * x0) / det : 0;
    if (a1 < seg * 1e-6 || a2 < seg * 1e-6) a1 = a2 = seg / 3;
    return [p0, add2(p0, mul(t1, a1)), add2(p3, mul(t2, a2)), p3];
  }
  function errorOf(P, pts, u) { let m = 0, at = Math.floor(pts.length / 2); for (let i = 1; i < pts.length - 1; i++) { const d = len(sub2(bez(P, u[i]), pts[i])); if (d > m) { m = d; at = i; } } return [m, at]; }
  function reparam(P, pts, u) {
    return u.map((t, i) => { const q = sub2(bez(P, t), pts[i]), d1 = bezD(P, t), d2 = bezDD(P, t), num = dot(q, d1), den = dot(d1, d1) + dot(q, d2);
      return Math.abs(den) < 1e-12 ? t : Math.max(0, Math.min(1, t - num / den)); });
  }
  // the way the line goes at point I, judged over a stretch R either side (so a shaky hand does not tip it)
  function along(pts, i, R, dir = 0) {
    const far = (d) => { let j = i, s = 0; while (j + d >= 0 && j + d < pts.length && s < R) { s += len(sub2(pts[j + d], pts[j])); j += d; } return j; };
    const a = dir > 0 ? i : far(-1), b = dir < 0 ? i : far(1);
    return unit(sub2(pts[b], pts[a]));
  }
  let R_ = 1;
  function fit(pts, t1, t2, tol, out, depth = 0) {
    if (pts.length === 2) { const d = len(sub2(pts[1], pts[0])) / 3; out.push([pts[0], add2(pts[0], mul(t1, d)), add2(pts[1], mul(t2, d)), pts[1]]); return; }
    let u = chord(pts), P = fitOne(pts, u, t1, t2), [e, at] = errorOf(P, pts, u);
    if (e <= tol) { out.push(P); return; }
    if (e <= tol * 4) for (let k = 0; k < 6; k++) { u = reparam(P, pts, u); P = fitOne(pts, u, t1, t2); [e, at] = errorOf(P, pts, u); if (e <= tol) { out.push(P); return; } }
    if (depth > 40 || pts.length < 4) { out.push(P); return; }
    at = Math.max(1, Math.min(pts.length - 2, at));
    const tc = mul(along(pts, at, R_), -1);
    fit(pts.slice(0, at + 1), t1, tc, tol, out, depth + 1); fit(pts.slice(at), mul(tc, -1), t2, tol, out, depth + 1);
  }
  // one subpath again, with as few curves as stay within TOL of it
  function simplifySub(sub, tol, keepCorners) {
    if (sub.nodes.length < 2) return sub;
    const { pts, at } = dense(sub, Math.max(tol / 3, 1e-3)); if (pts.length < 3) return sub;
    const n = pts.length, sharp = keepCorners ? cornersOf(pts, at, sub.closed, Math.max(tol * 3, 1e-3)) : new Set();
    if (!sub.closed) { sharp.add(0); sharp.add(n - 1); }
    const cuts = [...sharp].sort((a, b) => a - b);
    R_ = Math.max(tol * 2, 1e-3);
    const curves = [], wrapped = i => sub.closed ? along([...pts.slice(i), ...pts.slice(0, i), ...pts.slice(i), ...pts.slice(0, i)], n, R_) : along(pts, i, R_);
    const tanAt = i => wrapped(i);
    const runs = [];
    if (sub.closed) {
      const c = cuts.length ? cuts : [0];
      for (let k = 0; k < c.length; k++) { const a = c[k], b = c[(k + 1) % c.length]; const idx = []; for (let i = a; ; i = (i + 1) % n) { idx.push(i); if (i === b && idx.length > 1) break; if (idx.length > n + 1) break; } if (c.length === 1) idx.push(a); runs.push({ idx, sharpA: cuts.length > 0, sharpB: cuts.length > 0 }); }
      if (c.length === 1 && runs[0].idx[runs[0].idx.length - 1] === runs[0].idx[runs[0].idx.length - 2]) runs[0].idx.pop();
    } else {
      for (let k = 0; k + 1 < cuts.length; k++) { const idx = []; for (let i = cuts[k]; i <= cuts[k + 1]; i++) idx.push(i); runs.push({ idx, sharpA: true, sharpB: true }); }
    }
    for (const r of runs) {
      const P = r.idx.map(i => pts[i]), a = r.idx[0], b = r.idx[r.idx.length - 1];
      const t1 = r.sharpA ? along(P, 0, R_, 1) : tanAt(a), t2 = r.sharpB ? mul(along(P, P.length - 1, R_, -1), -1) : mul(tanAt(b), -1);
      fit(P, t1, t2, tol, curves);
    }
    if (!curves.length) return sub;
    // the curves as nodes [point, handle in, handle out]
    const nodes = [[...curves[0][0], ...curves[0][0], ...curves[0][1]]];
    for (let i = 0; i < curves.length; i++) {
      const C = curves[i], next = curves[i + 1];
      if (next) nodes.push([...C[3], ...C[2], ...next[1]]);
      else if (sub.closed) { nodes[0][2] = C[2][0]; nodes[0][3] = C[2][1]; }
      else nodes.push([...C[3], ...C[2], ...C[3]]);
    }
    return { closed: sub.closed, nodes: nodes.map(v => v.map(x => Math.round(x * 100) / 100)) };
  }
  // how far the line may move for an amount from 0 (hardly at all) to 100 (a lot), against the line's own size
  function tolFor(subs, amount) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of subs) for (const n of s.nodes) { x0 = Math.min(x0, n[0]); y0 = Math.min(y0, n[1]); x1 = Math.max(x1, n[0]); y1 = Math.max(y1, n[1]); }
    const diag = Math.hypot(x1 - x0, y1 - y0) || 1, a = Math.max(0, Math.min(100, +amount)) / 100;
    return diag * (.0004 + a * a * .02);
  }
  const countD = d => D().parse(d).reduce((n, s) => n + s.nodes.length, 0);
  function simplifyD(d, amount = 40, keepCorners = true) {
    const subs = D().parse(d); if (!subs.length) return d; const tol = tolFor(subs, amount);
    return D().dOf(subs.map(s => simplifySub(s, tol, keepCorners)));
  }

  // ----- on layers: a path's own line (and its keyed lines), or a Draw tool drawing's strokes -----
  const canDo = L => L?.type === 'path' && (L.drawn?.length || String(L.p.pathd || '').trim());
  const pointsOf = L => L.drawn ? L.drawn.reduce((n, s) => n + s.pts.length, 0) : countD(L.p.pathd) + (L.keys.pathd || []).reduce((n, k) => n + countD(k.v), 0);
  function apply(L, base, amount, keepCorners) {
    if (base.drawn) {
      // a drawing keeps its strokes: each one with fewer points, then the line made again from them
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const s of base.drawn) for (const [x, y] of s.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const eps = Math.hypot(x1 - x0, y1 - y0) * (.0004 + (amount / 100) ** 2 * .02);
      L.drawn = base.drawn.map(s => ({ ...s, pts: s.pts.length > 2 ? Draw.simplify(s.pts.map(p => [p[0], p[1]]), eps) : s.pts.map(p => [p[0], p[1]]) }));
      const shape = Draw.shapeOf(L.drawn, L.p.strokeWidth || 4); Object.assign(L.p, shape); L.drawnAt = [shape.x, shape.y]; return;
    }
    L.p.pathd = simplifyD(base.pathd, amount, keepCorners);
    if (base.keys) L.keys.pathd = base.keys.map(k => ({ ...k, v: simplifyD(k.v, amount, keepCorners) }));
  }
  const baseOf = L => ({ pathd: L.p.pathd, keys: L.keys.pathd ? L.keys.pathd.map(k => ({ ...k })) : null, drawn: L.drawn ? JSON.parse(JSON.stringify(L.drawn)) : null, p: { x: L.p.x, y: L.p.y, w: L.p.w, h: L.p.h, vb: L.p.vb }, drawnAt: L.drawnAt });
  function restore(L, b) { L.p.pathd = b.pathd; if (b.keys) L.keys.pathd = b.keys; if (b.drawn) { L.drawn = b.drawn; Object.assign(L.p, b.p); L.drawnAt = b.drawnAt; } }

  function open(layers) {
    const ls = (layers || selLayers()).filter(canDo); if (!ls.length) return status('Pick a drawn line or shape to simplify');
    const bases = new Map(ls.map(L => [L, baseOf(L)])), before = ls.reduce((n, L) => n + pointsOf(L), 0);
    const st = { amount: 40, corners: true };
    const w = document.createElement('div'); w.className = 'modal-wrap';
    w.innerHTML = `<div class="modal simp"><h3>Simplify the line${ls.length > 1 ? 's' : ''}</h3><p>The same shape with fewer points. Move Amount to see how far it can go.</p>
      <label class="simp-row"><span>Amount</span><input type="range" min="0" max="100" step="1" value="${st.amount}" data-s="amount"><b class="simp-v">${st.amount}</b></label>
      <label class="simp-row simp-check"><input type="checkbox" data-s="corners" checked> Keep sharp corners</label>
      <p class="simp-count"></p>
      <div class="mbtns"><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="apply">Simplify</button></div></div>`;
    document.body.appendChild(w);
    const show = () => { for (const L of ls) apply(L, bases.get(L), st.amount, st.corners); const after = ls.reduce((n, L) => n + pointsOf(L), 0);
      w.querySelector('.simp-count').textContent = `${before} points down to ${after}.`; w.querySelector('.simp-v').textContent = st.amount; render(); };
    const done = ok => { if (!ok) { for (const L of ls) restore(L, bases.get(L)); render(); } else { commit(); refresh(); status(`Simplified ${ls.length > 1 ? `${ls.length} lines` : ls[0].name}: ${w.querySelector('.simp-count').textContent}`); } w.remove(); };
    w.addEventListener('input', e => { const k = e.target.dataset.s; if (!k) return; if (k === 'amount') st.amount = +e.target.value; else st.corners = e.target.checked; show(); });
    w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) done(b.dataset.a === 'apply'); });
    w.addEventListener('pointerdown', e => { if (e.target === w) done(false); });
    show();
  }
  (window.LAYER_MENU ||= []).push(L => canDo(L) ? [{ label: 'Simplify the line…', act: () => open(selLayers().includes(L) ? selLayers() : [L]) }] : []);
  COMMANDS.push({ group: 'Design', label: 'Simplify the line: the same shape with fewer points…', keys: [], run: () => open() });

  LIVE.ops.simplify_lines = a => {
    a ||= {}; const want = [].concat(a.layer ?? a.layers ?? []).map(String);
    const ls = (want.length ? S.layers.filter(L => want.includes(String(L.id)) || want.includes(L.name)) : selLayers()).filter(canDo);
    if (!ls.length) throw new Error('layer: the drawn lines or shapes to simplify (path layers)');
    const amount = Math.max(0, Math.min(100, +(a.amount ?? 40))), corners = a.keep_corners !== false;
    commit(); const out = ls.map(L => { const b = pointsOf(L); apply(L, baseOf(L), amount, corners); return { layer: L.name, points_before: b, points_after: pointsOf(L) }; });
    commit(); refresh(); return { ok: true, amount, keep_corners: corners, lines: out };
  };
  return { simplifyD, simplifySub, tolFor, open, countD };
})();
