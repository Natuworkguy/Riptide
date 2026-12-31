// Blob brush: paint with a brush that leaves a filled shape, not a line, and every stroke that touches another of the
// same colour joins it into one shape, as an illustration app's blob brush does, so a character can be inked and
// filled in strokes and come out as a few clean shapes to recolour, move or cut. Shift+D (or Blob brush in the
// palette) picks it: drag on the canvas to paint; hold Alt to erase, cutting the stroke out of the blob shapes it
// crosses. [ and ] make the brush smaller and bigger. The bar at the canvas's top left sets its size, colour and how
// much a shaky hand is steadied; Esc or Done ends it. Each stroke is one step of undo. Agents use blob_brush, with the
// stroke's points.
const BlobBrush = (() => {
  let st = null, bar = null, drag = null;   // st: { size, colour, steady }
  const over = Object.assign(document.createElement('canvas'), { id: 'bbover', hidden: true }); document.getElementById('stage').append(over);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `#bbover{position:absolute;pointer-events:none;z-index:6}#bbover[hidden]{display:none}
    .bb-f{display:flex;align-items:center;gap:6px;color:var(--dim);font-size:11px}.bb-f input[type=number]{width:52px;height:24px;padding:0 6px;border:1px solid var(--line);border-radius:6px;background:var(--field);color:var(--text)}
    .bb-f input[type=color]{width:26px;height:24px;padding:0;border:1px solid var(--line);border-radius:6px;background:none}` }));
  const blobs = () => S.layers.filter(L => L.type === 'path' && L.blobBrush && !L.hidden && L.parent == null);

  // a stroke's points steadied (each pulled towards the average of those round it) and thinned to one every pixel or two
  function steady(pts, k) {
    let P = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > .75); const n = Math.round(k / 10);
    for (let pass = 0; pass < 2 && n > 0 && P.length > 4; pass++) P = P.map((p, i) => { if (i === 0 || i === P.length - 1) return p; let x = 0, y = 0, c = 0;
      for (let d = -n; d <= n; d++) { const q = P[Math.max(0, Math.min(P.length - 1, i + d))]; x += q[0]; y += q[1]; c++; } return [x / c, y / c]; });
    return P;
  }
  // the stroke's own outline: round ends and corners, the brush's width, its overlaps with itself cleaned away
  const asSegs = poly => poly.map((p, i) => { const q = poly[(i + 1) % poly.length]; return [p[0], p[1], p[0] + (q[0] - p[0]) / 3, p[1] + (q[1] - p[1]) / 3, p[0] + (q[0] - p[0]) * 2 / 3, p[1] + (q[1] - p[1]) * 2 / 3, q[0], q[1]]; });
  const tidy = l => l.filter((p, i) => { const q = l[(i + l.length - 1) % l.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3; });
  function strokeShape(pts, r) {
    // a point every quarter of the brush or so is plenty for its outline, and keeps the joining quick
    const gap = Math.max(1, r * .3), P = [pts[0]]; for (const p of pts.slice(1)) if (Math.hypot(p[0] - P.at(-1)[0], p[1] - P.at(-1)[1]) >= gap) P.push(p);
    if (pts.length > 1 && P.at(-1) !== pts.at(-1)) P.push(pts.at(-1)); if (P.length === 1) P.push([P[0][0] + .01, P[0][1]]);
    const polys = Pathfinder.strokeLoops({ pts: P, closed: false }, r, 'round', 'round').map(tidy).filter(l => l.length > 2);
    return { loops: Pathfinder.combine([{ loops: polys.map(asSegs), evenodd: false }], 'union'), evenodd: false };
  }
  // does the stroke touch a shape: a point of it inside the shape, or the shape's edge within the brush of the stroke
  function touches(L, pts, r) {
    const loops = Pathfinder.outline(L, time), polys = loops.map(l => l.flatMap(s => Pathfinder.flat(s, .5).map(p => [p[1], p[2]])));
    if (pts.some(([x, y]) => Pathfinder.winding(polys, x, y) !== 0)) return true;
    const near = (x, y) => pts.some((p, i) => { const q = pts[i + 1] || p, dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy, u = l2 ? Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / l2)) : 0;
      return Math.hypot(x - p[0] - u * dx, y - p[1] - u * dy) <= r + .5; });
    return polys.some(poly => poly.some(([x, y], i) => i % 2 === 0 && near(x, y)));
  }
  // loops (in canvas pixels) as a filled drawn shape of the brush's colour
  function layerFor(loops, colour, name) {
    const fine = loops.flat().flatMap(s => Pathfinder.flat(s, .5).map(p => [p[1], p[2]])), xs = fine.map(p => p[0]), ys = fine.map(p => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0), r3 = v => Math.round(v * 1000) / 1000;
    const L = makeLayer('path', { x: x0 + w / 2, y: y0 + h / 2, w, h, vb: `${r3(x0)} ${r3(y0)} ${r3(w)} ${r3(h)}`, pathd: Pathfinder.dOf(loops, new DOMMatrix()), pfill: true, prule: 'nonzero',
      fill: colour, stroke: '', strokeWidth: 0, cap: 'round', join: 'round' }, name || 'Blob brush');
    L.blobBrush = true; return L;
  }
  // one stroke: painted (joined with the same colour's shapes it touches) or, ERASE, cut out of every blob shape it crosses
  function stroke(pts, o = {}) {
    const size = Math.max(1, Math.min(800, +(o.size ?? st?.size ?? 24))), colour = o.colour || st?.colour || '#141413', r = size / 2;
    pts = steady(pts.map(p => [+p[0], +p[1]]).filter(p => p.every(Number.isFinite)), +(o.steady ?? st?.steady ?? 40)); if (!pts.length) throw new Error('A stroke needs points');
    const sh = strokeShape(pts, r); if (!sh.loops.length) return { painted: false };
    if (o.erase) {
      let cut = 0;
      for (const L of blobs()) { if (!touches(L, pts, r)) continue; const loops = Pathfinder.combine([{ loops: Pathfinder.outline(L, time), evenodd: false }, sh], 'subtract');
        const i = S.layers.indexOf(L); S.layers.splice(i, 1); cut++;
        if (loops.length) { const N = layerFor(loops, L.p.fill, L.name); S.layers.splice(S.layers.indexOf(N), 1); S.layers.splice(i, 0, N); } }
      return { erased: cut };
    }
    const same = blobs().filter(L => String(L.p.fill).toLowerCase() === colour.toLowerCase() && touches(L, pts, r));
    const loops = Pathfinder.combine([sh, ...same.map(L => ({ loops: Pathfinder.outline(L, time), evenodd: false }))], 'union');
    // the joined shape goes where the highest of the shapes it joined was, or on top
    const at = same.length ? Math.max(...same.map(L => S.layers.indexOf(L))) - same.length + 1 : null, name = same[0]?.name;
    S.layers = S.layers.filter(L => !same.includes(L));
    const N = layerFor(loops, colour, name); if (at != null) { S.layers.splice(S.layers.indexOf(N), 1); S.layers.splice(Math.max(0, at), 0, N); }
    return { painted: true, joined: same.length, layer: N.id, shapes: loops.length };
  }

  // ----- on the canvas -----
  function place() { const r = cv.getBoundingClientRect(), sr = over.parentElement.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - sr.left + 'px', top: r.top - sr.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; } }
  let hover = null;
  function paint() {
    place(); const g = over.getContext('2d'), k = over.width / S.w; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.width, over.height); if (!st) return;
    g.setTransform(k, 0, 0, k, 0, 0);
    if (drag?.pts.length) { g.strokeStyle = drag.erase ? 'rgba(255,255,255,.7)' : st.colour; g.globalAlpha = drag.erase ? 1 : .85; g.lineWidth = st.size; g.lineCap = g.lineJoin = 'round';
      if (drag.erase) g.setLineDash([6 / k, 6 / k]); g.beginPath(); drag.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); if (drag.pts.length === 1) g.lineTo(drag.pts[0][0] + .01, drag.pts[0][1]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    if (hover) { g.lineWidth = 1.2 / k; g.strokeStyle = '#ffffff'; g.beginPath(); g.arc(hover[0], hover[1], st.size / 2, 0, Math.PI * 2); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(hover[0], hover[1], st.size / 2 + 1.2 / k, 0, Math.PI * 2); g.stroke(); }
  }
  function down(e) { if (!st || e.button !== 0) return; e.preventDefault(); e.stopImmediatePropagation(); drag = { pts: [toCanvas(e)], erase: e.altKey }; paint();
    const move = ev => { drag.pts.push(toCanvas(ev)); hover = toCanvas(ev); paint(); };
    const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); const d = drag; drag = null;
      try { const r = stroke(d.pts, { erase: d.erase }); if (r.painted || r.erased) { commit(); refresh(); } status(d.erase ? (r.erased ? `Cut out of ${r.erased} shape${r.erased === 1 ? '' : 's'}` : 'Nothing to erase there') : r.joined ? `Joined into ${r.joined === 1 ? 'the shape' : `${r.joined} shapes, now one`}` : 'Painted'); }
      catch (e2) { status(e2.message); } paint(); };
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); }
  const moveHover = e => { if (!st) return; hover = toCanvas(e); if (!drag) paint(); };
  const leave = () => { hover = null; paint(); };
  const keys = e => { if (!st || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); }
    else if (e.key === '[' || e.key === ']') { e.preventDefault(); e.stopPropagation(); st.size = Math.max(1, Math.min(800, Math.round(st.size * (e.key === ']' ? 1.2 : 1 / 1.2)))); drawBar(); paint(); } };
  function drawBar() {
    if (!st) { bar?.remove(); bar = null; return; }
    if (!bar) { bar = document.createElement('div'); bar.className = 'weave-bar bb-bar'; document.body.appendChild(bar);
      bar.addEventListener('input', e => { const f = e.target.closest('input'); if (!f) return; if (f.dataset.k === 'colour') st.colour = f.value; else st[f.dataset.k] = Math.max(f.dataset.k === 'size' ? 1 : 0, Math.min(f.dataset.k === 'size' ? 800 : 100, +f.value || 0)); paint(); });
      bar.addEventListener('click', e => { if (e.target.closest('[data-a=done]')) stop(); });
      bar.addEventListener('keydown', e => e.stopPropagation()); }
    bar.innerHTML = `<span>Blob brush</span><label class="bb-f">Size<input type="number" min="1" max="800" data-k="size" value="${st.size}"></label><label class="bb-f">Colour<input type="color" data-k="colour" value="${st.colour}"></label>`
      + `<label class="bb-f">Steady<input type="number" min="0" max="100" data-k="steady" value="${st.steady}"></label><span class="bb-f">Alt erases</span><button class="btn" data-a="done">Done</button>`;
    const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px';
  }
  function start(o = {}) {
    if (st) return st; const L = cur();
    st = { size: o.size ?? 24, colour: o.colour || (L?.blobBrush && /^#[0-9a-f]{6}$/i.test(L.p.fill) ? L.p.fill : '#141413'), steady: o.steady ?? 40 };
    over.hidden = false; cv.addEventListener('pointerdown', down, true); cv.addEventListener('pointermove', moveHover); cv.addEventListener('pointerleave', leave); addEventListener('keydown', keys, true);
    cv.style.cursor = 'none'; drawBar(); paint(); status('Blob brush: drag to paint, Alt to erase, [ and ] to size it'); return st;
  }
  function stop() { if (!st) return; st = null; over.hidden = true; cv.removeEventListener('pointerdown', down, true); cv.removeEventListener('pointermove', moveHover); cv.removeEventListener('pointerleave', leave);
    removeEventListener('keydown', keys, true); cv.style.cursor = ''; hover = null; drawBar(); paint(); }
  const c = { group: 'Draw', label: 'Blob brush', keys: ['shift+d'], run: () => st ? stop() : start() }; COMMANDS.push(c); if (typeof BINDINGS !== 'undefined' && !BINDINGS.has('shift+d')) BINDINGS.set('shift+d', c);
  LIVE.ops.blob_brush = async a => {
    if (!Array.isArray(a?.points) || !a.points.length) throw new Error('points: the stroke as [[x, y], ...] on the canvas');
    if (a.colour != null && !/^#[0-9a-f]{6}$/i.test(a.colour)) throw new Error('colour is a hex colour like #ff5c8a');
    const r = stroke(a.points, { size: a.size, colour: a.colour, erase: !!a.erase, steady: a.steady ?? 0 }); if (r.painted || r.erased) { commit(); refresh(); }
    return { ok: true, ...r, message: a.erase ? (r.erased ? `cut out of ${r.erased} shape${r.erased === 1 ? '' : 's'}` : 'nothing to erase there') : r.joined ? `joined with ${r.joined} shape${r.joined === 1 ? '' : 's'} of the same colour` : 'painted a new shape' };
  };
  return { start, stop, stroke, touches, state: () => st };
})();
