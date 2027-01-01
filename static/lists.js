// Lists: a text layer's paragraphs as a bulleted or numbered list, each mark hanging in front of its paragraph and
// every wrapped line of it lined up after the mark, as in a word processor or a slide. List in the Text section
// picks Bullets, Circles, Squares, Numbers, Letters or Own mark (List mark, the same in front of each); List indent is
// how far the words sit from the mark (0 sets it from the size) and List from the first number. A paragraph with no
// words has no mark and is not counted. Kept in SVG, slide decks (as the deck's own bullets and numbers, both ways)
// and Word documents (each item with its mark). Agents use list_style.
const Lists = (() => {
  const KINDS = [['', 'None'], ['bullet', 'Bullets'], ['circle', 'Circles'], ['square', 'Squares'], ['number', 'Numbers'], ['letter', 'Letters'], ['custom', 'Own mark']];
  Object.assign(DEFAULTS, { list: '', listIndent: 0, listStart: 1, listMark: '•' });
  Object.assign(LABEL, { list: 'List', listIndent: 'List indent', listStart: 'List from', listMark: 'List mark' });
  FRAME_CHOICES.list = KINDS;
  if (!PROPS.text.includes('list')) PROPS.text.splice(PROPS.text.indexOf('align') + 1, 0, 'list', 'listIndent', 'listStart', 'listMark');
  for (const g of GROUPS) if (g[0] === 'Text' && !g[1].includes('list')) g[1].splice(g[1].indexOf('align') + 1, 0, 'list', 'listIndent', 'listStart', 'listMark');
  window.PROP_SHOW = window.PROP_SHOW || {};
  PROP_SHOW.listIndent = (L, o) => !!o.list; PROP_SHOW.listStart = (L, o) => o.list === 'number' || o.list === 'letter'; PROP_SHOW.listMark = (L, o) => o.list === 'custom';

  const on = o => !!o.list && !o.words && !(+o.wordGap > 0);
  const indent = o => on(o) ? (+o.listIndent > 0 ? +o.listIndent : Math.round(+o.size * 1.3 * 100) / 100) : 0;
  const letters = n => { let s = ''; n = Math.max(1, Math.round(n)); while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } return s; };
  function markOf(o, n) {
    switch (o.list) { case 'bullet': return '•'; case 'circle': return '◦'; case 'square': return '▪';
      case 'number': return `${Math.round(+o.listStart || 1) + n}.`; case 'letter': return `${letters(Math.round(+o.listStart || 1) + n)}.`; case 'custom': return String(o.listMark ?? '•'); }
    return '';
  }
  // for each line of the text as shown: the mark in front of it (on a paragraph's first line), and whether a line starts
  // a paragraph; a wrap takes a space's place, so a line starts one where the line before it ended with a break typed
  function info(o, lines) {
    const soft = softEnds(o), out = { mark: [], first: [], indent: indent(o) }; let n = 0;
    lines.forEach((l, i) => { const first = i === 0 || !soft[i - 1]; out.first.push(first);
      let has = false; if (first) { for (let j = i; j < lines.length; j++) { if (lines[j].trim()) { has = true; break; } if (!soft[j]) break; } }
      out.mark.push(first && has && l.trim() ? markOf(o, n++) : first && has ? null : null); });
    return out;
  }
  // a paragraph's mark shows once its first letter does (a typewriter reveal)
  function drawMarks(c, o, LI, xs, y0, lh, shown, ys = null) {
    if (!LI) return; const f0 = c.font, fill0 = c.fillStyle;
    LI.mark.forEach((m, i) => { if (!m || !(shown[i] && shown[i].length)) return; if (o.strokeWidth > 0) c.strokeText(m, xs[i] - LI.indent, ys ? ys[i] : y0 + i * lh); c.fillText(m, xs[i] - LI.indent, ys ? ys[i] : y0 + i * lh); });
    c.font = f0; c.fillStyle = fill0;
  }
  function setStyle(L, a) {
    if (L.type !== 'text') throw new Error(`"${L.name}" is not a text layer`);
    if (a.kind != null) { const v = a.kind === 'none' ? '' : a.kind === 'own' ? 'custom' : a.kind; if (!KINDS.some(([k]) => k === v)) throw new Error('kind: none, bullet, circle, square, number, letter or own'); L.p.list = v; }
    if (a.mark != null) { L.p.listMark = String(a.mark).slice(0, 8); if (a.kind == null) L.p.list = 'custom'; }
    if (a.indent != null) { const v = +a.indent; if (!(v >= 0)) throw new Error('indent is pixels, 0 or more'); L.p.listIndent = v; }
    if (a.start != null) { const v = Math.round(+a.start); if (!(v >= 1)) throw new Error('start is a whole number from 1'); L.p.listStart = v; }
    return { list: L.p.list || 'none', indent: indent(L.p), start: L.p.listStart, mark: L.p.list === 'custom' ? L.p.listMark : undefined };
  }
  document.addEventListener('DOMContentLoaded', () => {
    const pick = kind => () => { const ls = selLayers().filter(L => L.type === 'text'); if (!ls.length) return status('Pick a text layer'); for (const L of ls) L.p.list = L.p.list === kind ? '' : kind; commit(); WRAPS.clear(); refresh(); };
    COMMANDS.push({ group: 'Text', label: 'Bulleted list (each paragraph a point)', keys: [], run: pick('bullet') });
    COMMANDS.push({ group: 'Text', label: 'Numbered list (each paragraph a step)', keys: [], run: pick('number') });
    Object.assign(LIVE.ops, { list_style: a => { const L = a.layer != null ? S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) : selLayers()[0];
      if (!L) throw new Error(a.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'No layer picked'); const r = setStyle(L, a); commit(); WRAPS.clear(); refresh(); return { ok: true, layer: L.id, ...r }; } });
  });
  return { KINDS, on, indent, markOf, info, drawMarks, setStyle };
})();
