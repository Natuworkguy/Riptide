// The head of a programme, as a broadcaster or a lab asks for it: colour bars (SMPTE's, with the PLUGE strip for
// setting black) over a 1 kHz tone at -20 dBFS, a slate saying what the programme is (its title, version, client,
// date, length, picture and sound), and a counting leader from 8 to 3 with a sweeping hand, then the 2 for one frame
// with its beep (the 2-pop that lines sound up with picture) and black until the programme starts two seconds later.
// Add them from the palette, one at a time at the playhead or all three at the start; what comes after moves later
// to make room, and the whole lot is one step to undo. Agents use add_leader.
const Leader = (() => {
  const SR = 48000, r3 = v => Math.round(v * 1000) / 1000;
  // a tone as a sound of its own: 1 kHz, -20 dBFS (a tenth of full scale), both channels
  async function toneSound(secs, name) {
    const n = Math.max(1, Math.round(secs * SR)), b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: SR }), a = .1;
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = a * Math.sin(2 * Math.PI * 1000 * i / SR); }
    const sid = newId('s'); (S.sounds ||= {})[sid] = { name, dur: n / SR }; SND[sid] = await readURL(wavBlob(b)); return sid;
  }
  function trackFor(at, len) {
    let T = tracks().find(x => x.name === 'Leader' && !x.clips.some(c => c.start < at + len && c.start + c.len > at));
    if (!T) { const names = new Set(tracks().map(x => x.name)); let nm = 'Leader'; for (let k = 2; names.has(nm); k++) nm = `Leader ${k}`; T = { id: newId('t'), name: nm, muted: false, volume: 1, clips: [] }; (S.audioTracks ||= []).push(T); }
    return T;
  }
  async function clipAt(at, secs, name) { const sid = await toneSound(secs, name), T = trackFor(at, secs), c = { id: newId('c'), sound: sid, start: r3(at), in: 0, len: secs, fadeIn: 0, fadeOut: 0 }; T.clips.push(c); return c; }
  const timed = (L, a, b) => { L.in = r3(a); L.out = r3(b); return L; };
  function group(name, made, a, b) {
    const G = makeLayer('group', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, ax: S.w / 2, ay: S.h / 2, w0: S.w, h0: S.h, fill: '#8b8b98' }, name); timed(G, a, b);
    for (const L of made) L.parent = G.id; return G;
  }
  // SMPTE colour bars: seven at 75%, the reversed strip under them, and -I, white, +Q and the PLUGE across the bottom
  async function barsPicture() {
    const W = S.w, H = S.h, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), bw = W / 7;
    const top = ['#bfbfbf', '#bfbf00', '#00bfbf', '#00bf00', '#bf00bf', '#bf0000', '#0000bf'], mid = ['#0000bf', '#131313', '#bf00bf', '#131313', '#00bfbf', '#131313', '#bfbfbf'];
    const h1 = Math.round(H * .67), h2 = Math.round(H * .75);
    top.forEach((col, i) => { g.fillStyle = col; g.fillRect(Math.round(i * bw), 0, Math.ceil(bw) + 1, h1); });
    mid.forEach((col, i) => { g.fillStyle = col; g.fillRect(Math.round(i * bw), h1, Math.ceil(bw) + 1, h2 - h1); });
    let x = 0; const bottom = [['#00214c', bw * 5 / 4], ['#ffffff', bw * 5 / 4], ['#32006a', bw * 5 / 4], ['#131313', bw * 5 / 4], ['#090909', bw / 3], ['#131313', bw / 3], ['#1d1d1d', bw / 3], ['#131313', bw]];
    for (const [col, w] of bottom) { g.fillStyle = col; g.fillRect(Math.round(x), h2, Math.ceil(w) + 1, H - h2); x += w; }
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), ids = await addAssets([new File([blob], 'Colour bars.png', { type: 'image/png' })]);
    return ids?.[0];
  }
  async function bars(at, secs) {
    const id = await barsPicture(); if (!id) throw new Error('The bars could not be made');
    const L = makeLayer('image', { asset: id, x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, radius: 0, strokeWidth: 0 }, 'Colour bars'); timed(L, at, at + secs);
    await clipAt(at, secs, `Tone 1 kHz -20 dBFS ${secs}s.wav`);
    group('Bars and tone', [L], at, at + secs); return secs;
  }
  function slate(at, secs, o = {}) {
    const m = Math.min(S.w, S.h), back = timed(makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, radius: 0, fill: '#101114', strokeWidth: 0 }, 'Slate card'), at, at + secs);
    const d = new Date(), date = d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }), len = o.length ?? S.dur;
    const surround = typeof Surround !== 'undefined' && Surround.on?.() ? '5.1 surround' : 'Stereo';
    const rows = [['Title', o.title || (typeof projectName !== 'undefined' && projectName) || 'Untitled'], ['Version', o.version || '1'], ...(o.client ? [['Client', o.client]] : []), ['Date', date],
      ['Length', fmtTime(len)], ['Picture', `${S.w} × ${S.h}, ${typeof Rates !== 'undefined' ? Rates.name() : FPS} fps`], ['Sound', `${surround}, 48 kHz, -23 LUFS`]];
    // two columns, the names set right and the values left, the block in the middle of the card
    const size = Math.round(m * .045), lead = Math.round(size * 1.65), LW = Math.round(S.w * .16), gap = Math.round(m * .045), VW = Math.round(S.w * .46);
    const x0 = Math.round((S.w - LW - gap - VW) / 2), y0 = Math.round(S.h / 2 - (rows.length - 1) * lead / 2), made = [back];
    rows.forEach(([k, v], i) => {
      made.push(timed(makeLayer('text', { ...(NEW_LAYER.text || {}), text: k, size: Math.round(size * .8), fill: '#8d93a0', weight: 500, x: x0 + LW / 2, y: y0 + i * lead, align: 'right', wrapW: LW }, k), at, at + secs));
      made.push(timed(makeLayer('text', { ...(NEW_LAYER.text || {}), text: String(v), size, fill: '#ffffff', weight: i === 0 ? 800 : 600, x: x0 + LW + gap + VW / 2, y: y0 + i * lead, align: 'left', wrapW: VW }, `Slate ${k.toLowerCase()}`), at, at + secs));
    });
    group('Slate', made, at, at + secs); return secs;
  }
  // 8 to 3 a second each, the 2 for one frame with the beep, then black to two seconds after it
  async function countdown(at) {
    const m = Math.min(S.w, S.h), R = Math.round(m * .38), end = at + 8, two = at + 6, made = [];
    made.push(timed(makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, radius: 0, fill: '#6f7175', strokeWidth: 0 }, 'Leader grey'), at, two));
    const hand = timed(makeLayer('arc', { x: S.w / 2, y: S.h / 2, w: R, h: R, sweep: 0, strokeWidth: R, cap: 'butt', stroke: '#a7a9ad', fill: '#a7a9ad' }, 'Sweep'), at, two);
    delete hand.keys.sweep; for (let s = 0; s < 6; s++) { setKey(hand, 'sweep', r3(at + s), 0, 'linear'); setKey(hand, 'sweep', r3(at + s + 1 - 1 / FPS), 360, 'linear'); }
    made.push(hand);
    for (const [k, rr, wd] of [['Ring', R * 2, Math.max(2, m * .006)], ['Outer ring', R * 2.3, Math.max(2, m * .004)]])
      made.push(timed(makeLayer('arc', { x: S.w / 2, y: S.h / 2, w: rr, h: rr, sweep: 360, strokeWidth: Math.round(wd), stroke: '#f4f4f4', fill: '#f4f4f4' }, k), at, two));
    made.push(timed(makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: Math.max(2, Math.round(m * .004)), radius: 0, fill: '#f4f4f4', strokeWidth: 0 }, 'Across'), at, two));
    made.push(timed(makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: Math.max(2, Math.round(m * .004)), h: S.h, radius: 0, fill: '#f4f4f4', strokeWidth: 0 }, 'Down'), at, two));
    const num = timed(makeLayer('text', { ...(NEW_LAYER.text || {}), text: '#', size: Math.round(m * .5), x: S.w / 2, y: S.h / 2, fill: '#141414', weight: 800, numOn: true, numFmt: 'number', numRound: 'up', otf: 'tnum' }, 'Count'), at, two);
    delete num.keys.num; setKey(num, 'num', r3(at), 8, 'linear'); setKey(num, 'num', r3(two), 2, 'linear'); made.push(num);
    // the 2: one frame of it, with the pop
    made.push(timed(makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, radius: 0, fill: '#6f7175', strokeWidth: 0 }, 'Two grey'), two, two + 1 / FPS));
    made.push(timed(makeLayer('text', { ...(NEW_LAYER.text || {}), text: '2', size: Math.round(m * .5), x: S.w / 2, y: S.h / 2, fill: '#141414', weight: 800 }, 'Two'), two, two + 1 / FPS));
    made.push(timed(makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, radius: 0, fill: '#000000', strokeWidth: 0 }, 'Black'), two + 1 / FPS, end));
    await clipAt(two, 1 / FPS, '2-pop 1 kHz.wav');
    group('Countdown leader', made, at, end); return 8;
  }
  // in order at T, with room made for them; one step to undo
  async function add(parts, at = time, o = {}) {
    const order = ['bars', 'slate', 'countdown'].filter(p => parts.includes(p)); if (!order.length) throw new Error('parts are bars, slate and countdown');
    const barsSecs = Math.max(1, Math.min(120, +o.bars_seconds || 10)), slateSecs = Math.max(1, Math.min(60, +o.slate_seconds || 5));
    const len = { bars: barsSecs, slate: slateSecs, countdown: 8 }, total = order.reduce((s, p) => s + len[p], 0), t0 = frame(Math.max(0, Math.min(at, S.dur))), length = S.dur;
    commit(); const h0 = hi;
    if (typeof Source !== 'undefined') Source.openGap(t0, total); else S.dur = Math.min(3600, S.dur + total);
    let t = t0; const made = [];
    for (const p of order) { if (p === 'bars') await bars(t, barsSecs); else if (p === 'slate') slate(t, slateSecs, { ...o, length }); else await countdown(t); made.push({ part: p, from: r3(t), to: r3(t + len[p]) }); t += len[p]; }
    tidyGroups(); commit(); if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    syncAudio(true); refresh(true);
    return { parts: made, programme_starts: r3(t0 + total), seconds: total };
  }
  const say = r => status(`${r.parts.map(p => ({ bars: 'Bars and tone', slate: 'A slate', countdown: 'A countdown leader' })[p.part]).join(', ')} added; the programme now starts at ${fmtTime(r.programme_starts)}`);
  COMMANDS.push({ group: 'Add', label: 'Bars and tone at the playhead (10 s)', keys: [], run: () => add(['bars']).then(say).catch(e => status(e.message)) });
  COMMANDS.push({ group: 'Add', label: 'Slate at the playhead', keys: [], run: () => add(['slate']).then(say).catch(e => status(e.message)) });
  COMMANDS.push({ group: 'Add', label: 'Countdown leader at the playhead (8 to 2, with the 2-pop)', keys: [], run: () => add(['countdown']).then(say).catch(e => status(e.message)) });
  COMMANDS.push({ group: 'Add', label: 'Head of the programme: bars and tone, slate and countdown at the start', keys: [], run: () => add(['bars', 'slate', 'countdown'], 0).then(say).catch(e => status(e.message)) });
  LIVE.ops.add_leader = async a => {
    const parts = Array.isArray(a?.parts) && a.parts.length ? a.parts : ['bars', 'slate', 'countdown'];
    for (const p of parts) if (!['bars', 'slate', 'countdown'].includes(p)) throw new Error('parts are bars, slate and countdown');
    if (a.bars_seconds != null && !(+a.bars_seconds >= 1 && +a.bars_seconds <= 120)) throw new Error('bars_seconds is 1 to 120');
    return { ok: true, ...(await add(parts, a.at != null ? +a.at : 0, a)) };
  };
  return { add, barsPicture };
})();
