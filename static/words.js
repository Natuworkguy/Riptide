// Edit by words: what is said on the timeline as text, to edit the video by editing the words, the way newer
// editors cut interviews. Every word heard (from each clip's transcript) is laid out in order, the one playing now
// lit up; click a word to go there, drag across words (or Shift-click) to pick them, and Cut these words (or Delete)
// takes them out of the video and closes the gap, sound and picture together. Take out filler words finds the ums,
// ahs and stammered repeats. With no words yet, Find the words sends each clip's sound to the speech to text set up
// on this Riptide server (RIPTIDE_TRANSCRIBER), or an agent can give them. Each cut is one step to undo.
const EditByWords = (() => {
  let open = null;
  const words = () => { try { return LIVE.ops.get_transcript({}).words || []; } catch { return []; } };
  // the clips on the timeline that have sound and no words yet: video layers by id, sound clips by id
  function untranscribed() {
    const out = [];
    for (const L of S.layers) if (L.type === 'video' && !L.hidden && !L.p.mute && S.assets[L.p.asset] && !S.assets[L.p.asset].words?.length && !out.some(o => o.key === L.p.asset)) out.push({ ref: String(L.id), key: L.p.asset, name: L.name });
    for (const T of tracks()) for (const c of T.clips) if (!S.sounds?.[c.sound]?.words?.length && !out.some(o => o.key === c.sound)) out.push({ ref: c.id, key: c.sound, name: S.sounds?.[c.sound]?.name || 'sound' });
    return out;
  }
  async function engine() { try { return !!(await (await fetch('/api/speech/status')).json()).ready; } catch { return false; } }
  async function findWords(say) {
    const todo = untranscribed(); if (!todo.length) return 0; let n = 0;
    for (const [k, c] of todo.entries()) {
      say(`Listening to ${c.name} (${k + 1} of ${todo.length})…`);
      const got = await LIVE.ops.speech_audio({ clip: c.ref }), bin = Uint8Array.from(atob(got.wav), ch => ch.charCodeAt(0));
      const r = await fetch('/api/speech/words', { method: 'POST', body: new Blob([bin], { type: 'audio/wav' }) }), j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `speech to text failed (${r.status})`);
      if (j.words?.length) { LIVE.ops.set_transcript({ clip: c.ref, words: j.words, times: 'source' }); n++; }
    }
    refresh(); return n;
  }
  function show() {
    open?.close();
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap wordswrap';
    let ws = [], a = -1, b = -1, raf = 0, lit = -1;
    const body = () => wrap.querySelector('.wordsbody'), info = () => wrap.querySelector('.wordsinfo');
    wrap.innerHTML = `<div class="modal wordsmodal"><h3>Edit by words</h3>
      <p class="formnote">Click a word to go there. Drag across words, or Shift-click, to pick them, then Cut these words.</p>
      <div class="wordsbody" tabindex="0"></div>
      <div class="wordsbar"><span class="wordsinfo"></span>
        <button class="btn" data-play>Play</button><button class="btn" data-fill>Take out filler words</button><button class="btn" data-cut disabled>Cut these words</button></div>
      <div class="mbtns"><button class="btn primary" data-close>Done</button></div></div>`;
    document.body.appendChild(wrap);
    const lo = () => Math.min(a, b), hi = () => Math.max(a, b);
    function draw() {
      ws = words(); a = b = -1; lit = -1;
      const el = body();
      if (!ws.length) {
        const todo = untranscribed();
        el.innerHTML = `<div class="wordsnone"><p>${todo.length ? `No words yet for ${todo.length === 1 ? esc(todo[0].name) : `the ${todo.length} clips with sound`}.` : 'Nothing on the timeline has sound to find words in.'}</p>
          ${todo.length ? `<button class="btn primary" data-find>Find the words</button><p class="wordsnote"></p>` : ''}</div>`;
        if (todo.length) engine().then(ok => { const n = el.querySelector('.wordsnote'); if (n && !ok) n.textContent = 'Speech to text is not set up on this Riptide server (RIPTIDE_TRANSCRIBER). An agent connected to Riptide can find the words instead.'; });
        wrap.querySelector('[data-fill]').disabled = true; info().textContent = ''; return;
      }
      wrap.querySelector('[data-fill]').disabled = false;
      // a new paragraph where nothing is said for over a second
      let h = '<p>';
      ws.forEach((w, i) => { const p = ws[i - 1]; if (p && w.t - p.end > 1.2) h += '</p><p>'; h += `<span class="wd" data-i="${i}">${esc(w.w)}</span> `; });
      el.innerHTML = h + '</p>'; mark(); info().textContent = `${ws.length} words`;
    }
    function mark() {
      body().querySelectorAll('.wd.sel').forEach(x => x.classList.remove('sel'));
      if (a >= 0) for (let i = lo(); i <= hi(); i++) body().querySelector(`.wd[data-i="${i}"]`)?.classList.add('sel');
      wrap.querySelector('[data-cut]').disabled = a < 0;
      if (a >= 0) { const s = ws[lo()].t, e = ws[hi()].end; info().textContent = `${hi() - lo() + 1} word${hi() > lo() ? 's' : ''}, ${(e - s).toFixed(1)} s`; }
      else if (ws.length) info().textContent = `${ws.length} words`;
    }
    // the word playing now, lit and kept in view
    const follow = () => {
      if (!wrap.isConnected) return;
      const i = ws.findIndex(w => time >= w.t - .02 && time < w.end + .02);
      if (i !== lit) { body().querySelector('.wd.now')?.classList.remove('now'); const el = i >= 0 ? body().querySelector(`.wd[data-i="${i}"]`) : null; el?.classList.add('now'); if (el && playing) el.scrollIntoView({ block: 'nearest' }); lit = i; }
      wrap.querySelector('[data-play]').textContent = playing ? 'Pause' : 'Play';
      raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    let dragging = false;
    body().addEventListener('pointerdown', e => {
      const w = e.target.closest('.wd'); if (!w) return; const i = +w.dataset.i;
      if (e.shiftKey && a >= 0) b = i; else { a = b = i; dragging = true; }
      time = ws[i].t; refresh(true, false); mark();
    });
    body().addEventListener('pointerover', e => { if (!dragging) return; const w = e.target.closest('.wd'); if (w) { b = +w.dataset.i; mark(); } });
    addEventListener('pointerup', () => { dragging = false; });
    const cut = () => {
      if (a < 0) return; const n = hi() - lo() + 1, at = ws[lo()].t;
      try { const r = LIVE.ops.cut_words({ from: lo(), to: hi() }); time = Math.min(at, S.dur); refresh(); status(`Cut ${n} word${n > 1 ? 's' : ''} (${r.seconds ?? ''} s)`); draw(); }
      catch (err) { status(err.message); }
    };
    const close = () => { cancelAnimationFrame(raf); wrap.remove(); removeEventListener('keydown', key, true); open = null; };
    const key = e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && a >= 0) { e.stopPropagation(); e.preventDefault(); cut(); }
      else if (e.key === ' ' && !e.target.closest('input,textarea')) { e.stopPropagation(); e.preventDefault(); togglePlay(); }
    };
    addEventListener('keydown', key, true);
    wrap.addEventListener('click', async e => {
      if (e.target === wrap) return close();
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.close !== undefined) close();
      else if (t.dataset.play !== undefined) togglePlay();
      else if (t.dataset.cut !== undefined) cut();
      else if (t.dataset.fill !== undefined) { try { const r = LIVE.ops.remove_fillers({}); refresh(); status(r.words?.length ? `Took out ${r.words.length} filler word${r.words.length > 1 ? 's' : ''}` : 'No filler words found'); draw(); } catch (err) { status(err.message); } }
      else if (t.dataset.find !== undefined) {
        t.disabled = true; const note = wrap.querySelector('.wordsnote');
        try { const n = await findWords(m => { if (note) note.textContent = m; }); if (!n && note) note.textContent = 'No words were heard.'; else draw(); }
        catch (err) { if (note) note.textContent = err.message; t.disabled = false; }
      }
    });
    draw(); body().focus();
    open = { close, draw, wrap };
    return open;
  }
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Timeline', 'Edit by words…', '', () => show());
  const bar = document.getElementById('tbar'), btn = document.createElement('button'); btn.className = 'ib'; btn.id = 'wordsBtn'; btn.innerHTML = ICON.words || ''; btn.dataset.tip = 'Edit by words: cut the video by cutting what is said';
  (bar?.querySelector('#voBtn') || bar?.querySelector('#rec'))?.after(btn); btn.addEventListener('click', () => show());
  return { show, findWords, untranscribed, get open() { return open; } };
})();
