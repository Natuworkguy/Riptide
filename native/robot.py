"""A desk robot, built natively for Cycles at full quality: the product the editor's "Desk robot" stands for.

The editor draws a light stand-in for it (product.js) and marks it in the glTF it sends; the native renderer swaps
that stand-in for this, built from real parts the way a moulded product is made: a rounded head in two shells with a
fine seam between them, black glass over its screen, a camera and sensors under the glass, light pipes along the top
edges, vents, a button and a port in its side, pinholes for its microphones, a grille under its chin, a turret it
turns on and a chamfered base with screws and rubber feet. Every edge is rounded as a real tool leaves it, the
plastic has the fine texture a mould gives it, the glass has faint smudges, and the screen is a real screen:
320 x 240 pixels you can see up close, drawn here from the face it is asked to show.

Built in millimetres under one empty scaled to metres; its own axes are Blender's (x right, y away, z up), with
its front facing -y. Turned by "pan" (degrees round, + to its left) and "tilt" (degrees, + looking up).
"""

from __future__ import annotations

import math

import numpy as np

# the head: width, height, depth, the radius of its four long edges, and of every other edge
W, H, D, R, EDGE = 54.0, 54.0, 56.0, 8.1, 1.6
FRONT, SEAM = 4.2, 0.35          # the front shell's depth, and the gap between the shells
PAN_Z, TILT_Z = 9.0, 29.0        # where the head turns round and tips, above the desk
HEAD_Z = TILT_Z + H / 2 - 5      # the middle of the head, at rest
SCREEN = (40.8, 30.6, 5.5)       # the picture: width, height, and how far above the head's middle
PIXELS = (320, 240)

DEFAULTS = {
    "shell": "#e6e6e3", "turret": "#a4a5a8", "base": "#3b3c40", "eyes": "#f5f4ef", "lights": "#ff9a55",
    "glow": 0.0, "glowAt": [], "pan": 0.0, "tilt": 0.0, "face": {}, "screenOn": 1.0,
}


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x / 12.92) if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (1.0,)


# ----- the face on its screen -----
def face(pose: dict | None = None, eyes: str = "#f5f4ef", size=PIXELS, paper: str = "#141413") -> np.ndarray:
    """Its face as a picture, H x W x 3 linear floats: two upright pills and a small mouth on near-black, drawn
    four times over and averaged so its edges are smooth, as the robot's own firmware draws them. pose takes
    eyes (open, blink, happy, closed, wide, sleepy), gaze [x, y] from -1 to 1, mouth (smile, talk, o, grin,
    listen, sleep, hmm), level 0..1 (how open while talking) and lift (pixels the face moves up)."""
    p = dict(pose or {})
    k = 4
    w, h = size[0] * k, size[1] * k
    sx, sy = size[0] / 320, size[1] / 240
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xx = (xx + .5) / k / sx
    yy = (yy + .5) / k / sy
    gx, gy = (p.get("gaze") or [0, 0])[:2]
    gx, gy = float(gx) * 10, float(gy) * 9
    cy = 104 - float(p.get("lift") or 0) + float(p.get("breathe") or 0)
    ink = np.zeros((h, w), np.float32)

    def capsule(cx, cy0, r, length, squash=1.0):
        # a pill standing up, its round ends r wide and length apart, the whole squashed top to bottom to blink
        dy = np.clip(np.abs((yy - cy0) / max(squash, .02)) - length / 2, 0, None)
        return ((xx - cx) ** 2 + dy ** 2 <= r * r).astype(np.float32)

    def arc(cx, cy0, rad, a0, a1, width):
        a = np.arctan2(yy - cy0, xx - cx) % (2 * math.pi)
        lo, hi = a0 % (2 * math.pi), a1 % (2 * math.pi)
        inside = (a >= lo) & (a <= hi) if lo <= hi else (a >= lo) | (a <= hi)
        d = np.abs(np.sqrt((xx - cx) ** 2 + (yy - cy0) ** 2) - rad)
        ends = []
        for e in (a0, a1):
            ex, ey = cx + rad * math.cos(e), cy0 + rad * math.sin(e)
            ends.append(np.sqrt((xx - ex) ** 2 + (yy - ey) ** 2))
        d = np.where(inside, d, np.minimum(*ends))
        return (d <= width / 2).astype(np.float32)

    def ellipse(cx, cy0, rx, ry):
        return (((xx - cx) / rx) ** 2 + ((yy - cy0) / ry) ** 2 <= 1).astype(np.float32)

    kind = p.get("eyes") or "open"
    for side in (-1, 1):
        x, y = 160 + side * 42, cy + 8
        ex, ey = x + gx * 1.6, y + gy * 1.3
        if kind == "closed":
            ink = np.maximum(ink, arc(x, y - 2, 11, .22 * math.pi, .78 * math.pi, 5))
        elif kind == "happy" or (kind == "wink" and side > 0):
            ink = np.maximum(ink, arc(x, y + 10, 12, 1.22 * math.pi, 1.78 * math.pi, 5))
        else:
            squash = {"blink": .12, "sleepy": .45}.get(kind, float(p.get("squash") or 1))
            s = 1.08 if kind == "wide" else 1.0
            ink = np.maximum(ink, capsule(ex, ey + (10 if kind == "sleepy" else 0), 14 * s, 32 * s, squash))
    mx, my = 160, cy + 50
    m = p.get("mouth") or "smile"
    if m == "talk":
        ink = np.maximum(ink, ellipse(mx, my, 11, 3 + float(p.get("level") or 0) * 15))
    elif m in ("o", "listen"):
        r = 6 + float(p.get("level") or 0) * 5 if m == "listen" else 7
        ink = np.maximum(ink, ellipse(mx, my, r, r if m == "listen" else 8))
    elif m == "grin":
        ink = np.maximum(ink, arc(mx, my - 9, 13, .2 * math.pi, .8 * math.pi, 5))
    elif m == "hmm":
        ink = np.maximum(ink, ((np.abs(yy - my) <= 2.5) & (np.abs(xx - mx) <= 7)).astype(np.float32))
    elif m == "sleep":
        ink = np.maximum(ink, arc(mx, my - 2, 6, .2 * math.pi, .8 * math.pi, 5))
    elif m != "none":
        ink = np.maximum(ink, arc(mx, my - 7, 9, .25 * math.pi, .75 * math.pi, 5))
    ink = ink.reshape(size[1], k, size[0], k).mean((1, 3))
    bg = np.array(srgb(paper or "#141413")[:3], np.float32)
    fg = np.array(srgb(eyes)[:3], np.float32)
    return bg[None, None] * (1 - ink[..., None]) + fg[None, None] * ink[..., None]


class Robot:
    """The robot in a Blender scene: build() once, then pose() each frame (turning, its face, its lights)."""

    def __init__(self, bpy, collection, name="robot"):
        self.bpy = bpy
        self.col = collection
        self.name = name
        self.objects = []
        self.mats = {}
        self.leds = []
        self.pipes = []
        self.p = dict(DEFAULTS)
        self.face_key = None

    # ----- small things -----
    def ob(self, name, me, mat=None, parent=None, loc=(0, 0, 0)):
        bpy = self.bpy
        o = bpy.data.objects.new(f"{self.name}-{name}", me)
        self.col.objects.link(o)
        if mat is not None:
            me.materials.append(mat)
        o.parent = parent
        o.location = loc
        self.objects.append(o)
        return o

    def empty(self, name, parent=None, loc=(0, 0, 0)):
        o = self.bpy.data.objects.new(f"{self.name}-{name}", None)
        self.col.objects.link(o)
        o.parent, o.location = parent, loc
        o.hide_render = False
        self.objects.append(o)
        return o

    def mesh(self, name, verts, faces):
        me = self.bpy.data.meshes.new(f"{self.name}-{name}")
        me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(f) for f in faces])
        if faces:
            # every face turned outwards, whichever way round its corners were given
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(me)
            bm.free()
        me.update()
        for poly in me.polygons:
            poly.use_smooth = True
        return me

    def box(self, name, sx, sy, sz):
        x, y, z = sx / 2, sy / 2, sz / 2
        v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
        f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        return self.mesh(name, v, f)

    def cylinder(self, name, r_bottom, r_top, height, n=64, z0=None):
        z0 = -height / 2 if z0 is None else z0
        v, f = [], []
        for i in range(n):
            a = 2 * math.pi * i / n
            v.append((r_bottom * math.cos(a), r_bottom * math.sin(a), z0))
            v.append((r_top * math.cos(a), r_top * math.sin(a), z0 + height))
        for i in range(n):
            j = (i + 1) % n
            f.append((2 * i, 2 * j, 2 * j + 1, 2 * i + 1))
        f.append(tuple(2 * i for i in reversed(range(n))))
        f.append(tuple(2 * i + 1 for i in range(n)))
        return self.mesh(name, v, f)

    def prism(self, name, pts, z0, z1):
        n = len(pts)
        v = [(x, y, z0) for x, y in pts] + [(x, y, z1) for x, y in pts]
        f = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
        for i in range(n):
            j = (i + 1) % n
            f.append((i, j, n + j, n + i))
        return self.mesh(name, v, f)

    def round_off(self, o, width, segments=4, angle=40, weight_first=None, harden=True):
        """Every edge sharper than ANGLE rounded to WIDTH, as a mould leaves it; with weight_first, the edges
        given a bevel weight are rounded to that first (the head's long edges), and the rest after."""
        if weight_first:
            m = o.modifiers.new("long edges", "BEVEL")
            m.limit_method = "WEIGHT"
            m.width, m.segments = weight_first, 12
            m.profile = .5
        m = o.modifiers.new("edges", "BEVEL")
        m.limit_method = "ANGLE"
        m.angle_limit = math.radians(angle)
        m.width, m.segments = width, segments
        m.profile = .5
        m.harden_normals = harden
        return m

    def weigh(self, me, which):
        att = me.attributes.get("bevel_weight_edge") or me.attributes.new("bevel_weight_edge", "FLOAT", "EDGE")
        for e in me.edges:
            a, b = me.vertices[e.vertices[0]].co, me.vertices[e.vertices[1]].co
            if which(a, b):
                att.data[e.index].value = 1.0

    def cut(self, o, cutter, solver="EXACT"):
        cutter.hide_render = True
        cutter.display_type = "WIRE"
        m = o.modifiers.new(f"cut {cutter.name}", "BOOLEAN")
        m.operation, m.object, m.solver = "DIFFERENCE", cutter, solver
        # a hole leaves long thin faces on a flat side: shade by the big faces, so the flat stays flat
        old = o.modifiers.get("shade")
        if old:
            o.modifiers.remove(old)
        wn = o.modifiers.new("shade", "WEIGHTED_NORMAL")
        wn.mode, wn.weight, wn.keep_sharp = "FACE_AREA", 50, True
        return m

    def joined(self, name, parts):
        """Several cylinders or boxes as one mesh: (mesh, location) pairs, for one cutter."""
        verts, faces = [], []
        for me, loc in parts:
            off = len(verts)
            verts += [(v.co.x + loc[0], v.co.y + loc[1], v.co.z + loc[2]) for v in me.vertices]
            faces += [tuple(i + off for i in p.vertices) for p in me.polygons]
            self.bpy.data.meshes.remove(me)
        return self.mesh(name, verts, faces)

    # ----- materials -----
    def materials(self):
        bpy = self.bpy
        from .world import Nodes

        def principled(name, colour, rough, **more):
            m = bpy.data.materials.new(f"{self.name}-{name}")
            k = Nodes(m.node_tree)
            out = k.n("ShaderNodeOutputMaterial")
            b = k.n("ShaderNodeBsdfPrincipled", inputs={"Base Color": srgb(colour) if isinstance(colour, str) else colour, "Roughness": rough, **more})
            k.l(b.outputs[0], out.inputs[0])
            return m, k, b, out

        def grain(k, b, scale, bump, rough_lo, rough_hi, seed=0.0):
            # a mould's fine texture: a bump you see only where light skims it, and roughness that wanders
            tc = k.n("ShaderNodeTexCoord").outputs["Object"]
            n1 = k.n("ShaderNodeTexNoise", inputs={"Scale": scale, "Detail": 6.0, "Roughness": .6, "W": seed}, noise_dimensions="4D")
            k.l(tc, n1.inputs["Vector"])
            n2 = k.n("ShaderNodeTexNoise", inputs={"Scale": scale * .04, "Detail": 3.0, "W": seed + 3}, noise_dimensions="4D")
            k.l(tc, n2.inputs["Vector"])
            bp = k.n("ShaderNodeBump", inputs={"Strength": bump, "Distance": .02})
            k.l(n1.outputs["Fac"], bp.inputs["Height"])
            k.l(bp.outputs[0], b.inputs["Normal"])
            k.l(k.ramp(n2.outputs["Fac"], .3, .7, smooth=False), (mr := k.n("ShaderNodeMapRange", inputs={"To Min": rough_lo, "To Max": rough_hi})).inputs["Value"])
            k.l(mr.outputs["Result"], b.inputs["Roughness"])

        p = self.p
        # moulded polycarbonate: a soft sheen, a little light carried under the surface at its edges
        m, k, b, _ = principled("shell", p["shell"], .38, **{"Subsurface Weight": .08, "Subsurface Radius": (1.0, .9, .8),
                                                            "Subsurface Scale": .6, "Specular IOR Level": .45, "Coat Weight": .06, "Coat Roughness": .3})
        grain(k, b, 2.2, .06, .33, .42, 1.0)
        self.mats["shell"] = m
        self.shell_bsdf = b
        m, k, b, _ = principled("turret", p["turret"], .5, **{"Specular IOR Level": .45})
        grain(k, b, 1.6, .08, .46, .56, 2.0)
        self.mats["turret"] = m
        self.turret_bsdf = b
        # the base: dark, bead-blasted, the light falling off it softly
        m, k, b, _ = principled("base", p["base"], .7, **{"Specular IOR Level": .4})
        grain(k, b, 3.5, .14, .64, .76, 3.0)
        self.mats["base"] = m
        self.base_bsdf = b
        self.mats["dark"], _, _, _ = principled("dark", "#0e0e0f", .55)
        self.mats["hole"], _, _, _ = principled("hole", "#050505", .9)
        self.mats["rubber"], _, _, _ = principled("rubber", "#101010", .92)
        m, k, b, _ = principled("steel", "#c9ccd0", .32, **{"Metallic": 1.0, "Anisotropic": .4})
        self.mats["steel"] = m
        self.mats["button"], _, _, _ = principled("button", "#d4d5d6", .45)
        m, k, b, _ = principled("copper", "#c48a5a", .28, **{"Metallic": 1.0})
        self.mats["copper"] = m
        self.mats["lens"], _, _, _ = principled("lens", "#0d141a", .04, **{"Coat Weight": 1.0, "Coat Roughness": .02, "IOR": 1.6})
        self.mats["ir"], _, _, _ = principled("ir", "#28353b", .25, **{"Coat Weight": .8})

        # the cover glass: clear, almost no roughness but faint smudges and a fingerprint's ghost. Drawn as a thin
        # sheet (light goes straight through, it reflects as glass does by the angle), not as a solid that would
        # carry light in from its lit edges and grey the black under it
        m = bpy.data.materials.new(f"{self.name}-glass")
        k = Nodes(m.node_tree)
        out = k.n("ShaderNodeOutputMaterial")
        tc = k.n("ShaderNodeTexCoord").outputs["Object"]
        smudge = k.n("ShaderNodeTexNoise", inputs={"Scale": .09, "Detail": 4.0, "Roughness": .7})
        k.l(tc, smudge.inputs["Vector"])
        streak = k.n("ShaderNodeTexWave", inputs={"Scale": .35, "Distortion": 6.0, "Detail": 3.0}, wave_type="RINGS")
        k.l(tc, streak.inputs["Vector"])
        r = k.math("MULTIPLY", k.ramp(smudge.outputs["Fac"], .58, .78), .05)
        r = k.math("ADD", r, k.math("MULTIPLY", k.math("MULTIPLY", streak.outputs["Fac"], k.ramp(smudge.outputs["Fac"], .64, .7)), .03))
        gloss = k.n("ShaderNodeBsdfGlossy", inputs={"Color": (1, 1, 1, 1)}, distribution="GGX")
        k.l(r, gloss.inputs["Roughness"])
        clear = k.n("ShaderNodeBsdfTransparent", inputs={"Color": (1, 1, 1, 1)})
        fres = k.n("ShaderNodeFresnel", inputs={"IOR": 1.52})
        mix = k.n("ShaderNodeMixShader")
        k.l(fres.outputs[0], mix.inputs[0])
        k.l(clear.outputs[0], mix.inputs[1])
        k.l(gloss.outputs[0], mix.inputs[2])
        k.l(mix.outputs[0], out.inputs[0])
        self.mats["glass"] = m
        # the black under the glass round the screen: printed ink
        self.mats["ink"], _, _, _ = principled("ink", "#020203", .2)

        # the screen: its picture lit from behind, each pixel a little square with a dark line round it
        img = bpy.data.images.get(f"{self.name}-face") or bpy.data.images.new(f"{self.name}-face", *PIXELS, float_buffer=True)
        try:
            img.colorspace_settings.name = "Linear Rec.709"   # the picture is worked out in linear light already
        except TypeError:
            pass
        self.face_img = img
        m = bpy.data.materials.new(f"{self.name}-screen")
        k = Nodes(m.node_tree)
        out = k.n("ShaderNodeOutputMaterial")
        uv = k.n("ShaderNodeTexCoord").outputs["UV"]
        tex = k.n("ShaderNodeTexImage", interpolation="Closest", extension="EXTEND")
        tex.image = img
        k.l(uv, tex.inputs["Vector"])
        sep = k.n("ShaderNodeSeparateXYZ")
        k.l(uv, sep.inputs[0])

        def grid(axis, n):
            f = k.math("FRACT", k.math("MULTIPLY", sep.outputs[axis], n))
            return k.math("MULTIPLY", k.ramp(f, .0, .09, smooth=True), k.ramp(f, 1.0, .91, smooth=True))
        cell = k.math("MULTIPLY", grid("X", PIXELS[0]), grid("Y", PIXELS[1]))
        cell = k.math("ADD", k.math("MULTIPLY", cell, .85), .15)
        lit = k.n("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY", inputs={0: 1.0})
        k.l(tex.outputs["Color"], lit.inputs[6])
        k.l(cell, lit.inputs[7])
        em = k.n("ShaderNodeEmission", inputs={"Strength": 4.0})
        k.l(lit.outputs[2], em.inputs["Color"])
        self.screen_em = em
        # behind the light, the panel itself: very dark, a little glossy
        base = k.n("ShaderNodeBsdfPrincipled", inputs={"Base Color": (.004, .004, .005, 1), "Roughness": .2})
        add = k.n("ShaderNodeAddShader")
        k.l(base.outputs[0], add.inputs[0])
        k.l(em.outputs[0], add.inputs[1])
        k.l(add.outputs[0], out.inputs[0])
        self.mats["screen"] = m

        # light pipes: frosted acrylic, milky, glowing over each of its six lights (the object's led0..led5, the
        # colour its object colour), the light spreading along the pipe from each
        m = bpy.data.materials.new(f"{self.name}-pipe")
        k = Nodes(m.node_tree)
        out = k.n("ShaderNodeOutputMaterial")
        b = k.n("ShaderNodeBsdfPrincipled", inputs={"Base Color": srgb("#f3f2ee"), "Roughness": .38, "Subsurface Weight": 1.0,
                                                    "Subsurface Radius": (3.0, 2.4, 2.0), "Subsurface Scale": 1.0, "Coat Weight": .6, "Coat Roughness": .15})
        info = k.n("ShaderNodeObjectInfo")
        pos = k.n("ShaderNodeTexCoord").outputs["Object"]
        sep = k.n("ShaderNodeSeparateXYZ")
        k.l(pos, sep.inputs[0])
        total = None
        span = (D - 8) / 6
        for i in range(6):
            y = -D / 2 + 4 + span * (i + .5)
            d = k.math("DIVIDE", k.math("SUBTRACT", sep.outputs["Y"], y), span * .55)
            spot = k.math("EXPONENT", k.math("MULTIPLY", k.math("MULTIPLY", d, d), -1.0))
            lvl = k.n("ShaderNodeAttribute", attribute_type="OBJECT", attribute_name=f"led{i}").outputs["Fac"]
            term = k.math("MULTIPLY", spot, lvl)
            total = term if total is None else k.math("ADD", total, term)
        k.l(info.outputs["Color"], b.inputs["Emission Color"])
        k.l(k.math("MULTIPLY", total, 14.0), b.inputs["Emission Strength"])
        k.l(b.outputs[0], out.inputs[0])
        self.mats["pipe"] = m

    # ----- building it -----
    def build(self, params=None):
        self.p.update(params or {})
        self.materials()
        mat = self.mats
        root = self.empty("root")
        root.scale = (.001, .001, .001)
        self.root = root

        # --- the base: two dark halves, chamfered, split down the middle ---
        base = self.empty("base", root)
        a, b, c = 36.0, 27.0, 9.0
        for side in (-1, 1):
            x0, x1 = side * .9, side * a
            pts = [(x0, -b), (x1 - side * c, -b), (x1, -b + c), (x1, b - c), (x1 - side * c, b), (x0, b)]
            if side < 0:
                pts = list(reversed(pts))
            half = self.ob(f"base-{side}", self.prism(f"base-{side}", pts, 1.0, 9.0), mat["base"], base)
            self.round_off(half, 1.0, 4, 30)
            holes, heads = [], []
            for y in (-17, 17):
                holes.append((self.cylinder("h", 2.75, 2.75, 3.0, 40), (side * 29, y, 9.0)))
                # a screw: a head a little below the top, a cross in it
                s = self.ob(f"screw-{side}-{y}", self.cylinder("screw", 2.15, 2.05, 1.0, 40, 0), mat["steel"], base, (side * 29, y, 7.95))
                self.round_off(s, .25, 3, 30)
                cross = self.joined("cross", [(self.box("c", 2.4, .55, 1.6), (0, 0, 1.0)), (self.box("c", .55, 2.4, 1.6), (0, 0, 1.0))])
                cr = self.ob(f"cross-{side}-{y}", cross, None, s)
                self.cut(s, cr)
                self.ob(f"foot-{side}-{y}", self.cylinder("foot", 3.4, 3.2, 1.0, 40, 0), mat["rubber"], base, (side * 29, y, 0.0))
            cutter = self.ob(f"base-holes-{side}", self.joined("holes", holes), None, base)
            self.cut(half, cutter)
            # the dark floor of each counterbore
            for y in (-17, 17):
                self.ob(f"bore-{side}-{y}", self.cylinder("bore", 2.75, 2.75, .3, 40, 0), mat["hole"], base, (side * 29, y, 7.6))

        # --- what turns on it: a wide grey disc and the turret ---
        pan = self.empty("pan", root, (0, 0, PAN_Z))
        self.pan = pan
        disc = self.ob("disc", self.cylinder("disc", 23, 22, 3, 96, 0), mat["turret"], pan)
        self.round_off(disc, .8, 4, 30)
        tur = self.ob("turret", self.cylinder("turret", 17.5, 16.5, 11, 96, 3.0), mat["turret"], pan)
        self.round_off(tur, 1.2, 5, 30)
        ring = self.ob("turret-seam", self.cylinder("seam", 17.4, 17.4, .5, 96, 0), None, pan, (0, 0, 7.15))
        self.cut(tur, ring)
        self.ob("turret-gap", self.cylinder("gap", 15.2, 15.2, 1.4, 64, 0), mat["hole"], pan, (0, 0, 13.6))

        # --- the head, tipping about its axle low inside it ---
        tilt = self.empty("tilt", pan, (0, 0, TILT_Z - PAN_Z))
        self.tilt = tilt
        head = self.empty("head", tilt, (0, 0, HEAD_Z - TILT_Z))
        self.head = head
        long_edge = lambda u, v: abs(u.x) > W / 2 - .01 and abs(v.x) > W / 2 - .01 and abs(u.z) > H / 2 - .01 and abs(v.z) > H / 2 - .01
        # the back shell, from the back to the seam
        back_d = D - FRONT - SEAM
        me = self.box("shell", W, back_d, H)
        self.weigh(me, long_edge)
        shell = self.ob("shell", me, mat["shell"], head, (0, D / 2 - back_d / 2, 0))
        self.round_off(shell, EDGE, 5, 30, weight_first=R)
        # the front shell (the frame round the glass)
        me = self.box("frame", W, FRONT, H)
        self.weigh(me, long_edge)
        frame = self.ob("frame", me, mat["shell"], head, (0, -D / 2 + FRONT / 2, 0))
        self.round_off(frame, EDGE * .7, 5, 30, weight_first=R)
        # the dark inside, seen through the seam
        me = self.box("seam", W - 1.4, SEAM + 1.0, H - 1.4)
        self.weigh(me, long_edge)
        sm = self.ob("seam", me, mat["hole"], head, (0, -D / 2 + FRONT + SEAM / 2, 0))
        self.round_off(sm, .3, 2, 30, weight_first=R - .8)
        # the glass and what is under it
        # the glass stands a little proud of the frame; the screen and the black print sit just behind it
        gw, gh, gt = W - 3.6, H - 3.6, .85
        me = self.box("glass", gw, gt, gh)
        self.weigh(me, lambda u, v: abs(u.x) > gw / 2 - .01 and abs(v.x) > gw / 2 - .01 and abs(u.z) > gh / 2 - .01 and abs(v.z) > gh / 2 - .01)
        glass = self.ob("glass", me, mat["glass"], head, (0, -D / 2 - .05 - gt / 2 + .6, 0))
        self.round_off(glass, .3, 3, 30, weight_first=R - 1.8)
        glass_back = -D / 2 - .05 + .6
        # its pocket in the frame: the glass sits in it, a lip of the frame round it
        me = self.box("pocket", gw + .2, 2.0, gh + .2)
        self.weigh(me, lambda u, v: abs(u.x) > (gw + .2) / 2 - .01 and abs(v.x) > (gw + .2) / 2 - .01 and abs(u.z) > (gh + .2) / 2 - .01 and abs(v.z) > (gh + .2) / 2 - .01)
        pk = self.ob("pocket", me, None, frame, (0, -FRONT / 2 - 1.0 + .6, 0))
        self.round_off(pk, .01, 1, 30, weight_first=R - 1.7)
        self.cut(frame, pk)
        me = self.box("ink", gw - .3, .02, gh - .3)
        self.weigh(me, lambda u, v: abs(u.x) > (gw - .3) / 2 - .01 and abs(v.x) > (gw - .3) / 2 - .01 and abs(u.z) > (gh - .3) / 2 - .01 and abs(v.z) > (gh - .3) / 2 - .01)
        ink = self.ob("ink", me, mat["ink"], head, (0, glass_back + .03, 0))
        self.round_off(ink, .05, 1, 30, weight_first=R - 2.0)
        sw, sh, sz = SCREEN
        me = self.mesh("screen", [(-sw / 2, 0, -sh / 2), (sw / 2, 0, -sh / 2), (sw / 2, 0, sh / 2), (-sw / 2, 0, sh / 2)], [(0, 1, 2, 3)])
        uvl = me.uv_layers.new(name="UVMap")
        for li, uv in zip(range(4), [(0, 0), (1, 0), (1, 1), (0, 1)]):
            uvl.data[li].uv = uv
        self.ob("screen", me, mat["screen"], head, (0, glass_back + .01, sz))
        # the sensors along the foot of the glass: the camera, two pinholes, the infrared pair
        sy, front = -15.5, glass_back + .012
        lens_ring = self.ob("camera-ring", self.cylinder("ring", 2.5, 2.5, .01, 48, 0), mat["copper"], head, (-3, front, sy))
        lens_ring.rotation_euler = (math.pi / 2, 0, 0)
        lens = self.ob("camera-lens", self.cylinder("lens", 1.75, 1.75, .01, 48, 0), mat["lens"], head, (-3, front - .002, sy))
        lens.rotation_euler = (math.pi / 2, 0, 0)
        for x in (-17, 17):
            d = self.ob(f"pin-{x}", self.cylinder("pin", .55, .55, .01, 20, 0), mat["hole"], head, (x, front - .002, sy))
            d.rotation_euler = (math.pi / 2, 0, 0)
        for x in (5.5, 8.5):
            d = self.ob(f"ir-{x}", self.cylinder("ir", .6, .6, .01, 20, 0), mat["ir"], head, (x, front - .002, sy))
            d.rotation_euler = (math.pi / 2, 0, 0)

        # the holes in the shell: vents and a port in its side, the microphones on top, a grille under its chin
        side_x = -W / 2
        verts, faces = [], []
        for i, yy in enumerate((4.0, 10.5, 17.0, 23.5)):
            m = self.cylinder("v", 1.0, 1.0, 8, 40)
            off = len(verts)
            for v in m.vertices:
                # a stadium slot through the side wall: round ends, 5 tall and 3.9 deep
                verts.append((side_x + v.co.z, yy + v.co.x * 1.95, 15 + v.co.y * 2.6))
            faces += [tuple(j + off for j in p.vertices) for p in m.polygons]
            self.bpy.data.meshes.remove(m)
        vc = self.ob("vent-cut", self.mesh("vent-cut", verts, faces), None, head)
        self.cut(shell, vc)
        # the dark inside behind the vents
        self.ob("vent-dark", self.box("vd", 1.0, 26, 9), mat["hole"], head, (side_x + 2.6, 13.75, 15))
        mics = self.joined("mics", [(self.cylinder("m", .45, .45, 4, 20), (x, -D / 2 + 7, H / 2)) for x in (-9, 9)])
        self.cut(shell, self.ob("mic-cut", mics, None, head))
        grille = [(self.cylinder("g", .5, .5, 4, 16), (-6 + i * 3, -D / 2 + 9 + j * 3, -H / 2)) for i in range(5) for j in range(3)]
        self.cut(shell, self.ob("grille-cut", self.joined("grille", grille), None, head))
        self.ob("grille-dark", self.box("gd", 16, 9, .6), mat["hole"], head, (0, -D / 2 + 12, -H / 2 + 1.6))
        # the cutters were placed in the head's frame, the shell sits off-centre in it: move them into the shell's
        for o in self.objects:
            if o.name.endswith(("vent-cut", "mic-cut", "grille-cut")):
                o.parent = shell
                o.location = (0, -(D / 2 - back_d / 2), 0)
        # the button and the port, on its side near the front
        btn = self.ob("button", self.box("button", .9, 4.6, 4.6), mat["button"], head, (side_x - .25, -D / 2 + 5 + FRONT, 15))
        self.round_off(btn, .35, 3, 30)
        usb = self.ob("usb", self.box("usb", 2.0, 3.3, 9.0), mat["dark"], shell, (side_x, -(D / 2 - back_d / 2) - D / 2 + 9.5, 2))
        self.round_off(usb, .2, 2, 30)
        usb_cut = self.box("usbc", 4.0, 3.5, 9.2)
        uc = self.ob("usb-cut", usb_cut, None, shell, (side_x, -(D / 2 - back_d / 2) - D / 2 + 9.5, 2))
        self.round_off(uc, 1.6, 6, 30)
        self.cut(shell, uc)
        self.ob("usb-tongue", self.box("tongue", 1.0, .7, 6.6), mat["dark"], shell, (side_x + .6, -(D / 2 - back_d / 2) - D / 2 + 9.5, 2))

        # --- the lights: a frosted pipe over each top edge, six lights under each, front to back ---
        outer = R + .3
        y_front, y_back = -D / 2 + 4, D / 2 - 4
        self.led_y = [y_front + (y_back - y_front) * (i + .5) / 6 for i in range(6)]
        self.pipes = []
        for side in (-1, 1):
            cx, cz = side * (W / 2 - R), H / 2 - R
            a0, a1 = (math.radians(98), math.radians(172)) if side < 0 else (math.radians(8), math.radians(82))
            n, m = 20, 24
            verts, faces = [], []
            for i in range(n + 1):
                a = a0 + (a1 - a0) * i / n
                for rr in (R - .5, outer):
                    for j in range(m + 1):
                        yy = y_front + (y_back - y_front) * j / m
                        verts.append((cx + rr * math.cos(a), yy, cz + rr * math.sin(a)))
            idx = lambda i, ri, j: (i * 2 + ri) * (m + 1) + j
            for i in range(n):
                for j in range(m):
                    faces.append((idx(i, 1, j), idx(i + 1, 1, j), idx(i + 1, 1, j + 1), idx(i, 1, j + 1)))
                    faces.append((idx(i, 0, j + 1), idx(i + 1, 0, j + 1), idx(i + 1, 0, j), idx(i, 0, j)))
            for j in range(m):
                for i, flip in ((0, True), (n, False)):
                    q = (idx(i, 0, j), idx(i, 1, j), idx(i, 1, j + 1), idx(i, 0, j + 1))
                    faces.append(tuple(reversed(q)) if flip else q)
            for i in range(n):
                for j, flip in ((0, False), (m, True)):
                    q = (idx(i, 0, j), idx(i + 1, 0, j), idx(i + 1, 1, j), idx(i, 1, j))
                    faces.append(tuple(reversed(q)) if flip else q)
            pipe = self.ob(f"pipe-{side}", self.mesh("pipe", verts, faces), mat["pipe"], head)
            self.round_off(pipe, .25, 3, 50, harden=False)
            for i in range(6):
                pipe[f"led{i}"] = 0.0
            pipe.color = (0, 0, 0, 1)
            self.pipes.append(pipe)
        # the firmware's order: the left row (its +x side) front to back, then the right row back to front
        self.leds = [(self.pipes[1], i) for i in range(6)] + [(self.pipes[0], 5 - i) for i in range(6)]
        for o in self.objects:
            if o.type == "MESH" and o.data.materials:
                o.visible_shadow = True
        self.pose(self.p)
        return root

    # ----- each frame -----
    def pose(self, params):
        self.p.update(params or {})
        p = self.p
        self.pan.rotation_euler = (0, 0, math.radians(float(p.get("pan") or 0)))
        self.tilt.rotation_euler = (-math.radians(float(p.get("tilt") or 0)), 0, 0)
        key = repr((p.get("face"), p.get("eyes"), p.get("paper"), p.get("screen") is not None and id(p.get("screen"))))
        if key != self.face_key:
            self.face_key = key
            pic = p.get("screen")
            if isinstance(pic, np.ndarray):
                rgb = pic
            else:
                rgb = face(p.get("face") or {}, p.get("eyes") or DEFAULTS["eyes"], paper=p.get("paper") or "#141413")
            hh, ww = rgb.shape[:2]
            if (ww, hh) != tuple(self.face_img.size):
                self.face_img.scale(ww, hh)
            px = np.ones((hh, ww, 4), np.float32)
            px[..., :3] = rgb[::-1]
            self.face_img.pixels.foreach_set(px.ravel())
            self.face_img.update()
            self.face_img.update_tag()
        self.screen_em.inputs["Strength"].default_value = 4.0 * float(p.get("screenOn") if p.get("screenOn") is not None else 1)
        col = srgb(p.get("lights") or DEFAULTS["lights"])
        glow = float(p.get("glow") or 0)
        each = p.get("glowAt") or []
        for pipe in self.pipes:
            pipe.color = col
        for i, (pipe, j) in enumerate(self.leds):
            pipe[f"led{j}"] = max(0.0, float(each[i]) if i < len(each) else glow)
        for key_, bsdf in (("shell", self.shell_bsdf), ("turret", self.turret_bsdf), ("base", self.base_bsdf)):
            if p.get(key_):
                bsdf.inputs["Base Color"].default_value = srgb(p[key_])
