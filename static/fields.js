// Fields in text: words that fill themselves in. A text layer with {page} in it shows the number of the page (frame) it
// sits on, counted in reading order as the PDF and slide exports count them; {pages} how many pages there are; {page
// name} its page's name; {timecode} the time at the playhead as hours, minutes, seconds and frames, for a burnt-in
// timecode; {frame} the frame number; {date} today's date; {project} the project's name; {contents} a table of
// contents: each heading on the pages (a text in a style named Heading, Title, Chapter or Section, or with In contents
// on), in reading order, a tab and its page number, a level 2 heading or lower set in. One master or a footer copied
// onto every page numbers itself on each. While the words are being edited the fields show as typed. Styled words keep
// their looks around a field, slide decks get live slide numbers and dates, and Word documents live page numbers, page
// counts and dates, both ways. Insert a field from the {} button over the edit box. Agents use text_field.
const Fields = (() => {
  const LIST = [['count', 'Numbered caption (Figure 1, Table 2…)'], ['page of', 'Page of… (a cross-reference)'], ['number of', 'Number of… (a caption elsewhere)'], ['words of', 'Words of… (a heading elsewhere)'], ['page', 'Page number'], ['pages', 'Page count'], ['page name', 'Page name'], ['contents', 'Table of contents'], ['timecode', 'Timecode'], ['frame', 'Frame number'], ['date', 'Date'], ['project', 'Project name']];
  const KINDS = LIST.map(f => f[0]);
  // {page} but not inside a spreadsheet fill's {{Column}}
  // some take what they are about after a colon: {count:Figure}, {page of:Method}
  const RE = () => new RegExp(`(?<!\\{)\\{(${[...KINDS].sort((a, b) => b.length - a.length).join('|')})(?::([^{}]{1,80}))?\\}(?!\\})`, 'gi');
  const ARGS = { count: ['What is numbered (Figure, Table, Photo…)', 'Figure'], 'page of': ['The layer or heading it points to', ''], 'number of': ['The layer whose caption number it shows', ''], 'words of': ['The layer or heading whose words it shows', ''] };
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
  function timecode(t) { if (typeof Rates !== 'undefined') return Rates.tc(t, typeof RFPS !== 'undefined' && +RFPS > 0 ? +RFPS : FPS); const r = fps(), f = Math.max(0, Math.round(t * r)), s = Math.floor(f / r); return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}:${two(f % r)}`; }
  const dateText = () => new Date().toLocaleDateString(navigator.language || 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  function value(kind, L, t, ctx, arg = null, nth = {}) {
    if (kind === 'count') { const k = String(arg || 'Figure').toLowerCase(), i = nth[k] = (nth[k] || 0) + 1; return String((counts().before.get(L.id)?.get(k) || 0) + i); }
    if (kind === 'page of' || kind === 'number of' || kind === 'words of') { const T = target(arg, L); if (!T) return '?';
      if (kind === 'page of') { ctx.pages ||= frames(); const P = pageOf(T), i = P ? ctx.pages.indexOf(P) : -1; return i >= 0 ? String(i + 1) : '1'; }
      if (kind === 'number of') { const m = new RegExp(RE().source, 'i').exec(String(T.p.text || '')); if (!m || m[1].toLowerCase() !== 'count') return '?'; return String((counts().before.get(T.id)?.get(String(m[2] || 'Figure').trim().toLowerCase()) || 0) + 1); }
      return String(T.p.text || '').replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim(); }
    // kinds other parts add (window.FIELD_VALUES, by kind), such as {notes} from footnotes.js
    if (window.FIELD_VALUES?.[kind]) return String(window.FIELD_VALUES[kind](L, t, ctx) ?? '');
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
    if (kind === 'contents') return contents(ctx, L);
    return '';
  }
  // ----- numbered captions and what points at them -----
  // every text in reading order: pages, then top to bottom and left to right on each, then the words on no page
  function reading() {
    const P = frames(), texts = S.layers.filter(L => L.type === 'text' && !L.hidden);
    const key = L => { const F = pageOf(L), i = F ? P.indexOf(F) : -1, w = Math.abs(+L.p.wrapW || 0); return [i < 0 ? P.length : i, +L.p.y || 0, (+L.p.x || 0) - w / 2]; };
    return texts.sort((a, b) => { const A = key(a), B = key(b); return A[0] - B[0] || (Math.abs(A[1] - B[1]) > 4 ? A[1] - B[1] : A[2] - B[2]); });
  }
  // how many of each kind of caption come before each text (worked out once for all the texts drawn together)
  let counted = null;
  function counts() {
    if (counted && counted.layers === S.layers) return counted;
    const before = new Map(), run = new Map(), re = new RegExp(`(?<!\\{)\\{count(?::([^{}]{1,80}))?\\}(?!\\})`, 'gi');
    for (const L of reading()) { before.set(L.id, new Map(run)); for (const m of String(L.p.text || '').matchAll(re)) { const k = String(m[1] || 'Figure').trim().toLowerCase(); run.set(k, (run.get(k) || 0) + 1); } }
    counted = { layers: S.layers, before }; queueMicrotask(() => { counted = null; }); return counted;
  }
  // what a cross-reference points to: a layer by its name, or else a text whose words start that way
  function target(name, self) {
    const n = String(name || '').trim().toLowerCase(); if (!n) return null;
    const words = L => String(L.p.text || '').replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    return S.layers.find(L => L !== self && String(L.name || '').toLowerCase() === n) || S.layers.find(L => L !== self && L.type === 'text' && words(L).startsWith(n)) || null;
  }

  // ----- a table of contents: the headings on the pages, in reading order, each with its page number -----
  const HEAD = /^(h(\d)|heading\s*(\d)?|title|chapter|section)\b/i;
  const levelOf = L => { const m = HEAD.exec(String(L.p.tstyle || '')); return m ? Math.max(1, +(m[2] || m[3] || 1)) : 1; };
  const isHeading = L => L.type === 'text' && (L.p.toc === true || HEAD.test(String(L.p.tstyle || '')));
  function contents(ctx, self) {
    const pages = ctx.pages, out = [];
    pages.forEach((P, n) => {
      const hs = S.layers.filter(L => L !== self && isHeading(L) && !L.hidden && pageOf(L) === P && !L.pp);
      hs.sort((a, b) => { const ba = bounds(a, 0), bb = bounds(b, 0), ya = state(a, 0).y - ba.h / 2, yb = state(b, 0).y - bb.h / 2; return Math.abs(ya - yb) > 4 ? ya - yb : state(a, 0).x - state(b, 0).x; });
      for (const H of hs) { const words = String(H.p.text || '').replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim(); if (words) out.push(`${'    '.repeat(levelOf(H) - 1)}${words}\t${n + 1}`); }
    });
    return out.length ? out.join('\n') : 'No headings yet: give text a style named Heading, or turn on In contents';
  }

  // ----- a layer's state with its fields filled in: the words, styled words moved to fit, and where each field sits -----
  function apply(L, o, t) {
    if (L.type !== 'text' || !has(o.text) || (typeof editingId !== 'undefined' && editingId === L.id)) return o;
    const src = o.text, re = RE(), ctx = {}, shifts = [], ranges = []; let out = '', at = 0, m;
    let nth = {};
    while ((m = re.exec(src))) { const kind = m[1].toLowerCase(), arg = m[2] != null ? m[2].trim() : null, v = value(kind, L, t, ctx, arg, nth); out += src.slice(at, m.index);
      ranges.push({ a: out.length, b: out.length + v.length, kind, ...(arg != null ? { arg } : {}) }); shifts.push([m.index, m[0].length, v.length]); out += v; at = m.index + m[0].length; }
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
      const k = b.dataset.f, put = v => { ta.setRangeText(v, a, z, 'end'); menu.hidden = true; ta.dispatchEvent(new Event('input')); ta.focus(); };
      if (ARGS[k]) { menu.hidden = true; UI.prompt(ARGS[k][0], ARGS[k][1], 'Put in').then(v => { ta.focus(); ta.setSelectionRange(a, z); if (v != null && String(v).trim()) put(`{${k}:${String(v).trim().replace(/[{}]/g, '')}}`); }); return; }
      put(`{${k}}`); });
    return wrap;
  }
  (window.TEXT_BAR_ITEMS ||= []).push(barItem);

  // ----- for an agent -----
  function insert(L, kind, at) {
    if (L.type !== 'text') throw new Error(`"${L.name}" is not a text layer`);
    const raw = String(kind || '').replace(/^\{|\}$/g, '').trim(), [k0, ...rest] = raw.split(':'), k = k0.toLowerCase().trim(), arg = rest.join(':').trim();
    if (!KINDS.includes(k)) throw new Error(`no field called ${kind}: use ${KINDS.join(', ')}`);
    if (ARGS[k] && !arg && k !== 'count') throw new Error(`{${k}} needs what it points to, as {${k}:Name}`);
    const s = String(L.p.text ?? ''), i = at == null || at === '' || +at < 0 ? s.length : Math.min(s.length, Math.round(+at));
    setProp(L, 'text', s.slice(0, i) + `{${k}${arg ? ':' + arg.replace(/[{}]/g, '') : ''}}` + s.slice(i));
    return i;
  }
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    text_field: a => {
      const list = LIST.map(([k, label]) => ({ field: ARGS[k] ? `{${k}:${ARGS[k][1] || 'Name'}}` : `{${k}}`, means: label }));
      if (a?.layer == null) return { ok: true, fields: list };
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (a.field) { const i = insert(L, a.field, a.at); commit(); refresh(); const o = state(L, time); return { ok: true, layer: L.id, put_at: i, text: L.p.text, shows: o.text }; }
      const o = state(L, time); return { ok: true, layer: L.id, text: L.p.text, shows: o.text, fields: ranges(o).map(f => ({ field: `{${f.kind}${f.arg != null ? ':' + f.arg : ''}}`, shows: o.text.slice(f.a, f.b) })), all: list };
    },
  });
  // In contents: a text that goes in a table of contents whatever its style
  Object.assign(DEFAULTS, { toc: false }); Object.assign(LABEL, { toc: 'In contents' });
  if (PROPS.text && !PROPS.text.includes('toc')) PROPS.text.push('toc');
  for (const g of GROUPS) if (g[0] === 'Text' && !g[1].includes('toc')) g[1].push('toc');
  (window.FLAGS || (window.FLAGS = new Set())).add('toc');
  // a table of contents put on the picked frame (or the canvas), its page numbers lined up on the right
  function addContents() {
    const F = [cur(), ...selLayers()].find(L => L && L.type === 'group' && L.p.frame) || null, w = F ? Math.max(200, Math.abs(+F.p.w || 600) * .8) : Math.min(900, S.w * .6);
    const cx = F ? +F.p.x : S.w / 2, cy = F ? +F.p.y : S.h / 2;
    const L = makeLayer('text', { text: '{contents}', size: 22, weight: 400, align: 'left', wrapW: Math.round(w), tabs: `${Math.round(w)}r~.`, lineh: 160, x: cx, y: cy, fill: '#141413' }, 'Contents');
    if (F) L.parent = F.id; tidyGroups(); setSelection([L.id]); refresh(true); return L;
  }
  if (typeof COMMANDS !== 'undefined') COMMANDS.push({ group: 'Layer', label: 'Table of contents (headings and their page numbers)', keys: [], run: () => { const L = addContents(); status(`${L.name}: each heading on the pages with its page number, kept up to date`); } });
  if (typeof LIVE !== 'undefined') LIVE.ops.table_of_contents = a => { if (a.frame != null) { const F = S.layers.find(L => String(L.id) === String(a.frame) || L.name === a.frame); if (!F) throw new Error(`No frame ${a.frame}`); setSelection([F.id]); }
    const L = addContents(); const o = state(L, time); return { ok: true, layer: L.id, lines: String(o.text).split('\n'), message: `${L.name} lists ${String(o.text).split('\n').length} heading${String(o.text).split('\n').length === 1 ? '' : 's'}` }; };
  return { LIST, KINDS, has, apply, ranges, cut, value, timecode, frames, pageOf, insert, target, counts, contents: ctx => contents(ctx || { pages: frames() }, null) };
})();
