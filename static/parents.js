// Parent frames: one frame's layers shown on other frames, beneath their own, as a book's running heads, page numbers
// and margins come from its parent pages and a deck's logo and footer from its master. Set a frame's Parent (in its
// Frame settings) to another frame on the page, or right-click a frame and pick Use as the parent of every frame. The
// parent's layers then sit at the bottom of each frame that uses it, at the same place from the frame's top left,
// locked, and every change to the parent shows on them all; a {page} field in a parent's footer numbers each frame.
// Unlock one on a frame (or right-click it and pick Change it on this frame only) and it becomes that frame's own.
// Hide the parent frame and the PDF, slides and page numbers skip it, as they skip any hidden frame. They are real
// layers on each frame, so pictures, video, SVG, PDF, decks and Word all have them. Agents use parent_frame.
const ParentFrames = (() => {
  Object.assign(DEFAULTS, { parentFrame: '' });
  Object.assign(LABEL, { parentFrame: 'Parent' });
  if (PROPS.group && !PROPS.group.includes('parentFrame')) PROPS.group.push('parentFrame');
  for (const g of GROUPS) if (g[1].includes('ffill') && !g[1].includes('parentFrame')) g[1].push('parentFrame');
  window.PROP_SHOW = window.PROP_SHOW || {};
  PROP_SHOW.parentFrame = L => isFrame(L);
  const isFrame = L => !!L && L.type === 'group' && !!L.p.frame && L.parent == null;
  const byId = id => S.layers.find(L => String(L.id) === String(id)) || null;
  // the frames a frame can take its layers from: the others on the page that take none themselves
  Object.defineProperty(FRAME_CHOICES, 'parentFrame', { enumerable: false, configurable: true,
    get: () => [['', 'None'], ...S.layers.filter(F => isFrame(F) && F.id !== sel && !F.p.parentFrame && !S.layers.some(K => isFrame(K) && String(K.p.parentFrame) === String(sel) && K.id === F.id)).map(F => [String(F.id), F.name])] });
  const parentOf = F => { const P = isFrame(F) && F.p.parentFrame !== '' && F.p.parentFrame != null ? byId(F.p.parentFrame) : null; return P && isFrame(P) && P !== F && !P.p.parentFrame ? P : null; };
  // everything inside a frame (groups and what is in them), in stacking order
  const inside = G => { const out = new Set(), walk = g => { for (const K of S.layers) if (K.parent === g.id && !out.has(K)) { out.add(K); if (K.type === 'group') walk(K); } }; walk(G); return [...out].sort((a, b) => S.layers.indexOf(a) - S.layers.indexOf(b)); };
  // a frame's top left in the space its layers are placed in
  const corner = F => [(+F.p.ax || +F.p.x || 0) - Math.abs(+F.p.w || 0) / 2, (+F.p.ay || +F.p.y || 0) - Math.abs(+F.p.h || 0) / 2];
  const MOVE = ['x', 'y'];
  const SIG = new Map();

  // ----- keeping the copies -----
  function sync() {
    if (!S.layers?.length) return false;
    let changed = false;
    // a copy that was unlocked on its frame is now that frame's own
    for (const L of S.layers) if (L.pp && !L.locked) { const F = byId(L.pp.frame); if (F) { F.p.ppOver = [...new Set([...(F.p.ppOver || []), L.pp.src])]; } delete L.pp; changed = true; }
    const frames = S.layers.filter(isFrame), want = new Map();
    for (const F of frames) { const P = parentOf(F); if (P) want.set(F.id, P); }
    // copies that no longer belong: their frame has no parent, another one, or what they copied is gone
    const gone = new Set();
    for (const L of S.layers) if (L.pp) { const F = byId(L.pp.frame), P = F && want.get(F.id), src = P && byId(L.pp.src);
      if (!F || !P || String(P.id) !== String(L.pp.parent) || !src || (F.p.ppOver || []).includes(L.pp.src) || !inside(P).includes(src)) gone.add(L); }
    // what is gone takes what is inside it with it
    for (let more = true; more;) { more = false; for (const L of S.layers) if (!gone.has(L) && L.parent != null && [...gone].some(G => G.id === L.parent)) { gone.add(L); more = true; } }
    if (gone.size) { S.layers = S.layers.filter(L => !gone.has(L)); changed = true; for (const F of frames) SIG.delete(F.id); }
    let uidNext = Math.max(uid, (typeof Pages !== 'undefined' ? Pages.maxId() : Math.max(0, ...S.layers.map(L => +L.id || 0))) + 1);
    for (const [fid, P] of want) {
      const F = byId(fid), src = inside(P).filter(L => !L.pp && !(F.p.ppOver || []).includes(L.id));
      const sig = JSON.stringify([src, corner(F), corner(P), F.p.ppOver || []]);
      const have = new Map(S.layers.filter(L => L.pp && L.pp.frame === F.id).map(L => [L.pp.src, L]));
      if (SIG.get(F.id) === sig && src.every(L => have.has(L.id))) continue;
      SIG.set(F.id, sig); changed = true;
      const ids = new Map(src.map(L => [L.id, have.get(L.id)?.id ?? uidNext++]));
      const [fx, fy] = corner(F), [px, py] = corner(P), dx = fx - px, dy = fy - py;
      const copies = src.map(L => {
        const C = JSON.parse(JSON.stringify(L)); C.id = ids.get(L.id); C.locked = true; C.pp = { frame: F.id, parent: P.id, src: L.id };
        C.parent = L.parent === P.id ? F.id : ids.get(L.parent);
        for (const k of ['link', 'follow']) if (C.p[k] != null && C.p[k] !== '') C.p[k] = ids.has(+C.p[k]) ? ids.get(+C.p[k]) : (DEFAULTS[k] ?? null);
        // straight inside the parent: moved to the same place from this frame's top left (its keys too)
        if (L.parent === P.id) for (const [k, d] of [[MOVE[0], dx], [MOVE[1], dy]]) { C.p[k] = (+C.p[k] || 0) + d; if (C.keys?.[k]) C.keys[k] = C.keys[k].map(kf => ({ ...kf, v: typeof kf.v === 'number' ? kf.v + d : kf.v })); }
        return C;
      });
      // in place of the old copies, at the bottom of the frame
      const old = new Set(have.values()); const rest = S.layers.filter(L => !old.has(L));
      const own = rest.filter(L => L.parent === F.id), at = own.length ? rest.indexOf(own[0]) : rest.indexOf(F);
      rest.splice(Math.max(0, at), 0, ...copies); S.layers = rest;
    }
    uid = Math.max(uid, uidNext);
    return changed;
  }
  // each step that is recorded brings the copies up to date first, so undo takes both back together
  const commit0 = commit;
  // eslint-disable-next-line no-global-assign
  commit = function (...a) { try { if (sync()) render(); } catch (e) { console.warn('parent frames', e); } return commit0.apply(this, a); };

  // ----- setting a parent -----
  function setParent(F, P) {
    if (!isFrame(F)) throw new Error(`${F?.name || 'That'} is not a frame (a frame on the canvas, not inside another)`);
    if (P == null) { F.p.parentFrame = ''; F.p.ppOver = []; return; }
    if (!isFrame(P)) throw new Error(`${P.name} is not a frame`);
    if (P === F) throw new Error('A frame cannot be its own parent');
    if (P.p.parentFrame) throw new Error(`${P.name} takes its layers from a parent of its own, so it cannot be one`);
    if (S.layers.some(K => isFrame(K) && String(K.p.parentFrame) === String(F.id))) throw new Error(`${F.name} is the parent of other frames, so it cannot take a parent`);
    F.p.parentFrame = String(P.id); F.p.ppOver = [];
  }
  function useForAll(P) {
    const n = []; for (const F of S.layers.filter(isFrame)) if (F !== P) { setParent(F, P); n.push(F); }
    if (!n.length) throw new Error('There are no other frames on this page'); return n;
  }
  // a copy made a frame's own: it stays as it is, unlocked, and the parent no longer changes it
  function detach(L) {
    if (!L.pp) return false; const F = byId(L.pp.frame); const all = [L, ...inside(L)];
    for (const K of all) if (K.pp) { if (F) F.p.ppOver = [...new Set([...(F.p.ppOver || []), K.pp.src])]; delete K.pp; K.locked = false; }
    return true;
  }

  // ----- the menu, the palette and agents -----
  (window.LAYER_MENU ||= []).push(L => {
    const out = [];
    if (isFrame(L) && S.layers.filter(isFrame).length > 1) out.push({ label: 'Use as the parent of every frame', act: () => { try { const n = useForAll(L); refresh(true); status(`${n.length} frame${n.length === 1 ? '' : 's'} show ${L.name}'s layers beneath their own`); } catch (e) { status(e.message); } } });
    if (isFrame(L) && L.p.parentFrame) out.push({ label: 'Stop using a parent frame', act: () => { setParent(L, null); refresh(true); status(`${L.name} no longer shows a parent's layers`); } });
    if (L.pp) out.push({ label: 'Change it on this frame only', act: () => { detach(L); refresh(true); status(`${L.name} is this frame's own now`); } },
      { label: 'Select it on the parent frame', act: () => { const s = byId(L.pp.src); if (s) { setSelection([s.id]); refresh(false); } } });
    return out;
  });
  COMMANDS.push({ group: 'Layer', label: 'Use the selected frame as the parent of every frame', keys: [], run: () => { const L = cur(); try { const n = useForAll(L); refresh(true); status(`${n.length} frames show ${L.name}'s layers beneath their own`); } catch (e) { status(e?.message || 'Select a frame'); } } });
  LIVE.ops.parent_frame = a => {
    const find = v => { const L = byId(v) || S.layers.find(K => K.name === String(v)); if (!L) throw new Error(`No layer ${v}`); return L; };
    const P = a.parent == null || a.parent === '' || a.parent === false ? null : find(a.parent);
    const Fs = a.all ? S.layers.filter(F => isFrame(F) && F !== P) : [].concat(a.frames ?? a.frame ?? []).map(find);
    if (!Fs.length) throw new Error('frame: the frame (or frames) to set; or all: true for every frame but the parent');
    if (a.detach) { let n = 0; for (const L of Fs) n += detach(L) ? 1 : 0; refresh(true); return { ok: true, message: `${n} layer${n === 1 ? '' : 's'} made their frame's own` }; }
    for (const F of Fs) setParent(F, P); refresh(true);
    const copies = S.layers.filter(L => L.pp && Fs.some(F => F.id === L.pp.frame)).length;
    return { ok: true, message: P ? `${Fs.map(F => F.name).join(', ')} show${Fs.length === 1 ? 's' : ''} ${P.name}'s layers beneath ${Fs.length === 1 ? 'its' : 'their'} own (${copies} layers)` : `${Fs.map(F => F.name).join(', ')} no longer show a parent's layers`, copies };
  };
  return { sync, setParent, useForAll, detach, parentOf, isFrame };
})();
