# An animated ocean in the final render

Choose **World → Golden wave** or select the Ocean ground in any world.
The existing **Waves** (metres), **Chop**, **Water colour** and **Swell** controls
now affect real animated geometry in native Photoreal and in the browser's
Path traced mode. For open water, set Swell to zero. For the controllable
breaker, choose the height, distance, direction and Curl. Work in Preview
while composing, and use the real-light render for final footage.

Previously native Photoreal rendered a flat opaque studio floor for Ocean,
and Path traced substituted a static flat plane. Both now sample seventeen
directionally distributed, world-anchored gravity-wave components. The native mesh has 33,025 vertices,
33,024 faces and a curved distant horizon; the browser path mesh uses 22,017
vertices. Their spacing grows from quarter metres as distance increases.
The long swell and shorter wind waves use separate amplitude weights, physical
gravity-wave dispersion and varied phases. Second-order Stokes harmonics sharpen
crests and broaden troughs. Short components fade past their usable sampling
range; horizontal displacement is bounded to avoid folded-over nonbreaking
surfaces. Ordinary frames reuse
the same mesh and two shared materials; native vertices and foam attributes
update in place. The authored breaker also reuses its fixed-topology mesh
when animated. The browser path tracer rebuilds its acceleration structure
when the wave geometry changes, rather than reusing a stale static sea.
Procedural sky azimuth now matches the editor, verified by actual native sun-disc positions on either side of the camera.
Surface time follows the world's pace and clock, not just the outer timeline.

Native Cycles reflects actual sky/area lights with a water IOR of 1.333,
irregular directional wind and capillary ripple normals at real centimetre
scales, and crest foam driven by compression, height, a short trailing
wave-history mask, and drifting cellular/bubble breakup. The raster version
interpolates the vertex-evaluated displacement Jacobian and crest coverage
so it does not evaluate seventeen gravity waves per pixel. Fragment ripples
and foam detail fade with projected pixel footprint to limit shimmer. The water body is an
effective deep-water scattering approximation, with a crest-dependent tint,
not a transparent closed volume. A watertight volume with physical Fresnel
refraction/absorption/scattering was experimentally rendered but not shipped:
in the same 640×416 CPU shot it was much slower and lost visible surface
detail to noise/denoising. Full underwater transport remains future work. The browser path version is simpler, with real reflective wet
geometry and vertex foam; Preview is the existing fast analytic shader
with calibrated geometry movement. All routes share major wave motion,
not identical material or light transport. Neither the authored breaker
nor open sea is a Navier–Stokes fluid simulation; spray, foam advection,
shoreline interaction, underwater transport and wave-coupled buoyancy
remain separate engineering needs.

Tests: `node tests/ocean_test.js` verifies numeric parity with native
sample fixtures, motion, curvature, bounded topology, sampled horizontal
Jacobian positivity and a non-uniform foam coverage. Native smoke also
compares a broader set of actual JS/Python field samples.
`tests/ocean_browser_smoke.py` runs the editor for animated preview,
path mesh lifecycle, native world-clock and reopen. Use
`OCEAN_TRACE=1` for an actual tiny browser path-traced frame.
`tests/ocean_native_smoke.py` uses real Cycles to check animated output,
revisited-time determinism, retained mesh, breaker/calm and floor transitions.
