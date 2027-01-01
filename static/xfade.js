// Crossfade sound: two sound clips that meet on one track cross from one to the other. They overlap, the first fading
// out while the second fades in, each with an even-power fade so the sound does not dip in the middle. The overlap
// comes from the sound each clip has past the cut (the first's after its end, the second's before its start), half
// from each when both have it, more from one when the other has less; clips with no sound past the cut fade out and
// in at the cut instead. Right-click a clip for Crossfade (into the next clip, from the one before, its length, or
// taken off), or press Cmd or Ctrl+Shift+D for the cut nearest the playhead on every track. Edit lists keep it as a
// transition. Agents use crossfade_sound.
const Crossfade = (() => {
  const EPS = 1e-3, NEAR = .05, DEF = 1, r4 = v => Math.round(v * 1e4) / 1e4;
  const end = c => c.start + c.len;
  // the clip after c on its track that meets its end, overlaps it, or starts a hair after it
  function nextOf(T, c) { let best = null;
    for (const x of T.clips) if (x !== c && x.start > c.start + EPS && x.start <= end(c) + NEAR && end(x) > end(c) + EPS && (!best || Math.abs(x.start - end(c)) < Math.abs(best.start - end(c)))) best = x;
    return best; }
  function prevOf(T, c) { let best = null;
    for (const x of T.clips) if (x !== c && nextOf(T, x) === c && (!best || Math.abs(end(x) - c.start) < Math.abs(end(best) - c.start))) best = x;
    return best; }
  const overlap = (A, B) => end(A) - B.start;
  // back to a plain cut in the middle of the overlap
  function uncross(A, B) {
    const ov = overlap(A, B); if (ov > EPS) { const cut = B.start + ov / 2, k = cut - B.start; A.len = r4(cut - A.start); B.start = r4(cut); B.in = r4(B.in + k); B.len = r4(B.len - k); }
    A.fadeOut = 0; B.fadeIn = 0; delete A.foShape; delete B.fiShape;
  }
  // A crosses into B over d seconds; what came of it
  function cross(A, B, d = DEF) {
    d = Math.max(1 / FPS, +d || DEF); uncross(A, B);
    const cut = B.start, spareA = Math.max(0, soundDur(A) - (A.in + (cut - A.start))), spareB = Math.max(0, B.in);
    // the fade must fit in each clip beside its other fade
    const maxB = Math.max(0, cut - A.start - (A.fadeIn || 0)), maxA = Math.max(0, end(B) - cut - (B.fadeOut || 0));
    let ea = Math.min(d / 2, spareA, maxA), eb = Math.min(d - ea, spareB, maxB); ea = Math.min(d - eb, spareA, maxA);
    if (ea + eb < 1 / FPS) {
      // no sound past the cut to overlap: each fades at the cut, half the length on each side
      A.fadeOut = r4(Math.min(d / 2, A.len - (A.fadeIn || 0))); B.fadeIn = r4(Math.min(d / 2, B.len - (B.fadeOut || 0))); A.foShape = B.fiShape = 'power'; clampFades(A); clampFades(B);
      return { overlap: 0, fade_out: A.fadeOut, fade_in: B.fadeIn, note: 'neither clip has sound past the cut, so each fades at the cut; lengthen the first clip\'s sound or move the second\'s start into its sound to cross them' };
    }
    A.len = r4(cut - A.start + ea); B.start = r4(cut - eb); B.in = r4(B.in - eb); B.len = r4(B.len + eb);
    const ov = r4(ea + eb); A.fadeOut = ov; B.fadeIn = ov; A.foShape = B.fiShape = 'power'; clampFades(A); clampFades(B);
    const short = ov < d - 1e-3 ? `; ${r4(ov)} s of the ${r4(d)} asked for, all the sound there is past the cut` : '';
    return { overlap: ov, before_cut: r4(eb), after_cut: r4(ea), note: `crossed over ${ov} s${short}` };
  }
  const done = msg => { syncAudio(true); refresh(); if (msg) status(msg); };
  const nameOf = c => S.sounds?.[c.sound]?.name || 'clip';
  const crossed = (A, B) => overlap(A, B) > EPS && A.fadeOut > 0 && B.fadeIn > 0;
  // the right-click menu of a sound clip
  function clipItems(T, c) {
    const B = nextOf(T, c), A = prevOf(T, c), out = [];
    const ask = async (P, Q) => { const v = await UI.prompt('Crossfade length in seconds', String(crossed(P, Q) ? r4(overlap(P, Q)) : DEF), 'Crossfade'); if (v == null || !(+v > 0)) return; done(`Crossfade: ${cross(P, Q, +v).note}`); };
    const sub = [];
    if (B) sub.push({ label: crossed(c, B) ? `Into ${nameOf(B)}: length…` : `Into the next clip (${nameOf(B)})`, act: () => crossed(c, B) ? ask(c, B) : done(`Crossfade: ${cross(c, B).note}`) });
    if (A) sub.push({ label: crossed(A, c) ? `From ${nameOf(A)}: length…` : `From the clip before (${nameOf(A)})`, act: () => crossed(A, c) ? ask(A, c) : done(`Crossfade: ${cross(A, c).note}`) });
    if (B && !crossed(c, B)) sub.push({ label: 'Into the next clip, length…', act: () => ask(c, B) });
    if (B && crossed(c, B) || A && crossed(A, c)) sub.push('-', { label: 'Take the crossfade off', act: () => { if (B && crossed(c, B)) uncross(c, B); if (A && crossed(A, c)) uncross(A, c); done('Crossfade taken off: the clips meet at a cut again'); } });
    if (sub.length) out.push({ label: 'Crossfade', sub });
    if (c.fadeIn > 0 || c.fadeOut > 0) { const even = c.fiShape === 'power' || c.foShape === 'power';
      out.push({ label: 'Even-power fades', check: even, act: () => { if (even) { delete c.fiShape; delete c.foShape; } else c.fiShape = c.foShape = 'power'; done(even ? 'Straight fades' : 'Even-power fades: the sound keeps its loudness through a crossfade'); } }); }
    return out;
  }
  // every track's cut nearest the playhead, within a second
  function atPlayhead(d = DEF) {
    let n = 0, short = 0;
    for (const T of tracks()) { let best = null, bd = 1 + EPS;
      for (const A of T.clips) { const B = nextOf(T, A); if (!B) continue; const at = overlap(A, B) > 0 ? B.start + overlap(A, B) / 2 : B.start, dd = Math.abs(at - time); if (dd < bd) { bd = dd; best = [A, B]; } }
      if (best) { const r = cross(best[0], best[1], d); n++; if (!r.overlap) short++; } }
    if (!n) { status('No two sound clips meet near the playhead'); return 0; }
    done(`Crossfaded ${n} cut${n > 1 ? 's' : ''} at the playhead` + (short ? ` (${short} with no sound past the cut fade there instead)` : '')); return n;
  }
  document.addEventListener('DOMContentLoaded', () => {
    const cmd = { group: 'Audio', label: 'Crossfade the sound at the playhead', keys: ['mod+shift+d'], run: () => atPlayhead() }; COMMANDS.push(cmd); BINDINGS.set('mod+shift+d', cmd);
    Object.assign(LIVE.ops, {
      crossfade_sound: a => {
        const [T, c] = findClip(String(a.clip)); if (!c) throw new Error(`no audio clip "${a.clip}". Clips: ${allClips().map(([, x]) => x.id).join(', ') || 'none'}`);
        const back = a.with === 'previous' || a.with === 'before', other = back ? prevOf(T, c) : nextOf(T, c);
        if (!other) throw new Error(`${nameOf(c)} meets no clip ${back ? 'before it' : 'after it'} on its track: crossfades join two clips that meet or overlap on one track`);
        const [A, B] = back ? [other, c] : [c, other];
        if (a.remove) { uncross(A, B); done(); return { ok: true, removed: true, first: A.id, second: B.id, cut: B.start }; }
        const r = cross(A, B, a.length ?? DEF); done(); return { ok: true, first: A.id, second: B.id, ...r, first_clip: { start: A.start, length: A.len, fade_out: A.fadeOut }, second_clip: { start: B.start, source_start: B.in, length: B.len, fade_in: B.fadeIn } };
      },
    });
  });
  return { nextOf, prevOf, cross, uncross, clipItems, atPlayhead, crossed };
})();
