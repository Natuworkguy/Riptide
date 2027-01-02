# Bounded browser environment cache

Repeatedly staging independent 3D worlds previously kept every generated
landscape, PMREM environment and shadow target alive, even when its scene
was no longer visible. The editor now keeps a small recent set warm and
recreates inactive generated environmental geometry only when needed.

- Normally four warm worlds; all worlds currently visible in the
  composite and any held editor scene are protected, even if there are
  more than four. There is no reduction in mesh/texture resolution or
  effect settings.
- Cold eviction releases only generated sky, ground/dunes/wheat/ocean,
  breaker, dust, Mountain and Glacier objects, the owned PMREM render
  target, and the owned sun-shadow maps. It does not remove project
  assets, imported objects, user props, or their texture caches.
- The scene revision is invalidated so the Scene Editor does not reuse
  a stale stage. Visiting the world again rebuilds its original settings.
- A new prepared timeline frame releases inactive worlds' old retained
  supersampled canvas backing stores without touching active export
  canvases while they are being prepared.
- `World.cacheStats()` reports read-only warm/total and prepared canvas
  counts, with a lower-bound estimate of RGBA backing-store bytes. It is
  not a hardware VRAM query.

Verified with actual Chromium/WebGL eight separate desert worlds, the
previous cache rose from 14→28 live geometries and 31→52 textures; after
the change it rose to 20 geometries and 40 textures at the fourth world
then plateaued. Four old terrain meshes, four environment targets, and
four shadow targets were disposed, and revisiting the first world
rendered pixel-identically. Additional tests protect five simultaneous
visible worlds, a held editor world, and successive actual supersampled
prepared frames (one 256,000-byte RGBA backing store retained, not two).
These are observed WebGL object counts, not claims of physical M4/RTX
VRAM savings or rendering speed. Shared authored asset caches remain a
separate scope.
