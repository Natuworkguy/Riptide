// ---------- Office spreadsheets (.xlsx) in ----------
// A workbook from any spreadsheet app reads as rows of text, one table a sheet: shared and inline text; numbers as the
// sheet shows them where its format says a percent, a currency, a fixed number of places or a date; the last result
// of a formula; and true or false. Fill from a spreadsheet takes a .xlsx as it takes a CSV (the first sheet with a
// table in it, or the sheet named), and Chart from a spreadsheet… makes a chart of its first column of labels and
// first column of numbers. Agents send a workbook to data_merge or chart_from_sheet, or read one with read_sheet.
// Each sheet also keeps the formulas Riptide can work out (calc.js), for a table made from it.
const Sheets = (() => {
  const kids = (el, n) => el ? [...el.children].filter(c => c.localName === n) : [];
  const kid = (el, n) => el ? [...el.children].find(c => c.localName === n) || null : null;
  const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const textOf = el => el ? [...el.getElementsByTagNameNS('*', 't')].filter(t => t.parentElement?.localName !== 'rPh').map(t => t.textContent).join('') : '';
  // the column of a cell reference, from 0: A is 0, Z 25, AA 26
  const colOf = ref => { let n = 0; for (const ch of String(ref).replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
  const pad = n => String(n).padStart(2, '0');
  // a serial day count from the workbook's first day, as a date (and a time, when it has one)
  function dateOf(v, from1904) {
    const d = new Date(Math.round((v + (from1904 ? 1462 : 0) - 25569) * 864e5));
    const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, t = v % 1;
    return t > 1e-9 ? `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : day;
  }
  function shown(v, fmt, from1904) {
    const x = +v; if (!isFinite(x)) return String(v);
    if (fmt.date) return dateOf(x, from1904);
    if (fmt.pct) return `${(x * 100).toFixed(fmt.places)}%`;
    const n = fmt.places != null ? x.toFixed(fmt.places) : String(Math.round(x * 1e10) / 1e10);
    return fmt.cur ? (x < 0 ? '-' + fmt.cur + n.slice(1) : fmt.cur + n) : n;
  }
  async function read(bytes) {
    const zip = await ZipRead.open(bytes), wb = await zip.xml('xl/workbook.xml'); if (!wb) throw new Error('That is not a spreadsheet: it has no workbook in it');
    const rels = await zip.xml('xl/_rels/workbook.xml.rels'), target = new Map(kids(rels, 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
    const from1904 = kid(wb, 'workbookPr')?.getAttribute('date1904') === '1' || kid(wb, 'workbookPr')?.getAttribute('date1904') === 'true';
    const shared = kids(await zip.xml('xl/sharedStrings.xml'), 'si').map(textOf);
    // what each cell style says about how its numbers show
    const st = await zip.xml('xl/styles.xml'), custom = new Map(kids(kid(st, 'numFmts'), 'numFmt').map(f => [+f.getAttribute('numFmtId'), f.getAttribute('formatCode') || '']));
    const fmts = kids(kid(st, 'cellXfs'), 'xf').map(x => { const id = +x.getAttribute('numFmtId') || 0, code = custom.get(id) || '';
      const clean = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''), date = DATE_IDS.has(id) || (/[dmyhs]/i.test(clean) && !/0|#/.test(clean.replace(/[dmyhs]+/gi, '')));
      const pct = [9, 10].includes(id) || /%/.test(clean), dot = /\.(0+)/.exec(clean);
      const cur = (/[$€£¥]/.exec(code.replace(/"[^"]*"/g, '')) || [''])[0];
      return { date, pct, cur, places: id === 2 || id === 4 || id === 10 ? 2 : id === 9 || id === 1 || id === 3 ? 0 : dot ? dot[1].length : pct ? 0 : null }; });
    const sheets = [];
    for (const s of kids(kid(wb, 'sheets'), 'sheet')) {
      const t = target.get(s.getAttributeNS(R_NS, 'id')); if (!t) continue;
      const path = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''), ws = await zip.xml(path); if (!ws) continue;
      const rows = [], fs = [], sharedF = new Map();
      for (const r of kids(kid(ws, 'sheetData'), 'row')) {
        const ri = (+r.getAttribute('r') || rows.length + 1) - 1, row = rows[ri] = rows[ri] || [];
        kids(r, 'c').forEach((c, k) => { const ref = c.getAttribute('r'), ci = ref ? colOf(ref) : k, type = c.getAttribute('t') || 'n', v = kid(c, 'v')?.textContent ?? '';
          // its formula, as the sheet has it (one shared down a column is the first cell's, moved), for tables (calc.js)
          const fe = kid(c, 'f'); if (fe && typeof Calc !== 'undefined') { const ft = fe.getAttribute('t') || 'normal', si = fe.getAttribute('si'), text = fe.textContent.trim(); let f = null;
            if (ft === 'normal' && text) f = '=' + text;
            else if (ft === 'shared') { if (text) { sharedF.set(si, { f: '=' + text, r: ri, c: ci }); f = '=' + text; } else if (sharedF.has(si)) { const m = sharedF.get(si); try { f = Calc.copied(m.f, ri - m.r, ci - m.c); } catch (_) { f = null; } } }
            if (f) (fs[ri] ||= [])[ci] = f; }
          const f = fmts[+c.getAttribute('s') || 0] || {};
          row[ci] = type === 's' ? shared[+v] ?? '' : type === 'inlineStr' ? textOf(kid(c, 'is')) : type === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : type === 'str' || type === 'e' ? v : v === '' ? '' : shown(v, f, from1904); });
      }
      const filled = Array.from(rows, r => Array.from(r || [], x => x ?? '')), width = Math.max(0, ...filled.map(r => { let n = r.length; while (n && !String(r[n - 1]).trim()) n--; return n; }));
      let used = filled.map(r => Array.from({ length: width }, (_, i) => String(r[i] ?? ''))), top = 0;
      while (used.length && !used[used.length - 1].some(x => x.trim())) used.pop();
      while (used.length && !used[0].some(x => x.trim())) { used.shift(); top++; }
      // the formulas Riptide can work out, their cells moved up with the rows; the rest keep their last result
      let formulas = null; if (fs.length && typeof Calc !== 'undefined') { formulas = used.map((r, i) => r.map((_, j) => { const f = fs[i + top]?.[j]; if (!f) return '';
        try { const g = top ? Calc.moved(f, -top, 0) : f; return !/#REF!/.test(g) && Calc.known(g) ? g : ''; } catch (_) { return ''; } })); if (!formulas.some(r => r.some(Boolean))) formulas = null; }
      sheets.push({ name: s.getAttribute('name') || `Sheet ${sheets.length + 1}`, rows: used, ...(formulas ? { formulas } : {}) });
    }
    if (!sheets.length) throw new Error('The spreadsheet has no sheets in it');
    return sheets;
  }
  // rows as CSV text, quoted where a cell needs it
  const csv = rows => rows.map(r => r.map(c => /[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\n');
  const pick = (sheets, name) => { if (name != null) { const s = sheets.find(x => x.name.toLowerCase() === String(name).toLowerCase()); if (!s) throw new Error(`No sheet named ${name}: the sheets are ${sheets.map(x => x.name).join(', ')}`); return s; }
    return sheets.find(x => x.rows.length >= 2) || sheets.find(x => x.rows.length) || sheets[0]; };
  const isSheet = f => /\.xlsx$/i.test(f.name);
  // a spreadsheet file (CSV, TSV or .xlsx) as CSV text, and the sheet it came from
  async function textOfFile(f, name) { if (!isSheet(f)) return { text: await f.text(), sheet: null };
    const s = pick(await read(new Uint8Array(await f.arrayBuffer())), name); return { text: csv(s.rows), sheet: s.name }; }
  // a chart's data from a table: the first column of labels and the first column of numbers after it
  function chartData(rows) {
    if (rows.length < 2) throw new Error('The sheet needs a row of names and rows of numbers under it');
    const head = rows[0], body = rows.slice(1), isNum = v => /^[-+]?[\d.,]*\d(%)?$/.test(String(v).trim().replace(/^[$€£¥]/, ''));
    const vc = head.findIndex((_, i) => i > 0 && body.filter(r => isNum(r[i])).length >= body.length / 2);
    if (vc < 0) throw new Error('The sheet has no column of numbers after its first column');
    const lines = body.filter(r => isNum(r[vc])).map(r => `${String(r[0]).replace(/[,\t:;]/g, ' ').trim()}, ${String(r[vc]).trim().replace(/^[$€£¥]/, '').replace(/%$/, '').replace(/,(?=\d{3}\b)/g, '')}`);
    const pct = body.some(r => /%$/.test(String(r[vc]).trim())), cur = (/^[$€£¥]/.exec(String(body.find(r => isNum(r[vc]))?.[vc] || '').trim()) || [''])[0];
    return { data: lines.join('\n'), column: head[vc] || `Column ${vc + 1}`, labels: head[0] || '', after: pct ? '%' : '', before: cur };
  }
  // the chart: made from a picked file
  async function chartFrom(f, name) {
    const { text, sheet } = await textOfFile(f, name), rows = DataMerge.parse(text), cd = chartData([rows.cols, ...rows.rows]);
    commit();
    const r = LIVE.ops.chart({ data: cd.data, name: cd.column, ...(cd.after ? { after: cd.after } : {}), ...(cd.before ? { before: cd.before } : {}) });
    setSelection([r.layer]); refresh(true); commit();
    status(`Chart of ${cd.column}${sheet ? ` from the sheet ${sheet}` : ''}: ${cd.data.split('\n').length} values`);
    return { ...r, column: cd.column, sheet };
  }
  const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.xlsx,.csv,.tsv,.txt' });
  picker.addEventListener('change', async () => { const f = picker.files?.[0]; picker.value = ''; if (!f) return; try { await chartFrom(f); } catch (e) { status(e.message); } });
  COMMANDS.push({ group: 'Add', label: 'Chart from a spreadsheet… (.xlsx or CSV)', keys: [], run: () => picker.click() });
  const bytesOf = async a => a?.url ? new Uint8Array(await (await fetch(a.url)).arrayBuffer()) : Uint8Array.from(atob(a?.xlsx || ''), c => c.charCodeAt(0));
  Object.assign(LIVE.ops, {
    chart_from_sheet: async a => {
      const f = a?.xlsx || a?.url ? new File([await bytesOf(a)], a?.name || 'sheet.xlsx') : new File([String(a?.csv || '')], a?.name || 'sheet.csv');
      return { ok: true, ...(await chartFrom(f, a?.sheet)) };
    },
    read_sheet: async a => { const sheets = await read(await bytesOf(a)); return { ok: true, sheets: sheets.map(s => ({ name: s.name, rows: s.rows.slice(0, +a?.max_rows || 200), total_rows: s.rows.length, ...(s.formulas ? { formulas: s.formulas.slice(0, +a?.max_rows || 200) } : {}) })) }; },
  });
  return { read, csv, pick, isSheet, textOfFile, chartData, chartFrom };
})();
