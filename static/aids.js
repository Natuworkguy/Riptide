// Exposure aids on the canvas, as a camera's monitor or a grading suite shows them: Zebras stripe whatever is brighter
// than a level (95% unless set, where highlights start to clip), so it shows at a glance what has lost its detail;
// False colour paints the whole frame by how bright each part is, from purple for crushed blacks through blue, grey
// and green to yellow and red for clipped whites, with skin's usual band in pink, so exposure can be judged without
// trusting the screen; Focus peaking outlines the sharpest edges in colour, to see what is in focus. View > Exposure
// aids, or the bar at the canvas's top left, which picks the aid, sets the zebras' level or the peaking's
// sensitivity, and shows false colour's key. They are only a way of looking: exports never show them. Agents use
// exposure_check, which reads the frame and says how much of it is clipped, crushed, and where the middle lies.
const Aids = (() => {
  let st = null, bar = null;   // { kind: 'zebra' | 'false' | 'peak', level, sense }
  // false colour's bands: [up to %, colour, name]
  const BANDS = [[2, [96, 32, 160], 'Crushed black'], [10, [40, 60, 200], 'Near black'], [20, [40, 140, 210], 'Deep shadow'], [38, [70, 70, 70], 'Shadow'],
    [48, [30, 160, 80], 'Middle grey'], [55, [128, 128, 128], 'Lower mids'], [65, [235, 140, 170], 'Skin'], [80, [175, 175, 175], 'Upper mids'],
    [93, [230, 210, 60], 'Bright'], [97, [245, 140, 40], 'Near white'], [101, [225, 30, 30], 'Clipped']];
  const LUT = new Uint8Array(256 * 3);
  for (let v = 0; v < 256; v++) { const p = v / 255 * 100, b = BANDS.find(x => p < x[0]) || BANDS.at(-1); LUT.set(b[1], v * 3); }
  const luma = (d, i) => .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];

  function draw(c) {
    if (!st) return; const W = c.canvas.width, H = c.canvas.height; if (!W || !H) return;
    const img = c.getImageData(0, 0, W, H), d = img.data;
    if (st.kind === 'false') { for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, Math.round(luma(d, i)))) * 3; d[i] = LUT[v]; d[i + 1] = LUT[v + 1]; d[i + 2] = LUT[v + 2]; } }
    else if (st.kind === 'zebra') {
      // stripes 8 pixels apart at 45°, the same on screen whatever the canvas's scale
      const lv = st.level / 100 * 255, k = Math.max(1, Math.round(W / (cv.getBoundingClientRect().width || W))), per = 8 * k;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (luma(d, i) < lv) continue;
        const on = ((x + y) % per) < per / 2; d[i] = d[i + 1] = d[i + 2] = on ? 0 : 255; }
    } else if (st.kind === 'peak') {
      // the change across each pixel (Sobel on brightness), the strongest edges marked
      const Y = new Float32Array(W * H); for (let i = 0, j = 0; j < Y.length; i += 4, j++) Y[j] = luma(d, i);
      const lim = 30 + (100 - st.sense) * 2.2, lim2 = lim * lim, [r, g, b] = st.colour === 'white' ? [255, 255, 255] : st.colour === 'blue' ? [40, 120, 255] : [255, 40, 40];
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const q = y * W + x;
        const gx = Y[q - W + 1] + 2 * Y[q + 1] + Y[q + W + 1] - Y[q - W - 1] - 2 * Y[q - 1] - Y[q + W - 1], gy = Y[q + W - 1] + 2 * Y[q + W] + Y[q + W + 1] - Y[q - W - 1] - 2 * Y[q - W] - Y[q - W + 1];
        if (gx * gx + gy * gy > lim2) { const i = q * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; } }
    }
    c.putImageData(img, 0, 0);
  }
  (window.VIEW_AIDS ||= []).push(draw);

  // how bright the frame is: the share of it clipped, crushed and in each band, and where its middle lies
  function check(t = time) {
    const sc = Math.min(1, 960 / Math.max(S.w, S.h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(S.w * sc)); c.height = Math.max(1, Math.round(S.h * sc));
    const g = c.getContext('2d', { willReadFrequently: true }); g.scale(sc, sc); renderScene(g, t);
    const d = g.getImageData(0, 0, c.width, c.height).data, n = d.length / 4, hist = new Uint32Array(101), bands = BANDS.map(() => 0);
    let sum = 0; for (let i = 0; i < d.length; i += 4) { const p = Math.min(100, Math.round(luma(d, i) / 255 * 100)); hist[p]++; sum += p; bands[BANDS.findIndex(x => p < x[0])]++; }
    const pct = v => Math.round(v / n * 1000) / 10; let acc = 0, median = 0; for (let p = 0; p <= 100; p++) { acc += hist[p]; if (acc >= n / 2) { median = p; break; } }
    const clipped = pct(hist.slice(97).reduce((a, b) => a + b, 0)), crushed = pct(hist.slice(0, 3).reduce((a, b) => a + b, 0));
    return { clipped_percent: clipped, crushed_percent: crushed, average: Math.round(sum / n), median, bands: Object.fromEntries(BANDS.map((b, i) => [b[2], pct(bands[i])])),
      verdict: clipped > 5 ? 'Bright parts are clipped: bring the highlights or exposure down' : crushed > 10 ? 'Dark parts are crushed: lift the shadows or exposure' : median < 25 ? 'It is dark overall' : median > 75 ? 'It is bright overall' : 'Exposure looks even' };
  }

  // ----- the bar -----
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const NAMES = { zebra: 'Zebras', false: 'False colour', peak: 'Focus peaking' };
  function drawBar() {
    if (!st) { bar?.remove(); bar = null; return; }
    if (!bar) { bar = document.createElement('div'); bar.className = 'weave-bar aids-bar'; document.body.appendChild(bar);
      bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a;
        if (a === 'done') stop(); else if (a === 'kind') UI.menu(b, Object.entries(NAMES).map(([v, l]) => ({ label: l, check: st.kind === v, act: () => { st.kind = v; drawBar(); render(); } })));
        else if (a === 'col') UI.menu(b, [['red', 'Red'], ['blue', 'Blue'], ['white', 'White']].map(([v, l]) => ({ label: l, check: st.colour === v, act: () => { st.colour = v; drawBar(); render(); } }))); });
      bar.addEventListener('input', e => { const f = e.target.closest('input'); if (!f) return; const v = Math.max(0, Math.min(100, +f.value || 0)); if (f.dataset.k === 'level') st.level = v; else st.sense = v; render(); });
      bar.addEventListener('keydown', e => e.stopPropagation()); }
    const key = st.kind === 'false' ? `<span class="aids-key">${BANDS.map(b => `<i title="${esc(b[2])} (to ${Math.min(100, b[0])}%)" style="background:rgb(${b[1].join(',')})"></i>`).join('')}</span>` : '';
    bar.innerHTML = `<span>Exposure aid</span><button class="btn" data-a="kind">${NAMES[st.kind]}</button>`
      + (st.kind === 'zebra' ? `<label class="aids-f">Above %<input type="number" min="50" max="100" data-k="level" value="${st.level}"></label>` : '')
      + (st.kind === 'peak' ? `<label class="aids-f">Sensitivity<input type="number" min="0" max="100" data-k="sense" value="${st.sense}"></label><button class="btn" data-a="col">${st.colour[0].toUpperCase() + st.colour.slice(1)}</button>` : '')
      + key + `<button class="btn" data-a="done">Done</button>`;
    const r = cv.getBoundingClientRect(), other = document.querySelector('.cmp-bar'), below = other ? other.getBoundingClientRect().bottom + 8 : r.top + 8;
    bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, below) + 'px';
  }
  const keyDown = e => { if (st && e.key === 'Escape' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); e.stopPropagation(); stop(); } };
  function start(kind = 'zebra', o = {}) {
    if (!NAMES[kind]) throw new Error('kind is zebra, false or peak');
    const was = !!st; st = { kind, level: o.level ?? st?.level ?? 95, sense: o.sense ?? st?.sense ?? 60, colour: o.colour ?? st?.colour ?? 'red' };
    if (!was) addEventListener('keydown', keyDown, true); drawBar(); render(); return st;
  }
  function stop() { if (!st) return; st = null; removeEventListener('keydown', keyDown, true); drawBar(); render(); }
  document.head.append(Object.assign(document.createElement('style'), { textContent:
    `.aids-f{display:flex;align-items:center;gap:6px;color:var(--dim);font-size:11px}.aids-f input{width:52px;height:24px;padding:0 6px;border:1px solid var(--line);border-radius:6px;background:var(--field);color:var(--text)}
     .aids-key{display:flex;gap:2px;align-items:center}.aids-key i{display:block;width:10px;height:14px;border-radius:2px}` }));
  for (const [k, l] of Object.entries(NAMES)) COMMANDS.push({ group: 'View', label: `Exposure aid: ${l}`, keys: [], run: () => { st?.kind === k ? stop() : start(k); } });
  LIVE.ops.exposure_check = a => {
    if (a?.show != null) { if (a.show === 'off' || a.show === false) stop(); else start(a.show === 'false_colour' ? 'false' : a.show === 'focus_peaking' ? 'peak' : 'zebra', { level: a.level, sense: a.sensitivity }); }
    const was = time; if (a?.time != null) time = beatTime(a.time);
    try { return { ok: true, at: time, ...check(time), showing: st ? NAMES[st.kind] : null }; } finally { time = was; }
  };
  return { start, stop, check, BANDS, state: () => st };
})();
