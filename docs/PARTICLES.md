# Particle emitters
Riptide's two-dimensional Particles layer and 3D World Effect both support editable,
repeatable particle streams. A particle has a seeded birth position, lifetime, velocity,
size, colour and opacity. A frame is evaluated from its time; it does not need to play previous
frames to render. This is useful for scrubbing, cinematic atmosphere and repeatable exports.

## Compositing a scene
1. Add Particles from the command palette. Choose Smoke, Mist or Embers in Design → Particles,
   or retain the existing confetti, sparks, snow, rain, bubbles, dust, stars, fireworks and warp.
2. Point launches from the origin; Box fills the layer rectangle (thin height = line);
   Ellipse fills an oval. Move/size the layer to place the emitter.
3. Rate determines births per second. Burst is a separate batch at the start. Stop after
   zero emits indefinitely; otherwise existing particles finish their lives. Life is seconds,
   varied ±25%; Seed controls reproducible variation.
4. Set direction/spread, speed, gravity, drag, wind, size and spin. In 2D gravity is positive
   down. End size scales birth size, so 300% makes an expanding puff.
5. Choose Random palette for independent colours, or Over life to interpolate Fill → Fill 2
   → Mid 1. Fade in/out are lifetime percentages; -1 keeps the original preset's fade.
   Use the keyframe diamonds for visual properties, e.g. shuttering size or fading.
   Specialized fireworks and warp are retained as distinct effects.
6. Limit ordinary particles to 4,000 per layer or less. Use smaller budgets especially with
   large translucent sprites; overdraw matters more than number alone. Set a shorter life
   or lower rate before increasing a budget.

## 3D world
Scene Editor → Add → Particle emitter. This is a World Effect (type:"fx",kind:"emitter")
rather than a separate project format. Pick a Point, Box or Sphere/ellipsoid, then try
Embers, Sparks, Dust, Smoke, Mist or Snow. A box and sphere take three dimensions in metres.
Rotate the emitter so its local +Y points where you want it to fly. Wind is local +X.
Gravity is negative down. Use Start and Emit for to start/stop at a precise shot time
(0 duration means continuous). Size m, End size m and alpha have key diamonds; the
position/turn/scale controls use the normal World animation. Birth/death colours interpolate
over each particle's own life; blend can be soft opacity or additive glow. Presets reset
emitter parameters, not actor/camera transforms. Atmosphere can be layered with scene lights
and existing volume, fog and film controls.

The 3D system uses a bounded, dynamic WebGL point buffer with a shader and 2,048
particles per emitter maximum. The current implementation is local-space:
moving/rotating the emitter carries the existing particles. Visual keys update current
particles. It does not integrate moving forces from old frames, simulate collisions
with meshes, generate volumetric density or supply a ray-traced fluid engine.
The native Cycles renderer receives the exact evaluated point positions, sizes,
colours and opacity from the WebGL scene. It draws camera-facing, depth-tested
soft emissive sprites, capped at 8,192 particles across a frame (not a ray-traced
volume). Both normal and additive styles render in the native path; the latter
is an approximation, not pixel-for-pixel blending parity. The native sprite
render and cleanup are covered by a real Cycles smoke test.

## MCP
For a 2D layer:

    {"type":"particles","name":"Warm embers","props":{"ptKind":"embers","ptEmitter":"ellipse","w":240,"h":50,"ptRate":100,"ptLife":3,"ptEndSize":20,"ptColorMode":"life","fill":"#fff1ad","fill2":"#ff7c27","mid1":"#5b1c0c","ptSeed":42,"ptLimit":600}}

Pass to add_layer; update_layer edits existing props and set_keyframes edits
numeric animatable properties. Rate/lifetime/seed and emitter shape aren't keyed.

For a world, include this object in add_world(props={"objects":[...]}) or retain
the other objects when editing update_layer:

    {"id":"embers","name":"Warm embers","type":"fx","kind":"emitter","at":[0,0.2,0],"turn":[0,0,0],"emitter":"point","emitRate":120,"emitBurst":30,"emitStart":0.2,"emitStop":4,"emitLife":3,"emitSeed":42,"emitSpeed":1.8,"emitSpread":35,"emitGravity":-0.2,"emitDrag":0.4,"emitWind":0.1,"emitSize":0.09,"emitEndSize":0.025,"emitAlpha":0.8,"emitFadeIn":8,"emitFadeOut":55,"emitColor":"#ffdf85","emitEndColor":"#e45420","emitBlend":"add","emitLimit":1024,"keys":{"emitAlpha":[{"t":0,"v":0},{"t":1,"v":0.8}]}}

Save/reopen with the existing project format. Use an isolated scene if experimenting
with an AI: it avoids editing the current project until the look is approved.
