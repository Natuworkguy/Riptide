// Record the screen or the camera onto the timeline, for tutorials, walkthroughs and talking to the camera. The
// screen button in the timeline bar offers the screen (with the microphone), the camera (with the microphone), or both
// at once: the screen full frame and you in a rounded box in its corner. After a three-second count it records until
// Stop (or the button, or Escape, or the browser's own Stop sharing); each recording comes in as a video clip at the
// playhead, fitted to the canvas, the timeline made longer if it needs to be. Both together are one undo step.
const Capture = (() => {
  let rec = null;                         // { kind, parts: [{ stream, mr, chunks, name }], t0, began, bar }
  const bar = document.getElementById('tbar');
  const btn = document.createElement('button'); btn.className = 'ib'; btn.id = 'capBtn';
  btn.innerHTML = ICON.screen || ''; btn.dataset.tip = 'Record the screen or the camera';
  (bar?.querySelector('#voBtn') || bar?.querySelector('#rec'))?.after(btn);
  const KINDS = [['screen', 'Record the screen'], ['camera', 'Record from the camera'], ['both', 'The screen, with you in a corner']];
  btn.addEventListener('click', () => rec ? stop() : UI.menu(btn, KINDS.map(([value, label]) => ({ value, label })), null, v => start(v)));
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const count = { screen: 0, camera: 0 };
  async function mic() { try { return await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return null; } }
  async function screen() { return navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true }); }
  async function camera(withMic) { return navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: withMic }); }
  async function start(kind = 'screen', opts = {}) {
    if (rec) return;
    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') return status('This browser cannot record the screen or a camera');
    const parts = [];
    try {
      if (kind === 'screen' || kind === 'both') {
        const s = await screen(), m = await mic(), tracks = [...s.getVideoTracks(), ...(m ? m.getAudioTracks() : s.getAudioTracks())];
        parts.push({ stream: new MediaStream(tracks), own: [s, m].filter(Boolean), name: 'Screen recording', what: 'screen' });
      }
      if (kind === 'camera' || kind === 'both') { const c = await camera(kind === 'camera'); parts.push({ stream: c, own: [c], name: 'Camera', what: 'camera' }); }
    } catch (e) {
      parts.forEach(p => p.own.forEach(s => s.getTracks().forEach(t => t.stop())));
      return status(e.name === 'NotAllowedError' ? 'Recording was not allowed: allow the screen or camera in the browser to record' : `Could not start recording: ${e.message}`);
    }
    const panel = document.createElement('div'); panel.className = 'vopanel';
    panel.innerHTML = `<span class="vodot"></span><span class="vot">Get ready</span><button class="btn small" data-capstop>Stop</button>`;
    panel.querySelector('[data-capstop]').onclick = () => stop(); document.body.appendChild(panel);
    rec = { kind, parts, t0: time, bar: panel }; btn.classList.add('on');
    // the browser's own Stop sharing ends it too
    parts.forEach(p => p.stream.getVideoTracks()[0]?.addEventListener('ended', () => stop()));
    const label = panel.querySelector('.vot');
    for (let n = opts.countdown ?? 3; n > 0 && rec; n--) { label.textContent = `Recording in ${n}`; await new Promise(r => setTimeout(r, 1000)); }
    if (!rec) return;
    for (const p of parts) {
      p.chunks = []; p.mr = new MediaRecorder(p.stream); p.mr.ondataavailable = e => { if (e.data?.size) p.chunks.push(e.data); };
      p.done = new Promise(r => { p.mr.onstop = r; }); p.mr.start(500);
    }
    rec.began = performance.now(); panel.classList.add('live');
    const tick = () => { if (!rec) return; label.textContent = `Recording ${fmt((performance.now() - rec.began) / 1000)}`; rec.raf = requestAnimationFrame(tick); };
    rec.raf = requestAnimationFrame(tick);
    status(kind === 'camera' ? 'Recording from the camera' : 'Recording the screen');
  }
  // the size that fits the canvas, keeping the recording's shape
  const fit = (w, h, W, H) => { const k = Math.min(W / w, H / h); return [Math.round(w * k), Math.round(h * k)]; };
  async function stop() {
    if (!rec) return; const R = rec; rec = null; cancelAnimationFrame(R.raf); btn.classList.remove('on'); R.bar.remove();
    const secs = R.began ? (performance.now() - R.began) / 1000 : 0;
    for (const p of R.parts) { if (p.mr && p.mr.state !== 'inactive') { p.mr.stop(); await p.done; } p.own.forEach(s => s.getTracks().forEach(t => t.stop())); }
    if (!R.began || secs < .2) return status('Nothing was recorded');
    status('Bringing the recording in…');
    const made = [];
    for (const p of R.parts) {
      if (!p.chunks.length) continue;
      const n = ++count[p.what], type = p.chunks[0].type || 'video/webm';
      const file = new File(p.chunks, `${p.name} ${n}.webm`, { type: type.startsWith('video/') ? type.split(';')[0] : 'video/webm' });
      const [id] = await addAssets([file]); if (!id) continue;
      // a recorder's file often does not say how long it is: it is as long as the recording
      const A = S.assets[id]; if (!isFinite(A.dur) || !(A.dur > 0)) A.dur = secs;
      made.push({ p, id, A });
    }
    if (!made.length) return status('The recording could not be read');
    const end = R.t0 + secs; if (end > S.dur) S.dur = Math.ceil(end * FPS) / FPS;
    const ids = [];
    for (const { p, id, A } of made) {
      let [w, h] = fit(A.w || 1280, A.h || 720, S.w, S.h), x = S.w / 2, y = S.h / 2, radius = 0;
      if (p.what === 'camera' && R.kind === 'both') { [w, h] = fit(A.w || 1280, A.h || 720, S.w * .26, S.h * .26); x = S.w - w / 2 - S.w * .03; y = S.h - h / 2 - S.w * .03; radius = Math.round(Math.min(w, h) * .12); }
      const L = makeLayer('video', { asset: id, x, y, w, h, radius, strokeWidth: 0 }, `${p.name} ${count[p.what]}`); L.in = R.t0; L.out = Math.min(S.dur, end); L.p.vin = 0;
      ids.push(L.id);
    }
    setSelection(ids); time = R.t0; refresh(true);
    status(`${made.map(m => m.A.name).join(' and ')}: ${secs.toFixed(1)} s from ${fmtTime(R.t0)}`);
    return ids;
  }
  addEventListener('keydown', e => { if (rec && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); stop(); } }, true);
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  for (const [k, l] of KINDS) addCmd('Timeline', l, '', () => start(k));
  return { start, stop, get state() { return rec ? (rec.began ? 'recording' : 'counting') : 'idle'; } };
})();
