// Styled words: some letters of one text layer in their own weight, slant, colour, font, underline or
// strike-through, as in a word processor (a word in bold, a name in colour, a price struck through). A text layer's
// Marks are stretches {a, b, ...look} over the letters a up to b of its Text as typed; the look holds any of weight,
// italic, fill, font, underline, strike, pos ('sup' raised or 'sub' lowered, smaller, as in x² and H₂O) and highlight
// (a colour behind the letters, as a marker pen), and what a stretch leaves out comes from the layer. They are kept
// letter by letter as the text is edited, so a word stays bold when words are typed before it.
//
// While editing a text layer (double-click), select letters and press Ctrl or Cmd with B, I or U, or use the bar
// above the box: bold, italic, underline, strike-through, raised, lowered, a colour, a highlight, or plain to take the
// styles off. Shown in the
// editor, in pictures and video, and written to SVG, slide decks and Word documents; decks and Word documents
// bring their own styled words in. The layer's own Word gap and Changing words draw it in one look.
const Marks = (() => {
  const KEYS = ['weight', 'italic', 'fill', 'font', 'underline', 'strike', 'pos', 'highlight', 'size', 'track', 'pic'];
  // a picture in the words: one mark character (PIC) whose stretch holds pic, a picture of the project's media; it
  // stands on the baseline PIC_H of its stretch's size tall (a little taller than a capital), as wide as the picture's
  // own shape makes it, and moves with the words round it as they wrap. A bigger size makes the line it is on taller.
  const PIC = '\uFFFC', PIC_H = .8;
  const picSize = (o, st) => { const h = sizeOf(o, st) * PIC_H, a = typeof S !== 'undefined' && S.assets?.[st.pic]; return { w: a && a.w > 0 && a.h > 0 ? h * a.w / a.h : h, h }; };
  // how wide letters of one stretch draw: its pictures at their own width, the rest in its font
  function runW(c, o, st, text) { if (!st?.pic || !text.includes(PIC)) return measure(c, text); let w = 0, rest = '';
    for (const ch of text) { if (ch === PIC) w += picSize(o, st).w; else rest += ch; } return w + (rest ? measure(c, rest) : 0); }
  // a stretch's pictures drawn from x on baseline y
  function picDraw(c, o, st, text, x, y) { const { w, h } = picSize(o, st), im = typeof imageFor === 'function' ? imageFor(st.pic) : null; let px = x;
    for (const ch of text) { if (ch === PIC) { if (im?.complete && im.naturalWidth) c.drawImage(im, px, y - h, w, h); px += w; } else px += measure(c, ch); } }
  // raised and lowered letters: this much of the size, their baseline moved by RISE of the size (as decks do)
  const SMALL = .6, RISE = { sup: .3, sub: -.25 };
  const pick = m => { const s = {}; for (const k of KEYS) if (m[k] != null && m[k] !== '') s[k] = m[k]; return s; };
  const same = (x, y) => JSON.stringify(x || null) === JSON.stringify(y || null);
  // styled words show only where the letters as shown are the letters as typed (capitals that lengthen a word,
  // as in German, would move every stretch after it)
  const on = o => Array.isArray(o.marks) && o.marks.length > 0 && !o.words && !(+o.wordGap > 0) && caseOnly(o).length === String(o.text).length;
  // the look of each letter, from the stretches (null for the layer's own)
  function letters(marks, n) {
    const out = new Array(n).fill(null);
    for (const m of marks || []) { const st = pick(m); if (!Object.keys(st).length) continue;
      for (let i = Math.max(0, m.a | 0); i < Math.min(n, m.b | 0); i++) out[i] = { ...(out[i] || {}), ...st }; }
    return out;
  }
  // back to stretches: runs of letters that look the same
  function stretches(per) {
    const out = []; let cur = null;
    per.forEach((st, i) => { const s = st && Object.keys(st).length ? st : null;
      if (cur && same(cur.st, s)) cur.b = i + 1; else { if (cur?.st) out.push({ a: cur.a, b: cur.b, ...cur.st }); cur = { a: i, b: i + 1, st: s }; } });
    if (cur?.st) out.push({ a: cur.a, b: cur.b, ...cur.st });
    return out;
  }
  // the stretches of letters start..start+len that share a look, each {a, b, st} counted from start
  function segs(o, start, len) {
    const ms = (o.marks || []).filter(m => m.b > start && m.a < start + len), pts = new Set([0, len]);
    for (const m of ms) for (const v of [m.a - start, m.b - start]) if (v > 0 && v < len) pts.add(v);
    const xs = [...pts].sort((x, y) => x - y), out = [];
    for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i], b = xs[i + 1]; let st = null;
      for (const m of ms) if (m.a - start <= a && m.b - start >= b) { const s = pick(m); if (Object.keys(s).length) st = { ...(st || {}), ...s }; }
      const last = out[out.length - 1]; if (last && same(last.st, st)) last.b = b; else out.push({ a, b, st }); }
    return out;
  }
  // a stretch's own size (Size, in px) before raising or lowering makes it smaller
  const sizeOf = (o, st) => +st?.size > 0 ? +st.size : +o.size;
  const look = (o, st) => st ? { ...o, ...(st.weight != null ? { weight: st.weight } : {}), ...(st.italic != null ? { italic: !!st.italic } : {}), ...(st.font ? { font: st.font } : {}), ...(RISE[st.pos] || +st.size > 0 ? { size: sizeOf(o, st) * (RISE[st.pos] ? SMALL : 1) } : {}) } : o;
  // a stretch's own room between letters (track, px, kerning chosen letters), else the layer's Spacing
  const spaceOf = (o, st) => (st?.track != null && isFinite(+st.track) ? +st.track : +o.spacing || 0) + 'px';
  // the canvas set to a stretch's font and room between letters
  const use = (c, o, st, f0) => { c.font = st ? fontOf(o, st) : f0; if ('letterSpacing' in c) c.letterSpacing = spaceOf(o, st); };
  const fontOf = (o, st) => { const L = look(o, st); if (typeof Fonts !== 'undefined') { Fonts.ensure(L.font, L.weight, L.italic); return Fonts.css(L); } return `${L.italic ? 'italic ' : ''}${L.weight || 400} ${L.size}px sans-serif`; };
  // where each line of the text as shown starts in the text as typed (a wrap takes a space's place)
  function starts(lines) { const out = []; let at = 0; for (const l of lines) { out.push(at); at += l.length + 1; } return out; }
  const W = new Map();
  function measure(c, s) { const k = c.font + '|' + (c.letterSpacing || '') + '|' + s; let w = W.get(k); if (w == null) { w = c.measureText(s).width; W.set(k, w); if (W.size > 4000) W.delete(W.keys().next().value); } return w; }
  // how wide letters start..start+s.length draw, each stretch in its own font
  function width(c, o, s, start) {
    if (!s) return 0; const f0 = c.font, l0 = c.letterSpacing; let w = 0;
    for (const g of segs(o, start, s.length)) { use(c, o, g.st, f0); w += runW(c, o, g.st, s.slice(g.a, g.b)); }
    c.font = f0; if (l0 != null) c.letterSpacing = l0; return w;
  }
  const widths = (c, o, lines) => { const st = starts(lines); return lines.map((l, i) => width(c, o, l, st[i])); };
  // Wrap at with styled words: each line measured in its own fonts
  function wrap(c, o, s, Wd) {
    let at = 0;
    // with breaks in long words (hyph.js)
    if (typeof Hyph !== 'undefined' && Hyph.has(s)) return s.split('\n').map(par => { const r = Hyph.lines(par.split(' '), at, () => Wd, (t, a) => width(c, o, t, a)).join('\n'); at += par.length + 1; return r; }).join('\n');
    return s.split('\n').map(par => { const ws = par.split(' '); let out = ws[0], cur = ws[0], curAt = at, pos = at + ws[0].length + 1;
      for (let i = 1; i < ws.length; i++) { const t = cur + ' ' + ws[i];
        if (cur && width(c, o, t, curAt) > Wd) { out += '\n' + ws[i]; cur = ws[i]; curAt = pos; } else { out += ' ' + ws[i]; cur = t; }
        pos += ws[i].length + 1; }
      at += par.length + 1; return out; }).join('\n');
  }
  // words in sizes of their own share the line's baseline: a line is as tall as its biggest words (its scale, against
  // the layer's Size), and each stretch sits on that baseline, a raised or lowered one RISE of its size off it
  const BASE = new Map();
  // how far a font's baseline is below the middle of its em box (measured as the canvas sets lines, whatever c's own
  // setting is)
  const baseOf = (c, font) => { let v = BASE.get(font); if (v == null) { const f0 = c.font, tb = c.textBaseline; c.font = font; c.textBaseline = 'middle'; v = rules(c).base; c.font = f0; c.textBaseline = tb; BASE.set(font, v); if (BASE.size > 400) BASE.delete(BASE.keys().next().value); } return v; };
  function lineScale(o, line, start) {
    if (!line.trim() || !(o.marks || []).some(m => +m.size > 0)) return 1; let m = 0;
    for (const g of segs(o, start, line.length)) if (line.slice(g.a, g.b).trim()) m = Math.max(m, sizeOf(o, g.st) / +o.size);
    return m || 1;
  }
  // how far below or above the line's middle Y (drawn on the middle of the em box, with c in the layer's own font) a
  // stretch is drawn, on a line of scale M
  function dy(c, o, st, m = 1) {
    if (!st || (!RISE[st.pos] && !(+st.size > 0) && m === 1)) return 0;
    const b0 = baseOf(c, c.font), bs = st ? baseOf(c, fontOf(o, st)) : b0;
    return m * b0 - bs - (RISE[st?.pos] || 0) * sizeOf(o, st);
  }
  const rise = (c, o, st, m = 1) => dy(c, o, st, m);
  // the same for a writer that puts each stretch on its baseline (SVG): how far that baseline is off the line's
  const baseShift = (c, o, st, m = 1) => (m - 1) * baseOf(c, c.font) - (RISE[st?.pos] || 0) * sizeOf(o, st);
  // a highlight behind letters x..x+w of a line drawn at y
  // (as tall as a line, so the highlights of lines one under another meet and do not overlap)
  const hlH = o => Math.min(o.size * 1.16, lineH(o));
  function hl(c, o, st, x, y, w) { if (!st?.highlight || w <= 0) return; const f = c.fillStyle, h = hlH(o); c.fillStyle = resolveColor(st.highlight); c.fillRect(x, y - h / 2, w, h); c.fillStyle = f; }
  // the line under and through the letters, from the font's own capital height
  function rules(c) { const m = c.measureText('H'); return { base: m.actualBoundingBoxDescent, cap: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent }; }
  function deco(c, o, st, x, y, w) {
    if (!st || !(st.underline || st.strike) || w <= 0) return; const r = rules(c), th = Math.max(1, o.size * .05);
    if (st.underline) c.fillRect(x, y + r.base + o.size * .065, w, th);
    if (st.strike) c.fillRect(x, y + r.base - r.cap * .45 - th / 2, w, th);
  }
  // one line drawn from x: the letters shown (ln) of the full line F, which starts at `start` in the text as typed;
  // g widens each space (justified text)
  // (M: the line's scale when ln is only part of it, as between tabs)
  function drawLine(c, o, ln, F, start, x, y, g = 0, M0 = null) {
    const f0 = c.font, l0 = c.letterSpacing, fill0 = c.fillStyle, ss = segs(o, start, ln.length), M = M0 ?? lineScale(o, F, start), b0 = baseOf(c, f0), lift = ss.map(s => s.st ? rise(c, o, s.st, M) : (M - 1) * b0);
    // highlights first, so no letter is under the next stretch's
    if (ss.some(s => s.st?.highlight)) { let px = x;
      for (const s of ss) { use(c, o, s.st, f0); const text = ln.slice(s.a, s.b), x0 = px;
        for (const piece of g ? text.split(/( )/) : [text]) if (piece) px += runW(c, o, s.st, piece) + (piece === ' ' ? g : 0);
        hl(c, o, s.st, x0, y, px - x0 - (/ $/.test(text) ? measure(c, ' ') + g : 0)); } c.font = f0; if (l0 != null) c.letterSpacing = l0; }
    let px = x;
    ss.forEach((s, si) => {
      use(c, o, s.st, f0); c.fillStyle = s.st?.fill ? resolveColor(s.st.fill) : fill0;
      const text = ln.slice(s.a, s.b), x0 = px, yy = y + lift[si];
      for (const piece of g ? text.split(/( )/) : [text]) { if (!piece) continue; const w = runW(c, o, s.st, piece);
        if (s.st?.pic && piece.includes(PIC)) picDraw(c, o, s.st, piece, px, yy + baseOf(c, c.font));
        else if (piece !== ' ') { if (o.strokeWidth > 0) c.strokeText(piece, px, yy); c.fillText(piece, px, yy); }
        px += w + (piece === ' ' ? g : 0); }
      deco(c, o, s.st, x0, yy, px - x0 - (/ $/.test(text) ? measure(c, ' ') + g : 0));
    });
    c.font = f0; if (l0 != null) c.letterSpacing = l0; c.fillStyle = fill0;
  }
  // a line's pen positions letter by letter, each with its font and colour (for letter-by-letter motion)
  function prefixes(c, o, line, start) {
    const f0 = c.font, l0 = c.letterSpacing, out = []; let px = 0;
    for (const s of segs(o, start, line.length)) { use(c, o, s.st, f0); const font = c.font; const text = line.slice(s.a, s.b); let pre = '';
      for (const ch of text) { const x = runW(c, o, s.st, pre); pre += ch; out.push([ch, px + x, runW(c, o, s.st, pre) - x, font, s.st]); }
      px += runW(c, o, s.st, text); }
    c.font = f0; if (l0 != null) c.letterSpacing = l0; return out;
  }
  // the stretches after the text changed from was to now: the letters kept keep their looks, and what was typed takes
  // the look of the letter before it
  function shift(marks, was, now) {
    if (!marks?.length || was === now) return marks; was = String(was); now = String(now);
    let p = 0; while (p < was.length && p < now.length && was[p] === now[p]) p++;
    let s = 0; while (s < was.length - p && s < now.length - p && was[was.length - 1 - s] === now[now.length - 1 - s]) s++;
    const per = letters(marks, was.length), ins = now.length - p - s, like0 = p > 0 ? per[p - 1] : per[was.length - s] ?? null;
    // (letters typed next to a picture take the look round it, never the picture)
    const like = like0?.pic ? (({ pic, size, ...r }) => Object.keys(r).length ? r : null)(like0) : like0;
    return stretches([...per.slice(0, p), ...new Array(ins).fill(like), ...per.slice(was.length - s)]);
  }
  // set or take off one part of the look over letters a..b; on toggles: every letter already so turns it off
  function apply(L, a, b, key, value, base) {
    const n = String(L.p.text).length; a = Math.max(0, Math.min(n, a)); b = Math.max(a, Math.min(n, b)); if (a === b) return false;
    const per = letters(L.p.marks, n);
    for (let i = a; i < b; i++) { const st = { ...(per[i] || {}) };
      if (key === null) { per[i] = per[i]?.pic ? { pic: per[i].pic, ...(per[i].size ? { size: per[i].size } : {}) } : null; continue; }
      if (value == null || same(value, base)) delete st[key]; else st[key] = value;
      per[i] = Object.keys(st).length ? st : null; }
    L.p.marks = stretches(per); if (!L.p.marks.length) delete L.p.marks; return true;
  }
  const isBold = w => (+w || 400) >= 600;
  // what each letter of a..b shows, the layer's own where no stretch says
  function lookAt(L, i) { const st = letters(L.p.marks, String(L.p.text).length)[i] || {}; return { weight: st.weight ?? L.p.weight ?? 400, italic: st.italic ?? !!L.p.italic, underline: !!st.underline, strike: !!st.strike, pos: st.pos || null, size: +st.size > 0 ? +st.size : null, fill: st.fill ?? null, font: st.font ?? L.p.font }; }
  function toggle(L, a, b, what) {
    if (a >= b) return false; const all = [...Array(b - a)].map((_, j) => lookAt(L, a + j)).filter((_, j) => String(L.p.text)[a + j]?.trim());
    if (!all.length) return false;
    if (what === 'bold') { const onAll = all.every(q => isBold(q.weight)), base = +L.p.weight || 400;
      return apply(L, a, b, 'weight', onAll ? (isBold(base) ? 400 : base) : (isBold(base) ? base : 700), base); }
    if (what === 'italic') { const onAll = all.every(q => q.italic); return apply(L, a, b, 'italic', !onAll, !!L.p.italic); }
    if (what === 'underline' || what === 'strike') { const onAll = all.every(q => q[what]); return apply(L, a, b, what, onAll ? null : true, null); }
    if (what === 'sup' || what === 'sub') { const onAll = all.every(q => q.pos === what); return apply(L, a, b, 'pos', onAll ? null : what, null); }
    // a size step at a time, a fifth bigger or smaller than the first letter's, back to the layer's own when it meets it
    if (what === 'bigger' || what === 'smaller') { const base = +L.p.size, now = all[0].size || base, next = Math.max(4, Math.round(now * (what === 'bigger' ? 1.2 : 1 / 1.2)));
      return apply(L, a, b, 'size', Math.abs(next - base) < .5 ? null : next, base); }
    return false;
  }
  // the fonts styled words ask for, so a render waits for them
  const fonts = L => (L.p.marks || []).map(m => [m.font || L.p.font || 'Inter', +(m.weight ?? L.p.weight ?? 400), !!(m.italic ?? L.p.italic)]);

  // ----- the bar over the box while a text layer is edited -----
  function bar(L, ta, changed) {
    const el = document.createElement('div'); el.className = 'textbar';
    const btn = (label, title, what, css = '') => `<button type="button" data-m="${what}" title="${title}" style="${css}">${label}</button>`;
    el.innerHTML = btn('B', 'Bold (Ctrl or Cmd + B)', 'bold', 'font-weight:700') + btn('I', 'Italic (Ctrl or Cmd + I)', 'italic', 'font-style:italic')
      + btn('U', 'Underline (Ctrl or Cmd + U)', 'underline', 'text-decoration:underline') + btn('S', 'Strike through', 'strike', 'text-decoration:line-through')
      + btn('x²', 'Raised, as in x²', 'sup') + btn('x₂', 'Lowered, as in H₂O', 'sub') + btn('A−', 'Smaller', 'smaller') + btn('A+', 'Bigger', 'bigger')
      + `<label class="textbar-col" title="Colour of the selected letters"><input type="color" data-m="fill"></label>`
      + `<label class="textbar-col textbar-hl" title="Highlight behind the selected letters"><input type="color" data-m="highlight" value="#ffe14d"></label>` + btn('Plain', 'Take the styles off the selected letters', 'clear');
    // more items from other parts (fields.js's {} button): each is made with the layer and the box
    for (const make of window.TEXT_BAR_ITEMS || []) { const x = make(L, ta, changed); if (x) el.appendChild(x); }
    let keep = null; el.picking = false;
    const sel = () => [Math.min(ta.selectionStart, ta.selectionEnd), Math.max(ta.selectionStart, ta.selectionEnd)];
    el.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); else if (e.target.closest('input')) { keep = sel(); el.picking = true; } });
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const [a, z] = sel(); if (b.dataset.m === 'clear' ? apply(L, a, z, null) : toggle(L, a, z, b.dataset.m)) changed(); });
    const back = () => { el.picking = false; if (keep) { ta.focus(); ta.setSelectionRange(keep[0], keep[1]); } };
    for (const col of el.querySelectorAll('input')) {
      col.addEventListener('input', () => { const [a, z] = keep || sel(); if (apply(L, a, z, col.dataset.m, col.value, null)) changed(); });
      col.addEventListener('change', back); col.addEventListener('blur', back); }
    return el;
  }
  // Ctrl or Cmd with B, I or U in the box
  function key(L, ta, e, changed) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      let a = Math.min(ta.selectionStart, ta.selectionEnd), z = Math.max(ta.selectionStart, ta.selectionEnd); if (a === z) { if (a < 1) return false; a -= 1; }
      e.preventDefault(); const per = letters(L.p.marks, String(L.p.text).length), d = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1), base = +L.p.spacing || 0;
      // each letter's own room moves by d, so letters set apart already keep their difference
      let did = false; for (let i = a; i < z; i++) { const now = per[i]?.track != null ? +per[i].track : base; did = apply(L, i, i + 1, 'track', Math.round((now + d) * 10) / 10, base) || did; }
      if (did) { changed(); if (typeof status === 'function') status(`Letter room ${Math.round(((letters(L.p.marks, String(L.p.text).length)[a]?.track ?? base)) * 10) / 10} px`); } return true;
    }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return false; const what = { b: 'bold', i: 'italic', u: 'underline' }[e.key.toLowerCase()]; if (!what) return false;
    e.preventDefault(); const a = Math.min(ta.selectionStart, ta.selectionEnd), z = Math.max(ta.selectionStart, ta.selectionEnd);
    if (toggle(L, a, z, what)) changed(); return true;
  }

  // ----- for an agent: style some words of a layer, by the words or by where they are -----
  function styleText(L, a) {
    if (L.type !== 'text') throw new Error(`"${L.name}" is not a text layer`);
    const text = String(L.p.text), spans = [];
    if (a.match != null && a.match !== '') { const m = String(a.match), hay = a.match_case ? text : text.toLowerCase(), nd = a.match_case ? m : m.toLowerCase();
      let i = hay.indexOf(nd); const hits = []; while (i >= 0) { hits.push([i, i + m.length]); i = hay.indexOf(nd, i + Math.max(1, m.length)); }
      if (!hits.length) throw new Error(`"${m}" is not in "${L.name}"`);
      if (a.occurrence == null || a.occurrence === 'all') spans.push(...hits);
      else { const k = +a.occurrence; if (!(k >= 1 && k <= hits.length)) throw new Error(`"${m}" is in "${L.name}" ${hits.length} time${hits.length === 1 ? '' : 's'}`); spans.push(hits[k - 1]); } }
    else { const f = a.from ?? 0, t = a.to ?? text.length; if (!(f >= 0 && t <= text.length && f < t)) throw new Error(`from and to must be letters 0 to ${text.length}, from before to`); spans.push([f, t]); }
    for (const [x, y] of spans) {
      if (a.clear) { apply(L, x, y, null); }
      if (a.bold != null) apply(L, x, y, 'weight', a.bold ? Math.max(700, +L.p.weight || 400) : 400, +L.p.weight || 400);
      if (a.weight != null) apply(L, x, y, 'weight', Math.max(1, Math.min(1000, Math.round(+a.weight))), +L.p.weight || 400);
      if (a.italic != null) apply(L, x, y, 'italic', !!a.italic, !!L.p.italic);
      if (a.color != null) apply(L, x, y, 'fill', a.color === '' ? null : a.color, null);
      if (a.font != null) apply(L, x, y, 'font', a.font === '' ? null : a.font, L.p.font);
      for (const k of ['underline', 'strike']) if (a[k] != null) apply(L, x, y, k, a[k] ? true : null, null);
      if (a.superscript != null) apply(L, x, y, 'pos', a.superscript ? 'sup' : null, null);
      if (a.subscript != null) apply(L, x, y, 'pos', a.subscript ? 'sub' : null, null);
      if (a.highlight != null) apply(L, x, y, 'highlight', a.highlight === '' ? null : a.highlight, null);
      if (a.size != null) { const v = a.size === '' || a.size === 0 ? null : Math.max(4, Math.min(2000, +a.size)); if (v != null && !Number.isFinite(v)) throw new Error('size: a number of px'); apply(L, x, y, 'size', v, +L.p.size); }
      if (a.track != null) { const v = a.track === '' ? null : +a.track; if (v != null && !(v >= -200 && v <= 500)) throw new Error('track: px between letters, -200 to 500'); apply(L, x, y, 'track', v, +L.p.spacing || 0); }
    }
    return { styled: spans.map(([x, y]) => text.slice(x, y)), marks: (L.p.marks || []).map(m => ({ ...m, text: text.slice(m.a, m.b) })) };
  }

  // the palette and agents, once the editor is up
  document.addEventListener('DOMContentLoaded', () => {
    const find = a => { const L = a.layer != null ? S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) : selLayers().find(l => l.type === 'text');
      if (!L) throw new Error(a.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'Pick a text layer'); return L; };
    COMMANDS.push({ group: 'Layer', label: 'Clear styled words (the whole text in its own look)', keys: [], run: () => {
      const ls = selLayers().filter(L => L.type === 'text' && L.p.marks?.length); if (!ls.length) return status('No picked text has styled words');
      for (const L of ls) delete L.p.marks; commit(); refresh(); status(`Cleared styled words on ${ls.length} layer${ls.length === 1 ? '' : 's'}`); } });
    Object.assign(LIVE.ops, {
      style_text: a => { const L = find(a); if (L.keys?.text?.length) throw new Error(`"${L.name}" has keyed text; styled words go on text that is not keyed`);
        const r = styleText(L, a); commit(); refresh(); return { ok: true, layer: L.id, ...r }; },
    });
  });
  return { KEYS, PIC, PIC_H, picSize, runW, picDraw, SMALL, RISE, rise, dy, baseShift, lineScale, sizeOf, baseOf, hl, hlH, on, segs, look, fontOf, starts, width, widths, wrap, drawLine, deco, rules, prefixes, shift, apply, toggle, letters, stretches, fonts, bar, key, styleText };
})();
