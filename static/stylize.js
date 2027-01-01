// Stylize: four classic picture filters on any picture, clip, text, shape or adjustment layer. Solarize turns the
// brightest tones back towards dark, as film flashed with light in the darkroom does; Find edges leaves the picture's
// edges as coloured lines on white, like a drawing; Glowing edges leaves them glowing on black, like neon; Relief
// presses the picture into metal or paper, lit from the angle given. Amount mixes it with the picture, Detail sets how
// fine an edge counts, Angle where Relief's light comes from. Agents use stylize.
const Stylize = (() => {
  const KIND = [['none', 'None'], ['solarize', 'Solarize'], ['edges', 'Find edges'], ['neon', 'Glowing edges'], ['relief', 'Relief']];
  const KEYS = ['styKind', 'styAmt', 'styDetail', 'styAngle'];
  Object.assign(DEFAULTS, { styKind: 'none', styAmt: 100, styDetail: 50, styAngle: 135 });
  Object.assign(LABEL, { styKind: 'Stylize', styAmt: 'Amount %', styDetail: 'Detail %', styAngle: 'Light from °' });
  FRAME_CHOICES.styKind = KIND;
  for (const [t, ks] of Object.entries(PROPS)) if ((ks.includes('blur') && t !== 'group' && t !== 'camera' || t === 'adjust') && !ks.includes('styKind')) ks.push(...KEYS);
  GROUPS.push(['Stylize', KEYS]); ANIM.push('styAmt', 'styDetail', 'styAngle');
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => (L.p.styKind || 'none') !== 'none' && (k !== 'styAngle' || L.p.styKind === 'relief') && (k !== 'styDetail' || L.p.styKind !== 'solarize');
  const on = o => o.styKind && o.styKind !== 'none' && +o.styAmt > 0;
  (window.FINISH_WANTS ||= []).push(L => (L.p.styKind || 'none') !== 'none');
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  function apply(A, rg, o) {
    const W = rg.w, H = rg.h; if (W < 3 || H < 3) return;
    const img = A.c.getImageData(rg.x, rg.y, W, H), d = img.data, src = new Uint8ClampedArray(d), amt = Math.max(0, Math.min(100, num(o.styAmt, 100))) / 100, kind = o.styKind;
    if (kind === 'solarize') {
      for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) { const v = src[i + c], s = v > 128 ? 255 - v : v; d[i + c] = v + (s * 2 - v) * amt; }
      A.c.putImageData(img, rg.x, rg.y); return;
    }
    // brightness, a little smoothed so that grain does not count as an edge (less so as Detail goes up)
    const n = W * H, L = new Float32Array(n), det = Math.max(0, Math.min(100, num(o.styDetail, 50))) / 100, R = Math.max(0, Math.round((1 - det) * 2));
    for (let p = 0, i = 0; p < n; p++, i += 4) L[p] = (.299 * src[i] + .587 * src[i + 1] + .114 * src[i + 2]) * src[i + 3] / 255;
    if (R) { const t = new Float32Array(n); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let k = -R; k <= R; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += L[y * W + xx]; c++; } } t[y * W + x] = s / c; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let k = -R; k <= R; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s += t[yy * W + x]; c++; } } L[y * W + x] = s / c; } }
    const at = (x, y) => L[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))], gain = .5 + det * 2.5;
    const a = num(o.styAngle, 135) * Math.PI / 180, lx = Math.cos(a), ly = -Math.sin(a);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1), gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      const i = (y * W + x) * 4, m = Math.min(1, Math.hypot(gx, gy) / 255 * gain); let r, g, b;
      if (kind === 'edges') { r = 255 - m * (255 - src[i] * .6); g = 255 - m * (255 - src[i + 1] * .6); b = 255 - m * (255 - src[i + 2] * .6); }
      else if (kind === 'neon') { const k = Math.min(1, m * 1.4); r = Math.min(255, src[i] * k * 1.5 + 30 * k); g = Math.min(255, src[i + 1] * k * 1.5 + 30 * k); b = Math.min(255, src[i + 2] * k * 1.5 + 30 * k); }
      else { const e = 128 + (gx * lx + gy * ly) * .5 * gain; r = g = b = Math.max(0, Math.min(255, e)); }
      d[i] = src[i] + (r - src[i]) * amt; d[i + 1] = src[i + 1] + (g - src[i + 1]) * amt; d[i + 2] = src[i + 2] + (b - src[i + 2]) * amt;
    }
    A.c.putImageData(img, rg.x, rg.y);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  Object.assign(LIVE.ops, {
    stylize: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('styKind')) throw new Error(`${L.name} cannot be stylized`);
      const kinds = KIND.map(q => q[0]); if (a.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      for (const [k, lo, hi] of [['amount', 0, 100], ['detail', 0, 100]]) if (a[k] != null && !(+a[k] >= lo && +a[k] <= hi)) throw new Error(`${k} is ${lo} to ${hi}`);
      commit(); const set = { styKind: a.kind ?? (L.p.styKind && L.p.styKind !== 'none' ? undefined : 'edges'), styAmt: a.amount, styDetail: a.detail, styAngle: a.angle };
      for (const [k2, v] of Object.entries(set)) if (v != null) L.p[k2] = v; refresh(true);
      return { ok: true, layer: L.name, kind: L.p.styKind, amount: L.p.styAmt };
    },
  });
  return { apply, on, KIND };
})();
