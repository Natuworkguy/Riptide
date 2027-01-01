// Smart bins: bins that fill themselves, as an editor's smart bins or a photo app's smart collections do. New smart
// bin… (the bin button over Media) asks for rules: at least so many stars, a colour label, tags, a kind (videos,
// pictures, sounds, models), words in the name, the camera a photo was taken with, whether it is used in the timeline
// yet, and how long a clip or sound is. The bin then shows whatever matches all of them, now and as media is added,
// rated or used; nothing is moved, so one picture can be in a bin and several smart bins at once. Edit smart bin…
// changes its rules. Agents use smart_bin.
const SmartBins = (() => {
  const KINDS = [['', 'Any kind'], ['video', 'Videos'], ['picture', 'Pictures'], ['sound', 'Sounds'], ['model', '3D models']];
  const kindOf = (it, sound) => sound ? 'sound' : it.kind === 'video' ? 'video' : it.kind === 'model' ? 'model' : 'picture';
  const keyOf = it => { for (const [k, a] of Object.entries(S.assets || {})) if (a === it) return ['a', k]; for (const [k, s] of Object.entries(S.sounds || {})) if (s === it) return ['s', k]; return null; };
  // what the timeline uses, worked out once a moment
  let usedAt = 0, used = null;
  function usedNow() {
    if (used && performance.now() - usedAt < 500) return used; used = new Set();
    const walk = ls => { for (const L of ls || []) { if (L.p?.asset) used.add('a:' + L.p.asset); if (L.p?.sound) used.add('s:' + L.p.sound); } };
    walk(S.layers); for (const pg of S.pages || []) if (pg.data) walk(pg.data.layers);
    for (const T of (S.audioTracks || [])) for (const c of T.clips || []) if (c.sound) used.add('s:' + c.sound);
    for (const pg of S.pages || []) for (const T of (pg.data?.audioTracks || [])) for (const c of T.clips || []) if (c.sound) used.add('s:' + c.sound);
    usedAt = performance.now(); return used;
  }
  // the camera a photo's details name, once read (they are read in the background the first time a rule asks)
  const cams = new Map();
  function cameraOf(it) {
    if (!it?.src || typeof Rating === 'undefined') return null;
    if (!cams.has(it.src)) { cams.set(it.src, null); Rating.details(it).then(d => { cams.set(it.src, d?.camera || ''); Bins.paint(); }).catch(() => cams.set(it.src, '')); }
    return cams.get(it.src);
  }
  const lengthOf = (it, sound) => +(sound ? it.dur ?? it.duration : it.dur) || 0;

  function match(rule, it, sound) {
    if (!rule || !it) return false;
    if (rule.stars && (+it.rating || 0) < rule.stars) return false;
    if (rule.label && it.label !== rule.label) return false;
    if (rule.kind && kindOf(it, sound) !== rule.kind) return false;
    if (rule.tags?.length) { const have = (it.tags || []).map(t => String(t).toLowerCase()); if (!rule.tags.every(t => have.includes(String(t).toLowerCase()))) return false; }
    if (rule.name && !String(it.name || '').toLowerCase().includes(String(rule.name).toLowerCase())) return false;
    if (rule.camera) { const c = cameraOf(it); if (!c || !c.toLowerCase().includes(String(rule.camera).toLowerCase())) return false; }
    if (rule.used) { const k = keyOf(it), u = k ? usedNow().has(k[0] + ':' + k[1]) : false; if (rule.used === 'used' ? !u : u) return false; }
    if (rule.longer && !(lengthOf(it, sound) > rule.longer)) return false;
    if (rule.shorter && !(lengthOf(it, sound) > 0 && lengthOf(it, sound) < rule.shorter)) return false;
    return true;
  }
  window.SMART_MATCH = match;
  // a rule from loose words: stars 0 to 5, a label, a kind, tags as a list or words, and the rest
  function clean(r = {}) {
    const out = {}, labels = (typeof Rating !== 'undefined' ? Rating.LABELS : []).map(l => l[0]);
    if (+r.stars > 0) out.stars = Math.max(1, Math.min(5, Math.round(+r.stars)));
    if (r.label) { if (!labels.includes(r.label)) throw new Error(`label is ${labels.join(', ')}`); out.label = r.label; }
    if (r.kind) { if (!KINDS.some(k => k[0] === r.kind)) throw new Error(`kind is ${KINDS.slice(1).map(k => k[0]).join(', ')}`); out.kind = r.kind; }
    const tags = (Array.isArray(r.tags) ? r.tags : String(r.tags || '').split(',')).map(t => String(t).trim()).filter(Boolean); if (tags.length) out.tags = tags;
    for (const k of ['name', 'camera']) if (String(r[k] || '').trim()) out[k] = String(r[k]).trim().slice(0, 60);
    if (r.used) { if (!['used', 'unused'].includes(r.used)) throw new Error('used is used or unused'); out.used = r.used; }
    for (const k of ['longer', 'shorter']) if (+r[k] > 0) out[k] = +(+r[k]).toFixed(2);
    if (!Object.keys(out).length) throw new Error('Give the smart bin at least one rule');
    return out;
  }
  const describe = r => [r.stars && `${'★'.repeat(r.stars)}${r.stars < 5 ? ' and up' : ''}`, r.label && `${r.label} label`, r.kind && KINDS.find(k => k[0] === r.kind)[1].toLowerCase(),
    r.tags?.length && `tagged ${r.tags.join(' and ')}`, r.name && `named with "${r.name}"`, r.camera && `from a ${r.camera}`, r.used && (r.used === 'used' ? 'used in the timeline' : 'not used yet'),
    r.longer && `longer than ${r.longer} s`, r.shorter && `shorter than ${r.shorter} s`].filter(Boolean).join(', ');

  function make(name, rule) { const b = Bins.add(name, { rule: clean(rule) }); Bins.show(b.id); return b; }
  function edit(q, rule, name) { const b = (S.bins || []).find(x => x.id === q || x.name === q); if (!b?.rule) throw new Error(`No smart bin ${JSON.stringify(q)}`);
    b.rule = clean(rule); if (name && name !== b.name) Bins.rename(b.id, name); commit(); Bins.paint(); return b; }
  const count = b => Bins.items().filter(([, it, snd]) => match(b.rule, it, snd)).length;

  // ----- the window -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function open(b = null) {
    const r = b?.rule || {}, labels = typeof Rating !== 'undefined' ? Rating.LABELS : [];
    const w = document.createElement('div'); w.className = 'modal-wrap';
    w.innerHTML = `<div class="modal smartbin"><h3>${b ? 'Edit smart bin' : 'New smart bin'}</h3>
      <div class="sb-grid">
        <label>Name</label><input class="mfield" data-k="bname" value="${esc(b?.name || '')}" placeholder="Picks">
        <label>Stars</label><select class="mfield" data-k="stars">${[0, 1, 2, 3, 4, 5].map(n => `<option value="${n}" ${(r.stars || 0) === n ? 'selected' : ''}>${n ? '★'.repeat(n) + (n < 5 ? ' and up' : '') : 'Any'}</option>`).join('')}</select>
        <label>Label</label><select class="mfield" data-k="label"><option value="">Any</option>${labels.map(([v, l]) => `<option value="${v}" ${r.label === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label>Kind</label><select class="mfield" data-k="kind">${KINDS.map(([v, l]) => `<option value="${v}" ${(r.kind || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label>Tags</label><input class="mfield" data-k="tags" value="${esc((r.tags || []).join(', '))}" placeholder="beach, sunset">
        <label>Name has</label><input class="mfield" data-k="name" value="${esc(r.name || '')}">
        <label>Camera</label><input class="mfield" data-k="camera" value="${esc(r.camera || '')}" placeholder="from a photo's details">
        <label>Timeline</label><select class="mfield" data-k="used"><option value="">Used or not</option><option value="used" ${r.used === 'used' ? 'selected' : ''}>Used in the timeline</option><option value="unused" ${r.used === 'unused' ? 'selected' : ''}>Not used yet</option></select>
        <label>Longer than s</label><input class="mfield" type="number" min="0" step="0.5" data-k="longer" value="${r.longer || ''}">
      </div>
      <p class="sb-note"></p>
      <div class="mbtns"><button class="btn primary" data-a="ok">${b ? 'Save' : 'Make'}</button><button class="btn" data-a="x">Cancel</button></div></div>`;
    document.body.appendChild(w);
    const val = k => w.querySelector(`[data-k=${k}]`).value, rule = () => ({ stars: +val('stars'), label: val('label'), kind: val('kind'), tags: val('tags'), name: val('name'), camera: val('camera'), used: val('used'), longer: +val('longer') });
    const note = w.querySelector('.sb-note'), live = () => { try { const x = clean(rule()); note.textContent = `${Bins.items().filter(([, it, s]) => match(x, it, s)).length} match now: ${describe(x)}`; } catch (e) { note.textContent = e.message; } };
    w.addEventListener('input', live); w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') w.remove(); });
    w.addEventListener('click', e => { const a = e.target.closest('button')?.dataset.a; if (a === 'x' || e.target === w) w.remove();
      if (a === 'ok') { try { const nm = val('bname').trim() || 'Smart bin'; const x = b ? edit(b.id, rule(), nm) : make(nm, rule()); w.remove(); status(`${x.name}: ${count(x)} match (${describe(x.rule)})`); } catch (err) { note.textContent = err.message; } } });
    live(); w.querySelector('[data-k=bname]').focus();
  }
  document.head.append(Object.assign(document.createElement('style'), { textContent:
    `.sb-grid{display:grid;grid-template-columns:auto 1fr;gap:8px 12px;align-items:center;margin:12px 0}.sb-grid .mfield{margin:0}.sb-grid label{color:var(--dim);font-size:12px}
     .sb-note{margin:4px 0 14px;color:var(--dim);font-size:12px;min-height:16px}.smartbin .mbtns{justify-content:flex-start;gap:8px}` }));
  (window.BIN_MENU_ITEMS ||= []).push(() => {
    const cur = (S.bins || []).find(b => b.rule && b.id === Bins.view);
    return [{ value: 'smart:new', label: 'New smart bin…', group: 'Bins in this project', run: () => open() },
      ...(cur ? [{ value: 'smart:edit', label: `Edit ${cur.name}…`, group: 'Bins in this project', run: () => open(cur) }] : [])];
  });
  LIVE.ops.smart_bin = async a => {
    const act = a?.action || 'add';
    if (act === 'list') return { ok: true, smart_bins: (S.bins || []).filter(b => b.rule).map(b => ({ id: b.id, name: b.name, rules: b.rule, says: describe(b.rule), matches: count(b) })) };
    if (act === 'add') { const b = make(a.name || 'Smart bin', a.rules || a); return { ok: true, bin: b.id, message: `${b.name}: ${count(b)} match (${describe(b.rule)})` }; }
    if (act === 'edit') { const b = edit(a.bin, a.rules || {}, a.name); return { ok: true, bin: b.id, message: `${b.name}: ${count(b)} match (${describe(b.rule)})` }; }
    if (act === 'show') { const b = (S.bins || []).find(x => (x.id === a.bin || x.name === a.bin) && x.rule); if (!b) throw new Error(`No smart bin ${JSON.stringify(a.bin)}`); Bins.show(b.id);
      return { ok: true, bin: b.id, items: Bins.items().filter(([, it, s]) => match(b.rule, it, s)).map(([k, it]) => ({ key: k, name: it.name })) }; }
    throw new Error('action is list, add, edit or show');
  };
  return { match, clean, describe, make, edit, open, count };
})();
