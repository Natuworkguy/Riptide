// Record a voice-over: the microphone straight onto the timeline while the video plays, the way editors record
// narration. Press the microphone in the timeline bar (or run Record a voice-over): after a three-second count the
// picture plays from the playhead and everything you say is recorded; press Stop (or the microphone, or Escape) and
// the take lands as a clip on the Voice-over track, where it started. The project's own sound is muted while you
// record so the speakers do not end up in the take. It stops by itself at the end of the timeline. Each take is a
// clip like any other: trim it, clean it up (Clean up voice), move it.
const VoiceOver = (() => {
  let rec = null;                         // { stream, mr, chunks, t0, ctx, an, bar, raf }
  const bar = document.getElementById('tbar');
  const btn = document.createElement('button'); btn.className = 'ib'; btn.id = 'voBtn';
  btn.innerHTML = ICON.mic || ''; btn.dataset.tip = 'Record a voice-over from the playhead';
  bar?.querySelector('#rec')?.after(btn);
  btn.addEventListener('click', () => rec ? stop() : start());
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function panel() {
    const p = document.createElement('div'); p.className = 'vopanel';
    p.innerHTML = `<span class="vodot"></span><span class="vot">Get ready</span><div class="vometer"><i></i></div><button class="btn small" data-vostop>Stop</button>`;
    p.querySelector('[data-vostop]').onclick = () => stop();
    document.body.appendChild(p); return p;
  }
  async function start(opts = {}) {
    if (rec) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return status('This browser cannot record from a microphone');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { return status(e.name === 'NotAllowedError' ? 'Riptide was not allowed to use the microphone: allow it in the browser to record' : `Could not open the microphone: ${e.message}`); }
    const p = panel(), t0 = time; rec = { stream, chunks: [], t0, bar: p, count: true }; btn.classList.add('on');
    // a level meter, so you can see the microphone hears you
    try { const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an); ctx.resume?.(); rec.ctx = ctx; rec.an = an; } catch { /* no meter */ }
    const meter = p.querySelector('.vometer i'), label = p.querySelector('.vot'), buf = new Float32Array(1024);
    const tick = () => {
      if (!rec) return;
      if (rec.an) { rec.an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); const db = 20 * Math.log10(m + 1e-9); meter.style.width = Math.max(0, Math.min(100, (db + 60) / 60 * 100)) + '%'; meter.classList.toggle('hot', db > -3); }
      if (rec.mr) { label.textContent = `Recording ${fmt(time - rec.t0)}`; if (time >= S.dur - 1 / FPS || time < rec.last - .05) return stop(); rec.last = time; }
      rec.raf = requestAnimationFrame(tick);
    };
    rec.raf = requestAnimationFrame(tick);
    // three, two, one
    const wait = opts.countdown ?? 3;
    for (let n = wait; n > 0 && rec; n--) { label.textContent = `Recording in ${n}`; await new Promise(r => setTimeout(r, 1000)); }
    if (!rec) return;
    rec.count = false; hushAll = true; rec.last = time;
    const mr = new MediaRecorder(stream); rec.mr = mr;
    mr.ondataavailable = e => { if (e.data?.size) rec?.chunks.push(e.data); };
    rec.done = new Promise(r => { mr.onstop = r; });
    mr.start(250); p.classList.add('live');
    if (!playing) togglePlay();
    status('Recording a voice-over: the project is muted while you speak');
  }
  async function stop() {
    if (!rec) return; const R = rec; rec = null; cancelAnimationFrame(R.raf); btn.classList.remove('on'); R.bar.remove();
    if (playing) togglePlay(); hushAll = false; syncAudio(true);
    if (R.mr && R.mr.state !== 'inactive') { R.mr.stop(); await R.done; }
    R.stream.getTracks().forEach(t => t.stop()); R.ctx?.close();
    if (!R.mr || !R.chunks.length) { time = R.t0; refresh(); return status('Nothing was recorded'); }
    status('Putting the take on the timeline…');
    try {
      // made a WAV, so the clip knows its own length (a recorder's file often does not)
      const blob = new Blob(R.chunks, { type: R.chunks[0].type || 'audio/webm' }), ac = new AudioContext();
      let ab; try { ab = await ac.decodeAudioData(await blob.arrayBuffer()); } finally { ac.close(); }
      const url = await readURL(wavBlob(ab)), n = (S.audioTracks || []).filter(T => /^Voice-over/.test(T.name)).reduce((k, T) => k + T.clips.length, 0) + 1;
      // on the Voice-over track, unless the take would overlap one already there: then on a new one (Voice-over 2, …)
      const end = R.t0 + ab.duration, vos = (S.audioTracks || []).filter(T => /^Voice-over/.test(T.name));
      let VO = vos.find(T => !T.clips.some(c => c.start < end && c.start + c.len > R.t0));
      if (!VO) { const names = new Set(vos.map(T => T.name)); let name = 'Voice-over'; for (let k = 2; names.has(name); k++) name = `Voice-over ${k}`;
        VO = { id: newId('t'), name, muted: false, volume: 1, clips: [] }; (S.audioTracks ||= []).push(VO); }
      const c = await addSound(`Voice-over ${n}.wav`, url, R.t0, VO.id);
      time = R.t0; refresh(); status(`Voice-over ${n}: ${ab.duration.toFixed(1)} s from ${fmtTime(R.t0)}. Clean up voice is in its track's sound panel`);
      return c;
    } catch (e) { status(`Could not use the recording: ${e.message}`); }
  }
  addEventListener('keydown', e => { if (rec && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); stop(); } }, true);
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Timeline', 'Record a voice-over from the playhead', '', () => start());
  return { start, stop, get recording() { return !!rec; }, get state() { return rec ? (rec.mr ? 'recording' : 'counting') : 'idle'; } };
})();
