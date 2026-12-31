// A metronome and click track, as a music program has: the metronome button in the timeline bar (or Metronome in
// the palette) clicks every beat at the project's tempo while it plays, the first beat of each bar higher, with
// eighths, triplets or sixteenths between if you like, and a light that follows the beat. Its bar at the canvas's
// top left sets the tempo (typed, or tapped with Tap), the beats in a bar, the volume and a count-in: a bar of clicks
// before the picture starts, so you come in on time. The click is only heard, never exported, unless you ask for a
// click track: Add a click track puts the same clicks on a Click track as a sound clip, to send to musicians or to
// play to on set. Recording a voice-over or a punch-in clicks too while it is on, so wear headphones. Agents use
// metronome.
const Metro = (() => {
  const SUBS = { 1: 'Beats', 2: 'Eighths', 3: 'Triplets', 4: 'Sixteenths' };
  let ac = null, gain = null, anchor = null, nextN = null, lastT = 0, timer = null, bar = null, counting = null, taps = [];
  const M = () => (S.metro ||= { on: false, vol: 0.7, sub: 1, countIn: false });
  const bpm = () => S.bpm > 0 ? S.bpm : 120, per = () => S.beatsPerBar || 4, spb = () => 60 / bpm();
  // which kind of tick a grid step is: the bar's first beat, a beat, or a step between beats
  const kind = n => { const s = M().sub || 1; if (((n % s) + s) % s) return 'sub'; const b = Math.round(n / s); return ((b % per()) + per()) % per() === 0 ? 'bar' : 'beat'; };
  const TONE = { bar: [1760, 1], beat: [1320, .62], sub: [990, .3] };

  // one click: a short tone with a fast knock on top, as a wood block sounds
  function click(c, out, at, k, vol) {
    const [f, a] = TONE[k], o = c.createOscillator(), g = c.createGain(), o2 = c.createOscillator(), g2 = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f, at); o2.type = 'triangle'; o2.frequency.setValueAtTime(f * 2.01, at);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(a * vol, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
    g2.gain.setValueAtTime(0.0001, at); g2.gain.exponentialRampToValueAtTime(a * vol * .35, at + 0.001); g2.gain.exponentialRampToValueAtTime(0.0001, at + 0.015);
    o.connect(g).connect(out); o2.connect(g2).connect(out); o.start(at); o2.start(at); o.stop(at + 0.07); o2.stop(at + 0.02);
  }
  function audio() { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); gain = ac.createGain(); gain.connect(ac.destination); } if (ac.state === 'suspended') ac.resume(); gain.gain.value = 1; return ac; }

  // the scheduler: looks a little ahead of the playhead and books each click on the sound card's own clock
  const unit = () => spb() / (M().sub || 1);
  function pump() {
    if (!M().on || !playing || !ac) { anchor = null; return; }
    const now = ac.currentTime, guess = anchor ? anchor.t + (now - anchor.a) : null;
    // a seek, a loop back to the start or a slow frame: start the count again from where the playhead is
    // (clicks already booked stay booked: a small drift only moves the anchor, so nothing clicks twice)
    // (a beat a frame behind the playhead still clicks, so a seek onto a beat is heard)
    if (!anchor || Math.abs(guess - time) > 0.25 || time < lastT - 1e-3) { anchor = { a: now, t: time }; nextN = Math.ceil((time - 0.05 - (S.downbeat || 0)) / unit() - 1e-6); }
    else if (Math.abs(guess - time) > 0.08) anchor = { a: now, t: time };
    lastT = time; const t1 = anchor.t + (now + 0.12 - anchor.a);
    for (; ; nextN++) { const t = (S.downbeat || 0) + nextN * unit(); if (t > t1 || t > S.dur) break; const at = anchor.a + (t - anchor.t), k = kind(nextN);
      if (at < now - 0.06) continue; click(ac, gain, Math.max(at, now), k, M().vol ?? .7); if (k !== 'sub') flash(k, (at - now) * 1000, nextN); }
  }
  function flash(k, ms, n) { setTimeout(() => { btn.classList.add('beat'); setTimeout(() => btn.classList.remove('beat'), 90);
    const dots = bar?.querySelectorAll('.mt-dot'); if (dots?.length) { const b = ((Math.round(n / (M().sub || 1)) % per()) + per()) % per(); dots.forEach((d, i) => d.classList.toggle('lit', i === b)); } }, Math.max(0, ms)); }
  function run() { clearInterval(timer); timer = M().on ? setInterval(pump, 25) : null; anchor = null; }
  // playback starting: the count starts from the playhead at once, so the first beat is on time
  function begin() { if (!M().on || !playing) return; audio(); anchor = { a: ac.currentTime, t: time }; lastT = time; nextN = Math.ceil((time - (S.downbeat || 0)) / unit() - 1e-6); pump(); }

  // ----- count-in: a bar of clicks before the picture starts (not while recording, which counts in its own way) -----
  const tp0 = window.togglePlay;
  window.togglePlay = function (...a) {
    if (counting) { clearTimeout(counting.t); counting = null; drawBar(); return; }
    if (!playing && M().on && M().countIn && !hushAll) { const c = audio(), t0 = c.currentTime + 0.08, n = per();
      for (let i = 0; i < n; i++) { click(c, gain, t0 + i * spb(), i ? 'beat' : 'bar', M().vol ?? .7); flash(i ? 'beat' : 'bar', (t0 - c.currentTime + i * spb()) * 1000, i * (M().sub || 1)); }
      counting = { t: setTimeout(() => { counting = null; tp0.apply(this, a); begin(); }, (0.08 + n * spb()) * 1000) }; status(`Count-in: ${n} beats at ${bpm()} a minute`); return; }
    const r = tp0.apply(this, a); begin(); return r;
  };
  document.getElementById('play') && (document.getElementById('play').onclick = () => togglePlay());

  // ----- the button and the bar -----
  const btn = document.createElement('button'); btn.className = 'ib'; btn.id = 'metroBtn'; btn.dataset.tip = 'Metronome';
  btn.innerHTML = ic('<path d="M5.6 2.2h4.8l2.4 11.6H3.2z"/><path d="M8 11l3.6-7.2"/><path d="M4.6 10.6h6.8"/>');
  (document.getElementById('voBtn') || document.getElementById('rec'))?.after(btn);
  btn.addEventListener('click', () => set({ on: !M().on }));
  function set(o, keep) {
    const m = M(); const had = m.on;
    if (o.on != null) m.on = !!o.on; if (o.vol != null) m.vol = Math.max(0, Math.min(1, +o.vol));
    if (o.sub != null) { if (!SUBS[o.sub]) throw new Error('subdivision is 1, 2, 3 or 4'); m.sub = +o.sub; }
    if (o.countIn != null) m.countIn = !!o.countIn;
    if (o.bpm != null) { const v = +o.bpm; if (!(v >= 20 && v <= 400)) throw new Error('A tempo is 20 to 400 beats a minute'); S.bpm = Math.round(v * 10) / 10; }
    if (o.beatsPerBar != null) { const v = Math.round(+o.beatsPerBar); if (!(v >= 1 && v <= 16)) throw new Error('A bar has 1 to 16 beats'); S.beatsPerBar = v; }
    if (m.on && !(S.bpm > 0)) S.bpm = 120;
    if (m.on) audio(); if (m.on && !had) shown = true; if (!m.on) shown = false;
    btn.classList.toggle('on', m.on); run(); if (!keep) commit(); drawBar();
  }
  let shown = false;
  function drawBar() {
    const m = M(); if (!m.on || !shown) { bar?.remove(); bar = null; return; }
    if (!bar) { bar = document.createElement('div'); bar.className = 'weave-bar metro-bar'; document.body.appendChild(bar);
      bar.addEventListener('click', e => { const a = e.target.closest('button')?.dataset.a; if (!a) return;
        if (a === 'tap') tap(); else if (a === 'hide') { shown = false; drawBar(); } else if (a === 'off') set({ on: false }); else if (a === 'track') addTrack().catch(err => status(err.message)); });
      bar.addEventListener('change', e => { const f = e.target.dataset.f; if (!f) return; try { set({ [f]: e.target.type === 'checkbox' ? e.target.checked : +e.target.value }); } catch (err) { status(err.message); drawBar(); } }); }
    bar.innerHTML = `<span class="mt-dots">${Array.from({ length: per() }, (_, i) => `<i class="mt-dot${i ? '' : ' one'}"></i>`).join('')}</span>
      <label class="mt-f"><input class="mfield" type="number" min="20" max="400" step="1" value="${bpm()}" data-f="bpm"> a minute</label>
      <button class="btn" data-a="tap">Tap</button>
      <label class="mt-f"><input class="mfield" type="number" min="1" max="16" step="1" value="${per()}" data-f="beatsPerBar"> in a bar</label>
      <select class="mfield" data-f="sub">${Object.entries(SUBS).map(([k, v]) => `<option value="${k}"${+k === (m.sub || 1) ? ' selected' : ''}>${v}</option>`).join('')}</select>
      <i class="findbreak"></i>
      <label class="mt-f"><input type="checkbox" data-f="countIn"${m.countIn ? ' checked' : ''}> Count-in</label>
      <label class="mt-f">Volume <input type="range" min="0" max="1" step="0.05" value="${m.vol ?? .7}" data-f="vol"></label>
      <button class="btn" data-a="track">Add a click track</button><button class="btn" data-a="hide">Hide</button><button class="btn" data-a="off">Turn off</button>`;
    const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px'; const st = document.getElementById('stage')?.getBoundingClientRect() || r; bar.style.maxWidth = Math.max(360, st.right - Math.max(8, r.left + 8) - 12) + 'px';
  }
  // tap the beat: the tempo is the average of the last few taps; a pause of two seconds starts again
  function tap(at = performance.now()) {
    if (taps.length && at - taps[taps.length - 1] > 2000) taps = []; taps.push(at); taps = taps.slice(-6);
    if (taps.length < 2) { status('Keep tapping on the beat'); return null; }
    const gaps = taps.slice(1).map((t, i) => t - taps[i]), avg = gaps.reduce((s, g) => s + g, 0) / gaps.length, v = Math.round(600000 / avg) / 10;
    try { set({ bpm: Math.round(v) }, true); commit(); status(`Tapped: ${Math.round(v)} beats a minute`); } catch (e) { status(e.message); } return Math.round(v);
  }

  // ----- a click track: the same clicks as a sound clip on a Click track -----
  async function addTrack(from = 0, to = S.dur) {
    from = Math.max(0, +from || 0); to = Math.min(S.dur, +to || S.dur); if (!(to > from)) throw new Error('The click track needs a stretch of time');
    if (to - from > 1200) throw new Error('A click track is 20 minutes at most: give from and to for a part');
    if (!(S.bpm > 0)) S.bpm = 120;
    const SR = 22050, off = new OfflineAudioContext(1, Math.ceil((to - from) * SR), SR), g = off.createGain(); g.connect(off.destination);
    const u = unit(), d0 = S.downbeat || 0; let count = 0;
    for (let n = Math.ceil((from - d0) / u - 1e-6); ; n++) { const t = d0 + n * u; if (t >= to) break; click(off, g, t - from, kind(n), 0.9); count++; }
    const buf = await off.startRendering(), url = await readURL(wavBlob(buf));
    let T = (S.audioTracks || []).find(x => x.name === 'Click' && !x.clips.some(c => c.start < to && c.start + c.len > from));
    if (!T) { const names = new Set((S.audioTracks || []).map(x => x.name)); let name = 'Click'; for (let k = 2; names.has(name); k++) name = `Click ${k}`;
      T = { id: newId('t'), name, muted: false, volume: 1, clips: [] }; (S.audioTracks ||= []).push(T); }
    const c = await addSound(`Click ${bpm()}.wav`, url, from, T.id); refresh(true);
    status(`Click track: ${count} clicks at ${bpm()} a minute on ${T.name}`); return { clip: c, track: T, count };
  }

  // a project opened with the metronome on starts it again; another person's change of tempo is heard at once
  const commit0 = window.commit; window.commit = function (...a) { const r = commit0.apply(this, a); const on = !!S.metro?.on; if (on !== !!timer) { btn.classList.toggle('on', on); run(); drawBar(); } return r; };
  COMMANDS.push({ group: 'Play', label: 'Metronome', keys: [], run: () => { if (!M().on) set({ on: true }); else { shown = true; drawBar(); } } },
    { group: 'Play', label: 'Tap tempo', keys: [], run: () => tap() },
    { group: 'Play', label: 'Add a click track', keys: [], run: () => addTrack().catch(e => status(e.message)) });
  LIVE.ops.metronome = async a => {
    a ||= {}; const o = {};
    for (const [k, f] of [['on', 'on'], ['bpm', 'bpm'], ['beats_per_bar', 'beatsPerBar'], ['subdivision', 'sub'], ['count_in', 'countIn'], ['volume', 'vol']]) if (a[k] != null) o[f] = a[k];
    if (Object.keys(o).length) set(o);
    let track = null; if (a.add_click_track) { const r = await addTrack(a.from ?? 0, a.to ?? S.dur); track = { clip: r.clip?.id ?? null, track: r.track.name, clicks: r.count }; }
    const m = M(); return { ok: true, on: !!m.on, bpm: bpm(), beats_per_bar: per(), subdivision: SUBS[m.sub || 1].toLowerCase(), count_in: !!m.countIn, volume: m.vol ?? .7, click_track: track };
  };
  if (S.metro?.on) { btn.classList.add('on'); run(); }
  return { set, tap, addTrack, get on() { return !!S.metro?.on; }, get counting() { return !!counting; } };
})();
