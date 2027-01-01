// Spin blur: a layer smeared round a middle, as a turning wheel, a fan, a spinning top or a camera rolling on its
// axis blurs. Under Spin blur: Spin° (how far round each point is smeared, up to a whole turn), Middle X % and Middle
// Y % (where it turns, in the layer's box), and Reach % (how far out from the middle the blur goes, as a share of half
// the box's shorter side, fading out just past it; 0 for the whole layer). Spin and the middle key, so a wheel can
// speed up or the middle follow a moving car. Pictures, clips, any layer, and adjustment layers for everything under
// them. Agents use spin_blur.
const SpinBlur = (() => {
  const KEYS = ['spinAmt', 'spinX', 'spinY', 'spinR'];
  Object.assign(DEFAULTS, { spinAmt: 0, spinX: 50, spinY: 50, spinR: 0 });
  Object.assign(LABEL, { spinAmt: 'Spin°', spinX: 'Middle X %', spinY: 'Middle Y %', spinR: 'Reach %' });
  ANIM.push(...KEYS);
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera' && !ks.includes('spinAmt')) ks.push(...KEYS);
  GROUPS.push(['Spin blur', KEYS]);
  const on = o => Math.abs(+o.spinAmt || 0) > .05;
  (window.FINISH_WANTS ||= []).push(L => on(L.p) || !!L.keys.spinAmt?.length);
  function apply(A, rg, o, box) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const W = rg.w, H = rg.h, img = A.c.getImageData(rg.x, rg.y, W, H), D = img.data, src = new Float32Array(W * H * 4);
    for (let i = 0; i < W * H; i++) { const a = D[i * 4 + 3] / 255; src[i * 4] = D[i * 4] * a; src[i * 4 + 1] = D[i * 4 + 1] * a; src[i * 4 + 2] = D[i * 4 + 2] * a; src[i * 4 + 3] = a; }
    const cx = box.x + box.w * (o.spinX ?? 50) / 100 - rg.x, cy = box.y + box.h * (o.spinY ?? 50) / 100 - rg.y;
    const span = Math.min(360, Math.abs(+o.spinAmt)) * Math.PI / 180 * Math.sign(+o.spinAmt), reach = +o.spinR > 0 ? Math.min(box.w, box.h) / 2 * +o.spinR / 100 : Infinity, fade = reach * .15;
    // worked in rings: the part within reach laid out by distance and angle, each ring blurred round itself (a running
    // sum, so a whole turn costs no more than a little one), then laid back
    const far = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy));
    const Rmax = Math.min(far, reach + fade), Nr = Math.ceil(Rmax) + 2, Nt = Math.max(64, Math.ceil(2 * Math.PI * Rmax)), P = new Float32Array(Nr * Nt * 4);
    const cosT = new Float32Array(Nt), sinT = new Float32Array(Nt); for (let t = 0; t < Nt; t++) { cosT[t] = Math.cos(2 * Math.PI * t / Nt); sinT[t] = Math.sin(2 * Math.PI * t / Nt); }
    const bil = (sx, sy, out, o) => { const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
      for (const [xx, yy, w] of [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]]) {
        if (w <= 0 || xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = (yy * W + xx) * 4; out[o] += src[j] * w; out[o + 1] += src[j + 1] * w; out[o + 2] += src[j + 2] * w; out[o + 3] += src[j + 3] * w; } };
    const wOf = r => r <= reach ? 1 : r >= reach + fade ? 0 : 1 - (r - reach) / fade;
    const row = new Float32Array((Nt + 1) * 4);
    for (let ri = 0; ri < Nr; ri++) {
      const o = ri * Nt * 4; for (let t = 0; t < Nt; t++) bil(cx + ri * cosT[t] - .5, cy + ri * sinT[t] - .5, P, o + t * 4);
      const hw = Math.round(Math.abs(span * wOf(ri)) / (2 * Math.PI) * Nt / 2); if (hw < 1) continue;
      // a running sum round the ring
      row.fill(0); for (let t = 0; t < Nt; t++) for (let c = 0; c < 4; c++) row[(t + 1) * 4 + c] = row[t * 4 + c] + P[o + t * 4 + c];
      const tot = c => row[Nt * 4 + c], span2 = 2 * hw + 1, sum = (a, b, c) => row[b * 4 + c] - row[a * 4 + c];
      const out = new Float32Array(Nt * 4);
      for (let t = 0; t < Nt; t++) { const a = t - hw, b = t + hw + 1;
        for (let c = 0; c < 4; c++) { let v; if (span2 >= Nt) v = tot(c) * span2 / Nt; else if (a < 0) v = sum(0, b, c) + sum(Nt + a, Nt, c); else if (b > Nt) v = sum(a, Nt, c) + sum(0, b - Nt, c); else v = sum(a, b, c); out[t * 4 + c] = v / span2; } }
      P.set(out, o);
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = x + .5 - cx, dy = y + .5 - cy, r = Math.hypot(dx, dy); if (r >= Rmax - 1 || wOf(r) <= 0) continue;
      let th = Math.atan2(dy, dx) / (2 * Math.PI) * Nt; if (th < 0) th += Nt;
      const r0 = Math.floor(r), t0 = Math.floor(th) % Nt, t1 = (t0 + 1) % Nt, fr = r - r0, ft = th - Math.floor(th), i = (y * W + x) * 4;
      let R = 0, G = 0, B = 0, Al = 0;
      for (const [rr, tt, w] of [[r0, t0, (1 - fr) * (1 - ft)], [r0, t1, (1 - fr) * ft], [r0 + 1, t0, fr * (1 - ft)], [r0 + 1, t1, fr * ft]]) { const j = (rr * Nt + tt) * 4; R += P[j] * w; G += P[j + 1] * w; B += P[j + 2] * w; Al += P[j + 3] * w; }
      if (Al > 1e-4) { D[i] = R / Al; D[i + 1] = G / Al; D[i + 2] = B / Al; D[i + 3] = Math.round(Math.min(1, Al) * 255); } else D[i + 3] = 0;
    }
    A.c.putImageData(img, rg.x, rg.y);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  LIVE.ops.spin_blur = a => {
    const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer) || (a?.layer == null ? cur() : null); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    if (!PROPS[L.type]?.includes('spinAmt')) throw new Error(`${L.name} cannot take a spin blur`);
    const num = (v, lo, hi) => Math.max(lo, Math.min(hi, +v || 0));
    if (a.spin != null) L.p.spinAmt = num(a.spin, -360, 360); if (a.middle_x != null) L.p.spinX = num(a.middle_x, -100, 200);
    if (a.middle_y != null) L.p.spinY = num(a.middle_y, -100, 200); if (a.reach != null) L.p.spinR = num(a.reach, 0, 400);
    commit(); refresh();
    return { ok: true, layer: L.id, spin: L.p.spinAmt, middle_x: L.p.spinX, middle_y: L.p.spinY, reach: L.p.spinR };
  };
  return { apply, on };
})();
