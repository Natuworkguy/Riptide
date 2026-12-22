// Captions: the bold words that pop up in time with what is said, the way short videos caption their dialogue.
// Each caption is a text layer of its own, a word or a few at a time, inside one group called Captions, coming in
// with a pop. The words come from text typed in (timed by a speaking rate, or spread between a start and an end),
// from lines with their own start times, or from what the characters in the 3D worlds say, timed the way their
// mouths move. A word in *stars* is drawn in the accent colour. Making captions again replaces the ones made before.
const Captions = (() => {
  const STYLES = {
    pop: { label: 'Pop: a word at a time, white with a thick black outline', words: 1, font: 'Anton', weight: 400, fill: '#ffffff',
      stroke: '#000000', line: .11, tcase: 'upper', size: .105, shadow: 0, tin: 'pop', tinDur: .16, toutDur: 0 },
    punch: { label: 'Punch: two or three words, outlined, the starred word in yellow', words: 3, font: 'Archivo Black', weight: 400, fill: '#ffffff',
      stroke: '#000000', line: .1, tcase: 'upper', size: .068, shadow: 0, tin: 'pop', tinDur: .14, toutDur: 0 },
    clean: { label: 'Clean: a short line at a time with a soft shadow', words: 6, font: 'Inter', weight: 800, fill: '#ffffff',
      stroke: '', line: 0, tcase: 'none', size: .048, shadow: 22, tin: 'fade', tinDur: .12, toutDur: .1 },
  };
  const STYLE_LIST = Object.entries(STYLES).map(([k, s]) => [k, s.label]);
  const ACCENT = '#ffd23f', RATE = 2.8;
  const PLACES = { top: .2, middle: .5, low: .68, bottom: .82 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ----- words and their times -----
  // a word's share of a line's time: by its letters, with a pause after a comma or a full stop
  const weight = w => w.replace(/[*]/g, '').length + 2;
  const pauseAfter = w => /[.!?…]["')\]]*\*?$/.test(w) ? .4 : /[,;:\u2013\u2014-]["')\]]*\*?$/.test(w) ? .22 : 0;
  const wordsOf = text => String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  // words spread from a to b, longer words a longer share, the pauses kept
  function spread(words, a, b) {
    if (!words.length) return [];
    const pause = words.slice(0, -1).reduce((s, w) => s + pauseAfter(w), 0), speak = Math.max(.05 * words.length, b - a - pause);
    const total = words.reduce((s, w) => s + weight(w), 0);
    let at = a; return words.map(w => { const d = speak * weight(w) / total, out = { w, t: at, end: at + d }; at += d + pauseAfter(w); return out; });
  }
  // words said at a rate (words a second), from a
  function atRate(words, a, rate) {
    const per = 1 / clamp(+rate || RATE, .5, 8), avg = words.reduce((s, w) => s + weight(w), 0) / Math.max(1, words.length);
    let at = a; return words.map(w => { const d = per * weight(w) / avg, out = { w, t: at, end: at + d }; at += d + pauseAfter(w); return out; });
  }
  // a character's line, timed the way its mouth moves (actors.js): word by word to its voice when it was said in one,
  // else letter by letter at its pace (a letter, a digit or a space takes 1/rate of a second, anything else a quarter
  // second), in world time
  function spoken(line) {
    if (typeof Actors !== 'undefined' && Actors.wordsOf) return Actors.wordsOf(line).map(x => ({ w: x.w, t: x.t, end: x.end }));
    const rate = clamp(+line.rate || 14, 4, 30), text = String(line.text);
    const out = []; let at = +line.t || 0, cur = null;
    for (const ch of text) {
      const lc = ch.toLowerCase(), d = /[a-z0-9 ]/.test(lc) ? 1 / rate : .25;
      if (/\s/.test(ch)) { if (cur) { cur.end = at; out.push(cur); cur = null; } }
      else if (!cur) cur = { w: ch, t: at, end: at }; else cur.w += ch;
      at += d;
    }
    if (cur) { cur.end = at; out.push(cur); }
    return out;
  }
  const linesOf = P => typeof P.say === 'string' ? (P.say.trim() ? [{ t: +P.sayAt || 0, text: P.say, rate: P.sayRate, vox: P.sayVox }] : []) : Array.isArray(P.say) ? P.say.filter(l => l && l.text) : [];
  // timeline time at which a world reaches world time W (its speed can be keyed, so search)
  function toTimeline(L, W) {
    const wt = t => World.worldTime(L, t);
    if (wt(S.dur) < W) return null;
    let lo = 0, hi = S.dur; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (wt(m) < W) lo = m; else hi = m; }
    return hi;
  }
  // what every character in the worlds says, as timed words on the timeline
  function fromWorlds(only) {
    const out = [];
    for (const L of S.layers) {
      if (L.type !== 'world' || (only && L.id !== only.id)) continue;
      for (const P of L.p.objects || []) {
        if (P.type !== 'toon' && P.type !== 'person') continue;
        for (const line of linesOf(P)) {
          const ws = spoken(line);
          ws.forEach((w, i) => {
            const t = toTimeline(L, w.t), end = toTimeline(L, w.end); if (t == null || end == null) return;
            if (t < lin(L) - 1e-3 || t > lout(L)) return;
            out.push({ w: w.w, t, end: Math.max(t + .05, end), who: P.name || P.id || '', stop: i === ws.length - 1 });
          });
        }
      }
    }
    return out.sort((a, b) => a.t - b.t);
  }
  // timed words from what was asked for
  function timedWords(a) {
    // what is said in the clips on the timeline, from their transcripts (agentedit.js), each word as it is heard
    if (a.from === 'speech') return typeof AgentEdit === 'undefined' ? [] : AgentEdit.spokenWords(a).map(w => ({ w: w.w, t: w.t, end: w.end, who: '' }));
    if (a.from === 'world' || a.from === 'characters') {
      // what the characters say, and any lines given with it, said over the picture (a voice-over)
      const said = fromWorlds(a.world != null ? layerRef(a.world) : null);
      return Array.isArray(a.lines) && a.lines.length ? [...said, ...timedWords({ lines: a.lines }).map(w => ({ ...w, who: 'over' }))].sort((x, y) => x.t - y.t) : said;
    }
    if (Array.isArray(a.lines) && a.lines.length) {
      const lines = a.lines.filter(l => l && l.text).map(l => ({ ...l, t: +l.t || 0 })).sort((x, y) => x.t - y.t), out = [];
      lines.forEach((l, i) => {
        const ws = wordsOf(l.text); if (!ws.length) return;
        const next = lines[i + 1]?.t;
        const end = l.end != null ? +l.end : l.rate ? null : next != null ? Math.min(next - .05, l.t + ws.length / RATE * 1.6) : null;
        out.push(...(end != null && end > l.t ? spread(ws, l.t, end) : atRate(ws, l.t, l.rate)));
        out[out.length - 1].stop = true;
      });
      return out;
    }
    const ws = wordsOf(a.text); if (!ws.length) return [];
    const start = a.start != null ? +a.start : time;
    return a.end != null && +a.end > start ? spread(ws, start, +a.end) : atRate(ws, start, a.rate);
  }

  // ----- words into captions -----
  // a few words to a caption, never past a full stop, a comma ending a caption early, a new speaker on a new one
  function chunks(words, n) {
    const out = []; let cur = [];
    const flush = () => { if (cur.length) out.push(cur); cur = []; };
    words.forEach((w, i) => {
      const prev = words[i - 1];
      if (cur.length && prev && (prev.stop || w.who !== prev.who || w.t - prev.end > .6)) flush();
      cur.push(w);
      if (cur.length >= n || (pauseAfter(w.w) && (n > 1 ? cur.length >= Math.ceil(n / 2) || pauseAfter(w.w) >= .4 : true))) flush();
    });
    flush(); return out;
  }
  // a line too wide for the frame is broken where it fits
  let meas = null;
  function wrap(text, o, maxW) {
    meas ||= document.createElement('canvas').getContext('2d');
    try { setFont(meas, o); } catch { return text; }
    const tc = s => o.tcase === 'upper' ? s.toUpperCase() : s;
    const ws = text.split(' '), lines = []; let cur = '';
    for (const w of ws) { const t = cur ? cur + ' ' + w : w; if (cur && meas.measureText(tc(t)).width > maxW) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    return lines.join('\n');
  }

  const isCaptions = L => L.type === 'group' && L.captions;
  function clear() {
    const gs = S.layers.filter(isCaptions); if (!gs.length) return 0;
    const ids = new Set(gs.map(G => G.id)), n = S.layers.filter(L => ids.has(L.parent)).length;
    S.layers = S.layers.filter(L => !ids.has(L.id) && !ids.has(L.parent)); tidyGroups(); return n;
  }

  // Make the captions. a: { text, start, end, rate } or { lines: [{t, text, end?, rate?}] } or { from: 'world' }, with
  // style (pop, punch or clean), words (a caption at most), place (top, middle, low, bottom, or y in pixels), size
  // (px), font, color, outline (colour), accent, upper (true or false)
  function make(a = {}) {
    const st = STYLES[a.style] || STYLES.pop, words = timedWords(a);
    if (!words.length) return { n: 0, why: a.from === 'world' || a.from === 'characters' ? 'Nobody in a 3D world says anything yet: give a character lines to say first'
      : a.from === 'speech' ? 'No clip on the timeline has a transcript yet: transcribe its speech first' : 'No words to caption' };
    clear();
    const m = Math.min(S.w, S.h), size = Math.round(+a.size || st.size * m), per = clamp(Math.round(+a.words || st.words), 1, 12);
    const y = typeof a.place === 'number' || (a.place != null && isFinite(+a.place)) ? +a.place : S.h * (PLACES[a.place] ?? PLACES.low);
    const upper = a.upper ?? st.tcase === 'upper', accent = a.accent || ACCENT, fill = a.color || st.fill, stroke = a.outline || st.stroke;
    const base = { ...DEFAULTS, font: a.font || st.font, weight: st.weight, size, tcase: upper ? 'upper' : 'none', align: 'center', lineh: 100,
      fill, stroke: stroke || '#000000', strokeWidth: stroke ? Math.round(size * st.line * 2) : 0, shadow: st.shadow, x: S.w / 2, y };
    const parts = chunks(words, per), made = [];
    parts.forEach((c, i) => {
      const next = parts[i + 1], startT = c[0].t, endT = c[c.length - 1].end;
      // held until the next one comes in, unless there is a real gap
      const out = next && next[0].t - endT < .6 ? next[0].t : Math.min(S.dur, endT + .35);
      if (out - startT < 1 / 60 || startT >= S.dur) return;
      const raw = c.map(w => w.w).join(' '), hot = /\*[^*]+\*/.test(raw), text = raw.replace(/\*/g, '');
      const p = { ...base, text: wrap(text, base, S.w * .86), fill: hot ? accent : fill };
      const L = makeLayer('text', p, 'Caption: ' + text.slice(0, 28));
      L.in = Math.max(0, Math.round(startT * 1000) / 1000); L.out = Math.round(Math.min(S.dur, out) * 1000) / 1000;
      const len = L.out - L.in;
      L.tin = { kind: st.tin, dur: Math.round(Math.min(st.tinDur, len * .5) * 1000) / 1000, dir: 'left' };
      if (st.toutDur && !(next && next[0].t - endT < .6)) L.tout = { kind: 'fade', dur: Math.min(st.toutDur, len * .3), dir: 'left' };
      made.push(L);
    });
    if (!made.length) return { n: 0, why: 'The words fall outside the timeline' };
    // one group for all of them, on top of everything
    const G = makeLayer('group', { x: S.w / 2, y, w: S.w * .9, h: size * 2.4, ax: S.w / 2, ay: y, w0: S.w * .9, h0: size * 2.4, fill: '#8b8b98' }, 'Captions');
    G.captions = true; G.captionSrc = { ...a, style: a.style && STYLES[a.style] ? a.style : 'pop' };
    for (const L of made) L.parent = G.id;
    tidyGroups();
    return { n: made.length, G, words: words.length };
  }

  function run(a) {
    const r = make(a); if (!r.n) { status(r.why); return r; }
    setSelection([r.G.id]); refresh();
    status(`${r.n} caption${r.n > 1 ? 's' : ''} from ${r.words} word${r.words > 1 ? 's' : ''}, in the Captions group: select a caption to change its words or times`);
    return r;
  }
  async function fromText() {
    const v = await UI.prompt('What is said, from the playhead (put *stars* round a word to colour it)', '', 'Make captions'); if (!v?.trim()) return;
    run({ text: v, start: time, style: lastStyle() });
  }
  const lastStyle = () => S.layers.find(isCaptions)?.captionSrc?.style || 'pop';
  function restyle(style) {
    const G = S.layers.find(isCaptions); if (!G) return status('Make captions first');
    run({ ...G.captionSrc, style });
  }

  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Text', 'Captions from text…', '', () => fromText());
  addCmd('Text', 'Captions from what the characters say', '', () => run({ from: 'world', style: lastStyle() }));
  for (const [k, s] of Object.entries(STYLES)) addCmd('Text', `Captions style: ${s.label.split(':')[0]}`, '', () => restyle(k));
  addCmd('Text', 'Remove captions', '', () => { const n = clear(); refresh(); status(n ? `Removed ${n} caption${n > 1 ? 's' : ''}` : 'No captions to remove'); });

  Object.assign(LIVE.ops, {
    make_captions: a => {
      const r = make(a || {}); if (!r.n) throw new Error(r.why);
      refresh();
      return { ok: true, message: `${r.n} captions from ${r.words} words`, group: r.G.id,
        captions: groupKids(r.G).map(L => ({ id: L.id, text: L.p.text, in: L.in, out: L.out })) };
    },
    remove_captions: () => { const n = clear(); refresh(); return { ok: true, message: `Removed ${n} caption(s)` }; },
  });

  return { STYLES, STYLE_LIST, make, clear, fromWorlds, timedWords, chunks, restyle };
})();
