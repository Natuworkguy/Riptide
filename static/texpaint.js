// ---------- Pictures on props, and painting on them in 3D ----------
// Any editable mesh in a world can wear a picture: one from the project, or a new blank one in its own colour. Paint
// on it (P in the scene editor) puts brush strokes straight onto the model where the brush touches it: each stroke is
// a step of the picture's paint (pixels.js), so undo takes it back and the file itself never changes. Painting needs
// the model laid out flat first (Unwrap, in Modelling), and does that itself the first time; a face added or taken
// away later asks for Unwrap again, which moves the paint, so paint once the shape is settled.
const TexPaint = (() => {
  const T = window.RiptideThree;
  const ed = () => SceneEd.api, sel = () => SceneEd.selected;
  const paint = { on: false, color: '#d8442e', size: 24, opacity: 100, hard: 70 };
  // ----- the material: the prop's own, wearing its picture -----
  const MATS = new Map();
  function material(P, base) {
    const im = imageFor(P.tex), w = im?.naturalWidth || im?.width; if (!w) return base;
    let c = MATS.get(P.id);
    if (!c || c.base !== base || c.im !== im) {
      c?.tex.dispose(); c?.mat.dispose();
      const tex = new T.Texture(im); tex.colorSpace = T.SRGBColorSpace; tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.anisotropy = 8; tex.needsUpdate = true;
      const mat = base.clone(); mat.map = tex; mat.color = new T.Color(0xffffff); mat.needsUpdate = true;
      c = { base, im, tex, mat, sig: im._sig }; MATS.set(P.id, c);
    } else if (c.sig !== im._sig) { c.tex.needsUpdate = true; c.sig = im._sig; }
    return c.mat;
  }
  // ----- pictures -----
  const pictures = () => Object.entries(S.assets || {}).filter(([, a]) => a && (a.kind === 'painted' ? !!a.base : /^data:image|\.(png|jpe?g|webp|gif)$/i.test(a.src || a.name || '') || a.w > 0)).filter(([, a]) => !a.audio && !a.video);
  // a blank picture in the prop's colour, ready to paint
  function blank(P, size = 1024) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    g.fillStyle = /^#[0-9a-f]{6}$/i.test(P.color || '') ? P.color : '#d9d9d9'; g.fillRect(0, 0, size, size);
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), src = c.toDataURL('image/png'), name = (P.name || P.type || 'Prop') + ' paint.png';
    S.assets[id] = { name, src, w: size, h: size }; const im = new Image(); im._src = src; im.src = src; IMG[id] = im;
    return id;
  }
  // the picture made paintable: a painted copy kept as the file and its steps
  function paintableOf(P) {
    let A = S.assets[P.tex]; if (!A) return null;
    if (A.kind !== 'painted') { const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      S.assets[id] = { kind: 'painted', name: A.name, base: P.tex, w: A.w, h: A.h, paint: [] }; P.tex = id; A = S.assets[id]; }
    return P.tex;
  }
  function wear(P, id) {
    if (!id) { delete P.tex; return; }
    if (id === 'new') id = blank(P);
    if (!Mesh.uvOk(P.mesh)) { if (Mesh.uvLocked(P)) P.mesh = UVLayout.unwrap(P.mesh); else P.mesh.uv = Mesh.unwrap(P.mesh); } P.tex = id;
    Mesh.changed(P);
  }
  // the model's picture sent to the screen again: the texture in the scene is the one kept here
  const fresh = P => { const m = MATS.get(P.id); if (m) { m.tex.needsUpdate = true; m.sig = m.im._sig; } };
  // ----- painting -----
  const nodeOf = P => { const n = ed().findNode(P.id); let m = null; n?.traverse(x => { if (!m && x.isMesh && x.userData.partId === P.id) m = x; }); return m; };
  function hit(P, e) {
    const mesh = nodeOf(P), a = ed(); if (!mesh || !a.cam) return null;
    const r = a.canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), a.cam);
    const h = ray.intersectObject(mesh, false)[0]; return h?.uv ? h : null;
  }
  let stroke = null;
  function ready(P) {
    if (!Mesh.shaped(P)) return 'Only a shape can be painted';
    if (Mesh.state.editing) Mesh.stopEdit();
    Mesh.makeEditable(P);
    if (!Mesh.uvOk(P.mesh)) { try { if (Mesh.uvLocked(P)) P.mesh = UVLayout.unwrap(P.mesh); else P.mesh.uv = Mesh.unwrap(P.mesh); } catch(e) { return e.message; } }
    if (!P.tex) P.tex = blank(P);
    return null;
  }
  function begin(P, e) {
    const id = paintableOf(P), im = imageFor(id); if (!im?.getContext || !im._sig) { Mesh.changed(P, false); return false; }
    const w = im.width, h = im.height, before = document.createElement('canvas'); before.width = w; before.height = h; before.getContext('2d').drawImage(im, 0, 0);
    stroke = { P, id, im, w, h, before, ops: [], cur: null }; move(e); return true;
  }
  function move(e) {
    const s = stroke; if (!s) return; const h = hit(s.P, e); if (!h) { s.cur = null; return; }
    const p = [Math.round(h.uv.x % 1 * s.w * 10) / 10, Math.round((1 - h.uv.y % 1) * s.h * 10) / 10];
    // a jump across the picture (the brush crossing from one flat piece to another) starts a new line of paint
    const last = s.cur?.points.at(-1);
    if (!s.cur || Math.hypot(p[0] - last[0], p[1] - last[1]) > s.w * .08) { s.cur = { do: 'brush', points: [p], color: paint.color, size: paint.size, hardness: paint.hard, opacity: paint.opacity }; s.ops.push(s.cur); }
    else if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= Math.max(1, paint.size * .1)) s.cur.points.push(p); else return;
    const c = s.im.getContext('2d', { willReadFrequently: true }); c.globalCompositeOperation = 'copy'; c.drawImage(s.before, 0, 0); c.globalCompositeOperation = 'source-over';
    for (const op of s.ops) Pixels.apply(c, op, null, s.w, s.h);
    fresh(s.P); SceneEd.redraw();
  }
  function end() {
    const s = stroke; stroke = null; if (!s || !s.ops.length) return;
    Pixels.keep(s.id, s.ops); fresh(s.P); SceneEd.record();
  }
  SceneEd.extras.push({
    ownsGizmo: () => paint.on,
    pointer(type, e) {
      if (!paint.on) return false; const P = sel(); if (!P || e.button > 0 || e.altKey) return false;
      if (type === 'down') { if (ready(P)) return false; ed().gizmo.detach(); ed().canvas.setPointerCapture(e.pointerId); return begin(P, e); }
      if (type === 'move' && stroke) { move(e); return true; }
      if (type === 'up' && stroke) { end(); return true; }
      return false;
    },
    key(e) {
      const k = e.key.toLowerCase(); if (e.metaKey || e.ctrlKey) return false;
      if (k === 'p' && sel() && Mesh.shaped(sel())) { paint.on = !paint.on; if (paint.on) { const msg = ready(sel()); if (msg) { paint.on = false; status(msg); } else { ed().gizmo.detach(); Mesh.changed(sel()); } } SceneEd.refreshUI(); status(paint.on ? 'Painting on it: drag on the model; [ and ] size; Alt-drag to look round; P or Esc when done' : 'Done painting'); return true; }
      if (!paint.on) return false;
      if (k === 'escape') { paint.on = false; SceneEd.refreshUI(); return true; }
      if (k === '[' || k === ']') { paint.size = Math.max(1, Math.min(400, paint.size * (k === ']' ? 1.2 : 1 / 1.2))); SceneEd.refreshUI(); return true; }
      return false;
    },
    inspector(P) {
      if (!Mesh.shaped(P)) return '';
      const list = pictures(), b = (act, label, title = '') => `<button class="tb small${act === 'paint' && paint.on ? ' on' : ''}" data-texp="${act}" title="${title}">${label}</button>`;
      let h = `<div class="hd">Picture and paint</div><label class="f"><span>Picture</span><select data-texsel><option value="">None</option>${list.map(([id, a]) => `<option value="${id}"${P.tex === id ? ' selected' : ''}>${esc(a.name || id)}</option>`).join('')}<option value="new">New blank picture</option></select></label>`;
      h += `<div class="acts">${b('paint', paint.on ? 'Done painting' : 'Paint on it', 'P')}${P.type === 'mesh' ? b('unwrap', 'Unwrap', 'Lay the faces out flat on the picture') : ''}</div>`;
      if (P.type === 'mesh' && P.tex && !Mesh.uvOk(P.mesh)) h += `<p class="note">Its faces changed: Unwrap to lay them out again (the paint moves with them).</p>`;
      if (paint.on) h += `<label class="f"><span>Colour</span><input type="color" data-texk="color" value="${paint.color}"></label>
        <label class="f"><span>Size px</span><input type="number" min="1" max="400" step="1" data-texk="size" value="${Math.round(paint.size)}"></label>
        <label class="f"><span>Opacity %</span><input type="number" min="1" max="100" step="1" data-texk="opacity" value="${paint.opacity}"></label>
        <label class="f"><span>Hardness %</span><input type="number" min="0" max="100" step="1" data-texk="hard" value="${paint.hard}"></label>
        <p class="note">Drag on the model to paint; Alt-drag to look round; [ and ] size.</p>`;
      return h;
    },
    click(btn) {
      const a = btn.dataset.texp, P = sel(); if (!a || !P) return false;
      if (a === 'paint') { paint.on = !paint.on; if (paint.on) { const msg = ready(P); if (msg) { paint.on = false; status(msg); } else { ed().gizmo.detach(); Mesh.changed(P); } } }
      else if (a === 'unwrap') { if (Mesh.uvLocked(P)) status('Use UV Layout to unwrap marked seams or preserve the manual layout.'); else { Mesh.makeEditable(P); P.mesh.uv = Mesh.unwrap(P.mesh); Mesh.changed(P); status(`Laid ${P.mesh.f.length} faces out flat`); } }
      SceneEd.refreshUI(); return true;
    },
    input(i, P) {
      if (i.dataset.texsel != null) { Mesh.makeEditable(P); try { wear(P, i.value); } catch(e) { status(e.message); } return true; }
      const k = i.dataset.texk; if (!k) return false; paint[k] = k === 'color' ? i.value : Math.max(0, +i.value || paint[k]); return false;
    },
  });
  return { material, wear, unwrap: P => { if (Mesh.uvLocked(P)) throw Error('Use UV Layout to unwrap marked seams or preserve the manual layout'); Mesh.makeEditable(P); P.mesh.uv = Mesh.unwrap(P.mesh); Mesh.changed(P); }, blank, paint, get stroke() { return stroke; } };
})();
