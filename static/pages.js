// Pages: several timelines or designs in one project, like an editor's sequences or a design file's pages. Each page
// has its own layers, size, length, background, sound tracks and markers; the media, sounds, fonts, colour constants,
// text styles and LUTs are the project's, shared by every page. The page being worked on lives in S as a project
// always has; the others wait in S.pages with their own part of S kept aside, so the rest of the editor is unchanged.
// Exports, the agent's edits and undo all work on the page that is open; switching is a step undo can take back.
const Pages = (() => {
  const SHARED = new Set(['assets', 'sounds', 'fonts', 'vars', 'vmodes', 'vmodeVals', 'vmode', 'tstyles', 'luts', 'pages', 'page', 'mode']);
  const own = () => Object.keys(S).filter(k => !SHARED.has(k));
  function ensure() { if (!S.pages?.length) { S.pages = [{ id: 'p1', name: 'Page 1', data: null }]; S.page = 'p1'; } if (!S.pages.some(p => p.id === S.page)) S.page = S.pages[0].id; }
  const list = () => S.pages?.length ? S.pages : [{ id: 'p1', name: 'Page 1', data: null }];
  const current = () => list().find(p => p.id === S.page) || list()[0];
  const find = q => { const s = String(q ?? '').trim(); return list().find(p => p.id === s) || list().find(p => p.name === s) || list().find(p => p.name.toLowerCase() === s.toLowerCase()) || (/^\d+$/.test(s) ? list()[+s - 1] : null) || null; };
  const layersOf = p => p.data ? p.data.layers || [] : S.layers;
  // one more than the biggest layer id on any page, so a new layer's id is never one another page uses
  const maxId = () => Math.max(0, ...list().flatMap(p => layersOf(p).map(L => +L.id || 0)));
  function pack() { const d = {}; for (const k of own()) { d[k] = S[k]; delete S[k]; } return d; }
  function unpack(d) {
    Object.assign(S, JSON.parse(JSON.stringify(d || {})));
    S.layers ||= []; S.layers.forEach(L => { L.p = { ...DEFAULTS, ...L.p }; L.keys ||= {}; });
    S.markers ||= []; S.audioTracks ||= []; S.w ||= 1080; S.h ||= 1080; S.dur ||= 5; S.bg ||= '#ffffff';
  }
  const nameOk = n => /^.{1,40}$/.test(n) && !/[<>]/.test(n);
  function freshName(base = 'Page') { const taken = new Set(list().map(p => p.name)); for (let i = list().length + 1; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`; }
  const newPid = () => {
    // An older damaged file can already have a missing page reference. Never
    // let a newly created, unrelated page silently adopt that old placement.
    const taken = new Set(list().map(p => p.id));
    for (const p of list()) for (const L of layersOf(p)) if (L.type === 'page' && L.p?.pageId) taken.add(L.p.pageId);
    for (let i = 1; ; i++) if (!taken.has('p' + i)) return 'p' + i;
  };
  function afterSwitch(quiet) {
    uid = Math.max(uid, maxId() + 1); sel = null; selKey = null; selKeys = []; selClip = null; time = Math.max(0, Math.min(time, S.dur));
    if (quiet) return;
    refresh(true); if (S.mode === 'model' && typeof Modeler !== 'undefined') Modeler.relink?.();
  }
  // QUIET: the switch is part of a bigger change, which makes the one step in the history
  function open(q, quiet = false) {
    ensure(); const to = find(q); if (!to) throw new Error(`No page ${JSON.stringify(q)}. Pages: ${list().map(p => p.name).join(', ')}`);
    if (to.id === S.page) return to;
    const from = current(); from.data = pack(); unpack(to.data); to.data = null; S.page = to.id;
    afterSwitch(quiet); return to;
  }
  // a new page, empty (the same size, length and background as this one) or a copy of this one; it opens
  function add(o = {}) {
    ensure(); const name = String(o.name || '').trim() || freshName(o.copy ? `${current().name} copy` : 'Page');
    if (!nameOk(name)) throw new Error('A page name is 1 to 40 characters'); if (list().some(p => p.name === name)) throw new Error(`There is already a page called ${name}`);
    const data = o.copy ? JSON.parse(JSON.stringify(Object.fromEntries(own().map(k => [k, S[k]]))))
      : { w: +o.width > 0 ? Math.round(+o.width) : S.w, h: +o.height > 0 ? Math.round(+o.height) : S.h, dur: +o.duration > 0 ? +o.duration : S.dur, bg: o.background || S.bg, layers: [], audioTracks: [], markers: [] };
    if (o.copy) { if (+o.width > 0) data.w = Math.round(+o.width); if (+o.height > 0) data.h = Math.round(+o.height); }
    const pg = { id: newPid(), name, data }; S.pages.splice(S.pages.indexOf(current()) + 1, 0, pg);
    open(pg.id); return pg;
  }
  function rename(q, to) {
    ensure(); const pg = find(q); if (!pg) throw new Error(`No page ${JSON.stringify(q)}`); to = String(to || '').trim();
    if (!nameOk(to)) throw new Error('A page name is 1 to 40 characters'); if (list().some(p => p !== pg && p.name === to)) throw new Error(`There is already a page called ${to}`);
    pg.name = to; refresh(); return pg;
  }
  const references = pg => list().filter(p => p.id !== pg.id).map(p => ({p, layers:layersOf(p).filter(L => L.type === 'page' && L.p?.pageId === pg.id)})).filter(r => r.layers.length);
  function remove(q, cascade = false) {
    if (list().length < 2) throw new Error('A project keeps at least one page');
    ensure(); const pg = find(q); if (!pg) throw new Error(`No page ${JSON.stringify(q)}`);
    const used = references(pg), n = used.reduce((sum,r)=>sum+r.layers.length,0);
    // Programmatic deletion must not silently remove unrelated layers from
    // other timelines. The editor has an explicit confirmation for this case.
    if(n && !cascade) throw new Error(`${pg.name} is placed in ${used.length} other page${used.length===1?'':'s'}. Remove its ${n} placement${n===1?'':'s'} first, or confirm deletion in the editor.`);
    if (pg.id === S.page) { const i = S.pages.indexOf(pg), next = S.pages[i + 1] || S.pages[i - 1]; open(next.id, true); }
    for(const {p} of used) {
      const d=p.data||S;d.layers=(d.layers||[]).filter(L=>!(L.type==='page'&&L.p?.pageId===pg.id));
    }
    S.pages = S.pages.filter(p => p !== pg); refresh(true); if (S.mode === 'model' && typeof Modeler !== 'undefined') Modeler.relink?.(); return pg;
  }
  // copies of layers (a group with everything in it) on another page, each with a new id; what they follow or are
  // linked to on this page comes along only if it is copied too
  function copyTo(ids, q) {
    ensure(); const pg = find(q); if (!pg) throw new Error(`No page ${JSON.stringify(q)}`); if (pg.id === S.page) throw new Error('Pick another page');
    const pick = new Set(); const addL = L => { if (!L || pick.has(L)) return; pick.add(L); for (const K of S.layers) if (K.parent === L.id) addL(K); };
    for (const id of ids) addL(S.layers.find(L => L.id === id));
    if (!pick.size) throw new Error('Select the layers to copy first');
    if (typeof Nest !== 'undefined') for(const L of pick) if(L.type==='page'&&L.p?.pageId)Nest.validatePlacement(L.p.pageId,pg.id);
    const map = new Map(); let next = Math.max(uid, maxId() + 1);
    for (const L of pick) map.set(L.id, next++); uid = next;
    const out = [...pick].sort((a, b) => S.layers.indexOf(a) - S.layers.indexOf(b)).map(L => {
      const C = JSON.parse(JSON.stringify(L)); C.id = map.get(L.id);
      if (C.parent != null) { if (map.has(C.parent)) C.parent = map.get(C.parent); else delete C.parent; }
      for (const k of ['link', 'follow']) if (C.p[k] != null && C.p[k] !== '') { if (map.has(+C.p[k])) C.p[k] = map.get(+C.p[k]); else C.p[k] = typeof DEFAULTS[k] !== 'undefined' ? DEFAULTS[k] : null; }
      return C;
    });
    pg.data.layers = [...(pg.data.layers || []), ...out];
    // a picture or a clip that reaches past the page's end makes it longer, as dropping it there would
    const end = Math.max(0, ...out.map(C => C.out ?? 0)); if (end > (pg.data.dur || 0)) pg.data.dur = end;
    refresh(); return { page: pg, copied: out.map(C => C.id) };
  }

  // ----- the page button over the layer list -----
  const head = document.querySelector('#layers .ph');
  const btn = document.createElement('button'); btn.className = 'selectbtn pagebtn'; btn.id = 'pagebtn'; btn.title = 'Pages: other timelines or designs in this project';
  if (head) head.appendChild(btn);
  // Video editors call separate timelines sequences; keep saved page names,
  // IDs and agent commands unchanged for existing projects.
  const inVideo = () => (S.mode || 'video') === 'video';
  const noun = () => inVideo() ? 'sequence' : 'page';
  const displayName = p => inVideo() ? p.name.replace(/^Page (\d+)$/, 'Sequence $1') : p.name;
  function paint() {
    btn.title = inVideo() ? 'Switch or create a sequence (a separate timeline in this project)' : 'Pages: other designs in this project';
    btn.setAttribute('aria-label', `Current ${noun()}: ${displayName(current())}`);
    btn.innerHTML = `<span>${esc(displayName(current()))}</span>${ICON.chev}`;
  }
  const render0 = renderLayers; renderLayers = function (...a) { const r = render0.apply(this, a); paint(); return r; };
  const ask = (q, d, ok) => UI.prompt(q, d, ok);
  btn.addEventListener('click', e => {
    e.stopPropagation(); const cur = current(), others = list().filter(p => p.id !== cur.id), chosen = selLayers();
    UI.menu(btn, [
      ...list().map(p => ({ value: 'open:' + p.id, label: esc(displayName(p)), group: inVideo() ? 'Sequences' : 'Pages', hint: `${(p.data?.w ?? S.w)}×${(p.data?.h ?? S.h)}` })),
      { value: 'new', label: `New ${noun()}`, group: 'This project' },
      { value: 'dup', label: `Duplicate ${esc(displayName(cur))}`, group: 'This project' },
      { value: 'rename', label: `Rename ${esc(displayName(cur))}…`, group: 'This project' },
      ...(others.length ? [{ value: 'delete', label: `Delete ${esc(displayName(cur))}`, group: 'This project' }] : []),
      ...(chosen.length && others.length ? others.map(p => ({ value: 'copy:' + p.id, label: `Copy the selected layers to ${esc(displayName(p))}`, group: 'Selected layers' })) : []),
      ...(typeof Nest !== 'undefined' ? others.filter(p=>Nest.canPlace(p.id)).map(p => ({ value: 'place:' + p.id, label: `Place ${esc(displayName(p))} here`, group: `Into this ${noun()}`, hint: 'as a layer' })) : []),
    ], 'open:' + cur.id, async v => {
      try {
        if (v.startsWith('open:')) { const p = open(v.slice(5)); status(`${p.name} is open`); }
        else if (v === 'new') { const p = add(inVideo() ? { name: freshName('Sequence') } : {}); status(`${displayName(p)}: a new ${noun()} the same size as the last`); }
        else if (v === 'dup') { const p = add({ copy: true }); status(`${p.name}: a copy of ${cur.name}`); }
        else if (v === 'rename') { const n = await ask(`Rename the ${noun()}`, displayName(cur), 'Rename'); if (n) { rename(cur.id, n); status(`Renamed to ${n.trim()}`); } }
        else if (v === 'delete') {
          const owner=S, revision=contentRevision, used=references(cur), n=used.reduce((sum,r)=>sum+r.layers.length,0);
          if(n && !await UI.dialog({title:`Delete this ${noun()}?`,body:`${n} placed layer${n===1?'':'s'} in ${used.length} other ${noun()}${used.length===1?'':'s'} will also be deleted. Undo brings all of them back.`,ok:'Delete'}))return;
          if(S!==owner||contentRevision!==revision||!list().includes(cur))return status('The project changed. Delete the sequence again to confirm.');
          remove(cur.id,!!n);status(`Deleted ${cur.name} (undo brings it back)`);
        }
        else if (v.startsWith('place:')) { const L = Nest.place(v.slice(6)); status(`${L.name} is placed at the playhead`); }
        else if (v.startsWith('copy:')) { const r = copyTo(chosen.map(L => L.id), v.slice(5)); status(`Copied ${r.copied.length} layer${r.copied.length > 1 ? 's' : ''} to ${r.page.name}`); }
      } catch (err) { status(err.message); }
    });
  });
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('File', 'New page', '', () => { try { const p = add(); status(`${p.name}: a new page`); } catch (e) { status(e.message); } });
  addCmd('File', 'Next page', 'mod+alt+pagedown', () => { const L = list(), i = L.indexOf(current()); if (L.length > 1) { const p = open(L[(i + 1) % L.length].id); status(`${p.name} is open`); } });
  addCmd('File', 'Previous page', 'mod+alt+pageup', () => { const L = list(), i = L.indexOf(current()); if (L.length > 1) { const p = open(L[(i - 1 + L.length) % L.length].id); status(`${p.name} is open`); } });
  paint();

  // ----- agents -----
  const info = () => list().map(p => { const d = p.data || S; return { id: p.id, name: p.name, open: p.id === current().id, width: d.w, height: d.h, duration: d.dur, layers: (d.layers || []).length }; });
  Object.assign(LIVE.ops, {
    pages: async a => {
      const act = a.action || 'list';
      if (act === 'list') return { ok: true, message: `${list().length} page${list().length > 1 ? 's' : ''}; ${current().name} is open`, pages: info() };
      if (act === 'open') { const p = open(a.page); return { ok: true, message: `${p.name} is open`, pages: info() }; }
      if (act === 'add' || act === 'duplicate') { const p = add({ name: a.name, width: a.width, height: a.height, duration: a.duration, background: a.background, copy: act === 'duplicate' }); return { ok: true, message: `made ${p.name} and opened it`, pages: info() }; }
      if (act === 'rename') { const p = rename(a.page ?? S.page, a.name); return { ok: true, message: `renamed to ${p.name}`, pages: info() }; }
      if (act === 'delete') { const p = remove(a.page ?? S.page); return { ok: true, message: `deleted ${p.name}`, pages: info() }; }
      if (act === 'copy_layers') {
        const ids = (a.layers || []).map(x => (S.layers.find(L => L.id === +x) || S.layers.find(L => L.name === x) || (() => { throw new Error(`No layer ${JSON.stringify(x)} on this page`); })()).id);
        const r = copyTo(ids, a.page); return { ok: true, message: `copied ${r.copied.length} layers to ${r.page.name}`, ids: r.copied, pages: info() };
      }
      throw new Error('action is list, open, add, duplicate, rename, delete or copy_layers');
    },
  });
  return { list, current, open, add, rename, remove, copyTo, maxId, info, SHARED };
})();
