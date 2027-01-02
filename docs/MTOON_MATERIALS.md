# Imported MToon materials

In the existing **Cel shaded** scene look, Riptide can use the authored lighting values of a glTF/VRM material carrying the `VRMC_materials_mtoon` 1.0 extension. There is no separate MToon mode or material editor.

Supported:

- Explicit `shadeColorFactor` in linear RGB, independent of the lit base color.
- Scalar `shadingShiftFactor` and `shadingToonyFactor` (boundary location and softness).
- Independent embedded `shadeMultiplyTexture` (sRGB RGB multiplied in linear space) and `shadingShiftTexture` (linear red channel multiplied by the authored scale, including negative scale), with separate texture coordinate channels and `KHR_texture_transform`. PNG/JPEG image sources with matched wrap modes are recognized; the original decoded image is passed losslessly as PNG to the native renderer.
- Original lit base color and texture, ordinary normal/emission inputs where imported, and opaque or binary alpha-cutout rendering.
- Both ordinary PBR fallbacks and the recognized `KHR_materials_unlit` fallback graph. Switching away from Cel restores the source material.

The interactive renderer follows the authored directional linear transition, with a narrow antialiasing floor at a hard edge. The source texture UV matrix is carried into the native GLB descriptor; its packed, owned image nodes retain the decoded pixels and UV transforms. Environment lighting uses Riptide's existing scene response. The native Cycles renderer approximates the transition with the documented **Toon BSDF** angular size and softness (including spatially varying shift via connected angular math nodes) plus an independent authored textured shade floor; it is not a pixel-equivalent VRM shader.

This is a material **subset**, not a full VRM/MToon implementation. Missing or unsupported extension images/samplers, vertex-color-dependent fallbacks and true blend materials remain on their previous rendering path. Native sampling uses Cycles filtering, not a claim of exact GPU mip-filter parity. The extension-only images are embedded in Riptide’s internal native-render GLB bridge; full external VRM re-export is not introduced by this change. Matcap, authored rim/outline, UV animation, full GI equalization, and VRM extension-specific expression/humanoid handling are not implemented by this material change. Original materials, texture references and source files are not rewritten.

References:

- [VRMC_materials_mtoon 1.0 specification](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_materials_mtoon-1.0/README.md)
- [Blender Toon BSDF manual](https://docs.blender.org/manual/en/latest/render/shader_nodes/shader/toon.html)
