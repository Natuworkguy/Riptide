// Find and replace: words in every text layer of the project, on this page or all of them, found and changed in one
// go, as in a word processor or a design app. Ctrl or Cmd + F opens the bar over the canvas: Find, Replace with,
// Match case (Aa), Whole words and All pages; Next picks each text layer that has it in turn, Replace changes the
// picked one and goes on, and Replace all changes every one at once, a single step of undo. It looks in a layer's
// Text, its keyed texts, its Changing words and its Retype, and styled words keep their looks. Pattern (.*) finds by a
// pattern instead of the words as typed, as a layout app's pattern search does: \d+ any number, (\w+)@(\w+) an email's
// two halves, ^ and $ a line's start and end; Replace with can then put back what each pair of brackets caught, $1,
// $2 and on ($& the whole match, $$ a dollar sign), so (\d+)-(\d+) to $1 to $2 rewrites every range. Ready patterns
// fills in common fixes: double spaces, a space before punctuation, a word typed twice, spaces at a line's end and a
// hyphen between numbers made a dash (a range, as in 10-12). Agents use find_replace with pattern true.
const FindReplace = (() => {
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function rx(find, o = {}) {
    const f = String(find ?? ''); if (!f) return null; let body = esc(f);
    if (o.pattern) { try { new RegExp(f, 'u'); } catch (e) { throw new Error(`That pattern can't be read: ${String(e.message).replace(/^Invalid regular expression: /, '').replace(/^\/.*\/[a-z]*: /, '')}`); } body = `(?:${f})`; }
    return new RegExp(o.whole_words ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body, 'gu' + (o.match_case ? '' : 'i') + (o.pattern ? 'm' : ''));
  }
  const count = (s, re) => { if (s == null) return 0; re.lastIndex = 0; return (String(s).match(re) || []).length; };
  // the places in a layer that hold its words
  function fields(L) {
    if (L.type !== 'text') return [];
    const out = [['text', () => L.p.text, v => setText(L, v)]];
    (L.keys?.text || []).forEach((k, i) => out.push([`text at ${Math.round(k.t * 100) / 100} s`, () => k.v, v => { k.v = v; }]));
    if (L.p.words) out.push(['changing words', () => L.p.words, v => { L.p.words = v; }]);
    if (L.p.retype) out.push(['retype', () => L.p.retype, v => { L.p.retype = v; }]);
    return out;
  }
  // a layer's own Text changed one match at a time from the end, so styled words (marks.js) stay on their letters
  function setText(L, v) { L.p.text = v; }
  // what a match is replaced with: the words as typed, or with a pattern, $1 to $99 for what each pair of brackets
  // caught, $<name> for a named one, $& for the whole match and $$ for a dollar sign
  const fill = (rep, m) => typeof rep === 'function' ? rep(m) : rep;
  const filler = (rep, pattern) => !pattern ? String(rep ?? '') : m => String(rep ?? '').replace(/\$(\$|&|<([^>]+)>|\d{1,2})/g, (all, k, name) =>
    k === '$' ? '$' : k === '&' ? m[0] : name != null ? m.groups?.[name] ?? '' : (+k < m.length ? m[+k] ?? '' : +k >= 10 && +k.slice(0, 1) < m.length ? (m[+k.slice(0, 1)] ?? '') + k.slice(1) : all));
  function replaceText(L, re, rep) {
    const s = String(L.p.text), hits = []; re.lastIndex = 0; let m; while ((m = re.exec(s))) { hits.push([m.index, m[0].length, m]); if (!m[0].length) re.lastIndex++; }
    let t = s;
    for (let i = hits.length - 1; i >= 0; i--) { const [a, n, mm] = hits[i], next = t.slice(0, a) + fill(rep, mm) + t.slice(a + n);
      if (L.p.marks?.length && typeof Marks !== 'undefined') L.p.marks = Marks.shift(L.p.marks, t, next); t = next; }
    L.p.text = t; return hits.length;
  }
  function replaceIn(L, re, rep) {
    let n = 0;
    for (const [name, get, set] of fields(L)) { const v = get(); const k = count(v, re); if (!k) continue; n += k;
      if (name === 'text') replaceText(L, re, rep); else { re.lastIndex = 0; set(String(v).replace(re, (...g) => { const named = typeof g.at(-1) === 'object' ? g.pop() : undefined;
        const m = g.slice(0, -2); m.groups = named; return fill(rep, m); })); } }
    return n;
  }
  const pagesOf = all => typeof Pages !== 'undefined' && S.pages?.length > 1 && all ? S.pages : null;
  const layersOn = p => p.id === S.page || !p.data ? S.layers : p.data.layers || [];
  // every text layer that has it: [{page, pageName, L, n, where}]
  function scan(find, o = {}) {
    const re = rx(find, o); if (!re) return [];
    const list = pagesOf(o.all !== false) || [{ id: S.page, name: null }], out = [];
    for (const p of list) for (const L of layersOn(p)) { let n = 0; const where = [];
      for (const [name, get] of fields(L)) { const k = count(get(), re); if (k) { n += k; where.push(name); } }
      if (n) out.push({ page: p.id, pageName: p.name, L, n, where }); }
    return out;
  }
  function replaceAll(find, rep, o = {}) {
    const re = rx(find, o); if (!re) throw new Error('Say what to find'); let n = 0, layers = 0;
    for (const hit of scan(find, o)) { const k = replaceIn(hit.L, re, filler(rep, o.pattern)); if (k) { n += k; layers++; } }
    return { replaced: n, layers };
  }

  // common fixes, as a layout app ships them: what they do, the pattern and what replaces it
  const READY = [['Double spaces to one', ' {2,}', ' '], ['No space before punctuation', '\\s+([,.;:!?])', '$1'], ['A word typed twice', '(?<!\\p{L})(\\p{L}+)\\s+\\1(?!\\p{L})', '$1'],
    ['Spaces at the end of a line', '[ \\t]+$', ''], ['Dash between numbers', '(\\d)\\s?-\\s?(\\d)', '$1\u2013$2']];

  // ----- the bar over the canvas -----
  let bar = null, at = -1;
  function open() {
    if (bar) { bar.querySelector('[data-f=find]').focus(); bar.querySelector('[data-f=find]').select(); return; }
    bar = document.createElement('div'); bar.className = 'findbar';
    bar.innerHTML = `<input data-f="find" placeholder="Find" spellcheck="false"><input data-f="rep" placeholder="Replace with" spellcheck="false">
      <button type="button" data-t="pattern" title="Find by a pattern: $1, $2 in Replace with put back what its brackets caught">.*</button><button type="button" data-a="ready" title="Common fixes">Ready patterns</button>
      <button type="button" data-t="match_case" title="Match case">Aa</button><button type="button" data-t="whole_words" title="Whole words only">Whole words</button>
      <button type="button" data-t="all" title="Look on every page" class="on">All pages</button><i class="findbreak"></i>
      <button type="button" data-a="next">Next</button><button type="button" data-a="one">Replace</button><button type="button" data-a="all">Replace all</button><button type="button" data-a="close" title="Close (Esc)">Close</button><span class="findcount"></span>`;
    document.body.appendChild(bar);
    const r = (typeof cv !== 'undefined' ? cv : document.body).getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px';
    const F = bar.querySelector('[data-f=find]'), R = bar.querySelector('[data-f=rep]'), opts = () => ({ pattern: bar.querySelector('[data-t=pattern]').classList.contains('on'), match_case: bar.querySelector('[data-t=match_case]').classList.contains('on'), whole_words: bar.querySelector('[data-t=whole_words]').classList.contains('on'), all: bar.querySelector('[data-t=all]').classList.contains('on') });
    const show = () => { let hits; try { hits = scan(F.value, opts()); } catch (e) { bar.querySelector('.findcount').textContent = 'Not a pattern yet'; bar.querySelector('.findcount').title = e.message; return []; }
      bar.querySelector('.findcount').title = ''; const here = hits.filter(h => h.page === S.page || !pagesOf(true)), n = hits.reduce((s, h) => s + h.n, 0), away = hits.length - here.length;
      bar.querySelector('.findcount').textContent = !F.value ? '' : !n ? 'Not found' : `${n} in ${hits.length} layer${hits.length === 1 ? '' : 's'}${away ? `, ${away} on other pages` : ''}`; return here; };
    const next = () => { const here = show(); if (!here.length) { const away = scan(F.value, opts()).find(h => h.page !== S.page); if (away) status(`"${F.value}" is on ${away.pageName}`); return; }
      at = (here.findIndex(h => h.L.id === sel) + 1) % here.length; sel = here[at].L.id; refresh(); show(); };
    const one = () => { let re; try { re = rx(F.value, opts()); } catch (e) { status(e.message); return; } const L = S.layers.find(l => l.id === sel); if (!re) return;
      if (!L || !replaceIn(L, re, filler(R.value, opts().pattern))) return next(); commit(); refresh(); show(); next(); };
    const ready = b => UI.menu(b, READY.map(([label], i) => ({ value: i, label })), null, i => { const [, f, r] = READY[i]; F.value = f; R.value = r;
      bar.querySelector('[data-t=pattern]').classList.add('on'); show(); F.focus(); });
    const all = () => { try { const q = replaceAll(F.value, R.value, opts()); if (q.replaced) { commit(); refresh(); } status(q.replaced ? `Replaced ${q.replaced} in ${q.layers} layer${q.layers === 1 ? '' : 's'}` : `"${F.value}" is not in any text`); show(); } catch (e) { status(e.message); } };
    bar.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') close(); else if (e.key === 'Enter') { e.preventDefault(); (e.target === R ? (e.shiftKey ? all : one) : next)(); } });
    bar.addEventListener('input', show);
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t) { b.classList.toggle('on'); show(); return; }
      ({ next, one, all, close, ready })[b.dataset.a]?.(b); });
    F.focus(); show();
  }
  function close() { bar?.remove(); bar = null; at = -1; }

  document.addEventListener('DOMContentLoaded', () => {
    const c = { group: 'Edit', label: 'Find and replace text', keys: ['mod+f'], run: open }; COMMANDS.push(c); BINDINGS.set('mod+f', c);
    Object.assign(LIVE.ops, {
      find_replace: a => {
        if (!a.find) throw new Error('find: the words to look for'); const o = { pattern: !!a.pattern, match_case: !!a.match_case, whole_words: !!a.whole_words, all: a.pages !== 'this' };
        const hits = scan(a.find, o).map(h => ({ page: h.pageName || null, layer: h.L.id, name: h.L.name, matches: h.n, in: h.where, text: String(h.L.p.text).slice(0, 120) }));
        if (a.replace == null || a.dry_run) return { ok: true, found: hits.reduce((s, h) => s + h.matches, 0), layers: hits };
        const r = replaceAll(a.find, a.replace, o); if (r.replaced) { commit(); refresh(); } return { ok: true, ...r, layers: hits };
      },
    });
  });
  return { rx, scan, replaceAll, replaceIn, open, close };
})();
