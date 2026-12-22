// ---------- Collage art: a design poster made of type, marker strokes, a map and frosted glass ----------
// ART STYLE: Marker collage. A white sheet with a faint street map printed over it in one light colour; one huge
// letter in a strong colour; a word in heavy wide capitals across the middle that turns white where it crosses the
// letter; strokes of felt marker (short dashes, a thick bar, a closed shape with round dots at its corners like a
// vector path being edited, an arrow that curves round); a fine black line wandering through; and panes of frosted
// glass, stacked and offset, that blur what is under them. "Make collage art" builds it from a letter and two lines
// of words, every part an ordinary layer to move, recolour or animate (the strokes draw themselves on, the glass
// slides in). The marker strokes use the path layer's Marker %, the panes the shape layers' Frosted glass.
const Collage = (() => {
  const EXAMPLE = {
    letter: 'R', line1: 'VECTOR', line2: 'TO', width: 1280, height: 600, seed: 7, animate: true,
    paper: '#ffffff', map: '#f2b8b8', letterColor: '#ef3a3a', type: '#1479f0', blue: '#1479f0', yellow: '#f6b52c', green: '#23c13f', line: '#151515',
  };
  const FONT = 'Unbounded';
  // a small seeded random, so the same seed makes the same picture
  const rng = seed => { let a = (seed | 0) || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

  // ----- the printed map under everything: blocks of streets at their own angles, a river, contour lines -----
  function mapPicture(W, H, color, seed) {
    const R = rng(seed), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'); g.strokeStyle = g.fillStyle = color; g.lineCap = 'round';
    // districts: each a street grid at its own angle and spacing, clipped to a soft region
    for (let d = 0; d < 7; d++) {
      const cx = R() * W, cy = R() * H, rad = (.18 + R() * .28) * Math.max(W, H), ang = R() * Math.PI, sp = (.012 + R() * .014) * W, sp2 = sp * (1.4 + R() * 1.6);
      g.save(); g.beginPath();
      for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2, r = rad * (.7 + .3 * Math.sin(a * 3 + d) * R()); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * .75); }
      g.closePath(); g.clip(); g.translate(cx, cy); g.rotate(ang);
      const reach = rad * 1.5;
      for (let x = -reach; x < reach; x += sp) { g.lineWidth = R() < .12 ? W * .0035 : W * .0011; g.beginPath(); g.moveTo(x, -reach); g.lineTo(x, reach); g.stroke(); }
      for (let y = -reach; y < reach; y += sp2) { g.lineWidth = R() < .15 ? W * .003 : W * .001; g.beginPath(); g.moveTo(-reach, y); g.lineTo(reach, y); g.stroke(); }
      // here and there a block filled in, a park or a big building
      g.globalAlpha = .35; for (let n = 0; n < 6; n++) g.fillRect(Math.round((R() - .5) * 8) * sp, Math.round((R() - .5) * 6) * sp2, sp * (1 + Math.floor(R() * 2)), sp2);
      g.restore();
    }
    // a river across it: a wide soft band with lines along its banks
    const y0 = H * (.3 + R() * .4), amp = H * .12, ph = R() * 6;
    const bank = off => { g.beginPath(); for (let x = -10; x <= W + 10; x += 8) g.lineTo(x, y0 + off + Math.sin(x / W * 4 + ph) * amp + Math.sin(x / W * 11 + ph * 2) * amp * .2); };
    g.save(); g.globalAlpha = .18; bank(-H * .05); for (let x = W + 10; x >= -10; x -= 8) g.lineTo(x, y0 + H * .05 + Math.sin(x / W * 4 + ph) * amp + Math.sin(x / W * 11 + ph * 2) * amp * .2); g.closePath(); g.fill(); g.restore();
    g.lineWidth = W * .0016; bank(-H * .05); g.stroke(); bank(H * .05); g.stroke();
    // contour lines round two hills
    for (let hll = 0; hll < 2; hll++) {
      const cx = W * (.2 + R() * .6), cy = H * (.2 + R() * .6), base = Math.min(W, H) * (.25 + R() * .15), wob = R() * 6;
      g.lineWidth = W * .0009;
      for (let ring = 1; ring <= 9; ring++) {
        const rr = base * ring / 9; g.beginPath();
        for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2, r = rr * (1 + .18 * Math.sin(a * 2 + wob) + .08 * Math.sin(a * 5 + ring * .3 + wob)); g.lineTo(cx + Math.cos(a) * r * 1.4, cy + Math.sin(a) * r); }
        g.closePath(); g.stroke();
      }
    }
    return cv;
  }

  // ----- hand-drawn strokes as path data -----
  // points along a line through the given stops, each nudged a little off true, smoothed into curves
  function wobbly(stops, R, jitter, steps = 10) {
    const pts = [];
    for (let i = 0; i < stops.length - 1; i++) { const [ax, ay] = stops[i], [bx, by] = stops[i + 1];
      for (let k = 0; k < steps; k++) { const t = k / steps; pts.push([ax + (bx - ax) * t + (R() - .5) * jitter, ay + (by - ay) * t + (R() - .5) * jitter]); } }
    pts.push(stops.at(-1)); return pts;
  }
  // a Catmull-Rom curve through the points, as cubic Béziers, in path data; with its box
  function curve(pts, closed = false) {
    const P = closed ? [pts.at(-1), ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts.at(-1)], f = v => Math.round(v * 10) / 10;
    let d = `M${f(P[1][0])} ${f(P[1][1])}`;
    for (let i = 1; i < P.length - 2; i++) { const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
      d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`; }
    if (closed) d += ' Z';
    return d;
  }
  // a path layer drawn in canvas coordinates: its view box is the box round its points, padded by the stroke
  function stroke(pts, { width, color, marker = 70, closed = false, blend = 'multiply', name, extra = '' }) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = width;
    const l = Math.min(...xs) - pad, t = Math.min(...ys) - pad, w = Math.max(...xs) - Math.min(...xs) + pad * 2, h = Math.max(...ys) - Math.min(...ys) + pad * 2;
    const L = makeLayer('path', { pathd: curve(pts, closed) + extra, vb: `${Math.round(l)} ${Math.round(t)} ${Math.round(w)} ${Math.round(h)}`,
      x: Math.round(l + w / 2), y: Math.round(t + h / 2), w: Math.round(w), h: Math.round(h), stroke: color, strokeWidth: width, fill: color, pfill: false, ink: 0, marker }, name);
    if (blend) L.blend = blend;
    return L;
  }

  async function make(src = {}) {
    const o = { ...EXAMPLE, ...(typeof src === 'string' ? JSON.parse(src) : src || {}) };
    const W = Math.max(320, Math.min(4096, Math.round(+o.width || 1280))), H = Math.max(240, Math.min(4096, Math.round(+o.height || 600))), R = rng(+o.seed || 7), u = W / 1280;
    LIVE.ops.new_project({ width: W, height: H, duration: o.animate ? 5 : 1, background: o.paper, name: `Collage ${o.line1 || o.letter || ''}`.trim() });
    await Fonts.ready?.([{ type: 'text', p: { font: FONT, weight: 900, italic: false } }]);
    // the map, printed faintly over the paper
    const cv = mapPicture(W, H, o.map, +o.seed || 7), ids = await addAssets([new File([await new Promise(r => cv.toBlob(r, 'image/png'))], 'map.png', { type: 'image/png' })]);
    if (ids.length) { addImageLayer(ids[0]); const M = S.layers.find(l => l.id === sel); Object.assign(M.p, { x: W / 2, y: H / 2, w: W, h: H, opacity: .45 }); M.name = 'Map'; }
    // short blue dashes stacked above the word
    for (let i = 0; i < 3; i++) { const y = H * (.08 + i * .145), x0 = W * (.42 + R() * .02), x1 = W * (.62 + R() * .02);
      stroke(wobbly([[x0, y], [x1, y + (R() - .5) * 4 * u]], R, 2 * u, 6), { width: 14 * u, color: o.blue, marker: 60, blend: null, name: `Dash ${i + 1}` }); }
    // the big letter
    const big = { text: String(o.letter || 'R').slice(0, 3), font: FONT, weight: 900, size: Math.round(H * .74), fill: o.letterColor, align: 'center', tcase: 'none', lineh: 100, spacing: 0, italic: false };
    const Big = makeLayer('text', { ...big, x: Math.round(W * .69), y: Math.round(H * .4) }, 'Letter');
    // the word across the middle, and the same word in white seen only through the letter
    const word = { text: String(o.line1 || ''), font: FONT, weight: 900, size: Math.round(H * .13), fill: o.type, align: 'center', tcase: 'upper', lineh: 100, spacing: -2, italic: false };
    const at = { x: Math.round(W * .5), y: Math.round(H * .5) };
    let Word = null, Knock = null;
    if (word.text) {
      Word = makeLayer('text', { ...word, ...at }, 'Word');
      Knock = makeLayer('text', { ...word, ...at, fill: '#ffffff', matte: 'alpha' }, 'Word over the letter');
      makeLayer('text', { ...big, x: Big.p.x, y: Big.p.y }, 'Letter (shape for the white word)');
    }
    // a second line low down, cut by the bottom edge
    if (o.line2) makeLayer('text', { ...word, text: String(o.line2), x: Math.round(W * .35), y: Math.round(H * .97) }, 'Second line');
    // frosted glass: three panes stacked and offset, and a pill on the left
    const panes = [0, 1, 2].map(i => makeLayer('rect', { x: Math.round(W * (.79 + i * .025)), y: Math.round(H * (.62 + i * .06)), w: Math.round(W * .2), h: Math.round(H * .3), radius: Math.round(6 * u),
      fill: '#ffffff', frost: Math.round(7 * u), frostTint: 22, frostEdge: 75, strokeWidth: 0, shadow: 0 }, `Glass ${i + 1}`));
    // a closed shape with round dots at its corners, like a path being edited
    const quad = [[W * .18, H * .45], [W * .34, H * .64], [W * .26, H * .87], [W * .12, H * .69]];
    const Q = stroke(wobbly([...quad, quad[0]], R, 3 * u, 6), { width: 12 * u, color: o.yellow, marker: 55, name: 'Shape' });
    const dots = quad.map(([x, y], i) => makeLayer('ellipse', { x: Math.round(x), y: Math.round(y), w: Math.round(30 * u), h: Math.round(30 * u), fill: o.yellow, strokeWidth: 0 }, `Corner ${i + 1}`));
    // a pill of glass over the shape's top corner
    const Pill = makeLayer('rect', { x: Math.round(W * .12), y: Math.round(H * .5), w: Math.round(W * .2), h: Math.round(H * .12), radius: Math.round(H * .06),
      fill: '#ffffff', frost: Math.round(5 * u), frostTint: 20, frostEdge: 75, strokeWidth: 0 }, 'Glass pill');
    // a thick blue bar across the shape
    const Bar = stroke([[W * .13, H * .785], [W * .3, H * .78], [W * .445, H * .786]], { width: 30 * u, color: o.blue, marker: 25, name: 'Bar' });
    // an arrow that sweeps round from the bottom and points back at the word
    const arrow = [[W * .41, H * 1.0], [W * .62, H * .93], [W * .73, H * .76], [W * .7, H * .62], [W * .6, H * .6], [W * .495, H * .62]];
    const tip = arrow.at(-1), back = 22 * u;
    const head = ` M${Math.round(tip[0] + back)} ${Math.round(tip[1] - back * .8)} L${Math.round(tip[0])} ${Math.round(tip[1])} L${Math.round(tip[0] + back * 1.1)} ${Math.round(tip[1] + back * .55)}`;
    const Arrow = stroke(wobbly(arrow, R, 3 * u, 5), { width: 13 * u, color: o.green, marker: 60, name: 'Arrow', extra: head });
    // a fine black line wandering down through it all
    const Line = stroke(wobbly([[W * .15, -H * .02], [W * .26, H * .12], [W * .34, H * .3], [W * .45, H * .47], [W * .58, H * .5]], R, 6 * u, 4), { width: 1.4 * u, color: o.line, marker: 0, blend: null, name: 'Fine line' });
    Line.p.opacity = .75;
    if (o.animate) {
      // the strokes draw themselves on one after another, the panes slide in, the word comes up
      const draw = (L, t, d = .55) => { setKey(L, 'reveal', t, 0, 'easeInOut'); setKey(L, 'reveal', t + d, 1); };
      S.layers.filter(L => L.type === 'path').forEach((L, i) => draw(L, .2 + i * .22));
      dots.forEach((D, i) => { setKey(D, 'scale', 1.1 + i * .08, 0, 'back'); setKey(D, 'scale', 1.4 + i * .08, 1); });
      [...panes, Pill].forEach((P, i) => { setKey(P, 'x', .5 + i * .18, P.p.x + 60 * u, 'expoOut'); setKey(P, 'x', 1.3 + i * .18, P.p.x); setKey(P, 'opacity', .5 + i * .18, 0); setKey(P, 'opacity', .9 + i * .18, 1); });
      for (const L of [Word, Knock].filter(Boolean)) { setKey(L, 'y', .3, L.p.y + 24 * u, 'expoOut'); setKey(L, 'y', 1.1, L.p.y); }
      time = S.dur;
    }
    sel = null; refresh();
    return { layers: S.layers.length, width: W, height: H };
  }

  COMMANDS.push({ group: 'File', label: 'Make collage art (example)', keys: [], run: async () => { try { await make(); status('Collage art: a map, a big letter, marker strokes and frosted glass, all ordinary layers'); } catch (e) { status(e.message); } } });
  COMMANDS.push({ group: 'File', label: 'Make collage art…', keys: [], run: async () => {
    const words = prompt('A big letter, then the words (for example: R, VECTOR, TO)', 'R, VECTOR, TO'); if (words == null) return;
    const [letter, line1, line2] = words.split(',').map(s => s.trim());
    try { await make({ letter: letter || 'R', line1: line1 ?? '', line2: line2 ?? '' }); status('Collage art made: every part is a layer to move, recolour or animate'); } catch (e) { status(e.message); } } });
  Object.assign(LIVE.ops, {
    make_collage: async a => { const r = await make(a || {}); return { ok: true, message: `made collage art, ${r.width}×${r.height}, ${r.layers} layers`, ...r }; },
  });
  return { make, mapPicture, EXAMPLE };
})();
