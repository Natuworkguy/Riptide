// Shape keys: other shapes of the same mesh (a smile, a blink, a bulge, a door half open) that it can blend
// towards, each by its own amount, keyed over time, as a 3D app's shape keys (blend shapes, morph targets) do. A
// mesh's Shape keys section (in Model, or the scene editor) has + New shape, which starts as a copy of the mesh; Edit
// moves that shape's points with the usual tools (points and faces, the gizmo, sculpting) while the mesh itself stays
// as it was, and Done keeps it. Each shape's amount (0 none, 1 all of it; below 0 and past 1 push further) is set by
// its number and keyed with its ◆ at the shot's time, so a face can smile and blink in time. Shapes move points only:
// an edit that adds or removes points (extrude, delete, a cut) cannot be a shape, and adding or removing points of
// the mesh itself leaves its shapes aside until they are made again. Agents use shape_keys.
const ShapeKeys = (() => {
  if (typeof World === 'undefined' || !World.custom?.mesh || typeof SceneEd === 'undefined' || typeof Mesh === 'undefined') return { on: false };
  const r4 = v => Math.round(v * 1e4) / 1e4, esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const amountOf = (P, s, t) => { const v = +World.keyed(P, 'sk_' + s.id, t, P['sk_' + s.id] ?? 0); return Number.isFinite(v) ? Math.max(-2, Math.min(3, v)) : 0; };
  const fits = (P, s) => s.v?.length === P.mesh?.v?.length;
  const movedCount = (P, s) => { let c = 0; for (let i = 0; i < s.v.length; i += 3) if (Math.abs(s.v[i] - P.mesh.v[i]) + Math.abs(s.v[i + 1] - P.mesh.v[i + 1]) + Math.abs(s.v[i + 2] - P.mesh.v[i + 2]) > 1e-6) c++; return c; };
  // the mesh as its shapes have it at T
  function blended(P, t) {
    const base = P.mesh.v, out = base.slice(); let any = false;
    for (const s of P.shapes || []) { if (!fits(P, s)) continue; const a = amountOf(P, s, t); if (!a) continue; any = true; for (let i = 0; i < out.length; i++) out[i] += a * (s.v[i] - base[i]); }
    return any ? out : null;
  }
  // in the world: the mesh blended before its modifiers and subdivision, built again when the amounts change
  const build = World.custom.mesh;
  World.custom.mesh = (P, t) => {
    if (!P.shapes?.length || P.shapeEdit || !P.mesh?.v?.length) return build(P, t);
    const v = blended(P, t); if (!v) return build(P, t);
    const key = (P.shapes || []).map(s => amountOf(P, s, t).toFixed(4)).join(',');
    return build({ ...P, mesh: { ...P.mesh, v }, meshRev: `${P.meshRev || 0}~${key}` }, t);
  };

  let n0 = 0, busy = false;
  const newId = () => 's' + Date.now().toString(36) + (n0++).toString(36);
  function add(P, name) {
    if(P.armature)throw Error('Remove the custom armature before adding shape keys; these workflows are separate');
    if (P.type !== 'mesh') Mesh.makeEditable(P);
    P.shapes ||= []; const s = { id: newId(), name: name || `Shape ${P.shapes.length + 1}`, v: P.mesh.v.slice() };
    P.shapes.push(s); P['sk_' + s.id] = 0; return s;
  }
  function remove(P, s) { P.shapes = P.shapes.filter(x => x !== s); delete P['sk_' + s.id]; if (P.keys) delete P.keys['sk_' + s.id]; if (!P.shapes.length) delete P.shapes; }
  // editing a shape: its points stand in for the mesh's while the usual tools move them; the mesh's own wait aside
  function edit(P, s) {
    if (P.shapeEdit) finish(P);
    if (!fits(P, s)) s.v = P.mesh.v.slice();
    // (editing starts before anything draws the panel, which would otherwise take the shape's edit as ended)
    P.shapeBase = { v: P.mesh.v.slice(), f: JSON.parse(JSON.stringify(P.mesh.f)) }; P.mesh.v = s.v.slice(); P.shapeEdit = s.id;
    Mesh.startEdit(P, 'vertex');
  }
  // DONE: keep what was done to the shape (or throw it away), and put the mesh's own points back
  function finish(P, keep = true) {
    const s = P.shapes?.find(x => x.id === P.shapeEdit), base = P.shapeBase; if (!base?.v) { delete P.shapeEdit; delete P.shapeBase; return 'none'; }
    // the same points joined the same way, or it is not a shape
    const same = P.mesh.v.length === base.v.length && JSON.stringify(P.mesh.f) === JSON.stringify(base.f);
    let r = 'kept';
    if (keep && s && same) s.v = P.mesh.v.map(r4);
    else r = keep ? 'points' : 'dropped';
    if (keep && !same) status('A shape moves points only: the points or faces added or taken away were undone, and the shape is as it was');
    P.mesh = { ...P.mesh, v: base.v, f: base.f }; delete P.shapeBase; delete P.shapeEdit;
    if (Mesh.state.editing === P.id) Mesh.stopEdit();
    Mesh.changed(P); return r;
  }

  SceneEd.extras.push({
    inspector(P) {
      if (!P || !Mesh.shaped(P) || busy || P.armature) return '';
      // the mesh's own Done (or Tab) ends a shape's edit too: keep it (once: keeping it draws the panel again)
      if (P.shapeEdit && Mesh.state.editing !== P.id) { busy = true; try { finish(P); } finally { busy = false; } }
      const list = P.shapes || [], b = (act, label, title = '') => `<button class="tb small" data-shape="${act}"${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;
      let h = '<div class="hd">Shape keys</div>';
      if (P.shapeEdit) {
        const s = list.find(x => x.id === P.shapeEdit);
        return h + `<p class="note">Moving the points of <b>${esc(s?.name || 'the shape')}</b>: the mesh itself stays as it was. Move points only; Done keeps the shape.</p>
          <div class="acts">${b('done', 'Done')}${b('cancel', 'Cancel')}</div>`;
      }
      for (const s of list) {
        const ok = fits(P, s), k = 'sk_' + s.id, keyed = !!P.keys?.[k]?.length;
        h += `<div class="skrow"><div class="skline"><label class="f"><span title="${esc(s.name)}">${esc(s.name)}</span><input type="number" step=".05" data-k="${k}" value="${+(P[k] ?? 0)}"${ok ? '' : ' disabled'}></label>
          <button class="key${keyed ? ' has' : ''}" data-key="${k}" title="Key this amount at the shot's time">◆</button></div>
          <div class="acts">${b('edit:' + s.id, 'Edit')}${b('name:' + s.id, 'Rename')}${b('del:' + s.id, 'Delete')}</div>
          ${ok ? '' : '<p class="note">The mesh has other points now, so this shape is left aside: Edit makes it again from the mesh.</p>'}</div>`;
      }
      return h + `<div class="acts">${b('new', '+ New shape', 'A copy of the mesh as it is, to move into another shape')}</div>`;
    },
    click(btn) {
      const a = btn.dataset.shape; if (!a) return false;
      const P = SceneEd.selected; if (!P) return true;
      const [what, id] = a.split(':'), s = P.shapes?.find(x => x.id === id);
      if (what === 'new') { const s2 = add(P); SceneEd.record?.(); status(`${s2.name} added: Edit it to move its points`); }
      else if (what === 'edit' && s) { edit(P, s); status(`Editing ${s.name}: move its points, then Done`); }
      else if (what === 'done') { const r = finish(P); if (r === 'kept') status('Shape kept'); }
      else if (what === 'cancel') { finish(P, false); status('Shape left as it was'); }
      else if (what === 'del' && s) { remove(P, s); Mesh.changed(P); status(`${s.name} deleted`); }
      else if (what === 'name' && s) { UI.prompt('Name this shape', s.name, 'Rename').then(v => { if (v) { s.name = String(v).slice(0, 40); SceneEd.record?.(); SceneEd.refreshUI(); } }); return true; }
      SceneEd.refreshUI(); return true;
    },
  });

  if (typeof LIVE !== 'undefined') LIVE.ops.shape_keys = a => {
    const list = SceneEd.layer?.p.objects || S.model?.p.objects || [], byName = (xs, n) => { for (const x of xs || []) { if (x.name === n || String(x.id) === String(n)) return x; const c = byName(x.children, n); if (c) return c; } return null; };
    const P = a?.part != null ? byName(list, a.part) : SceneEd.selected;
    if (!P) throw new Error(a?.part != null ? `No shape ${JSON.stringify(a.part)} in the 3D view` : 'Pick a shape in the 3D view first (or give part)');
    if (!Mesh.shaped(P)) throw new Error(`${P.name || P.type} is not a shape (a camera, light, person or model from a file stays what it is)`);
    if (P.shapeEdit) finish(P);
    const named = n => { const s = (P.shapes || []).find(x => x.name === n || x.id === n); if (!s) throw new Error(`No shape key ${JSON.stringify(n)} on ${P.name || 'this shape'}${P.shapes?.length ? ': ' + P.shapes.map(x => x.name).join(', ') : ''}`); return s; };
    if (a.add != null) { if (typeof a.add !== 'string' || !a.add.trim()) throw new Error('add: the new shape\'s name'); if (P.shapes?.some(x => x.name === a.add)) throw new Error(`There is already a shape key called ${a.add}`); add(P, a.add.trim().slice(0, 40)); }
    if (a.move) {
      const s = named(a.move.shape), pts = a.move.points, by = a.move.by;
      if (!Array.isArray(by) || by.length !== 3 || !by.every(Number.isFinite)) throw new Error('move.by: [x, y, z] in metres');
      const n = P.mesh.v.length / 3; if (!fits(P, s)) s.v = P.mesh.v.slice();
      const idx = pts === 'all' ? [...Array(n).keys()] : Array.isArray(pts) ? pts : null;
      if (!idx || !idx.every(i => Number.isInteger(i) && i >= 0 && i < n)) throw new Error(`move.points: point numbers from 0 to ${n - 1}, or "all"`);
      for (const i of idx) for (let k = 0; k < 3; k++) s.v[i * 3 + k] = r4(s.v[i * 3 + k] + by[k]);
    }
    if (a.amounts) for (const [n, v] of Object.entries(a.amounts)) { const s = named(n); if (!(+v >= -2 && +v <= 3)) throw new Error('an amount is -2 to 3 (0 none, 1 all of the shape)'); P['sk_' + s.id] = +v; }
    if (a.key) {
      const s = named(a.key.shape), t = +a.key.at, v = a.key.value != null ? +a.key.value : +(P['sk_' + s.id] ?? 0);
      if (!(t >= 0)) throw new Error('key.at: seconds into the shot'); if (!(v >= -2 && v <= 3)) throw new Error('key.value: -2 to 3');
      P.keys ||= {}; const ks = (P.keys['sk_' + s.id] ||= []), at = ks.findIndex(x => Math.abs(x.t - t) < .005);
      if (at >= 0) ks.splice(at, 1); ks.push({ t: Math.round(t * 1000) / 1000, v, ease: 'easeInOut' }); ks.sort((p, q) => p.t - q.t);
    }
    if (a.remove != null) remove(P, named(a.remove));
    Mesh.changed(P); SceneEd.refreshUI?.();
    const shapes = (P.shapes || []).map(s => ({ name: s.name, amount: +(P['sk_' + s.id] ?? 0), keyed: P.keys?.['sk_' + s.id]?.length || 0, fits: fits(P, s), moved: fits(P, s) ? movedCount(P, s) : null }));
    return { ok: true, message: `${P.name || 'Shape'}: ${shapes.length} shape key${shapes.length === 1 ? '' : 's'}`, points: P.mesh.v.length / 3, shapes };
  };
  return { on: true, blended, add, edit, finish, remove };
})();
