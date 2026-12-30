// Tracked changes: with Track changes on (Edit > Track changes, or the window Edit > Changes…), what anyone adds to a
// text is kept as an insertion and what they take out as a deletion, each with who and when, as in a word
// processor's review. Show changes draws added words underlined and taken out words struck through, in a colour for
// each person, on the canvas and in pictures and PDFs; with it off the text reads as it now stands. Each change is
// accepted (kept as it is) or rejected (put back as it was), one at a time, for one text or for all. Word documents
// carry them both ways as Word's own tracked changes, with their writers and times, and a document that tracks in
// Word opens tracking here. Names are the same as on comments. Agents use track_changes.
const Changes = (() => {
  const st = () => (S.track ||= { on: false, show: true });
  const KEY = 'riptide.commentName';
  const who = () => localStorage.getItem(KEY) || 'You';
  const COLS = ['#c62828', '#1565c0', '#2e7d32', '#6a1b9a', '#d35400', '#00838f', '#ad1457'];
  const colour = name => { let h = 7; for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) | 0; return COLS[Math.abs(h) % COLS.length]; };
  let nid = 0; const newId = () => 'c' + Date.now().toString(36) + (nid++).toString(36);
  const texts = () => S.layers.filter(L => L.type === 'text' && L.p.fnArea == null);
  const recs = L => Array.isArray(L.p.tc) ? L.p.tc : [];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v | 0));

  // ----- what changed: whole words, spaces and marks as the pieces, so a word swapped reads as one word for another -----
  const TOK = /[\p{L}\p{N}_'\u2019]+|\s+|[^\p{L}\p{N}_\s]/gu;
  function diff(a, b) {
    if (a === b) return [[0, a]];
    let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let s = 0; while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    // the shared start and end go back to a word's edge, so a changed word is changed whole
    const edge = /[\p{L}\p{N}_'\u2019]/u;
    while (p > 0 && edge.test(a[p - 1]) && (edge.test(a[p] || '') || edge.test(b[p] || ''))) p--;
    while (s > 0 && edge.test(a[a.length - s]) && (edge.test(a[a.length - s - 1] || '') || edge.test(b[b.length - s - 1] || '')) && a.length - s > p && b.length - s > p) s--;
    const A = a.slice(p, a.length - s).match(TOK) || [], B = b.slice(p, b.length - s).match(TOK) || [], out = [];
    if (p) out.push([0, a.slice(0, p)]);
    for (const q of tokens(A, B)) { const last = out[out.length - 1]; if (last && last[0] === q[0]) last[1] += q[1]; else out.push(q); }
    if (s) { const last = out[out.length - 1]; if (last && last[0] === 0) last[1] += a.slice(a.length - s); else out.push([0, a.slice(a.length - s)]); }
    return out;
  }
  // the shortest way from one list of pieces to the other (taking out, then adding, where both happen)
  function tokens(A, B) {
    const N = A.length, M = B.length, MAX = N + M, cap = 1200;
    if (!N || !M || MAX > 30000) return [...(N ? [[-1, A.join('')]] : []), ...(M ? [[1, B.join('')]] : [])];
    const trace = []; let V = new Map([[1, 0]]), D = -1;
    outer: for (let d = 0; d <= Math.min(MAX, cap); d++) {
      const W = new Map();
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && (V.get(k - 1) ?? -1) < (V.get(k + 1) ?? -1)) ? (V.get(k + 1) ?? 0) : (V.get(k - 1) ?? 0) + 1, y = x - k;
        while (x < N && y < M && A[x] === B[y]) { x++; y++; }
        W.set(k, x); if (x >= N && y >= M) { trace.push(W); D = d; break outer; }
      }
      trace.push(W); V = W;
    }
    if (D < 0) return [[-1, A.join('')], [1, B.join('')]];
    const ops = []; let x = N, y = M;
    for (let d = D; d > 0; d--) {
      const Vp = trace[d - 1], k = x - y, down = k === -d || (k !== d && (Vp.get(k - 1) ?? -1) < (Vp.get(k + 1) ?? -1)), pk = down ? k + 1 : k - 1, px = Vp.get(pk) ?? 0, py = px - pk;
      while (x > px + (down ? 0 : 1) && y > py + (down ? 1 : 0)) { ops.push([0, A[x - 1]]); x--; y--; }
      if (down) { ops.push([1, B[y - 1]]); y--; } else { ops.push([-1, A[x - 1]]); x--; }
    }
    while (x > 0 && y > 0) { ops.push([0, A[x - 1]]); x--; y--; }
    ops.reverse();
    // where words are taken out and added together, the taken-out words come first, as they are read
    const out = []; let i = 0;
    while (i < ops.length) { if (ops[i][0] === 0) { out.push([0, ops[i][1]]); i++; continue; }
      let del = '', add = ''; while (i < ops.length && ops[i][0] !== 0) { if (ops[i][0] < 0) del += ops[i][1]; else add += ops[i][1]; i++; }
      if (del) out.push([-1, del]); if (add) out.push([1, add]); }
    return out;
  }

  // ----- the changes follow a text as it is edited, and with Track changes on new ones are kept -----
  function follow(L, track) {
    const was = String(L.p.tcSeen ?? L.p.text), now = String(L.p.text);
    if (was === now) return false;
    const n = was.length, own = new Array(n).fill(null), info = new Map(), gaps = new Map();
    for (const r of recs(L)) {
      if (r.k === 'ins') { info.set(r.id, r); for (let i = clamp(r.a, 0, n); i < clamp(r.b, 0, n); i++) own[i] = r.id; }
      else if (r.k === 'del') { const g = clamp(r.at, 0, n); if (!gaps.has(g)) gaps.set(g, []); gaps.get(g).push(r); }
    }
    const me = who(), when = Date.now(), mine = track ? { id: newId(), k: 'ins', who: me, when } : null;
    const outOwn = [], outDel = []; let i = 0, cur = null;
    const gap = g => { const gs = gaps.get(g); if (!gs) return; for (const r of gs) outDel.push({ ...r, at: outOwn.length }); gaps.delete(g); cur = null; };
    for (const [op, s] of diff(was, now)) {
      if (op === 0) { for (let k = 0; k < s.length; k++) { gap(i); outOwn.push(own[i]); i++; } cur = null; }
      else if (op < 0) for (let k = 0; k < s.length; k++) { gap(i);
        // words someone added and then took out again are simply gone; anyone else's become a deletion
        if (own[i] == null && track) { if (!cur) { cur = { id: newId(), k: 'del', at: outOwn.length, text: '', who: me, when }; outDel.push(cur); } cur.text += was[i]; }
        i++; }
      else { for (let k = 0; k < s.length; k++) outOwn.push(mine ? mine.id : null); cur = null; }
    }
    gap(n); for (const [, gs] of gaps) for (const r of gs) outDel.push({ ...r, at: outOwn.length });
    // back to stretches: each run of added letters, joined to the one beside it when the same person added both
    const ins = [], used = new Set();
    for (let a = 0; a < outOwn.length;) { const id = outOwn[a]; let b = a + 1; while (b < outOwn.length && outOwn[b] === id) b++;
      if (id) { const r = id === mine?.id ? mine : info.get(id), last = ins[ins.length - 1];
        if (last && last.b === a && last.who === r.who) { last.b = b; last.when = Math.max(last.when || 0, r.when || 0); }
        else { const nid2 = used.has(id) ? newId() : id; used.add(nid2); ins.push({ id: nid2, k: 'ins', a, b, who: r.who, when: r.when }); } }
      a = b; }
    const dels = [];
    for (const d of outDel) { if (!d.text) continue; const last = dels[dels.length - 1]; if (last && last.at === d.at && last.who === d.who) { last.text += d.text; last.when = Math.max(last.when || 0, d.when || 0); } else dels.push({ ...d }); }
    const all = [...ins, ...dels].sort((x, y) => (x.a ?? x.at) - (y.a ?? y.at) || (x.k === 'del' ? -1 : 1));
    if (all.length) L.p.tc = all; else delete L.p.tc;
    L.p.tcSeen = now;
    return true;
  }
  // before each step of history is kept: every text's changes brought up to date
  function sweep() {
    const on = st().on; let ch = false;
    for (const L of texts()) {
      if (L.keys?.text?.length) continue;
      if (!on && !recs(L).length) { if (L.p.tcSeen != null) delete L.p.tcSeen; continue; }
      // a text made while tracking: all of it is new
      if (L.p.tcSeen == null) { if (on && st().since != null && !st().had?.includes(L.id) && String(L.p.text).length) { L.p.tc = [{ id: newId(), k: 'ins', a: 0, b: String(L.p.text).length, who: who(), when: Date.now() }]; ch = true; } L.p.tcSeen = String(L.p.text); continue; }
      if (String(L.p.tcSeen) !== String(L.p.text)) ch = follow(L, on) || ch;
    }
    return ch;
  }
  const commit0 = window.commit;
  window.commit = function (...a) { let ch = false; try { ch = sweep(); } catch (e) { console.warn('changes', e); } if (ch) { try { WRAPS.clear(); render(); } catch (e) { } } return commit0.apply(this, a); };
  // layers that came in from a file while tracking: the file's words, not new ones
  function adopt(ls) { const s = st(); if (!s.on) return; s.had = [...new Set([...(s.had || []), ...ls.filter(L => L.type === 'text').map(L => L.id)])]; for (const L of ls) if (L.type === 'text' && L.p.tcSeen == null) L.p.tcSeen = String(L.p.text); }
  function setOn(v) {
    const s = st(); s.on = !!v;
    if (s.on) { s.since = Date.now(); s.had = texts().map(L => L.id); for (const L of texts()) if (L.p.tcSeen == null) L.p.tcSeen = String(L.p.text); }
    else { delete s.since; delete s.had; }
  }

  // ----- shown: added words underlined, taken out words struck through, in each person's colour -----
  function shown(L, o, plain) {
    const t = o.text, ds = recs(L).filter(r => r.k === 'del').sort((a, b) => a.at - b.at), shifts = []; let out = '', at = 0;
    const extra = [];
    for (const d of ds) { const q = clamp(d.at, 0, t.length); out += t.slice(at, q); extra.push({ a: out.length, b: out.length + d.text.length, ...(plain ? {} : { strike: true, fill: colour(d.who) }), tcK: 'del', tcId: d.id, tcWho: d.who, tcWhen: d.when });
      shifts.push([q, d.text.length]); out += d.text; at = q; }
    out += t.slice(at);
    const mapA = p => p + shifts.reduce((s, [q, n]) => s + (q <= p ? n : 0), 0), mapB = p => p + shifts.reduce((s, [q, n]) => s + (q < p ? n : 0), 0);
    const moved = (Array.isArray(o.marks) ? o.marks : []).map(m => ({ ...m, a: mapA(m.a), b: mapB(m.b) })).filter(m => m.b > m.a);
    for (const r of recs(L)) if (r.k === 'ins') { const a = mapA(clamp(r.a, 0, t.length)), b = mapB(clamp(r.b, 0, t.length)); if (b > a) extra.push({ a, b, ...(plain ? {} : { underline: true, fill: colour(r.who) }), tcK: 'ins', tcId: r.id, tcWho: r.who, tcWhen: r.when }); }
    return { ...o, text: out, marks: [...moved, ...extra] };
  }
  let word = false;   // the Word writer's own reading: the changes there, without their look
  const apply0 = Fields.apply;
  Fields.apply = function (L, o, t) {
    if (L.type === 'text' && recs(L).length && (st().show || word) && typeof o.text === 'string' && o.text === String(L.p.text) && !(typeof editingId !== 'undefined' && editingId === L.id)) o = shown(L, o, word);
    return apply0.call(this, L, o, t);
  };
  // the changes in a text's state as shown, with where they fall (for the Word writer)
  const ranges = o => (Array.isArray(o?.marks) ? o.marks : []).filter(m => m.tcK).map(m => ({ a: m.a, b: m.b, k: m.tcK, id: m.tcId, who: m.tcWho, when: m.tcWhen }));
  const inWord = f => { word = true; try { return f(); } finally { word = false; } };

  // ----- keep or put back -----
  function edit(L, now) { const was = String(L.p.text); if (L.p.marks?.length) L.p.marks = Marks.shift(L.p.marks, was, now); L.p.text = now; L.p.tcSeen = now; }
  function accept(L, id) { const r = recs(L).find(q => q.id === id); if (!r) return false; L.p.tc = recs(L).filter(q => q !== r); if (!L.p.tc.length) delete L.p.tc; L.p.tcSeen = String(L.p.text); return true; }
  function reject(L, id) {
    const all = recs(L), r = all.find(q => q.id === id); if (!r) return false;
    const t = String(L.p.text), rest = all.filter(q => q !== r);
    if (r.k === 'ins') { const a = clamp(r.a, 0, t.length), b = clamp(r.b, a, t.length), n = b - a, back = v => v >= b ? v - n : v > a ? a : v;
      for (const q of rest) { if (q.k === 'ins') { q.a = back(q.a); q.b = back(q.b); } else q.at = back(q.at); }
      edit(L, t.slice(0, a) + t.slice(b)); }
    else { const at = clamp(r.at, 0, t.length), n = r.text.length, later = all.indexOf(r);
      for (const q of rest) { if (q.k === 'ins') { if (q.a >= at) q.a += n; if (q.b > at) q.b += n; } else if (q.at > at || (q.at === at && all.indexOf(q) > later)) q.at += n; }
      // the words put back as plain words; another deletion where they went now follows them
      edit(L, t.slice(0, at) + r.text + t.slice(at)); }
    const left = rest.filter(q => q.k !== 'ins' || q.b > q.a); if (left.length) L.p.tc = left; else delete L.p.tc;
    return true;
  }
  function every(fn, only) { let n = 0; for (const L of only ? [only] : texts()) { let guard = 500; while (recs(L).length && guard--) { const r = recs(L)[recs(L).length - 1]; if (!fn(L, r.id)) break; n++; } } return n; }
  const done = () => { WRAPS.clear(); commit(); refresh(); };

  // ----- every change, in reading order -----
  function list() {
    const out = [];
    for (const L of texts()) for (const r of recs(L)) out.push({ L, r, words: r.k === 'ins' ? String(L.p.text).slice(r.a, r.b) : r.text });
    return out;
  }
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const when = ms => { try { return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
  const short = s => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > 60 ? s.slice(0, 58) + '…' : s || '(a space)'; };
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const draw = () => { const ls = list(), s = st();
      w.innerHTML = `<div class="modal tchanges"><h3>Changes</h3>
        <div class="tc-set"><label><input type="checkbox" data-s="on" ${s.on ? 'checked' : ''}> Track changes</label><label><input type="checkbox" data-s="show" ${s.show !== false ? 'checked' : ''}> Show changes</label>
          <label class="tc-name"><span>Your name</span><input class="mfield" data-s="name" value="${esc(localStorage.getItem(KEY) || '')}" placeholder="You"></label></div>
        ${ls.length ? `<ol class="tc-list">${ls.map(({ L, r, words }) => `<li><span class="tc-dot" style="background:${colour(r.who)}"></span><span class="tc-what"><b>${r.k === 'ins' ? 'Added' : 'Took out'}</b> <span class="${r.k === 'ins' ? 'tc-ins' : 'tc-del'}">${esc(short(words))}</span><small>${esc(r.who || 'Someone')}, ${esc(when(r.when))}, in ${esc(L.name)}</small></span><span class="tc-btns"><button class="btn" data-a="go" data-l="${L.id}">Go to</button><button class="btn" data-a="yes" data-l="${L.id}" data-id="${r.id}">Accept</button><button class="btn" data-a="no" data-l="${L.id}" data-id="${r.id}">Reject</button></span></li>`).join('')}</ol>`
          : `<p class="tc-none">${s.on ? 'No changes yet. What is added to or taken out of a text from now on is kept here.' : 'No changes. Turn on Track changes to keep what is added and taken out, with who did it.'}</p>`}
        <div class="mbtns">${ls.length ? '<button class="btn" data-a="yesall">Accept all</button><button class="btn" data-a="noall">Reject all</button>' : ''}<button class="btn primary" data-a="close">Done</button></div></div>`; };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('change', e => { const k = e.target.dataset.s; if (!k) return;
      if (k === 'on') setOn(e.target.checked); else if (k === 'show') st().show = e.target.checked;
      else if (k === 'name') { const v = e.target.value.trim(); if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); return; }
      done(); draw(); });
    w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, L = S.layers.find(l => String(l.id) === b.dataset.l);
      if (a === 'close') return w.remove();
      if (a === 'go') { if (L) { setSelection([L.id]); refresh(); } w.remove(); return; }
      if (a === 'yes' && L) accept(L, b.dataset.id); if (a === 'no' && L) reject(L, b.dataset.id);
      if (a === 'yesall') every(accept); if (a === 'noall') every(reject);
      done(); draw(); });
  }
  COMMANDS.push({ group: 'Edit', label: 'Changes…', keys: [], run: open });
  COMMANDS.push({ group: 'Edit', label: 'Track changes', keys: [], get check() { return !!st().on; }, run: () => { setOn(!st().on); done(); status(st().on ? `Tracking changes as ${who()}` : 'Not tracking changes'); } });
  (window.LAYER_MENU ||= []).push(L => L.type === 'text' && recs(L).length ? [{ label: `Changes (${recs(L).length})`, sub: [
    { label: 'Accept all in this text', act: () => { every(accept, L); done(); } }, { label: 'Reject all in this text', act: () => { every(reject, L); done(); } }, '-', { label: 'Changes…', act: open }] }] : []);

  // ----- Word's own tracked changes -----
  const day = ms => new Date(ms || Date.now()).toISOString().replace(/\.\d+Z$/, 'Z');
  function fromWord(list) {   // [{k, a, b} or {k, at, text}, with who and when], from a read paragraph
    const out = [];
    for (const r of list) { const last = out[out.length - 1];
      if (r.k === 'ins' && last?.k === 'ins' && last.b === r.a && last.who === r.who) { last.b = r.b; continue; }
      if (r.k === 'del' && last?.k === 'del' && last.at === r.at && last.who === r.who) { last.text += r.text; continue; }
      out.push({ id: newId(), ...r }); }
    return out;
  }

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    track_changes: a => {
      a ||= {}; const s = st();
      if (a.name != null) { if (String(a.name).trim()) localStorage.setItem(KEY, String(a.name).trim()); else localStorage.removeItem(KEY); }
      if (a.on != null) setOn(!!a.on); if (a.show != null) s.show = !!a.show;
      const L = a.layer != null ? S.layers.find(l => l.type === 'text' && (String(l.id) === String(a.layer) || l.name === a.layer)) : null;
      if (a.layer != null && !L) throw new Error(`No text layer ${JSON.stringify(a.layer)}`);
      const find = id => { for (const T of texts()) if (recs(T).some(r => r.id === id)) return T; return null; };
      let n = 0;
      for (const [k, fn] of [['accept', accept], ['reject', reject]]) { const v = a[k]; if (v == null) continue;
        if (v === 'all' || v === true) n += every(fn, L); else for (const id of [].concat(v)) { const T = find(String(id)); if (!T) throw new Error(`No change ${id}`); if (fn(T, String(id))) n++; } }
      done();
      return { ok: true, tracking: !!s.on, showing: s.show !== false, name: who(), ...(n ? { done: n } : {}),
        changes: list().filter(q => !L || q.L === L).map(({ L: T, r, words }) => ({ id: r.id, kind: r.k === 'ins' ? 'added' : 'took out', words, who: r.who, when: day(r.when), layer: T.name })) };
    },
  });
  return { st, setOn, adopt, follow, sweep, accept, reject, list, open, ranges, inWord, fromWord, day, diff, colour, who };
})();
