// More transitions, beside the crossfade, wipe, slide and the rest: Iris (a circle opening from the middle), Clock (a
// hand sweeping round), Split (two doors opening from the middle, side to side or top to bottom by its direction),
// Diamond, Blinds (slats turning open, in the direction picked), Blocks (squares appearing in a scattered order),
// Flip (the layer turning over like a card), Whip (a fast pan, smeared), Cross zoom (rushing in, blurred from the
// middle), Pixelate (coming out of big squares) and Stretch (pulled in from flat). Each works on any layer or clip,
// coming in or going out, at any length. Agents set them with set_transition.
const MoreTransitions = (() => {
  const K = window.TRANSITION_KINDS || (window.TRANSITION_KINDS = {});
  const ease = p => p;   // p is already eased by the editor
  K.iris = { label: 'Iris', clip: (c, p, w, h) => { c.arc(0, 0, Math.hypot(w, h) / 2 * ease(p), 0, Math.PI * 2); } };
  K.clock = { label: 'Clock', clip: (c, p, w, h) => { const R = Math.hypot(w, h); if (p >= .999) { c.rect(-w / 2, -h / 2, w, h); return; } c.moveTo(0, 0); c.arc(0, 0, R, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); c.closePath(); } };
  K.barn = { label: 'Split', directed: true, clip: (c, p, w, h, tr) => { const across = tr.dir === 'left' || tr.dir === 'right';
    if (across) c.rect(-w * p / 2, -h / 2, w * p, h); else c.rect(-w / 2, -h * p / 2, w, h * p); } };
  K.diamond = { label: 'Diamond', clip: (c, p, w, h) => { const r = (w + h) / 2 * p; c.moveTo(0, -r); c.lineTo(r, 0); c.lineTo(0, r); c.lineTo(-r, 0); c.closePath(); } };
  K.blinds = { label: 'Blinds', directed: true, clip: (c, p, w, h, tr) => { const n = 10, across = tr.dir === 'left' || tr.dir === 'right';
    for (let i = 0; i < n; i++) { if (across) { const sw = w / n; c.rect(-w / 2 + i * sw + (tr.dir === 'right' ? sw * (1 - p) : 0), -h / 2, sw * p, h); }
      else { const sh = h / n; c.rect(-w / 2, -h / 2 + i * sh + (tr.dir === 'down' ? sh * (1 - p) : 0), w, sh * p); } } } };
  K.blocks = { label: 'Blocks', clip: (c, p, w, h) => { const n = 8, m = Math.max(1, Math.round(n * h / Math.max(1, w))), bw = w / n, bh = h / m;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const r = Math.abs(Math.sin((i * 31 + j * 17 + 1) * 12.9898) * 43758.5453) % 1; if (r < p) c.rect(-w / 2 + i * bw - .5, -h / 2 + j * bh - .5, bw + 1, bh + 1); } } };
  K.flip = { label: 'Flip', shape: (o, tr, p) => { o.sx *= Math.max(.001, Math.sin(p * Math.PI / 2)); o.bright = (o.bright ?? 100) * (.55 + .45 * p); } };
  K.whip = { label: 'Whip', directed: true, shape: (o, tr, p) => { const q = 1 - p, dx = tr.dir === 'left' ? -1 : tr.dir === 'right' ? 1 : 0, dy = tr.dir === 'up' ? -1 : tr.dir === 'down' ? 1 : 0, s = tr.out ? -1 : 1;
    o.x += dx * S.w * q * q * s; o.y += dy * S.h * q * q * s; o.blur = (o.blur || 0) + 30 * q; o.opacity *= Math.min(1, p * 3); } };
  K.crosszoom = { label: 'Cross zoom', shape: (o, tr, p) => { const q = 1 - p; o.scale *= tr.out ? 1 + q * .5 : 1 + q * .35; o.zblur = (o.zblur || 0) + 60 * q; o.opacity *= Math.min(1, p * 2.5); } };
  K.pixelate = { label: 'Pixelate', shape: (o, tr, p) => { const q = 1 - p; if (q > .02) o.mosaic = Math.max(o.mosaic || 0, 2 + 60 * q * q); o.opacity *= Math.min(1, p * 4); } };
  K.stretch = { label: 'Stretch', shape: (o, tr, p) => { o.sy *= Math.max(.001, p); o.sx *= 1 + (1 - p) * .4; } };
  for (const [k, v] of Object.entries(K)) { if (!TRANSITIONS.some(([x]) => x === k)) TRANSITIONS.push([k, v.label]); if (v.directed) TR_DIRECTED.add(k); }
  return { kinds: Object.keys(K) };
})();
