// Tables: rows and columns of words as one layer, as in a layout, slide or word-processing app. Add a table (the
// palette, or Add), or Table from a spreadsheet… (a .csv or .xlsx file). Its Cells are typed in its panel a row to a
// line, the cells split by a tab (as pasted from a spreadsheet) or by | (\| for a | itself); a cell that is only <
// joins the one on its left, and one that is only ^ joins the one above. Double-click a cell to type in it (Tab and
// Shift+Tab go to the next and last cell, Enter ends a line with Shift and the cell without, Esc leaves it as it was),
// and right-click it to put rows and columns in or take them out. Header rows are bold, on their own fill; Bands
// colour every other row; Lines draws all the cell lines, the rows only, the outside or none; Columns gives their
// widths as shares ("2 1 1"), or each fits its words; numbers sit to the right when Numbers right is on. Words wrap in
// their cells and rows grow to fit them, and the table is at least as tall as its box. Grow in shows the rows one
// after another from where the layer starts. A cell that starts with = works itself out (calc.js): =SUM(B2:B4),
// =B2*C2, =AVERAGE(ABOVE); the cell shows the result, and the formula is what you type and edit. Save as a
// spreadsheet… writes the table as a .xlsx with its formulas kept, and a .xlsx's own formulas come in with it. Agents
// use table, table_cell and table_sheet.
const Table = (() => {
  const KEYS = ['tcells', 'thead', 'tfill', 'theadFill', 'tband', 'ttext', 'theadText', 'tline', 'tlineW', 'tgrid', 'tcols', 'tpad', 'tsize', 'font', 'talign', 'tnum', 'tradius', 'tgrow'];
  Object.assign(DEFAULTS, { tcells: 'Plan | Price | Seats\nStarter | 9 | 1\nTeam | 29 | 10\nStudio | 79 | 50', thead: 1, tfill: '#ffffff', theadFill: '#1f2430', tband: '#f3f5f8',
    ttext: '#1f2430', theadText: '#ffffff', tline: '#d5dae2', tlineW: 1, tgrid: 'rows', tcols: '', tpad: 14, tsize: 28, talign: 'left', tnum: true, tradius: 10, tgrow: 0 });
  Object.assign(LABEL, { tcells: 'Cells', thead: 'Header rows', tfill: 'Cell fill', theadFill: 'Header fill', tband: 'Bands', ttext: 'Text colour', theadText: 'Header text',
    tline: 'Line colour', tlineW: 'Line width', tgrid: 'Lines', tcols: 'Columns', tpad: 'Cell padding', tsize: 'Text size', talign: 'Align', tnum: 'Numbers right', tradius: 'Corners', tgrow: 'Grow in s' });
  FRAME_CHOICES.tgrid = [['all', 'All'], ['rows', 'Rows'], ['header', 'Under the header'], ['outer', 'Outside'], ['none', 'None']];
  FRAME_CHOICES.talign = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']];
  PROPS.table = [...FLAT, 'w', 'h', ...KEYS, ...PHYS];
  GROUPS.splice(1, 0, ['Table', KEYS]);
  (window.GROUP_SHOW ||= {}).Table = L => L.type === 'table';
  COLORS.push('tfill', 'theadFill', 'tband', 'ttext', 'theadText', 'tline'); FLAGS.add('tnum');
  NEW_LAYER.table = { w: 760, h: 300, name: 'Table' };
  const BASE = () => { const { name, ...p } = NEW_LAYER.table; return p; };
  FRAMED_TYPES.add('table');
  TEXT_P.push('tcells', 'tcols');
  ICON.table = ic('<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M2.5 9.8h11M6.2 3v10M9.8 3v10"/>');
  window.DRAW_TYPES ||= {};
  // its cells in a box of a few lines across the panel (a module's own text boxes: window.TEXT_AREAS, name to rows)
  (window.TEXT_AREAS ||= new Map()).set('tcells', 5);
  const wide = (window.WIDE_PROPS ||= new Set()); for (const k of ['tcells', 'tgrid', 'tcols', 'font', 'talign']) wide.add(k);

  // ----- the cells -----
  const split = line => line.includes('\t') ? line.split('\t') : line.split(/(?<!\\)\|/).map(s => s.trim().replace(/\\\|/g, '|'));
  // a line left empty at the very end is no row (an empty row is written as a space)
  function rows(o) { const lines = String(o.tcells ?? '').replace(/\r/g, '').split('\n'); if (lines.length > 1 && lines.at(-1) === '') lines.pop(); const R = lines.map(split); const n = Math.max(1, ...R.map(r => r.length)); return R.map(r => [...r, ...Array(n - r.length).fill('')]); }
  const joinRow = r => r.map(c => String(c).replace(/\n/g, ' ').replace(/\|/g, '\\|')).join(' | ');
  const write = R => R.map(r => joinRow(r) || ' ').join('\n');
  // which cells a cell covers: {r, c, rs, cs} for each cell that is not joined into another
  function spans(R) {
    const n = R[0].length, out = [], owner = R.map(r => r.map(() => null));
    for (let r = 0; r < R.length; r++) for (let c = 0; c < n; c++) {
      const v = R[r][c].trim();
      if (v === '<' && c > 0 && owner[r][c - 1]) { const o = owner[r][c - 1]; if (o.r === r) { o.cs = Math.max(o.cs, c - o.c + 1); owner[r][c] = o; continue; } }
      if (v === '^' && r > 0 && owner[r - 1][c]) { const o = owner[r - 1][c]; if (o.c === c) { o.rs = Math.max(o.rs, r - o.r + 1); owner[r][c] = o; continue; } }
      const S0 = { r, c, rs: 1, cs: 1, text: R[r][c], raw: R[r][c] }; owner[r][c] = S0; out.push(S0);
    }
    // formulas show what they work out to
    const sh = sheetOf(R); if (sh) for (const x of out) x.text = sh.shown(x.r, x.c);
    return out;
  }
  // the worked-out cells of a table with formulas in it (or a cell typed as words with a ' in front), kept for its cells
  const SHEETS = new Map();
  function sheetOf(R) {
    if (typeof Calc === 'undefined' || !R.some(r => r.some(v => /^\s*[=']/.test(v)))) return null;
    const k = R.map(r => r.join('\u0001')).join('\u0002'); let sh = SHEETS.get(k);
    if (!sh) { sh = Calc.sheet(R); SHEETS.set(k, sh); if (SHEETS.size > 40) SHEETS.delete(SHEETS.keys().next().value); }
    return sh;
  }
  const NUM = /^[-+−]?\s*[$€£¥]?\s*[\d.,\s]*\d[\d.,]*\s*(%|[kKmMbB])?$/;
  const fontOf = (o, head) => ({ font: o.font || 'Inter', weight: head ? 700 : 400, italic: false, size: Math.max(4, +o.tsize || 28), spacing: 0 });
  // words wrapped to width W in the context's font: lines
  function wrap(c, text, W) {
    const out = []; for (const para of String(text).split('\n')) { let line = '';
      for (const w of para.split(/(\s+)/)) { if (!w) continue; const t = line + w; if (line && c.measureText(t.trimEnd()).width > W) { out.push(line.trimEnd()); line = w.trimStart(); } else line = t; }
      out.push(line.trimEnd()); }
    return out;
  }
  const C = document.createElement('canvas').getContext('2d');
  // where everything goes: column edges, row edges, and each cell's lines
  function layout(o) {
    const R = rows(o), n = R[0].length, W = Math.abs(o.w), H = Math.abs(o.h), pad = Math.max(0, +o.tpad || 0), head = Math.max(0, Math.min(R.length, Math.round(+o.thead || 0)));
    const sz = Math.max(4, +o.tsize || 28), lh = sz * 1.3, cells = spans(R);
    // column widths: the shares given, or each as wide as its widest words
    let share = String(o.tcols || '').split(/[\s,]+/).map(Number).filter(v => v > 0);
    if (share.length < n) {
      const nat = Array(n).fill(sz * 1.5);
      for (const x of cells) if (x.cs === 1) { setFont(C, fontOf(o, x.r < head)); const wd = Math.max(...String(x.text).split('\n').map(s => C.measureText(s).width)); nat[x.c] = Math.max(nat[x.c], Math.min(wd, W * .6) + 2 * pad); }
      share = share.length ? [...share, ...nat.slice(share.length).map(v => v / (nat.reduce((a, b) => a + b, 0) / n) * (share.reduce((a, b) => a + b, 0) / share.length))] : nat;
    }
    share = share.slice(0, n); const tot = share.reduce((a, b) => a + b, 0) || 1, xs = [0]; for (const s of share) xs.push(xs.at(-1) + s / tot * W);
    // rows: as tall as their words, shared up to the box's height
    const need = Array(R.length).fill(lh + 2 * pad);
    for (const x of cells) { setFont(C, fontOf(o, x.r < head)); x.lines = wrap(C, x.text, Math.max(4, xs[x.c + x.cs] - xs[x.c] - 2 * pad)); if (x.rs === 1) need[x.r] = Math.max(need[x.r], x.lines.length * lh + 2 * pad); }
    const sum = need.reduce((a, b) => a + b, 0), extra = Math.max(0, H - sum) / R.length, hs = need.map(v => v + extra), ys = [0]; for (const v of hs) ys.push(ys.at(-1) + v);
    for (const x of cells) if (x.rs > 1) { const room = ys[x.r + x.rs] - ys[x.r], want = x.lines.length * lh + 2 * pad; if (want > room) { const add = (want - room) / x.rs; for (let k = x.r; k < x.r + x.rs; k++) hs[k] += add; ys.length = 1; for (const v of hs) ys.push(ys.at(-1) + v); } }
    return { R, n, cells, xs, ys, head, lh, sz, pad, W, H: ys.at(-1) };
  }
  // how much of row I shows at TL seconds in (grown in)
  const shownRow = (o, tl, i, rowsN) => +o.tgrow > 0 ? Math.max(0, Math.min(1, tl / (+o.tgrow / rowsN) - i)) : 1;

  function draw(c, L, o, tl) {
    const Y = layout(o), { xs, ys, head, pad, lh } = Y, x0 = -Y.W / 2, y0 = -Math.abs(o.h) / 2, rad = Math.max(0, Math.min(+o.tradius || 0, Y.W / 2, Y.H / 2));
    const lw = Math.max(0, +o.tlineW || 0), col = v => resolveColor(v) || v, grid = o.tgrid || 'rows';
    c.save(); c.beginPath(); c.roundRect(x0, y0, Y.W, Y.H, rad); c.clip();
    const band = o.tband ? col(o.tband) : null;
    for (const x of Y.cells) {
      const a = shownRow(o, tl, x.r, Y.R.length); if (a <= 0) continue; c.globalAlpha = a;
      const hd = x.r < head, bx = x0 + xs[x.c], by = y0 + ys[x.r], bw = xs[x.c + x.cs] - xs[x.c], bh = ys[x.r + x.rs] - ys[x.r], dy = (1 - a) * lh * .5;
      c.fillStyle = hd ? col(o.theadFill) : band && (x.r - head) % 2 === 1 ? band : col(o.tfill); c.fillRect(bx, by + dy, bw + .5, bh + .5);
      setFont(c, fontOf(o, hd)); c.fillStyle = col(hd ? o.theadText : o.ttext); c.textBaseline = 'middle';
      const num = o.tnum !== false && !hd && NUM.test(String(x.text).trim()), al = num ? 'right' : o.talign || 'left'; c.textAlign = al;
      const tx = al === 'left' ? bx + pad : al === 'right' ? bx + bw - pad : bx + bw / 2, top = by + dy + bh / 2 - (x.lines.length - 1) * lh / 2;
      x.lines.forEach((ln, i) => c.fillText(ln, tx, top + i * lh));
    }
    c.globalAlpha = 1;
    // the lines between cells
    if (lw > 0 && grid !== 'none') {
      c.strokeStyle = col(o.tline); c.lineWidth = lw; c.beginPath();
      const shownTo = r => shownRow(o, tl, r, Y.R.length) > 0;
      for (const x of Y.cells) { if (!shownTo(x.r)) continue; const bx = x0 + xs[x.c], by = y0 + ys[x.r], bw = xs[x.c + x.cs] - xs[x.c], bh = ys[x.r + x.rs] - ys[x.r], last = x.r + x.rs >= Y.R.length;
        if (grid === 'all' || (grid === 'rows' && !last) || (grid === 'header' && x.r + x.rs === head)) { c.moveTo(bx, by + bh); c.lineTo(bx + bw, by + bh); }
        if (grid === 'all' && x.c + x.cs < Y.n) { c.moveTo(bx + bw, by); c.lineTo(bx + bw, by + bh); } }
      c.stroke();
    }
    c.restore();
    if (lw > 0 && (grid === 'all' || grid === 'outer')) { c.save(); c.strokeStyle = col(o.tline); c.lineWidth = lw; c.beginPath(); c.roundRect(x0 + lw / 2, y0 + lw / 2, Y.W - lw, Y.H - lw, Math.max(0, rad - lw / 2)); c.stroke(); c.restore(); }
  }
  window.DRAW_TYPES.table = draw;

  // ----- typing in a cell -----
  const cellAt = (L, lx, ly) => { const o = state(L, time), Y = layout(o), x = lx + Y.W / 2, y = ly + Math.abs(o.h) / 2; if (x < 0 || y < 0 || x > Y.W || y > Y.H) return null;
    return Y.cells.find(q => x >= Y.xs[q.c] && x < Y.xs[q.c + q.cs] && y >= Y.ys[q.r] && y < Y.ys[q.r + q.rs]) || null; };
  // a point in the layer to the canvas (and to the screen)
  function toComp(L, lx, ly) {
    const o = state(L, time), a = o.rotation * Math.PI / 180, sx = lx * o.scale * o.sx, sy = ly * o.scale * o.sy;
    let x = o.x + sx * Math.cos(a) - sy * Math.sin(a), y = o.y + sx * Math.sin(a) + sy * Math.cos(a);
    const G = groupOf(L); if (G && typeof toGroup === 'function') [x, y] = toGroup(G, time, x, y); return [x, y];
  }
  let box = null, lastCell = null;
  function edit(L, r, c) {
    finish(true); const o = state(L, time), Y = layout(o), R = Y.R; if (!R[r] || R[r][c] == null) return;
    const q = Y.cells.find(x => x.r === r && x.c === c) || Y.cells.find(x => r >= x.r && r < x.r + x.rs && c >= x.c && c < x.c + x.cs); if (!q) return;
    const rect = cv.getBoundingClientRect(), k = rect.width / S.w, [ax, ay] = toComp(L, -Y.W / 2 + Y.xs[q.c], -Math.abs(o.h) / 2 + Y.ys[q.r]), [bx, by] = toComp(L, -Y.W / 2 + Y.xs[q.c + q.cs], -Math.abs(o.h) / 2 + Y.ys[q.r + q.rs]);
    const ta = document.createElement('textarea'); ta.className = 'tbl-edit'; ta.spellcheck = true; ta.value = R[q.r][q.c];
    const sc = Math.abs(o.scale * o.sy) * k;
    Object.assign(ta.style, { left: `${rect.left + Math.min(ax, bx) * k}px`, top: `${rect.top + Math.min(ay, by) * k}px`, width: `${Math.abs(bx - ax) * k}px`, height: `${Math.abs(by - ay) * k}px`,
      font: `${q.r < Y.head ? 700 : 400} ${Y.sz * sc}px ${typeof Fonts !== 'undefined' && Fonts.stack ? Fonts.stack(o.font || 'Inter') : 'Inter, sans-serif'}`, padding: `${Y.pad * sc}px`, lineHeight: `${Y.lh * sc}px`,
      textAlign: o.talign || 'left' });
    document.body.appendChild(ta); ta.focus(); ta.select(); const me = box = { ta, L, r: q.r, c: q.c, was: R[q.r][q.c] }; lastCell = { L, r: q.r, c: q.c };
    ta.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { ta.value = box.was; finish(true); }
      else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
      else if (e.key === 'Tab') { e.preventDefault(); const { L: L1, r: r1, c: c1 } = box; finish(true); const Y2 = layout(state(L1, time)), all = Y2.cells, i = all.findIndex(x => x.r === r1 && x.c === c1), nx = all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]; edit(L1, nx.r, nx.c); }
    });
    ta.addEventListener('blur', () => setTimeout(() => { if (box === me) finish(true); }, 0));
  }
  function finish(keep) {
    if (!box) return; const { ta, L, r, c, was } = box; box = null; ta.remove();
    if (keep && ta.value !== was && S.layers.includes(L)) { const R = rows(L.p); R[r][c] = ta.value.replace(/\t/g, ' '); L.p.tcells = write(R); commit(); refresh(); }
    else render();
  }
  cv.addEventListener('dblclick', e => {
    const [px, py] = toCanvas(e), L = hitLayer(px, py); if (L?.type !== 'table') return;
    const [lx, ly] = local(L, px, py), q = cellAt(L, lx, ly); if (!q) return; e.stopImmediatePropagation(); edit(L, q.r, q.c);
  }, true);
  cv.addEventListener('pointerdown', e => { if (e.button !== 2 && e.button !== 0) return; const [px, py] = toCanvas(e), L = hitLayer(px, py); if (L?.type !== 'table') return; const [lx, ly] = local(L, px, py), q = cellAt(L, lx, ly); if (q) lastCell = { L, r: q.r, c: q.c }; }, true);

  // ----- rows and columns in and out -----
  function change(L, f) { const R = rows(L.p); f(R); const n = Math.max(1, ...R.map(r => r.length)); for (const r of R) while (r.length < n) r.push(''); L.p.tcells = write(R.length ? R : [['']]); commit(); refresh(); }
  const addRow = (L, at) => change(L, R => R.splice(at, 0, Array(R[0].length).fill('')));
  const addCol = (L, at) => change(L, R => R.forEach(r => r.splice(at, 0, '')));
  const delRow = (L, at) => change(L, R => { if (R.length > 1) R.splice(at, 1); });
  const delCol = (L, at) => change(L, R => { if (R[0].length > 1) R.forEach(r => r.splice(at, 1)); });
  (window.LAYER_MENU ||= []).push(L => {
    if (L?.type !== 'table') return []; const q = lastCell?.L === L ? lastCell : { r: 0, c: 0 };
    return [{ label: 'Edit this cell', act: () => edit(L, q.r, q.c) }, { label: 'Row above', act: () => addRow(L, q.r) }, { label: 'Row below', act: () => addRow(L, q.r + 1) },
      { label: 'Column left', act: () => addCol(L, q.c) }, { label: 'Column right', act: () => addCol(L, q.c + 1) }, { label: 'Delete this row', act: () => delRow(L, q.r) }, { label: 'Delete this column', act: () => delCol(L, q.c) }];
  });

  // ----- from a spreadsheet -----
  function csvRows(text) {
    const out = []; let row = [], cell = '', q = false; const s = String(text).replace(/^\ufeff/, ''), sep = (s.split('\n')[0].match(/\t/g) || []).length > (s.split('\n')[0].match(/,/g) || []).length ? '\t' : (s.split('\n')[0].match(/;/g) || []).length > (s.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    for (let i = 0; i < s.length; i++) { const ch = s[i];
      if (q) { if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); out.push(row); row = []; cell = ''; } else cell += ch; }
    if (cell || row.length) { row.push(cell); out.push(row); }
    return out.filter(r => r.some(c => c.trim()));
  }
  function fromRows(R, name = 'Table', o = {}) {
    R = R.slice(0, 500).map(r => r.slice(0, 50).map(v => String(v ?? ''))); if (!R.length) throw new Error('That has no rows');
    const n = Math.max(...R.map(r => r.length)), W = Math.min(S.w * .9, Math.max(360, n * 180)), H = Math.min(S.h * .9, R.length * 48);
    const L = makeLayer('table', { ...BASE(), w: W, h: H, x: o.x ?? S.w / 2, y: o.y ?? S.h / 2, tcells: write(R), ...(o.p || {}) }, name); L.in = 0; L.out = S.dur;
    setSelection([L.id]); commit(); refresh(); return L;
  }
  async function fromFile(f) {
    const name = String(f.name || 'Table').replace(/\.[^.]+$/, '');
    // a spreadsheet's formulas come in as formulas where Riptide can work them out, else as their last result
    if (typeof Sheets !== 'undefined' && Sheets.isSheet(f)) { const sh = Sheets.pick(await Sheets.read(new Uint8Array(await f.arrayBuffer()))); return fromRows(sh.rows.map((r, i) => r.map((v, j) => sh.formulas?.[i]?.[j] || v)), name); }
    return fromRows(csvRows(await f.text()), name);
  }
  const addCmd = (label, run_) => COMMANDS.push({ group: 'Add', label, keys: [], run: run_ });
  addCmd('Table (rows and columns of words)', () => newLayer('table'));
  addCmd('Table from a spreadsheet…', () => { const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.csv,.tsv,.txt,.xlsx,text/csv' }); inp.onchange = async () => { if (!inp.files[0]) return; try { const L = await fromFile(inp.files[0]); status(`${L.name}: ${rows(L.p).length} rows`); } catch (e) { UI.alert('Table', e.message); } }; inp.click(); });

  // ----- as a spreadsheet -----
  // the table as a .xlsx: numbers as numbers in the look they were typed in, formulas as formulas with their last
  // result, words as words, the header rows bold, joined cells joined, and columns about as wide as they are here
  function toSheet(L) {
    const o = state(L, time), R = rows(o), Y = layout(o), n = Y.n, head = Y.head, Sh = typeof Calc !== 'undefined' ? Calc.sheet(R) : null;
    const X = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const at = (r, c) => `${Calc.colName(c)}${r + 1}`, BUILT = { '0': 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10 }, own = [], xfs = [[0, 0]];
    const fmt = code => !code ? 0 : BUILT[code] || 164 + (own.includes(code) ? own.indexOf(code) : own.push(code) - 1);
    const xf = (bold, code) => { const id = fmt(code), k = xfs.findIndex(([b, f]) => b === bold && f === id); return k >= 0 ? k : xfs.push([bold, id]) - 1; };
    const covered = new Set(); for (const q of Y.cells) for (let r = q.r; r < q.r + q.rs; r++) for (let c = q.c; c < q.c + q.cs; c++) if (r !== q.r || c !== q.c) covered.add(`${r},${c}`);
    const sheetRows = R.map((row, r) => { let cells = '';
      for (let c = 0; c < n; c++) { if (covered.has(`${r},${c}`)) continue; const raw = row[c] ?? '', b = r < head ? 1 : 0, ref = at(r, c);
        if (Calc.isFormula(raw)) { const f = X(Calc.forSheet(raw, R, r, c)), v = Sh.cell(r, c), s = ` s="${xf(b, typeof v === 'number' ? Calc.sheetPicture(Sh.lookFor(r, c)) : null)}"`;
          cells += typeof v === 'number' ? `<c r="${ref}"${s}><f>${f}</f><v>${v}</v></c>` : typeof v === 'boolean' ? `<c r="${ref}"${s} t="b"><f>${f}</f><v>${v ? 1 : 0}</v></c>`
            : typeof v === 'string' ? `<c r="${ref}"${s} t="str"><f>${f}</f><v>${X(v)}</v></c>` : v && /^#(DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A)$/.test(v.e) ? `<c r="${ref}"${s} t="e"><f>${f}</f><v>${X(v.e)}</v></c>` : `<c r="${ref}"${s}><f>${f}</f></c>`;
          continue; }
        const l = Calc.literal(raw); if (l.v == null) { if (b) cells += `<c r="${ref}" s="${xf(1, null)}"/>`; continue; }
        if (typeof l.v === 'number') cells += `<c r="${ref}" s="${xf(b, Calc.sheetPicture(l.look))}"><v>${l.v}</v></c>`;
        else if (typeof l.v === 'boolean') cells += `<c r="${ref}" s="${xf(b, null)}" t="b"><v>${l.v ? 1 : 0}</v></c>`;
        else cells += `<c r="${ref}" s="${xf(b, null)}" t="inlineStr"><is><t xml:space="preserve">${X(l.v)}</t></is></c>`; }
      return `<row r="${r + 1}">${cells}</row>`; }).join('');
    const merges = Y.cells.filter(q => q.rs > 1 || q.cs > 1).map(q => `<mergeCell ref="${at(q.r, q.c)}:${at(q.r + q.rs - 1, q.c + q.cs - 1)}"/>`);
    const cols = Array.from({ length: n }, (_, c) => `<col min="${c + 1}" max="${c + 1}" width="${Math.max(4, Math.min(80, (Y.xs[c + 1] - Y.xs[c]) / (Y.sz * .55))).toFixed(1)}" customWidth="1"/>`).join('');
    const ws = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${head ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : ''}<cols>${cols}</cols><sheetData>${sheetRows}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}</worksheet>`;
    const font = X(o.font || 'Inter'), styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${own.length ? `<numFmts count="${own.length}">${own.map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${X(c)}"/>`).join('')}</numFmts>` : ''}<fonts count="2"><font><sz val="11"/><name val="${font}"/></font><font><b/><sz val="11"/><name val="${font}"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.map(([b, f]) => `<xf numFmtId="${f}" fontId="${b}" fillId="0" borderId="0" xfId="0"${f ? ' applyNumberFormat="1"' : ''}${b ? ' applyFont="1"' : ''}/>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const name = X(String(L.name || 'Table').replace(/[\[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Table');
    const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
    const MAIN = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    const files = [['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${MAIN}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${MAIN}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${MAIN}.styles+xml"/></Types>`],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', wb],
      ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/worksheets/sheet1.xml', ws], ['xl/styles.xml', styles]];
    const formulas = R.reduce((k, row) => k + row.filter(Calc.isFormula).length, 0);
    return { bytes: Cad.zip(files), name: String(L.name || 'Table'), rows: R.length, columns: n, formulas };
  }
  function saveSheet(L) {
    try { const r = toSheet(L), a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: `${r.name}.xlsx` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); status(`Saved ${r.name}.xlsx: ${r.rows} rows${r.formulas ? `, ${r.formulas} formula${r.formulas === 1 ? '' : 's'} kept` : ''}`); }
    catch (e) { UI.alert('Save as a spreadsheet', e.message); }
  }
  (window.LAYER_MENU ||= []).push(L => L?.type === 'table' ? [{ label: 'Save as a spreadsheet (.xlsx)…', act: () => saveSheet(L) }] : []);
  COMMANDS.push({ group: 'File', label: 'Save the table as a spreadsheet (.xlsx)…', keys: [], run: () => { const L = selLayers().find(l => l.type === 'table') || S.layers.find(l => l.type === 'table'); if (!L) return status('Pick a table first'); saveSheet(L); } });

  // ----- for agents -----
  const find = v => S.layers.find(l => String(l.id) === String(v) || l.name === v);
  Object.assign(LIVE.ops, {
    table: a => {
      a ||= {}; let L = a.layer != null ? find(a.layer) : null; if (a.layer != null && !L) throw new Error(`No layer ${a.layer}`); if (L && L.type !== 'table') throw new Error(`${L.name} is not a table`);
      const cells = a.rows ? write(a.rows.map(r => [].concat(r).map(v => String(v ?? '')))) : a.cells != null ? String(a.cells) : a.csv != null ? write(csvRows(a.csv)) : null;
      const set = { tcells: cells, thead: a.header_rows, tfill: a.fill, theadFill: a.header_fill, tband: a.bands, ttext: a.text_colour, theadText: a.header_text, tline: a.line_colour, tlineW: a.line_width,
        tgrid: a.lines, tcols: Array.isArray(a.columns) ? a.columns.join(' ') : a.columns, tpad: a.padding, tsize: a.text_size, font: a.font, talign: a.align, tnum: a.numbers_right, tradius: a.corners, tgrow: a.grow, w: a.width, h: a.height, x: a.x, y: a.y };
      if (set.tgrid != null && !FRAME_CHOICES.tgrid.some(k => k[0] === set.tgrid)) throw new Error(`lines is ${FRAME_CHOICES.tgrid.map(k => k[0]).join(', ')}`);
      if (!L) { L = makeLayer('table', { ...BASE(), x: S.w / 2, y: S.h / 2 }, a.name || 'Table'); L.in = 0; L.out = S.dur; }
      for (const [k, v] of Object.entries(set)) if (v != null) L.p[k] = v;
      commit(); refresh(); const R = rows(L.p); return { ok: true, message: `${L.name}: ${R.length} rows of ${R[0].length}`, layer: L.id, rows: R, ...(shownRows(R) ? { shows: shownRows(R) } : {}) };
    },
    table_cell: a => {
      const L = find(a?.layer); if (!L || L.type !== 'table') throw new Error(`No table ${a?.layer}`);
      if (a.add_row != null) { addRow(L, +a.add_row); return { ok: true, rows: rows(L.p) }; } if (a.add_column != null) { addCol(L, +a.add_column); return { ok: true, rows: rows(L.p) }; }
      if (a.delete_row != null) { delRow(L, +a.delete_row); return { ok: true, rows: rows(L.p) }; } if (a.delete_column != null) { delCol(L, +a.delete_column); return { ok: true, rows: rows(L.p) }; }
      const R = rows(L.p), r = +a.row, c = +a.column; if (!(r >= 0) || !(c >= 0)) throw new Error('Give row and column, from 0');
      while (R.length <= r) R.push(Array(R[0].length).fill('')); if (c >= R[0].length) R.forEach(x => { while (x.length <= c) x.push(''); });
      const shows = () => { const sh = sheetOf(rows(L.p)); return sh ? { shows: sh.shown(r, c), ...(sh.why(r, c) ? { why: sh.why(r, c) } : {}) } : {}; };
      if (a.text == null) return { ok: true, text: R[r][c], ...shows() }; R[r][c] = String(a.text); L.p.tcells = write(R); commit(); refresh(); return { ok: true, message: `${L.name} row ${r + 1}, column ${c + 1}: ${a.text}`, rows: rows(L.p), ...shows() };
    },
    table_sheet: a => {
      const L = find(a?.layer) || S.layers.find(l => l.type === 'table'); if (!L || L.type !== 'table') throw new Error(a?.layer != null ? `No table ${a.layer}` : 'There is no table');
      const r = toSheet(L); let bin = ''; for (let i = 0; i < r.bytes.length; i += 4096) bin += String.fromCharCode.apply(null, r.bytes.subarray(i, i + 4096));
      return { ok: true, xlsx: btoa(bin), name: r.name, rows: r.rows, columns: r.columns, formulas: r.formulas };
    },
  });
  // what each cell shows, when any works itself out
  const shownRows = R => { const sh = sheetOf(R); return sh ? R.map((row, r) => row.map((_, c) => sh.shown(r, c))) : null; };
  return { KEYS, NUM, rows, write, spans, layout, draw, fromRows, fromFile, csvRows, edit, addRow, addCol, delRow, delCol, fontOf, toSheet, saveSheet, shownRows, sheetOf };
})();
