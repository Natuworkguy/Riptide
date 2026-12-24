// MIDI controllers: a knob, fader or pad on a MIDI controller moves a layer's number live, for live sets, VJ work and
// hands-on grading. In a layer's panel, Controller: + Link a knob, pick what it moves, then turn a knob or hit a pad;
// From and To set the range it sweeps (a knob all the way down is From, all the way up is To; a pad is To while it
// is held, by how hard it was hit, and From when let go). With Record changes as animation on, what the knobs do is
// keyed at the playhead as it plays, the way a mixer's moves are written; after that the keys play back, and touching
// the knob again takes over while it moves. Where the browser has MIDI; the browser
// asks once. The links are kept with the project. Agents use midi_link.
const Midi = (() => {
  const values = new Map();               // 'cc:ch:n' or 'note:ch:n' -> 0 to 1, as the controller last sent it
  const moved = new Map();                // the same keys -> when it last moved
  let access = null, asking = null, learn = null, lastKey = 0;
  const keyOf = c => `${c.kind}:${c.ch}:${c.n}`;
  const nameOf = c => `${c.kind === 'note' ? 'pad' : 'knob'} ${c.n}${c.ch > 1 ? `, channel ${c.ch}` : ''}`;
  // a controller's messages: knobs and faders as control changes, pads and keys as notes
  function feed(data) {
    const [st, n, v = 0] = data, type = st & 0xf0, ch = (st & 0x0f) + 1; let c = null, val = 0;
    if (type === 0xb0) { c = { kind: 'cc', ch, n }; val = v / 127; }
    else if (type === 0x90 && v > 0) { c = { kind: 'note', ch, n }; val = v / 127; }
    else if (type === 0x80 || (type === 0x90 && v === 0)) { c = { kind: 'note', ch, n }; val = 0; }
    if (!c) return;
    // a link waiting for its control takes the first that moves
    if (learn && (c.kind === 'cc' || val > 0)) { const { L, prop } = learn; learn = null; link(L, prop, c); status(`${L.name}: ${LABEL[prop] || prop} follows ${nameOf(c)}`); refresh(); }
    values.set(keyOf(c), val); moved.set(keyOf(c), performance.now());
    const used = S.layers.filter(L => L.midi?.some(m => keyOf(m.c) === keyOf(c)));
    if (!used.length) return;
    // keyed at the playhead while recording, a few times a second at most
    if (recording && performance.now() - lastKey > 66) { lastKey = performance.now();
      for (const L of used) for (const m of L.midi) if (keyOf(m.c) === keyOf(c) && ANIM.includes(m.prop)) setKey(L, m.prop, time, +(m.min + (m.max - m.min) * val).toFixed(4)); }
    if (!playing && !exporting) render();
  }
  function hook(inp) { inp.onmidimessage = e => feed(e.data); }
  async function connect() {
    if (access) return access; if (asking) return asking;
    if (!navigator.requestMIDIAccess) throw new Error('This browser has no MIDI: use one that does, such as Chrome or Edge');
    asking = navigator.requestMIDIAccess({ sysex: false }).then(a => { access = a; for (const i of a.inputs.values()) hook(i);
      a.onstatechange = e => { if (e.port?.type === 'input' && e.port.state === 'connected') hook(e.port); }; return a; })
      .catch(e => { asking = null; throw new Error(/denied|NotAllowed|Security/i.test(e.name + e.message) ? 'MIDI was not allowed: allow it for this page in the browser' : e.message); });
    return asking;
  }
  const devices = () => access ? [...access.inputs.values()].map(i => i.name || 'A controller') : [];
  // ----- links on a layer: L.midi = [{ prop, c: { kind, ch, n }, min, max }] -----
  const numeric = L => (PROPS[L.type] || []).filter(p => ANIM.includes(p) && !COLORS.includes(p));
  function link(L, prop, c, min, max) {
    const v = +state(L, time)[prop] || 0, near = { scale: [.5, 2], opacity: [0, 1], rotation: [-180, 180], blur: [0, 30] }[prop];
    const m = { prop, c, min: min ?? (near ? near[0] : v - Math.max(1, Math.abs(v))), max: max ?? (near ? near[1] : v + Math.max(1, Math.abs(v))) };
    L.midi = (L.midi || []).filter(x => x.prop !== prop); L.midi.push(m); commit(); return m;
  }
  // a number with keys plays its keys back, unless its control is being moved (touched in the last second and a half)
  // or it is being recorded
  function apply(L, t, o) {
    for (const m of L.midi || []) { if (!(m.prop in o) || typeof o[m.prop] !== 'number') continue; const k = keyOf(m.c), v = values.get(k); if (v == null) continue;
      if (L.keys[m.prop]?.length && !recording && performance.now() - (moved.get(k) || 0) > 1500) continue;
      o[m.prop] = m.min + (m.max - m.min) * v; }
    return o;
  }
  // ----- the panel -----
  function panelHTML(L) {
    if (L.type === 'camera') return '';
    const rows = (L.midi || []).map((m, i) => `<div class="grid react-row" data-midi="${i}">
        <div class="row wide"><label>Moves</label><button class="selectbtn" data-mmenu="${i}" title="What it moves"><span>${esc(LABEL[m.prop] || m.prop)}</span>${ICON.chev}</button><button class="ib" data-mdel="${i}" title="Let go of this control">${ICON.trash}</button></div>
        <div class="row wide"><label>Control</label><span class="mctl">${esc(nameOf(m.c))}</span></div>
        <div class="row"><label data-scrub="1">From</label><input data-mmin="${i}" value="${fmt(m.min)}" inputmode="decimal" spellcheck="false"></div>
        <div class="row"><label data-scrub="1">To</label><input data-mmax="${i}" value="${fmt(m.max)}" inputmode="decimal" spellcheck="false"></div></div>`).join('');
    const wait = learn && learn.L === L ? `<p class="note">Turn a knob or hit a pad now to link it to ${esc(LABEL[learn.prop] || learn.prop)}.</p>` : '';
    return `<div class="sec"><div class="sech">Controller</div>${rows}${wait}
      <div class="btnrow wide"><button class="tb small" data-madd>+ Link a knob</button></div>
      <p class="note">A MIDI controller's knobs, faders and pads move what you link, live. With Record changes as animation on, their moves are keyed as it plays.</p></div>`;
  }
  const Pn = document.getElementById('props');
  Pn.addEventListener('click', async e => {
    const b = e.target.closest('button'); const L = cur(); if (!b || !L) return;
    if (b.dataset.madd !== undefined) {
      UI.menu(b, numeric(L).map(p => ({ value: p, label: LABEL[p] || p })), null, async prop => {
        try { await connect(); } catch (err) { status(err.message); return; }
        learn = { L, prop }; refresh(true, false); status(`Turn a knob or hit a pad to link it to ${LABEL[prop] || prop}${devices().length ? '' : ' (no controller is plugged in yet)'}`);
      }); return;
    }
    if (b.dataset.mdel !== undefined) { L.midi.splice(+b.dataset.mdel, 1); if (!L.midi.length) delete L.midi; commit(); refresh(); return; }
    if (b.dataset.mmenu !== undefined) { const m = L.midi[+b.dataset.mmenu]; UI.menu(b, numeric(L).map(p => ({ value: p, label: LABEL[p] || p })), m.prop, v => { m.prop = v; commit(); refresh(); }); }
  });
  Pn.addEventListener('change', e => {
    const L = cur(), t = e.target; if (!L || !(t.dataset.mmin !== undefined || t.dataset.mmax !== undefined)) return;
    const m = L.midi?.[+(t.dataset.mmin ?? t.dataset.mmax)], v = parseFloat(t.value); if (!m || isNaN(v)) return;
    if (t.dataset.mmin !== undefined) m.min = v; else m.max = v; commit(); refresh(true, false);
  });
  // links saved with a project start listening when it opens, if MIDI was allowed before
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { if (!access && !asking && navigator.requestMIDIAccess && S.layers.some(L => L.midi?.length)) connect().catch(() => {}); return rendered.apply(this, a); };
  Object.assign(LIVE.ops, {
    // LAYER and PROP: what moves; CONTROL: { knob: n } or { pad: n }, with channel (1 to 16, 1 if left out); FROM and
    // TO: the range; CLEAR: let go of the link on PROP (or all on the layer); LIST: the controllers plugged in
    midi_link: async a => {
      if (a.list) { try { await connect(); } catch (e) { throw new Error(e.message); } return { ok: true, message: devices().length ? devices().join(', ') : 'No MIDI controller is plugged in', controllers: devices() }; }
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (a.clear) { L.midi = (L.midi || []).filter(m => a.prop && m.prop !== a.prop); if (!L.midi.length) delete L.midi; commit(); refresh(); return { ok: true, message: `${L.name}: ${a.prop ? LABEL[a.prop] || a.prop : 'nothing'} follows a controller now` }; }
      if (!numeric(L).includes(a.prop)) throw new Error(`prop is a number ${L.name} has: ${numeric(L).slice(0, 12).join(', ')}…`);
      const C = a.control || {}, n = C.knob ?? C.pad, ch = C.channel ?? 1;
      if (!(Number.isInteger(+n) && +n >= 0 && +n <= 127)) throw new Error('control is { knob: 0 to 127 } or { pad: 0 to 127 }, with channel 1 to 16');
      if (!(Number.isInteger(+ch) && +ch >= 1 && +ch <= 16)) throw new Error('channel is 1 to 16');
      for (const k of ['from', 'to']) if (a[k] != null && !Number.isFinite(+a[k])) throw new Error(`${k} is a number`);
      const m = link(L, a.prop, { kind: C.pad != null ? 'note' : 'cc', ch: +ch, n: +n }, a.from == null ? undefined : +a.from, a.to == null ? undefined : +a.to);
      connect().catch(() => {}); refresh();
      return { ok: true, message: `${L.name}: ${LABEL[m.prop] || m.prop} follows ${nameOf(m.c)}, from ${fmt(m.min)} to ${fmt(m.max)}` };
    },
  });
  return { feed, apply, panelHTML, connect, devices, link, get learning() { return learn; } };
})();
