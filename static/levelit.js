// Straighten by itself, as a photo editor's Auto straighten: right-click a picture, Level it (or Auto in the crop
// bar), and the long straight lines in it, a horizon, a shoreline, a table's edge, a door frame, the sides of a
// building, are found and the picture is turned so they run level and upright, then cropped to fill as a turn by
// hand is. Level it, filling the corners keeps the whole picture instead: it is turned, and the empty corners the turn
// leaves are filled from the picture round them, as a content-aware crop does. A picture with no straight lines to go
// by is left as it was and says so. Agents use level_picture.
const LevelIt = (() => {
  // the tilt of the picture's long straight lines, in degrees (positive: going down to the right), from a Hough
  // vote over the strong edges near level and near upright
  function tilt(img) {
    const iw = img.naturalWidth || img.videoWidth || img.width, ih = img.naturalHeight || img.videoHeight || img.height; if (!iw || !ih) throw new Error('The picture has not loaded yet');
    const k = Math.min(1, 900 / Math.max(iw, ih)), W = Math.max(8, Math.round(iw * k)), H = Math.max(8, Math.round(ih * k));
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, y = new Float32Array(W * H); for (let i = 0; i < W * H; i++) y[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2];
    const gx = new Float32Array(W * H), gy = new Float32Array(W * H), mg = new Float32Array(W * H);
    for (let r = 1; r < H - 1; r++) for (let q = 1; q < W - 1; q++) { const i = r * W + q;
      const a = y[i - W - 1], b = y[i - W], cc = y[i - W + 1], dd = y[i - 1], f = y[i + 1], gg = y[i + W - 1], h = y[i + W], ii = y[i + W + 1];
      gx[i] = (cc + 2 * f + ii) - (a + 2 * dd + gg); gy[i] = (gg + 2 * h + ii) - (a + 2 * b + cc); mg[i] = Math.hypot(gx[i], gy[i]); }
    const sorted = Float32Array.from(mg).sort(), thr = Math.max(40, sorted[Math.floor(sorted.length * .88)]);
    const D = Math.ceil(Math.hypot(W, H)), NB = 501, STEP = .1, acc = [new Float32Array(NB * (2 * D + 1)), new Float32Array(NB * (2 * D + 1))];
    for (let r = 2; r < H - 2; r++) for (let q = 2; q < W - 2; q++) { const i = r * W + q, m = mg[i]; if (m < thr) continue;
      // only the crest of an edge votes, not its sides
      const ux = gx[i] / m, uy = gy[i] / m, s1 = mg[Math.round(r + uy) * W + Math.round(q + ux)], s2 = mg[Math.round(r - uy) * W + Math.round(q - ux)]; if (m < s1 || m < s2) continue;
      let lineDeg = Math.atan2(gy[i], gx[i]) * 180 / Math.PI + 90; while (lineDeg > 90) lineDeg -= 180; while (lineDeg <= -90) lineDeg += 180;
      const fam = Math.abs(lineDeg) <= 25 ? 0 : Math.abs(Math.abs(lineDeg) - 90) <= 25 ? 1 : -1; if (fam < 0) continue;
      const dev = fam === 0 ? lineDeg : (lineDeg > 0 ? lineDeg - 90 : lineDeg + 90), x = q - W / 2, yy = r - H / 2, A = acc[fam];
      const b0 = Math.max(0, Math.round((dev - 2 + 25) / STEP)), b1 = Math.min(NB - 1, Math.round((dev + 2 + 25) / STEP));
      for (let bI = b0; bI <= b1; bI++) { const th = (bI * STEP - 25 + (fam ? 90 : 0)) * Math.PI / 180, rho = Math.round(-x * Math.sin(th) + yy * Math.cos(th)) + D; A[bI * (2 * D + 1) + rho] += m; }
    }
    // each angle scored by its three strongest lines, smoothed a little; the best angle in each family
    const best = acc.map((A, fam) => { const sc = new Float64Array(NB);
      for (let bI = 0; bI < NB; bI++) { let t1 = 0, t2 = 0, t3 = 0; const o = bI * (2 * D + 1); for (let r = 0; r <= 2 * D; r++) { const v = A[o + r]; if (v > t1) { t3 = t2; t2 = t1; t1 = v; } else if (v > t2) { t3 = t2; t2 = v; } else if (v > t3) t3 = v; } sc[bI] = t1 + t2 + t3; }
      const sm = sc.map((v, i) => (sc[i - 2] || 0) * .1 + (sc[i - 1] || 0) * .2 + v * .4 + (sc[i + 1] || 0) * .2 + (sc[i + 2] || 0) * .1);
      let bi = 0; for (let i = 1; i < NB; i++) if (sm[i] > sm[bi]) bi = i;
      const a = sm[bi - 1] ?? sm[bi], b = sm[bi + 1] ?? sm[bi], den = a - 2 * sm[bi] + b, sh = den < 0 ? (a - b) / (2 * den) : 0;
      // how strong, against what an edge as long as the picture is wide (or tall) would give
      return { dev: (bi + sh) * STEP - 25, strength: sm[bi] / ((fam ? H : W) * 255 * 3) };
    });
    const [h, v] = best, MIN = .12;
    if (h.strength < MIN && v.strength < MIN) return null;
    if (h.strength >= MIN && v.strength >= MIN && Math.abs(h.dev - v.dev) < 1.5) return { tilt: (h.dev * h.strength + v.dev * v.strength) / (h.strength + v.strength), by: 'both', h, v };
    return h.strength >= v.strength ? { tilt: h.dev, by: 'level', h, v } : { tilt: v.dev, by: 'upright', h, v };
  }
  const can = L => L?.type === 'image';
  function level(L, findOnly = false) {
    if (!can(L)) throw new Error('Pick a picture to level');
    const img = imageFor(L.p.asset); if (!img) throw new Error(`${L.name} has not loaded yet`);
    // measured on the picture as it is now, turned by any straightening already given, so doing it twice does nothing more
    const was = +L.p.straighten || 0;
    let src = img; if (was) { const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, sn = Math.abs(Math.sin(was * Math.PI / 180)), m = Math.ceil(Math.max(iw, ih) * sn) + 2;
      // turned, and the corners the turn leaves empty cut away, so their edges are not taken for lines
      const c = document.createElement('canvas'); c.width = Math.max(8, iw - 2 * m); c.height = Math.max(8, ih - 2 * m); const g = c.getContext('2d');
      g.translate(c.width / 2, c.height / 2); g.rotate(was * Math.PI / 180); g.drawImage(img, -iw / 2, -ih / 2); src = c; }
    const r = tilt(src); if (!r) return { found: false };
    const to = Math.round((was - r.tilt) * 100) / 100;
    if (!findOnly && Math.abs(r.tilt) >= .05) { L.p.straighten = to; if (typeof PhotoTools !== 'undefined') PhotoTools.fitStraight(L); commit(); refresh(true); }
    return { found: true, tilt: +r.tilt.toFixed(2), by: r.by, straighten: findOnly ? was : to };
  }
  // turned for good, at its own size, with the corners the turn leaves empty filled from the picture round them
  async function levelFill(L, say = status) {
    const r = level(L, true); if (!r.found) return r;
    const ang = Math.abs(r.tilt) >= .05 ? Math.round(((+L.p.straighten || 0) - r.tilt) * 100) / 100 : +L.p.straighten || 0; if (!ang) return { ...r, filled: 0 };
    const img = imageFor(L.p.asset), iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const c = document.createElement('canvas'); c.width = iw; c.height = ih; const g = c.getContext('2d', { willReadFrequently: true });
    g.translate(iw / 2, ih / 2); g.rotate(ang * Math.PI / 180); g.drawImage(img, -iw / 2, -ih / 2); g.setTransform(1, 0, 0, 1, 0, 0);
    const D = g.getImageData(0, 0, iw, ih), hole = new Uint8Array(iw * ih); let n = 0;
    for (let i = 0; i < hole.length; i++) if (D.data[i * 4 + 3] < 250) { hole[i] = 1; n++; }
    say(`Filling the corners of ${L.name}…`); await new Promise(res => setTimeout(res, 20));
    const got = Inpaint.fill(D, hole, { seed: 7919 * (iw + ih) });
    if (got) { const P = got.img.data, pw = got.img.width; for (let y = 0; y < got.img.height; y++) for (let x = 0; x < pw; x++) { const X = x + got.x, Y = y + got.y; if (X < 0 || Y < 0 || X >= iw || Y >= ih || !hole[Y * iw + X]) continue;
        const i = (Y * iw + X) * 4, j = (y * pw + x) * 4, a = D.data[i + 3] / 255; for (let q = 0; q < 3; q++) D.data[i + q] = Math.round(D.data[i + q] * a + P[j + q] * (1 - a)); D.data[i + 3] = 255; }
      g.putImageData(D, 0, 0); if (typeof Extend !== 'undefined' && Extend.seam) Extend.seam(g, iw, ih, hole); }
    const blob = await new Promise(res => c.toBlob(res, 'image/png')), base = String(S.assets[L.p.asset]?.name || L.name).replace(/\.[a-z0-9]+$/i, '');
    commit(); const h0 = hi; const [id] = await addAssets([new File([blob], `${base} levelled.png`, { type: 'image/png' })]);
    L.p.asset = id; L.p.straighten = 0; L.p.crop = null; refresh(true);
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    return { ...r, straighten: 0, turned: ang, filled: n };
  }
  const say = (L, r) => status(!r.found ? `${L.name}: no long straight lines to level it by` : Math.abs(r.tilt) < .05 ? `${L.name} is already level` : `${L.name} turned ${Math.abs(r.tilt).toFixed(1)}° to stand ${r.by === 'upright' ? 'upright' : 'level'}`);
  const sayFill = (L, r) => status(!r.found ? `${L.name}: no long straight lines to level it by` : !r.filled ? `${L.name} is already level` : `${L.name} turned ${Math.abs(r.tilt).toFixed(1)}° and its corners filled, the whole picture kept`);
  (window.LAYER_MENU ||= []).push(L => can(L) ? [{ label: 'Level it', act: () => { try { say(L, level(L)); } catch (e) { status(e.message); } } },
    { label: 'Level it, filling the corners', act: () => levelFill(L).then(r => sayFill(L, r)).catch(e => status(e.message)) }] : []);
  COMMANDS.push({ group: 'Image', label: 'Level the picture, filling the corners (keeps all of it)', keys: [], run: () => { const L = cur(); if (!can(L)) return status('Select a picture first'); levelFill(L).then(r => sayFill(L, r)).catch(e => status(e.message)); } });
  COMMANDS.push({ group: 'Image', label: 'Level the picture (straighten by itself)', keys: [], run: () => { const L = cur(); if (!can(L)) return status('Select a picture first'); try { say(L, level(L)); } catch (e) { status(e.message); } } });
  LIVE.ops.level_picture = async a => {
    const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer) || (a?.layer == null ? cur() : null); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    if (a.fill_corners && !a.find_only) { const r = await levelFill(L, () => {}); return { ok: true, layer: L.id, ...r, message: !r.found ? 'no long straight lines to level by' : !r.filled ? 'already level' : `turned ${r.turned}° for good, ${r.filled} pixels of empty corner filled` }; }
    const r = level(L, !!a.find_only); return { ok: true, layer: L.id, ...r, message: !r.found ? 'no long straight lines to level by' : a.find_only ? `tilted ${r.tilt}°` : `turned to ${r.straighten}°` };
  };
  return { tilt, level, levelFill };
})();
