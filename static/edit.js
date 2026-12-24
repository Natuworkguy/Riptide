// ---------- Cutting: the editor's own chores, done for you ----------
// Remove pauses listens to a clip's own sound and takes out the stretches where nobody says anything, closing the
// gaps, so a talking-head take is tight in one go. Split at scene cuts looks for the places the picture changes all
// at once, where one shot was cut to the next in a clip that came already edited, and splits it there, so each shot
// is a layer of its own to move, trim or drop. Ripple delete (Shift+⌫) takes a layer out and slides everything after
// it back to close the hole. J, K and L shuttle as in every editor: L plays, faster each press; J the same backwards;
// K stops.
const Cutter = (() => {
  // ----- the sound of a clip, as loudness 100 times a second -----
  const LOUD = new Map();
  function loudness(src) {
    if (LOUD.has(src)) return LOUD.get(src);
    const p = (async () => {
      const buf = await (await fetch(src)).arrayBuffer();
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      let au; try { au = await ac.decodeAudioData(buf); } finally { ac.close(); }
      const rate = 100, n = Math.floor(au.duration * rate), hop = au.sampleRate / rate, db = new Float32Array(n);
      const chans = Array.from({ length: au.numberOfChannels }, (_, c) => au.getChannelData(c));
      for (let i = 0; i < n; i++) {
        let s = 0, k = 0; const a = Math.floor(i * hop), b = Math.min(chans[0].length, Math.floor((i + 1) * hop));
        for (let j = a; j < b; j += 2) { let v = 0; for (const ch of chans) v += ch[j]; v /= chans.length; s += v * v; k++; }
        db[i] = 10 * Math.log10(s / Math.max(1, k) + 1e-10);
      }
      return { db, rate, duration: au.duration };
    })();
    LOUD.set(src, p); p.catch(() => LOUD.delete(src)); return p;
  }
  const srcOf = L => VURL[L.p.asset];
  const plain = L => L.type === 'video' && !L.p.reverse && !L.keys.speed?.length && (L.p.speed ?? 100) === 100;

  // the quiet stretches in the source between A and B seconds: below FLOOR dB (or, by default, well under the take's
  // own speaking level), at least LONGEST seconds long; each shortened by PAD at both ends, so words keep their breath
  function quietSpans(loud, a, b, { floor = null, longest = .45, pad = .12 } = {}) {
    const { db, rate } = loud, i0 = Math.max(0, Math.floor(a * rate)), i1 = Math.min(db.length, Math.ceil(b * rate));
    const part = Array.from(db.slice(i0, i1)).sort((x, y) => x - y);
    // the level people talk at: the loud end of the take; quiet is a long way under it, and never above -30 dB
    const talk = part[Math.floor(part.length * .9)] ?? -20, cut = floor ?? Math.min(-30, talk - 24);
    // smoothed over a twentieth of a second, so the gaps between syllables do not count
    const sm = i => { let s = 0, k = 0; for (let j = Math.max(i0, i - 2); j <= Math.min(i1 - 1, i + 2); j++) { s += db[j]; k++; } return s / k; };
    const out = []; let start = -1;
    for (let i = i0; i <= i1; i++) {
      const q = i < i1 && sm(i) < cut;
      if (q && start < 0) start = i;
      if (!q && start >= 0) { const s = start / rate, e = i / rate; if (e - s >= longest) out.push([s + pad, e - pad]); start = -1; }
    }
    return { spans: out, cut };
  }

  // ----- Remove pauses -----
  async function removePauses(L, opts = {}) {
    if (L.type !== 'video') throw new Error('Video clips only');
    if (!plain(L)) throw new Error('Set the clip back to 100% and forwards first: pauses are found in its own time');
    const loud = await loudness(srcOf(L)), v = L.p.vin || 0, t0 = lin(L), t1 = lout(L), a = v, b = v + (t1 - t0);
    const { spans } = quietSpans(loud, a, b, opts);
    if (!spans.length) return { removed: 0, cuts: 0, layers: [L.id] };
    // what is kept, in the source's own time
    const keep = []; let at = a;
    for (const [s, e] of spans) { if (s > at + .05) keep.push([at, s]); at = e; }
    if (b > at + .05) keep.push([at, b]);
    const removed = (b - a) - keep.reduce((n, [s, e]) => n + e - s, 0);
    // the clip laid back to back from where it started; the first piece is the layer itself
    const made = []; let tl = t0; const idx = S.layers.indexOf(L);
    keep.forEach(([s, e], i) => {
      const P = i ? JSON.parse(JSON.stringify(L)) : L;
      if (i) { P.id = uid++; P.name = `${L.name} (${i + 1})`; P.tin = opts.smooth ? { kind: 'smooth', dur: Math.max(1 / FPS, Math.min(+opts.smooth > 0 && opts.smooth !== true ? +opts.smooth : .3, (e - s) / 2)), dir: 'left' } : null; }
      if (i < keep.length - 1) P.tout = null;
      P.p.vin = s; P.in = tl; P.out = tl + (e - s); tl = P.out; made.push(P);
    });
    S.layers.splice(idx + 1, 0, ...made.slice(1));
    // what came after the clip moves up to close the gap, the music's clips too, when asked to
    if (opts.ripple !== false) shiftAfter(t1, -removed, new Set(made.map(m => m.id)));
    sel = L.id; refresh();
    return { removed: Math.round(removed * 100) / 100, cuts: spans.length, layers: made.map(m => m.id) };
  }

  // everything that starts at or after T moves by D seconds (and the video gets shorter with it, when it shrinks)
  function shiftAfter(T, D, skip = new Set()) {
    for (const X of S.layers) {
      if (skip.has(X.id) || lin(X) < T - 1e-3) continue;
      const len = lout(X) - lin(X); X.in = lin(X) + D; X.out = X.in + len;
      for (const ks of Object.values(X.keys)) for (const k of ks) k.t += D;
    }
    for (const T2 of (typeof tracks === 'function' ? tracks() : [])) for (const c of T2.clips || []) if (c.start >= T - 1e-3) c.start += D;
  }

  // ----- Split at scene cuts -----
  // the clip is played through at a few frames a second, small; where a frame's colours differ from the one before
  // far more than they usually do from one frame to the next, a shot ended
  async function findCuts(L, { every = 1 / 8, strength = 1 } = {}) {
    if (L.type !== 'video') throw new Error('Video clips only');
    const vid = document.createElement('video'); vid.muted = true; vid.src = srcOf(L); vid.crossOrigin = 'anonymous';
    await new Promise((ok, no) => { vid.onloadeddata = ok; vid.onerror = () => no(new Error('The clip would not load')); });
    const c = document.createElement('canvas'); c.width = 48; c.height = 27; const g = c.getContext('2d', { willReadFrequently: true });
    const v = L.p.vin || 0, len = Math.min(vid.duration - v, played(L, lout(L)));
    const hist = () => { g.drawImage(vid, 0, 0, 48, 27); const d = g.getImageData(0, 0, 48, 27).data, h = new Float32Array(48);
      for (let i = 0; i < d.length; i += 4) { h[d[i] >> 4]++; h[16 + (d[i + 1] >> 4)]++; h[32 + (d[i + 2] >> 4)]++; } return h; };
    const seekTo = s => new Promise(ok => { vid.onseeked = ok; vid.currentTime = s; });
    const diffs = []; let prev = null;
    for (let s = 0; s <= len; s += every) {
      await seekTo(v + s); const h = hist();
      if (prev) { let d = 0; for (let i = 0; i < 48; i++) d += Math.abs(h[i] - prev[i]); diffs.push([s, d / (48 * 27 * 3 * 2)]); }
      prev = h;
    }
    vid.removeAttribute('src'); vid.load();
    const sorted = diffs.map(x => x[1]).sort((a, b) => a - b), usual = sorted[Math.floor(sorted.length / 2)] || 0;
    const line = Math.max(.25, usual * 6) / strength;
    const cuts = [];
    diffs.forEach(([s, d], i) => {
      const peak = d >= (diffs[i - 1]?.[1] ?? 0) && d >= (diffs[i + 1]?.[1] ?? 0);
      if (d > line && peak && (!cuts.length || s - cuts[cuts.length - 1] > .5)) cuts.push(s);
    });
    return cuts;                // in the clip's own seconds from Source in, at the frame after the change
  }
  async function splitAtCuts(L, opts) {
    if (!plain(L)) throw new Error('Set the clip back to 100% and forwards first');
    const cuts = await findCuts(L, opts), t0 = lin(L), was = time; let cur = L; const ids = [L.id];
    for (const s of cuts) {
      const at = t0 + s; if (at <= lin(cur) + .05 || at >= lout(cur) - .05) continue;
      sel = cur.id; time = at; splitLayer(); cur = S.layers.find(x => x.id === sel); ids.push(cur.id);
    }
    if (ids.length > 1) ids.forEach((id, i) => { const X = S.layers.find(x => x.id === id); X.name = `${L.name.replace(/ shot \d+$/, '')} shot ${i + 1}`; });
    time = was; refresh();
    return { cuts: cuts.map(s => Math.round((t0 + s) * 100) / 100), layers: ids };
  }

  // ----- Ripple delete -----
  function rippleDelete() {
    const ls = selLayers(); if (!ls.length) return;
    const a = Math.min(...ls.map(lin)), b = Math.max(...ls.map(lout)), ids = new Set(ls.map(l => l.id));
    // only when nothing else plays over the hole: otherwise it is a plain delete
    const covered = S.layers.some(X => !ids.has(X.id) && lin(X) < b - 1e-3 && lout(X) > a + 1e-3 && X.type !== 'world' && X.type !== 'adjust');
    removeLayer();
    if (covered) return status('Deleted (something else plays there, so nothing moved up)');
    shiftAfter(b, -(b - a)); refresh(); status(`Deleted and closed the ${fmtTime(b - a)} gap`);
  }

  // ----- Ripple trim to the playhead, and every clip cut at the playhead -----
  // Shift+[ takes the clip under the playhead out from its start up to the playhead, Shift+] from the playhead to its
  // end, and everything after closes up. The stretch goes from the whole timeline (pictures, sound, keys and markers),
  // so what plays together stays together. The picked clip counts first, then the top video under the playhead.
  const spans = (L, t) => !(L.in == null && L.out == null) && lin(L) < t - 1e-3 && lout(L) > t + 1e-3;
  const clipAt = t => { const L = cur(); if (L && L.parent == null && spans(L, t)) return L;
    const top = S.layers.filter(X => X.parent == null && !X.hidden && spans(X, t));
    return top.filter(X => X.type === 'video').at(-1) || top.at(-1) || null; };
  function rippleTrim(side, t = frame(time)) {
    const L = clipAt(t); if (!L) { status('Put the playhead inside a clip first'); return null; }
    const name = L.name, [a, b] = side === 'start' ? [lin(L), t] : [t, lout(L)];
    const r = AgentEdit.cutRange(a, b); time = Math.min(S.dur, a); refresh();
    status(`Took ${fmtTime(b - a)} off the ${side === 'start' ? 'start' : 'end'} of ${name}; everything after moved up`);
    return { clip: name, from: Math.round(a * 1000) / 1000, to: Math.round(b * 1000) / 1000, seconds: r.seconds };
  }
  // everything under the playhead cut in two: clips, pictures, words and shapes, and the sound on the audio tracks
  function splitAll(t = frame(time)) {
    let n = 0;
    for (const L of [...S.layers]) {
      if (!spans(L, t) || ['group', 'world', 'camera', 'adjust'].includes(L.type)) continue;
      const G = L.parent != null && S.layers.find(g => g.id === L.parent); if (G && timedGroup(G)) continue;
      AgentEdit.splitAt(L, t); n++;
    }
    let a = 0;
    for (const T of tracks()) for (let i = 0; i < T.clips.length; i++) {
      const c = T.clips[i]; if (t <= c.start + 1e-3 || t >= c.start + c.len - 1e-3) continue;
      const cut = t - c.start, r = { ...c, id: newId('c'), start: t, in: c.in + cut, len: c.len - cut, fadeIn: 0, fadeOut: Math.min(c.fadeOut, c.len - cut) };
      c.len = cut; c.fadeOut = 0; c.fadeIn = Math.min(c.fadeIn, cut); T.clips.splice(++i, 0, r); a++;
    }
    if (!n && !a) { status('Nothing plays across the playhead'); return { layers: 0, audio: 0 }; }
    SPEEDTAB.clear(); syncAudio(true); refresh(); status(`Cut ${n + a} clip${n + a > 1 ? 's' : ''} at ${fmtTime(t)}`);
    return { layers: n, audio: a };
  }

  // ----- Slip and roll -----
  // Slip: the clip stays where it is on the timeline and shows an earlier or later part of its footage.
  // Roll: the cut between two clips moves; the first ends later (or sooner) and the second starts to match, and both
  // keep their footage where it was, so only the cut changes.
  const isClip = L => L?.type === 'video' && !!S.assets[L.p.asset];
  const srcLen = L => S.assets[L.p.asset]?.dur || 0;
  const rate = L => Math.max(.01, (L.keys.speed?.length ? state(L, lin(L)).speed : L.p.speed ?? 100) / 100);
  // how far a clip's footage can slip each way: back to the source's start, on to its end
  function slipRoom(L) {
    const v = L.p.vin || 0, used = (lout(L) - lin(L)) * rate(L);
    return [-v, Math.max(0, srcLen(L) - v - used)];
  }
  function slip(L, by) {
    if (!isClip(L)) throw new Error(`${L ? L.name : 'That'} is not a video clip, so it has no footage to slip`);
    const [lo, hi] = slipRoom(L), d = Math.max(lo, Math.min(hi, by));
    L.p.vin = Math.round(((L.p.vin || 0) + d) * 1000) / 1000;
    return { moved: Math.round(d * 1000) / 1000, source_in: L.p.vin, room: [Math.round((lo - d) * 100) / 100, Math.round((hi - d) * 100) / 100] };
  }
  // Moving a clip's start in time keeps its footage where it was (a head trim), as editors expect
  function trimIn(L, t) {
    const was = lin(L); L.in = t;
    if (isClip(L) && !L.p.reverse) L.p.vin = Math.max(0, (L.p.vin || 0) + (t - was) * rate(L));
  }
  // the clip that starts where this one ends (or ends where it starts), on screen as the other side of a cut
  const near1 = (a, b) => Math.abs(a - b) < .75 / FPS;
  function partner(L, edge) {
    const at = edge === 'out' ? lout(L) : lin(L);
    const all = S.layers.filter(X => X !== L && X.type !== 'audio' && (edge === 'out' ? near1(lin(X), at) : near1(lout(X), at)));
    return all.find(X => X.type === L.type) || all[0] || null;
  }
  function roll(L, by, edge) {
    if (!L) throw new Error('Pick a clip next to the cut');
    edge ||= Math.abs(lout(L) - time) <= Math.abs(lin(L) - time) ? 'out' : 'in';
    const B = partner(L, edge);
    if (!B) throw new Error(`Nothing starts where ${L.name} ${edge === 'out' ? 'ends' : 'starts'}, so there is no cut to roll`);
    const [A, Z] = edge === 'out' ? [L, B] : [B, L], cut = lout(A);
    // the cut can move as far as both clips have room: neither may vanish, run out of footage, or start before 0
    let lo = -(cut - lin(A) - 1 / FPS), hi = lout(Z) - cut - 1 / FPS;
    if (isClip(A) && !A.p.reverse) hi = Math.min(hi, (srcLen(A) - (A.p.vin || 0)) / rate(A) - (cut - lin(A)));
    if (isClip(Z) && !Z.p.reverse) lo = Math.max(lo, -(Z.p.vin || 0) / rate(Z));
    const d = Math.max(lo, Math.min(hi, by));
    A.out = cut + d; trimIn(Z, cut + d);
    return { moved: Math.round(d * 1000) / 1000, cut: Math.round((cut + d) * 1000) / 1000, first: A.name, second: Z.name };
  }
  // Slide: a clip between two others moves along the timeline with its footage; the clip before it ends later (or
  // sooner) and the one after starts to match, both keeping their footage in place, so nothing else moves and no gap opens
  function slide(L, by) {
    if (!L) throw new Error('Pick the clip to slide');
    const A = partner(L, 'in'), Z = partner(L, 'out');
    if (!A || !Z) throw new Error(`${L.name} needs a clip right before it and right after it to slide between; ${!A && !Z ? 'it has neither' : !A ? 'nothing ends where it starts' : 'nothing starts where it ends'}`);
    // as far as both neighbours have room: neither may vanish, the first may not run out of footage, the second may not start before its footage
    let lo = -(lin(L) - lin(A) - 1 / FPS), hi = lout(Z) - lout(L) - 1 / FPS;
    if (isClip(A) && !A.p.reverse) hi = Math.min(hi, (srcLen(A) - (A.p.vin || 0)) / rate(A) - (lout(A) - lin(A)));
    if (isClip(Z) && !Z.p.reverse) lo = Math.max(lo, -(Z.p.vin || 0) / rate(Z));
    // whole frames, never past the room
    const f = Math.round(by * FPS), d = (f < 0 ? Math.max(f, Math.min(0, Math.ceil(lo * FPS - 1e-6))) : Math.min(f, Math.max(0, Math.floor(hi * FPS + 1e-6)))) / FPS;
    if (!d) return { moved: 0, start: r3s(lin(L)), before: A.name, after: Z.name };
    A.out = lout(A) + d; trimIn(Z, lin(Z) + d); if (Z.p.vin != null) Z.p.vin = Math.round(Z.p.vin * 1e6) / 1e6;
    // the clip and anything inside it move with their keys, as a move does
    for (const X of [L, ...S.layers.filter(k => k.parent === L.id)]) {
      const len = lout(X) - lin(X); X.in = lin(X) + d; X.out = X.in + len;
      for (const ks of Object.values(X.keys)) for (const k of ks) k.t = Math.max(0, k.t + d);
    }
    return { moved: r3s(d), start: r3s(lin(L)), before: A.name, after: Z.name };
  }
  const r3s = v => Math.round(v * 1000) / 1000;
  // for a drag: each move slides from where the drag began
  function slideFrom(L) {
    const A = partner(L, 'in'), Z = partner(L, 'out'), Xs = [L, ...S.layers.filter(k => k.parent === L.id)];
    const was = { A: A && [A.out], Z: Z && [Z.in, Z.p.vin], X: Xs.map(X => [X, X.in, X.out, Object.values(X.keys).flat().map(k => [k, k.t])]) };
    return d => {
      if (A) A.out = was.A[0]; if (Z) { Z.in = was.Z[0]; Z.p.vin = was.Z[1]; }
      for (const [X, i, o, ks] of was.X) { X.in = i; X.out = o; for (const [k, t] of ks) k.t = t; }
      return slide(L, d);
    };
  }
  const frames = n => n / FPS;
  const doSlip = n => { const L = cur(); if (!L) return status('Select a video clip first');
    try { const r = slip(L, frames(n)); refresh(); status(r.moved ? `Slipped ${L.name} ${r.moved > 0 ? 'later' : 'earlier'} in its footage, from ${fmtTime(r.source_in)}` : `${L.name} has no more footage that way`); } catch (e) { status(e.message); } };
  const doSlide = n => { const L = cur(); if (!L) return status('Select the clip to slide');
    try { const r = slide(L, frames(n)); refresh(); status(r.moved ? `Slid ${L.name} to ${fmtTime(r.start)}: ${r.before} ends and ${r.after} starts with it` : 'No more room to slide that way'); } catch (e) { status(e.message); } };
  const doRoll = n => { try { const r = roll(cur(), frames(n)); refresh(); status(r.moved ? `Rolled the cut to ${fmtTime(r.cut)}` : 'No more room to roll that cut'); } catch (e) { status(e.message); } };
  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Edit', 'Slip clip a frame earlier', 'mod+alt+,', () => doSlip(-1));
  addCmd('Edit', 'Slip clip a frame later', 'mod+alt+.', () => doSlip(1));
  addCmd('Edit', 'Slip clip ten frames earlier', 'mod+alt+shift+,', () => doSlip(-10));
  addCmd('Edit', 'Slip clip ten frames later', 'mod+alt+shift+.', () => doSlip(10));
  addCmd('Edit', 'Roll the cut a frame earlier', 'mod+alt+[', () => doRoll(-1));
  addCmd('Edit', 'Roll the cut a frame later', 'mod+alt+]', () => doRoll(1));
  addCmd('Edit', 'Roll the cut to the playhead', '', () => { const L = cur(); if (!L) return status('Select a clip next to the cut');
  addCmd('Edit', 'Slide the clip a frame earlier', 'mod+alt+shift+[', () => doSlide(-1));
  addCmd('Edit', 'Slide the clip a frame later', 'mod+alt+shift+]', () => doSlide(1));
  addCmd('Edit', 'Slide the clip to start at the playhead', '', () => { const L = cur(); if (!L) return status('Select the clip to slide'); doSlide(Math.round((time - lin(L)) * FPS)); });
    const edge = Math.abs(lout(L) - time) <= Math.abs(lin(L) - time) ? 'out' : 'in'; try { const r = roll(L, time - (edge === 'out' ? lout(L) : lin(L)), edge); refresh(); status(`Rolled the cut to ${fmtTime(r.cut)}`); } catch (e) { status(e.message); } });

  // ----- J K L -----
  let shuttle = 0, sh = null, lastT = 0;
  function run(now) {
    if (!shuttle) { sh = null; return; }
    const dt = (now - lastT) / 1000; lastT = now;
    const t = time + dt * shuttle;
    if (t <= 0 || t >= S.dur) { shuttle = 0; seek(Math.max(0, Math.min(S.dur, t))); sh = null; return status('Stopped'); }
    seek(t); sh = requestAnimationFrame(run);
  }
  function shuttleTo(dir) {
    if (dir === 0) { if (playing) togglePlay(); shuttle = 0; return status('Stopped'); }
    const speeds = [1, 2, 4, 8];
    if (dir > 0 && !shuttle && !playing) { togglePlay(); return; }        // L: plain play first, with its sound
    let now = playing ? 1 : shuttle;
    if (playing) togglePlay();
    if (Math.sign(now) !== dir) now = 0;
    const next = speeds[Math.min(speeds.length - 1, speeds.indexOf(Math.abs(now)) + 1)] * dir;
    shuttle = next; status(`${dir > 0 ? 'Forwards' : 'Backwards'} ×${Math.abs(next)}`);
    if (!sh) { lastT = performance.now(); sh = requestAnimationFrame(run); }
  }
  addEventListener('keydown', e => {
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.modal-wrap, .palette, .pop')) return;
    if (typeof Pixels !== 'undefined' && Pixels.tool) return;   // painting has keys of its own (L lasso, Shift+⌫ fill)
    if (typeof Design !== 'undefined' && (Design.editing != null || Design.pen)) return;   // editing points has keys of its own (C cuts, J joins)
    if (e.key === 'Backspace' && e.shiftKey || e.key === 'Delete' && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); rippleDelete(); return; }
    if (S.mode === 'image') return;
    const k = e.key.toLowerCase();
    if (k === 'j' || k === 'l' || k === 'k') {
      if (k === 'k' && !shuttle && !playing) return;     // K with nothing playing is keyframing, as before
      e.preventDefault(); e.stopImmediatePropagation(); shuttleTo(k === 'l' ? 1 : k === 'j' ? -1 : 0);
    }
  }, true);

  // ----- for agents -----
  const layerOf = id => S.layers.find(l => l.id === +id) || S.layers.find(l => l.name === id);
  Object.assign(LIVE.ops, {
    slip_clip: a => { const L = layerOf(a.id); if (!L) throw new Error(`No layer ${a.id}`);
      const r = slip(L, +a.by || 0); refresh(); return { ok: true, message: `slipped ${L.name} by ${r.moved}s; its footage now starts at ${r.source_in}s`, ...r }; },
    slide_clip: a => { const L = layerOf(a.id); if (!L) throw new Error(`No layer ${a.id}`);
      const by = a.start != null ? +a.start - lin(L) : +a.by; if (!isFinite(by)) throw new Error('Give by (seconds, + later) or start (where it should start)');
      const r = slide(L, by); refresh(); return { ok: true, message: r.moved ? `slid ${L.name} by ${r.moved}s to start at ${r.start}s; ${r.before} and ${r.after} took up the change` : `${L.name} has no room to slide that way`, ...r }; },
    roll_edit: a => { const L = layerOf(a.id); if (!L) throw new Error(`No layer ${a.id}`);
      const r = roll(L, +a.by || 0, a.edge === 'in' || a.edge === 'out' ? a.edge : (a.edge ? null : 'out')); refresh();
      return { ok: true, message: `moved the cut between ${r.first} and ${r.second} by ${r.moved}s, to ${r.cut}s`, ...r }; },
    remove_pauses: async a => { const L = S.layers.find(l => l.id === +a.id) || S.layers.find(l => l.name === a.id); if (!L) throw new Error(`No layer ${a.id}`);
      if (a.smooth != null && a.smooth !== false && a.smooth !== true && !(+a.smooth > 0)) throw new Error('smooth: true, or the smooth cut\'s length in seconds');
      const r = await removePauses(L, { floor: a.below_db ?? null, longest: a.longer_than ?? .45, pad: a.keep ?? .12, ripple: a.ripple !== false, smooth: a.smooth || false });
      return { ok: true, message: r.removed ? `took ${r.removed}s of pauses out of ${L.name} in ${r.cuts} cuts${a.smooth ? ', each one a smooth cut' : ''}` : `${L.name} has no pauses that long`, ...r }; },
    split_at_cuts: async a => { const L = S.layers.find(l => l.id === +a.id) || S.layers.find(l => l.name === a.id); if (!L) throw new Error(`No layer ${a.id}`);
      const r = await splitAtCuts(L, { strength: a.sensitivity ?? 1 });
      return { ok: true, message: r.cuts.length ? `split ${L.name} into ${r.layers.length} shots` : `found no cuts in ${L.name}`, ...r }; },
  });

  function menu(L) {
    return [{ label: 'Remove pauses', act: async () => { status('Listening for pauses…');
        try { const r = await removePauses(L); status(r.removed ? `Took ${fmtTime(r.removed)} of pauses out, in ${r.cuts} cuts` : 'No pauses long enough to take out'); } catch (err) { status(err.message); } } },
      { label: 'Remove pauses, smoothing the cuts', act: async () => { status('Listening for pauses…');
        try { const r = await removePauses(L, { smooth: true }); status(r.removed ? `Took ${fmtTime(r.removed)} of pauses out, in ${r.cuts} smooth cuts` : 'No pauses long enough to take out'); } catch (err) { status(err.message); } } },
      { label: 'Split at scene cuts', act: async () => { status('Looking for cuts…');
        try { const r = await splitAtCuts(L); status(r.cuts.length ? `Split into ${r.layers.length} shots` : 'No cuts found'); } catch (err) { status(err.message); } } }];
  }
  addCmd('Timeline', 'Ripple trim the start to the playhead (the clip under it, everything after moves up)', 'shift+[', () => rippleTrim('start'));
  addCmd('Timeline', 'Ripple trim the end to the playhead (the clip under it, everything after moves up)', 'shift+]', () => rippleTrim('end'));
  addCmd('Timeline', 'Cut everything at the playhead (every clip and sound under it)', 'mod+shift+k', () => splitAll());
  Object.assign(LIVE.ops, {
    ripple_trim: a => { if (a.at != null) time = frame(+a.at); const r = rippleTrim(a.side === 'end' ? 'end' : 'start'); if (!r) throw new Error('No clip plays across that time');
      return { ok: true, message: `took ${r.seconds}s off the ${a.side === 'end' ? 'end' : 'start'} of ${r.clip}; everything after moved up`, ...r }; },
    split_all: a => { if (a.at != null) time = frame(+a.at); const r = splitAll(); return { ok: true, message: `cut ${r.layers} layer(s) and ${r.audio} audio clip(s) at ${time}s`, ...r }; },
  });

  return { loudness, quietSpans, removePauses, findCuts, splitAtCuts, rippleDelete, rippleTrim, splitAll, shiftAfter, slip, slipRoom, roll, slide, slideFrom, trimIn, menu };
})();
