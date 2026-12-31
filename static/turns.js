// Two more transitions: Card wipe (the layer cut into cards that turn over one after another, sweeping across in
// the direction picked, the clip under it showing as each turns away) and Page turn (the layer peeled from a corner
// like a page, its back showing pale as it folds over, a shadow along the fold). Both work on any layer or clip,
// coming in (turning back into place) or going out, at any length. Agents set them with set_transition cards or
// pageturn.
const Turns = (() => {
  const K = window.TRANSITION_KINDS || (window.TRANSITION_KINDS = {});
  // how far the transition has gone, noted as the layer is drawn onto its sheet, just before it is cut up
  let LAST = null;
  const note = kind => (o, tr, p, L, t) => { LAST = { id: L.id, t, kind, q: 1 - tr.p, dir: tr.dir || 'left' }; };
  K.cards = { label: 'Card wipe', directed: true, shape: note('cards') };
  K.pageturn = { label: 'Page turn', directed: true, shape: note('pageturn') };
  for (const k of ['cards', 'pageturn']) { if (typeof TRANSITIONS !== 'undefined' && !TRANSITIONS.some(([x]) => x === k)) TRANSITIONS.push([k, K[k].label]); if (typeof TR_DIRECTED !== 'undefined') TR_DIRECTED.add(k); }
  const mine = k => k === 'cards' || k === 'pageturn';
  (window.FINISH_WANTS ||= []).push(L => mine(L.tin?.kind) || mine(L.tout?.kind));
  const canv = () => document.createElement('canvas'), TMP = canv(), FLAP = canv();
  const fit = (c, w, h) => { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, w, h); return g; };
  const hash = (i, j) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); };
  const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  function apply(A, rg, o, box, k, L, t) {
    const m = LAST; LAST = null; if (!m || m.id !== L.id || Math.abs(m.t - t) > 1e-9 || box.w < 2 || box.h < 2) return;
    const W = A.cv.width, H = A.cv.height, fx = Math.max(0, Math.floor(box.x)), fy = Math.max(0, Math.floor(box.y)), fw = Math.min(W, Math.ceil(box.x + box.w)) - fx, fh = Math.min(H, Math.ceil(box.y + box.h)) - fy; if (fw < 2 || fh < 2) return;
    const q = clamp(m.q); if (q <= 0) return;
    fit(TMP, fw, fh).drawImage(A.cv, fx, fy, fw, fh, 0, 0, fw, fh);
    const a = A.c; a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over'; a.globalAlpha = 1; a.clearRect(0, 0, W, H);
    if (m.kind === 'cards') cards(a, q, m.dir, fx, fy, fw, fh);
    else page(a, q, m.dir, fx, fy, fw, fh, k, W, H);
    a.restore(); rg.x = 0; rg.y = 0; rg.w = W; rg.h = H;
  }
  // the cards: about 12 across, square-ish; each turns about its middle line, in its turn along the sweep
  function cards(a, q, dir, fx, fy, fw, fh) {
    const across = dir === 'left' || dir === 'right', cols = Math.max(2, Math.round(12 * Math.max(1, fw / fh) / 1.6)), rows = Math.max(2, Math.round(cols * fh / fw)), cw = fw / cols, ch = fh / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const along = dir === 'right' ? i / (cols - 1) : dir === 'left' ? 1 - i / (cols - 1) : dir === 'down' ? j / (rows - 1) : 1 - j / (rows - 1);
      const s = clamp(along * .85 + hash(i, j) * .15), h = clamp((q - .55 * s) / .45); if (h >= 1) continue;
      const th = h * Math.PI / 2, f = Math.cos(th), x = i * cw, y = j * ch, cx = fx + x + cw / 2, cy = fy + y + ch / 2;
      a.save(); a.translate(cx, cy); a.scale(across ? Math.max(.001, f) : 1, across ? 1 : Math.max(.001, f)); a.translate(-cx, -cy);
      a.drawImage(TMP, Math.floor(x), Math.floor(y), Math.ceil(cw) + 1, Math.ceil(ch) + 1, fx + Math.floor(x), fy + Math.floor(y), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
      // darker as it turns away from the light
      if (h > 0) { a.globalCompositeOperation = 'source-atop'; a.fillStyle = `rgba(0,0,0,${.55 * Math.sin(th)})`; a.fillRect(fx + x, fy + y, cw + 1, ch + 1); }
      a.restore();
    }
  }
  // the page: folded along a line that moves from the corner it is lifted by across to the far side; what is past
  // the fold is mirrored over it as the page's pale back
  function page(a, q, dir, fx, fy, fw, fh, k, W, H) {
    // the corner it is lifted by, and the way the fold moves (a little slanted, as a hand turns a page)
    const C = { left: [fw, fh, -1, -.32], right: [0, fh, 1, -.32], up: [fw, fh, -.32, -1], down: [fw, 0, -.32, 1] }[dir] || [fw, fh, -1, -.32];
    const len = Math.hypot(C[2], C[3]), nx = C[2] / len, ny = C[3] / len, cx = C[0], cy = C[1];
    // how far the fold can go: to the corner furthest along the way it moves
    let far = 0; for (const [x, y] of [[0, 0], [fw, 0], [0, fh], [fw, fh]]) far = Math.max(far, (x - cx) * nx + (y - cy) * ny);
    const ease = q * q * (3 - 2 * q), f = ease * far * 1.04, big = (fw + fh) * 4;
    // a half-plane: the side of the fold where (p - c) . n is above (keep) or below (turned) F
    const half = (g, keep) => { const px = cx + nx * f, py = cy + ny * f, tx = -ny, ty = nx, s = keep ? 1 : -1;
      g.beginPath(); g.moveTo(px + tx * big, py + ty * big); g.lineTo(px - tx * big, py - ty * big); g.lineTo(px - tx * big + s * nx * big, py - ty * big + s * ny * big); g.lineTo(px + tx * big + s * nx * big, py + ty * big + s * ny * big); g.closePath(); };
    // what is still flat, with the fold's shadow on it
    a.save(); a.translate(fx, fy); half(a, true); a.clip(); a.drawImage(TMP, 0, 0);
    const sh = Math.max(6, Math.min(fw, fh) * .08) * Math.min(1, ease * 6), px = cx + nx * f, py = cy + ny * f, gr = a.createLinearGradient(px, py, px + nx * sh * 2, py + ny * sh * 2);
    gr.addColorStop(0, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); a.globalCompositeOperation = 'source-atop'; a.fillStyle = gr; a.fillRect(-big, -big, big * 2, big * 2); a.restore();
    // the flap: the turned part mirrored over the fold, made pale as paper's back, lit along the fold
    // (on a sheet the size of the whole frame: past the middle the flap reaches beyond the page's far edge)
    const g = fit(FLAP, W, H); g.save(); const d = 2 * (f + cx * nx + cy * ny);
    g.setTransform(1, 0, 0, 1, fx, fy); g.transform(1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, d * nx, d * ny); half(g, false); g.clip(); g.drawImage(TMP, 0, 0); g.restore();
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(244,241,234,.82)'; g.fillRect(0, 0, W, H); g.translate(fx, fy);
    const lg = g.createLinearGradient(px, py, px + nx * Math.max(fw, fh) * .6, py + ny * Math.max(fw, fh) * .6); lg.addColorStop(0, 'rgba(255,255,255,.35)'); lg.addColorStop(.25, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,.18)');
    g.fillStyle = lg; g.fillRect(-fx, -fy, W, H);
    // the flap goes past the page's own box once most of it is over, so it is drawn on the whole sheet, fading at the end
    a.save(); a.globalAlpha = 1 - clamp((q - .86) / .14);
    a.shadowColor = 'rgba(0,0,0,.35)'; a.shadowBlur = 14 * k; a.drawImage(FLAP, 0, 0); a.restore();
  }
  (window.BOX_FIXES ||= []).push({ on: () => !!LAST, apply });
  return { kinds: ['cards', 'pageturn'] };
})();
