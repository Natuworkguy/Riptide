// ---------- screens and prototypes ----------
// A frame is a screen of an app or a site. Add screen puts a new one beside the others; anything dropped on a screen
// goes into it. Any layer can link to another screen (when it is tapped, while it is hovered, or after a wait on a
// screen), and Present plays the screens full size with their animations, to click through as the real thing.
// Copy as CSS gives the styles of a screen and what is in it, for whoever builds it.
// Each screen can set the font and the text alignment of all the text on it (new text that goes in takes them), keep
// what is on it centred (the frame's Centre), and let its background show through (the frame's Fill %); Save as PNG
// keeps a see-through background see-through.
const Proto = (() => {
  const SIZES = [['phone', 'Phone', 393, 852], ['phonel', 'Large phone', 430, 932], ['tablet', 'Tablet', 834, 1194],
    ['laptop', 'Laptop', 1280, 832], ['desktop', 'Desktop', 1440, 1024], ['watch', 'Watch', 205, 251]];
  const GAP = 80, MAX = 8192;
  const TRIGGERS = [['tap', 'Tap'], ['hover', 'While hovering'], ['after', 'After a wait']];
  const ACTIONS = [['go', 'Go to a screen'], ['back', 'Go back'], ['link', 'Open a link']];
  const HOW = [['instant', 'Instant'], ['dissolve', 'Dissolve'], ['smart', 'Smart animate'], ['slide', 'Slide in'], ['push', 'Push'], ['out', 'Slide out']];
  // which way the new screen moves; named by where it comes from
  const DIRS = [['left', 'From the right'], ['right', 'From the left'], ['up', 'From below'], ['down', 'From above']];
  const REV = { left: 'right', right: 'left', up: 'down', down: 'up' };
  const CENTRES = ['none', 'x', 'y', 'both'], ALIGNS = ['left', 'center', 'right', 'justify'];
  const clampPct = v => Math.max(0, Math.min(100, Math.round(+v || 0)));
  const nameIn = (list, v) => (list.find(x => x[0] === v) || list[0])[1];
  const r2 = v => Math.round(v * 100) / 100;

  const isScreen = L => holds(L) && L.parent == null;
  const screens = () => S.layers.filter(isScreen);
  const byId = id => S.layers.find(l => l.id === +id) || null;
  const screenById = id => { const L = byId(id); return isScreen(L) ? L : null; };
  // in reading order: top to bottom, then left to right
  const ordered = () => screens().map(G => ({ G, b: canvasBox(G) })).sort((a, b) => (a.b.y - a.b.ey) - (b.b.y - b.b.ey) || (a.b.x - a.b.ex) - (b.b.x - b.b.ex)).map(x => x.G);

  // ---------- screens ----------
  // the canvas grows to the right and down to fit, never moving what is on it
  function grow(W, H) {
    const w = Math.min(MAX, Math.max(S.w, Math.ceil(W))), h = Math.min(MAX, Math.max(S.h, Math.ceil(H)));
    if (w === S.w && h === S.h) return false;
    S.w = w; S.h = h; return true;
  }
  function addScreen(kind = 'phone', o = {}) {
    const size = SIZES.find(s => s[0] === kind) || SIZES[0], label = size[1];
    const w = Math.max(16, Math.round(+o.w || size[2])), h = Math.max(16, Math.round(+o.h || size[3]));
    const list = screens();
    let x, y;                                              // its top left corner
    if (o.x != null && o.y != null) { x = +o.x - w / 2; y = +o.y - h / 2; }
    else if (list.length) {
      const bs = list.map(G => canvasBox(G));
      x = Math.max(...bs.map(b => b.x + b.ex)) + GAP; y = Math.min(...bs.map(b => b.y - b.ey));
      if (x + w + GAP > MAX) { x = GAP; y = Math.max(...bs.map(b => b.y + b.ey)) + GAP; }
    } else {
      // the first screen goes beside whatever is on the canvas already
      const rest = S.layers.filter(L => L.parent == null && L.type !== 'camera' && L.type !== 'world' && visibleAt(L, time)).map(L => canvasBox(L));
      x = rest.length ? Math.max(GAP, Math.max(...rest.map(b => b.x + b.ex)) + GAP) : GAP; y = GAP;
      if (x + w + GAP > MAX) x = GAP;
    }
    x = Math.round(x); y = Math.round(y);
    const grew = grow(x + w + GAP, y + h + GAP);
    const n = list.filter(G => G.screen === size[0]).length + 1;
    const G = makeLayer('group', { x: x + w / 2, y: y + h / 2, w, h, ax: x + w / 2, ay: y + h / 2, w0: w, h0: h, fill: '#8b8b98',
      frame: true, ffill: o.fill || '#ffffff', fradius: Math.max(0, +o.radius || 0), clip: true, layout: 'none', pad: 0, hug: false }, o.name || `${label} ${n}`);
    G.screen = size[0];
    if (o.fopacity != null) G.p.fopacity = clampPct(o.fopacity);
    if (o.center && CENTRES.includes(o.center)) G.p.center = o.center;
    if (o.font) G.sfont = String(o.font);
    if (o.align && ALIGNS.includes(o.align)) G.salign = o.align;
    if (!list.length && S.protoStart == null) S.protoStart = G.id;
    setSelection([G.id]); freshLayer = G.id; refresh();
    status(`Added ${G.name}, ${w}×${h}${grew ? `; the canvas grew to ${S.w}×${S.h} to fit it` : ''}`);
    return G;
  }
  // a new screen the size of the one selected, or of the last one added
  function nextScreen() {
    const F = frameOfLayer(cur()) || ordered().at(-1);
    if (!F) return addScreen('phone');
    const o = state(F, time); return addScreen(F.screen || 'phone', { w: o.w, h: o.h, fill: isColor(F.p.ffill) || isVar(F.p.ffill) ? F.p.ffill : undefined, radius: F.p.fradius,
      fopacity: F.p.fopacity, center: F.p.center, font: F.sfont, align: F.salign });
  }
  function setStart(G) { if (!isScreen(G)) return status('Select a screen first'); S.protoStart = G.id; refresh(); status(`The prototype starts on ${G.name}`); }
  const startScreen = () => screenById(S.protoStart) || ordered()[0] || null;

  // ---------- the screen's own look: its text, its background ----------
  const texts = G => groupKids(G).filter(L => L.type === 'text');
  // what all its text shares, or null when they differ (and the screen's own choice when it has no text yet)
  function shared(G, k, own) { const vs = [...new Set(texts(G).map(L => L.p[k] ?? DEFAULTS[k]))];
    return vs.length === 1 ? vs[0] : vs.length ? null : own ?? DEFAULTS[k]; }
  function setFont(G, v) {
    G.sfont = v; const ls = texts(G);
    for (const L of ls) { L.p.font = v; Fonts.ensure(v, L.p.weight, L.p.italic); }
    Fonts.ensure(v, 400, false);
    return ls.length;
  }
  function setAlign(G, v) { G.salign = v; const ls = texts(G); for (const L of ls) L.p.align = v; return ls.length; }
  // A screen shows what is behind it when it has no fill or its fill is not solid.
  const seeThrough = G => !isColor(state(G, time).ffill) || (state(G, time).fopacity ?? 100) < 100;
  // new text that goes into a screen takes its font and alignment, unless they were already picked for it
  const moved = reparent;
  // eslint-disable-next-line no-global-assign
  reparent = function (L, F) {
    const fresh = L.type === 'text' && groupOf(L) !== F && (L.p.font ?? 'Inter') === 'Inter';
    const r = moved(L, F);
    if (fresh && isScreen(F)) {
      if (F.sfont) { L.p.font = F.sfont; Fonts.ensure(F.sfont, L.p.weight, L.p.italic); }
      if (F.salign && (L.p.align ?? 'center') === 'center') L.p.align = F.salign;
    }
    return r;
  };
  // the screen alone as a PNG, at 2x: a see-through background stays see-through
  async function savePNG(G, k = 2) {
    if (!isScreen(G)) return status('Select a screen first');
    await Fonts.ready(S.layers);
    const c = shot(G, k, true), blob = await new Promise(r => c.toBlob(r, 'image/png'));
    if (!blob) return status('This browser could not make the PNG');
    const name = `${slug(G.name)}.png`, a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    status(`Saved ${name} · ${c.width}×${c.height}${seeThrough(G) ? ' · see-through background' : ''}`);
  }
  function screenHTML(G) {
    const font = shared(G, 'font', G.sfont), al = shared(G, 'align', G.salign), n = texts(G).length;
    const fontLabel = font == null ? 'Mixed' : font, alLabel = al == null ? 'Mixed' : nameIn(TEXT_ALIGNS, al);
    return `<div class="sec screen"><div class="sech">Screen</div><div class="grid">
      <div class="row wide"><label>Font</label><button class="selectbtn" data-smenu="font" title="The font of all the text on this screen, and of new text put on it"><span${font ? ` style="font-family:${esc(Fonts.stack(font))}"` : ''}>${esc(fontLabel)}</span>${ICON.chev}</button></div>
      <div class="row wide"><label>Text</label><button class="selectbtn" data-smenu="align" title="How all the text on this screen lines up"><span>${esc(alLabel)}</span>${ICON.chev}</button></div></div>
      <div class="btnrow wide"><button class="tb small" data-spng title="Save this screen as a PNG, 2x">Save as PNG</button></div>
      <p class="note">${n ? `Font and Text change all ${n} text layer${n > 1 ? 's' : ''} on it.` : 'Text you put on it takes this font.'} Centre and Fill % are under Frame; with Fill % below 100, the background shows through, also in the PNG.</p></div>`;
  }
  function wireScreen(Pn) {
    Pn.addEventListener('click', e => {
      const b = e.target.closest('button'); const G = cur(); if (!b || !G || !b.closest('.screen') || !isScreen(G)) return;
      if (b.dataset.spng !== undefined) return savePNG(G);
      if (b.dataset.smenu === 'font') {
        Fonts.preview();
        UI.menu(b, Fonts.items(S.fonts || []), shared(G, 'font', G.sfont) || '', v => { const n = setFont(G, v); refresh(); status(`${G.name}: ${v}${n ? ` on ${n} text layer${n > 1 ? 's' : ''}` : ''}`); },
          it => `<b style="font-family:${esc(Fonts.previewStack(it.value))};width:26px;font-weight:600">Aa</b>`);
      }
      if (b.dataset.smenu === 'align')
        UI.menu(b, TEXT_ALIGNS.map(([value, label]) => ({ value, label })), shared(G, 'align', G.salign) || '', v => { const n = setAlign(G, v); refresh(); status(`${G.name}: text ${nameIn(TEXT_ALIGNS, v).toLowerCase()}${n ? `, ${n} layer${n > 1 ? 's' : ''}` : ''}`); });
    });
  }

  // ---------- interactions ----------
  // L.proto = [{ on: tap|hover|after, wait (ms, after a wait), act: go|back|link, to (a screen's id), url,
  //   how: instant|dissolve|smart|slide|push|out, dir: left|right|up|down (the way the new screen moves), ms }]
  function link(L, o = {}) {
    const it = { on: o.on || 'tap', act: o.act || 'go', how: o.how || 'slide', dir: o.dir || 'left', ms: o.ms ?? 300 };
    if (it.on === 'after') it.wait = o.wait ?? 800;
    if (it.act === 'go') it.to = o.to ?? nextTarget(L);
    if (it.act === 'link') it.url = o.url || '';
    (L.proto ||= []).push(it); return it;
  }
  // the screen a new link goes to: the next one along from the layer's own
  function nextTarget(L) { const list = ordered(), from = frameOfLayer(L), i = list.indexOf(from);
    return (list.slice(i + 1).find(G => G !== L) || list.find(G => G !== from && G !== L))?.id ?? null; }
  const okURL = u => /^(https?:\/\/|mailto:)/i.test(String(u || '').trim());

  // ---------- the inspector ----------
  function panelHTML(L) {
    if (L.type === 'camera') return '';
    const list = L.proto || [], scr = isScreen(L), started = scr && startScreen() === L;
    const sel = (data, label, value, title = '') => `<div class="row wide"><label>${label}</label><button class="selectbtn" data-pmenu="${data}"${title ? ` title="${title}"` : ''}><span>${esc(value)}</span>${ICON.chev}</button></div>`;
    const rows = list.map((it, i) => {
      const target = it.to != null ? byId(it.to) : null;
      let h = `<div class="grid proto-row" data-proto="${i}">
        <div class="row wide"><label>When</label><button class="selectbtn" data-pmenu="on" title="What starts it"><span>${nameIn(TRIGGERS, it.on)}</span>${ICON.chev}</button><button class="ib" data-pdel title="Remove this interaction">${ICON.trash}</button></div>`;
      if (it.on === 'after') h += `<div class="row"><label data-scrub="50">Wait</label><input data-pwait value="${fmt(it.wait ?? 800)}" inputmode="decimal" spellcheck="false"><em class="unit">ms</em></div>`;
      h += sel('act', 'Then', nameIn(ACTIONS, it.act), 'What happens');
      if (it.act === 'go') {
        h += sel('to', 'Screen', target ? target.name : 'Pick a screen', 'The screen it goes to');
        h += sel('how', 'Animation', nameIn(HOW, it.how), 'How the screen changes');
        if (['slide', 'push', 'out'].includes(it.how)) h += sel('dir', 'Direction', nameIn(DIRS, it.dir));
        if (it.how !== 'instant') h += `<div class="row"><label data-scrub="10">Time</label><input data-pms value="${fmt(it.ms ?? 300)}" inputmode="decimal" spellcheck="false"><em class="unit">ms</em></div>`;
      }
      if (it.act === 'link') h += `<div class="row wide"><label>Link</label><input data-purl value="${esc(it.url || '')}" placeholder="https://" spellcheck="false"></div>`;
      return h + '</div>';
    }).join('');
    const note = scr
      ? (list.length ? 'Present plays the screens full size: click through them, Esc to leave.' : 'Link layers to other screens to make a prototype you can click through. With After a wait here, this screen moves on by itself.')
      : 'Make this layer go to another screen when it is tapped or hovered, then Present to click through the screens.';
    return `${scr ? screenHTML(L) : ''}<div class="sec proto"><div class="sech">Prototype</div>${rows}
      <div class="btnrow wide"><button class="tb small" data-padd>+ Interaction</button><button class="tb small" data-pplay title="Present the prototype  ⇧↵">Present</button></div>
      ${scr ? `<div class="btnrow wide"><button class="tb small${started ? ' on' : ''}" data-pstart>${started ? 'The prototype starts here' : 'Start the prototype here'}</button><button class="tb small" data-pcss title="Copy as CSS  ⌥⌘C">Copy as CSS</button></div>` : ''}
      <p class="note">${note}</p></div>`;
  }
  function wire() {
    const Pn = $('#props'); wireScreen(Pn);
    Pn.addEventListener('click', e => {
      const b = e.target.closest('button'); const L = cur(); if (!b || !L || !b.closest('.proto')) return;
      if (b.dataset.padd !== undefined) { link(L); refresh(); return status(`${L.name}: a new interaction`); }
      if (b.dataset.pplay !== undefined) return present();
      if (b.dataset.pstart !== undefined) return setStart(L);
      if (b.dataset.pcss !== undefined) return copyCSS();
      const row = b.closest('[data-proto]'); if (!row) return;
      const i = +row.dataset.proto, it = L.proto?.[i]; if (!it) return;
      if (b.dataset.pdel !== undefined) { L.proto.splice(i, 1); if (!L.proto.length) delete L.proto; refresh(); return; }
      const m = b.dataset.pmenu, list = l => l.map(([value, label]) => ({ value, label }));
      if (m === 'on') UI.menu(b, list(TRIGGERS), it.on, v => { it.on = v; if (v === 'after') it.wait ??= 800; else delete it.wait; refresh(); });
      if (m === 'act') UI.menu(b, list(ACTIONS), it.act, v => { it.act = v; if (v === 'go') it.to ??= nextTarget(L); if (v === 'link') it.url ??= ''; refresh(); });
      if (m === 'how') UI.menu(b, list(HOW), it.how, v => { it.how = v; refresh(); });
      if (m === 'dir') UI.menu(b, list(DIRS), it.dir, v => { it.dir = v; refresh(); });
      if (m === 'to') {
        const from = frameOfLayer(L), items = ordered().filter(G => G !== from).map(G => ({ value: String(G.id), label: G.name, hint: `${Math.round(G.p.w)}×${Math.round(G.p.h)}` }));
        items.push({ group: 'New', value: '__new', label: 'Add a screen for it', hint: 'the size of this one' });
        UI.menu(b, items, String(it.to), v => {
          if (v === '__new') { const keep = L.id, G = nextScreen(); it.to = G.id; setSelection([keep]); refresh(); return status(`${L.name} goes to ${G.name}`); }
          it.to = +v; refresh();
        });
      }
    });
    Pn.addEventListener('input', e => {
      const L = cur(), row = e.target.closest?.('[data-proto]'); if (!L || !row) return;
      const it = L.proto?.[+row.dataset.proto]; if (!it) return;
      if (e.target.dataset.purl !== undefined) { it.url = e.target.value.trim(); return; }
      const v = parseFloat(e.target.value); if (isNaN(v)) return;
      if (e.target.dataset.pwait !== undefined) it.wait = Math.max(0, Math.round(v));
      if (e.target.dataset.pms !== undefined) it.ms = Math.max(0, Math.min(5000, Math.round(v)));
    });
    Pn.addEventListener('change', e => { if (e.target.closest?.('[data-proto]')) commit(); });
  }

  // ---------- on the canvas: each screen's name above it, and where the selection's links go ----------
  const drawn = render;
  // eslint-disable-next-line no-global-assign
  render = function (showUI = true, ...a) { const r = drawn.call(this, showUI, ...a); if (showUI !== false) overlay(); return r; };
  function overlay() {
    const list = screens(); if (!list.length) return;
    const k = S.w / (cv.getBoundingClientRect().width || S.w), ids = selIds(), start = startScreen();
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `500 ${11 * k}px system-ui, -apple-system, sans-serif`; ctx.textBaseline = 'bottom';
    for (const G of list) {
      if (G.hidden || !visibleAt(G, time)) continue;
      const b = canvasBox(G); let x = b.x - b.ex; const y = b.y - b.ey - 6 * k;
      // a faint edge, so a white screen still shows on a white canvas
      ctx.save(); ctx.strokeStyle = 'rgba(120,120,135,.35)'; ctx.lineWidth = k; ctx.strokeRect(b.x - b.ex - k / 2, b.y - b.ey - k / 2, b.ex * 2 + k, b.ey * 2 + k); ctx.restore();
      ctx.fillStyle = ids.has(G.id) ? '#4c8dff' : 'rgba(150,150,160,.95)';
      if (G === start) { ctx.beginPath(); ctx.moveTo(x, y - 9 * k); ctx.lineTo(x + 7 * k, y - 5 * k); ctx.lineTo(x, y - 1 * k); ctx.closePath(); ctx.fill(); x += 12 * k; }
      ctx.fillText(G.name, x, y);
    }
    // the selection's links: a line from the layer to each screen it goes to
    const from = S.layers.filter(L => L.proto?.length && (ids.has(L.id) || (L.parent != null && ids.has(L.parent))) && visibleAt(L, time));
    ctx.strokeStyle = ctx.fillStyle = '#4c8dff'; ctx.lineWidth = 2 * k;
    for (const L of from) for (const it of L.proto) {
      if (it.act !== 'go') continue; const T = screenById(it.to); if (!T || T === L) continue;
      const a = canvasBox(L), b = canvasBox(T), right = b.x >= a.x;
      const sx = a.x + (right ? a.ex : -a.ex), sy = a.y, tx = b.x + (right ? -b.ex : b.ex), ty = b.y - b.ey + Math.min(60 * k, b.ey);
      const bend = Math.max(40 * k, Math.abs(tx - sx) / 2) * (right ? 1 : -1);
      ctx.beginPath(); ctx.arc(sx, sy, 4 * k, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.bezierCurveTo(sx + bend, sy, tx - bend, ty, tx, ty); ctx.stroke();
      const d = right ? 1 : -1; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx - d * 9 * k, ty - 5 * k); ctx.lineTo(tx - d * 9 * k, ty + 5 * k); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- present ----------
  let pv = null;
  const ease = p => 1 - Math.pow(1 - p, 3), easeIO = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const moving = () => S.layers.some(L => Object.values(L.keys || {}).some(k => k?.length > 1));
  async function present(from) {
    if (pv) return;
    const all = screens(); if (!all.length) return status('Add a screen first: right-click the canvas, Add screen');
    const first = screenById(from) || frameOfLayer(cur()) || startScreen();
    if (playing) togglePlay();
    await Fonts.ready(S.layers);
    const wrap = document.createElement('div'); wrap.id = 'proview';
    wrap.innerHTML = `<div class="pvbar">
        <button class="tb small" data-pv="back" title="Back  ←">Back</button>
        <button class="tb small" data-pv="restart" title="Back to the first screen  R">Restart</button>
        <button class="tb small" data-pv="spots" title="Show what can be tapped  H">Hotspots</button>
        ${moving() ? '<button class="tb small" data-pv="motion" title="Play the animation on the screens  P">Motion</button>' : ''}
        <span class="pvname"></span><span class="spacer"></span>
        <button class="tb small" data-pv="close" title="Leave  Esc">Close</button></div>
      <div class="pvstage"><canvas></canvas></div>`;
    document.body.appendChild(wrap);
    const c = wrap.querySelector('canvas');
    pv = { wrap, c, g: c.getContext('2d'), now: first, first, hist: [], shot: null, K: 0, tr: null, timers: [], hover: null, spots: false, flash: 0,
      motion: false, t0: performance.now(), time0: time, raf: 0 };
    show(first);
    wrap.addEventListener('click', e => { const b = e.target.closest('[data-pv]'); if (!b) return; e.stopPropagation();
      ({ back: () => back(), restart: () => restart(), spots: () => toggleSpots(), motion: () => toggleMotion(), close: () => close() })[b.dataset.pv]?.(); });
    c.addEventListener('pointerdown', press);
    c.addEventListener('pointermove', hover);
    c.addEventListener('pointerleave', () => { if (pv?.hover) leaveHover(); });
    addEventListener('keydown', key, true); addEventListener('resize', fit);
    loop();
  }
  function close() {
    if (!pv) return; const P = pv; pv = null;
    cancelAnimationFrame(P.raf); P.timers.forEach(clearTimeout); P.wrap.remove();
    removeEventListener('keydown', key, true); removeEventListener('resize', fit);
    time = P.time0; refresh(true, false);
  }
  function key(e) {
    if (!pv) return removeEventListener('keydown', key, true);
    if (e.metaKey || e.ctrlKey) return;
    e.stopImmediatePropagation();
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === 'Escape') close();
    else if (k === 'ArrowLeft' || k === 'Backspace') back();
    else if (k === 'r') restart();
    else if (k === 'h') toggleSpots();
    else if (k === 'p') toggleMotion();
    else return;
    e.preventDefault();
  }
  // the screen's own size, and the scale it shows at: as large as fits, up to twice its size
  function area() { const r = pv.c.parentElement.getBoundingClientRect(); return { W: Math.max(1, r.width), H: Math.max(1, r.height) }; }
  function sizeOf(G) { const o = state(G, time); return { w: Math.abs(o.w * o.scale * o.sx), h: Math.abs(o.h * o.scale * o.sy), x: o.x, y: o.y }; }
  function scaleFor(G) { const { W, H } = area(), s = sizeOf(G); return Math.min(2, (W - 64) / s.w, (H - 64) / s.h); }
  // the screen as it looks now, at k times its size
  function shot(G, K, clear = seeThrough(G)) {
    const s = sizeOf(G), oc = document.createElement('canvas');
    oc.width = Math.max(1, Math.round(s.w * K)); oc.height = Math.max(1, Math.round(s.h * K));
    renderScene(oc.getContext('2d'), time, K, { dx: -(s.x - s.w / 2) * K, dy: -(s.y - s.h / 2) * K, transparent: clear });
    return oc;
  }
  // under a see-through screen in Present: a soft checkerboard, so what shows through reads as nothing
  let checks = null;
  function checker(g, dpr) {
    if (!checks || checks.dpr !== dpr) { const n = Math.round(8 * dpr), t = document.createElement('canvas'); t.width = t.height = n * 2;
      const x = t.getContext('2d'); x.fillStyle = '#d8d8de'; x.fillRect(0, 0, n * 2, n * 2); x.fillStyle = '#f2f2f5'; x.fillRect(0, 0, n, n); x.fillRect(n, n, n, n);
      checks = { dpr, pat: g.createPattern(t, 'repeat') }; }
    return checks.pat;
  }
  // where a screen sits in the present canvas, in its pixels
  function rectOf(G) {
    const dpr = devicePixelRatio || 1, k = scaleFor(G) * dpr, s = sizeOf(G), w = s.w * k, h = s.h * k;
    return { x: (pv.c.width - w) / 2, y: (pv.c.height - h) / 2, w, h, k };
  }
  function fit() {
    if (!pv) return; const { W, H } = area(), dpr = devicePixelRatio || 1;
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (pv.c.width !== cw || pv.c.height !== ch) { pv.c.width = cw; pv.c.height = ch; pv.c.style.width = W + 'px'; pv.c.style.height = H + 'px'; }
    const K = scaleFor(pv.now) * dpr; if (Math.abs(K - pv.K) > 1e-6 || !pv.shot) { pv.K = K; pv.shot = shot(pv.now, K); }
  }
  function show(G) {
    pv.now = G; pv.K = 0; pv.shot = null; fit();
    pv.wrap.querySelector('.pvname').textContent = G.name;
    pv.wrap.querySelector('[data-pv="back"]').disabled = !pv.hist.length;
    arm();
  }
  // the screen's own waits: the screen, or a layer in it, that moves on after a while
  function arm() {
    pv.timers.forEach(clearTimeout); pv.timers = [];
    const G = pv.now;
    for (const L of [G, ...groupKids(G)]) for (const it of L.proto || []) if (it.on === 'after')
      pv.timers.push(setTimeout(() => { if (pv && pv.now === G && !pv.tr) run(it, L); }, Math.max(0, +it.wait || 0)));
  }
  function go(T, it = {}, back = false) {
    if (!pv || !T || T === pv.now) return;
    const from = { shot: pv.shot, R: rectOf(pv.now) };
    if (!back) pv.hist.push({ id: pv.now.id, it });
    if (!back && it.on !== 'hover') pv.hover = null;
    const how = it.how || 'instant';
    const A = pv.now;
    pv.tr = how === 'instant' || !(+it.ms > 0) ? null : { from, how, dir: it.dir || 'left', ms: +it.ms, t0: performance.now() };
    show(T);
    if (pv.tr?.how === 'smart') pv.tr.smart = smartStart(A, T);
  }
  function back() {
    if (!pv || !pv.hist.length) return;
    const { id, it } = pv.hist.pop(), T = screenById(id); if (!T) return;
    // back plays the way in backwards
    const how = { slide: 'out', out: 'slide' }[it.how] || it.how;
    go(T, { ...it, how, dir: REV[it.dir] || it.dir }, true);
  }
  function restart() { if (!pv) return; pv.hist = []; pv.tr = null; pv.hover = null; show(screenById(pv.first.id) || startScreen()); }
  function run(it, L) {
    if (it.act === 'back') return back();
    if (it.act === 'link') { if (okURL(it.url)) window.open(it.url.trim(), '_blank', 'noopener'); else status(`${L.name}: its link is not a web address`); return; }
    const T = screenById(it.to); if (!T) return status(`${L.name}: the screen it goes to is gone`);
    go(T, it);
  }
  function toggleSpots() { if (!pv) return; pv.spots = !pv.spots; pv.wrap.querySelector('[data-pv="spots"]').classList.toggle('on', pv.spots); }
  function toggleMotion() { const b = pv?.wrap.querySelector('[data-pv="motion"]'); if (!b) return; pv.motion = !pv.motion; b.classList.toggle('on', pv.motion);
    if (pv.motion) pv.t0 = performance.now(); else { time = pv.time0; pv.shot = shot(pv.now, pv.K); } }
  // the pointer, as a point on the canvas, if it is over the screen shown
  function pointOf(e) {
    const r = pv.c.getBoundingClientRect(), dpr = devicePixelRatio || 1, R = rectOf(pv.now);
    const mx = (e.clientX - r.left) * dpr, my = (e.clientY - r.top) * dpr;
    if (mx < R.x || my < R.y || mx > R.x + R.w || my > R.y + R.h) return null;
    const s = sizeOf(pv.now); return [s.x - s.w / 2 + (mx - R.x) / R.k, s.y - s.h / 2 + (my - R.y) / R.k];
  }
  // the layers that show on the screen and do something on this trigger, topmost first
  function actors(on) {
    const G = pv.now, gb = canvasBox(G), out = [];
    for (let i = S.layers.length - 1; i >= 0; i--) {
      const L = S.layers[i]; if (!L.proto?.some(it => it.on === on) || L.hidden || L.type === 'camera' || !visibleAt(L, time)) continue;
      const F = isScreen(L) ? L : groupOf(L); if (F && isScreen(F) && F !== G) continue;
      const b = canvasBox(L); if (b.x + b.ex < gb.x - gb.ex || b.x - b.ex > gb.x + gb.ex || b.y + b.ey < gb.y - gb.ey || b.y - b.ey > gb.y + gb.ey) continue;
      out.push({ L, b });
    }
    return out;
  }
  const inside = (b, [x, y]) => Math.abs(x - b.x) <= b.ex && Math.abs(y - b.y) <= b.ey;
  function press(e) {
    if (e.button !== 0 || pv.tr) return;
    const p = pointOf(e), hit = p && actors('tap').find(a => inside(a.b, p));
    if (!hit) { pv.flash = performance.now(); return; }       // a miss shows what can be tapped
    run(hit.L.proto.find(it => it.on === 'tap'), hit.L);
  }
  function hover(e) {
    if (!pv || pv.tr) return;
    const p = pointOf(e);
    if (pv.hover) {
      // while hovering, the screen stays until the pointer leaves where the layer was
      const s = sizeOf(pv.now), q = p && [p[0] - (s.x - s.w / 2), p[1] - (s.y - s.h / 2)];
      if (!q || !inside(pv.hover, q)) leaveHover();
      return;
    }
    const tap = p && actors('tap').some(a => inside(a.b, p));
    const hit = p && actors('hover').find(a => inside(a.b, p));
    pv.c.style.cursor = tap || hit ? 'pointer' : 'default';
    if (!hit) return;
    const it = hit.L.proto.find(x => x.on === 'hover'), s = sizeOf(pv.now);
    if (it.act !== 'go' || !screenById(it.to)) return run(it, hit.L);
    pv.hover = { x: hit.b.x - (s.x - s.w / 2), y: hit.b.y - (s.y - s.h / 2), ex: hit.b.ex, ey: hit.b.ey };
    go(screenById(it.to), it);
  }
  function leaveHover() { pv.hover = null; back(); }

  // ---------- Smart animate ----------
  // Layers with the same name on both screens move, size, turn, fade and change colour from how they are on the
  // screen being left to how they are on the new one; layers only on the old screen fade out, and ones only on the
  // new one fade in. Positions are measured from each screen's top left, so a layer in the same spot stays put.
  const MIXN = ['x', 'y', 'w', 'h', 'rotation', 'scale', 'sx', 'sy', 'opacity', 'radius', 'strokeWidth', 'size', 'blur', 'shadow'];
  const MIXC = ['fill', 'fill2', 'stroke'];
  const hexRGB = v => { const m = /^#?([0-9a-f]{6})$/i.exec(String(resolveColor(v) || '').trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const mixHex = (a, b, p) => { const A = hexRGB(a), B = hexRGB(b); if (!A || !B) return p < .5 ? a : b; return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * p).toString(16).padStart(2, '0')).join(''); };
  const topLeft = G => { const o = state(G, time); return [(G.p.ax ?? o.x) - Math.abs(o.w) / 2, (G.p.ay ?? o.y) - Math.abs(o.h) / 2]; };
  function smartStart(A, B) {
    const ak = groupKids(A), used = new Set(), pairs = [];
    for (const K of groupKids(B)) { const J = ak.find(x => !used.has(x) && x.name === K.name && x.type === K.type); if (J) { used.add(J); pairs.push([J, K]); } }
    const [ax, ay] = topLeft(A), [bx, by] = topLeft(B);
    const from = pairs.map(([J, K]) => { const o = state(J, time); return { K, o: { ...o, x: o.x - ax + bx, y: o.y - ay + by } }; });
    // the old screen's own layers that have no match, on their own, to fade out over the new screen
    const gone = ak.filter(J => !used.has(J)), hide = new Set([...used]);
    const keep = { ffill: A.p.ffill, fopacity: A.p.fopacity, fstroke: A.p.fstroke, hidden: new Map([...hide].map(J => [J, J.hidden])) };
    let out = null;
    try { A.p.fopacity = 0; A.p.fstroke = ''; for (const J of hide) J.hidden = true; out = gone.length ? shot(A, pv.K, true) : null; }
    finally { A.p.ffill = keep.ffill; A.p.fopacity = keep.fopacity; A.p.fstroke = keep.fstroke; for (const [J, h] of keep.hidden) J.hidden = h; }
    const mine = new Set(pairs.map(q => q[1]));
    return { A, B, from, out, fresh: groupKids(B).filter(K => !mine.has(K)), fill: [A.p.ffill, A.p.fopacity ?? 100] };
  }
  // the new screen at progress p, with the matched layers part way and the new ones part faded in
  function smartShot(sm, p) {
    const saved = [], set = (L, k, v) => { saved.push([L, k, L.p[k], L.keys[k]]); L.p[k] = v; if (L.keys[k]) delete L.keys[k]; };
    try {
      for (const { K, o } of sm.from) {
        const now = state(K, time);
        for (const k of MIXN) { const a = +o[k], b = +now[k]; if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) > 1e-6) set(K, k, a + (b - a) * p); }
        for (const k of MIXC) if (o[k] && now[k] && o[k] !== now[k]) set(K, k, mixHex(o[k], now[k], p));
      }
      for (const K of sm.fresh) set(K, 'opacity', (+state(K, time).opacity || 0) * p);
      const B = sm.B; if (sm.fill[0] && B.p.ffill && sm.fill[0] !== B.p.ffill) set(B, 'ffill', mixHex(sm.fill[0], B.p.ffill, p));
      return shot(B, pv.K);
    } finally { for (let i = saved.length - 1; i >= 0; i--) { const [L, k, v, ks] = saved[i]; L.p[k] = v; if (ks) L.keys[k] = ks; } }
  }

  function loop() {
    if (!pv) return;
    const { c, g } = pv, now = performance.now(), dpr = devicePixelRatio || 1;
    fit();
    if (pv.motion && S.dur > 0) { time = ((now - pv.t0) / 1000) % S.dur; pv.shot = shot(pv.now, pv.K); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    const R = rectOf(pv.now);
    const card = (r, alpha = 1) => { g.save(); g.globalAlpha *= alpha; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 28 * dpr; g.shadowOffsetY = 8 * dpr;
      g.fillStyle = seeThrough(pv.now) ? checker(g, dpr) : '#000'; g.fillRect(r.x, r.y, r.w, r.h); g.restore(); };
    const put = (img, r, dx = 0, dy = 0, alpha = 1) => { g.save(); g.globalAlpha = alpha; g.drawImage(img, r.x + dx, r.y + dy, r.w, r.h); g.restore(); };
    const T = pv.tr;
    if (T) {
      const raw = Math.min(1, (now - T.t0) / T.ms), p = T.how === 'dissolve' ? easeIO(raw) : ease(raw), A = T.from;
      const span = (r, d) => d === 'left' ? [-r.w, 0] : d === 'right' ? [r.w, 0] : d === 'up' ? [0, -r.h] : [0, r.h];
      card(R);
      g.save(); g.beginPath(); g.rect(R.x, R.y, R.w, R.h); g.clip();
      if (T.how === 'dissolve') { put(A.shot, A.R); put(pv.shot, R, 0, 0, p); }
      else if (T.how === 'slide') { put(A.shot, A.R); const [sx, sy] = span(R, T.dir); put(pv.shot, R, -sx * (1 - p), -sy * (1 - p)); }
      else if (T.how === 'push') { const [ax, ay] = span(A.R, T.dir), [bx, by] = span(R, T.dir); put(A.shot, A.R, ax * p, ay * p); put(pv.shot, R, -bx * (1 - p), -by * (1 - p)); }
      else if (T.how === 'out') { put(pv.shot, R); const [ax, ay] = span(A.R, T.dir); put(A.shot, A.R, ax * p, ay * p); }
      else if (T.how === 'smart' && T.smart) { put(raw >= 1 ? pv.shot : smartShot(T.smart, p), R); if (T.smart.out && raw < 1) put(T.smart.out, A.R, 0, 0, 1 - p); }
      else put(pv.shot, R);
      g.restore();
      if (raw >= 1) pv.tr = null;
    } else { card(R); put(pv.shot, R); }
    // hotspots: always while they are on, for a moment after a tap that hit nothing
    const flash = Math.max(0, 1 - (now - pv.flash) / 700);
    if (!pv.tr && (pv.spots || flash > 0)) {
      const s = sizeOf(pv.now), a = pv.spots ? 1 : flash;
      g.save(); g.beginPath(); g.rect(R.x, R.y, R.w, R.h); g.clip();
      g.fillStyle = `rgba(76,141,255,${.22 * a})`; g.strokeStyle = `rgba(76,141,255,${.9 * a})`; g.lineWidth = 2 * dpr;
      for (const { b } of [...actors('tap'), ...actors('hover')]) {
        const x = R.x + (b.x - b.ex - (s.x - s.w / 2)) * R.k, y = R.y + (b.y - b.ey - (s.y - s.h / 2)) * R.k;
        g.beginPath(); g.roundRect(x, y, b.ex * 2 * R.k, b.ey * 2 * R.k, 4 * dpr); g.fill(); g.stroke();
      }
      g.restore();
    }
    pv.raf = requestAnimationFrame(loop);
  }

  // ---------- Copy as CSS ----------
  const px = v => `${r2(v)}px`;
  const slug = s => { const t = String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); return /^[a-z]/.test(t) ? t : 'layer-' + (t || 'x'); };
  const cssColor = v => isVar(v) ? v : (c => isColor(c) ? c : null)(resolveColor(v));
  function paintCSS(o) {
    const a = cssColor(o.fill); if (!a) return null;
    if ((o.grad === 'linear' || o.grad === 'radial') && cssColor(o.fill2)) {
      const stops = [o.fill, ...['mid1', 'mid2', 'mid3'].map(k => o[k]).filter(v => cssColor(v)), o.fill2].map(cssColor).join(', ');
      return o.grad === 'radial' ? `radial-gradient(circle, ${stops})` : `linear-gradient(${r2((+o.gradAngle || 0) + 90)}deg, ${stops})`;
    }
    if (o.grad === 'conic' && cssColor(o.fill2)) return `conic-gradient(from ${r2(+o.gradAngle || 0)}deg, ${[o.fill, ...['mid1', 'mid2', 'mid3'].map(k => o[k]).filter(v => cssColor(v)), o.fill2].map(cssColor).join(', ')})`;
    // a diamond or mesh fill, or a fill kind a module draws as a picture (window.FILL_PICTURE), has no CSS form: a
    // picture of it, stretched over the box
    if (window.FILL_PICTURE?.[o.grad]) return `url(${window.FILL_PICTURE[o.grad](o, Math.abs(o.w) || 400, Math.abs(o.h) || 300)}) center / 100% 100% no-repeat`;
    if (typeof Gradients !== 'undefined' && (o.grad === 'mesh' || (o.grad === 'diamond' && cssColor(o.fill2)))) return `url(${Gradients.url(o, Math.abs(o.w) || 400, Math.abs(o.h) || 300)}) center / 100% 100% no-repeat`;
    return a;
  }
  function cssOf(L, names) {
    const o = state(L, time), out = [], add = (k, v) => { if (v != null && v !== '') out.push(`  ${k}: ${v};`); };
    let name = slug(L.name); if (names.has(name)) name += '-' + L.id; names.add(name);
    const sx = Math.abs(o.scale * o.sx), sy = Math.abs(o.scale * o.sy);
    // inside a frame with no auto layout, a layer is placed from the frame's top left corner
    const F = groupOf(L);
    if (F?.p.frame && (F.p.layout || 'none') === 'none') {
      const b = canvasBox(L), f = canvasBox(F);
      add('position', 'absolute'); add('left', px(b.x - b.ex - (f.x - f.ex))); add('top', px(b.y - b.ey - (f.y - f.ey)));
    }
    if (L.type === 'group' && L.p.frame) {
      add('position', F ? null : 'relative'); add('width', px(o.w * sx)); add('height', px(o.h * sy));
      const bg = cssColor(o.ffill), fa = fillAlpha(o);
      add('background', bg && fa < .999 ? (isColor(bg) && bg.length === 7 ? `rgba(${hex(bg).join(', ')}, ${r2(fa)})` : `color-mix(in srgb, ${bg} ${r2(fa * 100)}%, transparent)`) : bg);
      if (cssColor(o.fstroke)) add('border', `2px solid ${cssColor(o.fstroke)}`);
      if (+o.fradius > 0) add('border-radius', px(o.fradius));
      if (L.p.clip !== false) add('overflow', 'hidden');
      const lay = L.p.layout || 'none';
      if (lay !== 'none') {
        add('display', 'flex'); add('flex-direction', lay === 'col' ? 'column' : 'row'); if (lay === 'wrap') add('flex-wrap', 'wrap');
        add('gap', px(+o.gap || 0)); add('padding', px(+o.pad || 0));
        add('align-items', { start: 'flex-start', center: 'center', end: 'flex-end' }[L.p.alignItems || 'center']);
      }
      if (!L.p.hug && lay !== 'none') add('box-sizing', 'border-box');
    } else if (L.type === 'text') {
      add('color', (o.grad === 'linear' || o.grad === 'radial') ? null : cssColor(o.fill));
      if ((o.grad === 'linear' || o.grad === 'radial') && paintCSS(o)) { add('background', paintCSS(o)); add('-webkit-background-clip', 'text'); add('background-clip', 'text'); add('color', 'transparent'); }
      add('font-family', typeof Fonts !== 'undefined' && Fonts.stack ? Fonts.stack(o.font) : o.font);
      add('font-size', px(o.size * sy)); add('font-weight', o.weight || 400); if (o.italic) add('font-style', 'italic');
      add('line-height', r2((o.lineh ?? 110) / 100)); if (+o.spacing) add('letter-spacing', px(o.spacing * sx));
      if ((o.align || 'center') !== 'left') add('text-align', o.align || 'center');
      add('text-transform', { upper: 'uppercase', lower: 'lowercase', title: 'capitalize' }[o.tcase] || null);
      if (+o.strokeWidth > 0 && cssColor(o.stroke)) add('-webkit-text-stroke', `${px(o.strokeWidth)} ${cssColor(o.stroke)}`);
      add('white-space', 'pre');
    } else {
      const { w, h } = bounds(L, time);
      add('width', px(w * sx)); add('height', px(h * sy));
      if (['rect', 'ellipse', 'polygon', 'star', 'blob'].includes(L.type)) add('background', paintCSS(o));
      if (L.type === 'ellipse') add('border-radius', '50%');
      else if (['rect', 'image', 'video'].includes(L.type) && +o.radius > 0) add('border-radius', px(o.radius));
      if (['rect', 'ellipse', 'image', 'video'].includes(L.type) && +o.strokeWidth > 0 && cssColor(o.stroke)) add('border', `${px(o.strokeWidth)} solid ${cssColor(o.stroke)}`);
      if (L.type === 'image' || L.type === 'video') add('object-fit', 'cover');
    }
    if (o.opacity < .999) add('opacity', r2(Math.max(0, o.opacity)));
    if (Math.abs(o.rotation) > .01) add('transform', `rotate(${r2(o.rotation)}deg)`);
    if (+o.shadow > 0) add('box-shadow', `0 ${px(o.shadow / 3)} ${px(o.shadow)} rgba(0, 0, 0, .45)`);
    if (+o.blur > 0) add('filter', `blur(${px(o.blur)})`);
    if (L.blend && L.blend !== 'source-over') add('mix-blend-mode', L.blend);
    const drawn = !['group', 'rect', 'ellipse', 'text', 'image', 'video'].includes(L.type);
    return `.${name} {${drawn ? `\n  /* a drawn ${L.type}: Copy as SVG gives its shape */` : ''}\n${out.join('\n')}\n}`;
  }
  function cssFor(ls) {
    const names = new Set(), seen = new Set(), out = [];
    for (const L of ls) for (const M of L.type === 'group' ? [L, ...groupKids(L)] : [L]) {
      if (seen.has(M.id) || M.type === 'camera') continue; seen.add(M.id);
      if (M.type === 'group' && !M.p.frame) continue;         // a plain group draws nothing of its own
      out.push(cssOf(M, names));
    }
    return out.join('\n\n');
  }
  async function copyCSS() {
    const ls = selLayers(); if (!ls.length) return status('Select a screen or layers first');
    await Fonts.ready(S.layers);
    const css = cssFor(ls);
    try { await navigator.clipboard.writeText(css); status(`Copied the CSS of ${ls.length > 1 ? ls.length + ' layers' : ls[0].name}`); }
    catch { status('The clipboard is closed to this page'); }
  }

  // ---------- the toolbar, the menus, the commands ----------
  const btn = document.createElement('button'); btn.className = 'ib'; btn.id = 'present'; btn.dataset.tip = 'Present the prototype  ⇧↵';
  btn.innerHTML = '<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="9" rx="1.5"/><path d="M7 5.2v3.6L9.8 7z" fill="currentColor"/><path d="M5.5 14h5M8 11.5V14" stroke-linecap="round"/></svg>';
  document.getElementById('fullscreen')?.after(btn); btn.onclick = () => present();
  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('View', 'Present the prototype', 'shift+enter', () => present());
  addCmd('Add', 'New screen, the size of the last one', 'shift+n', () => nextScreen());
  for (const [k, l, w, h] of SIZES) addCmd('Add', `${l} screen (${w}×${h})`, '', () => addScreen(k));
  addCmd('Edit', 'Copy as CSS', 'mod+alt+c', () => copyCSS());
  addCmd('File', 'Save this screen as PNG', '', () => savePNG(frameOfLayer(cur())));
  addCmd('Edit', 'Start the prototype on this screen', '', () => setStart(frameOfLayer(cur())));
  function menu(L) {
    const F = frameOfLayer(L);
    return [{ label: 'Prototype', sub: [
      { label: 'Link to a screen', disabled: L.type === 'camera', act: () => { link(L); setSelection([L.id]); refresh(); status(`${L.name}: a new interaction, in the inspector`); } },
      ...(F ? [{ label: 'Present from this screen', kbd: '⇧↵', act: () => present(F.id) }] : [{ label: 'Present', kbd: '⇧↵', act: () => present() }]),
      ...(isScreen(L) ? [{ label: 'Start the prototype here', check: startScreen() === L, act: () => setStart(L) }] : []),
      ...(F ? [{ label: 'Save the screen as PNG', act: () => savePNG(F) }] : []),
      ...(L.proto?.length ? [{ label: 'Remove its interactions', act: () => { delete L.proto; refresh(); } }] : []),
    ] }, { label: 'Copy as CSS', kbd: '⌥⌘C', act: () => copyCSS() }];
  }
  function canvasMenu(px_, py_) {
    return [{ label: 'Add screen', sub: SIZES.map(([k, l, w, h]) => ({ label: l, kbd: `${w}×${h}`, act: () => addScreen(k, { x: px_ + w / 2, y: py_ + h / 2 }) })) },
      ...(screens().length ? [{ label: 'Present the prototype', kbd: '⇧↵', act: () => present() }] : [])];
  }

  // ---------- for agents ----------
  const find = (ref, what = 'layer') => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === ref); if (!L) throw new Error(`No ${what} ${JSON.stringify(ref)}. Call list_screens or get_project for ids.`); return L; };
  const findScreen = ref => { const G = find(ref, 'screen'); if (!isScreen(G)) throw new Error(`${G.name} is not a screen (a frame on its own). Call list_screens.`); return G; };
  const boxOut = L => { const b = canvasBox(L); return { x: r2(b.x - b.ex), y: r2(b.y - b.ey), w: r2(b.ex * 2), h: r2(b.ey * 2) }; };
  const styleOut = G => ({ font: shared(G, 'font', G.sfont), text_align: shared(G, 'align', G.salign), center: G.p.center || 'none',
    fill: G.p.ffill || null, fill_opacity: G.p.fopacity ?? 100, see_through: seeThrough(G) });
  const itOut = it => ({ on: it.on, ...(it.on === 'after' ? { wait: it.wait } : {}), then: it.act, ...(it.act === 'go' ? { to: it.to, to_name: screenById(it.to)?.name ?? null, transition: it.how, direction: it.dir, ms: it.ms } : {}), ...(it.act === 'link' ? { url: it.url } : {}) });
  Object.assign(LIVE.ops, {
    add_screen: a => {
      const kind = a.size || 'phone'; if (!SIZES.some(s => s[0] === kind) && !(a.w && a.h)) throw new Error(`size is one of ${SIZES.map(s => s[0]).join(', ')}, or give w and h`);
      if (a.center != null && !CENTRES.includes(a.center)) throw new Error(`center is one of ${CENTRES.join(', ')}`);
      if (a.text_align != null && !ALIGNS.includes(a.text_align)) throw new Error(`text_align is one of ${ALIGNS.join(', ')}`);
      const G = addScreen(kind, { w: a.w, h: a.h, name: a.name, fill: a.fill, radius: a.radius, x: a.x, y: a.y, fopacity: a.fill_opacity, center: a.center, font: a.font, align: a.text_align });
      return { ok: true, message: `Added ${G.name}`, id: G.id, name: G.name, box: boxOut(G), canvas: { w: S.w, h: S.h },
        note: 'Layers whose middle is inside a screen go into it when dragged there; agents can put a layer in with move_into_screen.' };
    },
    list_screens: () => ({ ok: true, start: startScreen()?.id ?? null,
      screens: ordered().map(G => ({ id: G.id, name: G.name, box: boxOut(G), style: styleOut(G), layers: groupKids(G).map(K => ({ id: K.id, name: K.name, type: K.type })),
        interactions: [G, ...groupKids(G)].filter(L => L.proto?.length).map(L => ({ id: L.id, name: L.name, interactions: L.proto.map(itOut) })) })),
      elsewhere: S.layers.filter(L => L.proto?.length && !isScreen(L) && !isScreen(groupOf(L))).map(L => ({ id: L.id, name: L.name, interactions: L.proto.map(itOut) })) }),
    add_interaction: a => {
      const L = find(a.layer ?? a.id), then = a.then || (a.url ? 'link' : 'go');
      if (!['tap', 'hover', 'after'].includes(a.on || 'tap')) throw new Error('on is tap, hover or after');
      if (!['go', 'back', 'link'].includes(then)) throw new Error('then is go, back or link');
      if (a.transition && !HOW.some(h => h[0] === a.transition)) throw new Error(`transition is one of ${HOW.map(h => h[0]).join(', ')}`);
      if (a.direction && !REV[a.direction]) throw new Error('direction is left, right, up or down: the way the new screen moves');
      const to = then === 'go' ? findScreen(a.to).id : undefined;
      if (then === 'link' && !okURL(a.url)) throw new Error('url starts with https://, http:// or mailto:');
      const it = link(L, { on: a.on, act: then, to, url: a.url, how: a.transition, dir: a.direction, ms: a.ms != null ? Math.max(0, Math.min(5000, +a.ms)) : undefined, wait: a.wait != null ? Math.max(0, +a.wait) : undefined });
      refresh(); status(`Agent: ${L.name} ${then === 'go' ? 'goes to ' + screenById(to).name : then === 'back' ? 'goes back' : 'opens a link'}`);
      return { ok: true, layer: L.id, interactions: L.proto.map(itOut), added: itOut(it) };
    },
    clear_interactions: a => { const L = find(a.layer ?? a.id); const n = L.proto?.length || 0; delete L.proto; refresh(); return { ok: true, message: `Removed ${n} interaction(s) from ${L.name}` }; },
    style_screen: a => {
      const G = findScreen(a.screen ?? a.id), did = [];
      if (a.center != null) { if (!CENTRES.includes(a.center)) throw new Error(`center is one of ${CENTRES.join(', ')}`); G.p.center = a.center; did.push(`centre ${a.center}`); }
      if (a.text_align != null) { if (!ALIGNS.includes(a.text_align)) throw new Error(`text_align is one of ${ALIGNS.join(', ')}`); setAlign(G, a.text_align); did.push(`text ${a.text_align}`); }
      if (a.font != null) { setFont(G, String(a.font)); did.push(`font ${a.font}`); }
      if (a.fill !== undefined) { if (a.fill !== '' && a.fill !== null && !isColor(a.fill) && !isVar(a.fill)) throw new Error('fill is a #rrggbb colour, or "" for none'); G.p.ffill = a.fill || ''; did.push(a.fill ? `fill ${a.fill}` : 'no fill'); }
      if (a.fill_opacity != null) { G.p.fopacity = clampPct(a.fill_opacity); did.push(`fill ${G.p.fopacity}%`); }
      if (!did.length) throw new Error('give font, text_align, center, fill or fill_opacity');
      refresh(); status(`Agent: ${G.name}: ${did.join(', ')}`);
      return { ok: true, message: `${G.name}: ${did.join(', ')}`, style: styleOut(G) };
    },
    save_screen_png: async a => {
      const G = findScreen(a.screen ?? a.id); await Fonts.ready(S.layers);
      const c = shot(G, Math.max(.25, Math.min(4, +a.scale || 1)), true);
      return { ok: true, w: c.width, h: c.height, see_through: seeThrough(G), png: c.toDataURL('image/png') };
    },
    set_start_screen: a => { const G = findScreen(a.screen ?? a.id); S.protoStart = G.id; refresh(); return { ok: true, message: `The prototype starts on ${G.name}` }; },
    move_into_screen: a => {
      const ids = (a.layers?.length ? a.layers : [a.layer ?? a.id]).map(x => find(x)), G = a.screen != null ? findScreen(a.screen) : null;
      for (const L of ids) { if (L.type === 'group') throw new Error(`${L.name} is a group; groups do not go into screens yet`); const A = groupOf(L); if (A && !holds(A)) throw new Error(`${L.name} is in the group ${A.name}; ungroup it first`); }
      for (const L of ids) reparent(L, G);
      tidyGroups(); refresh();
      return { ok: true, message: G ? `${ids.length} layer(s) into ${G.name}, where they showed` : `${ids.length} layer(s) out of their screens`, layers: ids.map(L => ({ id: L.id, name: L.name, box: boxOut(L) })) };
    },
    css_of: async a => {
      await Fonts.ready(S.layers);
      const ls = (a.layers?.length ? a.layers : a.id != null ? [a.id] : []).map(x => find(x)); if (!ls.length) throw new Error('give layers: ids or names (a screen gives its layers too)');
      return { ok: true, css: cssFor(ls) };
    },
  });

  wire();
  return { SIZES, screens, isScreen, addScreen, setFont, setAlign, savePNG, seeThrough, nextScreen, link, panelHTML, present, close, back, copyCSS, cssFor, menu, canvasMenu, setStart, startScreen, get presenting() { return !!pv; }, get current() { return pv?.now.id ?? null; } };
})();
