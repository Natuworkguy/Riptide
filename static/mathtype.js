// ---------- Math type: formulas set like a printed page, written on term by term ----------
// VIDEO STYLE: Conjecture (a math film). A formula is written the way it is in a textbook (TeX: x^2, a_n, \frac{a}{b},
// \sqrt{x}, \sum_{n=1}^{\infty}, \int_0^1, \prod, Greek letters, \le \ge \ne \approx \to \infty \cdot \times \pm \in
// \forall \exists \partial \nabla, \mathbb{N} and \text{words}), set in a serif with italic letters and upright
// numbers, rendered to a picture, and added as an image layer that writes itself on from left to right. "Make a math
// film" builds a whole short film in that style: a question on paper, the conjecture written out, a margin note by
// hand, a plotted curve drawing itself, the proof's steps one by one, and the last line set on its own.
const MathType = (() => {
  const SERIF = 'EB Garamond';
  // ----- reading TeX -----
  const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
    nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω' };
  const SYM = { le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒',
    iff: '⇔', mapsto: '↦', infty: '∞', cdot: '·', times: '×', pm: '±', mp: '∓', div: '÷', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩',
    forall: '∀', exists: '∃', partial: '∂', nabla: '∇', emptyset: '∅', ldots: '…', cdots: '⋯', prime: '′', mid: '∣', circ: '∘', ell: 'ℓ', neg: '¬', land: '∧', lor: '∨',
    quad: ' ', qquad: '  ', ',': ' ', ';': ' ', '!': '', '{': '{', '}': '}', lbrace: '{', rbrace: '}', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉' };
  const BIG = { sum: '∑', prod: '∏', int: '∫', oint: '∮', bigcup: '⋃', bigcap: '⋂' };
  const NAMED = ['log', 'ln', 'exp', 'sin', 'cos', 'tan', 'lim', 'max', 'min', 'sup', 'inf', 'gcd', 'det', 'deg', 'mod', 'Re', 'Im'];
  const BB = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ', P: 'ℙ' };
  function parse(src) {
    let i = 0; const s = String(src);
    const group = () => { // what comes next as one thing: a {group}, a command, or one character
      while (s[i] === ' ') i++;
      if (s[i] === '{') { i++; const g = list('}'); i++; return { t: 'row', k: g }; }
      return atom();
    };
    function atom() {
      const c = s[i];
      if (c === '\\') {
        i++; let name = ''; if (/[a-zA-Z]/.test(s[i])) while (/[a-zA-Z]/.test(s[i] || '')) name += s[i++]; else name = s[i++];
        if (name === 'frac' || name === 'dfrac') return { t: 'frac', a: group(), b: group() };
        if (name === 'sqrt') return { t: 'sqrt', a: group() };
        if (name === 'text' || name === 'mathrm' || name === 'operatorname') { const g = group(); return { t: 'text', v: flat(g) }; }
        if (name === 'mathbb') { const g = flat(group()); return { t: 'sym', v: [...g].map(ch => BB[ch] || ch).join('') }; }
        if (name === 'left' || name === 'right' || name === 'big' || name === 'Big' || name === 'bigg') { while (s[i] === ' ') i++; const d = s[i] === '\\' ? (i++, s[i++]) : s[i++]; return d === '.' ? { t: 'row', k: [] } : { t: 'sym', v: d }; }
        if (BIG[name]) return { t: 'big', v: BIG[name] };
        if (NAMED.includes(name)) return { t: 'text', v: name, named: true };
        if (GREEK[name]) return { t: 'var', v: GREEK[name], upright: /^[A-Z]/.test(name) };
        if (SYM[name] != null) return { t: 'sym', v: SYM[name] };
        return { t: 'text', v: name };
      }
      i++;
      if (/[a-zA-Z]/.test(c)) return { t: 'var', v: c };
      if (/[0-9.]/.test(c)) { let n = c; while (/[0-9.]/.test(s[i] || '')) n += s[i++]; return { t: 'num', v: n }; }
      if (c === "'") return { t: 'sym', v: '′' };
      return { t: 'sym', v: c === '-' ? '−' : c === '*' ? '∗' : c };
    }
    function list(end) {
      const out = [];
      while (i < s.length && s[i] !== end) {
        if (s[i] === ' ') { i++; continue; }
        if (s[i] === '^' || s[i] === '_') { const k = s[i++], base = out.pop() || { t: 'row', k: [] }, sc = base.t === 'script' ? base : { t: 'script', base };
          sc[k === '^' ? 'sup' : 'sub'] = group(); out.push(sc); continue; }
        out.push(atom());
      }
      return out;
    }
    const flat = g => g.t === 'row' ? g.k.map(flat).join('') : g.v || '';
    return { t: 'row', k: list(null) };
  }
  // ----- setting it -----
  // each piece is measured into a box {w, up, down} and drawn at a baseline; size is the type size in pixels
  const ctx = () => (MathType._c ||= document.createElement('canvas').getContext('2d'));
  const fontFor = (size, italic) => `${italic ? 'italic ' : ''}400 ${size}px "${SERIF}", Georgia, serif`;
  const REL = new Set([':', '=', '<', '>', '≤', '≥', '≠', '≈', '≡', '∼', '→', '←', '⇒', '⇔', '↦', '∈', '∉', '⊂', '⊆', '∣']);
  const BIN = new Set(['+', '−', '±', '∓', '×', '·', '÷', '∪', '∩', '∘', '∧', '∨', '∗']);
  function box(n, size) {
    const c = ctx();
    const glyph = (text, italic, pad = [0, 0]) => { c.font = fontFor(size, italic); const w = c.measureText(text).width;
      return { w: w + pad[0] + pad[1], up: size * .72, down: size * .24, draw(g, x, y) { g.font = fontFor(size, italic); g.fillText(text, x + pad[0], y); } }; };
    switch (n.t) {
      case 'var': return glyph(n.v, !n.upright, [0, size * .04]);
      case 'num': return glyph(n.v, false);
      case 'text': return glyph(n.v, false, n.named ? [size * .08, size * .1] : [0, 0]);
      case 'sym': { const gap = REL.has(n.v) ? size * .28 : BIN.has(n.v) ? size * .22 : n.v === ',' ? 0 : 0; return glyph(n.v, false, [gap, gap + (n.v === ',' ? size * .18 : 0)]); }
      case 'big': { const big = size * 1.45; c.font = fontFor(big, false); const w = c.measureText(n.v).width;
        return { w: w + size * .12, up: big * .78, down: big * .3, big: true, draw(g, x, y) { g.font = fontFor(big, false); g.fillText(n.v, x, y + big * .12); } }; }
      case 'row': {
        const kids = n.k.map(k => box(k, size)); let w = 0, up = size * .72, down = size * .24;
        for (const k of kids) { w += k.w; up = Math.max(up, k.up); down = Math.max(down, k.down); }
        return { w, up, down, kids, draw(g, x, y) { let cx = x; for (const k of kids) { k.draw(g, cx, y); cx += k.w; } } };
      }
      case 'frac': {
        const a = box(n.a, size * .8), b = box(n.b, size * .8), w = Math.max(a.w, b.w) + size * .3, axis = size * .3, t = Math.max(1, size * .05);
        return { w: w + size * .12, up: axis + t + a.up + a.down + size * .1, down: -axis + t + b.up + b.down + size * .1,
          draw(g, x, y) { const x0 = x + size * .06; a.draw(g, x0 + (w - a.w) / 2, y - axis - t - a.down - size * .08); b.draw(g, x0 + (w - b.w) / 2, y - axis + t + b.up + size * .1);
            g.fillRect(x0, y - axis - t / 2, w, t); } };
      }
      case 'sqrt': {
        const a = box(n.a, size), t = Math.max(1, size * .05), hook = size * .55, top = a.up + size * .12;
        return { w: a.w + hook + size * .1, up: top + t, down: a.down,
          draw(g, x, y) { g.save(); g.lineWidth = t; g.strokeStyle = g.fillStyle; g.lineJoin = 'round'; g.beginPath();
            g.moveTo(x, y - size * .25); g.lineTo(x + hook * .25, y - size * .32); g.lineTo(x + hook * .55, y + a.down * .8); g.lineTo(x + hook, y - top); g.lineTo(x + hook + a.w + size * .08, y - top); g.stroke(); g.restore();
            a.draw(g, x + hook + size * .04, y); } };
      }
      case 'script': {
        const base = box(n.base, size), big = base.big, sup = n.sup ? box(n.sup, size * .68) : null, sub = n.sub ? box(n.sub, size * .68) : null;
        if (big) { // limits over and under a sum, a product or an integral
          const w = Math.max(base.w, sup?.w || 0, sub?.w || 0);
          return { w: w + size * .1, up: base.up + (sup ? sup.up + sup.down + size * .05 : 0), down: base.down + (sub ? sub.up + sub.down + size * .05 : 0),
            draw(g, x, y) { base.draw(g, x + (w - base.w) / 2, y); if (sup) sup.draw(g, x + (w - sup.w) / 2, y - base.up - sup.down - size * .05);
              if (sub) sub.draw(g, x + (w - sub.w) / 2, y + base.down + sub.up + size * .02); } };
        }
        const rise = base.up * .42 + (sup ? sup.down * .7 : 0), drop = size * .22 + (sub ? sub.up * .35 : 0), sw = Math.max(sup?.w || 0, sub?.w || 0);
        return { w: base.w + sw + size * .04, up: Math.max(base.up, sup ? rise + sup.up : 0), down: Math.max(base.down, sub ? drop + sub.down : 0),
          draw(g, x, y) { base.draw(g, x, y); if (sup) sup.draw(g, x + base.w + size * .02, y - rise); if (sub) sub.draw(g, x + base.w + size * .02, y + drop); } };
      }
    }
    return { w: 0, up: 0, down: 0, draw() {} };
  }
  // a formula as a picture: transparent, in COLOR, SIZE pixels; with the x where each top-level piece ends, for writing
  // it on term by term
  function render(tex, { size = 72, color = '#141210' } = {}) {
    const tree = parse(tex), b = box(tree, size), pad = Math.ceil(size * .2);
    const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.ceil(b.w + pad * 2)); cv.height = Math.max(2, Math.ceil(b.up + b.down + pad * 2));
    const g = cv.getContext('2d'); g.fillStyle = color; g.textBaseline = 'alphabetic'; b.draw(g, pad, pad + b.up);
    const stops = []; let x = pad; for (const k of b.kids || []) { x += k.w; stops.push(Math.round(x)); }
    return { canvas: cv, w: cv.width, h: cv.height, stops };
  }
  const blobOf = cv => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('could not draw the formula')), 'image/png'));

  // ----- adding one -----
  // a formula as an image layer at X, Y (its middle), written on from AT over a beat per term ("write": false to just
  // show it). The picture is drawn at twice its size on screen, so it stays sharp.
  async function add({ tex, x = S.w / 2, y = S.h / 2, size = Math.round(S.h / 12), color = '#141210', at = time, write = true, per = .14, name } = {}) {
    if (!String(tex || '').trim()) throw new Error('give the formula in TeX, like e^{i\\pi} + 1 = 0');
    await Fonts.ready?.([{ type: 'text', p: { font: SERIF, weight: 400 } }, { type: 'text', p: { font: SERIF, weight: 400, italic: true } }]);
    const r = render(tex, { size: size * 2, color }), ids = await addAssets([new File([await blobOf(r.canvas)], 'formula.png', { type: 'image/png' })]);
    if (!ids.length) throw new Error('could not add the formula');
    addImageLayer(ids[0], x, y); const L = S.layers.find(l => l.id === sel);
    Object.assign(L.p, { w: Math.round(r.w / 2), h: Math.round(r.h / 2), x: Math.round(x), y: Math.round(y) });
    L.name = name || `Formula: ${String(tex).slice(0, 30)}`; L.mathTex = String(tex);
    L.in = Math.max(0, at);
    if (write) L.tin = { kind: 'wipe', dur: Math.round(Math.max(.4, r.stops.length * per) * 100) / 100, dir: 'left' };   // a wipe 'left' opens from the left edge: written left to right
    return L;
  }

  // ----- a whole math film -----
  // 16:9, warm paper, a serif: a question, the conjecture written out, a note in the margin by hand, a curve plotted
  // on hairline axes, the proof's steps one at a time, and the last line set alone. Everything is ordinary layers.
  const EXAMPLE = {
    title: 'A question about primes', paper: '#F0EBE1', ink: '#141210', accent: '#D97757',
    question: 'Is there always a prime between two squares?',
    conjecture: '\\forall n \\ge 1, \\; \\exists p \\in \\mathbb{P} : n^2 < p < (n+1)^2',
    note: 'true for every n checked',
    plot: { label: 'primes between n² and (n+1)²', f: 'n / Math.log(n)', from: 2, to: 60 },
    steps: ['\\pi(x) \\sim \\frac{x}{\\ln x}', '(n+1)^2 - n^2 = 2n + 1', '\\pi((n+1)^2) - \\pi(n^2) \\approx \\frac{n}{\\ln n}', '\\frac{n}{\\ln n} \\to \\infty'],
    end: 'Still open.',
  };
  async function film(src = EXAMPLE) {
    const sc = { ...EXAMPLE, ...(typeof src === 'string' ? JSON.parse(src) : src || {}) }, steps = (Array.isArray(sc.steps) ? sc.steps : []).slice(0, 6);
    const dur = Math.round((4 + 5 + 4.5 + steps.length * 2.4 + 2 + 3.5) * 10) / 10;
    LIVE.ops.new_project({ width: 1920, height: 1080, duration: dur, background: sc.paper, name: sc.title });
    await Fonts.ready?.([['Instrument Serif', 400, false], ['Instrument Serif', 400, true], ['JetBrains Mono', 400, false], ['Caveat', 700, false]].map(([font, weight, italic]) => ({ type: 'text', p: { font, weight, italic } })));
    const M = Math.round(S.w * .09), out = [], ink = sc.ink, acc = sc.accent;
    // a line of text hung from its left edge at X (wrapped to "w" pixels if it says so), its middle at Y
    const c2 = document.createElement('canvas').getContext('2d');
    const text = (t, x, y, o, name) => {
      const p = { text: String(t), font: 'Instrument Serif', weight: 400, size: 64, fill: ink, align: 'left', tcase: 'none', lineh: 104, spacing: -1, italic: false, ...o }, maxW = p.w; delete p.w;
      c2.font = Fonts.css({ font: p.font, weight: p.weight, italic: p.italic, size: p.size }, p.size);
      if (maxW) { const lines = []; let cur = ''; for (const wd of p.text.split(/\s+/)) { const tryL = cur ? cur + ' ' + wd : wd; if (cur && c2.measureText(tryL).width > maxW) { lines.push(cur); cur = wd; } else cur = tryL; } if (cur) lines.push(cur); p.text = lines.join('\n'); }
      const widest = Math.max(...p.text.split('\n').map(l => c2.measureText(l).width));
      const L = makeLayer('text', { ...p, x: Math.round(x + widest / 2), y: Math.round(y) }, name); out.push(L); return L; };
    const span = (L, a, b) => { L.in = Math.round(a * 1000) / 1000; L.out = Math.round(b * 1000) / 1000; return L; };
    const setIn = (L, t, d = .9) => { setKey(L, 'opacity', t, 0, 'sineOut'); setKey(L, 'opacity', t + d, 1); setKey(L, 'y', t, L.p.y + 18, 'expoOut'); setKey(L, 'y', t + d, L.p.y); return L; };
    const hair = (x0, y, w, t, name, d = 1.3) => { const R = makeLayer('rect', { x: x0, y, w: 0, h: 2, radius: 0, fill: ink }, name); setKey(R, 'w', t, 0, 'quartInOut'); setKey(R, 'x', t, x0, 'quartInOut'); setKey(R, 'w', t + d, w); setKey(R, 'x', t + d, x0 + w / 2); out.push(R); return R; };
    const chapter = (n, t) => { const N = span(text(String(n).padStart(2, '0'), M, 150, { font: 'JetBrains Mono', size: 30, spacing: 2, fill: acc }, `Chapter ${n}`), t, dur); setIn(N, t, .6); return N; };
    let t = 0;
    // 1. the question, a hairline under it
    const w0 = Math.round(S.w * .62), Q = span(text(sc.question, M, S.h * .44, { size: 92, w: w0 }, 'The question'), .3, 4); setIn(Q, .3, 1.1);
    span(hair(M, S.h * .58, Math.round(S.w * .3), 1.4, 'Rule under the question'), 1.4, 4);
    t = 4;
    // 2. the conjecture, written on; a note in the margin by hand
    span(chapter(1, t), t, t + 5); span(setIn(text('The conjecture', M, 230, { size: 56, italic: true }, 'Chapter title'), t + .2), t, t + 5);
    const C = await add({ tex: sc.conjecture, x: S.w / 2, y: S.h * .52, size: 64, color: ink, at: t + .9, per: .16, name: 'The conjecture' }); C.out = t + 5;
    if (sc.note) { const N = span(text(String(sc.note).replace(/\^\{?(\d+)\}?/g, (m, d) => [...d].map(ch => '⁰¹²³⁴⁵⁶⁷⁸⁹'[ch]).join('')), S.w * .66, S.h * .72, { font: 'Caveat', weight: 700, size: 58, fill: acc, rotation: -4 }, 'Note in the margin'), t + 3, t + 5); N.p.reveal = 0; setKey(N, 'reveal', t + 3, 0, 'linear'); setKey(N, 'reveal', t + 4.1, 1); }
    t += 5;
    // 3. the curve: hairline axes, a curve drawing itself along them, its label in mono
    span(chapter(2, t), t, t + 4.5); span(setIn(text('What the numbers say', M, 230, { size: 56, italic: true }, 'Chapter title'), t + .2), t, t + 4.5);
    const pw = Math.round(S.w * .62), ph = Math.round(S.h * .42), px = Math.round((S.w - pw) / 2), py = Math.round(S.h * .3);
    span(hair(px, py + ph, pw, t + .5, 'x axis'), t + .5, t + 4.5);
    const Y = makeLayer('rect', { x: px, y: py + ph / 2, w: 2, h: ph, radius: 0, fill: ink }, 'y axis'); setKey(Y, 'h', t + .5, 0, 'quartInOut'); setKey(Y, 'y', t + .5, py + ph, 'quartInOut'); setKey(Y, 'h', t + 1.8, ph); setKey(Y, 'y', t + 1.8, py + ph / 2); out.push(span(Y, t + .5, t + 4.5));
    let f; try { f = new Function('n', `return ${String(sc.plot?.f || 'n / Math.log(n)')};`); } catch { f = n => n / Math.log(n); }
    const a = +sc.plot?.from || 2, b = +sc.plot?.to || 60, pts = []; for (let i = 0; i <= 80; i++) { const n = a + (b - a) * i / 80; pts.push([n, +f(n) || 0]); }
    const ymax = Math.max(...pts.map(p => p[1])) || 1, d = pts.map(([n, v], i) => `${i ? 'L' : 'M'}${(100 * (n - a) / (b - a)).toFixed(2)} ${(100 - 100 * v / ymax).toFixed(2)}`).join(' ');
    const P = makeLayer('path', { x: px + pw / 2, y: py + ph / 2, w: pw, h: ph, vb: '0 0 100 100', pathd: d, stroke: acc, strokeWidth: 4, reveal: 0, fill: acc }, 'The curve');
    setKey(P, 'reveal', t + 1.6, 0, 'quartInOut'); setKey(P, 'reveal', t + 3.4, 1); out.push(span(P, t + 1.6, t + 4.5));
    span(setIn(text(String(sc.plot?.label || ''), px, py + ph + 52, { font: 'JetBrains Mono', size: 24, spacing: 1, fill: ink, w: pw * .7 }, 'Curve label'), t + 2.6, .6), t + 2.6, t + 4.5);
    t += 4.5;
    // 4. the steps, each written under the last
    if (steps.length) {
      const len = steps.length * 2.4 + 2; span(chapter(3, t), t, t + len); span(setIn(text('Why it might be true', M, 230, { size: 56, italic: true }, 'Chapter title'), t + .2), t, t + len);
      const gap = Math.min(130, (S.h * .62) / steps.length);
      for (const [i, st] of steps.entries()) { const L = await add({ tex: st, x: S.w / 2, y: Math.round(S.h * .36 + i * gap), size: 52, color: ink, at: t + .8 + i * 2.4, per: .12, name: `Step ${i + 1}` }); L.out = t + len; }
      t += len;
    }
    // 5. the last line, alone, and a rule that crosses the frame
    const E = span(text(sc.end, M, S.h * .46, { size: 110, w: Math.round(S.w * .6), italic: true }, 'Last line'), t + .3, dur); setIn(E, t + .3, 1.2);
    span(hair(0, S.h * .6, S.w, t + 1.2, 'Rule across', 1.6), t + 1.2, dur);
    // one paper texture over it all
    const G = makeLayer('adjust', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, film: 100, filmGrain: 8, filmHalo: 0, filmWeave: 0, filmFade: 0 }, 'Paper grain'); out.push(span(G, 0, dur));
    refresh();
    return { duration: dur, layers: S.layers.length, steps: steps.length };
  }

  COMMANDS.push({ group: 'Add', label: 'Add a formula…', keys: [], run: async () => {
    const tex = prompt('The formula, in TeX (for example e^{i\\pi} + 1 = 0, or \\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6})', '\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}');
    if (!tex) return; try { const L = await add({ tex }); refresh(); status(`Added ${L.name}: it writes itself on from the playhead`); } catch (e) { status(e.message); } } });
  COMMANDS.push({ group: 'File', label: 'Make a math film (example)', keys: [], run: async () => { try { const r = await film(); status(`A ${Math.round(r.duration)} second math film: a question, a conjecture, a curve and ${r.steps} steps`); } catch (e) { status(e.message); } } });
  Object.assign(LIVE.ops, {
    add_formula: async a => { const L = await add({ ...(a || {}), at: a?.at ?? time }); refresh(); return { ok: true, message: `added the formula "${String(a.tex).slice(0, 40)}"`, id: L.id }; },
    make_math_film: async a => { const r = await film(a?.script ?? a ?? EXAMPLE); return { ok: true, message: `made a ${r.duration.toFixed(1)} s math film with ${r.steps} steps`, ...r }; },
  });
  return { parse, render, add, film, EXAMPLE };
})();
