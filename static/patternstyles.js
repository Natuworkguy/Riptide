// Styles by pattern: a character style put on every stretch of words that fits a pattern, by itself, as words are
// typed and edited, as a layout app does: prices in bold, phone numbers kept together in the brand colour, every
// email address underlined, a product's name in its own font. Each rule is a pattern (a word or words, or a
// ready-made one: numbers, prices, percentages, dates, times, email and web addresses, phone numbers, hashtags,
// @names, words in quotes or brackets, words in capitals, or a pattern of your own) and the character style it
// puts on; it works in every text, or only in texts of one text style. What is styled by hand still wins. Edit >
// Styles by pattern… sets them up; Word documents get the styled words as the character style. Agents use
// pattern_styles.
const PatternStyles = (() => {
  const rules = () => (S.pstyles ||= []);
  if (typeof Pages !== 'undefined') Pages.SHARED.add('pstyles');
  const READY = [
    ['numbers', 'Numbers', String.raw`\d+(?:[.,]\d+)*`],
    ['prices', 'Prices', String.raw`(?:[$€£¥]\s?\d+(?:[.,]\d+)*|\d+(?:[.,]\d+)*\s?(?:[$€£¥]|USD|EUR|GBP))`],
    ['percent', 'Percentages', String.raw`\d+(?:[.,]\d+)?\s?%`],
    ['dates', 'Dates', String.raw`(?:\d{1,4}[./-]\d{1,2}[./-]\d{1,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s\d{1,2}(?:,\s\d{4})?|\d{1,2}\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?(?:\s\d{4})?)`],
    ['times', 'Times', String.raw`\d{1,2}[:.]\d{2}(?:\s?[AaPp]\.?[Mm]\.?)?|\d{1,2}\s?[AaPp]\.?[Mm]\.?`],
    ['emails', 'Email addresses', String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`],
    ['web', 'Web addresses', String.raw`(?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)\]]`],
    ['phones', 'Phone numbers', String.raw`\+?\d[\d\s().-]{6,}\d`],
    ['hashtags', 'Hashtags', String.raw`#[\p{L}\p{N}_]+`],
    ['handles', '@names', String.raw`(?<![\w.])@[\p{L}\p{N}_.]+[\p{L}\p{N}_]`],
    ['quotes', 'Words in quotes', String.raw`"[^"\n]+"|\u201C[^\u201D\n]+\u201D|\u2018[^\u2019\n]+\u2019`],
    ['brackets', 'Words in brackets', String.raw`\([^()\n]+\)|\[[^\[\]\n]+\]`],
    ['caps', 'Words in capitals', String.raw`(?<![\p{L}\p{N}])\p{Lu}{2,}(?:\s\p{Lu}{2,})*(?![\p{L}\p{N}])`],
  ];
  const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // a rule's pattern: a ready-made one, a pattern of its own, or the words as typed (whole words; any case unless asked)
  function reOf(R) {
    try {
      const ready = READY.find(q => q[0] === R.ready);
      if (ready) return new RegExp(ready[2], 'gu');
      if (!String(R.find || '').trim()) return null;
      if (R.regex) return new RegExp(String(R.find), 'g' + (R.caseOn ? '' : 'i') + 'u');
      const alts = String(R.find).split(',').map(s => s.trim()).filter(Boolean).sort((a, b) => b.length - a.length).map(esc);
      return alts.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alts.join('|')})(?![\\p{L}\\p{N}_])`, 'g' + (R.caseOn ? '' : 'i') + 'u') : null;
    } catch { return null; }
  }
  const sayRule = R => READY.find(q => q[0] === R.ready)?.[1] || (R.regex ? `/${R.find}/` : `"${R.find}"`);
  const applies = (R, L) => !R.tstyle || L.p.tstyle === R.tstyle;

  // the stretches a text's rules style, as styled words under its own (cached by its words, as states are made often)
  let memo = new Map(), memoKey = '';
  function marksFor(L, text) {
    const rs = rules().filter(R => R.style && applies(R, L)); if (!rs.length) return [];
    const key = JSON.stringify([rs, S.cstyles || []]); if (key !== memoKey) { memo = new Map(); memoKey = key; }
    const mk = `${L.p.tstyle || ''}|${text}`; if (memo.has(mk)) return memo.get(mk);
    const out = [];
    for (const R of rs) { const st = (S.cstyles || []).find(s => s.name === R.style); if (!st) continue; const re = reOf(R); if (!re) continue;
      for (const m of String(text).matchAll(re)) { if (!m[0]) continue; out.push({ a: m.index, b: m.index + m[0].length, ...st.look, cs: st.name }); if (out.length > 4000) break; } }
    if (memo.size > 600) memo.clear(); memo.set(mk, out); return out;
  }
  const apply0 = Fields.apply;
  Fields.apply = function (L, o, t) {
    o = apply0.call(this, L, o, t);
    if (L.type !== 'text' || typeof o.text !== 'string' || !rules().length || (typeof editingId !== 'undefined' && editingId === L.id)) return o;
    const ms = marksFor(L, o.text); if (!ms.length) return o;
    return { ...o, marks: [...ms, ...(Array.isArray(o.marks) ? o.marks : [])] };
  };

  // ----- the window -----
  const h = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const count = R => { const re = reOf(R); if (!re) return 0; let n = 0; for (const L of S.layers) if (L.type === 'text' && applies(R, L)) n += [...String(state(L, time).text || '').matchAll(re)].length; return n; };
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const draw = () => { const rs = rules(), cs = S.cstyles || [], ts = Object.keys(S.tstyles || {});
      const opt = (v, cur, label) => `<option value="${h(v)}" ${String(cur ?? '') === String(v) ? 'selected' : ''}>${h(label)}</option>`;
      w.innerHTML = `<div class="modal pstyles"><h3>Styles by pattern</h3>
        <p class="pat-note">Each rule puts a character style on every stretch of words that fits it, as you type. What is styled by hand still wins.</p>
        ${cs.length ? '' : '<p class="pat-note">There are no character styles yet: make one first in Edit > Character styles…, or from words while editing a text.</p>'}
        <div class="pat-rows">${rs.map((R, i) => `<div class="pat-row" data-i="${i}">
          <select class="mfield" data-k="ready">${opt('', R.ready, 'These words')}${READY.map(q => opt(q[0], R.ready, q[1])).join('')}${opt('custom', R.ready, 'My own pattern')}</select>
          <input class="mfield" data-k="find" value="${h(R.find)}" placeholder="${R.ready === 'custom' ? 'a pattern, such as \\d+ kg' : R.ready ? '(ready-made)' : 'words, split by commas'}" ${R.ready && R.ready !== 'custom' ? 'disabled' : ''}>
          <select class="mfield" data-k="style">${opt('', R.style, 'Character style…')}${cs.map(s => opt(s.name, R.style, s.name)).join('')}</select>
          <select class="mfield" data-k="tstyle">${opt('', R.tstyle, 'In every text')}${ts.map(n => opt(n, R.tstyle, 'In ' + n)).join('')}</select>
          <span class="pat-n">${R.style ? count(R) : ''}</span>
          <button class="btn" data-a="del" data-i="${i}">Remove</button></div>`).join('')}</div>
        <div class="pat-add"><button class="btn" data-a="add">Add a rule</button></div>
        <div class="mbtns"><button class="btn primary" data-a="close">Done</button></div></div>`; };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('change', e => { const k = e.target.dataset.k, row = e.target.closest('.pat-row'); if (!k || !row) return; const R = rules()[+row.dataset.i]; if (!R) return;
      const v = e.target.value;
      if (k === 'ready') { if (v === 'custom') { R.ready = 'custom'; R.regex = true; } else if (v) { R.ready = v; delete R.regex; } else { delete R.ready; delete R.regex; } }
      else if (v) R[k] = v; else delete R[k];
      commit(); refresh(); draw(); });
    w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'close') return w.remove();
      if (b.dataset.a === 'add') { rules().push({ ready: 'prices', style: (S.cstyles || [])[0]?.name || '' }); commit(); refresh(); draw(); return; }
      if (b.dataset.a === 'del') { rules().splice(+b.dataset.i, 1); commit(); refresh(); draw(); } });
  }
  COMMANDS.push({ group: 'Edit', label: 'Styles by pattern…', keys: [], run: open });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    pattern_styles: a => {
      a ||= {};
      const one = q => { const R = {}; const r = String(q.ready ?? q.preset ?? '').toLowerCase();
        if (r) { const hit = READY.find(x => x[0] === r || x[1].toLowerCase() === r); if (!hit) throw new Error(`No ready-made pattern ${r}; there are ${READY.map(x => x[0]).join(', ')}`); R.ready = hit[0]; }
        else if (q.pattern) { R.ready = 'custom'; R.regex = true; R.find = String(q.pattern); try { new RegExp(R.find, 'u'); } catch (e) { throw new Error(`That pattern does not work: ${e.message}`); } }
        else if (q.words) R.find = [].concat(q.words).join(', ');
        else throw new Error('give each rule words, a pattern or a ready-made one');
        if (q.match_case) R.caseOn = true;
        if (!q.style || !(S.cstyles || []).some(s => s.name === q.style)) throw new Error(`No character style ${JSON.stringify(q.style)}: make it with character_styles first`); R.style = q.style;
        if (q.text_style) { if (!(S.tstyles || {})[q.text_style]) throw new Error(`No text style ${q.text_style}`); R.tstyle = q.text_style; }
        return R; };
      let changed = false;
      if (Array.isArray(a.rules)) { S.pstyles = a.rules.map(one); changed = true; }
      if (a.add) { for (const q of [].concat(a.add)) rules().push(one(q)); changed = true; }
      if (a.remove != null) { const i = +a.remove; if (!rules()[i]) throw new Error(`No rule ${a.remove}`); rules().splice(i, 1); changed = true; }
      if (changed) { commit(); refresh(); }
      return { ok: true, ready_made: READY.map(q => ({ name: q[0], means: q[1] })), rules: rules().map((R, i) => ({ rule: i, finds: sayRule(R), style: R.style, in: R.tstyle || 'every text', stretches: count(R) })) };
    },
  });
  return { READY, reOf, marksFor, open };
})();
