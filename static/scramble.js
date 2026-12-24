// Scramble: text that decodes into place, every letter not yet settled flickering through random characters, as in
// a hacker title, a film's code screen or a slot machine. Under Scramble on a text layer: Scramble (on or off),
// Settled % (how much of the text has decoded: key it from 0 to 100), Order (left to right, right to left or any
// order), Characters (letters, digits, symbols, ones and zeros, or blocks) and Changes /s (how fast they flicker).
// Spaces and line breaks stay where they are, and capitals scramble as capitals. Scramble in… (right-click a text
// layer, or the palette) keys it to decode over a time from the playhead. Agents use scramble_text.
const Scramble = (() => {
  const KEYS = ['scOn', 'scSweep', 'scOrder', 'scSet', 'scRate'];
  Object.assign(DEFAULTS, { scOn: false, scSweep: 100, scOrder: 'ltr', scSet: 'letters', scRate: 20 });
  Object.assign(LABEL, { scOn: 'Scramble', scSweep: 'Settled %', scOrder: 'Order', scSet: 'Characters', scRate: 'Changes /s' });
  FRAME_CHOICES.scOrder = [['ltr', 'Left to right'], ['rtl', 'Right to left'], ['random', 'Any order']];
  FRAME_CHOICES.scSet = [['letters', 'Letters'], ['digits', 'Digits'], ['symbols', 'Symbols'], ['binary', 'Ones and zeros'], ['blocks', 'Blocks']];
  PROPS.text.push(...KEYS); GROUPS.push(['Scramble', KEYS]); ANIM.push('scSweep', 'scRate');
  (window.FLAGS || (window.FLAGS = new Set())).add('scOn');
  const SETS = { letters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!#$%&*+=?@<>/\\|~^', binary: '01', blocks: '\u2588\u2593\u2592\u2591' };
  const hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 2654435761) ^ Math.imul(b + 0x7f4a7c15, 1597334677); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  // the text as shown at T: settled letters as they are, the rest a character from the set, changing RATE times a second
  function apply(o, t) {
    if (!o.scOn) return o;
    const chars = [...String(o.text ?? '')], idx = chars.map((c, i) => /\s/.test(c) ? -1 : i).filter(i => i >= 0), n = idx.length; if (!n) return o;
    const done = Math.round(Math.max(0, Math.min(100, +o.scSweep)) / 100 * n); if (done >= n) return o;
    const set = SETS[o.scSet] || SETS.letters, tick = Math.floor(t * Math.max(.1, +o.scRate || 20) + 1e-6);
    // the order letters settle in
    let order = idx.slice(); if (o.scOrder === 'rtl') order.reverse(); else if (o.scOrder === 'random') order.sort((a, b) => hash(a, 7) - hash(b, 7));
    const settled = new Set(order.slice(0, done));
    const out = chars.map((c, i) => {
      if (/\s/.test(c) || settled.has(i)) return c;
      const r = set[Math.floor(hash(i, tick) * set.length)];
      return o.scSet === 'letters' && c === c.toLowerCase() && c !== c.toUpperCase() ? r.toLowerCase() : r;
    });
    return { ...o, text: out.join('') };
  }
  // keys Settled from 0 at the playhead to 100 SECS later
  function scrambleIn(L, secs = 1.5, opts = {}) {
    if (L?.type !== 'text') throw new Error('Select a text layer first');
    if (!(+secs > 0 && +secs <= 600)) throw new Error('seconds is more than 0, up to 600');
    if (opts.set != null && !SETS[opts.set]) throw new Error(`set is ${Object.keys(SETS).join(', ')}`);
    if (opts.order != null && !FRAME_CHOICES.scOrder.some(c => c[0] === opts.order)) throw new Error('order is ltr, rtl or random');
    const t0 = kidT(L, opts.start ?? time), t1 = Math.min(S.dur, t0 + +secs);
    L.p.scOn = true; if (opts.set) L.p.scSet = opts.set; if (opts.order) L.p.scOrder = opts.order; delete L.keys.scSweep;
    setKey(L, 'scSweep', t0, 0, 'linear'); setKey(L, 'scSweep', t1, 100, 'linear');
    refresh(); status(`${L.name} decodes from ${fmtTime(t0)} to ${fmtTime(t1)}`);
    return { start: t0, end: t1 };
  }
  async function ask(L) {
    const v = await UI.prompt('Decode over how many seconds', '1.5', 'Scramble'); if (v == null) return;
    try { scrambleIn(L, +v); } catch (e) { status(e.message); }
  }
  const items = L => L?.type === 'text' ? [{ label: 'Scramble in…', act: () => ask(L) }] : [];
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Animate', 'Scramble in: the selected text decodes into place', '', () => { const L = cur(); if (L?.type !== 'text') return status('Select a text layer first'); ask(L); });
  Object.assign(LIVE.ops, {
    scramble_text: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (a.off) { L.p.scOn = false; delete L.keys.scSweep; refresh(); return { ok: true, message: `${L.name}: no scramble` }; }
      if (a.rate != null) { if (!(+a.rate > 0 && +a.rate <= 120)) throw new Error('rate is changes a second, more than 0, up to 120'); L.p.scRate = +a.rate; }
      const r = scrambleIn(L, a.seconds ?? 1.5, { set: a.set, order: a.order, start: a.start });
      return { ok: true, message: `${L.name} decodes over ${(r.end - r.start).toFixed(2)} s`, ...r };
    },
  });
  return { apply, scrambleIn, items, SETS };
})();
