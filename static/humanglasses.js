// ---------- glasses for made people ----------
// Fitted to whoever wears them: the lenses sit in front of their own eyes, the bridge on their own nose and the arms
// run back beside their head to the ears. "wear.glasses" is { kind, color, lens }.
if (typeof Human !== 'undefined' && Human?.wear) (() => {
  const T = window.RiptideThree, { clamp, CM } = Human, V = (x, y, z) => new T.Vector3(x, y, z);
  const KINDS = { none: 'None', round: 'Round', square: 'Square', thin: 'Thin metal', wide: 'Wide', sun: 'Sunglasses' };
  // [half width, half height, how square, how thick the frame, how much the top is wider than the bottom, lens colour, how dark the lens]
  const CUT = { round: [2.35, 2.25, 2.0, .17, .02, '#dfe9ef', .07], square: [2.65, 1.95, 3.6, .24, .06, '#dfe9ef', .07], thin: [2.45, 1.95, 2.6, .075, .05, '#dfe9ef', .06], wide: [2.95, 2.30, 2.7, .22, .10, '#dfe9ef', .07], sun: [2.85, 2.25, 3.0, .26, .10, '#14161a', .86] };
  const outline = ([w, h, sq, , top], k = 1) => Array.from({ length: 72 }, (_, i) => { const a = i / 72 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), y = Math.sign(s) * Math.abs(s) ** (2 / sq) * h; return [Math.sign(c) * Math.abs(c) ** (2 / sq) * w * (1 + top * y / h) * k, y * k]; });
  Human.PARTS_OF.push((g, kit) => {
    const p = kit.W.wear?.glasses, o = typeof p === 'string' ? { kind: p } : p || {}, cut = CUT[o.kind]; if (!cut) return;
    const { H } = Human.data, S = kit.S, P = S.P, bone = kit.B.list[H.boneAt.Head], J = S.J[H.boneAt.Head], [eL, eR] = S.eyes, ey = (eL[1] + eR[1]) / 2, ex = (Math.abs(eL[0]) + Math.abs(eR[0])) / 2, r = eL[3];
    // the nose where the bridge rests, and how wide the head is on the way back to the ears
    let nose = -99; const side = new Float32Array(16); for (let i = 0; i < P.length; i += 3) { const x = Math.abs(P[i]), y = P[i + 1] - ey, z = P[i + 2]; if (x < .5 && y > -.9 && y < .1) nose = Math.max(nose, z); if (y > -.6 && y < 1.4 && z > -6 && z < 10) { const k = Math.floor(z + 6); if (k < 16) side[k] = Math.max(side[k], x); } }
    const wide = z => { const f = clamp(z + 5.5, 0, 14.99), k = Math.floor(f); return side[k] + (side[Math.min(15, k + 1)] - side[k]) * (f - k); };
    const cx = Math.max(ex * 1.02, cut[0] + .75), cy = ey - .35, z0 = Math.max(nose + .12, eL[2] + r + 1.05), bend = x => z0 - .022 * x * x, all = new T.Group(); all.name = 'Glasses';
    const metal = o.kind === 'thin', base = new T.Color(); try { base.set(o.color || (metal ? '#b9a27a' : '#1b1715')); } catch { base.set('#1b1715'); }
    const frame = new T.MeshPhysicalMaterial({ name: 'Frame', color: base, metalness: metal ? 1 : 0, roughness: metal ? .28 : .22, clearcoat: metal ? 0 : .8, clearcoatRoughness: .1 }), glass = new T.MeshPhysicalMaterial({ name: 'Lens', color: o.lens || cut[5], transparent: true, opacity: cut[6], roughness: .02, metalness: 0, clearcoat: 1, clearcoatRoughness: .01, side: T.DoubleSide, depthWrite: false });
    const put = (geo, m) => { const q = new T.Mesh(geo, m); q.name = m.name; q.castShadow = m === frame || cut[6] > .5; q.receiveShadow = m === frame; all.add(q); }, tube = (pts, rad, closed, n = 72) => put(new T.TubeGeometry(new T.CatmullRomCurve3(pts, !!closed, 'centripetal'), n, rad, 10, !!closed), frame);
    for (const s of [1, -1]) {
      const rim = outline(cut).map(([x, y]) => V(s * (cx + x), cy + y, bend(cx + x) - (y > 0 ? 0 : .05 * -y))); tube(rim, cut[3], true, 144);
      const shape = new T.Shape(outline(cut, .985).map(([x, y]) => new T.Vector2(x, y))), lens = new T.ShapeGeometry(shape, 1), q = lens.attributes.position; for (let i = 0; i < q.count; i++) { const x = cx + q.getX(i), y = q.getY(i); q.setXYZ(i, s * x, cy + y, bend(x) - (y > 0 ? 0 : .05 * -y) + .02); } if (s < 0) { const a = lens.index.array; for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]]; } lens.computeVertexNormals(); put(lens, glass);
      // the arm: out from the corner, back beside the head, over the ear and down behind it
      const x0 = cx + cut[0] * (1 + cut[4] * .5), y0 = cy + cut[1] * .52, zf = bend(x0), pts = [V(s * (x0 - .05), y0, zf), V(s * (x0 + .28), y0, zf - .35)]; for (const z of [6, 3, 0, -2]) if (z < zf - 1.2) pts.push(V(s * Math.max(wide(z) + .22, 0), y0 - (zf - z) * .012, z)); const e = wide(-2.4) + .12; pts.push(V(s * e, y0 - .55, -3.4), V(s * (e - .25), y0 - 2.1, -4.3), V(s * (e - .45), y0 - 3.4, -4.6)); tube(pts, Math.max(.075, cut[3] * .62), false, 90);
      if (metal) put(new T.SphereGeometry(.2, 12, 10).scale(.55, 1.3, .8).translate(s * .82, cy - .75, z0 - .55), frame);
    }
    const inner = cx - cut[0]; tube([V(inner + .02, cy + .45, bend(inner)), V(inner * .5, cy + .78, z0 + .1), V(0, cy + .86, z0 + .14), V(-inner * .5, cy + .78, z0 + .1), V(-inner - .02, cy + .45, bend(inner))], cut[3] * .95, false, 40);
    all.position.set(-J.x * CM, -J.y * CM, -J.z * CM); all.scale.setScalar(CM); bone.add(all);
  });
  Human.glasses = { KINDS };
})();
