// Frame rates: a project plays, steps, snaps and exports at its own rate, as an editor's sequence does: 23.976, 24,
// 25, 29.97, 30, 50, 59.94 or 60 frames a second (Frame rate, in Composition). The NTSC rates are kept exact
// (24000/1001, 30000/1001, 60000/1001), and timecode at 29.97 and 59.94 is drop frame, as broadcasters write it
// (00:01:00;02 follows 00:00:59;29), so it keeps to the clock. The rate changes nothing's timing: what is on the
// timeline stays where it is, with its starts, ends and the length moved to the nearest frame of the new rate.
// Exports default to the project's rate; the edit lists and timelines written for other editors (EDL, FCPXML, XML,
// OTIO) carry it, burned-in timecode and the slate show it. Agents use set_frame_rate.
const Rates = (() => {
  const LIST = [['23.976', 24000 / 1001], ['24', 24], ['25', 25], ['29.97', 30000 / 1001], ['30', 30], ['50', 50], ['59.94', 60000 / 1001], ['60', 60]];
  const exact = v => { const n = +v; for (const [k, r] of LIST) if (String(v) === k || Math.abs(r - n) < .006) return r; return n > 0 && n <= 240 ? n : 30; };
  const name = (r = FPS) => { for (const [k, x] of LIST) if (Math.abs(x - r) < .001) return k; return String(+(+r).toFixed(3)); };
  const base = (r = FPS) => Math.round(r), ntsc = (r = FPS) => Math.abs(r - Math.round(r)) > .001;
  const drop = (r = FPS) => ntsc(r) && (base(r) === 30 || base(r) === 60);
  // as a fraction, for files that want one: 30000/1001, or 25/1
  const fraction = (r = FPS) => ntsc(r) ? [base(r) * 1000, 1001] : [Math.round(r), 1];
  // timecode (HH:MM:SS:FF) of a time; drop frame leaves out frame numbers 0 and 1 (0 to 3 at 59.94) at the start of
  // every minute but each tenth, so the count keeps up with the clock
  function tc(t, r = FPS, df = drop(r)) {
    const B = base(r); let f = Math.max(0, Math.round(t * r));
    if (df) { const d = B === 60 ? 4 : 2, perMin = B * 60 - d, per10 = perMin * 10 + d, D = Math.floor(f / per10), M = f % per10; f += d * 9 * D + (M > d ? d * Math.floor((M - d) / perMin) : 0); }
    const ff = f % B, s = Math.floor(f / B), p = n => String(n).padStart(2, '0');
    return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}${df ? ';' : ':'}${p(ff)}`;
  }
  // the project's rate follows the project (opening one, undo, a new one), and exports follow it
  let was = null;
  function sync() {
    const r = exact(S.fps || 30); FPS = r;
    if (was !== r) { if (was != null && typeof exportOpts !== 'undefined' && Math.abs((+exportOpts.fps || 30) - was) < .001) exportOpts.fps = r; was = r; }
  }
  const snap = (t, r) => Math.round(t * r) / r;
  function set(v) {
    if (!Number.isFinite(+v)) throw new Error(`the frame rate is ${LIST.map(l => l[0]).join(', ')}`);
    const r = exact(v); if (!LIST.some(([, x]) => x === r)) throw new Error(`the frame rate is ${LIST.map(l => l[0]).join(', ')}`);
    if (Math.abs(r - FPS) < 1e-9) return { fps: name(r), changed: false };
    S.fps = name(r);
    // starts, ends, clips, markers and the length on the new frames; keys keep their times
    for (const L of S.layers) { if (L.in != null) L.in = snap(L.in, r); if (L.out != null) L.out = snap(L.out, r); }
    for (const T of S.audioTracks || []) for (const c of T.clips || []) { c.start = snap(c.start, r); c.len = Math.max(1 / r, snap(c.len, r)); }
    for (const m of S.markers || []) m.t = snap(m.t, r);
    S.dur = Math.max(1 / r, Math.ceil(S.dur * r - 1e-6) / r); FPS = r; time = Math.min(S.dur, snap(time, r));
    if (typeof exportOpts !== 'undefined') exportOpts.fps = r; was = r;
    refresh(); return { fps: name(r), changed: true };
  }
  function board() {
    const b = document.getElementById('afps'); if (!b) return;
    b.innerHTML = `<span>${name()} fps</span>${ICON.chev}`; b.title = drop() ? 'Timecode counts in drop frame, so it keeps to the clock' : '';
  }
  document.getElementById('afps')?.addEventListener('click', e => UI.menu(e.currentTarget,
    LIST.map(([k, r]) => ({ value: k, label: `${k} fps`, hint: k === '23.976' ? 'film on NTSC' : k === '24' ? 'film' : k === '25' ? 'Europe TV' : k === '29.97' ? 'US TV, drop frame' : k === '30' ? 'web' : k === '50' ? 'Europe sport' : k === '59.94' ? 'US sport' : 'games, screen' })),
    name(), v => { const r = set(v); status(r.changed ? `The project now plays at ${r.fps} frames a second` : `It is already ${r.fps} fps`); }));
  const CHOICES = LIST.map(([k, r]) => [r, k]);
  COMMANDS.push({ group: 'Timeline', label: 'Frame rate…', keys: [], run: () => document.getElementById('afps')?.click() });
  LIVE.ops.set_frame_rate = a => { const r = set(a?.fps ?? 30); return { ok: true, ...r, drop_frame: drop(), length: Math.round(S.dur * 1000) / 1000 }; };
  sync(); board();
  return { LIST, CHOICES, exact, name, base, ntsc, drop, fraction, tc, sync, set, board };
})();
