// Texture: a layer printed or painted onto a surface, under Texture in its panel. Canvas and Burlap are woven,
// Paper has its grain and fibres, Brick its courses and mortar, Sandstone a fine grit, and Picture takes the relief
// from any picture in the project (right-click the layer, Texture picture). The surface's bumps catch the light from
// Light from° and shade the layer as they would its paint or ink: Relief % is how deep they are, Scale % how big, and
// the surface is fixed to the layer, so it moves and turns with it. Agents use texture.
const Texturize = (() => {
  const KIND = [['none', 'None'], ['canvas', 'Canvas'], ['burlap', 'Burlap'], ['paper', 'Paper'], ['brick', 'Brick'], ['sand', 'Sandstone'], ['picture', 'Picture']];
  const KEYS = ['texKind', 'texAmt', 'texScale', 'texAngle', 'texSeed'];
  Object.assign(DEFAULTS, { texKind: 'none', texAmt: 50, texScale: 100, texAngle: 120, texSeed: 1, texPic: '' });
  Object.assign(LABEL, { texKind: 'Texture', texAmt: 'Relief %', texScale: 'Scale %', texAngle: 'Light from °', texSeed: 'Variation' });
  FRAME_CHOICES.texKind = KIND;
  for (const [t, ks] of Object.entries(PROPS)) if ((ks.includes('blur') && t !== 'group' && t !== 'camera' || t === 'adjust') && !ks.includes('texKind')) ks.push(...KEYS, 'texPic');
  GROUPS.push(['Texture', KEYS]); ANIM.push('texAmt', 'texScale', 'texAngle');
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => (L.p.texKind || 'none') !== 'none' && (k !== 'texSeed' || !['canvas', 'picture'].includes(L.p.texKind));
  const on = o => o.texKind && o.texKind !== 'none';
  (window.FINISH_WANTS ||= []).push(L => (L.p.texKind || 'none') !== 'none');
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const T = 256;   // a surface is one tile this many texture pixels across, repeated without a seam
  const hash = (i, j, s) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  // smooth noise that wraps at the tile's edge, CELLS across
  const wrapNoise = (x, y, cells, s) => { const c = T / cells, fx = x / c, fy = y / c, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const q = (ii, jj) => hash(((ii % cells) + cells) % cells, ((jj % cells) + cells) % cells, s);
    return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
  const fbm = (x, y, cells, s, oct) => { let v = 0, amp = .5, n = 0; for (let o = 0; o < oct; o++) { v += amp * wrapNoise(x, y, cells << o, s + o * 13); n += amp; amp *= .5; } return v / n; };
  const HEIGHT = new Map();
  function height(kind, seed, pic) {
    const key = `${kind}|${seed}|${kind === 'picture' ? pic + '|' + (S.assets?.[pic]?.src?.length || 0) : ''}`; if (HEIGHT.has(key)) return HEIGHT.get(key);
    const h = new Float32Array(T * T);
    if (kind === 'picture') {
      const im = typeof imageFor === 'function' && pic ? imageFor(pic) : null; if (!im || !im.complete || !im.naturalWidth) return null;
      const c = document.createElement('canvas'); c.width = T; c.height = T; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, T, T);
      const d = g.getImageData(0, 0, T, T).data; for (let i = 0; i < T * T; i++) h[i] = (.2126 * d[i * 4] + .7152 * d[i * 4 + 1] + .0722 * d[i * 4 + 2]) / 255;
    } else for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      let v;
      if (kind === 'canvas' || kind === 'burlap') {
        // a plain weave: threads over and under in a checker, each a rounded ridge along its own way, a little uneven
        const p = kind === 'canvas' ? 8 : 16, ci = Math.floor(x / p), cj = Math.floor(y / p), fx = (x % p) / p, fy = (y % p) / p, over = (ci + cj) % 2 === 0;
        const ridge = over ? Math.sin(Math.PI * fy) * (.75 + .25 * Math.sin(Math.PI * fx)) : Math.sin(Math.PI * fx) * (.75 + .25 * Math.sin(Math.PI * fy));
        const slub = fbm(x, y, kind === 'canvas' ? 16 : 8, seed * 7 + 3, 3);
        v = ridge * (kind === 'canvas' ? .8 : .65) + slub * (kind === 'canvas' ? .2 : .35);
      } else if (kind === 'paper') {
        // grain, and fibres laid in it at all angles
        const fib = Math.abs(fbm(x * .9 + y * .45, y * .9 - x * .45, 32, seed * 5 + 1, 2) - .5) * 2;
        v = fbm(x, y, 64, seed * 11 + 2, 3) * .65 + (1 - fib) * .35;
      } else if (kind === 'brick') {
        // courses of bricks, every other course half a brick along, in mortar, each brick a little rough
        const bh = 32, bw = 64, row = Math.floor(y / bh), xo = (x + (row % 2 ? bw / 2 : 0)) % bw, yo = y % bh, m = 3;
        const edge = Math.min(xo, bw - xo, yo, bh - yo), face = clamp((edge - m) / 3, 0, 1);
        v = face * (.75 + .25 * fbm(x, y, 32, seed * 3 + 5, 3)) + (1 - face) * .1 * fbm(x, y, 64, seed, 2);
      } else v = fbm(x, y, 64, seed * 13 + 7, 4) * .7 + hash(x, y, seed) * .3;
      h[y * T + x] = v;
    }
    HEIGHT.set(key, h); if (HEIGHT.size > 8) HEIGHT.delete(HEIGHT.keys().next().value); return h;
  }
  // the light on each point of the tile: its slope against the light, less what the flat surface would get
  const SHADE = new Map();
  function shade(kind, seed, pic, angle) {
    const key = `${kind}|${seed}|${pic}|${Math.round(angle)}`; if (SHADE.has(key)) return SHADE.get(key);
    const h = height(kind, seed, pic); if (!h) return null;
    const a = angle * Math.PI / 180, lx = Math.cos(a), ly = -Math.sin(a), out = new Float32Array(T * T), depth = 6;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const gx = (h[y * T + (x + 1) % T] - h[y * T + (x + T - 1) % T]) * depth, gy = (h[((y + 1) % T) * T + x] - h[((y + T - 1) % T) * T + x]) * depth;
      // a normal (-gx, -gy, 1) lit from above at 45° along the light's way; flat gets 0
      const n = Math.hypot(gx, gy, 1); out[y * T + x] = ((-gx * lx - gy * ly + 1) / n - 1) * 1.1 - (1 - h[y * T + x]) * .12;
    }
    // the layer keeps its own colour on the whole: the bumps only move light about
    let m = 0; for (let i = 0; i < T * T; i++) m += out[i]; m /= T * T; for (let i = 0; i < T * T; i++) out[i] -= m;
    SHADE.set(key, out); if (SHADE.size > 8) SHADE.delete(SHADE.keys().next().value); return out;
  }
  function apply(A, rg, o, box, k, L) {
    const x0 = Math.max(0, Math.floor(rg.x)), y0 = Math.max(0, Math.floor(rg.y)), w = Math.min(A.cv.width - x0, Math.ceil(rg.w)), h = Math.min(A.cv.height - y0, Math.ceil(rg.h)); if (w < 1 || h < 1) return;
    const amt = clamp(num(o.texAmt, 50), 0, 200) / 100; if (!amt) return;
    const sh = shade(o.texKind, Math.round(num(o.texSeed, 1)), L?.p?.texPic || '', num(o.texAngle, 120) + num(o.rotation, 0)); if (!sh) return;
    // texture pixels per canvas pixel: the surface fixed to the layer's box, turned with the layer
    const per = 1 / Math.max(.05, clamp(num(o.texScale, 100), 5, 2000) / 100 * k * (typeof S !== 'undefined' && S.h ? S.h / 1080 : 1));
    const r = -num(o.rotation, 0) * Math.PI / 180, cr = Math.cos(r), sr = Math.sin(r), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const img = A.c.getImageData(x0, y0, w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i4 = (y * w + x) * 4; if (!d[i4 + 3]) continue;
      const px = x + x0 - cx, py = y + y0 - cy, u = (px * cr - py * sr) * per + T * 64, v = (px * sr + py * cr) * per + T * 64;
      const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv, a0 = iu % T, a1 = (a0 + 1) % T, b0 = (iv % T) * T, b1 = ((iv + 1) % T) * T;
      const s = (sh[b0 + a0] * (1 - fu) + sh[b0 + a1] * fu) * (1 - fv) + (sh[b1 + a0] * (1 - fu) + sh[b1 + a1] * fu) * fv, f = 1 + s * amt;
      // a lit bump lifts the colour towards white a little, a shaded one darkens it
      for (let c = 0; c < 3; c++) { const vv = d[i4 + c]; d[i4 + c] = f >= 1 ? vv + (255 - vv) * (f - 1) * .55 + vv * (f - 1) * .25 : vv * f; }
    }
    A.c.putImageData(img, x0, y0);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  const pictures = () => Object.entries(S.assets || {}).filter(([, a]) => !a.kind && a.src).map(([id, a]) => [id, a.name || 'Picture']);
  (window.LAYER_MENU ||= []).push(L => {
    if (!PROPS[L?.type]?.includes('texKind')) return [];
    const ps = pictures(); if (!ps.length) return [];
    return [{ label: 'Texture picture', sub: ps.map(([id, n]) => ({ label: n, check: L.p.texKind === 'picture' && L.p.texPic === id, act: () => { commit(); L.p.texKind = 'picture'; L.p.texPic = id; refresh(true); } })) }];
  });
  Object.assign(LIVE.ops, {
    texture: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('texKind')) throw new Error(`${L.name} cannot take a texture`);
      const kinds = KIND.map(q => q[0]); if (a.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      let pic;
      if (a.picture != null) { const hit = pictures().find(([id, n]) => id === String(a.picture) || n === a.picture) || (() => { const P = S.layers.find(l => l.type === 'image' && (String(l.id) === String(a.picture) || l.name === a.picture)); return P ? [P.p.asset] : null; })();
        if (!hit) throw new Error(`No picture ${JSON.stringify(a.picture)}`); pic = hit[0]; }
      if ((a.kind === 'picture' || (a.kind == null && L.p.texKind === 'picture')) && !pic && !L.p.texPic) throw new Error('a picture texture needs picture');
      for (const [k2, lo, hi] of [['relief', 0, 200], ['scale', 5, 2000], ['angle', -360, 360]]) if (a[k2] != null && !(+a[k2] >= lo && +a[k2] <= hi)) throw new Error(`${k2} is ${lo} to ${hi}`);
      commit(); const set = { texKind: a.kind ?? (pic ? 'picture' : on(L.p) ? undefined : 'canvas'), texPic: pic, texAmt: a.relief, texScale: a.scale, texAngle: a.angle, texSeed: a.variation };
      for (const [k2, v] of Object.entries(set)) if (v != null) { delete L.keys[k2]; L.p[k2] = v; } refresh(true);
      return { ok: true, layer: L.name, kind: L.p.texKind, relief: L.p.texAmt ?? 50, picture: L.p.texKind === 'picture' ? S.assets[L.p.texPic]?.name : undefined };
    },
  });
  return { apply, on, KIND, height };
})();
