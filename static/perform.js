// Perform: the picture alone in a window of its own, for a second screen or a projector, while you keep working in
// Riptide (a live set, a show, an installation, a talk). Perform on another screen (the palette) opens it; drag it
// to the other screen and double-click it (or press Enter) to fill that screen. It shows what the canvas shows, as it
// plays and as you change things, without handles, guides or anything else of the editor, kept to the project's shape
// with black round it. In it, or from the palette: B fades to black and back, F freezes the picture (holds it while
// you set up the next look) and lets it go, Esc leaves full screen. The pointer hides when it rests. Closing the
// window ends it. Agents use perform.
const Perform = (() => {
  let win = null, pc = null, black = false, fade = 0, frozen = false, raf = 0, lastMove = 0;
  const open_ = () => !!win && !win.closed;
  function build() {
    const d = win.document;
    d.title = 'Riptide: perform';
    d.body.innerHTML = '';
    const st = d.createElement('style');
    st.textContent = 'html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{position:absolute;left:0;top:0}body.rest{cursor:none}'
      + '.tip{position:absolute;left:16px;bottom:16px;font:12px system-ui,sans-serif;color:#8b93a1;background:rgba(0,0,0,.55);padding:8px 12px;border-radius:6px;transition:opacity .4s}body.rest .tip{opacity:0}';
    d.head.append(st);
    pc = d.createElement('canvas'); d.body.append(pc);
    const tip = d.createElement('div'); tip.className = 'tip'; tip.textContent = 'Double-click or Enter: full screen.  B: to black and back.  F: freeze.  Esc: leave full screen.'; d.body.append(tip);
    win.addEventListener('resize', size); size();
    win.addEventListener('dblclick', full);
    win.addEventListener('mousemove', () => { lastMove = performance.now(); d.body.classList.remove('rest'); });
    win.addEventListener('keydown', e => { const k = e.key.toLowerCase();
      if (k === 'enter') full(); else if (k === 'b') blackout(); else if (k === 'f') freeze(); else return; e.preventDefault(); });
    win.addEventListener('beforeunload', () => { win = null; pc = null; status('The perform window is closed'); });
    lastMove = performance.now(); render();
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function full() { if (!open_()) return; const d = win.document; if (d.fullscreenElement) d.exitFullscreen?.().catch(() => {}); else d.documentElement.requestFullscreen?.().catch(() => {}); }
  // the window's canvas at the window's own pixels; the picture fitted inside it
  function size() { if (!open_() || !pc) return; const dpr = win.devicePixelRatio || 1; pc.width = Math.round(win.innerWidth * dpr); pc.height = Math.round(win.innerHeight * dpr); pc.style.width = win.innerWidth + 'px'; pc.style.height = win.innerHeight + 'px'; if (frozen) { frozen = false; held = null; } render(); }
  function paint() {
    if (!open_() || !pc || frozen) return;
    const g = pc.getContext('2d'), W = pc.width, H = pc.height, k = Math.min(W / S.w, H / S.h), w = S.w * k, h = S.h * k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, S.w, S.h, (W - w) / 2, (H - h) / 2, w, h);
    if (fade > 0) { g.fillStyle = `rgba(0,0,0,${fade})`; g.fillRect(0, 0, W, H); }
  }
  // the fade to black runs on its own; the pointer is hidden after two still seconds
  function loop() {
    raf = 0; if (!open_()) return;
    const want = black ? 1 : 0; if (fade !== want) { fade = Math.max(0, Math.min(1, fade + (want ? 1 : -1) / 18)); frozen ? paintFade() : paint(); }
    if (performance.now() - lastMove > 2000) win.document.body.classList.add('rest');
    raf = requestAnimationFrame(loop);
  }
  // while frozen, only the black moves over the held picture
  let held = null;
  function paintFade() { if (!pc) return; const g = pc.getContext('2d'); if (held) g.putImageData(held, 0, 0); if (fade > 0) { g.fillStyle = `rgba(0,0,0,${fade})`; g.fillRect(0, 0, pc.width, pc.height); } }
  function blackout(on = !black) { black = !!on; if (!raf && open_()) raf = requestAnimationFrame(loop); status(black ? 'Perform: fading to black' : 'Perform: back from black'); return black; }
  function freeze(on = !frozen) {
    if (!open_()) { frozen = false; return false; }
    if (on && !frozen) { paint(); held = pc.getContext('2d').getImageData(0, 0, pc.width, pc.height); frozen = true; }
    else if (!on && frozen) { frozen = false; held = null; paint(); }
    status(frozen ? 'Perform: the picture is held' : 'Perform: live again'); return frozen;
  }
  function open() {
    if (open_()) { win.focus(); return true; }
    const w = window.open('', 'riptide-perform', 'popup=yes,width=960,height=560');
    if (!w) { status('The browser kept the perform window from opening: allow pop-ups for Riptide'); return false; }
    win = w; black = false; fade = 0; frozen = false; held = null; build(); status('Perform: drag the window to the other screen and double-click it to fill that screen'); return true;
  }
  function close() { if (open_()) win.close(); win = null; pc = null; }
  // the clean picture, copied the moment it is drawn, before the editor draws its handles over it
  const drawn = renderScene;
  // eslint-disable-next-line no-global-assign
  renderScene = function (c, ...rest) { const r = drawn.call(this, c, ...rest); if (c === ctx && open_()) paint(); return r; };
  const addCmd = (label, run_) => COMMANDS.push({ group: 'View', label, keys: [], run: run_ });
  addCmd('Perform on another screen (the picture alone, for a projector)', () => open());
  addCmd('Perform: fade to black and back', () => open_() ? blackout() : status('Open the perform window first'));
  addCmd('Perform: freeze the picture and let it go', () => open_() ? freeze() : status('Open the perform window first'));
  Object.assign(LIVE.ops, {
    // OPEN true opens the window (the browser may want it opened from the palette), false closes it; BLACKOUT and
    // FREEZE set those
    perform: a => {
      if (a.open === false) { close(); return { ok: true, message: 'The perform window is closed' }; }
      if (a.open && !open()) throw new Error('The browser kept the window from opening: open it with Perform on another screen in the palette');
      if (!open_()) throw new Error('The perform window is not open: open it with Perform on another screen in the palette');
      if (a.blackout != null) blackout(!!a.blackout); if (a.freeze != null) freeze(!!a.freeze);
      return { ok: true, message: `Performing${black ? ', faded to black' : ''}${frozen ? ', the picture held' : ''}`, size: [win.innerWidth, win.innerHeight] };
    },
  });
  return { open, close, blackout, freeze, get window() { return open_() ? win : null; }, get canvas() { return pc; } };
})();
