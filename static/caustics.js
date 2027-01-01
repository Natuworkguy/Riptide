// Caustics: the dancing net of light that water throws onto what is under or beside it, a pool's floor, a diver, a
// hull, the wall of an aquarium, under Caustics in a layer's panel (or over everything with an adjustment layer).
// Caustics % is how bright the light is, Size px how big its cells are, Speed % how fast the water moves (0 holds
// it), and Colour the light's colour. The net is fixed to the layer and lies only on it, brightest on its bright
// parts as light is. Agents use caustics.
const Caustics = (() => {
  const KEYS = ['causAmt', 'causSize', 'causSpeed', 'causColor', 'causSeed'];
  Object.assign(DEFAULTS, { causAmt: 0, causSize: 220, causSpeed: 100, causColor: '#d8f4ff', causSeed: 1 });
  Object.assign(LABEL, { causAmt: 'Caustics %', causSize: 'Size px', causSpeed: 'Speed %', causColor: 'Light colour', causSeed: 'Variation' });
  for (const [t, ks] of Object.entries(PROPS)) if ((ks.includes('blur') && t !== 'group' && t !== 'camera' || t === 'adjust') && !ks.includes('causAmt')) ks.push(...KEYS);
  if (typeof COLORS !== 'undefined' && Array.isArray(COLORS) && !COLORS.includes('causColor')) COLORS.push('causColor');
  GROUPS.push(['Caustics', KEYS]); ANIM.push('causAmt', 'causSize', 'causSpeed');
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => +L.p.causAmt > 0 || !!L.keys?.causAmt?.length;
  const on = o => +o.causAmt > 0;
  (window.FINISH_WANTS ||= []).push(L => +L.p.causAmt > 0 || !!L.keys?.causAmt?.length);
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); const v = m ? parseInt(m[1], 16) : 0xd8f4ff; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  // the light at a point of the water (in turns of 2π) at a time: the water's surface bent over itself a few
  // times, its lines of focus where the bends meet
  function light(px, py, tt) {
    let ix = px, iy = py, c = 1; const inten = .005;
    for (let n = 0; n < 5; n++) {
      const t = tt * (1 - 3.5 / (n + 1)), nx = px + Math.cos(t - ix) + Math.sin(t + iy), ny = py + Math.sin(t - iy) + Math.cos(t + ix); ix = nx; iy = ny;
      c += 1 / Math.hypot(px / (Math.sin(ix + t) / inten), py / (Math.cos(iy + t) / inten));
    }
    c /= 5; c = 1.17 - Math.pow(c, 1.4); return Math.min(1, Math.pow(Math.max(0, c), 8));
  }
  const G = document.createElement('canvas');
  function apply(A, rg, o, box, k, L, t) {
    const x0 = Math.max(0, Math.floor(rg.x)), y0 = Math.max(0, Math.floor(rg.y)), w = Math.min(A.cv.width - x0, Math.ceil(rg.w)), h = Math.min(A.cv.height - y0, Math.ceil(rg.h)); if (w < 2 || h < 2) return;
    const amt = clamp(num(o.causAmt, 0), 0, 300) / 100, size = Math.max(8, num(o.causSize, 220)) * k * (typeof S !== 'undefined' && S.h ? S.h / 1080 : 1);
    const tt = (t || 0) * .5 * clamp(num(o.causSpeed, 100), 0, 1000) / 100 + 23 + num(o.causSeed, 1) * 17.3;
    // worked out on a coarser grid and smoothed up: the net's lines are a few pixels wide anyway
    const st = Math.max(2, Math.min(4, Math.round(size / 40))), gw = Math.ceil(w / st) + 1, gh = Math.ceil(h / st) + 1;
    if (G.width !== gw || G.height !== gh) { G.width = gw; G.height = gh; }
    const g = new Float32Array(gw * gh), ox = (x0 - box.x) / size, oy = (y0 - box.y) / size, du = st / size;
    // two nets at sizes and angles that never line up, so the pattern does not repeat, their light added
    const c2 = Math.cos(.65), s2 = Math.sin(.65);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const u = ox + i * du, v = oy + j * du;
      g[j * gw + i] = light(u / 2.6 * 6.2832 - 250, v / 2.6 * 6.2832 - 250, tt) + .8 * light((u * c2 - v * s2) / 3.3 * 6.2832 + 40, (u * s2 + v * c2) / 3.3 * 6.2832 + 90, tt * .83 + 7); }
    const [cr, cg, cb] = hex(o.causColor), img = A.c.getImageData(x0, y0, w, h), d = img.data;
    for (let y = 0; y < h; y++) { const fy = y / st, j = Math.floor(fy), v = fy - j;
      for (let x = 0; x < w; x++) { const i4 = (y * w + x) * 4; if (!d[i4 + 3]) continue; const fx = x / st, i = Math.floor(fx), u = fx - i, q = j * gw + i;
        const l = ((g[q] * (1 - u) + g[q + 1] * u) * (1 - v) + (g[q + gw] * (1 - u) + g[q + gw + 1] * u) * v) * amt;
        // added as light: more where the surface under it is light, a little even on the dark
        const lum = (.2126 * d[i4] + .7152 * d[i4 + 1] + .0722 * d[i4 + 2]) / 255, m = l * 1.4 * (.35 + .65 * lum);
        d[i4] = Math.min(255, d[i4] + cr * m); d[i4 + 1] = Math.min(255, d[i4 + 1] + cg * m); d[i4 + 2] = Math.min(255, d[i4 + 2] + cb * m); } }
    A.c.putImageData(img, x0, y0);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  Object.assign(LIVE.ops, {
    caustics: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('causAmt')) throw new Error(`${L.name} cannot take caustics`);
      if (a.amount != null && !(+a.amount >= 0 && +a.amount <= 300)) throw new Error('amount is 0 to 300');
      if (a.size != null && !(+a.size >= 8 && +a.size <= 5000)) throw new Error('size is 8 to 5000 px');
      if (a.speed != null && !(+a.speed >= 0 && +a.speed <= 1000)) throw new Error('speed is 0 to 1000');
      if (a.color != null && !/^#[0-9a-f]{6}$/i.test(a.color)) throw new Error('color is a colour such as #d8f4ff');
      commit(); const set = { causAmt: a.amount ?? (on(L.p) ? undefined : 60), causSize: a.size, causSpeed: a.speed, causColor: a.color, causSeed: a.variation };
      for (const [k2, v] of Object.entries(set)) if (v != null) { delete L.keys[k2]; L.p[k2] = typeof v === 'string' ? v : +v; } refresh(true);
      return { ok: true, layer: L.name, amount: L.p.causAmt, size: L.p.causSize ?? 220, speed: L.p.causSpeed ?? 100 };
    },
  });
  if (typeof COMMANDS !== 'undefined') COMMANDS.push({ group: 'Colour', label: 'Water light (caustics) over the whole frame', keys: [], run: () => { commit(); const L = makeLayer('adjust', { ...(typeof NEW_LAYER !== 'undefined' ? NEW_LAYER.adjust || {} : {}), x: S.w / 2, y: S.h / 2, w: S.w, h: S.h }, 'Caustics'); L.p.causAmt = 60; sel = L.id; refresh(true); } });
  return { apply, on, light };
})();
