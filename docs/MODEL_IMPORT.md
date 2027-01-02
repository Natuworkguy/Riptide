# Import a model

- In **Model** mode, choose **Import → Model…** in the workshop, drop a file
  onto the grid, or search commands for **Import a 3D model…**. The model is
  added to the active 3D workshop, not the video timeline. A selected model
  can be positioned, scaled, rotated, animated or moved into a scene. A first
  model is framed once it loads.
- In **Video**, use the cube menu → **Import a model…** to add it as a 3D
  layer, or use **Edit scene → Import → Model…** to put it in the world at its
  authored size.
- **GLB** is the recommended exchange format. It can carry meshes, hierarchy,
  PBR textures, skin weights and animations in one file.
- For a separate **glTF**, select the `.gltf`, `.bin` and referenced image
  files together. Riptide embeds the selected files, preserving glTF 2.0
  metadata, materials, transforms, bones and animations. It does not fetch
  remote texture URLs or read unselected companion paths. If a file is
  missing, choose it with the model or export a single GLB. Embedded bundles
  are capped at 150 MB; linked-file/MCP imports of separate glTF must use a
  self-contained file.
- **FBX** supports embedded textures, bones and clips where the bundled loader
  supports them. **OBJ** brings the shape in with a neutral material; use GLB
  to exchange authored textures. **STL** supports binary and ASCII meshes up
  to one million triangles, assumes millimetres and Z-up (like the print
  exporter) and converts to the metre-scale, Y-up scene. STL has no material
  or rig.
- Imported file models retain their original topology and rig. They can be
  posed and transformed but are not automatically converted into Riptide's
  native editable point/edge/face cage; a static model is not automatically
  given cloth physics.

## Tests

`node tests/model_import_test.js` validates local glTF packaging, missing or
ambiguous companions, rejection of outside paths, and exact binary/ASCII STL
scale. To check real UI and rendering, run the original fixture generator
(`python tests/model_import_fixture.py /tmp/riptide-models` using pinned
bpy and Pillow), start a disposable server with the native renderer
configured and run `RIPTIDE_MODEL_IMPORT_FIXTURES=/tmp/riptide-models python
tests/model_import_smoke.py` with Playwright/Chromium and Pillow.
