"""Native rendering of the existing Cel shaded look.

Cycles can render a real toon BSDF rather than inheriting the GLTF exporter's
PBR fallback. Only imported, opaque or binary alpha-masked diffuse Principled surfaces are restyled.
Textures, base colours, normal inputs, and authored unlit face ink remain
attached to the original material. This is reversible when a persistent
worker switches to a natural look; no user mesh or material is rewritten.
"""
import json
import math
import os
import struct
import tempfile

_PREFIX = "RiptideCel."
_FLAG = "_riptide_native_cel"
_MASK = "_riptide_native_cel_mask"
_SOURCE = "_riptide_native_cel_source_socket"
_MTOON = "_riptide_native_mtoon_subset"
_COLLECTION = "Riptide Cel Contour Selection"
_TAPER = "Riptide authored stroke tips"
# Same artistic material roles as the interactive cel shader. Native Cycles
# uses its own actual toon BSDF/lighting integration, not the preview's RGB
# pixels. Size/smooth, tinted shadow floor and a restrained band reflection
# distinguish skin, matte cloth, hair and gloss without rewriting base maps.
_PROFILES = {
    "base": (.62,.045,(.88,.92,1.0),.30,.025),
    "skin": (.64,.078,(1.0,.89,.95),.43,.012),
    "face": (.65,.065,(.97,.91,.97),.35,.005),
    "hair": (.58,.028,(.77,.86,1.0),.28,.068),
    "cloth": (.62,.05,(.85,.91,1.0),.29,.015),
    "gloss": (.58,.028,(.88,.92,1.0),.28,.16),
    "shoe": (.60,.04,(.86,.91,1.0),.29,.045),
}


def materials(props):
    out = {}
    for ob in props:
        if ob.type != "MESH":
            continue
        for mat in ob.data.materials:
            if mat and mat.use_nodes:
                out[mat.as_pointer()] = mat
    return list(out.values())


def _surface(mat):
    nodes = mat.node_tree.nodes
    for n in nodes:
        if n.type == "OUTPUT_MATERIAL" and n.is_active_output:
            return n.inputs.get("Surface")
    return None


def _clear(mat):
    if not mat.get(_FLAG):
        return
    tree = mat.node_tree
    if not any(n.get(_FLAG) for n in tree.nodes):
        return  # imported metadata alone does not establish renderer ownership
    surface = _surface(mat)
    original = tree.nodes.get(mat.get(_FLAG, ""))
    if original and surface:
        authored = any(n.get(_FLAG) and n.name.startswith(_PREFIX + "mtoon-") for n in tree.nodes)
        output = original.outputs.get(mat.get(_SOURCE, "BSDF") if authored else "BSDF")
        if output:
            tree.links.new(output, surface)
    for n in list(tree.nodes):
        if n.get(_FLAG):
            tree.nodes.remove(n)
    del mat[_FLAG]
    for flag in (_MASK, _SOURCE, _MTOON):
        if flag in mat:
            del mat[flag]


def _copy_input(tree, source, dest):
    if source.is_linked:
        tree.links.new(source.links[0].from_socket, dest)
    else:
        dest.default_value = source.default_value


def _metallic_active(socket):
    """Recognise the exact packed glTF roughness-map/zero-metal factor.

    Blender imports the RGB packed image as Separate Color.B → Multiply(0)
    even though the declared metallicFactor is zero. It is safe to shade
    that dielectric; linked or genuinely metallic materials stay untouched.
    Do not try to evaluate arbitrary user procedural node graphs.
    """
    if not socket:
        return False
    if not socket.is_linked:
        return socket.default_value > .35
    n = socket.links[0].from_node
    if n.type == "MATH" and n.operation == "MULTIPLY":
        for flat, mapped in [(n.inputs[0], n.inputs[1]), (n.inputs[1], n.inputs[0])]:
            if flat.is_linked or flat.default_value != 0.0 or not mapped.is_linked:
                continue
            link = mapped.links[0]; separate = link.from_node
            if separate.type == "SEPARATE_COLOR" and link.from_socket.name == "Blue":
                image = separate.inputs[0]
                if image.is_linked and image.links[0].from_node.type == "TEX_IMAGE":
                    return False
    return True



def _alpha_cutout(socket):
    """Recognize the exact binary glTF alpha mask node topology.

    Blender imports MASK as 1 - LESS_THAN(texture alpha, cutoff). Some
    versions use GREATER_THAN directly. These comparators are binary,
    unlike true blend/translucency; do not reinterpret arbitrary linked
    Alpha graphs. Keep the actual socket connection, including its factor,
    UVs and threshold, rather than rebuilding or approximating the mask.
    """
    if not socket or not socket.is_linked:
        return False

    def compare(n):
        if n.type != "MATH" or n.operation not in {"LESS_THAN", "GREATER_THAN"}:
            return False
        a, b = n.inputs[:2]
        return ((a.is_linked and not b.is_linked and 0 <= b.default_value <= 1)
                or (b.is_linked and not a.is_linked and 0 <= a.default_value <= 1))

    n = socket.links[0].from_node
    if compare(n):
        return True
    if n.type == "MATH" and n.operation == "SUBTRACT":
        a, b = n.inputs[:2]
        return not a.is_linked and a.default_value == 1 and b.is_linked and compare(b.links[0].from_node)
    return False



_IMAGE_PREFIX = "RiptideMToonSource."


def import_textures(world, path):
    """Attach only embedded, remapped extension images from the renderer GLB.

    Source image/UV nodes are unconnected to the ordinary material output;
    they remain for reversible Natural/Cel switches. They are created inside
    the existing imported-data snapshot and released with the owning props.
    No URI, external path resolution or arbitrary file references are read.
    """
    mats = [m for m in materials(world.props) if hasattr(m.get("riptideMtoonTextures"), "get")]
    if not mats or not path:
        return
    bpy = world.bpy
    try:
        with open(path, "rb") as stream:
            head = stream.read(20)
            if len(head) != 20:
                return
            magic, version, file_size, json_size, kind = struct.unpack("<4sIII4s", head)
            if magic != b"glTF" or version != 2 or kind != b"JSON" or json_size > min(64 << 20, file_size - 28):
                return
            desc = json.loads(stream.read(json_size))
            bin_size, kind = struct.unpack("<I4s", stream.read(8))
            if kind != b"BIN\0" or bin_size > file_size - stream.tell():
                return
            bin_at = stream.tell()
            images = {}
            # These indices refer only to the current exported GLB, not to
            # the original project's texture table. Deduplicate packed data
            # by image and interpretation, since one source may be both sRGB
            # shade and linear shift without changing either role's pixels.
            for mat in mats:
                ext = mat.get("gltfExtensions")
                ext = ext.get("VRMC_materials_mtoon") if hasattr(ext, "get") else None
                if not hasattr(ext, "get") or ext.get("specVersion") != "1.0":
                    continue
                rows = mat["riptideMtoonTextures"]
                for role, property_name in (("shade", "shadeMultiplyTexture"), ("shift", "shadingShiftTexture"), ("rim", "rimMultiplyTexture")):
                    row = rows.get(role)
                    if not hasattr(row, "get") or ext.get(property_name) is None:
                        continue
                    try:
                        index, channel = row["index"], row["channel"]
                        matrix, scale = tuple(row["matrix"]), row["scale"]
                        integer = lambda v: isinstance(v, int) and not isinstance(v, bool) and v >= 0
                        number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
                        if (not integer(index) or not integer(channel) or channel > 3 or len(matrix) != 9
                                or not all(number(v) for v in matrix) or not number(scale)
                                or matrix[2] != 0 or matrix[5] != 0 or matrix[8] != 1):
                            continue
                        uv_names = {ob.data.uv_layers[channel].name for ob in world.props if ob.type == "MESH"
                                    and mat in list(ob.data.materials) and len(ob.data.uv_layers) > channel}
                        if len(uv_names) != 1 or any(ob.type == "MESH" and mat in list(ob.data.materials)
                                                     and len(ob.data.uv_layers) <= channel for ob in world.props):
                            continue
                        tex = desc["textures"][index]
                        source = tex["source"]
                        if not integer(source):
                            continue
                        image_row = desc["images"][source]
                        if image_row.get("uri") is not None or image_row.get("mimeType") not in {"image/png", "image/jpeg"}:
                            continue
                        view_index = image_row["bufferView"]
                        if not integer(view_index):
                            continue
                        view = desc["bufferViews"][view_index]
                        start, length = view.get("byteOffset", 0), view["byteLength"]
                        if (view.get("buffer") != 0 or not integer(start) or not integer(length)
                                or not 0 < length <= 64 << 20 or start + length > bin_size):
                            continue
                        sampler_index = tex.get("sampler")
                        if sampler_index is not None and not integer(sampler_index):
                            continue
                        sampler = desc["samplers"][sampler_index] if sampler_index is not None else {}
                        wrap = sampler.get("wrapS", 10497)
                        if wrap != sampler.get("wrapT", 10497) or wrap not in (10497, 33071, 33648):
                            continue
                        color_space = "Non-Color" if role == "shift" else "sRGB"
                        image_key = source, color_space
                        image = images.get(image_key)
                        if image is None:
                            stream.seek(bin_at + start)
                            blob = stream.read(length)
                            if len(blob) != length:
                                continue
                            suffix = ".png" if image_row["mimeType"] == "image/png" else ".jpg"
                            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
                                tmp.write(blob)
                                filename = tmp.name
                            try:
                                image = bpy.data.images.load(filename, check_existing=False)
                                image.name = "MToon imported " + role
                                image.colorspace_settings.name = color_space
                                image.pack()
                            finally:
                                os.unlink(filename)
                            images[image_key] = image
                        tree = mat.node_tree
                        def source_node(kind, name):
                            n = tree.nodes.new(kind);n.name = _IMAGE_PREFIX + role + '-' + name
                            n.label = "Imported MToon " + role + " (source)"
                            return n
                        uv = source_node("ShaderNodeUVMap", "uv")
                        uv.uv_map = next(iter(uv_names))
                        coord = uv.outputs["UV"]
                        if matrix != (1,0,0,0,1,0,0,0,1):
                            # Blender stores V flipped relative to glTF.
                            # Convert the exact loaded Three/glTF affine
                            # matrix to Blender's bottom-left UV convention.
                            combine = source_node("ShaderNodeCombineXYZ", "transform")
                            for axis, values, offset in (("X", (matrix[0], -matrix[3], 0), matrix[3]+matrix[6]),
                                    ("Y", (-matrix[1], matrix[4], 0), 1-matrix[4]-matrix[7])):
                                dot = source_node("ShaderNodeVectorMath", axis+"-dot")
                                dot.operation = "DOT_PRODUCT";tree.links.new(coord, dot.inputs[0]);dot.inputs[1].default_value=values
                                add = source_node("ShaderNodeMath", axis+"-offset")
                                add.operation = "ADD";tree.links.new(dot.outputs["Value"], add.inputs[0]);add.inputs[1].default_value=offset
                                tree.links.new(add.outputs[0], combine.inputs[axis])
                            coord=combine.outputs[0]
                        image_node = source_node("ShaderNodeTexImage", "image")
                        image_node.image=image
                        image_node.extension={10497:"REPEAT",33071:"EXTEND",33648:"MIRROR"}[wrap]
                        image_node.interpolation="Closest" if sampler.get("magFilter") == 9728 else "Linear"
                        tree.links.new(coord,image_node.inputs["Vector"])
                        image_node["riptideMtoonScale"] = scale
                    except (KeyError, IndexError, TypeError, ValueError, OSError, RuntimeError):
                        # Unknown or malformed extension resources never
                        # compromise ordinary source material import.
                        continue
            return
    except (OSError, ValueError, TypeError, struct.error):
        return


def _mtoon_factors(mat):
    """Validated constant lighting portion of VRMC_materials_mtoon 1.0.

    The glTF exporter keeps unknown extension metadata in material extras;
    Blender reads it as an IDPropertyGroup. Shade/shift images must have validated, attached embedded source nodes.
    Matcap and UV animation are outside this subset; authored outlines are handled by separate geometry.
    """
    extensions = mat.get("gltfExtensions")
    ext = extensions.get("VRMC_materials_mtoon") if hasattr(extensions, "get") else None
    if (not hasattr(ext, "get") or ext.get("specVersion") != "1.0"
            or (ext.get("shadeMultiplyTexture") is not None and mat.node_tree.nodes.get(_IMAGE_PREFIX+"shade-image") is None)
            or (ext.get("shadingShiftTexture") is not None and mat.node_tree.nodes.get(_IMAGE_PREFIX+"shift-image") is None)):
        return None
    try:
        shade = tuple(ext.get("shadeColorFactor", (0,0,0)))
        shift, toony = ext.get("shadingShiftFactor", 0.0), ext.get("shadingToonyFactor", .9)
        number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
        if (len(shade) != 3 or not all(number(x) and 0 <= x <= 1 for x in shade)
                or not number(shift) or not number(toony) or not 0 <= toony <= 1):
            return None
        return shade, max(-2., min(2., shift)), toony
    except (TypeError, ValueError):
        return None


def _unlit_color(node):
    """Recognize Blender's exact KHR_materials_unlit camera-ray fallback.

    This graph, not arbitrary user emission material, is the source of
    the artist's base texture/color when MToon takes precedence in Cel.
    """
    if node.type != "MIX_SHADER":
        return None
    fac, first, second = node.inputs[:3]
    if not all(s.is_linked for s in (fac, first, second)):
        return None
    a, b, c = fac.links[0], first.links[0], second.links[0]
    if (a.from_node.type != "LIGHT_PATH" or a.from_socket.name != "Is Camera Ray"
            or b.from_node.type != "BSDF_TRANSPARENT" or c.from_node.type != "EMISSION"):
        return None
    strength = c.from_node.inputs["Strength"]
    if strength.is_linked or strength.default_value != 1:
        return None
    return c.from_node.inputs["Color"]


def _mtoon_source(original):
    if original.type == "BSDF_PRINCIPLED":
        tr, alpha = original.inputs.get("Transmission Weight"), original.inputs.get("Alpha")
        if tr and (tr.is_linked or tr.default_value > .02):
            return None
        cutout = _alpha_cutout(alpha)
        if alpha and (alpha.is_linked or alpha.default_value < .995) and not cutout:
            return None
        return original.inputs["Base Color"], original.inputs["Normal"], alpha if cutout else None, original
    color = _unlit_color(original)
    if color:
        return color, None, None, None
    # Blender wraps a masked KHR_unlit fallback in an outer transparent
    # mix using the same exact binary Alpha graph as glTF PBR.
    if original.type == "MIX_SHADER":
        fac, first, second = original.inputs[:3]
        if (_alpha_cutout(fac) and first.is_linked and second.is_linked
                and first.links[0].from_node.type == "BSDF_TRANSPARENT"):
            color = _unlit_color(second.links[0].from_node)
            if color:
                return color, None, fac, None
    return None



def _uses_vertex_color(socket):
    # The MToon spec ignores vertex colors. Until the imported fallback
    # graph's vertex multiplier can be losslessly stripped, leave these
    # materials on their prior fallback instead of diverging from preview.
    seen = set()
    todo = [socket]
    while todo:
        s = todo.pop()
        if not s or not s.is_linked:
            continue
        n = s.links[0].from_node
        key = n.as_pointer()
        if key in seen:
            continue
        seen.add(key)
        if n.type in {"VERTEX_COLOR", "ATTRIBUTE"}:
            return True
        todo.extend(i for i in n.inputs if i.is_linked)
    return False


def _rim_factors(mat):
    extensions=mat.get("gltfExtensions")
    ext=extensions.get("VRMC_materials_mtoon") if hasattr(extensions,"get") else None
    if not hasattr(ext,"get") or (ext.get("rimMultiplyTexture") is not None and not mat.node_tree.nodes.get(_IMAGE_PREFIX+"rim-image")):
        return None
    try:
        color=tuple(ext.get("parametricRimColorFactor",(0,0,0)))
        power,lift,mix=(ext.get("parametricRimFresnelPowerFactor",5),ext.get("parametricRimLiftFactor",0),ext.get("rimLightingMixFactor",1))
        number=lambda v:isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)
        if (len(color)!=3 or not all(number(v) and 0<=v<=1 for v in color) or not any(color)
                or not all(number(v) for v in (power,lift,mix)) or power>10000 or not 0<=mix<=1):return None
        return color,max(.00001,power),max(-2.,min(2.,lift)),mix
    except (TypeError,ValueError):return None


def _add_parametric_rim(mat, normal, final, node):
    """Authored angular mask + emission/real illuminated diffuse lobe.

    Cycles evaluates the light-dependent half with its actual illumination
    and shadows (its lobe differs from raster MToon's scene light sum).
    The pure emission endpoint uses the exact authored view-angle formula.
    """
    factors=_rim_factors(mat)
    if not factors:return final
    color,power,lift,mix=factors;tree=mat.node_tree
    g=node("ShaderNodeNewGeometry","rim-geometry")
    dot=node("ShaderNodeVectorMath","rim-facing-dot");dot.operation="DOT_PRODUCT"
    tree.links.new(normal.links[0].from_socket if normal and normal.is_linked else g.outputs["Normal"],dot.inputs[0])
    tree.links.new(g.outputs["Incoming"],dot.inputs[1])
    angle=node("ShaderNodeMath","rim-facing-angle");angle.operation="SUBTRACT";angle.inputs[0].default_value=1.+lift
    angle.use_clamp=True;tree.links.new(dot.outputs["Value"],angle.inputs[1])
    fresnel=node("ShaderNodeMath","rim-fresnel");fresnel.operation="POWER";fresnel.inputs[1].default_value=power
    tree.links.new(angle.outputs[0],fresnel.inputs[0])
    mask=tree.nodes.get(_IMAGE_PREFIX+"rim-image")
    strength=node("ShaderNodeVectorMath","rim-color-strength");strength.operation="SCALE"
    strength.inputs[0].default_value=color;tree.links.new(fresnel.outputs[0],strength.inputs["Scale"])
    if mask:
        tint=node("ShaderNodeVectorMath","rim-color-mask");tint.operation="MULTIPLY";tint.inputs[0].default_value=color
        tree.links.new(mask.outputs["Color"],tint.inputs[1]);tree.links.new(tint.outputs[0],strength.inputs[0])
    rim=None
    if mix<1:
        emit=node("ShaderNodeEmission","rim-emission");tree.links.new(strength.outputs[0],emit.inputs["Color"]);emit.inputs["Strength"].default_value=1.
        rim=emit.outputs[0]
    if mix>0:
        diffuse=node("ShaderNodeBsdfDiffuse","rim-lit");tree.links.new(strength.outputs[0],diffuse.inputs["Color"])
        if normal and normal.is_linked:_copy_input(tree,normal,diffuse.inputs["Normal"])
        if rim is None:rim=diffuse.outputs[0]
        else:
            blend=node("ShaderNodeMixShader","rim-light-mix");blend.inputs[0].default_value=mix
            tree.links.new(rim,blend.inputs[1]);tree.links.new(diffuse.outputs[0],blend.inputs[2]);rim=blend.outputs[0]
    add=node("ShaderNodeAddShader","rim-add");tree.links.new(final,add.inputs[0]);tree.links.new(rim,add.inputs[1]);return add.outputs[0]


def _convert_mtoon(mat, surface, original, factors):
    source = _mtoon_source(original)
    if not source:
        return False
    color, normal, alpha, pbr = source
    if _uses_vertex_color(color) or _uses_vertex_color(alpha):
        return False
    shade, shift, toony = factors
    tree = mat.node_tree

    def node(kind, name):
        n = tree.nodes.new(kind)
        n.name = _PREFIX + "mtoon-" + name
        n.label = "MToon authored lighting (native)"
        n[_FLAG] = True
        return n

    # Cycles cannot evaluate an arbitrary incident-light dot product
    # through a color shader. Map the MToon transition bounds into the
    # native Toon BSDF's documented angular size/smooth lobe. Negative
    # cosine bounds clamp at the physical hemisphere. This is a genuine
    # native approximation, not a claim of full VRM shader equivalence.
    # https://docs.blender.org/manual/en/latest/render/shader_nodes/shader/toon.html
    lo = max(0., min(1., -1. + toony - shift))
    hi = max(0., min(1., 1. - toony - shift))
    size = 2. * math.acos(hi) / math.pi
    feather = 2. * math.acos(lo) / math.pi - size
    lit = node("ShaderNodeBsdfToon", "lit")
    lit.component = "DIFFUSE"
    _copy_input(tree, color, lit.inputs["Color"])
    lit.inputs["Size"].default_value = size
    lit.inputs["Smooth"].default_value = max(.002, min(1., feather))
    shift_image = tree.nodes.get(_IMAGE_PREFIX + "shift-image")
    if shift_image:
        def op(name, operation, a, b=None, clamp=False):
            n=node("ShaderNodeMath",name);n.operation=operation;n.use_clamp=clamp
            for value, sock in ((a,n.inputs[0]),(b,n.inputs[1])):
                if value is None:continue
                if isinstance(value,(int,float)):sock.default_value=value
                else:tree.links.new(value,sock)
            return n.outputs[0]
        rgb=node("ShaderNodeSeparateColor","shift-red")
        tree.links.new(shift_image.outputs["Color"],rgb.inputs[0])
        scaled=op("shift-scale","MULTIPLY",rgb.outputs["Red"],shift_image["riptideMtoonScale"])
        shifted=op("shift-constant","ADD",scaled,shift)
        hi_bound=op("shift-hi","SUBTRACT",1.-toony,shifted,True)
        lo_bound=op("shift-lo","SUBTRACT",-1.+toony,shifted,True)
        hi_size=op("hi-angle","MULTIPLY",op("hi-acos","ARCCOSINE",hi_bound),2/math.pi)
        lo_size=op("lo-angle","MULTIPLY",op("lo-acos","ARCCOSINE",lo_bound),2/math.pi)
        smooth=op("smooth-floor","MAXIMUM",op("smooth-width","SUBTRACT",lo_size,hi_size),.002,True)
        tree.links.new(hi_size,lit.inputs["Size"]);tree.links.new(smooth,lit.inputs["Smooth"])
    if normal and normal.is_linked:
        _copy_input(tree, normal, lit.inputs["Normal"])
    # Independent authored shade color, never multiplied by the lit texture.
    ambient = node("ShaderNodeEmission", "shade")
    ambient.inputs["Color"].default_value = (*shade, 1.)
    ambient.inputs["Strength"].default_value = 1.
    shade_image=tree.nodes.get(_IMAGE_PREFIX+"shade-image")
    if shade_image:
        tint=node("ShaderNodeMixRGB","shade-multiply")
        tint.blend_type="MULTIPLY";tint.inputs[0].default_value=1.
        tint.inputs[1].default_value=(*shade,1.)
        tree.links.new(shade_image.outputs["Color"],tint.inputs[2]);tree.links.new(tint.outputs[0],ambient.inputs["Color"])
    mix = node("ShaderNodeMixShader", "combine")
    mix.inputs[0].default_value = .42
    tree.links.new(lit.outputs[0], mix.inputs[1])
    tree.links.new(ambient.outputs[0], mix.inputs[2])
    final = mix.outputs[0]
    if pbr:
        emission, strength = pbr.inputs.get("Emission Color"), pbr.inputs.get("Emission Strength")
        if emission and strength and (strength.is_linked or strength.default_value > 0):
            emit = node("ShaderNodeEmission", "authored-emission")
            _copy_input(tree, emission, emit.inputs["Color"])
            _copy_input(tree, strength, emit.inputs["Strength"])
            add = node("ShaderNodeAddShader", "emission-combine")
            tree.links.new(final, add.inputs[0])
            tree.links.new(emit.outputs[0], add.inputs[1])
            final = add.outputs[0]
    final = _add_parametric_rim(mat, normal, final, node)
    if alpha:
        transparent = node("ShaderNodeBsdfTransparent", "cutout-transparent")
        masked = node("ShaderNodeMixShader", "cutout")
        _copy_input(tree, alpha, masked.inputs[0])
        tree.links.new(transparent.outputs[0], masked.inputs[1])
        tree.links.new(final, masked.inputs[2])
        final = masked.outputs[0]
        mat[_MASK] = True
    mat[_SOURCE] = surface.links[0].from_socket.name
    tree.links.new(final, surface)
    mat[_FLAG] = original.name
    mat[_MTOON] = True
    return True


def _convert(mat):
    if mat.get(_FLAG):
        return False
    surface = _surface(mat)
    if not surface or not surface.is_linked:
        return False
    original = surface.links[0].from_node
    authored = _mtoon_factors(mat)
    if authored and not mat.get("noToon") and _convert_mtoon(mat, surface, original, authored):
        return True
    # Unlit decals/emission, special procedural node materials and true
    # blend/transmissive/metallic surfaces retain their original response.
    if original.type != "BSDF_PRINCIPLED" or mat.get("noToon"):
        return False
    a = original.inputs.get("Alpha")
    tr = original.inputs.get("Transmission Weight")
    metal = original.inputs.get("Metallic")
    emission = original.inputs.get("Emission Strength")
    if any(s and (s.is_linked or s.default_value > threshold)
           for s, threshold in ((tr, .02), (emission, .05))) or _metallic_active(metal):
        return False
    mask = _alpha_cutout(a)
    if a and (a.is_linked or a.default_value < .995) and not mask:
        return False
    tree = mat.node_tree

    def node(kind, name):
        n = tree.nodes.new(kind)
        n.name = _PREFIX + name
        n.label = "Cel shaded (native)"
        n[_FLAG] = True
        return n

    kind = str(mat.get("toon", "base"))
    size, smooth, shadow_tint, shadow_mix, highlight = _PROFILES.get(kind, _PROFILES["base"])
    toon = node("ShaderNodeBsdfToon", "diffuse")
    toon.component = "DIFFUSE"
    toon.inputs["Size"].default_value = size
    toon.inputs["Smooth"].default_value = smooth
    _copy_input(tree, original.inputs["Base Color"], toon.inputs["Color"])
    if original.inputs["Normal"].is_linked:
        _copy_input(tree, original.inputs["Normal"], toon.inputs["Normal"])
    # Preserve base-colour input and textures in two routes: actual diffuse
    # light and an art-directed tinted floor for readable shadows. Nothing is
    # baked into the imported image or vertex colours.
    tint = node("ShaderNodeMixRGB", "shadow-palette")
    tint.blend_type = "MULTIPLY"
    tint.inputs[0].default_value = 1.0
    _copy_input(tree, original.inputs["Base Color"], tint.inputs[1])
    tint.inputs[2].default_value = (*shadow_tint,1.0)
    ambient = node("ShaderNodeEmission", "shadow-tone")
    tree.links.new(tint.outputs[0], ambient.inputs["Color"])
    ambient.inputs["Strength"].default_value = .97 if kind == "skin" else .85
    lit = toon.outputs["BSDF"]
    if highlight > 0:
        # A real graphic glossy band for hair/gloss, a much weaker reflection
        # for cloth. This uses the actual incoming light and surface normal.
        glossy = node("ShaderNodeBsdfToon", "graphic-reflection")
        glossy.component = "GLOSSY"
        # Link the original roughness (including the actual imported map)
        # to the reflection lobe size and peak. A rough dielectric broadens
        # the band and lowers its peak; a polished one does the inverse.
        # The same map is still connected to the untouched PBR material.
        rough = original.inputs["Roughness"]
        def rough_range(name, low, high, dest):
            remap = node("ShaderNodeMapRange", name)
            remap.clamp = True
            remap.inputs["From Min"].default_value = 0.0
            remap.inputs["From Max"].default_value = 1.0
            remap.inputs["To Min"].default_value = low
            remap.inputs["To Max"].default_value = high
            _copy_input(tree, rough, remap.inputs["Value"])
            tree.links.new(remap.outputs["Result"], dest)
        rough_range("reflection-width", .12, .34, glossy.inputs["Size"])
        rough_range("reflection-edge", .026, .068, glossy.inputs["Smooth"])
        accent_color = node("ShaderNodeMixRGB", "reflection-palette")
        accent_color.blend_type = "MIX"
        accent_color.inputs[0].default_value = .12 if kind == "hair" else .27
        _copy_input(tree, original.inputs["Base Color"], accent_color.inputs[1])
        accent_color.inputs[2].default_value = (.46,.51,.62,1.0)
        tree.links.new(accent_color.outputs[0], glossy.inputs["Color"])
        if original.inputs["Normal"].is_linked:
            _copy_input(tree, original.inputs["Normal"], glossy.inputs["Normal"])
        accent = node("ShaderNodeMixShader", "highlight-combine")
        rough_range("reflection-strength", highlight*1.28, highlight*.18, accent.inputs[0])
        tree.links.new(lit, accent.inputs[1])
        tree.links.new(glossy.outputs["BSDF"], accent.inputs[2])
        lit = accent.outputs[0]
    mix = node("ShaderNodeMixShader", "combine")
    mix.inputs[0].default_value = shadow_mix
    tree.links.new(lit, mix.inputs[1])
    tree.links.new(ambient.outputs[0], mix.inputs[2])
    final = mix.outputs[0]
    if mask:
        transparent = node("ShaderNodeBsdfTransparent", "cutout-transparent")
        masked = node("ShaderNodeMixShader", "cutout")
        _copy_input(tree, a, masked.inputs[0])
        tree.links.new(transparent.outputs[0], masked.inputs[1])
        tree.links.new(final, masked.inputs[2])
        final = masked.outputs[0]
        mat[_MASK] = True
    tree.links.new(final, surface)
    mat[_FLAG] = original.name
    return True


def _contours(world, enabled, ink):
    """Visible silhouettes on actual opaque geometry, not the face's own ink.

    glTF preserves material extras. In particular noInk on the real eye
    surfaces and mouth/lash meshes prevents a thick accidental second outline.
    """
    bpy, sc = world.bpy, world.sc
    available = bool(getattr(bpy.app.build_options, "freestyle", False))
    sc.render.use_freestyle = bool(enabled and available and ink > 0)
    collection = getattr(world, "_cel_collection", None)
    if not sc.render.use_freestyle:
        if collection:
            for ob in list(collection.objects):
                collection.objects.unlink(ob)
        return False
    if collection is None:
        collection = bpy.data.collections.new(_COLLECTION)
        sc.collection.children.link(collection)
        world._cel_collection = collection
    desired = {}
    for ob in world.props:
        if ob.type != "MESH" or ob.as_pointer() in getattr(world,"_mtoon_outline_sources",set()):
            continue
        mats = list(ob.data.materials)
        if mats and all(m and not m.get("noInk") and not m.get("noToon") and m.get(_FLAG) and not m.get(_MASK) for m in mats):
            desired[ob.as_pointer()] = ob
    for ob in list(collection.objects):
        if ob.as_pointer() not in desired:
            collection.objects.unlink(ob)
    if not desired:
        sc.render.use_freestyle = False
        return False
    present = {ob.as_pointer() for ob in collection.objects}
    for ptr, ob in desired.items():
        if ptr not in present:
            collection.objects.link(ob)
    vl = sc.view_layers[0]
    vl.use_freestyle = True
    settings = vl.freestyle_settings
    # The worker owns this generated scene; no user line sets are imported.
    ls = settings.linesets[0] if settings.linesets else settings.linesets.new("Cel contours")
    ls.name = "Cel contours"
    ls.select_by_collection = True
    ls.collection = collection
    ls.collection_negation = "INCLUSIVE"
    ls.select_by_visibility = True
    ls.visibility = "VISIBLE"
    ls.select_by_edge_types = True
    for name, value in (
        ("select_silhouette", True), ("select_border", False), ("select_crease", False),
        ("select_edge_mark", False), ("select_external_contour", True),
        ("select_material_boundary", False), ("select_ridge_valley", False),
        ("select_suggestive_contour", False), ("select_contour", False),
    ):
        if hasattr(ls, name):
            setattr(ls, name, value)
    if ls.linestyle is None:
        ls.linestyle = bpy.data.linestyles.get("Riptide Cel") or bpy.data.linestyles.new("Riptide Cel")
    ls.linestyle.color = (.032,.027,.037)
    ls.linestyle.alpha = min(.95, ink)
    width = max(.65, min(4, ink * max(1, min(sc.render.resolution_x, sc.render.resolution_y) / 540)))
    ls.linestyle.thickness = width
    # Genuine Freestyle along-stroke taper. A continuous closed contour's
    # seam remains visible, while open/curve tips are more delicate than the
    # middle. This is a native path, not a blur or imitation post-filter.
    taper = ls.linestyle.thickness_modifiers.get(_TAPER)
    if taper is None:
        taper = ls.linestyle.thickness_modifiers.new(_TAPER, "ALONG_STROKE")
        taper.mapping = "CURVE"
        c = taper.curve.curves[0]
        c.points[0].location = (0.,.22)
        c.points[-1].location = (1.,.22)
        c.points.new(.16,.98)
        c.points.new(.84,.98)
        taper.curve.update()
    taper.value_min = max(.38,width*.49)
    taper.value_max = width
    return True


def _studio_key(world, enabled, settings):
    # In the interactive studio sky, the existing sun angle/power already
    # directs a broad key even though no sun disc is drawn. The native studio
    # background is a flat sky and has no directional sun. Restore that
    # authored key for the native cel style only; never invent a second light
    # for an outdoor/HDR environment or bypass a user-selected zero power.
    bpy, sc = world.bpy, world.sc
    def number(key, default):
        try:
            value = float(settings.get(key, default))
            return value if math.isfinite(value) else default
        except (TypeError, ValueError):
            return default
    power = max(0., min(5., number("sunPower", 100) / 100))
    wanted = bool(enabled and settings.get("sky") == "studio" and not settings.get("hdri") and not settings.get("backdrop") and power > 0)
    key = getattr(world, "_cel_studio_key", None)
    if not wanted:
        if key:
            data = key.data
            bpy.data.objects.remove(key, do_unlink=True)
            bpy.data.lights.remove(data)
            world._cel_studio_key = None
        return
    from mathutils import Vector
    from .world import to_b
    if key is None:
        light = bpy.data.lights.new("Cel studio authored key", "SUN")
        key = bpy.data.objects.new("Cel studio authored key", light)
        sc.collection.objects.link(key)
        world._cel_studio_key = key
    el = math.radians(max(-10,min(90,number("sunEl", 42))))
    az = math.radians(number("sunAz", 130))
    sun = Vector(to_b((math.sin(az)*math.cos(el), math.sin(el), -math.cos(az)*math.cos(el))))
    key.rotation_euler = (-sun).to_track_quat("-Z", "Y").to_euler()
    key.data.energy = 3.2 * 1.8 * power * max(0.,min(1.,math.sin(el)*4+.15))
    key.data.angle = math.radians(2.5)


def apply(world, settings):
    # The editor marks its surface-following anime pigment meshes explicitly.
    # They remain in the GLB, render and receive lighting, but are analogous
    # to paint on a face, so must not cast a detached millimetre-scale shadow.
    # Never apply this to ordinary imported geometry.
    for ob in world.props:
        if ob.type == "MESH" and ob.get("animePigment"):
            ob.visible_shadow = False
    enabled = settings.get("style") == "toon"
    ink = settings.get("ink", 100)
    try:
        ink = float(ink) / 100
        if not math.isfinite(ink):
            ink = 1
    except (TypeError, ValueError):
        ink = 1
    ink = max(0, min(3, ink))
    mats = materials(world.props)
    for mat in mats:
        if enabled:
            _convert(mat)
        else:
            _clear(mat)
    from . import mtoon_outline
    mtoon_outline.apply(world, enabled)
    _studio_key(world, enabled, settings)
    contours = _contours(world, enabled, ink)
    return {"enabled": enabled, "converted": sum(bool(m.get(_FLAG)) for m in mats), "contours": contours}
