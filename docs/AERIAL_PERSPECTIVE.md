# Stable aerial perspective

Native height haze previously estimated its ambient scattering colour from
the sky pixels visible just above the horizon. A film cut, camera tilt, or
wall could change those pixels or remove them, causing the same distant
object to change colour much more than its actual lighting changed.

The native depth composite now selects a camera-heading-independent,
directional horizon palette based on a small spherical atmospheric
single-scattering model (Rayleigh, Mie and ozone), calibrated to scene-linear
Cycles horizon samples. A modest diffuse term approximates missing
multiple scattering. Towards/side/away colours are interpolated using
each ray's world-space azimuth. Sun elevation, dust, camera altitude and
cloud coverage are bounded; the tiny palette is cached. With Sun % zero
the atmospheric palette loses its directional contrast. Uniform
studio/city/space colours and imported HDRI calibration retain their
previous source radiance. This is a distant aerial perspective approximation,
not a substitute for traced local participating media or a full multiple
scattering atmosphere solver.

Preview height fog derives the corresponding directional colours from
its own existing physical sky calculation. Both routes retain normal
height fog, falloff and sun-glow controls; no additional workflow is
required. The explicit zero-height-fog setting remains zero.

The native composite now retains float32 buffers, releases already
decoded EXR channels once their owned stacks are made, reconstructs camera
rays only for actual sky pixels, and composites one RGB channel at a time.
The closed-form height integral uses expm1 for near-horizontal rays
and handles nonfinite sky depths. Clear/no-atmosphere direct PNG rendering
is unchanged.

## Actual verification

- tests/aerial_native_smoke.py: original neutral panel 200m away,
  physically rendered at two framings of the same camera position.
  The old panel's linear red channel changed from 2.39 to 0.30 when
  the horizon left the frame (raw panel 0.287 vs 0.281).
  The revised result was 2.888 vs 2.883, with representative
  panel RGB values stable across the cut. This is an actual native
  rendering comparison, not a palette-only mock.
- tests/aerial_browser_smoke.py: actual WebGL haze, stable
  camera-independent physical sky palette, camera controls and native
  descriptor.
- tests/aerial_math_test.py: finite angular colours, power-zero
  direction suppression, safe nonfinite sky depths and same-input
  uniform composite numerical parity.
- Existing native sky continuity and HDRI lifetime tests passed.
- tests/aerial_memory_smoke.py: an actual 1920×1080 native Cycles
  EXR, identical input and uniform studio source. Fresh CPU processes
  measured 846.71→442.49 MiB peak RSS (−404.22 MiB, −47.7%) and
  1.580→0.821 seconds for the atmosphere composite. The max absolute
  difference of the scene-linear RGB arrays was 6.67e−9, with no
  change in output dimensions or sampled material detail. This
  measures the CPU composite, not full render speed or physical GPU
  VRAM. The non-uniform outdoor model intentionally improves colour
  consistency, so it is not claimed pixel-identical to the old error.

The actual native sky and the browser sky use different physical
implementations and exposure calibration; exact pixel parity is not
claimed. This improvement does not by itself make any landscape a
photograph.
