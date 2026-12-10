// Updates: a newer Riptide, from the releases or from the dev branch, found and installed by the server (updater.py).
// Help, Check for updates opens the window. Dev builds starts ticked for an install made from dev. Riptide looks once a
// day when it opens (unless that is turned off there), and puts a dot on Help when an update is ready.
const Updates = (() => {
  const api = (path, body) => fetch('/api/update/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
    .then(r => r.ok ? r.json() : Promise.reject(new Error('no updater')));
  const DAY = 864e5, KEY = 'riptide.updates.checked';
  const short = c => (c || '').slice(0, 7);
  const html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // the Mac app has Help in the Mac's menu bar, and Check for updates in the Riptide menu, which it retitles
  const inMacApp = () => document.documentElement.classList.contains('mac-app');
  const dot = on => { document.getElementById('help')?.classList.toggle('dot', !!on); window.webkit?.messageHandlers?.riptideMenu?.postMessage({ update: !!on }); };
  const where = () => inMacApp() ? 'the Riptide menu, Check for Updates' : 'Help, Check for updates';

  // once a day, when Riptide opens: a quiet look, and a dot on Help when there is something new
  async function auto() {
    try {
      const i = await api('info'); if (!i.settings.check || !i.installed) return;
      if (Date.now() - (+localStorage.getItem(KEY) || 0) < DAY) return;
      localStorage.setItem(KEY, String(Date.now()));
      const c = await api('check');
      if (c.available && !c.switch) { dot(true); status(c.want === 'dev' ? `New changes on Riptide's dev branch: ${where()}` : `Riptide ${c.latest} is out: ${where()}`); }
    } catch { /* no updater here (a plain file server), or no connection: nothing to say */ }
  }

  function what(c) {
    if (c.error) return `<p class="updmsg">${html(c.error)}</p>`;
    if (!c.available) return `<p class="updmsg">Riptide is up to date.</p>`;
    if (c.switch) return `<p class="updmsg">${c.want === 'dev' ? 'Updating switches Riptide to the dev builds: every change, as soon as it lands on the dev branch.'
      : `Updating switches Riptide to the releases${c.latest ? ` (${html(c.latest)})` : ''}. The dev changes since the last release go away until they are released.`}</p>`;
    if (c.want === 'dev') {
      const n = c.behind > 0 ? `${c.behind} new change${c.behind > 1 ? 's' : ''} on the dev branch` : 'New changes on the dev branch';
      return `<p class="updmsg">${n}${c.commits.length ? ':' : '.'}</p>${c.commits.length ? `<ul class="updlist">${c.commits.map(m => `<li>${html(m)}</li>`).join('')}</ul>` : ''}`;
    }
    return `<p class="updmsg">Riptide ${html(c.latest)} is out. You have ${html(c.version)}.</p>`;
  }

  async function open() {
    let info;
    try { info = await api('info'); } catch {
      return UI.alert('Updates', 'Updates come through Riptide\'s own server. Open Riptide with the riptide command or its app, then look again.');
    }
    const s = { ...info.settings }; let c = null, busy = false, note = '';
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    const draw = () => {
      const here = `Riptide ${html(info.version)} · ${info.branch === 'dev' ? 'dev build' : 'release'}${info.commit ? ' · ' + short(info.commit) : ''}`;
      wrap.innerHTML = `<div class="modal upd"><h3>Updates</h3><p class="formnote">${here}</p><div class="form">
        <div class="ff"><label>Dev builds</label><button class="check ${s.dev ? 'on' : ''}" data-dev ${busy ? 'disabled' : ''}><i></i>Follow the dev branch</button></div>
        <div class="ff"><label>Opening</label><button class="check ${s.check ? 'on' : ''}" data-auto ${busy ? 'disabled' : ''}><i></i>Look for updates once a day</button></div>
        <div class="updstate">${busy ? `<p class="updmsg">${html(note)}</p><div class="updbar"><i></i></div>` : c ? what(c) : '<p class="updmsg">Looking…</p>'}</div>
        <p class="formnote">${info.installed ? 'Dev builds get every change as soon as it lands, before a release. Riptide starts again after an update, and this window reloads.'
          : `Riptide runs from ${html(info.app)}, which is not an install: pull the latest with git there. Updating here works in an install made by the installer.`}</p></div>
        <div class="mbtns"><button class="btn" data-c ${busy ? 'disabled' : ''}>Close</button><button class="btn" data-again ${busy ? 'disabled' : ''}>Look again</button>
        <button class="btn primary" data-go ${busy || !info.installed || !c?.available || c?.error ? 'disabled' : ''}>${c?.switch ? (s.dev ? 'Switch to dev' : 'Switch to releases') : 'Update now'}</button></div></div>`;
    };
    let asked = 0;  // a newer look wins over an older one still on its way
    const look = async () => {
      const n = ++asked; c = null; draw();
      let r; try { r = await api('check?dev=' + (s.dev ? 1 : 0)); } catch { r = { error: 'Riptide\'s server did not answer.' }; }
      if (n !== asked || busy) return; c = r; draw(); if (c.available === false && !c.error) dot(false);
    };
    const close = () => { if (!busy) wrap.remove(); };
    wrap.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (e.target === wrap) return close(); if (!b || b.disabled) return;
      if (b.dataset.c !== undefined) close();
      else if (b.dataset.again !== undefined) look();
      else if (b.dataset.dev !== undefined) { s.dev = !s.dev; api('settings', { dev: s.dev }).catch(() => {}); look(); }
      else if (b.dataset.auto !== undefined) { s.check = !s.check; api('settings', { check: s.check }).catch(() => {}); draw(); }
      else if (b.dataset.go !== undefined) go();
    });
    async function go() {
      if (typeof dirty !== 'undefined' && dirty) {
        wrap.remove();  // one dialog at a time: this one comes back after
        const ok = await UI.dialog({ title: 'Save first?', body: 'Riptide starts again after the update, and the editor reloads. Save the project now so nothing is lost.', ok: 'Save and update' });
        document.body.appendChild(wrap); if (!ok) return;
        await save(); if (dirty) return;
      }
      busy = true; note = 'Getting the update…'; draw();
      let r; try { r = await api('apply', { dev: s.dev }); } catch { r = { ok: false, error: 'Riptide\'s server did not answer.' }; }
      if (!r.ok) { busy = false; c = { error: r.error || 'The update could not start.' }; draw(); return; }
      // the server goes away while the new one starts: wait for it to answer again with the update done
      const t0 = Date.now();
      const poll = async () => {
        const say = n => { if (n !== note) { note = n; draw(); } };  // redrawn only when it changes, so the bar runs on
        let st = null; try { st = await api('status'); } catch { say('Starting Riptide again…'); }
        if (st?.state === 'failed') { busy = false; c = { error: (st.step || 'The update stopped') + '. ' + (st.error || '') }; draw(); return; }
        if (st?.state === 'done') { note = 'Updated. Reloading…'; draw(); dot(false); setTimeout(() => location.reload(), 600); return; }
        if (st?.step) say(st.step + '…');
        if (Date.now() - t0 > 30 * 60e3) { busy = false; c = { error: 'The update is taking very long. Its log is update.log, beside Riptide\'s server log.' }; draw(); return; }
        setTimeout(poll, 1500);
      };
      setTimeout(poll, 1500);
    }
    document.body.appendChild(wrap); look();
  }

  setTimeout(auto, 4000);
  return { open, auto };
})();
