// Three transitions with ragged edges, made from a pattern rather than a straight line: Ink (the layer comes or goes in
// spreading blots, as ink in water), Burn (it burns away from scattered spots, a glowing orange edge eating through it
// with a charred rim) and Rough wipe (a wipe in the direction picked whose edge is torn, like paper). Each is worked
// out so that the share of the layer gone grows evenly with the transition. They work on any layer or clip, going out
// or coming in, at any length. Agents set them with set_transition ink, burn or roughwipe.
const RoughWipes = (() => {
  const K = window.TRANSITION_KINDS || (window.TRANSITION_KINDS = {});
  let LAST = null;
  const note = kind => (o, tr, p, L, t) => { LAST = { id: L.id, t, kind, q: 1 - tr.p, dir: tr.dir || 'left' }; };
  K.ink = { label: 'Ink', shape: note('ink') };
  K.burn = { label: 'Burn', shape: note('burn') };
  K.roughwipe = { label: 'Rough wipe', directed: true, shape: note('roughwipe') };
  const KINDS = ['ink', 'burn', 'roughwipe'];
  for (const k of KINDS) { if (typeof TRANSITIONS !== 'undefined' && !TRANSITIONS.some(([x]) => x === k)) TRANSITIONS.push([k, K[k].label]); if (K[k].directed && typeof TR_DIRECTED !== 'undefined') TR_DIRECTED.add(k); }
  (window.FINISH_WANTS ||= []).push(L => KINDS.includes(L.tin?.kind) || KINDS.includes(L.tout?.kind));
  // smooth noise in 0..1, a few sizes on top of each other
  const hash = (x, y, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vnoise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };
  const fbm = (x, y, s, oct) => { let v = 0, amp = .5, n = 0; for (let o = 0; o < oct; o++) { v += amp * vnoise(x, y, s + o * 17); n += amp; x *= 2.03; y *= 2.03; amp *= .5; } return v / n; };
  // each kind's pattern over a W x H grid, made even: each value is the share of the grid below it, so that a
  // transition halfway through has taken half the layer
  const PAT = new Map();
  function pattern(kind, dir, W, H) {
    const key = [kind, dir, W, H].join('|'); if (PAT.has(key)) return PAT.get(key);
    const P = new Float32Array(W * H), sc = 4 / Math.max(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v;
      if (kind === 'ink') v = fbm(x * sc * 1.2, y * sc * 1.2, 11, 5);
      else if (kind === 'burn') { const n = fbm(x * sc * 1.6, y * sc * 1.6, 23, 5); v = n * .8 + vnoise(x * sc * 9, y * sc * 9, 5) * .2; }
      else { const along = dir === 'right' ? x / W : dir === 'left' ? 1 - x / W : dir === 'down' ? y / H : 1 - y / H; v = along + (fbm(x * sc * 3, y * sc * 3, 31, 5) - .5) * .28; }
      P[y * W + x] = v;
    }
    const idx = Array.from(P.keys()).sort((a, b) => P[a] - P[b]), E = new Float32Array(W * H); idx.forEach((i, r) => { E[i] = r / (idx.length - 1); });
    PAT.set(key, E); if (PAT.size > 8) PAT.delete(PAT.keys().next().value); return E;
  }
  const MASK = document.createElement('canvas'), EDGE = document.createElement('canvas'), CHAR = document.createElement('canvas');
  const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  function apply(A, rg, o, box, k, L, t) {
    const m = LAST; LAST = null; if (!m || m.id !== L.id || Math.abs(m.t - t) > 1e-9 || box.w < 2 || box.h < 2) return;
    const q = clamp(m.q); if (q <= 0) return;
    const W = A.cv.width, H = A.cv.height, fx = Math.max(0, Math.floor(box.x)), fy = Math.max(0, Math.floor(box.y)), fw = Math.min(W, Math.ceil(box.x + box.w)) - fx, fh = Math.min(H, Math.ceil(box.y + box.h)) - fy; if (fw < 2 || fh < 2) return;
    // the pattern on a grid about 320 across, stretched over the box with smoothing, so its edge is soft
    const gw = Math.max(8, Math.min(320, Math.round(fw / 3))), gh = Math.max(8, Math.round(gw * fh / fw)), P = pattern(m.kind, m.dir, gw, gh);
    const soft = m.kind === 'roughwipe' ? .012 : .02, lo = q * (1 + 2 * soft) - soft;
    for (const c of [MASK, EDGE, CHAR]) if (c.width !== gw || c.height !== gh) { c.width = gw; c.height = gh; }
    const mg = MASK.getContext('2d'), im = mg.createImageData(gw, gh), d = im.data, burn = m.kind === 'burn', eg = burn ? EDGE.getContext('2d') : null, ei = burn ? eg.createImageData(gw, gh) : null, e = ei?.data, cg = burn ? CHAR.getContext('2d') : null, ci = burn ? cg.createImageData(gw, gh) : null, cd = ci?.data;
    for (let i = 0; i < gw * gh; i++) {
      const v = P[i], keep = clamp((v - lo) / soft * .5 + .5); d[i * 4 + 3] = Math.round(keep * 255);
      // burning: a glow just outside what is left, and the edge of what is left charred
      if (burn) { const g = Math.exp(-(((v - lo) / .022) ** 2)), ch = clamp(1 - (v - lo) / .05); const p = i * 4;
        e[p] = 255; e[p + 1] = Math.round(120 + 110 * g); e[p + 2] = Math.round(40 + 160 * g * g); e[p + 3] = Math.round(255 * clamp(g * 1.4) * (q < .98 ? 1 : 0)); cd[p] = 26; cd[p + 1] = 12; cd[p + 2] = 4; cd[p + 3] = Math.round(255 * .8 * ch * keep); }
    }
    mg.putImageData(im, 0, 0);
    const a = A.c; a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.imageSmoothingEnabled = true; a.imageSmoothingQuality = 'high';
    // the charred rim first (darkening what stays near the edge), then what is gone taken away, then the glow
    if (burn) { cg.putImageData(ci, 0, 0); a.globalCompositeOperation = 'source-atop'; a.drawImage(CHAR, fx, fy, fw, fh); }
    a.globalCompositeOperation = 'destination-in'; a.drawImage(MASK, fx, fy, fw, fh);
    // (outside the box nothing of the layer is left either)
    a.globalCompositeOperation = 'destination-out'; a.fillStyle = '#000'; a.beginPath(); a.rect(0, 0, W, H); a.rect(fx, fy, fw, fh); a.fill('evenodd');
    if (burn) { eg.putImageData(ei, 0, 0); a.globalCompositeOperation = 'lighter'; a.drawImage(EDGE, fx, fy, fw, fh); }
    a.restore();
  }
  (window.BOX_FIXES ||= []).push({ on: () => !!LAST, apply });
  return { kinds: KINDS, pattern };
})();
