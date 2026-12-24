// ---------- Sound shapes: the music, or a voice, drawn as it plays ----------
// A Sound shape layer (Add, Sound shape) draws the sound under it: Bars of its pitches (low on the left, high on the
// right), Mirrored bars (up and down from the middle), a Ring of bars round a circle, a smooth Spectrum line, the Wave
// itself as a scope draws it, or Voice bars (how loud it has been over the last few seconds, scrolling, as a voice
// note shows it). It follows the whole mix, one track, or the microphone live. Bars, Gap %, Low Hz and High Hz,
// Boost dB, Fall ms, Least px, Round ends, Seconds (for Voice bars) and Hole % (for the Ring) shape it, and it takes
// any fill, gradient, outline, glow and effect, as other shapes do. What it draws is worked out from the sound
// itself, so playing, scrubbing and exporting give the same frames.
const SoundViz = (() => {
  const KEYS = ['vzKind', 'vzSource', 'vzBars', 'vzGap', 'vzLo', 'vzHi', 'vzBoost', 'vzFall', 'vzMin', 'vzRound', 'vzSpan', 'vzHole'];
  const KINDS = [['bars', 'Bars'], ['mirror', 'Mirrored bars'], ['ring', 'Ring'], ['line', 'Spectrum line'], ['scope', 'Wave'], ['voice', 'Voice bars']];
  Object.assign(DEFAULTS, { vzKind: 'bars', vzSource: 'mix', vzBars: 48, vzGap: 30, vzLo: 40, vzHi: 12000, vzBoost: 0, vzFall: 180, vzMin: 4, vzRound: true, vzSpan: 6, vzHole: 45 });
  Object.assign(LABEL, { vzKind: 'Shape', vzSource: 'Listens to', vzBars: 'Bars', vzGap: 'Gap %', vzLo: 'Low Hz', vzHi: 'High Hz', vzBoost: 'Boost dB', vzFall: 'Fall ms', vzMin: 'Least px', vzRound: 'Round ends', vzSpan: 'Seconds', vzHole: 'Hole %' });
  PROPS.soundviz = [...FLAT, 'w', 'h', ...KEYS, 'fill', 'grad', 'mid1', 'mid2', 'mid3', 'fill2', 'gradAngle', 'gradMorph', 'stroke', 'strokeWidth', ...PHYS];
  GROUPS.splice(1, 0, ['Sound shape', KEYS]);
  ANIM.push('vzGap', 'vzBoost', 'vzMin', 'vzHole');
  FRAME_CHOICES.vzKind = KINDS;
  (window.WIDE_PROPS || (window.WIDE_PROPS = new Set())).add('vzKind');
  (window.FLAGS || (window.FLAGS = new Set())).add('vzRound');
  NEW_LAYER.soundviz = { w: 900, h: 300, fill: '#f5f4ef', name: 'Sound shape' };
  FRAMED_TYPES.add('soundviz');
  ICON.soundviz = ic('<path d="M2.5 9.5v-3M5 12V4M7.5 10.5v-5M10 13V3M12.5 11V5"/>');

  // ----- the sound: each source mixed down once, as a single line of samples -----
  const SR = 22050, N = 2048, RATE = 60;
  const jobs = new Map();          // a source's signature: { pcm } once ready, or its promise
  const sigOf = src => typeof Reactive !== 'undefined' && Reactive.sig ? Reactive.sig(src) : src;
  function pcmOf(src) {
    const sig = sigOf(src), had = jobs.get(sig); if (had) return had.pcm;
    const job = { pcm: undefined }; jobs.set(sig, job); if (jobs.size > 8) jobs.delete(jobs.keys().next().value);
    job.promise = (async () => {
      try { const lr = await Reactive.mixdown(src); if (lr) { const [L, R] = lr, m = new Float32Array(L.length); for (let i = 0; i < m.length; i++) m[i] = (L[i] + R[i]) / 2; job.pcm = m; } else job.pcm = null; }
      catch (e) { console.error('sound shape', e); job.pcm = null; }
      spec.clear(); render();
    })();
    return undefined;
  }
  // ----- the pitches at a moment: a Hann-windowed FFT round it, in decibels -----
  const rev = new Uint32Array(N), cosT = new Float64Array(N / 2), sinT = new Float64Array(N / 2), win = new Float64Array(N);
  for (let i = 0, b = Math.log2(N); i < N; i++) { let r = 0; for (let k = 0; k < b; k++) r |= ((i >> k) & 1) << (b - 1 - k); rev[i] = r; }
  for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = -Math.sin(2 * Math.PI * i / N); }
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
  const re = new Float64Array(N), im = new Float64Array(N);
  function fft() {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) { const half = size >> 1, step = N / size;
      for (let s = 0; s < N; s += size) for (let k = 0; k < half; k++) { const c = cosT[k * step], sn = sinT[k * step], a = s + k, b = a + half;
        const tr = re[b] * c - im[b] * sn, ti = re[b] * sn + im[b] * c; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } }
  }
  const spec = new Map();          // signature and frame: the magnitudes (dB) of the bins
  function spectrumAt(src, pcm, frame) {
    const key = sigOf(src) + '|' + frame, had = spec.get(key); if (had) return had;
    const c = Math.round(frame / RATE * SR) - N / 2;
    for (let i = 0; i < N; i++) { const k = c + i; re[i] = (k >= 0 && k < pcm.length ? pcm[k] : 0) * win[i]; im[i] = 0; }
    fft();
    const out = new Float32Array(N / 2); for (let i = 0; i < N / 2; i++) out[i] = 20 * Math.log10(Math.hypot(re[i], im[i]) * 4 / N + 1e-9);
    spec.set(key, out); if (spec.size > 2400) spec.delete(spec.keys().next().value); return out;
  }
  // a bar's level, 0 to 1, from the bins between two pitches (read between bins where a bar is narrower than one)
  function level(db, f0, f1, binHz, boost) {
    const a = f0 / binHz, b = f1 / binHz; let v = -200;
    if (b - a < 1) { const m = (a + b) / 2, i = Math.floor(m), t = m - i; v = (db[i] ?? -200) * (1 - t) + (db[i + 1] ?? -200) * t; }
    else for (let i = Math.floor(a); i <= Math.ceil(b) && i < db.length; i++) v = Math.max(v, db[i]);
    return Math.max(0, Math.min(1, (v + boost + 66) / 58));
  }
  function edges(o, n) {
    const lo = Math.max(10, +o.vzLo || 40), hi = Math.max(lo * 1.5, Math.min(SR / 2, +o.vzHi || 12000)), out = [];
    for (let i = 0; i <= n; i++) out.push(lo * (hi / lo) ** (i / n));
    return out;
  }
  // the bars this moment: each falls back over Fall ms (worked out from the frames before, so any frame is the same)
  function bars(L, o, t) {
    const n = Math.max(2, Math.min(256, Math.round(+o.vzBars || 48))), src = o.vzSource || 'mix', boost = +o.vzBoost || 0, E = edges(o, n);
    if (src === 'mic') return micBars(L, o, n, E, boost);
    const pcm = pcmOf(src); if (!pcm) return null;
    const frame = Math.round(t * RATE), fall = Math.max(0, +o.vzFall || 0) / 1000, back = fall ? Math.min(90, Math.ceil(fall * 3 * RATE)) : 0, out = new Float32Array(n);
    for (let k = 0; k <= back; k++) { const f = frame - k; if (f < 0) break; const db = spectrumAt(src, pcm, f), w = fall ? Math.exp(-(k / RATE) / fall) : 1;
      for (let i = 0; i < n; i++) { const v = level(db, E[i], E[i + 1], SR / N, boost) * w; if (v > out[i]) out[i] = v; } }
    return out;
  }
  function wave(o, t, count) {
    const src = o.vzSource || 'mix', g = 10 ** ((+o.vzBoost || 0) / 20);
    if (src === 'mic') { const an = micAn(); if (!an) return null; const buf = new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf); return Array.from({ length: count }, (_, i) => buf[Math.floor(i * buf.length / count)] * g); }
    const pcm = pcmOf(src); if (!pcm) return null;
    const span = Math.round(SR / 30), c = Math.round(t * SR) - (span >> 1);
    return Array.from({ length: count }, (_, i) => { const k = c + Math.floor(i * span / count); return (k >= 0 && k < pcm.length ? pcm[k] : 0) * g; });
  }
  // how loud each slice of the last few seconds was (newest on the right)
  const micHist = [];
  function voice(o, t, n) {
    const src = o.vzSource || 'mix', g = 10 ** ((+o.vzBoost || 0) / 20), span = Math.max(.5, +o.vzSpan || 6), out = new Float32Array(n);
    if (src === 'mic') { const h = micHist.slice(-n); for (let i = 0; i < h.length; i++) out[n - h.length + i] = Math.min(1, h[i] * g * 3); return out; }
    const pcm = pcmOf(src); if (!pcm) return null;
    const slice = span / n * SR;
    for (let i = 0; i < n; i++) { const end = Math.round(t * SR - (n - 1 - i) * slice), a = Math.max(0, Math.round(end - slice)), b = Math.min(pcm.length, end); let s = 0;
      for (let k = a; k < b; k++) s += pcm[k] * pcm[k]; out[i] = b > a ? Math.min(1, Math.sqrt(s / (b - a)) * g * 3) : 0; }
    return out;
  }
  // ----- the microphone, through the one the music-following code keeps open -----
  const micUsed = () => S.layers.some(L => L.type === 'soundviz' && !L.hidden && L.p.vzSource === 'mic');
  (window.MIC_USERS || (window.MIC_USERS = [])).push(micUsed);
  function micAn() { const M = Reactive.mic; if (M.state === 'off') Reactive.micOn?.(); return M.state === 'on' ? M.meters.level?.an : null; }
  const micEase = new Map();
  function micBars(L, o, n, E, boost) {
    const an = micAn(); if (!an) return null;
    const db = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(db);
    const binHz = an.context.sampleRate / an.fftSize, now = performance.now(), fall = Math.max(1, +o.vzFall || 1), prev = micEase.get(L.id) || { v: new Float32Array(n), at: now };
    if (prev.v.length !== n) prev.v = new Float32Array(n);
    const k = Math.exp(-(now - prev.at) / fall), out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = Math.max(level(db, E[i], E[i + 1], binHz, boost + 10), prev.v[i] * k);
    micEase.set(L.id, { v: out, at: now });
    // and the loudness, for Voice bars
    const buf = new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; micHist.push(Math.sqrt(s / buf.length)); if (micHist.length > 600) micHist.shift();
    return out;
  }

  // ----- drawing -----
  function draw(c, L, o, t) {
    const w = Math.abs(o.w), h = Math.abs(o.h), kind = o.vzKind || 'bars', least = Math.max(0, +o.vzMin || 0), gap = Math.max(0, Math.min(95, +o.vzGap || 0)) / 100;
    c.fillStyle = fillOf(c, o, w, h); c.strokeStyle = o.stroke; c.lineWidth = o.strokeWidth;
    const n = Math.max(2, Math.min(256, Math.round(+o.vzBars || 48)));
    const rect = (x, y, bw, bh) => { if (bh <= 0 || bw <= 0) return; if (o.vzRound) c.roundRect(x, y, bw, bh, Math.min(bw, bh) / 2); else c.rect(x, y, bw, bh); };
    const finish = () => { c.fill(); if (o.strokeWidth > 0) c.stroke(); };
    if (kind === 'scope') {
      const pts = wave(o, t, Math.max(64, Math.min(1024, Math.round(w / 2)))) || [];
      c.save(); c.strokeStyle = c.fillStyle; c.lineWidth = Math.max(1, +o.strokeWidth || 4); c.lineJoin = 'round'; c.lineCap = o.vzRound ? 'round' : 'butt';
      c.beginPath(); for (let i = 0; i < Math.max(2, pts.length); i++) { const x = -w / 2 + w * i / Math.max(1, pts.length - 1), y = -Math.max(-1, Math.min(1, pts[i] || 0)) * h / 2; i ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke(); c.restore(); return;
    }
    const v = kind === 'voice' ? voice(o, t, n) : bars(L, o, t);
    const val = i => v ? v[i] : 0;
    c.beginPath();
    if (kind === 'bars' || kind === 'mirror' || kind === 'voice') {
      const step = w / n, bw = step * (1 - gap);
      for (let i = 0; i < n; i++) { const x = -w / 2 + i * step + (step - bw) / 2, bh = Math.max(least, val(i) * h);
        if (kind === 'bars') rect(x, h / 2 - bh, bw, bh); else rect(x, -bh / 2, bw, bh); }
      finish();
    } else if (kind === 'ring') {
      // round the circle and back, so the ring is even on both sides: lows at the top, highs at the bottom
      const R = Math.min(w, h) / 2, r0 = R * Math.max(0, Math.min(.95, (+o.vzHole || 0) / 100)), m = n * 2, arc = 2 * Math.PI * r0 / m, bw = Math.max(1, arc * (1 - gap));
      for (let j = 0; j < m; j++) { const i = j < n ? j : m - 1 - j, len = Math.max(least, val(i) * (R - r0)), a = -Math.PI / 2 + (j + .5) * 2 * Math.PI / m;
        c.save(); c.rotate(a + Math.PI / 2); c.beginPath(); rect(-bw / 2, -r0 - len, bw, len); finish(); c.restore(); }
    } else if (kind === 'line') {
      // a smooth line through the bars' tops, filled down to the bottom
      const P = Array.from({ length: n }, (_, i) => [-w / 2 + w * i / (n - 1), h / 2 - Math.max(least, val(i) * h)]);
      c.moveTo(-w / 2, h / 2); c.lineTo(P[0][0], P[0][1]);
      for (let i = 1; i < n; i++) { const [x0, y0] = P[i - 1], [x1, y1] = P[i]; c.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2); }
      c.lineTo(P[n - 1][0], P[n - 1][1]); c.lineTo(w / 2, h / 2); c.closePath(); finish();
    }
  }
  (window.DRAW_TYPES || (window.DRAW_TYPES = {})).soundviz = (c, L, o, t) => draw(c, L, o, t + lin(L));
  // what it listens to: the mix, a track, or the microphone
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  const sourceName = id => id === 'mic' ? 'The microphone (live)' : id && id !== 'mix' ? (tracks().find(T => T.id === id)?.name || 'a track') : 'The mix';
  PANEL.vzSource = L => `<div class="row wide"><label>Listens to</label><button class="selectbtn" data-vzsrc="1"><span>${esc(sourceName(L.p.vzSource))}</span></button></div>`;
  document.getElementById('props')?.addEventListener('click', e => { const b = e.target.closest('[data-vzsrc]'), L = cur(); if (!b || !L || L.type !== 'soundviz') return;
    UI.menu(b, [{ value: 'mix', label: 'The mix' }, ...tracks().map(T => ({ value: T.id, label: T.name })), { value: 'mic', label: 'The microphone (live)' }], L.p.vzSource || 'mix', v => { L.p.vzSource = v; commit(); refresh(true); render(); }); });
  // before frames are exported or rendered for an agent: every source it listens to is mixed down
  (window.BEFORE_FRAMES || (window.BEFORE_FRAMES = [])).push(async () => {
    const srcs = new Set(S.layers.filter(L => L.type === 'soundviz' && (L.p.vzSource || 'mix') !== 'mic').map(L => L.p.vzSource || 'mix'));
    for (const s of srcs) { pcmOf(s); const j = jobs.get(sigOf(s)); if (j?.promise) await j.promise; }
  });
  COMMANDS.push({ group: 'Add', label: 'Sound shape (bars, a ring or a wave that move with the music)', keys: [], run: () => newLayer('soundviz') });
  Object.assign(LIVE.ops, {
    sound_shape: async a => {
      let L = a.layer != null ? (S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer)) : null;
      if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L && L.type !== 'soundviz') throw new Error(`${L.name} is not a sound shape`);
      if (a.kind != null && !KINDS.some(k => k[0] === a.kind)) throw new Error(`kind is ${KINDS.map(k => k[0]).join(', ')}`);
      let src = a.source;
      if (src != null && src !== 'mix' && src !== 'mic') { const T = tracks().find(x => x.id === src || x.name === src); if (!T) throw new Error(`no track "${src}": the mix, mic or one of ${tracks().map(x => x.name).join(', ') || 'none'}`); src = T.id; }
      if (!L) L = makeLayer('soundviz', { ...NEW_LAYER.soundviz, x: a.x ?? S.w / 2, y: a.y ?? S.h / 2, w: a.w ?? NEW_LAYER.soundviz.w, h: a.h ?? NEW_LAYER.soundviz.h }, a.name || 'Sound shape');
      const map = { kind: 'vzKind', bars: 'vzBars', gap: 'vzGap', low: 'vzLo', high: 'vzHi', boost: 'vzBoost', fall: 'vzFall', least: 'vzMin', seconds: 'vzSpan', hole: 'vzHole' };
      for (const [k, p] of Object.entries(map)) if (a[k] != null) L.p[p] = k === 'kind' ? a[k] : +a[k];
      if (a.round != null) L.p.vzRound = !!a.round; if (src != null) L.p.vzSource = src; if (a.fill) L.p.fill = String(a.fill);
      for (const k of ['w', 'h', 'x', 'y']) if (a[k] != null) L.p[k] = +a[k];
      commit(); refresh(true); if (L.p.vzSource !== 'mic') { pcmOf(L.p.vzSource || 'mix'); const j = jobs.get(sigOf(L.p.vzSource || 'mix')); if (j?.promise) await j.promise; }
      const heard = L.p.vzSource === 'mic' || !!jobs.get(sigOf(L.p.vzSource || 'mix'))?.pcm;
      return { ok: true, layer: L.id, message: `${L.name}: ${KINDS.find(k => k[0] === L.p.vzKind)[1]} listening to ${sourceName(L.p.vzSource).toLowerCase()}${heard ? '' : ' (no sound there yet: add music on an audio track)'}` };
    },
  });
  return { KINDS, draw, bars, wave };
})();
