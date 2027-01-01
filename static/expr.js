// ---------- Expressions: a property worked out from a small formula ----------
// A layer can drive any of its numbers with a formula, written as lines of "property = formula" in its Expressions
// section: "rotation = time * 90", "x = wiggle(2, 30)", "opacity = loop('pingpong')", "y = layer('Ball', 'y') + 40".
// The formula sees the value its keyframes give (value), the time, and the layer's other numbers, and what it makes
// replaces that value at every frame, in the preview and in every export. Formulas are read by a small reader of
// their own, not run as code: numbers, + - * / % ^, comparisons, && || ! and ? :, and the functions below, nothing
// else, so a project from anyone is safe to open.
const Expr = (() => {
  const FN = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
    abs: Math.abs, min: Math.min, max: Math.max, floor: Math.floor, ceil: Math.ceil, round: (v, d = 0) => { const k = 10 ** d; return Math.round(v * k) / k; },
    sqrt: Math.sqrt, pow: Math.pow, exp: Math.exp, log: Math.log, sign: Math.sign,
    clamp: (v, a, b) => Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b)), lerp: (a, b, k) => a + (b - a) * k, mix: (a, b, k) => a + (b - a) * k,
    degrees: r => r * 180 / Math.PI, radians: d => d * Math.PI / 180,
    // map X from X0..X1 onto Y0..Y1, held at the ends: straight, or eased in and out
    linear: (x, x0, x1, y0, y1) => { const k = x1 === x0 ? 1 : Math.min(1, Math.max(0, (x - x0) / (x1 - x0))); return y0 + (y1 - y0) * k; },
    ease: (x, x0, x1, y0, y1) => { let k = x1 === x0 ? 1 : Math.min(1, Math.max(0, (x - x0) / (x1 - x0))); k = k * k * (3 - 2 * k); return y0 + (y1 - y0) * k; },
    step: (edge, x) => x < edge ? 0 : 1,
  };
  const CONST = { PI: Math.PI, E: Math.E, true: 1, false: 0 };

  // ----- reading a formula -----
  function tokens(src) {
    const out = [], re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(&&|\|\||==|!=|<=|>=|[-+*/%^()<>!?:,]))/y;
    let i = 0; src = String(src);
    while (i < src.length) {
      if (/^\s*$/.test(src.slice(i))) break;
      re.lastIndex = i; const m = re.exec(src); if (!m) throw new Error(`can't read "${src.slice(i).trim().slice(0, 12)}"`);
      i = re.lastIndex;
      if (m[1] != null) out.push({ t: 'n', v: +m[1] }); else if (m[2] != null) out.push({ t: 'id', v: m[2] });
      else if (m[3] != null) out.push({ t: 's', v: m[3].slice(1, -1).replace(/\\(.)/g, '$1') }); else out.push({ t: 'op', v: m[4] });
    }
    return out;
  }
  // precedence climbing: ?: then || && then comparisons then + - then * / % then ^ then unary
  function parse(src) {
    const T = tokens(src); let i = 0;
    const peek = () => T[i], eat = v => { if (T[i]?.v === v) { i++; return true; } return false; };
    const need = v => { if (!eat(v)) throw new Error(`expected "${v}"${T[i] ? ` before "${T[i].v}"` : ' at the end'}`); };
    const BIN = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
    function ternary() { const c = binary(0); if (eat('?')) { const a = ternary(); need(':'); const b = ternary(); return { k: '?', c, a, b }; } return c; }
    function binary(lv) {
      if (lv === BIN.length) return power();
      let l = binary(lv + 1);
      while (peek()?.t === 'op' && BIN[lv].includes(peek().v)) { const op = T[i++].v; l = { k: 'b', op, l, r: binary(lv + 1) }; }
      return l;
    }
    function power() { const b = unary(); if (eat('^')) return { k: 'b', op: '^', l: b, r: power() }; return b; }
    function unary() { if (eat('-')) return { k: 'u', op: '-', a: unary() }; if (eat('+')) return unary(); if (eat('!')) return { k: 'u', op: '!', a: unary() }; return atom(); }
    function atom() {
      const t = T[i++]; if (!t) throw new Error('the formula ends too soon');
      if (t.t === 'n') return { k: 'n', v: t.v };
      if (t.t === 's') return { k: 's', v: t.v };
      if (t.v === '(') { const e = ternary(); need(')'); return e; }
      if (t.t === 'id') {
        if (eat('(')) { const args = []; if (!eat(')')) { do args.push(ternary()); while (eat(',')); need(')'); } return { k: 'f', name: t.v, args }; }
        return { k: 'v', name: t.v };
      }
      throw new Error(`unexpected "${t.v}"`);
    }
    const e = ternary(); if (i < T.length) throw new Error(`unexpected "${T[i].v}"`);
    return e;
  }
  const PARSED = new Map();
  const compiled = src => { let p = PARSED.get(src); if (!p) { try { p = { ast: parse(src) }; } catch (e) { p = { err: e.message }; } PARSED.set(src, p); if (PARSED.size > 500) PARSED.delete(PARSED.keys().next().value); } return p; };

  // ----- smooth noise, the same at every run: a layer and a property give their own -----
  const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  const rnd = (seed, i) => { let x = (seed ^ Math.imul(i | 0, 2654435761)) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; x = Math.imul(x, 3266489917) >>> 0; x ^= x >>> 16; return (x >>> 0) / 4294967296 * 2 - 1; };
  const noise1 = (seed, x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return rnd(seed, i) * (1 - u) + rnd(seed, i + 1) * u; };
  function fractal(seed, x, oct = 1) { let s = 0, a = 1, n = 0, f = 1; for (let o = 0; o < Math.max(1, Math.min(6, oct)); o++) { s += noise1(seed + o * 101, x * f) * a; n += a; a *= .5; f *= 2; } return s / n; }

  // ----- working one out -----
  const busy = new Set();
  function run(node, C) {
    switch (node.k) {
      case 'n': return node.v;
      case 's': return node.v;
      case 'v': {
        if (node.name in C.vars) return C.vars[node.name];
        if (node.name in CONST) return CONST[node.name];
        // the layer's other numbers, as their keyframes give them
        if (node.name in C.o && typeof C.o[node.name] === 'number') return C.o[node.name];
        throw new Error(`no "${node.name}" here`);
      }
      case 'u': { const a = run(node.a, C); return node.op === '-' ? -a : a ? 0 : 1; }
      case '?': return run(node.c, C) ? run(node.a, C) : run(node.b, C);
      case 'b': {
        if (node.op === '&&') return run(node.l, C) && run(node.r, C) ? 1 : 0;
        if (node.op === '||') return run(node.l, C) || run(node.r, C) ? 1 : 0;
        const a = run(node.l, C), b = run(node.r, C);
        switch (node.op) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return b === 0 ? 0 : a / b;
          case '%': return b === 0 ? 0 : ((a % b) + b) % b; case '^': return Math.pow(a, b);
          case '==': return a === b ? 1 : 0; case '!=': return a !== b ? 1 : 0;
          case '<': return a < b ? 1 : 0; case '>': return a > b ? 1 : 0; case '<=': return a <= b ? 1 : 0; case '>=': return a >= b ? 1 : 0;
        }
        throw new Error(`unknown "${node.op}"`);
      }
      case 'f': {
        const A = () => node.args.map(n => run(n, C)), name = node.name;
        if (name === 'wiggle') { const [freq = 1, amt = 10, oct = 1, seed = 0] = A(); return C.value + fractal(C.seed + seed * 7919, C.t * freq, oct) * amt; }
        if (name === 'noise') { const [x = C.t, seed = 0] = A(); return fractal(C.seed + seed * 7919, x, 1); }
        if (name === 'random') { const [lo = 0, hi = 1, seed = 0] = A(); return lo + (rnd(C.seed + seed * 7919, 1) + 1) / 2 * (hi - lo); }
        if (name === 'loop') return loop(C, A()[0] ?? 'cycle');
        if (name === 'valueAt') { const [t] = A(); return keyed(C.L, C.prop, t); }
        if (name === 'layer') {
          // another layer's number at this moment (or, with a third argument, at that time)
          const [ref, prop = 'x', when] = A(), O = layerRef(ref);
          if (!O) throw new Error(`no layer called "${ref}"`);
          if (busy.has(O.id)) return keyed(O, prop, when ?? C.t);
          return state(O, when ?? C.t)[prop] ?? 0;
        }
        if (name === 'beat') { const ts = typeof beatTimes === 'function' ? beatTimes() : []; let last = null; for (const b of ts) if (b <= C.t) last = b; return last == null ? 99 : C.t - last; }
        const f = FN[name]; if (!f) throw new Error(`no function "${name}"`);
        return f(...A());
      }
    }
    throw new Error('can\'t work that out');
  }
  const keyed = (L, prop, t) => { const v = val(L, prop, t); return typeof v === 'number' ? v : +v || 0; };
  // the keyframes played again past the last one: over and over, back and forth, or each time carrying on from where
  // the last run ended
  function loop(C, how) {
    const ks = C.L.keys[C.prop]; if (!ks || ks.length < 2) return C.value;
    const a = ks[0].t, b = ks[ks.length - 1].t, span = b - a; if (span <= 0 || C.t <= b) return C.value;
    const n = Math.floor((C.t - a) / span), f = (C.t - a) - n * span;
    if (how === 'pingpong') return keyed(C.L, C.prop, n % 2 ? b - f : a + f);
    if (how === 'offset') return keyed(C.L, C.prop, a + f) + n * (keyed(C.L, C.prop, b) - keyed(C.L, C.prop, a));
    return keyed(C.L, C.prop, a + f);
  }
  // a layer's formulas, as lines: "prop = formula"; a line starting with // is a note
  function lines(text) {
    const out = [];
    for (const raw of String(text || '').split('\n')) {
      const s = raw.trim(); if (!s || s.startsWith('//')) continue;
      const m = s.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
      out.push(m ? { prop: m[1], src: m[2] } : { bad: s });
    }
    return out;
  }
  const ERR = new Map();
  function apply(L, t, o) {
    if (!L.ex || busy.has(L.id)) return o;
    busy.add(L.id); const errs = [];
    try {
      const idx = S.layers.length - S.layers.indexOf(L);
      for (const ln of lines(L.ex)) {
        if (ln.bad) { errs.push(`"${ln.bad}" needs to read property = formula`); continue; }
        const bad = check(ln.src); if (bad) { errs.push(`${ln.prop}: ${bad}`); continue; } const P = compiled(ln.src);
        if (!(ln.prop in o) || typeof o[ln.prop] !== 'number') { errs.push(`${ln.prop}: not a number this layer has`); continue; }
        const C = { L, prop: ln.prop, t, o, value: o[ln.prop], seed: hash(L.id + ':' + ln.prop),
          vars: { time: t, t, value: o[ln.prop], frame: Math.round(t * FPS), fps: FPS, duration: S.dur, index: idx, inPoint: lin(L), outPoint: lout(L), width: S.w, height: S.h } };
        try { const v = run(P.ast, C); if (typeof v === 'number' && isFinite(v)) o[ln.prop] = v; else errs.push(`${ln.prop}: that works out to no number`); }
        catch (e) { errs.push(`${ln.prop}: ${e.message}`); }
      }
    } finally { busy.delete(L.id); }
    if (errs.length) ERR.set(L.id, errs); else ERR.delete(L.id);
    return o;
  }
  // a formula on its own, to check it: its error, or nothing
  const SPECIAL = ['wiggle', 'noise', 'random', 'loop', 'valueAt', 'layer', 'beat'];
  function unknownFn(n) {
    if (!n || typeof n !== 'object') return null;
    if (n.k === 'f' && !FN[n.name] && !SPECIAL.includes(n.name)) return n.name;
    for (const c of [n.a, n.b, n.c, n.l, n.r, ...(n.args || [])]) { const u = unknownFn(c); if (u) return u; }
    return null;
  }
  const check = src => { const P = compiled(src); if (P.err) return P.err; const u = unknownFn(P.ast); return u ? `no function "${u}"` : null; };

  // ----- the inspector's section -----
  const EXAMPLES = [['Wiggle', 'x = wiggle(2, 20)'], ['Spin', 'rotation = time * 90'], ['Loop the keys', 'scale = loop(\'cycle\')'], ['Pulse', 'opacity = 0.6 + 0.4 * sin(time * 6)'], ['Follow a layer', 'x = layer(\'Name\', \'x\') + 100']];
  function panelHTML(L) {
    if (L.type === 'camera') return '';
    const errs = ERR.get(L.id) || [];
    return `<div class="sec"><div class="sech">Expressions</div>
      <div class="grid"><textarea class="exprbox" data-expr spellcheck="false" rows="${Math.max(2, Math.min(8, String(L.ex || '').split('\n').length + 1))}" placeholder="x = wiggle(2, 20)&#10;rotation = time * 90">${esc(L.ex || '')}</textarea></div>
      ${errs.length ? `<p class="note exprerr">${errs.map(esc).join('<br>')}</p>` : ''}
      <div class="btnrow wide exprex">${EXAMPLES.map(([l, s]) => `<button class="tb small" data-exadd="${esc(s)}" title="${esc(s)}">${l}</button>`).join('')}</div>
      <p class="note">One line each: a property, =, and a formula. It sees <b>value</b> (what the keyframes give), <b>time</b>, the layer's other numbers, and wiggle, loop, linear, ease, noise, random, layer('Name', 'x'), beat() and the usual maths.</p></div>`;
  }
  document.head.append(Object.assign(document.createElement('style'), { textContent: `
#props .exprbox{grid-column:1/-1;width:100%;box-sizing:border-box;min-height:52px;resize:vertical;padding:8px 10px;border-radius:var(--r);border:1px solid var(--line-2);background:var(--field);color:var(--text);font:12px/1.5 var(--mono)}
#props .exprerr{color:var(--danger);margin:6px 0}
#props .exprex{flex-wrap:wrap;gap:6px;margin:8px 0;justify-content:flex-start}
#props .exprex .tb{flex:0 0 auto}
#props .row.driven>label{color:var(--accent)}
` }));
  const Pn = document.getElementById('props');
  Pn?.addEventListener('input', e => {
    const box = e.target.closest?.('[data-expr]'); if (!box) return; const L = cur(); if (!L) return;
    const v = box.value; if (v.trim()) L.ex = v; else delete L.ex; render();
  });
  Pn?.addEventListener('click', e => {
    const b = e.target.closest?.('[data-exadd]'); if (!b) return; const L = cur(); if (!L) return; e.stopPropagation();
    L.ex = (L.ex ? L.ex.replace(/\s*$/, '\n') : '') + b.dataset.exadd; refresh();
  });

  // ----- agents -----
  Object.assign(LIVE.ops, {
    set_expression: a => {
      const L = layerRef(a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      const prop = String(a.property || '').trim(); if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(prop)) throw new Error('Give the property, such as x, rotation or opacity');
      const kept = lines(L.ex).filter(l => l.prop !== prop).map(l => l.bad ?? `${l.prop} = ${l.src}`);
      if (a.expression != null && String(a.expression).trim()) {
        const err = check(a.expression); if (err) throw new Error(`That formula doesn't read: ${err}`);
        if (typeof state(L, time)[prop] !== 'number') throw new Error(`${L.name} has no number called ${prop}`);
        kept.push(`${prop} = ${String(a.expression).trim()}`);
      }
      const before = L.ex;
      if (kept.length) L.ex = kept.join('\n'); else delete L.ex;
      const o = state(L, time), mine = (ERR.get(L.id) || []).filter(e => e.startsWith(prop + ':'));
      if (a.expression != null && String(a.expression).trim() && mine.length) {
        if (before == null) delete L.ex; else L.ex = before; state(L, time);
        throw new Error(`That formula doesn't work here: ${mine[0].slice(prop.length + 2)}`);
      }
      refresh(); const errs = ERR.get(L.id) || [];
      return { ok: !errs.length, message: errs.length ? errs.join('; ') : a.expression ? `${L.name}'s ${prop} follows ${String(a.expression).trim()}` : `${L.name}'s ${prop} has no formula now`,
        expressions: L.ex || '', value_now: typeof o[prop] === 'number' ? Math.round(o[prop] * 1000) / 1000 : null };
    },
  });

  const drives = (L, prop) => lines(L.ex).some(l => l.prop === prop && !check(l.src));
  return { apply, check, drives, lines, panelHTML, parse, errors: id => ERR.get(id) || [] };
})();
