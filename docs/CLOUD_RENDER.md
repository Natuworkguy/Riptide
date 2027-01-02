# Moving layered skies

The existing World → Clouds % and Wind m/s settings now produce a
finite-thickness procedural cloud deck. No new sky preset, asset download,
or separate studio is required.

The Cycles world shader integrates four altitude samples using
Beer-Lambert extinction, a large weather grouping field, cellular-shaped
billows, smaller erosion detail, and a directional estimate of sunlight
blocked by nearby cloud density. Cloud color is scene-linear and passes
through the existing film response. The far horizon fades into the
atmosphere instead of projecting a sharp-edged flat noise plane. The wind
offset uses the world's actual animation clock in kilometres and updates a
named shader value without rebuilding the sky on each ordinary frame.
Clear skies, studio/space/city palettes and explicitly imported HDR skies
keep their existing routes.

WebGL uses three lightweight samples of coherent 3D noise and the same
general layered extinction and lighting concept; it is an approximation,
not a pixel-matched version of Cycles. Reflected environments refresh with a
quantized wind offset, while the directly visible sky moves continuously.
The browser path tracer uses the same editor sky and refreshes its
environment-map cache as the clouds move. This is a directional cloud
deck, not a full kilometer-scale volume solver or spatial cloud-shadow
simulation over the landscape.

Validation:
- `tests/cloud_native_smoke.py` renders actual Cycles clear/cloudy/windy
  scenes with retained shader data, checks exact revisited frames, and
  switches among clear, overcast, and studio lighting.
- `tests/cloud_browser_smoke.py` uses the actual WebGL editor, world clock,
  moving clouds, reflected sky cache and native descriptor.
- Existing native sky and HDR environment regressions protect earlier
  rendering paths.

The rendered cloud forms remain procedural and can still be recognized as
CGI. In CPU comparison, layered lighting takes more shading work than the
old flat plane, while retaining bounded shader memory. M4 and RTX 5060 Ti
speed/VRAM need measurements on those actual devices.
