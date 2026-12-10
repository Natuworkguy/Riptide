// Voices: the people and characters in the 3D worlds say their lines out loud, in a Phonon voice made on this
// computer by Riptide's server (voices.py). The voices download once, from the Voices window (Sound, Voices, or the
// person's "Speaks in" menu), and then work offline.
//
// A person speaks when they have a voice: P.speaker for all their lines, or a line's own "voice" ("none" keeps that
// line silent). Their lines are said on an audio track of their own (T.said = {layer, who}), one clip a line, placed
// so the words start when the line does. Their mouth follows that track (P.voice), and each line's pace is set from
// how long the voice takes to say it, so the mouth shapes keep time with the words. When a line, its time or its voice
// changes, it is said again; a line said before comes from what the server kept.
const Voices = (() => {
  const html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const post = (path, body) => fetch('/api/voices/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const MB = n => (n / 1e6).toFixed(n < 10e6 ? 1 : 0);
  let info = null;            // the server's last word on the voices: {ready, busy, step, error, done, total, voices, size}
  let none = false;           // no voices API here (a plain file server)

  async function look() {
    try { const r = await fetch('/api/voices/status'); if (!r.ok) throw 0; info = await r.json(); none = false; }
    catch { none = true; info = null; }
    return info;
  }
  const ready = () => !!info?.ready;
  const names = () => info?.ready ? info.voices || [] : [];
  const nice = v => v === 'default' ? 'The model\'s own' : v;

  // ----- who speaks, and what -----
  const speaks = P => (P.type === 'person' || P.type === 'toon') && P.say != null;
  const linesOf = P => typeof P.say === 'string' ? (P.say.trim() ? [{ t: +P.sayAt || 0, text: P.say, voice: P.speaker, one: true }] : [])
    : Array.isArray(P.say) ? P.say.filter(l => l && l.text).map(l => ({ ...l, line: l, voice: l.voice === 'none' ? '' : l.voice || P.speaker })) : [];
  const voiced = P => speaks(P) && linesOf(P).some(l => l.voice);
  const who = P => P.name || (P.type === 'toon' ? 'Character' : 'Person');
  const keyOf = (l, voice) => JSON.stringify([voice, String(l.text).trim(), Math.round((+l.t || 0) * 1000)]);
  const trackOf = (L, P) => (S.audioTracks || []).find(T => T.said && T.said.layer === L.id && T.said.who === P.id);
  // timeline time at which a world reaches world time W (its speed can be keyed, so search)
  function toTimeline(L, W) {
    const wt = t => World.worldTime(L, t);
    if (wt(S.dur) < W) return null;
    let lo = 0, hi = S.dur; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (wt(m) < W) lo = m; else hi = m; }
    return hi;
  }
  function people(only) {
    const out = [];
    const walk = (L, list) => { for (const P of list || []) { if (P.type === 'person' || P.type === 'toon') out.push([L, P]); walk(L, P.children); } };
    for (const L of S.layers) if (L.type === 'world' && (!only || L === only)) walk(L, L.p.objects);
    return out;
  }

  // ----- a line said -----
  const SAID = new Map();     // voice and text -> {src, dur, from, to}: where the words start and end in the sound
  function said(text, voice) {
    const k = JSON.stringify([voice, text]);
    if (!SAID.has(k)) SAID.set(k, (async () => {
      const r = await post('say', { text, voice });
      if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || 'The voice did not answer'); }
      const blob = await r.blob(), src = await readURL(blob);
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      let buf; try { buf = await ac.decodeAudioData(await blob.arrayBuffer()); } finally { ac.close(); }
      // the words: from the first 10 ms that is loud to the last
      const d = buf.getChannelData(0), sr = buf.sampleRate, w = Math.max(1, Math.round(sr / 100)), rms = [];
      for (let i = 0; i < d.length; i += w) { let s = 0; const e = Math.min(d.length, i + w); for (let j = i; j < e; j++) s += d[j] * d[j]; rms.push(Math.sqrt(s / (e - i))); }
      const peak = Math.max(...rms, 0), gate = Math.max(.008, peak * .06);
      const a = rms.findIndex(v => v > gate), b = rms.length - 1 - [...rms].reverse().findIndex(v => v > gate);
      return { src, dur: buf.duration, from: a < 0 ? 0 : a / 100, to: a < 0 ? buf.duration : Math.min(buf.duration, (b + 1) / 100) };
    })().catch(e => { SAID.delete(k); throw e; }));
    return SAID.get(k);
  }
  // the pace (letters a second) at which the mouth shapes of TEXT take SECONDS, as actors.js times them: a letter,
  // digit or space takes 1/pace, anything else a quarter of a second
  function paceFor(text, seconds) {
    let n = 0, other = 0; for (const ch of String(text).toLowerCase()) if (/[a-z0-9 ]/.test(ch)) n++; else other++;
    const left = seconds - other * .25;
    return Math.round(Math.max(4, Math.min(30, left > .05 ? n / left : 30)) * 100) / 100;
  }

  // ----- a person's lines on their track -----
  const busy = new Map();     // person -> the job saying their lines
  let jobs = Promise.resolve();
  function speak(L, P, quiet = false) {
    const job = (busy.get(P) || Promise.resolve()).then(() => sayAll(L, P, quiet));
    busy.set(P, job.catch(() => {})); jobs = Promise.all([jobs, job.catch(() => {})]);
    return job;
  }
  function dropTrack(L, P) {
    const T = trackOf(L, P); if (!T) return false;
    T.clips = T.clips.filter(c => !c.said);
    if (!T.clips.length) S.audioTracks = S.audioTracks.filter(x => x !== T);
    if (P.voice === T.id) delete P.voice;
    return true;
  }
  async function sayAll(L, P, quiet) {
    if (!S.layers.includes(L)) return 0;
    const lines = linesOf(P).filter(l => l.voice);
    if (!lines.length) { if (dropTrack(L, P)) { syncAudio(true); refresh(); } return 0; }
    if (!ready()) await look();
    if (!ready()) { if (!quiet) status(`${who(P)} has a voice, but the voices are not downloaded yet: Sound, Voices`); return 0; }
    const got = [];
    for (const l of lines) {
      const text = String(l.text).replace(/\s+/g, ' ').trim();
      try { got.push([l, await said(text, l.voice)]); }
      catch (e) { status(`${who(P)} could not say "${text.slice(0, 40)}": ${e.message}`); return 0; }
    }
    if (!S.layers.includes(L)) return 0;
    let T = trackOf(L, P);
    if (!T) { T = { id: newId('t'), name: `${who(P)}'s voice`, muted: false, volume: 1, clips: [], said: { layer: L.id, who: P.id } }; (S.audioTracks ||= []).push(T); }
    T.clips = T.clips.filter(c => !c.said);
    let n = 0;
    for (const [l, a] of got) {
      const at = toTimeline(L, +l.t || 0); if (at == null || at < lin(L) - 1e-3 || at > lout(L)) continue;
      // the words start when the line does: the sound starts a little before, by the quiet it begins with
      let start = at - a.from, from = 0; if (start < 0) { from = -start; start = 0; }
      const len = Math.min(a.dur - from, S.dur - start); if (len < 1 / FPS) continue;
      const sid = newId('s'); (S.sounds ||= {})[sid] = { name: `${who(P)}: ${String(l.text).slice(0, 32)}`, dur: a.dur }; SND[sid] = a.src;
      T.clips.push({ id: newId('c'), sound: sid, start, in: from, len, fadeIn: 0, fadeOut: 0, said: keyOf(l, l.voice) });
      const pace = paceFor(l.text, Math.max(.2, a.to - a.from));
      if (l.one) P.sayRate = pace; else l.line.rate = pace;
      n++;
    }
    T.name = `${who(P)}'s voice`; P.voice = T.id;
    syncAudio(true); refresh(); SceneEd.redraw?.();
    if (!quiet) status(n ? `${who(P)} says ${n} line${n > 1 ? 's' : ''} out loud, on the track ${T.name}` : `${who(P)}'s lines fall outside the timeline`);
    return n;
  }
  // every person whose lines changed since they were said, said again (or one world's, or one person)
  function stale(L, P) {
    const lines = linesOf(P).filter(l => l.voice), T = trackOf(L, P);
    if (!lines.length) return !!T?.clips.some(c => c.said);
    const have = (T?.clips || []).filter(c => c.said).map(c => c.said).sort().join('\n');
    return have !== lines.map(l => keyOf(l, l.voice)).sort().join('\n') || P.voice !== T?.id;
  }
  async function sync(only = null, quiet = true) {
    let n = 0;
    for (const [L, P] of people(only)) if (stale(L, P)) n += await speak(L, P, quiet) || 0;
    return n;
  }
  let soon = 0;
  const later = () => { clearTimeout(soon); soon = setTimeout(() => sync(SceneEd.layer || null, false), 700); };

  // ----- the window -----
  let hearing = null;
  async function open() {
    await look();
    if (none) return UI.alert('Voices', 'The voices run on Riptide\'s own server. Open Riptide with the riptide command or its app, then look again.');
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap'; let timer = 0;
    const draw = () => {
      const i = info || {}, pct = i.total ? Math.min(100, i.done / i.total * 100) : 0;
      const state = i.busy ? `<p class="updmsg">${html(i.step || 'Starting')}…</p><div class="vbar"><i style="width:${pct.toFixed(1)}%"></i></div>
          <p class="formnote vnum">${i.total ? `${MB(i.done)} of ${MB(i.total)} MB` : 'Getting ready'}</p>`
        : i.ready ? `<p class="updmsg">${i.voices.length} voices are ready, ${MB(i.size)} MB on this computer.</p>
          <div class="vlist">${i.voices.map(v => `<button class="vchip" data-hear="${html(v)}" title="Hear ${html(nice(v))}"><span>${html(nice(v))}</span><i>▶</i></button>`).join('')}</div>`
        : `<p class="updmsg">${i.error ? html(i.error) : 'Not downloaded yet.'}</p>`;
      wrap.innerHTML = `<div class="modal upd voices"><h3>Voices</h3>
        <p class="formnote">People and characters in your 3D worlds can say their lines out loud, in ${html(i.model || 'Phonon')} voices made on this computer. They download once, about 80 MB, then work with no connection.</p>
        <div class="updstate">${state}</div>
        <p class="formnote vhow">Pick a voice under <b>Speaks in</b> on a person or character in the scene editor. Their mouth follows what they say.</p>
        <div class="mbtns">${i.ready ? '<button class="btn" data-remove>Remove</button>' : ''}<button class="btn" data-c>Close</button>
        ${i.ready ? '' : `<button class="btn primary" data-get ${i.busy ? 'disabled' : ''}>${i.error ? 'Try again' : 'Download'}</button>`}</div></div>`;
    };
    const poll = async () => { await look(); draw(); if (info?.busy) timer = setTimeout(poll, 400); else if (info?.ready) { status(`${info.voices.length} voices ready`); SceneEd.refreshUI?.(); sync(null, false); } };
    const close = () => { clearTimeout(timer); hearing?.pause(); wrap.remove(); };
    wrap.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (e.target === wrap) return close(); if (!b || b.disabled) return;
      if (b.dataset.c !== undefined) close();
      else if (b.dataset.get !== undefined) { try { info = await (await post('download')).json(); } catch { info = { ...info, error: 'Riptide\'s server did not answer.' }; } draw(); poll(); }
      else if (b.dataset.remove !== undefined) {
        wrap.remove();  // one dialog at a time: this one comes back after
        const ok = await UI.dialog({ title: 'Remove the voices?', body: 'People who speak keep the lines they have said, in your projects. New or changed lines wait until the voices are downloaded again.', ok: 'Remove' });
        document.body.appendChild(wrap); if (!ok) return;
        try { const r = await post('remove'); info = await r.json(); if (!r.ok) throw new Error(info.error); } catch (err) { status(err.message || 'Could not remove the voices'); await look(); }
        SAID.clear(); draw(); SceneEd.refreshUI?.();
      } else if (b.dataset.hear !== undefined) {
        const v = b.dataset.hear; b.classList.add('on');
        try { const a = await said(`Hi, I'm ${v === 'default' ? 'the default voice' : v}. This is how I sound in Riptide.`, v); hearing?.pause(); hearing = new Audio(a.src); hearing.play().catch(() => {}); }
        catch (err) { status(err.message); }
        b.classList.remove('on');
      }
    });
    document.body.appendChild(wrap); draw(); if (info?.busy) poll();
  }

  // ----- in the scene editor: "Speaks in", for the person and for each of their lines -----
  const pick = (attr, cur, first) => `<select ${attr}>${[...first, ...names().map(v => [v, nice(v)]), ...(ready() ? [] : [['__get', 'Get voices…']])]
    .map(([v, l]) => `<option value="${html(v)}"${cur === v ? ' selected' : ''}>${html(l)}</option>`).join('')}${cur && !names().includes(cur) && cur !== 'none' ? `<option value="${html(cur)}" selected>${html(cur)}</option>` : ''}</select>`;
  SceneEd.extras.push({
    inspector(P) {
      if (P.type !== 'toon' && !(P.type === 'person' && (Actors.isPhoto?.(P.body) || P.say != null))) return '';
      const lines = Array.isArray(P.say) ? P.say.filter(l => l && l.text) : [];
      return `<div class="hd">Speaking</div><label class="f"><span>Speaks in</span>${pick('data-voices="speaker"', P.speaker || '', [['', 'No voice (lip sync)']])}</label>
        ${lines.map((l, i) => `<label class="f wide vline"><span>${(+l.t || 0).toFixed(1)} s · “${html(String(l.text).slice(0, 40))}${String(l.text).length > 40 ? '…' : ''}”</span>${pick(`data-voices-line="${P.say.indexOf(l)}"`, l.voice || '', [['', 'Their voice'], ['none', 'Silent']])}</label>`).join('')}
        <p class="note">${ready() ? 'Their lines are said out loud on a track of their own, and their mouth follows it.' : 'Voices say the lines out loud. They download once, then work offline. <button class="tb small" data-voices-open>Get voices</button>'}</p>`;
    },
    input(i, P) {
      const k = i.dataset.voices, line = i.dataset.voicesLine; if (k == null && line == null) return false;
      if (i.value === '__get') { open(); return true; }
      if (k === 'speaker') { if (i.value) P.speaker = i.value; else delete P.speaker; }
      else { const l = P.say?.[+line]; if (!l) return true; if (i.value) l.voice = i.value; else delete l.voice; }
      const L = SceneEd.layer; if (L) speak(L, P);
      return true;
    },
    click(b) { if (b.dataset.voicesOpen === undefined) return false; open(); return true; },
  });
  // a line, its time or who says it changed in the scene editor: said again shortly after
  document.addEventListener('change', e => { if (e.target.closest?.('.sced .insp') && /^(say|sayAt|name)$/.test(e.target.dataset?.k || '')) later(); });

  addCmd('Sound', 'Voices (say people\'s lines out loud)…', '', () => open());
  addCmd('Sound', 'Say every line again', '', async () => { const n = await sync(null, false); if (!n) status(ready() ? 'Every line is already said' : 'The voices are not downloaded yet: Sound, Voices'); });
  function addCmd(group, label, keys, run) { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); }

  // for agents: what the voices are, and a person's lines said in one
  Object.assign(LIVE.ops, {
    list_voices: async () => { await look(); if (none) throw new Error('the voices need Riptide\'s own server'); return { ready: ready(), downloading: !!info.busy, voices: names(), model: info.model,
      note: ready() ? 'Set a person\'s or toon\'s "speaker" to one of these (or a line\'s "voice"; "none" keeps a line silent), then speak_lines.' : 'Not downloaded yet. The user downloads them from Sound, Voices in the editor (about 80 MB, once).' }; },
    speak_lines: async a => {
      const L = a.layer != null ? S.layers.find(x => x.id === +a.layer || x.name === a.layer) : (SceneEd.layer || S.layers.find(x => x.type === 'world'));
      if (!L || L.type !== 'world') throw new Error(a.layer != null ? `no 3D world layer ${JSON.stringify(a.layer)}` : 'there is no 3D world layer');
      const list = people(L).filter(([, P]) => a.person == null || P.id === a.person || P.name === a.person);
      if (!list.length) throw new Error(a.person != null ? `no person or toon ${JSON.stringify(a.person)} in ${L.name}` : `nobody in ${L.name}`);
      await look(); if (!ready()) throw new Error('the voices are not downloaded yet: the user downloads them from Sound, Voices in the editor (about 80 MB, once)');
      if (a.voice !== undefined) { const v = a.voice || ''; if (v && !names().includes(v)) throw new Error(`no voice ${JSON.stringify(v)}. Voices: ${names().join(', ')}`);
        for (const [, P] of list) if (v) P.speaker = v; else delete P.speaker; }
      const out = [];
      for (const [, P] of list) { const n = await speak(L, P, true); if (n || linesOf(P).some(l => l.voice)) out.push({ person: P.id, name: who(P), lines: n, voice: P.speaker || null, track: trackOf(L, P)?.name || null }); }
      refresh(); status(`Agent: ${out.reduce((s, o) => s + o.lines, 0)} lines said out loud`);
      return { ok: true, said: out };
    },
  });

  setTimeout(look, 1500);
  return { open, look, sync, speak, idle: () => jobs, get ready() { return ready(); }, get voices() { return names(); }, paceFor };
})();
