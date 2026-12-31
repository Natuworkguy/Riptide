// Photo tools on the canvas and in the inspector: the crop tool (aspect ratios, straightening, a quarter turn, the
// canvas cropped with the picture in image mode), the healing brush, and painting or laying out local adjustments.
// Each works on an overlay over the canvas, as the pen does, and keeps what it makes in the layer, where photo.js
// draws and finishes it. Agents get the same as tools: develop, crop_image, heal_spots and local_adjust.
const PhotoTools = (() => {
  const ACC = '#4c8dff', RAD = Math.PI / 180, r5 = v => Math.round(v * 1e5) / 1e5;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, num = v => +v || 0;
  const escA = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const cap = s => s[0].toUpperCase() + s.slice(1);

  document.head.append(Object.assign(document.createElement('style'), { textContent: `
#photoover{position:absolute;pointer-events:none;z-index:5}
#photoover[hidden],#photobar[hidden]{display:none}
#photobar{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);z-index:6;display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:12px;
  max-width:calc(100% - 32px);padding:10px 14px;background:var(--panel);border:1px solid var(--line-2);border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
#photobar .grp{display:flex;align-items:center;gap:8px}
#photobar .lab{color:var(--dim);font-size:11px;white-space:nowrap}
#photobar input[type=range]{width:120px;accent-color:var(--accent)}
#photobar .val{min-width:40px;font:11px var(--mono);color:var(--text);text-align:right}
#photobar .seg button{flex:none;padding:0 8px}
#photobar .tb.small.on,#props .tb.small.on{background:var(--accent);color:#fff}
#props .phseg{grid-column:1/-1;margin-bottom:4px}
${[...Photo.DEV.map(k => `#props .row:has(> input[data-p="${k}"])`), '#props .row:has(> input[data-ph^="local."])', '#props .row.phsl'].join(',')}{min-width:0}
${[...Photo.DEV.map(k => `#props .row:has(> input[data-p="${k}"]) label`), '#props .row:has(> input[data-ph^="local."]) label', '#props .row.phsl label'].join(',')}{width:auto;max-width:none;flex:1 1 auto;min-width:0;padding-right:4px}
${[...Photo.DEV.map(k => `#props .row:has(> input[data-p="${k}"]) input`), '#props .row:has(> input[data-ph^="local."]) input', '#props .row.phsl input'].join(',')}{flex:0 0 35px;width:35px;padding-right:5px}
#props .pnote{grid-column:1/-1;color:var(--dim);font-size:11px;margin:2px 0 6px;line-height:1.45}
#props .phsl label i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px;vertical-align:0}
#props .plocal{grid-column:1/-1;display:flex;flex-direction:column;gap:4px;margin-bottom:6px}
#props .padj{display:flex;align-items:center;gap:8px;height:26px;padding:0 10px;border-radius:var(--r);background:var(--field);color:var(--dim);font-size:11.5px;text-align:left}
#props .padj span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#props .padj em{font-style:normal;color:var(--faint);font-size:10.5px;white-space:nowrap}
#props .padj:hover{color:var(--text)}
#props .padj.on{color:var(--text);box-shadow:inset 0 0 0 1px var(--accent)}
` }));

  // ---------- the overlay and the bar ----------
  const stage = document.getElementById('stage');
  const over = document.createElement('canvas'); over.id = 'photoover'; over.hidden = true; stage.append(over);
  const bar = document.createElement('div'); bar.id = 'photobar'; bar.hidden = true; stage.append(bar);
  function place() {
    const r = cv.getBoundingClientRect(), s = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - s.left + 'px', top: r.top - s.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
  }
  const tol = px => px * S.w / (cv.getBoundingClientRect().width || S.w);
  let tool = null;                        // { kind: 'crop' | 'heal' | 'local', id, ... }
  const layerOf = () => tool && S.layers.find(l => l.id === tool.id) || null;
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) {
    if (tool && !layerOf()) end(true);
    // the canvas on screen finishes photos at the size it shows them; exports and agents' frames get every pixel
    Photo.preview = true; let r; try { r = rendered.apply(this, a); } finally { Photo.preview = false; }
    if (tool) { place(); paint(); } return r;
  };
  new ResizeObserver(() => { if (tool) { place(); paint(); } }).observe(cv);
  addEventListener('resize', () => { if (tool) { place(); paint(); } });

  // ---------- where the picture is ----------
  // a layer's own frame (its box centred on 0) to the canvas, through its group if it is in one
  function matOf(L, t = time) {
    const o = state(L, t); let m = new DOMMatrix(); const G = groupOf(L);
    if (G) { const g = groupScale(G, t); m = m.translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax, -G.p.ay); }
    return m.translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6);
  }
  const tp = (M, x, y) => { const q = M.transformPoint({ x, y }); return [q.x, q.y]; };
  const imgOf = L => L.type === 'image' ? imageFor(L.p.asset) : L.type === 'video' ? videoFrame(L, time) : null;
  const frame = L => Photo.frameOf(L, state(L, time), imgOf(L));
  const srcToCanvas = (L, F, px, py, M = matOf(L)) => tp(M, ...Photo.fromSrc(F, px, py));
  const canvasToSrc = (L, F, x, y, M = matOf(L)) => Photo.toSrc(F, ...tp(M.inverse(), x, y));
  // canvas pixels for one of the picture's own
  const scaleOf = (L, F, M = matOf(L)) => Math.hypot(M.a, M.b) * F.ux;
  // the layer's box moves by (lx, ly) of its own units
  function moveBox(L, lx, ly) {
    const o = state(L, time), a = o.rotation * RAD, kx = o.scale * o.sx, ky = o.scale * o.sy;
    L.p.x += lx * kx * Math.cos(a) - ly * ky * Math.sin(a); L.p.y += lx * kx * Math.sin(a) + ly * ky * Math.cos(a);
  }
  // every layer not in a group but this one moves by (dx, dy): the canvas changed round the picture
  function shiftOthers(L, dx, dy) {
    for (const M of S.layers) { if (M === L || groupOf(M)) continue;
      M.p.x = num(M.p.x) + dx; M.p.y = num(M.p.y) + dy; (M.keys.x || []).forEach(k => k.v += dx); (M.keys.y || []).forEach(k => k.v += dy); }
  }
  const MOVING = ['x', 'y', 'w', 'h', 'rotation', 'scale', 'sx', 'sy'];
  function usable(L, what) {
    if (!L) { status(`Select a picture to ${what}`); return false; }
    if (L.locked) { status(`${L.name} is locked`); return false; }
    if (!frame(L)) { status(`${L.name}'s picture is still loading: try again in a moment`); return false; }
    return true;
  }
  function others() { if (typeof Design !== 'undefined') { if (Design.pen) Design.togglePen(false); if (Design.editing != null) Design.leaveEdit(); }
    if (typeof Draw !== 'undefined' && Draw.on) Draw.toggle(false); }

  // ---------- painting the overlay ----------
  function paint() {
    const g = over.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.width, over.height);
    const L = layerOf(); if (!tool || !L) return; const F = frame(L); if (!F) return;
    const k = over.width / S.w, d = devicePixelRatio || 1;
    g.save(); g.lineCap = g.lineJoin = 'round';
    if (tool.kind === 'crop') paintCrop(g, L, F, k, d);
    else if (tool.kind === 'heal') paintHeal(g, L, F, k, d);
    else paintLocal(g, L, F, k, d);
    g.restore();
  }
  const ring = (g, x, y, r, k, d, color = '#fff', dash) => {
    g.save(); g.setLineDash(dash ? [4 * d, 4 * d] : []); g.beginPath(); g.arc(x * k, y * k, Math.max(1, r * k), 0, Math.PI * 2);
    g.lineWidth = 3 * d; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke(); g.lineWidth = 1.5 * d; g.strokeStyle = color; g.stroke(); g.restore();
  };
  const knob = (g, x, y, k, d, on) => { g.beginPath(); g.arc(x * k, y * k, 5 * d, 0, Math.PI * 2); g.fillStyle = on ? ACC : '#fff'; g.fill(); g.lineWidth = 1.5 * d; g.strokeStyle = on ? '#fff' : 'rgba(0,0,0,.6)'; g.stroke(); };

  // ---------- the crop tool ----------
  // While cropping, the layer shows its whole picture (straightened) and the crop is a box over it, in the layer's
  // own units; Done turns that box into the crop, Esc puts everything back as it was.
  function aspectNow(L, F) { const r = tool.rect; return r.w / F.ux / (r.h / F.uy); }
  function origAspect(F) { const q = Math.round(num(L0().p.straighten) / 90); return Math.abs(q % 2) === 1 ? F.ih / F.iw : F.iw / F.ih; }
  const L0 = () => layerOf();
  function cornersSrc(F, r) { return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => Photo.toSrc(F, r.cx + sx * r.w / 2, r.cy + sy * r.h / 2)); }
  function fits(L, r) {
    const F = frame(L); if (!F || r.w < 1 || r.h < 1) return false;
    return cornersSrc(F, r).every(([x, y]) => x > -.75 && y > -.75 && x < F.iw + .75 && y < F.ih + .75);
  }
  // as much of a move or a resize as keeps the crop on the picture
  function setRect(L, cand, from, moving) {
    if (fits(L, cand)) { tool.rect = cand; return; }
    if (moving) { for (const c of [{ ...cand, cy: from.cy }, { ...cand, cx: from.cx }]) if (fits(L, c)) { tool.rect = c; return; } }
    let lo = 0, hi = 1; const mix = t => ({ cx: from.cx + (cand.cx - from.cx) * t, cy: from.cy + (cand.cy - from.cy) * t, w: from.w + (cand.w - from.w) * t, h: from.h + (cand.h - from.h) * t });
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (fits(L, mix(m))) lo = m; else hi = m; }
    tool.rect = mix(lo);
  }
  // the biggest box of an aspect that the straightened picture fills
  function maxRect(L, aspect) {
    const F = frame(L), [x, y, cw, ch] = Photo.maxCrop(F.iw, F.ih, aspect, L.p.straighten);
    const [cx, cy] = Photo.fromSrc(F, (x + cw / 2) * F.iw, (y + ch / 2) * F.ih);
    return { cx, cy, w: cw * F.iw * F.ux * .9999, h: ch * F.ih * F.uy * .9999 };
  }
  // in image mode, while cropping, the canvas is the whole straightened picture
  function layoutEdit(L) {
    if (!tool.canvasMode) return;
    const F = frame(L), pts = [[0, 0], [F.iw, 0], [F.iw, F.ih], [0, F.ih]].map(([x, y]) => Photo.fromSrc(F, x, y));
    const x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
    const W = Math.max(1, Math.ceil(x1 - x0)), H = Math.max(1, Math.ceil(y1 - y0)), nx = -x0 + (W - (x1 - x0)) / 2, ny = -y0 + (H - (y1 - y0)) / 2;
    shiftOthers(L, nx - L.p.x, ny - L.p.y); L.p.x = nx; L.p.y = ny; S.w = W; S.h = H;
  }
  function enterCrop(L) {
    if (!L || !Photo.CROPPABLE.has(L.type)) return status('Select a picture or a video to crop it');
    if (!usable(L, 'crop it')) return;
    if (MOVING.some(k => L.keys[k]?.length)) return status(`${L.name} moves or changes size over time: crop it before animating it, or take those keyframes off`);
    end(); others();
    const o = state(L, time), F0 = frame(L);
    const canvasMode = S.mode === 'image' && !groupOf(L) && Math.abs(o.rotation) < .01 && Math.abs(o.scale * o.sx - 1) < .02 && Math.abs(o.scale * o.sy - 1) < .02
      && Math.abs(o.w - S.w) < 2 && Math.abs(o.h - S.h) < 2 && Math.abs(o.x - S.w / 2) < 2 && Math.abs(o.y - S.h / 2) < 2;
    const snap = { crop: L.p.crop, straighten: L.p.straighten, Sw: S.w, Sh: S.h,
      pos: S.layers.map(M => [M.id, M.p.x, M.p.y, M.p.w, M.p.h, JSON.stringify(M.keys.x || null), JSON.stringify(M.keys.y || null)]) };
    const had = Array.isArray(L.p.crop), was = { w: o.w, h: o.h }, cs = [F0.cx, F0.cy];
    // the box becomes the whole picture, its middle where the picture's middle was
    const [mx, my] = Photo.fromSrc(F0, F0.iw / 2, F0.ih / 2);
    moveBox(L, mx, my); delete L.p.crop; L.p.w = F0.iw * F0.ux; L.p.h = F0.ih * F0.uy;
    tool = { kind: 'crop', id: L.id, snap, canvasMode, aspect: null, max: false, drag: null };
    const F = frame(L), [cx, cy] = Photo.fromSrc(F, ...cs);
    tool.rect = had ? { cx, cy, w: was.w, h: was.h } : maxRect(L, F.iw / F.ih);
    if (!had) tool.max = true;
    if (!fits(L, tool.rect)) { tool.rect = maxRect(L, aspectNow(L, F)); tool.max = true; }
    layoutEdit(L); Photo.wide = L.id; over.hidden = false; cropBar(); place();
    refresh(true, false); paint();
    status('Crop: drag the corners or the edges, drag inside to move it, drag outside it to straighten. Enter when done, Esc to cancel');
  }
  function setStraighten(L, deg) {
    deg = Math.round(num(deg) * 100) / 100; while (deg > 180) deg -= 360; while (deg <= -180) deg += 360;
    const F0 = frame(L), [sx, sy] = Photo.toSrc(F0, tool.rect.cx, tool.rect.cy), a = aspectNow(L, F0);
    L.p.straighten = deg; layoutEdit(L);
    const F = frame(L);
    if (tool.max) tool.rect = maxRect(L, tool.aspect || a);
    else {
      const [cx, cy] = Photo.fromSrc(F, sx, sy), hw = tool.rect.w / 2 / F.ux, hh = tool.rect.h / 2 / F.uy;
      const inside = sx > 0 && sy > 0 && sx < F.iw && sy < F.ih, s = inside ? Photo.fitScale(F.iw, F.ih, sx, sy, hw, hh, F.th) : 0;
      if (s > .05) { const k = Math.min(1, s) * .9999; tool.rect = { cx, cy, w: tool.rect.w * k, h: tool.rect.h * k }; }
      else { tool.rect = maxRect(L, a); tool.max = true; }
    }
    const fld = Pn.querySelector('input[data-p="straighten"]'); if (fld && document.activeElement !== fld) fld.value = deg;
    render(); syncBar();
  }
  function setAspect(L, a) {
    const F = frame(L); tool.aspect = a === 'free' ? null : a === 'orig' ? origAspect(F) : +a;
    // a crop you have shaped keeps its middle and shrinks to the new shape; an untouched one fills the picture
    if (tool.aspect && tool.max) tool.rect = maxRect(L, tool.aspect);
    else if (tool.aspect) { const r = tool.rect, k = tool.aspect * F.ux / F.uy, w = Math.min(r.w, r.h * k); tool.rect = { ...r, w, h: w / k }; }
    paint(); syncBar();
  }
  function commitCrop() {
    const L = layerOf(); if (!L || tool?.kind !== 'crop') return end();
    const F = frame(L), r = tool.rect;
    const [sx, sy] = Photo.toSrc(F, r.cx, r.cy), cw = r.w / F.ux / F.iw, ch = r.h / F.uy / F.ih;
    const crop = [sx / F.iw - cw / 2, sy / F.ih - ch / 2, cw, ch].map(r5);
    const whole = !num(L.p.straighten) && Math.abs(crop[0]) < 2e-4 && Math.abs(crop[1]) < 2e-4 && Math.abs(crop[2] - 1) < 4e-4 && Math.abs(crop[3] - 1) < 4e-4;
    moveBox(L, r.cx, r.cy); L.p.w = r.w; L.p.h = r.h;
    if (whole) delete L.p.crop; else L.p.crop = crop;
    if (!num(L.p.straighten)) L.p.straighten = 0;
    let msg = whole ? 'The whole picture' : `Cropped to ${Math.round(cw * F.iw)}×${Math.round(ch * F.ih)} of the picture's pixels`;
    if (tool.canvasMode) {
      const W = Math.max(1, Math.round(r.w)), H = Math.max(1, Math.round(r.h));
      shiftOthers(L, W / 2 - L.p.x, H / 2 - L.p.y); L.p.x = W / 2; L.p.y = H / 2; L.p.w = W; L.p.h = H; S.w = W; S.h = H; msg += `; the canvas is ${W}×${H}`;
    }
    Photo.wide = null; tool = null; over.hidden = true; bar.hidden = true; paint();
    refresh(); status(msg);
  }
  function cancelCrop() {
    const L = layerOf(), sn = tool?.snap; Photo.wide = null; tool = null; over.hidden = true; bar.hidden = true;
    if (sn) {
      S.w = sn.Sw; S.h = sn.Sh;
      for (const [id, x, y, w, h, kx, ky] of sn.pos) { const M = S.layers.find(l => l.id === id); if (!M) continue;
        M.p.x = x; M.p.y = y; M.p.w = w; M.p.h = h; const KX = JSON.parse(kx), KY = JSON.parse(ky); if (KX) M.keys.x = KX; else delete M.keys.x; if (KY) M.keys.y = KY; else delete M.keys.y; }
      if (L) { if (sn.crop) L.p.crop = sn.crop; else delete L.p.crop; L.p.straighten = sn.straighten ?? 0; }
    }
    paint(); refresh(true, false); status('Crop cancelled');
  }
  function cropHandles(L) {
    const r = tool.rect, M = matOf(L), out = [];
    for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) if (sx || sy) out.push({ sx, sy, p: tp(M, r.cx + sx * r.w / 2, r.cy + sy * r.h / 2) });
    return out;
  }
  function cropDown(e) {
    const L = layerOf(), [x, y] = toCanvas(e), M = matOf(L), [lx, ly] = tp(M.inverse(), x, y), r = tool.rect;
    const h = cropHandles(L).find(h => Math.hypot(h.p[0] - x, h.p[1] - y) < tol(11));
    if (h) tool.drag = { kind: 'size', sx: h.sx, sy: h.sy, start: { ...r } };
    else if (Math.abs(lx - r.cx) <= r.w / 2 && Math.abs(ly - r.cy) <= r.h / 2) tool.drag = { kind: 'move', from: [lx, ly], start: { ...r } };
    else { const [cx, cy] = onScreen(L); tool.drag = { kind: 'turn', a0: Math.atan2(e.clientY - cy, e.clientX - cx), th0: num(L.p.straighten) }; }
  }
  // the crop's middle on the screen: turning is measured there, as the canvas grows and the view refits while it turns
  function onScreen(L) {
    const r = tool.rect, [x, y] = tp(matOf(L), r.cx, r.cy), b = cv.getBoundingClientRect();
    return [b.left + x * b.width / S.w, b.top + y * b.height / S.h];
  }
  function cropMove(e) {
    const L = layerOf(), g = tool.drag; if (!g) return;
    const [x, y] = toCanvas(e), M = matOf(L), [lx, ly] = tp(M.inverse(), x, y), s = g.start, F = frame(L);
    if (g.kind === 'move') setRect(L, { ...s, cx: s.cx + lx - g.from[0], cy: s.cy + ly - g.from[1] }, s, true);
    else if (g.kind === 'size') {
      let x0 = s.cx - s.w / 2, x1 = s.cx + s.w / 2, y0 = s.cy - s.h / 2, y1 = s.cy + s.h / 2; const mn = tol(16);
      if (g.sx < 0) x0 = Math.min(lx, x1 - mn); if (g.sx > 0) x1 = Math.max(lx, x0 + mn);
      if (g.sy < 0) y0 = Math.min(ly, y1 - mn); if (g.sy > 0) y1 = Math.max(ly, y0 + mn);
      let w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const a = tool.aspect && tool.aspect * F.ux / F.uy;
      if (a) {
        if (g.sx && g.sy) { if (w / h > a) w = h * a; else h = w / a; } else if (g.sx) h = w / a; else w = h * a;
        const ax = g.sx < 0 ? s.cx + s.w / 2 : g.sx > 0 ? s.cx - s.w / 2 : s.cx, ay = g.sy < 0 ? s.cy + s.h / 2 : g.sy > 0 ? s.cy - s.h / 2 : s.cy;
        cx = g.sx < 0 ? ax - w / 2 : g.sx > 0 ? ax + w / 2 : ax; cy = g.sy < 0 ? ay - h / 2 : g.sy > 0 ? ay + h / 2 : ay;
      }
      setRect(L, { cx, cy, w, h }, s); tool.max = false;
    } else {
      const [cx, cy] = onScreen(L), a = Math.atan2(e.clientY - cy, e.clientX - cx); let th = g.th0 + (a - g.a0) / RAD; th = e.shiftKey ? Math.round(th) : Math.round(th * 10) / 10;
      setStraighten(L, th); g.turning = true; return;
    }
    paint();
  }
  function cropUp() { const g = tool.drag; tool.drag = null; if (g) paint(); }
  function paintCrop(g, L, F, k, d) {
    const r = tool.rect, M = matOf(L), C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => tp(M, r.cx + sx * r.w / 2, r.cy + sy * r.h / 2));
    // everything but the crop dimmed
    g.beginPath(); g.rect(0, 0, over.width, over.height); C.forEach(([x, y], i) => i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)); g.closePath();
    g.fillStyle = 'rgba(0,0,0,.58)'; g.fill('evenodd');
    // thirds, and a finer grid while straightening
    const lines = tool.drag?.kind === 'turn' ? 8 : 3, P = (u, v) => tp(M, r.cx + (u - .5) * r.w, r.cy + (v - .5) * r.h);
    g.beginPath(); for (let i = 1; i < lines; i++) { const t = i / lines; let [a, b] = [P(t, 0), P(t, 1)]; g.moveTo(a[0] * k, a[1] * k); g.lineTo(b[0] * k, b[1] * k);
      [a, b] = [P(0, t), P(1, t)]; g.moveTo(a[0] * k, a[1] * k); g.lineTo(b[0] * k, b[1] * k); }
    g.lineWidth = d; g.strokeStyle = 'rgba(255,255,255,.42)'; g.stroke();
    g.beginPath(); C.forEach(([x, y], i) => i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)); g.closePath(); g.lineWidth = 1.5 * d; g.strokeStyle = '#fff'; g.stroke();
    for (const h of cropHandles(L)) { const s = (h.sx && h.sy ? 6 : 4.5) * d; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = d;
      g.beginPath(); g.rect(h.p[0] * k - s, h.p[1] * k - s, s * 2, s * 2); g.fill(); g.stroke(); }
    // its size in the picture's pixels, top left
    const px = `${Math.round(r.w / F.ux)} × ${Math.round(r.h / F.uy)}`, [tx, ty] = C[0];
    g.font = `${11 * d}px Inter, sans-serif`; const tw = g.measureText(px).width + 12 * d;
    g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(tx * k, ty * k - 22 * d, tw, 18 * d); g.fillStyle = '#fff'; g.fillText(px, tx * k + 6 * d, ty * k - 9 * d);
  }
  const ASPECTS = [['free', 'Free'], ['orig', 'Original'], [1, '1:1'], [4 / 5, '4:5'], [5 / 4, '5:4'], [3 / 2, '3:2'], [2 / 3, '2:3'], [16 / 9, '16:9'], [9 / 16, '9:16']];
  function cropBar() {
    bar.innerHTML = `<div class="grp"><span class="lab">Aspect</span><div class="seg">${ASPECTS.map(([v, l]) => `<button data-aspect="${v}">${l}</button>`).join('')}</div></div>
      <div class="grp"><span class="lab">Straighten</span><input type="range" min="-45" max="45" step=".1" data-straight><span class="val" data-straightv></span>
      <button class="tb small" data-bar="turn" title="Turn the picture a quarter to the right">Turn 90°</button>${typeof LevelIt !== 'undefined' ? '<button class="tb small" data-bar="level" title="Find the long straight lines and turn the picture so they run level">Auto</button>' : ''}</div>
      <div class="grp"><button class="tb small" data-bar="reset">Reset</button><button class="tb small" data-bar="cancel">Cancel</button><button class="tb small on" data-bar="done">Done</button></div>`;
    bar.hidden = false; syncBar();
  }
  function syncBar() {
    if (!tool) return; const L = layerOf(); if (!L) return;
    if (tool.kind === 'crop') {
      const th = num(L.p.straighten), q = Math.round(th / 90), rest = th - q * 90, sl = bar.querySelector('[data-straight]');
      if (sl && document.activeElement !== sl) sl.value = rest; const v = bar.querySelector('[data-straightv]'); if (v) v.textContent = `${(+rest).toFixed(1)}°`;
      const F = frame(L), cur = tool.aspect;
      bar.querySelectorAll('[data-aspect]').forEach(b => { const a = b.dataset.aspect;
        b.classList.toggle('on', a === 'free' ? !cur : a === 'orig' ? !!cur && Math.abs(cur - origAspect(F)) < 1e-4 && ![1, 4 / 5, 5 / 4, 3 / 2, 2 / 3, 16 / 9, 9 / 16].some(x => Math.abs(x - cur) < 1e-4) : !!cur && Math.abs(+a - cur) < 1e-4); });
    } else if (tool.kind === 'heal') {
      bar.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === tool.mode));
      const sz = bar.querySelector('[data-size]'); if (sz && document.activeElement !== sz) sz.value = (tool.r * 100).toFixed(2);
      const v = bar.querySelector('[data-sizev]'); if (v) v.textContent = `${(tool.r * 100).toFixed(1)}%`;
      const n = bar.querySelector('[data-count]'); if (n) { const c = (L.p.heal || []).length; n.textContent = `${c} spot${c === 1 ? '' : 's'}`; }
    } else {
      const set = (a, v, f) => { const el = bar.querySelector(`[${a}]`); if (el && document.activeElement !== el) el.value = v; const t = bar.querySelector(`[${a}v]`); if (t) t.textContent = f; };
      set('data-bsize', (tool.size * 100).toFixed(2), `${(tool.size * 100).toFixed(1)}%`);
      set('data-bsoft', tool.soft, `${Math.round(tool.soft)}%`); set('data-bflow', tool.flow, `${Math.round(tool.flow)}%`);
      bar.querySelectorAll('[data-erase]').forEach(b => b.classList.toggle('on', (b.dataset.erase === '1') === !!tool.erase));
      const m = bar.querySelector('[data-bar="mask"]'); if (m) m.classList.toggle('on', !!tool.showMask);
      const A = (L.p.local || [])[tool.i], fe = bar.querySelector('[data-feather]');
      if (fe && A) { if (document.activeElement !== fe) fe.value = num(A.feather ?? 50); const t = bar.querySelector('[data-featherv]'); if (t) t.textContent = `${Math.round(num(A.feather ?? 50))}%`; }
    }
  }
  bar.addEventListener('pointerdown', e => e.stopPropagation());
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !tool) return; const L = layerOf(); if (!L) return;
    if (b.dataset.aspect) return setAspect(L, b.dataset.aspect);
    if (b.dataset.mode) { tool.mode = b.dataset.mode; if (tool.at != null && L.p.heal?.[tool.at]) { L.p.heal[tool.at].mode = tool.mode; refresh(); } return syncBar(); }
    if (b.dataset.erase != null) { tool.erase = b.dataset.erase === '1'; return syncBar(); }
    const act = b.dataset.bar;
    if (act === 'done') return tool.kind === 'crop' ? commitCrop() : end();
    if (act === 'cancel') return cancelCrop();
    if (act === 'reset') { L.p.straighten = 0; layoutEdit(L); tool.aspect = null; tool.rect = maxRect(L, frame(L).iw / frame(L).ih); tool.max = true; render(); return syncBar(); }
    if (act === 'turn') return setStraighten(L, num(L.p.straighten) + 90);
    // Auto: the tilt of the picture's straight lines (levelit.js), taken off whatever turn it has now
    if (act === 'level') { try { const img = imageFor(L.p.asset); const r = img && LevelIt.tilt(img); if (!r) return status('No long straight lines to level it by');
      const q = Math.round(num(L.p.straighten) / 90); setStraighten(L, q * 90 - r.tilt); syncBar(); status(`Straightened by ${Math.abs(r.tilt).toFixed(1)}°: Done keeps it`); } catch (e) { status(e.message); } return; }
    if (act === 'clear') { delete L.p.heal; tool.at = null; refresh(); return syncBar(); }
    if (act === 'mask') { tool.showMask = !tool.showMask; paint(); return syncBar(); }
  });
  bar.addEventListener('input', e => {
    const t = e.target; if (!tool) return; const L = layerOf(); if (!L) return; const v = +t.value;
    if (t.dataset.straight != null) { const q = Math.round(num(L.p.straighten) / 90); setStraighten(L, q * 90 + v); }
    else if (t.dataset.size != null) { tool.r = clamp(v / 100, .001, .3); if (tool.at != null && L.p.heal?.[tool.at]) { L.p.heal[tool.at].r = r5(tool.r); render(); } syncBar(); paint(); }
    else if (t.dataset.bsize != null) { tool.size = clamp(v / 100, .002, .5); syncBar(); paint(); }
    else if (t.dataset.bsoft != null) { tool.soft = clamp(v, 0, 100); syncBar(); }
    else if (t.dataset.bflow != null) { tool.flow = clamp(v, 1, 100); syncBar(); }
    else if (t.dataset.feather != null) { const A = (L.p.local || [])[tool.i]; if (A) { A.feather = clamp(v, 0, 100); render(); syncBar(); } }
  });
  bar.addEventListener('change', e => { if (tool && tool.kind !== 'crop' && e.target.matches('input')) refresh(); });

  // a quarter turn, outside the crop tool: the crop turns with the picture and the box swaps its sides
  function turnQuarter(L, dir = 1) {
    if (!L || !Photo.CROPPABLE.has(L.type) || !usable(L, 'turn it')) return;
    if (MOVING.some(k => L.keys[k]?.length)) return status(`${L.name} moves or changes size over time: turn it before animating it`);
    const F = frame(L), [x, y, cw, ch] = Photo.cropOf(L.p), cx = x + cw / 2, cy = y + ch / 2;
    const ncw = ch * F.ih / F.iw, nch = cw * F.iw / F.ih;
    let th = num(L.p.straighten) + 90 * dir; while (th > 180) th -= 360; while (th <= -180) th += 360;
    L.p.straighten = th; L.p.crop = [cx - ncw / 2, cy - nch / 2, ncw, nch].map(r5);
    const w = L.p.w; L.p.w = L.p.h; L.p.h = w;
    if (S.mode === 'image' && !groupOf(L) && Math.abs(L.p.h - S.w) < 2 && Math.abs(L.p.w - S.h) < 2) { const W = S.w; S.w = S.h; S.h = W; shiftOthers(L, S.w / 2 - L.p.x, S.h / 2 - L.p.y); L.p.x = S.w / 2; L.p.y = S.h / 2; }
    refresh(); status(`Turned ${L.name} a quarter ${dir > 0 ? 'right' : 'left'}`);
  }
  // a picture shown at its own size stays at its own size, whatever rounding the canvas went through
  const snap1 = u => Math.abs(u - 1) < .01 ? 1 : u;
  function uncrop(L) {
    if (!L || !usable(L, 'reset its crop')) return;
    const o = state(L, time), F = frame(L), [mx, my] = Photo.fromSrc(F, F.iw / 2, F.ih / 2);
    if (MOVING.some(k => L.keys[k]?.length)) { delete L.p.crop; L.p.straighten = 0; refresh(); return status(`${L.name} shows its whole picture`); }
    moveBox(L, mx, my); const w = F.iw * snap1(F.ux), h = F.ih * snap1(F.uy); delete L.p.crop; L.p.straighten = 0; L.p.w = w; L.p.h = h;
    if (S.mode === 'image' && !groupOf(L) && Math.abs(o.w - S.w) < 2 && Math.abs(o.h - S.h) < 2) { S.w = Math.round(w); S.h = Math.round(h); shiftOthers(L, S.w / 2 - L.p.x, S.h / 2 - L.p.y); L.p.x = S.w / 2; L.p.y = S.h / 2; L.p.w = S.w; L.p.h = S.h; }
    refresh(); status(`${L.name} shows its whole picture again`);
  }
  // straightening typed in the inspector: the crop shrinks to stay on the picture, as the tool does
  function fitStraight(L) {
    const F = frame(L); if (!F) return;
    const [x, y, cw, ch] = Photo.cropOf(L.p), cx = (x + cw / 2) * F.iw, cy = (y + ch / 2) * F.ih, hw = cw * F.iw / 2, hh = ch * F.ih / 2;
    if (!num(L.p.straighten) && !Array.isArray(L.p.crop)) return;
    const s = Photo.fitScale(F.iw, F.ih, cx, cy, hw, hh, F.th);
    const c = s >= 1 ? [x, y, cw, ch] : s > .05 ? [cx / F.iw - cw * s / 2, cy / F.ih - ch * s / 2, cw * s, ch * s] : Photo.maxCrop(F.iw, F.ih, hw / hh, L.p.straighten);
    L.p.crop = c.map(r5);
  }

  // ---------- healing ----------
  const spotsOf = L => Array.isArray(L.p.heal) ? L.p.heal : [];
  let healR = null;
  function enterHeal(L) {
    if (!L || L.type !== 'image') return status('Select a picture to heal spots on it');
    if (!usable(L, 'heal it')) return;
    end(); others();
    const F = frame(L), k = scaleOf(L, F);
    tool = { kind: 'heal', id: L.id, mode: 'heal', r: healR || clamp(tol(20) / k / F.iw, .002, .2), at: null, drag: null, hover: null };
    bar.innerHTML = `<div class="grp"><div class="seg"><button data-mode="heal" title="Texture from the source, colour and brightness from round the spot">Heal</button><button data-mode="clone" title="An exact copy of the source">Clone</button></div></div>
      <div class="grp"><span class="lab">Size</span><input type="range" min=".2" max="12" step=".05" data-size><span class="val" data-sizev></span></div>
      <div class="grp"><span class="lab" data-count></span><button class="tb small" data-bar="clear">Clear all</button><button class="tb small on" data-bar="done">Done</button></div>`;
    bar.hidden = false; over.hidden = false; place(); syncBar(); renderProps(); paint();
    status('Heal: click a spot to heal it from nearby, drag a circle to move it or its source to pick another, [ and ] resize, ⌫ removes one. Esc when done');
  }
  function spotAt(L, F, M, x, y) {
    const sp = spotsOf(L), k = scaleOf(L, F, M);
    for (let i = sp.length - 1; i >= 0; i--) { const s = sp[i], R = Math.max(s.r * F.iw * k, tol(7));
      const [sx, sy] = srcToCanvas(L, F, s.sx * F.iw, s.sy * F.ih, M), [tx, ty] = srcToCanvas(L, F, s.x * F.iw, s.y * F.ih, M);
      if (i === tool.at && Math.hypot(x - sx, y - sy) < R) return { i, what: 'src' };
      if (Math.hypot(x - tx, y - ty) < R) return { i, what: 'spot' };
      if (Math.hypot(x - sx, y - sy) < R) return { i, what: 'src' }; }
    return null;
  }
  function healDown(e) {
    const L = layerOf(), F = frame(L), M = matOf(L), [x, y] = toCanvas(e), hit = spotAt(L, F, M, x, y);
    if (hit) { tool.at = hit.i; tool.drag = { ...hit, from: canvasToSrc(L, F, x, y, M), s0: { ...spotsOf(L)[hit.i] } }; syncBar(); return paint(); }
    const [px, py] = canvasToSrc(L, F, x, y, M); if (px < 0 || py < 0 || px > F.iw || py > F.ih) return;
    const u = px / F.iw, v = py / F.ih, [su, sv] = Photo.autoSource(L, imageFor(L.p.asset), u, v, tool.r);
    L.p.heal = [...spotsOf(L), { x: r5(u), y: r5(v), r: r5(tool.r), sx: r5(su), sy: r5(sv), mode: tool.mode }];
    tool.at = L.p.heal.length - 1; tool.drag = null; refresh(); syncBar(); paint();
  }
  function healMove(e) {
    const L = layerOf(), F = frame(L), [x, y] = toCanvas(e); tool.hover = [x, y];
    const g = tool.drag; if (!g) return paint();
    const [px, py] = canvasToSrc(L, F, x, y), du = (px - g.from[0]) / F.iw, dv = (py - g.from[1]) / F.ih, s = spotsOf(L)[g.i]; if (!s) return;
    if (g.what === 'src') { s.sx = r5(clamp(g.s0.sx + du, 0, 1)); s.sy = r5(clamp(g.s0.sy + dv, 0, 1)); }
    else { s.x = r5(clamp(g.s0.x + du, 0, 1)); s.y = r5(clamp(g.s0.y + dv, 0, 1)); s.sx = r5(clamp(g.s0.sx + du, 0, 1)); s.sy = r5(clamp(g.s0.sy + dv, 0, 1)); }
    g.moved = true; render();
  }
  function healUp() { const g = tool.drag; tool.drag = null; if (g?.moved) refresh(); else paint(); }
  function healSize(f) {
    const L = layerOf(); tool.r = clamp(tool.r * f, .001, .3); healR = tool.r;
    const s = spotsOf(L)[tool.at]; if (s) { s.r = r5(tool.r); refresh(); } syncBar(); paint();
  }
  function paintHeal(g, L, F, k, d) {
    const M = matOf(L), sc = scaleOf(L, F, M);
    spotsOf(L).forEach((s, i) => {
      const [tx, ty] = srcToCanvas(L, F, s.x * F.iw, s.y * F.ih, M), [sx, sy] = srcToCanvas(L, F, s.sx * F.iw, s.sy * F.ih, M), R = s.r * F.iw * sc, on = i === tool.at;
      if (on) { const dx = sx - tx, dy = sy - ty, l = Math.hypot(dx, dy) || 1;
        if (l > R * 2) { g.beginPath(); g.moveTo((tx + dx / l * R) * k, (ty + dy / l * R) * k); g.lineTo((sx - dx / l * R) * k, (sy - dy / l * R) * k);
          g.lineWidth = 1.5 * d; g.strokeStyle = 'rgba(255,255,255,.8)'; g.stroke(); }
        ring(g, sx, sy, R, k, d, '#fff', true); }
      ring(g, tx, ty, R, k, d, on ? ACC : '#fff');
    });
    if (tool.hover && !tool.drag && !spotAt(L, F, M, ...tool.hover)) ring(g, tool.hover[0], tool.hover[1], tool.r * F.iw * sc, k, d, 'rgba(255,255,255,.7)');
  }

  // ---------- local adjustments ----------
  const localSel = new Map();
  const KIND_NAME = { brush: 'Brush', radial: 'Radial', linear: 'Linear' };
  // a new one starts doing something, so it shows: a brush brightens, an oval lifts its middle, a gradient darkens
  // a sky
  const STARTS = { brush: { expo: .4 }, radial: { expo: .35, feather: 60, cx: .5, cy: .45, rx: .22, ry: .28 }, linear: { expo: -.6, x0: .5, y0: .02, x1: .5, y1: .45 } };
  function addLocal(L, kind = 'brush', set = {}) {
    if (!L || !Photo.LOCALABLE.has(L.type)) { status('Select a picture or a video to add a local adjustment'); return null; }
    const list = Array.isArray(L.p.local) ? L.p.local : (L.p.local = []);
    const n = list.filter(a => a.kind === kind).length + 1;
    const A = { kind, name: `${KIND_NAME[kind] || 'Brush'} ${n}`, amount: 100, ...STARTS[kind], ...(kind === 'brush' ? { strokes: [] } : {}), ...set };
    list.push(A); localSel.set(L.id, list.length - 1); return A;
  }
  function enterLocal(L, i) {
    if (!L || !Photo.LOCALABLE.has(L.type) || !usable(L, 'adjust part of it')) return;
    const A = (L.p.local || [])[i]; if (!A) return status('Add a brush, a radial or a linear adjustment first');
    end(); others(); localSel.set(L.id, i);
    const F = frame(L), k = scaleOf(L, F);
    tool = { kind: 'local', id: L.id, i, erase: false, size: tool?.size || clamp(tol(40) / k / F.iw, .003, .3), soft: 50, flow: 100, showMask: A.kind === 'brush' && !(A.strokes || []).length, drag: null, hover: null };
    const range = (lab, attr, min, max, step) => `<div class="grp"><span class="lab">${lab}</span><input type="range" min="${min}" max="${max}" step="${step}" ${attr}><span class="val" ${attr}v></span></div>`;
    bar.innerHTML = A.kind === 'brush'
      ? `<div class="grp"><div class="seg"><button data-erase="0">Paint</button><button data-erase="1" title="Or hold Alt while painting">Erase</button></div></div>
        ${range('Size', 'data-bsize', .2, 30, .1)}${range('Softness', 'data-bsoft', 0, 100, 1)}${range('Flow', 'data-bflow', 1, 100, 1)}
        <div class="grp"><button class="tb small" data-bar="mask" title="Show where it applies (O)">Show mask</button><button class="tb small on" data-bar="done">Done</button></div>`
      : `${range('Feather', 'data-feather', 0, 100, 1)}<div class="grp"><button class="tb small" data-bar="mask" title="Show where it applies (O)">Show mask</button><button class="tb small on" data-bar="done">Done</button></div>`;
    bar.hidden = false; over.hidden = false; place(); syncBar(); renderProps(); paint();
    status(A.kind === 'brush' ? `${A.name}: paint where it applies, hold Alt to erase, [ and ] resize, O shows the mask. Esc when done`
      : A.kind === 'radial' ? `${A.name}: drag its middle or its edges, or drag anywhere else for a new oval. O shows the mask, Esc when done`
      : `${A.name}: full at the first line, none past the second; drag either, or drag anywhere for a new gradient. Esc when done`);
  }
  const adjOf = L => (L.p.local || [])[tool.i];
  function localDown(e) {
    const L = layerOf(), A = adjOf(L); if (!A) return end();
    const F = frame(L), M = matOf(L), [x, y] = toCanvas(e), [px, py] = canvasToSrc(L, F, x, y, M), u = px / F.iw, v = py / F.ih, t = tol(10);
    const C = (pu, pv) => srcToCanvas(L, F, pu * F.iw, pv * F.ih, M);
    if (A.kind === 'brush') {
      (A.strokes ||= []).push({ pts: [[r5(u), r5(v)]], size: r5(tool.size), soft: tool.soft, flow: tool.flow, ...(tool.erase || e.altKey ? { erase: true } : {}) });
      tool.drag = { kind: 'paint' }; return render();
    }
    if (A.kind === 'radial') {
      const ang = num(A.angle) * RAD, co = Math.cos(ang), si = Math.sin(ang), rx = num(A.rx) * F.iw, ry = num(A.ry) * F.ih, cx = num(A.cx) * F.iw, cy = num(A.cy) * F.ih;
      const H = { c: [cx, cy], r: [cx + rx * co, cy + rx * si], b: [cx - ry * si, cy + ry * co] };
      for (const [h, [hx, hy]] of Object.entries(H)) { const [qx, qy] = C(hx / F.iw, hy / F.ih); if (Math.hypot(qx - x, qy - y) < t) { tool.drag = { kind: h, s0: { ...A }, from: [px, py] }; return paint(); } }
      const lx = (px - cx) * co + (py - cy) * si, ly = -(px - cx) * si + (py - cy) * co;
      if ((lx / rx) ** 2 + (ly / ry) ** 2 <= 1) tool.drag = { kind: 'c', s0: { ...A }, from: [px, py] };
      else { A.cx = r5(u); A.cy = r5(v); A.rx = A.ry = r5(1 / Math.max(F.iw, F.ih)); A.angle = 0; tool.drag = { kind: 'new', from: [px, py] }; }
      return render();
    }
    // linear
    const P0 = C(num(A.x0), num(A.y0)), P1 = C(num(A.x1), num(A.y1)), mid = [(P0[0] + P1[0]) / 2, (P0[1] + P1[1]) / 2];
    if (Math.hypot(P0[0] - x, P0[1] - y) < t) tool.drag = { kind: 'p0' };
    else if (Math.hypot(P1[0] - x, P1[1] - y) < t) tool.drag = { kind: 'p1' };
    else if (Math.hypot(mid[0] - x, mid[1] - y) < t) tool.drag = { kind: 'mid', s0: { ...A }, from: [u, v] };
    else { A.x0 = A.x1 = r5(u); A.y0 = A.y1 = r5(v); tool.drag = { kind: 'p1' }; }
    render();
  }
  function localMove(e) {
    const L = layerOf(), A = adjOf(L); if (!A) return;
    const F = frame(L), [x, y] = toCanvas(e), [px, py] = canvasToSrc(L, F, x, y), u = px / F.iw, v = py / F.ih; tool.hover = [x, y];
    const g = tool.drag; if (!g) return paint();
    g.moved = true;
    if (g.kind === 'paint') {
      const s = A.strokes[A.strokes.length - 1], last = s.pts[s.pts.length - 1];
      if (Math.hypot((u - last[0]) * F.iw, (v - last[1]) * F.ih) > Math.max(1, s.size * F.iw * .12)) s.pts.push([r5(u), r5(v)]);
    } else if (A.kind === 'radial') {
      const ang = num(A.angle) * RAD, co = Math.cos(ang), si = Math.sin(ang);
      if (g.kind === 'c') { A.cx = r5(num(g.s0.cx) + (px - g.from[0]) / F.iw); A.cy = r5(num(g.s0.cy) + (py - g.from[1]) / F.ih); }
      else if (g.kind === 'new') { A.rx = r5(Math.max(4, Math.abs(px - g.from[0])) / F.iw); A.ry = r5(Math.max(4, Math.abs(py - g.from[1])) / F.ih); if (e.shiftKey) A.ry = r5(A.rx * F.iw / F.ih); }
      else { const dx = px - num(A.cx) * F.iw, dy = py - num(A.cy) * F.ih;
        if (g.kind === 'r') { A.rx = r5(Math.max(4, Math.hypot(dx, dy)) / F.iw); if (!e.shiftKey) A.angle = Math.round(Math.atan2(dy, dx) / RAD * 10) / 10; }
        else A.ry = r5(Math.max(4, Math.abs(-dx * si + dy * co)) / F.ih); }
    } else {
      if (g.kind === 'p0') { A.x0 = r5(u); A.y0 = r5(v); } else if (g.kind === 'p1') { A.x1 = r5(u); A.y1 = r5(v); }
      else { const du = u - g.from[0], dv = v - g.from[1]; A.x0 = r5(g.s0.x0 + du); A.y0 = r5(g.s0.y0 + dv); A.x1 = r5(g.s0.x1 + du); A.y1 = r5(g.s0.y1 + dv); }
    }
    render();
  }
  function localUp() { const g = tool.drag; tool.drag = null; if (g?.moved || g?.kind === 'paint') refresh(); else paint(); }
  // where the adjustment is, in red over the picture
  const maskView = document.createElement('canvas');
  function paintMask(g, L, F, A, k) {
    maskView.width = over.width; maskView.height = over.height; const m = maskView.getContext('2d'), M = matOf(L), o = state(L, time);
    m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, maskView.width, maskView.height);
    m.setTransform(M.a * k, M.b * k, M.c * k, M.d * k, M.e * k, M.f * k);
    m.beginPath(); m.rect(-o.w / 2, -o.h / 2, o.w, o.h); m.clip();
    if (A.invert) { m.fillStyle = '#000'; m.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); m.globalCompositeOperation = 'destination-out'; }
    m.scale(F.ux, F.uy); m.rotate(F.th); m.translate(-F.cx, -F.cy);
    Photo.drawMask(m, A, F, scaleOf(L, F, M) * k);
    m.setTransform(1, 0, 0, 1, 0, 0); m.globalCompositeOperation = 'source-in'; m.fillStyle = '#ff3b3b'; m.fillRect(0, 0, maskView.width, maskView.height);
    g.save(); g.globalAlpha = .45; g.drawImage(maskView, 0, 0); g.restore();
  }
  function paintLocal(g, L, F, k, d) {
    const A = adjOf(L); if (!A) return; const M = matOf(L), sc = scaleOf(L, F, M), C = (pu, pv) => srcToCanvas(L, F, pu * F.iw, pv * F.ih, M);
    if (tool.showMask || (A.kind !== 'brush' && tool.drag)) paintMask(g, L, F, A, k);
    if (A.kind === 'brush') {
      if (tool.hover) { const R = tool.size * F.iw * sc / 2; ring(g, ...tool.hover, R, k, d, tool.erase ? '#ff8a8a' : '#fff'); ring(g, ...tool.hover, R * (1 - tool.soft / 100 * .55), k, d, 'rgba(255,255,255,.5)', true); }
    } else if (A.kind === 'radial') {
      const ang = num(A.angle) * RAD, co = Math.cos(ang), si = Math.sin(ang), rx = num(A.rx) * F.iw, ry = num(A.ry) * F.ih, cx = num(A.cx) * F.iw, cy = num(A.cy) * F.ih, fe = clamp(num(A.feather ?? 50) / 100, 0, 1);
      const path = s => { g.beginPath(); for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2, ex = Math.cos(a) * rx * s, ey = Math.sin(a) * ry * s;
        const [qx, qy] = C((cx + ex * co - ey * si) / F.iw, (cy + ex * si + ey * co) / F.ih); i ? g.lineTo(qx * k, qy * k) : g.moveTo(qx * k, qy * k); } };
      path(1); g.lineWidth = 3 * d; g.strokeStyle = 'rgba(0,0,0,.5)'; g.stroke(); g.lineWidth = 1.5 * d; g.strokeStyle = '#fff'; g.stroke();
      if (fe < .98) { path(1 - fe); g.setLineDash([4 * d, 4 * d]); g.lineWidth = d; g.strokeStyle = 'rgba(255,255,255,.75)'; g.stroke(); g.setLineDash([]); }
      knob(g, ...C(cx / F.iw, cy / F.ih), k, d, true); knob(g, ...C((cx + rx * co) / F.iw, (cy + rx * si) / F.ih), k, d); knob(g, ...C((cx - ry * si) / F.iw, (cy + ry * co) / F.ih), k, d);
    } else {
      const P0 = C(num(A.x0), num(A.y0)), P1 = C(num(A.x1), num(A.y1)), dx = P1[0] - P0[0], dy = P1[1] - P0[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, far = S.w + S.h;
      for (const [P, dash] of [[P0, false], [P1, true]]) { g.beginPath(); g.moveTo((P[0] - nx * far) * k, (P[1] - ny * far) * k); g.lineTo((P[0] + nx * far) * k, (P[1] + ny * far) * k);
        g.setLineDash(dash ? [6 * d, 5 * d] : []); g.lineWidth = 3 * d; g.strokeStyle = 'rgba(0,0,0,.45)'; g.stroke(); g.lineWidth = 1.5 * d; g.strokeStyle = '#fff'; g.stroke(); }
      g.setLineDash([]); g.beginPath(); g.moveTo(P0[0] * k, P0[1] * k); g.lineTo(P1[0] * k, P1[1] * k); g.lineWidth = d; g.strokeStyle = 'rgba(255,255,255,.7)'; g.stroke();
      knob(g, ...P0, k, d, true); knob(g, ...P1, k, d); knob(g, (P0[0] + P1[0]) / 2, (P0[1] + P1[1]) / 2, k, d);
    }
  }

  // ---------- leaving a tool ----------
  function end(quiet) {
    if (!tool) return;
    if (tool.kind === 'crop') { if (quiet) { Photo.wide = null; tool = null; over.hidden = true; bar.hidden = true; return; } return commitCrop(); }
    const was = tool.kind; tool = null; over.hidden = true; bar.hidden = true; paint();
    if (!quiet) { renderProps(); status(was === 'heal' ? 'Done healing' : 'Done adjusting'); }
  }

  // ---------- pointer and keys, before the canvas's own handling ----------
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !tool) return;
    e.stopImmediatePropagation(); e.preventDefault(); place();
    if (!layerOf()) return end();
    if (tool.kind === 'crop') cropDown(e); else if (tool.kind === 'heal') healDown(e); else localDown(e);
    try { cv.setPointerCapture(e.pointerId); } catch {}
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!tool || !layerOf()) return; e.stopImmediatePropagation();
    if (tool.kind === 'crop') cropMove(e); else if (tool.kind === 'heal') healMove(e); else localMove(e);
  }, true);
  cv.addEventListener('pointerup', e => {
    if (!tool || !layerOf()) return; e.stopImmediatePropagation();
    if (tool.kind === 'crop') cropUp(); else if (tool.kind === 'heal') healUp(); else localUp();
  }, true);
  cv.addEventListener('pointerleave', () => { if (tool && !tool.drag) { tool.hover = null; paint(); } });
  cv.addEventListener('dblclick', e => { if (tool) { e.stopImmediatePropagation(); if (tool.kind === 'crop') commitCrop(); } }, true);
  addEventListener('keydown', e => {
    if (!tool || document.querySelector('.modal-wrap, .palette') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
    const k = e.key, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); }, L = layerOf();
    if (tool.kind === 'crop') {
      if (k === 'Enter') { stop(); return commitCrop(); }
      if (k === 'Escape' || ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z')) { stop(); return cancelCrop(); }
      if (k === 'x' || k === 'X') { stop(); if (tool.aspect) { tool.aspect = 1 / tool.aspect; tool.rect = maxRect(L, tool.aspect); tool.max = true; paint(); syncBar(); } return; }
      return;
    }
    if (k === 'Escape' || k === 'Enter') { stop(); return end(); }
    if (k === '[' || k === ']') { stop(); const f = k === ']' ? 1.18 : 1 / 1.18;
      if (tool.kind === 'heal') return healSize(f); tool.size = clamp(tool.size * f, .002, .5); syncBar(); return paint(); }
    if (tool.kind === 'heal' && (k === 'Backspace' || k === 'Delete')) { stop(); const sp = spotsOf(L); if (tool.at == null || !sp[tool.at]) return status('Click a spot first');
      sp.splice(tool.at, 1); if (!sp.length) delete L.p.heal; tool.at = null; refresh(); syncBar(); return paint(); }
    if (tool.kind === 'local' && (k === 'o' || k === 'O')) { stop(); tool.showMask = !tool.showMask; syncBar(); return paint(); }
    if (tool.kind === 'local' && (k === 'Backspace' || k === 'Delete')) { stop(); const A = adjOf(L); if (A?.kind === 'brush' && A.strokes?.length) { A.strokes.pop(); refresh(); } return; }
    if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z') { stop(); undoRedo(e.shiftKey ? 1 : -1); paint(); }
  }, true);

  // ---------- the inspector ----------
  let hslTab = 0;
  const fmtN = v => +(+v || 0).toFixed(2);
  function adjSummary(A) {
    const bits = Photo.LOCAL_FIELDS.filter(k => Math.abs(num(A[k])) > .001).map(k => `${Photo.LOCAL_LABELS[k]} ${num(A[k]) > 0 ? '+' : ''}${fmtN(A[k])}`);
    return (A.off ? 'off · ' : '') + (bits.slice(0, 2).join(', ') || 'nothing yet');
  }
  function html(k, L, o) {
    const on = kind => tool?.kind === kind && tool.id === L.id;
    if (k === 'crop') {
      const c = Array.isArray(o.crop) ? o.crop : null, [iw, ih] = Photo.dims(L);
      return `<p class="pnote">${c && iw ? `Cropped to ${Math.round(c[2] * iw)}×${Math.round(c[3] * ih)} of the picture's ${iw}×${ih}` : iw ? `The whole picture, ${iw}×${ih}` : 'The whole picture'}</p>
        <div class="btnrow wide"><button class="tb small${on('crop') ? ' on' : ''}" data-photo="crop" title="Crop to an aspect, straighten, turn (⇧C)">${on('crop') ? 'Done cropping' : 'Crop and straighten'}</button>
        <button class="tb small" data-photo="turn" title="Turn the picture a quarter to the right">Turn 90°</button>${c || num(o.straighten) ? '<button class="tb small" data-photo="uncrop">Reset</button>' : ''}</div>`;
    }
    if (k === 'hsl') {
      const h = o.hsl || {};
      return `<div class="seg phseg">${['Hue', 'Saturation', 'Luminance'].map((n, i) => `<button data-photo="hsltab" data-i="${i}" class="${hslTab === i ? 'on' : ''}">${n}</button>`).join('')}</div>
        ${Photo.BANDS.map(([n, , col]) => `<div class="row phsl"><label data-scrub="1"><i style="background:${col}"></i>${cap(n)}</label><input data-ph="hsl.${n}.${hslTab}" value="${fmtN((h[n] || [])[hslTab])}" inputmode="decimal" spellcheck="false"></div>`).join('')}
        ${Photo.hslOn(h) ? '<div class="btnrow wide"><button class="tb small" data-photo="hslreset">Reset the mixer</button></div>' : ''}`;
    }
    if (k === 'heal') {
      const n = spotsOf(L).length;
      return `<p class="pnote">${n ? `${n} spot${n > 1 ? 's' : ''} healed` : 'Click spots, dust, blemishes or wires on the picture to heal them from nearby'}</p>
        <div class="btnrow wide"><button class="tb small${on('heal') ? ' on' : ''}" data-photo="heal" title="Healing brush (⇧J)">${on('heal') ? 'Done healing' : 'Heal spots'}</button>${n ? '<button class="tb small" data-photo="healclear">Clear all</button>' : ''}${typeof Pixels !== 'undefined' ? '<button class="tb small" data-pixels title="Brush, eraser, bucket and selections on the picture\'s own pixels (⇧I)">Paint and select</button>' : ''}</div>`;
    }
    if (k === 'local') {
      const list = Array.isArray(L.p.local) ? L.p.local : [], si = clamp(localSel.get(L.id) ?? list.length - 1, -1, list.length - 1);
      let s = list.length ? `<div class="plocal">${list.map((A, i) => `<button class="padj${i === si ? ' on' : ''}" data-photo="localpick" data-i="${i}"><span>${escA(A.name || KIND_NAME[A.kind] || 'Brush')}</span><em>${escA(adjSummary(A))}</em></button>`).join('')}</div>`
        : '<p class="pnote">Change one part of the picture: a brush paints where, a radial is an oval fading out, a linear fades across, as over a sky</p>';
      s += `<div class="btnrow wide"><button class="tb small" data-photo="localadd" data-kind="brush" title="Paint an adjustment on (⇧B)">+ Brush</button><button class="tb small" data-photo="localadd" data-kind="radial">+ Radial</button><button class="tb small" data-photo="localadd" data-kind="linear">+ Linear</button></div>`;
      const A = list[si];
      if (A) {
        const fields = ['amount', ...Photo.LOCAL_FIELDS, ...(A.kind === 'brush' ? [] : ['feather'])];
        s += fields.map(f => `<div class="row"><label data-scrub="${f === 'expo' ? .05 : 1}">${Photo.LOCAL_LABELS[f]}</label><input data-ph="local.${si}.${f}" value="${fmtN(A[f] ?? (f === 'amount' ? 100 : f === 'feather' ? 50 : 0))}" inputmode="decimal" spellcheck="false"></div>`).join('');
        s += `<div class="row wide"><label>Invert</label><button class="switch ${A.invert ? 'on' : ''}" data-photo="localinv" data-i="${si}"><span>${A.invert ? 'On' : 'Off'}</span><i></i></button></div>`;
        const ed = on('local') && tool.i === si;
        s += `<div class="btnrow wide"><button class="tb small${ed ? ' on' : ''}" data-photo="localedit" data-i="${si}">${ed ? 'Done' : A.kind === 'brush' ? 'Paint on canvas' : 'Edit on canvas'}</button><button class="tb small" data-photo="localoff" data-i="${si}">${A.off ? 'Turn on' : 'Turn off'}</button><button class="tb small" data-photo="localdel" data-i="${si}">Delete</button></div>`;
      }
      return s;
    }
    return '';
  }
  function groupHTML(g, L, o) {
    if (g !== 'Develop') return '';
    const auto = L.type === 'image' ? '<button class="tb small" data-photo="auto" title="Exposure, highlights, shadows, whites, blacks and vibrance from the picture\'s own histogram">Auto</button>' : '';
    const reset = Photo.developed(o) || Photo.DEV.some(k => L.keys[k]?.length) ? '<button class="tb small" data-photo="devreset">Reset</button>' : '';
    return auto || reset ? `<div class="btnrow wide">${auto}${reset}</div>` : '';
  }
  function autoTone(L) {
    const v = Photo.autoTone(L); if (!v) { status('The picture is still loading, or cannot be read: try again in a moment'); return null; }
    for (const [k, x] of Object.entries(v)) setProp(L, k, x);
    refresh(); status(`Auto: exposure ${v.expo > 0 ? '+' : ''}${v.expo}, highlights ${v.hl}, shadows ${v.sh > 0 ? '+' : ''}${v.sh}, whites ${v.whites}, blacks ${v.blacks}, vibrance +${v.vibrance}`);
    return v;
  }
  Pn.addEventListener('click', e => {
    const b = e.target.closest('[data-photo]'); if (!b) return; const L = cur(); if (!L) return;
    const act = b.dataset.photo, i = +b.dataset.i, A = (L.p.local || [])[i];
    if (act === 'crop') return tool?.kind === 'crop' && tool.id === L.id ? commitCrop() : enterCrop(L);
    if (act === 'turn') { if (tool?.kind === 'crop' && tool.id === L.id) return setStraighten(L, num(L.p.straighten) + 90); return turnQuarter(L, 1); }
    if (act === 'uncrop') { if (tool?.kind === 'crop') end(true); return uncrop(L); }
    if (act === 'hsltab') { hslTab = i; return renderProps(); }
    if (act === 'hslreset') { delete L.p.hsl; return refresh(); }
    if (act === 'heal') return tool?.kind === 'heal' && tool.id === L.id ? end() : enterHeal(L);
    if (act === 'healclear') { delete L.p.heal; if (tool?.kind === 'heal') tool.at = null; refresh(); syncBar(); return paint(); }
    if (act === 'localadd') { if (!addLocal(L, b.dataset.kind)) return; refresh(); return enterLocal(L, L.p.local.length - 1); }
    if (act === 'localpick') { localSel.set(L.id, i); if (tool?.kind === 'local' && tool.id === L.id) return enterLocal(L, i); return renderProps(); }
    if (act === 'localinv' && A) { A.invert = !A.invert; return refresh(); }
    if (act === 'localoff' && A) { A.off = !A.off; if (!A.off) delete A.off; return refresh(); }
    if (act === 'localedit' && A) return tool?.kind === 'local' && tool.id === L.id && tool.i === i ? end() : enterLocal(L, i);
    if (act === 'localdel' && A) { if (tool?.kind === 'local') end(true); L.p.local.splice(i, 1); if (!L.p.local.length) delete L.p.local; localSel.set(L.id, Math.min(i, (L.p.local?.length || 1) - 1)); return refresh(); }
    if (act === 'auto') return autoTone(L);
    if (act === 'devreset') { for (const k of Photo.DEV) { L.p[k] = 0; delete L.keys[k]; } delete L.p.hsl; return refresh(); }
  });
  Pn.addEventListener('input', e => {
    const L = cur(); if (!L) return; const p = e.target.dataset?.ph;
    if (p) {
      const v = parseFloat(e.target.value); if (isNaN(v)) return; const [what, a, b] = p.split('.');
      if (what === 'hsl') { const h = L.p.hsl = { ...(L.p.hsl || {}) }; const band = (Array.isArray(h[a]) ? h[a] : [0, 0, 0]).slice(); band[+b] = clamp(v, -100, 100); h[a] = band; }
      else if (what === 'local') { const A = L.p.local?.[+a]; if (!A) return; A[b] = b === 'expo' ? clamp(v, -5, 5) : b === 'amount' ? clamp(v, 0, 200) : clamp(v, -100, 100); }
      render(); if (tool) paint(); return;
    }
    if (e.target.dataset?.p === 'straighten') { if (tool?.kind === 'crop' && tool.id === L.id) setStraighten(L, +e.target.value || 0); else { fitStraight(L); render(); } }
  });

  // ---------- commands ----------
  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Image', 'Crop and straighten', 'shift+c', withL(L => enterCrop(L)));
  addCmd('Image', 'Turn picture 90° right', '', withL(L => turnQuarter(L, 1)));
  addCmd('Image', 'Turn picture 90° left', '', withL(L => turnQuarter(L, -1)));
  addCmd('Image', 'Heal spots (healing brush)', 'shift+j', withL(L => enterHeal(L)));
  addCmd('Image', 'Brush on an adjustment', 'shift+b', withL(L => { if (addLocal(L, 'brush')) { refresh(); enterLocal(L, L.p.local.length - 1); } }));
  addCmd('Image', 'Radial adjustment', '', withL(L => { if (addLocal(L, 'radial')) { refresh(); enterLocal(L, L.p.local.length - 1); } }));
  addCmd('Image', 'Linear adjustment (a sky)', '', withL(L => { if (addLocal(L, 'linear')) { refresh(); enterLocal(L, L.p.local.length - 1); } }));
  addCmd('Image', 'Auto tone', '', withL(L => autoTone(L)));

  // ---------- for agents ----------
  const said = (msg, extra) => { refresh(); status('Agent: ' + msg); return { ok: true, message: msg, ...extra }; };
  const findPic = (a, types = Photo.CROPPABLE) => {
    const id = a.id ?? a.layer, L = S.layers.find(l => l.id === +id) || S.layers.find(l => l.name === id) || (id == null ? cur() : null);
    if (!L) throw new Error(id == null ? 'Select a layer or give its id' : `No layer ${JSON.stringify(id)}. Call get_project for ids.`);
    if (!types.has(L.type)) throw new Error(`${L.name} is a ${L.type} layer; this works on ${[...types].join(' and ')} layers`);
    if (!frame(L)) throw new Error(`${L.name}'s picture is not loaded yet: try again in a moment`);
    return L;
  };
  const ASPECT = { original: null, square: 1, '1:1': 1, '4:5': .8, '5:4': 1.25, '3:2': 1.5, '2:3': 2 / 3, '16:9': 16 / 9, '9:16': 9 / 16, '4:3': 4 / 3, '3:4': .75, '21:9': 21 / 9 };
  const aspectArg = (v, F) => { if (v == null || v === 'free') return null; if (typeof v === 'number') return v > 0 ? v : null;
    const s = String(v).trim().toLowerCase(); if (s === 'original') return F.iw / F.ih; if (s in ASPECT) return ASPECT[s];
    const m = s.match(/^(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)$/); if (m) return +m[1] / +m[2];
    throw new Error(`aspect is like "16:9", "4:5", "square", "original" or a number (width over height)`); };
  const ptIn = (L, F, p, what) => { const v = Array.isArray(p) ? p : [p?.x, p?.y]; if (v.length < 2 || !v.slice(0, 2).every(n => n != null && isFinite(+n))) throw new Error(`${what} is [x, y] in canvas pixels`);
    const [px, py] = canvasToSrc(L, F, +v[0], +v[1]); return [px / F.iw, py / F.ih]; };
  Object.assign(LIVE.ops, {
    develop: a => {
      const id = a.id ?? a.layer, L = S.layers.find(l => l.id === +id) || S.layers.find(l => l.name === id) || (id == null ? cur() : null);
      if (!L) throw new Error(id == null ? 'Select a layer or give its id' : `No layer ${JSON.stringify(id)}. Call get_project for ids.`);
      if (!PROPS[L.type].includes('hl')) throw new Error(`${L.name} is a ${L.type} layer; develop works on pictures, video, adjustment layers and 3D worlds`);
      if (a.reset) { for (const k of Photo.DEV) { L.p[k] = 0; delete L.keys[k]; } delete L.p.hsl; }
      let auto = null; if (a.auto) { if (L.type !== 'image') throw new Error('auto reads a picture: use it on an image layer'); auto = Photo.autoTone(L); if (!auto) throw new Error('the picture is not loaded yet'); for (const [k, v] of Object.entries(auto)) setProp(L, k, v); }
      const set = {};
      for (const k of [...Photo.DEV, 'expo', 'temp', 'tint']) if (a[k] != null) { const v = +a[k]; if (!isFinite(v)) throw new Error(`${k} is a number`); setProp(L, k, k === 'expo' ? clamp(v, -5, 5) : k === 'denoise' ? clamp(v, 0, 100) : clamp(v, -100, 100)); set[k] = v; }
      if (a.mixer || a.hsl) { const m = a.mixer || a.hsl, h = a.replace_mixer ? {} : { ...(L.p.hsl || {}) };
        for (const [n, v] of Object.entries(m)) { if (!Photo.BANDS.some(b => b[0] === n)) throw new Error(`mixer colours are ${Photo.BANDS.map(b => b[0]).join(', ')}`);
          const cur3 = Array.isArray(h[n]) ? h[n].slice() : [0, 0, 0], val3 = Array.isArray(v) ? v : [v.hue, v.saturation, v.luminance];
          val3.forEach((x, i) => { if (x != null) cur3[i] = clamp(+x || 0, -100, 100); }); h[n] = cur3; }
        L.p.hsl = h; set.mixer = h; }
      return said(`developed ${L.name}`, { id: L.id, ...(auto ? { auto } : {}), set });
    },
    crop_image: a => {
      const L = findPic(a);
      if (MOVING.some(k => L.keys[k]?.length)) throw new Error(`${L.name} has keyframes on its position or size: crop it before animating it`);
      if (tool?.kind === 'crop') end(true);
      if (a.reset) { uncrop(L); return said(`${L.name} shows its whole picture`, { id: L.id }); }
      if (a.turn) { const q = Math.round(+a.turn / 90) || 0; for (let i = 0; i < Math.abs(q); i++) turnQuarter(L, Math.sign(q)); }
      if (a.straighten != null) { L.p.straighten = clamp(+a.straighten || 0, -45, 45) + Math.round(num(L.p.straighten) / 90) * 90; }
      const F = frame(L), [x0, y0, cw0, ch0] = Photo.cropOf(L.p);
      let c;
      if (a.rect) { const r = a.rect; if (!Array.isArray(r) || r.length !== 4 || !r.every(v => isFinite(+v))) throw new Error('rect is [x, y, width, height] as fractions of the picture (0 to 1)');
        c = r.map(Number); if (c[2] <= 0 || c[3] <= 0) throw new Error('rect needs a width and a height'); }
      else { const asp = aspectArg(a.aspect, F) ?? (cw0 * F.iw) / (ch0 * F.ih), at = a.center ? [clamp(+a.center[0], 0, 1) * F.iw, clamp(+a.center[1], 0, 1) * F.ih] : [(x0 + cw0 / 2) * F.iw, (y0 + ch0 / 2) * F.ih];
        c = Photo.maxCrop(F.iw, F.ih, asp, L.p.straighten, at); if (a.zoom > 1) { const z = +a.zoom; c = [c[0] + c[2] * (1 - 1 / z) / 2, c[1] + c[3] * (1 - 1 / z) / 2, c[2] / z, c[3] / z]; } }
      // the box keeps its scale of picture pixels to canvas pixels; the canvas follows in image mode if it was the picture
      const o = state(L, time), unit = snap1(o.w / (cw0 * F.iw)), fill = S.mode === 'image' && !groupOf(L) && Math.abs(o.w - S.w) < 2 && Math.abs(o.h - S.h) < 2 && (a.canvas ?? true);
      L.p.crop = c.map(r5); L.p.w = c[2] * F.iw * unit; L.p.h = c[3] * F.ih * unit; if (!num(L.p.straighten)) L.p.straighten = 0;
      if (fill) { const W = Math.max(1, Math.round(L.p.w)), H = Math.max(1, Math.round(L.p.h)); shiftOthers(L, W / 2 - L.p.x, H / 2 - L.p.y); S.w = W; S.h = H; L.p.x = W / 2; L.p.y = H / 2; L.p.w = W; L.p.h = H; }
      return said(`cropped ${L.name} to ${Math.round(c[2] * F.iw)}×${Math.round(c[3] * F.ih)}`, { id: L.id, crop: L.p.crop, straighten: L.p.straighten, box: { x: Math.round(L.p.x), y: Math.round(L.p.y), w: Math.round(L.p.w), h: Math.round(L.p.h) }, canvas: { width: S.w, height: S.h } });
    },
    heal_spots: a => {
      const L = findPic(a, new Set(['image'])), F = frame(L);
      if (a.clear) delete L.p.heal;
      const added = [];
      for (const [i, s] of (a.spots || []).entries()) {
        const [u, v] = ptIn(L, F, s.at ?? s, `spot ${i + 1}`), sc = scaleOf(L, F), r = clamp((+s.radius || 12) / sc / F.iw, .0005, .3);
        let [su, sv] = s.source ? ptIn(L, F, s.source, `spot ${i + 1}'s source`) : Photo.autoSource(L, imageFor(L.p.asset), u, v, r);
        const spot = { x: r5(u), y: r5(v), r: r5(r), sx: r5(su), sy: r5(sv), mode: s.mode === 'clone' ? 'clone' : 'heal' };
        L.p.heal = [...spotsOf(L), spot]; added.push(spot);
      }
      if (!added.length && !a.clear) throw new Error('give spots: [{at: [x, y], radius}] in canvas pixels (radius about the size of the spot), or clear: true');
      return said(`${L.name}: healed ${added.length} spot${added.length === 1 ? '' : 's'}`, { id: L.id, spots: spotsOf(L).length });
    },
    local_adjust: a => {
      const L = findPic(a, Photo.LOCALABLE), F = frame(L), sc = scaleOf(L, F);
      if (a.remove != null) { const i = +a.remove; if (!L.p.local?.[i]) throw new Error(`${L.name} has no adjustment ${i}`); L.p.local.splice(i, 1); if (!L.p.local.length) delete L.p.local; return said(`removed adjustment ${i} from ${L.name}`, { id: L.id }); }
      if (a.list) return { ok: true, id: L.id, adjustments: (L.p.local || []).map((A, i) => ({ index: i, kind: A.kind, name: A.name, ...Object.fromEntries([...Photo.LOCAL_FIELDS, 'amount', 'invert', 'feather'].filter(k => A[k] != null).map(k => [k, A[k]])) })) };
      if (a.fields || a.settings) a = { ...(a.fields || a.settings), ...a };
      const kind = a.kind || 'radial'; if (!['brush', 'radial', 'linear'].includes(kind)) throw new Error('kind is brush, radial or linear');
      const fields = {}; for (const k of [...Photo.LOCAL_FIELDS, 'amount', 'feather']) if (a[k] != null) { if (!isFinite(+a[k])) throw new Error(`${k} is a number`); fields[k] = +a[k]; }
      if (a.invert != null) fields.invert = !!a.invert; if (a.name) fields.name = String(a.name);
      const geo = {};
      if (kind === 'radial') { const [u, v] = ptIn(L, F, a.center ?? [state(L, time).x, state(L, time).y], 'center'); geo.cx = r5(u); geo.cy = r5(v);
        const rx = +(a.radius_x ?? a.radius ?? 200), ry = +(a.radius_y ?? a.radius ?? 200); geo.rx = r5(rx / sc / F.iw); geo.ry = r5(ry / sc / F.ih); geo.angle = +a.angle || 0; }
      else if (kind === 'linear') { if (!a.from || !a.to) throw new Error('a linear adjustment needs from and to: [x, y] in canvas pixels, full at from, none past to');
        const [x0, y0] = ptIn(L, F, a.from, 'from'), [x1, y1] = ptIn(L, F, a.to, 'to'); Object.assign(geo, { x0: r5(x0), y0: r5(y0), x1: r5(x1), y1: r5(y1) }); }
      else { const strokes = a.strokes || (a.points ? [{ points: a.points }] : null); if (!strokes?.length) throw new Error('a brush needs strokes: [{points: [[x, y], …], size}] in canvas pixels');
        geo.strokes = strokes.map((s, i) => ({ pts: (s.points || []).map((p, j) => ptIn(L, F, p, `stroke ${i + 1} point ${j + 1}`).map(r5)), size: r5(clamp((+s.size || 60) / sc / F.iw, .001, .6)),
          soft: clamp(+(s.softness ?? 50), 0, 100), flow: clamp(+(s.flow ?? 100), 1, 100), ...(s.erase ? { erase: true } : {}) })); }
      // an agent's adjustment does what it says and nothing else, so the starting look is left off
      const A = addLocal(L, kind, { expo: 0, ...geo, ...fields });
      return said(`${L.name}: ${A.name}`, { id: L.id, index: L.p.local.length - 1, name: A.name });
    },
  });

  return { Photo, enterCrop, commitCrop, cancelCrop, enterHeal, enterLocal, addLocal, turnQuarter, uncrop, autoTone, end, html, groupHTML, fitStraight,
    get tool() { return tool ? { kind: tool.kind, id: tool.id } : null }, get rect() { return tool?.rect ? { ...tool.rect } : null } };
})();
Object.assign(Photo, { html: PhotoTools.html, groupHTML: PhotoTools.groupHTML });
