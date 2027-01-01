// MIDI files in and out, so notes go to and from any music program: drop a .mid on Riptide (or Open a MIDI file…
// in the palette) and each part comes in as a notes clip on a track of its own, from the playhead, playing on the
// nearest of Riptide's own instruments (a piano part on the electric piano, a bass on the bass, strings on the pad),
// with its key worked out for the piano roll, and the drums (the tenth channel) as beat clips. The file's tempo
// becomes the project's. Notes land on the nearest sixteenth. Export the music as MIDI writes every notes and beat
// clip into one file, each on its own track at its place in the timeline, with a matching instrument; a single clip
// can be saved from its right-click menu. Agents use import_midi and export_midi.
const MidiFile = (() => {
  // ----- reading -----
  function parse(buf) {
    const d = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), str = (o, n) => String.fromCharCode(...new Uint8Array(d.buffer, o, n));
    if (d.byteLength < 14 || str(0, 4) !== 'MThd') throw new Error('That is not a MIDI file');
    const hl = d.getUint32(4), format = d.getUint16(8), ntr = d.getUint16(10), div = d.getUint16(12);
    if (div & 0x8000) throw new Error('This MIDI file counts time in film frames, which is not read yet');
    let o = 8 + hl; const tracks = [];
    for (let k = 0; k < ntr && o + 8 <= d.byteLength; k++) {
      if (str(o, 4) !== 'MTrk') { o += 8 + d.getUint32(o + 4); k--; continue; }
      const len = d.getUint32(o + 4), end = Math.min(d.byteLength, o + 8 + len); let p = o + 8, tick = 0, run = 0; const ev = [];
      const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80 && p < end); return v; };
      while (p < end) { tick += vlq(); let st = d.getUint8(p);
        if (st === 0xff) { const type = d.getUint8(p + 1); p += 2; const n = vlq(), at = p; p += n;
          if (type === 0x51 && n === 3) ev.push({ tick, tempo: (d.getUint8(at) << 16) | (d.getUint8(at + 1) << 8) | d.getUint8(at + 2) });
          else if (type === 0x58 && n >= 2) ev.push({ tick, sig: [d.getUint8(at), 2 ** d.getUint8(at + 1)] });
          else if (type === 0x03) ev.push({ tick, name: new TextDecoder().decode(new Uint8Array(d.buffer, at, n)) });
          else if (type === 0x2f) break; continue; }
        if (st === 0xf0 || st === 0xf7) { p++; p += vlq(); continue; }
        if (st & 0x80) { run = st; p++; } else st = run;
        const kind = st & 0xf0, ch = st & 0x0f, a = d.getUint8(p), b = kind === 0xc0 || kind === 0xd0 ? 0 : d.getUint8(p + 1); p += kind === 0xc0 || kind === 0xd0 ? 1 : 2;
        if (kind === 0x90 && b > 0) ev.push({ tick, on: a, v: b, ch }); else if (kind === 0x80 || kind === 0x90) ev.push({ tick, off: a, ch }); else if (kind === 0xc0) ev.push({ tick, prog: a, ch }); }
      tracks.push(ev); o = 8 + len + o;
    }
    return { format, div, tracks };
  }
  // the parts: notes by channel within each track, each with its own name and instrument
  function parts(mf) {
    const tempo = mf.tracks.flat().find(e => e.tempo)?.tempo || 500000, sig = mf.tracks.flat().find(e => e.sig)?.sig || [4, 4], out = [];
    mf.tracks.forEach((ev, ti) => {
      const name = ev.find(e => e.name)?.name?.trim(), by = new Map(), prog = new Map(), open = new Map();
      for (const e of ev.slice().sort((p, q) => p.tick - q.tick || (p.off != null ? -1 : 1))) {
        if (e.prog != null) prog.set(e.ch, e.prog);
        if (e.on != null) { const k = e.ch * 128 + e.on; (open.get(k) || open.set(k, []).get(k)).push(e); }
        if (e.off != null) { const k = e.ch * 128 + e.off, st = open.get(k)?.shift(); if (st) { (by.get(e.ch) || by.set(e.ch, []).get(e.ch)).push({ n: st.on, t: st.tick / mf.div, d: (e.tick - st.tick) / mf.div, v: st.v / 127 }); } } }
      for (const [k, sts] of open) for (const st of sts) (by.get(st.ch) || by.set(st.ch, []).get(st.ch)).push({ n: st.on, t: st.tick / mf.div, d: .25, v: st.v / 127 });   // never let go: a sixteenth
      for (const [ch, notes] of by) if (notes.length) out.push({ name: name || null, ch, drums: ch === 9, prog: prog.get(ch) ?? 0, notes: notes.sort((p, q) => p.t - q.t), track: ti });
    });
    return { bpm: Math.round(60e6 / tempo * 100) / 100, sig, parts: out };
  }
  // the nearest of Riptide's own instruments to a General MIDI program
  const INST = p => p < 8 ? 'keys' : p < 16 ? 'bell' : p < 24 ? 'pad' : p < 32 ? 'pluck' : p < 40 ? 'bass' : p < 56 ? 'pad' : p < 80 ? 'lead' : p < 88 ? 'lead' : p < 96 ? 'pad' : 'keys';
  const DRUMS = { kick: [35, 36], snare: [38, 40], clap: [39], hat: [42, 44], open: [46], ltom: [41, 43, 45], htom: [47, 48, 50], rim: [37], shaker: [69, 70, 82], bell: [56] };
  const DRUM_OF = {}; for (const [k, ns] of Object.entries(DRUMS)) for (const n of ns) DRUM_OF[n] = k;
  const GM_DRUM = { kick: 36, snare: 38, clap: 39, hat: 42, open: 46, ltom: 45, htom: 50, rim: 37, shaker: 70, bell: 56 };
  const GM_PROG = { keys: 4, bass: 33, lead: 81, pad: 89, pluck: 24, bell: 14, piano: 0, violins: 48, cellos: 42, harp: 46, horn: 60, trumpet: 56, glockenspiel: 9 };
  // the key the notes sit in best, weighted by how long each sounds
  // (keys that share every note are told apart by how much their home note and its fifth sound)
  function keyOf(notes) { const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], MAJ = [0, 2, 4, 5, 7, 9, 11], w = new Array(12).fill(0);
    for (const n of notes) w[n.n % 12] += n.d; let best = 0, bs = -1;
    for (let k = 0; k < 12; k++) { const s = MAJ.reduce((a, i) => a + w[(k + i) % 12], 0) + .5 * w[k] + .25 * w[(k + 7) % 12]; if (s > bs + 1e-9) { bs = s; best = k; } } return NAMES[best]; }

  async function importMidi(buf, at = time) {
    const mf = parse(buf), P = parts(mf); if (!P.parts.length) throw new Error('There are no notes in this MIDI file');
    if (typeof Melody === 'undefined' || typeof Beat === 'undefined') throw new Error('Notes and beats are not loaded');
    S.bpm = Math.max(40, Math.min(300, P.bpm)); const made = [], mine = new Set(), bar = 4 * 60 / S.bpm;
    for (const part of P.parts) {
      // each part on a track of its own, named as the file names it, its pieces one after another on it
      const names = new Set(tracks().map(x => x.name)), base = part.name || (part.drums ? 'Drums' : 'Notes'); let nm = base; for (let k = 2; names.has(nm); k++) nm = `${base} ${k}`;
      const T = { id: newId('t'), name: nm, muted: false, volume: 1, clips: [] }; (S.audioTracks ||= []).push(T); mine.add(T);
      const steps = part.notes.map(n => ({ ...n, s: Math.round(n.t * 4), len: Math.max(1, Math.round(n.d * 4)) })), lastStep = Math.max(...steps.map(n => n.s + (part.drums ? 1 : n.len)));
      const chunk = part.drums ? 64 : 256;            // a beat pattern holds four bars, a piano roll sixteen: a longer part goes in pieces
      for (let c0 = 0; c0 < lastStep; c0 += chunk) {
        const piece = steps.filter(n => n.s >= c0 && n.s < c0 + chunk); if (!piece.length) continue;
        const span = Math.min(chunk, lastStep - c0), bars = [1, 2, 4, 8, 16].find(b => b * 16 >= span) || 16, when = at + c0 / 16 * bar;
        let clip;
        if (part.drums) { const rows = {}; for (const n of piece) { const id = DRUM_OF[n.n]; if (!id) continue; const r = (rows[id] ||= Array(bars * 16).fill('0')); r[n.s - c0] = n.v > .8 ? '2' : r[n.s - c0] === '2' ? '2' : '1'; }
          if (!Object.keys(rows).length) continue; clip = await Beat.put({ bars: Math.min(4, bars), rows: Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, r.join('')])), repeat: bars }, null, when, { track: T.id, quiet: true }); }
        else { const notes = piece.map(n => ({ n: n.n, t: n.s - c0, d: Math.min(n.len, bars * 16 - (n.s - c0)), v: n.v }));
          clip = await Melody.put({ bars, inst: INST(part.prog), key: keyOf(piece), scale: 'major', notes, repeat: bars }, null, when, { track: T.id, quiet: true }); }
        made.push({ clip, track: T, part });
      }
    }
    S.audioTracks = tracks().filter(x => !mine.has(x) || x.clips.length);     // a part with nothing Riptide can play leaves no empty track
    commit(); syncAudio(true); refresh(true);                // the whole file is one step to undo
    return { bpm: S.bpm, made };
  }

  // ----- writing -----
  const vlq = v => { const b = [v & 0x7f]; while ((v >>= 7) > 0) b.unshift((v & 0x7f) | 0x80); return b; };
  const u32 = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255], u16 = v => [(v >> 8) & 255, v & 255];
  function chunk(id, bytes) { return [...[...id].map(c => c.charCodeAt(0)), ...u32(bytes.length), ...bytes]; }
  function trackBytes(events, name) {   // events: [tick, bytes]
    const head = name ? [[0, [0xff, 0x03, ...vlq(new TextEncoder().encode(name).length), ...new TextEncoder().encode(name)]]] : [];
    const all = head.concat(events).sort((p, q) => p[0] - q[0] || (p[1][0] & 0xf0) - (q[1][0] & 0xf0)); let last = 0; const out = [];
    for (const [t, b] of all) { out.push(...vlq(Math.max(0, Math.round(t - last))), ...b); last = Math.max(last, Math.round(t)); }
    out.push(0, 0xff, 0x2f, 0); return chunk('MTrk', out);
  }
  const PPQ = 480, MELODIC = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];   // the tenth channel is the drums'
  // a clip's notes as they sound on the timeline: [seconds from the timeline's start, midi, seconds long, 0..1]
  function hitsOf(c) {
    const st = 60 / (S.bpm > 0 ? S.bpm : 120) / 4, out = [], from = c.in || 0, to = from + c.len;
    if (c.melody) { const M = c.melody, n = M.bars * 16; for (let r = 0; r * n < M.repeat * 16; r++) for (const x of M.notes) { const s = r * n + x.t; if (s >= M.repeat * 16) continue; const t = s * st; if (t >= from && t < to) out.push([c.start + t - from, x.n, Math.min(x.d * st, to - t), x.v * (M.vol ?? .8) / .8]); } }
    if (c.beat) { const B = c.beat, n = B.bars * 16; for (let i = 0; i < B.repeat * 16; i++) { const t = i * st + (i % 2 ? (B.swing || 0) / 100 * st : 0); if (t < from || t >= to) continue;
      for (const [id, r] of Object.entries(B.rows)) { const v = +r[i % n]; if (v) out.push([c.start + t - from, GM_DRUM[id], st * .9, v === 2 ? .95 : .7]); } } }
    return out;
  }
  function exportMidi(clips) {
    clips = clips.filter(c => c.melody || c.beat); if (!clips.length) throw new Error('There are no notes or beats to save: write some first');
    const bpm = S.bpm > 0 ? S.bpm : 120, tick = s => s * bpm / 60 * PPQ, tempo = Math.round(60e6 / bpm);
    const conductor = trackBytes([[0, [0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255]], [0, [0xff, 0x58, 4, 4, 2, 24, 8]]], S.name || 'Riptide');
    let nextCh = 0; const trs = [];
    for (const c of clips) {
      const drums = !!c.beat, chan = drums ? 9 : MELODIC[nextCh++ % MELODIC.length], ev = [];
      if (!drums) ev.push([0, [0xc0 | chan, GM_PROG[c.melody.inst] ?? 0]]);
      for (const [t, n, len, v] of hitsOf(c)) { const vel = Math.max(1, Math.min(127, Math.round(v * 127))); ev.push([tick(t), [0x90 | chan, n, vel]], [tick(t + len) - 1, [0x80 | chan, n, 0]]); }
      const T = tracks().find(x => x.clips.includes(c)); trs.push(trackBytes(ev, T?.name || (drums ? 'Drums' : 'Notes')));
    }
    const bytes = new Uint8Array([...chunk('MThd', [...u16(1), ...u16(trs.length + 1), ...u16(PPQ)]), ...conductor, ...trs.flat()]);
    return bytes;
  }
  const musicClips = () => tracks().flatMap(T => T.clips).filter(c => c.melody || c.beat).sort((p, q) => p.start - q.start);

  // ----- in the app -----
  (window.FILE_OPENERS ||= []).push({ accept: '.mid,.midi', takes: f => /\.midi?$/i.test(f.name), open: async files => {
    for (const f of files.filter(f => /\.midi?$/i.test(f.name))) { try { const r = await importMidi(await f.arrayBuffer()); status(`${f.name}: ${r.made.length} clip${r.made.length === 1 ? '' : 's'} at ${r.bpm} a minute`); } catch (e) { status(`${f.name}: ${e.message}`); } } } });
  const pick = () => new Promise(res => { const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.mid,.midi' }); i.onchange = () => res(i.files[0] || null); i.click(); });
  COMMANDS.push({ group: 'Sound', label: 'Open a MIDI file…', keys: [], run: async () => { const f = await pick(); if (f) window.FILE_OPENERS.find(O => O.accept === '.mid,.midi').open([f]); } },
    { group: 'Sound', label: 'Export the music as MIDI', keys: [], run: () => { try { const b = exportMidi(musicClips()); save1(new Blob([b], { type: 'audio/midi' }), `${(S.name || 'music').replace(/\.rip$/, '')}.mid`); status(`Saved ${musicClips().length} part${musicClips().length === 1 ? '' : 's'} as MIDI`); } catch (e) { status(e.message); } } });
  (window.CLIP_MENU ||= []).push((T, c) => c.melody || c.beat ? [{ label: 'Save as a MIDI file', act: () => { save1(new Blob([exportMidi([c])], { type: 'audio/midi' }), `${T.name}.mid`); } }] : []);
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  LIVE.ops.import_midi = async a => {
    const bytes = a?.url ? await (await fetch(a.url)).arrayBuffer() : Uint8Array.from(atob(a?.midi || ''), c => c.charCodeAt(0)).buffer;
    const r = await importMidi(bytes, a?.at ?? time);
    return { ok: true, bpm: r.bpm, clips: r.made.map(m => ({ clip: m.clip.id, track: m.track?.name, start: m.clip.start, seconds: +m.clip.len.toFixed(3), kind: m.clip.beat ? 'beat' : 'notes', instrument: m.clip.melody?.inst || 'drums', key: m.clip.melody?.key || null, notes: m.clip.melody?.notes.length ?? Object.values(m.clip.beat.rows).join('').replace(/0/g, '').length })) };
  };
  LIVE.ops.export_midi = async a => {
    const clips = a?.clip ? [findClip(a.clip)[1]].filter(Boolean) : musicClips(); if (a?.clip && !clips.length) throw new Error(`No clip ${a.clip}`);
    const b = exportMidi(clips); return { ok: true, midi: b64(b), bytes: b.length, parts: clips.length, bpm: S.bpm || 120 };
  };
  return { parse, parts, importMidi, exportMidi, keyOf };
})();
