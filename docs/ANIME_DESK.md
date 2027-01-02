# Direct a 3D anime sequence

Open a paused Video project and choose **Film → New anime**. **Anime example** is a silent, original eight-second scene: establish the station at dusk, recognise someone, answer with a wave. It is a starting point, not a finished anime film.

1. Pick a character build, hair, and palette. The same cast identity appears in linked shots.
2. Add cuts, choose a camera size, set minimum seconds, and select Locked or Slow dolly in.
3. Use the 24-frame acting exposure clock: **ones** (24 poses/s), **twos** (12), or **threes** (8). Frame 0 starts each shot, frame 24 is one second later. Acting cues must begin on a multiple of the exposure count.
4. Add a gesture and an expression at an exposure frame, then build the editable film. A cue is a performance transition, not a hand-drawn still or a new generated character.
5. In each world clip, open Scene Editor. The character's Pose exposure control lets you switch to smooth motion or a held cadence. Modify the ordinary Toon acts, poses, keyframes, lighting and camera. For translation/locomotion, key the root separately. This desk only offers stationary acting directions; it does not pretend that walking in place is a walk cycle travelling through the scene.
6. Reopen Film desk and apply linked cast appearance changes across all cuts, without replacing acting.
7. Save the editable project before exporting. The cel-look uses the existing WebGL pipeline; the native offline engine is not yet guaranteed to match those outlines and colours.

The animation clock holds the character's articulated body/face pose, including hand-edited pose keys. It does not step camera/light movement, world animation, or root translation. The project output frame rate is not changed; select 24 fps for exact traditional delivery cadence.

The sample is not a custom anime likeness generator, hand-painted anime asset catalogue, fully featured exposure sheet or feature-film-quality character model. These require further character art, lighting, staging, and production development. Audio is not generated unless explicitly selected in the existing narration controls.

From Flash or another connected MCP client, call `film_anime_options()` for the supported motions, palettes and complete scene script, then `film_build(script)`. `film_list()` reports current edited cue data and linked IDs; `film_update_cast(identity, hair_style, skin, hair, eyes, top, bottom, shoes)` can update linked appearances without touching shot motion.
