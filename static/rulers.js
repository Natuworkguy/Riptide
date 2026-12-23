// ---------- rulers and guides ----------
// Rulers along the top and the left of the canvas, in the canvas's own pixels (Alt+Shift+R, or the ruler button over
// the canvas). Drag out of a ruler to lay a guide: a thin line across the canvas that layers snap to while they are
// moved or resized. Drag a guide to move it, drag it off the canvas to take it away, and double-click it to type
// where it goes. Guides are kept with the project, show while the rulers do, and never show in an export. Agents
// use set_guides.
const Rulers = (() => {
  const T = 18;                                           // a ruler's thickness, in screen pixels
  let on = false, drag = null, hover = null;
  const stage = document.getElementById('stage');
  const mk = cls => { const c = document.createElement('canvas'); c.className = 'cvruler ' + cls; c.hidden = true; stage.appendChild(c); return c; };
  const top = mk('rtop'), left = mk('rleft'), corner = document.createElement('div');
  corner.className = 'cvruler rcorner'; corner.hidden = true; corner.title = 'Rulers: drag from one to lay a guide'; stage.appendChild(corner);
  const guides = () => (S.guides ||= { x: [], y: [] });
  const tidy = () => { const g = guides(); for (const a of ['x', 'y']) g[a] = [...new Set(g[a].map(v => Math.round(v * 10) / 10))].sort((p, q) => p - q); };
  // where the canvas is on screen, and how many canvas pixels a screen pixel is
  const geo = () => { const r = cv.getBoundingClientRect(), s = stage.getBoundingClientRect(); return { r, s, k: S.w / (r.width || 1) }; };
  // a step between ticks that leaves room for the numbers
  function step(k) { const want = 70 * k; for (const p of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000]) if (p >= want) return p; return 10000; }
  function drawRuler(c, axis, g) {
    const dpr = devicePixelRatio || 1, horiz = axis === 'x';
    const len = horiz ? g.r.width : g.r.height;
    const W = Math.round((horiz ? len : T) * dpr), H = Math.round((horiz ? T : len) * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    Object.assign(c.style, horiz ? { left: g.r.left - g.s.left + 'px', top: g.r.top - g.s.top - T + 'px', width: len + 'px', height: T + 'px' }
      : { left: g.r.left - g.s.left - T + 'px', top: g.r.top - g.s.top + 'px', width: T + 'px', height: len + 'px' });
    const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    x.fillStyle = '#1d1d1d'; x.fillRect(0, 0, horiz ? len : T, horiz ? T : len);
    const st = step(g.k), small = st / 5, total = horiz ? S.w : S.h;
    x.strokeStyle = '#555'; x.fillStyle = '#8a8a8a'; x.font = '9px ' + getComputedStyle(document.body).getPropertyValue('--mono') || '9px monospace'; x.lineWidth = 1;
    x.beginPath();
    for (let v = 0; v <= total + 1e-6; v += small) {
      const p = Math.round(v / g.k) + .5, big = Math.abs(v / st - Math.round(v / st)) < 1e-6, h = big ? T * .6 : T * .25;
      if (horiz) { x.moveTo(p, T); x.lineTo(p, T - h); } else { x.moveTo(T, p); x.lineTo(T - h, p); }
    }
    x.stroke();
    x.textBaseline = 'top';
    for (let v = 0; v <= total + 1e-6; v += st) {
      const p = v / g.k;
      if (horiz) x.fillText(String(Math.round(v)), p + 3, 2);
      else { x.save(); x.translate(2, p + 3); x.rotate(Math.PI / 2); x.textBaseline = 'bottom'; x.fillText(String(Math.round(v)), 0, 0); x.restore(); }
    }
    // the guides on the ruler, and the one being dragged
    x.fillStyle = '#00c2e0';
    for (const v of guides()[axis]) { const p = v / g.k; if (horiz) x.fillRect(p - 1, 0, 2, T); else x.fillRect(0, p - 1, T, 2); }
    x.strokeStyle = '#2a2a2a'; x.beginPath(); if (horiz) { x.moveTo(0, T - .5); x.lineTo(len, T - .5); } else { x.moveTo(T - .5, 0); x.lineTo(T - .5, len); } x.stroke();
  }
  let last = '';
  function place(force) {
    for (const el of [top, left, corner]) el.hidden = !on;
    if (!on) return;
    const g = geo(), key = [g.r.left, g.r.top, g.r.width, g.r.height, S.w, S.h, JSON.stringify(S.guides || {}), drag?.v].join();
    if (!force && key === last) return; last = key;
    drawRuler(top, 'x', g); drawRuler(left, 'y', g);
    Object.assign(corner.style, { left: g.r.left - g.s.left - T + 'px', top: g.r.top - g.s.top - T + 'px', width: T + 'px', height: T + 'px' });
  }
  (function loop() { try { place(); } catch (e) { console.warn(e); } requestAnimationFrame(loop); })();

  // ----- the guides on the canvas (drawn over everything, never exported) -----
  // eslint-disable-next-line no-global-assign
  const render0 = render; render = function (showUI = true, ...a) {
    const r = render0.call(this, showUI, ...a);
    const gs = S.guides; if (!showUI || !on || !(gs?.x?.length || gs?.y?.length || drag)) return r;
    const k = S.w / (cv.getBoundingClientRect().width || 1), c = cv.getContext('2d');
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.lineWidth = k;
    const line = (axis, v, col) => { c.strokeStyle = col; c.beginPath(); if (axis === 'x') { c.moveTo(v, 0); c.lineTo(v, S.h); } else { c.moveTo(0, v); c.lineTo(S.w, v); } c.stroke(); };
    for (const a of ['x', 'y']) for (const v of gs?.[a] || []) if (!(drag && drag.axis === a && drag.from === v)) line(a, v, hover && hover.axis === a && hover.v === v ? '#7be6f5' : '#00c2e0');
    if (drag && drag.v != null && drag.inside) {
      line(drag.axis, drag.v, '#7be6f5');
      const label = `${drag.axis === 'x' ? 'x' : 'y'} ${Math.round(drag.v)}`;
      c.font = `${11 * k}px ${getComputedStyle(document.body).getPropertyValue('--mono') || 'monospace'}`;
      const tw = c.measureText(label).width + 8 * k, lx = drag.axis === 'x' ? drag.v + 6 * k : 6 * k, ly = drag.axis === 'x' ? 6 * k : drag.v + 6 * k;
      c.fillStyle = '#00c2e0'; c.fillRect(lx, ly, tw, 16 * k); c.fillStyle = '#0b1a1d'; c.textBaseline = 'middle'; c.fillText(label, lx + 4 * k, ly + 8 * k);
    }
    c.restore();
    return r;
  };
  // the guide under a point on the canvas (within 4 screen pixels)
  function guideAt(px, py) {
    const k = S.w / (cv.getBoundingClientRect().width || 1), tol = 4 * k, gs = S.guides; if (!gs) return null;
    let best = null;
    for (const v of gs.x || []) { const d = Math.abs(px - v); if (d <= tol && (!best || d < best.d)) best = { axis: 'x', v, d }; }
    for (const v of gs.y || []) { const d = Math.abs(py - v); if (d <= tol && (!best || d < best.d)) best = { axis: 'y', v, d }; }
    return best;
  }
  const toCanvas = e => { const g = geo(); return [(e.clientX - g.r.left) * g.k, (e.clientY - g.r.top) * g.k, e.clientX >= g.r.left && e.clientX <= g.r.right && e.clientY >= g.r.top && e.clientY <= g.r.bottom]; };
  function move(e) {
    if (!drag) return;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 2) drag.moved = true;
    const [x, y, inside] = toCanvas(e); drag.inside = inside;
    let v = drag.axis === 'x' ? x : y;
    if (!e.shiftKey) v = Math.round(v);                    // whole pixels, unless Shift
    // a guide snaps to the canvas's edges and middle and to the selected layer's edges and middle
    const tol = 6 * geo().k, lim = drag.axis === 'x' ? S.w : S.h, targets = [0, lim / 2, lim];
    for (const L of selLayers()) { if (!visibleAt(L, time)) continue; const b = box(L, time); if (drag.axis === 'x') targets.push(b.x - b.ex, b.x, b.x + b.ex); else targets.push(b.y - b.ey, b.y, b.y + b.ey); }
    if (!(e.metaKey || e.ctrlKey)) for (const t of targets) if (Math.abs(t - v) <= tol) { v = t; break; }
    drag.v = v; render();
  }
  function up(e) {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true);
    const d = drag; drag = null; if (!d) return;
    const g = guides(), list = g[d.axis];
    if (d.moved || d.from == null) {
      commit();
      if (d.from != null) list.splice(list.indexOf(d.from), 1);
      if (d.inside && d.v != null) { list.push(d.v); tidy(); status(`Guide at ${d.axis} ${Math.round(d.v)}`); }
      else if (d.from != null) status('Guide taken away');
      refresh();
    } else render();
    e.stopPropagation();
  }
  function start(e, axis, from = null) {
    e.preventDefault(); e.stopImmediatePropagation();
    drag = { axis, from, v: from, inside: from != null, moved: false, x0: e.clientX, y0: e.clientY };
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
  }
  top.addEventListener('pointerdown', e => { if (e.button === 0) start(e, 'y'); });
  left.addEventListener('pointerdown', e => { if (e.button === 0) start(e, 'x'); });
  // on the canvas: a guide is picked up before any layer under it
  cv.addEventListener('pointerdown', e => {
    if (!on || e.button !== 0) return;
    const [x, y] = toCanvas(e), g = guideAt(x, y); if (!g) return;
    start(e, g.axis, g.v);
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!on || drag) return; const [x, y] = toCanvas(e), g = guideAt(x, y);
    const was = hover; hover = g ? { axis: g.axis, v: g.v } : null;
    if (g) cv.style.cursor = g.axis === 'x' ? 'col-resize' : 'row-resize'; else if (was) cv.style.cursor = '';
    if (!!was !== !!hover || (was && hover && (was.v !== hover.v || was.axis !== hover.axis))) render();
  });
  cv.addEventListener('dblclick', async e => {
    if (!on) return; const [x, y] = toCanvas(e), g = guideAt(x, y); if (!g) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const v = await UI.prompt(`Where the guide goes (${g.axis === 'x' ? 'pixels from the left' : 'pixels from the top'})`, String(g.v), 'Move guide');
    if (v == null || !Number.isFinite(+v)) return;
    commit(); const list = guides()[g.axis]; list.splice(list.indexOf(g.v), 1, +v); tidy(); refresh(); status(`Guide at ${g.axis} ${+v}`);
  }, true);

  function show(v = !on) {
    on = !!v; stage.classList.toggle('rulers', on); last = ''; place(true); render();
    document.getElementById('rulersBtn')?.classList.toggle('on', on);
    status(on ? 'Rulers on: drag from one to lay a guide' : 'Rulers off');
  }
  // the button over the canvas, beside the safe areas
  ICON.ruler ||= ic('<path d="M2 11.5 11.5 2 14 4.5 4.5 14Z M5 9.5l1.2 1.2 M7 7.5l1.6 1.6 M9 5.5l1.2 1.2"/>');
  const btn = document.createElement('button'); btn.className = 'ib'; btn.id = 'rulersBtn'; btn.dataset.tip = 'Rulers and guides  ⌥⇧R'; btn.innerHTML = ICON.ruler;
  document.getElementById('guides')?.after(btn); btn.onclick = () => show();
  const cmd = (label, keys, run) => { const c = { group: 'View', label, keys: keys ? [keys] : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  cmd('Rulers and guides', 'alt+shift+r', () => show());
  cmd('Clear guides', '', () => { const g = S.guides; if (!g || !(g.x.length + g.y.length)) return status('There are no guides'); commit(); S.guides = { x: [], y: [] }; refresh(); status('Guides cleared'); });

  LIVE.ops.set_guides = a => {
    const pick = v => (Array.isArray(v) ? v : v == null ? null : [v]);
    const xs = pick(a?.x), ys = pick(a?.y);
    for (const v of [...(xs || []), ...(ys || [])]) if (!Number.isFinite(+v)) throw new Error('Guides are numbers: pixels from the left (x) or from the top (y)');
    commit(); const g = guides();
    if (xs) g.x = a.add ? [...g.x, ...xs.map(Number)] : xs.map(Number);
    if (ys) g.y = a.add ? [...g.y, ...ys.map(Number)] : ys.map(Number);
    tidy(); if (a?.show != null) on = !!a.show; else if (xs || ys) on = true; stage.classList.toggle('rulers', on);
    last = ''; place(true); refresh();
    return { ok: true, message: `${g.x.length} up-and-down and ${g.y.length} across guide${g.x.length + g.y.length === 1 ? '' : 's'}`, guides: { x: g.x, y: g.y }, showing: on };
  };
  return { show, guideAt, get on() { return on; } };
})();
