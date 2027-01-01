// Pump to the beat (sidechain): a track, a pad, a bass or a whole song, dips on every kick of another track and swells
// back before the next, the pumping that dance music is known for and that keeps a kick clear of the rest. The kicks
// are found in the other track's sound (its clips, muted or not, so a kick track can drive it without being heard);
// Depth is how far it dips, Release how long it takes to come back. Right-click a sound clip on the track that should
// pump. It is heard as it plays and in every export. Agents use pump_to_beat.
const Pump = (() => {
  const HITS = new Map();   // the other track's clips, as a key, to its kicks in timeline seconds
  const sig = T => (T?.clips || []).map(c => [c.sound, c.start, c.in, c.len].join(':')).join('|');
  const byId = id => tracks().find(T => T.id === id) || null;
  async function hitsOf(T) {
    const k = sig(T); if (HITS.has(k)) return HITS.get(k);
    const p = (async () => { const out = [];
      for (const c of T.clips || []) { if (!SND[c.sound]) continue; try { const buf = await decodeSound(c.sound); for (const t of await beatsIn(buf, c.in, c.len)) out.push(c.start + t); } catch {} }
      return out.sort((a, b) => a - b); })();
    HITS.set(k, p); const r = await p; HITS.set(k, r); return r;
  }
  // the hits already worked out, or none yet (they are worked out in the background and the next play uses them)
  const ready = T => { const v = HITS.get(sig(T)); return Array.isArray(v) ? v : (v ? null : (hitsOf(T), null)); };
  function gain(T, t) {
    const P = T?.pump; if (!P) return 1; const src = byId(P.from); if (!src || src === T) return 1;
    const H = ready(src); if (!H?.length) return 1;
    const depth = Math.max(0, Math.min(1, P.depth ?? .6)), rel = Math.max(.03, Math.min(2, P.release ?? .25)), lead = .008;
    // the last hit at or before t (a little ahead, so the dip is already down when the kick lands)
    let lo = 0, hi = H.length - 1, j = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (H[m] <= t + lead) { j = m; lo = m + 1; } else hi = m - 1; }
    if (j < 0) return 1;
    const dt = t - H[j]; if (dt < 0) return 1 - depth * (1 + dt / lead);
    if (dt >= rel) return 1;
    const u = dt / rel; return 1 - depth * (1 - u * u * (3 - 2 * u));
  }
  // every gain on a track goes through duckGain, as it plays and as it is mixed down: the pump rides on it
  const was = window.duckGain; window.duckGain = (T, t) => was(T, t) * gain(T, t);
  // a mix-down waits for the kicks, so an export straight after opening a project pumps too
  const wasMix = window.mixBuffer; window.mixBuffer = async (...a) => { await Promise.all(tracks().filter(T => T.pump && byId(T.pump.from)).map(T => hitsOf(byId(T.pump.from)))); return wasMix(...a); };
  async function set(T, o) {
    if (o === null) { delete T.pump; commit(); refresh(); syncAudio(true); return null; }
    const src = byId(o.from); if (!src || src === T) throw new Error('Pick another track to pump to');
    T.pump = { from: src.id, depth: Math.max(0, Math.min(1, o.depth ?? T.pump?.depth ?? .6)), release: Math.max(.03, Math.min(2, o.release ?? T.pump?.release ?? .25)) };
    const H = await hitsOf(src); commit(); refresh(); syncAudio(true);
    return { hits: H.length, every: H.length > 1 ? +((H.at(-1) - H[0]) / (H.length - 1)).toFixed(3) : null };
  }
  (window.CLIP_MENU ||= []).push((T, c) => {
    const others = tracks().filter(X => X !== T && (X.clips || []).length);
    const items = T.pump ? [{ label: `Stop pumping to ${byId(T.pump.from)?.name || 'the beat'}`, act: () => { set(T, null); status(`${T.name} no longer pumps`); } },
      { label: 'Pump depth and release…', act: async () => { const v = await UI.prompt('Depth % and release in seconds, as "60 0.25"', `${Math.round((T.pump.depth ?? .6) * 100)} ${T.pump.release ?? .25}`, 'Set'); if (v == null) return;
        const [d, r] = String(v).split(/[\s,]+/).map(Number); try { await set(T, { from: T.pump.from, depth: Number.isFinite(d) ? d / 100 : undefined, release: Number.isFinite(r) ? r : undefined }); status(`${T.name} pumps by ${Math.round(T.pump.depth * 100)}%, back in ${T.pump.release} s`); } catch (e) { status(e.message); } } }] : [];
    return [...items, ...others.filter(X => X.id !== T.pump?.from).slice(0, 4).map(X => ({ label: `Pump to the beat of ${X.name}`, act: async () => {
      status(`Listening for ${X.name}'s kicks…`); try { const r = await set(T, { from: X.id }); status(r.hits ? `${T.name} now dips on ${r.hits} kicks of ${X.name}` : `No clear kicks in ${X.name}`); } catch (e) { status(e.message); } } }))];
  });
  LIVE.ops.pump_to_beat = async a => {
    const find = x => tracks().find(T => T.id === x || T.name === x) || null;
    const T = find(a?.track); if (!T) throw new Error(`No sound track ${JSON.stringify(a?.track)}`);
    if (a?.off) { await set(T, null); return { ok: true, track: T.name, pumping: false }; }
    const src = find(a?.from); if (!src) throw new Error(`No sound track ${JSON.stringify(a?.from)} to pump to`);
    const r = await set(T, { from: src.id, depth: a.depth != null ? +a.depth / 100 : undefined, release: a.release != null ? +a.release : undefined });
    return { ok: true, track: T.name, from: src.name, depth: Math.round(T.pump.depth * 100), release: T.pump.release, kicks: r.hits, every: r.every };
  };
  return { gain, set, hitsOf };
})();
