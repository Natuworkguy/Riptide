// ---------- measuring distances ----------
// Hold Alt (Option) with a layer selected and point at another one: red lines show how far apart they are, in the
// canvas's pixels, edge to edge (or, where they overlap, from each edge to the matching edge). Pointing at nothing, or
// at what holds the layer, shows how far it is from each side of its frame or of the canvas. Nothing is changed and
// nothing shows in an export. Agents use measure_layers.
const Measure = (() => {
  let alt = false, over = null;
  const r1 = v => Math.round(v * 10) / 10, txt = v => String(r1(v));
  const edges = b => ({ l: b.x - b.ex, r: b.x + b.ex, t: b.y - b.ey, b: b.y + b.ey, cx: b.x, cy: b.y });
  // what is under the point that is not the selection (a frame counts as holding it, so it measures to its sides)
  function target(px, py) {
    const mine = new Set(selLayers().map(l => l.id));
    for (let i = S.layers.length - 1; i >= 0; i--) {
      const L = S.layers[i]; if (mine.has(L.id) || !visibleAt(L, time) || L.type === 'camera' || L.type === 'adjust') continue;
      if (L.type === 'group' && !L.p.frame) continue;
      const b = box(L, time); if (Math.abs(px - b.x) <= b.ex && Math.abs(py - b.y) <= b.ey) return L;
    }
    return null;
  }
  // the lines to draw between box A (the selection) and box B: [x1, y1, x2, y2, length]
  function lines(A, B, inside) {
    const a = edges(A), b = edges(B), out = [];
    if (inside) {
      out.push([b.l, a.cy, a.l, a.cy, a.l - b.l], [a.r, a.cy, b.r, a.cy, b.r - a.r], [a.cx, b.t, a.cx, a.t, a.t - b.t], [a.cx, a.b, a.cx, b.b, b.b - a.b]);
      return out.filter(q => q[4] > .05);
    }
    // across: the gap between the boxes, at the middle of where they overlap up and down (or at the selection's middle)
    const ovY = Math.min(a.b, b.b) - Math.max(a.t, b.t), ovX = Math.min(a.r, b.r) - Math.max(a.l, b.l);
    const yMid = ovY > 0 ? (Math.max(a.t, b.t) + Math.min(a.b, b.b)) / 2 : a.cy, xMid = ovX > 0 ? (Math.max(a.l, b.l) + Math.min(a.r, b.r)) / 2 : a.cx;
    if (a.r <= b.l) out.push([a.r, yMid, b.l, yMid, b.l - a.r]); else if (b.r <= a.l) out.push([b.r, yMid, a.l, yMid, a.l - b.r]);
    if (a.b <= b.t) out.push([xMid, a.b, xMid, b.t, b.t - a.b]); else if (b.b <= a.t) out.push([xMid, b.b, xMid, a.t, a.t - b.b]);
    if (ovX > 0 && ovY > 0) {
      // overlapping: each edge to its partner
      for (const [p, q, y] of [[a.l, b.l, a.cy], [a.r, b.r, a.cy]]) if (Math.abs(p - q) > .05) out.push([Math.min(p, q), y, Math.max(p, q), y, Math.abs(p - q)]);
      for (const [p, q, x] of [[a.t, b.t, a.cx], [a.b, b.b, a.cx]]) if (Math.abs(p - q) > .05) out.push([x, Math.min(p, q), x, Math.max(p, q), Math.abs(p - q)]);
    }
    return out;
  }
  // what the selection is measured against: the layer pointed at, or what holds it (its frame or the canvas)
  function pair() {
    const ls = selLayers().filter(L => visibleAt(L, time)); if (!ls.length) return null;
    const A = ls.length > 1 ? unionBox(ls) : box(ls[0], time);
    if (over && S.layers.includes(over) && !(over.type === 'group' && over.p.frame && ls.every(L => groupOf(L) === over))) return { A, B: box(over, time), inside: false, B_L: over };
    const F = ls.length === 1 ? groupOf(ls[0]) : null, holder = F?.p.frame ? F : null;
    return { A, B: holder ? box(holder, time) : { x: S.w / 2, y: S.h / 2, ex: S.w / 2, ey: S.h / 2 }, inside: true, B_L: holder };
  }
  // eslint-disable-next-line no-global-assign
  const render0 = render; render = function (showUI = true, ...a) {
    const r = render0.call(this, showUI, ...a);
    if (!showUI || !alt || drag) return r;
    const P = pair(); if (!P) return r;
    const k = S.w / (cv.getBoundingClientRect().width || 1), c = cv.getContext('2d');
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.lineWidth = k; c.strokeStyle = '#f24822';
    if (!P.inside) { c.setLineDash([4 * k, 3 * k]); c.strokeRect(P.B.x - P.B.ex, P.B.y - P.B.ey, P.B.ex * 2, P.B.ey * 2); c.setLineDash([]); }
    c.font = `600 ${11 * k}px Inter, sans-serif`; c.textBaseline = 'middle'; c.textAlign = 'center';
    for (const [x1, y1, x2, y2, d] of lines(P.A, P.B, P.inside)) {
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
      // little ends across the line
      const hz = y1 === y2, e = 4 * k;
      if (hz) { c.moveTo(x1, y1 - e); c.lineTo(x1, y1 + e); c.moveTo(x2, y2 - e); c.lineTo(x2, y2 + e); } else { c.moveTo(x1 - e, y1); c.lineTo(x1 + e, y1); c.moveTo(x2 - e, y2); c.lineTo(x2 + e, y2); }
      c.stroke();
      const label = txt(d), w = c.measureText(label).width + 10 * k, h = 16 * k, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const lx = hz ? mx : mx + w / 2 + 4 * k, ly = hz ? my + h / 2 + 4 * k : my;
      c.fillStyle = '#f24822'; c.beginPath(); c.roundRect(lx - w / 2, ly - h / 2, w, h, 3 * k); c.fill();
      c.fillStyle = '#ffffff'; c.fillText(label, lx, ly + .5 * k);
    }
    c.restore();
    return r;
  };
  const set = v => { if (alt === v) return; alt = v; if (!v) over = null; render(); };
  addEventListener('keydown', e => { if (e.key === 'Alt') set(true); });
  addEventListener('keyup', e => { if (e.key === 'Alt') set(false); });
  addEventListener('blur', () => set(false));
  cv.addEventListener('pointermove', e => {
    if (e.altKey !== alt) set(e.altKey);
    if (!alt || drag) return;
    const r = cv.getBoundingClientRect(), k = S.w / (r.width || 1), T = target((e.clientX - r.left) * k, (e.clientY - r.top) * k);
    if (T !== over) { over = T; render(); }
  });
  cv.addEventListener('pointerleave', () => { if (over) { over = null; if (alt) render(); } });

  const find = ref => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === String(ref)); if (!L) throw new Error(`No layer ${JSON.stringify(ref)}. Call get_project for ids.`); return L; };
  LIVE.ops.measure_layers = a => {
    const t = a?.time != null ? beatTime(a.time) : time, A = find(a?.a ?? a?.from), B = a?.b ?? a?.to;
    const was = time; time = t;
    try {
      const ba = box(A, t), L = B != null ? find(B) : null, F = !L && groupOf(A)?.p.frame ? groupOf(A) : null;
      const bb = L ? box(L, t) : F ? box(F, t) : { x: S.w / 2, y: S.h / 2, ex: S.w / 2, ey: S.h / 2 };
      const a1 = edges(ba), b1 = edges(bb), inside = !L;
      const gap = inside ? null : { across: r1(Math.max(b1.l - a1.r, a1.l - b1.r)), down: r1(Math.max(b1.t - a1.b, a1.t - b1.b)) };
      return { ok: true, from: A.name, to: L ? L.name : F ? F.name : 'the canvas', note: 'Pixels on the canvas. A gap below 0 means they overlap by that much that way.',
        ...(inside ? { to_left: r1(a1.l - b1.l), to_right: r1(b1.r - a1.r), to_top: r1(a1.t - b1.t), to_bottom: r1(b1.b - a1.b) } : { gap, centres: { across: r1(b1.cx - a1.cx), down: r1(b1.cy - a1.cy) } }),
        size: { width: r1(ba.ex * 2), height: r1(ba.ey * 2) } };
    } finally { time = was; }
  };
  return { lines, pair, get alt() { return alt; } };
})();
