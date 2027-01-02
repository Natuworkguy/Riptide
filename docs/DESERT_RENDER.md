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


## Compound dune fields and exact liquid contact

The existing Desert ground uses compound, slowly wandering aeolian ridges
and physically scaled asymmetric slip faces, with the original close origin
blended into the surrounding field. Primary dunes, small secondary crests
and a broader sand mass retain more varied silhouettes without adding
vertices or controls. The numerical slope test measured a maximum 36.57°
over its sampled grid, with unchanged 25,345 vertices / 50,496 triangles.
A steep lee avalanche face retains fine sand grains but fewer wind-driven
ripples than the windward approach. Native mesh creation uses bulk writes;
the field renderer avoids evaluating dune heights when it only needs
the radial layout for crops.

The old liquid patch still sampled the obsolete 20 m sinusoidal ground,
which no longer matched the visible dune mesh. The replacement uses exact
barycentric interpolation of the current radial mesh, anchored to the first
liquid source so camera movement cannot recenter the terrain underneath a
running simulation. No artificial hills are inserted into the desert patch
to force the liquid to flow. Dry patch and surrounding dune share the
same material/UV projection and bounded cached textures. Wetness modifies
that surface only where the simulation actually wets or erodes it.

A real normal-editor spring test measured maximum simulation-cell to
anchored-mesh height error 2.27e-7 m; two cameras retained exact same
ground and patch geometry, water reached 0.0508 m and rewind reproduced
its previous depth. Dry-patch versus unpatched actual render mean channel
difference was 0.038/255. The native job now carries the matching terrain
anchor. This does not yet mean the native worker renders every liquid
effect; the real liquid-surface test is WebGL. No independent fluid
workspace, new UI or preset is involved.

A 640 × 360 / 24-sample matched local test before the material refinement
showed larger overlapping ridges but remained recognizably procedural;
the CPU sample also took more work with the revised relief (79.65 →
97.44 process CPU seconds, concurrent host load), not a speed claim.


The existing cloudy 96 × 60 software-WebGL path trace did not complete
within the local test window and was stopped; no path-tracer performance
or full native-liquid parity is claimed. The complete actual editor
preview and save/reopen regression, exact fluid terrain contact and dry
seam comparison, and native Cycles desert/anchor/ownership regressions passed.
