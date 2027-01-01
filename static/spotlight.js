// Spotlight and magnifier, for showing people where to look in a demo, a tutorial or a breakdown. Both are made with
// an adjustment layer (its Spotlight section, or Spotlight a part of the frame and Magnifier in the palette): its
// box is the place. Spotlight darkens everything round it by Dark % with a Soft px edge, so the eye goes to what is
// in it; Magnifier shows what is under it (or Look at X and Y px away from it) larger by Zoom %, in a round or
// rounded lens with a Rim px border of Rim colour and a soft shadow. Shape is Round or Box. Move, size and key the
// layer to follow what matters. Agents use spotlight.
const Spotlight = (() => {
  const KIND = [['none', 'None'], ['spot', 'Spotlight'], ['lens', 'Magnifier']];
  const SHAPES = [['round', 'Round'], ['box', 'Box']];
  const KEYS = ['sptKind', 'sptShape', 'sptDark', 'sptSoft', 'sptZoom', 'sptBorder', 'sptColor', 'sptX', 'sptY'];
  Object.assign(DEFAULTS, { sptKind: 'none', sptShape: 'round', sptDark: 65, sptSoft: 40, sptZoom: 200, sptBorder: 4, sptColor: '#ffffff', sptX: 0, sptY: 0 });
  Object.assign(LABEL, { sptKind: 'Spotlight', sptShape: 'Shape', sptDark: 'Dark %', sptSoft: 'Soft px', sptZoom: 'Zoom %', sptBorder: 'Rim px', sptColor: 'Rim colour', sptX: 'Look at X px', sptY: 'Look at Y px' });
  FRAME_CHOICES.sptKind = KIND; FRAME_CHOICES.sptShape = SHAPES;
  if (PROPS.adjust && !PROPS.adjust.includes('sptKind')) PROPS.adjust.push(...KEYS);
  if (typeof COLORS !== 'undefined' && Array.isArray(COLORS) && !COLORS.includes('sptColor')) COLORS.push('sptColor');
  GROUPS.push(['Spotlight', KEYS]); ANIM.push('sptDark', 'sptSoft', 'sptZoom', 'sptBorder', 'sptX', 'sptY');
  const SHOW = (window.PROP_SHOW ||= {}); const LENS = ['sptZoom', 'sptBorder', 'sptColor', 'sptX', 'sptY'], SPOT = ['sptDark', 'sptSoft'];
  for (const k of KEYS.slice(1)) SHOW[k] = L => { const kd = L.p.sptKind || 'none'; return kd !== 'none' && (!LENS.includes(k) || kd === 'lens') && (!SPOT.includes(k) || kd === 'spot'); };
  const on = o => o.sptKind === 'spot' || o.sptKind === 'lens';
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function shape(c, o, x, y, w, h) {
    c.beginPath();
    if ((o.sptShape || 'round') === 'round') c.ellipse(x + w / 2, y + h / 2, Math.max(.5, w / 2), Math.max(.5, h / 2), 0, 0, 6.2832);
    else c.roundRect(x, y, w, h, Math.min(w, h) * .08);
  }
  function apply(A, rg, o, box, k, L, t, under) {
    if (L?.type !== 'adjust') return;
    const a = A.c, W = A.cv.width, H = A.cv.height;
    a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over'; a.filter = 'none';
    if (o.sptKind === 'spot') {
      // the dark everywhere, then a hole the shape of the box with a soft edge, through which what is under shows
      a.clearRect(0, 0, W, H); a.fillStyle = `rgba(0,0,0,${(clamp(num(o.sptDark, 65), 0, 100) / 100).toFixed(3)})`; a.fillRect(0, 0, W, H);
      const soft = Math.max(0, num(o.sptSoft, 40)) * k; a.globalCompositeOperation = 'destination-out';
      if (soft > .5) a.filter = `blur(${(soft / 2).toFixed(1)}px)`;
      a.fillStyle = '#000'; shape(a, o, box.x, box.y, box.w, box.h); a.fill(); a.filter = 'none';
    } else if (under) {
      // the lens: what is under it, or a place Look at away, drawn larger in the box, a rim round it and a shadow
      const z = Math.max(.1, clamp(num(o.sptZoom, 200), 10, 2000) / 100), cx = box.x + box.w / 2 + num(o.sptX, 0) * k, cy = box.y + box.h / 2 + num(o.sptY, 0) * k;
      const sw = box.w / z, sh = box.h / z, rim = Math.max(0, num(o.sptBorder, 4)) * k;
      a.clearRect(0, 0, W, H);
      a.save(); a.shadowColor = 'rgba(0,0,0,.45)'; a.shadowBlur = 18 * k; a.shadowOffsetY = 6 * k; a.fillStyle = '#000'; shape(a, o, box.x, box.y, box.w, box.h); a.fill(); a.restore();
      a.save(); shape(a, o, box.x, box.y, box.w, box.h); a.clip(); a.clearRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4); a.imageSmoothingQuality = 'high';
      a.drawImage(under.canvas, cx - sw / 2, cy - sh / 2, sw, sh, box.x, box.y, box.w, box.h); a.restore();
      if (rim > 0) { a.strokeStyle = /^#[0-9a-f]{6}$/i.test(o.sptColor || '') ? o.sptColor : '#ffffff'; a.lineWidth = rim; shape(a, o, box.x + rim / 2, box.y + rim / 2, box.w - rim, box.h - rim); a.stroke(); }
    }
    a.restore();
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  const make = (kind, name) => { commit(); const w = Math.round(S.w / 3), h = kind === 'lens' ? w : Math.round(S.h / 3);
    const L = makeLayer('adjust', { ...(typeof NEW_LAYER !== 'undefined' ? NEW_LAYER.adjust || {} : {}), x: S.w / 2, y: S.h / 2, w, h }, name); L.p.sptKind = kind; sel = L.id; refresh(true); return L; };
  if (typeof COMMANDS !== 'undefined') COMMANDS.push({ group: 'Layer', label: 'Spotlight a part of the frame', keys: [], run: () => make('spot', 'Spotlight') }, { group: 'Layer', label: 'Magnifier', keys: [], run: () => make('lens', 'Magnifier') });
  Object.assign(LIVE.ops, {
    spotlight: a => {
      const kinds = KIND.map(q => q[0]); if (a?.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      if (a.shape != null && !SHAPES.some(q => q[0] === a.shape)) throw new Error('shape is round or box');
      for (const [k2, lo, hi] of [['dark', 0, 100], ['soft', 0, 1000], ['zoom', 10, 2000], ['rim', 0, 200], ['x', -20000, 20000], ['y', -20000, 20000], ['w', 4, 20000], ['h', 4, 20000], ['look_x', -20000, 20000], ['look_y', -20000, 20000]])
        if (a[k2] != null && !(+a[k2] >= lo && +a[k2] <= hi)) throw new Error(`${k2} is ${lo} to ${hi}`);
      if (a.rim_color != null && !/^#[0-9a-f]{6}$/i.test(a.rim_color)) throw new Error('rim_color is a colour such as #ffffff');
      let L = a.layer != null ? S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer) : null;
      if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L && L.type !== 'adjust') throw new Error(`${L.name} is not an adjustment layer: leave layer out to make one`);
      const kind = a.kind ?? (L && on(L.p) ? L.p.sptKind : 'spot');
      if (!L) L = make(kind === 'none' ? 'spot' : kind, a.name || (kind === 'lens' ? 'Magnifier' : 'Spotlight')); else commit();
      const set = { sptKind: kind, sptShape: a.shape, sptDark: a.dark, sptSoft: a.soft, sptZoom: a.zoom, sptBorder: a.rim, sptColor: a.rim_color, sptX: a.look_x, sptY: a.look_y, x: a.x, y: a.y, w: a.w, h: a.h };
      for (const [k2, v] of Object.entries(set)) if (v != null) { delete L.keys[k2]; L.p[k2] = typeof v === 'string' ? v : +v; } refresh(true);
      return { ok: true, layer: L.name, id: L.id, kind: L.p.sptKind, box: [L.p.x, L.p.y, L.p.w, L.p.h] };
    },
  });
  return { apply, on };
})();
