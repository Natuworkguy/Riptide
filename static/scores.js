// ---------- music on real instruments ----------
// Music written as notes and played on recordings of real players, not synthesized: the server's sampler has an
// upright piano, string sections (held, short and plucked), horn, trumpet, trombone, tuba, woodwinds, harp,
// glockenspiel and timpani, recorded note by note. A bed is written here for the length of a film: an opening, a
// build, the full sound, a breath and a last hit where the film's end lands, its notes played a little off the grid
// and a little unevenly, as players would. The server plays the score into one sound, which goes on a track like any
// other. The first time a score needs an instrument, the server fetches its recordings; after that it is kept.
const Scores = (() => {
  const r3 = v => Math.round(v * 1000) / 1000, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ----- writing notes -----
  let seed = 1;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  // a note (or a chord, N a list) on instrument I at beat T for D beats, V how hard
  function note(out, i, t, n, d, v, o = {}) {
    if (d <= 0) return;
    out.push({ i, t: r3(Math.max(0, t + (t > 0 ? (rnd() - .5) * .03 : 0))), n, d: r3(d), v: r3(clamp(v + (rnd() - .5) * .07, .05, 1)), ...o });
  }
  // a chord is its root (0 is C) and its kind; its notes in a range of keys
  const MAJ = [0, 4, 7], MIN = [0, 3, 7];
  const chord = (root, minor) => ({ root: ((root % 12) + 12) % 12, steps: minor ? MIN : MAJ });
  const tones = (c, lo, hi) => { const o = []; for (let k = lo; k <= hi; k++) if (c.steps.includes(((k - c.root) % 12 + 12) % 12)) o.push(k); return o; };
  // the root in the octave from LO up
  const rootFrom = (c, lo) => lo + ((c.root - lo) % 12 + 12) % 12;
  const third = c => c.root + c.steps[1], fifth = c => c.root + 7;
  const up = (pc, lo) => lo + ((pc - lo) % 12 + 12) % 12;

  // where the sections fall in a film of BARS bars whose last hit lands at bar HIT
  function plan(o) {
    const hit = clamp(Math.round(o.hit ?? o.bars - 2), 1, o.bars), a = clamp(Math.round(hit * .25), 1, 4);
    const b = clamp(Math.round(hit * .6), Math.min(hit, a + 1), hit);
    return { hit, a: Math.min(a, hit), b, bars: Math.max(o.bars, hit + 1), part: bar => bar < a ? 'intro' : bar < b ? 'build' : 'full' };
  }
  // how far through its section a bar is, 0 to 1
  const through = (p, bar) => { const [s, e] = bar < p.a ? [0, p.a] : bar < p.b ? [p.a, p.b] : [p.b, p.hit]; return e - s > 1 ? (bar - s) / (e - s - 1) : 1; };

  // ----- the beds -----
  const BEDS = {
    // D minor, a string ostinato, timpani and brass: the sound of a big reveal
    epic: {
      label: 'Epic: strings, brass and timpani', bpm: 96, room: .5,
      about: 'D minor. Low strings and a piano figure open it; short strings start a driving figure with timpani under it; horns, trombones and a tuba come in with a melody; a breath, then one hit with everyone, where the end lands.',
      write(o) {
        const p = plan(o), out = [], key = 2;
        const prog = [chord(key, true), chord(key + 8), chord(key + 3), chord(key + 10)];
        // the melody, as steps of the minor scale from the key, over four bars; the second time round it climbs
        const SC = [0, 2, 3, 5, 7, 8, 10], deg = d => 62 + SC[((d - 1) % 7 + 7) % 7] + 12 * Math.floor((d - 1) / 7);
        const TUNE = [[[1, 2], [3, 1], [5, 1]], [[6, 3], [5, 1]], [[5, 2], [4, 1], [3, 1]], [[2, 4]],
          [[5, 2], [6, 1], [7, 1]], [[8, 3], [7, 1]], [[6, 2], [5, 2]], [[4, 2], [5, 2]]];
        for (let bar = 0; bar < p.hit; bar++) {
          const t = bar * 4, c = prog[bar % 4], sec = p.part(bar), k = through(p, bar), last = bar === p.hit - 1, len = last ? 3 : 4;
          const lo = rootFrom(c, 34), mid = rootFrom(c, 45), timp = rootFrom(c, 36);
          const big = sec === 'full' ? .66 + .18 * k : sec === 'build' ? .5 + .15 * k : .42 + .1 * k;
          // low strings, held under everything
          note(out, 'basses', t, lo, len, big * .9, { a: sec === 'intro' ? 1.4 : .5 });
          note(out, 'cellos', t, [mid, mid + 7], len, big * .85, { a: sec === 'intro' ? 1.2 : .4 });
          if (sec === 'intro' || sec === 'build') {
            // a quiet, high piano figure, a low octave under it on the bar
            const hi = [up(fifth(c), 67), up(c.root, 72), up(third(c), 72), up(c.root, 72)];
            if (sec === 'intro' || k < .5) hi.forEach((n, i) => i < len && note(out, 'piano', t + i, n, 1.2, .42 + .06 * (i === 0), { r: 1 }));
            note(out, 'piano', t, [lo - 12, lo], 3, .5, { r: 2 });
          }
          if (sec !== 'intro') {
            // the drive: short strings in eighths, accented three, three and two
            const fig = [mid, mid, mid + 12, mid, mid, mid + 12, mid + 7, mid];
            for (let e = 0; e < len * 2; e++) note(out, 'spiccato cellos', t + e / 2, fig[e], .5, (e % 3 === 0 ? .78 : .52) * (sec === 'build' ? .85 + .15 * k : 1));
            if (sec === 'full' || k >= .5) for (let e = 0; e < len * 2; e++) note(out, 'spiccato violins', t + e / 2, e % 2 ? up(fifth(c), 67) : up(c.root, 74), .5, e % 4 === 0 ? .66 : .46);
            // timpani on the one and the and of three; every beat in the last bar of the build
            const lastBuild = sec === 'build' && bar === p.b - 1;
            for (const b of lastBuild ? [0, 1, 2, 3] : [0, 2.5]) if (b < len) note(out, 'timpani hit', t + b, timp, 1, (lastBuild ? .5 + b * .12 : b ? .55 : .72) * (sec === 'full' ? 1.1 : .9));
            // horns, held on the middle of the chord, louder as it builds
            note(out, 'horn', t, tones(c, 53, 62).slice(-2), len, sec === 'build' ? .36 + .18 * k : .5, { a: .45 });
          }
          if (sec === 'full') {
            note(out, 'violins', t, [up(c.root, 74), up(third(c), 74)], len, .55 + .1 * k, { a: .3 });
            note(out, 'violas', t, up(fifth(c), 55), len, .5, { a: .3 });
            note(out, 'trombone', t, [mid, mid + 7], len, .5 + .15 * k, { a: .15 });
            note(out, 'tuba', t, lo, len, .55 + .15 * k, { a: .1 });
            // the tune, on the horn, the trumpet joining in the last two bars
            const phrase = TUNE[(bar - p.b) % 8];
            let b = 0;
            for (const [d, n] of phrase) {
              const l = Math.min(n, len - b); if (l <= 0) break;
              note(out, 'horn', t + b, deg(d), l, .7 + .12 * k, { a: .08 });
              if (bar >= p.hit - 2) note(out, 'trumpet', t + b, deg(d), l, .55, { a: .05 });
              b += n;
            }
          }
          // a roll swelling into the breath
          if (last && p.hit > 1) note(out, 'timpani', t, timp, 3, .75, { a: 3 * 60 / this.bpm });
        }
        // the hit: everyone at once, on the key's minor chord, ringing on
        const t = p.hit * 4, ring = Math.min(8, Math.max(2, (p.bars - p.hit) * 4)), root = key;
        note(out, 'basses', t, up(root, 26), ring, .95, { a: 0, r: 2 });
        note(out, 'cellos', t, [up(root, 38), up(root + 7, 45)], ring, .95, { a: 0, r: 2 });
        note(out, 'violas', t, [up(root + 7, 55), up(root, 60)], ring, .9, { a: 0, r: 2 });
        note(out, 'violins', t, [up(root, 60), up(root + 3, 64), up(root + 7, 67), up(root, 72)], ring, .9, { a: 0, r: 2.5 });
        note(out, 'horn', t, [up(root + 3, 62), up(root + 7, 67)], ring, .9, { a: 0, r: 2 });
        note(out, 'trombone', t, [up(root, 46), up(root + 7, 53)], ring * .75, .9, { a: 0, r: 1.5 });
        note(out, 'tuba', t, up(root, 34), ring * .75, .9, { a: 0, r: 1.5 });
        note(out, 'trumpet', t, up(root, 72), 2, .8, { a: 0, r: 1 });
        note(out, 'timpani hit', t, up(root, 36), 2, 1);
        note(out, 'piano', t, [up(root, 26), up(root, 38)], ring, .9, { r: 3 });
        return out;
      },
    },
    // C major, a piano and strings, a harp and bells: wonder, a lift
    wonder: {
      label: 'Wonder: piano, strings and harp', bpm: 84, room: .55,
      about: 'C major. A piano in moving eighths over soft strings; the violins take a tune, a harp sweeps up at each turn, bells sparkle; a soft roll, then a wide, bright last chord.',
      write(o) {
        const p = plan(o), out = [], prog = [chord(0), chord(7), chord(9, true), chord(5)];
        const TUNE = [[[76, 2], [74, 1], [72, 1]], [[74, 3], [67, 1]], [[72, 2], [71, 1], [69, 1]], [[69, 2], [72, 2]],
          [[79, 2], [76, 1], [72, 1]], [[74, 2], [71, 1], [74, 1]], [[76, 2], [72, 1], [69, 1]], [[77, 3], [76, 1]]];
        for (let bar = 0; bar < p.hit; bar++) {
          const t = bar * 4, c = prog[bar % 4], sec = p.part(bar), k = through(p, bar), last = bar === p.hit - 1, len = last ? 3 : 4;
          const lo = rootFrom(c, 36), mid = rootFrom(c, 48);
          const lift = sec === 'full' ? .58 + .14 * k : sec === 'build' ? .46 + .12 * k : .4;
          // the piano: a broken chord in eighths, rising and falling
          const arp = [mid, mid + 7, up(c.root, 60), up(third(c), 60), up(fifth(c), 64), up(third(c), 60), up(c.root, 60), mid + 7];
          for (let e = 0; e < len * 2; e++) note(out, 'piano', t + e / 2, arp[e], .9, (e % 4 === 0 ? .48 : .36) * (sec === 'intro' ? .9 : 1), { r: .8 });
          note(out, 'piano', t, lo, len, .42, { r: 1.5 });
          // strings: soft, swelling in
          note(out, 'cellos', t, [lo, up(fifth(c), 48)], len, lift * .8, { a: 1 });
          note(out, 'violas', t, tones(c, 55, 64).slice(0, 2), len, lift * .7, { a: 1.1 });
          if (sec !== 'intro') {
            note(out, 'basses', t, rootFrom(c, 28), len, lift * .75, { a: .8 });
            if (bar % 2 === 0) tones(c, 48, 84).slice(0, 10).forEach((n, i) => note(out, 'harp', t + i * .125, n, 2, .45 + i * .02, { r: 2 }));
          }
          if (sec === 'build') note(out, 'violins', t, tones(c, 67, 79).slice(-2), len, .38 + .2 * k, { a: .8 });
          if (sec === 'full') {
            let b = 0;
            for (const [n, d] of TUNE[(bar - p.b) % 8]) { const l = Math.min(d, len - b); if (l <= 0) break; note(out, 'violins', t + b, n, l, .62 + .1 * k, { a: .15 }); b += d; }
            note(out, 'violins', t, up(third(c), 64), len, .45, { a: .4 });
            note(out, 'horn', t, tones(c, 55, 64).slice(-1), len, .4, { a: .6 });
            for (const b of [0, 2]) if (b < len) note(out, 'glockenspiel', t + b, up(b ? fifth(c) : c.root, 84), 1, .38, { r: 1.5 });
          }
          if (last && p.hit > 1) note(out, 'timpani', t, rootFrom(c, 36), 3, .5, { a: 3 * 60 / this.bpm });
        }
        const t = p.hit * 4, ring = Math.min(10, Math.max(3, (p.bars - p.hit) * 4));
        note(out, 'basses', t, 36, ring, .8, { a: .05, r: 2.5 });
        note(out, 'cellos', t, [36, 43, 52], ring, .8, { a: .05, r: 2.5 });
        note(out, 'violas', t, [55, 64], ring, .75, { a: .05, r: 2.5 });
        note(out, 'violins', t, [67, 72, 76, 84], ring, .8, { a: .05, r: 3 });
        note(out, 'horn', t, [60, 64], ring, .7, { a: .05, r: 2 });
        note(out, 'piano', t, [36, 48, 60, 64, 67, 72], ring, .7, { r: 4 });
        note(out, 'timpani hit', t, 36, 2, .7);
        [48, 52, 55, 60, 64, 67, 72, 76, 79, 84].forEach((n, i) => note(out, 'harp', t + i * .1, n, 3, .5, { r: 3 }));
        note(out, 'glockenspiel', t, [84, 88, 91], 2, .5, { r: 3 });
        return out;
      },
    },
    // A minor, a piano and strings, quiet: under words, a place, a slow reveal
    calm: {
      label: 'Calm: piano and strings', bpm: 72, room: .6,
      about: 'A minor to C. A piano playing broken chords over held strings, the violins coming in high, no drums; it ends on a soft chord, not a hit.',
      write(o) {
        const p = plan(o), out = [], prog = [chord(9, true), chord(5), chord(0), chord(7)];
        for (let bar = 0; bar < p.hit; bar++) {
          const t = bar * 4, c = prog[bar % 4], sec = p.part(bar), k = through(p, bar), len = bar === p.hit - 1 ? 3 : 4;
          const lo = rootFrom(c, 36), mid = rootFrom(c, 48);
          [lo, up(fifth(c), 48), up(c.root, 57), up(third(c), 60)].forEach((n, i) => i < len && note(out, 'piano', t + i, n, 2, i ? .3 : .4, { r: 1.5 }));
          note(out, 'cellos', t, mid, len, .32 + .15 * (sec !== 'intro') + .08 * k, { a: 1.4 });
          if (sec !== 'intro') note(out, 'violas', t, tones(c, 55, 64).slice(0, 2), len, .34 + .1 * k, { a: 1.2 });
          if (sec === 'full') note(out, 'violins', t, tones(c, 72, 81).slice(-2), len, .4 + .12 * k, { a: 1 });
          if (sec !== 'intro') note(out, 'basses', t, rootFrom(c, 28), len, .3 + .1 * k, { a: 1 });
        }
        const t = p.hit * 4, ring = Math.min(10, Math.max(3, (p.bars - p.hit) * 4));
        note(out, 'piano', t, [36, 48, 55, 64, 72], ring, .45, { r: 4 });
        note(out, 'cellos', t, [36, 43], ring, .45, { a: .6, r: 3 });
        note(out, 'violas', t, [55, 60], ring, .42, { a: .6, r: 3 });
        note(out, 'violins', t, [67, 76], ring, .4, { a: .8, r: 3 });
        return out;
      },
    },
  };
  const BED_LIST = Object.entries(BEDS).map(([k, b]) => [k, b.label]);

  // the score of bed KIND, BARS bars long, its last hit at bar HIT (4 beats a bar)
  function bed(kind, o = {}) {
    const B = BEDS[kind] || BEDS.epic, bars = clamp(Math.round(+o.bars || 8), 2, 200);
    seed = 7 + bars * 31 + (o.hit ?? 0);
    return { bpm: B.bpm, room: B.room, squeeze: .6, notes: B.write.call(B, { bars, hit: o.hit }) };
  }
  // the bars a bed needs to fill SECONDS, its hit at HIT seconds (on a bar line, or the bar before it)
  function fit(kind, seconds, hitAt) {
    const B = BEDS[kind] || BEDS.epic, bar = 4 * 60 / B.bpm;
    return { bars: Math.max(2, Math.ceil(seconds / bar)), hit: hitAt == null ? undefined : Math.max(1, Math.round(hitAt / bar)) };
  }

  // ----- playing them -----
  let known = null;
  async function ready(again = false) {
    if (known && !again) return known;
    try { const r = await fetch('/api/music/status'); known = r.ok ? await r.json() : { ready: false, error: `The server did not answer (${r.status})` }; }
    catch (e) { known = { ready: false, error: 'The server did not answer' }; }
    return known;
  }
  const PLAYED = new Map();     // score -> {src, dur}
  function played(score) {
    const k = JSON.stringify(score);
    if (!PLAYED.has(k)) PLAYED.set(k, (async () => {
      const r = await fetch('/api/music/play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: k });
      if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || `The music did not play (${r.status})`); }
      const blob = await r.blob(), src = await readURL(blob);
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      let buf; try { buf = await ac.decodeAudioData(await blob.arrayBuffer()); } finally { ac.close(); }
      return { src, dur: buf.duration };
    })().catch(e => { PLAYED.delete(k); throw e; }));
    return PLAYED.get(k);
  }
  // SCORE played, as a sound of this project called NAME: its id and length
  async function play(score, name = 'Music') {
    const a = await played(score), sid = newId('s');
    (S.sounds ||= {})[sid] = { name, dur: a.dur }; SND[sid] = a.src;
    return { sid, dur: a.dur };
  }
  // bed KIND written for the project (or SECONDS), on a track of its own from AT
  async function add(kind = 'epic', o = {}) {
    if (!BEDS[kind]) throw new Error(`There is no bed called ${kind}: ${Object.keys(BEDS).join(', ')}`);
    const at = Math.max(0, +o.at || 0), len = Math.max(2, +o.seconds || S.dur - at), f = fit(kind, len, o.hit != null ? o.hit - at : null);
    const { sid, dur } = await play(bed(kind, f), `${BEDS[kind].label.split(':')[0]} (played)`);
    const T = { id: newId('t'), name: o.track || 'Music', muted: false, volume: o.volume ?? .8, clips: [] }; (S.audioTracks ||= []).push(T);
    T.clips.push({ id: newId('c'), sound: sid, start: r3(at), in: 0, len: r3(Math.min(dur, S.dur - at)), fadeIn: 0, fadeOut: o.fadeOut ?? 1.2 });
    return { sid, track: T.id, dur, bars: f.bars };
  }

  const addCmd = (label, run) => COMMANDS.push({ group: 'Sound', label, keys: [], run });
  for (const [k, B] of Object.entries(BEDS)) addCmd(`Add music played on real instruments: ${B.label.split(':')[0]}`, async () => {
    status(`Playing the ${k} bed on real instruments (the first time fetches the recordings)…`);
    try { const r = await add(k); syncAudio(true); refresh(); status(`Added ${Math.round(r.dur)} seconds of music, played on real instruments`); }
    catch (e) { status(e.message); }
  });

  Object.assign(LIVE.ops, {
    // a score of notes, or a bed by name, played on real instruments onto a track
    play_music: async a => {
      if (a?.score) {
        const sc = typeof a.score === 'string' ? JSON.parse(a.score) : a.score, at = Math.max(0, +a.at || 0);
        const { sid, dur } = await play(sc, a.name || 'Music (played)');
        const T = { id: newId('t'), name: a.track || 'Music', muted: false, volume: a.volume ?? .8, clips: [] }; (S.audioTracks ||= []).push(T);
        T.clips.push({ id: newId('c'), sound: sid, start: r3(at), in: 0, len: r3(Math.min(dur, Math.max(.1, S.dur - at))), fadeIn: 0, fadeOut: 0 });
        syncAudio(true); refresh();
        return { ok: true, message: `played ${sc.notes?.length || 0} notes on real instruments: ${dur.toFixed(1)} s`, sound: sid, track: T.id, duration: dur };
      }
      const r = await add(a?.bed || 'epic', a || {}); syncAudio(true); refresh();
      return { ok: true, message: `added the ${a?.bed || 'epic'} bed, played on real instruments: ${r.dur.toFixed(1)} s`, sound: r.sid, track: r.track, duration: r.dur };
    },
    music_options: async () => ({ beds: Object.fromEntries(Object.entries(BEDS).map(([k, b]) => [k, b.about])), ...(await ready(true)),
      score: '{"bpm": 90, "room": 0.4, "notes": [{"i": "piano", "t": 0, "n": "C4", "d": 1, "v": 0.6}, {"i": "strings", "t": 0, "n": ["C3", "G3", "E4"], "d": 4, "v": 0.4, "a": 0.8}]}: t and d in beats, n a note name or MIDI number or a list (a chord), v 0 to 1, a and r attack and release in seconds, pan -1 to 1' }),
  });

  return { BEDS, BED_LIST, bed, fit, play, add, ready };
})();
