// Counting numbers: a text layer that shows a number counting up (or down), the staple of explainer videos (12,480
// users, $3.2m raised, 98% happy). Count up… (right-click a text layer, or the palette) asks from, to and how long,
// and keys Number from one to the other, easing to a stop, from where the playhead is. With Count on, the text's #
// is replaced by Number (or the whole text is, when it has no #), with commas between thousands (Thousands) and
// Decimals places, so "$#m" with 3.2 reads $3.2m. Number keys and eases like anything else. Show as can also read
// Number as seconds on a clock (1:05, 1:05.3 or 0:01:05). Timers (the palette): Countdown timer adds a clock counting
// down to nothing over the time you give, Count-up timer one counting up, and Progress bar a bar that fills across the
// bottom of the frame over the whole timeline (or the selected layer's time). Agents use count_up and timer.
const Counter = (() => {
  const KEYS = ['numOn', 'num', 'numFmt', 'numDec', 'numSep'];
  Object.assign(DEFAULTS, { numOn: false, num: 0, numFmt: 'number', numDec: 0, numSep: true });
  Object.assign(LABEL, { numOn: 'Count', num: 'Number', numFmt: 'Show as', numDec: 'Decimals', numSep: 'Thousands' });
  FRAME_CHOICES.numFmt = [['number', 'A number'], ['clock', 'Minutes and seconds (1:05)'], ['clockt', 'With tenths (1:05.3)'], ['hms', 'Hours too (0:01:05)']];
  PROPS.text.push(...KEYS);
  GROUPS.push(['Count', KEYS]);
  ANIM.push('num');
  const F = window.FLAGS || (window.FLAGS = new Set()); F.add('numOn'); F.add('numSep');

  const format = (v, dec, sep) => { const d = Math.max(0, Math.min(6, Math.round(+dec || 0))); let s = (+v || 0).toFixed(d);
    if (sep) { const [i, f] = s.split('.'), neg = i.startsWith('-'), digits = neg ? i.slice(1) : i; s = (neg ? '-' : '') + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f != null ? '.' + f : ''); } return s; };
  // the text as shown: its # (or all of it) the number
  // seconds on a clock: m:ss, m:ss.t or h:mm:ss (a countdown shows the second begun, so it reads 0:01 to its last
  // moment; anything else the seconds gone by)
  function clock(v, fmt, up = false) {
    const neg = v < 0, a = Math.abs(+v || 0), tenths = fmt === 'clockt', s = tenths ? (up ? Math.ceil(a * 10 - 1e-6) : Math.floor(a * 10 + 1e-6)) / 10 : up ? Math.ceil(a - 1e-6) : Math.floor(a + 1e-6), h = Math.floor(s / 3600), m = Math.floor(s / 60) % (fmt === 'hms' ? 60 : 1e9), sec = s - Math.floor(s / 60) * 60;
    const ss = tenths ? sec.toFixed(1).padStart(4, '0') : String(Math.round(sec)).padStart(2, '0');
    return (neg ? '-' : '') + (fmt === 'hms' ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`);
  }
  function apply(o) {
    if (!o.numOn) return o;
    const n = o.numFmt && o.numFmt !== 'number' ? clock(o.num, o.numFmt, o.numRound === 'up') : format(o.num, o.numDec, o.numSep !== false), t = String(o.text ?? '');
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

  // ----- timers -----
  const r3 = v => Math.round(v * 1000) / 1000;
  function timer(kind, secs, o = {}) {
    const t0 = Math.max(0, Math.min(S.dur, o.at ?? time)), m = Math.min(S.w, S.h);
    if (kind === 'bar') {
      const L0 = o.layer != null ? S.layers.find(l => String(l.id) === String(o.layer) || l.name === o.layer) : null;
      const a = L0 ? lin(L0) : 0, b = L0 ? lout(L0) : S.dur, h = Math.max(2, Math.round(+o.thickness || m * .012)), W = S.w, y = o.top ? h / 2 : S.h - h / 2;
      commit(); const L = makeLayer('rect', { ...(NEW_LAYER.rect || {}), x: 0, y, w: 0, h, radius: 0, fill: o.color || '#ff3b5c', strokeWidth: 0 }, 'Progress bar'); L.in = a; L.out = b;
      setKey(L, 'w', a, 0, 'linear'); setKey(L, 'w', b, W, 'linear'); setKey(L, 'x', a, 0, 'linear'); setKey(L, 'x', b, W / 2, 'linear'); sel = L.id; refresh(true);
      return { layer: L.id, name: L.name, from: r3(a), to: r3(b) };
    }
    const n = Math.max(.5, Math.min(36000, +secs || 10)), down = kind !== 'up', end = Math.min(S.dur, t0 + n), fmt = o.format || (n >= 3600 ? 'hms' : 'clock');
    // (a timer longer than what is left of the timeline stops where the timeline does, at the time it has reached)
    commit(); const L = makeLayer('text', { ...(NEW_LAYER.text || {}), text: '#', size: Math.round(m * .14), x: S.w / 2, y: S.h / 2, fill: '#ffffff', weight: 800, numOn: true, numFmt: fmt, num: down ? n : 0, otf: 'tnum', ...(down ? { numRound: 'up' } : {}) }, down ? 'Countdown' : 'Timer');
    L.in = t0; L.out = down ? Math.min(S.dur, end + 1) : end; delete L.keys.num; setKey(L, 'num', t0, down ? n : 0, 'linear'); setKey(L, 'num', end, down ? n - (end - t0) : end - t0, 'linear'); sel = L.id; refresh(true);
    return { layer: L.id, name: L.name, from: r3(t0), to: r3(end), seconds: r3(end - t0), format: fmt };
  }
  addCmd('Animate', 'Countdown timer…', '', async () => { const v = await UI.prompt('Count down from how many seconds (or m:ss)', '10', 'Add'); if (v == null) return; const m = /^(\d+):(\d+)$/.exec(String(v).trim()), s = m ? +m[1] * 60 + +m[2] : +v; if (!(s > 0)) return status('Give seconds, like 10, or minutes and seconds, like 1:30'); const r = timer('down', s); status(`A ${r.seconds} s countdown from the playhead`); });
  addCmd('Animate', 'Count-up timer…', '', async () => { const v = await UI.prompt('Count up for how many seconds (or m:ss)', '10', 'Add'); if (v == null) return; const m = /^(\d+):(\d+)$/.exec(String(v).trim()), s = m ? +m[1] * 60 + +m[2] : +v; if (!(s > 0)) return status('Give seconds, like 10'); const r = timer('up', s); status(`A ${r.seconds} s timer from the playhead`); });
  addCmd('Animate', 'Progress bar', '', () => { const L = cur(), r = timer('bar', 0, { layer: L && L.type !== 'rect' ? L.id : null }); status(`A bar that fills from ${r.from.toFixed(1)} s to ${r.to.toFixed(1)} s`); });
  Object.assign(LIVE.ops, {
    timer: a => {
      const kind = a?.kind || 'down'; if (!['down', 'up', 'bar'].includes(kind)) throw new Error('kind is down, up or bar');
      if (a.format != null && !FRAME_CHOICES.numFmt.some(q => q[0] === a.format)) throw new Error(`format is ${FRAME_CHOICES.numFmt.map(q => q[0]).join(', ')}`);
      if (a.color != null && !/^#[0-9a-f]{6}$/i.test(a.color)) throw new Error('color is a colour such as #ff3b5c');
      return { ok: true, ...timer(kind, a.seconds, a) };
    },
    count_up: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (a.text != null) L.p.text = String(a.text);
      if (a.decimals != null) L.p.numDec = Math.max(0, Math.min(6, Math.round(+a.decimals)));
      if (a.thousands != null) L.p.numSep = !!a.thousands;
      if (a.format != null) { if (!FRAME_CHOICES.numFmt.some(q => q[0] === a.format)) throw new Error(`format is ${FRAME_CHOICES.numFmt.map(q => q[0]).join(', ')}`); L.p.numFmt = a.format; }
      const was = time; if (a.at != null) time = +a.at;
      try { const r = countUp(L, a.from ?? 0, a.to, a.seconds ?? 2); return { ok: true, message: `${L.name} counts from ${r.from} to ${r.to}`, ...r }; } finally { time = was; }
    },
  });
  return { apply, format, clock, countUp, items, timer };
})();
