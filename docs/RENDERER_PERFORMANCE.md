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
