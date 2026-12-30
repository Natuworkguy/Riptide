// Spelling: words in text layers checked against an American English dictionary (a word list with its prefixes and
// suffixes, in dict/; its licence and notices are in dict/LICENSE-en_US.txt) and the project's own words. Words it does not know get a wavy red line under them on the canvas while working (never in an export;
// View: Show spelling mistakes turns it off). Check spelling goes through them one by one, in context, with
// suggestions: change this one or every one, skip it, skip it everywhere, or add it to the project's words. Words in
// capitals, with digits, web and mail addresses and {fields} are left alone. Agents use check_spelling and
// fix_spelling.
const Spell = (() => {
  let D = null, loading = null;
  const LS = 'riptide.spelling', IGNORED = new Set(), KNOWN = new Map();
  let shown = localStorage.getItem(LS) !== 'off';
  Pages.SHARED.add('words');
  // the dictionary, read the first time it is needed
  function load() {
    if (D) return Promise.resolve(D);
    return loading ||= (async () => {
      const [aff, dic] = await Promise.all(['dict/en_US.aff', 'dict/en_US.dic'].map(async u => { const r = await fetch(u); if (!r.ok) throw new Error(`could not read the dictionary (${r.status})`); return r.text(); }));
      D = parse(aff, dic); KNOWN.clear(); return D;
    })().catch(e => { loading = null; throw e; });
  }
  function parse(aff, dic) {
    const P = new Map(), Sx = new Map(), rep = [], heads = {}; let tr = '', nosug = '', inc = '';
    for (const raw of aff.split('\n')) {
      const f = raw.trim().split(/\s+/); if (!f[0] || f[0][0] === '#') continue;
      if (f[0] === 'TRY') tr = f[1] || '';
      else if (f[0] === 'NOSUGGEST') nosug = f[1] || '';
      else if (f[0] === 'ONLYINCOMPOUND') inc = f[1] || '';
      else if (f[0] === 'REP' && f.length >= 3 && isNaN(+f[1])) rep.push([f[1].replace(/_/g, ' '), f[2].replace(/_/g, ' ')]);
      else if ((f[0] === 'PFX' || f[0] === 'SFX') && f.length === 4 && /^[YN]$/.test(f[2])) heads[f[0] + f[1]] = f[2] === 'Y';
      else if ((f[0] === 'PFX' || f[0] === 'SFX') && f.length >= 4) {
        const pre = f[0] === 'PFX', strip = f[2] === '0' ? '' : f[2], add = f[3].split('/')[0] === '0' ? '' : f[3].split('/')[0], cond = f[4] || '.';
        const re = new RegExp(pre ? '^' + cond : cond + '$', 'u'), R = { flag: f[1], strip, add, re, cross: heads[f[0] + f[1]] !== false }, M = pre ? P : Sx;
        if (!M.has(add)) M.set(add, []); M.get(add).push(R);
      }
    }
    const words = new Map(), lines = dic.split('\n');
    for (let i = 1; i < lines.length; i++) { const l = lines[i].trim(); if (!l) continue; const k = l.indexOf('/'); const w = k < 0 ? l : l.slice(0, k), fl = k < 0 ? '' : l.slice(k + 1); words.set(w, (words.get(w) || '') + fl); }
    const maxP = Math.max(0, ...[...P.keys()].map(s => s.length)), maxS = Math.max(0, ...[...Sx.keys()].map(s => s.length));
    return { P, Sx, rep, tr, nosug, inc, words, maxP, maxS };
  }
  const has = (w, flag) => { const f = D.words.get(w); return f !== undefined && !f.includes(D.inc || '\u0000') && (!flag || f.includes(flag)); };
  // W as it stands, or through a suffix, a prefix or both
  function plain(w) {
    if (has(w)) return true;
    for (let n = 0; n <= Math.min(D.maxS, w.length - 1); n++) {
      const rs = D.Sx.get(n ? w.slice(-n) : ''); if (!rs) continue;
      for (const r of rs) { const stem = w.slice(0, w.length - n) + r.strip; if (!stem || !r.re.test(stem)) continue;
        if (has(stem, r.flag)) return true;
        if (r.cross) for (let m = 0; m <= Math.min(D.maxP, stem.length - 1); m++) { const ps = D.P.get(stem.slice(0, m)); if (!ps) continue;
          for (const p of ps) { if (!p.cross) continue; const st2 = p.strip + stem.slice(m); if (p.re.test(st2) && has(st2, r.flag) && has(st2, p.flag)) return true; } }
      }
    }
    for (let m = 0; m <= Math.min(D.maxP, w.length - 1); m++) { const ps = D.P.get(w.slice(0, m)); if (!ps) continue;
      for (const p of ps) { const stem = p.strip + w.slice(m); if (stem && p.re.test(stem) && has(stem, p.flag)) return true; } }
    return false;
  }
  const own = () => new Set((S.words || []).map(w => String(w)));
  // whether a word is right: as typed, in small letters when it starts a sentence or is all capitals, in the
  // project's words, an ordinal (21st), or one of a hyphenated pair
  function ok(word) {
    if (!D) return true;
    let w = String(word).replace(/[\u2019\u02bc]/g, "'").replace(/\u00ad/g, '').replace(/^'+|'+$/g, '');
    if (!w || /\d/.test(w) && /^\d+(st|nd|rd|th)$/i.test(w)) return !w || ordinal(w);
    if (/\d/.test(w) || w.length < 2 || IGNORED.has(w) || own().has(w)) return true;
    if (KNOWN.has(w)) return KNOWN.get(w);
    let r;
    if (w.includes('-')) r = w.split('-').every(p => !p || ok(p));
    else { const lo = w.toLowerCase(), cap = lo[0].toUpperCase() + lo.slice(1);
      r = plain(w) || (w === cap || w === w.toUpperCase()) && (plain(lo) || plain(cap)); }
    KNOWN.set(w, r); if (KNOWN.size > 20000) KNOWN.clear(); return r;
  }
  function ordinal(w) { const m = /^(\d*?)(\d)(st|nd|rd|th)$/i.exec(w); if (!m) return false; const teen = /1$/.test(m[1]), d = +m[2], s = m[3].toLowerCase();
    return teen ? s === 'th' : s === (d === 1 ? 'st' : d === 2 ? 'nd' : d === 3 ? 'rd' : 'th'); }
  // the words to check in a text: [{a, b, w}]; capitals, digits, addresses and fields left out
  function words(text) {
    const s = String(text || ''), out = [], skip = [];
    for (const m of s.matchAll(/\{[^}]*\}|(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) skip.push([m.index, m.index + m[0].length]);
    for (const m of s.matchAll(/[\p{L}\p{M}\d]+(?:['\u2019\u00ad-][\p{L}\p{M}\d]+)*/gu)) {
      const a = m.index, b = a + m[0].length, w = m[0];
      if (skip.some(([x, y]) => a < y && b > x)) continue;
      if (w.length > 1 && w === w.toUpperCase() && /\p{Lu}/u.test(w)) continue; // capitals: names, initials
      if (/\d/.test(w) && !/^\d+(st|nd|rd|th)$/i.test(w)) continue;
      out.push({ a, b, w });
    }
    return out;
  }
  const wrong = text => words(text).filter(x => !ok(x.w));
  // a few right words near W: one letter away (swapped, taken out, changed, put in), the dictionary's usual mistakes,
  // or two words. Each is scored by how easily it is mistyped: a doubled or missing double letter, a key next to the
  // right one or a missing vowel cost little, a changed first letter or a very short word more; everyday words rank
  // first. The best first, in W's own capitals.
  const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'], KEYPOS = {};
  ROWS.forEach((r, y) => [...r].forEach((ch, x) => { KEYPOS[ch] = [x + y * .5, y]; }));
  const near = (a, b) => { const p = KEYPOS[a], q = KEYPOS[b]; return p && q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.3; };
  const VOW = new Set('aeiouy');
  const COMMON = new Set(('the of and to in is it you that he was for on are with as his they be at one have this from or had by not word but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them write would like so these her long make thing see him two has look more day could go come did number sound no most people my over know water than call first who may down side been now find any new work part take get place made live where after back little only round man year came show every good me give our under name very through just form sentence great think say help low line differ turn cause much mean before move right boy old too same tell does set three want air well also play small end put home read hand port large spell add even land here must big high such follow act why ask men change went light kind off need house picture try us again animal point mother world near build self earth father head stand own page should country found answer school grow study still learn plant cover food sun four between state keep eye never last let thought city tree cross farm hard start might story saw far sea draw left late run while press close night real life few north open seem together next white children begin got walk example ease paper group always music those both mark often letter until mile river car feet care second book carry took science eat room friend began idea fish mountain stop once base hear horse cut sure watch color face wood main enough plain girl usual young ready above ever red list though feel talk bird soon body dog family direct pose leave song measure door product black short numeral class wind question happen complete ship area half rock order fire south problem piece told knew pass since top whole king space heard best hour better true during hundred five remember step early hold west ground interest reach fast verb sing listen six table travel less morning ten simple several vowel toward war lay against pattern slow center love person money serve appear road map rain rule govern pull cold notice voice unit power town fine certain fly fall lead cry dark machine note wait plan figure star box noun field rest correct able pound done beauty drive stood contain front teach week final gave green oh quick develop ocean warm free minute strong special mind behind clear tail produce fact street inch multiply nothing course stay wheel full force blue object decide surface deep moon island foot system busy test record boat common gold possible plane stead dry wonder laugh thousand ago ran check game shape equate hot miss brought heat snow tire bring yes distant fill east paint language among film video thank thanks please this just know brown fox quick lazy').split(' '));
  function suggest(w, n = 6) {
    if (!D) return [];
    const lo = w.toLowerCase(), out = new Map(), tr = (D.tr || 'esianrtolcdugmphbyfvkwz').toLowerCase().replace(/[^a-z]/g, ''), letters = [...new Set(tr + 'abcdefghijklmnopqrstuvwxyz')];
    const good = s => s && !D.words.get(s)?.includes(D.nosug || '\u0000') && (plain(s) || plain(s[0].toUpperCase() + s.slice(1)));
    const add = (s, cost) => {
      if (s === lo || !s) return;
      if (s[0] !== lo[0]) cost += 1.5;
      if (s.replace(/ /g, '').length < 3 && lo.length >= 3) cost += 1.5;
      if (!plain(s) && s[0] !== ' ') cost += lo[0] === w[0] ? .8 : .2; // only as a name
      if (COMMON.has(s)) cost -= .7;
      if (out.has(s) && out.get(s) <= cost) return;
      if (s.includes(' ') ? s.split(' ').every(good) : good(s)) out.set(s, cost);
    };
    for (const [a, b] of D.rep) { let i = lo.indexOf(a); while (i >= 0) { add(lo.slice(0, i) + b + lo.slice(i + a.length), .5); i = lo.indexOf(a, i + 1); } }
    for (let i = 0; i < lo.length - 1; i++) add(lo.slice(0, i) + lo[i + 1] + lo[i] + lo.slice(i + 2), 1);
    for (let i = 0; i < lo.length; i++) add(lo.slice(0, i) + lo.slice(i + 1), lo[i] === lo[i - 1] || lo[i] === lo[i + 1] ? .8 : 1.5);
    for (let i = 0; i < lo.length; i++) for (const ch of letters) if (ch !== lo[i]) add(lo.slice(0, i) + ch + lo.slice(i + 1), near(ch, lo[i]) ? 1.4 : VOW.has(ch) && VOW.has(lo[i]) ? 1.6 : 2.2);
    for (let i = 0; i <= lo.length; i++) for (const ch of letters) add(lo.slice(0, i) + ch + lo.slice(i), ch === lo[i - 1] || ch === lo[i] ? 1 : VOW.has(ch) ? 1.6 : 2);
    if (!lo.includes("'")) for (let i = 1; i < lo.length; i++) { const t = lo.slice(0, i) + "'" + lo.slice(i); if (/n't$|'(re|m|ll|ve|d)$/.test(t) || /'s$/.test(t) && i >= 3) add(t, .7); }
    for (let i = 2; i < lo.length - 1; i++) add(lo.slice(0, i) + ' ' + lo.slice(i), i < 3 || lo.length - i < 3 ? 3.4 : 2.4);
    const caps = w === w.toUpperCase() && w.length > 1 ? s => s.toUpperCase() : w[0] === w[0].toUpperCase() ? s => s[0].toUpperCase() + s.slice(1) : s => s;
    // a name stays capitalised
    const shape = s => !plain(s) && !s.includes(' ') ? caps(s[0].toUpperCase() + s.slice(1)) : caps(s);
    return [...out.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).slice(0, n).map(([s]) => shape(s));
  }

  // with tracked changes shown (trackchanges.js), words added and taken out are words of their own, and what was
  // taken out is not checked
  function tracked(o, typed) {
    const tc = (Array.isArray(o.marks) ? o.marks : []).filter(m => m.tcK); if (!tc.length) return wrong(typed);
    const cuts = [...new Set([0, typed.length, ...tc.flatMap(m => [m.a, m.b])])].filter(v => v >= 0 && v <= typed.length).sort((x, y) => x - y), out = [];
    for (let q = 0; q + 1 < cuts.length; q++) { const a = cuts[q], b = cuts[q + 1]; if (tc.some(m => m.tcK === 'del' && m.a <= a && m.b >= b)) continue;
      for (const x of wrong(typed.slice(a, b))) out.push({ ...x, a: x.a + a, b: x.b + a }); }
    return out;
  }
  // ----- on the canvas: a wavy line under each word it does not know -----
  (window.UI_MARKS ||= []).push((c, k) => {
    if (!shown || typeof TextCaret === 'undefined') return;
    const texts = S.layers.filter(L => L.type === 'text' && !L.hidden && !L.pp && visibleAt(L, time));
    if (!texts.length) return; if (!D) { load().then(() => render()).catch(() => {}); return; }
    for (const L of texts) {
      const lay = TextCaret.layout(L, time); if (!lay) continue; const o = lay.o, typed = String(o.text), bad = tracked(o, typed); if (!bad.length) continue;
      c.save(); const G = groupOf(L); if (G) groupTransform(c, G, time); c.translate(o.x, o.y); c.rotate((o.rotation || 0) * Math.PI / 180); c.scale(o.scale * o.sx, o.scale * o.sy);
      const u = Math.max(.6, 1.1 * k / Math.max(.05, Math.abs(o.scale * o.sy))); c.strokeStyle = '#e8453c'; c.lineWidth = u;
      for (const ln of lay.lines) for (const x of bad) {
        if (x.b <= ln.a || x.a >= ln.b) continue; const i = Math.max(x.a, ln.a) - ln.a, j = Math.min(x.b, ln.b) - ln.a, x0 = ln.xs[i], x1 = ln.xs[j], y = ln.y + ln.sz * .5;
        c.beginPath(); const st = 2.2 * u; let up = 1; c.moveTo(x0, y); for (let xx = x0 + st; xx < x1 + st / 2; xx += st) { c.lineTo(Math.min(xx, x1), y - up * st * .55); up = -up; } c.stroke();
      }
      c.restore();
    }
  });
  COMMANDS.push({ group: 'View', label: 'Show spelling mistakes (on or off)', keys: [], run: () => { shown = !shown; localStorage.setItem(LS, shown ? 'on' : 'off'); render(); status(shown ? 'Spelling mistakes are underlined' : 'Spelling mistakes are not underlined'); } });

  // ----- going through them -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const rxEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // every word it does not know on this page: [{L, a, b, w}]
  function scan() { const out = []; for (const L of S.layers) if (L.type === 'text' && !L.pp) for (const x of wrong(L.p.text)) out.push({ L, ...x }); return out; }
  // the word at A in L's text changed to TO, its styled words kept (find and replace does the change)
  function change(L, a, w, to) { return FindReplace.replaceIn(L, new RegExp(`(?<=^[\\s\\S]{${a}})${rxEsc(w)}`, 'g'), to); }
  function changeAll(w, to) { let n = 0; const re = new RegExp(`(?<![\\p{L}\\p{M}\\d'])${rxEsc(w)}(?![\\p{L}\\p{M}\\d])`, 'gu'); for (const L of S.layers) if (L.type === 'text' && !L.pp) n += FindReplace.replaceIn(L, re, to); return n; }
  function addWord(w) { S.words = [...new Set([...(S.words || []), String(w)])]; KNOWN.delete(w); }
  async function open() {
    try { await load(); } catch (e) { return UI.alert('Spelling', e.message); }
    const w = document.createElement('div'); w.className = 'modal-wrap'; let skipped = new Set(), cur = null;
    const next = () => { const all = scan().filter(x => !skipped.has(`${x.L.id}:${x.a}:${x.w}`)); return all[0] || null; };
    const draw = () => {
      cur = next();
      if (!cur) { w.innerHTML = `<div class="modal spell"><h3>Check spelling</h3><p>Every word on this page is known${(S.words || []).length ? `, with ${S.words.length} of the project's own` : ''}.</p><div class="mbtns"><button class="btn primary" data-a="close">Done</button></div></div>`; return; }
      setSelection([cur.L.id]); render();
      const t = String(cur.L.p.text), pre = t.slice(Math.max(0, cur.a - 40), cur.a), post = t.slice(cur.b, cur.b + 40), sug = suggest(cur.w);
      w.innerHTML = `<div class="modal spell"><h3>Check spelling</h3><p>${esc(cur.L.name)}</p>
        <div class="sp-context">${pre.length < cur.a ? '…' : ''}${esc(pre)}<mark>${esc(cur.w)}</mark>${esc(post)}${cur.b + 40 < t.length ? '…' : ''}</div>
        <div class="sp-line"><span>Change to</span><input class="mfield sp-to" spellcheck="false"></div>
        <div class="sp-sugs">${sug.length ? sug.map(s => `<button class="btn" data-s="${esc(s)}">${esc(s)}</button>`).join('') : '<em>No suggestions</em>'}</div>
        <div class="mbtns"><button class="btn" data-a="add" title="Known from now on in this project">Add word</button><button class="btn" data-a="skipall" title="Skip it everywhere until Riptide is opened again">Skip all</button><button class="btn" data-a="skip">Skip</button><button class="btn" data-a="all">Change all</button><button class="btn primary" data-a="one">Change</button></div></div>`;
      w.querySelector('.sp-to').value = sug[0] || cur.w; w.querySelector('.sp-to').focus(); w.querySelector('.sp-to').select();
    };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('sp-to')) w.querySelector('[data-a="one"]')?.click(); if (e.key === 'Escape') w.remove(); });
    w.addEventListener('click', e => {
      const s = e.target.closest('[data-s]'); if (s) { w.querySelector('.sp-to').value = s.dataset.s; return; }
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'close') return w.remove();
      const to = w.querySelector('.sp-to')?.value ?? '';
      if (a === 'skip') skipped.add(`${cur.L.id}:${cur.a}:${cur.w}`);
      else if (a === 'skipall') IGNORED.add(cur.w);
      else if (a === 'add') { addWord(cur.w); commit(); }
      else if (a === 'one') { if (to === cur.w) skipped.add(`${cur.L.id}:${cur.a}:${cur.w}`); else { change(cur.L, cur.a, cur.w, to); commit(); refresh(); } }
      else if (a === 'all') { const n = changeAll(cur.w, to); commit(); refresh(); status(`Changed ${n} ${cur.w} to ${to}`); }
      KNOWN.clear(); draw();
    });
  }
  COMMANDS.push({ group: 'Edit', label: 'Check spelling…', keys: [], run: open });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    check_spelling: async a => {
      await load(); const list = scan().map(x => ({ layer: x.L.id, name: x.L.name, word: x.w, at: x.a, suggestions: suggest(x.w, a?.suggestions ?? 5) }));
      return { ok: true, message: list.length ? `${list.length} word${list.length > 1 ? 's' : ''} not known on this page` : 'every word on this page is known', words: list, own_words: S.words || [] };
    },
    fix_spelling: async a => {
      await load(); a ||= {};
      if (a.add) { for (const x of [].concat(a.add)) addWord(x); commit(); return { ok: true, message: `added ${[].concat(a.add).join(', ')} to the project's words`, own_words: S.words }; }
      if (!a.word || a.to == null) throw new Error('Give word and to (or add, words to know from now on)');
      let n = 0;
      if (a.layer != null && !a.all) { const L = S.layers.find(x => String(x.id) === String(a.layer) || x.name === a.layer); if (!L) throw new Error(`No layer ${a.layer}`);
        const hit = words(L.p.text).find(x => x.w === a.word && (a.at == null || x.a === +a.at)); if (!hit) throw new Error(`${a.word} is not in ${L.name}`); n = change(L, hit.a, a.word, String(a.to)); }
      else n = changeAll(a.word, String(a.to));
      commit(); refresh(); KNOWN.clear(); return { ok: true, message: `changed ${n} ${a.word} to ${a.to}`, changed: n };
    } });
  return { load, ok, words, wrong, suggest, scan, ordinal, shown: () => shown };
})();
