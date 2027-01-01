// Fill from a spreadsheet: one design made again for each row of a spreadsheet (CSV, TSV or .xlsx), as name cards, lower
// thirds, price tags or certificates are. Fill from a spreadsheet… (the palette) opens one. Text with {{Column}} in it
// takes that column's value; a layer named the same as a column takes it whole: a text layer as its words, a picture
// layer as the project's picture of that file name, and any layer with a fill, when the value is a colour (#e8553d),
// as its fill. A bar over the canvas steps through the rows, each shown as it will come out; Export each row saves a
// picture of every row at the playhead, in one zip, named from the first column; Done puts every layer back as it
// was. A video of a row: show it, then Export as usual. The spreadsheet is kept with the project. Agents use
// data_merge.
const DataMerge = (() => {
  // ----- reading the file -----
  function parse(txt) {
    txt = String(txt || '').replace(/^\uFEFF/, '');
    const first = txt.split(/\r?\n/, 1)[0] || '', sep = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ',';
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < txt.length; i++) { const ch = txt[i];
      if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if (ch === '"' && cell === '') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(c => c.trim() !== '')) rows.push(row); row = []; }
      else cell += ch; }
    row.push(cell); if (row.some(c => c.trim() !== '')) rows.push(row);
    if (rows.length < 2) throw new Error('The spreadsheet needs a first row of column names and at least one row under it');
    const cols = rows[0].map((c, i) => c.trim() || `Column ${i + 1}`);
    return { cols, rows: rows.slice(1).map(r => cols.map((_, i) => (r[i] ?? '').trim())) };
  }
  // ----- which layers take what -----
  const key = s => String(s || '').trim().toLowerCase();
  const COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
  const assetNamed = v => { const k = key(v), bare = n => key(n).replace(/\.[a-z0-9]+$/, ''); for (const [id, A] of Object.entries(S.assets || {})) if (A && (key(A.name) === k || bare(A.name) === k || bare(A.name) === k.replace(/\.[a-z0-9]+$/, ''))) return id; return null; };
  function targets() {
    const M = S.merge, cols = M.cols.map(key), out = [];
    for (const L of S.layers) {
      const o = M.orig[L.id], tpl = o?.text ?? L.p.text, ci = cols.indexOf(key(L.name));
      if (L.type === 'text' && typeof tpl === 'string' && /\{\{[^}]+\}\}/.test(tpl)) out.push({ L, how: 'tpl' });
      else if (ci >= 0) out.push({ L, how: 'name', ci });
    }
    return out;
  }
  // a row put on the layers; the layers' own values are remembered the first time
  function show(k) {
    const M = S.merge; if (!M) throw new Error('No spreadsheet: open one with Fill from a spreadsheet…');
    M.row = Math.max(0, Math.min(M.rows.length - 1, k | 0)); const R = M.rows[M.row], byCol = new Map(M.cols.map((c, i) => [key(c), R[i]]));
    const missed = new Set();
    for (const t of targets()) { const L = t.L; M.orig[L.id] ||= { text: L.p.text, asset: L.p.asset, fill: L.p.fill };
      if (t.how === 'tpl') L.p.text = M.orig[L.id].text.replace(/\{\{([^}]+)\}\}/g, (m, c) => byCol.has(key(c)) ? byCol.get(key(c)) : (missed.add(c.trim()), m));
      else { const v = R[t.ci];
        if (L.type === 'text') L.p.text = v;
        else if (L.type === 'image') { const id = v ? assetNamed(v) : null; L.p.asset = id || M.orig[L.id].asset; if (v && !id) missed.add(`${L.name}: no picture called ${v}`); }
        else if ('fill' in L.p && COLOUR.test(v)) L.p.fill = v; } }
    refresh(true); bar(); return { row: M.row, missed: [...missed] };
  }
  function done() {
    const M = S.merge; if (!M) return;
    for (const L of S.layers) { const o = M.orig[L.id]; if (!o) continue; if (o.text !== undefined) L.p.text = o.text; if (o.asset !== undefined) L.p.asset = o.asset; if (o.fill !== undefined) L.p.fill = o.fill; }
    S.merge = null; commit(); refresh(true); bar();
  }
  function load(txt, name) {
    const D = parse(txt); if (S.merge) done();
    S.merge = { name: name || 'spreadsheet', cols: D.cols, rows: D.rows, row: 0, orig: {} };
    const r = show(0); commit();
    if (!targets().length) status(`${S.merge.name} has ${D.rows.length} rows, but no layer takes a column yet: put {{${D.cols[0]}}} in a text, or name a layer ${D.cols[0]}`);
    return r;
  }
  // ----- a picture of each row -----
  const fileOf = s => String(s || '').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80);
  async function exportRows(save = true) {
    const M = S.merge; if (!M) throw new Error('No spreadsheet: open one with Fill from a spreadsheet…');
    const keepRow = M.row, parts = [], seen = new Map();
    try {
      for (let k = 0; k < M.rows.length; k++) {
        show(k); await new Promise(r => setTimeout(r, 60));
        // pictures swapped in may still be loading
        for (let w = 0; w < 30 && S.layers.some(L => L.type === 'image' && !(imageFor(L.p.asset)?.complete ?? true)); w++) await new Promise(r => setTimeout(r, 100));
        const c = document.createElement('canvas'); c.width = S.w; c.height = S.h; renderScene(c.getContext('2d'), time, 1, { frame: true });
        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        let n = fileOf(M.rows[k][0]) || `row ${k + 1}`; const d = seen.get(n) || 0; seen.set(n, d + 1); if (d) n += ` (${d + 1})`;
        parts.push([`${String(k + 1).padStart(String(M.rows.length).length, '0')} ${n}.png`, new Uint8Array(await blob.arrayBuffer())]);
      }
    } finally { show(keepRow); }
    const zip = new Blob([Cad.zip(parts)], { type: 'application/zip' }), file = `${fileOf(M.name.replace(/\.[a-z]+$/i, '')) || 'rows'}.zip`;
    if (save) save1(zip, file);
    return { count: parts.length, file, zip, names: parts.map(p => p[0]) };
  }
  // ----- the bar over the canvas -----
  const stage = document.getElementById('stage');
  document.head.append(Object.assign(document.createElement('style'), { textContent: `
#mergebar{position:absolute;left:16px;top:52px;z-index:6;display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:10px 14px;background:var(--panel);border:1px solid var(--line-2);border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.45);max-width:calc(100% - 32px)}
#mergebar[hidden]{display:none}
#mergebar .lab{color:var(--dim);font-size:11px;white-space:nowrap}#mergebar .mrow{font-size:12px;white-space:nowrap;min-width:80px}#mergebar .grp{display:flex;align-items:center;gap:8px}` }));
  const el = Object.assign(document.createElement('div'), { id: 'mergebar', hidden: true }); stage?.append(el);
  function bar() {
    const M = S.merge; el.hidden = !M; el.dataset.sig = M ? `${M.name}|${M.row}|${M.rows.length}` : ''; if (!M) return;
    el.innerHTML = `<div class="grp"><span class="lab">${esc(M.name)}</span></div><div class="grp"><button class="tb small" data-m="prev" title="The row before">◀</button><span class="mrow">Row ${M.row + 1} of ${M.rows.length}</span><button class="tb small" data-m="next" title="The next row">▶</button></div>
      <div class="grp"><button class="tb small" data-m="export" title="A picture of every row at the playhead, in one zip">Export each row</button><button class="tb small" data-m="done" title="Put every layer back as it was">Done</button></div>`;
  }
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-m]'); if (!b || !S.merge) return; const m = b.dataset.m;
    if (m === 'prev' || m === 'next') { const r = show(S.merge.row + (m === 'next' ? 1 : -1)); status(`Row ${r.row + 1} of ${S.merge.rows.length}${r.missed.length ? `. Not found: ${r.missed.join(', ')}` : ''}`); return; }
    if (m === 'done') { done(); status('Every layer is back as it was'); return; }
    if (m === 'export') { b.disabled = true; try { const r = await exportRows(); status(`Saved a picture of each of the ${r.count} rows in ${r.file}`); } catch (err) { status(err.message); } finally { b.disabled = false; } }
  });
  // a CSV or TSV as it is; an office workbook (.xlsx) through sheets.js, its first sheet with anything in it
  const sheetText = async f => typeof Sheets !== 'undefined' && Sheets.isSheet(f) ? (await Sheets.textOfFile(f)).text : f.text();
  const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.csv,.tsv,.txt,.xlsx,text/csv,text/tab-separated-values' });
  picker.addEventListener('change', async () => { const f = picker.files?.[0]; picker.value = ''; if (!f) return;
    try { const r = load(await sheetText(f), f.name); status(`${f.name}: ${S.merge.rows.length} rows, showing row 1${r.missed.length ? `. Not found: ${r.missed.join(', ')}` : ''}`); } catch (err) { status(err.message); } });
  COMMANDS.push({ group: 'File', label: 'Fill from a spreadsheet… (one design for each row)', keys: [], run: () => picker.click() });
  // the bar follows the project: shown again when a project with a spreadsheet opens, hidden when it has none
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { const r = rendered.apply(this, a); const M = S.merge; if ((M ? `${M.name}|${M.row}|${M.rows.length}` : '') !== (el.dataset.sig || '')) bar(); return r; };
  Object.assign(LIVE.ops, {
    // CSV: the spreadsheet's text (a first row of column names); ROW: the row to show (1 is the first under the names);
    // EXPORT: a picture of each row, saved in one zip; DONE: every layer back as it was
    data_merge: async a => {
      if (a.done) { done(); return { ok: true, message: 'Every layer is back as it was' }; }
      let r = null;
      if (a.csv != null) r = load(String(a.csv), a.name || 'spreadsheet.csv');
      else if (a.xlsx != null || a.url != null) { const bytes = a.url ? new Uint8Array(await (await fetch(a.url)).arrayBuffer()) : Uint8Array.from(atob(a.xlsx), c => c.charCodeAt(0));
        const sh = Sheets.pick(await Sheets.read(bytes), a.sheet); r = load(Sheets.csv(sh.rows), a.name || 'spreadsheet.xlsx'); }
      if (a.row != null) { if (!S.merge) throw new Error('No spreadsheet: send csv first'); const k = +a.row; if (!(k >= 1 && k <= S.merge.rows.length)) throw new Error(`row is 1 to ${S.merge.rows.length}`); r = show(k - 1); }
      if (!S.merge) throw new Error('No spreadsheet: send csv first');
      const used = targets().map(t => t.L.name);
      if (a.export) { const x = await exportRows(true); return { ok: true, message: `Saved a picture of each of the ${x.count} rows in ${x.file}`, layers: used }; }
      return { ok: true, message: `${S.merge.name}: row ${S.merge.row + 1} of ${S.merge.rows.length} shown${r?.missed?.length ? `; not found: ${r.missed.join(', ')}` : ''}`, columns: S.merge.cols, layers: used };
    },
  });
  return { parse, load, show, done, exportRows, targets };
})();
