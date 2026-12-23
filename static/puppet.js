// ---------- Puppet pins: bend a picture, a shape or words by pins stuck in it ----------
// Puppet pins (the command search, or the button in a layer's Transform section) sticks pins in a layer: click it to
// add one, drag a pin to move it, Alt-click one to take it out. The layer bends round its pins as if it were rubber
// held at those points, staying as stiff as it can between them (rigid moving least squares over a mesh of its box),
// so an arm can wave, a tail swing or a word lean without anything else on it stretching. Each move of a pin is a
// keyframe at the playhead, so a pin moved at two times animates between them. Works on anything flat that draws:
// pictures, footage, text and shapes.
const Puppet = (() => {
  const N = 16;                                        // the mesh: up to N squares along the longer side, two triangles each
  const easeIO = typeof EASES !== 'undefined' ? EASES.easeInOut : (k => k);
  const can = L => L && !['camera', 'group', 'world', 'adjust', 'audio'].includes(L.type) && !(typeof R3D !== 'undefined' && R3D.wants(L));
  // where a pin is at T, in the layer's own units round its middle
  function pinAt(p, t) {
    const ks = p.keys; if (!ks?.length) return [p.x, p.y];
    if (t <= ks[0].t) return [ks[0].x, ks[0].y];
    for (let i = 0; i < ks.length - 1; i++) { const a = ks[i], b = ks[i + 1];
      if (t <= b.t) { const k = easeIO((t - a.t) / (b.t - a.t || 1)); return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k]; } }
    const z = ks[ks.length - 1]; return [z.x, z.y];
  }
  const moved = (L, t) => L.pins?.length && L.pins.some(p => { const [x, y] = pinAt(p, t); return Math.abs(x - p.x) > 1e-3 || Math.abs(y - p.y) > 1e-3; });
  // a point's new place: the rigid fit of the pins' moves, weighted by nearness (complex numbers for 2D turns)
  function bend(px, py, P, Q) {
    let sw = 0, cx = 0, cy = 0, qx = 0, qy = 0; const w = new Float64Array(P.length);
    for (let i = 0; i < P.length; i++) { const d2 = (P[i][0] - px) ** 2 + (P[i][1] - py) ** 2; if (d2 < 1e-8) return Q[i]; w[i] = 1 / d2; sw += w[i]; cx += w[i] * P[i][0]; cy += w[i] * P[i][1]; qx += w[i] * Q[i][0]; qy += w[i] * Q[i][1]; }
    cx /= sw; cy /= sw; qx /= sw; qy /= sw;
    if (P.length === 1) return [px + qx - cx, py + qy - cy];
    let re = 0, im = 0;
    for (let i = 0; i < P.length; i++) { const ax = P[i][0] - cx, ay = P[i][1] - cy, bx = Q[i][0] - qx, by = Q[i][1] - qy;
      re += w[i] * (bx * ax + by * ay); im += w[i] * (by * ax - bx * ay); }   // q̂ times the conjugate of p̂
    const dx = px - cx, dy = py - cy, fx = re * dx - im * dy, fy = re * dy + im * dx, fl = Math.hypot(fx, fy), dl = Math.hypot(dx, dy);
    return fl < 1e-12 ? [px + qx - cx, py + qy - cy] : [fx / fl * dl + qx, fy / fl * dl + qy];
  }
  // the layer drawn as usual onto a sheet of its own, bent onto a second sheet the size of the canvas a triangle at a
  // time, and that laid down once, so its fade, blur and shadow are the whole layer's and no seam shows
  const SHEET = document.createElement('canvas'), DEV = document.createElement('canvas');
  // AFTER, if given, takes each bent point on to where it finally goes (the corner pin's perspective)
  function draw(c, L, o, t, content, after = null) {
    const b = bounds(L, t), pad = Math.max(8, (o.strokeWidth || 0) + (o.shadow || 0) * 2), bw = Math.max(1, Math.abs(b.w) + pad * 2), bh = Math.max(1, Math.abs(b.h) + pad * 2);
    const M = c.getTransform(), k = Math.min(4, Math.max(.25, Math.hypot(M.a, M.b))), s = Math.min(k, 2048 / Math.max(bw, bh));
    const W = Math.ceil(bw * s), H = Math.ceil(bh * s); if (SHEET.width !== W || SHEET.height !== H) { SHEET.width = W; SHEET.height = H; }
    const g = SHEET.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(s, 0, 0, s, bw / 2 * s, bh / 2 * s);
    content(g, L, o, t);
    const bent = L.pins?.length && moved(L, t), P = bent ? L.pins.map(p => [p.x, p.y]) : [], Q = bent ? L.pins.map(p => pinAt(p, t)) : [];
    const to = (x, y) => { const q = bent ? bend(x, y, P, Q) : [x, y]; return after ? after(q[0], q[1]) : q; };
    if (DEV.width !== c.canvas.width || DEV.height !== c.canvas.height) { DEV.width = c.canvas.width; DEV.height = c.canvas.height; }
    const dc = DEV.getContext('2d'); dc.setTransform(1, 0, 0, 1, 0, 0); dc.clearRect(0, 0, DEV.width, DEV.height); dc.setTransform(M);
    // squares, as near square as the box allows, so the triangles are never long and thin
    const nx = bw >= bh ? N : Math.max(2, Math.round(N * bw / bh)), ny = bh >= bw ? N : Math.max(2, Math.round(N * bh / bw));
    const at = [], from = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = -bw / 2 + bw * i / nx, y = -bh / 2 + bh * j / ny; from.push([(x + bw / 2) * s, (y + bh / 2) * s]); at.push(to(x, y)); }
    const tri = (a, b2, d) => {
      const [x0, y0] = from[a], [x1, y1] = from[b2], [x2, y2] = from[d], [u0, v0] = at[a], [u1, v1] = at[b2], [u2, v2] = at[d];
      const den = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(den) < 1e-9 || ![u0, v0, u1, v1, u2, v2].every(Number.isFinite)) return;
      // the affine map from the sheet's triangle onto the bent one
      const A = ((u1 - u0) * (y2 - y0) - (u2 - u0) * (y1 - y0)) / den, B = ((v1 - v0) * (y2 - y0) - (v2 - v0) * (y1 - y0)) / den;
      const C = ((u2 - u0) * (x1 - x0) - (u1 - u0) * (x2 - x0)) / den, D = ((v2 - v0) * (x1 - x0) - (v1 - v0) * (x2 - x0)) / den;
      const E = u0 - A * x0 - C * y0, F = v0 - B * x0 - D * y0;
      // each edge pushed out by a pixel, so the seams between triangles never show
      const T = [[u0, v0], [u1, v1], [u2, v2]], e = 1 / k, cw = Math.sign((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)) || 1;
      const nrm = (a, b2) => { const dx = b2[0] - a[0], dy = b2[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l * cw, -dx / l * cw]; };
      const G = T.map((p, i) => { const n1 = nrm(T[(i + 2) % 3], p), n2 = nrm(p, T[(i + 1) % 3]), dot = n1[0] * n2[0] + n1[1] * n2[1], m = Math.min(4, 1 / Math.max(.25, (1 + dot) / 2));
        const bx = n1[0] + n2[0], by = n1[1] + n2[1], bl = Math.hypot(bx, by) || 1; return [p[0] + bx / bl * e * Math.sqrt(m), p[1] + by / bl * e * Math.sqrt(m)]; });
      dc.save(); dc.beginPath(); dc.moveTo(G[0][0], G[0][1]); dc.lineTo(G[1][0], G[1][1]); dc.lineTo(G[2][0], G[2][1]); dc.closePath(); dc.clip();
      dc.transform(A, B, C, D, E, F); dc.drawImage(SHEET, 0, 0); dc.restore();
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * (nx + 1) + i; tri(q, q + 1, q + nx + 1); tri(q + 1, q + nx + 2, q + nx + 1); }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(DEV, 0, 0); c.restore();
    return true;
  }

  // ----- the tool on the canvas -----
  const stage = document.getElementById('stage');
  const over = Object.assign(document.createElement('canvas'), { id: 'pupover', hidden: true }); stage.append(over);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `#pupover{position:absolute;pointer-events:none;z-index:5}#pupover[hidden]{display:none}` }));
  let tool = null;   // { id, drag: { pin, dx, dy } }
  const layerOf = () => tool && S.layers.find(l => l.id === tool.id) || null;
  function place() {
    const r = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - sr.left + 'px', top: r.top - sr.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
  }
  // the layer's own frame on the canvas (its group too), to put pins where they show
  function matOf(L, t = time) {
    const o = state(L, t); let m = new DOMMatrix(); const G = groupOf(L);
    if (G) { const g = groupScale(G, t); m = m.translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax, -G.p.ay); }
    return m.translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6);
  }
  const toLocal = (L, x, y) => { const q = matOf(L).inverse().transformPoint({ x, y }); return [q.x, q.y]; };
  const toScreen = (L, x, y) => { const q = matOf(L).transformPoint({ x, y }); return [q.x, q.y]; };
  function paintOver() {
    const g = over.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.width, over.height);
    const L = layerOf(); if (!L) return; const k = over.width / S.w, d = devicePixelRatio || 1;
    for (const p of L.pins || []) {
      const [x, y] = pinAt(p, kidT(L, time)), [sx, sy] = toScreen(L, x, y), on = tool.drag?.pin === p;
      g.beginPath(); g.arc(sx * k, sy * k, (on ? 7 : 6) * d, 0, Math.PI * 2); g.fillStyle = 'rgba(0,0,0,.55)'; g.fill();
      g.beginPath(); g.arc(sx * k, sy * k, (on ? 5 : 4) * d, 0, Math.PI * 2); g.fillStyle = p.keys?.length > 1 ? '#e8b84a' : '#ffffff'; g.fill();
    }
  }
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { if (tool && !layerOf()) end(true); const r = rendered.apply(this, a); if (tool) { place(); paintOver(); } return r; };
  function enter(L) {
    if (!L) return status('Select a layer to put pins in');
    if (!can(L)) return status(`Pins go in flat layers: pictures, footage, text and shapes`);
    if (L.locked) return status(`${L.name} is locked`);
    if (typeof Pixels !== 'undefined') Pixels.end(true);
    tool = { id: L.id, drag: null }; over.hidden = false; place(); paintOver();
    status('Pins: click the layer to add one, drag one to bend it (a key at the playhead), Alt-click one to take it out. Esc when done');
  }
  function end(quiet) { if (!tool) return; tool = null; over.hidden = true; if (!quiet) status('Done with pins'); }
  // a pin's place at the playhead, keyed; the first move of a new pin keys where it was at the layer's start too
  function setPin(L, p, x, y, t = kidT(L, time)) {
    p.keys ||= [];
    if (!p.keys.length && t > lin(L) + .5 / FPS) p.keys.push({ t: lin(L), x: p.x, y: p.y });
    const k = p.keys.find(q => Math.abs(q.t - t) < .5 / FPS);
    if (k) { k.x = x; k.y = y; } else p.keys.push({ t: Math.round(t * 1000) / 1000, x, y });
    p.keys.sort((a, b) => a.t - b.t);
  }
  const near = (L, sx, sy) => { const k = cv.getBoundingClientRect().width / S.w; let best = null, bd = 12 / k;
    for (const p of L.pins || []) { const [x, y] = pinAt(p, kidT(L, time)), [px, py] = toScreen(L, x, y), d = Math.hypot(px - sx, py - sy); if (d < bd) { bd = d; best = p; } } return best; };
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !tool) return; const L = layerOf(); if (!L) return end();
    e.stopImmediatePropagation(); e.preventDefault(); place();
    const [sx, sy] = toCanvas(e), hit = near(L, sx, sy);
    if (hit && e.altKey) { L.pins = L.pins.filter(p => p !== hit); if (!L.pins.length) delete L.pins; refresh(); return paintOver(); }
    if (hit) { const [x, y] = pinAt(hit, kidT(L, time)), [lx, ly] = toLocal(L, sx, sy); tool.drag = { pin: hit, dx: x - lx, dy: y - ly }; try { cv.setPointerCapture(e.pointerId); } catch {} return; }
    // a new pin where the layer is now: its rest place is where that point sits before any bending
    const [lx, ly] = toLocal(L, sx, sy), b = bounds(L, time);
    if (Math.abs(lx) > Math.abs(b.w) / 2 + 20 || Math.abs(ly) > Math.abs(b.h) / 2 + 20) return status('Click on the layer to put a pin in it');
    (L.pins ||= []).push({ x: Math.round(lx * 10) / 10, y: Math.round(ly * 10) / 10 }); refresh(); paintOver();
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!tool?.drag) return; const L = layerOf(); if (!L) return; e.stopImmediatePropagation();
    const [sx, sy] = toCanvas(e), [lx, ly] = toLocal(L, sx, sy), d = tool.drag;
    setPin(L, d.pin, Math.round((lx + d.dx) * 10) / 10, Math.round((ly + d.dy) * 10) / 10); render();
  }, true);
  cv.addEventListener('pointerup', e => { if (!tool?.drag) return; e.stopImmediatePropagation(); tool.drag = null; refresh(); paintOver(); }, true);
  addEventListener('keydown', e => {
    if (!tool || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); end(); }
  }, true);

  COMMANDS.push({ group: 'Layer', label: 'Puppet pins: bend the layer', keys: [], run: () => tool ? end() : enter(cur()) });
  document.getElementById('props')?.addEventListener('click', e => {
    if (e.target.closest('[data-puppet]')) { e.stopPropagation(); tool ? end() : enter(cur()); }
    if (e.target.closest('[data-puppet-off]')) { e.stopPropagation(); const L = cur(); if (L?.pins) { delete L.pins; end(true); refresh(); status(`Took the pins out of ${L.name}`); } }
  });
  // agents: pins by where they go in the layer's box (0,0 its top left, in its own units), and where they move to
  const findL = ref => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === String(ref)); if (!L) throw new Error(`No layer ${JSON.stringify(ref)}`); return L; };
  Object.assign(LIVE.ops, {
    set_pins: a => {
      const L = findL(a.layer); if (!can(L)) throw new Error(`${L.name} is a ${L.type}: pins go in pictures, footage, text and shapes`);
      if (a.remove) { delete L.pins; refresh(); return { ok: true, message: `took the pins out of ${L.name}` }; }
      const b = bounds(L, time), hw = Math.abs(b.w) / 2, hh = Math.abs(b.h) / 2;
      L.pins = (a.pins || []).map((q, i) => {
        if (!Array.isArray(q.at) || q.at.length !== 2) throw new Error(`pin ${i + 1} needs at: [x, y] in the layer's box`);
        const p = { x: +q.at[0] - hw, y: +q.at[1] - hh };
        for (const k of q.moves || []) { const to = k.to; if (!Array.isArray(to)) throw new Error(`pin ${i + 1}: each move needs to: [x, y]`); setPin(L, p, +to[0] - hw, +to[1] - hh, beatTime(k.at ?? k.t ?? time)); }
        return p;
      });
      if (!L.pins.length) delete L.pins;
      refresh();
      return { ok: true, message: `${L.pins?.length || 0} pins in ${L.name}`, box: { w: Math.round(hw * 2), h: Math.round(hh * 2) }, pins: (L.pins || []).map(p => ({ at: [Math.round(p.x + hw), Math.round(p.y + hh)], keys: (p.keys || []).length })) };
    },
  });
  return { draw, bend, pinAt, moved, enter, end, can, mat: matOf, get tool() { return tool ? { id: tool.id } : null; } };
})();
