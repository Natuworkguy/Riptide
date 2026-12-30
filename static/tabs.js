// Tab stops: a tab typed in a text layer moves the words after it to the next stop, so names and numbers line up in
// columns, as in a word processor. Tab stops in the Text section lists stops in px from the start of the line, each
// with an optional letter for how the words after it sit: none for their left edge on it, r for their right edge, c
// for their middle and . for the decimal point of a number ("200 400r 520c 640."); past the last of them, and with
// none, a stop comes every Tab width (0 for twice the size). A ~ and a character after a stop fills the room before it
// with that character, as the dots that lead to a page number in a table of contents ("640r~."; ~- and ~_ too). Drawn
// in the editor, letter by letter, with styled words
// and in the edit box, and kept in SVG, slide decks and Word documents both ways. Agents set tabs and tabW with
// update_layer.
const Tabs = (() => {
  Object.assign(DEFAULTS, { tabs: '', tabW: 0 });
  Object.assign(LABEL, { tabs: 'Tab stops', tabW: 'Tab width' });
  if (!PROPS.text.includes('tabs')) PROPS.text.splice(PROPS.text.indexOf('align') + 1, 0, 'tabs', 'tabW');
  for (const g of GROUPS) if (g[0] === 'Text' && !g[1].includes('tabs')) g[1].splice(g[1].indexOf('align') + 1, 0, 'tabs', 'tabW');
  window.PROP_SHOW = window.PROP_SHOW || {};
  // shown when the text has a tab in it, or stops are set
  PROP_SHOW.tabs = (L, o) => String(o.text).includes('\t') || !!String(o.tabs || '').trim();
  PROP_SHOW.tabW = PROP_SHOW.tabs;
  const AL = { l: 'left', r: 'right', c: 'center', '.': 'decimal', d: 'decimal' };
  const on = (o, s) => String(s ?? o.text).includes('\t') && !o.words && !(+o.wordGap > 0);
  const every = o => +o.tabW > 0 ? +o.tabW : 2 * (+o.size || 40);
  // the stops as [{x, al, lead}], from "200 400r 520c 640. 700r~." or a list of numbers or {x, align, leader}
  const SEEN = new Map();
  function stops(o) {
    const v = o.tabs; if (v == null || v === '') return [];
    const key = typeof v === 'string' ? v : JSON.stringify(v); let r = SEEN.get(key); if (r) return r;
    const list = Array.isArray(v) ? v : String(v).split(/[\s,;]+/);
    const ld = v => typeof v === 'string' && v.length === 1 && v.trim() ? v : null;
    r = list.map(q => { if (typeof q === 'number') return { x: q, al: 'left' }; if (q && typeof q === 'object') return { x: +q.x, al: AL[String(q.align || q.al || 'l')[0]] || (q.align === 'decimal' || q.al === 'decimal' ? 'decimal' : 'left'), lead: ld(q.leader ?? q.lead) };
      const m = /^(-?\d+(?:\.\d+)?)\s*([lrcd.]?)(?:~(\S))?$/i.exec(String(q).trim()); return m ? { x: +m[1], al: AL[m[2].toLowerCase()] || 'left', lead: m[3] || null } : null; })
      .filter(q => q && q.x > 0 && Number.isFinite(q.x)).sort((a, b) => a.x - b.x);
    SEEN.set(key, r); if (SEEN.size > 200) SEEN.delete(SEEN.keys().next().value); return r;
  }
  // the text form of stops, for the panel and files
  const text = list => list.map(q => `${Math.round(q.x * 100) / 100}${{ right: 'r', center: 'c', decimal: '.' }[q.al] || ''}${q.lead ? '~' + q.lead : ''}`).join(' ');
  const wOf = (c, o, s, start) => !s ? 0 : typeof Marks !== 'undefined' && Marks.on(o) ? Marks.width(c, o, s, start) : c.measureText(s).width;
  const dec = s => { const m = /[.,](?=\d)/.exec(s); return m ? m.index : s.length; };
  // where the pieces of a line between its tabs sit: [{a, b, x, w}] (letters a to b of the line, x from its start)
  // and how wide the line is
  function runs(c, o, line, start = 0) {
    const st = stops(o), tw = every(o), out = []; let pen = 0, at = 0;
    line.split('\t').forEach((p, i) => {
      const w = wOf(c, o, p, start + at); let x = pen;
      let fill = null;
      if (i > 0) { const s = st.find(q => q.x > pen + .5);
        if (s) { const lead = s.al === 'right' ? w : s.al === 'center' ? w / 2 : s.al === 'decimal' ? wOf(c, o, p.slice(0, dec(p)), start + at) : 0; x = Math.max(pen, s.x - lead); if (s.lead) fill = { ch: s.lead, from: pen, to: x }; }
        else x = (Math.floor(pen / tw + 1e-6) + 1) * tw; }
      out.push({ a: at, b: at + p.length, x, w, ...(fill ? { fill } : {}) }); pen = x + w; at += p.length + 1;
    });
    return { parts: out, w: pen };
  }
  const width = (c, o, line, start = 0) => line.includes('\t') ? runs(c, o, line, start).w : wOf(c, o, line, start);
  const widths = (c, o, lines) => { let at = 0; return lines.map(l => { const w = width(c, o, l, at); at += l.length + 1; return w; }); };
  // a line's pen positions letter by letter, as Marks.prefixes gives them ([ch, x, width, font, look]), the tabs
  // as wide as the jump they make
  function prefixes(c, o, line, start = 0) {
    const R = runs(c, o, line, start), out = [], mk = typeof Marks !== 'undefined' && Marks.on(o), f0 = c.font;
    R.parts.forEach((P, i) => { const piece = line.slice(P.a, P.b);
      if (mk) for (const q of Marks.prefixes(c, o, piece, start + P.a)) out.push([q[0], q[1] + P.x, q[2], q[3], q[4]]);
      else { let pre = ''; for (const ch of piece) { const x = c.measureText(pre).width; pre += ch; out.push([ch, P.x + x, c.measureText(pre).width - x, null, undefined]); } }
      const nx = R.parts[i + 1]; if (nx) out.push(['\t', P.x + P.w, nx.x - P.x - P.w, f0, null]); });
    return out;
  }
  // the leader characters before a part: where each sits, on a grid of its own so the dots of every line line up, clear
  // of the words either side
  function leaders(c, o, P) {
    if (!P.fill) return []; const ch = P.fill.ch, cw = c.measureText(ch).width, size = +o.size || 40, step = Math.max(cw, ch === '.' || ch === '\u00b7' ? size * .32 : cw), pad = size * .2;
    if (!(step > 0)) return []; const out = []; for (let k = Math.ceil((P.fill.from + pad) / step); k * step + cw <= P.fill.to - pad + .01; k++) out.push(k * step); return out;
  }
  // one line drawn from x: the letters shown (ln) of the full line F, from `start` in the text as typed
  function drawLine(c, o, ln, F, start, x, y) {
    const R = runs(c, o, F, start), mk = typeof Marks !== 'undefined' && Marks.on(o), M = mk ? Marks.lineScale(o, F, start) : 1;
    for (const P of R.parts) { if (P.a >= ln.length) break;
      // the room before it filled once the typing has reached it
      if (P.fill && P.a <= ln.length) for (const lx of leaders(c, o, P)) c.fillText(P.fill.ch, x + lx, y);
      const piece = ln.slice(P.a, Math.min(P.b, ln.length)); if (!piece) continue;
      if (mk) Marks.drawLine(c, o, piece, F, start + P.a, x + P.x, y, 0, M);
      else { if (o.strokeWidth > 0) c.strokeText(piece, x + P.x, y); c.fillText(piece, x + P.x, y); } }
  }
  // Wrap at with tabs: lines measured with their tabs
  function wrap(c, o, s, Wd) {
    let at = 0;
    return s.split('\n').map(par => { const ws = par.split(' '); let out = ws[0], cur = ws[0], curAt = at, pos = at + ws[0].length + 1;
      for (let i = 1; i < ws.length; i++) { const t = cur + ' ' + ws[i];
        if (cur && width(c, o, t, curAt) > Wd) { out += '\n' + ws[i]; cur = ws[i]; curAt = pos; } else { out += ' ' + ws[i]; cur = t; }
        pos += ws[i].length + 1; }
      at += par.length + 1; return out; }).join('\n');
  }
  // the stops in a file's units (k px each), and back
  const toFile = (o, k) => stops(o).map(q => ({ pos: Math.round(q.x * k), al: q.al }));
  return { on, every, stops, text, runs, width, widths, prefixes, drawLine, wrap, toFile, leaders };
})();
