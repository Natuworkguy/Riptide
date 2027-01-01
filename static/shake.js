// Camera shake: a layer, or with an adjustment layer everything under it, shaken as a camera in the hand would shake
// it. Kinds: Handheld (a slow drift and wobble), Walking (the bob of each step and its sway), In a car (a fast
// buzz with bumps), Earthquake (hard rattling) and Hit (a jolt at the layer's start that dies away, for a blast or a
// landing). Amount is how far it moves (on a 1080 tall frame), Turn how much it tilts, Speed how fast. The picture is
// zoomed in just enough that no edge shows. The same each time it plays (Variation picks another shake). Agents use
// camera_shake.
const Shake = (() => {
  const KIND = [['none', 'None'], ['hand', 'Handheld'], ['walk', 'Walking'], ['car', 'In a car'], ['quake', 'Earthquake'], ['hit', 'Hit']];
  const KEYS = ['shakeKind', 'shakeAmt', 'shakeTurn', 'shakeSpeed', 'shakeSeed', 'shakeZoom'];
  Object.assign(DEFAULTS, { shakeKind: 'none', shakeAmt: 14, shakeTurn: .6, shakeSpeed: 100, shakeSeed: 1, shakeZoom: true });
  Object.assign(LABEL, { shakeKind: 'Shake', shakeAmt: 'Amount px', shakeTurn: 'Turn °', shakeSpeed: 'Speed %', shakeSeed: 'Variation', shakeZoom: 'Hide the edges' });
  FRAME_CHOICES.shakeKind = KIND; (window.FLAGS ||= new Set()).add('shakeZoom');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('x') && t !== 'camera' && t !== 'flare') ks.push(...KEYS);
  if (PROPS.adjust && !PROPS.adjust.includes('shakeKind')) PROPS.adjust.push(...KEYS);
  GROUPS.push(['Camera shake', KEYS]);
  ANIM.push('shakeAmt', 'shakeTurn', 'shakeSpeed');
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => (L.p.shakeKind || 'none') !== 'none';
  const on = o => o.shakeKind && o.shakeKind !== 'none' && (+o.shakeAmt > 0 || +o.shakeTurn > 0);
  (window.FINISH_WANTS ||= []).push(L => (L.p.shakeKind || 'none') !== 'none');
  // smooth noise: values at whole steps, eased between, in -1..1
  const hash = (i, s) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(s | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
  const noise = (x, s) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i, s) * (1 - u) + hash(i + 1, s) * u; };
  const fbm = (x, s, oct = 3) => { let v = 0, a = 1, n = 0; for (let k = 0; k < oct; k++) { v += a * noise(x * 2 ** k, s + k * 101); n += a; a *= .5; } return v / n; };
  // where the camera is at time U (seconds from the layer's start): [dx, dy] in frame pixels on a 1080 tall frame, and
  // the tilt in degrees, before Amount and Turn
  function at(kind, u, seed) {
    const s = seed * 7919;
    if (kind === 'hand') return [fbm(u * .9, s), fbm(u * .8, s + 1), fbm(u * .6, s + 2)];
    if (kind === 'walk') { const st = u * 1.9 * Math.PI * 2; return [.55 * Math.sin(st / 2) + .25 * fbm(u * .7, s), .7 * Math.abs(Math.sin(st / 2)) * -1 + .35 + .2 * fbm(u * 1.3, s + 1), .6 * Math.sin(st / 2 + .4) + .3 * fbm(u * .5, s + 2)]; }
    if (kind === 'car') { const bump = Math.max(0, fbm(u * .5, s + 5)) ** 3 * 4; return [.35 * fbm(u * 9, s) + .2 * fbm(u * 1.2, s + 3), .45 * fbm(u * 11, s + 1) + bump * Math.sin(u * 30) * .5, .3 * fbm(u * 7, s + 2)]; }
    if (kind === 'quake') return [1.8 * fbm(u * 6, s, 4), 1.8 * fbm(u * 7, s + 1, 4), 1.5 * fbm(u * 4, s + 2, 4)];
    if (kind === 'hit') { const e = Math.exp(-u * 5.5), w = u * 2 * Math.PI * 11; return [e * (.8 * Math.sin(w) + .3 * fbm(u * 20, s)), e * (1.2 * Math.cos(w * .93) + .3 * fbm(u * 20, s + 1)), e * .9 * Math.sin(w * .7 + 1)]; }
    return [0, 0, 0];
  }
  const most = kind => kind === 'walk' ? 1.05 : kind === 'quake' ? 1.8 : kind === 'hit' ? 1.25 : kind === 'car' ? 1.1 : 1;
  // the offset and tilt of a layer at time T, in frame pixels and degrees
  function offset(L, o, t) {
    const sp = Math.max(0, +o.shakeSpeed || 100) / 100, u = (t - lin(L)) * sp, [a, b, r] = at(o.shakeKind, u, Math.round(+o.shakeSeed || 1)), amp = Math.max(0, +o.shakeAmt || 0) * S.h / 1080;
    return { dx: a * amp, dy: b * amp, turn: r * Math.max(0, +o.shakeTurn || 0) };
  }
  let TMP = null;
  function apply(A, rg, o, box, k, L, t) {
    const { dx, dy, turn } = offset(L, o, t), W = A.cv.width, H = A.cv.height; if (!dx && !dy && !turn) return;
    // zoomed in enough to cover the frame at the shake's widest, the same all through so the picture doesn't breathe
    const amp = Math.max(0, +o.shakeAmt || 0) * S.h / 1080 * most(o.shakeKind), th = Math.max(0, +o.shakeTurn || 0) * most(o.shakeKind) * Math.PI / 180, mn = Math.min(S.w, S.h), mx = Math.max(S.w, S.h);
    // (a layer of its own is only moved: zooming it would make it bigger, and its edges are its own)
    const z = o.shakeZoom === false || L.type !== 'adjust' ? 1 : Math.cos(th) + mx / mn * Math.sin(th) + 2 * amp / mn;
    if (!TMP) { TMP = document.createElement('canvas'); TMP.c = TMP.getContext('2d'); } if (TMP.width !== W || TMP.height !== H) { TMP.width = W; TMP.height = H; }
    const tmp = { cv: TMP, c: TMP.c }; tmp.c.setTransform(1, 0, 0, 1, 0, 0); tmp.c.clearRect(0, 0, W, H); tmp.c.drawImage(A.cv, 0, 0);
    const a = A.c; a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.clearRect(0, 0, W, H);
    a.translate(W / 2 + dx * k, H / 2 + dy * k); a.rotate(turn * Math.PI / 180); a.scale(z, z); a.translate(-W / 2, -H / 2); a.drawImage(tmp.cv, 0, 0); a.restore();
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  const addCmd = (group, label, run) => COMMANDS.push({ group, label, keys: [], run });
  addCmd('Film', 'Camera shake on the whole frame', () => { commit(); const L = makeLayer('adjust', { ...(NEW_LAYER.adjust || {}), x: S.w / 2, y: S.h / 2, w: S.w, h: S.h }, 'Camera shake'); L.p.shakeKind = 'hand'; sel = L.id; refresh(true); });
  Object.assign(LIVE.ops, {
    camera_shake: a => {
      const kinds = KIND.map(q => q[0]); if (a?.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      let L = a?.layer != null ? S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer) : null; if (a?.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      commit(); if (!L) L = makeLayer('adjust', { ...(NEW_LAYER.adjust || {}), x: S.w / 2, y: S.h / 2, w: S.w, h: S.h }, a?.name || 'Camera shake');
      const set = { shakeKind: a?.kind ?? (L.p.shakeKind && L.p.shakeKind !== 'none' ? undefined : 'hand'), shakeAmt: a?.amount, shakeTurn: a?.turn, shakeSpeed: a?.speed, shakeSeed: a?.variation, shakeZoom: a?.hide_edges };
      for (const [k, v] of Object.entries(set)) if (v != null) L.p[k] = v;
      refresh(true); return { ok: true, layer: L.name, id: L.id, kind: L.p.shakeKind, amount: L.p.shakeAmt, turn: L.p.shakeTurn };
    },
  });
  return { at, offset, on, KIND };
})();
