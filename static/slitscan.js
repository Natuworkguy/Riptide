// Slit-scan: each part of a layer shows a different moment, so movement smears and stretches through the picture,
// the look of a slit-scan camera, the stargate's tunnel and time-displaced footage. Under Slit-scan in a layer's
// panel (the strips run across the whole frame): Direction (Off, Top to bottom, Bottom to top, Left to right, Right to left, From the middle out, From the
// edge in), Spread s (how far back in time the far side reaches) and Slices (how finely it is cut, 2 to 90: more is
// smoother and slower). The near side shows now, the far side Spread s ago. Spread keys. Clips, pictures that move,
// text, shapes and groups. Agents use slit_scan.
const SlitScan = (() => {
  const KEYS = ['slDir', 'slSpread', 'slBands'];
  Object.assign(DEFAULTS, { slDir: '', slSpread: 1, slBands: 30 });
  Object.assign(LABEL, { slDir: 'Direction', slSpread: 'Spread s', slBands: 'Slices' });
  FRAME_CHOICES.slDir = [['', 'Off'], ['down', 'Top to bottom'], ['up', 'Bottom to top'], ['right', 'Left to right'], ['left', 'Right to left'], ['out', 'From the middle out'], ['in', 'From the edge in']];
  ANIM.push('slSpread');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('echo') && t !== 'world' && t !== 'adjust' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Slit-scan', KEYS]);
  const DIRS = new Set(['down', 'up', 'right', 'left', 'out', 'in']);
  let busy = false;
  const on = o => DIRS.has(o.slDir) && Math.abs(+o.slSpread || 0) > 1e-4;
  // the layer drawn once for each slice, each slice cut to its strip of the layer's box at its own moment
  function draw(c, L, t, o) {
    // strips across the whole frame, so a layer that moves is caught wherever it was; rings round the layer's middle
    const n = Math.max(2, Math.min(90, Math.round(+o.slBands || 30))), spread = +o.slSpread || 0, b = box(L, t), d = o.slDir;
    const x0 = 0, y0 = 0, W = S.w, H = S.h, R = Math.hypot(Math.max(b.x, S.w - b.x), Math.max(b.y, S.h - b.y));
    busy = true;
    try {
      for (let i = n - 1; i >= 0; i--) {
        // slice I: 0 at the near side (now), N-1 at the far side (SPREAD seconds back)
        const f0 = i / n, f1 = (i + 1) / n, back = spread * i / (n - 1);
        c.save(); c.beginPath();
        // a hair of overlap so no seam shows between slices
        const e = .6 / Math.max(1e-6, Math.hypot(c.getTransform().a, c.getTransform().b));
        if (d === 'down') c.rect(x0 - 1, y0 + f0 * H - e, W + 2, (f1 - f0) * H + 2 * e);
        else if (d === 'up') c.rect(x0 - 1, y0 + (1 - f1) * H - e, W + 2, (f1 - f0) * H + 2 * e);
        else if (d === 'right') c.rect(x0 + f0 * W - e, y0 - 1, (f1 - f0) * W + 2 * e, H + 2);
        else if (d === 'left') c.rect(x0 + (1 - f1) * W - e, y0 - 1, (f1 - f0) * W + 2 * e, H + 2);
        else { const a = d === 'out' ? f0 : 1 - f1, z = d === 'out' ? f1 : 1 - f0, r0 = Math.max(0, a * R - e), r1 = z * R + e;
          c.arc(b.x, b.y, i === (d === 'out' ? n - 1 : 0) ? R * 4 : r1, 0, Math.PI * 2); if (r0 > 0) c.arc(b.x, b.y, r0, 0, Math.PI * 2, true); }
        c.clip();
        drawLayer(c, L, t - back);
        c.restore();
      }
    } finally { busy = false; }
  }
  Object.assign(LIVE.ops, {
    slit_scan: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('slDir')) throw new Error(`${L.name} cannot be slit-scanned`);
      const dirs = { off: '', down: 'down', up: 'up', right: 'right', left: 'left', out: 'out', in: 'in' };
      if (a.direction != null && !(a.direction in dirs)) throw new Error('direction is off, down, up, right, left, out or in');
      if (a.spread != null && !(Math.abs(+a.spread) <= 30)) throw new Error('spread is -30 to 30 seconds');
      if (a.slices != null && !(+a.slices >= 2 && +a.slices <= 90)) throw new Error('slices is 2 to 90');
      if (a.direction != null) setProp(L, 'slDir', dirs[a.direction]); if (a.spread != null) setProp(L, 'slSpread', +a.spread); if (a.slices != null) setProp(L, 'slBands', Math.round(+a.slices));
      refresh(); const p = L.p;
      return { ok: true, message: on(p) ? `${L.name}: slit-scan ${FRAME_CHOICES.slDir.find(([v]) => v === p.slDir)[1].toLowerCase()}, ${p.slSpread} s across ${p.slBands} slices` : `${L.name}: no slit-scan` };
    },
  });
  return { draw, on, get busy() { return busy; } };
})();
