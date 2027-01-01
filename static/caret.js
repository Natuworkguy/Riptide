// Edit caret: while a text layer is edited, its caret and its selected letters are drawn where its letters are drawn:
// line by line as the text wraps, in each styled word's own font and size, in from a list's marks, spread out on
// justified lines, and moved, turned and sized with the layer and its group. Clicking and dragging, Shift-click, two
// clicks for a word, three for a paragraph, and Up, Down, Home and End all go by the lines as drawn. Text whose
// letters are not drawn one after the other (words along a line, changing words, Word gap, counting, scrambling, 3D)
// keeps the edit box's own caret.
const TextCaret = (() => {
  const C = document.createElement('canvas').getContext('2d'), PRE = new Map();
  // where each letter of a line starts, from the line's own start, measured with what comes before it
  function pens(c, ln) {
    const key = c.font + '|' + (c.letterSpacing || '') + '|' + ln; let p = PRE.get(key); if (p) return p;
    p = new Array(ln.length + 1).fill(0); let u = 0;
    for (const ch of ln) { p[u] = c.measureText(ln.slice(0, u)).width; if (ch.length > 1) p[u + 1] = p[u]; u += ch.length; }
    p[ln.length] = c.measureText(ln).width; PRE.set(key, p); if (PRE.size > 300) PRE.delete(PRE.keys().next().value); return p;
  }
  // the lines as drawn, in the layer's own px from its middle: each line's letters a..b of the text as typed, its
  // middle y, its height and the x of each place the caret can stand (xs[0] before its first letter, xs[b - a] after
  // its last)
  function layout(L, t) {
    if (!L || L.type !== 'text' || L.p.numOn || L.p.scOn || (typeof R3D !== 'undefined' && R3D.wants(L))) return null;
    let o = textLayout(L, state(L, t), t); o.reveal = 1;
    if (o.words || +o.wordGap > 0 || o.along || (o.vert && o.vert !== 'none')) return null;
    const typed = String(o.text), full = caseText(o); if (full.length !== typed.length) return null;
    setFont(C, o); C.textAlign = 'left'; C.textBaseline = 'middle';
    const lines = full.split('\n'), Y = lineYs(o, lines), LI = typeof Lists !== 'undefined' && Lists.on(o) ? Lists.info(o, lines) : null, ind = LI ? LI.indent : 0;
    const fw = lineWidths(C, o, lines), widest = Math.max(10, +o.wrapW || 0, ...fw.map(w => w + ind));
    const mk = typeof Marks !== 'undefined' && Marks.on(o) ? Marks.starts(lines) : null, soft = o.align === 'justify' ? softEnds(o) : null, lh = lineH(o);
    let at = 0;
    const out = lines.map((ln, i) => {
      const w = fw[i] ?? 0, x = (Y.cx?.[i] || 0) + (o.align === 'left' || o.align === 'justify' ? -widest / 2 + ind : o.align === 'right' ? widest / 2 - w : ind / 2 - w / 2);
      const g = soft ? justGap(C, o, ln, i, (Y.lw?.[i] ?? widest) - ind, soft, w) : 0, xs = new Array(ln.length + 1).fill(0), sc = Y.sc ? Y.sc[i] : 1;
      // the caret is as tall as the letter before it, on that letter's own baseline (a big word's, a raised letter's)
      let ck = null;
      const tb = typeof Tabs !== 'undefined' && Tabs.on(o, ln);
      if (mk || tb) { const M = mk ? Marks.lineScale(o, ln, mk[i]) : 1, b0 = mk ? Marks.baseOf(C, C.font) : 0, lift = st => st ? Marks.rise(C, o, st, M) : (M - 1) * b0;
        const sz = st => st ? Marks.sizeOf(o, st) * (Marks.RISE[st.pos] ? Marks.SMALL : 1) : +o.size, P = tb ? Tabs.prefixes(C, o, ln, mk ? mk[i] : at) : Marks.prefixes(C, o, ln, mk[i]); ck = new Array(ln.length + 1);
        let u = 0; for (const [ch, px, , , st] of P) { xs[u] = px; ck[u + ch.length] = [lift(st), sz(st)]; if (ch.length > 1) { xs[u + 1] = px; ck[u + 1] = ck[u + 2]; } u += ch.length; }
        xs[ln.length] = w; ck[0] = ck[1] || [(M - 1) * b0, +o.size]; }
      else pens(C, ln).forEach((v, j) => { xs[j] = v; });
      let gaps = 0; for (let j = 0; j <= ln.length; j++) { xs[j] += x + g * gaps; if (ln[j] === ' ') gaps++; }
      const r = { a: at, b: at + ln.length, y: Y.ys[i], h: lh * sc, ck, sz: +o.size, xs, sp: Math.max(2, o.size * .3) };
      at += ln.length + 1; return r;
    });
    return { lines: out, w: Y.w || widest, h: Y.h, o };
  }
  // the layer's own px to the page's: its move, turn and size, its group's, then the canvas on the page
  function matrix(L, t, o) {
    const r = cv.getBoundingClientRect(), k = r.width / S.w, G = groupOf(L), tg = G && INNER === G.id && OUTER != null ? OUTER : t;
    const a = o.rotation * Math.PI / 180, sx = o.scale * o.sx, sy = o.scale * o.sy;
    const at = (u, v) => { const x = o.x + u * sx * Math.cos(a) - v * sy * Math.sin(a), y = o.y + u * sx * Math.sin(a) + v * sy * Math.cos(a), p = G ? toGroup(G, tg, x, y) : [x, y]; return [r.left + p[0] * k, r.top + p[1] * k]; };
    const p0 = at(0, 0), px = at(1, 0), py = at(0, 1);
    return [px[0] - p0[0], px[1] - p0[1], py[0] - p0[0], py[1] - p0[1], p0[0], p0[1]];
  }
  const inv = ([a, b, c, d, e, f]) => { const D = a * d - b * c || 1e-9; return [d / D, -b / D, -c / D, a / D, (c * f - d * e) / D, (b * e - a * f) / D]; };
  const apply = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f];

  // while L is edited in the box ta: draws the caret and the selection, and moves them by the drawn lines
  function attach(L, ta) {
    const box = document.createElement('div'), sel = document.createElement('div'), caret = document.createElement('div');
    box.className = 'caretbox'; sel.className = 'caretsel'; caret.className = 'caretbar';
    box.appendChild(sel); const cbox = box.cloneNode(); cbox.classList.add('caretblend'); cbox.appendChild(caret);
    let lay = null, M = null, sig = '', seen = '', goal = null, last = -1, raf = 0, live = true, at = 0;
    const refresh = () => { const s = ta.value + '\u0001' + JSON.stringify(L.p.marks || null) + '\u0001' + time + '\u0001' + document.fonts?.status;
      if (s !== sig || !lay || performance.now() - at > 500) { sig = s; at = performance.now(); lay = layout(L, time); if (lay) M = matrix(L, time, lay.o); } return lay; };
    const lineOf = p => { const ls = lay.lines; for (const l of ls) if (p <= l.b) return l; return ls[ls.length - 1]; };
    const xOf = (l, p) => l.xs[Math.max(0, Math.min(l.b - l.a, p - l.a))];
    // the caret's middle and height at p: on the letter before it, 1.2 of its size, never taller than its line
    const capOf = (l, p) => { const k = l.ck?.[Math.max(0, Math.min(l.b - l.a, p - l.a))] || [0, l.sz]; return [l.y + k[0], Math.min(l.h, k[1] * 1.2)]; };
    // the place in the text nearest a point on the page
    function hit(cx, cy) {
      const [x, y] = apply(inv(M), cx, cy); let best = null, bd = Infinity;
      for (const l of lay.lines) { const d = Math.max(0, Math.abs(y - l.y) - l.h / 2); if (d < bd) { bd = d; best = l; } }
      return nearest(best, x);
    }
    function nearest(l, x) { let j = 0, bd = Infinity; l.xs.forEach((v, i) => { const d = Math.abs(v - x); if (d < bd) { bd = d; j = i; } }); return l.a + j; }
    const focusOf = () => ta.selectionDirection === 'backward' ? ta.selectionStart : ta.selectionEnd;
    const anchorOf = () => ta.selectionDirection === 'backward' ? ta.selectionEnd : ta.selectionStart;
    function set(a, f, keepGoal) { if (!keepGoal) goal = null; ta.setSelectionRange(Math.min(a, f), Math.max(a, f), f < a ? 'backward' : 'forward'); last = f; draw(true); }
    function draw(force) {
      // the box's own caret and selection show whenever these cannot be drawn
      const ok = live && !!refresh(); ta.classList.toggle('drawncaret', ok); if (!ok) { box.style.display = cbox.style.display = 'none'; return; }
      box.style.display = cbox.style.display = '';
      const s0 = ta.selectionStart, s1 = ta.selectionEnd, mt = `matrix(${M.join(',')})`, now = s0 + ':' + s1 + ':' + sig + ':' + mt;
      if (!force && now === seen) return; seen = now; box.style.transform = cbox.style.transform = mt;
      const px = 1 / (Math.hypot(M[0], M[1]) || 1), rects = [];
      if (s1 > s0) for (const l of lay.lines) { if (l.b < s0 || l.a > s1) continue;
        const a = Math.max(s0, l.a), b = Math.min(s1, l.b), x0 = xOf(l, a), x1 = xOf(l, b) + (s1 > l.b ? l.sp : 0); if (x1 - x0 <= 0) continue;
        rects.push(`<i style="left:${x0}px;top:${l.y - l.h / 2}px;width:${x1 - x0}px;height:${l.h}px"></i>`); }
      sel.innerHTML = rects.join('');
      if (s1 > s0) caret.style.display = 'none';
      else { const l = lineOf(s0), [cy, ch] = capOf(l, s0); caret.style.cssText = `left:${xOf(l, s0) - px}px;top:${cy - ch / 2}px;width:${2 * px}px;height:${ch}px`;
        caret.style.animation = 'none'; void caret.offsetWidth; caret.style.animation = ''; }
    }
    const loop = () => { if (!live) return; draw(false); raf = requestAnimationFrame(loop); };
    // up and down a drawn line, keeping the x it started from
    function vertical(dir, extend) {
      const f = focusOf(), l = lineOf(f), i = lay.lines.indexOf(l), n = lay.lines[i + dir];
      if (goal == null || last !== f) goal = xOf(l, f);
      const p = n ? nearest(n, goal) : dir < 0 ? 0 : ta.value.length;
      set(extend ? anchorOf() : p, p, true);
    }
    function ends(dir, extend) { const f = focusOf(), l = lineOf(f), p = dir < 0 ? l.a : l.b; set(extend ? anchorOf() : p, p); }
    const word = /[\p{L}\p{N}_'’]/u;
    function selectWord(p) { const v = ta.value; let a = p, b = p; const isW = ch => word.test(ch);
      const k = isW(v[p] || '') || !isW(v[p - 1] || '') ? isW(v[p] || '') : isW(v[p - 1]); if (!isW(v[p] || '') && isW(v[p - 1] || '')) a = b = p - 1;
      if (k) { while (a > 0 && isW(v[a - 1])) a--; while (b < v.length && isW(v[b])) b++; } else if (v[p] && v[p] !== '\n') b = p + 1;
      set(a, b); }
    function selectPara(p) { const v = ta.value, a = v.lastIndexOf('\n', p - 1) + 1, e = v.indexOf('\n', p); set(a, e < 0 ? v.length : e); }
    let dragFrom = null;
    const down = e => {
      if (e.button !== 0 || !refresh()) return; e.preventDefault(); ta.focus(); const p = hit(e.clientX, e.clientY);
      if (e.detail === 2) { selectWord(p); dragFrom = null; return; }
      if (e.detail >= 3) { selectPara(p); dragFrom = null; return; }
      dragFrom = e.shiftKey ? anchorOf() : p; set(dragFrom, p);
      const move = ev => { if (dragFrom != null && lay) set(dragFrom, hit(ev.clientX, ev.clientY)); };
      const up = () => { dragFrom = null; window.removeEventListener('mousemove', move, true); window.removeEventListener('mouseup', up, true); };
      window.addEventListener('mousemove', move, true); window.addEventListener('mouseup', up, true);
    };
    ta.addEventListener('mousedown', down);
    // the keys that go by the lines as drawn; true when one was taken
    const key = e => {
      if (!refresh() || e.altKey || e.isComposing) return false; const mac = /Mac|iPhone|iPad/.test(navigator.platform), cmd = mac ? e.metaKey : e.ctrlKey;
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.metaKey && !e.ctrlKey) { e.preventDefault(); vertical(e.key === 'ArrowUp' ? -1 : 1, e.shiftKey); return true; }
      if ((e.key === 'Home' || e.key === 'End') && !e.ctrlKey && !e.metaKey) { e.preventDefault(); ends(e.key === 'Home' ? -1 : 1, e.shiftKey); return true; }
      if (mac && cmd && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); ends(e.key === 'ArrowLeft' ? -1 : 1, e.shiftKey); return true; }
      return false;
    };
    document.body.append(box, cbox); draw(true); raf = requestAnimationFrame(loop);
    return {
      key, hit: (x, y) => refresh() ? hit(x, y) : null, on: () => !!refresh(), draw: () => draw(true),
      // where the box goes: over the text as drawn, moved, turned and sized with it
      frame: () => refresh() ? { M, w: lay.w, h: lay.h, o: lay.o } : null,
      at: p => { if (!refresh()) return null; const l = lineOf(p); return apply(M, xOf(l, p), l.y); },
      stop: () => { live = false; cancelAnimationFrame(raf); box.remove(); cbox.remove(); ta.removeEventListener('mousedown', down); ta.classList.remove('drawncaret'); }
    };
  }
  return { layout, matrix, attach };
})();
