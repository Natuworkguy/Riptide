// Text styles: a name for a set of type settings (font, weight, size, leading, letter and word spacing, italic, case
// and alignment), kept with the project in S.tstyles, that text layers take on by name. Changing a style changes
// every text layer that uses it. A layer changed by hand after taking a style shows the style's name with a star: the
// menu then puts the style right again, or makes the style what the layer now is, for every layer that uses it.
const TextStyles = (() => {
  const KEYS = ['font', 'weight', 'size', 'lineh', 'spacing', 'wordGap', 'italic', 'tcase', 'align'];
  const all = () => S.tstyles || {};
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const pick = p => Object.fromEntries(KEYS.map(k => [k, p[k] ?? DEFAULTS[k]]));
  const users = name => S.layers.filter(L => L.type === 'text' && L.p.tstyle === name);
  const changed = L => { const st = all()[L.p.tstyle]; return !!st && KEYS.some(k => !same(L.p[k], st[k])); };
  const say = st => `${st.font || 'Inter'} ${WEIGHTS.find(w => w[0] == st.weight)?.[1] || st.weight} ${st.size}`;

  function put(L, name) { const st = all()[name]; if (!st) return false; for (const k of KEYS) L.p[k] = st[k]; L.p.tstyle = name; return true; }
  // a style made or changed, and every text layer that uses it brought in line
  function define(name, values) {
    (S.tstyles ||= {})[name] = { ...pick(DEFAULTS), ...(S.tstyles[name] || {}), ...Object.fromEntries(Object.entries(values).filter(([k, v]) => KEYS.includes(k) && v != null)) };
    for (const L of users(name)) put(L, name);
    return S.tstyles[name];
  }
  function rename(from, to) {
    if (!all()[from] || !to || from === to) return false; if (all()[to]) throw new Error(`There is already a style called ${to}`);
    S.tstyles[to] = S.tstyles[from]; delete S.tstyles[from]; for (const L of users(from)) L.p.tstyle = to; return true;
  }
  function remove(name) { for (const L of users(name)) L.p.tstyle = ''; delete S.tstyles?.[name]; }
  const texts = L => { const pickd = selLayers().filter(X => X.type === 'text'); return pickd.length ? pickd : [L]; };
  const freeName = base => { let n = base, i = 2; while (all()[n]) n = `${base} ${i++}`; return n; };

  // the inspector's row: the style's name (a star when the layer differs from it), or None
  function field(L) {
    const n = L.p.tstyle, st = all()[n];
    return `<button class="selectbtn" data-menu="tstyle" title="${st ? esc(say(st)) : 'Text styles keep type settings under one name'}"><span>${st ? esc(n) + (changed(L) ? ' *' : '') : 'None'}</span>${ICON.chev}</button>`;
  }
  function menu(anchor, L) {
    const n = L.p.tstyle, st = all()[n], list = Object.entries(all());
    const items = [
      { value: '', label: 'None', group: 'Styles' },
      ...list.map(([k, s]) => ({ value: 'use:' + k, label: k, hint: say(s), group: 'Styles' })),
      { value: '__new', label: 'New style from this text…', group: 'More' },
      ...(st && changed(L) ? [{ value: '__update', label: `Update ${n} to match this text`, group: 'More' }, { value: '__reset', label: `Put this text back to ${n}`, group: 'More' }] : []),
      ...(st ? [{ value: '__rename', label: `Rename ${n}…`, group: 'More' }, { value: '__delete', label: `Delete ${n}`, group: 'More' }] : []),
    ];
    UI.menu(anchor, items, st ? 'use:' + n : '', async v => {
      if (v === '') { for (const X of texts(L)) X.p.tstyle = ''; refresh(); return status('No text style: the type settings stay as they are'); }
      if (v.startsWith('use:')) { const name = v.slice(4), ls = texts(L); for (const X of ls) put(X, name); refresh(); return status(`${ls.length > 1 ? ls.length + ' text layers' : L.name}: ${name}`); }
      if (v === '__new') {
        const name = (await UI.prompt('Name this text style', freeName(L.p.size >= 72 ? 'Heading' : 'Body'), 'Make'))?.trim(); if (!name) return;
        if (all()[name]) return status(`There is already a style called ${name}`);
        define(name, pick(L.p)); for (const X of texts(L)) put(X, name); refresh(); return status(`Made the text style ${name}: ${say(all()[name])}`);
      }
      if (v === '__update') { const k = users(n).length; define(n, pick(L.p)); refresh(); return status(`${n} is now ${say(all()[n])}, on ${k} text layer${k === 1 ? '' : 's'}`); }
      if (v === '__reset') { put(L, n); refresh(); return status(`${L.name} is ${n} again`); }
      if (v === '__rename') { const to = (await UI.prompt(`Rename ${n}`, n, 'Rename'))?.trim(); if (!to || to === n) return;
        try { rename(n, to); refresh(); status(`Renamed ${n} to ${to}`); } catch (e) { status(e.message); } return; }
      if (v === '__delete') { const k = users(n).length; remove(n); refresh(); return status(`Deleted ${n}; ${k} text layer${k === 1 ? '' : 's'} keep${k === 1 ? 's' : ''} its settings`); }
    });
  }

  // agents
  const find = x => S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x);
  const NAMES = { font: 'font', weight: 'weight', size: 'size', line_height: 'lineh', letter_spacing: 'spacing', word_spacing: 'wordGap', italic: 'italic', case: 'tcase', align: 'align' };
  const outOf = s => Object.fromEntries(Object.entries(NAMES).map(([o, k]) => [o, s[k]]));
  Object.assign(LIVE.ops, {
    set_text_style: a => {
      const name = String(a?.name || '').trim(); if (!name) throw new Error('name: what to call the style');
      const vals = {};
      if (a.from_layer != null) { const L = find(a.from_layer); if (!L || L.type !== 'text') throw new Error(`No text layer ${JSON.stringify(a.from_layer)}`); Object.assign(vals, pick(L.p)); }
      for (const [o, k] of Object.entries(NAMES)) if (a[o] != null) vals[k] = a[o];
      if (vals.align != null && !['left', 'center', 'right', 'justify'].includes(vals.align)) throw new Error('align: left, center, right or justify');
      if (vals.size != null && !(+vals.size > 0)) throw new Error('size: a font size in pixels');
      const fresh = !all()[name], st = define(name, vals);
      if (a.from_layer != null) { const L = find(a.from_layer); if (!L.p.tstyle) L.p.tstyle = name; }
      refresh();
      return { ok: true, message: `${fresh ? 'made' : 'changed'} the text style ${name}: ${say(st)}, on ${users(name).length} text layer(s)`, style: outOf(st) };
    },
    apply_text_style: a => {
      const name = a?.style == null ? '' : String(a.style); if (name && !all()[name]) throw new Error(`No text style ${JSON.stringify(name)}. Styles: ${Object.keys(all()).join(', ') || 'none yet (make one with set_text_style)'}`);
      const ls = [].concat(a?.layers ?? []).map(x => { const L = find(x); if (!L) throw new Error(`No layer ${JSON.stringify(x)}`); if (L.type !== 'text') throw new Error(`${L.name} is not a text layer`); return L; });
      if (!ls.length) throw new Error('layers: the text layers (ids or names) to give the style');
      for (const L of ls) { if (name) put(L, name); else L.p.tstyle = ''; } refresh();
      return { ok: true, message: name ? `${ls.length} text layer(s) now use ${name}` : `${ls.length} text layer(s) no longer use a style` };
    },
    list_text_styles: () => ({ ok: true, styles: Object.entries(all()).map(([n, s]) => ({ name: n, ...outOf(s), layers: users(n).map(L => L.name) })) }),
  });

  return { KEYS, field, menu, define, put, rename, remove, changed, users, all };
})();
