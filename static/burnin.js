// Burn-in on export: words and marks drawn over every exported frame, for review copies and for work that should
// not be passed off as finished. A watermark (any words, in a corner, or repeated across the whole frame), a
// picture such as a logo, the timecode and frame number of each frame, and the project's name with the date. Each
// has its place, size and see-through-ness. Set in the Export window's Burn in row; kept with the export's settings
// (and its saved presets). Agents give burn_in to render_video.
const BurnIn = (() => {
  const PLACES = [['tl', 'Top left'], ['tc', 'Top middle'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['bc', 'Bottom middle'], ['br', 'Bottom right'], ['c', 'Middle']];
  const tc = (t, fps) => { if (typeof Rates !== 'undefined') return Rates.tc(t, fps); const F = Math.round(t * fps), f = F % Math.round(fps), s = Math.floor(F / Math.round(fps)), p = n => String(n).padStart(2, '0'); return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(f)}`; };
  const on = b => !!b && !!(b.text?.on || b.picture?.on || b.timecode?.on || b.frame?.on || b.name?.on);
  // a box of words at a place, light on a dark band so it reads over any picture
  function label(g, text, place, W, H, size, alpha) {
    const px = Math.max(10, Math.round(H * size)), m = Math.round(H * .035); g.font = `600 ${px}px Inter, system-ui, sans-serif`; g.textBaseline = 'middle';
    const w = g.measureText(text).width, padX = px * .45, bw = w + padX * 2, bh = px * 1.5;
    const x = place[1] === 'l' ? m : place[1] === 'r' ? W - m - bw : (W - bw) / 2, y = place[0] === 't' ? m : place[0] === 'b' ? H - m - bh : (H - bh) / 2;
    g.globalAlpha = alpha * .6; g.fillStyle = '#000'; g.fillRect(Math.round(x), Math.round(y), Math.round(bw), Math.round(bh));
    g.globalAlpha = alpha; g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(text, x + padX, y + bh / 2); g.globalAlpha = 1;
    return { x, y, w: bw, h: bh };
  }
  function draw(g, { t, frame, o, W, H }) {
    const b = o.burn; if (!on(b)) return; g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    const fps = o.fps || FPS, op = v => Math.max(.05, Math.min(1, (v ?? 100) / 100));
    // the words: in one place, or repeated on a slant across the whole frame
    if (b.text?.on && String(b.text.words || '').trim()) {
      const words = String(b.text.words).trim(), px = Math.max(12, Math.round(H * (b.text.size || 6) / 100));
      if (b.text.place === 'across') {
        g.font = `700 ${px}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = op(b.text.opacity ?? 25); g.fillStyle = '#fff';
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = Math.max(1, px / 18); const w = g.measureText(words).width + px * 3, step = px * 4;
        g.translate(W / 2, H / 2); g.rotate(-Math.PI / 7); const R = Math.hypot(W, H) / 2;
        for (let y = -R; y <= R; y += step) for (let x = -R + ((Math.round(y / step) % 2) ? w / 2 : 0); x <= R; x += w) { g.strokeText(words, x, y); g.fillText(words, x, y); }
        g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
      } else label(g, words, b.text.place || 'c', W, H, (b.text.size || 6) / 100 * .7, op(b.text.opacity ?? 60));
    }
    if (b.picture?.on && b.picture.asset) {
      const im = imageFor(b.picture.asset);
      if (im && (im.naturalWidth || im.width)) {
        const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, k = W * (b.picture.size || 12) / 100 / iw, w = iw * k, h = ih * k, m = Math.round(H * .035), pl = b.picture.place || 'tr';
        const x = pl[1] === 'l' ? m : pl[1] === 'r' ? W - m - w : (W - w) / 2, y = pl[0] === 't' ? m : pl[0] === 'b' ? H - m - h : (H - h) / 2;
        g.globalAlpha = op(b.picture.opacity ?? 80); g.drawImage(im, x, y, w, h); g.globalAlpha = 1;
      }
    }
    // the timecode and frame number side by side when they share a place
    const bits = new Map(), put = (place, s) => { if (!bits.has(place)) bits.set(place, []); bits.get(place).push(s); };
    if (b.timecode?.on) put(b.timecode.place || 'bl', tc(t, fps));
    if (b.frame?.on) put(b.frame.place || 'bl', `Frame ${frame + (b.frame.from ?? 0)}`);
    if (b.name?.on) put(b.name.place || 'tl', `${projectName}  ·  ${new Date().toISOString().slice(0, 10)}`);
    for (const [place, ss] of bits) label(g, ss.join('   '), place, W, H, .032, op(b.timecode?.place === place ? b.timecode.opacity : b.frame?.place === place ? b.frame.opacity : b.name?.opacity));
    g.restore();
  }
  (window.EXPORT_OVER ||= []).push(draw);

  // ----- the Export window's row, and its own window -----
  const summary = b => !on(b) ? 'Nothing' : [b.text?.on && 'Watermark', b.picture?.on && 'Picture', b.timecode?.on && 'Timecode', b.frame?.on && 'Frame number', b.name?.on && 'Name and date'].filter(Boolean).join(', ');
  const opt = (list, v) => list.map(([a, l]) => `<option value="${a}"${a === v ? ' selected' : ''}>${l}</option>`).join('');
  function settings(o, done) {
    const b = JSON.parse(JSON.stringify(o.burn || {})), pics = Object.entries(S.assets || {}).filter(([, a]) => a.src && !a.kind);
    const w = document.createElement('div'); w.className = 'modal-wrap burnwrap';
    const row = (k, label, extra) => `<div class="burn-row"><label class="burn-on"><input type="checkbox" data-b="${k}.on"${b[k]?.on ? ' checked' : ''}> ${label}</label><div class="burn-f">${extra}</div></div>`;
    const place = (k, d, more = []) => `<select data-b="${k}.place">${opt([...PLACES, ...more], b[k]?.place || d)}</select>`;
    const num = (k, f, d, unit, max) => `<label class="burn-n"><input type="number" min="1" max="${max}" step="1" data-b="${k}.${f}" value="${b[k]?.[f] ?? d}">${unit}</label>`;
    w.innerHTML = `<div class="modal burn"><h3>Burn in</h3><p>Drawn over every exported frame, for review copies and for work that is not final.</p>
      ${row('text', 'Watermark', `<input class="burn-words" data-b="text.words" placeholder="Draft, not for release" value="${String(b.text?.words || '').replace(/"/g, '&quot;')}">${place('text', 'across', [['across', 'Across the frame']])}${num('text', 'size', 6, '% size', 40)}${num('text', 'opacity', 25, '% seen', 100)}`)}
      ${row('picture', 'Picture', `<select data-b="picture.asset"><option value="">Pick a picture</option>${pics.map(([id, a]) => `<option value="${id}"${b.picture?.asset === id ? ' selected' : ''}>${String(a.name).replace(/</g, '&lt;')}</option>`).join('')}</select>${place('picture', 'tr')}${num('picture', 'size', 12, '% wide', 100)}${num('picture', 'opacity', 80, '% seen', 100)}`)}
      ${row('timecode', 'Timecode', place('timecode', 'bl'))}${row('frame', 'Frame number', place('frame', 'bl'))}${row('name', 'Project name and date', place('name', 'tl'))}
      <div class="mbtns"><button class="btn" data-a="none">Burn in nothing</button><span class="burn-gap"></span><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="ok">Done</button></div></div>`;
    document.body.appendChild(w);
    const setPath = (path, v) => { const [k, f] = path.split('.'); b[k] ||= {}; b[k][f] = v; };
    w.addEventListener('change', e => { const i = e.target, path = i.dataset.b; if (!path) return; setPath(path, i.type === 'checkbox' ? i.checked : i.type === 'number' ? +i.value : i.value);
      if (path.endsWith('.words') && i.value.trim()) setPath('text.on', true), w.querySelector('[data-b="text.on"]').checked = true;
      if (path === 'picture.asset' && i.value) setPath('picture.on', true), w.querySelector('[data-b="picture.on"]').checked = true; });
    w.addEventListener('input', e => { if (e.target.dataset.b === 'text.words') setPath('text.words', e.target.value); });
    w.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return; if (a === 'none') { delete o.burn; w.remove(); return done(); }
      if (a === 'ok') { if (on(b)) o.burn = b; else delete o.burn; } w.remove(); done(); });
    w.addEventListener('keydown', e => e.stopPropagation(), true);
  }
  (window.EXPORT_ROWS ||= []).push({ key: 'burn', html: o => `<div class="ff"><label>Burn in</label><button class="selectbtn" data-xrow="burn" title="Words, a picture, the timecode or the frame number drawn over every frame"><span>${summary(o.burn)}</span>${ICON.chev}</button></div>`,
    click: (b, o, redraw) => settings(o, redraw) });
  return { draw, tc, PLACES, summary };
})();
