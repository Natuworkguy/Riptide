// ---------- Fill from around: a hole in a picture filled with what surrounds it ----------
// Select something to take out of a picture (a person, a sign, a wire) and Fill from around rebuilds what was behind
// it from the rest of the picture: for every small square of the hole it finds the square elsewhere that fits best
// (PatchMatch, a quick random search that spreads good finds to their neighbours), lays them over each other and
// repeats, from a small copy of the picture up to its full size, so large shapes are settled first and fine texture
// last. It works on a box round the hole, so the time it takes follows the hole, not the picture.
const Inpaint = (() => {
  const P = 3;                                       // squares are 7 by 7: P pixels each side of the middle
  // a small seeded random number source, so the same hole fills the same way again
  const rng = seed => { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

  function down(L) {                                  // half size: colours averaged, a pixel is hole if any of its four is
    const w = Math.max(1, L.w >> 1), h = Math.max(1, L.h >> 1), C = new Float32Array(w * h * 3), H = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let n = 0, r = 0, g = 0, b = 0, hole = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const X = Math.min(L.w - 1, x * 2 + dx), Y = Math.min(L.h - 1, y * 2 + dy), i = Y * L.w + X;
        if (L.H[i]) hole = 1; else { r += L.C[i * 3]; g += L.C[i * 3 + 1]; b += L.C[i * 3 + 2]; n++; } }
      const j = y * w + x; H[j] = hole; if (n) { C[j * 3] = r / n; C[j * 3 + 1] = g / n; C[j * 3 + 2] = b / n; }
    }
    return { w, h, C, H };
  }
  // the hole's first guess: filled from its edge inwards, each pixel the average of the ones already known around it
  function peel(L) {
    const { w, h, C } = L, known = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) known[i] = L.H[i] ? 0 : 1;
    let left = 0; for (let i = 0; i < w * h; i++) if (!known[i]) left++;
    while (left > 0) {
      const add = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (known[i]) continue;
        let n = 0, r = 0, g = 0, b = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!known[j]) continue; r += C[j * 3]; g += C[j * 3 + 1]; b += C[j * 3 + 2]; n++; }
        if (n) add.push([i, r / n, g / n, b / n]); }
      if (!add.length) break;
      for (const [i, r, g, b] of add) { C[i * 3] = r; C[i * 3 + 1] = g; C[i * 3 + 2] = b; known[i] = 1; left--; }
    }
  }
  // where squares can come from: every middle whose whole square is in the picture and outside the hole
  function sources(L) {
    const { w, h, H } = L, ok = new Uint8Array(w * h), list = [];
    // the hole grown by P, by a running count along rows then columns
    const near = new Uint8Array(w * h), row = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (H[y * w + x]) last = x; if (x - last <= P) row[y * w + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (H[y * w + x]) last = x; if (last - x <= P) row[y * w + x] = 1; } }
    for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (row[y * w + x]) last = y; if (y - last <= P) near[y * w + x] = 1; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (row[y * w + x]) last = y; if (last - y <= P) near[y * w + x] = 1; } }
    for (let y = P; y < h - P; y++) for (let x = P; x < w - P; x++) { const i = y * w + x; if (!near[i]) { ok[i] = 1; list.push(i); } }
    return { ok, list: Int32Array.from(list), near };
  }
  // how unlike two squares are: their colours' squared differences, stopping once past BEST
  function dist(L, t, s, best) {
    const { w, h, C } = L, tx = t % w, ty = (t - tx) / w, sx = s % w, sy = (s - sx) / w; let d = 0, n = 0;
    for (let dy = -P; dy <= P; dy++) { const Y = ty + dy; if (Y < 0 || Y >= h) continue;
      for (let dx = -P; dx <= P; dx++) { const X = tx + dx; if (X < 0 || X >= w) continue;
        const a = (Y * w + X) * 3, b = ((sy + dy) * w + sx + dx) * 3, r = C[a] - C[b], g = C[a + 1] - C[b + 1], bl = C[a + 2] - C[b + 2];
        d += r * r + g * g + bl * bl; n++; }
      if (d > best * n / 49 * 1.0001 && n > 20) return Infinity; }
    return n ? d / n * 49 : Infinity;
  }
  function solve(L, nnf, iters, R) {
    const { w, h, H, C } = L, S = sources(L); if (!S.list.length) return false;
    const targets = []; for (let i = 0; i < w * h; i++) if (S.near[i]) targets.push(i);
    const T = Int32Array.from(targets), D = new Float32Array(w * h).fill(Infinity), any = () => S.list[Math.floor(R() * S.list.length)];
    for (const t of T) { if (!(nnf[t] >= 0 && S.ok[nnf[t]])) nnf[t] = any(); D[t] = dist(L, t, nnf[t], Infinity); }
    const tryIt = (t, s) => { if (s < 0 || s >= w * h || !S.ok[s] || s === nnf[t]) return; const d = dist(L, t, s, D[t]); if (d < D[t]) { D[t] = d; nnf[t] = s; } };
    for (let it = 0; it < iters; it++) {
      for (let pass = 0; pass < 2; pass++) {
        const back = (it * 2 + pass) % 2 === 1, step = back ? -1 : 1;
        for (let k = back ? T.length - 1 : 0; back ? k >= 0 : k < T.length; k += step) {
          const t = T[k], x = t % w, y = (t - x) / w;
          // a neighbour's good find, moved over by one, often fits here too
          if (x - step >= 0 && x - step < w) { const n = nnf[t - step]; if (n >= 0) { const nx = n % w + step; if (nx >= 0 && nx < w) tryIt(t, n + step); } }
          if (y - step >= 0 && y - step < h) { const n = nnf[t - step * w]; if (n >= 0) { const ny = (n - n % w) / w + step; if (ny >= 0 && ny < h) tryIt(t, n + step * w); } }
          // and a look round the best so far, nearer each time
          const bx = nnf[t] % w, by = (nnf[t] - bx) / w;
          for (let r = Math.max(w, h); r >= 1; r >>= 1) { const X = Math.round(bx + (R() * 2 - 1) * r), Y = Math.round(by + (R() * 2 - 1) * r); if (X >= 0 && Y >= 0 && X < w && Y < h) tryIt(t, Y * w + X); }
        }
      }
      // every hole pixel: the average of what the squares over it found for it, the better finds counting more
      const acc = new Float32Array(w * h * 4);
      let mean = 0, m = 0; for (const t of T) if (isFinite(D[t])) { mean += D[t]; m++; } mean = m ? mean / m : 1;
      for (const t of T) { const s = nnf[t]; if (s < 0) continue; const tx = t % w, ty = (t - tx) / w, sx = s % w, sy = (s - sx) / w, wt = Math.exp(-D[t] / (2 * Math.max(1e-6, mean)));
        for (let dy = -P; dy <= P; dy++) { const Y = ty + dy; if (Y < 0 || Y >= h) continue;
          for (let dx = -P; dx <= P; dx++) { const X = tx + dx; if (X < 0 || X >= w) continue; const i = Y * w + X; if (!H[i]) continue;
            const b = ((sy + dy) * w + sx + dx) * 3; acc[i * 4] += C[b] * wt; acc[i * 4 + 1] += C[b + 1] * wt; acc[i * 4 + 2] += C[b + 2] * wt; acc[i * 4 + 3] += wt; } } }
      for (let i = 0; i < w * h; i++) if (H[i] && acc[i * 4 + 3] > 0) { const q = acc[i * 4 + 3]; C[i * 3] = acc[i * 4] / q; C[i * 3 + 1] = acc[i * 4 + 1] / q; C[i * 3 + 2] = acc[i * 4 + 2] / q; }
      for (const t of T) D[t] = dist(L, t, nnf[t], Infinity);
    }
    return true;
  }

  // IMG an ImageData, HOLE one byte a pixel (1: fill it); answers the box it worked in and the filled pixels there
  function fill(img, hole, opt = {}) {
    const W = img.width, Hh = img.height, d = img.data, R = rng(opt.seed || 1);
    let x0 = W, y0 = Hh, x1 = -1, y1 = -1;
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) if (hole[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    // a box round the hole, with room to find what fits
    const m = Math.max(24, Math.round(Math.max(x1 - x0, y1 - y0) * 1.25));
    const bx = Math.max(0, x0 - m), by = Math.max(0, y0 - m), bw = Math.min(W, x1 + m + 1) - bx, bh = Math.min(Hh, y1 + m + 1) - by;
    const top = { w: bw, h: bh, C: new Float32Array(bw * bh * 3), H: new Uint8Array(bw * bh) };
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = y * bw + x, j = ((by + y) * W + bx + x) * 4; top.H[i] = hole[(by + y) * W + bx + x] ? 1 : 0; top.C[i * 3] = d[j]; top.C[i * 3 + 1] = d[j + 1]; top.C[i * 3 + 2] = d[j + 2]; }
    const levels = [top]; while (Math.min(levels[0].w, levels[0].h) > 48 && levels.length < 7) levels.unshift(down(levels[0]));
    peel(levels[0]);
    let nnf = null;
    for (let k = 0; k < levels.length; k++) {
      const L = levels[k], fine = k === levels.length - 1;
      if (k > 0) {
        // from the level below: its fill as the first guess, its finds moved up to this size
        const B = levels[k - 1], up = new Int32Array(L.w * L.h).fill(-1);
        for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const i = y * L.w + x, bxx = Math.min(B.w - 1, x >> 1), byy = Math.min(B.h - 1, y >> 1), b = byy * B.w + bxx;
          if (L.H[i]) { L.C[i * 3] = B.C[b * 3]; L.C[i * 3 + 1] = B.C[b * 3 + 1]; L.C[i * 3 + 2] = B.C[b * 3 + 2]; }
          const s = nnf[b]; if (s >= 0) { const sx = Math.min(L.w - 1, (s % B.w) * 2 + (x & 1)), sy = Math.min(L.h - 1, ((s - s % B.w) / B.w) * 2 + (y & 1)); up[i] = sy * L.w + sx; } }
        nnf = up;
      } else nnf = new Int32Array(L.w * L.h).fill(-1);
      if (!solve(L, nnf, fine ? 3 : 5, R)) break;
    }
    const out = new ImageData(bw, bh), o = out.data, F = levels[levels.length - 1];
    for (let i = 0; i < bw * bh; i++) if (F.H[i]) { o[i * 4] = F.C[i * 3]; o[i * 4 + 1] = F.C[i * 3 + 1]; o[i * 4 + 2] = F.C[i * 3 + 2]; o[i * 4 + 3] = 255; }
    return { x: bx, y: by, img: out };
  }
  return { fill };
})();
