// ---------- Object styles ----------
// A name for a look shapes share: fill and gradient, line, corners, dashes and ends, layer styles (shadow, glow,
// bevel...), effects and outline. Made from a layer (Object style in its panel > New style from this layer), kept
// with the project in S.ostyles, and taken on by any number of boxes, ovals, shapes, lines, text and pictures. Change
// the style and every layer that uses it changes with it. A layer changed by hand after taking a style shows the
// style's name with a star: the menu then puts it right, or makes the style what the layer now is, for every layer
// that uses it. A layer takes only the parts of a style it has (a line has no corners). Agents use object_styles.
const ObjStyles = (() => {
  const SECTIONS = ['Style', 'Dashes and ends', 'Layer styles', 'Effects', 'Outline', 'Table'];
  // what a shape is rather than how it looks stays its own
  // (a table's words, how many header rows it has, its column widths and its grow-in are what it is, not its look)
  const SKIP = new Set(['points', 'wobble', 'morph', 'seed', 'form', 'sweep', 'opacity', 'tcells', 'thead', 'tcols', 'tgrow']);
  const all = () => S.ostyles || {};
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const copy = v => v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v));
  const lookKeys = (picked = SECTIONS) => [...new Set(GROUPS.filter(([n]) => picked.includes(n)).flatMap(([, l]) => l))].filter(k => !SKIP.has(k));
  // a table's own look (its fills, lines, padding, type) goes with tables only, so a text's font stays its own
  const TABLE_ONLY = new Set((GROUPS.find(g => g[0] === 'Table')?.[1] || []).filter(k => !GROUPS.some(([n, l]) => n !== 'Table' && SECTIONS.includes(n) && l.includes(k))));
  const takes = (L, k) => !!PROPS[L.type]?.includes(k) && !(TABLE_ONLY.has(k) && L.type !== 'table');
  const users = name => S.layers.filter(L => L.p.ostyle === name);
  const changed = L => { const st = all()[L.p.ostyle]; return !!st && st.keys.some(k => takes(L, k) && !same(L.p[k] ?? DEFAULTS[k], st.v[k])); };
  const TYPES = () => Object.keys(PROPS).filter(t => PROPS[t].includes('fill') || PROPS[t].includes('blur'));
  for (const t of TYPES()) if (!PROPS[t].includes('ostyle')) PROPS[t].push('ostyle');
  Object.assign(DEFAULTS, { ostyle: '' }); LABEL.ostyle = 'Object style';
  { const at = GROUPS.findIndex(g => g[0] === 'Style'); GROUPS.splice(at < 0 ? GROUPS.length : at, 0, ['Object style', ['ostyle']]); }

  function put(L, name) { const st = all()[name]; if (!st) return false; for (const k of st.keys) if (takes(L, k)) L.p[k] = copy(st.v[k]); L.p.ostyle = name; return true; }
  // a style made or changed from a layer's look, and every layer that uses it brought in line
  function define(name, L, sections = SECTIONS) {
    const keys = lookKeys(sections).filter(k => takes(L, k)), old = all()[name];
    const v = Object.fromEntries(keys.map(k => [k, copy(L.p[k] ?? DEFAULTS[k])]));
    // a style changed from a line keeps the corners it had from a box
    (S.ostyles ||= {})[name] = old ? { keys: [...new Set([...old.keys, ...keys])], v: { ...old.v, ...v } } : { keys, v };
    for (const X of users(name)) if (X !== L) put(X, name);
    L.p.ostyle = name; return S.ostyles[name];
  }
  function rename(from, to) {
    if (!all()[from] || !to || from === to) return false; if (all()[to]) throw new Error(`There is already an object style called ${to}`);
    S.ostyles[to] = S.ostyles[from]; delete S.ostyles[from]; for (const L of users(from)) L.p.ostyle = to; return true;
  }
  function remove(name) { for (const L of users(name)) L.p.ostyle = ''; delete S.ostyles?.[name]; }
  const freeName = base => { let n = base, i = 2; while (all()[n]) n = `${base} ${i++}`; return n; };
  const picked = L => { const p = selLayers().filter(X => takes(X, 'ostyle')); return p.length ? p : [L]; };
  const say = st => { const v = st.v; return [isColor(v.fill) ? v.fill.toUpperCase() : null, +v.strokeWidth > 0 ? `${v.strokeWidth} px line` : null, +v.radius > 0 ? `${v.radius} px corners` : null, +v.shadow > 0 ? 'shadow' : null].filter(Boolean).join(', ') || `${st.keys.length} settings`; };

  // ----- the panel's row: the style's name (a star when the layer differs from it), or None -----
  (window.PANEL_HTML ||= {}).ostyle = L => {
    const n = L.p.ostyle, st = all()[n];
    return `<div class="row wide" data-row="ostyle"><label>Object style</label><button class="selectbtn" data-ostyle title="${st ? esc(say(st)) : 'Object styles keep a look under one name, for many layers'}"><span>${st ? esc(n) + (changed(L) ? ' *' : '') : 'None'}</span>${ICON.chev}</button></div>`;
  };
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-ostyle]'); if (!b) return; e.stopPropagation(); const L = cur(); if (L) menu(b, L); }, true);
  function menu(anchor, L) {
    const n = L.p.ostyle, st = all()[n], list = Object.entries(all());
    const items = [
      { value: '', label: 'None', group: 'Styles' },
      ...list.map(([k, s]) => ({ value: 'use:' + k, label: k, hint: say(s), group: 'Styles' })),
      { value: '__new', label: 'New style from this layer…', group: 'More' },
      ...(st && changed(L) ? [{ value: '__update', label: `Update ${n} to match this layer`, group: 'More' }, { value: '__reset', label: `Put this layer back to ${n}`, group: 'More' }] : []),
      ...(st ? [{ value: '__rename', label: `Rename ${n}…`, group: 'More' }, { value: '__delete', label: `Delete ${n}`, group: 'More' }] : []),
    ];
    UI.menu(anchor, items, st ? 'use:' + n : '', async v => {
      if (v === '') { for (const X of picked(L)) X.p.ostyle = ''; commit(); refresh(); return status('No object style: the look stays as it is'); }
      if (v.startsWith('use:')) { const name = v.slice(4), ls = picked(L); for (const X of ls) put(X, name); commit(); refresh(); return status(`${ls.length > 1 ? ls.length + ' layers' : L.name}: ${name}`); }
      if (v === '__new') { const name = (await UI.prompt('Name this object style', freeName('Style'), 'Make'))?.trim(); if (!name) return;
        if (all()[name]) return status(`There is already an object style called ${name}`);
        define(name, L); for (const X of picked(L)) put(X, name); commit(); refresh(); return status(`Made the object style ${name}: ${say(all()[name])}`); }
      if (v === '__update') { define(n, L); commit(); refresh(); const k = users(n).length; return status(`${n} now looks like ${L.name}, on ${k} layer${k === 1 ? '' : 's'}`); }
      if (v === '__reset') { put(L, n); commit(); refresh(); return status(`${L.name} is ${n} again`); }
      if (v === '__rename') { const to = (await UI.prompt(`Rename ${n}`, n, 'Rename'))?.trim(); if (!to || to === n) return;
        try { rename(n, to); commit(); refresh(); status(`Renamed ${n} to ${to}`); } catch (e) { status(e.message); } return; }
      if (v === '__delete') { const k = users(n).length; remove(n); commit(); refresh(); return status(`Deleted ${n}; ${k} layer${k === 1 ? '' : 's'} keep${k === 1 ? 's' : ''} its look`); }
    });
  }
  COMMANDS.push({ group: 'Design', label: 'New object style from the picked layer…', keys: [], run: async () => {
    const L = cur(); if (!L || !takes(L, 'ostyle')) return status('Pick a shape, line, text or picture first');
    const name = (await UI.prompt('Name this object style', freeName('Style'), 'Make'))?.trim(); if (!name) return; if (all()[name]) return status(`There is already an object style called ${name}`);
    define(name, L); for (const X of picked(L)) put(X, name); commit(); refresh(); status(`Made the object style ${name}: ${say(all()[name])}`);
  } });

  // ----- for agents -----
  const find = x => S.layers.find(l => String(l.id) === String(x) || l.name === x);
  const out = (n, st) => ({ name: n, settings: Object.fromEntries(st.keys.map(k => [k, st.v[k]])), layers: users(n).map(L => L.name) });
  LIVE.ops.object_styles = a => {
    const act = a?.action || 'list', name = a?.name != null ? String(a.name).trim() : '';
    if (act === 'list') return { ok: true, styles: Object.entries(all()).map(([n, st]) => ({ ...out(n, st), changed_by_hand: users(n).filter(changed).map(L => L.name) })) };
    const layers = [].concat(a?.layers ?? []).map(x => { const L = find(x); if (!L) throw new Error(`No layer ${JSON.stringify(x)}`); if (!takes(L, 'ostyle')) throw new Error(`${L.name} is a ${L.type}: object styles are for shapes, lines, text and pictures`); return L; });
    if (act === 'new' || act === 'update') {
      if (!name) throw new Error('name: what the style is called'); const L = find(a?.from_layer ?? layers[0]?.id); if (!L) throw new Error('from_layer: the layer whose look the style takes');
      if (act === 'new' && all()[name]) throw new Error(`There is already an object style called ${name}`); if (act === 'update' && !all()[name]) throw new Error(`No object style ${JSON.stringify(name)}`);
      const sections = a?.sections ? [].concat(a.sections).map(s => { const hit = SECTIONS.find(x => x.toLowerCase() === String(s).toLowerCase()); if (!hit) throw new Error(`sections are ${SECTIONS.join(', ')}`); return hit; }) : SECTIONS;
      define(name, L, sections); for (const X of layers) put(X, name); commit(); refresh(); return { ok: true, ...out(name, all()[name]) };
    }
    if (act === 'apply') { if (!all()[name]) throw new Error(`No object style ${JSON.stringify(name)}. Styles: ${Object.keys(all()).join(', ') || 'none yet'}`); if (!layers.length) throw new Error('layers: the layers to give the style');
      for (const L of layers) put(L, name); commit(); refresh(); return { ok: true, ...out(name, all()[name]) }; }
    if (act === 'detach') { if (!layers.length) throw new Error('layers: the layers to free from their style'); for (const L of layers) L.p.ostyle = ''; commit(); refresh(); return { ok: true, freed: layers.map(L => L.name) }; }
    if (act === 'rename') { const to = String(a?.to || '').trim(); if (!all()[name]) throw new Error(`No object style ${JSON.stringify(name)}`); if (!to) throw new Error('to: the new name'); rename(name, to); commit(); refresh(); return { ok: true, ...out(to, all()[to]) }; }
    if (act === 'delete') { if (!all()[name]) throw new Error(`No object style ${JSON.stringify(name)}`); const k = users(name).length; remove(name); commit(); refresh(); return { ok: true, deleted: name, layers_kept_look: k }; }
    throw new Error('action is list, new, update, apply, detach, rename or delete');
  };
  return { all, define, put, remove, rename, changed, users, SECTIONS };
})();
