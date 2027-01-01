// White balance from the picture: under Grade, Pick something white or grey, then click a spot on the canvas that
// should have no colour (a white wall, a grey card, a cloud, a shirt). Warmth and Tint are set so that spot comes out
// neutral, and so does the rest of the light it was lit by. Auto does the same from the whole layer at once, taking
// the colour cast of its light from how its colours add up. Either sets keys at the playhead when Warmth or Tint is
// keyed. It works on pictures, footage and adjustment layers (correcting everything under them) and on any layer with
// a grade. Agents use white_balance.
const WhiteBal = (() => {
  const can = L => !!L && !!PROPS[L.type]?.includes('temp');
  const clampV = v => Math.max(-100, Math.min(100, v));
  // Warmth and Tint as the grade's per-channel gains (grade.js): warmer is more red, less blue; tint takes green away
  const gains = (t, ti) => [1 + t / 100 * .25, 1 - ti / 100 * .2, 1 - t / 100 * .25];
  // the Warmth and Tint that make a colour s come out neutral: gains in proportion to 1/s, red and blue's summing to 2
  function solve([r, g, b]) {
    const kr = 2 * b / (r + b), kg = 2 * r * b / (g * (r + b));
    return [clampV((kr - 1) / .25 * 100), clampV((1 - kg) / .2 * 100)];
  }

  // the frame as it is drawn with the layer's Warmth and Tint set to these, without touching its keys
  function frameWith(L, t, ti) {
    const was = { temp: L.p.temp, tint: L.p.tint, kt: L.keys.temp, ki: L.keys.tint };
    L.p.temp = t; L.p.tint = ti; delete L.keys.temp; delete L.keys.tint;
    const c = document.createElement('canvas'); c.width = S.w; c.height = S.h; const g = c.getContext('2d', { willReadFrequently: true });
    try { renderScene(g, time, 1, { frame: true }); }
    finally { L.p.temp = was.temp; L.p.tint = was.tint; if (was.kt) L.keys.temp = was.kt; if (was.ki) L.keys.tint = was.ki; }
    return g.getImageData(0, 0, S.w, S.h).data;
  }
  // the average colour of a 7 by 7 patch round a point
  function patch(d, x, y) {
    const s = [0, 0, 0]; let n = 0;
    for (let yy = Math.max(0, Math.round(y) - 3); yy <= Math.min(S.h - 1, Math.round(y) + 3); yy++)
      for (let xx = Math.max(0, Math.round(x) - 3); xx <= Math.min(S.w - 1, Math.round(x) + 3); xx++) { const j = (yy * S.w + xx) * 4; s[0] += d[j]; s[1] += d[j + 1]; s[2] += d[j + 2]; n++; }
    return s.map(v => v / Math.max(1, n));
  }
  const now = L => { const o = state(L, time); return [+o.temp || 0, +o.tint || 0]; };
  function set(L, t, ti) { setProp(L, 'temp', Math.round(t)); setProp(L, 'tint', Math.round(ti)); refresh(); }

  // from a spot: the colour there, worked back through the current gains, and solved again until it is grey
  function fromSpot(L, x, y) {
    if (!can(L)) throw new Error('Select a picture, a clip or an adjustment layer first');
    if (!(x >= 0 && y >= 0 && x < S.w && y < S.h)) throw new Error('That spot is off the frame');
    let [t, ti] = now(L);
    // the spot has to be the layer's: a different Warmth changes it
    const a = patch(frameWith(L, 0, 0), x, y), b = patch(frameWith(L, 60, 0), x, y);
    if (Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]) < 3) throw new Error(`That spot is not part of ${L.name}: click where it shows`);
    if (Math.max(...a) >= 250) throw new Error('That spot is too bright to read (one of its colours is at full strength): pick a grey a little darker');
    if (Math.max(...a) < 12) throw new Error('That spot is too dark to read: pick a lighter grey or white');
    for (let i = 0; i < 6; i++) {
      const m = patch(frameWith(L, t, ti), x, y), k = gains(t, ti), src = m.map((v, c) => Math.max(1, v) / k[c]);
      const [nt, nti] = solve(src); const done = Math.abs(nt - t) < .3 && Math.abs(nti - ti) < .3; t = nt; ti = nti; if (done) break;
    }
    set(L, t, ti);
    const m = patch(frameWith(L, Math.round(t), Math.round(ti)), x, y), off = Math.max(...m) - Math.min(...m);
    const capped = Math.abs(t) >= 99.5 || Math.abs(ti) >= 99.5;
    status(capped ? `Warmth ${Math.round(t)}, Tint ${Math.round(ti)}: as far as they go, and the spot is still not quite grey` : `Warmth ${Math.round(t)}, Tint ${Math.round(ti)}: that spot is now neutral`);
    return { temp: Math.round(t), tint: Math.round(ti), spot: m.map(Math.round), off: Math.round(off), capped };
  }

  // auto: the light's colour from the layer's own pixels (a shades-of-grey average, which leans on the lighter ones
  // without trusting the single brightest), clipped and near-black pixels left out
  function auto(L) {
    if (!can(L)) throw new Error('Select a picture, a clip or an adjustment layer first');
    const a = frameWith(L, 0, 0), b = frameWith(L, 60, 0), idx = [];
    for (let j = 0; j < a.length; j += 4) if (Math.abs(a[j] - b[j]) + Math.abs(a[j + 2] - b[j + 2]) >= 4) idx.push(j);
    if (idx.length < 50) throw new Error(`${L.name} does not show in the frame at the playhead`);
    const est = d => { const s = [0, 0, 0]; let n = 0;
      for (const j of idx) { const r = d[j], g = d[j + 1], bb = d[j + 2], mx = Math.max(r, g, bb); if (mx >= 250 || mx < 16) continue; s[0] += r ** 6; s[1] += g ** 6; s[2] += bb ** 6; n++; }
      return n < 30 ? null : s.map(v => (v / n) ** (1 / 6)); };
    let [t, ti] = [0, 0], e0 = est(a); if (!e0) throw new Error(`${L.name} is almost all clipped white or black at the playhead: nothing to read the light from`);
    [t, ti] = solve(e0);
    for (let i = 0; i < 3; i++) {
      const e = est(frameWith(L, t, ti)); if (!e) break; const k = gains(t, ti), [nt, nti] = solve(e.map((v, c) => v / k[c]));
      const done = Math.abs(nt - t) < .3 && Math.abs(nti - ti) < .3; t = nt; ti = nti; if (done) break;
    }
    set(L, t, ti); status(`Auto white balance: Warmth ${Math.round(t)}, Tint ${Math.round(ti)}`);
    return { temp: Math.round(t), tint: Math.round(ti) };
  }

  // ----- the buttons under Grade, and the click on the canvas -----
  let picking = null;
  const panel = L => can(L) ? `<div class="btnrow wide"><button class="tb small${picking === L.id ? ' on' : ''}" data-wbal="pick" title="Click a spot on the canvas that should have no colour">${picking === L.id ? 'Click something white or grey…' : 'Pick something white or grey'}</button><button class="tb small" data-wbal="auto" title="Set Warmth and Tint from the whole layer">Auto</button></div>` : '';
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-wbal]'); if (!b) return; const L = cur(); if (!can(L)) return;
    if (b.dataset.wbal === 'pick') { picking = picking === L.id ? null : L.id; renderProps(); if (picking) status('Click a spot that should be white or grey, on the canvas. Esc to stop'); }
    else { try { auto(L); } catch (err) { status(err.message); } }
  });
  cv.addEventListener('pointerdown', e => {
    if (!picking || e.button) return; const L = S.layers.find(l => l.id === picking); picking = null; if (!L) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const [x, y] = toCanvas(e); try { fromSpot(L, x, y); } catch (err) { status(err.message); renderProps(); }
  }, true);
  addEventListener('keydown', e => { if (picking && e.key === 'Escape') { e.stopImmediatePropagation(); picking = null; renderProps(); status('Stopped picking'); } }, true);

  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Colour', 'White balance: pick something white or grey on the canvas', '', () => { const L = cur(); if (!can(L)) return status('Select a picture, a clip or an adjustment layer first'); picking = L.id; renderProps(); status('Click a spot that should be white or grey, on the canvas. Esc to stop'); });
  addCmd('Colour', 'Auto white balance', '', () => { try { auto(cur()); } catch (err) { status(err.message); } });

  Object.assign(LIVE.ops, {
    white_balance: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (a.x == null && a.y == null) { const r = auto(L); return { ok: true, message: `${L.name}: Warmth ${r.temp}, Tint ${r.tint} (auto)`, ...r }; }
      const r = fromSpot(L, +a.x, +a.y); return { ok: true, message: `${L.name}: Warmth ${r.temp}, Tint ${r.tint}${r.capped ? ' (as far as they go)' : ''}`, ...r };
    },
  });
  return { panel, fromSpot, auto, solve, get picking() { return picking; } };
})();
