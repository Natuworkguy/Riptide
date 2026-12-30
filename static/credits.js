// Rolling credits and crawls: a text layer or a group moves up through the frame like end credits (or down), or
// across it like a news ticker, at one steady speed over its time on the timeline. Steady means the same whole
// number of pixels every frame, so the words never judder; the start or the end is moved by under a frame's step to
// make that so. It can come in from off the frame or start where it is, and leave the frame, or stop with its end in
// view (at the bottom, or in the middle: a short card is centred, a long roll's last line sits there) and hold. A speed in pixels a second sets its length instead. It is
// written as two plain keyframes, so it plays the same everywhere the layer goes (exports, Lottie, other programs).
// Make end credits turns a few lines ("Director: Sam Lee", headings, names) into a group of text layers, headings
// and single lines centred, roles to the left of the middle and names to the right on tab stops, with the credits
// kept with any free footage used, and rolls it.
const Credits = (() => {
  const r3 = v => Math.round(v * 1000) / 1000;
  const movable = L => !!L && (L.type === 'text' || L.type === 'group' || PROPS[L.type]?.includes('y')) && L.type !== 'camera';
  // the box the layer covers at T, in the frame: a group's round its shown layers
  function extent(L, t) {
    if (L.type !== 'group') return box(L, t);
    // its layers' boxes, through the group's own move (drawn on top of where they stand)
    const pts = groupKids(L).filter(k => !k.hidden && visibleAt(k, t)).flatMap(k => { const b = box(k, t); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => toGroup(L, t, b.x + u * b.ex, b.y + v * b.ey)); });
    if (!pts.length) return box(L, t);
    const l = Math.min(...pts.map(q => q[0])), r = Math.max(...pts.map(q => q[0])), tp = Math.min(...pts.map(q => q[1])), bt = Math.max(...pts.map(q => q[1]));
    return { x: (l + r) / 2, y: (tp + bt) / 2, ex: (r - l) / 2, ey: (bt - tp) / 2 };
  }
  // L rolls or crawls through its time: DIR up, down, left (words come in from the right) or right; START 'off' (from
  // outside the frame) or 'here' (from where it is now); END 'off', 'bottom' or 'middle' (its end stops there and
  // holds HOLD seconds) or 'here'; SPEED px a second sets how long it lasts; STEADY whole pixels a frame; EASE in and out
  function roll(L, o = {}) {
    if (!movable(L)) throw new Error('Pick a text layer or a group to roll');
    if (L.fix?.pos) throw new Error(`${L.name}'s position is locked`);
    const dir = ['up', 'down', 'left', 'right'].includes(o.dir) ? o.dir : 'up', ax = dir === 'up' || dir === 'down' ? 'y' : 'x', sg = dir === 'up' || dir === 'left' ? -1 : 1;
    const start = ['off', 'here'].includes(o.start) ? o.start : 'off', end = ['off', 'bottom', 'middle', 'here'].includes(o.end) ? o.end : 'off';
    const t0 = lin(L); let t1 = lout(L);
    // its old roll goes first, so its place is where it stands without one
    const was = L.p.roll; if (L.keys[ax]?.length && was) { L.keys[ax] = L.keys[ax].filter(k => k.t < t0 - 1e-6 || k.t > t1 + 1e-6); if (!L.keys[ax].length) delete L.keys[ax]; if (was.base != null) L.p[ax] = was.base; }
    else if (L.keys[ax]?.length) L.keys[ax] = L.keys[ax].filter(k => k.t < t0 - 1e-6 || k.t > t1 + 1e-6);
    const base = L.p[ax], b = extent(L, t0), half = ax === 'y' ? b.ey : b.ex, mid = ax === 'y' ? b.y : b.x, size = ax === 'y' ? S.h : S.w, off = base - mid;
    // where its middle starts and ends, in the frame
    const from = start === 'here' ? mid : sg < 0 ? size + half : -half;
    let to = end === 'here' ? mid : end === 'off' ? (sg < 0 ? -half : size + half)
      : end === 'middle' ? (2 * half <= size * .8 ? size / 2 : sg < 0 ? size / 2 - half : size / 2 + half) : (sg < 0 ? size * .9 - half : size * .1 + half);
    if (end !== 'off' && end !== 'here' && (to - from) * sg < 0) to = from; // too big to stop there: it stops where it began
    if (+o.speed > 0) { const d = Math.abs(to - from) / +o.speed + (end === 'off' ? 0 : Math.max(0, +(o.hold ?? 2))); t1 = frame(t0 + Math.max(1 / FPS, d)); setOut(L, t1); }
    const hold = end === 'off' ? 0 : Math.max(0, Math.min(+(o.hold ?? 2), (t1 - t0) * .5)), te = frame(t1 - hold);
    const n = Math.max(1, Math.round((te - t0) * FPS)), D = to - from; let f0 = from;
    if (o.steady !== false && !o.ease && Math.abs(D) / n >= .5) {
      // the same whole number of pixels every frame: one that leaves the frame goes a little further, never less; a
      // stop keeps its place and the start (off the frame) moves; one that starts where it is keeps its start
      const k = start === 'here' && end !== 'off' ? Math.round(Math.abs(D) / n) : Math.ceil(Math.abs(D) / n), D2 = Math.sign(D) * k * n;
      if (end === 'off' || start === 'here') to = from + D2; else f0 = to - D2;
    }
    const ease = o.ease ? 'easeInOut' : 'linear';
    setKey(L, ax, t0, r3(f0 + off), ease); setKey(L, ax, te, r3(to + off), ease); if (hold) setKey(L, ax, t1, r3(to + off), 'linear');
    L.p.roll = { dir, start, end, speed: +o.speed > 0 ? +o.speed : null, hold: hold || null, steady: o.steady !== false, ease: !!o.ease, base };
    return { from: r3(f0), to: r3(to), seconds: r3(te - t0), hold: r3(hold), px_per_frame: r3(Math.abs(to - f0) / n), axis: ax };
  }
  // the layer, and a group's layers, end at T (the timeline grows to fit)
  function setOut(L, t) { if (t > S.dur) S.dur = Math.min(3600, frame(t)); L.out = t; if (L.type === 'group') for (const k of groupKids(L)) k.out = Math.max(lin(k), t); }
  function stop(L) {
    const R = L.p.roll; if (!R) return false; const ax = R.dir === 'up' || R.dir === 'down' ? 'y' : 'x', t0 = lin(L), t1 = lout(L);
    if (L.keys[ax]) { L.keys[ax] = L.keys[ax].filter(k => k.t < t0 - 1e-6 || k.t > t1 + 1e-6); if (!L.keys[ax].length) delete L.keys[ax]; }
    if (R.base != null) L.p[ax] = R.base; delete L.p.roll; return true;
  }

  // ----- end credits from a few lines -----
  // "Role: Name" (or "Role - Name", or a tab between) sits either side of the middle; any other line is centred
  // (a heading, or one name of a list); an empty line is room. Headings, the lines just before a role, are bold.
  function parse(text) {
    return String(text || '').replace(/\r/g, '').split('\n').map(l => l.trim()).map(l => {
      if (!l) return { gap: true };
      const m = /^(.+?)\s*(?:\t+|:\s+| [-\u2013] )\s*(.+)$/.exec(l);
      return m ? { role: m[1].replace(/:$/, ''), name: m[2] } : { line: l.replace(/:$/, '') };
    });
  }
  function make(text, o = {}) {
    let rows = parse(text);
    if (o.footage !== false) { const cr = Object.values(S.assets || {}).map(A => A.credit).filter(Boolean); if (cr.length) rows = [...rows, { gap: true }, { line: 'Footage', head: true }, ...[...new Set(cr)].map(c => ({ line: c }))]; }
    while (rows.length && rows[0].gap) rows.shift(); while (rows.length && rows[rows.length - 1].gap) rows.pop();
    if (!rows.length) throw new Error('Give the credits: one a line, as "Role: Name", headings on lines of their own');
    rows.forEach((r, i) => { if (r.line && !r.head) { const nx = rows[i + 1]; if (nx && (nx.role || nx.line) && (i === 0 || rows[i - 1].gap)) r.head = true; } });
    const size = Math.round(+o.size > 0 ? +o.size : Math.max(16, Math.min(S.w, S.h) / 26)), c = Math.round(S.w / 2), g = Math.round(size * .6), lh = size * 1.5;
    // rows of one kind together in a text layer of their own: headings (bold, centred), lines (centred), and roles
    // with names, the role's end and the name's start either side of the middle on tab stops; a gap is a line's room
    const blocks = [];
    for (const r of rows) { const kind = r.gap ? 'gap' : r.role ? 'pair' : r.head ? 'head' : 'line', last = blocks[blocks.length - 1];
      if (last && last.kind === kind && kind !== 'head') last.rows.push(r); else blocks.push({ kind, rows: [r] }); }
    const base = { size, font: o.font || 'Inter', fill: o.color || '#ffffff', lineh: 150 }, made = [], at = frame(Math.max(0, +o.at || 0));
    const len = +o.seconds > 0 ? +o.seconds : Math.max(1, S.dur - at);
    let y = 0;
    for (const B of blocks) {
      if (B.kind === 'gap') { y += lh * B.rows.length * .75; continue; }
      const txt = B.kind === 'pair' ? B.rows.map(r => `\t${r.role}\t${r.name}`).join('\n') : B.rows.map(r => r.line).join('\n');
      const L = makeLayer('text', { ...base, x: c, y: 0, text: txt, weight: B.kind === 'head' ? 700 : 400, align: B.kind === 'pair' ? 'left' : 'center', ...(B.kind === 'pair' ? { wrapW: S.w, tabs: `${c - g}r ${c + g}` } : {}) },
        B.kind === 'head' ? B.rows[0].line.slice(0, 40) : B.kind === 'pair' ? `${B.rows[0].role} and more` : B.rows[0].line.slice(0, 40));
      L.in = at; L.out = at + len; const b = box(L, at); L.p.y = r3(y + b.ey); y += 2 * b.ey; made.push(L);
    }
    // the blocks stacked from the middle down, then grouped and rolled: one step of undo
    const real = commit; commit = () => {};
    try {
      if (at + len > S.dur) S.dur = Math.min(3600, frame(at + len));
      for (const L of made) L.p.y = r3(L.p.y + S.h / 2 - y / 2);
      setSelection(made.map(L => L.id)); groupSelection(); const G = S.layers.find(x => x.id === sel && x.type === 'group') || made[0];
      G.name = o.name || 'End credits'; G.in = at; G.out = at + len;
      const r = roll(G, { dir: 'up', end: o.end || 'off', speed: o.speed, hold: o.hold });
      return { L: G, r, layers: made.length };
    } finally { commit = real; }
  }

  // ----- in the editor -----
  async function ask(L) {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const fresh = !L;
    w.innerHTML = `<div class="modal credits"><h3>${fresh ? 'Make end credits' : `Roll ${esc(L.name)}`}</h3>
      <p>${fresh ? 'One credit a line, as Role: Name. A line on its own is centred, and the first of a block is a heading. Free footage used is credited by itself.' : 'Moves it at one steady speed over its time on the timeline.'}</p>
      ${fresh ? '<textarea class="mfield cr-text" rows="9" spellcheck="true" placeholder="Made by&#10;Director: Sam Lee&#10;Music: The Small Hours&#10;&#10;Thanks&#10;Everyone who watched"></textarea>' : ''}
      <div class="cr-grid"><span>Moves</span><select class="mfield" data-k="dir">${(fresh ? [['up', 'Up, like end credits']] : [['up', 'Up, like end credits'], ['left', 'Across, right to left'], ['down', 'Down'], ['right', 'Across, left to right']]).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
        <span>Starts</span><select class="mfield" data-k="start"><option value="off">Off the frame</option><option value="here">Where it is now</option></select>
        <span>Ends</span><select class="mfield" data-k="end"><option value="off">Off the frame</option><option value="bottom">Stopped at the bottom</option><option value="middle">Stopped in the middle</option><option value="here">Where it is now</option></select>
        <span>Speed</span><select class="mfield" data-k="speed"><option value="">Over its time on the timeline</option>${[60, 90, 120, 180, 240].map(v => `<option value="${v}">${v} px a second</option>`).join('')}</select></div>
      <div class="mbtns">${!fresh && L.p.roll ? '<button class="btn" data-a="stop">Stop rolling</button>' : ''}<button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="go">${fresh ? 'Make them' : 'Roll it'}</button></div></div>`;
    document.body.appendChild(w); if (fresh) w.querySelector('.cr-text').focus();
    if (!fresh && L.p.roll) for (const k of ['dir', 'start', 'end']) { const s = w.querySelector(`[data-k="${k}"]`); if (s && L.p.roll[k]) s.value = L.p.roll[k]; }
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'close') return w.remove();
      try {
        const v = k => w.querySelector(`[data-k="${k}"]`)?.value, opt = { dir: v('dir'), start: v('start'), end: v('end'), speed: v('speed') ? +v('speed') : null };
        if (a === 'stop') { stop(L); commit(); refresh(); status(`${L.name} no longer rolls`); return w.remove(); }
        if (fresh) { const { L: N, r } = make(w.querySelector('.cr-text').value, opt); sel = N.id; commit(); refresh(); status(`End credits roll ${r.px_per_frame} px a frame for ${r.seconds} s`); }
        else { const r = roll(L, opt); commit(); refresh(); status(`${L.name} ${opt.dir === 'up' || opt.dir === 'down' ? 'rolls' : 'crawls'} ${r.px_per_frame} px a frame for ${r.seconds} s`); }
        w.remove();
      } catch (er) { UI.alert('Credits', er.message); }
    });
  }
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  COMMANDS.push({ group: 'Add', label: 'Make end credits that roll…', keys: [], run: () => ask(null) });
  COMMANDS.push({ group: 'Layer', label: 'Roll or crawl the picked layer…', keys: [], run: () => { const L = S.layers.find(x => x.id === sel); if (!movable(L)) return status('Pick a text layer or a group to roll'); ask(L); } });
  (window.LAYER_MENU ||= []).push(L => movable(L) && (L.type === 'text' || L.type === 'group') ? [{ label: L.p.roll ? 'Roll or crawl (change it)…' : 'Roll like credits, or crawl…', act: () => ask(L) }] : []);

  // ----- for agents -----
  const find = q => { if (q == null) return S.layers.find(L => L.id === sel) || null; const s = String(q).trim(); return S.layers.find(L => String(L.id) === s) || S.layers.find(L => L.name === s) || S.layers.find(L => L.name.toLowerCase() === s.toLowerCase()) || null; };
  Object.assign(LIVE.ops, {
    roll_credits: a => {
      a ||= {}; const L = find(a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer ?? 'picked')}`);
      if (a.stop) { const was = stop(L); commit(); refresh(); return { ok: true, message: was ? `${L.name} no longer rolls` : `${L.name} was not rolling` }; }
      const r = roll(L, { dir: a.direction, start: a.start, end: a.end, speed: a.speed, hold: a.hold, steady: a.steady, ease: a.ease }); commit(); refresh();
      return { ok: true, message: `${L.name} ${r.axis === 'y' ? 'rolls' : 'crawls'} from ${r.from} to ${r.to} (${r.axis}) over ${r.seconds} s, ${r.px_per_frame} px a frame${r.hold ? `, then holds ${r.hold} s` : ''}`, ...r, start: r3(lin(L)), end: r3(lout(L)) };
    },
    make_credits: a => {
      a ||= {}; const { L, r } = make(a.text, { at: a.start, seconds: a.seconds, speed: a.speed, end: a.end, hold: a.hold, size: a.size, font: a.font, color: a.color, footage: a.footage_credits, name: a.name });
      commit(); refresh(); return { ok: true, message: `made the end credits "${L.name}" (${groupKids(L).length} text layers): ${r.px_per_frame} px a frame over ${r.seconds} s`, id: L.id, ...r, start: r3(lin(L)), end: r3(lout(L)), layers: groupKids(L).map(k => ({ id: k.id, name: k.name })) };
    } });
  return { roll, stop, make, parse, extent };
})();
