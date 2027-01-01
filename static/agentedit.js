// ---------- Editing for agents: the cutting room, as tools ----------
// What an editor does to footage, done by an agent through the MCP server (mcp_server.py): bring in a video file,
// see the cut as a list of clips, trim, split, move and line clips up, cut a stretch out of the whole timeline (and
// everything after moves up), transitions, speed, held frames, the words said in each clip (a transcript, kept on the
// clip's source so every piece cut from it keeps its words), cutting by those words, filler words out, captions from
// them, punch-ins, a new frame shape with the subject kept in it, matching one clip's colour to another, a check of
// the cut, and the finished video rendered to a file. Every change goes through the editor, lands in undo history and
// shows as it happens.
const AgentEdit = (() => {
  const r3 = v => Math.round(v * 1000) / 1000;
  const say = (msg, extra = {}) => { refresh(); status('Agent: ' + msg); return { ok: true, message: msg, ...extra }; };
  const findL = ref => {
    const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === String(ref));
    if (!L) throw new Error(`No layer ${JSON.stringify(ref)}. Call get_timeline or get_project for ids.`); return L;
  };
  const video = ref => { const L = findL(ref); if (L.type !== 'video') throw new Error(`"${L.name}" is a ${L.type} layer, not a video clip`); return L; };
  const tm = v => v == null ? v : beatTime(v);
  // what makes a picture: a frame with none of these showing is the background alone
  const PICTURE = new Set(['video', 'image', 'world', 'swf', 'model']);
  // the ease a property has at T: that of the key before it, which shapes the motion on to the next
  const easeAt = (ks, t) => [...ks].reverse().find(k => k.t <= t)?.ease || ks[0]?.ease || 'easeInOut';
  const moveLayer = (X, D) => {
    const len = lout(X) - lin(X); X.in = Math.max(0, lin(X) + D); X.out = X.in + len;
    for (const [p, ks] of Object.entries(X.keys)) {
      // keys that would land before the timeline's start: one key at its start keeps the value it had there
      if (D < 0 && ks.some(k => k.t + D < -1e-9)) {
        const keep = ks.filter(k => k.t + D >= -1e-9); X.keys[p] = [{ t: -D, v: val(X, p, -D), ease: easeAt(ks, -D) }, ...keep.filter(k => Math.abs(k.t + D) > 1e-6)];
      }
      for (const k of X.keys[p]) k.t = Math.max(0, k.t + D);
    }
  };
  const remove = X => { S.layers = S.layers.filter(l => l !== X); if (sel === X.id) sel = null; };
  const grow = t => { if (t > S.dur + 1e-6) S.dur = Math.min(3600, Math.ceil(t * FPS) / FPS); };

  // ----- splitting a layer at T: the second piece is returned, placed right above the first -----
  function splitAt(L, t) {
    const c = JSON.parse(JSON.stringify(L)); c.id = uid++; c.name = L.name.replace(/ \(\d+\)$/, '') + ' (2)'; c.in = t;
    if (L.type === 'video') {
      // the second piece carries on from the frame the first stops at, forwards or backwards
      const e = played(L, t), all = played(L, lout(L)), v = L.p.vin || 0;
      if (L.p.reverse) L.p.vin = v + all - e; else c.p.vin = v + e;
    }
    if (c.out == null) c.out = lout(L);
    L.out = t; delete L.tout; delete c.tin;
    S.layers.splice(S.layers.indexOf(L) + 1, 0, c);
    return c;
  }

  // ----- cutting the stretch A to B out of the whole timeline -----
  // Pictures and sound in it go; whatever plays across it is cut in two around it (a clip keeps playing from the
  // right frame); everything after it moves up by its length, keyframes, audio clips and markers with it, and the
  // timeline is that much shorter. Animations and 3D worlds that play across it simply carry on.
  function cutRange(a, b) {
    a = Math.max(0, a); b = Math.min(S.dur, b); const D = b - a;
    if (!(D > .5 / FPS)) throw new Error('Nothing to cut: the end must come after the start, inside the timeline');
    const fixKeys = X => { for (const [p, ks] of Object.entries(X.keys)) {
      // keys either side of the cut keep the values each side had: what plays before it, then what played after it
      if (ks.some(k => k.t < b - 1e-6) && ks.some(k => k.t > a + 1e-6)) {
        const va = val(X, p, a), vb = val(X, p, b), ea = easeAt(ks, a), eb = easeAt(ks, b);
        ks.push({ t: a - 1e-3, v: va, ease: ea }, { t: b, v: vb, ease: eb }); ks.sort((x, y) => x.t - y.t);
      }
      const keep = ks.filter(k => !(k.t > a + 1e-6 && k.t < b - 1e-6) && !(Math.abs(k.t - b) < 1e-6 && k !== ks.find(x => Math.abs(x.t - b) < 1e-6)));
      for (const k of keep) if (k.t >= b - 1e-6) k.t = Math.max(a, k.t - D);
      if (keep.length) X.keys[p] = keep; else if (ks.length) { X.p[p] = val(X, p, a); delete X.keys[p]; } } };
    const out = { removed: [], split: [], trimmed: [], moved: 0 };
    for (const L of [...S.layers]) {
      const i = lin(L), o = lout(L), whole = L.in == null && L.out == null;
      if (o <= a + 1e-6) continue;
      if (i >= b - 1e-6 && !whole) { moveLayer(L, -D); out.moved++; continue; }
      if (i >= a - 1e-6 && o <= b + 1e-6 && !whole && !(L.type === 'group' && groupKids(L).some(k => lout(k) > b + 1e-6 || lin(k) < a - 1e-6))) {
        remove(L); out.removed.push(L.id); continue;
      }
      if (i < a - 1e-6 && o > b + 1e-6) {
        if (L.type === 'video') { const mid = splitAt(L, a), tail = splitAt(mid, b); remove(mid); moveLayer(tail, -D); fixKeys(L); out.split.push([L.id, tail.id]); }
        else { if (L.out != null) L.out = o - D; fixKeys(L); }
        continue;
      }
      if (i < a - 1e-6) { L.out = a; delete L.tout; fixKeys(L); out.trimmed.push(L.id); continue; }
      // it starts inside the cut and ends after it: its head goes
      if (L.type === 'video' && !L.p.reverse) L.p.vin = (L.p.vin || 0) + played(L, b);
      if (L.out != null || L.in != null) { L.in = a; L.out = o - D; }
      delete L.tin; fixKeys(L); out.trimmed.push(L.id);
    }
    // the sound on the audio tracks, the same way
    for (const T of tracks()) {
      const keep = [];
      for (const c of T.clips) {
        const s = c.start, e = c.start + c.len;
        if (e <= a + 1e-6) { keep.push(c); continue; }
        if (s >= b - 1e-6) { c.start = r3(s - D); keep.push(c); continue; }
        if (s >= a - 1e-6 && e <= b + 1e-6) continue;
        if (s < a && e > b) {
          const r = { ...c, id: newId('c'), start: a, in: c.in + (b - s), len: e - b, fadeIn: .02, fadeOut: c.fadeOut };
          c.len = a - s; c.fadeOut = Math.min(.02, c.len / 2); keep.push(c, r); continue;
        }
        if (s < a) { c.len = a - s; c.fadeOut = Math.min(c.fadeOut, .02); keep.push(c); continue; }
        c.in += b - s; c.len = e - b; c.start = a; c.fadeIn = Math.min(c.fadeIn, .02); keep.push(c);
      }
      T.clips = keep; for (const c of keep) clampFades(c);
    }
    S.markers = (S.markers || []).filter(m => !(m.t > a + 1e-6 && m.t < b - 1e-6)); for (const m of S.markers) if (m.t >= b - 1e-6) m.t = r3(m.t - D);
    S.dur = Math.max(1 / FPS, Math.round((S.dur - D) * FPS) / FPS);
    tidyGroups(); SPEEDTAB.clear(); time = Math.min(time, S.dur); syncAudio(true);
    return { ...out, seconds: r3(D) };
  }
  // several stretches at once, latest first so the earlier ones keep their times; overlapping ones are joined
  function cutRanges(spans) {
    const ss = spans.map(([a, b]) => [Math.max(0, a), Math.min(S.dur, b)]).filter(([a, b]) => b - a > .5 / FPS).sort((x, y) => x[0] - y[0]), joined = [];
    for (const s of ss) { const l = joined.at(-1); if (l && s[0] <= l[1] + 1e-3) l[1] = Math.max(l[1], s[1]); else joined.push([...s]); }
    let total = 0; for (const [a, b] of [...joined].reverse()) total += cutRange(a, b).seconds;
    return { cuts: joined.map(([a, b]) => [r3(a), r3(b)]), seconds: r3(total) };
  }

  // ----- the cut, as a list -----
  function clipInfo(L) {
    const o = { id: L.id, name: L.name, type: L.type, start: r3(lin(L)), end: r3(lout(L)), length: r3(lout(L) - lin(L)), layer_order: S.layers.length - S.layers.indexOf(L) };
    if (L.type === 'video') {
      const A = S.assets[L.p.asset] || {}, a = srcTime(L, lin(L)), b = srcTime(L, lout(L));
      Object.assign(o, { file: A.name, source_in: r3(Math.min(a, b)), source_out: r3(Math.max(a, b)), source_length: r3(A.dur || 0),
        speed: L.keys.speed?.length ? 'ramped' : L.p.speed ?? 100, ...(L.p.reverse ? { reverse: true } : {}), ...(L.p.mute ? { muted: true } : {}),
        ...(A.words?.length ? { transcript_words: A.words.length } : {}) });
    }
    if (L.type === 'image') o.file = S.assets[L.p.asset]?.name;
    if (L.tin) o.transition_in = L.tin; if (L.tout) o.transition_out = L.tout;
    if (L.hidden) o.hidden = true; if (L.parent != null) o.group = L.parent;
    return o;
  }
  // stretches of the timeline where no picture shows, only the background
  function gaps() {
    const pics = S.layers.filter(L => PICTURE.has(L.type) && !L.hidden), out = [];
    const ranges = pics.map(L => [lin(L), lout(L)]).sort((x, y) => x[0] - y[0]); let at = 0;
    for (const [s, e] of ranges) { if (s > at + 1 / FPS) out.push([r3(at), r3(s)]); at = Math.max(at, e); }
    if (pics.length && S.dur > at + 1 / FPS) out.push([r3(at), r3(S.dur)]);
    return out;
  }
  function timeline(a = {}) {
    const all = S.layers.filter(L => L.type !== 'camera' && (a.all || PICTURE.has(L.type) || L.type === 'text' || L.type === 'group'))
      .filter(L => L.parent == null || a.all || !groupOf(L)?.captions).sort((x, y) => lin(x) - lin(y) || S.layers.indexOf(y) - S.layers.indexOf(x));
    return { duration: S.dur, canvas: { width: S.w, height: S.h }, fps: FPS, playhead: r3(time),
      clips: all.map(clipInfo),
      audio: tracks().map(T => ({ track: T.id, name: T.name, volume: T.volume ?? 1, ...(T.muted ? { muted: true } : {}), ...(T.duck ? { ducks_under_voices: true } : {}),
        clips: T.clips.map(c => ({ id: c.id, file: S.sounds?.[c.sound]?.name, start: r3(c.start), end: r3(c.start + c.len), source_in: r3(c.in),
          ...(S.sounds?.[c.sound]?.words?.length ? { transcript_words: S.sounds[c.sound].words.length } : {}) })) })),
      gaps: gaps(), markers: (S.markers || []).map(m => ({ t: r3(m.t), label: m.label || '' })),
      note: 'times are seconds on the timeline; source_in and source_out are where each clip starts and stops in its own file; layer_order 1 is the top' };
  }

  // ----- words: a transcript kept on each clip's source -----
  const wordText = w => String(w.w ?? w.word ?? w.text ?? '').trim();
  // the moment on the timeline a video layer shows second S of its source (null when it does not show it)
  function timelineOf(L, s) {
    const a = srcTime(L, lin(L)), b = srcTime(L, lout(L)), lo = Math.min(a, b), hi = Math.max(a, b);
    if (s < lo - 1e-3 || s > hi + 1e-3) return null;
    const up = !L.p.reverse; let x = lin(L), y = lout(L);
    for (let i = 0; i < 40; i++) { const m = (x + y) / 2, v = srcTime(L, m); if ((v < s) === up) x = m; else y = m; }
    return (x + y) / 2;
  }
  // every word heard on the timeline, in order: from video clips and audio clips that play, each with its time
  function spokenWords(range = {}) {
    const out = [];
    for (const L of S.layers) {
      if (L.type !== 'video' || L.hidden || L.p.mute || (groupOf(L)?.hidden)) continue;
      const ws = S.assets[L.p.asset]?.words; if (!ws?.length) continue;
      for (const w of ws) {
        let t = timelineOf(L, w.t), e = timelineOf(L, w.end);
        if (t == null && e == null) continue;
        if (L.p.reverse) [t, e] = [e, t];
        t ??= lin(L); e ??= lout(L);
        if (e - t < .01) continue;
        out.push({ w: w.w, t, end: e, from: L.id });
      }
    }
    for (const T of tracks()) {
      if (T.muted) continue;
      for (const c of T.clips) {
        const ws = S.sounds?.[c.sound]?.words; if (!ws?.length) continue;
        for (const w of ws) {
          const t = c.start + (w.t - c.in), e = c.start + (w.end - c.in);
          if (e <= c.start + .01 || t >= c.start + c.len - .01) continue;
          out.push({ w: w.w, t: Math.max(c.start, t), end: Math.min(c.start + c.len, e), from: c.id });
        }
      }
    }
    out.sort((x, y) => x.t - y.t);
    const lo = range.start != null ? tm(range.start) : -1, hi = range.end != null ? tm(range.end) : Infinity;
    return out.map((w, i) => ({ i, ...w })).filter(w => w.end > lo && w.t < hi);
  }
  // the clip a transcript is for: a video layer (its file) or an audio clip (its sound)
  function speaker(ref) {
    const [, c] = findClip(String(ref));
    if (c) return { kind: 'sound', key: c.sound, holder: S.sounds[c.sound], clip: c, toSource: t => c.in + (t - c.start) };
    const L = video(ref); return { kind: 'video', key: L.p.asset, holder: S.assets[L.p.asset], layer: L, toSource: t => srcTime(L, t) };
  }
  function setTranscript(a) {
    const sp = speaker(a.clip), words = [];
    for (const w of a.words || []) {
      const text = wordText(w), t0 = +(w.t ?? w.start), t1 = +(w.end ?? w.stop ?? (t0 + .3));
      if (!text || !isFinite(t0) || !isFinite(t1)) continue;
      let s = t0, e = Math.max(t1, t0 + .02);
      if (a.times === 'timeline') { s = sp.toSource(t0); e = sp.toSource(e); if (e < s) [s, e] = [e, s]; }
      words.push({ w: text, t: r3(s), end: r3(e) });
    }
    if (!words.length) throw new Error('No words: give each one its text and start and end seconds');
    words.sort((x, y) => x.t - y.t);
    if (a.replace === false && sp.holder.words?.length) sp.holder.words = [...sp.holder.words.filter(x => x.end <= words[0].t || x.t >= words.at(-1).end), ...words].sort((x, y) => x.t - y.t);
    else sp.holder.words = words;
    return { words: sp.holder.words.length, file: sp.holder.name };
  }
  // a span of words to cut: from the first one's start to the next one's start (its pause goes with it), but never
  // more than a third of a second of silence after the last word
  function wordSpan(ws, i, j) {
    const first = ws[i], last = ws[j], prev = ws[i - 1], next = ws[j + 1];
    const a = Math.max(prev ? prev.end : 0, first.t - .02), b = next ? Math.min(next.t, last.end + .33) : last.end + .05;
    return [a, Math.max(a + .02, b)];
  }
  const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, '').trim();
  function findPhrase(ws, phrase, nth) {
    const want = norm(phrase).split(/\s+/).filter(Boolean), hits = [];
    if (!want.length) throw new Error('Give the words to find');
    for (let i = 0; i + want.length <= ws.length; i++) if (want.every((x, k) => norm(ws[i + k].w) === x)) hits.push([i, i + want.length - 1]);
    if (!hits.length) throw new Error(`"${phrase}" is not said anywhere in the transcript`);
    if (nth === 'all') return hits;
    const n = nth == null ? 1 : +nth; if (n > hits.length || n < 1) throw new Error(`"${phrase}" is said ${hits.length} time(s)`);
    return [hits[n - 1]];
  }
  const FILLERS = ['um', 'umm', 'uh', 'uhh', 'uhm', 'erm', 'er', 'ah', 'eh', 'hmm', 'mm', 'mhm'];

  // the sound a clip's source holds, made small for speech to text: 16 kHz, one channel, 16 bit WAV, as base64
  async function speechWav(ref) {
    const sp = speaker(ref);
    let buf;
    if (sp.kind === 'video') buf = await clipSound(sp.key);
    else { const ac = new (window.AudioContext || window.webkitAudioContext)();
      try { buf = await ac.decodeAudioData(await (await fetch(SND[sp.key])).arrayBuffer()); } catch { buf = null; } finally { ac.close(); } }
    if (!buf) throw new Error(`${sp.holder.name} has no sound this browser can read`);
    const SR = 16000, off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * SR)), SR);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    const mono = await off.startRendering();
    return { wav: await b64(wavBlob(mono)), seconds: r3(buf.duration), file: sp.holder.name };
  }
  const b64 = async blob => { const u8 = new Uint8Array(await blob.arrayBuffer()); let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

  // ----- punch-ins: a cut or a push in closer, on a beat or a word, and back out -----
  function punchIn(L, a) {
    const at = frame(tm(a.at)), zoom = Math.max(1.01, Math.min(4, +a.zoom || 1.15)), until = a.until != null ? frame(tm(a.until)) : null;
    if (at < lin(L) - 1e-3 || at > lout(L) + 1e-3) throw new Error(`${at}s is outside "${L.name}" (${r3(lin(L))}s to ${r3(lout(L))}s)`);
    const s0 = val(L, 'scale', at - 1e-3), x0 = val(L, 'x', at - 1e-3), y0 = val(L, 'y', at - 1e-3), push = a.mode === 'push';
    const dur = Math.max(1 / FPS, +a.duration || (push ? .5 : 0)), s1 = s0 * zoom;
    // closer on a point of the canvas: the layer moves so that point stays where it is as it grows
    const [fx, fy] = Array.isArray(a.focus) ? a.focus.map(Number) : [x0, y0], x1 = fx + (x0 - fx) * zoom, y1 = fy + (y0 - fy) * zoom;
    const keyAt = (t, s, x, y, ease) => { setKey(L, 'scale', t, r3(s), ease); setKey(L, 'x', t, r3(x), ease); setKey(L, 'y', t, r3(y), ease); };
    const ease = easeName(a.ease) ? a.ease : push ? 'easeInOut' : 'step';
    const before = push ? at : Math.max(lin(L), at - 1 / FPS);
    keyAt(before, s0, x0, y0, ease); keyAt(push ? at + dur : at, s1, x1, y1, 'step');
    if (until != null && until > at) { keyAt(push ? Math.max(at + dur, until - dur) : until - 1 / FPS, s1, x1, y1, push ? 'easeInOut' : 'step'); keyAt(until, s0, x0, y0, 'step'); }
    return { at, zoom, until };
  }
  const easeName = e => e && (EASE_ITEMS.some(i => i.value === e) || parseBezier(e));

  // ----- a new frame shape, the subject kept in it -----
  const ASPECT = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5, '4:3': 4 / 3, '21:9': 21 / 9, '2.39:1': 2.39 };
  // where the person is across a clip's frames, 0 (left) to 1 (right), from the server's cut-out masks
  async function personTrack(L, every = .5) {
    const v = document.createElement('video'); v.muted = true; v.src = VURL[L.p.asset];
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('The clip would not load')); setTimeout(() => no(new Error('The clip took too long to load')), 20000); });
    const cv = document.createElement('canvas'), k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
    cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k); const g = cv.getContext('2d', { willReadFrequently: true });
    const seek = s => new Promise(ok => { v.onseeked = ok; v.currentTime = s; });
    const out = [];
    for (let t = lin(L); t <= lout(L) + 1e-3; t += every) {
      await seek(clipT(L, t)); g.drawImage(v, 0, 0, cv.width, cv.height);
      const body = await new Promise(r => cv.toBlob(r, 'image/jpeg', .9)); let res;
      for (let tries = 0; ; tries++) {
        res = await fetch('/api/cutout/mask', { method: 'POST', body });
        if (res.status !== 202 || tries > 200) break; await new Promise(r => setTimeout(r, 1500));
      }
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `finding the person failed (${res.status})`);
      const bmp = await createImageBitmap(await res.blob()), mc = document.createElement('canvas'); mc.width = 64; mc.height = 36;
      const mg = mc.getContext('2d', { willReadFrequently: true }); mg.drawImage(bmp, 0, 0, 64, 36);
      const d = mg.getImageData(0, 0, 64, 36).data; let sx = 0, sw = 0;
      // the mask is grey: white where the person is
      for (let i = 0; i < d.length; i += 4) { const w = d[i] / 255; if (w > .3) { sx += ((i / 4) % 64 + .5) / 64 * w; sw += w; } }
      if (sw > 2) out.push([t, sx / sw]);
    }
    v.removeAttribute('src'); v.load();
    // smoothed, so the frame glides rather than shakes
    return out.map(([t], i) => { const win = out.slice(Math.max(0, i - 2), i + 3); return [t, win.reduce((n, x) => n + x[1], 0) / win.length]; });
  }
  async function reframe(a) {
    const ow = S.w, oh = S.h;
    let w = +a.width || 0, h = +a.height || 0;
    if (a.aspect) { const r = ASPECT[a.aspect] || (([x, y]) => x / y)(String(a.aspect).split(':').map(Number)); if (!(r > 0)) throw new Error(`Unknown frame shape ${a.aspect}`);
      const short = Math.min(ow, oh); if (r >= 1) { h = short; w = Math.round(short * r); } else { w = short; h = Math.round(short / r); } }
    if (!(w > 0 && h > 0)) throw new Error('Give an aspect such as "9:16", or a width and height');
    w = Math.round(w / 2) * 2; h = Math.round(h / 2) * 2;
    resizeComp(w, h, 'keep');
    const only = a.layers?.length ? new Set(a.layers.map(r => findL(r).id)) : null, done = [];
    for (const L of S.layers) {
      if (!['video', 'image'].includes(L.type) || (only && !only.has(L.id))) continue;
      // a clip that filled the old frame fills the new one; one that did not stays as it is unless named
      const filled = L.p.w >= ow * .98 && L.p.h >= oh * .98;
      if (!filled && !only) continue;
      const A = S.assets[L.p.asset] || { w: L.p.w, h: L.p.h }, k = Math.max(w / A.w, h / A.h), lw = Math.round(A.w * k), lh = Math.round(A.h * k);
      L.p.w = lw; L.p.h = lh; L.p.y = h / 2; delete L.keys.w; delete L.keys.h;
      const place = f => r3(Math.max(w - lw / 2, Math.min(lw / 2, w / 2 - (f - .5) * lw)));
      let track = null;
      if (a.follow === 'person' && L.type === 'video') track = await personTrack(L, +a.every || .5);
      const keys = track?.length ? track : Array.isArray(a.focus) ? a.focus.map(f => [tm(f.t), +f.x]) : null;
      delete L.keys.x;
      if (keys?.length > 1) for (const [t, f] of keys) setKey(L, 'x', frame(t), place(f), 'easeInOut');
      else L.p.x = place(keys?.length ? keys[0][1] : +(a.focus ?? .5));
      done.push({ id: L.id, name: L.name, ...(track ? { tracked_points: track.length, ...(track.length ? {} : { note: 'no person was found in it, so it is centred' }) } : {}) });
    }
    return { width: w, height: h, clips: done };
  }

  // ----- matching one clip's colour to another's -----
  async function frameStats(L, n = 6) {
    const img = L.type === 'video' ? document.createElement('video') : imageFor(L.p.asset);
    if (L.type === 'video') { img.muted = true; img.src = VURL[L.p.asset];
      await new Promise((ok, no) => { img.onloadeddata = ok; img.onerror = () => no(new Error(`${L.name} would not load`)); }); }
    const c = document.createElement('canvas'); c.width = 96; c.height = 54; const g = c.getContext('2d', { willReadFrequently: true });
    const acc = { r: 0, g: 0, b: 0, l: 0, l2: 0, ch: 0, n: 0 };
    for (let k = 0; k < (L.type === 'video' ? n : 1); k++) {
      if (L.type === 'video') { const t = lin(L) + (lout(L) - lin(L)) * (k + .5) / n; await new Promise(ok => { img.onseeked = ok; img.currentTime = clipT(L, t); }); }
      g.drawImage(img, 0, 0, 96, 54); const d = g.getImageData(0, 0, 96, 54).data;
      for (let i = 0; i < d.length; i += 4) { const R = d[i], G = d[i + 1], B = d[i + 2], Y = .2126 * R + .7152 * G + .0722 * B;
        acc.r += R; acc.g += G; acc.b += B; acc.l += Y; acc.l2 += Y * Y; acc.ch += Math.max(R, G, B) - Math.min(R, G, B); acc.n++; }
    }
    if (L.type === 'video') { img.removeAttribute('src'); img.load(); }
    const m = x => x / acc.n, l = m(acc.l);
    return { r: m(acc.r), g: m(acc.g), b: m(acc.b), l, sd: Math.sqrt(Math.max(1, m(acc.l2) - l * l)), ch: Math.max(1, m(acc.ch)) };
  }
  async function matchColor(L, R, amount = 1) {
    const s = await frameStats(L), t = await frameStats(R), mix = (x, n) => 1 + (x - 1) * n;
    // pictures that read as pure black are pictures this browser could not read: grading to them would be a guess
    for (const [X, st] of [[L, s], [R, t]]) if (!(st.l > .5)) throw new Error(`Could not read the pictures of "${X.name}" (they read as black)`);
    const gr = mix(t.r / Math.max(1, s.r), amount), gg = mix(t.g / Math.max(1, s.g), amount), gb = mix(t.b / Math.max(1, s.b), amount);
    // the grade's white balance and exposure (grade.js): red × (1 + temp/400), green × (1 - tint/500), blue × (1 - temp/400), all × 2^expo
    const ex = Math.max(.05, (gr + gb) / 2), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const p = { expo: r3(clamp(Math.log2(ex), -2, 2)), temp: Math.round(clamp(200 * (gr - gb) / ex, -100, 100)), tint: Math.round(clamp((1 - gg / ex) * 500, -100, 100)),
      contrast: Math.round(clamp(100 * mix(t.sd / s.sd, amount), 60, 170)), sat: Math.round(clamp(100 * mix((t.ch / t.l) / (s.ch / s.l), amount), 40, 200)) };
    Object.assign(L.p, p); for (const k of Object.keys(p)) delete L.keys[k];
    return p;
  }

  // ----- a check of the cut -----
  function check() {
    const issues = [], pics = S.layers.filter(L => PICTURE.has(L.type) && !L.hidden);
    for (const [a, b] of gaps()) issues.push({ kind: 'gap', start: a, end: b, note: `nothing but the background shows for ${r3(b - a)}s` });
    for (const L of S.layers) {
      if (L.hidden) continue;
      const len = lout(L) - lin(L);
      if (PICTURE.has(L.type) && len < .25 && len > 0) issues.push({ kind: 'flash', layer: L.id, name: L.name, start: r3(lin(L)), note: `on screen for only ${r3(len)}s` });
      for (const [side, tr] of [['in', L.tin], ['out', L.tout]]) if (tr && tr.dur > len / 2 + 1e-3) issues.push({ kind: 'long_transition', layer: L.id, name: L.name, note: `its transition ${side} (${tr.dur}s) is over half the clip` });
      if (L.type === 'video') {
        const A = S.assets[L.p.asset]; if (!A) { issues.push({ kind: 'missing_media', layer: L.id, name: L.name, note: 'its file is not in the project' }); continue; }
        if (!L.keys.speed?.length && !L.p.reverse && (L.p.vin || 0) + played(L, lout(L)) > (A.dur || 0) + .05)
          issues.push({ kind: 'past_source_end', layer: L.id, name: L.name, start: r3(lin(L)), note: `runs ${r3((L.p.vin || 0) + played(L, lout(L)) - A.dur)}s past the end of ${A.name}, so its last frame holds` });
      }
      if (L.out != null && L.out > S.dur + 1e-3) issues.push({ kind: 'past_timeline_end', layer: L.id, name: L.name, note: 'ends after the timeline does' });
    }
    // two clips' own sound at once (a cutaway left with its sound on, say)
    const talk = S.layers.filter(L => L.type === 'video' && !L.hidden && !L.p.mute && (L.p.vol ?? 100) > 0 && (L.keys.speed?.length || (L.p.speed ?? 100) > 1)).sort((x, y) => lin(x) - lin(y));
    for (let i = 0; i < talk.length; i++) for (let j = i + 1; j < talk.length; j++) {
      const a = talk[i], b = talk[j], s = Math.max(lin(a), lin(b)), e = Math.min(lout(a), lout(b));
      const fade = Math.max(a.tout?.dur || 0, b.tin?.dur || 0, a.tin?.dur || 0, b.tout?.dur || 0);
      if (e - s > fade + .1 && S.assets[a.p.asset] && S.assets[b.p.asset]) issues.push({ kind: 'sound_overlap', layers: [a.id, b.id], start: r3(s), end: r3(e), note: `"${a.name}" and "${b.name}" both play their own sound` });
    }
    for (const [T, c] of allClips()) if (c.start + c.len > S.dur + 1e-3) issues.push({ kind: 'audio_past_end', clip: c.id, track: T.name, note: 'runs past the end of the timeline' });
    const caps = S.layers.filter(L => L.type === 'text' && groupOf(L)?.captions), m = Math.min(S.w, S.h) * .04;
    for (const L of caps) { const h = (L.p.size || 100) * 1.2 * (String(L.p.text).split('\n').length); if (L.p.y + h / 2 > S.h - m || L.p.y - h / 2 < m) { issues.push({ kind: 'caption_off_safe_area', layer: L.id, note: 'a caption sits too near the edge of the frame' }); break; } }
    if (!pics.length) issues.push({ kind: 'no_picture', note: 'no video, image or 3D world is on the timeline' });
    // the first few of each kind, and how many more there are
    const seen = {}, shown = issues.filter(i => (seen[i.kind] = (seen[i.kind] || 0) + 1) <= 8);
    const more = Object.entries(seen).filter(([, n]) => n > 8).map(([k, n]) => `${n - 8} more ${k}`);
    return { ok: true, issues: shown, ...(more.length ? { not_shown: more } : {}), clean: !issues.length, duration: S.dur, note: issues.length ? 'times are seconds on the timeline' : 'nothing found to fix; still look at it with see_frames and listen to it' };
  }

  // ----- rendering the finished video to a file, on the computer the Riptide server runs on -----
  async function renderVideo(a) {
    if (playing) togglePlay();
    // a preset (one of Export's, by its id or name, or one saved in this browser) gives the settings that are not given
    let P = {};
    if (a.preset) { const w = String(a.preset).trim().toLowerCase(), mine = savedPresets();
      const hit = EXPORT_PRESETS.find(x => x[0] === w || x[1].toLowerCase() === w) || Object.entries(mine).map(([n, v]) => [n, n, v]).find(x => x[0].toLowerCase() === w);
      if (!hit) throw new Error(`No export preset ${JSON.stringify(a.preset)}. Presets: ${[...EXPORT_PRESETS.map(x => `${x[0]} (${x[1]})`), ...Object.keys(mine)].join(', ')}`);
      P = hit[2]; }
    const fmt = a.format || P.format || 'mp4'; if (!['mp4', 'webm', 'mov', 'gif', 'png'].includes(fmt)) throw new Error('format is mp4, webm, mov, gif or png (a zip of frames)');
    const fps0 = a.fps ?? P.fps;
    const o = { format: fmt, fps: [24, 25, 30, 60].includes(+fps0) ? +fps0 : 30, res: a.resolution != null ? +a.resolution : P.res != null ? +P.res : 1080, quality: a.quality || P.quality || 'high',
      aspect: a.aspect || P.aspect || 'canvas', fit: a.fit || P.fit || 'fill', alpha: a.transparent != null ? !!a.transparent : !!P.alpha, ...(a.burn_in || P.burn ? { burn: a.burn_in || P.burn } : {}) };
    const start = Math.max(0, tm(a.start) ?? 0), end = Math.min(S.dur, tm(a.end) ?? S.dur);
    if (!(end > start)) throw new Error('The end must come after the start');
    const frames = Math.max(1, Math.round((end - start) * o.fps)), F = exportFrame(o), alpha = o.alpha && alphaOK(o, false);
    const oc = document.createElement('canvas'); oc.width = F.W; oc.height = F.H; const octx = oc.getContext('2d'), keep = time, sel0 = sel;
    sel = null; const btn = $('#export'), lab = btn?.querySelector('span'); btn?.classList.add('busy');
    try {
      if (typeof Voices !== 'undefined') { await Voices.sync(); await Voices.idle(); }
      if (typeof Reactive !== 'undefined') await Reactive.ready();
      await Fonts.ready(S.layers);
      const { id } = await (await api('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fps: o.fps, format: fmt, quality: o.quality, alpha, ...(typeof Pano !== 'undefined' ? Pano.exportMeta() : {}) }) })).json();
      for (let f = 0; f < frames; f++) {
        time = start + f / o.fps; await seekVideos(time); renderScene(octx, time, F.k, { ...F.opt, transparent: alpha }); overExport(octx, f, o, F.W, F.H);
        await api(`/api/export/${id}/frame/${f}`, { method: 'POST', body: await new Promise(r => oc.toBlob(r, 'image/png')) });
        if (lab) { btn.style.setProperty('--p', (f + 1) / frames * 100 + '%'); lab.textContent = `Rendering ${Math.round((f + 1) / frames * 100)}%`; }
      }
      const withSound = a.audio !== false && hasSound() && ['mp4', 'webm', 'mov'].includes(fmt);
      if (withSound) { const wav = await mixAudio(start, end); if (wav) await api(`/api/export/${id}/audio?offset=0&volume=1`, { method: 'POST', body: wav }); }
      const q = new URLSearchParams({ duration: String(end - start), keep: '1', name: String(a.name || projectName || 'Riptide') });
      if (a.folder) q.set('folder', String(a.folder));
      const got = await (await api(`/api/export/${id}/finish?${q}`, { method: 'POST' })).json();
      return { ok: true, message: `rendered ${got.path}`, path: got.path, bytes: got.bytes, width: F.W, height: F.H, fps: o.fps, seconds: r3(end - start), frames, sound: withSound };
    } finally {
      btn?.classList.remove('busy'); btn?.style.removeProperty('--p'); if (lab) lab.textContent = 'Export…'; time = keep; sel = sel0; refresh(true, false);
    }
  }

  Object.assign(LIVE.ops, {
    get_timeline: a => timeline(a || {}),
    // a video file the MCP server handed to the Riptide server, fetched from there and added as a clip
    add_video: async a => {
      const r = await fetch(a.url); if (!r.ok) throw new Error(`couldn't get that file from the server (${r.status})`);
      const blob = await r.blob(), type = blob.type.startsWith('video/') ? blob.type : (a.type || '').startsWith('video/') ? a.type : 'video/mp4';
      const ids = await addAssets([new File([blob], a.file || 'clip.mp4', { type })]);
      if (!ids.length) throw new Error('This browser could not open that video (MP4 with H.264, MOV or WebM work best)');
      const A = S.assets[ids[0]];
      if (a.at != null) time = frame(Math.max(0, tm(a.at) || 0));
      const len0 = S.dur; addImageLayer(ids[0]); const L = cur(); if (a.name) L.name = String(a.name);
      // at the time asked for, even past the end: the timeline grows to fit
      if (a.at != null && Math.abs(lin(L) - time) > 1e-3) { grow(time + A.dur); L.in = time; L.out = time + A.dur; }
      if (a.cover !== false) { const k = Math.max(S.w / A.w, S.h / A.h); Object.assign(L.p, { x: S.w / 2, y: S.h / 2, w: Math.round(A.w * k), h: Math.round(A.h * k) }); }
      if (a.muted) L.p.mute = true;
      return say(`added the clip "${L.name}" (${fmtTime(A.dur || 0)})`, { id: L.id, asset: ids[0], seconds: r3(A.dur), width: A.w, height: A.h, start: r3(lin(L)), end: r3(lout(L)), ...(S.dur !== len0 ? { timeline: S.dur } : {}) });
    },
    trim_clip: a => {
      const L = findL(a.id), was = [lin(L), lout(L)];
      let s = a.start != null ? frame(tm(a.start)) : was[0], e = a.end != null ? frame(tm(a.end)) : was[1];
      if (a.length != null) e = s + Math.max(1 / FPS, +a.length);
      if (!(e > s)) throw new Error('The end must come after the start');
      if (L.type === 'video') {
        // the frames stay where they are: a later start starts later in the source too, an earlier one earlier
        if (a.source_in != null) { const A = S.assets[L.p.asset]; L.p.vin = Math.max(0, Math.min((A?.dur || 1e9) - 1 / FPS, +a.source_in)); }
        else if (s !== was[0] && !L.p.reverse) {
          if (s > was[0]) L.p.vin = (L.p.vin || 0) + played(L, s);
          else {
            const k = Math.max(.01, (L.p.speed ?? 100) / 100), back = (was[0] - s) * k, v = L.p.vin || 0;
            // no earlier than the source's first frame
            if (back > v) s = frame(was[0] - v / k);
            L.p.vin = Math.max(0, v - back);
          }
        }
      }
      L.in = s; L.out = e; grow(e);
      let moved = 0;
      if (a.ripple && Math.abs(e - was[1]) > 1e-6) { const D = e - was[1]; for (const X of S.layers) if (X !== L && lin(X) >= was[1] - 1e-3) { moveLayer(X, D); moved++; }
        for (const [, c] of allClips()) if (c.start >= was[1] - 1e-3) c.start = Math.max(0, c.start + D); if (D < 0) S.dur = Math.max(e, S.dur + D); else grow(S.dur + D); }
      SPEEDTAB.delete(L.id); syncAudio(true);
      return say(`"${L.name}" now plays from ${r3(s)}s to ${r3(e)}s`, { clip: clipInfo(L), ...(moved ? { moved } : {}) });
    },
    split_clip: a => {
      const L = findL(a.id), ts = [].concat(a.at ?? a.times ?? []).map(t => frame(tm(t))).sort((x, y) => x - y), made = [L.id]; let curL = L;
      if (!ts.length) throw new Error('Give the time (or times) to split at');
      for (const t of ts) { if (t <= lin(curL) + 1e-3 || t >= lout(curL) - 1e-3) continue; curL = splitAt(curL, t); made.push(curL.id); }
      if (made.length < 2) throw new Error(`None of those times is inside "${L.name}" (${r3(lin(L))}s to ${r3(lout(L))}s)`);
      SPEEDTAB.clear();
      return say(`split "${L.name}" into ${made.length} pieces`, { pieces: made.map(id => clipInfo(S.layers.find(l => l.id === id))) });
    },
    move_clip: a => {
      const ids = [].concat(a.id), Ls = ids.map(findL), base = Math.min(...Ls.map(lin));
      const D = a.start != null ? frame(tm(a.start)) - base : +a.by || 0;
      for (const L of Ls) { moveLayer(L, D); for (const K of S.layers.filter(k => k.parent === L.id)) moveLayer(K, D); grow(lout(L)); }
      return say(`moved ${Ls.length} clip(s) by ${r3(D)}s`, { clips: Ls.map(clipInfo) });
    },
    cut_range: a => { const r = cutRange(frame(tm(a.start)), frame(tm(a.end)));
      return say(`cut ${r.seconds}s out of the timeline at ${r3(tm(a.start))}s: everything after moved up`, { ...r, duration: S.dur }); },
    ripple_delete: a => {
      const Ls = [].concat(a.id).map(findL), s = Math.min(...Ls.map(lin)), e = Math.max(...Ls.map(lout)), ids = new Set(Ls.map(l => l.id));
      for (const L of Ls) { remove(L); for (const K of S.layers.filter(k => k.parent === L.id)) remove(K); }
      // close the hole only when nothing else shows there, as an editor does
      const covered = S.layers.some(X => !ids.has(X.id) && PICTURE.has(X.type) && !X.hidden && lin(X) < e - 1e-3 && lout(X) > s + 1e-3);
      if (covered || a.close_gap === false) { tidyGroups(); return say(`deleted ${Ls.length} clip(s)${covered ? '; something else plays there, so nothing moved' : ''}`, { closed: false }); }
      Cutter.shiftAfter(e, -(e - s)); S.markers = (S.markers || []).filter(m => !(m.t > s && m.t < e)); for (const m of S.markers) if (m.t >= e) m.t = r3(m.t - (e - s));
      S.dur = Math.max(1 / FPS, Math.round((S.dur - (e - s)) * FPS) / FPS); tidyGroups(); syncAudio(true);
      return say(`deleted ${Ls.length} clip(s) and closed the ${r3(e - s)}s gap`, { closed: true, seconds: r3(e - s), duration: S.dur });
    },
    // clips one after another, in the order given: a rough cut, or a montage cut to the beat
    sequence_clips: async a => {
      const Ls = (a.ids || []).map(findL); if (!Ls.length) throw new Error('Give the clips in the order they should play');
      let at = a.start != null ? frame(tm(a.start)) : 0; const gap = +a.gap || 0, out = [];
      let beats = null;
      if (a.beats) { const r = await LIVE.ops.find_beats({}); beats = (r.beats || []).map(Number).filter(t => t >= at - 1e-3); if (beats.length < 2) throw new Error('No beats found: add music with a clear beat first, or set the tempo'); }
      Ls.forEach((L, i) => {
        let len = a.lengths?.[i] != null ? +a.lengths[i] : a.length != null ? +a.length : lout(L) - lin(L);
        if (beats) { const k = beats.findIndex(t => t >= at - 1e-3), n = Math.max(1, Math.round(+a.beats)); const to = beats[k + n] ?? beats.at(-1); if (to > at) len = to - at; }
        const keepSrc = L.type === 'video' ? srcTime(L, lin(L)) : null;
        const D = at - lin(L); moveLayer(L, D); L.out = frame(at + Math.max(1 / FPS, len)); if (keepSrc != null && !L.p.reverse) L.p.vin = keepSrc;
        if (a.transition && i) { L.tin = { kind: a.transition, dur: Math.min(+a.transition_length || .4, len / 2), dir: 'left' }; }
        grow(lout(L)); out.push(clipInfo(L)); at = lout(L) + gap - (a.transition && Ls[i + 1] ? Math.min(+a.transition_length || .4, len / 2) : 0);
      });
      // each later clip above the one before, in the places the clips held, so a transition plays over the clip before
      const slots = Ls.map(L => S.layers.indexOf(L)).sort((x, y) => x - y); Ls.forEach((L, i) => { S.layers[slots[i]] = L; });
      SPEEDTAB.clear();
      if (a.fit_timeline !== false) S.dur = Math.max(...out.map(c => c.end), ...S.layers.filter(L => !Ls.includes(L) && L.out != null && (PICTURE.has(L.type) || L.type === 'text')).map(L => L.out), 1 / FPS);
      return say(`lined up ${Ls.length} clips from ${r3(out[0].start)}s to ${r3(out.at(-1).end)}s`, { clips: out, duration: S.dur });
    },
    set_transition: a => {
      const L = findL(a.id), kind = a.kind || 'fade';
      if (kind !== 'none' && !TRANSITIONS.some(t => t[0] === kind)) throw new Error(`Unknown transition. Kinds: ${TRANSITIONS.map(t => t[0]).join(', ')}, or none`);
      if (TR_VIDEO.has(kind) && L.type !== 'video') throw new Error('A smooth cut is for video clips');
      const d = a.duration != null ? Math.max(1 / FPS, +a.duration) : .5;
      if (a.side === 'next') { transitionToNext(L, kind === 'none' ? 'fade' : kind, d); return say(`transition from "${L.name}" to the next clip`, { clip: clipInfo(L) }); }
      const side = a.side === 'out' ? 'out' : 'in';
      if (kind === 'none') { delete L[side === 'in' ? 'tin' : 'tout']; return say(`no transition ${side} on "${L.name}"`); }
      L[side === 'in' ? 'tin' : 'tout'] = { kind, dur: Math.min(d, lout(L) - lin(L)), dir: a.direction || 'left' };
      const alone = kind === 'smooth' && !Tween.partner(L, side === 'out');
      return say(`${kind} ${side} on "${L.name}", ${r3(d)}s${alone ? `; it does nothing until a clip ${side === 'in' ? 'ends where this one starts' : 'starts where this one ends'}` : ''}`, { clip: clipInfo(L) });
    },
    set_speed: a => {
      const L = video(a.id), span = played(L, lout(L)), s0 = lin(L);
      if (a.reverse != null) L.p.reverse = !!a.reverse;
      if (a.keep_pitch != null) L.p.keepPitch = !!a.keep_pitch;
      if (a.smooth != null) { if (!['none', 'blend', 'flow'].includes(a.smooth)) throw new Error('smooth is none, blend or flow'); L.p.tween = a.smooth; }
      if (a.ramp_to != null) {
        const from = +(a.speed ?? L.p.speed ?? 100), to = +a.ramp_to, t0 = a.ramp_start != null ? tm(a.ramp_start) : lin(L), t1 = a.ramp_end != null ? tm(a.ramp_end) : lout(L);
        delete L.keys.speed; setKey(L, 'speed', t0, from, a.ease || 'easeInOut'); setKey(L, 'speed', t1, to, 'easeInOut');
      } else if (a.speed != null) {
        const sp = Math.max(0, Math.min(1600, +a.speed)); delete L.keys.speed; L.p.speed = sp;
        // the same stretch of the source, faster or slower, unless asked to keep the clip's length
        if (a.keep_length !== true && sp > 0) { L.out = frame(s0 + span * 100 / sp); grow(L.out); }
      }
      SPEEDTAB.delete(L.id); syncAudio(true);
      return say(`"${L.name}" ${L.keys.speed?.length ? 'ramps its speed' : `plays at ${L.p.speed ?? 100}%`}${L.p.reverse ? ', backwards' : ''}${L.p.tween && L.p.tween !== 'none' ? `, with ${L.p.tween === 'flow' ? 'optical flow' : 'blended frames'} between its own` : ''}`, { clip: clipInfo(L) });
    },
    hold_frame: a => {
      const L = video(a.id); time = frame(tm(a.at)); sel = L.id;
      if (time <= lin(L) + 1e-3 || time >= lout(L) - 1e-3) throw new Error(`${time}s is not inside "${L.name}"`);
      holdFrame(L, Math.max(1 / FPS, +a.seconds || 2));
      return say(`held the frame at ${r3(time)}s for ${+a.seconds || 2}s`, { held: clipInfo(S.layers.find(l => l.id === sel)) });
    },
    set_transcript: a => { const r = setTranscript(a); return say(`${r.words} words kept with ${r.file}`, r); },
    get_transcript: a => {
      const ws = spokenWords(a || {}); let hits;
      if (a?.find) hits = findPhrase(spokenWords(), a.find, 'all').map(([i, j]) => ({ from: i, to: j, start: r3(spokenWords()[i].t) }));
      if (!ws.length && !hits) return { ok: true, words: [], note: 'No clip on the timeline has a transcript yet: transcribe it, or give its words with set_transcript' };
      return { ok: true, text: ws.map(w => `[${w.i}] ${w.w}`).join(' '), words: ws.map(w => ({ i: w.i, w: w.w, t: r3(w.t), end: r3(w.end), from: w.from })), ...(hits ? { found: hits } : {}),
        note: 'i numbers each word heard on the timeline, as it plays now; cut_words takes them' };
    },
    cut_words: a => {
      const ws = spokenWords(); if (!ws.length) throw new Error('No clip on the timeline has a transcript yet');
      let spans = [];
      if (a.phrase) spans = findPhrase(ws, a.phrase, a.occurrence ?? 1).map(([i, j]) => wordSpan(ws, i, j));
      else for (const r of [].concat(a.ranges ?? [[a.from, a.to ?? a.from]])) {
        const [i, j] = Array.isArray(r) ? r : [r, r]; if (!(i >= 0 && j < ws.length && j >= i)) throw new Error(`Words run from 0 to ${ws.length - 1}`); spans.push(wordSpan(ws, +i, +j)); }
      const r = cutRanges(spans);
      return say(`cut ${spans.length} stretch(es) of words, ${r.seconds}s`, { ...r, duration: S.dur });
    },
    remove_fillers: a => {
      const ws = spokenWords(); if (!ws.length) throw new Error('No clip on the timeline has a transcript yet');
      const fill = new Set((a.words?.length ? a.words : FILLERS).map(norm)), spans = [], found = [];
      ws.forEach((w, i) => {
        const n = norm(w.w), dup = a.repeats !== false && i && n && n === norm(ws[i - 1].w) && w.t - ws[i - 1].end < .6;
        if (fill.has(n) || dup) { spans.push(wordSpan(ws, i, i)); found.push(w.w); }
      });
      if (!spans.length) return { ok: true, message: 'no filler words found', cuts: [], seconds: 0 };
      const r = cutRanges(spans);
      return say(`took out ${found.length} filler word(s), ${r.seconds}s`, { ...r, words: found, duration: S.dur });
    },
    speech_audio: a => speechWav(a.clip),
    // the timeline's mix (or a stretch of it) as a WAV, to listen to or for speech to text
    export_audio: async a => {
      const s = Math.max(0, tm(a.start) ?? 0), e = Math.min(S.dur, tm(a.end) ?? S.dur);
      if (a.clip != null) return speechWav(a.clip);
      const wav = await mixAudio(s, e); if (!wav) throw new Error('Nothing on the timeline makes a sound there');
      return { ok: true, wav: await b64(wav), seconds: r3(e - s) };
    },
    punch_in: a => {
      const L = findL(a.id), ats = [].concat(a.at), done = [];
      for (let i = 0; i < ats.length; i++) done.push(punchIn(L, { ...a, at: ats[i], until: [].concat(a.until ?? [])[i] ?? (a.hold != null ? tm(ats[i]) + +a.hold : null) }));
      return say(`${done.length} punch-in(s) on "${L.name}"`, { punches: done });
    },
    reframe: async a => { const r = await reframe(a || {}); return say(`the frame is now ${r.width}×${r.height}; ${r.clips.length} clip(s) refitted`, r); },
    match_color: async a => { const L = findL(a.id), R = findL(a.to); if (![L, R].every(X => ['video', 'image'].includes(X.type))) throw new Error('Both must be video or image layers');
      const p = await matchColor(L, R, a.amount != null ? Math.max(0, Math.min(1, +a.amount)) : 1); return say(`graded "${L.name}" to match "${R.name}"`, { set: p }); },
    check_edit: () => check(),
    render_video: a => renderVideo(a || {}),
  });

  // a track that dips under voices, through the same tool that sets its volume
  const trackOp = LIVE.ops.set_audio_track;
  LIVE.ops.set_audio_track = a => {
    if (a?.duck != null && !a.delete) { const T = tracks().find((T, i) => T.id === String(a.track) || T.name === String(a.track) || String(i + 1) === String(a.track));
      if (!T) return trackOp(a); T.duck = !!a.duck; }
    const r = trackOp(a); if (a?.duck != null && r?.ok) r.message += a.duck ? ', ducks under voices' : ', no longer ducks';
    return r;
  };

  return { cutRange, cutRanges, splitAt, spokenWords, timeline, check };
})();
