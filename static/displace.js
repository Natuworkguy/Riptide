// Displace: a layer's pixels pushed about by another layer, the map, as a motion app's displacement map does. Where
// the map is lighter than middle grey the picture is pushed one way and where it is darker the other, by up to the
// amounts across and down; with Red and green the map's red pushes across and its green down, with Brightness its
// lightness pushes both. A noise picture or a blurred pattern makes heat haze or water, a moving one makes ripples, a
// word or a shape makes a glass embossed with it, and a clip makes its own movement shake the picture. The map is
// drawn where it is, hidden or not (hide it to see only what it does); a clear part of it moves nothing. It works on
// an adjustment layer too, pushing everything under it. Agents use displace.
const Displace = (() => {
  const KEYS = ['dmap', 'dmapUse', 'dmapX', 'dmapY'];
  Object.assign(DEFAULTS, { dmap: '', dmapUse: 'rg', dmapX: 30, dmapY: 30 });
  Object.assign(LABEL, { dmap: 'Map layer', dmapUse: 'Push by', dmapX: 'Across px', dmapY: 'Down px' });
  FRAME_CHOICES.dmapUse = [['rg', 'Red and green'], ['luma', 'Brightness']];
  Object.defineProperty(FRAME_CHOICES, 'dmap', { enumerable: false, configurable: true, get: () => [['', 'None'], ...S.layers.filter(l => l.id !== sel).map(l => [String(l.id), l.name])] });
  ANIM.push('dmapX', 'dmapY');
  for (const [t, keys] of Object.entries(PROPS)) if (keys.includes('blur') || t === 'adjust') keys.push(...KEYS);
  GROUPS.push(['Displace', KEYS]);

  const mapOf = (L, o) => { const id = String(o.dmap ?? ''); if (!id) return null; const M = S.layers.find(l => String(l.id) === id); return M && M !== L ? M : null; };
  const on = (L, o) => !!mapOf(L, o) && (Math.abs(+o.dmapX || 0) > .01 || Math.abs(+o.dmapY || 0) > .01);
  const wants = L => !!L.p.dmap && (Math.abs(+L.p.dmapX || 0) > .01 || Math.abs(+L.p.dmapY || 0) > .01 || !!L.keys.dmapX?.length || !!L.keys.dmapY?.length);
  // the layer's sheet A pushed about by its map, drawn on a sheet of its own in the same place; M is the transform
  // the layer was drawn with (the canvas's size and, in a group, the group's move)
  function apply(A, L, o, t, M, W, H) {
    const ML = mapOf(L, o); if (!ML) return;
    const k = Math.hypot(M.a, M.b), ax = (+o.dmapX || 0) * k, ay = (+o.dmapY || 0) * k;
    const B = sheet(33, W, H); B.c.setTransform(M); try { drawLayer(B.c, ML, t); } catch (e) { return; } B.c.setTransform(1, 0, 0, 1, 0, 0);
    const src = A.c.getImageData(0, 0, W, H), map = B.c.getImageData(0, 0, W, H).data, S0 = src.data, out = A.c.createImageData(W, H), D = out.data, luma = o.dmapUse === 'luma';
    for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j += 4) {
      const ma = map[j + 3] / 255;
      if (ma < .004) { D[j] = S0[j]; D[j + 1] = S0[j + 1]; D[j + 2] = S0[j + 2]; D[j + 3] = S0[j + 3]; continue; }
      let u, v; if (luma) { const l = (.299 * map[j] + .587 * map[j + 1] + .114 * map[j + 2] - 127.5) / 127.5; u = v = l; } else { u = (map[j] - 127.5) / 127.5; v = (map[j + 1] - 127.5) / 127.5; }
      // read from where the push came from, smoothly between pixels; a clear edge past the picture
      const sx = x + u * ax * ma, sy = y + v * ay * ma, x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
      for (let c = 0; c < 4; c++) {
        const g = (xx, yy) => xx < 0 || yy < 0 || xx >= W || yy >= H ? 0 : S0[(yy * W + xx) * 4 + c];
        const top = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * fx, bot = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * fx;
        D[j + c] = top + (bot - top) * fy;
      }
    }
    A.c.putImageData(out, 0, 0);
  }

  Object.assign(LIVE.ops, {
    displace: async a => {
      const find = (x, what) => S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x) || (() => { throw new Error(`No ${what} ${JSON.stringify(x)}`); })();
      const L = find(a.layer ?? sel, 'layer');
      if (!PROPS[L.type]?.includes('dmap')) throw new Error(`a ${L.type} layer can't be displaced`);
      if (a.map === '' || a.map === null || a.map === 'none') { L.p.dmap = ''; refresh(true); return { ok: true, message: `${L.name} is no longer displaced` }; }
      const ML = a.map != null ? find(a.map, 'map layer') : mapOf(L, L.p); if (!ML) throw new Error('give the map layer');
      if (ML === L) throw new Error('a layer can\'t be its own map');
      if (a.use != null && !FRAME_CHOICES.dmapUse.some(c => c[0] === a.use)) throw new Error('use is rg (red across, green down) or luma (brightness both ways)');
      L.p.dmap = String(ML.id); if (a.use) L.p.dmapUse = a.use; if (a.x != null) L.p.dmapX = +a.x || 0; if (a.y != null) L.p.dmapY = +a.y || 0;
      if (a.hide_map !== false) ML.hidden = true;
      refresh(true); return { ok: true, message: `${L.name} is pushed about by ${ML.name}, up to ${L.p.dmapX} across and ${L.p.dmapY} down` };
    },
  });
  return { on, wants, apply, KEYS };
})();
