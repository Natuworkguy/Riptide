"""Native rendering of the existing Cel shaded look.

Cycles can render a real toon BSDF rather than inheriting the GLTF exporter's
PBR fallback. Only imported, opaque diffuse Principled surfaces are restyled.
Textures, base colours, normal inputs, and authored unlit face ink remain
attached to the original material. This is reversible when a persistent
worker switches to a natural look; no user mesh or material is rewritten.
"""
import math

_PREFIX = "RiptideCel."
_FLAG = "_riptide_native_cel"
_COLLECTION = "Riptide Cel Contour Selection"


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
        tree.links.new(original.outputs["BSDF"], surface)
    for n in list(tree.nodes):
        if n.get(_FLAG):
            tree.nodes.remove(n)
    del mat[_FLAG]


def _copy_input(tree, source, dest):
    if source.is_linked:
        tree.links.new(source.links[0].from_socket, dest)
    else:
        dest.default_value = source.default_value


def _convert(mat):
    if mat.get(_FLAG):
        return False
    surface = _surface(mat)
    if not surface or not surface.is_linked:
        return False
    original = surface.links[0].from_node
    # Unlit decals/emission, special procedural node materials and transparent,
    # transmissive and metallic surfaces retain their original response.
    if original.type != "BSDF_PRINCIPLED" or mat.get("noToon"):
        return False
    a = original.inputs.get("Alpha")
    tr = original.inputs.get("Transmission Weight")
    metal = original.inputs.get("Metallic")
    emission = original.inputs.get("Emission Strength")
    if any(s and (s.is_linked or s.default_value > threshold)
           for s, threshold in ((tr, .02), (metal, .35), (emission, .05))):
        return False
    if a and (a.is_linked or a.default_value < .995):
        return False
    tree = mat.node_tree

    def node(kind, name):
        n = tree.nodes.new(kind)
        n.name = _PREFIX + name
        n.label = "Cel shaded (native)"
        n[_FLAG] = True
        return n

    toon = node("ShaderNodeBsdfToon", "diffuse")
    toon.component = "DIFFUSE"
    toon.inputs["Size"].default_value = .63
    toon.inputs["Smooth"].default_value = .045
    _copy_input(tree, original.inputs["Base Color"], toon.inputs["Color"])
    if original.inputs["Normal"].is_linked:
        _copy_input(tree, original.inputs["Normal"], toon.inputs["Normal"])
    # A very restrained base-colour bounce protects the readability of a face
    # in shadow. The main band is still the real directional Cycles lighting.
    ambient = node("ShaderNodeEmission", "shadow-tone")
    _copy_input(tree, original.inputs["Base Color"], ambient.inputs["Color"])
    ambient.inputs["Strength"].default_value = .85
    mix = node("ShaderNodeMixShader", "combine")
    mix.inputs[0].default_value = .30
    tree.links.new(toon.outputs["BSDF"], mix.inputs[1])
    tree.links.new(ambient.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], surface)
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
        if ob.type != "MESH":
            continue
        mats = list(ob.data.materials)
        if mats and all(m and not m.get("noInk") and not m.get("noToon") and m.get(_FLAG) for m in mats):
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
    ls.linestyle.color = (.035, .026, .03)
    ls.linestyle.alpha = min(.95, ink)
    ls.linestyle.thickness = max(.65, min(4, ink * max(1, min(sc.render.resolution_x, sc.render.resolution_y) / 540)))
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
    _studio_key(world, enabled, settings)
    contours = _contours(world, enabled, ink)
    return {"enabled": enabled, "converted": sum(bool(m.get(_FLAG)) for m in mats), "contours": contours}
