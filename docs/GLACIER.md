# Glacier ascent: surveyed mountains

The new **Glacier ascent** preset combines an editable camera and synthetic
close-range glacial ice with an elevation sample from Mount Rainier in
Washington, USA. The broad silhouette uses real public-domain terrain,
not an image projected into the background. The **Mountain shape** inspector
switches between surveyed mountain relief and the original procedural valley.
Existing saved scenes without the setting keep their previous procedural
geometry. **Peaks** scales relief strength; **Snow line** affects the material.

The 257 × 257, 12 km sample is based on the US Geological Survey's [3D Elevation
Program, 1 Arc-second DEM](https://data.usgs.gov/datacatalog/data/USGS%3A35f9c4d4-b113-4c8d-8691-47c428c29a5b),
tile USGS_1_n47w122.tif, obtained from the [National Map public archive](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/current/n47w122/USGS_1_n47w122.tif).
All 3DEP elevation products are public domain; credit USGS.
The generated asset is decimetre-quantized relative height sampled on an
approximately metre-based rotated grid. It is a creative model, not a
geospatial or climbing/navigation product; the source resolution is tens of
metres, the close ice and fine relief are synthetic, and the current glacier
surface may differ from the dated terrain data. Surface-grain modulation is derived from a crop of the USDA Forest Service Alaska Region photograph [Glacier ice](https://commons.wikimedia.org/wiki/File:Glacier_ice_(52716427770).jpg), dedicated to the public domain under CC0. The crop excludes poster text and logos; broad lighting is removed and edges feathered. It provides a fine surface colour and inferred bump variation, not measured PBR maps or a photograph projected as the scene. No copyrighted video or audio is included. The rendering is not a claim of
photographic realism.

Regenerate from the original public-domain GeoTIFF with Python, NumPy, Pillow,
and SciPy (development-only dependencies):

    python tools/make_glacier_relief.py USGS_1_n47w122.tif static/glacier-relief.js

## Ice, snow and rock optics

The terrain keeps the same measured-height and procedural-detail equations.
The native mesh is built from contiguous numeric arrays instead of Python
lists of every vertex and polygon. Ice, snow and exposed rock now receive
different dielectric materials, classified from the existing slope, altitude,
snow and fracture fields. The ice uses IOR 1.31, a polished-to-frosted
roughness range and millimetre-scale directional relief; snow has a broad
near-diffuse lobe and finer grain; rock has a distinct IOR and chip relief.
The photographic grain is a subtle modulation of ice only, rather than a
uniform material applied across the whole mountain. WebGL uses three
contiguous index groups with corresponding materials, not one draw call per
face. Switching terrain removes only generator-owned meshes, materials and
the unused grain tile, and leaves authored scene objects intact.

The current foreground is still synthetic height-field geometry and does not
model translucent ice volumes or undercut crevasses. These material
improvements alone do not make the landscape indistinguishable from a
photograph.

## Crevasses with exposed ice walls

Surveyed foreground ice now uses a physically scaled, smooth flowing sheet
with interrupted stress cracks, rather than high-frequency pointed blocks
whose width was smaller than the near-grid sampling rate. The broad surveyed
mountain elevation and legacy procedural-valley equation are unchanged.

Where an implicit fracture crosses a near cell, both triangle halves are
clipped at the exact interpolated edge intersection. Adjacent triangles
reuse each crossing. Only the cut cells acquire exposed walls and a real
lower floor (roughly 1.4–3.6 m deep), with separate normals at the ice rim,
layered blue-ice material colour, and vertical rather than stretched planar
wall UVs. These are genuine mesh surfaces with occlusion and depth, not
painted black lines. The ordinary terrain contact query reports the lower
floor inside an active cut; the authored climb camera follows the upper ice
envelope deliberately so it can look down into the gap.

Both renderers produced exactly 195,488 vertices, including 47,263 added
near-cut vertices, 4,693 cut cells and 4,908 wall boundary segments in
the surveyed fixture. Uncut native quads and existing material batches
remain intact. The preview uses typed index storage for the intact surface,
adding variable polygon lists only around the clipped cells. Actual camera
views from the original climb and a close-up looking into the gap were
rendered in WebGL and Cycles. This is an editable synthetic foreground, not
a scanned glacier; high-resolution ice formation and lighting still need
further visual refinement. The height query near a fracture edge is an
analytic approximation to the discretely clipped surface.

A matched direct-sun render also revealed a thin, almost straight shadow
from an unresolved geometric meltwater groove. Actual native ray casts
identified the neighboring terrain face as the occluder (not a shader
filter). The shallow channel is now wider, more irregular and at most
1.8 cm deep, with sub-grid relief left to the material. The matched
material rendering no longer shows that straight mark. No global shadow
bias, denoising or post-process concealment is used for this correction.
