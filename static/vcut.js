// ---------- Erase and knife: rubbing out parts of shapes, and cutting them apart, along a stroke ----------
// Vector eraser (the palette, Alt+Shift+E, or a shape's right-click menu): drag across shapes and the stroke, Size
// wide with round ends, is cut out of them; [ and ] change the size. Knife (the palette, Alt+Shift+K, or the
// right-click menu): drag a line across shapes and each comes apart along it into separate shapes. Both work on
// rectangles, ellipses, polygons, stars, blobs and filled drawn shapes: the picked ones, or every one under the
// stroke when none is picked. Curves stay curves where the stroke does not touch them, holes stay holes, and each
// stroke is one undo step; a shape is taken at the playhead, so its keys do not carry over. Esc or Done ends it.
// Agents use erase_shapes and knife_shapes with the stroke's points.
const VectorCut = (() => {
  const P = () => Pathfinder;
  let A = null;   // the open tool: { kind, size, pts, bar }
  const usable = L => P().OK.has(L?.type) && (L.type !== 'path' || L.p.pfill) && !L.locked && visibleAt(L, time);
  // fewer points along a dragged line, the shape kept to within tol
  function thin(pts, tol) {
    if (pts.length < 3) return pts.slice(); const keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
    const st = [[0, pts.length - 1]];
    while (st.length) { const [a, b] = st.pop(); let best = -1, bd = tol; const [ax, ay] = pts[a], [bx, by] = pts[b], L = Math.hypot(bx - ax, by - ay) || 1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (d > bd) { bd = d; best = i; } }
      if (best > 0) { keep[best] = true; st.push([a, best], [best, b]); } }
    return pts.filter((_, i) => keep[i]);
  }
  // a polygon as the curve pieces the shape tools use
  const asLoop = poly => poly.map((p, i) => { const q = poly[(i + 1) % poly.length]; return [p[0], p[1], p[0] + (q[0] - p[0]) / 3, p[1] + (q[1] - p[1]) / 3, p[0] + (q[0] - p[0]) * 2 / 3, p[1] + (q[1] - p[1]) * 2 / 3, q[0], q[1]]; });
  function strokeShape(pts, r) {
    const run = { pts: thin(pts, Math.max(.3, r * .08)), closed: false }; if (run.pts.length === 1) run.pts.push([run.pts[0][0] + .01, run.pts[0][1]]);
    return { loops: P().strokeLoops(run, r, 'round', 'round').map(asLoop) };
  }
  const boxOfPts = (pts, pad) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0 - pad, y0 - pad, x1 + pad, y1 + pad]; };
  const boxOfLoops = loops => boxOfPts(loops.flat().flatMap(s => [[s[0], s[1]], [s[6], s[7]], [s[2], s[3]], [s[4], s[5]]]), 0);
  const meet = (a, b) => !(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]);
  // the loops of a result split into its separate pieces, each an outline with the holes inside it
  function partsOf(loops) {
    const tol = .25, polyOf = l => l.flatMap(s => P().flat(s, tol).slice(1).map(p => [p[1], p[2]]));
    const area = poly => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
    const ls = loops.map(l => { const poly = polyOf(l); return { l, poly, a: area(poly) }; });
    const outer = ls.filter(x => x.a > 0).sort((a, b) => a.a - b.a), parts = outer.map(x => [x.l]);
    for (const h of ls.filter(x => x.a <= 0)) { const k = outer.findIndex(o => h.poly.some(pt => P().winding([o.poly], pt[0], pt[1]) !== 0)); if (k >= 0) parts[k].push(h.l); else parts.push([h.l]); }
    return parts;
  }
  // what a stroke does to the shapes it crosses
  function apply(kind, pts, size, layers) {
    if (pts.length < 1) throw new Error('Give the stroke as two or more [x, y] points');
    const r = kind === 'knife' ? .06 : Math.max(.5, size / 2), cut = strokeShape(pts, r), cb = boxOfLoops(cut.loops);
    const pool = (layers?.length ? layers : S.layers.filter(usable)).filter(usable);
    const hit = pool.filter(L => meet(boxOfLoops(P().outline(L, time)), cb)); if (!hit.length) return { changed: [] };
    commit(); const h0 = hi, changed = [];
    for (const L of hit) {
      const loops = P().combine([{ loops: P().outline(L, time), evenodd: L.type === 'path' && L.p.prule === 'evenodd' }, cut], 'subtract');
      const parent = groupOf(L), at = S.layers.indexOf(L);
      const groups = !loops.length ? [] : kind === 'knife' ? partsOf(loops) : [loops];
      if (kind === 'knife' && groups.length < 2) continue;   // a knife that did not go right across leaves the shape whole
      const made = groups.map((g, i) => { const N = P().shapeLayer(g, L, parent, groups.length > 1 ? `${L.name} ${i + 1}` : L.name); S.layers.splice(S.layers.indexOf(N), 1); return N; });
      S.layers.splice(at, 1, ...made); changed.push({ from: L.name, now: made.map(N => N.name) });
    }
    if (!changed.length) { if (hi > h0) { hist.splice(h0 + 1); hi = h0; updateHistoryButtons(); } return { changed }; }
    tidyGroups(); refresh(true); commit(); if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    return { changed };
  }

  // ----- on the canvas -----
  function start(kind) {
    if (A) stop(); A = { kind, size: A?.size || 24, pts: null, picked: selLayers().filter(usable) };
    const bar = A.bar = document.createElement('div'); bar.className = 'findbar sbbar';
    bar.innerHTML = kind === 'knife' ? `<b>Knife</b><span class="sbhint">Drag a line across shapes to cut them apart</span><button type="button" data-a="done">Done</button>`
      : `<b>Vector eraser</b><span class="sbhint">Drag across shapes to rub them out</span><label class="sbhint">Size <input type="number" min="1" max="400" value="${A.size}" data-a="size" style="width:58px"></label><button type="button" data-a="done">Done</button>`;
    document.body.appendChild(bar); const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px';
    bar.addEventListener('click', e => { if (e.target.closest('[data-a=done]')) stop(); });
    bar.addEventListener('input', e => { const v = +e.target.value; if (e.target.dataset.a === 'size' && v > 0) A.size = Math.min(400, v); });
    bar.addEventListener('keydown', e => e.stopPropagation());
    status(kind === 'knife' ? 'Knife: drag a line across shapes to cut them apart; Esc when done' : 'Vector eraser: drag across shapes; [ and ] change the size; Esc when done');
  }
  function stop() { if (!A) return; A.bar.remove(); A = null; render(); }
  // eslint-disable-next-line no-global-assign
  const render0 = render; render = function (showUI = true, ...a) {
    const r = render0.call(this, showUI, ...a); if (!A || !showUI || !A.pts?.length) return r;
    const k = S.w / (cv.getBoundingClientRect().width || 1), c = ctx; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.lineCap = c.lineJoin = 'round';
    c.beginPath(); A.pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    if (A.kind === 'knife') { c.strokeStyle = '#eb4034'; c.lineWidth = 1.5 * k; c.setLineDash([5 * k, 3 * k]); } else { c.strokeStyle = 'rgba(235,64,52,.35)'; c.lineWidth = A.size; }
    c.stroke(); c.restore(); return r;
  };
  cv.addEventListener('pointerdown', e => { if (!A) return; e.stopImmediatePropagation(); e.preventDefault(); if (e.button !== 0) return; A.pts = [toCanvas(e)]; cv.setPointerCapture(e.pointerId); render(); }, true);
  cv.addEventListener('pointermove', e => { if (!A?.pts) return; e.stopImmediatePropagation(); const p = toCanvas(e), q = A.pts[A.pts.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > .75) { A.pts.push(p); render(); } }, true);
  cv.addEventListener('pointerup', e => {
    if (!A?.pts) return; e.stopImmediatePropagation(); const pts = A.pts; A.pts = null;
    try { const r = apply(A.kind, pts, A.size, A.picked.filter(L => S.layers.includes(L)));
      status(!r.changed.length ? (A.kind === 'knife' ? 'The line did not cut right across a shape' : 'Nothing under that stroke')
        : A.kind === 'knife' ? `Cut ${r.changed.map(c => `${c.from} into ${c.now.length}`).join(', ')}` : `Rubbed out part of ${r.changed.map(c => c.from).join(', ')}`);
      if (A.picked.length) A.picked = selLayers().length ? selLayers().filter(usable) : []; } catch (err) { status(err.message); }
    render();
  }, true);
  document.addEventListener('keydown', e => { if (!A || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop(); status('Done'); }
    else if (A.kind === 'erase' && (e.key === '[' || e.key === ']')) { e.preventDefault(); e.stopImmediatePropagation(); A.size = Math.max(2, Math.min(400, A.size + (e.key === ']' ? 4 : -4)));
      const i = A.bar.querySelector('[data-a=size]'); if (i) i.value = A.size; status(`Eraser size ${A.size}`); } }, true);

  document.addEventListener('DOMContentLoaded', () => {
    for (const [label, keys, kind] of [['Vector eraser (rub out parts of shapes along a stroke)', 'alt+shift+e', 'erase'], ['Knife (cut shapes apart along a line)', 'alt+shift+k', 'knife']]) {
      const c = { group: 'Layer', label, keys: [keys], run: () => start(kind) }; COMMANDS.push(c); BINDINGS.set(keys, c); }
    const pick = a => { const find = v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v);
      return (a.layers || []).map(v => { const L = find(v); if (!L) throw new Error(`No layer ${JSON.stringify(v)}`); return L; }); };
    const ptsOf = a => { if (!Array.isArray(a.points) || !a.points.length || !a.points.every(p => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite))) throw new Error('points: the stroke as [[x, y], ...] in canvas pixels'); return a.points.map(p => [+p[0], +p[1]]); };
    Object.assign(LIVE.ops, {
      erase_shapes: a => ({ ok: true, ...apply('erase', ptsOf(a), Math.max(1, +a.size || 24), pick(a)) }),
      knife_shapes: a => { const pts = ptsOf(a); if (pts.length < 2) throw new Error('points: a knife line needs two points or more'); return { ok: true, ...apply('knife', pts, 0, pick(a)) }; },
    });
  });
  return { start, stop, apply, active: () => A?.kind || null };
})();
