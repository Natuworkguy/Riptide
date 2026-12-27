# Cloth in a Riptide film

Open an existing **World** layer's Scene editor. Choose **+ Add → Cloth** (drape) or
**Cloth flag** (left-edge pin). The cloth is an editable world object, not baked
video or a shader-only sway. Cloth works in the World scene editor and its Model
workspace; use a World on the timeline to animate and export it.

- Move/turn the cloth to arrange the initial sheet in metres. The attachment
  point is its centre; its initial left edge is at `x - width/2`, and top edge
  at `y + height/2`. Cloth is placed at the root of the scene rather than in a group.
- **Held** pins its top edge, two corners, left edge, four corners or none.
  The pins move with its keyed position/rotation. **Pin to root prop** instead
  anchors its initial placement relative to a selected scene object; this works
  with an animated prop's root or a rigid body, not a character's individual bones.
- Pick cotton, silk, canvas, denim or wool for a repeating PBR woven surface,
  then click **Apply fabric physics preset** for a useful starting mass, flex,
  stretch and contact settings. All fields stay editable. "Use chosen Finish"
  retains the older generic material workflow.
- Weight is g/m². Bend stiffness and stretch resistance are independent.
  Contact friction, collision radius (mm), air resistance, turbulent wind and damping control
  how the fabric rubs, rests and reacts to a gust. A studio has no wind; choose a
  non-studio sky and set the world's Wind m/s to drive a flag.
- **Fold contacts** adds approximate non-neighbour vertex/vertex self-contact.
  Higher **Detail per m** gives smaller folds; **Constraint passes** increases
  the iterations spent holding the fabric together. Dense fabric is expensive.
  Try 10–16 detail/m initially and enable more passes and fold contacts on hero
  close-ups. You can keep previously created props' original finish and solver settings.
- Gravity, relative quadratic wind pressure and drag, independent structural/
  diagonal/bending distance constraints, floor and rigid-body contacts are solved
  on a fixed 60 Hz timeline with substeps. Positions, normals and shadows come
  from the actual moving mesh. Changing settings invalidates the saved simulation.
  Preview and export sample the same deterministic simulation; rewinding does not
  continue a free-running animation.
- Fold contacts are particle-based, not a continuous vertex/triangle contact
  solver. Fast crossings, thin cloth at low resolution, nested cloth and
  self-collision between separate garments are limited. Cloth attaches to a
  prop's root, not to skinned bones; this is not an automatic clothing-pattern
  fitting, seam stitching or full garment production solver.

## Example world object

The following is a 1.5 m × 0.9 m banner with a pinned left edge. Create a pole with
ID `flagpole` and position it at the left edge if you want that pole to carry the
banner. Omit `pinTo` to use the cloth's own position and rotation.

```json
{
  "type": "cloth", "id": "banner", "name": "Canvas flag",
  "at": [0.0, 2.1, -4], "size": [1.5, 0.9], "hang": "left",
  "pinTo": "flagpole", "fabric": "canvas", "color": "#9c382a",
  "weight": 180, "stiff": 24, "stretch": 98,
  "thickness": 3, "friction": 60, "airDrag": 100,
  "damping": 0.6, "turbulence": 45, "detail": 12, "passes": 2,
  "selfCollision": "off"
}
```

Set a wind around 7–9 m/s. Make a camera shot and use the normal timeline Export
workflow. Only the editable scene and cloth parameters belong to the project; the
simulated mesh is rebuilt from the scene settings.

## Checks

Run `node tests/cloth_test.js` for deterministic simulation, fixed and moving pins,
stretch limits, sphere and floor collision, approximate self-contact and gust
stability. Run `tests/cloth_smoke.py` with Playwright and a local Riptide server for
the live inspector, actual PBR material, rendered frames and deterministic
rewinding.

### Cut a cape instead of a rectangular flag

Select a cloth prop and change **Cut** to **Tapered pleated cape**. The shoulder edge is narrower than the hem, the cloth has initial folds, and the hem is uneven. Both the preview and the physics solver use the same cut before gravity and wind run; it is not a rectangular flag with a visual stretch applied afterwards. Set **Held** to the top edge and **Pin to root prop** to the character. Place the shoulder edge behind the character first and scrub the animation to inspect contact. This is a root-attached cape panel, not a stitched garment fitted to individual skeleton joints; close-fitting garments still require separately skinned layers.
