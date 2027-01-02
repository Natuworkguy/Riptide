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

## Native frame output: skip unused render passes and intermediate files

The pinned native Cycles worker now writes its color-managed PNG directly
when neither the distance/height fog composite nor the close-up hair/skin
detail recovery is needed. True participating volumes are still path traced
with their original light bounces. A volume without separate height fog
does not need the screen-space depth or position passes; a shot with fog
retains both. A close-up retains noisy image/object-index data even without
fog. Nothing changes the output size, sample count, denoising or materials.
The composited path still writes a full-resolution linear EXR, now with
depth/position only when necessary, and cleans it up on failure. The
postprocessing arrays no longer make redundant copies of decoded channels.
Its generated float staging image is explicitly owned and released when
returning to direct output. Imported images named "frame" are not reused,
resized or deleted.

On the host, the recent-frame LRU is bounded by **both** 24 results and 64 MiB
of encoded PNG payloads (plus bounded metadata). An exceptionally large
result is returned unchanged and simply not retained. Same-content requests
still reuse final images; the cache key retains geometry and ignores only
the redundant timeline timestamp. Matching queued requests recheck the cache
before tracing. The host no longer concatenates a large GLB with the encoded
job solely to hash it. Stopping the worker clears the image cache and rejects
late cache inserts from the old worker generation.

### Measured output and resource use

Actual pinned **bpy 5.3.0 / OpenEXR 3.5.5**, Linux CPU, four render threads,
original editable beveled metal/ceramic fixture imported from GLB; 1920×1080,
four Cycles samples, same AgX, camera, lights, materials and denoising.
Three alternating original/patched fresh process runs:

| Metric | Original | Updated |
| --- | ---: | ---: |
| Median peak process RSS (MiB) | 2325.1 | 2080.9 |
| Temporary multilayer EXR per clean frame (MiB) | 47.1 | 0 |
| Median trace/output time (seconds) | 19.67 | 21.68 |
| Range of trace/output time (seconds) | 18.20–20.46 | 17.87–22.39 |

The median CPU process memory saving is 244.2 MiB (10.5%). The direct
path did **not** demonstrate a consistent speed-up for new individual
frames on this CPU: the runs vary, and median time was slower. Its
intermediate disk traffic is eliminated. Cached or duplicate queued
requests avoid a repeat trace. GPU memory, 5060 Ti and M4 speed have not been
measured. Do not extrapolate CPU RSS or render time to GPU hardware.

Real 640×360 six-frame sequence (clean, distance haze/fog, true volume,
volume plus separate fog, close-up, clean again) verified pass flags, actual
PNG effects, no leftover EXR, source image ownership and pixel-identical
clean restoration after switching render paths within the same worker.
Compared with the original implementation, haze/fog and close-up PNGs
are exactly equal; direct PNG variants differ by at most one 8-bit channel
value from the EXR/image-save route (mean about 0.28/255 from rounding/dither).
At 1080p the same one-level maximum holds on all three pairs. The original
close-up intermediates were 9,961,022 bytes; with the unused geometric
passes removed they are 8,491,072 bytes. This is an engineering fixture,
not a claim of photographic quality.

Run with the **same native Python environment as Riptide**, with optional
Pillow installed for test-only PNG comparisons:

    python tests/native_cache_test.py
    RIPTIDE_SMOKE_OUT=/tmp/riptide-patched python tests/native_frame_pass_smoke.py

For baseline comparison, use a disposable original checkout at the prior
commit, and run this test script from the updated checkout while choosing
the baseline's native module:

    RIPTIDE_SOURCE_ROOT=/path/to/original RIPTIDE_BASELINE=1 RIPTIDE_SMOKE_OUT=/tmp/riptide-original python tests/native_frame_pass_smoke.py
    RIPTIDE_COMPARE_OUT=/tmp/riptide-original RIPTIDE_SMOKE_OUT=/tmp/riptide-patched python tests/native_frame_pass_smoke.py

Set RIPTIDE_FRAME_SIZE=1920x1080 and RIPTIDE_CLEAN_ONLY=1 for the single
1080p frame. Alternate separate fresh processes, repeat three or more times
and compare each run's results.json; the result includes peak native
process RSS on Unix-like platforms, actual intermediate pass names/bytes,
trace/output time and pixel discrepancy when a baseline is supplied. User
projects are not opened.
