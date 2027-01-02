# Moving layered skies

The existing World → Clouds % and Wind m/s settings now produce a
finite-thickness procedural cloud deck. No new sky preset, asset download,
or separate studio is required.

The Cycles world shader integrates four altitude samples using
Beer-Lambert extinction, a large weather grouping field, cellular-shaped
billows, smaller erosion detail, and a directional estimate of sunlight
blocked by nearby cloud density. Cloud color is scene-linear and passes
through the existing film response. The far horizon fades into the
atmosphere instead of projecting a sharp-edged flat noise plane. The wind
offset uses the world's actual animation clock in kilometres and updates a
named shader value without rebuilding the sky on each ordinary frame.
Clear skies, studio/space/city palettes and explicitly imported HDR skies
keep their existing routes.

WebGL uses three lightweight samples of coherent 3D noise and the same
general layered extinction and lighting concept; it is an approximation,
not a pixel-matched version of Cycles. Reflected environments refresh with a
quantized wind offset, while the directly visible sky moves continuously.
The browser path tracer uses the same editor sky and refreshes its
environment-map cache as the clouds move. This is a directional cloud
deck, not a full kilometer-scale volume solver or spatial cloud-shadow
simulation over the landscape.

Validation:
- `tests/cloud_native_smoke.py` renders actual Cycles clear/cloudy/windy
  scenes with retained shader data, checks exact revisited frames, and
  switches among clear, overcast, and studio lighting.
- `tests/cloud_browser_smoke.py` uses the actual WebGL editor, world clock,
  moving clouds, reflected sky cache and native descriptor.
- Existing native sky and HDR environment regressions protect earlier
  rendering paths.

The rendered cloud forms remain procedural and can still be recognized as
CGI. In CPU comparison, layered lighting takes more shading work than the
old flat plane, while retaining bounded shader memory. M4 and RTX 5060 Ti
speed/VRAM need measurements on those actual devices.

## Shared density field

The native and editor cloud decks sample the same deterministic, periodic
64 km square weather field, with four scalar altitude slices packed into a
single RGBA texture. It is a procedural density atlas, not a baked sky image:
the camera, physical sky and solar disc, cloud coverage, altitude integration,
directional self-shadow estimate and continuous wind displacement are still
evaluated at render time. Large coherent weather clusters and smaller
erosion lobes produce more connected banks instead of a layer of similarly
sized dots. Both renderers use the same world-coordinate orientation and
cloud threshold; the preview samples 512 × 512, while native samples
1024 × 1024. Exposure, sky radiance and display pipelines still differ.

The field is generated once per process (4 MiB native packed bytes, 1 MiB
browser packed bytes plus mipmaps). It does not regenerate for cloud
coverage, sunlight angle, camera motion, or timeline scrubbing. Native
releases only its own unused Blender image when a non-cloud sky replaces it;
the packed bytes remain a bounded single cache. The browser shares one
texture across every world rather than retaining one per scene. Preview
direct sunlight is attenuated by the same cloud transmission as the visible
solar disc. A photographic HDRI still uses its own original illumination.
No new controls or project types are needed.

The four-slice extinction and directional shadow estimate is not a full
volumetric atmospheric simulation. Repeated tiles, undersampled cloud detail
and procedural cloud contours remain possible, especially close to the
cloud deck. These changes improve consistency and reduce repeated shader
noise work, not a claim that the render is indistinguishable from reality.

Validation includes periodic seams, cross-renderer field sampling (actual 48 × 48 four-channel atlas:
9,216/9,216 identical bytes), exact
native image ownership and repeat-frame checks, actual browser wind/sky
and environment tests, and matched camera-size/sample-count CPU renders.

A matched local CPU sample (fixed camera, resolution, samples and three
render threads, while other tests were running) measured a repeated 320 ×
200 sky frame at 19.37 → 9.21 process CPU seconds, and a 320 × 180 sea
frame at 34.84 → 29.77 process CPU seconds. Cold sky total elapsed time
was 23.95 → 20.36 seconds including atlas construction. Scene peak RSS
increased from 432.09 → 442.76 MiB for the warm sky sample and
473.69 → 494.93 MiB for the sea sample. The sky field and lighting are
deliberately improved rather than pixel-identical, so this is an
observed workload sample, not an isolated shader microbenchmark or a
claim of M4/RTX 5060 Ti performance.
