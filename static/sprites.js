// Sprite sheets: the timeline (or a stretch of it) rendered frame by frame into one picture, a grid of frames, with
// a small file that says where each frame is, as game engines and web pages take an animation (a character's walk,
// an explosion, a spinning coin). Export a sprite sheet… (the palette) asks for the frames a second, each frame's
// height, how many across (0: as square as the sheet can be), the stretch of time ("0-1.5 s"; the whole timeline if
// left out), "clear" for a see-through background and "trim" to cut away the empty edge round every frame alike.
// It is made in the browser, so it needs nothing on the computer. Agents use export_sprite_sheet.
const Sprites = (() => {
  const MAX = 16384;
  // "12 fps, 256 px, 4 across, 0-1.5 s, clear, trim" into settings; anything left out keeps its default
  function parse(s) {
    const o = { fps: 12, height: 256, columns: 0, from: 0, to: S.dur, clear: false, trim: false }, t = String(s || '').toLowerCase();
    const num = re => { const m = t.match(re); return m ? +m[1] : null; };
    o.fps = num(/(\d+(?:\.\d+)?)\s*fps/) ?? o.fps; o.height = num(/(\d+)\s*px/) ?? o.height; o.columns = num(/(\d+)\s*(?:across|col)/) ?? o.columns;
    const r = t.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*s\b/); if (r) { o.from = +r[1]; o.to = +r[2]; }
    o.clear = /\bclear\b|see-through|transparent/.test(t); o.trim = /\btrim/.test(t); return o;
  }
  async function make(opts = {}, say = status) {
    const o = { fps: 12, height: 256, columns: 0, from: 0, to: S.dur, clear: false, trim: false, ...opts };
    if (!(o.fps > 0 && o.fps <= 120)) throw new Error('fps is more than 0, up to 120');
    if (!(o.height >= 8 && o.height <= 4096)) throw new Error('height is 8 to 4096 px');
    if (!(o.from >= 0 && o.to <= S.dur + 1e-6 && o.to > o.from)) throw new Error(`the stretch is within the timeline, 0 to ${S.dur} s, and ends after it starts`);
    const n = Math.max(1, Math.round((o.to - o.from) * o.fps)); if (n > 2000) throw new Error(`${n} frames is too many for one sheet: fewer frames a second, or a shorter stretch`);
    const k = o.height / S.h, W = Math.max(1, Math.round(S.w * k)), H = Math.round(o.height);
    // the sheet's size before anything is drawn (trimming can only make it smaller), so a sheet too big is refused
    // at once; each frame is drawn straight onto it, never all kept at once
    const across = bw => Math.max(1, Math.min(n, Math.round(o.columns) || Math.ceil(Math.sqrt(n * H / bw))));
    { const c0 = across(W), r0 = Math.ceil(n / c0);
      if (!o.trim && (c0 * W > MAX || r0 * H > MAX)) throw new Error(`The sheet would be ${c0 * W} by ${r0 * H} px, past ${MAX}: smaller frames, fewer of them, or another number across`);
      if (n * W * H > 2.5e8) throw new Error(`${n} frames of ${W}×${H} is more than one sheet can hold: smaller frames or fewer of them`); }
    const keep = time, sel0 = sel, fc = document.createElement('canvas'); fc.width = W; fc.height = H; const fg = fc.getContext('2d', { willReadFrequently: true });
    const frameAt = async f => { time = o.from + f / o.fps; await seekVideos(time); fg.setTransform(1, 0, 0, 1, 0, 0); fg.clearRect(0, 0, W, H); renderScene(fg, time, k, { frame: true, transparent: !!o.clear }); };
    let bx = 0, by = 0, bw = W, bh = H, sheet, sg, cols, rows;
    sel = null;
    try {
      if (typeof Fonts !== 'undefined') await Fonts.ready(S.layers);
      // trimmed: the one box that holds everything drawn in any frame (so the frames stay lined up), found first
      if (o.trim) {
        let x0 = W, y0 = H, x1 = -1, y1 = -1;
        for (let f = 0; f < n; f++) { await frameAt(f); const d = fg.getImageData(0, 0, W, H).data;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          if (f % 6 === 0) say(`Sprite sheet: measuring frame ${f + 1} of ${n}`); }
        if (x1 < 0) throw new Error('Every frame is empty: nothing to put on a sheet');
        bx = x0; by = y0; bw = x1 - x0 + 1; bh = y1 - y0 + 1;
      }
      cols = Math.max(1, Math.min(n, Math.round(o.columns) || Math.ceil(Math.sqrt(n * bh / bw)))); rows = Math.ceil(n / cols);
      if (cols * bw > MAX || rows * bh > MAX) throw new Error(`The sheet would be ${cols * bw} by ${rows * bh} px, past ${MAX}: smaller frames, fewer of them, or another number across`);
      sheet = document.createElement('canvas'); sheet.width = cols * bw; sheet.height = rows * bh; sg = sheet.getContext('2d');
      if (!o.clear) { sg.fillStyle = resolveColor(S.bg) || '#000000'; sg.fillRect(0, 0, sheet.width, sheet.height); }
      for (let f = 0; f < n; f++) { await frameAt(f); sg.drawImage(fc, bx, by, bw, bh, (f % cols) * bw, Math.floor(f / cols) * bh, bw, bh); if (f % 6 === 0) say(`Sprite sheet: frame ${f + 1} of ${n}`); }
    } finally { time = keep; sel = sel0; refresh(true, false); }
    const list = [...Array(n).keys()].map(i => ({ i, x: (i % cols) * bw, y: Math.floor(i / cols) * bh, w: bw, h: bh, t: +(o.from + i / o.fps).toFixed(4) }));
    const json = { image: '', size: [sheet.width, sheet.height], frame: [bw, bh], columns: cols, rows, fps: o.fps, frames: list, trimmed: o.trim ? { x: bx, y: by, from: [W, H] } : null };
    return { sheet, json };
  }
  async function exportSheet(o) {
    const r = await make(o), name = (typeof projectName !== 'undefined' ? projectName : 'riptide') + '-sprites';
    r.json.image = name + '.png';
    const blob = await new Promise(res => r.sheet.toBlob(res, 'image/png'));
    save1(blob, name + '.png'); save1(new Blob([JSON.stringify(r.json, null, 1)], { type: 'application/json' }), name + '.json');
    status(`Sprite sheet: ${r.json.frames.length} frames of ${r.json.frame[0]}×${r.json.frame[1]} in ${r.json.columns} across, ${r.json.size[0]}×${r.json.size[1]} px, with ${name}.json`);
    return r;
  }
  async function ask() {
    const v = await UI.prompt('Sprite sheet: frames a second, frame height, how many across, which seconds, clear, trim', `12 fps, 256 px, 0 across, 0-${+S.dur.toFixed(2)} s, clear, trim`, 'Export'); if (v == null) return;
    try { await exportSheet(parse(v)); } catch (e) { UI.alert('Sprite sheet', e.message); }
  }
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('File', 'Export a sprite sheet (frames in a grid, for games)', '', () => ask());
  Object.assign(LIVE.ops, {
    export_sprite_sheet: async a => {
      const o = { fps: a.fps ?? 12, height: a.height ?? 256, columns: a.columns ?? 0, from: a.from ?? 0, to: a.to ?? S.dur, clear: !!a.clear, trim: !!a.trim };
      const r = await make(o), url = r.sheet.toDataURL('image/png');
      return { ok: true, message: `${r.json.frames.length} frames, ${r.json.size[0]}×${r.json.size[1]} px`, ...r.json, image: url.length < 8e6 ? url : null };
    },
  });
  return { parse, make, exportSheet };
})();
