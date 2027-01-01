// Working together: several people edit one project at once, each in their own window, through one Riptide server
// (this computer's, or the office's in Settings, Server). File: Work together… shares the open project and gives a
// link; whoever opens the link joins and gets the project as it stands, then every change anyone makes, as it is
// made: layers changed, added or taken out on any page, the page's and the project's settings, new pictures, clips
// and sounds, and the pages themselves. Edits use a revision; stale edits stay in a separate local draft. Each person's pointer and
// what they have picked show on the canvas in their colour, with their name, and the dots by the project's name show
// who is in. Undo takes back your own changes and leaves the others' as they are. The project stays in each window
// when you leave, to save as usual. (The server side is rooms.py.)
const Together = (() => {
  const BAGS = ['assets', 'sounds'], NOSYNC = new Set(['page', 'pages', 'mode']), BLOCK = 1e6;
  let room = null; // {id, key, client, colour, version, seen, people, name, link}
  let agentGrant = null, agentHash = null, agentBusy = false;
  let synced = null, owner = new Map(), mineAt = new Map(), sending = Promise.resolve(), applying = false, later = [];
  const J = v => JSON.stringify(v ?? null);
  const shared = () => typeof Pages !== 'undefined' ? Pages.SHARED : new Set(['assets', 'sounds', 'fonts', 'vars', 'pages', 'page', 'mode']);
  const bagSig = e => !e ? '' : [e.name, e.kind, e.w, e.h, e.dur, (e.src || '').length, (e.src || '').slice(0, 48), (e.src || '').slice(-48)].join('|');
  const ownKeys = (obj) => Object.keys(obj).filter(k => !shared().has(k));
  const pageList = () => typeof Pages !== 'undefined' && S.pages?.length ? S.pages : [{ id: S.page || 'p1', name: 'Page 1', data: null }];
  const openId = () => S.page || pageList()[0].id;
  const dataOf = p => p.id === openId() ? S : p.data || { layers: [] };

  // ----- what the project is, item by item, as last shared -----
  function look() {
    const L = { shared: {}, bags: {}, pagelist: J(pageList().map(p => ({ id: p.id, name: p.name }))), pages: {} };
    for (const k of Object.keys(S)) if (shared().has(k) && !NOSYNC.has(k) && !BAGS.includes(k)) L.shared[k] = J(S[k]);
    for (const b of BAGS) { L.bags[b] = {}; for (const [id, e] of Object.entries(S[b] || {})) L.bags[b][id] = { sig: bagSig(e), e }; }
    for (const p of pageList()) { const d = dataOf(p), own = {}, layers = new Map();
      for (const k of ownKeys(d)) if (k !== 'layers') own[k] = J(d[k]);
      for (const x of d.layers || []) layers.set(String(x.id), J(x));
      L.pages[p.id] = { own, layers, order: J((d.layers || []).map(x => x.id)) }; }
    return L;
  }
  // the change since it was last shared: {shared, bags, pagelist, pages: {pid: {own, layers, order}}}, or null
  async function changeNow() {
    const N = look(), ch = {}, put = (o, k, v) => { (ch[o] ||= {})[k] = v; };
    for (const k of new Set([...Object.keys(N.shared), ...Object.keys(synced.shared)])) if (N.shared[k] !== synced.shared[k]) put('shared', k, k in N.shared ? JSON.parse(N.shared[k]) : null);
    for (const b of BAGS) for (const id of new Set([...Object.keys(N.bags[b]), ...Object.keys(synced.bags[b] || {})])) {
      const a = N.bags[b][id], o = synced.bags[b]?.[id]; if (a?.sig === o?.sig) continue;
      ((ch.bags ||= {})[b] ||= {})[id] = a ? await sendable(b, id, a.e) : null;
    }
    if (N.pagelist !== synced.pagelist) ch.pagelist = JSON.parse(N.pagelist);
    for (const [pid, P] of Object.entries(N.pages)) {
      const O = synced.pages[pid] || { own: {}, layers: new Map(), order: '[]' }, pc = {};
      for (const k of new Set([...Object.keys(P.own), ...Object.keys(O.own)])) if (P.own[k] !== O.own[k]) (pc.own ||= {})[k] = k in P.own ? JSON.parse(P.own[k]) : null;
      for (const [id, j] of P.layers) if (O.layers.get(id) !== j) (pc.layers ||= {})[id] = JSON.parse(j);
      for (const id of O.layers.keys()) if (!P.layers.has(id)) (pc.layers ||= {})[id] = null;
      if (P.order !== O.order) pc.order = JSON.parse(P.order);
      if (Object.keys(pc).length) (ch.pages ||= {})[pid] = pc;
    }
    synced = N;
    return Object.keys(ch).length ? ch : null;
  }
  // a clip or a sound travels with its data (a window keeps those aside)
  async function sendable(bag, id, e) {
    const c = { ...e };
    if (bag === 'assets' && e.kind === 'video' && !c.src && typeof VBLOB !== 'undefined' && VBLOB[id]) c.src = await readURL(VBLOB[id]);
    if (bag === 'sounds' && !c.src && typeof SND !== 'undefined' && SND[id]) c.src = SND[id];
    return c;
  }
  const mine = (k, v) => { owner.set(k, room.client); if (v) mineAt.set(k, v); };

  // ----- sending: after each step of undo -----
  // An outstanding remote revision must not overwrite an in-progress manipulation.
  addEventListener('keydown', e => { if (agentBusy) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  const interacting = () => (typeof drag !== 'undefined' && !!drag) ||
    (typeof editingId !== 'undefined' && editingId != null) ||
    (typeof SceneEd !== 'undefined' && SceneEd.holding) || agentBusy;
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  function hasLocalChanges() {
    const a = look(), b = synced;
    const same = (x,y) => Object.keys(x).length === Object.keys(y).length && Object.keys(x).every(k => x[k] === y[k]);
    if (!b || !same(a.shared,b.shared) || a.pagelist !== b.pagelist) return true;
    for (const bag of BAGS) if (J(Object.fromEntries(Object.entries(a.bags[bag]).map(([id,e]) => [id,e.sig]))) !== J(Object.fromEntries(Object.entries(b.bags[bag] || {}).map(([id,e]) => [id,e.sig])))) return true;
    return Object.entries(a.pages).some(([id,p]) => {
      const q = b.pages[id];
      const dirty = !q || !same(p.own,q.own) || p.order !== q.order || p.layers.size !== q.layers.size || [...p.layers].some(([k,v]) => q.layers.get(k) !== v);
      return dirty;
    });
  }
  function separateDraft(me, reason) {
    if (room !== me) return;
    stopHere(); post('leave', {}, me).catch(() => {}); // no network reload, no discard; the user's current editor remains intact
    projectName += ' - local draft'; fileHandle = null; setDirty(true);
    close();
    UI.alert('Your edits are kept in a local draft', reason + ' Save this copy as a separate project before rejoining the shared original from your invite link. No edits were silently overwritten.');
    status('Shared editing paused; local draft preserved.');
  }
  function send() {
    if (!room || applying) return;
    const me = room;
    sending = sending.then(async () => {
      if (room !== me) return; const ch = await changeNow(); if (!ch) return;
      const keys = []; for (const [pid, pc] of Object.entries(ch.pages || {})) { for (const id of Object.keys(pc.layers || {})) keys.push(`L:${pid}:${id}`); for (const k of Object.keys(pc.own || {})) keys.push(`O:${pid}:${k}`); }
      for (const k of Object.keys(ch.shared || {})) keys.push(`S:${k}`); for (const [b, es] of Object.entries(ch.bags || {})) for (const id of Object.keys(es)) keys.push(`B:${b}:${id}`);
      const r = await post('push', { change: ch, base: me.version }, me);
      if (room !== me) return;
      if (r.ok === false) { separateDraft(me, r.error || 'The server refused the edit.'); return; }
      me.version = r.version; keys.forEach(k => mine(k, r.version));
    }).catch(e => separateDraft(me, 'The server could not confirm the edit: ' + e.message));
  }
  const base = commit;
  commit = function (...a) { const r = base.apply(this, a); if (room) { keepIds(); send(); } return r; };
  // undo takes back only your own changes: what someone else changed last stays as they left it
  const baseUndo = undoRedo;
  undoRedo = function (...a) {
    const r = baseUndo.apply(this, a);
    if (room && synced) { putBackOthers(); keepIds(); send(); render(); }
    return r;
  };
  function putBackOthers() {
    const theirs = k => owner.has(k) && owner.get(k) !== room.client;
    for (const [k, j] of Object.entries(synced.shared)) if (theirs(`S:${k}`) && J(S[k]) !== j) S[k] = JSON.parse(j);
    for (const b of BAGS) for (const [id, x] of Object.entries(synced.bags[b] || {})) if (theirs(`B:${b}:${id}`) && bagSig(S[b]?.[id]) !== x.sig) (S[b] ||= {})[id] = x.e;
    for (const p of pageList()) { const P = synced.pages[p.id]; if (!P) continue; const d = dataOf(p); d.layers ||= [];
      for (const [k, j] of Object.entries(P.own)) if (theirs(`O:${p.id}:${k}`) && J(d[k]) !== j) d[k] = JSON.parse(j);
      for (const [id, j] of P.layers) { if (!theirs(`L:${p.id}:${id}`)) continue; const i = d.layers.findIndex(x => String(x.id) === id); if (i < 0) d.layers.push(fresh(JSON.parse(j))); else if (J(d.layers[i]) !== j) d.layers[i] = fresh(JSON.parse(j)); }
      d.layers = d.layers.filter(x => P.layers.has(String(x.id)) || !theirs(`L:${p.id}:${x.id}`)); }
  }
  // each person's new layers get ids of their own: a block a million wide for each
  function keepIds() { const lo = room.client * BLOCK, hi = lo + BLOCK; let top = lo; for (const p of pageList()) for (const x of dataOf(p).layers || []) if (x.id >= lo && x.id < hi) top = Math.max(top, x.id + 1); if (uid < lo || uid >= hi || uid < top) uid = top; }
  const mk = makeLayer;
  makeLayer = function (type, p, name) { if (room) keepIds(); const L = mk.call(this, type, p, name); if (room && !name) L.name = L.name.replace(/\s\d+$/, ' ' + S.layers.filter(x => x.type === type).length); return L; };
  const fresh = L => { L.p = { ...DEFAULTS, ...(L.p || {}) }; L.keys ||= {}; return L; };

  // ----- taking in others' changes -----
  const busy = id => (typeof drag !== 'undefined' && drag?.members?.some(m => String(m.L.id) === String(id))) || (typeof editingId !== 'undefined' && String(editingId) === String(id));
  function take(ch, from, v = Infinity) {
    let left = null; const older = k => (mineAt.get(k) || 0) > v; const keepLater = (pid, id, L) => { ((left ||= { pages: {} }).pages[pid] ||= { layers: {} }).layers[id] = L; };
    applying = true;
    try {
      const T = synced;
      for (const [k, x] of Object.entries(ch.shared || {})) { if (NOSYNC.has(k) || BAGS.includes(k) || older(`S:${k}`)) continue; if (x === null) delete S[k]; else S[k] = x; T.shared[k] = J(x); owner.set(`S:${k}`, from);
        if (k === 'fonts' && typeof Fonts !== 'undefined') Fonts.adopt(S.fonts); }
      for (const [b, es] of Object.entries(ch.bags || {})) { if (!BAGS.includes(b)) continue; S[b] ||= {}; (T.bags[b] ||= {});
        for (const [id, e] of Object.entries(es)) { if (older(`B:${b}:${id}`)) continue; owner.set(`B:${b}:${id}`, from);
          if (e === null) { delete S[b][id]; delete T.bags[b][id]; continue; }
          const x = { ...e };
          if (b === 'assets' && x.kind === 'video' && x.src) { const src = x.src; delete x.src; fetch(src).then(r => r.blob()).then(bl => { VBLOB[id] = bl; VURL[id] = URL.createObjectURL(bl); if (typeof assetSig !== 'undefined') assetSig = ''; refresh(true, false); }); }
          if (b === 'sounds' && x.src) { SND[id] = x.src; delete x.src; }
          S[b][id] = x; T.bags[b][id] = { sig: bagSig(x), e: x }; } }
      if (ch.pagelist && typeof Pages !== 'undefined') {
        const have = new Map(pageList().map(p => [p.id, p])), tmpl = { w: S.w, h: S.h, dur: S.dur, bg: S.bg };
        S.pages = ch.pagelist.map(q => { const p = have.get(q.id) || { id: q.id, name: q.name, data: { ...tmpl, layers: [], markers: [], audioTracks: [] } }; p.name = q.name; return p; });
        if (!S.pages.some(p => p.id === S.page)) { const first = S.pages[0]; const d = first.data; first.data = null; for (const k of ownKeys(S)) delete S[k]; Object.assign(S, d || {}); S.page = first.id; S.layers ||= []; }
        T.pagelist = J(ch.pagelist.map(q => ({ id: q.id, name: q.name })));
      }
      for (const [pid, pc] of Object.entries(ch.pages || {})) {
        let pg = pageList().find(p => p.id === pid); if (!pg) { (S.pages ||= [{ id: openId(), name: 'Page 1', data: null }]).push(pg = { id: pid, name: pid, data: { layers: [] } }); }
        const d = dataOf(pg); d.layers ||= []; const P = (T.pages[pid] ||= { own: {}, layers: new Map(), order: '[]' });
        for (const [k, x] of Object.entries(pc.own || {})) { if (k === 'layers' || older(`O:${pid}:${k}`)) continue; if (x === null) delete d[k]; else d[k] = x; P.own[k] = J(x); owner.set(`O:${pid}:${k}`, from); }
        for (const [id, L] of Object.entries(pc.layers || {})) {
          if (older(`L:${pid}:${id}`)) continue;
          if (pid === openId() && busy(id)) { keepLater(pid, id, L); continue; }
          owner.set(`L:${pid}:${id}`, from); const i = d.layers.findIndex(x => String(x.id) === id);
          if (L === null) { if (i >= 0) d.layers.splice(i, 1); P.layers.delete(id); continue; }
          const x = fresh(JSON.parse(J(L))); if (i >= 0) d.layers[i] = x; else d.layers.push(x); P.layers.set(id, J(L));
        }
        if (pc.order) { const pos = new Map(pc.order.map((id, n) => [String(id), n])); d.layers.sort((a, b) => (pos.get(String(a.id)) ?? 1e9) - (pos.get(String(b.id)) ?? 1e9)); P.order = J(d.layers.map(x => x.id)); }
      }
    } finally { applying = false; }
    if (left) later.push([left, from, v]);
    if (typeof cur === 'function' && sel != null && !cur()) sel = null;
    keepIds(); refresh(true, false);
  }
  function takeLater() { if (!later.length || (typeof drag !== 'undefined' && drag) || (typeof editingId !== 'undefined' && editingId != null)) return; const L = later; later = []; for (const [ch, from, v] of L) take(ch, from, v); }

  // ----- the room -----
  const api = (path, o) => fetch(path, o).then(r => r.json().catch(() => ({ ok: false, error: `The server said ${r.status}` })));
  const post = (what, body, me = room) => api(`/api/room/${encodeURIComponent(me.id)}/${what}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: me.key, client: me.client, member: me.member, ...body }) });
  function problem(msg) { status(`Working together: ${msg}`); }
  // the project, page by page, as a room keeps it
  function whole() {
    const sh = {}; for (const k of Object.keys(S)) if (shared().has(k) && !NOSYNC.has(k)) sh[k] = S[k];
    for (const b of BAGS) sh[b] = Object.fromEntries(Object.entries(S[b] || {}).map(([id, e]) => [id, { ...e }]));
    return { shared: sh, pages: pageList().map(p => ({ id: p.id, name: p.name, data: Object.fromEntries(ownKeys(dataOf(p)).map(k => [k, dataOf(p)[k]])) })) };
  }
  async function wholeToSend() {
    const P = JSON.parse(JSON.stringify(whole()));
    for (const [id, e] of Object.entries(P.shared.assets || {})) if (e.kind === 'video' && !e.src && VBLOB[id]) e.src = await readURL(VBLOB[id]);
    for (const [id, e] of Object.entries(P.shared.sounds || {})) if (!e.src && SND[id]) e.src = SND[id];
    return P;
  }
  // a room's project into this window
  function open(P, page) {
    const pages = P.pages?.length ? P.pages : [{ id: 'p1', name: 'Page 1', data: { layers: [] } }], at = pages.find(p => p.id === page) || pages[0];
    const sh = JSON.parse(JSON.stringify(P.shared || {}));
    for (const [id, a] of Object.entries(sh.assets || {})) if (a.kind === 'video' && a.src) { const src = a.src; delete a.src; fetch(src).then(r => r.blob()).then(b => { VBLOB[id] = b; VURL[id] = URL.createObjectURL(b); if (typeof assetSig !== 'undefined') assetSig = ''; refresh(true, false); }); }
    for (const [sid, s] of Object.entries(sh.sounds || {})) if (s.src) { SND[sid] = s.src; delete s.src; }
    const d = JSON.parse(JSON.stringify(at.data || {}));
    S = { dur: 5, bg: '#ffffff', w: 1920, h: 1080, markers: [], audioTracks: [], ...sh, ...d, layers: (d.layers || []).map(fresh), page: at.id, pages: pages.map(p => ({ id: p.id, name: p.name, data: p.id === at.id ? null : JSON.parse(JSON.stringify(p.data || { layers: [] })) })) };
    if (typeof Fonts !== 'undefined') Fonts.adopt(S.fonts);
    sel = null; selKey = null; selKeys = []; time = 0; keepIds(); resetHistory(); refresh(true, false); synced = look();
  }
  async function start(name) {
    if (room) return room;
    const project = await wholeToSend(), r = await api('/api/room', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project, name: projectName }) });
    if (r.ok === false) throw new Error(r.error || 'The server would not share it');
    return join(r.room, r.key, name, true);
  }
  async function join(id, key, name, mineAlready = false) {
    name = String(name || localStorage.getItem('riptide.name') || '').trim(); if (name) localStorage.setItem('riptide.name', name);
    const r = await api(`/api/room/${encodeURIComponent(id)}/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, name }) });
    if (r.ok === false) throw new Error(r.error || 'Could not join');
    const at = (typeof Server !== 'undefined' && Server.url) || location.origin;
    room = { id, key, member: r.member, client: r.client, colour: r.colour, version: r.version, seen: -1, people: [], name: r.name, link: `${at}/?room=${encodeURIComponent(id)}&k=${encodeURIComponent(key)}` };
    agentGrant = agentHash = null; owner = new Map(); mineAt = new Map();
    try { sessionStorage.setItem('riptide.room', JSON.stringify({ id, key })); } catch (_) {}
    if (mineAlready) { keepIds(); synced = look(); } else { projectName = r.name; fileHandle = null; open(r.project, S.page); setDirty(true); }
    loop(room); here(true); badge(); return room;
  }
  async function loop(me) {
    let wait = 0;
    while (room === me) {
      try {
        const q = `/api/room/${encodeURIComponent(me.id)}/pull?client=${me.client}&after=${me.version}&seen=${me.seen}&wait=20`;
        const r = await api(q, { headers: {'X-Riptide-Room-Key': me.key, 'X-Riptide-Room-Member': me.member} }); if (room !== me) return;
        if (r.ok === false) { separateDraft(me, r.error); return; }
        wait = 0;
        while (room === me && (r.version > me.version) && interacting()) await delay(100);
        await sending;
        if (room !== me) return;
        if (r.version > me.version) {
          if (hasLocalChanges()) { separateDraft(me, 'Another participant updated the project while you had local edits.'); return; }
          const layerId = typeof SceneEd !== 'undefined' ? SceneEd.layer?.id : null;
          if (r.project) { const keepPage = S.page; open(r.project, keepPage); }
          else for (const c of r.changes || []) if (c.v > me.version && c.client !== me.client) take(c.change, c.client, c.v);
          // Scene orbit state is local; relink the changed world without resetting its viewing camera.
          if (layerId != null) {
            const cur = S.layers.find(L => L.id === layerId);
            if (cur) SceneEd.relink(cur); else SceneEd.close(true);
          }
          synced = look();
          me.version = r.version;
        }
        me.seen = Math.max(me.seen, r.seen); me.people = r.people || []; badge(); render(); win?.draw();
      } catch (e) { wait = Math.min(10000, (wait || 500) * 2); problem(`the server is not answering, trying again (${e.message})`); await new Promise(res => setTimeout(res, wait)); }
    }
  }
  setInterval(() => { if (room) { takeLater(); here(); } }, 400);
  // where this person points and what they have picked
  let point = null, lastHere = '', lastSent = 0;
  function here(now) {
    if (!room) return; const s = J([point, [...selIds()], openId()]); if (s === lastHere && !now && Date.now() - lastSent < 20000) return;
    lastHere = s; lastSent = Date.now(); post('here', { cursor: point, sel: [...selIds()], page: openId() }).catch(() => {});
  }
  const selIds = () => typeof selLayers === 'function' ? selLayers().map(L => L.id) : [];
  let tick = 0;
  cv.addEventListener('pointermove', e => { if (!room) return; const [x, y] = toCanvas(e); point = [Math.round(x), Math.round(y)]; const t = Date.now(); if (t - tick > 120) { tick = t; here(); } });
  cv.addEventListener('pointerleave', () => { if (room) { point = null; here(); } });
  function stopHere() { const me = room; room = null; agentGrant = agentHash = null; try { sessionStorage.removeItem('riptide.room'); } catch (_) {} synced = null; later = []; badge(); render(); win?.draw(); return me; }
  async function leave() { const me = room; if (!me) return; await sending; if (room !== me) return; stopHere(); try { await api(`/api/room/${encodeURIComponent(me.id)}/leave`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: me.key, client: me.client, member: me.member }), keepalive: true }); } catch (_) {} status('You left the shared project; it stays open here'); }
  addEventListener('pagehide', () => { if (room) fetch(`/api/room/${encodeURIComponent(room.id)}/leave`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: room.key, client: room.client, member: room.member }), keepalive: true }).catch(() => {}); });

  // ----- the others on the canvas -----
  (window.UI_MARKS ||= []).push((c, k) => {
    if (!room) return;
    for (const P of room.people) {
      if (P.client === room.client || P.page !== openId()) continue;
      for (const id of P.sel || []) { const L = S.layers.find(x => x.id === id); if (!L || typeof box !== 'function') continue; const b = box(L, time);
        c.save(); c.strokeStyle = P.colour; c.lineWidth = 2 * k; c.strokeRect(b.x - b.ex - 3 * k, b.y - b.ey - 3 * k, 2 * b.ex + 6 * k, 2 * b.ey + 6 * k); c.restore(); }
      if (!P.cursor) continue; const [x, y] = P.cursor;
      c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = P.colour; c.strokeStyle = '#fff'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 17); c.lineTo(4.5, 13); c.lineTo(8, 20.5); c.lineTo(10.5, 19.3); c.lineTo(7.2, 12); c.lineTo(13, 12); c.closePath(); c.fill(); c.stroke();
      c.font = '600 11px Inter, system-ui, sans-serif'; const tw = c.measureText(P.name).width + 12; c.beginPath(); c.roundRect(12, 18, tw, 18, 5); c.fill();
      c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(P.name, 18, 27.5); c.restore();
    }
  });
  // who is in: a few dots by the project's name (a tap opens the window)
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  function badge() {
    let b = document.getElementById('roombadge'); const doc = document.querySelector('.doc');
    if (!room) { b?.remove(); return; } if (!b && doc) { b = document.createElement('button'); b.id = 'roombadge'; b.className = 'room-badge'; b.title = 'Working together'; b.onclick = () => openWindow(); doc.appendChild(b); } if (!b) return;
    const ps = room.people.length ? room.people : [{ client: room.client, colour: room.colour, name: 'You' }];
    b.innerHTML = ps.slice(0, 4).map(P => `<i style="background:${esc(P.colour)}" title="${esc(P.name)}"></i>`).join('') + (ps.length > 4 ? `<span>+${ps.length - 4}</span>` : '');
  }

  // ----- the window -----
  let win = null;
  function openWindow() {
    win?.wrap.remove(); const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    const draw = () => {
      if (!wrap.isConnected) return;
      if (!room) {
        wrap.innerHTML = `<div class="modal together"><h3>Work together</h3><p>Share this project so others can edit it with you at once, each in their own window. Everyone works through ${esc(typeof Server !== 'undefined' ? Server.name : 'this computer')}, and the link lets them in.</p>
          <div class="tg-line"><span>Your name</span><input class="mfield tg-name" maxlength="40" spellcheck="false"></div>
          <div class="mbtns"><button class="btn" data-a="close">Not now</button><button class="btn primary" data-a="start">Share this project</button></div></div>`;
        wrap.querySelector('.tg-name').value = localStorage.getItem('riptide.name') || '';
      } else {
        wrap.innerHTML = `<div class="modal together"><h3>Working together</h3><p>Anyone with this link and access to ${esc(typeof Server !== 'undefined' ? Server.name : 'this server')} can join and edit.</p>
          <div class="tg-link"><input class="mfield" readonly value="${esc(room.link)}"><button class="btn" data-a="copy">Copy</button></div>
          <ul class="tg-people">${(room.people.length ? room.people : [{ client: room.client, colour: room.colour, name: 'You' }]).map(P => `<li><i style="background:${esc(P.colour)}"></i><span>${esc(P.name)}${P.client === room.client ? ' (you)' : ''}</span></li>`).join('')}</ul>
          <p>Revision ${room.version}. Edits use the same synchronized project. The viewing camera and selection are independent.</p>
          <div class="tg-line"><span>MCP editing</span><button class="btn" data-a="agent">${agentGrant ? 'Disable' : 'Enable for this window'}</button></div>
          ${agentGrant ? `<p>Give the agent this private code and the current window and room IDs. Keep it private; disabling revokes it immediately.</p><div class="tg-link"><input class="mfield" readonly value="${esc(agentGrant)}"><button class="btn" data-a="copy-agent">Copy code</button></div><p>Window: ${esc(new URLSearchParams(location.search).get("window") || "")} · Room: ${esc(room.id)} · Sequence: ${esc(openId())}</p>` : ''}
          <div class="mbtns"><button class="btn" data-a="leave">Leave</button><button class="btn primary" data-a="close">Done</button></div></div>`;
      }
    };
    win = { wrap, draw }; document.body.appendChild(wrap); draw();
    wrap.addEventListener('pointerdown', e => { if (e.target === wrap) close(); });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    wrap.addEventListener('click', async e => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'close') return close();
      if (a === 'copy') { const t = wrap.querySelector('.tg-link input'); t.select(); try { await navigator.clipboard.writeText(t.value); status('Link copied'); } catch (_) { document.execCommand?.('copy'); } }
      if (a === 'agent') {
        if (!room) return;
        if (agentGrant) { agentGrant = agentHash = null; draw(); return; }
        if (!crypto.subtle) { problem('MCP sharing requires HTTPS or localhost.'); return; }
        const me = room, grant = Array.from(crypto.getRandomValues(new Uint8Array(24)), x => x.toString(16).padStart(2,'0')).join('');
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(grant));
        if (room !== me) return;
        agentGrant = grant; agentHash = Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2,'0')).join('');
        draw(); return;
      }
      if (a === 'copy-agent') { if (agentGrant) { try { await navigator.clipboard.writeText(agentGrant); status('MCP code copied'); } catch (_) { status('Select the code to copy'); } } return; }
      if (a === 'leave') { await leave(); draw(); }
      if (a === 'start') { b.disabled = true; try { await start(wrap.querySelector('.tg-name').value); draw(); } catch (err) { b.disabled = false; problem(err.message); } }
    });
  }
  function close() { win?.wrap.remove(); win = null; }
  COMMANDS.push({ group: 'File', label: 'Work together…', keys: [], run: openWindow });

  // opened from a link: join it
  const q = new URLSearchParams(location.search);
  // a reload of a window that was in a room goes back in
  let again = null; try { again = JSON.parse(sessionStorage.getItem('riptide.room') || 'null'); } catch (_) {}
  if (!q.get('room') && again?.id && again?.key) { q.set('room', again.id); q.set('k', again.key); }
  if (q.get('room') && q.get('k')) setTimeout(async () => {
    if (typeof Keep !== 'undefined') await new Promise(r => setTimeout(r, 400)); // after this window's own session is back
    let name = localStorage.getItem('riptide.name');
    if (!name) { name = await UI.prompt('Your name, for the others', '', 'Join'); if (name == null) return; }
    try { await join(q.get('room'), q.get('k'), name); status(`Joined ${room.name}`); const u = new URL(location.href); u.searchParams.delete('room'); u.searchParams.delete('k'); history.replaceState(null, '', u.pathname + u.search + u.hash); }
    catch (err) { UI.alert('Work together', err.message); }
  }, 600);

  // ----- for agents -----
  const agentOps = new Set(['get_project', 'get_layer', 'add_layer', 'update_layer', 'set_keyframes', 'delete_keyframes', 'delete_layer', 'add_world']);
  function agentInfo() { return room ? { room: room.id, revision: room.version, enabled: !!agentGrant, page: openId() } : null; }
  async function agentEdit({ room: id, grantHash, revision, page, op, args }, invoke) {
    const me = room;
    if (!me || me.id !== id || !agentHash || grantHash !== agentHash)
      throw new Error('Shared MCP access is not enabled for this window or the code is wrong.');
    if (!agentOps.has(op)) throw new Error('This operation is not available in a shared MCP editing session.');
    if (agentBusy || interacting()) throw new Error('This participant is editing. Wait and inspect the project again.');
    agentBusy = true;
    const app = document.getElementById('app'), wasInert = app.inert; app.inert = true;
    try {
      await sending;
      if (room !== me || agentHash !== grantHash || page !== openId() || revision !== me.version || hasLocalChanges())
        throw new Error('The shared revision or sequence changed. Inspect the current revision before editing.');
      // Read server revision without waiting so a stale browser cannot approve an edit.
      const check = await api(`/api/room/${encodeURIComponent(me.id)}/pull?client=${me.client}&after=${me.version}&seen=${me.seen}&wait=0`, {headers:{'X-Riptide-Room-Key':me.key,'X-Riptide-Room-Member':me.member}});
      if (check.ok === false || check.version !== me.version || room !== me || agentHash !== grantHash || page !== openId() || hasLocalChanges())
        throw new Error('The shared revision changed. Inspect the project again.');
      // Stateful editor operations can throw after a partial property update. Preserve the local copy rather
      // than claim a successful shared transaction or send any partial edit.
      let result;
      try { result = invoke(op, args || {}); }
      catch (e) { if (hasLocalChanges()) separateDraft(me, 'The agent edit failed before it could be confirmed: ' + e.message); throw e; }
      if (result?.then) throw new Error('Only synchronous project edits are supported.');
      await sending;
      if (room !== me) throw new Error('The edit was not confirmed in the shared project; local draft preserved.');
      return { ...result, shared: agentInfo() };
    } finally { agentBusy = false; app.inert = wasInert; }
  }

  Object.assign(LIVE.ops, {
    work_together: async a => {
      a ||= {};
      if (a.start || a.room) throw new Error('Open Work together in the editor to explicitly share or join.');
      if (a.leave) { await leave(); return { ok: true, message: 'left the shared project' }; }
      return { ok: true, sharing: !!room, people: room ? room.people.map(P => ({ name: P.name, you: P.client === room.client, page: P.page, picked: P.sel })) : [] };
    },
  });
  return { start, join, leave, look, changeNow, take, whole, open: openWindow, room: () => room, agentInfo, agentEdit, agentHash: () => agentHash, send, sent: () => sending };
})();
