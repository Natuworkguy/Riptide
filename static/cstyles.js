// Character styles: a name for the look of some words (bold, italic, a colour, a font, a size, underline,
// strike-through, raised or lowered, a highlight, letter spacing), as in a layout or word-processing app, kept with the
// project and used on words in any text layer. While editing a text (double-click), the Aa button over the box
// gives the project's character styles for the selected letters, No character style, and New from these letters,
// which names the look those letters have. Edit: Character styles… lists them, to change one (every word that
// uses it changes, on every page), rename one or delete one (its words keep their look). A style sets only what it
// names, so words in a style can still be made bold by hand. Agents use character_styles.
const CharStyles = (() => {
  Pages.SHARED.add('cstyles');
  if (!Marks.KEYS.includes('cs')) Marks.KEYS.push('cs');
  const LOOK = Marks.KEYS.filter(k => k !== 'cs');
  const all = () => (S.cstyles ||= []);
  const find = n => all().find(s => s.name === n);
  const clean = look => { const o = {}; for (const k of LOOK) if (look?.[k] != null && look[k] !== '' && look[k] !== false) o[k] = k === 'weight' || k === 'size' || k === 'track' ? +look[k] : look[k]; return o; };
  // every text layer, on every page
  const texts = () => (typeof Pages !== 'undefined' ? Pages.list() : [{ data: null }]).flatMap(p => (p.data ? p.data.layers || [] : S.layers)).filter(L => L.type === 'text');
  const baseOf = (L, k) => k === 'weight' ? +L.p.weight || 400 : k === 'italic' ? !!L.p.italic : k === 'fill' ? L.p.fill : k === 'font' ? L.p.font : k === 'size' ? +L.p.size : null;

  // the style on letters a..b of L: what it names, and its name on them
  function put(L, a, b, name) {
    const S0 = find(name); if (!S0) throw new Error(`No character style ${name}`);
    for (const [k, v] of Object.entries(S0.look)) Marks.apply(L, a, b, k, v, baseOf(L, k));
    Marks.apply(L, a, b, 'cs', name, null); return true;
  }
  // no style on a..b: its name off, and what it set back to the layer's own
  function off(L, a, b) {
    const per = Marks.letters(L.p.marks, String(L.p.text).length); const names = new Set(per.slice(a, b).map(st => st?.cs).filter(Boolean));
    for (const n of names) { const S0 = find(n); if (S0) for (const k of Object.keys(S0.look)) Marks.apply(L, a, b, k, null, null); }
    Marks.apply(L, a, b, 'cs', null, null); return names.size > 0;
  }
  // what the letters a..b of L look like, as a style
  function lookOf(L, a, b) {
    const per = Marks.letters(L.p.marks, String(L.p.text).length).slice(a, b).filter(Boolean), first = per[0] || {}, out = {};
    for (const k of LOOK) if (first[k] != null && per.every(st => JSON.stringify(st[k]) === JSON.stringify(first[k]))) out[k] = first[k];
    return out;
  }
  // a style changed: every word in it takes the new look; what it no longer names goes back to the layer's own
  function define(name, look, was = null) {
    name = String(name || '').trim(); if (!/^.{1,40}$/.test(name)) throw new Error('A character style name is 1 to 40 characters');
    const L0 = clean(look), old = find(was ?? name);
    if (was != null && was !== name && find(name)) throw new Error(`There is already a character style called ${name}`);
    if (old) { const before = old.look; old.name = name; old.look = L0;
      for (const L of texts()) if ((L.p.marks || []).some(m => m.cs === (was ?? name))) {
        L.p.marks = L.p.marks.map(m => { if (m.cs !== (was ?? name)) return m; const n = { ...m, cs: name };
          for (const k of Object.keys(before)) if (!(k in L0)) delete n[k];
          for (const [k, v] of Object.entries(L0)) { if (JSON.stringify(v) === JSON.stringify(baseOf(L, k))) delete n[k]; else n[k] = v; }
          return n; });
        L.p.marks = Marks.stretches(Marks.letters(L.p.marks, String(L.p.text).length)); }
      return old; }
    const S1 = { name, look: L0 }; all().push(S1); return S1;
  }
  function remove(name) {
    const i = all().findIndex(s => s.name === name); if (i < 0) return false; all().splice(i, 1);
    for (const L of texts()) if ((L.p.marks || []).some(m => m.cs === name)) { L.p.marks = L.p.marks.map(m => { if (m.cs !== name) return m; const n = { ...m }; delete n.cs; return n; });
      L.p.marks = Marks.stretches(Marks.letters(L.p.marks, String(L.p.text).length)); if (!L.p.marks.length) delete L.p.marks; }
    return true;
  }
  const uses = name => texts().reduce((n, L) => n + (L.p.marks || []).filter(m => m.cs === name).length, 0);
  const words = look => [look.weight != null ? (look.weight >= 600 ? 'bold' : look.weight <= 300 ? 'light' : 'regular') : '', look.italic ? 'italic' : '', look.fill || '', look.font || '', look.size ? `${look.size} px` : '',
    look.underline ? 'underlined' : '', look.strike ? 'struck through' : '', look.pos === 'sup' ? 'raised' : look.pos === 'sub' ? 'lowered' : '', look.highlight ? `on ${look.highlight}` : '', look.track ? `${look.track} px apart` : ''].filter(Boolean).join(', ') || 'as the text';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const css = look => [look.weight ? `font-weight:${look.weight}` : '', look.italic ? 'font-style:italic' : '', look.fill ? `color:${look.fill}` : '', look.underline || look.strike ? `text-decoration:${look.underline ? 'underline' : ''} ${look.strike ? 'line-through' : ''}` : '', look.highlight ? `background:${look.highlight}` : ''].filter(Boolean).join(';');

  // ----- in the edit bar -----
  function barItem(L, ta, changed) {
    const wrap = document.createElement('span'); wrap.className = 'textbar-cstyles';
    const draw = () => { wrap.innerHTML = `<button type="button" data-c="open" title="Character styles for the selected letters">Aa</button><span class="textbar-menu" hidden>${all().map(s => `<button type="button" data-c="use" data-n="${esc(s.name)}" style="${esc(css(s.look))}">${esc(s.name)}</button>`).join('')}<button type="button" data-c="none">No character style</button><button type="button" data-c="new">New from these letters…</button></span>`; };
    draw();
    wrap.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
    wrap.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); const menu = wrap.querySelector('.textbar-menu');
      if (b.dataset.c === 'open') { draw(); wrap.querySelector('.textbar-menu').hidden = false; return; }
      const a = Math.min(ta.selectionStart, ta.selectionEnd), z = Math.max(ta.selectionStart, ta.selectionEnd); menu.hidden = true;
      if (b.dataset.c === 'use' && a < z) { put(L, a, z, b.dataset.n); changed(); }
      else if (b.dataset.c === 'none' && a < z) { off(L, a, z); changed(); }
      else if (b.dataset.c === 'new' && a < z) { const look = lookOf(L, a, z); const n = await UI.prompt('Name the character style', `Style ${all().length + 1}`, 'Make'); if (!n) return;
        try { define(n, look); put(L, a, z, n.trim()); changed(); status(`${n.trim()}: ${words(clean(look))}`); } catch (err) { UI.alert('Character styles', err.message); }
        ta.focus(); ta.setSelectionRange(a, z); }
      else status('Select some letters first'); });
    return wrap;
  }
  (window.TEXT_BAR_ITEMS ||= []).push(barItem);

  // ----- the window -----
  const WEIGHT_CHOICES = [['', 'As the text'], ['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold'], ['800', 'Extra bold'], ['900', 'Black']];
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap'; let pick = 0;
    const draw = () => {
      const st = all()[pick];
      w.innerHTML = `<div class="modal cstyles"><h3>Character styles</h3>
        ${all().length ? `<ul class="cs-list">${all().map((s, i) => `<li class="${i === pick ? 'on' : ''}" data-i="${i}"><span class="cs-name" style="${esc(css(s.look))}">${esc(s.name)}</span><span class="cs-say">${esc(words(s.look))} · ${uses(s.name)} in use</span></li>`).join('')}</ul>` : '<p>No character styles yet. While editing a text, select some letters and use Aa, New from these letters.</p>'}
        ${st ? `<div class="cs-edit">
          <label><span>Name</span><input class="mfield" data-k="name" value="${esc(st.name)}" maxlength="40"></label>
          <label><span>Weight</span><select class="mfield" data-k="weight">${WEIGHT_CHOICES.map(([v, t]) => `<option value="${v}" ${String(st.look.weight ?? '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label><span>Colour</span><input class="mfield" data-k="fill" value="${esc(st.look.fill || '')}" placeholder="as the text"></label>
          <label><span>Font</span><input class="mfield" data-k="font" value="${esc(st.look.font || '')}" placeholder="as the text"></label>
          <label><span>Size px</span><input class="mfield" data-k="size" type="number" min="4" value="${esc(st.look.size ?? '')}" placeholder="as the text"></label>
          <label><span>Highlight</span><input class="mfield" data-k="highlight" value="${esc(st.look.highlight || '')}" placeholder="none"></label>
          <div class="cs-flags">${[['italic', 'Italic'], ['underline', 'Underline'], ['strike', 'Strike through']].map(([k, t]) => `<label><input type="checkbox" data-k="${k}" ${st.look[k] ? 'checked' : ''}> ${t}</label>`).join('')}</div>
        </div>` : ''}
        <div class="mbtns">${st ? '<button class="btn" data-a="delete">Delete</button>' : ''}<button class="btn primary" data-a="close">Done</button></div></div>`;
    };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('click', async e => {
      const li = e.target.closest('[data-i]'); if (li) { pick = +li.dataset.i; draw(); return; }
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'close') return w.remove();
      if (b.dataset.a === 'delete') { const st = all()[pick]; w.remove(); if (await UI.dialog({ title: `Delete ${st.name}?`, body: 'Its words keep the look they have now, with no style.', ok: 'Delete' })) { remove(st.name); commit(); refresh(); } open(); }
    });
    w.addEventListener('change', e => {
      const k = e.target.dataset.k, st = all()[pick]; if (!k || !st) return;
      const look = { ...st.look }; let name = st.name;
      if (k === 'name') name = e.target.value.trim() || st.name;
      else if (e.target.type === 'checkbox') { if (e.target.checked) look[k] = true; else delete look[k]; }
      else if (e.target.value === '') delete look[k]; else look[k] = k === 'weight' || k === 'size' ? +e.target.value : e.target.value;
      try { define(name, look, st.name); commit(); refresh(); } catch (err) { UI.alert('Character styles', err.message); } draw();
    });
  }
  COMMANDS.push({ group: 'Edit', label: 'Character styles…', keys: [], run: open });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    character_styles: a => {
      a ||= {};
      if (a.delete) { if (!remove(a.delete)) throw new Error(`No character style ${a.delete}`); commit(); refresh(); return { ok: true, message: `deleted ${a.delete}; its words keep their look` }; }
      if (a.name && a.look) { const was = a.rename_from ?? null; const st = define(a.name, a.look, was); commit(); refresh(); return { ok: true, message: `${st.name}: ${words(st.look)}`, uses: uses(st.name) }; }
      if (a.apply || a.clear) {
        const L = S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer); if (!L || L.type !== 'text') throw new Error(`No text layer ${a.layer}`);
        const t = String(L.p.text); let ranges = [];
        if (a.from != null && a.to != null) ranges = [[+a.from, +a.to]];
        else if (a.words) { const w = String(a.words); let i = t.indexOf(w); while (i >= 0) { ranges.push([i, i + w.length]); if (!a.every) break; i = t.indexOf(w, i + w.length); } }
        else ranges = [[0, t.length]];
        if (!ranges.length) throw new Error(`"${a.words}" is not in ${L.name}`);
        for (const [x, y] of ranges) a.clear ? off(L, x, y) : put(L, x, y, a.apply);
        commit(); refresh(); return { ok: true, message: `${a.clear ? 'took the style off' : a.apply + ' on'} ${ranges.length} stretch${ranges.length > 1 ? 'es' : ''} of ${L.name}` };
      }
      return { ok: true, styles: all().map(s => ({ name: s.name, look: s.look, says: words(s.look), in_use: uses(s.name) })) };
    },
  });
  return { all, define, remove, put, off, lookOf, uses, open, words };
})();
