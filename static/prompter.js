// A script to read from while recording (a teleprompter): Show the script (the palette, or the script button in the
// timeline bar) opens a panel over the canvas with the words to say. It scrolls by itself, at the speed you read
// (words a minute), as soon as a voice-over or a camera or screen recording starts after its count, and stops when the
// recording does; or play and pause it by hand. The line to read now sits in a band, big type, with Mirror for
// prompter glass. The script is kept with the project. Agents use script_prompter.
const Prompter = (() => {
  let panel = null, raf = 0, pos = 0, last = 0, going = false, byHand = false;
  const S0 = () => (S.prompter ||= { text: '', wpm: 140, size: 34, mirror: false });
  const words = t => (String(t).match(/\S+/g) || []).length;
  function open() {
    if (panel) return panel.querySelector('textarea')?.focus();
    const P = S0(); panel = document.createElement('div'); panel.className = 'prompter';
    panel.innerHTML = `<div class="pr-top"><b>Script</b><span class="pr-gap"></span><button class="tb small" data-a="play" title="Scroll it by hand (it scrolls by itself while you record)">Play</button><button class="tb small" data-a="back" title="Back to the start">Start</button><button class="tb small" data-a="edit" title="Write or change the words">Edit</button><button class="tb small" data-a="close" title="Close the script">Close</button></div>
      <div class="pr-view"><div class="pr-band"></div><div class="pr-words"></div></div>
      <textarea class="pr-edit" hidden placeholder="The words to say, as you will say them"></textarea>
      <div class="pr-bot"><label>Speed <input type="range" min="60" max="260" step="5" data-k="wpm"><span data-v="wpm"></span></label><label>Size <input type="range" min="18" max="72" step="1" data-k="size"><span data-v="size"></span></label><button class="tb small" data-a="mirror" title="Flip the words, for prompter glass">Mirror</button></div>`;
    document.body.appendChild(panel);
    const ta = panel.querySelector('textarea'); ta.value = P.text;
    if (!P.text.trim()) edit(true); show();
    panel.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'close') return close(); if (a === 'edit') return edit(panel.querySelector('.pr-edit').hidden); if (a === 'back') { pos = 0; place(); return; }
      if (a === 'mirror') { P.mirror = !P.mirror; show(); return; } if (a === 'play') { byHand = !byHand; going = byHand; last = performance.now(); show(); } });
    panel.addEventListener('input', e => { const k = e.target.dataset.k; if (k) { P[k] = +e.target.value; show(); } else if (e.target === ta) { P.text = ta.value; } });
    panel.addEventListener('keydown', e => e.stopPropagation());
    last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }
  function close() { if (!panel) return; if (!panel.querySelector('.pr-edit').hidden) { S0().text = panel.querySelector('textarea').value; commit?.(); } panel.remove(); panel = null; cancelAnimationFrame(raf); going = byHand = false; }
  function edit(on) { const P = S0(), ta = panel.querySelector('textarea'), v = panel.querySelector('.pr-view');
    if (!on) { P.text = ta.value; commit?.(); } ta.hidden = !on; v.hidden = on; panel.querySelector('[data-a="edit"]').textContent = on ? 'Done' : 'Edit'; if (on) ta.focus(); else { pos = 0; show(); } }
  function show() {
    if (!panel) return; const P = S0(), w = panel.querySelector('.pr-words');
    w.textContent = P.text; w.style.fontSize = P.size + 'px'; w.style.transform = P.mirror ? 'scaleX(-1)' : ''; panel.querySelector('.pr-band').style.fontSize = P.size + 'px';
    for (const k of ['wpm', 'size']) { const i = panel.querySelector(`[data-k="${k}"]`); if (i && document.activeElement !== i) i.value = P[k]; panel.querySelector(`[data-v="${k}"]`).textContent = k === 'wpm' ? `${P.wpm} words a minute` : `${P.size} px`; }
    panel.querySelector('[data-a="mirror"]').classList.toggle('on', !!P.mirror); panel.querySelector('[data-a="play"]').textContent = byHand ? 'Pause' : 'Play'; place();
  }
  // how far down the words are: the share of the words read so far, at the reading speed
  function place() { if (!panel) return; const w = panel.querySelector('.pr-words'), v = panel.querySelector('.pr-view'), H = Math.max(1, w.scrollHeight - v.clientHeight * .3);
    w.style.top = `${Math.round(v.clientHeight * .3 - Math.min(1, pos) * H)}px`; }
  const recording = () => (typeof VoiceOver !== 'undefined' && VoiceOver.state === 'recording') || (typeof Capture !== 'undefined' && Capture.state === 'recording');
  let was = false;
  function tick(now) {
    if (!panel) return; const P = S0(), dt = Math.min(.25, (now - last) / 1000); last = now;
    const rec = recording(); if (rec && !was) { pos = 0; going = true; } if (!rec && was && !byHand) going = false; was = rec;
    if (going) { const n = Math.max(1, words(P.text)); pos = Math.min(1, pos + dt * (P.wpm / 60) / n); place(); if (pos >= 1 && byHand) { byHand = false; going = false; show(); } }
    raf = requestAnimationFrame(tick);
  }
  COMMANDS.push({ group: 'Timeline', label: 'Show the script (a teleprompter for recording)', keys: [], run: () => open() });
  { const bar = document.getElementById('tbar'), b = document.createElement('button'); b.className = 'ib'; b.id = 'prBtn'; b.dataset.tip = 'Show the script to read from while recording';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 4h14v16H5z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>';
    b.addEventListener('click', () => panel ? close() : open()); (bar?.querySelector('#voBtn') || bar?.querySelector('#rec'))?.after(b); }
  LIVE.ops.script_prompter = a => {
    const P = S0(); if (a.text != null) P.text = String(a.text); if (a.words_a_minute != null) P.wpm = Math.max(60, Math.min(260, +a.words_a_minute || 140));
    if (a.size != null) P.size = Math.max(18, Math.min(72, +a.size || 34)); if (a.mirror != null) P.mirror = !!a.mirror;
    if (a.show === true) open(); else if (a.show === false) close(); else show(); commit?.();
    const n = words(P.text); return { ok: true, words: n, minutes_to_read: +(n / P.wpm).toFixed(2), showing: !!panel };
  };
  return { open, close, get position() { return pos; }, get scrolling() { return going; } };
})();
