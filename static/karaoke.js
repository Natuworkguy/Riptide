// Karaoke words: a text layer's words light up one after another as they are said or sung, as lyric videos and short
// video captions show them. Under Karaoke on a text layer: Highlight (Sweep: the colour runs through each word as it
// is sung; Word: each word changes colour as it starts; Box: a coloured box sits behind the word being said), the
// colour and the box's colour, and When, each word's start in seconds from the layer's start (left empty, the words
// are spread over the layer's length). Captions in the Karaoke style and lyrics brought in from an .lrc file set
// When from the words' own times. Agents use karaoke_text, make_captions style karaoke and import_lyrics.
const Karaoke = (() => {
  const MODES = [['none', 'None'], ['wipe', 'Sweep'], ['word', 'Word'], ['box', 'Box']];
  const KEYS = ['hlMode', 'hlFill', 'hlBox', 'hlTimes'];
  Object.assign(DEFAULTS, { hlMode: 'none', hlFill: '#ffd23f', hlBox: '#7b2ff7', hlTimes: '' });
  Object.assign(LABEL, { hlMode: 'Highlight', hlFill: 'Lit colour', hlBox: 'Box colour', hlTimes: 'When (s)' });
  FRAME_CHOICES.hlMode = MODES;
  if (PROPS.text && !PROPS.text.includes('hlMode')) PROPS.text.push(...KEYS);
  if (typeof COLORS !== 'undefined' && Array.isArray(COLORS)) for (const k of ['hlFill', 'hlBox']) if (!COLORS.includes(k)) COLORS.push(k);
  GROUPS.push(['Karaoke', KEYS]);
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => (L.p.hlMode || 'none') !== 'none' && (k !== 'hlBox' || L.p.hlMode === 'box');
  // each word's start, from When or spread evenly over the layer
  function times(o, n, len) {
    const given = String(o.hlTimes || '').split(/[\s,;]+/).filter(Boolean).map(Number).filter(Number.isFinite);
    if (given.length >= n) return given.slice(0, n);
    const span = Math.max(.1, len * .92), out = []; for (let i = 0; i < n; i++) out.push(i < given.length ? given[i] : span * i / n); return out;
  }
  function draw(c, L, o, Y, now = time) {
    const mode = o.hlMode; if (!mode || mode === 'none' || !Y?.ys?.length) return;
    // the plain way of setting lines only: lists, tab stops, marks, justified lines and letters on their way set their own
    if (o.align === 'justify' || (typeof Lists !== 'undefined' && Lists.on(o)) || (typeof Marks !== 'undefined' && Marks.on(o)) || (typeof Tabs !== 'undefined' && Tabs.on(o)) || (typeof Letters !== 'undefined' && Letters.on(o))) return;
    const full = caseText(o).split('\n'), shown = textOf(o).split('\n'), fw = lineWidths(c, o, full), widest = Math.max(10, +o.wrapW || 0, ...fw), t = now - lin(L), len = lout(L) - lin(L);
    const words = []; full.forEach((ln, i) => { const re = /\S+/g; let m; while ((m = re.exec(ln))) words.push({ i, at: m.index, w: m[0] }); });
    if (!words.length) return; const T = times(o, words.length, len);
    c.save(); c.textAlign = 'left'; c.textBaseline = 'middle';
    words.forEach((W, j) => {
      const a = T[j], b = j + 1 < T.length ? Math.max(a + .02, T[j + 1]) : Math.max(a + .3, len), line = full[W.i], seen = shown[W.i] || '';
      if (W.at >= seen.length) return;   // not typed yet
      const w = fw[W.i] ?? c.measureText(line).width, x0 = (Y.cx?.[W.i] || 0) + (o.align === 'left' ? -widest / 2 : o.align === 'right' ? widest / 2 - w : -w / 2);
      const x = x0 + c.measureText(line.slice(0, W.at)).width, ww = c.measureText(W.w).width, y = Y.ys[W.i];
      const f = t >= b ? 1 : t <= a ? 0 : (t - a) / (b - a);
      if (mode === 'box') { if (!(t >= a && t < b)) return; const s = +o.size || 40, px = s * .16, h = s * 1.12;
        // the box over the line, then the word again on it in the text's own colour
        const base = c.fillStyle; c.save(); c.fillStyle = o.hlBox || '#7b2ff7'; c.beginPath(); c.roundRect ? c.roundRect(x - px, y - h / 2, ww + px * 2, h, s * .18) : c.rect(x - px, y - h / 2, ww + px * 2, h); c.fill();
        c.fillStyle = typeof o.fill === 'string' && o.fill ? o.fill : base; if (o.strokeWidth > 0) c.strokeText(W.w, x, y); c.fillText(W.w, x, y); c.restore(); return; }
      const lit = mode === 'wipe' ? f : t >= a ? 1 : 0; if (lit <= 0) return;
      c.save(); if (lit < 1) { c.beginPath(); c.rect(x - 2, y - (+o.size || 40), ww * lit + 2, (+o.size || 40) * 2); c.clip(); }
      c.fillStyle = o.hlFill || '#ffd23f'; if (o.strokeWidth > 0) c.strokeText(W.w, x, y); c.fillText(W.w, x, y); c.restore();
    });
    c.restore();
  }
  (window.TEXT_DRAWN ||= []).push(draw);
  // ----- lyrics: an .lrc file, a line's time in [mm:ss.xx] and, in its enhanced form, a word's time in <mm:ss.xx> -----
  const stamp = s => { const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(s.trim()); return m ? +m[1] * 60 + +m[2] : null; };
  function readLrc(text) {
    const lines = []; let off = 0;
    for (const raw of String(text || '').split(/\r?\n/)) {
      const o = /^\[offset:\s*([+-]?\d+)\]/i.exec(raw.trim()); if (o) { off = +o[1] / 1000; continue; }
      const tags = [...raw.matchAll(/\[(\d+:\d+(?:\.\d+)?)\]/g)]; if (!tags.length) continue;
      const body = raw.replace(/\[\d+:\d+(?:\.\d+)?\]/g, '').trim();
      const ws = []; const re = /<(\d+:\d+(?:\.\d+)?)>\s*([^<\s][^<]*?)\s*(?=<|$)/g; let m; while ((m = re.exec(body))) for (const w of m[2].split(/\s+/).filter(Boolean)) ws.push({ w, t: stamp(m[1]) });
      const plain = body.replace(/<\d+:\d+(?:\.\d+)?>/g, ' ').replace(/\s+/g, ' ').trim();
      for (const tg of tags) { const t = stamp(tg[1]); if (t != null && plain) lines.push({ t, text: plain, words: ws.length ? ws : null }); }
    }
    lines.sort((a, b) => a.t - b.t);
    // the words' times: their own, or spread over the line until the next line (at most half a second a word)
    const out = [];
    lines.forEach((l, i) => { const next = lines[i + 1]?.t, ws = l.text.split(' ');
      if (l.words && l.words.length === ws.length) l.words.forEach((w, j) => out.push({ w: w.w, t: w.t + off, end: (l.words[j + 1]?.t ?? Math.min(next ?? w.t + .6, w.t + .8)) + off }));
      else { const end = Math.min(next != null ? next - .05 : Infinity, l.t + ws.length * .5); const d = (end - l.t) / ws.length; ws.forEach((w, j) => out.push({ w, t: l.t + off + j * d, end: l.t + off + (j + 1) * d })); }
      if (out.length) out[out.length - 1].stop = true; });
    return out.filter(w => w.t >= 0);
  }
  Object.assign(LIVE.ops, {
    karaoke_text: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`); if (L.type !== 'text') throw new Error(`${L.name} is not a text layer`);
      const modes = MODES.map(q => q[0]); if (a.mode != null && !modes.includes(a.mode)) throw new Error(`mode is ${modes.join(', ')}`);
      if (a.times != null && !(Array.isArray(a.times) && a.times.every(Number.isFinite))) throw new Error('times is a list of seconds from the layer\'s start, one for each word');
      for (const k of ['color', 'box']) if (a[k] != null && !/^#[0-9a-f]{6}$/i.test(a[k])) throw new Error(`${k} is a colour such as #ffd23f`);
      commit(); if (a.mode != null) L.p.hlMode = a.mode; else if ((L.p.hlMode || 'none') === 'none') L.p.hlMode = 'wipe';
      if (a.times != null) L.p.hlTimes = a.times.map(v => Math.round(v * 100) / 100).join(' '); if (a.color) L.p.hlFill = a.color; if (a.box) L.p.hlBox = a.box; refresh(true);
      return { ok: true, layer: L.name, mode: L.p.hlMode, times: L.p.hlTimes || 'spread over the layer' };
    },
  });
  return { draw, times, readLrc, MODES };
})();
