// Fields in text: words that fill themselves in. A text layer with {page} in it shows the number of the page (frame) it
// sits on, counted in reading order as the PDF and slide exports count them; {pages} how many pages there are; {page
// name} its page's name; {timecode} the time at the playhead as hours, minutes, seconds and frames, for a burnt-in
// timecode; {frame} the frame number; {date} today's date; {project} the project's name. One master or a footer copied
// onto every page numbers itself on each. While the words are being edited the fields show as typed. Styled words keep
// their looks around a field, slide decks get live slide numbers and dates, and Word documents live page numbers, page
// counts and dates, both ways. Insert a field from the {} button over the edit box. Agents use text_field.
const Fields = (() => {
  const LIST = [['page', 'Page number'], ['pages', 'Page count'], ['page name', 'Page name'], ['timecode', 'Timecode'], ['frame', 'Frame number'], ['date', 'Date'], ['project', 'Project name']];
  const KINDS = LIST.map(f => f[0]);
  // {page} but not inside a spreadsheet fill's {{Column}}
  const RE = () => new RegExp(`(?<!\\{)\\{(${[...KINDS].sort((a, b) => b.length - a.length).join('|')})\\}(?!\\})`, 'gi');
  const has = s => typeof s === 'string' && s.includes('{') && RE().test(s);

  // ----- what each one says -----
  // the pages: frames on the canvas, in reading order (rows top to bottom, each left to right)
  function frames() {
    const F = S.layers.filter(L => L.type === 'group' && L.p.frame && L.parent == null && !L.hidden);
    const box = L => [(+L.p.x || 0) - Math.abs(+L.p.w || 0) / 2, (+L.p.y || 0) - Math.abs(+L.p.h || 0) / 2];
    return F.map(L => ({ L, xy: box(L) })).sort((a, b) => Math.abs(a.xy[1] - b.xy[1]) > 40 ? a.xy[1] - b.xy[1] : a.xy[0] - b.xy[0]).map(q => q.L);
  }
  function pageOf(L) {
    let g = L, n = 0; while (g && n++ < 64) { if (g.type === 'group' && g.p.frame && g.parent == null) return g; g = typeof groupOf === 'function' ? groupOf(g) : null; }
    return null;
  }
  const fps = () => Math.max(1, Math.round(typeof RFPS !== 'undefined' && +RFPS > 0 ? +RFPS : 30));
  const two = n => String(n).padStart(2, '0');
  function timecode(t) { const r = fps(), f = Math.max(0, Math.round(t * r)), s = Math.floor(f / r); return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}:${two(f % r)}`; }
  const dateText = () => new Date().toLocaleDateString(navigator.language || 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  function value(kind, L, t, ctx) {
    if (kind === 'timecode') return timecode(t);
    if (kind === 'frame') return String(Math.max(0, Math.round(t * fps())));
    if (kind === 'date') return dateText();
    if (kind === 'project') return typeof projectName !== 'undefined' ? projectName : 'Untitled';
    // pages: the frames when the layer is on one, otherwise the project's own pages
    ctx.pages ||= frames(); const P = pageOf(L), i = P ? ctx.pages.indexOf(P) : -1;
    const PL = typeof Pages !== 'undefined' ? Pages.list() : [{ name: 'Page 1' }], pi = typeof Pages !== 'undefined' ? Math.max(0, PL.indexOf(Pages.current())) : 0;
    if (kind === 'page') return String(i >= 0 ? i + 1 : pi + 1);
    if (kind === 'pages') return String(i >= 0 ? ctx.pages.length : PL.length);
    if (kind === 'page name') return i >= 0 ? (P.name || `Page ${i + 1}`) : (PL[pi]?.name || 'Page 1');
    return '';
  }

  // ----- a layer's state with its fields filled in: the words, styled words moved to fit, and where each field sits -----
  function apply(L, o, t) {
    if (L.type !== 'text' || !has(o.text) || (typeof editingId !== 'undefined' && editingId === L.id)) return o;
    const src = o.text, re = RE(), ctx = {}, shifts = [], ranges = []; let out = '', at = 0, m;
    while ((m = re.exec(src))) { const kind = m[1].toLowerCase(), v = value(kind, L, t, ctx); out += src.slice(at, m.index);
      ranges.push({ a: out.length, b: out.length + v.length, kind }); shifts.push([m.index, m[0].length, v.length]); out += v; at = m.index + m[0].length; }
    out += src.slice(at);
    // a position in the typed words, in the words shown (one inside a field goes to its start, or its end)
    const map = (p, end) => { let d = 0; for (const [i, len, vl] of shifts) { if (p >= i + len) d += vl - len; else if (p > i) return i + d + (end ? vl : 0); else break; } return p + d; };
    const marks = Array.isArray(o.marks) ? o.marks.map(k => ({ ...k, a: map(k.a, false), b: map(k.b, true) })).filter(k => k.b > k.a) : o.marks;
    return { ...o, text: out, marks, _fields: ranges };
  }
  const ranges = o => Array.isArray(o?._fields) ? o._fields : [];
  // cut a run of letters start..start+len (pieces from the styled words) where fields start and end; each piece says
  // which field it is, if it is one
  function cut(o, start, len, segs) {
    const fs = ranges(o).filter(f => f.b > start && f.a < start + len); if (!fs.length) return segs;
    const out = [];
    for (const g of segs) { const pts = new Set([g.a, g.b]); for (const f of fs) for (const v of [f.a - start, f.b - start]) if (v > g.a && v < g.b) pts.add(v);
      const xs = [...pts].sort((x, y) => x - y);
      for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i], b = xs[i + 1], f = fs.find(q => q.a - start === a && q.b - start === b); out.push({ ...g, a, b, field: f?.kind || null }); } }
    return out;
  }

  // ----- the {} button over the edit box -----
  function barItem(L, ta) {
    const wrap = document.createElement('span'); wrap.className = 'textbar-fields';
    wrap.innerHTML = `<button type="button" data-f="open" title="Put in a field: page number, page count, timecode, date…">{ }</button><span class="textbar-menu" hidden>${LIST.map(([k, label]) => `<button type="button" data-f="${k}" title="{${k}}">${label}</button>`).join('')}</span>`;
    const menu = wrap.querySelector('.textbar-menu');
    wrap.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
    wrap.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
      if (b.dataset.f === 'open') { menu.hidden = !menu.hidden; return; }
      const a = Math.min(ta.selectionStart, ta.selectionEnd), z = Math.max(ta.selectionStart, ta.selectionEnd);
      ta.setRangeText(`{${b.dataset.f}}`, a, z, 'end'); menu.hidden = true; ta.dispatchEvent(new Event('input')); ta.focus(); });
    return wrap;
  }
  (window.TEXT_BAR_ITEMS ||= []).push(barItem);

  // ----- for an agent -----
  function insert(L, kind, at) {
    if (L.type !== 'text') throw new Error(`"${L.name}" is not a text layer`);
    const k = String(kind || '').toLowerCase().replace(/^\{|\}$/g, '').trim(); if (!KINDS.includes(k)) throw new Error(`no field called ${kind}: use ${KINDS.join(', ')}`);
    const s = String(L.p.text ?? ''), i = at == null || at === '' || +at < 0 ? s.length : Math.min(s.length, Math.round(+at));
    setProp(L, 'text', s.slice(0, i) + `{${k}}` + s.slice(i));
    return i;
  }
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    text_field: a => {
      const list = LIST.map(([k, label]) => ({ field: `{${k}}`, means: label }));
      if (a?.layer == null) return { ok: true, fields: list };
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (a.field) { const i = insert(L, a.field, a.at); commit(); refresh(); const o = state(L, time); return { ok: true, layer: L.id, put_at: i, text: L.p.text, shows: o.text }; }
      const o = state(L, time); return { ok: true, layer: L.id, text: L.p.text, shows: o.text, fields: ranges(o).map(f => ({ field: `{${f.kind}}`, shows: o.text.slice(f.a, f.b) })), all: list };
    },
  });
  return { LIST, KINDS, has, apply, ranges, cut, value, timecode, frames, pageOf, insert };
})();
