// Bins: the Media panel kept in order, as an editor's bins are. Make bins (Interviews, B-roll, Music, Logos) and move
// pictures, clips, sounds and models into them from their right-click menu; the bin button over the media shows one
// bin, everything, or only one kind (videos, pictures, sounds, 3D models), and the search box keeps those whose name
// has the words typed. Bins belong to the project, so every page sees the same ones. Agents use media_bins.
const Bins = (() => {
  Pages.SHARED.add('bins');
  let view = 'all', query = '';                       // what the panel shows: all, a bin's id, none, or kind:...
  const KINDS = [['kind:video', 'Videos'], ['kind:picture', 'Pictures'], ['kind:sound', 'Sounds'], ['kind:model', '3D models']];
  const list = () => (S.bins ||= []);
  const find = q => { const s = String(q ?? '').trim(); return list().find(b => b.id === s) || list().find(b => b.name === s) || list().find(b => b.name.toLowerCase() === s.toLowerCase()) || null; };
  const kindOf = (it, sound) => sound ? 'sound' : it.kind === 'video' ? 'video' : it.kind === 'model' ? 'model' : 'picture';
  const nameOk = n => /^.{1,40}$/.test(n) && !/[<>]/.test(n);
  const newId = () => { const taken = new Set(list().map(b => b.id)); for (let i = 1; ; i++) if (!taken.has('b' + i)) return 'b' + i; };
  // every item in the panel: [key, the asset or sound, is it a sound]
  const items = () => [...Object.entries(S.sounds || {}).filter(([k]) => SND[k]).map(([k, s]) => ['s:' + k, s, true]),
    ...Object.entries(S.assets || {}).filter(([, a]) => !['hdri', 'material', 'painted'].includes(a.kind)).map(([k, a]) => ['a:' + k, a, false])];
  const itemOf = key => { const [t, k] = [key.slice(0, 1), key.slice(2)]; return t === 's' ? S.sounds?.[k] : S.assets?.[k]; };
  function shows(it, sound) {
    if (view === 'none' && it.bin && find(it.bin)) return false;
    if (view.startsWith('kind:') && kindOf(it, sound) !== view.slice(5)) return false;
    // a smart bin (smartbins.js) shows what its rules match; any other bin what was put in it
    const vb = view !== 'all' && view !== 'none' && !view.startsWith('kind:') ? find(view) : null;
    if (vb?.rule && window.SMART_MATCH) { if (!window.SMART_MATCH(vb.rule, it, sound)) return false; }
    else if (view !== 'all' && view !== 'none' && !view.startsWith('kind:') && it.bin !== view) return false;
    // other filters a module adds (window.MEDIA_FILTERS: each says whether an item shows), and the search over its
    // name and its tags
    if ((window.MEDIA_FILTERS || []).some(f => !f(it, sound))) return false;
    const q = query.trim().toLowerCase(), text = (String(it.name || '') + ' ' + (it.tags || []).join(' ')).toLowerCase(); return !q || q.split(/\s+/).every(w => text.includes(w));
  }
  const label = () => view === 'all' ? 'All media' : view === 'none' ? 'Not in a bin' : view.startsWith('kind:') ? KINDS.find(k => k[0] === view)[1] : find(view)?.name || 'All media';

  // ----- the bar over the media -----
  const box = document.getElementById('assets'), grid = document.getElementById('assetGrid');
  const bar = document.createElement('div'); bar.className = 'binbar';
  bar.innerHTML = `<button class="selectbtn" id="binbtn" title="Bins: show one bin, everything, or one kind"><span></span>${ICON.chev}</button><input id="binsearch" type="search" placeholder="Search media" aria-label="Search media">`;
  if (box && grid) box.insertBefore(bar, grid);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `.binbar{display:flex;gap:6px;align-items:center;margin:0 0 8px}.binbar .selectbtn{flex:1 1 56%;min-width:0}.binbar input{flex:1 1 44%;min-width:0;height:26px;padding:0 8px;border-radius:var(--r);border:1px solid var(--line-2);background:transparent;color:inherit;font:inherit;font-size:11.5px}#assetGrid .asset.binhide{display:none}.binempty{grid-column:1/-1;padding:10px 2px;color:var(--faint);font-size:11.5px}` }));
  const btn = bar.querySelector('#binbtn'), search = bar.querySelector('#binsearch');
  function paint() {
    if (view !== 'all' && view !== 'none' && !view.startsWith('kind:') && !find(view)) view = 'all';
    btn.querySelector('span').textContent = label();
    let shown = 0, total = 0;
    for (const el of grid.querySelectorAll('.asset')) { const key = el.dataset.sound ? 's:' + el.dataset.sound : el.dataset.asset ? 'a:' + el.dataset.asset : null; if (!key) continue;
      const it = itemOf(key); if (!it) continue; total++; const ok = shows(it, key[0] === 's'); el.classList.toggle('binhide', !ok); if (ok) shown++; }
    grid.querySelector('.binempty')?.remove();
    if (total && !shown) grid.insertAdjacentHTML('beforeend', `<div class="binempty">${query ? 'Nothing here matches the search.' : 'Nothing in this bin yet. Right-click media to move it here.'}</div>`);
    const n = document.getElementById('assetCount'); if (n && total) n.textContent = shown === total ? String(total) : `${shown} of ${total}`;
  }
  const render0 = renderAssets; renderAssets = function (...a) { const r = render0.apply(this, a); paint(); return r; };
  search.addEventListener('input', () => { query = search.value; paint(); });
  search.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { search.value = ''; query = ''; paint(); search.blur(); } });
  btn.addEventListener('click', e => {
    e.stopPropagation(); const count = id => { const x = find(id); return items().filter(([, it, snd]) => x?.rule && window.SMART_MATCH ? window.SMART_MATCH(x.rule, it, snd) : it.bin === id).length; }, b = find(view);
    UI.menu(btn, [
      { value: 'all', label: 'All media', group: 'Show', hint: String(items().length) },
      ...list().map(x => ({ value: x.id, label: x.name, group: x.rule ? 'Smart bins' : 'Bins', hint: String(count(x.id)) })),
      ...(list().length ? [{ value: 'none', label: 'Not in a bin', group: 'Bins', hint: String(items().filter(([, it]) => !it.bin || !find(it.bin)).length) }] : []),
      ...KINDS.map(([v, l]) => ({ value: v, label: l, group: 'Kinds' })),
      ...(window.BIN_MENU_ITEMS || []).flatMap(f => f() || []),
      { value: 'new', label: 'New bin…', group: 'Bins in this project' },
      ...(b ? [{ value: 'rename', label: `Rename ${b.name}…`, group: 'Bins in this project' }, { value: 'delete', label: `Delete ${b.name}`, group: 'Bins in this project', hint: 'its media stays' }] : []),
    ], view, async v => {
      try {
        if (v === 'new') { const n = await UI.prompt('New bin', '', 'Make'); if (n) { const x = add(n); view = x.id; status(`${x.name}: right-click media to move it in`); } }
        else if (v === 'rename') { const n = await UI.prompt('Rename the bin', b.name, 'Rename'); if (n) { rename(b.id, n); status(`Renamed to ${n.trim()}`); } }
        else if (v === 'delete') { remove(b.id); view = 'all'; status(`Deleted ${b.name}; its media is back in All media`); }
        else if ((window.BIN_MENU_ITEMS || []).flatMap(f => f() || []).some(x => x.value === v)) (window.BIN_MENU_ITEMS || []).flatMap(f => f() || []).find(x => x.value === v).run();
        else view = v;
        paint();
      } catch (err) { status(err.message); }
    });
  });

  // ----- changes (each one step of undo) -----
  // EXTRA: more of the bin's own (a smart bin's rule), kept in the same step of undo
  function add(name, extra = null) {
    name = String(name || '').trim(); if (!nameOk(name)) throw new Error('A bin name is 1 to 40 characters');
    if (list().some(b => b.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a bin called ${name}`);
    const b = { id: newId(), name, ...(extra || {}) }; list().push(b); refresh(); return b;
  }
  function rename(q, to) {
    const b = find(q); if (!b) throw new Error(`No bin ${JSON.stringify(q)}`); to = String(to || '').trim(); if (!nameOk(to)) throw new Error('A bin name is 1 to 40 characters');
    if (list().some(x => x !== b && x.name.toLowerCase() === to.toLowerCase())) throw new Error(`There is already a bin called ${to}`);
    b.name = to; refresh(); return b;
  }
  function remove(q) {
    const b = find(q); if (!b) throw new Error(`No bin ${JSON.stringify(q)}`);
    for (const [, it] of items()) if (it.bin === b.id) delete it.bin;
    S.bins = list().filter(x => x !== b); refresh(); return b;
  }
  function move(keys, q) {
    const b = q == null || q === '' || q === 'none' ? null : find(q); if (q != null && q !== '' && q !== 'none' && !b) throw new Error(`No bin ${JSON.stringify(q)}`);
    let n = 0; for (const k of keys) { const it = itemOf(k); if (!it) continue; if (b) it.bin = b.id; else delete it.bin; n++; }
    refresh(); paint(); return { bin: b, moved: n };
  }
  // the right-click menu's part: move this to a bin, or a new one
  function menuFor(key) {
    const it = itemOf(key); if (!it) return [];
    return [{ label: 'Move to bin', icon: ICON.folder || ICON.layers || '', sub: [
      ...list().filter(b => b.id !== it.bin && !b.rule).map(b => ({ label: b.name, act: () => { move([key], b.id); status(`${it.name} is in ${b.name}`); } })),
      ...(it.bin && find(it.bin) ? [{ label: 'Out of its bin', act: () => { move([key], null); status(`${it.name} is in no bin`); } }] : []),
      { label: 'New bin…', act: async () => { const n = await UI.prompt('New bin', '', 'Make'); if (!n) return; try { const b = add(n); move([key], b.id); status(`${it.name} is in ${b.name}`); } catch (e) { status(e.message); } } },
    ] }];
  }

  // ----- agents -----
  const keyFor = x => { const s = String(x); if (S.assets?.[s]) return 'a:' + s; if (S.sounds?.[s]) return 's:' + s;
    const hit = items().find(([, it]) => it.name === s) || items().find(([, it]) => String(it.name).toLowerCase() === s.toLowerCase()); if (hit) return hit[0];
    throw new Error(`No media called ${JSON.stringify(x)}`); };
  const info = () => ({ bins: list().map(b => ({ id: b.id, name: b.name, items: items().filter(([, it]) => it.bin === b.id).map(([, it]) => it.name) })), loose: items().filter(([, it]) => !it.bin || !find(it.bin)).map(([, it]) => it.name) });
  Object.assign(LIVE.ops, {
    media_bins: async a => {
      const act = a.action || 'list';
      if (act === 'list') return { ok: true, message: `${list().length} bin${list().length === 1 ? '' : 's'}`, ...info() };
      if (act === 'add') { const b = add(a.name); if (a.items?.length) move(a.items.map(keyFor), b.id); return { ok: true, message: `made the bin ${b.name}`, ...info() }; }
      if (act === 'rename') { const b = rename(a.bin, a.name); return { ok: true, message: `renamed to ${b.name}`, ...info() }; }
      if (act === 'delete') { const b = remove(a.bin); return { ok: true, message: `deleted ${b.name}; its media is in no bin`, ...info() }; }
      if (act === 'move') { const r = move((a.items || []).map(keyFor), a.bin); return { ok: true, message: `moved ${r.moved} to ${r.bin ? r.bin.name : 'no bin'}`, ...info() }; }
      throw new Error('action is list, add, rename, delete or move');
    },
  });
  paint();
  return { add, rename, remove, move, menuFor, info, paint, items, itemOf, show: v => { view = v; paint(); }, search: q => { query = q; search.value = q; paint(); }, get view() { return view; } };
})();
