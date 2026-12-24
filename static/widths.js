// Stroke width: a drawn line or a pen shape that is thicker in some places and thinner in others, as a width tool
// in a vector app does. Width in a path's panel (Style) picks a shape for every stroke of it: Even, Thin at both ends
// (a leaf or a brush mark), Thin at the start, Thin at the end, or Pinched in the middle. Width points sets it by
// hand: on the canvas, drag across the line to make it that wide there, drag a point's ends to change it, and
// double-click a point to take it out. Each stroke of the drawing keeps its own points; where it has none it is
// Stroke width wide. Revealing the line on, the ink pen and line ends all still work. Agents use stroke_width.
const Widths = (() => {
  // a width point: on stroke i, at u of its length (0 its start, 1 its end), w times Stroke width
  const PRESETS = {
    lens: [[0, .04], [.5, 1], [1, .04]],
    in: [[0, .04], [.45, .78], [1, 1]],
    out: [[0, 1], [.55, .78], [1, .04]],
    pinch: [[0, 1], [.5, .22], [1, 1]],
  };
  Object.assign(DEFAULTS, { wprof: '', wpts: '' });
  Object.assign(LABEL, { wprof: 'Width' });
  FRAME_CHOICES.wprof = [['', 'Even'], ['lens', 'Thin at both ends'], ['in', 'Thin at the start'], ['out', 'Thin at the end'], ['pinch', 'Pinched in the middle'], ['custom', 'Width points']];
  PROPS.path.splice(PROPS.path.indexOf('strokeWidth') + 1, 0, 'wprof');
  for (const g of GROUPS) if (g[0] === 'Style' && !g[1].includes('wprof')) g[1].splice(g[1].indexOf('strokeWidth') + 1, 0, 'wprof');

  const parsePts = s => String(s || '').split(';').map(x => x.split(':').map(Number)).filter(a => a.length === 3 && a.every(Number.isFinite))
    .map(([i, u, w]) => ({ i: Math.max(0, Math.round(i)), u: Math.max(0, Math.min(1, u)), w: Math.max(0, Math.min(8, w)) }));
  const writePts = list => list.slice().sort((a, b) => a.i - b.i || a.u - b.u).map(p => `${p.i}:${+p.u.toFixed(4)}:${+p.w.toFixed(3)}`).join(';');
  const on = o => !!o.wprof && (o.wprof !== 'custom' || !!o.wpts);

  // the points that shape stroke i: a preset's, or the hand-set ones (full width at an end that has none)
  function pointsFor(o, i) {
    if (o.wprof !== 'custom') return (PRESETS[o.wprof] || [[0, 1], [1, 1]]).map(([u, w]) => ({ u, w }));
    const own = parsePts(o.wpts).filter(p => p.i === i).sort((a, b) => a.u - b.u);
    if (!own.length) return [{ u: 0, w: 1 }, { u: 1, w: 1 }];
    if (own[0].u > .001) own.unshift({ u: 0, w: 1 });
    if (own[own.length - 1].u < .999) own.push({ u: 1, w: 1 });
    return own;
  }
  // the width at u: a smooth curve through the points (Catmull-Rom), never below nothing or far above the highest
  function widthAt(P, u) {
    if (P.length === 1) return P[0].w;
    let j = 0; while (j < P.length - 2 && u > P[j + 1].u) j++;
    const a = P[Math.max(0, j - 1)], b = P[j], c = P[j + 1], d = P[Math.min(P.length - 1, j + 2)];
    const t = Math.max(0, Math.min(1, (u - b.u) / ((c.u - b.u) || 1)));
    // tangents scaled to each span, so uneven spacing does not overshoot
    const span = c.u - b.u || 1, m1 = (c.w - a.w) / ((c.u - a.u) || 1) * span, m2 = (d.w - b.w) / ((d.u - b.u) || 1) * span;
    const t2 = t * t, t3 = t2 * t, v = (2 * t3 - 3 * t2 + 1) * b.w + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c.w + (t3 - t2) * m2;
    const hi = Math.max(b.w, c.w), lo = Math.min(b.w, c.w);
    return Math.max(0, Math.min(hi + (hi - lo) * .15 + .02, v));
  }

  // stroke s of a drawing, from E to R of its length, as a filled outline of its width at each point
  function stroke(c, s, e, r, width, o, i) {
    const pts = inkPoints(s), n = pts.length - 1, i0 = Math.floor(e * n), i1 = Math.ceil(r * n); if (i1 - i0 < 1) return;
    const P = pointsFor(o, i), A = [], B = [], ws = [];
    for (let k = i0; k <= i1; k++) {
      const p = pts[k], q = pts[Math.min(n, k + 1)], b = pts[Math.max(0, k - 1)];
      let dx = q[0] - b[0], dy = q[1] - b[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      const w = widthAt(P, k / n) * width / 2; ws.push(w);
      A.push([p[0] - dy * w, p[1] + dx * w]); B.push([p[0] + dy * w, p[1] - dx * w]);
    }
    c.save(); c.fillStyle = c.strokeStyle; c.setLineDash([]);
    c.beginPath(); A.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); for (let k = B.length - 1; k >= 0; k--) c.lineTo(B[k][0], B[k][1]); c.closePath(); c.fill('nonzero');
    // round ends where the line has width there (square or flat ends stay as they are)
    if (c.lineCap === 'round') for (const [k, w] of [[i0, ws[0]], [i1, ws[ws.length - 1]]]) if (w > .01) { c.beginPath(); c.arc(pts[k][0], pts[k][1], w, 0, 2 * Math.PI); c.fill(); }
    c.restore();
  }

  // ----- the width tool on the canvas -----
  const stage = document.getElementById('stage');
  const over = Object.assign(document.createElement('canvas'), { id: 'wover', hidden: true }); stage.append(over);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `#wover{position:absolute;pointer-events:none;z-index:5}#wover[hidden]{display:none}` }));
  let tool = null;   // { id, drag: { i, u, k } | null, tap }
  const layerOf = () => tool && S.layers.find(l => l.id === tool.id) || null;
  const pathOf = (L, o) => Bend.on(o) ? (() => { const [, , vw, vh] = viewBox(o.vb); return Bend.pathd(o.pathd, o, L.id, o.w / vw, o.h / vh); })() : o.pathd;
  // the drawing's own units to the canvas and back
  function frameOf(L, t = time) {
    const o = state(L, t), [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh;
    const M = Puppet.mat(L, t).translate(-o.w / 2, -o.h / 2).scale(kx, ky).translate(-vx, -vy);
    return { o, M, inv: M.inverse(), lw: o.strokeWidth / Math.sqrt(Math.abs(kx * ky) || 1) };
  }
  const tx = (M, x, y) => { const q = M.transformPoint({ x, y }); return [q.x, q.y]; };
  function placeOver() {
    const r = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - sr.left + 'px', top: r.top - sr.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
  }
  // each hand-set point drawn as a bar across the line, its ends the width there
  function marks(L) {
    const F = frameOf(L), strokes = strokesOf(pathOf(L, F.o)) || [], out = [];
    const list = F.o.wprof === 'custom' ? parsePts(F.o.wpts) : strokes.flatMap((s, i) => pointsFor(F.o, i).map(p => ({ i, ...p })));
    for (const p of list) {
      const s = strokes[p.i]; if (!s) continue;
      const pts = inkPoints(s), n = pts.length - 1, k = Math.round(p.u * n), a = pts[k], q = pts[Math.min(n, k + 1)], b = pts[Math.max(0, k - 1)];
      let dx = q[0] - b[0], dy = q[1] - b[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      const w = widthAt(pointsFor(F.o, p.i), p.u) * F.lw / 2;
      out.push({ ...p, mid: tx(F.M, a[0], a[1]), l: tx(F.M, a[0] - dy * w, a[1] + dx * w), r: tx(F.M, a[0] + dy * w, a[1] - dx * w) });
    }
    return out;
  }
  function paintOver() {
    const g = over.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.width, over.height);
    const L = layerOf(); if (!L) return; const k = over.width / S.w, d = devicePixelRatio || 1;
    for (const m of marks(L)) {
      const hot = tool.drag && tool.drag.i === m.i && Math.abs(tool.drag.u - m.u) < 1e-4;
      const [lx, ly] = m.l.map(v => v * k), [rx, ry] = m.r.map(v => v * k), [mx, my] = m.mid.map(v => v * k);
      g.lineWidth = 1.5 * d; g.strokeStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.moveTo(lx, ly); g.lineTo(rx, ry); g.stroke();
      g.lineWidth = 1 * d; g.strokeStyle = '#ffffff'; g.beginPath(); g.moveTo(lx, ly); g.lineTo(rx, ry); g.stroke();
      for (const [x, y, r] of [[lx, ly, hot ? 5 : 4], [rx, ry, hot ? 5 : 4], [mx, my, 3]]) {
        g.beginPath(); g.arc(x, y, (r + 1.5) * d, 0, 2 * Math.PI); g.fillStyle = 'rgba(0,0,0,.6)'; g.fill();
        g.beginPath(); g.arc(x, y, r * d, 0, 2 * Math.PI); g.fillStyle = r === 3 ? '#4c8dff' : '#ffffff'; g.fill();
      }
    }
  }
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { if (tool && (!layerOf() || sel !== tool.id)) end(true); const r = rendered.apply(this, a); if (tool) { placeOver(); paintOver(); } return r; };

  function enter(L) {
    if (L?.type !== 'path') return status('Select a drawn line or a pen shape to change its width along it');
    if (L.locked) return status(`${L.name} is locked`);
    if (!(+L.p.strokeWidth > 0)) return status(`${L.name} has no line to shape: give it a Stroke width first`);
    if (typeof CornerPin !== 'undefined' && CornerPin.tool) CornerPin.end?.(true);
    tool = { id: L.id, drag: null, tap: null }; over.hidden = false; placeOver(); paintOver();
    status('Width: drag across the line to make it that wide there, drag a point\'s ends to change it, double-click a point to take it out. Esc when done');
  }
  function end(quiet) { if (!tool) return; tool = null; over.hidden = true; if (!quiet) status('Done with the width'); }

  // the nearest place on the drawing's strokes to a canvas point: stroke, u, and how far off it is (canvas units)
  function nearest(L, x, y) {
    const F = frameOf(L), strokes = strokesOf(pathOf(L, F.o)) || []; let best = null;
    strokes.forEach((s, i) => { const pts = inkPoints(s), n = pts.length - 1;
      for (let k = 0; k <= n; k++) { const [px, py] = tx(F.M, pts[k][0], pts[k][1]), d = Math.hypot(px - x, py - y); if (!best || d < best.d) best = { i, u: k / n, d, at: [px, py] }; } });
    return best;
  }
  // the hand-set points, starting from the preset's if it had one
  function own(L) {
    const o = L.p; if (o.wprof === 'custom') return parsePts(o.wpts);
    const strokes = strokesOf(o.pathd) || [];
    return o.wprof && PRESETS[o.wprof] ? strokes.flatMap((s, i) => PRESETS[o.wprof].map(([u, w]) => ({ i, u, w }))) : [];
  }
  function setOwn(L, list) { L.p.wprof = list.length ? 'custom' : ''; L.p.wpts = writePts(list); }
  const scr = () => cv.getBoundingClientRect().width / S.w;
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !tool) return; const L = layerOf(); if (!L) return end();
    const [x, y] = toCanvas(e), k = scr(), hit = 9 / k;
    // a point's end or middle under the pointer
    const m = marks(L).find(m => Math.hypot(m.l[0] - x, m.l[1] - y) < hit || Math.hypot(m.r[0] - x, m.r[1] - y) < hit || Math.hypot(m.mid[0] - x, m.mid[1] - y) < hit);
    const now = performance.now();
    if (m && tool.tap && tool.tap.i === m.i && Math.abs(tool.tap.u - m.u) < 1e-4 && now - tool.tap.t < 400) {
      // a double-click takes the point out
      e.stopImmediatePropagation(); e.preventDefault(); tool.tap = null;
      setOwn(L, own(L).filter(p => !(p.i === m.i && Math.abs(p.u - m.u) < 1e-4))); refresh(); paintOver(); status('Took the width point out'); return;
    }
    let target = m ? { i: m.i, u: m.u } : null;
    if (!target) {
      const nb = nearest(L, x, y), F = frameOf(L), reach = Math.max(12 / k, widthAt(pointsFor(F.o, nb?.i ?? 0), nb?.u ?? 0) * F.o.strokeWidth / 2 + 8 / k);
      if (!nb || nb.d > reach) return;   // not on the line: the canvas does what it always does
      const list = own(L), w = widthAt(pointsFor(F.o, nb.i), nb.u);
      list.push({ i: nb.i, u: nb.u, w }); setOwn(L, list); target = { i: nb.i, u: nb.u };
    }
    e.stopImmediatePropagation(); e.preventDefault();
    tool.tap = { i: target.i, u: target.u, t: now };
    tool.drag = target; try { cv.setPointerCapture(e.pointerId); } catch {}
    paintOver();
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!tool?.drag) return; const L = layerOf(); if (!L) return; e.stopImmediatePropagation();
    const [x, y] = toCanvas(e), F = frameOf(L), s = (strokesOf(pathOf(L, F.o)) || [])[tool.drag.i]; if (!s) return;
    const pts = inkPoints(s), n = pts.length - 1, a = pts[Math.round(tool.drag.u * n)], [px, py] = tx(F.M, a[0], a[1]);
    // the width there: twice how far the pointer is from the line, as a share of Stroke width (on screen)
    const half = Math.hypot(x - px, y - py), sw = Math.max(1e-3, F.o.strokeWidth * Math.hypot(Puppet.mat(L).a, Puppet.mat(L).b));
    const list = own(L), p = list.find(q => q.i === tool.drag.i && Math.abs(q.u - tool.drag.u) < 1e-4); if (!p) return;
    p.w = Math.max(0, Math.min(8, 2 * half / sw)); setOwn(L, list); render();
    status(`Width there ${Math.round(p.w * 100)}% of Stroke width`);
  }, true);
  cv.addEventListener('pointerup', e => { if (!tool?.drag) return; e.stopImmediatePropagation(); tool.drag = null; refresh(); paintOver(); }, true);
  addEventListener('keydown', e => {
    if (!tool || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); end(); }
  }, true);

  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Shape', 'Width tool: make a line thicker in places', 'shift+w', () => enter(cur()));
  const items = L => L?.type === 'path' && +L.p.strokeWidth > 0 ? [{ label: 'Width tool', kbd: '⇧W', act: () => enter(L) }] : [];

  Object.assign(LIVE.ops, {
    stroke_width: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L.type !== 'path') throw new Error(`${L.name} is not a drawn line or a pen shape`);
      if (a.points != null) {
        if (!Array.isArray(a.points)) throw new Error('points is a list of { stroke, at, width }');
        const n = (strokesOf(L.p.pathd) || []).length, list = a.points.map(p => {
          const i = Math.round(+(p.stroke ?? 0)), u = +p.at, w = +p.width;
          if (!(i >= 0 && i < n)) throw new Error(`stroke must be 0 to ${n - 1} (the drawing has ${n} stroke${n > 1 ? 's' : ''})`);
          if (!(u >= 0 && u <= 1)) throw new Error('at is how far along the stroke, 0 (its start) to 1 (its end)');
          if (!(w >= 0 && w <= 8)) throw new Error('width is a share of Stroke width, 0 to 8');
          return { i, u, w };
        });
        setOwn(L, list);
      } else {
        const v = a.profile ?? 'even', key = v === 'even' ? '' : v;
        if (!FRAME_CHOICES.wprof.some(c => c[0] === key) || key === 'custom') throw new Error('profile is even, lens, in, out or pinch (or give points)');
        L.p.wprof = key; L.p.wpts = '';
      }
      const pts = parsePts(L.p.wpts).length;
      refresh(); return { ok: true, message: L.p.wprof === 'custom' ? `${L.name}: ${pts} width point${pts > 1 ? 's' : ''}` : `${L.name}: ${FRAME_CHOICES.wprof.find(c => c[0] === L.p.wprof)[1].toLowerCase()}`, profile: L.p.wprof || 'even', points: parsePts(L.p.wpts).map(p => ({ stroke: p.i, at: p.u, width: p.w })) };
    },
  });
  return { on, stroke, widthAt, pointsFor, enter, end, items, get tool() { return tool ? { id: tool.id } : null; } };
})();
