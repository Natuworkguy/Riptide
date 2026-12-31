"""Made people and studio lamps, as the path tracer can have them: skin that light goes into and comes out of again,
hair as real strands, cloth with its weave, and lamps as big as they are.

The editor sends each person's meshes in the glTF with everything else. What a glTF has no word for comes beside it:
the strands (their points, colours and width), the drawn tiles of weave and skin, and the lamps.
"""

from __future__ import annotations

import base64
import hashlib
import math
import tempfile
from pathlib import Path

import numpy as np


def image(world, name, data, colour=False):
    """A tile sent as a picture file, kept from one frame to the next."""
    bpy = world.bpy
    key = f"tile-{name}-{hashlib.sha1(data.encode()).hexdigest()[:8]}"
    have = bpy.data.images.get(key)
    if have:
        return have
    raw = base64.b64decode(data)
    path = Path(tempfile.gettempdir()) / f"riptide-{key}.{'jpg' if raw[:2] == bytes((255, 216)) else 'png'}"
    path.write_bytes(raw)
    img = bpy.data.images.load(str(path))
    img.pack()
    path.unlink(missing_ok=True)
    img.name = key
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return img


# ----- lamps -----
def lamps(world, sent, exposure):
    """Panels, spots, bulbs and suns, where the editor has them. EXPOSURE undoes the darker setting that daylight needs."""
    from mathutils import Matrix, Vector
    from .world import to_b
    bpy = world.bpy
    for ob in getattr(world, "lamps", []):
        d = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.lights.remove(d)
    world.lamps = []
    for i, l in enumerate(sent or []):
        kind = {"panel": "AREA", "spot": "SPOT", "point": "POINT", "sun": "SUN"}.get(l.get("kind"), "POINT")
        d = bpy.data.lights.new(f"lamp-{i}", kind)
        d.color = l.get("colour") or (1, 1, 1)
        power = float(l.get("power") or 0) * exposure
        # the editor's lamps are candela, one way; the renderer's are watts, all ways
        if kind == "AREA":
            w, h = (l.get("size") or [1, 1])[:2]
            round_ = l.get("shape") in ("round", "octa")
            d.shape = "ELLIPSE" if round_ else "RECTANGLE"
            d.size, d.size_y = w, h
            d.energy = power * math.pi
            d.spread = min(math.pi, max(.4, 2.6 * float(l.get("angle") or 1)))
        elif kind == "SUN":
            d.energy = power
            d.angle = math.radians(.5)
        else:
            d.energy = power * 4 * math.pi
            d.shadow_soft_size = .04
            if kind == "SPOT":
                d.spot_size = min(math.pi, 2 * float(l.get("angle") or .6))
                d.spot_blend = float(l.get("soft") or 0)
        ob = bpy.data.objects.new(d.name, d)
        z = -Vector(to_b(l.get("dir") or (0, -1, 0))).normalized()
        up = Vector(to_b(l.get("up") or (0, 1, 0)))
        x = up.cross(z)
        if x.length < 1e-4:
            x = Vector((1, 0, 0)).cross(z) if abs(z.x) < .9 else Vector((0, 1, 0)).cross(z)
        x.normalize()
        y = z.cross(x)
        m = Matrix((x, y, z)).transposed().to_4x4()
        m.translation = Vector(to_b(l["at"])) - z * .01
        ob.matrix_world = m
        ob.visible_camera = False       # its panel is there to be seen; this is only what it gives
        world.col.objects.link(ob)
        world.lamps.append(ob)


# ----- hair -----
def strands(world, sent, root):
    bpy = world.bpy
    for ob in getattr(world, "hairs", []):
        d = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.hair_curves.remove(d)
    world.hairs = []
    if not sent:
        return
    from mathutils import Matrix
    world.sc.cycles_curves.shape = "RIBBONS"
    for h in sent:
        n, seg = int(h["n"]), int(h["seg"])
        q = np.frombuffer(base64.b64decode(h["points"]), "<u2").reshape(-1, 3).astype(np.float32) / 65535
        lo, hi = np.array(h["lo"], np.float32), np.array(h["hi"], np.float32)
        P = lo + q * (hi - lo)
        # the editor's up is y, the renderer's is z: turned as the glTF's own points are
        P = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)
        K = np.frombuffer(base64.b64decode(h["colours"]), "<f4").reshape(n, 6)
        d = bpy.data.hair_curves.new(h["name"])
        d.add_curves([seg] * n)
        d.points.foreach_set("position", P.ravel())
        u = np.tile(np.linspace(0, 1, seg, dtype=np.float32), n)
        fine = h["name"] == "HairStrands"
        wide = float(h["wide"]) * (1 if fine else 1.9 if h["name"] == "Lashes" else 1.1)
        # (each leaves the skin fine and is its full width within a centimetre)
        long = np.repeat(np.linalg.norm(np.diff(P.reshape(n, seg, 3), axis=1), axis=2).sum(1), seg)
        taper = np.minimum(1, .35 + u * long / 1.1) * (1 - .8 * np.clip((u - .55) / .45, 0, 1) ** 1.5)
        d.points.foreach_set("radius", (wide * taper).astype(np.float32))
        tip = np.clip((u - .4) / .6, 0, 1)[:, None] * .8
        col = np.repeat(K[:, :3], seg, 0) * (1 - tip) + np.repeat(K[:, 3:], seg, 0) * tip
        tint = d.attributes.new("tint", "FLOAT_COLOR", "POINT")
        tint.data.foreach_set("color", np.concatenate([np.clip(col, .0005, 1), np.ones((len(col), 1))], 1).astype(np.float32).ravel())
        d.materials.append(lash_material(world) if h["name"] == "Lashes" else hair_material(world))
        ob = bpy.data.objects.new(h["name"], d)
        ob.pass_index = HAIR
        m = np.array(h["matrix"], float).reshape(4, 4).T
        turn = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.]])
        world.col.objects.link(ob)
        ob.parent = root
        ob.matrix_parent_inverse = Matrix.Identity(4)
        ob.matrix_basis = Matrix((turn @ m @ turn.T).tolist())
        world.hairs.append(ob)


def fine(clean, noisy, index):
    """CLEAN with some of the light and shade of NOISY, most of it in the hair. Only brightness: colour stays clean."""
    w = np.array([.3, .6, .1], np.float32)
    a, b = np.maximum(clean, 0) @ w, np.maximum(noisy, 0) @ w
    ratio = np.clip((b + .002) / (a + .002), .45, 1.9)
    mask = (index == HAIR).astype(np.float32)
    for ax in (0, 1):
        mask = (np.roll(mask, 1, ax) + mask + np.roll(mask, -1, ax)) / 3
    return clean * (1 + (.13 + .47 * mask) * (ratio - 1))[..., None]


HAIR = 7


def lash_material(world):
    """Lashes, with whatever is on them, stay dark however they are lit."""
    from .world import Nodes
    m = world.bpy.data.materials.get("people-lash")
    if m:
        return m
    m = world.bpy.data.materials.new("people-lash")
    m.use_nodes = True
    k = Nodes(m.node_tree)
    out = k.n("ShaderNodeOutputMaterial")
    b = k.n("ShaderNodeBsdfPrincipled", inputs={"Base Color": (.006, .004, .003, 1), "Roughness": .6, "Specular IOR Level": .15})
    k.l(b.outputs[0], out.inputs["Surface"])
    return m


def hair_material(world):
    from .world import Nodes
    bpy = world.bpy
    m = bpy.data.materials.get("people-hair")
    if m:
        return m
    m = bpy.data.materials.new("people-hair")
    m.use_nodes = True
    k = Nodes(m.node_tree)
    out = k.n("ShaderNodeOutputMaterial")
    tint = k.n("ShaderNodeAttribute", attribute_name="tint")
    b = k.n("ShaderNodeBsdfHairPrincipled", model="CHIANG", parametrization="COLOR",
            inputs={"Roughness": .28, "Radial Roughness": .38, "Coat": .05, "IOR": 1.45, "Random Roughness": .3})
    k.l(tint.outputs["Color"], b.inputs["Color"])
    k.l(b.outputs[0], out.inputs["Surface"])
    return m


# ----- skin and cloth -----
def box_tile(k, img, at, size, channel=2):
    """One channel of a tile laid on from the sides, the front and above, by where the point was cut (cm)."""
    s = k.n("ShaderNodeVectorMath", operation="SCALE", inputs={"Scale": 1 / size})
    k.l(at, s.inputs[0])
    t = k.n("ShaderNodeTexImage", projection="BOX", projection_blend=.3)
    t.image = img
    k.l(s.outputs[0], t.inputs["Vector"])
    sep = k.n("ShaderNodeSeparateColor")
    k.l(t.outputs["Color"], sep.inputs[0])
    return sep.outputs[channel]


def skin(world, mat, b, info, tiles):
    """Light goes a few millimetres into skin and comes out redder; oil on it gives the sharper of two highlights;
    pores and fine lines break both up."""
    k = world.nodes_of(mat)
    dark = min(1.0, float(info.get("melanin") or 0) / 2)
    b.subsurface_method = "RANDOM_WALK_SKIN"
    # (some of what comes back never went in far: that part keeps the freckles, vessels and pores sharp)
    b.inputs["Subsurface Weight"].default_value = .72
    b.inputs["Subsurface Radius"].default_value = (1.0, .35, .17)
    b.inputs["Subsurface Scale"].default_value = .0021 * (1 - .4 * dark)
    b.inputs["Subsurface IOR"].default_value = 1.4
    b.inputs["Subsurface Anisotropy"].default_value = .7
    b.inputs["IOR"].default_value = 1.4
    b.inputs["Coat Weight"].default_value = .07 + .20 * float(info.get("oil") or 0)
    b.inputs["Coat Roughness"].default_value = .36
    b.inputs["Coat IOR"].default_value = 1.45
    at = k.n("ShaderNodeAttribute", attribute_name="_REST").outputs["Vector"]
    if info.get("scalp") is not None:
        # the hair's colour between the strands, as roots and stubble show through
        amount = k.n("ShaderNodeAttribute", attribute_name="_SCALP").outputs["Fac"]
        grain = k.n("ShaderNodeTexNoise", inputs={"Scale": 14.0, "Detail": 2.0})
        k.l(at, grain.inputs["Vector"])
        spotted = k.math("MULTIPLY", amount, k.ramp(grain.outputs["Fac"], 0.0, .48), clamp=True)
        c = b.inputs["Base Color"]
        was = c.links[0].from_socket if c.links else tuple(c.default_value)
        k.l(k.mix(spotted, was, (*[max(.004, float(v)) for v in info["scalp"]], 1)), c)
    pores = .5 + .5 * float(info.get("pores") or 0)
    # its own creases and pores, drawn for it, come first; the finest grain of all skin lies over them
    last = b.inputs["Normal"].links[0].from_node if b.inputs["Normal"].links else None
    drawn = last is not None
    if tiles.get("skin"):
        h = box_tile(k, image(world, "skin", tiles["skin"]), at, 5.5)
        relief = k.n("ShaderNodeBump", inputs={"Strength": 1.0, "Distance": (.00016 if drawn else .00030) * pores})
        k.l(h, relief.inputs["Height"])
        if last:
            k.l(last.outputs[0], relief.inputs["Normal"])
        last = relief
    fine = k.n("ShaderNodeTexVoronoi", feature="SMOOTH_F1", inputs={"Scale": 16.0, "Smoothness": .35, "Randomness": 1.0})
    k.l(at, fine.inputs["Vector"])
    dots = k.n("ShaderNodeBump", inputs={"Strength": .55, "Distance": .00011 * pores})
    k.l(k.ramp(fine.outputs["Distance"], .05, .5), dots.inputs["Height"])
    if last:
        k.l(last.outputs[0], dots.inputs["Normal"])
    k.l(dots.outputs[0], b.inputs["Normal"])
    # the oil lies in patches, thinner between the pores
    patch = k.n("ShaderNodeTexNoise", inputs={"Scale": 1.9, "Detail": 5.0, "Roughness": .7})
    k.l(at, patch.inputs["Vector"])
    wet = k.math("MULTIPLY", k.math("ADD", .35, k.ramp(patch.outputs["Fac"], .3, .7)), b.inputs["Coat Weight"].default_value)
    k.l(wet, b.inputs["Coat Weight"])


def one_skin(world):
    """The head and the body come apart, each with its own picture. Joined where they meet, so light passes through the
    neck without stopping at the seam."""
    import bmesh
    bpy = world.bpy
    faces = [o for o in world.props if o.type == "MESH" and o.name.split(".")[0] == "face"]
    bodies = [o for o in world.props if o.type == "MESH" and o.name.split(".")[0] == "body"]
    for face in faces:
        if not bodies:
            break
        body = min(bodies, key=lambda o: (centre(o) - centre(face)).length)
        bodies.remove(body)
        with bpy.context.temp_override(active_object=face, object=face, selected_objects=[face, body], selected_editable_objects=[face, body]):
            bpy.ops.object.join()
        world.props.remove(body)
        me = face.data
        bm = bmesh.new()
        bm.from_mesh(me)
        rim = [v for v in bm.verts if v.is_boundary]
        scale = face.matrix_world.to_scale()[0] or 1
        bmesh.ops.remove_doubles(bm, verts=rim, dist=.0006 / scale)
        bm.to_mesh(me)
        bm.free()


def centre(ob):
    from mathutils import Vector
    return ob.matrix_world @ (sum((Vector(c) for c in ob.bound_box), Vector()) / 8)


THREAD = {"wool": .0012, "chunky": .0016, "leather": .00035, "nylon": .0001, "silk": .00012, "suiting": .00022, "stretch": .00012}


# how deep each cloth creases of itself (m), and how closely (a crease each so many of a centimetre)
RUMPLE = {"woven": (.0020, .13), "suiting": (.0011, .07), "denim": (.0016, .12), "nylon": (.0011, 0), "leather": (.0014, .16),
          "knit": (.0010, .09), "fleece": (.0012, .08), "wool": (.0008, .06), "chunky": (.0006, .05), "silk": (.0016, .11),
          "stretch": (.0004, .1), "canvas": (.0008, .1)}


def rumple(k, b, at, deep, close):
    """The small creases worn cloth has all over, finer than the folds it hangs in: ridges where two ways of bending meet."""
    was = b.inputs["Normal"].links[0].from_socket if b.inputs["Normal"].links else None
    if not close:
        # thin cloth stitched over filling: soft gathers that run up and down from the seams, never a crease
        run = k.n("ShaderNodeVectorMath", operation="MULTIPLY", inputs={1: (1, .3, 1)})
        k.l(at, run.inputs[0])
        n = k.n("ShaderNodeTexNoise", inputs={"Scale": .62, "Detail": 2.0, "Roughness": .45, "Distortion": .6})
        k.l(run.outputs[0], n.inputs["Vector"])
        bump = k.n("ShaderNodeBump", inputs={"Strength": .8, "Distance": deep * 2.2})
        k.l(n.outputs["Fac"], bump.inputs["Height"])
        if was:
            k.l(was, bump.inputs["Normal"])
        k.l(bump.outputs[0], b.inputs["Normal"])
        return
    bend = k.n("ShaderNodeTexNoise", inputs={"Scale": close * .8, "Detail": 1.0})
    k.l(at, bend.inputs["Vector"])
    moved = k.n("ShaderNodeVectorMath", operation="MULTIPLY_ADD", inputs={1: (9, 9, 9)})
    k.l(bend.outputs["Color"], moved.inputs[0])
    k.l(at, moved.inputs[2])
    n = k.n("ShaderNodeTexNoise", inputs={"Scale": close, "Detail": 3.0, "Roughness": .5, "Distortion": .4})
    k.l(moved.outputs[0], n.inputs["Vector"])
    # a ridge is where the noise crosses its middle: a line, not a lump
    away = k.math("ABSOLUTE", k.math("SUBTRACT", n.outputs["Fac"], .5))
    ridge = k.math("SUBTRACT", 1.0, k.math("POWER", k.math("MULTIPLY", away, 4.0, clamp=True), .85))
    bump = k.n("ShaderNodeBump", inputs={"Strength": .75, "Distance": deep})
    k.l(ridge, bump.inputs["Height"])
    if was:
        k.l(was, bump.inputs["Normal"])
    k.l(bump.outputs[0], b.inputs["Normal"])


def cloth(world, mat, b, info, tiles):
    k = world.nodes_of(mat)
    kind = info.get("kind") or "knit"
    # the nap of it: a soft edge light, in the cloth's own colour and far fainter than the preview draws it
    nap = {"wool": .22, "chunky": .22, "fleece": .3, "knit": .12, "silk": .1}.get(kind, .05)
    b.inputs["Sheen Weight"].default_value = nap
    b.inputs["Sheen Roughness"].default_value = .45
    b.inputs["Specular IOR Level"].default_value = {"leather": .5, "nylon": .4, "silk": .45, "stretch": .3}.get(kind, .18)
    if kind == "nylon":
        b.inputs["Roughness"].default_value = max(.54, b.inputs["Roughness"].default_value)
    rest = k.n("ShaderNodeAttribute", attribute_name="_REST").outputs["Vector"]
    if not info.get("shoe"):
        rumple(k, b, rest, *RUMPLE.get(kind, (.0010, .10)))
    at = k.n("ShaderNodeAttribute", attribute_name="_REST").outputs["Vector"]
    if tiles.get(kind) and not info.get("around") and mat.get("sheet") is None:
        h = box_tile(k, image(world, kind, tiles[kind]), at, float(info.get("size") or 1.5))
        bump = k.n("ShaderNodeBump", inputs={"Strength": .8, "Distance": THREAD.get(kind, .0003)})
        k.l(h, bump.inputs["Height"])
        k.l(bump.outputs[0], b.inputs["Normal"])
        # the low places between threads are darker
        base = b.inputs["Base Color"]
        src = base.links[0].from_socket if base.links else None
        deep = 1 - .75 * float(info.get("tint") or .2)
        shade = k.n("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY", inputs={0: 1.0})
        k.l(k.mix(h, (deep,) * 3 + (1,), (1.12,) * 3 + (1,)), shade.inputs[7])
        if src:
            k.l(src, shade.inputs[6])
        else:
            shade.inputs[6].default_value = base.default_value
        k.l(shade.outputs[2], base)


def paint(world, mat, b, sheet, tiles):
    """The pictures sent for it: its colour, how rough it is, and which way its threads face."""
    k = world.nodes_of(mat)
    # (a glTF counts down a picture, and the import turns that over; these pictures came as they are)
    turned = k.n("ShaderNodeMapping", inputs={"Location": (0, 1, 0), "Scale": (1, -1, 1)})
    k.l(k.n("ShaderNodeUVMap").outputs[0], turned.inputs["Vector"])
    for what, name in sheet.items():
        if name not in tiles:
            continue
        t = k.n("ShaderNodeTexImage")
        t.image = image(world, name, tiles[name], what == "colour")
        k.l(turned.outputs[0], t.inputs["Vector"])
        if what == "colour":
            k.l(t.outputs["Color"], b.inputs["Base Color"])
        elif what == "rough":
            sep = k.n("ShaderNodeSeparateColor")
            k.l(t.outputs["Color"], sep.inputs[0])
            k.l(sep.outputs[1], b.inputs["Roughness"])
        elif what == "normal":
            nm = k.n("ShaderNodeNormalMap", inputs={"Strength": 1.0})
            part, whole = k.n("ShaderNodeSeparateColor"), k.n("ShaderNodeCombineColor")
            k.l(t.outputs["Color"], part.inputs[0])
            k.l(part.outputs[0], whole.inputs[0])
            k.l(k.math("SUBTRACT", 1.0, part.outputs[1]), whole.inputs[1])
            k.l(part.outputs[2], whole.inputs[2])
            k.l(whole.outputs[0], nm.inputs["Color"])
            k.l(nm.outputs[0], b.inputs["Normal"])


def dress(world, mat, b, tiles):
    """Whether MAT is part of a made person; if so, made what it is."""
    if mat.get("sheet") is not None:
        paint(world, mat, b, dict(mat["sheet"]), tiles)
    info = mat.get("skin")
    if info is not None:
        skin(world, mat, b, dict(info), tiles)
        return True
    info = mat.get("weave")
    if info is not None:
        cloth(world, mat, b, dict(info), tiles)
        return True
    if mat.name.startswith("Eye"):
        b.inputs["Roughness"].default_value = .06
        b.inputs["IOR"].default_value = 1.376
        b.inputs["Coat Weight"].default_value = 1
        b.inputs["Coat Roughness"].default_value = .0
        return True
    if mat.name.startswith("Teeth"):
        b.inputs["Subsurface Weight"].default_value = .6
        b.inputs["Subsurface Radius"].default_value = (1, .8, .6)
        b.inputs["Subsurface Scale"].default_value = .0015
        return True
    return False
