// ---------- Fit the music to length: a song cut or looped at its own seams ----------
// Fit the music to length (an audio clip selected, the palette; agents' fit_music) makes a song as long as the video
// without fading it out early or stopping it mid-bar: it finds the beats, hears what each beat sounds like (its notes,
// how loud and how bright), and looks for two moments a whole stretch apart that sound alike, before and after, so
// the song can jump from one to the other with nobody noticing. The intro and the ending are kept. Cutting jumps
// ahead; lengthening jumps back and plays a part again. The clip becomes pieces of the song that cross-fade in 40 ms.
const Remix = (() => {
  const XF = .04;
  // ----- a fast Fourier transform, in place, of N (a power of two) -----
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
          re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
    }
  }
  // ----- listening: the beats, and what each one sounds like -----
  const CACHE = new Map();
  async function analyse(sid) {
    if (CACHE.has(sid)) return CACHE.get(sid);
    const raw = await decodeSound(sid), SR0 = raw.sampleRate, k = Math.max(1, Math.round(SR0 / 11025)), SR = SR0 / k;
    const chs = [...Array(raw.numberOfChannels)].map((_, i) => raw.getChannelData(i)), n = Math.floor(raw.length / k), x = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (const c of chs) for (let j = 0; j < k; j++) s += c[i * k + j] || 0; x[i] = s / (chs.length * k); }
    const N = 1024, HOP = 256, frames = Math.max(1, Math.floor((n - N) / HOP) + 1), win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
    const bins = N / 2, pc = new Int8Array(bins).fill(-1);
    for (let b = 1; b < bins; b++) { const f = b * SR / N; if (f >= 55 && f <= 4000) pc[b] = ((Math.round(12 * Math.log2(f / 440)) % 12) + 12) % 12; }
    const onset = new Float32Array(frames), chroma = [], loud = new Float32Array(frames), bright = new Float32Array(frames);
    let prev = new Float32Array(bins);
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let f = 0; f < frames; f++) {
      for (let i = 0; i < N; i++) { re[i] = x[f * HOP + i] * win[i]; im[i] = 0; }
      fft(re, im);
      const mag = new Float32Array(bins), ch = new Float32Array(12); let flux = 0, e = 0, c = 0;
      for (let b = 1; b < bins; b++) { const m = Math.hypot(re[b], im[b]); mag[b] = m; const lm = Math.log1p(m), d = lm - Math.log1p(prev[b]); if (d > 0) flux += d; e += m * m; c += m * b; if (pc[b] >= 0) ch[pc[b]] += m; }
      onset[f] = flux; loud[f] = Math.log10(1e-9 + e); bright[f] = e ? c / Math.sqrt(e) / bins : 0; chroma.push(ch); prev = mag;
    }
    // a frame's time is the middle of what it hears
    const fps = SR / HOP, dur = raw.duration, off = N / 2 / SR;
    // the beat: the lag (60 to 180 a minute) at which the onsets repeat best, leaning a little towards 120
    const mean = onset.reduce((a, b) => a + b, 0) / frames, o = onset.map(v => Math.max(0, v - mean));
    let best = Math.round(fps * .5), bs = -Infinity;
    for (let lag = Math.round(fps * 60 / 180); lag <= Math.round(fps * 60 / 60); lag++) {
      let s = 0; for (let i = lag; i < frames; i++) s += o[i] * o[i - lag]; s /= (frames - lag);
      const bpm = 60 * fps / lag, w = Math.exp(-((Math.log2(bpm / 120)) ** 2) / 2); if (s * w > bs) { bs = s * w; best = lag; }
    }
    // the beat to a fiftieth of a frame, and where it falls: the period and offset whose beats land on the most onset
    // over the whole song (a period off by a little drifts off the beat in a minute)
    const oi = t => { const i = Math.floor(t), f = t - i; return i < 0 || i + 1 >= frames ? 0 : o[i] * (1 - f) + o[i + 1] * f; };
    let P = best, ph = 0, ps = -Infinity;
    for (let q = best - 1; q <= best + 1; q += .02) for (let p0 = 0; p0 < q; p0 += .25) {
      let s = 0; for (let t = p0; t < frames - 1; t += q) s += Math.max(oi(t - .5), oi(t), oi(t + .5)); if (s > ps) { ps = s; P = q; ph = p0; } }
    const beatS = P / fps, beats = []; for (let t = ph / fps + off; t < dur - 1e-3; t += beatS) beats.push(t);
    // each beat's sound: its notes (normalised), how loud, how bright
    const feat = beats.map((t, i) => {
      const a = Math.max(0, Math.round((t - off) * fps)), b = Math.min(frames, Math.round(((beats[i + 1] ?? dur) - off) * fps)), ch = new Float32Array(12); let l = 0, br = 0, m = 0;
      for (let f = a; f < Math.max(a + 1, b) && f < frames; f++) { for (let j = 0; j < 12; j++) ch[j] += chroma[f][j]; l += loud[f]; br += bright[f]; m++; }
      const nrm = Math.hypot(...ch) || 1; for (let j = 0; j < 12; j++) ch[j] /= nrm;
      return { ch, loud: m ? l / m : -9, bright: m ? br / m : 0, onset: m ? onset.slice(a, Math.max(a + 1, b)).reduce((p, q) => p + q, 0) / m : 0 };
    });
    const r = { beats, beatS, feat, dur, bpm: Math.round(600 / beatS) / 10, x, SR, SR0 };
    CACHE.set(sid, r); return r;
  }
  // how alike two beats sound, about 0 to 1
  function sim(A, B) {
    let c = 0; for (let j = 0; j < 12; j++) c += A.ch[j] * B.ch[j];
    return c - Math.min(1, Math.abs(A.loud - B.loud)) * .5 - Math.min(1, Math.abs(A.bright - B.bright) * 4) * .3;
  }
  // a jump from beat I to beat J: how alike the four beats before and after each are
  function seam(F, i, j) { let s = 0, n = 0; for (let k = -4; k < 4; k++) { const a = F[i + k], b = F[j + k]; if (!a || !b) continue; s += sim(a, b); n++; } return n ? s / n : -9; }
  // a jump's landing moved by up to 20 ms, to where the song lines up with the moment it leaves, sample for sample
  function snap(A, from, to) {
    const { x, SR } = A, w = Math.round(.06 * SR), r = Math.round(.02 * SR), a0 = Math.round(from * SR), b0 = Math.round(to * SR);
    let best = 0, bs = -Infinity;
    for (let d = -r; d <= r; d++) { let s = 0, ea = 0, eb = 0;
      for (let i = -w; i < w; i += 2) { const p = x[a0 + i] || 0, q = x[b0 + d + i] || 0; s += p * q; ea += p * p; eb += q * q; }
      const c = s / Math.sqrt((ea * eb) || 1); if (c > bs) { bs = c; best = d; } }
    return to + best / SR;
  }
  // ----- the plan: which stretches of the song to play, in order -----
  // from IN to OUT of the song; a jump distance as near NEED as the song allows (ahead to cut, back to lengthen)
  function plan(A, from, to, want) {
    const B = A.beats, F = A.feat, have = to - from, need = have - want, tol = Math.max(1.5, want * .08);
    if (Math.abs(need) <= Math.min(.25, tol)) return { parts: [[from, to]], jumps: [] };
    // beats far enough in to keep the intro, and far enough from the end to keep the ending
    const lo = B.findIndex(t => t >= from + 4 * A.beatS), hiB = B.findLastIndex?.(t => t <= to - 4 * A.beatS) ?? B.length - 5;
    const cands = [];
    for (let i = lo; i >= 0 && i <= hiB; i++) for (let j = lo; j <= hiB; j++) {
      if (j === i) continue; const d = B[j] - B[i]; if (need > 0 ? d <= 0 : d >= 0) continue;
      const bar = (Math.abs(j - i) % 4 === 0) ? .15 : 0;
      cands.push({ i, j, d, s: seam(F, i, j) + bar });
    }
    if (!cands.length) throw new Error(need > 0 ? 'the song is too short to cut that much and keep its start and end' : 'the song is too short to lengthen that way');
    // one jump if one fits the length well enough; otherwise two that together do
    const one = cands.filter(c => Math.abs(Math.abs(c.d) - Math.abs(need)) <= tol).sort((a, b) => b.s - a.s || Math.abs(Math.abs(a.d) - Math.abs(need)) - Math.abs(Math.abs(b.d) - Math.abs(need)))[0];
    let jumps;
    if (one && one.s > .55) jumps = [one];
    else {
      const top = cands.filter(c => c.s > .55).sort((a, b) => b.s - a.s).slice(0, 300); let bestPair = null, bp = -Infinity;
      for (let x = 0; x < top.length; x++) for (let y = x + 1; y < top.length; y++) {
        const p = top[x], q = top[y], [f, g] = B[p.i] < B[q.i] ? [p, q] : [q, p];
        // the second jump starts after the first one has landed
        if (B[g.i] <= Math.max(B[f.i], B[f.j]) + 4 * A.beatS) continue;
        const tot = f.d + g.d; if (Math.abs(Math.abs(tot) - Math.abs(need)) > tol || Math.sign(tot) !== Math.sign(need)) continue;
        const sc = Math.min(f.s, g.s); if (sc > bp) { bp = sc; bestPair = [f, g]; }
      }
      jumps = bestPair || (one ? [one] : [cands.sort((a, b) => Math.abs(Math.abs(a.d) - Math.abs(need)) - Math.abs(Math.abs(b.d) - Math.abs(need)) || b.s - a.s)[0]]);
    }
    const parts = []; let at = from;
    // on the song's own samples, so the pieces line up sample for sample
    const q = t => Math.round(t * A.SR0) / A.SR0;
    for (const J of jumps) { J.leave = q(B[J.i]); J.land = q(snap(A, B[J.i], B[J.j])); parts.push([at, J.leave]); at = J.land; }
    parts.push([at, to]);
    return { parts, jumps: jumps.map(J => ({ from: J.leave, to: J.land, alike: Math.round(J.s * 100) / 100 })) };
  }
  // ----- doing it to a clip -----
  async function fit(c, T, want) {
    const A = await analyse(c.sound), from = c.in, to = Math.min(A.dur, c.in + c.len);
    const P = plan(A, from, to, want), made = [];
    const idx = T.clips.indexOf(c), fi = c.fadeIn || 0, fo = c.fadeOut || 0; T.clips.splice(idx, 1);
    let start = c.start;
    P.parts.forEach(([a, b], k) => {
      const first = k === 0, last = k === P.parts.length - 1, pre = first ? 0 : XF / 2, post = last ? 0 : XF / 2;
      const p = { id: newId('c'), sound: c.sound, start: start - pre, in: Math.max(0, a - pre), len: (b - a) + pre + post, fadeIn: first ? fi : XF, fadeOut: last ? fo : XF };
      clampFades(p); T.clips.splice(idx + k, 0, p); made.push(p); start += b - a;
    });
    const total = P.parts.reduce((s, [a, b]) => s + b - a, 0);
    return { clips: made, length: Math.round(total * 100) / 100, asked: want, bpm: A.bpm, jumps: P.jumps };
  }
  async function run(want) {
    const [T, c] = findClip(selClip); if (!c) return status('Select a music clip on an audio track first');
    commit();
    try {
      const r = await fit(c, T, want); selClip = r.clips[r.clips.length - 1].id; syncAudio(true); refresh();
      status(`Fitted to ${fmtTime(r.length)} (asked ${fmtTime(r.asked)}) at ${r.bpm} beats a minute: ${r.jumps.length ? r.jumps.map(J => `${J.to > J.from ? 'on' : 'back'} from ${fmtTime(J.from)} to ${fmtTime(J.to)}`).join(', ') : 'it already fits'}`);
    } catch (e) { undoRedo(-1); status(e.message); }
  }
  COMMANDS.push({ group: 'Audio', label: 'Fit the music to length…', keys: [], run: () => {
    const [, c] = findClip(selClip); if (!c) return status('Select a music clip on an audio track first');
    const end = Math.max(...S.layers.filter(L => !L.hidden).map(L => lout(L)), 0) || S.dur;
    UI.prompt('How long should the music be, in seconds?', String(Math.round(Math.max(1, end - c.start) * 10) / 10), 'Fit').then(v => { const n = parseFloat(v); if (n > 0) run(n); });
  } });
  LIVE.ops.fit_music = async a => {
    const pick = () => { if (a?.clip) return findClip(a.clip); const T = a?.track ? tracks().find(t => t.id === a.track || t.name === a.track) : null;
      if (a?.track) return T ? [T, T.clips[0]] : [null, null];
      const s0 = selClip ? findClip(selClip) : [null, null]; if (s0[1]) return s0; for (const t of tracks()) if (t.clips.length) return [t, t.clips[0]]; return [null, null]; };
    const [T, c] = pick(); if (!c) throw new Error('No music clip: give clip (an id) or track (a name or id), or add a song first');
    const want = +a.seconds; if (!(want > 0)) throw new Error('give seconds, the length the music should be');
    commit(); const r = await fit(c, T, want); syncAudio(true); refresh();
    return { ok: true, message: `fitted to ${r.length} s (asked ${want}) with ${r.jumps.length} seamless jump${r.jumps.length === 1 ? '' : 's'}`, ...r, clips: r.clips.map(p => ({ id: p.id, start: p.start, in: p.in, len: p.len })) };
  };
  return { analyse, plan, fit, fft };
})();
