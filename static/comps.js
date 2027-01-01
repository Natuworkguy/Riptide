// Layer comps: save how a design looks now (which layers show, where they sit, their opacity, blend and layer
// styles) under a name, and switch between the saved looks in one step: a hero with and without its badge, a
// layout in two arrangements, a light and a busy version for a client to choose from. Each comp keeps only what was
// ticked when it was saved. Layers added later keep their own look; ones since deleted are passed over. Every comp
// can be saved out as a picture, all at once. Agents use layer_comps.
const Comps = (() => {
  const LOOK = () => ['opacity', 'blend', ...(typeof Styles !== 'undefined' ? Styles.KEYS : [])];
  const list = () => (S.comps ||= []);
  const r2 = v => typeof v === 'number' ? Math.round(v * 100) / 100 : v;
  const deep = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  // one layer as the comp sees it
  function take(L, what) {
    const q = {};
    if (what.show) q.hidden = !!L.hidden;
    if (what.place) { q.x = r2(L.p.x); q.y = r2(L.p.y); if (L.keys.x?.length) q.kx = deep(L.keys.x); if (L.keys.y?.length) q.ky = deep(L.keys.y); }
    if (what.look) { q.look = {}; for (const k of LOOK()) if (L.p[k] !== undefined) q.look[k] = deep(L.p[k]); }
    return q;
  }
  const norm = w => ({ show: w?.show !== false, place: w?.place !== false, look: w?.look !== false });
  function save(name, what) {
    name = String(name || '').trim() || `Comp ${list().length + 1}`;
    if (list().some(c => c.name === name)) throw new Error(`There is already a comp called ${name}`);
    const w = norm(what), c = { id: 'comp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, what: w, layers: {} };
    for (const L of S.layers) c.layers[L.id] = take(L, w);
    list().push(c); S.comp = c.id; return c;
  }
  function update(c) { for (const L of S.layers) c.layers[L.id] = take(L, c.what); S.comp = c.id; return c; }
  function apply(c) {
    let n = 0;
    for (const L of S.layers) {
      const q = c.layers[L.id]; if (!q) continue; n++;
      if (q.hidden !== undefined) L.hidden = q.hidden;
      if (q.x !== undefined) { if (q.kx) L.keys.x = deep(q.kx); else { delete L.keys.x; L.p.x = q.x; } if (q.ky) L.keys.y = deep(q.ky); else { delete L.keys.y; L.p.y = q.y; } }
      if (q.look) for (const k of LOOK()) { if (k in q.look) L.p[k] = deep(q.look[k]); else if (L.p[k] !== undefined && k !== 'opacity' && k !== 'blend') delete L.p[k]; }
    }
    S.comp = c.id; return n;
  }
  const find = v => list().find(c => c.id === v || c.name === v);
  function remove(c) { S.comps = list().filter(x => x !== c); if (S.comp === c.id) S.comp = null; }
  // which comp the design matches now (none once something was changed)
  function current() { const c = find(S.comp); if (!c) return null; for (const L of S.layers) { const q = c.layers[L.id]; if (q && JSON.stringify(take(L, c.what)) !== JSON.stringify(q)) return null; } return c; }
  // each comp drawn as a picture at the playhead, the design put back as it was after
  async function pictures(ids) {
    const was = snapshot(), out = [];
    try { for (const c of ids ? ids.map(find).filter(Boolean) : list()) { apply(c); const cv2 = document.createElement('canvas'); cv2.width = S.w; cv2.height = S.h; renderScene(cv2.getContext('2d'), time, 1);
      out.push({ name: c.name, png: await new Promise(r => cv2.toBlob(r, 'image/png')) }); } }
    finally { S = fromSnapshot(was); refresh(true); }
    return out;
  }
  const safe = s => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'comp';
  async function saveAll() {
    if (!list().length) return status('Save a comp first');
    const ps = await pictures(); const parts = await Promise.all(ps.map(async (p, i) => [`${String(i + 1).padStart(2, '0')} ${safe(p.name)}.png`, new Uint8Array(await p.png.arrayBuffer())]));
    save1(new Blob([Cad.zip(parts)], { type: 'application/zip' }), 'Layer comps.zip'); status(`Saved ${ps.length} comp picture${ps.length > 1 ? 's' : ''}`);
  }

  // ----- the window: comps to apply, update, rename, delete; a new one from now -----
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const draw = () => {
      const now = current();
      w.innerHTML = `<div class="modal comps"><h3>Layer comps</h3><p>Saved looks of this design to switch between. A comp keeps which layers show, where they sit and their look, as ticked when saved.</p>
        <div class="comps-list">${list().length ? list().map(c => `<div class="comps-row${now === c ? ' on' : ''}" data-id="${c.id}"><span class="comps-name"></span><span class="comps-what">${[c.what.show && 'shown', c.what.place && 'place', c.what.look && 'look'].filter(Boolean).join(' · ')}</span>
          <button class="btn" data-a="apply">Apply</button><button class="btn" data-a="update" title="Keep the design as it is now in this comp">Update</button><button class="btn" data-a="rename">Rename</button><button class="btn" data-a="delete">Delete</button></div>`).join('') : '<p class="comps-none">No comps yet.</p>'}</div>
        <div class="comps-new"><input class="mfield" placeholder="Name for a new comp" spellcheck="false"><label><input type="checkbox" data-w="show" checked> Shown</label><label><input type="checkbox" data-w="place" checked> Place</label><label><input type="checkbox" data-w="look" checked> Look</label><button class="btn" data-a="new">Save the design as it is now</button></div>
        <div class="mbtns"><button class="btn" data-a="all"${list().length ? '' : ' disabled'}>Save each as a picture</button><button class="btn primary" data-a="close">Done</button></div></div>`;
      w.querySelectorAll('.comps-row').forEach(r => { r.querySelector('.comps-name').textContent = find(r.dataset.id)?.name || ''; });
    };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('click', async e => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, c = find(b.closest('.comps-row')?.dataset.id);
      try {
        if (a === 'close') return w.remove();
        if (a === 'all') return saveAll();
        if (a === 'new') { const what = {}; w.querySelectorAll('[data-w]').forEach(i => { what[i.dataset.w] = i.checked; }); if (!what.show && !what.place && !what.look) throw new Error('Tick at least one of Shown, Place and Look'); const n = save(w.querySelector('.comps-new .mfield').value, what); commit(); status(`Saved the comp ${n.name}`); }
        else if (a === 'apply') { apply(c); commit(); refresh(); status(`Comp ${c.name}`); }
        else if (a === 'update') { update(c); commit(); status(`Updated ${c.name}`); }
        else if (a === 'rename') { const n = await UI.prompt('Rename the comp', c.name, 'Rename'); if (n && n.trim() && n.trim() !== c.name) { if (find(n.trim())) throw new Error(`There is already a comp called ${n.trim()}`); c.name = n.trim(); commit(); } }
        else if (a === 'delete') { remove(c); commit(); }
        draw();
      } catch (er) { UI.alert('Layer comps', er.message); }
    });
  }
  const step = d => { const L = list(); if (!L.length) return status('No layer comps yet'); const i = L.indexOf(find(S.comp)), c = L[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + L.length) % L.length]; apply(c); commit(); refresh(); status(`Comp ${c.name}`); };
  COMMANDS.push({ group: 'Design', label: 'Layer comps: saved looks of the design…', keys: [], run: open });
  COMMANDS.push({ group: 'Design', label: 'Next layer comp', keys: [], run: () => step(1) });
  COMMANDS.push({ group: 'Design', label: 'Previous layer comp', keys: [], run: () => step(-1) });

  // ----- for agents -----
  LIVE.ops.layer_comps = async a => {
    const act = a.action || 'list', c = a.name != null ? find(a.name) : null;
    const info = x => ({ name: x.name, keeps: Object.entries(x.what).filter(([, v]) => v).map(([k]) => k), layers: Object.keys(x.layers).length });
    if (act === 'list') return { ok: true, comps: list().map(info), current: current()?.name || null };
    if (act === 'save') { const n = save(a.name, { show: a.shown, place: a.place, look: a.look }); commit(); return { ok: true, message: `saved the comp ${n.name}`, comp: info(n) }; }
    if (!['apply', 'update', 'delete', 'rename', 'pictures'].includes(act)) throw new Error('action is list, save, apply, update, rename, delete or pictures');
    if (act === 'pictures') { const ps = await pictures(a.name != null ? [].concat(a.name) : null); return { ok: true, pictures: await Promise.all(ps.map(async p => ({ name: p.name, png: await new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(p.png); }) }))) }; }
    if (!c) throw new Error(a.name == null ? 'Give the comp\'s name' : `No comp called ${a.name}; there are ${list().map(x => x.name).join(', ') || 'none'}`);
    if (act === 'apply') { const n = apply(c); commit(); refresh(); return { ok: true, message: `applied ${c.name} to ${n} layers` }; }
    if (act === 'update') { update(c); commit(); return { ok: true, message: `${c.name} now keeps the design as it is` }; }
    if (act === 'rename') { const n = String(a.to || '').trim(); if (!n) throw new Error('to: the new name'); if (find(n)) throw new Error(`There is already a comp called ${n}`); c.name = n; commit(); return { ok: true, message: `renamed to ${n}` }; }
    remove(c); commit(); return { ok: true, message: `deleted ${c.name}` };
  };
  return { save, update, apply, remove, find, current, pictures, open, list };
})();
