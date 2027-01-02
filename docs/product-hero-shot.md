# Floating product hero shots

In Video mode, open **Search commands → Create a product hero shot…**.

Choose a product and look, then **Float and settle** or **Full turn and settle**.
A default six-second shot with a 32% highlight glow is a useful starting point.
It adds one 3D world at the playhead and extends the composition if needed.
The existing layers remain in the project. For a quick preset, use the cube
button → World → **Hero reveal: floating product**.

The shot is not a generated clip. Open its scene editor:

- **Motion rig • rotate here** holds the product, centred around the rig pivot.
  Its Turn keys rotate on X, Y and Z, and Place keys add a small controlled drift.
  The final 18% holds the hero pose.
- Select the child product to edit its screen or label, body material and
  colour. The generic phone, bottle, can and other shapes come from Riptide's
  product library.
- **Hero camera • soft orbit** looks at the pivot with a configurable focal
  length and small depth of field. It moves independently of the product.
- **Studio lights • reflected highlights** are a set of real softbox and strip
  lights whose panels are reflected in glossy surfaces. Edit their power,
  aim or position. Test with metal, glass and frosted finishes.
- Lens Bloom and Light streaks respond to bright rendered pixels. Keep these
  subtle, especially on lighter sets, and inspect the finished label and
  all four corners at the largest turn before exporting.

Use Help → Guide library → 3D and worlds → **A floating product hero reveal**
for the walkthrough and the sandboxed demonstration.

## Directing from MCP

Call `product_hero_shot` with an object like:

```json
{
  "product": "handset",
  "look": "midnight",
  "motion": "twist",
  "duration": 6,
  "glare": 32,
  "text": "08:24\nFIELD NOTES"
}
```

The result gives a world layer ID and the stable part identifiers for the
motion rig, product, camera and lighting group. The look choices are
`midnight`, `daylight` and `warm`; motion choices are `twist` and `turn`.
Set `at` in seconds within the existing composition to place the shot.
Use `see_frame` to inspect key moments. Read the world via `get_layer`, edit
its nested `props.objects` by part ID and send them to `update_layer`, rather
than regenerating footage. All materials and keys
are kept in the project file.

## Regression smoke test

Start Riptide in a disposable test checkout. Run:

```sh
python tests/product_hero_smoke.py
```

The test uses a fresh browser window, creates a sentinel layer, opens the
editor form, checks that the original survives, verifies motion and lighting
data, samples three different actual WebGL render frames, plays the timeline
and verifies that an edit survives serialization. It does not touch an existing
user project. A physical Mac app check is still separate from a Chromium test.

### Optical details in phone close-ups

The generic and folding phone now construct their three rear cameras as
named, revolved mesh assemblies: chamfered metal barrel, recessed inner
collar, aperture stop, coated inner optic and curved transmissive cover
glass. These are real millimetre-scale surfaces rather than flat black
circles. Body and frame colours remain editable; the barrel follows the
existing frame finish. No image card or proprietary phone artwork is used.

For a dark macro shot, position the camera 20–25 cm behind the phone, use
a 95 mm lens, and aim at its upper back. Place two narrow softboxes at
different angles so their reflections separate the glass from the machined
lip. Keep depth of field off initially to check the outline, then focus on
the near lens. The standard product and existing project format are
unchanged; native export carries the geometry and glTF transmission/IOR.

Run `tests/product_optics_smoke.py` against an isolated Riptide server
with Playwright. The regression checks actual WebGL rendering, native
glTF nodes, non-flat cover geometry, material extensions and reopening
the editable project. An optional `OPTICS_OUTPUT` directory saves the image,
GLB and native job for comparison. This is an artistic optical model,
not a calibrated camera simulation or a claim of complete photorealism.

### Camera-module macro detail

Phone and folding-phone camera assemblies use micrometre-scale periodic normal and roughness textures on satin and other compatible untextured metal rings. The longitudinal coordinate follows the revolved profile's arc length; circumference uses an integral number of approximately 2 mm repeats to close the seam. The maps share a small cached 192×192 tile and are standard glTF PBR textures, so the final native renderer receives the same surface data as the preview. They add no base-colour noise or tessellation. Polished and custom mapped materials retain their own surface properties and UVs.

The flash now has a shallow rounded dielectric diffuser with its own fine mould texture rather than a flat frosted circle. It is not an active light source. Changing the existing metal finish to polished chrome leaves the exterior barrels smooth.

Use a macro camera and a large strip light grazing the rim to see the material detail. At a distant shot, texture filtering naturally averages the detail. This is a surface and optical-material improvement, not a claim of photographic equivalence or a measured GPU speed increase.

Run `tests/product_optics_smoke.py` against a disposable real editor for GLB normal/roughness data, shared material reuse, metric UVs, diffuser thickness, polished finish and save/reopen checks. Set `OPTICS_MACRO=1` for a close-up shot, and `OPTICS_OUTPUT` for actual frames and native render inputs.

For the corresponding native material graph and real Cycles frame test, run `tests/product_surface_native_smoke.py /path/to/optics-output` with Riptide's native Python environment. It checks all six metal optical parts and the diffuser have connected glTF normal and roughness maps treated as non-colour data.
