// Chapters: the timeline's markers as a video's chapters. Exported MP4, MOV and WebM files carry them as their own
// chapters, which players list and jump between (named by the markers, the first at the start). File > Copy
// chapters gives them as lines of times and names, ready for a video's description on a video site, and File >
// Save chapters as WebVTT writes the chapter file web players read. Agents use chapters.
const Chapters = (() => {
  const fmt = (t, ms = false) => { const s = Math.max(0, t), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = Math.floor(s) % 60;
    if (ms) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}.${String(Math.round((s % 1) * 1000) % 1000).padStart(3, '0')}`;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
  // the markers inside a stretch of the timeline, from its start: in order, one at the very start
  function list(start = 0, dur = S.dur) {
    const out = (S.markers || []).filter(m => m.t >= start - 1e-6 && m.t < start + dur - 1e-6).map(m => ({ t: Math.max(0, m.t - start), title: String(m.label || '').trim() })).sort((a, b) => a.t - b.t);
    if (!out.length) return [];
    if (out[0].t > .05) out.unshift({ t: 0, title: 'Start' }); else out[0].t = 0;
    return out.map((c, i) => ({ ...c, title: c.title || `Chapter ${i + 1}` }));
  }
  const text = (cs = list()) => cs.map(c => `${fmt(c.t)} ${c.title}`).join('\n');
  function vtt(cs = list(), dur = S.dur) {
    return 'WEBVTT\n\n' + cs.map((c, i) => `${i + 1}\n${fmt(c.t, true)} --> ${fmt(i + 1 < cs.length ? cs[i + 1].t : dur, true)}\n${c.title}\n`).join('\n');
  }
  // what video sites usually ask of chapters in a description
  function advice(cs) {
    const short = cs.filter((c, i) => (i + 1 < cs.length ? cs[i + 1].t : S.dur) - c.t < 10).length;
    return cs.length < 3 ? 'video sites usually want three chapters or more' : short ? `${short} ${short === 1 ? 'is' : 'are'} under 10 seconds, which video sites usually skip` : '';
  }
  async function copy() {
    const cs = list(); if (cs.length < 2) return status('Add markers on the timeline first (double-click its ruler, or M): each one starts a chapter');
    try { await navigator.clipboard.writeText(text(cs)); } catch (e) { return status('Could not reach the clipboard'); }
    const a = advice(cs); status(`Copied ${cs.length} chapters${a ? `; ${a}` : ''}`);
  }
  function save() {
    const cs = list(); if (cs.length < 2) return status('Add markers on the timeline first: each one starts a chapter');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([vtt(cs)], { type: 'text/vtt' })), download: `${projectName} chapters.vtt` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    status(`Saved ${cs.length} chapters`);
  }
  COMMANDS.push({ group: 'File', label: 'Copy chapters (the markers, for a video\'s description)', keys: [], run: copy });
  COMMANDS.push({ group: 'File', label: 'Save chapters as WebVTT', keys: [], run: save });
  Object.assign(LIVE.ops, {
    chapters: a => { const cs = list(); const f = a?.format || 'text';
      return { ok: true, chapters: cs.map(c => ({ at: fmt(c.t, true), seconds: +c.t.toFixed(3), title: c.title })), ...(f === 'vtt' ? { vtt: vtt(cs) } : { text: text(cs) }), advice: advice(cs) || null, note: 'Exported MP4, MOV and WebM videos carry these as their own chapters' }; },
  });
  return { list, text, vtt, advice };
})();
