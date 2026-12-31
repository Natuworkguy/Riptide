// Drums into a beat: right-click a sound clip of a drum loop or a drum part and pick Turn the drums into a beat. Each
// hit is found where the sound jumps, and sorted by where its weight lies: low and round is a kick, a crack with a
// rattle of noise is a snare, a short tick up high is a closed hat and a long hiss an open one. They go on the beat
// maker's grid of sixteenths at the clip's own tempo (found from its kicks, or the project's when there is no
// telling), the louder ones accented, as a Beat clip on its own track under the original, ready to change, play on
// other drums or save as MIDI. A long part is folded into the shortest loop of one, two or four bars that fits. A
// hat played with a snare can't be told apart from it and is left out. Agents use drums_from_audio.
const DrumNotes = (() => {
  // the clip's part as one channel
  async function monoOf(c) {
    const raw = await soundOfClip(c), sr = raw.sampleRate, a = Math.max(0, Math.floor((c.in || 0) * sr)), n = Math.max(1, Math.min(raw.length - a, Math.round(c.len * sr))), y = new Float32Array(n);
    for (let k = 0; k < raw.numberOfChannels; k++) { const d = raw.getChannelData(k); for (let i = 0; i < n; i++) y[i] += d[a + i] / raw.numberOfChannels; }
    return { sr, y };
  }
  // the sound in three bands (one-pole filters: under about 150 Hz, the middle, over about 5 kHz), as energy every 5 ms
  function bands(sr, y) {
    const hop = Math.round(sr * .005), n = Math.floor(y.length / hop), lo = new Float32Array(n), mid = new Float32Array(n), hi = new Float32Array(n);
    const aL = 1 - Math.exp(-2 * Math.PI * 150 / sr), aH = 1 - Math.exp(-2 * Math.PI * 5000 / sr); let l = 0, h = 0;
    for (let f = 0; f < n; f++) { let el = 0, em = 0, eh = 0;
      for (let j = 0; j < hop; j++) { const v = y[f * hop + j]; l += aL * (v - l); h += aH * (v - h); const vh = v - h, vm = h - l; el += l * l; em += vm * vm; eh += vh * vh; }
      lo[f] = el / hop; mid[f] = em / hop; hi[f] = eh / hop; }
    return { hop: hop / sr, n, lo, mid, hi };
  }
  // hits: where the summed rise in the bands peaks, at least 60 ms apart; each one sorted by its bands
  function hitsOf(sr, y) {
    // a moment of silence before it, so a hit right at the start rises out of nothing too
    const pad = Math.round(sr * .02), yp = new Float32Array(y.length + pad); yp.set(y, pad);
    const B = bands(sr, yp), { n, lo, mid, hi } = B, L = v => Math.log10(v + 1e-9), flux = new Float32Array(n);
    for (let f = 1; f < n; f++) flux[f] = Math.max(0, L(lo[f]) - L(lo[f - 1])) + Math.max(0, L(mid[f]) - L(mid[f - 1])) + Math.max(0, L(hi[f]) - L(hi[f - 1]));
    let mean = 0; for (const v of flux) mean += v; mean /= n || 1;
    const hits = []; let last = -1e9;
    for (let f = 2; f < n - 2; f++) {
      if (flux[f] < mean * 3 + .3 || flux[f] < flux[f - 1] || flux[f] < flux[f + 1] || (f - last) * B.hop < .06) continue;
      // what the hit is: its energy in each band over the 40 ms after it, and how long its top end rings
      let el = 0, em = 0, eh = 0; for (let j = f; j < Math.min(n, f + 8); j++) { el += lo[j]; em += mid[j]; eh += hi[j]; }
      let ring = 0; const h0 = hi[f + 1] || hi[f]; for (let j = f + 1; j < Math.min(n, f + 80); j++) { if (hi[j] < h0 * .12) break; ring++; }
      const tot = el + em + eh || 1;
      hits.push({ t: f * B.hop - pad / sr, v: tot, el, em, eh, pl: el / tot, ph: eh / tot, ring: ring * B.hop }); last = f;
    }
    // sorted: low and round is a kick; mostly top end is a hat (a long ring, an open one); the rest is a snare
    for (const h of hits) h.kind = h.pl > .45 ? 'kick' : h.ph > .55 ? (h.ring > .035 ? 'open' : 'hat') : 'snare';
    // a kick hides what is struck with it, so its top end is weighed against the snares' and hats' heard alone
    const med = k => { const v = hits.filter(h => h.kind === k).map(h => h.eh).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
    // and against the kick's own sound, from the kicks with the least top end: a clap or snare on a kick lifts the top
    // and rings on, a hat lifts it more and dies away at once
    const kicks = hits.filter(h => h.kind === 'kick'), pct = (a, q) => a.sort((x, y) => x - y)[Math.floor(a.length * q)];
    const ownTop = kicks.length >= 4 ? pct(kicks.map(h => h.eh / (h.el || 1e-9)), .2) : 0, ownRing = kicks.length >= 4 ? pct(kicks.map(h => h.ring), .2) : 0;
    const lift = h => ownTop > 0 ? h.eh / (h.el || 1e-9) / ownTop : 1;
    const sn = med('snare'), ht = med('hat') ?? med('open'), extra = [];
    for (const h of hits) if (h.kind === 'kick') {
      if ((sn != null && h.eh >= sn * .5) || (lift(h) >= 1.6 && ownRing > 0 && h.ring >= ownRing * 1.6)) extra.push({ ...h, kind: 'snare', under: true });
      else if ((ht != null && h.eh >= ht * .5) || lift(h) >= 3) extra.push({ ...h, kind: 'hat', under: true }); }
    hits.push(...extra); hits.sort((a, b) => a.t - b.t);
    return hits;
  }
  async function run(c, opts = {}) {
    if (typeof Beat === 'undefined') throw new Error('This needs the beat maker');
    if (c.beat || c.melody) throw new Error('That clip is a beat or notes already');
    const { sr, y } = await monoOf(c), hits = hitsOf(sr, y);
    if (hits.length < 3) throw new Error('No clear drum hits were found in that clip');
    // the clip's own tempo from its kicks; the project's when it cannot be told
    const own = typeof Tempo !== 'undefined' ? await Tempo.find(c).catch(() => null) : null, bpm = +opts.bpm || own || (S.bpm > 0 ? S.bpm : 120), s16 = 60 / bpm / 4;
    const setTempo = !(S.bpm > 0) && own;
    const durS = y.length / sr, total = Math.max(1, Math.ceil(durS / (s16 * 16) - .05)), T = total * 16, covered = i => i * s16 < durS - .05;
    // a hit is accented when it is well over that drum's usual level; one heard under a kick never is
    const KINDS = ['kick', 'snare', 'hat', 'open'], usual = {};
    for (const k of KINDS) { const v = hits.filter(h => h.kind === k && !h.under).map(h => h.v).sort((a, b) => a - b); usual[k] = v[Math.floor(v.length / 2)] || 0; }
    const grid = Object.fromEntries(KINDS.map(k => [k, new Int8Array(T)]));
    for (const h of hits) { const st = Math.round(h.t / s16); if (st < 0 || st >= T) continue; grid[h.kind][st] = Math.max(grid[h.kind][st], !h.under && h.v >= usual[h.kind] * 1.6 ? 2 : 1); }
    // folded onto one, two or four bars: a step keeps a hit that is there in half or more of the repeats the clip
    // covers; the shortest loop that misses few of the hits is the one kept
    const fold = len => { const rows = {}; let miss = 0, all = 0;
      for (const k of KINDS) { const g = grid[k]; let s = '';
        for (let i = 0; i < len; i++) { let n = 0, on = 0, acc = 0; for (let x = i; x < T; x += len) { if (!covered(x)) continue; n++; if (g[x]) { on++; if (g[x] === 2) acc++; } }
          const v = n && on * 2 >= n ? (acc * 2 >= on ? '2' : '1') : '0'; s += v;
          for (let x = i; x < T; x += len) if (covered(x)) { all += g[x] ? 1 : 0; miss += (g[x] > 0) !== (v !== '0') ? 1 : 0; } }
        if (/[12]/.test(s)) rows[k] = s; }
      return { rows, miss, all }; };
    let keep = 4, rows;
    for (const b of [1, 2, 4]) { if (b > 1 && b * 16 > T) { keep = b / 2; break; } const f = fold(b * 16); rows = f.rows; keep = b; if (f.miss <= Math.max(1, f.all * .08)) break; }
    rows = fold(keep * 16).rows;
    commit(); const h0 = hi; if (setTempo) S.bpm = Math.round(own * 10) / 10;
    const clip = await Beat.put({ bars: keep, rows, repeat: Math.max(keep, total), vol: .9 }, null, c.start, {});
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    syncAudio(true); refresh(true);
    const tally = Object.fromEntries(['kick', 'snare', 'hat', 'open'].map(k => [k, hits.filter(h => h.kind === k).length]));
    return { clip: clip.id, track: tracks().find(T => T.clips.includes(clip))?.name, bpm: Math.round(bpm * 10) / 10, tempo_set: !!setTempo, bars: keep, repeat: Math.max(keep, total), hits: tally,
      pattern: Object.fromEntries(Object.entries(rows).map(([k, s]) => [k, s.replace(/0/g, '-').replace(/1/g, 'x').replace(/2/g, 'X')])) };
  }
  (window.CLIP_MENU ||= []).push((T, c) => c.melody || c.beat ? [] : [{ label: 'Turn the drums into a beat', act: () => { status('Listening for the drums…'); run(c).then(r => status(`A ${r.bars} bar beat at ${r.bpm} a minute on ${r.track}`)).catch(e => status(e.message)); } }]);
  Object.assign(LIVE.ops, {
    drums_from_audio: async a => {
      const [, c] = findClip(a?.clip); if (!c) throw new Error(`No sound clip ${JSON.stringify(a?.clip)}`);
      if (a.bpm != null && !(+a.bpm >= 40 && +a.bpm <= 300)) throw new Error('bpm is 40 to 300');
      return { ok: true, ...(await run(c, { bpm: a.bpm })) };
    },
  });
  return { hitsOf, run };
})();
