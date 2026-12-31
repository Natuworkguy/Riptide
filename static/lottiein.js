// ---------- Lottie in: an animation made in another app, as layers that can be changed ----------
// Import Lottie (the palette, a dropped .json, or agents' import_lottie) reads a Lottie file and builds it out of
// Riptide's own layers: rectangles, ovals and drawn lines with their fills, strokes, gradients and trims, solids,
// pictures and text, with every move, turn, size, fade and colour keyed and eased as in the file. A layer others are
// parented to keeps that: they follow it. A layer that holds several shapes, or turns round a point that is not its
// middle while it moves, gets a small see-through leader that its shapes follow, so it moves as one; nested
// compositions come in the same way, shifted to when they start. Into an empty project the file sets the canvas size
// and length; into one with layers already, it all follows one leader in the middle of the canvas, to move or size it as
// a whole. What Riptide's layers cannot be (masks, effects, expressions, repeaters) is listed;
// outlines that change shape come in as a drawn line whose path is keyed.
const LottieIn = (() => {
  const r3 = v => Math.round(v * 1000) / 1000, EPS = 1e-3, K = 0.5522847498;
  const isLottie = d => !!d && typeof d === 'object' && Array.isArray(d.layers) && +d.fr > 0 && +d.w > 0 && +d.h > 0;
  const arr = v => Array.isArray(v) ? v : [v];
  const hx = x => Array.isArray(x) ? +x[0] : +x;
  const hexOf = c => '#' + [0, 1, 2].map(i => Math.round(Math.max(0, Math.min(1, +c?.[i] || 0)) * 255).toString(16).padStart(2, '0')).join('');

  // ----- animated values -----
  const isAnim = P => !!P && Array.isArray(P.k) && P.k.length > 0 && P.k[0] !== null && typeof P.k[0] === 'object' && !Array.isArray(P.k[0]) && 't' in P.k[0];
  // the keys of P: [{f (frame), v (array), h (held), bz (the ease's handles), sp (a curved move)}]
  function keysOf(P) {
    if (!isAnim(P)) return null;
    const out = [];
    P.k.forEach((k, i) => {
      const v = k.s ?? P.k[i - 1]?.e; if (v == null) return;
      const bz = k.o && k.i ? [hx(k.o.x), hx(k.o.y), hx(k.i.x), hx(k.i.y)] : null;
      out.push({ f: +k.t, v: arr(v).map(Number), h: !!k.h, bz: bz && bz.every(Number.isFinite) ? bz : null, to: k.to, ti: k.ti });
    });
    return out.length ? out : null;
  }
  const curved = ks => !!ks && ks.some((k, i) => i < ks.length - 1 && [...(k.to || []), ...(ks[i + 1].ti || [])].some(x => Math.abs(+x) > EPS));
  const ease = k => k.bz ? bezier(k.bz) : (u => u);
  function valAt(P, f) {
    if (P == null) return null;
    if (!isAnim(P)) return arr(P.k ?? P).map(Number);
    const ks = keysOf(P); if (!ks) return null;
    if (f <= ks[0].f) return ks[0].v;
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i], b = ks[i + 1]; if (f >= b.f) continue;
      if (a.h) return a.v;
      const u = ease(a)((f - a.f) / ((b.f - a.f) || 1));
      // a curved move: along the curve between the keys, by distance
      if (a.to && b.ti && [...a.to, ...b.ti].some(x => Math.abs(+x) > EPS)) return along(a.v, a.to, b.ti, b.v, u);
      return a.v.map((x, j) => x + ((b.v[j] ?? x) - x) * u);
    }
    return ks[ks.length - 1].v;
  }
  function along(p0, to, ti, p1, u) {
    const c = [p0, p0.map((v, j) => v + (+to[j] || 0)), p1.map((v, j) => v + (+ti[j] || 0)), p1];
    const B = s => c[0].map((_, j) => (1 - s) ** 3 * c[0][j] + 3 * (1 - s) ** 2 * s * c[1][j] + 3 * (1 - s) * s * s * c[2][j] + s ** 3 * c[3][j]);
    const N = 40, len = [0]; let prev = B(0);
    for (let i = 1; i <= N; i++) { const q = B(i / N); len.push(len[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1])); prev = q; }
    const want = u * len[N]; let i = 1; while (i < N && len[i] < want) i++;
    const s = (i - 1 + (want - len[i - 1]) / ((len[i] - len[i - 1]) || 1)) / N;
    return B(Math.max(0, Math.min(1, s)));
  }
  const still = P => !isAnim(P) || (keysOf(P) || []).every(k => k.v.every((x, j) => Math.abs(x - keysOf(P)[0].v[j]) < EPS));

  // ----- 2D maps: [a, b, c, d, e, f], x' = a x + c y + e, y' = b x + d y + f -----
  const ID = [1, 0, 0, 1, 0, 0];
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  // a transform (layer ks or group tr) at frame F: move to p, turn, size, round the anchor
  function trAt(T, f) {
    if (!T) return ID;
    const p = T.p?.s ? [valAt(T.p.x, f)?.[0] || 0, valAt(T.p.y, f)?.[0] || 0] : (valAt(T.p, f) || [0, 0]);
    const a = valAt(T.a, f) || [0, 0], s = valAt(T.s, f) || [100, 100], r = (valAt(T.r ?? T.rz, f)?.[0] || 0) * Math.PI / 180;
    const sx = (s[0] ?? 100) / 100, sy = (s[1] ?? s[0] ?? 100) / 100, c = Math.cos(r), sn = Math.sin(r);
    return mul([c * sx, sn * sx, -sn * sy, c * sy, p[0], p[1]], [1, 0, 0, 1, -a[0], -a[1]]);
  }
  const trMoves = T => !!T && [T.p?.s ? T.p.x : T.p, T.p?.s ? T.p.y : null, T.a, T.s, T.r, T.rz, T.sk].some(P => P && !still(P));
  const angleOf = m => Math.atan2(m[1], m[0]) * 180 / Math.PI;
  const scalesOf = m => { const sx = Math.hypot(m[0], m[1]), det = m[0] * m[3] - m[1] * m[2]; return [sx, sx ? det / sx : 0]; };

  // ----- outlines -----
  // a shape item at frame F as runs of points with handles (relative), as the format keeps a path: [{v, i, o, c}]
  function runsOf(it, f, notes) {
    if (it.ty === 'sh') {
      const P = isAnim(it.ks) ? shapeAt(it.ks, f) : it.ks?.k;
      if (!P?.v?.length) return [];
      const z = P.v.map(() => [0, 0]);
      return [{ v: P.v, i: P.i || z, o: P.o || z, c: !!P.c }];
    }
    if (it.ty === 'rc') {
      const [cx, cy] = valAt(it.p, f) || [0, 0], [w, h] = valAt(it.s, f) || [0, 0];
      const r = Math.max(0, Math.min(valAt(it.r, f)?.[0] || 0, w / 2, h / 2)), x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, k = r * K;
      const run = r < EPS ? { v: [[x1, y0], [x1, y1], [x0, y1], [x0, y0]], i: [[0, 0], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0], [0, 0]], c: true }
        : { v: [[x1, y0 + r], [x1, y1 - r], [x1 - r, y1], [x0 + r, y1], [x0, y1 - r], [x0, y0 + r], [x0 + r, y0], [x1 - r, y0]],
          i: [[0, -k], [0, 0], [k, 0], [0, 0], [0, k], [0, 0], [-k, 0], [0, 0]], o: [[0, 0], [0, k], [0, 0], [-k, 0], [0, 0], [0, -k], [0, 0], [k, 0]], c: true };
      return [it.d === 3 ? reverse(run) : run];
    }
    if (it.ty === 'el') {
      const [cx, cy] = valAt(it.p, f) || [0, 0], [w, h] = valAt(it.s, f) || [0, 0], rx = w / 2, ry = h / 2;
      const run = { v: [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]], i: [[-K * rx, 0], [0, -K * ry], [K * rx, 0], [0, K * ry]], o: [[K * rx, 0], [0, K * ry], [-K * rx, 0], [0, -K * ry]], c: true };
      return [it.d === 3 ? reverse(run) : run];
    }
    if (it.ty === 'sr') {
      const [cx, cy] = valAt(it.p, f) || [0, 0], n = Math.max(3, Math.round(valAt(it.pt, f)?.[0] || 5)), R = valAt(it.or, f)?.[0] || 0, rr = valAt(it.ir, f)?.[0] || 0;
      const rot = (valAt(it.r, f)?.[0] || 0) * Math.PI / 180, star = it.sy !== 2, m = star ? n * 2 : n, v = [];
      for (let j = 0; j < m; j++) { const a = -Math.PI / 2 + rot + j * 2 * Math.PI / m, rad = star && j % 2 ? rr : R; v.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]); }
      if ((valAt(it.os, f)?.[0] || 0) || (valAt(it.is, f)?.[0] || 0)) notes.add('rounded star points (drawn sharp)');
      return [{ v, i: v.map(() => [0, 0]), o: v.map(() => [0, 0]), c: true }];
    }
    return [];
  }
  // an outline that changes shape: its keys, and its points at frame F (point by point, eased)
  const shapeKeys = P => P.k.map((k, i) => ({ f: +k.t, s: arr(k.s ?? P.k[i - 1]?.e)[0], h: !!k.h, bz: k.o && k.i ? [hx(k.o.x), hx(k.o.y), hx(k.i.x), hx(k.i.y)] : null })).filter(k => k.s?.v);
  function shapeAt(P, f) {
    const ks = shapeKeys(P); if (!ks.length) return null;
    if (f <= ks[0].f) return ks[0].s;
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i], b = ks[i + 1]; if (f >= b.f) continue; if (a.h || a.s.v.length !== b.s.v.length) return a.s;
      const u = (a.bz ? bezier(a.bz) : (x => x))((f - a.f) / ((b.f - a.f) || 1)), mix = (p, q) => p.map((v, j) => [v[0] + ((q[j]?.[0] ?? v[0]) - v[0]) * u, v[1] + ((q[j]?.[1] ?? v[1]) - v[1]) * u]);
      return { v: mix(a.s.v, b.s.v), i: mix(a.s.i || a.s.v.map(() => [0, 0]), b.s.i || b.s.v.map(() => [0, 0])), o: mix(a.s.o || a.s.v.map(() => [0, 0]), b.s.o || b.s.v.map(() => [0, 0])), c: a.s.c };
    }
    return ks[ks.length - 1].s;
  }
  const reverse = r => ({ v: [r.v[0], ...r.v.slice(1).reverse()], i: [r.o[0], ...r.o.slice(1).reverse()], o: [r.i[0], ...r.i.slice(1).reverse()], c: r.c });
  // runs through a map, then as SVG path data relative to their box's corner
  function moved(runs, m) {
    return runs.map(r => { const v = r.v.map(p => ap(m, p)); return { v, i: r.v.map((p, j) => { const q = ap(m, [p[0] + (+r.i[j]?.[0] || 0), p[1] + (+r.i[j]?.[1] || 0)]); return [q[0] - v[j][0], q[1] - v[j][1]]; }),
      o: r.v.map((p, j) => { const q = ap(m, [p[0] + (+r.o[j]?.[0] || 0), p[1] + (+r.o[j]?.[1] || 0)]); return [q[0] - v[j][0], q[1] - v[j][1]]; }), c: r.c }; });
  }
  function boxOf(runs) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const take = ([x, y]) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    for (const r of runs) r.v.forEach((p, j) => { take(p); take([p[0] + r.i[j][0], p[1] + r.i[j][1]]); take([p[0] + r.o[j][0], p[1] + r.o[j][1]]); });
    if (!(x1 >= x0)) return null;
    // a straight line has no width or no height: give it one unit, so it can be drawn and sized
    if (x1 - x0 < 1) { const c = (x0 + x1) / 2; x0 = c - .5; x1 = c + .5; } if (y1 - y0 < 1) { const c = (y0 + y1) / 2; y0 = c - .5; y1 = c + .5; }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  function pathData(runs, b) {
    const P = ([x, y]) => `${r3(x - b.x0)} ${r3(y - b.y0)}`, add = (p, d) => [p[0] + d[0], p[1] + d[1]];
    return runs.filter(r => r.v.length).map(r => {
      let s = `M${P(r.v[0])}`;
      for (let j = 1; j < r.v.length; j++) s += ` C${P(add(r.v[j - 1], r.o[j - 1]))} ${P(add(r.v[j], r.i[j]))} ${P(r.v[j])}`;
      if (r.c) { const n = r.v.length - 1; s += ` C${P(add(r.v[n], r.o[n]))} ${P(add(r.v[0], r.i[0]))} ${P(r.v[0])} Z`; }
      return s;
    }).join(' ');
  }

  // ----- a shape layer's contents as units: what one Riptide layer can draw -----
  // walking a group: a fill or stroke paints the shapes above it in its group (and in groups above it); shapes next to
  // each other with the same paint are one unit (an icon's pieces); a group whose own transform moves is its own space
  const PAINT = new Set(['fl', 'st', 'gf', 'gs']), GEO = new Set(['sh', 'rc', 'el', 'sr']);
  const LEFT = { mm: 'merged paths', rp: 'repeaters', rd: 'rounded corners', tw: 'twists', pb: 'pucker and bloat', op: 'offset paths', zz: 'zig zags', ms: 'merged shapes' };
  function units(items, f0, notes) {
    const out = [];
    // chain: the groups' transforms from the layer down: [{T, moves}]; paints and trims from outside
    function walk(list, chain, outPaints, outTrim, opMul) {
      const vis = (list || []).filter(it => !it.hd);
      const tr = vis.find(it => it.ty === 'tr'), here = tr ? [...chain, tr] : chain;
      const op = opMul * ((tr?.o && still(tr.o)) ? (valAt(tr.o, f0)?.[0] ?? 100) / 100 : 1);
      if (tr?.o && !still(tr.o)) notes.add('fades of groups inside a layer (kept at their first value)');
      let run = null;
      vis.forEach((it, i) => {
        if (LEFT[it.ty]) notes.add(LEFT[it.ty] + ' left out');
        if (!GEO.has(it.ty) && it.ty !== 'gr') return;
        const below = vis.slice(i + 1), paints = [...below.filter(q => PAINT.has(q.ty)), ...outPaints], trim = below.find(q => q.ty === 'tm') || outTrim;
        if (it.ty === 'gr') { run = null; walk(it.it, here, paints, trim, op); return; }
        const fill = paints.find(q => q.ty === 'fl' || q.ty === 'gf'), stroke = paints.find(q => q.ty === 'st' || q.ty === 'gs');
        if (!fill && !stroke) return;
        if (run && run.fill === fill && run.stroke === stroke && run.trim === trim) { run.geos.push(it); return; }
        out.push(run = { geos: [it], fill, stroke, trim, chain: here, op });
      });
    }
    walk(items, [], [], null, 1);
    return out;
  }

  // ----- keys onto a Riptide layer -----
  const isLin = bz => Math.abs(bz[0] - bz[1]) < EPS && Math.abs(bz[2] - bz[3]) < EPS;
  // KS: [{f, v (a number or a colour), h, bz}] at the source's frames; T: a frame to seconds
  function put(L, prop, ks, T) {
    if (!ks?.length) return;
    if (ks.every(k => JSON.stringify(k.v) === JSON.stringify(ks[0].v))) { L.p[prop] = ks[0].v; return; }
    L.keys[prop] = ks.map((k, i) => {
      const last = i === ks.length - 1, o = { t: r3(T(k.f)), v: typeof k.v === 'number' ? r3(k.v) : k.v, ease: 'linear' };
      if (!last && k.h) o.ease = 'step'; else if (!last && k.bz && !isLin(k.bz)) { o.ease = 'bezier'; o.bz = k.bz.map(r3); }
      return o;
    }).sort((a, b) => a.t - b.t);
    L.p[prop] = L.keys[prop][0].v;
  }
  // one number frame by frame from F0 to F1, the frames on a straight run left out
  function bake(fn, F0, F1) {
    const pts = []; for (let f = Math.floor(F0); f <= Math.ceil(F1); f++) pts.push({ f, v: fn(f) });
    if (pts.length < 2) return pts;
    const keep = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) { const p = keep[keep.length - 1], q = pts[i + 1], m = pts[i], k = (m.f - p.f) / (q.f - p.f);
      if (Math.abs(p.v + (q.v - p.v) * k - m.v) > 1e-3 * Math.max(1, Math.abs(m.v))) keep.push(m); }
    keep.push(pts[pts.length - 1]); return keep;
  }
  // a property's keys (one of its numbers, through MAP), or null when it does not move
  function chan(P, j, map = v => v) { const ks = keysOf(P); if (!ks || still(P)) return null; return ks.map(k => ({ f: k.f, v: map(k.v[j] ?? k.v[0]), h: k.h, bz: k.bz })); }

  // ===== building =====
  async function build(d, { at = 0, name = 'Lottie' } = {}) {
    if (!isLottie(d)) throw new Error('that is not a Lottie file (it needs w, h, fr and layers)');
    const notes = new Set(), skipped = [], fr = +d.fr, ip0 = +d.ip || 0, op0 = +d.op || ip0 + fr * 3;
    const assets = new Map((d.assets || []).map(a => [String(a.id), a]));
    const fonts = new Map((d.fonts?.list || []).map(f => [f.fName, f]));
    const made = [];
    const empty = !S.layers.length, dur = (op0 - ip0) / fr;
    if (empty) { resizeComp(+d.w, +d.h, 'keep'); S.dur = Math.max(1, r3(dur)); }
    else S.dur = Math.max(S.dur, r3(at + dur));
    if (Math.abs(fr - FPS) > .01) notes.add(`its ${r3(fr)} frames a second (this project plays at ${typeof Rates !== 'undefined' ? Rates.name() : FPS}; every key keeps its time)`);
    // into a project with layers already: everything follows one leader in the middle of the canvas, sized to fit
    let root = null;
    if (!empty) {
      const k = Math.min(1, S.w / d.w, S.h / d.h);
      root = makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: 2, h: 2, opacity: 0, strokeWidth: 0, radius: 0, scale: r3(k) }, name);
      root.in = at; made.push(root);
    }
    const seconds = f => at + (f - ip0) / fr;

    // one composition's layers. ctx: T (its frames to seconds), F (its frames to the top's, for timing), lead (the
    // leader they follow, or none), ref (the point in their space that leader stands for), win ([in, out] seconds)
    async function comp(layers, ctx, depth) {
      if (depth > 8) { notes.add('compositions nested more than 8 deep'); return; }
      const byInd = new Map(layers.filter(X => X.ind != null).map(X => [X.ind, X]));
      const kids = new Set(layers.filter(X => X.parent != null).map(X => X.parent));
      const plans = new Map(), links = [];   // links: [a Riptide layer, the leader it follows, or the file's parent layer]
      // ---- plan: what each layer becomes ----
      for (const X of layers) {
        const f0 = X.ip ?? ip0, ty = X.ty, plan = { X, us: [], lead: null, ref: [0, 0], mattes: X.tt };
        if (X.hd) { plans.set(X, null); continue; }
        if (ty === 6 || ty === 13 || ty === 15) { skipped.push([X.nm || 'layer', ty === 6 ? 'sound' : ty === 13 ? 'a 3D camera' : 'data']); plans.set(X, null); continue; }
        if (X.masksProperties?.length) notes.add('masks on layers');
        if (X.ef?.length) notes.add('effects');
        if (X.ddd) notes.add('3D layers (drawn flat)');
        if (X.tm) notes.add('time remapping of nested compositions');
        if (JSON.stringify(X.ks || {}).includes('"x":"')) notes.add('expressions');
        if (ty === 4) {
          // a Riptide line's ends: written as shapes of their own, with their kinds in the layer's class; read back as ends
          const em = /^riptide-ends-([a-z]*)-([a-z]*)-([\d.]+)$/.exec(String(X.cl || '')), ends = em ? { endStart: em[1], endEnd: em[2], endSize: +em[3] } : null;
          for (const u of units(ends ? (X.shapes || []).filter(q => q.mn !== 'riptide.end') : X.shapes, f0, notes)) { if (ends) u.ends = ends;
            // its own space: the innermost group whose transform moves, and the still groups outside and inside it
            let mi = -1; u.chain.forEach((T, i) => { if (trMoves(T)) mi = i; });
            const inner = u.chain.slice(mi + 1).reduce((m, T) => mul(m, trAt(T, f0)), ID);
            const runs = moved(u.geos.flatMap(g => runsOf(g, f0, notes)), inner);
            let box = boxOf(runs); if (!box) continue;
            // outlines that change shape: the shape at each of their keys, all in one box
            const shk = u.geos.filter(g => g.ty === 'sh' && isAnim(g.ks)), times = [...new Set(shk.flatMap(g => shapeKeys(g.ks).map(k => k.f)))].sort((a, b) => a - b);
            let morph = null;
            if (times.length > 1) {
              morph = times.map(f => { const k = shapeKeys(shk[0].ks).find(q => q.f === f); return { f, runs: moved(u.geos.flatMap(g => runsOf(g, f, notes)), inner), h: !!k?.h, bz: k?.bz || null }; });
              const bs = morph.map(m => boxOf(m.runs)).filter(Boolean), x0 = Math.min(...bs.map(q => q.x0)), y0 = Math.min(...bs.map(q => q.y0)), x1 = Math.max(...bs.map(q => q.x1)), y1 = Math.max(...bs.map(q => q.y1));
              // the box of the first shape stays the layer's middle; the others may reach outside it
              box = { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
            }
            const single = u.geos.length === 1 && (u.geos[0].ty === 'rc' || u.geos[0].ty === 'el') && Math.abs(inner[1]) < EPS && Math.abs(inner[2]) < EPS && !u.trim && u.stroke?.ty !== 'gs';
            plan.us.push({ ...u, mi, inner, runs, box, single: single && !morph, morph });
          }
          if (!plan.us.length && !kids.has(X.ind)) { skipped.push([X.nm || 'shape layer', 'nothing it draws']); plans.set(X, null); continue; }
        } else if (ty === 1) plan.us.push({ solid: true, box: { x0: 0, y0: 0, w: +X.sw, h: +X.sh, cx: X.sw / 2, cy: X.sh / 2 }, op: 1, mi: -1, chain: [] });
        else if (ty === 2) { const a = assets.get(String(X.refId)); if (a) plan.us.push({ pic: a, box: { x0: 0, y0: 0, w: +a.w, h: +a.h, cx: a.w / 2, cy: a.h / 2 }, op: 1, mi: -1, chain: [] }); }
        else if (ty === 5) {
          const doc = X.t?.d?.k?.[0]?.s; if (doc) {
            if ((X.t?.d?.k?.length || 0) > 1) notes.add('text that changes its words (kept as it first shows)');
            if (X.t?.a?.length) notes.add('text animators');
            const fnt = fonts.get(doc.f), size = +doc.s || 40, lines = String(doc.t ?? '').split(/\r|\n|\u0003/), lh = +doc.lh || size * 1.2;
            const c = document.createElement('canvas').getContext('2d'); c.font = `${/bold/i.test(fnt?.fStyle || '') ? 700 : 400} ${size}px ${fnt?.fFamily || 'sans-serif'}`;
            const W = Math.max(...lines.map(l => c.measureText(l).width)), j = +doc.j || 0;
            // the format puts the first line's baseline at the layer's 0, 0, left, right or centre of it
            plan.us.push({ text: doc, fnt, lines, lh, W, box: { x0: 0, y0: 0, w: W, h: lh * lines.length, cx: j === 1 ? -W / 2 : j === 2 ? 0 : W / 2, cy: -size * .35 + (lines.length - 1) * lh / 2 }, op: 1, mi: -1, chain: [] });
          }
        }
        const T = X.ks || {}, a0 = valAt(T.a, f0) || [0, 0], u = plan.us[0];
        const off = u ? [u.box.cx - a0[0], u.box.cy - a0[1]] : [0, 0], turns = !still(T.r ?? T.rz) || !still(T.s);
        // one Riptide layer carries the layer's own move when it draws one thing that does not move inside it, and turns
        // round its middle (or does not turn or size at all)
        plan.direct = plan.us.length === 1 && u.mi < 0 && ty !== 0 && ty !== 3 && (Math.hypot(...off) < .5 || !turns);
        plan.ref = plan.direct ? [u.box.cx, u.box.cy] : a0;
        if (!still(T.a)) notes.add('anchor points that move (kept at their first place)');
        plans.set(X, plan);
      }
      // ---- make: bottom first, so the stack matches ----
      for (const X of [...layers].reverse()) {
        const plan = plans.get(X); if (!plan) continue;
        const T = X.ks || {}, f0 = X.ip ?? ip0, F0 = X.ip ?? ip0, F1 = X.op ?? op0;
        const P = X.parent != null ? plans.get(byInd.get(X.parent)) : null;
        if (X.parent != null && !P) notes.add('parents that are hidden or left out');
        const ref = P ? P.ref : ctx.ref, win = [Math.max(ctx.win[0], ctx.T(X.ip ?? ip0)), Math.min(ctx.win[1], ctx.T(X.op ?? op0))];
        const nm = X.nm || 'Layer';
        // where the layer's (own) things go: position, turn, size, fade
        const p = T.p?.s ? null : T.p, pk = keysOf(p);
        const posAt = (f, c) => { const m = trAt(T, f), q = ap(m, c); return [q[0] - ref[0], q[1] - ref[1]]; };
        const moveKeys = (L, c, rot0 = 0) => {
          const a0 = valAt(T.a, f0) || [0, 0], s0 = valAt(T.s, f0) || [100, 100], r0 = (valAt(T.r ?? T.rz, f0)?.[0] || 0) * Math.PI / 180;
          const d = [(c[0] - a0[0]) * s0[0] / 100, (c[1] - a0[1]) * (s0[1] ?? s0[0]) / 100], off = [d[0] * Math.cos(r0) - d[1] * Math.sin(r0) - ref[0], d[0] * Math.sin(r0) + d[1] * Math.cos(r0) - ref[1]];
          // the point stays the same distance from the anchor: the move's own keys, shifted
          const turns = (!still(T.r ?? T.rz) || !still(T.s) || !still(T.a)) && Math.hypot(c[0] - a0[0], c[1] - a0[1]) >= .5;
          if (!turns && T.p?.s) { put(L, 'x', chan(T.p.x, 0, v => v + off[0]) || [{ f: f0, v: (valAt(T.p.x, f0)?.[0] || 0) + off[0] }], ctx.T); put(L, 'y', chan(T.p.y, 0, v => v + off[1]) || [{ f: f0, v: (valAt(T.p.y, f0)?.[0] || 0) + off[1] }], ctx.T); }
          else if (!turns && !curved(pk)) { const q = valAt(p, f0) || [0, 0]; put(L, 'x', chan(p, 0, v => v + off[0]) || [{ f: f0, v: q[0] + off[0] }], ctx.T); put(L, 'y', chan(p, 1, v => v + off[1]) || [{ f: f0, v: q[1] + off[1] }], ctx.T); }
          else { put(L, 'x', bake(f => posAt(f, c)[0], F0, F1), ctx.T); put(L, 'y', bake(f => posAt(f, c)[1], F0, F1), ctx.T); }
          const R = T.r ?? T.rz; put(L, 'rotation', chan(R, 0, v => v + rot0) || [{ f: f0, v: (valAt(R, f0)?.[0] || 0) + rot0 }], ctx.T);
          const S0 = still(T.s) ? null : keysOf(T.s), uni = S0 ? S0.every(k => Math.abs(k.v[0] - (k.v[1] ?? k.v[0])) < EPS) : Math.abs((s0[0] ?? 100) - (s0[1] ?? s0[0] ?? 100)) < EPS;
          if (uni) put(L, 'scale', chan(T.s, 0, v => v / 100) || [{ f: f0, v: (s0[0] ?? 100) / 100 }], ctx.T);
          else { put(L, 'sx', chan(T.s, 0, v => v / 100) || [{ f: f0, v: (s0[0] ?? 100) / 100 }], ctx.T); put(L, 'sy', chan(T.s, 1, v => v / 100) || [{ f: f0, v: (s0[1] ?? 100) / 100 }], ctx.T); }
        };
        const fade = (L, k) => put(L, 'opacity', chan(T.o, 0, v => Math.max(0, Math.min(1, v / 100 * k))) || [{ f: f0, v: Math.max(0, Math.min(1, (valAt(T.o, f0)?.[0] ?? 100) / 100 * k)) }], ctx.T);
        const timed = L => { L.in = r3(Math.max(0, win[0])); L.out = r3(Math.max(win[0], win[1])); };
        // the leader everything of this layer follows, when it has one
        let lead = null;
        if (!plan.direct) {
          lead = makeLayer('rect', { w: 2, h: 2, opacity: 0, strokeWidth: 0, radius: 0 }, `${nm} (leader)`);
          moveKeys(lead, valAt(T.a, f0) || [0, 0]); lead.in = r3(Math.max(0, ctx.win[0])); lead.out = r3(ctx.win[1]); made.push(lead);
          links.push([lead, P ? null : ctx.lead, X.parent != null && P ? byInd.get(X.parent) : null]);
        }
        plan.made = lead;
        const mine = [];
        for (const u of [...plan.us].reverse()) {
          const L = await unit(u, X, plan, nm, f0, F0, F1, ctx, notes);
          if (!L) continue;
          mine.push(L); made.push(L); timed(L);
          if (plan.direct) {
            const rot0 = u.single ? angleOf(u.inner || ID) : 0;
            moveKeys(L, [u.box.cx, u.box.cy], rot0); fade(L, u.op);
            links.push([L, P ? null : ctx.lead, X.parent != null && P ? byInd.get(X.parent) : null]);
            plan.made = L;
          } else {
            // the unit's place in the layer, from the leader (which stands at the anchor)
            const a0 = valAt(T.a, f0) || [0, 0];
            if (u.mi < 0) { L.p.x = r3(u.box.cx - a0[0]); L.p.y = r3(u.box.cy - a0[1]); L.p.rotation = r3(u.single ? angleOf(u.inner) : 0); L.p.scale = 1; }
            else {
              // inside a group that moves: frame by frame, from the groups' maps
              const outer = f => u.chain.slice(0, u.mi + 1).reduce((m, Tg) => mul(m, trAt(Tg, f)), ID), c = [u.box.cx, u.box.cy];
              put(L, 'x', bake(f => ap(outer(f), c)[0] - a0[0], F0, F1), ctx.T); put(L, 'y', bake(f => ap(outer(f), c)[1] - a0[1], F0, F1), ctx.T);
              put(L, 'rotation', bake(f => angleOf(outer(f)) + (u.single ? angleOf(u.inner) : 0), F0, F1), ctx.T);
              put(L, 'sx', bake(f => scalesOf(outer(f))[0], F0, F1), ctx.T); put(L, 'sy', bake(f => scalesOf(outer(f))[1], F0, F1), ctx.T);
            }
            fade(L, u.op); links.push([L, lead, null]);
          }
        }
        // a track matte: this layer is cut by the one above it in the file
        if (X.tt && mine.length === 1) plan.matteTarget = mine[0];
        else if (X.tt) notes.add('track mattes on layers made of several pieces');
        plan.mine = mine; if (lead) plan.mine.push(lead);
        if (X.td && plan.direct && mine.length === 1) plan.matteSource = mine[0];
        // a nested composition: its layers follow this one's leader, shifted to its start
        if (X.ty === 0) {
          const A = assets.get(String(X.refId));
          if (!A?.layers) skipped.push([nm, 'a nested composition that is not in the file']);
          else { const st = +X.st || 0, sr = +X.sr || 1;
            if (!still(T.o) || (valAt(T.o, f0)?.[0] ?? 100) < 100) notes.add('fades of nested compositions');
            await comp(A.layers, { T: f => ctx.T(st + f * sr), lead, ref: valAt(T.a, f0) || [0, 0], win }, depth + 1); notes.add('nested compositions (their edges do not cut what is in them)'); }
        }
      }
      // links: to the parent's leader or layer, or to the composition's leader
      for (const [L, lead0, PX] of links.splice(0)) { const lead = PX ? plans.get(PX)?.made : lead0; if (lead) L.p.link = lead.id; }
      // mattes: the target takes the matte; the matte's layer must sit right above it
      const used = new Set();
      for (const X of layers) {
        const pl = plans.get(X); if (!pl?.matteTarget) continue;
        const above = layers[layers.indexOf(X) - 1], src = above && plans.get(above)?.matteSource;
        if (!src) { notes.add('track mattes whose matte layer is made of several pieces'); continue; }
        pl.matteTarget.p.matte = { 1: 'alpha', 2: 'alphainv', 3: 'luma', 4: 'lumainv' }[X.tt] || 'alpha';
        S.layers.splice(S.layers.indexOf(src), 1); S.layers.splice(S.layers.indexOf(pl.matteTarget) + 1, 0, src); used.add(above);
      }
      // a matte's own layer is never drawn, even when the matte could not be made
      for (const X of layers) if (X.td && !used.has(X)) for (const L of plans.get(X)?.mine || []) L.hidden = true;
    }
    await comp(d.layers, { T: seconds, lead: root, ref: root ? [d.w / 2, d.h / 2] : [0, 0], win: [at, at + dur] }, 0);
    return { made, notes: [...notes], skipped, root, size: [d.w, d.h], duration: r3(dur), fps: fr };
  }

  // one unit as a Riptide layer, at its middle (its place and move are put on by the caller)
  async function unit(u, X, plan, nm, f0, F0, F1, ctx, notes) {
    const T = ctx.T, b = u.box;
    if (u.solid) return makeLayer('rect', { w: b.w, h: b.h, fill: X.sc || '#000000', strokeWidth: 0, radius: 0 }, nm);
    if (u.pic) { const id = await picOfAsset(u.pic); if (!id) { notes.add('pictures that are not inside the file'); return null; }
      return makeLayer('image', { asset: id, w: b.w, h: b.h, radius: 0, strokeWidth: 0 }, nm); }
    if (u.text) {
      const d = u.text, j = +d.j || 0;
      return makeLayer('text', { text: u.lines.join('\n'), size: +d.s || 40, fill: hexOf(d.fc), weight: /bold/i.test(u.fnt?.fStyle || '') ? 700 : 400, italic: /italic/i.test(u.fnt?.fStyle || ''),
        align: j === 1 ? 'right' : j === 2 ? 'center' : 'left', lineh: Math.round(u.lh / (+d.s || 40) * 100), spacing: r3((+d.tr || 0) / 1000 * (+d.s || 40)), ...(u.fnt?.fFamily ? { font: u.fnt.fFamily } : {}) }, nm);
    }
    // shapes: a rectangle or oval stays one, sized by its own keys; anything else is a drawn line
    const g = u.geos[0], L = u.single
      ? makeLayer(g.ty === 'rc' ? 'rect' : 'ellipse', { w: r3(b.w), h: r3(b.h), strokeWidth: 0, radius: 0 }, nm)
      : makeLayer('path', { w: r3(b.w), h: r3(b.h), vb: `0 0 ${r3(b.w)} ${r3(b.h)}`, pathd: pathData(u.runs, b), pfill: !!u.fill, strokeWidth: 0 }, nm);
    if (u.morph) put(L, 'pathd', u.morph.map(m => ({ f: m.f, v: pathData(m.runs, b), h: m.h, bz: m.bz })), T);
    if (u.single) {
      const kx = Math.hypot(u.inner[0], u.inner[1]), ky = Math.hypot(u.inner[2], u.inner[3]);
      put(L, 'w', chan(g.s, 0, v => v * kx), T); put(L, 'h', chan(g.s, 1, v => v * ky), T);
      if (g.ty === 'rc') put(L, 'radius', chan(g.r, 0, v => v * Math.min(kx, ky)) || [{ f: f0, v: (valAt(g.r, f0)?.[0] || 0) * Math.min(kx, ky) }], T);
      if (!still(g.p)) notes.add('rectangles and ovals that move inside their layer (kept at their first place)');
    }
    // the fill: a colour (keyed), or a gradient of two to five colours
    const F = u.fill;
    if (F?.ty === 'fl') { put(L, 'fill', !still(F.c) ? keysOf(F.c).map(k => ({ f: k.f, v: hexOf(k.v), h: k.h, bz: k.bz })) : [{ f: f0, v: hexOf(valAt(F.c, f0)) }], T); if (F.r === 2) L.p.prule = 'evenodd'; u.op *= (valAt(F.o, f0)?.[0] ?? 100) / 100; }
    else if (F?.ty === 'gf') {
      const n = +F.g?.p || 2, ks = valAt(F.g?.k, f0) || [], stops = Array.from({ length: n }, (_, i) => [ks[i * 4], ks[i * 4 + 1], ks[i * 4 + 2], ks[i * 4 + 3]]);
      const s = valAt(F.s, f0) || [0, 0], e = valAt(F.e, f0) || [1, 0], mids = stops.slice(1, -1);
      Object.assign(L.p, { grad: F.t === 2 ? 'radial' : 'linear', fill: hexOf(stops[0].slice(1)), fill2: hexOf(stops[n - 1].slice(1)), gradAngle: r3(Math.atan2(e[1] - s[1], e[0] - s[0]) * 180 / Math.PI),
        ...(mids.length ? { mid1: hexOf(mids[0].slice(1)) } : {}), ...(mids.length > 1 ? { mid2: hexOf(mids[1].slice(1)) } : {}), ...(mids.length > 2 ? { mid3: hexOf(mids[2].slice(1)) } : {}) });
      if (n > 5) notes.add('gradients with more than five colours (five kept)');
      if (!still(F.g?.k) || !still(F.s) || !still(F.e)) notes.add('gradients that change (kept as they start)');
      u.op *= (valAt(F.o, f0)?.[0] ?? 100) / 100;
    } else if (L.type === 'path') L.p.pfill = false;
    // the stroke
    const St = u.stroke;
    if (St) {
      const kx = Math.sqrt(Math.abs(scalesOf(u.inner || ID)[0] * scalesOf(u.inner || ID)[1])) || 1;
      // a gradient line: a line in two colours (strokegrad.js), across at its angle or out from its middle
      if (St.ty === 'gs') { const n = +St.g?.p || 2, ks = valAt(St.g?.k, f0) || [], s0 = valAt(St.s, f0) || [0, 0], e0 = valAt(St.e, f0) || [1, 0];
        Object.assign(L.p, { stroke: hexOf([ks[1], ks[2], ks[3]]), stroke2: hexOf([ks[(n - 1) * 4 + 1], ks[(n - 1) * 4 + 2], ks[(n - 1) * 4 + 3]]), sgrad: St.t === 2 ? 'radial' : 'linear', sgradAngle: r3(Math.atan2(e0[1] - s0[1], e0[0] - s0[0]) * 180 / Math.PI) });
        if (n > 2) notes.add('line gradients of more than two colours (the first and last kept)'); if (!still(St.g?.k) || !still(St.s) || !still(St.e)) notes.add('gradients that change (kept as they start)'); }
      else put(L, 'stroke', keysOf(St.c) && !still(St.c) ? keysOf(St.c).map(k => ({ f: k.f, v: hexOf(k.v), h: k.h, bz: k.bz })) : [{ f: f0, v: hexOf(valAt(St.c, f0)) }], T);
      put(L, 'strokeWidth', chan(St.w, 0, v => v * kx) || [{ f: f0, v: (valAt(St.w, f0)?.[0] || 0) * kx }], T);
      if (L.type === 'path') { L.p.cap = { 1: 'butt', 2: 'round', 3: 'square' }[St.lc] || 'butt'; L.p.join = { 1: 'miter', 2: 'round', 3: 'bevel' }[St.lj] || 'miter'; }
      // dashes (dashes.js): what is seen of each dash and gap, the round or square ends that reach past them put back
      if (St.d?.length) { const at = q => (valAt(q.v, f0)?.[0] ?? +valAt(q.v, f0) ?? 0) * kx, ds = St.d.filter(q => q.n === 'd' || q.n === 'g').map(at), off = St.d.find(q => q.n === 'o');
        const w = (valAt(St.w, f0)?.[0] || 0) * kx, cap = L.type === 'path' ? L.p.cap || 'round' : 'round', c = cap !== 'butt' ? w : 0, R = v => Math.max(0, r3(v));
        if (ds.length >= 4 && ds[2] < .01) Object.assign(L.p, { dashKind: 'dashdot', dash: R(ds[0] + w), dashGap: R(ds[1] - w) });
        else if (ds.length >= 2 && ds[0] < .01) Object.assign(L.p, { dashKind: 'dot', dashGap: R(ds[1] - w) });
        else if (ds.length >= 2) Object.assign(L.p, { dashKind: 'dash', dash: R(ds[0] + c), dashGap: R(ds[1] - c) });
        else if (ds.length === 1) Object.assign(L.p, { dashKind: 'dash', dash: R(ds[0] + c), dashGap: R(ds[0] - c) });
        if (off) L.p.dashShift = r3(-at(off)); if (ds.length > 4 || (ds.length === 4 && ds[2] >= .01)) notes.add('dash patterns of more than one dash (the first dash kept)');
        if (St.d.some(q => !still(q.v))) notes.add('dashes that change (kept as they start)'); }
      if (!F) u.op *= (valAt(St.o, f0)?.[0] ?? 100) / 100;
    }
    if (u.ends && L.type === 'path') Object.assign(L.p, u.ends);
    // a trim: the line drawing itself on and off
    if (u.trim && L.type === 'path') {
      put(L, 'reveal', chan(u.trim.e, 0, v => Math.max(0, Math.min(1, v / 100))) || [{ f: f0, v: (valAt(u.trim.e, f0)?.[0] ?? 100) / 100 }], T);
      put(L, 'erase', chan(u.trim.s, 0, v => Math.max(0, Math.min(1, v / 100))) || [{ f: f0, v: (valAt(u.trim.s, f0)?.[0] ?? 0) / 100 }], T);
      if (Math.abs(valAt(u.trim.o, f0)?.[0] || 0) > EPS || !still(u.trim.o)) notes.add('trim offsets');
    }
    return L;
  }
  let picOfAsset = null;

  // ----- in the editor and for agents -----
  async function importText(text, { name = 'Lottie', at = 0 } = {}) {
    let d; try { d = JSON.parse(text); } catch { throw new Error('that file is not JSON, so not a Lottie file'); }
    picOfAsset = async a => { const url = a.p?.startsWith?.('data:') ? a.p : null; if (!url) return null;
      const blob = await (await fetch(url)).blob(); const [id] = await addAssets([new File([blob], (a.id || 'picture') + '.' + ((blob.type.split('/')[1] || 'png').split('+')[0]), { type: blob.type })]); return id; };
    commit();
    const r = await build(d, { name, at });
    refresh(true);
    return r;
  }
  const looksLike = f => /\.json$/i.test(f.name) || f.type === 'application/json';
  async function open(file, at = 0) {
    if (/\.lottie$/i.test(file.name)) throw new Error('a .lottie file is a zip: unzip it and bring in the .json inside (in its animations folder)');
    const r = await importText(await file.text(), { name: file.name.replace(/\.json$/i, ''), at });
    const sel0 = r.root || r.made.find(L => !L.p.link) || r.made[0]; if (sel0) setSelection([sel0.id]);
    status(`Brought in ${file.name}: ${r.made.length} layer${r.made.length === 1 ? '' : 's'}, ${r.duration} s${r.notes.length ? `. Not kept: ${r.notes.join('; ')}` : ''}`);
    return r;
  }
  // is a dropped .json a Lottie file (and not something else)?
  async function isLottieFile(f) { if (!looksLike(f) || f.size > 60e6) return false; try { return isLottie(JSON.parse(await f.text())); } catch { return false; } }
  COMMANDS.push({ group: 'File', label: 'Import Lottie animation…', keys: [], run: () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => { const f = inp.files?.[0]; if (f) open(f, time).catch(e => UI.alert('Could not bring in ' + f.name, e.message)); }; inp.click(); } });
  LIVE.ops.import_lottie = async a => {
    const text = a?.text ?? (a?.json != null ? (typeof a.json === 'string' ? a.json : JSON.stringify(a.json)) : null);
    if (text == null) throw new Error('give the Lottie file as text (or json)');
    const r = await importText(text, { name: a.name || 'Lottie', at: +a.at || 0 });
    return { ok: true, message: `brought in ${r.made.length} layers, ${r.duration} s at ${r.size.join('×')}`, layers: r.made.length, leader: r.root?.name ?? null,
      duration: r.duration, size: r.size, fps: r.fps, not_kept: r.notes, skipped: r.skipped.map(([n, why]) => `${n}: ${why}`) };
  };
  return { importText, open, isLottieFile, isLottie, valAt, keysOf };
})();
