// ---------- the guide library ----------
// Every guide in GUIDEBOOK (static/guidebook.js), three ways: read it in the library, have it shown step by step over
// the editor (the coach lights up each control, waits for you to do it and moves on by itself, and can do any step
// for you), or watch its demo built in a sandbox that leaves your project alone until you choose to add the demo to
// it. Paths string guides together towards one finished thing, and what you have done is kept in this browser.
const Guides = (() => {
  const { GUIDES, PATHS, TIPS, CATS } = GUIDEBOOK;
  const byId = Object.fromEntries(GUIDES.map(g => [g.id, g]));
  const catOf = Object.fromEntries(CATS.map(([id, label, icon]) => [id, { id, label, icon }]));
  const HUE = { start: '#4c8dff', animate: '#e8b84a', text: '#c678dd', draw: '#d97757', edit: '#4fb3a9', colour: '#e06c75', fx: '#a78bfa',
    audio: '#56b6c2', three: '#61afef', people: '#98c379', photo: '#ff8fb3', design: '#f0a35e', export: '#7aa2f7', agents: '#b4b4b4', speed: '#e5c07b', model: '#7fd1a8' };
  const LEVEL = ['', 'Beginner', 'Intermediate', 'Advanced'];
  const svg = (d, cls = '') => `<svg class="gico ${cls}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    home: '<path d="M2.5 7.5L8 3l5.5 4.5M4 6.5V13h8V6.5"/>', path: '<circle cx="3.5" cy="12.5" r="1.5"/><circle cx="12.5" cy="3.5" r="1.5"/><path d="M5 12.5h3.5a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4H11"/>',
    play: '<path d="M5 3.5v9l7-4.5z"/>', show: '<path d="M3 3l4 10 1.6-4.4L13 7z"/>', check: '<path d="M3.5 8.5l3 3 6-7"/>', search: '<circle cx="7" cy="7" r="4"/><path d="M10 10l3.5 3.5"/>',
    star: '<path d="M8 2.5l1.7 3.5 3.8.5-2.8 2.6.7 3.8L8 11.1l-3.4 1.8.7-3.8-2.8-2.6 3.8-.5z"/>', bulb: '<path d="M6 12.5h4M6.5 14h3M8 2a4 4 0 0 0-2.4 7.2c.5.4.9 1 .9 1.6V11h3v-.2c0-.6.4-1.2.9-1.6A4 4 0 0 0 8 2z"/>',
    clock: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>', back: '<path d="M10 3.5L5.5 8l4.5 4.5"/>', x: '<path d="M4 4l8 8M12 4l-8 8"/>',
  };
  const icoOf = cat => svg(catOf[cat]?.icon || I.star);

  // ----- progress, kept in this browser -----
  const KEY = 'riptide.guides.done';
  let did = new Set();
  try { did = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* private window: not kept */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify([...did])); } catch { /* not kept */ } };
  const markDone = (id, on = true) => { on ? did.add(id) : did.delete(id); keep(); };
  const pathProgress = P => P.g.filter(id => did.has(id)).length;
  // stars for a guide done hands on: three with no help, two with a hint, one with Do it for me (the best is kept)
  const SKEY = 'riptide.guides.stars';
  let stars = {};
  try { stars = JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; } catch { /* not kept */ }
  const keepStars = (id, n) => { if ((stars[id] || 0) >= n) return; stars[id] = n; try { localStorage.setItem(SKEY, JSON.stringify(stars)); } catch { /* not kept */ } };
  const starsOf = id => stars[id] ? `<span class="gsstars" title="${stars[id]} of 3 stars">${'★'.repeat(stars[id])}${'☆'.repeat(3 - stars[id])}</span>` : '';
  const handsOn = g => g.steps.some(s => s[2] || s[4]?.keys || s[4]?.check);
  const nextIn = P => P.g.find(id => !did.has(id)) || null;

  // ----- search: the words people bring from other tools are in each guide's tags -----
  const plain = h => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
  const INDEX = GUIDES.map(g => ({ g, t: g.t.toLowerCase(), d: g.d.toLowerCase(), tags: g.tags.toLowerCase().split(/\s+/),
    c: (catOf[g.cat]?.label || '').toLowerCase(), s: plain(g.steps.map(s => s[0]).join(' ') + ' ' + (g.tip || '')) }));
  function search(q) {
    const words = q.toLowerCase().split(/[^a-z0-9#+]+/).filter(Boolean); if (!words.length) return [];
    // animation finds animate, colours finds colour: compare word stems as well as whole words
    const stem = w => w.length > 5 ? w.slice(0, Math.max(5, w.length - 3)) : w;
    const rs = INDEX.map(x => {
      let sc = 0, hit = 0;
      for (const w of words) {
        const s = stem(w); let best = 0;
        if (x.t.split(/\W+/).some(t => t.startsWith(w))) best = 10; else if (x.t.includes(s)) best = 8;
        if (x.tags.some(t => t === w)) best = Math.max(best, 7); else if (x.tags.some(t => t.startsWith(s))) best = Math.max(best, 5);
        if (!best && x.d.includes(s)) best = 3; if (!best && x.c.includes(s)) best = 2; if (!best && x.s.includes(s)) best = 1;
        if (best) { sc += best; hit++; }
      }
      return hit ? { g: x.g, hit, sc: sc + (x.g.hl ? 1 : 0) - x.g.lv * .1 } : null;
    }).filter(Boolean);
    const all = rs.filter(r => r.hit === words.length);
    // when nothing has every word, the guides with most of them
    const use = all.length ? all : rs.filter(r => r.hit >= Math.ceil(words.length / 2));
    return use.sort((a, b) => b.hit - a.hit || b.sc - a.sc).map(r => r.g);
  }

  // what the selected layer is, and the guides that help with it
  const FOR_TYPE = { text: ['text'], video: ['edit', 'colour'], image: ['design', 'colour'], shape3d: ['three'], model: ['three'], world: ['three'],
    camera: ['three'], figure: ['people'], character: ['people'], path: ['draw'], blob: ['draw'], adjust: ['colour', 'fx'], rect: ['animate', 'design'],
    ellipse: ['animate', 'design'], star: ['animate'], polygon: ['animate'], speedlines: ['fx'], through: ['fx'], group: ['animate'] };
  const NAME = { shape3d: '3D shape', model: '3D model', world: '3D world', rect: 'rectangle', adjust: 'adjustment' };
  function forLayer() {
    const L = typeof cur === 'function' ? cur() : null; if (!L) return null;
    const cats = FOR_TYPE[L.type] || ['animate'];
    const gs = GUIDES.filter(g => cats.includes(g.cat)).sort((a, b) => (b.hl ? 1 : 0) - (a.hl ? 1 : 0) || a.lv - b.lv).slice(0, 4);
    return { label: NAME[L.type] || L.type, gs };
  }

  // ----- the library -----
  let wrap = null, view = 'home', from = null, context = null;
  const tags = g => `<span class="gmeta">${svg(I.clock)}${g.m} min<i></i>${LEVEL[g.lv]}</span>${g.demo ? '<span class="gbadge demo">Demo</span>' : ''}${g.steps.some(s => s[1]) ? '<span class="gbadge">Show me</span>' : ''}`;
  const card = g => `<button class="gcard${did.has(g.id) ? ' done' : ''}" data-g="${g.id}" style="--h:${HUE[g.cat]}">
    <span class="gcat">${icoOf(g.cat)}</span><span class="gtx"><b>${g.t}</b><span>${g.d}</span><span class="gfoot">${tags(g)}</span></span>
    ${did.has(g.id) ? `<span class="gdone" title="Done">${svg(I.check)}</span>` : ''}</button>`;
  const bar = (n, of) => `<span class="gbar"><i style="width:${of ? n / of * 100 : 0}%"></i></span>`;
  const pathCard = P => { const n = pathProgress(P), first = byId[P.g[0]];
    return `<button class="gpath" data-p="${P.id}" style="--h:${HUE[first?.cat] || '#4c8dff'}"><span class="gcat">${svg(I.path)}</span>
      <span class="gtx"><b>${P.t}</b><span>${P.d}</span><span class="gfoot"><span class="gmeta">${P.g.length} guides<i></i>${P.g.reduce((s, id) => s + (byId[id]?.m || 0), 0)} min</span>${bar(n, P.g.length)}<em>${n}/${P.g.length}</em></span></span></button>`; };

  function nav() {
    const count = c => GUIDES.filter(g => g.cat === c).length, doneIn = c => GUIDES.filter(g => g.cat === c && did.has(g.id)).length;
    return `<label class="gsearch">${svg(I.search)}<input type="search" placeholder="Search ${GUIDES.length} guides" spellcheck="false" aria-label="Search guides"><kbd>/</kbd></label>
      <div class="gnav">
        <button data-v="home">${svg(I.home)}<span>Highlights</span></button>
        <button data-v="paths">${svg(I.path)}<span>Paths</span><em>${PATHS.length}</em></button>
        <div class="gnavhead">Topics</div>
        ${CATS.map(([id, label]) => `<button data-v="cat:${id}" style="--h:${HUE[id]}">${icoOf(id)}<span>${label}</span><em>${doneIn(id) ? `${doneIn(id)}/` : ''}${count(id)}</em></button>`).join('')}
      </div>
      <div class="gnavfoot">${did.size} of ${GUIDES.length} done${bar(did.size, GUIDES.length)}</div>`;
  }

  function home() {
    const start = PATHS.find(P => nextIn(P)) || PATHS[0], n = pathProgress(start), next = byId[nextIn(start) || start.g[0]];
    const here = forLayer();
    return `<div class="ghero" style="--h:${HUE[next.cat]}">
        <div class="gherotx"><span class="gkick">${n ? 'Pick up where you left off' : 'Start here'}</span><h2>${start.t}</h2><p>${start.d}</p>
          <div class="gprog">${bar(n, start.g.length)}<em>${n} of ${start.g.length} guides</em></div>
          <div class="gacts"><button class="tb primary" data-coach="${next.id}" data-in="${start.id}">${svg(I.show)}${n ? 'Continue' : 'Start'}: ${next.t}</button>
          <button class="tb" data-p="${start.id}">See the path</button></div></div>
        <ol class="gherolist">${start.g.map((id, i) => `<li class="${did.has(id) ? 'on' : ''}${id === next.id ? ' now' : ''}"><em>${did.has(id) ? svg(I.check) : i + 1}</em>${byId[id].t}</li>`).join('')}</ol>
      </div>
      ${here ? `<h3 class="gh">For your ${here.label} layer</h3><div class="ggrid">${here.gs.map(card).join('')}</div>` : ''}
      <h3 class="gh">Highlights<span>The guides that make the biggest difference first</span></h3>
      <div class="ggrid">${GUIDES.filter(g => g.hl).map(card).join('')}</div>
      <h3 class="gh">Paths<span>Guides in order, towards one finished thing</span></h3>
      <div class="ggrid paths">${PATHS.map(pathCard).join('')}</div>
      <h3 class="gh">Proven ways to go faster</h3>
      <div class="gtips">${TIPS.map(([k, t]) => `<div class="gtip"><b>${k}</b><span>${t}</span></div>`).join('')}</div>`;
  }
  function catView(id) {
    const c = catOf[id], gs = GUIDES.filter(g => g.cat === id).sort((a, b) => a.lv - b.lv || (b.hl ? 1 : 0) - (a.hl ? 1 : 0));
    const ps = PATHS.filter(P => P.g.some(g => byId[g]?.cat === id));
    return `<div class="ghead" style="--h:${HUE[id]}"><span class="gcat big">${icoOf(id)}</span><div><h2>${c.label}</h2><p>${gs.length} guides, ${gs.filter(g => g.demo).length} with demos</p></div></div>
      ${[1, 2, 3].map(lv => { const these = gs.filter(g => g.lv === lv); return these.length ? `<h3 class="gh">${LEVEL[lv]}</h3><div class="ggrid">${these.map(card).join('')}</div>` : ''; }).join('')}
      ${ps.length ? `<h3 class="gh">Paths that use these</h3><div class="ggrid paths">${ps.map(pathCard).join('')}</div>` : ''}`;
  }
  function pathsView() {
    return `<div class="ghead"><span class="gcat big">${svg(I.path)}</span><div><h2>Paths</h2><p>Each one takes you from nothing to a finished piece, a guide at a time.</p></div></div>
      <div class="ggrid paths">${PATHS.map(pathCard).join('')}</div>`;
  }
  function pathView(id) {
    const P = PATHS.find(x => x.id === id), n = pathProgress(P), next = nextIn(P);
    const rows=(ids,offset=0)=>`<ol class="gsteps path" start="${offset+1}">${ids.map((gid,i)=>{const g=byId[gid];return `<li class="${did.has(gid)?'on':''}" style="--h:${HUE[g.cat]}"><em>${did.has(gid)?svg(I.check):offset+i+1}</em><button class="glink" data-g="${gid}" data-in="${P.id}"><b>${g.t}</b><span>${g.d}</span></button><span class="gfoot">${tags(g)}${starsOf(gid)}</span></li>`;}).join('')}</ol>`;
    let offset=0;const curriculum=P.chapters?.map(([title,description,count])=>{const start=offset;offset+=count;return `<h3 class="gh">${esc(title)}</h3><p class="gnote">${esc(description)}</p>${rows(P.g.slice(start,offset),start)}`;}).join('')||rows(P.g);
    return `<button class="gback" data-v="paths">${svg(I.back)}Paths</button>
      <div class="ghead"><span class="gcat big">${svg(I.path)}</span><div><h2>${P.t}</h2><p>${P.d}</p></div></div>
      <div class="gprog wide">${bar(n, P.g.length)}<em>${n} of ${P.g.length} done</em></div>
      <div class="gacts">${next ? `<button class="tb primary" data-coach="${next}" data-in="${P.id}">${svg(I.show)}${n ? 'Continue' : 'Start'}: ${byId[next].t}</button>` : '<span class="gall">All done. Nice work.</span>'}</div>
      ${curriculum}`;
  }

  function guideView(id, inPath) {
    const g = byId[id], c = catOf[g.cat], P = inPath && PATHS.find(x => x.id === inPath);
    const at = P ? P.g.indexOf(id) : -1, nextG = P && at >= 0 && P.g[at + 1] ? byId[P.g[at + 1]] : null;
    const related = GUIDES.filter(x => x.id !== id && (x.cat === g.cat || x.tags.split(' ').some(t => t.length > 3 && g.tags.split(' ').includes(t))))
      .sort((a, b) => (b.cat === g.cat) - (a.cat === g.cat) || a.lv - b.lv).slice(0, 4);
    const showable = g.steps.some(s => s[1]);
    return `<button class="gback" data-v="${P ? 'path:' + P.id : 'cat:' + g.cat}">${svg(I.back)}${P ? P.t : c.label}</button>
      <div class="ghead" style="--h:${HUE[g.cat]}"><span class="gcat big">${icoOf(g.cat)}</span><div><h2>${g.t}</h2><p>${g.d}</p><div class="gfoot">${tags(g)}</div></div></div>
      <div class="gacts">${showable ? `<button class="tb primary" data-coach="${id}"${P ? ` data-in="${P.id}"` : ''}>${svg(I.show)}Show me on the editor</button>` : ''}
        ${g.demo ? `<button class="tb" data-demo="${id}">${svg(I.play)}Watch the demo</button>` : ''}
        <button class="tb${did.has(id) ? ' on' : ''}" data-mark="${id}">${svg(I.check)}${did.has(id) ? 'Done' : 'Mark as done'}</button></div>
      <ol class="gsteps">${g.steps.map(([t], i) => `<li><em>${i + 1}</em><span>${t}</span></li>`).join('')}</ol>
      ${g.tip ? `<div class="gtipbox">${svg(I.bulb)}<span>${g.tip}</span></div>` : ''}
      ${nextG ? `<h3 class="gh">Next in ${P.t}</h3><div class="ggrid">${card(nextG).replace('data-g=', `data-in="${P.id}" data-g=`)}</div>` : ''}
      ${related.length ? `<h3 class="gh">Related</h3><div class="ggrid">${related.map(card).join('')}</div>` : ''}`;
  }
  function resultsView(q) {
    const rs = search(q),words=q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean),paths=words.length?PATHS.filter(P=>words.every(w=>P.t.toLowerCase().includes(w))):[];
    return `<div class="ghead"><div><h2>${rs.length||paths.length?`${rs.length} guide${rs.length===1?'':'s'}${paths.length?` · ${paths.length} path${paths.length===1?'':'s'}`:''} for “${esc(q)}”`:`Nothing for “${esc(q)}” yet`}</h2>
      <p>${rs.length||paths.length?'Best match first.':'Try another word, or the name of the tool you used before.'}</p></div></div>
      ${paths.length?`<h3 class="gh">Paths</h3><div class="ggrid paths">${paths.map(pathCard).join('')}</div>`:''}<div class="ggrid">${rs.slice(0,40).map(card).join('')}</div>`;
  }

  // Show the actual clicked item's name and safe usage, then link authored
  // lessons. A nearby lesson is not presented as if it documents every setting.
  function contextView() {
    const C = context || {}, exact = (C.guides || []).map(id => byId[id]).filter(Boolean);
    const words = (C.label || '').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>3 && !['click','button','setting','workspace','control','area','edit'].includes(w));
    const matches = !exact.length && words.length ? search(words.join(' ')).filter(g=>words.some(w=>g.t.toLowerCase().split(/[^a-z0-9]+/).includes(w))).slice(0,3) : [];
    const primary = exact[0], related = [...exact.slice(1), ...matches];
    return `<button class="gback" data-v="home">${svg(I.back)}Guide library</button>
      <div class="ghead" style="--h:#4c8dff"><span class="gcat big">${svg(I.bulb)}</span><div><span class="gkick">Context help · ${esc(C.area || 'Editor')}</span><h2>${esc(C.label || 'Workspace')}</h2><p>${esc(C.description || 'This item is part of the editor. Clicking it in Help mode has not activated it.')}</p></div></div>
      <div class="gtipbox">${svg(I.check)}<span>Nothing was changed by your click. Close this guide to return to the same editor state.</span></div>
      ${C.steps?.length ? `<h3 class="gh">How to use it</h3><ol class="gsteps">${C.steps.map((t,i)=>`<li><em>${i+1}</em><span>${esc(t)}</span></li>`).join('')}</ol>` : ''}
      ${primary ? `<h3 class="gh">Learn with a walkthrough</h3><div class="ggrid">${card(primary)}</div><ol class="gsteps">${primary.steps.slice(0,3).map(([t],i)=>`<li><em>${i+1}</em><span>${t}</span></li>`).join('')}</ol><div class="gacts"><button class="tb primary" data-g="${primary.id}">Open full guide</button></div>` : '<p class="gnote">There is not a dedicated lesson mapped to this exact control yet. The explanation above comes from the control and its actual editor context.</p>'}
      ${related.length ? `<h3 class="gh">Related lessons</h3><div class="ggrid">${related.map(card).join('')}</div>` : ''}
      <div class="gacts"><button class="tb" data-v="home">Browse every guide</button></div>`;
  }
  function openContext(value) { context = value; open('context'); }
  function go(v, inPath = null) {
    if (!wrap) return; view = v; from = inPath;
    const body = wrap.querySelector('.gbody'), [kind, id] = v.split(':');
    body.innerHTML = kind === 'home' ? home() : kind === 'paths' ? pathsView() : kind === 'path' ? pathView(id) : kind === 'cat' ? catView(id)
      : kind === 'guide' ? guideView(id, inPath) : kind === 'q' ? resultsView(v.slice(2)) : kind === 'context' ? contextView() : home();
    wrap.classList.toggle('context-guide', kind === 'context' || !!context);
    wrap.querySelectorAll('.gnav [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === v
      || (kind === 'guide' && b.dataset.v === 'cat:' + byId[id]?.cat) || (kind === 'path' && b.dataset.v === 'paths')));
    if (kind !== 'q') body.scrollTop = 0;
  }
  function open(where = 'home') {
    if (wrap) return go(where.includes(':') || ['home', 'paths','context'].includes(where) ? where : 'guide:' + where);
    coach.stop(); UI?.close?.();
    wrap = document.createElement('div'); wrap.className = 'modal-wrap glibwrap';
    wrap.innerHTML = `<div class="modal glib" role="dialog" aria-label="Guide library"><aside class="gside"><div class="gtitle">Guide library</div>${nav()}</aside>
      <section class="gbody"></section><button class="ib gx" title="Close (Esc)" aria-label="Close">${svg(I.x)}</button></div>`;
    document.body.appendChild(wrap);
    const inp = wrap.querySelector('.gsearch input');
    inp.oninput = () => { const q = inp.value.trim(); q ? go('q:' + q) : go('home'); };
    inp.onkeydown = e => { if (e.key === 'Enter') { const exact=PATHS.find(P=>P.t.toLowerCase()===inp.value.trim().toLowerCase()); if(exact){inp.value='';go('path:'+exact.id);return;}const b = wrap.querySelector('.gbody [data-g]'); if (b) open(b.dataset.g); } };
    wrap.addEventListener('click', e => {
      if (e.target === wrap || e.target.closest('.gx')) return close();
      const t = e.target.closest('[data-v],[data-g],[data-p],[data-coach],[data-demo],[data-mark]'); if (!t) return;
      const inPath = t.dataset.in || null;
      if (t.dataset.v) { inp.value = ''; go(t.dataset.v); }
      else if (t.dataset.g) go('guide:' + t.dataset.g, inPath || (view.startsWith('path:') ? view.slice(5) : null));
      else if (t.dataset.p) go('path:' + t.dataset.p);
      else if (t.dataset.coach) { close(); coach.start(t.dataset.coach, inPath); }
      else if (t.dataset.demo) demo(t.dataset.demo);
      else if (t.dataset.mark) { markDone(t.dataset.mark, !did.has(t.dataset.mark)); refreshNav(); go(view, from); }
    });
    const keys = e => {
      if (!wrap) return removeEventListener('keydown', keys, true);
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (inp.value && document.activeElement === inp) { inp.value = ''; go('home'); } else close(); }
      else if (e.key === '/' && document.activeElement !== inp) { e.preventDefault(); inp.focus(); }
    };
    addEventListener('keydown', keys, true);
    go(where.includes(':') || ['home', 'paths','context'].includes(where) ? where : 'guide:' + where);
    setTimeout(() => inp.focus(), 30);
  }
  function refreshNav() { const s = wrap?.querySelector('.gside'); if (!s) return; const q = s.querySelector('input').value;
    s.innerHTML = `<div class="gtitle">Guide library</div>${nav()}`; const inp = s.querySelector('input'); inp.value = q;
    inp.oninput = () => { const v = inp.value.trim(); v ? go('q:' + v) : go('home'); }; }
  function close() { wrap?.remove(); wrap = null; context = null; }

  // ----- the coach: a guide shown step by step over the editor itself -----
  const coach = (() => {
    let g = null, inPath = null, i = 0, card = null, spot = null, raf = 0, met = 0, leaving = 0, lastPoll = 0, keyAt = 0, helped = 0, t0 = 0, live = '';
    const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const opts = s => s?.[4] || {};
    const MD = () => typeof Modeler !== 'undefined' && Modeler.on ? Modeler : null;
    // a key as the steps name it: G, 3, Enter, Shift+D, Alt+H, ArrowLeft, ?
    const keyName = e => { if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return null; if (e.key === '?') return '?';
      let b = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^(Digit|Numpad)[0-9]$/.test(e.code) ? e.code.slice(-1) : e.code === 'NumpadDecimal' ? '.' : e.code === 'NumpadEnter' ? 'Enter' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      return (e.metaKey || e.ctrlKey ? 'Mod+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey && (/^[A-Z]$/.test(b) || b.length > 1) ? 'Shift+' : '') + b; };
    const capOf = k => k.replace('Mod+', MAC ? '⌘ ' : 'Ctrl ').replace('Alt+', MAC ? '⌥ ' : 'Alt ').replace('Shift+', '⇧ ').replace('Enter', MAC ? 'Return' : 'Enter')
      .replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('ArrowUp', '↑').replace('ArrowDown', '↓');
    function keyWatch(e) {
      if (!g || !card || met) return; const ks = opts(g.steps[i]).keys; if (!ks) return;
      const k = keyName(e); if (!k) return;
      if (k === ks[keyAt]) keyAt++; else if (k === ks[0]) keyAt = 1; else if (keyAt && !/^[0-9.]$/.test(k)) keyAt = 0;
      paintKeys();
    }
    function paintKeys() { card?.querySelectorAll('.gckeys kbd').forEach((el, n) => { el.classList.toggle('on', n < keyAt); el.classList.toggle('next', n === keyAt); }); }
    // the live check under the step: what you made against what is wanted, row by row
    function paintLive(o) {
      const el = card?.querySelector('.gclive'); if (!el || !o.check) return;
      let rows = []; try { rows = o.check() || []; } catch { rows = []; }
      const h = rows.map(([label, ok, now, want]) => `<div class="gcrow${ok ? ' ok' : ''}"><i>${ok ? '✓' : ''}</i><span>${label}</span>${now != null ? `<b>${now}</b>` : ''}${want != null && !ok ? `<em>wants ${want}</em>` : ''}</div>`).join('');
      if (h !== live) { live = h; el.innerHTML = h; }
    }
    function paintGhosts(o) { const md = MD(); if (!md?.ghosts) return; let list = []; try { list = o.ghost ? o.ghost() || [] : []; } catch { list = []; } md.ghosts(list); }
    function burst() {
      const p = card?.querySelector('p'); if (!p) return; const b = document.createElement('span'); b.className = 'gcburst';
      const cols = ['#57d26a', '#7fd1a8', '#f2c94c', '#4c8dff', '#ff8fb3'];
      for (let n = 0; n < 14; n++) { const a = n / 14 * Math.PI * 2, r = 30 + (n % 3) * 14, it = document.createElement('i');
        it.style.cssText = `--x:${Math.cos(a) * r}px;--y:${Math.sin(a) * r}px;--c:${cols[n % cols.length]}`; b.appendChild(it); }
      p.style.position = 'relative'; p.appendChild(b); setTimeout(() => b.remove(), 800);
    }
    const target = s => { try { const w = s?.[1]; const el = typeof w === 'function' ? w() : w ? document.querySelector(w) : null;
      if (!el || !el.getClientRects().length) return null; const r = el.getBoundingClientRect(); return r.width && r.height ? { el, r } : null; } catch { return null; } };
    function start(id, path = null, at = 0) {
      stop(); g = byId[id]; if (!g) return; inPath = path; i = 0; helped = 0; t0 = performance.now();
      // a modelling guide happens in Model mode (the first one teaches the way in)
      if (g.cat === 'model' && g.id !== 'model-first' && !document.body.classList.contains('mode-model') && typeof setMode === 'function') setMode('model');
      card = document.createElement('div'); card.className = 'gcoach'; card.style.setProperty('--h', HUE[g.cat]);
      spot = document.createElement('div'); spot.className = 'gspot';
      document.body.append(spot, card);
      card.addEventListener('click', e => {
        const b = e.target.closest('[data-c]'); if (!b) return; const a = b.dataset.c;
        if (a === 'x') stop(); else if (a === 'back') step(i - 1); else if (a === 'next') step(i + 1);
        else if (a === 'do') { const s = g.steps[i]; helped = 2; try { s[3]?.(); } catch (err) { console.error(err); }
          if (!s[2]) setTimeout(() => g && step(i + 1), 450); }
        else if (a === 'hint') { const h = card.querySelector('.gchint'); if (h) { h.hidden = false; b.remove(); helped = Math.max(helped, 1); place(); } }
        else if (a === 'lib') { const id = g.id, p = inPath; stop(); open(p ? 'path:' + p : 'guide:' + id); }
        else if (a === 'after') { const n = b.dataset.g, p = inPath; start(n, p); }
      });
      addEventListener('keydown', esc1, true); addEventListener('keydown', keyWatch, true);
      step(Math.min(+at || 0, g.steps.length - 1)); loop();
    }
    const esc1 = e => { if (e.key === 'Escape' && g && !document.querySelector('.modal-wrap, .palette, .menu, .sced .mtype:not([hidden]), .sced .mkeysheet')) stop(); };
    function step(n) {
      if (!g) return;
      if (n >= g.steps.length) return finish();
      i = Math.max(0, n); met = 0; keyAt = 0; live = ''; clearTimeout(leaving);
      const s = g.steps[i], o = opts(s);
      try { o.enter?.(); } catch (err) { console.error(err); }   // a step can note where things stand as it starts
      const t = target(s);
      t?.el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      const last = i === g.steps.length - 1;
      card.classList.remove('met', 'fin');
      card.innerHTML = `<div class="gctop"><span class="gcat">${icoOf(g.cat)}</span><b>${g.t}</b><button class="ib" data-c="x" title="Stop (Esc)" aria-label="Stop">${svg(I.x)}</button></div>
        <div class="gcdots">${g.steps.map((_, n) => `<i class="${n < i ? 'on' : n === i ? 'now' : ''}"></i>`).join('')}<em>Step ${i + 1} of ${g.steps.length}</em></div>
        <p>${s[0]}</p>
        ${o.keys ? `<div class="gckeys" title="Press these keys">${o.keys.map(k => `<kbd>${capOf(k)}</kbd>`).join('')}</div>` : ''}
        <div class="gclive"></div>${o.hint ? `<p class="gchint" hidden>${o.hint}</p>` : ''}
        <div class="gcacts">${i ? `<button class="tb" data-c="back">Back</button>` : '<span></span>'}<span class="gcgap"></span>
          ${o.hint ? '<button class="tb" data-c="hint">Hint</button>' : ''}${s[3] ? '<button class="tb" data-c="do">Do it for me</button>' : ''}
          <button class="tb primary" data-c="next">${last ? 'Finish' : s[2] || o.keys ? 'Skip' : 'Next'}</button></div>`;
      paintKeys(); paintLive(o); paintGhosts(o);
      place();
    }
    function finish() {
      markDone(g.id); MD()?.ghosts([]);
      const won = handsOn(g) ? Math.max(1, 3 - helped) : 0, secs = Math.round((performance.now() - t0) / 1000);
      if (won) keepStars(g.id, won);
      const starRow = won ? `<div class="gcstars">${[1, 2, 3].map(n => `<i class="${n <= won ? 'on' : ''}">★</i>`).join('')}<em>${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}${won === 3 ? ', no help at all' : won === 2 ? ', with a hint' : ''}</em></div>` : '';
      const P = inPath && PATHS.find(x => x.id === inPath), at = P ? P.g.indexOf(g.id) : -1, nx = P && P.g[at + 1] ? byId[P.g[at + 1]] : null;
      const rel = !P && GUIDES.find(x => x.cat === g.cat && x.id !== g.id && !did.has(x.id));
      card.classList.add('fin'); spot.classList.add('off');
      card.innerHTML = `<div class="gctop"><span class="gcat">${svg(I.check)}</span><b>${g.t}: done</b><button class="ib" data-c="x" title="Close (Esc)" aria-label="Close">${svg(I.x)}</button></div>
        ${starRow}<p>${won && won < 3 ? 'Do it again with no help for all three stars. ' : ''}${P ? (nx ? `That is ${at + 1} of ${P.g.length} in ${P.t}. Next up:` : `That finishes ${P.t}. You made a whole thing.`) : rel ? 'Want the next one in this topic?' : 'Nice work.'}</p>
        <div class="gcacts"><button class="tb" data-c="lib">Library</button>${won && won < 3 ? `<button class="tb" data-c="after" data-g="${g.id}">Again</button>` : ''}<span class="gcgap"></span>
          ${nx ? `<button class="tb primary" data-c="after" data-g="${nx.id}">${nx.t}</button>` : rel ? `<button class="tb primary" data-c="after" data-g="${rel.id}">${rel.t}</button>` : ''}</div>`;
      if (!nx && !rel) setTimeout(() => card?.classList.contains('fin') && stop(), 6000);
      place();
    }
    // where the card goes: beside what the step means, never over it, always fully on screen with room round it
    function place() {
      if (!card) return;
      const s = g?.steps[i], t = card.classList.contains('fin') ? null : target(s), M = 14, E = 12, cw = card.offsetWidth, ch = card.offsetHeight, vw = innerWidth, vh = innerHeight;
      const fits = (x, y) => x >= E && y >= E && x + cw <= vw - E && y + ch <= vh - E;
      let x, y;
      if (t) {
        const r = t.r, cy = Math.min(Math.max(E, r.top), vh - E - ch), cx = Math.min(Math.max(E, r.left), vw - E - cw);
        const tries = [[r.right + M, cy], [r.left - M - cw, cy], [cx, r.bottom + M], [cx, r.top - M - ch]];
        const ok = tries.find(([a, b]) => fits(a, b));
        if (ok) [x, y] = ok; else { x = Math.min(r.right, vw) - cw - 16; y = Math.max(r.top, 0) + 16; }
        spot.classList.remove('off');
        const l = Math.max(3, r.left - 5), tp = Math.max(3, r.top - 5), rr = Math.min(vw - 3, r.right + 5), b = Math.min(vh - 3, r.bottom + 5);
        Object.assign(spot.style, { left: l + 'px', top: tp + 'px', width: Math.max(0, rr - l) + 'px', height: Math.max(0, b - tp) + 'px' });
      } else {
        spot.classList.add('off');
        x = (vw - cw) / 2; y = vh - ch - 96;
      }
      card.style.left = Math.round(Math.min(Math.max(E, x), vw - E - cw)) + 'px';
      card.style.top = Math.round(Math.min(Math.max(E, y), vh - E - ch)) + 'px';
    }
    // each frame: follow the control as panels redraw, and see whether the step has been done
    function loop() {
      raf = requestAnimationFrame(loop); if (!g || !card) return;
      place();
      const now = performance.now(); if (now - lastPoll < 200 || card.classList.contains('fin')) return; lastPoll = now;
      const s = g.steps[i], o = opts(s); if (met) return;
      paintLive(o); paintGhosts(o);
      if (!s[2] && !o.keys) return;
      let ok = false; try { ok = s[2] ? !!s[2]() : keyAt >= o.keys.length; } catch { ok = false; }
      if (ok) { met = 1; keyAt = o.keys?.length || 0; paintKeys(); card.classList.add('met'); const p = card.querySelector('p'); if (p) p.insertAdjacentHTML('afterbegin', `<span class="gcok">${svg(I.check)}</span>`);
        burst(); leaving = setTimeout(() => g && step(i + 1), 1100); }
    }
    function stop() { cancelAnimationFrame(raf); clearTimeout(leaving); card?.remove(); spot?.remove(); card = spot = null; g = null; removeEventListener('keydown', esc1, true); removeEventListener('keydown', keyWatch, true);
      if (typeof Modeler !== 'undefined') Modeler.ghosts?.([]); }
    // where the coach is, so a reload can pick the guide up at the same step (with any help already used)
    const where = () => g && card ? { id: g.id, i, path: inPath, helped, secs: Math.round((performance.now() - t0) / 1000) } : null;
    function resume(w) { if (!w || !byId[w.id]) return; start(w.id, w.path, w.i); helped = +w.helped || 0; t0 = performance.now() - (+w.secs || 0) * 1000; }
    return { start, stop, resume, get where() { return where(); }, get on() { return !!g; } };
  })();

  // ----- demos: built in a sandbox, so your project is left exactly as it was unless you add the demo to it -----
  let box = null, dbar = null;
  async function demo(id) {
    const g = byId[id]; if (!g?.demo || box?.loading) return;
    coach.stop();
    if (box) leave(false, true);
    // The current 3D editor is a separate overlay. Close it while it still
    // points to the user's project, not after replacing S with the demo.
    const mode = S.mode, wasPlaying = playing;
    const scene = typeof SceneEd !== 'undefined' && SceneEd.open_ ?
      { layer: SceneEd.layer?.id, part: SceneEd.selectedId, view: SceneEd.api.view,
        modelView: mode === 'model' ? Modeler.view : null,
        cam: SceneEd.api.cam?.position.clone(), target: SceneEd.api.orbit?.target.clone(), fov: SceneEd.api.cam?.fov } : null;
    // Closing a 3D editor can commit a pending view/edit and change history,
    // dirty state or selection. Capture the user project BEFORE that transition.
    const d = box = { g, S: structuredClone(S), hist: hist.slice(), hi, time, sel, selKey, selKeys: [...selKeys], multi: new Set(multi), selClip, tab, freshLayer, dirty, wasPlaying, scene, loading: true,
      zoom, openRows: new Set(openRows) };
    // Capture the recovery record synchronously, before closing the editor.
    // Keep.save snapshots before its first await; stop prevents a demo save.
    if (typeof Keep !== 'undefined' && Keep.on) {
      try { Promise.resolve(Keep.save()).catch(e => console.warn('Could not keep the project before the demo', e)); } catch (e) { console.warn(e); }
      Keep.stop();
    }
    if (playing) togglePlay();
    if (mode === 'model') setMode('video');
    else if (scene) SceneEd.close(true);
    close();
    S = { w: d.S.w, h: d.S.h, bg: '#ffffff', dur: 5, layers: [], assets: {}, markers: [], sounds: {}, audioTracks: [] };
    hist = [snapshot()]; hi = 0; sel = null; selKey = null; selKeys = []; multi = new Set(); selClip = null; freshLayer = null; time = 0;
    openRows = new Set();
    // Leave uid monotonic so adding the demo cannot collide with project IDs.
    document.body.classList.add('gdemo');
    $('#app').inert = true;
    showBar(g, true); status('Preparing the demo… Your project is kept separately.');
    try {
      // Let the loading bar paint before a software-rendered 3D world is built.
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      setMode('video'); await g.demo();
      sel = null; selKey = null; selKeys = []; multi = new Set(); selClip = null; time = 0;
      refresh(true, false); updateHistoryButtons();
      d.loading = false;
      $('#app').inert = false;
      showBar(g); status(`Demo: ${g.t}. Your project is safe and unchanged.`);
      setTimeout(() => { if (box === d && !playing && !S.mode) togglePlay(); }, 120);
    } catch (error) {
      console.error(error);
      d.loading = false;
      $('#app').inert = false;
      if (box === d) leave(false, true);
      open('guide:' + id);
      status(`Could not open this demo: ${error.message || error}`);
      UI.alert('Could not open the demo', `${error.message || error}
Your project was restored unchanged.`);
    }
  }
  function showBar(g, loading = false) {
    dbar?.remove(); dbar = document.createElement('div'); dbar.className = 'gdemobar'; dbar.style.setProperty('--h', HUE[g.cat]);
    dbar.innerHTML = `<span class="gcat">${icoOf(g.cat)}</span><span class="gdtx"><em>${loading ? 'Preparing demo' : 'Demo'}</em><b>${g.t}</b></span>
      <button class="tb" data-d="replay" ${loading ? 'disabled' : ''}>${svg(I.play)}Replay</button><button class="tb" data-d="guide" ${loading ? 'disabled' : ''}>Read the guide</button>
      <button class="tb" data-d="add" ${loading ? 'disabled' : ''}>Add to my project</button><button class="tb primary" data-d="back" ${loading ? 'disabled' : ''}>Back to my project</button>`;
    dbar.onclick = e => { const b = e.target.closest('[data-d]'); if (!b || box?.loading) return; const a = b.dataset.d;
      if (a === 'replay') { seek(0); if (!playing) togglePlay(); }
      else if (a === 'add') { leave(true); markDone(g.id); }
      else if (a === 'back') leave(false);
      else if (a === 'guide') { leave(false); open('guide:' + g.id); } };
    document.body.appendChild(dbar); placeBar();
  }
  function placeBar() { if (!dbar) return; const r = document.querySelector('#stage')?.getBoundingClientRect(); if (!r) return;
    dbar.style.left = Math.round(r.left + r.width / 2) + 'px'; dbar.style.top = Math.round(r.top + 12) + 'px'; }
  addEventListener('resize', placeBar);
  // back to their project; with add, the demo's layers join it as one change that undo takes back
  const addedOf = m => { const n = m.layers.length, t = m.audioTracks?.length || 0;
    return [n || !t ? `${n} layer${n === 1 ? '' : 's'}` : '', t ? `${t} sound track${t === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and '); };
  function leave(add = false, quiet = false) {
    const d = box; if (!d || d.loading) return;
    // The final playback stop can commit a demo edit. Keep sandbox ownership
    // until the original document and its undo steps are restored, so that
    // periodic media/history cache pruning never mistakes the user's original
    // sources for unused demo media.
    if (playing) togglePlay();
    const made = S;
    S = d.S; hist = d.hist; hi = d.hi; time = d.time; sel = d.sel; selKey = d.selKey; selKeys = d.selKeys;
    multi = d.multi; selClip = d.selClip; tab = d.tab; freshLayer = d.freshLayer; zoom = d.zoom; openRows = d.openRows;
    box = null;
    if (add) {
      const empty = !S.layers.length;
      S.layers.push(...made.layers); S.dur = Math.max(S.dur, made.dur);
      if (empty) S.bg = made.bg;
      for (const [k, v] of Object.entries(made)) if (!(k in S) && !['mode'].includes(k)) S[k] = v;
      Object.assign(S.assets ||= {}, made.assets || {});
      Object.assign(S.sounds ||= {}, made.sounds || {});                      // a sound demo's tracks come too
      if (made.audioTracks?.length) (S.audioTracks ||= []).push(...made.audioTracks);
      sel = made.layers.at(-1)?.id ?? sel;
    }
    setMode(S.mode || 'video'); refresh(true, add); updateHistoryButtons(); if (!add) setDirty(d.dirty);
    if (d.scene) {
      if (S.mode !== 'model') { const layer = S.layers.find(L => L.id === d.scene.layer); if (layer) SceneEd.open(layer); }
      else if (d.scene.modelView) Modeler.look(d.scene.modelView);
      if (SceneEd.open_) {
        const a = SceneEd.api;
        if (a.cam && d.scene.cam && d.scene.target) { a.cam.position.copy(d.scene.cam); a.orbit.target.copy(d.scene.target); a.cam.fov = d.scene.fov; a.cam.updateProjectionMatrix(); a.orbit.update(); }
        if (d.scene.view === 'film') SceneEd.setView('film');
        if (d.scene.part) SceneEd.select(d.scene.part);
        SceneEd.redraw();
      }
    }
    if (d.wasPlaying && !playing && !S.mode && !d.scene) togglePlay();
    document.body.classList.remove('gdemo'); dbar?.remove(); dbar = null;
    if (typeof Keep !== 'undefined' && Keep.on) { Keep.start(); Keep.later(); }
    if (!quiet) status(add ? `Added the ${d.g.t} demo to your project (${addedOf(made)}). Undo takes it out.` : 'Back to your project, just as it was');
  }
  // anything that saves or replaces the project first leaves the sandbox, so a demo is never saved over their work
  const _save = save; save = async (...a) => { if (box?.loading) return status('Wait for the demo to finish preparing.'); if (box) leave(false); return _save(...a); };
  const _reset = resetHistory; resetHistory = (...a) => { if (box && !box.loading) { box = null; document.body.classList.remove('gdemo'); dbar?.remove(); dbar = null;
    if (typeof Keep !== 'undefined' && Keep.on) Keep.start(); } return _reset(...a); };
  addEventListener('keydown', e => { if (box && e.key === 'Escape' && !document.querySelector('.modal-wrap, .palette, .menu')) { e.preventDefault(); leave(false); } }, true);

  // ----- for the command palette: every guide by name -----
  const items = () => [{ label: 'Guide library', group: 'Help', run: () => open() },
    ...GUIDES.map(g => ({ label: `Guide: ${g.t}`, group: catOf[g.cat]?.label || 'Guide', run: () => open('guide:' + g.id) })),
    ...PATHS.map(P => ({ label: `Guide path: ${P.t}`, group: 'Guide paths', run: () => open('path:' + P.id) }))];

  return { open, openContext, close, demo, leave, items, coach, search, GUIDES, PATHS, get inDemo() { return !!box; }, get demoId() { return box?.g.id || null; }, get done() { return [...did]; } };
})();
