// ---------- Controls and templates ----------
// Controls are the few settings of a design that someone else should change: right-click a setting in the panel
// (a title's words, a colour, a speed) and Add to controls, or add it to a control already there, so one control
// sets the same thing on several layers at once. The Controls card (the palette, or the button on the canvas) shows
// only those, named as you like, for anyone to change without finding their way round the layers. Save as a
// template… keeps the project with its controls as a .riptemplate; Add a template… drops one into any project, fitted
// to its canvas and starting at the playhead, with its controls on the card. A setting with keys cannot be a control.
// Agents use list_controls, set_control and add_control.
const Controls = (() => {
  const list = () => (S.controls ||= []);
  const layer = id => S.layers.find(L => L.id === id) || null;
  const kindOf = (k, v) => COLORS.includes(k) ? 'colour' : FRAME_CHOICES[k] ? 'choice' : typeof v === 'boolean' ? 'toggle' : typeof v === 'number' ? 'number' : 'text';
  const valueOf = c => { for (const [id, k] of c.refs) { const L = layer(id); if (L) return L.p[k]; } return null; };
  const live = c => c.refs.filter(([id]) => layer(id));
  function set(c, v) {
    if (c.kind === 'number') { v = +v; if (!isFinite(v)) throw new Error(`${c.label} takes a number`); }
    if (c.kind === 'toggle') v = v === true || v === 'true' || v === 1 || v === '1' || v === 'on';
    if (c.kind === 'choice' && !c.choices.some(ch => ch[0] === v)) { const by = c.choices.find(ch => String(ch[1]).toLowerCase() === String(v).toLowerCase()); if (!by) throw new Error(`${c.label} is one of ${c.choices.map(ch => ch[1]).join(', ')}`); v = by[0]; }
    if (c.kind === 'colour' && !isColor(resolveColor(String(v))) && !/^var\(--/.test(String(v))) throw new Error(`${c.label} takes a colour like #e8553d`);
    for (const [id, k] of live(c)) layer(id).p[k] = v;
  }
  function add(L, k, into) {
    if (!L || !(k in L.p)) throw new Error('Pick a setting of a layer');
    if (L.keys[k]?.length) throw new Error(`${LABEL[k] || k} has keys: take them off to make it a control`);
    const kind = kindOf(k, L.p[k]);
    if (into) { if (into.kind !== kind) throw new Error(`${into.label} is a ${into.kind} control; ${LABEL[k] || k} is a ${kind}`);
      if (!into.refs.some(([id, p]) => id === L.id && p === k)) into.refs.push([L.id, k]); set(into, valueOf(into)); return into; }
    let label = `${L.name} ${String(LABEL[k] || k).replace(/[%°]/g, '').trim().toLowerCase()}`.trim(); const names = new Set(list().map(c => c.label));
    for (let n = 2; names.has(label); n++) label = label.replace(/ \d+$/, '') + ' ' + n;
    const c = { id: Math.max(0, ...list().map(x => x.id)) + 1, label, kind, refs: [[L.id, k]], ...(kind === 'choice' ? { choices: FRAME_CHOICES[k] } : {}) };
    list().push(c); return c;
  }
  const remove = (L, k) => { for (const c of list()) c.refs = c.refs.filter(([id, p]) => !(id === L.id && p === k)); S.controls = list().filter(c => c.refs.length); };
  const tidy = () => { if (!S.controls) return; for (const c of S.controls) c.refs = live(c); S.controls = S.controls.filter(c => c.refs.length); };

  // ----- the card on the canvas -----
  document.head.append(Object.assign(document.createElement('style'), { textContent: `#ctlcard{position:absolute;right:16px;top:52px;z-index:6;width:272px;max-height:70%;overflow:auto;display:flex;flex-direction:column;gap:12px;padding:12px 14px;background:var(--panel);border:1px solid var(--line-2);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
#ctlcard .head{display:flex;align-items:center;gap:8px}#ctlcard .head b{font-size:12px;flex:1}#ctlcard .ctl{display:flex;flex-direction:column;gap:6px}#ctlcard .ctl .top{display:flex;align-items:center;gap:8px}
#ctlcard .ctl label{font-size:11px;color:var(--dim);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#ctlcard .ctl input[type=text],#ctlcard .ctl textarea,#ctlcard .ctl select{width:100%;box-sizing:border-box}
#ctlcard .ctl textarea{resize:vertical;min-height:34px}#ctlcard .note{font-size:11px;color:var(--dim);margin:0}#ctlcard .btns{display:flex;gap:8px;justify-content:flex-start;flex-wrap:wrap}#ctlbtn{position:absolute;right:16px;top:52px;z-index:6}
#ctlcard[hidden],#ctlbtn[hidden]{display:none!important}` }));
  const stage = document.getElementById('stage');
  const card = Object.assign(document.createElement('div'), { id: 'ctlcard', hidden: true }); stage?.append(card);
  const btn = Object.assign(document.createElement('button'), { id: 'ctlbtn', className: 'tb small', hidden: true, textContent: 'Controls' }); stage?.append(btn);
  let open = false;
  function draw() {
    tidy(); const cs = list(); btn.hidden = !cs.length || open; card.hidden = !open;
    if (!open) return;
    const field = c => { const v = valueOf(c), a = `data-ctl="${c.id}"`;
      if (c.kind === 'colour') return `<input type="color" ${a} value="${esc(resolveColor(v) || '#000000').slice(0, 7)}">`;
      if (c.kind === 'toggle') return `<input type="checkbox" ${a}${v ? ' checked' : ''}>`;
      if (c.kind === 'choice') return `<select ${a}>${c.choices.map(([k, l]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      if (c.kind === 'number') return `<input type="text" inputmode="decimal" ${a} value="${esc(String(Math.round(+v * 1000) / 1000))}">`;
      return String(v).length > 28 || String(v).includes('\n') ? `<textarea ${a} rows="2">${esc(v ?? '')}</textarea>` : `<input type="text" ${a} value="${esc(v ?? '')}">`; };
    card.innerHTML = `<div class="head"><b>Controls</b><button class="tb small" data-ctlclose="1">Close</button></div>` + (cs.length ? cs.map(c =>
      `<div class="ctl"><div class="top"><label title="${esc(c.label)}${c.refs.length > 1 ? ` (sets ${c.refs.length} layers)` : ''}">${esc(c.label)}</label><button class="tb small" data-ctlname="${c.id}">Rename</button><button class="tb small" data-ctlrm="${c.id}">Remove</button></div>${field(c)}</div>`).join('')
      : `<p class="note">No controls yet. Right-click a setting in the panel and Add to controls.</p>`)
      + `<div class="btns"><button class="tb small" data-ctlsave="1">Save as a template…</button></div>`;
  }
  const byId = id => list().find(c => c.id === +id);
  card.addEventListener('pointerdown', e => e.stopPropagation());
  card.addEventListener('input', e => { const t = e.target.closest('[data-ctl]'); if (!t) return; const c = byId(t.dataset.ctl); if (!c) return;
    try { set(c, t.type === 'checkbox' ? t.checked : t.value); render(); } catch (err) { if (c.kind !== 'number') status(err.message); } });
  card.addEventListener('change', e => { if (e.target.closest('[data-ctl]')) { commit(); refresh(true); } });
  card.addEventListener('click', async e => {
    if (e.target.closest('[data-ctlclose]')) { open = false; draw(); return; }
    if (e.target.closest('[data-ctlsave]')) return saveTemplate();
    const rn = e.target.closest('[data-ctlname]'), rm = e.target.closest('[data-ctlrm]');
    if (rn) { const c = byId(rn.dataset.ctlname); const name = await UI.prompt('Name this control', c.label, 'Rename'); if (name && name.trim()) { c.label = name.trim(); commit(); draw(); } }
    if (rm) { S.controls = list().filter(c => c.id !== +rm.dataset.ctlrm); commit(); draw(); }
  });
  btn.addEventListener('click', () => { open = true; draw(); });
  const show = () => { open = true; draw(); };
  // the card follows the project: drawn again when its controls or their values change
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { const r = rendered.apply(this, a); const sig = JSON.stringify((S.controls || []).map(c => [c.id, c.label, c.refs.length, valueOf(c)])) + open;
    if (sig !== card.dataset.sig && !card.contains(document.activeElement)) { card.dataset.sig = sig; draw(); } else if (!S.controls?.length && !btn.hidden) draw(); return r; };

  // ----- right-click a setting in the panel -----
  (window.CONTEXT_MENUS ||= []).push(e => {
    const row = e.target.closest?.('#props .row[data-row]'), L = cur(); if (!row || !L) return null;
    const k = row.dataset.row; if (!(k in L.p)) return null;
    const kind = kindOf(k, L.p[k]), here = list().filter(c => c.refs.some(([id, p]) => id === L.id && p === k)), same = list().filter(c => c.kind === kind && !here.includes(c));
    const go = f => () => { try { f(); commit(); show(); } catch (err) { status(err.message); } };
    return [{ head: LABEL[k] || k },
      here.length ? { label: 'Remove from controls', act: go(() => remove(L, k)) } : { label: 'Add to controls', act: go(() => add(L, k)) },
      ...(same.length && !here.length ? [{ label: 'Add to a control', sub: same.map(c => ({ label: c.label, act: go(() => add(L, k, c)) })) }] : [])];
  });

  // ----- templates: the project with its controls, saved, and dropped into another project -----
  async function saveTemplate() {
    if (!list().length) return status('Add a control first, so the template has something to change');
    const d = JSON.parse(await serialize()); d.template = { controls: list().length };
    const name = `${(projectName || 'Template').replace(/[\\/:*?"<>|]+/g, '-')}.riptemplate`;
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/x-riptide+json' })), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); status(`Saved ${name} with ${list().length} control${list().length === 1 ? '' : 's'}`);
    return { file: name, json: d };
  }
  const SIZED = ['w', 'h', 'size', 'strokeWidth', 'radius', 'blur', 'shadow', 'spacing', 'w0', 'h0', 'wrapW', 'patSize'], PLACED = { x: 'x', y: 'y', ax: 'x', ay: 'y' };
  function addTemplate(d, at = time) {
    const tp = d.format === 'riptide' ? d.project : d; if (!tp || !Array.isArray(tp.layers)) throw new Error('That file is not a Riptide template');
    commit(); const h0 = hi, empty = !S.layers.length;
    if (empty && tp.w > 0 && tp.h > 0) { resizeComp(tp.w, tp.h, 'keep'); }
    const k = Math.min(S.w / (tp.w || S.w), S.h / (tp.h || S.h)), ox = (tp.w || S.w) / 2, oy = (tp.h || S.h) / 2, mx = v => (v - ox) * k + S.w / 2, my = v => (v - oy) * k + S.h / 2, t0 = empty ? 0 : at;
    // the template's pictures and fonts, kept apart from the project's own when a name is taken
    const aMap = {}; S.assets ||= {};
    for (const [id, A] of Object.entries(tp.assets || {})) { let nid = id; if (S.assets[id] && S.assets[id].src !== A.src) { let n = 2; while (S.assets[`${id}_${n}`]) n++; nid = `${id}_${n}`; } aMap[id] = nid; if (!S.assets[nid]) S.assets[nid] = A; }
    if (tp.fonts) { Fonts.adopt?.(tp.fonts); S.fonts = [...(S.fonts || []), ...tp.fonts.filter(f => !(S.fonts || []).some(g => g.name === f.name))]; }
    // the layers, with new ids, and the links between them carried over
    const idMap = {}; for (const L of tp.layers) idMap[L.id] = uid++;
    const made = tp.layers.map(L0 => { const L = JSON.parse(JSON.stringify(L0)); L.id = idMap[L0.id]; L.p = { ...DEFAULTS, ...L.p }; L.keys ||= {};
      if (L.parent != null) L.parent = idMap[L.parent] ?? null;
      for (const p of ['link', 'blendA', 'blendB', 'flFrom']) if (L.p[p] != null && L.p[p] !== '' && idMap[+L.p[p]] != null) L.p[p] = typeof L.p[p] === 'string' ? String(idMap[+L.p[p]]) : idMap[+L.p[p]];
      for (const p of ['asset', 'patAsset']) if (L.p[p] && aMap[L.p[p]]) L.p[p] = aMap[L.p[p]];
      const fit = (p, v) => typeof v !== 'number' ? v : PLACED[p] ? (PLACED[p] === 'x' ? mx(v) : my(v)) : SIZED.includes(p) ? v * k : v;
      for (const p of Object.keys(L.p)) L.p[p] = fit(p, L.p[p]);
      for (const [p, ks] of Object.entries(L.keys)) for (const key of ks || []) { key.v = fit(p, key.v); key.t = (+key.t || 0) + t0; }
      // in time: from the playhead, as long as it lasted in the template
      if (t0) { L.in = (L.in ?? 0) + t0; L.out = (L.out ?? tp.dur ?? S.dur) + t0; }
      return L; });
    S.layers.push(...made); S.dur = Math.max(S.dur, t0 + (tp.dur || 0));
    // its controls, beside the project's own
    const names = new Set(list().map(c => c.label));
    for (const c0 of tp.controls || []) { const c = JSON.parse(JSON.stringify(c0)); c.id = Math.max(0, ...list().map(x => x.id)) + 1; c.refs = c.refs.map(([id, p]) => [idMap[id], p]).filter(([id]) => id != null);
      let label = c.label; for (let n = 2; names.has(label); n++) label = `${c.label} ${n}`; c.label = label; names.add(label); if (c.refs.length) list().push(c); }
    tidyGroups(); setSelection(made.filter(L => L.parent == null).map(L => L.id)); refresh(true); commit();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    if ((tp.controls || []).length) show();
    status(`Added a template: ${made.length} layer${made.length === 1 ? '' : 's'}${(tp.controls || []).length ? `, ${tp.controls.length} control${tp.controls.length === 1 ? '' : 's'} on the Controls card` : ''}`);
    return { layers: made.length, controls: (tp.controls || []).length, scale: Math.round(k * 1000) / 1000, starts_at: t0 };
  }
  const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.riptemplate,.rip' });
  picker.addEventListener('change', async () => { const f = picker.files?.[0]; picker.value = ''; if (!f) return; try { addTemplate(JSON.parse(await f.text())); } catch (e) { UI.alert('Could not add ' + f.name, e.message); } });
  (window.FILE_OPENERS ||= []).push({ takes: f => /\.riptemplate$/i.test(f.name), accept: '.riptemplate', open: async files => { for (const f of files.filter(x => /\.riptemplate$/i.test(x.name))) { try { addTemplate(JSON.parse(await f.text())); } catch (e) { UI.alert('Could not add ' + f.name, e.message); } } } });
  COMMANDS.push({ group: 'File', label: 'Controls (the settings picked for anyone to change)', keys: [], run: show });
  COMMANDS.push({ group: 'File', label: 'Save as a template… (with its controls)', keys: [], run: saveTemplate });
  COMMANDS.push({ group: 'File', label: 'Add a template…', keys: [], run: () => picker.click() });

  // ----- agents -----
  const find = v => list().find(c => c.id === +v) || list().find(c => c.label.toLowerCase() === String(v).toLowerCase());
  Object.assign(LIVE.ops, {
    list_controls: () => ({ ok: true, controls: list().map(c => ({ id: c.id, label: c.label, kind: c.kind, value: valueOf(c), layers: live(c).map(([id, p]) => `${layer(id).name}: ${LABEL[p] || p}`), ...(c.choices ? { choices: c.choices.map(ch => ch[0]) } : {}) })) }),
    set_control: a => { const vals = a.values || { [a.control]: a.value }; const done = [];
      for (const [name, v] of Object.entries(vals)) { const c = find(name); if (!c) throw new Error(`No control ${JSON.stringify(name)}: the controls are ${list().map(x => x.label).join(', ') || 'none yet'}`); set(c, v); done.push(c.label); }
      commit(); refresh(true); return { ok: true, message: `set ${done.join(', ')}` }; },
    add_control: a => { const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      const into = a.into != null ? find(a.into) : null; if (a.into != null && !into) throw new Error(`No control ${JSON.stringify(a.into)}`);
      const c = add(L, a.setting, into); if (a.label && !into) c.label = String(a.label); commit(); draw(); return { ok: true, control: c.label, kind: c.kind }; },
    remove_control: a => { const c = find(a.control); if (!c) throw new Error(`No control ${JSON.stringify(a.control)}`); S.controls = list().filter(x => x !== c); commit(); draw(); return { ok: true }; },
    save_template: async () => { const r = await saveTemplate(); return { ok: true, file: r.file, template: JSON.stringify(r.json) }; },
    add_template: a => ({ ok: true, ...addTemplate(typeof a.template === 'string' ? JSON.parse(a.template) : a.template, a.at != null ? beatTime(a.at) : time) }),
  });
  return { add, set, remove, list, show, saveTemplate, addTemplate, valueOf };
})();
