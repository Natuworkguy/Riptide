// Repair sound: a recording that went over the top (its loud peaks cut flat, a harsh crackle) or that clicks and pops
// (a vinyl transfer, a cable that crackled, a mouth click) put right. Right-click a sound clip, Repair sound: Fill in
// clipped peaks finds the stretches where the waveform was cut flat at its loudest and draws the peak back in from
// the sound either side of it, then brings the whole clip down just enough for the new peaks to fit; Take out clicks
// (a little, some, a lot) finds the short bursts the sound around them could not have made, from how each sample
// follows on from the ones before it, and fills each in from both sides. Both are clip edits (c.fix), heard once worked
// out, kept in exports, undone like any edit, and done before the clip's other repairs. Even out a voice (gently,
// evenly, tightly) rides the level as a dialogue leveller does: each stretch of speech is brought up or down towards
// the voice's own usual level, at most 18 dB either way, the turns eased over half a second or more so it never pumps,
// the pauses between phrases kept near as quiet as they were rather than lifted with the speech, and the loudest
// peaks kept under full scale. Take out mic pops (a little, some, a lot) finds the thumps a p or a b blows into a
// microphone held close (a sudden burst of rumble under about 150 Hz, far stronger than the voice above it, gone in
// a tenth of a second) and takes the rumble out of just those moments, the voice's own body left everywhere else.
// Agents use repair_sound.
const Repair = (() => {
  // ----- the sound's own way of going on: a short linear prediction, from a stretch of it -----
  function arOf(x, a, b, p) {
    a = Math.max(0, a); b = Math.min(x.length, b); const n = b - a; if (n < p * 2) return null;
    const y = new Float64Array(n); for (let i = 0; i < n; i++) y[i] = x[a + i] * (.5 - .5 * Math.cos(2 * Math.PI * (i + .5) / n));
    const r = new Float64Array(p + 1); for (let k = 0; k <= p; k++) { let s = 0; for (let i = k; i < n; i++) s += y[i] * y[i - k]; r[k] = s; }
    if (!(r[0] > 1e-12)) return null; r[0] *= 1.0001;
    const A = new Float64Array(p + 1); A[0] = 1; let E = r[0];
    for (let i = 1; i <= p; i++) { let acc = r[i]; for (let j = 1; j < i; j++) acc += A[j] * r[i - j]; const k = -acc / E, T = A.slice();
      for (let j = 1; j < i; j++) A[j] = T[j] + k * T[i - j]; A[i] = k; E *= 1 - k * k; if (E <= 0) break; }
    return A;
  }
  // samples s..e-1 filled in: the sound before carried on forward, the sound after carried on backward, crossed over
  function fill(x, s, e, p = 24, lo = null) {
    const L = Math.max(4 * p, 384), len = e - s, F = arOf(x, s - L, s, p);
    const Bk = (() => { const n = Math.min(L, x.length - e); if (n < 2 * p) return null; const y = new Float64Array(n); for (let i = 0; i < n; i++) y[i] = x[e + n - 1 - i]; return arOf(y, 0, n, p); })();
    const fwd = new Float64Array(len), bwd = new Float64Array(len);
    if (F) { const v = new Float64Array(p + len); for (let j = 0; j < p; j++) v[j] = x[s - p + j] || 0;
      for (let n = 0; n < len; n++) { let s2 = 0; for (let j = 1; j <= p; j++) s2 -= F[j] * v[p + n - j]; v[p + n] = s2; fwd[n] = s2; } }
    if (Bk) { const v = new Float64Array(p + len); for (let j = 0; j < p; j++) v[j] = x[e + p - 1 - j] || 0;
      for (let n = 0; n < len; n++) { let s2 = 0; for (let j = 1; j <= p; j++) s2 -= Bk[j] * v[p + n - j]; v[p + n] = s2; bwd[len - 1 - n] = s2; } }
    for (let n = 0; n < len; n++) { const t = (n + 1) / (len + 1), f = F ? fwd[n] : null, b = Bk ? bwd[n] : null;
      let v = f != null && b != null ? f * (1 - t) + b * t : f ?? b ?? (x[s - 1] || 0) * (1 - t) + (x[e] || 0) * t;
      // a clipped peak goes back at least as far as it was cut, on its own side
      if (lo) { const sg = Math.sign(x[s + n]) || 1; v = sg * Math.min(lo.max, Math.max(lo.at, sg * v)); }
      x[s + n] = v; }
  }

  // ----- clipped peaks: stretches held at the loudest level, two or more samples long -----
  function declip(chs) {
    let P = 0; for (const x of chs) for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > P) P = v; }
    if (!(P > .05)) return { runs: 0, gain: 1 };
    const T = P * .995, runs = [];
    chs.forEach((x, ci) => { for (let i = 0; i < x.length;) { if (Math.abs(x[i]) < T) { i++; continue; } let j = i; const sg = Math.sign(x[i]); while (j < x.length && Math.abs(x[j]) >= T && Math.sign(x[j]) === sg) j++; if (j - i >= 2) runs.push([ci, i, j]); i = j; } });
    // too few to be clipping (a single loud peak), or so many that it is the sound itself (a square wave)
    const held = runs.reduce((s, r) => s + r[2] - r[1], 0), total = chs[0].length * chs.length;
    if (runs.length < 3 || held > total * .2) return { runs: 0, gain: 1 };
    for (const [ci, a, b] of runs) { const x = chs[ci]; if (a < 64 || b > x.length - 64) continue; fill(x, a, b, 16, { at: T, max: P * 4 }); }
    let peak = 0; for (const x of chs) for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > peak) peak = v; }
    const g = peak > .98 ? .98 / peak : 1; if (g < 1) for (const x of chs) for (let i = 0; i < x.length; i++) x[i] *= g;
    return { runs: runs.length, gain: g };
  }

  // ----- clicks: samples the sound before them could not have led to, far past the rest of the stretch -----
  const SENS = { 40: 13, 70: 9.5, 100: 7 };
  function declick(chs, sr, amount) {
    const k = SENS[amount] ?? (15.5 - amount * .085), B = 2048, p = 24, maxLen = Math.round(sr * .004); let n = 0;
    for (const x of chs) {
      const spans = [];
      for (let a = 0; a < x.length; a += B) { const b = Math.min(x.length, a + B), A = arOf(x, a - p, b + p, p); if (!A) continue;
        const e = new Float64Array(b - a); for (let i = a; i < b; i++) { let s = x[i]; for (let j = 1; j <= p; j++) s += A[j] * (x[i - j] || 0); e[i - a] = s; }
        const m = Float64Array.from(e, Math.abs).sort(), sd = (m[m.length >> 1] || 0) / .6745; if (!(sd > 1e-7)) continue;
        for (let i = 0; i < e.length; i++) if (Math.abs(e[i]) > k * sd) { const s = Math.max(0, a + i - 2), t = Math.min(x.length, a + i + 5), last = spans[spans.length - 1];
          if (last && s <= last[1] + 8) last[1] = Math.max(last[1], t); else spans.push([s, t]); } }
      // a long run is a sound of its own (a drum, a consonant), not a click
      for (const [s, t] of spans) if (t - s <= maxLen && s > 400 && t < x.length - 400) { fill(x, s, t, p); n++; }
    }
    return n;
  }

  // ----- a voice evened out: its level ridden towards its own usual level, as a dialogue leveller does -----
  // HOW: 1 gently (half of the way, slow), 2 evenly, 3 tightly (all of the way, quicker). Returns the spread of the
  // speech's level before and after (the loud and quiet stretches, dB apart)
  function even(chs, sr, how) {
    const n = chs[0].length, hop = Math.round(sr * .1), win = Math.round(sr * .4), nw = Math.max(1, Math.ceil(n / hop));
    // the level every 100 ms over 400 ms, with the low rumble (under about 100 Hz) left out
    const lv = new Float64Array(nw), m = new Float64Array(n), k = Math.exp(-2 * Math.PI * 100 / sr); let lp = 0;
    for (let i = 0; i < n; i++) { let v = 0; for (const x of chs) v += x[i]; v /= chs.length; lp = lp * k + v * (1 - k); m[i] = v - lp; }
    const sq = new Float64Array(n + 1); for (let i = 0; i < n; i++) sq[i + 1] = sq[i] + m[i] * m[i];
    for (let w = 0; w < nw; w++) { const c = w * hop + (hop >> 1), a = Math.max(0, c - (win >> 1)), b = Math.min(n, c + (win >> 1)); lv[w] = 10 * Math.log10((sq[b] - sq[a]) / Math.max(1, b - a) + 1e-12); }
    // speech: the stretches well above the quiet between words (the quietest tenth, plus 12 dB, and not under -55 dB)
    const sorted = [...lv].sort((x, y) => x - y), floor = sorted[Math.floor(nw * .1)], act = lv.map(v => v > Math.max(-55, floor + 12));
    const actv = [...lv].filter((_, i) => act[i]).sort((x, y) => x - y); if (actv.length < 3) return { before: 0, after: 0, changed: false };
    const target = actv[Math.floor(actv.length * .75)], share = how === 1 ? .55 : how === 3 ? 1 : .85, ease = how === 3 ? .35 : how === 1 ? .9 : .6;
    // the gain wanted at each speech stretch; held through the pauses at the gain round them
    const g = new Float64Array(nw); let last = null;
    for (let w = 0; w < nw; w++) if (act[w]) { g[w] = Math.max(-18, Math.min(18, (target - lv[w]) * share)); last = g[w]; } else g[w] = NaN;
    // (a pause is never lifted: it keeps the lower of the gains round it, and no more than as recorded)
    const hold = new Float64Array(nw).fill(Infinity);
    for (let w = 0, prev = null; w < nw; w++) { if (!isNaN(g[w])) { prev = w; continue; } let nx = w; while (nx < nw && isNaN(g[nx])) nx++;
      const a = prev != null ? g[prev] : nx < nw ? g[nx] : 0, b = nx < nw ? g[nx] : a; for (let q = w; q < nx; q++) { g[q] = prev == null ? b : nx >= nw ? a : Math.min(a, b); hold[q] = Math.min(g[q], 0); } w = nx - 1; }
    // eased over time so it never pumps (a smoothing over about EASE seconds each way)
    const r = Math.max(1, Math.round(ease / .1)), gs = new Float64Array(nw);
    for (let w = 0; w < nw; w++) { let acc = 0, ws = 0; for (let d = -r; d <= r; d++) { const q = w + d; if (q < 0 || q >= nw) continue; const wt = Math.exp(-d * d / (2 * (r / 2) ** 2)); acc += g[q] * wt; ws += wt; } gs[w] = acc / ws; }
    // into and out of a pause over about 200 ms, so the room between phrases stays as quiet as it was
    const q0 = gs.map((v, w) => Math.min(v, hold[w])); for (let w = 0; w < nw; w++) { let acc = 0, ws = 0; for (let d = -2; d <= 2; d++) { const q = w + d; if (q < 0 || q >= nw) continue; const wt = 3 - Math.abs(d); acc += q0[q] * wt; ws += wt; } gs[w] = Math.min(gs[w], acc / ws); }
    // applied sample by sample, the gain drawn smoothly between the 100 ms steps
    let peak = 0; for (const x of chs) for (let i = 0; i < n; i++) { const p = i / hop - .5, w0 = Math.max(0, Math.min(nw - 1, Math.floor(p))), w1 = Math.min(nw - 1, w0 + 1), f = Math.max(0, Math.min(1, p - w0));
      x[i] *= Math.pow(10, (gs[w0] * (1 - f) + gs[w1] * f) / 20); const a = Math.abs(x[i]); if (a > peak) peak = a; }
    // the loudest peaks kept under full scale: only the stretches that would go over are brought down, eased in and out
    if (peak > .98) for (const x of chs) { const env = new Float64Array(n); let e = 0; const rel = Math.exp(-1 / (sr * .08));
      for (let i = n - 1; i >= 0; i--) { e = Math.max(Math.abs(x[i]), e * rel); env[i] = e; } e = 0;
      for (let i = 0; i < n; i++) { e = Math.max(env[i], e * rel); if (e > .98) x[i] *= .98 / e; } }
    // how far apart the loud and quiet stretches of speech are, before and after (the middle 80% of them)
    const after = new Float64Array(nw); for (let w = 0; w < nw; w++) after[w] = lv[w] + gs[w];
    const spread = arr => { const v = [...arr].filter((_, i) => act[i]).sort((x, y) => x - y); return +(v[Math.floor(v.length * .9)] - v[Math.floor(v.length * .1)]).toFixed(1); };
    return { before: spread(lv), after: spread(after), changed: true, target: +target.toFixed(1) };
  }

  // a second-order low-pass (Butterworth) run forwards and then backwards, so it shifts nothing in time
  function lowpass(x, sr, hz) {
    const w = 2 * Math.PI * hz / sr, cs = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
    const b0 = (1 - cs) / 2 / a0, b1 = (1 - cs) / a0, b2 = b0, a1 = -2 * cs / a0, a2 = (1 - al) / a0, n = x.length, y = new Float64Array(n);
    const pass = (src, dst, back) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let k = 0; k < n; k++) { const i = back ? n - 1 - k : k, v = src[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; dst[i] = o; } };
    pass(x, y, false); const z = new Float64Array(n); pass(y, z, true); return z;
  }
  // Mic pops: in 5 ms steps, the rumble (under 150 Hz) against the voice (300 Hz to 3 kHz); a pop is where the rumble
  // jumps up within 10 ms to far above the voice and dies away within 150 ms. There only, the rumble is turned down,
  // eased in and out over 4 ms, so the rest of the sound is exactly as recorded.
  function depop(chs, sr, amount) {
    const n = chs[0].length, mono = new Float64Array(n); for (const x of chs) for (let i = 0; i < n; i++) mono[i] += x[i] / chs.length;
    const low = lowpass(mono, sr, 150), mid0 = lowpass(mono, sr, 3000), midLow = lowpass(mid0, sr, 300), hop = Math.max(1, Math.round(sr * .005)), nf = Math.ceil(n / hop);
    const L = new Float64Array(nf), M = new Float64Array(nf);
    for (let f = 0; f < nf; f++) { let a = 0, b = 0; const s0 = f * hop, s1 = Math.min(n, s0 + hop); for (let i = s0; i < s1; i++) { a += low[i] * low[i]; const m = mid0[i] - midLow[i]; b += m * m; }
      L[f] = Math.sqrt(a / Math.max(1, s1 - s0)); M[f] = Math.sqrt(b / Math.max(1, s1 - s0)); }
    // how far above the voice the rumble must be, and how far it is turned down
    const ratio = amount >= 100 ? 1.2 : amount >= 70 ? 1.6 : 2.2, cut = Math.pow(10, -(amount >= 100 ? 24 : amount >= 70 ? 18 : 12) / 20);
    const gain = new Float64Array(n).fill(1), runs = []; let f = 2;
    while (f < nf) {
      const rise = L[f] > 4 * Math.max(L[f - 2], 1e-6), strong = L[f] > .02 && L[f] > ratio * Math.max(M[f], M[f - 1] || 0, 1e-6);
      if (!(rise && strong)) { f++; continue; }
      // to its peak and on until it has died away (a tenth of its peak, or back down to the voice), at most 150 ms
      let pk = f, e = f; const most = f + Math.round(.15 / .005);
      while (e + 1 < nf && e < most && (e < pk + 2 || (L[e + 1] >= L[pk] / 10 && L[e + 1] > M[e + 1]))) { e++; if (L[e] > L[pk]) pk = e; }
      if (e - f > 1 && e < most) { runs.push([f * hop, Math.min(n, (e + 3) * hop)]); f = e + 1; } else f++;
    }
    const ease = Math.round(sr * .004);
    for (const [a, b] of runs) for (let i = Math.max(0, a - ease); i < Math.min(n, b + ease); i++) {
      const t = i < a ? (i - (a - ease)) / ease : i >= b ? 1 - (i - b) / ease : 1, w = .5 - .5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t)));
      gain[i] = Math.min(gain[i], 1 - (1 - cut) * w); }
    if (runs.length) for (const x of chs) { const lo = lowpass(x, sr, 150); for (let i = 0; i < n; i++) if (gain[i] < 1) x[i] -= lo[i] * (1 - gain[i]); }
    return runs.length;
  }

  // ----- punch and tail (a transient shaper): each hit's start made harder or softer, and what rings on after it
  // longer or shorter, by how fast a quick and a slow follower of the level part; ATTACK and SUSTAIN are -100 to 100 -----
  function shape(chs, sr, attack, sustain) {
    const n = chs[0].length, lev = new Float64Array(n); for (const x of chs) for (let i = 0; i < n; i++) lev[i] = Math.max(lev[i], Math.abs(x[i]));
    const co = ms => Math.exp(-1 / (ms / 1000 * sr)), follow = (up, down) => { const a = co(up), b = co(down), e = new Float64Array(n); let v = 0; for (let i = 0; i < n; i++) { const x = lev[i]; v = x > v ? a * v + (1 - a) * x : b * v + (1 - b) * x; e[i] = v; } return e; };
    const fa = follow(.3, 40), sa = follow(20, 40), fs = follow(.3, 25), ss = follow(.3, 250), ka = attack / 100 * .7, ks = sustain / 100 * 1.2, floor = 1e-4, g = new Float64Array(n), sm = co(1);
    // at most 12 dB up or 24 down, eased over a millisecond so no click comes of it
    let v = 1; for (let i = 0; i < n; i++) { const ra = (fa[i] + floor) / (sa[i] + floor), rs = (ss[i] + floor) / (fs[i] + floor), t = Math.max(.063, Math.min(4, ra ** ka * rs ** ks)); v = sm * v + (1 - sm) * t; g[i] = v; }
    let p0 = 0; for (const x of chs) for (let i = 0; i < n; i++) { x[i] *= g[i]; p0 = Math.max(p0, Math.abs(x[i])); }
    // room made for the harder hits by bringing the whole clip down, up to 6 dB; past that, a hit louder than full
    // scale is held under it there alone (a limiter looking 1.5 ms ahead, letting go over 40 ms)
    const kg = Math.max(.5, Math.min(1, .98 / (p0 || 1))); if (kg < 1) for (const x of chs) for (let i = 0; i < n; i++) x[i] *= kg;
    const need = new Float64Array(n).fill(1); for (const x of chs) for (let i = 0; i < n; i++) { const m = Math.abs(x[i]); if (m > .98) need[i] = Math.min(need[i], .98 / m); }
    const ahead = Math.max(1, Math.round(.0015 * sr)), rel = co(40), lim = new Float64Array(n); let held = 1, cut = 0;
    const q = []; for (let i = n - 1; i >= 0; i--) { while (q.length && need[q[q.length - 1]] >= need[i]) q.pop(); q.push(i); while (q[0] > i + ahead) q.shift(); lim[i] = need[q[0]]; }
    for (let i = 0; i < n; i++) { held = lim[i] < held ? lim[i] : rel * held + (1 - rel) * Math.min(1, lim[i]); if (held < 1) { cut = Math.max(cut, -20 * Math.log10(held)); for (const x of chs) x[i] *= held; } }
    let pk = 0; for (const x of chs) for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(x[i])); if (pk > .995) for (const x of chs) for (let i = 0; i < n; i++) x[i] *= .995 / pk;
    return { lowered_db: +(20 * Math.log10(kg)).toFixed(1), limited_db: -(+cut.toFixed(1)) };
  }

  // ----- the clip's sound repaired, worked out once -----
  const sigOf = (c, raw = null) => audioSourceStamp(c.sound) + '|' + (raw ? audioBufferStamp(raw) : 'preview') + '|' + c.sound + '|' + JSON.stringify(c.fix || null);
  const DONE = new Map(), URLS = new Map(), INFO = new Map();
  function bufferFor(c, raw) {
    const k = sigOf(c, raw);
    if (!DONE.has(k)) { DONE.set(k, (async () => {
      const f = c.fix || {}, chs = []; for (let i = 0; i < raw.numberOfChannels; i++) chs.push(Float64Array.from(raw.getChannelData(i)));
      const dc = f.clip ? declip(chs) : { runs: 0, gain: 1 }, ck = +f.clicks > 0 ? declick(chs, raw.sampleRate, +f.clicks) : 0, pp = +f.pops > 0 ? depop(chs, raw.sampleRate, +f.pops) : 0, ev = +f.even > 0 ? even(chs, raw.sampleRate, +f.even) : null;
      const sh = +f.attack || +f.sustain ? shape(chs, raw.sampleRate, +f.attack || 0, +f.sustain || 0) : null;
      const out = new AudioBuffer({ length: raw.length, numberOfChannels: raw.numberOfChannels, sampleRate: raw.sampleRate });
      chs.forEach((x, i) => out.copyToChannel(Float32Array.from(x), i)); INFO.set(k, { clipped: dc.runs, lowered_db: +(20 * Math.log10(dc.gain)).toFixed(1), clicks: ck, pops: pp, ...(ev ? { spread_before_db: ev.before, spread_after_db: ev.after } : {}), ...(sh ? { shaped_lowered_db: sh.lowered_db, shaped_limited_db: sh.limited_db } : {}) }); return out; })());
      if (DONE.size > 8) DONE.delete(DONE.keys().next().value); }
    return DONE.get(k);
  }
  function urlFor(c) {
    const k = sigOf(c);
    return cachedAudioPreview(URLS, k, c.sound, async current => {
      const raw = await decodeSound(c.sound); if (!current()) return null;
      return bufferFor(c, raw);
    });
  }
  function clearCache() { DONE.clear(); clearAudioPreviewURLs(URLS); INFO.clear(); }
  const on = c => !!(c?.fix && (c.fix.clip || +c.fix.clicks > 0 || +c.fix.pops > 0 || +c.fix.even > 0 || +c.fix.attack || +c.fix.sustain));
  // what was found, once worked out
  async function report(c) { if (!on(c)) return { clipped: 0, lowered_db: 0, clicks: 0 }; const raw = await decodeSound(c.sound); await bufferFor(c, raw); return INFO.get(sigOf(c, raw)); }
  async function set(c, change) {
    const f = { ...(c.fix || {}), ...change }; if (!f.clip) delete f.clip; if (!(+f.clicks > 0)) delete f.clicks; if (!(+f.pops > 0)) delete f.pops; if (!(+f.even > 0)) delete f.even; if (!+f.attack) delete f.attack; if (!+f.sustain) delete f.sustain;
    if (Object.keys(f).length) c.fix = f; else delete c.fix;
    commit(); syncAudio(true); refresh();
    if (!on(c)) { status('Sound left as it was recorded'); return { clipped: 0, lowered_db: 0, clicks: 0 }; }
    status('Repairing the sound…'); const r = await report(c);
    status([f.clip ? (r.clipped ? `Filled in ${r.clipped} clipped peaks${r.lowered_db < 0 ? `, the clip ${-r.lowered_db} dB quieter so they fit` : ''}` : 'No clipped peaks found') : null, +f.clicks > 0 ? (r.clicks ? `took out ${r.clicks} clicks` : 'no clicks found') : null, +f.pops > 0 ? (r.pops ? `took the rumble out of ${r.pops} mic pop${r.pops === 1 ? '' : 's'}` : 'no mic pops found') : null, +f.even > 0 ? (r.spread_before_db != null ? `the voice evened out: its loud and quiet stretches ${r.spread_before_db} dB apart before, ${r.spread_after_db} dB now` : 'too little speech to even out') : null].filter(Boolean).join('; '));
    return r;
  }
  const clipItems = (T, c) => [{ label: on(c) ? 'Repair sound (on)' : 'Repair sound', sub: [
    { label: 'Fill in clipped peaks', check: !!c.fix?.clip, act: () => set(c, { clip: !c.fix?.clip }).catch(e => UI.alert('Repair sound', e.message)) }, '-',
    ...[[40, 'Take out clicks: a little'], [70, 'Take out clicks: some'], [100, 'Take out clicks: a lot'], [0, 'Leave the clicks']].map(([v, l]) => ({ label: l, check: (+c.fix?.clicks || 0) === v, act: () => set(c, { clicks: v }).catch(e => UI.alert('Repair sound', e.message)) })), '-',
    ...[[40, 'Take out mic pops: a little'], [70, 'Take out mic pops: some'], [100, 'Take out mic pops: a lot'], [0, 'Leave the mic pops']].map(([v, l]) => ({ label: l, check: (+c.fix?.pops || 0) === v, act: () => set(c, { pops: v }).catch(e => UI.alert('Repair sound', e.message)) })), '-',
    ...[[1, 'Even out a voice: gently'], [2, 'Even out a voice: evenly'], [3, 'Even out a voice: tightly'], [0, 'Leave its level as it is']].map(([v, l]) => ({ label: l, check: (+c.fix?.even || 0) === v, act: () => set(c, { even: v }).catch(e => UI.alert('Repair sound', e.message)) }))] }];

  // Punch and tail: one window with the two amounts
  async function openShape(c) {
    const v = await UI.prompt('Punch and tail: how much harder or softer each hit starts, and how much longer or shorter it rings on, each -100 to 100 (0 0 leaves it)', `${+c.fix?.attack || 0} ${+c.fix?.sustain || 0}`, 'Use it'); if (v == null) return;
    const [a, s2] = String(v).split(/[^0-9.-]+/).filter(Boolean).map(Number); if (![a, s2].every(x => Number.isFinite(x) && x >= -100 && x <= 100)) return status('Give two numbers from -100 to 100, like 50 -30');
    await set(c, { attack: Math.round(a), sustain: Math.round(s2) }); status(a || s2 ? `Hits ${a > 0 ? 'punchier' : a < 0 ? 'softer' : 'as they were'} at the start, ${s2 > 0 ? 'ringing on longer' : s2 < 0 ? 'cut shorter' : 'tails as they were'}` : 'Hits left as they were');
  }
  (window.CLIP_MENU ||= []).push((T, c) => [{ label: (+c.fix?.attack || +c.fix?.sustain) ? 'Punch and tail (on)…' : 'Punch and tail…', act: () => openShape(c).catch(e => UI.alert('Punch and tail', e.message)) }]);

  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    punch_and_tail: async a => {
      const [, c] = findClip(a?.clip); if (!c) throw new Error(`No sound clip ${JSON.stringify(a?.clip)}`);
      const ch = {}; for (const k of ['attack', 'sustain']) if (a[k] != null) { const v = +a[k]; if (!(v >= -100 && v <= 100)) throw new Error(`${k} is -100 to 100`); ch[k] = Math.round(v); }
      if (!Object.keys(ch).length) throw new Error('say attack and/or sustain, each -100 (softer, shorter) to 100 (punchier, longer)');
      const r = await set(c, ch); return { ok: true, clip: c.id, attack: +c.fix?.attack || 0, sustain: +c.fix?.sustain || 0, made_quieter_db: r?.shaped_lowered_db || 0, peaks_held_db: r?.shaped_limited_db || 0 };
    },
    repair_sound: async a => {
      let c = null;
      if (a.clip) c = findClip(a.clip)[1];
      else if (a.track != null) { const T = tracks().find(x => x.id === a.track || x.name === a.track); c = T?.clips[0] || null; }
      if (!c) throw new Error(`No sound clip ${JSON.stringify(a.clip ?? a.track)}`);
      const ch = {}; if (a.clipped != null) ch.clip = !!a.clipped;
      if (a.clicks != null) { const v = +a.clicks; if (!(v >= 0 && v <= 100)) throw new Error('clicks is 0 (leave them) to 100'); ch.clicks = Math.round(v); }
      if (a.pops != null) { const v = +a.pops; if (!(v >= 0 && v <= 100)) throw new Error('pops is 0 (leave them) to 100'); ch.pops = Math.round(v); }
      if (a.even != null) { const v = { off: 0, none: 0, gently: 1, gentle: 1, evenly: 2, even: 2, tightly: 3, tight: 3 }[String(a.even).toLowerCase()] ?? (a.even === false ? 0 : a.even === true ? 2 : +a.even);
        if (![0, 1, 2, 3].includes(v)) throw new Error('even is off, gently, evenly or tightly'); ch.even = v; }
      if (!Object.keys(ch).length) throw new Error('say clipped (true or false), clicks (0 to 100), pops (0 to 100) and/or even (off, gently, evenly, tightly)');
      const r = await set(c, ch);
      return { ok: true, clip: c.id, filled_clipped_peaks: r.clipped, made_quieter_db: r.lowered_db, clicks_taken_out: r.clicks, mic_pops_taken_out: r.pops || 0, ...(r.spread_before_db != null ? { voice_spread_before_db: r.spread_before_db, voice_spread_after_db: r.spread_after_db } : {}) };
    },
  });
  return { clearCache, bufferFor, urlFor, on, set, report, clipItems, declip, declick, fill, arOf, even, depop, lowpass, shape };
})();
