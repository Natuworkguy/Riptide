// Sheet music in and out, as MusicXML, the file notation programs share: Save the music as sheet music (MusicXML)
// writes every notes clip on the timeline as a part of one score, at the project's tempo in 4/4, each in its key
// (from the piano roll), on a treble or bass staff, or both when it spans them, with notes tied across beats and
// bar lines, chords stacked, rests between and eighths and sixteenths beamed by the beat, so it opens ready to read
// and print in a notation program. Open sheet music (MusicXML) brings a .musicxml, .mxl or MusicXML .xml in: each
// part becomes notes clips on a track of its own from the playhead, on the nearest sixteenth, at the score's tempo.
// Beats are left out of the score (a MIDI file keeps them). Agents use export_musicxml and import_musicxml.
const MusicXML = (() => {
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const FIFTHS = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 };
  const GM = { keys: 5, bass: 34, lead: 81, pad: 89, pluck: 25, bell: 15, piano: 1, violins: 49, cellos: 43, harp: 47, horn: 61, trumpet: 57, glockenspiel: 10 };
  const xe = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const pcOf = name => { const i = SHARP.indexOf(name); return i >= 0 ? i : Math.max(0, FLAT.indexOf(name)); };
  // the key signature of the piano roll's key and scale
  function keySig(M) {
    const t = pcOf(M?.key || 'C'), sc = M?.scale || 'major';
    if (['minor', 'minor pentatonic', 'blues'].includes(sc)) return { fifths: FIFTHS[(t + 3) % 12], mode: 'minor' };
    if (sc === 'dorian') return { fifths: FIFTHS[(t + 10) % 12], mode: 'dorian' };
    return { fifths: FIFTHS[t], mode: 'major' };
  }
  const TYPES = { 16: ['whole', 0], 12: ['half', 1], 8: ['half', 0], 6: ['quarter', 1], 4: ['quarter', 0], 3: ['eighth', 1], 2: ['eighth', 0], 1: ['16th', 0] };
  // a stretch of sixteenths from P in its bar, as written values that keep to the beats (a value of a beat or more
  // starts on a beat, a shorter one never crosses one)
  function pieces(p, len) {
    const out = [];
    while (len > 0) {
      const ok = v => v <= len && (v === 16 ? p === 0 : v === 12 ? p === 0 || p === 4 : v === 8 ? p % 8 === 0 : v === 6 || v === 4 ? p % 4 === 0 && p + v <= 16 : (p % 4) + v <= 4);
      const v = [16, 12, 8, 6, 4, 3, 2, 1].find(ok) || 1; out.push(v); p += v; len -= v;
    }
    return out;
  }

  // ----- writing -----
  const step = () => 60 / (S.bpm > 0 ? S.bpm : 120) / 4;
  // a clip's notes as sixteenths from the timeline's start: { n, s, len, v }
  function notesOf(c) {
    const M = c.melody, n = M.bars * 16, st = step(), off = Math.round((c.start - (c.in || 0)) / st), from = Math.round((c.in || 0) / st), to = from + Math.round(c.len / st), out = [];
    for (let r = 0; r * n < M.repeat * 16; r++) for (const x of M.notes) { const s = r * n + x.t; if (s >= M.repeat * 16 || s < from || s >= to) continue; out.push({ n: x.n, s: off + s, len: Math.max(1, Math.min(x.d, to - s)), v: x.v }); }
    return out;
  }
  // one staff's bar: sounding notes between every start and end, tied where a note goes on
  function staffBar(notes, b, staff, ks, voice) {
    const a = b * 16, z = a + 16, here = notes.filter(n => n.s < z && n.s + n.len > a), cuts = new Set([a, z]);
    for (const n of here) { if (n.s > a) cuts.add(n.s); if (n.s + n.len < z) cuts.add(n.s + n.len); }
    const T = [...cuts].sort((p, q) => p - q), ev = [];
    for (let i = 0; i + 1 < T.length; i++) {
      const t0 = T[i], t1 = T[i + 1], on = here.filter(n => n.s <= t0 && n.s + n.len >= t1).sort((p, q) => p.n - q.n);
      const ps = pieces(t0 - a, t1 - t0); let p = t0;
      ps.forEach((v, j) => { ev.push({ at: p - a, v, notes: on, tieIn: on.map(n => n.s < p), tieOut: on.map(n => n.s + n.len > p + v), first: j === 0 }); p += v; });
    }
    // beams: eighths and sixteenths together within a beat
    const beat = e => Math.floor(e.at / 4), short = e => e.notes.length && e.v <= 3;
    for (let i = 0; i < ev.length; i++) {
      if (!short(ev[i])) continue; let j = i; while (j + 1 < ev.length && short(ev[j + 1]) && beat(ev[j + 1]) === beat(ev[i])) j++;
      if (j > i) for (let k = i; k <= j; k++) { ev[k].b1 = k === i ? 'begin' : k === j ? 'end' : 'continue';
        if (ev[k].v === 1) { const prev = k > i && ev[k - 1].v === 1, next = k < j && ev[k + 1].v === 1; ev[k].b2 = prev && next ? 'continue' : prev ? 'end' : next ? 'begin' : k === j ? 'backward hook' : 'forward hook'; } }
      i = j;
    }
    const names = ks.fifths < 0 ? FLAT : SHARP;
    return ev.map(e => {
      const [type, dot] = TYPES[e.v], tail = `<voice>${voice}</voice><type>${type}</type>${dot ? '<dot/>' : ''}${staff ? `<staff>${staff}</staff>` : ''}`;
      if (!e.notes.length) return `<note><rest/><duration>${e.v}</duration>${tail}</note>`;
      return e.notes.map((n, k) => {
        const nm = names[n.n % 12], st = nm[0], alt = nm.length > 1 ? (nm[1] === '#' ? 1 : -1) : 0, oct = Math.floor(n.n / 12) - 1;
        const ti = e.tieIn[k], to = e.tieOut[k], ties = (ti ? '<tie type="stop"/>' : '') + (to ? '<tie type="start"/>' : ''), tied = (ti ? '<tied type="stop"/>' : '') + (to ? '<tied type="start"/>' : '');
        const beams = k === 0 ? (e.b1 ? `<beam number="1">${e.b1}</beam>` : '') + (e.b2 ? `<beam number="2">${e.b2}</beam>` : '') : '';
        return `<note${e.first && !ti ? ` dynamics="${Math.round(Math.max(.05, Math.min(1, n.v)) * 112)}"` : ''}>${k ? '<chord/>' : ''}<pitch><step>${st}</step>${alt ? `<alter>${alt}</alter>` : ''}<octave>${oct}</octave></pitch><duration>${e.v}</duration>${ties}${tail}${beams}${tied ? `<notations>${tied}</notations>` : ''}</note>`;
      }).join('');
    }).join('');
  }
  function write(clips, title) {
    clips = clips.filter(c => c.melody); if (!clips.length) throw new Error('There are no notes to write: write some with Write notes first');
    // a part for each track, its clips in time
    const parts = [];
    for (const T of tracks()) { const cs = T.clips.filter(c => clips.includes(c)).sort((p, q) => p.start - q.start); if (cs.length) parts.push({ name: T.name, inst: cs[0].melody.inst, M: cs[0].melody, notes: cs.flatMap(notesOf) }); }
    const bars = Math.max(1, Math.ceil(Math.max(...parts.flatMap(P => P.notes.map(n => n.s + n.len))) / 16)), bpm = Math.round((S.bpm > 0 ? S.bpm : 120) * 100) / 100;
    const list = parts.map((P, i) => `<score-part id="P${i + 1}"><part-name>${xe(P.name)}</part-name><score-instrument id="P${i + 1}-I1"><instrument-name>${xe(P.name)}</instrument-name></score-instrument><midi-instrument id="P${i + 1}-I1"><midi-channel>${i < 9 ? i + 1 : i + 2}</midi-channel><midi-program>${GM[P.inst] || 1}</midi-program></midi-instrument></score-part>`).join('');
    const body = parts.map((P, i) => {
      const ks = keySig(P.M), lo = Math.min(...P.notes.map(n => n.n)), hi = Math.max(...P.notes.map(n => n.n)), two = lo < 55 && hi > 64, low = !two && (P.notes.reduce((s, n) => s + n.n, 0) / P.notes.length) < 57;
      const up = two ? P.notes.filter(n => n.n >= 60) : P.notes, down = two ? P.notes.filter(n => n.n < 60) : [];
      let out = '';
      for (let b = 0; b < bars; b++) {
        const attrs = b === 0 ? `<attributes><divisions>4</divisions><key><fifths>${ks.fifths}</fifths><mode>${ks.mode}</mode></key><time><beats>4</beats><beat-type>4</beat-type></time>${two ? '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>' : low ? '<clef><sign>F</sign><line>4</line></clef>' : '<clef><sign>G</sign><line>2</line></clef>'}</attributes>` + (i === 0 ? `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>` : '') : '';
        out += `<measure number="${b + 1}">${attrs}${staffBar(up, b, two ? 1 : 0, ks, 1)}${two ? `<backup><duration>16</duration></backup>${staffBar(down, b, 2, ks, 5)}` : ''}${b === bars - 1 ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>' : ''}</measure>`;
      }
      return `<part id="P${i + 1}">${out}</part>`;
    }).join('');
    const today = new Date().toISOString().slice(0, 10);
    const text = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="4.0"><work><work-title>${xe(title || 'Untitled')}</work-title></work><identification><encoding><software>Riptide</software><encoding-date>${today}</encoding-date></encoding></identification><part-list>${list}</part-list>${body}</score-partwise>\n`;
    return { text, parts: parts.length, bars, notes: parts.reduce((s, P) => s + P.notes.length, 0) };
  }

  // ----- reading -----
  const INST = p => p < 8 ? 'keys' : p < 16 ? 'bell' : p < 24 ? 'pad' : p < 32 ? 'pluck' : p < 40 ? 'bass' : p < 56 ? 'pad' : p < 88 ? 'lead' : p < 96 ? 'pad' : 'keys';
  const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  async function docOf(bytes, name = '') {
    let text;
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {   // .mxl: a zip whose container names the score
      const z = await ZipRead.open(bytes), c = await z.xml('META-INF/container.xml'), root = c?.querySelector('rootfile')?.getAttribute('full-path') || z.names().find(n => /\.(musicxml|xml)$/i.test(n) && !/^META-INF/.test(n));
      if (!root) throw new Error(`${name || 'That file'} has no score in it`); text = new TextDecoder().decode(await z.read(root));
    } else text = new TextDecoder().decode(bytes);
    const d = new DOMParser().parseFromString(text, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error(`${name || 'That file'} is not readable MusicXML`);
    if (d.documentElement.nodeName === 'score-timewise') throw new Error('This score is written measure by measure (timewise), which is not read yet; save it part by part (partwise)');
    if (d.documentElement.nodeName !== 'score-partwise') throw new Error(`${name || 'That file'} is not MusicXML`);
    return d.documentElement;
  }
  function read(root) {
    const kids = (el, tag) => [...el.children].filter(x => x.nodeName === tag), one = (el, tag) => kids(el, tag)[0], txt = (el, tag) => one(el, tag)?.textContent?.trim();
    let bpm = null; const parts = [];
    const info = new Map(); for (const sp of root.querySelectorAll('part-list > score-part')) info.set(sp.getAttribute('id'), { name: txt(sp, 'part-name') || '', prog: +(sp.querySelector('midi-program')?.textContent || 1) - 1 });
    for (const part of kids(root, 'part')) {
      const meta = info.get(part.getAttribute('id')) || { name: '', prog: 0 }, notes = [], open = new Map();
      let div = 1, at = 0, fifths = 0, mode = 'major', unpitched = 0;
      for (const m of kids(part, 'measure')) {
        let lastStart = at, end = at;
        for (const el of m.children) {
          if (el.nodeName === 'attributes') { div = +txt(el, 'divisions') || div; const k = one(el, 'key'); if (k) { fifths = +txt(k, 'fifths') || 0; mode = txt(k, 'mode') || 'major'; } }
          else if (el.nodeName === 'direction' || el.nodeName === 'sound') { const s = el.nodeName === 'sound' ? el : el.querySelector('sound'); if (s?.getAttribute('tempo') && bpm == null) bpm = +s.getAttribute('tempo'); }
          else if (el.nodeName === 'backup') at -= (+txt(el, 'duration') || 0) / div;
          else if (el.nodeName === 'forward') { at += (+txt(el, 'duration') || 0) / div; end = Math.max(end, at); }
          else if (el.nodeName === 'note') {
            if (one(el, 'grace') || one(el, 'cue')) continue;
            const dur = (+txt(el, 'duration') || 0) / div, chord = !!one(el, 'chord'), t = chord ? lastStart : at;
            if (!chord) { lastStart = at; at += dur; end = Math.max(end, at); }
            if (one(el, 'unpitched')) { unpitched++; continue; }
            const pitch = one(el, 'pitch'); if (!pitch) continue;
            const n = (+txt(pitch, 'octave') + 1) * 12 + (STEP[txt(pitch, 'step')] ?? 0) + Math.round(+txt(pitch, 'alter') || 0);
            const ties = kids(el, 'tie').map(x => x.getAttribute('type')), stop = ties.includes('stop'), go = ties.includes('start'), v = el.getAttribute('dynamics') ? Math.max(.05, Math.min(1, +el.getAttribute('dynamics') / 112)) : .8;
            if (stop && open.has(n)) { const o = open.get(n); o.d = t + dur - o.t; if (!go) open.delete(n); }
            else { const o = { n, t, d: dur, v }; notes.push(o); if (go) open.set(n, o); }
          }
        }
        at = end;   // the next measure starts where this one's longest voice ends (a pickup is as long as what it holds)
      }
      const tonic = mode === 'minor' ? (((FIFTHS_INV[fifths] ?? 0) + 9) % 12) : (FIFTHS_INV[fifths] ?? 0);
      if (notes.length) parts.push({ name: meta.name, inst: INST(meta.prog), key: SHARP[tonic], scale: mode === 'minor' ? 'minor' : 'major', notes }); else if (unpitched) parts.push({ name: meta.name, drums: unpitched, notes: [] });
    }
    return { bpm, parts };
  }
  const FIFTHS_INV = Object.fromEntries(Object.entries(FIFTHS).map(([pc, f]) => [f, +pc]));
  async function importScore(bytes, at = time, name = '') {
    const r = read(await docOf(bytes, name)), playable = r.parts.filter(P => P.notes.length);
    if (!playable.length) throw new Error(r.parts.length ? 'The score has only drum parts, which are not read yet' : 'There are no notes in this score');
    if (typeof Melody === 'undefined') throw new Error('Notes are not loaded');
    if (r.bpm) S.bpm = Math.max(40, Math.min(300, r.bpm));
    const bar = 4 * 60 / (S.bpm > 0 ? S.bpm : 120), made = [];
    for (const P of playable) {
      const names = new Set(tracks().map(x => x.name)), base = P.name || 'Score'; let nm = base; for (let k = 2; names.has(nm); k++) nm = `${base} ${k}`;
      const T = { id: newId('t'), name: nm, muted: false, volume: 1, clips: [] }; (S.audioTracks ||= []).push(T);
      // quarters to sixteenths, on the nearest one; a piano roll holds sixteen bars, so a longer part goes in pieces
      const steps = P.notes.map(n => ({ n: n.n, s: Math.round(n.t * 4), len: Math.max(1, Math.round(n.d * 4)), v: n.v })).filter(n => n.n >= 36 && n.n <= 96), lastStep = Math.max(...steps.map(n => n.s + n.len));
      for (let c0 = 0; c0 < lastStep; c0 += 256) {
        const piece = steps.filter(n => n.s >= c0 && n.s < c0 + 256); if (!piece.length) continue;
        const span = Math.min(256, lastStep - c0), bars = [1, 2, 4, 8, 16].find(b => b * 16 >= span) || 16;
        const clip = await Melody.put({ bars, inst: P.inst, key: P.key, scale: P.scale, notes: piece.map(n => ({ n: n.n, t: n.s - c0, d: Math.min(n.len, bars * 16 - (n.s - c0)), v: n.v })), repeat: bars }, null, at + c0 / 16 * bar, { track: T.id, quiet: true });
        made.push({ clip, track: T, part: P });
      }
    }
    commit(); syncAudio(true); refresh(true);
    return { bpm: S.bpm, made, left_out: r.parts.length - playable.length };
  }

  // ----- in the app -----
  const notesClips = () => tracks().flatMap(T => T.clips).filter(c => c.melody).sort((p, q) => p.start - q.start);
  const title = () => (typeof projectName !== 'undefined' && projectName) || 'Untitled';
  const saveText = (text, nm) => save1(new Blob([text], { type: 'application/vnd.recordare.musicxml+xml' }), nm);
  COMMANDS.push({ group: 'Sound', label: 'Save the music as sheet music (MusicXML)…', keys: [], run: () => { try { const r = write(notesClips(), title()); saveText(r.text, `${title()}.musicxml`); status(`Saved ${r.parts} part${r.parts === 1 ? '' : 's'}, ${r.bars} bar${r.bars === 1 ? '' : 's'}, for a notation program`); } catch (e) { status(e.message); } } });
  (window.CLIP_MENU ||= []).push((T, c) => c.melody ? [{ label: 'Save as sheet music (MusicXML)', act: () => { try { const r = write([c], T.name); saveText(r.text, `${T.name}.musicxml`); } catch (e) { status(e.message); } } }] : []);
  const open = async files => { for (const f of files) { try { const r = await importScore(new Uint8Array(await f.arrayBuffer()), time, f.name); status(`${f.name}: ${r.made.length} clip${r.made.length === 1 ? '' : 's'} at ${r.bpm} a minute${r.left_out ? `; ${r.left_out} drum part${r.left_out === 1 ? '' : 's'} left out` : ''}`); } catch (e) { status(`${f.name}: ${e.message}`); } } };
  (window.FILE_OPENERS ||= []).push({ accept: '.musicxml,.mxl', takes: f => /\.(musicxml|mxl)$/i.test(f.name), open: files => open(files.filter(f => /\.(musicxml|mxl)$/i.test(f.name))) });
  COMMANDS.push({ group: 'Sound', label: 'Open sheet music (MusicXML)…', keys: [], run: () => { const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.musicxml,.mxl,.xml' }); i.onchange = () => i.files[0] && open([i.files[0]]); i.click(); } });
  Object.assign(LIVE.ops, {
    export_musicxml: a => { const cs = a?.clip ? notesClips().filter(c => c.id === a.clip) : notesClips(); if (a?.clip && !cs.length) throw new Error(`No notes clip ${JSON.stringify(a.clip)}`); const r = write(cs, a?.title || title()); return { ok: true, musicxml: r.text, parts: r.parts, bars: r.bars, notes: r.notes, bpm: S.bpm || 120 }; },
    import_musicxml: async a => {
      const bytes = a?.musicxml ? new TextEncoder().encode(String(a.musicxml)) : a?.base64 ? Uint8Array.from(atob(a.base64), ch => ch.charCodeAt(0)) : null;
      if (!bytes) throw new Error('give musicxml (the text) or base64 (an .mxl)');
      const r = await importScore(bytes, a.at != null ? +a.at : time); return { ok: true, bpm: r.bpm, left_out: r.left_out, clips: r.made.map(m => ({ clip: m.clip.id, track: m.track.name, start: m.clip.start, seconds: +m.clip.len.toFixed(3), instrument: m.clip.melody.inst, key: m.clip.melody.key, notes: m.clip.melody.notes.length })) };
    },
  });
  return { write, read, importScore, keySig, pieces };
})();
