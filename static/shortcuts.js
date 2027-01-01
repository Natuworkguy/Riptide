// ---------- your own keyboard shortcuts ----------
// Keyboard shortcuts (the ? key, or Settings > Learning) lists every command with its keys, and any of them can be
// changed: click a command's keys and press the new ones, or + to give it another. Keys another command already uses
// ask first and then move over. Your keys are kept on this computer; Save to a file and Load from a file carry them to
// another computer or round a team, so everyone cuts with the same hands.
const Shortcuts = (() => {
  const STORE = 'riptide.keys';
  const DEF = new Map(), done = new WeakSet();     // each command's keys as the app ships them; commands already set up
  let mine = {};
  try { mine = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { mine = {}; }
  const idOf = c => `${c.group}/${c.label}`;
  // a command's keys can be changed when every key it shows really runs it (a few tools read their keys themselves)
  const editable = c => !!c.run && c.keys.every(k => BINDINGS.get(k) === c);
  const okKey = k => typeof k === 'string' && k.length > 0 && k.length < 40 && k !== 'escape';
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(mine)); } catch { /* full or off: kept for this session */ } };
  const same = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);
  // take KEY off whatever other command has it, keeping that command's change too
  function free(k, c) {
    const o = BINDINGS.get(k); if (!o || o === c) return null;
    BINDINGS.delete(k); o.keys = o.keys.filter(x => x !== k); remember(o); return o;
  }
  function remember(c) { if (!DEF.has(c)) return; if (same(c.keys, DEF.get(c))) delete mine[idOf(c)]; else mine[idOf(c)] = c.keys.slice(); }
  function setKeys(c, keys) {
    for (const k of c.keys) if (BINDINGS.get(k) === c) BINDINGS.delete(k);
    const moved = keys.map(k => free(k, c)).filter(Boolean);
    c.keys = [...new Set(keys)]; for (const k of c.keys) BINDINGS.set(k, c);
    remember(c); save(); return moved;
  }
  // set up commands not seen yet: note their own keys, then put on any you changed
  function setup() {
    const fresh = COMMANDS.filter(c => !done.has(c));
    for (const c of fresh) { done.add(c); DEF.set(c, c.keys.slice()); c.canEdit = editable(c); }
    applyMine(fresh);
  }
  // put your keys on LIST's commands: first their own keys come off, then yours go on, taken from any other command
  function applyMine(list) {
    const changed = list.filter(c => c.canEdit).map(c => [c, Array.isArray(mine[idOf(c)]) ? mine[idOf(c)].filter(okKey) : null]).filter(([, v]) => v);
    for (const [c] of changed) { for (const k of c.keys) if (BINDINGS.get(k) === c) BINDINGS.delete(k); c.keys = []; }
    for (const [c, v] of changed) { for (const k of v) { const o = BINDINGS.get(k); if (o && o !== c) { BINDINGS.delete(k); o.keys = o.keys.filter(x => x !== k); } } c.keys = v.slice(); for (const k of v) BINDINGS.set(k, c); }
  }
  function resetAll() {
    setup(); mine = {}; save();
    for (const c of COMMANDS) if (c.canEdit) for (const k of c.keys) if (BINDINGS.get(k) === c) BINDINGS.delete(k);
    for (const c of COMMANDS) if (c.canEdit) { c.keys = DEF.get(c).slice(); for (const k of c.keys) BINDINGS.set(k, c); }
  }
  const exportText = () => JSON.stringify({ riptide_keys: 1, keys: mine }, null, 2);
  function importText(text) {
    let d; try { d = JSON.parse(text); } catch { throw new Error('that file is not a shortcuts file'); }
    const keys = d?.keys; if (d?.riptide_keys !== 1 || !keys || typeof keys !== 'object') throw new Error('that file is not a shortcuts file');
    const clean = {}; for (const [id, v] of Object.entries(keys)) if (Array.isArray(v) && v.length < 8) clean[id] = v.filter(okKey);
    resetAll(); mine = clean; save(); applyMine(COMMANDS);
    return Object.keys(clean).length;
  }

  // ----- the sheet -----
  let w = null, grab = null;  // grab: { c, i } while waiting for keys (i: which key; c.keys.length to add one)
  function open() {
    if (w?.isConnected) return close();
    setup();
    w = document.createElement('div'); w.className = 'modal-wrap cheat';
    w.innerHTML = `<div class="modal sheet"><div class="sheethead"><h3>Keyboard shortcuts</h3><span class="scount"></span></div>
      <div class="scbar"><input class="scfind" placeholder="Find a command or a key" spellcheck="false"><button class="tb small" data-sc="save">Save to a file</button><button class="tb small" data-sc="load">Load from a file</button><button class="tb small" data-sc="reset">Reset all</button></div>
      <p class="scnote">Click a command's keys and press new ones; + gives it another. They are kept on this computer.</p><div class="sheetcols"></div></div>`;
    w.onclick = e => { if (e.target === w) close(); };
    document.body.appendChild(w); draw();
    const find = w.querySelector('.scfind'); find.oninput = () => draw();
    w.addEventListener('click', onClick);
    addEventListener('keydown', onKey, true);
  }
  function close() { grab = null; w?.remove(); w = null; removeEventListener('keydown', onKey, true); }
  const words = k => kbdHTML(k).replace(/<[^>]+>/g, ' ').toLowerCase(), pretty = k => kbdHTML(k).replace(/<\/kbd><kbd>/g, '+').replace(/<[^>]+>/g, '');
  function draw() {
    if (!w) return;
    const q = w.querySelector('.scfind').value.trim().toLowerCase(), groups = {};
    for (const c of COMMANDS) if (c.run && (!q || `${c.group} ${c.label} ${c.keys.join(' ')} ${c.keys.map(words).join(' ')}`.toLowerCase().includes(q))) (groups[c.group] ||= []).push(c);
    const n = Object.values(groups).reduce((s, cs) => s + cs.length, 0), changed = Object.keys(mine).length;
    w.querySelector('.scount').textContent = `${n} commands${changed ? ` · ${changed} changed` : ''}`;
    const row = c => {
      const idx = COMMANDS.indexOf(c), dif = DEF.has(c) && !same(c.keys, DEF.get(c));
      if (!c.canEdit) return `<div class="sc"><span>${esc(c.label)}</span><span class="keys" title="Set by its own tool">${c.keys.slice(0, 2).map(kbdHTML).join('<i>or</i>')}</span></div>`;
      const chip = (k, i) => grab?.c === c && grab.i === i ? `<button class="kchip on" data-grab="${idx}" data-i="${i}">${grab.ask ? `${kbdHTML(grab.ask.k)} <em>is ${esc(grab.ask.o.label)}: press again to move it</em>` : 'Press keys…'}</button>`
        : `<button class="kchip" data-grab="${idx}" data-i="${i}" title="Click, then press the new keys">${kbdHTML(k)}</button>`;
      const add = grab?.c === c && grab.i === c.keys.length;
      const extra = grab?.c === c ? `${grab.i < c.keys.length ? `<button class="kx" data-drop="${idx}" data-i="${grab.i}">Remove</button>` : ''}<button class="kx" data-stop>Cancel</button>`
        : `${c.keys.length < 3 ? `<button class="kplus" data-grab="${idx}" data-i="${c.keys.length}" title="Give it ${c.keys.length ? 'other' : ''} keys">+</button>` : ''}${dif ? `<button class="kx" data-undo="${idx}" title="Back to ${DEF.get(c).length ? DEF.get(c).map(pretty).join(' or ') : 'no keys'}">Reset</button>` : ''}`;
      return `<div class="sc${dif ? ' dif' : ''}"><span>${esc(c.label)}</span><span class="keys">${c.keys.map(chip).join('<i>or</i>')}${add ? `${c.keys.length ? '<i>or</i>' : ''}${chip('', c.keys.length)}` : ''}${extra}</span></div>`;
    };
    w.querySelector('.sheetcols').innerHTML = Object.entries(groups).map(([g, cs]) => `<section><h4>${esc(g)}</h4>${cs.map(row).join('')}</section>`).join('') || '<p class="scnote">No command matches.</p>';
  }
  function onClick(e) {
    const t = e.target.closest('button'); if (!t || !w.contains(t)) return;
    if (t.dataset.grab != null) { grab = { c: COMMANDS[+t.dataset.grab], i: +t.dataset.i }; return draw(); }
    if (t.dataset.stop != null) { grab = null; return draw(); }
    if (t.dataset.drop != null) { const c = COMMANDS[+t.dataset.drop]; setKeys(c, c.keys.filter((_, i) => i !== +t.dataset.i)); grab = null; status(`${c.label}: ${c.keys.length ? 'one shortcut fewer' : 'no shortcut now'}`); return draw(); }
    if (t.dataset.undo != null) { const c = COMMANDS[+t.dataset.undo], moved = setKeys(c, DEF.get(c)); status(`${c.label}: back to its own keys${moved.length ? `, taken back from ${moved.map(o => o.label).join(', ')}` : ''}`); return draw(); }
    const sc = t.dataset.sc;
    if (sc === 'reset') { resetAll(); grab = null; status('Every shortcut is back to how it came'); return draw(); }
    if (sc === 'save') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportText()], { type: 'application/json' })); a.download = 'riptide-shortcuts.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return status(`Saved ${Object.keys(mine).length} changed shortcuts`); }
    if (sc === 'load') { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; try { const n = importText(await f.text()); status(`Loaded ${n} shortcuts`); draw(); } catch (err) { UI.alert(err.message); } }; inp.click(); }
  }
  function onKey(e) {
    if (!w?.isConnected) return close();
    if (!grab) {
      if (e.target === w.querySelector('.scfind')) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } return; }
      if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
      return;
    }
    e.preventDefault(); e.stopImmediatePropagation();
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn'].includes(e.key)) return;
    if (e.key === 'Escape') { grab = null; return draw(); }
    const k = comboOf(e), c = grab.c, o = BINDINGS.get(k);
    if (c.keys.includes(k) && c.keys.indexOf(k) !== grab.i) { grab = null; return draw(); }
    // keys another command uses: say whose, and move them over on a second press of the same keys
    if (o && o !== c && grab.ask?.k !== k) { grab.ask = { k, o }; return draw(); }
    const keys = c.keys.slice(); keys[grab.i] = k;
    const moved = setKeys(c, keys); grab = null; draw();
    status(`${c.label}: ${pretty(k)}${moved.length ? `, taken from ${moved[0].label}` : ''}`);
  }
  setup();
  // the ? key, the Mac menu and Settings all open this sheet now
  cheatSheet = open;    // eslint-disable-line no-global-assign
  return { open, setKeys, resetAll, exportText, importText, setup, get mine() { return { ...mine }; }, defaults: c => DEF.get(c) };
})();
