// Stop motion and time-lapse: pictures taken one at a time from a camera, then played as a frame-by-frame layer.
// The window shows the camera live with the last picture laid over it faintly (an onion skin), so a model can be
// moved a little between pictures, and a grid to line things up. Take (Space) keeps a picture, Take back
// (Backspace) drops the last one, and Take one every few seconds takes them by itself, for a time-lapse of a
// sunset or a plant. Play shows the take so far at its speed. Make the layer puts the pictures on a picture layer
// that holds each for a frame or more (shooting on ones, twos or threes), through the frame-by-frame drawings
// (cels.js), so each picture can still be painted on afterwards. Agents use stop_motion.
const StopMotion = (() => {
  const st = { stream: null, frames: [], fps: 12, hold: 1, onion: 35, every: 0, grid: true, mirror: false, device: '', timer: 0, playing: 0, win: null };
  const RATES = [8, 10, 12, 15, 24, 25, 30], HOLDS = [[1, 'Ones: a picture a frame'], [2, 'Twos: each held 2 frames'], [3, 'Threes: each held 3 frames']];
  const EVERY = [[0, 'By hand'], [1, 'Every second'], [2, 'Every 2 seconds'], [5, 'Every 5 seconds'], [10, 'Every 10 seconds'], [30, 'Every 30 seconds'], [60, 'Every minute']];
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const opt = (list, v) => list.map(([a, b]) => `<option value="${a}"${String(a) === String(v) ? ' selected' : ''}>${esc(b)}</option>`).join('');

  async function startCamera() {
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser gives no camera here');
    st.stream = await navigator.mediaDevices.getUserMedia({ video: { ...(st.device ? { deviceId: { exact: st.device } } : {}), width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    return st.stream;
  }
  function stopCamera() { st.stream?.getTracks().forEach(t => t.stop()); st.stream = null; }
  async function cameras() { try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); } catch { return []; } }

  // one picture from the camera, as a JPEG in the project's media
  async function take(video) {
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) throw new Error('The camera has no picture yet');
    const k = Math.min(1, 1920 / w), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const g = c.getContext('2d'); if (st.mirror) { g.translate(c.width, 0); g.scale(-1, 1); } g.drawImage(video, 0, 0, c.width, c.height);
    const src = c.toDataURL('image/jpeg', .92), id = 'sm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n = st.frames.length + 1;
    S.assets ||= {}; S.assets[id] = { name: `Stop motion ${String(n).padStart(3, '0')}.jpg`, src, w: c.width, h: c.height, stopmotion: true };
    const im = new Image(); im.src = src; await im.decode().catch(() => {}); im._src = src; IMG[id] = im;
    st.frames.push(id); return id;
  }
  function takeBack() { const id = st.frames.pop(); if (id && !S.layers.some(L => L.p.asset === id || L.cels?.some(c => c.asset === id))) { delete S.assets[id]; delete IMG[id]; } return id; }

  // the pictures as a frame-by-frame picture layer, covering the frame, from the playhead
  function makeLayer_(ids = st.frames, fps = st.fps, hold = st.hold, at = time) {
    if (!ids.length) throw new Error('Take some pictures first');
    const a = S.assets[ids[0]], step = hold / fps, t0 = frame(Math.max(0, Math.min(at, S.dur))), len = ids.length * step;
    if (t0 + len > S.dur + 1e-6) { S.dur = Math.min(600, Math.ceil((t0 + len) * FPS) / FPS); }
    const k = Math.max(S.w / a.w, S.h / a.h);
    const L = makeLayer('image', { asset: ids[0], x: Math.round(S.w / 2), y: Math.round(S.h / 2), w: Math.round(a.w * k), h: Math.round(a.h * k), radius: 0, strokeWidth: 0 }, 'Stop motion');
    L.in = t0; L.out = Math.min(S.dur, frame(t0 + len));
    L.cels = ids.map((id, i) => ({ t: Math.round((t0 + i * step) * 1e6) / 1e6, asset: id }));
    for (const id of ids) if (S.assets[id]) delete S.assets[id].stopmotion;
    sel = L.id; commit(); refresh(); return L;
  }

  // ----- the window -----
  function open() {
    if (st.win) return;
    const w = document.createElement('div'); w.className = 'modal-wrap'; st.win = w;
    w.innerHTML = `<div class="modal stopmo"><h3>Stop motion and time-lapse</h3>
      <p>Move your model a little, take a picture, and again. The last picture shows faintly over the camera so each move lines up.</p>
      <div class="sm-view"><video playsinline muted></video><canvas class="sm-onion"></canvas><canvas class="sm-grid"></canvas><div class="sm-none"></div></div>
      <div class="sm-strip"></div>
      <div class="sm-grid2">
        <label>Camera<select data-s="device"><option value="">The first camera</option></select></label>
        <label>Frames a second<select data-s="fps">${opt(RATES.map(r => [r, r]), st.fps)}</select></label>
        <label>Each picture<select data-s="hold">${opt(HOLDS, st.hold)}</select></label>
        <label>Takes<select data-s="every">${opt(EVERY, st.every)}</select></label>
        <label>Onion skin %<input type="number" min="0" max="90" step="5" data-s="onion" value="${st.onion}"></label>
        <label class="sm-check"><input type="checkbox" data-s="grid"${st.grid ? ' checked' : ''}> Grid</label>
        <label class="sm-check"><input type="checkbox" data-s="mirror"${st.mirror ? ' checked' : ''}> Mirror</label>
      </div>
      <p class="sm-count"></p>
      <div class="mbtns"><button class="btn primary" data-a="take" title="Space">Take a picture</button><button class="btn" data-a="back" title="Backspace">Take back</button><button class="btn" data-a="play">Play</button>
        <span class="sm-gap"></span><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="make">Make the layer</button></div></div>`;
    document.body.appendChild(w);
    const V = w.querySelector('video'), ON = w.querySelector('.sm-onion'), GR = w.querySelector('.sm-grid'), none = w.querySelector('.sm-none'), count = w.querySelector('.sm-count'), strip = w.querySelector('.sm-strip');
    const sizeTo = c => { const r = V.getBoundingClientRect(); c.width = Math.max(1, Math.round(r.width)); c.height = Math.max(1, Math.round(r.height)); };
    const paint = () => {
      sizeTo(ON); sizeTo(GR); const g = ON.getContext('2d'); g.clearRect(0, 0, ON.width, ON.height);
      const last = st.frames[st.frames.length - 1], im = last && IMG[last];
      if (im && st.onion > 0 && !st.playing) { g.globalAlpha = st.onion / 100; g.drawImage(im, 0, 0, ON.width, ON.height); g.globalAlpha = 1; }
      const q = GR.getContext('2d'); q.clearRect(0, 0, GR.width, GR.height);
      if (st.grid) { q.strokeStyle = 'rgba(255,255,255,.45)'; q.lineWidth = 1; for (const f of [1 / 3, 2 / 3]) { q.beginPath(); q.moveTo(Math.round(GR.width * f) + .5, 0); q.lineTo(Math.round(GR.width * f) + .5, GR.height); q.moveTo(0, Math.round(GR.height * f) + .5); q.lineTo(GR.width, Math.round(GR.height * f) + .5); q.stroke(); } }
      const n = st.frames.length, secs = n * st.hold / st.fps;
      count.textContent = n ? `${n} picture${n > 1 ? 's' : ''}, ${secs.toFixed(secs < 10 ? 2 : 1)} seconds at ${st.fps} frames a second${st.hold > 1 ? ` on ${st.hold === 2 ? 'twos' : 'threes'}` : ''}.` : 'No pictures yet.';
      strip.innerHTML = st.frames.slice(-10).map(id => `<img src="${S.assets[id]?.src || ''}" alt="">`).join('');
      w.querySelector('[data-a="back"]').disabled = !n; w.querySelector('[data-a="make"]').disabled = !n; w.querySelector('[data-a="play"]').disabled = !n;
    };
    const go = async () => {
      try { V.srcObject = await startCamera(); V.style.transform = st.mirror ? 'scaleX(-1)' : ''; await V.play().catch(() => {}); none.textContent = ''; none.hidden = true;
        const sel = w.querySelector('[data-s="device"]'), list = await cameras();
        sel.innerHTML = `<option value="">The first camera</option>` + list.map((d, i) => `<option value="${esc(d.deviceId)}"${d.deviceId === st.device ? ' selected' : ''}>${esc(d.label || `Camera ${i + 1}`)}</option>`).join('');
      } catch (e) { none.hidden = false; none.textContent = /denied|NotAllowed/i.test(e.message || e.name) ? 'The camera is turned off for this page. Allow it in the browser, then pick it again.' : `No camera: ${e.message || e.name}`; }
      paint();
    };
    const schedule = () => { clearInterval(st.timer); st.timer = st.every > 0 ? setInterval(() => { if (st.stream && !st.playing) take(V).then(paint).catch(() => {}); }, st.every * 1000) : 0; };
    const close = () => { clearInterval(st.timer); clearInterval(st.playing); st.playing = 0; stopCamera(); w.remove(); st.win = null; document.removeEventListener('keydown', keys, true); };
    const play = () => {
      if (st.playing) { clearInterval(st.playing); st.playing = 0; paint(); return; }
      let i = 0; const g = ON.getContext('2d');
      st.playing = setInterval(() => { if (i >= st.frames.length) { clearInterval(st.playing); st.playing = 0; paint(); return; } sizeTo(ON); const im = IMG[st.frames[i++]]; if (im) g.drawImage(im, 0, 0, ON.width, ON.height); }, 1000 * st.hold / st.fps);
    };
    const act = async a => {
      try {
        if (a === 'take') { await take(V); paint(); }
        else if (a === 'back') { takeBack(); paint(); }
        else if (a === 'play') play();
        else if (a === 'cancel') { while (st.frames.length) takeBack(); close(); }
        else if (a === 'make') { const n = st.frames.length, L = makeLayer_(); st.frames = []; close(); status(`Made ${L.name} from ${n} picture${n > 1 ? 's' : ''}: ${fmtTime(lout(L) - lin(L))} long`); }
      } catch (e) { UI.alert('Stop motion', e.message); }
    };
    function keys(e) {
      if (!st.win || e.target.closest?.('input, select, textarea')) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); act('take'); }
      else if (e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); act('back'); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); act('cancel'); }
    }
    document.addEventListener('keydown', keys, true);
    w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a); });
    w.addEventListener('change', e => {
      const i = e.target, k = i.dataset.s; if (!k) return;
      if (k === 'grid' || k === 'mirror') st[k] = i.checked; else if (k === 'device') st.device = i.value; else st[k] = +i.value;
      if (k === 'onion') st.onion = Math.max(0, Math.min(90, +i.value || 0));
      if (k === 'device') go(); else if (k === 'mirror') V.style.transform = st.mirror ? 'scaleX(-1)' : ''; else if (k === 'every') schedule();
      paint();
    });
    new ResizeObserver(() => paint()).observe(V);
    go(); schedule();
  }
  COMMANDS.push({ group: 'Animate', label: 'Stop motion and time-lapse: take pictures from a camera…', keys: [], run: open });

  // ----- for agents -----
  // take pictures from the camera here (by count, or every few seconds), or build the layer from pictures given
  LIVE.ops.stop_motion = async a => {
    a ||= {};
    const act = a.action || (a.pictures ? 'make' : 'take');
    if (act === 'make' && a.pictures) {
      const ids = [];
      for (const [i, p] of [].concat(a.pictures).entries()) {
        const src = String(p).startsWith('data:') ? String(p) : `data:image/${/^iVBOR/.test(String(p)) ? 'png' : 'jpeg'};base64,${p}`, im = new Image(); im.src = src;
        try { await im.decode(); } catch { throw new Error(`pictures[${i}] is not a picture`); }
        const id = 'sm' + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5);
        S.assets ||= {}; S.assets[id] = { name: `Stop motion ${String(i + 1).padStart(3, '0')}`, src, w: im.naturalWidth, h: im.naturalHeight }; im._src = src; IMG[id] = im; ids.push(id);
      }
      const L = makeLayer_(ids, +a.fps || st.fps, +a.hold || st.hold, a.at ?? time);
      return { ok: true, layer: L.name, id: L.id, pictures: ids.length, from: lin(L), to: lout(L) };
    }
    if (act === 'take') {
      const n = Math.max(1, Math.min(600, Math.round(+a.count || 1))), gap = Math.max(0, +a.every || 0), fps = +a.fps || st.fps, hold = +a.hold || st.hold;
      const V = document.createElement('video'); V.muted = true; V.playsInline = true; if (a.mirror != null) st.mirror = !!a.mirror;
      V.srcObject = await startCamera(); await V.play();
      const t1 = Date.now() + 5000; while (!V.videoWidth && Date.now() < t1) await new Promise(r => setTimeout(r, 50));
      const ids = [];
      try { for (let i = 0; i < n; i++) { if (i && gap) await new Promise(r => setTimeout(r, gap * 1000)); else if (i) await new Promise(r => setTimeout(r, 120)); ids.push(await take(V)); } }
      finally { stopCamera(); V.srcObject = null; }
      st.frames = []; const L = makeLayer_(ids, fps, hold, a.at ?? time);
      return { ok: true, layer: L.name, id: L.id, pictures: ids.length, from: lin(L), to: lout(L) };
    }
    throw new Error('action is take (from the camera) or make (with pictures)');
  };
  return { open, take, takeBack, make: makeLayer_, state: st };
})();
