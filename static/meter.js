// ---------- the mix meter ----------
// Two bars in the bar along the bottom show how loud the mix is at the playhead, left and right, while it plays and
// while you scrub: green, then amber above −12 dB, red above −3 dB, with a mark that holds the loudest moment of the
// last second and a half. Beside them, the loudness of the last three seconds in LUFS, the way streaming sites
// measure it. It meters the mix as the export will write it (every track and clip with its levels, fades, ducking
// and clean-up, then the export's loudness and limiter), worked out again a moment after anything that changes the
// sound. Click it for the whole mix's loudness and peak, the export's loudness target, and where the limiter has to
// hold peaks down (where the mix would clip), with the mix's spectrum: how strong each part of the range is, from
// the deepest bass to the highest treble, over the whole mix and at the playhead. Agents use audio_levels.
const Meter = (() => {
  const BLOCK = .01, LONG = 180, MOST = 1200;    // 10 ms bars; past 3 minutes measured on a click (up to 20 minutes)
  let M = null, building = null, timer = 0, lastSig = '', drawn = '';
  const db = v => v > 1e-6 ? 20 * Math.log10(v) : -Infinity;
  const lu = m => m > 1e-10 ? -.691 + 10 * Math.log10(m) : -Infinity;
  const fmt = v => isFinite(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) : '−∞';
  const mmss = t => `${Math.floor(t / 60)}:${(Math.floor(t % 60 * 10) / 10).toFixed(1).padStart(4, '0')}`;

  // anything with sound: a clip on an audio track, or a video clip that is not muted
  const hasSound = () => tracks().some(T => T.clips.length) || S.layers.some(L => L.type === 'video' && !L.p.mute && !L.hidden);
  // what the mix depends on; a change to any of it means measuring again
  function sig() {
    const ls = S.layers.filter(L => L.type === 'video' || L.type === 'group').map(L => [L.id, L.type, L.p, L.keys, L.in, L.out, L.hidden, L.parent, L.afx, L.sur]);
    return JSON.stringify([S.dur, S.mix || null, S.audioTracks || [], S.buses || null, Object.keys(S.sounds || {}), ls]);
  }

  async function build(force) {
    const s = sig(), dur = S.dur;
    if (!hasSound()) { M = { sig: s, empty: true }; return; }
    if (dur > (force ? MOST : LONG)) { M = { sig: s, long: true, tooLong: dur > MOST }; return; }
    const buf = await mixBuffer(0, dur);
    if (!buf) { M = { sig: s, empty: true }; return; }
    const sr = buf.sampleRate, n = buf.length, chs = [...Array(buf.numberOfChannels)].map((_, c) => buf.getChannelData(c));
    // where the limiter will have to hold the mix down: past its ceiling after the export's loudness gain
    const raw = AudioFX.loudness(buf), target = S.mix?.loud;
    const gain = target != null && isFinite(target) && raw && isFinite(raw.lufs) ? Math.pow(10, Math.max(-30, Math.min(30, target - raw.lufs)) / 20) : 1;
    const ceil = Math.pow(10, -1.5 / 20), overs = [];
    const step = Math.round(sr * BLOCK);
    for (let i = 0; i < n; i += step) {
      let m = 0; for (const x of chs) for (let j = i, e = Math.min(n, i + step); j < e; j++) { const a = Math.abs(x[j]); if (a > m) m = a; }
      if (m * gain <= ceil * 1.0001) continue;
      const t = i / sr, by = db(m * gain / ceil), last = overs[overs.length - 1];
      if (last && t - last.to < .5) { last.to = t + BLOCK; last.over = Math.max(last.over, by); } else overs.push({ from: t, to: t + BLOCK, over: by });
    }
    AudioFX.master(buf);
    // the bars: the loudest sample in each 10 ms, per channel
    const nb = Math.ceil(n / step), peaks = chs.map(x => { const p = new Float32Array(nb); for (let b = 0; b < nb; b++) { let m = 0; for (let j = b * step, e = Math.min(n, j + step); j < e; j++) { const a = Math.abs(x[j]); if (a > m) m = a; } p[b] = m; } return p; });
    // loudness: K-weighted power in each 100 ms, the channels added, as the broadcast measure does
    const s100 = Math.round(sr * .1), n100 = Math.floor(n / s100), pw = new Float64Array(n100), [k1, k2] = AudioFX.kw(sr);
    for (const [ci, x] of chs.entries()) { const G = typeof Surround !== 'undefined' ? Surround.weight(buf, ci) : 1;
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0, w1 = 0, w2 = 0, acc = 0;
      for (let i = 0; i < n100 * s100; i++) {
        const v = x[i], y = k1[0] * v + k1[1] * x1 + k1[2] * x2 - k1[3] * y1 - k1[4] * y2; x2 = x1; x1 = v; y2 = y1; y1 = y;
        const w = y - 2 * u1 + u2 - k2[3] * w1 - k2[4] * w2; u2 = u1; u1 = y; w2 = w1; w1 = w;
        acc += w * w; if ((i + 1) % s100 === 0) { pw[(i + 1) / s100 - 1] += acc / s100 * G; acc = 0; }
      }
    }
    const whole = AudioFX.loudness(buf);
    // one channel of the mix kept for its spectrum (the channels together, as a listener hears them)
    // (six channels are folded into two first, as a listener with two speakers hears them)
    const two = typeof Surround !== 'undefined' ? Surround.downmix(chs) : chs, mono = new Float32Array(n); for (const x of two) for (let i = 0; i < n; i++) mono[i] += x[i] / two.length;
    M = { sig: s, dur, peaks, pw, overs, whole, gain: db(gain), target: target ?? null, channels: chs.length, mono, sr };
  }
  // measured again a moment after the sound changes (never while it plays)
  function check() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (building || playing) return check();
      const s = sig(); if (M && M.sig === s) return;
      if (!hasSound()) { M = { sig: s, empty: true }; paint(true); return; }
      building = build().catch(e => { console.warn('meter', e); M = { sig: s, empty: true, failed: e.message }; }).finally(() => { building = null; paint(true); if (sig() !== M?.sig) check(); });
    }, 700);
  }
  async function ready(force) {
    clearTimeout(timer); while (building) await building.catch(() => {});
    if (!M || M.sig !== sig() || (force && M.long && !M.tooLong)) { building = build(force).finally(() => { building = null; }); await building; paint(true); }
    return M;
  }

  // the levels at a moment: the loudest of the last 50 ms on each side, the loudest of the last 1.5 s, and loudness
  function at(t) {
    if (!M || !M.peaks) return null;
    const b = Math.floor(t / BLOCK), nb = M.peaks[0].length;
    const max = (p, a, z) => { let m = 0; for (let i = Math.max(0, a); i <= Math.min(nb - 1, z); i++) if (p[i] > m) m = p[i]; return m; };
    const now = M.peaks.map(p => db(max(p, b - 4, b))), hold = M.peaks.map(p => db(max(p, b - 150, b)));
    const k = Math.floor(t / .1), mean = (a, z) => { let s = 0, c = 0; for (let i = Math.max(0, a); i <= Math.min(M.pw.length - 1, z); i++) { s += M.pw[i]; c++; } return c ? s / c : 0; };
    const over = M.overs.some(o => o.to > t - 1.5 && o.from <= t);
    const loud = { momentary: lu(mean(k - 3, k)), short: lu(mean(k - 29, k)), limiter: over };
    // in surround the two bars are each side's loudest speaker, the centre counted on both
    if (now.length === 6) { const side = (v, a, b2) => Math.max(v[a], v[2], v[b2]);
      return { left: side(now, 0, 4), right: side(now, 1, 5), hold_left: side(hold, 0, 4), hold_right: side(hold, 1, 5), channels: Object.fromEntries(Surround.NAMES.map((n, i) => [n, now[i]])), ...loud }; }
    return { left: now[0], right: now[now.length - 1], hold_left: hold[0], hold_right: hold[hold.length - 1], ...loud };
  }

  // ----- the bars in the bottom bar -----
  const el = document.createElement('button');
  el.className = 'field ro meter'; el.id = 'meter'; el.hidden = true;
  el.innerHTML = '<em>Mix</em><canvas width="240" height="28"></canvas><b class="mlu">−∞</b>';
  el.title = 'How loud the mix is at the playhead, as the export will write it. Click for the whole mix';
  document.querySelector('#transport .spacer')?.after(el);
  const cv = el.querySelector('canvas'), out = el.querySelector('.mlu');
  const X = v => Math.max(0, Math.min(1, (v + 60) / 60));
  function paint(force) {
    const show = !!M && !M.empty && hasSound(); if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    const a = M.long ? null : at(time), key = a ? [a.left, a.right, a.hold_left, a.hold_right, a.short, a.limiter].map(v => typeof v === 'number' ? v.toFixed(1) : v).join() : 'x';
    if (!force && key === drawn) return; drawn = key;
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, bh = 10, gap = 4, y0 = (H - bh * 2 - gap) / 2;
    g.clearRect(0, 0, W, H);
    for (const [i, v, h] of [[0, a?.left, a?.hold_left], [1, a?.right, a?.hold_right]]) {
      const y = y0 + i * (bh + gap);
      g.fillStyle = '#2c2c2c'; g.fillRect(0, y, W, bh);
      if (a && isFinite(v)) {
        const w = X(v) * W, zone = (d, c) => { const x0 = X(d[0]) * W, x1 = Math.min(w, X(d[1]) * W); if (x1 > x0) { g.fillStyle = c; g.fillRect(x0, y, x1 - x0, bh); } };
        zone([-60, -12], '#4caf6a'); zone([-12, -3], '#e8b84a'); zone([-3, 0], '#e5534b');
      }
      if (a && isFinite(h)) { g.fillStyle = h > -3 ? '#e5534b' : '#e6e6e6'; g.fillRect(Math.min(W - 2, X(h) * W), y, 2, bh); }
    }
    // the −12 and −3 marks
    g.fillStyle = 'rgba(0,0,0,.55)'; for (const d of [-12, -3]) g.fillRect(Math.round(X(d) * W), y0, 1, bh * 2 + gap);
    out.textContent = M.long ? 'Measure' : a && isFinite(a.short) ? `${fmt(a.short)} LUFS` : '−∞';
    el.classList.toggle('hot', !!a?.limiter);
  }
  (function loop() { try { if (M && !M.empty) paint(); } catch (e) { console.warn(e); } requestAnimationFrame(loop); })();
  // measured again whenever the project changes
  // eslint-disable-next-line no-global-assign
  const refresh0 = refresh; refresh = function (...a) { const r = refresh0.apply(this, a); try { if (sig() !== lastSig) { lastSig = sig(); check(); } } catch (e) { console.warn(e); } return r; };

  // ----- the spectrum: a third of an octave at a time, from 25 Hz to 20 kHz -----
  // in dB against a full-scale tone, so a tone as loud as a file holds reads 0 in its band
  const BANDS = [25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000];
  const NF = 8192, HANN = (() => { const w = new Float64Array(NF); for (let i = 0; i < NF; i++) w[i] = .5 - .5 * Math.cos(2 * Math.PI * i / NF); return w; })(), W2 = HANN.reduce((a, v) => a + v * v, 0);
  function fft(re, im) { const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
  // the power in each band, averaged over windows starting at each of STARTS
  function bands(x, sr, starts) {
    const pw = new Float64Array(NF / 2 + 1); let used = 0; const re = new Float64Array(NF), im = new Float64Array(NF);
    for (const s0 of starts) { if (s0 < 0 || s0 + NF > x.length) continue; for (let i = 0; i < NF; i++) { re[i] = x[s0 + i] * HANN[i]; im[i] = 0; } fft(re, im);
      for (let k = 0; k <= NF / 2; k++) pw[k] += (re[k] * re[k] + im[k] * im[k]) * (k === 0 || k === NF / 2 ? 1 : 2); used++; }
    if (!used) return null; const ref = NF * W2 / 2 * used;
    return BANDS.map(fc => { const lo = fc / 2 ** (1 / 6), hi = Math.min(sr / 2, fc * 2 ** (1 / 6)); let p = 0;
      for (let k = Math.max(1, Math.ceil(lo * NF / sr)); k <= Math.floor(hi * NF / sr) && k <= NF / 2; k++) p += pw[k];
      return { hz: fc, db: hi <= lo || p <= 0 ? null : Math.max(-120, Math.round(10 * Math.log10(p / ref) * 10) / 10) }; });
  }
  function spectrum(t) {
    if (!M?.mono) return null; const x = M.mono, sr = M.sr;
    if (t == null) { const n = Math.min(240, Math.max(1, Math.floor((x.length - NF) / (NF / 2)))), hop = Math.max(1, Math.floor((x.length - NF) / n)); return bands(x, sr, Array.from({ length: n }, (_, i) => i * hop)); }
    const c = Math.round(t * sr); return bands(x, sr, [-1.5, -.5, .5].map(f => c + Math.round(f * NF / 2) - NF / 2).map(v => Math.max(0, Math.min(x.length - NF, v))));
  }
  function spectrumSVG(whole, here) {
    const W = 280, H = 110, x = i => 6 + i / (BANDS.length - 1) * (W - 12), y = d => 6 + Math.min(1, Math.max(0, -(d ?? -90) / 90)) * (H - 22);
    const line = (b, cls) => b ? `<polyline class="${cls}" points="${b.map((q, i) => `${x(i).toFixed(1)},${y(q.db).toFixed(1)}`).join(' ')}"/>` : '';
    const grid = [-24, -48, -72].map(d => `<line class="sg" x1="6" x2="${W - 6}" y1="${y(d)}" y2="${y(d)}"/><text class="st sl" x="8" y="${y(d) - 2}">${d} dB</text>`).join('');
    const ticks = [[2, '40'], [8, '160'], [16, '1k'], [22, '4k'], [27, '12k']].map(([i, l]) => `<text class="st" x="${x(i)}" y="${H - 4}">${l}</text>`).join('');
    return `<svg class="mspec" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${grid}${ticks}${line(whole, 'sw')}${line(here, 'sh')}</svg>`;
  }

  // ----- the details, on a click -----
  async function details() {
    if (!M || M.empty) return;
    if (M.long && !M.tooLong) { out.textContent = 'Measuring…'; try { await ready(true); } catch (e) { status('Could not measure the mix: ' + e.message); } if (M.long) return paint(true); }
    const w = M.whole, rows = M.long ? [['Too long to measure here', `Timelines up to ${MOST / 60} minutes are measured; the export still sets its loudness`]] : [
      ['Whole mix', w && isFinite(w.lufs) ? `${fmt(w.lufs)} LUFS` : 'silent'],
      ['Loudest 3 s', w && isFinite(w.short) ? `${fmt(w.short)} LUFS` : '−∞'],
      ['Peak', w && isFinite(w.peak) ? `${fmt(w.peak)} dB` : '−∞'],
      ['Export loudness', M.target == null ? 'Off: as mixed' : `${fmt(M.target)} LUFS (${M.gain >= 0 ? '+' : '−'}${Math.abs(M.gain).toFixed(1)} dB)`],
      ['Limiter', M.overs.length ? `holds peaks down at ${M.overs.slice(0, 4).map(o => mmss(o.from)).join(', ')}${M.overs.length > 4 ? ` and ${M.overs.length - 4} more` : ''}` : 'never needed'],
    ];
    const n = document.createElement('div'); n.className = 'meterpop';
    const spec = M.long ? '' : `<div class="mspecwrap"><div class="mspeclab"><span>Spectrum</span><span><i class="kw"></i>Whole mix <i class="kh"></i>At the playhead</span></div>${spectrumSVG(spectrum(null), spectrum(time))}</div>`;
    n.innerHTML = rows.map(([k, v]) => `<div class="mrow"><span>${k}</span><b>${v}</b></div>`).join('') + spec
      + (M.long ? '' : `<p class="note">The mix as the export will write it. ${M.overs.length ? 'Where the limiter works, the mix would clip: bring those parts down, or set a quieter export loudness.' : ''}</p>`)
      + `<div class="mbtns"><button class="btn" data-mloud>Export loudness…</button>${M.overs.length ? '<button class="btn" data-mgo>Go to the first</button>' : ''}</div>`;
    n.addEventListener('click', e => {
      if (e.target.closest('[data-mgo]')) { UI.close(); time = M.overs[0].from; refresh(true, false); status(`The limiter holds the mix down here, at ${mmss(time)}`); }
      else if (e.target.closest('[data-mloud]')) UI.menu(el, AudioFX.MIX.map(([v, l]) => ({ value: String(v), label: l })), String(S.mix?.loud ?? null), v => {
        commit(); if (v === 'null') delete S.mix; else S.mix = { ...(S.mix || {}), loud: +v }; refresh(); status(v === 'null' ? 'The export plays the mix as it is, limited so it never clips' : `The export brings the whole mix to ${fmt(+v)} LUFS`); });
    });
    UI.popover(el, n);
  }
  el.addEventListener('click', details);

  LIVE.ops.audio_levels = async a => {
    if (!hasSound()) return { ok: true, message: 'Nothing on the timeline makes a sound' };
    const m = await ready(true); if (m.long) throw new Error(`The timeline is longer than ${MOST / 60} minutes: levels are measured for timelines up to that`);
    const times = Array.isArray(a?.at) ? a.at : a?.at != null ? [a.at] : [];
    const r1 = v => isFinite(v) ? Math.round(v * 10) / 10 : null;
    return { ok: true, note: 'The mix as the export writes it (levels, fades, ducking, clean-up, then the export loudness and limiter). dB is the peak (0 is the most a file can hold), LUFS the loudness.',
      loudness_lufs: r1(m.whole?.lufs), loudest_3s_lufs: r1(m.whole?.short), peak_db: r1(m.whole?.peak), export_loudness: m.target, export_gain_db: r1(m.gain),
      limiter_holds_down: m.overs.slice(0, 20).map(o => ({ from: Math.round(o.from * 100) / 100, to: Math.round(o.to * 100) / 100, by_db: r1(o.over) })),
      ...(times.length ? { at: times.map(t => { const v = at(+t); return { time: +t, left_db: r1(v.left), right_db: r1(v.right), ...(v.channels ? { channels_db: Object.fromEntries(Object.entries(v.channels).map(([k, d]) => [k, r1(d)])) } : {}), loudness_3s_lufs: r1(v.short), ...(a?.spectrum ? { spectrum: spectrum(+t) } : {}) }; }) } : {}),
      ...(a?.spectrum ? { spectrum: spectrum(null), spectrum_note: 'Each third of an octave, in dB against a tone as loud as a file can hold (0)' } : {}) };
  };
  return { at, ready, check, paint, spectrum, get mix() { return M; } };
})();
