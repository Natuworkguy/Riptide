// A book's index: the words a reader looks up at the back, each with the pages it is on, put together by itself and
// kept right as pages move. Words get in two ways: marked where they stand (select words while editing a text and
// press Ix over the box; "Tides: spring" puts an entry under another), and words to find (Edit > Index…), which
// finds every page a word or its other forms is on, as a list of words to look for does in a word processor. A text
// with {index} in it shows the index there: entries in alphabetical order, under letter headings if wanted, each
// with its pages (5–7 for a run), entries under it set in, and "see" entries that point at another. Word documents
// carry it both ways, marked entries as Word's own and the index as Word's own, which Word can update. Agents use
// book_index.
const BookIndex = (() => {
  const cfg = () => (S.bindex ||= { terms: [], letters: true, ranges: true });
  const ENTRY = () => /(?<!\{)\{entry:([^{}]{1,80})\}(?!\})/gi;
  const WORD = '[\\p{L}\\p{N}_]';
  const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const clean = s => String(s ?? '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
  // "Main: sub" is an entry under another
  const split = s => { const i = String(s).indexOf(':'); return i > 0 ? [clean(s.slice(0, i)), clean(s.slice(i + 1)) || null] : [clean(s), null]; };
  if (!Fields.KINDS.includes('index')) { Fields.KINDS.push('index'); Fields.LIST.push(['index', 'Index (the words marked or found, with their pages)']); }
  if (!Fields.KINDS.includes('entry')) Fields.KINDS.push('entry');   // marked where it stands, shows nothing

  // ----- what the index holds -----
  const finder = T => { const alts = [T.term, ...String(T.also || '').split(',')].map(clean).filter(Boolean).sort((a, b) => b.length - a.length).map(esc);
    return alts.length ? new RegExp(`(?<!${WORD})(${alts.join('|')})(?!${WORD})`, 'iu') : null; };
  let built = null;
  function entries() {
    if (built && built.layers === S.layers) return built.list;
    const pages = Fields.frames(), all = new Map(), terms = (cfg().terms || []).filter(T => clean(T.term)).map(T => ({ ...T, re: finder(T) }));
    const node = main => { const k = main.toLowerCase(); if (!all.has(k)) all.set(k, { main, pages: new Set(), subs: new Map(), see: null }); return all.get(k); };
    const add = (main, sub, n) => { if (!main) return; const e = node(main); if (!sub) { e.pages.add(n); return; } const k = sub.toLowerCase(); if (!e.subs.has(k)) e.subs.set(k, { sub, pages: new Set() }); e.subs.get(k).pages.add(n); };
    for (const L of S.layers) {
      if (L.type !== 'text' || L.hidden || /\{(index|contents)\}/i.test(String(L.p.text))) continue;
      const P = Fields.pageOf(L), n = P ? pages.indexOf(P) + 1 : 0; if (!n) continue;
      const raw = String(L.p.text ?? '');
      for (const m of raw.matchAll(ENTRY())) { const [main, sub] = split(m[1]); add(main, sub, n); }
      const plain = raw.replace(/\{[^{}]*\}/g, ' ');
      for (const T of terms) if (T.re && !T.see && T.re.test(plain)) { const u = clean(T.under); add(u || clean(T.term), u ? clean(T.term) : null, n); }
    }
    for (const T of terms) if (clean(T.see)) node(clean(T.term)).see = clean(T.see);
    const by = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
    const list = [...all.values()].filter(e => e.pages.size || e.subs.size || e.see).sort((a, b) => by(a.main, b.main))
      .map(e => ({ main: e.main, pages: [...e.pages].sort((x, y) => x - y), see: e.see, subs: [...e.subs.values()].sort((a, b) => by(a.sub, b.sub)).map(s => ({ sub: s.sub, pages: [...s.pages].sort((x, y) => x - y) })) }));
    built = { layers: S.layers, list }; queueMicrotask(() => { built = null; }); return list;
  }
  // 3, 5–7, 12: three or more pages in a row as a run
  function pagesText(ps) {
    if (!cfg().ranges) return ps.join(', ');
    const out = []; for (let i = 0; i < ps.length;) { let j = i; while (j + 1 < ps.length && ps[j + 1] === ps[j] + 1) j++;
      if (j - i >= 2) out.push(`${ps[i]}\u2013${ps[j]}`); else for (let k = i; k <= j; k++) out.push(String(ps[k])); i = j + 1; }
    return out.join(', ');
  }
  function text() {
    const list = entries(); if (!list.length) return 'No index entries yet: mark words with Ix over the edit box, or add words to find in Edit > Index';
    const lines = []; let letter = null;
    for (const e of list) {
      const L0 = e.main.charAt(0).toLocaleUpperCase(), L1 = /\p{L}/u.test(L0) ? L0 : '#';
      if (cfg().letters && L1 !== letter) { if (lines.length) lines.push(''); lines.push(L1); letter = L1; }
      lines.push(e.see && !e.pages.length ? `${e.main}, see ${e.see}` : `${e.main}${e.pages.length ? ', ' + pagesText(e.pages) : ''}${e.see ? `. See also ${e.see}` : ''}`);
      for (const s of e.subs) lines.push(`    ${s.sub}, ${pagesText(s.pages)}`);
    }
    return lines.join('\n');
  }
  (window.FIELD_VALUES ||= {}).index = () => text();
  // for Word: the words to find in a line of text as entries ("Main:sub"), and the entries that only point at another
  function found(line) {
    const plain = String(line || '').replace(/\{[^{}]*\}/g, ' '), out = [];
    for (const T of cfg().terms || []) { if (!clean(T.term) || clean(T.see)) continue; const re = finder(T); if (re && re.test(plain)) out.push(clean(T.under) ? `${clean(T.under)}:${clean(T.term)}` : clean(T.term)); }
    return out;
  }
  const sees = () => (cfg().terms || []).filter(T => clean(T.term) && clean(T.see)).map(T => [clean(T.term), clean(T.see)]);
  function addSee(term, target) { const c = cfg(); term = clean(term); target = clean(target); if (!term || !target) return; const i = c.terms.findIndex(T => T.term.toLowerCase() === term.toLowerCase()); if (i >= 0) c.terms[i].see = target; else c.terms.push({ term, see: target }); }
  window.FIELD_VALUES.entry = () => '';

  // ----- marking words while editing -----
  function barItem(L, ta) {
    if (L.p.fnArea != null) return null;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Ix'; b.title = 'Mark the words picked for the index';
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', async e => { e.stopPropagation(); const a = Math.min(ta.selectionStart, ta.selectionEnd), z = Math.max(ta.selectionStart, ta.selectionEnd);
      const picked = clean(ta.value.slice(a, z).replace(/\{[^{}]*\}/g, ''));
      const v = await UI.prompt('Index entry (Main: sub to put it under another)', picked, 'Mark'); ta.focus(); if (v == null || !clean(v)) return;
      ta.setRangeText(`{entry:${clean(v)}}`, z, z, 'end'); ta.dispatchEvent(new Event('input')); ta.focus(); });
    return b;
  }
  (window.TEXT_BAR_ITEMS ||= []).push(barItem);
  function mark(L, words, entry, every) {
    const t = String(L.p.text), w = String(words), tok = `{entry:${clean(entry || w)}}`; let n = 0, i = t.indexOf(w), out = t;
    if (i < 0) throw new Error(`"${w}" is not in ${L.name}`);
    const at = []; while (i >= 0) { at.push(i + w.length); if (!every) break; i = t.indexOf(w, i + w.length); }
    for (const p of at.reverse()) { out = out.slice(0, p) + tok + out.slice(p); n++; }
    if (L.p.marks?.length) L.p.marks = Marks.shift(L.p.marks, t, out); L.p.text = out; return n;
  }

  // ----- putting it on a page -----
  function place(F) {
    F ||= [cur(), ...selLayers()].find(L => L && L.type === 'group' && L.p.frame) || Fields.frames().at(-1) || null;
    const w = F ? Math.max(200, Math.abs(+F.p.w || 600) * .8) : Math.min(900, S.w * .6), cx = F ? +F.p.x : S.w / 2, cy = F ? +F.p.y : S.h / 2;
    const L = makeLayer('text', { text: '{index}', size: 18, weight: 400, align: 'left', wrapW: Math.round(w), lineh: 150, x: cx, y: cy, fill: '#141413' }, 'Index');
    if (F) L.parent = F.id; tidyGroups(); setSelection([L.id]); refresh(true); return L;
  }

  // ----- the window -----
  const h = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const marked = () => { let n = 0; for (const L of S.layers) if (L.type === 'text') n += [...String(L.p.text ?? '').matchAll(ENTRY())].length; return n; };
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const draw = () => { const c = cfg(), ts = c.terms || [];
      w.innerHTML = `<div class="modal bindex"><h3>Index</h3>
        <p class="bx-note">${marked()} entr${marked() === 1 ? 'y' : 'ies'} marked in the texts (Ix over the edit box). Words to find are looked for on every page, with their other forms.</p>
        <div class="bx-head"><span>Word to find</span><span>Other forms</span><span>Under</span><span>See</span><span></span></div>
        <div class="bx-rows">${ts.map((T, i) => `<div class="bx-row" data-i="${i}"><input class="mfield" data-k="term" value="${h(T.term)}" placeholder="Tides"><input class="mfield" data-k="also" value="${h(T.also)}" placeholder="(other forms)"><input class="mfield" data-k="under" value="${h(T.under)}" placeholder="(main entry)"><input class="mfield" data-k="see" value="${h(T.see)}" placeholder="(another entry)"><button class="btn" data-a="del" data-i="${i}">Remove</button></div>`).join('')}</div>
        <div class="bx-add"><button class="btn" data-a="add">Add a word to find</button></div>
        <div class="bx-set"><label><input type="checkbox" data-s="letters" ${c.letters ? 'checked' : ''}> Letter headings (A, B, C)</label><label><input type="checkbox" data-s="ranges" ${c.ranges ? 'checked' : ''}> Pages in a row as a run (5\u20137)</label></div>
        <div class="mbtns"><button class="btn" data-a="place">Put the index on a page</button><button class="btn primary" data-a="close">Done</button></div></div>`; };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('change', e => { const s = e.target.dataset.s; if (s) { cfg()[s] = e.target.checked; commit(); refresh(); return; }
      const k = e.target.dataset.k, row = e.target.closest('.bx-row'); if (!k || !row) return; const T = cfg().terms[+row.dataset.i]; if (!T) return;
      const v = clean(e.target.value); if (v) T[k] = v; else delete T[k]; commit(); refresh(); });
    w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'close') return w.remove();
      if (a === 'add') { cfg().terms.push({ term: '' }); draw(); w.querySelector('.bx-row:last-child input')?.focus(); return; }
      if (a === 'del') { cfg().terms.splice(+b.dataset.i, 1); commit(); refresh(); draw(); return; }
      if (a === 'place') { const L = place(); status(`${L.name}: every entry with its pages, kept up to date`); w.remove(); } });
  }
  COMMANDS.push({ group: 'Edit', label: 'Index…', keys: [], run: open });
  COMMANDS.push({ group: 'Layer', label: 'Index (marked and found words with their pages)', keys: [], run: () => { const L = place(); status(`${L.name}: every entry with its pages, kept up to date`); } });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    book_index: a => {
      a ||= {}; const c = cfg(); let changed = false;
      if (a.settings) { if (a.settings.letters != null) c.letters = !!a.settings.letters; if (a.settings.ranges != null) c.ranges = !!a.settings.ranges; changed = true; }
      const one = q => { const T = { term: clean(q.term ?? q.word) }; if (!T.term) throw new Error('give each word to find a term'); for (const k of ['also', 'under', 'see']) { const v = Array.isArray(q[k]) ? q[k].join(', ') : q[k]; if (clean(v)) T[k] = clean(v); } return T; };
      if (Array.isArray(a.terms)) { c.terms = a.terms.map(q => one(typeof q === 'string' ? { term: q } : q)); changed = true; }
      if (a.add) { for (const q of [].concat(a.add)) { const T = one(typeof q === 'string' ? { term: q } : q), i = c.terms.findIndex(x => x.term.toLowerCase() === T.term.toLowerCase()); if (i >= 0) c.terms[i] = T; else c.terms.push(T); } changed = true; }
      if (a.remove) { const r = [].concat(a.remove).map(x => clean(x).toLowerCase()); c.terms = c.terms.filter(T => !r.includes(T.term.toLowerCase())); changed = true; }
      let n = 0;
      if (a.mark) { const m = a.mark, L = S.layers.find(l => l.type === 'text' && (String(l.id) === String(m.layer) || l.name === m.layer)); if (!L) throw new Error(`No text layer ${JSON.stringify(m.layer)}`); if (!m.words) throw new Error('give the words to mark'); n = mark(L, m.words, m.entry, !!m.every); changed = true; }
      let L = null;
      if (a.place) { const F = a.place === true ? null : S.layers.find(l => l.type === 'group' && l.p.frame && (String(l.id) === String(a.place) || l.name === a.place)); if (a.place !== true && !F) throw new Error(`No page ${JSON.stringify(a.place)}`); L = place(F); }
      if (changed) { commit(); refresh(); }
      return { ok: true, ...(n ? { marked: n } : {}), ...(L ? { layer: L.name } : {}), settings: { letters: !!c.letters, ranges: !!c.ranges }, terms: c.terms, marked_in_texts: marked(), index: text().split('\n') };
    },
  });
  return { entries, text, place, open, mark, split, found, sees, addSee };
})();
