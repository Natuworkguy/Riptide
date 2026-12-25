// Hyphenation: long words split with a hyphen where a line ends, as books and magazines set them, so wrapped and
// justified text keeps an even edge and even gaps between words. Hyphenate on a wrapped text layer splits its English
// words by rule, carefully rather than often: only words of 6 letters or more, 2 letters before a break and 3 after,
// between consonants and before endings like -tion, -ment and -ing, never in a word in capitals, with numbers, an
// address or a link, never in a paragraph's last word, and at most 2 hyphenated lines in a row. Words already joined by a
// hyphen may break after it. A soft hyphen typed into a word (Ctrl or Cmd, Shift and the minus key in the edit box) is
// a place that word may break, with Hyphenate on or off, and a word with one takes no other breaks. Kept in pictures,
// video and SVG as drawn; decks get the lines as drawn, or the soft hyphens for a justified text the deck sets itself;
// Word gets the soft hyphens and its own hyphenation turned on. Agents set hyph with update_layer.
const Hyph = (() => {
  // a place a line may break is marked by a second soft hyphen (the font draws both as nothing, at once, where a
  // zero-width space would send the browser looking through other fonts on every line)
  const SH = '\u00AD', ZW = SH;
  // text is drawn and measured without its soft hyphens: the font draws them as nothing, but takes eight times as long
  // over a line that holds them
  for (const P of [window.CanvasRenderingContext2D?.prototype, window.OffscreenCanvasRenderingContext2D?.prototype]) if (P && !P.__hyph) {
    P.__hyph = true; for (const f of ['fillText', 'strokeText', 'measureText']) { const was = P[f]; P[f] = function (s, ...a) { return was.call(this, typeof s === 'string' && s.indexOf(SH) >= 0 ? s.replace(/\u00AD/g, '') : s, ...a); }; } }
  Object.assign(DEFAULTS, { hyph: false });
  Object.assign(LABEL, { hyph: 'Hyphenate' });
  if (PROPS.text && !PROPS.text.includes('hyph')) PROPS.text.splice(PROPS.text.indexOf('wrapW') + 1, 0, 'hyph');
  for (const g of GROUPS) if (g[0] === 'Text' && !g[1].includes('hyph')) g[1].splice(g[1].indexOf('wrapW') + 1, 0, 'hyph');
  (window.FLAGS || (window.FLAGS = new Set())).add('hyph');
  window.PROP_SHOW = window.PROP_SHOW || {};
  PROP_SHOW.hyph = (L, o) => +o.wrapW > 0 && !o.words;

  // ----- where an English word may break -----
  const AFTER = new Set(['ch', 'ck', 'gh', 'sh', 'th']), BEFORE = new Set(['wh', 'qu', 'tw', 'sw', 'ph']);
  const ONSET = new Set(['bl', 'cl', 'fl', 'gl', 'pl', 'gu', 'br', 'cr', 'dr', 'fr', 'gr', 'pr', 'tr', 'ch', 'sh', 'th', 'ph', 'wh', 'wr', 'qu', 'kn', 'tw', 'sw', 'st', 'sp', 'sc', 'sk', 'str', 'spr', 'scr', 'spl', 'thr', 'shr', 'chr']);
  function points(word, L = 2, R = 3) {
    const w = word.toLowerCase(), n = w.length; if (n < L + R || !/^[a-z]+$/.test(w)) return [];
    const V = [...w].map((ch, i) => 'aeiou'.includes(ch) ? !(ch === 'u' && (w[i - 1] === 'q' || (w[i - 1] === 'g' && 'aeiou'.includes(w[i + 1] || '')))) : ch === 'y' && i > 0 && !'aeiou'.includes(w[i + 1] || ''));
    // w after a vowel (ow, aw, ew) and y before -ing belong to the vowel
    for (let i = 1; i < n; i++) if (w[i] === 'w' && V[i - 1] && !V[i + 1]) V[i] = true;
    if (/[^aeiou]yings?$/.test(w)) V[w.lastIndexOf('ying')] = true;
    if (V[n - 1] && w[n - 1] === 'e' && !V[n - 2] && !(w[n - 2] === 'l' && n > 2 && !V[n - 3])) V[n - 1] = false;
    if (/[^aeiou](es|ed)$/.test(w) && !/(t|d)ed$/.test(w) && !/(s|x|z|ch|sh|c|g)es$/.test(w)) V[n - 2] = false;
    const nuc = []; for (let i = 0; i < n; i++) if (V[i] && !V[i - 1]) { let j = i; while (j + 1 < n && V[j + 1]) j++; nuc.push([i, j]); }
    const cut = new Set();
    for (let k = 0; k + 1 < nuc.length; k++) {
      const a = nuc[k][1] + 1, b = nuc[k + 1][0], C = w.slice(a, b), m = C.length, long = nuc[k][1] > nuc[k][0]; let at = -1;
      if (m < 2) continue;
      if (m === 2) at = C[0] === C[1] ? a + 1 : AFTER.has(C) ? (long && C !== 'gh' && C !== 'ck' ? a : b) : BEFORE.has(C) ? a
        : 'bcdfgkpt'.includes(C[0]) && C[1] === 'r' ? a : C[0] === 's' && 'ptck'.includes(C[1]) ? -1 : a + 1;
      else { // three or more: the last letters that can start a syllable go on; a pair that stays together stays
        if (C[0] === 's' && ONSET.has(C)) continue;
        at = a + m - 1; for (let s = Math.max(1, m - 3); s < m; s++) if (ONSET.has(C.slice(s))) { at = a + s; break; }
        if (AFTER.has(C.slice(0, 2)) && at < a + 2 && C.slice(1) !== 'gu') at = a + 2;
        if (AFTER.has(C.slice(m - 2)) && at > a + m - 2) at = a + m - 2; }
      if (at > 0) cut.add(at);
    }
    const drop = from => { for (const c of [...cut]) if (c >= from) cut.delete(c); };
    // the consonants just before an ending stay with the word before it
    const keepRun = j => { let k = j - 1; while (k > 0 && !V[k - 1]) k--; for (const c of [...cut]) if (c > k && c < j) cut.delete(c); };
    const vowelBefore = j => V.slice(0, j).some(Boolean);
    let m;
    // compounds with a common second word: any-one, else-where, some-thing, every-body, some-times
    if ((m = /[eyo](one|where|thing|body|times?)s?$/.exec(w)) && m.index >= 2 && vowelBefore(m.index + 1)) { cut.clear(); cut.add(m.index + 1); return [...cut].filter(i => i >= L && i <= n - R); }
    if ((m = /(tion|sion|cian|tial|cial|tious|cious|ture|sure)s?$/.exec(w))) { drop(m.index); if (m.index > 0 && !V[m.index - 1] && vowelBefore(m.index)) cut.add(m.index); }
    else if ((m = /(ment|ness|less|ful)s?$/.exec(w)) && vowelBefore(m.index)) { drop(m.index); keepRun(m.index); cut.add(m.index); }
    else if ((m = /[^aeiou]yings?$/.exec(w)) && vowelBefore(m.index)) { const j = m.index + 2; drop(j - 1); cut.add(j); }
    else if ((m = /([bgmnprt])\1ings?$/.exec(w)) && vowelBefore(m.index)) { drop(m.index); cut.add(m.index + 1); }
    else if ((m = /[^aeiouy]ings?$/.exec(w)) && vowelBefore(m.index)) { const j = m.index + 1; drop(j); keepRun(j); cut.add(j); }
    if (/[^aeiou](a|i)ble$/.test(w)) cut.delete(n - 3);
    // a consonant and a short ending (-er, -ed, -es, -en, -el, -et, -ly) stay together
    if (/[^aeiou](er|ed|es|en|el|et|ly|ey|ty)$/.test(w)) cut.delete(n - 3);
    if (/[^aeiou](er|en|el|et|ie)s$/.test(w) || /(ch|sh)es$/.test(w)) cut.delete(n - 4);
    return [...cut].filter(i => i >= L && i <= n - R).sort((x, y) => x - y);
  }


  // ----- the text with its breaks in it -----
  // each place a word may break gets two soft hyphens; where a line ends there, the first is drawn as a hyphen and the
  // second becomes the line break, so the text keeps its length and every letter its place
  const SKIP = /[\d@/\\_#:=]|www\.|\.[a-z]{2,}$/i;
  function apply(L, o) {
    if (L.type !== 'text' || typeof o.text !== 'string' || !(+o.wrapW > 0) || o.words || o.along) return o;
    if (typeof editingId !== 'undefined' && editingId === L.id) return o;
    const s = o.text, on = !!o.hyph; if (!on && !s.includes(SH)) return o;
    const ins = breaks(s, on); if (!ins.length) return o;
    let out = '', k = 0; for (const [at, what] of ins) { out += s.slice(k, at) + what; k = at; } out += s.slice(k);
    // the styled words and fields shifted with the letters (an end at a break takes the hyphen in, a start goes past it)
    const shift = i => { let d = 0; for (const [at, what] of ins) { if (at <= i) d += what.length; else break; } return i + d; };
    const marks = Array.isArray(o.marks) ? o.marks.map(m => ({ ...m, a: shift(m.a), b: shift(m.b) })) : o.marks;
    const fields = Array.isArray(o._fields) ? o._fields.map(f => ({ ...f, a: shift(f.a), b: shift(f.b) })) : o._fields;
    return { ...o, text: out, marks, _fields: fields };
  }
  // where the breaks go in a text, [where, what], worked out once for each text
  const MEMO = new Map();
  function breaks(s, on) {
    const key = (on ? '1' : '0') + s; let ins = MEMO.get(key); if (ins) return ins;
    ins = [];
    // soft hyphens typed in: each gets its break
    for (let i = 0; i < s.length; i++) if (s[i] === SH) { if (s[i + 1] === SH) i++; else ins.push([i + 1, ZW]); }
    if (on) for (const m of s.matchAll(/[^\s]+/g)) {
      const tok = m[0]; if (tok.includes(SH) || SKIP.test(tok.replace(/[.,;:!?)"'\]\u2019\u201d]+$/, ''))) continue;
      // a paragraph's last word is left whole (unless it has a soft hyphen typed in)
      const end = m.index + tok.length, nl = s.indexOf('\n', end); if (!/\S/.test(s.slice(end, nl < 0 ? s.length : nl))) continue;
      for (const w of tok.matchAll(/\p{L}+/gu)) {
        const word = w[0], at = m.index + w.index;
        if (word.length < 6 || (word === word.toUpperCase() && /\p{Lu}/u.test(word))) continue;
        for (const p of points(word)) ins.push([at + p, SH + ZW]);
      }
      // after a hyphen between two words
      for (const h of tok.matchAll(/(?<=\p{L}{2})-(?=\p{L}{2})/gu)) ins.push([m.index + h.index + 1, ZW]);
    }
    ins.sort((a, b) => a[0] - b[0]);
    MEMO.set(key, ins); if (MEMO.size > 300) MEMO.delete(MEMO.keys().next().value); return ins;
  }
  // ----- for the wrapping: the last break in a word whose part before it fits -----
  const isBreak = (tok, q) => tok[q] === ZW && (tok[q - 1] === SH || tok[q - 1] === '-') && !(tok[q - 2] === SH && tok[q - 1] === SH);
  const has = tok => /\u00AD\u00AD|-\u00AD/.test(tok);
  // the part of a word before the break at q, with its soft hyphen shown as a hyphen
  const head = (tok, q) => tok[q - 1] === SH ? tok.slice(0, q - 1) + '-' : tok.slice(0, q);
  function cut(tok, fits) {
    for (let q = tok.lastIndexOf(ZW); q > 0; q = tok.lastIndexOf(ZW, q - 1)) if (q < tok.length - 1 && isBreak(tok, q) && fits(head(tok, q))) return q;
    return -1;
  }
  // lines set with breaks in long words: a paragraph's words, the room for each line, and how a stretch measures
  // (from a letter of the text, for styled words); told of each line as it is done, but the last, for a setting whose
  // room changes line by line. Returns the lines, each break taking a space's or a break's place
  function lines(ws, at, room, meas, done) {
    const out = [], emit = l => { out.push(l); if (done) done(l); }; let cur = '', curAt = at, pos = at, run = 0;
    const fits = (t, a, li) => meas(t, a) <= room(li);
    // a word too wide for a line of its own is split as often as it needs
    const alone = (w, wAt) => { let q; while (has(w) && !fits(w, wAt, out.length) && (q = cut(w, h => fits(h, wAt, out.length))) > 0) { emit(head(w, q)); w = w.slice(q + 1); wAt += q + 1; } return [w, wAt]; };
    [cur, curAt] = alone(ws[0], pos); pos += ws[0].length + 1;
    for (let i = 1; i < ws.length; i++) {
      const w = ws[i], t = cur + ' ' + w;
      if (cur && !fits(t, curAt, out.length)) {
        let q = -1, rest = w, rAt = pos;
        if (has(w) && run < 2) q = cut(w, h => fits(cur + ' ' + h, curAt, out.length));
        if (q > 0) { emit(cur + ' ' + head(w, q)); rest = w.slice(q + 1); rAt = pos + q + 1; run++; } else { emit(cur); run = 0; }
        [cur, curAt] = alone(rest, rAt);
      } else cur = t;
      pos += w.length + 1;
    }
    out.push(cur); return out;
  }
  const plain = s => String(s).replace(/\u00AD/g, '');
  // for a writer that lets the reader set the lines: one soft hyphen at each place a word may break
  const soft = s => String(s).replace(/\u00AD\u00AD/g, SH).replace(/-\u00AD/g, '-');
  // Ctrl or Cmd, Shift and minus in the edit box: a soft hyphen at the caret
  function key(ta, e) {
    if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.code !== 'Minus') return false;
    e.preventDefault(); ta.setRangeText(SH, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true }));
    if (typeof status === 'function') status('A soft hyphen: the word may break here'); return true;
  }
  if (typeof COMMANDS !== 'undefined') COMMANDS.push({ group: 'Layer', label: 'Hyphenate picked text (long words split at line ends)', keys: [], run: () => {
    const ls = selLayers().filter(L => L.type === 'text'); if (!ls.length) return status('Pick a text layer');
    const v = !ls.every(L => L.p.hyph); for (const L of ls) { if (v && !(+L.p.wrapW > 0)) L.p.wrapW = Math.max(100, Math.round(bounds(L, time).w)); L.p.hyph = v; }
    commit(); refresh(true); status(v ? `Hyphenation on for ${ls.length} layer${ls.length === 1 ? '' : 's'}` : 'Hyphenation off'); } });
  return { apply, points, cut, head, has, lines, plain, soft, key, SH, ZW };
})();
