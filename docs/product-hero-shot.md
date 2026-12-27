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
