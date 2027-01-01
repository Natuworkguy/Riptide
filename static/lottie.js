// ---------- Lottie: the animation as the small JSON file that apps and web pages play ----------
// Export as Lottie writes the composition as a Lottie file (the format app and web developers drop in and play with
// the standard players): shapes stay shapes (rectangles, ellipses, stars, polygons and drawn lines, their fills and
// strokes), a line drawing itself on is a trim, pictures are put inside the file, and text and other layers that
// are not plain shapes go in as pictures of themselves. Every move, turn, size, fade and colour keeps its keyframes
// and eases; an ease the format has no curve for (elastic, bounce), and anything worked out by a formula, physics or
// a path, is written frame by frame. Groups are parents. What the format cannot carry (video, 3D, effects, grades,
// masks) is left out and listed in the answer. Agents use export_lottie.
const Lottie = (() => {
  const r3 = v => Math.round(v * 1000) / 1000, EPS = 1e-6;
  const colorOf = c => { const h = typeof resolveColor === 'function' ? resolveColor(c) : c;
    return /^#[0-9a-f]{6}$/i.test(h || '') ? [...hex(h).map(v => r3(v / 255)), 1] : [0, 0, 0, 1]; };
  const keyed = (L, k) => (L.keys[k]?.length || 0) > 1 && L.keys[k].some(q => JSON.stringify(q.v) !== JSON.stringify(L.keys[k][0].v));
  const fr = t => r3(t * FPS);

  // ----- animated values -----
  // what the format eases with: the handles of a key's ease, or null where it has none (then frame by frame)
  const handles = k => k.ease === 'bezier' && k.bz ? k.bz : k.ease === 'linear' ? [0, 0, 1, 1] : BEZ_OF[k.ease || 'easeInOut'] || null;
  const arr = v => Array.isArray(v) ? v : [v];
  // one property over the layer's life. FN gives the value from the layer's state at a time; DEPS are the props it is
  // made from. One keyed prop and nothing else moving it: its keys, eased. Otherwise, every frame where it moves.
  function value(L, fn, deps, ctx, direct) {
    const t0 = lin(L), t1 = lout(L), st = t => fn(ctx.state(L, t), t);
    const moving = deps.filter(k => keyed(L, k) || ctx.driven(L, k));
    if (!moving.length) return { a: 0, k: st(t0) };
    if (direct && moving.length === 1 && deps.length === 1 && !ctx.driven(L, moving[0])) {
      const ks = L.keys[moving[0]], out = [];
      for (let i = 0; i < ks.length; i++) {
        const k = ks[i], v = arr(direct(k.v)), nx = ks[i + 1];
        if (!nx) { out.push({ t: fr(k.t), s: v }); break; }
        if (k.ease === 'step') { out.push({ t: fr(k.t), s: v, h: 1 }); continue; }
        const h = handles(k);
        if (h) { out.push({ t: fr(k.t), s: v, o: { x: [h[0]], y: [h[1]] }, i: { x: [h[2]], y: [h[3]] } }); continue; }
        // an ease with no curve in the format: written a frame at a time between these two keys
        for (let f = Math.round(k.t * FPS); f < Math.round(nx.t * FPS); f++) out.push({ t: f, s: arr(direct(val(L, moving[0], f / FPS))), o: { x: [0], y: [0] }, i: { x: [1], y: [1] } });
      }
      return out.length > 1 ? { a: 1, k: out } : { a: 0, k: out[0]?.s ?? st(t0) };
    }
    // frame by frame over the stretch where it moves, straight lines between frames, the frames on a straight run left out
    const times = moving.flatMap(k => ctx.driven(L, k) ? [t0, t1] : L.keys[k].map(q => q.t));
    const a = Math.max(t0, Math.min(...times)), b = Math.min(t1, Math.max(...times)), F0 = Math.floor(a * FPS), F1 = Math.ceil(b * FPS);
    const pts = []; for (let f = F0; f <= F1; f++) pts.push([f, arr(st(Math.min(t1, Math.max(t0, f / FPS))))]);
    const keep = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const p = keep[keep.length - 1], q = pts[i + 1], m = pts[i], k = (m[0] - p[0]) / (q[0] - p[0]);
      if (m[1].some((v, j) => Math.abs(p[1][j] + (q[1][j] - p[1][j]) * k - v) > 1e-3 * Math.max(1, Math.abs(v)))) keep.push(m);
    }
    if (pts.length > 1) keep.push(pts[pts.length - 1]);
    if (keep.length < 2) return { a: 0, k: st(t0) };
    return { a: 1, k: keep.map(([f, v], i) => i < keep.length - 1 ? { t: f, s: v, o: { x: [0], y: [0] }, i: { x: [1], y: [1] } } : { t: f, s: v }) };
  }
  const plain = v => ({ a: 0, k: v });
  // A dashed rectangle or oval goes in as the outline the editor traces, from the same starting point and the same way
  // round, so its dashes fall where they do in the editor (the format's own rectangle and oval start elsewhere). One
  // whose size changes keeps the format's own shape.
  const dashedAsDrawn = (L, o) => typeof Dashes !== 'undefined' && Dashes.on(o) && !['w', 'h', 'radius'].some(k => keyed(L, k));
  const K = .5522847498;
  function rectSh(o) {
    const w = Math.abs(o.w), h = Math.abs(o.h);
    // corners rounded one by one (corners.js): each corner its own curve, two points each from the top left round,
    // so a keyed corner keeps the same points from start to end
    if (typeof Corners !== 'undefined' && Corners.on(o)) { const x = w / 2, y = h / 2, [a, b, c, d] = Corners.each(Corners.of(o, w, h)), V = [], I = [], O = [], z2 = [0, 0];
      const pt = (p, i = z2, o2 = z2) => { V.push(p.map(r3)); I.push(i.map(r3)); O.push(o2.map(r3)); };
      pt([-x, -y + a], z2, [0, -K * a]); pt([-x + a, -y], [-K * a, 0]);
      pt([x - b, -y], z2, [K * b, 0]); pt([x, -y + b], [0, -K * b]);
      pt([x, y - c], z2, [0, K * c]); pt([x - c, y], [K * c, 0]);
      pt([-x + d, y], z2, [-K * d, 0]); pt([-x, y - d], [0, K * d]);
      return { c: true, v: V, i: I, o: O }; }
    const r = Math.max(0, Math.min(+o.radius || 0, w / 2, h / 2)), x = w / 2, y = h / 2, k = K * r, z = [0, 0];
    if (r < EPS) return { c: true, v: [[-x, -y], [x, -y], [x, y], [-x, y]].map(p => p.map(r3)), i: [z, z, z, z], o: [z, z, z, z] };
    const v = [[-x + r, -y], [x - r, -y], [x, -y + r], [x, y - r], [x - r, y], [-x + r, y], [-x, y - r], [-x, -y + r]];
    const i = [[-k, 0], z, [0, -k], z, [k, 0], z, [0, k], z], out = [z, [k, 0], z, [0, k], z, [-k, 0], z, [0, -k]];
    return { c: true, v: v.map(p => p.map(r3)), i: i.map(p => p.map(r3)), o: out.map(p => p.map(r3)) };
  }
  function ovalSh(o) {
    const a = Math.abs(o.w) / 2, b = Math.abs(o.h) / 2, ka = K * a, kb = K * b;
    return { c: true, v: [[a, 0], [0, b], [-a, 0], [0, -b]].map(p => p.map(r3)), i: [[0, -kb], [ka, 0], [0, kb], [-ka, 0]].map(p => p.map(r3)), o: [[0, kb], [-ka, 0], [0, -kb], [ka, 0]].map(p => p.map(r3)) };
  }

  // ----- a drawn line's path, as the format's points with their handles -----
  function svgShapes(d, map) {
    const tok = String(d).match(/[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
    const out = []; let cur = null, i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lc = null, lq = null;
    const num = () => +tok[i++];
    const start = (px, py) => { cur = { v: [[px, py]], i: [[0, 0]], o: [[0, 0]], c: false }; out.push(cur); };
    const line = (px, py) => { cur.v.push([px, py]); cur.i.push([0, 0]); cur.o.push([0, 0]); };
    const cubic = (c1, c2, p) => { const n = cur.v.length - 1, a = cur.v[n]; cur.o[n] = [c1[0] - a[0], c1[1] - a[1]]; cur.v.push(p); cur.i.push([c2[0] - p[0], c2[1] - p[1]]); cur.o.push([0, 0]); };
    // an arc, as cubic pieces of a quarter turn or less
    function arc(rx, ry, rot, large, sweep, px, py) {
      if (!rx || !ry) return line(px, py);
      const ph = rot * Math.PI / 180, cp = Math.cos(ph), sp = Math.sin(ph), dx = (x - px) / 2, dy = (y - py) / 2;
      const x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy; rx = Math.abs(rx); ry = Math.abs(ry);
      const lam = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
      const sgn = large === sweep ? -1 : 1, num2 = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
      const co = sgn * Math.sqrt(Math.max(0, num2 / den)), cx1 = co * rx * y1 / ry, cy1 = -co * ry * x1 / rx;
      const cx = cp * cx1 - sp * cy1 + (x + px) / 2, cy = sp * cx1 + cp * cy1 + (y + py) / 2;
      const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
      let t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry), dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
      if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
      const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2))), d = dt / n, k = 4 / 3 * Math.tan(d / 4);
      const at = a => [cx + rx * Math.cos(a) * cp - ry * Math.sin(a) * sp, cy + rx * Math.cos(a) * sp + ry * Math.sin(a) * cp];
      const dv = a => [-rx * Math.sin(a) * cp - ry * Math.cos(a) * sp, -rx * Math.sin(a) * sp + ry * Math.cos(a) * cp];
      for (let j = 0; j < n; j++) { const a0 = t1 + j * d, a1 = a0 + d, p0 = at(a0), p1 = at(a1), d0 = dv(a0), d1 = dv(a1);
        cubic([p0[0] + k * d0[0], p0[1] + k * d0[1]], [p1[0] - k * d1[0], p1[1] - k * d1[1]], p1); }
    }
    while (i < tok.length) {
      if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === 'Z') { if (cur) { cur.c = true; const n = cur.v.length - 1;
          if (n > 0 && Math.hypot(cur.v[n][0] - cur.v[0][0], cur.v[n][1] - cur.v[0][1]) < 1e-6) { cur.i[0] = cur.i[n]; cur.v.pop(); cur.i.pop(); cur.o.pop(); } }
        x = sx; y = sy; lc = lq = null; cur = null; continue; }
      if (C === 'M') { x = ox + num(); y = oy + num(); sx = x; sy = y; start(x, y); cmd = rel ? 'l' : 'L'; lc = lq = null; continue; }
      if (!cur) start(x, y);
      if (C === 'L') { x = ox + num(); y = oy + num(); line(x, y); lc = lq = null; }
      else if (C === 'H') { x = ox + num(); line(x, y); lc = lq = null; }
      else if (C === 'V') { y = oy + num(); line(x, y); lc = lq = null; }
      else if (C === 'C') { const c1 = [ox + num(), oy + num()], c2 = [ox + num(), oy + num()], p = [ox + num(), oy + num()]; cubic(c1, c2, p); x = p[0]; y = p[1]; lc = c2; lq = null; }
      else if (C === 'S') { const c1 = lc ? [2 * x - lc[0], 2 * y - lc[1]] : [x, y], c2 = [ox + num(), oy + num()], p = [ox + num(), oy + num()]; cubic(c1, c2, p); x = p[0]; y = p[1]; lc = c2; lq = null; }
      else if (C === 'Q' || C === 'T') {
        const q = C === 'Q' ? [ox + num(), oy + num()] : lq ? [2 * x - lq[0], 2 * y - lq[1]] : [x, y], p = [ox + num(), oy + num()];
        cubic([x + 2 / 3 * (q[0] - x), y + 2 / 3 * (q[1] - y)], [p[0] + 2 / 3 * (q[0] - p[0]), p[1] + 2 / 3 * (q[1] - p[1])], p); x = p[0]; y = p[1]; lq = q; lc = null;
      } else if (C === 'A') { const rx = num(), ry = num(), rot = num(), la = num(), sw = num(), p = [ox + num(), oy + num()]; arc(rx, ry, rot, !!la, !!sw, p[0], p[1]); x = p[0]; y = p[1]; lc = lq = null; }
      else i++;
    }
    // into the layer's own units: points through MAP, handles scaled with it
    return out.filter(s => s.v.length > 1).map(s => {
      const v = s.v.map(p => map(p)), sc = map([1, 1]), z = map([0, 0]), kx = sc[0] - z[0], ky = sc[1] - z[1];
      return { v: v.map(p => p.map(r3)), i: s.i.map(([a, b]) => [r3(a * kx), r3(b * ky)]), o: s.o.map(([a, b]) => [r3(a * kx), r3(b * ky)]), c: s.c };
    });
  }
  // a star's or polygon's points, as Riptide draws them: round an ellipse W by H, the first at the top
  function polyShape(L, o) {
    const n = Math.max(3, Math.round(o.points)), star = L.type === 'star', m = star ? n * 2 : n, v = [];
    for (let i = 0; i < m; i++) { const a = i * 2 * Math.PI / m - Math.PI / 2, r = star && i % 2 ? .45 : 1; v.push([r3(Math.cos(a) * o.w / 2 * r), r3(Math.sin(a) * o.h / 2 * r)]); }
    return { v, i: v.map(() => [0, 0]), o: v.map(() => [0, 0]), c: true };
  }

  // ----- a layer drawn as a picture of itself, its middle at its middle -----
  function picture(L, t, k = 2) {
    const o = state(L, t), b = bounds(L, t), pad = Math.ceil((o.strokeWidth || 0) + 4);
    const w = Math.max(1, Math.ceil(Math.abs(b.w) + pad * 2)), h = Math.max(1, Math.ceil(Math.abs(b.h) + pad * 2));
    const c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, w * k / 2, h * k / 2);
    drawContent(g, L, { ...o, opacity: 1 }, t);
    return { url: c.toDataURL('image/png'), w: c.width, h: c.height, k };
  }

  const SHAPES = new Set(['rect', 'ellipse', 'star', 'polygon', 'path']);
  const PICTURES = new Set(['image', 'text', 'blob', 'arc', 'wave', 'figure', 'speedlines', 'swf']);
  const NOT = { video: 'video clips', world: '3D worlds', model: '3D models', camera: 'cameras', adjust: 'adjustment layers', audio: 'sound' };

  // ----- the whole file -----
  async function build({ transparent = false } = {}) {
    if (typeof Fonts !== 'undefined') await Fonts.ready?.(S.layers);
    const assets = [], layers = [], notes = new Set(), skipped = [], ind = new Map();
    // the frames where a prop's own keys don't give what is shown (a formula, physics, a path, tracking)
    const driftCache = new Map();
    const ctx = {
      state: (L, t) => state(L, t),
      driven(L, k) {
        const key = L.id + ':' + k; if (driftCache.has(key)) return driftCache.get(key);
        let d = false; const a = lin(L), b = lout(L);
        if (typeof (L.p[k] ?? 0) === 'number') for (let f = Math.floor(a * FPS); f <= Math.ceil(b * FPS) && !d; f += 2) {
          const t = Math.min(b, Math.max(a, f / FPS)), s = +state(L, t)[k], v = +val(L, k, t);
          if (Number.isFinite(s) && Number.isFinite(v) && Math.abs(s - v) > 1e-3 * Math.max(1, Math.abs(v))) d = true;
        }
        driftCache.set(key, d); return d;
      },
    };
    let n = 0; for (const L of S.layers) ind.set(L.id, ++n);
    const groupOfL = L => L.parent != null ? S.layers.find(g => g.id === L.parent) : null;
    // a layer's fade with its groups' fades in it (the format's parents pass on moves, not fades)
    const fades = L => { const out = []; for (let G = groupOfL(L); G; G = groupOfL(G)) out.push(G); return out; };
    for (const L of [...S.layers].reverse()) {
      if (L.hidden) continue;
      const G = groupOfL(L);
      if (G && typeof timedGroup === 'function' && timedGroup(G)) { skipped.push([L.name, 'in a group with its own time']); continue; }
      const base = { ddd: 0, ind: ind.get(L.id), nm: L.name, sr: 1, ao: 0, ip: fr(lin(L)), op: fr(lout(L)), st: 0, bm: 0 };
      if (G) base.parent = ind.get(G.id);
      if (L.type === 'group') {
        // a group: a parent with no picture, its box's move, turn and size passed on to its layers
        layers.push({ ...base, ty: 3, ks: {
          o: plain(100), a: plain([r3(L.p.ax || 0), r3(L.p.ay || 0), 0]),
          p: value(L, o => [r3(o.x), r3(o.y), 0], ['x', 'y'], ctx),
          r: value(L, o => r3(o.rotation), ['rotation'], ctx, v => r3(v)),
          s: value(L, (o, t) => { const g = groupScale(L, t); return [r3(g.kx * 100), r3(g.ky * 100), 100]; }, ['scale', 'sx', 'sy', 'w', 'h'], ctx),
        } });
        if (L.p.frame) notes.add('frame boxes (their fill and clipping)');
        continue;
      }
      if (NOT[L.type]) { skipped.push([L.name, NOT[L.type]]); continue; }
      const fadeDeps = ['opacity'], ups = fades(L);
      const opacity = ups.some(X => keyed(X, 'opacity'))
        ? value(L, (o, t) => r3(o.opacity * ups.reduce((m, X) => m * state(X, t).opacity, 1) * 100), ['opacity'], { ...ctx, driven: () => true })
        : value(L, o => r3(o.opacity * ups.reduce((m, X) => m * X.p.opacity, 1) * 100), fadeDeps, ctx, v => r3(v * ups.reduce((m, X) => m * X.p.opacity, 1) * 100));
      const ks = {
        o: opacity,
        r: value(L, o => r3(o.rotation), ['rotation'], ctx, v => r3(v)),
        p: { s: true, x: value(L, o => r3(o.x), ['x'], ctx, v => r3(v)), y: value(L, o => r3(o.y), ['y'], ctx, v => r3(v)) },
        a: plain([0, 0, 0]),
        s: value(L, o => [r3(o.scale * o.sx * 100), r3(o.scale * o.sy * 100), 100], ['scale', 'sx', 'sy'], ctx,
          keyed(L, 'sx') || keyed(L, 'sy') ? null : v => [r3(v * L.p.sx * 100), r3(v * L.p.sy * 100), 100]),
      };
      // the sx, sy or scale on their own: the generic way, unless only scale moves
      if (keyed(L, 'sx') || keyed(L, 'sy')) ks.s = value(L, o => [r3(o.scale * o.sx * 100), r3(o.scale * o.sy * 100), 100], ['scale', 'sx', 'sy'], ctx);
      const o0 = L.type === 'path' && typeof ArtBrush !== 'undefined' ? ArtBrush.look(L, state(L, lin(L)), lin(L)) : state(L, lin(L));
      if (finishes(L) || Styles.on?.(L) || o0.blur > 0 || o0.shadow > 0) notes.add('effects, grades, masks and styles');
      if (SHAPES.has(L.type)) {
        const it = [], bent = typeof Bend !== 'undefined' && (Bend.on(o0) || Bend.moving(L));
        // outline effects (bend.js): the changed outline itself, as it is at the layer's start
        if (bent && (Bend.moving(L) || ['w', 'h', 'points', 'radius', 'pathd'].some(k => keyed(L, k)))) notes.add('outline effects that change over time (written as they are at the start)');
        if (bent && L.type !== 'path') { for (const sh of svgShapes(Bend.shapeD(L, o0), p => p)) it.push({ ty: 'sh', ks: plain(sh) }); }
        else if (dashedAsDrawn(L, o0) && (L.type === 'rect' || L.type === 'ellipse')) it.push({ ty: 'sh', ks: plain(L.type === 'rect' ? rectSh(o0) : ovalSh(o0)) });
        else if (L.type === 'rect' && typeof Corners !== 'undefined' && Corners.on(o0)) it.push({ ty: 'sh', ks: value(L, o => rectSh(o), ['w', 'h', ...Corners.KEYS], ctx) });
        else if (L.type === 'rect') it.push({ ty: 'rc', d: 1, p: plain([0, 0]), s: value(L, o => [r3(o.w), r3(o.h)], ['w', 'h'], ctx), r: value(L, o => r3(Math.max(0, Math.min(o.radius || 0, Math.abs(o.w) / 2, Math.abs(o.h) / 2))), ['radius', 'w', 'h'], ctx) });
        else if (L.type === 'ellipse') it.push({ ty: 'el', d: 1, p: plain([0, 0]), s: value(L, o => [r3(o.w), r3(o.h)], ['w', 'h'], ctx) });
        else if (L.type === 'star' || L.type === 'polygon') it.push({ ty: 'sh', ks: value(L, o => polyShape(L, o), ['w', 'h', 'points'], ctx) });
        else if (L.type === 'path') {
          // the line in its own drawing's units, inside a group that sizes it to the layer, as Riptide draws it (so a
          // line stretched wider than tall has its stroke stretched the same way)
          const [vx, vy, vw, vh] = viewBox(o0.vb), same = p => p;
          const shapes = svgShapes(bent ? Bend.pathd(o0.pathd, o0, L.id || 1, o0.w / vw, o0.h / vh) : o0.pathd, same);
          if (!shapes.length) { skipped.push([L.name, 'a line with no points']); continue; }
          if (bent) shapes.forEach(sh => it.push({ ty: 'sh', ks: plain(sh) }));
          else if (keyed(L, 'pathd') && typeof Morph !== 'undefined' && !ctx.driven(L, 'pathd')) {
            // a line that changes shape: each stretch between keys as its two ends with the same points, eased as keyed;
            // at a key the next stretch's points take over (the same outline, its points laid out for the next shape)
            const ks = L.keys.pathd, segs = ks.slice(0, -1).map((k, i) => Morph.pair(k.v, ks[i + 1].v)), last = Morph.pieces(ks[ks.length - 1].v);
            const n = Math.max(last.length, ...segs.map(g => g.length)), dot = Morph.point([0, 0]);
            for (let j = 0; j < n; j++) {
              const out = [];
              segs.forEach((g, i) => {
                const k = ks[i], nx = ks[i + 1], [p, q] = g[j] || [dot, dot], h = k.ease === 'step' ? null : handles(k);
                if (k.ease === 'step') out.push({ t: fr(k.t), s: [Morph.lottie(p)], h: 1 });
                else if (h) out.push({ t: fr(k.t), s: [Morph.lottie(p)], o: { x: [h[0]], y: [h[1]] }, i: { x: [h[2]], y: [h[3]] } });
                else for (let f = Math.round(k.t * FPS); f < Math.round(nx.t * FPS); f++)
                  out.push({ t: f, s: [Morph.lottie(Morph.mix(p, q, easeFn(k)((f / FPS - k.t) / ((nx.t - k.t) || 1))))], o: { x: [0], y: [0] }, i: { x: [1], y: [1] } });
                out.push({ t: r3(fr(nx.t) - .01), s: [Morph.lottie(q)], h: 1 });
              });
              out.push({ t: fr(ks[ks.length - 1].t), s: [Morph.lottie(last[j] || dot)] });
              it.push({ ty: 'sh', ks: { a: 1, k: out } });
            }
          } else if (keyed(L, 'pathd')) shapes.forEach((_, j) => it.push({ ty: 'sh', ks: value(L, o => svgShapes(o.pathd, same)[j] || shapes[j], ['pathd'], ctx) }));
          else shapes.forEach(sh => it.push({ ty: 'sh', ks: plain(sh) }));
          if (o0.ink > 0 || o0.marker > 0) notes.add('ink and marker strokes (drawn as plain lines)');
          L._lot = { vx, vy, vw, vh };
        }
        const filled = L.type !== 'path' || o0.pfill, vb = L._lot; delete L._lot;
        // gradients are laid in the group's own units: a drawn line's drawing about its middle, any other shape's box
        // about its middle, as Riptide lays them
        const box = o => vb ? { cx: vb.vx + vb.vw / 2, cy: vb.vy + vb.vh / 2, w: vb.vw, h: vb.vh } : { cx: 0, cy: 0, w: Math.abs(o.w), h: Math.abs(o.h) };
        const fillGrad = (o0.grad === 'linear' || o0.grad === 'radial') && isColor(resolveColor(o0.fill2));
        if (filled && fillGrad) {
          const n = [o0.fill, ...MIDS.map(k => o0[k]).filter(isColor), o0.fill2].length, cols = o => { const c = [o.fill, ...MIDS.map(k => o[k]).filter(isColor), o.fill2]; while (c.length < n) c.splice(c.length - 1, 0, c[c.length - 2]); return c.slice(0, n); };
          const ends2 = o => { const B = box(o); if (o0.grad === 'radial') return [[r3(B.cx), r3(B.cy)], [r3(B.cx + Math.max(1, Math.hypot(B.w, B.h) / 2)), r3(B.cy)]];
            const a = (+o.gradAngle || 0) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), hf = Math.max(1, Math.abs(dx) * B.w / 2 + Math.abs(dy) * B.h / 2); return [[r3(B.cx - dx * hf), r3(B.cy - dy * hf)], [r3(B.cx + dx * hf), r3(B.cy + dy * hf)]]; };
          it.push({ ty: 'gf', o: plain(100), r: o0.prule === 'evenodd' ? 2 : 1, t: o0.grad === 'radial' ? 2 : 1, s: value(L, o => ends2(o)[0], ['gradAngle', 'w', 'h'], ctx), e: value(L, o => ends2(o)[1], ['gradAngle', 'w', 'h'], ctx),
            g: { p: n, k: value(L, o => cols(o).flatMap((c, i) => [r3(i / (n - 1)), ...colorOf(c).slice(0, 3)]), ['fill', 'fill2', ...MIDS], ctx) }, h: plain(0), a: plain(0) });
          if (+o0.gradMorph > 0) notes.add('gradients part way between across and round (written as one or the other)');
        } else if (filled) it.push({ ty: 'fl', c: value(L, o => colorOf(o.fill), ['fill'], ctx, v => colorOf(v)), o: plain(100), r: o0.prule === 'evenodd' ? 2 : 1 });
        if (o0.strokeWidth > 0 || keyed(L, 'strokeWidth')) {
          // the line: its width in the group's units, its caps and corners, its dashes, and two colours when it has them
          const ku = o => vb ? Math.sqrt(Math.abs(o.w / vb.vw * o.h / vb.vh)) || 1 : 1;
          const w = vb ? value(L, o => r3(o.strokeWidth / ku(o) || 0), ['strokeWidth', 'w', 'h'], ctx) : value(L, o => r3(o.strokeWidth), ['strokeWidth'], ctx, v => r3(v));
          const DS = typeof Dashes !== 'undefined', capName = L.type === 'path' ? o0.cap || 'round' : 'round', pat = DS ? Dashes.pattern(o0, capName) : null;
          const cap = pat && Dashes.roundish(o0) ? 'round' : capName, CAP = { butt: 1, round: 2, square: 3 }, JOIN = { miter: 1, round: 2, bevel: 3 };
          const d = pat ? [...pat.map((v, i) => ({ n: i % 2 ? 'g' : 'd', nm: i % 2 ? 'gap' : 'dash', v: value(L, o => { const q = Dashes.pattern(o, capName) || pat; return r3((q[i] ?? 0) / ku(o)); }, ['dash', 'dashGap', 'strokeWidth', 'w', 'h'], ctx) })),
            { n: 'o', nm: 'offset', v: value(L, o => r3(-(+o.dashShift || 0) / ku(o)), ['dashShift', 'w', 'h'], ctx) }] : null;
          const SG = typeof StrokeGrad !== 'undefined' && StrokeGrad.on(o0) && o0.sgrad !== 'along';
          const common = { o: plain(100), w, lc: CAP[cap] || 2, lj: L.type === 'path' ? JOIN[o0.join || 'round'] || 2 : 2, ml: 4, ...(d ? { d } : {}) };
          if (SG) { const ends2 = o => { const B = box(o); if (o0.sgrad === 'radial') return [[r3(B.cx), r3(B.cy)], [r3(B.cx + Math.max(1, Math.hypot(B.w, B.h) / 2)), r3(B.cy)]];
              const a = (+o.sgradAngle || 0) * Math.PI / 180, Lh = Math.max(1, Math.abs(B.w / 2 * Math.cos(a)) + Math.abs(B.h / 2 * Math.sin(a))); return [[r3(B.cx - Math.cos(a) * Lh), r3(B.cy - Math.sin(a) * Lh)], [r3(B.cx + Math.cos(a) * Lh), r3(B.cy + Math.sin(a) * Lh)]]; };
            it.push({ ty: 'gs', ...common, t: o0.sgrad === 'radial' ? 2 : 1, s: value(L, o => ends2(o)[0], ['sgradAngle', 'w', 'h'], ctx), e: value(L, o => ends2(o)[1], ['sgradAngle', 'w', 'h'], ctx),
              g: { p: 2, k: value(L, o => [0, ...colorOf(o.stroke).slice(0, 3), 1, ...colorOf(o.stroke2).slice(0, 3)], ['stroke', 'stroke2'], ctx) }, h: plain(0), a: plain(0) }); }
          else it.push({ ty: 'st', c: value(L, o => colorOf(o.stroke), ['stroke'], ctx, v => colorOf(v)), ...common });
          // the format draws a group's first paint on top: the line goes before the fill, so it is over it as in the editor
          const fi = it.findIndex(q => q.ty === 'fl' || q.ty === 'gf'); if (fi >= 0) { const [ln] = it.splice(it.length - 1, 1); it.splice(fi, 0, ln); }
          if (typeof StrokeGrad !== 'undefined' && StrokeGrad.on(o0) && o0.sgrad === 'along') notes.add('lines whose colour runs along them (their first colour)');
        }
        if (L.type === 'path' && (keyed(L, 'reveal') || keyed(L, 'erase') || (o0.reveal ?? 1) < 1 || (+o0.erase || 0) > 0))
          it.push({ ty: 'tm', s: value(L, o => r3(Math.max(0, Math.min(o.reveal ?? 1, +o.erase || 0)) * 100), ['erase'], ctx, v => r3(Math.max(0, +v || 0) * 100)),
            e: value(L, o => r3(Math.max(0, Math.min(1, o.reveal ?? 1)) * 100), ['reveal'], ctx, v => r3(Math.max(0, Math.min(1, v)) * 100)), o: plain(0), m: 2 });
        if (o0.grad && o0.grad !== 'none' && !fillGrad && filled) notes.add('pattern and mesh fills (their first colour)');
        it.push(vb ? { ty: 'tr', p: value(L, o => [r3(-o.w / 2), r3(-o.h / 2)], ['w', 'h'], ctx), a: plain([vb.vx, vb.vy]), s: value(L, o => [r3(o.w / vb.vw * 100), r3(o.h / vb.vh * 100)], ['w', 'h'], ctx), r: plain(0), o: plain(100), sk: plain(0), sa: plain(0) }
          : { ty: 'tr', p: plain([0, 0]), a: plain([0, 0]), s: plain([100, 100]), r: plain(0), o: plain(100), sk: plain(0), sa: plain(0) });
        // line ends (dashes.js): each a shape of its own, filled or stroked in the line's colour, in the layer's pixels
        const heads = [];
        if (typeof Dashes !== 'undefined' && Dashes.ends(L, o0)) { for (const h of Dashes.headList(L, o0)) { const q = Dashes.headD(o0, h.kind, h.x, h.y, h.ux, h.uy), col = plain(colorOf(o0.stroke));
            if (q.fill) heads.push({ ty: 'gr', nm: 'Line end', mn: 'riptide.end', it: [...svgShapes(q.fill, p => p).map(sh => ({ ty: 'sh', ks: plain(sh) })), { ty: 'fl', c: col, o: plain(100), r: 1 }, { ty: 'tr', p: plain([0, 0]), a: plain([0, 0]), s: plain([100, 100]), r: plain(0), o: plain(100), sk: plain(0), sa: plain(0) }] });
            if (q.stroke) heads.push({ ty: 'gr', nm: 'Line end', mn: 'riptide.end', it: [...svgShapes(q.stroke, p => p).map(sh => ({ ty: 'sh', ks: plain(sh) })), { ty: 'st', c: col, o: plain(100), w: plain(r3(Math.max(.5, +o0.strokeWidth || 0))), lc: 2, lj: 2, ml: 4 }, { ty: 'tr', p: plain([0, 0]), a: plain([0, 0]), s: plain([100, 100]), r: plain(0), o: plain(100), sk: plain(0), sa: plain(0) }] }); }
          if (['strokeWidth', 'endSize', 'w', 'h', 'pathd', 'reveal', 'erase'].some(k => keyed(L, k))) notes.add('line ends that move (kept where they first are)'); }
        // the ends' kinds ride along in the layer's class, so Riptide brings them back as ends (players ignore it)
        const endsCl = heads.length ? { cl: `riptide-ends-${o0.endStart || ''}-${o0.endEnd || ''}-${r3(+o0.endSize || 100)}` } : {};
        layers.push({ ...base, ty: 4, ks, ...endsCl, shapes: [...heads, { ty: 'gr', nm: L.name, it }] });
        continue;
      }
      if (PICTURES.has(L.type) || FILLED?.has?.(L.type)) {
        // a picture of the layer at its first moment, moved, turned, sized and faded as the layer is
        const pic = picture(L, lin(L)), id = 'img_' + L.id;
        assets.push({ id, w: pic.w, h: pic.h, u: '', p: pic.url, e: 1 });
        ks.a = plain([pic.w / 2, pic.h / 2, 0]);
        // a picture or words that grow: their size as a scale on the picture
        const grow = L.type === 'text' ? ['size'] : ['w', 'h'], g0 = state(L, lin(L));
        const sx0 = L.type === 'text' ? 1 : g0.w, sy0 = L.type === 'text' ? 1 : g0.h, z0 = L.type === 'text' ? g0.size : 1;
        ks.s = value(L, o => { const gx = L.type === 'text' ? o.size / z0 : o.w / sx0, gy = L.type === 'text' ? o.size / z0 : o.h / sy0;
          return [r3(o.scale * o.sx * gx * 100 / pic.k), r3(o.scale * o.sy * gy * 100 / pic.k), 100]; }, ['scale', 'sx', 'sy', ...grow], ctx);
        if (L.type === 'text' && ['text', 'fill', 'reveal', 'retype', ...((typeof Letters !== 'undefined' && Letters.KEYS) || [])].some(k => keyed(L, k) || ctx.driven(L, k)))
          notes.add('changing words and letter animations (the words as they first show)');
        if (['blob', 'figure'].includes(L.type) && Object.keys(L.keys).some(k => !['x', 'y', 'rotation', 'scale', 'sx', 'sy', 'opacity'].includes(k) && keyed(L, k)))
          notes.add('blobs and figures that change shape (as they first show)');
        if (L.p.v360 && ['v360Yaw', 'v360Pitch', 'v360Roll', 'v360Fov'].some(k => keyed(L, k))) notes.add('360 views that move (as they first show)');
        layers.push({ ...base, ty: 2, refId: id, ks });
        continue;
      }
      skipped.push([L.name, `${L.type} layers`]);
    }
    if (!transparent) layers.push({ ddd: 0, ind: ++n, ty: 1, nm: 'Background', sr: 1, ao: 0, ip: 0, op: fr(S.dur), st: 0, bm: 0, sc: resolveColor(S.bg), sw: S.w, sh: S.h,
      ks: { o: plain(100), r: plain(0), p: plain([S.w / 2, S.h / 2, 0]), a: plain([S.w / 2, S.h / 2, 0]), s: plain([100, 100, 100]) } });
    const json = { v: '5.7.4', fr: FPS, ip: 0, op: fr(S.dur), w: S.w, h: S.h, nm: S.name || 'Riptide', ddd: 0, assets, layers,
      markers: (S.markers || []).map(m => ({ tm: fr(m.t), cm: m.label || '', dr: 0 })) };
    return { json, notes: [...notes], skipped };
  }

  async function exportNow() {
    status('Writing the Lottie file…');
    try {
      const { json, notes, skipped } = await build(), text = JSON.stringify(json), name = (S.name || 'Riptide').replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.json';
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      const left = [...skipped.map(([n]) => n)], kb = Math.round(text.length / 1024);
      status(`Saved ${name} (${kb} KB)` + (left.length ? `; left out: ${left.slice(0, 4).join(', ')}${left.length > 4 ? '…' : ''}` : '') + (notes.length ? `; not carried: ${notes.join(', ')}` : ''));
    } catch (e) { status(e.message || String(e)); }
  }
  COMMANDS.push({ group: 'File', label: 'Export as Lottie (.json, the animation file apps and sites play)', keys: [], run: () => exportNow() });
  LIVE.ops.export_lottie = async a => {
    const { json, notes, skipped } = await build({ transparent: !!a?.transparent });
    return { ok: true, json: JSON.stringify(json), layers: json.layers.length, seconds: S.dur, not_carried: notes, left_out: skipped.map(([n, why]) => ({ layer: n, why })) };
  };
  return { build, exportNow, svgShapes };
})();
