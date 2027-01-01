// ---------- Outline effects: rounding, growing, zig-zag and roughen on a shape's own outline ----------
// Any shape (a box, an oval, a star, a polygon, a blob, an arc, a drawn line, a picture's edge) can have its outline
// changed as it is drawn, in this order: Rounding rounds each sharp corner between two straight sides to that
// radius (never more than half a side); Grow moves the outline out (or in, below 0) by that many pixels,
// with round outer corners; Zig-zag puts ridges of that height along it, Ridges of them per 100 px; Roughen pushes it
// about by up to that much, Bumps of them per 100 px, and with Speed above 0 the bumps keep moving (moves a second).
// Smooth makes the ridges and bumps curves rather than sharp points. Bloat (-100 to 100) bows every side
// in towards the middle (a star from a box) or out from it (a pillow), its corners staying put; Twist turns the
// outline round its middle, most at the middle and not at all at its furthest points, so straight sides wind into
// curves. Everything is keyable. The fill, the stroke, a picture's crop to its shape and SVG export all follow the
// changed outline.
const Bend = (() => {
  const KEYS = ['bendRound', 'bendOffset', 'bendPucker', 'bendTwist', 'bendZig', 'bendZigN', 'bendRough', 'bendRoughN', 'bendRoughMove', 'bendSmooth'];
  const DEFAULTS = { bendRound: 0, bendOffset: 0, bendPucker: 0, bendTwist: 0, bendZig: 0, bendZigN: 8, bendRough: 0, bendRoughN: 6, bendRoughMove: 0, bendSmooth: false };
  // short, to fit the inspector: Ridges and Bumps count per 100 px, Speed is moves per second
  const LABEL = { bendRound: 'Rounding', bendOffset: 'Grow', bendPucker: 'Bloat', bendTwist: 'Twist°', bendZig: 'Zig-zag', bendZigN: 'Ridges', bendRough: 'Roughen', bendRoughN: 'Bumps', bendRoughMove: 'Speed', bendSmooth: 'Smooth' };
  const on = o => +o.bendRound > 0 || (+o.bendOffset || 0) !== 0 || (+o.bendPucker || 0) !== 0 || (+o.bendTwist || 0) !== 0 || +o.bendZig > 0 || +o.bendRough > 0;
  // the rows that only matter once their effect is on
  const hidden = (k, o, L) => {
    const keyed = x => !!L.keys?.[x]?.length;
    if (k === 'bendZigN') return !(+o.bendZig > 0 || keyed('bendZig'));
    if (k === 'bendRoughN' || k === 'bendRoughMove') return !(+o.bendRough > 0 || keyed('bendRough'));
    if (k === 'bendSmooth') return !(+o.bendZig > 0 || +o.bendRough > 0 || keyed('bendZig') || keyed('bendRough'));
    return false;
  };

  // ----- a pen that keeps what it draws as runs of points -----
  // each run: pts [[x, y]], joint[i] (a point where two drawn pieces meet), flat[i] (the piece from point i to the next
  // is a straight line), closed
  function pen() {
    let runs = [], cur = null, x = 0, y = 0, sx = 0, sy = 0;
    const start = (a, b) => { cur = { pts: [[a, b]], joint: [true], flat: [], closed: false }; runs.push(cur); x = sx = a; y = sy = b; };
    const add = (a, b, straight, joint) => {
      if (!cur) start(x, y); const l = cur.pts[cur.pts.length - 1];
      if (Math.hypot(a - l[0], b - l[1]) < 1e-7) { if (joint) cur.joint[cur.joint.length - 1] = true; return; }
      cur.flat.push(straight); cur.pts.push([a, b]); cur.joint.push(joint); x = a; y = b;
    };
    const P = {
      runs: () => runs,
      beginPath() { runs = []; cur = null; },
      moveTo(a, b) { start(a, b); },
      lineTo(a, b) { if (!cur) { start(a, b); return; } add(a, b, true, true); },
      bezierCurveTo(c1x, c1y, c2x, c2y, a, b) {
        if (!cur) start(x, y); const x0 = x, y0 = y;
        const len = Math.hypot(c1x - x0, c1y - y0) + Math.hypot(c2x - c1x, c2y - c1y) + Math.hypot(a - c2x, b - c2y), n = Math.max(4, Math.min(96, Math.ceil(len / 3)));
        for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t;
          add(u * u * u * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * a, u * u * u * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * b, false, i === n); }
      },
      quadraticCurveTo(cx, cy, a, b) { const x0 = x, y0 = y; P.bezierCurveTo(x0 + 2 / 3 * (cx - x0), y0 + 2 / 3 * (cy - y0), a + 2 / 3 * (cx - a), b + 2 / 3 * (cy - b), a, b); },
      closePath() { if (!cur) return; const f = cur.pts[0], l = cur.pts[cur.pts.length - 1];
        if (cur.pts.length > 1 && Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) { cur.pts.pop(); cur.joint.pop(); const s = cur.flat.pop(); cur.flat.push(s); } else cur.flat.push(true);
        cur.closed = true; cur = null; x = sx; y = sy; },
      ellipse(cx, cy, rx, ry, rot = 0, a0 = 0, a1 = Math.PI * 2, ccw = false) {
        let sweep = a1 - a0; if (ccw && sweep > 0) sweep -= Math.PI * 2; if (!ccw && sweep < 0) sweep += Math.PI * 2;
        if (Math.abs(a1 - a0) >= Math.PI * 2 - 1e-9) sweep = ccw ? -Math.PI * 2 : Math.PI * 2;
        const cs = Math.cos(rot), sn = Math.sin(rot), pt = a => { const px = rx * Math.cos(a), py = ry * Math.sin(a); return [cx + px * cs - py * sn, cy + px * sn + py * cs]; };
        const n = Math.max(8, Math.min(256, Math.ceil(Math.abs(sweep) * Math.max(Math.abs(rx), Math.abs(ry)) / 3)));
        const s = pt(a0); if (!cur) start(s[0], s[1]); else add(s[0], s[1], true, true);
        const full = Math.abs(Math.abs(sweep) - Math.PI * 2) < 1e-9;
        for (let i = 1; i <= (full ? n - 1 : n); i++) { const p = pt(a0 + sweep * i / n); add(p[0], p[1], false, !full && i === n); }
        if (full) { cur.flat.push(false); cur.closed = true; cur = null; x = sx; y = sy; }
      },
      arc(cx, cy, r, a0, a1, ccw) { P.ellipse(cx, cy, r, r, 0, a0, a1, ccw); },
      rect(a, b, w, h) { P.moveTo(a, b); P.lineTo(a + w, b); P.lineTo(a + w, b + h); P.lineTo(a, b + h); P.closePath(); },
      roundRect(a, b, w, h, r) {
        if (Array.isArray(r) && typeof Corners !== 'undefined') return Corners.path(P, a, b, w, h, r);
        if (w < 0) { a += w; w = -w; } if (h < 0) { b += h; h = -h; } r = Math.max(0, Math.min(+(Array.isArray(r) ? r[0] : r) || 0, w / 2, h / 2));
        if (!r) return P.rect(a, b, w, h);
        P.moveTo(a + r, b); P.lineTo(a + w - r, b); P.arcPart(a + w - r, b + r, r, -Math.PI / 2, 0); P.lineTo(a + w, b + h - r); P.arcPart(a + w - r, b + h - r, r, 0, Math.PI / 2);
        P.lineTo(a + r, b + h); P.arcPart(a + r, b + h - r, r, Math.PI / 2, Math.PI); P.lineTo(a, b + r); P.arcPart(a + r, b + r, r, Math.PI, Math.PI * 1.5); P.closePath();
      },
      // a quarter of a round corner, carrying on from where the pen is
      arcPart(cx, cy, r, a0, a1) { const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) * r / 3)); for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; add(cx + r * Math.cos(a), cy + r * Math.sin(a), false, false); } },
    };
    return P;
  }
  // a run from SVG path data
  function fromD(d) {
    const P = pen(), segs = typeof SvgIn !== 'undefined' ? SvgIn.segments(d) : [];
    for (const g of segs) { if (g[0] === 'M') P.moveTo(g[1], g[2]); else if (g[0] === 'L') P.lineTo(g[1], g[2]); else if (g[0] === 'C') P.bezierCurveTo(...g.slice(1)); else if (g[0] === 'Z') P.closePath(); }
    return P.runs();
  }

  // ----- the effects, each from runs to runs -----
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = v => Math.hypot(v[0], v[1]), unit = v => { const l = len(v) || 1; return [v[0] / l, v[1] / l]; };
  function round(run, r) {
    const n = run.pts.length, out = { pts: [], joint: [], flat: [], closed: run.closed };
    const push = (p, joint, flat) => { out.pts.push(p); out.joint.push(joint); out.flat.push(flat); };
    for (let i = 0; i < n; i++) {
      const p = run.pts[i], hasPrev = run.closed || i > 0, hasNext = run.closed || i < n - 1;
      const iPrev = (i - 1 + n) % n, iNext = (i + 1) % n;
      if (!(run.joint[i] && hasPrev && hasNext && run.flat[iPrev] && run.flat[i])) { push(p, run.joint[i], run.flat[i]); continue; }
      const a = run.pts[iPrev], b = run.pts[iNext], ui = unit(sub(p, a)), uo = unit(sub(b, p));
      const turn = Math.acos(Math.max(-1, Math.min(1, ui[0] * uo[0] + ui[1] * uo[1])));
      if (turn < .05 || turn > Math.PI - .02) { push(p, run.joint[i], run.flat[i]); continue; }
      const half = (Math.PI - turn) / 2, want = r / Math.tan(half), t = Math.min(want, len(sub(p, a)) / 2, len(sub(b, p)) / 2), rr = t * Math.tan(half);
      const A = [p[0] - ui[0] * t, p[1] - ui[1] * t], B = [p[0] + uo[0] * t, p[1] + uo[1] * t];
      const bis = unit([uo[0] - ui[0], uo[1] - ui[1]]), dist = rr / Math.sin(half), C = [p[0] + bis[0] * dist, p[1] + bis[1] * dist];
      let a0 = Math.atan2(A[1] - C[1], A[0] - C[0]), a1 = Math.atan2(B[1] - C[1], B[0] - C[0]), sw = a1 - a0;
      while (sw > Math.PI) sw -= 2 * Math.PI; while (sw < -Math.PI) sw += 2 * Math.PI;
      const k = Math.max(2, Math.ceil(Math.abs(sw) * Math.max(rr, 1) / 3));
      push(A, false, false); for (let j = 1; j < k; j++) { const q = a0 + sw * j / k; push([C[0] + rr * Math.cos(q), C[1] + rr * Math.sin(q)], false, false); } push(B, false, true);
    }
    return out;
  }
  const area = run => { let s = 0; const p = run.pts, n = p.length; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  // every run moved out by D (the side away from the fill, as the biggest run winds; a hole shrinks as the shape grows)
  function offset(runs, D) {
    let big = null; for (const r of runs) if (r.closed && (!big || Math.abs(area(r)) > Math.abs(area(big)))) big = r;
    const s = big && area(big) < 0 ? -1 : 1;
    return runs.map(run => {
      const p = run.pts, n = p.length; if (n < 2) return run;
      const edges = []; const m = run.closed ? n : n - 1;
      for (let i = 0; i < m; i++) { const d = unit(sub(p[(i + 1) % n], p[i])); edges.push([d[1] * s, -d[0] * s]); }
      const out = [];
      for (let i = 0; i < n; i++) {
        const nin = run.closed ? edges[(i - 1 + m) % m] : edges[Math.max(0, i - 1)], nout = run.closed ? edges[i % m] : edges[Math.min(m - 1, i)];
        const cr = nin[0] * nout[1] - nin[1] * nout[0], dot = nin[0] * nout[0] + nin[1] * nout[1];
        // the outside of a turn, going the way the outline moves: a round corner
        const outer = (cr * s > 0) === (D > 0);
        if (outer && dot < .97) {
          let a0 = Math.atan2(nin[1], nin[0]), a1 = Math.atan2(nout[1], nout[0]), sw = a1 - a0;
          while (sw > Math.PI) sw -= 2 * Math.PI; while (sw < -Math.PI) sw += 2 * Math.PI;
          const k = Math.max(2, Math.ceil(Math.abs(sw) * Math.abs(D) / 3));
          for (let j = 0; j <= k; j++) { const q = a0 + sw * j / k; out.push([p[i][0] + Math.cos(q) * D, p[i][1] + Math.sin(q) * D, i]); }
        } else {
          const mid = unit([nin[0] + nout[0], nin[1] + nout[1]]), c = Math.max(.25, mid[0] * nin[0] + mid[1] * nin[1]);
          out.push([p[i][0] + mid[0] * D / c, p[i][1] + mid[1] * D / c, i]);
        }
      }
      // where moving in folds a piece back over itself (a turn tighter than the move), that piece goes
      const keep = [];
      for (let i = 0; i < out.length; i++) {
        const q = out[i], nx = out[(i + 1) % out.length]; if (!run.closed && i === out.length - 1) { keep.push(q); break; }
        const oi = q[2], oj = nx[2]; if (oi === oj) { keep.push(q); continue; }
        const od = sub(p[oj], p[oi]), nd = sub(nx, q);
        if (od[0] * nd[0] + od[1] * nd[1] < 0 && keep.length) continue; keep.push(q);
      }
      const pts = keep.map(q => [q[0], q[1]]);
      return { pts, joint: pts.map(() => false), flat: pts.map(() => true), closed: run.closed };
    });
  }
  // points along a run at even spacing, each with the way the run goes there
  function along(run, count) {
    const p = run.pts, n = p.length, m = run.closed ? n : n - 1, cum = [0];
    for (let i = 0; i < m; i++) cum.push(cum[i] + len(sub(p[(i + 1) % n], p[i])));
    const L = cum[m], out = [], total = run.closed ? count : count + 1; let j = 0;
    for (let k = 0; k < total; k++) {
      const s = L * k / count; while (j < m - 1 && cum[j + 1] < s) j++;
      const a = p[j], b = p[(j + 1) % n], f = cum[j + 1] > cum[j] ? (s - cum[j]) / (cum[j + 1] - cum[j]) : 0;
      out.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, t: unit(sub(b, a)) });
    }
    return { pts: out, L };
  }
  const runLen = run => { let s = 0; const p = run.pts, n = p.length, m = run.closed ? n : n - 1; for (let i = 0; i < m; i++) s += len(sub(p[(i + 1) % n], p[i])); return s; };
  const sideOf = runs => { let big = null; for (const r of runs) if (r.closed && (!big || Math.abs(area(r)) > Math.abs(area(big)))) big = r; return big && area(big) < 0 ? -1 : 1; };
  function zigzag(run, amp, per100, smooth, s) {
    const L = runLen(run); if (L < 1e-6) return run;
    let ridges = Math.max(1, Math.round(L * per100 / 100)); const k = smooth ? 8 : 2, count = ridges * k;
    const A = along(run, count), pts = [];
    A.pts.forEach((q, i) => {
      // the way across the outline, smoothed over the two points either side so a corner does not kink the ridge
      const nb = A.pts[(i + 1) % A.pts.length], pb = A.pts[(i - 1 + A.pts.length) % A.pts.length];
      const t = run.closed || (i > 0 && i < A.pts.length - 1) ? unit([nb.x - pb.x, nb.y - pb.y]) : q.t, nx = t[1] * s, ny = -t[0] * s;
      const h = smooth ? Math.sin(2 * Math.PI * i / k) * amp : (i % 2 ? amp : -amp) * (run.closed || (i > 0 && i < A.pts.length - 1) ? 1 : 0);
      pts.push([q.x + nx * h, q.y + ny * h]);
    });
    return { pts, joint: pts.map(() => false), flat: pts.map(() => true), closed: run.closed };
  }
  // a number from -1 to 1 for (a, b, c), the same each time
  const hash = (a, b, c) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 2147483647.5 - 1; };
  function roughen(run, amp, per100, smooth, seed, phase, ri) {
    const L = runLen(run); if (L < 1e-6) return run;
    const count = Math.max(3, Math.round(L * per100 / 100)), A = along(run, count), f = phase - Math.floor(phase), w = f * f * (3 - 2 * f), ph = Math.floor(phase);
    const at = (i, axis) => hash(i + ri * 7919, seed * 31 + axis, ph) * (1 - w) + hash(i + ri * 7919, seed * 31 + axis, ph + 1) * w;
    let pts = A.pts.map((q, i) => { const j = run.closed ? i % count : i; return [q.x + at(j, 0) * amp, q.y + at(j, 1) * amp]; });
    if (smooth) pts = catmull(pts, run.closed, 6);
    return { pts, joint: pts.map(() => false), flat: pts.map(() => true), closed: run.closed };
  }
  function catmull(P, closed, k) {
    const n = P.length, out = [], get = i => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      for (let j = 0; j < k; j++) { const t = j / k, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map(a => .5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3))); }
    }
    if (!closed) out.push(P[n - 1]);
    return out;
  }
  // ----- pucker and bloat, and twist: about the middle of all the runs -----
  const middleOf = runs => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const r of runs) for (const q of r.pts) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    return isFinite(x0) ? [(x0 + x1) / 2, (y0 + y1) / 2] : [0, 0]; };
  // each side bowed in (A below 0) or out by A of the way, most at its middle, not at its corners: the corners are the
  // run's own joints, or four even places on a run with fewer than three (an oval)
  function pucker(run, A, C) {
    const p = run.pts, n = p.length, m = run.closed ? n : n - 1; if (n < 2) return run;
    const cum = [0]; for (let i = 0; i < m; i++) cum.push(cum[i] + len(sub(p[(i + 1) % n], p[i]))); const L = cum[m]; if (L < 1e-6) return run;
    let anchors = []; for (let i = 0; i < m; i++) if (run.joint[i]) anchors.push(cum[i]);
    if (!run.closed) anchors.push(L);
    if (anchors.length < (run.closed ? 3 : 2)) anchors = Array.from({ length: run.closed ? 4 : 2 }, (_, k) => run.closed ? L * k / 4 : L * k);
    anchors = [...new Set(anchors.map(v => +v.toFixed(6)))].sort((a, b) => a - b);
    const count = Math.max(24, Math.min(4000, Math.round(L / 2))), Aq = along(run, count), pts = [];
    Aq.pts.forEach((q, k) => { const sPos = Aq.L * k / count; let a0 = anchors[anchors.length - 1] - (run.closed ? L : 0), a1 = anchors[0];
      for (let j = 0; j < anchors.length; j++) { if (anchors[j] <= sPos + 1e-9) { a0 = anchors[j]; a1 = j + 1 < anchors.length ? anchors[j + 1] : anchors[0] + (run.closed ? L : 0); } }
      const u = a1 > a0 ? (sPos - a0) / (a1 - a0) : 0, w = Math.sin(Math.PI * Math.max(0, Math.min(1, u)));
      pts.push([q.x + (q.x - C[0]) * A * w, q.y + (q.y - C[1]) * A * w]); });
    return { pts, joint: pts.map(() => false), flat: pts.map(() => true), closed: run.closed };
  }
  // the outline turned round C by up to TW degrees: most at the middle, none at the furthest point
  function twist(runs, TW, C) {
    let R = 0; for (const r of runs) for (const q of r.pts) R = Math.max(R, Math.hypot(q[0] - C[0], q[1] - C[1])); if (R < 1e-6) return runs;
    return runs.map(run => { const L = runLen(run), count = Math.max(24, Math.min(4000, Math.round(L / 2))), Aq = along(run, count), pts = Aq.pts.map(q => {
      const dx = q.x - C[0], dy = q.y - C[1], a = TW * Math.PI / 180 * (1 - Math.hypot(dx, dy) / R), c = Math.cos(a), s = Math.sin(a); return [C[0] + dx * c - dy * s, C[1] + dx * s + dy * c]; });
      return { pts, joint: pts.map(() => false), flat: pts.map(() => true), closed: run.closed }; });
  }
  // the runs (in pixels) with every effect on
  function apply(runs, o, seed, t) {
    if (+o.bendRound > 0) runs = runs.map(r => round(r, +o.bendRound));
    if (+o.bendOffset) runs = offset(runs, +o.bendOffset);
    if (+o.bendPucker) { const C = middleOf(runs), A = Math.max(-1, Math.min(1, +o.bendPucker / 100)); runs = runs.map(r => pucker(r, A, C)); }
    if (+o.bendTwist) runs = twist(runs, Math.max(-1080, Math.min(1080, +o.bendTwist)), middleOf(runs));
    const s = sideOf(runs);
    if (+o.bendZig > 0) runs = runs.map(r => zigzag(r, +o.bendZig, Math.max(.05, +o.bendZigN || 8), !!o.bendSmooth, s));
    if (+o.bendRough > 0) { const phase = (+o.bendRoughMove || 0) * (t || 0); runs = runs.map((r, i) => roughen(r, +o.bendRough, Math.max(.05, +o.bendRoughN || 6), !!o.bendSmooth, seed, phase, i)); }
    return runs;
  }
  const trace = (c, runs) => { for (const r of runs) { if (!r.pts.length) continue; c.moveTo(r.pts[0][0], r.pts[0][1]); for (let i = 1; i < r.pts.length; i++) c.lineTo(r.pts[i][0], r.pts[i][1]); if (r.closed) c.closePath(); } };
  // a shape's outline, changed, drawn as a path on C (shapePath hands it the plain shape's drawing)
  function draw(c, L, o, plain) {
    const P = pen(); plain(P); const runs = apply(P.runs(), o, L.id || 1, o._bt);
    c.beginPath(); trace(c, runs); return true;
  }
  // a drawn line's path data, changed (K: how many of its own units make a pixel)
  const CACHE = new Map();
  // KX, KY: pixels to one of the drawing's own units across and down (the effects work in pixels, then go back)
  function pathd(d, o, seed, kx = 1, ky = kx) {
    kx = Math.abs(kx) || 1; ky = Math.abs(ky) || 1;
    const key = [d.length, d.slice(0, 40), d.slice(-40), ...KEYS.map(k => o[k]), seed, kx.toFixed(4), ky.toFixed(4), +o.bendRoughMove ? (o._bt || 0).toFixed(3) : 0].join('|');
    let r = CACHE.get(key); if (r != null) return r;
    const f = v => Math.round(v * 100) / 100, px = fromD(d).map(x => ({ ...x, pts: x.pts.map(q => [q[0] * kx, q[1] * ky]) }));
    r = apply(px, o, seed, o._bt).filter(x => x.pts.length).map(x => 'M' + x.pts.map(q => `${f(q[0] / kx)} ${f(q[1] / ky)}`).join(' L') + (x.closed ? ' Z' : '')).join(' ');
    if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value); CACHE.set(key, r); return r;
  }
  // a shape's changed outline as path data, in its own pixels about its middle (for formats that take outlines)
  function shapeD(L, o) {
    const P = pen(); plainShape(P, L, o); const f = v => Math.round(v * 100) / 100;
    return apply(P.runs(), o, L.id || 1, o._bt).filter(x => x.pts.length).map(x => 'M' + x.pts.map(q => `${f(q[0])} ${f(q[1])}`).join(' L') + (x.closed ? ' Z' : '')).join(' ');
  }
  // whether its outline changes over time (keyed, or bumps that move)
  const moving = L => KEYS.some(k => L.keys?.[k]?.length) || (+L.p.bendRough > 0 && +L.p.bendRoughMove > 0);
  return { KEYS, DEFAULTS, LABEL, on, hidden, draw, pathd, shapeD, moving, pen, apply, fromD };
})();
