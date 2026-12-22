// ---------- shorts ----------
// Shorts: tall 9:16 videos of half a minute or so, made from a script of narrated beats, in one of two looks.
//
// A script is a cast (people, a robot, a car), a set to put them in, and beats: each beat a line said over the
// picture, what one of the cast does while it is said (walk somewhere, run, wave, look at their phone, fall over,
// drive, brake), and how it is filmed (wide, medium, close, a face, low, high, from the top, from the side, from
// behind, the feet, a security camera). Everything else is worked out: how long each line takes (said in a voice
// when the voices are downloaded, else at the look's speaking rate), the cuts (a long line cut in two, the second
// shot tighter), cameras that follow their subject and push in over each shot, the cast's directions timed to the
// lines, slow motion where a beat asks for it, the captions, big words on screen, a hit on the moment that lands, the
// sound effects on the cuts and the hits, and a music bed made for the length of the video.
//
// The looks:
//   explainer: a fast narrated 3D story in the animated-feature look: smooth people, push-ins, a slow-motion moment
//     while a fact sinks in, a word or two at a time big in the middle, a low tense bed under it, and a last line
//     that runs back into the first so the video loops.
//   breakdown: a robot's failure taken apart like an incident report: security-camera shots and a replay, a
//     recording overlay (corner marks, a blinking dot, the camera and a timecode), the robot's logs typing in, a sensor
//     graph that dips, a red alert, the fall in slow motion, and the fix in green.
// Each is a starting point: everything it makes is ordinary layers, cameras, keys, captions and audio clips.
const Shorts = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  const D2R = Math.PI / 180, R2D = 180 / Math.PI, MONO = 'JetBrains Mono';
  const html = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ----- the looks -----
  const LOOKS = {
    // VIDEO STYLE: 3D explainer short
    explainer: {
      label: '3D explainer',
      about: 'A fast narrated 3D story: smooth animated people, push-ins and close-ups, a slow-motion moment while a fact sinks in, a word or two at a time big in the middle, a tense bed under it, and a last line that runs into the first so it loops.',
      world: { style: 'feature', rim: 45, exposure: .2, bloom: 14, grain: 6, fringe: 2, dof: 30, ao: 55 },
      layer: { sat: 108, contrast: 104, vig: 18 },
      captions: { style: 'pop', words: 2, place: .6, accent: '#ffd23f' },
      rate: 3.1, maxShot: 2.6, shake: 6, music: 'tension', cut: 'whoosh', hit: 'thud', big: 'riser',
      rhythm: ['wide', 'medium', 'close', 'low', 'face', 'high', 'medium', 'side'],
      bigText: { font: 'Anton', fill: '#ffffff', stroke: '#000000', y: .22, size: .16 },
    },
    // VIDEO STYLE: Robot breakdown
    breakdown: {
      label: 'Robot breakdown',
      about: 'A robot\'s failure taken apart like an incident report: security-camera shots and a replay, a recording overlay with the camera and a timecode, its logs typing in, a sensor graph that dips, a red alert, the fall in slow motion, and the fix.',
      world: { style: 'natural', exposure: .05, bloom: 24, grain: 16, fringe: 6, dof: 22, ao: 50 },
      layer: { sat: 86, contrast: 112, vig: 34 },
      captions: { style: 'punch', words: 3, place: .66, accent: '#ff4a3d' },
      rate: 2.8, maxShot: 2.1, shake: 12, music: 'pulse', cut: 'tick', hit: 'glitch', big: 'alarm',
      rhythm: ['cctv', 'medium', 'close', 'feet', 'side', 'high', 'cctv', 'low'],
      bigText: { font: MONO, fill: '#ffffff', stroke: '', y: .2, size: .062, box: true },
      hud: true,
    },
  };
  const LOOK_LIST = Object.entries(LOOKS).map(([k, l]) => [k, l.label]);

  // ----- the sets -----
  // Each is the world's settings and its props, in metres, y up, with the floor at 0. Where the cast can stand is in
  // `room`: a box [x0, z0, x1, z1] that is clear of furniture.
  function streetProps() {
    const out = [{ type: 'street', name: 'Street', roadWidth: 8, pavement: 4, size: [1, 1, 200], at: [0, 0, -60] }];
    const paint = ['#e8e6e0', '#22334a', '#8c9096', '#3a4a3a', '#1b1d22'], kinds = ['hatch', 'suv', 'sedan'];
    for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
      const z = 14 - i * 14, w = 10 + (i * 5 + (side > 0 ? 3 : 0)) % 5, k = side > 0 ? 1 : 0;
      out.push({ type: 'building', name: 'Building', at: [side * (8.2 + w / 2), 0, z], size: [w, 12 + ((i * 11 + side * 7 + 30) % 20), 13], seed: 12 + i * 2 + k, lit: 0 });
      if (i % 2 === 0) out.push({ type: 'lamppost', name: 'Lamp post', at: [side * 4.6, .14, z - 4], turn: [0, 90 + side * 90, 0], reach: 1.4, power: 0 });
      if (i > 1 && i % 2) out.push({ type: 'car', name: 'Parked car', model: kinds[i % 3], color: paint[(i * 3 + k) % 5], lights: false, at: [side * 3.2, 0, z - 6], turn: [0, side > 0 ? 0 : 180, 0] });
    }
    return out;
  }
  function warehouseProps() {
    const out = [
      { type: 'scenery', kind: 'concrete', name: 'Warehouse walls', at: [0, 0, -4], size: [16, 7, 24], color: '#7d8186' },
      { type: 'box', name: 'Roof', at: [0, 7.05, -4], size: [16.4, .1, 24.4], finish: 'concrete', color: '#4b4f54' },
      // the yellow lines of the aisle
      ...[-2.3, 2.3].map(x => ({ type: 'box', name: 'Floor line', at: [x, .004, -2], size: [.1, .008, 22], finish: 'paint', color: '#e8b923' })),
      // the patch that was just mopped, and its sign
      { id: 'wet', type: 'box', name: 'Wet floor', at: [0, .003, -4.8], size: [3.6, .006, 3.4], finish: 'liquid', color: '#39444f', round: .4 },
      { type: 'group', name: 'Wet floor sign', at: [1.45, 0, -2.75], turn: [0, -25, 0], children: [
        { type: 'box', name: 'Sign front', at: [0, .31, .09], turn: [-14, 0, 0], size: [.34, .64, .02], finish: 'plastic', color: '#f2c200' },
        { type: 'box', name: 'Sign back', at: [0, .31, -.09], turn: [14, 0, 0], size: [.34, .64, .02], finish: 'plastic', color: '#f2c200' },
        { type: 'label', name: 'Sign words', at: [0, .36, .115], turn: [-14, 0, 0], size: [.26, .2, .01], text: 'WET\nFLOOR', color: '#111111', background: '#f2c200' },
      ] },
      { type: 'label', name: 'Bay sign', at: [0, 4.6, -15.8], size: [2.6, .9, .05], text: 'BAY 4', color: '#f2f2f2', background: '#1d2a3a' },
    ];
    // racks down both sides: orange uprights, blue beams, brown boxes
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const z = 4 - i * 3.3, x = side * 4.3, kids = [];
      for (const dx of [-.55, .55]) for (const dz of [-1.5, 1.5]) kids.push({ type: 'box', name: 'Upright', at: [dx, 2.25, dz], size: [.09, 4.5, .09], finish: 'paint', color: '#e2641c' });
      for (const y of [.15, 1.6, 3.05, 4.4]) kids.push({ type: 'box', name: 'Beam', at: [0, y, 0], size: [1.2, .1, 3.1], finish: 'paint', color: '#25508c' });
      for (const [j, y] of [.2, 1.65, 3.1].entries()) for (let b = 0; b < 3; b++) {
        const s = .62 + ((i * 7 + j * 3 + b * 5 + (side > 0 ? 2 : 0)) % 4) * .1;
        kids.push({ type: 'box', name: 'Box', at: [((b * 3 + i) % 3 - 1) * .12, y + s / 2, -1 + b * 1.02], size: [s * 1.2, s, s], finish: 'paper', color: ['#b98b55', '#a7794a', '#c69b63'][(b + j + i) % 3], round: .01 });
      }
      out.push({ type: 'group', name: `Rack ${side < 0 ? 'left' : 'right'} ${i + 1}`, at: [x, 0, z], children: kids });
    }
    for (const z of [3, -3.5, -10]) out.push({ type: 'light', name: 'Ceiling light', light: 'point', at: [0, 6.2, z], color: '#e4f0ff', power: 85 });
    return out;
  }
  // VIDEO STYLE: Office at night (a set for shorts)
  // an open-plan office at night, the last working day of the year: rows of desks with screens, chairs, a wall of
  // windows on a lit city, string lights along them, a small tree, and ceiling lights that can be switched off
  // ("lights": "off" on a beat), from the far end to the door. The screen on the nearest desk has the id "screen":
  // "screen": "text" on a beat changes what it shows.
  function officeProps() {
    const out = [
      { type: 'box', name: 'Carpet', at: [0, .005, -2], size: [14, .01, 16], finish: 'rubber', color: '#2b303a' },
      { type: 'box', name: 'Ceiling', at: [0, 3.05, -2], size: [14.4, .1, 16.4], finish: 'plaster', color: '#d8d9db' },
      { type: 'box', name: 'Left wall', at: [-7.05, 1.5, -2], size: [.1, 3, 16], finish: 'plaster', color: '#c9ccd1' },
      { type: 'box', name: 'Right wall', at: [7.05, 1.5, -2], size: [.1, 3, 16], finish: 'plaster', color: '#c9ccd1' },
      // the back wall, with a doorway in the middle
      { type: 'box', name: 'Back wall', at: [-3.95, 1.5, 6.05], size: [6.1, 3, .1], finish: 'plaster', color: '#c9ccd1' },
      { type: 'box', name: 'Back wall', at: [3.95, 1.5, 6.05], size: [6.1, 3, .1], finish: 'plaster', color: '#c9ccd1' },
      { type: 'box', name: 'Over the door', at: [0, 2.6, 6.05], size: [1.8, .8, .1], finish: 'plaster', color: '#c9ccd1' },
      { type: 'label', name: 'Exit sign', at: [0, 2.45, 5.98], turn: [0, 180, 0], size: [.4, .14, .02], text: 'EXIT', color: '#e9fff0', background: '#127a3a' },
      // the window wall: a sill, mullions and a head, open on the city
      { type: 'box', name: 'Sill', at: [0, .4, -10], size: [14, .8, .2], finish: 'plaster', color: '#b9bcc1' },
      { type: 'box', name: 'Window head', at: [0, 2.9, -10], size: [14, .2, .2], finish: 'steel', color: '#3a3d42' },
    ];
    for (let x = -7; x <= 7.01; x += 1.75) out.push({ type: 'box', name: 'Mullion', at: [r2(x), 1.65, -10], size: [.07, 2.3, .12], finish: 'steel', color: '#3a3d42' });
    // the city outside, lit for the night
    for (let i = 0; i < 9; i++) out.push({ type: 'building', name: 'Building outside', at: [-24 + i * 6 + (i % 2) * 1.5, -18, -38 - (i % 3) * 9], size: [5 + (i % 3), 40 + (i * 13) % 30, 6], seed: 40 + i, lit: .75 });
    // string lights along the top of the windows, sagging between hooks
    const warm = ['#ffcf7a', '#ff6b5b', '#7ad1ff', '#9dff8a'];
    for (let i = 0; i < 48; i++) { const u = i / 47, x = -6.8 + u * 13.6, sag = Math.sin((u * 8 % 1) * Math.PI) * .22;
      out.push({ type: 'sphere', name: 'Fairy light', at: [r2(x), r2(2.7 - sag), -9.82], size: [.045, .045, .045], finish: 'glow', color: warm[i % 4] }); }
    // a small tree in the corner, with a few lit baubles
    out.push({ type: 'group', name: 'Tree', at: [-5.9, 0, -8.6], children: [
      { type: 'cylinder', name: 'Pot', at: [0, .2, 0], size: [.5, .4, .5], finish: 'ceramic', color: '#7a2c2c' },
      { type: 'cone', name: 'Branches', at: [0, 1.25, 0], size: [1.1, 1.8, 1.1], finish: 'velvet', color: '#1f5a3a' },
      ...[[.22, .8, .3], [-.25, 1.1, .2], [.1, 1.5, .18], [-.12, .95, -.3], [.3, 1.2, -.1]].map((a, i) => ({ type: 'sphere', name: 'Bauble', at: a, size: [.08, .08, .08], finish: 'glow', color: warm[i % 4] })) ] });
    // the desks: two banks either side of the aisle, three rows, each with a screen and a chair; the nearest on the
    // right is the one the story is at
    const rows = [-1, -4, -7], cols = [-4.6, -2.2, 2.2, 4.6];
    for (const [ri, z] of rows.entries()) for (const [ci, x] of cols.entries()) {
      const hero = ri === 0 && ci === 2, kids = [
        { type: 'box', name: 'Desk top', at: [0, .73, 0], size: [1.5, .035, .75], finish: 'wood', color: '#b08a62' },
        ...[[-.7, -.33], [.7, -.33], [-.7, .33], [.7, .33]].map(([dx, dz]) => ({ type: 'box', name: 'Leg', at: [dx, .36, dz], size: [.04, .72, .04], finish: 'steel', color: '#2a2c30' })),
        { type: 'box', name: 'Screen stand', at: [0, .86, -.22], size: [.06, .22, .06], finish: 'aluminium', color: '#9a9ea5' },
        { type: 'box', name: 'Screen body', at: [0, 1.08, -.25], size: [.64, .4, .03], finish: 'plastic', color: '#151618' },
        { id: hero ? 'screen' : undefined, type: 'label', name: hero ? 'The screen' : 'Screen', at: [0, 1.08, -.232], size: [.6, .36, .005],
          text: hero ? 'YEAR-END REPORT\n12%' : ri % 2 ? '' : 'LOCKED', color: '#d7e6ff', background: hero ? '#0d2440' : '#05070a' },
        { type: 'box', name: 'Keyboard', at: [0, .755, .08], size: [.44, .015, .14], finish: 'plastic', color: '#222326' },
        // the chair, pulled up to the desk, facing it
        { type: 'group', name: 'Chair', at: [0, 0, .62], children: [
          { type: 'box', name: 'Seat', at: [0, .46, 0], size: [.48, .07, .46], finish: 'leatherette', color: '#26282c' },
          { type: 'box', name: 'Back', at: [0, .8, .22], size: [.46, .55, .06], finish: 'leatherette', color: '#26282c' },
          { type: 'cylinder', name: 'Post', at: [0, .23, 0], size: [.05, .42, .05], finish: 'chrome', color: '#cfd2d6' },
          { type: 'cylinder', name: 'Base', at: [0, .04, 0], size: [.6, .04, .6], finish: 'plastic', color: '#1a1b1e' }] },
      ].filter(Boolean);
      for (const k of kids) if (k.id === undefined) delete k.id;
      out.push({ type: 'group', name: hero ? 'Desk (the story\'s)' : `Desk ${ri + 1}.${ci + 1}`, at: [x, 0, z], children: kids });
    }
    // the ceiling lights: panels in two lines, far ones first
    let n = 0;
    for (const z of [-7, -4, -1, 2]) for (const x of [-3.4, 3.4]) out.push({ id: `ceiling-${++n}`, type: 'light', name: 'Ceiling light', light: 'point', at: [x, 2.98, z], color: '#f1f5ff', power: 55, panel: [1.2, .6], switchable: true, shadows: n <= 2 });
    out.push({ type: 'light', name: 'City glow', light: 'point', at: [0, 2, -12], color: '#7f9cff', power: 30, shadows: false });
    return out;
  }
  function labProps() {
    return [
      { type: 'scenery', kind: 'concrete', name: 'Lab walls', at: [0, 0, -2], size: [11, 4.6, 12], color: '#9aa0a6' },
      { type: 'box', name: 'Ceiling', at: [0, 4.65, -2], size: [11.4, .1, 12.4], finish: 'plaster', color: '#d9dbdd' },
      ...[-1.8, 1.8].map(x => ({ type: 'box', name: 'Floor line', at: [x, .004, -1], size: [.08, .008, 10], finish: 'paint', color: '#e8b923' })),
      { type: 'box', name: 'Bench', at: [-3.6, .45, -4], size: [2.4, .9, .9], finish: 'steel', color: '#c9ced3' },
      { type: 'box', name: 'Bench', at: [3.6, .45, -4], size: [2.4, .9, .9], finish: 'steel', color: '#c9ced3' },
      { type: 'label', name: 'Screen', at: [-3.6, 1.6, -4.4], size: [1.2, .7, .04], text: 'TEST 07\nRUNNING', color: '#58e6ff', background: '#06121a' },
      { type: 'label', name: 'Screen', at: [3.6, 1.6, -4.4], size: [1.2, .7, .04], text: 'LIDAR\nOK', color: '#7dff9a', background: '#06121a' },
      { type: 'light', name: 'Key', light: 'point', at: [1.8, 3.8, 2], color: '#eef5ff', power: 90 },
      { type: 'light', name: 'Fill', light: 'point', at: [-2.5, 3.6, -1], color: '#dfe9ff', power: 60 },
    ];
  }
  const SETS = {
    street: { label: 'A street by day', room: [-7.5, -12, 7.5, 10],
      p: { sky: 'haze', sunEl: 38, sunAz: 145, sunPower: 110, clouds: 30, wind: 1, ground: 'floor', groundColor: '#3a3833', fog: 3, haze: 0 }, objects: streetProps },
    room: { label: 'A living room', room: [.9, -2.2, 2, 1],
      p: { sky: 'day', sunEl: 15, sunAz: 100, sunPower: 150, clouds: 20, wind: 0, ground: 'none', fog: 0, dust: 6 },
      objects: () => World.PRESETS.livingroom.objects().filter(o => o.type !== 'camera') },
    park: { label: 'A park', room: [-6, -2, 6, 6],
      p: { sky: 'day', sunEl: 36, sunAz: 145, sunPower: 105, clouds: 25, wind: 1, ground: 'none', fog: 3 },
      objects: () => World.PRESETS.cartoon.objects().filter(o => !['toon', 'camera'].includes(o.type)) },
    lab: { label: 'A robot lab', room: [-1.6, -6, 1.6, 3],
      p: { sky: 'overcast', sunEl: 50, sunAz: 160, sunPower: 45, clouds: 80, wind: 0, ground: 'none', fog: 0 }, objects: labProps },
    office: { label: 'An office at night before the holidays', room: [-1, -8.5, 1, 5.6],
      p: { sky: 'night', sunEl: 30, sunAz: 200, sunPower: 6, clouds: 10, wind: 0, ground: 'none', fog: 0, dust: 4 }, objects: officeProps },
    warehouse: { label: 'A warehouse aisle at night', room: [-2, -12, 2, 8],
      p: { sky: 'overcast', sunEl: 60, sunAz: 200, sunPower: 38, clouds: 90, wind: 0, ground: 'floor', groundColor: '#6b6f74', fog: 4, dust: 8 }, objects: warehouseProps },
  };
  const SET_LIST = Object.entries(SETS).map(([k, s]) => [k, s.label]);

  // ----- who can be in it -----
  const MEN = ['rb-male-05', 'rb-male-01', 'rb-male-08', 'rb-male-03', 'rb-male-10'], WOMEN = ['rb-female-04', 'rb-female-01', 'rb-female-08', 'rb-female-05'];
  const KINDS = {
    man: { label: 'A man', make: (c, i) => ({ type: 'person', body: c.body || MEN[i % MEN.length], height: +c.height || 1.78 }) },
    woman: { label: 'A woman', make: (c, i) => ({ type: 'person', body: c.body || WOMEN[i % WOMEN.length], height: +c.height || 1.66 }) },
    robot: { label: 'A humanoid robot', make: c => ({ type: 'person', body: 'mannequin', outfit: c.finish || 'plastic', outfitColor: c.color || '#eef0f2', hair: 'none', height: +c.height || 1.72 }) },
    car: { label: 'A car', make: c => ({ type: 'car', model: c.model || 'sedan', color: c.color || '#c8322b', lights: true, path: 'straight' }) },
  };
  const isPerson = c => c.kind !== 'car';

  // ----- shots -----
  // Where the camera stands, from its subject, in the subject's own terms: [to its side, up, in front], in metres;
  // the lens; and where on them it looks. A car is filmed from further off. A fixed shot stands still and turns to
  // follow; the rest move with their subject, pushing in over the shot.
  const SHOTS = {
    wide: { off: [1.4, 1.6, 7], lens: 24, aim: 'body', label: 'Wide: all of them and where they are' },
    medium: { off: [.55, 1.45, 3], lens: 38, aim: 'body', label: 'Medium: knees up' },
    close: { off: [.3, 1.6, 1.35], lens: 50, aim: 'face', dof: 40, label: 'Close: head and shoulders' },
    face: { off: [.14, 1.6, .95], lens: 62, aim: 'face', dof: 55, label: 'Face: just the face' },
    low: { off: [.9, .35, 2.4], lens: 22, aim: 'body', label: 'Low: from the floor, looking up' },
    high: { off: [1.6, 4.6, 3.6], lens: 30, aim: 'body', label: 'High: from above, looking down' },
    top: { off: [.02, 8.5, .9], lens: 28, aim: 'body', up: true, label: 'Top: straight down' },
    side: { off: [3.3, 1.4, .2], lens: 40, aim: 'body', label: 'Side: tracking alongside' },
    back: { off: [.5, 1.75, -2.4], lens: 35, aim: 'face', label: 'Back: from behind, over the shoulder' },
    feet: { off: [.6, .22, 1.5], lens: 32, aim: 'feet', label: 'Feet: down at their steps' },
    cctv: { off: [3.2, 3.6, 4.6], lens: 22, aim: 'body', fixed: true, label: 'Security camera: high in a corner, standing still' },
  };
  const TIGHTER = { wide: 'medium', medium: 'close', close: 'face', face: 'close', low: 'medium', high: 'medium', top: 'medium', side: 'close', back: 'close', feet: 'medium', cctv: 'medium' };
  const CAR_AIM = { face: 1.1, body: .8, feet: .35 };

  // ----- reading a script -----
  const wordsOf = t => String(t || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const plain = t => wordsOf(t).join(' ');
  // how long a line takes at RATE words a second, with a breath at a comma and a full stop
  function speakTime(text, rate) {
    const ws = wordsOf(text); let s = ws.length / rate;
    for (const w of ws.slice(0, -1)) s += /[.!?…]["')]*$/.test(w) ? .28 : /[,;:]["')]*$/.test(w) ? .14 : 0;
    return Math.max(.6, s);
  }
  const pt2 = v => Array.isArray(v) ? (v.length >= 3 ? [+v[0] || 0, +v[2] || 0] : [+v[0] || 0, +v[1] || 0]) : null;
  const GAITS = new Set(['walk', 'run', 'stroll', 'sneak', 'brisk', 'jog', 'sprint']), DRIVES = new Set(['drive', 'brake']);
  function check(src) {
    const sc = typeof src === 'string' ? JSON.parse(src) : structuredClone(src || {});
    if (!LOOKS[sc.look]) sc.look = 'explainer';
    if (!SETS[sc.set]) sc.set = sc.look === 'breakdown' ? 'warehouse' : 'street';
    sc.cast = (Array.isArray(sc.cast) ? sc.cast : []).filter(c => c && typeof c === 'object');
    if (!sc.cast.length) sc.cast = [{ id: sc.look === 'breakdown' ? 'robot' : 'man', kind: sc.look === 'breakdown' ? 'robot' : 'man', at: [0, 0] }];
    const ids = new Set();
    sc.cast.forEach((c, i) => {
      if (!KINDS[c.kind]) c.kind = 'man';
      c.id = String(c.id || c.kind + (i + 1)).replace(/[^\w-]/g, '').slice(0, 24) || 'cast' + i;
      while (ids.has(c.id)) c.id += '2'; ids.add(c.id);
      c.at = pt2(c.at) || [i * 1.2, 0]; c.face = isFinite(+c.face) ? +c.face : 0;
    });
    sc.beats = (Array.isArray(sc.beats) ? sc.beats : []).filter(b => b && (b.say || b.for));
    if (!sc.beats.length) throw new Error('A short needs beats: each with a line to say ("say")');
    if (sc.beats.length > 40) throw new Error('A short can have up to 40 beats');
    const known = id => sc.cast.some(c => c.id === id);
    let on = sc.cast[0].id;
    for (const b of sc.beats) {
      if (b.who != null && !known(b.who)) throw new Error(`No one in the cast is called "${b.who}"`);
      if (b.lights != null && !['on', 'off', true, false].includes(b.lights)) throw new Error('"lights" is "off" (switch the lights off, far end first) or "on"');
      if (b.lights === false) b.lights = 'off';
      if (b.on != null && !known(b.on)) throw new Error(`No one in the cast is called "${b.on}"`);
      b.on = b.on || b.who || on; on = b.on;
      // what the cast does in this beat: the main actor's move, and any others in "also"
      b.acts = [];
      if (b.who || b.do) b.acts.push({ who: b.who || b.on, do: b.do || 'stand', to: b.to, from: b.from, speed: b.speed, act: b.act, look: b.look, face: b.face, mood: b.mood, after: b.after, for: b.doFor });
      for (const a of Array.isArray(b.also) ? b.also : []) { if (!a || !known(a.who)) throw new Error(`"also" needs "who", someone in the cast`); b.acts.push({ ...a, do: a.do || 'stand' }); }
      for (const a of b.acts) {
        const c = sc.cast.find(x => x.id === a.who);
        if ((GAITS.has(a.do) || DRIVES.has(a.do)) && !pt2(a.to)) throw new Error(`"${a.do}" needs "to": where ${c.id} goes, [x, z] in metres`);
        if (DRIVES.has(a.do) && c.kind !== 'car') throw new Error(`Only a car can "${a.do}": ${c.id} is a ${c.kind}`);
        if (c.kind === 'car' && !DRIVES.has(a.do) && a.do !== 'stand') throw new Error(`A car can "drive", "brake" or "stand", not "${a.do}"`);
        if (a.do === 'fall') { if (c.fall) throw new Error(`${c.id} falls only once`); c.fall = true; }
      }
    }
    return sc;
  }

  // ----- the sounds, made here -----
  // A few effects and two music beds, synthesized offline: mono, 22 kHz, as WAV clips in the project.
  const SR = 22050;
  function noise(ac, len, seed = 7) {
    const b = ac.createBuffer(1, Math.max(1, Math.ceil(len * ac.sampleRate)), ac.sampleRate), d = b.getChannelData(0); let s = seed >>> 0 || 1;
    for (let i = 0; i < d.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967295) * 2 - 1; }
    return b;
  }
  const play = (ac, buf, at = 0) => { const n = ac.createBufferSource(); n.buffer = buf; n.start(at); return n; };
  const env = (g, pts) => { g.gain.setValueAtTime(pts[0][1], pts[0][0]); for (const [t, v, exp] of pts.slice(1)) exp ? g.gain.exponentialRampToValueAtTime(Math.max(1e-4, v), t) : g.gain.linearRampToValueAtTime(v, t); return g; };
  function chain(ac, ...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
  const filt = (ac, type, f, q = .8) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const tone = (ac, type, f, at, len) => { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at); o.start(at); o.stop(at + len); return o; };
  const gainOf = (ac, v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; };
  const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
  const SFX = {
    whoosh: [.55, ac => { const bp = filt(ac, 'bandpass', 500, 1.4); bp.frequency.setValueAtTime(350, 0); bp.frequency.exponentialRampToValueAtTime(2600, .26); bp.frequency.exponentialRampToValueAtTime(500, .55);
      chain(ac, play(ac, noise(ac, .55, 3)), bp, env(gainOf(ac), [[0, 0], [.24, .95], [.55, 0]]), ac.destination); }],
    thud: [.7, ac => { const o = tone(ac, 'sine', 120, 0, .7); o.frequency.exponentialRampToValueAtTime(38, .4);
      chain(ac, o, env(gainOf(ac), [[0, 1], [.65, .001, 1]]), ac.destination);
      chain(ac, play(ac, noise(ac, .12, 9)), filt(ac, 'lowpass', 420), env(gainOf(ac), [[0, .9], [.12, 0]]), ac.destination); }],
    riser: [1.3, ac => { const bp = filt(ac, 'bandpass', 300, 2); bp.frequency.setValueAtTime(250, 0); bp.frequency.exponentialRampToValueAtTime(5200, 1.25);
      chain(ac, play(ac, noise(ac, 1.3, 5)), bp, env(gainOf(ac), [[0, 0], [1.2, .9], [1.3, 0]]), ac.destination);
      const o = tone(ac, 'sawtooth', 110, 0, 1.3); o.frequency.exponentialRampToValueAtTime(880, 1.25); chain(ac, o, filt(ac, 'lowpass', 1800), env(gainOf(ac), [[0, 0], [1.2, .18], [1.3, 0]]), ac.destination); }],
    tick: [.08, ac => { chain(ac, tone(ac, 'square', 2300, 0, .05), env(gainOf(ac), [[0, .32], [.045, 0]]), ac.destination);
      chain(ac, play(ac, noise(ac, .03, 11)), filt(ac, 'highpass', 3000), env(gainOf(ac), [[0, .5], [.03, 0]]), ac.destination); }],
    glitch: [.5, ac => { const o = tone(ac, 'square', 300, 0, .5), g = gainOf(ac, 0); let s = 5;
      for (let i = 0; i < 16; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; const t = i * .03; o.frequency.setValueAtTime(120 + s % 1800, t); g.gain.setValueAtTime((s >> 8) % 3 ? .38 : 0, t); }
      g.gain.setValueAtTime(0, .48); chain(ac, o, filt(ac, 'lowpass', 3200), g, ac.destination);
      chain(ac, play(ac, noise(ac, .5, 13)), filt(ac, 'bandpass', 1800, .7), env(gainOf(ac), [[0, .5], [.1, .1], [.2, .45], [.5, 0]]), ac.destination); }],
    alarm: [1, ac => { for (const [t, f] of [[0, 880], [.25, 660], [.5, 880], [.75, 660]]) chain(ac, tone(ac, 'square', f, t, .2), filt(ac, 'lowpass', 2600), env(gainOf(ac), [[t, 0], [t + .01, .22], [t + .19, .22], [t + .2, 0]]), ac.destination); }],
    // a light switch: a hard plastic click, and the hum of the light dying away
    clack: [.4, ac => { chain(ac, play(ac, noise(ac, .025, 23)), filt(ac, 'bandpass', 2600, 1.6), env(gainOf(ac), [[0, .9], [.025, 0]]), ac.destination);
      chain(ac, tone(ac, 'sawtooth', 100, 0, .4), filt(ac, 'lowpass', 400), env(gainOf(ac), [[0, .05], [.4, 0]]), ac.destination); }],
    type: [.04, ac => { chain(ac, play(ac, noise(ac, .04, 17)), filt(ac, 'bandpass', 2400, 1.2), env(gainOf(ac), [[0, .6], [.035, 0]]), ac.destination); }],
  };
  const MUSIC = {
    // a low pad changing chord every four seconds, a soft pulse under it and a ticking clock: tension under a story
    tension: (ac, len) => {
      const out = chain(ac, filt(ac, 'lowpass', 900, .5), gainOf(ac, .5), ac.destination), pad = out;
      const chords = [[45, 52, 57, 60], [41, 48, 53, 57], [48, 55, 60, 64], [43, 50, 55, 59]];
      for (let t = 0, i = 0; t < len; t += 4, i++) for (const n of chords[i % 4]) for (const det of [-4, 4]) {
        const o = tone(ac, 'sawtooth', NOTE(n) * Math.pow(2, det / 1200), t, 4.3);
        chain(ac, o, env(gainOf(ac), [[t, 0], [t + 1.2, .07], [t + 3.6, .06], [t + 4.3, 0]]), pad);
      }
      for (let t = 0; t < len; t += 1) { const o = tone(ac, 'sine', 62, t, .4); o.frequency.exponentialRampToValueAtTime(44, t + .35); chain(ac, o, env(gainOf(ac), [[t, .55], [t + .38, .001, 1]]), ac.destination); }
      const tick = noise(ac, .03, 21);
      for (let t = .5; t < len; t += .5) chain(ac, play(ac, tick, t), filt(ac, 'bandpass', 3200, 2), gainOf(ac, t % 1 ? .12 : .2), ac.destination);
    },
    // 110 beats a minute: a kick on the beat, hats on the eighths, a filtered bass line, a high blip every bar
    pulse: (ac, len) => {
      const beat = 60 / 110, bass = [28, 28, 40, 28, 31, 28, 38, 28], hat = noise(ac, .05, 23);
      for (let i = 0, t = 0; t < len; i++, t = i * beat) {
        const k = tone(ac, 'sine', 140, t, .35); k.frequency.exponentialRampToValueAtTime(45, t + .25); chain(ac, k, env(gainOf(ac), [[t, .9], [t + .32, .001, 1]]), ac.destination);
        if (i % 4 === 0) chain(ac, tone(ac, 'square', NOTE(88), t, .08), env(gainOf(ac), [[t, .06], [t + .08, 0]]), ac.destination);
      }
      for (let i = 0, t = 0; t < len; i++, t = i * beat / 2) {
        chain(ac, play(ac, hat, t), filt(ac, 'highpass', 6500), gainOf(ac, i % 2 ? .22 : .1), ac.destination);
        const n = bass[i % 8], o = tone(ac, 'sawtooth', NOTE(n + 12), t, beat / 2);
        chain(ac, o, filt(ac, 'lowpass', 520, 3), env(gainOf(ac), [[t, 0], [t + .01, .3], [t + beat / 2 - .02, .2], [t + beat / 2, 0]]), ac.destination);
      }
    },
  };
  async function render(len, draw) {
    const ac = new OfflineAudioContext(1, Math.ceil(len * SR), SR); draw(ac, len);
    return ac.startRendering();
  }
  async function soundOf(name, len, draw) {
    const buf = await render(len, draw), src = await readURL(wavBlob(buf)), sid = newId('s');
    (S.sounds ||= {})[sid] = { name, dur: buf.duration }; SND[sid] = src; return sid;
  }
  const track = (name, volume) => { const T = { id: newId('t'), name, muted: false, volume, clips: [] }; (S.audioTracks ||= []).push(T); return T; };
  const clipOn = (T, sid, start, len, fade = [0, 0], from = 0) => {
    if (start >= S.dur || len < 1 / 60) return;
    T.clips.push({ id: newId('c'), sound: sid, start: r3(Math.max(0, start)), in: r3(from), len: r3(Math.min(len, S.dur - start)), fadeIn: fade[0], fadeOut: fade[1] });
  };

  // ----- moving the cast -----
  // a car's keyed path in world time, read back the way the world reads it
  function keyedAt(ks, t) {
    if (!ks?.length) return null; if (t <= ks[0].t) return ks[0].v;
    for (let i = 0; i < ks.length - 1; i++) { const a = ks[i], b = ks[i + 1]; if (t > b.t) continue;
      const u = easeFn(a)((t - a.t) / (b.t - a.t || 1)); return a.v.map((x, j) => x + (b.v[j] - x) * u); }
    return ks[ks.length - 1].v;
  }
  const yawTo = (from, to) => Math.atan2(to[0] - from[0], to[1] - from[1]) * R2D;
  const nearYaw = (y, ref) => { while (y - ref > 180) y -= 360; while (y - ref < -180) y += 360; return y; };
  function driveKeys(c, beats, Wt) {
    const at = [{ t: 0, v: [c.at[0], 0, c.at[1]], ease: 'linear' }], turn = [{ t: 0, v: [0, c.face, 0], ease: 'linear' }];
    let pos = c.at.slice(), yaw = c.face, v = 0, free = 0;
    const key = (list, t, val, ease) => { const last = list[list.length - 1]; t = r3(Math.max(t, last.t + .01)); list.push({ t, v: val, ease }); return t; };
    for (const b of beats) for (const a of b.acts) {
      if (a.who !== c.id || !DRIVES.has(a.do)) continue;
      let w0 = Math.max(free, Wt(b.t + (+a.after || 0))); const w1 = Wt(b.t + b.len);
      const from = pt2(a.from);
      if (from) { at[at.length - 1].ease = 'step'; key(at, w0 - .02, [pos[0], 0, pos[1]], 'step'); w0 = key(at, w0, [from[0], 0, from[1]], 'linear'); pos = from; }
      else { at[at.length - 1].ease = 'linear'; w0 = key(at, w0, [pos[0], 0, pos[1]], 'linear'); }
      const to = pt2(a.to), d = Math.hypot(to[0] - pos[0], to[1] - pos[1]); if (d < .01) continue;
      yaw = nearYaw(yawTo(pos, to), yaw);
      let T;
      if (a.do === 'brake') { T = v > 0 ? 2 * d / v : Math.max(.5, w1 - w0); at[at.length - 1].ease = 'easeOut'; v = 0; }
      else { T = +a.speed > 0 ? d / +a.speed : Math.max(.3, w1 - w0); v = d / T; }
      key(turn, w0, [0, yaw, 0], 'sineInOut'); key(turn, w0 + Math.min(.4, T / 3), [0, yaw, 0], 'linear');
      free = key(at, w0 + T, [to[0], 0, to[1]], 'linear'); pos = to;
    }
    return { at, turn };
  }
  // a person's directions (motion.js), timed to the beats; places as the person's own (less the fall spot, when they
  // fall: they stand in a frame that turns as they go over)
  function planFor(c, beats, Wt, where) {
    const off = c.fallAt || [0, 0], loc = p => [r2(p[0] - off[0]), r2(p[1] - off[1])];
    const out = []; let cur = 0, pos = c.at.slice(), mood = c.mood || '';
    const lookAt = (x, w) => { if (x == null) return undefined; if (Array.isArray(x)) return x.length >= 3 ? [r2(x[0] - off[0]), +x[1], r2(x[2] - off[1])] : [r2(x[0] - off[0]), 1.5, r2(x[1] - off[1])];
      const p = where(String(x), w); return p ? [r2(p[0] - off[0]), p[1], r2(p[2] - off[1])] : undefined; };
    const withMood = (o, a) => { if (a.mood) mood = a.mood; if (mood) o.mood = mood; return o; };
    for (const b of beats) for (const a of b.acts) {
      if (a.who !== c.id) continue;
      const w0 = Wt(b.t + (+a.after || 0)), w1 = Math.max(w0 + .2, a.for ? Wt(b.t + (+a.after || 0) + +a.for) : Wt(b.t + b.len));
      if (w0 - cur > .05) out.push(withMood({ do: 'stand', for: r2(w0 - cur) }, {}));
      cur = Math.max(cur, w0);
      const look = lookAt(a.look, w0);
      if (GAITS.has(a.do)) {
        const to = pt2(a.to), d = Math.hypot(to[0] - pos[0], to[1] - pos[1]);
        const run = ['run', 'jog', 'sprint'].includes(a.do) || ['run', 'jog', 'sprint'].includes(a.speed);
        // as fast as it takes to get there by the end of the beat, unless a speed is given
        const v = isFinite(+a.speed) && +a.speed > 0 ? +a.speed : typeof a.speed === 'string' ? null : clamp(d / Math.max(.3, (w1 - cur) * .85), run ? 1.8 : .3, run ? 10 : 2.5);
        const o = { do: a.do, to: loc(to), speed: v ?? a.speed };
        if (a.act) o.act = a.act; if (look) o.look = look;
        out.push(withMood(o, a));
        cur += d / (v || (run ? 3.8 : 1.35)) + .35; pos = to;
      } else if (a.do === 'turn') {
        const f = a.face; out.push(withMood({ do: 'turn', face: Array.isArray(f) ? loc(pt2(f)) : +f || 0 }, a)); cur += .6;
      } else {
        // standing, a gesture, sitting or dancing for the rest of the beat; a fall is a stand with the arms thrown up
        const o = { do: a.do === 'fall' ? 'scared' : a.do, for: r2(Math.max(.2, w1 - cur)) };
        if (a.face != null) o.face = Array.isArray(a.face) ? loc(pt2(a.face)) : +a.face; if (look) o.look = look;
        out.push(withMood(o, a)); cur = w1;
      }
    }
    out.push(withMood({ do: 'stand', for: 600 }, {}));
    return { start: 0, beats: out };
  }

  // ----- building it -----
  async function build(src, opts = {}) {
    const sc = check(src), look = LOOKS[sc.look], set = SETS[sc.set], notes = [];
    // 1. how long each line takes: said in a voice, or at the look's rate
    await Voices.look?.();
    const names = Voices.ready ? Voices.voices : [];
    const voice = sc.voice === false || sc.voice === 'none' ? null : sc.voice && names.includes(sc.voice) ? sc.voice : names.length ? names[0] : null;
    if (sc.voice && sc.voice !== 'none' && voice !== sc.voice) notes.push(names.length ? `There is no voice called ${sc.voice}, so it is said in ${voice}` : 'The voices are not downloaded, so the lines are captions only: Sound, Voices gets them');
    else if (!voice && sc.voice !== 'none' && sc.voice !== false) notes.push('The voices are not downloaded, so the lines are captions only: Sound, Voices gets them, then make it again');
    const rate = clamp(+sc.rate || look.rate, 1.5, 6);
    let t = .12;
    for (const b of sc.beats) {
      b.text = plain(b.say);
      if (voice && b.text) {
        try { b.clip = await Voices.said(b.text, voice); b.speak = Math.max(.3, b.clip.to - b.clip.from); }
        catch (e) { notes.push(`"${b.text.slice(0, 30)}" could not be said: ${e.message}`); }
      }
      if (!b.speak) b.speak = b.text ? speakTime(b.say, rate) : 0;
      b.len = Math.max(+b.for || 0, b.speak + (b.text ? (voice ? .18 : .08) : 0), .5);
      b.t = r3(t); t += b.len;
    }
    const dur = r3(sc.loop ? t + .04 : t + .9);
    if (dur > 180) throw new Error(`That makes a ${Math.round(dur)} second video: a short is up to three minutes`);

    // 2. a new tall project with the world in it
    LIVE.ops.new_project({ width: 1080, height: 1920, duration: dur, background: '#000000', name: sc.title || look.label });
    const L = addWorld(''); L.name = sc.title ? `${sc.title} (3D)` : `${set.label} (3D)`;
    Object.assign(L.p, set.p, { eye: 1.6, heading: 0, pitch: 0, travel: 0, lens: 35, focus: 0, render: 'preview', letterbox: 'none', streaks: 0, flare: 0, godrays: 0, pace: 100 }, look.world, sc.world || {});
    Object.assign(L.p, look.layer);
    // slow motion and freezes: the world's speed keyed round the beats that ask for it
    for (const b of sc.beats) {
      const slow = b.freeze ? 0 : b.slow === true ? 25 : +b.slow > 0 ? clamp(+b.slow, 1, 99) : null; if (slow == null) continue;
      const e = Math.min(.18, b.len / 4);
      setKey(L, 'pace', b.t, 100, 'sineInOut'); setKey(L, 'pace', b.t + e, slow, 'linear');
      setKey(L, 'pace', b.t + b.len - e, slow, 'sineInOut'); setKey(L, 'pace', b.t + b.len, 100, 'linear');
    }
    const Wt = tl => World.worldTime(L, clamp(tl, 0, dur));

    // 3. the cast, where they go and what they do
    const objs = set.objects().concat(Array.isArray(sc.objects) ? sc.objects : []);
    // the lights switched off (or on) one after another, far end first, and what the story's screen shows, beat by beat
    const findId = (list, id) => { for (const P of list || []) { if (!P) continue; if (P.id === id) return P; const k = findId(P.children, id); if (k) return k; } return null; };
    const lamps = objs.filter(P => P && P.switchable).sort((a, b) => (a.at[2] - b.at[2]) || (a.at[0] - b.at[0])), switches = [];
    const lit = new Map(lamps.map(P => [P, P.power == null ? 100 : +P.power || 0]));
    for (const b of sc.beats) {
      if (b.lights != null) {
        if (!lamps.length) { notes.push(`The ${set.label.toLowerCase()} has no lights to switch, so "lights" does nothing there`); }
        const on = b.lights === 'on' || b.lights === true, gap = Math.max(.08, +b.lightsGap || .3), start = b.t + (isFinite(+b.lightsAfter) ? +b.lightsAfter : .3);
        (on ? [...lamps].reverse() : lamps).forEach((P, i) => {
          const tl = Math.min(dur - .05, start + i * gap), w = Wt(tl), from = lit.get(P), to = on ? (+P.lightsOn || 55) : 0;
          (P.keys ||= {}).power ||= []; P.keys.power.push({ t: r3(w - .03), v: from, ease: 'linear' }, { t: r3(w), v: to });
          lit.set(P, to); switches.push(tl);
        });
      }
      if (b.screen != null) {
        const scr = findId(objs, 'screen');
        if (scr) (scr.screens ||= []).push({ t: r3(Wt(b.t + .1)), text: String(b.screen).slice(0, 80) });
        else notes.push(`The ${set.label.toLowerCase()} has no screen, so "screen" does nothing there`);
      }
    }
    const byId = new Map(), cars = sc.cast.filter(c => c.kind === 'car'), people = sc.cast.filter(isPerson);
    const carPath = new Map();
    for (const c of cars) carPath.set(c.id, driveKeys(c, sc.beats, Wt));
    const tracks = new Map();   // a person's place over world time, for looks and shots: [[w, x, z]]
    // where someone is at world time w, [x, y, z], y the height to look at
    const where = (id, w) => {
      const c = sc.cast.find(x => x.id === id); if (!c) return null;
      if (c.kind === 'car') { const p = keyedAt(carPath.get(id).at, w); return [p[0], 1, p[2]]; }
      const P = byId.get(id), m = P && World.planAt?.(P, w), off = c.fallAt || [0, 0];
      return m ? [m.at[0] + off[0], 1.55, m.at[2] + off[1]] : [c.at[0], 1.55, c.at[1]];
    };
    // the fall: where it happens and which way they face, from where their walk takes them before it
    for (const c of people) {
      if (!c.fall) continue;
      let pos = c.at.slice(), yaw = c.face, fallT = null;
      for (const b of sc.beats) for (const a of b.acts) { if (a.who !== c.id) continue;
        if (a.do === 'fall') { fallT = b.t + (+a.after || 0); break; }
        if (GAITS.has(a.do)) { const to = pt2(a.to); if (Math.hypot(to[0] - pos[0], to[1] - pos[1]) > .05) yaw = yawTo(pos, to); pos = to; }
        else if (a.do === 'turn' && isFinite(+a.face)) yaw = +a.face; }
      c.fallAt = pos; c.fallYaw = yaw; c.fallT = fallT;
    }
    sc.cast.forEach((c, i) => {
      const P = { id: c.id, name: c.name || c.id[0].toUpperCase() + c.id.slice(1), ...KINDS[c.kind].make(c, i), ...(c.props || {}) };
      if (c.kind === 'car') { const k = carPath.get(c.id); P.at = k.at[0].v; P.turn = [0, c.face, 0]; P.keys = { at: k.at, turn: k.turn }; objs.push(P); byId.set(c.id, P); return; }
      const off = c.fallAt || [0, 0];
      P.at = [r2(c.at[0] - off[0]), 0, r2(c.at[1] - off[1])]; P.turn = [0, c.face, 0];
      if (c.mood) P.mood = c.mood;
      byId.set(c.id, P);
      if (!c.fallAt) { objs.push(P); return; }
      // over they go: a frame at the fall spot, facing their way, tips back about their feet as they slide forward;
      // a frame inside it turns back so they stand in the world's own terms; "<id>-body" marks the middle of the body
      const fw = Wt(c.fallT), fx = Math.sin(c.fallYaw * D2R), fz = Math.cos(c.fallYaw * D2R), F = [c.fallAt[0], 0, c.fallAt[1]];
      objs.push({ id: c.id + '-fall', type: 'group', name: `${P.name} falling`, at: F, turn: [0, c.fallYaw, 0],
        keys: { turn: [{ t: r3(fw), v: [0, c.fallYaw, 0], ease: 'sineIn' }, { t: r3(fw + .32), v: [-14, c.fallYaw, 0], ease: 'easeIn' }, { t: r3(fw + .72), v: [-86, c.fallYaw, 0], ease: 'sineOut' },
          { t: r3(fw + .86), v: [-79, c.fallYaw, 0], ease: 'sineIn' }, { t: r3(fw + 1), v: [-85, c.fallYaw, 0] }],
          at: [{ t: r3(fw), v: F, ease: 'easeOut' }, { t: r3(fw + .72), v: [r2(F[0] + fx * .5), .09, r2(F[2] + fz * .5)] }] },
        children: [{ id: c.id + '-frame', type: 'group', name: 'Upright', at: [0, 0, 0], turn: [0, -c.fallYaw, 0], children: [P] },
          { id: c.id + '-body', type: 'group', name: 'Body middle', at: [0, .85, 0] }] });
    });
    for (const c of people) byId.get(c.id).plan = planFor(c, sc.beats, Wt, where);
    const poseOf = (id, w) => {
      const c = sc.cast.find(x => x.id === id);
      if (c.kind === 'car') { const k = carPath.get(id), p = keyedAt(k.at, w), y = keyedAt(k.turn, w)[1]; return { at: p, yaw: y * D2R, car: true }; }
      if (c.fallAt && w >= Wt(c.fallT) - .05) return { at: [c.fallAt[0], .1, c.fallAt[1]], yaw: c.fallYaw * D2R, down: true, id: c.id + '-body' };
      const P = byId.get(id), m = World.planAt?.(P, w), off = c.fallAt || [0, 0];
      return m ? { at: [m.at[0] + off[0], 0, m.at[2] + off[1]], yaw: m.yaw } : { at: [c.at[0], 0, c.at[1]], yaw: c.face * D2R };
    };

    // 4. the shots: each beat a shot or a few, a camera each, following and pushing in
    const segs = []; let ri = 0, last = null;
    for (const b of sc.beats) {
      let list = Array.isArray(b.shot) ? b.shot.filter(s => SHOTS[s]) : SHOTS[b.shot] ? [b.shot] : [];
      if (!list.length) { let s = look.rhythm[ri++ % look.rhythm.length]; if (last && s === last.kind && b.on === last.on) s = look.rhythm[ri++ % look.rhythm.length]; list = [s]; }
      const n = Math.max(list.length, Math.min(3, Math.ceil(b.len / look.maxShot - .15)));
      const given = list.length;
      while (list.length < n) list.push(TIGHTER[list[list.length - 1]]);
      list.forEach((kind, i) => { const s = { kind, on: b.on, t0: b.t + b.len * i / n, t1: b.t + b.len * (i + 1) / n, beat: b, auto: i >= given }; segs.push(s); last = s; });
    }
    // no cut from a shot to the same shot of the same subject: a shot added to split a long line takes another size
    segs.forEach((s, i) => {
      const a = segs[i - 1], z = segs[i + 1], same = x => x && x.on === s.on && x.kind === s.kind;
      if (!s.auto || !(same(a) || same(z))) return;
      s.kind = ['close', 'side', 'low', 'medium', 'face', 'back'].find(k => k !== s.kind && !(a && a.on === s.on && a.kind === k) && !(z && z.on === s.on && z.kind === k)) || s.kind;
    });
    const cams = [], shots = [];
    segs.forEach((s, i) => {
      const Sh = SHOTS[s.kind], w0 = Wt(s.t0), w1 = Wt(s.t1 + (i === segs.length - 1 ? .3 : 0)), pose = poseOf(s.on, w0);
      const subj = pose.id || s.on, car = pose.car, bot = sc.cast.find(c => c.id === s.on)?.kind === 'robot' && (s.kind === 'close' || s.kind === 'face');
      const k = car ? 1.75 : bot ? 1.8 : 1, yaw = pose.down && !Sh.up ? pose.yaw + Math.PI / 2 : pose.yaw, base = bot ? SHOTS.close.off : Sh.off;
      const offAt = f => { const [x, y, z] = base, sc2 = Sh.up ? [x * f, y * f, z * f] : [x * f, y, z * f], c = Math.cos(yaw), sn = Math.sin(yaw);
        const up = car && !Sh.up ? sc2[1] * .85 : sc2[1] - (pose.down && !Sh.up ? .9 : 0);
        let ox = (sc2[0] * c + sc2[2] * sn) * k, oz = (-sc2[0] * sn + sc2[2] * c) * k;
        // a car is filmed from far enough off that the whole front of it is in the frame, however long the lens
        const hd = Math.hypot(ox, oz), far = (2.4 + .09 * Sh.lens) * f; if (car && !Sh.up && hd < far) { ox *= far / hd; oz *= far / hd; }
        return [r2(ox), r2(Math.max(.15, up)), r2(oz)]; };
      const aim = car ? CAR_AIM[Sh.aim] : pose.down ? 0 : bot ? 1.3 : Sh.aim, id = 'shot' + (i + 1);
      const cam = { id, type: 'camera', name: `Shot ${i + 1}: ${s.kind}`, lens: bot ? 40 : Sh.lens, aim, dof: Sh.dof || 0, shake: Sh.fixed ? 0 : look.shake };
      if (Sh.fixed) { const o = offAt(1); cam.at = [r2(pose.at[0] + o[0]), o[1], r2(pose.at[2] + o[2])]; cam.lookAt = subj; }
      else {
        const a = offAt(1.12), z = offAt(.9);
        cam.follow = subj; cam.offset = a; cam.lag = car ? .03 : .25; cam.at = [r2(pose.at[0] + a[0]), a[1], r2(pose.at[2] + a[2])];
        cam.keys = { offset: [{ t: r3(w0), v: a, ease: 'sineInOut' }, { t: r3(Math.max(w1, w0 + .05)), v: z }] };
        // a hit: a punch in, and back
        const b = s.beat, hitT = b.hit === true ? b.t : isFinite(+b.hit) && b.hit !== false && b.hit !== null ? b.t + +b.hit : null;
        if (hitT != null && hitT >= s.t0 && hitT < s.t1) {
          const wh = Wt(hitT), u = (wh - w0) / Math.max(.05, w1 - w0), mid = offAt(1.12 + (.9 - 1.12) * u), punch = mid.map((v, j) => j === 1 ? v : r2(v * (car ? .9 : .78)));
          cam.keys.offset = [{ t: r3(w0), v: a, ease: 'sineInOut' }, { t: r3(wh), v: mid, ease: 'expoOut' }, { t: r3(wh + .12), v: punch, ease: 'sineInOut' }, { t: r3(Math.max(w1, wh + .5)), v: z }];
        }
      }
      cams.push(cam); shots.push({ t: r3(s.t0), cam: id });
    });
    L.p.objects = World.ensureIds([...objs, ...cams]); L.p.shots = shots;
    World.version++;

    // 5. on screen: the overlay, big words, hits, then the captions on top of it all
    const made = { overlay: 0, big: 0 };
    if (look.hud) made.overlay = overlay(sc, segs, dur);
    made.big = bigWords(sc, look, dur);
    flashes(sc, dur);
    const lines = sc.beats.filter(b => b.text).map(b => ({ t: r3(b.t), text: b.say.replace(/\s+/g, ' ').trim(), end: r3(b.t + b.speak) }));
    const cap = lines.length ? Captions.make({ lines, style: look.captions.style, words: look.captions.words, place: Math.round(S.h * look.captions.place), accent: look.captions.accent }) : { n: 0 };

    // 6. the sound: the lines, the effects, the bed
    if (voice) {
      const T = track('Narration', 1); T.narration = true;
      for (const b of sc.beats) { if (!b.clip) continue;
        const a = b.clip, start = b.t - a.from, sid = newId('s'); (S.sounds ||= {})[sid] = { name: `Narration: ${b.text.slice(0, 32)}`, dur: a.dur }; SND[sid] = a.src;
        clipOn(T, sid, Math.max(0, start), a.dur - Math.max(0, -start), [0, .04], Math.max(0, -start)); }
    }
    const fx = {}, sfx = async n => fx[n] ||= await soundOf(n[0].toUpperCase() + n.slice(1), SFX[n][0], SFX[n][1]);
    const T = track('Sound effects', .7);
    for (const [i, s] of segs.entries()) if (i) clipOn(T, await sfx(look.cut), s.t0 - (look.cut === 'whoosh' ? .22 : 0), SFX[look.cut][0]);
    for (const b of sc.beats) {
      const hitT = b.hit === true ? b.t : isFinite(+b.hit) && b.hit !== false && b.hit !== null ? b.t + +b.hit : null;
      if (hitT != null) clipOn(T, await sfx(look.hit), hitT, SFX[look.hit][0]);
      if (b.big && look.big === 'riser') clipOn(T, await sfx('riser'), Math.max(0, b.t - 1.15), 1.3);
      if (b.alert) clipOn(T, await sfx('alarm'), b.t, 1);
      if (b.screen != null) clipOn(T, await sfx('tick'), b.t + .1, SFX.tick[0]);
      for (const n of [].concat(b.sfx || [])) if (SFX[n]) clipOn(T, await sfx(n), b.t, SFX[n][0]);
      if (look.hud) for (const [i, l] of logLines(b).entries()) for (let k = 0; k < Math.min(10, l.length / 3); k++) clipOn(T, await sfx('type'), b.t + i * .5 + k * .05, .04);
    }
    for (const t of switches) clipOn(T, await sfx('clack'), t, SFX.clack[0]);
    if (!T.clips.length) S.audioTracks = S.audioTracks.filter(x => x !== T);
    if (sc.music !== false && sc.music !== 'none') {
      const name = MUSIC[sc.music] ? sc.music : look.music, M = track('Music', voice ? .3 : .45);
      clipOn(M, await soundOf(name === 'tension' ? 'Tension bed' : 'Pulse bed', dur, MUSIC[name]), 0, dur, [.4, sc.loop ? .15 : 1.2]);
    }
    syncAudio(true);
    S.short = { look: sc.look, set: sc.set, script: src };
    projectName = sc.title || look.label;
    setSelection?.([L.id]); refresh();
    return { look: sc.look, set: sc.set, duration: dur, beats: sc.beats.length, shots: segs.length, captions: cap.n || 0, voice, overlay: made.overlay, big: made.big,
      layer: L.id, notes, cuts: segs.map(s => ({ t: r2(s.t0), shot: s.kind, on: s.on })) };
  }

  // ----- big words -----
  function bigWords(sc, look, dur) {
    const B = look.bigText, size = Math.round(S.w * B.size), out = [];
    for (const b of sc.beats) {
      if (!b.big) continue;
      const text = String(b.big).slice(0, 60), y = Math.round(S.h * B.y), tin = Math.min(dur - .05, b.t + .08), tout = Math.min(dur, b.t + b.len);
      if (B.box) {
        const w = Math.min(S.w - 120, text.length * size * .6 + size * 1.4), R = makeLayer('rect', { x: S.w / 2, y, w, h: size * 2, radius: 8, fill: '#000000', opacity: .62 }, 'Big words box');
        R.in = r3(tin); R.out = r3(tout); R.tin = { kind: 'fade', dur: .12, dir: 'left' }; out.push(R);
      }
      const L = makeLayer('text', { text, font: B.font, weight: B.font === MONO ? 800 : 400, size, fill: B.fill, stroke: B.stroke || '#000000', strokeWidth: B.stroke ? Math.round(size * .14) : 0,
        align: 'center', tcase: 'upper', lineh: 100, x: S.w / 2, y }, 'Big words: ' + text.slice(0, 24));
      L.in = r3(tin); L.out = r3(tout); L.tin = { kind: B.box ? 'glitch' : 'pop', dur: .2, dir: 'left' }; L.tout = { kind: 'fade', dur: .12, dir: 'left' };
      if (B.box) { L.p.reveal = 0; setKey(L, 'reveal', tin, 0, 'linear'); setKey(L, 'reveal', tin + Math.min(.6, text.length * .04), 1, 'linear'); }
      out.push(L);
    }
    if (out.length) group(out, 'Titles');
    return out.length;
  }
  // a white flash on every hit
  function flashes(sc, dur) {
    const out = [];
    for (const b of sc.beats) {
      const hitT = b.hit === true ? b.t : isFinite(+b.hit) && b.hit !== false && b.hit !== null ? b.t + +b.hit : null; if (hitT == null || hitT >= dur) continue;
      const F = makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, radius: 0, fill: '#ffffff', opacity: 0 }, 'Hit flash');
      F.in = r3(Math.max(0, hitT - .02)); F.out = r3(Math.min(dur, hitT + .4));
      setKey(F, 'opacity', F.in, 0, 'linear'); setKey(F, 'opacity', hitT + .03, .55, 'easeOut'); setKey(F, 'opacity', F.out, 0, 'linear'); out.push(F);
    }
    if (out.length) group(out, 'Hits');
  }
  function group(list, name) {
    const G = makeLayer('group', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, ax: S.w / 2, ay: S.h / 2, w0: S.w, h0: S.h, fill: '#8b8b98' }, name);
    for (const L of list) L.parent = G.id; tidyGroups(); return G;
  }

  // ----- the incident overlay -----
  const logLines = b => [].concat(b.log || []).map(String).filter(Boolean).slice(0, 4);
  const clock = (t0, t) => { const s = t0 + t, h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60, x = s % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(1).padStart(4, '0')}`; };
  function overlay(sc, segs, dur) {
    const W = S.w, H = S.h, m = 64, out = [], t0 = sc.clock != null ? +sc.clock : 2 * 3600 + 14 * 60 + 3;
    const mono = (text, x, y, size, extra = {}, name = 'Overlay text') => {
      const w = text.length * size * .6, L = makeLayer('text', { text, font: MONO, weight: 700, size, fill: '#ffffff', align: 'left', tcase: 'none', lineh: 100, x: x + w / 2, y, ...extra }, name);
      out.push(L); return L; };
    // the corner marks of a recording
    const c = 150, P = makeLayer('path', { x: W / 2, y: H / 2, w: W, h: H, vb: `0 0 ${W} ${H}`, stroke: '#ffffff', strokeWidth: 6, opacity: .85, reveal: 1, fill: '#ffffff',
      pathd: `M${m} ${m + c} L${m} ${m} L${m + c} ${m} M${W - m - c} ${m} L${W - m} ${m} L${W - m} ${m + c} M${W - m} ${H - m - c} L${W - m} ${H - m} L${W - m - c} ${H - m} M${m + c} ${H - m} L${m} ${H - m} L${m} ${H - m - c}` }, 'Corner marks');
    out.push(P);
    // the blinking dot, the camera and the time
    const dot = makeLayer('ellipse', { x: m + 44, y: m + 52, w: 30, h: 30, fill: '#ff2a1f' }, 'Recording dot'); out.push(dot);
    for (let t = 0; t < dur; t += 1) { setKey(dot, 'opacity', t, 1, 'step'); setKey(dot, 'opacity', t + .6, .15, 'step'); }
    mono('REC', m + 76, m + 54, 40, {}, 'REC');
    let i0 = 0;
    segs.forEach((s, i) => {
      const next = segs[i + 1], label = s.kind === 'cctv' ? 'CAM 03  AISLE 4' : 'SIM REPLAY';
      if (next && (next.kind === 'cctv') === (s.kind === 'cctv')) return;
      const L = mono(label, m + 20, m + 116, 34, { fill: s.kind === 'cctv' ? '#ffffff' : '#7fe8ff' }, 'Camera: ' + label);
      L.in = r3(segs[i0].t0); L.out = r3(next ? next.t0 : dur); i0 = i + 1;
    });
    const n = Math.max(2, Math.floor(dur) + 1), words = Array.from({ length: n }, (_, i) => clock(t0, i).slice(0, 8)).join('|');
    const tc = makeLayer('text', { text: '', words, wordStart: 1, wordEvery: 1, wordMove: .001, font: MONO, weight: 700, size: 34, fill: '#ffffff', align: 'right', tcase: 'none', lineh: 100,
      x: W - m - 20 - 34 * .6 * 4, y: m + 54 }, 'Timecode'); out.push(tc);
    if (sc.title) mono(String(sc.title).toUpperCase().slice(0, 26), m + 20, H - m - 46, 30, { fill: '#ffffff', opacity: .8 }, 'Incident');
    // the logs: up to four lines at a time, low on the screen, each typed in
    const rows = [], lineH = 46, base = H - m - 300;
    for (const b of sc.beats) logLines(b).forEach((text, j) => rows.push({ t: b.t + j * .5, text }));
    if (rows.length) { const B = makeLayer('rect', { x: W / 2, y: base + lineH * 1.5, w: W - 2 * m - 20, h: lineH * 4 + 36, radius: 10, fill: '#000000', opacity: .5 }, 'Log panel');
      B.in = r3(Math.max(0, rows[0].t - .1)); B.tin = { kind: 'fade', dur: .15, dir: 'left' }; out.push(B); }
    rows.forEach((r, i) => {
      const row = i % 4, col = /^(error|fail|fall)/i.test(r.text) ? '#ff5a4f' : /^warn/i.test(r.text) ? '#ffc23d' : /^(fix|ok|patch)/i.test(r.text) ? '#5dff8f' : '#cfe8ff';
      const L = mono(`${clock(t0, r.t).slice(3, 8)}  ${r.text}`.slice(0, 40), m + 20, base + row * lineH, 30, { fill: col, reveal: 0 }, 'Log: ' + r.text.slice(0, 24));
      L.in = r3(r.t); L.out = r3(rows[i - row + 4] ? rows[i - row + 4].t : dur);
      setKey(L, 'reveal', r.t, 0, 'linear'); setKey(L, 'reveal', r.t + Math.min(.7, r.text.length * .025), 1, 'linear');
    });
    // a sensor graph that runs as the beat is said; its line falls where the values do
    for (const b of sc.beats) {
      if (!b.graph) continue;
      const g = typeof b.graph === 'object' ? b.graph : { label: String(b.graph) }, label = String(g.label || 'Sensor').toUpperCase().slice(0, 28);
      const vals = Array.isArray(g.values) && g.values.length > 1 ? g.values.map(v => clamp(+v || 0, 0, 1)) : [.96, .95, .97, .94, .96, .93, .95, .9, .82, .6, .38, .3, .27, .29];
      const gx = m + 20, gy = m + 200, gw = W - 2 * m - 40, gh = 300, t1 = Math.min(dur, b.t + b.len);
      const box = makeLayer('rect', { x: gx + gw / 2, y: gy + gh / 2, w: gw, h: gh, radius: 10, fill: '#000000', opacity: .55, stroke: '#ffffff', strokeWidth: 2 }, 'Graph panel');
      const pts = vals.map((v, i) => `${r2(i / (vals.length - 1) * 100)} ${r2(36 - v * 30)}`), d = 'M' + pts.join(' L');
      const line = makeLayer('path', { x: gx + gw / 2, y: gy + gh / 2 + 22, w: gw - 60, h: gh - 90, vb: '0 0 100 40', pathd: d, stroke: g.color || '#7fe8ff', strokeWidth: 6, reveal: 0, fill: '#ffffff' }, 'Graph line');
      const lim = makeLayer('path', { x: gx + gw / 2, y: gy + gh / 2 + 22, w: gw - 60, h: gh - 90, vb: '0 0 100 40', pathd: `M0 ${r2(36 - (+g.limit || .5) * 30)} L100 ${r2(36 - (+g.limit || .5) * 30)}`, stroke: '#ff5a4f', strokeWidth: 3, opacity: .7, reveal: 1, fill: '#ffffff' }, 'Graph limit');
      out.push(box, lim, line);
      const cap = mono(label, gx + 30, gy + 40, 30, { fill: '#ffffff' }, 'Graph label');
      const lo = Math.min(...vals), val = mono(lo.toFixed(2), gx + gw - 30 - 4 * 30 * .6, gy + 40, 30, { fill: '#ff5a4f' }, 'Graph low');
      for (const L of [box, lim, line, cap, val]) { L.in = r3(b.t); L.out = r3(t1); L.tin = { kind: 'fade', dur: .15, dir: 'left' }; }
      val.in = r3(b.t + b.len * .7);
      setKey(line, 'reveal', b.t + .1, 0, 'linear'); setKey(line, 'reveal', b.t + b.len * .8, 1, 'sineInOut');
    }
    // alerts in red, fixes in green: a band across the screen
    for (const b of sc.beats) for (const [k, col] of [['alert', '#d6281f'], ['ok', '#1f9d55']]) {
      if (!b[k]) continue;
      const text = String(b[k]).toUpperCase().slice(0, 30), y = Math.round(H * (k === 'alert' ? .33 : .27)), t1 = Math.min(dur, b.t + b.len);
      const band = makeLayer('rect', { x: W / 2, y, w: W - 2 * m, h: 110, radius: 6, fill: col, opacity: .92 }, k === 'alert' ? 'Alert band' : 'Fix band');
      const L = makeLayer('text', { text, font: MONO, weight: 800, size: 46, fill: '#ffffff', align: 'center', tcase: 'none', lineh: 100, x: W / 2, y }, (k === 'alert' ? 'Alert: ' : 'Fix: ') + text.slice(0, 20));
      for (const X of [band, L]) { X.in = r3(b.t); X.out = r3(t1); X.tin = { kind: k === 'alert' ? 'glitch' : 'wipe', dur: .2, dir: 'left' }; out.push(X); }
      if (k === 'alert') for (let t = b.t + .3; t < t1 - .2; t += .5) { setKey(band, 'opacity', t, .92, 'step'); setKey(band, 'opacity', t + .25, .55, 'step'); }
    }
    group(out, 'Overlay');
    return out.length;
  }

  // ----- examples -----
  const EXAMPLES = {
    explainer: {
      title: 'Look up', look: 'explainer', set: 'street', loop: true,
      cast: [{ id: 'man', kind: 'man', at: [7.4, .6], face: -90 }, { id: 'car', kind: 'car', at: [1.2, -150], face: 0, color: '#c8322b' }],
      beats: [
        { say: 'This man is about to make a *huge* mistake.', shot: 'wide', who: 'man', do: 'walk', to: [5, .3], act: 'phone', mood: 'smile' },
        { say: 'He steps into the road without looking up from his phone.', shot: ['feet', 'medium'], who: 'man', do: 'walk', to: [1.5, 0], act: 'phone' },
        { say: 'A car is coming at fifty kilometres an hour.', on: 'car', shot: 'low', who: 'car', do: 'drive', from: [1.2, -62], to: [1.2, -22], also: [{ who: 'man', do: 'phone' }] },
        { say: 'The driver *slams* on the brakes.', on: 'car', shot: 'close', who: 'car', do: 'brake', to: [1.2, -3.4], hit: .35, also: [{ who: 'man', do: 'phone' }] },
        { say: 'But at that speed, a car needs about *twenty five metres* to stop.', on: 'man', shot: 'top', slow: 18, big: '25 m', also: [{ who: 'man', do: 'phone' }] },
        { say: 'And it takes your brain a fifth of a second just to *react* to the horn.', on: 'man', shot: ['face', 'close'], slow: 18, who: 'man', do: 'scared', mood: 'surprised', look: 'car' },
        { say: 'Luckily, he jumps back just in time.', on: 'man', shot: 'wide', who: 'man', do: 'run', to: [6.4, 1.2], speed: 'jog', mood: 'scared', hit: .2 },
        { say: 'So next time you cross the road, *look up*.', on: 'man', shot: 'medium', who: 'man', do: 'point', face: 90, mood: 'confident' },
        { say: 'Because this man', on: 'man', shot: 'wide', who: 'man', do: 'stand', mood: 'smile' },
      ],
    },
    breakdown: {
      title: 'Incident 0412', look: 'breakdown', set: 'warehouse',
      cast: [{ id: 'robot', kind: 'robot', at: [-1.1, 6.2], face: 175 }],
      beats: [
        { say: 'This robot fell over in a warehouse at two in the morning.', shot: 'cctv', who: 'robot', do: 'walk', to: [-.8, 2.6], big: 'Incident 0412' },
        { say: 'Nothing hit it. Nothing was in its way.', shot: 'medium', who: 'robot', do: 'walk', to: [-.45, .2], log: ['nav: path clear', 'obstacles: 0'] },
        { say: 'So we pulled its logs.', shot: 'close', who: 'robot', do: 'walk', to: [-.2, -1.3], log: 'speed 1.2 m/s' },
        { say: 'Two seconds before the fall, its depth confidence drops off a cliff.', shot: ['feet', 'side'], who: 'robot', do: 'walk', to: [-.05, -2.4], graph: { label: 'Depth confidence', limit: .5 } },
        { say: 'The floor had just been mopped.', shot: 'low', who: 'robot', do: 'walk', to: [0, -3.1], log: 'warn: floor reflectance high' },
        { say: 'To a depth camera, a wet floor is a mirror. It saw a *hole*.', shot: 'close', who: 'robot', do: 'stand', alert: 'No depth return', log: 'warn: depth no return' },
        { say: 'So it braked hard at the edge, and its feet slid out.', shot: ['cctv', 'low'], who: 'robot', do: 'fall', after: .5, slow: 35, hit: 1.4, log: 'error: fall detected' },
        { say: 'The fix: treat shiny floors as unknown, and slow down instead of stopping.', shot: ['high', 'cctv'], on: 'robot', ok: 'Fix: slow on low confidence', log: 'patch: v2.3.1 shipped' },
      ],
    },
  };

  // the last night in the office before the holidays, made up for the example
  EXAMPLES.office = {
    title: 'Last one out', look: 'explainer', set: 'office',
    cast: [{ id: 'woman', kind: 'woman', at: [2.2, -.42], face: 180 }, { id: 'man', kind: 'man', at: [-.2, -7.4], face: 0 }],
    beats: [
      { say: 'Everyone is heading home for the holidays.', shot: 'wide', on: 'man', who: 'man', do: 'walk', to: [0, 1.5], also: [{ who: 'woman', do: 'sit' }] },
      { say: 'Almost everyone.', shot: 'back', on: 'woman', who: 'woman', do: 'sit', screen: 'YEAR-END REPORT\n12%' },
      { say: 'She still has the *year-end report* to finish.', shot: ['face', 'close'], on: 'woman', who: 'woman', do: 'sit', mood: 'tired', also: [{ who: 'man', do: 'walk', to: [0, 5.6] }] },
      { say: 'So she hands it to her computer, and it does the rest.', shot: 'back', on: 'woman', who: 'woman', do: 'sit', screen: 'WORKING ON IT\n64%' },
      { say: 'Done.', shot: 'close', on: 'woman', who: 'woman', do: 'sit', mood: 'smile', screen: 'REPORT SENT\n100%', hit: true },
      { say: 'Last one out turns off the lights.', shot: 'wide', on: 'woman', who: 'woman', do: 'walk', to: [0, 5.6], lights: 'off', lightsAfter: 1.2 },
      { say: 'Happy new year.', shot: 'high', on: 'woman', big: '2027', for: 2.4 },
    ],
  };

  // ----- the window -----
  // a script laid out to read: one line for each of the cast and each beat
  const flat = v => JSON.stringify(v, null, 1).replace(/\n\s*/g, ' ');
  const pretty = o => '{\n' + Object.entries(o).map(([k, v]) => `  ${JSON.stringify(k)}: ` + (Array.isArray(v) && v.some(x => x && typeof x === 'object')
    ? '[\n' + v.map(x => '    ' + flat(x)).join(',\n') + '\n  ]' : flat(v))).join(',\n') + '\n}';
  function open(lookName = 'explainer', example = null) {
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    let lookSel = LOOKS[lookName] ? lookName : 'explainer';
    const first = example && EXAMPLES[example] ? EXAMPLES[example] : null;
    const voiceOpts = () => { const v = Voices.ready ? Voices.voices : [];
      return v.length ? v.map(n => `<option value="${html(n)}">${html(n === 'default' ? 'The model\'s own' : n)}</option>`).join('') + '<option value="none">No voice, captions only</option>'
        : '<option value="none">Captions only (no voices downloaded)</option>'; };
    const draw = () => {
      wrap.innerHTML = `<div class="modal shorts"><h3>Make a short</h3>
        <p class="formnote">A tall 9:16 video from a script of narrated beats: the cast, the cameras and cuts, captions, sound and music, all made for you as ordinary layers to change. It starts a new project; Undo brings back what was here.</p>
        <div class="shlooks">${Object.entries(LOOKS).map(([k, l]) => `<button class="shlook${k === lookSel ? ' on' : ''}" data-look="${k}"><b>${html(l.label)}</b><em>${html(l.about)}</em></button>`).join('')}</div>
        <label class="shlab" for="shscript">Script</label>
        <textarea id="shscript" class="shscript" spellcheck="false" wrap="off">${html(pretty(EXAMPLES[lookSel]))}</textarea>
        <p class="formnote">Each beat: <b>say</b> (the line), <b>who</b> and <b>do</b> (walk, run, a gesture, fall, drive, brake) with <b>to</b> [x, z], <b>shot</b> (${Object.keys(SHOTS).join(', ')}), and any of <b>slow</b>, <b>big</b>, <b>hit</b>${lookSel === 'breakdown' ? ', <b>log</b>, <b>graph</b>, <b>alert</b>, <b>ok</b>' : ''}. Put *stars* round a word to colour it.</p>
        <div class="shvoice"><label for="shvoice">Voice</label><select id="shvoice" class="mfield">${voiceOpts()}</select></div>
        <p class="shmsg formnote" hidden></p>
        <div class="mbtns"><button class="btn" data-example>Start from the example</button><button class="btn" data-c>Cancel</button><button class="btn primary" data-make>Make the short</button></div></div>`;
    };
    draw(); document.body.appendChild(wrap);
    if (first) wrap.querySelector('#shscript').value = pretty(first);
    const close = () => wrap.remove();
    wrap.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (e.target === wrap) return close(); if (!b) return;
      if (b.dataset.look) {
        // a script of your own stays when the look changes; the other look's example takes the place of this one's
        const text = wrap.querySelector('#shscript').value, mine = text !== pretty(EXAMPLES[lookSel]), v = wrap.querySelector('#shvoice').value;
        lookSel = b.dataset.look; draw(); if (mine) wrap.querySelector('#shscript').value = text; wrap.querySelector('#shvoice').value = v; return;
      }
      if (b.dataset.c != null) return close();
      if (b.dataset.example != null) { wrap.querySelector('#shscript').value = pretty(EXAMPLES[lookSel]); return; }
      if (b.dataset.make != null) {
        const msg = wrap.querySelector('.shmsg'), say = t => { msg.hidden = false; msg.textContent = t; };
        let sc; try { sc = JSON.parse(wrap.querySelector('#shscript').value); } catch (err) { return say(`The script is not valid JSON: ${err.message}`); }
        sc.look = lookSel; const v = wrap.querySelector('#shvoice').value; sc.voice = v === 'none' ? 'none' : v;
        b.disabled = true; say('Making it: saying the lines, placing the cameras, making the sound…');
        try { const r = await build(sc); close(); status(`A ${Math.round(r.duration)} second short: ${r.shots} shots, ${r.captions} captions${r.voice ? `, said in ${r.voice}` : ''}${r.notes.length ? `. ${r.notes[0]}` : ''}`); }
        catch (err) { b.disabled = false; say(err.message); }
      }
    });
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape' && wrap.isConnected) { close(); document.removeEventListener('keydown', esc); } });
  }

  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('File', 'Make a short…', '', () => open());
  for (const [k, l] of Object.entries(LOOKS)) addCmd('File', `Make a short: ${l.label}`, '', () => open(k));
  addCmd('File', 'Make a short: Office at night (example)', '', () => open('explainer', 'office'));

  Object.assign(LIVE.ops, {
    make_short: async a => {
      const sc = a?.script ? (typeof a.script === 'string' ? JSON.parse(a.script) : a.script) : a?.example ? structuredClone(EXAMPLES[a.example] || EXAMPLES.explainer) : a;
      if (a?.voice !== undefined && sc) sc.voice = a.voice;
      const r = await build(sc);
      return { ok: true, message: `made a ${r.duration.toFixed(1)} s ${LOOKS[r.look].label.toLowerCase()} short: ${r.shots} shots, ${r.captions} captions${r.voice ? `, said in ${r.voice}` : ', no voice'}`, ...r };
    },
    short_options: () => ({ looks: Object.fromEntries(Object.entries(LOOKS).map(([k, l]) => [k, l.about])), sets: Object.fromEntries(SET_LIST),
      shots: Object.fromEntries(Object.entries(SHOTS).map(([k, s]) => [k, s.label])), kinds: Object.fromEntries(Object.entries(KINDS).map(([k, x]) => [k, x.label])),
      gestures: Object.keys((typeof Actors !== 'undefined' && Actors.GESTURES) || {}), moods: Object.keys((typeof People !== 'undefined' && People.MOODS) || {}), examples: EXAMPLES }),
  });

  // the sound makers and the speaking rate, for other films made the same way (launch.js)
  const audio = { SR, noise, play, env, chain, filt, tone, gainOf, NOTE, SFX, render, soundOf, track, clipOn, speakTime, plain };
  return { LOOKS, LOOK_LIST, SETS, SET_LIST, SHOTS, KINDS, EXAMPLES, build, open, check, audio };
})();
