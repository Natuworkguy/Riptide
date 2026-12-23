// Copy look and Paste look: a layer's settings, section by section as the inspector groups them (its grade, effects,
// layer styles, outline and the rest, keyframes included), onto other layers. Paste look asks which sections to bring
// and sets each picked section on every selected layer exactly as it is on the copied one, so a section the copied
// layer left at its default resets it on the others. Keyframes move with the layer: a key a second after the copied
// layer starts lands a second after each target starts. What a layer is, rather than how it looks (its words, its
// drawing, its picture or footage, its healing spots), never moves.
const Look = (() => {
  const SKIP = new Set(['text', 'retype', 'words', 'wordTimes', 'pathd', 'vb', 'heal', 'asset', 'link', 'follow', 'fit', 'mpts']);
  // sections that make up a look, picked to start with; the rest (where it sits, its size, its timing) are offered off
  const ON = new Set(['Effects', 'Layer styles', 'Outline', 'Echo', '16 mm film', 'Pixel smear', 'Fluted glass', 'Frosted glass', 'Adjust',
    'Green screen', 'Grade', 'Colour wheels', 'Develop', 'Curves', 'Colour mixer', 'Change one colour', 'Tone', 'Keep one colour', 'Vignette and LUT', 'Blend mode']);
  const NEVER = new Set(['Healing', 'Changing words', 'Pose', 'Drawing', 'Frame by frame']);
  const EXPAND = { wheels: () => Grade.WHEELS };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const copyOf = v => v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v));
  let held = null;

  const propsOf = list => [...new Set(list.flatMap(k => EXPAND[k] ? EXPAND[k]() : [k]))].filter(k => !SKIP.has(k));
  const sections = () => [...GROUPS.filter(([n]) => !NEVER.has(n)).map(([n, list]) => [n, propsOf(list)]), ['Blend mode', ['blend']]];
  const takes = (L, k) => k === 'blend' || PROPS[L.type]?.includes(k) || (Grade.WHEELS.includes(k) && PROPS[L.type]?.includes('wheels'));
  // a section counts as set when any of its settings is keyed or differs from a new layer's
  const isSet = (L, k) => k === 'blend' ? !!L.blend : !!L.keys[k]?.length || (L.p[k] !== undefined && !same(L.p[k], DEFAULTS[k]));

  function copy(L = cur()) {
    if (!L) { status('Select the layer whose look to copy'); return null; }
    const secs = {};
    for (const [n, keys] of sections()) {
      const ks = keys.filter(k => takes(L, k)); if (!ks.length || !ks.some(k => isSet(L, k))) continue;
      secs[n] = Object.fromEntries(ks.map(k => [k, k === 'blend' ? { v: L.blend ?? null } : { v: copyOf(L.p[k]), keys: copyOf(L.keys[k] || []) }]));
    }
    held = { from: L.name, type: L.type, start: lin(L), secs };
    const n = Object.keys(secs).length;
    status(n ? `Copied the look of ${L.name}: ${Object.keys(secs).join(', ')}` : `${L.name} has nothing set to copy`);
    return held;
  }

  // set the picked sections on each target; returns what changed on how many layers
  function paste(targets, names, from = held) {
    if (!from) throw new Error('Copy a look first');
    const pick = names.filter(n => from.secs[n]); if (!pick.length) throw new Error('None of those sections is in the copied look');
    let layers = 0, settings = 0;
    for (const T of targets) {
      let did = false; const shift = lin(T) - from.start;
      for (const n of pick) for (const [k, s] of Object.entries(from.secs[n])) {
        if (!takes(T, k) || (typeof fixed === 'function' && fixed(T, k))) continue;
        if (k === 'blend') { if (s.v) T.blend = s.v; else delete T.blend; did = true; settings++; continue; }
        T.p[k] = copyOf(s.v);
        if (s.keys.length) T.keys[k] = s.keys.map(q => ({ ...copyOf(q), t: Math.max(0, Math.min(S.dur, q.t + shift)) }));
        else delete T.keys[k];
        did = true; settings++;
      }
      if (did) layers++;
    }
    return { layers, settings, sections: pick };
  }

  function pasteDialog() {
    if (!held) return status('Copy a look first: select a layer, then Copy look');
    const targets = selLayers().filter(L => !L.locked); if (!targets.length) return status('Select the layers to paste the look onto');
    const names = Object.keys(held.secs); if (!names.length) return status(`${held.from} had nothing set to paste`);
    const on = new Set(names.filter(n => ON.has(n)));
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    const draw = () => {
      wrap.innerHTML = `<div class="modal lookpaste"><h3>Paste look</h3>
        <p class="formnote">From ${esc(held.from)} onto ${targets.length === 1 ? esc(targets[0].name) : targets.length + ' layers'}. Each section you pick is set as it is on ${esc(held.from)}, keyframes included.</p>
        <div class="lookgrid">${names.map(n => `<button class="check ${on.has(n) ? 'on' : ''}" data-sec="${esc(n)}"><i></i>${esc(n)}</button>`).join('')}</div>
        <div class="lookall"><button class="linkbtn" data-all>All</button><button class="linkbtn" data-none>None</button></div>
        <div class="mbtns"><button class="btn" data-c>Cancel</button><button class="btn primary" data-ok ${on.size ? '' : 'disabled'}>Paste</button></div></div>`;
    };
    draw(); document.body.appendChild(wrap);
    const close = () => { wrap.remove(); removeEventListener('keydown', key, true); };
    const go = () => {
      if (!on.size) return; close();
      const r = paste(targets, [...on]); refresh();
      status(`Pasted ${r.sections.join(', ')} from ${held.from} onto ${r.layers} layer${r.layers === 1 ? '' : 's'}`);
    };
    wrap.addEventListener('click', e => {
      if (e.target === wrap) return close();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.sec) { on.has(b.dataset.sec) ? on.delete(b.dataset.sec) : on.add(b.dataset.sec); draw(); }
      else if (b.dataset.all !== undefined) { names.forEach(n => on.add(n)); draw(); }
      else if (b.dataset.none !== undefined) { on.clear(); draw(); }
      else if (b.dataset.c !== undefined) close();
      else if (b.dataset.ok !== undefined) go();
    });
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); go(); } };
    addEventListener('keydown', key, true);
  }

  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Edit', 'Copy look', 'mod+alt+shift+c', () => copy());
  addCmd('Edit', 'Paste look…', 'mod+alt+v', () => pasteDialog());

  // agents: one layer's look onto others in one step
  Object.assign(LIVE.ops, {
    copy_look: a => {
      const find = x => S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x);
      const L = find(a?.from); if (!L) throw new Error(`No layer ${JSON.stringify(a?.from)} to copy from. Call get_project for ids.`);
      const to = (Array.isArray(a?.to) ? a.to : [a?.to]).filter(x => x != null).map(x => { const T = find(x); if (!T) throw new Error(`No layer ${JSON.stringify(x)}`); return T; });
      if (!to.length) throw new Error('to: the layers (ids or names) to give the look to');
      const H = copy(L), have = Object.keys(H.secs);
      if (!have.length) throw new Error(`${L.name} has nothing set to copy`);
      const want = a?.parts?.length ? a.parts : have.filter(n => ON.has(n));
      const bad = want.filter(n => !H.secs[n]); if (bad.length) throw new Error(`Not in ${L.name}'s look: ${bad.join(', ')}. It has: ${have.join(', ')}`);
      const r = paste(to, want, H); refresh();
      return { ok: true, message: `gave ${r.layers} layer${r.layers === 1 ? '' : 's'} the ${r.sections.join(', ')} of ${L.name}`, sections: r.sections, available: have, layers: r.layers };
    },
  });

  return { copy, paste, pasteDialog, sections, get held() { return held; } };
})();
