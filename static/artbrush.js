// Art brushes: a drawn line takes the look of another shape bent along it, as a brush stroke, a ribbon, a banner, a
// tapered swash or a chain of leaves. Pick a drawn line, and under Art brush choose any shape, drawing or text made
// into shapes to be its Brush: the shape's length runs along the line and its height across it. Width sets how wide
// it is across the line (0 keeps the shape's own), Fit stretches one copy the whole length, repeats copies along it, or
// scatters them along it as a scatter brush does (how far apart, how much their sizes vary, how far they stray either
// side, how much each turns, and whether they turn with the line). Flip turns it over, and Colour takes the line's
// own colour or the shape's own fill. Change the shape, or edit the line's points, and the brush follows at once; the
// brush shape can be hidden or kept off the page. Exports (SVG, slide decks, Lottie, PDF, pictures and video) and
// Outline stroke, Combine and the rest all get the bent shape. Agents use art_brush.
const ArtBrush = (() => {
  // scattered copies (Fit: Scatter along): how far apart (% of a copy's width), how much their sizes vary (%), how far
  // either side of the line they stray (px), how much each turns (°), whether they turn with the line, and the draw
  const SCATTER = ['artGap', 'artSize', 'artSpread', 'artTurn', 'artAlong', 'artSeed'];
  const KEYS = ['artBrush', 'artWidth', 'artFit', ...SCATTER, 'artFlip', 'artColour'];
  Object.assign(DEFAULTS, { artBrush: '', artWidth: 0, artFit: 'stretch', artFlip: false, artColour: 'line', artGap: 140, artSize: 30, artSpread: 12, artTurn: 25, artAlong: true, artSeed: 1 });
  PROPS.path.push(...KEYS); ANIM.push('artWidth', 'artGap', 'artSpread');
  Object.assign(LABEL, { artBrush: 'Brush', artWidth: 'Width', artFit: 'Fit', artFlip: 'Flip', artColour: 'Colour', artGap: 'Apart %', artSize: 'Sizes vary %', artSpread: 'Stray px', artTurn: 'Turns °', artAlong: 'Follow', artSeed: 'Draw' });
  const at = GROUPS.findIndex(g => g[0] === 'Drawing'); GROUPS.splice(at < 0 ? GROUPS.length : at + 1, 0, ['Art brush', KEYS]);
  if (typeof FLAGS !== 'undefined' && FLAGS.add) { FLAGS.add('artFlip'); FLAGS.add('artAlong'); }
  const BRUSHES = ['rect', 'ellipse', 'star', 'polygon', 'path', 'blob', 'arc', 'wave'];
  const sourceOf = (L, o) => { const id = String(o?.artBrush ?? L.p.artBrush ?? ''); if (!id) return null; const s = S.layers.find(x => String(x.id) === id); return s && s !== L && BRUSHES.includes(s.type) ? s : null; };
  Object.defineProperty(FRAME_CHOICES, 'artBrush', { enumerable: false, configurable: true,
    get: () => [['', 'None'], ...S.layers.filter(x => BRUSHES.includes(x.type) && x !== (typeof cur === 'function' ? cur() : null)).map(x => [String(x.id), x.name || x.type])] });
  FRAME_CHOICES.artFit = [['stretch', 'Stretch along'], ['repeat', 'Repeat along'], ['scatter', 'Scatter along']];
  FRAME_CHOICES.artColour = [['line', "The line's colour"], ['own', "The shape's own fill"]];
  const SHOW = (window.PROP_SHOW ||= {});
  for (const k of KEYS.slice(1)) SHOW[k] = SCATTER.includes(k) ? L => !!sourceOf(L, L.p) && L.p.artFit === 'scatter' : L => !!sourceOf(L, L.p);
  const on = (L, o) => L?.type === 'path' && !!o?.artBrush && !!sourceOf(L, o);

  // ----- the bent shape -----
  const busy = new Set(), cache = new Map();
  const flatLoop = segs => { const out = []; for (const s of segs) { const f = Pathfinder.flat(s, 0.15); for (let i = out.length ? 1 : 0; i < f.length; i++) out.push([f[i][1], f[i][2]]); } return out; };
  // the line in the layer's own pixels (its middle at 0, 0), each piece a run of points with their distance along it
  function spines(o) {
    const [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh, P = (x, y) => [(x - vx) * kx - o.w / 2, (y - vy) * ky - o.h / 2], out = [];
    for (const sub of Design.parse(o.pathd)) { const n = sub.nodes; if (n.length < 2) continue; const segs = [];
      const seg = (a, b) => segs.push([...P(a[0], a[1]), ...P(a[4], a[5]), ...P(b[2], b[3]), ...P(b[0], b[1])]);
      for (let i = 1; i < n.length; i++) seg(n[i - 1], n[i]); if (sub.closed) seg(n[n.length - 1], n[0]);
      const pts = flatLoop(segs).filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-6); if (pts.length < 2) continue;
      const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      // each point's direction across: the two pieces either side of it, averaged
      const nrm = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
      out.push({ pts, d, nrm, len: d[d.length - 1] }); }
    return out;
  }
  function where(sp, s) {
    const { pts, d, nrm, len } = sp; s = Math.max(0, Math.min(len, s)); let lo = 0, hi = d.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m] <= s) lo = m; else hi = m; }
    const u = d[hi] > d[lo] ? (s - d[lo]) / (d[hi] - d[lo]) : 0, A = pts[lo], B = pts[hi], NA = nrm[lo], NB = nrm[hi];
    let nx = NA[0] + (NB[0] - NA[0]) * u, ny = NA[1] + (NB[1] - NA[1]) * u; const nl = Math.hypot(nx, ny) || 1;
    return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, nx / nl, ny / nl];
  }
  // the brush shape's outlines as points, in its own pixels
  function brushLoops(src, t) {
    const loops = Pathfinder.outline(src, t, true).map(flatLoop).filter(l => l.length > 2);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const l of loops) for (const [x, y] of l) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    return { loops, box: [x0, y0, x1, y1] };
  }
  function bent(L, o, t) {
    const src = sourceOf(L, o); if (!src || busy.has(L.id)) return null;
    busy.add(L.id);
    try {
      const so = state(src, t), key = JSON.stringify([o.pathd, o.w, o.h, o.vb, +o.artWidth || 0, o.artFit, !!o.artFlip, ...SCATTER.map(k => o[k]), src.type, so.w, so.h, so.pathd, so.vb, so.points, so.inner, so.radius, so.sweep, so.bendRound, so.bendOffset, so.bendZig, so.bendRough]);
      const hit = cache.get(L.id); if (hit?.key === key) return hit.out;
      const { loops, box: [x0, y0, x1, y1] } = brushLoops(src, t), bw = x1 - x0, bh = y1 - y0; if (!loops.length || !(bw > 0) || !(bh > 0)) return null;
      const k = +o.artWidth > 0 ? +o.artWidth / bh : 1, my = (y0 + y1) / 2, flip = o.artFlip ? -1 : 1, polys = [];
      if (o.artFit === 'scatter') scatter(o, loops, [x0, y0, x1, y1], k, flip, polys);
      else for (const sp of spines(o)) {
        const n = o.artFit === 'repeat' ? Math.max(1, Math.round(sp.len / (bw * k))) : 1, tile = sp.len / n, step = bw / 160;
        for (let j = 0; j < n; j++) for (const l of loops) { const out = [];
          // long edges cut small, so they bend with the line
          for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], m = Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) / step));
            for (let q = 0; q < m; q++) { const x = a[0] + (b[0] - a[0]) * q / m, y = a[1] + (b[1] - a[1]) * q / m, [px, py, nx, ny] = where(sp, j * tile + (x - x0) / bw * tile), v = (y - my) * k * flip;
              out.push([px + nx * v, py + ny * v]); } }
          polys.push(out); } }
      if (!polys.length) return null;
      // back into the drawing's own units, as a filled outline
      const [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh, r = v => Math.round(v * 100) / 100;
      const pathd = polys.map(pl => 'M' + pl.map(([x, y]) => `${r((x + o.w / 2) / kx + vx)} ${r((y + o.h / 2) / ky + vy)}`).join('L') + 'Z').join('');
      let ex = 0, ey = 0; for (const pl of polys) for (const [x, y] of pl) { ex = Math.max(ex, Math.abs(x)); ey = Math.max(ey, Math.abs(y)); }
      const out = { pathd, ex, ey, fill: so }; cache.set(L.id, { key, out }); return out;
    } finally { busy.delete(L.id); }
  }
  // copies of the shape strewn along the line, each its own size and turn, a little either side of it, the same
  // every time for the same draw
  function scatter(o, loops, [x0, y0, x1, y1], k, flip, polys) {
    const bw = x1 - x0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, gap = Math.max(1, bw * k * Math.max(5, +o.artGap || 100) / 100);
    const vary = Math.max(0, Math.min(95, +o.artSize || 0)) / 100, spread = Math.max(0, +o.artSpread || 0), turn = (+o.artTurn || 0) * Math.PI / 180;
    let seed = (Math.round(+o.artSeed || 1) * 2654435761) >>> 0; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    let made = 0;
    for (const sp of spines(o)) for (let s = Math.min(gap / 2, sp.len / 2); s <= sp.len + 1e-6 && made < 4000; s += gap, made++) {
      const sc = 1 + (rnd() * 2 - 1) * vary, off = (rnd() * 2 - 1) * spread, [px, py, nx, ny] = where(sp, s);
      const a = (o.artAlong !== false ? Math.atan2(-nx, ny) : 0) + (rnd() * 2 - 1) * turn, ca = Math.cos(a), sa = Math.sin(a), mx = px + nx * off, my = py + ny * off;
      for (const l of loops) polys.push(l.map(([x, y]) => { const lx = (x - cx) * k * sc, ly = (y - cy) * k * sc * flip; return [mx + lx * ca - ly * sa, my + lx * sa + ly * ca]; }));
    }
  }
  const FILL_KEYS = ['fill', 'grad', 'mid1', 'mid2', 'mid3', 'fill2', 'gradAngle', 'gradMorph'];
  // the line's values as the brush draws it: the bent outline, filled, with no line of its own
  function look(L, o, t = time) {
    if (!on(L, o)) return o; const b = bent(L, o, t); if (!b) return o;
    const paint = o.artColour === 'own' ? Object.fromEntries(FILL_KEYS.map(k => [k, b.fill[k]])) : { fill: o.stroke, grad: 'none' };
    return { ...o, ...paint, pathd: b.pathd, pfill: true, prule: 'nonzero', strokeWidth: 0, dashKind: 'none', endStart: 'none', endEnd: 'none', sgrad: 'none', salign: 'center', _art: true };
  }
  // as big as the bent shape, so effects and the pick box hold all of it
  const bounds0 = bounds;
  bounds = function (L, t) { const r = bounds0(L, t); if (L?.type !== 'path' || !r?.o || !on(L, r.o)) return r; const b = bent(L, r.o, t); if (!b) return r; return { ...r, w: Math.max(r.w, 2 * b.ex), h: Math.max(r.h, 2 * b.ey) }; };

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    art_brush: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L || L.type !== 'path') throw new Error(`No drawn line ${a?.layer}`);
      if (a.brush === null || a.brush === '' || a.off) { L.p.artBrush = ''; commit(); refresh(); return { ok: true, message: `${L.name} is a plain line again` }; }
      const B = S.layers.find(l => String(l.id) === String(a.brush) || l.name === a.brush); if (!B || B === L || !BRUSHES.includes(B.type)) throw new Error(`No shape ${a.brush} to use as a brush`);
      L.p.artBrush = String(B.id); if (a.width != null) L.p.artWidth = Math.max(0, +a.width || 0); if (a.fit) L.p.artFit = ['repeat', 'scatter'].includes(a.fit) ? a.fit : 'stretch';
      const sc = { apart: 'artGap', sizes_vary: 'artSize', stray: 'artSpread', turns: 'artTurn', seed: 'artSeed' }; for (const [q, k] of Object.entries(sc)) if (a[q] != null) L.p[k] = +a[q];
      if (a.turn_with_line != null) L.p.artAlong = !!a.turn_with_line;
      if (a.flip != null) L.p.artFlip = !!a.flip; if (a.colour || a.color) L.p.artColour = (a.colour || a.color) === 'own' ? 'own' : 'line'; if (a.hide_brush) B.hidden = true;
      commit(); refresh(); return { ok: true, message: `${L.name} drawn with ${B.name} (${L.p.artFit}${L.p.artWidth ? `, ${L.p.artWidth} px wide` : ''})` };
    },
  });
  return { KEYS, on, look, bent };
})();
