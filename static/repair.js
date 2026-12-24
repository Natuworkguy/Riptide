// Repair sound: a recording that went over the top (its loud peaks cut flat, a harsh crackle) or that clicks and pops
// (a vinyl transfer, a cable that crackled, a mouth click) put right. Right-click a sound clip, Repair sound: Fill in
// clipped peaks finds the stretches where the waveform was cut flat at its loudest and draws the peak back in from
// the sound either side of it, then brings the whole clip down just enough for the new peaks to fit; Take out clicks
// (a little, some, a lot) finds the short bursts the sound around them could not have made, from how each sample
// follows on from the ones before it, and fills each in from both sides. Both are clip edits (c.fix), heard once worked
// out, kept in exports, undone like any edit, and done before the clip's other repairs. Agents use repair_sound.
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

  // ----- the clip's sound repaired, worked out once -----
  const sigOf = c => c.sound + '|' + JSON.stringify(c.fix || null);
  const DONE = new Map(), URLS = new Map(), INFO = new Map();
  function bufferFor(c, raw) {
    const k = sigOf(c);
    if (!DONE.has(k)) { DONE.set(k, (async () => {
      const f = c.fix || {}, chs = []; for (let i = 0; i < raw.numberOfChannels; i++) chs.push(Float64Array.from(raw.getChannelData(i)));
      const dc = f.clip ? declip(chs) : { runs: 0, gain: 1 }, ck = +f.clicks > 0 ? declick(chs, raw.sampleRate, +f.clicks) : 0;
      const out = new AudioBuffer({ length: raw.length, numberOfChannels: raw.numberOfChannels, sampleRate: raw.sampleRate });
      chs.forEach((x, i) => out.copyToChannel(Float32Array.from(x), i)); INFO.set(k, { clipped: dc.runs, lowered_db: +(20 * Math.log10(dc.gain)).toFixed(1), clicks: ck }); return out; })());
      if (DONE.size > 8) DONE.delete(DONE.keys().next().value); }
    return DONE.get(k);
  }
  function urlFor(c) {
    const k = sigOf(c); if (URLS.has(k)) return URLS.get(k) || null;
    URLS.set(k, '');
    (async () => { const raw = await decodeSound(c.sound), b = await bufferFor(c, raw); URLS.set(k, URL.createObjectURL(wavBlob(b))); syncAudio(true); })().catch(() => URLS.delete(k));
    return null;
  }
  const on = c => !!(c?.fix && (c.fix.clip || +c.fix.clicks > 0));
  // what was found, once worked out
  async function report(c) { if (!on(c)) return { clipped: 0, lowered_db: 0, clicks: 0 }; await bufferFor(c, await decodeSound(c.sound)); return INFO.get(sigOf(c)); }
  async function set(c, change) {
    const f = { ...(c.fix || {}), ...change }; if (!f.clip) delete f.clip; if (!(+f.clicks > 0)) delete f.clicks;
    if (Object.keys(f).length) c.fix = f; else delete c.fix;
    commit(); syncAudio(true); refresh();
    if (!on(c)) { status('Sound left as it was recorded'); return { clipped: 0, lowered_db: 0, clicks: 0 }; }
    status('Repairing the sound…'); const r = await report(c);
    status([f.clip ? (r.clipped ? `Filled in ${r.clipped} clipped peaks${r.lowered_db < 0 ? `, the clip ${-r.lowered_db} dB quieter so they fit` : ''}` : 'No clipped peaks found') : null, +f.clicks > 0 ? (r.clicks ? `took out ${r.clicks} clicks` : 'no clicks found') : null].filter(Boolean).join('; '));
    return r;
  }
  const clipItems = (T, c) => [{ label: on(c) ? 'Repair sound (on)' : 'Repair sound', sub: [
    { label: 'Fill in clipped peaks', check: !!c.fix?.clip, act: () => set(c, { clip: !c.fix?.clip }).catch(e => UI.alert('Repair sound', e.message)) }, '-',
    ...[[40, 'Take out clicks: a little'], [70, 'Take out clicks: some'], [100, 'Take out clicks: a lot'], [0, 'Leave the clicks']].map(([v, l]) => ({ label: l, check: (+c.fix?.clicks || 0) === v, act: () => set(c, { clicks: v }).catch(e => UI.alert('Repair sound', e.message)) }))] }];

  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    repair_sound: async a => {
      let c = null;
      if (a.clip) c = findClip(a.clip)[1];
      else if (a.track != null) { const T = tracks().find(x => x.id === a.track || x.name === a.track); c = T?.clips[0] || null; }
      if (!c) throw new Error(`No sound clip ${JSON.stringify(a.clip ?? a.track)}`);
      const ch = {}; if (a.clipped != null) ch.clip = !!a.clipped;
      if (a.clicks != null) { const v = +a.clicks; if (!(v >= 0 && v <= 100)) throw new Error('clicks is 0 (leave them) to 100'); ch.clicks = Math.round(v); }
      if (!Object.keys(ch).length) throw new Error('say clipped (true or false) and/or clicks (0 to 100)');
      const r = await set(c, ch);
      return { ok: true, clip: c.id, filled_clipped_peaks: r.clipped, made_quieter_db: r.lowered_db, clicks_taken_out: r.clicks };
    },
  });
  return { bufferFor, urlFor, on, set, report, clipItems, declip, declick, fill, arOf };
})();
