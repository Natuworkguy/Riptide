// ---------- History: every step, named for what it changed, to go back to any one; and versions kept in the file ----------
// The undo steps (app.js hist) are whole projects. Each one is named here by what differs from the step before it
// (Added Box, Moved Title, Animated Logo: Opacity, Changed the 3D scene), with when it was made, in a list that opens
// from the clock beside Redo or with Alt+Shift+Z: a click goes to that step, as far back or forward as the steps go.
// A version is a step you name to keep: it is saved inside the project file (with any pictures, sounds and footage it
// needs that the project no longer has) and stays after the undo steps have moved on, so you can go back to it in a
// week. Going back to a version is itself a step, so undo brings you forward again.
const HistoryPanel = (() => {
  const AT = new Map(), NAMED = new Map(), SAID = new Map();   // a step -> when it was made; a step -> a name given to it; a step -> its name, worked out
  let VERS = [];                                                 // { id, name, at, snap } (snap: a step, as hist holds them)
  const _commit = commit;
  commit = function (...a) {
    const r = _commit.apply(this, a), s = hist[hi];
    if (s && !AT.has(s)) AT.set(s, Date.now());
    if (AT.size > 400) { const keep = new Set(hist); for (const k of AT.keys()) if (!keep.has(k)) { AT.delete(k); NAMED.delete(k); SAID.delete(k); } }
    if (open) paint();
    return r;
  };
  const _undo = undoRedo;
  undoRedo = function (...a) { const r = _undo.apply(this, a); if (open) paint(); return r; };

  // ----- what a step changed, in words -----
  const lab = k => (typeof LABEL !== 'undefined' && LABEL[k]) || k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
  const nm = L => L?.name || (L?.type ? L.type[0].toUpperCase() + L.type.slice(1) : 'a layer');
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  const diffKeys = (a = {}, b = {}) => { const out = []; for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) if (!same(a?.[k], b?.[k])) out.push(k); return out; };
  const list = (xs, n = 3) => xs.length <= n ? xs.join(', ') : xs.slice(0, n).join(', ') + ` and ${xs.length - n} more`;
  // what changed on one layer: a verb, and words for the detail
  function layerChange(O, L) {
    const top = diffKeys(O, L).filter(k => k !== 'p' && k !== 'keys'), P = diffKeys(O.p, L.p), K = diffKeys(O.keys, L.keys);
    if (top.length === 1 && top[0] === 'name' && !P.length && !K.length) return { verb: 'Renamed', words: `Renamed ${nm(O)} to ${nm(L)}` };
    if (top.length === 1 && top[0] === 'hidden' && !P.length && !K.length) return { verb: L.hidden ? 'Hid' : 'Showed', words: `${L.hidden ? 'Hid' : 'Showed'} ${nm(L)}` };
    if (top.length === 1 && top[0] === 'locked' && !P.length && !K.length) return { verb: L.locked ? 'Locked' : 'Unlocked', words: `${L.locked ? 'Locked' : 'Unlocked'} ${nm(L)}` };
    if (top.some(k => k === 'in' || k === 'out' || k === 'start' || k === 'end') && !P.length && !K.length) return { verb: 'Trimmed', words: `Trimmed ${nm(L)}` };
    if (K.length && !P.length && !top.length) return { verb: 'Animated', words: `Animated ${nm(L)}: ${list(K.map(lab))}` };
    if (!P.length && !K.length) return { verb: 'Changed', words: `Changed ${nm(L)}` };
    const only = set => P.every(k => set.includes(k));
    if (P.includes('objects')) return { verb: 'Changed', words: scene3d(O.p.objects, L.p.objects) };
    if (only(['x', 'y'])) return { verb: 'Moved', words: `Moved ${nm(L)}` };
    if (only(['x', 'y', 'w', 'h', 'scale', 'sx', 'sy', 'size'])) return { verb: 'Resized', words: `Resized ${nm(L)}` };
    if (only(['rotation', 'x', 'y'])) return { verb: 'Turned', words: `Turned ${nm(L)}` };
    if (P.includes('text') || P.includes('retype')) return { verb: 'Edited', words: `Edited the text of ${nm(L)}` };
    if (only(['pathd', 'points', 'pts', 'vb', 'x', 'y', 'w', 'h'])) return { verb: 'Reshaped', words: `Reshaped ${nm(L)}` };
    if (P.some(k => k === 'paint' || k === 'pixels' || k === 'src')) return { verb: 'Painted', words: `Painted on ${nm(L)}` };
    const shown = P.filter(k => !['x', 'y'].includes(k) || P.length <= 2);
    return { verb: 'Changed', words: `Changed ${nm(L)}: ${list(shown.map(lab))}${K.length ? ' (animated)' : ''}` };
  }
  // the 3D view's props, by id, the same way
  function scene3d(a = [], b = []) {
    const flat = (xs, out = new Map()) => { for (const x of xs || []) { out.set(String(x.id), x); flat(x.children, out); } return out; };
    const A = flat(a), B = flat(b), add = [...B.keys()].filter(k => !A.has(k)), del = [...A.keys()].filter(k => !B.has(k)), pn = x => x?.name || x?.type || 'a prop';
    if (add.length && !del.length) return `3D view: added ${add.length === 1 ? pn(B.get(add[0])) : add.length + ' props'}`;
    if (del.length && !add.length) return `3D view: deleted ${del.length === 1 ? pn(A.get(del[0])) : del.length + ' props'}`;
    if (add.length || del.length) return `3D view: replaced ${del.length === 1 ? pn(A.get(del[0])) : del.length + ' props'}`;
    const ch = [...B.keys()].filter(k => !same({ ...A.get(k), children: undefined }, { ...B.get(k), children: undefined }));
    if (!ch.length) return 'Changed the 3D view';
    const keys = new Set(ch.flatMap(k => diffKeys(A.get(k), B.get(k)).filter(x => x !== 'children'))), who = ch.length === 1 ? pn(B.get(ch[0])) : ch.length + ' props';
    if ([...keys].every(k => k === 'at')) return `3D view: moved ${who}`;
    if ([...keys].every(k => k === 'turn')) return `3D view: turned ${who}`;
    if ([...keys].every(k => k === 'scale')) return `3D view: resized ${who}`;
    if (keys.has('mesh')) return `3D view: reshaped ${who}`;
    return `3D view: changed ${who}`;
  }
  function describe(A, B) {
    if (!A) return 'Opened';
    const la = new Map((A.layers || []).map(L => [L.id, L])), lb = new Map((B.layers || []).map(L => [L.id, L]));
    const added = (B.layers || []).filter(L => !la.has(L.id)), gone = (A.layers || []).filter(L => !lb.has(L.id));
    if (added.length && !gone.length) return added.length === 1 ? `Added ${nm(added[0])}` : `Added ${added.length} layers`;
    if (gone.length && !added.length) return gone.length === 1 ? `Deleted ${nm(gone[0])}` : `Deleted ${gone.length} layers`;
    if (added.length && gone.length) return added.length === 1 && gone.length > 1 ? `Combined ${gone.length} layers into ${nm(added[0])}` : `Replaced ${gone.length === 1 ? nm(gone[0]) : gone.length + ' layers'}`;
    const changed = []; for (const L of B.layers || []) { const O = la.get(L.id); if (!same(O, L)) changed.push(layerChange(O, L)); }
    if (changed.length === 1) return changed[0].words;
    if (changed.length > 1) { const v = new Set(changed.map(c => c.verb)); return `${v.size === 1 ? [...v][0] : 'Changed'} ${changed.length} layers`; }
    if (!same((A.layers || []).map(L => L.id), (B.layers || []).map(L => L.id))) return 'Reordered the layers';
    // the rest of the project
    if (!same(A.audioTracks, B.audioTracks)) {
      const ca = new Map((A.audioTracks || []).flatMap(T => T.clips).map(c => [c.id, c])), cb = new Map((B.audioTracks || []).flatMap(T => T.clips).map(c => [c.id, c]));
      const sn = c => B.sounds?.[c?.sound]?.name || A.sounds?.[c?.sound]?.name || 'a sound';
      const add = [...cb.keys()].filter(k => !ca.has(k)), del = [...ca.keys()].filter(k => !cb.has(k));
      if (add.length === 1 && !del.length) return `Added the sound ${sn(cb.get(add[0]))}`;
      if (del.length === 1 && !add.length) return `Deleted the sound ${sn(ca.get(del[0]))}`;
      if (add.length || del.length) return 'Edited the sound';
      const ch = [...cb.keys()].filter(k => !same(ca.get(k), cb.get(k)));
      if (ch.length === 1) return `Edited the sound ${sn(cb.get(ch[0]))}`;
      return (A.audioTracks || []).length !== (B.audioTracks || []).length ? 'Changed the sound tracks' : 'Edited the sound';
    }
    if (!same(A.comments, B.comments)) {
      const ca = new Map((A.comments || []).map(c => [c.id, c])), cb = new Map((B.comments || []).map(c => [c.id, c]));
      const add = [...cb.values()].find(c => !ca.has(c.id)), del = [...ca.values()].find(c => !cb.has(c.id));
      if (add) return `Comment ${add.n}: ${add.text.length > 40 ? add.text.slice(0, 40) + '…' : add.text}`;
      if (del) return `Deleted comment ${del.n}`;
      const ch = [...cb.values()].find(c => !same(ca.get(c.id), c));
      if (ch) { const o = ca.get(ch.id); return o.done !== ch.done ? `${ch.done ? 'Resolved' : 'Opened again'} comment ${ch.n}` : (ch.replies || []).length > (o.replies || []).length ? `Replied to comment ${ch.n}` : `Changed comment ${ch.n}`; }
    }
    const top = diffKeys(A, B).filter(k => !['layers', 'audioTracks', 'mode'].includes(k));
    const say = { w: 'Resized the frame', h: 'Resized the frame', dur: 'Changed the length', bg: 'Changed the background', markers: 'Changed the markers', guides: 'Moved the guides', mix: 'Changed the mix', assets: 'Changed the media', sounds: 'Changed the media', fonts: 'Added a font', fps: 'Changed the frame rate', vars: 'Changed the variables' };
    if (top.length) return say[top[0]] || `Changed ${lab(top[0]).toLowerCase()}`;
    return 'Edit';
  }
  // a step's name: one given to it, or what it changed from the step before
  function nameOf(i) {
    const s = hist[i]; if (NAMED.has(s)) return NAMED.get(s);
    const prev = hist[i - 1], c = SAID.get(s); if (c && c.prev === prev) return c.name;
    let name; try { name = i === 0 ? 'Where this session began' : describe(fromJSON(prev), fromJSON(s)); } catch { name = 'Edit'; }
    SAID.set(s, { prev, name }); return name;
  }
  const fromJSON = s => s ? JSON.parse(s) : null;

  // ----- versions -----
  const marks = s => { const out = new Set(); for (const m of s.matchAll(/\uE000([^"]+)"/g)) out.add(m[1]); return out; };
  // a guide's demo is a sandbox: a version is of your own project, so it leaves the demo first
  const outOfDemo = () => { if (typeof Guides !== 'undefined' && Guides.inDemo) Guides.leave(false); };
  function saveVersion(name) {
    outOfDemo(); commit();
    const snap = hist[hi] || snapshot(), at = Date.now();
    name = String(name || '').trim() || `Version ${VERS.length + 1}`;
    const v = { id: 'v' + at.toString(36) + Math.random().toString(36).slice(2, 5), name, at, snap };
    VERS.unshift(v); NAMED.set(snap, NAMED.get(snap) || `Saved as ${name}`); setDirty(true); if (open) paint(); return v;
  }
  function restore(v) {
    outOfDemo(); const mode = S.mode, P = fromSnapshot(v.snap);
    for (const s of Object.keys(P.sounds || {})) if (!SND[s]) console.warn('A sound in this version is not here any more', s);
    S = P; S.mode = mode; uid = Math.max(uid, 0, ...S.layers.map(l => l.id)) + 1;
    if (typeof Fonts !== 'undefined' && S.fonts) Fonts.adopt(S.fonts);
    if (!cur()) sel = null; selKey = null; selKeys = []; if (typeof selClip !== 'undefined') selClip = null;
    if (typeof assetSig !== 'undefined') assetSig = '';
    refresh(true, false); commit(); NAMED.set(hist[hi], `Back to ${v.name}`);
    if (mode === 'model' && typeof Modeler !== 'undefined') Modeler.relink();
    status(`Back to ${v.name}, as it was ${when(v.at)}. Undo brings you forward again.`); if (open) paint();
  }
  function removeVersion(v) { VERS = VERS.filter(x => x !== v); setDirty(true); if (open) paint(); }
  // for the file (pictures as data, footage as data) or for this window's keeping (footage as it is): what the versions need
  // that the project itself does not hold
  function capture(forFile) {
    if (!VERS.length) return null;
    const now = snapshot(), have = marks(now), files = {}, sounds = {}, captured = new Map();
    // Snapshot version metadata and the Blob references before encoding a single
    // file. The user can continue editing or remove a version without altering
    // the set that this save is writing.
    const list = VERS.map(({ id, name, at, snap }) => ({ id, name, at, snap }));
    for (const v of list) {
      for (const k of marks(v.snap)) if (!have.has(k) && BIG.has(k)) files[k] = BIG.get(k);
      let P; try { P = JSON.parse(v.snap); } catch { continue; }
      for (const [sid, snd] of Object.entries(P.sounds || {})) if (!S.sounds?.[sid]) {
        if (snd.video && P.assets?.[snd.video]) continue;
        const source = soundSourceForFile(sid, snd);
        if (source) {
          // Browser recovery keeps original footage as a Blob; Split.follow
          // supplies its audio when the version is restored. In a portable
          // project file, sound data must be embedded beside the version.
          if (!forFile && snd.video && typeof source !== 'string') captured.set(snd.video, source);
          else sounds[sid] = source;
        } else if (forFile) throw new Error(`The sound “${snd.name || 'Audio'}” in version “${v.name}” is unavailable. Recover the sound or remove that version before saving.`);
      }
      for (const [id, a] of Object.entries(P.assets || {})) if (a.kind === 'video' && !S.assets?.[id]) {
        const source = VLOAD[id]?.src || VBLOB[id];
        if (source) captured.set(id, source);
        else if (forFile) throw new Error(`The footage “${a.name || 'Video'}” in version “${v.name}” is unavailable. Recover the footage or remove that version before saving.`);
      }
    }
    return { list, files, sounds, captured };
  }
  async function pack(forFile, version = capture(forFile)) {
    if (!version) return null;
    const { list, files, sounds: soundSources, captured } = version, videos = {}, sounds = {};
    // Keep conversion sequential so a file with long footage in several
    // named versions does not run several large FileReaders concurrently.
    for (const [id, source] of captured) videos[id] = forFile && typeof source !== 'string' ? await readURL(source) : source;
    for (const [id, source] of Object.entries(soundSources)) sounds[id] = forFile && typeof source !== 'string' ? await readURL(source) : source;
    return { list, files, sounds, videos };
  }
  function unpack(d) {
    VERS = []; if (!d || !Array.isArray(d.list)) { if (open) paint(); return; }
    snapshot();   // the project's own pictures, by the names the versions use for them
    for (const [k, x] of Object.entries(d.files || {})) if (typeof x === 'string') BIG.set(k, x);
    for (const [s, x] of Object.entries(d.sounds || {})) if (!SND[s] && typeof x === 'string') SND[s] = x;
    for (const [id, x] of Object.entries(d.videos || {})) if (!VBLOB[id] && !VLOAD[id]) {
      if (x instanceof Blob) { VBLOB[id] = x; VURL[id] = URL.createObjectURL(x); }
      else if (typeof x === 'string') loadVideoSource(id, x);
    }
    VERS = d.list.filter(v => v && typeof v.snap === 'string').map(v => ({ id: String(v.id || 'v' + v.at), name: String(v.name || 'Version'), at: +v.at || 0, snap: v.snap }));
    if (open) paint();
  }

  // ----- the list -----
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function when(t) {
    if (!t) return ''; const s = (Date.now() - t) / 1000;
    if (s < 45) return 'just now'; if (s < 3600) return `${Math.round(s / 60) || 1} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
  }
  let open = null;
  function paint(first = false) {
    if (!open) return; if (!first && !document.body.contains(open)) { open = null; return; }
    const rows = []; for (let i = hist.length - 1; i >= 0; i--) rows.push(`<button class="hrow${i === hi ? ' now' : ''}${i > hi ? ' later' : ''}" data-step="${i}" title="${i > hi ? 'Undone: a click brings it back' : i === hi ? 'Where you are' : 'Go back to this step'}"><span>${esc(nameOf(i))}</span><small>${esc(when(AT.get(hist[i])))}</small></button>`);
    open.innerHTML = `<div class="hhead"><b>History</b><button class="btn" data-hsave>Save a version…</button></div>
      ${VERS.length ? `<div class="hsec">Versions</div><div class="hvers">${VERS.map(v => `<div class="hver"><button class="hrow" data-ver="${esc(v.id)}" title="Go back to this version (undo brings you forward again)"><span>${esc(v.name)}</span><small>${esc(when(v.at))}</small></button><button class="ib" data-vdel="${esc(v.id)}" title="Remove this version">${ICON.trash}</button></div>`).join('')}</div>` : ''}
      <div class="hsec">Steps</div><div class="hlist">${rows.join('')}</div>
      <p class="note">Every change is a step. Going back and then changing something lets the undone steps go; a version stays, in the file.</p>`;
    open.querySelector('.hrow.now')?.scrollIntoView({ block: 'nearest' });
  }
  async function toggle() {
    if (open && document.body.contains(open)) { UI.close(); open = null; return; }
    const n = document.createElement('div'); n.className = 'histpop'; open = n;
    n.addEventListener('click', async e => {
      const st = e.target.closest('[data-step]'), vr = e.target.closest('[data-ver]'), vd = e.target.closest('[data-vdel]');
      if (st) { const i = +st.dataset.step; if (i !== hi) { undoRedo(i - hi); status(i < hi ? `Back to: ${nameOf(i)}` : `Forward to: ${nameOf(i)}`); } }
      else if (vr) { const v = VERS.find(x => x.id === vr.dataset.ver); if (v) restore(v); }
      else if (vd) { const v = VERS.find(x => x.id === vd.dataset.vdel); if (v && await UI.dialog({ title: `Remove ${v.name}?`, body: 'The version goes from this project. The project itself stays as it is.', ok: 'Remove' })) removeVersion(v); }
      else if (e.target.closest('[data-hsave]')) { const name = await UI.prompt('Name this version', `Version ${VERS.length + 1}`, 'Save'); if (name != null) { const v = saveVersion(name); status(`Saved ${v.name}: it stays in the project file`); } }
    });
    paint(true); UI.popover($('#history'), n, () => { open = null; }); n.querySelector('.hrow.now')?.scrollIntoView({ block: 'nearest' });
  }
  $('#history')?.addEventListener('click', toggle);
  setInterval(() => { if (open) paint(); }, 30000);   // "2 min ago" moves on

  const cmd = (label, keys, run) => { const c = { group: 'Edit', label, keys: keys ? [keys] : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  cmd('History…', 'alt+shift+z', toggle);
  cmd('Save a version…', null, async () => { const name = await UI.prompt('Name this version', `Version ${VERS.length + 1}`, 'Save'); if (name != null) { const v = saveVersion(name); status(`Saved ${v.name}: it stays in the project file`); } });

  // agents: the steps, going to one, and versions
  const pick = (a, what) => {
    const q = a?.[what]; if (q == null) throw new Error(`give ${what}: its id or name`);
    const v = VERS.find(x => x.id === String(q)) || VERS.find(x => x.name === String(q)) || VERS.find(x => x.name.toLowerCase().includes(String(q).toLowerCase()));
    if (!v) throw new Error(`No version ${JSON.stringify(q)}${VERS.length ? `: there are ${VERS.map(x => JSON.stringify(x.name)).join(', ')}` : ': none saved yet'}`); return v;
  };
  Object.assign(LIVE.ops, {
    get_history: () => ({ ok: true, current: hi, steps: hist.map((_, i) => ({ step: i, name: nameOf(i), at: AT.get(hist[i]) ? new Date(AT.get(hist[i])).toISOString() : null, undone: i > hi })),
      versions: VERS.map(v => ({ id: v.id, name: v.name, at: new Date(v.at).toISOString() })) }),
    go_to_step: a => {
      const i = Math.round(+a?.step); if (!Number.isFinite(i) || i < 0 || i >= hist.length) throw new Error(`give step: 0 to ${hist.length - 1} (get_history lists them)`);
      if (i !== hi) undoRedo(i - hi); return { ok: true, message: `at step ${i}: ${nameOf(i)}`, current: hi };
    },
    save_version: a => { const v = saveVersion(a?.name); return { ok: true, message: `saved ${v.name}`, id: v.id }; },
    restore_version: a => { const v = pick(a, 'version'); restore(v); return { ok: true, message: `back to ${v.name}; undo brings the project forward again`, current: hi }; },
  });
  return { capture, pack, unpack, saveVersion, restore, restoreList: list => { VERS = list; if (open) paint(); }, versions: () => VERS, nameOf, toggle, describe };
})();
