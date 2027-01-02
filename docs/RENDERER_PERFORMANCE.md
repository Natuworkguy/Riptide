# Renderer performance without reducing image quality

Targets: RTX 5060 Ti/OptiX (CUDA fallback), Apple M4/Metal. Actual measurements
on both devices are still needed. Keep final rendering at the same resolution,
sample count and materials; measure the same shot before and after changes.
Renderer memory accounting should distinguish GPU VRAM, unified RAM, and CPU
process memory. CI compilation or CPU rendering is not a GPU benchmark.

## Persistent native worker: resource lifecycle

The worker previously removed imported objects but retained their Blender data
blocks, so a moving, skinned or textured prop accumulated old mesh, material and
image data over every changed frame. Now it tracks only the IDs introduced by
that import, releases unused dependencies in order, and keeps still-used
assets and intentionally retained library objects. The terrain similarly frees
obsolete unreferenced meshes on rebuild. Shared named material tiles can be
reused by the next import, and their encoded input is released after packing.
GLB hashing uses bounded chunks, and tile content participates in cache
invalidation. Neither the material shader nor final sampling is reduced.

## Reproducible baseline

In a disposable real Blender 4.3 CPU scene, repeatedly import 12 textured cube
poses and then return to the first. With the old import/clear logic the final
pose retained 14 meshes, 13 materials and 15 images (including render result
and one unrelated cache image); regenerating a test ground eight times left
eight meshes. With the fix, excluding the render-result image, only 2 meshes,
1 material and 2 images remain (one unrelated library mesh and cache image).
The ground retains one mesh. The before/after 128×128 Cycles renders of the
first pose are pixel-identical at the same 4 samples. This is a resource-count
test, not a measured 5060 Ti/M4 memory or speed improvement. Large textures,
animated skin, volumes and real films should be measured separately.

Run in a Blender test process (does not open an existing project):

    blender -b -t 4 --python-exit-code 1 --python tests/native_resource_smoke.py

Use RIPTIDE_BASELINE=1 on the original implementation for the unrestricted
resource count comparison. Device selection uses platform-appropriate
Metal or OptiX/CUDA/HIP/oneAPI and continues after a failed individual device
probe; mocked tests cover selection but do not exercise any physical GPU.

## Native canvas: bounded preview and export frames

Native preview images and pending work now belong to the actual layer object
and the outer project render, not an integer ID that a new project can reuse.
After a complete canvas pass, hidden/deleted/off-page worlds release preview
references, their refinement timers and any in-flight client fetch. A late
response cannot repaint a replacement project. Pages placed inside another
page use their own dimensions and layer list when building the native job.
The client queues only the latest requested frame, rather than repeating the
current draft after each paint. Draft and settled preview resolution remain
640 and 1280 pixels on the longer edge, respectively (as before).

A prepared native final is retained only for the current project/layer set
and frame preparation. It uses the requested dimensions and samples; the
unused supersampled WebGL frame is no longer rendered for that native world.
This does not change the Cycles quality presets or sampled image.

A controlled reply test in the actual Chromium editor with a disposable
project compares the old and new canvas. After 20 repaints during a draft,
the original dispatched another draft, showed the old project's red pixels
in a replacement reusing ID 1, and retained one preview entry after deletion.
The fixed editor dispatches the settled refinement, shows a placeholder
until the new project's green response, and retains zero entries after
deletion. A 320×180, 16-sample final request displays the exact test colour
with zero redundant WebGL render calls. These PNG replies are test fixtures,
not a claim about actual GPU memory bytes, Cycles rendering speed, or image
quality. Canceling an HTTP client fetch does not guarantee that the server's
currently executing render stops.

Run the deterministic request/lifetime test (including delayed and stale
finals, nested page dimensions and late replies):

    node tests/native_preview_test.js

Run the actual editor regression against a disposable local Riptide server:

    RIPTIDE_URL=http://127.0.0.1:5194 RIPTIDE_CHROMIUM=/path/to/chromium python tests/native_preview_smoke.py

Use RIPTIDE_BASELINE=1 when testing the corresponding unpatched editor; the
test script itself should come from the fixed source.
