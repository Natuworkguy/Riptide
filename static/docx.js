// ---------- Word documents: placed as pages of text to lay out, and text written out as one ----------
// Copy often arrives as a Word document (.docx). Placing one makes a frame for each of its pages, the page's size,
// and lays its words down the way the document does: each paragraph a text layer in its style's font, size,
// weight, slant, colour and alignment (justified too), wrapped to the page's margins, with its space before and
// after and its line spacing; headings and titles from the document's own styles and theme; bulleted and numbered
// lists with their marks and indents; tables as cells in a grid with their borders and shading; and pictures at
// their size. Page breaks start a new page, and a page that fills up runs on into the next. A paragraph keeps the
// look of most of its words (one look a layer). Write text as a Word document does the reverse: every text layer,
// page by page in reading order, as a paragraph with its look, for a writer to edit. Agents use place_document and
// export_document.
const Docx = (() => {
  const kids = (el, name) => el ? [...el.children].filter(c => c.localName === name) : [];
  const kid = (el, name) => el ? [...el.children].find(c => c.localName === name) || null : null;
  const att = (el, name) => el ? el.getAttribute('w:' + name) ?? el.getAttribute(name) : null;
  const on = el => el ? !['0', 'false', 'off'].includes(String(att(el, 'val') ?? '1')) : undefined;
  const TW = 1 / 15;                                  // a twip (1/1440 inch) in pixels at 96 to the inch
  const EMU = 1 / 9525;
  // ----- a paragraph's and a run's look, from the document's defaults, its styles and their own settings -----
  function rLook(rPr, T) {
    if (!rPr) return {};
    const o = {}, f = kid(rPr, 'rFonts');
    if (f) { const th = att(f, 'asciiTheme') || att(f, 'hAnsiTheme'); o.font = th ? (/^major/.test(th) ? T.major : T.minor) : att(f, 'ascii') || att(f, 'hAnsi') || undefined; }
    const sz = kid(rPr, 'sz'); if (sz) o.pt = +att(sz, 'val') / 2;
    const b = kid(rPr, 'b'); if (b) o.bold = on(b);
    const i = kid(rPr, 'i'); if (i) o.italic = on(i);
    const c = kid(rPr, 'color'); if (c) { const v = att(c, 'val'); o.color = v && v !== 'auto' ? '#' + v.toLowerCase() : undefined; }
    const caps = kid(rPr, 'caps'); if (caps) o.caps = on(caps);
    const sc = kid(rPr, 'smallCaps'); if (sc) o.smallCaps = on(sc);
    const u = kid(rPr, 'u'); if (u) o.underline = !!att(u, 'val') && att(u, 'val') !== 'none';
    const sk = kid(rPr, 'strike') || kid(rPr, 'dstrike'); if (sk) o.strike = on(sk);
    const sp = kid(rPr, 'spacing'); if (sp) o.tracking = +att(sp, 'val') * TW;
    // raised and lowered letters, and a highlight (a marker colour, or a run's own shading)
    const va = kid(rPr, 'vertAlign'); if (va) { const v = att(va, 'val'); o.pos = v === 'superscript' ? 'sup' : v === 'subscript' ? 'sub' : undefined; }
    const hlt = kid(rPr, 'highlight'), sh = kid(rPr, 'shd'), HL = { yellow: 'ffff00', green: '00ff00', cyan: '00ffff', magenta: 'ff00ff', blue: '0000ff', red: 'ff0000', darkBlue: '000080', darkCyan: '008080', darkGreen: '008000', darkMagenta: '800080', darkRed: '800000', darkYellow: '808000', darkGray: '808080', lightGray: 'c0c0c0', black: '000000', white: 'ffffff' };
    if (hlt && HL[att(hlt, 'val')]) o.highlight = '#' + HL[att(hlt, 'val')];
    else if (sh && /^[0-9a-f]{6}$/i.test(att(sh, 'fill') || '') && att(sh, 'val') !== 'nil') o.highlight = '#' + att(sh, 'fill').toLowerCase();
    return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  }
  function pLook(pPr) {
    if (!pPr) return {};
    const o = {}, jc = att(kid(pPr, 'jc'), 'val');
    if (jc) o.align = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify', left: 'left', start: 'left' }[jc] || 'left';
    const sp = kid(pPr, 'spacing');
    if (sp) { if (att(sp, 'before') != null) o.before = +att(sp, 'before') * TW; if (att(sp, 'after') != null) o.after = +att(sp, 'after') * TW;
      if (att(sp, 'line') != null) { const r = att(sp, 'lineRule') || 'auto'; o.line = r === 'auto' ? { mult: +att(sp, 'line') / 240 } : { px: +att(sp, 'line') * TW, least: r === 'atLeast' }; } }
    const ind = kid(pPr, 'ind');
    if (ind) { const l = att(ind, 'left') ?? att(ind, 'start'), r = att(ind, 'right') ?? att(ind, 'end'), h = att(ind, 'hanging'), f = att(ind, 'firstLine');
      if (l != null) o.left = +l * TW; if (r != null) o.right = +r * TW; if (h != null) o.hanging = +h * TW; if (f != null) o.first = +f * TW; }
    const np = kid(pPr, 'numPr'); if (np) o.num = { id: att(kid(np, 'numId'), 'val'), lvl: +(att(kid(np, 'ilvl'), 'val') || 0) };
    if (kid(pPr, 'pageBreakBefore') && on(kid(pPr, 'pageBreakBefore'))) o.breakBefore = true;
    if (kid(pPr, 'contextualSpacing')) o.ctx = on(kid(pPr, 'contextualSpacing'));
    const bot = kid(kid(pPr, 'pBdr'), 'bottom'); if (bot && att(bot, 'val') !== 'none' && att(bot, 'val') !== 'nil') { const c = att(bot, 'color'); o.under = { w: Math.max(1, +(att(bot, 'sz') || 4) / 8 * 4 / 3), gap: +(att(bot, 'space') || 1) * 4 / 3, c: c && c !== 'auto' ? '#' + c.toLowerCase() : '#000000' }; }
    // tab stops, from the left margin (tabs.js)
    const tb = kid(pPr, 'tabs'); if (tb) o.tabs = kids(tb, 'tab').filter(q => !['clear', 'bar', 'num'].includes(att(q, 'val'))).map(q => ({ x: +att(q, 'pos') * TW, al: { right: 'right', end: 'right', center: 'center', decimal: 'decimal' }[att(q, 'val')] || 'left', lead: { dot: '.', hyphen: '-', underscore: '_', middleDot: '\u00b7', heavy: '_' }[att(q, 'leader')] || null }));
    const st = att(kid(pPr, 'pStyle'), 'val'); if (st) o.style = st;
    return o;
  }
  async function context(zip) {
    const T = { minor: 'Calibri', major: 'Calibri Light' };
    const th = await zip.xml('word/theme/theme1.xml');
    if (th) { const font = n => th.getElementsByTagNameNS('*', n)[0]?.getElementsByTagNameNS('*', 'latin')[0]?.getAttribute('typeface'); T.minor = font('minorFont') || T.minor; T.major = font('majorFont') || T.major; }
    const st = await zip.xml('word/styles.xml'), styles = new Map(); let defR = {}, defP = {}, normal = null, tableGrid = new Set();
    if (st) {
      const dd = kid(st, 'docDefaults'); defR = rLook(kid(kid(dd, 'rPrDefault'), 'rPr'), T); defP = pLook(kid(kid(dd, 'pPrDefault'), 'pPr'));
      for (const s of kids(st, 'style')) { const id = att(s, 'styleId'); styles.set(id, { type: att(s, 'type'), based: att(kid(s, 'basedOn'), 'val'), name: att(kid(s, 'name'), 'val') || id,
        r: rLook(kid(s, 'rPr'), T), p: pLook(kid(s, 'pPr')), borders: !!kid(kid(s, 'tblPr'), 'tblBorders') });
        if (att(s, 'type') === 'paragraph' && ['1', 'true', 'on'].includes(s.getAttribute('w:default'))) normal = id; }
    }
    const chain = (id, seen = new Set()) => { const s = styles.get(id); if (!s || seen.has(id)) return { r: {}, p: {}, borders: false }; seen.add(id); const b = chain(s.based, seen); return { r: { ...b.r, ...s.r }, p: { ...b.p, ...s.p }, borders: b.borders || s.borders, name: s.name || b.name }; };
    // lists: each list's levels, with their marks
    const nb = await zip.xml('word/numbering.xml'), abs = new Map(), nums = new Map();
    if (nb) { for (const a of kids(nb, 'abstractNum')) { const lv = new Map(); for (const l of kids(a, 'lvl')) lv.set(+att(l, 'ilvl'), { fmt: att(kid(l, 'numFmt'), 'val') || 'decimal', text: att(kid(l, 'lvlText'), 'val') ?? '%1.', start: +(att(kid(l, 'start'), 'val') || 1), p: pLook(kid(l, 'pPr')) }); abs.set(att(a, 'abstractNumId'), lv); }
      for (const n of kids(nb, 'num')) nums.set(att(n, 'numId'), abs.get(att(kid(n, 'abstractNumId'), 'val'))); }
    const rels = new Map(); const rx = await zip.xml('word/_rels/document.xml.rels'); if (rx) for (const r of kids(rx, 'Relationship')) rels.set(r.getAttribute('Id'), r.getAttribute('Target'));
    // the document's tab stop every so far (Word's own is half an inch)
    const sx = await zip.xml('word/settings.xml'), dt = sx?.getElementsByTagNameNS('*', 'defaultTabStop')[0], defTab = dt ? +(dt.getAttribute('w:val') || 720) * TW : 720 * TW;
    const hyph = !!sx?.getElementsByTagNameNS('*', 'autoHyphenation')[0] && sx.getElementsByTagNameNS('*', 'autoHyphenation')[0].getAttribute('w:val') !== 'false' && sx.getElementsByTagNameNS('*', 'autoHyphenation')[0].getAttribute('w:val') !== '0';
    // a character style (named looks for words) by its id, with its look as styled words have it (marks.js)
    const cstyle = id => { const s = styles.get(id); if (!s || s.type !== 'character' || /^(DefaultParagraphFont|Hyperlink|FollowedHyperlink)$/.test(id)) return null; const r = chain(id).r, look = {};
      if (r.bold != null) look.weight = r.bold ? 700 : 400; if (r.italic != null) look.italic = !!r.italic; if (r.color) look.fill = r.color; if (r.font) look.font = r.font; if (r.underline) look.underline = true; if (r.strike) look.strike = true;
      if (r.pos) look.pos = r.pos; if (r.highlight) look.highlight = r.highlight; if (r.tracking) look.track = Math.round(r.tracking * 10) / 10; if (r.pt) look.size = Math.round(r.pt * 4 / 3 * 100) / 100;
      return { name: String(s.name || id).slice(0, 40), look }; };
    // footnotes: each one's words, by Word's id
    const fn = new Map();
    for (const kind of ['footnote', 'endnote']) { const fx = await zip.xml(`word/${kind}s.xml`); if (fx) for (const f of kids(fx, kind)) { const ty = att(f, 'type'); if (ty && ty !== 'normal') continue;
      const ps = [...f.getElementsByTagNameNS('*', 'p')].map(p => [...p.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('')).filter(s => s.trim());
      fn.set(kind + ':' + att(f, 'id'), ps.join(' ').replace(/\s+/g, ' ').trim()); } }
    // comments (comments.js): who, when, the words, and which answer which and which are done
    const cx = await zip.xml('word/comments.xml'), cms = new Map();
    if (cx) { const ex = await zip.xml('word/commentsExtended.xml'), info = new Map(); if (ex) for (const e of ex.getElementsByTagNameNS('*', 'commentEx')) info.set(e.getAttribute('w15:paraId'), { parent: e.getAttribute('w15:paraIdParent'), done: e.getAttribute('w15:done') === '1' });
      for (const c of kids(cx, 'comment')) { const ps = [...c.getElementsByTagNameNS('*', 'p')], last = ps[ps.length - 1], pid = last?.getAttribute('w14:paraId');
        cms.set(att(c, 'id'), { by: att(c, 'author') || 'Someone', at: Date.parse(att(c, 'date') || '') || Date.now(), text: ps.map(p => [...p.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('')).join('\n').trim(), pid, ...(info.get(pid) || {}) }); } }
    const tracks = !!sx?.getElementsByTagNameNS('*', 'trackRevisions')[0] && !/^(false|0|off)$/.test(sx.getElementsByTagNameNS('*', 'trackRevisions')[0].getAttribute('w:val') || '');
    return { T, defR, defP, chain, cstyle, used: new Map(), fn, notes: new Map(), feet: 0, ends: 0, cms, normal: normal || 'Normal', nums, rels, zip, defTab, hyph, tracks };
  }
  const roman = n => { const v = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; let s = ''; for (const [k, r] of v) while (n >= k) { s += r; n -= k; } return s; };
  const mark = (fmt, n) => fmt === 'bullet' ? '' : fmt === 'lowerLetter' ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : fmt === 'upperLetter' ? String.fromCharCode(64 + ((n - 1) % 26) + 1) : fmt === 'lowerRoman' ? roman(n) : fmt === 'upperRoman' ? roman(n).toUpperCase() : String(n);
  // ----- a paragraph as one look and its words -----
  function paragraph(p, C, counters, tableP = {}) {
    const pPr = kid(p, 'pPr'), own = pLook(pPr), sty = C.chain(own.style || C.normal), P = { ...C.defP, ...tableP, ...sty.p, ...own };
    const base = { ...C.defR, ...sty.r }, runs = [], pics = [], inl = [], cmIds = []; let brk = false;
    // Word's page number, page count and date fields as fields (fields.js); others as the words they last showed
    const FW = { PAGE: '{page}', NUMPAGES: '{pages}', SECTIONPAGES: '{pages}', DATE: '{date}', CREATEDATE: '{date}', SAVEDATE: '{date}', PRINTDATE: '{date}' };
    // numbered captions (SEQ) and page cross-references (PAGEREF, to a bookmark, set right once the pages are laid)
    const fieldOf = s => { const w = String(s || '').trim().split(/\s+/), k = (w[0] || '').toUpperCase();
      if (k === 'SEQ' && w[1]) return `{count:${w[1].replace(/[{}:]/g, '')}}`; if (k === 'PAGEREF' && w[1]) return `{page of:#${w[1].replace(/[{}]/g, '')}}`;
      // an index entry and the index (bookindex.js)
      if (k === 'XE' && typeof BookIndex !== 'undefined') { const q = /XE\s+"([^"]*)"/i.exec(String(s)) || /XE\s+(\S+)/i.exec(String(s)); const e = q ? q[1].replace(/[{}]/g, '').replace(/\s+/g, ' ').trim() : '';
        // an entry with words of its own in place of its pages ("See Moon") points at another entry
        const see = /\\t\s+"\s*see(?:\s+also)?\s+([^"]+)"/i.exec(String(s)); if (see && e) { (C.sees ||= []).push([e, see[1]]); return null; }
        return e ? `{entry:${e.slice(0, 80)}}` : null; }
      if (k === 'INDEX' && typeof BookIndex !== 'undefined') return '{index}';
      return FW[k] || null; };
    const lookOf = r => { const rs = att(kid(kid(r, 'rPr'), 'rStyle'), 'val'); return { ...base, ...(rs ? C.chain(rs).r : {}), ...rLook(kid(r, 'rPr'), C.T) }; };
    // a field may run on over paragraphs (Word's index does): it goes on from the paragraph before
    // a table's formula field (=SUM(ABOVE)) is kept with what it last showed, for a table layer (calc.js)
    let fc = C.fc || null, tcCur = null; const forms = [];
    const walk = el => { for (const c of el.children) {
      // Word's tracked changes (trackchanges.js): what was added and taken out, with who and when
      if (['ins', 'del', 'moveFrom', 'moveTo'].includes(c.localName) && typeof Changes !== 'undefined') { const was = tcCur;
        tcCur = { k: c.localName === 'ins' || c.localName === 'moveTo' ? 'ins' : 'del', who: att(c, 'author') || 'Someone', when: Date.parse(att(c, 'date') || '') || Date.now() }; walk(c); tcCur = was; continue; }
      if (c.localName === 'r') { const ch = kid(c, 'fldChar'), it = kid(c, 'instrText');
        if (ch) { const ty = att(ch, 'fldCharType'); if (ty === 'begin') fc = { instr: '', token: null, on: false };
          else if (ty === 'separate' && fc) { fc.token = fieldOf(fc.instr); fc.on = true; if (fc.token) runs.push({ t: fc.token, R: lookOf(c) }); else if (/^\s*=/.test(fc.instr)) fc.form = runs.length; }
          else if (ty === 'end') { if (fc && !fc.on && fieldOf(fc.instr)) runs.push({ t: fieldOf(fc.instr), R: lookOf(c) }); if (fc?.form != null) forms.push({ f: fc.instr, shows: runs.slice(fc.form).map(r => r.t).join('') }); fc = null; } continue; }
        if (it && fc && !fc.on) { fc.instr += it.textContent; continue; }
        if (fc?.on && fc.token) continue; }
      if (c.localName === 'fldSimple' && /^\s*=/.test(att(c, 'instr') || '')) { const at0 = runs.length; walk(c); forms.push({ f: att(c, 'instr'), shows: runs.slice(at0).map(r => r.t).join('') }); continue; }
      if (c.localName === 'fldSimple' && fieldOf(att(c, 'instr'))) { const r = [...c.children].find(x => x.localName === 'r'); runs.push({ t: fieldOf(att(c, 'instr')), R: r ? lookOf(r) : base }); continue; }
      // a comment's mark: the comment goes with this paragraph
      if (c.localName === 'r' && kid(c, 'commentReference')) { cmIds.push(att(kid(c, 'commentReference'), 'id')); continue; }
      // a footnote's number: the note, in the look of the words before it (footnotes.js)
      const nref = c.localName === 'r' && (kid(c, 'footnoteReference') || kid(c, 'endnoteReference'));
      if (nref && typeof Footnotes !== 'undefined') { const wid = nref.localName.replace('Reference', '') + ':' + att(nref, 'id'); if (nref.localName === 'endnoteReference') C.ends++; else C.feet++;
        if (C.fn.has(wid)) { let id = [...C.notes].find(([, q]) => q.wid === wid)?.[0]; if (!id) { do id = 'w' + Math.random().toString(36).slice(2, 7); while (C.notes.has(id) || Footnotes.notes()[id]); C.notes.set(id, { wid, words: C.fn.get(wid) }); }
          runs.push({ t: `{note:${id}}`, R: runs.length ? runs[runs.length - 1].R : base }); } continue; }
      if (c.localName === 'r') { const rs = att(kid(kid(c, 'rPr'), 'rStyle'), 'val'), R = { ...base, ...(rs ? C.chain(rs).r : {}), ...rLook(kid(c, 'rPr'), C.T) }; let t = '';
        for (const x of c.children) { if (x.localName === 't' || (x.localName === 'delText' && tcCur?.k === 'del')) t += x.textContent; else if (x.localName === 'softHyphen') t += '\u00AD'; else if (x.localName === 'tab') t += '\t'; else if (x.localName === 'br') { if (att(x, 'type') === 'page') brk = true; else t += '\n'; } else if (x.localName === 'drawing') { // a picture in the line (wp:inline) goes in the words (inlinepics.js), where it stands
          if (kid(x, 'inline') && typeof Marks !== 'undefined') { if (t) { runs.push({ t: R.caps ? t.toUpperCase() : t, R, ...(tcCur ? { tc: tcCur } : {}) }); t = ''; } runs.push({ t: Marks.PIC, R, inl: inl.push(x) - 1 }); } else pics.push(x); } else if (x.localName === 'sym') t += '•'; }
        const cs = rs && C.cstyle?.(rs); if (cs && t.trim()) C.used.set(cs.name, cs.look);
        if (t) runs.push({ t: R.caps ? t.toUpperCase() : t, R, cs: cs?.name, ...(tcCur ? { tc: tcCur } : {}) }); }
      else if (['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple', 'customXml'].includes(c.localName)) walk(c);
    } };
    walk(p); C.fc = fc && fc.on && fc.token ? fc : null;
    // a picture in the line stays in the words when there are words with it and it is no taller than a few lines;
    // alone in its paragraph, or big, it is a picture of its own under the words, as before
    if (inl.length) { const words = runs.some(r => r.inl == null && r.t.trim()), szPx = (base.pt || 11) * 4 / 3;
      for (let k = runs.length - 1; k >= 0; k--) { const r = runs[k]; if (r.inl == null) continue; const e = inl[r.inl].getElementsByTagNameNS('*', 'extent')[0], h = +(e?.getAttribute('cy') || 0) * EMU;
        if (!words || !(h > 0) || h > szPx * 4) { pics.unshift(inl[r.inl]); runs.splice(k, 1); } } }
    // its mark, for a list item
    let prefix = '', lvl = null;
    if (P.num && P.num.id !== '0' && C.nums.get(P.num.id)) { lvl = C.nums.get(P.num.id).get(P.num.lvl) || { fmt: 'bullet', text: '•', start: 1, p: {} };
      const key = P.num.id, cs = counters.get(key) || []; cs[P.num.lvl] = (cs[P.num.lvl] ?? lvl.start - 1) + 1; for (let k = P.num.lvl + 1; k < cs.length; k++) cs[k] = undefined; counters.set(key, cs);
      prefix = lvl.fmt === 'bullet' ? '•  ' : lvl.text.replace(/%(\d)/g, (m, d) => mark((C.nums.get(P.num.id).get(+d - 1) || lvl).fmt, cs[+d - 1] ?? 1)) + '  '; }
    const LP = { ...P, ...(lvl ? Object.fromEntries(Object.entries(lvl.p).filter(([k]) => ['left', 'hanging', 'first'].includes(k))) : {}), ...own };
    // the look of most of its letters
    const tally = new Map(); for (const r of runs) { if (r.tc?.k === 'del') continue; const k = JSON.stringify(r.R); tally.set(k, (tally.get(k) || 0) + r.t.replace(/\s/g, '').length); }
    const main = runs.length ? JSON.parse([...tally.entries()].sort((a, b) => b[1] - a[1])[0][0]) : base;
    // words in another weight, slant, colour, font, size or with lines are styled words (marks.js)
    const marks = [], tcs = []; let text = '';
    for (const r of runs) { const t = typeof Tabs !== 'undefined' ? r.t : r.t.replace(/\t/g, '    '), m = {};
      // taken out in Word: not in the words, kept as a deletion where it was; added: kept as an insertion
      if (r.tc?.k === 'del') { tcs.push({ k: 'del', at: text.length, text: t, who: r.tc.who, when: r.tc.when }); continue; }
      if (r.tc?.k === 'ins' && t) tcs.push({ k: 'ins', a: text.length, b: text.length + t.length, who: r.tc.who, when: r.tc.when });
      if (!!r.R.bold !== !!main.bold) m.weight = r.R.bold ? 700 : 400; if (!!r.R.italic !== !!main.italic) m.italic = !!r.R.italic;
      if ((r.R.color || '#000000') !== (main.color || '#000000')) m.fill = r.R.color || '#000000'; if (r.R.font && r.R.font !== main.font) m.font = r.R.font;
      if (r.R.underline) m.underline = true; if (r.R.strike) m.strike = true; if (r.R.pos) m.pos = r.R.pos; if (r.R.highlight) m.highlight = r.R.highlight; if (Math.abs((r.R.tracking || 0) - (main.tracking || 0)) > .05) m.track = Math.round((r.R.tracking || 0) * 100) / 100; if (r.R.pt && Math.abs(r.R.pt - (main.pt || 11)) > .25 && !r.R.pos) m.size = Math.round(r.R.pt * 4 / 3 * 100) / 100;
      if (r.cs) m.cs = r.cs;
      if (r.inl != null) { m.pic = 'inl:' + r.inl; delete m.size; }
      if (Object.keys(m).length && t) marks.push({ a: text.length, b: text.length + t.length, ...m }); text += t; }
    // raised and lowered letters may be set smaller by hand too; they are not another size of the paragraph
    // words in sizes of their own are kept as styled words, so a paragraph that mixes sizes is one layer as it is
    const mixed = false;
    const bms = [...p.getElementsByTagNameNS('*', 'bookmarkStart')].map(b => att(b, 'name')).filter(Boolean);
    const formula = forms.length === 1 && typeof Calc !== 'undefined' && text.trim() === forms[0].shows.trim() ? Calc.fromWord(forms[0].f) : null;
    return { text, marks, mark: prefix.trim(), R: main, P: LP, style: own.style || C.normal, styleName: sty.name || '', pics, inl, brk, mixed, empty: !runs.length, cmIds, bms, tc: tcs.length ? Changes.fromWord(tcs) : null, formula };
  }
  async function picture(dr, C, cache) {
    const blip = dr.getElementsByTagNameNS('*', 'blip')[0], rid = blip?.getAttribute('r:embed'), ext = dr.getElementsByTagNameNS('*', 'extent')[0];
    const w = +(ext?.getAttribute('cx') || 0) * EMU, h = +(ext?.getAttribute('cy') || 0) * EMU; if (!rid || !(w > 0)) return null;
    const target = C.rels.get(rid); if (!target) return null; const path = 'word/' + target.replace(/^\.?\//, '').replace(/^\/word\//, '');
    if (!cache.has(path)) { const b = await C.zip.read(path); const ext2 = (path.split('.').pop() || 'png').toLowerCase(), type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }[ext2];
      const ids = b && type ? await addAssets([new File([b], path.split('/').pop(), { type })]) : []; cache.set(path, ids[0] ?? null); }
    return { id: cache.get(path), w, h };
  }
  const lineHPct = (P, pt) => { const l = P.line; if (!l) return 117; if (l.mult) return Math.round(117 * l.mult); const px = l.px, sz = pt * 4 / 3; return Math.round(Math.max(l.least ? 117 : 1, px / sz * 100)); };
  // ----- placing a document -----
  async function place(bytes, name = 'document.docx') {
    const zip = await ZipRead.open(bytes), doc = await zip.xml('word/document.xml'); if (!doc) throw new Error('it has no document in it');
    const C = await context(zip), body = kid(doc, 'body'), sect = kid(body, 'sectPr'), pg = kid(sect, 'pgSz'), mar = kid(sect, 'pgMar');
    const PW = (+(att(pg, 'w') || 12240)) * TW, PH = (+(att(pg, 'h') || 15840)) * TW, M = { t: +(att(mar, 'top') ?? 1440) * TW, r: +(att(mar, 'right') ?? 1440) * TW, b: +(att(mar, 'bottom') ?? 1440) * TW, l: +(att(mar, 'left') ?? 1440) * TW };
    commit(); const h0 = hi, empty = !S.layers.length, gap = 80;
    const top0 = empty ? gap : S.h + gap; let page = null, y = 0, pages = [], mixed = 0, pics = 0, tables = 0;
    const cache = new Map(), counters = new Map(), made = [], pinned = [], marked = new Map(); let prev = null;
    const newPage = () => { const n = pages.length, fx = gap + n * (PW + gap), fy = top0;
      page = makeLayer('group', { x: fx + PW / 2, y: fy + PH / 2, w: PW, h: PH, ax: fx + PW / 2, ay: fy + PH / 2, w0: PW, h0: PH, frame: true, clip: true, ffill: '#ffffff' }, `Page ${n + 1}`);
      page._ox = fx; page._oy = fy; pages.push(page); y = M.t; footH = 0; };
    const put = (type, p, nm) => { const L = makeLayer(type, p, nm); L.parent = page.id; made.push(L); return L; };
    const fit = (h, foot = 0) => { if (!page) newPage(); else if (y + h > PH - M.b - footH - foot && y > M.t + 1) newPage(); };
    // the room a paragraph's footnotes take at the page's foot, set at about three quarters of its size
    let footH = 0; const footOf = (para, size) => { const ids = [...String(para.text).matchAll(/\{note:([a-z0-9]+)\}/g)].map(m => m[1]); if (!ids.length) return 0;
      const fs = Math.max(9, Math.round(size * 0.72)), per = Math.max(10, (PW - M.l - M.r) / (fs * 0.5)); return ids.reduce((s, id) => s + Math.ceil(((C.notes.get(id)?.words || '').length + 3) / per) * fs * 1.25, 0) + (footH ? 0 : fs * 1.2); };
    // a text layer laid at the cursor: wrapped, measured with its font loaded, moved to the next page if it does not fit
    // Word's paragraph styles as text styles (textstyles.js): the style's own look, made the first time it is met;
    // a paragraph set apart by hand keeps its own look and shows the style's name with a star
    const styleName = para => { if (!para.style || para.style === C.normal || !para.styleName || typeof TextStyles === 'undefined') return null;
      const n = String(para.styleName).replace(/^\w/, ch => ch.toUpperCase()).slice(0, 40); if (TextStyles.all()[n]) return n;
      const ch = C.chain(para.style), R = { ...C.defR, ...ch.r }, P = { ...C.defP, ...ch.p }, pt = R.pt || 11;
      TextStyles.define(n, { font: R.font || C.T.minor, weight: R.bold ? 700 : 400, size: Math.round(pt * 4 / 3 * 100) / 100, lineh: lineHPct(P, pt), spacing: R.tracking || 0, italic: !!R.italic, tcase: R.smallCaps && !R.caps ? 'small' : 'none', align: P.align === 'both' ? 'justify' : P.align || 'left' });
      return n; };
    const text = async (para, x, w, nm) => {
      // its pictures in the words: in Media, as tall as in Word
      for (const m of para.marks || []) if (String(m.pic || '').startsWith('inl:')) { const q = await picture(para.inl[+m.pic.slice(4)], C, cache);
        if (q?.id) { pics++; m.pic = q.id; m.size = Math.round(q.h / Marks.PIC_H * 100) / 100; } else delete m.pic; }
      const R = para.R, pt = R.pt || 11, size = Math.round(pt * 4 / 3 * 100) / 100, p = { text: para.text || ' ', size, weight: R.bold ? 700 : 400, italic: !!R.italic, ...(R.smallCaps && !R.caps ? { tcase: 'small' } : {}), font: R.font || C.T.minor, fill: R.color || '#000000',
        align: para.P.align || 'left', lineh: lineHPct(para.P, pt), wrapW: Math.max(20, Math.round(w)), spacing: R.tracking || 0, x: 0, y: 0, ...(C.hyph ? { hyph: true } : {}), ...(para.marks?.length ? { marks: para.marks } : {}), ...(para.tc?.length ? { tc: para.tc, tcSeen: para.text || ' ' } : {}), ...(para.listProps || {}),
        // tab stops from where its words start, Word's own measured from the margin (tabs.js)
        ...(String(para.text).includes('\t') && typeof Tabs !== 'undefined' ? { tabs: Tabs.text((para.P.tabs || []).map(q => ({ x: Math.round((q.x - (para.tabOff || 0)) * 100) / 100, al: q.al, lead: q.lead })).filter(q => q.x > 0)), tabW: Math.round(C.defTab * 100) / 100 } : {}) };
      const tn = styleName(para); if (tn) p.tstyle = tn;
      await Fonts.ready([{ type: 'text', p, keys: {} }]);
      const ls = caseText(p).split('\n'), h = lineYs(p, ls).h;   // a line with bigger words of its own is taller
      return { p, h, x, w, nm };
    };
    const lay = (t, yy) => { const L = put('text', { ...t.p, x: page._ox + t.x + t.w / 2, y: page._oy + yy + t.h / 2 }, t.nm); return L; };
    for (const el of body.children) {
      if (el.localName === 'p') {
        const para = paragraph(el, C, counters); if (para.mixed) mixed++;
        if (para.P.breakBefore && page) newPage();
        // contextual spacing: no space between paragraphs of one style that ask for it, as in a list
        let before = para.P.before ?? 0; const after = para.P.after ?? 0;
        if (para.P.ctx && prev && prev.style === para.style) { y -= prev.after; before = 0; }
        // and none at the top of a page
        if (page && y <= M.t + .5) before = 0;
        const indent = M.l + (para.P.left || 0), w = PW - M.l - M.r - (para.P.left || 0) - (para.P.right || 0);
        const first = para.mark ? indent : indent + (para.P.first || 0) - (para.P.hanging || 0);
        if (!page) newPage();
        // a list item (lists.js): its mark hangs out to the left of its words, which keep their own edge as they wrap
        const hang = para.P.hanging || 18, item = para.mark ? { ...para, listProps: { list: 'custom', listMark: para.mark, listIndent: Math.round(hang * 100) / 100 }, tabOff: indent - M.l } : { ...para, tabOff: first - M.l };
        if (!para.empty) { const t = await text(item, para.mark ? indent - hang : first, para.mark ? w + hang : w - (para.P.first || 0) + (para.P.hanging || 0), para.text.split('\n')[0].replace(/\{[^{}]*\}/g, '').replace(/\uFFFC/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Text'); const pg0 = page, ft = footOf(para, t.p.size); fit(before + t.h, ft); if (page !== pg0) { before = 0; footH = 0; } y += before;
          const TL = lay(t, y); if (para.cmIds.length) pinned.push([TL, para.cmIds]); for (const b of para.bms) marked.set(b, TL); y += t.h; footH += page !== pg0 ? footOf(para, t.p.size) : ft;
          if (para.P.under) { const u = para.P.under; y += u.gap; put('path', { x: page._ox + indent + w / 2, y: page._oy + y, w, h: 1, vb: `0 0 ${w} 1`, pathd: `M0 0.5 L${w} 0.5`, pfill: false, stroke: u.c, strokeWidth: u.w, cap: 'butt' }, 'Rule'); y += u.w; }
          y += after; }
        else { const R = para.R, pt = R.pt || 11; y += before + (pt * 4 / 3) * lineHPct(para.P, pt) / 100 * (para.pics.length ? 0 : 1) + after; }
        for (const dr of para.pics) { const q = await picture(dr, C, cache); if (!q) continue; pics++; fit(q.h); const cx = para.P.align === 'center' ? (PW - q.w) / 2 : para.P.align === 'right' ? PW - M.r - q.w : first;
          if (q.id) put('image', { asset: q.id, x: page._ox + cx + q.w / 2, y: page._oy + y + q.h / 2, w: q.w, h: q.h, radius: 0 }, 'Picture'); else put('rect', { x: page._ox + cx + q.w / 2, y: page._oy + y + q.h / 2, w: q.w, h: q.h, fill: '#d9d9d9', radius: 0 }, 'Picture this browser cannot show');
          y += q.h + after; }
        if (para.brk) newPage();
        prev = { style: para.style, after: para.empty ? 0 : after };
      } else if (el.localName === 'tbl') {
        prev = null;
        tables++; if (!page) newPage();
        const tblPr = kid(el, 'tblPr'), tsty = C.chain(att(kid(tblPr, 'tblStyle'), 'val')), borders = tsty.borders || !!kid(tblPr, 'tblBorders') || /grid/i.test(tsty.name || '');
        const cols = kids(kid(el, 'tblGrid'), 'gridCol').map(g => +att(g, 'w') * TW), tw = cols.reduce((a, b) => a + b, 0) || (PW - M.l - M.r);
        const scale = Math.min(1, (PW - M.l - M.r) / tw), cw = cols.map(c => c * scale);
        // the space inside each cell, the table's own or Word's usual
        const mar = kid(tblPr, 'tblCellMar'), side = n => { const e = kid(mar, n) || kid(mar, n === 'left' ? 'start' : n === 'right' ? 'end' : n); return e ? +att(e, 'w') * TW : null; };
        const pad = side('left') ?? 108 * TW, padR = side('right') ?? pad, padT = side('top') ?? 0, padB = side('bottom') ?? 0;
        const line = el => { if (!el) return null; const v = att(el, 'val'); if (!v || v === 'none' || v === 'nil') return null; const c = att(el, 'color'); return { c: c && c !== 'auto' ? '#' + c.toLowerCase() : '#000000', w: Math.max(1, +(att(el, 'sz') || 4) / 8 * 4 / 3) }; };
        // every row measured first: a table that fits on a page and looks as one table layer can show it comes in as one
        const rowsIn = [], tb0 = kid(tblPr, 'tblBorders'), tEdge = (tb0 && ['insideH', 'top', 'insideV', 'left'].map(n => line(kid(tb0, n))).find(Boolean)) || (borders && !tb0 ? { c: '#000000', w: 1 } : null);
        for (const tr of kids(el, 'tr')) {
          const cells = []; let ci = 0;
          for (const tc of kids(tr, 'tc')) { const tcPr = kid(tc, 'tcPr'), span = +(att(kid(tcPr, 'gridSpan'), 'val') || 1), x = M.l + cw.slice(0, ci).reduce((a, b) => a + b, 0), w = cw.slice(ci, ci + span).reduce((a, b) => a + b, 0), c0 = ci; ci += span;
            const vmEl = kid(tcPr, 'vMerge'), vm = vmEl ? (att(vmEl, 'val') === 'restart' ? 'restart' : 'continue') : null;
            const shd = att(kid(tcPr, 'shd'), 'fill'), paras = kids(tc, 'p').map(p => paragraph(p, C, counters, tsty.p)).filter(q => !q.empty);
            let at = 0; const cm = paras.flatMap(q => { const ms = (q.marks || []).map(m => ({ ...m, a: m.a + at, b: m.b + at })); at += q.text.length + 1; return ms; });
            const t = paras.length ? await text({ ...paras[0], text: paras.map(q => q.text).join('\n'), marks: cm }, x + pad, w - pad - padR, (paras[0].text || 'Cell').slice(0, 40)) : null;
            const tb = kid(tcPr, 'tcBorders'), own = tb ? ['top', 'left', 'bottom', 'right'].map(n => line(kid(tb, n) || kid(tb, n === 'left' ? 'start' : n === 'right' ? 'end' : n))).find(Boolean) : null;
            const after = paras.length ? paras[paras.length - 1].P.after ?? 0 : 0;
            cells.push({ x, w, t, after, c0, span, vm, text: paras.map(q => q.text).join('\n'), formula: paras.length === 1 ? paras[0].formula : null, edge: own || tEdge, shd: shd && shd !== 'auto' ? '#' + shd.toLowerCase() : null }); }
          const rh = Math.max(12, ...cells.map(c => c.t ? padT + c.t.h + c.after + padB + 1 : 0));
          rowsIn.push({ cells, rh, head: !!kid(kid(tr, 'trPr'), 'tblHeader') });
        }
        const whole = typeof Table !== 'undefined' ? asTable(rowsIn, cols.length, cw, pad, PH - M.t - M.b) : null;
        if (whole) { fit(whole.h); put('table', { ...whole.p, x: page._ox + M.l + whole.w / 2, y: page._oy + y + whole.h / 2, w: whole.w, h: whole.h }, `Table ${tables}`); y += whole.h; }
        else for (const { cells, rh } of rowsIn) {
          fit(rh);
          for (const c of cells) { if (c.shd || c.edge) put('rect', { x: page._ox + c.x + c.w / 2, y: page._oy + y + rh / 2, w: c.w, h: rh, radius: 0, fill: c.shd || '#ffffff00', stroke: c.edge?.c || '#000000', strokeWidth: c.edge ? c.edge.w : 0 }, 'Cell');
            if (c.t) lay(c.t, y + padT); }
          y += rh;
        }
        y += 8;
      }
    }
    if (!pages.length) newPage();
    // each page cross-reference points at the layer its bookmark sits in, by a name only that layer has
    for (const L of made) if (L.type === 'text' && String(L.p.text).includes('{page of:#')) L.p.text = L.p.text.replace(/\{page of:#([^{}]+)\}/g, (m0, b) => { const T = marked.get(b); if (!T) return '?';
      T.name = String(T.name).replace(/[{}]/g, '').trim() || 'Text'; if (S.layers.some(X => X !== T && X.name === T.name)) T.name = `${T.name.slice(0, 34)} ${T.id}`; return `{page of:${T.name}}`; });
    if (typeof BookIndex !== 'undefined') for (const [e, to] of C.sees || []) BookIndex.addSee(e, to);
    if (typeof Changes !== 'undefined') { for (const L of made) if (L.type === 'text' && L.p.tcSeen != null && L.p.tcSeen !== L.p.text) Changes.follow(L, false);
      if (C.tracks && !Changes.st().on) Changes.setOn(true); else if (Changes.st().on) Changes.adopt(made); }
    if (typeof Footnotes !== 'undefined') { for (const [id, q] of C.notes) Footnotes.notes()[id] = q.words || 'Note';
      if (C.notes.size) { const pr = kid(sect, C.ends && !C.feet ? 'endnotePr' : 'footnotePr'), fmt = att(kid(pr, 'numFmt'), 'val'), again = att(kid(pr, 'numRestart'), 'val');
        const fmt0 = fmt || (C.ends && !C.feet ? 'lowerRoman' : '');
        S.fnoteSet = { ...Footnotes.set(), place: C.ends && !C.feet ? 'end' : 'foot', ...(fmt0 ? { style: /Roman/.test(fmt0) ? 'roman' : /Letter/.test(fmt0) ? 'letter' : fmt0 === 'chicago' ? 'symbol' : 'num' } : {}), ...(again ? { restart: again === 'eachPage' } : {}) }; } }
    if (typeof CharStyles !== 'undefined') for (const [n, look] of C.used) if (!CharStyles.all().some(x => x.name === n)) CharStyles.define(n, look);
    const W = gap + pages.length * (PW + gap);
    // the canvas grows to hold the pages where they were laid (never moving what was there)
    if (empty) { S.w = Math.min(8192, Math.round(W)); S.h = Math.min(8192, Math.round(PH + 2 * gap)); } else { S.w = Math.min(8192, Math.max(S.w, Math.round(W))); S.h = Math.min(8192, Math.round(top0 + PH + gap)); }
    // each comment pinned at the right end of its paragraph's first line, shown all through; answers go under the first
    if (typeof Comments !== 'undefined' && C.cms.size) { const byPid = new Map();
      for (const [L, ids] of pinned) ids.forEach((id, k) => { const q = C.cms.get(id); if (!q || !q.text) return; const par = q.parent && byPid.get(q.parent);
        if (par) { par.replies.push({ by: q.by, text: q.text, at: q.at }); if (q.pid) byPid.set(q.pid, par); return; }
        const b = bounds(L, 0), o = state(L, 0), c = Comments.add({ text: q.text, by: q.by, t: 0, end: S.dur, x: o.x + b.w / 2 + 14 + 26 * k, y: o.y - b.h / 2 + 10 });
        c.at = q.at; c.done = !!q.done; if (q.pid) byPid.set(q.pid, c); }); }
    tidyGroups(); setSelection(pages.map(F => F.id)); refresh(true); commit();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    const said = [`Placed ${name}: ${pages.length} page${pages.length === 1 ? '' : 's'} as frames, ${made.filter(L => L.type === 'text').length} text layers`];
    if (mixed) said.push(`${mixed} paragraph${mixed === 1 ? ' mixes sizes; it takes' : 's mix sizes; each takes'} the size of most of its words`);
    status(said.join('; '));
    return { pages: pages.length, page_size: [Math.round(PW), Math.round(PH)], text_layers: made.filter(L => L.type === 'text').length, pictures: pics, tables, mixed_paragraphs: mixed, frames: pages.map(F => F.name) };
  }

  // a Word table as one table layer (table.js) when it fits on a page and its cells look as one table can: one fill
  // for the header and one or two for the rows in turn, one line round every cell or none, one font and one colour of
  // words for each; else null, and it comes in cell by cell
  function asTable(rowsIn, n, cw, pad, room) {
    const H = rowsIn.reduce((a, r) => a + r.rh, 0); if (!rowsIn.length || !n || H > room) return null;
    const R = rowsIn.map(() => Array(n).fill('')), all = [];
    for (let r = 0; r < rowsIn.length; r++) for (const c of rowsIn[r].cells) {
      if (c.vm === 'continue') { if (c.span > 1) return null; R[r][c.c0] = '^'; continue; }
      R[r][c.c0] = c.formula && Calc.known(c.formula) ? c.formula : String(c.text).replace(/^[<^]$/, m => m + ' ').replace(/^(\s*)([='])/, "$1'$2"); for (let k = 1; k < c.span; k++) R[r][c.c0 + k] = '<'; all.push({ ...c, r });
    }
    const fillOf = c => (c.shd || '#ffffff').toLowerCase(), first = new Set(all.filter(c => c.r === 0).map(fillOf)), rest = new Set(all.filter(c => c.r > 0).map(fillOf));
    let head = 0; while (head < rowsIn.length - 1 && rowsIn[head].head) head++;
    if (!head && rowsIn.length > 1 && first.size === 1 && !rest.has([...first][0])) head = 1;
    const role = c => c.r < head ? 'h' : (c.r - head) % 2 ? 'b2' : 'b1', fills = {}, inks = {}, fonts = new Set(), sizes = [], edges = new Set(), aligns = {};
    for (const c of all) { (fills[role(c)] ||= new Set()).add(fillOf(c)); edges.add(c.edge ? `${c.edge.c}|${c.edge.w}` : 'none');
      if (c.t && c.text.trim()) { (inks[c.r < head ? 'h' : 'b'] ||= new Set()).add(String(c.t.p.fill || '#000000').toLowerCase()); fonts.add(c.t.p.font); sizes.push(+c.t.p.size || 14.67); aligns[c.t.p.align || 'left'] = (aligns[c.t.p.align || 'left'] || 0) + 1; } }
    if (!Object.values(fills).every(x => x.size === 1) || !Object.values(inks).every(x => x.size === 1) || fonts.size > 1 || edges.size > 1) return null;
    const one = k => [...(fills[k] || [])][0], body = one('b1') || '#ffffff', band = one('b2') && one('b2') !== body ? one('b2') : '', [lc, lw] = [...edges][0] === 'none' ? ['#000000', 0] : [...edges][0].split('|');
    const nums = all.filter(c => c.r >= head && c.t && Table.NUM.test(c.text.trim())), talign = Object.entries(aligns).sort((x, y) => y[1] - x[1])[0]?.[0] || 'left';
    const r2 = v => Math.round(v * 100) / 100, W = cw.reduce((a, b) => a + b, 0);
    const out = { w: W, h: H, p: { tcells: Table.write(R), thead: head, tfill: body, tband: band, theadFill: one('h') || body,
      ttext: [...(inks.b || ['#000000'])][0], theadText: [...(inks.h || inks.b || ['#000000'])][0], tline: lc, tlineW: +lw, tgrid: +lw > 0 ? 'all' : 'none',
      tcols: cw.map(r2).join(' '), tpad: r2(pad), tsize: r2(sizes.sort((x, y) => x - y)[sizes.length >> 1] || 14.67), font: [...fonts][0] || 'Inter',
      talign: talign === 'both' || talign === 'justify' ? 'left' : talign, tnum: nums.length > 0 && nums.every(c => c.t.p.align === 'right'), tradius: 0 } };
    // as tall as the table layer draws it (its cells keep their room above and below the words too)
    out.h = Math.max(H, Table.layout({ ...DEFAULTS, ...out.p, w: W, h: H }).H); return out.h > room ? null : out;
  }
  // ----- writing text as a Word document -----
  const X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function reading(t) {
    // pages: frames in reading order, then whatever is on no frame; on each, top to bottom, then left to right
    const frames = S.layers.filter(L => L.type === 'group' && L.p.frame).map(F => ({ F, b: bounds(F, t), o: state(F, t) })).sort((a, b) => Math.abs(a.o.y - b.o.y) > 40 ? a.o.y - b.o.y : a.o.x - b.o.x);
    const of = L => { let G = groupOf(L); while (G && !G.p.frame) G = groupOf(G); return G; };
    const texts = S.layers.filter(L => (L.type === 'text' || (L.type === 'table' && typeof Table !== 'undefined')) && !L.hidden && L.p.fnArea == null && String(L.p.text ?? '').trim().toLowerCase() !== '{notes}'), out = [];
    const order = ls => ls.map(L => ({ L, o: state(L, t) })).sort((a, b) => { const ay = a.o.y - bounds(a.L, t).h / 2, by = b.o.y - bounds(b.L, t).h / 2; return Math.abs(ay - by) > 4 ? ay - by : a.o.x - b.o.x; });
    // what sits on one line together (a list's mark and its words, a table row's cells) is one paragraph
    const rows = items => { const out2 = []; for (const it of items) { const top = it.o.y - bounds(it.L, t).h / 2, last = out2[out2.length - 1];
        if (it.L.type === 'table') { out2.push({ top, parts: [it], table: true }); continue; }
        if (last && !last.table && Math.abs(last.top - top) <= 3) last.parts.push(it); else out2.push({ top, parts: [it] }); }
      return out2.map(r => { if (r.table) return { L: r.parts[0].L, o: r.parts[0].o, table: true }; const main = r.parts.reduce((a, b) => caseOnly(b.o).length > caseOnly(a.o).length ? b : a);
        const sep = r.parts.length > 1 && r.parts[0].L.name === 'List mark' ? ' ' : '\t', segments = [], fields = [], changes = []; let at = 0;
        // each part's styled words (marks.js), where they fall in the joined line
        const text = r.parts.map((q, j) => { const raw = caseOnly(q.o); if (j) at += sep.length;
          // a list's items each with its mark in front (lists.js); styled words move along with their letters
          const LI = typeof Lists !== 'undefined' && Lists.on(q.o), pre = []; let tx = raw;
          if (LI) { let n = 0, pos = 0; tx = raw.split('\n').map(l => { const m = l.trim() ? Lists.markOf(q.o, n++) + '\t' : ''; pre.push([pos, m.length]); pos += l.length + 1; return m + l; }).join('\n'); }
          const move = v => v + pre.filter(([p0]) => p0 <= v).reduce((t2, [, n]) => t2 + n, 0);
          if (Marks.on(q.o)) for (const g of Marks.segs(q.o, 0, raw.length)) if (g.st) segments.push({ a: move(g.a) + at, b: move(g.b) + at, st: g.st });
          if (typeof Fields !== 'undefined') for (const f of Fields.ranges(q.o)) fields.push({ a: move(f.a) + at, b: move(f.b) + at, kind: f.kind, id: f.id, arg: f.arg });
          if (typeof Changes !== 'undefined') for (const c of Changes.ranges(q.o)) changes.push({ ...c, a: move(c.a) + at, b: move(c.b) + at });
          at += tx.length; return tx; }).join(sep);
        return { L: main.L, o: main.o, text, segments, fields, changes }; }); };
    for (const { F } of frames) out.push({ page: F.name, items: rows(order(texts.filter(L => of(L) === F))) });
    const loose = texts.filter(L => !of(L)); if (loose.length) out.push({ page: null, items: rows(order(loose)) });
    return out.filter(g => g.items.length);
  }
  // a layer's tab stops as Word's, from the margin, with its own every so far past them when it is not Word's half inch
  const LEAD = { '.': 'dot', '-': 'hyphen', '_': 'underscore', '\u00b7': 'middleDot' };
  const tabsXml = o => { if (typeof Tabs === 'undefined') return ''; const st = Tabs.stops(o).map(q => [q.x, q.al, q.lead]), ev = Tabs.every(o);
    if (Math.abs(ev - 48) > .5) { const last = st.length ? st[st.length - 1][0] : 0; for (let x = (Math.floor(last / ev) + 1) * ev; x < Math.max(960, last + ev * 8); x += ev) st.push([x, 'left']); }
    return st.length ? `<w:tabs>${st.map(([x, al, ld]) => `<w:tab w:val="${al}"${LEAD[ld] ? ` w:leader="${LEAD[ld]}"` : ''} w:pos="${Math.round(x * 15)}"/>`).join('')}</w:tabs>` : ''; };
  // a table layer (table.js) as Word's own table: its columns, rows, joined cells, fills, lines and words, as wide as
  // it is, or the page's width when it is wider
  function tableXml(o) {
    const Y = Table.layout(o), TW = 15, room = 9360, k = Math.min(1, room / Math.max(1, Y.W * TW)), tw = px => Math.max(1, Math.round(px * TW * k));
    const lw = Math.max(0, +o.tlineW || 0), grid = o.tgrid || 'rows', col = c => (resolveColor(c) || '#000000').replace('#', '').slice(0, 6).toUpperCase();
    const bd = (tag, on) => on && lw > 0 ? `<w:${tag} w:val="single" w:sz="${Math.max(2, Math.round(lw * .75 * 8))}" w:space="0" w:color="${col(o.tline)}"/>` : `<w:${tag} w:val="nil"/>`;
    const all = grid === 'all', outer = all || grid === 'outer';
    const borders = `<w:tblBorders>${bd('top', outer)}${bd('left', outer)}${bd('bottom', outer)}${bd('right', outer)}${bd('insideH', all || grid === 'rows')}${bd('insideV', all)}</w:tblBorders>`;
    const pad = tw(Y.pad), sz = Math.max(2, Math.round(Y.sz * .75 * 2)), font = X(o.font || 'Inter'), cover = new Map();
    for (const q of Y.cells) for (let r = q.r; r < q.r + q.rs; r++) for (let c = q.c; c < q.c + q.cs; c++) cover.set(`${r},${c}`, q);
    const band = o.tband || null;
    const rows = Y.R.map((row, r) => { let cells = '';
      for (let c = 0; c < Y.n; c++) { const q = cover.get(`${r},${c}`); if (!q) continue; if (q.c !== c) continue;
        const w = tw(Y.xs[c + q.cs] - Y.xs[c]), span = q.cs > 1 ? `<w:gridSpan w:val="${q.cs}"/>` : '', hd = q.r < Y.head;
        if (q.r !== r) { cells += `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${span}<w:vMerge/></w:tcPr><w:p/></w:tc>`; continue; }
        const vm = q.rs > 1 ? '<w:vMerge w:val="restart"/>' : '', fill = hd ? o.theadFill : band && (r - Y.head) % 2 === 1 ? band : o.tfill;
        const under = grid === 'header' && r + q.rs === Y.head && lw > 0 ? `<w:tcBorders>${bd('bottom', true)}</w:tcBorders>` : '';
        const num = o.tnum !== false && !hd && Table.NUM.test(String(q.text).trim()), jc = num ? 'right' : o.talign === 'center' ? 'center' : o.talign === 'right' ? 'right' : 'left';
        const rPr = `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/>${hd ? '<w:b/>' : ''}<w:color w:val="${col(hd ? o.theadText : o.ttext)}"/><w:sz w:val="${sz}"/></w:rPr>`;
        // a formula as Word's own table formula, showing its result, where Word can work it out (else its result)
        const raw = Y.R[q.r]?.[q.c] ?? '', sh = Table.sheetOf?.(Y.R), wf = sh && typeof Calc !== 'undefined' && Calc.isFormula(raw) ? Calc.forWord(raw, sh.lookFor(q.r, q.c)) : null;
        const paras = wf ? `<w:p><w:pPr><w:jc w:val="${jc}"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:fldSimple w:instr="${X(wf)}"><w:r>${rPr}<w:t xml:space="preserve">${X(q.text)}</w:t></w:r></w:fldSimple></w:p>`
          : String(q.text).split('\n').map(l => `<w:p><w:pPr><w:jc w:val="${jc}"/><w:spacing w:before="0" w:after="0"/></w:pPr>${l ? `<w:r>${rPr}<w:t xml:space="preserve">${X(l)}</w:t></w:r>` : ''}</w:p>`).join('');
        cells += `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${span}${vm}${under}<w:shd w:val="clear" w:color="auto" w:fill="${col(fill)}"/><w:vAlign w:val="center"/></w:tcPr>${paras}</w:tc>`; }
      return `<w:tr><w:trPr>${r < Y.head ? '<w:tblHeader/>' : ''}<w:trHeight w:val="${tw(Y.ys[r + 1] - Y.ys[r])}"/></w:trPr>${cells}</w:tr>`; }).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${tw(Y.W)}" w:type="dxa"/>${borders}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="${pad}" w:type="dxa"/><w:left w:w="${pad}" w:type="dxa"/><w:bottom w:w="${pad}" w:type="dxa"/><w:right w:w="${pad}" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0" w:firstRow="${Y.head ? 1 : 0}" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="${band ? 0 : 1}" w:noVBand="1"/></w:tblPr><w:tblGrid>${Y.xs.slice(1).map((x, i) => `<w:gridCol w:w="${tw(x - Y.xs[i])}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
  }
  // the project's character styles used in the text, each with a Word style id
  let CS = new Map(), FN = new Map(), PS = new Map(), CM = new Map(), CMN = [], BM = new Map(), BMS = new Set();
  // pictures in the words (inlinepics.js), written as Word's own pictures in the line: each picture's file once
  let IM = new Map(), DP = 0;
  const IMG_EXT = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/webp': 'webp' };
  function inlinePic(o, st) {
    const a = S.assets?.[st.pic], m = /^data:([^;,]+);base64,/.exec(String(a?.src || '')); if (!m || !IMG_EXT[m[1]]) return '';
    if (!IM.has(st.pic)) IM.set(st.pic, { rid: `rIdPic${IM.size + 1}`, file: `media/picture${IM.size + 1}.${IMG_EXT[m[1]]}`, src: a.src, name: a.name || 'Picture' });
    const q = IM.get(st.pic), z = Marks.picSize(o, st), cx = Math.round(z.w * 9525), cy = Math.round(z.h * 9525), n = 7000 + ++DP;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="${X(q.name)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="${X(q.name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${q.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
  // the layers page cross-references point to, each with a bookmark of its own
  const bmIds = groups => { const m = new Map(); if (typeof Fields === 'undefined') return m;
    for (const g of groups) for (const it of g.items) for (const f of it.fields || []) if (f.kind === 'page of' && f.arg != null && !m.has(f.arg)) { const T = Fields.target(f.arg, it.L); if (T) m.set(f.arg, T.id); }
    return m; };
  // comments: each goes with the text its pin sits on (the smallest one), or the nearest on its page
  function cmAnchors(groups, t) {
    const m = new Map(), list = typeof Comments !== 'undefined' ? Comments.list() : []; CMN = []; if (!list.length) return m;
    const items = groups.flatMap(g => g.items.filter(it => !it.table)), boxOf = L => { const b = bounds(L, t), o = state(L, t); return { l: o.x - b.w / 2, r: o.x + b.w / 2, t: o.y - b.h / 2, b: o.y + b.h / 2, a: b.w * b.h }; };
    const bx = new Map(items.map(it => [it.L.id, boxOf(it.L)]));
    for (const c of list) { let best = null, bd = Infinity;
      for (const it of items) { const q = bx.get(it.L.id), inside = c.x >= q.l && c.x <= q.r && c.y >= q.t && c.y <= q.b, d = inside ? -1e9 + q.a : Math.hypot(Math.max(q.l - c.x, 0, c.x - q.r), Math.max(q.t - c.y, 0, c.y - q.b));
        if (d < bd) { bd = d; best = it; } }
      if (!best) continue; const n = CMN.length; CMN.push({ c, n }); (m.get(best.L.id) || m.set(best.L.id, []).get(best.L.id)).push(n); }
    return m;
  }
  function commentsXml() {
    const day = at => new Date(at || Date.now()).toISOString().replace(/\.\d+Z$/, 'Z'), ini = s => String(s || '').split(/\s+/).map(w => w[0] || '').join('').slice(0, 3).toUpperCase();
    const one = (id, pid, by, at, text) => `<w:comment w:id="${id}" w:author="${X(by || 'Someone')}" w:date="${day(at)}" w:initials="${X(ini(by))}">${String(text || '').split('\n').map((l, i, a) => `<w:p${i === a.length - 1 ? ` w14:paraId="${pid}"` : ''}><w:r><w:t xml:space="preserve">${X(l)}</w:t></w:r></w:p>`).join('')}</w:comment>`;
    let out = '', ex = '', id = 0; const hex = n => (0x10000000 + n).toString(16).toUpperCase();
    for (const { c } of CMN) { const me = id++, pid = hex(me); out += one(me, pid, c.by, c.at, c.text); ex += `<w15:commentEx w15:paraId="${pid}" w15:done="${c.done ? 1 : 0}"/>`;
      for (const r of c.replies || []) { const rid = id++, rp = hex(rid); out += one(rid, rp, r.by, r.at, r.text); ex += `<w15:commentEx w15:paraId="${rp}" w15:paraIdParent="${pid}" w15:done="${c.done ? 1 : 0}"/>`; } }
    const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"';
    return [`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments ${ns}>${out}</w:comments>`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w15:commentsEx ${ns}>${ex}</w15:commentsEx>`];
  }
  // a comment's Word ids: the comment and each of its answers, which Word shows under it
  const cmIds = n => { let id = 0; for (const q of CMN) { if (q.n === n) return [...Array(1 + (q.c.replies || []).length)].map((_, k) => id + k); id += 1 + (q.c.replies || []).length; } return []; };
  const psIds = groups => { const m = new Map(), taken = new Set(['Normal']);
    for (const g of groups) for (const it of g.items) { const n = it.L?.p?.tstyle; if (!n || m.has(n) || typeof TextStyles === 'undefined' || !TextStyles.all()[n]) continue;
      const h = /^heading\s*([1-9])$/i.exec(n); let id = h ? `Heading${h[1]}` : /^title$/i.test(n) ? 'Title' : /^subtitle$/i.test(n) ? 'Subtitle' : ('Rt' + String(n).replace(/[^A-Za-z0-9]/g, '')).slice(0, 30) || 'RtText', k = 2;
      while (taken.has(id)) id = id.replace(/\d*$/, '') + k++; taken.add(id); m.set(n, id); }
    return m; };
  function pStyleXml(n, id) {
    const st = TextStyles.all()[n] || {}, h = /^Heading([1-9])$/.exec(id), wn = h ? `heading ${h[1]}` : id === 'Title' || id === 'Subtitle' ? id : n, f = st.font || 'Inter';
    const jc = { center: 'center', right: 'right', justify: 'both' }[st.align] || 'left', sz = Math.max(2, Math.round((+st.size || 16) * .75 * 2));
    return `<w:style w:type="paragraph"${h || id === 'Title' || id === 'Subtitle' ? '' : ' w:customStyle="1"'} w:styleId="${id}"><w:name w:val="${X(wn)}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${h ? '<w:keepNext/>' : ''}<w:spacing w:line="${Math.round((st.lineh ?? 110) / 117 * 240)}" w:lineRule="auto"/><w:jc w:val="${jc}"/>${h ? `<w:outlineLvl w:val="${+h[1] - 1}"/>` : ''}</w:pPr><w:rPr><w:rFonts w:ascii="${X(f)}" w:hAnsi="${X(f)}"/>${(+st.weight || 400) >= 600 ? '<w:b/>' : ''}${st.italic ? '<w:i/>' : ''}${st.tcase === 'small' ? '<w:smallCaps/>' : ''}${st.spacing ? `<w:spacing w:val="${Math.round(+st.spacing * 15)}"/>` : ''}<w:sz w:val="${sz}"/></w:rPr></w:style>`;
  }
  // footnotes, or endnotes when the notes go at the end (footnotes.js), each kind numbered as it is set there
  let NK = 'footnote';
  const noteSet = () => (typeof Footnotes !== 'undefined' ? Footnotes.set() : { place: 'foot', style: 'num', restart: false });
  // Word numbers endnotes i, ii, iii unless told, so endnotes always say how they are numbered
  const notePr = () => { if (!FN.size) return ''; const st = noteSet(), fmt = { roman: 'lowerRoman', letter: 'lowerLetter', symbol: 'chicago' }[st.style] || (NK === 'endnote' ? 'decimal' : '');
    return fmt || (st.restart && NK === 'footnote') ? `<w:${NK}Pr>${fmt ? `<w:numFmt w:val="${fmt}"/>` : ''}${st.restart && NK === 'footnote' ? '<w:numRestart w:val="eachPage"/>' : ''}</w:${NK}Pr>` : ''; };
  function footnotesXml() {
    const sep = (id, ty, el) => `<w:${NK} w:type="${ty}" w:id="${id}"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><${el}/></w:r></w:p></w:${NK}>`;
    const words = id => typeof Footnotes !== 'undefined' ? String(Footnotes.notes()[id] ?? '') : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${NK}s xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${sep(-1, 'separator', 'w:separator')}${sep(0, 'continuationSeparator', 'w:continuationSeparator')}${[...FN].map(([id, n]) => `<w:${NK} w:id="${n}"><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:vertAlign w:val="superscript"/><w:sz w:val="20"/></w:rPr><w:${NK}Ref/></w:r><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve"> ${X(words(id))}</w:t></w:r></w:p></w:${NK}>`).join('')}</w:${NK}s>`;
  }
  const csIds = groups => { const m = new Map(), taken = new Set();
    for (const g of groups) for (const it of g.items) for (const sg of it.segments || []) { const n = sg.st?.cs; if (!n || m.has(n) || !CharStylesLook(n)) continue;
      let id = ('Rt' + String(n).replace(/[^A-Za-z0-9]/g, '')).slice(0, 30) || 'RtStyle', k = 2; while (taken.has(id)) id = id.replace(/\d*$/, '') + k++; taken.add(id); m.set(n, id); }
    return m; };
  const CharStylesLook = n => typeof CharStyles !== 'undefined' ? CharStyles.all().find(x => x.name === n)?.look : null;
  function stylesXml() {
    const one = (n, id) => { const l = CharStylesLook(n) || {}, c = l.fill ? (resolveColor(l.fill) || '#000000').replace('#', '').slice(0, 6) : null;
      const r = [l.font ? `<w:rFonts w:ascii="${X(l.font)}" w:hAnsi="${X(l.font)}"/>` : '', l.weight != null ? ((+l.weight || 400) >= 600 ? '<w:b/>' : '<w:b w:val="0"/>') : '', l.italic ? '<w:i/>' : '', l.strike ? '<w:strike/>' : '',
        l.track != null ? `<w:spacing w:val="${Math.round(+l.track * 15)}"/>` : '', c ? `<w:color w:val="${c}"/>` : '', +l.size > 0 ? `<w:sz w:val="${Math.round(+l.size * .75 * 2)}"/>` : '', l.underline ? '<w:u w:val="single"/>' : '',
        l.highlight ? `<w:shd w:val="clear" w:color="auto" w:fill="${(resolveColor(l.highlight) || '#ffff00').replace('#', '').slice(0, 6).toUpperCase()}"/>` : '', l.pos === 'sup' ? '<w:vertAlign w:val="superscript"/>' : l.pos === 'sub' ? '<w:vertAlign w:val="subscript"/>' : ''].join('');
      return `<w:style w:type="character" w:customStyle="1" w:styleId="${id}"><w:name w:val="${X(n)}"/><w:uiPriority w:val="1"/><w:qFormat/><w:rPr>${r}</w:rPr></w:style>`; };
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[...PS].map(([n, id]) => pStyleXml(n, id)).join('')}${[...CS].map(([n, id]) => one(n, id)).join('')}</w:styles>`;
  }
  let RV = 0;
  const revision = (c, run) => `<w:${c.k} w:id="${50000 + ++RV}" w:author="${X(c.who || 'Someone')}" w:date="${Changes.day(c.when)}">${run}</w:${c.k}>`;
  function documentXml(groups) {
    const ps = [];
    groups.forEach((g, gi) => g.items.forEach(({ L, o, text, segments, fields, changes, table }, i) => {
      if (table) { if (gi > 0 && i === 0) ps.push('<w:p><w:pPr><w:pageBreakBefore/></w:pPr></w:p>'); ps.push(tableXml(o), '<w:p><w:pPr><w:spacing w:after="160"/></w:pPr></w:p>'); return; }
      const jc = { center: 'center', right: 'right', justify: 'both' }[o.align] || 'left', sz = Math.max(2, Math.round(o.size * .75 * 2)), col = (resolveColor(o.fill) || '#000000').replace('#', '').slice(0, 6);
      const rOf = st => { const f = st?.font || o.font || 'Inter', w = st?.weight ?? o.weight, it = st?.italic ?? o.italic, szs = +st?.size > 0 ? Math.round(+st.size * 0.75 * 2) : sz, c2 = st?.fill ? (resolveColor(st.fill) || '#000000').replace('#', '').slice(0, 6) : col;
        return `<w:rPr>${st?.cs && CS.has(st.cs) ? `<w:rStyle w:val="${CS.get(st.cs)}"/>` : ''}<w:rFonts w:ascii="${X(f)}" w:hAnsi="${X(f)}"/>${(+w || 400) >= 600 ? '<w:b/>' : ''}${it ? '<w:i/>' : ''}${o.tcase === 'small' ? '<w:smallCaps/>' : ''}${st?.strike ? '<w:strike/>' : ''}${st?.track != null ? `<w:spacing w:val="${Math.round(+st.track * 15)}"/>` : ''}<w:color w:val="${c2}"/><w:sz w:val="${szs}"/>${st?.underline ? '<w:u w:val="single"/>' : ''}${st?.highlight ? `<w:shd w:val="clear" w:color="auto" w:fill="${(resolveColor(st.highlight) || '#ffff00').replace('#', '').slice(0, 6).toUpperCase()}"/>` : ''}${st?.pos === 'sup' ? '<w:vertAlign w:val="superscript"/>' : st?.pos === 'sub' ? '<w:vertAlign w:val="subscript"/>' : ''}</w:rPr>`; };
      const rPr = rOf(null), segsOf = segments || [];
      const brk = gi > 0 && i === 0 ? '<w:pageBreakBefore/>' : '';
      const lines = (text ?? caseOnly(o)).split('\n');
      let lineAt = 0;
      lines.forEach((line, k) => { const start = lineAt; lineAt += line.length + 1;
        // the line cut at its tabs and where its styled words start and end, a run each
        const cuts = new Set([0, line.length]); for (const g of segsOf) for (const v of [g.a - start, g.b - start]) if (v > 0 && v < line.length) cuts.add(v);
        for (let j = 0; j < line.length; j++) if (line[j] === '\t') { cuts.add(j); cuts.add(j + 1); }
        // fields (fields.js): page number, page count and date as Word's own, which it keeps up to date
        const FL = (fields || []).filter(f => f.b > start && f.a < start + line.length); for (const f of FL) for (const v of [f.a - start, f.b - start]) if (v > 0 && v < line.length) cuts.add(v);
        // tracked changes (trackchanges.js): a run each, inside Word's own insertion or deletion
        const CH = (changes || []).filter(c => c.b > start && c.a < start + line.length); for (const c of CH) for (const v of [c.a - start, c.b - start]) if (v > 0 && v < line.length) cuts.add(v);
        const xs = [...cuts].sort((a, b) => a - b); let body = '';
        // index entries (bookindex.js) as Word's own, where they stand; the index as Word's own field, which Word updates
        const XE = (fields || []).filter(f => f.kind === 'entry' && f.a === f.b && f.a >= start && f.a <= start + line.length), IX = (fields || []).filter(f => f.kind === 'index');
        const xe = f => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> XE "${X(String(f.arg || '').replace(/"/g, "'").replace(/\s*:\s*/g, ':'))}" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
        const at = v => { let x = ''; for (const f of IX) if (f.b - start === v && f.b >= start && f.b > f.a) x += '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
          for (const f of IX) if (f.a - start === v && f.a >= start) x += `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> INDEX ${typeof BookIndex !== 'undefined' && S.bindex?.letters !== false ? '\\h "A" ' : ''}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
          for (const f of XE) if (f.a - start === v) x += xe(f); return x; };
        for (let j = 0; j + 1 < xs.length; j++) { const a = xs[j], b = xs[j + 1], piece = line.slice(a, b), st = segsOf.find(g => g.a - start <= a && g.b - start >= b)?.st, rp = st ? rOf(st) : rPr;
          body += at(a);
          const fq = FL.find(f => f.a - start === a && f.b - start === b), fk = fq?.kind, tgt = fk === 'page of' ? BM.get(fq.arg) : null, ins = fk === 'count' ? ` SEQ ${String(fq.arg || 'Figure').replace(/[^A-Za-z0-9_]/g, '') || 'Figure'} \\* ARABIC ` : tgt ? ` PAGEREF _Rt${tgt} \\h ` : { page: ' PAGE ', pages: ' NUMPAGES ', date: ' DATE \\@ "MMMM d, yyyy" ' }[fk];
          // a picture in the words, as Word's own picture in the line
          if (st?.pic && piece.includes(Marks.PIC)) { body += [...piece].map(ch => ch === Marks.PIC ? inlinePic(o, st) : `<w:r>${rp}<w:t xml:space="preserve">${X(ch)}</w:t></w:r>`).join(''); continue; }
          const r1 = piece === '\t' ? `<w:r>${rp}<w:tab/></w:r>` : `<w:r>${rp}<w:t xml:space="preserve">${(typeof Hyph !== 'undefined' ? Hyph.soft(piece) : String(piece)).split('\u00AD').map(X).join('</w:t><w:softHyphen/><w:t xml:space="preserve">')}</w:t></w:r>`;
          // a footnote's number (footnotes.js): Word's own footnote, numbered by Word
          if (fk === 'note' && fq.id) { if (!FN.has(fq.id)) FN.set(fq.id, FN.size + 1); body += `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:${NK}Reference w:id="${FN.get(fq.id)}"/></w:r>`; continue; }
          const run = ins ? `<w:fldSimple w:instr="${X(ins)}">${r1}</w:fldSimple>` : r1, cg = CH.find(c => c.a - start <= a && c.b - start >= b);
          body += cg ? revision(cg, cg.k === 'del' ? run.replace(/<w:t( |>)/g, '<w:delText$1').replace(/<\/w:t>/g, '</w:delText>') : run) : run; }
        body += at(line.length);
        if (typeof BookIndex !== 'undefined' && !/\{(index|contents)\}/i.test(String(L.p.text ?? ''))) for (const e of BookIndex.found(line)) body += xe({ arg: e });
        if (typeof BookIndex !== 'undefined' && gi === 0 && i === 0 && k === 0) for (const [e, to] of BookIndex.sees()) body += xe({ arg: e }).replace('" </w:instrText>', `" \\t "See ${X(to.replace(/"/g, "'"))}" </w:instrText>`);
        // comments on this text: their range from its first line to the end of its last
        const ids = (CM.get(L.id) || []).flatMap(cmIds);
        if (ids.length && k === 0) body = ids.map(i => `<w:commentRangeStart w:id="${i}"/>`).join('') + body;
        if (BMS.has(L.id) && k === 0) body = `<w:bookmarkStart w:id="${9000 + L.id}" w:name="_Rt${L.id}"/>` + body + `<w:bookmarkEnd w:id="${9000 + L.id}"/>`;
        if (ids.length && k === lines.length - 1) body += ids.map(i => `<w:commentRangeEnd w:id="${i}"/><w:r><w:commentReference w:id="${i}"/></w:r>`).join('');
        const nl = k < lines.length - 1 ? (changes || []).find(c => c.a <= lineAt - 1 && c.b >= lineAt) : null, mk = nl ? `<w:rPr><w:${nl.k} w:id="${50000 + ++RV}" w:author="${X(nl.who || 'Someone')}" w:date="${Changes.day(nl.when)}"/></w:rPr>` : '';
        ps.push(`<w:p><w:pPr>${o.tstyle && PS.has(o.tstyle) ? `<w:pStyle w:val="${PS.get(o.tstyle)}"/>` : ''}${k === 0 ? brk : ''}${line.includes('\t') && caseOnly(o).includes('\t') ? tabsXml(o) : ''}<w:spacing w:after="${k === lines.length - 1 ? 160 : Math.round((+o.paraGap || 0) * 15)}" w:line="${Math.round((o.lineh ?? 110) / 117 * 240)}" w:lineRule="auto"/><w:jc w:val="${jc}"/>${mk}</w:pPr>${body}</w:p>`); });
    }));
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${ps.join('')}<w:sectPr>${notePr()}<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  }
  function write(t = time) {
    const groups = typeof Changes !== 'undefined' ? Changes.inWord(() => reading(t)) : reading(t); if (!groups.length) throw new Error('there is no text to write'); RV = 0;
    BM = bmIds(groups); BMS = new Set(BM.values()); IM = new Map(); DP = 0; CS = csIds(groups); FN = new Map(); PS = psIds(groups); CM = cmAnchors(groups, t); NK = noteSet().place === 'end' ? 'endnote' : 'footnote';
    const files = [
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
      ['word/document.xml', documentXml(groups)],
    ];
    // Hyphenate on a text (hyph.js), and tracking changes here (trackchanges.js): Word's own settings for both
    const hy = S.layers.some(L => L.type === 'text' && L.p.hyph), trk = typeof Changes !== 'undefined' && !!Changes.st().on;
    if (hy || trk) {
      files[0][1] = files[0][1].replace('</Types>', '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>');
      files.push(['word/settings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${trk ? '<w:trackRevisions/>' : ''}${hy ? '<w:autoHyphenation/><w:consecutiveHyphenLimit w:val="2"/><w:doNotHyphenateCaps/>' : ''}</w:settings>`]);
    }

    // character styles, by name in Word's Styles too
    if (CS.size || PS.size) { files[0][1] = files[0][1].replace('</Types>', '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'); files.push(['word/styles.xml', stylesXml()]); }
    if (CMN.length) { const [cx, ex] = commentsXml(); files[0][1] = files[0][1].replace('</Types>', '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/><Override PartName="/word/commentsExtended.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml"/></Types>'); files.push(['word/comments.xml', cx], ['word/commentsExtended.xml', ex]); }
    if (FN.size) { files[0][1] = files[0][1].replace('</Types>', `<Override PartName="/word/${NK}s.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${NK}s+xml"/></Types>`); files.push([`word/${NK}s.xml`, footnotesXml()]); }
    const rels = [files.some(f => f[0] === 'word/settings.xml') && '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>', (CS.size || PS.size) && '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
      FN.size && `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${NK}s" Target="${NK}s.xml"/>`,
      CMN.length && '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/><Relationship Id="rId5" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>'].filter(Boolean);
    // the pictures in the words: their files, their types and Word's links to them
    for (const q of IM.values()) { const b64 = q.src.slice(q.src.indexOf(',') + 1), bin = atob(b64), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
      files.push([`word/${q.file}`, u]); rels.push(`<Relationship Id="${q.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${q.file}"/>`);
      const ext = q.file.split('.').pop(); if (!files[0][1].includes(`Extension="${ext}"`)) files[0][1] = files[0][1].replace('</Types>', `<Default Extension="${ext}" ContentType="image/${ext}"/></Types>`); }
    if (rels.length) files.push(['word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`]);
    return { bytes: Cad.zip(files), pages: groups.length, paragraphs: groups.reduce((s, g) => s + g.items.length, 0) };
  }
  function save() {
    try { const r = write(); const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })), download: `${projectName}.docx` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      status(`Wrote ${projectName}.docx: ${r.paragraphs} paragraph${r.paragraphs === 1 ? '' : 's'} on ${r.pages} page${r.pages === 1 ? '' : 's'}`); } catch (e) { status('Nothing written: ' + e.message); }
  }
  // ----- in and out -----
  const takes = f => /\.docx$/i.test(f.name);
  async function open(files) {
    for (const f of files.filter(takes)) { try { await place(new Uint8Array(await f.arrayBuffer()), f.name); } catch (e) { UI.alert('Could not place ' + f.name, e.message); } }
    const rest = files.filter(f => !takes(f)); if (rest.length) await importAt(rest);
  }
  (window.FILE_OPENERS ||= []).push({ takes, open, accept: '.docx' });
  COMMANDS.push({ group: 'File', label: 'Place a Word document (.docx) as pages…', keys: [], run: () => { const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.docx' }); inp.onchange = () => inp.files.length && open([...inp.files]); inp.click(); } });
  COMMANDS.push({ group: 'File', label: 'Write the text as a Word document (.docx)', keys: [], run: save });
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    place_document: async a => { const bytes = a?.url ? new Uint8Array(await (await fetch(a.url)).arrayBuffer()) : Uint8Array.from(atob(a?.docx || ''), c => c.charCodeAt(0)); return { ok: true, ...(await place(bytes, a?.name || 'document.docx')) }; },
    export_document: async a => { const t = a?.time != null ? Math.max(0, Math.min(S.dur, beatTime(a.time))) : time; const r = write(t); let bin = ''; for (let i = 0; i < r.bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, r.bytes.subarray(i, i + 0x8000));
      return { ok: true, pages: r.pages, paragraphs: r.paragraphs, docx: btoa(bin), bytes: r.bytes.length }; },
  });
  return { place, write, reading };
})();
