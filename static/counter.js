// Counting numbers: a text layer that shows a number counting up (or down), the staple of explainer videos (12,480
// users, $3.2m raised, 98% happy). Count up… (right-click a text layer, or the palette) asks from, to and how long,
// and keys Number from one to the other, easing to a stop, from where the playhead is. With Count on, the text's #
// is replaced by Number (or the whole text is, when it has no #), with commas between thousands (Thousands) and
// Decimals places, so "$#m" with 3.2 reads $3.2m. Number keys and eases like anything else. Agents use count_up.
const Counter = (() => {
  const KEYS = ['numOn', 'num', 'numDec', 'numSep'];
  Object.assign(DEFAULTS, { numOn: false, num: 0, numDec: 0, numSep: true });
  Object.assign(LABEL, { numOn: 'Count', num: 'Number', numDec: 'Decimals', numSep: 'Thousands' });
  PROPS.text.push(...KEYS);
  GROUPS.push(['Count', KEYS]);
  ANIM.push('num');
  const F = window.FLAGS || (window.FLAGS = new Set()); F.add('numOn'); F.add('numSep');

  const format = (v, dec, sep) => { const d = Math.max(0, Math.min(6, Math.round(+dec || 0))); let s = (+v || 0).toFixed(d);
    if (sep) { const [i, f] = s.split('.'), neg = i.startsWith('-'), digits = neg ? i.slice(1) : i; s = (neg ? '-' : '') + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f != null ? '.' + f : ''); } return s; };
  // the text as shown: its # (or all of it) the number
  function apply(o) {
    if (!o.numOn) return o;
    const n = format(o.num, o.numDec, o.numSep !== false), t = String(o.text ?? '');
    return { ...o, text: t.includes('#') ? t.replace(/#+/, n) : n };
  }
  // keys from FROM at the playhead to TO SECS later, easing to a stop
  function countUp(L, from, to, secs) {
    if (L?.type !== 'text') throw new Error('Select a text layer first');
    if (!isFinite(+from) || !isFinite(+to)) throw new Error('from and to are numbers');
    if (!(+secs > 0 && +secs <= 600)) throw new Error('seconds is more than 0, up to 600');
    const t0 = kidT(L, time), t1 = Math.min(S.dur, t0 + +secs);
    L.p.numOn = true; delete L.keys.num;
    // as many decimals as the numbers given have
    const dp = v => (String(v).split('.')[1] || '').length; if (!L.p.numDec) L.p.numDec = Math.max(dp(from), dp(to));
    setKey(L, 'num', t0, +from, 'easeOut'); setKey(L, 'num', t1, +to, 'easeOut');
    refresh(); status(`${L.name} counts from ${format(from, L.p.numDec, L.p.numSep !== false)} to ${format(to, L.p.numDec, L.p.numSep !== false)} over ${(t1 - t0).toFixed(1)} s`);
    return { from: +from, to: +to, start: t0, end: t1 };
  }
  async function ask(L) {
    const v = await UI.prompt('Count from, to, and over how many seconds', '0, 1000, 2', 'Count'); if (v == null) return;
    const m = String(v).split(/[,;\s]+/).filter(Boolean).map(Number);
    if (m.length < 2 || m.some(x => !isFinite(x))) return status('Give two numbers and the seconds, like 0, 1000, 2');
    try { countUp(L, m[0], m[1], m[2] ?? 2); } catch (e) { status(e.message); }
  }
  const items = L => L?.type === 'text' ? [{ label: 'Count up…', act: () => ask(L) }] : [];
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Animate', 'Count up: a text layer\'s number counts from one value to another', '', () => { const L = cur(); if (L?.type !== 'text') return status('Select a text layer first'); ask(L); });

  Object.assign(LIVE.ops, {
    count_up: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (a.text != null) L.p.text = String(a.text);
      if (a.decimals != null) L.p.numDec = Math.max(0, Math.min(6, Math.round(+a.decimals)));
      if (a.thousands != null) L.p.numSep = !!a.thousands;
      const was = time; if (a.at != null) time = +a.at;
      try { const r = countUp(L, a.from ?? 0, a.to, a.seconds ?? 2); return { ok: true, message: `${L.name} counts from ${r.from} to ${r.to}`, ...r }; } finally { time = was; }
    },
  });
  return { apply, format, countUp, items };
})();
