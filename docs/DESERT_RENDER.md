# Desert terrain

The existing Ground → Desert option now renders the same world-space terrain
field in the editor preview, browser path tracer and native Cycles. It does
not introduce another studio or a new scene format.

- Crest shapes are asymmetric: shallower windward faces, steeper lee faces,
  warped crosswind ridges, secondary ridges and broader distant hills.
- 25,345 vertices on a bounded radial grid concentrate samples near the
  camera, with distant fine ridges filtered before the mesh becomes sparse.
  Terrain is evaluated in absolute metres and UVs are anchored to the world.
- The position around the project origin eases into the dunes, leaving the
  immediate origin level for existing props. The grid is recentered in
  16-metre increments for travelling shots; it does not follow the camera
  continuously or animate the dunes.
- The native sand uses dielectric shading, colour variation, irregular
  wind-aligned centimetre ripples and finer grain. Preview uses a seamless
  normal texture rather than adding geometry for individual sand grains.
- The camera, existing world colours, sky and lighting controls remain
  editable. Choose a low-angle sun across a dune crest to see the shape.
  The terrain is procedural, not a digitally surveyed desert or a photograph.
  Native and preview use corresponding geometry, not identical shading.
  Explicit library surface finishes continue to be available in preview.

## Validation

`node tests/dunes_test.js` checks bounded geometry, slope, centre quantization
and periodic ripple sampling. `tests/desert_native_smoke.py` compares JS and
Python heights, renders with Cycles, checks a moved viewpoint, revisits the
same view, reuses the mesh, switches to the old floor, protects foreign
objects and cleans up terrain resources. `tests/desert_browser_smoke.py`
exercises current Desert, camera, save/reopen and the guide through Chromium;
set `DESERT_TRACE=1` to exercise the actual browser path tracer too.

The final matched 640×400/32-sample native scene (CPU) replaced the old flat
plane. A separate GPU measurement is necessary on M4 or RTX 5060 Ti before
making a performance or memory claim. More convincing large dune fields,
aerial atmosphere, cloud lighting and erosion remain work, not features this
change claims to have completed.
