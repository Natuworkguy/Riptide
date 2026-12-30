// Actions: steps recorded once and played again, on other layers or on a folder of photos, as in a photo editor.
// Window: Actions… (the palette, and the Edit menu of a layer). Record, then work as usual: each step of undo while
// recording becomes a step of the action, said in words ("Blur to 4", "Move by 3% right", "Add a text layer
// Draft", "Canvas to 1080 × 1080"). A change to a picked layer is played on whatever is picked when the action is
// played; a change to another layer goes to the layer of that name. Moves are kept as a share of the canvas, and
// added layers keep their place on it as a share of its size, scaled with it, so an action made on one picture fits
// another. A step can be turned off or taken out. Play runs it on the picked layers, one step of undo; Play on
// pictures… opens photos and saves each with the action played on it, in one zip. Actions are saved with the
// project, and to and from a file of their own to share. Agents use list_actions and play_action.
const Actions = (() => {
  Pages.SHARED.add('actions');
  const list = () => (S.actions ||= []);
  let rec = null; // {name, steps, w, h} while recording
  const PLACE = new Set(['x', 'y', 'rotation']), SKIP = new Set(['id', 'name']), SIZE = ['w', 'h', 'size', 'strokeWidth', 'radius', 'blur', 'shadow', 'spacing'];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const copy = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const pickedIds = () => new Set(selLayers().map(l => l.id));

  // ----- recording: each step of undo compared with the one before -----
  const base = commit;
  commit = function (...args) {
    const prev = rec ? hist[hi] : null, was = rec ? [...pickedIds(), ...(rec.lastPicked || [])] : null;
    const r = base.apply(this, args);
    if (rec && prev && hist[hi] !== prev) { try { note(JSON.parse(prev), new Set(was)); } catch (e) { console.warn('Actions: a step could not be recorded', e); } }
    if (rec) rec.lastPicked = [...pickedIds()];
    return r;
  };
  function note(B, picked) {
    const steps = [], by = new Map(B.layers.map(L => [L.id, L])), now = new Map(S.layers.map(L => [L.id, L]));
    const canvas = {}; for (const k of ['w', 'h', 'bg', 'dur']) if (!same(B[k], S[k])) canvas[k] = copy(S[k]);
    if (Object.keys(canvas).length) { steps.push({ kind: 'canvas', set: canvas, from: { w: B.w, h: B.h } }); if (canvas.w || canvas.h) return push(steps); }
    const gone = B.layers.filter(L => !now.has(L.id)), added = S.layers.filter(L => !by.has(L.id));
    if (gone.length) { const p = gone.filter(L => picked.has(L.id)), named = gone.filter(L => !picked.has(L.id));
      if (p.length) steps.push({ kind: 'remove', on: 'picked', n: p.length }); for (const L of named) steps.push({ kind: 'remove', on: L.name }); }
    if (added.length) steps.push({ kind: 'add', w: S.w, h: S.h, layers: added.map(L => { const c = copy(L); c.ref = L.id; if (L.parent != null) c.parent = refOf(L.parent, picked, added); return c; }) });
    for (const L of S.layers) {
      const O = by.get(L.id); if (!O) continue; const set = {}, move = {}, keys = {}, more = {};
      for (const k of new Set([...Object.keys(O.p), ...Object.keys(L.p)])) {
        if (same(O.p[k], L.p[k])) continue;
        if (PLACE.has(k) && typeof O.p[k] === 'number' && typeof L.p[k] === 'number') move[k] = k === 'rotation' ? L.p[k] - O.p[k] : (L.p[k] - O.p[k]) / (k === 'x' ? S.w : S.h);
        else set[k] = copy(L.p[k]) ?? null;
      }
      for (const k of new Set([...Object.keys(O.keys || {}), ...Object.keys(L.keys || {})])) if (!same(O.keys?.[k], L.keys?.[k])) keys[k] = copy(L.keys?.[k]) ?? null;
      for (const k of new Set([...Object.keys(O), ...Object.keys(L)])) if (k !== 'p' && k !== 'keys' && !SKIP.has(k) && !same(O[k], L[k])) more[k] = k === 'parent' ? refOf(L[k], picked, added) : copy(L[k]) ?? null;
      if (O.name !== L.name) more.name = L.name;
      if (![set, move, keys, more].some(x => Object.keys(x).length)) continue;
      steps.push({ kind: 'change', on: picked.has(L.id) ? 'picked' : O.name, type: L.type, set, move, keys, more });
    }
    // the same change on several picked layers is one step
    const merged = []; for (const s of steps) { const m = merged.find(x => x.kind === 'change' && s.kind === 'change' && x.on === 'picked' && s.on === 'picked' && same([x.set, x.move, x.keys, x.more], [s.set, s.move, s.keys, s.more])); if (!m) merged.push(s); }
    push(merged);
  }
  // where a group sits: a layer added in the same step, a picked layer, or one by name
  const baseUndo = undoRedo;
  undoRedo = function (d, ...more) {
    const before = hi, r = baseUndo.call(this, d, ...more);
    if (rec && hi !== before) {
      if (d < 0) { const b = rec.steps.at(-1)?.b; if (b != null) { const back = rec.steps.filter(s => s.b === b); rec.steps = rec.steps.filter(s => s.b !== b); rec.redo.push(back); } }
      else { const back = rec.redo.pop(); if (back) rec.steps.push(...back); }
      rec.lastPicked = [...pickedIds()]; draw?.();
    }
    return r;
  };
  function refOf(id, picked, added) { if (id == null) return null; if (added.some(L => L.id === id)) return { added: id }; if (picked.has(id)) return { picked: true };
    const L = S.layers.find(x => x.id === id); return L ? { name: L.name } : null; }
  // the steps of one change share a number: they all work on what was picked before it
  function push(steps) { if (!steps.length) return; const b = ++rec.batch; for (const s of steps) { s.b = b; rec.steps.push(s); } rec.redo = []; draw?.(); }

  function start(name) {
    name = String(name || '').trim() || `Action ${list().length + 1}`;
    rec = { name, steps: [], w: S.w, h: S.h, lastPicked: [...pickedIds()], batch: 0, redo: [] }; status(`Recording ${name}: work as usual, then Stop`); render(); return rec;
  }
  function stop() {
    if (!rec) return null; const A = { name: rec.name, steps: rec.steps.map(copy), w: rec.w, h: rec.h };
    rec = null; if (!A.steps.length) { status('Nothing was recorded'); render(); return null; }
    const i = list().findIndex(x => x.name === A.name); if (i >= 0) list()[i] = A; else list().push(A); base(); status(`Recorded ${A.name}: ${A.steps.length} step${A.steps.length > 1 ? 's' : ''}`); render(); return A;
  }

  // ----- in words -----
  const r2 = v => Math.round(v * 100) / 100, label = k => (typeof LABEL !== 'undefined' && LABEL[k]) || k;
  const val = v => v == null ? 'none' : typeof v === 'number' ? String(r2(v)) : typeof v === 'boolean' ? (v ? 'on' : 'off') : typeof v === 'string' ? (v.length > 24 ? `"${v.slice(0, 22)}…"` : v.startsWith('#') ? v : `"${v}"`) : Array.isArray(v) ? `${v.length} item${v.length === 1 ? '' : 's'}` : 'a new value';
  const onWord = s => s.on === 'picked' ? '' : ` on ${s.on}`;
  function words(s) {
    if (s.kind === 'canvas') return [s.set.w || s.set.h ? `Canvas to ${s.set.w || s.from.w} × ${s.set.h || s.from.h}` : '', s.set.bg ? `Background ${s.set.bg}` : '', s.set.dur ? `Length ${r2(s.set.dur)} s` : ''].filter(Boolean).join(', ');
    if (s.kind === 'remove') return s.on === 'picked' ? `Delete the picked layer${s.n > 1 ? 's' : ''}` : `Delete ${s.on}`;
    if (s.kind === 'add') return s.layers.length === 1 ? `Add a ${s.layers[0].type === 'image' ? 'picture' : s.layers[0].type} layer ${s.layers[0].name}` : `Add ${s.layers.length} layers (${s.layers.map(L => L.name).slice(0, 3).join(', ')}${s.layers.length > 3 ? ', …' : ''})`;
    const out = [];
    const mx = s.move.x, my = s.move.y;
    if (mx || my) out.push(`Move by ${[mx ? `${Math.abs(r2(mx * 100))}% ${mx > 0 ? 'right' : 'left'}` : '', my ? `${Math.abs(r2(my * 100))}% ${my > 0 ? 'down' : 'up'}` : ''].filter(Boolean).join(' and ')}`);
    if (s.move.rotation) out.push(`Turn by ${r2(s.move.rotation)}°`);
    for (const [k, v] of Object.entries(s.set)) out.push(`${label(k)} to ${val(v)}`);
    for (const k of Object.keys(s.keys)) out.push(s.keys[k] ? `Keyframes on ${label(k)}` : `No keyframes on ${label(k)}`);
    for (const [k, v] of Object.entries(s.more)) out.push(k === 'name' ? `Rename to ${v}` : k === 'hidden' ? (v ? 'Hide' : 'Show') : k === 'parent' ? (v ? 'Into a group' : 'Out of its group') : `${label(k)} changed`);
    return (out.length > 3 ? out.slice(0, 3).join(', ') + `, and ${out.length - 3} more` : out.join(', ')) + onWord(s);
  }

  // ----- playing -----
  function play(A, o = {}) {
    if (typeof A === 'string') A = list().find(x => x.name === A); if (!A) throw new Error('No such action');
    // the canvas and groups commit as they go: here they wait, so the whole action is one step of undo
    const keep = commit; commit = () => {};
    try { return run(A, o); } finally { commit = keep; if (!o.quiet) { commit(); refresh(); } }
  }
  function run(A, o) {
    const k0 = Math.min(S.w, S.h) / Math.min(A.w || S.w, A.h || S.h);
    let picked = o.layers ? o.layers.map(id => S.layers.find(L => L.id === id || L.name === id)).filter(Boolean) : selLayers();
    let done = 0, skipped = 0, batch = null, next = null; const ids = new Map();
    for (const s of A.steps) {
      if (s.off) continue;
      if (s.b !== batch) { if (next) picked = next; next = null; batch = s.b; }
      const targets = s.on === 'picked' ? picked : S.layers.filter(L => L.name === s.on);
      if (s.kind === 'canvas') {
        if (s.set.w || s.set.h) resizeComp(s.set.w || S.w, s.set.h || S.h);
        if (s.set.bg) S.bg = s.set.bg; if (s.set.dur) S.dur = s.set.dur; done++; continue;
      }
      if (s.kind === 'remove') {
        if (!targets.length) { skipped++; continue; }
        const gone = new Set(targets.filter(l => l.type === 'group').map(l => l.id)); S.layers = S.layers.filter(l => !targets.includes(l) && !gone.has(l.parent));
        if (s.on === 'picked') picked = []; done++; continue;
      }
      if (s.kind === 'add') {
        const kx = S.w / s.w, ky = S.h / s.h, k = Math.min(kx, ky), made = [];
        for (const src of s.layers) { const L = copy(src); delete L.ref; L.id = uid++; ids.set(src.ref, L.id);
          if (typeof L.p.x === 'number') L.p.x = r2(L.p.x * kx); if (typeof L.p.y === 'number') L.p.y = r2(L.p.y * ky);
          if (k !== 1) for (const q of SIZE) if (typeof L.p[q] === 'number') L.p[q] = r2(L.p[q] * k);
          for (const q of ['x', 'y']) for (const key of L.keys?.[q] || []) if (typeof key.v === 'number') key.v = r2(key.v * (q === 'x' ? kx : ky));
          made.push(L); }
        for (const L of made) L.parent = resolve(L.parent, ids, picked); for (const L of made) if (L.parent == null) delete L.parent;
        S.layers.push(...made); next = made.filter(L => L.parent == null || !made.some(M => M.id === L.parent)); if (s.b == null) { picked = next; next = null; } done++; continue;
      }
      if (!targets.length) { skipped++; continue; }
      for (const L of targets) {
        for (const [q, v] of Object.entries(s.set)) { if (v === null) delete L.p[q]; else if (s.type === L.type || q in DEFAULTS || (PROPS[L.type] || []).includes(q)) L.p[q] = copy(v); }
        if (s.move.x) L.p.x = r2((+L.p.x || 0) + s.move.x * S.w); if (s.move.y) L.p.y = r2((+L.p.y || 0) + s.move.y * S.h); if (s.move.rotation) L.p.rotation = r2((+L.p.rotation || 0) + s.move.rotation);
        for (const [q, v] of Object.entries(s.keys)) { L.keys ||= {}; if (v === null) delete L.keys[q]; else L.keys[q] = copy(v); }
        for (const [q, v] of Object.entries(s.more)) { if (q === 'parent') { const p = resolve(v, ids, picked.filter(x => x !== L)); if (p == null) delete L.parent; else L.parent = p; } else if (v === null) delete L[q]; else L[q] = copy(v); }
      }
      done++;
    }
    if (next) picked = next;
    if (typeof tidyGroups === 'function') tidyGroups();
    setSelection(picked.filter(L => S.layers.includes(L)).map(L => L.id));
    if (!o.quiet) status(`Played ${A.name}: ${done} step${done === 1 ? '' : 's'}${skipped ? `, ${skipped} with nothing to work on` : ''}`);
    return { done, skipped, picked: picked.map(L => L.id), k: k0 };
  }
  function resolve(ref, ids, picked) {
    if (ref == null) return null; if (typeof ref !== 'object') return null;
    if (ref.added != null) return ids.get(ref.added) ?? null; if (ref.picked) return picked.find(L => L.type === 'group')?.id ?? null;
    if (ref.name) return S.layers.find(L => L.name === ref.name)?.id ?? null; return null;
  }

  // ----- on photos: each opened alone at its own size, the action played on it, saved -----
  const FORMATS = { jpeg: ['JPEG', 'image/jpeg', 'jpg'], png: ['PNG', 'image/png', 'png'], webp: ['WebP', 'image/webp', 'webp'] };
  const stem = n => String(n || 'picture').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'picture';
  async function onPictures(A, files, o = {}) {
    if (typeof A === 'string') A = list().find(x => x.name === A); if (!A) throw new Error('No such action');
    const fmt = FORMATS[o.format] || FORMATS.jpeg, keep = snapshot(), sel0 = sel, multi0 = new Set(multi || []), time0 = time, done = [], failed = [], used = new Map();
    try {
      for (const f of files) {
        const url = typeof f === 'string' ? f : URL.createObjectURL(f), name = typeof f === 'string' ? f.split('/').pop() : f.name;
        try {
          const im = new Image(); im.src = url; await im.decode().catch(() => { throw new Error('it is not a picture this browser can read'); });
          const W = im.naturalWidth, H = im.naturalHeight, id = '__action';
          S = fromSnapshot(keep); S.layers = []; S.w = W; S.h = H; S.assets[id] = { name, src: url, w: W, h: H }; im._src = url; IMG[id] = im; time = 0;
          const L = { id: uid++, type: 'image', name: stem(name), p: { ...DEFAULTS, x: W / 2, y: H / 2, w: W, h: H, asset: id }, keys: {}, in: 0, out: Math.max(1, S.dur || 1) }; S.layers.push(L);
          setSelection([L.id]); play(A, { quiet: true });
          const c = document.createElement('canvas'); c.width = S.w; c.height = S.h; renderScene(c.getContext('2d'), 0, 1, { frame: true, transparent: o.format === 'png' });
          const blob = await new Promise(r => c.toBlob(r, fmt[1], o.q ?? .92)); if (!blob) throw new Error(`this browser cannot write ${fmt[0]}`);
          let n = `${stem(name)}.${fmt[2]}`; const k = used.get(n) || 0; used.set(n, k + 1); if (k) n = n.replace(/(\.[^.]+)$/, ` ${k + 1}$1`);
          done.push({ file: n, blob, w: S.w, h: S.h }); delete IMG[id];
        } catch (e) { failed.push(`${name}: ${e.message}`); }
        finally { if (typeof f !== 'string') URL.revokeObjectURL(url); }
      }
    } finally { S = fromSnapshot(keep); time = time0; sel = sel0; multi = multi0; refresh(true, false); }
    if (done.length && o.save !== false) {
      if (done.length > 1) { const parts = await Promise.all(done.map(async d => [d.file, new Uint8Array(await d.blob.arrayBuffer())])); save1(new Blob([Cad.zip(parts)], { type: 'application/zip' }), `${stem(A.name)}.zip`); }
      else save1(done[0].blob, done[0].file);
    }
    if (failed.length) UI.alert(`${failed.length} of ${files.length} could not be done`, failed.join('\n'));
    else status(`Played ${A.name} on ${done.length} picture${done.length === 1 ? '' : 's'}`);
    return { done, failed };
  }

  // ----- files of actions to share -----
  const fileOf = As => JSON.stringify({ kind: 'riptide-actions', v: 1, actions: As }, null, 1);
  function read(text) {
    let d; try { d = JSON.parse(text); } catch { throw new Error('That file is not a set of actions (it is not JSON)'); }
    if (d?.kind !== 'riptide-actions' || !Array.isArray(d.actions)) throw new Error('That file is not a set of actions');
    const KINDS = new Set(['change', 'add', 'remove', 'canvas']), out = [];
    for (const A of d.actions.slice(0, 200)) {
      if (!A || typeof A.name !== 'string' || !Array.isArray(A.steps)) continue;
      const steps = A.steps.slice(0, 500).filter(s => s && KINDS.has(s.kind)).map(s => ({ ...s, set: s.set || {}, move: s.move || {}, keys: s.keys || {}, more: s.more || {}, layers: Array.isArray(s.layers) ? s.layers.filter(L => L && typeof L.type === 'string' && L.p && typeof L.p === 'object') : undefined }));
      for (const s of steps) for (const q of ['x', 'y', 'rotation']) if (s.move[q] != null && !isFinite(+s.move[q])) delete s.move[q];
      if (!steps.length) continue; const B = { name: A.name.slice(0, 60), steps, w: +A.w || S.w, h: +A.h || S.h };
      const i = list().findIndex(x => x.name === B.name); if (i >= 0) list()[i] = B; else list().push(B); out.push(B);
    }
    if (!out.length) throw new Error('That file has no actions'); return out;
  }
  const download = (text, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

  // ----- the window -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  let wrap = null, pick = 0, draw = null, fmt = 'jpeg';
  function open() {
    if (wrap) wrap.remove(); wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    draw = () => {
      if (!wrap) return; const As = list(); pick = Math.max(0, Math.min(pick, As.length - 1)); const A = rec ? { name: rec.name, steps: rec.steps } : As[pick];
      const steps = A ? A.steps.map((s, i) => `<li class="${s.off ? 'off' : ''}"><label><input type="checkbox" data-on="${i}" ${s.off ? '' : 'checked'}><span>${esc(words(s))}</span></label><button class="btn ghost ac-x" data-del="${i}" title="Take this step out">×</button></li>`).join('') : '';
      wrap.innerHTML = `<div class="modal actions"><h3>Actions</h3>
        ${rec ? `<p class="ac-rec"><span class="dot"></span>Recording ${esc(rec.name)}: work as usual, and each step shows here.</p>` : `<div class="ac-top"><select class="mfield ac-pick">${As.length ? As.map((x, i) => `<option value="${i}" ${i === pick ? 'selected' : ''}>${esc(x.name)}</option>`).join('') : '<option>No actions yet</option>'}</select><button class="btn" data-a="rec">Record a new one</button></div>`}
        <ol class="ac-steps">${steps || '<li class="none">No steps yet</li>'}</ol>
        ${!rec && A ? `<div class="ac-files"><span>Pictures saved as</span><div class="seg">${Object.entries(FORMATS).map(([k, [n]]) => `<button data-f="${k}" class="${fmt === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>` : ''}
        <div class="mbtns">${rec ? '<button class="btn primary" data-a="stop">Stop recording</button>' : `
          <button class="btn" data-a="open">Open…</button>${A ? '<button class="btn" data-a="save">Save to a file</button><button class="btn" data-a="delete">Delete</button><button class="btn" data-a="files">Play on pictures…</button><button class="btn primary" data-a="play">Play</button>' : ''}`}</div></div>`;
    };
    draw(); document.body.appendChild(wrap);
    wrap.addEventListener('pointerdown', e => { if (e.target === wrap) close(); });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    wrap.addEventListener('change', e => {
      if (e.target.classList.contains('ac-pick')) { pick = +e.target.value; draw(); return; }
      const i = e.target.dataset.on; if (i == null) return; const A = rec ? rec : list()[pick]; const s = A.steps[+i]; if (e.target.checked) delete s.off; else s.off = true; if (!rec) base(); draw();
    });
    wrap.addEventListener('click', async e => {
      const f = e.target.closest('[data-f]'); if (f) { fmt = f.dataset.f; draw(); return; }
      const d = e.target.closest('[data-del]'); if (d) { const A = rec ? rec : list()[pick]; A.steps.splice(+d.dataset.del, 1); if (!rec) base(); draw(); return; }
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, A = list()[pick];
      if (a === 'rec') { const n = await UI.prompt('Name the action', `Action ${list().length + 1}`, 'Record'); if (n != null) start(n); open(); }
      else if (a === 'stop') { const R = stop(); if (R) pick = list().indexOf(R); draw(); }
      else if (a === 'play') { try { play(A); } catch (err) { UI.alert('Actions', err.message); } }
      else if (a === 'delete') { if (await UI.dialog({ title: `Delete ${A.name}?`, body: 'Its steps are gone for good. Files you saved stay.', ok: 'Delete' })) { list().splice(pick, 1); base(); } open(); }
      else if (a === 'save') download(fileOf([A]), `${stem(A.name)}.riptide-actions.json`);
      else if (a === 'open') { const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' }); inp.onchange = async () => { const file = inp.files[0]; if (!file) return; try { const got = read(await file.text()); base(); pick = list().indexOf(got[0]); draw(); status(`Opened ${got.map(x => x.name).join(', ')}`); } catch (err) { UI.alert('Actions', err.message); } }; inp.click(); }
      else if (a === 'files') { const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: true }); inp.onchange = () => { const fs = [...inp.files]; if (fs.length) onPictures(A, fs, { format: fmt }); }; inp.click(); }
    });
  }
  function close() { wrap?.remove(); wrap = null; }
  COMMANDS.push({ group: 'Edit', label: 'Actions…', keys: [], run: open });
  COMMANDS.push({ group: 'Edit', label: 'Play the last action again', keys: [], run: () => { const A = list().at(-1); if (!A) return status('Record an action first (Actions…)'); play(A); } });
  if (typeof LAYER_MENU !== 'undefined') LAYER_MENU.push(L => L ? [{ label: 'Actions…', act: open }] : []);

  // a red dot over the canvas while recording
  (window.UI_MARKS ||= []).push((c, k) => {
    if (!rec) return; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#e8453c'; c.beginPath(); c.arc(c.canvas.width - 18, 18, 6, 0, Math.PI * 2); c.fill(); c.restore();
  });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    list_actions: () => ({ ok: true, actions: list().map(A => ({ name: A.name, steps: A.steps.map(s => ({ on: !s.off, does: words(s) })) })), recording: rec ? rec.name : null }),
    play_action: a => { const A = list().find(x => x.name === a?.name); if (!A) throw new Error(`No action ${a?.name}; there are: ${list().map(x => x.name).join(', ') || 'none'}`);
      const r = play(A, { layers: a.layers ? [].concat(a.layers) : null }); return { ok: true, message: `played ${A.name}: ${r.done} steps${r.skipped ? `, ${r.skipped} with nothing to work on` : ''}`, picked: r.picked }; },
  });
  return { start, stop, play, onPictures, words, read, fileOf, list, open, recording: () => rec };
})();
