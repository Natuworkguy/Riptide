// Replace the sky of a clip: the sky is found on every frame the way it is on a photo (smooth, sky-coloured parts
// joined to the top, stopped by hills, roofs and trees, its border worked out from the colours either side), each
// frame's answer evened with its neighbours so the edge doesn't flicker, and kept as one picture of outlines in the
// media. A new sky goes in over the clip and a silent copy of the clip that shows only the ground goes over the sky,
// so it is the clip's own sky that is replaced. With Follow the camera the new sky moves as the camera pans and tilts,
// read from how the ground moves from frame to frame, and is made big enough to cover the whole move. The clip is lit a little by its new sky, as a photo is.
const SkyClip = (() => {
  const tick = () => new Promise(r => setTimeout(r));
  const ctx = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
  // how far the picture moved from A to B (small grey frames), by the ground only: the shift that matches best
  function shiftOf(A, B, MA, MB, w, h, R = 10) {
    const E = new Float64Array((2 * R + 1) ** 2).fill(Infinity), at = (dx, dy) => E[(dy + R) * (2 * R + 1) + dx + R];
    let best = [0, 0], be = Infinity;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { let e = 0, n = 0;
      for (let y = R; y < h - R; y += 2) for (let x = R; x < w - R; x += 2) { const i = y * w + x, j = (y + dy) * w + x + dx; if (MA[i] > .3 || MB[j] > .3) continue; e += Math.abs(A[i] - B[j]); n++; }
      if (n > 50) { E[(dy + R) * (2 * R + 1) + dx + R] = e / n; if (e / n < be) { be = e / n; best = [dx, dy]; } } }
    // to a part of a pixel, by the bend of the match either side
    const sub = (m, c, p) => { const d = m - 2 * c + p; return Number.isFinite(d) && d > 1e-9 ? Math.max(-.5, Math.min(.5, (m - p) / (2 * d))) : 0; };
    const [bx, by] = best, c = at(bx, by);
    return [bx + (Math.abs(bx) < R ? sub(at(bx - 1, by), c, at(bx + 1, by)) : 0), by + (Math.abs(by) < R ? sub(at(bx, by - 1), c, at(bx, by + 1)) : 0)];
  }
  async function replace(V, { sky = 'blue', lighting = 50, feather = 1, follow = true } = {}, say = status) {
    if (V?.type !== 'video') throw new Error('Pick a clip');
    const F = await RotoClip.grab(V, 12, f => say(`Reading ${V.name}… ${Math.round(f / .4 * 100)}%`)), { list, W, H } = F, n = list.length;
    // the sky on each frame
    const skies = [], [fc, fg] = ctx(W, H);
    for (let i = 0; i < n; i++) { fg.putImageData(new ImageData(list[i].rgba, W, H), 0, 0); const S0 = SkyReplace.findSky(fc); skies.push(SkyReplace.softMask(fc, S0, W, H, Math.max(0, +feather || 0)).alpha);
      if (i % 4 === 0) { say(`Finding the sky… ${Math.round(100 * (i + 1) / n)}%`); await tick(); } }
    const share = skies.reduce((s, A) => s + A.reduce((a, v) => a + v, 0) / (W * H), 0) / n;
    if (share < .02) throw new Error(`No sky was found in ${V.name}`);
    // evened over time: each frame with half of each neighbour's
    const even = skies.map((A, i) => { const P = skies[Math.max(0, i - 1)], N = skies[Math.min(n - 1, i + 1)], out = new Float32Array(W * H); for (let k = 0; k < W * H; k++) out[k] = (A[k] * 2 + P[k] + N[k]) / 4; return out; });
    // the outlines kept as one picture: white where the ground is (what the copy keeps)
    const cols = Math.max(1, Math.ceil(Math.sqrt(n * H / W))), rows = Math.ceil(n / cols), [ac, ag] = ctx(cols * W, rows * H);
    for (let i = 0; i < n; i++) { const im = new ImageData(W, H), d = im.data, A = even[i]; for (let k = 0; k < W * H; k++) { d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = 255; d[k * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, (1 - A[k] - .35) / .5))); } ag.putImageData(im, (i % cols) * W, Math.floor(i / cols) * H); }
    const blob = cv => new Promise(r => cv.toBlob(r, 'image/png'));
    const [outlines] = await addAssets([new File([await blob(ac)], `${V.name} ground.png`, { type: 'image/png' })]);
    // how the camera moved: frame to frame on the ground, added up
    let moves = null;
    if (follow) { say('Following the camera…'); await tick(); const Q = 2, sw = Math.floor(W / Q), sh = Math.floor(H / Q);
      const grey = d => { const g = new Float32Array(sw * sh); for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let v = 0; for (let b = 0; b < Q; b++) for (let a = 0; a < Q; a++) { const j = ((y * Q + b) * W + x * Q + a) * 4; v += .299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2]; } g[y * sw + x] = v / (Q * Q); } return g; };
      const small = list.map(f => grey(f.rgba)), Ms = even.map(A => { const m = new Float32Array(sw * sh); for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) m[y * sw + x] = A[(y * Q) * W + x * Q]; return m; });
      moves = [[0, 0]]; for (let i = 1; i < n; i++) { const [dx, dy] = shiftOf(small[i - 1], small[i], Ms[i - 1], Ms[i], sw, sh, 12); const p = moves[i - 1]; moves.push([p[0] + dx * Q, p[1] + dy * Q]); if (i % 6 === 0) await tick(); } }
    // the new sky, the clip's shape, with room round it to move
    const mx = moves ? Math.max(...moves.map(m => Math.abs(m[0]))) : 0, my = moves ? Math.max(...moves.map(m => Math.abs(m[1]))) : 0;
    const room = Math.max((W + 2 * mx) / W, (H + 2 * my) / H) * 1.04, SW = Math.round(W * room * 2), SH = Math.round(H * room * 2);
    let skyCanvas, skyAsset = null;
    if (SkyReplace.PALETTES[sky]) skyCanvas = SkyReplace.makeSky(sky, SW, SH);
    else { const P = S.layers.find(l => l.type === 'image' && (l.id === +sky || l.name === sky)); if (!P) throw new Error(`sky is ${SkyReplace.SKIES.map(s => s[0]).join(', ')} or the name of a picture layer`); skyAsset = P.p.asset;
      const si = imageFor(skyAsset), [c, g] = ctx(SW, SH), f = Math.max(SW / si.naturalWidth, SH / si.naturalHeight); g.drawImage(si, (SW - si.naturalWidth * f) / 2, 0, si.naturalWidth * f, si.naturalHeight * f); skyCanvas = c; }
    const skyId = skyAsset || (await addAssets([new File([await blob(skyCanvas)], 'New sky.png', { type: 'image/png' })]))[0];
    commit(); const h0 = hi;
    const o = state(V, time), kx = o.w / W, ky = o.h / H;
    const SL = makeLayer('image', { x: o.x, y: o.y, w: Math.round(o.w * room), h: Math.round(o.h * room), rotation: o.rotation || 0, asset: skyId, radius: 0, strokeWidth: 0 }, 'New sky');
    const X = JSON.parse(JSON.stringify(V)); X.id = uid++; X.name = `${V.name} ground`; X.p.mute = true; X.p.vol = 0; delete X.mask;
    if (linkable(V)) { for (const k of ['x', 'y', 'rotation', 'scale', 'sx', 'sy']) delete X.keys[k]; Object.assign(X.p, { x: 0, y: 0, rotation: 0, scale: 1, sx: 1, sy: 1, link: String(V.id) }); }
    X.p.roto = { asset: outlines, W, H, cols, n, ts: list.map(f => +f.ct.toFixed(4)), box: [0, 0, F.srcW, F.srcH], say: `${n} frames of sky` }; X.p.rotoOn = true; X.p.rotoInvert = false; X.p.rotoFeather = 0;
    for (const L of [SL, X]) { L.in = lin(V); L.out = lout(V); if (V.parent != null) L.parent = V.parent; }
    S.layers = S.layers.filter(L => L !== SL && L !== X); const at = S.layers.indexOf(V); S.layers.splice(at + 1, 0, SL, X);
    // the sky moves as the ground does, at each frame read
    if (moves) for (let i = 0; i < n; i++) { const t = frame(list[i].t); setKey(SL, 'x', t, +(o.x + moves[i][0] * kx).toFixed(2), 'linear'); setKey(SL, 'y', t, +(o.y + moves[i][1] * ky).toFixed(2), 'linear'); }
    // the clip lit a little by its new sky, against the old sky's colour on the first frame
    const amt = Math.max(0, Math.min(100, +lighting || 0)) / 100;
    if (amt > 0) { const d = list[0].rgba, A = even[0]; let r = 0, g = 0, b = 0, m = 0; for (let k = 0; k < W * H; k++) if (A[k] > .8) { r += d[k * 4]; g += d[k * 4 + 1]; b += d[k * 4 + 2]; m++; }
      if (m) { const old = [r / m, g / m, b / m], neu = SkyReplace.meanOf(skyCanvas), lum = c => .299 * c[0] + .587 * c[1] + .114 * c[2];
        const warm = Math.log((neu[0] + 1) / (neu[2] + 1)) - Math.log((old[0] + 1) / (old[2] + 1)), green = Math.log((neu[1] + 1) / ((neu[0] + neu[2]) / 2 + 1)) - Math.log((old[1] + 1) / ((old[0] + old[2]) / 2 + 1));
        for (const L of [V, X]) { L.p.temp = Math.round(Math.max(-60, Math.min(60, (+V.p.temp || 0) + warm * 120 * amt))); L.p.tint = Math.round(Math.max(-40, Math.min(40, (+V.p.tint || 0) - green * 100 * amt)));
          L.p.expo = Math.round(Math.max(-1.5, Math.min(1, (+V.p.expo || 0) + Math.log2((lum(neu) + 8) / (lum(old) + 8)) * .35 * amt)) * 100) / 100; } } }
    setSelection([SL.id]); refresh(true);
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    return { sky: SL.id, ground: X.id, frames: n, share: +share.toFixed(3), moved: moves ? moves.at(-1).map((v, j) => +(v * (j ? ky : kx)).toFixed(1)) : null };
  }
  return { replace, shiftOf };
})();
