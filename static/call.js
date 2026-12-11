// The other side of a video call from Flash, held in someone's Riptide (calls.js there, calls.py on its server).
// This page connects straight to that Riptide window: Flash's face comes in as video and its voice as sound, and
// what is said here goes back as words, made of speech by this browser where it can, or typed. The link's key lets
// this page in to this one call and nothing else.
(() => {
  const id = decodeURIComponent(location.pathname.split('/')[2] || ''), k = new URLSearchParams(location.search).get('k') || '';
  const api = `/api/call/${encodeURIComponent(id)}/guest`;
  const $ = s => document.querySelector(s);
  const show = name => { for (const el of document.querySelectorAll('[data-screen]')) el.hidden = el.dataset.screen !== name; };
  const post = (msg, keep) => fetch(api, { method: 'POST', keepalive: !!keep, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k, msg }) }).catch(() => {});
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  let after = 0, pc = null, dc = null, me = null, actx = null, over = false, talking = 0, rec = null, hearOn = false, micOff = false, early = [];
  let incoming = null, play = Promise.resolve(), lastHearing = 0;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  function note(which, text) { const el = $(`[data-note="${which}"]`); if (!el) return; el.textContent = text || ''; el.hidden = !text; }
  function state(text) { $('.stage .state').textContent = text || ''; }
  function line(who, text) {
    const box = $('.lines'), d = document.createElement('div'); d.className = 'line ' + who;
    const b = document.createElement('b'); b.textContent = who === 'flash' ? 'Flash' : 'You';
    d.append(b, document.createTextNode(text)); box.append(d);
    while (box.children.length > 60) box.firstChild.remove();
    box.scrollTop = box.scrollHeight;
  }

  async function begin() {
    if (!id || !k) return show('gone');
    try {
      const r = await fetch(`${api}/info?k=${encodeURIComponent(k)}`), j = await r.json();
      if (!r.ok || !j.ok || j.status === 'ended') return show('gone');
      if (j.to) { const f = $('.for'); f.textContent = `This call is for ${j.to}.`; f.hidden = false; }
      window.__ice = Array.isArray(j.ice) ? j.ice : [];
    } catch { return show('gone'); }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) note('insecure', $('[data-note="insecure"]').textContent);
    show('join');
  }

  async function join(camera) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    actx.resume?.();
    if (window.isSecureContext && navigator.mediaDevices?.getUserMedia) {
      try { me = await navigator.mediaDevices.getUserMedia({ video: camera ? { width: 640, height: 480 } : false, audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch { try { me = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { me = null; } }
    }
    if (me?.getVideoTracks().length) { const v = $('video.me'); v.srcObject = me; v.hidden = false; }
    $('[data-a=cam]').hidden = !me?.getVideoTracks().length;
    $('[data-a=mic]').hidden = !me?.getAudioTracks().length;
    show('call'); state('Connecting');
    poll();
    post({ type: 'hello' });
    hearing();
  }

  async function poll() {
    let miss = 0;
    while (!over) {
      try {
        const r = await fetch(`${api}?k=${encodeURIComponent(k)}&after=${after}&wait=25`), j = await r.json();
        if (!r.ok || !j.ok) return end('');
        miss = 0; after = j.next;
        for (const m of j.messages) await signal(m);
        if (j.status === 'ended') return end('');
      } catch { if (++miss > 20) return end('Lost touch with the call.'); await sleep(Math.min(5000, 500 * miss)); }
    }
  }

  async function signal(m) {
    if (m.type === 'bye') return end(m.why || '');
    if (m.type === 'offer') {
      if (pc) pc.close();
      pc = new RTCPeerConnection({ iceServers: window.__ice || [] }); early = [];
      if (me) for (const tr of me.getTracks()) pc.addTrack(tr, me);
      pc.ontrack = e => { const v = $('video.flash'); if (e.streams[0] && v.srcObject !== e.streams[0]) { v.srcObject = e.streams[0]; v.play().catch(() => {}); } };
      pc.ondatachannel = e => talk(e.channel);
      pc.onicecandidate = e => { if (e.candidate) post({ type: 'ice', candidate: e.candidate.toJSON() }); };
      pc.onconnectionstatechange = () => {
        const s = pc.connectionState;
        state(s === 'connected' ? '' : s === 'failed' ? 'Could not connect. The two of you may need to be on the same network.' : s === 'disconnected' ? 'Reconnecting' : s === 'connecting' || s === 'new' ? 'Connecting' : '');
      };
      await pc.setRemoteDescription({ type: 'offer', sdp: String(m.sdp || '') });
      for (const x of early.splice(0)) await pc.addIceCandidate(x).catch(() => {});
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      post({ type: 'answer', sdp: pc.localDescription.sdp });
    } else if (m.type === 'ice' && m.candidate) {
      if (pc?.remoteDescription) await pc.addIceCandidate(m.candidate).catch(() => {}); else early.push(m.candidate);
    }
  }

  // the call's own line to the Riptide window: Flash's words, as sound to play (or to say here), and what is said here
  function talk(ch) {
    dc = ch; dc.binaryType = 'arraybuffer';
    dc.onmessage = e => {
      if (e.data instanceof ArrayBuffer) {
        if (!incoming) return;
        incoming.parts.push(new Uint8Array(e.data)); incoming.got += e.data.byteLength;
        if (incoming.got >= incoming.size) { const done = incoming; incoming = null; queue(done); }
        return;
      }
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'voice') incoming = { n: m.n, size: +m.size || 0, text: String(m.text || ''), parts: [], got: 0 };
      else if (m.type === 'speak') queue({ n: m.n, text: String(m.text || '') });
      else if (m.type === 'bye') end(m.why || '');
    };
    dc.onclose = () => {};
  }
  const tell = m => { try { if (dc?.readyState === 'open') dc.send(JSON.stringify(m)); } catch {} };

  // Flash's words, one piece after another; this page stops hearing while they play, so it does not hear Flash
  function queue(piece) {
    play = play.then(() => new Promise(async done => {
      if (over) return done();
      talking++; pause(); tell({ type: 'playing', n: piece.n }); line('flash', piece.text);
      const fin = () => { talking = Math.max(0, talking - 1); tell({ type: 'played', n: piece.n }); setTimeout(resume, 350); done(); };
      try {
        if (piece.parts) {
          const all = new Uint8Array(piece.size); let at = 0; for (const p of piece.parts) { all.set(p.subarray(0, Math.max(0, piece.size - at)), at); at += p.length; }
          const buf = await actx.decodeAudioData(all.buffer.slice(0));
          const src = actx.createBufferSource(); src.buffer = buf; src.connect(actx.destination); src.onended = fin; src.start();
        } else if (window.speechSynthesis) {
          const u = new SpeechSynthesisUtterance(piece.text); u.onend = fin; u.onerror = fin; speechSynthesis.speak(u);
          setTimeout(() => { if (talking) fin(); }, (piece.text.split(/\s+/).length / 2 + 10) * 1000);
        } else setTimeout(fin, piece.text.split(/\s+/).length * 400);
      } catch { fin(); }
    }));
  }

  // ----- hearing what is said here -----
  function hearing() {
    if (!SR || !me?.getAudioTracks().length) {
      note('hearing', SR ? 'Your microphone is not on, so type to Flash below.' : 'This browser cannot turn your voice into words, so type to Flash below.');
      return;
    }
    rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || 'en-US';
    rec.onresult = e => {
      if (talking) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i], text = r[0].transcript.trim();
        if (r.isFinal) { if (text) { tell({ type: 'heard', text }); line('you', text); } }
        else if (text && Date.now() - lastHearing > 400) { lastHearing = Date.now(); tell({ type: 'hearing' }); }
      }
    };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { hearOn = false; rec = null; note('hearing', 'This browser will not turn your voice into words here, so type to Flash below.'); } };
    rec.onend = () => { if (hearOn && rec) setTimeout(() => { try { if (hearOn && rec && !talking) rec.start(); } catch {} }, 250); };
    resume();
  }
  function pause() { if (rec && hearOn) { hearOn = false; try { rec.abort(); } catch {} } }
  function resume() { if (rec && !hearOn && !talking && !micOff && !over) { hearOn = true; try { rec.start(); } catch {} } }

  function end(why) {
    if (over) return; over = true;
    tell({ type: 'bye', why: 'They hung up.' });
    pause(); rec = null;
    try { pc?.close(); } catch {}
    for (const tr of me?.getTracks() || []) tr.stop();
    try { speechSynthesis?.cancel(); } catch {}
    $('.why').textContent = why || '';
    show('ended');
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'join' || a === 'join-quiet') join(a === 'join');
    if (a === 'end') { post({ type: 'bye', why: 'They hung up.' }); end(''); }
    if (a === 'mic' && me) {
      micOff = !micOff; for (const tr of me.getAudioTracks()) tr.enabled = !micOff;
      e.target.textContent = micOff ? 'Unmute' : 'Mute'; e.target.classList.toggle('off', micOff);
      if (micOff) pause(); else resume();
    }
    if (a === 'cam' && me) {
      const off = e.target.classList.toggle('off'); for (const tr of me.getVideoTracks()) tr.enabled = !off;
      e.target.textContent = off ? 'Camera on' : 'Camera off'; $('video.me').hidden = off;
    }
  });
  $('.type').addEventListener('submit', e => {
    e.preventDefault();
    const input = e.target.elements.t, text = input.value.replace(/\s+/g, ' ').trim(); if (!text) return;
    if (dc?.readyState !== 'open') { state('Not connected yet'); return; }
    tell({ type: 'heard', text, typed: true }); line('you', text); input.value = '';
  });
  addEventListener('pagehide', () => { if (!over) { tell({ type: 'bye', why: 'They left the call.' }); post({ type: 'bye', why: 'They left the call.' }, true); } });

  begin();
})();
