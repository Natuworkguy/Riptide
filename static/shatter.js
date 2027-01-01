// Shatter: a layer breaks into pieces that fly apart, as glass does when it is hit, or (Assemble) flies in from
// pieces and comes together. Under Shatter on pictures, clips, text and shapes: Pieces (Glass breaks in shards that
// run out from where it is hit, smaller near it; Shards are even; Tiles, Bricks and Triangles are cut on a grid),
// Breaks at (seconds into the layer), how many pieces, Force (how hard it is hit), Gravity, Spin, Depth (pieces
// thrown towards you grow, away shrink), Fade after (seconds, 0 keeps them), Glass edges and the point it is hit (X
// and Y, % of its box). The same each time it plays (Variation picks other pieces). It is also a transition: Shatter
// going out breaks the clip at the start of its transition, coming in puts it together by the end. Agents use
// shatter and set_transition shatter.
const Shatter = (() => {
  const KIND = [['none', 'None'], ['glass', 'Glass'], ['shards', 'Shards'], ['tiles', 'Tiles'], ['bricks', 'Bricks'], ['tri', 'Triangles']];
  const KEYS = ['shatKind', 'shatAt', 'shatPieces', 'shatForce', 'shatGrav', 'shatSpin', 'shatDepth', 'shatFade', 'shatEdge', 'shatX', 'shatY', 'shatRev', 'shatSeed'];
  Object.assign(DEFAULTS, { shatKind: 'none', shatAt: 1, shatPieces: 40, shatForce: 50, shatGrav: 50, shatSpin: 50, shatDepth: 40, shatFade: 0, shatEdge: 35, shatX: 50, shatY: 50, shatRev: false, shatSeed: 1 });
  Object.assign(LABEL, { shatKind: 'Pieces', shatAt: 'Breaks at s', shatPieces: 'How many', shatForce: 'Force', shatGrav: 'Gravity', shatSpin: 'Spin', shatDepth: 'Depth',
    shatFade: 'Fade after s', shatEdge: 'Glass edges', shatX: 'Hit at X %', shatY: 'Hit at Y %', shatRev: 'Assemble (fly in)', shatSeed: 'Variation' });
  FRAME_CHOICES.shatKind = KIND; (window.FLAGS ||= new Set()).add('shatRev');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && !['group', 'camera', 'adjust'].includes(t) && !ks.includes('shatKind')) ks.push(...KEYS);
  GROUPS.push(['Shatter', KEYS]);
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => (L.p.shatKind || 'none') !== 'none';
  // the transition's moment, noted as the layer is drawn onto its sheet, just before its pieces are cut
  let LAST = null;
  const on = o => !!LAST || (o.shatKind && o.shatKind !== 'none');
  (window.FINISH_WANTS ||= []).push(L => (L.p.shatKind || 'none') !== 'none' || L.tin?.kind === 'shatter' || L.tout?.kind === 'shatter');
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  const rng = s => () => (s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), ((s ^= s >>> 16) >>> 0) / 4294967296);
  // a convex polygon cut down to the side of the line through M across N (a point P is kept where (P - M) . N <= 0)
  function clip(P, mx, my, nx, ny) {
    const out = []; for (let i = 0; i < P.length; i++) { const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length], da = (ax - mx) * nx + (ay - my) * ny, db = (bx - mx) * nx + (by - my) * ny;
      if (da <= 0) out.push([ax, ay]); if ((da <= 0) !== (db <= 0)) { const u = da / (da - db); out.push([ax + (bx - ax) * u, ay + (by - ay) * u]); } }
    return out;
  }
  // the pieces of a W x H box: each a polygon in the box's pixels
  const CELLS = new Map();
  function cells(kind, n, seed, hx, hy, W, H) {
    const key = [kind, n, seed, hx.toFixed(1), hy.toFixed(1), Math.round(W), Math.round(H)].join('|'); if (CELLS.has(key)) return CELLS.get(key);
    const r = rng(seed * 7919 + 17), box = [[0, 0], [W, 0], [W, H], [0, H]], out = [];
    if (kind === 'tiles' || kind === 'bricks' || kind === 'tri') {
      const cols = Math.max(1, Math.round(Math.sqrt(n * W / H / (kind === 'tri' ? 2 : 1)))), rows = Math.max(1, Math.round(n / (kind === 'tri' ? 2 : 1) / cols)), cw = W / cols, ch = H / rows;
      for (let j = 0; j < rows; j++) { const off = kind === 'bricks' && j % 2 ? -cw / 2 : 0;
        for (let i = 0; i < cols + (off ? 1 : 0); i++) { const x0 = Math.max(0, i * cw + off), x1 = Math.min(W, (i + 1) * cw + off), y0 = j * ch, y1 = (j + 1) * ch; if (x1 - x0 < .5) continue;
          if (kind === 'tri') { const flip = (i + j) % 2; out.push(flip ? [[x0, y0], [x1, y0], [x1, y1]] : [[x0, y0], [x1, y0], [x0, y1]], flip ? [[x0, y0], [x1, y1], [x0, y1]] : [[x1, y0], [x1, y1], [x0, y1]]); }
          else out.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); } }
    } else {
      // seeds: even for shards; for glass in rings round the hit, along rays, closer together near it
      const S = [], R = Math.hypot(Math.max(hx, W - hx), Math.max(hy, H - hy));
      if (kind === 'glass') { const inBox = ([x, y]) => x >= 0 && y >= 0 && x <= W && y <= H, rays = Math.max(5, Math.round(Math.sqrt(n) * 1.4)), a0 = r() * 6.283;
        // the rings reach as far as the box's furthest corner, so how many fall inside it decides how many rings there are
        let rings = Math.max(1, Math.ceil(n / rays));
        for (let tries = 0; tries < 8; tries++) { S.length = 0; const r2 = rng(seed * 7919 + 17 + tries);
          for (let j = 0; j < rings; j++) for (let i = 0; i < rays; i++) { const a = a0 + (i + .5 + (r2() - .5) * .7) / rays * 6.283, d = R * ((j + .35 + r2() * .5) / rings) ** 1.7, q = [hx + Math.cos(a) * d, hy + Math.sin(a) * d]; if (inBox(q)) S.push(q); }
          if (S.length >= n) break; rings = Math.ceil(rings * n / Math.max(1, S.length)) + 1; }
        // the ones furthest out go first when there are too many
        S.sort((p, q) => Math.hypot(p[0] - hx, p[1] - hy) - Math.hypot(q[0] - hx, q[1] - hy)); S.length = Math.min(S.length, n); }
      else for (let i = 0; i < n; i++) S.push([r() * W, r() * H]);
      for (let i = 0; i < S.length; i++) { const [sx, sy] = S[i]; let P = box;
        const near = S.map((q, j) => [j, (q[0] - sx) ** 2 + (q[1] - sy) ** 2]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]);
        for (const [j, d2] of near) { let far = 0; for (const [px, py] of P) far = Math.max(far, (px - sx) ** 2 + (py - sy) ** 2); if (d2 > 4 * far) break;
          const [qx, qy] = S[j]; P = clip(P, (sx + qx) / 2, (sy + qy) / 2, qx - sx, qy - sy); if (P.length < 3) break; }
        if (P.length >= 3) out.push(P); }
    }
    const res = out.map(P => { let cx = 0, cy = 0, a = 0; for (let i = 0; i < P.length; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length], c = x0 * y1 - x1 * y0; a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; }
      return a ? { P, cx: cx / (3 * a), cy: cy / (3 * a) } : { P, cx: P[0][0], cy: P[0][1] }; });
    CELLS.set(key, res); if (CELLS.size > 12) CELLS.delete(CELLS.keys().next().value); return res;
  }
  // how long since it broke (or, assembling, how long until it is whole), from the layer's settings or its transition
  function when(o, L, t) {
    if (LAST) { const m = LAST; LAST = null; if (m.id === L.id && Math.abs(m.t - t) < 1e-9) return m; }
    if (!o.shatKind || o.shatKind === 'none') return { e: -1 };
    const u = t - lin(L), at = Math.max(0, +o.shatAt || 0); return { e: o.shatRev ? at - u : u - at, rev: !!o.shatRev, dur: 0 };
  }
  let TMP = null;
  function apply(A, rg, o, box, k, L, t) {
    const { e, rev, dur } = when(o, L, t); if (!(e > 0) || box.w < 2 || box.h < 2) return;
    const W = A.cv.width, H = A.cv.height, kind = o.shatKind && o.shatKind !== 'none' ? o.shatKind : 'glass', n = Math.max(4, Math.min(300, Math.round(+o.shatPieces || 40)));
    const fx = Math.max(0, Math.floor(box.x - 2)), fy = Math.max(0, Math.floor(box.y - 2)), fw = Math.min(W, Math.ceil(box.x + box.w + 2)) - fx, fh = Math.min(H, Math.ceil(box.y + box.h + 2)) - fy; if (fw < 2 || fh < 2) return;
    const hx = (box.x - fx) + box.w * (num(o.shatX, 50)) / 100, hy = (box.y - fy) + box.h * (num(o.shatY, 50)) / 100, C = cells(kind, n, Math.round(+o.shatSeed || 1), hx, hy, fw, fh);
    if (!TMP) TMP = document.createElement('canvas'); if (TMP.width !== fw || TMP.height !== fh) { TMP.width = fw; TMP.height = fh; }
    const tg = TMP.getContext('2d'); tg.setTransform(1, 0, 0, 1, 0, 0); tg.clearRect(0, 0, fw, fh); tg.drawImage(A.cv, fx, fy, fw, fh, 0, 0, fw, fh);
    const a = A.c; a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over'; a.clearRect(0, 0, W, H);
    const D = Math.hypot(fw, fh), f = Math.max(0, num(o.shatForce, 50)) / 50, g = Math.max(0, num(o.shatGrav, 50)) / 50 * 1.9 * H, sp = Math.max(0, num(o.shatSpin, 50)) / 50, dp = Math.max(0, num(o.shatDepth, 40)) / 100;
    const fade = dur ? Math.max(0, 1 - (e / dur) ** 2) : +o.shatFade > 0 ? Math.max(0, 1 - e / +o.shatFade) : 1, edge = kind === 'glass' || kind === 'shards' ? Math.max(0, Math.min(100, num(o.shatEdge, 35))) / 100 : 0;
    const r = rng(Math.round(+o.shatSeed || 1) * 104729 + 3);
    for (const c of C) {
      const r1 = r(), r2 = r(), r3 = r(), r4 = r(), r5 = r(), dx = c.cx - hx, dy = c.cy - hy, dist = Math.hypot(dx, dy), q = dist > 1 ? 1 : 0;
      const ang = (q ? Math.atan2(dy, dx) : r2 * 6.283) + (r2 - .5) * .6, v = f * D * (.35 + 1.1 * Math.exp(-dist / D * 4)) * (.75 + .5 * r1);
      // thrown out, falling, turning, and nearer or further from the lens
      const ox = Math.cos(ang) * v * e, oy = Math.sin(ang) * v * e + (rev ? 0 : .5 * g * e * e), turn = sp * (r4 - .5) * 14 * e, flip = Math.cos(sp * (r5 - .5) * 10 * e), z = Math.max(.15, Math.min(4, 1 + dp * (r3 * 1.6 - .4) * e * 1.6));
      if (fade <= 0) break;
      const xs = c.P.map(p => p[0]), ys = c.P.map(p => p[1]), x0 = Math.max(0, Math.floor(Math.min(...xs)) - 1), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 1), x1 = Math.min(fw, Math.ceil(Math.max(...xs)) + 1), y1 = Math.min(fh, Math.ceil(Math.max(...ys)) + 1);
      if (x1 - x0 < 1 || y1 - y0 < 1) continue;
      a.save(); a.globalAlpha = fade; a.translate(fx + c.cx + ox, fy + c.cy + oy); a.rotate(turn); a.scale(z * (Math.abs(flip) < .08 ? .08 * Math.sign(flip || 1) : flip), z); a.translate(-c.cx, -c.cy);
      a.beginPath(); c.P.forEach(([x, y], i) => i ? a.lineTo(x, y) : a.moveTo(x, y)); a.closePath(); a.save(); a.clip(); a.drawImage(TMP, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
      // a thin light along each break, on the glass only
      if (edge) { a.globalCompositeOperation = 'source-atop'; a.lineWidth = 2.2 * k / Math.max(.3, z); a.strokeStyle = `rgba(255,255,255,${.75 * edge})`; a.stroke(); }
      a.restore(); a.restore();
    }
    a.restore();
    // what follows (the grade, the vignette) works on the whole sheet now that pieces are everywhere on it
    rg.x = 0; rg.y = 0; rg.w = W; rg.h = H;
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  // the transition: going out it breaks as the transition starts, coming in it is whole as the transition ends
  const K = window.TRANSITION_KINDS || (window.TRANSITION_KINDS = {});
  K.shatter = { label: 'Shatter', shape: (o, tr, p, L, t) => { const dur = (tr.out ? L.tout : L.tin)?.dur || 1; LAST = { id: L.id, t, e: (1 - tr.p) * dur, rev: !tr.out, dur }; } };
  if (typeof TRANSITIONS !== 'undefined' && !TRANSITIONS.some(([x]) => x === 'shatter')) TRANSITIONS.push(['shatter', 'Shatter']);
  // the point it is hit, shown on the layer while it is set to break and the playhead is before it breaks
  (window.UI_MARKS ||= []).push((c, k) => {
    const L = typeof cur === 'function' ? cur() : null; if (!L || (L.p.shatKind || 'none') === 'none' || exporting) return;
    const b = canvasBox(L, time), x = b.x - b.ex + 2 * b.ex * (num(L.p.shatX, 50)) / 100, y = b.y - b.ey + 2 * b.ey * (num(L.p.shatY, 50)) / 100;
    c.save(); for (const [w, col] of [[4 * k, 'rgba(0,0,0,.5)'], [2 * k, '#ffffff']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.arc(x, y, 9 * k, 0, 6.283);
      for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x + ux * 13 * k, y + uy * 13 * k); c.lineTo(x + ux * 20 * k, y + uy * 20 * k); } c.stroke(); } c.restore();
  });
  const addCmd = (group, label, run) => COMMANDS.push({ group, label, keys: [], run });
  const find = id => S.layers.find(l => String(l.id) === String(id) || l.name === id);
  addCmd('Layer', 'Shatter the selected layer', () => { const L = cur(); if (!L || !PROPS[L.type]?.includes('shatKind')) return status('Select a picture, clip, text or shape to shatter');
    commit(); L.p.shatKind = 'glass'; L.p.shatAt = Math.max(0, Math.round((time - lin(L)) * 100) / 100); refresh(true); status(`${L.name} breaks ${L.p.shatAt} s in`); });
  Object.assign(LIVE.ops, {
    shatter: a => {
      const L = find(a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`); if (!PROPS[L.type]?.includes('shatKind')) throw new Error(`${L.name} cannot shatter`);
      const kinds = KIND.map(q => q[0]); if (a.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      if (a.impact != null && !(Array.isArray(a.impact) && a.impact.length === 2 && a.impact.every(Number.isFinite))) throw new Error('impact is [x %, y %] of the layer\'s box');
      if (a.pieces != null && !(+a.pieces >= 4 && +a.pieces <= 300)) throw new Error('pieces is 4 to 300');
      commit();
      const set = { shatKind: a.kind ?? (L.p.shatKind && L.p.shatKind !== 'none' ? undefined : 'glass'), shatAt: a.at, shatPieces: a.pieces, shatForce: a.force, shatGrav: a.gravity, shatSpin: a.spin, shatDepth: a.depth,
        shatFade: a.fade_after, shatEdge: a.edges, shatX: a.impact?.[0], shatY: a.impact?.[1], shatRev: a.assemble, shatSeed: a.variation };
      for (const [k2, v] of Object.entries(set)) if (v != null) L.p[k2] = v;
      refresh(true); return { ok: true, layer: L.name, id: L.id, kind: L.p.shatKind, at: L.p.shatAt, pieces: L.p.shatPieces, assemble: !!L.p.shatRev };
    },
  });
  return { cells, on, apply, KIND };
})();
