// Charts that read a table: right-click a table, Make a chart of this table, or right-click a chart, Take the data
// from a table, and the chart's numbers come from the table's cells as they show (a formula's result included), a
// label and a number from each row under the header: the labels from one column (A unless set) and the numbers from
// another (B unless set), as letters, under From column in the chart's Chart section. Change a number in the table,
// or a price a formula uses, and the chart follows. Typing in the chart's own Data breaks the link. Agents use chart
// with from_table, label_column and value_column.
const ChartLink = (() => {
  Object.assign(DEFAULTS, { cfrom: null, clab: 'A', cval: 'B' });
  Object.assign(LABEL, { clab: 'Labels from', cval: 'Numbers from' });
  // the two columns show in the Chart section only while it reads a table
  if (PROPS.chart) PROPS.chart.push('clab', 'cval');
  const sec = GROUPS.find(g => g[0] === 'Chart'); if (sec) sec[1].push('clab', 'cval');
  TEXT_P.push('clab', 'cval');
  const colIdx = v => { const s = String(v ?? '').trim(); if (/^\d+$/.test(s)) return Math.max(0, +s - 1); return /^[A-Za-z]{1,3}$/.test(s) ? Calc.colNum(s) : 0; };
  const num = s => { const l = typeof Calc !== 'undefined' ? Calc.literal(s) : { v: parseFloat(String(s).replace(/[^\d.-]/g, '')) }; return typeof l.v === 'number' ? (l.look?.pct ? l.v * 100 : l.v) : null; };
  // the data the chart takes from its table now, or null when it reads none
  function dataOf(C) {
    const T = C.p.cfrom != null ? S.layers.find(l => l.id === C.p.cfrom && l.type === 'table') : null; if (!T) return null;
    const R = Table.rows(T.p), shown = Table.shownRows(R) || R, head = Math.max(0, Math.min(R.length, Math.round(+T.p.thead || 0))), a = colIdx(C.p.clab), b = colIdx(C.p.cval ?? 'B');
    return shown.slice(head).map(r => [String(r[a] ?? '').replace(/[,\n:;\t]/g, ' ').trim(), num(r[b])]).filter(([, v]) => v != null).map(([l, v]) => `${l}, ${+v.toFixed(6)}`).join('\n');
  }
  // every chart that reads a table brought up to date, before each step is kept
  function sync() { let n = 0; for (const C of S.layers) { if (C.type !== 'chart' || C.p.cfrom == null) continue; if (!S.layers.some(l => l.id === C.p.cfrom)) { delete C.p.cfrom; continue; }
    const d = dataOf(C); if (d != null && d !== C.p.cdata) { C.p.cdata = d; n++; } } return n; }
  const commit0 = window.commit;
  window.commit = function (...a) { try { sync(); } catch (e) { console.warn('chart from a table', e); } return commit0.apply(this, a); };
  // typing in the chart's own Data breaks the link
  (window.ON_SET ||= []).push((L, k, v) => { if (L?.type === 'chart' && k === 'cdata' && L.p.cfrom != null && v !== dataOf(L)) delete L.p.cfrom; });
  // the column rows show only while the chart reads a table
  const hide0 = window.PROP_SHOW || (window.PROP_SHOW = {}); hide0.clab = hide0.cval = (L) => L.p.cfrom != null;

  // the first column after the labels whose cells under the header are mostly numbers
  function numCol(T) {
    const R = Table.shownRows(Table.rows(T.p)) || Table.rows(T.p), body = R.slice(Math.round(+T.p.thead || 0));
    for (let c = 1; c < (R[0]?.length || 0); c++) if (body.filter(r => num(r[c]) != null).length >= body.length / 2) return Calc.colName(c);
    return 'B';
  }
  function link(C, T, o = {}) {
    C.p.cfrom = T.id; if (o.labels != null) C.p.clab = String(o.labels); C.p.cval = String(o.values ?? C.p.cval ?? numCol(T));
    const d = dataOf(C); if (!d) { delete C.p.cfrom; throw new Error(`${T.name} has no numbers in column ${C.p.cval}`); }
    C.p.cdata = d; commit(); refresh(); return d.split('\n').length;
  }
  function chartOf(T) {
    const col = numCol(T), o = state(T, time), C = makeLayer('chart', { ...NEW_LAYER.chart, x: o.x, y: o.y + Math.abs(o.h) / 2 + 220 }, `Chart of ${T.name}`); C.in = T.in; C.out = T.out;
    const n = link(C, T, { labels: 'A', values: col }); setSelection([C.id]); refresh(true); return { chart: C, values: n, column: col };
  }
  (window.LAYER_MENU ||= []).push(L => {
    if (L?.type === 'table') return [{ label: 'Make a chart of this table', act: () => { try { const r = chartOf(L); status(`${r.chart.name}: ${r.values} values from column ${r.column}, kept up to date`); } catch (e) { status(e.message); } } }];
    if (L?.type === 'chart') { const tables = S.layers.filter(l => l.type === 'table'); if (!tables.length) return [];
      return [{ label: L.p.cfrom != null ? 'Data from a table (linked)' : 'Take the data from a table', sub: [...tables.map(T => ({ label: T.name, check: L.p.cfrom === T.id, act: () => { try { const n = link(L, T); status(`${L.name} reads ${T.name}: ${n} values`); } catch (e) { status(e.message); } } })),
        ...(L.p.cfrom != null ? ['-', { label: 'Stop following the table', act: () => { delete L.p.cfrom; commit(); refresh(); status(`${L.name} keeps its numbers as they are`); } }] : [])] }]; }
    return [];
  });
  // for agents: chart takes from_table, label_column and value_column
  const chart0 = LIVE.ops.chart;
  if (chart0) LIVE.ops.chart = async a => {
    if (a?.from_table == null) { const r = await chart0(a); return r; }
    const T = S.layers.find(l => (String(l.id) === String(a.from_table) || l.name === a.from_table) && l.type === 'table'); if (!T) throw new Error(`No table ${JSON.stringify(a.from_table)}`);
    const { from_table, label_column, value_column, ...rest } = a;
    let C = rest.layer != null ? S.layers.find(l => (String(l.id) === String(rest.layer) || l.name === rest.layer) && l.type === 'chart') : null;
    if (!C) { const made = chartOf(T); C = made.chart; }
    const n = link(C, T, { labels: label_column, values: value_column });
    if (Object.keys(rest).some(k => k !== 'layer')) await chart0({ ...rest, layer: C.id, data: undefined });
    return { ok: true, layer: C.id, message: `${C.name} reads ${T.name}: ${n} values, kept up to date`, data: C.p.cdata };
  };
  return { sync, dataOf, link, chartOf };
})();
