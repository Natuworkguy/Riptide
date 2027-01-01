// ---------- Swapping work with other programs: timelines and layered pictures ----------
// A cut goes out to another editor, and comes in from one, as an OpenTimelineIO file (.otio, the open timeline format
// most editors and pipelines read), as an edit list (.edl, the plain CMX 3600 list every editor takes), or as either
// of the two XML timelines editors trade in: an .fcpxml file (its clips connected in lanes over one long gap) or an
// interchange .xml file (xmeml version 4: tracks of clip items, each naming its file). A frame goes
// out as a layered PSD, each layer a layer of its own with its name, place, opacity and blend, groups as folders; and a
// layered PSD comes in as image layers the same way. Nothing here needs a server: files are read and written in the
// page, and the media a timeline names is matched to this project's files by their names.
const Exchange = (() => {
  const r3 = v => Math.round(v * 1000) / 1000, enc = new TextEncoder(), dec = new TextDecoder();
  const ext = n => String(n || '').toLowerCase().split('.').pop();
  const base = n => decodeURIComponent(String(n || '').replace(/^file:\/\/[^/]*/, '').split(/[\\/]/).pop() || '');
  const TIMELINE = ['otio', 'edl', 'fcpxml', 'xml'], PICTURE_FILE = ['psd'];
  const SUBS = ['srt', 'vtt'];
  const takes = f => TIMELINE.includes(ext(f.name)) || PICTURE_FILE.includes(ext(f.name)) || SUBS.includes(ext(f.name));
  // the layers a cut is made of: what shows on the timeline (never captions word by word, cameras or adjustments)
  const SKIP = new Set(['group', 'camera', 'adjust']);
  const inCut = L => !SKIP.has(L.type) && !(L.parent != null && groupOf(L)?.captions);
  const fileOf = L => (L.type === 'video' || L.type === 'image') && S.assets?.[L.p.asset] ? S.assets[L.p.asset].name : '';
  const speedOf = L => L.type === 'video' ? (L.keys.speed?.length ? null : (L.p.speed ?? 100) / 100) : 1;

  // ===== timelines out =====
  // Layers go on tracks the way they stack: one that overlaps another lower in the stack goes on a track above it,
  // so every editor shows the same picture on top; layers that never overlap share a track.
  function lanes() {
    const order = S.layers.filter(inCut), placed = [];
    for (const L of order) {
      const a = lin(L), b = lout(L); if (b - a < .5 / FPS) continue;
      let lane = 0; for (const P of placed) if (P.a < b - 1e-6 && a < P.b - 1e-6) lane = Math.max(lane, P.lane + 1);
      placed.push({ L, a, b, lane });
    }
    const out = []; for (const P of placed) (out[P.lane] ||= []).push(P);
    return out.map(row => row.sort((x, y) => x.a - y.a));
  }
  const RT = v => ({ OTIO_SCHEMA: 'RationalTime.1', rate: FPS, value: Math.round(v * FPS) });
  const RANGE = (s, d) => ({ OTIO_SCHEMA: 'TimeRange.1', start_time: RT(s), duration: RT(d) });
  const bare = (schema, o) => ({ OTIO_SCHEMA: schema, metadata: {}, name: '', ...o });
  const gap = d => bare('Gap.1', { source_range: RANGE(0, d), effects: [], markers: [], enabled: true });
  function otioClip(P) {
    const L = P.L, file = fileOf(L), len = P.b - P.a, meta = { riptide: { layer: L.id, type: L.type } };
    let start = 0, ref, effects = [];
    if (L.type === 'video' && file) {
      const A = S.assets[L.p.asset], x = srcTime(L, P.a), y = srcTime(L, P.b); start = Math.min(x, y);
      ref = bare('ExternalReference.1', { target_url: file, available_range: RANGE(0, A.dur || len) });
      const k = speedOf(L);
      if (k == null) meta.riptide.speed = 'ramped';
      else if (Math.abs(k - 1) > 1e-3 || L.p.reverse) effects.push(bare('LinearTimeWarp.1', { effect_name: 'LinearTimeWarp', time_scalar: r3((L.p.reverse ? -1 : 1) * k) }));
    } else if (L.type === 'image' && file) ref = bare('ExternalReference.1', { target_url: file, available_range: null });
    else ref = bare('MissingReference.1', {});
    if (L.tin?.kind) meta.riptide.transition_in = L.tin; if (L.tout?.kind) meta.riptide.transition_out = L.tout;
    return bare('Clip.1', { name: L.name, source_range: RANGE(start, len), media_reference: ref, effects, markers: [], enabled: !L.hidden, metadata: meta });
  }
  function otio() {
    const children = [], rows = lanes(); let clips = 0, stand = 0;
    rows.forEach((row, i) => {
      const items = []; let at = 0;
      for (const P of row) { if (P.a > at + .5 / FPS) items.push(gap(P.a - at)); items.push(otioClip(P)); at = P.b; clips++; if (!fileOf(P.L)) stand++; }
      children.push(bare('Track.1', { name: `V${i + 1}`, kind: 'Video', children: items, source_range: null, effects: [], markers: [], enabled: true }));
    });
    tracks().forEach((T, i) => {
      // two clips crossing (xfade.js) are cut in the middle of their overlap with a transition across it, as other
      // editors keep a crossfade; any other clip laid over another on one track is left out (the one under it plays)
      const seq = [];
      for (const c of [...T.clips].sort((x, y) => x.start - y.start)) {
        const snd = S.sounds?.[c.sound]; if (!snd) continue; const P = seq[seq.length - 1];
        if (P && c.start < P.b - 1e-6) { if (c.start > P.a + 1e-6 && c.start + c.len > P.b + 1e-6) { const cut = (c.start + P.b) / 2; P.out = P.b - cut; P.b = cut; seq.push({ c, snd, a: cut, b: c.start + c.len, from: c.in + (cut - c.start), inn: cut - c.start }); } continue; }
        seq.push({ c, snd, a: c.start, b: c.start + c.len, from: c.in });
      }
      const items = []; let at = 0;
      seq.forEach((Q, k) => {
        if (Q.inn != null) items.push(bare('Transition.1', { name: 'Crossfade', transition_type: 'SMPTE_Dissolve', in_offset: RT(Q.inn), out_offset: RT(seq[k - 1].out || 0) }));
        else if (Q.a > at + .5 / FPS) items.push(gap(Q.a - at));
        items.push(bare('Clip.1', { name: Q.snd.name, source_range: RANGE(Q.from, Q.b - Q.a), effects: [], markers: [], enabled: !T.muted,
          media_reference: bare('ExternalReference.1', { target_url: Q.snd.name, available_range: RANGE(0, Q.snd.dur || Q.c.len) }), metadata: {} }));
        at = Q.b; clips++;
      });
      children.push(bare('Track.1', { name: T.name || `A${i + 1}`, kind: 'Audio', children: items, source_range: null, effects: [], markers: [], enabled: !T.muted }));
    });
    const markers = (S.markers || []).map(m => bare('Marker.2', { name: m.label || '', marked_range: RANGE(m.t, 0), color: 'RED', comment: '' }));
    const doc = bare('Timeline.1', { name: projectName || 'Riptide', global_start_time: RT(0),
      tracks: bare('Stack.1', { name: 'tracks', children, source_range: null, effects: [], markers, enabled: true }),
      metadata: { riptide: { width: S.w, height: S.h, fps: FPS, duration: r3(S.dur) } } });
    return { text: JSON.stringify(doc, null, 2), clips, tracks: children.length, stand_ins: stand };
  }
  // ---- the edit list: one picture track, the clip seen on top at each moment ----
  // timecode at the project's rate (rates.js: drop frame at 29.97 and 59.94)
  const tc = (s, rate = FPS) => { if (typeof Rates !== 'undefined') return Rates.tc(s, rate); const f = Math.max(0, Math.round(s * rate)), F = f % rate, x = Math.floor(f / rate);
    return [Math.floor(x / 3600), Math.floor(x / 60) % 60, x % 60, F].map(n => String(n).padStart(2, '0')).join(':'); };
  const reelOf = name => (String(name).replace(/\.[^.]+$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'AX').slice(0, 8);
  function edl() {
    const media = S.layers.filter(L => (L.type === 'video' || L.type === 'image') && fileOf(L) && inCut(L));
    const cuts = [...new Set([0, S.dur, ...media.flatMap(L => [lin(L), lout(L)])])].filter(t => t >= 0 && t <= S.dur).sort((a, b) => a - b);
    const top = t => { for (let i = S.layers.length - 1; i >= 0; i--) { const L = S.layers[i]; if (media.includes(L) && !L.hidden && lin(L) <= t && t < lout(L)) return L; } return null; };
    const runs = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1]; if (b - a < .5 / FPS) continue;
      const L = top((a + b) / 2); if (!L) continue;
      const last = runs[runs.length - 1]; if (last && last.L === L && Math.abs(last.b - a) < 1e-6) last.b = b; else runs.push({ L, a, b });
    }
    const H = 3600, lines = [`TITLE: ${String(projectName || 'Riptide').replace(/[\r\n]/g, ' ').slice(0, 70)}`, typeof Rates !== 'undefined' && Rates.drop() ? 'FCM: DROP FRAME' : 'FCM: NON-DROP FRAME', ''];
    runs.forEach((R, i) => {
      const L = R.L, name = fileOf(L), reel = reelOf(name), n = String(i + 1).padStart(3, '0');
      let x = 0, y = R.b - R.a; if (L.type === 'video') { x = srcTime(L, R.a); y = srcTime(L, R.b); if (x > y) [x, y] = [y, x]; }
      const fade = L.tin?.kind === 'fade' && Math.abs(lin(L) - R.a) < 1e-6 ? Math.round((L.tin.dur || .5) * FPS) : 0;
      lines.push(`${n}  ${reel.padEnd(8)} V     ${fade ? `D    ${String(fade).padStart(3, '0')}` : 'C       '} ${tc(x)} ${tc(y)} ${tc(R.a + H)} ${tc(R.b + H)}`);
      const k = speedOf(L);
      if (L.type === 'video' && k != null && (Math.abs(k - 1) > 1e-3 || L.p.reverse))
        lines.push(`M2   ${reel.padEnd(8)}       ${((L.p.reverse ? -1 : 1) * k * FPS).toFixed(1).padStart(6, '0')}                ${tc(x)}`);
      // the frame rate is not part of an edit list: a note under the first edit says it, for readers that look
      lines.push(`* FROM CLIP NAME: ${name}`, ...(i === 0 ? [`* FRAME RATE: ${typeof Rates !== 'undefined' ? Rates.name() : FPS}`] : []), '');
    });
    const left = S.layers.filter(L => inCut(L) && !fileOf(L)).length;
    return { text: lines.join('\r\n'), events: runs.length, left_out: left };
  }

  // ---- the two XML timelines ----
  const xe = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // times as frames of the project's rate, as a fraction of a second (1001/30000s a frame at 29.97)
  const FR = () => typeof Rates !== 'undefined' ? Rates.fraction() : [FPS, 1], frames = v => Math.max(0, Math.round(v * FPS));
  const fr = v => { const [n, d] = FR(); return `${frames(v) * d}/${n}s`; }, one = () => { const [n, d] = FR(); return `${d}/${n}s`; };
  const srcOf = name => 'file:./' + encodeURIComponent(name);
  // what each picture lane and sound track holds, as plain clips: [{ kind, name, file, at, len, from, off, lane }]
  function plainCut() {
    const pics = [], sounds = []; let left = 0, speed = 0;
    lanes().forEach((row, i) => { for (const P of row) { const L = P.L, file = fileOf(L);
      if (!file) { left++; continue; }
      let from = 0; if (L.type === 'video') { const x = srcTime(L, P.a), y = srcTime(L, P.b); from = Math.min(x, y); const k = speedOf(L); if (k == null || Math.abs(k - 1) > 1e-3 || L.p.reverse) speed++; }
      const A = S.assets[L.p.asset];
      pics.push({ kind: L.type, name: L.name, file, at: P.a, len: P.b - P.a, from, off: !!L.hidden, lane: i + 1, dur: L.type === 'video' ? A.dur || 0 : 0, w: A.w, h: A.h }); } });
    // a clip laid over another on its track (a crossfade, xfade.js) goes on a lane of its own past the tracks'
    const N = tracks().length, over = [];
    tracks().forEach((T, i) => { let at = 0;
      for (const c of [...T.clips].sort((x, y) => x.start - y.start)) { const snd = S.sounds?.[c.sound]; if (!snd) continue;
        let lane = i + 1; if (c.start < at - 1e-6) { let k = over.findIndex(e => e <= c.start + 1e-6); if (k < 0) { k = over.length; over.push(0); } over[k] = c.start + c.len; lane = N + 1 + k; } else at = c.start + c.len;
        sounds.push({ kind: 'sound', name: snd.name, file: snd.name, at: c.start, len: c.len, from: c.in, off: !!T.muted, lane, dur: snd.dur || c.len }); } });
    return { pics, sounds, left, speed };
  }
  const NL = '\n';
  function fcpxml() {
    const { pics, sounds, left, speed } = plainCut(), ids = new Map(); let n = 1;
    const res = [`    <format id="r1" name="Riptide ${S.w}x${S.h} ${typeof Rates !== 'undefined' ? Rates.name() : FPS}" frameDuration="${one()}" width="${S.w}" height="${S.h}"/>`];
    const assetId = c => { const key = c.file; if (ids.has(key)) return ids.get(key); const id = `r${++n}`; ids.set(key, id);
      const vid = c.kind !== 'sound', aud = c.kind !== 'image';
      res.push(`    <asset id="${id}" name="${xe(c.file)}" start="0s" duration="${c.kind === 'image' ? '0s' : fr(c.dur || c.len)}" hasVideo="${vid ? 1 : 0}" hasAudio="${aud ? 1 : 0}"${vid ? ' format="r1"' : ''}>` + NL
        + `      <media-rep kind="original-media" src="${xe(srcOf(c.file))}"/>` + NL + '    </asset>'); return id; };
    const items = [];
    for (const c of pics) { const id = assetId(c), off = c.off ? ' enabled="0"' : '';
      items.push(c.kind === 'image' ? `<video ref="${id}" name="${xe(c.name)}" lane="${c.lane}" offset="${fr(c.at)}" start="0s" duration="${fr(c.len)}"${off}/>`
        : `<asset-clip ref="${id}" name="${xe(c.name)}" lane="${c.lane}" offset="${fr(c.at)}" start="${fr(c.from)}" duration="${fr(c.len)}"${off}/>`); }
    for (const c of sounds) { const id = assetId(c);
      items.push(`<asset-clip ref="${id}" name="${xe(c.name)}" lane="-${c.lane}" offset="${fr(c.at)}" start="${fr(c.from)}" duration="${fr(c.len)}" audioRole="dialogue"${c.off ? ' enabled="0"' : ''}/>`); }
    for (const m of S.markers || []) items.push(`<marker start="${fr(m.t)}" duration="${one()}" value="${xe(m.label || 'Marker')}"/>`);
    const name = xe(projectName || 'Riptide'), dur = fr(S.dur);
    const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE fcpxml>', '<fcpxml version="1.10">', '  <resources>', ...res, '  </resources>', '  <library>',
      `    <event name="${name}">`, `      <project name="${name}">`, `        <sequence format="r1" duration="${dur}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">`,
      '          <spine>', `            <gap name="Riptide" offset="0s" start="0s" duration="${dur}">`, ...items.map(l => '              ' + l),
      '            </gap>', '          </spine>', '        </sequence>', '      </project>', '    </event>', '  </library>', '</fcpxml>', ''];
    return { text: lines.join(NL), clips: pics.length + sounds.length, left_out: left, speed_changes: speed };
  }
  function xmeml() {
    const { pics, sounds, left, speed } = plainCut(), files = new Map(); let n = 0, k = 0;
    const rate = `<rate><timebase>${Math.round(FPS)}</timebase><ntsc>${typeof Rates !== 'undefined' && Rates.ntsc() ? 'TRUE' : 'FALSE'}</ntsc></rate>`;
    const vidChars = c => `<video><samplecharacteristics><width>${c.w || S.w}</width><height>${c.h || S.h}</height></samplecharacteristics></video>`, aud = '<audio><channelcount>2</channelcount></audio>';
    const fileEl = c => { if (files.has(c.file)) return `<file id="${files.get(c.file)}"/>`; const id = `file-${++n}`; files.set(c.file, id);
      const media = c.kind === 'sound' ? aud : c.kind === 'image' ? vidChars(c) : vidChars(c) + aud;
      return `<file id="${id}"><name>${xe(c.file)}</name><pathurl>${xe('file://localhost/' + encodeURIComponent(c.file))}</pathurl>${rate}<duration>${frames(c.dur || c.len)}</duration><media>${media}</media></file>`; };
    const item = c => `<clipitem id="clipitem-${++k}"><name>${xe(c.name)}</name><enabled>${c.off ? 'FALSE' : 'TRUE'}</enabled><duration>${frames(c.dur || c.len)}</duration>${rate}`
      + `<start>${frames(c.at)}</start><end>${frames(c.at + c.len)}</end><in>${frames(c.from)}</in><out>${frames(c.from + c.len)}</out>${fileEl(c)}</clipitem>`;
    const vt = [], at = [];
    for (const c of pics) (vt[c.lane - 1] ||= []).push(c); for (const c of sounds) (at[c.lane - 1] ||= []).push(c);
    const tracksXml = rows => Array.from(rows, r => `<track>${(r || []).map(item).join('')}</track>`).join('');
    const markers = (S.markers || []).map(m => `<marker><name>${xe(m.label || 'Marker')}</name><in>${frames(m.t)}</in><out>-1</out></marker>`).join('');
    const text = '<?xml version="1.0" encoding="UTF-8"?>' + NL + '<!DOCTYPE xmeml>' + NL + `<xmeml version="4"><sequence id="sequence-1"><name>${xe(projectName || 'Riptide')}</name><duration>${frames(S.dur)}</duration>${rate}`
      + `<timecode>${rate}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>${markers}<media><video><format><samplecharacteristics>${rate}<width>${S.w}</width><height>${S.h}</height><pixelaspectratio>square</pixelaspectratio></samplecharacteristics></format>`
      + tracksXml(vt) + `</video><audio>${tracksXml(at)}</audio></media></sequence></xmeml>` + NL;
    return { text, clips: pics.length + sounds.length, left_out: left, speed_changes: speed };
  }

  // ===== timelines in =====
  // Both readers give the same plan: clips with a track (1 is the bottom picture track; audio apart), where each
  // starts on the timeline, how long it lasts, where it starts in its file, its speed and a fade in.
  function readOtio(text) {
    let doc; try { doc = JSON.parse(text); } catch { throw new Error('That .otio file is not valid JSON'); }
    const secs = t => t && t.rate ? (+t.value || 0) / +t.rate : 0;
    const stack = doc.OTIO_SCHEMA?.startsWith('Timeline') ? doc.tracks : doc.OTIO_SCHEMA?.startsWith('Stack') ? doc : null;
    if (!stack?.children) throw new Error('That .otio file has no timeline in it');
    const clips = [], skipped = []; let v = 0, a = 0, end = 0;
    for (const tr of stack.children) {
      if (!tr.OTIO_SCHEMA?.startsWith('Track')) { skipped.push(tr.name || 'a nested stack'); continue; }
      const audio = tr.kind === 'Audio', track = audio ? ++a : ++v; let at = 0, prev = null;
      for (const it of tr.children || []) {
        const s = it.OTIO_SCHEMA || '';
        if (s.startsWith('Transition')) {
          // a dissolve overlaps the clips either side of the cut: the one after starts earlier and fades in over it
          const inn = secs(it.in_offset), out = secs(it.out_offset);
          if (prev) prev.len += out;
          prev = { pendingFade: inn + out, back: inn }; continue;
        }
        const len = secs(it.source_range?.duration ?? it.media_reference?.available_range?.duration);
        if (s.startsWith('Gap')) { at += len; prev = null; continue; }
        if (!s.startsWith('Clip')) { skipped.push(it.name || s.split('.')[0]); at += len; prev = null; continue; }
        const ref = it.media_reference || it.media_references?.[it.active_media_reference_key || 'DEFAULT_MEDIA'] || {};
        const warp = (it.effects || []).find(e => (e.OTIO_SCHEMA || '').startsWith('LinearTimeWarp'));
        const freeze = (it.effects || []).some(e => (e.OTIO_SCHEMA || '').startsWith('FreezeFrame'));
        const c = { track, audio, name: it.name || base(ref.target_url) || 'Clip', file: ref.target_url ? base(ref.target_url) : '',
          at, len, from: secs(it.source_range?.start_time), speed: freeze ? 0 : warp ? +warp.time_scalar || 1 : 1, off: it.enabled === false,
          type: it.metadata?.riptide?.type || '' };
        if (prev?.pendingFade) { c.at -= prev.back; c.from -= prev.back * Math.abs(c.speed || 1); c.len += prev.back; c.fade = prev.pendingFade; }
        clips.push(c); prev = c; at += len; end = Math.max(end, c.at + c.len);
      }
    }
    const markers = (stack.markers || []).map(m => ({ t: secs((m.marked_range || m.range)?.start_time), label: m.name || '' }));
    const meta = doc.metadata?.riptide || {};
    return { clips, markers, skipped, end, size: meta.width && meta.height ? [+meta.width, +meta.height] : null };
  }
  // an edit list's frame rate is not written in it: the frames counted in its timecodes say it, unless given
  function readEdl(text, rate) {
    const L = String(text).split(/\r?\n/), TCRE = /(\d{1,2})[:;](\d{2})[:;](\d{2})[:;](\d{2})/g;
    const all = [...String(text).matchAll(TCRE)].map(m => +m[4]), most = all.length ? Math.max(...all) : 0;
    const said = String(text).match(/^\*\s*FRAME RATE:\s*(\d+(?:\.\d+)?)/im);
    const fps = +rate || (said ? Math.round(+said[1]) : most >= 25 ? 30 : most >= 24 ? 25 : 24);
    const T = m => ((+m[1]) * 3600 + (+m[2]) * 60 + (+m[3])) + (+m[4]) / fps;
    const events = []; let last = null;
    for (const line of L) {
      const s = line.trim(); if (!s) continue;
      // notes under an edit: the clip's name and its file; in a dissolve FROM is the clip going out, TO the one coming in
      let m = s.match(/^\*\s*(FROM|TO|SOURCE)\s+(CLIP\s+NAME|CLIP|FILE)\s*:\s*(.+)$/i);
      if (m) {
        if (!last) continue;
        const before = events[events.length - 2], to = m[1].toUpperCase() === 'TO';
        const E = !to && last.kind !== 'C' && before && before.num === last.num ? before : last, v = m[3].trim();
        if (/NAME/i.test(m[2])) E.clipName = v; else E.file = base(v);
        continue;
      }
      m = s.match(/^M2\s+(.+?)\s+(-?\d+(?:\.\d+)?)\s+\d{1,2}[:;]\d{2}[:;]\d{2}[:;]\d{2}\s*$/i); if (m) { if (last) last.speed = +m[2] / fps; continue; }
      m = s.match(/^(\d{1,4})\s+(\S+)\s+(\S+)\s+(C|D|W\d{3}|K[BO]?)\s+(\d{1,3}\s+)?((?:\d{1,2}[:;]\d{2}[:;]\d{2}[:;]\d{2}\s*){4})$/i);
      if (!m) continue;
      const tcs = [...m[6].matchAll(TCRE)].map(T);
      last = { num: +m[1], reel: m[2], ch: m[3].toUpperCase(), kind: m[4].toUpperCase(), fadeF: m[5] ? +m[5] : 0, from: tcs[0], to: tcs[1], recIn: tcs[2], recOut: tcs[3], speed: 1, file: '', clipName: '' };
      events.push(last);
    }
    if (!events.length) throw new Error('No edits found in that list: it does not read as a CMX 3600 edit list');
    const zero = Math.floor(Math.min(...events.map(e => e.recIn)) / 3600) * 3600, clips = []; let end = 0;
    for (const e of events) {
      const len = e.recOut - e.recIn; if (len < .5 / fps || /^(BL|BLK|BLACK)$/i.test(e.reel)) continue;
      const picture = /V|B/.test(e.ch), sound = /A/.test(e.ch) || e.ch === 'B';
      const file = e.file || e.clipName || '', base0 = { name: e.clipName || e.file || e.reel, file, reel: e.reel, at: e.recIn - zero, len, from: e.from, speed: e.speed };
      if (e.kind !== 'C' && e.fadeF) base0.fade = e.fadeF / fps;
      if (picture) clips.push({ ...base0, track: 1, audio: false });
      else if (sound) clips.push({ ...base0, track: 1, audio: true });
      end = Math.max(end, base0.at + len);
    }
    return { clips, markers: [], skipped: [], end, fps };
  }
  // a file named in a timeline, found in this project: by its whole name, then its name without the extension, then
  // an edit list's reel name (eight letters of the file's name)
  function findMedia(c) {
    const want = (c.file || c.name || '').toLowerCase(), stem = want.replace(/\.[^.]+$/, '');
    const pool = c.audio ? Object.entries(S.sounds || {}).map(([id, s]) => [id, s.name]) : [];
    // a picture track's clip can use a video's own sound too, and an audio track's a video file
    for (const [id, A] of Object.entries(S.assets || {})) if (['video', undefined].includes(A.kind) || (!c.audio && A.kind === 'svg')) pool.push([id, A.name]);
    const nm = n => String(n || '').toLowerCase();
    return (pool.find(([, n]) => nm(n) === want) || pool.find(([, n]) => nm(n).replace(/\.[^.]+$/, '') === stem)
      || (c.reel ? pool.find(([, n]) => reelOf(n) === String(c.reel).toUpperCase()) : null) || [])[0] || null;
  }
  // sound files that came with a timeline: kept in the project, with no clip made of them yet
  async function keepSound(f) {
    const src = await readURL(f), a = new Audio(); a.src = src;
    const dur = await new Promise(r => { a.onloadedmetadata = () => r(a.duration); a.onerror = () => r(0); });
    if (!dur || !isFinite(dur)) return null;
    const sid = newId('s'); (S.sounds ||= {})[sid] = { name: f.name, dur }; SND[sid] = src; return sid;
  }
  function place(plan) {
    const made = [], missing = new Set(), stand = [];
    const grow = t => { if (t > S.dur + 1e-6) S.dur = Math.min(3600, Math.ceil(t * FPS) / FPS); };
    grow(plan.end);
    if (plan.size && !S.layers.length) { S.w = plan.size[0]; S.h = plan.size[1]; }
    // picture tracks bottom up, each clip a layer, in track order so a higher track lands higher in the stack
    const pics = plan.clips.filter(c => !c.audio).sort((x, y) => x.track - y.track || x.at - y.at);
    for (const c of pics) {
      const id = findMedia(c), A = id && S.assets[id], at = frame(Math.max(0, c.at)), len = Math.max(1 / FPS, c.len);
      let L;
      if (A?.kind === 'video') {
        const k = Math.max(S.w / A.w, S.h / A.h);
        L = makeLayer('video', { asset: id, x: S.w / 2, y: S.h / 2, w: Math.round(A.w * k), h: Math.round(A.h * k), radius: 0, strokeWidth: 0 }, c.name.replace(/\.[^.]+$/, ''));
        const sp = Math.abs(c.speed ?? 1);
        if (Math.abs(sp - 1) > 1e-3) L.p.speed = r3(sp * 100);
        if ((c.speed ?? 1) < 0) { L.p.reverse = true; L.p.vin = Math.max(0, r3(c.from)); }
        else L.p.vin = Math.max(0, r3(c.from));
      } else if (A) {
        const k = Math.min(S.w / A.w, S.h / A.h);
        L = makeLayer('image', { asset: id, x: S.w / 2, y: S.h / 2, w: Math.round(A.w * k), h: Math.round(A.h * k), radius: 0, strokeWidth: 0 }, c.name.replace(/\.[^.]+$/, ''));
      } else {
        // a clip whose file is not here: a grey stand-in where it goes, named for it, to swap for the file later
        if (c.file) missing.add(c.file);
        L = makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, radius: 0, fill: '#3b3b40', strokeWidth: 0 }, c.file ? `Missing: ${c.file}` : c.name);
        stand.push(L.name);
      }
      L.in = at; L.out = frame(at + len);
      if (c.fade) L.tin = { kind: 'fade', dur: r3(Math.min(c.fade, len)), dir: 'left' };
      if (c.off) L.hidden = true;
      made.push(L.id);
    }
    // sound: each audio track of the timeline a track here
    const byTrack = new Map(); let sounds = 0;
    for (const c of plan.clips.filter(c => c.audio)) {
      const want = (c.file || c.name || '').toLowerCase(), stem = want.replace(/\.[^.]+$/, '');
      const sid = Object.keys(S.sounds || {}).find(k => [want, stem].includes(S.sounds[k].name.toLowerCase()) || S.sounds[k].name.toLowerCase().replace(/\.[^.]+$/, '') === stem
        || (c.reel && reelOf(S.sounds[k].name) === String(c.reel).toUpperCase()));
      if (!sid) { if (c.file) missing.add(c.file); continue; }
      let T = byTrack.get(c.track);
      if (!T) { T = { id: newId('t'), name: `A${c.track}`, muted: false, volume: 1, clips: [] }; (S.audioTracks ||= []).push(T); byTrack.set(c.track, T); }
      const cl = { id: newId('c'), sound: sid, start: frame(Math.max(0, c.at)), in: Math.max(0, r3(c.from)), len: r3(c.len), fadeIn: 0, fadeOut: 0 };
      // a transition between sound clips: the two cross, the one before fading out as this one fades in
      if (c.fade > 0) { const P = T.clips[T.clips.length - 1]; cl.fadeIn = r3(Math.min(c.fade, cl.len)); cl.fiShape = 'power';
        if (P && P.start + P.len > cl.start + 1e-3) { P.fadeOut = r3(Math.min(c.fade, P.len)); P.foShape = 'power'; clampFades(P); } clampFades(cl); }
      T.clips.push(cl); sounds++;
    }
    for (const m of plan.markers || []) (S.markers ||= []).push({ t: frame(m.t), label: m.label });
    return { layers: made.length, sounds, missing: [...missing], stand_ins: stand, skipped: plan.skipped || [], ...(plan.fps ? { read_at_fps: plan.fps } : {}) };
  }
  const xml = text => { const d = new DOMParser().parseFromString(String(text), 'application/xml'); if (d.querySelector('parsererror')) throw new Error('That file is not readable XML'); return d; };
  const kids = (el, ...tags) => [...el.children].filter(c => !tags.length || tags.includes(c.tagName));
  // an .fcpxml timeline: the clips of its spine one after another, and the clips connected to each in lanes (above it
  // for pictures, below it for sound), each lane a track; compound clips, titles and generators are named as left out
  function readFcpxml(text) {
    const d = xml(text), T = v => { const s = String(v || '0s').trim().replace(/s$/, ''); if (s.includes('/')) { const [a, b] = s.split('/'); return (+a || 0) / (+b || 1); } return +s || 0; };
    const root = d.documentElement; if (root.tagName !== 'fcpxml') throw new Error('That file is not an .fcpxml timeline');
    const assets = new Map(), formats = new Map();
    for (const f of root.querySelectorAll('resources > format')) formats.set(f.getAttribute('id'), { w: +f.getAttribute('width') || 0, h: +f.getAttribute('height') || 0, fd: T(f.getAttribute('frameDuration')) });
    for (const a of root.querySelectorAll('resources > asset')) { const src = a.querySelector('media-rep')?.getAttribute('src') || a.getAttribute('src') || '';
      assets.set(a.getAttribute('id'), { file: base(src) || a.getAttribute('name') || '', name: a.getAttribute('name') || base(src), video: a.getAttribute('hasVideo') !== '0', audio: a.getAttribute('hasAudio') === '1' }); }
    const seq = root.querySelector('sequence'); if (!seq) throw new Error('That .fcpxml file has no sequence in it');
    const F = formats.get(seq.getAttribute('format')) || {}, clips = [], markers = [], skipped = []; let end = 0;
    const MEDIA = new Set(['asset-clip', 'video', 'audio']), BOX = new Set(['clip', 'gap']), LEFT = new Set(['title', 'ref-clip', 'mc-clip', 'sync-clip']);
    // EL's own children, placed in the timeline: ABS is where EL begins, START the time inside EL that ABS stands for
    function walk(el, abs, start, lane0) {
      for (const c of kids(el)) {
        const tag = c.tagName, lane = c.hasAttribute('lane') ? +c.getAttribute('lane') : lane0, at = abs + (T(c.getAttribute('offset')) - start);
        if (tag === 'marker' || tag === 'chapter-marker') { markers.push({ t: abs + (T(c.getAttribute('start')) - start), label: c.getAttribute('value') || '' }); continue; }
        if (tag === 'spine') { walk(c, abs, start, lane); continue; }
        if (MEDIA.has(tag)) { const A = assets.get(c.getAttribute('ref')) || {}, audio = tag === 'audio' || lane < 0 || (A.audio && !A.video);
          const len = T(c.getAttribute('duration')), cs = T(c.getAttribute('start'));
          clips.push({ track: audio ? Math.max(1, -lane || 1) : lane + 1, audio, name: c.getAttribute('name') || A.name || 'Clip', file: A.file || '', at, len, from: cs, speed: 1, off: c.getAttribute('enabled') === '0' });
          end = Math.max(end, at + len); walk(c, at, cs, lane); continue; }
        if (BOX.has(tag)) { walk(c, at, T(c.getAttribute('start')), lane); continue; }
        if (LEFT.has(tag)) skipped.push(c.getAttribute('name') || tag);
      }
    }
    walk(seq, 0, 0, 0);
    return { clips, markers, skipped, end: Math.max(end, T(seq.getAttribute('duration'))), size: F.w && F.h ? [F.w, F.h] : null, fps: F.fd ? Math.round(1 / F.fd) : FPS };
  }
  // an interchange .xml (xmeml) timeline: each track's clip items, times in frames at the sequence's own rate
  function readXmeml(text) {
    const d = xml(text), root = d.documentElement; if (root.tagName !== 'xmeml') throw new Error('That file is not an interchange .xml timeline');
    const seq = root.querySelector('sequence'); if (!seq) throw new Error('That .xml file has no sequence in it');
    const fps = +seq.querySelector(':scope > rate > timebase')?.textContent || FPS, files = new Map(), clips = [], skipped = []; let end = 0;
    for (const f of root.querySelectorAll('file')) { const id = f.getAttribute('id'); if (!id || !f.children.length) continue; files.set(id, kids(f, 'name')[0]?.textContent || base(kids(f, 'pathurl')[0]?.textContent || '')); }
    const num = (el, t) => { const v = kids(el, t)[0]?.textContent; return v == null ? null : +v; };
    for (const [kind, audio] of [['video', false], ['audio', true]]) {
      seq.querySelectorAll(`:scope > media > ${kind} > track`).forEach((tr, i) => { let prevEnd = 0;
        for (const it of kids(tr)) {
          if (it.tagName !== 'clipitem') { if (it.tagName === 'generatoritem') skipped.push(kids(it, 'name')[0]?.textContent || 'a generator'); continue; }
          let st = num(it, 'start'), en = num(it, 'end'); const inn = num(it, 'in') ?? 0, out = num(it, 'out') ?? 0;
          if (st == null || st < 0) st = prevEnd; if (en == null || en < 0) en = st + (out - inn);
          const f = kids(it, 'file')[0], name = kids(it, 'name')[0]?.textContent || 'Clip', file = f ? files.get(f.getAttribute('id')) || base(f.querySelector('pathurl')?.textContent || '') : '';
          clips.push({ track: i + 1, audio, name, file, at: st / fps, len: Math.max(1, en - st) / fps, from: inn / fps, speed: 1, off: /false/i.test(kids(it, 'enabled')[0]?.textContent || '') });
          prevEnd = en; end = Math.max(end, en / fps); } }); }
    const markers = [...seq.querySelectorAll(':scope > marker')].map(m => ({ t: (+kids(m, 'in')[0]?.textContent || 0) / fps, label: kids(m, 'name')[0]?.textContent || '' }));
    const sc = seq.querySelector(':scope > media > video > format > samplecharacteristics'), w = +sc?.querySelector('width')?.textContent, h = +sc?.querySelector('height')?.textContent;
    return { clips, markers, skipped, end, size: w && h ? [w, h] : null, fps };
  }
  function readTimeline(text, name, rate) {
    const head = String(text).slice(0, 400);
    if (ext(name) === 'fcpxml' || /<fcpxml[\s>]/.test(head)) return readFcpxml(text);
    if (ext(name) === 'xml' || /<xmeml[\s>]/.test(head)) return readXmeml(text);
    return ext(name) === 'edl' || /^\s*TITLE:/i.test(text) && ext(name) !== 'otio' ? readEdl(text, rate) : readOtio(text); }

  // ===== layered pictures: PSD =====
  const BLEND_OUT = { 'source-over': 'norm', multiply: 'mul ', screen: 'scrn', overlay: 'over', darken: 'dark', lighten: 'lite', 'color-dodge': 'div ',
    'color-burn': 'idiv', 'hard-light': 'hLit', 'soft-light': 'sLit', difference: 'diff', exclusion: 'smud', hue: 'hue ', saturation: 'sat ', color: 'colr',
    luminosity: 'lum ', lighter: 'lddg' };
  const BLEND_IN = Object.fromEntries(Object.entries(BLEND_OUT).map(([k, v]) => [v, k]));
  // a growing file
  function writer() {
    let buf = new Uint8Array(1 << 16), n = 0;
    const room = k => { if (n + k <= buf.length) return; let m = buf.length; while (m < n + k) m *= 2; const b = new Uint8Array(m); b.set(buf.subarray(0, n)); buf = b; };
    const W = {
      get size() { return n; },
      u8: v => { room(1); buf[n++] = v & 255; }, u16: v => { room(2); buf[n++] = (v >> 8) & 255; buf[n++] = v & 255; },
      u32: v => { room(4); buf[n++] = (v >>> 24) & 255; buf[n++] = (v >>> 16) & 255; buf[n++] = (v >>> 8) & 255; buf[n++] = v & 255; },
      i32: v => W.u32(v >>> 0), str: s => { for (const ch of s) W.u8(ch.charCodeAt(0)); }, bytes: b => { room(b.length); buf.set(b, n); n += b.length; },
      // a length written now and filled in later
      hole: () => { const at = n; W.u32(0); return () => { const v = n - at - 4; buf[at] = v >>> 24; buf[at + 1] = (v >>> 16) & 255; buf[at + 2] = (v >>> 8) & 255; buf[at + 3] = v & 255; }; },
      done: () => buf.slice(0, n),
    };
    return W;
  }
  // PackBits, row by row: runs of three or more of a byte, the rest as they are
  function packRow(src, from, len) {
    const out = []; let i = from; const end = from + len;
    while (i < end) {
      let r = 1; while (i + r < end && r < 128 && src[i + r] === src[i]) r++;
      if (r >= 3) { out.push(257 - r, src[i]); i += r; continue; }
      let j = i, lit = 0;
      while (j < end && lit < 128) { if (j + 2 < end && src[j] === src[j + 1] && src[j] === src[j + 2]) break; j++; lit++; }
      out.push(lit - 1); for (let k = i; k < j; k++) out.push(src[k]); i = j;
    }
    return out;
  }
  // one channel's samples, packed: the row lengths, then the rows
  function packChannel(plane, w, h) {
    const rows = []; let total = 0;
    for (let y = 0; y < h; y++) { const r = packRow(plane, y * w, w); rows.push(r); total += r.length; }
    return { rows, total };
  }
  const planes = (data, w, h) => { const P = [0, 1, 2, 3].map(() => new Uint8Array(w * h)); for (let i = 0, j = 0; i < w * h; i++, j += 4) { P[0][i] = data[j]; P[1][i] = data[j + 1]; P[2][i] = data[j + 2]; P[3][i] = data[j + 3]; } return P; };
  // every layer drawn on its own at T, cropped to what it covers; groups as folders around their layers
  async function layersAt(t) {
    await Fonts.ready?.(S.layers); await seekVideos(t); layoutFrames(t);
    const out = [], skipped = [], firstKid = new Set(), W = S.w, H = S.h;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: true });
    S.layers.forEach((L, i) => {
      const G = groupOf(L);
      if (G && !firstKid.has(G.id)) { firstKid.add(G.id); out.push({ folderEnd: true }); }
      if (L.type === 'group') { if (groupKids(L).length) out.push({ folder: L.name, hidden: !visibleAt(L, t), opacity: Math.max(0, Math.min(1, state(L, t).opacity)) }); return; }
      if (L.type === 'camera') return;
      if (L.type === 'adjust') { skipped.push(L.name); return; }
      if (isMatte(i) || !visibleAt(L, t)) return;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      c.save(); if (finishes(L)) finishLayer(c, L, t, i); else drawLayer(c, L, t); c.restore();
      const { data } = c.getImageData(0, 0, W, H); let l = W, tp = H, r = -1, b = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3]) { if (x < l) l = x; if (x > r) r = x; if (y < tp) tp = y; if (y > b) b = y; }
      if (r < 0) return;
      const w = r - l + 1, h = b - tp + 1, px = c.getImageData(l, tp, w, h).data;
      out.push({ name: L.name, left: l, top: tp, w, h, px, blend: BLEND_OUT[L.blend || 'source-over'] || 'norm' });
    });
    return { out, skipped };
  }
  async function psd(t = time) {
    const { out, skipped } = await layersAt(t), W = S.w, H = S.h, f = writer();
    // the file's own picture: every layer together over the background, for programs that read only that
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; renderScene(cv.getContext('2d'), t, 1, { frame: true });
    const merged = cv.getContext('2d').getImageData(0, 0, W, H).data;
    f.str('8BPS'); f.u16(1); for (let i = 0; i < 6; i++) f.u8(0); f.u16(3); f.u32(H); f.u32(W); f.u16(8); f.u16(3);
    f.u32(0); f.u32(0);
    const lm = f.hole(), li = f.hole(); f.u16(out.length);
    const packed = [];
    const nameBlock = (name, extra) => {
      const ascii = String(name).replace(/[^\x20-\x7e]/g, '_').slice(0, 255), padded = Math.ceil((ascii.length + 1) / 4) * 4;
      const blocks = writer(); blocks.u32(0); blocks.u32(0);
      blocks.u8(ascii.length); blocks.str(ascii); for (let i = ascii.length + 1; i < padded; i++) blocks.u8(0);
      // the name as it is, any letters: 'luni'
      const u = [...String(name)]; blocks.str('8BIMluni'); const lu = 4 + u.length * 2 + (u.length % 2 ? 2 : 0); blocks.u32(lu); blocks.u32(u.length);
      for (const ch of u) blocks.u16(ch.codePointAt(0) > 0xffff ? 0x5f : ch.codePointAt(0)); if (u.length % 2) blocks.u16(0);
      if (extra) extra(blocks);
      return blocks.done();
    };
    for (const E of out) {
      if (E.folder != null || E.folderEnd) {
        // a folder in the layers list: its start (the folder itself, above its layers) or its end (below them)
        f.i32(0); f.i32(0); f.i32(0); f.i32(0); f.u16(4);
        for (const id of [-1, 0, 1, 2]) { f.u16(id & 0xffff); f.u32(2); }
        f.str('8BIM'); f.str(E.folderEnd ? 'norm' : 'pass'); f.u8(E.folderEnd ? 255 : Math.round((E.opacity ?? 1) * 255)); f.u8(0); f.u8((E.hidden ? 2 : 0) | 8 | 16); f.u8(0);
        const blk = nameBlock(E.folderEnd ? '</Layer group>' : E.folder, b => { b.str('8BIMlsct'); if (E.folderEnd) { b.u32(4); b.u32(3); } else { b.u32(12); b.u32(1); b.str('8BIMpass'); } });
        f.u32(blk.length); f.bytes(blk); packed.push(null); continue;
      }
      const P = planes(E.px, E.w, E.h), chans = [P[3], P[0], P[1], P[2]].map(p => packChannel(p, E.w, E.h));
      f.i32(E.top); f.i32(E.left); f.i32(E.top + E.h); f.i32(E.left + E.w); f.u16(4);
      [-1, 0, 1, 2].forEach((id, k) => { f.u16(id & 0xffff); f.u32(2 + 2 * E.h + chans[k].total); });
      f.str('8BIM'); f.str(E.blend); f.u8(255); f.u8(0); f.u8(8); f.u8(0);
      const blk = nameBlock(E.name); f.u32(blk.length); f.bytes(blk);
      packed.push({ chans, h: E.h });
    }
    for (const p of packed) {
      if (!p) { for (let k = 0; k < 4; k++) f.u16(0); continue; }
      for (const ch of p.chans) { f.u16(1); for (const r of ch.rows) f.u16(r.length); for (const r of ch.rows) f.bytes(r); }
    }
    if (f.size % 2) f.u8(0);
    li(); f.u32(0); lm();
    // the merged picture, packed: three channels' row lengths, then their rows
    const M = planes(merged, W, H), mc = [0, 1, 2].map(k => packChannel(M[k], W, H));
    f.u16(1); for (const ch of mc) for (const r of ch.rows) f.u16(r.length); for (const ch of mc) for (const r of ch.rows) f.bytes(r);
    return { bytes: f.done(), layers: out.filter(E => E.name != null).length, folders: out.filter(E => E.folder != null).length, skipped, width: W, height: H };
  }

  // ---- reading a PSD ----
  async function inflate(bytes) {
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function readPsd(buffer) {
    const b = new Uint8Array(buffer), v = new DataView(buffer); let p = 0;
    const u8 = () => b[p++], u16 = () => { const x = v.getUint16(p); p += 2; return x; }, i16 = () => { const x = v.getInt16(p); p += 2; return x; };
    const u32 = () => { const x = v.getUint32(p); p += 4; return x; }, i32 = () => { const x = v.getInt32(p); p += 4; return x; }, str = n => { const s = dec.decode(b.subarray(p, p + n)); p += n; return s; };
    if (str(4) !== '8BPS') throw new Error('That is not a PSD file');
    const ver = u16(); if (ver !== 1) throw new Error('That is a large-document PSB file: save it as an ordinary PSD to bring it in');
    p += 6; const nch = u16(), H = u32(), W = u32(), depth = u16(), mode = u16();
    if (![8, 16].includes(depth)) throw new Error(`Only 8 and 16 bits a channel can be read; this file has ${depth}`);
    if (![1, 2, 3].includes(mode)) throw new Error('Only RGB, greyscale and indexed-colour PSDs can be read; save it as RGB first');
    const bps = depth / 8, skip = () => { const n = u32(); p += n; };
    // an indexed-colour file's palette: 256 reds, then greens, then blues
    const cmLen = u32(), palette = mode === 2 && cmLen >= 768 ? b.slice(p, p + 768) : null; p += cmLen;
    skip();   // image resources
    const lmLen = u32(), lmEnd = p + lmLen, layers = [];
    // a channel's samples, raw, packed or zipped, as 8-bit
    async function channel(w, h, end) {
      const comp = u16(), n = w * h, out = new Uint8Array(n);
      if (comp === 0) { for (let i = 0; i < n; i++) out[i] = b[p + i * bps]; p += n * bps; }
      else if (comp === 1) {
        const lens = []; for (let y = 0; y < h; y++) lens.push(u16());
        const row = new Uint8Array(w * bps);
        for (let y = 0; y < h; y++) {
          const stop = p + lens[y]; let k = 0;
          while (p < stop && k < row.length) { const c = (b[p++] << 24) >> 24; if (c >= 0) { for (let j = 0; j <= c && k < row.length; j++) row[k++] = b[p++]; } else if (c !== -128) { const x = b[p++]; for (let j = 0; j < 1 - c && k < row.length; j++) row[k++] = x; } }
          p = stop; for (let x = 0; x < w; x++) out[y * w + x] = row[x * bps];
        }
      } else if (comp === 2 || comp === 3) {
        const raw = await inflate(b.subarray(p, end)); p = end;
        if (comp === 3) for (let y = 0; y < h; y++) {
          if (bps === 1) for (let x = 1; x < w; x++) raw[y * w + x] = (raw[y * w + x] + raw[y * w + x - 1]) & 255;
          else { const dv = new DataView(raw.buffer); for (let x = 1; x < w; x++) { const o = (y * w + x) * 2; dv.setUint16(o, (dv.getUint16(o) + dv.getUint16(o - 2)) & 0xffff); } }
        }
        for (let i = 0; i < n; i++) out[i] = raw[i * bps];
      } else throw new Error(`A layer is stored in a way this cannot read (${comp})`);
      return out;
    }
    async function layerInfo(end) {
      let count = i16(); if (count < 0) count = -count;
      const recs = [];
      for (let k = 0; k < count; k++) {
        const top = i32(), left = i32(), bottom = i32(), right = i32(), nc = u16(), chs = [];
        for (let c = 0; c < nc; c++) chs.push({ id: i16(), len: u32() });
        str(4); const blend = str(4), opacity = u8(); u8(); const flags = u8(); u8();
        const exLen = u32(), exEnd = p + exLen;
        skip(); skip();   // mask, blending ranges
        const nl = u8(); let name = str(nl); p += (4 - ((nl + 1) % 4)) % 4;
        let section = 0;
        while (p + 12 <= exEnd) {
          const sig = str(4), key = str(4), len = u32(), at = p;
          if (sig !== '8BIM' && sig !== '8B64') { p = exEnd; break; }
          if (key === 'luni') { const n = u32(); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(u16()); name = s.replace(/\0+$/, '') || name; }
          if (key === 'lsct' || key === 'lsdk') section = u32();
          p = at + len;
        }
        p = exEnd;
        recs.push({ top, left, w: right - left, h: bottom - top, chs, blend, opacity: opacity / 255, hidden: !!(flags & 2), name, section });
      }
      for (const R of recs) {
        R.data = {};
        for (const ch of R.chs) {
          const end = p + ch.len, isMask = ch.id < -1;
          if (isMask || R.w <= 0 || R.h <= 0 || ch.len <= 2) { p = end; continue; }
          R.data[ch.id] = await channel(R.w, R.h, end); p = end;
        }
      }
      p = end;
      return recs;
    }
    if (lmLen) {
      const liLen = u32(), liEnd = p + liLen;
      if (liLen) layers.push(...await layerInfo(liEnd));
      p = liEnd; if (p < lmEnd) skip();   // the document's own mask
      // deeper documents keep their layers in a block of their own
      while (!layers.length && p + 12 <= lmEnd) {
        const sig = str(4), key = str(4), len = u32(), at = p;
        if (sig !== '8BIM' && sig !== '8B64') break;
        if (key === 'Lr16' || key === 'Lr32') layers.push(...await layerInfo(at + len));
        p = at + len; if (len % 4) p += 4 - (len % 4);
      }
    }
    p = lmEnd;
    let merged = null;
    if (!layers.some(R => R.data && Object.keys(R.data).length)) {
      // a flat file: its one picture
      const comp = u16(), n = W * H, chs = [];
      if (comp === 1) {
        const lens = []; for (let i = 0; i < nch * H; i++) lens.push(u16());
        for (let c = 0; c < nch; c++) { const out = new Uint8Array(n), row = new Uint8Array(W * bps);
          for (let y = 0; y < H; y++) { const stop = p + lens[c * H + y]; let k = 0;
            while (p < stop && k < row.length) { const x = (b[p++] << 24) >> 24; if (x >= 0) { for (let j = 0; j <= x && k < row.length; j++) row[k++] = b[p++]; } else if (x !== -128) { const q = b[p++]; for (let j = 0; j < 1 - x && k < row.length; j++) row[k++] = q; } }
            p = stop; for (let i = 0; i < W; i++) out[y * W + i] = row[i * bps]; }
          chs.push(out); }
      } else if (comp === 0) { for (let c = 0; c < nch; c++) { const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = b[p + i * bps]; p += n * bps; chs.push(out); } }
      merged = chs;
    }
    return { W, H, mode, layers, merged, palette };
  }
  // a picture kept in the project quietly: the PSD comes in as one step of undo
  async function keepPicture(blob, name) {
    const src = await readURL(blob), im = new Image(); im.src = src; await im.decode();
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[id] = { name, src, w: im.naturalWidth, h: im.naturalHeight }; im._src = src; IMG[id] = im; return id;
  }
  // the PSD's layers as image layers: in their places, names, opacities, blends and folders
  async function openPsd(file) {
    const doc = await readPsd(await file.arrayBuffer());
    const empty = !S.layers.length;
    if (empty) { S.w = doc.W; S.h = doc.H; }
    const ox = (S.w - doc.W) / 2, oy = (S.h - doc.H) / 2, made = [], groups = [];
    const toPng = async (w, h, R, G, B, A, pal = null) => {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), img = c.createImageData(w, h), d = img.data;
      for (let i = 0, j = 0; i < w * h; i++, j += 4) {
        if (pal) { const k = R[i]; d[j] = pal[k]; d[j + 1] = pal[256 + k]; d[j + 2] = pal[512 + k]; } else { d[j] = R[i]; d[j + 1] = (G || R)[i]; d[j + 2] = (B || R)[i]; }
        d[j + 3] = A ? A[i] : 255; }
      c.putImageData(img, 0, 0); return new Promise(r => cv.toBlob(r, 'image/png'));
    };
    const stem = file.name.replace(/\.[^.]+$/, '');
    if (doc.merged) {
      const [R, G, B, A] = doc.mode !== 3 ? [doc.merged[0], null, null, doc.merged[1]] : doc.merged;
      const ids = [await keepPicture(await toPng(doc.W, doc.H, R, G, B, A, doc.mode === 2 ? doc.palette : null), stem + '.png')];
      if (ids[0]) { const L = makeLayer('image', { asset: ids[0], x: r3(ox + doc.W / 2), y: r3(oy + doc.H / 2), w: doc.W, h: doc.H, radius: 0, strokeWidth: 0 }, stem); made.push(L); }
    } else {
      // bottom to top; a folder's end comes before its layers, its start after them; folders inside folders join the outer one
      let open = [], depth = 0;
      for (const R of doc.layers) {
        if (R.section === 3) { depth++; if (depth === 1) open = []; continue; }
        if (R.section === 1 || R.section === 2) { depth = Math.max(0, depth - 1); if (depth === 0 && open.length) groups.push({ name: R.name, kids: open, hidden: R.hidden, opacity: R.opacity }); continue; }
        const red = R.data[0]; if (!red || R.w <= 0 || R.h <= 0) continue;
        // a layer with its own green and blue is in colour, whatever the file's mode; otherwise grey, or palette numbers
        const rgb = R.data[1] && R.data[2], ch = rgb ? [red, R.data[1], R.data[2], R.data[-1]] : [red, null, null, R.data[-1]];
        const ids = [await keepPicture(await toPng(R.w, R.h, ...ch, !rgb && doc.mode === 2 ? doc.palette : null), (R.name || 'Layer') + '.png')];
        if (!ids[0]) continue;
        const L = makeLayer('image', { asset: ids[0], x: r3(ox + R.left + R.w / 2), y: r3(oy + R.top + R.h / 2), w: R.w, h: R.h, radius: 0, strokeWidth: 0, opacity: r3(R.opacity) }, R.name || 'Layer');
        if (R.hidden) L.hidden = true;
        const bl = BLEND_IN[R.blend]; if (bl && bl !== 'source-over') L.blend = bl;
        made.push(L); if (depth > 0) open.push(L);
      }
      for (const g of groups) {
        const G = makeLayer('group', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, ax: S.w / 2, ay: S.h / 2, w0: S.w, h0: S.h, fill: '#8b8b98', opacity: r3(g.opacity) }, g.name || 'Group');
        if (g.hidden) G.hidden = true;
        for (const L of g.kids) L.parent = G.id;
      }
      if (groups.length) tidyGroups();
    }
    return { layers: made.length, folders: groups.length, width: doc.W, height: doc.H, resized: empty };
  }

  // ===== opening, saving, and the agents' side =====
  const save = (data, name, type) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data], { type })), download: name }); a.click(); };
  const fileName = e => `${(projectName || 'Riptide').replace(/[\\/:*?"<>|]+/g, '-')}.${e}`;
  // files dropped or picked together: media first, so the timeline finds them; then timelines and PSDs
  async function open(files) {
    const media = files.filter(f => !takes(f)), notes = [];
    for (const f of media) {
      if (f.type.startsWith('audio/')) { if (await keepSound(f)) notes.push(f.name); }
      else await addAssets([f]);
    }
    for (const f of files.filter(takes)) {
      try {
        if (SUBS.includes(ext(f.name))) { commit(); const r = Captions.importSubs(await f.text(), f.name); setSelection([r.G.id]);
          status(`${r.n} subtitle${r.n === 1 ? '' : 's'} from ${f.name}${r.past_the_end ? `; ${r.past_the_end} ${r.past_the_end === 1 ? "falls" : "fall"} past the end of the timeline` : ''}: select one to change its words or times`); }
        else if (ext(f.name) === 'psd') { const r = await openPsd(f); status(`Opened ${f.name}: ${r.layers} layer${r.layers === 1 ? '' : 's'}${r.folders ? `, ${r.folders} folder${r.folders === 1 ? '' : 's'}` : ''}${r.resized ? `, ${r.width}×${r.height}` : ''}`); }
        else {
          const r = place(readTimeline(await f.text(), f.name));
          status(`Brought in ${f.name}: ${r.layers} clip${r.layers === 1 ? '' : 's'}${r.sounds ? ` and ${r.sounds} sound${r.sounds === 1 ? '' : 's'}` : ''}`
            + (r.missing.length ? `. Not here yet, so standing in: ${r.missing.slice(0, 3).join(', ')}${r.missing.length > 3 ? ` and ${r.missing.length - 3} more` : ''}. Import them with the timeline to fill them in` : ''));
        }
      } catch (e) { UI.alert('Could not bring in ' + f.name, e.message); }
    }
    refresh();
  }
  const pick = () => { const inp = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: '.otio,.edl,.fcpxml,.xml,.psd,.srt,.vtt,image/*,video/*,audio/*' });
    inp.onchange = () => { const fs = [...inp.files]; if (fs.length) open(fs); }; inp.click(); };
  const cmd = (label, run) => COMMANDS.push({ group: 'File', label, keys: [], run });
  cmd('Export the timeline for other editors (OTIO)…', () => { const r = otio(); save(r.text, fileName('otio'), 'application/json'); status(`Exported ${r.clips} clip${r.clips === 1 ? '' : 's'} on ${r.tracks} track${r.tracks === 1 ? '' : 's'}${r.stand_ins ? `; ${r.stand_ins} of Riptide's own layers go as named stand-ins` : ''}`); });
  const xmlNote = r => `Exported ${r.clips} clip${r.clips === 1 ? '' : 's'}${r.left_out ? `; ${r.left_out} layer${r.left_out === 1 ? '' : 's'} with no file of its own (text, shapes) left out` : ''}${r.speed_changes ? `; ${r.speed_changes} speed change${r.speed_changes === 1 ? '' : 's'} not carried` : ''}. Keep it with the media files, or point the editor at them`;
  cmd('Export the timeline as an .fcpxml file…', () => { const r = fcpxml(); save(r.text, fileName('fcpxml'), 'application/xml'); status(xmlNote(r)); });
  cmd('Export the timeline as an interchange .xml file…', () => { const r = xmeml(); save(r.text, fileName('xml'), 'application/xml'); status(xmlNote(r)); });
  cmd('Export the cut as an edit list (EDL)…', () => { const r = edl(); save(r.text, fileName('edl'), 'text/plain'); status(`Exported ${r.events} edit${r.events === 1 ? '' : 's'}: the clip on top at each moment${r.left_out ? `; ${r.left_out} layer${r.left_out === 1 ? '' : 's'} with no file left out` : ''}`); });
  cmd('Export this frame as a layered PSD…', async () => { status('Drawing each layer…'); const r = await psd(time); save(r.bytes, fileName('psd'), 'application/octet-stream'); status(`Exported ${r.layers} layer${r.layers === 1 ? '' : 's'}${r.folders ? ` in ${r.folders} folder${r.folders === 1 ? '' : 's'}` : ''} at ${fmtTime(time)}${r.skipped.length ? `; adjustment layers are drawn into the merged picture only` : ''}`); });
  cmd('Import a timeline, edit list, PSD or subtitles…', pick);

  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
  Object.assign(LIVE.ops, {
    export_timeline: a => {
      const f = a?.format || 'otio'; if (!['otio', 'edl', 'fcpxml', 'xml'].includes(f)) throw new Error('format is otio, edl, fcpxml or xml');
      const r = f === 'edl' ? edl() : f === 'fcpxml' ? fcpxml() : f === 'xml' ? xmeml() : otio();
      return { ok: true, ...r, format: f, fps: typeof Rates !== 'undefined' ? +Rates.name() : FPS };
    },
    // a timeline's text, and the files it names (fetched from the Riptide server, where the MCP server put them)
    import_timeline: async a => {
      for (const m of a?.media || []) {
        const r = await fetch(m.url); if (!r.ok) continue;
        const blob = await r.blob(), type = m.type || blob.type, f = new File([blob], m.name, { type });
        if (/^audio\//.test(type) || /\.(wav|mp3|m4a|aac|aif|aiff|flac|ogg)$/i.test(m.name)) await keepSound(f); else await addAssets([f]);
      }
      const r = place(readTimeline(String(a?.text || ''), a?.name || 'timeline.otio', a?.fps));
      refresh();
      return { ok: true, message: `placed ${r.layers} clip${r.layers === 1 ? '' : 's'} and ${r.sounds} sound${r.sounds === 1 ? '' : 's'}`, ...r, duration: S.dur };
    },
    export_psd: async a => {
      const t = a?.time != null ? beatTime(a.time) : time, r = await psd(t);
      return { ok: true, psd: b64(r.bytes), bytes: r.bytes.length, layers: r.layers, folders: r.folders, width: r.width, height: r.height, skipped: r.skipped, time: r3(t) };
    },
    import_psd: async a => {
      const blob = a?.url ? await (await fetch(a.url)).blob() : new Blob([Uint8Array.from(atob(a?.psd || ''), c => c.charCodeAt(0))]);
      const r = await openPsd(new File([blob], a?.name || 'layers.psd')); refresh();
      return { ok: true, message: `opened ${r.layers} layer${r.layers === 1 ? '' : 's'}`, ...r };
    },
  });

  return { takes, open, otio, edl, fcpxml, xmeml, psd, readOtio, readEdl, readFcpxml, readXmeml, readTimeline, place, openPsd };
})();
