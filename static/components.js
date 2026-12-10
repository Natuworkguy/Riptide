// Components: a group or frame made reusable. Its instances follow every change made to it, except what was changed
// on the instance itself (an override: new text, another colour), which the instance keeps until it is reset.
// An instance is an ordinary group whose layers each remember the component's layer they stand for (src); the
// component's changes are copied across before each step goes into the history, so undo, saving and export need
// nothing new.
const Comp = (() => {
  // what an instance keeps as its own: where it is, how it is turned and scaled as a whole, how faded, its name
  // and when it shows: its own timing, and whether it is hidden
  const OWN = new Set(['x', 'y', 'rotation', 'scale', 'sx', 'sy', 'opacity', '@name', '@hidden', '@in', '@out', '@tin', '@tout', '@fix']);
  // layer fields that are links and states, not looks
  const SKIP = new Set(['id', 'p', 'keys', 'parent', 'src', 'over', 'comp', 'inst', 'locked', 'closed']);
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const byId = id => S.layers.find(L => L.id === id);
  const masters = () => S.layers.filter(L => L.comp && L.type === 'group');
  const instancesOf = M => S.layers.filter(L => L.inst === M.id && L.type === 'group');
  const masterOf = L => { if (!L) return null; if (L.comp) return L; const G = L.inst ? L : groupOf(L); return G?.inst ? byId(G.inst) : (G?.comp ? G : null); };
  const laidOut = G => !!(G.p.frame && G.p.layout && G.p.layout !== 'none');

  // a layer as named values: each property with its keyframes, and each layer field as @field
  function snap(L) {
    const u = {};
    for (const k of new Set([...Object.keys(L.p), ...Object.keys(L.keys)])) u[k] = JSON.stringify([L.p[k] ?? null, L.keys[k]?.length ? L.keys[k] : null]);
    for (const f of Object.keys(L)) if (!SKIP.has(f)) u['@' + f] = JSON.stringify(L[f]);
    return u;
  }
  function put(T, F, k) {
    if (k[0] === '@') { const f = k.slice(1); if (f in F) T[f] = clone(F[f]); else delete T[f]; return; }
    if (k in F.p) T.p[k] = clone(F.p[k]); else delete T.p[k];
    if (F.keys[k]?.length) T.keys[k] = clone(F.keys[k]); else delete T.keys[k];
  }
  // which values of this part an instance never takes: its own place for the whole, and what a layout works out
  const skipper = (M, root) => {
    const lay = laidOut(M), hug = lay && M.p.hug !== false;
    return root ? k => OWN.has(k) || (hug && (k === 'w' || k === 'h')) : k => lay && (k === 'x' || k === 'y');
  };

  let seen = new Map(), order = new Map(), lastS = null;
  // what the components were at the last recorded step (after undo or opening a file, the cache is gone)
  function remember() {
    seen = new Map(); order = new Map(); lastS = S;
    let P; try { P = fromSnapshot(hist[hi]); } catch { return; }
    for (const M of P.layers || []) if (M.comp && M.type === 'group') {
      const kids = P.layers.filter(L => L.parent === M.id); seen.set(M.id, snap(M)); for (const K of kids) seen.set(K.id, snap(K));
      order.set(M.id, kids.map(K => K.id).join());
    }
  }
  // brings every instance up to date with its component; run before each step is recorded
  function sync() {
    if (S !== lastS) remember();
    // links to what is gone: instances of a deleted component become plain groups, ungrouped layers forget theirs
    for (const L of S.layers) {
      if (L.inst != null && (L.type !== 'group' || !byId(L.inst)?.comp)) { delete L.inst; delete L.over; for (const K of groupKids(L)) { delete K.src; delete K.over; } }
      if (L.src != null && groupOf(L)?.inst == null) { delete L.src; delete L.over; }
      if (L.comp && L.type !== 'group') delete L.comp;
    }
    const ms = masters(); if (!ms.length) return;
    let restack = false;
    for (const M of ms) {
      const insts = instancesOf(M), kids = groupKids(M), before = order.has(M.id) ? order.get(M.id).split(',').map(Number) : null;
      for (const [K, root] of [[M, true], ...kids.map(K => [K, false])]) {
        const skip = skipper(M, root), now = snap(K), prev = seen.get(K.id) || now;
        const moved = new Set(Object.keys({ ...now, ...prev }).filter(k => now[k] !== prev[k] && !skip(k)));
        for (const I of insts) {
          let T = root ? I : groupKids(I).find(x => x.src === K.id);
          // a layer new in the component goes into its instances too; one deleted from an instance stays deleted
          if (!T) { if (before && !before.includes(K.id)) { add(I, K); restack = true; } continue; }
          const tn = snap(T), over = T.over || {};
          for (const k of new Set([...Object.keys(now), ...Object.keys(tn)])) {
            if (skip(k) || k === '@src' || tn[k] === now[k]) continue;
            if (moved.has(k) && !over[k]) put(T, K, k);   // the component changed it: the instance follows
            else over[k] = 1;                              // the instance changed it: it keeps its own
          }
          if (Object.keys(over).length) T.over = over; else delete T.over;
        }
        seen.set(K.id, now);
      }
      // a layer taken out of the component goes from its instances; their layers keep the component's order
      const ids = kids.map(K => K.id), sig = ids.join();
      for (const I of insts) for (const T of groupKids(I)) if (T.src != null && !ids.includes(T.src)) { S.layers.splice(S.layers.indexOf(T), 1); restack = true; }
      if (order.has(M.id) && order.get(M.id) !== sig) restack = true;
      order.set(M.id, sig);
      if (restack) for (const I of insts) restackOf(I, ids);
    }
    if (restack) tidyGroups();
  }
  // an instance's layers in the component's order (its own extra layers on top)
  function restackOf(I, ids) {
    const ts = groupKids(I).sort((a, b) => (ids.indexOf(a.src) + 1 || 1e9) - (ids.indexOf(b.src) + 1 || 1e9));
    S.layers = S.layers.filter(L => !ts.includes(L)); S.layers.splice(S.layers.indexOf(I), 0, ...ts);
  }
  const add = (I, K) => { const T = clone(K); T.id = uid++; T.parent = I.id; T.src = K.id; delete T.over; S.layers.push(T); return T; };
  // eslint-disable-next-line no-global-assign
  const commit0 = commit; commit = function () { try { sync(); } catch (e) { console.error(e); } return commit0(); };
  // eslint-disable-next-line no-global-assign
  const refresh0 = refresh; refresh = function (full = true, record = true) { if (full && record) try { sync(); } catch (e) { console.error(e); } return refresh0(full, record); };

  // ---------- making them ----------
  // the selected group or frame becomes a component; anything else is grouped first (one undo step)
  function make(name) {
    let ls = selLayers(); if (!ls.length) return status('Select layers to make a component');
    let G = ls.length === 1 && ls[0].type === 'group' ? ls[0] : null;
    if (!G && ls.length === 1 && groupOf(ls[0])) G = groupOf(ls[0]);
    if (G?.inst != null) detach(G, true);
    if (!G) {
      const h0 = hi; groupSelection(); G = cur(); if (G?.type !== 'group') return;
      if (hi > h0) { hist.length = h0 + 1; hi = h0; }
    }
    G.comp = true; delete G.inst;
    if (name) G.name = String(name); else if (/^(Group|Frame) \d+$/.test(G.name)) G.name = 'Component ' + G.id;
    setSelection([G.id]); refresh(); status(`${G.name} is a component: its instances follow its changes`);
    return G;
  }
  // a new instance next to the component (or next to the selected instance), or at x, y
  function instance(src = cur(), at = {}) {
    const M = masterOf(src); if (!M) return status('Select a component or one of its instances');
    const from = src && src.type === 'group' && (src.inst === M.id || src === M) ? src : M;
    const I = clone(M); I.id = uid++; delete I.comp; delete I.over; I.inst = M.id; I.name = at.name ? String(at.name) : M.name;
    const u = unionBox([from]), dx = at.x != null ? +at.x - state(M, time).x : (state(from, time).x - state(M, time).x) + u.ex * 2 + 40, dy = at.y != null ? +at.y - state(M, time).y : state(from, time).y - state(M, time).y;
    I.p.x += dx; I.p.y += dy; for (const q of I.keys.x || []) q.v += dx; for (const q of I.keys.y || []) q.v += dy;
    S.layers.splice(S.layers.indexOf(from) + 1, 0, I);
    for (const K of groupKids(M)) add(I, K);
    // an agent's own changes for this instance (by the component's layer name or id), in the same step
    for (const [ref, props] of Object.entries(at.overrides || {})) {
      const K = groupKids(M).find(k => k.name === ref || String(k.id) === String(ref)); if (!K) { S.layers = S.layers.filter(L => L !== I && L.parent !== I.id); throw new Error(`The component has no layer ${JSON.stringify(ref)}`); }
      const T = groupKids(I).find(t => t.src === K.id); for (const [k, v] of Object.entries(props || {})) { T.p[k] = v; delete T.keys[k]; }
    }
    tidyGroups(); setSelection([I.id]); freshLayer = I.id; refresh(); status(`New instance of ${M.name}`);
    return I;
  }
  // an instance and its layers back to what the component has
  function reset(L = cur(), quiet) {
    const I = L?.inst != null ? L : groupOf(L)?.inst != null ? groupOf(L) : null, M = I && byId(I.inst); if (!M) return status('Select an instance');
    const parts = L === I ? [[I, M], ...groupKids(I).map(T => [T, byId(T.src)])] : [[L, byId(L.src)]];
    let n = 0; for (const [T, F] of parts) if (T.over && F) { for (const k of Object.keys(T.over)) { put(T, F, k); n++; } delete T.over; }
    // layers deleted from the instance come back
    if (L === I) for (const K of groupKids(M)) if (!groupKids(I).some(T => T.src === K.id)) { add(I, K); n++; }
    restackOf(I, groupKids(M).map(K => K.id)); tidyGroups();
    if (!quiet) { refresh(); status(n ? `Reset ${n} change${n > 1 ? 's' : ''} to match ${M.name}` : `Nothing to reset: it already matches ${M.name}`); }
    return n;
  }
  // an instance becomes a plain group that no longer follows the component
  function detach(L = cur(), quiet) {
    const I = L?.inst != null ? L : groupOf(L)?.inst != null ? groupOf(L) : null; if (!I) return status('Select an instance');
    delete I.inst; delete I.over; for (const T of groupKids(I)) { delete T.src; delete T.over; }
    if (!quiet) { refresh(); status(`${I.name} is a plain group now`); }
    return I;
  }
  function goMain(L = cur()) { const M = masterOf(L); if (!M) return; setSelection([M.id]); refresh(true, false); status(`${M.name}: the component`); }
  function selectInstances(L = cur()) { const M = masterOf(L); if (!M) return; const is = instancesOf(M); if (!is.length) return status(`${M.name} has no instances yet`);
    setSelection(is.map(I => I.id)); refresh(true, false); status(`${is.length} instance${is.length > 1 ? 's' : ''} of ${M.name}`); }

  // ---------- the layers panel and the inspector ----------
  ICON.comp = ic('<path d="M8 1.8 10.4 4.2 8 6.6 5.6 4.2Z M8 9.4 10.4 11.8 8 14.2 5.6 11.8Z M4.2 5.6 6.6 8 4.2 10.4 1.8 8Z M11.8 5.6 14.2 8 11.8 10.4 9.4 8Z"/>');
  ICON.inst = ic('<path d="M8 2 14 8 8 14 2 8Z"/>');
  // eslint-disable-next-line no-global-assign
  const layers0 = renderLayers; renderLayers = function () {
    layers0();
    for (const row of document.querySelectorAll('#layerList .layer')) {
      const L = byId(+row.dataset.id); if (!L || !(L.comp || L.inst != null)) continue;
      row.classList.add(L.comp ? 'comp' : 'inst'); const lt = row.querySelector('.lt'); if (lt) lt.innerHTML = L.comp ? ICON.comp : ICON.inst;
      row.title = L.comp ? 'Component: its instances follow its changes' : `Instance of ${byId(L.inst)?.name}`;
    }
  };
  const esc2 = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NAMES = { fill: 'colour', ffill: 'fill', fstroke: 'border', text: 'text', w: 'width', h: 'height', '@hidden': 'hidden', '@name': 'name', '@blend': 'blend' };
  const said = keys => keys.map(k => NAMES[k] || (k[0] === '@' ? k.slice(1) : k)).slice(0, 4).join(', ') + (keys.length > 4 ? ` and ${keys.length - 4} more` : '');
  function barHTML(L) {
    const M = masterOf(L); if (!M || selLayers().length > 1) return '';
    const n = instancesOf(M).length, b = (act, label, tip) => `<button class="btn" data-comp="${act}" title="${tip}">${label}</button>`;
    let head, note = '', btns = '';
    if (L === M) { head = 'Component'; note = n ? `${n} instance${n > 1 ? 's' : ''} follow its changes.` : 'Make instances of it: they follow its changes.';
      btns = b('instance', 'Make an instance', 'A copy that follows this component (⌥⌘I)') + (n ? b('select', 'Select instances', 'Select every instance of it') : ''); }
    else if (L.inst != null) { const ch = [L, ...groupKids(L)].filter(T => T.over).length + groupKids(M).filter(K => !groupKids(L).some(T => T.src === K.id)).length;
      head = `Instance of ${esc2(M.name)}`; note = ch ? `It has its own changes in ${ch} place${ch > 1 ? 's' : ''}; everything else follows the component.` : 'It follows every change to the component.';
      btns = b('main', 'Go to component', 'Select the component') + (ch ? b('reset', 'Reset changes', 'Match the component again') : '') + b('detach', 'Detach', 'Make it a plain group (⌥⌘B)'); }
    else if (groupOf(L)?.inst != null) { const keys = Object.keys(L.over || {});
      head = `Part of an instance of ${esc2(M.name)}`; note = keys.length ? `Changed here: ${esc2(said(keys))}. The rest follows the component.` : 'It follows the component. Change it here and it keeps the change.';
      btns = b('main', 'Go to component', 'Select the component') + (keys.length ? b('reset', 'Reset', 'Match the component again') : ''); }
    else { head = `Part of the component ${esc2(M.name)}`; note = n ? `Changes here reach its ${n} instance${n > 1 ? 's' : ''}.` : 'Its instances will follow changes here.'; btns = b('instance', 'Make an instance', 'A copy that follows the component'); }
    return `<div class="sec compbar"><div class="sech nocollapse"><span class="compic">${L.inst != null || groupOf(L)?.inst != null ? ICON.inst : ICON.comp}</span>${head}</div>
      <p class="note">${note}</p><div class="compbtns">${btns}</div></div>`;
  }
  // eslint-disable-next-line no-global-assign
  const props0 = renderProps; renderProps = function () {
    props0();
    const L = cur(); if (!L || tab !== 'props') return;
    const h = barHTML(L); if (!h) return;
    const tabs = document.querySelector('#props .tabs'); if (tabs) tabs.insertAdjacentHTML('afterend', h);
  };
  document.getElementById('props').addEventListener('click', e => {
    const a = e.target.closest('[data-comp]')?.dataset.comp; if (!a) return; e.stopPropagation();
    ({ instance: () => instance(), select: () => selectInstances(), main: () => goMain(), reset: () => reset(), detach: () => detach() })[a]?.();
  });

  // ---------- commands and the right-click menu ----------
  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Edit', 'Create component (its instances follow its changes)', 'mod+alt+k', () => make());
  addCmd('Edit', 'Make an instance of the component', 'mod+alt+i', () => instance());
  addCmd('Edit', 'Detach instance (make it a plain group)', 'mod+alt+b', () => detach());
  addCmd('Edit', 'Reset instance changes', '', () => reset());
  addCmd('Edit', 'Go to the component', '', () => goMain());
  addCmd('Edit', 'Select every instance of the component', '', () => selectInstances());
  function menu(L) {
    const M = masterOf(L);
    if (!M) return [{ label: 'Create component', kbd: '⌥⌘K', act: () => make() }];
    const inInst = L.inst != null || groupOf(L)?.inst != null;
    return [{ label: 'Component', sub: [
      { label: 'Make an instance', kbd: '⌥⌘I', act: () => instance() },
      ...(inInst ? [{ label: 'Go to component', act: () => goMain() }, { label: 'Reset changes', act: () => reset() }, { label: 'Detach instance', kbd: '⌥⌘B', act: () => detach() }]
        : [{ label: 'Select instances', act: () => selectInstances() }]),
    ] }];
  }

  // ---------- for agents ----------
  const find = (ref, what = 'layer') => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === ref); if (!L) throw new Error(`No ${what} ${JSON.stringify(ref)}. Call get_project for ids.`); return L; };
  const brief = M => ({ id: M.id, name: M.name, layers: groupKids(M).map(K => ({ id: K.id, name: K.name, type: K.type })),
    instances: instancesOf(M).map(I => ({ id: I.id, name: I.name, changed: [I, ...groupKids(I)].filter(T => T.over).map(T => ({ id: T.id, name: T.name, props: Object.keys(T.over).map(k => k.replace(/^@/, '')) })) })) });
  Object.assign(LIVE.ops, {
    make_component: a => {
      const ids = (a.layers?.length ? a.layers : a.id != null ? [a.id] : []).map(x => find(x).id); if (!ids.length) throw new Error('give layers (ids or names), or the id of a group or frame');
      setSelection(ids); const G = make(a.name); if (!G?.comp) throw new Error('Could not make a component of those layers (layers already in a group cannot be grouped again; give the group instead)');
      return { ok: true, message: `${G.name} is a component`, component: brief(G) };
    },
    add_instance: a => {
      const M = masterOf(find(a.component ?? a.id, 'component')); if (!M) throw new Error('That is not a component or an instance of one. Call list_components.');
      const I = instance(M, { x: a.x, y: a.y, name: a.name, overrides: a.overrides });
      return { ok: true, message: `New instance of ${M.name}`, id: I.id, name: I.name, layers: groupKids(I).map(T => ({ id: T.id, name: T.name, of: T.src })) };
    },
    reset_instance: a => { const L = find(a.id); const n = reset(L); return { ok: true, message: `Reset ${n || 0} change(s)` }; },
    detach_instance: a => { const I = detach(find(a.id)); if (!I?.id) throw new Error('That is not an instance'); return { ok: true, message: `${I.name} is a plain group now`, id: I.id }; },
    list_components: () => ({ ok: true, components: masters().map(brief),
      note: 'An instance follows every change to its component except props changed on the instance itself (listed under changed); reset_instance puts them back.' }),
  });

  return { sync, make, instance, reset, detach, goMain, selectInstances, menu, masterOf, instancesOf };
})();
