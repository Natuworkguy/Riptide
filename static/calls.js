// ---------- video calls Riptide holds for Flash ----------
// Flash has no way of its own to make a video call; Riptide is one (flash/call.py is Flash's side, calls.py the
// server's). The call lives here, in this window: Flash's face is drawn on a canvas (a glowing shape, or this project
// playing) and goes out as the call's video, and its voice is the Phonon voices' (or, when they are not downloaded,
// the other side's own browser speaking the words). The other side answers at the call's link in a browser of their
// own; what they say comes back as text, which their browser makes of their speech or they type, and waits here until
// Flash listens. Their camera and microphone come here too, to watch in the call's panel. The two browsers connect
// straight to each other; the server only passes on the messages that set that up.
const Calls = (() => {
  const live = new Map();       // call id -> the call
  const W = 640, H = 360, FPS = 24, CHUNK = 16000;
  const post = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  const find = id => { const c = live.get(String(id || '')); if (!c) { const e = new Error('This window has no such call: it was reloaded or closed since.'); e.gone = true; throw e; } return c; };
  const face = () => localStorage.getItem('riptide.callFace') || 'glow';
  const voice = () => localStorage.getItem('riptide.callVoice') || '';

  // ----- the call -----
  function start(a) {
    if ([...live.values()].some(c => c.status !== 'ended'))
      throw new Error('This Riptide window is already on a call. Hang that one up first, or use another window.');
    const c = { id: String(a.id), link: String(a.link || ''), to: String(a.to || 'them').slice(0, 200), local: !!a.local, ice: Array.isArray(a.ice) ? a.ice : [],
      greeting: String(a.say || ''), status: 'ringing', why: '', heard: [], listeners: [], lines: [], after: 0, pc: null, dc: null,
      said: 0, waits: new Map(), env: null, envAt: 0, caption: '', hearing: 0, lostAt: 0, talk: Promise.resolve(), t0: performance.now() };
    live.set(c.id, c);
    c.canvas = document.createElement('canvas'); c.canvas.width = W; c.canvas.height = H; c.g = c.canvas.getContext('2d');
    c.stream = c.canvas.captureStream(FPS);
    // a worker's clock keeps the face moving when this window is in the background, where the page's own timers slow
    c.ticker = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${Math.round(1000 / FPS)})`], { type: 'text/javascript' })));
    c.ticker.onmessage = () => draw(c);
    draw(c); panel(c); poll(c);
    status(c, 'ringing');
    return { ok: true, status: 'ringing' };
  }

  function status(c, s, why = '') {
    if (c.status === 'ended') return;
    c.status = s; if (why) c.why = why;
    post(`/api/call/${c.id}/state`, { status: s, why: c.why }).catch(() => {});
    if (s === 'ended') {
      try { c.dc?.send(JSON.stringify({ type: 'bye', why: c.why })); } catch {}
      c.pc?.close(); c.ticker?.terminate(); c.ticker = null;
      for (const tr of c.stream.getTracks()) tr.stop();
      for (const l of c.listeners.splice(0)) l();
      for (const [, w] of c.waits) w(); c.waits.clear();
    }
    paint(c);
  }

  // the server's messages for this side: the other side's page saying hello, its answer and its network candidates
  async function poll(c) {
    let miss = 0;
    while (c.status !== 'ended') {
      try {
        const r = await fetch(`/api/call/${c.id}/host?after=${c.after}&wait=25`), j = await r.json();
        if (!j.ok) { status(c, 'ended', j.error || 'The call is gone.'); return; }
        miss = 0; c.after = j.next;
        for (const m of j.messages) await signal(c, m);
        if (j.status === 'ended') status(c, 'ended', c.why || 'The call ended.');
      } catch { if (++miss > 20) { status(c, 'ended', 'Lost touch with Riptide\'s server.'); return; } await sleep(Math.min(5000, 500 * miss)); }
    }
  }

  async function signal(c, m) {
    if (m.type === 'hello') return connect(c);
    if (m.type === 'bye') return status(c, 'ended', m.why || 'They hung up.');
    if (!c.pc) return;
    try {
      if (m.type === 'answer') { await c.pc.setRemoteDescription({ type: 'answer', sdp: String(m.sdp || '') }); for (const x of c.early.splice(0)) await c.pc.addIceCandidate(x); }
      else if (m.type === 'ice' && m.candidate) { if (c.pc.remoteDescription) await c.pc.addIceCandidate(m.candidate); else c.early.push(m.candidate); }
    } catch (e) { console.warn('Call:', e.message); }
  }

  const send = (c, msg) => post(`/api/call/${c.id}/host`, { msg }).catch(() => {});

  // their page joined (or joined again after a reload): a fresh connection, offered from here
  async function connect(c) {
    if (c.pc) { c.pc.onconnectionstatechange = null; c.pc.close(); }
    const pc = c.pc = new RTCPeerConnection({ iceServers: c.ice }); c.early = [];
    for (const tr of c.stream.getTracks()) pc.addTrack(tr, c.stream);
    pc.addTransceiver('audio', { direction: 'recvonly' });
    const dc = c.dc = pc.createDataChannel('talk', { ordered: true });
    dc.binaryType = 'arraybuffer'; dc.bufferedAmountLowThreshold = CHUNK * 8;
    dc.onopen = () => { c.lostAt = 0; if (c.status === 'ringing') { status(c, 'connected'); line(c, 'note', 'They answered.'); if (c.greeting) say(c, c.greeting).catch(() => {}); } paint(c); };
    dc.onmessage = e => hear(c, e.data);
    pc.onicecandidate = e => { if (e.candidate) send(c, { type: 'ice', candidate: e.candidate.toJSON() }); };
    pc.ontrack = e => { const v = c.el?.querySelector('video.them'); if (v && e.streams[0]) { v.srcObject = e.streams[0]; v.play().catch(() => {}); if (e.track.kind === 'video') c.el.classList.add('seen'); } };
    pc.onconnectionstatechange = () => {
      if (pc !== c.pc) return;
      if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) {
        // a moment for it to come back (or for them to join again) before the call counts as over
        c.lostAt = c.lostAt || Date.now();
        setTimeout(() => { if (pc === c.pc && c.lostAt && Date.now() - c.lostAt >= 9000 && c.status !== 'ended') status(c, 'ended', 'The connection was lost.'); }, 10000);
      } else if (pc.connectionState === 'connected') c.lostAt = 0;
      paint(c);
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    send(c, { type: 'offer', sdp: pc.localDescription.sdp });
    paint(c);
  }

  // what their page says: words they said or typed, and how Flash's words are playing there
  function hear(c, data) {
    let m; try { m = JSON.parse(data); } catch { return; }
    if (m.type === 'heard') {
      const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 2000); if (!text) return;
      c.heard.push(text); c.hearing = 0; line(c, 'them', text, m.typed);
      settle(c);
    } else if (m.type === 'hearing') { c.hearing = Date.now(); settle(c); }
    else if (m.type === 'playing') { c.envAt = performance.now(); c.caption = c.queued?.[m.n] || ''; }
    else if (m.type === 'played') { c.waits.get(m.n)?.(); c.waits.delete(m.n); if (!c.waits.size) { c.caption = ''; c.env = null; } }
    else if (m.type === 'bye') status(c, 'ended', m.why || 'They hung up.');
  }

  // a listen waiting on them hears them once they have finished what they were saying (a short quiet after it)
  function settle(c) {
    clearTimeout(c.settleT);
    c.settleT = setTimeout(() => { if (c.heard.length && Date.now() - c.hearing > 1100) for (const l of c.listeners.splice(0)) l(); else if (c.heard.length) settle(c); }, 1200);
  }

  function listen(c, wait) {
    const take = () => { const heard = c.heard.splice(0).join(' '); return { heard, status: c.status }; };
    if (c.status === 'ended') return take();
    return new Promise(ok => {
      let done = false;
      const fin = () => { if (done) return; done = true; clearTimeout(t); c.listeners = c.listeners.filter(l => l !== fin); ok(take()); };
      const t = setTimeout(fin, Math.max(1, Math.min(60, +wait || 20)) * 1000);
      c.listeners.push(fin);
      if (c.heard.length && Date.now() - c.hearing > 1100) fin();
    });
  }

  // ----- Flash's voice -----
  // in pieces of a sentence or two, each said in the Phonon voices and sent to their page to play, the next made while
  // one plays; with no voices downloaded, their page says the words itself
  const pieces = text => {
    const out = []; let cur = '';
    for (const s of String(text).match(/[^.!?]+[.!?]*["')\]]*\s*|.+$/g) || [text]) {
      if ((cur + s).length > 280 && cur) { out.push(cur.trim()); cur = ''; }
      cur += s;
      while (cur.length > 560) { const cut = cur.lastIndexOf(' ', 560) > 200 ? cur.lastIndexOf(' ', 560) : 560; out.push(cur.slice(0, cut).trim()); cur = cur.slice(cut); }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };

  async function sound(text) {
    try {
      const r = await post('/api/voices/say', { text, voice: voice() });
      if (r.ok) return new Uint8Array(await r.arrayBuffer());
    } catch {}
    return null;
  }

  // how loud each 1/24 s of a WAV is, for the face to move with
  function envelope(wav) {
    try {
      const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
      let at = 12, rate = 24000, data = null;
      while (at + 8 <= v.byteLength) {
        const id = String.fromCharCode(...wav.subarray(at, at + 4)), size = v.getUint32(at + 4, true);
        if (id === 'fmt ') rate = v.getUint32(at + 12, true);
        if (id === 'data') { data = [at + 8, Math.min(size, v.byteLength - at - 8)]; break; }
        at += 8 + size + (size & 1);
      }
      if (!data) return null;
      const step = Math.max(1, Math.round(rate / FPS)), n = Math.floor(data[1] / 2), out = [];
      for (let i = 0; i < n; i += step) {
        let sum = 0; const m = Math.min(step, n - i);
        for (let j = 0; j < m; j++) { const s = v.getInt16(data[0] + 2 * (i + j), true) / 32768; sum += s * s; }
        out.push(Math.min(1, Math.sqrt(sum / m) * 3.2));
      }
      return out;
    } catch { return null; }
  }

  async function sendBytes(c, bytes) {
    for (let i = 0; i < bytes.length; i += CHUNK) {
      if (c.dc.bufferedAmount > CHUNK * 32) await new Promise(ok => { c.dc.onbufferedamountlow = () => { c.dc.onbufferedamountlow = null; ok(); }; setTimeout(ok, 3000); });
      c.dc.send(bytes.slice(i, i + CHUNK));
    }
  }

  function say(c, text) {
    const run = c.talk.then(async () => {
      if (c.status === 'ringing') {
        // spoken once they answer: wait a while for them
        const until = Date.now() + 25000;
        while (c.status === 'ringing' && Date.now() < until) await sleep(250);
        if (c.status === 'ringing') throw new Error(`${c.to} has not answered yet, so nothing was said. Listen, or check the status, and say it once they have.`);
      }
      if (c.status === 'ended') throw new Error('The call has ended.');
      line(c, 'flash', text);
      const parts = pieces(text);
      c.queued = c.queued || {};
      let next = sound(parts[0]);
      for (let i = 0; i < parts.length && c.status !== 'ended'; i++) {
        const bytes = await next, n = ++c.said;
        next = i + 1 < parts.length ? sound(parts[i + 1]) : null;
        c.queued[n] = parts[i];
        const played = new Promise(ok => c.waits.set(n, ok));
        const words = parts[i].split(/\s+/).length;
        if (bytes && c.dc?.readyState === 'open') {
          c.dc.send(JSON.stringify({ type: 'voice', n, size: bytes.length, text: parts[i] }));
          await sendBytes(c, bytes);
          c.env = envelope(bytes); c.envAt = performance.now();
          if (c.monitor) monitorPlay(c, bytes);
          await Promise.race([played, sleep((bytes.length / 48000 + 12) * 1000)]);
        } else if (c.dc?.readyState === 'open') {
          c.dc.send(JSON.stringify({ type: 'speak', n, text: parts[i] }));
          c.env = null; c.envAt = performance.now(); c.caption = parts[i];
          await Promise.race([played, sleep((words / 2.4 + 12) * 1000)]);
        }
        c.waits.delete(n); delete c.queued[n];
      }
      c.caption = ''; c.env = null;
      return { status: c.status };
    });
    c.talk = run.catch(() => {});
    return run;
  }

  // Listen in: the call heard on this computer too (Flash's voice and theirs)
  function monitorPlay(c, bytes) {
    const a = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
    a.onended = () => URL.revokeObjectURL(a.src); a.play().catch(() => {});
  }

  // ----- Flash's face -----
  function draw(c) {
    const g = c.g, t = (performance.now() - c.t0) / 1000;
    let level = 0;
    if (c.env) { const i = Math.floor((performance.now() - c.envAt) / 1000 * FPS); level = c.env[i] || 0; }
    else if (c.caption) level = .35 + .25 * Math.sin(t * 11) * Math.sin(t * 4.3);
    c.level = (c.level || 0) * .55 + level * .45;
    if (face() === 'project' && typeof renderScene === 'function' && S.w && S.h) {
      try {
        const k = Math.min(W / S.w, H / S.h), dur = S.duration || 10;
        g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
        renderScene(g, t % dur, k, { dx: (W - S.w * k) / 2, dy: (H - S.h * k) / 2 });
        g.setTransform(1, 0, 0, 1, 0, 0);
      } catch { glow(g, t, c); }
    } else glow(g, t, c);
    // who it is, and the words being said
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0;
    g.font = '600 20px Inter, system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.92)'; g.textBaseline = 'alphabetic';
    g.fillText('Flash', 24, 40);
    const tw = g.measureText('Flash').width; g.font = '600 11px Inter, system-ui, sans-serif';
    g.fillStyle = 'rgba(255,255,255,.14)'; round(g, 24 + tw + 10, 25, 26, 18, 5); g.fill();
    g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText('AI', 24 + tw + 16, 38);
    if (c.caption) caption(g, c.caption);
    if (c.status === 'ended') { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 0, W, H); }
  }

  function glow(g, t, c) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    const bg = g.createRadialGradient(W / 2, H * .45, 20, W / 2, H * .45, W * .7);
    bg.addColorStop(0, '#1d2333'); bg.addColorStop(1, '#0b0c10'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H * .44, R = 74 * (1 + c.level * .16), N = 72;
    const listening = Date.now() - c.hearing < 1500;
    if (listening) { g.strokeStyle = 'rgba(120,180,255,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R * 1.55 + 4 * Math.sin(t * 5), 0, Math.PI * 2); g.stroke(); }
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI * 2;
      const r = R * (1 + .07 * Math.sin(3 * a + t * 1.3) + .045 * Math.sin(5 * a - t * .9) + c.level * .14 * Math.sin(7 * a + t * 7));
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath();
    const fill = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    fill.addColorStop(0, '#4c8dff'); fill.addColorStop(.55, '#8a6bff'); fill.addColorStop(1, '#2fd0c9');
    g.shadowColor = 'rgba(110,140,255,.65)'; g.shadowBlur = 40 + c.level * 40; g.fillStyle = fill; g.fill();
    g.shadowBlur = 0;
  }

  function round(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  function caption(g, text) {
    g.font = '500 19px Inter, system-ui, sans-serif';
    const words = String(text).split(/\s+/), lines = [''];
    for (const w of words) { const tryL = lines.at(-1) ? lines.at(-1) + ' ' + w : w; if (g.measureText(tryL).width > W - 96 && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = tryL; }
    const shown = lines.slice(-2), lh = 26, h = shown.length * lh + 18, y = H - 22 - h;
    const w = Math.max(...shown.map(l => g.measureText(l).width)) + 32;
    g.fillStyle = 'rgba(0,0,0,.6)'; round(g, (W - w) / 2, y, w, h, 8); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center';
    shown.forEach((l, i) => g.fillText(l, W / 2, y + 9 + lh * (i + 1) - 7));
    g.textAlign = 'left';
  }

  // ----- the call's panel in this window -----
  const STATE = { ringing: 'Ringing', connected: 'On the call', ended: 'Ended' };
  function panel(c) {
    const el = c.el = document.createElement('div');
    el.className = 'callpanel';
    el.innerHTML = `<div class="callhead"><span class="calldot"></span><b class="callwho"></b><span class="callstate"></span></div>
      <div class="callvids"><div class="callthem"><video class="them" autoplay playsinline muted></video><span>Their camera</span></div><div class="callme"></div></div>
      <div class="callring"><div class="calltext"></div><div class="calllink"><input readonly spellcheck="false"><button class="tb small" data-a="copy">Copy link</button></div></div>
      <div class="calllines"></div>
      <div class="callbtns"><label>Face <select data-a="face"><option value="glow">A glowing shape</option><option value="project">This project, playing</option></select></label>
        <label>Voice <select data-a="voice"><option value="">Flash's own</option></select></label></div>
      <div class="callbtns"><button class="tb small" data-a="listen">Listen in</button><span class="spacer"></span><button class="tb small danger" data-a="end">Hang up</button></div>`;
    el.querySelector('.callme').append(c.canvas);
    el.querySelector('.calllink input').value = c.link;
    el.querySelector('[data-a=face]').value = face();
    document.body.append(el);
    fetch('/api/voices/status').then(r => r.json()).then(j => {
      const sel = el.querySelector('[data-a=voice]');
      for (const v of j.voices || []) sel.insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${esc(v)}</option>`);
      sel.value = voice(); if (sel.value !== voice()) sel.value = '';
      if (!j.ready) sel.closest('label').title = 'With no voices downloaded (Sound, Voices in the palette), their browser says Flash\'s words in a voice of its own.';
    }).catch(() => {});
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'copy') { navigator.clipboard?.writeText(c.link).then(() => { e.target.textContent = 'Copied'; setTimeout(() => e.target.textContent = 'Copy link', 1400); }, () => el.querySelector('.calllink input').select()); }
      if (a === 'end') { if (c.status === 'ended') { el.remove(); live.delete(c.id); } else { status(c, 'ended', 'Hung up in Riptide.'); line(c, 'note', 'You hung up.'); } }
      if (a === 'listen') {
        c.monitor = !c.monitor; const v = el.querySelector('video.them'); v.muted = !c.monitor; if (c.monitor) v.play().catch(() => {});
        e.target.classList.toggle('on', c.monitor); e.target.textContent = c.monitor ? 'Listening in' : 'Listen in';
      }
    });
    el.addEventListener('change', e => {
      if (e.target.dataset.a === 'face') localStorage.setItem('riptide.callFace', e.target.value);
      if (e.target.dataset.a === 'voice') localStorage.setItem('riptide.callVoice', e.target.value);
    });
    // drag it by its top line
    el.querySelector('.callhead').addEventListener('pointerdown', e => {
      const r = el.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
      const mv = ev => { el.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, ev.clientX - ox)) + 'px'; el.style.top = Math.max(8, Math.min(innerHeight - 60, ev.clientY - oy)) + 'px'; el.style.right = 'auto'; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    paint(c);
  }

  function paint(c) {
    const el = c.el; if (!el) return;
    el.dataset.state = c.status;
    el.querySelector('.callwho').textContent = `Video call with ${c.to}`;
    el.querySelector('.callstate').textContent = c.status === 'connected' && c.lostAt ? 'Reconnecting' : STATE[c.status];
    el.querySelector('.calltext').textContent = c.status !== 'ringing' ? '' : c.local
      ? 'Waiting for them to open the link. It works on this computer only: to call someone on another computer, start Riptide with riptide server, or set RIPTIDE_PUBLIC_URL to an address that reaches it.'
      : 'Waiting for them to open the link. Flash can send it to them, or copy it here.';
    el.querySelector('.callring').hidden = c.status !== 'ringing';
    const end = el.querySelector('[data-a=end]'); end.textContent = c.status === 'ended' ? 'Close' : 'Hang up'; end.classList.toggle('danger', c.status !== 'ended');
    if (c.status === 'ended' && c.why && !c.saidWhy) { c.saidWhy = true; line(c, 'note', c.why); }
  }

  function line(c, who, text, typed) {
    c.lines.push({ who, text }); if (c.lines.length > 80) c.lines.shift();
    const box = c.el?.querySelector('.calllines'); if (!box) return;
    const d = document.createElement('div'); d.className = 'callline ' + who;
    d.innerHTML = who === 'note' ? esc(text) : `<b>${who === 'flash' ? 'Flash' : esc(c.to)}${typed ? ' (typed)' : ''}</b> ${esc(text)}`;
    box.append(d); while (box.children.length > 80) box.firstChild.remove();
    box.scrollTop = box.scrollHeight;
  }

  // a window closing or reloading ends its calls
  addEventListener('pagehide', () => {
    for (const c of live.values()) if (c.status !== 'ended') {
      try { c.dc?.send(JSON.stringify({ type: 'bye', why: 'The Riptide window holding the call was closed.' })); } catch {}
      fetch(`/api/call/${c.id}/state`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ended', why: 'The Riptide window holding the call was closed.' }) }).catch(() => {});
    }
  });

  // what Flash asks for, through flash/call.py
  const op = fn => async a => { try { return await fn(a); } catch (e) { return { ok: false, gone: !!e.gone, error: e.message }; } };
  Object.assign(LIVE.ops, {
    call_start: op(a => start(a)),
    call_say: op(async a => { const c = find(a.id); const text = String(a.text || '').replace(/\s+/g, ' ').trim(); if (!text) throw new Error('Say what to say.'); return await say(c, text); }),
    call_listen: op(a => listen(find(a.id), a.wait)),
    call_status: op(a => ({ status: find(a.id).status })),
    call_end: op(a => { const c = find(a.id); if (c.status !== 'ended') { status(c, 'ended', 'Flash hung up.'); line(c, 'note', 'Flash hung up.'); } return { status: 'ended' }; }),
  });

  return { get calls() { return [...live.values()]; } };
})();
