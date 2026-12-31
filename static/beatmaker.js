// A beat maker, as a drum machine's step grid: Make a beat… (the palette) opens a grid of sixteenth notes, a row for
// each drum (kick, snare, clap, closed and open hi-hat, low and high tom, rim, shaker and cowbell, all made by
// Riptide itself, no recordings needed). Click a step to play that drum there, again for an accent, again to clear
// it; click a drum's name to hear it, or to play a sound of your own in its row. Play loops the pattern at the
// project's tempo while you work, Swing pushes every second sixteenth late for a looser feel, and the pattern can be
// one, two or four bars, repeated as long as you like. Put it on the timeline makes it a sound clip on a Beat track,
// heard in exports like any sound; right-click that clip, Edit the beat…, to change it again. Ready patterns (four
// on the floor, boom bap, trap, rock, a shuffle) give a start. Agents use make_beat.
const Beat = (() => {
  const ROWS = [['kick', 'Kick'], ['snare', 'Snare'], ['clap', 'Clap'], ['hat', 'Closed hat'], ['open', 'Open hat'], ['ltom', 'Low tom'], ['htom', 'High tom'], ['rim', 'Rim'], ['shaker', 'Shaker'], ['bell', 'Cowbell']];
  const IDS = ROWS.map(r => r[0]);
  const P = (s, n = 1) => s.replace(/\s/g, '').repeat(n);
  const READY = {
    'Four on the floor': { kick: P('x---x---x---x---'), clap: P('----x-------x---'), hat: P('--x---x---x---x-'), open: P('------------x---'), shaker: P('xxxxxxxxxxxxxxxx') },
    'Boom bap': { kick: P('X-------x-x-----'), snare: P('----X-------X---'), hat: P('x-x-x-x-x-x-x-xx'), rim: P('-------x--------') },
    'Trap': { kick: P('X------x--x-----'), snare: P('--------X-------'), hat: P('x-x-x-xxx-x-xxxx'), clap: P('--------x-------'), open: P('--------------x-') },
    'Rock': { kick: P('X-----x-X-x-----'), snare: P('----X-------X---'), hat: P('x-x-x-x-x-x-x-x-'), htom: P('-------------xx-'), ltom: P('---------------x') },
    'Shuffle': { kick: P('X-----x---X-----'), snare: P('----X--x----X---'), hat: P('x-xx-xx-xx-xx-x-'), shaker: P('x-x-x-x-x-x-x-x-') },
  };
  const spb = () => 60 / (S.bpm > 0 ? S.bpm : 120);
  // a pattern: { bars, swing (0 to 60), repeat (bars in all), rows: { kick: '1000...' } } with 0 off, 1 on, 2 accent
  function norm(b) {
    const bars = [1, 2, 4].includes(+b?.bars) ? +b.bars : 1, n = bars * 16, rows = {};
    for (const id of IDS) { let s = String(b?.rows?.[id] || '').replace(/\s/g, ''); s = s.replace(/[xX]/g, m => m === 'X' ? '2' : '1').replace(/[-._]/g, '0').replace(/[^012]/g, '0');
      if (s && s.length < n) s = s.repeat(Math.ceil(n / s.length)); rows[id] = (s || '').slice(0, n).padEnd(n, '0'); }
    // a row may play a sound of your own in place of Riptide's drum
    const sounds = Object.fromEntries(Object.entries(b?.sounds || {}).filter(([id, sid]) => IDS.includes(id) && S.sounds?.[sid]));
    return { bars, swing: Math.max(0, Math.min(60, +b?.swing || 0)), repeat: Math.max(bars, Math.min(256, Math.round(+b?.repeat || bars * 4))), rows, vol: Math.max(0, Math.min(1, b?.vol ?? .9)), ...(Object.keys(sounds).length ? { sounds } : {}) };
  }

  // ----- the drums, made from oscillators and noise -----
  const noiseFor = new WeakMap();
  function noise(c) { let b = noiseFor.get(c); if (!b) { b = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = b.getChannelData(0); let x = 1234567; for (let i = 0; i < d.length; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; d[i] = x / 0x3fffffff - 1; } noiseFor.set(c, b); } return b; }
  function env(c, g, t, peak, attack, decay) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, peak), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); }
  function tone(c, out, t, type, f0, f1, glide, peak, decay) { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + glide);
    env(c, g, t, peak, .002, decay); o.connect(g).connect(out); o.start(t); o.stop(t + decay + .05); }
  function hiss(c, out, t, kind, f, q, peak, attack, decay) { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise(c); fl.type = kind; fl.frequency.value = f; fl.Q.value = q;
    env(c, g, t, peak, attack, decay); s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * .5); s.stop(t + attack + decay + .05); }
  const DRUM = {
    kick: (c, o, t, v) => { tone(c, o, t, 'sine', 150, 46, .12, 1.1 * v, .42); hiss(c, o, t, 'highpass', 3000, .7, .25 * v, .001, .012); },
    snare: (c, o, t, v) => { tone(c, o, t, 'triangle', 190, 170, .05, .45 * v, .11); hiss(c, o, t, 'highpass', 1300, .6, .7 * v, .001, .19); },
    clap: (c, o, t, v) => { for (const d of [0, .011, .022]) hiss(c, o, t + d, 'bandpass', 1150, .9, .8 * v, .001, .012); hiss(c, o, t + .03, 'bandpass', 1150, .9, .75 * v, .001, .17); },
    hat: (c, o, t, v) => hiss(c, o, t, 'highpass', 7500, .8, .36 * v, .001, .045),
    open: (c, o, t, v) => hiss(c, o, t, 'highpass', 7000, .8, .3 * v, .002, .32),
    ltom: (c, o, t, v) => tone(c, o, t, 'sine', 125, 82, .2, .8 * v, .34),
    htom: (c, o, t, v) => tone(c, o, t, 'sine', 210, 150, .18, .7 * v, .28),
    rim: (c, o, t, v) => { tone(c, o, t, 'triangle', 1700, 1650, .01, .35 * v, .035); hiss(c, o, t, 'bandpass', 2600, 2, .3 * v, .001, .025); },
    shaker: (c, o, t, v) => hiss(c, o, t, 'bandpass', 6200, 1.2, .22 * v, .012, .07),
    bell: (c, o, t, v) => { for (const f of [545, 815]) { const os = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain(); os.type = 'square'; os.frequency.value = f; fl.type = 'bandpass'; fl.frequency.value = 2400; fl.Q.value = 1;
      env(c, g, t, .22 * v, .001, .28); os.connect(fl).connect(g).connect(o); os.start(t); os.stop(t + .33); } },
  };
  const hit = (c, out, b, id, t, v) => b.sounds?.[id] && typeof SoundBank !== 'undefined' ? SoundBank.play(c, out, b.sounds[id], t, v) : DRUM[id](c, out, t, v);
  const loadOwn = b => typeof SoundBank !== 'undefined' ? SoundBank.load(Object.values(b.sounds || {})) : Promise.resolve();
  // a step's time from the bar's start: every second sixteenth late by the swing
  const stepAt = (i, swing) => i * spb() / 4 + (i % 2 ? swing / 100 * spb() / 4 : 0);
  function play(c, out, b, t0, from = 0, to = b.bars * 16) {
    for (let i = from; i < to; i++) { const k = i % (b.bars * 16); for (const id of IDS) { const v = +b.rows[id][k]; if (v) hit(c, out, b, id, t0 + stepAt(i, b.swing), (v === 2 ? 1 : .72) * b.vol); } }
  }
  async function renderWav(b) {
    // (no compressor: one starts out pressing down and lets go over a quarter second, so the first hits came out quiet)
    await loadOwn(b);
    const SR = 44100, len = b.repeat * 4 * spb(), off = new OfflineAudioContext(1, Math.ceil((len + .5) * SR), SR), bus = off.createGain();
    bus.gain.value = .8; bus.connect(off.destination); play(off, bus, b, 0, 0, b.repeat * 16);
    const buf = await off.startRendering();
    // the clip ends on the beat: the ring after the last bar is let go, not cut short with a click
    const n = Math.ceil(len * SR), out = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: SR }), d = buf.getChannelData(0).slice(0, n), fade = Math.min(n, Math.round(.004 * SR));
    for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); if (pk > .95) for (let i = 0; i < n; i++) d[i] *= .95 / pk;   // never clips
    out.copyToChannel(d, 0); return { url: await readURL(wavBlob(out)), dur: len };
  }
  // the beat as a clip: a new one on a Beat track at the playhead, or the edited clip given its new sound
  // opts.track: put it on that track; opts.quiet: leave the undo step to the caller (several clips made as one)
  async function put(b, clipId = null, at = time, opts = {}) {
    b = norm(b); const { url, dur } = await renderWav(b), name = `Beat ${Math.round(S.bpm > 0 ? S.bpm : 120)}.wav`;
    if (clipId) { const [, c] = findClip(clipId); if (!c) throw new Error('That clip is gone');
      const sid = newId('s'); (S.sounds ||= {})[sid] = { name, dur }; SND[sid] = url; c.sound = sid; c.in = 0; c.len = Math.max(1 / FPS, Math.min(dur, S.dur - c.start)); c.beat = b;
      commit(); syncAudio(true); refresh(true); return c; }
    let T = opts.track ? tracks().find(x => x.id === opts.track) : tracks().find(x => /^Beat/.test(x.name) && !x.clips.some(k => k.start < at + dur && k.start + k.len > at));
    if (!T) { const names = new Set(tracks().map(x => x.name)); let nm = 'Beat'; for (let k = 2; names.has(nm); k++) nm = `Beat ${k}`; T = { id: newId('t'), name: nm, muted: false, volume: 1, clips: [] }; (S.audioTracks ||= []).push(T); }
    // made here rather than through adding a sound, so the clip and its pattern are one step to undo
    const sid = newId('s'); (S.sounds ||= {})[sid] = { name, dur }; SND[sid] = url;
    const start = frame(at < S.dur - .25 ? Math.max(0, at) : 0), c = { id: newId('c'), sound: sid, start, in: 0, len: Math.max(1 / FPS, Math.min(dur, S.dur - start)), fadeIn: 0, fadeOut: 0, beat: b };
    T.clips.push(c); selClip = c.id; if (!opts.quiet) { commit(); syncAudio(true); refresh(true); } return c;
  }

  // ----- the grid -----
  let live = null;   // { ac, timer, t0, next, b }
  function stopLive() { if (!live) return; clearInterval(live.timer); live.ac.close(); live = null; document.querySelectorAll('.bm-cell.now').forEach(x => x.classList.remove('now')); }
  function startLive(get, mark) {
    stopLive(); const ac = new (window.AudioContext || window.webkitAudioContext)(), bus = ac.createGain(); bus.gain.value = .7; bus.connect(ac.destination);
    live = { ac, t0: ac.currentTime + .08, next: 0 };
    live.timer = setInterval(() => { const b = get(), L = live; if (!L) return; const n = b.bars * 16, horizon = L.ac.currentTime + .12;
      for (; ; L.next++) { const bar = Math.floor(L.next / n), i = L.next % n, at = L.t0 + bar * b.bars * 4 * spb() + stepAt(i, b.swing); if (at > horizon) break;
        for (const id of IDS) { const v = +b.rows[id][i]; if (v) hit(L.ac, bus, b, id, at, (v === 2 ? 1 : .72) * b.vol); }
        setTimeout(() => mark(i), Math.max(0, (at - L.ac.currentTime) * 1000)); } }, 25);
  }
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // one sound card context for hearing single hits, kept, as a browser allows only a few at once
  let pac = null; const preview = () => { pac ||= new (window.AudioContext || window.webkitAudioContext)(); if (pac.state === 'suspended') pac.resume(); return pac; };
  function open(clipId = null) {
    const [, c0] = clipId ? findClip(clipId) : [null, null];
    let b = norm(c0?.beat || { bars: 1, rows: READY['Four on the floor'], repeat: 8 });
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const grid = () => ROWS.map(([id, nm]) => `<div class="bm-row"><button class="bm-name${b.sounds?.[id] ? ' own' : ''}" data-hear="${id}" title="${b.sounds?.[id] ? esc(S.sounds[b.sounds[id]].name) + ': ' : ''}Hear it, or play a sound of your own here">${nm}</button><div class="bm-steps">${[...b.rows[id]].map((v, i) => `<button class="bm-cell${v === '1' ? ' on' : v === '2' ? ' on acc' : ''}${i % 4 === 0 ? ' beat' : ''}${i % 16 === 0 && i ? ' bar' : ''}" data-r="${id}" data-i="${i}"></button>`).join('')}</div></div>`).join('');
    w.innerHTML = `<div class="modal beatmaker"><h3>${c0 ? 'Edit the beat' : 'Make a beat'}</h3>
      <div class="bm-top"><button class="btn" data-a="play">Play</button>
        <label class="bm-f"><input class="mfield" type="number" min="40" max="300" value="${Math.round(S.bpm > 0 ? S.bpm : 120)}" data-k="bpm"> a minute</label>
        <label class="bm-f">Swing <input type="range" min="0" max="60" step="1" value="${b.swing}" data-k="swing"></label>
        <select class="mfield" data-k="bars">${[1, 2, 4].map(n => `<option value="${n}"${n === b.bars ? ' selected' : ''}>${n} bar${n > 1 ? 's' : ''}</option>`).join('')}</select>
        <label class="bm-f">For <input class="mfield" type="number" min="1" max="256" value="${b.repeat}" data-k="repeat"> bars</label>
        <select class="mfield" data-k="ready"><option value="">Start from…</option>${Object.keys(READY).map(k => `<option>${esc(k)}</option>`).join('')}<option value="clear">Nothing (clear)</option></select></div>
      <div class="bm-grid"></div>
      <p class="bm-note">Click a step for a hit, again for an accent, again to clear it. ${(b.repeat * 4 * spb()).toFixed(1)} seconds in all.</p>
      <div class="mbtns"><button class="btn primary" data-a="ok">${c0 ? 'Update the clip' : 'Put it on the timeline'}</button><button class="btn" data-a="x">Cancel</button></div></div>`;
    document.body.appendChild(w);
    const gridBox = w.querySelector('.bm-grid'), note = w.querySelector('.bm-note'), bpm0 = S.bpm;
    const redraw = () => { gridBox.innerHTML = grid(); note.textContent = `Click a step for a hit, again for an accent, again to clear it. ${(b.repeat * 4 * spb()).toFixed(1)} seconds in all.`; };
    const mark = i => { gridBox.querySelectorAll('.bm-cell.now').forEach(x => x.classList.remove('now')); gridBox.querySelectorAll(`.bm-cell[data-i="${i}"]`).forEach(x => x.classList.add('now')); };
    const close = () => { stopLive(); w.remove(); };
    redraw();
    w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { if (S.bpm !== bpm0) { if (bpm0 > 0) S.bpm = bpm0; else delete S.bpm; } close(); } });
    w.addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return;
      if (k === 'bpm') { const v = +e.target.value; if (v >= 40 && v <= 300) S.bpm = v; redraw(); }
      if (k === 'bars') { const n = +e.target.value, rows = {}; for (const id of IDS) { const r = b.rows[id]; rows[id] = (r.length < n * 16 ? r.repeat(n * 16 / r.length) : r).slice(0, n * 16); } b = norm({ ...b, bars: n, rows, repeat: Math.max(b.repeat, n) }); redraw(); }
      if (k === 'repeat') { b.repeat = Math.max(b.bars, Math.min(256, Math.round(+e.target.value || b.bars))); redraw(); }
      if (k === 'ready') { const v = e.target.value; if (v) { b = norm({ ...b, rows: v === 'clear' ? {} : READY[v] }); redraw(); } e.target.value = ''; } });
    w.addEventListener('input', e => { if (e.target.dataset.k === 'swing') b.swing = +e.target.value; });
    w.addEventListener('click', e => {
      const cell = e.target.closest('.bm-cell'); if (cell) { const id = cell.dataset.r, i = +cell.dataset.i, r = [...b.rows[id]]; r[i] = String((+r[i] + 1) % 3); b.rows[id] = r.join('');
        cell.classList.toggle('on', r[i] !== '0'); cell.classList.toggle('acc', r[i] === '2');
        if (r[i] !== '0' && !live) { const ac = preview(); hit(ac, ac.destination, b, id, ac.currentTime + .02, r[i] === '2' ? 1 : .72); } return; }
      const nameBtn = e.target.closest('[data-hear]'), hear = nameBtn?.dataset.hear;
      if (hear) { const ac = preview(), id = hear;
        UI.menu(nameBtn, [{ value: 'hear', label: 'Hear it' }, ...(typeof SoundBank !== 'undefined' ? [{ value: 'own', label: 'Play a sound of your own…' }] : []), ...(b.sounds?.[id] ? [{ value: 'back', label: `Back to Riptide's ${ROWS.find(r => r[0] === id)[1].toLowerCase()}` }] : [])], null, v => {
          if (v === 'hear') loadOwn(b).then(() => hit(ac, ac.destination, b, id, ac.currentTime + .02, 1));
          else if (v === 'back') { delete b.sounds[id]; if (!Object.keys(b.sounds).length) delete b.sounds; redraw(); }
          else if (v === 'own') SoundBank.choose(nameBtn, b.sounds?.[id], async sid => { (b.sounds ||= {})[id] = sid; await loadOwn(b); redraw(); hit(ac, ac.destination, b, id, ac.currentTime + .02, 1); }); });
        return; }
      const a = e.target.closest('button')?.dataset.a; if (!a && e.target === w) return close(); if (!a) return;
      if (a === 'x') { if (S.bpm !== bpm0) { if (bpm0 > 0) S.bpm = bpm0; else delete S.bpm; } return close(); }
      if (a === 'play') { if (live) { stopLive(); e.target.textContent = 'Play'; } else loadOwn(b).then(() => { startLive(() => b, mark); e.target.textContent = 'Stop'; }); return; }
      if (a === 'ok') { stopLive(); e.target.disabled = true; note.textContent = 'Making the beat…';
        put(b, clipId).then(c => { w.remove(); status(`${S.sounds[c.sound].name}: ${b.repeat} bar${b.repeat > 1 ? 's' : ''} at ${Math.round(S.bpm || 120)} a minute`); }).catch(err => { e.target.disabled = false; note.textContent = err.message; }); }
    });
  }
  document.head.append(Object.assign(document.createElement('style'), { textContent:
    `.beatmaker{width:min(980px,calc(100vw - 40px))}.bm-top{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:14px 0}
     .bm-top .mfield{margin:0;height:28px;width:auto}.bm-top input.mfield{width:64px}.bm-f{display:flex;align-items:center;gap:6px;color:var(--dim);font-size:12px}.bm-f input[type=range]{width:100px;accent-color:var(--accent)}
     .bm-grid{display:flex;flex-direction:column;gap:6px;overflow-x:auto;padding-bottom:6px}.bm-row{display:flex;align-items:center;gap:10px}
     .bm-name{width:84px;flex:none;text-align:left;color:var(--dim);font-size:12px;padding:4px 0}.bm-name.own{color:var(--accent)}.bm-name:hover{color:var(--text)}
     .bm-steps{display:flex;gap:4px}.bm-cell{width:22px;height:22px;flex:none;border-radius:4px;background:var(--field);border:1px solid var(--line-2)}
     .bm-cell.beat{border-color:var(--line-3, #555)}.bm-cell.bar{margin-left:10px}.bm-cell:nth-child(4n+1):not(:first-child):not(.bar){margin-left:6px}
     .bm-cell.on{background:var(--accent);border-color:var(--accent);opacity:.62}.bm-cell.on.acc{opacity:1}.bm-cell.now{box-shadow:0 0 0 2px #fff6}
     .bm-note{margin:12px 0 14px;color:var(--dim);font-size:12px}.beatmaker .mbtns{justify-content:flex-start;gap:8px}` }));
  COMMANDS.push({ group: 'Sound', label: 'Make a beat…', keys: [], run: () => open() });
  (window.CLIP_MENU ||= []).push((T, c) => c.beat ? [{ label: 'Edit the beat…', act: () => open(c.id) }] : []);
  LIVE.ops.make_beat = async a => {
    a ||= {}; if (a.bpm != null) { const v = +a.bpm; if (!(v >= 40 && v <= 300)) throw new Error('bpm is 40 to 300'); S.bpm = v; }
    let rows = a.pattern || a.rows; if (a.preset) { rows = READY[a.preset] || READY[Object.keys(READY).find(k => k.toLowerCase() === String(a.preset).toLowerCase())]; if (!rows) throw new Error(`preset is one of ${Object.keys(READY).join(', ')}`); rows = { ...rows, ...(a.pattern || {}) }; }
    if (!rows || !Object.keys(rows).length) throw new Error(`Give a pattern (rows of x, X and -, for ${IDS.join(', ')}) or a preset`);
    const bad = Object.keys(rows).filter(k => !IDS.includes(k)); if (bad.length) throw new Error(`No drum ${bad.join(', ')}: they are ${IDS.join(', ')}`);
    const longest = Math.max(...Object.values(rows).map(s => String(s).replace(/\s/g, '').length));
    const sounds = {}; for (const [id, x] of Object.entries(a.sounds || {})) { if (!IDS.includes(id)) throw new Error(`No drum ${id}: they are ${IDS.join(', ')}`); sounds[id] = SoundBank.find(x); }
    const b = { bars: a.bars || (longest > 32 ? 4 : longest > 16 ? 2 : 1), swing: a.swing || 0, repeat: a.repeat_bars, rows, vol: a.volume, sounds };
    const c = await put(b, a.clip || null, a.at ?? time);
    return { ok: true, clip: c.id, track: tracks().find(T => T.clips.includes(c))?.name, start: c.start, seconds: +c.len.toFixed(3), bpm: S.bpm || 120, bars: c.beat.repeat, pattern: Object.fromEntries(Object.entries(c.beat.rows).filter(([, s]) => /[12]/.test(s)).map(([k, s]) => [k, s.replace(/0/g, '-').replace(/1/g, 'x').replace(/2/g, 'X')])) };
  };
  return { open, put, norm, READY, IDS };
})();
