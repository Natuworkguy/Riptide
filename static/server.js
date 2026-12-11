// Server: which Riptide server this window works with. Out of the box it is the one this page came from, on this
// computer. Settings, Server can point it at another Riptide, such as one running in the cloud, with its password or
// token when that server asks for one (sent as a bearer token), and a user name only if it has one (then HTTP Basic). The choice is kept in this browser, like every other setting.
// Work that runs on a server goes to the chosen one: exports, voices, 3D worlds drawn on the server, cut outs and
// footage. Some things stay with the server this page came from: the link agents use to drive this window, the video
// calls it holds for Flash, updates
// (they update the Riptide this window is made of) and the editor's own files.
const Server = (() => {
  const KEY = 'riptide.server';
  const HERE = ['/api/live/', '/api/call', '/api/update/', '/api/build', '/api/ruffle/'];
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v.url === 'string' && v.url ? v : null; } catch { return null; } };
  // a windowless browser drawing for its own server always works with that one
  let cur = new URLSearchParams(location.search).get('renderhost') === '1' ? null : read();
  const own = window.fetch.bind(window);

  // what the address field holds, as an address: https unless it is on this computer or this network
  function tidy(raw) {
    let u = String(raw || '').trim(); if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[|[^/:]+\.local\b)/i.test(u) ? 'http://' : 'https://') + u;
    try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return ''; return (x.origin + x.pathname).replace(/\/+$/, ''); } catch { return ''; }
  }
  const host = u => { try { return new URL(u).host; } catch { return u; } };
  const onThisNetwork = u => { try { return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])|\.local$/i.test(new URL(u).hostname); } catch { return false; } };
  function heads(given, user, pass) {
    const h = new Headers(given || {}); h.set('X-Riptide', '1');
    if (user) h.set('Authorization', 'Basic ' + btoa(unescape(encodeURIComponent(`${user}:${pass || ''}`))));
    else if (pass) h.set('Authorization', 'Bearer ' + pass);
    return h;
  }
  const away = path => !!cur && typeof path === 'string' && path.startsWith('/api/') && !HERE.some(h => path.startsWith(h));

  // said once in a while, not on every call
  let told = 0;
  const tell = msg => { if (Date.now() - told < 20000) return; told = Date.now(); if (typeof status === 'function') status(msg); };

  window.fetch = (input, opts = {}) => {
    if (!away(input)) return own(input, opts);
    const at = cur;
    return own(at.url + input, { ...opts, headers: heads(opts.headers, at.user, at.pass), mode: 'cors', credentials: 'omit' })
      .then(r => { if (r.status === 401) tell(`The Riptide server at ${host(at.url)} turned down the ${at.user ? 'user name and password' : 'password or token'}. Settings, Server.`); return r; },
        e => { tell(`Couldn't reach the Riptide server at ${host(at.url)}. Settings, Server.`); throw e; });
  };

  // Is there a Riptide at URL that lets this window in? {ok, version, password, mine} or {error}. PASS is its password
  // or token; USER only for a server with a user name.
  async function test(url, user, pass) {
    let r;
    try { r = await own(url + '/api/server', { headers: heads(null, user, pass), mode: 'cors', credentials: 'omit', cache: 'no-store' }); }
    catch { return { error: `Nothing answered at ${host(url)}, or it doesn't let this window in. Check the address, and that Riptide's server runs there.` }; }
    if (r.status === 401) {
      let named = false; try { named = !!(await r.json()).user; } catch { /* an older Riptide: it always took a user name */ }
      if (named && !user) return { error: pass ? `${host(url)} has a user name: type it too.` : `${host(url)} wants a user name and password.` };
      if (!pass) return { error: `${host(url)} wants a password or token.` };
      return { error: `${host(url)} turned down that ${user ? 'user name and password' : 'password or token'}.` };
    }
    let j = null; try { j = await r.json(); } catch { /* not Riptide */ }
    if (!r.ok || !j?.riptide) return { error: `${host(url)} answers, but not as a Riptide server. A Riptide older than this one needs updating first.` };
    let mine = ''; try { mine = (await (await own('/api/server', { cache: 'no-store' })).json()).version; } catch { /* an older server here */ }
    return { ok: true, version: j.version, password: j.password, mine };
  }
  // work with the server at URL from now on (null: the one this page came from); the window reloads, keeping its work
  function use(url, user = '', pass = '') {
    try { if (url) localStorage.setItem(KEY, JSON.stringify({ url, user, pass })); else localStorage.removeItem(KEY); } catch { /* private window */ }
    cur = url ? { url, user, pass } : null;
    if (typeof reloadKept === 'function') reloadKept(); else location.reload();
  }
  const mine = u => { try { return new URL(u).origin === location.origin && new URL(u).pathname.replace(/\/+$/, '') === ''; } catch { return false; } };
  return {
    get url() { return cur?.url || null; }, get user() { return cur?.user || ''; }, get pass() { return cur?.pass || ''; },
    get name() { return cur ? host(cur.url) : this.home; },
    // the Riptide this page came from: this computer, or a server opened in the browser by its address
    get home() { return /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) ? 'this computer' : location.host; },
    // a password sent over plain http to somewhere off this network
    get bare() { return !!cur && cur.url.startsWith('http://') && !!cur.pass && !onThisNetwork(cur.url); },
    tidy, test, use, host, mine, onThisNetwork,
  };
})();
