// Footnotes: a small raised number after some words, and the note itself at the foot of the page, as in a book or a
// report. While editing a text (double-click), the ¹ button over the box puts a footnote at the cursor and asks for
// its words. The text then holds {note:id} where the number goes (shown as typed while editing, as fields are);
// everywhere else it shows the number, raised. Numbers run in reading order through the pages (frames), and each
// page gets its notes at its foot, under a short line, set smaller in the font of the words they belong to (a
// layer kept up to date by itself, locked so it is not moved by accident). Edit > Footnotes… lists every note to
// change its words, go to it, or delete it (its number goes too). Word files get them as Word's own footnotes, and a
// Word document's footnotes come in as these. Agents use footnote.
const Footnotes = (() => {
  Pages.SHARED.add('fnotes');
  const TOKEN = () => /\{note:([a-z0-9]{3,12})\}/g;
  const notes = () => (S.fnotes ||= {});
  const newId = () => { let id; do id = Math.random().toString(36).slice(2, 8); while (notes()[id]); return id; };
  const hasNote = L => L.type === 'text' && !L.p.fnArea && typeof L.p.text === 'string' && L.p.text.includes('{note:');
  const frameOf = L => { let g = L, n = 0; while (g && n++ < 64) { if (g.type === 'group' && g.p.frame && g.parent == null) return g; g = typeof groupOf === 'function' ? groupOf(g) : null; } return null; };

  // ----- numbers: each note's, in reading order (pages, then top to bottom, left to right, then along the words) -----
  let cache = null;
  function numbering() {
    if (cache && cache.layers === S.layers) return cache;
    const frames = Fields.frames(), texts = S.layers.filter(hasNote);
    const key = L => { const F = frameOf(L), i = F ? frames.indexOf(F) : -1, w = Math.abs(+L.p.wrapW || 0); return [i < 0 ? frames.length : i, (+L.p.y || 0), (+L.p.x || 0) - w / 2]; };
    texts.sort((a, b) => { const A = key(a), B = key(b); return A[0] - B[0] || (Math.abs(A[1] - B[1]) > 4 ? A[1] - B[1] : A[2] - B[2]); });
    const num = new Map(), where = new Map(); let n = 0;
    for (const L of texts) for (const m of L.p.text.matchAll(TOKEN())) if (!num.has(m[1])) { num.set(m[1], ++n); where.set(m[1], L); }
    cache = { layers: S.layers, num, where }; queueMicrotask(() => { cache = null; });
    return cache;
  }

  // ----- a text's state with its notes as raised numbers (after its fields are filled in) -----
  const apply0 = Fields.apply;
  Fields.apply = function (L, o, t) {
    o = apply0.call(this, L, o, t);
    if (L.type !== 'text' || L.p.fnArea || typeof o.text !== 'string' || !o.text.includes('{note:') || (typeof editingId !== 'undefined' && editingId === L.id)) return o;
    const N = numbering().num, src = o.text, shifts = [], ranges = [], ups = []; let out = '', at = 0;
    for (const m of src.matchAll(TOKEN())) { const v = String(N.get(m[1]) ?? '?'); out += src.slice(at, m.index);
      ranges.push({ a: out.length, b: out.length + v.length, kind: 'note', id: m[1] }); ups.push({ a: out.length, b: out.length + v.length, pos: 'sup' });
      shifts.push([m.index, m[0].length, v.length]); out += v; at = m.index + m[0].length; }
    out += src.slice(at);
    const map = (p, end) => { let d = 0; for (const [i, len, vl] of shifts) { if (p >= i + len) d += vl - len; else if (p > i) return i + d + (end ? vl : 0); else break; } return p + d; };
    const moved = (Array.isArray(o.marks) ? o.marks : []).map(k => ({ ...k, a: map(k.a, false), b: map(k.b, true) })).filter(k => k.b > k.a);
    // the numbers raised over whatever look their words have
    const per = Marks.letters(moved, out.length); for (const u of ups) for (let i = u.a; i < u.b; i++) per[i] = { ...(per[i] || {}), pos: 'sup' };
    const fields = (o._fields || []).map(f => ({ ...f, a: map(f.a, false), b: map(f.b, true) }));
    return { ...o, text: out, marks: Marks.stretches(per), _fields: [...fields, ...ranges].sort((x, y) => x.a - y.a) };
  };

  // ----- each page's notes at its foot -----
  let busy = false;
  function sync() {
    if (busy) return; busy = true; cache = null;
    try {
      const { num, where } = numbering(), byPage = new Map();
      for (const [id, n] of num) { const L = where.get(id), F = frameOf(L), k = F ? F.id : 'canvas'; if (!byPage.has(k)) byPage.set(k, { F, host: L, ids: [] }); byPage.get(k).ids.push([n, id]); }
      const made = S.layers.filter(L => L.p.fnArea != null), keep = new Set();
      for (const [k, { F, host, ids }] of byPage) {
        const box = F ? { l: F.p.x - Math.abs(F.p.w) / 2, t: F.p.y - Math.abs(F.p.h) / 2, w: Math.abs(F.p.w), h: Math.abs(F.p.h) } : { l: 0, t: 0, w: S.w, h: S.h };
        // the same left edge and width as the words they belong to, where those sit on the page
        const hw = Math.abs(+host.p.wrapW || 0), hl = hw ? host.p.x - hw / 2 : null, inside = hl != null && hl >= box.l && hl + hw <= box.l + box.w;
        const m = Math.max(24, Math.round(box.w * 0.1)), left = inside ? hl : box.l + m, width = inside ? hw : box.w - 2 * m, bottom = box.t + box.h - (inside ? Math.max(24, Math.min(m, box.t + box.h - (host.p.y || 0))) : m);
        const size = Math.max(9, Math.round((+host.p.size || 32) * 0.72)), lines = [], marks = []; let len = 0;
        for (const [n, id] of ids.sort((a, b) => a[0] - b[0])) { const s = `${n} ${String(notes()[id] ?? '').replace(/\s*\n\s*/g, ' ')}`; marks.push({ a: len, b: len + String(n).length, pos: 'sup' }); lines.push(s); len += s.length + 1; }
        let T = made.find(L => L.p.fnArea === k && L.type === 'text' && !keep.has(L)), R = made.find(L => L.p.fnArea === k && L.type === 'rect' && !keep.has(L));
        const p = { text: lines.join('\n'), marks, size, font: host.p.font || 'Inter', fill: host.p.fill || '#333333', weight: 400, italic: false, align: 'left', wrapW: Math.round(width), lineh: 125, x: Math.round(left + width / 2) };
        if (!T) { T = makeLayer('text', { ...p, y: bottom }, 'Footnotes'); T.p.fnArea = k; if (F) T.parent = F.id; }
        Object.assign(T.p, p); T.locked = true; keep.add(T);
        if (host.in != null) { T.in = Math.min(T.in ?? host.in, host.in); T.out = Math.max(T.out ?? host.out, host.out); }
        const h = bounds(T, 0).h; T.p.y = Math.round(bottom - h / 2);
        const rw = Math.min(160, Math.round(width / 3)), ry = Math.round(T.p.y - h / 2 - Math.max(8, size * 0.6));
        if (!R) { R = makeLayer('rect', { w: rw, h: 1, x: 0, y: 0, fill: '#9aa0a6', radius: 0 }, 'Footnote line'); R.p.fnArea = k; if (F) R.parent = F.id; }
        Object.assign(R.p, { w: rw, h: 1, x: Math.round(left + rw / 2), y: ry }); R.locked = true; keep.add(R);
        if (T.in != null) { R.in = T.in; R.out = T.out; }
      }
      // pages with no notes now, and second copies (two people at once), go
      const gone = new Set(made.filter(L => !keep.has(L)).map(L => L.id));
      if (gone.size) S.layers = S.layers.filter(L => !gone.has(L.id));
      // a page's own layers sit together with it in the list
      if ([...keep].some(L => !made.includes(L)) && typeof tidyGroups === 'function') tidyGroups();
      // notes no text points to any more
      for (const id of Object.keys(notes())) if (!num.has(id) && !S.layers.some(L => L.type === 'text' && String(L.p.text || '').includes(`{note:${id}}`)) && !(typeof Pages !== 'undefined' && Pages.list().some(P => P.data && (P.data.layers || []).some(L => String(L.p?.text || '').includes(`{note:${id}}`))))) delete notes()[id];
      cache = null;
    } finally { busy = false; }
  }
  const commit0 = window.commit;
  window.commit = function (...a) { try { sync(); } catch (e) { console.warn('footnotes', e); } return commit0.apply(this, a); };

  // ----- adding, changing, deleting -----
  function add(L, at, words) {
    if (L.type !== 'text') throw new Error(`"${L.name}" is not a text layer`);
    cache = null; const id = newId(), t = String(L.p.text), i = Math.max(0, Math.min(t.length, at)), tok = `{note:${id}}`;
    notes()[id] = String(words || '').trim() || 'Note';
    L.p.text = t.slice(0, i) + tok + t.slice(i); if (L.p.marks) L.p.marks = Marks.shift(L.p.marks, t, L.p.text);
    return id;
  }
  function remove(id) {
    for (const L of S.layers) if (L.type === 'text' && String(L.p.text || '').includes(`{note:${id}}`)) { const was = L.p.text; L.p.text = was.split(`{note:${id}}`).join(''); if (L.p.marks) { L.p.marks = Marks.shift(L.p.marks, was, L.p.text); if (!L.p.marks.length) delete L.p.marks; } }
    delete notes()[id]; cache = null;
  }
  const list = () => { const { num, where } = numbering(); return [...num].sort((a, b) => a[1] - b[1]).map(([id, n]) => ({ number: n, id, words: notes()[id] ?? '', layer: where.get(id) })); };

  // ----- in the edit bar -----
  function barItem(L, ta) {
    if (L.p.fnArea != null) return null;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = '¹'; b.title = 'Footnote at the cursor';
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', async e => { e.stopPropagation(); const z = Math.max(ta.selectionStart, ta.selectionEnd);
      const words = await UI.prompt('Footnote', '', 'Add'); ta.focus(); if (!words) return;
      const id = newId(); notes()[id] = words.trim(); ta.setRangeText(`{note:${id}}`, z, z, 'end'); ta.dispatchEvent(new Event('input')); ta.focus(); });
    return b;
  }
  (window.TEXT_BAR_ITEMS ||= []).push(barItem);

  // ----- the window -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const draw = () => { const ls = list();
      w.innerHTML = `<div class="modal fnotes"><h3>Footnotes</h3>
        ${ls.length ? `<ol class="fn-list">${ls.map(q => `<li data-id="${q.id}"><span class="fn-n">${q.number}</span><textarea class="mfield" rows="2" data-id="${q.id}">${esc(q.words)}</textarea><span class="fn-btns"><button class="btn" data-a="go" data-id="${q.id}">Go to</button><button class="btn" data-a="delete" data-id="${q.id}">Delete</button></span></li>`).join('')}</ol>`
          : '<p>No footnotes yet. While editing a text, put the cursor after a word and use ¹ over the box.</p>'}
        <div class="mbtns"><button class="btn primary" data-a="close">Done</button></div></div>`; };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('change', e => { const id = e.target.dataset.id; if (!id || e.target.tagName !== 'TEXTAREA') return; notes()[id] = e.target.value.trim() || 'Note'; commit(); refresh(); });
    w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'close') return w.remove();
      if (b.dataset.a === 'go') { const q = list().find(x => x.id === b.dataset.id); if (q?.layer) { setSelection([q.layer.id]); refresh(); } w.remove(); return; }
      if (b.dataset.a === 'delete') { remove(b.dataset.id); commit(); refresh(); draw(); } });
  }
  COMMANDS.push({ group: 'Edit', label: 'Footnotes…', keys: [], run: open });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    footnote: a => {
      a ||= {};
      const say = () => list().map(q => ({ number: q.number, words: q.words, layer: q.layer?.name }));
      const byNum = n => list().find(q => q.number === +n);
      if (a.delete != null) { const q = byNum(a.delete); if (!q) throw new Error(`No footnote ${a.delete}`); remove(q.id); commit(); refresh(); return { ok: true, message: `deleted footnote ${a.delete}`, notes: say() }; }
      if (a.number != null && a.words != null) { const q = byNum(a.number); if (!q) throw new Error(`No footnote ${a.number}`); notes()[q.id] = String(a.words).trim() || 'Note'; commit(); refresh(); return { ok: true, notes: say() }; }
      if (a.layer != null && a.words != null) {
        const L = S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer); if (!L || L.type !== 'text') throw new Error(`No text layer ${a.layer}`);
        let at = String(L.p.text).length;
        if (a.after != null) { const i = String(L.p.text).indexOf(String(a.after)); if (i < 0) throw new Error(`"${a.after}" is not in ${L.name}`); at = i + String(a.after).length; } else if (a.at != null) at = +a.at;
        const id = add(L, at, a.words); commit(); refresh(); return { ok: true, number: numbering().num.get(id), notes: say() };
      }
      return { ok: true, notes: say() };
    },
  });
  return { notes, list, add, remove, numbering, sync, open, TOKEN };
})();
