// ---------- people that look alive: faces, eyes, talking and more gestures ----------
// The photographed people (actors.js) have bones in the face: brows, lids, cheeks, nose, lips and jaw. Here they make
// expressions. A person wears a "mood" (People.MOODS: a smile, a frown, surprise...), changed over time by "moods"
// ([{t, mood}]) or by a beat of their directions ({do, mood}), each change eased over half a second, a gesture's own
// mood laid over it while the gesture lasts. Their eyes are never still: small quick jumps every second or two, the
// lids following the eyes up and down, and with "eyes": "camera" (or another person's id or name) they look at it,
// the head turning part of the way and the eyes the rest. While they talk their brows lift at the start of a phrase
// and on long words, a question ends on raised brows, and their hands move with the words unless "hands" is "still".
// A standing person can do any gesture on their own too: "gesture", from "gestureAt" seconds, again every
// "gestureEvery" seconds.
const People = (() => {
  if (typeof Actors === 'undefined' || typeof World === 'undefined' || !window.RiptideThree) return { MOODS: {}, moodList: () => [] };
  const T = window.RiptideThree, M = World.M, TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), deg = v => v * Math.PI / 180, rad = v => v * 180 / Math.PI;
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const q4 = (x, y, z, order = 'XYZ') => new T.Quaternion().setFromEuler(new T.Euler(deg(x), deg(y), deg(z), order));
  const wander = (t, s) => Math.sin(t * .31 + s) * .5 + Math.sin(t * .17 + s * 2.3) * .35 + Math.sin(t * .53 + s * 4.1) * .15;
  const seedOf = P => { let h = 2166136261; for (const ch of String(P.id || P.name || 'person')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  const rand = (h, k) => { let x = (h ^ Math.imul(k + 1, 2654435761)) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
  const G = () => Actors.GESTURES;

  // ----- the face: what each part of an expression moves -----
  // Each channel (0 to 1) moves face bones, in metres in the head's own frame (x to the person's left, y up, z ahead):
  // [bone, which side (1: both, mirrored; 'L' or 'R': that one; 0: the middle one), [x, y, z]]. Sized for a head
  // whose eyes are 6 cm apart, and scaled to the head they are on.
  const FX = {
    smile: [['MouthCorner', 1, [.006, .008, -.003]], ['Cheek', 1, [.0015, .004, .0015]], ['Caninus', 1, [.001, .0025, 0]], ['EyeBlinkBottom', 1, [0, .002, 0]], ['Upperlip', 1, [.0015, .0015, 0]], ['MouthBottom', 1, [.002, .002, 0]]],
    frown: [['MouthCorner', 1, [.0015, -.0065, -.001]], ['MBottomLip', 0, [0, .0015, .0015]], ['MouthBottom', 1, [0, .001, .0008]], ['Caninus', 1, [0, -.001, 0]]],
    browUp: [['InnerEyebrow', 1, [0, .0045, 0]], ['MMiddleEyebrow', 0, [0, .004, 0]], ['OuterEyebrow', 1, [0, .0035, 0]], ['EyeBlinkTop', 1, [0, .0008, 0]]],
    browIn: [['InnerEyebrow', 1, [-.004, -.006, .001]], ['MMiddleEyebrow', 0, [0, -.005, .001]], ['OuterEyebrow', 1, [0, -.0015, 0]], ['EyeBlinkTop', 1, [0, -.0015, 0]]],
    browSad: [['InnerEyebrow', 1, [-.0015, .006, 0]], ['MMiddleEyebrow', 0, [0, .0035, 0]], ['OuterEyebrow', 1, [0, -.0025, 0]]],
    wide: [['EyeBlinkTop', 1, [0, .0016, 0]], ['EyeBlinkBottom', 1, [0, -.0008, 0]]],
    squint: [['EyeBlinkTop', 1, [0, -.0016, 0]], ['EyeBlinkBottom', 1, [0, .0016, 0]], ['Cheek', 1, [0, .001, 0]]],
    heavy: [['EyeBlinkTop', 1, [0, -.003, 0]]],
    sneer: [['Caninus', 1, [0, .0035, 0]], ['MNose', 0, [0, .0012, 0]], ['Upperlip', 1, [0, .0015, 0]], ['MUpperLip', 0, [0, .001, 0]]],
    press: [['MUpperLip', 0, [0, -.0018, -.001]], ['Upperlip', 1, [0, -.0014, 0]], ['MBottomLip', 0, [0, .002, -.0008]], ['MouthBottom', 1, [0, .0014, 0]], ['MouthCorner', 1, [-.002, 0, 0]]],
    round: [['MouthCorner', 1, [-.004, 0, .002]], ['MUpperLip', 0, [0, 0, .003]], ['MBottomLip', 0, [0, 0, .003]], ['Upperlip', 1, [-.001, 0, .002]], ['MouthBottom', 1, [-.001, 0, .002]]],
    smirkL: [['MouthCorner', 'L', [.006, .0075, -.003]], ['Cheek', 'L', [.001, .003, .001]], ['Caninus', 'L', [0, .002, 0]], ['EyeBlinkBottom', 'L', [0, .0012, 0]]],
    smirkR: [['MouthCorner', 'R', [.006, .0075, -.003]], ['Cheek', 'R', [.001, .003, .001]], ['Caninus', 'R', [0, .002, 0]], ['EyeBlinkBottom', 'R', [0, .0012, 0]]],
  };
  const CHANNELS = [...Object.keys(FX), 'jaw', 'pitch', 'yaw', 'roll', 'gazeX', 'gazeY', 'laugh'];
  // An expression: how much of each channel, "jaw" open in degrees, the head turned (pitch down, yaw to their left,
  // roll toward their left shoulder) and where the eyes wander when they look at nothing in particular.
  const MOODS = {
    neutral: { label: 'Neutral', c: {} },
    smile: { label: 'Smile', c: { smile: .55, squint: .15 } },
    grin: { label: 'Big smile', c: { smile: 1, squint: .12, jaw: 3, browUp: .06 } },
    laugh: { label: 'Laughing', c: { smile: 1, squint: .65, jaw: 12, browUp: .25, pitch: -6, laugh: 1 } },
    confident: { label: 'Confident', c: { smile: .3, squint: .15, pitch: -4 } },
    interested: { label: 'Interested', c: { browUp: .4, wide: .3, smile: .2, roll: 5 } },
    thinking: { label: 'Thinking', c: { browIn: .3, press: .35, smirkL: .25, pitch: -3, yaw: 6, roll: 6, gazeX: -14, gazeY: 12 } },
    unsure: { label: 'Unsure', c: { browUp: .55, press: .45, frown: .2, roll: 6 } },
    surprised: { label: 'Surprised', c: { browUp: 1, wide: 1, jaw: 9, round: .5, pitch: -4 } },
    worried: { label: 'Worried', c: { browSad: .8, browUp: .25, press: .45, frown: .25 } },
    scared: { label: 'Scared', c: { browUp: .8, browSad: .7, wide: 1, jaw: 5, frown: .35, pitch: 3 } },
    sad: { label: 'Sad', c: { frown: .75, browSad: 1, heavy: .25, pitch: 7, gazeY: -8 } },
    tired: { label: 'Tired', c: { heavy: .6, browSad: .25, press: .1, pitch: 5, roll: 4 } },
    angry: { label: 'Angry', c: { browIn: 1, frown: .35, press: .6, sneer: .25, squint: .15, pitch: 4 } },
    disgust: { label: 'Disgusted', c: { sneer: 1, frown: .45, browIn: .55, squint: .45, pitch: -3, yaw: -8 } },
    smirk: { label: 'Smirk', c: { smirkR: .85, browUp: .1, squint: .1, pitch: -2, roll: -3 } },
    yawn: { label: 'Yawning', c: { jaw: 22, heavy: .7, browUp: .45, round: .3, pitch: -10 } },
  };
  const moodList = () => Object.entries(MOODS).map(([k, m]) => [k, m.label]);
  const vecOf = name => MOODS[name]?.c || null;
  const zero = () => Object.fromEntries(CHANNELS.map(k => [k, 0]));
  const addInto = (a, b, w) => { if (b && w) for (const k in b) a[k] = (a[k] || 0) + b[k] * w; return a; };

  // ----- what they feel at T: a beat's mood, then the timeline, then their own -----
  function moodAt(P, t) {
    if (P.plan && World.planAt) { const m = World.planAt(P, t); if (m?.mood && MOODS[m.mood]) return m.mood; }
    if (Array.isArray(P.moods) && P.moods.length) { let cur = null; for (const x of P.moods) if (x && +x.t <= t + 1e-6 && (!cur || +x.t >= +cur.t)) cur = x; if (cur && MOODS[cur.mood]) return cur.mood; }
    return MOODS[P.mood] ? P.mood : 'neutral';
  }
  const hasMoods = P => !!(MOODS[P.mood] && P.mood !== 'neutral') || (Array.isArray(P.moods) && P.moods.length) || !!P.plan?.beats?.some?.(b => b?.mood);
  // eased: the moods of the half second around T averaged, so a change starts a little early and settles smoothly
  const EASE = [-.36, -.28, -.2, -.12, -.04, .04, .12];
  function feltAt(P, t) {
    const c = zero();
    if (hasMoods(P)) for (const d of EASE) addInto(c, vecOf(moodAt(P, Math.max(0, t + d))), 1 / EASE.length);
    // a gesture's own face while it lasts
    const A = P.act, gm = A && G()[A.name]?.mood, w = clamp(+A?.w || 0, 0, 1);
    if (gm && w > 0) { const v = vecOf(gm); for (const k of CHANNELS) c[k] = c[k] * (1 - w) + (v[k] || 0) * w; }
    return c;
  }

  // ----- talking: when each line is said and where its words start -----
  const linesOf = P => typeof P.say === 'string' ? (P.say.trim() ? [{ t: +P.sayAt || 0, text: P.say, rate: P.sayRate, vox: P.sayVox }] : []) : Array.isArray(P.say) ? P.say.filter(l => l && l.text) : [];
  const spoken = new Map();
  function speech(P) {
    const lines = linesOf(P); if (!lines.length) return [];
    const key = JSON.stringify(lines); if (spoken.has(key)) return spoken.get(key);
    const out = [];
    for (const line of lines) {
      // the same timing as the lips (actors.js): the voice's own when the line was said, else its pace
      const words = [], text = String(line.text); let phrase = true;
      for (const x of Actors.wordsOf(line)) {
        const bare = x.w.replace(/[^a-z0-9']/gi, ''); if (!bare) { if (x.stop) phrase = true; continue; }
        const long = bare.replace(/[^a-z]/gi, '').length;
        const amp = phrase ? 1 : long >= 7 ? .6 : /^[A-Z]{2,}$/.test(bare) ? .9 : 0; if (amp) words.push([x.s0, amp]);
        phrase = x.stop > 0;
      }
      const t0 = +line.t || 0, at = Actors.lineEnd(line);
      // a question ends on raised brows
      if (/\?\s*$/.test(text)) words.push([Math.max(t0, at - .45), 1]);
      out.push({ t0, t1: at, words });
    }
    if (spoken.size > 60) spoken.delete(spoken.keys().next().value);
    spoken.set(key, out); return out;
  }
  // the brows lifting on a phrase's first word and on long ones: up in 0.1 s, held, down over 0.35 s
  const pulse = u => u < 0 ? 0 : u < .1 ? smooth(u / .1) : u < .22 ? 1 : u < .57 ? 1 - smooth((u - .22) / .35) : 0;
  function talkBrows(P, t) {
    let b = 0;
    for (const L of speech(P)) { if (t < L.t0 - .1 || t > L.t1 + .6) continue; for (const [at, amp] of L.words) b = Math.max(b, amp * pulse(t - at + .05)); }
    return b;
  }
  // the hands moving with the words while standing and talking (eased in a little before, out a little after)
  function talkAct(P, t) {
    for (const L of speech(P)) {
      if (t < L.t0 - .35 || t > L.t1 + .7) continue;
      const w = Math.min(smooth((t - L.t0 + .35) / .5), smooth((L.t1 + .7 - t) / .6)) * .8;
      if (w > .01) return { name: 'talk', u: t - L.t0 + 3, dur: L.t1 - L.t0 + 10, w };
    }
    return null;
  }
  // a gesture done standing: from "gestureAt", again every "gestureEvery" seconds (never sooner than it takes)
  function ownGesture(P, t) {
    const g = G()[P.gesture]; if (!g) return null;
    const len = +P.gestureFor > 0 ? clamp(+P.gestureFor, .2, 600) : g.len, every = +P.gestureEvery > 0 ? Math.max(+P.gestureEvery, len + .3) : 0;
    let u = t - (+P.gestureAt || 0); if (u < 0) return null;
    if (every) u %= every; if (u > len) return null;
    return { name: P.gesture, u, dur: len, w: Math.min(smooth(u / .35), smooth((len - u) / .4)) };
  }

  // ----- eyes: what they look at -----
  // the prop TO (an id or a name) in the world's list
  function findTo(list, to) {
    let hit = null; const walk = L => { for (const Q of Array.isArray(L) ? L : []) { if (hit) return; if (Q && (Q.id === to || Q.name === to)) hit = Q; walk(Q?.children); } };
    walk(list); return hit;
  }
  // where the person P should look at T, in their own frame in metres (x to their left, y up from their feet, z
  // ahead), from the world being drawn: the film camera, or another prop's face or middle
  function gazeTarget(P, t) {
    const want = P.eyes; if (!want || want === 'ahead') return null;
    const ctx = World.stageCtx; if (!ctx || !P.id || !World.partMatrix) return null;
    const self = World.partMatrix(ctx.o, P.id, ctx.t); if (!self) return null;
    let at;
    if (want === 'camera') at = ctx.cam.position.clone();
    else {
      const Q = findTo(ctx.o.objects, want); if (!Q || Q.id === P.id) return null;
      const f = World.partMatrix(ctx.o, Q.id, ctx.t); if (!f) return null;
      const h = World.aimHeight?.(Q, 'face') ?? (+(Q.size?.[1]) || 1) / 2;
      at = new T.Vector3(0, h * M, 0).applyMatrix4(f.m);
    }
    return at.applyMatrix4(self.m.clone().invert()).divideScalar(M);
  }
  // the quick jumps the eyes make: piecewise still, each jump 40 ms, a new one in each 1.3 s slot at a time of its own
  function saccade(P, t, small) {
    const h = seedOf(P), slot = 1.3, n = Math.floor(t / slot), at = k => k * slot + rand(h, k * 3) * .9;
    const aim = k => small ? [(rand(h, k * 3 + 1) - .5) * 2.4, (rand(h, k * 3 + 2) - .5) * 1.2] : [(rand(h, k * 3 + 1) - .5) * 12, (rand(h, k * 3 + 2) - .5) * 5];
    const k = t >= at(n) ? n : n - 1, f = smooth((t - at(k)) / .04), a = aim(k - 1), b = aim(k);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  // the same channels as movements of a made person's face (human.js), which has the 52 usual ones
  const MADE = {
    smile: { mouthSmile: .74, cheekSquint: .24, cheekRaiser: .14, mouthDimple: .09, eyeSquint: .13 }, frown: { mouthFrown: .85, mouthShrugLower: .4 }, browUp: { browInnerUp: .75, browOuterUp: .7 }, browIn: { browDown: 1, noseSneer: .12, eyeSquint: .1 },
    browSad: { browInnerUp: 1, browDown: .25, mouthFrown: .1 }, wide: { eyeWide: 1 }, squint: { eyeSquint: .8, cheekRaiser: .35 }, heavy: { eyeBlink: .42 }, sneer: { noseSneer: 1, mouthUpperUp: .55 }, press: { mouthPress: .7, mouthRollUpper: .2, mouthRollLower: .25 },
    round: { mouthPucker: .45, mouthFunnel: .5 }, smirkL: { mouthSmile_L: .9, cheekSquint_L: .5, mouthDimple_L: .35 }, smirkR: { mouthSmile_R: .9, cheekSquint_R: .5, mouthDimple_R: .35 },
  };
  const SIDED = new Set(['jawForward', 'jawLeft', 'jawOpen', 'jawRight', 'mouthClose', 'mouthFunnel', 'mouthLeft', 'mouthPucker', 'mouthRight', 'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper']);
  // everyone smiles their own way: more with the corners or more with the upper lip, wide or narrow, one side ahead of the other
  function smileOf(W) { const d = Human.dice((+W.seed || 0) * 89 + 37), g = () => clamp(d.g(), -1.7, 1.7), u = g(); return { corner: 1 - .08 * u + .07 * g(), upper: Math.max(.06, .25 + .10 * u), lower: Math.max(.02, .20 + .12 * g()), open: Math.max(0, .045 + .035 * g()), stretch: Math.max(0, .20 + .14 * g()), dimple: Math.max(0, .06 + .16 * g()), nose: Math.max(0, .01 + .04 * g()), eyes: .13 + .07 * g(), side: .10 * g() }; }
  // and no face is the same on both sides, or quite at rest: a brow higher, a lid lower, a mouth that sits a little to one side
  function restOf(W) { const d = Human.dice((+W.seed || 0) * 97 + 11), g = () => clamp(d.g(), -1.6, 1.6); return { brow: .09 * g(), browSide: .11 * g(), inner: .10 * g(), lid: .05 * g(), lidSide: .035 * g(), mouth: .05 * g(), jaw: .02 * g(), corner: .04 * g() }; }
  function madeFace(c, m, blink, look, P, kit) {
    const w = {}, put = (n, v) => { if (!v) return; if (SIDED.has(n) || /_[LR]$/.test(n)) w[n] = (w[n] || 0) + v; else { w[n + '_L'] = (w[n + '_L'] || 0) + v; w[n + '_R'] = (w[n + '_R'] || 0) + v; } };
    for (const [ch, list] of Object.entries(MADE)) { const v = clamp(c[ch] || 0, -.2, 1.25); if (Math.abs(v) > .002) for (const [n, k] of Object.entries(list)) put(n, v * k); }
    // a wide smile parts the lips over the upper teeth and gathers the eyes; no two sides of a face smile quite alike
    const wide = clamp(((c.smile || 0) - .5) / .45, 0, 1), own = kit.smile ||= smileOf(kit.W); if (wide > 0) { put('mouthUpperUp', own.upper * wide); put('mouthLowerDown', own.lower * wide); put('jawOpen', own.open * wide); put('mouthStretch', own.stretch * wide); put('mouthDimple', own.dimple * wide); put('noseSneer', own.nose * wide); put('cheekRaiser', .08 * wide); put('eyeSquint', own.eyes * wide); put('eyeBlink', .05 * wide); put('browDown', .10 * wide); }
    for (const n of ['mouthSmile', 'mouthDimple', 'mouthUpperUp', 'mouthStretch', 'cheekSquint']) { const k = n === 'mouthSmile' ? own.corner : 1, lean = own.side * clamp(c.smile || 0, 0, 1) * (n === 'mouthUpperUp' ? 1.6 : 1); w[n + '_L'] = (w[n + '_L'] || 0) * k * (1 + lean); w[n + '_R'] = (w[n + '_R'] || 0) * k * (1 - lean); }
    const my = kit.atRest ||= restOf(kit.W); for (const [s, k] of [['_L', 1], ['_R', -1]]) { put('browOuterUp' + s, my.brow + k * my.browSide); put('browInnerUp' + s, .5 * my.brow + .6 * k * my.browSide + my.inner); put('mouthSmile' + s, k * my.corner); } put(my.mouth > 0 ? 'mouthLeft' : 'mouthRight', Math.abs(my.mouth)); put(my.jaw > 0 ? 'jawLeft' : 'jawRight', Math.abs(my.jaw));
    const talk = m?.talking || (m?.open || 0) > .01, jaw = (c.jaw || 0) / 24 * (m?.talking ? .5 : 1); put('jawOpen', jaw);
    if (talk) { const o = m.open; put('jawOpen', .46 * o); put('mouthLowerDown', .30 * o + .1 * m.wide); put('mouthUpperUp', .16 * o + .08 * m.wide); put('mouthStretch', .22 * m.wide); put('mouthSmile', .14 * m.wide); put('mouthFunnel', .5 * m.round); put('mouthPucker', .55 * m.round); put('mouthRollLower', .75 * (m.tuck || 0) + .3 * (m.press || 0)); put('mouthUpperUp', .25 * (m.tuck || 0)); put('mouthPress', .55 * (m.press || 0)); put('mouthRollUpper', .3 * (m.press || 0)); }
    else { put('mouthShrugLower', .09); put('mouthSmile', .15); }
    // eyes at rest are a little less than wide open, and the lids go with where they look
    const lids = .12 + my.lid + (+kit.W.lids || 0) / 100 * .35 - .06 * clamp(c.wide || 0, 0, 1) - .13 * wide;
    look.forEach(([yaw, pitch], i) => { const s = i ? '_R' : '_L', out = i ? -yaw : yaw; put('eyeLookDown' + s, clamp(-pitch / 26, 0, 1)); put('eyeLookUp' + s, clamp(pitch / 26, 0, 1)); put('eyeLookOut' + s, clamp(out / 34, 0, 1)); put('eyeLookIn' + s, clamp(-out / 34, 0, 1)); });
    put('eyeSquint', .03); for (const s of ['_L', '_R']) { const was = w['eyeBlink' + s] || 0; w['eyeBlink' + s] = clamp(Math.max(lids + (s === '_L' ? 1 : -1) * my.lidSide + was, blink), 0, 1); if (blink > .3) { w['eyeWide' + s] = (w['eyeWide' + s] || 0) * (1 - blink); w['eyeLookDown' + s] = (w['eyeLookDown' + s] || 0) * (1 - blink); } }
    // set by hand: "face" on the person holds any of the 52 by name, 0 to 100
    for (const [n, v] of Object.entries(P.expression || {})) if (+v) put(n, +v / 100);
    return w;
  }

  // ----- laid over the skeleton once the body is posed (actors.js calls this for each photographed person) -----
  World.faceHook = (real, P, t, mouth) => {
    const bone = {}; real.traverse(n => { if (n.isBone && (/^face_/.test(n.name) || /^mixamorig(Head|Neck|LeftEye|RightEye|LeftShoulder|RightShoulder|Spine2)$/.test(n.name))) bone[n.name] = n; });
    const head = bone.mixamorigHead, made = typeof Human !== 'undefined' && Human && real.children[0]?.userData.human; if (!(bone.face_MJaw || made) || !head) return;
    const eL = bone.mixamorigLeftEye, eR = bone.mixamorigRightEye;
    const k = eL && eR ? clamp(Math.abs(eL.position.x - eR.position.x) / .06, .3, 3) : 1;
    const c = feltAt(P, t), s = seedOf(P) % 1000;
    // a face is never quite still: a brow lifting now and then, the lips easing
    c.browUp += .14 * Math.max(0, wander(t * .9, s)) ** 2; c.press += .1 * Math.max(0, wander(t * .7, s + 5)) ** 2; c.smile += .05 * wander(t * .4, s + 9);
    if (mouth?.talking || linesOf(P).length) c.browUp += .7 * talkBrows(P, t);
    // the expression
    if (!made) for (const [ch, list] of Object.entries(FX)) {
      const w = clamp(c[ch] || 0, -.3, 1.3); if (Math.abs(w) < .001) continue;
      for (const [name, side, [x, y, z]] of list) {
        const sides = side === 1 ? [['L', 1], ['R', -1]] : side === 'L' ? [['L', 1]] : side === 'R' ? [['R', -1]] : [['M', 1]];
        for (const [sd, sg] of sides) { const b = bone[`face_${sd === 'M' ? '' : sd}${name}`]; if (b) b.position.add(new T.Vector3(x * sg, y, z).multiplyScalar(w * k)); }
      }
    }
    // talking already sets the jaw; the expression's own opening is added (a smile while talking stays a smile)
    if (c.jaw && !made) bone.face_MJaw.quaternion.multiply(q4(c.jaw * (mouth?.talking ? .5 : 1), 0, 0));
    // the head: as the mood carries it, and a laugh shakes it and the shoulders
    const lw = clamp(c.laugh || 0, 0, 1), bob = lw ? Math.abs(Math.sin(t * 8.5)) : 0;
    head.quaternion.multiply(q4((c.pitch || 0) - 5 * lw * bob, c.yaw || 0, c.roll || 0));
    if (lw) { for (const [n, sg] of [['mixamorigLeftShoulder', 1], ['mixamorigRightShoulder', -1]]) bone[n]?.quaternion.multiply(q4(0, 0, sg * 4 * lw * bob));
      bone.mixamorigSpine2?.quaternion.multiply(q4(2.5 * lw * bob, 0, 0)); }
    // the eyes: on what they look at if they can see it, the rest of the time wandering in small jumps; the lids follow
    if (!eL || !eR) return;
    const look = [];
    const to = P._eyeAt ? new T.Vector3(...P._eyeAt) : null;
    real.updateMatrixWorld(true);
    const hq = head.getWorldQuaternion(new T.Quaternion()).invert();
    const [sx, sy] = saccade(P, t, !!to);
    let pitchSum = 0;
    for (const e of [eL, eR]) {
      let yaw, pitch;
      if (to) {
        const d = to.clone().sub(e.getWorldPosition(new T.Vector3())).applyQuaternion(hq);
        yaw = rad(Math.atan2(d.x, d.z)); pitch = rad(Math.atan2(d.y, Math.hypot(d.x, d.z)));
        // out of the eyes' reach (behind them): a glance as far as they go
        yaw = clamp(yaw, -32, 32); pitch = clamp(pitch, -24, 20);
      } else {
        const now = new T.Euler().setFromQuaternion(e.quaternion, 'YXZ');
        yaw = rad(now.y) + (c.gazeX || 0); pitch = -rad(now.x) + (c.gazeY || 0);
      }
      yaw = clamp(yaw + sx, -35, 35); pitch = clamp(pitch + sy, -26, 22);
      e.quaternion.copy(q4(-pitch, yaw, 0, 'YXZ')); pitchSum += pitch; look.push([yaw, pitch]);
    }
    if (made) { Human.express(real.children[0], P.id || P.name || 'x', madeFace(c, mouth, Actors.blinkAt(P, t), look, P, made)); return; }
    const p = pitchSum / 2;
    for (const sd of ['L', 'R']) {
      bone[`face_${sd}EyeBlinkTop`]?.position.add(new T.Vector3(0, .00009 * p * k, 0));
      bone[`face_${sd}EyeBlinkBottom`]?.position.add(new T.Vector3(0, .00004 * p * k, 0));
    }
  };

  // ----- a person built at T: what they look at, a gesture of their own, their hands as they talk -----
  const wasPerson = World.custom.person;
  function extrasFor(P, t) {
    const extra = {};
    const m = P.plan ? World.planAt?.(P, t) : null;
    const standing = m ? !m.moving && m.move === 'idle' : !P.move || P.move === 'idle';
    if (!m?.act) {
      const own = ownGesture(P, t);
      const act = own && own.w > 0 ? own : standing && P.hands !== 'still' ? talkAct(P, t) : null;
      if (act) extra.act = act;
    }
    const to = gazeTarget(P, t);
    if (to) {
      // the head turns part of the way (from about where it is), the eyes the rest; nothing behind them
      const h = (+P.height || 1.75) * .93, yaw = rad(Math.atan2(to.x, to.z)), up = rad(Math.atan2(to.y - h, Math.hypot(to.x, to.z)));
      if (Math.abs(yaw) < 115) { extra._eyeAt = to.toArray(); extra._look = [clamp(yaw * .6, -60, 60), clamp(up * .55, -25, 25)]; if (!P.plan) extra.look = extra._look; }
    }
    return extra;
  }
  World.custom.person = (P, t = 0) => {
    if (!Actors.isPhoto(P.body)) return wasPerson(P, t);
    const extra = extrasFor(P, t);
    return wasPerson(Object.keys(extra).length ? { ...P, ...extra } : P, t);
  };

  // ----- more gestures, for anyone -----
  const sn = (u, hz, p = 0) => Math.sin(u * TAU * hz + p);
  const env = (u, dur, a = .35, b = .35) => clamp(Math.min(u / a, (dur - u) / b), 0, 1);
  const bell = (u, dur) => Math.sin(Math.PI * clamp(u / dur, 0, 1));
  Object.assign(Actors.GESTURES, {
    thumbsup: { label: 'Thumbs up', len: 2, mood: 'smile', R: () => ({ at: [.1, .02, .33], pole: [.8, -1, -.3], fingers: [1, 1, 1, 1], thumb: -.4, thumbBase: [-80, 0, 35],
      aim: { fingers: [-.35, 0, 1], palm: [-1, 0, 0] } }), head: () => [-3, 0, 3] },
    peace: { label: 'Peace sign', len: 2, mood: 'grin', R: () => ({ at: [.17, .09, .22], pole: [1, -.6, -.2], fingers: [-.2, -.2, 1, 1], thumb: .9,
      aim: { fingers: [0, 1, .15], palm: [0, 0, 1] } }), head: () => [-2, 0, -6] },
    ok: { label: 'OK sign', len: 2, mood: 'smile', R: () => ({ at: [.11, -.02, .32], pole: [.8, -1, -.3], fingers: [1, -.15, -.1, 0], thumb: .4, thumbBase: [0, -15, 30],
      aim: { fingers: [.1, 1, .3], palm: [0, 0, 1] } }) },
    stop: { label: 'Stop (palm out)', len: 2, mood: 'angry', R: () => ({ at: [.07, .02, .44], pole: [.8, -1, -.2], fingers: [-.2, -.2, -.2, -.2], thumb: -.1,
      aim: { fingers: [0, 1, .1], palm: [0, 0, 1] } }), head: () => [3, 0, 0] },
    fistpump: { label: 'Fist pump', len: 1.6, mood: 'grin', R: (u, s, dur) => { const k = Math.max(0, sn(u, 1.25, -Math.PI / 2)); return { at: [.2, -.12 + .12 * k, .25 - .05 * k], pole: [.8, -1, -.4], curl: 1, thumb: .9,
      aim: { fingers: [0, .3, 1], palm: [-1, 0, 0] } }; }, head: () => [-6, 0, 0], spine: () => [-3, 0, 0] },
    count: { label: 'Count on the fingers', len: 3, L: (u) => { const n = Math.min(3, Math.floor(u / .8) + 1); return { at: [.13, -.06, .32], pole: [1, -1, -.3], fingers: [0, n > 1 ? 0 : 1, n > 2 ? 0 : 1, 1], thumb: .8,
      aim: { fingers: [.2, 1, .2], palm: [0, 0, -1] } }; }, R: () => ({ at: [.07, -.04, .31], pole: [1, -1, -.3], curl: .9, index: 0, thumb: .8 }), head: () => [8, 0, 0] },
    present: { label: 'Present (open hand)', len: 2.4, mood: 'smile', R: () => ({ at: [.38, -.2, .25], pole: [.6, -1, -.4], curl: -.1, thumb: 0, twist: 95, wrist: [-15, 0, 0] }), head: () => [0, -14, 0] },
    welcome: { label: 'Arms open (welcome)', len: 2.4, mood: 'grin', both: (u, s, dur) => { const e = bell(u, dur) ** .5; return { at: [.3 + .1 * e, -.15 + .05 * e, .2], pole: [.6, -1, -.4], curl: -.05, thumb: 0, twist: 80, wrist: [-15, 0, 0] }; }, head: () => [-5, 0, 0], spine: () => [-3, 0, 0] },
    scratch: { label: 'Scratch the head', len: 2.4, mood: 'unsure', R: u => ({ at: [.08, .4 + .012 * sn(u, 4), .04], pole: [1, -.2, .3], curl: .45 + .2 * sn(u, 4), thumb: .4, twist: -40 }), head: () => [4, 0, -8] },
    wipebrow: { label: 'Wipe the brow', len: 2, mood: 'tired', R: (u, s, dur) => { const k = clamp(u / dur, 0, 1); return { at: [.17 - .1 * smooth((k - .25) / .5), .31, .17], pole: [1, -.6, .2], curl: .25, thumb: .2, aim: { fingers: [-1, .15, 0], palm: [0, -.1, -1] } }; }, head: () => [-6, 0, 0] },
    covermouth: { label: 'Cover the mouth', len: 2, mood: 'surprised', R: () => ({ at: [.06, .14, .2], pole: [.6, -1, 0], curl: .15, thumb: .1, aim: { fingers: [-.75, .65, .1], palm: [0, .1, -1] } }), head: () => [3, 0, 0] },
    laugh: { label: 'Laugh', len: 2.5, mood: 'laugh', both: (u, s) => ({ at: [.17, -.32 + .02 * Math.abs(sn(u, 4.2)), .14], pole: [1, -1, -.5], curl: .45, thumb: .3, twist: 10 }), spine: (u, s, dur) => [6 * env(u, dur, .3, .5), 0, 0] },
    yawn: { label: 'Yawn', len: 3, mood: 'yawn', R: (u, s, dur) => ({ at: [.02, .24, .19], pole: [.6, -1, 0], curl: .5, thumb: .3, twist: 0, wrist: [-10, 0, 0] }), head: () => [-8, 0, 0], shrug: (u, s, dur) => 8 * bell(u, dur) },
    stretch: { label: 'Stretch', len: 3, mood: 'tired', both: (u, s, dur) => { const e = bell(u, dur) ** .6; return { at: [.15, .15 + .5 * e, .05], pole: [1, -.3, -.6], curl: -.1, thumb: 0, twist: 90 * e, wrist: [-20 * e, 0, 0] }; },
      spine: (u, s, dur) => [-8 * bell(u, dur), 0, 0], head: (u, s, dur) => [-12 * bell(u, dur), 0, 0] },
    rubhands: { label: 'Rub the hands', len: 2.4, mood: 'smile', both: (u, s) => ({ at: [.035, -.14 + .018 * sn(u, 3, s > 0 ? 0 : Math.PI), .27 + .03 * sn(u, 3)], pole: [1, -1, -.3], curl: .05, thumb: .1, aim: { fingers: [-.3, .5, .8], palm: [-1, 0, 0] } }) },
    cold: { label: 'Cold (hug yourself)', len: 3, mood: 'worried', crouch: .08, L: (u) => ({ at: [-.1 + .004 * sn(u, 11), -.12, .14], pole: [1, -1, .05], curl: .5, twist: 0 }), R: (u) => ({ at: [-.11, -.09 + .004 * sn(u, 11, 1), .17], pole: [1, -1, .05], curl: .5, twist: 0 }),
      shrug: () => 9, head: () => [6, 0, 0] },
    watch: { label: 'Check the watch', len: 2.2, L: () => ({ at: [.05, -.08, .3], pole: [1, -1, -.2], curl: .6, thumb: .3, twist: -60, wrist: [-15, 0, 0] }), head: () => [22, 8, 0], neck: () => [6, 0, 0] },
    headtilt: { label: 'Tilt the head', len: 2, mood: 'interested', head: (u, s, dur) => [0, 0, 12 * env(u, dur, .4, .5)], arms: false },
    sigh: { label: 'Sigh', len: 2.4, mood: 'tired', shrug: (u, s, dur) => { const k = clamp(u / dur, 0, 1); return 10 * Math.sin(Math.PI * clamp(k / .45, 0, 1)) - 6 * smooth((k - .45) / .3) * env(u, dur, .1, .5); },
      head: (u, s, dur) => [7 * smooth(u / dur * 2 - .6) * env(u, dur, .1, .5), 0, 0], arms: false },
    drink: { label: 'Drink a coffee', len: 3, prop: 'cup', R: (u, s, dur) => { const k = clamp(u / dur, 0, 1), up = Math.sin(Math.PI * clamp((k - .2) / .55, 0, 1)) ** .7;
      return { at: [.1 - .07 * up, -.18 + .36 * up, .26 - .1 * up], pole: [.8, -1, -.2], curl: .55, thumb: .4, twist: 5, aim: { fingers: [-.6, 0, .8 - .5 * up], palm: [-.7, -.2 + .5 * up, -.3] } }; },
      head: (u, s, dur) => { const k = clamp(u / dur, 0, 1), up = Math.sin(Math.PI * clamp((k - .25) / .45, 0, 1)); return [-10 * up, 0, 0]; } },
  });
  // the moods of the old gestures
  for (const [k, mood] of Object.entries({ cheer: 'grin', think: 'thinking', scared: 'scared', facepalm: 'tired', shrug: 'unsure', wave: 'smile', salute: 'confident', beckon: 'smile', crossarms: 'confident' }))
    if (Actors.GESTURES[k] && !Actors.GESTURES[k].mood) Actors.GESTURES[k].mood = mood;

  // ----- the inspector: face, eyes, a gesture of their own -----
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const opt = (k, v, list) => `<select data-k="${k}">${list.map(([a, b]) => `<option value="${esc(a)}"${String(v ?? '') === String(a) ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
  function others(P) {
    const out = [], n = {}, word = { person: 'Person', toon: 'Character', blocky: 'Block figure' };
    const walk = L => { for (const Q of Array.isArray(L) ? L : []) { if (Q && ['person', 'toon', 'blocky'].includes(Q.type)) { n[Q.type] = (n[Q.type] || 0) + 1; if (Q !== P && Q.id) out.push([Q.id, Q.name || `${word[Q.type]} ${n[Q.type]}`]); } walk(Q?.children); } };
    walk(SceneEd.layer?.p?.objects); return out;
  }
  if (typeof SceneEd !== 'undefined') SceneEd.extras.push({
    inspector(P) {
      if (P.type !== 'person' || !Actors.isPhoto(P.body)) return '';
      const gest = Object.entries(Actors.GESTURES).map(([k, g]) => [k, g.label]);
      return `<div class="hd">Face and eyes</div>
        <label class="f"><span>Expression</span>${opt('mood', MOODS[P.mood] ? P.mood : '', [['', 'Neutral'], ...moodList().filter(([k]) => k !== 'neutral')])}</label>
        <label class="f"><span>Looks at</span>${opt('eyes', P.eyes || '', [['', 'Ahead and around'], ['camera', 'The camera'], ...others(P)])}</label>
        <label class="f"><span>Gesture</span>${opt('gesture', P.gesture || '', [['', 'None'], ...gest])}</label>
        ${P.gesture ? `<label class="f"><span>At s</span><input type="number" step=".1" min="0" data-k="gestureAt" value="${+P.gestureAt || 0}"></label>
        <label class="f"><span>Again every s</span><input type="number" step=".5" min="0" data-k="gestureEvery" value="${+P.gestureEvery || 0}" title="0 does it once"></label>` : ''}
        <label class="f"><span>Talking hands</span>${opt('hands', P.hands || '', [['', 'Move as they talk'], ['still', 'Keep still']])}</label>
        <p class="note">Their eyes make small quick moves and the lids follow them. The camera means eye contact: the head turns part of the way. Directions can change the expression beat by beat.</p>`;
    },
  });
  return { MOODS, moodList, FX, moodAt, speech, extrasFor };
})();
