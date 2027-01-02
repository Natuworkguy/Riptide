// Frequencies: a sound clip drawn as a picture of its frequencies over time (low at the bottom, high at the top,
// brighter where it is louder), the way audio repair tools show it, so a noise that is hard to hear apart, a phone
// ringing, a whistle, a chair creak, a cough, shows as its own shape. Drag a box round it and Quiet it turns just those
// frequencies down for just that stretch, by 12, 24 or 48 dB, leaving the voice around it alone. Each box is a clip
// edit (c.spec: [{t0, t1, f0, f1, db}], seconds in the sound and Hz), kept with the clip, undone like any edit, heard
// while playing (once worked out) and in exports. A clip split in two keeps its boxes on both halves.
const Spectral = (() => {
  const N = 2048, HOP = 512, FMIN = 40, FMAX = 20000;
  const win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
  const BITS = Math.log2(N), rev = new Uint16Array(N); for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < BITS; b++) r |= ((i >> b) & 1) << (BITS - 1 - b); rev[i] = r; }
  const cs = new Float64Array(N / 2), sn = new Float64Array(N / 2); for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); }
  function fft(re, im, inv) {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) {
      const h = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < h; j++, k += step) {
        const c = cs[k], s = inv ? sn[k] : -sn[k], a = i + j, b = a + h, tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  // how much of a box's quieting reaches frequency F at time T (soft by a sixth of an octave and 20 ms at its edges)
  function reach(e, f, t) {
    const lf = Math.log2(Math.max(1, f)), a = Math.log2(Math.max(1, e.f0)), b = Math.log2(Math.max(1, e.f1)), sf = 1 / 6, st = .02;
    const kf = lf < a - sf || lf > b + sf ? 0 : lf < a ? (lf - (a - sf)) / sf : lf > b ? ((b + sf) - lf) / sf : 1;
    const kt = t < e.t0 - st || t > e.t1 + st ? 0 : t < e.t0 ? (t - (e.t0 - st)) / st : t > e.t1 ? ((e.t1 + st) - t) / st : 1;
    return Math.max(0, Math.min(1, kf)) * Math.max(0, Math.min(1, kt));
  }
  // the sound with its boxes quieted; only the stretches round each box are taken apart and put back, the rest is copied
  async function render(buf, edits) {
    const sr = buf.sampleRate, out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
    for (let ch = 0; ch < buf.numberOfChannels; ch++) out.copyToChannel(buf.getChannelData(ch), ch);
    // the stretches to work on, merged where they overlap
    const spans = edits.map(e => [Math.max(0, Math.floor((e.t0 - .05) * sr) - N), Math.min(buf.length, Math.ceil((e.t1 + .05) * sr) + N)]).sort((a, b) => a[0] - b[0]);
    const merged = []; for (const s of spans) { const l = merged.at(-1); if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else merged.push(s.slice()); }
    const re = new Float64Array(N), im = new Float64Array(N), gain = new Float64Array(N / 2 + 1); let work = 0;
    for (const [s0, s1] of merged) {
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const x = buf.getChannelData(ch), y = out.getChannelData(ch), acc = new Float64Array(s1 - s0 + N);
        for (let f0 = s0 - N + HOP; f0 < s1; f0 += HOP) {
          for (let j = 0; j < N; j++) { const i = f0 + j; re[j] = (i >= 0 && i < x.length ? x[i] : 0) * win[j]; im[j] = 0; }
          fft(re, im, false);
          const tc = (f0 + N / 2) / sr; gain.fill(1);
          for (const e of edits) { if (tc < e.t0 - .03 || tc > e.t1 + .03) continue; const g = Math.pow(10, -Math.abs(+e.db || 0) / 20);
            for (let k = 1; k <= N / 2; k++) { const r = reach(e, k * sr / N, tc); if (r > 0) gain[k] *= 1 - r * (1 - g); } }
          for (let k = 0; k <= N / 2; k++) { const g = gain[k]; re[k] *= g; im[k] *= g; if (k > 0 && k < N / 2) { re[N - k] *= g; im[N - k] *= g; } }
          fft(re, im, true);
          for (let j = 0; j < N; j++) { const i = f0 + j - s0; if (i >= 0 && i < acc.length) acc[i] += re[j] * win[j] / (N * 1.5); }
          if (++work % 400 === 0) await new Promise(r => setTimeout(r));
        }
        // only where every slice has added its part; the edges of the stretch stay as they were
        for (let i = N; i < s1 - s0 - N; i++) y[s0 + i] = acc[i];
      }
    }
    return out;
  }
  const sigOf = (c, raw = null) => audioSourceStamp(c.sound) + '|' + (raw ? audioBufferStamp(raw) : 'preview') + '|' + c.sound + '|' + JSON.stringify(c.fix || null) + '|' + JSON.stringify(c.spec || []);
  const DONE = new Map(), URLS = new Map();
  function bufferFor(c, raw) {
    const k = sigOf(c); if (!DONE.has(k)) { DONE.set(k, render(raw, c.spec)); if (DONE.size > 12) DONE.delete(DONE.keys().next().value); }
    return DONE.get(k);
  }
  // for the preview: a WAV of the quieted sound once it is worked out (null until then, so the clip plays as it is)
  function urlFor(c) {
    const k = sigOf(c);
    return cachedAudioPreview(URLS, k, c.sound, async current => {
      const raw = await soundOfClip(c); if (!current()) return null;
      return bufferFor(c, raw);
    });
  }
  function clearCache() { DONE.clear(); clearAudioPreviewURLs(URLS); }

  // ----- the picture -----
  const PAL = [[0, [8, 8, 14]], [.35, [52, 24, 104]], [.6, [180, 46, 100]], [.8, [248, 128, 50]], [1, [252, 236, 150]]];
  const colour = v => { for (let i = 1; i < PAL.length; i++) if (v <= PAL[i][0]) { const [a, ca] = PAL[i - 1], [b, cb] = PAL[i], k = (v - a) / (b - a); return ca.map((x, j) => x + (cb[j] - x) * k); } return PAL.at(-1)[1]; };
  const yOfF = (f, H) => H - (Math.log(f / FMIN) / Math.log(FMAX / FMIN)) * H;
  const fOfY = (y, H) => FMIN * Math.pow(FMAX / FMIN, (H - y) / H);
  async function picture(c, W, H) {
    const raw = await soundOfClip(c), sr = raw.sampleRate, a = Math.floor(c.in * sr), b = Math.min(raw.length, Math.ceil((c.in + c.len) * sr));
    const chs = Array.from({ length: raw.numberOfChannels }, (_, i) => raw.getChannelData(i)), re = new Float64Array(N), im = new Float64Array(N);
    const col = new Float32Array(W * H); let top = -Infinity;
    const rows = Array.from({ length: H }, (_, y) => { const f0 = fOfY(y + 1, H), f1 = fOfY(y, H); return [Math.max(1, Math.floor(f0 * N / sr)), Math.max(1, Math.ceil(f1 * N / sr))]; });
    for (let x = 0; x < W; x++) {
      const mid = a + (b - a) * (x + .5) / W, f0 = Math.round(mid - N / 2);
      for (let j = 0; j < N; j++) { const i = f0 + j; let v = 0; if (i >= 0 && i < raw.length) for (const ch of chs) v += ch[i]; re[j] = v / chs.length * win[j]; im[j] = 0; }
      fft(re, im, false);
      for (let y = 0; y < H; y++) { const [k0, k1] = rows[y]; let m = 0; for (let k = k0; k <= Math.min(N / 2, k1); k++) m = Math.max(m, re[k] * re[k] + im[k] * im[k]); const d = 10 * Math.log10(m + 1e-20); col[y * W + x] = d; if (d > top) top = d; }
      if (x % 60 === 59) await new Promise(r => setTimeout(r));
    }
    const img = new ImageData(W, H);
    for (let i = 0; i < W * H; i++) { const v = Math.max(0, Math.min(1, (col[i] - (top - 90)) / 90)), [r, g, bl] = colour(v); img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = bl; img.data[i * 4 + 3] = 255; }
    return img;
  }

  // ----- the window -----
  let open = null;
  async function show(T, c) {
    open?.close();
    const W = 900, H = 320, name = S.sounds?.[c.sound]?.name || 'audio';
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap specwrap';
    let pick = null, sel = -1, db = 24, img = null;
    wrap.innerHTML = `<div class="modal specmodal"><h3>Frequencies: ${esc(name)}</h3>
      <p class="formnote">Low sounds at the bottom, high at the top, brighter where it is louder. Drag a box round a noise, then Quiet it. Click a box to pick it.</p>
      <div class="specbox"><canvas class="spec" width="${W}" height="${H}"></canvas><canvas class="specover" width="${W}" height="${H}"></canvas><div class="specaxis"></div></div>
      <div class="specbar"><span class="specinfo">Working out the picture…</span>
        <div class="seg specdb">${[12, 24, 48].map(v => `<button data-db="${v}" class="${v === db ? 'on' : ''}">−${v} dB</button>`).join('')}</div>
        <button class="btn" data-quiet disabled>Quiet it</button><button class="btn" data-del disabled>Take the box off</button></div>
      <div class="mbtns"><button class="btn primary" data-close>Done</button></div></div>`;
    document.body.appendChild(wrap);
    const cv = wrap.querySelector('.spec'), ov = wrap.querySelector('.specover'), g = ov.getContext('2d'), info = wrap.querySelector('.specinfo');
    wrap.querySelector('.specaxis').innerHTML = [100, 500, 1000, 2000, 5000, 10000].map(f => `<span style="top:${(yOfF(f, H) / H * 100).toFixed(2)}%">${f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz'}</span>`).join('');
    const sx = s => (s - c.in) / c.len * W, xs = x => c.in + x / W * c.len;
    function paint() {
      g.clearRect(0, 0, W, H);
      (c.spec || []).forEach((e, i) => { const x0 = sx(e.t0), x1 = sx(e.t1), y0 = yOfF(e.f1, H), y1 = yOfF(e.f0, H);
        g.fillStyle = i === sel ? 'rgba(90,160,255,.28)' : 'rgba(0,0,0,.45)'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
        g.strokeStyle = i === sel ? '#5aa0ff' : 'rgba(255,255,255,.7)'; g.setLineDash([]); g.lineWidth = 1.5; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
        g.fillStyle = '#fff'; g.font = '11px Inter, system-ui'; g.fillText(`−${Math.abs(e.db)} dB`, x0 + 4, y0 + 13); });
      if (pick) { g.strokeStyle = '#fff'; g.setLineDash([4, 3]); g.lineWidth = 1.5; g.strokeRect(pick.x0, pick.y0, pick.x1 - pick.x0, pick.y1 - pick.y0); g.setLineDash([]); }
      wrap.querySelector('[data-quiet]').disabled = !pick || Math.abs(pick.x1 - pick.x0) < 3 || Math.abs(pick.y1 - pick.y0) < 3;
      wrap.querySelector('[data-del]').disabled = sel < 0;
      if (pick) { const t0 = xs(Math.min(pick.x0, pick.x1)) - c.in, t1 = xs(Math.max(pick.x0, pick.x1)) - c.in, f0 = fOfY(Math.max(pick.y0, pick.y1), H), f1 = fOfY(Math.min(pick.y0, pick.y1), H);
        info.textContent = `${t0.toFixed(2)} to ${t1.toFixed(2)} s into the clip, ${Math.round(f0)} to ${Math.round(f1)} Hz`; }
      else if (img) info.textContent = (c.spec || []).length ? `${c.spec.length} box${c.spec.length > 1 ? 'es' : ''} quieted` : 'Drag a box round a noise';
    }
    const pos = e => { const r = ov.getBoundingClientRect(); return [Math.max(0, Math.min(W, (e.clientX - r.left) / r.width * W)), Math.max(0, Math.min(H, (e.clientY - r.top) / r.height * H))]; };
    ov.addEventListener('pointerdown', e => {
      const [x, y] = pos(e); const hit = (c.spec || []).findIndex(s => x >= sx(s.t0) && x <= sx(s.t1) && y >= yOfF(s.f1, H) && y <= yOfF(s.f0, H));
      if (hit >= 0) { sel = hit; pick = null; paint(); return; }
      sel = -1; pick = { x0: x, y0: y, x1: x, y1: y }; ov.setPointerCapture(e.pointerId); paint();
    });
    ov.addEventListener('pointermove', e => { if (!pick || !ov.hasPointerCapture(e.pointerId)) return; const [x, y] = pos(e); pick.x1 = x; pick.y1 = y; paint(); });
    ov.addEventListener('pointerup', e => { if (ov.hasPointerCapture(e.pointerId)) ov.releasePointerCapture(e.pointerId); paint(); });
    const close = () => { wrap.remove(); removeEventListener('keydown', key, true); open = null; };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel >= 0) { e.stopPropagation(); e.preventDefault(); wrap.querySelector('[data-del]').click(); } };
    addEventListener('keydown', key, true);
    wrap.addEventListener('click', e => {
      if (e.target === wrap) return close();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.db) { db = +b.dataset.db; wrap.querySelectorAll('[data-db]').forEach(x => x.classList.toggle('on', x === b)); if (sel >= 0) { c.spec[sel].db = db; changed(); } }
      else if (b.dataset.quiet !== undefined && pick) {
        const e2 = { t0: xs(Math.min(pick.x0, pick.x1)), t1: xs(Math.max(pick.x0, pick.x1)), f0: Math.round(fOfY(Math.max(pick.y0, pick.y1), H)), f1: Math.round(fOfY(Math.min(pick.y0, pick.y1), H)), db };
        (c.spec ||= []).push(round(e2)); pick = null; sel = c.spec.length - 1; changed();
      }
      else if (b.dataset.del !== undefined && sel >= 0) { c.spec.splice(sel, 1); if (!c.spec.length) delete c.spec; sel = -1; changed(); }
      else if (b.dataset.close !== undefined) close();
    });
    function changed() { syncAudio(true); refresh(); paint(); }
    open = { close, paint, wrap };
    paint();
    try { img = await picture(c, W, H); if (wrap.isConnected) { cv.getContext('2d').putImageData(img, 0, 0); paint(); } } catch (err) { info.textContent = `Could not read the sound: ${err.message}`; }
    return open;
  }
  const r3 = v => Math.round(v * 1000) / 1000, round = e => ({ t0: r3(e.t0), t1: r3(e.t1), f0: Math.round(e.f0), f1: Math.round(e.f1), db: Math.abs(+e.db || 24) });

  // ----- agents -----
  Object.assign(LIVE.ops, {
    quiet_frequencies: async a => {
      const hit = allClips().find(([, c]) => c.id === a.clip) || (a.clip == null && selClip ? allClips().find(([, c]) => c.id === selClip) : null);
      if (!hit) throw new Error(`No sound clip ${JSON.stringify(a.clip)}. get_project lists each track's clips and their ids.`);
      const [, c] = hit;
      if (a.clear) { delete c.spec; syncAudio(true); refresh(); return { ok: true, message: `took every quieted box off the clip`, boxes: [] }; }
      const t0 = +a.start, t1 = +a.end, f0 = +a.low_hz, f1 = +a.high_hz, d = a.reduce_db == null ? 24 : +a.reduce_db;
      if (![t0, t1, f0, f1, d].every(Number.isFinite)) throw new Error('give start and end (seconds on the timeline), low_hz and high_hz, and reduce_db');
      if (t1 <= t0) throw new Error('end must be after start'); if (f0 < 20 || f1 > 22000 || f1 <= f0) throw new Error('low_hz and high_hz: 20 to 22000 Hz, high above low');
      if (d <= 0 || d > 80) throw new Error('reduce_db: 1 to 80');
      const a0 = Math.max(c.start, t0), a1 = Math.min(c.start + c.len, t1); if (a1 <= a0) throw new Error(`that stretch is not on the clip (it plays from ${r3(c.start)} to ${r3(c.start + c.len)} s)`);
      (c.spec ||= []).push(round({ t0: c.in + (a0 - c.start), t1: c.in + (a1 - c.start), f0, f1, db: d }));
      syncAudio(true); refresh(); open?.paint();
      return { ok: true, message: `quieted ${Math.round(f0)} to ${Math.round(f1)} Hz by ${d} dB from ${r3(a0)} to ${r3(a1)} s`, boxes: c.spec };
    },
  });
  return { clearCache, show, render, bufferFor, urlFor, picture, reach };
})();
