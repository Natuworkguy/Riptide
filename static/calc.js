// Tables that calculate. A table cell that starts with = is a formula, worked out as a spreadsheet would: cells by
// their column letter and row number (A1 is the top left cell, header rows count), ranges (B2:B5), + - * / ^ & and
// %, the comparisons = <> < > <= >=, and the usual functions (SUM, AVERAGE, MIN, MAX, COUNT, ROUND, IF, SUMIF and
// more, in FUNCS below). A formula is read as maths, never run as code. Each cell shows its result in the look of the
// first numbers it uses: $9.50 and $29 add to $38.50, 12% and 8% to 20%, 1,200 and 800 to 2,000. TEXT(B2, "$#,##0.00")
// gives a look of its own. Word's SUM(ABOVE) and SUM(LEFT) work too (the numbers above or to the left, up to the first
// cell that holds none). A cell typed as '=5 shows =5 as words. Errors show as #DIV/0!, #VALUE!, #REF!, #NAME?,
// #NUM! and #N/A as in a spreadsheet, and a formula that needs its own result as #LOOP!.
// table.js shows the results; docx.js writes formulas to Word as its own table formula fields and reads Word's back;
// sheets.js reads a spreadsheet's formulas and table.js saves a table as a spreadsheet with its formulas kept.
const Calc = (() => {
  // ----- reading a formula -----
  const REF = /^\$?[A-Za-z]{1,3}\$?\d+(?![A-Za-z0-9_(.])/;
  function tokens(src) {
    const s = String(src).replace(/\u2212/g, '-'), out = []; let i = 0;
    while (i < s.length) {
      const ch = s[i], rest = s.slice(i); let m;
      if (/\s/.test(ch)) { i++; continue; }
      if ((m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(rest))) { out.push({ t: 'n', s: m[0], i }); i += m[0].length; continue; }
      if (ch === '"') { let j = i + 1, v = ''; for (; j < s.length; j++) { if (s[j] === '"') { if (s[j + 1] === '"') { v += '"'; j++; } else break; } else v += s[j]; }
        if (j >= s.length) throw new Error('A word in quotes is not closed'); out.push({ t: 's', s: s.slice(i, j + 1), v, i }); i = j + 1; continue; }
      if ((m = REF.exec(rest))) { out.push({ t: 'ref', s: m[0], i }); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(rest))) { out.push({ t: 'id', s: m[0], i }); i += m[0].length; continue; }
      if ((m = /^(<=|>=|<>|[-+*/^&%=<>(),;:])/.exec(rest))) { out.push({ t: 'op', s: m[0], i }); i += m[0].length; continue; }
      if (ch === '!' || ch === '[' || ch === "'") throw new Error('Formulas here reach only cells of their own table');
      throw new Error(`Riptide can't read ${ch} in a formula`);
    }
    return out;
  }
  const colNum = s => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const colName = n => { let s = ''; n++; while (n > 0) { const k = (n - 1) % 26; s = String.fromCharCode(65 + k) + s; n = (n - k - 1) / 26; } return s; };
  const refOf = s => { const m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)$/.exec(s); return { c: colNum(m[2]), r: +m[4] - 1, ac: !!m[1], ar: !!m[3] }; };
  const refText = q => `${q.ac ? '$' : ''}${colName(q.c)}${q.ar ? '$' : ''}${q.r + 1}`;
  const DIRS = new Set(['ABOVE', 'BELOW', 'LEFT', 'RIGHT']);

  function parse(src) {
    const T = tokens(String(src).replace(/^\s*=/, '')); let p = 0;
    const peek = () => T[p], is = s => T[p]?.t === 'op' && T[p].s === s, take = s => { if (!is(s)) throw new Error(`Expected ${s} in the formula`); p++; };
    const cmp = () => { let a = cat(); while (T[p]?.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(T[p].s)) { const op = T[p++].s; a = { k: 'op', op, a, b: cat() }; } return a; };
    const cat = () => { let a = add(); while (is('&')) { p++; a = { k: 'op', op: '&', a, b: add() }; } return a; };
    const add = () => { let a = mul(); while (is('+') || is('-')) { const op = T[p++].s; a = { k: 'op', op, a, b: mul() }; } return a; };
    const mul = () => { let a = pow(); while (is('*') || is('/')) { const op = T[p++].s; a = { k: 'op', op, a, b: pow() }; } return a; };
    const pow = () => { let a = una(); while (is('^')) { p++; a = { k: 'op', op: '^', a, b: una() }; } return a; };
    const una = () => { if (is('-')) { p++; return { k: 'neg', a: una() }; } if (is('+')) { p++; return una(); } return post(); };
    const post = () => { let a = prim(); while (is('%')) { p++; a = { k: 'pct', a }; } return a; };
    const prim = () => {
      const t = peek(); if (!t) throw new Error('The formula ends too soon');
      if (t.t === 'n') { p++; return { k: 'n', v: +t.s }; }
      if (t.t === 's') { p++; return { k: 's', v: t.v }; }
      if (t.t === 'ref') { p++; const a = refOf(t.s); if (is(':')) { p++; const u = peek(); if (u?.t !== 'ref') throw new Error('A range needs a cell after the :'); p++; return { k: 'range', a, b: refOf(u.s) }; } return { k: 'ref', ...a }; }
      if (t.t === 'id') { p++; const name = t.s.toUpperCase().replace(/^_XLFN\./, '');
        if (is('(')) { p++; const args = []; if (!is(')')) { do { if (is(',') || is(';') || is(')')) { args.push({ k: 'none' }); continue; } args.push(cmp()); } while ((is(',') || is(';')) && ++p); } take(')');
          if (!FUNCS[name]) return { k: 'err', v: '#NAME?', name }; return { k: 'fn', name, args }; }
        if (name === 'TRUE' || name === 'FALSE') return { k: 'b', v: name === 'TRUE' };
        if (DIRS.has(name)) return { k: 'dir', d: name };
        return { k: 'err', v: '#NAME?', name }; }
      if (is('(')) { p++; const a = cmp(); take(')'); return a; }
      throw new Error(`Riptide can't read ${t.s} there in the formula`);
    };
    const tree = cmp(); if (p < T.length) throw new Error(`Riptide can't read ${T[p].s} there in the formula`);
    return tree;
  }

  // ----- what a typed cell holds -----
  // a number as people type them in tables: signs, a currency before or after, thousands with commas, a decimal comma,
  // a percent, k, M and B, and (1,200) for a negative; with the look it was typed in
  const CUR = '$€£¥₹';
  function literal(text) {
    const s = String(text ?? '').trim();
    if (!s || s === '<' || s === '^') return { v: null };
    if (/^'/.test(s)) return { v: s.slice(1), text: true };
    if (/^(true|false)$/i.test(s)) return { v: /^true$/i.test(s) };
    const m = /^([-+−]?)\s*(\(?)\s*([$€£¥₹]?)\s*([-+−]?)\s*(\d[\d,.\s]*|\.\d+)\s*([$€£¥₹]?)\s*(%|[kKMbB]|bn)?\s*(\)?)$/.exec(s);
    if (!m || (m[2] && !m[8]) || (!m[2] && m[8]) || (m[3] && m[6])) return { v: s, text: true };
    let num = m[5].replace(/\s/g, ''), sep = false, places = 0;
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(num)) { sep = true; num = num.replace(/,/g, ''); }
    else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(num) && /,/.test(num)) { sep = true; num = num.replace(/\./g, '').replace(',', '.'); }
    else if (/^\d+,\d{1,2}$/.test(num) || /^\d+,\d{4,}$/.test(num)) num = num.replace(',', '.');
    else if (/[,\s]/.test(num) || (num.match(/\./g) || []).length > 1) return { v: s, text: true };
    const dot = num.indexOf('.'); if (dot >= 0) places = num.length - dot - 1;
    let v = +num; if (!isFinite(v)) return { v: s, text: true };
    const unit = m[7] || '', mult = { '%': .01, k: 1e3, K: 1e3, M: 1e6, b: 1e9, B: 1e9, bn: 1e9 }[unit] || 1;
    const neg = ((!!m[1] && m[1] !== '+') ? 1 : 0) ^ ((!!m[4] && m[4] !== '+') ? 1 : 0) ^ (m[2] ? 1 : 0);
    v = v * mult * (neg ? -1 : 1);
    return { v, look: { cur: m[3] || m[6] || '', after: !!m[6], sep, big: !sep && num.split('.')[0].length >= 4, places, pct: unit === '%', unit: unit === '%' ? '' : unit, mult: unit === '%' ? 1 : mult, paren: !!m[2] } };
  }

  // ----- working it out -----
  const E = v => ({ e: v }), isE = x => x && typeof x === 'object' && 'e' in x && !Array.isArray(x);
  const isArr = x => x && typeof x === 'object' && Array.isArray(x.vals);
  function num(x) {
    if (isE(x)) return x; if (isArr(x)) return x.vals.length === 1 ? num(x.vals[0]) : E('#VALUE!');
    if (x == null) return 0; if (typeof x === 'boolean') return x ? 1 : 0; if (typeof x === 'number') return x;
    const l = literal(x); return typeof l.v === 'number' ? l.v : String(x).trim() === '' ? E('#VALUE!') : E('#VALUE!');
  }
  const str = x => isE(x) ? x : isArr(x) ? (x.vals.length === 1 ? str(x.vals[0]) : E('#VALUE!')) : x == null ? '' : typeof x === 'boolean' ? (x ? 'TRUE' : 'FALSE') : typeof x === 'number' ? gen(x) : String(x);
  const bool = x => { if (isE(x)) return x; if (isArr(x)) return x.vals.length === 1 ? bool(x.vals[0]) : E('#VALUE!'); if (typeof x === 'boolean') return x; if (x == null) return false; if (typeof x === 'number') return x !== 0;
    const u = String(x).toUpperCase(); return u === 'TRUE' ? true : u === 'FALSE' ? false : E('#VALUE!'); };
  const gen = x => { if (!isFinite(x)) return '#NUM!'; const r = +x.toPrecision(15); return String(Math.abs(r) < 1e-15 ? 0 : r); };
  // every value an argument gives, ranges taken apart: [value, fromRange]
  const each = (args, f) => { for (const a of args) { if (isArr(a)) { for (const v of a.vals) { const s = f(v, true); if (s) return s; } } else { const s = f(a, false); if (s) return s; } } return null; };
  // the numbers a SUM takes: in a range only real numbers count; given directly, anything that reads as one
  function nums(args) { const out = []; const err = each(args, (v, inR) => { if (isE(v)) return v; if (inR) { if (typeof v === 'number') out.push(v); return null; }
    const n = num(v); if (isE(n)) return n; out.push(n); return null; }); return err || out; }
  const viaNums = f => args => { const n = nums(args); return isE(n) ? n : f(n); };
  // criteria as SUMIF and COUNTIF take them: ">5", "<>done", "a*", 7
  function crit(c) {
    if (typeof c === 'number' || typeof c === 'boolean') return v => v === c || (typeof v === 'string' && literal(v).v === c);
    const m = /^(<=|>=|<>|=|<|>)?(.*)$/.exec(String(c ?? '')), op = m[1] || '=', rhs = m[2], rn = literal(rhs).v;
    if (typeof rn === 'number') return v => { const x = typeof v === 'number' ? v : literal(v).v; if (typeof x !== 'number') return op === '<>'; return { '=': x === rn, '<>': x !== rn, '<': x < rn, '>': x > rn, '<=': x <= rn, '>=': x >= rn }[op]; };
    const re = new RegExp('^' + rhs.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/~\*/g, '\u0001').replace(/~\?/g, '\u0002').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/\u0001/g, '\\*').replace(/\u0002/g, '\\?') + '$', 'i');
    return v => { const s = v == null ? '' : String(typeof v === 'number' ? gen(v) : v); const hit = op === '=' || op === '<>' ? re.test(s) : null;
      if (op === '=') return hit; if (op === '<>') return !hit; const a = s.toLowerCase(), b = rhs.toLowerCase(); return { '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b }[op]; };
  }
  const round = (x, n, how) => { const k = Math.pow(10, n), y = x * k, e = 1e-9 * Math.max(1, Math.abs(y));
    const r = how === 'up' ? Math.sign(y) * Math.ceil(Math.abs(y) - e) : how === 'down' ? Math.sign(y) * Math.floor(Math.abs(y) + e) : Math.sign(y) * Math.round(Math.abs(y) + e); return r / k; };
  const two = (args, f) => { const a = num(args[0]), b = args.length > 1 && args[1]?.none !== true ? num(args[1]) : 0; return isE(a) ? a : isE(b) ? b : f(a, b); };
  const one = f => args => { const a = num(args[0]); return isE(a) ? a : f(a); };
  const txt = f => args => { const a = str(args[0]); return isE(a) ? a : f(a, args); };
  // each function: a name, and what it does with its worked-out arguments (lazy ones get them unworked: IF, IFERROR)
  const FUNCS = {
    SUM: viaNums(n => n.reduce((a, b) => a + b, 0)), PRODUCT: viaNums(n => n.reduce((a, b) => a * b, 1)),
    AVERAGE: viaNums(n => n.length ? n.reduce((a, b) => a + b, 0) / n.length : E('#DIV/0!')),
    MIN: viaNums(n => n.length ? Math.min(...n) : 0), MAX: viaNums(n => n.length ? Math.max(...n) : 0),
    MEDIAN: viaNums(n => { if (!n.length) return E('#NUM!'); const s = [...n].sort((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }),
    COUNT: args => { let k = 0; each(args, (v, inR) => { if (typeof v === 'number' || (!inR && !isE(v) && typeof num(v) === 'number' && v != null)) k++; }); return k; },
    COUNTA: args => { let k = 0; each(args, v => { if (v != null && v !== '') k++; }); return k; },
    COUNTBLANK: args => { let k = 0; each(args, v => { if (v == null || v === '') k++; }); return k; },
    ROUND: args => two(args, (x, n) => round(x, Math.trunc(n))), ROUNDUP: args => two(args, (x, n) => round(x, Math.trunc(n), 'up')),
    ROUNDDOWN: args => two(args, (x, n) => round(x, Math.trunc(n), 'down')), TRUNC: args => two(args, (x, n) => round(x, Math.trunc(n), 'down')),
    INT: one(Math.floor), ABS: one(Math.abs), SIGN: one(Math.sign), EXP: one(Math.exp),
    SQRT: one(x => x < 0 ? E('#NUM!') : Math.sqrt(x)), LN: one(x => x <= 0 ? E('#NUM!') : Math.log(x)), LOG10: one(x => x <= 0 ? E('#NUM!') : Math.log10(x)),
    LOG: args => { const a = num(args[0]), b = args.length > 1 ? num(args[1]) : 10; return isE(a) ? a : isE(b) ? b : a <= 0 || b <= 0 || b === 1 ? E('#NUM!') : Math.log(a) / Math.log(b); },
    POWER: args => two(args, (a, b) => { const r = Math.pow(a, b); return isFinite(r) ? r : E('#NUM!'); }),
    MOD: args => two(args, (a, b) => b === 0 ? E('#DIV/0!') : a - b * Math.floor(a / b)),
    PI: () => Math.PI,
    IF: (args, ev) => { const c = bool(ev(args[0])); if (isE(c)) return c; const pick = c ? args[1] : args[2]; return pick == null || pick.k === 'none' ? (c ? 0 : false) : ev(pick); },
    IFERROR: (args, ev) => { const v = ev(args[0]); return isE(v) ? (args[1] ? ev(args[1]) : '') : v; },
    AND: args => { let r = true, any = false; const e = each(args, (v, inR) => { if (inR && typeof v !== 'boolean' && typeof v !== 'number') return null; const b = bool(v); if (isE(b)) return b; any = true; r = r && b; return null; }); return e || (any ? r : E('#VALUE!')); },
    OR: args => { let r = false, any = false; const e = each(args, (v, inR) => { if (inR && typeof v !== 'boolean' && typeof v !== 'number') return null; const b = bool(v); if (isE(b)) return b; any = true; r = r || b; return null; }); return e || (any ? r : E('#VALUE!')); },
    NOT: args => { const b = bool(args[0]); return isE(b) ? b : !b; },
    CONCAT: args => { let s = ''; const e = each(args, v => { const t = str(v); if (isE(t)) return t; s += t; return null; }); return e || s; },
    CONCATENATE: args => { let s = ''; for (const a of args) { const t = str(a); if (isE(t)) return t; s += t; } return s; },
    LEN: txt(s => s.length), UPPER: txt(s => s.toUpperCase()), LOWER: txt(s => s.toLowerCase()), TRIM: txt(s => s.trim().replace(/ +/g, ' ')),
    PROPER: txt(s => s.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (m, a, b) => a + b.toUpperCase())),
    LEFT: txt((s, a) => { const n = a.length > 1 ? num(a[1]) : 1; return isE(n) ? n : n < 0 ? E('#VALUE!') : s.slice(0, n); }),
    RIGHT: txt((s, a) => { const n = a.length > 1 ? num(a[1]) : 1; return isE(n) ? n : n < 0 ? E('#VALUE!') : n === 0 ? '' : s.slice(-n); }),
    MID: txt((s, a) => { const st = num(a[1]), n = num(a[2]); return isE(st) ? st : isE(n) ? n : st < 1 || n < 0 ? E('#VALUE!') : s.substr(st - 1, n); }),
    REPT: txt((s, a) => { const n = num(a[1]); return isE(n) ? n : n < 0 ? E('#VALUE!') : s.repeat(Math.min(Math.floor(n), 1000)); }),
    VALUE: txt(s => { const l = literal(s); return typeof l.v === 'number' ? l.v : E('#VALUE!'); }),
    TEXT: args => { const v = num(args[0]), f = str(args[1]); return isE(v) ? v : isE(f) ? f : picture(v, f); },
    SUMIF: args => { const R = args[0], S2 = args[2] && isArr(args[2]) ? args[2] : R; if (!isArr(R)) return E('#VALUE!'); const ok = crit(args[1]); let s = 0;
      R.vals.forEach((v, i) => { const w = S2.vals[i]; if (ok(v) && typeof w === 'number') s += w; }); return s; },
    COUNTIF: args => { const R = args[0]; if (!isArr(R)) return E('#VALUE!'); const ok = crit(args[1]); return R.vals.filter(v => ok(v)).length; },
    AVERAGEIF: args => { const R = args[0], S2 = args[2] && isArr(args[2]) ? args[2] : R; if (!isArr(R)) return E('#VALUE!'); const ok = crit(args[1]); let s = 0, k = 0;
      R.vals.forEach((v, i) => { const w = S2.vals[i]; if (ok(v) && typeof w === 'number') { s += w; k++; } }); return k ? s / k : E('#DIV/0!'); },
  };
  const LAZY = new Set(['IF', 'IFERROR']);
  // the functions Word's own table formulas know
  const WORD = new Set(['ABS', 'AND', 'AVERAGE', 'COUNT', 'IF', 'INT', 'MAX', 'MIN', 'MOD', 'NOT', 'OR', 'PRODUCT', 'ROUND', 'SIGN', 'SUM']);

  // a sheet: the cells, as typed, worked out once each
  function sheet(R) {
    const H = R.length, W = Math.max(0, ...R.map(r => r.length)), memo = new Map(), lit = new Map();
    const raw = (r, c) => R[r]?.[c] ?? '';
    const litOf = (r, c) => { const k = r * 4096 + c; if (!lit.has(k)) lit.set(k, literal(raw(r, c))); return lit.get(k); };
    const isF = (r, c) => /^\s*=/.test(raw(r, c));
    function cell(r, c) {
      if (r < 0 || c < 0) return E('#REF!'); if (r >= H || c >= W) return null;
      if (!isF(r, c)) return litOf(r, c).v;
      const k = r * 4096 + c, m = memo.get(k); if (m === LOOP) return E('#LOOP!'); if (m) return m.v;
      memo.set(k, LOOP); let v, tree = null;
      try { tree = parse(raw(r, c)); v = ev(tree, r, c); if (isArr(v)) v = v.vals.length === 1 ? v.vals[0] : E('#VALUE!'); if (typeof v === 'number' && !isFinite(v)) v = E('#NUM!'); }
      catch (e) { v = E('#ERROR!'); v.why = e.message; }
      memo.set(k, { v, tree }); return v;
    }
    // the cells a range covers, row by row
    // (past the table's edge every cell is empty, so a range is cut there)
    const area = (a, b) => { const r0 = Math.min(a.r, b.r), c0 = Math.min(a.c, b.c), r1 = Math.min(Math.max(a.r, b.r), Math.max(H - 1, r0)), c1 = Math.min(Math.max(a.c, b.c), Math.max(W - 1, c0)), vals = [], at = [];
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { vals.push(r < H && c < W ? cell(r, c) : null); at.push([r, c]); }
      return { vals, at, rows: r1 - r0 + 1, cols: c1 - c0 + 1 }; };
    // Word's ABOVE, LEFT, BELOW and RIGHT: the numbers next to the cell that way, up to the first cell with none
    const dirCells = (d, r, c) => { const [dr, dc] = { ABOVE: [-1, 0], BELOW: [1, 0], LEFT: [0, -1], RIGHT: [0, 1] }[d], at = [];
      for (let y = r + dr, x = c + dc; y >= 0 && x >= 0 && y < H && x < W; y += dr, x += dc) { const v = cell(y, x); if (typeof v !== 'number') { if (at.length || (v != null && v !== '')) break; else continue; } at.push([y, x]); }
      return at; };
    function ev(n, r, c) {
      const go = x => ev(x, r, c);
      switch (n.k) {
        case 'n': case 's': case 'b': return n.v;
        case 'none': return null;
        case 'err': return E(n.v);
        case 'ref': return n.r >= H || n.c >= W ? null : cell(n.r, n.c);
        case 'range': return area(n.a, n.b);
        case 'dir': { const at = dirCells(n.d, r, c); return { vals: at.map(([y, x]) => cell(y, x)), at, rows: at.length, cols: 1 }; }
        case 'neg': { const a = num(go(n.a)); return isE(a) ? a : -a; }
        case 'pct': { const a = num(go(n.a)); return isE(a) ? a : a / 100; }
        case 'fn': { const f = FUNCS[n.name]; if (LAZY.has(n.name)) return f(n.args, go); const args = n.args.map(x => x.k === 'none' ? { none: true } : go(x)); for (const a of args) if (isE(a)) return a; return f(args.map(a => a?.none ? null : a), go); }
        case 'op': {
          const a = go(n.a), b = go(n.b);
          if (n.op === '&') { const x = str(a), y = str(b); return isE(x) ? x : isE(y) ? y : x + y; }
          if (['=', '<>', '<', '>', '<=', '>='].includes(n.op)) { const x = isArr(a) ? a.vals[0] : a, y = isArr(b) ? b.vals[0] : b; if (isE(x)) return x; if (isE(y)) return y;
            const cmp = compare(x, y); return { '=': cmp === 0, '<>': cmp !== 0, '<': cmp < 0, '>': cmp > 0, '<=': cmp <= 0, '>=': cmp >= 0 }[n.op]; }
          const x = num(a), y = num(b); if (isE(x)) return x; if (isE(y)) return y;
          if (n.op === '+') return x + y; if (n.op === '-') return x - y; if (n.op === '*') return x * y;
          if (n.op === '/') return y === 0 ? E('#DIV/0!') : x / y;
          if (n.op === '^') { if (x === 0 && y === 0) return E('#NUM!'); const v = Math.pow(x, y); return isFinite(v) && !isNaN(v) ? v : E('#NUM!'); }
        }
      }
      return E('#VALUE!');
    }
    // the numbers' look a result takes: that of the first numbers its formula uses
    const looked = new Map();
    function lookFor(r, c) { const k = r * 4096 + c; if (!looked.has(k)) { looked.set(k, null); cell(r, c); looked.set(k, lookOf(r, c)); } return looked.get(k); }
    function lookOf(r, c) {
      const m = memo.get(r * 4096 + c); if (!m?.tree) return null; const looks = [];
      const walk = n => { if (!n) return; if (n.k === 'fn' && n.name === 'TEXT') return;
        if (n.k === 'ref') { const L = lookAt(n.r, n.c); if (L) looks.push(L); }
        else if (n.k === 'range') { const A = area(n.a, n.b); for (const [y, x] of A.at) { const L = lookAt(y, x); if (L) looks.push(L); } }
        else if (n.k === 'dir') for (const [y, x] of dirCells(n.d, r, c)) { const L = lookAt(y, x); if (L) looks.push(L); }
        for (const k of ['a', 'b']) if (n[k] && n.k !== 'range' && n.k !== 'ref') walk(n[k]); if (n.args) n.args.forEach(walk); };
      walk(m.tree); const top = m.tree, keeps = top.k === 'ref' || top.k === 'neg' || (top.k === 'op' && (top.op === '+' || top.op === '-')) || (top.k === 'fn' && /^(SUM|AVERAGE|MIN|MAX|MEDIAN|ROUND|ROUNDUP|ROUNDDOWN|TRUNC|ABS|SUMIF|AVERAGEIF|IF|IFERROR)$/.test(top.name));
      if (!looks.length) return null;
      const L = { cur: '', after: false, sep: looks.some(l => l.sep), places: Math.max(...looks.map(l => l.places)), pct: false, paren: looks.some(l => l.paren) };
      // money takes thousands commas unless its own numbers were typed without them
      const money = looks.find(l => l.cur); if (money) { L.cur = money.cur; L.after = money.after; L.places = Math.max(...looks.filter(l => l.cur).map(l => l.places)); if (!looks.some(l => l.cur && l.big)) L.sep = true; }
      if (keeps && looks.every(l => l.pct)) L.pct = true;
      // 1.2M and 800k: the result in whichever of those fits it; with plain numbers too, in full with commas
      if (!L.pct && !L.cur && looks.some(l => l.unit)) { if (keeps && looks.every(l => l.unit)) L.units = looks.map(l => [l.unit, l.mult]); else L.sep = true; }
      return L;
    }
    const lookAt = (r, c) => { if (r < 0 || c < 0 || r >= H || c >= W) return null; if (isF(r, c)) { cell(r, c); return typeof cell(r, c) === 'number' ? lookFor(r, c) : null; } const l = litOf(r, c); return typeof l.v === 'number' ? l.look : null; };
    // what a cell shows
    function shown(r, c) {
      if (!isF(r, c)) { const s = raw(r, c); return /^\s*'/.test(s) ? s.replace(/^(\s*)'/, '$1') : s; }
      const v = cell(r, c); if (isE(v)) return v.e; if (v == null) return ''; if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; if (typeof v === 'string') return v;
      return format(v, lookFor(r, c));
    }
    const why = (r, c) => { cell(r, c); const v = memo.get(r * 4096 + c)?.v; return isE(v) ? v.why || null : null; };
    return { cell, shown, lookFor, why, dirCells, isF, H, W };
  }
  const LOOP = { loop: true };
  // numbers before words before TRUE and FALSE; words without regard to case
  function compare(x, y) {
    const rank = v => v == null ? 0 : typeof v === 'number' ? 1 : typeof v === 'string' ? 2 : 3;
    if (x == null) x = typeof y === 'string' ? '' : typeof y === 'boolean' ? false : 0; if (y == null) y = typeof x === 'string' ? '' : typeof x === 'boolean' ? false : 0;
    const a = rank(x), b = rank(y); if (a !== b) return a - b;
    if (typeof x === 'string') { const p = x.toLowerCase(), q = y.toLowerCase(); return p < q ? -1 : p > q ? 1 : 0; }
    return (+x) - (+y) > 0 ? 1 : (+x) - (+y) < 0 ? -1 : 0;
  }

  // ----- showing a number -----
  const group = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  // how many places a number with no look of its own needs: two, or enough for its first two figures when it is small
  const placesFor = x => { const a = Math.abs(x); return a === 0 || a >= 1 ? 2 : Math.min(10, Math.max(2, Math.ceil(-Math.log10(a)) + 1)); };
  function format(v, L) {
    if (!L) { if (Number.isInteger(+v.toPrecision(15))) return gen(v); const p = placesFor(v); return trimZ(round(v, p).toFixed(p), 0); }
    if (L.units) { const us = [...L.units].sort((a, b) => b[1] - a[1]), u = us.find(q => Math.abs(v) >= q[1]) || us[us.length - 1], x = v / u[1];
      return (x < 0 ? '-' : '') + trimZ(Math.abs(round(x, 2)).toFixed(2), 0) + u[0]; }
    let x = L.pct ? v * 100 : v;
    let places = L.places; const exact = p => Math.abs(round(x, p) - x) < 1e-9 * Math.max(1, Math.abs(x));
    if (L.cur) { if (!exact(places)) places = Math.max(places, 2); }
    else if (!exact(places)) { const top = Math.max(places + 2, placesFor(x)); while (places < top && !exact(places)) places++; }
    const neg = round(x, places) < 0; x = Math.abs(round(x, places));
    let s = x.toFixed(places); if (!L.cur && places > L.places) s = trimZ(s, L.places);
    if (L.sep) { const [i, f] = s.split('.'); s = group(i) + (f != null ? '.' + f : ''); }
    s = (L.cur && !L.after ? L.cur : '') + s + (L.unit || '') + (L.pct ? '%' : '') + (L.cur && L.after ? ' ' + L.cur : '');
    return neg ? (L.paren ? `(${s})` : '-' + s) : s;
  }
  const trimZ = (s, keep) => { if (!s.includes('.')) return s; let [i, f] = s.split('.'); while (f.length > keep && f.endsWith('0')) f = f.slice(0, -1); return f ? `${i}.${f}` : i; };
  // TEXT's pictures: "0", "0.00", "#,##0", "$#,##0.00", "0%", "0.0%", words in quotes before and after
  function picture(v, f) {
    const code = String(f); let i = 0, pre = '', post = '', body = '', seen = false;
    while (i < code.length) { const ch = code[i];
      if (ch === '"') { const j = code.indexOf('"', i + 1); const lit = code.slice(i + 1, j < 0 ? code.length : j); if (seen) post += lit; else pre += lit; i = j < 0 ? code.length : j + 1; continue; }
      if (ch === '\\') { if (seen) post += code[i + 1] || ''; else pre += code[i + 1] || ''; i += 2; continue; }
      if (/[0#?,.]/.test(ch) && (!seen || !post)) { body += ch; seen = true; i++; continue; }
      if (seen) post += ch; else pre += ch; i++; }
    if (!body) return pre + post;
    const pct = /%/.test(pre + post), [ip, fp = ''] = body.split('.'), places = (fp.match(/[0#?]/g) || []).length, minF = (fp.match(/0/g) || []).length, sep = /[0#?],[0#?]/.test(ip), minI = (ip.match(/0/g) || []).length;
    let x = pct ? v * 100 : v; const neg = round(x, places) < 0; x = Math.abs(round(x, places));
    let s = x.toFixed(places), [a, b] = s.split('.');
    if (b != null) { while (b.length > minF && b.endsWith('0')) b = b.slice(0, -1); }
    if (minI === 0 && a === '0') a = ''; while (a.length < minI) a = '0' + a; if (sep) a = group(a);
    s = a + (b ? '.' + b : '');
    return (neg ? '-' : '') + pre + s + post;
  }

  // ----- formulas into and out of other programs -----
  // rewrite each cell reference of a formula: f({r, c, ar, ac}) gives the new one, or null for #REF!
  function remap(src, f) {
    const s = String(src), T = tokens(s.replace(/^\s*=/, '')), off = s.length - s.replace(/^\s*=/, '').length; let out = '', at = 0;
    for (const t of T) { if (t.t !== 'ref') continue; const q = f(refOf(t.s)); out += s.slice(at, t.i + off) + (q && q.r >= 0 && q.c >= 0 ? refText(q) : '#REF!'); at = t.i + off + t.s.length; }
    return out + s.slice(at);
  }
  // a formula copied DR rows down and DC columns along (a spreadsheet's shared formulas): $ parts stay
  const copied = (src, dr, dc) => remap(src, q => ({ ...q, r: q.ar ? q.r : q.r + dr, c: q.ac ? q.c : q.c + dc }));
  // a formula whose table starts DR rows and DC columns further on: every reference moves
  const moved = (src, dr, dc) => remap(src, q => ({ ...q, r: q.r + dr, c: q.c + dc }));
  // can Riptide work this out? (a spreadsheet's formula may reach other sheets or use functions Riptide lacks)
  function known(src) { try { const bad = n => !n ? false : n.k === 'err' ? true : (n.a && bad(n.a)) || (n.b && n.k !== 'range' && bad(n.b)) || (n.args || []).some(bad); return !bad(parse(src)); } catch (_) { return false; } }
  // a formula as a spreadsheet writes it: no =, Word's ABOVE and LEFT as the cells they cover, commas between
  function forSheet(src, R, r, c) {
    const s = String(src).replace(/^\s*=/, ''), T = tokens(s), S0 = sheet(R); let out = '', at = 0;
    T.forEach((t, i) => { let rep = null; const call = T[i + 1]?.t === 'op' && T[i + 1].s === '(';
      if (t.t === 'id' && !call && DIRS.has(t.s.toUpperCase())) { const cells = S0.dirCells(t.s.toUpperCase(), r, c); rep = cells.length ? cells.length === 1 ? refText({ r: cells[0][0], c: cells[0][1] }) : `${refText({ r: Math.min(...cells.map(x => x[0])), c: Math.min(...cells.map(x => x[1])) })}:${refText({ r: Math.max(...cells.map(x => x[0])), c: Math.max(...cells.map(x => x[1])) })}` : '0'; }
      else if (t.t === 'op' && t.s === ';') rep = ',';
      else if (t.t === 'id' && /^(CONCAT)$/i.test(t.s)) rep = '_xlfn.CONCAT';
      if (rep != null) { out += s.slice(at, t.i) + rep; at = t.i + t.s.length; } });
    return out + s.slice(at);
  }
  // a formula as Word's table formula field, with a number picture for its look; null when Word can't work it out
  function forWord(src, look) {
    let tree; try { tree = parse(src); } catch (_) { return null; }
    const ok = n => !n ? true : n.k === 'fn' ? WORD.has(n.name) && n.args.every(ok) : n.k === 's' || n.k === 'err' || (n.k === 'op' && n.op === '&') ? false : ['a', 'b'].every(k => n.k === 'range' || n.k === 'ref' || ok(n[k]));
    if (!ok(tree)) return null;
    const body = String(src).replace(/^\s*=\s*/, '').replace(/;/g, ',');
    let pic = ''; if (look && !look.pct && !look.unit && (look.cur || look.sep || look.places)) pic = ` \\# "${look.cur && !look.after ? look.cur : ''}${look.sep ? '#,##0' : '0'}${look.places ? '.' + '0'.repeat(look.places) : ''}${look.cur && look.after ? ' ' + look.cur : ''}"`;
    return ` =${body}${pic} `;
  }
  // Word's formula field as a formula: the switches after it taken off
  const fromWord = instr => { const s = String(instr).trim().replace(/\\[#*@!]\s*("[^"]*"|\S+)?/g, '').trim(); return s.startsWith('=') ? s.replace(/^=\s*/, '=') : null; };
  // a spreadsheet's number picture for a look
  function sheetPicture(look) {
    if (!look) return null; const d = look.places ? '.' + '0'.repeat(look.places) : '';
    if (look.pct) return `0${d}%`;
    const core = `${look.sep || look.cur ? '#,##0' : '0'}${d}`;
    if (look.cur) return look.cur === '$' ? (look.after ? `${core} $` : `$${core}`) : look.after ? `${core} \\${look.cur}` : `\\${look.cur}${core}`;
    return look.sep || look.places ? core : null;
  }

  return { tokens, parse, literal, sheet, format, picture, remap, copied, moved, known, forSheet, forWord, fromWord, sheetPicture, colName, colNum, FUNCS, isFormula: s => /^\s*=/.test(String(s ?? '')) };
})();
if (typeof module !== 'undefined') module.exports = Calc;
