// Surround sound: the mix in 5.1 (left, right, centre, the low end, and left and right behind), the way films and
// screenings are mixed. It is turned on for the whole mix (S.mix.surround = '5.1'). Then each audio track, video
// clip's sound or bus has a place in the speakers (o.sur): in front left and right as in stereo, in the centre
// (voices), all around (music, a crowd, rain), behind, or at an angle, with as much of its bass as wanted sent to
// the subwoofer as well. A track on a bus is placed with its bus. Exports carry the six channels: a 5.1 WAV, and
// 5.1 sound in the videos the server writes. The preview still plays in stereo, as the speakers here are two.
const Surround = (() => {
  const NAMES = ['left', 'right', 'centre', 'low_end', 'left_behind', 'right_behind'];
  const PLACES = [['front', 'In front, left and right'], ['centre', 'Centre'], ['around', 'All around'], ['rear', 'Behind'], ['angle', 'At an angle']];
  // the speakers round the room, as the standard lays them out: degrees from straight ahead, and their channel
  const RING = [[-110, 4], [-30, 0], [0, 2], [30, 1], [110, 5], [250, 4]];
  const on = () => S.mix?.surround === '5.1';
  const active = ctx => on() && ctx.destination.channelCount >= 6;
  const R2 = Math.SQRT1_2;
  const placeOf = o => ({ place: 'front', angle: 0, lfe: 0, ...(o?.sur || {}) });
  const wrap = a => { a = ((+a || 0) % 360 + 360) % 360; return a > 180 ? a - 360 : a; };
  // how much of the left and right of a sound goes to each of the six channels
  function gains(p) {
    const m = [...Array(6)].map(() => [0, 0]);
    if (p.place === 'centre') m[2] = [R2, R2];
    else if (p.place === 'around') { m[0][0] = m[4][0] = R2; m[1][1] = m[5][1] = R2; }
    else if (p.place === 'rear') { m[4][0] = 1; m[5][1] = 1; }
    else if (p.place === 'angle') {
      // the left and right together, between the two speakers either side of the angle, at the same power
      let a = wrap(p.angle); if (a < -110) a += 360;
      for (let i = 0; i + 1 < RING.length; i++) {
        const [a0, c0] = RING[i], [a1, c1] = RING[i + 1]; if (a < a0 || a > a1) continue;
        const t = (a - a0) / (a1 - a0), g0 = Math.cos(t * Math.PI / 2) * R2, g1 = Math.sin(t * Math.PI / 2) * R2;
        m[c0][0] += g0; m[c0][1] += g0; m[c1][0] += g1; m[c1][1] += g1; break;
      }
    } else { m[0][0] = 1; m[1][1] = 1; }
    return m;
  }
  // the node an owner's sound goes into on its way to the six channels (one per owner in each mix)
  const CACHE = new WeakMap();
  function node(ctx, o) {
    let c = CACHE.get(ctx); if (!c) CACHE.set(ctx, c = new Map());
    const key = AudioFX.keyOf(o); if (c.has(key)) return c.get(key);
    const p = placeOf(o), inp = ctx.createGain(); inp.channelCount = 2; inp.channelCountMode = 'explicit'; inp.channelInterpretation = 'speakers';
    const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(6); inp.connect(split);
    gains(p).forEach((row, ch) => row.forEach((v, side) => { if (v < 1e-6) return; const g = ctx.createGain(); g.gain.value = v; split.connect(g, side); g.connect(merge, 0, ch); }));
    if (p.lfe > 0) {
      // the low end: the two sides together, below 120 Hz, to the subwoofer's channel
      const mono = ctx.createGain(); mono.channelCount = 1; mono.channelCountMode = 'explicit'; mono.channelInterpretation = 'speakers';
      const lp1 = ctx.createBiquadFilter(), lp2 = ctx.createBiquadFilter(), g = ctx.createGain();
      for (const f of [lp1, lp2]) { f.type = 'lowpass'; f.frequency.value = 120; f.Q.value = -3.0103; }   // the filter takes its Q in dB: this is the flat one
      g.gain.value = Math.max(0, Math.min(1, p.lfe)); inp.connect(mono).connect(lp1).connect(lp2).connect(g).connect(merge, 0, 3);
    }
    merge.connect(ctx.destination); c.set(key, inp); return inp;
  }
  // where an owner's sound leaves for the mix: its place in the six channels, or straight in when the mix is stereo
  const toMix = (ctx, o) => active(ctx) ? node(ctx, o) : ctx.destination;

  // the six channels folded into two, as the standard does, for a listener with two speakers
  function downmix(chs) {
    if (chs.length < 6) return chs; const n = chs[0].length, L = new Float32Array(n), R = new Float32Array(n);
    for (let i = 0; i < n; i++) { const c = chs[2][i] * R2; L[i] = chs[0][i] + c + chs[4][i] * R2; R[i] = chs[1][i] + c + chs[5][i] * R2; }
    return [L, R];
  }
  // the weights the loudness measure gives each channel: the ones behind a little more, the low end none
  const WEIGHTS = [1, 1, 1, 0, 1.41, 1.41];
  const weight = (buf, c) => buf.numberOfChannels === 6 ? WEIGHTS[c] : 1;

  // ----- the panel -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const placeName = p => PLACES.find(x => x[0] === p.place)?.[1] || PLACES[0][1];
  function mixRowHTML() {
    return `<div class="row wide afx"><label title="Stereo for two speakers or headphones, 5.1 for a room with five speakers and a subwoofer">Speakers</label><button class="selectbtn" data-surmenu="mix"><span>${on() ? '5.1 surround' : 'Stereo'}</span>${ICON.chev}</button></div>
      ${on() ? '<p class="pnote">Exports carry six channels: left, right, centre, the low end, and left and right behind. The preview plays in stereo.</p>' : ''}`;
  }
  // the rows that place one track, bus or video clip's sound
  function rowsHTML(o) {
    if (!on() || !o) return '';
    const B = AudioFX.busFor(o); if (B) return `<p class="pnote">Placed in the speakers with the ${esc(B.name)} bus.</p>`;
    const key = AudioFX.keyOf(o), p = placeOf(o);
    return `<div class="row wide afx"><label title="Where it plays in the surround speakers">Placed</label><button class="selectbtn" data-surmenu="place" data-owner="${key}"><span>${placeName(p)}</span>${ICON.chev}</button></div>
      ${p.place === 'angle' ? `<div class="row afx" title="0 is straight ahead, -30 the left speaker, 110 the right one behind, 180 straight behind"><label data-scrub="1">Angle</label><input data-surp="angle" data-owner="${key}" value="${Math.round(wrap(p.angle))}" inputmode="decimal" spellcheck="false"><em class="unit">°</em></div>` : ''}
      <div class="row afx" title="How much of its bass also goes to the subwoofer"><label data-scrub="1">Low end</label><input data-surp="lfe" data-owner="${key}" value="${Math.round(p.lfe * 100)}" inputmode="decimal" spellcheck="false"><em class="unit">%</em></div>`;
  }
  // a video clip's sound has no Track section, so its place gets one of its own
  const sectionHTML = o => on() && o && !Array.isArray(o.clips) && o.kind !== 'bus' ? `<div class="sec afxsec"><div class="sech">Surround</div><div class="grid">${rowsHTML(o)}</div></div>` : '';

  function setPlace(o, q) {
    const p = { ...placeOf(o), ...q }; p.angle = wrap(p.angle); p.lfe = Math.max(0, Math.min(1, +p.lfe || 0));
    if (p.place === 'front' && !p.lfe) delete o.sur; else o.sur = p.place === 'angle' ? p : { place: p.place, lfe: p.lfe };
  }
  function setOn(v) { if (v) S.mix = { ...(S.mix || {}), surround: '5.1' }; else if (S.mix) { delete S.mix.surround; if (!Object.keys(S.mix).length) delete S.mix; } }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-surmenu]'); if (!b) return;
    if (b.dataset.surmenu === 'mix') return UI.menu(b, [{ value: 'stereo', label: 'Stereo' }, { value: '5.1', label: '5.1 surround' }], on() ? '5.1' : 'stereo', v => {
      commit(); setOn(v === '5.1'); refresh(); status(v === '5.1' ? 'The mix is in 5.1 surround: place each track in the speakers' : 'The mix is in stereo'); });
    const o = AudioFX.ownerBy(b.dataset.owner); if (!o) return;
    UI.menu(b, PLACES.map(([value, label]) => ({ value, label })), placeOf(o).place, v => {
      commit(); setPlace(o, { place: v, ...(v === 'angle' && placeOf(o).place !== 'angle' ? { angle: 0 } : {}) }); refresh(); status(`${o.name || 'It'}: ${placeName(placeOf(o)).toLowerCase()}`); });
  });
  document.addEventListener('change', e => {
    const t = e.target, k = t.dataset?.surp; if (!k) return; const o = AudioFX.ownerBy(t.dataset.owner), v = parseFloat(t.value); if (!o || isNaN(v)) return;
    commit(); setPlace(o, k === 'lfe' ? { lfe: v / 100 } : { angle: v }); refresh();
  });

  // ----- agents -----
  const out = () => {
    const one = o => { const B = AudioFX.busFor(o), p = placeOf(B || o); return { name: o.name, ...(B ? { placed_with_bus: B.name } : {}), place: p.place, ...(p.place === 'angle' ? { angle: p.angle } : {}), low_end: p.lfe }; };
    return { speakers: on() ? '5.1' : 'stereo', channels: on() ? NAMES : ['left', 'right'], tracks: tracks().map(one), buses: (S.buses || []).map(one),
      video_sound: S.layers.filter(L => L.type === 'video' && !L.p.mute).map(one) };
  };
  LIVE.ops.surround_sound = a => {
    a ||= {};
    const pick = () => {
      const s = v => String(v);
      if (a.bus != null) { const B = (S.buses || []).find(x => x.id === s(a.bus) || x.name === s(a.bus)); if (!B) throw new Error(`no bus ${JSON.stringify(a.bus)}`); return B; }
      if (a.track != null) { const ts = tracks(), T = ts.find(x => x.id === s(a.track) || x.name === s(a.track)) || (/^\d+$/.test(s(a.track)) ? ts[+a.track - 1] : null); if (!T) throw new Error(`no audio track ${JSON.stringify(a.track)}`); return T; }
      if (a.layer != null) { const L = S.layers.find(x => x.type === 'video' && (x.id === s(a.layer) || x.name === s(a.layer))); if (!L) throw new Error(`no video layer ${JSON.stringify(a.layer)}`); return L; }
      return null;
    };
    const o = pick(), want = a.place != null || a.angle != null || a.low_end != null;
    if (a.speakers == null && !want) return { ok: true, ...out() };
    if (a.place != null && !PLACES.some(x => x[0] === a.place)) throw new Error(`place is ${PLACES.map(x => x[0]).join(', ')}`);
    if (a.speakers != null && !['stereo', '5.1'].includes(String(a.speakers))) throw new Error('speakers is stereo or 5.1');
    if (want && !o) throw new Error('track, layer or bus: what to place');
    if (want && AudioFX.busFor(o)) throw new Error(`${o.name} is on the ${AudioFX.busFor(o).name} bus: place the bus instead`);
    commit();
    if (a.speakers != null) setOn(String(a.speakers) === '5.1');
    if (want) setPlace(o, { ...(a.place != null ? { place: a.place } : {}), ...(a.angle != null ? { angle: +a.angle, ...(a.place == null ? { place: 'angle' } : {}) } : {}), ...(a.low_end != null ? { lfe: +a.low_end } : {}) });
    refresh(); status('Agent: surround set');
    return { ok: true, ...out(), ...(want && !on() ? { note: 'Placed, but the mix is in stereo: speakers 5.1 turns surround on' } : {}) };
  };

  return { on, active, node, toMix, gains, downmix, weight, NAMES, PLACES, placeOf, mixRowHTML, rowsHTML, sectionHTML };
})();
