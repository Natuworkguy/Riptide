// Kaleidoscope: a layer folded into mirrored wedges round a middle, as a kaleidoscope (or a motion app's kaleida
// effect) does: footage of flowers, lights or a city becomes a turning mandala. Under Kaleidoscope: Wedges (0 off,
// or 2 to 32), Centre X and Y (% across and down the layer: the middle it turns round), Turn (where the first wedge
// sits: key it to spin the pattern) and Look in (the angle of the slice of the picture that is copied round: key it
// to move through the footage). Every other wedge is mirrored, so the joins never show, and a reach past the layer's edge reads it mirrored back in. Pictures, clips, any layer,
// and adjustment layers for everything under them. Agents use kaleidoscope.
const Kaleido = (() => {
  const KEYS = ['kdN', 'kdX', 'kdY', 'kdTurn', 'kdLook'];
  Object.assign(DEFAULTS, { kdN: 0, kdX: 50, kdY: 50, kdTurn: 0, kdLook: 0 });
  Object.assign(LABEL, { kdN: 'Wedges', kdX: 'Centre X %', kdY: 'Centre Y %', kdTurn: 'Turn°', kdLook: 'Look in°' });
  ANIM.push('kdX', 'kdY', 'kdTurn', 'kdLook');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Kaleidoscope', KEYS]);

  const on = o => Math.round(+o.kdN || 0) >= 2;
  const reflect = (v, m) => { if (m <= 0) return 0; const p = 2 * m; v = ((v % p) + p) % p; return v > m ? p - v : v; };
  const wants = L => Math.round(+L.p.kdN || 0) >= 2 || !!L.keys.kdN?.length;
  // A: the sheet; RG: the part of it to change; BOX: the layer's box on the sheet
  function apply(A, rg, o, box) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const W = rg.w, H = rg.h, img = A.c.getImageData(rg.x, rg.y, W, H), D = img.data, src = new Uint8ClampedArray(D);
    const n = Math.max(2, Math.min(32, Math.round(+o.kdN))), wedge = Math.PI * 2 / n;
    const cx = box.x + box.w * (+o.kdX || 0) / 100 - rg.x, cy = box.y + box.h * (+o.kdY || 0) / 100 - rg.y;
    const turn = (+o.kdTurn || 0) * Math.PI / 180, look = (+o.kdLook || 0) * Math.PI / 180;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = x + .5 - cx, dy = y + .5 - cy, r = Math.hypot(dx, dy);
      // which wedge, and how far into it; odd wedges read backwards (mirrored)
      let a = Math.atan2(dy, dx) - turn; a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const k = Math.floor(a / wedge); let f = a - k * wedge; if (k % 2) f = wedge - f;
      const b = look + f, j = (y * W + x) * 4;
      // a reach past the layer's edge reads the picture mirrored back in, so the far corners are never empty
      const X = Math.min(W - 1.001, reflect(cx + Math.cos(b) * r - .5, W - 1)), Y = Math.min(H - 1.001, reflect(cy + Math.sin(b) * r - .5, H - 1)), ix = X | 0, iy = Y | 0, fx = X - ix, fy = Y - iy;
      const p = (iy * W + ix) * 4, q = p + 4, s = p + W * 4, t = s + 4;
      for (let c = 0; c < 4; c++) D[j + c] = (src[p + c] * (1 - fx) + src[q + c] * fx) * (1 - fy) + (src[s + c] * (1 - fx) + src[t + c] * fx) * fy;
    }
    A.c.putImageData(img, rg.x, rg.y);
  }

  Object.assign(LIVE.ops, {
    kaleidoscope: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('kdN')) throw new Error(`${L.name} cannot take a kaleidoscope`);
      const set = { kdN: a.wedges, kdX: a.x, kdY: a.y, kdTurn: a.turn, kdLook: a.look };
      const lim = { kdN: [0, 32], kdX: [-100, 200], kdY: [-100, 200], kdTurn: [-36000, 36000], kdLook: [-36000, 36000] };
      for (const [k, v] of Object.entries(set)) if (v != null && !(+v >= lim[k][0] && +v <= lim[k][1])) throw new Error(`${LABEL[k]} is ${lim[k][0]} to ${lim[k][1]}`);
      if (a.wedges != null && +a.wedges === 1) throw new Error('Wedges is 0 (off) or 2 to 32');
      for (const [k, v] of Object.entries(set)) if (v != null) setProp(L, k, k === 'kdN' ? Math.round(+v) : +v);
      refresh(); return { ok: true, message: on(L.p) ? `${L.name}: a kaleidoscope of ${Math.round(L.p.kdN)} wedges` : `${L.name}: no kaleidoscope` };
    },
  });
  return { apply, on, wants };
})();
