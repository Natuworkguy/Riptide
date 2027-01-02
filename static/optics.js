// Full-frame thin-lens math shared by Riptide's three render routes.
// All user distances are metres, FOV is vertical, and a lens is 24 mm high.
// The browser tracer's geometry is in centimetres (100 scene units/metre).
const LensOptics = (() => {
  const SENSOR_MM = 24;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  function describe(aperture, fov, aspect, focusM, sceneUnits = 100) {
    const stop = Number(aperture), angle = Number(fov), a = Number(aspect);
    if (!(stop > 0) || !Number.isFinite(stop) || !(angle > 0 && angle < 180) ||
        !(a > 0 && Number.isFinite(a))) return null;
    const fStop = clamp(stop, .7, 64);
    const focalMm = SENSOR_MM / (2 * Math.tan(angle * Math.PI / 360));
    const f = focalMm / 1000, s = Math.max(f + .001, .05, Number(focusM) || 10);
    if (!Number.isFinite(s)) return null;
    // A finite lens's sensor-plane circle of confusion:
    // diameter = f² / (N * (s-f)) * abs((z-s)/z).
    const cocScale = f * f / (fStop * (s - f));
    return {
      fStop, focalMm, focus: s, sensorHeight: SENSOR_MM,
      // PhysicalCamera's shader converts millimetres to metres. Its world
      // here is 100 times larger, so scale filmGauge for the camera object
      // without changing the user-facing f-stop or projection.
      filmGauge: SENSOR_MM * Math.max(a, 1) * sceneUnits,
      apertureDiameter: f / fStop,
      // Three BokehPass's furthest taps are 0.4 times its blur parameter.
      // Divide sensor diameter by .8 and the horizontal sensor width, so
      // the fast pass uses the intended radius; it is still an approximation.
      previewCoefficient: cocScale / (SENSOR_MM / 1000 * a * .8),
      cocDiameter: z => z > 0 ? cocScale * Math.abs((z - s) / z) : Infinity
    };
  }
  return { describe, SENSOR_MM };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LensOptics;
