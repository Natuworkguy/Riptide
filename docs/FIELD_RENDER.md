# Wheat fields

The existing Ground → Wheat field setting has actual procedural crop
geometry across all render routes. No new project type or scene panel.

- The plant population is determined by a stable world-coordinate hashed
  lattice, not a new random scatter each frame. Near, middle, and distant
  bands use separate densities and smoothly taper overlapping boundaries.
  A small opening at the project origin preserves room for existing props.
- Plant heights, ground tint, crop tint, density, sway and Loop sway use
  the ordinary world controls. Near ground is gently rolling, with an
  aggregate distant canopy instead of a high-poly field extending to
  infinity. This is procedural, not surveyed farmland.
- Native Cycles instances 24 shared clump meshes (three geometry detail
  levels and eight wind phases). Near ears include separate spikelets and
  awns, stem and leaf materials, and partial transmitted sunlight.
  Native point buffers and source meshes are reused as wind animates;
  moving to a new camera cell rebuilds only the bounded placements.
- Browser preview uses detailed clumps within six metres, cheaper convex
  stems and heads further out, then lean crossed silhouettes. Spatial
  batches allow frustum culling; each shares a geometry and material.
- Browser path tracing expands a bounded visible crop proxy (at most
  50,000 triangles, clipped to the shot's expanded horizontal field of view). It follows the same field positions and sway instead
  of silently dropping the instanced plants. It deliberately does not
  match the native close-up spikelet detail.
- The native renderer receives the effective duration of the world's
  clock, so looped wind starts and ends at the same phase.

## Validation

`node tests/field_test.js` tests stable positions when the camera moves
between cells, bounded templates and looped wind. `tests/field_native_smoke.py`
checks JS/Python sample placement numerically, actual Cycles frames, source
and point-buffer reuse, loop closure, ground/density changes and artifact
cleanup without deleting foreign objects. `tests/field_browser_smoke.py`
uses the actual editor, camera, wind, save/reopen and bounded path mesh;
set FIELD_TRACE=1 to render an actual small path-traced frame.

A native CPU comparison is not proof of M4 or RTX performance. Native final
rendering includes new geometry that was previously absent (just a floor),
so it is not a same-quality speed comparison. Further sky/atmosphere and
plant realism work remains.
