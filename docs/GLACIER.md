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
