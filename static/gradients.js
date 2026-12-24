// ---------- More gradients: Angular, Diamond and Mesh ----------
// Next to Linear and Radial, any fill (shapes, text, sound shapes) can be Angular (the colours round its middle, from
// Angle), Diamond (out from the middle to the four sides, turned by Angle) or Mesh: colour points placed anywhere in
// the shape, blended smoothly between them in a colour space where blends stay bright (no grey middles). Edit mesh
// points (in the Style section, or the palette) puts the points on the canvas: drag one to move it, click inside the
// shape to add one in the colour already there, pick a point and change its colour in the panel, Delete takes it
// out, Esc ends. Flow % and Flow speed set the points drifting, each on its own path, for a living background, and
// key like any number. Exports to SVG and CSS carry them as a picture of the fill where those formats have no such
// gradient. Agents use mesh_gradient.
const Gradients = (() => {
  GRADS.push(['conic', 'Angular'], ['diamond', 'Diamond'], ['mesh', 'Mesh']);
  Object.assign(DEFAULTS, { meshPts: null, meshFlow: 0, meshSpeed: 2 });
  Object.assign(LABEL, { meshPts: 'Mesh points', meshFlow: 'Flow %', meshSpeed: 'Flow speed' });
  const KEYS = ['meshPts', 'meshFlow', 'meshSpeed'];
  for (const ks of Object.values(PROPS)) { const i = ks.indexOf('gradMorph'); if (i >= 0 && !ks.includes('meshPts')) ks.splice(i + 1, 0, ...KEYS); }
  for (const g of GROUPS) { const i = g[1].indexOf('gradMorph'); if (i >= 0 && !g[1].includes('meshPts')) g[1].splice(i + 1, 0, ...KEYS); }
  ANIM.push('meshFlow', 'meshSpeed');
  const SHOW = window.PROP_SHOW || (window.PROP_SHOW = {});
  SHOW.meshPts = SHOW.meshFlow = SHOW.meshSpeed = (L, o) => o.grad === 'mesh';

  // ----- colours in OKLab, where a blend between two bright colours stays bright -----
  const lin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, enc = v => v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  function hexRGB(c) { const s = resolveColor(c), m = /^#?([0-9a-f]{6})/i.exec(s || ''); if (m) { const n = parseInt(m[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
    const x = document.createElement('canvas').getContext('2d'); x.fillStyle = s || '#000'; const v = x.fillStyle; if (/^#/.test(v)) return hexRGB(v);
    const q = /rgba?\(([^)]+)\)/.exec(v); return q ? q[1].split(',').slice(0, 3).map(n => +n / 255) : [0, 0, 0]; }
  function toLab([r, g, b]) {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  function fromLab([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(v => Math.round(255 * enc(Math.max(0, Math.min(1, v)))));
  }
  // ----- the mesh: a smooth surface through every point's colour (thin-plate splines, one for each of L, a and b) -----
  function solve(A, B) {   // A x = B for several right-hand sides, by elimination with pivoting
    const n = A.length, m = B[0].length;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
      const d = A[c][c]; if (Math.abs(d) < 1e-12) continue;
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / d; if (!f) continue; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; for (let k = 0; k < m; k++) B[r][k] -= f * B[c][k]; }
    }
    return B.map((row, i) => row.map(v => Math.abs(A[i][i]) < 1e-12 ? 0 : v / A[i][i]));
  }
  const phi = r2 => r2 > 1e-12 ? r2 * Math.log(r2) * 0.5 : 0;   // r² log r
  function surface(pts, aspect) {
    const n = pts.length, P = pts.map(p => [p[0] * aspect, p[1]]), C = pts.map(p => toLab(hexRGB(p[2])));
    if (n === 1) return () => C[0];
    const A = [], B = [], lam = 1e-4;
    for (let i = 0; i < n; i++) { A.push([...P.map((q, j) => phi((P[i][0] - q[0]) ** 2 + (P[i][1] - q[1]) ** 2) + (i === j ? lam : 0)), 1, P[i][0], P[i][1]]); B.push(C[i]); }
    A.push([...Array(n).fill(1), 0, 0, 0]); A.push([...P.map(q => q[0]), 0, 0, 0]); A.push([...P.map(q => q[1]), 0, 0, 0]); B.push([0, 0, 0], [0, 0, 0], [0, 0, 0]);
    const X = solve(A, B);
    return (u, v) => { const x = u * aspect, out = [X[n][0] + X[n + 1][0] * x + X[n + 2][0] * v, X[n][1] + X[n + 1][1] * x + X[n + 2][1] * v, X[n][2] + X[n + 1][2] * x + X[n + 2][2] * v];
      for (let i = 0; i < n; i++) { const f = phi((x - P[i][0]) ** 2 + (v - P[i][1]) ** 2); out[0] += X[i][0] * f; out[1] += X[i][1] * f; out[2] += X[i][2] * f; }
      out[0] = Math.max(0, Math.min(1, out[0])); return out; };
  }
  // where the points are at time t: each drifts on its own loop when Flow is on
  function pointsAt(o, t) {
    const P = Array.isArray(o.meshPts) && o.meshPts.length ? o.meshPts : defaults(o), A = Math.max(0, +o.meshFlow || 0) / 100, f = (+o.meshSpeed || 0) / 10;
    if (!A || !f) return P;
    return P.map((p, i) => { const ph = i * 2.399, w = 2 * Math.PI * f * (t || 0);
      return [p[0] + A * Math.sin(w * (1 + 0.13 * (i % 3)) + ph), p[1] + A * Math.cos(w * (0.8 + 0.11 * (i % 4)) + ph * 1.7), p[2]]; });
  }
  // a starting mesh from the layer's own colours
  function defaults(o) {
    const c = [o.fill, o.mid1, o.mid2, o.mid3, o.fill2].map(v => isColor(resolveColor(v)) ? resolveColor(v) : null), a = c[0] || '#ff6b6b', b = c[4] || '#4d6bff';
    const mix = (x, y, k) => { const p = toLab(hexRGB(x)), q = toLab(hexRGB(y)); return '#' + fromLab(p.map((v, i) => v + (q[i] - v) * k)).map(n => n.toString(16).padStart(2, '0')).join(''); };
    return [[.12, .15, a], [.88, .2, c[1] || mix(a, b, .35)], [.5, .55, c[2] || '#ffe6a8'], [.15, .85, c[3] || mix(a, b, .7)], [.86, .86, b]];
  }
  // ----- pictures of the fills, small (they are smooth), cached by what they show -----
  const CACHE = new Map();
  function picture(o, w, h, t) {
    const kind = o.grad, aw = Math.abs(w) || 1, ah = Math.abs(h) || 1, big = kind === 'mesh' ? 128 : 256;
    const rw = Math.max(8, Math.round(aw >= ah ? big : big * aw / ah)), rh = Math.max(8, Math.round(ah >= aw ? big : big * ah / aw));
    const pts = kind === 'mesh' ? pointsAt(o, t) : null;
    const key = kind === 'mesh' ? `m|${rw}|${rh}|${JSON.stringify(pts.map(p => [+p[0].toFixed(4), +p[1].toFixed(4), p[2]]))}`
      : `${kind}|${rw}|${rh}|${Math.round((+o.gradAngle || 0) * 10)}|${[o.fill, ...MIDS.map(k => o[k]), o.fill2].map(resolveColor).join(',')}`;
    let c = CACHE.get(key); if (c) return c;
    c = document.createElement('canvas'); c.width = rw; c.height = rh; const x = c.getContext('2d'), im = x.createImageData(rw, rh), d = im.data;
    if (kind === 'mesh') {
      const f = surface(pts, aw / ah);
      for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) { const rgb = fromLab(f((i + .5) / rw, (j + .5) / rh)), q = (j * rw + i) * 4; d[q] = rgb[0]; d[q + 1] = rgb[1]; d[q + 2] = rgb[2]; d[q + 3] = 255; }
    } else {
      // diamond: out from the middle to the sides' middles, through the stops, turned by Angle
      const stops = [o.fill, ...MIDS.map(k => o[k]).filter(v => isColor(resolveColor(v))), o.fill2].map(v => toLab(hexRGB(v)));
      const lut = Array.from({ length: 256 }, (_, k) => { const s = k / 255 * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(s)), u = s - i; return fromLab(stops[i].map((v, n) => v + (stops[i + 1][n] - v) * u)); });
      const a = (+o.gradAngle || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), start = a - Math.PI / 2;
      for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) {
        const px = ((i + .5) / rw - .5) * aw, py = ((j + .5) / rh - .5) * ah, rx = px * ca + py * sa, ry = -px * sa + py * ca;
        // angular: round the middle from Angle; diamond: out to the sides' middles
        const tt = kind === 'conic' ? ((Math.atan2(py, px) - start) / (2 * Math.PI) % 1 + 1) % 1 : Math.min(1, Math.abs(rx) / (aw / 2) + Math.abs(ry) / (ah / 2)), rgb = lut[Math.round(tt * 255)], q = (j * rw + i) * 4;
        d[q] = rgb[0]; d[q + 1] = rgb[1]; d[q + 2] = rgb[2]; d[q + 3] = 255; }
    }
    x.putImageData(im, 0, 0);
    CACHE.set(key, c); if (CACHE.size > 60) CACHE.delete(CACHE.keys().next().value);
    return c;
  }
  // ----- the fill: the new kinds here, everything else as before -----
  const base = fillOf;
  // eslint-disable-next-line no-global-assign
  fillOf = function (c, o, w, h) {
    const k = o.grad;
    if (k === 'conic' && isColor(o.fill2) && c.createConicGradient) {
      const g = c.createConicGradient(((+o.gradAngle || 0) - 90) * Math.PI / 180, 0, 0), stops = [o.fill, ...MIDS.map(m => o[m]).filter(isColor), o.fill2];
      stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g;
    }
    if ((k === 'diamond' && isColor(o.fill2)) || k === 'mesh') {
      const pic = picture(o, w, h, o._t ?? time), p = c.createPattern(pic, 'no-repeat');
      p.setTransform(new DOMMatrix().translate(-Math.abs(w) / 2, -Math.abs(h) / 2).scale(Math.abs(w) / pic.width, Math.abs(h) / pic.height)); return p;
    }
    return base(c, o, w, h);
  };
  // the fill as a picture's address, for SVG and CSS, which have no such gradients
  const url = (o, w, h, t = time) => picture(o, w, h, t).toDataURL('image/png');

  // ----- editing the points on the canvas -----
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  PANEL.meshPts = L => {
    const o = state(L, time), P = Array.isArray(L.p.meshPts) && L.p.meshPts.length ? L.p.meshPts : defaults(o), pick = tool && tool.id === L.id && tool.pick != null ? tool.pick : null;
    return `<div class="btnrow wide meshrow"><button class="tb small${tool && tool.id === L.id ? ' on' : ''}" data-meshedit="1">${tool && tool.id === L.id ? 'Done with the points' : 'Edit mesh points'}</button><span class="note">${P.length} point${P.length === 1 ? '' : 's'}</span></div>` +
      (pick != null && P[pick] ? `<div class="row wide"><label>Point ${pick + 1}</label><input type="color" value="${esc(resolveColor(P[pick][2]))}" data-meshcol="${pick}"><button class="tb small" data-meshdel="${pick}">Remove</button></div>` : '');
  };
  document.head.append(Object.assign(document.createElement('style'), { textContent: `.meshrow{justify-content:flex-start;gap:10px;align-items:center}.meshrow .note{margin:0}#meshover{position:absolute;pointer-events:none;z-index:5}#meshover[hidden]{display:none}` }));
  const props = document.getElementById('props');
  props?.addEventListener('click', e => { const L = cur(); if (!L) return;
    if (e.target.closest('[data-meshedit]')) { tool && tool.id === L.id ? end() : enter(L); refresh(true, false); }
    const del = e.target.closest('[data-meshdel]'); if (del) removePoint(L, +del.dataset.meshdel); });
  props?.addEventListener('input', e => { const t = e.target.closest?.('[data-meshcol]'), L = cur(); if (!t || !L) return; const P = own(L); P[+t.dataset.meshcol][2] = t.value; render(); paintOver(); });
  props?.addEventListener('change', e => { if (e.target.closest?.('[data-meshcol]')) { commit(); } });
  const stage = document.getElementById('stage');
  const over = Object.assign(document.createElement('canvas'), { id: 'meshover', hidden: true }); stage?.append(over);
  let tool = null;   // { id, pick, drag }
  const layerOf = () => tool && S.layers.find(l => l.id === tool.id) || null;
  const mat = (L, t = time) => Puppet.mat(L, t);
  const box = L => { const b = bounds(L, kidT(L, time)); return [Math.abs(b.w) || 1, Math.abs(b.h) || 1]; };
  // the layer's own points (made from the defaults the first time they are edited)
  function own(L) { if (!Array.isArray(L.p.meshPts) || !L.p.meshPts.length) L.p.meshPts = defaults(state(L, time)).map(p => [...p]); return L.p.meshPts; }
  const toScreen = (L, u, v) => { const [w, h] = box(L), q = mat(L).transformPoint({ x: (u - .5) * w, y: (v - .5) * h }); return [q.x, q.y]; };
  const toUV = (L, sx, sy) => { const [w, h] = box(L), q = mat(L).inverse().transformPoint({ x: sx, y: sy }); return [q.x / w + .5, q.y / h + .5]; };
  function placeOver() {
    const r = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - sr.left + 'px', top: r.top - sr.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
  }
  function paintOver() {
    const g = over.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.width, over.height);
    const L = layerOf(); if (!L) return; const k = over.width / S.w, d = devicePixelRatio || 1, o = state(L, time);
    pointsAt({ ...o, meshPts: own(L) }, kidT(L, time)).forEach((p, i) => {
      const [x, y] = toScreen(L, p[0], p[1]).map(v => v * k), hot = tool.pick === i;
      g.beginPath(); g.arc(x, y, (hot ? 10 : 8) * d, 0, 2 * Math.PI); g.fillStyle = 'rgba(0,0,0,.55)'; g.fill();
      g.beginPath(); g.arc(x, y, (hot ? 7 : 5.5) * d, 0, 2 * Math.PI); g.fillStyle = resolveColor(p[2]); g.fill(); g.lineWidth = (hot ? 2.5 : 1.5) * d; g.strokeStyle = '#fff'; g.stroke();
    });
  }
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { if (tool && (!layerOf() || sel !== tool.id || layerOf().p.grad !== 'mesh')) end(true); const r = rendered.apply(this, a); if (tool) { placeOver(); paintOver(); } return r; };
  function enter(L) {
    if (!L) return status('Select a shape or text with a mesh gradient first');
    if (L.p.grad !== 'mesh') { L.p.grad = 'mesh'; }
    if (typeof CornerPin !== 'undefined' && CornerPin.end) CornerPin.end(true);
    own(L); tool = { id: L.id, pick: null, drag: null }; over.hidden = false; placeOver(); paintOver();
    status('Mesh points: drag a point to move it, click inside the shape to add one, Delete takes the picked one out. Esc when done');
  }
  function end(quiet) { if (!tool) return; tool = null; over.hidden = true; if (!quiet) { status('Done with the mesh points'); refresh(true, false); } }
  function removePoint(L, i) { const P = own(L); if (P.length <= 1) return status('A mesh keeps at least one point'); P.splice(i, 1); if (tool) tool.pick = null; commit(); refresh(true, false); render(); }
  const near = (L, sx, sy) => { const k = cv.getBoundingClientRect().width / S.w, o = state(L, time); let best = -1, bd = 14 / k;
    pointsAt({ ...o, meshPts: own(L) }, kidT(L, time)).forEach((p, i) => { const [x, y] = toScreen(L, p[0], p[1]), dd = Math.hypot(x - sx, y - sy); if (dd < bd) { bd = dd; best = i; } }); return best; };
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !tool) return; const L = layerOf(); if (!L) return end();
    const [sx, sy] = toCanvas(e), i = near(L, sx, sy), [u, v] = toUV(L, sx, sy);
    if (i < 0 && !(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const P = own(L);
    if (i < 0) {   // a new point, in the colour the mesh already has there
      const f = surface(pointsAt({ ...state(L, time), meshPts: P }, kidT(L, time)), box(L)[0] / box(L)[1]), rgb = fromLab(f(u, v));
      P.push([+u.toFixed(4), +v.toFixed(4), '#' + rgb.map(n => n.toString(16).padStart(2, '0')).join('')]); tool.pick = P.length - 1;
    } else tool.pick = i;
    tool.drag = { i: tool.pick, du: P[tool.pick][0] - u, dv: P[tool.pick][1] - v }; try { cv.setPointerCapture(e.pointerId); } catch {}
    render(); refresh(true, false);
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!tool?.drag) return; const L = layerOf(); if (!L) return; e.stopImmediatePropagation();
    const [sx, sy] = toCanvas(e), [u, v] = toUV(L, sx, sy), d = tool.drag, P = own(L);
    P[d.i][0] = +Math.max(-.25, Math.min(1.25, u + d.du)).toFixed(4); P[d.i][1] = +Math.max(-.25, Math.min(1.25, v + d.dv)).toFixed(4); render();
  }, true);
  cv.addEventListener('pointerup', e => { if (!tool?.drag) return; e.stopImmediatePropagation(); tool.drag = null; commit(); paintOver(); }, true);
  addEventListener('keydown', e => {
    if (!tool || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); end(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && tool.pick != null) { e.preventDefault(); e.stopImmediatePropagation(); removePoint(layerOf(), tool.pick); }
  }, true);
  COMMANDS.push({ group: 'Edit', label: 'Edit mesh points (a mesh gradient\'s colour points, on the canvas)', keys: [], run: () => enter(cur()) });
  Object.assign(LIVE.ops, {
    // a mesh gradient (or angular or diamond) on a layer: POINTS are [x, y, colour], x and y 0 to 1 across its box
    mesh_gradient: a => {
      const L = a.layer != null ? (S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer)) : cur();
      if (!L) throw new Error('pick a layer: a shape, text or sound shape');
      if (!(PROPS[L.type] || []).includes('grad')) throw new Error(`${L.name} has no fill to put a gradient in`);
      const kind = a.kind === 'angular' ? 'conic' : a.kind || 'mesh';
      if (!['mesh', 'conic', 'diamond', 'linear', 'radial', 'none'].includes(kind)) throw new Error('kind is mesh, angular, diamond, linear, radial or none');
      L.p.grad = kind;
      if (a.points != null) {
        if (!Array.isArray(a.points) || !a.points.length || a.points.length > 24 || !a.points.every(p => Array.isArray(p) && p.length === 3 && Number.isFinite(+p[0]) && Number.isFinite(+p[1]) && isColor(resolveColor(p[2]))))
          throw new Error('points is 1 to 24 of [x, y, colour], x and y 0 to 1 across the layer');
        L.p.meshPts = a.points.map(p => [+(+p[0]).toFixed(4), +(+p[1]).toFixed(4), String(p[2])]);
      }
      if (Array.isArray(a.colors) && a.colors.length >= 2) { const cs = a.colors.slice(0, 5); L.p.fill = cs[0]; L.p.fill2 = cs[cs.length - 1]; MIDS.forEach((m, i) => { L.p[m] = cs.length > 2 && i < cs.length - 2 ? cs[i + 1] : ''; }); }
      if (a.angle != null) setProp(L, 'gradAngle', +a.angle);
      if (a.flow != null) setProp(L, 'meshFlow', +a.flow); if (a.speed != null) setProp(L, 'meshSpeed', +a.speed);
      if (kind === 'mesh') own(L);
      commit(); refresh(true); render();
      return { ok: true, layer: L.id, kind: kind === 'conic' ? 'angular' : kind, points: kind === 'mesh' ? L.p.meshPts : undefined };
    },
  });
  return { url, picture, pointsAt, defaults, enter, end, get tool() { return tool; } };
})();
