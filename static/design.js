// Design tools: the pen (shapes and lines point by point, with curves), editing the points of any drawn line, and
// SVG export. What the pen makes is a path layer, like every hand-drawn line: its line kept as SVG path data
// (pathd) inside a box (vb) stretched to the layer's size, so it moves, draws on, animates and exports like the rest.
const Design = (() => {
  const ACC = '#4c8dff', r2 = v => Math.round(v * 100) / 100;
  const escA = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const escT = s => String(s).replace(/\u00AD/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // ---------- path data and points ----------
  // A line is a list of subpaths { closed, nodes }; a node is [ax, ay, ix, iy, ox, oy]: the point, the handle coming
  // into it and the handle going out. A handle on its point means no curve on that side (a corner).
  function parse(d) {
    const toks = String(d || '').match(/[a-df-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    const subs = []; let sub = null, i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lastC = null, lastQ = null;
    const isNum = () => i < toks.length && !/^[a-z]$/i.test(toks[i]);
    const num = () => +toks[i++];
    const start = (px, py) => { sub = { closed: false, nodes: [[px, py, px, py, px, py]] }; subs.push(sub); sx = px; sy = py; };
    const cubic = (ax, ay, bx, by, px, py) => { if (!sub) start(x, y); const n = sub.nodes[sub.nodes.length - 1]; n[4] = ax; n[5] = ay; sub.nodes.push([px, py, bx, by, px, py]); x = px; y = py; };
    const line = (px, py) => cubic(x, y, px, py, px, py);
    const quad = (q, p) => cubic(x + 2 / 3 * (q[0] - x), y + 2 / 3 * (q[1] - y), p[0] + 2 / 3 * (q[0] - p[0]), p[1] + 2 / 3 * (q[1] - p[1]), p[0], p[1]);
    const close = () => { if (!sub) return; const n = sub.nodes, f = n[0], l = n[n.length - 1];
      if (n.length > 1 && Math.hypot(l[0] - f[0], l[1] - f[1]) < 1e-6) { f[2] = l[2]; f[3] = l[3]; n.pop(); }
      sub.closed = true; x = sx; y = sy; sub = null; };
    function arc(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
      if (!rx || !ry || (x1 === x2 && y1 === y2)) return line(x2, y2);
      rx = Math.abs(rx); ry = Math.abs(ry); const p = phi * Math.PI / 180, cp = Math.cos(p), sp = Math.sin(p);
      const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
      const lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
      const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
      let co = Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / (den || 1))); if (!!+fa === !!+fs) co = -co;
      const cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx, cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
      const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry); let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
      if (!+fs && dt > 0) dt -= Math.PI * 2; else if (+fs && dt < 0) dt += Math.PI * 2;
      const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2))), h = dt / n, k = 4 / 3 * Math.tan(h / 4);
      const pt = t => [cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp];
      const dv = t => [-rx * Math.sin(t) * cp - ry * Math.cos(t) * sp, -rx * Math.sin(t) * sp + ry * Math.cos(t) * cp];
      for (let j = 0; j < n; j++) { const a = t1 + j * h, b = a + h, P = pt(a), Q = pt(b), A = dv(a), B = dv(b), end = j === n - 1;
        cubic(P[0] + k * A[0], P[1] + k * A[1], Q[0] - k * B[0], Q[1] - k * B[1], end ? x2 : Q[0], end ? y2 : Q[1]); }
    }
    while (i < toks.length) {
      if (/^[a-z]$/i.test(toks[i])) cmd = toks[i++]; else if (!cmd) { i++; continue; }
      const C = cmd.toUpperCase(), rel = cmd !== C, ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === 'Z') { close(); lastC = lastQ = null; cmd = ''; continue; }
      if (!isNum()) { cmd = ''; continue; }
      if (C === 'M') { const px = num() + ox, py = num() + oy; start(px, py); x = px; y = py; cmd = rel ? 'l' : 'L'; lastC = lastQ = null; }
      else if (C === 'L') { line(num() + ox, num() + oy); lastC = lastQ = null; }
      else if (C === 'H') { line(num() + ox, y); lastC = lastQ = null; }
      else if (C === 'V') { line(x, num() + oy); lastC = lastQ = null; }
      else if (C === 'C') { const a = [num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy]; cubic(...a); lastC = [a[2], a[3]]; lastQ = null; }
      else if (C === 'S') { const c1 = lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y], a = [num() + ox, num() + oy, num() + ox, num() + oy];
        cubic(c1[0], c1[1], ...a); lastC = [a[0], a[1]]; lastQ = null; }
      else if (C === 'Q') { const q = [num() + ox, num() + oy], p = [num() + ox, num() + oy]; quad(q, p); lastQ = q; lastC = null; }
      else if (C === 'T') { const q = lastQ ? [2 * x - lastQ[0], 2 * y - lastQ[1]] : [x, y], p = [num() + ox, num() + oy]; quad(q, p); lastQ = q; lastC = null; }
      else if (C === 'A') { const a = [num(), num(), num(), num(), num()], px = num() + ox, py = num() + oy; arc(x, y, ...a, px, py); lastC = lastQ = null; }
      else { cmd = ''; i++; }
    }
    return subs.filter(s => s.nodes.length > 1 || s.closed);
  }
  const flat = (a, b) => a[4] === a[0] && a[5] === a[1] && b[2] === b[0] && b[3] === b[1];
  function dOf(subs) {
    return subs.map(s => { const n = s.nodes; if (!n.length) return '';
      const seg = (a, b) => flat(a, b) ? ` L${r2(b[0])} ${r2(b[1])}` : ` C${r2(a[4])} ${r2(a[5])} ${r2(b[2])} ${r2(b[3])} ${r2(b[0])} ${r2(b[1])}`;
      let d = `M${r2(n[0][0])} ${r2(n[0][1])}`; for (let i = 1; i < n.length; i++) d += seg(n[i - 1], n[i]);
      return s.closed && n.length > 1 ? d + seg(n[n.length - 1], n[0]) + ' Z' : d; }).filter(Boolean).join(' ');
  }
  // a point along the curve from node a to node b, t from 0 to 1
  const bez = (a, b, t) => { const u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, D = t * t * t;
    return [A * a[0] + B * a[4] + C * b[2] + D * b[0], A * a[1] + B * a[5] + C * b[3] + D * b[1]]; };
  const segs = s => { const n = s.nodes, out = []; for (let i = 1; i < n.length; i++) out.push([i - 1, i]); if (s.closed && n.length > 1) out.push([n.length - 1, 0]); return out; };
  function boxOf(subs) {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity; const add = ([x, y]) => { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); };
    for (const s of subs) { s.nodes.forEach(n => add(n)); for (const [i, j] of segs(s)) for (let k = 1; k < 24; k++) add(bez(s.nodes[i], s.nodes[j], k / 24)); }
    return isFinite(l) ? { x: l, y: t, w: r - l, h: b - t } : null;
  }

  // ---------- where a line's points are on the canvas ----------
  // the matrix from a path layer's own box (vb) to the canvas, through its group if it is in one
  function matOf(L, t = time) {
    const o = state(L, t), [vx, vy, vw, vh] = viewBox(o.vb); let m = new DOMMatrix(); const G = groupOf(L);
    if (G) { const g = groupScale(G, t); m = m.translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax, -G.p.ay); }
    return m.translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx, o.scale * o.sy).translate(-o.w / 2, -o.h / 2).scale(o.w / vw, o.h / vh).translate(-vx, -vy);
  }
  const tp = (M, x, y) => { const q = M.transformPoint({ x, y }); return [q.x, q.y]; };
  // after its points have moved, a path layer's box is fitted round them again without the line moving
  // a line whose path is keyed changes shape over time: its points are the shape at the playhead, and an edit is a key
  const dNow = L => L.keys?.pathd?.length ? state(L, time).pathd : L.p.pathd;
  const putD = (L, d) => { if (L.keys?.pathd?.length) setProp(L, 'pathd', d); else L.p.pathd = d; };
  function rebox(L) {
    // a line that changes shape keeps its box, so every key's points stay in the same units
    if (L.keys?.pathd?.length) return;
    const subs = parse(L.p.pathd), b = boxOf(subs); if (!b) return;
    const o = state(L, time), [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh, nw = Math.max(1, b.w), nh = Math.max(1, b.h);
    const lx = (b.x + nw / 2 - vx) * kx - o.w / 2, ly = (b.y + nh / 2 - vy) * ky - o.h / 2, a = o.rotation * Math.PI / 180, sx = o.scale * o.sx, sy = o.scale * o.sy;
    const dx = lx * sx * Math.cos(a) - ly * sy * Math.sin(a), dy = lx * sx * Math.sin(a) + ly * sy * Math.cos(a);
    L.p.x += dx; L.p.y += dy; (L.keys.x || []).forEach(k => k.v += dx); (L.keys.y || []).forEach(k => k.v += dy);
    const fw = nw / vw, fh = nh / vh; L.p.w *= fw; L.p.h *= fh; (L.keys.w || []).forEach(k => k.v *= fw); (L.keys.h || []).forEach(k => k.v *= fh);
    L.p.vb = `${r2(b.x)} ${r2(b.y)} ${r2(nw)} ${r2(nh)}`; for (const k of ['x', 'y', 'w', 'h']) L.p[k] = r2(L.p[k]);
  }
  // A keyed from its own shape at AT to B's (seen from A's box) DUR later, its fill and stroke too; B is hidden
  function morphInto(A, B, { at = time, dur = 1, ease = 'easeInOut', hide = true } = {}) {
    if (A === B) throw new Error('pick two different lines');
    const M = matOf(A, at).inverse().multiply(matOf(B, at)), q = (x, y) => tp(M, x, y);
    const subs = parse(state(B, at).pathd).map(s => ({ closed: s.closed, nodes: s.nodes.map(n => [...q(n[0], n[1]), ...q(n[2], n[3]), ...q(n[4], n[5])]) }));
    if (!subs.length) throw new Error(`${B.name} has no points`);
    const t1 = Math.min(S.dur, at + dur), oa = state(A, at), ob = state(B, at);
    setKey(A, 'pathd', at, oa.pathd, ease); setKey(A, 'pathd', t1, dOf(subs), ease);
    for (const k of ['fill', 'stroke']) if (oa[k] !== ob[k]) { setKey(A, k, at, oa[k], ease); setKey(A, k, t1, ob[k], ease); }
    if (Math.abs(oa.strokeWidth - ob.strokeWidth) > .01) { setKey(A, 'strokeWidth', at, oa.strokeWidth, ease); setKey(A, 'strokeWidth', t1, ob.strokeWidth, ease); }
    if (!oa.pfill && ob.pfill) A.p.pfill = true;
    if (hide) B.hidden = true;
    return { from: at, to: t1 };
  }
  // a new path layer from points on the canvas
  function makePath(subs, o = {}) {
    const b = boxOf(subs), closed = subs.every(s => s.closed), w = Math.max(1, b.w), h = Math.max(1, b.h);
    const fill = o.fill ?? PALETTE[S.layers.length % PALETTE.length], k = Math.min(S.w, S.h) / 1080;
    const L = makeLayer('path', { x: b.x + w / 2, y: b.y + h / 2, w, h, vb: `${r2(b.x)} ${r2(b.y)} ${r2(w)} ${r2(h)}`, pathd: dOf(subs),
      pfill: o.pfill ?? closed, fill, stroke: o.stroke ?? '#141413', strokeWidth: o.width ?? (closed ? 0 : Math.max(1, Math.round(4 * k))), ink: 0, reveal: 1 },
      o.name || (closed ? 'Pen shape' : 'Pen line'));
    if (!o.name) L.name += ' ' + L.id;
    return L;
  }
  // smooth handles through points, as a hand would draw them (for agents that give only points)
  function smoothNodes(pts, closed) {
    const n = pts.length, P = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
    return pts.map((p, i) => { const a = P(i - 1), b = P(i + 1); return [p[0], p[1], p[0] - (b[0] - a[0]) / 6, p[1] - (b[1] - a[1]) / 6, p[0] + (b[0] - a[0]) / 6, p[1] + (b[1] - a[1]) / 6]; });
  }

  // ---------- the overlay: the pen's line so far, and the points being edited ----------
  const stage = document.getElementById('stage');
  const over = document.createElement('canvas'); over.id = 'designover'; over.hidden = true; stage.append(over);
  function place() {
    const r = cv.getBoundingClientRect(), s = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - s.left + 'px', top: r.top - s.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
  }
  // canvas pixels for so many screen pixels
  const tol = px => px * S.w / (cv.getBoundingClientRect().width || S.w);
  let pen = null, edit = null;
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { const r = rendered.apply(this, a); if (pen || edit) paint(); return r; };
  new ResizeObserver(() => { if (pen || edit) { place(); paint(); } }).observe(cv);
  addEventListener('resize', () => { if (pen || edit) { place(); paint(); } });

  function paint() {
    const g = over.getContext('2d'), k = over.width / S.w, d = devicePixelRatio || 1;
    g.clearRect(0, 0, over.width, over.height); if (!pen && !edit) return;
    g.save(); g.lineCap = g.lineJoin = 'round';
    const dot = (x, y, on, round) => { g.beginPath(); if (round) g.arc(x * k, y * k, 3.5 * d, 0, Math.PI * 2); else g.rect(x * k - 4 * d, y * k - 4 * d, 8 * d, 8 * d);
      g.fillStyle = on ? ACC : '#fff'; g.fill(); g.lineWidth = 1.5 * d; g.strokeStyle = ACC; g.stroke(); };
    const curveTo = (a, b, M) => { const [x1, y1] = M(a[4], a[5]), [x2, y2] = M(b[2], b[3]), [x3, y3] = M(b[0], b[1]); g.bezierCurveTo(x1 * k, y1 * k, x2 * k, y2 * k, x3 * k, y3 * k); };
    const handles = (n, M) => { for (const h of [2, 4]) { if (n[h] === n[0] && n[h + 1] === n[1]) continue; const [ax, ay] = M(n[0], n[1]), [hx, hy] = M(n[h], n[h + 1]);
      g.beginPath(); g.moveTo(ax * k, ay * k); g.lineTo(hx * k, hy * k); g.lineWidth = d; g.strokeStyle = ACC; g.stroke(); dot(hx, hy, false, true); } };
    if (pen) {
      const n = pen.nodes, I = (x, y) => [x, y];
      if (n.length) {
        g.beginPath(); g.moveTo(n[0][0] * k, n[0][1] * k); for (let i = 1; i < n.length; i++) curveTo(n[i - 1], n[i], I);
        if (pen.closed) curveTo(n[n.length - 1], n[0], I);
        // the next stretch follows the pointer until the next click
        else if (pen.hover && !pen.drag) { const l = n[n.length - 1]; g.bezierCurveTo(l[4] * k, l[5] * k, pen.hover[0] * k, pen.hover[1] * k, pen.hover[0] * k, pen.hover[1] * k); }
        g.lineWidth = 1.5 * d; g.strokeStyle = ACC; g.stroke();
        n.forEach((p, i) => dot(p[0], p[1], i === n.length - 1)); handles(n[n.length - 1], I);
        if (n.length > 2 && pen.hover && Math.hypot(pen.hover[0] - n[0][0], pen.hover[1] - n[0][1]) < tol(9)) { g.beginPath(); g.arc(n[0][0] * k, n[0][1] * k, 7 * d, 0, Math.PI * 2); g.strokeStyle = ACC; g.lineWidth = 1.5 * d; g.stroke(); }
      }
    }
    if (edit) {
      const L = layer(); if (L) { const T = matOf(L), M = (x, y) => tp(T, x, y);
        edit.subs.forEach((s, si) => { if (!s.nodes.length) return; g.beginPath(); const [x0, y0] = M(s.nodes[0][0], s.nodes[0][1]); g.moveTo(x0 * k, y0 * k);
          for (const [i, j] of segs(s)) curveTo(s.nodes[i], s.nodes[j], M); g.lineWidth = 1.5 * d; g.strokeStyle = ACC; g.stroke(); });
        for (const [si, ni] of shown()) handles(edit.subs[si].nodes[ni], M);
        edit.subs.forEach((s, si) => s.nodes.forEach((n, ni) => { const [x, y] = M(n[0], n[1]); dot(x, y, edit.at?.[0] === si && edit.at?.[1] === ni); }));
      }
    }
    g.restore();
  }

  // ---------- the pen ----------
  function togglePen(v) {
    const on = v ?? !pen;
    if (on && pen) return;
    if (!on) { if (pen) { pen = null; over.hidden = true; paint(); document.getElementById('penTool')?.classList.remove('on'); status('Put the pen away'); } return; }
    if (typeof Draw !== 'undefined' && Draw.on) Draw.toggle(false);
    if (edit) leaveEdit();
    pen = { nodes: [], closed: false, drag: null, hover: null }; over.hidden = false; place(); paint();
    document.getElementById('penTool')?.classList.add('on');
    status('Pen: click for corners, drag for curves, click the first point to close. Enter or Esc to finish, ⌫ to take a point back');
  }
  function finishPen() {
    const n = pen.nodes, closed = pen.closed && n.length > 2; togglePen(false);
    if (n.length < 2) return status('A line needs two points');
    const L = makePath([{ closed, nodes: n }]); setSelection([L.id]); freshLayer = L.id; refresh();
    status(`${L.name}: ${n.length} points. Double-click it (or Enter) to move its points`);
  }
  function snap45(x, y, from) { const dx = x - from[0], dy = y - from[1], a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4, r = Math.hypot(dx, dy);
    return [from[0] + Math.cos(a) * r, from[1] + Math.sin(a) * r]; }
  function penDown(e) {
    let [x, y] = toCanvas(e); const n = pen.nodes, t = tol(9);
    if (n.length > 2 && Math.hypot(x - n[0][0], y - n[0][1]) < t) { pen.closed = true; pen.drag = { i: 0, x: n[0][0], y: n[0][1], closing: true }; return paint(); }
    if (n.length && Math.hypot(x - n[n.length - 1][0], y - n[n.length - 1][1]) < tol(4)) return finishPen();
    if (e.shiftKey && n.length) [x, y] = snap45(x, y, n[n.length - 1]);
    n.push([x, y, x, y, x, y]); pen.drag = { i: n.length - 1, x, y }; paint();
  }
  function penMove(e) {
    const [x, y] = toCanvas(e); pen.hover = [x, y];
    const g = pen.drag; if (g) { const nd = pen.nodes[g.i]; if (Math.hypot(x - g.x, y - g.y) > tol(3)) { nd[4] = x; nd[5] = y; nd[2] = 2 * nd[0] - x; nd[3] = 2 * nd[1] - y; } }
    paint();
  }
  function penUp() { const g = pen.drag; pen.drag = null; if (g?.closing) finishPen(); else paint(); }

  // ---------- editing points ----------
  const layer = () => edit && S.layers.find(L => L.id === edit.id && L.type === 'path') || null;
  // the points whose handles show: the chosen one and those either side of it
  function shown() {
    if (!edit.at) return []; const [si, ni] = edit.at, s = edit.subs[si]; if (!s?.nodes[ni]) return [];
    const n = s.nodes.length, out = [[si, ni]];
    if (ni > 0 || s.closed) out.push([si, (ni - 1 + n) % n]); if (ni < n - 1 || s.closed) out.push([si, (ni + 1) % n]);
    return out.filter((v, i, a) => a.findIndex(w => w[1] === v[1]) === i);
  }
  function editPoints(L) {
    if (!L || L.type !== 'path') return status('Select a drawn line or a pen shape to edit its points');
    if (L.locked) return status(`${L.name} is locked`);
    if (pen) togglePen(false); if (typeof Draw !== 'undefined' && Draw.on) Draw.toggle(false);
    const subs = parse(dNow(L)); if (!subs.length) return status(`${L.name} has no points to edit`);
    edit = { id: L.id, subs, d: dNow(L), at: null, drag: null, changed: false };
    setSelection([L.id]); over.hidden = false; place(); refresh(true, false);
    status(`Editing ${L.name}: drag points and handles, click the line to add a point, ⌥-click a point for a curve or a corner, ⌫ deletes, C cuts at a point, J joins an end, Esc when done`);
  }
  function leaveEdit() {
    const L = layer(), changed = edit?.changed; edit = null; over.hidden = true; paint();
    if (L && changed) { rebox(L); refresh(); } else render();
    if (L) status(`Done editing ${L.name}`);
  }
  function write() { const L = layer(); if (!L) return; putD(L, dOf(edit.subs)); edit.d = dNow(L); edit.changed = true; }
  function toggleCorner(si, ni) {
    const s = edit.subs[si], n = s.nodes, p = n[ni], N = n.length;
    const corner = p[2] === p[0] && p[3] === p[1] && p[4] === p[0] && p[5] === p[1];
    if (!corner) { p[2] = p[4] = p[0]; p[3] = p[5] = p[1]; return 'corner'; }
    const a = n[ni > 0 ? ni - 1 : s.closed ? N - 1 : ni], b = n[ni < N - 1 ? ni + 1 : s.closed ? 0 : ni];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    const li = Math.hypot(p[0] - a[0], p[1] - a[1]) / 3, lo = Math.hypot(b[0] - p[0], b[1] - p[1]) / 3;
    p[2] = p[0] - dx * li; p[3] = p[1] - dy * li; p[4] = p[0] + dx * lo; p[5] = p[1] + dy * lo; return 'curve';
  }
  function insertAt(si, i, j, t) {
    const n = edit.subs[si].nodes, a = n[i], b = n[j], L2 = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const P0 = [a[0], a[1]], P1 = [a[4], a[5]], P2 = [b[2], b[3]], P3 = [b[0], b[1]];
    const P01 = L2(P0, P1), P12 = L2(P1, P2), P23 = L2(P2, P3), P012 = L2(P01, P12), P123 = L2(P12, P23), P = L2(P012, P123);
    a[4] = P01[0]; a[5] = P01[1]; b[2] = P23[0]; b[3] = P23[1];
    n.splice(i + 1, 0, [P[0], P[1], P012[0], P012[1], P123[0], P123[1]]); return i + 1;
  }
  function removePoint() {
    if (!edit.at) return status('Click a point first');
    const [si, ni] = edit.at, s = edit.subs[si];
    if (s.nodes.length <= 2) { if (edit.subs.length < 2) return status('A line keeps two points at least'); edit.subs.splice(si, 1); }
    else s.nodes.splice(ni, 1);
    edit.at = null; write(); refresh(); paint();
  }
  // ----- cutting a line at a point, joining two ends, and parting the pieces (as with scissors and Join) -----
  // a point copied with one of its handles folded back onto it ('in' keeps the handle coming in, 'out' the one going out)
  const half = (p, keep) => keep === 'in' ? [p[0], p[1], p[2], p[3], p[0], p[1]] : [p[0], p[1], p[0], p[1], p[4], p[5]];
  const reversed = s => ({ ...s, nodes: s.nodes.slice().reverse().map(p => [p[0], p[1], p[4], p[5], p[2], p[3]]) });
  // cut piece si at its point ni: a closed outline opens there, an open line becomes two
  function cutSubs(subs, si, ni) {
    const s = subs[si], n = s.nodes;
    if (s.closed) { const p = n[ni]; s.nodes = [half(p, 'out'), ...n.slice(ni + 1), ...n.slice(0, ni), half(p, 'in')]; s.closed = false; return 'opened'; }
    if (ni === 0 || ni === n.length - 1) return null;
    const A = { ...s, nodes: [...n.slice(0, ni), half(n[ni], 'in')] }, B = { ...s, nodes: [half(n[ni], 'out'), ...n.slice(ni + 1)] };
    subs.splice(si, 1, A, B); return 'split';
  }
  // join end e ('start' or 'end') of open piece si to end e2 of open piece sj; sj === si closes it. Ends that sit
  // together become one point
  function joinSubs(subs, si, e, sj, e2, tol) {
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;
    if (si === sj) { const s = subs[si], n = s.nodes; if (s.closed || n.length < 2) return null;
      if (n.length > 2 && near(n[0], n[n.length - 1])) { const last = n.pop(); n[0] = [n[0][0], n[0][1], last[2], last[3], n[0][4], n[0][5]]; }
      s.closed = true; return 'closed'; }
    let A = subs[si], B = subs[sj]; if (A.closed || B.closed) return null;
    if (e === 'start') A = reversed(A); if (e2 === 'end') B = reversed(B);
    const a = A.nodes[A.nodes.length - 1], b = B.nodes[0], nodes = [...A.nodes];
    if (near(a, b)) nodes[nodes.length - 1] = [a[0], a[1], a[2], a[3], b[4], b[5]], nodes.push(...B.nodes.slice(1)); else nodes.push(...B.nodes);
    const out = { ...A, nodes }; subs.splice(Math.max(si, sj), 1); subs.splice(Math.min(si, sj), 1, out); return 'joined';
  }
  const endOf = (s, ni) => s.closed ? null : ni === 0 ? 'start' : ni === s.nodes.length - 1 ? 'end' : null;
  function cutHere() {
    if (!edit.at) return status('Click a point first, then C cuts the line there');
    const r = cutSubs(edit.subs, ...edit.at); if (!r) return status('That point is an end already; cut at a point between');
    edit.at = null; write(); refresh(); paint(); status(r === 'opened' ? 'Opened the outline at that point' : 'Cut the line in two at that point');
  }
  function joinHere() {
    if (!edit.at) return status('Click an end of a line first, then J joins it');
    const [si, ni] = edit.at, s = edit.subs[si], e = endOf(s, ni); if (!e) return status('Pick an end of an open line to join');
    // the nearest end of another open line, or this line's own other end
    const p = s.nodes[ni]; let best = null;
    edit.subs.forEach((q, j) => { if (j === si || q.closed) return; for (const [k, e2] of [[0, 'start'], [q.nodes.length - 1, 'end']]) { const d = Math.hypot(q.nodes[k][0] - p[0], q.nodes[k][1] - p[1]); if (!best || d < best.d) best = { j, e2, d }; } });
    const L = layer(), [vx, vy, vw] = viewBox(state(L, time).vb), tol = vw / Math.max(1, state(L, time).w) * 2;
    const r = best ? joinSubs(edit.subs, si, e, best.j, best.e2, tol) : joinSubs(edit.subs, si, e, si, null, tol);
    if (!r) return status('Nothing to join that end to'); edit.at = null; write(); refresh(); paint();
    status(r === 'closed' ? 'Closed the line into an outline' : 'Joined the two lines into one');
  }
  // each piece of a drawn shape as its own layer, in the same look and place
  function separate(L) {
    if (!L || L.type !== 'path') throw new Error('Pick a drawn shape or line'); const subs = parse(dNow(L)); if (subs.length < 2) throw new Error(`${L.name} is one piece already`);
    commit(); const h0 = hi, at = S.layers.indexOf(L), made = subs.map((sb, i) => { const N = JSON.parse(JSON.stringify(L)); N.id = uid++; N.name = `${L.name} ${i + 1}`; N.p.pathd = dOf([sb]); delete N.keys.pathd; return N; });
    S.layers.splice(at, 1, ...made); for (const N of made) rebox(N); setSelection(made.map(N => N.id)); refresh(true); commit();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    status(`${L.name}: ${made.length} layers, one for each piece`); return made;
  }
  // for agents: the pieces of a drawn shape, and cut, join, close and part them by number
  function pieces(L, a) {
    if (!L || L.type !== 'path') throw new Error('Pick a drawn shape or line (a path layer)');
    const subs = parse(dNow(L)), list = () => parse(dNow(L)).map((sb, i) => ({ piece: i, points: sb.nodes.length, closed: !!sb.closed, start: sb.nodes[0].slice(0, 2).map(r2), end: sb.nodes[sb.nodes.length - 1].slice(0, 2).map(r2) }));
    const at = (k, what) => { if (!(k >= 0 && k < subs.length)) throw new Error(`${what}: pieces are 0 to ${subs.length - 1}`); return k; };
    let r = null;
    if (a.cut) { const [k, ni] = a.cut; at(k, 'cut'); if (!(ni >= 0 && ni < subs[k].nodes.length)) throw new Error(`cut: piece ${k} has points 0 to ${subs[k].nodes.length - 1}`); r = cutSubs(subs, k, ni); if (!r) throw new Error('cut: that point is an end already; cut at a point between'); }
    else if (a.close != null) { r = joinSubs(subs, at(+a.close, 'close'), 'end', +a.close, null, .5); if (!r) throw new Error('close: that piece is closed already'); }
    else if (a.join) { const [[k1, e1], [k2, e2]] = a.join; at(k1, 'join'); at(k2, 'join'); if (![e1, e2].every(e => e === 'start' || e === 'end')) throw new Error('join: each end is "start" or "end"');
      r = joinSubs(subs, k1, e1, k2, e2, .5); if (!r) throw new Error('join: closed pieces have no ends'); }
    else if (a.separate) { const made = separate(L); return { separated: made.map(N => ({ layer: N.id, name: N.name })) }; }
    else return { pieces: list() };
    commit(); putD(L, dOf(subs)); rebox(L); refresh(true); commit(); return { did: r, pieces: list() };
  }
  // a press while editing: a handle, a point or the line; anywhere else is done editing
  function editDown(e) {
    const L = layer(); if (!L) { leaveEdit(); return false; }
    const T = matOf(L), inv = T.inverse(), [x, y] = toCanvas(e), t = tol(8), near = (px, py) => Math.hypot(px - x, py - y) < t;
    const vb = () => tp(inv, x, y);
    for (const [si, ni] of shown()) { const p = edit.subs[si].nodes[ni];
      for (const h of [2, 4]) { if (p[h] === p[0] && p[h + 1] === p[1]) continue; const [hx, hy] = tp(T, p[h], p[h + 1]);
        if (near(hx, hy)) { const o = 6 - h, vi = [p[h] - p[0], p[h + 1] - p[1]], vo = [p[o] - p[0], p[o + 1] - p[1]], li = Math.hypot(...vi), lo = Math.hypot(...vo);
          edit.drag = { si, ni, h, smooth: li > 1e-6 && lo > 1e-6 && (vi[0] * vo[0] + vi[1] * vo[1]) / (li * lo) < -.98 }; return true; } } }
    for (let si = edit.subs.length - 1; si >= 0; si--) { const ns = edit.subs[si].nodes;
      for (let ni = ns.length - 1; ni >= 0; ni--) { const [ax, ay] = tp(T, ns[ni][0], ns[ni][1]); if (!near(ax, ay)) continue;
        edit.at = [si, ni];
        if (e.altKey) { const was = toggleCorner(si, ni); write(); refresh(); status(was === 'corner' ? 'A corner' : 'A curve: drag its handles'); return true; }
        const [vx, vy] = vb(); edit.drag = { si, ni, h: 0, from: [vx, vy], start: ns[ni].slice() }; paint(); return true; } }
    for (const [si, s] of edit.subs.entries()) for (const [i, j] of segs(s)) {
      let best = null; for (let k = 1; k < 40; k++) { const [px, py] = tp(T, ...bez(s.nodes[i], s.nodes[j], k / 40)), dd = Math.hypot(px - x, py - y); if (!best || dd < best.d) best = { d: dd, t: k / 40 }; }
      if (best && best.d < t) { const ni = insertAt(si, i, j, best.t); edit.at = [si, ni]; write(); refresh();
        const [vx, vy] = vb(); edit.drag = { si, ni, h: 0, from: [vx, vy], start: s.nodes[ni].slice() }; status('Added a point'); return true; }
    }
    return false;
  }
  function editMove(e) {
    const g = edit.drag, L = layer(); if (!g || !L) return;
    const inv = matOf(L).inverse(), [x, y] = tp(inv, ...toCanvas(e)), p = edit.subs[g.si].nodes[g.ni];
    if (g.h) { p[g.h] = x; p[g.h + 1] = y;
      if (g.smooth && !e.altKey) { const o = 6 - g.h, lo = Math.hypot(p[o] - p[0], p[o + 1] - p[1]), dx = x - p[0], dy = y - p[1], l = Math.hypot(dx, dy) || 1;
        p[o] = p[0] - dx / l * lo; p[o + 1] = p[1] - dy / l * lo; } }
    else { const dx = x - g.from[0], dy = y - g.from[1]; for (let k = 0; k < 6; k += 2) { p[k] = g.start[k] + dx; p[k + 1] = g.start[k + 1] + dy; } }
    g.moved = true; write(); render();
  }
  function editUp() { const g = edit.drag; edit.drag = null; if (g?.moved) refresh(); else paint(); }
  function nudgePoint(dx, dy) {
    const L = layer(); if (!L || !edit.at) return false; const inv = matOf(L).inverse(), p = edit.subs[edit.at[0]].nodes[edit.at[1]];
    const [ax, ay] = tp(inv, 0, 0), [bx, by] = tp(inv, dx, dy), vx = bx - ax, vy = by - ay;
    for (let k = 0; k < 6; k += 2) { p[k] += vx; p[k + 1] += vy; } write(); refresh(); return true;
  }

  // ---------- pointer and keys: before the canvas's own handling, which would select and move layers ----------
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || (!pen && !edit)) return;
    if (pen) { e.stopImmediatePropagation(); e.preventDefault(); place(); penDown(e); }
    else if (editDown(e)) { e.stopImmediatePropagation(); e.preventDefault(); }
    else { leaveEdit(); return; }
    try { cv.setPointerCapture(e.pointerId); } catch {}
  }, true);
  cv.addEventListener('pointermove', e => {
    if (pen) { e.stopImmediatePropagation(); penMove(e); }
    else if (edit?.drag) { e.stopImmediatePropagation(); editMove(e); }
  }, true);
  cv.addEventListener('pointerup', e => {
    if (pen) { e.stopImmediatePropagation(); penUp(); }
    else if (edit?.drag) { e.stopImmediatePropagation(); editUp(); }
  }, true);
  cv.addEventListener('pointerleave', () => { if (pen && !pen.drag) { pen.hover = null; paint(); } });
  // a double-click on a drawn line or pen shape edits its points
  function pathAt(x, y) {
    for (let i = S.layers.length - 1; i >= 0; i--) { const L = S.layers[i]; if (L.type !== 'path' || L.locked || !visibleAt(L, time)) continue;
      const b = bounds(L, time), [lx, ly] = local(L, x, y); if (Math.abs(lx) <= b.w / 2 + tol(4) && Math.abs(ly) <= b.h / 2 + tol(4)) return L; }
    return null;
  }
  cv.addEventListener('dblclick', e => {
    if (pen || edit) { e.stopImmediatePropagation(); return; }
    const L = pathAt(...toCanvas(e)); if (L) { e.stopImmediatePropagation(); editPoints(L); }
  }, true);
  addEventListener('keydown', e => {
    if ((!pen && !edit) || document.querySelector('.modal-wrap, .palette') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
    const k = e.key, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (pen) {
      if (k === 'Escape' || k === 'Enter') { stop(); return pen.nodes.length ? finishPen() : togglePen(false); }
      if (k === 'Backspace' || k === 'Delete') { stop(); pen.nodes.pop(); if (!pen.nodes.length) pen.closed = false; return paint(); }
      if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z') { stop(); pen.nodes.pop(); return paint(); }
      return;
    }
    if (k === 'Escape' || k === 'Enter') { stop(); return leaveEdit(); }
    if (k === 'Backspace' || k === 'Delete') { stop(); return removePoint(); }
    if (!e.metaKey && !e.ctrlKey && !e.altKey && (k === 'c' || k === 'C')) { stop(); return cutHere(); }
    if (!e.metaKey && !e.ctrlKey && !e.altKey && (k === 'j' || k === 'J')) { stop(); return joinHere(); }
    if (/^Arrow/.test(k) && edit.at) { stop(); const s = e.shiftKey ? 10 : 1; return nudgePoint(k === 'ArrowLeft' ? -s : k === 'ArrowRight' ? s : 0, k === 'ArrowUp' ? -s : k === 'ArrowDown' ? s : 0); }
    if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z') { stop(); const L = layer(); undoRedo(e.shiftKey ? 1 : -1);
      const M = S.layers.find(l => l.id === L?.id); if (!M) return leaveEdit(); edit.subs = parse(M.p.pathd); edit.d = M.p.pathd; edit.at = null; paint(); }
  }, true);
  // something else changed the line (undo, the inspector, an agent): pick up its points again
  const rendered2 = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { if (edit) { const L = layer(); if (!L) { edit = null; over.hidden = true; } else if (dNow(L) !== edit.d) { edit.subs = parse(dNow(L)); edit.d = dNow(L); edit.at = null; } }
    return rendered2.apply(this, a); };

  // ---------- SVG export ----------
  // Shapes, lines, text and frames go out as vectors; what SVG cannot say (3D, footage, pictures, effects, grades,
  // inked or half-drawn lines) goes in as a picture of that layer alone, at twice the size.
  const VECTOR = new Set(['rect', 'ellipse', 'polygon', 'star', 'blob', 'arc', 'wave', 'path', 'text']);
  function recorder() {
    let d = ''; const f = r2, at = () => d ? ' L' : ' M';
    const R = {
      get d() { return d.trim(); }, beginPath() { d = ''; }, moveTo(x, y) { d += ` M${f(x)} ${f(y)}`; }, lineTo(x, y) { d += `${at()}${f(x)} ${f(y)}`; },
      bezierCurveTo(...a) { d += ` C${a.map(f).join(' ')}`; }, quadraticCurveTo(...a) { d += ` Q${a.map(f).join(' ')}`; }, closePath() { d += ' Z'; },
      rect(x, y, w, h) { d += ` M${f(x)} ${f(y)} h${f(w)} v${f(h)} h${f(-w)} Z`; },
      roundRect(x, y, w, h, r) { if (Array.isArray(r)) return Corners.path(R, x, y, w, h, r); if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; } r = Math.max(0, Math.min(+r || 0, w / 2, h / 2)); if (!r) return R.rect(x, y, w, h);
        const A = (ex, ey) => ` A${f(r)} ${f(r)} 0 0 1 ${f(ex)} ${f(ey)}`;
        d += ` M${f(x + r)} ${f(y)} H${f(x + w - r)}${A(x + w, y + r)} V${f(y + h - r)}${A(x + w - r, y + h)} H${f(x + r)}${A(x, y + h - r)} V${f(y + r)}${A(x + r, y)} Z`; },
      ellipse(cx, cy, rx, ry, rot, a0, a1) { const p = a => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)], s = p(a0), sweep = a1 - a0;
        d += `${at()}${f(s[0])} ${f(s[1])}`;
        if (Math.abs(sweep) >= Math.PI * 2 - 1e-6) { const m = p(a0 + Math.PI); d += ` A${f(rx)} ${f(ry)} 0 1 1 ${f(m[0])} ${f(m[1])} A${f(rx)} ${f(ry)} 0 1 1 ${f(s[0])} ${f(s[1])}`; }
        else if (sweep) { const e = p(a1); d += ` A${f(rx)} ${f(ry)} 0 ${Math.abs(sweep) > Math.PI ? 1 : 0} ${sweep > 0 ? 1 : 0} ${f(e[0])} ${f(e[1])}`; } },
      arc(cx, cy, r, a0, a1) { R.ellipse(cx, cy, r, r, 0, a0, a1); },
    };
    return R;
  }
  // PARTS, when given, gets each piece of the drawing in order, keyed by what it is (bg, a frame's start or end, a
  // layer), so a moving picture can be made of several of these (svganim.js)
  function svgOf({ ids = null, t = time, transparent = false, parts = null } = {}) {
    const defs = [], body = [], skipped = []; let n = 0, vec = 0, pics = 0;
    const put = (k, el) => { body.push(el); parts?.push({ k, s: el }); };
    const fm = m => `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map(v => Math.round(v * 1e4) / 1e4).join(' ')})`;
    const groupM = G => { const g = groupScale(G, t); return new DOMMatrix().translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax, -G.p.ay); };
    const frameM = G => { const o = state(G, t); return new DOMMatrix().translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx, o.scale * o.sy); };
    const layerM = (L, o) => { const G = groupOf(L); return (G ? groupM(G) : new DOMMatrix()).translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx, o.scale * o.sy); };
    const col = v => { const c = resolveColor(v); return isColor(c) ? c : 'none'; };
    function paintOf(o, w, h) {
      // angular, diamond and mesh fills, and any fill kind a module draws as a picture (window.FILL_PICTURE), have no
      // SVG form: a picture of the fill, in a pattern the size of the box
      const picOf = window.FILL_PICTURE?.[o.grad] || (typeof Gradients !== 'undefined' && (o.grad === 'mesh' || (['conic', 'diamond'].includes(o.grad) && isColor(o.fill2))) ? Gradients.url : null);
      if (picOf) { const id = 'g' + ++n;
        defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" x="${r2(-w / 2)}" y="${r2(-h / 2)}" width="${r2(w)}" height="${r2(h)}"><image href="${picOf(o, w, h, t)}" width="${r2(w)}" height="${r2(h)}" preserveAspectRatio="none"/></pattern>`); return `url(#${id})`; }
      if ((o.grad !== 'linear' && o.grad !== 'radial') || !isColor(o.fill2)) return col(o.fill);
      const m = Math.max(0, Math.min(1, (+o.gradMorph || 0) / 100)), round = o.grad === 'radial' ? 1 - m : m;
      const a = (o.gradAngle || 0) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
      const half = Math.max(1, Math.abs(dx) * w / 2 + Math.abs(dy) * h / 2), R = Math.max(1, Math.hypot(w, h) / 2), id = 'g' + ++n;
      const stops = [o.fill, ...MIDS.map(k => o[k]).filter(isColor), o.fill2].map((c, i, all) => `<stop offset="${r2(i / (all.length - 1))}" stop-color="${escA(resolveColor(c))}"/>`).join('');
      if (round >= .995) defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${r2(R)}">${stops}</radialGradient>`);
      else if (round <= .015) defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${r2(-dx * half)}" y1="${r2(-dy * half)}" x2="${r2(dx * half)}" y2="${r2(dy * half)}">${stops}</linearGradient>`);
      else { const K = half * 3 * ((1 - round) / round) ** 2, back = (half + K) * (1 - round), r0 = Math.max(0, back - half), r1 = back + half * (1 - round) + R * round;
        defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${r2(-dx * back)}" cy="${r2(-dy * back)}" r="${r2(Math.max(r0 + 1, r1))}" fx="${r2(-dx * back)}" fy="${r2(-dy * back)}" fr="${r2(r0)}">${stops}</radialGradient>`); }
      return `url(#${id})`;
    }
    const blendOf = L => L.blend && L.blend !== 'source-over' && /^(multiply|screen|overlay|darken|lighten|color-dodge|color-burn|hard-light|soft-light|difference|exclusion|hue|saturation|color|luminosity)$/.test(L.blend) ? ` style="mix-blend-mode:${L.blend}"` : '';
    // a module's own kind of drawing SVG cannot say as itself goes in as a picture too (window.NOT_VECTOR)
    const vectorable = (L, o) => VECTOR.has(L.type) && !(window.NOT_VECTOR || []).some(f => f(L, o)) && !finishes(L) && !filterOf(o) && !(o.shadow > 0) && !transitionAt(L, t) && !(o.vapor > .05) && !R3D.wants(L)
      && !(L.type === 'text' && (o.words || o.wordGap > 0 || o._drop)) && !(L.type === 'path' && (o.ink > 0 || o.reveal < .999 || +o.erase > 0))
      && !((L.type === 'wave' || L.type === 'arc') && (o.reveal < .999 || +o.erase > 0)) && !(typeof StrokeGrad !== 'undefined' && StrokeGrad.along(L, o));
    function vector(L, o, alpha) {
      if (L.type === 'path' && typeof ArtBrush !== 'undefined') o = ArtBrush.look(L, o, t);
      const tr = fm(layerM(L, o)), op = alpha < .999 ? ` opacity="${r2(alpha)}"` : '', bl = blendOf(L);
      // a line in two colours (strokegrad.js) is a gradient in the space its shape is written in
      const SG = typeof StrokeGrad !== 'undefined' && StrokeGrad.on(o), sp = (w2, h2, cx = 0, cy = 0) => SG ? StrokeGrad.svgPaint(o, w2, h2, defs, cx, cy) : null;
      const strokeA = (w, extra = '', paint = null) => o.strokeWidth > 0 ? ` stroke="${paint || escA(col(o.stroke))}" stroke-width="${r2(w)}" stroke-linejoin="round" stroke-linecap="round"${extra}` : '';
      if (L.type === 'text') {
        o = textLayout(L, o, t);
        const c = document.createElement('canvas').getContext('2d'); setFont(c, o);
        // the canvas sets lines on the middle of the letters' em box: the same line, as an offset from the baseline
        c.textBaseline = 'middle'; const mid = c.measureText('H').actualBoundingBoxAscent; c.textBaseline = 'alphabetic'; const off = c.measureText('H').actualBoundingBoxAscent - mid;
        const full = caseText(o).split('\n'), shown = textOf(o).split('\n'), lh = lineH(o), y0 = -(full.length - 1) * lh / 2;
        // a list (lists.js): the words in by the indent, each paragraph's mark hanging in front of it
        const LI = typeof Lists !== 'undefined' && Lists.on(o) ? Lists.info(o, full) : null, ind = LI ? LI.indent : 0;
        const YS = lineYs(o, full);
        const fws = lineWidths(c, o, full), widest = Math.max(10, +o.wrapW || 0, ...fws.map(w => w + ind)), fill = paintOf(o, YS.w || widest, YS.h);
        const soft = o.align === 'justify' ? softEnds(o) : null, mk = typeof Marks !== 'undefined' && Marks.on(o) ? Marks.starts(full) : null, f0 = c.font;
        // styled words: each stretch a tspan in its own look, at the place the editor draws it
        const looks = st => !st ? '' : `${Marks.RISE[st.pos] || +st.size > 0 ? ` font-size="${r2(Marks.sizeOf(o, st) * (Marks.RISE[st.pos] ? Marks.SMALL : 1))}"` : ''}${st.weight != null ? ` font-weight="${Math.round(st.weight)}"` : ''}${st.italic != null ? ` font-style="${st.italic ? 'italic' : 'normal'}"` : ''}${st.fill ? ` fill="${escA(col(st.fill))}"` : ''}`
          + `${st.font ? ` font-family="${escA(typeof Fonts !== 'undefined' && Fonts.stack ? Fonts.stack(st.font) : st.font)}"` : ''}${st.underline || st.strike ? ` text-decoration="${[st.underline && 'underline', st.strike && 'line-through'].filter(Boolean).join(' ')}"` : ''}${st.track != null ? ` letter-spacing="${r2(+st.track)}"` : ''}`;
        // small capitals: the small letters as capitals at 0.7 of the size, as the canvas and office programs draw them
        // (a font's own small capitals, which an SVG reader would pick, are another shape)
        const scT = (t, sz = o.size) => o.tcase !== 'small' ? escT(t) : t.split(/(\p{Ll}+)/u).map((q, j) => !q ? '' : j % 2 ? `<tspan font-size="${r2(sz * .7)}">${escT(q.toUpperCase())}</tspan>` : escT(q)).join('');
        const hls = [];
        const spans = shown.map((ln, i) => { const F = full[i] || '', w = fws[i], x = (YS.cx?.[i] || 0) + (o.align === 'left' || o.align === 'justify' ? -widest / 2 + ind : o.align === 'right' ? widest / 2 - w : ind / 2 - (typeof Tabs !== 'undefined' && Tabs.on(o, F) ? Tabs.width(c, o, ln, mk ? mk[i] : 0) : mk ? Marks.width(c, o, ln, mk[i]) : c.measureText(ln).width) / 2);
          const g = soft ? justGap(c, o, F, i, (YS.lw?.[i] ?? widest) - ind, soft, w) : 0, yy = r2(YS.ys[i] + off);
          const bullet = LI?.mark[i] && ln.length ? `<tspan x="${r2(x - ind)}" y="${yy}">${escT(LI.mark[i])}</tspan>` : '';
          return bullet + (() => {
          // styled words from px: each stretch a tspan in its own look (start: where these letters start in the text)
          const styled = (ln, start, px, g) => { const out = Marks.segs(o, start, ln.length).map(sg => { const text = ln.slice(sg.a, sg.b); c.font = f0; const lm = Marks.lineScale(o, F, mk[i]), y2 = r2(yy + Marks.baseShift(c, o, sg.st, lm)), x0 = px; c.font = sg.st ? Marks.fontOf(o, sg.st) : f0; if ('letterSpacing' in c) c.letterSpacing = (sg.st?.track != null ? +sg.st.track : +o.spacing || 0) + 'px';
            // a picture in the words (marks.js, inlinepics.js): an image standing on the line, drawn with the highlights
            if (sg.st?.pic && text.includes(Marks.PIC)) { const P = Marks.picSize(o, sg.st), src = S.assets?.[sg.st.pic]?.src;
              for (const ch of text) { if (ch === Marks.PIC) { if (src) hls.push(`<image x="${r2(px)}" y="${r2(+y2 - P.h)}" width="${r2(P.w)}" height="${r2(P.h)}" preserveAspectRatio="none" href="${escA(src)}"/>`); px += P.w; } else px += c.measureText(ch).width + (ch === ' ' ? g : 0); }
              return ''; }
            const t2 = (g ? text.split(/( )/) : [text]).map(piece => { if (!piece) return ''; const at = px; px += c.measureText(piece).width + (piece === ' ' ? g : 0);
              return piece === ' ' && g ? '' : `<tspan x="${r2(at)}" y="${y2}"${looks(sg.st)}>${scT(piece, sg.st ? Marks.sizeOf(o, sg.st) * (Marks.RISE[sg.st.pos] ? Marks.SMALL : 1) : o.size)}</tspan>`; }).join('');
            // a highlight: a box behind the stretch, as the editor draws it
            if (sg.st?.highlight) { const hw = px - x0 - (/ $/.test(text) ? c.measureText(' ').width + g : 0); if (hw > 0) hls.push(`<rect x="${r2(x0)}" y="${r2(YS.ys[i] - Marks.hlH(o) / 2)}" width="${r2(hw)}" height="${r2(Marks.hlH(o))}" fill="${escA(col(sg.st.highlight))}"/>`); }
            return t2; }).join(''); c.font = f0; return out; };
          // a line with tabs: each piece between them at its tab stop (tabs.js)
          if (typeof Tabs !== 'undefined' && Tabs.on(o, F)) return Tabs.runs(c, o, F, mk ? mk[i] : 0).parts.map(P => { if (P.a > ln.length) return '';
            const dots = P.fill ? Tabs.leaders(c, o, P).map(lx => `<tspan x="${r2(x + lx)}" y="${yy}">${escT(P.fill.ch)}</tspan>`).join('') : '';
            const piece = ln.slice(P.a, Math.min(P.b, ln.length)); if (!piece) return dots;
            return dots + (mk ? styled(piece, mk[i] + P.a, x + P.x, 0) : `<tspan x="${r2(x + P.x)}" y="${yy}">${scT(piece)}</tspan>`); }).join('');
          if (mk) return styled(ln, mk[i], x, g);
          // a justified line goes word by word, each where the editor puts it, so any reader shows the same spread
          if (g) { let at = 0; return ln.split(' ').map(wd => { const pre = F.slice(0, at); at += wd.length + 1; return wd ? `<tspan x="${r2(x + c.measureText(pre).width + g * (pre.match(/ /g) || []).length)}" y="${yy}">${scT(wd)}</tspan>` : ''; }).join(''); }
          return `<tspan x="${r2(x)}" y="${yy}">${scT(ln)}</tspan>`; })(); }).join('');
        const fam = typeof Fonts !== 'undefined' && Fonts.stack ? Fonts.stack(o.font) : o.font;
        return `${hls.length ? `<g transform="${tr}"${op}${bl}>${hls.join('')}</g>` : ''}<text transform="${tr}"${op}${bl} font-family="${escA(fam)}" font-size="${r2(o.size)}" font-weight="${o.weight || 400}"${o.italic ? ' font-style="italic"' : ''}${o.spacing ? ` letter-spacing="${r2(o.spacing)}"` : ''} xml:space="preserve" fill="${escA(fill)}"${strokeA(o.strokeWidth, ' paint-order="stroke"', sp(widest, YS.h))}>${spans}</text>`;
      }
      if (L.type === 'path') {
        const [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh;
        const m = layerM(L, o).translate(-o.w / 2, -o.h / 2).scale(kx, ky).translate(-vx, -vy);
        const pd = typeof Bend !== 'undefined' && Bend.on(o) ? Bend.pathd(o.pathd, o, L.id || 1, kx, ky) : o.pathd;
        // dashes and line ends (dashes.js): the dash list on the line, the ends as shapes of their own in the layer's pixels
        const DS = typeof Dashes !== 'undefined' && o.strokeWidth > 0, ku = Math.sqrt(Math.abs(kx * ky)) || 1;
        const dsh = DS ? Dashes.svgDash(o, pd, ku, 'round', Dashes.ends(L, o), L) : '', heads = DS ? Dashes.svgHeads(L, o, tr, sp(Math.abs(o.w), Math.abs(o.h)) || escA(col(o.stroke)), (x, y) => [(x - vx) * kx - o.w / 2, (y - vy) * ky - o.h / 2]) : '';
        if (typeof StrokeAlign !== 'undefined' && StrokeAlign.on(L, o)) return `<g transform="${fm(m)}"${op}${bl}>` + StrokeAlign.svg(o, escA(pd), defs, `<path d="${escA(pd)}" fill="${o.pfill ? escA(paintOf(o, vw, vh)) : 'none'}"${o.prule === 'evenodd' ? ' fill-rule="evenodd"' : ''}/>`, `<path d="${escA(pd)}" fill="none"${strokeA(o.strokeWidth / ku * 2, '', sp(vw, vh, vx + vw / 2, vy + vh / 2))}${dsh}/>`) + '</g>';
        return `<path transform="${fm(m)}"${op}${bl} d="${escA(pd)}" fill="${o.pfill ? escA(paintOf(o, vw, vh)) : 'none'}"${strokeA(o.strokeWidth / ku, '', sp(vw, vh, vx + vw / 2, vy + vh / 2))}${dsh}/>` + (heads ? `<g${op}${bl}>${heads}</g>` : '');
      }
      const R = recorder(); shapePath(R, L, o); if (!R.d) return '';
      const fill = L.type === 'arc' || L.type === 'wave' ? 'none' : escA(paintOf(o, Math.abs(o.w), Math.abs(o.h)));
      const DS = typeof Dashes !== 'undefined' && o.strokeWidth > 0, lined = L.type === 'arc' || L.type === 'wave';
      const ld = DS && lined && Dashes.wants(L, o) ? Dashes.lineD(L, o) : null, dsh = DS ? Dashes.svgDash(o, ld || R.d, 1, 'round', lined, L) : '', paint = sp(Math.abs(o.w), Math.abs(o.h)), heads = DS ? Dashes.svgHeads(L, o, tr, paint || escA(col(o.stroke))) : '';
      // the line inside or outside the outline (strokealign.js): fill and line apart, the line twice as wide and cut
      if (typeof StrokeAlign !== 'undefined' && StrokeAlign.on(L, o)) return `<g transform="${tr}"${op}${bl}>` + StrokeAlign.svg(o, R.d, defs, `<path d="${R.d}" fill="${fill}"/>`, `<path d="${R.d}" fill="none"${strokeA(o.strokeWidth * 2, '', paint)}${dsh}/>`) + '</g>';
      return `<path transform="${tr}"${op}${bl} d="${ld || R.d}" fill="${fill}"${strokeA(o.strokeWidth, '', paint)}${dsh}/>` + (heads ? `<g${op}${bl}>${heads}</g>` : '');
    }
    // what SVG cannot say: the layer alone, drawn into a picture and cropped to what it covers
    function picture(L, i) {
      // blurs and shadows are measured in the picture's own pixels, so a layer with them is drawn at the canvas's size
      const o0 = state(L, t), K = filterOf(o0) || o0.shadow > 0 ? 1 : 2, oc = document.createElement('canvas'); oc.width = Math.ceil(S.w * K); oc.height = Math.ceil(S.h * K);
      const c = oc.getContext('2d', { willReadFrequently: true }); c.setTransform(K, 0, 0, K, 0, 0);
      c.save(); if (finishes(L)) finishLayer(c, L, t, i); else drawLayer(c, L, t); c.restore();
      const { data } = c.getImageData(0, 0, oc.width, oc.height); let l = oc.width, tp_ = oc.height, r = -1, b = -1;
      for (let y = 0; y < oc.height; y++) for (let x = 0; x < oc.width; x++) if (data[(y * oc.width + x) * 4 + 3]) { if (x < l) l = x; if (x > r) r = x; if (y < tp_) tp_ = y; if (y > b) b = y; }
      if (r < 0) return '';
      const w = r - l + 1, h = b - tp_ + 1, cut = document.createElement('canvas'); cut.width = w; cut.height = h; cut.getContext('2d').drawImage(oc, -l, -tp_);
      return `<image x="${r2(l / K)}" y="${r2(tp_ / K)}" width="${r2(w / K)}" height="${r2(h / K)}" preserveAspectRatio="none" href="${cut.toDataURL('image/png')}"${blendOf(L)}/>`;
    }
    const want = ids ? new Set([...ids].flatMap(id => { const L = S.layers.find(l => l.id === id); return L ? [id, ...(L.type === 'group' ? groupKids(L).map(k => k.id) : [])] : []; })) : null;
    if (!transparent && !want) put('bg', `<rect x="0" y="0" width="${S.w}" height="${S.h}" fill="${escA(col(S.bg))}"/>`);
    layoutFrames(t);
    const open = new Map(), first = new Map(); S.layers.forEach((L, i) => { const G = groupOf(L); if (G?.p.frame && (!want || want.has(G.id)) && !first.has(G.id)) first.set(G.id, i); });
    S.layers.forEach((L, i) => { if (L.type === 'group' && L.p.frame && (!want || want.has(L.id)) && !first.has(L.id)) first.set(L.id, i); });
    S.layers.forEach((L, i) => {
      const G = groupOf(L), B = G || (L.type === 'group' && L.p.frame ? L : null);
      if (B && first.get(B.id) === i && visibleAt(B, t)) { const G = B;
        const o = state(G, t), R = recorder(); R.roundRect(-o.w / 2, -o.h / 2, o.w, o.h, Math.max(0, Math.min(+o.fradius || 0, Math.abs(o.w) / 2, Math.abs(o.h) / 2)));
        const tr = fm(frameM(G)), a = Math.max(0, Math.min(1, o.opacity));
        if (isColor(o.ffill) || isColor(o.fstroke)) put('fill:' + G.id, `<path transform="${tr}" d="${R.d}"${a < .999 ? ` opacity="${r2(a)}"` : ''} fill="${isColor(o.ffill) ? escA(col(o.ffill)) : 'none'}"${isColor(o.ffill) && fillAlpha(o) < .999 ? ` fill-opacity="${r2(fillAlpha(o))}"` : ''}${isColor(o.fstroke) ? ` stroke="${escA(col(o.fstroke))}" stroke-width="2"` : ''}/>`);
        if (G.p.clip !== false) { const id = 'c' + ++n; defs.push(`<clipPath id="${id}"><path transform="${tr}" d="${R.d}"/></clipPath>`); put('open:' + G.id, `<g clip-path="url(#${id})">`); open.set(G.id, true); }
        else open.set(G.id, false);
      }
      if (L.type === 'group') {
        // a woven group (weave.js): each crossing's layer once more on top, inside the crossing's mask
        if (typeof Weave !== 'undefined' && Weave.zonesOf(L).length && visibleAt(L, t) && (!want || want.has(L.id))) Weave.zonesOf(L).forEach((z, j) => {
          const ki = S.layers.findIndex(l => l.id === z.kid), K = S.layers[ki]; if (!K || K.parent !== L.id || !visibleAt(K, t)) return; const ko = state(K, t);
          const el = vectorable(K, ko) ? vector(K, ko, Math.min(1, ko.opacity) * Math.max(0, Math.min(1, state(L, t).opacity))) : picture(K, ki); if (!el) return;
          const id = 'w' + ++n; defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${S.w}" height="${S.h}"><image transform="${fm(Weave.gm(L, t))}" x="${r2(z.x)}" y="${r2(z.y)}" width="${r2(z.w)}" height="${r2(z.h)}" preserveAspectRatio="none" href="${z.mask}"/></mask>`);
          put('weave:' + L.id + ':' + j, `<g mask="url(#${id})">${el}</g>`); });
        if (open.get(L.id)) put('close:' + L.id, '</g>'); open.delete(L.id); return; }
      if (want && !want.has(L.id)) return;
      if (!visibleAt(L, t) || isMatte(i) || L.type === 'camera') return;
      if (L.type === 'adjust') { skipped.push(L.name); return; }
      const o = state(L, t); if (o.opacity <= 0) return;
      const ga = G ? (visibleAt(G, t) ? Math.max(0, Math.min(1, state(G, t).opacity)) : 0) : 1; if (!ga) return;
      if (vectorable(L, o)) { const el = vector(L, o, Math.min(1, o.opacity) * ga); if (el) { put('L' + L.id, el); vec++; } }
      else { const el = picture(L, i); if (el) { put('L' + L.id, el); pics++; } }
    });
    for (const [id, clip] of open) if (clip) put('close:' + id, '</g>');
    let x = 0, y = 0, w = S.w, h = S.h;
    if (want) { const ls = S.layers.filter(L => want.has(L.id) && L.type !== 'camera'); if (ls.length) { const u = unionBox(ls); x = u.x - u.ex; y = u.y - u.ey; w = u.ex * 2; h = u.ey * 2; } }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${r2(w)}" height="${r2(h)}" viewBox="${r2(x)} ${r2(y)} ${r2(w)} ${r2(h)}">`
      + (defs.length ? `<defs>${defs.join('')}</defs>` : '') + body.join('') + '</svg>';
    return { svg, vectors: vec, pictures: pics, left_out: skipped, defs, box: [x, y, w, h] };
  }
  const selection = () => { const ls = selLayers(); return ls.length ? ls.map(L => L.id) : null; };
  async function exportSVG(sel) {
    const ids = sel ? selection() : null; if (sel && !ids) return status('Select the layers to export first');
    await Fonts.ready(S.layers);
    const out = svgOf({ ids }), blob = new Blob([out.svg], { type: 'image/svg+xml' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${projectName}${sel ? '-selection' : ''}.svg` }); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    status(`Exported SVG: ${out.vectors} as vectors${out.pictures ? `, ${out.pictures} as pictures` : ''}${out.left_out.length ? `; adjustment layers left out` : ''}`);
  }
  async function copySVG() {
    const ids = selection(); await Fonts.ready(S.layers); const out = svgOf({ ids });
    try { await navigator.clipboard.writeText(out.svg); status(`Copied ${ids ? 'the selection' : 'the canvas'} as SVG`); } catch { status('The clipboard is closed to this page: use Export as SVG'); }
  }

  // ---------- the toolbar, the commands ----------
  const btn = document.createElement('button'); btn.className = 'tool'; btn.id = 'penTool'; btn.dataset.tip = 'Pen: shapes and curves, point by point  ⇧P';
  btn.innerHTML = '<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"><path d="M8 2.2l4.3 5.6L8 13.6 3.7 7.8z"/><path d="M8 2.2v5.2"/><circle cx="8" cy="8.6" r="1"/></svg>';
  document.getElementById('drawTool')?.after(btn); btn.onclick = () => togglePen();
  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Add', 'Pen: shapes and curves point by point', 'shift+p', () => togglePen());
  addCmd('Edit', 'Edit points of a line or pen shape', '', withL(L => editPoints(L)));
  addCmd('Layer', 'Separate the pieces of a drawn shape (each outline its own layer)', '', withL(L => { try { separate(L); } catch (e) { status(e.message); } }));
  addCmd('Animate', 'Morph into: the first selected line becomes the second', '', () => {
    const two = selLayers(); if (two.length !== 2 || two.some(L => L.type !== 'path')) return status('Select two drawn lines or pen shapes: the one to change, then the shape it becomes (Shift-click)');
    try { commit(); const r = morphInto(two[0], two[1], { at: time, dur: 1 }); refresh(); status(`${two[0].name} becomes ${two[1].name}'s shape from ${r2(r.from)} s to ${r2(r.to)} s; ${two[1].name} is hidden`); } catch (e) { status(e.message); }
  });
  addCmd('File', 'Export as SVG', 'mod+alt+e', () => exportSVG(false));
  addCmd('File', 'Export selection as SVG', '', () => exportSVG(true));
  addCmd('Edit', 'Copy as SVG', 'mod+shift+c', () => copySVG());

  // ---------- for agents ----------
  const ptOf = (p, what) => { const v = Array.isArray(p) ? p : [p?.x, p?.y]; if (v.length < 2 || !v.slice(0, 2).every(n => n != null && isFinite(+n))) throw new Error(`${what} is [x, y] in canvas pixels`); return [+v[0], +v[1]]; };
  function nodesIn(list, closed, smooth) {
    if (!Array.isArray(list) || list.length < 2) throw new Error('give two points or more');
    const pts = list.map((p, i) => ptOf(Array.isArray(p) ? p : p, `point ${i + 1}`));
    const ns = smooth ? smoothNodes(pts, closed) : pts.map(([x, y]) => [x, y, x, y, x, y]);
    list.forEach((p, i) => { if (Array.isArray(p) || !p) return; if (p.in) { const [x, y] = ptOf(p.in, `point ${i + 1}'s in`); ns[i][2] = x; ns[i][3] = y; } if (p.out) { const [x, y] = ptOf(p.out, `point ${i + 1}'s out`); ns[i][4] = x; ns[i][5] = y; } });
    return ns;
  }
  const said = (msg, extra) => { refresh(); status('Agent: ' + msg); return { ok: true, message: msg, ...extra }; };
  const findPath = a => { const L = S.layers.find(l => l.id === +a.id) || S.layers.find(l => l.name === a.id); if (!L) throw new Error(`No layer ${JSON.stringify(a.id)}. Call get_project for ids.`);
    if (L.type !== 'path') throw new Error(`${L.name} is a ${L.type} layer; points belong to path layers (pen shapes and drawn lines)`); return L; };
  Object.assign(LIVE.ops, {
    path_pieces: a => ({ ok: true, ...pieces(findPath(a), a) }),
    pen_path: a => {
      const subs = (Array.isArray(a.subpaths) ? a.subpaths : [{ points: a.points, closed: a.closed, smooth: a.smooth }])
        .map(s => ({ closed: !!(s.closed ?? a.closed), nodes: nodesIn(s.points, !!(s.closed ?? a.closed), !!(s.smooth ?? a.smooth)) }));
      const L = makePath(subs, { fill: a.fill, stroke: a.stroke, width: a.width, pfill: a.filled, name: a.name });
      setSelection([L.id]);
      return said(`pen: ${L.name}, ${subs.reduce((n, s) => n + s.nodes.length, 0)} points`, { id: L.id, name: L.name, box: { x: r2(L.p.x), y: r2(L.p.y), w: r2(L.p.w), h: r2(L.p.h) } });
    },
    morph_path: a => {
      const A = findPath({ id: a.layer ?? a.id }), B = findPath({ id: a.into });
      commit(); const r = morphInto(A, B, { at: a.at != null ? +a.at : time, dur: a.duration != null ? +a.duration : 1, ease: a.ease || 'easeInOut', hide: a.hide_target !== false }); refresh();
      return said(`${A.name} becomes ${B.name}'s shape from ${r2(r.from)} s to ${r2(r.to)} s`, { id: A.id, from: r.from, to: r.to, hidden: a.hide_target !== false ? B.name : null });
    },
    get_path_points: a => {
      const L = findPath(a), T = matOf(L), P = (x, y) => tp(T, x, y).map(r2);
      return { ok: true, id: L.id, name: L.name, note: 'canvas pixels at the playhead; in and out are the curve handles (equal to the point at a corner)',
        subpaths: parse(dNow(L)).map(s => ({ closed: s.closed, points: s.nodes.map(n => ({ x: P(n[0], n[1])[0], y: P(n[0], n[1])[1], in: P(n[2], n[3]), out: P(n[4], n[5]) })) })) };
    },
    set_path_points: a => {
      const L = findPath(a), inv = matOf(L).inverse(), V = (x, y) => tp(inv, x, y);
      if (!Array.isArray(a.subpaths) || !a.subpaths.length) throw new Error('give subpaths: [{closed, points: [{x, y, in, out}]}]');
      const subs = a.subpaths.map(s => ({ closed: !!s.closed, nodes: nodesIn(s.points, !!s.closed, !!s.smooth).map(n => [...V(n[0], n[1]), ...V(n[2], n[3]), ...V(n[4], n[5])]) }));
      // at a time, or on a line that changes shape: a key there
      if (a.at != null || L.keys?.pathd?.length) { setKey(L, 'pathd', a.at != null ? +a.at : time, dOf(subs), a.ease || 'easeInOut'); refresh(); return said(`${L.name}: its shape at ${r2(a.at ?? time)} s`, { id: L.id, keys: L.keys.pathd.length }); }
      L.p.pathd = dOf(subs); rebox(L);
      return said(`${L.name}: new points`, { id: L.id });
    },
    export_svg: async a => {
      await Fonts.ready(S.layers);
      const ids = a.layers?.length ? a.layers.map(x => (S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x) || (() => { throw new Error(`No layer ${JSON.stringify(x)}`); })()).id) : null;
      const t = a.time != null ? Math.max(0, Math.min(S.dur, beatTime(a.time))) : time;
      return { ok: true, ...svgOf({ ids, t, transparent: !!a.transparent }) };
    },
  });

  return { cutSubs, joinSubs, separate, pieces, togglePen, editPoints, leaveEdit, svgOf, exportSVG, copySVG, parse, dOf, rebox, makePath, get pen() { return !!pen; }, get editing() { return edit?.id ?? null; } };
})();
