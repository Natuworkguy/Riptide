// Charts: columns, bars, a line, an area, a pie or a donut drawn from numbers typed in, that grow in as they appear,
// for explainer videos and slides. Add a chart (the palette, or Add), then type its Data in its panel, a label and a
// number to a line ("Mon, 12"). Grow in sets how long it takes to build from where the layer starts (the bars rise
// one after another, the line draws itself, the pie sweeps round, and the numbers count up as they go); Shown % keys
// it by hand instead. Colour is the chart's colour; Colours (a list) gives each bar or slice its own; Text colour is
// for its labels and numbers; Before and After values put a unit round each number ($, %, k). Labels, Values and
// Grid turn those parts on and off. It is a layer like any other: move, size, turn and fade it. Agents use chart.
const FLAGS = window.FLAGS || (window.FLAGS = new Set());
const Chart = (() => {
  const KEYS = ['ckind', 'cdata', 'fill', 'ccolors', 'ctext', 'cgrow', 'cshow', 'clabels', 'cvalues', 'cgrid', 'cpre', 'csuf', 'cdec'];
  const PALETTE = ['#4c8dff', '#ff7a59', '#2bbf8a', '#ffc53d', '#a879ff', '#ff5c8a', '#36c3d9', '#8a9099'];
  Object.assign(DEFAULTS, { ckind: 'bar', cdata: 'Mon, 12\nTue, 19\nWed, 8\nThu, 24\nFri, 16', ccolors: '', ctext: '#141413', cgrow: 1.2, cshow: 100,
    clabels: true, cvalues: true, cgrid: true, cpre: '', csuf: '', cdec: 0 });
  Object.assign(LABEL, { ckind: 'Chart', cdata: 'Data', ccolors: 'Colours', ctext: 'Text colour', cgrow: 'Grow in s', cshow: 'Shown %', clabels: 'Labels', cvalues: 'Values',
    cgrid: 'Grid', cpre: 'Before values', csuf: 'After values', cdec: 'Decimals' });
  FRAME_CHOICES.ckind = [['bar', 'Columns'], ['hbar', 'Bars'], ['line', 'Line'], ['area', 'Area'], ['pie', 'Pie'], ['donut', 'Donut']];
  PROPS.chart = [...FLAT, 'w', 'h', ...KEYS, ...PHYS];
  GROUPS.splice(1, 0, ['Chart', KEYS]);
  // only a chart has a Chart section (other layers share its Fill, which their Style section shows)
  (window.GROUP_SHOW ||= {}).Chart = L => L.type === 'chart';
  ANIM.push('cshow'); COLORS.push('ctext');
  for (const k of ['clabels', 'cvalues', 'cgrid']) FLAGS.add(k);
  NEW_LAYER.chart = { w: 640, h: 380, fill: '#4c8dff', name: 'Chart' };
  FRAMED_TYPES.add('chart');
  TEXT_P.push('cdata', 'cpre', 'csuf', 'ccolors');
  ICON.chart = ic('<path d="M2.5 13.5h11M4.2 12V8.5M7.2 12V4.5M10.2 12V7M13 12V9.8"/>');

  // the data: a label and a number to a line (a comma, a tab or a colon between them); lines with no number are skipped
  function parse(s) {
    return String(s || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const m = l.match(/^(.*?)[,\t:;]\s*([-+]?[\d.,]*\d)\s*$/) || l.match(/^()([-+]?[\d.,]*\d)$/); if (!m) return null;
      const v = parseFloat(m[2].replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); return isFinite(v) ? { label: m[1].trim(), v } : null;
    }).filter(Boolean);
  }
  const colours = o => { const list = String(o.ccolors || '').split(/[\s,]+/).filter(c => /^#[0-9a-f]{6}$/i.test(c)); return list.length ? list : null; };
  const ease = x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
  // round steps for the axis: 1, 2, 2.5 or 5 times a power of ten, about four of them up to the largest value
  function niceStep(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p; return 10 * p; }
  const niceMax = v => { const st = niceStep(Math.max(v, 1e-9) / 4); return Math.max(st, Math.ceil(v / st - 1e-9) * st); };
  const fmt = (o, v) => `${o.cpre || ''}${(+v).toLocaleString(undefined, { minimumFractionDigits: Math.max(0, Math.min(4, +o.cdec || 0)), maximumFractionDigits: Math.max(0, Math.min(4, +o.cdec || 0)) })}${o.csuf || ''}`;

  // how much of it shows at TL seconds into the layer: grown in, and never past Shown %
  const shown = (o, tl) => Math.min(Math.max(0, Math.min(100, +o.cshow ?? 100)) / 100, +o.cgrow > 0 ? Math.max(0, tl) / +o.cgrow : 1);

  function draw(c, o, tl) {
    const D = parse(o.cdata), w = Math.abs(o.w), h = Math.abs(o.h); if (!D.length || w < 4 || h < 4) return;
    const p = shown(o, tl), pal = colours(o), main = resolveColor(o.fill) || PALETTE[0], txt = resolveColor(o.ctext) || '#141413';
    const colourOf = i => pal ? pal[i % pal.length] : o.ckind === 'pie' || o.ckind === 'donut' ? (i ? PALETTE[i % PALETTE.length] : main) : main;
    const fs = Math.max(9, Math.min(28, Math.min(w, h) * .055)), font = `${Math.round(fs)}px ${Fonts?.stack ? Fonts.stack(o.font || 'Inter') : 'Inter, sans-serif'}`;
    c.save(); c.translate(-w / 2, -h / 2); c.font = font; c.textBaseline = 'middle';
    const n = D.length, stagger = n > 1 ? .5 / (n - 1) : 0, part = i => ease((p - i * stagger) / (1 - stagger * (n - 1) || 1));
    if (o.ckind === 'pie' || o.ckind === 'donut') {
      const tot = D.reduce((s, d) => s + Math.max(0, d.v), 0) || 1, cx = w / 2, cy = h / 2, sweep = ease(p) * Math.PI * 2;
      const labW = o.clabels ? Math.max(0, ...D.map(d => c.measureText(d.label).width)) + fs * .6 : 4, R = Math.max(4, Math.min(w / 2 - labW, h / 2 - (o.clabels ? fs * 1.3 : 4)));
      const r0 = o.ckind === 'donut' ? R * .56 : 0;
      let a = -Math.PI / 2;
      D.forEach((d, i) => {
        const span = Math.max(0, d.v) / tot * Math.PI * 2, e = Math.min(span, Math.max(0, sweep - (a + Math.PI / 2)));
        // a slice (a ring's piece for a donut), drawn as far as the sweep has reached
        if (e > 0) { c.beginPath(); c.arc(cx, cy, R, a, a + e); if (r0 > 0) c.arc(cx, cy, r0, a + e, a, true); else c.lineTo(cx, cy); c.closePath(); c.fillStyle = colourOf(i); c.fill(); }
        // the label outside the slice, beside it; the number inside; both once the slice is drawn
        const mid = a + span / 2, done = e >= span - 1e-6, alpha = !done ? 0 : p >= 1 ? 1 : Math.min(1, (sweep - (a + Math.PI / 2) - span) / .4 + .6);
        if (alpha > 0) { c.save(); c.globalAlpha *= Math.max(0, Math.min(1, alpha));
          if (o.clabels && d.label) { const cs = Math.cos(mid); c.textAlign = cs > .3 ? 'left' : cs < -.3 ? 'right' : 'center'; c.fillStyle = txt; c.fillText(d.label, cx + cs * (R + fs * .45), cy + Math.sin(mid) * (R + fs * .7)); }
          if (o.cvalues && span > .25) { c.textAlign = 'center'; c.fillStyle = '#ffffff'; const r = r0 > 0 ? (R + r0) / 2 : R * .62; c.fillText(fmt(o, d.v), cx + Math.cos(mid) * r, cy + Math.sin(mid) * r); }
          c.restore(); }
        a += span;
      });
      c.restore(); return;
    }
    const max = niceMax(Math.max(0, ...D.map(d => d.v))), min = Math.min(0, ...D.map(d => d.v)), lo = min < 0 ? -niceMax(-min) : 0;
    // the grid's lines at round steps from the bottom to the top
    const st = niceStep((max - lo) / 4), TK = []; for (let v = lo; v <= max + st * 1e-6; v += st) TK.push(+v.toFixed(10));
    const hbar = o.ckind === 'hbar';
    // room round the plot for the labels: under the columns (or left of the bars) and for the axis numbers
    const labW = hbar && o.clabels ? Math.min(w * .3, Math.max(...D.map(d => c.measureText(d.label).width)) + fs * .6) : 0;
    const axW = o.cgrid ? c.measureText(fmt(o, max)).width + fs * .5 : 0;
    const L = hbar ? labW : axW, T = fs * (o.cvalues ? 1.4 : .6), Rt = hbar && o.cvalues ? fs * 3.2 : fs * .4, B = !hbar && o.clabels ? fs * 1.6 : fs * .4;
    const pw = Math.max(4, w - L - Rt), ph = Math.max(4, h - T - B), X = v => L + (v - lo) / (max - lo) * pw, Y = v => T + ph - (v - lo) / (max - lo) * ph;
    // the grid: four lines across, with their numbers
    if (o.cgrid) {
      c.save(); c.strokeStyle = txt; c.globalAlpha *= .16; c.lineWidth = 1;
      for (const v of TK) { c.beginPath(); if (hbar) { c.moveTo(X(v), T); c.lineTo(X(v), T + ph); } else { c.moveTo(L, Y(v)); c.lineTo(L + pw, Y(v)); } c.stroke(); }
      c.restore(); c.save(); c.fillStyle = txt; c.globalAlpha *= .6;
      for (const v of TK) { if (hbar) { c.textAlign = 'center'; c.fillText(fmt(o, v), X(v), T + ph + fs * .8); } else { c.textAlign = 'right'; c.fillText(fmt(o, v), L - fs * .35, Y(v)); } }
      c.restore();
    }
    const slot = (hbar ? ph : pw) / n, bw = slot * .62;
    if (o.ckind === 'line' || o.ckind === 'area') {
      const pts = D.map((d, i) => [L + slot * (i + .5), Y(d.v)]), upto = ease(p) * (n - 1);
      const path = () => { c.beginPath(); c.moveTo(...pts[0]); for (let i = 1; i < n; i++) { if (i - 1 >= upto) break; const k = Math.min(1, upto - (i - 1)); c.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k); } };
      if (o.ckind === 'area' && n > 1) { path(); const ex = L + slot * (Math.min(upto, n - 1) + .5); c.lineTo(ex, Y(Math.max(lo, 0))); c.lineTo(pts[0][0], Y(Math.max(lo, 0))); c.closePath(); c.save(); c.globalAlpha *= .28; c.fillStyle = main; c.fill(); c.restore(); }
      path(); c.strokeStyle = main; c.lineWidth = Math.max(2, fs * .22); c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
      D.forEach((d, i) => {
        if (i > upto + 1e-6) return; const [x, y] = pts[i];
        c.beginPath(); c.arc(x, y, Math.max(3, fs * .3), 0, Math.PI * 2); c.fillStyle = colourOf(i); c.fill();
        if (o.cvalues) { c.fillStyle = txt; c.textAlign = 'center'; c.fillText(fmt(o, d.v), x, y - fs * .9); }
      });
    } else {
      D.forEach((d, i) => {
        const k = part(i), v = d.v * k, base = Math.max(lo, 0);
        c.fillStyle = colourOf(i);
        if (hbar) { const y = T + slot * (i + .5) - bw / 2, x0 = X(base), x1 = X(v); c.beginPath(); c.roundRect(Math.min(x0, x1), y, Math.abs(x1 - x0), bw, Math.min(bw * .18, 8)); c.fill();
          if (o.cvalues && k > 0) { c.fillStyle = txt; c.textAlign = 'left'; c.fillText(fmt(o, v), Math.max(x0, x1) + fs * .4, y + bw / 2); } }
        else { const x = L + slot * (i + .5) - bw / 2, y0 = Y(base), y1 = Y(v); c.beginPath(); c.roundRect(x, Math.min(y0, y1), bw, Math.abs(y1 - y0), Math.min(bw * .18, 8)); c.fill();
          if (o.cvalues && k > 0) { c.fillStyle = txt; c.textAlign = 'center'; c.fillText(fmt(o, v), x + bw / 2, Math.min(y0, y1) - fs * .7); } }
      });
    }
    // the labels along the bottom (columns, line, area) or down the left (bars)
    if (o.clabels) { c.fillStyle = txt; D.forEach((d, i) => { if (hbar) { c.textAlign = 'right'; c.fillText(d.label, L - fs * .4, T + slot * (i + .5)); } else { c.textAlign = 'center'; c.fillText(d.label, L + slot * (i + .5), T + ph + fs * .85); } }); }
    c.restore();
  }

  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Add', 'Chart (columns, bars, a line or a pie that grow in)', '', () => newLayer('chart'));

  Object.assign(LIVE.ops, {
    chart: a => {
      const kinds = FRAME_CHOICES.ckind.map(k => k[0]);
      if (a.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      let L = a.layer != null ? S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) : null;
      if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L && L.type !== 'chart') throw new Error(`${L.name} is not a chart`);
      let data = a.data;
      if (Array.isArray(data)) data = data.map(d => Array.isArray(d) ? `${d[0]}, ${d[1]}` : `${d.label ?? ''}, ${d.value}`).join('\n');
      if (data != null && !parse(data).length) throw new Error('data has no numbers: give lines like "Mon, 12", or a list of [label, value]');
      if (!L) { L = makeLayer('chart', { ...NEW_LAYER.chart, x: a.x ?? S.w / 2, y: a.y ?? S.h / 2 }, a.name || 'Chart'); }
      const set = { ckind: a.kind, cdata: data, fill: a.colour, ccolors: Array.isArray(a.colours) ? a.colours.join(' ') : a.colours, ctext: a.text_colour, cgrow: a.grow, cpre: a.before, csuf: a.after, cdec: a.decimals, w: a.width, h: a.height,
        clabels: a.labels, cvalues: a.values, cgrid: a.grid };
      for (const [k, v] of Object.entries(set)) if (v != null) L.p[k] = v;
      refresh(); return { ok: true, message: `${L.name}: ${FRAME_CHOICES.ckind.find(k => k[0] === L.p.ckind)[1].toLowerCase()} of ${parse(L.p.cdata).length} values`, layer: L.id };
    },
  });
  return { draw, parse, shown, niceMax };
})();
