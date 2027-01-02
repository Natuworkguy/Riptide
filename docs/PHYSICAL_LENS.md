# Physical camera aperture

In the world inspector's **Lens** section or on a scene camera, enter an
**Aperture f/** number (for example 2.8, 5.6, 8 or 16) and a **Focus m**
distance. Zero preserves the existing artistic depth-of-field slider; a
camera's zero aperture inherits the world's setting. An explicit positive
f-number activates photographic depth of field even if the legacy slider is
zero. A larger number closes the lens and keeps more of the subject sharp.

The optics use a 24 mm vertical full-frame sensor, vertical FOV, and an
axial focus plane in metres. The current focal length follows the actual FOV
including camera zoom. A camera's explicit focus distance takes priority over
a tracked focus target; otherwise focus uses the target's distance projected
onto the optical axis. Exposure is independent of aperture (as if exposure
were compensated), so focusing does not change a shot's brightness.

- **Photoreal:** Cycles receives the calibrated sensor, focal length, f-number,
  and focus directly; it traces a circular aperture. Legacy projects keep
  their previous focus behavior, including the face-focus heuristic.
- **Path traced:** the WebGL tracer's centimetre-scale geometry requires the
  lens diameter converted into scene units. The physical mode samples the
  lens plane and focuses on a plane perpendicular to the optical axis,
  preserving the near clipping plane. The legacy mode keeps its original
  spherical focus approximation.
- **Preview:** the existing fixed-cost screen-space gather uses a thin-lens
  circle-of-confusion coefficient and per-pixel depth ratio. It caps extreme
  blur, and can bleed around depth discontinuities. Use a path-traced frame
  to judge real bokeh and crisp macro detail; the preview is not an optical
  simulation of diffraction, aberrations or complex lens glass.
  
For product work try an 85–100 mm lens, f/8–f/16, and set the focus plane to
the desired surface. At very close focus, even f/16 may not keep every part
sharp. A shallow f/2.8 shot is a deliberate choice, not a generic blur filter.

Tests: `node tests/optics_test.js` checks the optical equation, units, aperture
ratios and invalid input. `tests/optics_browser_smoke.py` exercises the editor,
native descriptor, path-tracer camera, save/reopen and off-axis focus
target; set `OPTICS_TRACE=1` for an actual small WebGL path-traced frame.
`tests/optics_native_smoke.py <OPTICS_OUTPUT>` renders the saved real editor
GLB chart at f/2, f/16, racks focus, and checks the old camera after both
physical shots. It verifies actual stripe edge energy and compares legacy
frames in the same persistent worker.
