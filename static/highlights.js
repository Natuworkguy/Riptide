// Make a highlight reel: from a long clip (a game, a match, a talk, a trip), Riptide finds the moments worth keeping, where
// the sound jumps (cheers, shouts, hits, laughs) and the picture is busiest, and lays the best of them one after
// another on a new page, in the order they happened, to the length you pick (15, 30 or 60 seconds) and each piece a
// few seconds long. With a song the pieces change on its beats and the song plays under them. The pieces are ordinary
// clips, trimmed from the original, to move and trim by hand. Agents use highlight_reel.
const Highlights = (() => {
  const STEP = .25;
  async function score(V, say = () => {}) {
    const t0 = lin(V), t1 = lout(V), n = Math.max(1, Math.floor((t1 - t0) / STEP));
    // how busy the picture is: how much it changes from one look to the next, four looks a second
    const F = await Track.frames(V, t0, t1, 4, 160, p => say(`Watching ${V.name}… ${Math.round(p * 100)}%`)), mv = [];
    for (let i = 1; i < F.list.length; i++) { const a = F.list[i - 1].im.g, b = F.list[i].im.g; let s = 0; for (let k = 0; k < a.length; k += 2) s += Math.abs(a[k] - b[k]); mv.push({ t: F.list[i].t, v: s / (a.length / 2) }); }
    const motionAt = t => { let best = mv[0]?.v || 0, bd = Infinity; for (const m of mv) { const d = Math.abs(m.t - t); if (d < bd) { bd = d; best = m.v; } } return best; };
    // how loud it is, on the clip's own sound
    let buf = null; try { buf = await clipSound(V.p.asset); } catch {}
    const loudAt = t => { if (!buf) return 0; const sr = buf.sampleRate, ch = buf.getChannelData(0), a = Math.floor(clipT(V, t) * sr), b = Math.min(ch.length, a + Math.floor(STEP * sr)); let s = 0, c = 0; for (let i = a; i < b; i += 8) { s += ch[i] * ch[i]; c++; } return c ? 10 * Math.log10(1e-9 + s / c) : -90; };
    const T = [], A = [], M = []; for (let i = 0; i < n; i++) { const t = t0 + i * STEP; T.push(t); A.push(loudAt(t)); M.push(motionAt(t + STEP / 2)); }
    const z = X => { const m = X.reduce((s, v) => s + v, 0) / X.length, sd = Math.sqrt(X.reduce((s, v) => s + (v - m) ** 2, 0) / X.length) || 1; return X.map(v => (v - m) / sd); };
    const za = z(A), zm = z(M), raw = T.map((_, i) => (buf ? .6 * za[i] + .4 * zm[i] : zm[i]));
    // smoothed over a second and a half, so a moment counts with what is round it
    const R = Math.round(.75 / STEP), sc = raw.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - R); j <= Math.min(raw.length - 1, i + R); j++) { s += raw[j]; c++; } return s / c; });
    return { T, score: sc, t0, t1 };
  }
  // the best moments: each the highest score left, a piece round it (a little more before than after), none touching
  function pick(S0, total, seg) {
    const used = [], order = S0.score.map((v, i) => i).sort((a, b) => S0.score[b] - S0.score[a]); let sum = 0;
    for (const i of order) { if (sum >= total - 1e-3) break; const peak = S0.T[i] + STEP / 2, len = Math.min(seg, total - sum); if (len < Math.min(1, seg)) break;
      let a = Math.max(S0.t0, peak - len * .6), b = a + len; if (b > S0.t1) { b = S0.t1; a = Math.max(S0.t0, b - len); }
      if (used.some(u => a < u.b + .5 && b > u.a - .5)) continue; used.push({ a, b, peak, s: S0.score[i] }); sum += b - a; }
    return used.sort((x, y) => x.a - y.a);
  }
  async function make(V, o = {}) {
    if (V?.type !== 'video') throw new Error('Pick a clip');
    const total = Math.max(3, Math.min(600, +o.length || 30)), seg = Math.max(1, Math.min(15, +o.piece || 3));
    if (lout(V) - lin(V) < total + 2) throw new Error(`${V.name} is not much longer than the reel; pick a shorter reel`);
    const S0 = await score(V, o.say), parts = pick(S0, total, seg); if (!parts.length) throw new Error('Nothing stood out');
    // with a song, each change moves to its nearest beat
    let beats = null; if (o.song && S.sounds?.[o.song]) { try { beats = await beatsIn(await decodeSound(o.song), 0, Math.min(S.sounds[o.song].dur, total + 5)); } catch {} }
    const V0 = JSON.parse(JSON.stringify(V)), name = V.name; let at = 0; const placed = [];
    for (const p of parts) { let len = p.b - p.a, end = at + len;
      if (beats?.length) { const nb = beats.reduce((m, b) => Math.abs(b - end) < Math.abs(m - end) ? b : m, beats[0]); if (Math.abs(nb - end) < len * .4 && nb > at + .5) { end = nb; len = end - at; } }
      placed.push({ src: p.a + (V0.p.vin || 0) - lin(V), at, len, peak: p.peak }); at = end; }
    commit(); const h0 = hi;
    if (typeof Pages !== 'undefined' && o.page !== false) { let nm = 'Highlights'; for (let k = 2; (S.pages || []).some(p => p.name === nm); k++) nm = `Highlights ${k}`; Pages.add({ name: nm, duration: Math.ceil(at * FPS) / FPS }); }
    else if (at > S.dur) setDuration(at);
    const made = placed.map((q, i) => { const L = JSON.parse(JSON.stringify(V0)); L.id = uid++; L.name = `${name} ${i + 1}`; delete L.parent; L.keys = {}; L.in = frame(q.at); L.out = frame(q.at + q.len); L.p.vin = +q.src.toFixed(3); S.layers.push(L); return L; });
    if (o.song) addClip(o.song, 0);
    setSelection(made.map(L => L.id)); refresh(true);
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    return { pieces: placed.map(q => ({ from: +q.src.toFixed(2), length: +q.len.toFixed(2), at: +q.at.toFixed(2) })), length: +at.toFixed(2), page: typeof Pages !== 'undefined' && o.page !== false ? S.pages?.find(p => p.id === S.page)?.name : null };
  }
  async function open(V) {
    const songs = Object.keys(S.sounds || {}).filter(k => SND[k]);
    const v = await UI.prompt('How long a reel, in seconds (15, 30 or 60, or any)', '30', 'Make the reel'); if (v == null) return;
    status('Finding the best moments…');
    try { const r = await make(V, { length: +v || 30, song: songs.length === 1 ? songs[0] : null, say: status }); status(`A ${Math.round(r.length)} second reel of ${r.pieces.length} moments from ${V.name}${r.page ? `, on the page ${r.page}` : ''}`); } catch (e) { status(e.message); }
  }
  (window.LAYER_MENU ||= []).push(L => L?.type === 'video' ? [{ label: 'Make a highlight reel…', act: () => open(L) }] : []);
  COMMANDS.push({ group: 'Film', label: 'Make a highlight reel from the clip…', keys: [], run: () => { const L = cur(); if (L?.type !== 'video') return status('Pick a clip'); open(L); } });
  LIVE.ops.highlight_reel = async a => {
    const V = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer) || (a?.layer == null ? cur() : null); if (!V) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    let song = null; if (a?.song != null) { song = S.sounds?.[a.song] ? a.song : Object.keys(S.sounds || {}).find(k => S.sounds[k].name === a.song || S.sounds[k].name.replace(/\.[^.]+$/, '') === a.song); if (!song) throw new Error(`No song ${JSON.stringify(a.song)} in Media`); }
    if (a?.find_only) { const S0 = await score(V); return { ok: true, layer: V.id, moments: pick(S0, +a.length || 30, +a.piece || 3).map(p => ({ from: +p.a.toFixed(2), to: +p.b.toFixed(2), peak: +p.peak.toFixed(2) })) }; }
    const r = await make(V, { length: a?.length, piece: a?.piece, song, page: a?.new_page !== false }); return { ok: true, ...r };
  };
  return { score, pick, make };
})();
