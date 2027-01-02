# Liquid surfaces in Photoreal

Use the ordinary scene editor's existing Liquid part on Desert or Floor.
Animate Flow, change its existing source (spring, pour, flood, or rain),
and scrub the timeline as usual. In Photoreal the native worker renders
the simulation state from that exact world time; it no longer silently
omits the actual shallow-liquid geometry on these two surfaces.

The scene editor sends cell-center bed elevation, water depth and packed
wetness, foam, turbidity/temperature and solid deposit values. These are
the existing deterministic 200 × 200 simulation arrays, not a separate
native simulation. The Float32 heights and integer shading values are
packed losslessly with zlib when the browser supports CompressionStream;
a bounded raw fallback remains. For six actual desert and floor frames,
all decoded arrays exactly matched the uncompressed original state:
480,000 raw bytes per frame became 136,333–149,576 compressed bytes,
before base64 transport overhead (about 69–72% smaller). Decode rejects
incorrect fixed lengths, unsupported encodings, nonfinite numbers,
malformed streams, output above the expected size, and trailing data.

The native desert worker holds the anchored terrain and substitutes a
real wettable bed only inside the patch boundary. A shallow water surface
is reconstructed from the existing wave-free cell depths at the same
2x bilinear mesh refinement as the editor and clipped where depth falls
below 1.5 mm. It has a closed bottom and side walls, physically refractive
water with IOR 1.333, sediment-dependent scattering, absorption and
broken centimetre-scale foam, or the existing mud/lava material kind.
A real falling pour uses the source position, height, landing point
and flow at that time to create a closed ballistic stream. These
are approximations of shallow surface transport, not a new full fluid
solver or an exact reproduction of every preview shader.

Only owned native bed/water/stream objects and their materials are
retained, reused or released. The bed mesh reuses its topology and the
surface mesh rebuilds only where its wet topology changes. Removing
the Liquid part or switching ground restores the original native terrain.
An old render server that does not declare liquid-patch support is
reported instead of silently dropping this new desert/floor capability.

The preview's exact time-zero rewind now invalidates its drawn mesh
even when no forward simulation step is needed. Generated liquid
surfaces and cached simulations are released with inactive world
eviction or when disabled. The exact Float32 snapshots are limited
to eight per warm run (~19.5 MiB, plus active state), with older
snapshots thinned rather than quantized; rewinding can recompute
from an earlier checkpoint with no change to the solver result.

Verified with an original real editor spring on desert/floor and a pour:
- Actual browser dry/wet/rewind, identical time-zero preview image,
  exact compressed/decompressed original arrays, and removal release.
- Actual native Cycles dry/wet/rewind on both surfaces; pixel-identical
  dry revisit, retained bed pointer, actual closed water surfaces and
  original foreign object preserved on cleanup.
- Actual Cycles stream geometry from the normal editor pour: 396 vertices,
  386 polygons.
- Numerical closed-boundary winding, compact sparse mesh and malformed
  raw/compressed payload tests.

Native support here is deliberately limited to Desert and Floor.
Mountain/field liquid rendering, full fluid/particle/volume simulation,
and matching every GPU preview effect still need work. The current
visuals are real editable geometry, not indistinguishable photographs.
