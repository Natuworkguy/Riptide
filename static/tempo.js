// Change a sound's tempo with its pitch kept: right-click a sound clip, Change tempo…, and a loop or a song made at
// one tempo plays at another, as fast or slow as the project's tempo or any other, its notes in the same key. The
// clip's own tempo is found from its beats (the kicks), and can be typed in when it is known. The sound is made
// again at the new speed (overlapping pieces of it, each fitted to the last, so nothing is pitched up or down) as a
// new sound in Media, and the clip plays it from the same start. One step to undo. Agents use change_tempo.
const Tempo = (() => {
  const r3 = v => Math.round(v * 1000) / 1000;
  // its tempo from its kicks: the commonest gap between them, as beats a minute between 70 and 180
  async function find(c) {
    const buf = await soundOfClip(c), hits = await beatsIn(buf, c.in, c.len); if (hits.length < 4) return null;
    const gaps = hits.slice(1).map((t, i) => t - hits[i]).filter(g => g > .2 && g < 2).sort((a, b) => a - b); if (gaps.length < 3) return null;
    let g = gaps[Math.floor(gaps.length / 2)], bpm = 60 / g; while (bpm < 70) bpm *= 2; while (bpm > 180) bpm /= 2;
    // refined: the tempo whose beat grid the kicks sit on best, close to the first guess
    let best = bpm, bestE = Infinity;
    for (let b = bpm * .97; b <= bpm * 1.03; b += .05) { const p = 60 / b; let e = 0; for (const h of hits) { const k = (h - hits[0]) / p * 2, f = k - Math.round(k); e += f * f; } if (e < bestE) { bestE = e; best = b; } }
    // a beat only when most of the kicks fall on it (or half-way between): chords that change now and then are not one
    const p = 60 / best, on = hits.filter(h => { const k = (h - hits[0]) / p * 2; return Math.abs(k - Math.round(k)) < .12; }).length;
    if (on < hits.length * .7 || hits.length < 6) return null;
    return Math.round(best * 10) / 10;
  }
  async function change(c, o = {}) {
    const [T] = findClip(c.id); if (!T) throw new Error('No such sound clip');
    let from = +o.from || 0, to = +o.to || 0, speed = +o.speed || 0;
    if (!speed) { if (!from) from = await find(c); if (!from) throw new Error('No clear beat found in that sound: give its tempo'); if (!to) to = S.bpm || 0; if (!to) throw new Error('Set the project\'s tempo first, or give the tempo to play it at'); speed = to / from; }
    if (!(speed >= .25 && speed <= 4)) throw new Error('That is more than 4 times faster or slower');
    if (Math.abs(speed - 1) < 1e-3) return { speed: 1, from, to, unchanged: true };
    const buf = await soundOfClip(c), sr = buf.sampleRate, a = Math.floor(c.in * sr), n = Math.min(buf.length - a, Math.ceil(c.len * sr));
    const chs = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i).subarray(a, a + n));
    const outLen = Math.max(1, Math.round(n / speed)), y = Align.stretch(chs, sr, t => t * speed, outLen);
    const out = new AudioBuffer({ length: outLen, numberOfChannels: y.length, sampleRate: sr }); y.forEach((z, i) => out.copyToChannel(z, i));
    const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(wavBlob(out)); });
    const sid = newId('s'), base = (S.sounds?.[c.sound]?.name || 'Sound').replace(/\.[^.]+$/, ''), name = to ? `${base} (at ${Math.round(to * 10) / 10} bpm)` : `${base} (${Math.round(speed * 100)}% speed)`;
    commit(); const h0 = hi;
    (S.sounds ||= {})[sid] = { name, dur: outLen / sr }; SND[sid] = url;
    Object.assign(c, { sound: sid, in: 0, len: r3(Math.min(outLen / sr, Math.max(1 / FPS, S.dur - c.start))) }); delete c.fix; delete c.tune; delete c.derev; delete c.spec; delete c.vk; delete c.beat; delete c.melody;
    syncAudio(true); refresh();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    return { speed: r3(speed), from: from || null, to: to || null, length: r3(outLen / sr), sound: sid };
  }
  async function open(c) {
    status('Listening for its tempo…'); const found = await find(c).catch(() => null);
    const v = await UI.prompt(`Its tempo now${found ? ' (found from its beat)' : ''} and the tempo to play it at, in beats a minute`, `${found || ''} ${S.bpm || ''}`.trim(), 'Change tempo'); if (v == null) return;
    const [f, t] = String(v).split(/[^0-9.]+/).map(Number).filter(Number.isFinite);
    try { const r = await change(c, { from: f, to: t }); status(r.unchanged ? 'It is at that tempo already' : `Now at ${r.to} bpm (was ${r.from}), ${r.length} s long, its pitch kept`); } catch (e) { status(e.message); }
  }
  (window.CLIP_MENU ||= []).push((T, c) => [{ label: 'Change tempo, pitch kept…', act: () => open(c) }]);
  LIVE.ops.change_tempo = async a => {
    const [, c] = findClip(a?.clip); if (!c) throw new Error(`No sound clip ${JSON.stringify(a?.clip)}`);
    if (a.find_only) return { ok: true, clip: c.id, bpm: await find(c) };
    const r = await change(c, { from: a.from_bpm, to: a.to_bpm, speed: a.speed }); return { ok: true, clip: c.id, ...r };
  };
  return { find, change };
})();
