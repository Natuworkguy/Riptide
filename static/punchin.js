// Record a part again (punch in): right-click a clip on a sound track, Record this part again…, pick from when to
// when (the clip, or the stretch between two markers), and after a count the picture plays from a little before
// (the pre-roll, to find the rhythm) while the microphone records; only the part between From and To is kept, and it
// takes the place of that part of the track: what was there is cut out round it, with short fades at the joins, so a
// fluffed sentence is mended without recording the whole take again. The project is muted while you record, as for a
// voice-over. Agents replace a part with a recording made elsewhere (replace_part), with no microphone needed.
const PunchIn = (() => {
  const r3 = v => Math.round(v * 1000) / 1000;
  // a time typed as the timeline shows it (minutes:seconds:frames), as 1:02.5 (minutes:seconds) or as 12.5 (seconds)
  const secs = v => { const p = String(v).trim().split(':').map(Number); if (!p.length || p.length > 3 || p.some(x => !Number.isFinite(x))) return NaN;
    return p.length === 3 ? p[0] * 60 + p[1] + p[2] / FPS : p.length === 2 ? p[0] * 60 + p[1] : p[0]; };
  const trackOf = id => (S.audioTracks || []).find(T => T.clips.some(c => c.id === id));
  // cut FROM..TO out of track T's clips (a clip across it becomes two), then put the new sound there
  async function replaceSpan(T, from, to, buf, name = 'Retake') {
    if (!(to > from + .05)) throw new Error('To has to come after From');
    commit();
    const keep = [];
    for (const c of T.clips) { const cs = c.start, ce = c.start + c.len;
      if (ce <= from || cs >= to) { keep.push(c); continue; }
      if (cs < from) { keep.push({ ...c, len: r3(from - cs), fadeOut: .01 }); }
      if (ce > to) { keep.push({ ...c, id: newId('c'), start: r3(to), in: r3(c.in + (to - cs)), len: r3(ce - to), fadeIn: .01 }); } }
    T.clips = keep;
    // the new part: exactly as long as the gap, with short fades so the joins don't click
    const sr = buf.sampleRate, n = Math.round((to - from) * sr), ch = buf.numberOfChannels, out = new AudioBuffer({ length: n, numberOfChannels: ch, sampleRate: sr }), f = Math.round(.01 * sr);
    for (let k = 0; k < ch; k++) { const s = buf.getChannelData(k), d = out.getChannelData(k); for (let i = 0; i < n && i < s.length; i++) d[i] = s[i] * Math.min(1, i / f, (n - 1 - i) / f); }
    const url = await readURL(wavBlob(out)), c = await addSound(`${name}.wav`, url, from, T.id);
    if (c) Object.assign(c, { start: r3(from), len: r3(n / sr), fadeIn: 0, fadeOut: 0 });
    syncAudio(true); refresh();
    return c;
  }
  // a recording of the microphone while the picture plays from FROM - PRE; the part between FROM and TO
  async function record(T, from, to, pre = 2, say = status) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    try {
      for (let n = 3; n > 0; n--) { say(`Recording from ${fmtTime(from)} to ${fmtTime(to)} in ${n}`); await new Promise(r => setTimeout(r, 1000)); }
      if (playing) togglePlay(); time = Math.max(0, from - pre); refresh();
      const mr = new MediaRecorder(stream), chunks = []; mr.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
      const done = new Promise(r => { mr.onstop = r; });
      hushAll = true; syncAudio(true); mr.start(100); const t0 = time; togglePlay(); say(`Recording: say it again from ${fmtTime(from)}`);
      await new Promise(res => { const tick = () => { if (!playing || time >= to + .3 || time >= S.dur - 1 / FPS) return res(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
      if (playing) togglePlay(); mr.stop(); await done; hushAll = false; syncAudio(true);
      const ac = new AudioContext(); let ab; try { ab = await ac.decodeAudioData(await new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' }).arrayBuffer()); } finally { ac.close(); }
      // the part from FROM on: the recording started at T0 on the timeline
      const sr = ab.sampleRate, a = Math.max(0, Math.round((from - t0) * sr)), n = Math.round((to - from) * sr), part = new AudioBuffer({ length: Math.max(1, n), numberOfChannels: ab.numberOfChannels, sampleRate: sr });
      for (let k = 0; k < ab.numberOfChannels; k++) part.getChannelData(k).set(ab.getChannelData(k).subarray(a, a + n));
      return part;
    } finally { hushAll = false; stream.getTracks().forEach(t => t.stop()); }
  }
  // the markers either side of the playhead, if both fall inside the clip
  function span(c) { const mk = (S.markers || []).map(m => +m.t).filter(Number.isFinite).sort((a, b) => a - b), cs = c.start, ce = c.start + c.len;
    const before = mk.filter(t => t > cs && t <= time).pop(), after = mk.find(t => t > time && t < ce);
    return before != null && after != null ? [before, after] : [cs, ce]; }
  function open(T, c) {
    let [from, to] = span(c), pre = 2; const w = document.createElement('div'); w.className = 'modal-wrap'; document.body.appendChild(w);
    const draw = () => { w.innerHTML = `<div class="modal punch"><h3>Record this part again</h3><p>Only the part between From and To is kept, in place of what is there now on ${String(T.name).replace(/</g, '&lt;')}. The picture starts a little before, so you can find the rhythm.</p>
      <div class="ff"><label>From</label><input data-k="from" value="${fmtTime(from)}"><button class="tb small" data-a="from">Playhead</button></div>
      <div class="ff"><label>To</label><input data-k="to" value="${fmtTime(to)}"><button class="tb small" data-a="to">Playhead</button></div>
      <div class="ff"><label>Lead-in</label><div class="seg">${[1, 2, 3, 5].map(s => `<button class="tb small${s === pre ? ' on' : ''}" data-pre="${s}">${s} s</button>`).join('')}</div></div>
      <div class="mbtns"><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="go">Record</button></div></div>`; };
    draw();
    w.addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return; const v = secs(e.target.value); if (Number.isFinite(v)) { if (k === 'from') from = v; else to = v; } draw(); });
    w.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.pre) { pre = +d.pre; return draw(); } if (d.a === 'from') { from = time; return draw(); } if (d.a === 'to') { to = time; return draw(); }
      if (d.a === 'cancel') return w.remove();
      if (d.a === 'go') { w.remove(); try { const part = await record(T, from, to, pre); await replaceSpan(T, from, to, part, `${T.name} retake`); time = from; refresh(); status(`Recorded ${fmtTime(from)} to ${fmtTime(to)} again on ${T.name}`); } catch (err) { hushAll = false; status(err.message || 'Could not record'); } } });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') w.remove(); e.stopPropagation(); }, true);
  }
  const items0 = soundClipItems;
  soundClipItems = function (T, c) { return [...items0(T, c), { label: 'Record this part again…', act: () => open(T, c) }]; };
  LIVE.ops.replace_part = async a => {
    const T = (S.audioTracks || []).find(x => x.id === a.track || x.name === a.track) || (a.clip ? trackOf(a.clip) : null);
    if (!T) throw new Error('track: the sound track (its name or id), or clip: a clip on it');
    const from = +a.from, to = +a.to; if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) throw new Error('from and to are times in seconds, to after from');
    if (!a.src) throw new Error('src: the new recording, as a data URL (the MCP tool reads it from a file)');
    const ac = new AudioContext(); let buf; try { buf = await ac.decodeAudioData(await (await fetch(a.src)).arrayBuffer()); } finally { ac.close(); }
    const c = await replaceSpan(T, from, to, buf, a.name || `${T.name} retake`);
    return { ok: true, message: `${T.name}: ${fmtTime(from)} to ${fmtTime(to)} replaced`, clip: c?.id, clips: T.clips.map(x => ({ id: x.id, start: x.start, length: x.len, from_source: x.in })).sort((p, q) => p.start - q.start) };
  };
  return { replaceSpan, record, open };
})();
