// ---------- Corner pin: a layer's four corners put anywhere, the picture following in perspective ----------
// Turn on Corner pin in a layer's panel (or run Corner pin: drag the corners) and drag its four corners on the
// canvas: the picture, footage, words or shape between them follows in true perspective, so a picture lies flat on a
// phone's screen, a poster on a wall or a sign seen from the side. Each corner is two numbers in the panel (how far
// it has moved from where it was, in the layer's own units), so corners key, ease and take formulas like anything
// else. Track the corners follows the four corners through the clip under the layer and keys them every frame: a
// screen replaced in a shot where the camera moves. Agents use corner_pin and track_corners.
const CornerPin = (() => {
  const NUM = CPIN.slice(1);     // the props, their labels and defaults are in app.js with the rest
  const SIGN = [[-1, -1], [1, -1], [1, 1], [-1, 1]];            // top left, top right, bottom right, bottom left
  const can = L => typeof Puppet !== 'undefined' && Puppet.can(L);
  const on = (L, o) => !!o.cpin && can(L) && NUM.some(k => Math.abs(+o[k] || 0) > 1e-6);

  // the layer's own box, round its middle, as the pins see it
  function half(L, t) { const b = bounds(L, t); return [Math.max(1e-3, Math.abs(b.w) / 2), Math.max(1e-3, Math.abs(b.h) / 2)]; }
  // its four corners where they rest, and where they are pinned
  const rest = (L, t) => { const [hw, hh] = half(L, t); return SIGN.map(([u, v]) => [u * hw, v * hh]); };
  const pinned = (L, o, t) => rest(L, t).map(([x, y], i) => [x + (+o[NUM[i * 2]] || 0), y + (+o[NUM[i * 2 + 1]] || 0)]);

  // the projective map that sends four points onto four others (eight equations, solved by elimination)
  function homography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; if (!f) continue; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
    }
    return b.map((v, i) => v / A[i][i]);
  }
  // a point of the layer to where the pins put it; past the vanishing line there is no place, so none is given
  function map(L, o, t) {
    if (!on(L, o)) return null;
    const H = homography(rest(L, t), pinned(L, o, t)); if (!H) return null;
    return (x, y) => { const w = H[6] * x + H[7] * y + 1; if (!(w > .02)) return [NaN, NaN]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
  }

  // ----- dragging the corners on the canvas -----
  const stage = document.getElementById('stage');
  const over = Object.assign(document.createElement('canvas'), { id: 'cpover', hidden: true }); stage.append(over);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `#cpover{position:absolute;pointer-events:none;z-index:5}#cpover[hidden]{display:none}` }));
  let tool = null;   // { id, drag: { i, dx, dy } }
  const layerOf = () => tool && S.layers.find(l => l.id === tool.id) || null;
  const mat = (L, t = time) => Puppet.mat(L, t);
  const toLocal = (L, x, y, t = time) => { const q = mat(L, t).inverse().transformPoint({ x, y }); return [q.x, q.y]; };
  const toScreen = (L, x, y, t = time) => { const q = mat(L, t).transformPoint({ x, y }); return [q.x, q.y]; };
  function placeOver() {
    const r = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - sr.left + 'px', top: r.top - sr.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
  }
  function paintOver() {
    const g = over.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.width, over.height);
    const L = layerOf(); if (!L) return; const k = over.width / S.w, d = devicePixelRatio || 1, t = kidT(L, time), o = state(L, time);
    const pts = pinned(L, o, t).map(([x, y]) => toScreen(L, x, y)).map(([x, y]) => [x * k, y * k]);
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
    g.lineWidth = 1 * d; g.strokeStyle = 'rgba(255,255,255,.85)'; g.setLineDash([4 * d, 3 * d]); g.stroke(); g.setLineDash([]);
    pts.forEach(([x, y], i) => {
      const keyed = L.keys[NUM[i * 2]]?.length || L.keys[NUM[i * 2 + 1]]?.length, hot = tool.drag?.i === i;
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x - (hot ? 7 : 6) * d, y - (hot ? 7 : 6) * d, (hot ? 14 : 12) * d, (hot ? 14 : 12) * d);
      g.fillStyle = keyed ? '#e8b84a' : '#ffffff'; g.fillRect(x - 4 * d, y - 4 * d, 8 * d, 8 * d);
    });
  }
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { if (tool && (!layerOf() || sel !== tool.id)) end(true); const r = rendered.apply(this, a); if (tool) { placeOver(); paintOver(); } return r; };
  function enter(L) {
    if (!L) return status('Select a layer to pin by its corners');
    if (!can(L)) return status('Corner pin works on flat layers: pictures, footage, text and shapes');
    if (L.locked) return status(`${L.name} is locked`);
    if (Puppet.tool) Puppet.end(true);
    if (typeof Pixels !== 'undefined') Pixels.end(true);
    if (!L.p.cpin) { L.p.cpin = true; refresh(); }
    tool = { id: L.id, drag: null }; over.hidden = false; placeOver(); paintOver();
    status('Corner pin: drag a corner to put it anywhere (a key at the playhead once a corner is keyed). Esc when done');
  }
  function end(quiet) { if (!tool) return; tool = null; over.hidden = true; if (!quiet) status('Done with the corners'); }
  // a corner moved to a point of the layer's own space, through the usual keying
  function setCorner(L, i, x, y, t = kidT(L, time)) {
    const [rx, ry] = rest(L, t)[i];
    setProp(L, NUM[i * 2], Math.round((x - rx) * 10) / 10); setProp(L, NUM[i * 2 + 1], Math.round((y - ry) * 10) / 10);
  }
  const nearCorner = (L, sx, sy) => { const k = cv.getBoundingClientRect().width / S.w, o = state(L, time); let best = -1, bd = 14 / k;
    pinned(L, o, kidT(L, time)).forEach(([x, y], i) => { const [px, py] = toScreen(L, x, y), dd = Math.hypot(px - sx, py - sy); if (dd < bd) { bd = dd; best = i; } }); return best; };
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !tool) return; const L = layerOf(); if (!L) return end();
    const [sx, sy] = toCanvas(e), i = nearCorner(L, sx, sy); if (i < 0) return;
    e.stopImmediatePropagation(); e.preventDefault(); placeOver();
    const [x, y] = pinned(L, state(L, time), kidT(L, time))[i], [lx, ly] = toLocal(L, sx, sy);
    tool.drag = { i, dx: x - lx, dy: y - ly }; try { cv.setPointerCapture(e.pointerId); } catch {}
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!tool?.drag) return; const L = layerOf(); if (!L) return; e.stopImmediatePropagation();
    const [sx, sy] = toCanvas(e), [lx, ly] = toLocal(L, sx, sy), d = tool.drag;
    setCorner(L, d.i, lx + d.dx, ly + d.dy); render();
  }, true);
  cv.addEventListener('pointerup', e => { if (!tool?.drag) return; e.stopImmediatePropagation(); tool.drag = null; refresh(); paintOver(); }, true);
  addEventListener('keydown', e => {
    if (!tool || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); end(); }
  }, true);

  // ----- Track the surface: the flat thing inside the four corners (a screen, a sign, a wall, a page) followed as a
  // whole, from as many textured spots inside it as can be found, its perspective fitted to them each frame against the
  // first frame (so it doesn't drift), spots that don't move with it (a hand passing, a reflection) dropped, and new ones
  // found as old ones are lost. The corners need no texture of their own, and may be covered or leave the frame -----
  function fitH(P, Q) {
    // the least-squares perspective from P to Q, worked out on points moved and scaled to sit round 0 for accuracy
    const nrm = X => { const mx = X.reduce((s, p) => s + p[0], 0) / X.length, my = X.reduce((s, p) => s + p[1], 0) / X.length, d = X.reduce((s, p) => s + Math.hypot(p[0] - mx, p[1] - my), 0) / X.length || 1, k = Math.SQRT2 / d; return { k, mx, my, Y: X.map(([x, y]) => [(x - mx) * k, (y - my) * k]) }; };
    const A = nrm(P), B = nrm(Q), M = Array.from({ length: 8 }, () => new Float64Array(9));
    for (let i = 0; i < P.length; i++) { const [x, y] = A.Y[i], [u, v] = B.Y[i];
      for (const [r, t] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) for (let a = 0; a < 8; a++) { for (let b = 0; b < 8; b++) M[a][b] += r[a] * r[b]; M[a][8] += r[a] * t; } }
    for (let c = 0; c < 8; c++) { let pv = c; for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[pv][c])) pv = r; if (Math.abs(M[pv][c]) < 1e-12) return null; [M[c], M[pv]] = [M[pv], M[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k < 9; k++) M[r][k] -= f * M[c][k]; } }
    const h = M.map((r, i) => r[8] / r[i]); h.push(1);
    // undo the moving and scaling: H = Tb^-1 * Hn * Ta
    const Ta = [A.k, 0, -A.k * A.mx, 0, A.k, -A.k * A.my, 0, 0, 1], Tbi = [1 / B.k, 0, B.mx, 0, 1 / B.k, B.my, 0, 0, 1];
    const mul = (X, Y) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => X[r * 3] * Y[c] + X[r * 3 + 1] * Y[3 + c] + X[r * 3 + 2] * Y[6 + c]));
    const H = mul(Tbi, mul(h, Ta)); return H.map(v => v / H[8]);
  }
  const hApply = (H, [x, y]) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
  const hInv = H => { const [a, b, c, d, e, f, g, h, i] = H, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C; if (Math.abs(det) < 1e-12) return null;
    return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map(v => v / det); };
  // the perspective most of the spots agree on: tries from four spots at a time, then fitted to all that agree with the best
  function ransacH(P, Q, tol = 2) {
    let best = null, bn = 0; let seed = 12345; const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
    for (let it = 0; it < 160 && P.length >= 4; it++) { const ix = new Set(); while (ix.size < 4) ix.add(rnd(P.length)); const I = [...ix], H = fitH(I.map(i => P[i]), I.map(i => Q[i])); if (!H) continue;
      let n = 0; for (let i = 0; i < P.length; i++) { const e = hApply(H, P[i]); if (Math.hypot(e[0] - Q[i][0], e[1] - Q[i][1]) < tol) n++; } if (n > bn) { bn = n; best = H; } }
    if (!best) return null; const keep = P.map((p, i) => { const e = hApply(best, p); return Math.hypot(e[0] - Q[i][0], e[1] - Q[i][1]) < tol * 1.5; });
    const H = keep.filter(Boolean).length >= 4 ? fitH(P.filter((_, i) => keep[i]), Q.filter((_, i) => keep[i])) : best; return { H: H || best, keep };
  }
  function planePaths(list, quad) {
    const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
    const span = Math.max(8, Math.min(...[0, 1].map(k => Math.max(...quad.map(q => q[k])) - Math.min(...quad.map(q => q[k]))))), gap = Math.max(3, Math.min(12, span / 10));
    const seed = (im, P, near = []) => Track.corners(im, 800, gap, 4).filter(([x, y]) => inside(P, x, y) && near.every(q => Math.hypot(q[0] - x, q[1] - y) >= gap)).slice(0, 200);
    let pts = seed(list[0].im, quad).map(p => ({ p, ref: p })); const want = pts.length;
    if (want < 6) throw new Error('there is too little texture inside the corners to follow the surface: put them round a screen, sign or page with something on it');
    const Hs = [[1, 0, 0, 0, 1, 0, 0, 0, 1]]; let prev = Track.pyramid(list[0].im), lost = -1;
    for (let f = 1; f < list.length; f++) {
      const next = Track.pyramid(list[f].im), keep = [];
      for (const q of pts) { const n = Track.lk(prev, next, q.p[0], q.p[1], 7); if (!n) continue; const b = Track.lk(next, prev, n[0], n[1], 7); if (b && Math.hypot(b[0] - q.p[0], b[1] - q.p[1]) < 1) keep.push({ p: n, ref: q.ref }); }
      if (keep.length < 6) { lost = f; break; }
      const R = ransacH(keep.map(q => q.ref), keep.map(q => q.p)); if (!R) { lost = f; break; }
      pts = keep.filter((_, i) => R.keep[i]); if (pts.length < 6) { lost = f; break; }
      Hs.push(R.H);
      if (pts.length < Math.max(12, want * .6)) { const iv = hInv(R.H); if (iv) pts = pts.concat(seed(list[f].im, quad.map(q => hApply(R.H, q)), pts.map(q => q.p)).map(p => ({ p, ref: hApply(iv, p) }))); }
      prev = next;
    }
    return quad.map(q => list.map((_, f) => f < Hs.length ? hApply(Hs[f], q) : null));
  }

  // ----- Track the corners: the four corners followed through the clip under them, keyed every frame -----
  async function trackCorners({ id = sel, video, from = time, to, fps = 24, plane = false } = {}, progress) {
    const L = S.layers.find(l => l.id === +id) || S.layers.find(l => l.name === String(id));
    if (!L) throw new Error('pick the layer to pin first');
    if (!can(L)) throw new Error('Corner pin works on flat layers: pictures, footage, text and shapes');
    L.p.cpin = true;
    const t0g = from, o0 = state(L, t0g), lt0 = kidT(L, t0g);
    const at0 = pinned(L, o0, lt0).map(([x, y]) => toScreen(L, x, y, t0g));
    const mid = [at0.reduce((s, p) => s + p[0], 0) / 4, at0.reduce((s, p) => s + p[1], 0) / 4];
    const inside = (V, p) => { const [u, v] = Track.toClip(V, t0g, p); return u >= 0 && u <= 1 && v >= 0 && v <= 1; };
    const V = video != null ? S.layers.find(l => l.id === +video || l.name === String(video))
      : [...S.layers].reverse().find(X => X !== L && X.type === 'video' && visibleAt(X, t0g) && inside(X, mid));
    if (!V || V.type !== 'video') throw new Error('put the layer over a video clip, with its corners on the corners to follow, at the frame to start from');
    const t0 = Math.max(t0g, lin(V)), end = Math.min(to ?? lout(V), lout(V), lout(L));
    if (end - t0 < .05) throw new Error('there is no more of the clip after the playhead to follow');
    const F = await Track.frames(V, t0, end, fps, 480, progress);
    const pts = at0.map(p => { const [u, v] = Track.toClip(V, t0, p); return [u * F.W, v * F.H]; });
    const paths = plane ? planePaths(F.list, pts) : Track.follow(F.list, pts, 9), got = []; let lost = null;
    for (let f = 0; f < F.list.length; f++) {
      if (paths.some(p => !p[f])) { lost = F.list[f].t; break; }
      got.push({ t: F.list[f].t, c: paths.map(p => Track.toCanvas(V, F.list[f].t, [p[f][0] / F.W, p[f][1] / F.H])) });
    }
    if (got.length < 2) throw new Error('the corners could not be followed: put them on spots with texture (real corners), not plain patches');
    const last = got[got.length - 1].t;
    for (const k of NUM) if (L.keys[k]) { L.keys[k] = L.keys[k].filter(kf => kf.t < kidT(L, t0) - 1e-6 || kf.t > kidT(L, last) + 1e-6); if (!L.keys[k].length) delete L.keys[k]; }
    for (const g of got) {
      const lt = kidT(L, g.t), R = rest(L, lt);
      g.c.forEach((p, i) => { const [lx, ly] = toLocal(L, p[0], p[1], g.t);
        setKey(L, NUM[i * 2], lt, Math.round((lx - R[i][0]) * 10) / 10, 'linear'); setKey(L, NUM[i * 2 + 1], lt, Math.round((ly - R[i][1]) * 10) / 10, 'linear'); });
    }
    L.track = { video: V.id, from: t0, to: last, points: 4, ...(plane ? { surface: true } : {}) };
    return { frames: got.length, from: t0, to: last, lost, video: V.name };
  }

  // ----- the panel, the palette and agents -----
  document.getElementById('props')?.addEventListener('click', e => {
    if (e.target.closest('[data-cpdrag]')) { e.stopPropagation(); tool ? end() : enter(cur()); }
    if (e.target.closest('[data-cpreset]')) { e.stopPropagation(); const L = cur(); if (!L) return; for (const k of NUM) { delete L.keys[k]; L.p[k] = 0; } end(true); refresh(); status(`${L.name}'s corners are back where they were`); }
    if (e.target.closest('[data-cptrack]')) { e.stopPropagation(); runTrack(); }
    if (e.target.closest('[data-cpplane]')) { e.stopPropagation(); runTrack(true); }
  });
  async function runTrack(plane = false) {
    status(`Tracking the ${plane ? 'surface' : 'corners'}: reading the clip\u2019s frames…`);
    try { const r = await trackCorners({ plane }, p => status(`Tracking the ${plane ? 'surface' : 'corners'}: ${Math.round(p * 100)}%`)); commit?.(); refresh();
      status(`${plane ? 'Surface' : 'Corners'} pinned for ${(r.to - r.from).toFixed(1)} s, ${r.frames} frames${r.lost != null ? `; ${plane ? 'the surface' : 'a corner'} was lost at ${r.lost.toFixed(2)} s` : ''}`); }
    catch (e) { status(e.message); }
  }
  // the buttons under the Corner pin switch
  const panel = L => can(L) ? `<div class="btnrow wide cpbtns"><button class="tb small${tool?.id === L.id ? ' on' : ''}" data-cpdrag title="Drag the four corners on the canvas">Drag corners</button>
    <button class="tb small" data-cptrack title="Follow the four corners through the clip under the layer, keyed every frame">Track</button><button class="tb small" data-cpplane title="Follow the flat thing inside the corners (a screen, a sign, a page) as a whole: the corners may be covered or leave the frame">Track the surface</button><button class="tb small" data-cpreset title="Put the corners back">Reset</button></div>` : '';
  COMMANDS.push({ group: 'Layer', label: 'Corner pin: drag the corners', keys: [], run: () => tool ? end() : enter(cur()) });
  COMMANDS.push({ group: 'Edit', label: 'Track the corners (corner pin the selected layer to the clip under it)', keys: [], run: () => runTrack() });
  COMMANDS.push({ group: 'Edit', label: 'Track the surface (corner pin the selected layer to the flat thing under it)', keys: [], run: () => runTrack(true) });
  const findL = ref => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === String(ref)); if (!L) throw new Error(`No layer ${JSON.stringify(ref)}`); return L; };
  Object.assign(LIVE.ops, {
    corner_pin: a => {
      const L = findL(a.layer); if (!can(L)) throw new Error(`${L.name} is a ${L.type}: corner pin works on pictures, footage, text and shapes`);
      if (a.remove) { for (const k of NUM) { delete L.keys[k]; L.p[k] = 0; } L.p.cpin = false; refresh(); return { ok: true, message: `took the corner pin off ${L.name}` }; }
      const c = a.corners; if (!Array.isArray(c) || c.length !== 4 || !c.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
        throw new Error('corners: four [x, y] points on the canvas, top left, top right, bottom right, bottom left');
      const tg = a.at != null ? +a.at : time, lt = kidT(L, tg), R = rest(L, lt); L.p.cpin = true;
      c.forEach(([x, y], i) => { const [lx, ly] = toLocal(L, x, y, tg), vx = Math.round((lx - R[i][0]) * 10) / 10, vy = Math.round((ly - R[i][1]) * 10) / 10;
        if (a.at != null || L.keys[NUM[i * 2]]?.length) { setKey(L, NUM[i * 2], lt, vx); setKey(L, NUM[i * 2 + 1], lt, vy); } else { L.p[NUM[i * 2]] = vx; L.p[NUM[i * 2 + 1]] = vy; } });
      refresh();
      return { ok: true, message: `pinned ${L.name}'s corners${a.at != null ? ` at ${tg}s (keyed)` : ''}`, offsets: NUM.map(k => +state(L, tg)[k]) };
    },
    track_corners: async a => { const r = await trackCorners({ id: a.layer ?? sel, video: a.video, from: a.from ?? time, to: a.to, fps: a.fps ?? 24, plane: !!a.surface }); refresh();
      return { ok: true, message: `corners followed for ${(r.to - r.from).toFixed(2)} s (${r.frames} frames)${r.lost != null ? `, a corner lost at ${r.lost.toFixed(2)} s` : ''}`, ...r }; },
  });

  return { NUM, on, map, homography, pinned, rest, enter, end, panel, trackCorners, fitH, ransacH, planePaths, get tool() { return tool ? { id: tool.id } : null; } };
})();
