// ---------- Draw: the ink pad ----------
// The Draw tool (D, or the pen in the toolbar) turns the canvas into paper. A rail of tools sits to its left and the
// pen's settings under it; the canvas steps aside so neither covers it.
//   Pen: drag to draw a line, smoothed the way a steady hand would have drawn it. Shape: a closed, filled shape.
//   Blob: drag a box for a soft clay blob that breathes. Mark: drag round something (or click it) for a loose pen
//   loop, an underline, an arrow, a tick or a cross. Network: click to place nodes, each joined to the last; the
//   lines draw on and then the nodes pop in. Write: click and type, and it writes itself on by hand. Doodle: drag a
//   box for one of the ready one-line drawings. Eraser: click a stroke to take it out of its drawing.
// Two styles: Inkline (the hand-drawn look: Ink on paper, the palette's colours, widths given at 1080 and scaled to
// the canvas, lines drawn on calmly, no boil on lines, blobs that breathe) and Free (any colour, the pen's own pace).
// Everything here is also open to agents (LIVE ops: draw, draw_mark, draw_blob, draw_network, write_by_hand,
// inkline_setting, erase_drawing, drawing_pad), so a drawing an agent makes goes through the same pen.
const Draw = (() => {
  const INK = { Ink: '#141210', Paper: '#f3eee4', Chalk: '#faf9f5', Clay: '#d97757', Oat: '#e3dacc', Ember: '#ff5a36',
    Volt: '#d7ff3a', Tide: '#2f6bff', Lilac: '#c9c2f0', Night: '#121110' };
  const FREE = ['#141413', '#faf9f5', '#d97757', '#ff5a36', '#2f6bff', '#d7ff3a', '#c9c2f0'];
  // calm pace (Inkline): how long each kind of line takes to draw on, sineInOut
  const CALM = { drawing: 1.4, loop: .85, underline: .6, arrow: .7, check: .5, cross: .6, network: .6 };
  const TOOLS = [
    ['pen', 'Pen', 'A line, drawn on as you drew it', '<path d="M3 13l1-3.2 7.4-7.4a1.4 1.4 0 0 1 2 2L6 11.8z"/><path d="M10 4l2 2"/>'],
    ['shape', 'Shape', 'A closed, filled shape', '<path d="M3 12.6l1.5-8.2 6.2-1.8 2.6 5.6-3.8 4.6z" fill="currentColor" fill-opacity=".35"/>'],
    ['blob', 'Blob', 'Drag a box: a soft blob that breathes', '<path d="M8 2.5c3.2 0 5.6 2 5.4 5S11 13.6 7.6 13.5 2.4 11 2.6 8 4.8 2.5 8 2.5z" fill="currentColor" stroke="none"/>'],
    ['mark', 'Mark', 'Drag round something, or click it: a loop, an underline, an arrow, a tick or a cross', '<path d="M11 3.2C6.6 1.8 2.4 4.6 2.8 8.4s5.6 5.4 9.2 3.4 2.4-6.4-.8-7.8"/><circle cx="7.8" cy="8.2" r="1.3" fill="currentColor" stroke="none"/>'],
    ['net', 'Network', 'Click to place nodes, each joined to the last. Enter finishes', '<path d="M4 4.5l8 2.5M12 7l-4.5 5.5"/><circle cx="4" cy="4.5" r="1.6"/><circle cx="12" cy="7" r="1.6"/><circle cx="7" cy="12.5" r="1.6"/>'],
    ['write', 'Write', 'Click and type: handwriting that writes itself on', '<path d="M1.8 11.5c1.6-4.6 3-6 3.2-3.2s.6 3.4 2-.4 2.2-3.2 2.2-.2.6 3.2 2.4.4 1.6-1.2 2.6-.2"/>'],
    ['doodle', 'Doodle', 'Drag a box: a ready one-line drawing', '<path d="M6 12.5h4M6.6 14.5h2.8M8 1.8a4.2 4.2 0 0 0-2.2 7.8v2.4h4.4V9.6A4.2 4.2 0 0 0 8 1.8z"/>'],
    ['erase', 'Eraser', 'Click a stroke to take it out of its drawing', '<path d="M9.4 2.6l4 4-6.2 6.4H4.4l-2-2z"/><path d="M6.4 13h7.2M5.6 6.4l4 4"/>'],
  ];
  const MARKS = [['loop', 'Loop'], ['underline', 'Underline'], ['arrow', 'Arrow'], ['check', 'Tick'], ['cross', 'Cross']];
  const SETTINGS = [['clay', 'Clay blob on Oat'], ['paper', 'Clay blob on Paper'], ['chalk', 'Chalk blob on Tide'],
    ['lilac', 'Chalk blob on Lilac'], ['lens', 'The lens: an Oat blob opening on Night']];

  // ----- the one-line drawings: points in a 0 to 100 box, joined by curves; c lists corners (all: every point) -----
  const DOODLES = {
    bulb: { label: 'Lightbulb', s: [{ p: [41,73, 39,64, 31,56, 26,45, 27,32, 34,21, 45,14, 57,14, 67,20, 74,31, 74,44, 69,55, 61,63, 59,73, 41,74, 42,80, 58,80, 57,86, 44,87, 47,92, 54,92], c: [13, 14, 15, 16, 17, 18] },
      { p: [45,73, 45,60, 47,53, 50,59, 53,53, 55,60, 55,73], c: [2, 3, 4] }] },
    face: { label: 'Face in profile', s: [{ p: [30,94, 31,80, 24,68, 19,52, 21,34, 29,20, 41,11, 54,10, 63,15, 67,24, 67,33, 72,42, 74,46, 68,48, 68,52, 71,55, 67,58, 68,62, 64,69, 56,73, 53,82, 54,94], c: [12, 15] }] },
    heart: { label: 'Heart', s: [{ p: [50,86, 36,74, 20,59, 12,44, 14,29, 24,19, 37,18, 46,26, 50,36, 55,25, 65,17, 78,19, 87,30, 86,46, 76,62, 60,76, 49,87, 42,81], c: [8] }] },
    star: { label: 'Star', s: [{ p: [50,9, 60.6,38.4, 91.8,39.4, 67.1,58.6, 75.9,88.6, 50,71, 24.1,88.6, 32.9,58.6, 8.2,39.4, 39.4,38.4, 50,9, 54,19], c: 'all' }] },
    sparkle: { label: 'Sparkle', s: [{ p: [50,8, 53,38, 62,47, 92,50, 62,53, 53,62, 50,92, 47,62, 38,53, 8,50, 38,47, 47,38, 50,8], c: [0, 3, 6, 9, 12] }] },
    arrow: { label: 'Arrow', s: [{ p: [8,72, 24,55, 44,45, 66,42, 88,47] }, { p: [73,33, 89,47, 72,61], c: 'all' }] },
    check: { label: 'Tick', s: [{ p: [16,54, 38,76, 86,22], c: 'all' }] },
    cross: { label: 'Cross', s: [{ p: [20,20, 80,82], c: 'all' }, { p: [80,18, 22,80], c: 'all' }] },
    cloud: { label: 'Cloud', s: [{ p: [24,72, 12,66, 10,55, 18,47, 27,46, 27,34, 38,24, 52,23, 61,31, 63,37, 73,32, 85,36, 90,48, 86,60, 78,68, 62,72, 40,73, 26,72], c: [4, 9] }] },
    bubble: { label: 'Speech bubble', s: [{ p: [22,18, 50,13, 79,18, 88,38, 82,57, 60,63, 42,64, 28,82, 32,63, 17,57, 11,38, 21,19, 30,16], c: [6, 7, 8] }] },
    eye: { label: 'Eye', s: [{ p: [6,50, 22,36, 50,28, 78,36, 94,50, 78,64, 50,70, 22,64, 6,50, 4,48], c: [0, 4, 8] },
      { p: [50,36, 62,42, 64,54, 56,63, 44,63, 36,54, 38,42, 50,36, 54,37] }] },
    sprout: { label: 'Sprout', s: [{ p: [50,94, 50,80, 50,64, 50,48] }, { p: [50,64, 41,55, 30,50, 21,52, 28,59, 40,62, 50,64], c: [0, 3, 6] },
      { p: [50,50, 57,39, 69,32, 80,32, 75,42, 63,48, 50,50], c: [0, 3, 6] }] },
    sun: { label: 'Sun', s: [{ p: [50,31, 63,36, 69,50, 63,64, 50,69, 37,64, 31,50, 37,36, 50,31, 54,32] },
      { p: [50,8, 50,19], c: 'all' }, { p: [80,20, 72,28], c: 'all' }, { p: [92,50, 81,50], c: 'all' }, { p: [80,80, 72,72], c: 'all' },
      { p: [50,92, 50,81], c: 'all' }, { p: [20,80, 28,72], c: 'all' }, { p: [8,50, 19,50], c: 'all' }, { p: [20,20, 28,28], c: 'all' }] },
    house: { label: 'House', s: [{ p: [14,90, 14,46, 50,14, 86,46, 86,90, 13,90], c: 'all' }, { p: [42,90, 42,66, 58,66, 58,90], c: 'all' }] },
    search: { label: 'Magnifier', s: [{ p: [40,14, 58,20, 66,38, 58,56, 40,62, 22,56, 14,38, 22,20, 40,14, 45,15] }, { p: [57,57, 85,86], c: 'all' }] },
    envelope: { label: 'Envelope', s: [{ p: [12,26, 88,26, 88,76, 12,76, 12,25], c: 'all' }, { p: [13,28, 50,56, 87,28], c: 'all' }] },
    pencil: { label: 'Pencil', s: [{ p: [20,80, 26,62, 70,18, 82,30, 38,74, 20,80], c: 'all' }, { p: [27,62, 38,73], c: 'all' }, { p: [64,24, 76,36], c: 'all' }] },
    peaks: { label: 'Mountains', s: [{ p: [6,80, 34,34, 50,56, 64,40, 94,80], c: 'all' }, { p: [74,14, 82,17, 85,25, 81,32, 73,33, 67,28, 67,20, 74,14, 77,15] }] },
    waves: { label: 'Waves', s: [{ p: [6,40, 18,32, 30,40, 42,48, 54,40, 66,32, 78,40, 90,48, 96,44] }, { p: [6,62, 18,54, 30,62, 42,70, 54,62, 66,54, 78,62, 90,70, 96,66] }] },
    leaf: { label: 'Leaf', s: [{ p: [20,82, 28,52, 50,28, 84,16, 77,48, 55,72, 21,82], c: [0, 3] }, { p: [22,80, 46,56, 70,31] }] },
    infinity: { label: 'Infinity', s: [{ p: [50,50, 61,39, 77,36, 88,50, 77,64, 61,62, 50,50, 39,38, 23,36, 12,50, 23,64, 39,62, 50,50, 54,46] }] },
    question: { label: 'Question', s: [{ p: [34,30, 40,18, 52,14, 64,20, 66,32, 58,42, 50,50, 50,62] }, { p: [50,78, 50.5,79.5] }] },
    smile: { label: 'Smiley', s: [{ p: [50,10, 74,18, 88,40, 84,66, 64,86, 38,88, 16,72, 10,46, 22,22, 46,10, 54,11] }, { p: [37,38, 37,45] }, { p: [63,38, 63,45] },
      { p: [30,60, 40,70, 52,73, 64,69, 71,59] }] },
    spiral: { label: 'Spiral', s: [{ spiral: true }] },
    clock: { label: 'Clock', s: [{ p: [50,10, 74,18, 89,40, 85,66, 64,87, 38,88, 15,72, 10,46, 22,22, 46,10, 55,11] }, { p: [50,26, 50,50, 66,60], c: 'all' }] },
  };

  const saved = (() => { try { return JSON.parse(localStorage.getItem('riptide.pad') || '{}'); } catch { return {}; } })();
  const opt = { tool: 'pen', style: 'inkline', color: INK.Ink, width: 10, smooth: 55, pace: 'calm', join: false, ink: true, boil: false,
    mark: 'loop', doodle: 'bulb', size: 84, breathe: true, wobble: 30, node: 18, ...saved };
  const keep = () => { try { localStorage.setItem('riptide.pad', JSON.stringify(opt)); } catch {} };
  let on = false, gesture = null, joinTo = null, net = null, lastUp = null;

  // ----- small helpers -----
  const r1 = v => Math.round(v * 10) / 10;
  const rng = seed => { let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1; return () => (s = s * 16807 % 2147483647) / 2147483647; };
  const inkline = () => opt.style === 'inkline';
  const scaleK = () => Math.min(S.w, S.h) / 1080;
  const penWidth = () => r1(Math.max(1, inkline() ? opt.width * scaleK() : opt.width));
  const plen = pts => pts.reduce((n, p, i) => i ? n + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);
  const clampT = t => Math.max(0, Math.min(S.dur, t));
  const findL = ref => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === ref);
    if (!L) throw new Error(`No layer ${JSON.stringify(ref)}. Call get_project for ids.`); return L; };
  const colorOf = c => { if (c == null || c === '') return null; const n = Object.keys(INK).find(k => k.toLowerCase() === String(c).toLowerCase()); return n ? INK[n] : String(c); };

  // ----- strokes into paths -----
  // a moving average evens out the shake, then points that add nothing to the shape are dropped
  // (Ramer-Douglas-Peucker), then the rest are joined by curves through every point (Catmull-Rom, as Bezier curves)
  function smooth(pts, amount) {
    const n = Math.round(amount / 100 * 6); if (n < 1 || pts.length < 5) return pts;
    return pts.map((p, i) => {
      if (i === 0 || i === pts.length - 1) return p;
      let x = 0, y = 0, c = 0;
      for (let j = Math.max(0, i - n); j <= Math.min(pts.length - 1, i + n); j++) { x += pts[j][0]; y += pts[j][1]; c++; }
      return [x / c, y / c, p[2]];
    });
  }
  function simplify(pts, eps) {
    if (pts.length < 3) return pts;
    const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    let far = 0, at = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
      if (d > far) { far = d; at = i; }
    }
    if (far <= eps) return [pts[0], pts[pts.length - 1]];
    return [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)];
  }
  // a corner is a point given twice: the curve comes into it and leaves it straight
  function curve(pts, closed) {
    if (pts.length === 1) return `M${r1(pts[0][0])} ${r1(pts[0][1])}h.1`;
    let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
    const P = i => closed ? pts[(i + pts.length) % pts.length] : pts[Math.max(0, Math.min(pts.length - 1, i))];
    const last = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < last; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      if (p1[0] === p2[0] && p1[1] === p2[1]) continue;
      d += ` C${r1(p1[0] + (p2[0] - p0[0]) / 6)} ${r1(p1[1] + (p2[1] - p0[1]) / 6)} ${r1(p2[0] - (p3[0] - p1[0]) / 6)} ${r1(p2[1] - (p3[1] - p1[1]) / 6)} ${r1(p2[0])} ${r1(p2[1])}`;
    }
    return d + (closed ? 'Z' : '');
  }
  const cornered = (pts, c) => c ? pts.flatMap((p, i) => c === 'all' || c.includes(i) ? [p, p] : [p]) : pts;
  function shapeOf(strokes, width) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of strokes) for (const [x, y] of s.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const pad = width / 2 + 2; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const w = Math.max(4, x1 - x0), h = Math.max(4, y1 - y0);
    const pathd = strokes.map(s => curve(s.pts.map(([x, y]) => [x - x0, y - y0]), s.closed)).join(' ');
    return { x: r1(x0 + w / 2), y: r1(y0 + h / 2), w: r1(w), h: r1(h), vb: `0 0 ${r1(w)} ${r1(h)}`, pathd };
  }

  // ----- drawings: a path layer made of strokes, drawn on stroke by stroke -----
  // strokes: [{ pts: [[x, y], ...] in canvas pixels (corners given twice), closed, took (s the pen took), gap (s since the last) }]
  function makeDrawing(strokes, o = {}) {
    const closed = !!o.closed, width = o.width ?? penWidth(), color = colorOf(o.color) || opt.color;
    let L = o.join != null ? S.layers.find(l => l.id === o.join && l.drawn) : null;
    const add = strokes.filter(s => s.pts?.length).map(s => ({ pts: s.pts.map(p => [p[0], p[1]]), closed: !!s.closed || closed, took: s.took ?? null, gap: s.gap ?? null }));
    if (!add.length) throw new Error('nothing to draw: give each stroke two points or more');
    if (L) {
      // drawn into the last drawing: moved since, its strokes are where it is now
      const dx = L.p.x - L.drawnAt[0], dy = L.p.y - L.drawnAt[1];
      L.drawn.forEach(st => st.pts.forEach(p => { p[0] += dx; p[1] += dy; }));
      L.drawn.push(...add);
    } else {
      const ink = closed ? 0 : o.ink === false ? 0 : o.ink === true || o.ink == null ? 70 : Math.max(0, Math.min(100, +o.ink));
      L = makeLayer('path', { stroke: color, strokeWidth: closed ? 0 : width, pfill: closed, fill: colorOf(o.fill) || color, reveal: 1, ink,
        boil: o.boil ? (o.boil === true ? 1.5 : +o.boil) : 0 }, o.name || (closed ? 'Drawn shape' : ink ? 'Ink line' : 'Drawing'));
      L.drawn = add;
    }
    restyle(L);
    if (o.drawOn !== false && !L.p.pfill) keyDrawOn(L, { at: o.at ?? time, pace: o.pace, seconds: o.seconds, ease: o.ease });
    return L;
  }
  function restyle(L) { const shape = shapeOf(L.drawn, L.p.strokeWidth || penWidth()); Object.assign(L.p, shape); L.drawnAt = [shape.x, shape.y]; }
  // The pen's pace (each stroke as long as it took, the lifts between them kept short) or a calm one (the whole
  // drawing in a set time, sineInOut): either way stroke by stroke, in the order the pen made them.
  function keyDrawOn(L, o = {}) {
    const st = L.drawn, lens = st.map(s => plen(s.pts)), total = lens.reduce((a, b) => a + b, 0) || 1, at = clampT(o.at ?? time);
    delete L.keys.reveal; L.p.reveal = 1;
    if (S.dur - at < .1) return;
    const hand = (o.pace ?? opt.pace) === 'hand' && st.every(s => s.took > 0);
    if (hand) {
      let t = 0, acc = 0; const ks = [];
      st.forEach((s, i) => { if (i) t += Math.min(.35, Math.max(.05, s.gap ?? .15)); ks.push([t, acc / total]); t += Math.min(4, s.took); acc += lens[i]; ks.push([t, acc / total]); });
      const k = Math.min(1, (S.dur - at) / (t || 1));
      ks.forEach(([dt, v]) => setKey(L, 'reveal', at + dt * k, v, 'linear'));
      return;
    }
    const sec = Math.max(.1, +(o.seconds ?? CALM.drawing));
    setKey(L, 'reveal', at, 0, o.ease || 'sineInOut'); setKey(L, 'reveal', Math.min(S.dur, at + sec), 1);
  }
  // A line leaves as an eraser takes it, along the pen's own path from where it started: never undrawn.
  function eraseOut(L, at = time, seconds = .6) {
    if (!PROPS[L.type].includes('erase')) throw new Error(`${L.name} is a ${L.type}: only lines, arcs and waves are erased`);
    delete L.keys.erase; L.p.erase = 0; at = clampT(at);
    setKey(L, 'erase', at, 0, 'sineInOut'); setKey(L, 'erase', Math.min(S.dur, at + seconds), 1);
  }

  // ----- marks: a loose pen loop, an underline, an arrow, a tick, a cross -----
  // box: { x, y, w, h } (centre); from, to: [x, y]. Points in canvas pixels, never quite geometric.
  function markStrokes(kind, box, seed = 1, from, to) {
    const R = rng(seed), j = (v, a) => v + (R() - .5) * 2 * a;
    const { x: cx, y: cy, w, h } = box;
    if (kind === 'loop') {
      // round the thing with room to spare, the pen running 15 to 35 degrees past where it started, a little wider
      // as it goes so the ends never meet: never a true ellipse
      const rx = w / 2 * 1.14 + 14, ry = h / 2 * 1.32 + 14, a0 = -2.5 + R() * .7, over = (15 + R() * 20) * Math.PI / 180;
      const ph1 = R() * 6.3, ph2 = R() * 6.3, tilt = (R() - .5) * .14, n = 30, pts = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n, a = a0 - (Math.PI * 2 + over) * u, wob = 1 + .05 * Math.sin(2 * a + ph1) + .03 * Math.sin(3 * a + ph2), grow = 1 + .08 * (u - .5);
        const x = Math.cos(a) * rx * wob * grow, y = Math.sin(a) * ry * wob * grow;
        pts.push([cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
      }
      return [{ pts }];
    }
    if (kind === 'underline') {
      const [x0, y0] = from || [cx - w / 2 - w * .04, cy + h / 2 + Math.max(8, h * .14)], [x1, y1] = to || [cx + w / 2 + w * .03, y0 - Math.max(2, w * .012)];
      const len = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / len, ny = (x1 - x0) / len, n = 9, sag = (R() * .5 + .5) * Math.min(14, len * .025), pts = [];
      for (let i = 0; i <= n; i++) { const u = i / n, s = Math.sin(u * Math.PI) * sag + Math.sin(u * 9 + R() * 2) * Math.min(2.2, len * .004);
        pts.push([x0 + (x1 - x0) * u + nx * s, y0 + (y1 - y0) * u + ny * s]); }
      return [{ pts }];
    }
    if (kind === 'arrow') {
      const [x0, y0] = from || [cx - w / 2, cy + h / 4], [x1, y1] = to || [cx + w / 2, cy - h / 4];
      const len = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / len, uy = (y1 - y0) / len, nx = -uy, ny = ux, bend = (R() - .3) * len * .14;
      const shaft = [0, .3, .65, 1].map(u => [x0 + (x1 - x0) * u + nx * Math.sin(u * Math.PI) * bend, y0 + (y1 - y0) * u + ny * Math.sin(u * Math.PI) * bend]);
      // the head follows the shaft's last direction
      const [ex, ey] = shaft[3], [px, py] = shaft[2], dl = Math.hypot(ex - px, ey - py) || 1, dx = (ex - px) / dl, dy = (ey - py) / dl;
      const hl = Math.min(60, Math.max(14, len * .16)), a = .5 + R() * .12;
      const side = s => [ex - hl * (dx * Math.cos(a) - s * dy * Math.sin(a)), ey - hl * (dy * Math.cos(a) + s * dx * Math.sin(a))];
      return [{ pts: shaft }, { pts: cornered([side(1), [ex, ey], side(-1)], 'all') }];
    }
    if (kind === 'check') {
      const s = Math.min(w, h), pts = [[j(cx - s * .38, s * .02), j(cy + s * .02, s * .02)], [j(cx - s * .1, s * .03), cy + s * .3], [j(cx + s * .42, s * .03), j(cy - s * .36, s * .03)]];
      return [{ pts: cornered(pts, 'all') }];
    }
    if (kind === 'cross') {
      const s = Math.min(w, h) * .42;
      return [{ pts: cornered([[j(cx - s, 3), j(cy - s, 3)], [j(cx + s, 3), j(cy + s * 1.04, 3)]], 'all') },
        { pts: cornered([[j(cx + s * 1.02, 3), j(cy - s, 3)], [j(cx - s * .96, 3), j(cy + s, 3)]], 'all') }];
    }
    throw new Error(`Unknown mark "${kind}". Marks: ${MARKS.map(m => m[0]).join(', ')}`);
  }
  function makeMark(kind, box, o = {}) {
    const strokes = markStrokes(kind, box, o.seed ?? Math.floor(Math.random() * 9999), o.from, o.to);
    const names = { loop: 'Loop', underline: 'Underline', arrow: 'Arrow', check: 'Tick', cross: 'Cross' };
    return makeDrawing(strokes, { ...o, pace: 'calm', seconds: o.seconds ?? CALM[kind], boil: false, name: o.name || names[kind] });
  }
  const boxOf = L => { const { o, w, h } = bounds(L, time); return { x: o.x, y: o.y, w: w * Math.abs(o.scale * o.sx), h: h * Math.abs(o.scale * o.sy) }; };

  // ----- doodles: the ready one-line drawings, placed in a box and made a little uneven -----
  function doodleStrokes(name, box, seed = 1, uneven = 1) {
    const D = DOODLES[name]; if (!D) throw new Error(`No doodle "${name}". Doodles: ${Object.keys(DOODLES).join(', ')}`);
    const R = rng(seed), size = Math.min(box.w, box.h), k = size / 100, x0 = box.x - size / 2, y0 = box.y - size / 2;
    return D.s.map(st => {
      let pts = [];
      if (st.spiral) for (let i = 0; i <= 40; i++) { const u = i / 40, a = u * Math.PI * 5, r = 3 + u * 40; pts.push([50 + Math.cos(a) * r, 50 + Math.sin(a) * r]); }
      else for (let i = 0; i < st.p.length; i += 2) pts.push([st.p[i], st.p[i + 1]]);
      pts = pts.map(([x, y]) => [x0 + (x + (R() - .5) * 2 * uneven) * k, y0 + (y + (R() - .5) * 2 * uneven) * k]);
      return { pts: cornered(pts, st.c) };
    });
  }
  function makeDoodle(name, box, o = {}) {
    return makeDrawing(doodleStrokes(name, box, o.seed ?? Math.floor(Math.random() * 9999), o.uneven ?? 1),
      { ...o, pace: 'calm', seconds: o.seconds ?? CALM.drawing, name: o.name || DOODLES[name].label });
  }
  const doodleSVG = name => { const d = doodleStrokes(name, { x: 50, y: 50, w: 100, h: 100 }, 3, 0).map(s => curve(s.pts)).join(' ');
    return `<svg viewBox="-6 -6 112 112"><path d="${d}" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`; };

  // ----- blobs: a soft clay shape that breathes (its outline morphing across the scene) -----
  function makeBlob(box, o = {}) {
    const L = makeLayer('blob', { x: r1(box.x), y: r1(box.y), w: r1(Math.max(8, box.w)), h: r1(Math.max(8, box.h)), fill: colorOf(o.color) || INK.Clay,
      points: o.points ?? 9, wobble: o.wobble ?? opt.wobble, seed: o.seed ?? 1 + Math.floor(Math.random() * 998), morph: 0, strokeWidth: 0,
      boil: o.boil === false ? 0 : +(o.boil ?? 1.6) }, o.name || 'Blob'); L.pad = 1;
    const at = clampT(o.at ?? time);
    if (o.breathe !== false && S.dur - at > .2) { setKey(L, 'morph', at, 0, 'sineInOut'); setKey(L, 'morph', S.dur, 30); }
    if (o.iris) { setKey(L, 'h', at, 0, 'expoInOut'); setKey(L, 'h', Math.min(S.dur, at + 1.2), L.p.h); }
    return L;
  }
  // a transition in the hand-drawn look: the blob grows to fill the frame
  function growToFill(L, at = time) {
    at = clampT(at); const s = state(L, at).scale;
    setKey(L, 'scale', at, s, 'expoInOut'); setKey(L, 'scale', Math.min(S.dur, at + .8), s * 4);
  }

  // ----- networks: lines joining nodes draw on, then the nodes pop in 60 ms apart -----
  function makeNetwork(nodes, links, o = {}) {
    if (!Array.isArray(nodes) || nodes.length < 2) throw new Error('a network needs two nodes or more');
    links = links?.length ? links : nodes.slice(1).map((_, i) => [i, i + 1]);
    const nr = (o.node_size ?? opt.node) * scaleK() / 2, R = rng(o.seed ?? 7), at = clampT(o.at ?? time);
    const strokes = links.map(([a, b]) => {
      const A = nodes[a], B = nodes[b]; if (!A || !B) throw new Error(`link [${a}, ${b}] joins a node that is not there (nodes are numbered from 0)`);
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / len, uy = (B[1] - A[1]) / len, bend = (R() - .5) * len * .1, gap = Math.min(len / 3, nr * 1.6);
      return { pts: [[A[0] + ux * gap, A[1] + uy * gap], [(A[0] + B[0]) / 2 - uy * bend, (A[1] + B[1]) / 2 + ux * bend], [B[0] - ux * gap, B[1] - uy * gap]] };
    });
    const sec = o.seconds ?? Math.max(CALM.network, Math.min(1.6, links.length * .3));
    const lines = makeDrawing(strokes, { color: o.color, width: o.width, ink: o.ink ?? true, pace: 'calm', seconds: sec, at, name: o.name ? `${o.name} lines` : 'Network lines' });
    const t0 = Math.min(S.dur, at + sec + .05), color = colorOf(o.node_color) || colorOf(o.color) || opt.color, made = [lines];
    nodes.forEach(([x, y], i) => {
      const N = makeLayer('ellipse', { x: r1(x), y: r1(y), w: r1(nr * 2), h: r1(nr * 2), fill: color, strokeWidth: 0 }, `${o.name || 'Network'} node ${i + 1}`); N.pad = 1;
      const t = Math.min(S.dur, t0 + i * .06); setKey(N, 'scale', t, 0, 'backOut'); setKey(N, 'scale', Math.min(S.dur, t + .35), 1); made.push(N);
    });
    return made;
  }

  // ----- handwriting: Caveat 700, a little off level, written on left to right -----
  function writeByHand(text, x, y, o = {}) {
    text = String(text ?? '').trim(); if (!text) throw new Error('nothing to write');
    const size = Math.round((o.size ?? Math.max(70, opt.size)) * scaleK()), R = rng(o.seed ?? text.length * 31 + Math.floor(x));
    const L = makeLayer('text', { x: r1(x), y: r1(y), text, font: o.font || 'Caveat', weight: 700, size, fill: colorOf(o.color) || opt.color, align: 'center',
      rotation: o.rotate ?? r1(R() * 8 - 4), strokeWidth: 0 }, o.name || 'Handwriting'); L.pad = 1;
    Fonts.ensure(L.p.font, 700);
    const at = clampT(o.at ?? time), sec = o.seconds ?? Math.max(.5, Math.min(2.2, text.length * .06));
    if (S.dur - at > .1) { setKey(L, 'reveal', at, 0, 'sineInOut'); setKey(L, 'reveal', Math.min(S.dur, at + sec), 1); }
    return L;
  }

  // ----- settings: the field and the blob a hand-drawn scene sits on -----
  function setting(kind, o = {}) {
    if (!SETTINGS.some(s => s[0] === kind)) throw new Error(`Unknown setting "${kind}". Settings: ${SETTINGS.map(s => s[0]).join(', ')}`);
    // one setting at a time: the last one's layers go
    S.layers = S.layers.filter(L => !L.setting);
    const m = Math.min(S.w, S.h), at = clampT(o.at ?? 0), made = [], box = (w, h) => ({ x: S.w / 2, y: S.h / 2, w: m * w, h: m * h });
    if (kind === 'lens') {
      S.bg = INK.Night;
      const R = rng(o.seed ?? 11), n = Math.round(60 * S.w * S.h / (1080 * 1080)), k = scaleK();
      let d = ''; for (let i = 0; i < n; i++) { const x = R() * S.w, y = R() * S.h, r = r1((1.2 + R() * 2.4) * k); d += `M${r1(x - r)} ${r1(y)}a${r} ${r} 0 1 0 ${r1(2 * r)} 0a${r} ${r} 0 1 0 ${r1(-2 * r)} 0`; }
      made.push(makeLayer('path', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, vb: `0 0 ${S.w} ${S.h}`, pathd: d, pfill: true, fill: INK.Chalk, stroke: INK.Chalk, strokeWidth: 0, opacity: .55, reveal: 1 }, 'Chalk specks'));
      made.push(makeBlob(box(.72, .66), { color: INK.Oat, at, iris: true, name: 'Lens', seed: o.seed }));
      made.push(makeBlob(box(.4, .36), { color: INK.Clay, at: at + .2, iris: true, name: 'Lens inside', seed: (o.seed ?? 5) + 3, wobble: 24 }));
    } else {
      S.bg = { clay: INK.Oat, paper: INK.Paper, chalk: INK.Tide, lilac: INK.Lilac }[kind];
      made.push(makeBlob(box(.64, .6), { color: kind === 'clay' || kind === 'paper' ? INK.Clay : INK.Chalk, at, name: 'Setting blob', seed: o.seed }));
    }
    made.forEach(L => { L.setting = true; S.layers.splice(S.layers.indexOf(L), 1); });
    S.layers.unshift(...made);
    return made;
  }

  // ----- erasing a stroke out of a drawing -----
  function strokeAt(px, py) {
    for (let i = S.layers.length - 1; i >= 0; i--) {
      const L = S.layers[i]; if (!L.drawn || !visibleAt(L, time) || L.locked) continue;
      const dx = L.p.x - L.drawnAt[0], dy = L.p.y - L.drawnAt[1], tol = (L.p.strokeWidth || 4) / 2 + 10;
      for (let s = L.drawn.length - 1; s >= 0; s--) {
        const pts = L.drawn[s].pts;
        if (L.drawn[s].closed) { const xs = pts.map(p => p[0] + dx), ys = pts.map(p => p[1] + dy);
          if (px >= Math.min(...xs) && px <= Math.max(...xs) && py >= Math.min(...ys) && py <= Math.max(...ys)) return [L, s]; continue; }
        for (let k = 1; k < pts.length; k++) {
          const ax = pts[k - 1][0] + dx, ay = pts[k - 1][1] + dy, bx = pts[k][0] + dx, by = pts[k][1] + dy, l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
          const u = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l2));
          if (Math.hypot(px - ax - u * (bx - ax), py - ay - u * (by - ay)) <= tol) return [L, s];
        }
      }
    }
    return null;
  }
  function eraseStroke(px, py) {
    const hit = strokeAt(px, py); if (!hit) return status('Nothing drawn there: click on a stroke');
    const [L, s] = hit, dx = L.p.x - L.drawnAt[0], dy = L.p.y - L.drawnAt[1];
    if (L.drawn.length === 1) { S.layers.splice(S.layers.indexOf(L), 1); if (sel === L.id) sel = null; refresh(); return status(`Erased ${L.name}`); }
    const ks = L.keys.reveal, at = ks?.[0]?.t;
    L.drawn.forEach(st => st.pts.forEach(p => { p[0] += dx; p[1] += dy; }));
    L.drawn.splice(s, 1); restyle(L);
    if (at != null) keyDrawOn(L, { at, pace: ks.length > 2 ? 'hand' : 'calm', seconds: (ks[ks.length - 1].t - at) || CALM.drawing });
    refresh(); status(`Took a stroke out of ${L.name}`);
  }

  // ----- the pad: a rail of tools, a bar of settings, a preview over the canvas -----
  const stage = document.getElementById('stage');
  const rail = document.createElement('div'); rail.id = 'padrail'; rail.hidden = true;
  const bar = document.createElement('div'); bar.id = 'drawbar'; bar.hidden = true;
  const preview = document.createElement('canvas'); preview.id = 'drawpreview'; preview.hidden = true;
  stage.append(preview, rail, bar);
  function paintRail() {
    rail.innerHTML = TOOLS.map(([id, label, tip, icon], i) => `<button data-tool="${id}" class="${opt.tool === id ? 'on' : ''}" title="${tip}  (${i + 1})">${ic(icon)}<span>${label}</span></button>`).join('') +
      `<span class="grow"></span><button data-act="undo" title="Undo the last stroke  (${isMac ? '⌘' : 'Ctrl'}Z)">${ic('<path d="M5 6h5.2a3 3 0 0 1 0 6H7M5 6l2.4-2.4M5 6l2.4 2.4"/>')}<span>Undo</span></button>
      <button data-act="done" class="done" title="Put the pen down  (D or Esc)">${ic('<path d="M3.5 8.5l3 3 6-7"/>')}<span>Done</span></button>`;
  }
  const seg = (k, items) => `<div class="seg">${items.map(([v, l, t]) => `<button data-set="${k}" data-v="${v}" class="${String(opt[k]) === String(v) ? 'on' : ''}"${t ? ` title="${t}"` : ''}>${l}</button>`).join('')}</div>`;
  const num = (k, label, min, max, tip) => `<label class="num" title="${tip}">${label} <input type="range" min="${min}" max="${max}" value="${opt[k]}" data-k="${k}"><b>${opt[k]}</b></label>`;
  const tog = (k, label, tip) => `<button class="tog ${opt[k] ? 'on' : ''}" data-tog="${k}" title="${tip}">${label}</button>`;
  function paintBar() {
    const sw = inkline() ? Object.entries(INK) : FREE.map(c => [c, c]);
    const colours = `<div class="sw">${sw.map(([n, c]) => `<button data-color="${c}" style="background:${c}" class="${opt.color.toLowerCase() === c ? 'on' : ''}" title="${n}"></button>`).join('')}
      ${inkline() ? '' : `<label class="pick" title="Any colour"><input type="color" value="${opt.color}"></label>`}</div>`;
    const t = opt.tool, L = cur();
    const pace = seg('pace', [['calm', 'Calm', 'Each drawing draws on in 1.4 s, sineInOut'], ['hand', 'My hand', 'Draws on at the pace you drew it']]);
    const parts = {
      pen: [num('width', 'Width', 1, 60, inkline() ? 'How thick the line is, at 1080 (scaled to this canvas)' : 'How thick the line is'), num('smooth', 'Smooth', 0, 100, 'How much a shaky stroke is smoothed'), pace,
        tog('join', 'Join', 'Add each stroke to the last drawing, as one layer that draws on stroke by stroke'), tog('ink', 'Ink', 'A brush pen: fine where it lands and lifts, swelling between'), tog('boil', 'Boil', 'The line trembles, redrawn by hand every frame (Inkline keeps lines still)')],
      shape: [num('smooth', 'Smooth', 0, 100, 'How much a shaky stroke is smoothed'), tog('boil', 'Boil', 'The edge trembles, redrawn by hand every frame')],
      blob: [num('wobble', 'Wobble', 0, 60, 'How far the blob is pushed out of round (Inkline: 25 to 40)'), tog('breathe', 'Breathe', 'Its outline morphs slowly across the scene'),
        `<button class="tb small" data-act="grow" ${L?.type === 'blob' ? '' : 'disabled'} title="The selected blob grows to fill the frame at the playhead (0.8 s): a hand-drawn transition">Grow to fill</button>`],
      mark: [seg('mark', MARKS), num('width', 'Width', 1, 60, 'How thick the line is')],
      net: [num('width', 'Width', 1, 60, 'How thick the lines are'), num('node', 'Nodes', 4, 60, 'How big each node is, at 1080'),
        `<button class="tb small" data-act="finish" ${net?.nodes.length > 1 ? '' : 'disabled'} title="Make the network (Enter)">Finish network</button>`],
      write: [num('size', 'Size', 40, 240, 'Letter size at 1080 (Inkline: 70 or more)')],
      doodle: [`<div class="doodles">${Object.entries(DOODLES).map(([k, D]) => `<button data-doodle="${k}" class="${opt.doodle === k ? 'on' : ''}" title="${D.label}">${doodleSVG(k)}</button>`).join('')}</div>`, num('width', 'Width', 1, 60, 'How thick the line is')],
      erase: [`<span class="hint">Click a stroke to take it out of its drawing</span>`],
    };
    const drawing = L?.type === 'path' || L?.type === 'arc' || L?.type === 'wave';
    bar.innerHTML = `<div class="padrow">${seg('style', [['inkline', 'Inkline', 'The hand-drawn look: its palette, widths at 1080, calm draw-ons, still lines'], ['free', 'Free', 'Any colour, the pen\'s own pace']])}${colours}</div>
      <div class="padrow">${parts[t].join('')}<span class="sep"></span>
      <button class="tb small" data-act="setting" title="Put the scene on a hand-drawn setting: a field and a blob that breathes">Setting…</button>
      <button class="tb small" data-act="eraseout" ${drawing ? '' : 'disabled'} title="The selected line is erased along its own path, from the playhead (0.6 s)">Erase out</button></div>`;
  }
  // the canvas steps aside for the bar, however tall the chosen tool makes it
  function paint() { paintRail(); paintBar(); if (on) { stage.style.setProperty('--padb', bar.offsetHeight + 'px'); requestAnimationFrame(place); } }
  function setTool(t) { if (net && t !== 'net') finishNet(); opt.tool = t; keep(); paint(); drawPreview(); status(TOOLS.find(x => x[0] === t)[2]); }

  rail.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) return setTool(b.dataset.tool);
    if (b.dataset.act === 'undo') { if (net?.nodes.length) { net.nodes.pop(); net.links = net.links.filter(l => l[0] < net.nodes.length && l[1] < net.nodes.length); net.last = net.nodes.length - 1; if (!net.nodes.length) net = null; paintBar(); return drawPreview(); } return undoRedo(-1); }
    if (b.dataset.act === 'done') toggle(false);
  });
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.set) { opt[b.dataset.set] = b.dataset.v;
      if (b.dataset.set === 'style') { opt.color = inkline() ? INK.Ink : FREE[0]; if (inkline()) { opt.boil = false; opt.pace = 'calm'; } } }
    else if (b.dataset.color) opt.color = b.dataset.color;
    else if (b.dataset.tog) opt[b.dataset.tog] = !opt[b.dataset.tog];
    else if (b.dataset.doodle) opt.doodle = b.dataset.doodle;
    else if (b.dataset.act === 'finish') return finishNet();
    else if (b.dataset.act === 'grow') { const L = cur(); if (L?.type === 'blob') { growToFill(L); refresh(); status(`${L.name} grows to fill the frame from ${fmtTime(time)}`); } return; }
    else if (b.dataset.act === 'eraseout') { const L = cur(); if (L) { eraseOut(L); refresh(); status(`${L.name} is erased from ${fmtTime(time)}`); } return; }
    else if (b.dataset.act === 'setting') return UI.menu(b, SETTINGS.map(([value, label]) => ({ value, label })), null, v => { setting(v); refresh(); status(`Setting: ${SETTINGS.find(s => s[0] === v)[1]}`); });
    else if (!b.dataset.set) return;
    keep(); paint();
  });
  bar.addEventListener('input', e => {
    const t = e.target;
    if (t.type === 'color') { opt.color = t.value; keep(); return; }
    if (t.dataset.k) { opt[t.dataset.k] = +t.value; t.nextElementSibling.textContent = t.value; keep(); }
  });
  bar.addEventListener('change', e => { if (e.target.type === 'color') paintBar(); });
  // keys typed into the pad's own controls are its own
  bar.addEventListener('keydown', e => e.stopPropagation());

  function toggle(v) {
    on = v ?? !on;
    if (!on && net) finishNet();
    document.body.classList.toggle('drawing', on);
    bar.hidden = rail.hidden = preview.hidden = !on;
    document.getElementById('drawTool')?.classList.toggle('on', on);
    if (on) { joinTo = null; paint(); status('Draw: pick a tool on the left. D, Esc or Done when you are finished'); }
    else status('Put the pen down');
  }

  // the preview sits exactly over the canvas, in screen pixels
  function place() {
    const r = cv.getBoundingClientRect(), s = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(preview.style, { left: r.left - s.left + 'px', top: r.top - s.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (preview.width !== w || preview.height !== h) { preview.width = w; preview.height = h; }
    drawPreview();
  }
  addEventListener('resize', () => { if (on) place(); });
  // the faint lines follow the playhead
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { const r = rendered.apply(this, a); if (on && !gesture) drawPreview(); return r; };
  new ResizeObserver(() => { if (on) place(); }).observe(cv);

  const gBox = g => ({ x: (g.x0 + g.x1) / 2, y: (g.y0 + g.y1) / 2, w: Math.abs(g.x1 - g.x0), h: Math.abs(g.y1 - g.y0) });
  const tiny = g => Math.hypot(g.x1 - g.x0, g.y1 - g.y0) < 8;
  const strokePaths = strokes => strokes.map(s => curve(s.pts, s.closed)).join(' ');
  // when something the pad made, not yet begun at the playhead, has fully come in
  const fullAt = L => {
    const o = state(L, time);
    for (const [k, out, done] of [['reveal', v => v <= .001, v => v >= .999], ['scale', v => v <= .001, v => v > .001], ['h', v => v <= 1, v => v > 1]]) {
      const ks = L.keys[k]; if (!ks?.length || !out(o[k])) continue;
      const q = ks.filter(q => q.t > time && done(q.v)).sort((a, b) => a.t - b.t)[0]; if (q) return q.t;
    }
    return null;
  };
  const ghost = document.createElement('canvas');
  function drawPreview() {
    const g2 = preview.getContext('2d'), k = preview.width / S.w;
    g2.clearRect(0, 0, preview.width, preview.height);
    g2.save(); g2.scale(k, k); g2.lineCap = g2.lineJoin = 'round'; g2.strokeStyle = g2.fillStyle = opt.color; g2.lineWidth = penWidth();
    const g = gesture;
    const pathOf = st => { try { return new Path2D(strokePaths(st)); } catch { return null; } };
    if (g?.pts?.length > 1) {
      g2.beginPath(); g.pts.forEach(([x, y], i) => i ? g2.lineTo(x, y) : g2.moveTo(x, y));
      if (g.tool === 'shape') { g2.closePath(); g2.globalAlpha = .85; g2.fill(); } else g2.stroke();
    } else if (g && !g.pts && !tiny(g)) {
      const b = gBox(g);
      if (g.tool === 'blob') { g2.globalAlpha = .7; g2.beginPath(); g2.ellipse(b.x, b.y, b.w / 2, b.h / 2, 0, 0, Math.PI * 2); g2.fill(); }
      else if (g.tool === 'doodle') { const P = pathOf(doodleStrokes(opt.doodle, b, g.seed)); if (P) g2.stroke(P); }
      else if (g.tool === 'mark') { const line = opt.mark === 'underline' || opt.mark === 'arrow';
        const P = pathOf(markStrokes(opt.mark, b, g.seed, line ? [g.x0, g.y0] : null, line ? [g.x1, g.y1] : null)); if (P) g2.stroke(P); }
    }
    // what the pad made that has not come in yet at the playhead shows faintly as it will be, so a line drawn at
    // the start of its draw-on never seems to vanish
    if (!playing) {
      const due = S.layers.map(L => (L.drawn || L.pad) && visibleAt(L, time) ? [L, fullAt(L)] : null).filter(x => x?.[1] != null);
      if (due.length) {
        if (ghost.width !== preview.width || ghost.height !== preview.height) { ghost.width = preview.width; ghost.height = preview.height; }
        const gc = ghost.getContext('2d'); gc.setTransform(1, 0, 0, 1, 0, 0); gc.clearRect(0, 0, ghost.width, ghost.height); gc.setTransform(k, 0, 0, k, 0, 0);
        for (const [L, t] of due) { gc.save(); try { drawLayer(gc, L, t); } catch {} gc.restore(); }
        g2.save(); g2.setTransform(1, 0, 0, 1, 0, 0); g2.globalAlpha = .22; g2.drawImage(ghost, 0, 0); g2.restore();
      }
    }
    if (net) {
      g2.setLineDash([penWidth() * 1.2, penWidth() * 1.6]);
      for (const [a, b] of net.links) { g2.beginPath(); g2.moveTo(...net.nodes[a]); g2.lineTo(...net.nodes[b]); g2.stroke(); }
      g2.setLineDash([]); const r = opt.node * scaleK() / 2;
      net.nodes.forEach(([x, y], i) => { g2.beginPath(); g2.arc(x, y, i === net.last ? r * 1.35 : r, 0, Math.PI * 2); g2.fill(); });
    }
    g2.restore();
  }

  // ----- the gestures -----
  function finishPen(g) {
    if (!g.pts || g.pts.length < 2) return;
    const raw = g.pts, eps = .4 + opt.smooth / 100 * 2.6, pts = simplify(smooth(raw, opt.smooth), eps), closed = g.tool === 'shape';
    const took = Math.max(.25, (raw[raw.length - 1][2] - raw[0][2]) / 1000), gap = g.lastUp ? (raw[0][2] - g.lastUp) / 1000 : null;
    const L = makeDrawing([{ pts, closed, took, gap }], { closed, join: opt.join && !closed ? joinTo : null, ink: opt.ink, boil: opt.boil,
      drawOn: !closed, pace: inkline() ? opt.pace : 'hand' });
    joinTo = L.id; sel = L.id; selKey = null; selKeys = []; lastUp = raw[raw.length - 1][2]; refresh();
  }
  function finishGesture(g) {
    if (g.tool === 'pen' || g.tool === 'shape') return finishPen(g);
    let L = null, b = gBox(g);
    if (g.tool === 'blob') {
      if (tiny(g)) { const m = Math.min(S.w, S.h) * .4; b = { x: g.x0, y: g.y0, w: m, h: m * .92 }; }
      L = makeBlob(b, { color: opt.color === INK.Ink && inkline() ? INK.Clay : opt.color, breathe: opt.breathe, wobble: opt.wobble, boil: inkline() ? 1.6 : 0 });
    } else if (g.tool === 'doodle') {
      if (tiny(g)) { const m = Math.min(S.w, S.h) * .34; b = { x: g.x0, y: g.y0, w: m, h: m }; }
      L = makeDoodle(opt.doodle, b, { seed: g.seed, ink: opt.ink, boil: inkline() ? false : opt.boil });
    } else if (g.tool === 'mark') {
      const line = opt.mark === 'underline' || opt.mark === 'arrow';
      if (tiny(g)) {
        // a click marks the layer under it
        const hit = hitLayer(g.x0, g.y0); if (!hit) return status('Drag to mark, or click a layer to mark it');
        L = makeMark(opt.mark, boxOf(hit), { seed: g.seed });
      } else L = makeMark(opt.mark, b, { seed: g.seed, from: line ? [g.x0, g.y0] : null, to: line ? [g.x1, g.y1] : null });
    }
    if (L) { sel = L.id; selKey = null; selKeys = []; refresh(); }
  }
  function netClick(x, y, shift) {
    const r = opt.node * scaleK();
    net ||= { nodes: [], links: [], last: -1 };
    const near = net.nodes.findIndex(([nx, ny]) => Math.hypot(nx - x, ny - y) < Math.max(14, r * 1.4));
    if (near >= 0) net.last = near;                 // branch from a node already there
    else {
      net.nodes.push([x, y]); const i = net.nodes.length - 1;
      const from = shift && i > 0 ? net.nodes.slice(0, -1).reduce((best, p, j) => Math.hypot(p[0] - x, p[1] - y) < Math.hypot(net.nodes[best][0] - x, net.nodes[best][1] - y) ? j : best, 0) : net.last;
      if (from >= 0) net.links.push([from, i]);
      net.last = i;
    }
    paintBar(); drawPreview();
  }
  function finishNet() {
    const n = net; net = null; drawPreview(); if (on) paintBar();
    if (!n || n.nodes.length < 2 || !n.links.length) return;
    const made = makeNetwork(n.nodes, n.links, { color: opt.color, width: penWidth(), ink: opt.ink });
    sel = made[0].id; refresh(); status(`Network: ${n.nodes.length} nodes; the lines draw on, then the nodes pop in`);
  }
  async function writeAt(x, y) {
    const text = await UI.prompt('Write by hand', '', 'Write'); if (!text?.trim()) return;
    const L = writeByHand(text, x, y, { color: opt.color }); sel = L.id; refresh();
  }

  // the pen on the canvas: before the canvas's own handling, which would select and move layers
  cv.addEventListener('pointerdown', e => {
    if (!on || e.button !== 0) return;
    e.stopImmediatePropagation(); e.preventDefault(); place();
    const [x, y] = toCanvas(e), t = opt.tool;
    if (t === 'net') return netClick(x, y, e.shiftKey);
    if (t === 'write') return void writeAt(x, y);
    if (t === 'erase') return eraseStroke(x, y);
    gesture = { tool: t, x0: x, y0: y, x1: x, y1: y, seed: Math.floor(Math.random() * 9999), lastUp: t === 'pen' && opt.join ? lastUp : null,
      pts: t === 'pen' || t === 'shape' ? [[x, y, performance.now()]] : null };
    try { cv.setPointerCapture(e.pointerId); } catch {}
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!on || !gesture) return;
    e.stopImmediatePropagation();
    const [x, y] = toCanvas(e), g = gesture;
    if (g.pts) { const [px, py] = g.pts[g.pts.length - 1]; if (Math.hypot(x - px, y - py) < .75) return; g.pts.push([x, y, performance.now()]); }
    g.x1 = x; g.y1 = y; drawPreview();
  }, true);
  cv.addEventListener('pointerup', e => { if (!on || !gesture) return; e.stopImmediatePropagation(); const g = gesture; gesture = null; drawPreview(); finishGesture(g); }, true);
  cv.addEventListener('pointercancel', () => { gesture = null; drawPreview(); }, true);
  addEventListener('keydown', e => {
    if (!on || document.querySelector('.modal-wrap, .palette') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
    if (e.key === 'Escape') { e.stopImmediatePropagation(); if (net) { net = null; paintBar(); drawPreview(); return status('Network dropped'); } return toggle(false); }
    if (e.key === 'Enter' && net) { e.preventDefault(); e.stopImmediatePropagation(); return finishNet(); }
    if (!e.metaKey && !e.ctrlKey && !e.altKey && /^[1-8]$/.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); setTool(TOOLS[+e.key - 1][0]); }
  }, true);

  document.getElementById('drawTool').onclick = () => toggle();

  // ----- for agents: the same pen, through the live link -----
  const at = a => a.at_time != null ? beatTime(a.at_time) : time;
  const toBox = (b, what = 'box') => { if (b == null) return null;
    const [x, y, w, h] = Array.isArray(b) ? b : [b.x, b.y, b.w ?? b.width, b.h ?? b.height];
    if (![x, y, w, h].every(v => v != null && isFinite(+v))) throw new Error(`${what} is [x, y, w, h]: the centre, then the size, in canvas pixels`); return { x: +x, y: +y, w: +w, h: +h }; };
  const widthOf = a => a.width != null ? +a.width * (a.style === 'free' ? 1 : scaleK()) : 10 * scaleK();
  const said = (msg, extra) => { refresh(); status('Agent: ' + msg); return { ok: true, message: msg, ...extra }; };
  const info = L => ({ id: L.id, name: L.name, x: L.p.x, y: L.p.y, w: L.p.w, h: L.p.h });
  Object.assign(LIVE.ops, {
    draw: a => {
      let L;
      if (a.doodle) {
        const m = Math.min(S.w, S.h) * .4, b = toBox(a.box) || { x: S.w / 2, y: S.h / 2, w: m, h: m };
        L = makeDoodle(a.doodle, b, { color: a.color ?? INK.Ink, width: widthOf(a), at: at(a), seconds: a.seconds, ease: a.ease, ink: a.ink, uneven: a.uneven, seed: a.seed, name: a.name });
      } else {
        if (!Array.isArray(a.strokes) || !a.strokes.length) throw new Error('give strokes (a list of point lists) or a doodle');
        const b = toBox(a.box), R = rng(a.seed ?? 5), uneven = +(a.uneven ?? .6);
        const size = b ? Math.min(b.w, b.h) : Math.min(S.w, S.h);
        const strokes = a.strokes.map(s => {
          const raw = Array.isArray(s) ? s : s.points; if (!Array.isArray(raw) || raw.length < 2) throw new Error('each stroke needs two points or more: [[x, y], [x, y], ...]');
          let pts = raw.map(p => { const [x, y] = Array.isArray(p) ? p : [p.x, p.y]; return b ? [b.x - b.w / 2 + x / 100 * b.w, b.y - b.h / 2 + y / 100 * b.h] : [+x, +y]; });
          if (a.smooth) pts = simplify(smooth(pts, +a.smooth), .4 + a.smooth / 100 * 2.6);
          pts = pts.map(([x, y]) => [x + (R() - .5) * 2 * uneven * size / 100, y + (R() - .5) * 2 * uneven * size / 100]);
          return { pts: cornered(pts, s.corners === true ? 'all' : s.corners), closed: !!(s.closed ?? a.closed) };
        });
        L = makeDrawing(strokes, { color: a.color ?? INK.Ink, fill: a.fill, width: widthOf(a), closed: a.closed, ink: a.ink, boil: a.boil, at: at(a), seconds: a.seconds, ease: a.ease,
          drawOn: a.draw_on !== false, pace: 'calm', join: a.join != null ? findL(a.join).id : null, name: a.name });
      }
      if (a.erase_at != null) eraseOut(L, beatTime(a.erase_at), +(a.erase_seconds ?? .6));
      return said(`drew ${L.name}`, { layer: info(L), strokes: L.drawn.length });
    },
    draw_mark: a => {
      const kind = a.kind || 'loop', line = kind === 'underline' || kind === 'arrow';
      const b = a.around != null ? boxOf(findL(a.around)) : toBox(a.box) || (a.from && a.to ? { x: (a.from[0] + a.to[0]) / 2, y: (a.from[1] + a.to[1]) / 2, w: Math.abs(a.to[0] - a.from[0]), h: Math.abs(a.to[1] - a.from[1]) } : null);
      if (!b) throw new Error('say what to mark: around (a layer), box [x, y, w, h], or from and to');
      const L = makeMark(kind, b, { color: a.color ?? INK.Ink, width: widthOf(a), at: at(a), seconds: a.seconds, seed: a.seed, ink: a.ink, name: a.name,
        from: line && a.from ? a.from : null, to: line && a.to ? a.to : null });
      if (a.erase_at != null) eraseOut(L, beatTime(a.erase_at), +(a.erase_seconds ?? .6));
      return said(`drew a ${kind}`, { layer: info(L) });
    },
    draw_blob: a => {
      const m = Math.min(S.w, S.h), b = toBox(a.box) || { x: +(a.x ?? S.w / 2), y: +(a.y ?? S.h / 2), w: +(a.w ?? m * .6), h: +(a.h ?? m * .56) };
      const L = makeBlob(b, { color: a.color, points: a.points, wobble: a.wobble, breathe: a.breathe, boil: a.boil, at: at(a), iris: a.iris, seed: a.seed, name: a.name });
      if (a.grow_at != null) growToFill(L, beatTime(a.grow_at));
      if (a.behind) { S.layers.splice(S.layers.indexOf(L), 1); S.layers.unshift(L); }
      return said(`added ${L.name}`, { layer: info(L) });
    },
    draw_network: a => {
      const made = makeNetwork(a.nodes, a.links, { color: a.color ?? INK.Ink, node_color: a.node_color, node_size: a.node_size, width: widthOf(a), ink: a.ink, at: at(a), seconds: a.seconds, seed: a.seed, name: a.name });
      return said(`drew a network of ${a.nodes.length} nodes`, { lines: info(made[0]), nodes: made.slice(1).map(info) });
    },
    write_by_hand: a => {
      const L = writeByHand(a.text, +(a.x ?? S.w / 2), +(a.y ?? S.h / 2), { size: a.size, color: a.color ?? INK.Ink, at: at(a), seconds: a.seconds, rotate: a.rotate, font: a.font, name: a.name });
      return said(`wrote "${L.p.text}"`, { layer: info(L) });
    },
    inkline_setting: a => {
      const kind = a.kind || 'clay', made = setting(kind, { at: a.at_time != null ? beatTime(a.at_time) : 0, seed: a.seed });
      return said(`set the scene on ${SETTINGS.find(s => s[0] === kind)[1]}`, { background: S.bg, layers: made.map(info) });
    },
    erase_drawing: a => { const L = findL(a.id ?? a.layer); eraseOut(L, at(a), +(a.seconds ?? .6)); return said(`${L.name} is erased from ${fmtTime(at(a))}`); },
    drawing_pad: a => {
      for (const k of ['tool', 'style', 'pace', 'mark', 'doodle']) if (a[k] != null) opt[k] = String(a[k]);
      for (const k of ['width', 'smooth', 'size', 'wobble', 'node']) if (a[k] != null) opt[k] = +a[k];
      for (const k of ['join', 'ink', 'boil', 'breathe']) if (a[k] != null) opt[k] = !!a[k];
      if (a.style != null && !a.color) { opt.color = inkline() ? INK.Ink : FREE[0]; if (inkline()) { opt.boil = false; opt.pace = 'calm'; } }
      if (a.color) opt.color = colorOf(a.color);
      if (!TOOLS.some(t => t[0] === opt.tool)) opt.tool = 'pen';
      if (!DOODLES[opt.doodle]) opt.doodle = 'bulb';
      keep(); if (a.open != null) toggle(!!a.open); else if (on) paint();
      return { ok: true, open: on, pen: { ...opt }, tools: TOOLS.map(([id, label, tip]) => ({ id, label, what: tip })), marks: MARKS.map(m => m[0]),
        doodles: Object.fromEntries(Object.entries(DOODLES).map(([k, D]) => [k, D.label])), settings: Object.fromEntries(SETTINGS), palette: INK };
    },
  });

  return { toggle, get on() { return on; }, opt, curve, simplify, shapeOf, setTool, makeDrawing, makeMark, makeDoodle, makeBlob, makeNetwork,
    writeByHand, setting, eraseOut, growToFill, keyDrawOn, doodleSVG, INK, DOODLES, TOOLS, MARKS, SETTINGS };
})();
