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

## Native fog and shot-to-shot continuity

The existing native legacy Fog / Height fog compositing pass now takes its
ambient tint from the actual scene-linear background radiance for the uniform
studio, space and city skies. A black studio stays black even when the camera
looks down and there is no visible horizon; a warm seamless backdrop keeps
its intended color. Rebuilding a sky resets the previous sun's direction and
glow strength. Solar glow follows Sun % (zero means no direct solar glow).
The atmosphere settings still persist normally between frames.

Use **Volumetric mist** rather than legacy Fog / Height fog when practical
lights should illuminate particles in the air, for example a spotlight in a
black studio or a lamp in a dark room. Legacy fog is a distance/height
approximation, not multiple scattering from local light sources; the true
participating medium and direct Cycles render path are unchanged.

Regression: `tests/native_sky_continuity_smoke.py` constructs an original
8-part, metre-scale, brass/ceramic lamp as a GLB and runs 13 native frames
in one persistent World. No photographic plate or generated image is used.
It switches through black, warm studio, city and outdoor skies, changes the
camera away from the horizon, and verifies zero solar glow when Sun is 0.
Pinned bpy 5.3.0 / OpenEXR 3.5.5, CPU, 640×360, identical 12 samples:

| Repeat shot (max 8-bit channel difference) | Before | After |
| --- | ---: | ---: |
| Black studio, downward camera | 54 | 0 |
| Warm backdrop | 45 | 0 |
| City | 6 | 0 |
| Daylight | 0 | 0 |
| Sun 0%, glow enabled vs disabled | 54 | 0 |

A black-space background outside the lamp at the downward angle used to
have an average channel value of 93.3/255 (maximum 103); it is now 0.
Daylight at Sun 100% and Fog off are unchanged in the matched test.
This is a lighting correctness regression, not a demonstration of
photographic human realism or GPU performance.

Run with the same native Python environment as Riptide (Pillow is needed
only for the test):

    RIPTIDE_SMOKE_OUT=/tmp/sky-study python tests/native_sky_continuity_smoke.py

For an original implementation in a separate checkout, set
`RIPTIDE_SOURCE_ROOT=/path/to/original` and `RIPTIDE_SKY_BASELINE=1` to
record the old behavior. The output contains the actual PNGs and result JSON
for review; the editable GLB is also generated, outside existing projects.

## Invisible photographic fill

A softbox normally includes a luminous panel that appears in the scene.
For a real window or an unobstructed virtual set, set **Body → Hidden**
and **Visible panel → Hidden** on that light. Its area emitter still
illuminates actual geometry and produces photographic reflections: only
the visible fitting is omitted, so a giant luminous rectangle cannot
block the view of the courtyard. Existing projects still show their
panels by default. `tests/softbox_visibility_smoke.py` checks actual
editor GLB export, identical native light descriptors and project reopen.

Native frame requests can now send a binary GLB in a multipart upload with
the separate JSON job, when the server advertises that capability. The
browser no longer base64-encodes large model binaries into an additional
JSON string in that path; the previous JSON protocol is retained for older
hosts. Texture resolution and geometry are unchanged. The HTTP regression
`tests/native_binary_frame_test.py` verifies that both encodings submit
identical model bytes. This change alone is not a GPU or peak-RAM benchmark.

### HDR sky photographs in Photoreal

Use **Scene editor → Import → Sky photo…** to import a Radiance `.hdr`
panorama. The photograph stays in the editable project. The same Photo turn°
and Photo light % settings now work in both the preview and native Cycles final,
including actual reflected highlights, indirect illumination and background.
An HDR environment replaces the synthetic sunlight and hemisphere fill;
separate practical lights and softboxes remain editable and active. Set
Photo light to zero to turn off its emission. Removing the sky restores the
chosen procedural environment, with no lingering rotation or illumination.

The native renderer accepts 2:1 RGBE panoramas in standard `-Y +X` order, up
to 8192×4096 and 64 MiB compressed input. The server receives the already
imported bytes, not an external URL or local filename. The current editor
sends GLB and HDR as binary multipart files; older JSON-only scene requests
without a photograph still work. A missing or unsupported HDR reports an
error instead of rendering a misleading different sky. Only one active
HDR image is packed in the worker, reused across turn/power edits, and
released on clear or replacement; Cycles' persistent cache resets only on
content transitions (not turn/power animation). The per-request temporary file is cleaned
whether rendering succeeds or fails. The legacy distance-fog approximation
uses the HDR horizon's radiance rather than inventing a blue sky. Real
participating air is illuminated by the path tracer.

Regression: `python tests/native_hdri_test.py` checks validation, exact
legacy/multipart bytes, content-sensitive frame-cache keys and file cleanup.
Run `tests/native_hdri_lifetime_smoke.py` in the pinned native environment,
and `tests/native_hdri_smoke.py` against a disposable server with native
rendering and Chromium available for a directional RGBE fixture and actual
editor/native orientation, intensity, project reopen and removal checks.
Preview and final share environment orientation and light strength controls,
but their tone mapping, sampling and light transport can still differ.
