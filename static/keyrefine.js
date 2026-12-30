// Finishing a green screen key: what a key leaves still looks pasted on, so under Green screen (with Key out on):
// Shrink edge pulls the edge in (or, below 0, out) by that many pixels, taking off the fringe of screen colour round
// hair and shoulders; Soften edge blurs the edge alone; Light wrap lets the light of what is behind (the new
// background) spill a little over the subject's edge, as real light would, Wrap size how far in; and Show the matte
// shows the key itself in black and white, to judge it by. Agents use refine_key.
const KeyRefine = (() => {
  const KEYS = ['keyChoke', 'keySoftEdge', 'keyWrap', 'keyWrapSize', 'keyMatte'];
  Object.assign(DEFAULTS, { keyChoke: 0, keySoftEdge: 0, keyWrap: 0, keyWrapSize: 12, keyMatte: false });
  Object.assign(LABEL, { keyChoke: 'Shrink edge', keySoftEdge: 'Soften edge', keyWrap: 'Light wrap', keyWrapSize: 'Wrap size', keyMatte: 'Show the matte' });
  ANIM.push('keyChoke', 'keySoftEdge', 'keyWrap', 'keyWrapSize'); FLAGS.add('keyMatte');
  for (const ks of Object.values(PROPS)) if (ks.includes('chroma') && !ks.includes('keyChoke')) ks.push(...KEYS);
  KEYP.push(...KEYS);
  { const g = GROUPS.find(x => x[0] === 'Green screen'); if (g) for (const k of KEYS) if (!g[1].includes(k)) g[1].push(k); }
  const keyed = o => !!o.chroma || (o.lumaKey && o.lumaKey !== 'none');
  const wants = o => keyed(o) && (+o.keyChoke || +o.keySoftEdge > 0 || +o.keyWrap > 0 || o.keyMatte);
  // a running minimum (or maximum) of radius R along rows then columns
  function minmax(A, W, H, R, max) {
    const T = new Float32Array(W * H), O = new Float32Array(W * H), pick = max ? Math.max : Math.min;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = A[y * W + x]; for (let d = 1; d <= R; d++) { if (x - d >= 0) v = pick(v, A[y * W + x - d]); if (x + d < W) v = pick(v, A[y * W + x + d]); } T[y * W + x] = v; }
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { let v = T[y * W + x]; for (let d = 1; d <= R; d++) { if (y - d >= 0) v = pick(v, T[(y - d) * W + x]); if (y + d < H) v = pick(v, T[(y + d) * W + x]); } O[y * W + x] = v; }
    return O;
  }
  const blur = (A, W, H, R) => { if (R < 1) return A; let B = A; for (let i = 0; i < 2; i++) B = Subject.boxMean(B, W, H, Math.max(1, Math.round(R / 2))); return B; };
  function apply(a, under, rg, o, L, k = 1) {
    if (!wants(o) || rg.w < 2 || rg.h < 2) return;
    const W = rg.w, H = rg.h, img = a.getImageData(rg.x, rg.y, W, H), D = img.data, N = W * H, A = new Float32Array(N);
    for (let i = 0; i < N; i++) A[i] = D[i * 4 + 3] / 255;
    let M = A;
    const ch = Math.round((+o.keyChoke || 0) * k); if (ch) M = minmax(M, W, H, Math.min(40, Math.abs(ch)), ch < 0);
    const sf = (+o.keySoftEdge || 0) * k; if (sf > 0) M = blur(M, W, H, Math.min(60, sf));
    // the new background's light over the subject's edge: what is under, blurred, laid on where the subject is near its edge
    const wrap = Math.max(0, Math.min(100, +o.keyWrap || 0)) / 100;
    if (wrap > 0 && under) {
      const R = Math.max(1, Math.min(80, (+o.keyWrapSize || 12) * k)), U = under.getImageData(rg.x, rg.y, W, H).data, ch3 = [0, 1, 2].map(c => { const P = new Float32Array(N); for (let i = 0; i < N; i++) P[i] = U[i * 4 + c]; return blur(P, W, H, R); });
      const near = blur(M, W, H, R);
      for (let i = 0; i < N; i++) { if (M[i] <= 0) continue; const w = wrap * Math.max(0, Math.min(1, (1 - near[i]) * 2)); if (w <= 0) continue;
        for (let c = 0; c < 3; c++) { const s = D[i * 4 + c] / 255, b = ch3[c][i] / 255; D[i * 4 + c] = 255 * (s + (1 - (1 - s) * (1 - b) - s) * w); } }
    }
    if (o.keyMatte) for (let i = 0; i < N; i++) { const v = Math.round(255 * Math.max(0, Math.min(1, M[i]))); D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = v; D[i * 4 + 3] = 255; }
    else if (M !== A) for (let i = 0; i < N; i++) D[i * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, M[i])));
    a.putImageData(img, rg.x, rg.y);
  }
  (window.SHEET_FIXES ||= []).push(apply);
  LIVE.ops.refine_key = a => {
    const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === String(a.layer)); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
    if (!PROPS[L.type]?.includes('keyChoke')) throw new Error(`${L.name} cannot be keyed`);
    if (!L.p.chroma && !(L.p.lumaKey && L.p.lumaKey !== 'none')) throw new Error(`${L.name} has no key yet: turn on Key out under Green screen first`);
    const num = (v, lo, hi) => Math.max(lo, Math.min(hi, +v || 0));
    if (a.shrink != null) L.p.keyChoke = num(a.shrink, -20, 20); if (a.soften != null) L.p.keySoftEdge = num(a.soften, 0, 40);
    if (a.light_wrap != null) L.p.keyWrap = num(a.light_wrap, 0, 100); if (a.wrap_size != null) L.p.keyWrapSize = num(a.wrap_size, 1, 80);
    if (a.show_matte != null) L.p.keyMatte = !!a.show_matte; refresh();
    return { ok: true, message: `${L.name}: edge ${+L.p.keyChoke ? (L.p.keyChoke > 0 ? `in ${L.p.keyChoke}` : `out ${-L.p.keyChoke}`) + ' px' : 'as keyed'}, softened ${+L.p.keySoftEdge || 0} px, light wrap ${+L.p.keyWrap || 0}%${L.p.keyMatte ? ', showing the matte' : ''}` };
  };
  return { apply, wants };
})();
