// Line up a take: a line recorded again (dubbing, a voice re-done in a quiet room) brought to the timing of the
// original, word by word, so it fits the mouth on screen. Right-click the new take on a sound track, Line up with,
// and pick the original: a sound clip or a video clip's own sound. The two are compared ten milliseconds at a time
// by the shape of their sound (which frequencies are loud), the best way through both is found, and the take is
// stretched and squeezed in place to follow it, without changing its pitch. The take then starts and ends with the
// original, as a new recording kept in the project (the old one stays, so undo puts it back). Agents use line_up.
const Align = (() => {
  const SR = 16000, HOP = 160, WIN = 400, BANDS = 24, MOST = 30;
  const r3 = v => Math.round(v * 1000) / 1000;

  // ----- a stretch of sound as mono at 16 kHz -----
  async function monoAt(buf, from, dur, sr = SR) {
    const n = Math.max(1, Math.round(dur * sr)), ctx = new OfflineAudioContext(1, n, sr), src = ctx.createBufferSource();
    src.buffer = buf; src.connect(ctx.destination); src.start(0, Math.max(0, from), dur);
    return (await ctx.startRendering()).getChannelData(0);
  }
  // what the sound is like each 10 ms: the loudness in 24 bands spaced as the ear hears them, in log, centred
  function features(x) {
    const N = 512, n = Math.max(1, Math.floor((x.length - WIN) / HOP) + 1), F = [], hann = Float64Array.from({ length: WIN }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (WIN - 1)));
    const mel = f => 2595 * Math.log10(1 + f / 700), imel = m => 700 * (Math.pow(10, m / 2595) - 1), lo = mel(80), hi = mel(7600);
    const edges = Array.from({ length: BANDS + 2 }, (_, i) => Math.round(imel(lo + (hi - lo) * i / (BANDS + 1)) / SR * N));
    const re = new Float64Array(N), im = new Float64Array(N), loud = new Float64Array(n);
    for (let f = 0; f < n; f++) {
      re.fill(0); im.fill(0); for (let i = 0; i < WIN; i++) re[i] = (x[f * HOP + i] || 0) * hann[i];
      fft(re, im); const p = new Float64Array(N / 2); for (let k = 0; k < N / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k];
      const v = new Float64Array(BANDS); let e = 0;
      for (let b = 0; b < BANDS; b++) { let s = 0; const a = edges[b], c = edges[b + 1], d = edges[b + 2];
        for (let k = a; k < d; k++) s += p[k] * (k < c ? (k - a) / Math.max(1, c - a) : (d - k) / Math.max(1, d - c)); v[b] = Math.log(s + 1e-9); e += s; }
      loud[f] = Math.log(e + 1e-9); F.push(v);
    }
    // each band evened out over the whole recording, so two microphones compare by shape, not by colour
    for (let b = 0; b < BANDS; b++) { let m = 0; for (const v of F) m += v[b]; m /= F.length; for (const v of F) v[b] -= m; }
    // quiet frames say little about which word they are: weight them down
    const top = Math.max(...loud), w = Float64Array.from(loud, l => Math.max(.15, Math.min(1, (l - top + 9) / 6)));
    return F.map((v, i) => { let s = 0; for (const a of v) s += a * a; const k = w[i] / (Math.sqrt(s) || 1); return Float64Array.from(v, a => a * k); });
  }
  function fft(re, im) { const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }

  // ----- the best way through both: for each moment of the original, the moment of the take that matches it -----
  function path(A, B) {
    const n = A.length, m = B.length, band = Math.max(Math.round(Math.max(n, m) * .25), 120, Math.abs(n - m) + 60);
    const INF = 1e30, D = new Float32Array(n * m).fill(INF), P = new Int8Array(n * m);
    const cost = (i, j) => { const a = A[i], b = B[j]; let d = 0; for (let k = 0; k < a.length; k++) { const t = a[k] - b[k]; d += t * t; } return d; };
    for (let i = 0; i < n; i++) {
      const c = Math.round(i * (m - 1) / Math.max(1, n - 1)), j0 = Math.max(0, c - band), j1 = Math.min(m - 1, c + band);
      for (let j = j0; j <= j1; j++) {
        const d = cost(i, j); if (!i && !j) { D[0] = d; continue; }
        // steps that keep the stretch within half to double speed: diagonal, or one sideways step after a diagonal
        let best = INF, from = 0;
        if (i && j) { const v = D[(i - 1) * m + j - 1] + 2 * d; if (v < best) { best = v; from = 1; } }
        if (i > 1 && j) { const v = D[(i - 2) * m + j - 1] + 2 * cost(i - 1, j) + d; if (v < best) { best = v; from = 2; } }
        if (i && j > 1) { const v = D[(i - 1) * m + j - 2] + 2 * cost(i, j - 1) + d; if (v < best) { best = v; from = 3; } }
        if (best < INF) { D[i * m + j] = best; P[i * m + j] = from; }
      }
    }
    if (D[n * m - 1] >= INF) return null;
    const map = new Float64Array(n); let i = n - 1, j = m - 1; map[i] = j;
    while (i > 0 || j > 0) { const f = P[i * m + j]; if (f === 1) { i--; j--; } else if (f === 2) { map[i - 1] = j; i -= 2; j--; } else if (f === 3) { i--; j -= 2; } else break; if (i >= 0) map[i] = j; }
    // a little smoothing, kept going forward
    const sm = Float64Array.from(map, (_, k) => { let s = 0, c = 0; for (let d = -3; d <= 3; d++) { const q = k + d; if (q >= 0 && q < n) { s += map[q]; c++; } } return s / c; });
    for (let k = 1; k < n; k++) sm[k] = Math.max(sm[k], sm[k - 1]);
    sm[0] = 0; sm[n - 1] = m - 1; return sm;
  }

  // ----- the take played along that way, its pitch kept (overlapping pieces, each fitted to the last) -----
  function stretch(chs, sr, srcAt, outLen) {
    const H = Math.round(sr * .01), W = H * 2, tol = Math.round(sr * .006), win = Float64Array.from({ length: W }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / W));
    const n = chs[0].length, mono = new Float64Array(n); for (const x of chs) for (let i = 0; i < n; i++) mono[i] += x[i] / chs.length;
    const out = chs.map(() => new Float64Array(outLen + W)), norm = new Float64Array(outLen + W);
    let prev = -1;
    for (let o = 0; o < outLen; o += H) {
      const want = Math.round(srcAt(o / sr) * sr) - H; let best = want;
      if (prev >= 0) {
        // where the piece follows on best from the last one: the last piece's natural continuation
        const nat = prev + H; let bc = -Infinity;
        for (let d = -tol; d <= tol; d += 2) { const s = want + d; let c = 0; for (let i = 0; i < W; i += 4) { const a = mono[s + i] || 0, b = mono[nat + i] || 0; c += a * b; } if (c > bc) { bc = c; best = s; } }
      }
      for (let c = 0; c < chs.length; c++) { const x = chs[c], y = out[c]; for (let i = 0; i < W; i++) { const s = best + i; y[o + i] += (s >= 0 && s < n ? x[s] : 0) * win[i]; } }
      for (let i = 0; i < W; i++) norm[o + i] += win[i];
      prev = best;
    }
    return out.map(y => { const z = new Float32Array(outLen); for (let i = 0; i < outLen; i++) z[i] = norm[i + H] > 1e-3 ? y[i + H] / norm[i + H] : 0; return z; });
  }

  // ----- the clips -----
  // a clip's sound as it plays on the timeline: [buffer, where in it, how long, where it starts on the timeline]
  async function soundOf(what) {
    if (what.kind === 'audio') { const c = what.c, b = await soundOfClip(c); return { buf: b, from: c.in, dur: c.len, at: c.start, name: S.sounds?.[c.sound]?.name || 'the clip' }; }
    const L = what.L; if (Math.abs((+L.p.speed || 100) - 100) > .01 || L.keys.speed?.length || L.p.reverse) throw new Error(`${L.name} plays at another speed: line up with a clip at its own speed`);
    const b = await clipSound(L.p.asset, false); if (!b) throw new Error(`${L.name} has no sound`);
    return { buf: b, from: srcTime(L, lin(L)), dur: lout(L) - lin(L), at: lin(L), name: L.name };
  }
  const find = id => { for (const [T, c] of allClips()) if (String(c.id) === String(id)) return { kind: 'audio', T, c }; const L = S.layers.find(x => x.type === 'video' && (String(x.id) === String(id) || x.name === id)); return L ? { kind: 'video', L } : null; };
  // clips that could be the original for a take: other clips with sound that meet it on the timeline, nearest first
  function guidesFor(c) {
    const out = [], a = c.start, b = c.start + c.len, near = (s, e) => Math.max(0, Math.max(s, a) - Math.min(e, b));
    for (const [T, x] of allClips()) if (x !== c && x.start < b + 2 && x.start + x.len > a - 2) out.push({ id: x.id, label: `${S.sounds?.[x.sound]?.name || 'A clip'} on ${T.name}`, gap: near(x.start, x.start + x.len) });
    for (const L of S.layers) if (L.type === 'video' && !L.p.mute && lin(L) < b + 2 && lout(L) > a - 2) out.push({ id: L.id, label: `${L.name}'s own sound`, gap: near(lin(L), lout(L)) });
    return out.sort((p, q) => p.gap - q.gap);
  }
  async function lineUp(takeId, guideId) {
    const t = find(takeId), g = find(guideId);
    if (!t || t.kind !== 'audio') throw new Error('take: a clip on a sound track, the one recorded again');
    if (!g) throw new Error('guide: the original, a sound clip or a video clip with sound');
    if (g.kind === 'audio' && g.c === t.c) throw new Error('Pick another clip as the original');
    const G = await soundOf(g), K = await soundOf(t);
    if (G.dur > MOST || K.dur > MOST) throw new Error(`Line up works on lines up to ${MOST} seconds`);
    const ga = features(await monoAt(G.buf, G.from, G.dur)), ka = features(await monoAt(K.buf, K.from, K.dur));
    const map = path(ga, ka); if (!map) throw new Error('These two do not match well enough to line up');
    // the take, from where it starts, at its own rate, laid along the original's time
    const sr = K.buf.sampleRate, chs = []; const s0 = Math.round(K.from * sr), s1 = Math.min(K.buf.length, Math.round((K.from + K.dur) * sr));
    for (let ch = 0; ch < K.buf.numberOfChannels; ch++) chs.push(K.buf.getChannelData(ch).subarray(s0, s1));
    const fr = SR / HOP, at = u => { const f = u * fr, i = Math.max(0, Math.min(map.length - 1, Math.floor(f))), j = Math.min(map.length - 1, i + 1), w = f - i; return (map[i] * (1 - w) + map[j] * w) / fr; };
    const outLen = Math.round(G.dur * sr), y = stretch(chs, sr, at, outLen);
    const buf = new AudioBuffer({ length: outLen, numberOfChannels: y.length, sampleRate: sr }); y.forEach((z, i) => buf.copyToChannel(z, i));
    // how far each moment moved
    let most = 0; for (let i = 0; i < map.length; i++) most = Math.max(most, Math.abs(map[i] / fr - i / fr * (K.dur / G.dur)));
    const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(wavBlob(buf)); });
    const sid = newId('s'), name = (S.sounds?.[t.c.sound]?.name || 'Take').replace(/\.[^.]+$/, '') + ' (lined up)';
    commit(); (S.sounds ||= {})[sid] = { name, dur: outLen / sr }; SND[sid] = url;
    Object.assign(t.c, { sound: sid, in: 0, len: r3(outLen / sr), start: r3(G.at) }); delete t.c.fix; delete t.c.tune; delete t.c.derev; delete t.c.spec; delete t.c.vk;
    syncAudio(true); refresh();
    return { take: t.c.id, guide: guideId, starts: t.c.start, length: t.c.len, was_length: r3(K.dur), moved_most_ms: Math.round(most * 1000), original: G.name };
  }
  const clipItems = (T, c) => {
    const gs = guidesFor(c);
    return [{ label: 'Line up with', sub: gs.length ? gs.slice(0, 8).map(g => ({ label: g.label, act: async () => { status('Lining up…'); try { const r = await lineUp(c.id, g.id); status(`Lined up with ${r.original}: ${r.was_length}s to ${r.length}s, moved by up to ${r.moved_most_ms} ms`); } catch (e) { UI.alert('Line up', e.message); } } }))
      : [{ label: 'Put the original near it on another track first', disabled: true }] }];
  };
  // the sound clip menu: after the other repairs
  const items0 = soundClipItems;
  // eslint-disable-next-line no-global-assign
  soundClipItems = function (T, c) { const r = items0.call(this, T, c), at = r.findIndex(x => /^Split at the playhead/.test(x?.label || '')); r.splice(at < 0 ? r.length : at, 0, ...clipItems(T, c)); return r; };

  LIVE.ops.line_up = async a => {
    if (a?.take == null) throw new Error('take: the id of the sound clip recorded again');
    let guide = a.guide; if (guide == null) { const t = find(a.take); const gs = t?.kind === 'audio' ? guidesFor(t.c) : []; if (!gs.length) throw new Error('guide: the original clip (none meets the take on the timeline)'); guide = gs[0].id; }
    const r = await lineUp(a.take, guide); status(`Agent: lined up ${r.original}`); return { ok: true, ...r };
  };
  return { lineUp, guidesFor, features, path, stretch };
})();
