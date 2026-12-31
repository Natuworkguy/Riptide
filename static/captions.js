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
    subtitle: { label: 'Subtitles: a line or two at a time, plain white with a soft shadow, low in the frame', words: 10, font: 'Inter', weight: 600, fill: '#ffffff',
      stroke: '', line: 0, tcase: 'none', size: .04, shadow: 18, tin: 'fade', tinDur: .05, toutDur: .05, place: 'bottom' },
    karaoke: { label: 'Karaoke: a line at a time, each word lighting up as it is said or sung', words: 8, font: 'Inter', weight: 800, fill: '#ffffff',
      stroke: '#000000', line: .06, tcase: 'none', size: .052, shadow: 0, tin: 'fade', tinDur: .12, toutDur: .1, hl: 'wipe' },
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
    // words already timed (lyrics read from a file): as they come
    if (Array.isArray(a.timed)) return a.timed.filter(w => w && String(w.w || '').trim() && Number.isFinite(+w.t)).map(w => ({ w: String(w.w).trim(), t: +w.t, end: Number.isFinite(+w.end) && +w.end > +w.t ? +w.end : +w.t + .4, who: '', stop: !!w.stop })).sort((x, y) => x.t - y.t);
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
    const st = STYLES[a.style] || STYLES.pop, exact = Array.isArray(a.cues);
    // subtitle cues are shown exactly as they come: their own words, lines and times
    const words = exact ? a.cues.map(c => ({ w: String(c.text ?? '').trim(), t: +c.t, end: +c.end, who: '' })).filter(c => c.w && c.end > c.t).sort((x, y) => x.t - y.t) : timedWords(a);
    if (!words.length) return { n: 0, why: a.from === 'world' || a.from === 'characters' ? 'Nobody in a 3D world says anything yet: give a character lines to say first'
      : a.from === 'speech' ? 'No clip on the timeline has a transcript yet: transcribe its speech first' : exact ? 'No subtitles to show' : 'No words to caption' };
    clear();
    const m = Math.min(S.w, S.h), size = Math.round(+a.size || st.size * m), per = clamp(Math.round(+a.words || st.words), 1, 12);
    const place = a.place ?? st.place, y = typeof place === 'number' || (place != null && isFinite(+place)) ? +place : S.h * (PLACES[place] ?? PLACES.low);
    const upper = a.upper ?? st.tcase === 'upper', accent = a.accent || ACCENT, fill = a.color || st.fill, stroke = a.outline || st.stroke;
    const base = { ...DEFAULTS, font: a.font || st.font, weight: st.weight, size, tcase: upper ? 'upper' : 'none', align: 'center', lineh: 100,
      fill, stroke: stroke || '#000000', strokeWidth: stroke ? Math.round(size * st.line * 2) : 0, shadow: st.shadow, x: S.w / 2, y };
    const parts = exact ? words.map(w => [w]) : chunks(words, per), made = [];
    parts.forEach((c, i) => {
      const next = parts[i + 1], startT = c[0].t, endT = c[c.length - 1].end;
      // held until the next one comes in, unless there is a real gap
      const out = exact ? Math.min(S.dur, endT) : next && next[0].t - endT < .6 ? next[0].t : Math.min(S.dur, endT + .35);
      if (out - startT < 1 / 60 || startT >= S.dur) return;
      const raw = c.map(w => w.w).join(' '), hot = !exact && /\*[^*]+\*/.test(raw), text = exact ? raw : raw.replace(/\*/g, '');
      const p = { ...base, text: exact ? text.split('\n').map(l => wrap(l.trim(), base, S.w * .86)).join('\n') : wrap(text, base, S.w * .86), fill: hot && !st.hl ? accent : fill };
      const L = makeLayer('text', p, 'Caption: ' + text.replace(/\s+/g, ' ').slice(0, 28));
      L.in = Math.max(0, Math.round(startT * 1000) / 1000); L.out = Math.round(Math.min(S.dur, out) * 1000) / 1000;
      // karaoke: each word lit at its own time, from the caption's start
      if (st.hl && !exact) Object.assign(L.p, { hlMode: st.hl, hlFill: a.accent || ACCENT, hlTimes: c.map(w => Math.max(0, Math.round((w.t - L.in) * 100) / 100)).join(' ') });
      const len = L.out - L.in;
      L.tin = { kind: st.tin, dur: Math.round(Math.min(st.tinDur, len * .5) * 1000) / 1000, dir: 'left' };
      if (st.toutDur && (exact || !(next && next[0].t - endT < .6))) L.tout = { kind: 'fade', dur: Math.min(st.toutDur, len * .3), dir: 'left' };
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

  // ----- subtitle files (.srt and .vtt), in and out -----
  // a file's cues: times and text, with formatting tags, positioning codes and notes left out
  function readSubs(text) {
    const src = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})(?:[,.](\d{1,3}))?/, sec = m => (+(m[1] || 0)) * 3600 + +m[2] * 60 + +m[3] + (m[4] ? +m[4].padEnd(3, '0') / 1000 : 0);
    const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', lrm: '', rlm: '' };
    const cues = [];
    for (const block of src.split(/\n[ \t]*\n/)) {
      const lines = block.split('\n'), k = lines.findIndex(l => l.includes('-->')); if (k < 0) continue;
      const [a, b] = lines[k].split('-->'), ma = a.match(TIME), mb = b?.match(TIME); if (!ma || !mb) continue;
      const body = lines.slice(k + 1).join('\n')
        .replace(/\{\\[^}]*\}/g, '').replace(/<\d{1,2}:\d{2}[^>]*>/g, '').replace(/<\/?[a-zA-Z][^>]*>/g, '')
        .replace(/&(amp|lt|gt|quot|apos|nbsp|lrm|rlm);/g, (_, e) => ENT[e]).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
        .split('\n').map(l => l.trim()).filter(Boolean).join('\n');
      const t = sec(ma), end = sec(mb);
      if (body && end > t) cues.push({ t: Math.round(t * 1000) / 1000, end: Math.round(end * 1000) / 1000, text: body });
    }
    if (!cues.length) throw new Error('No subtitles found in it: it should be an .srt or .vtt file with lines like 00:00:01,000 --> 00:00:03,500');
    return cues.sort((x, y) => x.t - y.t);
  }
  // what was said, as subtitle lines: at most two lines of about 42 letters, a new one after a pause, a sentence or 6 s
  function twoLines(s) {
    if (s.length <= 42) return s;
    const mid = s.length / 2; let best = -1;
    for (let i = 0; i < s.length; i++) if (s[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
    return best < 0 ? s : s.slice(0, best) + '\n' + s.slice(best + 1);
  }
  function subLines(words) {
    const cues = []; let cur = [];
    const said = ws => ws.map(w => w.w.replace(/\*/g, '')).join(' ');
    const flush = () => { if (cur.length) cues.push({ t: cur[0].t, end: cur[cur.length - 1].end, text: twoLines(said(cur)) }); cur = []; };
    words.forEach((w, i) => {
      const prev = words[i - 1];
      if (cur.length && (w.t - prev.end > .6 || said([...cur, w]).length > 84 || w.end - cur[0].t > 6 || w.who !== prev.who)) flush();
      cur.push(w);
      if (/[.!?]["')\]]?$/.test(w.w) && said(cur).length >= 16) flush();
    });
    flush();
    // a short line stays up a second at least, never into the next one
    cues.forEach((c, i) => { const next = cues[i + 1], want = Math.max(c.end, c.t + 1); c.end = next ? Math.min(want, next.t) : Math.min(want, S.dur); });
    return cues.filter(c => c.end > c.t);
  }
  // the cues to write: the captions on the timeline as they show, or the lines of what is said in the clips
  function cuesOut(from) {
    const G = S.layers.find(isCaptions);
    if (from !== 'speech' && G) return groupKids(G).filter(L => L.type === 'text' && !L.hidden).map(L => ({ t: lin(L), end: lout(L), text: String(L.p.text || '').replace(/\n{2,}/g, '\n').trim() }))
      .filter(c => c.text && c.end > c.t && c.t < S.dur).sort((x, y) => x.t - y.t);
    if (from === 'captions') return [];
    return subLines(timedWords({ from: 'speech' }).filter(w => w.t < S.dur));
  }
  function writeSubs(cues, format = 'srt') {
    const vtt = format === 'vtt', pad = (n, k = 2) => String(n).padStart(k, '0');
    const stamp = s => { const ms = Math.max(0, Math.round(s * 1000)); return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${vtt ? '.' : ','}${pad(ms % 1000, 3)}`; };
    const body = c => vtt ? c.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : c.text;
    return (vtt ? 'WEBVTT\n\n' : '') + cues.map((c, i) => `${vtt ? '' : i + 1 + '\n'}${stamp(c.t)} --> ${stamp(c.end)}\n${body(c)}\n`).join('\n');
  }
  function importSubs(text, name = 'subtitles.srt', a = {}) {
    let cues; try { cues = readSubs(text); } catch (e) { throw new Error(`${name}: ${e.message}`); }
    const off = +a.offset || 0, moved = cues.map(c => ({ ...c, t: c.t + off, end: c.end + off })).filter(c => c.end > 0).map(c => ({ ...c, t: Math.max(0, c.t) }));
    const r = make({ cues: moved, style: a.style && STYLES[a.style] ? a.style : 'subtitle', ...(a.place != null ? { place: a.place } : {}), ...(a.size ? { size: a.size } : {}), ...(a.font ? { font: a.font } : {}), ...(a.color ? { color: a.color } : {}) });
    if (!r.n) throw new Error(cues.length ? `None of the ${cues.length} subtitles in ${name} fall inside the timeline (it is ${S.dur.toFixed(1)} s long)` : r.why);
    return { ...r, cues: cues.length, past_the_end: cues.length - r.n, name };
  }
  const saveText = (text, name) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name }); a.click(); };
  function exportSubs(format) {
    const cues = cuesOut(); if (!cues.length) return status('Nothing to write: make captions, or transcribe what is said in a clip, first');
    saveText(writeSubs(cues, format), `${(typeof projectName !== 'undefined' && projectName || 'Riptide').replace(/[\\/:*?"<>|]+/g, '-')}.${format}`);
    status(`Wrote ${cues.length} subtitle${cues.length > 1 ? 's' : ''} as .${format}${S.layers.some(isCaptions) ? ', from the captions' : ', from what is said'}`);
  }
  function pickSubs() {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.srt,.vtt,text/vtt' });
    inp.onchange = async () => { const f = inp.files[0]; if (!f) return;
      try { commit(); const r = importSubs(await f.text(), f.name); setSelection([r.G.id]); refresh();
        status(`${r.n} subtitle${r.n > 1 ? 's' : ''} from ${f.name}${r.past_the_end ? `; ${r.past_the_end} ${r.past_the_end === 1 ? "falls" : "fall"} past the end of the timeline` : ''}: select one to change its words or times`); }
      catch (e) { UI.alert('Could not bring in ' + f.name, e.message); } };
    inp.click();
  }

  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Text', 'Captions from text…', '', () => fromText());
  addCmd('Text', 'Captions from what the characters say', '', () => run({ from: 'world', style: lastStyle() }));
  for (const [k, s] of Object.entries(STYLES)) addCmd('Text', `Captions style: ${s.label.split(':')[0]}`, '', () => restyle(k));
  addCmd('Text', 'Import subtitles (.srt, .vtt)…', '', () => pickSubs());
  // lyrics with their times (.lrc): karaoke captions, each word lit as it is sung
  function importLyrics(text, name = 'lyrics.lrc', a = {}) {
    if (typeof Karaoke === 'undefined') throw new Error('Karaoke words are not loaded');
    const timed = Karaoke.readLrc(text); if (!timed.length) throw new Error(`${name} has no timed lines ([mm:ss.xx] before each)`);
    const off = +a.offset || 0, r = make({ timed: timed.map(w => ({ ...w, t: w.t + off, end: w.end + off })), style: a.style && STYLES[a.style] ? a.style : 'karaoke', ...(a.place != null ? { place: a.place } : {}), ...(a.size ? { size: a.size } : {}), ...(a.font ? { font: a.font } : {}), ...(a.color ? { color: a.color } : {}), ...(a.accent ? { accent: a.accent } : {}) });
    if (!r.n) throw new Error(r.why); return { ...r, words: timed.length, name };
  }
  addCmd('Text', 'Import lyrics (.lrc) as karaoke captions…', '', () => { const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.lrc,.txt' });
    inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { commit(); const r = importLyrics(await f.text(), f.name); setSelection([r.G.id]); refresh(); status(`${r.n} lines of ${f.name}, each word lit as it is sung`); } catch (e) { UI.alert('Could not bring in ' + f.name, e.message); } };
    inp.click(); });
  addCmd('Text', 'Export subtitles (.srt)', '', () => exportSubs('srt'));
  addCmd('Text', 'Export subtitles (.vtt)', '', () => exportSubs('vtt'));
  addCmd('Text', 'Remove captions', '', () => { const n = clear(); refresh(); status(n ? `Removed ${n} caption${n > 1 ? 's' : ''}` : 'No captions to remove'); });

  Object.assign(LIVE.ops, {
    make_captions: a => {
      const r = make(a || {}); if (!r.n) throw new Error(r.why);
      refresh();
      return { ok: true, message: `${r.n} captions from ${r.words} words`, group: r.G.id,
        captions: groupKids(r.G).map(L => ({ id: L.id, text: L.p.text, in: L.in, out: L.out })) };
    },
    import_lyrics: a => { commit(); const r = importLyrics(a?.text, a?.name || 'lyrics.lrc', a || {}); refresh(); return { ok: true, message: `${r.n} karaoke captions from ${r.words} words`, group: r.G.id, captions: groupKids(r.G).map(L => ({ id: L.id, text: L.p.text, in: L.in, out: L.out, times: L.p.hlTimes })) }; },
    remove_captions: () => { const n = clear(); refresh(); return { ok: true, message: `Removed ${n} caption(s)` }; },
    import_subtitles: a => {
      commit(); const r = importSubs(a?.text, a?.name || 'subtitles', a || {}); refresh();
      return { ok: true, message: `${r.n} subtitles from ${r.name}${r.past_the_end ? `; ${r.past_the_end} ${r.past_the_end === 1 ? "falls" : "fall"} past the end of the timeline` : ''}`, group: r.G.id,
        captions: groupKids(r.G).map(L => ({ id: L.id, text: L.p.text, in: L.in, out: L.out })) };
    },
    export_subtitles: a => {
      const format = a?.format === 'vtt' ? 'vtt' : 'srt', cues = cuesOut(a?.from);
      if (!cues.length) throw new Error(a?.from === 'speech' ? 'No clip on the timeline has a transcript yet' : 'Nothing to write: make captions, or transcribe what is said in a clip, first');
      return { ok: true, format, text: writeSubs(cues, format), cues: cues.length, from: a?.from === 'speech' || !S.layers.some(isCaptions) ? 'speech' : 'captions' };
    },
  });

  return { STYLES, STYLE_LIST, make, clear, fromWorlds, timedWords, chunks, restyle, readSubs, writeSubs, importSubs, cuesOut, subLines };
})();
