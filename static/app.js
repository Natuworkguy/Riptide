// Riptide: a browser motion-design editor (layers, keyframes, timeline, MP4 export via the Python server).
const $ = s => document.querySelector(s);
const cv = $('#c'), ctx = cv.getContext('2d');
// status line in the footer (replaces pop-up toasts)
let stT; function status(m) { const s = $('#status'); s.textContent = m; if (s.classList.contains('show')) { s.classList.remove('show'); void s.offsetWidth; } s.classList.add('show'); clearTimeout(stT); stT = setTimeout(() => s.classList.remove('show'), 3500); }

// ---------- easing ----------
const P = Math.pow, PI = Math.PI;
const outB = t => { const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375; return n * (t -= 2.625 / d) * t + .984375; };
const EASE_LIST = [
  ['linear', 'Linear', 'Basic', t => t],
  ['step', 'Hold', 'Basic', t => t < 1 ? 0 : 1],
  ['sineIn', 'Sine in', 'Gentle', t => 1 - Math.cos(t * PI / 2)],
  ['sineOut', 'Sine out', 'Gentle', t => Math.sin(t * PI / 2)],
  ['sineInOut', 'Sine in-out', 'Gentle', t => -(Math.cos(PI * t) - 1) / 2],
  ['easeIn', 'Cubic in', 'Standard', t => t * t * t],
  ['easeOut', 'Cubic out', 'Standard', t => 1 - P(1 - t, 3)],
  ['easeInOut', 'Cubic in-out', 'Standard', t => t < .5 ? 4 * t * t * t : 1 - P(-2 * t + 2, 3) / 2],
  ['quartOut', 'Quart out', 'Strong', t => 1 - P(1 - t, 4)],
  ['quartInOut', 'Quart in-out', 'Strong', t => t < .5 ? 8 * t ** 4 : 1 - P(-2 * t + 2, 4) / 2],
  ['expoIn', 'Expo in', 'Strong', t => t === 0 ? 0 : P(2, 10 * t - 10)],
  ['expoOut', 'Expo out', 'Strong', t => t === 1 ? 1 : 1 - P(2, -10 * t)],
  ['expoInOut', 'Expo in-out', 'Strong', t => t === 0 || t === 1 ? t : t < .5 ? P(2, 20 * t - 10) / 2 : (2 - P(2, -20 * t + 10)) / 2],
  ['circOut', 'Circ out', 'Strong', t => Math.sqrt(1 - P(t - 1, 2))],
  ['circInOut', 'Circ in-out', 'Strong', t => t < .5 ? (1 - Math.sqrt(1 - P(2 * t, 2))) / 2 : (Math.sqrt(1 - P(-2 * t + 2, 2)) + 1) / 2],
  ['backIn', 'Back in', 'Playful', t => 2.70158 * t ** 3 - 1.70158 * t * t],
  ['back', 'Back out', 'Playful', t => 1 + 2.70158 * P(t - 1, 3) + 1.70158 * P(t - 1, 2)],
  ['backInOut', 'Back in-out', 'Playful', t => { const c = 2.5949; return t < .5 ? (P(2 * t, 2) * ((c + 1) * 2 * t - c)) / 2 : (P(2 * t - 2, 2) * ((c + 1) * (t * 2 - 2) + c) + 2) / 2; }],
  ['elastic', 'Elastic out', 'Playful', t => t === 0 || t === 1 ? t : P(2, -10 * t) * Math.sin((t * 10 - .75) * (2 * PI / 3)) + 1],
  ['elasticIn', 'Elastic in', 'Playful', t => t === 0 || t === 1 ? t : -P(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * (2 * PI / 3))],
  ['spring', 'Spring', 'Playful', t => 1 - Math.cos(t * PI * 4.5) * Math.exp(-t * 6)],
  ['bounce', 'Bounce out', 'Playful', outB],
  ['bounceIn', 'Bounce in', 'Playful', t => 1 - outB(1 - t)],
];
const EASES = Object.fromEntries(EASE_LIST.map(e => [e[0], e[3]]));
const EASE_ITEMS = EASE_LIST.map(([value, label, group]) => ({ value, label, group }));
const easeName = v => v === 'bezier' ? 'Custom curve' : EASE_LIST.find(e => e[0] === v)?.[1] || v;
// A custom curve, shaped in the graph editor: a key's ease 'bezier' with bz [x1, y1, x2, y2], as CSS's
// cubic-bezier(): the two handles, x across the time to the next key and y up the change in value (y may overshoot).
const BEZ = new Map();
function bezier([x1, y1, x2, y2]) {
  const id = `${x1},${y1},${x2},${y2}`; let f = BEZ.get(id); if (f) return f;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = s => ((ax * s + bx) * s + cx) * s, Y = s => ((ay * s + by) * s + cy) * s, dX = s => (3 * ax * s + 2 * bx) * s + cx;
  f = t => {
    if (t <= 0) return 0; if (t >= 1) return 1;
    let s = t;
    for (let i = 0; i < 8; i++) { const e = X(s) - t; if (Math.abs(e) < 1e-6) return Y(s); const d = dX(s); if (Math.abs(d) < 1e-6) break; s -= e / d; }
    let lo = 0, hi = 1; s = t;
    for (let i = 0; i < 40; i++) { const x = X(s); if (Math.abs(x - t) < 1e-6) break; if (x < t) lo = s; else hi = s; s = (lo + hi) / 2; }
    return Y(s);
  };
  if (BEZ.size > 500) BEZ.clear(); BEZ.set(id, f); return f;
}
// what a key's ease does, as a function of 0..1
const easeFn = k => k.ease === 'bezier' && k.bz ? bezier(k.bz) : EASES[k.ease] || EASES.easeInOut;
// the named eases as handles, near enough to start shaping from; the rest (elastic, bounce, hold) start straight
const BEZ_OF = { linear: [1 / 3, 1 / 3, 2 / 3, 2 / 3], sineIn: [.12, 0, .39, 0], sineOut: [.61, 1, .88, 1], sineInOut: [.37, 0, .63, 1],
  easeIn: [.32, 0, .67, 0], easeOut: [.33, 1, .68, 1], easeInOut: [.65, 0, .35, 1], quartOut: [.25, 1, .5, 1], quartInOut: [.76, 0, .24, 1],
  expoIn: [.7, 0, .84, 0], expoOut: [.16, 1, .3, 1], expoInOut: [.87, 0, .13, 1], circOut: [0, .55, .45, 1], circInOut: [.85, 0, .15, 1],
  backIn: [.36, 0, .66, -.56], back: [.34, 1.56, .64, 1], backInOut: [.68, -.6, .32, 1.6] };
const handlesOf = k => k.ease === 'bezier' && k.bz ? k.bz : BEZ_OF[k.ease || 'easeInOut'] || BEZ_OF.linear;
// "cubic-bezier(.2, .8, .2, 1)", as an agent or a person may write it
const parseBezier = e => { const m = typeof e === 'string' && e.replace(/\s+/g, '').match(/^cubic-bezier\(([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)\)$/i);
  if (!m) return null; const v = m.slice(1).map(Number); return v.every(isFinite) ? [Math.max(0, Math.min(1, v[0])), v[1], Math.max(0, Math.min(1, v[2])), v[3]] : null; };
function curveSVG(name, w = 34, h = 22, fn = null) {
  const f = fn || EASES[name] || EASES.easeInOut, pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(`${(t * w).toFixed(1)},${(h - 4 - f(t) * (h - 8)).toFixed(1)}`); }
  return `<svg class="curve" viewBox="0 -2 ${w} ${h + 4}" width="${w}" height="${h}"><polyline points="${pts.join(' ')}"/></svg>`;
}

// ---------- model ----------
const ANIM = ['pathd', 'paraGap', 'weight', 'x', 'y', 'w', 'h', 'rotation', 'scale', 'sx', 'sy', 'opacity', 'radius', 'fill', 'fill2', 'mid1', 'mid2', 'mid3', 'gradAngle', 'gradMorph', 'stroke', 'strokeWidth',
  'blur', 'shadow', 'rgb', 'size', 'reveal', 'erase', 'sweep', 'spacing', 'bright', 'contrast', 'sat', 'hue', 'gray', 'sepia', 'invert',
  'boil', 'vapor', 'echo', 'echoGap', 'echoFade', 'echoScale', 'rays', 'raysLen', 'raysX', 'raysY', 'raysThr', 'raysTint', 'zblur', 'mosaic', 'film', 'filmGrain', 'filmHalo', 'filmWeave', 'filmFade', 'smear', 'smearAt', 'flute', 'fluteBend', 'fluteStreak', 'fluteLines', 'fluteShine', 'fluteChroma', 'fluteShift', 'cutEdge', 'cutGrow', 'count', 'lineLen', 'thick', 'hole', 'rush', 'cover', 'holeX', 'holeY', 'soft', 'drift', 'glints', 'morph', 'wobble', 'rotX', 'rotY', 'z', 'd', 'lightAngle', 'orbit', 'tilt', 'dolly', 'zoom', ...Figure.JOINTS, 'side', 'limb', 'caps', 'lineh', 'speed', 'vol',
  'mx', 'my', 'mw', 'mh', 'mround', 'feather', 'keyTol', 'keySoft', 'spill', 'lumaCut', 'lumaSoft', ...Grade.GRADE, ...Grade.WHEELS, ...Grade.KEEP, ...Grade.TONE, ...Grade.QUAL.filter(k => !['qual', 'qInvert', 'qShow'].includes(k)), 'vig', 'vigSize', 'lutMix', ...Photo.DEV];
const ADJUST = ['bright', 'contrast', 'sat', 'hue', 'gray', 'sepia', 'invert'];
// Frosted glass: a shape that blurs whatever is under it, tinted with its own fill and lit along its edge (see glassPane)
const GLASSP = ['frost', 'frostTint', 'frostEdge'];
// a video clip's own time and sound: its speed (keyframed, a ramp), playing backwards, and its volume and fades
const CLIP = ['speed', 'reverse', 'keepPitch', 'tween', 'vol', 'apan', 'mute', 'afadeIn', 'afadeOut'];
// Finishing, on any layer that draws: a mask cut from it (a box, an oval or a shape drawn point by point, with soft
// edges), or the layer above it used as its matte; a colour grade; a vignette; a 3D LUT
const MASK = ['mask', 'matte', 'mx', 'my', 'mw', 'mh', 'mround', 'feather', 'minv'];
const LOOKP = ['vig', 'vigSize', 'lut', 'lutMix'];
const FINISH = [...MASK, 'mpts', ...Grade.GRADE, 'wheels', ...Grade.WHEELS, 'curves', ...Grade.KEEP, ...Grade.QUAL, ...Grade.TONE, ...LOOKP];
// Developing a photo (photo.js): highlights, shadows, whites, blacks, clarity, texture, dehaze, vibrance, noise
// reduction and the colour mixer; on pictures, video, adjustment layers and 3D worlds. Pictures and video can be
// cropped and straightened and take local adjustments (brush, radial, linear); pictures can have spots healed.
const DEVP = [...Photo.DEV, 'hsl'], CROPP = ['crop', 'straighten'];
// keying out a green screen: pictures and video only
const KEYP = ['chroma', 'keyColor', 'keyTol', 'keySoft', 'spill'];
// Luma key: the dark (or bright) parts taken out by how light they are, for fire, smoke, sparks and light leaks shot on black
const LUMAP = ['lumaKey', 'lumaCut', 'lumaSoft'];
const LUMA_KINDS = [['none', 'Off'], ['dark', 'The darks'], ['light', 'The brights']];
// Echo: copies of the layer from a moment before, fading, each a little bigger if Echo grow is on: the trail a fast
// move leaves, or rings pulsing off a logo. Zoom blur: the layer smeared out from its centre, as a rush forward does.
const ECHO = ['echo', 'echoGap', 'echoFade', 'echoScale'];
// Light rays: shafts of light streaming out of the layer's bright parts, away from a point (its middle, or moved)
const RAYS = ['rays', 'raysLen', 'raysX', 'raysY', 'raysThr', 'raysTint'];
// copies of the layer, each moved, turned, sized and faded on from the one before, and later in its animation
const REPEAT = ['rep', 'repX', 'repY', 'repRot', 'repScale', 'repFade', 'repDelay'];
// on a drawn line (along.js): which line, how far along, turned with it, and for words how far above it
const ALONG = ['along', 'alongAt', 'alongTurn', 'alongLift'];
// layer styles (styles.js): drop shadow, outer glow, outline, inner shadow, inner glow, colour overlay, bevel
const STYLE = Styles.KEYS;
// motion blur: a moving layer drawn as it looks across the shutter (Shutter °, 180 is half a frame)
const MBLUR = ['mblur', 'mbAngle'];
// corner pin (cornerpin.js): the layer's four corners moved anywhere, the picture following in perspective
const CPIN = ['cpin', 'cp1x', 'cp1y', 'cp2x', 'cp2y', 'cp3x', 'cp3y', 'cp4x', 'cp4y'];
const WARPP = ['warpStyle', 'warpBend', 'warp'];
const LENSP = ['lensBend', 'lensFill'];
// Pixel smear: bright pixels dragged out into streaks, the datamosh look of a frame melting
const SMEAR = ['smear', 'smearDir', 'smearAt'];
// Fluted glass: the layer seen through a sheet of reeded glass, ribs side by side, each a little lens that squeezes and
// mirrors what is behind it, streaks it along its length, shines down its middle and splits colour at its edges
// 16 mm film, on an adjustment layer: what is under it as if shot on film and scanned: grain that moves every frame,
// the frame weaving a little in the gate, red halation round the highlights, lifted blacks and a fade, warm highs
// and teal shadows, a slow flicker. Film is how much of all of it; the rest tune one part each.
const FILM = ['film', 'filmGrain', 'filmHalo', 'filmWeave', 'filmFade'];
const FLUTE = ['flute', 'fluteDir', 'fluteBend', 'fluteStreak', 'fluteLines', 'fluteShine', 'fluteChroma', 'fluteShift'];
const COMMON = ['x', 'y', 'rotation', 'scale', 'sx', 'sy', 'opacity', 'blur', 'shadow', 'rgb', 'boil', 'vapor', ...ECHO, ...RAYS, 'zblur', 'mosaic', ...SMEAR, ...FLUTE, ...ADJUST, ...FINISH];
// cutting a person out of a picture or video with no green screen (cutout.js)
const CUTP = ['cutout', 'cutEdge', 'cutGrow'];
// Blurred fill: the layer drawn again behind itself, zoomed to fill the frame, blurred and darker, as vertical
// shorts fill the space round a wide clip
const FILLP = ['fillBehind', 'fillBlur', 'fillDim'];
// turned on X and Y and pushed back in depth: any layer with 3D on, and the 3D layers themselves
const DEPTH = ['rotX', 'rotY', 'z'];
const FLAT = [...COMMON, 'three', ...DEPTH, ...REPEAT, ...ALONG, ...STYLE, ...MBLUR, ...CPIN, ...WARPP, 'pinX', 'pinY'];
// Physics: what a layer does when it falls, and the scene's gravity, walls and air, set from any layer
const PHYS = [...Physics.FIELDS, ...Physics.SCENE];
// A frame is a group with frame on: a box of its own colour and corners behind its layers that can clip them, and
// can lay them out in a row, a column or wrapping rows with a gap and padding, growing to hug them (auto layout).
// a group's own time (see innerTime): where its layers start, how fast and how often over they play, or keyed by hand
const GTIME = ['gstart', 'gspeed', 'gloop', 'gtime'];
const FRAMEP = ['frame', 'vmode', 'ffill', 'fopacity', 'fstroke', 'fradius', 'clip', 'layout', 'center', 'gap', 'pad', 'alignItems', 'hug'];
// a frame's layout grid (layoutgrid.js): columns, rows or a square grid drawn over it while designing, to line things up on
const LGRID = ['lgKind', 'lgCount', 'lgGutter', 'lgMargin', 'lgSize'];
const FRAME_CHOICES = { fstretch: [['ultra-condensed', 'Ultra condensed'], ['extra-condensed', 'Extra condensed'], ['condensed', 'Condensed'], ['semi-condensed', 'Semi condensed'], ['normal', 'Normal'], ['semi-expanded', 'Semi expanded'], ['expanded', 'Expanded'], ['extra-expanded', 'Extra expanded'], ['ultra-expanded', 'Ultra expanded']], tween: [['none', 'Repeat frames'], ['blend', 'Blend frames'], ['flow', 'Optical flow']], layout: [['none', 'None'], ['row', 'Row'], ['col', 'Column'], ['wrap', 'Wrap']], alignItems: [['start', 'Start'], ['center', 'Centre'], ['end', 'End']],
  // keeps what is in the frame in its middle: across, up and down, or both (along a layout, when the frame does not hug)
  center: [['none', 'Off'], ['x', 'Across'], ['y', 'Up and down'], ['both', 'Both ways']],
  lgKind: [['none', 'None'], ['columns', 'Columns'], ['rows', 'Rows'], ['grid', 'Square grid']] };
const PROPS = {
  rect:    [...FLAT, 'fit', 'fitPad', 'w', 'h', 'radius', 'fill', 'grad', 'mid1', 'mid2', 'mid3', 'fill2', 'gradAngle', 'gradMorph', 'stroke', 'strokeWidth', ...GLASSP, ...PHYS],
  ellipse: [...FLAT, 'fit', 'fitPad', 'w', 'h', 'fill', 'grad', 'mid1', 'mid2', 'mid3', 'fill2', 'gradAngle', 'gradMorph', 'stroke', 'strokeWidth', ...GLASSP, ...PHYS],
  star:    [...FLAT, 'w', 'h', 'points', 'fill', 'grad', 'mid1', 'mid2', 'mid3', 'fill2', 'gradAngle', 'gradMorph', 'stroke', 'strokeWidth', ...PHYS],
  polygon: [...FLAT, 'w', 'h', 'points', 'radius', 'fill', 'grad', 'mid1', 'mid2', 'mid3', 'fill2', 'gradAngle', 'gradMorph', 'stroke', 'strokeWidth', ...PHYS],
  arc:     [...FLAT, 'w', 'h', 'sweep', 'erase', 'stroke', 'strokeWidth', ...PHYS],
  wave:    [...FLAT, 'w', 'h', 'reveal', 'erase', 'stroke', 'strokeWidth', ...PHYS],
  // a line drawn by hand: SVG path data (pathd) in its own view box (vb), stretched to w × h, drawn on by reveal
  path:    [...FLAT, 'w', 'h', 'pathd', 'vb', 'reveal', 'erase', 'stroke', 'strokeWidth', 'ink', 'marker', 'pfill', 'fill', ...PHYS],
  // an organic shape: a soft polygon of points sides, pushed out of true by wobble, its outline changing as morph moves
  blob:    [...FLAT, 'w', 'h', 'points', 'wobble', 'morph', 'seed', 'form', 'fill', 'grad', 'mid1', 'mid2', 'mid3', 'fill2', 'gradAngle', 'gradMorph', 'stroke', 'strokeWidth', ...GLASSP, ...PHYS],
  text:    [...FLAT, ...Letters.KEYS, 'tstyle', 'text', 'font', 'size', 'weight', 'fstretch', 'italic', 'align', 'tcase', 'lineh', 'paraGap', 'wrapW', 'spacing', 'wordGap', 'reveal', 'retype', 'words', 'wordTimes', 'wordStart', 'wordEvery', 'wordMove', 'wordFill', 'fill', 'grad', 'mid1', 'mid2', 'mid3', 'fill2', 'gradAngle', 'gradMorph', 'stroke', 'strokeWidth', ...PHYS],
  image:   [...FLAT, ...LENSP, 'cels', 'w', 'h', ...CROPP, 'radius', 'stroke', 'strokeWidth', ...FILLP, ...CUTP, ...KEYP, ...LUMAP, ...DEVP, 'heal', 'local', ...PHYS],
  video:   [...FLAT, ...LENSP, 'w', 'h', ...CROPP, 'radius', 'stroke', 'strokeWidth', ...CLIP, ...FILLP, ...CUTP, ...KEYP, ...LUMAP, ...DEVP, 'local', ...PHYS],
  // speed lines: streaks rushing out from the middle of the box to its edge, as a dash forward or a hit
  speedlines: [...FLAT, 'w', 'h', 'count', 'lineLen', 'thick', 'hole', 'rush', 'seed', 'fill'],
  particles: [...FLAT, 'w', 'h', ...Particles.KEYS, 'fill', 'fill2', 'mid1'],
  // shoot through: something out of focus right in front of the lens (fabric, leaves, a light leak), a clear spot to
  // see the subject through, and glints of light blurred into soft discs
  through: [...FLAT, 'w', 'h', 'thing', 'fill', 'fill2', 'cover', 'hole', 'holeX', 'holeY', 'soft', 'drift', 'glints', 'seed'],
  // an adjustment layer: draws nothing itself, and grades, blurs and adjusts everything under it, within its box
  adjust:  ['x', 'y', 'w', 'h', 'rotation', 'opacity', 'blur', 'zblur', 'mosaic', 'rgb', ...FILM, ...SMEAR, ...FLUTE, ...ADJUST, ...FINISH.filter(k => k !== 'matte'), ...DEVP],
  shape3d: [...COMMON, ...DEPTH, 'w', 'h', 'd', 'shape', 'text', 'radius', 'fill', 'material', 'lightAngle'],
  model:   [...COMMON, ...DEPTH, 'w', 'h', 'lightAngle'],
  figure:  [...COMMON, 'w', 'h', 'fill', 'stroke', 'strokeWidth', 'side', 'limb', 'caps', ...Figure.JOINTS, ...PHYS],
  camera:  ['follow', 'followMix', 'x', 'y', 'orbit', 'tilt', 'dolly', 'zoom', 'rotation'],
  // a whole place to film (world3d.js): the 3D shapes and models above it stand in it
  world:   ['opacity', ...FILLP, ...ADJUST, ...FINISH, ...DEVP, ...World.FIELDS],
  // a group (see groupOf): draws nothing itself, and moves, turns, scales and fades its layers with its box
  group:   ['x', 'y', 'w', 'h', 'rotation', 'scale', 'sx', 'sy', 'opacity', 'pinX', 'pinY', 'combine', ...FRAMEP, ...LGRID, ...GTIME, ...STYLE],
};
// outline effects (bend.js) on every shape with an outline, and on a picture's or clip's edge
for (const t of ['rect', 'ellipse', 'star', 'polygon', 'arc', 'wave', 'path', 'blob', 'image', 'video']) PROPS[t].push(...Bend.KEYS);
ANIM.push('apan', 'warpBend', 'warp', 'lensBend', ...Bend.KEYS.filter(k => k !== 'bendSmooth'), ...REPEAT, ...STYLE, ...CPIN.slice(1), ...Particles.KEYS.filter(k => !['ptKind', 'ptRate', 'ptBurst', 'ptStop', 'ptLife', 'ptSeed', 'ptLimit', 'ptEmitter', 'ptColorMode'].includes(k)), ...Letters.KEYS.filter(k => k !== 'ltOrder'), 'mbAngle', 'alongAt', 'alongLift', 'gtime', 'frost', 'frostTint', 'frostEdge', 'marker', ...World.NUMBERS, ...World.COLORS, 'form', 'fitPad', 'followMix', 'wordGap', 'fillBlur', 'fillDim', 'ffill', 'fopacity', 'fstroke', 'fradius', 'gap', 'pad');
const GROUPS = [['Transform', ['x', 'y', 'w', 'h', 'd', 'rotation', 'scale', 'sx', 'sy']], ['Constraints', ['pinX', 'pinY']], ['Corner pin', CPIN], ['Warp', WARPP], ['Lens', LENSP], ['Crop', CROPP], ['Frame', FRAMEP], ['Layout grid', LGRID], ['Own time', GTIME],
  ['3D', ['three', 'shape', 'rotX', 'rotY', 'z', 'material', 'lightAngle']], ['Camera', ['follow', 'followMix', 'orbit', 'tilt', 'dolly', 'zoom']], ['Fit around', ['fit', 'fitPad']],
  ['Drawing', ['pathd', 'vb', 'ink', 'marker', 'pfill']], ['Frame by frame', ['cels']], ['Outline', Bend.KEYS], ['Frosted glass', GLASSP], ['Style', ['fill', 'grad', 'mid1', 'mid2', 'mid3', 'fill2', 'gradAngle', 'gradMorph', 'stroke', 'strokeWidth', 'radius', 'points', 'wobble', 'morph', 'seed', 'form', 'sweep', 'opacity']],
  ['Text', ['tstyle', 'text', 'font', 'weight', 'fstretch', 'size', 'lineh', 'paraGap', 'wrapW', 'italic', 'align', 'tcase', 'spacing', 'wordGap', 'reveal', 'retype']], ['Changing words', ['words', 'wordTimes', 'wordStart', 'wordEvery', 'wordMove', 'wordFill']], ['Pose', ['side', 'limb', 'caps', ...Figure.JOINTS]], ['Physics', PHYS],
  ['Clip', CLIP], ['Vertical short', FILLP], ['Speed lines', ['count', 'lineLen', 'thick', 'hole', 'rush']], ['Particles', Particles.KEYS], ['Shoot through', ['thing', 'cover', 'holeX', 'holeY', 'soft', 'drift', 'glints']], ['Effects', ['blur', 'zblur', 'mosaic', 'shadow', 'rgb', 'boil', 'vapor', ...MBLUR]], ['Light rays', RAYS], ['Combine shapes', ['combine']], ['Letter by letter', Letters.KEYS], ['Layer styles', STYLE], ['Echo', ECHO], ['Repeat', REPEAT], ['Along a path', ALONG], ['16 mm film', FILM], ['Pixel smear', SMEAR], ['Fluted glass', FLUTE], ['Cut out', CUTP], ['Adjust', ADJUST], ['Green screen', KEYP], ['Luma key', LUMAP], ['Mask', MASK],
  ['Grade', Grade.GRADE], ['Colour wheels', ['wheels']], ['Develop', Photo.DEV], ['Curves', ['curves']], ['Colour mixer', ['hsl']], ['Healing', ['heal']], ['Local adjustments', ['local']], ['Change one colour', Grade.QUAL], ['Tone', Grade.TONE], ['Keep one colour', Grade.KEEP], ['Vignette and LUT', LOOKP]];
GROUPS.splice(1, 0, ...World.GROUPS);
const LABEL = { paraGap: 'Paragraph gap', lgKind: 'Grid', lgCount: 'Count', lgGutter: 'Gutter', lgMargin: 'Margin', lgSize: 'Size', gstart: 'Start at s', gspeed: 'Speed %', gloop: 'Loop every s', gtime: 'Time s', w: 'Width', h: 'Height', x: 'X', y: 'Y', rotation: 'Rotate', scale: 'Scale', sx: 'Stretch X', sy: 'Stretch Y',
  opacity: 'Opacity', radius: 'Corners', fill: 'Fill', grad: 'Gradient', fill2: 'Fill 2', mid1: 'Via', mid2: 'Via 2', mid3: 'Via 3', gradAngle: 'Angle°', gradMorph: 'To radial %', stroke: 'Stroke', strokeWidth: 'Stroke W', blur: 'Blur', shadow: 'Shadow', rgb: 'RGB split',
  size: 'Font size', fstretch: 'Width', text: 'Text', points: 'Points', pathd: 'Path', vb: 'View box', pfill: 'Fill it', ink: 'Ink taper %', boil: 'Boil', vapor: 'Vaporize %', morph: 'Morph', wobble: 'Wobble', seed: 'Seed', form: 'Shape', weight: 'Weight', reveal: 'Reveal', erase: 'Erased', retype: 'Retype to', sweep: 'Sweep°', spacing: 'Tracking',
  lensBend: 'Lens bend %', lensFill: 'Fill the frame', warpStyle: 'Warp', warpBend: 'Bend %', warp: 'Warp grid', tstyle: 'Style', font: 'Font', italic: 'Italic', align: 'Align', tcase: 'Case', lineh: 'Leading', wrapW: 'Wrap at px', gmap: 'Gradient map %', gmapLo: 'Dark to', gmapHi: 'Light to', qual: 'Change it', qHue: 'Hue°', qWidth: 'Hue width°', qSatMin: 'Min sat %', qSoft: 'Soft°', qShift: 'Shift hue°', qSat: 'Saturation %', qLum: 'Lightness', qInvert: 'Invert', qShow: 'Show picked', poster: 'Posterize', thresh: 'Threshold', marker: 'Marker %', frost: 'Frost blur', frostTint: 'Tint %', frostEdge: 'Edge light %',
  words: 'Words', wordGap: 'Word gap %', wordTimes: 'Change at', wordStart: 'First change s', wordEvery: 'Then every s', wordMove: 'Change takes s', wordFill: 'Word colour',
  fit: 'Fit around', fitPad: 'Padding', follow: 'Follow layer', followMix: 'Follow %',
  mask: 'Mask', matte: 'Track matte', mx: 'Mask X', my: 'Mask Y', mw: 'Mask W', mh: 'Mask H', mround: 'Corners', feather: 'Feather',
  smear: 'Smear px', smearDir: 'Smear to°', smearAt: 'Brighter than %',
  film: 'Film %', filmGrain: 'Grain %', filmHalo: 'Halation %', filmWeave: 'Gate weave px', filmFade: 'Fade %',
  flute: 'Rib width px', fluteDir: 'Ribs run', fluteBend: 'Bend %', fluteStreak: 'Streak px', fluteLines: 'Fine lines %', fluteShine: 'Shine %', fluteChroma: 'Colour split px', fluteShift: 'Slide px',
  ...Styles.LABEL, ...Letters.LABEL, ...Particles.LABEL, ...Bend.LABEL, combine: 'Combine', mblur: 'Motion blur', mbAngle: 'Shutter °', pinX: 'Across', pinY: 'Down', cpin: 'Corner pin', cp1x: '↖ across', cp1y: '↖ down', cp2x: '↗ across', cp2y: '↗ down', cp3x: '↘ across', cp3y: '↘ down', cp4x: '↙ across', cp4y: '↙ down', along: 'On the line', alongAt: 'Along %', alongTurn: 'Turn with it', alongLift: 'Lift px',
  rep: 'Copies', repX: 'Step X', repY: 'Step Y', repRot: 'Turn each °', repScale: 'Size each %', repFade: 'Fade to %', repDelay: 'Delay each s',
  rays: 'Rays %', raysLen: 'Length %', raysX: 'From X %', raysY: 'From Y %', raysThr: 'Threshold %', raysTint: 'Colour',
  echo: 'Echoes', echoGap: 'Echo gap s', echoFade: 'Echo fade %', echoScale: 'Echo grow %', zblur: 'Zoom blur', mosaic: 'Mosaic px',
  fillBehind: 'Blurred fill', fillBlur: 'Fill blur', fillDim: 'Fill brightness %', cutout: 'Cut out person', cutEdge: 'Edge soft', cutGrow: 'Grow', count: 'Lines', lineLen: 'Length %', thick: 'Thickness', hole: 'Clear middle %', rush: 'Rush %', thing: 'In front', cover: 'Covers %', holeX: 'Clear spot x %', holeY: 'Clear spot y %', soft: 'Out of focus %', drift: 'Drift', glints: 'Glints',
  lumaKey: 'Take out', lumaCut: 'Level %', lumaSoft: 'Softness %', minv: 'Invert', chroma: 'Key out', keyColor: 'Key colour', keyTol: 'Tolerance', keySoft: 'Softness', spill: 'Spill %',
  temp: 'Warmth', tint: 'Tint', expo: 'Exposure', lvBlack: 'In black', gamma: 'Gamma', lvWhite: 'In white', outBlack: 'Out black',
  outWhite: 'Out white', liftHue: 'Lift hue°', liftAmt: 'Lift colour %', liftLum: 'Lift', gammaHue: 'Gamma hue°', gammaAmt: 'Gamma colour %', gammaLum: 'Gamma (mids)',
  gainHue: 'Gain hue°', gainAmt: 'Gain colour %', gainLum: 'Gain', offHue: 'Offset hue°', offAmt: 'Offset colour %', offLum: 'Offset', keep: 'Grey the rest %', keepHue: 'Keep hue°', keepRange: 'Hue range°', keepSoft: 'Edge soft°', vig: 'Vignette', vigSize: 'Size %', lut: 'LUT', lutMix: 'LUT mix %',
  speed: 'Speed %', reverse: 'Reverse', keepPitch: 'Keep pitch', tween: 'Slow motion', vol: 'Volume %', apan: 'Pan', mute: 'Mute', afadeIn: 'Fade in s', afadeOut: 'Fade out s',
  bright: 'Brightness', contrast: 'Contrast', sat: 'Saturation', hue: 'Hue°', gray: 'Grayscale', sepia: 'Sepia', invert: 'Invert',
  three: '3D layer', shape: 'Shape', rotX: 'Rotate X', rotY: 'Rotate Y', z: 'Depth', d: 'Thickness', material: 'Material', lightAngle: 'Light°',
  orbit: 'Orbit°', tilt: 'Tilt°', dolly: 'Dolly', zoom: 'Zoom', ...Figure.LABELS,
  phys: 'Physics', bounce: 'Bounce %', friction: 'Friction %', mass: 'Weight', vx: 'Push X', vy: 'Push Y', spin: 'Spin°/s', physAt: 'Starts at',
  gravity: 'Gravity', walls: 'Walls', drag: 'Air drag',
  frame: 'Frame', vmode: 'Colour mode', ffill: 'Fill', fopacity: 'Fill %', fstroke: 'Border', fradius: 'Corners', clip: 'Clip content', layout: 'Auto layout', center: 'Centre', gap: 'Gap', pad: 'Padding', alignItems: 'Align', hug: 'Hug contents' };
// a camera's position is the point it looks at, and its rotation turns the whole view
const CAMERA_LABEL = { x: 'Aim X', y: 'Aim Y', rotation: 'Roll°' };
Object.assign(LABEL, World.LABELS, Photo.LABELS);
const STEP = { weight: 10, repDelay: .01, echoGap: .01, gradMorph: 1, opacity: .05, scale: .05, sx: .05, sy: .05, reveal: .05, erase: .05, zoom: .05, expo: .05, gamma: .05, straighten: .1, ...World.STEP };
const PALETTE = ['#7c5cff', '#ff5c8a', '#20c997', '#ffb020', '#3fa9ff', '#ff7a45'];
const DEFAULTS = { paraGap: 0, lumaKey: 'none', lumaCut: 25, lumaSoft: 20, rays: 0, raysLen: 50, raysX: 0, raysY: 0, raysThr: 50, raysTint: '', apan: 0, lensBend: 0, lensFill: true, warpStyle: 'none', warpBend: 50, warp: null, ...Bend.DEFAULTS, lgKind: 'none', lgCount: 12, lgGutter: 20, lgMargin: 32, lgSize: 8, ...Styles.DEFAULTS, ...Letters.DEFAULTS, ...Particles.DEFAULTS, combine: 'none', mblur: false, mbAngle: 180, pinX: '', pinY: '', cpin: false, cp1x: 0, cp1y: 0, cp2x: 0, cp2y: 0, cp3x: 0, cp3y: 0, cp4x: 0, cp4y: 0, along: '', alongAt: 0, alongTurn: false, alongLift: 0, rep: 1, repX: 60, repY: 0, repRot: 0, repScale: 100, repFade: 100, repDelay: 0, gstart: 0, gspeed: 100, gloop: 0, gtime: 0, film: 0, filmGrain: 60, filmHalo: 50, filmWeave: 1.5, filmFade: 40, fillBehind: false, fillBlur: 40, fillDim: 55, smear: 0, smearDir: 0, smearAt: 55, flute: 0, fluteDir: 'down', fluteBend: 40, fluteStreak: 30, fluteLines: 55, fluteShine: 40, fluteChroma: 3, fluteShift: 0, echo: 0, echoGap: .05, echoFade: 80, echoScale: 0, zblur: 0, mosaic: 0, cutout: false, cutEdge: 2, cutGrow: 0,
  count: 90, lineLen: 30, thick: 3, hole: 35, rush: 100, thing: 'ribbon', cover: 60, holeX: 56, holeY: 55, soft: 60, drift: 25, glints: 5, pathd: '', vb: '0 0 100 100', pfill: false, ink: 0, marker: 0, frost: 0, frostTint: 30, frostEdge: 60, boil: 0, vapor: 0, morph: 0, wobble: 40, seed: 1, rotation: 0, scale: 1, sx: 1, sy: 1, opacity: 1, radius: 24, stroke: '#111111', strokeWidth: 0, blur: 0, shadow: 0, rgb: 0,
  words: '', wordGap: 0, wordTimes: '', wordStart: 1, wordEvery: .5, wordMove: .25, wordFill: '', fit: '', fitPad: 30, follow: '', followMix: 100,
  size: 120, tstyle: '', text: 'Hello', weight: 800, fstretch: 'normal', spacing: 0, reveal: 1, erase: 0, retype: '', font: 'Inter', italic: false, align: 'center', tcase: 'none', lineh: 110, wrapW: 0,
  speed: 100, reverse: false, keepPitch: false, tween: 'none', vol: 100, mute: false, afadeIn: 0, afadeOut: 0,
  mask: 'none', matte: 'none', mx: 0, my: 0, mw: 0, mh: 0, mround: 0, feather: 0, minv: false,
  chroma: false, keyColor: '#00b140', keyTol: 30, keySoft: 15, spill: 50, ...Grade.NEUTRAL, ...Grade.WHEELS_NEUTRAL, ...Grade.KEEP_NEUTRAL, ...Grade.TONE_NEUTRAL, ...Grade.QUAL_NEUTRAL, vig: 0, vigSize: 60, lut: '', lutMix: 100, sweep: 270, points: 5, w: 300, h: 300,
  bright: 100, contrast: 100, sat: 100, hue: 0, gray: 0, sepia: 0, invert: 0, grad: 'none', gradAngle: 90, gradMorph: 0, mid1: '', mid2: '', mid3: '',
  three: false, rotX: 0, rotY: 0, z: 0, d: 300, shape: 'cube', material: 'glossy', lightAngle: -45, orbit: 0, tilt: 0, dolly: 0, zoom: 1,
  phys: 'none', bounce: 40, friction: 30, mass: 1, vx: 0, vy: 0, spin: 0, physAt: 0, side: 0, limb: 100, caps: 100,
  frame: false, vmode: '', ffill: '#ffffff', fopacity: 100, fstroke: '', fradius: 0, clip: true, layout: 'none', center: 'none', gap: 24, pad: 32, alignItems: 'center', hug: true, ...Photo.DEV_NEUTRAL, straighten: 0,
  ...Object.fromEntries(Figure.JOINTS.map(j => [j, 0])) };
// the scene's own physics settings, kept on S
const SCENE_DEFAULTS = { gravity: 1800, walls: 'floor', drag: 1 };
// A fill can be a gradient from Fill to Fill 2: linear at an angle (0° runs left to right, 90° top to bottom), or
// radial from the middle out. It spans the layer's own box, so it moves, scales and turns with the layer.
// Morph (0 to 100, animatable) turns it into the other kind: a linear one rounds into a radial one, and back. In
// between it is a radial gradient whose circles have grown huge and been drawn back along the angle, so its rings
// straighten into a linear gradient's bands as the morph goes the other way; the colours never jump.
const GRADS = [['none', 'None'], ['linear', 'Linear'], ['radial', 'Radial']];
// Between Fill and Fill 2 a gradient can run through up to three more colours (Via), evenly spaced:
// #fff -> #abc -> #fff is a Fill, one Via and a Fill 2. An empty Via is not a stop.
const MIDS = ['mid1', 'mid2', 'mid3'];
// properties typed as a line of text in the inspector
const TEXT_P = ['vb', 'words', 'wordTimes', 'fit', 'follow', 'along'];
const COLORS = ['fill', 'fill2', ...MIDS, 'stroke', 'raysTint', 'keyColor', 'wordFill', 'ffill', 'fstroke', ...Styles.COLORS, 'gmapLo', 'gmapHi', ...World.COLORS];
// colours that can be left empty: a frame with no fill or no border
const NOCOLOR = ['ffill', 'fstroke', 'raysTint'];
function fillOf(c, o, w, h) {
  if ((o.grad !== 'linear' && o.grad !== 'radial') || !isColor(o.fill2)) return o.fill;
  const m = Math.max(0, Math.min(1, (+o.gradMorph || 0) / 100)), round = o.grad === 'radial' ? 1 - m : m;
  const a = (o.gradAngle || 0) * PI / 180, dx = Math.cos(a), dy = Math.sin(a);
  const half = Math.max(1, Math.abs(dx) * w / 2 + Math.abs(dy) * h / 2), R = Math.max(1, Math.hypot(w, h) / 2);
  let g;
  if (round >= .995) g = c.createRadialGradient(0, 0, 0, 0, 0, R);
  else if (round <= .015) g = c.createLinearGradient(-dx * half, -dy * half, dx * half, dy * half);
  else {
    const K = half * 3 * ((1 - round) / round) ** 2, back = (half + K) * (1 - round);
    const r0 = Math.max(0, back - half), r1 = back + half * (1 - round) + R * round;
    g = c.createRadialGradient(-dx * back, -dy * back, r0, -dx * back, -dy * back, Math.max(r0 + 1, r1));
  }
  const stops = [o.fill, ...MIDS.map(k => o[k]).filter(isColor), o.fill2];
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

let S = { w: 1080, h: 1080, bg: '#0b1026', dur: 5, layers: [] };
let time = 0, playing = false, loop = true, sel = null, selKey = null, uid = 1, freshLayer = null;
// keyframes picked together (shift-click, or shift-drag a box over the timeline): moved, eased and deleted as one
let selKeys = [];

function makeLayer(type, p = {}, name) {
  if(type==='page'&&p.pageId&&typeof Nest!=='undefined')Nest.validatePlacement(p.pageId);
  const fill = PALETTE[S.layers.length % PALETTE.length];
  const L = { id: uid++, type, name: name || type[0].toUpperCase() + type.slice(1) + ' ' + uid,
    p: { ...DEFAULTS, x: S.w / 2, y: S.h / 2, fill, ...(type === 'arc' ? { strokeWidth: 24, stroke: fill } : {}), ...p }, keys: {} };
  S.layers.push(L); return L;
}
// a hand-drawn loop, and a clay blob: what the two hand-made layer types start as
const NEW_LAYER = { path: { w: 420, h: 300, pathd: 'M8 70 C 18 20, 40 12, 52 40 S 70 92, 92 30', vb: '0 0 100 100', stroke: '#141413', strokeWidth: 10, fill: '#d97757', name: 'Line' },
  blob: { w: 520, h: 500, fill: '#d97757', points: 8, wobble: 40, name: 'Blob' },
  speedlines: () => ({ w: S.w * 1.3, h: S.h * 1.3, fill: '#ffffff', opacity: .7, name: 'Speed lines' }),
  particles: () => ({ w: Math.round(S.w * .2), h: 10, y: Math.round(S.h * .85), ptKind: 'confetti', ...Particles.PRESETS.confetti, name: 'Confetti' }),
  through: () => ({ w: S.w * 1.1, h: S.h * 1.1, fill: '#d9701a', fill2: '#f5a03c', hole: 38, opacity: .94, name: 'Shoot through' }), figure: { w: 210, h: 460, fill: '#e8c39e' }, adjust: () => ({ w: S.w, h: S.h, name: 'Adjustment', fill: '#8b8b98' }),
  world: () => ({ ...World.DEFAULTS, objects: [], w: S.w, h: S.h, name: '3D world', fill: '#d08a3c' }) };
// with a frame (or something in one) selected, a shape or text goes into the middle of that frame
const FRAMED_TYPES = new Set(['rect', 'ellipse', 'polygon', 'star', 'arc', 'text', 'path', 'blob', 'figure']);
function newLayer(type) { const F = frameOfLayer(cur()), N = NEW_LAYER[type], { name, ...p } = (typeof N === 'function' ? N() : N) || {}; const L = makeLayer(type, p, name);
  if (F && FRAMED_TYPES.has(type) && visibleAt(F, time)) { const o = state(F, time); L.p.x = Math.round(o.x); L.p.y = Math.round(o.y); adopt([L]); }
  sel = L.id; selKey = null; selKeys = []; freshLayer = L.id; refresh(); }

// ---------- keyframes ----------
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const toHex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const isColor = v => typeof v === 'string' && v[0] === '#';
// Colour constants, as CSS's: S.vars holds {accent: '#ff5c8a'}, and any colour (a fill, a stroke, a keyframe, the
// background) can be var(--accent) instead of a hex, to follow it. Changing the constant changes every colour linked.
const VAR_RE = /^var\(--([\w-]+)\)$/;
const isVar = v => typeof v === 'string' && VAR_RE.test(v);
const varName = v => isVar(v) ? v.match(VAR_RE)[1] : null;
// Modes: the constants can hold a value for each of several modes (Light and Dark, say). S.vmodes names them; S.vars
// holds the first mode's values and S.vmodeVals[mode] the others' (a constant with nothing there keeps the first's).
// The document shows S.vmode; a frame can show another (its own vmode) for itself and everything in it.
let VMODE_NOW = null;
const baseMode = () => S.vmodes?.[0] || null;
const activeMode = () => S.vmode && S.vmodes?.includes(S.vmode) ? S.vmode : baseMode();
const constIn = (name, mode) => (mode && mode !== baseMode() && S.vmodeVals?.[mode]?.[name]) || S.vars?.[name];
const resolveColor = v => isVar(v) ? (constIn(varName(v), VMODE_NOW || activeMode()) || '#808080') : v;
function modeOf(L) {
  if (!(S.vmodes?.length > 1)) return null;
  for (let g = L, n = 0; g && n < 64; g = groupOf(g), n++) if (g.p?.vmode && S.vmodes.includes(g.p.vmode)) return g.p.vmode;
  return activeMode();
}
function lerp(a, b, k) {
  // a list of numbers (a blob's hand-made shape) changes number by number; a missing one counts as 0
  if (Array.isArray(a) || Array.isArray(b)) { const A = Array.isArray(a) ? a : [], B = Array.isArray(b) ? b : [];
    return Array.from({ length: Math.max(A.length, B.length) }, (_, i) => (+A[i] || 0) + ((+B[i] || 0) - (+A[i] || 0)) * k); }
  a = resolveColor(a); b = resolveColor(b);
  if (isColor(a) && isColor(b)) { const A = hex(a), B = hex(b); return toHex(A.map((v, i) => v + (B[i] - v) * k)); }
  return +a + (+b - +a) * k;
}
// Every animatable property but the colours is a number: "0.5", as an agent may send it, is kept as 0.5.
const keyValue = (prop, v) => ANIM.includes(prop) && !COLORS.includes(prop) && typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : v;
function val(L, prop, t) {
  const ks = L.keys[prop];
  if (!ks || !ks.length) return L.p[prop];
  if (t <= ks[0].t) return ks[0].v;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (t <= b.t) { const e = easeFn(a)((t - a.t) / (b.t - a.t || 1));
      // a drawn line's path changes shape from one key's to the next
      return prop === 'pathd' ? (typeof Morph !== 'undefined' ? Morph.between(a.v, b.v, e) : e < 1 ? a.v : b.v) : lerp(a.v, b.v, e); }
  }
  return ks[ks.length - 1].v;
}
const near = (a, b) => Math.abs(a - b) < 0.005;
function setKey(L, prop, t, v, ease) {
  if (fixed(L, prop)) return;
  t = Math.max(0, Math.min(S.dur, Math.round(t * 1000) / 1000)); v = keyValue(prop, v);
  const ks = (L.keys[prop] ||= []), bz = parseBezier(ease); if (bz) ease = 'bezier';
  let k = ks.find(k => near(k.t, t));
  if (k) { k.v = v; if (ease) k.ease = ease; } else ks.push(k = { t, v, ease: ease || 'easeInOut' });
  if (bz) k.bz = bz;
  ks.sort((a, b) => a.t - b.t);
}
// width and height stay in proportion when a layer's aspect ratio is locked (images and videos start locked)
const aspectLocked = L => L.lockAspect ?? (L.type === 'image' || L.type === 'video');
// Locks on a layer's position, width or height (L.fix = { pos, w, h }): nothing changes a locked one, not dragging,
// typing, nudging, aligning, presets or an agent, until it is unlocked.
const FIX_OF = { x: 'pos', y: 'pos', w: 'w', h: 'h' };
const FIX_NAME = { pos: 'Position', w: 'Width', h: 'Height' };
const fixed = (L, prop) => !!L.fix?.[FIX_OF[prop]];
function toggleFix(L, which) {
  L.fix = { ...L.fix, [which]: !L.fix?.[which] };
  if (!Object.values(L.fix).some(Boolean)) delete L.fix;
  refresh(); status(`${FIX_NAME[which]} ${L.fix?.[which] ? 'locked' : 'unlocked'}`);
}
// Record: with it on, changing anything away from a layer's start animates the change. The value it had stays
// keyed at the layer's start and the new one is keyed at the playhead; a value already keyed gets a key here.
let recording = false;
function setProp(L, prop, v) {
  if(L.type==='page'&&prop==='pageId'&&v&&typeof Nest!=='undefined')Nest.validatePlacement(v);
  const now = kidT(L, time);   // a timed group's layer is keyed on its own time
  if (fixed(L, prop)) return;
  if (L.keys[prop]?.length) return setKey(L, prop, now, v);
  if (recording && ANIM.includes(prop) && now > lin(L) + 0.5 / FPS) {
    const was = L.p[prop];
    if (was === v) return;
    setKey(L, prop, lin(L), was); setKey(L, prop, now, v); return;
  }
  // styled words stay on their letters when the text changes (marks.js)
  if (prop === 'text' && L.p.marks?.length && typeof Marks !== 'undefined') L.p.marks = Marks.shift(L.p.marks, L.p.text, v);
  // words in a size of their own grow and shrink with the layer's Size
  if (prop === 'size' && L.p.marks?.some(m => +m.size > 0) && +L.p.size > 0 && +v > 0) { const f = +v / +L.p.size; for (const m of L.p.marks) if (+m.size > 0) m.size = Math.round(m.size * f * 100) / 100; }
  // a module's own follow-on to a change (window.ON_SET: each is told the layer, the setting and the new value)
  for (const f of window.ON_SET || []) f(L, prop, v);
  L.p[prop] = v;
}
function setRecording(on) {
  recording = on; $('#rec').classList.toggle('on', on); document.body.classList.toggle('recording', on);
  status(on ? 'Recording: move the playhead, then change anything to animate it' : 'Recording off');
}
function toggleKey(L, prop) {
  const now = kidT(L, time);   // a timed group's layer is keyed on its own time
  const ks = L.keys[prop] ||= [];
  const i = ks.findIndex(k => near(k.t, now));
  if (i >= 0) { ks.splice(i, 1); if (!ks.length) { L.p[prop] = val(L, prop, now); delete L.keys[prop]; } }
  else { const v = val(L, prop, now); setKey(L, prop, now, prop === 'form' && !Array.isArray(v) ? blobForm() : v); }
  refresh();
}
const keyTimes = L => [...new Set(Object.values(L.keys).flat().map(k => Math.round(k.t * 1000) / 1000))].sort((a, b) => a - b);
const keysAt = (L, t) => Object.values(L.keys).flat().filter(k => near(k.t, t));

// ---------- rendering ----------
function keyState(L, t) { const o = { ...L.p }; for (const k of ANIM) if (L.keys[k]?.length) o[k] = val(L, k, t);
  for (const k of COLORS) if (isVar(o[k])) o[k] = resolveColor(o[k]); return o; }
// what a layer is at time t: its keyframes, then what the physics, the music and its formulas did to it
// a layer in a frame shown in another colour mode: its linked colours (and keys) take that mode's values
function state(L, t) {
  const vm = S.vmodes?.length > 1 ? modeOf(L) : null; if (!vm) return state0(L, t);
  const was = VMODE_NOW; VMODE_NOW = vm;
  try { const o = state0(L, t); for (const k of COLORS) if (typeof o[k] === 'string' && o[k].startsWith('var(')) o[k] = resolveColor(o[k]); return o; }
  finally { VMODE_NOW = was; }
}
function state0(L, t) { const t0 = t; t = kidT(L, t); let o = keyState(L, t); if (L.type === 'text' && typeof Fields !== 'undefined') o = Fields.apply(L, o, t0); if (L.p.blendStep && typeof Blend !== 'undefined') o = Blend.stepState(L, t, o); if (L.p.numOn && L.type === 'text' && typeof Counter !== 'undefined') o = Counter.apply(o); if (L.p.scOn && L.type === 'text' && typeof Scramble !== 'undefined') o = Scramble.apply(o, t); if (L.type === 'text' && typeof Hyph !== 'undefined' && (L.p.hyph || String(o.text).includes('\u00AD'))) o = Hyph.apply(L, o); if (L.type === 'text' && (+L.p.flowH > 0 || L.p.flowFrom != null) && typeof Flow !== 'undefined') o = Flow.apply(L, o, t0); if (L.type === 'text' && +L.p.dropN >= 2 && typeof DropCap !== 'undefined') o = DropCap.apply(L, o); if (L.mbend && typeof MotionPath !== 'undefined') o = MotionPath.apply(L, t, o); if (+o.bendRough > 0 && +o.bendRoughMove) o._bt = t; if (L.p.phys && L.p.phys !== 'none') o = Physics.apply(L, t, o);
  if (L.react?.length && typeof Reactive !== 'undefined') o = Reactive.apply(L, t, o);
  if (L.midi?.length && typeof Midi !== 'undefined') o = Midi.apply(L, t, o);
  if (o.along && typeof Along !== 'undefined') o = Along.apply(L, t, o);
  if (L.ex && typeof Expr !== 'undefined') o = Expr.apply(L, t, o);
  if (o.fit) fitAround(L, t, o);
  if (L.p.link) linkTo(L, t0, o);
  if (L.type === 'camera' && o.follow) followLayer(L, t, o);
  // a world's time of day sets its sun and sky (world3d.js)
  if (L.type === 'world' && typeof World !== 'undefined' && World.dayNight) o = World.dayNight(o);
  return o; }
// ---------- following another layer (parenting) ----------
// A layer can follow another one in the same group: it moves, turns and grows with it, while its own position,
// turn and size are measured from that layer (its position is where it sits from the other one's centre, turned
// and scaled with it). Opacity, timing and stacking stay its own, and the layer it follows can be anywhere in the
// stack. Picking or dropping a layer to follow keeps it where it is at the playhead: its own values and keys are
// turned into the new frame, so nothing jumps. A layer whose leader is deleted keeps showing where it was.
const LINKING = new Set();
// its values as they are before following, which is what its panel shows and what typing a number sets
const unlinked = (L, t) => { if (!L.p.link) return state(L, t); LINKING.add(L); try { return state(L, t); } finally { LINKING.delete(L); } };
const linkOf = L => L?.p.link ? S.layers.find(l => l.id === +L.p.link && l !== L) || null : null;
const linkable = L => !!L && L.type !== 'camera' && PROPS[L.type]?.includes('x') && PROPS[L.type]?.includes('rotation') && !hull3d(L, time);
// the leader's frame at t: where its centre is, its turn and its scale on each side
function linkFrame(P, t) { const q = state(P, t); return { x: q.x, y: q.y, a: (q.rotation || 0) * PI / 180, kx: (q.scale ?? 1) * (q.sx ?? 1), ky: (q.scale ?? 1) * (q.sy ?? 1), rot: q.rotation || 0, sc: q.scale ?? 1, sx: q.sx ?? 1, sy: q.sy ?? 1 }; }
function linkTo(L, t, o) {
  const P = linkOf(L); if (!P || LINKING.has(L) || P.parent !== L.parent) return;
  LINKING.add(L);
  try {
    const f = linkFrame(P, t), lx = o.x * f.kx, ly = o.y * f.ky, c = Math.cos(f.a), s = Math.sin(f.a);
    o.x = f.x + lx * c - ly * s; o.y = f.y + lx * s + ly * c;
    o.rotation = (o.rotation || 0) + f.rot; o.scale = (o.scale ?? 1) * f.sc; o.sx = (o.sx ?? 1) * f.sx; o.sy = (o.sy ?? 1) * f.sy;
  } finally { LINKING.delete(L); }
}
// the layers it could follow: in its group, able to move, and not following it (directly or along a chain)
function linkCandidates(L) {
  const leadsBack = P => { const seen = new Set(); for (let X = P; X; X = linkOf(X)) { if (X === L) return true; if (seen.has(X)) return false; seen.add(X); } return false; };
  return S.layers.filter(P => P !== L && P.parent === L.parent && linkable(P) && !leadsBack(P));
}
// own values out of one frame (from: a leader's frame, or null for none) and into another, as an affine map at time t
function reframe(L, from, to) {
  const id = { x: 0, y: 0, a: 0, kx: 1, ky: 1, rot: 0, sc: 1, sx: 1, sy: 1 }, A = from || id, B = to || id;
  const fwd = (x, y) => { const lx = x * A.kx, ly = y * A.ky; return [A.x + lx * Math.cos(A.a) - ly * Math.sin(A.a), A.y + lx * Math.sin(A.a) + ly * Math.cos(A.a)]; };
  const back = (X, Y) => { const dx = X - B.x, dy = Y - B.y, c = Math.cos(-B.a), s = Math.sin(-B.a); return [(dx * c - dy * s) / (B.kx || 1e-6), (dx * s + dy * c) / (B.ky || 1e-6)]; };
  const r3 = v => Math.round(v * 1000) / 1000;
  // positions in pairs: every moment x or y has a key, and the values that are not keyed
  const times = [...new Set([...(L.keys.x || []), ...(L.keys.y || [])].map(q => q.t))];
  const xs = new Map(times.map(t => [t, back(...fwd(val(L, 'x', t), val(L, 'y', t)))]));
  for (const q of L.keys.x || []) q.v = r3(xs.get(q.t)[0]);
  for (const q of L.keys.y || []) q.v = r3(xs.get(q.t)[1]);
  const [px, py] = back(...fwd(L.p.x ?? 0, L.p.y ?? 0)); L.p.x = r3(px); L.p.y = r3(py);
  const dr = A.rot - B.rot; L.p.rotation = r3((L.p.rotation || 0) + dr); for (const q of L.keys.rotation || []) q.v = r3(q.v + dr);
  for (const [k, f] of [['scale', A.sc / (B.sc || 1e-6)], ['sx', A.sx / (B.sx || 1e-6)], ['sy', A.sy / (B.sy || 1e-6)]]) {
    if (Math.abs(f - 1) < 1e-9) continue; L.p[k] = r3((L.p[k] ?? 1) * f); for (const q of L.keys[k] || []) q.v = r3(q.v * f); }
}
// follow P (or nothing), keeping the layer where it is at the playhead
function setLink(L, P, t = time) {
  if (P && !linkCandidates(L).includes(P)) throw new Error(P === L ? 'A layer cannot follow itself' : P.parent !== L.parent ? `${P.name} is in another group` : linkable(P) ? `${P.name} already follows ${L.name}` : `${P.name} cannot be followed`);
  const old = linkOf(L), from = old && old.parent === L.parent ? linkFrame(old, t) : null, to = P ? linkFrame(P, t) : null;
  reframe(L, from, to);
  if (P) L.p.link = String(P.id); else delete L.p.link;
}
// a layer whose leader was deleted stays where it was at the playhead (the leader as it was before the step)
function relinkOrphans() {
  const lost = S.layers.filter(L => L.p.link && !linkOf(L)); if (!lost.length) return false;
  let P0 = null; try { P0 = fromSnapshot(hist[hi]); } catch {}
  for (const L of lost) {
    const P = P0?.layers?.find(l => l.id === +L.p.link);
    if (P) { const kept = S.layers; S.layers = P0.layers; let f; try { f = linkFrame(P, time); } finally { S.layers = kept; } reframe(L, f, null); }
    delete L.p.link;
  }
  return true;
}
// moves a layer so it lands at (wx, wy) on the canvas (or in its group): its own position changes by the same amount,
// turned into the frame of a layer it follows, so formulas, physics and following all keep working
function moveWorld(L, wx, wy, t = time) {
  const w = state(L, t), own = keyState(L, kidT(L, t));
  let dx = wx == null ? 0 : wx - w.x, dy = wy == null ? 0 : wy - w.y;
  const P = linkOf(L), r3 = v => Math.round(v * 1000) / 1000;
  // following a turned or scaled layer, a move across the canvas can change both of its own numbers
  if (P && P.parent === L.parent) { const f = linkFrame(P, t), c = Math.cos(-f.a), s = Math.sin(-f.a); [dx, dy] = [(dx * c - dy * s) / (f.kx || 1e-6), (dx * s + dy * c) / (f.ky || 1e-6)];
    if (Math.abs(dx) > 1e-9) setProp(L, 'x', r3(own.x + dx)); if (Math.abs(dy) > 1e-9) setProp(L, 'y', r3(own.y + dy)); return; }
  if (wx != null) setProp(L, 'x', Math.round((own.x + dx) * 1000) / 1000);
  if (wy != null) setProp(L, 'y', Math.round((own.y + dy) * 1000) / 1000);
}
// a layer named by its name or its id
const layerRef = ref => { ref = String(ref).trim(); return S.layers.find(l => l.name === ref) || S.layers.find(l => String(l.id) === ref); };
// Fit around: a box that sizes and places itself round other layers (names or ids, comma separated) as they are at
// that moment, plus Padding on every side. It follows them as they move, grow and change their words, so a pill
// or a card round a line of text never has to be measured or keyed by hand.
const fitting = new Set();
function fitAround(L, t, o) {
  if (fitting.has(L)) return; fitting.add(L);
  try {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const ref of String(o.fit).split(',')) {
      const T = ref.trim() && layerRef(ref); if (!T || T === L || !visibleAt(T, t) || T.type === 'camera') continue;
      const b = bounds(T, t), q = b.o, a = (q.rotation || 0) * PI / 180;
      const hw = b.w * Math.abs((q.scale ?? 1) * (q.sx ?? 1)) / 2, hh = b.h * Math.abs((q.scale ?? 1) * (q.sy ?? 1)) / 2;
      const ex = hw * Math.abs(Math.cos(a)) + hh * Math.abs(Math.sin(a)), ey = hw * Math.abs(Math.sin(a)) + hh * Math.abs(Math.cos(a));
      x0 = Math.min(x0, q.x - ex); x1 = Math.max(x1, q.x + ex); y0 = Math.min(y0, q.y - ey); y1 = Math.max(y1, q.y + ey);
    }
    if (x1 < x0) return;
    const pad = +o.fitPad || 0;
    o.x = (x0 + x1) / 2; o.y = (y0 + y1) / 2; o.w = x1 - x0 + pad * 2; o.h = y1 - y0 + pad * 2;
  } finally { fitting.delete(L); }
}
// Follow layer: the camera looks where that layer is, at every frame, with no lag, so a move filmed this way never
// drifts off the subject. Follow % mixes from the camera's own X and Y (0) to the layer's (100): key it to ease
// into a follow and out of it.
function followLayer(L, t, o) {
  const T = layerRef(o.follow); if (!T || T === L || T.type === 'camera' || fitting.has(L)) return;
  fitting.add(L);
  try { const q = state(T, t), m = Math.max(0, Math.min(100, o.followMix ?? 100)) / 100;
    o.x += (q.x - o.x) * m; o.y += (q.y - o.y) * m; } finally { fitting.delete(L); }
}
// Beat times: with the project's tempo set (S.bpm, S.downbeat the time of the first beat, S.beatsPerBar), "bar:beat"
// (both from 1, the beat may be a fraction: "3:2.5") is a time in seconds. Numbers pass through.
function beatTime(v) {
  if (typeof v === 'number') return v;
  const s = String(v).trim(), m = s.match(/^(\d+):(\d+(?:\.\d+)?)$/);
  if (!m) { const n = parseFloat(s); if (isNaN(n)) throw new Error(`"${s}" is not a time: use seconds or "bar:beat"`); return n; }
  if (!(S.bpm > 0)) throw new Error(`"${s}" is a bar and beat: set the tempo first (set_composition bpm)`);
  return (S.downbeat || 0) + ((+m[1] - 1) * (S.beatsPerBar || 4) + (+m[2] - 1)) * 60 / S.bpm;
}
// Word gap: spaces set by the ink. A font's space, with the side bearings either side of it (the room the font
// leaves after the last letter of one word and before the first of the next), reads far too wide at display sizes.
// With Word gap (% of the size) every space in a line becomes exactly that distance from the last ink of one word to
// the first ink of the next, and the line is measured and centred on its ink. inkRun lays a line out from where its
// ink starts: each word's pen position (x), where it starts in the line (a), and the ink's width (w).
function inkRun(c, line, gap) {
  const parts = []; let a = 0, end = null;
  for (const t of line.split(' ')) {
    if (t) { const m = c.measureText(t), l = -m.actualBoundingBoxLeft;
      const x = end == null ? -l : end + gap - l; parts.push({ t, x, a }); end = x + m.actualBoundingBoxRight; }
    a += t.length + 1;
  }
  return { parts, w: end ?? 0 };
}
const gapOf = o => o.size * (+o.wordGap || 0) / 100;
// draws a run's words from x, the first `upto` letters of the line (all of it when left out)
function drawRun(c, o, run, x, y, upto = Infinity) {
  for (const p of run.parts) { const s = p.t.slice(0, Math.max(0, upto - p.a)); if (!s) continue;
    if (o.strokeWidth > 0) c.strokeText(s, x + p.x, y); c.fillText(s, x + p.x, y); }
}
// Changing words: a text layer's Text stays and its Words (split by |) take turns after it, changing at each time
// in Change at (seconds or bar:beat, comma separated), or at First change and then every Then every seconds. On
// each change the line re-centres on its new width over Change takes, the old word lifting away as the new one
// rises in, every width measured in the font itself, with one space between the two.
function wordLine(c, o, t) {
  const words = String(o.words).split('|').map(w => caseText({ ...o, text: w.trim() })), n = words.length;
  let at = [];
  if (String(o.wordTimes || '').trim()) for (const x of String(o.wordTimes).split(',')) { try { at.push(beatTime(x)); } catch (e) { } }
  else { const every = Math.max(.05, +o.wordEvery || .5); for (let i = 1; i < n; i++) at.push((+o.wordStart || 0) + (i - 1) * every); }
  at = at.slice(0, n - 1).sort((a, b) => a - b);
  let i = 0; while (i < at.length && t >= at[i]) i++;
  const p = i ? Math.max(0, Math.min(1, (t - at[i - 1]) / Math.max(.001, +o.wordMove || .25))) : 1, e = 1 - Math.pow(1 - p, 4);
  // spaced by the ink (see inkRun): Word gap between the fixed text and the word and inside each, 24% if unset
  const gap = o.size * (o.wordGap > 0 ? o.wordGap : 24) / 100, lead = caseText(o).split('\n')[0];
  const lr = lead ? inkRun(c, lead, gap) : null, leadW = lr ? lr.w + gap : 0, runs = words.map(w => inkRun(c, w, gap)), ww = runs.map(r => r.w);
  const was = ww[i ? i - 1 : 0], W = leadW + was + (ww[i] - was) * e, full = leadW + Math.max(...ww);
  return { lead, lr, runs, i, e, W, full, leadW };
}
Physics.init({ keyState, bounds });
// a blob's outline: 72 points round it, a soft polygon pushed in and out by a few slow waves whose phases the
// seed picks and morph turns, fitted back into w × h. Morph 0 to 100 is one full change of shape and back to new.
// Its shape (form) is what was pushed and pulled by hand on top: an x and a y for each of the 72 points, as parts of
// w and h, so it keeps its shape when resized and morphs from one keyframed shape to the next.
const BLOB_N = 72, blobForm = () => new Array(BLOB_N * 2).fill(0);
const rnd = (seed, i) => { const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453; return x - Math.floor(x); };
function blobPoints(o) {
  const N = BLOB_N, sides = Math.max(3, Math.round(o.points || 8)), wob = Math.max(0, Math.min(100, +o.wobble || 0)) / 100, seed = +o.seed || 1;
  const turn = (+o.morph || 0) / 100 * 2 * PI, raw = [];
  for (let i = 0; i < N; i++) {
    const a = i / N * 2 * PI - PI / 2, seg = 2 * PI / sides, local = ((a + PI / 2) % seg + seg) % seg - seg / 2;
    let r = .55 + .45 * Math.cos(PI / sides) / Math.cos(local);
    for (let k = 2; k <= 5; k++) r += wob * .16 / Math.sqrt(k) * (rnd(seed, k) * .8 + .2) * Math.sin(k * a + rnd(seed, k + 9) * 2 * PI + turn * (rnd(seed, k + 19) > .5 ? 1 : -1) * Math.ceil(k / 2));
    raw.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const xs = raw.map(p => p[0]), ys = raw.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const f = Array.isArray(o.form) && o.form.length >= N * 2 ? o.form : null;
  return raw.map(([x, y], i) => [((x - x0) / (x1 - x0) - .5 + (f ? +f[i * 2] || 0 : 0)) * o.w, ((y - y0) / (y1 - y0) - .5 + (f ? +f[i * 2 + 1] || 0 : 0)) * o.h]);
}
// a path's length in its own units (for drawing it on), measured once by an SVG path element
const pathLens = new Map();
function pathLength(d) {
  if (!pathLens.has(d)) { let n = 0; try { const el = document.createElementNS('http://www.w3.org/2000/svg', 'path'); el.setAttribute('d', d); n = el.getTotalLength(); } catch (_) {}
    if (pathLens.size > 500) pathLens.clear(); pathLens.set(d, n || 1000); }
  return pathLens.get(d);
}
const viewBox = vb => { const v = String(vb || '').trim().split(/[\s,]+/).map(Number); return v.length === 4 && v.every(isFinite) && v[2] > 0 && v[3] > 0 ? v : [0, 0, 100, 100]; };
// Show only the part of a line from E to R of the way along it (0 to 1): the pen has drawn up to R, and an eraser
// following the pen's own path has taken away up to E.
function strokeSpan(c, len, e, r) { c.setLineDash([len * (r - e), len * 2 + 1]); c.lineDashOffset = -len * e; }
// A path's strokes, in the order the pen draws them: split where a new one starts with an absolute M (one starting
// with a relative m is measured from where the last ended, so such a path is kept whole), each with its length.
const strokeCache = new Map();
function strokesOf(d) {
  if (!strokeCache.has(d)) {
    const parts = String(d).split(/(?=M)/).map(x => x.trim()).filter(Boolean);
    const list = parts.length > 1 && parts.every(x => x[0] === 'M') ? parts : [String(d)];
    let out = null;
    try { out = list.map(x => ({ P: new Path2D(x), len: pathLength(x), d: x })); } catch (_) { out = null; }
    if (strokeCache.size > 300) strokeCache.clear();
    strokeCache.set(d, out);
  }
  return strokeCache.get(d);
}
// An ink line: a stroke as a brush pen leaves it, fine where the pen touched down and lifted off, swelling where it
// pressed, its weight wandering a little the way a hand's does. While it is drawn on, the end being drawn is the
// pen's own fine point. The stroke's outline is filled, from E to R of its length.
const inkSamples = new Map();
function inkPoints(s) {
  let pts = inkSamples.get(s);
  if (!pts) {
    pts = []; const el = document.createElementNS('http://www.w3.org/2000/svg', 'path'); el.setAttribute('d', s.d);
    const n = Math.max(8, Math.min(700, Math.round(s.len / 1.2)));
    for (let i = 0; i <= n; i++) { const q = el.getPointAtLength(s.len * i / n); pts.push([q.x, q.y]); }
    if (inkSamples.size > 400) inkSamples.clear(); inkSamples.set(s, pts);
  }
  return pts;
}
function inkStroke(c, s, e, r, width, ink, seed) {
  const pts = inkPoints(s), n = pts.length - 1, a = .06 + ink * .34, i0 = Math.floor(e * n), i1 = Math.ceil(r * n);
  if (i1 - i0 < 1) return;
  const L = [], R = [];
  for (let i = i0; i <= i1; i++) {
    const u = i / n, p = pts[i], q = pts[Math.min(n, i + 1)], b = pts[Math.max(0, i - 1)];
    let dx = q[0] - b[0], dy = q[1] - b[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    // touched down, lifted off, and the pen's point where it is drawing now
    let w = Math.pow(Math.min(1, u / a, (1 - u) / a, r < 1 ? (r - u) / (a * .6) : 1), .7);
    w *= 1 + ink * .22 * Math.sin(u * s.len * .045 + seed * 2.3) + ink * .1 * Math.sin(u * s.len * .13 + seed);
    w = Math.max(.06, w) * width / 2;
    L.push([p[0] - dy * w, p[1] + dx * w]); R.push([p[0] + dy * w, p[1] - dx * w]);
  }
  c.beginPath(); L.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  for (let i = R.length - 1; i >= 0; i--) c.lineTo(R[i][0], R[i][1]);
  c.closePath(); c.fillStyle = c.strokeStyle; c.fill();
}
function drawPath(c, o, L = null) {
  if (!o.pathd) return;
  // an art brush (artbrush.js): another shape bent along the line, drawn as its filled outline
  if (L && typeof ArtBrush !== 'undefined' && !o._art) o = ArtBrush.look(L, o);
  // outline effects (bend.js), measured in pixels: the drawing's own units are stretched to the layer's size
  if (Bend.on(o)) { const [, , vw, vh] = viewBox(o.vb); o = { ...o, pathd: Bend.pathd(o.pathd, o, L?.id || 1, o.w / vw, o.h / vh) }; }
  const strokes = strokesOf(o.pathd); if (!strokes) return;
  const [vx, vy, vw, vh] = viewBox(o.vb), kx = o.w / vw, ky = o.h / vh;
  c.save(); c.translate(-o.w / 2, -o.h / 2); c.scale(kx, ky); c.translate(-vx, -vy);
  // the fill's gradient is laid from the middle of the drawing, as on every other shape
  if (o.pfill) { let P; try { P = new Path2D(o.pathd); } catch (_) { P = null; }
    if (P) { const mx = vx + vw / 2, my = vy + vh / 2, Q = new Path2D(); Q.addPath(P, new DOMMatrix([1, 0, 0, 1, -mx, -my]));
      c.save(); c.translate(mx, my); c.fillStyle = fillOf(c, o, vw, vh); c.fill(Q, o.prule === 'evenodd' ? 'evenodd' : 'nonzero'); c.restore(); } }
  // shapes brought in from SVG keep the file's line ends and corners (hand-drawn lines are round)
  if (o.cap) c.lineCap = o.cap; if (o.join) c.lineJoin = o.join;
  const r = Math.max(0, Math.min(1, o.reveal)), e = Math.max(0, Math.min(r, +o.erase || 0)); let T = null;
  if (o.strokeWidth > 0 && r > e) {
    c.lineWidth = o.strokeWidth / Math.sqrt(Math.abs(kx * ky) || 1);
    c.shadowColor = 'transparent';
    const SG = typeof StrokeGrad !== 'undefined' && StrokeGrad.on(o), alongIt = SG && StrokeGrad.along(L, o);
    if (SG && !alongIt) c.strokeStyle = StrokeGrad.style(c, o, vw, vh, vx + vw / 2, vy + vh / 2);
    // a closed drawing's line inside or outside it (strokealign.js)
    const SA = typeof StrokeAlign !== 'undefined' && StrokeAlign.on(L, o);
    if (SA) { c.save(); let P = null; try { P = new Path2D(o.pathd); } catch (_) { } if (P) StrokeAlign.clipTo(c, o, P, o.prule === 'evenodd' ? 'evenodd' : 'nonzero'); c.lineWidth *= 2; }
    // the pen goes stroke by stroke: drawn up to R and erased up to E of the whole way, each stroke its own share
    const total = strokes.reduce((n, s) => n + s.len, 0) || 1;
    // dashes and line ends (dashes.js): which strokes carry the ends, and the drawing's units per layer pixel
    const dashy = typeof Dashes !== 'undefined' && (Dashes.on(o) || Dashes.ends(L, o)), ku = Math.sqrt(Math.abs(kx * ky)) || 1; T = dashy ? Dashes.tips(o, strokes, r, e) : null;
    let at = 0;
    for (const s of strokes) {
      const from = at / total, to = (at + s.len) / total; at += s.len;
      const sr = Math.max(0, Math.min(1, (r - from) / (to - from || 1))), se = Math.max(0, Math.min(1, (e - from) / (to - from || 1)));
      if (sr <= se) continue;
      // a width that changes along the line (widths.js)
      if (typeof Widths !== 'undefined' && Widths.on(o)) { Widths.stroke(c, s, se, sr, c.lineWidth, o, strokes.indexOf(s)); continue; }
      if (o.ink > 0) { inkStroke(c, s, se, sr, c.lineWidth, o.ink / 100, strokes.indexOf(s)); continue; }
      if (dashy) { if (!Dashes.span(c, o, s, strokes.indexOf(s), se, sr, ku, T)) continue; }
      else if (sr < 1 || se > 0) strokeSpan(c, s.len, se, sr); else { c.setLineDash([]); c.lineDashOffset = 0; }
      if (o.marker > 0) { markerStroke(c, s.P, Math.min(1, o.marker / 100), strokes.indexOf(s) + (+o.seed || 1) * 31); continue; }
      if (alongIt) { StrokeGrad.strokeAlong(c, o, s.d, s.len, se, sr, from, to, Math.sqrt(Math.abs(kx * ky)) || 1); continue; }
      c.stroke(s.P);
    }
    if (SA) c.restore();
  }
  c.restore();
  // the ends, in the layer's own pixels so a stretched drawing does not squash them
  if (T && Dashes.ends(L, o) && o.strokeWidth > 0) { c.setLineDash([]); Dashes.pathHeads(c, o, strokes, T, (x, y) => [(x - vx) * kx - o.w / 2, (y - vy) * ky - o.h / 2]); }
}
// A felt marker: the stroke laid down in several passes, each a little off the last and a little thinner, see-through
// where they do not all meet, so its edge is ragged and its body uneven like ink from a real pen. The same every frame.
function markerStroke(c, P, amt, seed) {
  // With a blend (a marker multiplied over what is under it, like a highlighter), the passes are put together first
  // and blended once, so they do not darken each other.
  if (c.globalCompositeOperation !== 'source-over') {
    const off = document.createElement('canvas'); off.width = c.canvas.width; off.height = c.canvas.height;
    const g = off.getContext('2d'), M = c.getTransform(), a = c.globalAlpha;
    g.setTransform(M); g.strokeStyle = c.strokeStyle; g.lineWidth = c.lineWidth; g.lineCap = c.lineCap; g.lineJoin = c.lineJoin; g.setLineDash(c.getLineDash()); g.lineDashOffset = c.lineDashOffset;
    markerStroke(g, P, amt, seed);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = a; c.shadowColor = 'transparent'; c.drawImage(off, 0, 0); c.restore();
    return;
  }
  const lw = c.lineWidth, a0 = c.globalAlpha, h = i => { const v = Math.sin((seed * 12.9898 + i * 78.233) * 1.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < 7; i++) {
    c.save(); c.translate((h(i) - .5) * lw * .34 * amt, (h(i + 9) - .5) * lw * .34 * amt);
    c.lineWidth = lw * (1 - amt * (.12 + .3 * h(i + 17))); c.globalAlpha = a0 * (1 - amt * (.45 + .2 * h(i + 23)));
    c.stroke(P); c.restore();
  }
  // a dry line along its middle, where a real marker lays down the most ink
  c.save(); c.lineWidth = lw * .5; c.globalAlpha = a0 * amt * .35; c.stroke(P); c.restore();
}
// Frosted glass: what is already drawn under the shape, blurred by Frost blur and seen through it, with the shape's
// fill laid over it at Tint % and a light edge (Edge light %) where the glass catches the light. Over a canvas of its
// own (a layer with a mask or another finish) there is nothing under it yet, so it shows its tint alone.
function glassPane(c, L, o) {
  const M = c.getTransform(), k = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) || 1, cv = c.canvas, w = o.w, h = o.h;
  c.save();
  shapePath(c, L, o); c.clip();
  // the box the glass covers on the canvas, with room for the blur to reach in from outside it
  const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => M.transformPoint(new DOMPoint(x, y)));
  const r = +o.frost * k * 2, x0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p.x)) - r)), y0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p.y)) - r));
  const x1 = Math.min(cv.width, Math.ceil(Math.max(...pts.map(p => p.x)) + r)), y1 = Math.min(cv.height, Math.ceil(Math.max(...pts.map(p => p.y)) + r));
  if (x1 > x0 && y1 > y0) {
    const back = document.createElement('canvas'); back.width = x1 - x0; back.height = y1 - y0;
    back.getContext('2d').drawImage(cv, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
    c.setTransform(1, 0, 0, 1, 0, 0); c.shadowColor = 'transparent'; c.filter = `blur(${Math.max(0, +o.frost) * k}px)`;
    // the glass brightens a little what it blurs, as frosted acrylic does
    const a = c.globalAlpha; c.drawImage(back, x0, y0); c.filter = 'none'; c.globalAlpha = a * .12; c.fillStyle = '#ffffff'; c.fillRect(x0, y0, x1 - x0, y1 - y0); c.globalAlpha = a;
    c.setTransform(M);
  }
  const tint = Math.max(0, Math.min(100, +o.frostTint || 0)) / 100;
  if (tint > 0) { const a = c.globalAlpha; c.globalAlpha = a * tint; c.fillStyle = fillOf(c, o, w, h); c.fillRect(-w / 2, -h / 2, w, h); c.globalAlpha = a; }
  c.restore();
  // its edge: a bright line on the side toward the light, a faint dark one under it
  const edge = Math.max(0, Math.min(100, +o.frostEdge || 0)) / 100;
  if (edge > 0) {
    const lw = Math.max(1, Math.min(w, h) * .012), a = c.globalAlpha; c.shadowColor = 'transparent';
    c.save(); shapePath(c, L, o); c.clip();
    c.lineWidth = lw * 2; c.globalAlpha = a * edge * .9; const g = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.5, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,.8)');
    c.strokeStyle = g; shapePath(c, L, o); c.stroke();
    c.translate(lw * .6, lw * .9); c.lineWidth = lw; c.globalAlpha = a * edge * .22; c.strokeStyle = '#000000'; shapePath(c, L, o); c.stroke();
    c.restore(); c.globalAlpha = a;
  }
  if (o.strokeWidth > 0) { c.strokeStyle = o.stroke; c.lineWidth = o.strokeWidth; shapePath(c, L, o); c.stroke(); }
}
// with outline effects on (bend.js), the plain shape is drawn into Bend's pen, changed, and drawn from there
function shapePath(c, L, o) {
  if (Bend.on(o)) { Bend.draw(c, L, o, P => plainShape(P, L, o)); return; }
  plainShape(c, L, o);
}
function plainShape(c, L, o) {
  const w = o.w, h = o.h;
  c.beginPath();
  if (L.type === 'rect' || L.type === 'image' || L.type === 'video' || L.type === 'page') c.roundRect(-w / 2, -h / 2, w, h, typeof Corners !== 'undefined' ? Corners.of(o, w, h) : Math.max(0, Math.min(o.radius, Math.abs(w) / 2, Math.abs(h) / 2)));
  else if (L.type === 'ellipse') c.ellipse(0, 0, Math.abs(w / 2), Math.abs(h / 2), 0, 0, PI * 2);
  else if (L.type === 'star' || L.type === 'polygon') {
    const n = Math.max(3, Math.round(o.points)), star = L.type === 'star', m = star ? n * 2 : n;
    for (let i = 0; i < m; i++) { const a = i * 2 * PI / m - PI / 2, r = star && i % 2 ? .45 : 1;
      c.lineTo(Math.cos(a) * w / 2 * r, Math.sin(a) * h / 2 * r); }
    c.closePath();
  } else if (L.type === 'blob') {
    const pts = blobPoints(o), n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]); c.moveTo(m[0], m[1]);
    for (let i = 0; i < n; i++) { const q = mid(pts[i], pts[(i + 1) % n]); c.quadraticCurveTo(pts[i][0], pts[i][1], q[0], q[1]); }
    c.closePath();
  } else if (L.type === 'arc') {
    const sw = Math.max(0, Math.min(360, o.sweep)) * PI / 180, from = sw * Math.max(0, Math.min(1, +o.erase || 0));
    c.ellipse(0, 0, Math.abs(w / 2), Math.abs(h / 2), 0, -PI / 2 + from, -PI / 2 + sw);
  } else if (L.type === 'wave') {
    // a wave curve (the original Wobble logo shape), scaled to w × h
    const X = x => (x - 16) / 20 * w, Y = y => (y - 18.5) / 10 * h;
    c.moveTo(X(6), Y(18.5));
    c.bezierCurveTo(X(8.6), Y(13.5), X(10.4), Y(13.5), X(12.6), Y(18.5));
    c.bezierCurveTo(X(14.8), Y(23.5), X(16.6), Y(23.5), X(19.2), Y(18.5));
    c.bezierCurveTo(X(21.8), Y(13.5), X(23.2), Y(13.5), X(26), Y(18.5));
  }
}
// a text layer's words as shown: in capitals, small letters or title case when asked for
// Wrap at: a text layer with a width set flows its words onto new lines so none is wider than that, breaking only
// at spaces (each break takes a space's place, so a typewriter reveal counts the same letters), and the box is that
// wide; a word longer than the width stays whole. Its own line breaks stay. 0 is one line per line typed.
const WRAPS = new Map(); let wrapCtx = null;
if (document.fonts) document.fonts.addEventListener?.('loadingdone', () => WRAPS.clear());
// a text as it is laid out: in columns (columns.js), and round what it wraps around (runaround.js)
function textLayout(L, o, t) { if (typeof Columns !== 'undefined') o = Columns.inner(o); if (typeof Runaround !== 'undefined') o = Runaround.inner(L, o, t); return o; }
function wrapText(s, o) {
  // set round what it wraps around (runaround.js): its own lines
  if (o._run && s === o._run.src) return o._run.text;
  // a list's words wrap short of its marks (lists.js)
  const W = +o.wrapW - (typeof Lists !== 'undefined' ? Lists.indent(o) : 0); if (!(+o.wrapW > 0) || !s.includes(' ')) return s;
  wrapCtx ||= document.createElement('canvas').getContext('2d'); setFont(wrapCtx, o);
  const styled = typeof Marks !== 'undefined' && Marks.on(o) && s.length === String(o.text).length;
  const tabbed = typeof Tabs !== 'undefined' && Tabs.on(o, s);
  const key = wrapCtx.font + '|' + (o.spacing || 0) + '|' + W + '|' + s + (styled ? '|' + JSON.stringify(o.marks) : '') + (tabbed ? '|' + JSON.stringify(o.tabs || '') + '|' + (o.tabW || 0) : ''); let r = WRAPS.get(key); if (r != null) return r;
  // with breaks in long words (hyph.js): set line by line
  const hy = typeof Hyph !== 'undefined' && Hyph.has(s);
  if (tabbed) r = Tabs.wrap(wrapCtx, o, s, W); else if (styled) r = Marks.wrap(wrapCtx, o, s, W);
  else if (hy) r = s.split('\n').map(par => Hyph.lines(par.split(' '), 0, () => W, t => wrapCtx.measureText(t).width).join('\n')).join('\n');
  else r = s.split('\n').map(par => { const ws = par.split(' '); let out = ws[0], cur = ws[0];
    for (let i = 1; i < ws.length; i++) { const t = cur + ' ' + ws[i];
      if (cur && wrapCtx.measureText(t).width > W) { out += '\n' + ws[i]; cur = ws[i]; } else { out += ' ' + ws[i]; cur = t; } }
    return out; }).join('\n');
  WRAPS.set(key, r); if (WRAPS.size > 500) WRAPS.delete(WRAPS.keys().next().value); return r;
}
function caseText(o) { return wrapText(caseOnly(o), o); }
function caseOnly(o) {
  const s = String(o.text);
  if (o.tcase === 'upper') return s.toUpperCase();
  if (o.tcase === 'lower') return s.toLowerCase();
  if (o.tcase === 'title') return s.toLowerCase().replace(/(^|[\s\-"'(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  return s;
}
function textOf(o) {
  const s = caseText(o), r = Math.max(0, o.reveal);
  if (!o.retype || r <= 1) return s.slice(0, Math.round(s.length * Math.min(1, r)));
  // with Retype to set, reveal goes on past 1: 1 to 2 backspaces to the part both texts share, 2 to 3 types the new text
  const t = caseText({ ...o, text: o.retype }); let n = 0;
  while (n < s.length && n < t.length && s[n] === t[n]) n++;
  if (r <= 2) return s.slice(0, Math.round(s.length - (s.length - n) * (r - 1)));
  return t.slice(0, Math.round(n + (t.length - n) * Math.min(1, r - 2)));
}
// its font, asked for from the library the first time (the text redraws when it arrives)
function setFont(c, o) { Fonts.ensure(o.font, o.weight, o.italic); c.font = Fonts.css(o); if ('letterSpacing' in c) c.letterSpacing = o.spacing + 'px'; }
const lineH = o => o.size * (o.lineh ?? 110) / 100;
// Paragraph gap: room after each paragraph (a line typed with its own break) on top of the line height. Where each
// line of a text sits from the text's middle (ys), and how tall the text is (h)
// A line with words in a bigger size of their own (marks.js) is that much taller
function lineYs(o, lines) {
  // in columns (columns.js): shared out across them, each column from the top
  if (o._cols && typeof Columns !== 'undefined') return Columns.ys(o, lines);
  if (o._run && lines.length === o._run.Y.ys.length) return o._run.Y;
  // a box with a height (flow.js): its lines from its top
  if (o._flow?.h > 0 && typeof Flow !== 'undefined') return Flow.ys(o, lineYs({ ...o, _flow: null }, lines));
  const lh = lineH(o), gap = +o.paraGap || 0, n = lines.length;
  const sc = typeof Marks !== 'undefined' && Marks.on(o) && (o.marks || []).some(m => +m.size > 0) ? (() => { const st = Marks.starts(lines); return lines.map((l, i) => Marks.lineScale(o, l, st[i])); })() : null;
  if (!(gap > 0) && !sc || n < 2 && !sc) return { ys: lines.map((_, i) => -(n - 1) * lh / 2 + i * lh), h: lh * n };
  const soft = gap > 0 ? softEnds(o) : null, hs = lines.map((_, i) => lh * (sc ? sc[i] : 1)), ys = []; let y = 0;
  lines.forEach((l, i) => { ys.push(y + hs[i] / 2); y += hs[i] + (gap > 0 && i < n - 1 && !soft[i] ? gap : 0); });
  return { ys: ys.map(v => v - y / 2), h: y, sc };
}
// Justify: lines the box wrapped are spread to its full width by widening the spaces between their words, as in a
// column of print; a paragraph's last line, and a line typed with its own break, sits on the left
function softEnds(o) { const a = caseOnly(o), b = caseText(o), out = []; let at = 0;
  for (const l of b.split('\n')) { at += l.length; out.push(a[at] === ' ' || (a[at] === '\u00AD' && (a[at - 1] === '\u00AD' || a[at - 1] === '-'))); at += 1; } return out; }
// how much wider each space on line i is drawn, 0 when that line is not spread
function justGap(c, o, line, i, widest, soft, lw) {
  if (o.align !== 'justify' || !(soft || softEnds(o))[i] || line.includes('\t')) return 0; const n = (line.match(/ /g) || []).length;
  return n ? Math.max(0, (widest - (lw ?? c.measureText(line).width)) / n) : 0; }
// how wide each line of a text draws, styled words (marks.js) each in their own font
// (a line with a tab in it reaches its tab stops, tabs.js)
const lineWidths = (c, o, lines) => typeof Tabs !== 'undefined' && Tabs.on(o) ? Tabs.widths(c, o, lines) : typeof Marks !== 'undefined' && Marks.on(o) ? Marks.widths(c, o, lines) : lines.map(s => c.measureText(s).width);
// a line's first `ln.length` letters with its spaces widened by g, from x
function spreadText(c, o, ln, F, x, y, g) {
  let i = 0;
  for (const wd of ln.split(' ')) { if (wd) { const px = x + c.measureText(F.slice(0, i)).width + g * (F.slice(0, i).match(/ /g) || []).length;
    if (o.strokeWidth > 0) c.strokeText(wd, px, y); c.fillText(wd, px, y); } i += wd.length + 1; }
}
// ---------- transitions ----------
// A layer can come in and go out with a transition: L.tin and L.tout, each { kind, dur, dir }. It plays over the
// first (or last) `dur` seconds of the layer, so two clips that overlap by that much cross from one to the other.
const TRANSITIONS = [['fade', 'Crossfade'], ['dipblack', 'Dip to black'], ['dipwhite', 'Dip to white'], ['wipe', 'Wipe'],
  ['slide', 'Slide'], ['push', 'Push'], ['zoom', 'Zoom'], ['blur', 'Blur'], ['glitch', 'Glitch'], ['spin', 'Spin'],
  ['pop', 'Pop'], ['smooth', 'Smooth cut']];
// transitions that only footage can have
const TR_VIDEO = new Set(['smooth']);
const trFor = L => TRANSITIONS.filter(([k]) => !TR_VIDEO.has(k) || L.type === 'video');
const DIRS = [['left', 'From the left'], ['right', 'From the right'], ['up', 'From above'], ['down', 'From below']];
const TR_DIRECTED = new Set(['wipe', 'slide', 'push']);
// where a layer is in its transitions at t: { kind, dir, p } with p from 0 (not there) to 1 (all there), or null
function transitionAt(L, t) {
  const a = lin(L), b = lout(L);
  for (const [tr, p] of [[L.tin, (t - a) / (L.tin?.dur || 1)], [L.tout, (b - t) / (L.tout?.dur || 1)]])
    if (tr?.kind && tr.dur > 0 && p < 1) return { kind: tr.kind, dir: tr.dir || 'left', p: Math.max(0, Math.min(1, p)), out: tr === L.tout };
  return null;
}
const smooth = p => p * p * (3 - 2 * p);
// what a transition does to a layer's state, before it is drawn
function shapeTransition(o, tr, L, t) {
  const p = smooth(tr.p), q = 1 - p, { w, h } = bounds(L, t);
  const dx = tr.dir === 'left' ? -1 : tr.dir === 'right' ? 1 : 0, dy = tr.dir === 'up' ? -1 : tr.dir === 'down' ? 1 : 0;
  switch (tr.kind) {
    case 'fade': o.opacity *= p; break;
    case 'slide': o.x += dx * S.w * q; o.y += dy * S.h * q; break;
    case 'push': o.x += dx * S.w * q * (tr.out ? -1 : 1); o.y += dy * S.h * q * (tr.out ? -1 : 1); break;
    case 'zoom': o.scale *= tr.out ? 1 + q * .6 : .4 + .6 * p; o.opacity *= p; break;
    case 'blur': o.blur += q * 40; o.opacity *= Math.min(1, p * 1.6); break;
    case 'spin': o.rotation += q * (tr.out ? 180 : -180); o.scale *= .3 + .7 * p; o.opacity *= p; break;
    case 'pop': {
      // a caption's pop: in, it grows past full size and settles back, out, it shrinks away quickly
      const r = tr.p, b = r - 1;
      o.scale *= tr.out ? .5 + .5 * p : Math.max(.01, 1 + 2.70158 * b * b * b + 1.70158 * b * b);
      o.opacity *= Math.min(1, r * 3); break;
    }
    case 'glitch': {
      // jumps, a split and a flicker, settling as it comes in
      const n = Math.sin(t * 91.7) * 43758.5453, r = n - Math.floor(n);
      o.x += (r - .5) * 120 * q; o.rgb += 24 * q; o.opacity *= r < q * .5 ? .25 : 1; break;
    }
    // a module's own transition (window.TRANSITION_KINDS[kind]: shape(o, tr, p, L, t) changes the layer's state,
    // clip(c, p, w, h, tr, t) draws the part of the layer's own box that shows)
    default: window.TRANSITION_KINDS?.[tr.kind]?.shape?.(o, tr, p, L, t);
  }
  const own = window.TRANSITION_KINDS?.[tr.kind]?.clip;
  return { clip: own ? { f: own, p, tr, w: Math.abs(w), h: Math.abs(h) } : null, wipe: tr.kind === 'wipe' ? { p, dx, dy, w: Math.abs(w), h: Math.abs(h) } : null,
    dip: tr.kind === 'dipblack' || tr.kind === 'dipwhite' ? { color: tr.kind === 'dipblack' ? '#000' : '#fff', a: q, w: Math.abs(w), h: Math.abs(h) } : null };
}
// a layer's blur, RGB split and adjustments, as a canvas filter ('' for none)
// Boil: the layer's edges tremble the way a hand-drawn frame redrawn ten times a second does. An SVG
// turbulence filter displaces it, a new pattern every tenth of a second, the same each time that moment plays.
const BOIL_FPS = 10;
function boilFilter(frame, scale) {
  const id = `rt-boil-${frame}-${scale}`;
  if (!document.getElementById(id)) {
    let defs = document.getElementById('rt-boil-defs');
    if (!defs) { defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); defs.id = 'rt-boil-defs';
      defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.style.position = 'absolute'; document.body.appendChild(defs); }
    defs.insertAdjacentHTML('beforeend', `<filter id="${id}" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">` +
      `<feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="${frame + 1}"/>` +
      `<feDisplacementMap in="SourceGraphic" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/></filter>`);
  }
  return `url(#${id})`;
}
function filterOf(o, k = 1) {
  const f = [];
  if (o.boil > 0.05) f.push(boilFilter(Math.floor((o._t ?? time) * BOIL_FPS + 1e-6) % 12, Math.round(o.boil * k * 2) / 2));
  if (o.blur > 0.05) f.push(`blur(${o.blur * k}px)`);
  // RGB split: a red ghost of the layer to one side and a cyan one to the other, as a glitch or a hit leaves
  if (o.rgb > 0.05) f.push(`drop-shadow(${-o.rgb * k}px 0 0 rgba(255,0,72,.8)) drop-shadow(${o.rgb * k}px 0 0 rgba(0,230,255,.8))`);
  if (o.bright !== 100) f.push(`brightness(${o.bright}%)`); if (o.contrast !== 100) f.push(`contrast(${o.contrast}%)`);
  if (o.sat !== 100) f.push(`saturate(${o.sat}%)`); if (o.hue) f.push(`hue-rotate(${o.hue}deg)`);
  if (o.gray) f.push(`grayscale(${o.gray}%)`); if (o.sepia) f.push(`sepia(${o.sepia}%)`); if (o.invert) f.push(`invert(${o.invert}%)`);
  return f.join(' ');
}
// while an echo is drawn: how see-through it is, and how much bigger
let echoing = null, repeating = null;
// while a layer is drawn on its own, for its blurred fill
let filling = false, fillCanvas = null;
function drawFilled(c, L, o, t) {
  const M = c.getTransform(), k = Math.max(.25, Math.min(4, Math.hypot(M.a, M.b) || 1));
  const W = Math.max(2, Math.round(S.w * k)), H = Math.max(2, Math.round(S.h * k));
  if (!fillCanvas) fillCanvas = document.createElement('canvas');
  const off = fillCanvas; if (off.width !== W || off.height !== H) { off.width = W; off.height = H; }
  const oc = off.getContext('2d'); oc.setTransform(1, 0, 0, 1, 0, 0); oc.clearRect(0, 0, W, H); oc.setTransform(k, 0, 0, k, 0, 0);
  filling = true; try { drawLayer(oc, L, t); } finally { filling = false; }
  // the layer's own box, zoomed until it covers the frame, behind it
  const w = Math.abs((o.w ?? S.w) * o.scale * o.sx), h = Math.abs((o.h ?? S.h) * o.scale * o.sy);
  if (w > 1 && h > 1) {
    const z = Math.max(S.w / w, S.h / h) * 1.08, dw = w * z, dh = h * z;
    c.save(); c.filter = `blur(${Math.max(0, +o.fillBlur || 0) * k}px) brightness(${Math.max(0, +o.fillDim || 0)}%)`;
    c.drawImage(off, (o.x - w / 2) * k, (o.y - h / 2) * k, w * k, h * k, (S.w - dw) / 2, (S.h - dh) / 2, dw, dh); c.restore();
  }
  c.drawImage(off, 0, 0, W, H, 0, 0, S.w, S.h);
}
// the repeat's numbers, as they are for the layer itself at its own time (a copy's own time only moves its animation)
const pick = o => ({ repX: +o.repX || 0, repY: +o.repY || 0, repRot: +o.repRot || 0, repScale: +(o.repScale ?? 100), repFade: +(o.repFade ?? 100) });
function drawLayer(c, L, t) {
  if (L.type === 'camera') return;
  // a 3D shape or model standing in a 3D world is drawn by the world
  if (World.worldOf(L, t)) return;
  let o = state(L, t);
  // text in columns is laid out as one column's width (columns.js)
  if (L.type === 'text') o = textLayout(L, o, t);
  o._t = t;
  // each strip of it at its own moment (slitscan.js)
  if (typeof SlitScan !== 'undefined' && !SlitScan.busy && !echoing && !repeating && L.type !== 'world' && L.type !== 'adjust' && SlitScan.on(o)) return SlitScan.draw(c, L, t, o);
  if (o.fillBehind && !filling && !echoing && (L.type === 'video' || L.type === 'image' || L.type === 'world')) return drawFilled(c, L, o, t);
  // its echoes first, the oldest furthest back, then the layer itself over them
  // its repeats, the last one first so the layer itself is on top: each later in its animation by Delay each
  if (o.rep >= 2 && !repeating && !echoing && L.type !== 'world' && L.type !== 'adjust') {
    const n = Math.min(100, Math.floor(o.rep));
    for (let i = n - 1; i >= 1; i--) { repeating = { i, n, ...pick(o) }; try { drawLayer(c, L, t - i * (+o.repDelay || 0)); } finally { repeating = null; } }
  }
  if (o.echo >= 1 && !echoing && L.type !== 'world' && L.type !== 'adjust') {
    const n = Math.min(16, Math.round(o.echo)), gap = Math.max(1 / 120, +o.echoGap || .05), fade = Math.max(0, Math.min(100, o.echoFade)) / 100;
    for (let k = n; k >= 1; k--) {
      echoing = { a: Math.max(0, 1 - fade * k / n), s: 1 + (o.echoScale || 0) / 100 * k };
      if (echoing.a > 0.01) try { drawLayer(c, L, t - k * gap); } finally { echoing = null; }
    }
    echoing = null;
  }
  if (L.id === editingId) o.reveal = 1;
  const tr = transitionAt(L, t), fx = tr ? shapeTransition(o, tr, L, t) : null;
  if (o.opacity <= 0) return;
  c.save();
  // a layer in a group is moved, turned, scaled and faded with it, and hidden while it is
  const G = groupOf(L); let ga = 1;
  if (G) { const tg = INNER === G.id && OUTER != null ? OUTER : t;
    if (!visibleAt(G, tg)) { c.restore(); return; }
    // a group further out that is hidden hides it too
    for (let A = groupOf(G), n = 0; A && n < 32; A = groupOf(A), n++) if (A.hidden) { c.restore(); return; }
    ga = Math.max(0, Math.min(1, state(G, tg).opacity)); groupTransform(c, G, tg); }
  c.globalAlpha = Math.min(1, o.opacity) * ga * (echoing ? echoing.a : 1);
  // a 3D layer is placed by the 3D view, which is laid over the whole canvas; effects apply to what it drew
  const deep = R3D.wants(L) || L.type === 'world';
  if (repeating && !deep) {
    // copy i: moved on i steps, turned i times round where the layer itself is, sized i times; fading to Last opacity
    const R = repeating, k = (R.repScale / 100) ** R.i;
    c.translate(o.x + R.i * R.repX, o.y + R.i * R.repY); c.rotate(R.i * R.repRot * PI / 180); c.scale(k, k); c.translate(-o.x, -o.y);
    c.globalAlpha *= Math.max(0, 1 + (R.repFade / 100 - 1) * R.i / Math.max(1, R.n - 1));
  }
  if (!deep) { c.translate(o.x, o.y); c.rotate(o.rotation * PI / 180); c.scale(o.scale * o.sx, o.scale * o.sy); if (echoing) c.scale(echoing.s, echoing.s); }
  { const f = filterOf(o); if (f) c.filter = f; }
  if (o.shadow > 0) { c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = o.shadow; c.shadowOffsetY = o.shadow / 3; }
  // a wipe shows the part of the layer the edge has crossed
  if (fx?.wipe && !deep) { const { p, dx, dy, w, h } = fx.wipe; c.beginPath();
    if (dx) c.rect(dx < 0 ? -w / 2 : w / 2 - w * p, -h / 2, w * p, h); else c.rect(-w / 2, dy < 0 ? -h / 2 : h / 2 - h * p, w, h * p);
    c.clip(); }
  if (fx?.clip && !deep) { const { f, p, tr: tq, w, h } = fx.clip; c.beginPath(); f(c, p, w, h, tq, t); c.clip(); }
  if (L.type === 'world') {
    // the world fills only its own box (the one its selection outline shows), not the whole frame
    { const w = (o.w ?? S.w) * o.scale * o.sx, h = (o.h ?? S.h) * o.scale * o.sy, M = c.getTransform();
      c.translate(o.x, o.y); c.rotate(o.rotation * PI / 180); c.beginPath(); c.rect(-w / 2, -h / 2, w, h); c.setTransform(M); c.clip(); }
    if (!World.draw(c, L, o, t)) { c.fillStyle = '#20232b'; c.fillRect(0, 0, S.w, S.h); } }
  else if (deep) R3D.draw(c, L, o, t, drawContent); else if (o.vapor > 0.05) drawVapor(c, L, o, t);
  else if (L.type === 'text' && o.along && typeof Along !== 'undefined' && Along.text(c, L, o, t)) { /* words on a line */ }
  else if (typeof Puppet !== 'undefined' && (L.pins?.length && Puppet.moved(L, t) || typeof CornerPin !== 'undefined' && CornerPin.on(L, o) || typeof Warp !== 'undefined' && Warp.on(L, o)
    || window.BENDS?.some(B => B.on(L, o)))) {
    // the warp grid first, then a module's own bends (window.BENDS: each { on(L, o), map(L, o, t) } giving a map of
    // the layer's own points, or nothing), then the corner pin
    const maps = [typeof Warp !== 'undefined' ? Warp.map(L, o, t) : null, ...(window.BENDS || []).map(B => B.on(L, o) ? B.map(L, o, t) : null),
      typeof CornerPin !== 'undefined' ? CornerPin.map(L, o, t) : null].filter(Boolean);
    Puppet.draw(c, L, o, t, drawContent, maps.length ? (x, y) => maps.reduce((q, m) => m(q[0], q[1]), [x, y]) : null);
  }
  else drawContent(c, L, o, t);
  // a dip covers the layer with black or white, all of it at the dip's middle
  if (fx?.dip && fx.dip.a > 0 && !deep) { c.filter = 'none'; c.shadowColor = 'transparent'; c.globalAlpha = Math.min(1, fx.dip.a * 1.4) * Math.min(1, o.opacity);
    c.fillStyle = fx.dip.color; c.fillRect(-fx.dip.w / 2, -fx.dip.h / 2, fx.dip.w, fx.dip.h); }
  c.restore();
}
// Vaporize: the layer turns to dust and blows away. It is drawn once into a picture of its own, cut into grains a
// few pixels wide, and each grain lets go in its turn (the left side first, a little at random) and drifts up and
// to the right on the wind, shrinking and fading. vapor 0 is the layer whole, 100 is every grain gone.
const vaporPad = 6;
let vaporCanvas = null, vaporGrains = null;
function drawVapor(c, L, o, t) {
  const p = Math.max(0, Math.min(1, o.vapor / 100)); if (p >= 1) return;
  const { w: bw0, h: bh0 } = bounds(L, t), bw = Math.ceil(bw0 + vaporPad * 2), bh = Math.ceil(bh0 + vaporPad * 2);
  if (!(bw > 2 && bh > 2)) return;
  if (L.type === 'text') setFont(ctx, o);
  const M = c.getTransform(), k = Math.max(.25, Math.min(3, Math.hypot(M.a, M.b) || 1));
  const W = Math.min(4096, Math.ceil(bw * k)), H = Math.min(4096, Math.ceil(bh * k)), kx = W / bw, ky = H / bh;
  if (!vaporCanvas) vaporCanvas = document.createElement('canvas');
  const off = vaporCanvas; off.width = W; off.height = H;
  const oc = off.getContext('2d', { willReadFrequently: true });
  oc.setTransform(kx, 0, 0, ky, W / 2, H / 2); drawContent(oc, L, { ...o, x: 0, y: 0 }, t);
  const px = oc.getImageData(0, 0, W, H).data, base = c.globalAlpha;
  // the grains come from a copy; the picture itself loses the ones that have gone, and is drawn whole and smooth
  if (!vaporGrains) vaporGrains = document.createElement('canvas');
  const src = vaporGrains; src.width = W; src.height = H; src.getContext('2d').drawImage(off, 0, 0);
  const g = Math.max(2, Math.round(Math.min(bw, bh) / 70)), gw = g * kx, gh = g * ky, seed = L.id * 7.31, loose = [];
  oc.setTransform(1, 0, 0, 1, 0, 0);
  for (let y = 0; y < bh; y += g) for (let x = 0; x < bw; x += g) {
    const r1 = rnd(seed + x * .37, y * .91), r3 = rnd(seed, x * 3.1 + y * 5.3);
    const start = .55 * (x / bw) + .15 * r1 + .1 * (1 - y / bh) * r3, local = Math.max(0, Math.min(1, (p - start) / .3));
    if (local <= 0) continue;
    const sx = Math.floor(x * kx), sy = Math.floor(y * ky);
    oc.clearRect(sx, sy, Math.ceil(gw), Math.ceil(gh));
    const ci = (Math.min(H - 1, sy + Math.floor(gh / 2)) * W + Math.min(W - 1, sx + Math.floor(gw / 2))) * 4 + 3;
    if (local < 1 && px[ci] >= 8) loose.push([x, y, sx, sy, local, r1, r3]);
  }
  c.drawImage(off, -bw / 2, -bh / 2, bw, bh);
  for (const [x, y, sx, sy, local, r1, r3] of loose) {
    const r2 = rnd(seed + y * .53, x * 1.7), e = local * local;
    const dx = e * (140 + r2 * 320) + Math.sin(local * 6 + r1 * 9) * 8 * local, dy = -e * (90 + r3 * 260) - local * 20 * r1;
    const size = 1 - local * (.4 + .5 * r2), dw = g * size;
    c.globalAlpha = base * (1 - local);
    c.drawImage(src, sx, sy, Math.ceil(gw), Math.ceil(gh), x - bw / 2 + dx + (g - dw) / 2, y - bh / 2 + dy + (g - dw) / 2, dw, dw);
  }
  c.globalAlpha = base;
}
// what a layer draws, centred on 0,0 at its own size: the layer, before it is moved, turned or scaled
function drawContent(c, L, o, t) {
  if (L.type === 'adjust' || L.type === 'world' || L.type === 'group') return;
  if (L.type === 'shape3d' || L.type === 'model') return placeholder3d(c, L, o);
  if (L.type === 'figure') return Figure.draw(c, o);
  if (L.type === 'chart' && typeof Chart !== 'undefined') return Chart.draw(c, o, t - lin(L));
  if (L.type === 'noise' && typeof Noise !== 'undefined') return Noise.draw(c, o, t - lin(L));
  // a layer type a module draws itself (window.DRAW_TYPES, keyed by the type)
  if (window.DRAW_TYPES?.[L.type]) return window.DRAW_TYPES[L.type](c, L, o, t - lin(L));
  c.fillStyle = o.fill; c.strokeStyle = o.stroke; c.lineWidth = o.strokeWidth; c.lineJoin = 'round'; c.lineCap = 'round';
  if (o.cap) c.lineCap = o.cap; // an arc drawn as a pie (a leader's hand) has square ends
  // a line in two colours (strokegrad.js): across or out from the middle of the layer's box (drawn lines set their own)
  if (typeof StrokeGrad !== 'undefined' && StrokeGrad.on(o) && L.type !== 'path' && !StrokeGrad.along(L, o)) { const b = L.type === 'text' ? bounds(L, t) : { w: Math.abs(o.w), h: Math.abs(o.h) }; c.strokeStyle = StrokeGrad.style(c, o, b.w, b.h); }
  if (+o.frost > 0 && (L.type === 'rect' || L.type === 'ellipse' || L.type === 'blob')) return glassPane(c, L, o);
  if (L.type === 'path') return drawPath(c, o, L);
  if (L.type === 'speedlines') return drawSpeedLines(c, o, t);
  if (L.type === 'particles') return Particles.draw(c, o, t - lin(L), [o.fill, o.fill2, o.mid1].map(v => resolveColor(v || o.fill)));
  if (L.type === 'through') return drawThrough(c, o, t);
  // text a module sets its own way (window.TEXT_DRAWERS: each draws and says true, or leaves it)
  if (L.type === 'text' && window.TEXT_DRAWERS) for (const f of window.TEXT_DRAWERS) if (f(c, L, o, t)) return;
  if (L.type === 'text' && o.words) {
    setFont(c, o); c.textAlign = 'left'; c.textBaseline = 'middle';
    const q = wordLine(c, o, t), lh = lineH(o), base = c.globalAlpha;
    const s0 = o.align === 'left' || o.align === 'justify' ? -q.full / 2 : o.align === 'right' ? q.full / 2 - q.W : -q.W / 2, xw = s0 + q.leadW;
    if (q.lead) { c.fillStyle = fillOf(c, o, q.W, lh); drawRun(c, o, q.lr, s0, 0); }
    // the words slide through a window the height of the line, so the old one is gone before the new one is read
    c.fillStyle = o.wordFill || o.fill; const rise = lh * .9;
    c.save(); if (q.e < 1) { c.beginPath(); c.rect(s0 + q.leadW - o.size * .1, -lh / 2, o.size * 40, lh); c.clip(); }
    if (q.e < 1 && q.i) { c.globalAlpha = base * (1 - q.e); drawRun(c, o, q.runs[q.i - 1], xw, -rise * q.e); }
    c.globalAlpha = base * (q.i ? Math.min(1, q.e * 1.5) : 1); drawRun(c, o, q.runs[q.i], xw, rise * (1 - q.e)); c.restore(); c.globalAlpha = base;
  } else if (L.type === 'text' && o.wordGap > 0) {
    setFont(c, o); c.textAlign = 'left'; c.textBaseline = 'middle';
    const full = caseText(o).split('\n'), n = textOf(o).length, lh = lineH(o), Y = lineYs(o, full), gap = gapOf(o);
    const runs = full.map(l => inkRun(c, l, gap)), widest = Math.max(10, +o.wrapW || 0, ...runs.map(r => r.w));
    c.fillStyle = fillOf(c, o, Y.w || widest, Y.h);
    // as below, but by the ink: a typewriter reveal shows the first n letters, line after line
    let at = 0; const soft = o.align === 'justify' ? softEnds(o) : null;
    runs.forEach((r, i) => { const upto = Math.max(0, n - at); at += full[i].length + 1; if (!upto) return;
      const shownW = o.align === 'center' && upto < full[i].length ? inkRun(c, full[i].slice(0, upto).trimEnd(), gap).w : r.w;
      const x = o.align === 'left' || o.align === 'justify' ? -widest / 2 : o.align === 'right' ? widest / 2 - r.w : -shownW / 2;
      // justified, the words' own gaps widen so the ink reaches both edges
      if (soft?.[i] && r.parts.length > 1) { const g = Math.max(0, widest - r.w) / (r.parts.length - 1); r = { ...r, parts: r.parts.map((p, j) => ({ ...p, x: p.x + g * j })) }; }
      drawRun(c, o, r, x + (Y.cx?.[i] || 0), Y.ys[i], upto); });
  } else if (L.type === 'text') {
    setFont(c, o); c.textAlign = 'left'; c.textBaseline = 'middle';
    const full = caseText(o).split('\n'), shown = textOf(o).split('\n'), lh = lineH(o), Y = lineYs(o, full), y0 = Y.ys[0] ?? 0;
    // a list (lists.js): every line in from its mark by the indent, the marks hanging in front of each paragraph
    const LI = Lists.on(o) ? Lists.info(o, full) : null, ind = LI ? LI.indent : 0;
    const fw = lineWidths(c, o, full), widest = Math.max(10, +o.wrapW || 0, ...fw.map(w => w + ind)), mk = Marks.on(o) ? Marks.starts(full) : null;
    c.fillStyle = fillOf(c, o, Y.w || widest, Y.h);
    // lines line up on the left, the middle or the right of the block; left and right ones are anchored where their
    // full text sits, so a typewriter reveal does not shift them, while centred ones centre on what is shown so far
    const soft = o.align === 'justify' ? softEnds(o) : null;
    const xs = [];
    if (Letters.on(o)) Letters.draw(c, o, t, shown, full, widest, y0, lh, LI, xs, Y.ys); else shown.forEach((ln, i) => {
      const w = fw[i] ?? 0;
      const tb = typeof Tabs !== 'undefined' && Tabs.on(o, full[i] || '');
      const x = (Y.cx?.[i] || 0) + (o.align === 'left' || o.align === 'justify' ? -widest / 2 + ind : o.align === 'right' ? widest / 2 - w : ind / 2 - (tb ? Tabs.width(c, o, ln, mk ? mk[i] : 0) : mk ? Marks.width(c, o, ln, mk[i]) : c.measureText(ln).width) / 2); xs[i] = x;
      const g = soft ? justGap(c, o, full[i] || '', i, (Y.lw?.[i] ?? widest) - ind, soft, w) : 0;
      // styled words: stretch by stretch, each in its own look
      const yy = Y.ys[i];
      if (tb) return Tabs.drawLine(c, o, ln, full[i] || '', mk ? mk[i] : 0, x, yy);
      if (mk) return Marks.drawLine(c, o, ln, full[i] || '', mk[i], x, yy, g);
      if (g) return spreadText(c, o, ln, full[i], x, yy, g);
      if (o.strokeWidth > 0) c.strokeText(ln, x, yy);
      c.fillText(ln, x, yy);
    });
    if (LI) Lists.drawMarks(c, o, LI, xs, y0, lh, shown, Y.ys);
    // a module's own drawing over the lines (window.TEXT_DRAWN: each is told the text's state, line places and the time)
    for (const f of window.TEXT_DRAWN || []) f(c, L, o, Y, t);
  } else {
    c.fillStyle = fillOf(c, o, Math.abs(o.w), Math.abs(o.h));
    shapePath(c, L, o);
    if (L.type === 'image' || L.type === 'video' || L.type === 'page') {
      // a page placed in this one (nest.js) is drawn like a picture of itself at this moment
      const img = L.type === 'video' ? videoFrame(L, t) : L.type === 'page' ? (typeof Nest !== 'undefined' ? Nest.frame(L, t) : null) : imageFor(L.p.asset);
      const have = L.type === 'video' ? img instanceof HTMLCanvasElement || img?.readyState >= 2 : L.type === 'page' ? !!img : img?.complete && img.naturalWidth;
      // a module's repair of the frame itself (window.FRAME_FIXES: each gives a new picture, or none), then 360
      // footage (view360.js): the view into it, in place of the whole frame
      let fixed = img; if (have) for (const f of window.FRAME_FIXES || []) fixed = f(L, o, fixed, t) || fixed;
      const pic = have && o.v360 && typeof View360 !== 'undefined' ? View360.frame(L, o, fixed, t) || fixed : fixed;
      // cropped, straightened or healed: photo.js draws it
      if (have && Photo.draw(c, L, o, pic)) { /* drawn */ } else {
      c.save(); c.clip();
      if (have && o.cutout) { const cut = Cutout.frame(L, pic, o); if (cut) c.drawImage(cut, -o.w / 2, -o.h / 2, o.w, o.h); }
      else if (have) c.drawImage(pic, -o.w / 2, -o.h / 2, o.w, o.h);
      else { c.fillStyle = '#2a2a2a'; c.fill(); }
      c.restore(); }
    } else if (L.type !== 'arc' && L.type !== 'wave') c.fill();
    let gone = false;
    if (L.type === 'wave') { const len = Math.abs(o.w) * 1.35 + Math.abs(o.h) * 1.2, r = Math.max(0, Math.min(1, o.reveal)), e = Math.max(0, Math.min(r, +o.erase || 0));
      gone = r <= e; if (r < 1 || e > 0) strokeSpan(c, len, e, r); }
    if (L.type === 'arc') gone = (+o.erase || 0) >= 1;
    if (o.strokeWidth > 0 && !gone) { c.shadowColor = 'transparent';
      const go = () => { if (typeof Dashes !== 'undefined' && (Dashes.wants(L, o) || (typeof StrokeGrad !== 'undefined' && StrokeGrad.along(L, o)))) Dashes.strokeShape(c, L, o); else c.stroke(); };
      // the line inside or outside the outline (strokealign.js)
      if (typeof StrokeAlign !== 'undefined' && StrokeAlign.on(L, o)) StrokeAlign.stroke(c, L, o, go); else go(); }
    c.setLineDash([]); c.lineDashOffset = 0;
  }
}
// Speed lines: Lines streaks, each on its own spoke from the middle, rushing out from Clear middle to the box's edge
// and starting again, Rush quick. Where each is and how long is worked out from the time alone, so it scrubs.
function drawSpeedLines(c, o, t) {
  const n = Math.max(1, Math.min(600, Math.round(o.count))), rx = Math.abs(o.w) / 2, ry = Math.abs(o.h) / 2;
  const hole = Math.max(0, Math.min(.95, o.hole / 100)), len = Math.max(.01, o.lineLen / 100), go = (o.rush || 0) / 100;
  let s = (Math.round(o.seed) || 1) * 2654435761 >>> 0;
  const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  c.strokeStyle = o.fill; c.lineCap = 'round';
  const base = c.globalAlpha;
  for (let i = 0; i < n; i++) {
    const ang = r() * PI * 2, ph = r(), pace = .6 + r() * .9, size = .5 + r(), wide = .4 + r() * 1.2;
    const along = (ph + t * go * pace) % 1, d0 = hole + (1 - hole) * along, d1 = Math.min(1.05, d0 + len * size * (.4 + along));
    const cx = Math.cos(ang), cy = Math.sin(ang);
    // fading in as it leaves the clear middle, and out at the very edge
    c.globalAlpha = base * Math.min(1, along * 4) * Math.min(1, (1.05 - d0) * 6);
    c.lineWidth = Math.max(.5, o.thick * wide * (.5 + along));
    c.beginPath(); c.moveTo(cx * rx * d0, cy * ry * d0); c.lineTo(cx * rx * d1, cy * ry * d1); c.stroke();
  }
  c.globalAlpha = base;
}
// Shoot through: the subject seen past something right in front of the lens, so close it is only colour and light.
// Drawn small, blurred, then laid over the frame: In front is fabric (wide sweeping folds with a sheen), leaves
// (big dark shapes at the edges) or a light leak (glowing washes); Covers how much of the frame it fills; the clear
// spot (Clear middle size, at Clear spot x and y) is where it parts to show the subject; Glints are lights behind or
// on it, so far out of focus they are discs. Drift moves it slowly, as if held by hand. All from the time alone.
const THINGS = [['ribbon', 'Fabric or plastic'], ['leaves', 'Leaves'], ['leak', 'A light leak']];
const FLUTE_DIRS = [['down', 'Up and down'], ['across', 'Side to side']];
const throughCv = {};
function drawThrough(c, o, t) {
  const w = Math.abs(o.w), h = Math.abs(o.h); if (w < 2 || h < 2) return;
  const q = Math.min(1, 480 / Math.max(w, h)), W = Math.max(8, Math.round(w * q)), H = Math.max(8, Math.round(h * q));
  const cv = throughCv.a || (throughCv.a = document.createElement('canvas')); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.filter = 'none'; g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  let s = (Math.round(o.seed) || 1) * 2654435761 >>> 0; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const cover = Math.max(0, Math.min(100, +o.cover || 0)) / 100, sway = (+o.drift || 0) / 100, kind = o.thing || 'ribbon';
  const hx = (+o.holeX || 50) / 100 * W, hy = (+o.holeY || 50) / 100 * H, hr = Math.max(0, +o.hole || 0) / 100 * Math.min(W, H);
  const tone = (k, a) => { const x = mixHex(o.fill || '#e07a1c', o.fill2 || o.fill || '#ffb347', k); return a == null ? x : hexA(x, a); };
  const blurPx = Math.max(.5, (+o.soft || 0) / 100 * H * .09);
  if (kind === 'leak') {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3 + Math.round(cover * 5); i++) { const x = (r() < .5 ? r() * .35 : .65 + r() * .35) * W + Math.sin(t * sway * 1.3 + i) * W * .05, y = r() * H, rad = (.25 + r() * .5) * H;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, tone(r(), .9)); gr.addColorStop(.5, tone(r(), .35)); gr.addColorStop(1, tone(0, 0)); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  } else if (kind === 'leaves') {
    for (let i = 0; i < 6 + Math.round(cover * 14); i++) { const ang = r() * Math.PI * 2, d = .55 + r() * .5;
      const x = W / 2 + Math.cos(ang) * W * d * .6 + Math.sin(t * sway + i) * W * .02, y = H / 2 + Math.sin(ang) * H * d * .6 + Math.cos(t * sway * .8 + i) * H * .02;
      g.save(); g.translate(x, y); g.rotate(r() * Math.PI); g.fillStyle = tone(r() * .6, .85 + r() * .15);
      g.beginPath(); g.ellipse(0, 0, H * (.12 + r() * .18) * (.6 + cover), H * (.05 + r() * .07), 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  } else {
    // folds of fabric: wide strokes sweeping right across, one over another, each lit along one edge
    const n = 2 + Math.round(cover * 4);
    for (let i = 0; i < n; i++) {
      const fromLeft = r() < .6, y0 = r() * H, y1 = r() * H, wide = H * (.22 + r() * .35) * (.5 + cover * .8), ph = r() * 6;
      const bend = (r() - .5) * H * 1.2, sx = Math.sin(t * sway * .9 + ph) * W * .04, sy = Math.cos(t * sway * .7 + ph) * H * .04;
      const ax = fromLeft ? -W * .1 : W * 1.1, bx = fromLeft ? W * 1.1 : -W * .1;
      const path = () => { g.beginPath(); g.moveTo(ax, y0 + sy); g.bezierCurveTo(W * .35 + sx, y0 + bend, W * .65 - sx, y1 - bend, bx, y1 - sy); };
      g.lineCap = 'round'; g.strokeStyle = tone(r() * .5, .78 + r() * .2); g.lineWidth = wide; path(); g.stroke();
      // the fold's lit edge and a pale crease
      g.save(); g.translate(0, -wide * .3); g.strokeStyle = hexA(mixHex(tone(1), '#fff1d8', .45), .5); g.lineWidth = wide * .14; path(); g.stroke(); g.restore();
      g.save(); g.translate(0, wide * .1); g.strokeStyle = 'rgba(255,240,220,.18)'; g.lineWidth = wide * .04; path(); g.stroke(); g.restore();
      g.save(); g.translate(0, wide * .34); g.strokeStyle = 'rgba(60,18,0,.4)'; g.lineWidth = wide * .22; path(); g.stroke(); g.restore();
    }
  }
  // the clear spot, its edge soft (it is out of focus too)
  if (hr > 0) { g.globalCompositeOperation = 'destination-out';
    const gr = g.createRadialGradient(hx, hy, hr * .35, hx, hy, hr * 1.25); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(hx, hy, hr * 1.25, hr * 1.9, -.35, 0, Math.PI * 2); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  // out of focus: blurred hard, then glints laid on, already soft discs
  const cv2 = throughCv.b || (throughCv.b = document.createElement('canvas')); if (cv2.width !== W || cv2.height !== H) { cv2.width = W; cv2.height = H; }
  const b = cv2.getContext('2d'); b.setTransform(1, 0, 0, 1, 0, 0); b.clearRect(0, 0, W, H);
  softBlur(b, cv, blurPx, W, H);
  const n = Math.max(0, Math.round(+o.glints || 0));
  if (n) { b.globalCompositeOperation = 'lighter';
    // a string of them along a gentle curve, overlapping, a little different in size and brightness
    const x0 = W * (.72 + r() * .2), y0 = -H * .02, step = H * .068, bend = (r() - .5) * .5;
    for (let i = 0; i < n; i++) { const u = i / Math.max(1, n - 1), ang = 2.15 + bend * u;
      const x = x0 + Math.cos(ang) * step * i + Math.sin(t * sway + i) * W * .006, y = y0 + Math.sin(ang) * step * i * 1.1, rad = H * (.03 + r() * .018), lit = .5 + r() * .5;
      // a disc of light: brighter at its rim, as an out-of-focus highlight is through a lens
      const gr = b.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(255,214,150,${.42 * lit})`); gr.addColorStop(.6, tone(1, .36 * lit)); gr.addColorStop(.86, `rgba(255,232,196,${.42 * lit})`); gr.addColorStop(1, 'rgba(255,232,196,0)');
      b.fillStyle = gr; b.beginPath(); b.arc(x, y, rad, 0, Math.PI * 2); b.fill(); }
    b.globalCompositeOperation = 'source-over'; }
  c.save(); c.imageSmoothingQuality = 'high'; c.drawImage(cv2, -w / 2, -h / 2, w, h); c.restore();
}
// a blur that works where a canvas has no filter too: drawn smaller and back up, which softens as much
function softBlur(dst, src, px, W, H) {
  if ('filter' in dst) { dst.filter = `blur(${px}px)`; dst.drawImage(src, 0, 0); dst.filter = 'none'; return; }
  const k = Math.max(1, Math.round(px / 2)), tw = Math.max(1, Math.round(W / k)), th = Math.max(1, Math.round(H / k)), tmp = document.createElement('canvas'); tmp.width = tw; tmp.height = th;
  const x = tmp.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, tw, th); dst.imageSmoothingQuality = 'high'; dst.drawImage(tmp, 0, 0, W, H);
}
function mixHex(a, b, k) { const p = x => [1, 3, 5].map(i => parseInt(String(x).slice(i, i + 2), 16) || 0), A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); }
function hexA(x, a) { const p = [1, 3, 5].map(i => parseInt(String(x).slice(i, i + 2), 16) || 0); return `rgba(${p[0]},${p[1]},${p[2]},${a})`; }
// Zoom blur: what is on sheet A smeared out from (cx, cy), as a rush forward does. Copies a little bigger each time
// are averaged over it, then the sharp picture laid back over the middle, fading out, so only the edges streak.
// Light rays: the layer's parts brighter than Brighter than %, smeared out from (CX, CY) the way light streams through
// dust or haze, and added over the layer. It is worked out small (rays are soft, so nothing is lost) and with the
// canvas's own filters, never reading pixels back: the bright parts are a brightness and contrast that puts Brighter
// than at black and white at white; the smear is 64 copies, each a little bigger, made in two rounds of eight (each
// round's eight spread over the next round's step), so long rays stay smooth for 16 small draws.
function lightRays(A, W, H, cx, cy, o) {
  const s = Math.min(.5, 720 / Math.max(W, H)), w = Math.max(2, Math.round(W * s)), h = Math.max(2, Math.round(H * s));
  const B = sheet(31, w, h), b = B.c, C = sheet(32, w, h);
  const t = Math.max(0, Math.min(.95, (+o.raysThr || 0) / 100)), gain = 1 / (1 - t), con = 1 + 2 * gain * t, bri = gain / con;
  b.filter = t > 0 ? `brightness(${bri.toFixed(4)}) contrast(${con.toFixed(4)})` : 'none'; b.drawImage(A.cv, 0, 0, w, h); b.filter = 'none';
  const tint = o.raysTint && resolveColor(o.raysTint);
  if (tint && isColor(tint)) { b.globalCompositeOperation = 'multiply'; b.fillStyle = tint; b.fillRect(0, 0, w, h); b.globalCompositeOperation = 'destination-in'; b.drawImage(A.cv, 0, 0, w, h); b.globalCompositeOperation = 'source-over'; }
  const R = 1 + Math.max(0, Math.min(200, +o.raysLen || 0)) / 100 * 1.5, q = Math.pow(R, 1 / 64), x = cx * s, y = cy * s;
  const round = (src, dst, step) => { const g = dst.c; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) { const k = Math.pow(step, i); g.globalAlpha = 1 / 8; g.setTransform(k, 0, 0, k, x - x * k, y - y * k); g.drawImage(src.cv, 0, 0); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; };
  round(B, C, q); round(C, B, Math.pow(q, 8));
  const a = A.c; a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'lighter';
  // stronger than 100% goes round again, for blinding light
  for (let left = Math.min(3, +o.rays / 100); left > 1e-3; left -= 1) { a.globalAlpha = Math.min(1, left); a.drawImage(B.cv, 0, 0, w, h, 0, 0, W, H); }
  a.globalAlpha = 1; a.globalCompositeOperation = 'source-over';
}
function zoomBlur(A, W, H, cx, cy, amount) {
  const B = sheet(30, W, H), b = B.c, n = 14, reach = Math.min(2, amount / 100) * .35;
  b.drawImage(A.cv, 0, 0);
  const a = A.c; a.setTransform(1, 0, 0, 1, 0, 0); a.clearRect(0, 0, W, H);
  for (let i = 0; i < n; i++) {
    const k = 1 + reach * i / (n - 1);
    a.globalAlpha = 1 / (i + 1);
    a.setTransform(k, 0, 0, k, cx - cx * k, cy - cy * k); a.drawImage(B.cv, 0, 0);
  }
  a.setTransform(1, 0, 0, 1, 0, 0); a.globalAlpha = 1;
  // the middle kept sharp, the smear growing towards the edges
  const r = Math.hypot(W, H) / 2, g = b.createRadialGradient(cx, cy, r * .12, cx, cy, r * .62);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  b.globalCompositeOperation = 'destination-in'; b.fillStyle = g; b.fillRect(0, 0, W, H); b.globalCompositeOperation = 'source-over';
  a.drawImage(B.cv, 0, 0);
}
// Pixel smear: in the region RG of image data D (W wide), every pixel brighter than AT starts a streak that drags its
// colour on for up to LEN pixels (each row's streaks a different length, the same every time that frame plays), in
// direction DIR: 0° to the right, 90° down, 180° left, 270° up.
// Fluted glass over the region RG of image data IMG (K canvas pixels a layer pixel). The ribs are O.flute layer pixels
// wide, running down the frame (or across, with fluteDir 'across'), slid along by fluteShift. Each rib is a little
// cylinder lens: what it shows at a point across it comes from further out, BEND % of a rib either way, mirrored past
// its middle as a real reed is; it is streaked along its length over STREAK px (a running average down the column, so
// it costs the same at any length), brightened down its middle and shaded at its edges (SHINE %), and its red and
// blue taken a little apart (CHROMA px) the way glass splits light.
function flutedGlass(img, o, k, rg) {
  const { width: w, height: h, data: d } = img, across = o.fluteDir === 'across';
  const W = Math.max(2, o.flute * k), bend = (+o.fluteBend || 0) / 100, streak = Math.max(0, Math.round((+o.fluteStreak || 0) * k / 2));
  const shine = (+o.fluteShine || 0) / 100, chroma = (+o.fluteChroma || 0) * k, shift = (+o.fluteShift || 0) * k;
  // fine lines along the glass, as in a real pressed or brushed sheet: each line of pixels a little lighter or darker,
  // the same line every frame (it travels with the glass when it slides)
  const fine = (+o.fluteLines || 0) / 100, grain = q => { let x = Math.imul(q | 0, 2654435761) >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  // lines run along the ribs; positions go across them
  const lines = across ? h : w, along = across ? w : h, idx = (pos, line) => (across ? line * w + pos : pos * w + line) * 4;
  // running sums along each line, for a streak of any length in one subtraction
  const sum = new Float32Array((along + 1) * lines * 4);
  for (let l = 0; l < lines; l++) for (let p = 0; p < along; p++) {
    const i = idx(p, l), j = ((l * (along + 1)) + p + 1) * 4, jp = j - 4;
    for (let c = 0; c < 4; c++) sum[j + c] = sum[jp + c] + d[i + c];
  }
  const src = new Uint8ClampedArray(d);
  const origin = (across ? rg.y : rg.x) + shift;
  const avg = (line, p, c) => {
    line = Math.max(0, Math.min(lines - 1, Math.round(line)));
    const a = Math.max(0, p - streak), b = Math.min(along - 1, p + streak), base = line * (along + 1) * 4;
    return (sum[(base + (b + 1) * 4) + c] - sum[(base + a * 4) + c]) / (b - a + 1);
  };
  for (let l = 0; l < lines; l++) {
    const abs = l + (across ? rg.y : rg.x) - origin, u = ((abs % W) + W) % W / W, m = u - .5;   // -0.5..0.5 across the rib
    // a cylinder: the view bends out more towards the rib's edges, and flips past its middle
    const off = Math.sin(m * Math.PI) * W * bend * -1.2, from = l + off;
    const q = Math.floor(abs / Math.max(1, k * 1.5)), streaky = grain(q) * .6 + grain(Math.floor(q / 3) + 7777) * .4;
    const lit = (1 + shine * (.55 * Math.pow(Math.cos(m * Math.PI), 8) - .45 * Math.pow(Math.abs(m) * 2, 6))) * (1 + fine * (streaky - .5) * 1.4);
    for (let p = 0; p < along; p++) {
      const i = idx(p, l);
      const r = streak ? avg(from + chroma, p, 0) : src[idx(p, Math.max(0, Math.min(lines - 1, Math.round(from + chroma))))];
      const g = streak ? avg(from, p, 1) : src[idx(p, Math.max(0, Math.min(lines - 1, Math.round(from))))  + 1];
      const b = streak ? avg(from - chroma, p, 2) : src[idx(p, Math.max(0, Math.min(lines - 1, Math.round(from - chroma)))) + 2];
      const a = streak ? avg(from, p, 3) : src[idx(p, Math.max(0, Math.min(lines - 1, Math.round(from)))) + 3];
      d[i] = r * lit; d[i + 1] = g * lit; d[i + 2] = b * lit; d[i + 3] = a;
    }
  }
}
function pixelSmear(img, len, dir, at, seed) {
  const { width: w, height: h, data: d } = img, q = ((Math.round(dir / 90) % 4) + 4) % 4, horiz = q % 2 === 0, back = q >= 2;
  const lines = horiz ? h : w, along = horiz ? w : h, lim = at / 100 * 255;
  let s = (seed * 2654435761) >>> 0; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let l = 0; l < lines; l++) {
    const reach = len * (.25 + rnd() * .75);
    let left = 0, r = 0, g = 0, b = 0, a = 0;
    for (let k = 0; k < along; k++) {
      const p = back ? along - 1 - k : k, i = ((horiz ? l * w + p : p * w + l)) * 4;
      const lum = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
      if (lum > lim && d[i + 3] > 20 && left <= 0) { left = reach; r = d[i]; g = d[i + 1]; b = d[i + 2]; a = d[i + 3]; continue; }
      if (left > 0) { const f = left / reach; d[i] += (r - d[i]) * f; d[i + 1] += (g - d[i + 1]) * f; d[i + 2] += (b - d[i + 2]) * f; d[i + 3] = Math.max(d[i + 3], a * f); left--; }
    }
  }
}
// a solid with nothing to show yet (its model or font still loading, or no WebGL): its box, faintly
function placeholder3d(c, L, o) {
  c.save();
  if (R3D.wants(L)) { c.translate(o.x, o.y); c.rotate(o.rotation * PI / 180); c.scale(o.scale * o.sx, o.scale * o.sy); }
  c.fillStyle = L.type === 'model' ? 'rgba(128,128,128,.25)' : o.fill; c.globalAlpha *= L.type === 'model' ? 1 : .6;
  c.beginPath(); c.roundRect(-o.w / 2, -o.h / 2, o.w, o.h, Math.min(24, Math.abs(o.w) / 4, Math.abs(o.h) / 4)); c.fill();
  c.restore();
}
function bounds(L, t) {
  const o = state(L, t);
  if (L.type === 'camera') return { o, w: 0, h: 0 };
  // and its box (window.TEXT_BOUNDS: each gives { w, h } or nothing)
  if (L.type === 'text' && window.TEXT_BOUNDS) for (const f of window.TEXT_BOUNDS) { const r = f(L, o, t); if (r) return { o, ...r }; }
  if (L.type === 'text' && o.words) { setFont(ctx, o); return { o, w: Math.max(10, wordLine(ctx, o, t).W), h: lineH(o) }; }
  // in columns (columns.js): as wide as all of them, as tall as the tallest
  if (L.type === 'text' && !o.words) { const oc = textLayout(L, o, t); if (oc._cols || oc._run) { setFont(ctx, oc); const ls = caseText(oc).split('\n'), Y = lineYs(oc, ls); return { o, w: Math.max(10, Y.w), h: Y.h }; } }
  if (L.type === 'text' && o.wordGap > 0) { setFont(ctx, o); const ls = caseText(o).split('\n');
    return { o, w: Math.max(10, +o.wrapW || 0, ...ls.map(l => inkRun(ctx, l, gapOf(o)).w)), h: lineYs(o, ls).h }; }
  if (L.type === 'text') { setFont(ctx, o); const ls = caseText(o).split('\n');
    const ind = typeof Lists !== 'undefined' ? Lists.indent(o) : 0; return { o, w: Math.max(10, +o.wrapW || 0, ...lineWidths(ctx, o, ls).map(w => w + ind)), h: lineYs(o, ls).h }; }
  const lined = L.type === 'arc' || L.type === 'wave' || L.type === 'path';
  return { o, w: Math.abs(o.w) + (lined ? o.strokeWidth : 0), h: Math.abs(o.h) + (lined ? o.strokeWidth : 0) };
}
// opt: dx, dy place the scene in a frame of another shape (an export's), clipped to it, with black bars around it
// unless transparent; transparent leaves out the background, for video with an alpha channel
function renderScene(c, t, scale = 1, opt = {}) {
  const nativePass = !opt.nested && typeof Native !== 'undefined' && Native;
  if (nativePass) Native.beginScene();
  try {
  // a page placed in another (nest.js) is drawn without the physics, which stay worked out for the open page
  if (!opt.nested) Physics.prepare(); RFPS = opt.fps || FPS;
  if (typeof Cels !== 'undefined') Cels.sync(t);
  const dx = opt.dx || 0, dy = opt.dy || 0;
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (opt.frame) { c.clearRect(0, 0, c.canvas.width, c.canvas.height); if (!opt.transparent) { c.fillStyle = '#000'; c.fillRect(0, 0, c.canvas.width, c.canvas.height); } }
  c.save();
  if (opt.frame) { c.beginPath(); c.rect(dx, dy, S.w * scale, S.h * scale); c.clip(); }
  c.setTransform(scale, 0, 0, scale, dx, dy);
  if (opt.transparent) c.clearRect(0, 0, S.w, S.h); else { c.fillStyle = resolveColor(S.bg); c.fillRect(0, 0, S.w, S.h); }
  layoutFrames(t);
  // a frame's box goes down before its first layer, and its clip holds until the frame itself comes up the stack
  const firstKid = new Map(); S.layers.forEach((L, i) => { const G = groupOf(L); if (G?.p.frame && !firstKid.has(G.id)) firstKid.set(G.id, i); });
  // an empty frame's box goes down where the frame itself is
  S.layers.forEach((L, i) => { if (L.type === 'group' && L.p.frame && !firstKid.has(L.id)) firstKid.set(L.id, i); });
  const opened = new Set(), base = c.getTransform(), C = c;
  // a group with layer styles is drawn as one: its layers go down on a sheet of their own, and the styles work from
  // what they make together, a shadow under the lot and an outline round the outside of it
  const asOne = new Map(); S.layers.forEach((L, i) => { const G = groupOf(L); if (G && !asOne.has(G.id) && (Styles.on(G) || combineOf(G)) && visibleAt(G, t)) asOne.set(G.id, i); });
  const stack = [];
  S.layers.forEach((L, i) => {
    const FG = L.parent != null && groupOf(L);
    if (FG && asOne.get(FG.id) === i) { const sh = groupSheet(stack.length, c.canvas.width, c.canvas.height); sh.c.setTransform(base); stack.push({ G: FG, prev: c, sh, kids: 0 }); c = sh.c; }
    const G = L.parent != null ? groupOf(L) : L.type === 'group' && L.p.frame ? L : null;
    if (G?.p.frame && firstKid.get(G.id) === i && visibleAt(G, t)) {
      drawFrame(c, G, t); c.save(); opened.add(G.id);
      if (G.p.clip !== false) { frameBox(c, G, t); c.setTransform(base); c.clip(); }
    }
    // what a module draws over a group's own layers, inside its frame's clip and on its sheet (weave.js)
    if (L.type === 'group' && window.GROUP_DRAWN?.length && visibleAt(L, t)) for (const f of window.GROUP_DRAWN) f(c, L, t, base);
    if (L.type === 'group' && opened.has(L.id)) { opened.delete(L.id); c.restore(); }
    if (stack.length && stack[stack.length - 1].G === L) { const top = stack.pop(); c = top.prev; groupStyles(c, top.sh, L, t, base, top); }
    if (!visibleAt(L, t) || isMatte(i)) return;
    const top = stack[stack.length - 1], mode = top && top.G === FG && combineOf(FG);
    if (mode) {
      // a shape in a combined group: drawn on its own, then joined to, cut from, crossed with or set against the rest
      const ks = groupSheet(9, c.canvas.width, c.canvas.height); ks.c.setTransform(base); ks.c.save(); paintLayer(ks.c, L, t, i, FG); ks.c.restore();
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = top.kids ? COMBINE_OP[mode] : 'source-over'; c.drawImage(ks.cv, 0, 0); c.restore();
      if (!top.kids++) top.bottom = L; top.last = L;
      return;
    }
    c.save(); c.globalCompositeOperation = L.blend || 'source-over';
    paintLayer(c, L, t, i, L.parent != null && groupOf(L));
    c.restore();
  });
  // a group whose own row never came up (it can't, but a broken project shouldn't lose its layers)
  while (stack.length) { const top = stack.pop(); c = top.prev; groupStyles(c, top.sh, top.G, t, base, top); }
  c = C;
  for (const _ of opened) c.restore();
  c.restore(); c.setTransform(1, 0, 0, 1, 0, 0);
  } finally { if (nativePass) Native.endScene(); }
}
// one layer onto C at project time T, in its group's own time when the group keeps one
function oneLayer(c, L, t, i, TG) {
  if (timedGroup(TG)) {
    const tk = innerTime(TG, t), was = [INNER, OUTER]; INNER = TG.id; OUTER = t;
    try { if (finishes(L)) finishLayer(c, L, tk, i); else drawLayer(c, L, tk); } finally { [INNER, OUTER] = was; }
  } else if (finishes(L)) finishLayer(c, L, t, i); else drawLayer(c, L, t);
}
// ---------- motion blur ----------
// A layer with Motion blur on is drawn several times across the shutter, half a frame for 180°, and those averaged,
// as a camera sees a thing that moves while the shutter is open. How many times goes by how far it moves: one look
// for every couple of pixels, none when it holds still, so a still layer costs nothing.
let RFPS = 30;
const MB = { T: null };
function inTime(TG, t, f) { if (!timedGroup(TG)) return f(t); const was = [INNER, OUTER]; INNER = TG.id; OUTER = t; try { return f(innerTime(TG, t)); } finally { [INNER, OUTER] = was; } }
// where the layer's corners are on the canvas at T
function cornersAt(L, t, TG) {
  return inTime(TG, t, tk => {
    const { o, w, h } = bounds(L, tk), a = o.rotation * PI / 180, hx = w / 2 * o.scale * o.sx, hy = h / 2 * o.scale * o.sy, G = groupOf(L);
    const tg = G && INNER === G.id && OUTER != null ? OUTER : tk;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = o.x + u * hx * Math.cos(a) - v * hy * Math.sin(a), y = o.y + u * hx * Math.sin(a) + v * hy * Math.cos(a);
      return G ? toGroup(G, tg, x, y) : [x, y]; });
  });
}
function paintLayer(c, L, t, i, TG) {
  if (!L.p.mblur || ['adjust', 'camera', 'group', 'world'].includes(L.type)) return oneLayer(c, L, t, i, TG);
  const ang = Math.max(0, Math.min(720, +inTime(TG, t, tk => state(L, tk).mbAngle) || 0)), span = ang / 360 / RFPS;
  if (!(span > 0)) return oneLayer(c, L, t, i, TG);
  const M = c.getTransform(), k = Math.hypot(M.a, M.b), t0 = t - span / 2, t1 = t + span / 2;
  const A = cornersAt(L, t0, TG), B = cornersAt(L, t1, TG), C2 = cornersAt(L, t, TG);
  const moved = Math.max(...A.map((p, j) => Math.hypot(p[0] - B[j][0], p[1] - B[j][1]) + Math.hypot(p[0] - C2[j][0], p[1] - C2[j][1]) + Math.hypot(C2[j][0] - B[j][0], C2[j][1] - B[j][1]))) / 2 * k;
  const n = Math.max(1, Math.min(32, Math.ceil(moved / 2)));
  if (n < 2) return oneLayer(c, L, t, i, TG);
  const W = c.canvas.width, H = c.canvas.height;
  let rg = null; for (const tt of [t0, t, t1]) { const r = inTime(TG, tt, tk => pixelRegion(L, tk, state(L, tk), M, W, H)); if (!r) continue;
    rg = rg ? { x: Math.min(rg.x, r.x), y: Math.min(rg.y, r.y), w: Math.max(rg.x + rg.w, r.x + r.w) - Math.min(rg.x, r.x), h: Math.max(rg.y + rg.h, r.y + r.h) - Math.min(rg.y, r.y) } : r; }
  if (!rg) return;
  if (!MB.T) { const cv = document.createElement('canvas'); MB.T = { cv, c: cv.getContext('2d', { willReadFrequently: true }) }; }
  const T = MB.T; if (T.cv.width !== W || T.cv.height !== H) { T.cv.width = W; T.cv.height = H; }
  const acc = new Float32Array(rg.w * rg.h * 4);
  for (let j = 0; j < n; j++) {
    const tt = t0 + (t1 - t0) * (j + .5) / n, g = T.c;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.filter = 'none'; g.clearRect(rg.x, rg.y, rg.w, rg.h);
    g.save(); g.setTransform(M); oneLayer(g, L, tt, i, TG); g.restore();
    const d = g.getImageData(rg.x, rg.y, rg.w, rg.h).data;
    for (let q = 0; q < d.length; q += 4) { const a = d[q + 3]; if (!a) continue; acc[q] += d[q] * a; acc[q + 1] += d[q + 1] * a; acc[q + 2] += d[q + 2] * a; acc[q + 3] += a; }
  }
  const img = T.c.createImageData(rg.w, rg.h), o = img.data;
  for (let q = 0; q < o.length; q += 4) { const a = acc[q + 3]; if (!a) continue; o[q] = acc[q] / a; o[q + 1] = acc[q + 1] / a; o[q + 2] = acc[q + 2] / a; o[q + 3] = a / n; }
  T.c.setTransform(1, 0, 0, 1, 0, 0); T.c.putImageData(img, rg.x, rg.y);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(T.cv, rg.x, rg.y, rg.w, rg.h, rg.x, rg.y, rg.w, rg.h); c.restore();
}
// sheets for groups drawn as one, a level each
const GSHEETS = [];
function groupSheet(i, W, H) {
  let s = GSHEETS[i]; if (!s) { const cv = document.createElement('canvas'); s = GSHEETS[i] = { cv, c: cv.getContext('2d') }; }
  if (s.cv.width !== W || s.cv.height !== H) { s.cv.width = W; s.cv.height = H; }
  s.c.setTransform(1, 0, 0, 1, 0, 0); s.c.globalCompositeOperation = 'source-over'; s.c.globalAlpha = 1; s.c.filter = 'none'; s.c.clearRect(0, 0, W, H); return s;
}
// Combine shapes: a group's layers made into one shape, Union (all of them), Subtract (the bottom one with the rest
// cut out of it), Intersect (only where they all overlap) or Exclude (where an odd number of them are). The shape
// takes the fill of the top layer, or of the bottom one for Subtract; a picture at the bottom keeps its own pixels,
// so Subtract and Intersect cut it like a cookie cutter. Layer styles on the group go round the shape it makes.
const COMBINES = [['none', 'Off'], ['union', 'Union'], ['subtract', 'Subtract'], ['intersect', 'Intersect'], ['exclude', 'Exclude']];
const COMBINE_OP = { union: 'source-over', subtract: 'destination-out', intersect: 'destination-in', exclude: 'xor' };
const combineOf = G => G && !G.p.frame && COMBINE_OP[G.p.combine] ? G.p.combine : null;
const FILLED = new Set(['rect', 'ellipse', 'star', 'polygon', 'path', 'blob', 'text']);
// the combined shape painted in the fill of the layer it takes it from, in that layer's own place so a gradient holds
function combinedFill(sh, G, P, t, M) {
  if (!P || !FILLED.has(P.type)) return;
  const o = state(P, t), g = sh.c; if (P.type === 'path' && !o.pfill) return;
  g.save(); g.setTransform(M); groupTransform(g, G, t); g.translate(o.x, o.y); g.rotate(o.rotation * PI / 180); g.scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6);
  const { w, h } = bounds(P, t); g.globalCompositeOperation = 'source-in'; g.globalAlpha = 1; g.fillStyle = fillOf(g, o, Math.max(1, Math.abs(w)), Math.max(1, Math.abs(h)));
  g.fillRect(-1e5, -1e5, 2e5, 2e5); g.restore();
}
// the group's styles on what its layers made, then that laid down where the group is in the stack
function groupStyles(c, sh, G, t, M, top) {
  const W = sh.cv.width, H = sh.cv.height, o = state(G, t), k = Math.hypot(M.a, M.b), mode = combineOf(G);
  if (mode && top?.kids > 1) combinedFill(sh, G, mode === 'subtract' ? top.bottom : top.last, t, M);
  let rg = null;
  for (const K of S.layers) {
    if (K.parent !== G.id || !visibleAt(K, t)) continue;
    const tk = timedGroup(G) ? innerTime(G, t) : t, was = [INNER, OUTER]; if (timedGroup(G)) { INNER = G.id; OUTER = t; }
    let r; try { r = K.type === 'group' ? { x: 0, y: 0, w: W, h: H } : pixelRegion(K, tk, state(K, tk), M, W, H); } finally { [INNER, OUTER] = was; }
    if (!r) continue;
    rg = rg ? { x: Math.min(rg.x, r.x), y: Math.min(rg.y, r.y), w: Math.max(rg.x + rg.w, r.x + r.w) - Math.min(rg.x, r.x), h: Math.max(rg.y + rg.h, r.y + r.h) - Math.min(rg.y, r.y) } : r;
  }
  if (G.p.frame) rg = { x: 0, y: 0, w: W, h: H };
  if (rg) {
    const p = Math.ceil(Styles.pad(o) * k), x0 = Math.max(0, rg.x - p), y0 = Math.max(0, rg.y - p);
    rg = { x: x0, y: y0, w: Math.min(W, rg.x + rg.w + p) - x0, h: Math.min(H, rg.y + rg.h + p) - y0 };
    if (rg.w > 0 && rg.h > 0) Styles.apply(sh, o, k, rg, 4);
  }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = G.blend || 'source-over'; c.drawImage(sh.cv, 0, 0); c.restore();
}

// ---------- 16 mm film ----------
// The sheet A (what is under an adjustment layer) made to look shot on film. Every part moves with the frame number
// (24 a second), so the same frame always comes out the same, in the preview and in an export.
const FILM_SHEETS = {};
function filmSheet(name, W, H) {
  let s = FILM_SHEETS[name]; if (!s) { const cv = document.createElement('canvas'); s = FILM_SHEETS[name] = { cv, c: cv.getContext('2d', { willReadFrequently: true }) }; }
  if (s.cv.width !== W || s.cv.height !== H) { s.cv.width = W; s.cv.height = H; }
  s.c.setTransform(1, 0, 0, 1, 0, 0); s.c.filter = 'none'; s.c.globalCompositeOperation = 'source-over'; s.c.globalAlpha = 1; s.c.clearRect(0, 0, W, H); return s;
}
function filmLook(A, W, H, o, k, t) {
  const amt = Math.min(1, o.film / 100), a = A.c, frame = Math.floor(t * 24);
  const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  // the gate: the picture weaves a fraction of a pixel to a pixel or two, never quite still
  const weave = (+o.filmWeave || 0) * k * amt;
  if (weave > .05) {
    const B = filmSheet('weave', W, H); B.c.drawImage(A.cv, 0, 0);
    const dx = (hash(frame) - .5) * 2 * weave * .6, dy = (hash(frame + 99) - .5) * 2 * weave;
    a.clearRect(0, 0, W, H); a.fillStyle = '#000'; a.fillRect(0, 0, W, H); a.drawImage(B.cv, dx, dy);
  }
  // halation: the brightest parts bleed red-orange into what is round them, as light does through the film's back
  const halo = Math.min(1, (+o.filmHalo || 0) / 100) * amt;
  if (halo > .01) {
    const sW = Math.max(1, Math.round(W / 4)), sH = Math.max(1, Math.round(H / 4)), B = filmSheet('halo', sW, sH);
    B.c.filter = 'brightness(1.6) contrast(3) saturate(0)'; B.c.drawImage(A.cv, 0, 0, sW, sH); B.c.filter = 'none';
    const img = B.c.getImageData(0, 0, sW, sH), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, d[i] - 150) / 105; d[i] = 255 * v; d[i + 1] = 95 * v; d[i + 2] = 40 * v; d[i + 3] = 255; }
    B.c.putImageData(img, 0, 0);
    const C = filmSheet('haloblur', W, H); C.c.filter = `blur(${Math.max(2, 9 * k)}px)`; C.c.drawImage(B.cv, 0, 0, W, H); C.c.filter = 'none';
    a.save(); a.globalCompositeOperation = 'screen'; a.globalAlpha = halo; a.drawImage(C.cv, 0, 0); a.restore();
  }
  // the stock: lifted blacks and softer whites, warm highlights and teal shadows, a slow flicker, and grain
  const fade = Math.min(1, (+o.filmFade || 0) / 100) * amt, grain = Math.min(1.5, (+o.filmGrain || 0) / 100) * amt;
  const flicker = 1 + (hash(frame * 3.1) - .5) * .035 * amt;
  const img = a.getImageData(0, 0, W, H), d = img.data;
  const lift = 26 * fade, top = 255 - 18 * fade, span = (top - lift) / 255, g = 22 * grain;
  // grain clumps: one random value per 2 x 2 at full size, so it reads as grain, not single-pixel noise
  let seed = (frame * 2654435761) >>> 0; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const gw = Math.ceil(W / 2), gh = Math.ceil(H / 2), field = new Float32Array(gw * gh);
  for (let i = 0; i < field.length; i++) field[i] = (rnd() + rnd() + rnd() - 1.5) * 1.15;
  for (let y = 0, i = 0; y < H; y++) {
    const row = (y >> 1) * gw;
    for (let x = 0; x < W; x++, i += 4) {
      let r = d[i], gg = d[i + 1], b = d[i + 2];
      const l = (r * .3 + gg * .59 + b * .11) / 255;
      // split tone: teal into the shadows, a warm cast into the highlights
      const sh = (1 - l) * (1 - l) * fade, hi = l * l * fade;
      r += -10 * sh + 12 * hi; gg += 4 * sh + 5 * hi; b += 10 * sh - 10 * hi;
      // a little less saturated, as a scan of an older stock is
      const m = (r + gg + b) / 3; r = m + (r - m) * (1 - .18 * fade); gg = m + (gg - m) * (1 - .18 * fade); b = m + (b - m) * (1 - .18 * fade);
      // grain: strongest in the mid-tones, as on film
      const n = field[row + (x >> 1)] * g * (.45 + 2.2 * l * (1 - l));
      d[i] = (lift + (r * flicker) * span) + n; d[i + 1] = (lift + (gg * flicker) * span) + n; d[i + 2] = (lift + (b * flicker) * span) + n;
    }
  }
  a.putImageData(img, 0, 0);
}

// ---------- finishing: masks, mattes, keying, grading ----------
// A layer that is masked, matted, keyed or graded is drawn on a sheet of its own first, its pixels worked on there,
// then laid on the scene with its blend mode. Anything else is drawn straight onto the scene, as before.
const TRACK_MATTES = [['none', 'None'], ['alpha', 'Alpha: the layer above'], ['alphainv', 'Alpha inverted'], ['luma', 'Luma: the layer above'], ['lumainv', 'Luma inverted']];
const MASK_KINDS = [['none', 'None'], ['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['pen', 'Pen (draw its points)']];
// the layer above one with a track matte is its matte: it shapes that layer, and is not drawn itself
const isMatte = i => { const B = S.layers[i - 1]; return !!B && (B.p.matte || 'none') !== 'none'; };
const keyedAny = (L, ks) => ks.some(k => L.keys[k]?.length);
const maskOn = L => L.p.mask === 'rect' || L.p.mask === 'ellipse' || (L.p.mask === 'pen' && (L.p.mpts?.length || 0) >= 3);
function finishes(L) {
  const p = L.p;
  return L.type === 'adjust' || maskOn(L) || !!L.pmask?.paint?.length || (p.matte || 'none') !== 'none' || p.chroma || (p.lumaKey && p.lumaKey !== 'none') || +p.lensBend || !!L.keys.lensBend?.length || +p.rays > 0 || !!L.keys.rays?.length || +p.zblur > 0 || +p.mosaic > 0 || !!L.keys.mosaic?.length || !!L.keys.zblur?.length || +p.smear > 0 || !!L.keys.smear?.length || +p.flute > 0 || !!L.keys.flute?.length || !!(p.lut && S.luts?.[p.lut]) || (typeof Displace !== 'undefined' && Displace.wants(L))
    || (L.type !== 'group' && Styles.on(L)) || Grade.graded(p, p.curves) || +p.vig > 0 || keyedAny(L, [...Grade.GRADE, ...Grade.WHEELS, ...Grade.TONE, 'qShift', 'qSat', 'qLum', 'keep', 'vig']) || Photo.needs(L)
    || (window.FINISH_WANTS || []).some(f => f(L)) || (typeof Sharpen !== 'undefined' && Sharpen.wants(L)) || (typeof SelColour !== 'undefined' && SelColour.wants(L)) || (typeof Deflicker !== 'undefined' && Deflicker.on(L)) || (typeof Fringe !== 'undefined' && Fringe.wants(L)) || (typeof FocusBlur !== 'undefined' && FocusBlur.wants(L)) || (typeof Relight !== 'undefined' && Relight.wants(L)) || (typeof Halftone !== 'undefined' && Halftone.wants(L)) || (typeof Kaleido !== 'undefined' && Kaleido.wants(L)) || (typeof SkinSmooth !== 'undefined' && SkinSmooth.wants(L)) || (typeof Retro !== 'undefined' && Retro.wants(L)) || (typeof Dither !== 'undefined' && Dither.wants(L)) || (typeof LensBlur !== 'undefined' && LensBlur.wants(L)) || (typeof BlendIf !== 'undefined' && BlendIf.wants(L)) || (typeof ChanMix !== 'undefined' && ChanMix.wants(L)) || (typeof HueCurves !== 'undefined' && HueCurves.wants(L)) || (typeof PixelSort !== 'undefined' && PixelSort.wants(L));
}
// scratch sheets the size of the canvas being drawn, reused frame to frame
const SHEETS = [];
function sheet(i, W, H) {
  let s = SHEETS[i]; if (!s) { const cv = document.createElement('canvas'); s = SHEETS[i] = { cv, c: cv.getContext('2d', { willReadFrequently: true }) }; }
  if (s.cv.width !== W || s.cv.height !== H) { s.cv.width = W; s.cv.height = H; }
  s.c.setTransform(1, 0, 0, 1, 0, 0); s.c.globalCompositeOperation = 'source-over'; s.c.globalAlpha = 1; s.c.filter = 'none';
  s.c.shadowColor = 'transparent'; s.c.clearRect(0, 0, W, H); return s;
}
const toLayer = (c, o) => { c.translate(o.x, o.y); c.rotate(o.rotation * PI / 180); c.scale(o.scale * o.sx || 1e-6, o.scale * o.sy || 1e-6); };
// Mosaic: what the layer shows (or, on an adjustment layer, what is under it) as square blocks SIZE device pixels
// across, each the average of what it covers, as to hide a face or a number plate; the blocks line up with the
// canvas's corner, so the preview and an export at any size match
// A lens's bend, added or taken away: each pixel read from nearer the middle or further out, by how far from the middle
// it is (the usual one-term lens model, across the layer's box BOX). Positive bulges the middle out like a fisheye;
// negative pulls it in, taking out the bend a wide or action camera puts in. Fill the frame zooms just enough that no
// corner is left empty. Out on RG of the layer's own drawing in context A.
function lensBend(a, rg, o, box) {
  const kk = Math.max(-100, Math.min(100, +o.lensBend || 0)) / 100 * .6; if (!kk) return;
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, R = Math.hypot(box.w, box.h) / 2 || 1;
  // a bulge reads its corners from beyond the picture, so it is drawn a little smaller to fill
  const zoom = o.lensFill === false || kk < 0 ? 1 : 1 / (1 + kk);
  const src = a.getImageData(rg.x, rg.y, rg.w, rg.h), S0 = src.data, out = a.createImageData(rg.w, rg.h), D = out.data, w = rg.w, h = rg.h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (rg.x + x + .5 - cx) / R, dy = (rg.y + y + .5 - cy) / R, r2 = dx * dx + dy * dy, f = zoom * (1 + kk * r2 * zoom * zoom);
    const sx = cx + dx * f * R - rg.x - .5, sy = cy + dy * f * R - rg.y - .5;
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, j = (y * w + x) * 4;
    if (x0 < -1 || y0 < -1 || x0 >= w || y0 >= h) continue;
    for (let c = 0; c < 4; c++) {
      const g = (xx, yy) => xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : S0[(yy * w + xx) * 4 + c];
      const top = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * fx, bot = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * fx;
      D[j + c] = top + (bot - top) * fy;
    }
  }
  a.putImageData(out, rg.x, rg.y);
}
function mosaic(A, rg, size, M) {
  const s = Math.max(2, Math.round(size)), W = A.cv.width, H = A.cv.height, ox = Math.round(M.e) % s, oy = Math.round(M.f) % s;
  const x0 = Math.max(0, Math.floor((rg.x - ox) / s) * s + ox), y0 = Math.max(0, Math.floor((rg.y - oy) / s) * s + oy);
  const x1 = Math.min(W, Math.ceil((rg.x + rg.w - ox) / s) * s + ox), y1 = Math.min(H, Math.ceil((rg.y + rg.h - oy) / s) * s + oy), w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return;
  const im = A.c.getImageData(x0, y0, w, h), d = im.data;
  // the first block in each row and column may be cut by the region's edge: it starts where the canvas's grid does
  const fx = (s - (x0 - ox) % s) % s || s, fy = (s - (y0 - oy) % s) % s || s;
  for (let by = 0; by < h; by = by ? by + s : fy) {
    const ey = Math.min(h, by ? by + s : fy);
    for (let bx = 0; bx < w; bx = bx ? bx + s : fx) {
      const ex = Math.min(w, bx ? bx + s : fx); let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = by; y < ey; y++) for (let x = bx, i = (y * w + x) * 4; x < ex; x++, i += 4) { const al = d[i + 3]; r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al; n++; }
      if (!a) continue;
      const R = r / a, G = g / a, B = b / a, Al = a / n;
      for (let y = by; y < ey; y++) for (let x = bx, i = (y * w + x) * 4; x < ex; x++, i += 4) { d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = Al; }
    }
  }
  A.c.putImageData(im, x0, y0);
}
// the mask's outline, in the layer's own frame: a pen mask's points are around Mask X and Y, so moving those moves it
function maskPath(c, L, o) {
  c.beginPath();
  const w = Math.abs(o.mw), h = Math.abs(o.mh);
  if (o.mask === 'rect') c.roundRect(o.mx - w / 2, o.my - h / 2, w, h, Math.max(0, Math.min(+o.mround || 0, w / 2, h / 2)));
  else if (o.mask === 'ellipse') c.ellipse(o.mx, o.my, w / 2, h / 2, 0, 0, PI * 2);
  else (L.p.mpts || []).forEach(([x, y], i) => i ? c.lineTo(o.mx + x, o.my + y) : c.moveTo(o.mx + x, o.my + y));
  c.closePath();
}
// where on the canvas (in its pixels) the layer can have drawn anything: its box with room for blur and shadow;
// the whole canvas while a transition might have pushed it further
function pixelRegion(L, t, o, M, W, H) {
  if (transitionAt(L, t) || o.zblur > 0 || o.rays > 0 || o.echo >= 1 || o.rep >= 2 || Photo.wide === L.id || L.type === 'particles' || o.cpin && typeof CornerPin !== 'undefined' && CornerPin.on(L, o) || typeof Warp !== 'undefined' && Warp.on(L, o) || +o.lensBend || typeof Displace !== 'undefined' && Displace.on(L, o)) return { x: 0, y: 0, w: W, h: H };
  let b = box(L, t), gk = 1; const G = groupOf(L);
  // a layer in a group shows where the group's move, turn and size put it
  if (G && !hull3d(L, t)) { const tg = INNER === G.id && OUTER != null ? OUTER : t, g = groupScale(G, tg);
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => toGroup(G, tg, b.x + u * b.ex, b.y + v * b.ey)), xs = cs.map(q => q[0]), ys = cs.map(q => q[1]);
    const l = Math.min(...xs), r = Math.max(...xs), tp = Math.min(...ys), bt = Math.max(...ys);
    b = { x: (l + r) / 2, y: (tp + bt) / 2, ex: (r - l) / 2, ey: (bt - tp) / 2 }; gk = Math.max(Math.abs(g.kx), Math.abs(g.ky), 1e-6); }
  const k = Math.hypot(M.a, M.b), pad = gk * (Styles.pad(o) + (L.type === 'text' ? Letters.pad(o) : 0) + o.blur * 3 + (+o.lbRad || 0) + o.shadow * 2 + o.rgb + 4 + (+o.smear || 0) + (o.flute > 0 ? +o.flute + (+o.fluteStreak || 0) : 0)) * k;
  const x0 = Math.max(0, Math.floor((b.x - b.ex) * k + M.e - pad)), y0 = Math.max(0, Math.floor((b.y - b.ey) * k + M.f - pad));
  const x1 = Math.min(W, Math.ceil((b.x + b.ex) * k + M.e + pad)), y1 = Math.min(H, Math.ceil((b.y + b.ey) * k + M.f + pad));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
// depth: a matte that is itself finished is drawn with sheets of its own, a level down
function finishLayer(c, L, t, i, depth = 0) {
  let o = state(L, t); const W = c.canvas.width, H = c.canvas.height, M = c.getTransform(), k = Math.hypot(M.a, M.b);
  const A = sheet(depth * 2, W, H), a = A.c;
  if (L.type === 'adjust') {
    // what is under it, adjusted, cut to its box
    if (o.opacity <= 0) return;
    a.filter = filterOf(o, k) || 'none'; a.drawImage(c.canvas, 0, 0); a.filter = 'none';
    if (o.zblur > 0) zoomBlur(A, W, H, M.a * o.x + M.c * o.y + M.e, M.b * o.x + M.d * o.y + M.f, o.zblur);
    a.setTransform(M); a.globalCompositeOperation = 'destination-in'; toLayer(a, o); a.fillStyle = '#000'; a.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
    a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over';
  } else {
    a.setTransform(M); drawLayer(a, L, t); a.setTransform(1, 0, 0, 1, 0, 0);
    if (o.zblur > 0) zoomBlur(A, W, H, M.a * o.x + M.c * o.y + M.e, M.b * o.x + M.d * o.y + M.f, o.zblur);
    if (o.rays > 0) { const b = box(L, t), fx = o.x + (+o.raysX || 0) / 100 * b.ex, fy = o.y + (+o.raysY || 0) / 100 * b.ey; lightRays(A, W, H, M.a * fx + M.c * fy + M.e, M.b * fx + M.d * fy + M.f, o); }
  }
  const rg = L.type === 'adjust' ? { x: 0, y: 0, w: W, h: H } : pixelRegion(L, t, o, M, W, H);
  if (!rg) return;
  if (+o.lensBend) lensBend(a, rg, o, L.type === 'adjust' ? rg : pixelRegion(L, t, { ...o, lensBend: 0 }, M, W, H) || rg);
  // red and blue fringes put in or taken out (fringe.js)
  // (a world filmed all round has no lens to fringe it, pano.js, and one in 3D has its fringe in each eye, stereo.js)
  if (typeof Fringe !== 'undefined' && (+o.fringe || +o.caR || +o.caB) && !(L.type === 'world' && ((typeof Pano !== 'undefined' && Pano.on(o)) || (typeof Stereo !== 'undefined' && Stereo.on(o))))) Fringe.apply(a, rg, o, L.type === 'adjust' ? rg : pixelRegion(L, t, { ...o, lensBend: 0 }, M, W, H) || rg, k);
  // each colour made again from a mix of red, green and blue (chanmix.js)
  if (typeof ChanMix !== 'undefined' && ChanMix.on(o)) ChanMix.apply(a, rg, o);
  // a range of colours moved by its inks, and a coloured glass over it all (selcolour.js)
  if (typeof SelColour !== 'undefined' && SelColour.on(o)) SelColour.apply(a, rg, o);
  // colour by colour: one hue turned, made richer or greyer, lighter or darker (huecurves.js)
  if (typeof HueCurves !== 'undefined' && HueCurves.on(o)) HueCurves.apply(a, rg, o);
  // out of focus the way a lens is, points of light opening into round or six-sided balls (lensblur.js)
  if (typeof LensBlur !== 'undefined' && LensBlur.on(o)) LensBlur.apply(A, rg, o, k);
  // sharp in one place, blurred away from it (focusblur.js), about the layer's own box on this sheet
  if (typeof FocusBlur !== 'undefined' && FocusBlur.on(o)) { const cb = canvasBox(L, t), x0 = M.a * (cb.x - cb.ex) + M.e, y0 = M.d * (cb.y - cb.ey) + M.f;
    FocusBlur.apply(A, rg, o, { x: x0, y: y0, w: 2 * cb.ex * M.a, h: 2 * cb.ey * M.d }, k); }
  // skin evened out, its edges and fine grain kept (skinsmooth.js)
  if (typeof SkinSmooth !== 'undefined' && SkinSmooth.on(o)) SkinSmooth.apply(A, rg, o, k);
  // folded into mirrored wedges round a middle in the layer's box (kaleido.js), before it is relit or printed
  if (typeof Kaleido !== 'undefined' && Kaleido.on(o)) { const cb = canvasBox(L, t), x0 = M.a * (cb.x - cb.ex) + M.e, y0 = M.d * (cb.y - cb.ey) + M.f;
    Kaleido.apply(A, rg, o, { x: x0, y: y0, w: 2 * cb.ex * M.a, h: 2 * cb.ey * M.d }); }
  // a light added after the shot (relight.js), placed in the layer's own box
  if (typeof Relight !== 'undefined' && Relight.on(o)) { const cb = canvasBox(L, t), x0 = M.a * (cb.x - cb.ex) + M.e, y0 = M.d * (cb.y - cb.ey) + M.f;
    Relight.apply(A, rg, o, { x: x0, y: y0, w: 2 * cb.ex * M.a, h: 2 * cb.ey * M.d }, k); }
  // streaks sorted by brightness, the glitch look (pixelsort.js)
  if (typeof PixelSort !== 'undefined' && PixelSort.on(o)) PixelSort.apply(a, rg, o, k);
  // printed in dots or lines (halftone.js), the screen fixed to the layer's own box
  if (typeof Halftone !== 'undefined' && Halftone.on(o)) { const cb = canvasBox(L, t), x0 = M.a * (cb.x - cb.ex) + M.e, y0 = M.d * (cb.y - cb.ey) + M.f;
    Halftone.apply(A, rg, o, { x: x0, y: y0, w: 2 * cb.ex * M.a, h: 2 * cb.ey * M.d }, k); }
  // shown as an old tape or tube shows it (retro.js), over the layer's own box
  if (typeof Retro !== 'undefined' && Retro.on(o)) { const cb = canvasBox(L, t), x0 = M.a * (cb.x - cb.ex) + M.e, y0 = M.d * (cb.y - cb.ey) + M.f;
    Retro.apply(A, rg, o, { x: x0, y: y0, w: 2 * cb.ex * M.a, h: 2 * cb.ey * M.d }, k, t); }
  // in a few colours, the shades made of dots (dither.js), the dots fixed to the layer's own box
  if (typeof Dither !== 'undefined' && Dither.on(o)) { const cb = canvasBox(L, t), x0 = M.a * (cb.x - cb.ex) + M.e, y0 = M.d * (cb.y - cb.ey) + M.f;
    Dither.apply(A, rg, o, { x: x0, y: y0, w: 2 * cb.ex * M.a, h: 2 * cb.ey * M.d }, k); }
  // a module's own look over the layer, fixed to its box on this sheet (window.BOX_FIXES: {on(o), apply(A, rg, o, box, k, L, t, c)},
  // c the canvas the layer goes onto, holding what is under it)
  const boxFx = (window.BOX_FIXES || []).filter(f => f.on(o));
  if (boxFx.length) { const cb = canvasBox(L, t), box = { x: M.a * (cb.x - cb.ex) + M.e, y: M.d * (cb.y - cb.ey) + M.f, w: 2 * cb.ex * M.a, h: 2 * cb.ey * M.d }; for (const f of boxFx) f.apply(A, rg, o, box, k, L, t, c); }
  // pushed about by another layer (displace.js)
  if (typeof Displace !== 'undefined' && Displace.on(L, o)) Displace.apply(A, L, o, t, M, W, H);
  if (o.mosaic >= 1) mosaic(A, rg, o.mosaic * k, M);
  // a flickering clip evened out (deflicker.js): this frame's share goes into Exposure
  if (typeof Deflicker !== 'undefined' && L.type === 'video' && +o.dflk > 0) o = Deflicker.adjust(L, o, t);
  const lut = o.lut && S.luts?.[o.lut];
  // the grade, then developing and local adjustments, then the LUT, which is the last word on colour
  const photo = Photo.active(L, o);
  const luma = (o.lumaKey || 'none') !== 'none' && PROPS[L.type].includes('lumaKey');
  if (o.chroma && PROPS[L.type].includes('chroma') || luma || Grade.graded(o, L.p.curves) || lut || photo) {
    const img = a.getImageData(rg.x, rg.y, rg.w, rg.h);
    Grade.apply(img.data, { ...o, chroma: PROPS[L.type].includes('chroma') && o.chroma, lumaKey: luma ? o.lumaKey : 'none' }, L.p.curves, photo ? null : lut);
    if (photo) { Photo.finish(img, rg, o, L, M, L.type === 'image' ? imageFor(L.p.asset) : L.type === 'video' ? videoFrame(L, t) : null);
      if (lut) Grade.apply(img.data, { lutMix: o.lutMix }, null, lut); }
    a.putImageData(img, rg.x, rg.y);
  }
  // crisper edges after the colour work (sharpen.js)
  if (typeof Sharpen !== 'undefined' && Sharpen.on(o)) Sharpen.apply(A, rg, o, k);
  if (o.flute > 0) {
    const img = a.getImageData(rg.x, rg.y, rg.w, rg.h);
    flutedGlass(img, o, k, rg);
    a.putImageData(img, rg.x, rg.y);
  }
  if (o.film > 0 && L.type === 'adjust') filmLook(A, W, H, o, k, t);
  if (o.smear > 0) {
    const img = a.getImageData(rg.x, rg.y, rg.w, rg.h);
    pixelSmear(img, o.smear * k, +o.smearDir || 0, +o.smearAt || 55, Math.floor(t * 12) + 1);
    a.putImageData(img, rg.x, rg.y);
  }
  // a vignette darkens the layer's own box towards its edges
  if (o.vig > 0) {
    a.setTransform(M); toLayer(a, o); a.globalCompositeOperation = 'source-atop';
    // an oval the box's shape: clear inside Size, darkest at the corners
    const { w, h } = bounds(L, t), r0 = Math.SQRT2 * Math.max(0, Math.min(.98, o.vigSize / 100));
    const g = a.createRadialGradient(0, 0, r0, 0, 0, Math.SQRT2); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${Math.min(1, o.vig / 100)})`);
    a.scale(Math.max(1, w) / 2, Math.max(1, h) / 2); a.fillStyle = g; a.fillRect(-1, -1, 2, 2);
    a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over';
  }
  // shown only where it, and what is under it, are bright or dark enough (blendif.js)
  if (typeof BlendIf !== 'undefined' && BlendIf.on(o)) BlendIf.apply(a, c, rg, o);
  // a module's own work on the finished sheet, with what is under it (window.SHEET_FIXES: each changes A's part RG in place)
  for (const f of window.SHEET_FIXES || []) f(a, c, rg, o, L, k);
  if (maskOn(L)) {
    const B = sheet(depth * 2 + 1, W, H), b = B.c;
    b.setTransform(M); toLayer(b, o);
    const f = Math.max(0, +o.feather || 0) * k * Math.abs(o.scale) * Math.sqrt(Math.abs(o.sx * o.sy) || 1);
    if (f > .3) b.filter = `blur(${f / 2}px)`;
    b.fillStyle = '#000'; maskPath(b, L, o); b.fill();
    a.globalCompositeOperation = o.minv ? 'destination-out' : 'destination-in'; a.drawImage(B.cv, 0, 0); a.globalCompositeOperation = 'source-over';
  }
  // a painted mask: its own picture over the layer's box, its brightness how much of the layer shows
  const pm = L.pmask?.paint?.length && typeof Pixels !== 'undefined' ? Pixels.maskAlpha(L) : null;
  if (pm) {
    const B = sheet(depth * 2 + 1, W, H), b = B.c, bb = bounds(L, t);
    b.setTransform(M); toLayer(b, o); b.drawImage(pm, -bb.w / 2, -bb.h / 2, bb.w, bb.h); b.setTransform(1, 0, 0, 1, 0, 0);
    a.globalCompositeOperation = 'destination-in'; a.drawImage(B.cv, 0, 0); a.globalCompositeOperation = 'source-over';
  }
  const kind = L.p.matte || 'none', Mt = S.layers[i + 1];
  if (kind !== 'none' && L.type !== 'adjust') {
    const B = sheet(depth * 2 + 1, W, H), b = B.c;
    if (Mt && visibleAt(Mt, t)) {
      b.setTransform(M); if (finishes(Mt)) finishLayer(b, Mt, t, i + 1, depth + 1); else drawLayer(b, Mt, t); b.setTransform(1, 0, 0, 1, 0, 0);
      // luma: how bright the matte is, not how solid, decides what shows
      if (kind.startsWith('luma')) { const img = b.getImageData(rg.x, rg.y, rg.w, rg.h), d = img.data;
        for (let j = 0; j < d.length; j += 4) d[j + 3] = (.2126 * d[j] + .7152 * d[j + 1] + .0722 * d[j + 2]) * d[j + 3] / 255;
        b.putImageData(img, rg.x, rg.y); }
    }
    a.globalCompositeOperation = kind.endsWith('inv') ? 'destination-out' : 'destination-in'; a.drawImage(B.cv, 0, 0); a.globalCompositeOperation = 'source-over';
  }
  if (L.type !== 'adjust') Styles.apply(A, o, k, rg, depth);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); if (L.type === 'adjust') c.globalAlpha = Math.min(1, o.opacity); c.drawImage(A.cv, 0, 0); c.restore();
}
// where a 3D layer that is turned, pushed back or seen by a moved camera lands on the canvas, as an outline; null
// for any other layer, which is a box turned in the plane like before
function hull3d(L, t) {
  if (!R3D.is3d(L) || !R3D.available) return null;
  const o = state(L, t); if (R3D.isFlat(L, o, t)) return null;
  const h = R3D.hull(L, t); return h.length >= 3 ? h : null;
}
function outline3d(c, hull) { c.beginPath(); hull.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.stroke(); }
// a camera, where it looks: a target
function cameraMark(c, L, k) {
  const o = state(L, time), r = 14 * k;
  c.save(); c.strokeStyle = '#4c8dff'; c.lineWidth = 1.5 * k; c.beginPath(); c.arc(o.x, o.y, r, 0, PI * 2);
  c.moveTo(o.x - r * 1.8, o.y); c.lineTo(o.x + r * 1.8, o.y); c.moveTo(o.x, o.y - r * 1.8); c.lineTo(o.x, o.y + r * 1.8); c.stroke(); c.restore();
}
R3D.changed = () => { if (!exporting) render(); };
Cutout.onReady = () => { if (!exporting) render(); };
Cutout.onStatus = msg => status(msg);
R3D.placeholder = placeholder3d;
let guidesOn = false, snapGuides = null;
const gridLines = axis => typeof LayoutGrid !== 'undefined' ? LayoutGrid.lines(axis) : [];
// axis-aligned box of a layer as drawn (scale, stretch and rotation included): centre and half extents
function box(L, t) {
  const hull = hull3d(L, t);
  if (hull) { const xs = hull.map(p => p[0]), ys = hull.map(p => p[1]), l = Math.min(...xs), r = Math.max(...xs), tp = Math.min(...ys), b = Math.max(...ys);
    return { x: (l + r) / 2, y: (tp + b) / 2, ex: (r - l) / 2, ey: (b - tp) / 2 }; }
  const { o, w, h } = bounds(L, t), bw = w * Math.abs(o.scale * o.sx) / 2, bh = h * Math.abs(o.scale * o.sy) / 2, r = o.rotation * PI / 180;
  return { x: o.x, y: o.y, ex: Math.abs(Math.cos(r)) * bw + Math.abs(Math.sin(r)) * bh, ey: Math.abs(Math.sin(r)) * bw + Math.abs(Math.cos(r)) * bh };
}
function render(showUI = true) {
  if (cv.width !== S.w || cv.height !== S.h) { cv.width = S.w; cv.height = S.h; }
  soloNow = soloView(); try { renderScene(ctx, time); } finally { soloNow = null; }
  // a module's way of looking at the picture itself, before any marks go over it (window.VIEW_AIDS: each is given the
  // editor's canvas with the frame on it, and may change what it shows)
  if (showUI) for (const f of window.VIEW_AIDS || []) { try { f(ctx); } catch (e) { console.warn('view aid', e); } }
  const pill = document.getElementById('solopill'); if (pill) { const n = S.layers.filter(L => L.solo).length + tracks().filter(T => T.solo).length; pill.hidden = !n; pill.textContent = n ? `Solo ${n}` : ''; }
  const L = cur(), k = S.w / cv.getBoundingClientRect().width || 1;
  if (showUI && guidesOn) {
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = k; ctx.setLineDash([6 * k, 6 * k]);
    for (const f of [.05, .1]) ctx.strokeRect(S.w * f, S.h * f, S.w * (1 - 2 * f), S.h * (1 - 2 * f));
    ctx.setLineDash([]); ctx.beginPath(); const cx = S.w / 2, cy = S.h / 2, a = 14 * k;
    ctx.moveTo(cx - a, cy); ctx.lineTo(cx + a, cy); ctx.moveTo(cx, cy - a); ctx.lineTo(cx, cy + a); ctx.stroke(); ctx.restore();
  }
  const SL = selLayers();
  if (showUI && SL.length > 1) {
    ctx.save(); ctx.strokeStyle = '#4c8dff'; ctx.lineWidth = k;
    for (const M of SL) { if (!visibleAt(M, time)) continue; const hm = hull3d(M, time); if (hm) { outline3d(ctx, hm); continue; }
      if (M.type === 'camera') { cameraMark(ctx, M, k); continue; } const { o, w, h } = bounds(M, time);
      ctx.save(); if (groupOf(M)) groupTransform(ctx, groupOf(M), time); ctx.translate(o.x, o.y); ctx.rotate(o.rotation * PI / 180);
      const bw = w * Math.abs(o.scale * o.sx), bh = h * Math.abs(o.scale * o.sy); ctx.strokeRect(-bw / 2, -bh / 2, bw, bh); ctx.restore(); }
    const vis = SL.filter(M => visibleAt(M, time));
    if (vis.length) { const u = unionBox(vis); ctx.setLineDash([5 * k, 4 * k]); ctx.strokeRect(u.x - u.ex - 4 * k, u.y - u.ey - 4 * k, u.ex * 2 + 8 * k, u.ey * 2 + 8 * k); }
    ctx.restore();
  }
  const hl = showUI && SL.length === 1 && L && visibleAt(L, time) ? hull3d(L, time) : null;
  if (hl) { ctx.save(); ctx.strokeStyle = '#4c8dff'; ctx.lineWidth = k; outline3d(ctx, hl); ctx.restore(); }
  else if (showUI && SL.length === 1 && L && L.type === 'camera' && visibleAt(L, time)) cameraMark(ctx, L, k);
  // a picture being cropped, healed or brushed shows that tool's own marks, not its box
  else if (showUI && SL.length === 1 && L && visibleAt(L, time) && !(typeof PhotoTools !== 'undefined' && PhotoTools.tool?.id === L.id) && !(typeof BlobEdit !== 'undefined' && BlobEdit.editing === L.id)) {
    const { o, w, h } = bounds(L, time);
    const sx = o.scale * o.sx, sy = o.scale * o.sy;
    ctx.save(); if (groupOf(L)) groupTransform(ctx, groupOf(L), time); ctx.translate(o.x, o.y); ctx.rotate(o.rotation * PI / 180);
    const bw = w * Math.abs(sx), bh = h * Math.abs(sy);
    ctx.strokeStyle = '#4c8dff'; ctx.lineWidth = 1 * k; ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
    if (L.type !== 'text' && !(L.fix?.w && L.fix?.h)) { const s = 7 * k; ctx.fillStyle = '#fff'; ctx.lineWidth = 1 * k;
      for (const [hx, hy] of HANDLES) { ctx.fillRect(hx * bw / 2 - s / 2, hy * bh / 2 - s / 2, s, s); ctx.strokeRect(hx * bw / 2 - s / 2, hy * bh / 2 - s / 2, s, s); } }
    // a figure's joints, to drag into a pose
    if (L.type === 'figure' && posable(L)) { const J = Figure.joints(o);
      for (const [pt] of Figure.HANDLES) { const [x, y] = J[pt]; ctx.beginPath(); ctx.arc(x * sx, y * sy, 6 * k, 0, PI * 2);
        ctx.fillStyle = pt.startsWith('hand') || pt.startsWith('foot') || pt === 'head' ? '#4c8dff' : '#fff'; ctx.fill(); ctx.lineWidth = 1.5 * k; ctx.strokeStyle = '#4c8dff'; ctx.stroke(); } }
    ctx.restore();
    maskOverlay(ctx, L, k);
  }
  if (showUI && snapGuides) {
    ctx.save(); ctx.strokeStyle = '#ff2d2d'; ctx.lineWidth = Math.max(1, k);
    ctx.beginPath();
    for (const x of snapGuides.x) { ctx.moveTo(x, 0); ctx.lineTo(x, S.h); }
    for (const y of snapGuides.y) { ctx.moveTo(0, y); ctx.lineTo(S.w, y); }
    ctx.stroke(); ctx.restore();
  }
  const D = dropTarget && S.layers.find(l => l.id === dropTarget);
  if (showUI && D) {
    const { o, w, h } = bounds(D, time);
    ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.rotation * PI / 180);
    const bw = w * Math.abs(o.scale * o.sx) + 12 * k, bh = h * Math.abs(o.scale * o.sy) + 12 * k;
    ctx.fillStyle = 'rgba(76,141,255,.12)'; ctx.strokeStyle = '#4c8dff'; ctx.lineWidth = 1.5 * k;
    ctx.beginPath(); ctx.rect(-bw / 2, -bh / 2, bw, bh); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  // a module's own marks over the picture (window.UI_MARKS: each draws on the editor's canvas at its scale k)
  if (showUI) for (const f of window.UI_MARKS || []) f(ctx, k);
}
const cur = () => S.layers.find(l => l.id === sel);
// Multi-selection. `sel` is the primary layer (the one the Design panel edits); `multi` holds every selected id while
// two or more are selected. Code that sets `sel` to a layer outside `multi` simply gets a single selection again.
let multi = new Set();
function selLayers() {
  if (sel != null && multi.size > 1 && multi.has(sel)) { const ls = S.layers.filter(l => multi.has(l.id)); if (ls.length > 1) return ls; }
  multi.clear(); const L = cur(); return L ? [L] : [];
}
const selIds = () => new Set(selLayers().map(l => l.id));
function setSelection(ids, primary) {
  ids = [...new Set(ids)].filter(id => S.layers.some(l => l.id === id));
  multi = new Set(ids.length > 1 ? ids : []);
  sel = ids.length ? (ids.includes(primary) ? primary : ids.at(-1)) : null; selKey = null; selKeys = [];
}
// the axis-aligned box around several layers: centre and half extents, like box()
function unionBox(ls) {
  const bs = ls.map(L => box(L, time)), l = Math.min(...bs.map(b => b.x - b.ex)), r = Math.max(...bs.map(b => b.x + b.ex));
  const t = Math.min(...bs.map(b => b.y - b.ey)), btm = Math.max(...bs.map(b => b.y + b.ey));
  return { x: (l + r) / 2, y: (t + btm) / 2, ex: (r - l) / 2, ey: (btm - t) / 2 };
}

// ---------- groups ----------
// A group is a layer of its own (type 'group', drawn as nothing) with its layers just under it in the stack, each
// with L.parent = the group's id. The group's box starts round its layers; moving, turning, scaling, resizing or
// fading the box (or keyframing it) does the same to them, about where the box first stood (p.ax, p.ay, p.w0, p.h0).
// Groups do not nest. 3D layers drawn by the 3D view do not follow their group yet.
const groupOf = L => L.parent != null ? S.layers.find(g => g.id === L.parent && g.type === 'group') || null : null;
// A group can keep its own time, as a composition inside the composition does: its layers play from Start at (their
// own time when the group comes in), at Speed %, and over again every Loop every s; or, with Time keyed, at whatever
// time the keys say at each moment (hold one for a freeze, key it backwards to play back). The group itself, its box,
// its moves and its fades, stays on the project's time. Its layers' bars are in their own time.
const timedGroup = G => !!G && G.type === 'group' && (!!G.keys.gtime?.length || +(G.p.gstart || 0) !== 0 || +(G.p.gspeed ?? 100) !== 100 || +(G.p.gloop || 0) > 0);
function innerTime(G, t) {
  const t0 = lin(G);
  if (G.keys.gtime?.length) return t0 + (+val(G, 'gtime', t) || 0);
  let u = (t - t0) * Math.max(0, +(G.p.gspeed ?? 100)) / 100; const lp = +G.p.gloop || 0;
  if (lp > 0) u = ((u % lp) + lp) % lp;
  return t0 + (+G.p.gstart || 0) + u;
}
// while a timed group's layers are drawn they are already on their own time (INNER is that group), and OUTER is the
// project's time, for the group itself
let INNER = null, OUTER = null;
// how fast a timed group's own time runs at T (negative: backwards)
function groupRate(G, t) {
  if (!timedGroup(G)) return 1;
  if (!G.keys.gtime?.length) return Math.max(0, +(G.p.gspeed ?? 100)) / 100;
  return (innerTime(G, t + .02) - innerTime(G, t - .02)) / .04;
}
// the stretches of project time [A, B] over which a timed group's time runs one way, without a jump or a hold, each
// with where its own time starts and ends (a loop jumps back, a keyed time can stop or turn round): [{ pa, pb, ua, ub }]
function groupPieces(G, A, B) {
  const out = [], dt = 1 / 120; let pa = A, ua = innerTime(G, A), pu = ua, dir = 0;
  const close = (pb, ub) => { if (dir && pb - pa > 1e-3) out.push({ pa, pb, ua, ub }); };
  for (let t = A + dt; ; t += dt) {
    const tt = Math.min(t, B), u = innerTime(G, tt), d = u - pu, nd = Math.abs(d) < 1e-7 ? 0 : Math.sign(d);
    if (Math.abs(d) > dt * 20) { close(tt - dt, pu); pa = tt; ua = u; dir = 0; }            // a loop going round
    else if (nd !== dir) { if (dir) close(tt - dt, pu); pa = tt - dt; ua = pu; dir = nd; }  // starts, stops or turns
    pu = u; if (tt >= B) { close(tt, u); break; }
  }
  return out;
}
const kidT = (L, t) => { if (L.parent == null) return t; const G = groupOf(L); return !timedGroup(G) || INNER === G.id ? t : innerTime(G, t); };
const groupKids = G => S.layers.filter(l => l.parent === G.id);
function groupScale(G, t) { const o = state(G, t), fr = !!G.p.frame;
  return { o, kx: o.scale * o.sx * (fr ? 1 : o.w / (G.p.w0 || o.w || 1)), ky: o.scale * o.sy * (fr ? 1 : o.h / (G.p.h0 || o.h || 1)), a: o.rotation * PI / 180 }; }
// ---------- frames and auto layout ----------
// Each frame with a layout puts its layers (first in the stack first) in a row, a column or wrapping rows inside its
// padding, lined up by Align, and hugs them unless its size is keyframed. A layer whose X or Y is keyframed keeps it.
function layoutFrames(t) {
  for (const G of S.layers) {
    if (G.type !== 'group' || !G.p.frame) continue;
    const kids = groupKids(G).filter(L => !L.pp); if (!kids.length) continue;
    const cen = G.p.center || 'none', cx = cen === 'x' || cen === 'both', cy = cen === 'y' || cen === 'both';
    if ((G.p.layout || 'none') === 'none') { pinKids(G, kids, t); if (cx || cy) centreKids(G, kids, t, cx, cy); continue; }
    const gap = Math.max(0, +state(G, t).gap || 0), pad = Math.max(0, +state(G, t).pad || 0), al = G.p.alignItems || 'center', lay = G.p.layout;
    const box = kids.map(L => { const b = bounds(L, t), r = Math.abs(b.o.rotation || 0) % 180 > 45 && Math.abs(b.o.rotation || 0) % 180 < 135;
      const w = b.w * Math.abs(b.o.scale * b.o.sx), h = b.h * Math.abs(b.o.scale * b.o.sy); return { L, w: r ? h : w, h: r ? w : h }; });
    const hugW = G.p.hug !== false && !G.keys.w?.length, hugH = G.p.hug !== false && !G.keys.h?.length;
    let lines;
    if (lay === 'wrap') {
      const room = Math.max(1, (G.p.w || 1) - pad * 2); lines = [[]]; let run = 0;
      for (const b of box) { if (lines.at(-1).length && run + gap + b.w > room) { lines.push([]); run = 0; } run += (lines.at(-1).length ? gap : 0) + b.w; lines.at(-1).push(b); }
    } else lines = lay === 'row' ? [box] : box.map(b => [b]);
    // a column is rows of one; a row is one row
    const lineW = ln => ln.reduce((a, b) => a + b.w, 0) + gap * (ln.length - 1), lineH = ln => Math.max(...ln.map(b => b.h));
    let W, H;
    if (lay === 'col') { W = Math.max(...box.map(b => b.w)); H = box.reduce((a, b) => a + b.h, 0) + gap * (box.length - 1); }
    else { W = Math.max(...lines.map(lineW)); H = lines.reduce((a, ln) => a + lineH(ln), 0) + gap * (lines.length - 1); }
    if (hugW && lay !== 'wrap') G.p.w = Math.round(W + pad * 2);
    if (hugH) G.p.h = Math.round(H + pad * 2);
    const gw = state(G, t).w, gh = state(G, t).h, x0 = G.p.ax - gw / 2 + pad, y0 = G.p.ay - gh / 2 + pad, iw = gw - pad * 2, ih = gh - pad * 2;
    const put = (L, x, y) => { if (!L.keys.x?.length) L.p.x = Math.round(x * 100) / 100; if (!L.keys.y?.length) L.p.y = Math.round(y * 100) / 100; };
    const along = (start, size, room) => al === 'start' ? start + size / 2 : al === 'end' ? start + room - size / 2 : start + room / 2;
    // Centre along the layout: the room the frame has beyond what it holds, split on both sides
    const spareY = cy && !hugH ? Math.max(0, ih - H) / 2 : 0, spareX = ln => cx && !(hugW && lay !== 'wrap') ? Math.max(0, iw - lineW(ln)) / 2 : 0;
    if (lay === 'col') { let y = y0 + spareY; for (const b of box) { put(b.L, along(x0, b.w, iw), y + b.h / 2); y += b.h + gap; } }
    else { let y = y0 + spareY; for (const ln of lines) { const lh = lineH(ln); let x = x0 + spareX(ln);
      for (const b of ln) { put(b.L, x + b.w / 2, along(y, b.h, lay === 'row' ? ih : lh)); x += b.w + gap; } y += lh + gap; } }
  }
}
// Constraints: in a frame with no layout, each layer can be pinned to the frame's edges, so resizing the frame (by
// hand, by an agent or keyed) carries it along. Across: Left (the default, as it was), Right, Left and right (it
// stretches with the frame), Centre, or Scale (its place and width as a share of the frame's). Down: the same with
// Top and Bottom. Only the frame's own resizing moves them: a layer moved by hand keeps where it was put. A layer
// whose X, Y, W or H is keyframed keeps it.
const PIN_X = [['', 'Left'], ['right', 'Right'], ['both', 'Left and right'], ['center', 'Centre'], ['scale', 'Scale']];
const PIN_Y = [['', 'Top'], ['bottom', 'Bottom'], ['both', 'Top and bottom'], ['center', 'Centre'], ['scale', 'Scale']];
function pinKids(G, kids, t) {
  const o = state(G, t), e = [G.p.ax - o.w / 2, G.p.ax + o.w / 2, G.p.ay - o.h / 2, G.p.ay + o.h / 2], was = G.edges;
  G.edges = e.map(v => Math.round(v * 1000) / 1000);
  if (!Array.isArray(was) || was.every((v, i) => Math.abs(v - e[i]) < 1e-3)) return;
  const r2 = v => Math.round(v * 100) / 100;
  for (const [axis, lo, hi, P, W] of [['pinX', 0, 1, 'x', 'w'], ['pinY', 2, 3, 'y', 'h']]) {
    const d0 = e[lo] - was[lo], d1 = e[hi] - was[hi]; if (Math.abs(d0) < 1e-3 && Math.abs(d1) < 1e-3) continue;
    for (const L of kids) {
      const how = L.p[axis] || ''; if (L.keys[P]?.length) continue;
      const sized = PROPS[L.type]?.includes(W) && !L.keys[W]?.length;
      if (!how) L.p[P] = r2(L.p[P] + d0);
      else if (how === 'right' || how === 'bottom') L.p[P] = r2(L.p[P] + d1);
      else if (how === 'center') L.p[P] = r2(L.p[P] + (d0 + d1) / 2);
      else if (how === 'both') { L.p[P] = r2(L.p[P] + (d0 + d1) / 2); if (sized) L.p[W] = r2(Math.max(1, L.p[W] + d1 - d0)); }
      else if (how === 'scale') { const span0 = was[hi] - was[lo], span = e[hi] - e[lo], k = span / (span0 || 1);
        L.p[P] = r2(e[lo] + (L.p[P] - was[lo]) * k); if (sized) L.p[W] = r2(Math.max(1, L.p[W] * k)); }
    }
  }
}
// A frame with no layout and Centre on keeps its layers, as one block, in its middle: they keep their places to each
// other, and a layer whose X or Y is keyframed keeps it.
function centreKids(G, kids, t, cx, cy) {
  const bs = kids.filter(L => visibleAt(L, t)).map(L => box(L, t)); if (!bs.length) return;
  const l = Math.min(...bs.map(b => b.x - b.ex)), r = Math.max(...bs.map(b => b.x + b.ex)), tp = Math.min(...bs.map(b => b.y - b.ey)), bt = Math.max(...bs.map(b => b.y + b.ey));
  const dx = cx ? G.p.ax - (l + r) / 2 : 0, dy = cy ? G.p.ay - (tp + bt) / 2 : 0;
  for (const L of kids) {
    if (Math.abs(dx) > .005 && !L.keys.x?.length) L.p.x = Math.round((L.p.x + dx) * 100) / 100;
    if (Math.abs(dy) > .005 && !L.keys.y?.length) L.p.y = Math.round((L.p.y + dy) * 100) / 100;
  }
}
// a frame's own box: its fill and border under its layers, and the clip round them
function frameBox(c, G, t) {
  const o = state(G, t), r = Math.max(0, Math.min(+o.fradius || 0, Math.abs(o.w) / 2, Math.abs(o.h) / 2));
  c.translate(o.x, o.y); c.rotate(o.rotation * PI / 180); c.scale(o.scale * o.sx, o.scale * o.sy);
  c.beginPath(); c.roundRect(-o.w / 2, -o.h / 2, o.w, o.h, r);
  return o;
}
// Fill % lets the frame's own fill show what is behind it; 0 is a see-through frame whose layers still draw
const fillAlpha = o => o.fopacity == null || o.fopacity === '' ? 1 : Math.max(0, Math.min(1, (+o.fopacity || 0) / 100));
function drawFrame(c, G, t) {
  c.save(); const o = frameBox(c, G, t); c.globalAlpha *= Math.max(0, Math.min(1, o.opacity));
  if (isColor(o.ffill)) { c.save(); c.globalAlpha *= fillAlpha(o); c.fillStyle = resolveColor(o.ffill); c.fill(); c.restore(); }
  if (isColor(o.fstroke)) { c.lineWidth = 2; c.strokeStyle = resolveColor(o.fstroke); c.stroke(); }
  c.restore();
}
function groupTransform(c, G, t) { const { o, kx, ky, a } = groupScale(G, t);
  c.translate(o.x, o.y); c.rotate(a); c.scale(kx, ky); c.translate(-G.p.ax, -G.p.ay); }
// a point inside the group (where its layers think they are) to where it shows on the canvas, and back
function toGroup(G, t, x, y) { const { o, kx, ky, a } = groupScale(G, t), dx = (x - G.p.ax) * kx, dy = (y - G.p.ay) * ky;
  return [o.x + dx * Math.cos(a) - dy * Math.sin(a), o.y + dx * Math.sin(a) + dy * Math.cos(a)]; }
function fromGroup(G, t, x, y) { const { o, kx, ky, a } = groupScale(G, t), dx = x - o.x, dy = y - o.y;
  return [G.p.ax + (dx * Math.cos(a) + dy * Math.sin(a)) / (kx || 1), G.p.ay + (-dx * Math.sin(a) + dy * Math.cos(a)) / (ky || 1)]; }
// keeps every group's layers together just under it, forgets links to groups that are gone, drops empty groups
// (an empty frame stays: a screen starts out empty)
function tidyGroups() {
  for (const L of S.layers) if (L.parent != null && !groupOf(L)) delete L.parent;
  // each group's layers just under it, a group inside a group with its own under it, and every layer once
  const out = [], seen = new Set();
  const emit = L => { if (seen.has(L)) return; seen.add(L); if (L.type === 'group') for (const K of groupKids(L)) emit(K); out.push(L); };
  for (const L of S.layers) if (L.parent == null && (L.type !== 'group' || groupKids(L).length || L.p.frame)) emit(L);
  S.layers = out;
}
function groupSelection() {
  const ls = selLayers(); if (!ls.length) return;
  if (ls.some(L => L.type === 'group' || L.parent != null)) return status('Groups cannot go inside groups yet');
  const u = unionBox(ls), top = Math.max(...ls.map(L => S.layers.indexOf(L)));
  const G = makeLayer('group', { x: u.x, y: u.y, w: Math.max(1, u.ex * 2), h: Math.max(1, u.ey * 2), ax: u.x, ay: u.y,
    w0: Math.max(1, u.ex * 2), h0: Math.max(1, u.ey * 2), fill: '#8b8b98' }, 'Group');
  G.name = 'Group ' + G.id; S.layers.pop(); S.layers.splice(top + 1, 0, G);
  for (const L of ls) L.parent = G.id;
  tidyGroups(); setSelection([G.id]); freshLayer = G.id; refresh(); status(`Grouped ${ls.length} layer${ls.length > 1 ? 's' : ''}`);
}
// the selected layers grouped as one shape, or the selected group made one
function combineSelection(mode) {
  const ls = selLayers(), G0 = ls.length === 1 && ls[0].type === 'group' ? ls[0] : null;
  if (!G0 && ls.length < 2) return status('Select two or more shapes to combine');
  if (G0?.p.frame) return status('A frame clips its layers: combine shapes in a plain group');
  commit(); const h0 = hi;
  if (!G0) groupSelection(); const G = G0 || cur(); if (!G || G.type !== 'group') return;
  G.p.combine = mode; refresh(); commit();
  // grouping and combining are one step of undo
  if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
  status(`${G.name}: ${(COMBINES.find(c => c[0] === mode) || [, mode])[1]}`);
}
// ungrouping leaves each layer where the group shows it now: the group's move, turn and scale at the playhead are
// put into the layer (its keyframes too); the group's own keyframes are not kept
function ungroup() {
  const gs = [...new Set(selLayers().map(L => L.type === 'group' ? L : groupOf(L)).filter(Boolean))]; if (!gs.length) return;
  const ids = [];
  for (const G of gs) {
    const { kx, ky, a } = groupScale(G, time), deg = a * 180 / PI;
    for (const L of groupKids(G)) {
      const xs = (L.keys.x || []).map(k => toGroup(G, time, k.v, val(L, 'y', k.t))[0]), ys = (L.keys.y || []).map(k => toGroup(G, time, val(L, 'x', k.t), k.v)[1]);
      [L.p.x, L.p.y] = toGroup(G, time, L.p.x, L.p.y);
      (L.keys.x || []).forEach((k, i) => k.v = xs[i]); (L.keys.y || []).forEach((k, i) => k.v = ys[i]);
      L.p.rotation += deg; (L.keys.rotation || []).forEach(k => k.v += deg);
      L.p.sx *= kx; L.p.sy *= ky; (L.keys.sx || []).forEach(k => k.v *= kx); (L.keys.sy || []).forEach(k => k.v *= ky);
      L.p.opacity *= state(G, time).opacity; delete L.parent; ids.push(L.id);
    }
  }
  S.layers = S.layers.filter(L => !gs.includes(L)); tidyGroups(); setSelection(ids); refresh(); status(gs.length > 1 ? `Ungrouped ${gs.length} groups` : 'Ungrouped ' + gs[0].name);
}

// Wraps the selected layers in a frame, or makes their group one: a box with its own fill and corners that clips them.
// o can set any frame setting; a layout lines the layers up in the order they sit across (or down) now, and hugs them.
function frameSelection(o = {}) {
  const ls = selLayers(); if (!ls.length) { status('Select the layers to frame first'); return null; }
  const owners = new Set(ls.map(L => L.type === 'group' ? L.id : L.parent));
  let G = owners.size === 1 && !owners.has(undefined) && !owners.has(null) ? S.layers.find(l => l.id === [...owners][0] && l.type === 'group') : null;
  if (!G) {
    if (ls.some(L => L.type === 'group' || L.parent != null)) { status('Frames cannot go inside groups yet'); return null; }
    // one step to undo: the grouping is not kept as a step of its own
    const h0 = hi; groupSelection(); G = cur(); if (G?.type !== 'group') return null; G.name = 'Frame ' + G.id;
    if (hi > h0) { hist.length = h0 + 1; hi = h0; }
  }
  if (!G.p.frame) { const pad = Math.max(0, +(o.pad ?? 32)); G.p.frame = true;
    G.p.w = Math.round(G.p.w + pad * 2); G.p.h = Math.round(G.p.h + pad * 2); G.p.w0 = G.p.w; G.p.h0 = G.p.h; G.p.pad = pad;
    { const [r, g, b] = /^#[0-9a-f]{6}$/i.test(resolveColor(S.bg)) ? hex(resolveColor(S.bg)) : [0, 0, 0]; if (o.ffill == null && r * .3 + g * .59 + b * .11 > 230) G.p.ffill = '#f1f1f4'; } }
  for (const k of FRAMEP) if (o[k] !== undefined && k !== 'frame') G.p[k] = o[k];
  if (o.layout && o.layout !== 'none') sortKids(G, o.layout === 'col' ? 'y' : 'x');
  setSelection([G.id]); refresh();
  status(G.p.layout && G.p.layout !== 'none' ? `${G.name}: auto layout in a ${({ row: 'row', col: 'column', wrap: 'wrapping row' })[G.p.layout]}` : `${G.name}: a frame round ${groupKids(G).length} layer${groupKids(G).length > 1 ? 's' : ''}`);
  return G;
}
// Frames hold what is dropped on them, as screens do: a layer let go with its middle over a frame goes into it,
// on top of what is there, and one dragged off its frame comes out, just above it. Each stays where it shows.
// Layers of plain groups and components stay where they are, and groups do not go into frames.
const holds = F => F?.type === 'group' && F.p.frame && F.comp == null && F.inst == null;
// a layer's box on the canvas, also when it is inside a frame or group: centre and half extents, like box()
function canvasBox(L, t = time) {
  const b = box(L, t), G = groupOf(L); if (!G) return b;
  const [x, y] = toGroup(G, t, b.x, b.y), { kx, ky } = groupScale(G, t);
  return { x, y, ex: b.ex * Math.abs(kx), ey: b.ey * Math.abs(ky) };
}
function frameUnder(px, py, not) {
  for (let i = S.layers.length - 1; i >= 0; i--) { const F = S.layers[i];
    if (F === not || !holds(F) || F.locked || F.hidden || !visibleAt(F, time)) continue;
    const [lx, ly] = local(F, px, py), o = state(F, time); if (Math.abs(lx) <= Math.abs(o.w) / 2 && Math.abs(ly) <= Math.abs(o.h) / 2) return F; }
  return null;
}
function reparent(L, F) {
  const A = groupOf(L), t = time; if (A === F) return;
  const P = (x, y) => { if (A) [x, y] = toGroup(A, t, x, y); if (F) [x, y] = fromGroup(F, t, x, y); return [x, y]; };
  const r = v => Math.round(v * 100) / 100;
  const xs = (L.keys.x || []).map(k => P(k.v, val(L, 'y', k.t))[0]), ys = (L.keys.y || []).map(k => P(val(L, 'x', k.t), k.v)[1]);
  [L.p.x, L.p.y] = P(L.p.x, L.p.y).map(r);
  (L.keys.x || []).forEach((k, i) => k.v = r(xs[i])); (L.keys.y || []).forEach((k, i) => k.v = r(ys[i]));
  const g = G => G ? groupScale(G, t) : { kx: 1, ky: 1, a: 0 }, a = g(A), b = g(F), deg = (a.a - b.a) * 180 / PI, fx = a.kx / (b.kx || 1), fy = a.ky / (b.ky || 1);
  if (Math.abs(deg) > 1e-9) { L.p.rotation += deg; (L.keys.rotation || []).forEach(k => k.v += deg); }
  if (Math.abs(fx - 1) > 1e-9) { L.p.sx *= fx; (L.keys.sx || []).forEach(k => k.v *= fx); }
  if (Math.abs(fy - 1) > 1e-9) { L.p.sy *= fy; (L.keys.sy || []).forEach(k => k.v *= fy); }
  S.layers.splice(S.layers.indexOf(L), 1);
  if (F) { L.parent = F.id; S.layers.splice(S.layers.indexOf(F), 0, L); }
  else { delete L.parent; S.layers.splice(S.layers.indexOf(A) + 1, 0, L); }
}
// moves each of these layers into the frame under its middle, or out of the one it has left; says what moved
function adopt(ls) {
  const went = [];
  for (const L of ls) {
    if (!S.layers.includes(L) || ['group', 'camera', 'adjust', 'world'].includes(L.type)) continue;
    const A = groupOf(L); if (A && !holds(A)) continue;
    const b = canvasBox(L), F = frameUnder(b.x, b.y);
    if (F === A) continue;
    reparent(L, F); went.push([L, F, A]);
  }
  if (!went.length) return;
  tidyGroups();
  const [L, F, A] = went[0], n = went.length;
  status(F ? `${n > 1 ? n + ' layers' : L.name} into ${F.name}` : `${n > 1 ? n + ' layers' : L.name} out of ${A.name}`);
}
// the frame that holds a layer, or the frame itself
const frameOfLayer = L => !L ? null : holds(L) ? L : holds(groupOf(L)) ? groupOf(L) : null;
// puts a group's layers in the stack in the order they sit across (x) or down (y), so a layout keeps that order
function sortKids(G, axis) {
  const kids = groupKids(G), at = kids.map(L => S.layers.indexOf(L)), sorted = [...kids].sort((a, b) => a.p[axis] - b.p[axis]);
  at.forEach((i, n) => S.layers[i] = sorted[n]);
}
// Shift+A: auto layout. Frames the selection (or its frame) in a row if it spreads across, a column if it runs down;
// on a frame that has one already, swaps row and column.
function autoLayout() {
  const ls = selLayers(); if (!ls.length) return status('Select layers or a frame for auto layout');
  const G0 = ls.length === 1 && ls[0].type === 'group' ? ls[0] : null;
  if (G0?.p.frame && G0.p.layout && G0.p.layout !== 'none') { G0.p.layout = G0.p.layout === 'row' ? 'col' : 'row'; sortKids(G0, G0.p.layout === 'col' ? 'y' : 'x'); refresh(); return status(`${G0.name}: auto layout in a ${G0.p.layout === 'row' ? 'row' : 'column'}`); }
  const kids = G0 ? groupKids(G0) : ls, xs = kids.map(L => L.p.x), ys = kids.map(L => L.p.y);
  const across = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
  frameSelection({ layout: across ? 'row' : 'col' });
}

// ---------- canvas interaction ----------
function toCanvas(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * S.w / r.width, (e.clientY - r.top) * S.h / r.height]; }
function local(L, px, py) {
  if (groupOf(L)) [px, py] = fromGroup(groupOf(L), time, px, py);
  const o = state(L, time), a = -o.rotation * PI / 180, dx = px - o.x, dy = py - o.y;
  return [(dx * Math.cos(a) - dy * Math.sin(a)) / (o.scale * o.sx || 1), (dx * Math.sin(a) + dy * Math.cos(a)) / (o.scale * o.sy || 1)];
}
let drag = null;
// A figure is posed by its joints, unless the physics has it (a ragdoll that has started falling).
const posable = L => !(L.p.phys === 'falls' && time >= Math.max(lin(L), +L.p.physAt || 0));
function jointAt(L, px, py, k) {
  const o = state(L, time), J = Figure.joints(o), [lx, ly] = local(L, px, py), sc = Math.abs(o.scale * o.sx) || 1;
  let best = null, bestD = 11 * k / sc;
  for (const [pt, which] of Figure.HANDLES) { const d = Math.hypot(J[pt][0] - lx, J[pt][1] - ly); if (d < bestD) { best = which; bestD = d; } }
  return best;
}
const marqueeEl = Object.assign(document.createElement('div'), { className: 'marquee' });
function hitLayer(px, py, forHelp = false) {
  for (let i = S.layers.length - 1; i >= 0; i--) {
    const L = S.layers[i]; if (!visibleAt(L, time) || (!forHelp && L.locked) || L.type === 'camera') continue;
    // a frame is picked by its box, unless one of its layers is under the point
    if (L.type === 'group') { if (!L.p.frame) continue;
      const [lx, ly] = local(L, px, py), o = state(L, time); if (Math.abs(lx) > o.w / 2 || Math.abs(ly) > o.h / 2) continue;
      for (let j = i - 1; j >= 0 && S.layers[j].parent === L.id; j--) { const K = S.layers[j]; if (!visibleAt(K, time) || (!forHelp && K.locked)) continue;
        const b = bounds(K, time), [kx, ky] = local(K, px, py); if (Math.abs(kx) <= b.w / 2 && Math.abs(ky) <= b.h / 2) return forHelp ? K : pickInGroup(K); }
      return L; }
    const G = groupOf(L); if (G && (!visibleAt(G, time) || (!forHelp && G.locked))) continue;
    // a frame that clips hides what is outside its box, so that part cannot be picked either
    if (G?.p.frame && G.p.clip !== false) { const [gx, gy] = local(G, px, py), go = state(G, time); if (Math.abs(gx) > go.w / 2 || Math.abs(gy) > go.h / 2) continue; }
    // an adjustment layer covers what is under it, and a matte is not drawn: picked on the canvas only once selected
    if ((L.type === 'adjust' || isMatte(i)) && L.id !== sel) continue;
    const hull = hull3d(L, time); if (hull) { if (R3D.inside(hull, px, py)) return forHelp ? L : pickInGroup(L); continue; }
    const { w, h } = bounds(L, time), [lx, ly] = local(L, px, py);
    if (Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2) return forHelp ? L : pickInGroup(L);
  }
  return null;
}
// clicking a layer in a group picks the group, unless the layer or one beside it in the group is already selected
function pickInGroup(L) {
  const G = groupOf(L); if (!G) return L;
  const ss = selIds(); return S.layers.some(l => ss.has(l.id) && l.parent === G.id) ? L : G;
}
// The resize handle under a point, as [hx, hy]: -1, 0 or 1 across and down, so [0, -1] is the top edge. Corners
// first, then anywhere along an edge.
const HANDLES = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];
function handleAt(L, px, py, k) {
  if (L.type === 'text' || L.type === 'camera' || (L.fix?.w && L.fix?.h) || !visibleAt(L, time) || hull3d(L, time)) return null;
  const { w, h, o } = bounds(L, time), [lx, ly] = local(L, px, py), s = 12 * k / (o.scale || 1);
  for (const [hx, hy] of HANDLES.slice(0, 4))
    if (Math.abs(lx - hx * w / 2) < s && Math.abs(ly - hy * h / 2) < s) return [hx, hy];
  if (Math.abs(lx) < w / 2 && Math.abs(Math.abs(ly) - h / 2) < s * .7) return [0, Math.sign(ly)];
  if (Math.abs(ly) < h / 2 && Math.abs(Math.abs(lx) - w / 2) < s * .7) return [Math.sign(lx), 0];
  return null;
}
// The cursor says which way a handle resizes, turned with the layer.
const RESIZE_CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
function resizeCursor(L, [hx, hy]) {
  const deg = (Math.atan2(hy, hx) * 180 / PI + state(L, time).rotation + 360) % 180;
  return RESIZE_CURSORS[Math.round(deg / 45) % 4];
}
cv.addEventListener('pointermove', e => {
  if (drag) return; const L = selLayers().length === 1 ? cur() : null;
  const at = L && handleAt(L, ...toCanvas(e), S.w / cv.getBoundingClientRect().width);
  cv.style.cursor = at ? resizeCursor(L, at) : '';
});
// click selects; Shift/⌘-click adds or removes; dragging empty canvas draws a selection box (Shift/⌘ adds to it);
// dragging any selected layer moves the whole selection; corner handles resize a single layer
// Dragging with the middle button drags a copy: the layers, timeline bars and keyframes it grabs stay where they
// were, and what moves is a duplicate. The copy is made on the first move, so a middle click alone changes nothing.
// The layer that moves is the one picked up, renamed as the copy; the one left behind keeps its name.
function leaveCopies(ls) {
  for (const L of ls) {
    const c = JSON.parse(JSON.stringify(L)); c.id = uid++;
    S.layers.splice(S.layers.indexOf(L), 0, c);
    L.name = L.name.endsWith(' copy') ? L.name : L.name + ' copy';
  }
  status(ls.length > 1 ? `Duplicated ${ls.length} layers` : `Duplicated ${ls[0].name.replace(/ copy$/, '')}`);
}
addEventListener('mousedown', e => { if (e.button === 1 && (e.target === cv || e.target.closest?.('#tlc'))) e.preventDefault(); }, true);
cv.addEventListener('pointerdown', e => {
  UI.close();
  const [px, py] = toCanvas(e), L0 = cur(), group = selLayers(), k = S.w / cv.getBoundingClientRect().width;
  if (e.button === 1) {                                      // middle button: drag a copy of what is under it
    e.preventDefault();
    const hit = hitLayer(px, py); if (!hit) return;
    const inGroup = group.length > 1 && group.includes(hit);
    if (inGroup) sel = hit.id; else setSelection([hit.id]);
    const members = (inGroup ? group : [hit]).filter(m => !m.locked && !m.fix?.pos);
    if (!members.length) { status(`${hit.name}: its position is locked`); return; }
    drag = { mode: 'move', copy: true, L: hit, members: members.map(m => { const o = state(m, time); return { L: m, x: o.x, y: o.y }; }),
      ub: unionBox(members), px0: px, py0: py, was: false, x0: e.clientX, y0: e.clientY };
    cv.setPointerCapture(e.pointerId); refresh(true, false); return;
  }
  if (e.button > 1) return;
  const additive = e.shiftKey || e.metaKey || e.ctrlKey;
  if (!additive && group.length === 1 && L0 && maskEditing === L0.id && (L0.p.mask || 'none') !== 'none' && visibleAt(L0, time)) {
    const d = maskPress(L0, px, py, k, e);
    if (d === 'done') return;
    if (d) { drag = d; cv.setPointerCapture(e.pointerId); return; }
  }
  if (!additive && group.length === 1 && L0?.type === 'figure' && visibleAt(L0, time) && posable(L0)) {
    const which = jointAt(L0, px, py, k);
    if (which) { drag = { mode: 'pose', L: L0, which, x0: e.clientX, y0: e.clientY }; cv.setPointerCapture(e.pointerId); return; }
  }
  if (!additive && group.length === 1 && L0) {
    const at = handleAt(L0, px, py, k);
    if (at) { const o = state(L0, time);
      drag = { mode: 'resize', L: L0, hx: at[0], hy: at[1], o, w0: Math.abs(o.w), h0: Math.abs(o.h) }; cv.setPointerCapture(e.pointerId); return; }
  }
  const hit = hitLayer(px, py);
  if (additive && hit) {                                     // toggle one layer in or out of the selection
    const ids = group.map(l => l.id), on = ids.includes(hit.id);
    setSelection(on ? ids.filter(id => id !== hit.id) : [...ids, hit.id], on ? sel : hit.id);
    refresh(true, false); return;
  }
  if (hit) {
    const inGroup = group.length > 1 && group.includes(hit);
    if (inGroup) sel = hit.id; else setSelection([hit.id]);
    const members = (inGroup ? group : [hit]).filter(m => !m.locked && !m.fix?.pos);
    if (!members.length) { drag = { mode: 'still', L: hit, x0: e.clientX, y0: e.clientY }; cv.setPointerCapture(e.pointerId); refresh(true, false); return; }
    drag = { mode: 'move', L: hit, members: members.map(m => { const o = state(m, time); return { L: m, x: o.x, y: o.y }; }),
      ub: unionBox(members), px0: px, py0: py, was: !inGroup && L0 === hit, x0: e.clientX, y0: e.clientY };
  } else {
    if (!additive) setSelection([]);
    drag = { mode: 'marquee', px0: px, py0: py, base: additive ? group.map(l => l.id) : [], x0: e.clientX, y0: e.clientY };
  }
  cv.setPointerCapture(e.pointerId);
  refresh(true, false);
});
cv.addEventListener('pointermove', e => {
  if (!drag) return; const [px, py] = toCanvas(e), L = drag.L;
  if (!drag.moved && drag.mode !== 'resize' && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
  if (drag.mode === 'still') { if (!drag.moved) status(`${L.name}: its position is locked`); drag.moved = true; return; }
  if (drag.copy && !drag.moved) { leaveCopies(drag.members.map(m => m.L)); renderLayers(); }
  drag.moved = true;
  if (drag.mode === 'marquee') {
    const x1 = Math.min(drag.px0, px), x2 = Math.max(drag.px0, px), y1 = Math.min(drag.py0, py), y2 = Math.max(drag.py0, py);
    const ids = [...drag.base];
    for (const M of S.layers) { if (!visibleAt(M, time) || M.locked) continue; const b = box(M, time);
      if (b.x + b.ex >= x1 && b.x - b.ex <= x2 && b.y + b.ey >= y1 && b.y - b.ey <= y2) ids.push(M.id); }
    setSelection(ids, ids.includes(sel) ? sel : undefined);
    if (!marqueeEl.isConnected) document.body.appendChild(marqueeEl);
    Object.assign(marqueeEl.style, { left: Math.min(drag.x0, e.clientX) + 'px', top: Math.min(drag.y0, e.clientY) + 'px',
      width: Math.abs(e.clientX - drag.x0) + 'px', height: Math.abs(e.clientY - drag.y0) + 'px' });
    render(); renderLayers(); return;
  }
  if (drag.mode === 'mask') { maskDrag(drag, px, py); refresh(false); renderPropsValues(); return; }
  if (drag.mode === 'pose') {
    const o = state(L, time);
    for (const [j, v] of Object.entries(Figure.pose(o, drag.which, local(L, px, py)))) setProp(L, j, Math.round(v * 10) / 10);
    refresh(false); renderPropsValues(); return;
  }
  if (drag.mode === 'move') {
    let dx = px - drag.px0, dy = py - drag.py0;
    if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }        // Shift: one axis
    // snap the selection's edges and centre to the artboard and to other layers; red guides show what it snapped to
    snapGuides = null;
    if (snapOn && !(e.altKey || e.metaKey || e.ctrlKey)) {
      const tol = 7 * S.w / cv.getBoundingClientRect().width, me = drag.ub, hx = me.ex, hy = me.ey, mine = new Set(drag.members.map(m => m.L));
      const tx = [0, S.w / 2, S.w, ...(S.guides?.x || []), ...gridLines('x')], ty = [0, S.h / 2, S.h, ...(S.guides?.y || []), ...gridLines('y')];
      for (const O of S.layers) if (!mine.has(O) && visibleAt(O, time)) { const b = box(O, time); tx.push(b.x - b.ex, b.x, b.x + b.ex); ty.push(b.y - b.ey, b.y, b.y + b.ey); }
      const best = (v, half, ts) => { let r = null;
        for (const off of [-half, 0, half]) for (const t of ts) { const d = t - (v + off); if (Math.abs(d) <= tol && (!r || Math.abs(d) < Math.abs(r.d))) r = { d, at: t }; }
        return r; };
      let nx = me.x + dx, ny = me.y + dy;
      let bx = best(nx, hx, tx), by = best(ny, hy, ty);
      // an even gap to the layers either side (spacing.js), when it is nearer than an edge
      const sp = typeof Spacing !== 'undefined' ? Spacing.snap(me, nx, ny, mine, tol) : null;
      const gx = sp?.x && (!bx || Math.abs(sp.x.d) < Math.abs(bx.d)) ? sp.x : null, gy = sp?.y && (!by || Math.abs(sp.y.d) < Math.abs(by.d)) ? sp.y : null;
      if (gx) bx = null; if (gy) by = null;
      if (bx) { nx += bx.d; dx += bx.d; } if (by) { ny += by.d; dy += by.d; }
      if (gx) { nx += gx.d; dx += gx.d; } if (gy) { ny += gy.d; dy += gy.d; }
      const hits = (v, half, ts) => [...new Set(ts.filter(t => [-half, 0, half].some(off => Math.abs(t - (v + off)) < .5)).map(Math.round))];
      snapGuides = { x: bx ? hits(nx, hx, tx) : [], y: by ? hits(ny, hy, ty) : [] };
      if (typeof Spacing !== 'undefined') Spacing.show([...(gx?.marks || []), ...(gy?.marks || [])]);
    }
    for (const m of drag.members) moveWorld(m.L, Math.round(m.x + dx), Math.round(m.y + dy));
  } else resizeTo(drag, px, py, e);
  refresh(false); renderPropsValues();
});
// Resize from a handle. The side opposite it stays where it was, so the layer grows towards the pointer; with Alt
// (or a locked position) it grows from its centre instead. The edge being dragged snaps to the canvas's edges and
// centre and to other layers', unless snapping is off or ⌘/Ctrl is held. Shift flips keeping the proportions.
function resizeTo(d, px, py, e) {
  const L = d.L, a = d.o, kx = a.scale * a.sx || 1, ky = a.scale * a.sy || 1, r = a.rotation * PI / 180;
  const cos = Math.cos(r), sin = Math.sin(r), dx = px - a.x, dy = py - a.y;
  const lx = (dx * cos + dy * sin) / kx, ly = (-dx * sin + dy * cos) / ky;      // the pointer, in the layer's frame
  const fromCentre = e.altKey || !!L.fix?.pos;
  const along = (hand, l, size0) => fromCentre ? Math.abs(l) * 2 : Math.max(4, (l + hand * size0 / 2) * hand);
  let w = d.hx ? along(d.hx, lx, d.w0) : d.w0, h = d.hy ? along(d.hy, ly, d.h0) : d.h0;
  // Snapping, while the layer is upright: where the dragged edge would land, on the canvas, to a target near it.
  snapGuides = null;
  if (snapOn && !(e.metaKey || e.ctrlKey) && Math.abs(Math.sin(r)) < 1e-6) {
    const tol = 7 * S.w / cv.getBoundingClientRect().width, tx = [0, S.w / 2, S.w, ...(S.guides?.x || []), ...gridLines('x')], ty = [0, S.h / 2, S.h, ...(S.guides?.y || []), ...gridLines('y')];
    for (const O of S.layers) if (O !== L && visibleAt(O, time)) { const b = box(O, time); tx.push(b.x - b.ex, b.x, b.x + b.ex); ty.push(b.y - b.ey, b.y, b.y + b.ey); }
    const snap = (hand, size, size0, k, c, ts) => {
      const edge = fromCentre ? c + hand * Math.sign(k * cos) * size / 2 * Math.abs(k) : c + Math.sign(k * cos) * (-hand * size0 / 2 + hand * size) * Math.abs(k);
      let best = null; for (const t of ts) if (Math.abs(t - edge) <= tol && (!best || Math.abs(t - edge) < Math.abs(best - edge))) best = t;
      if (best == null) return [size, null];
      const moved = (best - edge) / Math.abs(k) * Math.sign(k * cos) * hand;
      return [Math.max(4, size + (fromCentre ? 2 * moved : moved)), best];
    };
    const guides = { x: [], y: [] };
    if (d.hx) { const [nw, at] = snap(d.hx, w, d.w0, kx, a.x, tx); w = nw; if (at != null) guides.x.push(Math.round(at)); }
    if (d.hy) { const [nh, at] = snap(d.hy, h, d.h0, ky, a.y, ty); h = nh; if (at != null) guides.y.push(Math.round(at)); }
    if (guides.x.length || guides.y.length) snapGuides = guides;
  }
  // Keeping the proportions: a corner follows whichever side went further; a side takes the other with it.
  if (aspectLocked(L) !== e.shiftKey && !L.fix?.w && !L.fix?.h && d.w0 > 0 && d.h0 > 0) {
    if (d.hx && d.hy) { const f = Math.max(w / d.w0, h / d.h0); w = d.w0 * f; h = d.h0 * f; }
    else if (d.hx) h = d.h0 * w / d.w0; else w = d.w0 * h / d.h0;
  }
  if (L.fix?.w) w = d.w0; if (L.fix?.h) h = d.h0;
  w = Math.max(4, Math.round(w)); h = Math.max(4, Math.round(h));
  setProp(L, 'w', w); setProp(L, 'h', h);
  if (fromCentre) return;
  // The centre moves by half the growth, towards the dragged side, turned with the layer.
  const cx = d.hx ? d.hx * (w - d.w0) / 2 * kx : 0, cy = d.hy ? d.hy * (h - d.h0) / 2 * ky : 0;
  // To the half pixel: an odd size centres between pixels, and the side that stays put stays exactly put.
  const half = v => Math.round(v * 2) / 2;
  moveWorld(L, half(a.x + cx * cos - cy * sin), half(a.y + cx * sin + cy * cos));
}
cv.addEventListener('pointerup', () => {
  if (!drag) return; const d = drag; drag = null; snapGuides = null; marqueeEl.remove();
  if (d.mode === 'marquee') { refresh(true, false); const n = selLayers().length; if (d.moved && n) status(`${n} layer${n > 1 ? 's' : ''} selected`); return; }
  if (d.mode === 'move' && d.moved) adopt(d.members.map(m => m.L));
  commit(); refresh();
  // clicking a text layer that was already selected starts editing it
  if (d.mode === 'move' && !d.moved && d.was && d.L.type === 'text') editText(d.L);
});
cv.addEventListener('dblclick', () => { const L = cur(); if (L?.type === 'text') editText(L); });

// ---------- on-canvas text editing ----------
// A transparent textarea sits over the text; the canvas keeps drawing it live, so it looks like typing in place.
let editingId = null;
function editText(L) {
  if (editingId) return; if (playing) togglePlay();
  // a box that takes its words from another (flow.js): the words are typed in the first box of the run
  if (typeof Flow !== 'undefined' && Flow.from(L)) { L = Flow.chain(L)[0]; sel = L.id; }
  editingId = L.id; const before = L.keys.text ? null : L.p.text, ta = document.createElement('textarea');
  ta.className = 'textedit'; ta.value = String(state(L, time).text); ta.spellcheck = false;
  document.body.appendChild(ta);
  // the caret and the selection drawn where the letters are (caret.js)
  const tc = typeof TextCaret !== 'undefined' ? TextCaret.attach(L, ta) : null;
  let place = () => {
    const q = tc?.frame(), lk = (o, s) => `font:${Fonts.css(o, o.size * s)};line-height:${(o.lineh ?? 110) / 100};text-align:${o.align || 'center'};`;
    // over the text as drawn, moved, turned and sized with the layer and its group
    if (q) { ta.style.cssText = `left:0;top:0;transform-origin:0 0;width:${q.w + 40}px;height:${q.h + 16}px;${lk(q.o, 1)}transform:matrix(${q.M.join(',')}) translate(${-q.w / 2 - 20}px,${-q.h / 2 - 8}px)`; tc.draw(); return; }
    const r = cv.getBoundingClientRect(), k = r.width / S.w, o = state(L, time), { w, h } = bounds(L, time);
    const s = o.scale * k;
    ta.style.cssText = `left:${r.left + o.x * k}px;top:${r.top + o.y * k}px;width:${w * s * Math.abs(o.sx) + 40}px;height:${h * s * Math.abs(o.sy) + 16}px;` +
      `font:${Fonts.css(o, o.size * s)};line-height:${(o.lineh ?? 110) / 100};text-align:${o.align || 'center'};` +
      `text-transform:${{ upper: 'uppercase', lower: 'lowercase', title: 'capitalize' }[o.tcase] || 'none'};letter-spacing:${o.spacing * s}px;` +
      `transform:translate(-50%,-50%) rotate(${o.rotation}deg) scale(${o.sx},${o.sy})` +
      // a list's words start after its marks (lists.js), so the caret sits on them
      (typeof Lists !== 'undefined' && Lists.on(o) ? `;padding-left:${18 + Lists.indent(o) * s}px` : '');
  };
  // styled words: a bar over the box styles the letters selected (marks.js)
  const marks0 = L.keys.text ? null : JSON.stringify(L.p.marks || null), styled = () => { WRAPS.clear(); render(); place(); };
  const bar = !L.keys.text && typeof Marks !== 'undefined' ? Marks.bar(L, ta, styled) : null;
  const placeBar = () => { if (!bar) return; const r = ta.getBoundingClientRect(); bar.style.left = Math.max(8, r.left) + 'px'; bar.style.top = Math.max(8, r.top - bar.offsetHeight - 8) + 'px'; };
  if (bar) { document.body.appendChild(bar); const p0 = place; place = () => { p0(); placeBar(); }; }
  place(); render(); ta.focus(); ta.select();
  ta.oninput = () => { setProp(L, 'text', ta.value); render(); place(); renderLayers(); };
  const finish = cancel => {
    if (editingId !== L.id) return; editingId = null;
    if (cancel && before != null) { L.p.text = before; const m = marks0 && JSON.parse(marks0); if (m) L.p.marks = m; else delete L.p.marks; }
    if (!String(L.p.text).trim() && !L.keys.text) { L.p.text = 'Text'; delete L.p.marks; }
    tc?.stop(); ta.remove(); bar?.remove(); document.removeEventListener('mousedown', away, true); WRAPS.clear(); refresh();
  };
  // while the colour is picked the box has no focus; a click anywhere else ends the editing
  const away = e => { if (bar?.picking && !bar.contains(e.target) && e.target !== ta) { bar.picking = false; finish(false); } };
  document.addEventListener('mousedown', away, true);
  ta.onkeydown = e => { e.stopPropagation();
    if (bar && Marks.key(L, ta, e, styled)) return;
    if (typeof Hyph !== 'undefined' && Hyph.key(ta, e)) return;
    if (tc?.key(e)) return;
    if (e.key === 'Escape') finish(true);
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(false); } };
  ta.onblur = () => { if (bar?.picking) return; finish(false); };
}

// ---------- icons (simple line icons, 16px grid) ----------
const ic = d => `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  rec: '<svg class="ico" viewBox="0 0 16 16"><circle cx="8" cy="8" r="4.5" fill="currentColor"/></svg>',
  rect: '<svg class="ico" viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="2.2" fill="currentColor"/></svg>',
  ellipse: '<svg class="ico" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.8" fill="currentColor"/></svg>',
  star: ic('<path d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3l-3.7 2 .8-4.1L2 6.3l4.2-.5z"/>'),
  polygon: ic('<path d="M8 2l5.5 4-2.1 6.5H4.6L2.5 6z"/>'),
  arc: ic('<path d="M8 2.5a5.5 5.5 0 1 1-5.5 5.5"/>'),
  path: ic('<path d="M2 11c2-6 4.5-7 6-3.5S11 13 14 4"/>'),
  blob: ic('<path d="M8 2c3 0 6 1.8 5.6 5.4-.4 3.3-2.6 6.4-6 6.1C4.4 13.2 2 11 2.4 7.6 2.8 4.4 5 2 8 2z"/>'),
  pen: ic('<path d="M10.8 2.6l2.6 2.6-7.6 7.6-3.3.7.7-3.3z"/><path d="M9.3 4.1l2.6 2.6"/>'),
  through: ic('<circle cx="9.5" cy="7" r="3"/><path d="M1.5 14c2-5 4.5-9 7-12.5M1.5 9.5C3 6 4.5 3.5 6 1.5" stroke-width="2.4" opacity=".55"/>'),
  speedlines: ic('<path d="M8 6.5V2M8 14v-4.5M6.5 8H2M14 8H9.5M6.9 6.9 4 4M12 12 9.1 9.1M9.1 6.9 12 4M4 12l2.9-2.9"/>'),
  particles: ic('<circle cx="4" cy="5" r="1.2"/><circle cx="8.5" cy="3" r="1.2"/><circle cx="12" cy="6.5" r="1.2"/><circle cx="6" cy="9.5" r="1.2"/><circle cx="10.5" cy="11" r="1.2"/><path d="M3 14h10"/>'),
  wave: ic('<path d="M1.5 9c1.6-3.4 2.8-3.4 4.2 0s2.6 3.4 4.2 0 2.6-3.4 4.4 0"/>'),
  words: ic('<path d="M2.5 4h11M2.5 8h7.5M2.5 12h9.5"/>'),
  screen: ic('<rect x="1.8" y="2.5" width="12.4" height="8.5" rx="1.5"/><path d="M5.5 14h5M8 11v3"/>'),
  mic: ic('<rect x="5.5" y="1.8" width="5" height="8" rx="2.5"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.2M5.8 14.2h4.4"/>'),
  text: ic('<path d="M3 4V3h10v1M8 3v10M6 13h4"/>'),
  figure: ic('<circle cx="8" cy="3" r="1.6"/><path d="M8 5v5M5 7.5l3-1.5 3 1.5M6 14l2-4 2 4"/>'),
  adjust: '<svg class="ico" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.3" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 2.7a5.3 5.3 0 0 1 0 10.6z" fill="currentColor"/></svg>',
  eye: ic('<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>'),
  eyeOff: ic('<path d="M2 2l12 12M6.5 4C7 3.7 7.5 3.5 8 3.5c4 0 6.5 4.5 6.5 4.5s-.7 1.2-1.9 2.4M4.1 5.2C2.5 6.4 1.5 8 1.5 8S4 12.5 8 12.5c1 0 1.9-.3 2.7-.7"/>'),
  lock: ic('<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>'),
  unlock: ic('<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.8-1"/>'),
  trash: ic('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>'),
  dup: ic('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/>'),
  key: '<svg class="ico" viewBox="0 0 16 16"><path d="M8 2.5 13.5 8 8 13.5 2.5 8z" fill="currentColor"/></svg>',
  keyOff: ic('<path d="M8 3 13 8 8 13 3 8z"/>'),
  group: ic('<rect x="2" y="2" width="12" height="12" rx="2" stroke-dasharray="2 2"/><rect x="5" y="5" width="6" height="6" rx="1"/>'),
  chev: ic('<path d="M4.5 6.5 8 10l3.5-3.5"/>'),
  play: '<svg class="ico" viewBox="0 0 16 16"><path d="M5 3.2v9.6c0 .4.5.7.8.4l7-4.8a.5.5 0 0 0 0-.8l-7-4.8c-.3-.3-.8 0-.8.4z" fill="currentColor"/></svg>',
  pause: '<svg class="ico" viewBox="0 0 16 16"><rect x="4" y="3" width="3" height="10" rx="1" fill="currentColor"/><rect x="9" y="3" width="3" height="10" rx="1" fill="currentColor"/></svg>',
  start: ic('<path d="M4 3v10M12.5 3.5 6.5 8l6 4.5z"/>'),
  end: ic('<path d="M12 3v10M3.5 3.5 9.5 8l-6 4.5z"/>'),
  loop: ic('<path d="M3 7V6a2 2 0 0 1 2-2h7.5M10.5 2l2 2-2 2M13 9v1a2 2 0 0 1-2 2H3.5M5.5 14l-2-2 2-2"/>'),
  undo: ic('<path d="M5.5 3 2.5 6l3 3"/><path d="M2.5 6h7a4 4 0 0 1 0 8H7"/>'),
  redo: ic('<path d="M10.5 3l3 3-3 3"/><path d="M13.5 6h-7a4 4 0 0 0 0 8H9"/>'),
  history: ic('<path d="M2.8 8a5.2 5.2 0 1 0 1.5-3.7"/><path d="M2.5 2.5v2.2h2.2"/><path d="M8 5.2V8l2 1.4"/>'),
  open: ic('<path d="M2 12.5V4a1 1 0 0 1 1-1h3l1.5 1.5H12a1 1 0 0 1 1 1V7"/><path d="M2 12.5 4 7.5h11l-2 5z"/>'),
  save: ic('<path d="M3 2.5h8l2.5 2.5v8.5h-11z"/><path d="M5 2.5v3.5h5V2.5M5 13.5v-4h6v4"/>'),
  file: ic('<path d="M4 1.5h5l3.5 3.5v9.5H4z"/><path d="M9 1.5V5h3.5"/>'),
  export: ic('<path d="M8 10V2M5 4.5 8 1.5l3 3M3 9v4.5h10V9"/>'),
  layers: ic('<path d="M8 2 14 5 8 8 2 5z"/><path d="M2 8l6 3 6-3M2 11l6 3 6-3"/>'),
  sliders: ic('<path d="M2 4h7M12 4h2M2 12h2M7 12h7M2 8h4M9 8h5"/><circle cx="10.5" cy="4" r="1.5"/><circle cx="5.5" cy="12" r="1.5"/><circle cx="7.5" cy="8" r="1.5"/>'),
  plus: ic('<path d="M8 3v10M3 8h10"/>'),
  check: ic('<path d="M3.5 8.5l3 3 6-7"/>'),
  sparkle: ic('<path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.5 3.5l2 2M10.5 10.5l2 2M12.5 3.5l-2 2M5.5 10.5l-2 2"/>'),
  expand: ic('<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>'),
  link: ic('<path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1"/>'),
  unlink: ic('<path d="M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1M2.5 2.5l2 2M11.5 11.5l2 2"/>'),
  alL: ic('<path d="M2.5 2v12"/><rect x="4.5" y="4" width="9" height="3" rx=".6"/><rect x="4.5" y="9" width="5.5" height="3" rx=".6"/>'),
  alC: ic('<path d="M8 2v12"/><rect x="3" y="4" width="10" height="3" rx=".6"/><rect x="5" y="9" width="6" height="3" rx=".6"/>'),
  alR: ic('<path d="M13.5 2v12"/><rect x="2.5" y="4" width="9" height="3" rx=".6"/><rect x="6" y="9" width="5.5" height="3" rx=".6"/>'),
  alT: ic('<path d="M2 2.5h12"/><rect x="4" y="4.5" width="3" height="9" rx=".6"/><rect x="9" y="4.5" width="3" height="5.5" rx=".6"/>'),
  alM: ic('<path d="M2 8h12"/><rect x="4" y="3" width="3" height="10" rx=".6"/><rect x="9" y="5" width="3" height="6" rx=".6"/>'),
  alB: ic('<path d="M2 13.5h12"/><rect x="4" y="2.5" width="3" height="9" rx=".6"/><rect x="9" y="6" width="3" height="5.5" rx=".6"/>'),
  distH: ic('<path d="M2.5 2v12M13.5 2v12"/><rect x="6.5" y="4.5" width="3" height="7" rx=".6"/>'),
  distV: ic('<path d="M2 2.5h12M2 13.5h12"/><rect x="4.5" y="6.5" width="7" height="3" rx=".6"/>'),
  center: ic('<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><rect x="6" y="6" width="4" height="4" rx=".6"/>'),
  guides: ic('<rect x="2" y="3" width="12" height="10" rx="1"/><rect x="4.5" y="5.2" width="7" height="5.6" stroke-dasharray="1.5 1.5"/>'),
  marker: ic('<path d="M4 2.5h8v7l-4 4-4-4z"/>'),
  graph: ic('<path d="M2 13.5h12M2 2.5v11"/><path d="M3.5 11.5C6 11.5 6 4 8.5 4s3 3 5 3"/>'),
  blade: ic('<path d="M8 1.5v13"/><path d="M3 5l3 3-3 3M13 5l-3 3 3 3"/>'),
  magnet: ic('<path d="M3.5 2.5v5a4.5 4.5 0 0 0 9 0v-5M3.5 5.5h3M9.5 5.5h3M6.5 2.5v5a1.5 1.5 0 0 0 3 0v-5"/>'),
  minus: ic('<path d="M3.5 8h9"/>'),
  prev: ic('<path d="M10 3.5 5.5 8l4.5 4.5"/>'),
  next: ic('<path d="M6 3.5 10.5 8 6 12.5"/>'),
  audio: ic('<path d="M2.5 6.5v3M5 4.5v7M7.5 2.5v11M10 5v6M12.5 7v2"/>'),
  video: ic('<rect x="1.5" y="3.5" width="9.5" height="9" rx="1.5"/><path d="M11 7l3.5-2v6L11 9"/>'),
  play2: '<svg class="ico" viewBox="0 0 16 16"><path d="M5.5 4v8l6.5-4z" fill="currentColor"/></svg>',
  image: ic('<rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="6" cy="6.5" r="1.2"/><path d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3"/>'),
  upload: ic('<path d="M8 11V2.5M5 5.5l3-3 3 3M2.5 10v3.5h11V10"/>'),
  cube: ic('<path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5z"/><path d="M2.5 5 8 8.2 13.5 5M8 8.2v6"/>'),
  world: ic('<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2 1.8 2.6 4 2.6 6S10 12.2 8 14c-2-1.8-2.6-4-2.6-6S6 3.8 8 2"/>'),
  model: ic('<path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5z"/><path d="M2.5 5 8 8.2 13.5 5M8 8.2v6"/><circle cx="8" cy="8.2" r="1.3" fill="currentColor"/>'),
  camera: ic('<rect x="1.5" y="4.5" width="9" height="7" rx="1.5"/><path d="M10.5 7.2l4-2v5.6l-4-2"/>'),
};
ICON.shape3d = ICON.cube;

// ---------- history ----------
// Each undo step is the project as text. A picture, sound or model file in it (its data, often megabytes) is kept
// once, outside the steps, and each step names it, so a long edit of a big photo does not hold a copy of the photo
// per step (a page that holds too much is closed by the browser, and the Mac app shows it again from scratch).
let hist = [], hi = -1, dirty = false, editRevision = 0, documentRevision = 0, contentRevision = 0;
const BIG = new Map(), BIGMARK = '\uE000';
// a big file's name in the steps: its length, its ends and bits from all through it, so two files of one size that
// start and end alike (two raw photos from one camera) stay apart
const BIGNAME = new Map();
function bigKey(x) {
  let k = BIGNAME.get(x); if (k) return k;
  k = `${x.length}:${x.slice(-40)}:${x.slice(48, 88)}`; for (let i = 1; i < 16; i++) { const p = Math.floor(x.length * i / 16); k += x.slice(p, p + 12); }
  // two different files that still look alike there get names of their own
  if (BIG.has(k) && BIG.get(k) !== x) k += ':' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  BIGNAME.set(x, k); return k;
}
function snapshot(P = S) {
  const put = [];
  for (const bag of [P.assets, P.sounds, P.fonts, P.stills]) if (bag && typeof bag === 'object') for (const v of Object.values(bag)) {
    if (!v || typeof v !== 'object') continue;
    for (const k of ['src', 'data', 'url', 'rawSrc']) { const x = v[k]; if (typeof x !== 'string' || x.length < 8192) continue;
      const key = bigKey(x); BIG.set(key, x); put.push([v, k, x]); v[k] = BIGMARK + key; }
  }
  try { return JSON.stringify(P); } finally { for (const [v, k, x] of put) v[k] = x; }
}
// a step back as a project, with its files' data in place again
function fromSnapshot(str) {
  const P = JSON.parse(str);
  for (const bag of [P.assets, P.sounds, P.fonts, P.stills]) if (bag && typeof bag === 'object') for (const v of Object.values(bag)) {
    if (!v || typeof v !== 'object') continue;
    for (const k of ['src', 'data', 'url', 'rawSrc']) if (typeof v[k] === 'string' && v[k][0] === BIGMARK) v[k] = BIG.get(v[k].slice(1)) ?? '';
  }
  return P;
}
// the data no step names any more is let go of now and then
function tidyBig() {
  if (BIG.size < 2 || (typeof Guides !== 'undefined' && Guides.inDemo)) return;   // a demo's sandbox: your own steps are set aside
  const used = new Set(), re = /\uE000([^"]+)"/g;
  // the named versions (history.js) keep theirs too
  const kept = typeof HistoryPanel !== 'undefined' ? HistoryPanel.versions().map(v => v.snap) : [];
  for (const h of [...hist, snapshot(), ...kept]) for (const m of h.matchAll(re)) used.add(m[1]);
  for (const k of [...BIG.keys()]) if (!used.has(k)) BIG.delete(k);
  for (const [x, k] of [...BIGNAME]) if (!BIG.has(k)) BIGNAME.delete(x);
}
let commits = 0;
function commit() {
  if (relinkOrphans()) render();
  const s = snapshot();
  if (hist[hi] === s) return;
  hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 150) hist.shift(); hi = hist.length - 1;
  if (++commits % 25 === 0) { tidyBig(); tidyVideoCaches(); tidySoundCaches(); tidyImageDecodeCaches(); }
  if (typeof Keep !== 'undefined') Keep.later();
  if (hist.length > 1) setDirty(true);
  updateHistoryButtons();
}
function undoRedo(d) {
  const n = hi + d; if (n < 0 || n >= hist.length) return;
  // the mode stays as it is: undo changes the work, not where you are
  const mode = S.mode; hi = n; S = fromSnapshot(hist[hi]); S.mode = mode; if (!cur()) sel = null; selKey = null; selKeys = []; setDirty(true);
  refresh(true, false); updateHistoryButtons();
  if (mode === 'model' && typeof Modeler !== 'undefined') Modeler.relink();
}
function updateHistoryButtons() { $('#undo').disabled = hi <= 0; $('#redo').disabled = hi >= hist.length - 1; }
function resetHistory() { documentRevision++; BIG.clear(); hist = [snapshot()]; hi = 0; updateHistoryButtons(); if (typeof Keep !== 'undefined') Keep.later(); }

// ---------- layers panel ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// layer icons take the layer's colour, unless it is too dark to see on the panel
function iconColor(L) { const c = resolveColor(L.type === 'arc' || L.type === 'wave' ? L.p.stroke : L.p.fill), [r, g, b] = hex(c);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < .25 ? '#8b8b98' : c; }
function renderLayers() {
  const list = $('#layerList');
  if (!S.layers.length) { list.innerHTML = '<div class="empty">No layers yet.<br>Add a shape from the toolbar.</div>'; return; }
  const ss = selIds();
  list.innerHTML = [...S.layers].reverse().filter(L => !groupOf(L)?.closed).map(L => `
    <div class="layer ${ss.has(L.id) ? 'sel' : ''} ${L.hidden ? 'off' : ''} ${L.id === freshLayer ? 'fresh' : ''} ${groupOf(L) ? 'child' : ''}" data-id="${L.id}" draggable="true">
      ${L.type === 'group' ? `<button class="ib fold ${L.closed ? '' : 'open'}" data-act="fold" title="${L.closed ? 'Expand' : 'Collapse'}">${ICON.chev}</button>` : ''}
      <span class="lt" style="color:${iconColor(L)}">${ICON[L.type]}</span>
      <span class="ln">${esc(L.name)}</span>
      ${L.type === 'camera' && S.defaultCam === L.id ? '<span class="ldft" title="The default camera">Default</span>' : ''}
      ${Object.keys(L.keys).length ? '<span class="lk" title="Animated">' + ICON.key + '</span>' : ''}
      <button class="ib solo ${L.solo ? 'is-on' : ''}" data-act="solo" title="${L.solo ? 'Stop soloing' : 'Solo: see only this while you work'}">S</button>
      <button class="ib ${L.locked ? 'is-on' : ''}" data-act="lock" title="${L.locked ? 'Unlock' : 'Lock'}">${L.locked ? ICON.lock : ICON.unlock}</button>
      <button class="ib" data-act="vis" title="${L.hidden ? 'Show' : 'Hide'}">${L.hidden ? ICON.eyeOff : ICON.eye}</button>
    </div>`).join('');
  freshLayer = null;
}
$('#layerList').addEventListener('click', e => {
  const row = e.target.closest('.layer'); if (!row) return;
  const L = S.layers.find(l => l.id === +row.dataset.id), act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'vis') L.hidden = !L.hidden; else if (act === 'lock') L.locked = !L.locked; else if (act === 'solo') { toggleSolo([L]); return; }
  else if (act === 'fold') L.closed = !L.closed;
  else if (e.metaKey || e.ctrlKey) { const ids = [...selIds()], on = ids.includes(L.id); setSelection(on ? ids.filter(i => i !== L.id) : [...ids, L.id], on ? sel : L.id); }
  else if (e.shiftKey && cur()) { const order = [...S.layers].reverse().map(l => l.id), a = order.indexOf(sel), b = order.indexOf(L.id);
    setSelection(order.slice(Math.min(a, b), Math.max(a, b) + 1), sel); }
  else setSelection([L.id]);
  refresh();
});
$('#layerList').addEventListener('dblclick', async e => {
  const row = e.target.closest('.layer'); if (!row) return;
  const L = S.layers.find(l => l.id === +row.dataset.id);
  const n = await UI.prompt('Rename layer', L.name, 'Rename'); if (n) { L.name = n; refresh(); }
});
let dragRow = null;
$('#layerList').addEventListener('dragstart', e => { dragRow = +e.target.closest('.layer')?.dataset.id; e.dataTransfer.effectAllowed = 'move'; });
$('#layerList').addEventListener('dragover', e => { e.preventDefault(); document.querySelectorAll('.layer.drop').forEach(r => r.classList.remove('drop')); e.target.closest('.layer')?.classList.add('drop'); });
$('#layerList').addEventListener('drop', e => {
  if (!dragRow) return; e.preventDefault(); const to = +e.target.closest('.layer')?.dataset.id; if (!dragRow || !to || to === dragRow) return;
  const from = S.layers.findIndex(l => l.id === dragRow), L = S.layers.splice(from, 1)[0];
  S.layers.splice(S.layers.findIndex(l => l.id === to) + 1, 0, L); // the line is on the target row's top edge: land just in front of it
  // dropped among a group's layers it joins that group; dropped anywhere else it leaves its group
  const T = S.layers.find(l => l.id === to);
  if (L.type !== 'group') { if (T.parent != null) L.parent = T.parent; else delete L.parent; }
  dragRow = null; tidyGroups(); refresh();
});
function duplicate() {
  const ls = selLayers(); if (!ls.length) return; const copies = [], made = new Map();
  for (const L of ls) {
    const c = JSON.parse(JSON.stringify(L)); c.id = uid++; made.set(L.id, c); c.name = L.name + ' copy'; c.p.x += 40; c.p.y += 40;
    for (const k of ['x', 'y']) (c.keys[k] || []).forEach(q => q.v += 40);
    S.layers.splice(S.layers.indexOf(L) + 1, 0, c); copies.push(c.id);
    // a group's copy gets copies of its layers (moved with the copied box, so left where they were)
    if (L.type === 'group') for (const K of groupKids(L)) { const k = JSON.parse(JSON.stringify(K)); k.id = uid++; made.set(K.id, k); k.parent = c.id; S.layers.push(k); }
  }
  // links between layers point at the copies when both were copied (window.ON_COPIES: each is told old id to copy)
  for (const f of window.ON_COPIES || []) f(made);
  tidyGroups(); setSelection(copies); freshLayer = copies.at(-1); refresh(); status(ls.length > 1 ? `Duplicated ${ls.length} layers` : 'Duplicated ' + ls[0].name);
}
function removeLayer() { const ls = selLayers(); if (!ls.length) return; const gone = new Set(ls.filter(l => l.type === 'group').map(l => l.id));
  S.layers = S.layers.filter(l => !ls.includes(l) && !gone.has(l.parent)); tidyGroups(); setSelection([]); refresh();
  status(ls.length > 1 ? `Deleted ${ls.length} layers` : 'Deleted ' + ls[0].name); }

// ---------- properties panel ----------
const TEXT_ALIGNS = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['justify', 'Justify']];
// Small capitals: the small letters drawn as capitals a little lower than the big ones, in the font's own small capitals
// where it has them (fonts.js)
const TEXT_CASES = [['none', 'As typed'], ['upper', 'UPPERCASE'], ['lower', 'lowercase'], ['title', 'Title Case'], ['small', 'Small Capitals']];
// A font file the user adds (.ttf, .otf, .woff, .woff2): kept in the project, and given to the selected text.
const fontPicker = Object.assign(document.createElement('input'), { type: 'file', accept: '.ttf,.otf,.woff,.woff2' });
fontPicker.onchange = async () => {
  const f = fontPicker.files[0]; fontPicker.value = ''; if (!f) return;
  try {
    const added = await Fonts.addFile(f);
    S.fonts = [...(S.fonts || []).filter(x => x.name !== added.name), added];
    const L = cur(); if (L?.type === 'text') L.p.font = added.name;
    refresh(); status(`Added the font ${added.name}`);
  } catch (e) { UI.alert('Could not add ' + f.name, 'It is not a font this browser can read.'); }
};
Fonts.onLoad(() => render());
const WEIGHTS = [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']];
const BLENDS = [['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten'],
  ['color-dodge', 'Color dodge'], ['color-burn', 'Color burn'], ['hard-light', 'Hard light'], ['soft-light', 'Soft light'], ['difference', 'Difference'],
  ['exclusion', 'Exclusion'], ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Color'], ['luminosity', 'Luminosity'], ['lighter', 'Add']];
const fmt = v => +(+v).toFixed(2);
let propsFor = null, propsTab = null;
// another layer or tab in the inspector: its rows rise into place (style.css, not when calm)
let swapT; function swapIn(el) { el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap'); clearTimeout(swapT); swapT = setTimeout(() => el.classList.remove('swap'), 320); }
// the align bar: one layer aligns to the canvas, several to each other; centre moves the whole selection
function alignHTML(n) {
  const b = (how, icon, tip) => `<button class="ib" data-align="${how}" title="${tip}">${ICON[icon]}</button>`, rel = n > 1 ? 'the selection' : 'the canvas';
  return `<div class="sec"><div class="sech">Align</div><div class="alignbar">
    ${b('left', 'alL', `Align left to ${rel}  ⌥A`)}${b('hcenter', 'alC', `Centre horizontally on ${rel}  ⌥H`)}${b('right', 'alR', `Align right to ${rel}  ⌥D`)}<i></i>
    ${b('top', 'alT', `Align top to ${rel}  ⌥W`)}${b('vcenter', 'alM', `Centre vertically on ${rel}  ⌥V`)}${b('bottom', 'alB', `Align bottom to ${rel}  ⌥S`)}
    ${n > 2 ? `<i></i><button class="ib" data-dist="x" title="Distribute horizontally  ⌥⇧H">${ICON.distH}</button><button class="ib" data-dist="y" title="Distribute vertically  ⌥⇧V">${ICON.distV}</button>` : ''}</div>
    <div class="btnrow"><button class="tb small" data-center="xy">${ICON.center}<span>Centre on canvas</span></button>
      <button class="tb small" data-center="x" title="Centre horizontally on the canvas">↔</button><button class="tb small" data-center="y" title="Centre vertically on the canvas">↕</button></div></div>`;
}
// what only means something in a film, left out of a picture's Design panel
const MOVING_GROUPS = ['Physics', 'Clip', 'Vertical short', 'Echo', 'Changing words'];
function renderProps() {
  const L = cur(), Pn = $('#props');
  if (!L) { propsFor = null;
    Pn.innerHTML = `<div class="ph"><span>Animations</span></div><p class="note lead">Drag an animation onto a layer on the canvas, or onto a layer's row in the timeline to drop it at that moment. Select a layer to edit its properties.</p>${presetsHTML()}`; return; }
  const SL = selLayers();
  if (SL.length > 1) {                                       // several layers: what they can do together
    propsFor = null;
    Pn.innerHTML = `<div class="ph"><span>${SL.length} layers</span><span class="spacer"></span>
      <button class="ib" data-cmd="dup" title="Duplicate all (⌘D)">${ICON.dup}</button><button class="ib" data-cmd="del" title="Delete all (⌫)">${ICON.trash}</button></div>
      ${alignHTML(SL.length)}
      ${(window.MULTI_PANEL || []).map(f => f(SL) || '').join('')}
      <div class="sec"><div class="sech">Selected</div><div class="sellist">${SL.slice().reverse().map(M => `<button class="selitem" data-only="${M.id}" title="Select only this layer"><span class="lt" style="color:${iconColor(M)}">${ICON[M.type]}</span>${esc(M.name)}</button>`).join('')}</div>
      <p class="note">Shift-click or ⌘-click layers to add or remove them. Drag on empty canvas to box-select. ⌘A selects all.</p></div>`;
    return;
  }
  const o = unlinked(L, time), list = PROPS[L.type], still = S.mode === 'image';
  // a picture has no time: no Animate tab, no in and out, nothing that only moves or plays
  if (still && tab === 'anim') tab = 'props';
  let h = `<div class="ph ${propsFor !== L.id ? 'enter' : ''}"><span class="lt" style="color:${iconColor(L)}">${ICON[L.type]}</span>
    <input class="pname" data-name value="${esc(L.name)}" spellcheck="false">
    <button class="ib" data-cmd="dup" title="Duplicate (⌘D)">${ICON.dup}</button><button class="ib" data-cmd="del" title="Delete (⌫)">${ICON.trash}</button></div>
    ${still ? '' : `<div class="tabs"><button class="tab ${tab === 'props' ? 'on' : ''}" data-tab="props">Design</button><button class="tab ${tab === 'anim' ? 'on' : ''}" data-tab="anim">Animate</button></div>`}`;
  if (tab === 'props') {
    const bl = BLENDS.find(b => b[0] === (L.blend || 'source-over'))[1];
    h += `<div class="sec"><div class="sech">Layer</div><div class="grid">
      <div class="row wide"><label>Blend</label><button class="selectbtn" data-menu="blend"><span>${bl}</span>${ICON.chev}</button></div>
      ${linkable(L) && (L.p.link || linkCandidates(L).length) ? `<div class="row wide"><label>Follows</label><button class="selectbtn" data-menu="link" title="Move, turn and grow with another layer, which can be anywhere in the stack"><span>${esc(linkOf(L)?.name || 'Nothing')}</span>${ICON.chev}</button></div>` : ''}
      ${still ? '' : `<div class="row"><label data-scrub="${1 / FPS}">In</label><input data-lt="in" value="${lin(L).toFixed(2)}" inputmode="decimal"><em class="unit">s</em></div>
      <div class="row"><label data-scrub="${1 / FPS}">Out</label><input data-lt="out" value="${lout(L).toFixed(2)}" inputmode="decimal"><em class="unit">s</em></div>`}
      ${L.type === 'video' ? `<div class="row wide"><label data-scrub="${1 / FPS}">Source in</label><input data-lt="vin" value="${(L.p.vin || 0).toFixed(2)}" inputmode="decimal"><em class="unit">s</em></div>` : ''}
      ${L.type === 'image' || L.type === 'video' ? `<div class="btnrow wide"><button class="tb small" data-cmd="flipx">Flip H</button><button class="tb small" data-cmd="flipy">Flip V</button><button class="tb small" data-cmd="fitcanvas" title="Resize the canvas to this image at full resolution">Fit canvas</button></div>` : ''}
      </div></div>` + alignHTML(1);
    for (const [g, keys] of GROUPS) {
      const ks = keys.filter(k => list.includes(k)); if (!ks.length) continue;
      if (still && MOVING_GROUPS.includes(g)) continue;
      if (g === 'Constraints' && !(groupOf(L)?.p.frame && (groupOf(L).p.layout || 'none') === 'none')) continue;
      if (g === 'Blend' && !L.p.blendA) continue;
      if (window.GROUP_SHOW?.[g] && !window.GROUP_SHOW[g](L)) continue;
      const secAt = h.length;
      h += `<div class="sec"><div class="sech">${g}</div><div class="grid">`;
      if (g === 'Camera' && L.type === 'camera') { const dft = S.defaultCam === L.id, many = S.layers.filter(M => M.type === 'camera').length > 1;
        h += `<div class="btnrow wide"><button class="tb small${dft ? ' on' : ''}" data-cmd="defaultcam" title="${dft ? 'Stop using it as the default camera' : 'Film through it unless a shorter camera clip cuts in'}">${dft ? '★ Default camera' : 'Make it the default camera'}</button></div>
          <p class="note wide">${dft ? 'It films unless a shorter camera clip cuts in over it.' : many ? 'With no default, the top camera on screen films.' : 'Make it the default and it films even when you add more cameras.'}</p>`; }
      if (g === 'Vertical short') h += `<div class="btnrow wide"><button class="tb small" data-cmd="makeshort" title="A 9:16 frame, black behind, this across the middle and a caption above it">Make a vertical short with this</button></div>`;
      if (g === 'Adjust') h += `<div class="row wide"><label>Look</label><button class="selectbtn" data-menu="look"><span>Apply a look…</span>${ICON.chev}</button></div>`;
      if (g === 'World' && L.type === 'world') { const n = Array.isArray(L.p.objects) ? L.p.objects.length : 0;
        h += `<div class="row wide"><label>Scene</label><button class="selectbtn" data-menu="worldscene"><span>${n ? `${n} prop${n > 1 ? 's' : ''} · start from…` : 'Start from a scene…'}</span>${ICON.chev}</button></div>`;
        h += `<div class="btnrow wide"><button class="tb small" data-cmd="editscene" title="Build the scene: add, move, turn and change props, and fly round it">Edit scene${n ? ` · ${n} prop${n > 1 ? 's' : ''}` : ''}</button></div>`; }
      for (const k of ks) {
        if (L.type !== 'particles' && (k === 'fill2' || k === 'gradAngle' || MIDS.includes(k)) && ((o.grad || 'none') === 'none' || o.grad === 'mesh')) continue;
        if (L.type === 'particles' && ['fireworks','warp'].includes(o.ptKind) && ['ptEmitter','ptEndSize','ptFadeIn','ptFadeOut','ptColorMode','ptLimit'].includes(k)) continue;
        // a property a module shows only when it applies (window.PROP_SHOW, keyed by the property)
        if (window.PROP_SHOW?.[k] && !window.PROP_SHOW[k](L, o)) continue;
        if (L.type !== 'particles' && MIDS.includes(k) && ((!isColor(o[k]) && !L.keys[k]?.length) || window.GRAD_NO_STOPS?.has(o.grad))) continue;
        // a fill kind with no colour stops (window.GRAD_NO_STOPS) keeps Fill 2 but offers no stops
        if (L.type !== 'particles' && k === 'fill2' && !window.GRAD_NO_STOPS?.has(o.grad) && MIDS.some(m => !isColor(o[m]) && !L.keys[m]?.length))
          h += `<div class="btnrow wide"><button class="tb small" data-cmd="addstop" title="Run the gradient through another colour on its way to Fill 2">+ Add a colour stop</button></div>`;
        if (k === 'gradAngle' && !['linear', 'conic', 'diamond'].includes(o.grad) && !(o.grad === 'radial' && o.gradMorph > 0)) continue;
        if (k === 'gradMorph' && !['linear', 'radial'].includes(o.grad)) continue;
        // turning and depth only once a flat layer is made 3D; letters only for 3D text, corners only for a cube
        if (DEPTH.includes(k) && !R3D.is3d(L)) continue;
        if (L.type === 'shape3d' && ((k === 'text' && o.shape !== 'text') || (k === 'radius' && o.shape !== 'cube'))) continue;
        // physics: only what the chosen kind uses; the scene's own settings once anything has physics
        if (PHYS.includes(k) && k !== 'phys' && (o.phys || 'none') === 'none') continue;
        if (['mass', 'vx', 'vy', 'spin', 'physAt'].includes(k) && o.phys !== 'falls') continue;
        // finishing: only what the mask, the key and the LUT in use have
        if (MASK.includes(k) && k !== 'mask' && k !== 'matte' && (o.mask || 'none') === 'none') continue;
        if ((k === 'mw' || k === 'mh' || k === 'mround') && o.mask === 'pen') continue;
        if (k === 'mround' && o.mask !== 'rect') continue;
        if (KEYP.includes(k) && k !== 'chroma' && !o.chroma) continue;
        if ((k === 'lumaCut' || k === 'lumaSoft') && (o.lumaKey || 'none') === 'none') continue;
        if (k === 'lutMix' && !o.lut) continue;
        if (k === 'vigSize' && !(o.vig > 0) && !L.keys.vig?.length) continue;
        if (Styles.SUB[k] && !(+o[Styles.SUB[k]] > 0) && !L.keys[Styles.SUB[k]]?.length) continue;
        if (k === 'mbAngle' && !o.mblur) continue;
        if (RAYS.includes(k) && k !== 'rays' && !(+o.rays > 0) && !L.keys.rays?.length) continue;
        if (k.startsWith('cp') && k !== 'cpin' && CPIN.includes(k) && !o.cpin) continue;
        if (k === 'warp' || (k === 'warpBend' && ['none', 'custom'].includes(o.warpStyle || 'none') && !L.keys.warpBend?.length)) continue;
        if ((k === 'pinX' || k === 'pinY') && !(groupOf(L)?.p.frame && (groupOf(L).p.layout || 'none') === 'none')) continue;
        if ((k === 'gmapLo' || k === 'gmapHi') && !(+o.gmap > 0) && !L.keys.gmap?.length) continue;
        if (Grade.QUAL.includes(k) && k !== 'qual' && !o.qual) continue;
        if ((k === 'ltWaveLen' || k === 'ltWaveSpeed') && !+o.ltWave && !L.keys.ltWave?.length) continue;
        if (Grade.KEEP.includes(k) && k !== 'keep' && !(+o.keep > 0) && !L.keys.keep?.length) continue;
        if (k === 'curves') { h += curvesHTML(L); continue; }
        // a section drawn by its own module (window.PANEL_HTML, keyed by the property)
        if (window.PANEL_HTML?.[k]) { h += window.PANEL_HTML[k](L, o); continue; }
        if (k === 'wheels') { h += wheelsHTML(L, o); continue; }
        if (k === 'cels') { h += typeof Cels !== 'undefined' ? Cels.html(L) : ''; continue; }
        if (Photo.CUSTOM.includes(k)) { h += Photo.html?.(k, L, o) || ''; continue; }
        if (k === 'mpts' || k === 'objects') continue;
        if (['wordTimes', 'wordStart', 'wordEvery', 'wordMove', 'wordFill'].includes(k) && !o.words) continue;
        if ((k === 'wordStart' || k === 'wordEvery') && String(o.wordTimes || '').trim()) continue;
        if ((k === 'fitPad' && !o.fit) || (k === 'followMix' && !o.follow)) continue;
        if (Bend.KEYS.includes(k) && Bend.hidden(k, o, L)) continue;
        if (FRAMEP.includes(k) && k !== 'frame' && !o.frame) continue;
        if (k === 'vmode' && !(S.vmodes?.length > 1)) continue;
        // Slow motion only matters on a clip that is slowed down (or ramps)
        if (k === 'tween' && !((o.speed ?? 100) < 100 || L.keys.speed?.length || L.p.tween !== 'none')) continue;
        if (k === 'keepPitch' && !((o.speed ?? 100) !== 100 || L.keys.speed?.length || L.p.keepPitch)) continue;
        if (k === 'lensFill' && !(+o.lensBend || L.keys.lensBend?.length)) continue;
        if (LGRID.includes(k) && (!o.frame || (k !== 'lgKind' && (o.lgKind || 'none') === 'none') || (k === 'lgSize' && o.lgKind !== 'grid') || (k !== 'lgKind' && k !== 'lgSize' && o.lgKind === 'grid'))) continue;
        if (['gap', 'pad', 'alignItems', 'hug'].includes(k) && (o.layout || 'none') === 'none') continue;
        if (k === 'fopacity' && !o.ffill && !L.keys.fopacity?.length) continue;
        if ((k === 'frostTint' || k === 'frostEdge') && !(+o.frost > 0) && !L.keys.frost?.length) continue;
        if (L.type === 'world' && World.FIELDS.includes(k) && !World.shows(k, o, !!L.keys[k]?.length)) continue;
        const anim = ANIM.includes(k), here = L.keys[k]?.some(x => near(x.t, kidT(L, time))), keyed = L.keys[k]?.length,
          v = Physics.SCENE.includes(k) ? S[k] ?? SCENE_DEFAULTS[k] : o[k];
        const fx = FIX_OF[k], isFixed = fixed(L, k);
        const kb = anim ? `<button class="kf ${keyed ? 'has' : ''} ${here ? 'here' : ''}" data-key="${k}" title="${here ? 'Remove keyframe' : 'Add keyframe at playhead'}"${isFixed ? ' disabled' : ''}>${here ? ICON.key : ICON.keyOff}</button>` : '<span class="kf"></span>';
        let field;
        if (k === 'grad') field = `<button class="selectbtn" data-menu="grad"><span>${(GRADS.find(g => g[0] === (v || 'none')) || GRADS[0])[1]}</span>${ICON.chev}</button>`;
        else if (COLORS.includes(k)) { const linked = !L.keys[k]?.length && varName(L.p[k]);
          const cv = v || (NOCOLOR.includes(k) ? '' : o.fill); field = `<button class="swatch${linked ? ' linked' : ''}" data-color="${k}"><i style="background:${cv || 'transparent'}"></i><span>${linked ? '--' + linked : cv ? cv.toUpperCase() : 'None'}</span></button>`; }
        else if (typeof FLAGS !== 'undefined' && FLAGS.has(k)) field = `<button class="switch ${v ? 'on' : ''}" data-cmd="${k}"><span>${v ? 'On' : 'Off'}</span><i></i></button>`;
        else if (k === 'text' || k === 'retype' || k === 'pathd' || k === 'cdata' || window.TEXT_AREAS?.has(k)) field = `<textarea data-p="${k}" rows="${window.TEXT_AREAS?.get(k) || 2}" spellcheck="false"${k === 'pathd' ? ' class="mono"' : ''}>${esc(v)}</textarea>`;
        else if (TEXT_P.includes(k)) field = `<input type="text" data-p="${k}" value="${esc(v ?? '')}" spellcheck="false"${k === 'words' ? ' placeholder="make it | ask Flash | ship it"' : k === 'wordTimes' ? ' placeholder="1.25, 1.75 or 2:1, 2:3"' : k === 'fit' || k === 'follow' ? ' placeholder="a layer\'s name"' : ''}>`;
        else if (k === 'pfill') field = `<button class="switch ${v ? 'on' : ''}" data-cmd="pfill"><span>${v ? 'On' : 'Off'}</span><i></i></button>`;
        // any weight, typed, dragged or keyed; the named ones a click away
        else if (k === 'weight') field = `<input data-p="weight" value="${Math.round(+v || 400)}" inputmode="decimal" spellcheck="false" style="--n:4"><button class="selectbtn weightname" data-menu="weight" title="Pick a named weight"><span>${WEIGHTS.find(w => w[0] == Math.round(+v))?.[1] || 'Between'}</span>${ICON.chev}</button>`;
        else if (k === 'warpStyle') field = `<button class="selectbtn" data-menu="warpStyle"><span>${esc((typeof Warp !== 'undefined' && Warp.STYLES.find(x => x[0] === (v || 'none'))?.[1]) || 'Off')}</span>${ICON.chev}</button>`;
        else if (k === 'tstyle') field = typeof TextStyles !== 'undefined' ? TextStyles.field(L) : '';
        else if (k === 'vmode') field = `<button class="selectbtn" data-menu="vmode"><span>${esc(v && S.vmodes?.includes(v) ? v : `The document's (${activeMode()})`)}</span>${ICON.chev}</button>`;
        else if (k === 'font') field = `<button class="selectbtn" data-menu="font"><span style="font-family:${esc(Fonts.stack(v))}">${esc(v || 'Inter')}</span>${ICON.chev}</button>`;
        else if (k === 'lumaKey') field = `<button class="selectbtn" data-menu="lumaKey"><span>${(LUMA_KINDS.find(x => x[0] === (v || 'none')) || LUMA_KINDS[0])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'mask' || k === 'matte' || k === 'lut') field = `<button class="selectbtn" data-menu="${k}"><span>${esc(k === 'lut' ? v || 'None' : ((k === 'mask' ? MASK_KINDS : TRACK_MATTES).find(x => x[0] === (v || 'none')) || ['', 'None'])[1])}</span>${ICON.chev}</button>`;
        else if (k === 'minv' || k === 'chroma' || k === 'cutout' || k === 'fillBehind' || k === 'alongTurn' || k === 'mblur' || k === 'cpin' || k === 'qual' || k === 'qInvert' || k === 'qShow' || k === 'bendSmooth') field = `<button class="switch ${v ? 'on' : ''}" data-cmd="${k}"><span>${v ? 'On' : 'Off'}</span><i></i></button>`;
        else if (k === 'reverse' || k === 'mute' || k === 'keepPitch' || k === 'lensFill' || k === 'swayLoop' || k === 'rainPools' || k === 'todOn') field = `<button class="switch ${v === true || v === 'true' ? 'on' : ''}" data-cmd="${k}"${k === 'todOn' ? ' title="Set the sun by the hour, and let night fall with the stars coming out"' : ''}${k === 'keepPitch' ? ' title="Faster or slower without the voice going higher or lower"' : ''}${k === 'swayLoop' ? ' title="Fit the sway to the video, so its last frame meets its first"' : k === 'rainPools' ? ' title="The rain gathers in the low places into puddles that grow while it rains"' : ''}><span>${v ? 'On' : 'Off'}</span><i></i></button>`;
        else if (k === 'italic') field = `<button class="switch ${v ? 'on' : ''}" data-cmd="italic"><span>${v ? 'On' : 'Off'}</span><i></i></button>`;
        else if (k === 'combine') field = `<button class="selectbtn" data-menu="combine"><span>${(COMBINES.find(a => a[0] === (v || 'none')) || COMBINES[0])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'pinX' || k === 'pinY') field = `<button class="selectbtn" data-menu="${k}"><span>${((k === 'pinX' ? PIN_X : PIN_Y).find(a => a[0] === (v || '')) || ['', '?'])[1]}</span>${ICON.chev}</button>`;
        else if (Particles.CHOICES[k]) field = `<button class="selectbtn" data-menu="${k}"><span>${(Particles.CHOICES[k].find(a=>a[0]===v)||Particles.CHOICES[k][0])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'ptKind') field = `<button class="selectbtn" data-menu="ptKind"><span>${(Particles.KINDS.find(a => a[0] === v) || Particles.KINDS[0])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'ltOrder') field = `<button class="selectbtn" data-menu="ltOrder"><span>${(Letters.ORDERS.find(a => a[0] === v) || Letters.ORDERS[0])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'align') field = `<button class="selectbtn" data-menu="align"><span>${(TEXT_ALIGNS.find(a => a[0] === v) || TEXT_ALIGNS[1])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'fluteDir') field = `<button class="selectbtn" data-menu="fluteDir"><span>${(FLUTE_DIRS.find(a => a[0] === v) || FLUTE_DIRS[0])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'thing') field = `<button class="selectbtn" data-menu="thing"><span>${(THINGS.find(a => a[0] === v) || THINGS[0])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'tcase') field = `<button class="selectbtn" data-menu="tcase"><span>${(TEXT_CASES.find(a => a[0] === v) || TEXT_CASES[0])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'three') field = `<button class="switch ${v ? 'on' : ''}" data-cmd="three" title="${v ? 'Make it flat again' : 'Turn it in 3D, push it back, and let a camera move around it'}"><span>${v ? 'On' : 'Off'}</span><i></i></button>`;
        else if (k === 'hdri' || k === 'floorFinish') { const a = S.assets?.[String(v || '').replace(/^lib:/, '')];
          field = `<button class="selectbtn" data-menu="${k}"><span>${a ? esc(a.name) : k === 'hdri' ? 'None: the sky above' : 'Its own'}</span>${ICON.chev}</button>`; }
        else if (World.CHOICES[k] || FRAME_CHOICES[k]) field = `<button class="selectbtn" data-menu="${k}"><span>${((World.CHOICES[k] || FRAME_CHOICES[k]).find(x => x[0] === String(k === 'filmResponse' ? (v ?? 'legacy') : k === 'glacierRelief' ? (v ?? 'procedural') : v)) || ['', v])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'frame' || k === 'clip' || k === 'hug') field = `<button class="switch ${v ? 'on' : ''}" data-cmd="fsw" data-k="${k}"><span>${v ? 'On' : 'Off'}</span><i></i></button>`;
        else if (k === 'form') { const shaped = Array.isArray(v) && v.some(n => Math.abs(n) > 1e-4);
          field = `<span class="formbtns"><button class="tb small${typeof BlobEdit !== 'undefined' && BlobEdit.editing === L.id ? ' on' : ''}" data-cmd="blobedit" title="Drag its outline by hand (Enter, or double-click the blob)">${typeof BlobEdit !== 'undefined' && BlobEdit.editing === L.id ? 'Done' : 'Edit shape'}</button>${shaped ? '<button class="tb small" data-cmd="blobreset" title="Back to round, here">Reset</button>' : ''}</span>`; }
        else if (k === 'shape') field = `<button class="selectbtn" data-menu="shape"><span>${R3D.SHAPES.find(x => x[0] === v)?.[1] || v}</span>${ICON.chev}</button>`;
        else if (k === 'material') field = `<button class="selectbtn" data-menu="material"><span>${R3D.MATERIALS.find(x => x[0] === v)?.[1] || v}</span>${ICON.chev}</button>`;
        else if (k === 'phys') field = `<button class="selectbtn" data-menu="phys"><span>${(Physics.KINDS.find(x => x[0] === (v || 'none')) || Physics.KINDS[0])[1]}</span>${ICON.chev}</button>`;
        else if (k === 'walls') field = `<button class="selectbtn" data-menu="walls"><span>${(Physics.WALLS.find(x => x[0] === v) || Physics.WALLS[0])[1]}</span>${ICON.chev}</button>`;
        else field = `<input data-p="${k}" value="${fmt(v)}" inputmode="decimal" spellcheck="false" style="--n:${digits(fmt(v))}"${isFixed ? ' disabled' : ''}>`;
        const wide = ['frame', 'ffill', 'fstroke', 'clip', 'layout', 'lgKind', 'tween', 'center', 'alignItems', 'hug', 'fill', 'fill2', 'thing', ...MIDS, 'grad', 'stroke', 'warpStyle', 'tstyle', 'vmode', 'text', 'weight', 'fstretch', 'font', 'italic', 'three', 'shape', 'form', 'material', 'phys', 'walls', 'sky', 'ground', 'render', 'letterbox', 'hdri', 'floorFinish', ...World.COLORS, 'mask', 'matte', 'lut', 'keyColor', 'chroma', 'minv', 'follow', 'fit', 'style', 'hands', 'pov', ...Styles.ON, ...Styles.COLORS, 'along', 'alongTurn', 'cpin', 'qual', 'qInvert', 'qShow', 'ptKind', 'ptEmitter', 'ptColorMode', 'pinX', 'pinY'].includes(k) || window.WIDE_PROPS?.has(k) ? ' wide' : '';
        // Keeping the proportions means nothing once either side is locked.
        const lock = k === 'w' && list.includes('h') && !L.fix?.w && !L.fix?.h ? `<button class="ib aspect ${aspectLocked(L) ? 'on' : ''}" data-cmd="aspect" title="${aspectLocked(L) ? 'Aspect ratio locked: click to unlock' : 'Lock aspect ratio'}">${aspectLocked(L) ? ICON.link : ICON.unlink}</button>` : '';
        const drop = L.type !== 'particles' && MIDS.includes(k) ? `<button class="ib" data-cmd="delstop" data-k="${k}" title="Take this colour out of the gradient">${ICON.trash}</button>`
          : NOCOLOR.includes(k) && v ? `<button class="ib" data-cmd="nocolor" data-k="${k}" title="${k === 'fstroke' ? 'No border' : 'No fill'}">${ICON.trash}</button>` : '';
        const pin = fx ? `<button class="ib fix ${isFixed ? 'on' : ''}" data-fix="${fx}" title="${isFixed ? `${FIX_NAME[fx]} locked: click to unlock` : `Lock ${FIX_NAME[fx].toLowerCase()}`}">${isFixed ? ICON.lock : ICON.unlock}</button>` : '';
        const lab = (L.type === 'particles' && ({fill:'Birth / colour 1',fill2:'Mid / colour 2',mid1:'End / colour 3'})[k]) || (L.type === 'camera' && CAMERA_LABEL[k]) || (k === 'gradMorph' && o.grad === 'radial' ? 'To linear %' : LABEL[k]);
        const driven = L.ex && typeof Expr !== 'undefined' && Expr.drives(L, k);
        h += `<div class="row${wide}${isFixed ? ' fixed' : ''}${driven ? ' driven' : ''}" data-row="${k}"${driven ? ' title="Worked out by a formula under Expressions"' : ''}>${kb}<label ${field.startsWith('<input') && !isFixed ? `data-scrub="${STEP[k] || 1}"` : ''}${String(lab).length > 9 ? ` title="${esc(lab)}"` : ''}>${lab}</label>${field}${drop}${pin}${lock}</div>`;
      }
      if (g === 'Transform' && typeof Puppet !== 'undefined' && Puppet.can(L)) h += `<div class="btnrow wide"><button class="tb small${Puppet.tool?.id === L.id ? ' on' : ''}" data-puppet title="Stick pins in the layer and drag them to bend it">${Puppet.tool?.id === L.id ? 'Done with pins' : L.pins?.length ? 'Puppet pins (' + L.pins.length + ')' : 'Puppet pins'}</button>${L.pins?.length ? '<button class="tb small" data-puppet-off title="Take every pin out">Take pins out</button>' : ''}</div>`;
      if (g === 'Corner pin' && o.cpin && typeof CornerPin !== 'undefined') h += CornerPin.panel(L);
      if (g === 'Grade' && typeof WhiteBal !== 'undefined') h += WhiteBal.panel(L);
      if (g === 'Deflicker' && typeof Deflicker !== 'undefined') h += Deflicker.panel(L);
      if (g === 'Lens' && typeof Fringe !== 'undefined') h += Fringe.panel(L);
      if (g === 'Blend' && L.p.blendA) h += `<div class="btnrow wide"><button class="tb small" data-blend="release" title="Make its steps plain pen shapes that no longer follow the ends">Release blend</button></div>`;
      if (g === 'Mask' && L.type !== 'camera') h += `<div class="btnrow wide"><button class="tb small" data-pmask title="Brush where the layer shows and where it is hidden">${L.pmask?.paint?.length ? 'Paint the mask' : 'Paint a mask'}</button>${L.pmask?.paint?.length ? '<button class="tb small" data-pmask-off title="Take the painted mask off">Remove painted mask</button>' : ''}</div>`;
      if (g === 'Mask' && (o.mask || 'none') !== 'none') h += `<div class="btnrow wide"><button class="tb small${maskEditing === L.id ? ' on' : ''}" data-cmd="maskedit">${maskEditing === L.id ? 'Done editing' : 'Edit on canvas'}</button>${o.mask === 'pen' ? '<button class="tb small" data-cmd="maskclear">Clear points</button>' : ''}${typeof Track !== 'undefined' ? '<button class="tb small" data-cmd="masktrack" data-back="1" title="Make the mask follow what it is drawn round, from the playhead back to the clip\'s start">Track back</button><button class="tb small" data-cmd="masktrack" title="Make the mask follow what it is drawn round, from the playhead to the clip\'s end">Track forward</button>' : ''}</div>`;
      if (g === 'Change one colour' && o.qual) h += `<div class="btnrow wide"><button class="tb small${qualPicking === L.id ? ' on' : ''}" data-cmd="qualpick" title="Click the colour to change on the canvas">${qualPicking === L.id ? 'Click the colour on the canvas' : 'Pick the colour on the canvas'}</button></div>`;
      if (g === 'Green screen' && o.chroma) h += `<div class="btnrow wide"><button class="tb small" data-cmd="keypick" title="Pick the screen's colour from anywhere on screen">Pick the colour from the canvas</button></div>`;
      h += Photo.groupHTML?.(g, L, o) || '';
      if (g === 'Own time') h += `<p class="note">Its layers play on a clock of their own: from Start at, at Speed, over again every Loop. Key Time to freeze them or play them back. The group's own moves and fades stay on the project's time.</p>`;
      if (g === 'Warp' && typeof Warp !== 'undefined') h += Warp.panel(L);
      if (g === 'Keep one colour') h += `<div class="btnrow wide"><button class="tb small" data-cmd="keephue" title="Pick the colour to keep from anywhere on screen; the rest goes grey">Pick the colour to keep</button></div>`;
      h += '</div></div>';
      // a section none of whose settings apply here is left out, header and all
      if (!/<div class="(row|btnrow)/.test(h.slice(secAt))) h = h.slice(0, secAt);
    }
    if (typeof Reactive !== 'undefined' && !still) h += Reactive.panelHTML(L);
    if (typeof Midi !== 'undefined' && !still) h += Midi.panelHTML(L);
    if (typeof Expr !== 'undefined' && !still) h += Expr.panelHTML(L);
    if (typeof Proto !== 'undefined') h += Proto.panelHTML(L);
  } else h += presetsHTML(L);
  const other = propsFor !== L.id;
  if (propsFor !== L.id || propsTab !== tab) swapIn(Pn);
  Pn.innerHTML = h; propsFor = L.id; propsTab = tab; drawCurves(); drawWheels();
  if (other) Pn.scrollTop = 0;                               // another layer starts at its top
}
let tab = 'props';

// ---------- finishing, in the panel and on the canvas ----------
let maskEditing = null;                    // the layer whose mask the canvas is editing
function setMask(L, v) {
  L.p.mask = v;
  if (v !== 'none' && (!L.p.mw || !L.p.mh)) { const { w, h } = bounds(L, time); L.p.mw = Math.round(w * .7); L.p.mh = Math.round(h * .7); }
  maskEditing = v === 'none' ? null : L.id; refresh();
  if (v === 'pen' && !(L.p.mpts?.length >= 3)) status('Click on the canvas around what to keep: three points or more make the mask');
  else if (v !== 'none') status('Drag the mask to move it, its corners to resize it; Feather softens its edge');
}
// The key colour, picked off the screen with the layer shown unkeyed for the moment, so the screen's own colour is
// what is under the pointer.
async function pickKeyColor(L) {
  if (!('EyeDropper' in window)) return status('This browser cannot pick colours from the screen: set Key colour by hand');
  L.p.chroma = false; render();
  try { const { sRGBHex } = await new EyeDropper().open(); L.p.chroma = true; setProp(L, 'keyColor', sRGBHex.toLowerCase()); refresh(); status(`Keying out ${sRGBHex}`); }
  catch (_) { L.p.chroma = true; render(); }
}
// Change one colour: the colour to change, clicked on the canvas. The frame is drawn once more with this layer's own
// change left off, so what is picked is the colour as it was; the hue goes to Hue° and Min sat % comes down below it.
let qualPicking = null;
function qualFrom(L, x, y) {
  const was = L.p.qual; L.p.qual = false;
  const c = document.createElement('canvas'); c.width = S.w; c.height = S.h; const g = c.getContext('2d');
  try { renderScene(g, time, 1, { frame: true }); } finally { exporting = false; L.p.qual = was; }
  const [r, gg, b] = g.getImageData(Math.max(0, Math.min(S.w - 1, Math.round(x))), Math.max(0, Math.min(S.h - 1, Math.round(y))), 1, 1).data;
  const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), ch = mx - mn;
  if (ch < 10) return status('That spot has almost no colour: pick a coloured one');
  let h = mx === r ? (gg - b) / ch : mx === gg ? 2 + (b - r) / ch : 4 + (r - gg) / ch; h = Math.round((h * 60 + 360) % 360);
  L.p.qual = true; setProp(L, 'qHue', h); setProp(L, 'qSatMin', Math.max(0, Math.min(Math.round(ch / mx * 100) - 15, 15)));
  refresh(); status(`Changing ${hexOf(r, gg, b)} (hue ${h}°) and colours near it`);
}
const hexOf = (r, g, b) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
cv.addEventListener('pointerdown', e => {
  if (!qualPicking || e.button) return; const L = S.layers.find(l => l.id === qualPicking); if (!L) { qualPicking = null; return; }
  e.stopImmediatePropagation(); e.preventDefault(); const [x, y] = toCanvas(e); qualPicking = null; qualFrom(L, x, y);
}, true);
addEventListener('keydown', e => { if (qualPicking && e.key === 'Escape') { e.stopImmediatePropagation(); qualPicking = null; refresh(); status('Stopped picking'); } }, true);
// Keep one colour: the hue of a colour picked off the screen (or given) kept, everything else taken to grey
const hueOf = hx => { const [r, g, b] = hex(hx).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn; if (!c) return 0;
  let h = mx === r ? (g - b) / c : mx === g ? 2 + (b - r) / c : 4 + (r - g) / c; return Math.round((h * 60 + 360) % 360); };
function keepColor(L, color) {
  if (!(+L.p.keep > 0)) setProp(L, 'keep', 90);
  setProp(L, 'keepHue', hueOf(color)); refresh(); status(`Keeping ${color} (hue ${L.p.keepHue}°): the rest is grey`);
}
async function pickKeepColor(L) {
  if (!('EyeDropper' in window)) return status('This browser cannot pick colours from the screen: set Keep hue by hand (0 red, 120 green, 240 blue)');
  const was = L.p.keep; L.p.keep = 0; render();
  try { const { sRGBHex } = await new EyeDropper().open(); L.p.keep = was; keepColor(L, sRGBHex.toLowerCase()); } catch (_) { L.p.keep = was; render(); }
}
const lutPicker = Object.assign(document.createElement('input'), { type: 'file', accept: '.cube' });
lutPicker.onchange = async () => {
  const f = lutPicker.files[0], L = cur(); lutPicker.value = ''; if (!f) return;
  try {
    const lut = Grade.parseCube(await f.text()), name = f.name.replace(/\.cube$/i, '');
    (S.luts ||= {})[name] = lut; if (L) { L.p.lut = name; L.p.lutMix ??= 100; } refresh(); status(`Loaded the ${name} LUT (${lut.size}³)`);
  } catch (e) { UI.alert('Could not load ' + f.name, e.message); }
};

// A layer's look as a 3D LUT (.cube), for another program to grade the same way: every colour of an N x N x N lattice
// put through what the layer does to colour, in the order it does it (the grade and colour wheels, curves, keep one
// colour, change one colour, tone, vibrance and the colour mixer, then its own LUT). What depends on where a pixel is
// or what is round it (developing's light and detail, the vignette, local adjustments) cannot be in a LUT, and is named.
function lookLUT(L, t = time, N = 33) {
  const o = state(L, t), w = N * N, h = N, d = new Uint8ClampedArray(w * h * 4);
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const i = (r + g * N + b * N * N) * 4; d[i] = Math.round(r / (N - 1) * 255); d[i + 1] = Math.round(g / (N - 1) * 255); d[i + 2] = Math.round(b / (N - 1) * 255); d[i + 3] = 255; }
  // vibrance and the colour mixer are the parts of developing that look at one pixel alone
  const lut = o.lut && S.luts?.[o.lut], mixer = Photo.hslOn(o.hsl) || Math.abs(+o.vibrance || 0) > .01;
  Grade.apply(d, { ...o, chroma: false, lumaKey: 'none' }, L.p.curves, mixer ? null : lut);
  if (mixer) { Photo.develop(d, w, h, { hsl: o.hsl, vibrance: o.vibrance }); if (lut) Grade.apply(d, { lutMix: o.lutMix }, null, lut); }
  const left = [];
  if (Photo.DEV.some(k => k !== 'vibrance' && Math.abs(+o[k] || 0) > .01)) left.push("developing's light and detail");
  if (+o.vig > 0) left.push('the vignette');
  if (Photo.localOn(o)) left.push('local adjustments');
  const f = v => (v / 255).toFixed(6);
  const lines = [`TITLE "${String(L.name || 'Riptide look').replace(/"/g, "'")}"`, `# Made by Riptide from the layer ${String(L.name || '').replace(/\n/g, ' ')}`, `LUT_3D_SIZE ${N}`, 'DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MAX 1.0 1.0 1.0'];
  for (let i = 0; i < w * h; i++) lines.push(`${f(d[i * 4])} ${f(d[i * 4 + 1])} ${f(d[i * 4 + 2])}`);
  return { text: lines.join('\n') + '\n', size: N, left_out: left };
}
function saveLookLUT(L = cur()) {
  if (!L) return status('Select a layer with a grade to save its look');
  const r = lookLUT(L), name = `${(L.name || 'look').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'look'}.cube`;
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.text], { type: 'text/plain' })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  status(`Saved ${name} (${r.size}³)${r.left_out.length ? `: ${r.left_out.join(', ')} can't go in a LUT and ${r.left_out.length > 1 ? 'are' : 'is'} left out` : ''}`);
}

// Curves: one for all three channels (RGB) and one for each. Points are [x, y] from 0 to 1, the ends included.
let curveCh = 'rgb';
const CURVE_COLOR = { rgb: '#e8e8e8', r: '#ff5c5c', g: '#4cd97b', b: '#4c8dff' };
function curvesHTML(L) {
  return `<div class="curves" data-curves><div class="seg">${['rgb', 'r', 'g', 'b'].map(c => `<button data-curvech="${c}" class="${curveCh === c ? 'on' : ''}">${c === 'rgb' ? 'RGB' : c.toUpperCase()}</button>`).join('')}
    <button data-cmd="curvereset" title="Straighten this curve">Reset</button></div>
    <canvas width="456" height="456"></canvas><p class="note">Click to add a point and drag it to bend the curve. Double-click a point, or drag it off the side, to remove it.</p></div>`;
}
let curvePress = null;
const curvePts = (L, ch) => L.p.curves?.[ch] || Grade.IDENTITY;
function drawCurves() {
  const L = cur(), el = $('#props [data-curves] canvas'); if (!L || !el) return;
  const c = el.getContext('2d'), W = el.width, H = el.height;
  c.clearRect(0, 0, W, H); c.fillStyle = '#1b1b1b'; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 2; c.beginPath();
  for (let i = 1; i < 4; i++) { c.moveTo(W * i / 4, 0); c.lineTo(W * i / 4, H); c.moveTo(0, H * i / 4); c.lineTo(W, H * i / 4); }
  c.moveTo(0, H); c.lineTo(W, 0); c.stroke();
  const line = (ch, alpha) => { const T = Grade.curveTable(curvePts(L, ch)); c.strokeStyle = CURVE_COLOR[ch]; c.globalAlpha = alpha; c.lineWidth = 3; c.beginPath();
    for (let v = 0; v < 256; v++) { const x = v / 255 * W, y = H - T[v] * H; v ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); c.globalAlpha = 1; };
  for (const ch of ['rgb', 'r', 'g', 'b']) if (ch !== curveCh && !Grade.isIdentity(L.p.curves?.[ch])) line(ch, .35);
  line(curveCh, 1);
  for (const [x, y] of curvePts(L, curveCh)) { c.beginPath(); c.arc(x * W, H - y * H, 9, 0, PI * 2); c.fillStyle = '#111'; c.fill(); c.lineWidth = 3; c.strokeStyle = CURVE_COLOR[curveCh]; c.stroke(); }
}
$('#props').addEventListener('pointerdown', e => {
  const el = e.target.closest('[data-curves] canvas'), L = cur(); if (!el || !L || e.button) return;
  e.preventDefault();
  const at = ev => { const r = el.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width, 1 - (ev.clientY - r.top) / r.height]; };
  const cs = (L.p.curves ||= {}), pts = cs[curveCh] = curvePts(L, curveCh).map(p => [...p]).sort((a, b) => a[0] - b[0]);
  const [x0, y0] = at(e), r = el.getBoundingClientRect(), tol = 12 / r.width;
  let i = pts.findIndex(([x, y]) => Math.hypot(x - x0, y - y0) < tol * 1.4);
  // a second press on the same point soon after the first takes it out
  const again = curvePress && curvePress.ch === curveCh && curvePress.i === i && performance.now() - curvePress.at < 400;
  curvePress = { ch: curveCh, i, at: performance.now() };
  if (again && i > 0 && i < pts.length - 1) { pts.splice(i, 1); curvePress = null; commit(); refresh(); return; }
  if (i < 0) { i = pts.findIndex(p => p[0] > x0); if (i <= 0) i = pts.length - 1; pts.splice(i, 0, [x0, Math.max(0, Math.min(1, y0))]); }
  let off = false;
  const follow = (onMove, onUp) => { const up = () => { removeEventListener('pointermove', onMove); removeEventListener('pointerup', up); onUp(); };
    addEventListener('pointermove', onMove); addEventListener('pointerup', up); };
  follow(ev => {
    const [x, y] = at(ev), last = i === pts.length - 1;
    const lo = i ? pts[i - 1][0] + .01 : 0, hi = last ? 1 : pts[i + 1][0] - .01;
    // a middle point dragged well off the side is taken out when let go
    off = i > 0 && !last && (x < -.08 || x > 1.08 || y < -.08 || y > 1.08);
    pts[i] = [i === 0 ? Math.max(0, Math.min(hi, x)) : last ? Math.max(lo, Math.min(1, x)) : Math.max(lo, Math.min(hi, x)), Math.max(0, Math.min(1, y))];
    render(); drawCurves();
  }, () => { if (off) pts.splice(i, 1); commit(); refresh(); });
  render(); drawCurves();
});

// Colour wheels: Lift (shadows), Gamma (mids), Gain (highlights) and Offset (all of it). Drag the dot towards a
// colour to push that part of the picture to it; the field under each wheel is its brightness. Double-click a wheel
// to put it back in the middle. Each value keys like any other, so a grade can change over a shot.
const WHEEL_LABEL = { lift: 'Lift', gamma: 'Gamma', gain: 'Gain', off: 'Offset' };
function wheelsHTML(L, o) {
  return `<div class="wheels" data-wheels>${Grade.WHEEL_NAMES.map(w => `<div class="wheel">
    <canvas width="220" height="220" data-wheel="${w}" title="Drag towards a colour. Double-click to reset."></canvas>
    <div class="row"><label data-scrub="1">${WHEEL_LABEL[w]}</label><input data-p="${w}Lum" value="${fmt(o[w + 'Lum'])}" inputmode="decimal" spellcheck="false" style="--n:4"></div></div>`).join('')}
    <div class="btnrow"><button class="tb small" data-cmd="wheelsreset" title="Put all four wheels back in the middle">Reset wheels</button></div></div>`;
}
function drawWheels() {
  const L = cur(); if (!L) return; const o = state(L, time);
  document.querySelectorAll('#props [data-wheel]').forEach(el => {
    const w = el.dataset.wheel, c = el.getContext('2d'), W = el.width, R = W / 2 - 6;
    c.clearRect(0, 0, W, W);
    // the hue ring, fading to grey in the middle
    for (let a = 0; a < 360; a += 2) { c.beginPath(); c.moveTo(W / 2, W / 2); c.arc(W / 2, W / 2, R, (a - 91) * PI / 180, (a - 88) * PI / 180); c.closePath(); c.fillStyle = `hsl(${a},70%,45%)`; c.fill(); }
    const g = c.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, R); g.addColorStop(0, 'rgba(40,40,40,1)'); g.addColorStop(.75, 'rgba(40,40,40,.55)'); g.addColorStop(1, 'rgba(40,40,40,0)');
    c.fillStyle = g; c.beginPath(); c.arc(W / 2, W / 2, R, 0, PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 2; c.beginPath(); c.moveTo(W / 2 - 10, W / 2); c.lineTo(W / 2 + 10, W / 2); c.moveTo(W / 2, W / 2 - 10); c.lineTo(W / 2, W / 2 + 10); c.stroke();
    const a = (+o[w + 'Hue'] || 0) * PI / 180, r = Math.min(1, (+o[w + 'Amt'] || 0) / 100) * R;
    const x = W / 2 + Math.sin(a) * r, y = W / 2 - Math.cos(a) * r;
    c.beginPath(); c.arc(x, y, 10, 0, PI * 2); c.fillStyle = '#111'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke();
  });
}
const wheelAt = (el, ev) => { const r = el.getBoundingClientRect(), dx = (ev.clientX - r.left) / r.width - .5, dy = (ev.clientY - r.top) / r.height - .5;
  const amt = Math.min(100, Math.hypot(dx, dy) / ((r.width / 2 - 6 * r.width / el.width) / r.width) * 100);
  return { hue: ((Math.atan2(dx, -dy) * 180 / PI) + 360) % 360, amt }; };
function setWheel(L, w, { hue, amt }, fine) {
  const o = state(L, time); if (fine) amt = (+o[w + 'Amt'] || 0) + (amt - (+o[w + 'Amt'] || 0)) * .25;
  setProp(L, w + 'Hue', Math.round(hue * 10) / 10); setProp(L, w + 'Amt', Math.round(amt * 10) / 10);
}
$('#props').addEventListener('pointerdown', e => {
  const el = e.target.closest('[data-wheel]'), L = cur(); if (!el || !L || e.button) return;
  e.preventDefault(); const w = el.dataset.wheel;
  setWheel(L, w, wheelAt(el, e), e.shiftKey); render(); drawWheels();
  const move = ev => { setWheel(L, w, wheelAt(el, ev), ev.shiftKey); render(); drawWheels(); };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); refresh(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
});
$('#props').addEventListener('dblclick', e => {
  const el = e.target.closest('[data-wheel]'), L = cur(); if (!el || !L) return;
  const w = el.dataset.wheel; setProp(L, w + 'Amt', 0); setProp(L, w + 'Lum', 0); refresh();
});

// The mask on the canvas: its outline whenever its layer is selected, and its handles while it is being edited.
function maskOverlay(c, L, k) {
  const o = state(L, time); if ((o.mask || 'none') === 'none') return;
  const sc = Math.abs(o.scale) * Math.max(Math.abs(o.sx), Math.abs(o.sy)) || 1;
  c.save(); toLayer(c, o); c.strokeStyle = '#ffd84c'; c.lineWidth = 1.5 * k / sc; c.setLineDash([6 * k / sc, 4 * k / sc]);
  if (o.mask !== 'pen' || (L.p.mpts?.length || 0) >= 2) { maskPath(c, L, o); if (o.mask === 'pen' && L.p.mpts.length < 3) { c.setLineDash([]); } c.stroke(); }
  if (maskEditing === L.id) {
    c.setLineDash([]); const r = 5.5 * k / sc;
    const dots = o.mask === 'pen' ? (L.p.mpts || []).map(([x, y]) => [o.mx + x, o.my + y])
      : [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([hx, hy]) => [o.mx + hx * Math.abs(o.mw) / 2, o.my + hy * Math.abs(o.mh) / 2]);
    for (const [x, y] of dots) { c.beginPath(); c.arc(x, y, r, 0, PI * 2); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#ffd84c'; c.stroke(); }
  }
  c.restore();
}
// A press on the canvas while the mask is being edited: a handle or point under it to drag, or for a pen mask a
// new point (put into the edge it is nearest, or added at the end). False when the press is not the mask's.
function maskPress(L, px, py, k, e) {
  const o = state(L, time), [lx, ly] = local(L, px, py), sc = Math.abs(o.scale) * Math.max(Math.abs(o.sx), Math.abs(o.sy)) || 1, tol = 10 * k / sc;
  if (o.mask === 'pen') {
    const pts = (L.p.mpts ||= []), idx = pts.findIndex(([x, y]) => Math.hypot(o.mx + x - lx, o.my + y - ly) < tol);
    if (idx >= 0) {
      if (e.altKey) { pts.splice(idx, 1); commit(); refresh(); return 'done'; }
      return { mode: 'mask', what: 'pt', L, idx, x0: e.clientX, y0: e.clientY };
    }
    let ins = pts.length, best = tol;
    if (pts.length >= 3) for (let j = 0; j < pts.length; j++) {
      const [ax, ay] = pts[j], [bx, by] = pts[(j + 1) % pts.length], dx = bx - ax, dy = by - ay;
      const u = Math.max(0, Math.min(1, ((lx - o.mx - ax) * dx + (ly - o.my - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + dx * u - (lx - o.mx), ay + dy * u - (ly - o.my)); if (d < best) { best = d; ins = j + 1; }
    }
    pts.splice(ins, 0, [Math.round(lx - o.mx), Math.round(ly - o.my)]); refresh(false);
    return { mode: 'mask', what: 'pt', L, idx: ins, x0: e.clientX, y0: e.clientY, moved: true };
  }
  const w = Math.abs(o.mw), h = Math.abs(o.mh);
  for (const [hx, hy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
    if (Math.hypot(o.mx + hx * w / 2 - lx, o.my + hy * h / 2 - ly) < tol)
      return { mode: 'mask', what: 'corner', L, fx: o.mx - hx * w / 2, fy: o.my - hy * h / 2, x0: e.clientX, y0: e.clientY, moved: true };
  if (Math.abs(lx - o.mx) <= w / 2 && Math.abs(ly - o.my) <= h / 2)
    return { mode: 'mask', what: 'move', L, lx0: lx, ly0: ly, mx0: o.mx, my0: o.my, x0: e.clientX, y0: e.clientY };
  return false;
}
function maskDrag(d, px, py) {
  const L = d.L, o = state(L, time), [lx, ly] = local(L, px, py);
  if (d.what === 'pt') L.p.mpts[d.idx] = [Math.round(lx - o.mx), Math.round(ly - o.my)];
  else if (d.what === 'corner') { setProp(L, 'mx', Math.round((d.fx + lx) / 2)); setProp(L, 'my', Math.round((d.fy + ly) / 2));
    setProp(L, 'mw', Math.max(2, Math.round(Math.abs(lx - d.fx)))); setProp(L, 'mh', Math.max(2, Math.round(Math.abs(ly - d.fy)))); }
  else { setProp(L, 'mx', Math.round(d.mx0 + lx - d.lx0)); setProp(L, 'my', Math.round(d.my0 + ly - d.ly0)); }
}
// how many characters a number's field keeps for itself; its label has the rest of the row
function digits(v) { return Math.max(3, String(v ?? '').length); }
function renderPropsValues() {
  const L = cur(); if (!L || tab !== 'props') return; const o = unlinked(L, time);
  document.querySelectorAll('#props [data-p]').forEach(i => { const k = i.dataset.p;
    if (i !== document.activeElement && k !== 'text' && !TEXT_P.includes(k)) { i.value = fmt(Physics.SCENE.includes(k) ? S[k] ?? SCENE_DEFAULTS[k] : o[k]);
      const n = digits(i.value); if (i.style.getPropertyValue('--n') != n) i.style.setProperty('--n', n); } });
  document.querySelectorAll('#props [data-color]').forEach(b => { const k = b.dataset.color, v = o[k] || (NOCOLOR.includes(k) ? '' : o.fill), linked = !L.keys[k]?.length && varName(L.p[k]);
    b.classList.toggle('linked', !!linked); b.querySelector('i').style.background = v || 'transparent'; b.querySelector('span').textContent = linked ? '--' + linked : v ? v.toUpperCase() : 'None'; });
  document.querySelectorAll('#props [data-key]').forEach(b => { const k = b.dataset.key, here = L.keys[k]?.some(x => near(x.t, kidT(L, time)));
    b.classList.toggle('here', !!here); b.innerHTML = here ? ICON.key : ICON.keyOff; });
}
const Pn = $('#props');
Pn.addEventListener('input', e => {
  const L = cur(); if (!L) return;
  if (e.target.dataset.name !== undefined) { L.name = e.target.value; renderLayers(); renderTracks(); return; }
  if (e.target.dataset.lt) { const v = parseFloat(e.target.value); if (isNaN(v)) return;
    if (e.target.dataset.lt === 'vin') { L.p.vin = Math.max(0, Math.min(v, (S.assets[L.p.asset]?.dur || 0) - .05)); render(); return; }
    if (e.target.dataset.lt === 'in') L.in = Math.max(0, Math.min(v, lout(L) - 1 / FPS)); else L.out = Math.min(S.dur, Math.max(v, lin(L) + 1 / FPS));
    render(); renderTracks(); return; }
  const k = e.target.dataset.p; if (!k) return;
  if (Physics.SCENE.includes(k)) { const v = parseFloat(e.target.value); if (isNaN(v)) return; S[k] = v; render(); return; }
  if (k === 'text' || k === 'retype' || k === 'pathd' || TEXT_P.includes(k)) setProp(L, k, e.target.value);
  else { const v = parseFloat(e.target.value); if (isNaN(v)) return;
    if ((k === 'w' || k === 'h') && aspectLocked(L)) { const o = state(L, time), other = k === 'w' ? 'h' : 'w';
      if (o.w > 0 && o.h > 0 && v > 0) { setProp(L, other, Math.max(1, Math.round(v * o[other] / o[k]))); renderPropsValues(); } }
    setProp(L, k, v); }
  render(); renderTracks();
});
Pn.addEventListener('change', () => refresh());
Pn.addEventListener('keydown', e => {
  const i = e.target; if (!i.dataset?.p || i.dataset.p === 'text' || TEXT_P.includes(i.dataset.p)) return;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault();
    const s = (STEP[i.dataset.p] || 1) * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
    i.value = fmt((parseFloat(i.value) || 0) + s); i.dispatchEvent(new Event('input', { bubbles: true })); }
  if (e.key === 'Enter') { i.blur(); refresh(); }
});
UI.scrub(Pn, (input) => input.dispatchEvent(new Event('input', { bubbles: true })));
Pn.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.preset && (dragJustEnded || !cur())) { if (!dragJustEnded) status('Drag it onto a layer, or select a layer first'); return; }
  if (t.dataset.align) return alignLayer(t.dataset.align);
  if (t.dataset.center) return centerOnCanvas(t.dataset.center);
  if (t.dataset.dist) return distribute(t.dataset.dist);
  if (t.dataset.only) { setSelection([+t.dataset.only]); return refresh(true, false); }
  if (t.dataset.cmd === 'dup') return duplicate();
  if (t.dataset.cmd === 'del') return removeLayer();
  const L = cur(); if (!L) return;
  if (t.dataset.key) toggleKey(L, t.dataset.key);
  else if (t.dataset.tab) { tab = t.dataset.tab; renderProps(); }
  else if (t.dataset.cmd === 'dup') duplicate();
  else if (t.dataset.cmd === 'del') removeLayer();
  else if (t.dataset.cmd === 'flipx' || t.dataset.cmd === 'flipy') { const k = t.dataset.cmd === 'flipx' ? 'sx' : 'sy'; setProp(L, k, -state(L, time)[k]); refresh(); }
  else if (t.dataset.cmd === 'fitcanvas') fitCanvasToImage(L);
  else if (t.dataset.cmd === 'italic') { L.p.italic = !L.p.italic; refresh(); }
  else if (t.dataset.cmd === 'makeshort') makeShort(L);
  else if (t.dataset.cmd === 'defaultcam') { if (S.defaultCam === L.id) { delete S.defaultCam; status('No default camera: the top camera on screen films'); }
    else { S.defaultCam = L.id; status(`${L.name} is the default camera: it films unless a shorter camera clip cuts in`); } refresh(); }
  else if (typeof FLAGS !== 'undefined' && FLAGS.has(t.dataset.cmd)) { setProp(L, t.dataset.cmd, !L.p[t.dataset.cmd]); refresh(); }
  else if (t.dataset.cmd === 'minv' || t.dataset.cmd === 'chroma' || t.dataset.cmd === 'pfill' || t.dataset.cmd === 'cutout' || t.dataset.cmd === 'fillBehind' || t.dataset.cmd === 'alongTurn' || t.dataset.cmd === 'mblur' || t.dataset.cmd === 'bendSmooth' || t.dataset.cmd === 'cpin' || t.dataset.cmd === 'qual' || t.dataset.cmd === 'qInvert' || t.dataset.cmd === 'qShow') {
    L.p[t.dataset.cmd] = !L.p[t.dataset.cmd];
    if (t.dataset.cmd === 'cutout' && L.p.cutout) status('Cutting out the person: the first time, Riptide sets it up and downloads its model (about 170 MB)');
    refresh(); }
  else if (t.dataset.cmd === 'blobedit' && typeof BlobEdit !== 'undefined') BlobEdit.editing === L.id ? BlobEdit.leave() : BlobEdit.edit(L);
  else if (t.dataset.cmd === 'blobreset' && typeof BlobEdit !== 'undefined') BlobEdit.reset(L);
  else if (t.dataset.cmd === 'maskedit') { maskEditing = maskEditing === L.id ? null : L.id; refresh();
    if (maskEditing) status(L.p.mask === 'pen' ? 'Click to place points, drag one to move it, Alt-click one to remove it' : 'Drag the mask to move it, its corners to resize it'); }
  else if (t.dataset.cmd === 'masktrack') Track.trackMaskNow(!!t.dataset.back);
  else if (t.dataset.cmd === 'maskclear') { L.p.mpts = []; maskEditing = L.id; refresh(); status('Click on the canvas to place the mask\'s points'); }
  else if (t.dataset.cmd === 'keypick') pickKeyColor(L);
  else if (t.dataset.cmd === 'qualpick') { qualPicking = qualPicking === L.id ? null : L.id; refresh(); if (qualPicking) status('Click the colour to change, on the canvas. Esc to stop'); }
  else if (t.dataset.cmd === 'keephue') pickKeepColor(L);
  else if (t.dataset.cmd === 'wheelsreset') { for (const k of Grade.WHEELS) { if (L.keys[k]) delete L.keys[k]; L.p[k] = 0; } refresh(); }
  else if (t.dataset.cmd === 'curvereset') { if (L.p.curves) L.p.curves[curveCh] = Grade.IDENTITY.map(p => [...p]); refresh(); }
  else if (t.dataset.curvech) { curveCh = t.dataset.curvech; renderProps(); }
  else if (t.dataset.menu === 'mask') UI.menu(t, MASK_KINDS.map(([value, label]) => ({ value, label })), L.p.mask || 'none', v => setMask(L, v));
  else if (t.dataset.menu === 'matte') UI.menu(t, TRACK_MATTES.map(([value, label]) => ({ value, label })), L.p.matte || 'none', v => {
    L.p.matte = v; refresh(); const above = S.layers[S.layers.indexOf(L) + 1];
    if (v !== 'none') status(above ? `${above.name} is now ${L.name}'s matte, and is hidden` : 'Put a layer above this one to use as its matte'); });
  else if (t.dataset.menu === 'tstyle' && typeof TextStyles !== 'undefined') TextStyles.menu(t, L);
  else if (t.dataset.menu === 'warpStyle' && typeof Warp !== 'undefined') Warp.menu(t, L);
  else if (t.dataset.menu === 'lumaKey') UI.menu(t, LUMA_KINDS.map(([value, label]) => ({ value, label })), L.p.lumaKey || 'none', v => { L.p.lumaKey = v; refresh(); status(v === 'none' ? 'Luma key off' : `Taking out ${v === 'dark' ? 'the darks' : 'the brights'} of ${L.name}: Level % sets how far`); });
  else if (t.dataset.menu === 'vmode') UI.menu(t, [{ value: '', label: `The document's (${activeMode()})` }, ...(S.vmodes || []).map(m => ({ value: m, label: m }))], L.p.vmode || '',
    v => { L.p.vmode = v; refresh(); status(v ? `${L.name} shows its colours in ${v}` : `${L.name} follows the document's colour mode`); });
  else if (t.dataset.menu === 'lut')
    UI.menu(t, [{ value: '', label: 'None' }, ...Object.keys(S.luts || {}).map(n => ({ value: n, label: n })), { value: '__load', label: 'Load a .cube file…', group: 'More' }, { value: '__save', label: "Save this layer's look as a .cube file…", group: 'More' }], L.p.lut || '', v => {
      if (v === '__load') return lutPicker.click();
      if (v === '__save') return saveLookLUT(L);
      L.p.lut = v; refresh(); });
  else if (t.dataset.cmd === 'reverse' || t.dataset.cmd === 'mute' || t.dataset.cmd === 'keepPitch' || t.dataset.cmd === 'lensFill') { L.p[t.dataset.cmd] = !L.p[t.dataset.cmd]; DUCKENV.clear(); refresh(); }
  else if (t.dataset.cmd === 'swayLoop') { L.p.swayLoop = !L.p.swayLoop; refresh(); }
  else if (t.dataset.cmd === 'todOn') { L.p.todOn = !(L.p.todOn === true || L.p.todOn === 'true'); if (L.p.todOn && L.p.tod == null) L.p.tod = 15; refresh(); status(L.p.todOn ? 'The sun now follows the hour: key Hour for a day passing' : 'The sun is set by hand again'); }
  else if (t.dataset.cmd === 'rainPools') { L.p.rainPools = !L.p.rainPools; refresh(); status(L.p.rainPools ? 'The rain now gathers into puddles in the low places, growing while it rains' : 'The rain no longer gathers'); }
  else if (t.dataset.cmd === 'three') { L.p.three = !L.p.three; refresh(); status(L.p.three ? `${L.name} is 3D: turn it with Rotate X and Y, push it back with Depth` : `${L.name} is flat again`); }
  else if (t.dataset.menu === 'shape')
    UI.menu(t, R3D.SHAPES.map(([value, label]) => ({ value, label })), L.p.shape, v => { L.p.shape = v; if (v === 'text') R3D.loadFont(); refresh(); });
  else if (t.dataset.cmd === 'nocolor') { L.p[t.dataset.k] = ''; delete L.keys[t.dataset.k]; refresh(); }
  else if (t.dataset.cmd === 'fsw') { const k = t.dataset.k; L.p[k] = !L.p[k]; if (k === 'frame' && L.p.frame) { L.p.w0 = L.p.w; L.p.h0 = L.p.h; } refresh(); }
  else if (FRAME_CHOICES[t.dataset.menu]) { const k = t.dataset.menu, options=FRAME_CHOICES[k], owner=S, page=S.page;
    if(!options.length)return status('No other sequence can be placed here without a cycle.');
    UI.menu(t, options.map(([value, label]) => ({ value, label })), String(L.p[k] || options[0][0]), v => {
      if(k==='pageId') { if(S!==owner||S.page!==page||!S.layers.includes(L))return status('The sequence changed. Choose its source again.');
        try { Nest.validatePlacement(v); } catch(e) { return status(e.message); } }
      L.p[k] = v; if (k === 'layout' && v !== 'none') L.p.frame = true; refresh(); }); }
  else if (World.CHOICES[t.dataset.menu]) { const k = t.dataset.menu;
    UI.menu(t, World.CHOICES[k].map(([value, label]) => ({ value, label })), String(k === 'filmResponse' ? (L.p[k] ?? 'legacy') : k === 'glacierRelief' ? (L.p[k] ?? 'procedural') : L.p[k]), v => { L.p[k] = v; refresh();
      if (k === 'render' && v === 'path') status('Path traced: exports give every frame all its samples. See it clear up in Edit scene, Path traced view'); }); }
  else if (t.dataset.cmd === 'editscene') SceneEd.open(L);
  else if (t.dataset.menu === 'hdri' || t.dataset.menu === 'floorFinish') { const k = t.dataset.menu, kind = k === 'hdri' ? 'hdri' : 'material';
    const have = Object.entries(S.assets || {}).filter(([, a]) => a.kind === kind).map(([id, a]) => ({ value: k === 'hdri' ? id : 'lib:' + id, label: a.name }));
    UI.menu(t, [{ value: '', label: k === 'hdri' ? 'None: the sky above' : 'Its own' }, ...have,
      { value: '__import', label: k === 'hdri' ? 'Import a sky photo…' : 'Import a material from images…', hint: k === 'hdri' ? '.hdr' : 'colour, normal, roughness, AO', group: 'Import' }], L.p[k] || '',
      v => { if (v === '__import') return Library.choose(L, k === 'hdri' ? '.hdr' : 'image/*'); L.p[k] = v; refresh(); }); }
  else if (t.dataset.menu === 'worldscene')
    UI.menu(t, Object.entries(World.PRESETS).map(([value, P]) => ({ value, label: P.label, hint: P.hint })), null, v => applyWorld(L, v));
  else if (t.dataset.menu === 'material')
    UI.menu(t, R3D.MATERIALS.map(([value, label]) => ({ value, label })), L.p.material, v => { L.p.material = v; refresh(); });
  else if (t.dataset.fix) toggleFix(L, t.dataset.fix);
  else if (t.dataset.menu === 'phys')
    UI.menu(t, Physics.KINDS.map(([value, label]) => ({ value, label })), L.p.phys || 'none', v => {
      L.p.phys = v; if (v === 'falls' && !L.p.physAt) L.p.physAt = Math.max(0, +time.toFixed(2)); refresh();
      status(v === 'none' ? `${L.name} is animated by its keyframes` : v === 'fixed' ? `${L.name} is solid: falling layers land on it`
        : `${L.name} falls from ${(+L.p.physAt).toFixed(2)}s${L.type === 'figure' ? ', as a ragdoll' : ''}: press play`); });
  else if (t.dataset.menu === 'walls')
    UI.menu(t, Physics.WALLS.map(([value, label]) => ({ value, label })), S.walls || 'floor', v => { S.walls = v; refresh(); });
  else if (t.dataset.cmd === 'addstop') {
    // the new stop starts as the colour half way between its neighbours, so the gradient does not change until it is set
    const o = state(L, time), free = MIDS.find(m => !isColor(o[m]) && !L.keys[m]?.length); if (!free) return;
    const used = MIDS.filter(m => isColor(o[m])), before = used.length ? o[used.at(-1)] : o.fill;
    L.p[free] = lerp(before, o.fill2, .5); refresh(); status('Added a colour stop: pick its colour'); }
  else if (t.dataset.cmd === 'delstop') { const k = t.dataset.k; delete L.keys[k]; L.p[k] = '';
    // the stops after it close up, so they stay Via, Via 2 in order
    const left = MIDS.map(m => [L.p[m], L.keys[m]]).filter(([v, ks]) => isColor(v) || ks?.length);
    MIDS.forEach((m, i) => { L.p[m] = left[i]?.[0] ?? ''; if (left[i]?.[1]?.length) L.keys[m] = left[i][1]; else delete L.keys[m]; });
    refresh(); status('Took the colour out of the gradient'); }
  else if (t.dataset.cmd === 'aspect') { L.lockAspect = !aspectLocked(L); refresh(); status(L.lockAspect ? 'Aspect ratio locked' : 'Aspect ratio unlocked'); }
  else if (t.dataset.menu === 'look')
    UI.menu(t, Object.keys(LOOKS).map(n => ({ value: n, label: n })), null, n => { for (const [k, v] of Object.entries({ ...LOOK0, ...LOOKS[n] })) setProp(L, k, v); refresh(); status(`Look: ${n}`); });
  else if (t.dataset.color) { const k = t.dataset.color;
    UI.color(t, state(L, time)[k], c => { setProp(L, k, c); render(); renderPropsValues(); renderLayers(); },
      { vars: Object.entries(S.vars || {}), linked: varName(L.keys[k]?.length ? null : L.p[k]),
        onNew: async hex => { const name = await newColorVar(hex); if (name) { setProp(L, k, `var(--${name})`); refresh(); } return name; } }); }
  else if (t.dataset.menu === 'blend')
    UI.menu(t, BLENDS.map(([v, l]) => ({ value: v, label: l })), L.blend || 'source-over', v => { L.blend = v === 'source-over' ? undefined : v; refresh(); });
  else if (t.dataset.menu === 'grad')
    UI.menu(t, GRADS.map(([value, label]) => ({ value, label })), L.p.grad || 'none', v => {
      // A new gradient starts from the fill to the next colour along, rather than to itself.
      if (v !== 'none' && (!isColor(L.p.fill2) || L.p.fill2 === state(L, time).fill)) {
        const f = state(L, time).fill, i = PALETTE.indexOf(f);
        L.p.fill2 = PALETTE[(i + 1) % PALETTE.length] === f ? PALETTE[1] : PALETTE[(i + 1) % PALETTE.length];
      }
      L.p.gradAngle ??= 90; L.p.grad = v; refresh(); status(v === 'none' ? 'Solid fill' : `${v[0].toUpperCase() + v.slice(1)} gradient`);
    });
  else if (t.dataset.menu === 'font') {
    // the library's names, each in itself, then the menu: the project's own fonts first, and a way to add one
    Fonts.preview();
    UI.menu(t, [...Fonts.items(S.fonts || []), { value: '__add', label: 'Add a font file…', group: 'More' }], L.p.font || 'Inter', v => {
      if (v === '__add') return fontPicker.click();
      L.p.font = v; Fonts.ensure(v, L.p.weight, L.p.italic); refresh(); status(`${L.name}: ${v}`);
    }, it => it.value === '__add' ? '' : `<b style="font-family:${esc(Fonts.previewStack(it.value))};width:26px;font-weight:600">Aa</b>`);
  }
  else if (t.dataset.menu === 'combine')
    UI.menu(t, COMBINES.map(([v, l]) => ({ value: v, label: l })), L.p.combine || 'none', v => { commit(); L.p.combine = v; refresh(); });
  else if (t.dataset.menu === 'link') {
    UI.menu(t, [{ value: '', label: 'Nothing' }, ...linkCandidates(L).map(P => ({ value: String(P.id), label: P.name }))], L.p.link || '', v => {
      try { commit(); setLink(L, v ? S.layers.find(l => l.id === +v) : null); refresh(); status(v ? `${L.name} follows ${linkOf(L).name}: it moves, turns and grows with it` : `${L.name} follows nothing now`); }
      catch (e) { status(e.message); } }); }
  else if (t.dataset.menu === 'pinX' || t.dataset.menu === 'pinY') { const k = t.dataset.menu;
    UI.menu(t, (k === 'pinX' ? PIN_X : PIN_Y).map(([v, l]) => ({ value: v, label: l })), L.p[k] || '', v => { commit(); for (const X of selLayers().length ? selLayers() : [L]) X.p[k] = v; refresh(); }); }
  else if (Particles.CHOICES[t.dataset.menu]) {
    const k=t.dataset.menu; UI.menu(t,Particles.CHOICES[k].map(([value,label])=>({value,label})),L.p[k]||Particles.DEFAULTS[k],v=>{commit();L.p[k]=v;refresh();});
  }
  else if (t.dataset.menu === 'ptKind')
    UI.menu(t, Particles.KINDS.map(([v, l]) => ({ value: v, label: l })), L.p.ptKind || 'confetti', v => { commit(); Object.assign(L.p, {ptEndSize:100,ptFadeIn:-1,ptFadeOut:-1,ptColorMode:'random'}, Particles.PRESETS[v] || {}, { ptKind: v }); refresh(); status(`${L.name}: ${v}`); });
  else if (t.dataset.menu === 'ltOrder')
    UI.menu(t, Letters.ORDERS.map(([v, l]) => ({ value: v, label: l })), L.p.ltOrder || 'first', v => { commit(); L.p.ltOrder = v; refresh(); });
  else if (t.dataset.menu === 'align')
    UI.menu(t, TEXT_ALIGNS.map(([v, l]) => ({ value: v, label: l })), L.p.align || 'center', v => { L.p.align = v; refresh(); });
  else if (t.dataset.menu === 'fluteDir')
    UI.menu(t, FLUTE_DIRS.map(([v, l]) => ({ value: v, label: l })), L.p.fluteDir || 'down', v => { L.p.fluteDir = v; refresh(); });
  else if (t.dataset.menu === 'thing')
    UI.menu(t, THINGS.map(([v, l]) => ({ value: v, label: l })), L.p.thing || 'ribbon', v => { L.p.thing = v; refresh(); });
  else if (t.dataset.menu === 'tcase')
    UI.menu(t, TEXT_CASES.map(([v, l]) => ({ value: v, label: l })), L.p.tcase || 'none', v => { L.p.tcase = v; refresh(); });
  else if (t.dataset.menu === 'weight')
    UI.menu(t, WEIGHTS.map(([v, l]) => ({ value: v, label: l, hint: v })), Math.round(+state(L, time).weight), v => { setProp(L, 'weight', +v); commit(); refresh(); },
      it => `<b style="font-weight:${it.value};width:22px">Aa</b>`);
  else if (t.dataset.preset) applyPreset(L, t.dataset.preset);
});

// ---------- animation presets ----------
// Each preset writes keyframes starting at the playhead. add(prop, secondsFromStart, value, easeOutOfThisKey)
const PRESETS = {
  Entrance: {
    'Fade in': (a, o) => { a('opacity', 0, 0, 'sineOut'); a('opacity', .5, o.opacity); },
    'Pop in': (a, o) => { a('scale', 0, 0, 'back'); a('scale', .55, o.scale); a('opacity', 0, 0, 'sineOut'); a('opacity', .2, o.opacity); },
    'Rise': (a, o) => { a('y', 0, o.y + 140, 'expoOut'); a('y', .8, o.y); a('opacity', 0, 0, 'sineOut'); a('opacity', .45, o.opacity); },
    'Descend': (a, o) => { a('y', 0, o.y - 140, 'expoOut'); a('y', .8, o.y); a('opacity', 0, 0, 'sineOut'); a('opacity', .45, o.opacity); },
    'From left': (a, o) => { a('x', 0, o.x - 260, 'expoOut'); a('x', .8, o.x); a('opacity', 0, 0); a('opacity', .4, o.opacity); },
    'From right': (a, o) => { a('x', 0, o.x + 260, 'expoOut'); a('x', .8, o.x); a('opacity', 0, 0); a('opacity', .4, o.opacity); },
    'Zoom in': (a, o) => { a('scale', 0, o.scale * 2.2, 'expoOut'); a('scale', .7, o.scale); a('opacity', 0, 0, 'sineOut'); a('opacity', .4, o.opacity); },
    'Drop': (a, o) => { a('y', 0, -200, 'bounce'); a('y', 1, o.y); },
    'Flip in': (a, o) => { a('sx', 0, 0, 'back'); a('sx', .6, o.sx); },
    'Unfold': (a, o) => { a('sy', 0, 0, 'expoOut'); a('sy', .6, o.sy); },
    'Blur in': (a, o) => { a('blur', 0, 40, 'quartOut'); a('blur', .8, o.blur); a('opacity', 0, 0, 'sineOut'); a('opacity', .5, o.opacity); },
    'Spin in': (a, o) => { a('rotation', 0, o.rotation - 180, 'back'); a('rotation', .8, o.rotation); a('scale', 0, 0, 'back'); a('scale', .8, o.scale); },
    'Elastic': (a, o) => { a('scale', 0, 0, 'elastic'); a('scale', 1.1, o.scale); },
    'Squash': (a, o) => { a('sx', 0, 1.6 * o.sx, 'spring'); a('sy', 0, .3 * o.sy, 'spring'); a('sx', .9, o.sx); a('sy', .9, o.sy); a('opacity', 0, 0); a('opacity', .15, o.opacity); },
    'Swoop in': (a, o) => { a('x', 0, o.x - 320, 'expoOut'); a('x', .9, o.x); a('y', 0, o.y + 120, 'sineOut'); a('y', .9, o.y); a('rotation', 0, o.rotation - 12, 'expoOut'); a('rotation', .9, o.rotation); a('opacity', 0, 0, 'sineOut'); a('opacity', .35, o.opacity); },
    'Whip in': (a, o) => { a('x', 0, o.x + 600, 'expoOut'); a('x', .45, o.x); a('blur', 0, 30, 'expoOut'); a('blur', .45, o.blur); a('opacity', 0, 0, 'sineOut'); a('opacity', .12, o.opacity); },
    'Bloom': (a, o) => { a('scale', 0, o.scale * .6, 'expoOut'); a('scale', .9, o.scale); a('blur', 0, 18, 'quartOut'); a('blur', .7, o.blur); a('opacity', 0, 0, 'sineOut'); a('opacity', .5, o.opacity); },
    'Bounce in': (a, o) => { [[0, 0], [.3, 1.18], [.45, .92], [.6, 1.04], [.75, 1]].forEach(([t, k]) => a('scale', t, o.scale * k, 'sineInOut')); a('opacity', 0, 0, 'sineOut'); a('opacity', .15, o.opacity); },
    'Tilt in': (a, o) => { a('rotation', 0, o.rotation - 25, 'spring'); a('rotation', .9, o.rotation); a('y', 0, o.y + 60, 'expoOut'); a('y', .7, o.y); a('opacity', 0, 0, 'sineOut'); a('opacity', .3, o.opacity); },
    'Glitch in': (a, o) => { [[0, 0, 0], [.05, 1, 16], [.1, 0, -12], [.15, 1, 8], [.2, .35, -5], [.26, 1, 0]].forEach(([t, v, d]) => { a('opacity', t, v * o.opacity, 'step'); a('x', t, o.x + d, 'step'); }); },
    // letter by letter (letters.js): each comes in from where the preset says as Sweep runs 0 to 100
    ...Object.fromEntries([['Letters rise in', { ltY: 60, ltFade: 0 }], ['Letters drop in', { ltY: -80, ltFade: 0 }], ['Letters pop in', { ltScale: 0, ltFade: 0, ltSoft: 20 }],
      ['Letters spin in', { ltTurn: -90, ltScale: 30, ltY: 30, ltFade: 0 }], ['Letters fade in', { ltFade: 0, ltSoft: 50, ltOrder: 'random' }]].map(([name, from]) => [name, (a, o, L) => {
      if (L.type !== 'text') return 'Text layers only';
      if (a.real) Object.assign(L.p, { ltX: 0, ltY: 0, ltScale: 100, ltTurn: 0, ltFade: 100, ltSoft: 30, ltOrder: 'first' }, from);
      a('ltSweep', 0, 0, 'linear'); a('ltSweep', Math.min(2, .4 + String(o.text).replace(/\s/g, '').length * .04), 100); }])),
    'Typewriter': (a, o, L) => { if (L.type !== 'text') return 'Text layers only'; a('reveal', 0, 0, 'linear'); a('reveal', Math.min(2.5, String(o.text).length * .055), 1); },
    'Retype': (a, o, L) => { if (L.type !== 'text') return 'Text layers only'; if (!o.retype) return 'Set Retype to first';
      const s = String(o.text), t = String(o.retype); let n = 0; while (n < s.length && n < t.length && s[n] === t[n]) n++;
      const t1 = Math.min(2.5, s.length * .055), t2 = t1 + .7, t3 = t2 + Math.min(1.2, (s.length - n) * .04), t4 = t3 + .25;
      a('reveal', 0, 0, 'linear'); a('reveal', t1, 1, 'linear'); a('reveal', t2, 1, 'linear'); a('reveal', t3, 2, 'linear'); a('reveal', t4, 2, 'linear');
      a('reveal', t4 + Math.min(2.5, (t.length - n) * .055), 3); },
    'Draw on': (a, o, L) => { if (L.type === 'wave') { a('reveal', 0, 0, 'expoInOut'); a('reveal', 1.1, 1); return; }
    if (L.type === 'path') { a('reveal', 0, 0, 'sineInOut'); a('reveal', 1.4, 1); return; }
    if (L.type !== 'arc') return 'Arc, wave and line layers only'; a('sweep', 0, 0, 'expoInOut'); a('sweep', 1.1, o.sweep); },
  },
  // Editorial: calm, exact motion for explainers and essays. Things set in, lines are ruled, nothing bounces.
  Editorial: {
    'Set in': (a, o) => { a('y', 0, o.y + 22, 'expoOut'); a('y', .9, o.y); a('opacity', 0, 0, 'sineOut'); a('opacity', .6, o.opacity); a('blur', 0, 6, 'quartOut'); a('blur', .6, o.blur); },
    'Tracking settle': (a, o, L) => { if (L.type !== 'text') return 'Text layers only'; a('spacing', 0, o.spacing + Math.max(8, o.size * .12), 'expoOut'); a('spacing', 1.4, o.spacing); a('opacity', 0, 0, 'sineOut'); a('opacity', .7, o.opacity); },
    'Hairline': (a, o, L) => { if (!['wave', 'path', 'arc'].includes(L.type)) return 'Lines only'; a('reveal', 0, 0, 'quartInOut'); a('reveal', 1.4, 1); },
    'Slow push': (a, o) => { a('scale', 0, o.scale, 'linear'); a('scale', 8, o.scale * 1.035); },
    'Quiet out': (a, o) => { a('y', 0, o.y, 'sineIn'); a('y', .5, o.y - 12); a('opacity', 0, o.opacity, 'sineIn'); a('opacity', .5, 0); a('blur', 0, o.blur, 'sineIn'); a('blur', .5, 4); },
  },
  Emphasis: {
    'Pulse': (a, o) => { a('scale', 0, o.scale, 'sineInOut'); a('scale', .25, o.scale * 1.15, 'sineInOut'); a('scale', .5, o.scale); },
    'Heartbeat': (a, o) => { [[0, 1], [.14, 1.2], [.28, 1], [.42, 1.14], [.7, 1]].forEach(([t, s]) => a('scale', t, o.scale * s, 'sineInOut')); },
    'Shake': (a, o) => { [0, 18, -16, 12, -8, 4, 0].forEach((d, i) => a('x', i * .06, o.x + d, 'sineInOut')); },
    'Wiggle': (a, o) => { [0, 10, -9, 7, -4, 0].forEach((d, i) => a('rotation', i * .08, o.rotation + d, 'sineInOut')); },
    'Swing': (a, o) => { [0, 15, -10, 5, -5, 0].forEach((d, i) => a('rotation', i * .15, o.rotation + d, 'sineInOut')); },
    'Jello': (a, o) => { [[1, 1], [1.25, .75], [.75, 1.25], [1.15, .85], [.95, 1.05], [1, 1]].forEach(([x, y], i) => { a('sx', i * .11, o.sx * x, 'sineInOut'); a('sy', i * .11, o.sy * y, 'sineInOut'); }); },
    'Tada': (a, o) => { [[1, 0], [.9, -3], [1.1, 3], [1.1, -3], [1.1, 3], [1, 0]].forEach(([s, r], i) => { a('scale', i * .12, o.scale * s, 'sineInOut'); a('rotation', i * .12, o.rotation + r, 'sineInOut'); }); },
    'Bounce': (a, o) => { a('y', 0, o.y, 'expoOut'); a('y', .25, o.y - 90, 'bounce'); a('y', .9, o.y); },
    'Flash': (a, o) => { [1, 0, 1, 0, 1].forEach((v, i) => a('opacity', i * .12, v * o.opacity, 'step')); },
    'Letters wave': (a, o, L) => { if (L.type !== 'text') return 'Text layers only'; a('ltWave', -1, Math.round((+o.size || 40) * .15), 'linear'); },
    'Glow': (a, o) => { a('shadow', 0, o.shadow, 'sineInOut'); a('shadow', .4, 60, 'sineInOut'); a('shadow', .8, o.shadow); },
    'Gradient morph': (a, o) => { if (!['linear', 'radial'].includes(o.grad)) return 'Gradient fills only';
      a('gradMorph', 0, 0, 'easeInOut'); a('gradMorph', 1.2, 100); },
    'Color shift': (a, o) => { const nxt = PALETTE[(PALETTE.indexOf(o.fill) + 1) % PALETTE.length]; a('fill', 0, o.fill, 'sineInOut'); a('fill', .5, nxt, 'sineInOut'); a('fill', 1, o.fill); },
    'Spin 360': (a, o) => { a('rotation', 0, o.rotation, 'expoInOut'); a('rotation', 1, o.rotation + 360); },
    'Wobble': (a, o) => { [[0, 0], [-25, -5], [20, 3], [-15, -3], [10, 2], [-5, -1], [0, 0]].forEach(([d, r], i) => { a('x', i * .12, o.x + d, 'sineInOut'); a('rotation', i * .12, o.rotation + r, 'sineInOut'); }); },
    'Nod': (a, o) => { [0, 14, 0, 10, 0].forEach((d, i) => a('y', i * .18, o.y + d, 'sineInOut')); },
    'Sway': (a, o) => { [0, 4, -4, 3, -3, 0].forEach((d, i) => a('rotation', i * .7, o.rotation + d, 'sineInOut')); },
  },
  Exit: {
    'Fade out': (a, o) => { a('opacity', 0, o.opacity, 'sineIn'); a('opacity', .5, 0); },
    'Pop out': (a, o) => { a('scale', 0, o.scale, 'backIn'); a('scale', .5, 0); },
    'Sink': (a, o) => { a('y', 0, o.y, 'expoIn'); a('y', .7, o.y + 160); a('opacity', 0, o.opacity, 'sineIn'); a('opacity', .7, 0); },
    'Lift off': (a, o) => { a('y', 0, o.y, 'expoIn'); a('y', .7, o.y - 160); a('opacity', 0, o.opacity, 'sineIn'); a('opacity', .7, 0); },
    'Zoom out': (a, o) => { a('scale', 0, o.scale, 'expoIn'); a('scale', .6, o.scale * 2); a('opacity', 0, o.opacity, 'sineIn'); a('opacity', .6, 0); },
    'Blur out': (a, o) => { a('blur', 0, o.blur, 'quartOut'); a('blur', .7, 40); a('opacity', 0, o.opacity, 'sineIn'); a('opacity', .7, 0); },
    'Fall': (a, o) => { a('y', 0, o.y, 'easeIn'); a('y', .9, S.h + 400); a('rotation', 0, o.rotation, 'easeIn'); a('rotation', .9, o.rotation + 35); },
    'Spin out': (a, o) => { a('rotation', 0, o.rotation, 'backIn'); a('rotation', .7, o.rotation + 180); a('scale', 0, o.scale, 'backIn'); a('scale', .7, 0); },
    'Swoop out': (a, o) => { a('x', 0, o.x, 'expoIn'); a('x', .8, o.x + 320); a('y', 0, o.y, 'sineIn'); a('y', .8, o.y - 120); a('rotation', 0, o.rotation, 'expoIn'); a('rotation', .8, o.rotation + 12); a('opacity', .45, o.opacity, 'sineIn'); a('opacity', .8, 0); },
    'Whip out': (a, o) => { a('x', 0, o.x, 'expoIn'); a('x', .4, o.x - 600); a('blur', 0, o.blur, 'expoIn'); a('blur', .4, 30); a('opacity', .28, o.opacity, 'sineIn'); a('opacity', .4, 0); },
    'Bloom out': (a, o) => { a('scale', 0, o.scale, 'sineIn'); a('scale', .7, o.scale * 1.3); a('blur', 0, o.blur, 'sineIn'); a('blur', .7, 18); a('opacity', 0, o.opacity, 'sineIn'); a('opacity', .7, 0); },
    'Shrink': (a, o) => { a('scale', 0, o.scale, 'expoIn'); a('scale', .6, 0); a('rotation', 0, o.rotation, 'expoIn'); a('rotation', .6, o.rotation + 90); },
    'Fold up': (a, o) => { a('sy', 0, o.sy, 'expoIn'); a('sy', .5, 0); },
    'Glitch out': (a, o) => { [[0, 1, 0], [.06, .35, 6], [.11, 1, -10], [.16, 0, 14], [.21, 1, -6], [.27, 0, 0]].forEach(([t, v, d]) => { a('opacity', t, v * o.opacity, 'step'); a('x', t, o.x + d, 'step'); }); },
    'Vaporize': (a, o) => { a('vapor', 0, 0, 'sineIn'); a('vapor', 1.4, 100); },
    'Erase': (a, o, L) => { if (L.type === 'text') { a('reveal', 0, 1, 'linear'); a('reveal', .6, 0); }
      // a drawn line is erased the way the pen drew it: from its start, along its own path
      else if (L.type === 'arc' || L.type === 'path' || L.type === 'wave') { a('erase', 0, 0, 'sineInOut'); a('erase', .8, 1); } else return 'Text, arc and line layers only'; },
  },
  '3D': {
    'Flip': (a, o, L) => { if (L.type === 'camera') return 'Not for a camera'; a('rotY', 0, o.rotY, 'expoInOut'); a('rotY', .9, o.rotY + 180); },
    'Swing in': (a, o, L) => { if (L.type === 'camera') return 'Not for a camera'; a('rotX', 0, o.rotX + 90, 'back'); a('rotX', .8, o.rotX); a('opacity', 0, 0, 'sineOut'); a('opacity', .3, o.opacity); },
    'Turn in': (a, o, L) => { if (L.type === 'camera') return 'Not for a camera'; a('rotY', 0, o.rotY - 90, 'expoOut'); a('rotY', .8, o.rotY); a('opacity', 0, 0, 'sineOut'); a('opacity', .3, o.opacity); },
    'Fly in': (a, o, L) => { if (L.type === 'camera') return 'Not for a camera'; a('z', 0, o.z + 2400, 'expoOut'); a('z', 1, o.z); a('opacity', 0, 0, 'sineOut'); a('opacity', .4, o.opacity); },
    'Fly out': (a, o, L) => { if (L.type === 'camera') return 'Not for a camera'; a('z', 0, o.z, 'expoIn'); a('z', .8, o.z - 900); a('opacity', .4, o.opacity, 'sineIn'); a('opacity', .8, 0); },
    'Turntable': (a, o, L) => { if (L.type === 'camera') return 'Not for a camera'; a('rotY', -1, o.rotY, 'linear'); a('rotY', 1e3, o.rotY + 360 * Math.max(1, Math.round(S.dur / 4))); },
    'Tumble': (a, o, L) => { if (L.type === 'camera') return 'Not for a camera'; const n = Math.max(1, Math.round(S.dur / 4));
      a('rotY', -1, o.rotY, 'linear'); a('rotY', 1e3, o.rotY + 360 * n); a('rotX', -1, o.rotX, 'linear'); a('rotX', 1e3, o.rotX + 180 * n); },
    'Orbit around': (a, o, L) => { if (L.type !== 'camera') return 'Camera layers only'; a('orbit', -1, o.orbit, 'linear'); a('orbit', 1e3, o.orbit + 360); },
    'Push in': (a, o, L) => { if (L.type !== 'camera') return 'Camera layers only'; a('dolly', 0, o.dolly, 'sineInOut'); a('dolly', 2, o.dolly + S.h * .6); },
    'Pull back': (a, o, L) => { if (L.type !== 'camera') return 'Camera layers only'; a('dolly', 0, o.dolly, 'sineInOut'); a('dolly', 2, o.dolly - S.h * .8); },
    'Crane up': (a, o, L) => { if (L.type !== 'camera') return 'Camera layers only'; a('tilt', 0, o.tilt, 'sineInOut'); a('tilt', 2, o.tilt + 35); },
  },
  Figure: {
    'Walk': (a, o, L) => figureGait(a, o, L, 'walk', false),
    'Walk across': (a, o, L) => figureGait(a, o, L, 'walk', true),
    'Stroll across': (a, o, L) => figureGait(a, o, L, 'stroll', true),
    'Brisk walk across': (a, o, L) => figureGait(a, o, L, 'brisk', true),
    'Run': (a, o, L) => figureGait(a, o, L, 'run', false),
    'Jog across': (a, o, L) => figureGait(a, o, L, 'jog', true),
    'Run across': (a, o, L) => figureGait(a, o, L, 'run', true),
    'Sprint across': (a, o, L) => figureGait(a, o, L, 'sprint', true),
    'Wave hello': (a, o, L) => { if (L.type !== 'figure') return 'Figures only';
      a('shoulderR', 0, o.shoulderR, 'sineOut'); a('elbowR', 0, o.elbowR, 'sineOut');
      a('shoulderR', .35, -140, 'sineInOut');
      for (let i = 0; i < 5; i++) a('elbowR', .35 + i * .28, i % 2 ? -10 : -45, 'sineInOut');
      a('shoulderR', .35 + 5 * .28, -140, 'sineInOut'); a('shoulderR', .35 + 5 * .28 + .45, 0); a('elbowR', .35 + 5 * .28 + .45, 0); },
    'Jump': (a, o, L) => { if (L.type !== 'figure') return 'Figures only'; const up = Math.abs(o.h) * .45 * (o.scale || 1);
      const keys = (dt, pose, ease) => { for (const [j, v] of Object.entries(pose)) a(j, dt, v, ease); };
      keys(0, Figure.POSES.stand, 'sineInOut'); keys(.35, Figure.POSES.crouch, 'expoOut');
      keys(.6, { ...Figure.POSES.stand, shoulderL: 160, shoulderR: -160, hipL: -8, hipR: 8, kneeL: 20, kneeR: 20 }, 'sineInOut');
      keys(1.05, Figure.POSES.crouch, 'sineInOut'); keys(1.45, Figure.POSES.stand);
      a('y', .35, o.y, 'expoOut'); a('y', .75, o.y - up, 'sineIn'); a('y', 1.05, o.y, 'sineInOut'); },
    'Dance': (a, o, L) => figureLoop(a, o, L, 1, DANCE, .02, false),
    'Sit down': (a, o, L) => { if (L.type !== 'figure') return 'Figures only';
      for (const [j, v] of Object.entries(Figure.POSES.sit)) { a(j, 0, o[j], 'sineInOut'); a(j, .8, v); }
      a('y', 0, o.y, 'sineInOut'); a('y', .8, o.y + Math.abs(o.h) * .21 * (o.scale || 1)); },
    'Cheer': (a, o, L) => { if (L.type !== 'figure') return 'Figures only';
      for (const [j, v] of Object.entries(Figure.POSES.cheer)) { a(j, 0, o[j], 'back'); a(j, .5, v); } },
    'T-pose': (a, o, L) => { if (L.type !== 'figure') return 'Figures only'; for (const [j, v] of Object.entries(Figure.POSES.tpose)) a(j, 0, v); },
  },
  Music: {
    'Pulse to the kick': (a, o, L) => musicPreset(a, L, 'scale', 'kick', .16, 0),
    'Bounce to the bass': (a, o, L) => musicPreset(a, L, 'y', 'bass', -36, 90),
    'Shake on the snare': (a, o, L) => musicPreset(a, L, 'rotation', 'snare', 7, 0),
    'Flash on the hats': (a, o, L) => musicPreset(a, L, 'bright', 'hats', 45, 0),
    'Glow with the vocals': (a, o, L) => musicPreset(a, L, 'shadow', 'vocals', 40, 160),
    'Breathe with the song': (a, o, L) => musicPreset(a, L, 'scale', 'level', .08, 250),
    'Stop following the music': (a, o, L) => { if (!a.real) return 'Music'; delete L.react; },
  },
  Physics: {
    'Let it fall': (a, o, L) => physPreset(a, L, { phys: 'falls' }),
    'Throw it': (a, o, L) => physPreset(a, L, { phys: 'falls', vx: 900, vy: -1100, spin: 260 }),
    'Bouncy ball': (a, o, L) => physPreset(a, L, { phys: 'falls', bounce: 88, friction: 5 }),
    'Heavy and dead': (a, o, L) => physPreset(a, L, { phys: 'falls', bounce: 2, friction: 80, mass: 6 }),
    'Make it solid': (a, o, L) => physPreset(a, L, { phys: 'fixed' }),
    'No physics': (a, o, L) => physPreset(a, L, { phys: 'none' }),
  },
  'Loop (whole clip)': {
    'Float': (a, o) => loopKeys(a, 'y', 1.6, [o.y, o.y - 24]),
    'Breathe': (a, o) => loopKeys(a, 'scale', 2, [o.scale, o.scale * 1.08]),
    'Pendulum': (a, o) => loopKeys(a, 'rotation', 1.2, [o.rotation - 18, o.rotation + 18]),
    'Blink': (a, o) => loopKeys(a, 'opacity', .8, [o.opacity, o.opacity * .25]),
    'Spin': (a, o) => { a('rotation', -1, o.rotation, 'linear'); a('rotation', 1e3, o.rotation + 360 * Math.max(1, Math.round(S.dur / 3))); },
    'Orbit': (a, o) => { const r = 120, n = Math.max(1, Math.round(S.dur / 2.5)), q = S.dur / (n * 4);
      for (let i = 0; i <= n * 4; i++) { const ang = i * PI / 2; a('x', i * q, o.x + Math.round(Math.cos(ang) * r), i % 2 ? 'sineIn' : 'sineOut', true);
        a('y', i * q, o.y + Math.round(Math.sin(ang) * r), i % 2 ? 'sineOut' : 'sineIn', true); } },
    'Hue cycle': (a, o) => { const cs = [o.fill, ...PALETTE.filter(c => c !== o.fill).slice(0, 3), o.fill];
      cs.forEach((c, i) => a('fill', i * S.dur / (cs.length - 1), c, 'sineInOut', true)); },
  },
};
// Walking and running, side on and facing right: four poses a stride, each the mirror of the one two before.
const DANCE = [{ shoulderL: 150, shoulderR: -30, elbowL: 20, elbowR: -60, hipL: -10, hipR: 6, kneeL: 25, kneeR: 0, spine: -8, neck: 10 },
  { shoulderL: 40, shoulderR: -40, elbowL: -70, elbowR: 70, hipL: 0, hipR: 0, kneeL: 15, kneeR: 15, spine: 0, neck: 0 }];
const mirror = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k.endsWith('L') ? k.slice(0, -1) + 'R' : k.endsWith('R') ? k.slice(0, -1) + 'L' : k,
  k.endsWith('L') || k.endsWith('R') ? (k.startsWith('shoulder') || k.startsWith('elbow') ? -v : v) : (k === 'spine' || k === 'neck' ? -v : v)]));
// A figure's cycle, over the whole clip: a pose every quarter PERIOD (two given, then their mirror images), with the
// body bobbing BOB of its height on the in-between poses. SIDE turns it side on first.
function figureLoop(a, o, L, period, poses, bob, side = true) {
  if (L.type !== 'figure') return 'Figures only';
  // turned side on, the mirror of a stride is the same leg forward on the other side, not a reflection
  const cycle = side ? [poses[0], poses[1], swapSides(poses[0]), swapSides(poses[1])] : [poses[0], poses[1], mirror(poses[0]), poses[1]];
  if (side && !L.keys.side?.length && a.real) L.p.side = 100;
  const n = Math.max(1, Math.round(S.dur / period)), q = S.dur / (n * 4), lift = Math.abs(o.h) * bob * (o.scale || 1);
  for (let i = 0; i <= n * 4; i++) {
    const p = cycle[i % 4];
    for (const [j, v] of Object.entries(p)) a(j, i * q, v, 'sineInOut', true);
    a('y', i * q, i % 2 ? o.y - lift : o.y, 'sineInOut', true);
  }
}
// A figure walking or running side on, at a person's pace for its size: a key on every joint twelve times a stride,
// worked out so the planted foot stays put on the ground (see Figure.gaitAt). ACROSS moves it along at that pace,
// the way it faces, so its feet keep pace with the ground; else it walks on the spot.
const FIG_SPEEDS = { stroll: [0, .95], walk: [0, 1.35], brisk: [0, 1.8], jog: [1, 2.7], run: [1, 3.8], sprint: [1, 6.5] };
function figureGait(a, o, L, speed, across) {
  if (L.type !== 'figure') return 'Figures only';
  const [r, v] = FIG_SPEEDS[speed] || FIG_SPEEDS.walk, fw = Math.sign(o.sx || 1) || 1, sc = o.scale || 1;
  if (!L.keys.side?.length && a.real) L.p.side = 100;
  const f = { ...o, side: 100 }, g0 = Figure.gaitAt(f, 0, r, v, fw), rate = v * g0.perMetre / g0.stride;
  const n = Math.max(12, Math.ceil(S.dur * rate * 12));
  for (let i = 0; i <= n; i++) {
    const t = i / (rate * 12); if (t > S.dur + 1e-6) break;
    const g = Figure.gaitAt(f, i / 12, r, v, fw);
    for (const [j, val] of Object.entries(g.joints)) a(j, t, val, 'linear', true);
    a('y', t, o.y + g.drop * sc, 'linear', true);
  }
  if (across) { a('x', 0, o.x, 'linear', true); a('x', S.dur, o.x + fw * v * g0.perMetre * sc * S.dur, 'linear', true); }
}
const swapSides = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k.endsWith('L') ? k.slice(0, -1) + 'R' : k.endsWith('R') ? k.slice(0, -1) + 'L' : k, v]));
// Music presets link a property to the song (reactive.js); like the physics ones, they set no keyframes.
function musicPreset(a, L, prop, band, amount, smooth) {
  if (!a.real) return 'Music';
  if (!PROPS[L.type].includes(prop)) return `${L.type} layers have no ${LABEL[prop] || prop}`;
  if (!hasAudio()) return 'Add some music to the timeline first';
  L.react = (L.react || []).filter(r => r.prop !== prop);
  Reactive.add(L, prop, band, amount, 'mix', smooth);
}
// The falling presets run the physics once and write what it did as keyframes, from the playhead until the layer
// comes to rest: an animation like any other, on the timeline, to edit, ease, move or delete. Make it solid and No
// physics set the layer's physics, as the Physics field does.
function physPreset(a, L, set) {
  if (!a.real) return set.phys === 'falls' ? 'to rest' : set.phys === 'fixed' ? 'solid' : 'off';
  if (L.type === 'camera' || L.type === 'shape3d' || L.type === 'model' || R3D.is3d(L)) return 'Flat layers only: 3D ones have no physics yet';
  if (set.phys !== 'falls') { Object.assign(L.p, set); Physics.forget(); return; }
  if (fixed(L, 'x')) return `${L.name}'s position is locked: unlock it to let it fall`;
  const was = { ...L.p };
  Object.assign(L.p, set);
  L.p.physAt = Math.max(lin(L), +time.toFixed(2));
  if (bakePhysics(L, a)) return;
  L.p = was; Physics.forget();
  return `${L.name} is already at rest: there is nothing for it to fall onto or off`;
}
// The physics of falling layer L, from its Start time, as keyframes (through A, a preset's key adder, when given):
// sampled at 60fps, then thinned to the keys that keep it within 2 pixels or a degree and a half. Its physics is then off,
// the keys doing what the physics did. How many keys it wrote.
const PHYS_TOL = { x: 2, y: 2 };
function bakePhysics(L, a) {
  Physics.forget();
  const start = Math.max(lin(L), +L.p.physAt || 0), stop = Math.min(lout(L), S.dur, start + 120);
  const props = ['x', 'y', 'rotation', ...(L.type === 'figure' ? Figure.JOINTS : [])].filter(p => !fixed(L, p));
  const ts = [], vs = Object.fromEntries(props.map(p => [p, []]));
  for (let t = start; t <= stop + 1e-9; t += 1 / 60) {
    const o = state(L, t); ts.push(t);
    for (const p of props) {
      let v = +o[p] || 0; const prev = vs[p].at(-1);
      // angles stay continuous, so a key never spins the long way round
      if (p !== 'x' && p !== 'y' && prev != null) v += Math.round((prev - v) / 360) * 360;
      vs[p].push(v);
    }
  }
  if (ts.length < 2) return 0;
  // it is done when nothing moves any more
  const tol = p => PHYS_TOL[p] ?? 1.5;
  let last = 0;
  for (const p of props) { const v = vs[p], end = v.at(-1);
    for (let i = v.length - 1; i > last; i--) if (Math.abs(v[i] - end) > tol(p)) { last = i; break; } }
  if (!last) return 0;
  const n = Math.min(ts.length, last + 2);
  L.p.phys = 'none';
  Physics.forget();
  let wrote = 0;
  for (const p of props) {
    const v = vs[p].slice(0, n), keep = thin(ts, v, tol(p));
    if (v.every(x => Math.abs(x - v[0]) <= tol(p)) && !L.keys[p]?.length) continue;
    // what the physics took over from the keys after it started is gone
    if (L.keys[p]) L.keys[p] = L.keys[p].filter(k => k.t < start - 1e-6);
    for (let i = 0; i < n; i++) if (keep[i]) {
      const value = Math.round(v[i] * 100) / 100;
      if (a) a(p, ts[i] - time, value, 'linear'); else setKey(L, p, ts[i], value, 'linear');
      wrote++;
    }
  }
  return wrote;
}
// Which of the samples V (at times TS) to keep so straight lines between them stay within TOL of the rest.
function thin(ts, v, tol) {
  const keep = new Uint8Array(v.length); keep[0] = keep[v.length - 1] = 1;
  const todo = [[0, v.length - 1]];
  while (todo.length) {
    const [i, j] = todo.pop(); let worst = tol, at = -1;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs(v[i] + (v[j] - v[i]) * (ts[k] - ts[i]) / (ts[j] - ts[i]) - v[k]);
      if (d > worst) { worst = d; at = k; }
    }
    if (at >= 0) { keep[at] = 1; todo.push([i, at], [at, j]); }
  }
  return keep;
}
function loopKeys(a, prop, period, [v0, v1]) {
  const n = Math.max(1, Math.round(S.dur / period)), half = S.dur / n / 2;
  for (let i = 0; i <= n * 2; i++) a(prop, i * half, i % 2 ? v1 : v0, 'sineInOut', true);
}
function applyPreset(L, name) {
  const [, fn] = Object.values(PRESETS).flatMap(g => Object.entries(g)).find(([n]) => n === name);
  const t0 = time, o = state(L, t0), cleared = new Set(); let end = t0;
  // turning a flat layer in depth makes it a 3D layer
  if (!R3D.is3d(L) && PROPS[L.type].includes('three') && /rotX|rotY|'z'/.test(String(fn))) L.p.three = true;
  const add = (p, dt, v, ease, abs) => {
    // loops replace whatever keys were already on the property they drive
    if ((abs || dt === -1) && !cleared.has(p)) { cleared.add(p); delete L.keys[p]; }
    const t = Math.max(0, Math.min(S.dur, abs ? dt : (dt < 0 ? 0 : t0 + dt)));
    if (dt === -1) return setKey(L, p, 0, v, ease); if (dt >= 1e3) return setKey(L, p, S.dur, v, ease);
    setKey(L, p, t, v, ease || 'easeInOut'); end = Math.max(end, t); };
  add.real = true;
  const msg = fn(add, o, L);
  if (msg) return status(msg);
  sel = L.id; time = end; refresh();
  if (Object.keys(PRESETS.Music).includes(name)) return status(L.react?.length ? `${L.name} follows the music: press play` : `${L.name} no longer follows the music`);
  status(name === 'Make it solid' || name === 'No physics' ? `${L.name}: ${name.toLowerCase()}` : `${name} added to ${L.name}`);
}
function presetMeta(fn, L) {
  const D = L || { type: 'rect', p: { ...DEFAULTS, fill: PALETTE[0] }, keys: {} }; let m = 0, loopy = false;
  if (!L && /Camera layers only/.test(String(fn))) return 'camera';
  const msg = fn((p, dt, v, e, abs) => { if (abs || dt === -1 || dt >= 1e3) loopy = true; else m = Math.max(m, dt); }, { ...D.p, x: 0, y: 0 }, D);
  return msg ? msg.replace(' layers only', ' only').replace('Figures only', 'figure') : loopy ? 'loop' : m.toFixed(1) + 's';
}
function presetsHTML(L) {
  let h = '<div class="presets">';
  for (const [g, items] of Object.entries(PRESETS)) {
    h += `<div class="sec"><div class="sech">${g}</div><div class="chips">`;
    for (const [n, fn] of Object.entries(items)) h += `<button class="chip" data-preset="${n}">${n}<em>${presetMeta(fn, L)}</em></button>`;
    h += '</div></div>';
  }
  return h + `<p class="note">Click to apply at the playhead, or drag onto a layer in the viewer or the timeline.</p></div>`;
}

// ---------- timeline ----------
// One scroll container: a sticky ruler row on top, sticky name column on the left, lanes that grow with zoom.
let zoom = 1, snapOn = true, openRows = new Set();
const PAD = 12;
const tlEl = () => $('#tl');
const nmW = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nm')) || 200;
const PADR = 64; // room after the end so the end handle can be dragged further out
const laneW = () => Math.max(160, (tlEl().clientWidth - nmW() - PAD - PADR) * zoom + PAD + PADR);
const span = () => laneW() - PAD - PADR;
const t2x = t => PAD + t / S.dur * span();
const x2t = x => Math.max(0, Math.min(S.dur, (x - PAD) / span() * S.dur));
// the project's frame rate (rates.js sets it from S.fps: 23.976 to 60)
let FPS = 30; const frame = t => Math.round(t * FPS) / FPS;
const lin = L => L.in ?? 0, lout = L => Math.min(S.dur, L.out ?? S.dur);
// Solo: while any layer is soloed, the editor's canvas shows only the soloed layers (with the groups round them,
// what is in them and the cameras); while any sound track or clip with sound is soloed, the preview plays only
// those. Exports always take everything, as they would with nothing soloed
let soloNow = null;
function soloView() {
  if (!S.layers.some(L => L.solo)) return null; const on = new Set();
  const up = L => { for (let G = groupOf(L); G; G = groupOf(G)) on.add(G); }, down = L => { for (const K of S.layers) if (K.parent === L.id && !on.has(K)) { on.add(K); down(K); } };
  for (const L of S.layers) if (L.solo) { on.add(L); up(L); down(L); }
  for (const L of S.layers) if (L.type === 'camera') on.add(L);
  on.of = S.layers; return on;
}
function toggleSolo(ls) {
  const on = !ls.every(L => L.solo); for (const L of ls) { if (on) L.solo = true; else delete L.solo; }
  syncAudio(); refresh(); status(on ? `Soloing ${ls.length === 1 ? ls[0].name : ls.length + ' layers'}: the canvas shows only soloed layers while you work; exports take everything` : `Stopped soloing ${ls.length === 1 ? ls[0].name : ls.length + ' layers'}`);
}
document.getElementById('solopill')?.addEventListener('click', () => clearSolo());
function clearSolo() { for (const L of S.layers) delete L.solo; for (const T of tracks()) delete T.solo; syncAudio(); refresh(); status('Nothing is soloed'); }
const soundSolo = () => tracks().some(T => T.solo) || S.layers.some(L => L.solo && (L.type === 'video' || L.type === 'page'));
const visibleAt = (L, t) => { if (L.hidden) return false; if (soloNow && soloNow.of === S.layers && !soloNow.has(L)) return false; t = kidT(L, t); return t >= lin(L) - 1e-6 && t <= lout(L) + 1e-6; };

// snapping: playhead, markers, layer in/out points and keyframes, within 6px
function snapT(t, ev, skip) {
  if (!snapOn || ev?.shiftKey) return frame(t);
  const cands = [0, S.dur, time, ...(S.markers || []).map(m => m.t)];
  for (const L of S.layers) { if (L !== skip) cands.push(lin(L), lout(L)); for (const k of keyTimes(L)) cands.push(k); }
  for (const [, c] of allClips()) if (c !== skip) cands.push(c.start, c.start + c.len);
  const tol = 6 / span() * S.dur; let best = null, bd = tol;
  for (const c of cands) { const d = Math.abs(c - t); if (d < bd) { bd = d; best = c; } }
  showSnap(best);
  return best ?? frame(t);
}
function showSnap(t) {
  let s = $('#tlc .snapline'); if (t == null) return s?.remove();
  if (!s) { s = document.createElement('div'); s.className = 'snapline'; $('#tlc').appendChild(s); }
  s.style.left = nmW() + t2x(t) + 'px';
}
// ONCOPY, when given, lets the middle button drag a copy: it runs once, on the first move, to leave one behind
function dragOn(el, onMove, onUp, onCopy) {
  el.addEventListener('pointerdown', e => {
    const copy = e.button === 1 && !!onCopy;
    if (e.button && !copy) return; e.stopPropagation(); if (copy) e.preventDefault(); if (playing) togglePlay();
    const x0 = e.clientX; let moved = false;
    const mv = ev => { if (!moved && Math.abs(ev.clientX - x0) < 3) return; if (!moved && copy) onCopy(); moved = true; onMove(ev, ev.clientX - x0); };
    const up = ev => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); showSnap(null); onUp(moved, ev); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
}
const rowEl = (cls, name, id) => { const r = document.createElement('div'); r.className = 'trow ' + cls; if (id != null) r.dataset.id = id;
  r.innerHTML = `<div class="tnm">${name}</div><div class="tln" style="width:${laneW()}px"></div>`; return r; };
const sameKey = (a, b) => a.id === b.id && near(a.t, b.t) && (a.prop ?? null) === (b.prop ?? null);
const isPicked = me => selKeys.length ? selKeys.some(s => sameKey(s, me)) : !!selKey && sameKey(selKey, me);
// the keys a picked entry stands for: one property's, or every property's at that moment on the layer row
const keysOf = s => { const L = S.layers.find(l => l.id === s.id); if (!L) return [null, []];
  return [L, s.prop ? (L.keys[s.prop] || []).filter(k => near(k.t, s.t)) : keysAt(L, s.t)]; };
function diamond(ln, L, t, prop) {
  const d = document.createElement('div'), me = { id: L.id, t, prop };
  d.className = 'dia' + (isPicked(me) ? ' sel' : ''); d.style.left = t2x(t) + 'px'; d.dataset.t = t; d.dataset.prop = prop || ''; d.dataset.id = L.id;
  const props = prop ? [prop] : Object.keys(L.keys).filter(p => L.keys[p].some(k => near(k.t, t)));
  d.title = `${t.toFixed(2)}s  ${props.map(p => LABEL[p]).join(', ')}` + '  ·  shift-click to pick several';
  const ks = () => prop ? L.keys[prop].filter(k => near(k.t, t)) : keysAt(L, t);
  let grabbed = null, t0 = t, many = false;
  d.addEventListener('pointerdown', e => {
    if (e.shiftKey) {
      // add it to the picked keys, or take it away
      if (!selKeys.length && selKey) selKeys = [{ ...selKey }];
      const i = selKeys.findIndex(s => sameKey(s, me));
      if (i >= 0) selKeys.splice(i, 1); else selKeys.push({ ...me });
      selKey = selKeys.at(-1) ? { ...selKeys.at(-1) } : null; sel = L.id; grabbed = []; markPicked(); updateEaseButton(); return;
    }
    if (!selKeys.some(s => sameKey(s, me))) selKeys = [];
    sel = L.id; selKey = { ...me }; t0 = t; many = selKeys.length > 1;
    // each key with where it started, so a drag moves them all by the same amount
    grabbed = many ? selKeys.flatMap(s => { s._t0 = s.t; return keysOf(s)[1].map(k => ({ k, t0: k.t })); }) : ks().map(k => ({ k, t0: k.t }));
    updateEaseButton(); markPicked();
  });
  dragOn(d, (ev, dx) => {
    if (!grabbed?.length) return;
    let dt = snapT(x2t(t2x(t0) + dx), ev, null) - t0;
    const lo = Math.min(...grabbed.map(g => g.t0)), hi = Math.max(...grabbed.map(g => g.t0));
    dt = Math.max(-lo, Math.min(S.dur - hi, dt));
    grabbed.forEach(g => g.k.t = Math.round((g.t0 + dt) * 1000) / 1000);
    selKey.t = t0 + dt; time = t0 + dt;
    if (many) { selKeys.forEach(s => s.t = s._t0 + dt); renderTracks(); } else d.style.left = t2x(t0 + dt) + 'px';
    render(); placeHead();
  },
    moved => { Object.values(L.keys).forEach(a => a.sort((p, q) => p.t - q.t)); S.layers.forEach(l => Object.values(l.keys).forEach(a => a.sort((p, q) => p.t - q.t)));
      if (moved) refresh(); else if (grabbed?.length) seek(t); },
    // the keys grabbed move on; copies of them stay where they were
    () => { for (const { k } of grabbed) for (const [p, a] of Object.entries(L.keys)) if (a.includes(k)) a.push({ ...k }); status('Duplicated the keyframe'); });
  ln.appendChild(d);
}
function markPicked() { document.querySelectorAll('#tlc .dia').forEach(d => d.classList.toggle('sel', isPicked({ id: +d.dataset.id, t: +d.dataset.t, prop: d.dataset.prop || undefined }))); }
function renderSelKeys() { markPicked(); }
// Shift-drag on the timeline draws a box: every keyframe in it is picked (added to those picked already).
function boxSelect(e) {
  const C = $('#tlc'), r0 = C.getBoundingClientRect(), x0 = e.clientX - r0.left, y0 = e.clientY - r0.top;
  const box = document.createElement('div'); box.className = 'marquee'; C.appendChild(box);
  if (!selKeys.length && selKey) selKeys = [{ ...selKey }];
  const was = selKeys.slice();
  const pick = ev => {
    const r = C.getBoundingClientRect(), x1 = ev.clientX - r.left, y1 = ev.clientY - r.top;
    const L = Math.min(x0, x1), T = Math.min(y0, y1), W = Math.abs(x1 - x0), H = Math.abs(y1 - y0);
    Object.assign(box.style, { left: L + 'px', top: T + 'px', width: W + 'px', height: H + 'px' });
    const area = { left: r.left + L, top: r.top + T, right: r.left + L + W, bottom: r.top + T + H };
    selKeys = was.slice();
    C.querySelectorAll('.dia').forEach(d => { const b = d.getBoundingClientRect();
      if (b.right < area.left || b.left > area.right || b.bottom < area.top || b.top > area.bottom) return;
      const me = { id: +d.dataset.id, t: +d.dataset.t, prop: d.dataset.prop || undefined };
      if (!selKeys.some(s => sameKey(s, me))) selKeys.push(me); });
    selKey = selKeys.at(-1) ? { ...selKeys.at(-1) } : null; markPicked(); updateEaseButton();
  };
  const up = () => { removeEventListener('pointermove', pick); removeEventListener('pointerup', up); box.remove();
    if (selKeys.length) status(`${selKeys.length} keyframe${selKeys.length > 1 ? 's' : ''} picked: drag one to move them all, ⌫ deletes them`); };
  addEventListener('pointermove', pick); addEventListener('pointerup', up);
}
function renderTracks() {
  const C = $('#tlc'), head = $('#head'), W = laneW();
  C.style.width = nmW() + W + 'px'; C.innerHTML = ''; C.appendChild(head);
  // ruler
  const R = rowEl('ruler', fmtTime(time)), rl = R.querySelector('.tln'), px = span() / S.dur;
  const step = [1 / FPS, 2 / FPS, 5 / FPS, 10 / FPS, .5, 1, 2, 5, 10].find(s => s * px >= 64) || 10;
  let h = '';
  for (let i = 0, t = 0; t <= S.dur + 1e-6; i++, t = i * step / 5) {
    const mj = i % 5 === 0;
    h += `<i class="tick${mj ? ' mj' : ''}" style="left:${t2x(t)}px"></i>` + (mj ? `<span class="tl" style="left:${t2x(t)}px">${fmtRuler(t, step)}</span>` : '');
  }
  rl.innerHTML = h;
  rl.addEventListener('pointerdown', e => scrubFrom(e, rl));
  rl.addEventListener('dblclick', e => addMarker(x2t(e.clientX - rl.getBoundingClientRect().left)));
  (S.markers || []).forEach((m, i) => {
    const k = document.createElement('div'); k.className = 'mk'; k.style.left = t2x(m.t) + 'px'; k.title = (m.label || 'Marker') + '  ·  double-click to rename, alt-click to delete';
    const lab = document.createElement('span'); lab.className = 'mklabel'; lab.style.left = t2x(m.t) + 'px'; lab.textContent = m.label || '';
    k.addEventListener('pointerdown', e => { if (e.altKey) { e.stopPropagation(); S.markers.splice(i, 1); refresh(); } });
    dragOn(k, (ev, dx) => { m.t = snapT(x2t(t2x(m._t ??= m.t) + dx), ev); k.style.left = lab.style.left = t2x(m.t) + 'px'; },
      moved => { delete m._t; if (!moved) seek(m.t); else refresh(); });
    k.addEventListener('dblclick', async e => { e.stopPropagation(); const n = await UI.prompt('Marker name', m.label || '', 'Rename'); if (n != null) { m.label = n; refresh(); } });
    rl.append(k, lab);
    const line = document.createElement('div'); line.className = 'mkline'; line.style.left = nmW() + t2x(m.t) + 'px'; C.appendChild(line);
  });
  C.appendChild(R);
  // end of the timeline: drag the handle to lengthen or shorten the composition
  const endH = document.createElement('div'); endH.className = 'endh'; endH.style.left = t2x(S.dur) + 'px';
  endH.title = `End ${fmtTime(S.dur)}  ·  drag to change the length`;
  endH.innerHTML = `<span>${fmtTime(S.dur)}</span>`;
  let d0 = 0, sp0 = 0;
  endH.addEventListener('pointerdown', () => { d0 = S.dur; sp0 = span(); });
  dragOn(endH, (ev, dx) => {
    const nd = Math.max(.5, Math.min(600, frame(d0 + dx / sp0 * d0)));
    endH.style.left = PAD + nd / d0 * sp0 + 'px'; endH.firstChild.textContent = fmtTime(nd); endH._nd = nd;
  }, moved => { if (moved && endH._nd) setDuration(endH._nd); });
  rl.appendChild(endH);
  const pastEnd = document.createElement('div'); pastEnd.className = 'pastend'; pastEnd.style.left = nmW() + t2x(S.dur) + 'px'; C.appendChild(pastEnd);
  if (!S.layers.length && !hasAudio()) C.insertAdjacentHTML('beforeend', '<div class="empty">Add a layer to start animating.</div>');
  if (graphOn) { renderGraph(C, R); head.style.height = '0px'; head.style.height = C.scrollHeight + 'px'; placeHead(); updateEaseButton(); renderZoom(); return; }
  // layers, top of the stack first
  for (const L of [...S.layers].reverse()) {
    if (groupOf(L)?.closed) continue;
    const keyed = Object.keys(L.keys).filter(p => L.keys[p]?.length), open = openRows.has(L.id) && keyed.length;
    const row = rowEl('layer-row' + (selIds().has(L.id) ? ' sel' : '') + (L.hidden ? ' off' : ''),
      `<button class="twirl ${keyed.length ? '' : 'none'} ${open ? 'open' : ''}" title="Show keyframed properties"></button><span class="lt" style="color:${iconColor(L)}">${ICON[L.type]}</span><span class="ln">${esc(L.name)}</span>`, L.id);
    row.querySelector('.tnm').addEventListener('click', e => {
      if (e.target.closest('.twirl')) { openRows.has(L.id) ? openRows.delete(L.id) : openRows.add(L.id); return renderTracks(); }
      sel = L.id; selKey = null; selKeys = []; refresh(); });
    const ln = row.querySelector('.tln');
    // trim bar: drag the body to slide the layer in time (with its keyframes), the ends to trim in/out
    const bar = document.createElement('div'); bar.className = 'trim ' + L.type;
    const place = () => { bar.style.left = t2x(lin(L)) + 'px'; bar.style.width = Math.max(4, t2x(lout(L)) - t2x(lin(L))) + 'px'; };
    place(); bar.innerHTML = '<div class="th l" title="Trim in  ["></div><div class="th r" title="Trim out  ]"></div>';
    let st = null;
    const begin = e => { st = { i: lin(L), o: lout(L), vin: L.p.vin || 0, keys: Object.values(L.keys).flat().map(k => [k, k.t]),
      slip: !!e?.altKey && !e.shiftKey && L.type === 'video' && !e.target.closest('.th') }; sel = L.id;
    // Alt+Shift-drag a clip to slide it between the clips either side of it
    if (e?.altKey && e.shiftKey && !e.target.closest('.th')) { try { st.slide = Cutter.slideFrom(L); } catch {} } };
    bar.querySelector('.l').addEventListener('pointerdown', begin);
    bar.querySelector('.r').addEventListener('pointerdown', begin);
    bar.addEventListener('pointerdown', e => { if (!e.target.closest('.th')) begin(e); });
    // trimming the head keeps a clip's footage where it was, so what plays at any moment stays put
    dragOn(bar.querySelector('.l'), (ev, dx) => { L.in = st.i; L.p.vin = st.vin; Cutter.trimIn(L, Math.min(snapT(x2t(t2x(st.i) + dx), ev, L), lout(L) - 1 / FPS)); place(); render(); }, m => m ? refresh() : seek(lin(L)));
    dragOn(bar.querySelector('.r'), (ev, dx) => { L.out = Math.max(snapT(x2t(t2x(st.o) + dx), ev, L), lin(L) + 1 / FPS); place(); render(); }, m => m ? refresh() : seek(lout(L)));
    dragOn(bar, (ev, dx) => {
      // Alt-drag a clip to slip it: it stays put and shows another part of its footage (drag right for earlier)
      if (st.slip) { L.p.vin = st.vin; const r = Cutter.slip(L, -frame(dx / span() * S.dur)); render(); status(`Slip: footage from ${fmtTime(r.source_in)}`); return; }
      if (st.slide) { try { const r = st.slide(frame(dx / span() * S.dur)); place(); render(); status(`Slide: starts at ${fmtTime(r.start)}`); } catch (er) { status(er.message); } return; }
      let d = x2t(t2x(st.i) + dx) - st.i; d = snapT(st.i + d, ev, L) - st.i;
      d = Math.max(-st.i, Math.min(S.dur - st.o, d));
      L.in = st.i + d; L.out = st.o + d; st.keys.forEach(([k, t0]) => k.t = Math.max(0, Math.min(S.dur, t0 + d)));
      place(); ln.querySelectorAll('.dia').forEach(x => x.remove()); keyTimes(L).forEach(t => diamond(ln, L, t)); render();
    }, m => { if (m) refresh(); else { sel = L.id; selKey = null; selKeys = []; refresh(); } }, () => { leaveCopies([L]); renderLayers(); });
    ln.appendChild(bar);
    if (L.type === 'video' && VURL[L.p.asset]) clipWave(bar, L);
    transitionHandles(bar, L, place);
    keyTimes(L).forEach(t => diamond(ln, L, t));
    ln.addEventListener('pointerdown', e => { if (e.target === ln) { if (e.shiftKey) return boxSelect(e); selKey = null; selKeys = []; scrubFrom(e, ln); } });
    C.appendChild(row);
    if (open) for (const p of keyed) {
      const pr = rowEl('prop-row', `<span class="ln">${LABEL[p]}</span><span class="kfnav"><button data-nav="-1" title="Previous keyframe">${ICON.prev}</button><button data-nav="0" title="Add or remove keyframe">${ICON.key}</button><button data-nav="1" title="Next keyframe">${ICON.next}</button></span>`, L.id);
      pr.querySelector('.kfnav').addEventListener('click', e => { const n = e.target.closest('[data-nav]')?.dataset.nav; if (n == null) return; sel = L.id;
        if (n === '0') return toggleKey(L, p);
        const ts = L.keys[p].map(k => k.t), nt = +n > 0 ? ts.find(t => t > time + 1e-4) : [...ts].reverse().find(t => t < time - 1e-4);
        if (nt != null) { selKey = { id: L.id, t: nt, prop: p }; seek(nt); } });
      const pl = pr.querySelector('.tln');
      L.keys[p].forEach(k => diamond(pl, L, k.t, p));
      pl.addEventListener('pointerdown', e => { if (e.target === pl) { if (e.shiftKey) return boxSelect(e); selKey = null; selKeys = []; scrubFrom(e, pl); } });
      C.appendChild(pr);
    }
  }
  for (const T of tracks()) C.appendChild(audioTrackRow(T));
  // The playhead runs the full height of the rows. It is measured without its own old height, which would otherwise
  // keep the timeline as tall as it ever was, scrolled into empty space after layers are removed.
  head.style.height = '0px'; head.style.height = C.scrollHeight + 'px';
  placeHead(); updateEaseButton(); renderZoom();
}
// ---------- graph editor ----------
// The selected layer's animated numbers as curves over the timeline's own time axis: drag a key to move it in time
// and value, drag its handles to shape the curve into the next key (it becomes a custom curve), double-click a curve
// to add a key. Each curve is drawn to fit its own range, so a position and an opacity can be read together; pick a
// property on the left to see only its curve.
let graphOn = false, graphFocus = null, graphSel = null, graphCv = null, graphDrag = null;
const GRAPH_COLORS = ['#ff5c8a', '#4cd97b', '#4c8dff', '#ffb020', '#b48cff', '#3fd0d0', '#ff7a45', '#e8e8e8'];
const graphProps = L => Object.keys(L.keys).filter(p => L.keys[p]?.length && !COLORS.includes(p) && L.keys[p].every(k => isFinite(+k.v)));
function setGraph(on) {
  graphOn = on; $('#graphBtn').classList.toggle('on', on); graphSel = null; renderTracks();
  if (on && !cur()) status('Select a layer to see its animation curves');
}
function renderGraph(C, R) {
  const L = cur(), props = L ? graphProps(L) : [];
  if (graphFocus && !props.includes(graphFocus)) graphFocus = null;
  if (graphSel && !L?.keys[graphSel.prop]?.includes(graphSel.key)) graphSel = null;   // deleted, or undone
  const row = rowEl('graph-row', '', L?.id), nm = row.querySelector('.tnm'), ln = row.querySelector('.tln');
  row.style.height = Math.max(200, tlEl().clientHeight - R.offsetHeight - 1) + 'px';
  nm.innerHTML = props.length ? `<div class="gprops">${props.map((p, i) => `<button class="gprop${graphFocus === p ? ' on' : ''}${graphFocus && graphFocus !== p ? ' dim' : ''}" data-gp="${p}" title="Show only this curve; click again for all"><i style="background:${GRAPH_COLORS[i % GRAPH_COLORS.length]}"></i>${esc(LABEL[p] || p)}</button>`).join('')}</div>`
    : `<p class="gnote">${L ? `${esc(L.name)} has no animated numbers yet. Add keyframes, then shape them here.` : 'Select a layer to see its animation curves.'}</p>`;
  nm.addEventListener('click', e => { const b = e.target.closest('[data-gp]'); if (!b) return; graphFocus = graphFocus === b.dataset.gp ? null : b.dataset.gp; graphSel = null; renderTracks(); });
  graphCv = document.createElement('canvas'); graphCv.className = 'graph'; ln.appendChild(graphCv); C.appendChild(row);
  graphCv.addEventListener('pointerdown', graphPress);
  drawGraph();
}
// each curve's range, from its keys and the curve between them (an overshoot included), with room above and below
function graphRange(L, p) {
  const ks = L.keys[p]; let lo = Infinity, hi = -Infinity;
  const t0 = ks[0].t, t1 = ks.at(-1).t, n = Math.max(2, Math.min(400, Math.round((t1 - t0) * 60)));
  for (let i = 0; i <= n; i++) { const v = +val(L, p, t0 + (t1 - t0) * i / n); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (const k of ks) { lo = Math.min(lo, +k.v); hi = Math.max(hi, +k.v); }
  if (hi - lo < 1e-6) { const d = Math.max(1, Math.abs(hi) * .1); lo -= d; hi += d; }
  return [lo, hi];
}
const GPAD = 22;
function graphGeom() {
  const L = cur(), H = graphCv.clientHeight, props = L ? graphProps(L) : [], shown = graphFocus ? [graphFocus] : props;
  const ranges = Object.fromEntries(shown.map(p => [p, graphDrag?.prop === p && graphDrag.range ? graphDrag.range : graphRange(L, p)]));
  const y = (p, v) => GPAD + (1 - (v - ranges[p][0]) / (ranges[p][1] - ranges[p][0])) * (H - GPAD * 2);
  const v = (p, yy) => ranges[p][0] + (1 - (yy - GPAD) / (H - GPAD * 2)) * (ranges[p][1] - ranges[p][0]);
  return { L, H, props, shown, ranges, y, v };
}
function drawGraph() {
  if (!graphCv?.isConnected) return;
  const W = laneW(), H = graphCv.parentElement.parentElement.clientHeight - 1, dpr = devicePixelRatio || 1;
  graphCv.style.width = W + 'px'; graphCv.style.height = H + 'px'; graphCv.width = Math.round(W * dpr); graphCv.height = Math.round(H * dpr);
  const c = graphCv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const G = graphGeom(); if (!G.L) return;
  c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1; c.beginPath();
  for (let i = 0; i <= 4; i++) { const yy = Math.round(GPAD + i * (H - GPAD * 2) / 4) + .5; c.moveTo(0, yy); c.lineTo(W, yy); } c.stroke();
  // the layer's own time, lighter
  c.fillStyle = 'rgba(255,255,255,.025)'; c.fillRect(t2x(lin(G.L)), 0, t2x(lout(G.L)) - t2x(lin(G.L)), H);
  for (const p of G.shown) {
    const col = GRAPH_COLORS[G.props.indexOf(p) % GRAPH_COLORS.length], ks = G.L.keys[p];
    c.strokeStyle = col; c.lineWidth = 2; c.beginPath();
    for (let x = PAD; x <= t2x(S.dur) + 1; x += 2) { const yy = G.y(p, +val(G.L, p, x2t(x))); x === PAD ? c.moveTo(x, yy) : c.lineTo(x, yy); }
    c.stroke();
    // the range, at the top and the bottom, for the curve on its own
    if (G.shown.length === 1) { c.fillStyle = 'rgba(255,255,255,.4)'; c.font = '10px ui-monospace, Menlo, monospace';
      c.fillText(fmt(G.ranges[p][1]), PAD + 4, GPAD - 6); c.fillText(fmt(G.ranges[p][0]), PAD + 4, H - GPAD + 14); }
    ks.forEach((k, i) => {
      const x = t2x(k.t), yy = G.y(p, +k.v), on = graphSel && graphSel.key === k;
      // the picked key's handles: the curve out of it and the curve into it
      if (on) for (const [a, b, which] of [[k, ks[i + 1], 0], [ks[i - 1], k, 1]]) {
        if (!a || !b || Math.abs(+b.v - +a.v) < 1e-9) continue;
        const bz = handlesOf(a), hx = which ? bz[2] : bz[0], hy = which ? bz[3] : bz[1];
        const px = t2x(a.t + hx * (b.t - a.t)), py = G.y(p, +a.v + hy * (+b.v - +a.v)), ox = which ? t2x(b.t) : t2x(a.t), oy = G.y(p, which ? +b.v : +a.v);
        c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1; c.beginPath(); c.moveTo(ox, oy); c.lineTo(px, py); c.stroke();
        c.beginPath(); c.arc(px, py, 4.5, 0, PI * 2); c.fillStyle = '#111'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke();
      }
      c.save(); c.translate(x, yy); c.rotate(PI / 4); c.fillStyle = on ? '#fff' : col; c.strokeStyle = '#111'; c.lineWidth = 1.5;
      c.fillRect(-4.5, -4.5, 9, 9); c.strokeRect(-4.5, -4.5, 9, 9); c.restore();
    });
  }
  if (graphSel && G.shown.includes(graphSel.prop)) { const k = graphSel.key; c.fillStyle = '#fff'; c.font = '11px ui-monospace, Menlo, monospace';
    c.fillText(`${LABEL[graphSel.prop] || graphSel.prop} ${fmt(+k.v)} at ${fmtTime(k.t)}`, t2x(k.t) + 10, G.y(graphSel.prop, +k.v) - 10); }
}
const gxy = e => { const r = graphCv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function graphHit(x, y) {
  const G = graphGeom(); if (!G.L) return null;
  // the picked key's handles first, then any key
  if (graphSel && G.shown.includes(graphSel.prop)) { const ks = G.L.keys[graphSel.prop], i = ks.indexOf(graphSel.key), p = graphSel.prop;
    for (const [a, b, which] of [[ks[i], ks[i + 1], 0], [ks[i - 1], ks[i], 1]]) {
      if (!a || !b || Math.abs(+b.v - +a.v) < 1e-9) continue; const bz = handlesOf(a);
      const hx = t2x(a.t + (which ? bz[2] : bz[0]) * (b.t - a.t)), hy = G.y(p, +a.v + (which ? bz[3] : bz[1]) * (+b.v - +a.v));
      if (Math.hypot(hx - x, hy - y) < 8) return { kind: 'handle', prop: p, a, b, which, G };
    } }
  for (const p of [...G.shown].reverse()) for (const k of G.L.keys[p]) if (Math.hypot(t2x(k.t) - x, G.y(p, +k.v) - y) < 8) return { kind: 'key', prop: p, key: k, G };
  return null;
}
let graphLast = null;
function graphPress(e) {
  if (e.button) return; const [x, y] = gxy(e), hit = graphHit(x, y), L = cur();
  // a second press in the same spot soon after (the timeline redraws between them, so no dblclick comes)
  const again = graphLast && performance.now() - graphLast.at < 400 && Math.hypot(e.clientX - graphLast.x, e.clientY - graphLast.y) < 5;
  graphLast = { at: performance.now(), x: e.clientX, y: e.clientY };
  if (again && !hit) { graphLast = null; return graphAdd(e); }
  if (!hit) { graphSel = null; selKey = null; selKeys = []; drawGraph(); updateEaseButton(); return scrubFrom(e, graphCv.parentElement); }
  e.preventDefault(); if (playing) togglePlay();
  if (hit.kind === 'key') { graphSel = { prop: hit.prop, key: hit.key }; selKey = { id: L.id, t: hit.key.t, prop: hit.prop }; selKeys = []; updateEaseButton(); }
  if (fixed(L, hit.prop)) { drawGraph(); return status(`${L.name}: its ${FIX_NAME[FIX_OF[hit.prop]].toLowerCase()} is locked`); }
  graphDrag = { ...hit, range: hit.G.ranges[hit.prop], x0: x, y0: y, t0: hit.key?.t, v0: +hit.key?.v, moved: false };
  const mv = ev => {
    const d = graphDrag, [mx, my] = gxy(ev), G = graphGeom(); if (!d.moved && Math.hypot(mx - d.x0, my - d.y0) < 3) return; d.moved = true;
    if (d.kind === 'key') {
      const ks = L.keys[d.prop], i = ks.indexOf(d.key); let nx = mx, ny = my;
      if (ev.shiftKey) { if (Math.abs(mx - d.x0) > Math.abs(my - d.y0)) ny = d.y0; else nx = d.x0; }
      // in time between its neighbours, a frame either side; in value, anywhere
      const lo = i ? ks[i - 1].t + 1 / FPS : 0, hi = i < ks.length - 1 ? ks[i + 1].t - 1 / FPS : S.dur;
      d.key.t = Math.max(lo, Math.min(hi, ev.altKey ? x2t(nx) : frame(x2t(nx))));
      const v = G.v(d.prop, ny), step = STEP[d.prop] || 1; d.key.v = Math.round(v / step) * step;
      if (step < 1) d.key.v = +d.key.v.toFixed(3);
      selKey = { id: L.id, t: d.key.t, prop: d.prop };
    } else {
      const span = d.b.t - d.a.t, dv = +d.b.v - +d.a.v;
      const fx = Math.max(0, Math.min(1, (x2t(mx) - d.a.t) / (span || 1))), fy = Math.max(-3, Math.min(4, (G.v(d.prop, my) - +d.a.v) / dv));
      const bz = handlesOf(d.a).map(v => +(+v).toFixed(3)); if (d.which) { bz[2] = +fx.toFixed(3); bz[3] = +fy.toFixed(3); } else { bz[0] = +fx.toFixed(3); bz[1] = +fy.toFixed(3); }
      d.a.ease = 'bezier'; d.a.bz = bz;
    }
    render(); drawGraph(); renderPropsValues(); updateEaseButton();
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); const d = graphDrag; graphDrag = null;
    if (d?.moved) { commit(); refresh(); if (d.kind === 'handle') status('Custom curve: ' + `cubic-bezier(${d.a.bz.join(', ')})`); } else drawGraph(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); drawGraph();
}
// double-click on a curve: a key there, on the curve, so nothing moves until it is dragged
function graphAdd(e) {
  const [x, y] = gxy(e), G = graphGeom(); if (!G.L) return; const t = frame(x2t(x));
  let best = null, bd = 10;
  for (const p of G.shown) { const d = Math.abs(G.y(p, +val(G.L, p, t)) - y); if (d < bd) { bd = d; best = p; } }
  if (!best) return status('Double-click on a curve to add a key to it');
  setKey(G.L, best, t, val(G.L, best, t)); graphSel = { prop: best, key: G.L.keys[best].find(k => near(k.t, t)) };
  selKey = { id: G.L.id, t, prop: best }; commit(); refresh(); status(`Added a ${LABEL[best] || best} key at ${fmtTime(t)}`);
}
const fmtRuler = (t, step) => step < 1 ? (Number.isInteger(+t.toFixed(4)) ? `${Math.round(t)}s` : `${Math.floor(t)}:${String(Math.round((t % 1) * FPS)).padStart(2, '0')}`) : `${+t.toFixed(2)}s`;
function placeHead() {
  $('#head').style.transform = `translateX(${nmW() + t2x(time)}px)`; $('#tc').textContent = fmtTime(time);
  const r = $('#tlc .ruler .tnm'); if (r) r.textContent = fmtTime(time);
  if (playing) { const tl = tlEl(), x = nmW() + t2x(time); if (x > tl.scrollLeft + tl.clientWidth - 40 || x < tl.scrollLeft + nmW()) tl.scrollLeft = x - nmW() - 40; }
}
// minutes, seconds and the frame within that second, on the clock (at 29.97 a second holds 29 or 30 frames)
const fmtTime = t => { const f = Math.round(t * FPS), s = Math.floor(f / FPS + 1e-9), ff = Math.max(0, f - Math.ceil(s * FPS - 1e-9));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}:${String(ff).padStart(2, '0')}`; };
function seek(t) { time = Math.max(0, Math.min(S.dur, t)); syncAudio(); refresh(); }
function scrubFrom(e, el) {
  if (playing) togglePlay();
  const mv = ev => { time = snapScrub(x2t(ev.clientX - el.getBoundingClientRect().left), ev); render(); placeHead(); renderPropsValues(); }; mv(e);
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); showSnap(null); refresh(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
const snapScrub = (t, ev) => { if (!snapOn || ev.shiftKey) return frame(t); const keep = time; time = -99; const r = snapT(t, ev); time = keep; return r; };

// zoom
function setZoom(z, anchorX) {
  const tl = tlEl(), before = anchorX != null ? (tl.scrollLeft + anchorX - nmW()) / laneW() : null;
  zoom = Math.max(1, Math.min(40, z)); renderTracks();
  if (before != null) tl.scrollLeft = before * laneW() - anchorX + nmW();
}
function renderZoom() { const f = Math.log(zoom) / Math.log(40); $('.zfill').style.width = f * 100 + '%'; $('.zknob').style.left = f * 100 + '%'; }
$('#zoomIn').onclick = () => setZoom(zoom * 1.5, tlEl().clientWidth / 2);
$('#zoomOut').onclick = () => setZoom(zoom / 1.5, tlEl().clientWidth / 2);
$('#zoomFit').onclick = () => setZoom(1);
$('.zoom').addEventListener('pointerdown', e => { const tr = $('.ztrack');
  const mv = ev => { const f = Math.max(0, Math.min(1, (ev.clientX - tr.getBoundingClientRect().left) / tr.offsetWidth)); setZoom(Math.pow(40, f), tlEl().clientWidth / 2); }; mv(e);
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); });
tlEl().addEventListener('wheel', e => { if (!(e.ctrlKey || e.metaKey || e.altKey)) return; e.preventDefault();
  setZoom(zoom * Math.exp(-e.deltaY * .01), e.clientX - tlEl().getBoundingClientRect().left); }, { passive: false });
$('#rec').onclick = () => setRecording(!recording);
$('#graphBtn').onclick = () => setGraph(!graphOn);
$('#snap').onclick = () => { snapOn = !snapOn; $('#snap').classList.toggle('on', snapOn); status('Snapping ' + (snapOn ? 'on' : 'off')); };

// markers
// timeline length: lengthening never moves anything; shortening clips layers and keys that would fall off the end
function setDuration(d) {
  d = Math.max(.5, Math.min(600, frame(d))); if (Math.abs(d - S.dur) < 1e-6) return;
  const grow = d > S.dur, old = S.dur; S.dur = d;
  for (const L of S.layers) {
    if (L.out != null && (L.out > d || (grow && Math.abs(L.out - old) < 1e-6))) L.out = grow ? d : Math.min(L.out, d);
    if (L.in != null && L.in >= d) L.in = Math.max(0, d - 1 / FPS);
  }
  time = Math.min(time, d); refresh(); status(`Timeline length ${fmtTime(d)}`);
}
async function askDuration() {
  const v = await UI.prompt('Timeline length (seconds)', String(+S.dur.toFixed(2)), 'Set length'); if (v == null) return;
  const n = parseFloat(v); if (isFinite(n) && n > 0) setDuration(n); else status('Enter a length in seconds');
}
$('#extend').onclick = e => UI.menu(e.currentTarget, [
  { value: 1, label: 'Add 1 second', hint: '+1s' }, { value: 5, label: 'Add 5 seconds', hint: '+5s' }, { value: 10, label: 'Add 10 seconds', hint: '+10s' },
  { value: 'fit', label: 'Fit to content', hint: 'trim' }, { value: 'set', label: 'Set length\u2026' }], null,
  v => {
    if (v === 'set') return askDuration();
    if (v === 'fit') { let end = .5; for (const L of S.layers) { end = Math.max(end, L.out ?? 0, ...keyTimes(L)); }
      for (const [, c] of allClips()) end = Math.max(end, c.start + c.len); return setDuration(end); }
    setDuration(S.dur + v);
  });
$('#outtc').parentElement.onclick = askDuration;
function addMarker(t = time) { (S.markers ||= []).push({ t: frame(t), label: '' }); S.markers.sort((a, b) => a.t - b.t); refresh(); status(`Marker at ${fmtTime(t)}`); }
$('#addMarker').onclick = () => addMarker();

// split: the layer ends at the playhead and a copy picks up from there (keyframes kept on both halves)
function splitLayer() {
  const L = cur(); if (!L) return hasAudio() ? splitAudio(selClip) : status('Select a layer or an audio clip to split');
  if (time <= lin(L) + 1e-3 || time >= lout(L) - 1e-3) return status('Move the playhead inside the layer to split it');
  const c = JSON.parse(JSON.stringify(L)); c.id = uid++; c.name = L.name + ' (2)'; c.in = time;
  if (L.type === 'video') {
    // the second half carries on from the frame the first stopped at, forwards or backwards
    const e = played(L, time), all = played(L, lout(L)), v = L.p.vin || 0;
    if (L.p.reverse) L.p.vin = v + all - e; else c.p.vin = v + e;
  }
  L.out = time;
  S.layers.splice(S.layers.indexOf(L) + 1, 0, c); sel = c.id; refresh(); status(`Split ${L.name} at ${fmtTime(time)}`);
}
$('#split').onclick = splitLayer;

// keyframe easing
const keySel = () => { const L = S.layers.find(l => l.id === selKey?.id); if (!L) return [L, []];
  return [L, selKey.prop ? (L.keys[selKey.prop] || []).filter(k => near(k.t, selKey.t)) : keysAt(L, selKey.t)]; };
// every picked key, by layer: [[L, keys, entry]]; one entry when only one is picked
const keyGroups = () => selKeys.length > 1 ? selKeys.map(s => [...keysOf(s), s]).filter(g => g[0] && g[1].length)
  : (() => { const [L, ks] = keySel(); return L && ks.length ? [[L, ks, selKey]] : []; })();
function updateEaseButton() {
  const groups = keyGroups(), b = $('#ease'), has = groups.length > 0, all = groups.flatMap(g => g[1]);
  b.disabled = !has; $('#delKey').disabled = !has;
  const e = has ? all[0].ease || 'easeInOut' : null, mixed = has && all.some(k => (k.ease || 'easeInOut') !== e);
  const [L, ks] = has ? groups[0] : [];
  $('#keyinfo').textContent = !has ? '' : groups.length > 1 ? `${groups.length} keyframes on ${new Set(groups.map(g => g[0].id)).size} layer${new Set(groups.map(g => g[0].id)).size > 1 ? 's' : ''}`
    : `${L.name} · ${selKey.prop ? LABEL[selKey.prop] : ks.length + ' keys'} · ${fmtTime(selKey.t)}`;
  b.innerHTML = has ? `${curveSVG(e, 20, 13, easeFn(all[0]))}<span>${mixed ? 'Mixed' : easeName(e)}</span>${ICON.chev}` : `<span>No keyframe selected</span>${ICON.chev}`;
}
$('#ease').onclick = e => { const groups = keyGroups(); if (!groups.length) return;
  UI.menu(e.currentTarget, EASE_ITEMS, groups[0][1][0].ease, v => { keyGroups().forEach(g => g[1].forEach(k => k.ease = v)); refresh(); status('Easing set to ' + easeName(v)); }, it => curveSVG(it.value)); };
$('#delKey').onclick = () => {
  const groups = keyGroups(); if (!groups.length) return; let n = 0;
  for (const [L, ks, at] of groups) for (const p in L.keys) { const before = L.keys[p].length; L.keys[p] = L.keys[p].filter(k => !ks.includes(k));
    n += before - L.keys[p].length; if (before && !L.keys[p].length) { L.p[p] = val(L, p, at.t); delete L.keys[p]; } }
  selKey = null; selKeys = []; refresh(); if (n > 1) status(`Deleted ${n} keyframes`);
};
// Escape lets go of picked keyframes
addEventListener('keydown', e => { if (e.key === 'Escape' && (selKeys.length || selKey) && !document.querySelector('.pop')) { selKey = null; selKeys = []; markPicked(); updateEaseButton(); } });

// ---------- playback ----------
let last = 0;
// ---------- audio: tracks of clips ----------
// S.sounds       {id: {name, dur}}  the source files. Their bytes live in SND (outside the project state, so undo stays
//                fast) and are embedded only when saving.
// S.audioTracks  [{id, name, muted, volume, clips: [{id, sound, start, in, len, fadeIn, fadeOut}]}]
//                start: where the clip sits on the timeline; in: where in the source file it begins; len: how long it plays.
const SND = {};                          // sound id -> data: URL
// Derived audio belongs to its exact source, even when a later document or
// refreshed media uses the same sound ID. Stamps avoid copying long data URLs
// into every cache key; WeakMap identities distinguish processed PCM inputs.
let audioCacheEpoch = 0, audioStampSerial = 0;
const audioSources = new Map(), audioBuffers = new WeakMap();
function audioSourceStamp(sid) {
  const src = SND[sid], old = audioSources.get(sid);
  if (old && old.src === src) return old.stamp;
  const stamp = ++audioStampSerial; audioSources.set(sid, { src, stamp }); return stamp;
}
function audioBufferStamp(buf) {
  let stamp = audioBuffers.get(buf); if (!stamp) { stamp = ++audioStampSerial; audioBuffers.set(buf, stamp); }
  return stamp;
}
function clearAudioPreviewURLs(urls) {
  for (const url of urls.values()) if (url) URL.revokeObjectURL(url);
  urls.clear();
}
// Shared asynchronous previews: an old job may complete after New/Open,
// but it must never publish a WAV or resync playback in the new document.
function cachedAudioPreview(urls, key, sid, make) {
  if (urls.has(key)) return urls.get(key) || null;
  const epoch = audioCacheEpoch, stamp = audioSourceStamp(sid);
  const current = () => audioCacheEpoch === epoch && audioSourceStamp(sid) === stamp && urls.get(key) === '';
  urls.set(key, '');
  (async () => {
    const b = await make(current); if (!b || !current()) return;
    urls.set(key, URL.createObjectURL(wavBlob(b))); syncAudio(true);
  })().catch(() => {}).finally(() => { if (urls.get(key) === '') urls.delete(key); });
  return null;
}
const CLIPEL = new Map();                // clip id -> the <audio> element that plays it in the preview
let hushAll = false;                     // everything muted in the preview while a voice-over records (voiceover.js)
let selClip = null;                      // selected clip id
const tracks = () => S.audioTracks || [];
const allClips = () => tracks().flatMap(T => T.clips.map(c => [T, c]));
const hasAudio = () => allClips().length > 0;
// sound to export: audio clips, or a video clip's own sound
const hasSound = () => hasAudio() || S.layers.some(L => (L.type === 'video' || L.type === 'page') && !L.p.mute && !L.hidden);
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const soundDur = c => S.sounds?.[c.sound]?.dur ?? c.in + c.len;
// a clip's loudness `at` seconds into it: linear fade in from its start and fade out into its end, times its level line
// A sound clip's own pan, -1 (left) to 1 (right), S seconds into its sound: its pan points ({s, v}, on the sound like
// its level points, joined by straight lines and flat past the ends), or else its one Pan (c.pan, -100 to 100). It
// adds to its track's pan, so a clip panned right on a track panned right goes further right.
function clipPanAt(c, s) {
  const k = c.pk; if (!k?.length) return Math.max(-1, Math.min(1, (+c.pan || 0) / 100));
  if (s <= k[0].s) return k[0].v; if (s >= k.at(-1).s) return k.at(-1).v;
  let i = 1; while (k[i].s < s) i++; const a = k[i - 1], b = k[i]; return a.v + (b.v - a.v) * (s - a.s) / ((b.s - a.s) || 1);
}
const panOf = (T, c, s) => Math.max(-1, Math.min(1, (+T.pan || 0) / 100 + clipPanAt(c, s)));
// an even-power fade (fiShape or foShape 'power', as a crossfade sets, xfade.js) follows a quarter of a sine, so two
// sounds crossing keep their loudness through the overlap
const fadeShape = (x, s) => s === 'power' ? Math.sin(x * Math.PI / 2) : x;
function clipGain(c, at) {
  const fi = c.fadeIn > 0 ? fadeShape(Math.min(1, Math.max(0, at / c.fadeIn)), c.fiShape) : 1;
  const fo = c.fadeOut > 0 ? fadeShape(Math.min(1, Math.max(0, (c.len - at) / c.fadeOut)), c.foShape) : 1;
  return fi * fo * levelAt(c, c.in + at);
}
// The level line (rubber band) of a clip: points [{s, v}], s seconds into its sound and v its level (1 as recorded, 0
// silent), joined by straight lines and flat before the first and after the last. The points sit on the sound, not on
// the timeline, so a clip moved, trimmed or split keeps its levels where they were in what is said or played.
function levelAt(c, s) {
  const k = c.vk; if (!k?.length) return 1;
  if (s <= k[0].s) return k[0].v;
  for (let i = 0; i < k.length - 1; i++) { const a = k[i], b = k[i + 1]; if (s <= b.s) return a.v + (b.v - a.v) * (s - a.s) / ((b.s - a.s) || 1); }
  return k[k.length - 1].v;
}
const dbOf = v => v <= 1e-4 ? '-∞ dB' : `${(20 * Math.log10(v)).toFixed(1)} dB`;
function syncAudio(force) {
  if (typeof Split !== 'undefined') Split.follow();
  const live = new Set();
  // playing here, or in the 3D view's own Play
  const on = playing || (typeof SceneEd !== 'undefined' && SceneEd.playing);
  if (tracks().some(T => T.duck) && S.layers.some(L => L.type === 'video' && !DUCKENV.has(L.p.asset))) duckReady();
  for (const [T, c] of allClips()) {
    const src0 = SND[c.sound]; if (!src0) continue;
    // a clip with quieted frequencies plays the quieted sound once it is worked out
    const src = (c.tune && typeof Tune !== 'undefined' && Tune.urlFor(c)) || (+c.derev > 0 && typeof Derev !== 'undefined' && Derev.urlFor(c)) || (c.spec?.length && typeof Spectral !== 'undefined' && Spectral.urlFor(c)) || (typeof Repair !== 'undefined' && Repair.on(c) && Repair.urlFor(c)) || src0;
    live.add(c.id);
    let el = CLIPEL.get(c.id);
    if (!el) { el = new Audio(); el.preload = 'auto'; CLIPEL.set(c.id, el); }
    if (el._src !== src) { el.src = src; el._src = src; }
    const at = time - c.start;
    const vol = Math.max(0, Math.min(1, (T.volume ?? 1) * clipGain(c, at) * duckGain(T, time)));
    el.muted = !!T.muted || hushAll || (soundSolo() && !T.solo); if (!(typeof AudioFX !== 'undefined' && AudioFX.bind(el, 't:' + T.id, T.fx, vol, panOf(T, c, c.in + Math.max(0, Math.min(c.len, at)))))) el.volume = vol;
    if (!on || at < 0 || at >= c.len) { if (!el.paused) el.pause(); continue; }
    const want = c.in + at;
    if (force || Math.abs(el.currentTime - want) > .08) { try { el.currentTime = want; } catch {} }
    if (el.paused) el.play().catch(() => {});
  }
  for (const [id, el] of CLIPEL) if (!live.has(id)) { el.pause(); if (typeof AudioFX !== 'undefined') AudioFX.unbind(el); el.removeAttribute('src'); el.load(); CLIPEL.delete(id); }
  if (typeof Nest !== 'undefined') Nest.syncSound(on, force);
}
// projects saved before multi-track audio had one soundtrack, S.audio, with its bytes inline; sounds keep theirs in .src
function adoptAudio(P, cache = SND) {
  if (P.audio && P.audio.src) {
    const A = P.audio, sid = newId('s'), start = A.offset || 0, len = Math.max(1 / FPS, Math.min(A.dur, (P.dur || A.dur) - start));
    (P.sounds ||= {})[sid] = { name: A.name, dur: A.dur, src: A.src };
    (P.audioTracks ||= []).push({ id: newId('t'), name: A.name.replace(/\.[^.]+$/, ''), muted: !!A.muted, volume: A.volume ?? 1,
      clips: [{ id: newId('c'), sound: sid, start, in: 0, len: len > 0 ? len : A.dur, fadeIn: A.fadeIn || 0, fadeOut: A.fadeOut || 0 }] });
  }
  delete P.audio;
  P.sounds ||= {}; P.audioTracks ||= [];
  for (const [sid, s] of Object.entries(P.sounds)) if (s.src) { cache[sid] = s.src; delete s.src; }
}
// add a sound (a data: URL) as a clip: on a new track unless `trackId` names one, starting at `at`, trimmed to the timeline
async function addSound(name, src, at = time, trackId = null) {
  const project = S, page = S.page, a = new Audio(); a.preload = 'metadata';
  const dur = await new Promise(resolve => {
    const done = n => { clearTimeout(timer); a.onloadedmetadata = a.onerror = null; resolve(n); };
    const timer = setTimeout(() => done(0), 15000);
    a.onloadedmetadata = () => done(a.duration); a.onerror = () => done(0); a.src = src;
  });
  a.removeAttribute('src'); a.load();
  if (S !== project || S.page !== page) return null;
  if (!Number.isFinite(dur) || dur <= 0) { status(`Could not read ${name}`); return null; }
  const sid = newId('s'); (S.sounds ||= {})[sid] = { name, dur }; SND[sid] = src;
  return addClip(sid, at, trackId);
}
function addClip(sid, at = time, trackId = null) {
  const snd = S.sounds[sid], start = frame(at < S.dur - .25 ? Math.max(0, at) : 0);
  const len = Math.max(1 / FPS, Math.min(snd.dur, S.dur - start));
  const c = { id: newId('c'), sound: sid, start, in: 0, len, fadeIn: 0, fadeOut: 0 };
  S.audioTracks ||= [];
  let T = trackId && S.audioTracks.find(x => x.id === trackId);
  if (!T) { T = { id: newId('t'), name: snd.name.replace(/\.[^.]+$/, ''), muted: false, volume: 1, clips: [] }; S.audioTracks.push(T); }
  T.clips.push(c); selClip = c.id; sel = null; selKey = null; selKeys = [];
  syncAudio(true); refresh();
  status(`Added ${snd.name} at ${fmtTime(start)}` + (len < snd.dur - .01 ? ' · trimmed to the timeline, drag its right edge to lengthen' : ''));
  return c;
}
function findClip(id) { for (const T of tracks()) { const c = T.clips.find(x => x.id === id); if (c) return [T, c]; } return [null, null]; }
function deleteClip(id = selClip) {
  const [T, c] = findClip(id); if (!c) return;
  T.clips = T.clips.filter(x => x !== c); if (selClip === id) selClip = null;
  syncAudio(); refresh(); status(`Deleted ${S.sounds?.[c.sound]?.name || 'clip'}`);
}
// split at the playhead: the selected clip, or every clip under the playhead. Fade-in stays on the left half,
// fade-out on the right.
function splitAudio(onlyId = null) {
  const t = frame(time); let n = 0;
  for (const T of tracks()) for (let i = 0; i < T.clips.length; i++) {
    const c = T.clips[i];
    if (onlyId && c.id !== onlyId) continue;
    if (t <= c.start + 1e-3 || t >= c.start + c.len - 1e-3) continue;
    const cut = t - c.start;
    const r = { ...c, id: newId('c'), start: t, in: c.in + cut, len: c.len - cut, fadeIn: 0, fadeOut: Math.min(c.fadeOut, c.len - cut) };
    if (c.spec) r.spec = c.spec.map(e => ({ ...e }));
    c.len = cut; c.fadeOut = 0; c.fadeIn = Math.min(c.fadeIn, cut);
    T.clips.splice(++i, 0, r); n++; if (onlyId) selClip = r.id;
  }
  if (!n) { status(onlyId ? 'Move the playhead inside the clip to split it' : 'No audio under the playhead'); return false; }
  syncAudio(true); refresh(); status(`Split ${n} audio clip${n > 1 ? 's' : ''} at ${fmtTime(t)}`); return true;
}
// fades can never overlap: fade in + fade out <= the clip's length
function clampFades(c) { c.fadeIn = Math.max(0, Math.min(c.fadeIn || 0, c.len)); c.fadeOut = Math.max(0, Math.min(c.fadeOut || 0, c.len - c.fadeIn)); }
// export: mix every unmuted clip between t0 and t1 into one 44.1 kHz stereo WAV, fades and track volumes included,
// each track and video clip through its clean-up (audiofx.js), then the mix brought to its loudness and limited
const DECODED = new Map();
// a sound clip's sound as its repairs leave it (repair.js): clipped peaks filled in, clicks taken out
async function soundOfClip(c) { const raw = await decodeSound(c.sound); return raw && typeof Repair !== 'undefined' && Repair.on(c) ? Repair.bufferFor(c, raw) : raw; }
// The same editable source processing must reach both standalone and placed
// sequence mixes. Repair is first; Tune/Derev include their preceding stages.
async function processedSoundOfClip(c, current = () => true) {
  const raw0 = await soundOfClip(c); if (!raw0 || !current()) return null;
  const raw = c.tune && typeof Tune !== 'undefined' ? await Tune.bufferFor(c, raw0) : +c.derev > 0 && typeof Derev !== 'undefined' ? await Derev.bufferFor(c, raw0) : c.spec?.length && typeof Spectral !== 'undefined' ? await Spectral.bufferFor(c, raw0) : raw0;
  return current() ? raw : null;
}
function decodeSound(sid) {
  const source = SND[sid], epoch = audioCacheEpoch, stamp = audioSourceStamp(sid), old = DECODED.get(sid);
  if (old?._stamp === stamp) return old;
  const current = () => audioCacheEpoch === epoch && audioSourceStamp(sid) === stamp;
  const task = (async () => {
    if (!source) throw new Error('That sound is not in the project any more');
    const buf = await (await fetch(source)).arrayBuffer();
    if (!current()) throw new DOMException('The sound source changed before decoding finished.', 'AbortError');
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    try {
      const decoded = await ac.decodeAudioData(buf);
      if (!current()) throw new DOMException('The sound source changed before decoding finished.', 'AbortError');
      return decoded;
    } finally { ac.close(); }
  })();
  task._stamp = stamp; DECODED.set(sid, task);
  task.catch(() => { if (DECODED.get(sid) === task) DECODED.delete(sid); });
  return task;
}
async function mixAudio(t0, t1) {
  const buf = await mixBuffer(t0, t1); if (!buf) return null;
  if (typeof AudioFX !== 'undefined') AudioFX.master(buf);
  return wavBlob(buf);
}
// the mix as an AudioBuffer; `only` ('t:' + a track's id or 'v:' + a video layer's) mixes just that, at no gain of its own
// a video clip's own sound left or right (its Pan, -100 to 100, keyable): from G on, through the balance the preview
// uses, over the stretch A to B, into DEST (straight in when it is never panned)
function panInto(ctx, L, g, dest, a, b, t0) {
  const at = t => Math.max(-1, Math.min(1, (+state(L, t).apan || 0) / 100));
  if (typeof AudioFX === 'undefined' || (!L.keys.apan?.length && !at(a))) { g.connect(dest); return; }
  const pn = AudioFX.balance(ctx); g.connect(pn.in); pn.out.connect(dest);
  if (L.keys.apan?.length && b - a > 1e-3) { const n = Math.max(2, Math.ceil((b - a) * 100) + 1), c = []; for (let k = 0; k < n; k++) c.push(at(a + (b - a) * k / (n - 1))); pn.curve(c, a - t0, b - a); }
  else pn.set(at(a));
}
// A movie's video stream can outlast the decoded audio by milliseconds or
// seconds. Reversed playback then starts in a silent part of the source.
// Integrate the actual positive playback-rate curve until its audio exists,
// rather than dropping the entire remaining clip for a negative offset.
function audioEntryDelay(rate, duration, missing) {
  if (missing <= 0) return 0;
  const step=duration/(rate.length-1);
  for(let i=0;i<rate.length-1;i++) {
    const p=rate[i], q=rate[i+1], area=(p+q)*step/2;
    if(missing>area){missing-=area;continue;}
    let lo=0,hi=step;
    for(let j=0;j<36;j++){const m=(lo+hi)/2, v=p*m+(q-p)*m*m/(2*step);if(v<missing)lo=m;else hi=m;}
    return i*step+(lo+hi)/2;
  }
  return null;
}
// Keep the original piecewise-linear automation after a clipped silent lead.
// Only the initial fractional sample interval is split; the remaining curve
// uses its original sample positions and does not allocate PCM copies.
function remainingAudioCurve(param,curve,start,duration,delay) {
  if(delay<=1e-9){param.setValueCurveAtTime(curve,start,duration);return;}
  const step=duration/(curve.length-1), at=delay/step, i=Math.min(curve.length-2,Math.floor(at)), f=at-i;
  if(f<1e-8){param.setValueCurveAtTime(curve.slice(i),start+i*step,duration-i*step);return;}
  const boundary=(i+1)*step;
  param.setValueAtTime(curve[i]+(curve[i+1]-curve[i])*f,start+delay);
  param.linearRampToValueAtTime(curve[i+1],start+boundary);
  if(i+1<curve.length-1)param.setValueCurveAtTime(curve.slice(i+1),start+boundary,duration-boundary);
}
function startMappedAudio(src,g,from,start,duration,gain,rate,keyed=true) {
  if(!src.buffer||from>=src.buffer.duration||duration<1e-3)return false;
  const delay=audioEntryDelay(rate,duration,-from);
  if(delay==null||duration-delay<1e-6)return false;
  if(keyed)remainingAudioCurve(src.playbackRate,rate,start,duration,delay);else src.playbackRate.value=rate[0];
  remainingAudioCurve(g.gain,gain,start,duration,delay);
  src.start(start+delay,Math.max(0,from));src.stop(start+duration);return true;
}
async function mixBuffer(t0, t1, only = null) {
  if (typeof Split !== 'undefined') Split.follow();
  // six channels when the mix is in surround (surround.js), two otherwise
  const SR = 44100, ctx = new OfflineAudioContext(typeof Surround !== 'undefined' && Surround.on() ? 6 : 2, Math.max(1, Math.ceil((t1 - t0) * SR)), SR); let any = false;
  const FX = typeof AudioFX !== 'undefined' ? AudioFX : null;
  await duckReady();
  for (const [T, c] of allClips()) {
    if (only && only !== 't:' + T.id) continue;
    if ((T.muted && !only) || !SND[c.sound]) continue;
    const a = Math.max(c.start, t0), b = Math.min(c.start + c.len, t1); if (b - a < 1e-3) continue;
    const raw = await processedSoundOfClip(c); if (!raw) continue;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = FX ? await FX.sourceBuffer(T, raw) : raw;
    // left or right: the same balance the preview plays through (none in the middle)
    const dest = FX ? await FX.input(ctx, T, !!only) : ctx.destination;
    if (FX && (T.pan || c.pan || c.pk?.length || c.place)) {
      const pn = FX.balance(ctx), at = u => panOf(T, c, c.in + (u - c.start));
      // a sound placed in a world (spatial.js) moves from side to side as the camera turns and passes it
      if ((c.pk?.length || c.place) && b - a > 1e-3) { const n = Math.max(2, Math.ceil((b - a) * 100) + 1), P = []; for (let k = 0; k < n; k++) P.push(at(a + (b - a) * k / (n - 1))); pn.curve(P, a - t0, b - a); }
      else pn.set(at(a));
      src.connect(g).connect(pn.in); pn.out.connect(dest);
    } else src.connect(g).connect(dest);
    const vol = Math.max(0, Math.min(1, T.volume ?? 1)), n = Math.max(2, Math.ceil((b - a) * 200) + 1), curve = new Float32Array(n);
    for (let k = 0; k < n; k++) { const at = a + (b - a) * k / (n - 1); curve[k] = vol * clipGain(c, at - c.start) * duckGain(T, at); }
    g.gain.setValueCurveAtTime(curve, a - t0, b - a);
    src.start(a - t0, c.in + (a - c.start), b - a); any = true;
  }
  // each video clip's own sound, at its speed (a ramp bends it), backwards when it plays backwards
  for (const L of S.layers) {
    if (only && only !== 'v:' + L.id) continue;
    if (L.type !== 'video' || (!only && (L.hidden || L.p.mute))) continue;
    const TG = L.parent != null && groupOf(L);
    if (timedGroup(TG)) { if (await mixTimedClip(ctx, L, TG, t0, t1, FX, only)) any = true; continue; }
    const a = Math.max(lin(L), t0), b = Math.min(lout(L), t1); if (b - a < 1e-3) continue;
    const raw = await clipSound(L.p.asset, L.p.reverse); if (!raw) continue;
    let buf = FX ? await FX.sourceBuffer(L, raw) : raw;
    if (L.p.keepPitch && FX?.keepPitch) buf = keptPitch(L, buf, FX);
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf;
    src.connect(g); panInto(ctx, L, g, FX ? await FX.input(ctx, L, !!only) : ctx.destination, a, b, t0);
    const n = Math.max(2, Math.ceil((b - a) * 200) + 1), gain = new Float32Array(n), rate = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const at = a + (b - a) * k / (n - 1), sp = Math.max(0, state(L, at).speed ?? 100) / 100;
      rate[k] = Math.max(.0001, sp); gain[k] = sp < .01 ? 0 : clipVolume(L, at);
    }
    const from = L.p.reverse ? buf.duration - srcTime(L, a) : srcTime(L, a);
    if(startMappedAudio(src,g,from,a-t0,b-a,gain,rate,!!L.keys.speed?.length)) any=true;
  }
  // pages placed in this one: each one's own mix, where it plays
  if (!only && typeof Nest !== 'undefined' && await Nest.mixInto(ctx, t0, t1)) any = true;
  return any ? ctx.startRendering() : null;
}
// a clip's recording moved against its speed (Keep pitch), from what speed it plays at each moment of the recording
function keptPitch(L, buf, FX) {
  const keyed = L.keys.speed?.length, sp0 = Math.max(0, L.p.speed ?? 100) / 100;
  if (!keyed && Math.abs(sp0 - 1) < 1e-3) return buf;
  let speed = () => sp0;
  if (keyed) {
    // where the clip is in its recording at each moment, and how fast it plays then
    const a = lin(L), b = lout(L), n = Math.max(2, Math.ceil((b - a) * 100) + 1), S0 = [], V = [];
    for (let k = 0; k < n; k++) { const t = a + (b - a) * k / (n - 1), s = srcTime(L, t); S0.push(L.p.reverse ? buf.duration - s : s); V.push(Math.max(0, state(L, t).speed ?? 100) / 100); }
    const up = S0[S0.length - 1] >= S0[0];
    speed = s => { let lo = 0, hi = n - 1; if (up ? s <= S0[0] : s >= S0[0]) return V[0]; if (up ? s >= S0[hi] : s <= S0[hi]) return V[hi];
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if ((S0[m] <= s) === up) lo = m; else hi = m; } const f = (s - S0[lo]) / ((S0[hi] - S0[lo]) || 1); return V[lo] + (V[hi] - V[lo]) * f; };
  }
  return FX.keepPitch(buf, speed, JSON.stringify([L.p.speed, L.keys.speed || null, L.p.reverse, L.in, L.out, L.p.vin]));
}
// a clip's own sound inside a group that keeps its own time: each stretch where the group's time runs straight on
// is played at that pace from where the clip is then, forwards or backwards (plain clips, at their own speed)
// Prepare the timing while this sequence is open. Nested composition can
// keep this immutable numerical plan without leaving the editor's project
// state swapped across an asynchronous source or audio-effect decode.
function planTimedClip(L, G, t0, t1) {
  const A = Math.max(t0, lin(G)), B = Math.min(t1, lout(G)), parts = [];
  if (B - A < 1e-3) return { L, parts };
  const own = Math.max(0, L.p.speed ?? 100) / 100, U = t => innerTime(G, t);
  const when = (q, u0) => { let lo = q.pa, hi = q.pb; const up = q.ub > q.ua;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if ((U(m) < u0) === up) lo = m; else hi = m; } return (lo + hi) / 2; };
  for (const q of groupPieces(G, A, B)) {
    const umin = Math.min(q.ua, q.ub), umax = Math.max(q.ua, q.ub), u0 = Math.max(umin, lin(L)), u1 = Math.min(umax, lout(L)); if (u1 - u0 < 1e-3) continue;
    const up = q.ub > q.ua, a = u0 <= umin + 1e-9 ? (up ? q.pa : q.pb) : when(q, up ? u0 : u1), b = u1 >= umax - 1e-9 ? (up ? q.pb : q.pa) : when(q, up ? u1 : u0);
    const pa = Math.min(a,b), pb = Math.max(a,b); if (pb - pa < 1e-3) continue;
    const back = !up !== !!L.p.reverse, s0 = srcTime(L, Math.max(lin(L), Math.min(lout(L), U(pa))));
    const pv = t => Math.max(-1, Math.min(1, (+state(L,t).apan || 0) / 100)); let pan = null;
    if (L.keys.apan?.length) { const n=Math.max(2,Math.ceil((pb-pa)*100)+1); pan=[]; for(let k=0;k<n;k++) pan.push(pv(pa+(pb-pa)*k/(n-1))); } else if (pv(pa)) pan=[pv(pa)];
    const n = Math.max(2, Math.ceil((pb - pa) * 200) + 1), gain = new Float32Array(n), rate = new Float32Array(n), h = Math.min(.004, (pb - pa) / 4);
    const was = INNER; INNER = G.id;
    try { for (let k = 0; k < n; k++) { const t = pa + (pb - pa) * k / (n - 1), tc = Math.max(pa + h, Math.min(pb - h, t));
      rate[k] = Math.max(.0001, Math.abs(U(tc + h) - U(tc - h)) / (2 * h) * own); gain[k] = clipVolume(L, U(t)); } } finally { INNER = was; }
    parts.push({pa,pb,back,s0,pan,gain,rate});
  }
  return { L, parts };
}
async function renderTimedClip(ctx, plan, t0, FX, only, current = () => true) {
  const {L,parts}=plan; if(!parts.length||!current()) return false;
  const fwd = await clipSound(L.p.asset, false); if (!fwd || !current()) return false;
  let any=false;
  for(const {pa,pb,back,s0,pan,gain,rate} of parts) {
    if(!current()) return false;
    const raw=back?await clipSound(L.p.asset,true):fwd; if(!raw||!current()) continue;
    const buf=FX?await FX.sourceBuffer(L,raw):raw; if(!buf||!current()) continue;
    const from=back?buf.duration-s0:s0;
    const src=ctx.createBufferSource(),g=ctx.createGain();src.buffer=buf;src.connect(g);
    const dest=FX?await FX.input(ctx,L,!!only,plan.bus):ctx.destination; if(!current())return false;
    if(FX&&pan){const pn=FX.balance(ctx);g.connect(pn.in);pn.out.connect(dest);if(pan.length>1)pn.curve(pan,pa-t0,pb-pa);else pn.set(pan[0]);}else g.connect(dest);
    if(startMappedAudio(src,g,from,pa-t0,pb-pa,gain,rate))any=true;
  }
  return current()&&any;
}
async function mixTimedClip(ctx, L, G, t0, t1, FX, only) {
  return renderTimedClip(ctx,planTimedClip(L,G,t0,t1),t0,FX,only);
}
// A video file's sound, decoded once (null for a clip with none), and the same backwards for one that plays so.
const CLIPSOUND = new Map();
function clipSound(asset, reversed = false) {
  const key = asset + (reversed ? ':r' : '');
  if (!CLIPSOUND.has(key)) CLIPSOUND.set(key, (async () => {
    if (reversed) {
      const fwd = await clipSound(asset); if (!fwd) return null;
      const out = new AudioBuffer({ length: fwd.length, numberOfChannels: fwd.numberOfChannels, sampleRate: fwd.sampleRate });
      for (let c = 0; c < fwd.numberOfChannels; c++) out.getChannelData(c).set(fwd.getChannelData(c).slice().reverse());
      return out;
    }
    const blob = VBLOB[asset]; if (!blob) return null;
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    try { return await ac.decodeAudioData(await blob.arrayBuffer()); } catch { return null; } finally { ac.close(); }
  })());
  return CLIPSOUND.get(key);
}
// Ducking: a music track set to duck dips while a video clip's own sound is loud (someone talking), easing down
// over a fifth of a second and back up over half a second after. DUCKENV holds each clip's loudness, 20 times a second.
const DUCKENV = new Map(), DUCK_DB = 0.7;
async function duckReady() {
  if (!tracks().some(T => T.duck)) return;
  for (const L of S.layers) {
    if (L.type !== 'video' || DUCKENV.has(L.p.asset)) continue;
    const buf = await clipSound(L.p.asset); if (!buf) { DUCKENV.set(L.p.asset, null); continue; }
    const ch = buf.getChannelData(0), step = Math.floor(buf.sampleRate / 20), env = new Float32Array(Math.ceil(ch.length / step));
    for (let i = 0; i < env.length; i++) { let sum = 0, n = 0; for (let j = i * step; j < Math.min(ch.length, (i + 1) * step); j += 4) { sum += ch[j] * ch[j]; n++; } env[i] = Math.sqrt(sum / Math.max(1, n)); }
    DUCKENV.set(L.p.asset, env);
  }
}
// how loud the clips' own sound is at t, 0 to 1, as heard (each clip's volume counted)
function speechAt(t) {
  let m = 0;
  for (const L of S.layers) {
    if (L.type !== 'video' || L.hidden || L.p.mute || !visibleAt(L, t)) continue;
    const env = DUCKENV.get(L.p.asset); if (!env) continue;
    const i = Math.floor(clipT(L, t) * 20); m = Math.max(m, (env[i] || 0) * clipVolume(L, t));
  }
  return m > .02 ? 1 : 0;
}
function duckGain(T, t) {
  if (!T.duck) return 1;
  // looks a little back for the release and a little ahead for the attack, so it moves before the words
  let k = 0; for (let d = -.5; d <= .2; d += .05) if (speechAt(t + d)) k = Math.max(k, d > 0 ? 1 - d / .2 : 1 + d / .5);
  return 1 - DUCK_DB * Math.min(1, k);
}
// 16-bit WAV; six channels are written as 5.1, with the speaker of each channel named in the file
function wavBlob(ab) {
  const ch = ab.numberOfChannels, n = ab.length, ext = ch > 2, H = ext ? 68 : 44, dv = new DataView(new ArrayBuffer(H + n * ch * 2));
  const str = (o, s) => [...s].forEach((x, i) => dv.setUint8(o + i, x.charCodeAt(0)));
  str(0, 'RIFF'); dv.setUint32(4, H - 8 + n * ch * 2, true); str(8, 'WAVEfmt '); dv.setUint32(16, ext ? 40 : 16, true); dv.setUint16(20, ext ? 0xFFFE : 1, true);
  dv.setUint16(22, ch, true); dv.setUint32(24, ab.sampleRate, true); dv.setUint32(28, ab.sampleRate * ch * 2, true);
  dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  if (ext) {
    // the extensible format: 16 bits used, the channel mask (front left, right, centre, low end, then the pair behind), plain PCM
    dv.setUint16(36, 22, true); dv.setUint16(38, 16, true); dv.setUint32(40, ch === 6 ? 0x3F : 0, true);
    [0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00, 0x80, 0x00, 0x00, 0xAA, 0x00, 0x38, 0x9B, 0x71].forEach((b, i) => dv.setUint8(44 + i, b));
  }
  str(H - 8, 'data'); dv.setUint32(H - 4, n * ch * 2, true);
  const chans = [...Array(ch)].map((_, i) => ab.getChannelData(i));
  for (let i = 0, o = H; i < n; i++) for (let k = 0; k < ch; k++, o += 2) { const v = Math.max(-1, Math.min(1, chans[k][i])); dv.setInt16(o, v < 0 ? v * 32768 : v * 32767, true); }
  return new Blob([dv], { type: 'audio/wav' });
}
function tick(ts) {
  if (!playing) return;
  time += (ts - last) / 1000; last = ts;
  if (time >= S.dur) { if (loop) { time %= S.dur; syncAudio(true); } else { time = S.dur; togglePlay(); return; } }
  syncAudio(); syncVideos(); render(); placeHead(); renderPropsValues(); requestAnimationFrame(tick);
}
function togglePlay() {
  playing = !playing; $('#play').innerHTML = playing ? ICON.pause : ICON.play; $('#play').classList.toggle('playing', playing);
  document.body.classList.toggle('is-playing', playing);
  if (playing) { if (time >= S.dur - 1e-3) time = 0; last = performance.now(); syncAudio(true); requestAnimationFrame(tick); }
  else { syncAudio(); syncVideos(); time = frame(time); refresh(); }
}
const step = n => { if (playing) togglePlay(); seek(frame(time) + n / FPS); };
$('#play').onclick = togglePlay;
$('#toStart').onclick = () => seek(0);
$('#toEnd').onclick = () => seek(S.dur);
$('#prevFrame').onclick = () => step(-1);
$('#nextFrame').onclick = () => step(1);
$('#loop').onclick = () => { loop = !loop; $('#loop').classList.toggle('on', loop); };
$('#guides').onclick = () => { guidesOn = !guidesOn; $('#guides').classList.toggle('on', guidesOn); render(); };

// ---------- audio tracks in the timeline ----------
const peaksCache = new Map();
function peaksFor(src) {
  if (peaksCache.has(src)) return peaksCache.get(src);
  const p = (async () => {
    const buf = await (await fetch(src)).arrayBuffer();
    const ac = new (window.AudioContext || window.webkitAudioContext)(), au = await ac.decodeAudioData(buf); ac.close();
    const ch = au.getChannelData(0), n = 4000, block = Math.floor(ch.length / n), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < block; j += 8) m = Math.max(m, Math.abs(ch[i * block + j])); out[i] = m; }
    return out;
  })();
  peaksCache.set(src, p); return p;
}
// A layer's transitions on its bar: a shaded stretch at its start or end, as long as the transition. Drag one to make
// it longer or shorter; double-click it to take the transition off.
function transitionHandles(bar, L, place) {
  for (const side of ['in', 'out']) {
    const tr = side === 'in' ? L.tin : L.tout; if (!tr?.kind) continue;
    const h = document.createElement('div'); h.className = 'trn ' + side;
    const name = (TRANSITIONS.find(x => x[0] === tr.kind) || [, tr.kind])[1];
    h.title = `${name} ${side}, ${tr.dur.toFixed(2)}s · drag to change its length, double-click to remove`;
    const size = () => { h.style.width = Math.max(6, t2x(lin(L) + tr.dur) - t2x(lin(L))) + 'px'; };
    size(); bar.appendChild(h);
    let d0 = tr.dur;
    h.addEventListener('pointerdown', () => { d0 = tr.dur; });
    dragOn(h, (ev, dx) => {
      const d = (side === 'in' ? dx : -dx) / (t2x(1) - t2x(0));
      tr.dur = Math.max(1 / FPS, Math.min(lout(L) - lin(L), Math.round((d0 + d) * FPS) / FPS)); size(); render();
    }, m => { if (m) refresh(); });
    h.addEventListener('dblclick', e => { e.stopPropagation(); if (side === 'in') delete L.tin; else delete L.tout; refresh(); status(`Took ${name} off ${L.name}`); });
  }
}
function setTransition(L, side, kind, dir) {
  if (kind === 'none') { if (side === 'in') delete L.tin; else delete L.tout; refresh(); return status(`No transition ${side} on ${L.name}`); }
  const was = side === 'in' ? L.tin : L.tout;
  const tr = { kind, dur: was?.dur || Math.min(kind === 'smooth' ? .4 : .6, (lout(L) - lin(L)) / 2), dir: dir || was?.dir || 'left' };
  if (side === 'in') L.tin = tr; else L.tout = tr;
  refresh();
  if (kind === 'smooth' && !Tween.partner(L, side === 'out')) return status(`Smooth cut ${side} on ${L.name}: it works once a clip ${side === 'in' ? 'ends where this one starts' : 'starts where this one ends'}`);
  status(`${(TRANSITIONS.find(x => x[0] === kind) || [])[1]} ${side} on ${L.name}: drag its end on the timeline to change its length`);
}
// From this clip to the next one on the timeline: they overlap by the transition's length, and the one drawn on top
// goes through it (coming in, or going out) while the other plays on underneath.
function transitionToNext(L, kind = 'fade', d = .6) {
  const next = S.layers.filter(o => o !== L && o.type !== 'camera' && lin(o) >= lin(L) + 1e-3 && Math.abs(lin(o) - lout(L)) < 1.01)
    .sort((a, b) => Math.abs(lin(a) - lout(L)) - Math.abs(lin(b) - lout(L)))[0];
  if (!next) return status('Nothing starts where this layer ends: put the next clip right after it first');
  // a smooth cut does not overlap the clips: it goes on the next clip's start, which must meet this one's end
  if (kind === 'smooth') {
    if (L.type !== 'video' || next.type !== 'video') return status('A smooth cut goes between two video clips');
    if (Math.abs(lin(next) - lout(L)) > 1.5 / FPS) return status(`${next.name} doesn't start where ${L.name} ends: put them back to back first`);
    next.tin = { kind, dur: Math.max(1 / FPS, Math.min(d, (lout(next) - lin(next)) / 2)), dir: 'left' }; if (L.tout?.kind === 'smooth') delete L.tout;
    refresh(); return status(`Smooth cut from ${L.name} to ${next.name}, ${next.tin.dur.toFixed(2)}s: the picture flows across the jump`);
  }
  const overlap = lout(L) - lin(next);
  if (overlap < d) {
    // the layer underneath plays on: it is the one that is lengthened, so the one on top keeps its timing
    const under = S.layers.indexOf(L) < S.layers.indexOf(next) ? L : next;
    if (under === L) L.out = Math.min(S.dur, lin(next) + d);
    else {
      // started earlier, a clip starts that much earlier in its source too, so every frame stays where it was
      const early = lin(next) - Math.max(0, lout(L) - d);
      next.in = lin(next) - early;
      if (next.type === 'video') next.p.vin = Math.max(0, (next.p.vin || 0) - early * Math.max(0, next.p.speed ?? 100) / 100);
    }
  }
  const len = Math.max(1 / FPS, Math.min(d, lout(L) - lin(next)));
  const top = S.layers.indexOf(L) > S.layers.indexOf(next) ? L : next;
  if (top === next) { next.tin = { kind, dur: len, dir: 'right' }; delete L.tout; }
  else { L.tout = { kind, dur: len, dir: 'left' }; delete next.tin; }
  refresh(); status(`${(TRANSITIONS.find(x => x[0] === kind) || [])[1]} from ${L.name} to ${next.name}, ${len.toFixed(2)}s`);
}
// a video clip's own sound, drawn faintly along its bar, as the bar plays it (its speed and direction included)
function clipWave(bar, L) {
  const cv = document.createElement('canvas'); cv.className = 'cwave'; bar.prepend(cv);
  peaksFor(VURL[L.p.asset]).then(pk => {
    const w = bar.clientWidth, h = bar.clientHeight, dur = S.assets[L.p.asset]?.dur || 0;
    if (!w || !h || !dur) return;
    const k = devicePixelRatio || 1; cv.width = w * k; cv.height = h * k;
    const c = cv.getContext('2d'); c.scale(k, k); c.fillStyle = L.p.mute ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.42)';
    for (let x = 0; x < w; x++) {
      const t = lin(L) + (lout(L) - lin(L)) * x / w, i = Math.floor(clipT(L, t) / dur * pk.length);
      const live = (state(L, t).speed ?? 100) > 1 ? 1 : 0;   // a held frame is silent
      const a = (pk[i] || 0) * h * .9 * Math.min(1, clipVolume(L, t)) * live; c.fillRect(x, (h - a) / 2, 1, Math.max(.5, a));
    }
  }).catch(() => {});
}
// Speed: a clip's own time, from its right-click menu. A ramp keys Speed from its start to its end; Hold this frame
// freezes the playhead's frame for two seconds and pushes the rest of the clip later.
function setSpeed(L, how) {
  delete L.keys.speed;
  if (how === 'up' || how === 'down') {
    const [a, b] = how === 'up' ? [100, 300] : [300, 100];
    setKey(L, 'speed', lin(L), a, 'easeInOut'); setKey(L, 'speed', lout(L), b, 'easeInOut');
  } else L.p.speed = how;
  SPEEDTAB.delete(L.id); refresh();
  status(how === 'up' ? `${L.name} speeds up from 100% to 300%` : how === 'down' ? `${L.name} slows from 300% to 100%` : `${L.name} plays at ${how}%`);
}
function holdFrame(L, hold = 2) {
  if (time <= lin(L) + 1e-3 || time >= lout(L) - 1e-3) return status('Move the playhead inside the clip to hold a frame');
  const at = frame(time), src = clipT(L, at), end = lout(L);
  sel = L.id; splitLayer(); const rest = S.layers.find(l => l.id === sel);
  // the still: the frame at the playhead, at no speed, for HOLD seconds
  const still = JSON.parse(JSON.stringify(L)); still.id = uid++; still.name = L.name + ' (hold)';
  still.in = at; still.out = at + hold; still.p.vin = src; still.p.reverse = false; still.p.speed = 0; delete still.keys.speed;
  // the rest of the clip, later by the hold, its keys with it
  rest.in = at + hold; rest.out = end + hold;
  for (const ks of Object.values(rest.keys)) for (const k of ks) if (k.t >= at - 1e-6) k.t += hold;
  S.layers.splice(S.layers.indexOf(rest), 0, still);
  if (rest.out > S.dur) S.dur = Math.ceil(rest.out * FPS) / FPS;
  sel = still.id; SPEEDTAB.clear(); refresh(); status(`Held the frame at ${fmtTime(at)} for ${hold}s`);
}
function audioTrackRow(T) {
  const row = rowEl('audio' + (T.muted ? ' off' : ''), `<span class="lt">${ICON.audio}</span><span class="ln" title="${esc(T.name)} · double-click to rename">${esc(T.name)}</span>
    <button class="ib duck${T.duck ? ' on' : ''}" data-a="duck" title="${T.duck ? 'Ducks under clip sound: click to stop' : 'Duck under clip sound: dip this track while a video clip\'s own sound is loud, like someone talking'}">Duck</button>
    <button class="ib solo ${T.solo ? 'is-on' : ''}" data-a="solo" title="${T.solo ? 'Stop soloing' : 'Solo: hear only this while you work'}">S</button>
    <button class="ib" data-a="mute" title="${T.muted ? 'Unmute track' : 'Mute track'}">${T.muted ? ICON.eyeOff : ICON.eye}</button>
    <button class="ib" data-a="del" title="Delete track">${ICON.trash}</button>`);
  row.dataset.track = T.id;
  row.querySelector('[data-a=mute]').onclick = () => { T.muted = !T.muted; syncAudio(); refresh(); };
  row.querySelector('[data-a=solo]').onclick = () => { T.solo = !T.solo; if (!T.solo) delete T.solo; syncAudio(); refresh(); status(T.solo ? `Soloing ${T.name}: the preview plays only soloed sound` : `${T.name} is not soloed`); };
  row.querySelector('[data-a=duck]').onclick = () => { T.duck = !T.duck; syncAudio(); refresh();
    status(T.duck ? `${T.name} dips while a clip's own sound is loud` : `${T.name} no longer ducks`); };
  row.querySelector('[data-a=del]').onclick = () => {
    S.audioTracks = tracks().filter(x => x !== T); if (T.clips.some(c => c.id === selClip)) selClip = null;
    syncAudio(); refresh(); status(`Deleted track ${T.name}`); };
  row.querySelector('.ln').addEventListener('dblclick', async () => { const n = await UI.prompt('Track name', T.name, 'Rename'); if (n) { T.name = n; refresh(); } });
  const ln = row.querySelector('.tln');
  for (const c of T.clips) ln.appendChild(clipEl(T, c));
  ln.addEventListener('pointerdown', e => { if (e.target === ln) { selClip = null; scrubFrom(e, ln); } });
  return row;
}
// one clip: drag the body to move it (also onto another audio track), the side edges to trim it, and the dots at its top
// corners to fade it in or out. Drag a dot back to its corner, or double-click it, to remove the fade.
let levelTap = null;                     // the level point clicked last, so a second click soon after takes it out
function clipEl(T, c) {
  const el = document.createElement('div'), H = 36;
  el.className = 'clip' + (c.id === selClip && !cur() ? ' sel' : '') + (T.muted ? ' muted' : '');
  el.dataset.clip = c.id;
  el.innerHTML = `<canvas></canvas><svg class="fadeline" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke"/></svg>
    <span>${c.link ? `<b class="pantag linktag" title="Follows ${esc(S.layers.find(l => l.id === c.link.layer)?.name || 'its clip')}: moves with it">${ICON.link}</b>` : ''}${esc(S.sounds?.[c.sound]?.name || 'audio')}${c.pk?.length ? '<b class="pantag" title="Pan moves across this clip">L↔R</b>' : c.pan ? `<b class="pantag" title="This clip's own pan">${c.pan < 0 ? 'L' : 'R'}${Math.abs(Math.round(c.pan))}</b>` : ''}</span><div class="th l" title="Trim start"></div><div class="th r" title="Trim end"></div>
    <i class="fdot l"></i><i class="fdot r"></i><svg class="levelline" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke"/></svg>`;
  const cv = el.querySelector('canvas'), svg = el.querySelector('svg'), path = svg.firstElementChild, dl = el.querySelector('.fdot.l'), dr = el.querySelector('.fdot.r');
  const lsvg = el.querySelector('.levelline'), lpath = lsvg.firstElementChild;
  el.title = 'Drag to move. Cmd or Ctrl-click to add a level point, drag points up and down, double-click one to remove it';
  const pps = () => span() / S.dur;                                   // pixels per second
  let pk = null;
  const draw = () => {
    if (!pk) return;
    const W = cv.width = Math.min(8000, Math.max(1, Math.round(el.offsetWidth * devicePixelRatio))), Hh = cv.height = Math.round(H * devicePixelRatio), g = cv.getContext('2d');
    const dur = soundDur(c); g.fillStyle = T.muted ? '#556' : '#7fc49c';
    for (let x = 0; x < W; x++) {
      const at = x / W * c.len, v = (pk[Math.floor((c.in + at) / dur * pk.length)] || 0) * clipGain(c, at), h = Math.max(1, v * Hh * .9);
      g.fillRect(x, (Hh - h) / 2, 1, h);
    }
  };
  const layout = () => {
    const w = Math.max(4, c.len * pps()), fi = c.fadeIn * pps(), fo = c.fadeOut * pps();
    el.style.left = t2x(c.start) + 'px'; el.style.width = w + 'px';
    dl.style.left = Math.min(w, fi) + 'px'; dr.style.left = Math.max(0, w - fo) + 'px';   // centred on the fade line's top end
    dl.classList.toggle('on', c.fadeIn > 0); dr.classList.toggle('on', c.fadeOut > 0);
    dl.title = c.fadeIn > 0 ? `Fade in ${c.fadeIn.toFixed(2)}s · drag, or double-click to remove` : 'Fade in: drag right';
    dr.title = c.fadeOut > 0 ? `Fade out ${c.fadeOut.toFixed(2)}s · drag, or double-click to remove` : 'Fade out: drag left';
    svg.setAttribute('viewBox', `0 0 ${w} ${H}`);
    // an even-power fade draws as its curve
    const bend = (x0, x1, up, sh) => sh !== 'power' ? `M${x0} ${up ? H : 0} L${x1} ${up ? 0 : H} ` : 'M' + Array.from({ length: 13 }, (_, k) => { const u = k / 12, v = up ? fadeShape(u, sh) : fadeShape(1 - u, sh); return `${x0 + (x1 - x0) * u} ${H - v * H}`; }).join(' L') + ' ';
    path.setAttribute('d', (c.fadeIn > 0 ? bend(0, fi, true, c.fiShape) : '') + (c.fadeOut > 0 ? bend(w - fo, w, false, c.foShape) : ''));
    // laid over the end of the clip before it (a crossfade, xfade.js): that part shows through, so both fades show
    const ov = Math.max(0, ...T.clips.filter(x => x !== c && x.start < c.start - 1e-3 && x.start + x.len > c.start + 1e-3).map(x => Math.min(x.start + x.len, c.start + c.len) - c.start)) * pps();
    el.style.maskImage = el.style.webkitMaskImage = ov > 1 ? `linear-gradient(to right, rgba(0,0,0,.55) ${ov}px, #000 ${ov}px)` : '';
    levels(w);
  };
  // the level line and its points: full volume along the top, silence at the bottom
  const LY = v => 3 + (1 - v) * (H - 6), LV = y => Math.max(0, Math.min(1, 1 - (y - 3) / (H - 6)));
  const levels = (w = Math.max(4, c.len * pps())) => {
    el.querySelectorAll('.vk').forEach(x => x.remove());
    const k = c.vk || [], show = k.length > 0 || c.id === selClip; lsvg.style.display = show ? '' : 'none'; if (!show) return;
    const xs = [0, ...k.map(q => (q.s - c.in) * pps()).filter(x => x > 0 && x < w), w];
    lsvg.setAttribute('viewBox', `0 0 ${w} ${H}`);
    lpath.setAttribute('d', xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${LY(levelAt(c, c.in + x / pps())).toFixed(1)}`).join(' '));
    k.forEach((q, i) => { const x = (q.s - c.in) * pps(); if (x < -1 || x > w + 1) return;
      const d = document.createElement('i'); d.className = 'vk'; d.dataset.i = i; d.style.left = x + 'px'; d.style.top = LY(q.v) + 'px';
      d.title = `${Math.round(q.v * 100)}% (${dbOf(q.v)}) · drag, or double-click to remove`; el.append(d); });
  };
  layout();
  if (SND[c.sound]) peaksFor(SND[c.sound]).then(p => { pk = p; draw(); }).catch(() => {});
  const pick = () => { selClip = c.id; sel = null; selKey = null; selKeys = []; document.querySelectorAll('#tlc .clip.sel').forEach(x => x.classList.remove('sel')); el.classList.add('sel'); };
  let st = null;
  const begin = () => { st = { start: c.start, in: c.in, len: c.len, fi: c.fadeIn, fo: c.fadeOut }; pick(); };
  for (const h of el.querySelectorAll('.th, .fdot')) h.addEventListener('pointerdown', begin);
  el.addEventListener('pointerdown', e => { if (!e.target.closest('.th, .fdot')) begin(); });
  const done = msg => moved => { if (moved) { syncAudio(true); refresh(); if (msg) status(msg()); } else refresh(); };
  // move: snap the start, and drop onto whichever audio track row the pointer is over
  let target = T;
  dragOn(el, (ev, dx) => {
    c.start = Math.max(0, snapT(x2t(t2x(st.start) + dx), ev, c)); layout();
    const r = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.trow.audio');
    document.querySelectorAll('#tlc .trow.audio.dropt').forEach(x => x.classList.remove('dropt'));
    target = (r && tracks().find(x => x.id === r.dataset.track)) || T;
    if (target !== T) r.classList.add('dropt');
  }, moved => {
    document.querySelectorAll('#tlc .trow.audio.dropt').forEach(x => x.classList.remove('dropt'));
    if (moved && target !== T) { T.clips = T.clips.filter(x => x !== c); target.clips.push(c); }
    done(() => `Moved to ${fmtTime(c.start)}${target !== T ? ' on ' + target.name : ''}`)(moved);
  });
  // trim: the left edge moves the start and the in-point together; the right edge sets the length (up to the source's end)
  dragOn(el.querySelector('.th.l'), (ev, dx) => {
    let d = snapT(x2t(t2x(st.start) + dx), ev, c) - st.start;
    d = Math.max(-st.in, -st.start, Math.min(st.len - 1 / FPS, d));
    c.start = st.start + d; c.in = st.in + d; c.len = st.len - d; clampFades(c); layout(); draw();
  }, done(() => `Clip starts at ${fmtTime(c.start)}`));
  dragOn(el.querySelector('.th.r'), (ev, dx) => {
    const end = snapT(x2t(t2x(st.start + st.len) + dx), ev, c);
    c.len = Math.max(1 / FPS, Math.min(soundDur(c) - c.in, end - c.start)); clampFades(c); layout(); draw();
  }, done(() => `Clip ends at ${fmtTime(c.start + c.len)}`));
  // fades: drag the dots; within 3 px of the corner counts as no fade
  const fadeDrag = (key, sign) => (ev, dx) => {
    let f = (key === 'fadeIn' ? st.fi : st.fo) + sign * dx / pps();
    // snap the dot's position on the timeline (playhead, markers, other clips' edges), then turn it back into a length
    const end = c.start + c.len, at = snapT(key === 'fadeIn' ? c.start + f : end - f, ev, c);
    f = key === 'fadeIn' ? at - c.start : end - at;
    f = Math.max(0, Math.min(c.len - (key === 'fadeIn' ? c.fadeOut : c.fadeIn), f));
    c[key] = f * pps() < 3 ? 0 : +f.toFixed(3); layout(); draw();
  };
  const fadeMsg = () => `Fade in ${c.fadeIn ? c.fadeIn.toFixed(2) + 's' : 'off'} · fade out ${c.fadeOut ? c.fadeOut.toFixed(2) + 's' : 'off'}`;
  dragOn(dl, fadeDrag('fadeIn', 1), done(fadeMsg));
  dragOn(dr, fadeDrag('fadeOut', -1), done(fadeMsg));
  for (const [d, key] of [[dl, 'fadeIn'], [dr, 'fadeOut']])
    d.addEventListener('dblclick', e => { e.stopPropagation(); c[key] = 0; syncAudio(); refresh(); status(fadeMsg()); });
  // level points: Cmd or Ctrl-click the clip adds one where the line is (and drags it), a point drags anywhere between
  // its neighbours, double-click takes it out. The list is copied before a change, since pieces split from one clip share it.
  const levelDrag = (e, q) => {
    e.stopImmediatePropagation(); e.preventDefault(); if (playing) togglePlay(); pick();
    const R = el.getBoundingClientRect(), k = c.vk, i = k.indexOf(q);
    const lo = i > 0 ? k[i - 1].s + 1e-3 : c.in, hi = i < k.length - 1 ? k[i + 1].s - 1e-3 : c.in + c.len;
    let moved = false;
    const mv = ev => { moved = true; q.s = +Math.max(lo, Math.min(hi, c.in + (ev.clientX - R.left) / pps())).toFixed(3); q.v = +LV(ev.clientY - R.top).toFixed(3);
      levels(); draw(); syncAudio(); status(`Level ${Math.round(q.v * 100)}% (${dbOf(q.v)}) at ${fmtTime(c.start + q.s - c.in)}`); };
    // a click that does not move leaves the line as it is, so a second click on the same point can take it out
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); syncAudio(true);
      if (moved) { levelTap = null; refresh(); } else levelTap = { c: c.id, s: q.s, at: performance.now() }; };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const dropLevel = i => { c.vk = c.vk.filter((_, j) => j !== i); if (!c.vk.length) delete c.vk; levelTap = null; syncAudio(true); refresh(); status('Level point removed'); };
  el.addEventListener('pointerdown', e => {
    const p = e.target.closest('.vk');
    if (p) { const i = +p.dataset.i;
      if (levelTap?.c === c.id && Math.abs(levelTap.s - c.vk[i].s) < 1e-6 && performance.now() - levelTap.at < 450) { e.stopImmediatePropagation(); e.preventDefault(); return dropLevel(i); }
      c.vk = c.vk.map(q => ({ ...q })); return levelDrag(e, c.vk[i]); }
    if (e.button || !(e.metaKey || e.ctrlKey) || e.target.closest('.th, .fdot')) return;
    const R = el.getBoundingClientRect(), s = +(c.in + (e.clientX - R.left) / pps()).toFixed(3);
    c.vk = [...(c.vk || []).map(q => ({ ...q })), { s, v: +levelAt(c, s).toFixed(3) }].sort((a, b) => a.s - b.s);
    levels(); levelDrag(e, c.vk.find(q => q.s === s));
  }, true);
  el.addEventListener('dblclick', e => { const p = e.target.closest('.vk'); if (p) { e.stopPropagation(); dropLevel(+p.dataset.i); } });
  return el;
}

// ---------- fullscreen preview ----------
// the composition alone on black, scaled to fit the screen. Space plays, arrows step (Shift: a second), Home and End
// jump, click the bar to scrub, Esc or F leaves.
function fullscreenView() {
  if ($('#fsview')) return;
  const wrap = document.createElement('div'); wrap.id = 'fsview';
  wrap.innerHTML = `<canvas></canvas><div class="fsbar"><button class="ib fsplay"></button><span class="fstc"></span>
    <div class="fsprog"><i></i></div><button class="ib fsclose" title="Exit fullscreen  Esc">${ICON.expand}</button></div>`;
  document.body.appendChild(wrap);
  const c = wrap.querySelector('canvas'), g = c.getContext('2d'), bar = wrap.querySelector('.fsbar'), prog = wrap.querySelector('.fsprog');
  let raf = 0, idle = 0, open = true;
  const close = () => { if (!open) return; open = false; cancelAnimationFrame(raf); clearTimeout(idle); wrap.remove();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); refresh(true, false); };
  const frameLoop = () => {
    if (!open) return;
    const W = wrap.clientWidth, H = wrap.clientHeight, k = Math.min(W / S.w, H / S.h), dpr = devicePixelRatio || 1;
    const cw = Math.round(S.w * k * dpr), ch = Math.round(S.h * k * dpr);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; c.style.width = S.w * k + 'px'; c.style.height = S.h * k + 'px'; }
    renderScene(g, time, k * dpr);
    // the button's icon only when it changes: rewritten every frame, a click pressed on the old icon and let go on
    // the new one never counted
    const btn = wrap.querySelector('.fsplay'), want = playing ? 'pause' : 'play';
    if (btn.dataset.shows !== want) { btn.innerHTML = playing ? ICON.pause : ICON.play; btn.dataset.shows = want; }
    wrap.querySelector('.fstc').textContent = `${fmtTime(time)} / ${fmtTime(S.dur)}`;
    prog.firstElementChild.style.width = (time / S.dur * 100) + '%';
    raf = requestAnimationFrame(frameLoop);
  };
  // the controls fade out when the mouse rests
  const wake = () => { wrap.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => wrap.classList.add('idle'), 1800); };
  wrap.addEventListener('pointermove', wake);
  wrap.querySelector('.fsplay').onclick = e => { e.stopPropagation(); togglePlay(); };
  wrap.querySelector('.fsclose').onclick = e => { e.stopPropagation(); close(); };
  const playable = !S.mode;                            // a picture (or a model) has nothing to play: its bar is hidden too
  if (!playable) bar.querySelector('.fsplay').style.display = bar.querySelector('.fsprog').style.display = bar.querySelector('.fstc').style.display = 'none';
  c.addEventListener('click', () => { if (playable) togglePlay(); });
  prog.addEventListener('pointerdown', e => {
    e.stopPropagation(); if (playing) togglePlay();
    const mv = ev => { const r = prog.getBoundingClientRect(); time = frame(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * S.dur); syncAudio(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    mv(e); addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  // Its own keys, and none of the editor's: F would hide the panels behind it, and arrows would nudge a layer.
  const key = e => { if (!open) return removeEventListener('keydown', key, true);
    if (e.metaKey || e.ctrlKey) return;                       // the browser's own shortcuts
    e.stopImmediatePropagation();
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, step = e.shiftKey ? 1 : 1 / FPS;
    const go = t => { if (playing) togglePlay(); time = frame(Math.max(0, Math.min(S.dur, t))); syncAudio(); };
    if (k === 'Escape' || k === 'f') close();
    else if (k === ' ') { if (playable) togglePlay(); }
    else if (k === 'ArrowLeft') go(time - step);
    else if (k === 'ArrowRight') go(time + step);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(S.dur);
    else return;
    e.preventDefault(); wake(); };
  addEventListener('keydown', key, true);
  document.addEventListener('fullscreenchange', function fc() { if (!document.fullscreenElement) { document.removeEventListener('fullscreenchange', fc); close(); } });
  wrap.requestFullscreen?.().catch(() => {});          // if the browser refuses, it still fills the window
  wake(); frameLoop();
}
$('#fullscreen').onclick = () => fullscreenView();

// ---------- artboard ----------
// Size presets, grouped. Changing size re-lays out the content: "Fit" scales it uniformly to fit the new frame
// and centres it (default), "Keep" leaves sizes alone and only re-centres. Keyframed positions move with it.
const SIZES = [
  ['Social', 'Instagram post', 1080, 1080], ['Social', 'Instagram portrait', 1080, 1350], ['Social', 'Story / Reel', 1080, 1920],
  ['Social', 'TikTok', 1080, 1920], ['Social', 'YouTube Shorts', 1080, 1920], ['Social', 'X / Twitter post', 1600, 900],
  ['Social', 'LinkedIn post', 1200, 1200], ['Social', 'Facebook cover', 1640, 624], ['Social', 'YouTube thumbnail', 1280, 720],
  ['Video', '720p HD', 1280, 720], ['Video', '1080p Full HD', 1920, 1080], ['Video', '1440p QHD', 2560, 1440],
  ['Video', '4K UHD', 3840, 2160], ['Video', 'Vertical 1080p', 1080, 1920], ['Video', 'Cinema 2.39:1', 2048, 858], ['Video', '360 video 4K', 3840, 1920], ['Video', '360 video 5.7K', 5760, 2880], ['Other', 'Dome master 4K', 4096, 4096],
  ['Web', 'Banner 3:1', 1500, 500], ['Web', 'Leaderboard ad', 728, 90], ['Web', 'Open Graph image', 1200, 630],
  ['Web', 'Presentation 16:9', 1920, 1080], ['Web', 'Presentation 4:3', 1600, 1200],
  ['Other', 'Square', 1080, 1080], ['Other', 'Portrait 4:5', 1080, 1350], ['Other', 'Landscape 16:9', 1920, 1080],
];
let resizeMode = 'fit';
function resizeComp(w, h, mode = resizeMode) {
  w = Math.max(16, Math.min(8192, Math.round(w))); h = Math.max(16, Math.min(8192, Math.round(h)));
  if (w === S.w && h === S.h) return;
  const k = mode === 'fit' ? Math.min(w / S.w, h / S.h) : 1, ox = S.w / 2, oy = S.h / 2;
  const X = v => (v - ox) * k + w / 2, Y = v => (v - oy) * k + h / 2, Z = v => v * k;
  const map = { x: X, y: Y, ...(k !== 1 ? { w: Z, h: Z, size: Z, strokeWidth: Z, radius: Z, blur: Z, shadow: Z, spacing: Z } : {}) };
  for (const L of S.layers) for (const [p, f] of Object.entries(map)) {
    if (typeof L.p[p] === 'number') L.p[p] = Math.round(f(L.p[p]) * 100) / 100;
    for (const key of L.keys[p] || []) if (typeof key.v === 'number') key.v = Math.round(f(key.v) * 100) / 100;
  }
  S.w = w; S.h = h; refresh(); status(`Canvas ${w}×${h}${k !== 1 ? ` · content scaled ${Math.round(k * 100)}%` : ''}`);
}
function renderBoard() {
  $('#aw').value = S.w; $('#ah').value = S.h; $('#adur').value = +S.dur.toFixed(2); $('#outtc').textContent = fmtTime(S.dur);
  const bgVar = varName(S.bg);
  $('#abg').classList.toggle('linked', !!bgVar);
  $('#abg').innerHTML = `<i style="background:${resolveColor(S.bg)}"></i><span>${bgVar ? '--' + bgVar : S.bg.toUpperCase()}</span>`;
  renderVars();
  const m = SIZES.find(s => s[2] == S.w && s[3] == S.h);
  $('#asize').innerHTML = `<span>${m ? m[1] : `Custom ${ratio(S.w, S.h)}`}</span>${ICON.chev}`;
  $('#aresize').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === resizeMode));
  if (typeof Rates !== 'undefined') Rates.board();
}
const ratio = (w, h) => { const g = (a, b) => b ? g(b, a % b) : a, d = g(w, h), a = w / d, b = h / d; return a <= 32 && b <= 32 ? `${a}:${b}` : (w / h).toFixed(2) + ':1'; };
const board = (k, v) => { S[k] = v; time = Math.min(time, S.dur); refresh(); };
$('#aw').onchange = e => resizeComp(+e.target.value || S.w, S.h, 'keep');
$('#ah').onchange = e => resizeComp(S.w, +e.target.value || S.h, 'keep');
$('#adur').onchange = e => setDuration(+e.target.value || S.dur);
$('#abg').onclick = e => UI.color(e.currentTarget, resolveColor(S.bg), c => { S.bg = c; render(); renderBoard(); },
  { vars: Object.entries(S.vars || {}), linked: varName(S.bg), onNew: async hex => { const name = await newColorVar(hex); if (name) { S.bg = `var(--${name})`; refresh(); } return name; } });

// ---------- colour constants ----------
const varOk = n => /^[a-z][\w-]{0,23}$/i.test(n);
async function newColorVar(hex, suggested = '') {
  const taken = new Set(Object.keys(S.vars || {}));
  let guess = suggested || (taken.has('accent') ? '' : 'accent');
  for (let i = 2; !guess; i++) if (!taken.has('color-' + i)) guess = 'color-' + i;
  const raw = await UI.prompt('Name the colour (used as --name)', guess, 'Make constant'); if (!raw) return null;
  const name = raw.trim().replace(/^--/, '').replace(/\s+/g, '-').toLowerCase();
  if (!varOk(name)) { status('A name is letters, digits and dashes, starting with a letter'); return null; }
  if (taken.has(name)) { status(`--${name} already exists`); return null; }
  (S.vars ||= {})[name] = hex; status(`Made --${name}`); return name;
}
// every colour linked to --NAME, set to HEX: for deleting a constant without changing how anything looks
function unlinkVar(name, hex) {
  const ref = `var(--${name})`, swap = v => v === ref ? hex : v;
  for (const L of S.layers) { for (const k of COLORS) L.p[k] = swap(L.p[k]); for (const k of COLORS) (L.keys[k] || []).forEach(kf => kf.v = swap(kf.v)); }
  S.bg = swap(S.bg);
}
// a constant's value in MODE (the first mode's go in S.vars)
function setConst(name, hex, mode = activeMode()) {
  if (mode && mode !== baseMode()) ((S.vmodeVals ||= {})[mode] ||= {})[name] = hex; else (S.vars ||= {})[name] = hex;
}
const vmodeOk = m => /^[\w][\w ,.-]{0,23}$/.test(m);
async function addVMode(suggested) {
  const taken = new Set(S.vmodes || []);
  const guess = suggested || (!taken.has('Dark') ? 'Dark' : (() => { for (let i = 2; ; i++) if (!taken.has('Mode ' + i)) return 'Mode ' + i; })());
  const raw = suggested || await UI.prompt('Name the mode', guess, 'Add mode'); if (!raw) return null;
  const m = raw.trim();
  if (!vmodeOk(m)) { status('A mode name is up to 24 letters, digits and spaces'); return null; }
  if (taken.has(m)) { status(`There is already a mode called ${m}`); return null; }
  S.vmodes = [...(S.vmodes?.length ? S.vmodes : [m === 'Light' ? 'Default' : 'Light']), m]; S.vmode = m; refresh();
  status(`${m}: every colour starts as it is in ${baseMode()}; change them here`); return m;
}
function renameVMode(from, to) {
  to = String(to || '').trim(); if (!vmodeOk(to)) throw new Error('A mode name is up to 24 letters, digits and spaces');
  if (from === to) return; if ((S.vmodes || []).includes(to)) throw new Error(`There is already a mode called ${to}`);
  S.vmodes = S.vmodes.map(m => m === from ? to : m); if (S.vmodeVals?.[from]) { S.vmodeVals[to] = S.vmodeVals[from]; delete S.vmodeVals[from]; }
  if (S.vmode === from) S.vmode = to; for (const L of S.layers) if (L.p.vmode === from) L.p.vmode = to;
}
function deleteVMode(m) {
  if (m === baseMode()) throw new Error(`${m} is the first mode, which the others start from: it can be renamed, not deleted`);
  S.vmodes = S.vmodes.filter(x => x !== m); delete S.vmodeVals?.[m]; if (S.vmode === m) S.vmode = baseMode();
  for (const L of S.layers) if (L.p.vmode === m) L.p.vmode = '';
  if (S.vmodes.length < 2) { delete S.vmodes; delete S.vmodeVals; delete S.vmode; }
}
// the constants as CSS custom properties: the first mode on :root, each other on [data-mode="name"]
function varsCSS() {
  const block = (sel, mode) => `${sel} {\n${Object.keys(S.vars || {}).map(n => `  --${n}: ${constIn(n, mode)};`).join('\n')}\n}`;
  const modes = S.vmodes?.length > 1 ? S.vmodes : [null];
  return modes.map((m, i) => i ? block(`[data-mode="${m.toLowerCase().replace(/\s+/g, '-')}"]`, m) : block(':root', m)).join('\n\n') + '\n';
}
function vmodeMenu(t) {
  const am = activeMode();
  UI.menu(t, [{ value: 'add', label: 'Add a mode…' }, { value: 'rename', label: `Rename ${am}…` }, ...(am !== baseMode() ? [{ value: 'delete', label: `Delete ${am}` }] : []), { value: 'css', label: 'Copy the colours as CSS', group: 'Hand off' }], null, async v => {
    try {
      if (v === 'add') await addVMode();
      else if (v === 'rename') { const to = await UI.prompt('Rename the mode', am, 'Rename'); if (to) { renameVMode(am, to); refresh(); status(`Renamed ${am} to ${to.trim()}`); } }
      else if (v === 'delete') { deleteVMode(am); refresh(); status(`Deleted the ${am} mode`); }
      else if (v === 'css') { const css = varsCSS(); try { await navigator.clipboard.writeText(css); status('Copied the colours as CSS, a block for each mode'); } catch { save1(new Blob([css], { type: 'text/css' }), 'colours.css'); status('Saved the colours as colours.css'); } }
    } catch (e) { status(e.message); }
  });
}
function renderVars() {
  const box = $('#avars'); if (!box) return;
  const vars = Object.entries(S.vars || {});
  const am = activeMode(), modes = S.vmodes?.length > 1 ? S.vmodes : null;
  box.innerHTML = (modes ? `<div class="vmodebar"><div class="seg">${modes.map(m => `<button data-vmode="${esc(m)}" class="${m === am ? 'on' : ''}" title="Show the document in ${esc(m)}, and set its colours here">${esc(m)}</button>`).join('')}</div><button class="ib" data-vmodemenu title="Add, rename or delete a mode, or copy the colours as CSS">${ICON.chev}</button></div>` : '')
    + vars.map(([n, c0]) => { const c = constIn(n, am) || c0; return `<div class="varrow"><button class="swatch" data-var="${n}" title="Change --${n}${modes ? ` in ${esc(am)}` : ''}: every colour linked to it follows"><i style="background:${c}"></i><span>--${n}</span></button><button class="ib" data-delvar="${n}" title="Delete --${n} (colours linked to it keep its colour)">${ICON.trash}</button></div>`; }).join('')
    + `<div class="btnrow"><button class="tb small" data-addvar>+ Add colour</button>${vars.length ? `<button class="tb small" data-addvmode title="Another set of values for the same colours, such as Dark">+ Add mode</button>` : ''}</div>`;
}
$('#avars')?.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.addvar !== undefined) { if (await newColorVar(PALETTE[Object.keys(S.vars || {}).length % PALETTE.length])) refresh(); }
  else if (t.dataset.delvar) { const n = t.dataset.delvar; unlinkVar(n, S.vars[n]); delete S.vars[n]; for (const m in S.vmodeVals || {}) delete S.vmodeVals[m][n]; refresh(); status(`Deleted --${n}`); }
  else if (t.dataset.var) { const n = t.dataset.var, am = activeMode();
    UI.color(t, constIn(n, am), c => { if (isColor(c)) { setConst(n, c, am); render(); renderVars(); renderPropsValues(); renderLayers(); } }); }
  else if (t.dataset.vmode) { S.vmode = t.dataset.vmode; refresh(); status(`Showing the colours in ${S.vmode}`); }
  else if (t.dataset.addvmode !== undefined) await addVMode();
  else if (t.dataset.vmodemenu !== undefined) vmodeMenu(t);
});
$('#asize').onclick = e => UI.menu(e.currentTarget,
  [...SIZES.map(([g, l, w, h]) => ({ group: g, value: l, label: l, hint: `${w}×${h}` })),
   { group: 'Custom', value: '__custom', label: 'Custom size…', hint: 'W × H' },
   { group: 'New projects', value: '__default', label: 'Use this size for new projects', hint: `${S.w}×${S.h}` },
   ...(defaultSize().w !== 1080 || defaultSize().h !== 1080 ? [{ group: 'New projects', value: '__undefault', label: 'Start new projects at 1080×1080' }] : [])],
  SIZES.find(s => s[2] == S.w && s[3] == S.h)?.[1],
  async v => {
    if (v === '__default' || v === '__undefault') {
      try { if (v === '__default') localStorage.setItem('riptide.defaultSize', `${S.w}x${S.h}`); else localStorage.removeItem('riptide.defaultSize'); }
      catch { return status('This browser will not keep it'); }
      return status(v === '__default' ? `New projects start at ${S.w}×${S.h}` : 'New projects start at 1080×1080');
    }
    if (v !== '__custom') { const [, , w, h] = SIZES.find(s => s[1] === v); return resizeComp(w, h); }
    const r = await UI.prompt('Canvas size (width × height)', `${S.w} × ${S.h}`, 'Resize'); if (!r) return;
    const m = r.match(/(\d+)\s*[x×*, ]\s*(\d+)/i); if (!m) return status('Type a size like 1920 × 1080');
    resizeComp(+m[1], +m[2]);
  });
$('#aswap').onclick = () => resizeComp(S.h, S.w);
$('#aresize').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; resizeMode = b.dataset.v; renderBoard();
  status(resizeMode === 'fit' ? 'Resizing scales the content to fit the new frame' : 'Resizing keeps content at its size and re-centres it'); };
UI.scrub($('#board'), i => i.dispatchEvent(new Event('change')));
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => newLayer(b.dataset.add));
$('#help').onclick = e => UI.menu(e.currentTarget, [{ value: 'guides', label: 'Guide library', hint: 'F1' }, { value: 'contextHelp', label: 'Explain a control', hint: 'Shift F1' }, { value: 'tutorial', label: 'Tutorial (the short tour)' },
  { value: 'keys', label: 'Keyboard shortcuts', hint: '?' }, { value: 'palette', label: 'Search commands', hint: isMac ? '⌘P' : 'Ctrl P' },
  { value: 'updates', label: $('#help').classList.contains('dot') ? 'Update ready…' : 'Check for updates…' }], null,
  v => v === 'guides' ? Guides.open() : v === 'contextHelp' ? ContextHelp.toggle() : v === 'tutorial' ? Tutorial.resume() : v === 'keys' ? cheatSheet() : v === 'updates' ? Updates.open() : palette());
$('#guideBtn').onclick = () => Guides.open();
// 3D: the solid shapes, a model from a file, and the camera that films them
$('#add3d').onclick = e => UI.menu(e.currentTarget, [...R3D.SHAPES.map(([value, label]) => ({ value, label, group: 'Shapes' })),
  { value: 'model', label: 'Import a model…', hint: '.glb .gltf .fbx .obj .stl', group: 'Model' }, { value: 'camera', label: 'Camera', group: 'Camera' },
  ...Object.entries(World.PRESETS).map(([v, P]) => ({ value: 'world:' + v, label: P.label, hint: P.hint, group: 'World' })),
  { value: 'world:', label: 'Empty world', hint: 'Sky, ocean and sun to build on', group: 'World' }], null,
  v => v === 'model' ? modelInput.click() : v === 'camera' ? addCamera() : v.startsWith('world:') ? addWorld(v.slice(6)) : add3d(v),
  it => it.value.startsWith('world:') ? ICON.world : it.value === 'camera' ? ICON.camera : it.value === 'model' ? ICON.model : ICON.cube);
// A 3D world goes at the bottom, under everything: 3D shapes and models added after it stand in it.
function addWorld(preset) {
  const L = makeLayer('world', NEW_LAYER.world(), '3D world'); S.layers.splice(S.layers.indexOf(L), 1); S.layers.unshift(L);
  if (preset) applyWorld(L, preset, false);
  sel = L.id; freshLayer = L.id; refresh();
  status(`Added ${L.name}: 3D shapes and models above it stand in it. Move through it with Travel and Look around, or add a camera`);
  return L;
}
// a scene to start from: its settings and props, and the slow camera move it is keyed with
function applyWorld(L, name, announce = true) {
  const P = World.PRESETS[name]; if (!P) return;
  for (const k of World.FIELDS) delete L.keys[k];
  Object.assign(L.p, structuredClone(P.p)); L.name = P.label; L.p.shots = [];
  // a scene that builds its props for the composition's length, and films them with its own camera
  if (P.objects) { L.p.objects = World.ensureIds(P.objects(S.dur)); const cam = L.p.objects.find(x => x.type === 'camera'); if (cam) L.p.shots = [{ t: 0, cam: cam.id }]; }
  // a scene cut between several cameras brings its own cuts
  if (P.shots && L.p.objects?.length) L.p.shots = structuredClone(P.shots);
  for (const [k, ks] of Object.entries(P.keys?.(S.dur) || {})) for (const [t, v, ease] of ks) setKey(L, k, t, v, ease || 'easeInOut');
  if (P.camera) { const C = S.layers.find(x => x.type === 'camera') || addCamera(true); Object.assign(C.p, P.camera(S.h)); }
  if (announce) { refresh(); status(`${L.name}: ${P.hint}`); }
}

function refresh(full = true, record = true) {
  reconcileDirectVideoLayers(); // stop an old sequence/layer before drawing a new one
  if (typeof Nest !== 'undefined') Nest.prunePictures?.(); // nested canvases are derived, not undo media
  if (typeof Rates !== 'undefined') Rates.sync();           // the project's frame rate (rates.js)
  if (typeof Split !== 'undefined') Split.follow();         // sounds split off a clip move with it (split.js)
  if (typeof Blend !== 'undefined') Blend.sync();           // a blend's steps kept to its count (blend.js)
  render(); placeHead();
  if (full) { renderLayers(); renderAssets(); renderProps(); renderTracks(); renderBoard(); if (record) commit(); }
}

// ---------- files: Save / Save As / Open, like a desktop app ----------
// Uses the File System Access API (the browser's own save/open dialogs) where available,
// and falls back to a download / file input elsewhere (Safari, Firefox).
let projectName = 'Untitled', fileHandle = null;
const FS = 'showSaveFilePicker' in window;
// .rip is the project file; .wob files from before the rename still open
const FILE_TYPES = [{ description: 'Riptide project or Flash file', accept: { 'application/x-riptide+json': ['.rip', '.wob'], 'application/x-shockwave-flash': ['.swf'] } }];
const SAVE_FILE_TYPES = [{ description: 'Riptide project', accept: { 'application/x-riptide+json': ['.rip'] } }];
// video files live outside the project state (so undo stays fast) and are embedded only when saving
// A split-off sound normally shares the video asset stored in the project. If
// its picture was removed, the retained original Blob still supplies the
// unchanged audio. Never write a session-only object URL to a project file.
function soundSourceForFile(id, snd) {
  const source = SND[id] || snd.src;
  if (typeof source === 'string' && !source.startsWith('blob:')) return source;
  return snd.video ? VLOAD[snd.video]?.src || VBLOB[snd.video] || null : null;
}
async function serialize() {
  // Capture the project, all its media references and named versions in the same
  // turn. Large footage is encoded later, while the editor can keep accepting edits.
  const P = JSON.parse(JSON.stringify(S));
  const videos = Object.entries(P.assets || {}).filter(([, a]) => a.kind === 'video').map(([id, a]) => [a, VLOAD[id]?.src || VBLOB[id] || a.src]);
  // The library is part of the project even if a source has no timeline clips.
  // Split-off footage sound keeps its video reference instead of a duplicate,
  // unless its picture has been removed: then embed the retained source.
  const sounds = [];
  for (const [sid, snd] of Object.entries(P.sounds || {})) {
    if (snd.video && P.assets?.[snd.video]) continue;
    const source = soundSourceForFile(sid, snd);
    if (!source) throw new Error(`The sound “${snd.name || 'Audio'}” is unavailable. Bring it back into the project before saving.`);
    sounds.push([snd, source]);
  }
  const capturedVersions = typeof HistoryPanel !== 'undefined' ? HistoryPanel.capture(true) : null;
  for (const [a, source] of videos) {
    if (!source) throw new Error(`The footage “${a.name || 'Video'}” is unavailable. Bring it back into the project before saving.`);
    a.src = typeof source === 'string' ? source : await readURL(source);
  }
  for (const [snd, source] of sounds) snd.src = typeof source === 'string' ? source : await readURL(source);
  const versions = capturedVersions ? await HistoryPanel.pack(true, capturedVersions) : null;
  return JSON.stringify({ format: 'riptide', version: 3, project: P, ...(versions ? { versions } : {}) });
}
function setDirty(d) {
  editRevision++; if (d) contentRevision++; dirty = d; $('#docname').textContent = projectName + '.rip'; $('#docstate').textContent = d ? 'Edited' : fileHandle ? 'Saved' : '';
  document.title = (d ? '• ' : '') + projectName + ' · Riptide';
  // Save metadata and named-version edits even when no undo step has changed.
  if (typeof Keep !== 'undefined') Keep.later();
}
let savingProject = false;
async function save(as = false) {
  if (savingProject) return status('A project save is already in progress.');
  savingProject = true;
  const doc = documentRevision;
  let w = null;
  try {
    let target = fileHandle, name = projectName;
    if (FS) {
      if (as || !target) target = await showSaveFilePicker({ suggestedName: name + '.rip', types: SAVE_FILE_TYPES, excludeAcceptAllOption: true });
      name = target.name.replace(/\.(rip|wob)$/i, '');
    } else {
      const n = await UI.prompt('Save project as', name, 'Download'); if (!n) return;
      name = n.replace(/\.(rip|wob)$/i, '');
    }
    if (doc !== documentRevision || (typeof Guides !== 'undefined' && Guides.inDemo)) return status('The project changed before saving. Save it again.');
    const edit = editRevision;
    status('Saving ' + name + '.rip…');
    const data = await serialize();
    if (FS) {
      w = await target.createWritable(); await w.write(data); await w.close(); w = null;
    } else {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data], { type: 'application/x-riptide+json' })), download: name + '.rip' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    // Only a successful write adopts its destination. A new/opened project or a
    // newer edit must never be marked saved by the completion of an older write.
    if (doc !== documentRevision || (typeof Guides !== 'undefined' && Guides.inDemo)) return status('Saved ' + name + '.rip; the current project was not changed.');
    projectName = name; fileHandle = target;
    if (edit === editRevision) { setDirty(false); status('Saved ' + name + '.rip'); }
    else { setDirty(true); status('Saved ' + name + '.rip; newer changes are still unsaved.'); }
  } catch (e) {
    if (w) { try { await w.abort(); } catch {} }
    if (e.name !== 'AbortError') UI.alert('Could not save', e.message);
  } finally { savingProject = false; }
}
// Treat opening a document as a replacement transaction. Parse, validate and
// normalize the candidate without touching the current project's media or undo.
const documentRecord = x => x != null && typeof x === 'object' && !Array.isArray(x);
function prepareDocument(text) {
  const d = JSON.parse(text), p = d?.format === 'riptide' || d?.format === 'wobble' ? d.project : d;
  const bad = detail => { throw new Error(`This file is not a valid Riptide project: ${detail}.`); };
  const box = (value, label, required = false) => { if ((required || value != null) && !documentRecord(value)) bad(label + ' must be an object'); };
  const list = (value, label, required = false) => { if ((required || value != null) && !Array.isArray(value)) bad(label + ' must be a list'); };
  const mediaMap = (map, label) => {
    box(map, label);
    for (const [id, item] of Object.entries(map || {})) {
      if (['__proto__', 'constructor', 'prototype'].includes(id)) bad(label + ' contains an invalid media identifier');
      if (!documentRecord(item)) bad(label + ' contains an invalid media entry');
      if (item.src != null && typeof item.src !== 'string') bad(label + ' contains an invalid media source');
    }
  };
  function checkLayers(layers, label, required) {
    list(layers, label, required);
    const seen = new Set();
    for (const L of layers || []) {
      if (!documentRecord(L) || typeof L.type !== 'string' || !L.type) bad(label + ' contains an invalid layer');
      const id = +L.id;
      if (L.id == null || !Number.isSafeInteger(id) || id < 0 || seen.has(id)) bad(label + ' contains an invalid or duplicate layer id');
      seen.add(id); L.id = id;
      box(L.p, label + ' layer properties'); box(L.keys, label + ' layer keyframes');
      for (const keys of Object.values(L.keys || {})) if (keys != null && (!Array.isArray(keys) || keys.some(k => !documentRecord(k)))) bad(label + ' contains invalid keyframes');
    }
  }
  function checkPage(P, label, primary = false) {
    box(P, label, true);
    for (const k of ['w', 'h']) if (primary || P[k] != null) {
      const n = Number(P[k]);
      if (!Number.isInteger(n) || n < 1 || n > 8192) bad(label + ' canvas dimensions must be between 1 and 8192');
      P[k] = n;
    }
    if (P.dur != null) { const n = +P.dur; if (!Number.isFinite(n) || n <= 0) bad(label + ' duration is invalid'); P.dur = n; }
    if (P.bg != null && typeof P.bg !== 'string') bad(label + ' background is invalid');
    checkLayers(P.layers, label + ' layers', primary);
    list(P.markers, label + ' markers'); if (P.markers?.some(m => !documentRecord(m))) bad(label + ' contains an invalid marker');
    list(P.audioTracks, label + ' audio tracks');
    for (const T of P.audioTracks || []) {
      if (!documentRecord(T) || !Array.isArray(T.clips) || T.clips.some(c => !documentRecord(c))) bad(label + ' contains an invalid audio track or clip');
    }
    mediaMap(P.assets, label + ' media'); mediaMap(P.sounds, label + ' sounds');
    for (const snd of Object.values(P.sounds || {})) if (snd.src) {
      if (!Number.isFinite(+snd.dur) || +snd.dur <= 0 || typeof snd.name !== 'string') bad(label + ' contains invalid audio metadata');
      snd.dur = +snd.dur;
    }
    box(P.vars, label + ' variables');
    if (P.fonts != null && (!Array.isArray(P.fonts) || P.fonts.some(f => !documentRecord(f) || typeof f.name !== 'string' || typeof f.data !== 'string'))) bad(label + ' contains an invalid font');
  }
  checkPage(p, 'Document', true);
  list(p.pages, 'Pages');
  const pageIds = new Set();
  for (const pg of p.pages || []) {
    if (!documentRecord(pg) || !['string','number'].includes(typeof pg.id) || !String(pg.id) || pageIds.has(String(pg.id)) || typeof pg.name !== 'string') bad('Pages contains an invalid or duplicate sequence');
    pg.id = String(pg.id); pageIds.add(pg.id); if (pg.data != null) checkPage(pg.data, `Sequence “${pg.name}”`);
  }
  if (p.page != null) p.page = String(p.page);
  if (p.audio != null) {
    box(p.audio, 'Legacy audio');
    if (p.audio.src && (typeof p.audio.src !== 'string' || typeof p.audio.name !== 'string' || !Number.isFinite(+p.audio.dur) || +p.audio.dur <= 0)) bad('Legacy audio is invalid');
    if (p.audio.dur != null) p.audio.dur = +p.audio.dur;
  }
  if (d?.versions != null) {
    box(d.versions, 'Versions'); list(d.versions.list, 'Version list', true);
    for (const version of d.versions.list) {
      if (!documentRecord(version) || typeof version.snap !== 'string') bad('A named version is invalid');
      try { if (!documentRecord(JSON.parse(version.snap))) bad('A named version is invalid'); } catch { bad('A named version is invalid'); }
    }
    for (const kind of ['files', 'sounds', 'videos']) {
      box(d.versions[kind], 'Version ' + kind);
      for (const [id, src] of Object.entries(d.versions[kind] || {})) if (['__proto__', 'constructor', 'prototype'].includes(id) || typeof src !== 'string') bad('A named version contains invalid media');
    }
  }
  // Old fluid layers were removed; current ones identify their kind.
  p.layers = p.layers.filter(L => L.type !== 'fluid' || L.p?.flKind != null);
  // makeLayer supplies these three basics separately from DEFAULTS. A
  // minimal older layer may omit them; fill only missing fields, never
  // replace the colours or positions actually stored in the document.
  const basics = (L, w, h, index) => {
    L.p ||= {};
    if (L.p.x == null) L.p.x = w / 2;
    if (L.p.y == null) L.p.y = h / 2;
    if (L.p.fill == null) L.p.fill = PALETTE[index % PALETTE.length];
  };
  p.layers.forEach((L, i) => { basics(L, p.w, p.h, i); L.p = { ...DEFAULTS, ...L.p }; L.keys ||= {}; });
  for (const pg of p.pages || []) (pg.data?.layers || []).forEach((L, i) => basics(L, pg.data.w || p.w, pg.data.h || p.h, i));
  p.assets ||= {}; p.markers ||= []; p.vars ||= {};
  const videos = Object.create(null), sounds = Object.create(null);
  for (const [id, a] of Object.entries(p.assets)) if (a.kind === 'video' && a.src) { videos[id] = a.src; delete a.src; }
  adoptAudio(p, sounds);
  let highId = 0;
  for (const layers of [p.layers, ...(p.pages || []).map(pg => pg.data?.layers || [])]) for (const L of layers) highId = Math.max(highId, +L.id || 0);
  return { project: { ...p, dur:p.dur ?? 5, bg:p.bg ?? '#0b1026' }, videos, sounds, nextId:highId + 1, versions:d?.versions };
}
function retainedSoundIds(steps) {
  return new Set(Object.keys(SND).filter(id => S.sounds?.[id] ||
    steps.some(h => h.includes(JSON.stringify(id)))));
}
function tidySoundCaches() {
  if (typeof Guides !== 'undefined' && Guides.inDemo) return;
  const versions = typeof HistoryPanel !== 'undefined' ? HistoryPanel.versions().map(v => v.snap) : [];
  const keep = retainedSoundIds([...hist, ...versions]);
  for (const id of Object.keys(SND)) if (!keep.has(id)) {
    const src = SND[id]; delete SND[id]; DECODED.delete(id); audioSources.delete(id);
    if (!Object.values(SND).includes(src)) peaksCache.delete(src);
  }
}
// Professional image decoder arrays can be substantially larger than
// their source files. They belong to a document, not just an asset ID.
function clearSpecialImageCaches() {
  if (typeof Guides !== 'undefined' && Guides.inDemo) return;
  if (typeof Raw !== 'undefined') Raw.clearDecoded?.();
  if (typeof Exr !== 'undefined') Exr.clearDecoded?.();
}
function tidyImageDecodeCaches() {
  if (typeof Guides !== 'undefined' && Guides.inDemo) return;
  const versions = typeof HistoryPanel !== 'undefined' ? HistoryPanel.versions().map(v => v.snap) : [];
  const steps = [...hist, ...versions];
  // Do not evict a source still held by Undo or a named version. In-memory
  // originals too large to embed have no second copy to decode from.
  const keep = id => !!S.assets?.[id] || steps.some(h => h.includes(JSON.stringify(id)));
  if (typeof Raw !== 'undefined') Raw.retainDecoded?.(keep);
  if (typeof Exr !== 'undefined') Exr.retainDecoded?.(keep);
}
function clearDocumentAudio() {
  for (const el of CLIPEL.values()) {
    el.pause(); el.muted = true;
    if (typeof AudioFX !== 'undefined') AudioFX.unbind(el);
    el.removeAttribute('src'); el.load();
  }
  CLIPEL.clear();
  audioCacheEpoch++; audioSources.clear();
  if (typeof SoundBank !== 'undefined') SoundBank.clearCache?.();
  if (typeof Repair !== 'undefined') Repair.clearCache?.();
  if (typeof Spectral !== 'undefined') Spectral.clearCache?.();
  if (typeof Derev !== 'undefined') Derev.clearCache?.();
  if (typeof Tune !== 'undefined') Tune.clearCache?.();
  if (typeof Nest !== 'undefined') Nest.clearAudio?.();
  if (typeof AudioFX !== 'undefined') AudioFX.clearCache?.();
  for (const k of Object.keys(SND)) delete SND[k];
  DECODED.clear(); CLIPSOUND.clear(); DUCKENV.clear(); peaksCache.clear(); SPEEDTAB.clear();
}
function clearDocumentMedia() {
  // RAW/EXR decoders are cleared only after a successful replacement:
  // rollback may need the old in-memory-only originals.
  clearProjectVideos(); clearDocumentAudio();
  if (typeof Nest !== 'undefined') Nest.clearPictures?.();
  for (const id of Object.keys(IMG)) { IMG[id].onload = null; delete IMG[id]; }
}
function loadText(text, name, handle = null) {
  const next = prepareDocument(text);
  // Retain original references, not decoded frame copies or duplicate file
  // data. Only the attempted candidate can be discarded on a rendering or
  // version-adoption failure. A successful replacement releases old caches.
  const old = {
    S, projectName, fileHandle, uid, sel, selClip, selKey, selKeys, multi, freshLayer, openRows, tab, zoom, time, dirty, hist, hi,
    big:new Map(BIG), bigNames:new Map(BIGNAME), versions:typeof HistoryPanel !== 'undefined' ? HistoryPanel.versions().slice() : null,
    videoBlobs:{ ...VBLOB }, videoSources:Object.fromEntries(Object.entries(VLOAD).map(([id,v]) => [id,v.src])), sounds:{ ...SND },
  };
  let modeAttempted = false;
  try {
    clearDocumentMedia(); Object.assign(SND, next.sounds);
    S = next.project; projectName = name.replace(/\.(rip|wob)$/i, ''); fileHandle = handle; uid = next.nextId;
    sel = null; selClip = null; selKey = null; selKeys = []; multi = new Set(); freshLayer = null; openRows = new Set(); time = 0;
    for (const [id, src] of Object.entries(next.videos)) loadVideoSource(id, src);
    Fonts.adopt(S.fonts); assetSig = '';
    refresh(true, false); resetHistory(); if (typeof HistoryPanel !== 'undefined') HistoryPanel.unpack(next.versions);
    setDirty(false); modeAttempted = true; setMode(S.mode || 'video'); status('Opened ' + name);
    clearSpecialImageCaches();
  } catch (error) {
    // An in-flight renderer must not reuse media decoders that were retired
    // during the failed replacement even though the same document is back.
    documentRevision++;
    clearDocumentMedia();
    S = old.S; projectName = old.projectName; fileHandle = old.fileHandle; uid = old.uid; sel = old.sel;
    selClip = old.selClip; selKey = old.selKey; selKeys = old.selKeys; multi = old.multi; freshLayer = old.freshLayer;
    openRows = old.openRows; tab = old.tab; zoom = old.zoom; time = old.time; hist = old.hist; hi = old.hi;
    BIG.clear(); for (const [k, v] of old.big) BIG.set(k, v);
    BIGNAME.clear(); for (const [k, v] of old.bigNames) BIGNAME.set(k, v);
    Object.assign(SND, old.sounds);
    for (const [id, b] of Object.entries(old.videoBlobs)) { VBLOB[id] = b; VURL[id] = URL.createObjectURL(b); }
    for (const [id, src] of Object.entries(old.videoSources)) if (!VBLOB[id]) loadVideoSource(id, src);
    assetSig = '';
    try { if (modeAttempted) setMode(S.mode || 'video'); refresh(true, false); syncAudio(true); } catch (restoreError) { console.warn('Could not redraw the preserved project', restoreError); }
    // History is the final rollback step, even if an inspector/mode redraw
    // tried to reset or record a step while restoring the old editor.
    hist = old.hist; hi = old.hi;
    BIG.clear(); for (const [k, v] of old.big) BIG.set(k, v);
    BIGNAME.clear(); for (const [k, v] of old.bigNames) BIGNAME.set(k, v);
    if (old.versions && typeof HistoryPanel !== 'undefined') try { HistoryPanel.restoreList(old.versions); } catch (restoreError) { console.warn('Could not redraw the preserved version list', restoreError); }
    setDirty(old.dirty); updateHistoryButtons();
    throw error;
  }
}
async function confirmDiscard() {
  if (savingProject) { status('Wait for the project save to finish.'); return false; }
  // Guide demos are a sandbox. The real document, its dirty state and its
  // source media must be back in the editor before any replacement is
  // considered. A native menu or keyboard shortcut can arrive while the
  // ordinary editor is inert during asynchronous demo preparation.
  if (typeof Guides !== 'undefined' && Guides.inDemo) {
    Guides.leave(false, true);
    if (Guides.inDemo) { status('Wait for the demo to finish preparing.'); return false; }
  }
  return !dirty || await UI.dialog({ title: 'Discard unsaved changes?', body: `${projectName}.rip has changes that are not saved.`, ok: 'Discard' });
}
// A picker or file read can complete after a demo starts; check again at
// adoption, not just at the initial click. Ordinary Open does not ask twice.
const checkLateGuide = () => typeof Guides === 'undefined' || !Guides.inDemo || confirmDiscard();
const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.rip,.wob,.swf,application/json' });
picker.onchange = async () => {
  const f = picker.files[0]; picker.value = ''; if (!f) return;
  try {
    if (Swf.isSwf(f)) { if (await checkLateGuide()) return openSwf(f); return; }
    const text = await f.text(); if (await checkLateGuide()) loadText(text, f.name);
  } catch (e) { UI.alert('Could not open ' + f.name, e.message); }
};
async function openFile() {
  if (!await confirmDiscard()) return;
  if (!('showOpenFilePicker' in window)) return picker.click();
  try {
    const [h] = await showOpenFilePicker({ types: FILE_TYPES }); const f = await h.getFile();
    if (Swf.isSwf(f)) { if (await checkLateGuide()) return openSwf(f); return; }
    const text = await f.text(); if (await checkLateGuide()) loadText(text, f.name, h);
  } catch (e) { if (e.name !== 'AbortError') UI.alert('Could not open file', e.message); }
}
async function newFile() {
  if (!await confirmDiscard()) return;
  clearDocumentMedia();
  S = { ...defaultSize(), bg: '#ffffff', dur: 5, layers: [], assets: {}, sounds: {}, audioTracks: [] }; selClip = null; projectName = 'Untitled'; fileHandle = null;
  sel = null; selKey = null; selKeys = []; time = 0; refresh(true, false); resetHistory(); if (typeof HistoryPanel !== 'undefined') HistoryPanel.unpack(null); setDirty(false); setMode('video');
  clearSpecialImageCaches();
}
$('#new').onclick = newFile; $('#open').onclick = openFile; $('#save').onclick = () => save(false);
// a reload or a swap that Riptide makes itself keeps the work first (Keep, below), so it asks nothing
let leaving = false;
addEventListener('beforeunload', e => { if (dirty && !leaving) { e.preventDefault(); e.returnValue = ''; } });
async function reloadKept(href) { try { await within(2000, Keep.save()); } catch { /* the last autosave stands */ } leaving = true; if (href) location.href = href; else location.reload(); }
// drop files anywhere: images, video and audio are imported (placed where you drop them on the viewer), a .rip (or old .wob) opens.
// Images dragged straight from another web page arrive as a URL and are fetched.
// camera and broadcast footage a browser names oddly or not at all (MXF from broadcast cameras, AVCHD's .mts, Matroska,
// AVI, DV, MPEG programme streams): taken as video by its name, and converted on the way in when it cannot be played
const VIDEO_EXT = /\.(mxf|mts|m2ts|m2t|ts|mkv|avi|dv|mpg|mpeg|m2v|vob|flv|wmv|asf|3gp|3g2|y4m|mod|tod|m4v|mov|mp4|webm|ogv)$/i;
const isVideoFile = f => f.type.startsWith('video/') || (VIDEO_EXT.test(f.name || '') && !f.type.startsWith('audio/') && !f.type.startsWith('image/'));
const isMedia = f => /^(image|audio|video)\//.test(f.type) || isVideoFile(f) || !!R3D.modelFormat(f.name) || Swf.isSwf(f) || (typeof Raw !== 'undefined' && Raw.is(f)) || (window.ASSET_READERS || []).some(R => R.is(f));
const dragKinds = e => [...e.dataTransfer.types];
addEventListener('dragover', e => { const t = dragKinds(e); if (t.includes('Files') || t.includes('text/uri-list')) { e.preventDefault(); document.body.classList.add('dropping'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
async function filesFromURL(dt) {
  const html = dt.getData('text/html'), m = html && html.match(/<img[^>]+src="([^"]+)"/i);
  const url = m?.[1] || dt.getData('text/uri-list').split('\n').find(l => l && !l.startsWith('#'));
  if (!url) return [];
  try { const r = await fetch(url); if (!r.ok) throw 0; const b = await r.blob();
    const name = decodeURIComponent(new URL(url, location.href).pathname.split('/').pop() || 'image') || 'image';
    return [new File([b], name, { type: b.type })];
  } catch { status('That site does not allow its image to be copied. Save it first, then drop the file.'); return []; }
}
async function importAt(files, e) {
  const project = S, page = typeof Pages !== 'undefined' ? Pages.current().id : S.page;
  const [px, py] = e?.target === cv ? toCanvas(e) : [];
  const ids = await addAssets(files.some(f => /\.gltf$/i.test(f.name)) ? files : files.filter(isMedia));
  if (S !== project) return;
  // Media is shared across sequences, but a drop belongs to the canvas it
  // targeted when it started, not a different sequence opened during decoding.
  if ((typeof Pages !== 'undefined' ? Pages.current().id : S.page) !== page) { if (ids.length) status('Media imported into the library; the original sequence changed before placement.'); return; }
  ids.forEach((id, i) => addImageLayer(id, px != null ? px + i * 30 : undefined, py != null ? py + i * 30 : undefined));
}
addEventListener('drop', async e => {
  if (e.defaultPrevented) return; e.preventDefault(); document.body.classList.remove('dropping');
  let files = [...e.dataTransfer.files];
  if (!files.length) files = await filesFromURL(e.dataTransfer);
  if (!files.length) return;
  // a file kind a module opens itself (window.FILE_OPENERS: { takes(file), open(files) })
  const opener = (window.FILE_OPENERS || []).find(O => files.some(O.takes)); if (opener) return opener.open(files);
  // timelines and layered pictures from other programs, with any media dropped along with them
  if (typeof Exchange !== 'undefined' && files.some(Exchange.takes)) return Exchange.open(files);
  // a Lottie animation (a .json from a motion app) comes in as layers with their keys
  if (typeof LottieIn !== 'undefined' && files.length === 1 && (/\.lottie$/i.test(files[0].name) || await LottieIn.isLottieFile(files[0])))
    return LottieIn.open(files[0], time).catch(err => UI.alert('Could not bring in ' + files[0].name, err.message));
  // an SVG drawing comes in as shapes (or as a picture, when it leans on what shapes cannot carry)
  if (typeof SvgIn !== 'undefined' && files.length === 1 && SvgIn.isSvg(files[0])) { const r = cv.getBoundingClientRect(), k = S.w / r.width, inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    return SvgIn.open(files[0], inside ? { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k } : {}).catch(err => UI.alert('Could not bring in ' + files[0].name, err.message)); }
  if (files.some(isMedia)) return importAt(files, e);
  const f = files[0]; if (!await confirmDiscard()) return;
  try { const text = await f.text(); if (await checkLateGuide()) loadText(text, f.name); } catch (err) { UI.alert('Could not open ' + f.name, err.message); }
});
// paste images or video from the clipboard (⌘V with a copied image)
addEventListener('paste', e => {
  if (e.target.matches?.('input,textarea')) return;
  const files = [...(e.clipboardData?.files || [])].filter(isMedia);
  if (files.length) { e.preventDefault(); importAt(files); }
});

// ---------- export ----------
// Frames are rendered here at the chosen size and frame rate, then the server encodes them with ffmpeg
// (MP4/H.264, WebM/VP9, GIF with a generated palette) or zips them (PNG sequence, no ffmpeg needed).
async function api(path, opts) { const r = await fetch(path, opts); if (!r.ok) throw new Error((await r.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()); return r; }
let exportOpts = { format: 'mp4', fps: 30, res: 1080, quality: 'high', range: 'all', audio: true, aspect: 'canvas', fit: 'fill', alpha: false, preset: 'custom' };
// Presets: what a platform or the next program wants, in one pick. A frame of another shape than the canvas is
// filled (cropped to the middle) or fitted (with bars), as each one says.
const EXPORT_PRESETS = [
  ['yt1080', 'YouTube 1080p', { format: 'mp4', fps: 30, res: 1080, quality: 'high', aspect: '16:9', fit: 'fit', alpha: false }],
  ['yt4k', 'YouTube 4K', { format: 'mp4', fps: 30, res: 2160, quality: 'high', aspect: '16:9', fit: 'fit', alpha: false }],
  ['vertical', 'Shorts, Reels and TikTok (9:16)', { format: 'mp4', fps: 30, res: 1080, quality: 'high', aspect: '9:16', fit: 'fill', alpha: false }],
  ['square', 'Instagram square (1:1)', { format: 'mp4', fps: 30, res: 1080, quality: 'high', aspect: '1:1', fit: 'fill', alpha: false }],
  ['portrait', 'Instagram portrait (4:5)', { format: 'mp4', fps: 30, res: 1080, quality: 'high', aspect: '4:5', fit: 'fill', alpha: false }],
  ['prores', 'Transparent ProRes 4444 (.mov)', { format: 'mov', fps: 30, res: 0, aspect: 'canvas', alpha: true }],
  ['webmalpha', 'Transparent WebM', { format: 'webm', fps: 30, res: 0, quality: 'high', aspect: 'canvas', alpha: true }],
  ['web', 'Web, small (720p WebM)', { format: 'webm', fps: 30, res: 720, quality: 'standard', aspect: 'canvas', alpha: false }],
  ['gif', 'GIF (480p, 24 fps)', { format: 'gif', fps: 24, res: 480, aspect: 'canvas', alpha: false }],
];
const ASPECTS = [['canvas', 'Canvas'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:5', '4:5']];
// your own presets, in this browser
const savedPresets = () => { try { return JSON.parse(localStorage.getItem('riptide.exportPresets') || '{}') || {}; } catch (_) { return {}; } };
const storePresets = v => { try { localStorage.setItem('riptide.exportPresets', JSON.stringify(v)); } catch (_) {} };
// the frame an export makes: its size, and where the canvas sits in it
function exportFrame(o) {
  const ar = o.aspect && o.aspect !== 'canvas' ? (([a, b]) => a / b)(o.aspect.split(':').map(Number)) : S.w / S.h;
  const short = o.res || Math.min(S.w, S.h), even = v => Math.max(2, Math.round(v / 2) * 2);
  const W = o.aspect === 'canvas' && !o.res ? even(S.w) : even(ar >= 1 ? short * ar : short), H = o.aspect === 'canvas' && !o.res ? even(S.h) : even(ar >= 1 ? short : short / ar);
  const k = o.aspect === 'canvas' ? W / S.w : (o.fit === 'fit' ? Math.min : Math.max)(W / S.w, H / S.h);
  return { W, H, k, opt: { dx: (W - S.w * k) / 2, dy: (H - S.h * k) / 2, frame: true, transparent: !!o.alpha } };
}
const alphaOK = (o, still) => still ? o.img !== 'jpeg' : ['webm', 'mov', 'png'].includes(o.format) || !!window.SEQ_WRITERS?.[o.format] || !!window.ANIM_WRITERS?.[o.format]?.alpha;
// resolution presets set the short side of the frame (1080p = 1920×1080 landscape, 1080×1920 portrait, 1080×1080 square)
const RES = [[0, 'Original'], [480, '480p'], [720, '720p'], [1080, '1080p'], [1440, '1440p'], [2160, '4K'], [4320, '8K']];
const resScale = res => res ? res / Math.min(S.w, S.h) : 1;
// World cuts are in project time, not in the world's (possibly retimed) clock.
function shotExportRange(cuts, a, b, t, fps) {
  if (![a, b, t, fps].every(Number.isFinite) || fps <= 0 || t < a || t > b || b <= a) return null;
  const edges = [a, ...new Set((Array.isArray(cuts) ? cuts : [])
    .map(cut => Number(cut?.t ?? NaN)).filter(cut => a < cut && cut < b))].sort((x, y) => x - y);
  const index = edges.findLastIndex(cut => cut <= t);
  const start = edges[index], end = edges[index + 1] ?? b;
  // Start on the same source-frame grid as a full-timeline export. The next
  // shot owns the sample at its cut, even if a cut is between two frames.
  const grid = seconds => Math.ceil((seconds - 1e-6) * fps);
  const first = grid(start), frames = Math.max(0, grid(end) - first);
  return { number: index + 1, first, start: first / fps, end, frames, duration: frames / fps };
}
function currentExportShot(fps) {
  const active = S.layers.filter(L => {
    if (L.type !== 'world' || !visibleAt(L, time)) return false;
    const g = groupOf(L);
    return !g || visibleAt(g, time);
  });
  const L = active.find(L => L.id === sel) || (active.length === 1 ? active[0] : null);
  if (!L) return null;
  const g = groupOf(L), a = Math.max(0, lin(L), g ? lin(g) : 0), b = Math.min(lout(L), g ? lout(g) : S.dur);
  const shot = shotExportRange(L.p.shots, a, b, Math.min(time, b), fps);
  if (!shot) return null;
  const cam = World.shotAt(L.p, Math.max(a, Math.min(time, shot.end - 1e-5)));
  return { ...shot, label: (cam && World.findPart(L.p.objects || [], cam)?.P?.name) || "World camera" };
}
function exportDialog() {
  return new Promise(res => {
    const o = { ...exportOpts }, mk = (S.markers || []).slice().sort((a, b) => a.t - b.t);
    const still = () => S.mode === 'image' || o.format === 'still';
    // still and frame-sequence kinds a module writes itself (window.STILL_WRITERS, window.SEQ_WRITERS, keyed by kind)
    // and moving pictures in one file a module writes itself (window.ANIM_WRITERS: label, ext, alpha, quality, begin)
    const SW = Object.entries(window.STILL_WRITERS || {}), QW = Object.entries(window.SEQ_WRITERS || {}), AW = Object.entries(window.ANIM_WRITERS || {});
    const fields = () => [S.mode === 'image' ? null : ['format', 'Format', [['mp4', 'MP4'], ['webm', 'WebM'], ['mov', 'MOV'], ['gif', 'GIF'], ['png', 'PNG seq.'], ...QW.map(([k, W]) => [k, W.label]), ...AW.map(([k, W]) => [k, W.label]), ['still', 'Still']]],
      still() ? ['img', 'Image type', [['png', 'PNG'], ['jpeg', 'JPEG'], ['webp', 'WebP'], ...SW.map(([k, W]) => [k, W.label])]] : null,
      still() && !['png', ...SW.map(([k]) => k)].includes(o.img) ? ['q', 'Quality', [[.7, 'Low'], [.85, 'Medium'], [.95, 'High'], [1, 'Max']]] : null,
      still() ? null : ['fps', 'Frame rate', typeof Rates !== 'undefined' ? Rates.CHOICES : [[24, '24'], [25, '25'], [30, '30'], [60, '60']]],
      ['res', 'Resolution', RES],
      ['aspect', 'Frame', ASPECTS],
      o.aspect !== 'canvas' ? ['fit', 'Fit', [['fill', 'Fill (crop)'], ['fit', 'Fit (bars)']]] : null,
      still() || o.format === 'gif' || o.format === 'png' || o.format === 'mov' || window.SEQ_WRITERS?.[o.format] || (window.ANIM_WRITERS?.[o.format] && !window.ANIM_WRITERS[o.format].quality) ? null : ['quality', 'Quality', [['draft', 'Draft'], ['standard', 'Standard'], ['high', 'High'], ['max', 'Maximum']]],
      still() ? null : ['range', 'Range', [['all', 'Whole timeline'], ['markers', 'Between markers'], ['shot', 'Current shot']]]].filter(Boolean);
    const resolveRange = () => {
      if (o.range === 'shot') return currentExportShot(o.fps);
      const [start, end] = o.range === 'markers' && mk.length >= 2 ? [mk[0].t, mk.at(-1).t] : [0, S.dur];
      return { start, end, frames: Math.max(1, Math.round((end - start) * o.fps)), duration: end - start };
    };
    o.img ||= 'png'; o.q ||= .9; o.aspect ||= 'canvas'; o.fit ||= 'fill'; o.preset ||= 'custom';
    const presetName = () => EXPORT_PRESETS.find(p => p[0] === o.preset)?.[1] || (savedPresets()[o.preset] ? o.preset : 'Custom');
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    const draw = () => {
      o.scale = resScale(o.res);
      const F = exportFrame(o), s = F.W + '×' + F.H, big = F.W * F.H > 9e6;
      const candidate = currentExportShot(o.fps);
      if (o.range === 'shot' && !candidate) o.range = 'all';
      const { start: a, end: b, frames, number, label } = resolveRange();
      const canAudio = !still() && hasSound() && ['mp4', 'webm', 'mov'].includes(o.format), nt = tracks().filter(T => T.clips.length).length;
      const loudName = (typeof AudioFX !== 'undefined' && AudioFX.MIX.find(x => x[0] === (S.mix?.loud ?? null))?.[1]) || 'Off: as mixed';
      wrap.innerHTML = `<div class="modal"><h3>${still() ? 'Export image' : 'Export'}</h3><div class="form">
        ${still() ? '' : `<div class="ff"><label>Preset</label><button class="selectbtn" data-presets><span>${esc(presetName())}</span>${ICON.chev}</button></div>`}
        ${fields().map(([k, l, opts]) => `<div class="ff"><label>${l}</label><div class="seg">${opts.map(([v, t]) =>
        `<button data-k="${k}" data-v="${v}" class="${o[k] == v ? 'on' : ''}" ${k === 'range' && v === 'markers' && mk.length < 2 ? 'disabled title="Add two markers first"' : k === 'range' && v === 'shot' && !candidate ? 'disabled title="Put the playhead inside one 3D world, and select its layer if several are visible"' : ''}>${t}</button>`).join('')}</div></div>`).join('')}
        <div class="ff"><label>Background</label><button class="check ${alphaOK(o, still()) && o.alpha ? 'on' : ''}" data-alpha ${alphaOK(o, still()) ? '' : 'disabled title="MP4, GIF and JPEG cannot be transparent"'}><i></i>Transparent</button></div>
        ${!still() && ['mp4', 'webm', 'mov'].includes(o.format) && mk.length ? `<div class="ff"><label>Chapters</label><button class="check ${o.chapters !== false ? 'on' : ''}" data-chapters title="Each marker starts a chapter, named by the marker; players list them"><i></i>From the markers</button></div>` : ''}
        ${(window.EXPORT_ROWS || []).map(r => r.html(o, still()) || '').join('')}
        ${still() ? '' : `<div class="ff"><label>Audio</label><button class="check ${canAudio && o.audio ? 'on' : ''}" data-audio ${canAudio ? '' : 'disabled'}><i></i>${hasAudio() ? `Include audio (${nt} track${nt > 1 ? 's' : ''})` : hasSound() ? 'Include the clips\' sound' : 'No audio'}</button></div>`}
        ${canAudio && o.audio && typeof AudioFX !== 'undefined' ? `<div class="ff"><label>Loudness</label><button class="selectbtn" data-loud title="Bring the whole mix to the loudness a platform plays at. Every export is limited so it never clips."><span>${loudName}</span>${ICON.chev}</button></div>` : ''}</div>
        <p class="formnote">${still() ? `${s} px · frame at ${fmtTime(time)}` : `${s} px · ${fmtTime(a)} to ${fmtTime(b)} · ${frames} frames${number ? ` · Shot ${number} · ${esc(label)}` : ''}${o.format === 'png' ? ' · zipped' : ''}`}${big ? '<br>Large frames: rendering and uploading will take a while.' : ''}</p>
        ${!still() && EXPORT_QUEUE.length ? `<div class="xq"><h4>Queue</h4>${EXPORT_QUEUE.map((q, i) => `<div class="xqi"><span class="xqn">${i + 1}</span><span class="xql">${esc(queueLabel(q.o))}</span><button class="ib" data-rmq="${q.id}" title="Take it out of the queue">${ICON.trash}</button></div>`).join('')}</div>` : ''}
        <div class="mbtns">${still() ? '' : `<button class="btn" data-addq ${!frames ? 'disabled' : ''} title="Keep these settings as one version, then set up the next">Add to queue</button>`}<button class="btn" data-c>Cancel</button><button class="btn ${!still() && EXPORT_QUEUE.length ? '' : 'primary'}" data-ok ${!still() && !frames ? 'disabled title="This shot contains no frame at this frame rate"' : ''}>Export</button>${!still() && EXPORT_QUEUE.length ? `<button class="btn primary" data-runq>Export all ${EXPORT_QUEUE.length}</button>` : ''}</div></div>`;
    };
    draw(); document.body.appendChild(wrap);
    const close = v => { wrap.remove(); res(v); };
    wrap.addEventListener('click', e => {
      const b = e.target.closest('button'); if (e.target === wrap) return close(null); if (!b) return;
      if (b.dataset.k) { const v = b.dataset.v; o[b.dataset.k] = isNaN(+v) || b.dataset.k === 'aspect' ? v : +v; o.preset = 'custom'; draw(); }
      else if (b.dataset.audio !== undefined) { o.audio = !o.audio; draw(); }
      else if (b.dataset.loud !== undefined) UI.menu(b, AudioFX.MIX.map(([v, l]) => ({ value: String(v), label: l })), String(S.mix?.loud ?? null), v => {
        if (v === 'null') delete S.mix; else S.mix = { ...(S.mix || {}), loud: +v }; draw(); });
      else if (b.dataset.alpha !== undefined) { o.alpha = !o.alpha; o.preset = 'custom'; draw(); }
      else if (b.dataset.chapters !== undefined) { o.chapters = o.chapters === false; draw(); }
      else if (b.dataset.xrow !== undefined) (window.EXPORT_ROWS || []).find(r => r.key === b.dataset.xrow)?.click(b, o, draw);
      else if (b.dataset.presets !== undefined) {
        const mine = savedPresets();
        UI.menu(b, [...EXPORT_PRESETS.map(([value, label]) => ({ value, label, group: 'Presets' })), ...Object.keys(mine).map(n => ({ value: n, label: n, group: 'Yours' })),
          { value: '__save', label: 'Save these settings…', group: 'More' }, ...(Object.keys(mine).length ? [{ value: '__forget', label: 'Remove one of yours…', group: 'More' }] : [])], o.preset, async v => {
          if (v === '__save') { const n = (await UI.prompt('Name this preset', '', 'Save'))?.trim(); if (!n) return;
            const { preset, still: _, start, end, scale, ...keep } = o; storePresets({ ...savedPresets(), [n]: keep }); o.preset = n; draw(); return status(`Saved the export preset ${n}`); }
          if (v === '__forget') { const n = (await UI.prompt('Remove which preset? (its name)', '', 'Remove'))?.trim(); const all = savedPresets();
            if (n && all[n]) { delete all[n]; storePresets(all); if (o.preset === n) o.preset = 'custom'; draw(); status(`Removed ${n}`); } return; }
          Object.assign(o, EXPORT_PRESETS.find(p => p[0] === v)?.[2] || mine[v] || {}); o.preset = v; draw();
        });
      }
      else if (b.dataset.c !== undefined) close(null);
      else if (b.dataset.addq !== undefined) { const span = resolveRange(); if (!span?.frames) return; exportOpts = o; const n = queueAdd({ ...o, ...span, still: false }); draw(); status(`Added to the export queue (${n} in it)`); }
      else if (b.dataset.rmq !== undefined) { const k = EXPORT_QUEUE.findIndex(q => q.id === +b.dataset.rmq); if (k >= 0) EXPORT_QUEUE.splice(k, 1); draw(); }
      else if (b.dataset.runq !== undefined) close({ queue: true });
      else if (b.dataset.ok !== undefined) {
        const span = resolveRange(); if (!still() && !span?.frames) return;
        exportOpts = o; close({ ...o, ...span, still: still() });
      }
    });
    const key = e => { if (!document.body.contains(wrap)) return removeEventListener('keydown', key, true);
      if ([...document.querySelectorAll('.modal-wrap')].pop() !== wrap) return;    // a window opened over this one has the keys
      if (e.key === 'Escape') { e.stopPropagation(); close(null); } if (e.key === 'Enter') { e.stopPropagation(); wrap.querySelector('[data-ok]').click(); } };
    addEventListener('keydown', key, true);
  });
}
$('#export').onclick = async () => {
  if (S.mode === 'model' && typeof Modeler !== 'undefined') return Modeler.exportMenu($('#export'));
  if (playing) togglePlay();
  const o = await exportDialog(); if (!o) return;
  if (o.queue) return runQueue();
  if (o.still) return exportStill(o);
  const btn = $('#export'), lab = btn.querySelector('span');
  btn.disabled = true; btn.classList.add('busy');
  try {
    const r = await runExport(o, s => lab.textContent = s, p => btn.style.setProperty('--p', p * 100 + '%'));
    save1(r.blob, r.name); status(`Exported ${r.name} · ${r.W}×${r.H} · ${o.fps} fps${r.alpha ? ' · transparent' : ''} · ${(r.blob.size / 1e6).toFixed(1)} MB`);
  } catch (e) { UI.alert('Export failed', e.message); }
  btn.disabled = false; btn.classList.remove('busy'); btn.style.removeProperty('--p'); lab.textContent = 'Export…';
};
const save1 = (blob, name) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
// One export, as the dialog set it up (O holds its span: start, end, frames, duration), into a file's bytes.
// SAY gets each stage's words and PROGRESS the share of frames done.
// what a module draws over every exported frame (window.EXPORT_OVER: each draws on the frame, given its number)
function overExport(ctx, f, o, W, H, t = time) { for (const h of window.EXPORT_OVER || []) try { h(ctx, { t, frame: f, o, W, H }); } catch (e) { console.warn(e); } }
let activeMovieExport = null;
function exportChanged() {
  const e = new Error('The project changed during export. No mixed movie was returned. Export again when ready.');
  e.exportChanged = true; return e;
}
function sameExportPage(owner) {
  return S === owner.project && documentRevision === owner.doc && S.page === owner.page && S.mode === owner.mode &&
    (typeof Guides === 'undefined' || Guides.inDemo === owner.demo);
}
function checkMovieExport(owner) {
  if (activeMovieExport !== owner || !sameExportPage(owner) || playing) throw exportChanged();
  if (owner.locked) {
    if (contentRevision !== owner.revision || projectName !== owner.name) throw exportChanged();
    // Commits normally notify us immediately. A pointer or input can also
    // move a property before its undo step is made; check its actual snapshot
    // only on editor interaction, not every rendered frame of a large model.
    if (owner.probe) { owner.probe = false; if (snapshot() !== owner.fingerprint) throw exportChanged(); }
  }
}
async function runExport(o, say = () => {}, progress = () => {}) {
  if (activeMovieExport || exporting) throw new Error('Another render is in progress. Wait for it to finish.');
  o = structuredClone(o);
  const owner = { project: S, doc: documentRevision, page: S.page, mode: S.mode, demo: typeof Guides !== 'undefined' && Guides.inDemo, locked: false, probe: false };
  activeMovieExport = owner;
  // Do not move the editor's playhead or clear its selection just to export a
  // frame. A user is free to select or scrub; a real edit invalidates this job.
  const probe = e => { if (owner.locked && (e.type !== 'pointermove' || e.buttons)) owner.probe = true; };
  const events = ['pointerdown', 'pointermove', 'input', 'change', 'keydown', 'drop', 'paste'];
  for (const type of events) window.addEventListener(type, probe, true);
  let job = null;
  const check = () => checkMovieExport(owner);
  const after = async p => { const value = await p; check(); return value; };
  const SQ = window.SEQ_WRITERS?.[o.format], AQ = window.ANIM_WRITERS?.[o.format];
  try {
    check();
    // Speech generation can legitimately create new sound tracks. Do it
    // before locking the content for the first frame, never between frames.
    if (!AQ && !SQ && typeof Voices !== 'undefined') { say('Saying the lines…'); await Voices.sync(); await Voices.idle(); check(); }
    owner.locked = true; owner.revision = contentRevision; owner.name = projectName; owner.fingerprint = snapshot();
    if (!AQ && !SQ && typeof Reactive !== 'undefined') { say('Listening to the music…'); await after(Reactive.ready()); }
    say('Loading fonts…'); await after(Fonts.ready(S.layers));
    if (o.end > S.dur + 1e-3) throw exportChanged();
    const F = exportFrame(o), { W, H } = F, alpha = !!o.alpha && alphaOK(o, false);
    const oc = document.createElement('canvas'); oc.width = W; oc.height = H; const octx = oc.getContext('2d');
    const frames = o.frames, ext = { mp4: 'mp4', webm: 'webm', mov: 'mov', gif: 'gif', png: 'zip' }[o.format] || 'zip';
    const stem = owner.name + (o.tag ? '-' + o.tag : '') + (o.number ? `-shot-${String(o.number).padStart(2, '0')}` : '');
    const draw = async f => {
      check(); const t = o.first == null ? o.start + f / o.fps : (o.first + f) / o.fps;
      owner.preparing = true;
      // Frame-local exposures and layout are drawn synchronously, then put
      // back at the editor's own time before any async encoder/upload awaits.
      try {
        await after(seekVideos(t, owner));
        renderScene(octx, t, F.k, { ...F.opt, transparent: alpha, fps: o.fps });
        overExport(octx, f, o, W, H, t);
      } finally {
        owner.preparing = false;
        if (sameExportPage(owner)) { if (typeof Cels !== 'undefined') Cels.sync(time); layoutFrames(time); }
      }
      check();
    };
    const report = f => { const p = (f + 1) / frames; progress(p); say(`Rendering ${Math.round(p * 100)}%`); check(); };
    if (AQ) {
      const w = await after(AQ.begin({ W, H, fps: o.fps, alpha, quality: o.quality, loops: o.loops || 0 }));
      for (let f = 0; f < frames; f++) { await draw(f); await after(w.add(oc)); report(f); }
      check(); say('Packing…'); const blob = await w.finish();
      return { blob, name: `${stem}.${AQ.ext}`, W, H, alpha, kept: w.frames };
    }
    if (SQ) {
      const files = [], pad = String(Math.max(1, frames - 1)).length;
      for (let f = 0; f < frames; f++) {
        await draw(f); const b = await after(SQ.write(oc, { alpha }));
        files.push({ name: `${owner.name}_${String(f).padStart(Math.max(4, pad), '0')}.${o.format}`, data: new Uint8Array(await after(b.arrayBuffer())) }); report(f);
      }
      check(); say('Packing…'); const blob = new Blob([Cad.zip(files.map(f => [f.name, f.data]))], { type: 'application/zip' });
      return { blob, name: `${stem}-${o.format}.zip`, W, H, alpha };
    }
    job = await (await api('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fps: o.fps, format: o.format, quality: o.quality, alpha, ...(typeof Pano !== 'undefined' ? Pano.exportMeta() : {}), ...(o.chapters !== false && typeof Chapters !== 'undefined' ? { chapters: Chapters.list(o.first != null ? o.first / o.fps : o.start, o.duration) } : {}) }) })).json();
    check();
    for (let f = 0; f < frames; f++) {
      await draw(f); const blob = await after(new Promise(r => oc.toBlob(r, 'image/png')));
      if (!blob) throw new Error('Could not encode an export frame.');
      await after(api(`/api/export/${job.id}/frame/${f}`, { method: 'POST', body: blob })); report(f);
    }
    const sound = o.audio && hasSound() && ['mp4', 'webm', 'mov'].includes(o.format);
    if (sound) {
      say('Mixing audio…'); const wav = await after(mixAudio(o.start, o.end));
      if (wav) await after(api(`/api/export/${job.id}/audio?offset=0&volume=1`, { method: 'POST', body: wav }));
    }
    check();
    // All source frames and sound are now immutable on the server. The user
    // may edit while the encoder packs them, and still receive this exact cut.
    say(o.format === 'png' ? 'Packing…' : 'Encoding…');
    const query = new URLSearchParams({ duration: String(o.duration) });
    if (o.keep) { query.set('keep','1'); query.set('name', String(o.name || owner.name || 'Riptide')); if (o.folder) query.set('folder', String(o.folder)); }
    const response = await api(`/api/export/${job.id}/finish?${query}`, { method: 'POST' });
    job = null;
    return { ...(o.keep ? { remote: await response.json() } : { blob: await response.blob() }), name: `${stem}.${ext}`, W, H, alpha, sound: !!sound };
  } catch (e) {
    if (job?.cancel_token) {
      // Use the exact capability returned when this job began. An older
      // server without cancellation support is left alone.
      await within(2500, api(`/api/export/${job.id}`, { method:'DELETE', headers:{'Content-Type':'application/json'}, body:JSON.stringify({token:job.cancel_token}) }).catch(err => console.warn('Could not cancel this export', err)));
    }
    throw e;
  } finally {
    for (const type of events) window.removeEventListener(type, probe, true);
    if (activeMovieExport === owner) activeMovieExport = null;
    // Never overwrite the playhead/selection of an edited or replaced project.
    // A costly 3D preview redraw must not delay the completed file's download.
    if (sameExportPage(owner) && !playing) requestAnimationFrame(() => {
      if (!activeMovieExport && sameExportPage(owner) && !playing) refresh(false, false);
    });
  }
}

// ---------- the export queue ----------
// Several versions of the film (a 4K master, a vertical cut, a small web copy) set up one by one in the Export
// dialog with Add to queue, then rendered one after another in one go, each to its own file. The queue lasts while
// the window is open; each version keeps its settings and the stretch of film it was given when it was added.
const EXPORT_QUEUE = [];
const FORMAT_NAMES = { mp4: 'MP4', webm: 'WebM', mov: 'MOV', gif: 'GIF', png: 'PNG frames' };
setTimeout(() => { for (const [k, W] of [...Object.entries(window.SEQ_WRITERS || {}), ...Object.entries(window.ANIM_WRITERS || {})]) FORMAT_NAMES[k] ||= W.name || k.toUpperCase(); });
function queueLabel(o) {
  const F = exportFrame(o), p = EXPORT_PRESETS.find(x => x[0] === o.preset)?.[1] || (o.preset && o.preset !== 'custom' ? o.preset : null);
  const span = o.range === 'markers' ? 'between markers' : o.range === 'shot' ? `shot ${o.number}` : 'whole timeline';
  return `${p ? p + ' · ' : ''}${FORMAT_NAMES[o.format] || o.format} ${F.W}×${F.H} · ${o.fps} fps · ${span}`;
}
// a short, file-safe word for each version, different from the others in the queue
function queueTags() {
  const seen = new Map();
  return EXPORT_QUEUE.map(q => {
    const F = exportFrame(q.o), base = (q.o.preset && q.o.preset !== 'custom' ? (EXPORT_PRESETS.find(x => x[0] === q.o.preset)?.[0] || q.o.preset) : `${F.W}x${F.H}`)
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'version';
    const n = (seen.get(base) || 0) + 1; seen.set(base, n); return n > 1 ? `${base}-${n}` : base;
  });
}
function queueAdd(o) { const span = { ...o }; EXPORT_QUEUE.push({ id: uid++, o: span }); return EXPORT_QUEUE.length; }
async function runQueue() {
  if (!EXPORT_QUEUE.length) return status('The export queue is empty: add versions to it in Export');
  if (playing) togglePlay();
  const btn = $('#export'), lab = btn.querySelector('span'), jobs = EXPORT_QUEUE.slice(), tags = queueTags(), done = [], failed = [];
  btn.disabled = true; btn.classList.add('busy');
  for (let i = 0; i < jobs.length; i++) {
    const q = jobs[i], head = `${i + 1} of ${jobs.length}: `;
    try {
      const r = await runExport({ ...q.o, tag: tags[i] }, s => lab.textContent = head + s, p => btn.style.setProperty('--p', (i + p) / jobs.length * 100 + '%'));
      save1(r.blob, r.name); done.push(r.name);
      const k = EXPORT_QUEUE.indexOf(q); if (k >= 0) EXPORT_QUEUE.splice(k, 1);
    } catch (e) { failed.push(`${queueLabel(q.o)}: ${e.message}`); if (e.exportChanged) break; }
  }
  btn.disabled = false; btn.classList.remove('busy'); btn.style.removeProperty('--p'); lab.textContent = 'Export…';
  if (failed.length) UI.alert(`${failed.length} of ${jobs.length} could not be exported`, failed.join('\n') + (done.length ? `\n\nExported: ${done.join(', ')}` : '') + '\n\nFailed and remaining exports are still in the queue.');
  else status(`Exported ${done.length} version${done.length > 1 ? 's' : ''}: ${done.join(', ')}`);
  return { done, failed };
}

// still image export happens entirely in the browser (no server, no ffmpeg)
async function exportStill(o) {
  const F = exportFrame(o), { W, H } = F;
  const oc = document.createElement('canvas'); oc.width = W; oc.height = H;
  await Fonts.ready(S.layers); await seekVideos(time); renderScene(oc.getContext('2d'), time, F.k, { ...F.opt, transparent: !!o.alpha && alphaOK(o, true) }); overExport(oc.getContext('2d'), Math.round(time * FPS), { ...o, fps: o.fps || FPS }, oc.width, oc.height);
  const writer = window.STILL_WRITERS?.[o.img];
  const blob = writer ? await writer.write(oc, { alpha: !!o.alpha && alphaOK(o, true) }) : await new Promise(r => oc.toBlob(r, 'image/' + o.img, o.q));
  if (!blob) return UI.alert('Export failed', `This browser cannot encode ${o.img.toUpperCase()}.`);
  const ext = writer ? writer.ext : o.img === 'jpeg' ? 'jpg' : o.img;
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${projectName}.${ext}` }); a.click();
  status(`Exported ${projectName}.${ext} · ${W}×${H} · ${(blob.size / 1e3).toFixed(0)} KB`);
}

// ---------- clipboard ----------
let clip = null;
function copyLayer() { const L = cur(); if (!L) return; clip = JSON.stringify(L); status(`Copied ${L.name}`); }
function pasteLayer() {
  if (!clip) return; const c = JSON.parse(clip); c.id = uid++; c.name += ' copy';
  const i = S.layers.findIndex(l => l.id === sel); S.layers.splice(i < 0 ? S.layers.length : i + 1, 0, c); sel = c.id; refresh(); status(`Pasted ${c.name}`);
}

// ---------- keyboard ----------
// One table drives the shortcuts, the cheat sheet (?) and the command palette (⌘P), so they never disagree.
// keys: 'mod' is ⌘ on Mac / Ctrl elsewhere; several bindings per command are separated by '|'.
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
function nudge(dx, dy) { for (const L of selLayers()) { if (L.locked) continue; const o = state(L, time);
  moveWorld(L, dx ? o.x + dx : null, dy ? o.y + dy : null); } refresh(); }
// Align: one layer lines up with the canvas; several line up with each other (their combined box), or with the canvas
// when `toCanvas`. Centre moves the selection as a whole, keeping the layers' spacing. Distribute evens out the gaps.
const ALIGN_NAMES = { left: 'left', right: 'right', top: 'top', bottom: 'bottom', hcenter: 'centre horizontally', vcenter: 'centre vertically' };
function alignLayer(how, toCanvas = false) {
  const ls = selLayers().filter(L => !L.locked && !L.fix?.pos); if (!ls.length) return status(selLayers().length ? 'Its position is locked' : 'Select a layer first');
  const u = ls.length > 1 && !toCanvas ? unionBox(ls) : { x: S.w / 2, y: S.h / 2, ex: S.w / 2, ey: S.h / 2 };
  for (const L of ls) {
    const b = box(L, time), o = state(L, time);
    const to = { left: ['x', u.x - u.ex + b.ex], right: ['x', u.x + u.ex - b.ex], hcenter: ['x', u.x], top: ['y', u.y - u.ey + b.ey], bottom: ['y', u.y + u.ey - b.ey], vcenter: ['y', u.y] }[how];
    const v = Math.round(o[to[0]] + to[1] - b[to[0]]); moveWorld(L, to[0] === 'x' ? v : null, to[0] === 'y' ? v : null);
  }
  refresh(); status(`${ls.length > 1 ? ls.length + ' layers' : ls[0].name}: ${ALIGN_NAMES[how]}${ls.length > 1 && !toCanvas ? '' : ' on the canvas'}`);
}
function centerOnCanvas(axes = 'xy') {
  const ls = selLayers().filter(L => !L.locked && !L.fix?.pos); if (!ls.length) return status(selLayers().length ? 'Its position is locked' : 'Select a layer first');
  const u = unionBox(ls), dx = axes.includes('x') ? S.w / 2 - u.x : 0, dy = axes.includes('y') ? S.h / 2 - u.y : 0;
  for (const L of ls) { const o = state(L, time); moveWorld(L, dx ? Math.round(o.x + dx) : null, dy ? Math.round(o.y + dy) : null); }
  refresh(); status(`Centred ${ls.length > 1 ? ls.length + ' layers' : ls[0].name} ${axes === 'xy' ? 'on the canvas' : axes === 'x' ? 'horizontally' : 'vertically'}`);
}
function distribute(axis) {
  const ls = selLayers().filter(L => !L.locked && !L.fix?.pos); if (ls.length < 3) return status('Select three or more layers whose position is not locked');
  const e = axis === 'x' ? 'ex' : 'ey', items = ls.map(L => ({ L, b: box(L, time) })).sort((p, q) => p.b[axis] - q.b[axis]);
  const first = items[0].b, last = items.at(-1).b, span = (last[axis] + last[e]) - (first[axis] - first[e]);
  const gap = (span - items.reduce((s, i) => s + 2 * i.b[e], 0)) / (items.length - 1);
  let edge = first[axis] - first[e];
  for (const { L, b } of items) { const c = edge + b[e]; setProp(L, axis, Math.round(state(L, time)[axis] + c - b[axis])); edge += 2 * b[e] + gap; }
  refresh(); status(`Distributed ${ls.length} layers ${axis === 'x' ? 'horizontally' : 'vertically'}`);
}
// Tidy up: the picked layers set in an even grid, row by row as they roughly stand, each in the middle of its cell, the
// gaps the ones they mostly have now (or the gap given), the whole starting where the pick's top left was
function tidyUp(gap, ls = selLayers().filter(L => !L.locked && !L.fix?.pos)) {
  if (ls.length < 2) { status('Select two or more layers whose position is not locked'); return null; }
  const items = ls.map(L => ({ L, b: box(L, time) })).sort((p, q) => p.b.y - q.b.y), rows = [];
  for (const it of items) { const r = rows.at(-1); if (r && Math.abs(it.b.y - r.y) <= Math.max(r.ey, it.b.ey) * .75) { r.items.push(it); r.y = r.items.reduce((s, q) => s + q.b.y, 0) / r.items.length; r.ey = Math.max(r.ey, it.b.ey); } else rows.push({ y: it.b.y, ey: it.b.ey, items: [it] }); }
  for (const r of rows) r.items.sort((p, q) => p.b.x - q.b.x);
  const nc = Math.max(...rows.map(r => r.items.length)), colW = Array(nc).fill(0), rowH = rows.map(r => Math.max(...r.items.map(q => 2 * q.b.ey)));
  rows.forEach(r => r.items.forEach((q, j) => { colW[j] = Math.max(colW[j], 2 * q.b.ex); }));
  // the gaps they mostly have now: between neighbours in a row, and between rows
  const med = a => { if (!a.length) return null; const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };
  const gx0 = med(rows.flatMap(r => r.items.slice(1).map((q, i) => (q.b.x - q.b.ex) - (r.items[i].b.x + r.items[i].b.ex)))), gy0 = med(rows.slice(1).map((r, i) => Math.min(...r.items.map(q => q.b.y - q.b.ey)) - Math.max(...rows[i].items.map(q => q.b.y + q.b.ey))));
  const gx = Math.max(0, Math.round(gap != null ? +gap : gx0 ?? gy0 ?? 16)), gy = Math.max(0, Math.round(gap != null ? +gap : gy0 ?? gx));
  const x0 = Math.min(...items.map(q => q.b.x - q.b.ex)), y0 = Math.min(...items.map(q => q.b.y - q.b.ey));
  let y = y0;
  rows.forEach((r, i) => { let x = x0;
    r.items.forEach((q, j) => { const cx = x + colW[j] / 2, cy = y + rowH[i] / 2, o = state(q.L, time);
      setProp(q.L, 'x', Math.round((o.x + cx - q.b.x) * 100) / 100); setProp(q.L, 'y', Math.round((o.y + cy - q.b.y) * 100) / 100); x += colW[j] + gx; });
    y += rowH[i] + gy; });
  refresh(); status(`Tidied ${ls.length} layers into ${rows.length} row${rows.length > 1 ? 's' : ''} of up to ${nc}, ${gx} px apart`);
  return { layers: ls.length, rows: rows.length, columns: nc, gap_x: gx, gap_y: rows.length > 1 ? gy : null };
}
const selectAll = () => { setSelection(S.layers.filter(L => visibleAt(L, time) && !L.locked).map(L => L.id)); refresh(true, false);
  const n = selLayers().length; status(n ? `${n} layer${n > 1 ? 's' : ''} selected` : 'Nothing to select'); };
function selectNeighbour(d) {
  if (!S.layers.length) return; const order = [...S.layers].reverse(), i = order.findIndex(l => l.id === sel);
  sel = order[(i + d + order.length) % order.length].id; selKey = null; selKeys = []; refresh(true, false);
}
function jumpKey(d) {
  const L = cur(), ts = L ? keyTimes(L) : [...new Set(S.layers.flatMap(keyTimes))].sort((a, b) => a - b);
  const t = d > 0 ? ts.find(x => x > time + 1e-4) : ts.filter(x => x < time - 1e-4).at(-1);
  if (t == null) return status(d > 0 ? 'No later keyframe' : 'No earlier keyframe'); if (playing) togglePlay(); seek(t);
}
function jumpMarker(d) {
  const ms = (S.markers || []).map(m => m.t), t = d > 0 ? ms.find(x => x > time + 1e-4) : ms.filter(x => x < time - 1e-4).at(-1);
  if (t == null) return status('No marker that way'); if (playing) togglePlay(); seek(t);
}
const EASE_CYCLE = ['linear', 'easeInOut', 'easeOut', 'easeIn', 'expoOut', 'expoInOut', 'back', 'elastic', 'bounce', 'step'];
function cycleEase(d) {
  const L = cur(); if (!L || !selKey) return status('Select a keyframe first');
  const ks = selKey.prop ? (L.keys[selKey.prop] || []).filter(k => near(k.t, selKey.t)) : keysAt(L, selKey.t); if (!ks.length) return;
  const avail = EASE_CYCLE.filter(e => EASE_ITEMS.some(i => i.value === e)), i = avail.indexOf(ks[0].ease || 'easeInOut');
  const next = avail[(i + d + avail.length) % avail.length]; ks.forEach(k => k.ease = next); refresh(); status('Easing: ' + easeName(next));
}
function removeKeysHere() { const L = cur(); if (!L) return; let n = 0;
  for (const p of Object.keys(L.keys)) { const before = L.keys[p].length; L.keys[p] = L.keys[p].filter(k => !near(k.t, time)); n += before - L.keys[p].length;
    if (!L.keys[p].length) { delete L.keys[p]; } }
  refresh(); status(n ? `Removed ${n} keyframes at ${fmtTime(time)}` : 'No keyframes here'); }
function slideLayer(edge) { const L = cur(); if (!L) return; const d = (edge === 'in' ? time - lin(L) : time - lout(L));
  if (L.in != null || d) L.in = Math.max(0, lin(L) + d); if (L.out != null) L.out = lout(L) + d;
  for (const ks of Object.values(L.keys)) ks.forEach(k => k.t = Math.max(0, k.t + d)); refresh(); status(`Moved ${L.name} ${d >= 0 ? '+' : ''}${d.toFixed(2)}s`); }
function setOpacity(v) { const L = cur(); if (!L) return; setProp(L, 'opacity', v); refresh(); status(`Opacity ${Math.round(v * 100)}%`); }
function focusMode() { document.body.classList.toggle('focus'); requestAnimationFrame(() => { renderTracks(); render(); });
  status(document.body.classList.contains('focus') ? 'Focus mode: panels hidden (F to bring them back)' : 'Panels shown'); }
const withL = fn => () => { const L = cur(); if (!L) return status('Select a layer first'); fn(L); };

const COMMANDS = [
  // File
  ['File', 'Save', 'mod+s', () => save(false)],
  ['File', 'Save as…', 'mod+shift+s', () => save(true)],
  ['File', 'Open…', 'mod+o', () => openFile()],
  ['File', 'Import media…', 'mod+i', () => pickMedia()],
  ['File', 'Export…', 'mod+e', () => $('#export').click()],
  ['File', 'Save current frame as PNG', 'mod+shift+e', () => exportStill({ img: 'png', q: 1, scale: 1 })],
  ['File', "Save the layer's look as a LUT (.cube)…", '', () => saveLookLUT()],
  ['File', 'Export the queue', '', () => runQueue()],
  // Edit
  ['Edit', 'Undo', 'mod+z', () => undoRedo(-1)],
  ['Edit', 'Redo', 'mod+shift+z|mod+y', () => undoRedo(1)],
  ['Edit', 'Copy layer', 'mod+c', () => copyLayer()],
  ['Edit', 'Cut layer', 'mod+x', () => { copyLayer(); removeLayer(); }],
  ['Edit', 'Paste layer', 'mod+v', () => pasteLayer()],
  ['Edit', 'Duplicate layer', 'mod+d', () => duplicate()],
  ['Edit', 'Group selected layers', 'mod+g', () => groupSelection()],
  ['Edit', 'Ungroup', 'mod+shift+g', () => ungroup()],
  ...COMBINES.slice(1).map(([m, l]) => ['Edit', `${l} shapes (group the selected ones as one shape)`, '', () => combineSelection(m)]),
  ['Edit', 'Frame selection (a box that clips its layers)', 'mod+alt+g', () => frameSelection()],
  ['Edit', 'Auto layout (line them up in a row or column)', 'shift+a', () => autoLayout()],
  ['Edit', 'Delete layer, keyframe or audio clip', 'delete|backspace', () => { if (selKey) $('#delKey').click(); else if (selClip && !cur()) deleteClip(); else removeLayer(); }],
  ['Edit', 'Rename layer', 'f2', withL(renameLayer)],
  ['Edit', 'Edit text (or the points of a line, or a blob\'s shape)', 'enter', withL(L => L.type === 'text' ? editText(L) : L.type === 'path' && typeof Design !== 'undefined' ? Design.editPoints(L) : L.type === 'blob' && typeof BlobEdit !== 'undefined' ? BlobEdit.edit(L) : null)],
  ['Edit', 'Select all layers', 'mod+a', () => selectAll()],
  ['Edit', 'Deselect', 'escape', () => { if (maskEditing) { maskEditing = null; refresh(); return status('Done editing the mask'); } setSelection([]); selClip = null; refresh(); }],
  ['Add', 'Adjustment layer (grades everything under it)', '', () => newLayer('adjust')],
  // Add
  ['Add', 'Rectangle', 'r', () => newLayer('rect')],
  ['Add', 'Ellipse', 'o', () => newLayer('ellipse')],
  ['Add', 'Polygon', 'p', () => newLayer('polygon')],
  ['Add', 'Draw: the ink pad (pen, marks, blobs, networks, handwriting, doodles)', 'd', () => Draw.toggle()],
  ['Add', 'Hand-drawn line', '', () => newLayer('path')],
  ['Add', 'Blob', '', () => newLayer('blob')],
  ['Add', 'Speed lines', '', () => newLayer('speedlines')],
  ['Add', 'Particles (confetti, sparks, snow, bubbles, dust, stars)', '', () => newLayer('particles')],
  ['Add', 'Shoot through (something out of focus in front)', '', () => newLayer('through')],
  ['Add', 'Star', 's', () => newLayer('star')],
  ['Add', 'Arc', 'a', () => newLayer('arc')],
  ['Add', 'Wave', 'w', () => newLayer('wave')],
  ['Add', 'Text', 't', () => newLayer('text')],
  ['Add', 'Figure (a person to pose and animate)', '', () => newLayer('figure')],
  ...R3D.SHAPES.map(([shape, label]) => ['Add', label === '3D text' ? label : `3D ${label.toLowerCase()}`, '', () => add3d(shape)]),
  ['Add', 'Camera', '', () => addCamera()],
  ['Add', 'Import a 3D model…', '', () => modelInput.click()],
  // Layer
  ['Layer', 'Select layer above', 'tab|alt+arrowup', () => selectNeighbour(-1)],
  ['Layer', 'Select layer below', 'shift+tab|alt+arrowdown', () => selectNeighbour(1)],
  ['Layer', 'Bring forward', 'mod+]', withL(L => arrange(L, 'up'))],
  ['Layer', 'Send backward', 'mod+[', withL(L => arrange(L, 'down'))],
  ['Layer', 'Bring to front', 'mod+shift+]', withL(L => arrange(L, 'front'))],
  ['Layer', 'Send to back', 'mod+shift+[', withL(L => arrange(L, 'back'))],
  ['Layer', 'Hide / show', 'h', withL(L => { L.hidden = !L.hidden; refresh(); })],
  ['Layer', 'Solo / stop soloing (see only the picked layers while you work)', 'alt+shift+s', () => { const ls = selLayers(); if (!ls.length) return status('Pick a layer'); toggleSolo(ls); }],
  ['Layer', 'Stop soloing everything', '', () => clearSolo()],
  ['Layer', 'Lock / unlock', 'l', withL(L => { L.locked = !L.locked; refresh(); status(L.locked ? 'Locked' : 'Unlocked'); })],
  ['Layer', 'Flip horizontal', 'shift+h', withL(L => { setProp(L, 'sx', -state(L, time).sx); refresh(); })],
  ['Layer', 'Flip vertical', 'shift+v', withL(L => { setProp(L, 'sy', -state(L, time).sy); refresh(); })],
  ['Layer', 'Opacity 10%–90%, 100%', '1|0', null],
  ['Layer', 'Reset rotation and scale', 'shift+r', withL(L => { setProp(L, 'rotation', 0); setProp(L, 'scale', 1); setProp(L, 'sx', 1); setProp(L, 'sy', 1); refresh(); })],
  ['Layer', 'Rotate 15° left / right', 'shift+,|shift+.', null],
  // Align
  ['Align', 'Align left', 'alt+a', () => alignLayer('left')],
  ['Align', 'Align right', 'alt+d', () => alignLayer('right')],
  ['Align', 'Align top', 'alt+w', () => alignLayer('top')],
  ['Align', 'Align bottom', 'alt+s', () => alignLayer('bottom')],
  ['Align', 'Centre horizontally', 'alt+h', () => alignLayer('hcenter')],
  ['Align', 'Centre vertically', 'alt+v', () => alignLayer('vcenter')],
  ['Align', 'Centre on canvas', 'alt+c', () => centerOnCanvas('xy')],
  ['Align', 'Distribute horizontally', 'alt+shift+h', () => distribute('x')],
  ['Align', 'Distribute vertically', 'alt+shift+v', () => distribute('y')],
  ['Align', 'Tidy up into an even grid', 'mod+alt+t', () => { if (tidyUp()) commit(); }],
  ['Align', 'Nudge 1 px (Shift: 10 px)', 'arrowleft|arrowright|arrowup|arrowdown', null],
  // Keyframes
  ['Keyframes', 'Record changes as animation', 'alt+r', () => setRecording(!recording)],
  ['Keyframes', 'Graph editor', 'g', () => setGraph(!graphOn)],
  ['Keyframes', 'Key every property here', 'k', withL(L => { for (const p of PROPS[L.type]) if (ANIM.includes(p)) setKey(L, p, time, val(L, p, time)); refresh(); status('Keyed every property at ' + fmtTime(time)); })],
  ['Keyframes', 'Remove keyframes here', 'shift+k', () => removeKeysHere()],
  ['Keyframes', 'Previous keyframe', 'j|alt+,', () => jumpKey(-1)],
  ['Keyframes', 'Next keyframe', ';|alt+.', () => jumpKey(1)],
  ['Keyframes', 'Next easing for keyframe', 'e', () => cycleEase(1)],
  ['Keyframes', 'Previous easing for keyframe', 'shift+e', () => cycleEase(-1)],
  // Timeline
  // an image has no timeline to play
  ['Timeline', 'Play / pause', 'space', () => { if (!S.mode) togglePlay(); }],
  ['Timeline', 'Play from start', 'shift+space', () => { seek(0); if (!playing) togglePlay(); }],
  ['Timeline', 'Previous / next frame', ',|.', null],
  ['Timeline', 'Back / forward 10 frames', 'shift+arrowleft|shift+arrowright', null],
  ['Timeline', 'Back / forward 1 second', 'mod+arrowleft|mod+arrowright', null],
  ['Timeline', 'Go to start', 'home', () => seek(0)],
  ['Timeline', 'Go to end', 'end', () => seek(S.dur)],
  ['Timeline', 'Go to layer start', 'shift+home|i', withL(L => seek(lin(L)))],
  ['Timeline', 'Go to layer end', 'shift+end|u', withL(L => seek(lout(L) - 1 / FPS))],
  ['Timeline', 'Layer starts here', '[', withL(L => { Cutter.trimIn(L, Math.min(time, lout(L) - 1 / FPS)); refresh(); status(`${L.name} starts at ${fmtTime(L.in)}`); })],
  ['Timeline', 'Layer ends here', ']', withL(L => { L.out = Math.max(time, lin(L) + 1 / FPS); refresh(); status(`${L.name} ends at ${fmtTime(L.out)}`); })],
  ['Timeline', 'Slide layer to start here', 'alt+[', () => slideLayer('in')],
  ['Timeline', 'Slide layer to end here', 'alt+]', () => slideLayer('out')],
  ['Timeline', 'Split layer or audio at playhead', 'mod+k', () => splitLayer()],
  ['Timeline', 'Add marker', 'm', () => addMarker()],
  ['Timeline', 'Previous marker', 'shift+m|alt+arrowleft', () => jumpMarker(-1)],
  ['Timeline', 'Next marker', 'alt+m|alt+arrowright', () => jumpMarker(1)],
  ['Timeline', 'Add 1 second to the end', 'mod+shift+=', () => setDuration(S.dur + 1)],
  ['Timeline', 'Toggle snapping', 'n', () => $('#snap').click()],
  ['Timeline', 'Zoom in', '=|+', () => $('#zoomIn').click()],
  ['Timeline', 'Zoom out', '-', () => $('#zoomOut').click()],
  ['Timeline', 'Zoom to fit', '\\', () => $('#zoomFit').click()],
  // View
  ['View', 'Command palette', 'mod+p|mod+shift+p', () => palette()],
  ['View', 'Keyboard shortcuts', '?', () => cheatSheet()],
  ['View', 'Scopes (waveform, parade, vectorscope, histogram)', 'shift+s', () => Scopes.toggle()],
  ['Edit', 'Remove pauses from the clip', '', withL(L => L.type === 'video' ? Cutter.menu(L)[0].act() : status('Select a video clip'))],
  ['Edit', 'Remove pauses from the clip, smoothing the cuts', '', withL(L => L.type === 'video' ? Cutter.menu(L)[1].act() : status('Select a video clip'))],
  ['Edit', 'Split the clip at its scene cuts', '', withL(L => L.type === 'video' ? Cutter.menu(L)[2].act() : status('Select a video clip'))],
  ['Edit', 'Ripple delete (close the gap)', '', () => Cutter.rippleDelete()],
  ['View', 'Guide library', 'f1', () => Guides.open()],
  ['View', 'Explain a control', 'shift+f1', () => ContextHelp.toggle()],
  ['View', 'Tutorial (the short tour)', '', () => Tutorial.resume()],
  ['View', 'Check for updates', '', () => Updates.open()],
  ['View', 'Focus mode (hide panels)', 'f', () => focusMode()],
  ['Layer', 'Lock / unlock aspect ratio', 'shift+l', withL(L => { L.lockAspect = !aspectLocked(L); refresh(); status(L.lockAspect ? 'Aspect ratio locked' : 'Aspect ratio unlocked'); })],
  ['View', 'Safe areas', "'", () => $('#guides').click()],
  ['View', 'Fullscreen preview', 'shift+f', () => fullscreenView()],
  ['View', 'Video mode', 'alt+1', () => setMode('video')],
  ['View', 'Image mode', 'alt+2', () => setMode('image')],
  ['View', 'Model mode: make 3D things', 'alt+3', () => setMode('model')],
  ['View', 'Design tab', 'alt+4', () => { tab = 'props'; renderProps(); }],
  ['View', 'Animate tab', 'alt+5', () => { tab = 'anim'; renderProps(); }],
].map(([group, label, keys, run]) => ({ group, label, keys: keys ? keys.split('|') : [], run }));

// normalise an event to the same form as the table: mod+alt+shift+key, lower case
function comboOf(e) {
  let k = e.key.toLowerCase();
  if (e.code === 'Space') k = 'space';
  if (e.altKey && /^(Key|Digit)/.test(e.code)) k = e.code.replace(/^(Key|Digit)/, '').toLowerCase();  // ⌥ changes e.key on Mac
  if (e.altKey && e.code === 'Comma') k = ','; if (e.altKey && e.code === 'Period') k = '.';
  if (e.code === 'BracketLeft') k = '['; if (e.code === 'BracketRight') k = ']';
  if (e.shiftKey && e.code === 'Comma') k = ','; if (e.shiftKey && e.code === 'Period') k = '.';
  if (e.shiftKey && e.code === 'Equal') k = '=';
  const shift = e.shiftKey && !(k === '?' || k === '+');
  return [(e.metaKey || e.ctrlKey) && 'mod', e.altKey && 'alt', shift && 'shift', k].filter(Boolean).join('+');
}
const BINDINGS = new Map(); for (const c of COMMANDS) if (c.run) for (const k of c.keys) BINDINGS.set(k, c);
const ALWAYS = new Set(['mod+s', 'mod+shift+s', 'mod+o', 'mod+e', 'mod+shift+e', 'mod+p', 'mod+shift+p']);  // work even while typing
// The Mac app shows the bar's row of menus (New, Open, Save, Guides, Help, Settings, and Sound) in the Mac's own menu bar, which runs each
// item here by name. Like the bar's buttons, none runs while one of Riptide's own windows is open over the editor.
const MENU_ITEMS = { new: () => newFile(), open: () => openFile(), save: () => save(false), saveAs: () => save(true),
  import: () => pickMedia(), export: () => $('#export').click(), frame: () => exportStill({ img: 'png', q: 1, scale: 1 }),
  guides: () => Guides.open(), contextHelp: () => ContextHelp.toggle(), tutorial: () => Tutorial.resume(), keys: () => cheatSheet(), palette: () => palette(), updates: () => Updates.open(),
  settings: () => Settings.open(), voices: () => Voices.open(), sayAll: () => Settings.run('Say every line again'),
  cleanVoice: () => Settings.run('Clean up voice'), loudness: () => Settings.run('Measure loudness'),
  modeVideo: () => setMode('video'), modeImage: () => setMode('image'), modeModel: () => setMode('model'), learnModel: () => Guides.open('path:model') };
window.riptideMenu = name => {
  const run = MENU_ITEMS[name]; if (!run || (name !== 'contextHelp' && document.querySelector('.modal-wrap, .palette'))) return false;
  run(); return true;
};

addEventListener('keydown', e => {
  if (e.repeat && /^(mod\+[sopei]|mod\+shift)/.test(comboOf(e))) return;
  const combo = comboOf(e), typing = !!e.target.matches?.('input,textarea,[contenteditable]');
  if (document.querySelector('.modal-wrap, .palette') && combo !== 'escape') { if (!ALWAYS.has(combo) || document.querySelector('.palette')) return; }
  if (typing && !ALWAYS.has(combo)) return;
  const c = BINDINGS.get(combo);
  if (c) { e.preventDefault(); return c.run(); }
  // parametrised keys
  const sh = e.shiftKey, mod = e.metaKey || e.ctrlKey;
  if (!mod && !e.altKey && /^[0-9]$/.test(e.key) && cur()) { e.preventDefault(); return setOpacity(e.key === '0' ? 1 : +e.key / 10); }
  if (combo === ',' || combo === '.') return step(combo === ',' ? -1 : 1);
  if (combo === 'shift+,' || combo === 'shift+.') { const L = cur(); if (L) { setProp(L, 'rotation', keyState(L, kidT(L, time)).rotation + (combo === 'shift+,' ? -15 : 15)); refresh(); } return; }
  if (/arrow(left|right|up|down)$/.test(combo) && !e.altKey) {
    e.preventDefault(); const d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[combo.split('arrow')[1]];
    if (mod) return d[0] && step(d[0] * FPS);                                 // ⌘←/→: one second
    if (selLayers().some(L => !L.locked)) return nudge(d[0] * (sh ? 10 : 1), d[1] * (sh ? 10 : 1));
    if (d[0]) step(d[0] * (sh ? 10 : 1));                                     // nothing selected: arrows scrub
  }
});

// ---------- cheat sheet (?) ----------
const kbdHTML = k => (k === '+' ? ['+'] : k.replace(/\+\+$/, '+plus').split('+')).map(p => `<kbd>${({ mod: isMac ? '⌘' : 'Ctrl', alt: isMac ? '⌥' : 'Alt', shift: '⇧', arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓',
  space: 'Space', escape: 'Esc', backspace: '⌫', delete: 'Del', enter: '↵', home: 'Home', end: 'End', tab: 'Tab', f2: 'F2', plus: '+' })[p] || p.toUpperCase()}</kbd>`).join('');
function cheatSheet() {
  if (document.querySelector('.cheat')) return document.querySelector('.cheat').remove();
  const groups = {}; for (const c of COMMANDS) (groups[c.group] ||= []).push(c);
  const w = document.createElement('div'); w.className = 'modal-wrap cheat';
  w.innerHTML = `<div class="modal sheet"><div class="sheethead"><h3>Keyboard shortcuts</h3><span>${COMMANDS.length} commands · <kbd>${isMac ? '⌘' : 'Ctrl'}</kbd><kbd>P</kbd> to search them</span></div>
    <div class="sheetcols">${Object.entries(groups).map(([g, cs]) => `<section><h4>${g}</h4>${cs.map(c =>
      `<div class="sc"><span>${esc(c.label)}</span><span class="keys">${c.keys.slice(0, 2).map(kbdHTML).join('<i>or</i>')}</span></div>`).join('')}</section>`).join('')}</div></div>`;
  w.onclick = e => { if (e.target === w) w.remove(); };
  document.body.appendChild(w);
  const off = e => { if (!w.isConnected) return removeEventListener('keydown', off, true);
    if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); e.stopImmediatePropagation(); w.remove(); } };
  addEventListener('keydown', off, true);
}

// ---------- command palette (⌘P) ----------
function palette() {
  if (document.querySelector('.palette')) return;
  const w = document.createElement('div'); w.className = 'palette-wrap';
  w.innerHTML = `<div class="palette"><input placeholder="Type a command, layer name, or a time like 2.5s" spellcheck="false"><div class="plist"></div></div>`;
  document.body.appendChild(w);
  const inp = w.querySelector('input'), list = w.querySelector('.plist'); let items = [], i = 0;
  const all = () => [
    ...COMMANDS.filter(c => c.run).map(c => ({ label: c.label, group: c.group, keys: c.keys[0], run: c.run })),
    ...[...S.layers].reverse().map(L => ({ label: `Select ${L.name}`, group: 'Layer', run: () => { sel = L.id; selKey = null; selKeys = []; refresh(); } })),
    ...Object.entries(PRESETS).flatMap(([g, ps]) => Object.keys(ps).map(n => ({ label: `Animate: ${n}`, group: g, run: withL(L => applyPreset(L, n)) }))),
    ...SIZES.map(([g, l, sw, shh]) => ({ label: `Canvas: ${l}`, group: `${sw}×${shh}`, run: () => resizeComp(sw, shh) })),
    ...(typeof Guides !== 'undefined' ? Guides.items() : []),
  ];
  const score = (q, s) => { s = s.toLowerCase(); if (s.includes(q)) return 100 - s.indexOf(q);
    let j = 0; for (const ch of s) if (ch === q[j]) j++; return j === q.length ? 10 : -1; };
  const draw = () => {
    const q = inp.value.trim().toLowerCase(), tm = q.match(/^(\d+(?:\.\d+)?)\s*s?$/);
    items = tm ? [{ label: `Go to ${fmtTime(+tm[1])}`, group: 'Timeline', run: () => seek(+tm[1]) }] : [];
    items.push(...all().map(it => ({ it, s: q ? score(q, it.label + ' ' + it.group) : 0 })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s).slice(0, 60).map(x => x.it));
    i = Math.min(i, Math.max(0, items.length - 1));
    list.innerHTML = items.length ? items.map((it, n) => `<button class="pi ${n === i ? 'on' : ''}" data-n="${n}"><span>${esc(it.label)}</span><em>${esc(it.group)}</em>${it.keys ? kbdHTML(it.keys) : ''}</button>`).join('')
      : '<div class="pempty">Nothing matches</div>';
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const close = () => w.remove(), go = n => { const it = items[n]; close(); it?.run(); };
  inp.oninput = () => { i = 0; draw(); };
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); i = (i + 1) % Math.max(1, items.length); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); i = (i - 1 + items.length) % Math.max(1, items.length); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(i); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  };
  list.onclick = e => { const b = e.target.closest('[data-n]'); if (b) go(+b.dataset.n); };
  w.onpointerdown = e => { if (e.target === w) close(); };
  draw(); inp.focus();
}
$('#undo').onclick = () => undoRedo(-1); $('#redo').onclick = () => undoRedo(1);
let rz; addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { renderTracks(); render(); }); });
const drawer = which => { const c = 'show-' + which, on = !document.body.classList.contains(c);
  document.body.classList.remove('show-layers', 'show-props'); if (on) document.body.classList.add(c); };
$('#tLayers').onclick = () => drawer('layers');
$('#tProps').onclick = () => drawer('props');
$('#scrim').onclick = () => document.body.classList.remove('show-layers', 'show-props');
document.querySelectorAll('[data-icon]').forEach(b => b.insertAdjacentHTML('afterbegin', ICON[b.dataset.icon]));

// ---------- start-up project: a blank white canvas ----------
// The size a new project starts at: the one set with "Use this size for new projects", kept in this browser.
function defaultSize() {
  try { const m = String(localStorage.getItem('riptide.defaultSize') || '').match(/^(\d+)x(\d+)$/); if (m) return { w: +m[1], h: +m[2] }; } catch { /* storage blocked */ }
  return { w: 1080, h: 1080 };
}
function blank() { S = { ...defaultSize(), bg: '#ffffff', dur: 5, layers: [], assets: {}, markers: [], sounds: {}, audioTracks: [] }; sel = null; selKey = null; selKeys = []; time = 0; }

// ---------- drag animations onto layers ----------
// Pick up an animation from the library and drop it on a layer in the viewer (applies at the playhead)
// or on a layer's timeline row (applies at the frame you drop it on).
let dropTarget = null, dragJustEnded = false;
Pn.addEventListener('pointerdown', e => {
  const chip = e.target.closest('.chip'); if (!chip || e.button) return;
  const name = chip.dataset.preset, x0 = e.clientX, y0 = e.clientY; let ghost = null, at = null, marker = null;
  const find = ev => {
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const row = el?.closest('.trow.layer-row, .trow.prop-row');
    if (row && el.closest('.tln')) { const ln = row.querySelector('.tln'); return { id: +row.dataset.id, t: frame(x2t(ev.clientX - ln.getBoundingClientRect().left)), row }; }
    if (el === cv) { const [px, py] = toCanvas(ev);
      for (let i = S.layers.length - 1; i >= 0; i--) { const L = S.layers[i]; if (!visibleAt(L, time) || L.locked) continue;
        const { w, h } = bounds(L, time), [lx, ly] = local(L, px, py);
        if (Math.abs(lx) <= w / 2 + 10 && Math.abs(ly) <= h / 2 + 10) return { id: L.id, t: time }; } }
    return null;
  };
  const mv = ev => {
    if (!ghost) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      ghost = document.createElement('div'); ghost.className = 'dragghost'; ghost.innerHTML = `${name}<b></b>`; document.body.appendChild(ghost);
      document.body.classList.add('dragging-anim'); chip.classList.add('lifted'); }
    ghost.style.transform = `translate(${ev.clientX + 12}px,${ev.clientY + 10}px)`;
    at = find(ev);
    document.querySelectorAll('.trow.dropt').forEach(r => r.classList.remove('dropt'));
    marker?.remove(); marker = null;
    const L = at && S.layers.find(l => l.id === at.id);
    ghost.classList.toggle('ok', !!L);
    ghost.querySelector('b').textContent = L ? `${L.name} · ${fmtTime(at.t)}` : '';
    if (at?.row) { at.row.classList.add('dropt'); marker = document.createElement('div'); marker.className = 'dropmark';
      marker.style.left = t2x(at.t) + 'px'; at.row.querySelector('.tln').appendChild(marker); }
    if (dropTarget !== (at?.id ?? null)) { dropTarget = at?.id ?? null; render(); }
  };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
    if (!ghost) return;
    dragJustEnded = true; setTimeout(() => dragJustEnded = false, 0);
    document.body.classList.remove('dragging-anim'); chip.classList.remove('lifted'); marker?.remove(); ghost.remove();
    document.querySelectorAll('.trow.dropt').forEach(r => r.classList.remove('dropt'));
    const L = at && S.layers.find(l => l.id === at.id);
    dropTarget = null;
    if (L) { time = at.t; applyPreset(L, name); } else render();
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});

// ---------- assets: uploaded images, stored inside the project as data URLs ----------
const IMG = {};
function imageFor(id) {
  const a = S.assets?.[id]; if (!a) return null;
  let im = IMG[id];
  if (!im || im._src !== a.src) { im = new Image(); im._src = a.src; im.onload = () => render(); im.src = a.src; IMG[id] = im; }
  return im;
}
const readURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });

// ---------- video ----------
// Each video asset keeps its file as a Blob (VBLOB) with an object URL (VURL); each video layer gets its own
// <video> element so two layers can show different moments of the same clip.
const VBLOB = {}, VURL = {}, VEL = {}, VLOAD = {};
// Hidden readers used by derived video effects. A frame belongs to the exact
// source URL (including preview proxy versus original), not a recyclable
// asset ID. Serialize seeks on each decoder and reject late old-document work.
function derivedFootageReaders() {
  const slots=new Map(), revisions=new Map(), queues=new WeakMap();let epoch=0;
  const key=(id,url)=>JSON.stringify(id)+'|'+epoch+'|'+(revisions.get(id)||0)+'|'+url;
  const discard=v=>{v.pause();v.muted=true;v.removeAttribute('src');v.load();};
  const canvasFree=c=>{if(c instanceof HTMLCanvasElement){c.width=0;c.height=0;}};
  function capture(id,url){const a=S.assets[id];if(!url||!a)return null;let v=slots.get(id);
    if(!v||v._url!==url){if(v)discard(v);v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v._url=url;v.src=url;slots.set(id,v);}
    return {id,url,v,a,doc:S,key:key(id,url)};}
  const current=o=>!!o&&S===o.doc&&S.assets[o.id]===o.a&&key(o.id,o.url)===o.key&&slots.get(o.id)===o.v&&(VURL[o.id]===o.url||(typeof Proxies!=='undefined'&&Proxies.url(o.id)===o.url));
  async function read(o,work){if(!current(o))return null;const prev=queues.get(o.v)||Promise.resolve();const job=prev.catch(()=>{}).then(async()=>{
    if(!current(o))return null;const result=await work(o.v);if(!current(o)){canvasFree(result);return null;}return result;});queues.set(o.v,job);
    try{return await job;}finally{if(queues.get(o.v)===job)queues.delete(o.v);}}
  function release(id){revisions.set(id,(revisions.get(id)||0)+1);const v=slots.get(id);if(v)discard(v);slots.delete(id);}
  function clear(){epoch++;for(const v of slots.values())discard(v);slots.clear();revisions.clear();}
  return {key,capture,current,read,release,clear,canvasFree};
}

// Only direct timeline playback owns these elements. Nested pages start and
// stop theirs in Nest.frame, so retiring a direct decoder must happen once,
// not every frame that the old layer is absent from the current page.
const directVideoOwners = new Map();
function disposeVideoElement(v) {
  v.pause(); v.muted = true;
  if (typeof AudioFX !== 'undefined') AudioFX.unbind(v);
  v.removeAttribute('src'); v.load(); directVideoOwners.delete(v);
  for (const [key, cached] of Object.entries(VEL)) if (cached === v) delete VEL[key];
}
const matchesVideoOwner = (L, ref) => L.type === 'video' && L.id === ref.id && L.p.asset === ref.asset;
function retireDirectVideo(v, ref) {
  v.pause(); v.muted = true; directVideoOwners.delete(v);
  // Keep a decoder paused for a quick return to a different sequence. If
  // the layer itself was deleted, drop its decoder but retain source footage
  // (Undo can then recreate it). Do not remove a nested page's live media.
  const stillUsed = S.layers.some(L => matchesVideoOwner(L, ref)) ||
    (S.pages || []).some(pg => pg.data?.layers?.some(L => matchesVideoOwner(L, ref)));
  if (!stillUsed) disposeVideoElement(v);
}
function reconcileDirectVideoLayers() {
  if (!directVideoOwners.size) return;
  for (const [v, ref] of directVideoOwners) if (!S.layers.some(L => matchesVideoOwner(L, ref))) retireDirectVideo(v, ref);
}
// An embedded movie can take a while to become a Blob. Keep the source available
// to Save/Keep during that time, and do not let an older document's fetch win.
function releaseVideoElements(url) {
  for (const v of Object.values(VEL)) if (url == null || v._url === url) disposeVideoElement(v);
}
function dropVideoCache(id) {
  if (typeof Cutout !== 'undefined') Cutout.releaseAsset?.(id);
  if(typeof Tween!=='undefined')Tween.releaseAsset?.(id);if(typeof TimeNR!=='undefined')TimeNR.releaseAsset?.(id);
  delete VLOAD[id]; delete VBLOB[id];
  if (VURL[id]) { releaseVideoElements(VURL[id]); URL.revokeObjectURL(VURL[id]); delete VURL[id]; }
}
function clearProjectVideos(except = null) {
  if (typeof Cutout !== 'undefined') Cutout.clear?.();
  if(typeof Tween!=='undefined')Tween.clear?.();if(typeof TimeNR!=='undefined')TimeNR.clear?.();
  releaseVideoElements(null); directVideoOwners.clear();
  for (const id of new Set([...Object.keys(VBLOB), ...Object.keys(VLOAD), ...Object.keys(VURL)])) if (id !== except) dropVideoCache(id);
}
function retainedVideoIds(steps) {
  const ids = new Set([...Object.keys(VBLOB), ...Object.keys(VLOAD)]), kept = new Set();
  const soundSources = new Set(Object.values(S.sounds || {}).map(s => s.video).filter(Boolean));
  for (const id of ids) {
    // Snapshot JSON has the media id as an object key. Avoid parsing every
    // large snapshot simply to collect media references. A matching string
    // elsewhere is conservative: it may retain a Blob a little longer.
    if (S.assets?.[id] || soundSources.has(id) ||
        steps.some(h => h.includes(JSON.stringify(id)))) kept.add(id);
  }
  return kept;
}
function tidyVideoCaches() {
  if (typeof Guides !== 'undefined' && Guides.inDemo) return;
  const versions = typeof HistoryPanel !== 'undefined' ? HistoryPanel.versions().map(v => v.snap) : [];
  const kept = retainedVideoIds([...hist, ...versions]);
  for (const id of new Set([...Object.keys(VBLOB), ...Object.keys(VLOAD)])) if (!kept.has(id)) dropVideoCache(id);
}
function loadVideoSource(id, src) {
  dropVideoCache(id);
  const record = VLOAD[id] = { src };
  fetch(src).then(r => { if (!r.ok) throw new Error('Could not read embedded footage'); return r.blob(); }).then(b => {
    if (VLOAD[id] !== record) return;
    VBLOB[id] = b; VURL[id] = URL.createObjectURL(b); delete VLOAD[id]; assetSig = ''; refresh(true, false);
  }).catch(e => { if (VLOAD[id] === record) console.warn('Could not open embedded footage', id, e); });
}
// a Flash file: played and recorded (swf.js), then a video like any other; its length is known from the recording
async function swfAsset(f, quiet = false) {
  let r; try { r = await Swf.toVideo(f, status); } catch (e) { if (quiet) throw e; UI.alert('Could not open ' + f.name, e.message); return null; }
  const id = await addVideoAsset(r.file); if (!id) return null;
  const a = S.assets[id]; if (!Number.isFinite(a.dur) || !a.dur) a.dur = r.dur; a.name = f.name;
  return { id, ...r };
}
// Opening a Flash file starts a project the size of its stage and the length of its recording, the recording filling it
async function openSwf(f, quiet = false) {
  status(`Opening ${f.name}…`);
  const keep = S; S = { ...S, assets: { ...S.assets } };
  let got; try { got = await swfAsset(f, quiet); } catch (e) { S = keep; throw e; } if (!got) { S = keep; return; }
  const a = S.assets[got.id];
  clearProjectVideos(got.id);
  S = { w: got.w, h: got.h, bg: '#000000', dur: Math.min(600, Math.ceil(a.dur * FPS) / FPS), layers: [], assets: { [got.id]: a }, sounds: {}, audioTracks: [] };
  selClip = null; projectName = f.name.replace(/\.swf$/i, ''); fileHandle = null; sel = null; selKey = null; selKeys = []; time = 0;
  const L = makeLayer('video', { asset: got.id, x: got.w / 2, y: got.h / 2, w: got.w, h: got.h, radius: 0, strokeWidth: 0 }, projectName);
  L.in = 0; L.out = S.dur;
  refresh(true, false); resetHistory(); if (typeof HistoryPanel !== 'undefined') HistoryPanel.unpack(null); setDirty(true); status(`Opened ${f.name}: ${got.w}×${got.h}, ${fmtTime(a.dur)}`);
  clearSpecialImageCaches();
}
// Some valid WebM recordings (including MediaRecorder and streamed renders) have no duration
// in their header. Seeking to the end lets the browser discover it without converting the source.
function videoMetadata(v, url) {
  return new Promise(resolve => {
    let endProbe = false, timer;
    const finish = (metadata = null) => {
      clearTimeout(timer);
      v.removeEventListener('loadedmetadata', ready);
      v.removeEventListener('durationchange', ready);
      v.removeEventListener('seeked', ready);
      v.removeEventListener('error', fail);
      resolve(metadata);
    };
    const fail = () => finish();
    const ready = () => {
      if (v.readyState < 1 || !v.videoWidth || !v.videoHeight) return;
      if (Number.isFinite(v.duration) && v.duration > 0)
        return finish({ w: v.videoWidth, h: v.videoHeight, dur: v.duration });
      if (endProbe) return;
      endProbe = true; clearTimeout(timer); timer = setTimeout(fail, 5000);
      try { v.currentTime = 1e10; } catch { fail(); }
    };
    timer = setTimeout(fail, 15000);
    v.addEventListener('loadedmetadata', ready);
    v.addEventListener('durationchange', ready);
    v.addEventListener('seeked', ready);
    v.addEventListener('error', fail);
    v.src = url;
  });
}
async function addVideoAsset(f) {
  if (f.size > 500e6) { status(`${f.name} is over 500 MB`); return null; }
  const project = S, url = URL.createObjectURL(f), v = document.createElement('video');
  v.muted = true; v.preload = 'metadata';
  const meta = await videoMetadata(v, url);
  v.removeAttribute('src'); v.load();
  // An import started on a different project must never attach media to the new one.
  if (S !== project) { URL.revokeObjectURL(url); return null; }
  if (!meta) {
    URL.revokeObjectURL(url);
    // Unplayable or unbounded footage: try a full-size copy with known timing.
    if (typeof Proxies !== 'undefined' && !f._copy) {
      status(`Could not read ${f.name}'s footage or duration: making a playable copy…`);
      try {
        const c = await Proxies.playable(f);
        if (S !== project) return null;
        c._copy = true; const id = await addVideoAsset(c);
        if (id && S === project) { S.assets[id].name = f.name; S.assets[id].converted = true; status(`Made a playable copy of ${f.name}`); }
        return S === project ? id : null;
      } catch (e) { if (S === project) status(`Could not read ${f.name}'s footage or duration, and ${e.message}`); return null; }
    }
    status(`Could not read ${f.name}'s footage or duration (try MP4/H.264 or WebM)`); return null;
  }
  const id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  VBLOB[id] = f; VURL[id] = url;
  S.assets[id] = { kind: 'video', name: f.name, ...meta };
  return id;
}
// How far into its source a video layer has played by t: its speed, summed from its start (a ramp is keyframed
// speed), at 120 steps a second, and kept until the speed or the layer's start changes.
const SPEEDTAB = new Map();
function played(L, t) {
  const e = Math.max(0, Math.min(t, lout(L)) - lin(L));
  if (!L.keys.speed?.length) return e * Math.max(0, L.p.speed ?? 100) / 100;
  const sig = JSON.stringify([L.keys.speed, lin(L), lout(L)]), step = 1 / 120;
  let tab = SPEEDTAB.get(L.id);
  if (!tab || tab.sig !== sig) {
    const n = Math.ceil((lout(L) - lin(L)) / step) + 1, cum = new Float64Array(n + 1);
    for (let i = 1; i <= n; i++) cum[i] = cum[i - 1] + Math.max(0, val(L, 'speed', lin(L) + (i - .5) * step)) / 100 * step;
    tab = { sig, cum }; SPEEDTAB.set(L.id, tab);
  }
  const at = e / step, i = Math.min(tab.cum.length - 2, Math.floor(at));
  return tab.cum[i] + (tab.cum[i + 1] - tab.cum[i]) * (at - i);
}
// the moment of its source a video layer shows at t: forwards from Source in, or backwards from where it would end
function srcTime(L, t) {
  const v = L.p.vin || 0, e = played(L, t);
  return L.p.reverse ? v + played(L, lout(L)) - e : v + e;
}
// a millisecond past the moment: a clip's frame times are often rounded up to the millisecond (WebM keeps them so),
// and a seek to just before a frame's time shows the frame before it
const clipT = (L, t) => Math.max(0, Math.min((S.assets[L.p.asset]?.dur || 0) - .04, srcTime(L, kidT(L, t)) + .001));
// a video layer's own sound at t: its volume (keyframed or not) and its fades in and out
function clipVolume(L, t) {
  const o = state(L, t), u = kidT(L, t), into = u - lin(L), left = lout(L) - u;
  const fi = o.afadeIn > 0 ? Math.min(1, Math.max(0, into / o.afadeIn)) : 1, fo = o.afadeOut > 0 ? Math.min(1, Math.max(0, left / o.afadeOut)) : 1;
  return Math.max(0, (o.vol ?? 100) / 100) * fi * fo;
}
function videoEl(L) {
  // while editing, a clip with a light copy (proxy.js) plays that; exports always use the footage itself
  const light = !exporting && !fullFrames && !activeMovieExport?.preparing && typeof Proxies !== 'undefined' ? Proxies.url(L.p.asset) : null, url = light || VURL[L.p.asset]; if (!url) return null;
  const base = (typeof Nest !== 'undefined' && Nest.videoKey?.(L)) || L.id;
  const key = light ? base + ':p' : base, other = VEL[light ? base : base + ':p'];
  if (other && !other.paused) { other.pause(); other.muted = true; }
  let v = VEL[key];
  if (!v || v._url !== url) {
    if (v) disposeVideoElement(v);
    v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v._url = url; v.src = url;
    v.addEventListener('seeked', () => { if (!playing && !activeMovieExport?.preparing) render(); }); v.addEventListener('loadeddata', () => { if (!activeMovieExport?.preparing) render(); });
    VEL[key] = v;
  }
  return v;
}
// while paused, keep each video parked on the right frame (a seek re-renders when it lands)
function videoFrame(L, t) {
  // slowed down with Slow motion: the frame made between the clip's own two, once it is ready
  const sc = typeof Tween !== 'undefined' ? Tween.cut(L, t) : null; if (sc) return sc;
  const tw = typeof Tween !== 'undefined' ? Tween.frame(L, t) : null; if (tw) return tw;
  // cleaned of grain by its neighbouring frames (timenr.js), once it is ready
  const nr = typeof TimeNR !== 'undefined' ? TimeNR.frame(L, t) : null; if (nr) return nr;
  const v = videoEl(L); if (!v) return null;
  if (!playing && !exporting && !activeMovieExport?.preparing) { const ct = clipT(L, t); if (Math.abs(v.currentTime - ct) > .02 && !v.seeking) v.currentTime = ct; }
  return v;
}
// One preview clock for direct and nested footage. Nested decoders must stay
// silent because the placed sequence's separately rendered audio mix plays.
function syncVideoPlayback(L, v, t, silent = false, parentRate = 1) {
  const ct = clipT(L, t), o = state(L, t), gr = (L.parent != null ? groupRate(groupOf(L), t) : 1) * parentRate, sp = Math.max(0, o.speed ?? 100) / 100 * Math.abs(gr);
  // Browsers cannot play reverse, frozen, or out-of-range rates. Step the
  // same source-time mapping used by exports, silent, as on the direct timeline.
  if (L.p.reverse || gr < 0 || sp < .0625 || sp > 16) {
    if (!v.paused) v.pause(); v.muted = true;
    if (Math.abs(v.currentTime - ct) > .03 && !v.seeking) v.currentTime = ct;
    return;
  }
  v.preservesPitch = !!L.p.keepPitch; v.playbackRate = sp;
  if (silent) v.muted = true;
  else {
    const vv = Math.min(1, clipVolume(L, t));
    v.muted = !!o.mute || hushAll || (soundSolo() && !L.solo); if (!(typeof AudioFX !== 'undefined' && AudioFX.bind(v, 'v:' + L.id, L.afx, vv, Math.max(-100, Math.min(100, +o.apan || 0)) / 100))) v.volume = vv;
  }
  if (v.paused) { v.currentTime = ct; v.play().catch(() => {}); }
  else if (Math.abs(v.currentTime - ct) > .25) v.currentTime = ct;
}
function syncVideos() {
  const next = new Map();
  for (const L of S.layers) {
    if (L.type !== 'video') continue; const v = videoEl(L); if (!v) continue;
    next.set(v, { id: L.id, asset: L.p.asset });
    const on = playing && visibleAt(L, time);
    if (!on) { if (!v.paused) v.pause(); v.muted = true; continue; }
    syncVideoPlayback(L, v, time);
  }
  for (const [v, ref] of directVideoOwners) if (!next.has(v)) retireDirectVideo(v, ref);
  directVideoOwners.clear();
  for (const [v, ref] of next) directVideoOwners.set(v, ref);
}
let exporting = false;
// from a frame's seek until the frame has been drawn (every export draws right after its seek), footage is read at
// full size, not from its light copy; FULLGEN keeps an earlier frame's end from cutting a later frame's seek short
let fullFrames = false, FULLGEN = 0;
async function seekVideos(t, owner = null) {
  if (activeMovieExport && activeMovieExport !== owner) throw new Error('A movie export is using this renderer. Wait for it to finish.');
  const check = () => { if (owner) checkMovieExport(owner); };
  check();
  exporting = true; const gen = ++FULLGEN; fullFrames = true;
  try {
  await R3D.ready(); check();
  await World.prepareFrame?.(t); check();
  await Promise.all(S.layers.filter(L => L.type === 'video' && visibleAt(L, t)).map(L => new Promise(res => {
    const v = videoEl(L); if (!v) return res(); v.pause();
    const ct = clipT(L, t); if (Math.abs(v.currentTime - ct) < .001 && v.readyState >= 2) return res();
    if (v.readyState < 1) {   // a clip's element that has only just been made: seek once it knows its length
      const go = () => { v.removeEventListener('loadedmetadata', go); clearTimeout(wait); v.addEventListener('seeked', done); v.currentTime = ct; },
        done = () => { v.removeEventListener('seeked', done); clearTimeout(to); res(); }, wait = setTimeout(go, 5000), to = setTimeout(done, 8000);
      return v.addEventListener('loadedmetadata', go);
    }
    const done = () => { v.removeEventListener('seeked', done); clearTimeout(to); res(); }, to = setTimeout(done, 3000);
    v.addEventListener('seeked', done); v.currentTime = ct;
  })));
  check();
  // the clips in pages placed in this one, on their own frames for this moment
  if (typeof Nest !== 'undefined') await Nest.seek(t); check();
  // slowed clips with Slow motion: the frames between their own are made before this one is filmed
  if (typeof Tween !== 'undefined') await Tween.prepare(t); check();
  // clips cleaned of grain over time: each frame is cleaned before it is filmed
  if (typeof TimeNR !== 'undefined') await TimeNR.prepare(t); check();
  // people cut out of a picture or a video: each frame's cut-out is in before it is filmed
  await Cutout.ready(S.layers.filter(L => (L.type === 'video' || L.type === 'image') && L.p.cutout && visibleAt(L, t))
    .map(L => {
      if (L.type === 'video') return [L, videoFrame(L, t)];
      const id = typeof Cels !== 'undefined' ? Cels.assetAt(L, t) : L.p.asset;
      return [id === L.p.asset ? L : { ...L, p:{ ...L.p, asset:id } }, imageFor(id)];
    })); check();
  } finally { if (FULLGEN === gen) { exporting = false; setTimeout(() => { if (FULLGEN === gen) fullFrames = false; }, 0); } }
}
async function addAssets(files) {
  S.assets ||= {}; const ids = [], project = S;
  try { files = await ModelImport.prepare(files); }
  catch (e) { if (S === project) { status(e.message); UI.alert('Could not import model', e.message); } return ids; }
  if (S !== project) return ids;
  // files a module brings in together as one (window.ASSET_GROUPERS: async files gives { ids, rest }), such as a
  // render's numbered frames as one clip; the rest come in one by one
  for (const G of window.ASSET_GROUPERS || []) {
    const r = await G(files); if (S !== project) return [];
    ids.push(...r.ids); files = r.rest;
  }
  for (const f of files) {
    if (S !== project) return [];
    if (f.type.startsWith('audio/')) {
      if (f.size > 40e6) status(`${f.name} is over 40 MB`);
      else { const pg = S.page, src = await readURL(f); if (S !== project || S.page !== pg) return []; await addSound(f.name, src); }
      continue;
    }
    if (Swf.isSwf(f)) { const got = await swfAsset(f); if (got) ids.push(got.id); continue; }
    if (isVideoFile(f)) { const id = await addVideoAsset(f); if (id) ids.push(id); continue; }
    if (R3D.modelFormat(f.name)) { const id = await addModelAsset(f); if (id) ids.push(id); continue; }
    // a camera's raw file (raw.js): developed from the sensor data, or the picture the camera stored in it
    if (typeof Raw !== 'undefined' && Raw.is(f)) { const id = await Raw.add(f); if (id) ids.push(id); continue; }
    // a picture kind a module reads itself (window.ASSET_READERS: { is(file), add(file) gives the asset id, note(id) })
    const reader = (window.ASSET_READERS || []).find(R => R.is(f)); if (reader) { const id = await reader.add(f); if (id) ids.push(id); continue; }
    if (!f.type.startsWith('image/')) { status(`${f.name} is not an image, video or audio file`); continue; }
    if (f.size > 15e6) { status(`${f.name} is over 15 MB`); continue; }
    const src = await readURL(f);
    if (S !== project) return [];
    const im = new Image(); im.src = src;
    try { await im.decode(); } catch { if (S !== project) return []; status(`Could not read ${f.name}`); continue; }
    if (S !== project) return [];
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[id] = { name: f.name, src, w: im.naturalWidth || 512, h: im.naturalHeight || 512 };
    im._src = src; IMG[id] = im; ids.push(id);
  }
  if (S !== project) return [];
  if (ids.length) { refresh(); const note = ids.length === 1 ? (typeof Raw !== 'undefined' && Raw.note(ids[0])) || (window.ASSET_READERS || []).map(R => R.note?.(ids[0])).find(Boolean) || null : null;
    status(note || (ids.length === 1 ? `Imported ${S.assets[ids[0]].name}` : `Imported ${ids.length} files`)); }
  return ids;
}
// a 3D model: the file, kept in the project like an image, read by the 3D view when a layer needs it
async function addModelAsset(f) {
  const format = R3D.modelFormat(f.name);
  if (f.size > 150e6) { status(`${f.name} is over 150 MB`); return null; }
  if (format === 'gltf' && !ModelImport.prepared(f)) {
    try { [f] = await ModelImport.prepare([f]); }
    catch (e) { status(e.message); return null; }
  }
  const project = S, src = await readURL(new File([f], f.name, {type:R3D.MODEL_TYPES[format]}));
  if (S !== project) return null;
  const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  S.assets[id] = { kind: 'model', format, name: f.name, src, w: 512, h: 512 };
  R3D.model(id);
  return id;
}
function addModelLayer(id, x = S.w / 2, y = S.h / 2) {
  const a = S.assets[id], side = Math.round(Math.min(S.w, S.h) * .55);
  const L = makeLayer('model', { asset: id, x: Math.round(x), y: Math.round(y), w: side, h: side, rotY: 25, rotX: -10 }, a.name.replace(/\.[^.]+$/, ''));
  sel = L.id; freshLayer = L.id; refresh();
}
// a solid shape, turned a little so it reads as 3D from the start
function add3d(shape = 'cube', x = S.w / 2, y = S.h / 2) {
  const side = Math.round(Math.min(S.w, S.h) * .32), text = shape === 'text';
  const L = makeLayer('shape3d', { shape, x: Math.round(x), y: Math.round(y), w: text ? side * 2.4 : side, h: side, d: text ? Math.round(side * .3) : side,
    rotX: text ? -12 : -22, rotY: text ? 18 : 32, text: text ? 'Riptide' : 'Hello' }, R3D.SHAPES.find(s => s[0] === shape)[1] + ' ' + uid);
  if (text) R3D.loadFont();
  sel = L.id; freshLayer = L.id; refresh(); status(`Added ${L.name}: turn it with Rotate X and Y, or add a camera to move around it`);
}
// a 3D layer as a .glb file, as it is at the playhead
async function exportModelFile(L) {
  status(`Exporting ${L.name} as a 3D model…`);
  try {
    const blob = await R3D.exportModel(L, time);
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${(L.name || 'model').replace(/[\\/:*?"<>|]+/g, '-')}.glb` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    status(`Saved ${a.download} (${Math.max(1, Math.round(blob.size / 1024))} KB)`);
  } catch (e) { status(`Could not export ${L.name}: ${e.message || e}`); }
}
function addCamera(quiet = false) {
  if (!quiet && S.layers.some(L => L.type === 'camera')) status(S.defaultCam ? 'There is a default camera already: it films unless a shorter camera clip cuts in' : 'There is a camera already: the top one films, unless you make one the default');
  const n = S.layers.filter(M => M.type === 'camera').length, L = makeLayer('camera', {}, n ? `Camera ${n + 1}` : 'Camera'); L.p.x = S.w / 2; L.p.y = S.h / 2;
  if (quiet) return L;
  if (!S.layers.some(M => R3D.is3d(M) || M.type === 'world')) status('Camera added. It films 3D layers: turn a layer to 3D, or add a 3D shape');
  sel = L.id; freshLayer = L.id; refresh();
  return L;
}
function addImageLayer(id, x = S.w / 2, y = S.h / 2) {
  if (S.assets[id]?.kind === 'model') {
    if (S.mode === 'model' && typeof Modeler !== 'undefined' && Modeler.on && SceneEd.layer) return Library.placeModel(id, SceneEd.layer);
    return addModelLayer(id, x, y);
  }
  const a = S.assets[id], vid = a.kind === 'video', k = Math.min(1, (Math.min(S.w, S.h) * (vid ? 1 : .6)) / Math.max(a.w, a.h));
  if (vid && a.dur > S.dur + .05) { S.dur = Math.min(600, Math.ceil(a.dur * FPS) / FPS); status(`Timeline extended to ${fmtTime(S.dur)} to fit ${a.name}`); }
  const L = makeLayer(vid ? 'video' : 'image', { asset: id, x: Math.round(x), y: Math.round(y), w: Math.round(a.w * k), h: Math.round(a.h * k), radius: 0, strokeWidth: 0 },
    a.name.replace(/\.[^.]+$/, ''));
  if (vid) { L.in = frame(Math.min(time, Math.max(0, S.dur - a.dur))); L.out = Math.min(S.dur, L.in + a.dur); }
  sel = L.id; freshLayer = L.id; refresh();
}
// A library belongs to the whole document, not just the open sequence.
const mediaPages = () => (typeof Pages !== 'undefined' ? Pages.list().map(p => p.data || S) : [S]);
const pageClips = d => (d.audioTracks || []).flatMap(T => T.clips || []);
const mediaPageCount = n => `${n} ${(S.mode || 'video') === 'video' ? (n === 1 ? 'sequence' : 'sequences') : (n === 1 ? 'page' : 'pages')}`;
let assetSig = '';
function renderAssets() {
  // 3D worlds' skies and materials live in their scene's library, not here
  const ids = Object.keys(S.assets || {}).filter(id => !['hdri', 'material', 'painted'].includes(S.assets[id].kind)), sids = Object.keys(S.sounds || {}).filter(k => SND[k]), usedS = new Set(mediaPages().flatMap(d => pageClips(d).map(c => c.sound))), usedLayers = mediaPages().flatMap(d => d.layers || []);
  const sig = ids.join() + '|' + usedLayers.flatMap(l=>[l.p?.asset,l.p?.land?.surface]).filter(Boolean).join() + '|' + sids.join() + '|' + [...usedS].join();
  if (sig === assetSig) return; assetSig = sig;
  $('#assetCount').textContent = ids.length + sids.length || '';
  const au = sids.map(k => { const s = S.sounds[k]; return `<div class="asset audio" data-sound="${k}" title="${esc(s.name)} · ${s.dur.toFixed(1)}s audio\nClick to add it at the playhead on a new track">${ICON.audio}<span>${esc(s.name)}</span>${usedS.has(k) ? '<i class="used"></i>' : ''}
      <button class="ib" data-rm-sound="${k}" title="Remove this audio and its clips">${ICON.trash}</button></div>`; }).join('');
  $('#assetGrid').innerHTML = (ids.length || sids.length) ? au + ids.map(id => { const a = S.assets[id], used = usedLayers.some(l=>l.p?.asset===id||S.assets[l.p?.asset]?.base===id||l.p?.land?.surface===id);
    return `<div class="asset ${a.kind === 'video' ? 'video' : ''}" data-asset="${id}" title="${esc(a.name)} · ${a.kind === 'model' ? '3D model' : `${a.w}×${a.h}`}${a.dur ? ' · ' + fmtTime(a.dur) : ''}\nClick to add, or drag into the viewer">
      ${a.kind === 'video' ? `<video src="${VURL[id] || ''}#t=0.1" muted preload="metadata" playsinline></video><em class="dur">${fmtTime(a.dur)}</em>` : a.kind === 'model' ? `<span class="modelthumb">${ICON.model}</span>` : `<img src="${a.src}" alt="" draggable="false">`}<span>${esc(a.name)}</span>${used ? '<i class="used"></i>' : ''}
      ${a.kind === 'video' ? `<button class="ib srcopen" data-srcview="${id}" title="Open in the viewer: mark in and out, then insert or overwrite at the playhead">${ICON.expand}</button>` : ''}<button class="ib" data-rm="${id}" title="Remove asset">${ICON.trash}</button></div>`; }).join('')
    : `<button class="assetdrop" id="assetEmpty">${ICON.upload}<b>Import media</b><span>Images, video or audio. You can also drop or paste files.</span></button>`;
}
const assetInput = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*,video/*,audio/*,.mxf,.mts,.m2ts,.mkv,.avi,.dv,.mpg,.mpeg,.vob,.wmv,.flv,.3gp,.mod,.tod,.glb,.gltf,.obj,.fbx,.stl,.bin,.swf,.psd,.otio,.edl,.dng,.cr2,.cr3,.nef,.nrw,.arw,.raf,.orf,.rw2,.pef,.srw,.3fr,.iiq,.erf,.x3f', multiple: true });
// the file picker, taking every kind a module opens itself too (window.FILE_OPENERS, each with its accept: '.ext')
function pickMedia() { const more = [...(window.FILE_OPENERS || []), ...(window.ASSET_READERS || [])].map(O => O.accept).filter(a => a && !assetInput.accept.split(',').includes(a)); if (more.length) assetInput.accept += ',' + more.join(','); assetInput.click(); }
const modelInput = Object.assign(document.createElement('input'), { type: 'file', accept: ModelImport.ACCEPT, multiple: true });
modelInput.onchange = async () => {
  const fs = [...modelInput.files], project = S, mode = S.mode; modelInput.value = '';
  if (!fs.some(f => R3D.modelFormat(f.name))) return status('Choose a 3D model (.glb, .gltf, .fbx, .obj or .stl)');
  try {
    const models = (await ModelImport.prepare(fs)).filter(f => R3D.modelFormat(f.name));
    if (S !== project || S.mode !== mode) return status('The workspace changed before import');
    const ids = await addAssets(models);
    if (S !== project || S.mode !== mode) return status('Models imported into the library; open their workspace to place them');
    ids.forEach(id => addImageLayer(id));
  } catch (e) { status(e.message); UI.alert('Could not import model', e.message); }
};
assetInput.onchange = async () => { const fs = [...assetInput.files]; assetInput.value = ''; const opener = (window.FILE_OPENERS || []).find(O => fs.some(O.takes)); if (opener) return opener.open(fs); if (typeof LottieIn !== 'undefined' && fs.length === 1 && await LottieIn.isLottieFile(fs[0])) return LottieIn.open(fs[0], time).catch(err => UI.alert('Could not bring in ' + fs[0].name, err.message)); if (typeof Exchange !== 'undefined' && fs.some(Exchange.takes)) return Exchange.open(fs); await addAssets(fs); };
$('#assetUpload').onclick = () => pickMedia();
$('#assetGrid').addEventListener('click', async e => {
  if (e.target.closest('#assetEmpty')) return pickMedia();
  const sv = e.target.closest('[data-srcview]')?.dataset.srcview;
  if (sv && typeof Source !== 'undefined') return Source.open(sv);
  const rm = e.target.closest('[data-rm]')?.dataset.rm;
  const rs = e.target.closest('[data-rm-sound]')?.dataset.rmSound;
  if (rs) {
    const owner = S, sound = S.sounds[rs], revision = contentRevision, pages = mediaPages();
    if (!sound) return;
    const using = pages.filter(d => pageClips(d).some(c => c.sound === rs));
    const n = using.reduce((sum, d) => sum + pageClips(d).filter(c => c.sound === rs).length, 0);
    if (using.some(d => d !== owner) && !await UI.dialog({ title: 'Remove this audio?', body: `${n} audio clip${n === 1 ? '' : 's'} in ${mediaPageCount(using.length)} will also be removed.`, ok: 'Remove' })) return;
    if (S !== owner || S.sounds[rs] !== sound || contentRevision !== revision) return status('The project changed. Remove the audio again to confirm.');
    for (const d of pages) for (const T of d.audioTracks || []) T.clips = T.clips.filter(c => c.sound !== rs);
    delete S.sounds[rs];
    if (!findClip(selClip)[1]) selClip = null; syncAudio(); refresh(); return status('Audio removed');
  }
  const snd = e.target.closest('[data-sound]')?.dataset.sound;
  if (snd && S.sounds[snd]) return addClip(snd, time);
  if (rm) {
    const owner = S, asset = S.assets[rm], revision = contentRevision, pages = mediaPages();
    if (!asset) return;
    // A painted copy of the file goes with it, across the entire shared library.
    const removed = new Set([rm, ...Object.entries(S.assets).filter(([, P]) => P.base === rm).map(([id]) => id)]);
    const uses = l => removed.has(l.p?.asset), hit = v => v === rm || v === 'lib:' + rm;
    const usesLook = list => (Array.isArray(list) ? list : []).some(P => P && typeof P === 'object' && (Object.values(P).some(v => typeof v === 'string' && hit(v)) || usesLook(P.children)));
    const look = l => usesLook(l.p?.objects) || ['hdri','floorFinish'].some(k=>hit(l.p?.[k])) || hit(l.p?.land?.surface);
    const usage = pages.map(d => ({d, layers:(d.layers || []).filter(uses), looks:(d.layers || []).filter(l => !uses(l) && look(l))}));
    const n = usage.reduce((sum, u) => sum + u.layers.length, 0), looks = usage.reduce((sum, u) => sum + u.looks.length, 0);
    const count = usage.filter(u => u.layers.length || u.looks.length).length;
    const body = [n ? `${n} layer${n === 1 ? '' : 's'} in ${mediaPageCount(usage.filter(u => u.layers.length).length)} will be deleted too.` : '', looks ? `${looks} other layer${looks === 1 ? '' : 's'} in ${mediaPageCount(usage.filter(u => u.looks.length).length)} will keep their own look without this asset.` : ''].filter(Boolean).join(' ');
    if (count && !await UI.dialog({ title: 'Remove this asset?', body, ok: 'Remove' })) return;
    if (S !== owner || S.assets[rm] !== asset || contentRevision !== revision) return status('The project changed. Remove the asset again to confirm.');
    // Preserve independent split-off audio, and drop only its now-missing picture link.
    const unhook = list => { for (const P of Array.isArray(list) ? list : []) { if (!P || typeof P !== 'object') continue;
      for (const k of Object.keys(P)) if (typeof P[k] === 'string' && hit(P[k])) delete P[k]; unhook(P.children); } };
    for (const {d, layers, looks: dressed} of usage) {
      const lost = new Set(layers.map(l => l.id));
      for (const l of dressed) { unhook(l.p?.objects); for(const k of ['hdri','floorFinish'])if(hit(l.p?.[k]))l.p[k]='';if(hit(l.p?.land?.surface)){l.p.land={...l.p.land,surface:'',v:(l.p.land.v||0)+1};} }
      if (lost.size) {
        for (const c of pageClips(d)) if (lost.has(c.link?.layer)) delete c.link;
        d.layers = d.layers.filter(l => !lost.has(l.id));
      }
    }
    if(typeof World!=='undefined'){World.version++;for(const id of removed)World.releaseShapedSurface?.(id);}
    for (const id of removed) { if (typeof Cutout !== 'undefined') Cutout.releaseAsset?.(id); delete S.assets[id]; delete IMG[id]; }
    // A removed clip's original media is still needed by Undo and named
    // versions. Stop its decoder now; the bounded history owns the Blob.
    if (VURL[rm]) releaseVideoElements(VURL[rm]);
    if(typeof Tween!=='undefined')Tween.releaseAsset?.(rm);if(typeof TimeNR!=='undefined')TimeNR.releaseAsset?.(rm);
    if (!cur()) sel = null; refresh(); return;
  }
});
// drag a thumbnail onto the canvas (or click it) to place the image
$('#assetGrid').addEventListener('pointerdown', e => {
  const t = e.target.closest('.asset'); if (!t || !t.dataset.asset || e.target.closest('[data-rm], [data-srcview]') || e.button) return;
  const id = t.dataset.asset, x0 = e.clientX, y0 = e.clientY; let ghost = null;
  const mv = ev => {
    if (!ghost) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      const A = S.assets[id];
      ghost = document.createElement(A.kind === 'video' ? 'video' : A.kind === 'model' ? 'div' : 'img'); ghost.className = 'assetghost';
      if (A.kind === 'model') ghost.innerHTML = ICON.model; else ghost.src = A.kind === 'video' ? VURL[id] + '#t=0.1' : A.src; ghost.muted = true; document.body.appendChild(ghost);
      document.body.classList.add('dragging-anim'); }
    ghost.style.transform = `translate(${ev.clientX - 36}px,${ev.clientY - 36}px)`;
    ghost.classList.toggle('ok', document.elementFromPoint(ev.clientX, ev.clientY) === cv);
  };
  const up = ev => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); document.body.classList.remove('dragging-anim');
    if (!ghost) return addImageLayer(id);
    const onCanvas = document.elementFromPoint(ev.clientX, ev.clientY) === cv; ghost.remove();
    if (onCanvas) { const [px, py] = toCanvas(ev); addImageLayer(id, px, py); }
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});

// ---------- image editing ----------
const LOOK0 = { bright: 100, contrast: 100, sat: 100, hue: 0, gray: 0, sepia: 0, invert: 0 };
const LOOKS = {
  Original: {}, Vivid: { contrast: 112, sat: 140 }, Warm: { sepia: 22, sat: 115, bright: 104 }, Cool: { hue: 190, sat: 80, sepia: 12, contrast: 104 },
  Faded: { contrast: 82, sat: 75, bright: 108 }, Vintage: { sepia: 45, contrast: 90, sat: 85, bright: 103 },
  Noir: { gray: 100, contrast: 135, bright: 95 }, Mono: { gray: 100 }, Punch: { contrast: 130, sat: 125, bright: 98 }, Negative: { invert: 100 },
  'Hard B&W': { gray: 100, contrast: 175, bright: 92 }, 'Night drive': { sat: 55, contrast: 145, bright: 88, sepia: 18, hue: -12 },
};
// A vertical short made from a wide clip, picture or 3D world: the frame 1080 x 1920, black behind, the layer
// across the middle at its own shape, and a caption in two lines above it (as the vertical "what if" shorts do).
// Its blurred fill (in the same section) fills the black with the clip itself instead.
function makeShort(L) {
  const W = 1080, H = 1920;
  if (S.w !== W || S.h !== H) resizeComp(W, H, 'fit');
  const ar = L.type === 'world' ? 16 / 9 : Math.max(.5, Math.abs((L.p.w || 16) / (L.p.h || 9))), h = Math.round(W / ar);
  Object.assign(L.p, { x: W / 2, y: H / 2, w: W, h, rotation: 0, scale: 1, sx: 1, sy: 1 });
  for (const k of ['x', 'y', 'w', 'h', 'rotation', 'scale', 'sx', 'sy']) delete L.keys[k];
  if (!S.layers.some(l => l.p.short === 'back')) {
    const back = makeLayer('rect', { x: W / 2, y: H / 2, w: W, h: H, radius: 0, fill: '#000000', short: 'back' }, 'Black behind');
    S.layers.splice(S.layers.indexOf(back), 1); S.layers.unshift(back);
  }
  const top = H / 2 - h / 2;
  if (!S.layers.some(l => l.p.short === 'caption'))
    makeLayer('text', { x: W / 2, y: Math.max(140, top - 110), text: 'Your caption\nin two lines', size: 46, weight: 600, font: 'Inter', fill: '#ffffff', lineh: 120, short: 'caption' }, 'Caption');
  sel = S.layers.find(l => l.p.short === 'caption')?.id ?? L.id;
  refresh(); status('A vertical short: write your caption, and turn on Blurred fill for the clip behind instead of black');
}
function fitCanvasToImage(L) {
  const a = S.assets[L.p.asset]; if (!a) return;
  // a cropped picture fits the canvas to its crop
  const [, , cw, ch] = Photo.cropOf(L.p), W = Math.max(1, Math.round(a.w * cw)), H = Math.max(1, Math.round(a.h * ch));
  S.w = W; S.h = H; Object.assign(L.p, { x: W / 2, y: H / 2, w: W, h: H, rotation: 0, scale: 1 });
  for (const k of ['x', 'y', 'w', 'h', 'rotation', 'scale']) delete L.keys[k];
  refresh(); status(`Canvas is now ${W}×${H}`);
}
// The Mode menu at the top: Video (the timeline), Image (one picture: no timeline, export as a still) and Model (a
// workshop for making 3D things: see modeler.js). A project remembers the mode it was saved in.
const MODES = { video: ['Video', 'Animate and edit on a timeline', 'alt+1'], image: ['Image', 'One picture: photos, posters, thumbnails', 'alt+2'],
  model: ['Model', 'Make 3D things on a grid, to print or to film', 'alt+3'] };
function setMode(m) {
  m = MODES[m] ? m : 'video';
  const was = document.body.classList.contains('mode-model');
  if ((S.mode || 'video') !== m) { const a = $('#app'); a.classList.remove('modeswap'); void a.offsetWidth; a.classList.add('modeswap'); setTimeout(() => a.classList.remove('modeswap'), 380); }
  S.mode = m === 'video' ? undefined : m;
  document.body.classList.toggle('mode-image', m === 'image');
  document.body.classList.toggle('mode-model', m === 'model');
  const b = $('#mode'); if (b) { b.querySelector('b').textContent = MODES[m][0]; b.dataset.mode = m; }
  if (m !== 'video' && playing) togglePlay();
  if (m === 'image' && tab === 'anim') tab = 'props';
  if (typeof Modeler !== 'undefined') { if (m === 'model') Modeler.enter(); else if (was) Modeler.leave(); }
  requestAnimationFrame(() => refresh(true, false));
}
$('#mode').addEventListener('click', () => {
  const n = UI.menu($('#mode'), Object.entries(MODES).map(([value, [t, d, k]]) => ({ value, label: `<b>${t}</b><small>${d}</small>`, hint: kbdHTML(k) })), S.mode || 'video', setMode);
  n.classList.add('modemenu');
});
// in image mode, importing the first image into an empty canvas opens it at full resolution
const _addImageLayer = addImageLayer;
addImageLayer = function (id, x, y) {
  const empty = !S.layers.length;
  _addImageLayer(id, x, y);
  if (S.mode === 'image' && empty) fitCanvasToImage(cur());
};

// ---------- resizable panels ----------
// A splitter is a handle you drag to set one size: the layers column's width (its right edge), the inspector's width (its left edge) and the layer list's
// height (the bar under it). Sizes are CSS custom properties, clamped, remembered, and reset with a double-click.
// While dragging, <html data-resizing="x|y"> shows the cursor everywhere and blocks text selection; nothing else on the
// page changes, so the layout cannot shift under the pointer. The size comes from the pointer's distance from where the
// drag started, never from re-measuring the layout mid-drag.
const panels = (() => {
  const KEY = 'riptide.panels', root = $('#app');
  const pref = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem('wobble.panels') || '{}');
  const save = () => localStorage.setItem(KEY, JSON.stringify(pref));
  const sizes = {
    lw: { el: () => root, prop: '--lw', min: 170, max: () => Math.min(560, innerWidth - $('#props').offsetWidth - 320), now: () => $('#layers').offsetWidth },
    rw: { el: () => root, prop: '--rw', min: 248, sign: -1, max: () => Math.min(520, innerWidth - $('#layers').offsetWidth - 360), now: () => $('#props').offsetWidth },
    lh: { el: () => $('#layerList'), prop: '--lh', min: 56, max: () => Math.max(56, $('#layers').clientHeight - 90), now: () => $('#layerList').offsetHeight },
  };
  const clamp = (k, v) => Math.round(Math.max(sizes[k].min, Math.min(sizes[k].max(), v)));
  function apply() {
    for (const [k, s] of Object.entries(sizes)) {
      if (pref[k] != null) s.el().style.setProperty(s.prop, clamp(k, pref[k]) + 'px'); else s.el().style.removeProperty(s.prop);
    }
  }
  function splitter(handle, key, axis) {
    handle.addEventListener('pointerdown', e => {
      if (e.button) return;
      e.preventDefault(); e.stopPropagation();
      const start = axis === 'x' ? e.clientX : e.clientY, from = sizes[key].now();
      let raf = 0, pos = start;
      const frameUpdate = () => { raf = 0; pref[key] = clamp(key, from + (pos - start) * (sizes[key].sign || 1)); apply(); };
      const move = ev => { pos = axis === 'x' ? ev.clientX : ev.clientY; raf ||= requestAnimationFrame(frameUpdate); };
      const end = () => {
        for (const [t, f] of evs) handle.removeEventListener(t, f);
        if (raf) cancelAnimationFrame(raf);
        if (pos !== start) frameUpdate();
        handle.classList.remove('on'); delete document.documentElement.dataset.resizing;
        save(); renderTracks(); render();
      };
      const evs = [['pointermove', move], ['pointerup', end], ['pointercancel', end], ['lostpointercapture', end]];
      try { handle.setPointerCapture(e.pointerId); } catch {}
      for (const [t, f] of evs) handle.addEventListener(t, f);
      handle.classList.add('on'); document.documentElement.dataset.resizing = axis;
    });
    handle.addEventListener('dblclick', () => { delete pref[key]; apply(); save(); renderTracks(); render(); status('Panel size reset'); });
  }
  splitter($('#rsLayers'), 'lw', 'x');
  splitter($('#rsList'), 'lh', 'y');
  splitter($('#rsProps'), 'rw', 'x');
  addEventListener('resize', apply);
  apply();
  return { apply };
})();

// ---------- intro ----------
// The splash logo draws its wave while a short loader fills, then flies into the header's logo spot.
(() => {
  // the server's own copy of the editor, drawing 3D worlds for it (static/remote.js), has no one to greet
  const quiet = new URLSearchParams(location.search).get('renderhost') === '1';
  const sp = $('#splash'), done = () => { document.body.classList.remove('booting'); sp?.remove(); if (!quiet) setTimeout(() => Tutorial.offer(), 600); };
  if (quiet) return done();
  // a reload: no splash (the start of the page shows the editor once its work is back)
  if (document.documentElement.classList.contains('warm')) { sp?.remove(); return; }
  if (!sp || matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  setTimeout(() => {
    const from = sp.querySelector('.slogo'), to = $('.brand .mark');
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    sp.classList.add('leaving'); document.body.classList.remove('booting'); to.style.visibility = 'hidden';
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2), s = b.width / a.width;
    const fly = from.animate([{ transform: 'none' }, { transform: `translate(${dx * .55}px,${dy * .45}px) scale(${(1 + s) / 2}) rotate(-8deg)`, offset: .55 },
      { transform: `translate(${dx}px,${dy}px) scale(${s})` }], { duration: 650, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' });
    fly.onfinish = () => { to.style.visibility = ''; done(); };
  }, 1750);
})();

// ---------- context menu ----------
// Right-click anything: layers (viewer, layer list, timeline), keyframes, the ruler, media and empty canvas.
// Items: { label, icon, kbd, act, sub, danger, disabled, check } | '-' | { head, icon } | { swatches, act }
const CTX = { root: null };
function ctxClose() { CTX.root?.querySelectorAll('.ctx').forEach(m => m.remove()); CTX.root?.remove(); CTX.root = null; }
function ctxBuild(items, x, y, parent) {
  const m = document.createElement('div'); m.className = 'ctx'; m.setAttribute('role', 'menu');
  for (const it of items) {
    if (it === '-') { m.insertAdjacentHTML('beforeend', '<div class="csep"></div>'); continue; }
    if (it.head) { m.insertAdjacentHTML('beforeend', `<div class="chead">${it.icon || ''}<span>${esc(it.head)}</span>${it.note ? `<em>${esc(it.note)}</em>` : ''}</div>`); continue; }
    if (it.swatches) {
      const row = document.createElement('div'); row.className = 'cswatches';
      it.swatches.forEach(c => { const b = document.createElement('button'); b.style.background = c; b.title = c; if (c === it.current) b.classList.add('on');
        b.onclick = () => { ctxClose(); it.act(c); }; row.appendChild(b); });
      m.appendChild(row); continue;
    }
    const b = document.createElement('button'); b.className = 'ci' + (it.danger ? ' danger' : '') + (it.sub ? ' hassub' : '');
    b.disabled = !!it.disabled; b.setAttribute('role', 'menuitem');
    b.innerHTML = `<span class="cic">${it.check ? ICON.check : it.icon || ''}</span><span class="cl">${esc(it.label)}</span>${it.kbd ? `<kbd>${it.kbd}</kbd>` : ''}${it.sub ? '<i class="carr"></i>' : ''}`;
    if (it.sub) {
      const openSub = () => {
        if (b._sub?.isConnected) return; m.querySelectorAll('.ci.open').forEach(o => { o.classList.remove('open'); o._sub?.remove(); });
        const r = b.getBoundingClientRect(); b.classList.add('open'); b._sub = ctxBuild(it.sub, r.right - 2, r.top - 5, b);
      };
      b.addEventListener('pointerenter', () => { clearTimeout(m._t); m._t = setTimeout(openSub, 90); });
      b.onclick = openSub; b._open = openSub;
    } else {
      b.addEventListener('pointerenter', () => { clearTimeout(m._t); m._t = setTimeout(() => m.querySelectorAll('.ci.open').forEach(o => { o.classList.remove('open'); o._sub?.remove(); }), 120); });
      b.onclick = () => { ctxClose(); it.act?.(); };
    }
    m.appendChild(b);
  }
  (CTX.root ||= Object.assign(document.createElement('div'), { className: 'ctxroot' })).appendChild(m);
  if (!CTX.root.isConnected) document.body.appendChild(CTX.root);
  const w = m.offsetWidth, h = m.offsetHeight;
  let px = x, py = y;
  if (px + w > innerWidth - 6) px = parent ? parent.getBoundingClientRect().left - w + 2 : innerWidth - w - 6;
  if (py + h > innerHeight - 6) py = Math.max(6, innerHeight - h - 6);
  m.style.left = Math.max(6, px) + 'px'; m.style.top = py + 'px';
  m.style.transformOrigin = `${px < x ? 'right' : 'left'} top`;
  return m;
}
function ctxOpen(e, items) { e.preventDefault(); e.stopPropagation(); UI.close?.(); ctxClose(); ctxBuild(items, e.clientX, e.clientY); }
addEventListener('pointerdown', e => { if (CTX.root && !e.target.closest('.ctx')) ctxClose(); }, true);
addEventListener('blur', ctxClose); addEventListener('resize', ctxClose);
addEventListener('wheel', e => { if (CTX.root && !e.target.closest('.ctx')) ctxClose(); }, { passive: true });
// keyboard: arrows move, right/left open/close submenus, Enter picks, Esc closes
addEventListener('keydown', e => {
  if (!CTX.root) return;
  const menus = [...CTX.root.querySelectorAll('.ctx')], m = menus.at(-1);
  const items = [...m.querySelectorAll('.ci:not(:disabled)')], i = items.indexOf(m.querySelector('.ci.kb'));
  const focus = n => { items.forEach(x => x.classList.remove('kb')); items[n]?.classList.add('kb'); };
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.key === 'Escape') ctxClose();
  else if (e.key === 'ArrowDown') focus((i + 1) % items.length);
  else if (e.key === 'ArrowUp') focus((i - 1 + items.length) % items.length);
  else if (e.key === 'ArrowRight' && items[i]?._open) { items[i]._open(); const s = CTX.root.querySelectorAll('.ctx'); s[s.length - 1].querySelector('.ci:not(:disabled)')?.classList.add('kb'); }
  else if (e.key === 'ArrowLeft' && menus.length > 1) { m.remove(); menus.at(-2).querySelector('.ci.open')?.classList.remove('open'); }
  else if (e.key === 'Enter' || e.key === ' ') items[i]?.click();
}, true);

const SWATCHES = ['#151515', '#ffffff', '#ff5a36', '#ffb020', '#2fbf71', '#4c8dff', '#8b5cf6', '#ec4899'];
function arrange(L, how) {
  const a = S.layers, i = a.indexOf(L); a.splice(i, 1);
  const j = { front: a.length, back: 0, up: Math.min(a.length, i + 1), down: Math.max(0, i - 1) }[how]; a.splice(j, 0, L); refresh();
}
async function renameLayer(L) { const n = await UI.prompt('Rename layer', L.name, 'Rename'); if (n?.trim()) { L.name = n.trim(); refresh(); } }
// a sound clip's own menu: where it sits between left and right, and the rest of what can be done to it
function soundClipItems(T, c) {
  selClip = c.id; sel = null; setSelection([]); refresh(true, false);
  const name = S.sounds?.[c.sound]?.name || 'audio', setPan = v => { if (v) c.pan = v; else delete c.pan; delete c.pk; syncAudio(true); refresh(); status(`${name}: ${v ? `${v < 0 ? 'left' : 'right'} ${Math.abs(v)}` : 'in the middle'}`); };
  const sweep = (a, b) => { c.pk = [{ s: c.in, v: a }, { s: c.in + c.len, v: b }]; delete c.pan; syncAudio(true); refresh(); status(`${name}: pans from ${a < 0 ? 'left' : 'right'} to ${b < 0 ? 'left' : 'right'} across the clip`); };
  const now = c.pk?.length ? 'moves' : c.pan || 0;
  return [
    { head: name, note: fmtTime(c.len) },
    { label: 'Pan', sub: [[-100, 'Left'], [-50, 'Left 50'], [0, 'Middle'], [50, 'Right 50'], [100, 'Right']].map(([v, l]) => ({ label: l, check: now === v, act: () => setPan(v) })).concat([
      { label: 'Set pan…', act: async () => { const v = await UI.prompt('Pan, from -100 (left) to 100 (right)', String(typeof now === 'number' ? now : 0), 'Set'); if (v == null || !Number.isFinite(+v)) return; setPan(Math.max(-100, Math.min(100, Math.round(+v)))); } },
      '-', { label: 'Left to right across the clip', check: now === 'moves' && c.pk[0].v < c.pk.at(-1).v, act: () => sweep(-1, 1) },
      { label: 'Right to left across the clip', check: now === 'moves' && c.pk[0].v > c.pk.at(-1).v, act: () => sweep(1, -1) }]) },
    ...(typeof Spectral !== 'undefined' ? [{ label: c.spec?.length ? `Frequencies… (${c.spec.length} quieted)` : 'Frequencies…', act: () => Spectral.show(T, c) }] : []),
    ...(typeof Repair !== 'undefined' ? Repair.clipItems(T, c) : []),
    ...(typeof Derev !== 'undefined' ? Derev.clipItems(T, c) : []),
    ...(typeof Tune !== 'undefined' ? Tune.clipItems(T, c) : []),
    ...(typeof Split !== 'undefined' ? Split.clipItems(T, c) : []),
    // a module's own items for a sound clip (window.CLIP_MENU: each is given the track and the clip)
    ...(window.CLIP_MENU || []).flatMap(f => { try { return f(T, c) || []; } catch (e) { console.warn('clip menu', e); return []; } }),
    { label: 'Split at the playhead', kbd: 'S', disabled: time <= c.start || time >= c.start + c.len, act: () => splitAudio(c.id) },
    ...(c.vk?.length ? [{ label: 'Remove level points', act: () => { delete c.vk; syncAudio(true); refresh(); } }] : []),
    ...(typeof Crossfade !== 'undefined' ? Crossfade.clipItems(T, c) : []),
    ...(typeof Spatial !== 'undefined' ? Spatial.clipItems(T, c) : []),
    ...(c.fadeIn || c.fadeOut ? [{ label: 'Remove fades', act: () => { c.fadeIn = 0; c.fadeOut = 0; delete c.fiShape; delete c.foShape; syncAudio(true); refresh(); } }] : []),
    '-',
    { label: 'Delete', icon: ICON.trash, danger: true, act: () => deleteClip(c.id) },
  ];
}
function layerItems(L) {
  if (!selIds().has(L.id)) setSelection([L.id]); else sel = L.id;     // right-clicking inside a selection keeps it
  refresh(true, false);
  const shape = L.type !== 'image' && L.type !== 'video', fillKey = L.type === 'arc' || L.type === 'wave' ? 'stroke' : 'fill';
  return [
    { head: L.name, icon: `<span style="color:${iconColor(L)}">${ICON[L.type]}</span>`, note: L.type },
    ...(shape ? [{ swatches: SWATCHES, current: String(state(L, time)[fillKey]).toLowerCase(), act: c => { setProp(L, fillKey, c); refresh(); } }, '-'] : []),
    { label: 'Copy', icon: ICON.dup, kbd: '⌘C', act: copyLayer },
    { label: 'Paste', kbd: '⌘V', disabled: !clip, act: pasteLayer },
    { label: 'Duplicate', kbd: '⌘D', act: duplicate },
    ...(typeof Look !== 'undefined' ? [{ label: 'Copy look', kbd: '⌥⇧⌘C', act: () => Look.copy(L) }, { label: 'Paste look…', kbd: '⌥⌘V', disabled: !Look.held, act: () => Look.pasteDialog() }] : []),
    ...(L.type === 'image' && typeof Batch !== 'undefined' ? [{ label: 'Process pictures like this one…', act: () => Batch.start(L) }] : []),
    ...(typeof ColourMatch !== 'undefined' ? ColourMatch.items(L) : []),
    ...(typeof SkyReplace !== 'undefined' ? SkyReplace.items(L) : []),
    ...(typeof Carve !== 'undefined' ? Carve.items(L) : []),
    ...(typeof Split !== 'undefined' ? Split.items(L) : []),
    ...(typeof Deflicker !== 'undefined' ? Deflicker.items(L) : []),
    ...(typeof Blend !== 'undefined' ? Blend.items(L) : []),
    ...(typeof Counter !== 'undefined' ? Counter.items(L) : []),
    ...(typeof SketchMove !== 'undefined' ? SketchMove.items(L) : []),
    ...(typeof SceneCut !== 'undefined' ? SceneCut.items(L) : []),
    ...(typeof Scramble !== 'undefined' ? Scramble.items(L) : []),
    ...(typeof Trace !== 'undefined' ? Trace.items(L) : []),
    ...(typeof Pathfinder !== 'undefined' ? Pathfinder.items(L) : []),
    // a module's own items for a layer (window.LAYER_MENU: each gives items for the layer, or none)
    ...(window.LAYER_MENU || []).flatMap(f => f(L) || []),
    ...(typeof LiveCam !== 'undefined' ? LiveCam.items(L) : []),
    ...(L.type === 'image' && typeof HDR !== 'undefined' && selLayers().filter(x => x.type === 'image').length >= 2 ? [{ label: 'Merge exposures (HDR)', act: () => HDR.run().catch(() => {}) }, { label: 'Focus stack', act: () => HDR.run(undefined, 'focus').catch(() => {}) }, ...(typeof Panorama !== 'undefined' ? [{ label: 'Panorama', act: () => Panorama.run().catch(() => {}) }] : [])] : []),
    { label: 'Group', kbd: '⌘G', disabled: L.type === 'group' || L.parent != null, act: groupSelection },
    ...(L.type === 'group' || L.parent != null ? [{ label: 'Ungroup', kbd: '⇧⌘G', act: ungroup }] : []),
    { label: L.type === 'group' && L.p.frame ? 'Auto layout' : 'Frame selection', kbd: L.type === 'group' && L.p.frame ? '⇧A' : '⌥⌘G', act: () => L.type === 'group' && L.p.frame ? autoLayout() : frameSelection() },
    ...(typeof Comp !== 'undefined' ? Comp.menu(L) : []),
    ...(typeof Proto !== 'undefined' ? Proto.menu(L) : []),
    ...(L.type === 'path' && typeof Design !== 'undefined' ? [{ label: 'Edit points', kbd: '↵', act: () => Design.editPoints(L) }] : []),
    ...(typeof Widths !== 'undefined' ? Widths.items(L) : []),
    ...(L.type === 'blob' && typeof BlobEdit !== 'undefined' ? [{ label: 'Edit shape', kbd: '↵', act: () => BlobEdit.edit(L) }] : []),
    ...(typeof Design !== 'undefined' ? [{ label: 'Copy as SVG', kbd: '⇧⌘C', act: () => Design.copySVG() }, { label: 'Export selection as SVG', act: () => Design.exportSVG(true) }] : []),
    { label: 'Rename…', act: () => renameLayer(L) },
    '-',
    { label: 'Animate', icon: ICON.play2, sub: Object.entries(PRESETS).map(([g, items]) => ({ label: g, sub: Object.keys(items).map(n => ({ label: n, kbd: presetMeta(items[n], L), act: () => applyPreset(L, n) })) })) },
    { label: 'Blend mode', sub: BLENDS.map(([v, l]) => ({ label: l, check: (L.blend || 'source-over') === v, act: () => { L.blend = v === 'source-over' ? undefined : v; refresh(); } })) },
    ...(ADJUST.length ? [{ label: 'Look', sub: Object.keys(LOOKS).map(n => ({ label: n, act: () => { for (const [k, v] of Object.entries({ ...LOOK0, ...LOOKS[n] })) setProp(L, k, v); refresh(); status(`Look: ${n}`); } })) }] : []),
    { label: 'Align', sub: [
      { label: 'Centre on canvas', icon: ICON.center, kbd: '⌥C', act: () => centerOnCanvas('xy') },
      { label: 'Centre horizontally', icon: ICON.alC, kbd: '⌥H', act: () => alignLayer('hcenter') }, { label: 'Centre vertically', icon: ICON.alM, kbd: '⌥V', act: () => alignLayer('vcenter') }, '-',
      { label: 'Align left', icon: ICON.alL, kbd: '⌥A', act: () => alignLayer('left') }, { label: 'Align right', icon: ICON.alR, kbd: '⌥D', act: () => alignLayer('right') },
      { label: 'Align top', icon: ICON.alT, kbd: '⌥W', act: () => alignLayer('top') }, { label: 'Align bottom', icon: ICON.alB, kbd: '⌥S', act: () => alignLayer('bottom') },
      ...(selLayers().length > 2 ? ['-', { label: 'Distribute horizontally', icon: ICON.distH, act: () => distribute('x') }, { label: 'Distribute vertically', icon: ICON.distV, act: () => distribute('y') }, { label: 'Tidy up', act: () => { if (tidyUp()) commit(); } }] : [])] },
    { label: 'Arrange', sub: [
      { label: 'Bring to front', kbd: '', act: () => arrange(L, 'front') }, { label: 'Bring forward', act: () => arrange(L, 'up') },
      { label: 'Send backward', act: () => arrange(L, 'down') }, { label: 'Send to back', act: () => arrange(L, 'back') }] },
    '-',
    { label: 'Key all properties', icon: ICON.key, kbd: 'K', act: () => { for (const p of PROPS[L.type]) if (ANIM.includes(p)) setKey(L, p, time, val(L, p, time)); refresh(); status('Keyed every property at ' + fmtTime(time)); } },
    ...(L.p.phys === 'falls' ? [{ label: 'Bake physics to keyframes', act: () => { const n = bakePhysics(L); refresh(); status(n ? `${L.name}'s fall is keyframes now` : `${L.name} doesn't move: nothing to bake`); } }] : []),
    { label: 'Transition in', sub: [...trFor(L).map(([k, n]) => ({ label: n, check: L.tin?.kind === k,
        sub: TR_DIRECTED.has(k) ? DIRS.map(([dv, dn]) => ({ label: dn, check: L.tin?.kind === k && L.tin.dir === dv, act: () => setTransition(L, 'in', k, dv) })) : undefined,
        act: TR_DIRECTED.has(k) ? undefined : () => setTransition(L, 'in', k) })), '-', { label: 'None', act: () => setTransition(L, 'in', 'none') }] },
    { label: 'Transition out', sub: [...trFor(L).map(([k, n]) => ({ label: n, check: L.tout?.kind === k,
        sub: TR_DIRECTED.has(k) ? DIRS.map(([dv, dn]) => ({ label: dn.replace('From', 'To'), check: L.tout?.kind === k && L.tout.dir === dv, act: () => setTransition(L, 'out', k, dv) })) : undefined,
        act: TR_DIRECTED.has(k) ? undefined : () => setTransition(L, 'out', k) })), '-', { label: 'None', act: () => setTransition(L, 'out', 'none') }] },
    { label: 'Transition to next clip', sub: trFor(L).map(([k, n]) => ({ label: n, act: () => transitionToNext(L, k, k === 'smooth' ? .4 : .6) })) },
    ...(L.type === 'video' ? [{ label: 'Speed', sub: [
      ...[25, 50, 100, 200, 400].map(v => ({ label: `${v}%`, check: !L.keys.speed?.length && (L.p.speed ?? 100) === v, act: () => setSpeed(L, v) })), '-',
      { label: 'Ramp up', act: () => setSpeed(L, 'up') }, { label: 'Ramp down', act: () => setSpeed(L, 'down') }, '-',
      { label: 'Reverse', check: !!L.p.reverse, act: () => { L.p.reverse = !L.p.reverse; refresh(); status(L.p.reverse ? `${L.name} plays backwards` : `${L.name} plays forwards`); } },
      { label: 'Hold this frame (2s)', act: () => holdFrame(L) }] },
      ...(typeof Split !== 'undefined' && Split.linked(L).length ? [] : [{ label: L.p.mute ? 'Unmute clip sound' : 'Mute clip sound', act: () => { L.p.mute = !L.p.mute; refresh(); } }]),
      ...(typeof Cutter !== 'undefined' ? Cutter.menu(L) : [])] : []),
    ...(L.type === 'shape3d' || L.type === 'model' ? [{ label: 'Export as 3D model…', icon: ICON.model, act: () => exportModelFile(L) }] : []),
    ...(L.type === 'world' ? [{ label: 'Export Scene…', icon: ICON.model, act: () => exportWorldFile(L) }, { label: 'Export Scene as USDZ…', icon: ICON.model, act: () => exportWorldFile(L, 'usdz') }] : []),
    { label: 'Split at playhead', icon: ICON.blade, kbd: '⌘K', disabled: !(time > lin(L) && time < lout(L)), act: splitLayer },
    { label: 'Start here', kbd: '[', act: () => { Cutter.trimIn(L, Math.min(time, lout(L) - 1 / FPS)); refresh(); } },
    { label: 'End here', kbd: ']', act: () => { L.out = Math.max(time, lin(L) + 1 / FPS); refresh(); } },
    ...(L.type === 'image' || L.type === 'video' ? [{ label: 'Fit canvas to media', act: () => fitCanvasToImage(L) }] : []),
    ...(L.type === 'text' ? [{ label: 'Edit text', kbd: '↵', act: () => editText(L) }] : []),
    '-',
    { label: L.hidden ? 'Show' : 'Hide', icon: L.hidden ? ICON.eye : ICON.eyeOff, act: () => { L.hidden = !L.hidden; refresh(); } },
    { label: L.solo ? 'Stop soloing' : 'Solo', act: () => toggleSolo(selIds().has(L.id) ? selLayers() : [L]) },
    { label: L.locked ? 'Unlock' : 'Lock', icon: L.locked ? ICON.unlock : ICON.lock, act: () => { L.locked = !L.locked; refresh(); } },
    ...['pos', 'w', 'h'].map(which => ({ label: `${L.fix?.[which] ? 'Unlock' : 'Lock'} ${FIX_NAME[which].toLowerCase()}`, icon: L.fix?.[which] ? ICON.unlock : ICON.lock, act: () => toggleFix(L, which) })),
    { label: 'Delete', icon: ICON.trash, kbd: '⌫', danger: true, act: removeLayer },
  ];
}
function canvasItems(px, py) {
  const add = type => () => { setSelection([]); newLayer(type); const L = cur(); L.p.x = Math.round(px); L.p.y = Math.round(py); if (FRAMED_TYPES.has(type)) adopt([L]); refresh(); };
  return [
    { head: 'Canvas', note: `${S.w}×${S.h}` },
    { label: 'Add here', icon: ICON.plus, sub: [['rect', 'Rectangle', 'R'], ['ellipse', 'Ellipse', 'O'], ['polygon', 'Polygon', 'P'], ['star', 'Star', ''], ['blob', 'Blob', ''], ['speedlines', 'Speed lines', ''], ['particles', 'Particles', ''], ['through', 'Shoot through', ''], ['path', 'Hand-drawn line', ''], ['arc', 'Arc', 'A'], ['text', 'Text', 'T']]
      .map(([t, l, k]) => ({ label: l, icon: ICON[t], kbd: k, act: add(t) })) },
    ...(typeof Proto !== 'undefined' ? Proto.canvasMenu(px, py) : []),
    { label: 'Paste', kbd: '⌘V', disabled: !clip, act: pasteLayer },
    { label: 'Import media…', icon: ICON.upload, act: () => pickMedia() },
    '-',
    { label: 'Background', sub: [{ swatches: ['#ffffff', '#ece8e1', '#151515', '#0b1026', '#ff5a36', '#4c8dff', '#2fbf71', '#ffb020'], current: S.bg, act: c => { S.bg = c; refresh(); } }] },
    { label: 'Safe areas', check: guidesOn, kbd: "'", act: () => $('#guides').click() },
    ...(typeof Remote !== 'undefined' && S.layers.some(L => L.type === 'world') ? [{ label: `Draw 3D: ${Remote.on ? 'on the server' : 'on this computer'}`, sub: [
      { label: `Automatic${Remote.webgl ? ': this computer' : ': the server (no WebGL here)'}`, check: Remote.mode === 'auto', act: () => Remote.set('auto') },
      { label: Remote.webgl ? 'This computer (WebGL)' : 'This computer (no WebGL here)', check: Remote.mode === 'off', disabled: !Remote.webgl, act: () => Remote.set('off') },
      { label: Remote.available ? 'Riptide\'s server' : 'Riptide\'s server (not available)', check: Remote.mode === 'on', disabled: !Remote.available && Remote.mode !== 'on', act: () => Remote.set('on') },
    ] }] : []),
    { label: S.mode === 'image' ? 'Switch to video mode' : 'Switch to image mode', act: () => setMode(S.mode === 'image' ? 'video' : 'image') },
    '-',
    { label: 'Save frame as image…', act: () => exportStill({ img: 'png', q: 1, scale: 1 }) },
    { label: 'Export…', kbd: '⌘E', act: () => $('#export').click() },
  ];
}
function keyItems(L, t, prop) {
  selKey = { id: L.id, t, prop: prop || undefined }; sel = L.id; updateEaseButton();
  const ks = prop ? L.keys[prop].filter(k => near(k.t, t)) : keysAt(L, t), cur0 = ks[0]?.ease || 'easeInOut';
  const groups = {}; for (const it of EASE_ITEMS) if (it.value) (groups[it.group || 'Easing'] ||= []).push(it);
  return [
    { head: `${prop ? LABEL[prop] : 'Keyframe'} · ${fmtTime(t)}`, note: L.name },
    { label: 'Easing', sub: Object.entries(groups).map(([g, list]) => ({ label: g, sub: list.map(it => ({ label: it.label, check: it.value === cur0, act: () => { ks.forEach(k => k.ease = it.value); refresh(); status('Easing set to ' + easeName(it.value)); } })) })) },
    { label: 'Go to keyframe', act: () => seek(t) },
    { label: 'Move to playhead', disabled: near(t, time), act: () => { ks.forEach(k => k.t = time); Object.values(L.keys).forEach(a => a.sort((p, q) => p.t - q.t)); selKey.t = time; refresh(); } },
    '-',
    { label: ks.length > 1 ? `Delete ${ks.length} keyframes` : 'Delete keyframe', icon: ICON.trash, kbd: '⌫', danger: true, act: () => $('#delKey').click() },
  ];
}
function rulerItems(t) {
  return [
    { head: 'Timeline', note: fmtTime(t) },
    { label: 'Move playhead here', act: () => seek(t) },
    { label: 'Add marker here', icon: ICON.marker, kbd: 'M', act: () => addMarker(t) },
    { label: 'End timeline here', disabled: t < .5, act: () => setDuration(t) },
    '-',
    { label: 'Add 5 seconds', act: () => setDuration(S.dur + 5) },
    { label: 'Zoom to fit', kbd: '\\', act: () => setZoom(1) },
    { label: 'Snapping', check: snapOn, act: () => $('#snap').click() },
    { label: 'Clear markers', danger: true, disabled: !S.markers?.length, act: () => { S.markers = []; refresh(); } },
  ];
}
addEventListener('contextmenu', e => {
  const t = e.target;
  if (t.closest('input,textarea,.ctx')) return;            // keep the native menu for text fields
  // a module's own menu for what was right-clicked (window.CONTEXT_MENUS: each gives items, or nothing)
  for (const f of window.CONTEXT_MENUS || []) { const items = f(e); if (items?.length) return ctxOpen(e, items); }
  const dia = t.closest('.dia'), lrow = t.closest('.layer, .trow.layer-row, .trow.prop-row'), asset = t.closest('.asset[data-asset]');
  if (dia) { const L = S.layers.find(l => l.id === +dia.closest('.trow').dataset.id); if (L) return ctxOpen(e, keyItems(L, +dia.dataset.t, dia.dataset.prop)); }
  if (t.closest('.trow.ruler')) { const ln = t.closest('.trow.ruler').querySelector('.tln'); return ctxOpen(e, rulerItems(frame(x2t(e.clientX - ln.getBoundingClientRect().left)))); }
  if (lrow) { const L = S.layers.find(l => l.id === +lrow.dataset.id); if (L) return ctxOpen(e, layerItems(L)); }
  const aclip = t.closest('#tlc .clip[data-clip]');
  if (aclip) { const [T, c] = findClip(aclip.dataset.clip); if (c) return ctxOpen(e, soundClipItems(T, c)); }
  if (asset) { const id = asset.dataset.asset, a = S.assets[id];
    return ctxOpen(e, [{ head: a.name, note: a.kind === 'video' ? fmtTime(a.dur) : `${a.w}×${a.h}` },
      { label: 'Add to canvas', icon: ICON.plus, act: () => addImageLayer(id) },
      ...(typeof Bins !== 'undefined' ? Bins.menuFor('a:' + id) : []),
      { label: 'Remove from project', icon: ICON.trash, danger: true, act: () => asset.querySelector('[data-rm]').click() }]); }
  const sndEl = t.closest('.asset[data-sound]');
  if (sndEl) { const k = sndEl.dataset.sound, s = S.sounds?.[k]; if (s) return ctxOpen(e, [{ head: s.name, note: fmtTime(s.dur) },
      { label: 'Add at the playhead', icon: ICON.plus, act: () => addClip(k, time) },
      ...(typeof Bins !== 'undefined' ? Bins.menuFor('s:' + k) : []),
      { label: 'Remove from project', icon: ICON.trash, danger: true, act: () => sndEl.querySelector('[data-rm-sound]').click() }]); }
  if (t === cv) {
    const [px, py] = toCanvas(e);
    for (let i = S.layers.length - 1; i >= 0; i--) { const L = S.layers[i]; if (!visibleAt(L, time)) continue;
      const { w, h } = bounds(L, time), [lx, ly] = local(L, px, py);
      if (Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2) return ctxOpen(e, layerItems(L)); }
    sel = null; refresh(true, false); return ctxOpen(e, canvasItems(px, py));
  }
  if (t.closest('#app')) e.preventDefault();               // no browser menu over the editor chrome
});

// ---------- Export Scene: a 3D world as one file ----------
// A world's land, props, people and the 3D layers in it as one glTF binary (metres, y up, the ground at 0), with what
// another program needs to light and dress it the same way inside it, in the root's extras as riptideScene: the
// world's settings (sky, sun, fog, ground, water), the camera, and every prop by id, type, name and place.
async function exportWorld(L,t,kind='glb'){
  const project=S,layers=S.layers,check=()=>{if(S!==project||S.layers!==layers||!layers.includes(L))throw Error('The page changed before the 3D scene finished exporting');};
  if (!L || L.type !== 'world') throw new Error('there is no 3D world to export: add_world first');
  if (!World.available) throw new Error('3D is not available in this window');
  const rnd = v => Math.round(v * 1000) / 1000;
  await R3D.ready();check();
  // every prop with an id, so the engine can tell which is which; and people and models loaded, not stand-ins
  if (Array.isArray(L.p.objects)) World.ensureIds(L.p.objects);
  World.stage(L, state(L, t), t);
  for(let i=0;i<300&&World.pending>0;i++)await new Promise(r=>setTimeout(r,100));check();
  const o = state(L, t), { B, cam, ground } = World.stage(L, o, t);
  if(B.shapedLand?._surfaceReady){const land=B.shapedLand;await land._surfaceReady;if(B.shapedLand!==land)throw Error('Terrain changed while its surface image was loading');}check();
  const byId = new Map(); (function walk(xs) { for (const P of Array.isArray(xs) ? xs : []) { if (P?.id) byId.set(P.id, P); walk(P?.children); } })(o.objects);
  B.props?.traverse(n => { const P = n.isGroup && byId.get(n.userData.partId);
    if (P) { n.name = P.name || P.type; n.userData.prop = { id: P.id, type: P.type, name: P.name || P.type, move: P.move, body: P.body, count: P.count, size: P.size, say: P.say, act: P.act, rules: P.rules, mind: P.mind }; } });
  const M = World.M, eye = +o.eye || 1.7, T = window.RiptideThree;
  const pos = cam.position.clone().divideScalar(M); pos.y += eye;
  const dir = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  const world = {}; for (const k of World.FIELDS) if (k !== 'objects' && k !== 'shots') world[k] = o[k];
  const list = (xs, up = '') => (Array.isArray(xs) ? xs : []).flatMap(P => [{ id: P.id, type: P.type, name: P.name || P.type, parent: up || undefined,
    at: (P.at || [0, 0, 0]).map(v => rnd(+v || 0)), size: P.size, move: P.move, say: P.say }, ...list(P.children, P.id)]);
  const scene = { format: 'riptide-scene', version: 1, name: projectName, world_name: L.name, units: 'metres', up: 'y', time: t,
    world, camera: { pos: pos.toArray().map(rnd), dir: dir.toArray().map(rnd), fov: rnd(cam.fov) }, objects: list(o.objects) };
  // what is only for the editor (camera guides, light beams, dust drawn as points, shader-drawn sky and sea) stays
  // out; the engine makes its own sky, water and air from the settings
  // and the ground a module lays down (shaped land: land.js), without what runs on past it to the horizon
  const roots = [B.land, ...(B.solid || []), B.props, ...(B.members || [])].filter(Boolean), hidden = [];
  for (const r of roots) r.traverse(n => { if (n.visible && (n.userData.guide || n.userData.bulb || n.userData.endless || n.isPoints || n.material?.isShaderMaterial)) { n.visible = false; hidden.push(n); } });
  if (B.land) B.land.name = 'Ground';
  if (B.props) B.props.name = 'Props';
  const wrap = new T.Group(); wrap.name = L.name || 'Scene'; wrap.scale.setScalar(1 / M); wrap.position.y = -ground / M;
  wrap.userData.riptideScene = scene;
  const parents = roots.map(r => r.parent); for (const r of roots) wrap.add(r);
  const back = kind !== 'usdz' && typeof Human !== 'undefined' && Human.plain ? Human.plain(wrap) : null;
  try { if (kind === 'usdz') { const u = await Usd.usdz(wrap, { floor: false });
      if (!u.meshes) throw new Error(u.floors ? 'there is nothing in this world to export but its endless floor, which a .usdz leaves out: add props or people first' : 'there is nothing in this world to export');
      return { scene, usdz: u.bytes, meshes: u.meshes, materials: u.materials, textures: u.textures, floor_left_out: !!u.floors }; }
    return { scene, glb: new Uint8Array(await new T.GLTFExporter().parseAsync(wrap, { binary: true, onlyVisible: true })) }; }
  finally { back?.(); roots.forEach((r, i) => { parents[i]?.add(r); }); for (const n of hidden) n.visible = true; }
}
// from a world's right-click menu: the file, downloaded
async function exportWorldFile(L, kind = 'glb') {
  status('Exporting the world…');
  try { const out = await exportWorld(L, time, kind), u = kind === 'usdz';
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([u ? out.usdz : out.glb], { type: u ? 'model/vnd.usdz+zip' : 'model/gltf-binary' })), download: `${(L.name || 'world').replace(/[\\/:*?"<>|]+/g, '-')}.${u ? 'usdz' : 'glb'}` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); status(u ? `Exported the scene as a .usdz file: phones open it in their augmented reality view${out.floor_left_out ? ' (the endless floor stays out)' : ''}` : 'Exported the scene as one file'); }
  catch (e) { status('Could not export the world: ' + e.message); }
}

// ---------- live link for agents (MCP) ----------
// server.py relays requests from mcp_server.py over Server-Sent Events; each one runs here against the open project,
// goes through the normal edit path (so it shows up instantly, can be undone, and marks the file as edited),
// and the result is posted back.
const LIVE = (() => {
  const round = v => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
  const findTrack = v => { const ts = tracks(), T = ts.find(x => x.id === String(v)) || ts.find(x => x.name === String(v)) || (/^\d+$/.test(String(v)) ? ts[+v - 1] : null);
    if (!T) throw new Error(`no audio track "${v}". Tracks: ${ts.map((x, i) => `${i + 1} ${x.name} (${x.id})`).join(', ') || 'none'}`); return T; };
  const findL = a => { const L = S.layers.find(l => l.id === +a.id) || S.layers.find(l => l.name === a.id || l.name === a.name);
    if (!L) throw new Error(`No layer ${JSON.stringify(a.id ?? a.name)}. Call get_project for ids.`); return L; };
  const checkProp = (L, p) => { if (p === 'name' || PROPS[L.type].includes(p)) return;
    throw new Error(`${L.type} layers have no "${p}". Valid: ${PROPS[L.type].join(', ')}`); };
  const easeOK = e => { if (e && !EASE_ITEMS.some(i => i.value === e) && !parseBezier(e)) throw new Error(`Unknown easing "${e}". Valid: ${EASE_ITEMS.map(i => i.value).join(', ')}`); return e; };
  const layerInfo = (L, full) => {
    const props = {}; for (const p of PROPS[L.type]) props[p] = round(L.keys[p]?.length ? val(L, p, time) : L.p[p]);
    if (L.p.asset) props.asset = S.assets[L.p.asset]?.name;
    const keyframes = {}; for (const [p, ks] of Object.entries(L.keys)) if (ks.length) keyframes[p] = full ? ks.map(k => ({ t: round(k.t), v: round(k.v), ease: k.ease === 'bezier' && k.bz ? `cubic-bezier(${k.bz.map(round).join(', ')})` : k.ease || 'easeInOut' })) : ks.length;
    return { id: L.id, name: L.name, type: L.type, in: round(lin(L)), out: round(lout(L)), hidden: !!L.hidden, locked: !!L.locked, ...(L.solo ? { solo: true } : {}),
      locked_position: !!L.fix?.pos, locked_width: !!L.fix?.w, locked_height: !!L.fix?.h,
      blend: L.blend || 'normal', ...(L.parent != null ? { group: L.parent } : {}),
      ...(L.comp ? { component: true } : {}), ...(L.inst != null ? { instance_of: L.inst } : {}), ...(L.src != null ? { stands_for: L.src } : {}),
      ...(L.over ? { own_changes: Object.keys(L.over).map(k => k.replace(/^@/, '')) } : {}),
      ...(linkOf(L) ? { follows: { id: linkOf(L).id, name: linkOf(L).name, note: 'x, y, rotation and scale here are measured from the layer it follows' } } : {}),
      [full ? 'props' : 'props_at_playhead']: props, keyframes };
  };
  const summary = () => ({
    name: projectName, mode: S.mode || 'video', canvas: { width: S.w, height: S.h, background: S.bg }, duration: S.dur, fps: FPS,
    tempo: S.bpm > 0 ? { bpm: S.bpm, downbeat: S.downbeat || 0, beats_per_bar: S.beatsPerBar || 4 } : null,
    playhead: round(time), selected: sel, markers: (S.markers || []).map(m => ({ t: round(m.t), label: m.label || '' })),
    ...(S.mix?.loud != null ? { mix_loudness: S.mix.loud } : {}),
    ...(Object.keys(S.tstyles || {}).length ? { text_styles: Object.keys(S.tstyles) } : {}),
    ...(S.pages?.length > 1 ? { pages: S.pages.map(pg => pg.name), page: S.pages.find(pg => pg.id === S.page)?.name } : {}),
    ...(Object.keys(S.vars || {}).length ? { colour_constants: Object.keys(S.vars), ...(S.vmodes?.length > 1 ? { colour_modes: S.vmodes, colour_mode: activeMode() } : {}) } : {}),
    audio_tracks: tracks().map(T => ({ id: T.id, name: T.name, volume: T.volume ?? 1, ...(T.pan ? { pan: T.pan } : {}), muted: !!T.muted, ...(T.solo ? { solo: true } : {}), ...(T.fx && typeof AudioFX !== 'undefined' ? { clean_up: AudioFX.fxOut(T.fx) } : {}),
      clips: T.clips.map(c => ({ id: c.id, file: S.sounds?.[c.sound]?.name, start: round(c.start), end: round(c.start + c.len), source_start: round(c.in), fade_in: round(c.fadeIn || 0), fade_out: round(c.fadeOut || 0),
        ...(c.vk?.length ? { volume_points: c.vk.map(q => [round(c.start + q.s - c.in), Math.round(q.v * 100)]) } : {}),
        ...(c.spec?.length ? { quieted: c.spec.map(e => ({ start: round(c.start + e.t0 - c.in), end: round(c.start + e.t1 - c.in), low_hz: e.f0, high_hz: e.f1, reduce_db: e.db })) } : {}),
        ...(c.pk?.length ? { pan_points: c.pk.map(q => [round(c.start + q.s - c.in), Math.round(q.v * 100)]) } : c.pan ? { pan: c.pan } : {}) })) })),
    layers: [...S.layers].reverse().map(L => layerInfo(L, false)),
    note: 'layers are listed top (front) first; coordinates are canvas pixels with x,y at the layer centre; times are seconds',
  });
  const frameURL = (t, width = 540) => {
    const k = Math.min(1, width / S.w), oc = document.createElement('canvas');
    oc.width = Math.max(1, Math.round(S.w * k)); oc.height = Math.max(1, Math.round(S.h * k));
    renderScene(oc.getContext('2d'), t, k); return oc.toDataURL('image/png');
  };
  const done = (msg, extra = {}) => { refresh(); status('Agent: ' + msg); return { ok: true, message: msg, ...extra }; };

  const constList = () => ({ modes: S.vmodes?.length > 1 ? S.vmodes : null, showing: activeMode(),
    constants: Object.fromEntries(Object.keys(S.vars || {}).map(n => [n, S.vmodes?.length > 1 ? Object.fromEntries(S.vmodes.map(m => [m, constIn(n, m)])) : S.vars[n]])),
    frames: S.layers.filter(L => L.p.vmode).map(L => ({ id: L.id, name: L.name, mode: L.p.vmode })) });
  const ops = {
    get_project: () => summary(),
    // colour constants (link a colour to one with "var(--name)") and their modes
    list_colour_constants: () => constList(),
    set_colour_constant: a => {
      const name = String(a.name || '').trim().replace(/^--/, '');
      if (!varOk(name)) throw new Error('name: letters, digits and dashes, starting with a letter (used as --name)');
      if (a.delete) { if (!S.vars?.[name]) throw new Error(`No constant --${name}`); unlinkVar(name, S.vars[name]); delete S.vars[name]; for (const m in S.vmodeVals || {}) delete S.vmodeVals[m][name]; refresh(); return { ok: true, message: `deleted --${name}; colours linked to it keep its colour`, ...constList() }; }
      const c = String(a.colour ?? a.color ?? '').trim().toLowerCase(); if (!/^#[0-9a-f]{6}$/.test(c)) throw new Error('colour: a hex colour such as #ff5c8a');
      const mode = a.mode ?? null; if (mode != null && !(S.vmodes || []).includes(mode)) throw new Error(`No mode ${JSON.stringify(mode)}. Modes: ${(S.vmodes || []).join(', ') || 'none yet (add one with colour_modes)'}`);
      const fresh = !S.vars?.[name]; if (fresh) (S.vars ||= {})[name] = c;
      setConst(name, c, mode ?? baseMode()); refresh();
      return { ok: true, message: `--${name} is ${c}${mode ? ` in ${mode}` : ''}${fresh && mode && mode !== baseMode() ? ` (and in ${baseMode()} too, until it is set there)` : ''}`, ...constList() };
    },
    colour_modes: async a => {
      if (a.add) { const m = String(a.add).trim(); if (!vmodeOk(m)) throw new Error('add: a mode name, up to 24 letters, digits and spaces'); if ((S.vmodes || []).includes(m)) throw new Error(`There is already a mode called ${m}`); if (!Object.keys(S.vars || {}).length) throw new Error('Make a colour constant first: modes are other values for the constants'); await addVMode(m); }
      if (a.rename) { if (!(S.vmodes || []).includes(a.rename)) throw new Error(`No mode ${JSON.stringify(a.rename)}`); renameVMode(a.rename, a.to); }
      if (a.delete) { if (!(S.vmodes || []).includes(a.delete)) throw new Error(`No mode ${JSON.stringify(a.delete)}`); deleteVMode(a.delete); }
      if (a.show !== undefined) {
        if (a.show && !(S.vmodes || []).includes(a.show)) throw new Error(`No mode ${JSON.stringify(a.show)}. Modes: ${(S.vmodes || []).join(', ') || 'none'}`);
        if (a.layer != null) { const L = findL({ id: a.layer }); if (L.type !== 'group') throw new Error(`${L.name} is not a frame or group: a frame shows a mode for everything in it`); L.p.vmode = a.show || ''; }
        else { if (!a.show) throw new Error('show: a mode for the document'); S.vmode = a.show; }
      }
      refresh(); return { ok: true, message: `modes: ${(S.vmodes || []).join(', ') || 'none'}; showing ${activeMode() || 'the constants as they are'}`, ...constList() };
    },
    get_layer: a => layerInfo(findL(a), true),
    // widths in the real font, once it has loaded: for laying out text before it is drawn
    measure_text: async a => {
      const o = { font: a.font || 'Inter', weight: +a.weight || 400, italic: !!a.italic, size: +a.size || 120, spacing: +a.spacing || 0 };
      await Fonts.ready([{ type: 'text', p: o }]);
      const loaded = document.fonts.check(Fonts.css(o)), c = document.createElement('canvas').getContext('2d'); setFont(c, o);
      const one = s => { const m = c.measureText(s); return { text: s, width: round(m.width), ink_left: round(-m.actualBoundingBoxLeft), ink_right: round(m.actualBoundingBoxRight),
        ascent: round(m.actualBoundingBoxAscent), descent: round(m.actualBoundingBoxDescent) }; };
      const texts = Array.isArray(a.texts) ? a.texts.map(String) : [String(a.text ?? '')];
      return { ok: true, loaded, font: o.font, space: round(c.measureText(' ').width), line_height: round(o.size * 1.1), results: texts.map(one) };
    },
    // Export Scene: a 3D world's land, props, people and the 3D layers in it as one glTF (metres, y up, the ground
    // at 0), with its settings (sky, sun, fog, ground, water), the camera and the props listed inside it.
    export_scene: async a => {
      const L = a.id != null ? findL(a) : S.layers.find(l => l.type === 'world');
      const usdz = a.format === 'usdz', out = await exportWorld(L, Math.max(0, Math.min(S.dur, beatTime(a.time ?? 0))), usdz ? 'usdz' : 'glb'), b = usdz ? out.usdz : out.glb;
      let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      return usdz ? { ok: true, scene: out.scene, usdz: btoa(bin), bytes: b.length, meshes: out.meshes, materials: out.materials, textures: out.textures, floor_left_out: out.floor_left_out }
        : { ok: true, scene: out.scene, glb: btoa(bin), bytes: b.length };
    },
    // a time in seconds from "bar:beat" with the project's tempo
    beat_time: a => ({ ok: true, times: [].concat(a.times ?? a.time).map(x => round(beatTime(x))) }),
    list_capabilities: () => ({
      layer_types: Object.fromEntries(Object.entries(PROPS).filter(([t]) => !['image', 'video', 'model', 'group'].includes(t)).map(([t, ps]) => [t, ps])),
      shapes_3d: R3D.SHAPES.map(s => s[0]), materials_3d: R3D.MATERIALS.map(m => m[0]),
      worlds: { scenes: Object.fromEntries(Object.entries(World.PRESETS).map(([k, P]) => [k, P.hint])), skies: World.SKIES.map(s => s[0]),
        grounds: World.GROUNDS.map(g => g[0]), prop_parts: World.PARTS, finishes: World.FINISHES,
        prop_shape: '{type, at:[x,y,z] m (y up, z towards the camera, from the spot on the ground it looks at), turn:[x,y,z]°, size:[w,h,d] m, finish, color, glow, spin:[x,y,z]°/s, bob m, children:[...]}; cylinder/cone size [diameter, height]; truss: bays, rod, taper; label: text, color, background; box: round' },
      easings: EASE_ITEMS.map(i => i.value), presets: Object.fromEntries(Object.entries(PRESETS).map(([g, it]) => [g, Object.keys(it)])),
      blend_modes: BLENDS.map(b => b[0] === 'source-over' ? 'normal' : b[0]), looks: Object.keys(LOOKS),
      drawing: { doodles: Object.keys(Draw.DOODLES), marks: Draw.MARKS.map(m => m[0]), settings: Draw.SETTINGS.map(s => s[0]), palette: Draw.INK },
      components: 'make_component turns a group or frame into a component; add_instance copies it, and each instance follows every change to the component except props changed on that instance (its own text or colour). list_components shows them; reset_instance and detach_instance.',
      transitions: { kinds: TRANSITIONS.map(t => t[0]), note: 'a layer\'s tin and tout: {kind, dur, dir}; dir left, right, up or down for wipe, slide, push, barn, blinds and whip; smooth (video only) hides a jump cut inside one shot by flowing the picture across it, the clips back to back with no overlap' },
      product_shots: { products: Object.keys(Product.KINDS), plinths: Object.keys(Product.PODIUM), lights: Object.fromEntries(Object.entries(Product.RIGS).map(([k, r]) => [k, r.label])),
        note: 'product_studio builds a lit set round one product; studio_lights relights a world; parts cyc, softbox, podium and product' },
      photo: { develop: Photo.DEV, mixer_colours: Photo.BANDS.map(b => b[0]), local_fields: Photo.LOCAL_FIELDS, local_kinds: ['brush', 'radial', 'linear'],
        note: 'image and video layers: develop (auto, highlights, shadows, whites, blacks, clarity, texture, dehaze, vibrance, denoise, mixer); crop_image (aspect, straighten, turn, rect); heal_spots; local_adjust (brush, radial or linear masks with their own exposure, contrast, warmth and more)' },
      sound: typeof AudioFX === 'undefined' ? undefined : { settings: AudioFX.fxOut({}), eq_presets: AudioFX.EQS.map(e => e[0]), loudness_targets: Object.fromEntries(AudioFX.TARGETS.map(t => [t[1], t[0]])), mix_loudness: Object.fromEntries(AudioFX.MIX.filter(m => m[0] != null).map(m => [m[1].replace(/ \(.*\)$/, ''), m[0]])),
        note: 'clean_audio on an audio track or a video layer\'s own sound: preset voice or music_bed, or noise reduction, hum, EQ, level (compression), de-essing, gain, match_loudness; mix_loudness sets the export; measure_loudness reads LUFS' },
      captions: { styles: Object.fromEntries(Captions.STYLE_LIST), note: 'make_captions from text, timed lines, or what the characters in a 3D world say; *stars* colour a word' },
      frames: { props: FRAMEP, layout: FRAME_CHOICES.layout.map(c => c[0]), alignItems: FRAME_CHOICES.alignItems.map(c => c[0]),
        note: 'group_layers with frame or a layout makes a frame; change it later with update_layer on the group (gap, pad, ffill, fopacity 0-100 for a see-through fill, fstroke, fradius, clip, hug, layout, alignItems, center none/x/y/both to keep its layers in its middle)' },
      motion: typeof Motion === 'undefined' ? undefined : { paces: Object.fromEntries(Object.entries(Motion.SPEEDS).map(([k, v]) => [k, `${v[1]} m/s, ${v[0]}`])),
        gestures: Object.fromEntries(Object.entries(Actors.GESTURES).map(([k, g]) => [k, g.label])), body: Object.keys(Motion.BODY),
        beat: '{do: a pace, to: [x, z] m, speed?, act?: a gesture on the way, look?: [x,y,z] | "camera"} or {do: stand | turn | sit | dance | a gesture, for?: s, face?: degrees | [x, z] | "camera", look?}',
        figure_presets: Object.keys(PRESETS.Figure),
        moods: typeof People === 'undefined' ? undefined : Object.fromEntries(People.moodList()),
        face: 'a real-looking person (body human, man, woman or rb-*) takes mood, moods [{t, mood}] and eyes ("camera", another person\'s id or name, or "ahead"); any beat takes mood; hands "still" keeps the hands down while talking',
        note: 'direct_person gives a person, toon or blocky in a 3D world a plan of beats: no keyframes, feet planted at any pace; the 2D figure steps with its presets' },
    }),
    render_frame: async a => { const t = Math.max(0, Math.min(S.dur, beatTime(a.time ?? time))); await Reactive.ready(); await Fonts.ready(S.layers); await seekVideos(t);
      return { ok: true, time: t, png: frameURL(t, +a.width || 540) }; },
    render_frames: async a => {   // contact sheet of several moments, so an agent can see motion in one image
      await Reactive.ready(); await Fonts.ready(S.layers);
      const n = Math.max(2, Math.min(16, +a.count || 8)), ts = a.times?.length ? a.times.map(beatTime) : Array.from({ length: n }, (_, i) => i * S.dur / (n - 1) * .999);
      const cols = Math.min(4, ts.length), rows = Math.ceil(ts.length / cols), cw = Math.min(360, +a.width || 300), chh = Math.round(cw * S.h / S.w);
      const sh = document.createElement('canvas'); sh.width = cols * (cw + 6) - 6; sh.height = rows * (chh + 24) - 6; const g = sh.getContext('2d');
      g.fillStyle = '#111'; g.fillRect(0, 0, sh.width, sh.height);
      const oc = document.createElement('canvas'); oc.width = cw; oc.height = chh;
      for (const [i, t] of ts.entries()) { await seekVideos(t); renderScene(oc.getContext('2d'), t, cw / S.w);
        const x = (i % cols) * (cw + 6), y = Math.floor(i / cols) * (chh + 24); g.drawImage(oc, x, y + 18);
        g.fillStyle = '#ddd'; g.font = '12px ui-monospace, Menlo, monospace'; g.fillText(`${t.toFixed(2)}s`, x + 4, y + 13); }
      return { ok: true, times: ts.map(round), png: sh.toDataURL('image/png') };
    },
    add_layer: a => {
      if (!PROPS[a.type] || ['image', 'video', 'model', 'group'].includes(a.type)) throw new Error(`type must be one of ${Object.keys(PROPS).filter(t => !['image', 'video', 'model', 'group'].includes(t)).join(', ')}`);
      const props = a.props || {}; for (const p in props) if (!PROPS[a.type].includes(p)) throw new Error(`${a.type} layers have no "${p}"`);
      const scene = Object.fromEntries(Object.entries(props).filter(([p]) => Physics.SCENE.includes(p)));
      for (const p in scene) delete props[p];
      const N = NEW_LAYER[a.type], { name: _, ...base } = (typeof N === 'function' ? N() : N) || {};
      // particles of another kind start from that kind's own look and motion
      const kindName = a.type === 'particles' && Particles.PRESETS[props.ptKind] ? (Object.assign(base, Particles.PRESETS[props.ptKind]), Particles.KINDS.find(k => k[0] === props.ptKind)[1]) : null;
      const L = makeLayer(a.type, { ...base, ...props }, a.name || kindName || _);
      for (const [p, v] of Object.entries(scene)) S[p] = p === 'walls' ? String(v) : +v;
      if (a.in != null) L.in = beatTime(a.in); if (a.out != null) L.out = beatTime(a.out);
      sel = L.id; return done(`added ${L.type} "${L.name}"`, { id: L.id });
    },
    add_world: a => {
      if (a.scene && !World.PRESETS[a.scene]) throw new Error(`scene must be one of ${Object.keys(World.PRESETS).join(', ')}`);
      const props = a.props || {}; for (const p in props) if (!PROPS.world.includes(p)) throw new Error(`world layers have no "${p}"`);
      if (props.objects != null && !Array.isArray(props.objects)) throw new Error('objects must be a list of props');
      const L = addWorld(a.scene || ''); if (a.name) L.name = String(a.name);
      for (const [p, v] of Object.entries(props)) { delete L.keys[p]; L.p[p] = keyValue(p, v); }
      return done(`added the 3D world "${L.name}"`, { id: L.id });
    },
    add_model: async a => {
      const format = R3D.modelFormat(a.file || ''); if (!format) throw new Error('the file must be .glb, .gltf, .fbx, .obj or .stl');
      const props = a.props || {}; for (const p in props) if (!PROPS.model.includes(p)) throw new Error(`model layers have no "${p}"`);
      const blob = await (await fetch(a.src)).blob(), ids = await addAssets([new File([blob], a.file, { type: R3D.MODEL_TYPES[format] })]);
      if (!ids.length) throw new Error(`could not add ${a.file}`);
      // a model with no skeleton, to be given one so it can be posed (static/autorig.js)
      if (a.rig) S.assets[ids[0]].rig = 'auto';
      addModelLayer(ids[0]); const L = cur(); if (a.name) L.name = String(a.name);
      for (const [p, v] of Object.entries(props)) L.p[p] = keyValue(p, v);
      return done(`added the model "${L.name}"`, { id: L.id, asset: ids[0] });
    },
    add_image: async a => {
      const blob = await (await fetch(a.src)).blob();
      if (!blob.type.startsWith('image/')) throw new Error('that is not an image');
      const ids = await addAssets([new File([blob], a.file || 'image', { type: blob.type })]);
      if (!ids.length) throw new Error(`could not add ${a.file || 'the image'}`);
      addImageLayer(ids[0], a.x ?? undefined, a.y ?? undefined); const L = cur(); if (a.name) L.name = String(a.name);
      return done(`added the image "${L.name}"`, { id: L.id });
    },
    // real footage (Riptide's footage search): downloaded through Riptide, added as a video layer filling the frame,
    // its credit kept with it for the end credits
    add_footage: async a => {
      const q = a.manifest ? `manifest=${encodeURIComponent(a.manifest)}` : `url=${encodeURIComponent(a.url || '')}`;
      const r = await fetch(`/api/footage/file?${q}`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `couldn't get that clip (${r.status})`);
      const blob = await r.blob(), type = blob.type.startsWith('video/') ? blob.type : 'video/mp4';
      const ids = await addAssets([new File([blob], a.file || 'footage', { type })]);
      if (!ids.length) throw new Error('that clip would not open');
      const A = S.assets[ids[0]]; if (a.credit) A.credit = String(a.credit).slice(0, 300);
      if (a.at !== undefined && a.at !== null) time = frame(Math.max(0, +a.at || 0));
      addImageLayer(ids[0]); const L = cur(); if (a.name) L.name = String(a.name);
      if (a.cover !== false) { const k = Math.max(S.w / A.w, S.h / A.h); Object.assign(L.p, { x: S.w / 2, y: S.h / 2, w: Math.round(A.w * k), h: Math.round(A.h * k) }); }
      refresh();
      return done(`added the clip "${L.name}" (${fmtTime(A.dur || 0)})`, { id: L.id, asset: ids[0], seconds: A.dur, credit: A.credit || '' });
    },
    // a Flash file: played, recorded and added as a video layer (with open true, it becomes the whole project)
    add_structure: async a => {
      const blob = await (await fetch(a.src)).blob(), f = new File([blob], a.file || 'build.nbt');
      const id = await Blocks.importFile(f), A = S.assets[id];
      let L = a.layer ? findL({ id: a.layer }) : null;
      if (L && L.type !== 'world') throw new Error(`"${L.name}" is not a 3D world`);
      // a world of its own, the Block world scene with this build in place of its cottage
      if (!L) { L = addWorld('blocks'); const P = L.p.objects.find(o => o.type === 'structure'); P.asset = id; P.demo = ''; P.name = A.name;
        // on a grassy floor, the figure just in front of it, the camera stood back enough to see it whole
        // a build that fits stands on the floating island; a bigger one on a grassy floor
        const [X, Y, Z] = A.size; P.at = [0, 0, 0];
        if (X <= 20 && Z <= 20) L.p.objects.unshift({ type: 'structure', name: 'Island', at: [0, -11, 0], demo: 'island', block: 1 });
        else { L.p.ground = 'floor'; L.p.groundColor = '#5f8f3a'; }
        World.ensureIds(L.p.objects);
        const fig = L.p.objects.find(o => o.type === 'blocky'); if (fig) { fig.at = [Math.min(3, X / 4), 0, Z / 2 + 2.5]; fig.turn = [0, 30, 0]; }
        const cam = L.p.objects.find(o => o.type === 'camera'), d = Math.max(X, Y, Z) * 1.1 + 8, look = [0, Y * .35, 0];
        if (cam) { cam.at = [d * .55, Y * .5 + 3, Z / 2 + d * .8]; const dx = look[0] - cam.at[0], dy = look[1] - cam.at[1], dz = look[2] - cam.at[2];
          cam.turn = [Math.round(Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI), Math.round(Math.atan2(-dx, -dz) * 180 / Math.PI), 0]; }
        const cl = L.p.objects.find(o => o.type === 'blockclouds'); if (cl) cl.height = Math.max(34, Y + 20); }
      else { const P = { type: 'structure', asset: id, name: A.name, at: a.at || [0, 0, 0], block: a.block || 1 }; (L.p.objects ||= []).push(P); World.ensureIds(L.p.objects); }
      World.version++; refresh();
      return done(`built "${A.name}" (${A.size.join(' × ')} blocks, ${A.blocks} placed) in "${L.name}"`, { id: L.id, asset: id, size: A.size, blocks: A.blocks });
    },
    add_swf: async a => {
      const f = new File([await (await fetch(a.src)).blob()], a.file || 'movie.swf', { type: 'application/x-shockwave-flash' });
      if (a.open) { await openSwf(f, true); const L = S.layers[0]; if (!L) throw new Error(`could not open ${f.name}`); return done(`opened ${f.name}`, { id: L.id, w: S.w, h: S.h, dur: S.dur }); }
      const got = await swfAsset(f, true); if (!got) throw new Error(`could not bring in ${f.name}`);
      addImageLayer(got.id, a.x ?? undefined, a.y ?? undefined); const L = cur(); if (a.name) L.name = String(a.name);
      return done(`added the Flash file "${L.name}" as a video`, { id: L.id, dur: S.assets[got.id].dur });
    },
    // follow another layer (parenting), or stop following: it keeps its place at the playhead either way
    link_layer: a => {
      const L = findL(a), to = a.to ?? a.follow ?? null, P = to == null || to === '' || to === false ? null : S.layers.find(l => String(l.id) === String(to)) || S.layers.find(l => l.name === String(to));
      if (to != null && to !== '' && to !== false && !P) throw new Error(`No layer ${JSON.stringify(to)} to follow. Call get_project for ids.`);
      if (!linkable(L)) throw new Error(`"${L.name}" cannot follow another layer (cameras and 3D things move on their own)`);
      setLink(L, P, a.time != null ? beatTime(a.time) : time); refresh();
      const o = state(L, time);
      return done(P ? `"${L.name}" follows "${P.name}": it moves, turns and grows with it` : `"${L.name}" follows nothing now`,
        { id: L.id, follows: P ? P.id : null, own: { x: round(L.p.x), y: round(L.p.y), rotation: round(L.p.rotation || 0), scale: round(L.p.scale ?? 1) }, on_canvas: { x: round(o.x), y: round(o.y), rotation: round(o.rotation || 0) } });
    },
    update_layer: a => {
      const L = findL(a), t = a.time != null ? beatTime(a.time) : time, props = a.props || {};
      if(L.type==='page'&&props.pageId!==undefined){if(a.keyframe)throw new Error('The source sequence cannot be animated.');if(props.pageId)Nest.validatePlacement(props.pageId);}
      for (const [p, v] of Object.entries(props)) {
        checkProp(L, p);
        if (fixed(L, p)) throw new Error(`"${L.name}" has its ${FIX_NAME[FIX_OF[p]].toLowerCase()} locked: unlock it first (lock_${FIX_OF[p] === 'pos' ? 'position' : FIX_OF[p] === 'w' ? 'width' : 'height'}: false)`);
        if (p === 'name') { L.name = String(v); continue; }
        if (Physics.SCENE.includes(p)) { S[p] = p === 'walls' ? String(v) : +v; continue; }
        if (p === 'phys' && v === 'falls' && props.physAt == null && !L.p.physAt) L.p.physAt = t;
        if (a.keyframe || L.keys[p]?.length) setKey(L, p, t, v, easeOK(a.ease) || 'easeInOut');
        else { if (p === 'text' && L.p.marks?.length && typeof Marks !== 'undefined') L.p.marks = Marks.shift(L.p.marks, L.p.text, String(v));
          if (p === 'size' && L.p.marks?.some(m => +m.size > 0) && +L.p.size > 0 && +v > 0) { const f = +v / +L.p.size; for (const m of L.p.marks) if (+m.size > 0) m.size = Math.round(m.size * f * 100) / 100; }
          L.p[p] = keyValue(p, v); }
      }
      if (a.name) L.name = String(a.name);
      if (a.in !== undefined) L.in = a.in == null ? undefined : beatTime(a.in);
      if (a.out !== undefined) L.out = a.out == null ? undefined : beatTime(a.out);
      if (a.hidden != null) L.hidden = !!a.hidden; if (a.locked != null) L.locked = !!a.locked;
      if (a.solo != null) { if (a.solo) L.solo = true; else delete L.solo; syncAudio(); }
      for (const [arg, which] of [['lock_position', 'pos'], ['lock_width', 'w'], ['lock_height', 'h']])
        if (a[arg] != null && !!a[arg] !== !!L.fix?.[which]) { L.fix = { ...L.fix, [which]: !!a[arg] }; if (!Object.values(L.fix).some(Boolean)) delete L.fix; }
      if (a.blend) { const b = a.blend === 'normal' ? 'source-over' : a.blend; if (!BLENDS.some(x => x[0] === b)) throw new Error('unknown blend mode'); L.blend = b === 'source-over' ? undefined : b; }
      return done(`updated "${L.name}"`);
    },
    set_keyframes: a => {
      const L = findL(a); checkProp(L, a.prop); if (!ANIM.includes(a.prop)) throw new Error(`"${a.prop}" cannot be animated`);
      if (fixed(L, a.prop)) throw new Error(`"${L.name}" has its ${FIX_NAME[FIX_OF[a.prop]].toLowerCase()} locked: unlock it first`);
      if (a.replace) delete L.keys[a.prop];
      for (const k of a.keys || []) setKey(L, a.prop, Math.max(0, beatTime(k.t)), k.v, easeOK(k.ease) || 'easeInOut');
      return done(`set ${(a.keys || []).length} keyframes on ${L.name}.${a.prop}`);
    },
    follow_music: async a => {
      const L = findL(a);
      if (a.clear) { if (a.prop) L.react = (L.react || []).filter(r => r.prop !== a.prop); else delete L.react;
        if (!L.react?.length) delete L.react; return done(`"${L.name}" ${a.prop ? `${a.prop} no longer follows` : 'no longer follows'} the music`); }
      checkProp(L, a.prop); if (!ANIM.includes(a.prop) || COLORS.includes(a.prop)) throw new Error(`"${a.prop}" is not a number that can follow the music`);
      if (!Reactive.BANDS.some(b => b[0] === a.band)) throw new Error(`band must be one of ${Reactive.BANDS.map(b => b[0]).join(', ')}`);
      let source = 'mix';
      if (a.source === 'mic' || a.source === 'microphone') source = 'mic';
      else if (a.source && a.source !== 'mix') { const T = tracks().find((T, i) => T.id === a.source || T.name === a.source || String(i + 1) === String(a.source));
        if (!T) throw new Error(`no audio track "${a.source}"`); source = T.id; }
      L.react = (L.react || []).filter(r => r.prop !== a.prop);
      Reactive.add(L, a.prop, a.band, +a.amount || 0, source, a.smooth == null ? undefined : +a.smooth);
      await Reactive.ready();
      return done(`"${L.name}" ${a.prop} follows the ${a.band}${source === 'mic' ? ' of the microphone, live' : source !== 'mix' ? ` of ${tracks().find(T => T.id === source).name}` : ''}`);
    },
    delete_keyframes: a => {
      const L = findL(a), props = a.prop ? [a.prop] : Object.keys(L.keys); let n = 0;
      for (const p of props) { const ks = L.keys[p] || [], keep = a.time == null ? [] : ks.filter(k => !near(k.t, +a.time));
        n += ks.length - keep.length; if (!keep.length && ks.length) { L.p[p] = val(L, p, a.time ?? time); delete L.keys[p]; } else L.keys[p] = keep; }
      return done(`deleted ${n} keyframes on ${L.name}`);
    },
    delete_layer: a => { const L = findL(a); S.layers = S.layers.filter(l => l !== L); if (sel === L.id) sel = null; return done(`deleted "${L.name}"`); },
    reorder_layer: a => { const L = findL(a); if (['front', 'back', 'up', 'down'].includes(a.to)) arrange(L, a.to);
      else { const i = S.layers.indexOf(L); S.layers.splice(i, 1); S.layers.splice(Math.max(0, Math.min(S.layers.length, +a.to)), 0, L); }
      return done(`moved "${L.name}"`); },
    apply_preset: a => { const L = findL(a), all = Object.assign({}, ...Object.values(PRESETS));
      if (!all[a.preset]) throw new Error(`Unknown preset. Valid: ${Object.keys(all).join(', ')}`);
      if (a.time != null) time = Math.max(0, Math.min(S.dur, +a.time)); applyPreset(L, a.preset); return { ok: true, message: `applied ${a.preset} to ${L.name}` }; },
    set_composition: a => {
      if (a.width || a.height) resizeComp(+a.width || S.w, +a.height || S.h, a.scale_content === false ? 'keep' : 'fit');
      if (a.background) S.bg = String(a.background); if (a.name) projectName = String(a.name);
      if (a.bpm != null) { if (+a.bpm > 0) S.bpm = +a.bpm; else delete S.bpm; }
      if (a.downbeat != null) S.downbeat = +a.downbeat; if (a.beats_per_bar != null) S.beatsPerBar = Math.max(1, Math.round(+a.beats_per_bar));
      if (a.duration) setDuration(beatTime(a.duration)); return done('updated the composition' + (S.bpm ? `: ${S.bpm} bpm, first beat at ${S.downbeat || 0}s` : ''));
    },
    set_playhead: a => { seek(beatTime(a.time || 0)); return { ok: true, time }; },
    select_layers: a => { setSelection((a.layers || []).map(x => findL({ id: x }).id)); refresh(true, false); return done(`selected ${selLayers().length} layer(s)`); },
    align_layers: a => {
      if (a.layers) setSelection(a.layers.map(x => findL({ id: x }).id));
      const how = String(a.how || 'center');
      if (how === 'center') centerOnCanvas('xy');
      else if (how === 'center_x' || how === 'center_y') centerOnCanvas(how.slice(-1));
      else if (how === 'distribute_x' || how === 'distribute_y') distribute(how.slice(-1));
      else if (ALIGN_NAMES[how]) alignLayer(how, a.relative_to === 'canvas');
      else throw new Error(`unknown "how": ${how}. Use center, center_x, center_y, left, right, top, bottom, hcenter, vcenter, distribute_x, distribute_y`);
      return done(`${how}: ${selLayers().map(l => l.name).join(', ')}`);
    },
    select_layer: a => { sel = a.id == null ? null : findL(a).id; refresh(true, false); return { ok: true }; },
    // groups and frames: a frame is a group with a box of its own that clips its layers and can lay them out
    group_layers: a => {
      const ids = (a.layers || []).map(x => findL({ id: x }).id); if (ids.length < (a.frame ? 1 : 2)) throw new Error(a.frame ? 'give at least one layer to frame' : 'give at least two layers to group');
      setSelection(ids);
      for (const [k, list] of Object.entries(FRAME_CHOICES)) if (a[k] != null && !list.some(c => c[0] === a[k])) throw new Error(`${k} must be one of ${list.map(c => c[0]).join(', ')}`);
      const o = {}; for (const k of FRAMEP) if (a[k] != null) o[k] = a[k];
      let G; if (a.frame || a.layout && a.layout !== 'none') G = frameSelection(o);
      else { if (selLayers().some(L => L.type === 'group' || L.parent != null)) throw new Error('groups cannot go inside groups yet'); groupSelection(); G = cur(); }
      if (!G || G.type !== 'group') throw new Error('could not group those layers');
      if (a.name) G.name = String(a.name); layoutFrames(time);
      return done(`${G.p.frame ? 'framed' : 'grouped'} ${groupKids(G).length} layers as ${G.name}`, { id: G.id, name: G.name, box: { x: round(G.p.x), y: round(G.p.y), w: round(G.p.w), h: round(G.p.h) } });
    },
    // a group's own time: where its layers start, how fast and how often over they play, or keyed time
    set_group_time: a => {
      let G = findL({ id: a.group }); if (G.type !== 'group') G = groupOf(G) || G;
      if (G.type !== 'group') throw new Error(`${G.name} is not a group: group its layers first (group_layers)`);
      if (a.reset) { G.p.gstart = 0; G.p.gspeed = 100; G.p.gloop = 0; delete G.keys.gtime; }
      if (a.start != null) G.p.gstart = +a.start;
      if (a.speed != null) { if (!(+a.speed >= 0)) throw new Error('speed is a percent, 0 or more'); G.p.gspeed = +a.speed; }
      if (a.loop != null) G.p.gloop = Math.max(0, +a.loop);
      if (Array.isArray(a.time_keys)) { delete G.keys.gtime; for (const k of a.time_keys) setKey(G, 'gtime', beatTime(k.at ?? k.t), +k.time, k.ease); }
      refresh();
      const at = t => Math.round(innerTime(G, t) * 1000) / 1000;
      return done(timedGroup(G) ? `${G.name} keeps its own time` : `${G.name} plays on the project's time`, { id: G.id, start: G.p.gstart || 0, speed: G.p.gspeed ?? 100, loop: G.p.gloop || 0,
        keyed: !!G.keys.gtime?.length, inner_time_now: at(time), inner_time_at_out: at(lout(G)) });
    },
    ungroup_layers: a => { setSelection([findL(a).id]); const n = selLayers()[0]; if (n.type !== 'group' && n.parent == null) throw new Error(`${n.name} is not in a group`); ungroup(); return done(`ungrouped: ${selLayers().map(l => l.name).join(', ')}`); },
    // beats (beat.js): markers on the kicks of the music, and a hit on every beat marker
    find_beats: async () => { await findBeats(); return { ok: true, beats: beatMarks().map(m => m.t) }; },
    beat_hit: a => { if (!HITS[a.hit] && a.hit !== 'Flash') throw new Error(`unknown hit. Use one of: ${[...Object.keys(HITS), 'Flash'].join(', ')}`);
      if (a.hit !== 'Flash') sel = findL(a).id; hitBeats(a.hit); return { ok: true }; },
    add_marker: a => { const at = beatTime(a.time); addMarker(at); const m = S.markers.find(x => near(x.t, frame(at))); if (m && a.label) m.label = String(a.label); refresh(); return { ok: true }; },
    // audio: tracks of clips. Clip and track ids come from get_project; a track can also be named or given as a 1-based number.
    add_audio: async a => {
      if (!a.src) throw new Error('pass an audio file');
      const T = a.track != null ? findTrack(a.track) : null;
      const c = await addSound(String(a.name || 'audio'), a.src, a.start != null ? beatTime(a.start) : 0, T?.id);
      if (!c) throw new Error('could not decode that audio file');
      if (a.fade_in != null || a.fade_out != null) { c.fadeIn = +a.fade_in || 0; c.fadeOut = +a.fade_out || 0; clampFades(c); syncAudio(); }
      const [TT] = findClip(c.id);
      return done(`added ${S.sounds[c.sound].name} as clip ${c.id} on track "${TT.name}" (${TT.id}) at ${c.start}s, ${round(c.len)}s long`, { clip: c.id, track: TT.id });
    },
    update_audio_clip: a => {
      const [T, c] = findClip(String(a.clip)); if (!c) throw new Error(`no audio clip "${a.clip}". Clips: ${allClips().map(([, x]) => x.id).join(', ') || 'none'}`);
      const sd = soundDur(c);
      if (a.source_start != null) { const ni = Math.max(0, Math.min(sd - 1 / FPS, +a.source_start)); c.in = ni; c.len = Math.min(c.len, sd - ni); }
      if (a.start != null) c.start = Math.max(0, +a.start);
      if (a.length != null) c.len = Math.max(1 / FPS, Math.min(sd - c.in, +a.length));
      if (a.fade_in != null) c.fadeIn = Math.max(0, +a.fade_in);
      if (a.fade_out != null) c.fadeOut = Math.max(0, +a.fade_out);
      clampFades(c);
      // the level line: [[time on the timeline, percent], ...] (an empty list takes it off), or one level for all of it
      if (a.volume != null) c.vk = [{ s: c.in, v: Math.max(0, Math.min(1, +a.volume / 100)) }];
      if (a.volume_points != null) { const pts = [].concat(a.volume_points);
        if (!pts.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))) throw new Error('volume_points: a list of [seconds on the timeline, percent] pairs');
        c.vk = pts.map(([t, v]) => ({ s: +(c.in + (t - c.start)).toFixed(3), v: Math.max(0, Math.min(1, v / 100)) })).sort((x, y) => x.s - y.s); if (!c.vk.length) delete c.vk; }
      // its own pan, -100 (left) to 100 (right), or pan points [[time on the timeline, pan], ...] (an empty list takes them off)
      if (a.pan != null) { if (!Number.isFinite(+a.pan)) throw new Error('pan: -100 (left) to 100 (right)'); c.pan = Math.max(-100, Math.min(100, +a.pan)); if (!c.pan) delete c.pan; delete c.pk; }
      if (a.pan_points != null) { const pts = [].concat(a.pan_points);
        if (!pts.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))) throw new Error('pan_points: a list of [seconds on the timeline, pan from -100 to 100] pairs');
        c.pk = pts.map(([t, v]) => ({ s: +(c.in + (t - c.start)).toFixed(3), v: Math.max(-1, Math.min(1, v / 100)) })).sort((x, y) => x.s - y.s); if (!c.pk.length) delete c.pk; else delete c.pan; }
      if (a.track != null) { const NT = findTrack(a.track); if (NT !== T) { T.clips = T.clips.filter(x => x !== c); NT.clips.push(c); } }
      syncAudio(true);
      return done(`clip ${c.id}: ${round(c.start)}s to ${round(c.start + c.len)}s, fade in ${c.fadeIn}s, fade out ${c.fadeOut}s`);
    },
    split_audio: a => {
      if (a.time != null) time = Math.max(0, Math.min(S.dur, +a.time));
      if (a.clip != null && !findClip(String(a.clip))[1]) throw new Error(`no audio clip "${a.clip}"`);
      if (!splitAudio(a.clip != null ? String(a.clip) : null)) throw new Error('no audio clip under that time');
      return done(`split audio at ${round(time)}s`);
    },
    delete_audio_clip: a => { if (!findClip(String(a.clip))[1]) throw new Error(`no audio clip "${a.clip}"`); deleteClip(String(a.clip)); return done(`deleted clip ${a.clip}`); },
    export_lut: a => {
      const L = a?.id != null || a?.name != null ? findL(a) : cur(); if (!L) throw new Error('give id: the layer whose look to save (its id or name)');
      const N = Math.round(+a?.size || 33); if (!(N >= 2 && N <= 65)) throw new Error('size: 2 to 65 points a side (33 is usual)');
      const r = lookLUT(L, a?.time ?? time, N); return { ok: true, text: r.text, size: r.size, left_out: r.left_out };
    },
    set_audio_track: a => {
      const T = findTrack(a.track);
      if (a.delete) { S.audioTracks = tracks().filter(x => x !== T); syncAudio(); return done(`deleted track ${T.name}`); }
      if (a.name != null) T.name = String(a.name);
      if (a.volume != null) T.volume = Math.max(0, Math.min(1, +a.volume));
      if (a.muted != null) T.muted = !!a.muted;
      if (a.solo != null) { if (a.solo) T.solo = true; else delete T.solo; }
      if (a.pan != null) { const v = Math.round(+a.pan); if (!Number.isFinite(v)) throw new Error('pan: -100 (all left) to 100 (all right)'); T.pan = Math.max(-100, Math.min(100, v)); if (!T.pan) delete T.pan; }
      syncAudio(); return done(`track ${T.name}: volume ${T.volume ?? 1}${T.pan ? `, pan ${T.pan}` : ''}${T.muted ? ', muted' : ''}`);
    },
    insert_time: a => {
      // open a gap: everything at or after `at` moves later by `seconds` (keyframes, layer starts/ends, markers);
      // layers that span `at` simply last longer, holding their values through the gap
      const at = +a.at, d = +a.seconds;
      if (!(at >= 0) || !(d > 0)) throw new Error('at must be >= 0 and seconds > 0');
      const e = 1e-6; let keys = 0, layers = 0;
      for (const L of S.layers) {
        for (const ks of Object.values(L.keys)) for (const k of ks) if (k.t >= at - e) { k.t = frame(k.t + d); keys++; }
        let moved = false;
        if (L.in != null && L.in >= at - e) { L.in = frame(L.in + d); moved = true; }
        if (L.out != null && L.out > at + e) { L.out = frame(L.out + d); moved = true; }
        if (moved) layers++;
      }
      for (const m of S.markers || []) if (m.t >= at - e) m.t = frame(m.t + d);
      for (const [, c] of allClips()) if (c.start >= at - e) c.start = frame(c.start + d);
      S.dur = +(S.dur + d).toFixed(3); refresh();
      return { ok: true, message: `inserted ${d}s at ${at}s: moved ${keys} keyframes and ${layers} layers; duration is now ${S.dur}s` };
    },
    undo: () => { undoRedo(-1); return { ok: true }; },
    redo: () => { undoRedo(1); return { ok: true }; },
    get_project_json: () => JSON.parse(JSON.stringify({ ...S, assets: Object.fromEntries(Object.entries(S.assets || {}).map(([id, a]) => [id, { ...a, src: undefined }])) })),
    // another window is taking this session: keep its work, then close (or, if a window cannot close itself, move
    // on to a new empty session)
    hand_over: async () => { await Keep.save(); setTimeout(() => { window.close();
      setTimeout(() => { location.href = `${location.pathname}?window=${crypto.randomUUID().slice(0, 8)}`; }, 300); }, 50);
      return { ok: true, handed: true }; },
    new_project: a => { S = { w: +a.width || defaultSize().w, h: +a.height || defaultSize().h, bg: a.background || '#ffffff', dur: +a.duration || 5, layers: [], assets: {}, markers: [], ...(a.fps != null && typeof Rates !== 'undefined' ? { fps: Rates.name(Rates.exact(a.fps)) } : {}) };
      projectName = a.name || 'Untitled'; fileHandle = null; sel = null; selKey = null; selKeys = []; time = 0; return done('started a new project'); },
  };

  // This window, one of any number open: agents and Flash reach it by its id or its project's name, and otherwise
  // reach the window last used. A window opened for them (?window=…) starts the project they asked for.
  // the server's own copy of the editor (static/remote.js) is not a window agents work in
  if (new URLSearchParams(location.search).get('renderhost') === '1') return { ops };
  const here = new URLSearchParams(location.search), windowId = (here.get('window') || crypto.randomUUID().slice(0, 8)).slice(0, 64);
  // a link to a shared project (together.js) keeps its room in the address until the window has joined it
  const keepQ = ['room', 'k'].filter(q => here.get(q)).map(q => `&${q}=${encodeURIComponent(here.get(q))}`).join('');
  if (here.get('window')) {
    if (here.has('name')) projectName = here.get('name') || 'Untitled';
    if (here.has('name') || here.has('width')) setTimeout(() => { ops.new_project({ name: here.get('name') || 'Untitled', width: here.get('width'),
      height: here.get('height'), duration: here.get('duration'), background: here.get('background') || undefined });
      // started: from now on this window's address is just its session, so a reload or a swap back keeps its work
      history.replaceState(null, '', `${location.pathname}?window=${encodeURIComponent(windowId)}${location.hash}`); });
  } else history.replaceState(null, '', `${location.pathname}?window=${windowId}${keepQ}${location.hash}`);
  let saidName = null, saidLayers = -1, saidShared = '';
  // its name, whether it is the one in use, and how many layers it has (none: an empty window, free for new work)
  const hello = used => { const layers = S.layers.length, shared = typeof Together !== 'undefined' ? Together.agentInfo() : null, agentHash = typeof Together !== 'undefined' ? Together.agentHash() : null, sig = JSON.stringify([shared,agentHash]); if (!used && saidName === projectName && saidLayers === layers && saidShared === sig) return; saidName = projectName; saidLayers = layers; saidShared = sig;
    fetch('/api/live/hello', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ window: windowId, name: projectName, used, layers, shared, agentHash }) }).catch(() => {}); };
  addEventListener('focus', () => hello(true));
  let lastUsed = 0;
  addEventListener('pointerdown', () => { if (Date.now() - lastUsed > 2000) { lastUsed = Date.now(); hello(true); } }, true);
  setInterval(() => hello(false), 3000);
  let es = null, retry = 0;
  // this page, as against a reload of it: its goodbye ends only its own connection
  const pageId = crypto.randomUUID().slice(0, 12);
  addEventListener('pagehide', () => { es?.close();
    navigator.sendBeacon?.('/api/live/bye', new Blob([JSON.stringify({ window: windowId, page: pageId })], { type: 'application/json' })); });
  function connect() {
    es = new EventSource(`/api/live/events?window=${encodeURIComponent(windowId)}&name=${encodeURIComponent(projectName)}&page=${pageId}`); saidName = projectName;
    es.onopen = () => { retry = 0; $('#live').classList.add('on'); $('#live').title = 'Live link on: agents connected through the Riptide MCP server can see and edit this project'; };
    es.onerror = () => {
      $('#live').classList.remove('on'); $('#live').title = 'Live link offline (is server.py running?)';
      // the browser gives up for good on some failures (e.g. the server restarting); keep trying with backoff
      if (es.readyState === EventSource.CLOSED) { es.close(); setTimeout(connect, Math.min(10000, 1000 * 2 ** retry++)); }
    };
    es.onmessage = async m => {
      const msg = JSON.parse(m.data);
      if (msg.notice === 'wants') { Sessions.wants(msg.window, msg.name, msg.by); return; }
      const { id, op, args } = msg; let result;
      $('#live').classList.add('busy');
      try {
        // Shared projects are never the implicit/last-used target of a regular MCP tool.
        if (typeof Together !== 'undefined' && Together.room()) {
          if (op !== 'shared_project' || msg.explicitWindow !== windowId) throw new Error('This is a shared project. Use shared_project with its exact window, room, revision, sequence and private MCP code.');
          result = await Together.agentEdit(args || {}, (name, a) => { if (!ops[name]) throw new Error('Unknown shared operation'); return ops[name](a); });
        } else {
          if (op === 'shared_project') throw new Error('This window is not in the requested shared project.');
          if (!ops[op]) throw new Error(`Unknown operation "${op}"`); if (playing && op !== 'get_project' && !op.startsWith('call_')) togglePlay(); result = await ops[op](args || {}); } }
      catch (e) { result = { ok: false, error: e.message }; }
      $('#live').classList.remove('busy');
      fetch(`/api/live/result/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(result ?? { ok: true }) });
    };
  }
  connect();
  addEventListener('focus', () => { if (es.readyState === EventSource.CLOSED) { retry = 0; connect(); } });
  return { ops };
})();
// Tidy up for agents (tidyUp is above)
LIVE.ops.tidy_up = a => { const ids = a?.layers ? [].concat(a.layers) : null; const ls = ids ? ids.map(v => { const L = S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v); if (!L) throw new Error(`No layer ${v}`); return L; }) : undefined;
  if (a?.gap != null && !(+a.gap >= 0)) throw new Error('gap is px, 0 or more'); const r = tidyUp(a?.gap, ls); if (!r) throw new Error('Give two or more layers to tidy up'); commit(); return { ok: true, message: `tidied ${r.layers} layers into ${r.rows} row(s) of up to ${r.columns}`, ...r }; };

// ---------- start ----------
// collapsible inspector sections (remembered per section name)
const closedSecs = new Set();
document.addEventListener('click', e => { const h = e.target.closest('.sech'); if (!h || h.classList.contains('nocollapse')) return;
  const s = h.parentElement, k = h.textContent; s.classList.toggle('closed'); closedSecs[s.classList.contains('closed') ? 'add' : 'delete'](k);
  if (!s.classList.contains('closed')) { s.classList.add('opening'); setTimeout(() => s.classList.remove('opening'), 260); } });
new MutationObserver(() => document.querySelectorAll('.sech').forEach(h => { if (closedSecs.has(h.textContent)) h.parentElement.classList.add('closed'); }))
  .observe($('#props'), { childList: true });
// ---------- this window's work, kept across a reload ----------
// Each window has its own id in its address (?window=…), which a reload keeps. What is open in it is saved to
// IndexedDB under that id a moment after each change (the project, its video files and sounds, the file name and
// whether it was saved), and a reload of the same window opens it again, unsaved changes and all. A new window,
// or one opened for an agent's new project, starts fresh. Kept for two weeks.
const Keep = (() => {
  const here = new URLSearchParams(location.search), id = here.get('window');
  // every window keeps its work; one opened for a new project (?name=…) starts with that, not with what it kept
  const on = !!id && here.get('renderhost') !== '1' && 'indexedDB' in window, fresh = here.has('name') || here.has('width');
  const DAYS = 14;
  let db = null, timer = 0, ready = false;
  // WebKit (Safari, the Mac app) can leave an open hanging after the page navigates, as on a session swap: give up
  // after a moment, and try afresh next time, so nothing waits on it forever
  const open = () => db || (db = new Promise((ok, no) => {
    const r = indexedDB.open('riptide-keep', 1); let late = false;
    const t = setTimeout(() => { late = true; db = null; no(new Error('IndexedDB did not open')); }, 1500);
    r.onupgradeneeded = () => r.result.createObjectStore('windows');
    r.onsuccess = () => { clearTimeout(t); if (late) r.result.close(); else ok(r.result); };
    r.onerror = () => { clearTimeout(t); db = null; no(r.error); };
  }));
  const run = async (mode, fn) => { const d = await open(); return new Promise((ok, no) => {
    const t = d.transaction('windows', mode), r = fn(t.objectStore('windows'));
    t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error);
    t.onabort = () => no(t.error || new Error('IndexedDB transaction aborted')); }); };
  async function save() {
    if (!on || !ready) return;
    const sounds = {};
    for (const sid of retainedSoundIds(hist.slice(Math.max(0, hi - 50), hi + 11))) {
      if (SND[sid] && !SND[sid].startsWith('blob:')) sounds[sid] = SND[sid];
    }
    const kept = retainedVideoIds(hist.slice(Math.max(0, hi - 50), hi + 11));
    const videos = {}; for (const [vid, b] of Object.entries(VBLOB)) if (kept.has(vid)) videos[vid] = b;
    // Capture the real project before any asynchronous storage work. A guide
    // may switch S to a demo while IndexedDB is opening or writing.
    const pending = Object.entries(VLOAD).filter(([vid]) => S.assets?.[vid]);
    const keptProject = pending.length ? { ...S, assets: { ...S.assets, ...Object.fromEntries(pending.map(([vid, v]) => [vid, { ...S.assets[vid], src: v.src }])) } } : S;
    const pendingVideos = Object.fromEntries(Object.entries(VLOAD).filter(([vid]) => kept.has(vid) && !S.assets?.[vid]).map(([vid, v]) => [vid, v.src]));
    const record = { at: Date.now(), project: JSON.stringify(keptProject), name: projectName, dirty, time, sounds, videos, pendingVideos,
      layers: S.layers.length, step: stepSig(hist[hi]) };
    const versions = typeof HistoryPanel !== 'undefined' ? await HistoryPanel.pack(false) : null;
    try { await run('readwrite', st => st.put({ ...record, versions }, id)); }
    catch (e) { console.warn('Could not keep this window\'s project', e); }
    keepSteps();
  }
  // The undo steps are kept too, beside the project: up to 60 around where you are. A step names the pictures and
  // other files in it rather than holding them (see snapshot), so the files they name are kept once, on their own,
  // and written only when that set changes.
  const MARKS = /\uE000([^"]+)"/g, stepSig = h => h ? `${h.length}:${h.slice(-96)}` : '';
  let stepsSaid = '', filesSaid = '', stepsT = 0;
  function keepSteps(now = false) {
    if (!on || !ready) return; clearTimeout(stepsT);
    if (!now) { stepsT = setTimeout(() => keepSteps(true), 1200); return; }
    try {
      const from = Math.max(0, hi - 50), to = Math.min(hist.length, hi + 11), steps = hist.slice(from, to);
      const sig = `${from}:${hi}:${hist.length}:${steps.map(x => x.length).join(',')}:${steps.at(-1)?.slice(-64)}`;
      if (sig !== stepsSaid) { stepsSaid = sig;
        run('readwrite', st => st.put({ at: Date.now(), steps, hi: hi - from }, id + '#steps')).catch(e => console.warn('Could not keep the undo steps', e)); }
      const used = new Set(); for (const h of steps) for (const m of h.matchAll(MARKS)) used.add(m[1]);
      const names = [...used].sort().join('|');
      if (names !== filesSaid) { filesSaid = names; const files = {}; for (const k of used) if (BIG.has(k)) files[k] = BIG.get(k);
        run('readwrite', st => st.put({ at: Date.now(), files }, id + '#files')).catch(e => console.warn('Could not keep the undo steps\' files', e)); }
    } catch (e) { console.warn('Could not keep the undo steps', e); }
  }
  // the kept steps, ending at the project as it was restored
  async function restoreSteps(project) {
    const [rec, kept] = await Promise.all([run('readonly', st => st.get(id + '#steps')).catch(() => null), run('readonly', st => st.get(id + '#files')).catch(() => null)]);
    if (!rec?.steps?.length) return;
    for (const [k, v] of Object.entries(kept?.files || {})) BIG.set(k, v);
    const steps = rec.steps.slice();
    // a step whose files were not kept cannot be undone to: start from the first that can
    let first = 0; steps.forEach((h, n) => { for (const m of h.matchAll(MARKS)) if (!BIG.has(m[1])) first = n + 1; });
    let at = Math.max(0, Math.min(steps.length - 1, +rec.hi || 0));
    if (first > at) return;
    const now = snapshot();
    // the project is that step (kept as it was), or a moment newer: then it becomes the step after the last one kept
    if (project.step && stepSig(steps[at]) === project.step) steps[at] = now; else if (steps[at] !== now) { steps.length = at + 1; steps.push(now); at++; }
    hist = steps.slice(first); hi = at - first; updateHistoryButtons();
  }
  // every session kept in this browser: its id, name, layer count and when it was last saved
  async function list() {
    if (!('indexedDB' in window)) return [];
    try {
      const out = [];
      await run('readonly', st => { const c = st.openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return;
        if (/#(steps|files)$/.test(String(k.key))) { k.continue(); return; }   // a session's undo steps, not a session
        const v = k.value || {}; let layers = v.layers;
        if (layers == null) { try { layers = JSON.parse(v.project).layers.length; } catch { layers = null; } }
        out.push({ id: k.key, name: v.name || 'Untitled', at: v.at || 0, layers }); k.continue(); }; return c; });
      return out;
    } catch { return []; }
  }
  async function forget(key) { try { await run('readwrite', st => st.delete(key)); await run('readwrite', st => st.delete(key + '#steps')); await run('readwrite', st => st.delete(key + '#files')); } catch { /* nothing kept to forget */ } }
  async function restore(quiet = false) {
    if (!on || fresh) return false;
    try {
      const old = Date.now() - DAYS * 864e5;
      run('readwrite', st => { const c = st.openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return; if ((k.value?.at || 0) < old) k.delete(); k.continue(); }; return c; }).catch(() => {});
      let rec; for (let n = 0; ; n++) { try { rec = await run('readonly', st => st.get(id)); break; } catch (e) { if (n >= 2) throw e; } }
      if (!rec || !rec.project) return false;
      const p = JSON.parse(rec.project);
      for (const [sid, src] of Object.entries(rec.sounds || {})) if (p.sounds?.[sid]) p.sounds[sid].src = src;
      loadText(JSON.stringify({ format: 'riptide', version: 3, project: p }), (rec.name || 'Untitled') + '.rip');
      if (rec.versions && typeof HistoryPanel !== 'undefined') HistoryPanel.unpack(rec.versions);
      for (const [sid, src] of Object.entries(rec.sounds || {})) if (!SND[sid] && typeof src === 'string' && !src.startsWith('blob:')) SND[sid] = src;
      if (quiet) { const st = $('#status'); st.textContent = ''; st.classList.remove('show'); }   // a reload says nothing
      for (const [vid, b] of Object.entries(rec.videos || {})) { dropVideoCache(vid); VBLOB[vid] = b; VURL[vid] = URL.createObjectURL(b); }
      for (const [vid, src] of Object.entries(rec.pendingVideos || {})) if (!VBLOB[vid] && !VLOAD[vid]) loadVideoSource(vid, src);
      if (Object.keys(rec.videos || {}).length) { assetSig = ''; refresh(true, false); }
      time = Math.max(0, Math.min(S.dur, +rec.time || 0)); setDirty(!!rec.dirty);
      try { await restoreSteps(rec); } catch (e) { console.warn('Could not bring back the undo steps', e); }
      refresh(true, false);
      if (!quiet) status(`Restored ${projectName}.rip as it was before the reload`);
      return true;
    } catch (e) { console.warn('Could not restore this window\'s project', e); return false; }
  }
  // a moment after a change, and when the page is going away
  function later() { if (!on || !ready) return; clearTimeout(timer); timer = setTimeout(save, 400); }
  // let go of the database as the page goes, so the next page (a session swap) can open it straight away
  addEventListener('pagehide', () => { clearTimeout(timer); keepSteps(true); const d = db; save().finally(() => { d?.then(x => x.close()).catch(() => {}); if (db === d) db = null; }); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); save(); } });
  return { later, save, restore, list, forget, start() { ready = true; },
    stop() { keepSteps(true); ready = false; clearTimeout(timer); clearTimeout(stepsT); }, get on() { return on; } };
})();
// a promise, or what to use instead if it takes longer than MS
const within = (ms, p, instead) => Promise.race([Promise.resolve(p).catch(() => instead), new Promise(ok => setTimeout(() => ok(instead), ms))]);

// ---------- where you are in this window, kept across a reload ----------
// Beside the project (above), each window keeps where you were in it: what is picked, the panel tab, the timeline's
// zoom, scroll and open rows, the 3D view with its camera, Model mode's panels, and a guide part way through. It goes
// to this browser's storage a moment after it changes (a page the browser closes on its own loses nothing), and a
// reload puts it back, so the window comes back as it was, with no splash.
const KeepView = (() => {
  const here = new URLSearchParams(location.search), id = here.get('window');
  const on = !!id && here.get('renderhost') !== '1', KEY = 'riptide.view.' + id, DAYS = 14;
  let kept = null, said = '', wrote = 0, ready = false;
  try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); if (r?.v) kept = r.v; } catch { /* nothing kept */ }
  // views of windows not seen for two weeks go
  try { for (let n = localStorage.length - 1; n >= 0; n--) { const k = localStorage.key(n); if (!k?.startsWith('riptide.view.') || k === KEY) continue;
    const r = JSON.parse(localStorage.getItem(k) || '{}'); if (Date.now() - (r.at || 0) > DAYS * 864e5) localStorage.removeItem(k); } } catch { /* storage blocked */ }
  const v3 = v => v ? [v.x, v.y, v.z].map(n => +n.toFixed(2)) : null;
  function grab() {
    const tl = tlEl(), v = { sel, multi: [...multi], selKey, selKeys, selClip, tab, zoom, rows: [...openRows],
      tl: tl ? [tl.scrollLeft, tl.scrollTop] : null, props: $('#props')?.scrollTop || 0, list: $('#layerList')?.scrollTop || 0 };
    if (typeof SceneEd !== 'undefined' && SceneEd.open_) {
      const a = SceneEd.api, L = SceneEd.layer;
      v.scene = { id: L.id, model: S.model?.id === L.id, part: SceneEd.selectedId, view: a.view === 'film' ? 'film' : 'free',
        cam: v3(a.cam?.position), at: v3(a.orbit?.target), fov: a.cam?.fov };
      if (v.scene.model && typeof Modeler !== 'undefined' && Modeler.on) Object.assign(v.scene, { look: Modeler.view,
        noInsp: document.body.classList.contains('m-no-insp'), noOutl: document.body.classList.contains('m-no-outl') });
    }
    if (typeof Guides !== 'undefined') { v.guide = Guides.coach.where; v.demo = Guides.demoId; }
    return v;
  }
  function write(force = false) {
    if (!on || !ready) return;
    let j; try { j = JSON.stringify(grab()); } catch { return; }
    if (!force && j === said && Date.now() - wrote < 5000) return;
    said = j; wrote = Date.now();
    try { localStorage.setItem(KEY, `{"at":${wrote},"v":${j}}`); } catch { /* storage full: the project is still kept */ }
  }
  // the 3D view, once the scene editor (or Model mode) has drawn it
  function aim(w) {
    if (!w || typeof SceneEd === 'undefined') return;
    if (w.model) { if (typeof Modeler !== 'undefined' && Modeler.on) Modeler.aim({ view: w.look, cam: w.cam, at: w.at, fov: w.fov, noInsp: w.noInsp, noOutl: w.noOutl }); }
    else { const L = S.layers.find(l => l.id === w.id && l.type === 'world'); if (!L) return;
      if (!SceneEd.open_) SceneEd.open(L);
      const a = SceneEd.api; if (a.cam && w.cam && w.at) { if (+w.fov) { a.cam.fov = +w.fov; a.cam.updateProjectionMatrix(); } a.cam.position.set(...w.cam); a.orbit.target.set(...w.at); a.orbit.update(); }
      if (w.view === 'film') SceneEd.setView('film'); }
    if (w.part && SceneEd.api.findNode?.(w.part)) SceneEd.select(w.part);
    SceneEd.redraw();
  }
  function put(v = kept) {
    if (!on || !v) return;
    const ids = new Set(S.layers.map(l => l.id));
    if (v.tab) tab = v.tab;
    if (+v.zoom >= 1) zoom = Math.min(40, +v.zoom);
    openRows = new Set((v.rows || []).filter(x => ids.has(x)));
    if (ids.has(v.sel)) { sel = v.sel; multi = new Set((v.multi || []).filter(x => ids.has(x))); selKey = v.selKey || null; selKeys = Array.isArray(v.selKeys) ? v.selKeys : []; }
    if (v.selClip != null) selClip = v.selClip;
    refresh(true, false); try { renderZoom(); } catch { /* no timeline */ }
    requestAnimationFrame(() => {
      const tl = tlEl(); if (tl && v.tl) [tl.scrollLeft, tl.scrollTop] = v.tl;
      const pr = $('#props'); if (pr) pr.scrollTop = +v.props || 0;
      const ll = $('#layerList'); if (ll) ll.scrollTop = +v.list || 0;
      try { aim(v.scene); } catch (e) { console.warn('Could not put the 3D view back', e); }
      if (typeof Guides !== 'undefined') { if (v.demo) Guides.demo(v.demo); else if (v.guide) Guides.coach.resume(v.guide); }
    });
  }
  if (on) {
    setInterval(() => write(), 700);
    addEventListener('pagehide', () => write(true));
    document.addEventListener('visibilitychange', () => { if (document.hidden) write(true); });
  }
  return { put, start() { ready = true; write(true); }, get kept() { return kept; }, grab };
})();

// ---------- sessions: every project worked on, swapped in this one window ----------
// A session is a window's project, kept by its id (above), whoever made it: you, Flash for a chat, or an agent.
// The Sessions menu (the project's name in the top bar) lists them all, newest first, and swaps this window to
// one: what is open now is kept first, so swapping back finds it as it was. A session open in another window is
// handed over by that window first, so one is never open twice. An agent that works in a session this window is
// not showing asks for it here, and you choose whether to swap.
const Sessions = (() => {
  const me = new URLSearchParams(location.search).get('window');
  if (!me || new URLSearchParams(location.search).get('renderhost') === '1') return { open() {}, wants() {} };
  const ago = t => { const m = Math.max(0, (Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${Math.round(m)} min ago`
    : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  async function list() {
    const [kept, live] = await Promise.all([within(1500, Keep.list(), []),
      within(1500, fetch('/api/live/status').then(r => r.json()), { windows: [] })]);
    const by = new Map(kept.map(k => [k.id, { ...k }]));
    for (const w of live.windows || []) by.set(w.id, { ...(by.get(w.id) || { at: Date.now() }), id: w.id, name: w.name, layers: w.layers ?? by.get(w.id)?.layers, live: true });
    by.set(me, { ...(by.get(me) || {}), id: me, name: projectName, layers: S.layers.length, at: Date.now(), current: true });
    // empty, unnamed sessions are not worth a row, except this one
    return [...by.values()].filter(x => x.current || x.layers || x.name !== 'Untitled')
      .sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || (b.at || 0) - (a.at || 0));
  }
  const url = id => `${location.pathname}?window=${encodeURIComponent(id)}`;
  async function go(id, live) {
    if (id === me) return;
    status('Swapping session…');
    await within(2000, Keep.save());
    if (live) {   // open in another window: it lets go of it (keeping its work) before this one takes it
      await fetch('/api/live/op', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ window: id, op: 'hand_over', args: {}, timeout: 4 }) }).catch(() => {});
    }
    reloadKept(url(id));
  }
  async function fresh() { reloadKept(url(crypto.randomUUID().slice(0, 8))); }
  let opening = false;
  async function open(anchor = $('#docname')) {
    if (opening) return; opening = true;
    let all;
    try { all = await list(); }
    catch (e) { console.warn('Could not list the sessions', e); all = [{ id: me, name: projectName, layers: S.layers.length, current: true }]; }
    finally { opening = false; }
    const items = [{ value: '@new', label: 'New session', hint: '⌥⌘N' }, ...all.map(x => ({ value: x.id, group: 'Sessions',
      label: esc(x.name) + (String(x.id).startsWith('flash-') ? ' <b class="sess-tag">Flash</b>' : ''),
      hint: x.current ? 'this window' : `${x.layers == null ? '' : `${x.layers} layer${x.layers === 1 ? '' : 's'} · `}${x.live ? 'open in a window' : ago(x.at)}` }))];
    const n = UI.menu(anchor, items, me, v => v === '@new' ? fresh() : go(v, all.find(x => x.id === v)?.live));
    // each session can be deleted, after asking; one open in another window is that window's to close first
    n?.querySelectorAll('.mitem[data-value]').forEach(b => {
      const x = all.find(y => y.id === b.dataset.value); if (!x || (x.live && !x.current)) return;
      const del = document.createElement('i'); del.className = 'sess-del'; del.title = 'Delete this session (Shift-click: no question)';
      del.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      del.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); remove(x, e.shiftKey); });
      b.appendChild(del);
    });
  }
  // with Shift held, at once: no question
  async function remove(x, now = false) {
    UI.close();
    const ok = now || await UI.dialog({ title: `Delete “${x.name || 'Untitled'}”?`,
      body: x.current ? 'Its work in this window is gone for good, and the window starts a new session. Files you saved to disk stay.'
        : 'Its work is gone for good. Files you saved to disk stay.', ok: 'Delete' });
    if (!ok) return;
    if (x.current) { Keep.stop(); await Keep.forget(x.id); location.href = url(crypto.randomUUID().slice(0, 8)); return; }
    await Keep.forget(x.id); UI.toast(`Deleted ${x.name || 'Untitled'}`); open();
  }
  async function step(d) {
    const all = (await list()).sort((a, b) => (b.at || 0) - (a.at || 0)), i = all.findIndex(x => x.id === me);
    const next = all[(i + d + all.length) % all.length]; if (next && next.id !== me) go(next.id, next.live);
  }
  // an agent wants a session that is not on screen: say so, and swap if asked
  let bar = null;
  function wants(id, name, by) {
    bar?.remove();
    bar = document.createElement('div'); bar.className = 'sess-wants';
    bar.innerHTML = `<span></span><button class="btn primary" data-go>Swap to it</button><button class="btn" data-no>Not now</button>`;
    bar.querySelector('span').textContent = `${by || 'An agent'} is working in “${name || id}”`;
    bar.querySelector('[data-go]').onclick = () => go(id, false);
    bar.querySelector('[data-no]').onclick = () => { bar.remove(); bar = null; };
    document.body.appendChild(bar);
    clearTimeout(wants.t); wants.t = setTimeout(() => { bar?.remove(); bar = null; }, 60000);
  }
  $('#docname').title = 'Sessions: swap this window to another project (⌥⌘[ and ⌥⌘])';
  $('#docname').classList.add('sess-btn');
  $('#docname').addEventListener('click', () => open());
  addEventListener('keydown', e => {
    if (!(e.metaKey || e.ctrlKey) || !e.altKey) return;
    if (e.code === 'BracketRight') { e.preventDefault(); step(1); }
    else if (e.code === 'BracketLeft') { e.preventDefault(); step(-1); }
    else if (e.code === 'KeyN') { e.preventDefault(); fresh(); }
  });
  return { open, wants, go, fresh, list, step };
})();

blank();
refresh(true, false); resetHistory(); setDirty(false);
// A reload (or the Mac app showing this window again) comes back quietly: no splash, the window hidden for the moment
// it takes to put the project and the view back, then shown as it was.
const warmStart = document.documentElement.classList.contains('warm');
try { sessionStorage.setItem('riptide.open', '1'); } catch { /* storage blocked */ }
const showEditor = () => document.body.classList.remove('booting');
if (warmStart) setTimeout(showEditor, 4000);   // whatever happens, the editor shows
// once every script is in (Model mode, the guides and the scene editor come after this file)
const bringBack = () => Keep.restore(warmStart).then(ok => { if (ok || warmStart) KeepView.put(); }).catch(e => console.warn(e))
  .finally(() => { Keep.start(); Keep.later(); KeepView.start(); if (warmStart) requestAnimationFrame(() => requestAnimationFrame(showEditor)); });
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', bringBack, { once: true }); else bringBack();
