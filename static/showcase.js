// ---------- showcase reels ----------
// A showreel, the kind a studio or an engine puts out at the end of a year: short shots cut on the beat, each with a
// small caption low on the left (a bold white title over a grey line saying who made it), made from 3D scenes, your
// own clips and pictures; a grade over the whole of it; music played on real instruments that builds to a hit where
// the end lands; and an end of four of the shots, still moving, in a grid. 16:9, 1920 x 1080 unless it says.
// Everything it makes is ordinary layers, 3D worlds, keys and audio clips, to change afterwards.
const Showcase = (() => {
  if (typeof World === 'undefined' || !World.PRESETS || typeof Scores === 'undefined') return null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  const html = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (v, d) => (v === undefined || v === null || v === '' || !isFinite(+v)) ? d : +v;

  // ----- the looks -----
  const LOOKS = {
    reel: {
      label: 'Reel: hard cuts on the beat',
      about: 'Full frame. Shots of four beats cut hard on the beat, a caption low on the left of each, a light grade with a soft vignette, an epic bed that builds to a hit, and the end in a grid of four.',
      cut: 'hard', wide: null, beats: 4, music: 'epic', grade: { contrast: 106, sat: 105, vig: 16, vigSize: 70 },
    },
    cinema: {
      label: 'Cinema: wide bars, longer shots, dissolves',
      about: 'Black bars to 2.39:1. Shots of eight beats that dissolve into each other, a deeper grade with a heavier vignette, a calm bed of piano and strings, and the end in a grid of four.',
      cut: 'dissolve', wide: 2.39, beats: 8, music: 'calm', grade: { contrast: 110, sat: 94, vig: 30, vigSize: 62 },
    },
  };
  const LOOK_LIST = Object.entries(LOOKS).map(([k, l]) => [k, l.label]);
  const MOVES = [['none', 'None: the scene\'s own camera'], ['push', 'Push: slowly in'], ['pull', 'Pull: slowly out'], ['drift', 'Drift: slowly across']];
  // scenes that need a computer's own renderer, which a reel can't wait on
  const scenes = () => Object.keys(World.PRESETS).filter(k => k !== 'mountain');

  // ----- reading a script -----
  function check(src) {
    const sc = typeof src === 'string' ? JSON.parse(src) : structuredClone(src || {});
    if (!LOOKS[sc.look]) sc.look = 'reel';
    const look = LOOKS[sc.look];
    sc.name = String(sc.name || 'Showreel').slice(0, 60);
    if (sc.music == null) sc.music = look.music;
    if (sc.music !== 'none' && sc.music !== false && !Scores.BEDS[sc.music]) throw new Error(`"music" is one of ${Object.keys(Scores.BEDS).join(', ')} or none`);
    const size = Array.isArray(sc.size) ? sc.size : [1920, 1080];
    sc.size = [clamp(Math.round(+size[0] || 1920), 320, 7680), clamp(Math.round(+size[1] || 1080), 180, 4320)];
    sc.shots = (Array.isArray(sc.shots) ? sc.shots : []).filter(s => s && typeof s === 'object');
    if (!sc.shots.length) throw new Error('A reel needs shots: each with "scene" (a 3D scene), "clip" (a video in this project) or "image" (a picture in this project)');
    if (sc.shots.length > 80) throw new Error('A reel can have up to 80 shots');
    const have = Object.entries(S.assets || {});
    sc.shots.forEach((s, i) => {
      const what = ['scene', 'clip', 'image'].filter(k => s[k] != null);
      if (what.length !== 1) throw new Error(`Shot ${i + 1} needs one of "scene", "clip" or "image"`);
      if (s.scene != null && !World.PRESETS[s.scene]) throw new Error(`Shot ${i + 1}: there is no scene called "${s.scene}". The scenes: ${scenes().join(', ')}`);
      for (const k of ['clip', 'image']) if (s[k] != null) {
        const want = String(s[k]), hit = have.find(([id, a]) => id === want || a.name === want);
        if (!hit || (k === 'clip' ? hit[1].kind !== 'video' : !['image', undefined].includes(hit[1].kind) && hit[1].kind !== 'svg')) throw new Error(`Shot ${i + 1}: there is no ${k === 'clip' ? 'video' : 'picture'} called "${want}" in this project: add it first`);
        s._asset = hit[0];
      }
      if (s.move != null && !MOVES.some(([m]) => m === s.move)) throw new Error(`Shot ${i + 1}: "move" is one of ${MOVES.map(m => m[0]).join(', ')}`);
      s.title = String(s.title ?? '').slice(0, 60); s.line = String(s.line ?? '').slice(0, 80);
    });
    const end = sc.end === false ? null : (sc.end && typeof sc.end === 'object' ? sc.end : {});
    if (end) {
      if (end.grid != null && (!Array.isArray(end.grid) || end.grid.length !== 4 || end.grid.some(n => !(n >= 1 && n <= sc.shots.length)))) throw new Error(`"end": {"grid": [four shot numbers, 1 to ${sc.shots.length}]}`);
      end.title = String(end.title ?? '').slice(0, 40); end.line = String(end.line ?? '').slice(0, 60);
    }
    sc.end = end;
    return sc;
  }

  // ----- placing words -----
  const cv = document.createElement('canvas').getContext('2d');
  const widthOf = (text, font, weight, size) => { cv.font = Fonts.css({ font, weight, italic: false, size }, size); return cv.measureText(text).width; };
  const at = (L, tin, tout) => { L.in = r3(Math.max(0, tin)); L.out = r3(tout); return L; };
  function words(list, text, x, y, o, name) {
    const w = widthOf(text, o.font, o.weight, o.size);
    const L = makeLayer('text', { text, align: 'left', tcase: 'none', lineh: 100, spacing: 0, x: r2(x + w / 2), y: r2(y), ...o }, name);
    list.push(L); return L;
  }
  function group(list, name) {
    if (!list.length) return null;
    const G = makeLayer('group', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, ax: S.w / 2, ay: S.h / 2, w0: S.w, h0: S.h, fill: '#8b8b98' }, name);
    for (const L of list) L.parent = G.id; tidyGroups(); return G;
  }
  // a caption: the title over the line, low on the left of a box (the frame, or a tile of the grid)
  function caption(list, s, box, tin, tout, fade = true) {
    if (!s.title && !s.line) return;
    const k = box.h / 1080, x0 = box.x + 56 * k, made = [];
    // a soft shade up from the bottom of the box, so the words read over a bright picture
    const shadeH = 300 * k, shade = makeLayer('rect', { x: r2(box.x + box.w / 2), y: r2(box.y + box.h - shadeH / 2), w: r2(box.w), h: r2(shadeH), radius: 0,
      fill: '#00000000', mid1: '#0000001f', fill2: '#00000073', grad: 'linear', gradAngle: 90 }, 'Caption shade');
    list.push(shade); made.push(shade);
    if (s.title) made.push(words(list, s.title, x0, box.y + box.h - (s.line ? 98 : 76) * k, { font: 'Inter', weight: 700, size: r2(36 * k), fill: '#ffffff', shadow: r2(14 * k) }, 'Caption title'));
    if (s.line) made.push(words(list, s.line, x0, box.y + box.h - 54 * k, { font: 'Inter', weight: 500, size: r2(25 * k), fill: '#c9c9c9', shadow: r2(12 * k) }, 'Caption line'));
    for (const L of made) { at(L, tin, tout); if (fade) { L.tin = { kind: 'fade', dur: .25, dir: 'left' }; L.tout = { kind: 'fade', dur: .2, dir: 'left' }; } }
  }

  // ----- the shots -----
  // a key track's value at T, read the way a layer reads its keys
  const keyed = (k, ks, t) => val({ p: {}, keys: { [k]: ks.map(([kt, v, ease]) => ({ t: kt, v: keyValue(k, v), ease: ease || 'easeInOut' })).sort((a, b) => a.t - b.t) } }, k, t);
  // 3D scene NAME seen from T0 to T1, its own time starting at START: its props are made for that stretch, its camera
  // moves and cuts moved to it; drawn in BOX when it is a tile of the grid
  function sceneShot(name, t0, t1, start, box, move) {
    const P = World.PRESETS[name], keep = S.dur, len = t1 - t0;
    const L = addWorld(''); L.name = `${P.label} (3D)`;
    for (const f of World.FIELDS) delete L.keys[f];
    Object.assign(L.p, structuredClone(P.p)); L.p.shots = [];
    S.dur = start + len + 1;
    let keys = {};
    try {
      if (P.objects) { L.p.objects = World.ensureIds(P.objects(S.dur)); const cam = L.p.objects.find(x => x.type === 'camera'); if (cam) L.p.shots = [{ t: 0, cam: cam.id }]; }
      if (P.shots && L.p.objects?.length) L.p.shots = structuredClone(P.shots);
      keys = P.keys?.(S.dur) || {};
    } finally { S.dur = keep; }
    const off = t0 - start;
    L.p.shots = L.p.shots.map(s => ({ ...s, t: r3(+s.t + off) }));
    // its camera's keys, moved to where it is seen: the value where it starts and ends, and the keys between
    for (const [f, ks] of Object.entries(keys)) {
      if (!ks?.length) continue;
      const inside = ks.filter(([t]) => t > start + 1e-3 && t < start + len - 1e-3), before = ks.filter(([t]) => t <= start + 1e-3).pop();
      setKey(L, f, t0, keyed(f, ks, start), before?.[2] || ks[0][2] || 'easeInOut');
      for (const [t, v, ease] of inside) setKey(L, f, r3(t + off), v, ease || 'easeInOut');
      setKey(L, f, t1, keyed(f, ks, start + len), 'linear');
    }
    Object.assign(L.p, { clock: r3(start), letterbox: 'none' });
    if (box) Object.assign(L.p, { boxed: true, x: r2(box.x + box.w / 2), y: r2(box.y + box.h / 2), w: r2(box.w), h: r2(box.h) });
    else if (move && move !== 'none') { Object.assign(L.p, { boxed: true, x: S.w / 2, y: S.h / 2, w: S.w, h: S.h }); moveOn(L, move, t0, t1); }
    return at(L, t0, t1);
  }
  // a slow move on a whole layer: in, out or across
  function moveOn(L, move, t0, t1) {
    if (move === 'push') { setKey(L, 'scale', t0, 1, 'linear'); setKey(L, 'scale', t1, 1.08, 'linear'); }
    if (move === 'pull') { setKey(L, 'scale', t0, 1.1, 'linear'); setKey(L, 'scale', t1, 1.02, 'linear'); }
    if (move === 'drift') { L.p.scale = 1.08; setKey(L, 'x', t0, r2(L.p.x + S.w * .03), 'linear'); setKey(L, 'x', t1, r2(L.p.x - S.w * .03), 'linear'); }
  }
  // a video or a picture from this project filling the frame (or a tile), cropped to it
  function footage(s, t0, t1, box, move) {
    const a = S.assets[s._asset], vid = a.kind === 'video', B = box || { x: 0, y: 0, w: S.w, h: S.h };
    const aw = +a.w || 16, ah = +a.h || 9, k = Math.max(B.w / aw, B.h / ah);
    // a tile shows the whole picture when it is near the tile's shape, else as much as fits
    const fitIn = box && Math.abs(aw / ah - B.w / B.h) > .03, kk = fitIn ? Math.min(B.w / aw, B.h / ah) : k;
    const L = makeLayer(vid ? 'video' : 'image', { asset: s._asset, x: r2(B.x + B.w / 2), y: r2(B.y + B.h / 2), w: r2(box && !fitIn ? B.w : aw * kk), h: r2(box && !fitIn ? B.h : ah * kk), radius: 0, strokeWidth: 0 }, `${a.name || 'Clip'}`);
    if (vid) L.p.vin = r3(Math.max(0, Math.min(num(s.from, 0) + (box ? num(s._ran, 0) : 0), Math.max(0, (+a.dur || 0) - .1))));
    if (!box) moveOn(L, move || (vid ? 'none' : 'push'), t0, t1);
    return at(L, t0, t1);
  }

  // ----- building it -----
  async function build(src) {
    const sc = check(src), look = LOOKS[sc.look], notes = [];
    const music = sc.music && sc.music !== 'none' ? sc.music : null, bpm = music ? Scores.BEDS[music].bpm : clamp(num(sc.bpm, 100), 40, 200), beat = 60 / bpm;
    // 1. how long each shot is, in beats; the end starts on a bar, where the music's hit lands
    let n = 0;
    for (const s of sc.shots) { s.beats = Math.max(1, Math.round(s.for != null ? +s.for / beat : num(s.beats, look.beats))); s.b0 = n; n += s.beats; }
    if (n % 4) { sc.shots[sc.shots.length - 1].beats += 4 - n % 4; n += 4 - n % 4; }
    const grid = sc.end && sc.shots.length >= 4 ? (sc.end.grid || pickGrid(sc.shots)) : null;
    const endBeats = grid || sc.end?.title ? Math.max(4, Math.round(num(sc.end.beats, 8))) : 0;
    const t = b => r3(b * beat), hitAt = t(n), dur = r3(t(n + endBeats) + (endBeats ? 0 : .5));
    if (dur > 600) throw new Error(`That makes a ${Math.round(dur)} second reel: a reel is up to ten minutes`);

    // 2. a new project, with this project's clips and pictures carried over
    const carried = {}; for (const s of sc.shots) if (s._asset) carried[s._asset] = S.assets[s._asset];
    LIVE.ops.new_project({ width: sc.size[0], height: sc.size[1], duration: dur, background: '#000000', name: sc.name });
    Object.assign(S.assets, carried);
    await Fonts.ready?.([{ type: 'text', p: { font: 'Inter', weight: 700 } }, { type: 'text', p: { font: 'Inter', weight: 500 } }]);
    const wideH = look.wide ? Math.max(0, (S.h - S.w / look.wide) / 2) : 0, frame = { x: 0, y: wideH, w: S.w, h: S.h - wideH * 2 };
    const dissolve = look.cut === 'dissolve' ? Math.min(.6, beat) : 0;

    // 3. each shot, cut on its beat
    const shotLayers = [];
    sc.shots.forEach((s, i) => {
      const t0 = t(s.b0), t1 = t(s.b0 + s.beats), start = num(s.start, 1.5);
      s._ran = t1 - t0;
      const L = s.scene != null ? sceneShot(s.scene, t0, t1, start, null, s.move) : footage(s, t0, t1, null, s.move);
      if (dissolve && i > 0) L.tin = { kind: 'fade', dur: r3(dissolve), dir: 'left' };
      shotLayers.push(L);
    });
    // a dissolve needs the shot before to stay on under the next one as it comes in
    if (dissolve) shotLayers.forEach((L, i) => { if (i < shotLayers.length - 1) L.out = r3(Math.min(dur, L.out + dissolve)); });

    // 4. the end: four of the shots, each going on from where it was, in a grid
    const tiles = [];
    if (grid) {
      const gap = sc.end.gap != null ? Math.max(0, +sc.end.gap) : Math.round(8 * S.h / 1080), tw = (S.w - gap) / 2, th = (S.h - gap) / 2;
      grid.forEach((no, j) => {
        const s = sc.shots[no - 1], box = { x: (j % 2) * (tw + gap), y: Math.floor(j / 2) * (th + gap), w: tw, h: th };
        const L = s.scene != null ? sceneShot(s.scene, hitAt, dur, num(s.start, 1.5) + s._ran, box) : footage(s, hitAt, dur, box);
        tiles.push([L, s, box]);
      });
      // grouped here, so the grade and the captions made after stay over it
      group(tiles.map(x => x[0]).filter(L => L.type !== 'world'), 'End grid');
    }

    // 5. the grade over all of it, the bars of a wide picture, then the captions, sharp, on top
    const G = makeLayer('adjust', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, ...look.grade }, 'Grade');
    at(G, 0, dur);
    if (wideH > 0) for (const y of [wideH / 2, S.h - wideH / 2]) at(makeLayer('rect', { x: S.w / 2, y: r2(y), w: S.w, h: r2(wideH + 2), radius: 0, fill: '#000000' }, 'Wide bar'), 0, grid ? hitAt : dur);
    const caps = [];
    // shots in a row with the same caption share one, as the reel stays on that work
    for (let i = 0; i < sc.shots.length;) {
      const s = sc.shots[i]; let j = i;
      while (j + 1 < sc.shots.length && sc.shots[j + 1].title === s.title && sc.shots[j + 1].line === s.line) j++;
      const t0 = t(s.b0), t1 = t(sc.shots[j].b0 + sc.shots[j].beats);
      caption(caps, s, frame, r3(t0 + .12), r3(t1 - (j === sc.shots.length - 1 && grid ? 0 : .08)));
      i = j + 1;
    }
    for (const [L, s, box] of tiles) caption(caps, s, box, r3(hitAt + .1), dur, false);
    if (sc.end?.title) {
      const k = S.h / 1080, t0 = grid ? r3(hitAt + t(4)) : hitAt, band = makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: r2(230 * k), radius: 0, fill: '#000000', opacity: .62 }, 'End band');
      at(band, t0, dur).tin = { kind: 'fade', dur: .4, dir: 'left' }; caps.push(band);
      const T1 = makeLayer('text', { text: sc.end.title, font: 'Inter', weight: 800, size: r2(78 * k), fill: '#ffffff', align: 'center', tcase: 'none', lineh: 100, x: S.w / 2, y: r2(S.h / 2 - (sc.end.line ? 22 : 0) * k) }, 'End title');
      at(T1, t0 + .1, dur).tin = { kind: 'fade', dur: .5, dir: 'left' }; caps.push(T1);
      if (sc.end.line) { const T2 = makeLayer('text', { text: sc.end.line, font: 'Inter', weight: 500, size: r2(30 * k), fill: '#c9c9c9', align: 'center', tcase: 'none', lineh: 100, x: S.w / 2, y: r2(S.h / 2 + 52 * k) }, 'End line');
        at(T2, t0 + .35, dur).tin = { kind: 'fade', dur: .5, dir: 'left' }; caps.push(T2); }
    }
    group(caps, 'Captions');

    // 6. the music, played on real instruments, its last hit where the end starts
    let played = null;
    if (music) {
      const bar = 4 * beat;
      try {
        const score = Scores.bed(music, { bars: Math.ceil(dur / bar), hit: endBeats ? n / 4 : undefined });
        const { sid, dur: len } = await Scores.play(score, `${Scores.BEDS[music].label.split(':')[0]} (played)`);
        const T = { id: newId('t'), name: 'Music', muted: false, volume: .85, clips: [] }; (S.audioTracks ||= []).push(T);
        T.clips.push({ id: newId('c'), sound: sid, start: 0, in: 0, len: r3(Math.min(len, S.dur)), fadeIn: 0, fadeOut: 1.2 });
        played = music;
      } catch (e) { notes.push(`There is no music: ${e.message}`); }
    }
    syncAudio(true);
    S.showcase = { look: sc.look, script: src };
    projectName = sc.name;
    refresh();
    return { look: sc.look, duration: dur, bpm, shots: sc.shots.length, end: hitAt, grid: grid || null, music: played, notes };
  }
  // the grid: four shots of different work, scenes first, spread through the reel
  function pickGrid(shots) {
    const seen = new Set(), out = [];
    const order = shots.map((s, i) => [s, i + 1]).sort((a, b) => (a[0].scene == null) - (b[0].scene == null));
    for (const [s, no] of order) { const k = s.title + '|' + s.line; if (seen.has(k)) continue; seen.add(k); out.push(no); if (out.length === 4) break; }
    for (let no = 1; out.length < 4 && no <= shots.length; no++) if (!out.includes(no)) out.push(no);
    return out.sort((a, b) => a - b);
  }

  // ----- the examples -----
  const EXAMPLES = {
    reel: {
      name: 'Made in Riptide', look: 'reel', music: 'epic',
      shots: [
        { scene: 'desert', title: 'Monolith', line: 'Dunes at dusk | Made in Riptide' },
        { scene: 'wave', start: 2, title: 'Golden Wave', line: 'An ocean breaker | Made in Riptide' },
        { scene: 'blockisle', title: 'Block Island', line: 'A block world with its people | Made in Riptide' },
        { scene: 'blockgrave', start: 3, title: 'Pink Haze', line: 'A graveyard at night | Made in Riptide' },
        { scene: 'cartoon', start: 1, title: 'Park Day', line: 'A cartoon short | Made in Riptide' },
        { scene: 'cartoon', start: 5, title: 'Park Day', line: 'A cartoon short | Made in Riptide' },
        { scene: 'presenter', start: 2, title: 'Presenter', line: 'A person, lit and talking | Made in Riptide', move: 'push' },
        { scene: 'blocklava', title: 'Lava Sea', line: 'Black rock on a red sea | Made in Riptide' },
        { scene: 'neon', title: 'Neon Night', line: 'Rain, neon and traffic | Made in Riptide' },
        { scene: 'wintersun', title: 'Winter Sun', line: 'Snow and pines | Made in Riptide', move: 'drift' },
        { scene: 'orbits', title: 'Orbits', line: 'The Earth at night | Made in Riptide' },
        { scene: 'alpine', title: 'First Light', line: 'A mountain morning | Made in Riptide' },
      ],
      end: { grid: [2, 5, 8, 9] },
    },
    cinema: {
      name: 'Quiet Places', look: 'cinema', music: 'calm',
      shots: [
        { scene: 'afterglow', title: 'Afterglow', line: 'The sea after sunset | Made in Riptide' },
        { scene: 'goldfield', title: 'Golden Field', line: 'Wheat against a low sun | Made in Riptide', move: 'drift' },
        { scene: 'wintersun', title: 'Winter Sun', line: 'Snow and pines | Made in Riptide' },
        { scene: 'livingroom', title: 'Living Room', line: 'An evening in | Made in Riptide', move: 'push' },
        { scene: 'night', title: 'Night Sea', line: 'Moonlight on dark water | Made in Riptide' },
        { scene: 'cavern', title: 'Cave of Light', line: 'Light through rock | Made in Riptide' },
      ],
      end: { grid: [1, 2, 3, 5], title: 'Quiet Places', line: 'Made in Riptide' },
    },
  };

  // ----- the window -----
  const flat = v => JSON.stringify(v, null, 1).replace(/\n\s*/g, ' ');
  const pretty = o => '{\n' + Object.entries(o).map(([k, v]) => `  ${JSON.stringify(k)}: ` + (Array.isArray(v) && v.some(x => x && typeof x === 'object')
    ? '[\n' + v.map(x => '    ' + flat(x)).join(',\n') + '\n  ]' : flat(v))).join(',\n') + '\n}';
  function open(lookName = 'reel') {
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    let lookSel = LOOKS[lookName] ? lookName : 'reel';
    const draw = () => {
      wrap.innerHTML = `<div class="modal shorts launch"><h3>Make a showcase reel</h3>
        <p class="formnote">A reel of short shots cut on the beat, each with a caption low on the left, from 3D scenes and your own clips and pictures; a grade over it, music played on real instruments that builds to a hit, and an end of four shots in a grid. It starts a new project; Undo brings back what was here.</p>
        <div class="shlooks">${Object.entries(LOOKS).map(([k, l]) => `<button class="shlook${k === lookSel ? ' on' : ''}" data-look="${k}"><b>${html(l.label)}</b><em>${html(l.about)}</em></button>`).join('')}</div>
        <label class="shlab" for="screelscript">Script</label>
        <textarea id="screelscript" class="shscript" spellcheck="false" wrap="off">${html(pretty(EXAMPLES[lookSel]))}</textarea>
        <p class="formnote">Each shot is a <b>scene</b> (${html(scenes().join(', '))}), a <b>clip</b> or an <b>image</b> (by its name in this project), with a <b>title</b> and a <b>line</b> for its caption, <b>beats</b> (how long), <b>start</b> (seconds into the scene) and <b>move</b> (${MOVES.map(m => m[0]).join(', ')}); a clip takes <b>from</b>. <b>end</b> takes <b>grid</b> (four shot numbers), <b>title</b> and <b>line</b>. <b>music</b> is ${Object.keys(Scores.BEDS).join(', ')} or none.</p>
        <p class="shmsg formnote" hidden></p>
        <div class="mbtns"><button class="btn" data-example>Start from the example</button><button class="btn" data-c>Cancel</button><button class="btn primary" data-make>Make the reel</button></div></div>`;
    };
    draw(); document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (e.target === wrap) return close(); if (!b) return;
      if (b.dataset.look) {
        const text = wrap.querySelector('#screelscript').value, mine = text !== pretty(EXAMPLES[lookSel]);
        lookSel = b.dataset.look; draw(); if (mine) wrap.querySelector('#screelscript').value = text; return;
      }
      if (b.dataset.c != null) return close();
      if (b.dataset.example != null) { wrap.querySelector('#screelscript').value = pretty(EXAMPLES[lookSel]); return; }
      if (b.dataset.make != null) {
        const msg = wrap.querySelector('.shmsg'), say = t => { msg.hidden = false; msg.textContent = t; };
        let sc; try { sc = JSON.parse(wrap.querySelector('#screelscript').value); } catch (err) { return say(`The script is not valid JSON: ${err.message}`); }
        sc.look = lookSel;
        b.disabled = true; say('Making it: the shots, the captions, the grade and the music (the first time, the instruments are fetched)…');
        try { const r = await build(sc); close(); status(`A ${Math.round(r.duration)} second reel: ${r.shots} shots${r.music ? `, music played on real instruments` : ''}${r.notes.length ? `. ${r.notes[0]}` : ''}`); }
        catch (err) { b.disabled = false; say(err.message); }
      }
    });
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape' && wrap.isConnected) { close(); document.removeEventListener('keydown', esc); } });
  }

  const addCmd = (label, run) => COMMANDS.push({ group: 'File', label, keys: [], run });
  addCmd('Make a showcase reel…', () => open());
  for (const [k, l] of Object.entries(LOOKS)) addCmd(`Make a showcase reel: ${l.label.split(':')[0]}`, () => open(k));

  Object.assign(LIVE.ops, {
    make_showcase: async a => {
      const sc = a?.script ? (typeof a.script === 'string' ? JSON.parse(a.script) : a.script) : a?.example ? structuredClone(EXAMPLES[a.example] || EXAMPLES.reel) : a;
      const r = await build(sc);
      return { ok: true, message: `made a ${r.duration.toFixed(1)} s reel in the ${r.look} look: ${r.shots} shots at ${r.bpm} beats a minute${r.music ? ', music played on real instruments' : ', no music'}`, ...r };
    },
    showcase_options: () => ({ looks: Object.fromEntries(Object.entries(LOOKS).map(([k, l]) => [k, l.about])), moves: Object.fromEntries(MOVES),
      scenes: Object.fromEntries(scenes().map(k => [k, `${World.PRESETS[k].label}: ${World.PRESETS[k].hint || ''}`])),
      music: Object.fromEntries(Object.entries(Scores.BEDS).map(([k, b]) => [k, b.about])),
      assets: Object.fromEntries(Object.entries(S.assets || {}).filter(([, a]) => ['video', 'image', 'svg', undefined].includes(a.kind)).map(([id, a]) => [a.name || id, a.kind || 'image'])), examples: EXAMPLES }),
  });

  return { LOOKS, LOOK_LIST, MOVES, EXAMPLES, build, open, check };
})();
