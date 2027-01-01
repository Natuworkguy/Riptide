# Cinematic lighting: mist with real shadows

The **Cinematic window study** world preset is an editable room, not a generated
image. Its walls, window opening, mullions, desk, objects, lights and camera are
separate 3D scene objects. In the scene editor you can move the camera and
lighting, or replace the desk with your own actor. The preset has a gently
keyframed camera move. Export a PNG or movie normally.

Under the World inspector, **Volumetric mist** traces the actual shaded air
before photographic effects and grading:

* **Volumetric mist %** is the density (0 disables it; start at 25–60 in a room).
* **Mist reach m** is the finite distance from the camera within which light
  scatters (2–60 m; 20 m by default). Keep the reach sufficient for the room.
* **Forward scatter %** makes the air brighter looking toward a light
  (0–80; 40 by default). High values create strong backlit shafts.

The Preview renderer ray-marches from the camera to the first opaque surface,
sampling the real shadow depth maps of the sun and strongest shadow-casting
spotlight. Changing a window's geometry changes shafts; no image-based
thresholding or painted cone makes those shadows. Preview integrates first
order scattering and absorption in linear HDR. To keep interactive cost
bounded it uses 64 fixed samples and two shadow maps, not multiple scattering
or point-light volumes.

For final renders, **Render → Photoreal: rendered natively** uses a finite
participating medium with Cycles volume scattering and absorption, including
all of the scene's actual lights and indirect lighting. Requires the native
renderer. The in-browser Path traced mode does not yet trace participating
media. This is a light-transport feature, not a photoreal person generator; a
scene still needs well-built subjects, surfaces, textures and lighting.

Older projects are unchanged when Volumetric mist is off. The old Lens Light
shafts filter and spot beam cones are still available when it is off. New
physical mist disables these legacy non-occluded effects to avoid doubling
shafts. Physical mist also replaces the legacy Height fog pass. Set ordinary Fog
to zero in interiors where the participating medium alone should control the air.

Make a dark room with a real hole in its wall, not a glowing rectangular plane.
Place a broad, bright spot outside, point it across the set, and use actual
window bars to separate the beams. Add a warmly colored table lamp for contrast,
and leave enough negative light (deep shadows) to see the shafts. Frame and
focus your subject deliberately. Agents use add_world(scene="cinema") or
set the three world properties above.

## Film response and exposure

Under the world's existing **Lens** section, choose **Neutral film (AgX)**
for gentler HDR highlight roll-off and more neutral high-exposure colours
before grading. Exposure remains in stops; one stop doubles scene-linear
exposure. The setting is used by the Preview composer, the browser
Path traced output, and native Cycles (AgX with no added contrast look).
Native and preview lighting are not identical, and native exposure retains
its established calibration; this is not a promise of pixel-matched renders.
Existing projects without this setting keep their original look. New
Cinematic window studies use Neutral film. For continuity, compare
still exports at the final render setting, not only the interactive preview.

To compare the actual output instead of judging settings, run
`tests/film_response_smoke.py` against an isolated local editor server. It
exports the same editable room with both responses, confirms that switching
back exactly restores the original pixels, and checks the native job and
saved project. `blender -b --python tests/film_response_native_smoke.py`
traces an HDR chart and checks neutral highlight steps, the exposure shift,
channel clipping and switching back to the original look. These tests
measure tonal response, not the realism of the room materials or actors.
