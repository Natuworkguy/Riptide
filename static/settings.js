// Settings: Riptide's choices in one window. The bar's Settings button opens it, or ⌘, (in the Mac app also the Riptide
// menu, Settings…). Each choice is saved as soon as it changes and lasts on this computer: the size new projects start
// at, how much the interface moves, where 3D worlds are drawn, the voices people speak in, and how Riptide updates itself.
const Settings = (() => {
  const html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private window */ } };
  const upd = (path, body) => fetch('/api/update/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
    .then(r => r.ok ? r.json() : Promise.reject(new Error('no updater')));
  const SIZES = [['1920x1080', 'Wide 1920×1080'], ['1080x1920', 'Tall 1080×1920'], ['1080x1080', 'Square 1080×1080'], ['1080x1350', 'Portrait 1080×1350']];

  // Motion: menus, windows and panels move a little (style.css), unless this computer asks for less motion or it is set to Calm.
  // index.html sets the class before the page draws; this keeps it in step with the setting and the computer.
  const motionPref = () => { try { return localStorage.getItem('riptide.motion') || 'auto'; } catch { return 'auto'; } };
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  const applyMotion = () => { const m = motionPref(); document.documentElement.classList.toggle('calm', m === 'calm' || (m === 'auto' && less.matches)); };
  less.addEventListener?.('change', applyMotion); applyMotion();

  let wrap = null;
  function open() {
    if (wrap?.isConnected) return wrap.querySelector('button')?.focus();
    const w = wrap = document.createElement('div'); w.className = 'modal-wrap prefs-wrap';
    let info = null;   // what the updater says: version, branch, its settings; null while it answers or with no server
    const draw = () => {
      const d = defaultSize(), size = `${d.w}x${d.h}`, mine = SIZES.some(([v]) => v === size);
      const mode = Remote.mode, voices = Voices.ready;
      const here = info ? `Riptide ${html(info.version)} · ${info.branch === 'dev' ? 'dev build' : 'release'}` : 'Riptide';
      w.innerHTML = `<div class="modal prefs"><h3>Settings</h3>
        <section><h4>General</h4><div class="form">
          <div class="ff"><label>New projects</label><div class="seg" data-g="size">${SIZES.map(([v, l]) => `<button data-v="${v}" class="${v === size ? 'on' : ''}">${l}</button>`).join('')}
            ${mine ? '' : `<button data-v="${size}" class="on">${d.w}×${d.h}</button>`}</div></div>
          <div class="ff"><label>Motion</label><div class="seg" data-g="motion">${[['auto', 'Like this computer'], ['full', 'Smooth'], ['calm', 'Calm']]
            .map(([v, l]) => `<button data-v="${v}" class="${v === motionPref() ? 'on' : ''}">${l}</button>`).join('')}</div></div>
          <div class="ff"><label>Learning</label><div class="prow"><button class="btn" data-go="tutorial">Show the tutorial</button><button class="btn" data-go="keys">Keyboard shortcuts</button></div></div>
        </div></section>
        <section><h4>Sound</h4><div class="form">
          <div class="ff"><label>Voices</label><div class="prow"><span class="pnote">${voices ? 'Downloaded. People say their lines out loud.' : 'Not downloaded yet.'}</span><button class="btn" data-go="voices">Voices…</button></div></div>
          <div class="ff"><label></label><div class="prow"><button class="btn" data-go="sayAll" ${voices ? '' : 'disabled'}>Say every line again</button></div></div>
        </div></section>
        <section><h4>3D</h4><div class="form">
          <div class="ff"><label>Draw worlds</label><div class="seg" data-g="remote">${[['auto', 'Best for this computer'], ['off', 'On this computer'], ['on', 'On Riptide\'s server']]
            .map(([v, l]) => `<button data-v="${v}" class="${v === mode ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        </div><p class="formnote">The server draws big worlds that would slow this window down. Best for this computer picks for you.</p></section>
        <section><h4>Updates</h4><div class="form">
          ${info ? `<div class="ff"><label>Dev builds</label><button class="check ${info.settings?.dev ? 'on' : ''}" data-u="dev"><i></i>Follow the dev branch</button></div>
          <div class="ff"><label>Opening</label><button class="check ${info.settings?.check ? 'on' : ''}" data-u="check"><i></i>Look for updates once a day</button></div>` : ''}
          <div class="ff"><label>Version</label><div class="prow"><span class="pnote">${here}</span><button class="btn" data-go="updates">Check for Updates…</button></div></div>
        </div></section>
        <div class="mbtns"><button class="btn primary" data-c>Done</button></div></div>`;
    };
    const close = () => { w.remove(); removeEventListener('keydown', key, true); };
    const key = e => { if (!w.isConnected) return removeEventListener('keydown', key, true);
      if (e.key === 'Escape' && !document.querySelector('.modal-w:not(.prefs-w), .menu.pop')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    // another window opens in this one's place
    const then = run => { close(); run(); };
    w.addEventListener('click', e => {
      const b = e.target.closest('button'); if (e.target === w) return close(); if (!b || b.disabled) return;
      if (b.dataset.c !== undefined) return close();
      const g = b.closest('[data-g]')?.dataset.g;
      if (g === 'size') { store('riptide.defaultSize', b.dataset.v === '1080x1080' ? null : b.dataset.v); status(`New projects start at ${b.textContent.replace(/^\D+/, '')}`); return draw(); }
      if (g === 'remote') { Remote.set(b.dataset.v); return draw(); }
      if (g === 'motion') { store('riptide.motion', b.dataset.v === 'auto' ? null : b.dataset.v); applyMotion(); status(b.dataset.v === 'calm' ? 'Calm: menus, windows and panels no longer move' : b.dataset.v === 'full' ? 'Menus, windows and panels move smoothly' : 'Motion follows this computer'); return draw(); }
      if (b.dataset.u && info) { const s = info.settings ||= {}; s[b.dataset.u] = !s[b.dataset.u]; upd('settings', { [b.dataset.u]: s[b.dataset.u] }).catch(() => {}); return draw(); }
      const go = b.dataset.go;
      if (go === 'tutorial') return then(() => Tutorial.resume());
      if (go === 'keys') return then(() => cheatSheet());
      if (go === 'voices') return then(() => Voices.open());
      if (go === 'updates') return then(() => Updates.open());
      if (go === 'sayAll') return run('Say every line again');
    });
    draw(); document.body.appendChild(w); addEventListener('keydown', key, true);
    upd('info').then(i => { info = i; if (w.isConnected) draw(); }).catch(() => {});
    Voices.look?.().then(() => { if (w.isConnected) draw(); }).catch(() => {});
  }
  // a command by the start of its label, as the palette lists it
  function run(label) { const c = COMMANDS.find(c => c.label.startsWith(label)); if (c?.run) c.run(); }

  COMMANDS.push({ group: 'File', label: 'Settings…', keys: ['mod+,'], run: () => open() }); BINDINGS.set('mod+,', COMMANDS[COMMANDS.length - 1]);
  document.getElementById('prefsBtn')?.addEventListener('click', () => open());
  return { open, run, applyMotion };
})();
