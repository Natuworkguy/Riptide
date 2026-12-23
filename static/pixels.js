// ---------- Painting and selecting on a picture's own pixels ----------
// A brush, an eraser and a paint bucket, and selections (a rectangle, an ellipse, a lasso, and a magic wand that takes
// colours like the one clicked) that keep paint inside them; a selection can be filled, cleared, turned inside out or
// copied to a layer of its own. Nothing is painted over the file itself: a painted picture is the file and the list of
// what was done to it (its "paint"), replayed when it is drawn, so every stroke is one step of undo and the project
// keeps one copy of the picture. Crops, healing and development stay on top of the paint. Any layer can first be
// turned into a picture of what it shows, to paint on that.
const Pixels = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, r1 = v => Math.round(v * 10) / 10;
  const TOOLS = [['brush', 'Brush', 'B'], ['erase', 'Eraser', 'E'], ['bucket', 'Bucket', 'G'], ['rect', 'Rectangle', 'M'], ['ellipse', 'Ellipse', 'M'], ['lasso', 'Lasso', 'L'], ['wand', 'Wand', 'W']];
  const SELECTING = new Set(['rect', 'ellipse', 'lasso', 'wand']);
  const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
  const ready = im => !!im && (im.complete !== false) && (im.naturalWidth || im.width) > 0;
  const sizeOf = im => [im.naturalWidth || im.width, im.naturalHeight || im.height];

  // ===== replaying a picture's paint =====
  // a selection as a mask the size of the picture: white where it is selected
  function maskOf(c, op, w, h) {
    const m = canvasOf(w, h), g = m.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff';
    if (op.kind === 'rect' || op.kind === 'ellipse') {
      const [x0, y0, x1, y1] = op.box, x = Math.min(x0, x1), y = Math.min(y0, y1), bw = Math.abs(x1 - x0), bh = Math.abs(y1 - y0);
      if (op.kind === 'rect') g.fillRect(x, y, bw, bh); else { g.beginPath(); g.ellipse(x + bw / 2, y + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2); g.fill(); }
    } else if (op.kind === 'lasso') {
      const P = op.points || []; if (P.length >= 3) { g.beginPath(); g.moveTo(P[0][0], P[0][1]); for (const p of P.slice(1)) g.lineTo(p[0], p[1]); g.closePath(); g.fill(); }
    } else if (op.kind === 'wand') {
      const hit = similar(c, w, h, op.at, op.tolerance ?? 32, op.all), img = g.createImageData(w, h);
      for (let i = 0; i < hit.length; i++) if (hit[i]) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = img.data[i * 4 + 3] = 255; }
      g.putImageData(img, 0, 0);
    }
    if (op.feather > 0) { const f = canvasOf(w, h), fg = f.getContext('2d'); fg.filter = `blur(${op.feather}px)`; fg.drawImage(m, 0, 0); return f; }
    return m;
  }
  // the pixels whose colour is within TOL (0 to 100) of the one at AT: those joined to it, or ALL of them anywhere
  function similar(c, w, h, at, tol, all) {
    const d = c.getImageData(0, 0, w, h).data, hit = new Uint8Array(w * h), x0 = clamp(Math.round(at[0]), 0, w - 1), y0 = clamp(Math.round(at[1]), 0, h - 1);
    const i0 = (y0 * w + x0) * 4, R = d[i0], G = d[i0 + 1], B = d[i0 + 2], A = d[i0 + 3], lim = tol * 2.55;
    const near = i => { const j = i * 4; return Math.max(Math.abs(d[j] - R), Math.abs(d[j + 1] - G), Math.abs(d[j + 2] - B), Math.abs(d[j + 3] - A)) <= lim; };
    if (all) { for (let i = 0; i < w * h; i++) if (near(i)) hit[i] = 1; return hit; }
    const stack = [y0 * w + x0]; hit[stack[0]] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (n >= 0 && !hit[n] && near(n)) { hit[n] = 1; stack.push(n); }
    }
    return hit;
  }
  const invert = (m, w, h) => { const o = canvasOf(w, h), g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-out'; g.drawImage(m, 0, 0); return o; };
  // a brush tip: a disc, hard to HARD (0 to 1) of its radius and fading out past that
  function tip(size, hard, color) {
    const r = Math.max(.5, size / 2), n = Math.ceil(r * 2) + 2, t = canvasOf(n, n), g = t.getContext('2d'), gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, r);
    gr.addColorStop(0, color); gr.addColorStop(clamp(hard, 0, .999), color); gr.addColorStop(1, color.length === 7 ? color + '00' : 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(n / 2, n / 2, r, 0, Math.PI * 2); g.fill(); return t;
  }
  // a stroke of stamps along POINTS, on a sheet of its own (so its opacity is the stroke's, not each stamp's)
  function strokeSheet(op, w, h) {
    const s = canvasOf(w, h), g = s.getContext('2d'), size = Math.max(1, op.size || 20), T = tip(size, (op.hardness ?? 80) / 100, op.do === 'erase' ? '#000000' : op.color || '#000000');
    const step = Math.max(1, size * .12), P = op.points || [], put = (x, y) => g.drawImage(T, x - T.width / 2, y - T.height / 2);
    if (P.length) put(P[0][0], P[0][1]);
    for (let i = 1; i < P.length; i++) {
      const [ax, ay] = P[i - 1], [bx, by] = P[i], L = Math.hypot(bx - ax, by - ay), n = Math.floor(L / step);
      for (let k = 1; k <= n; k++) put(ax + (bx - ax) * k / n, ay + (by - ay) * k / n);
    }
    return s;
  }
  // a sheet laid onto the picture, inside the selection when there is one
  function lay(c, sheet, sel, alpha, op) {
    if (sel) { const g = sheet.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.drawImage(sel, 0, 0); g.globalCompositeOperation = 'source-over'; }
    c.save(); c.globalAlpha = clamp(alpha, 0, 1); c.globalCompositeOperation = op; c.drawImage(sheet, 0, 0); c.restore();
  }
  // one step of paint on the picture C (W by H); the selection after it
  function apply(c, op, sel, w, h) {
    const a = (op.opacity ?? 100) / 100;
    switch (op.do) {
      case 'select': {
        let m = maskOf(c, op, w, h); if (op.invert) m = invert(m, w, h);
        if ((op.mode === 'add' || op.mode === 'subtract') && sel) {
          const o = canvasOf(w, h), g = o.getContext('2d'); g.drawImage(sel, 0, 0);
          if (op.mode === 'subtract') g.globalCompositeOperation = 'destination-out'; g.drawImage(m, 0, 0); return o;
        }
        return m;
      }
      case 'deselect': return null;
      case 'invert': return sel ? invert(sel, w, h) : sel;
      case 'brush': lay(c, strokeSheet(op, w, h), sel, a, 'source-over'); return sel;
      case 'erase': lay(c, strokeSheet(op, w, h), sel, a, 'destination-out'); return sel;
      case 'fill': { const s = canvasOf(w, h), g = s.getContext('2d'); g.fillStyle = op.color || '#000000'; g.fillRect(0, 0, w, h); lay(c, s, sel, a, 'source-over'); return sel; }
      case 'clear': { if (!sel) return sel; const s = canvasOf(w, h); s.getContext('2d').drawImage(sel, 0, 0); lay(c, s, null, 1, 'destination-out'); return sel; }
      case 'bucket': {
        const m = maskOf(c, { kind: 'wand', at: op.at, tolerance: op.tolerance ?? 32, all: op.all }, w, h);
        const s = canvasOf(w, h), g = s.getContext('2d'); g.fillStyle = op.color || '#000000'; g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0); lay(c, s, sel, a, 'source-over'); return sel;
      }
    }
    return sel;
  }
  // the picture with its paint, kept until the paint changes
  const SIG = new WeakMap(), SEL = new Map();
  const sigOf = list => { let s = SIG.get(list); if (s == null) { s = list.length + ':' + hash(JSON.stringify(list)); SIG.set(list, s); } return s; };
  const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
  function painted(id, a, plain) {
    const base = plain(a.base); if (!ready(base)) return base;
    const sig = sigOf(a.paint), have = IMG[id];
    if (have && have._sig === sig && have._base === base) return have;
    const [w, h] = sizeOf(base), cv = canvasOf(w, h), c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(base, 0, 0);
    let sel = null; for (const op of a.paint) sel = apply(c, op, sel, w, h);
    Object.assign(cv, { complete: true, naturalWidth: w, naturalHeight: h, _sig: sig, _base: base });
    IMG[id] = cv; SEL.set(id, sel); return cv;
  }
  const plainImage = imageFor;
  // eslint-disable-next-line no-global-assign
  imageFor = function (id) { const a = S.assets?.[id]; return a?.kind === 'painted' && a.base ? painted(id, a, plainImage) : plainImage(id); };

  // a layer's picture made paintable: its own painted copy of the file (other layers with the same file keep theirs)
  function paintable(L) {
    const A = S.assets[L.p.asset]; if (!A) return null;
    if (A.kind === 'painted') return L.p.asset;
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[id] = { kind: 'painted', name: A.name, base: L.p.asset, w: A.w, h: A.h, paint: [] };
    L.p.asset = id; return id;
  }
  // one step added to a layer's paint, drawn at once
  function add(L, op) {
    const id = paintable(L), A = S.assets[id]; A.paint.push(op); SIG.delete(A.paint);
    const im = IMG[id];
    if (im?._sig && ready(im._base)) { const [w, h] = sizeOf(im); SEL.set(id, apply(im.getContext('2d', { willReadFrequently: true }), op, SEL.get(id) || null, w, h)); im._sig = sigOf(A.paint); }
    return A;
  }
  const selection = L => SEL.get(L.p.asset) || null;

  // ===== where the picture is on the canvas =====
  function matOf(L, t = time) {
    const o = state(L, t); let m = new DOMMatrix(); const G = groupOf(L);
    if (G) { const g = groupScale(G, t); m = m.translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax, -G.p.ay); }
    return m.translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6);
  }
  const frameOf = L => Photo.frameOf(L, state(L, time), imageFor(L.p.asset));
  const toSrc = (L, x, y) => { const F = frameOf(L); if (!F) return null; const q = matOf(L).inverse().transformPoint({ x, y }); return Photo.toSrc(F, q.x, q.y); };
  const toCanvasPt = (L, px, py) => { const F = frameOf(L), q = matOf(L).transformPoint(Object.fromEntries(['x', 'y'].map((k, i) => [k, Photo.fromSrc(F, px, py)[i]]))); return [q.x, q.y]; };
  // canvas pixels to one of the picture's own
  const scaleOf = L => { const F = frameOf(L), M = matOf(L); return F ? Math.hypot(M.a, M.b) * F.ux : 1; };

  // ===== the tool on the canvas =====
  const stage = document.getElementById('stage');
  document.head.append(Object.assign(document.createElement('style'), { textContent: `
#pixover{position:absolute;pointer-events:none;z-index:5}
#pixover[hidden],#pixbar[hidden],#pixbar .grp[hidden]{display:none}
#pixbar{position:absolute;left:16px;right:16px;bottom:16px;z-index:6;display:flex;align-items:center;flex-wrap:wrap;gap:12px;
  padding:10px 14px;background:var(--panel);border:1px solid var(--line-2);border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
#pixbar .grp{display:flex;align-items:center;gap:8px}
#pixbar .lab{color:var(--dim);font-size:11px;white-space:nowrap}
#pixbar input[type=range]{width:96px;accent-color:var(--accent)}
#pixbar input[type=color]{width:28px;height:24px;padding:0;border:1px solid var(--line-2);border-radius:5px;background:none}
#pixbar .val{min-width:34px;font:11px var(--mono);color:var(--text);text-align:right}
#pixbar .seg{display:flex;gap:4px}
#pixbar .seg button{flex:none;padding:0 8px}
#pixbar .tb.small.on{background:var(--accent);color:#fff}
#pixbar .end{margin-left:auto}
` }));
  const over = Object.assign(document.createElement('canvas'), { id: 'pixover', hidden: true }); stage.append(over);
  const bar = Object.assign(document.createElement('div'), { id: 'pixbar', hidden: true }); stage.append(bar);
  let tool = null;   // { id, mode, color, size, hard, opacity, tol, drag, hover }
  const layerOf = () => tool && S.layers.find(l => l.id === tool.id) || null;
  const keep = { mode: 'brush', color: '#e8553d', size: 24, hard: 80, opacity: 100, tol: 32 };
  function place() {
    const r = cv.getBoundingClientRect(), s = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - s.left + 'px', top: r.top - s.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
  }
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { if (tool && !layerOf()) end(true); const r = rendered.apply(this, a); if (tool) { place(); paintOver(); } return r; };
  new ResizeObserver(() => { if (tool) { place(); paintOver(); } }).observe(cv);

  // the overlay: the brush's ring, the selection's edge, the shape being drawn
  let ants = 0;
  function paintOver() {
    const g = over.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.width, over.height);
    const L = layerOf(); if (!L) return; const F = frameOf(L); if (!F) return;
    const k = over.width / S.w, d = devicePixelRatio || 1;
    // the picture's own pixels onto the overlay: its corners give the matrix
    const p0 = toCanvasPt(L, 0, 0), px = toCanvasPt(L, 1, 0), py = toCanvasPt(L, 0, 1);
    const M = [px[0] - p0[0], px[1] - p0[1], py[0] - p0[0], py[1] - p0[1], p0[0], p0[1]].map(v => v * k);
    const sel = selection(L);
    if (sel) {
      g.save(); g.setTransform(...M); g.globalAlpha = .28; g.drawImage(tint(sel), 0, 0); g.restore();
    }
    const dr = tool.drag;
    if (dr && (dr.mode === 'rect' || dr.mode === 'ellipse' || dr.mode === 'lasso')) {
      g.save(); g.setTransform(...M); g.lineWidth = 1.5 * d / Math.hypot(M[0], M[1]); g.setLineDash([5 * d / Math.hypot(M[0], M[1]), 4 * d / Math.hypot(M[0], M[1])]); g.lineDashOffset = -ants;
      g.strokeStyle = '#fff'; g.beginPath();
      if (dr.mode === 'lasso') { dr.points.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); }
      else { const [x0, y0] = dr.from, [x1, y1] = dr.to, x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
        if (dr.mode === 'rect') g.rect(x, y, w, h); else g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); }
      g.stroke(); g.strokeStyle = '#000'; g.lineDashOffset = -ants + 4 * d / Math.hypot(M[0], M[1]); g.stroke(); g.restore();
    }
    if (tool.hover && (tool.mode === 'brush' || tool.mode === 'erase')) {
      const [x, y] = tool.hover, r = tool.size / 2 * scaleOf(L) * k;
      g.lineWidth = 1.5 * d; g.strokeStyle = 'rgba(0,0,0,.7)'; g.beginPath(); g.arc(x * k, y * k, Math.max(2, r) + d, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#fff'; g.beginPath(); g.arc(x * k, y * k, Math.max(2, r), 0, Math.PI * 2); g.stroke();
    }
  }
  const TINT = new WeakMap();
  function tint(m) { let t = TINT.get(m); if (t) return t; t = canvasOf(m.width, m.height); const g = t.getContext('2d'); g.drawImage(m, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#4c8dff'; g.fillRect(0, 0, t.width, t.height); TINT.set(m, t); return t; }

  function barHTML() {
    const range = (lab, key, min, max, show, step = 1) => `<div class="grp" data-show="${show}"><span class="lab">${lab}</span><input type="range" min="${min}" max="${max}" step="${step}" data-set="${key}"><span class="val" data-val="${key}"></span></div>`;
    bar.innerHTML = `<div class="grp"><div class="seg">${TOOLS.map(([k, l, key]) => `<button class="tb small" data-mode="${k}" title="${l} (${key})">${l}</button>`).join('')}</div></div>
      <div class="grp" data-show="brush bucket"><input type="color" data-color title="Colour (⌥-click the picture with the brush to pick one)"></div>
      ${range('Size', 'size', 1, 400, 'brush erase')}${range('Hardness', 'hard', 0, 100, 'brush erase')}${range('Opacity', 'opacity', 1, 100, 'brush erase bucket')}${range('Tolerance', 'tol', 0, 100, 'bucket wand')}
      <div class="grp" data-show="sel"><button class="tb small" data-act="invert" title="Select what is not selected (⇧⌘I)">Invert</button><button class="tb small" data-act="deselect" title="Select nothing (⌘D)">Deselect</button>
        <button class="tb small" data-act="fill" title="Fill the selection with the colour">Fill</button><button class="tb small" data-act="clear" title="Clear what is selected (⌫)">Delete</button>
        <button class="tb small" data-act="copy" title="Copy what is selected to a layer of its own (⌘J)">To a layer</button></div>
      <div class="grp end"><button class="tb small on" data-act="done">Done</button></div>`;
    sync();
  }
  function sync() {
    if (!tool) return;
    bar.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === tool.mode));
    const c = bar.querySelector('[data-color]'); if (c && document.activeElement !== c) c.value = tool.color;
    for (const k of ['size', 'hard', 'opacity', 'tol']) {
      const el = bar.querySelector(`[data-set="${k}"]`); if (el && document.activeElement !== el) el.value = tool[k];
      const v = bar.querySelector(`[data-val="${k}"]`); if (v) v.textContent = k === 'size' ? `${Math.round(tool[k])} px` : `${Math.round(tool[k])}%`;
    }
    const has = !!selection(layerOf());
    bar.querySelectorAll('[data-show]').forEach(g => { const w = g.dataset.show.split(' '); g.hidden = !(w.includes(tool.mode) || (w.includes('sel') && (has || SELECTING.has(tool.mode)))); });
    bar.querySelectorAll('[data-act="invert"],[data-act="deselect"],[data-act="clear"],[data-act="copy"]').forEach(b => b.disabled = !has && b.dataset.act !== 'copy');
  }
  bar.addEventListener('pointerdown', e => e.stopPropagation());
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !tool) return;
    if (b.dataset.mode) { tool.mode = keep.mode = b.dataset.mode; sync(); return paintOver(); }
    act(b.dataset.act);
  });
  bar.addEventListener('input', e => {
    if (!tool) return; const t = e.target;
    if (t.dataset.color != null) tool.color = keep.color = t.value;
    if (t.dataset.set) tool[t.dataset.set] = keep[t.dataset.set] = +t.value;
    sync(); paintOver();
  });
  function act(what) {
    const L = layerOf(); if (!L) return;
    if (what === 'done') return end();
    if (what === 'copy') return toLayer(L);
    const sel = selection(L);
    if (what === 'fill') add(L, { do: 'fill', color: tool.color, opacity: tool.opacity });
    else if (!sel) return status('Select something first');
    else if (what === 'invert') add(L, { do: 'invert' });
    else if (what === 'deselect') add(L, { do: 'deselect' });
    else if (what === 'clear') add(L, { do: 'clear' });
    refresh(); sync(); paintOver();
  }
  // a picture kept in the project, quietly: the step of undo is the layer made with it
  async function keepPicture(blob, name) {
    const src = await readURL(blob), im = new Image(); im.src = src; await im.decode();
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[id] = { name, src, w: im.naturalWidth, h: im.naturalHeight }; im._src = src; IMG[id] = im; return id;
  }
  // what is selected (or the whole picture), as an image layer of its own right above, in the same place
  async function toLayer(L, name) {
    const id = L.p.asset, im = imageFor(id); if (!ready(im)) return null;
    const [w, h] = sizeOf(im), sel = selection(L), c = canvasOf(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    if (sel) { g.globalCompositeOperation = 'destination-in'; g.drawImage(sel, 0, 0); }
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), nid = await keepPicture(blob, (name || L.name + ' piece') + '.png');
    const X = JSON.parse(JSON.stringify(L)); X.id = uid++; X.name = name || L.name + ' piece'; X.p.asset = nid;
    S.layers.splice(S.layers.indexOf(L) + 1, 0, X); refresh(); status(`Copied ${sel ? 'the selection' : 'the picture'} to ${X.name}`);
    return X;
  }

  function enter(L) {
    if (!L) return status('Select a picture to paint on it');
    if (L.type !== 'image') return status(`${L.name} is not a picture: turn it into one first (Turn into a picture)`);
    if (L.locked) return status(`${L.name} is locked`);
    if (!ready(imageFor(L.p.asset))) return status(`${L.name}'s picture is still loading: try again in a moment`);
    if (typeof PhotoTools !== 'undefined') PhotoTools.end(true);
    tool = { id: L.id, ...keep, drag: null, hover: null };
    barHTML(); bar.hidden = false; over.hidden = false; place(); paintOver();
    status('Paint: B brush, E eraser, G bucket, M rectangle or ellipse, L lasso, W wand; ⇧ adds to a selection, ⌥ takes away; [ and ] size. Esc when done');
  }
  function end(quiet) { if (!tool) return; tool = null; over.hidden = true; bar.hidden = true; paintOver(); if (!quiet) status('Done painting'); }

  // ----- pointer -----
  const srcAt = (L, e) => { const [x, y] = toCanvas(e); return toSrc(L, x, y); };
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !tool) return; const L = layerOf(); if (!L) return end();
    e.stopImmediatePropagation(); e.preventDefault(); place();
    const p = srcAt(L, e); if (!p) return;
    const m = tool.mode, sm = e.shiftKey ? 'add' : e.altKey ? 'subtract' : undefined;
    if ((m === 'brush') && e.altKey) {
      // the colour under the brush, as the brush's colour
      const im = imageFor(L.p.asset), c = canvasOf(1, 1), g = c.getContext('2d'); g.drawImage(im, -Math.round(p[0]), -Math.round(p[1])); const d = g.getImageData(0, 0, 1, 1).data;
      tool.color = keep.color = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''); sync(); return;
    }
    if (m === 'bucket') { add(L, { do: 'bucket', at: [r1(p[0]), r1(p[1])], color: tool.color, tolerance: tool.tol, opacity: tool.opacity }); refresh(); sync(); return paintOver(); }
    if (m === 'wand') { add(L, { do: 'select', kind: 'wand', at: [r1(p[0]), r1(p[1])], tolerance: tool.tol, ...(sm ? { mode: sm } : {}) }); refresh(); sync(); return paintOver(); }
    if (m === 'brush' || m === 'erase') {
      const id = paintable(L), im = imageFor(id); if (!ready(im) || !im._sig) { refresh(false, false); }
      const pic = imageFor(id), [w, h] = sizeOf(pic), before = canvasOf(w, h); before.getContext('2d').drawImage(pic, 0, 0);
      tool.drag = { mode: m, points: [[r1(p[0]), r1(p[1])]], before, id };
      try { cv.setPointerCapture(e.pointerId); } catch {}
      drawLive(L); return;
    }
    tool.drag = { mode: m, from: p, to: p, points: [[r1(p[0]), r1(p[1])]], sm };
    try { cv.setPointerCapture(e.pointerId); } catch {}
  }, true);
  // the stroke as it is drawn: the picture before it, with the stroke so far laid on
  function drawLive(L) {
    const d = tool.drag, pic = IMG[d.id]; if (!pic?.getContext) return;
    const [w, h] = sizeOf(pic), c = pic.getContext('2d', { willReadFrequently: true });
    c.globalCompositeOperation = 'copy'; c.drawImage(d.before, 0, 0); c.globalCompositeOperation = 'source-over';
    const op = { do: d.mode, points: d.points, size: tool.size, hardness: tool.hard, opacity: tool.opacity, color: tool.color };
    apply(c, op, SEL.get(d.id) || null, w, h); render();
  }
  cv.addEventListener('pointermove', e => {
    if (!tool) return; const L = layerOf(); if (!L) return; e.stopImmediatePropagation();
    tool.hover = toCanvas(e); const d = tool.drag;
    if (d) { const p = srcAt(L, e); if (p) {
      if (d.mode === 'brush' || d.mode === 'erase') { const q = d.points[d.points.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= Math.max(1, tool.size * .1)) { d.points.push([r1(p[0]), r1(p[1])]); drawLive(L); } }
      else if (d.mode === 'lasso') d.points.push([r1(p[0]), r1(p[1])]);
      else d.to = p; } }
    ants = (ants + 1) % 64; paintOver();
  }, true);
  cv.addEventListener('pointerup', e => {
    if (!tool) return; const L = layerOf(); if (!L) return; e.stopImmediatePropagation();
    const d = tool.drag; tool.drag = null; if (!d) return;
    if (d.mode === 'brush' || d.mode === 'erase') {
      const A = S.assets[d.id], op = { do: d.mode, points: d.points, size: Math.round(tool.size), hardness: Math.round(tool.hard), opacity: Math.round(tool.opacity), ...(d.mode === 'brush' ? { color: tool.color } : {}) };
      A.paint.push(op); SIG.delete(A.paint); const im = IMG[d.id]; if (im) im._sig = sigOf(A.paint);
      refresh(); sync(); return paintOver();
    }
    const box = [r1(d.from[0]), r1(d.from[1]), r1(d.to[0]), r1(d.to[1])];
    if (d.mode === 'lasso' ? d.points.length < 3 : Math.abs(box[2] - box[0]) < 1 || Math.abs(box[3] - box[1]) < 1) {
      // a click with a selecting tool: nothing selected
      if (selection(L)) { add(L, { do: 'deselect' }); refresh(); } sync(); return paintOver();
    }
    add(L, { do: 'select', kind: d.mode, ...(d.mode === 'lasso' ? { points: d.points } : { box }), ...(d.sm ? { mode: d.sm } : {}) });
    refresh(); sync(); paintOver();
  }, true);
  cv.addEventListener('pointerleave', () => { if (tool && !tool.drag) { tool.hover = null; paintOver(); } });
  addEventListener('keydown', e => {
    if (!tool || document.querySelector('.modal-wrap, .palette') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    const k = e.key, mod = e.metaKey || e.ctrlKey, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === 'Escape' || k === 'Enter') { stop(); return end(); }
    if (mod && k.toLowerCase() === 'd') { stop(); return act('deselect'); }
    if (mod && e.shiftKey && k.toLowerCase() === 'i') { stop(); return act('invert'); }
    if (mod && k.toLowerCase() === 'j') { stop(); return act('copy'); }
    if (mod && k.toLowerCase() === 'z') { stop(); undoRedo(e.shiftKey ? 1 : -1); sync(); return paintOver(); }
    if (mod) return;
    if (k === 'Backspace' || k === 'Delete') { stop(); return act('clear'); }
    if (k === '[' || k === ']') { stop(); tool.size = keep.size = clamp(tool.size * (k === ']' ? 1.2 : 1 / 1.2), 1, 400); sync(); return paintOver(); }
    const pick = { b: 'brush', e: 'erase', g: 'bucket', l: 'lasso', w: 'wand' }[k.toLowerCase()];
    if (pick) { stop(); tool.mode = keep.mode = pick; sync(); return paintOver(); }
    if (k.toLowerCase() === 'm') { stop(); tool.mode = keep.mode = tool.mode === 'rect' ? 'ellipse' : 'rect'; sync(); return paintOver(); }
  }, true);

  // ===== any layer as a picture of what it shows =====
  async function rasterize(L, t = time) {
    if (!L || ['group', 'camera', 'adjust'].includes(L.type)) throw new Error('Pick a layer that draws something');
    await Fonts.ready?.(S.layers); await seekVideos(t);
    const W = S.w, H = S.h, c = canvasOf(W, H), g = c.getContext('2d', { willReadFrequently: true }), i = S.layers.indexOf(L);
    g.save(); if (finishes(L)) finishLayer(g, L, t, i); else drawLayer(g, L, t); g.restore();
    const { data } = g.getImageData(0, 0, W, H); let l = W, tp = H, r = -1, b = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3]) { if (x < l) l = x; if (x > r) r = x; if (y < tp) tp = y; if (y > b) b = y; }
    if (r < 0) throw new Error(`${L.name} shows nothing at ${fmtTime(t)}`);
    const w = r - l + 1, h = b - tp + 1, cut = canvasOf(w, h); cut.getContext('2d').drawImage(c, -l, -tp);
    const blob = await new Promise(res => cut.toBlob(res, 'image/png')), id = await keepPicture(blob, L.name + '.png');
    const P = makeLayer('image', { asset: id, x: l + w / 2, y: tp + h / 2, w, h, radius: 0, strokeWidth: 0 }, L.name);
    S.layers.pop(); S.layers.splice(i, 1, P);
    Object.assign(P, { in: L.in, out: L.out, parent: L.parent, hidden: L.hidden, ...(L.blend ? { blend: L.blend } : {}) });
    if (sel === L.id) sel = P.id;
    return P;
  }

  // ===== commands, the inspector's button, and the agents' side =====
  const paintCmd = { group: 'Image', label: 'Paint and select on the picture', keys: ['shift+i'], run: () => tool ? end() : enter(cur()) };
  COMMANDS.push(paintCmd); BINDINGS.set('shift+i', paintCmd);
  document.getElementById('props')?.addEventListener('click', e => { if (e.target.closest('[data-pixels]')) { e.stopPropagation(); enter(cur()); } });
  COMMANDS.push({ group: 'Image', label: 'Turn into a picture (to paint on it)', keys: [], run: async () => {
    const L = cur(); try { const P = await rasterize(L); refresh(); status(`${P.name} is a picture now: paint on it with Paint and select`); } catch (e) { status(e.message); } } });
  const findL = ref => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === String(ref)); if (!L) throw new Error(`No layer ${JSON.stringify(ref)}`); return L; };
  const OPS = new Set(['brush', 'erase', 'bucket', 'select', 'deselect', 'invert', 'fill', 'clear']);
  Object.assign(LIVE.ops, {
    // steps of paint on a picture layer, in the picture's own pixels (0,0 its top left)
    paint_pixels: async a => {
      const L = findL(a.layer); if (L.type !== 'image') throw new Error(`"${L.name}" is a ${L.type} layer: turn it into a picture first (rasterize_layer)`);
      if (!ready(imageFor(L.p.asset))) await new Promise(r => setTimeout(r, 400));
      const im = imageFor(L.p.asset); if (!ready(im)) throw new Error(`${L.name}'s picture is still loading`);
      const [w, h] = sizeOf(im); let n = 0, piece = null;
      for (const s of a.steps || []) {
        const op = { ...s, do: s.do };
        if (op.do === 'copy_to_layer') { imageFor(L.p.asset); piece = await toLayer(L, s.name); continue; }
        if (!OPS.has(op.do)) throw new Error(`Unknown step "${op.do}": brush, erase, bucket, select, deselect, invert, fill, clear or copy_to_layer`);
        if (op.do === 'select' && !['rect', 'ellipse', 'lasso', 'wand'].includes(op.kind)) throw new Error('A select step needs kind: rect, ellipse, lasso or wand');
        add(L, op); imageFor(L.p.asset); n++;
      }
      refresh();
      return { ok: true, message: `${n} step${n === 1 ? '' : 's'} of paint on ${L.name}`, layer: L.id, width: w, height: h, steps: S.assets[L.p.asset]?.paint?.length || 0, selected: !!selection(L), ...(piece ? { new_layer: piece.id } : {}) };
    },
    rasterize_layer: async a => { const L = findL(a.layer), P = await rasterize(L, a.time != null ? beatTime(a.time) : time); refresh(); return { ok: true, message: `${P.name} is a picture now`, layer: P.id, width: P.p.w, height: P.p.h }; },
  });

  return { enter, end, rasterize, toLayer, apply, get tool() { return tool ? { id: tool.id, mode: tool.mode } : null } };
})();
