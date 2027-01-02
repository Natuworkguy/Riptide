"""A Riptide 3D world, built and filmed by Cycles, Blender's path tracer, run as a Python module.

Nothing here draws in a browser. The editor says what the frame is (the world's settings, where the camera is and
what it sees, the sun, and the props and 3D layers as a glTF); this builds the world natively at full quality and
path traces it: real light bouncing, soft sky light, the sun's shadows, glossy reflections, and air that thickens
with distance. It runs on the graphics chip where there is one Cycles can use (Metal on Apple Silicon, CUDA,
OptiX, HIP or oneAPI) and on the processor otherwise. Memory is kept low enough for a 16 GB laptop: a forest is
a few trees placed many times (instances, not copies), materials are worked out in the shader rather than read
from large images, and the land is cached on disk once it has been worn down by water.

Riptide's axes are x right, y up, z towards the camera; Blender's are x right, y away, z up: (x, y, z) here is
(x, -z, y) there.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import time
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from . import flora, terrain, resources

CACHE = Path(os.environ.get("RIPTIDE_NATIVE_CACHE") or Path.home() / ".riptide" / "native-cache")
LAND_REACH = 10.0   # metres the camera may move before the land round it is laid out again
QUALITY = {  # light samples (the denoiser cleans up after them) and bounces
    "draft": {"samples": 8, "bounces": 3},     # the editor's quick look, while things change
    "good": {"samples": 32, "bounces": 4},     # the editor's picture once they stop
    "final": {"samples": 64, "bounces": 6},    # an export, unless the world asks for more
}


def to_b(p):
    """Riptide (x, y up, z towards camera) to Blender (x, y away, z up)."""
    return (float(p[0]), -float(p[2]), float(p[1]))


def srgb(hex_or_rgb):
    if isinstance(hex_or_rgb, str):
        h = hex_or_rgb.lstrip("#")
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    else:
        c = list(hex_or_rgb)
    return tuple(((x / 12.92) if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (1.0,)


class Nodes:
    """Builds a node tree tersely: n('ShaderNodeMath', operation='MULTIPLY', inputs={...}) and l(a, b)."""

    def __init__(self, tree, keep=False):
        self.t = tree
        for x in [] if keep else list(tree.nodes):
            tree.nodes.remove(x)

    def n(self, kind, inputs=None, **props):
        node = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(node, k, v)
        for k, v in (inputs or {}).items():
            sock = node.inputs[k]
            if hasattr(v, "is_output"):
                self.t.links.new(v, sock)
            else:
                sock.default_value = v
        return node

    def l(self, a, b):
        self.t.links.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        node = self.n("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if hasattr(v, "is_output"):
                self.l(v, node.inputs[i])
            else:
                node.inputs[i].default_value = v
        return node.outputs[0]

    def ramp(self, x, a, b, smooth=True):
        """0 below A, 1 above B (or the other way when A > B), smoothly."""
        m = self.n("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP" if smooth else "LINEAR", clamp=True)
        self.l(x, m.inputs["Value"]) if hasattr(x, "is_output") else None
        if a > b:
            m.inputs["From Min"].default_value, m.inputs["From Max"].default_value = b, a
            m.inputs["To Min"].default_value, m.inputs["To Max"].default_value = 1, 0
        else:
            m.inputs["From Min"].default_value, m.inputs["From Max"].default_value = a, b
        return m.outputs["Result"]

    def mix(self, fac, a, b):
        m = self.n("ShaderNodeMix", data_type="RGBA", blend_type="MIX", clamp_factor=True)
        for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
            if hasattr(v, "is_output"):
                self.l(v, sock)
            else:
                sock.default_value = v
        return m.outputs[2]

    def noise(self, vec, scale, detail=4.0, rough=.55, which="Fac"):
        nn = self.n("ShaderNodeTexNoise", inputs={"Scale": scale, "Detail": detail, "Roughness": rough})
        self.l(vec, nn.inputs["Vector"])
        return nn.outputs[which]


class World:
    """One Blender scene, kept between frames: what is slow to build (the land, the forest) is built again only
    when what it is made from changes."""

    def __init__(self):
        import bpy
        self.bpy = bpy
        self.keys = {}
        self.props = []
        self.grass_at = None
        self.grass_look = None
        self.grass_lod = None
        self._mountain_scatters={}
        self._mountain_sources={}
        self._grass_wind_state=None
        self._mountain_materials=set()
        self._mountain_images=set()
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        self.sc = sc
        sc.render.engine = "CYCLES"
        self.device = self._device()
        sc.cycles.device = "GPU" if self.device != "CPU" else "CPU"
        sc.cycles.use_denoising = True
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
        if hasattr(sc.cycles, "denoising_use_gpu"):
            sc.cycles.denoising_use_gpu = self.device != "CPU"    # Metal on a Mac: much faster than the processor
        if hasattr(sc.cycles, "auto_scrambling_distance"):
            sc.cycles.auto_scrambling_distance = self.device != "CPU"
        sc.cycles.use_adaptive_sampling = True
        sc.cycles.adaptive_threshold = .02
        sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
        sc.cycles.blur_glossy = 1.0
        sc.cycles.use_light_tree = True
        sc.render.use_persistent_data = True     # keeps the built scene on the chip from one frame to the next
        sc.render.film_transparent = False
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
        vl = sc.view_layers[0]
        # Depth and position are only needed for the screen-space haze/fog
        # composite, not for the path tracer's real participating media.
        vl.use_pass_z = False
        vl.use_pass_position = False
        self.col = bpy.data.collections.new("riptide")
        sc.collection.children.link(self.col)
        self.lib = bpy.data.collections.new("library")    # what instances are made from, not drawn itself
        sc.collection.children.link(self.lib)
        sc.view_layers[0].layer_collection.children["library"].exclude = True
        cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
        sc.collection.objects.link(cam)
        sc.camera = cam
        self.cam = cam
        self.legacy_sensor_height = cam.data.sensor_height
        w = bpy.data.worlds.new("sky")
        sc.world = w
        self.world = w

    def _device(self):
        """Prefer native ray-tracing hardware; one failing probe is not CPU fallback."""
        import sys
        try:
            prefs = self.bpy.context.preferences.addons["cycles"].preferences
        except Exception:
            return "CPU"
        order = ("METAL",) if sys.platform == "darwin" else ("OPTIX", "CUDA", "HIP", "ONEAPI")
        for kind in order:
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                gpus = [d for d in prefs.devices if d.type == kind]
                if not gpus:
                    continue
                for d in prefs.devices:
                    d.use = d.type == kind
                return kind
            except Exception:  # a missing/incompatible driver must not skip other backends
                continue
        return "CPU"

    # ----- what is built once -----
    def changed(self, name, key):
        key = json.dumps(key, sort_keys=True, default=str)
        if self.keys.get(name) == key:
            return False
        self.keys[name] = key
        return True

    def clear(self, prefix):
        bpy = self.bpy
        # Scatter objects own a mesh, node tree and a linked collection of
        # shared source objects. Removing only the mesh leaks the collection
        # and retains that node tree on every camera move. Never use a name
        # prefix to remove a user's imported object that happens to match.
        if prefix in ("forest","rocks","grass"):
            owned=self._mountain_scatters.pop(prefix,None)
            if owned is None:return
            ob,group,ng=owned
            resources.remove_generated_meshes(bpy,[ob])
            if ng.users==0:bpy.data.node_groups.remove(ng,do_unlink=False)
            # The library collection is linked once; its shared source
            # objects are independently linked in self.lib and survive.
            if group.users<=1:bpy.data.collections.remove(group,do_unlink=True)
            return
        resources.remove_generated_meshes(bpy, [o for o in bpy.data.objects if o.name.startswith(prefix)])

    def mountain_sources(self,name,make):
        sources=self._mountain_sources.get(name)
        if sources is not None:return sources
        bpy=self.bpy;materials=set(bpy.data.materials);images=set(bpy.data.images)
        sources=make();self._mountain_sources[name]=sources
        self._mountain_materials.update(set(bpy.data.materials)-materials)
        self._mountain_images.update(set(bpy.data.images)-images)
        return sources

    def release_mountain_sources(self):
        # Leave the user's objects and shared/non-owned materials untouched.
        bpy=self.bpy
        resources.remove_generated_meshes(bpy,[ob for sources in self._mountain_sources.values() for ob in sources])
        self._mountain_sources.clear();self._grass_wind_state=None
        for mat in list(self._mountain_materials):
            if mat.users==0:bpy.data.materials.remove(mat,do_unlink=False)
        self._mountain_materials.clear()
        for im in list(self._mountain_images):
            if im.users==0:bpy.data.images.remove(im,do_unlink=False)
        self._mountain_images.clear()

    # ----- the land -----
    def land(self, o):
        """One immutable erosion/flow pair shared by height queries for the
        active mountain world. Do not inflate the cache once per worker.
        The unused original height grid is never loaded or stored again.
        """
        peaks, road = float(o.get("peaks") or 0), float(o.get("road") or 0)
        settings=(peaks,road)
        active=getattr(self,"_land_fields",None)
        if active is not None and active[0]==settings:
            return active[1]
        self._land_fields=None;active=None
        # Geometry code participates in the disk identity. Existing full
        # grid/delta/flow caches remain compatible; read only needed fields.
        src=Path(terrain.__file__).read_bytes()
        key=hashlib.sha1(json.dumps([peaks,road]).encode()+src).hexdigest()[:16]
        path=CACHE/f"land-{key}.npz"
        N,x0,x1,z0,z1=1280,-12000.,12000.,-18000.,6000.
        box=(x0,x1,z0,z1)
        def retain(delta,flow):
            delta=np.asarray(delta,dtype=np.float32);flow=np.asarray(flow,dtype=np.float32)
            if delta.shape!=(N,N) or flow.shape!=(N,N) or not (np.isfinite(delta).all() and np.isfinite(flow).all()):
                raise ValueError("invalid terrain cache fields")
            delta.flags.writeable=False;flow.flags.writeable=False
            fields=(delta,flow,box);self._land_fields=(settings,fields)
            return fields
        if path.exists():
            try:
                with np.load(path,allow_pickle=False) as data:
                    stored_box=tuple(data["box"])
                    if stored_box!=box:raise ValueError("invalid terrain cache extent")
                    return retain(data["delta"],data["flow"])
            except (OSError,ValueError,KeyError,TypeError,zipfile.BadZipFile):
                # A stopped/older worker may have left an incomplete cache.
                # Rebuild the owned derived data without deleting source art.
                pass
        # The previous parameter set has already been released before the
        # decompression/simulation, not retained in a multi-world cache.
        xs,zs=np.linspace(x0,x1,N),np.linspace(z0,z1,N)
        X,Z=np.meshgrid(xs,zs)
        low,mt,rise=terrain.parts(X,Z,o);h=low+mt
        worn,flow=terrain.erode(h,(x1-x0)/N,drops=900000,steps=30,mask=np.clip(rise*3,0,1))
        worn=terrain.thermal(worn,(x1-x0)/N,talus=1.1,rounds=16)
        delta=(worn-h)*np.clip(rise*3,0,1)
        flow=np.log1p(flow);flow/=max(flow.max(),1e-6)
        fields=retain(delta,flow)
        # Publish complete canonical float32 arrays atomically. Cold and
        # warm height queries use identical precision, and a failed cache
        # write (e.g. full disk) does not invalidate a rendered shot.
        tmp=None
        try:
            CACHE.mkdir(parents=True,exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=CACHE,prefix=f"land-{key}-",suffix=".npz",delete=False) as handle:
                tmp=Path(handle.name)
            np.savez_compressed(tmp,delta=fields[0],flow=fields[1],box=np.array(box))
            os.replace(tmp,path);tmp=None
        except OSError as exc:
            self.log(f"terrain cache write skipped: {exc}")
        finally:
            if tmp is not None:
                try:tmp.unlink(missing_ok=True)
                except OSError:pass
        return fields

    @staticmethod
    def sample(grid, box, x, z):
        x0, x1, z0, z1 = box
        n = grid.shape[0]
        fx = np.clip((x - x0) / (x1 - x0) * (n - 1), 0, n - 1.001)
        fz = np.clip((z - z0) / (z1 - z0) * (n - 1), 0, n - 1.001)
        ix, iz = fx.astype(int), fz.astype(int)
        u, v = fx - ix, fz - iz
        inside = (x >= x0) & (x <= x1) & (z >= z0) & (z <= z1)
        val = (grid[iz, ix] * (1 - u) * (1 - v) + grid[iz, ix + 1] * u * (1 - v) + grid[iz + 1, ix] * (1 - u) * v
               + grid[iz + 1, ix + 1] * u * v)
        return np.where(inside, val, 0)

    def height_at(self, x, z, o, with_flow=False):
        """The final land's height (Riptide metres) at x, z: what grass, trees and rocks stand on. The mountains
        are as terrain.js makes them, worn by water (cached), with rock relief finer than the water's grid laid on
        their steep faces: buttresses, ledges and broken ground, tens of metres down to a few. Many points are
        worked out on every core at once (numpy lets go of Python's lock while it counts)."""
        x, z = np.asarray(x, float).ravel(), np.asarray(z, float).ravel()
        fields=self.land(o)  # once; pass the same readonly arrays to all workers
        k = min(os.cpu_count() or 1, 16)
        if k < 2 or x.size < 200_000:
            return self._height_at(x, z, o, with_flow,fields)
        cuts = np.linspace(0, x.size, k + 1).astype(int)
        with ThreadPoolExecutor(k) as ex:
            parts = list(ex.map(lambda i: self._height_at(x[cuts[i]:cuts[i + 1]], z[cuts[i]:cuts[i + 1]], o, with_flow,fields),
                                range(k)))
        if with_flow:
            return np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts])
        return np.concatenate(parts)

    def _height_at(self, x, z, o, with_flow=False,fields=None):
        delta,flow,box=fields if fields is not None else self.land(o)
        low, mt, rise = terrain.parts(x, z, o)
        peaks = max(1.0, float(o.get("peaks") or 0))
        rocky = np.clip(rise * 2, 0, 1) * np.clip(mt / (peaks * .25), 0, 1)
        fine = ((terrain.ridged(x * .009 + 1.7, z * .009 - 4.2, 5) - .42) * 40
                + (terrain.fbm(x * .04, z * .04 + 7, 3) - .5) * 9)
        h = low + mt + self.sample(delta, box, x, z) + rocky * fine
        return (h, self.sample(flow, box, x, z)) if with_flow else h

    def land_mesh(self, o, cam, look, quality):
        """The land, as a mesh laid out round the camera: rings whose spacing grows with distance and spokes
        closest together where the camera looks, so every triangle is about the same few pixels on screen, from the
        grass at its feet to summits twenty kilometres off. Built again when the camera moves."""
        bpy = self.bpy
        step = {"draft": .007, "good": .0042, "final": .0032}.get(quality, .0042)
        key = json.dumps([step, o.get("peaks"), o.get("road"), o.get("snow"), o.get("groundColor")], default=str)
        # Kept while the camera stays near where it was built and looks the same way: the rings are finest at
        # their centre, and a few metres off it the ground at the camera's feet is still a few centimetres a
        # triangle, so a moving shot builds the land again every second or so of film, not every frame.
        was = getattr(self, "land_at", None)
        if was and self.keys.get("land-mesh") == key and "land" in self.bpy.data.objects:
            moved = math.dist(cam, was[0])
            turned = abs((look - was[1] + math.pi) % (2 * math.pi) - math.pi)
            if moved < LAND_REACH and turned < math.radians(35):
                return
        self.keys["land-mesh"] = key
        self.land_at = (tuple(cam), look)
        self.clear("land")
        t0 = time.time()
        # rings: from 30 cm to 30 km, each a little further than the last
        radii = .3 * (1 + step * 1.4) ** np.arange(int(math.log(30000 / .3) / math.log(1 + step * 1.4)) + 1)
        # spokes: close together across the view and a margin, four times sparser behind (for shadows and light)
        half = math.radians(85)
        front = np.arange(-half, half, step)
        back = np.arange(half, 2 * math.pi - half, step * 4)
        ang = look + np.concatenate([front, back])
        nr,na=len(radii),len(ang)
        X=cam[0]+radii[:,None]*np.cos(ang)[None,:]
        Z=cam[2]+radii[:,None]*np.sin(ang)[None,:]
        Y,F=self.height_at(X.ravel(),Z.ravel(),o,with_flow=True)
        # The first ring starts at 30 cm. Close its centre using the exact
        # erosion-aware ground sample: downward rays previously missed it.
        # Use compact final arrays and broadcast the ring coordinates; no
        # full-size angle/radius grids or int64 topology copies are needed.
        centre_y,centre_flow=self.height_at([cam[0]],[cam[2]],o,with_flow=True)
        count=nr*na;verts=np.empty((count+1,3),np.float32)
        verts[:count,0]=X.ravel();verts[:count,1]=-Z.ravel();verts[:count,2]=Y
        verts[count]=[cam[0],-cam[2],centre_y[0]]
        flow_values=np.empty(count+1,np.float32);flow_values[:count]=F;flow_values[count]=centre_flow[0]
        del X,Z,Y,F
        idx=np.arange(count,dtype=np.int32).reshape(nr,na);nxt=np.roll(idx,-1,axis=1)
        quads=np.stack([idx[:-1].ravel(),nxt[:-1].ravel(),nxt[1:].ravel(),idx[1:].ravel()],1)
        cap=np.stack([np.full(na,count,np.int32),nxt[0],idx[0]],1)
        loops=np.concatenate([quads.ravel(),cap.ravel()])
        starts=np.r_[np.arange(0,quads.size,4,dtype=np.int32),quads.size+np.arange(0,cap.size,3,dtype=np.int32)]
        del idx,nxt,quads,cap
        me=bpy.data.meshes.new("land");me.vertices.add(len(verts))
        me.vertices.foreach_set("co",verts.ravel());del verts
        me.loops.add(len(loops));me.loops.foreach_set("vertex_index",loops);del loops
        me.polygons.add(len(starts));me.polygons.foreach_set("loop_start",starts)
        me.update(calc_edges=True);me.polygons.foreach_set("use_smooth",np.ones(len(starts),bool));del starts
        at=me.attributes.new("flow","FLOAT","POINT");at.data.foreach_set("value",flow_values);del flow_values
        ob = bpy.data.objects.new("land", me)
        self.col.objects.link(ob)
        mat=getattr(self,"_mountain_land_material",None) or self.land_material(o)
        me.materials.append(mat)
        self.log(f"land: {count+1} points round the camera in {time.time() - t0:.1f}s")

    def build_mountains(self, o):
        if not self.changed("mountains", [o.get("peaks"), o.get("road"), o.get("snow"), o.get("trees"), o.get("groundColor")]):
            return
        for name in ("land", "road", "forest", "rocks", "grass"):
            self.clear(name)
        self.grass_at=self.grass_look=self.grass_lod=None
        self.release_land_material(release_tile=False)
        self.keys.pop("land-mesh", None)
        t0 = time.time()
        self.land(o)
        self.land_material(o)
        self.road(o)
        self.forest(o)
        self.rocks(o)
        self.log(f"mountain world built in {time.time() - t0:.1f}s")

    def release_land_material(self,release_tile=True):
        old=getattr(self,"_mountain_land_material",None)
        if old is not None and old.users==0:self.bpy.data.materials.remove(old,do_unlink=False)
        self._mountain_land_material=None
        if release_tile:
            from . import mountain_rock
            mountain_rock.release(self)

    def land_material(self, o):
        bpy = self.bpy
        m = bpy.data.materials.new("land");self._mountain_land_material=m
        m.use_nodes = True
        k = Nodes(m.node_tree)
        geo = k.n("ShaderNodeNewGeometry")
        pos = geo.outputs["Position"]
        xyz = k.n("ShaderNodeSeparateXYZ")
        k.l(pos, xyz.inputs[0])
        nz = k.n("ShaderNodeSeparateXYZ")
        k.l(geo.outputs["Normal"], nz.inputs[0])
        up, alt = nz.outputs["Z"], xyz.outputs["Z"]
        flow = k.n("ShaderNodeAttribute", attribute_name="flow").outputs["Fac"]
        top = max(1.0, float(o.get("peaks") or 0))
        snow_at = top * max(0.0, min(100.0, float(o.get("snow") or 0))) / 100
        big, mid, fine = k.noise(pos, .0016, 5), k.noise(pos, .02, 6), k.noise(pos, .9, 8)
        # meadow: greens changing in big patches, drier where it is high and open
        g1, g2, dry = srgb(o.get("groundColor") or "#4d6a2c"), srgb("#55692c"), srgb("#8a8150")
        grass = k.mix(k.ramp(mid, .35, .7), g1, g2)
        grass = k.mix(k.math("MULTIPLY", k.ramp(big, .5, .72), .6), grass, dry)
        grass = k.mix(k.math("MULTIPLY", k.ramp(k.noise(pos, .06, 4), .35, .65), .5), grass, srgb("#2c4019"))
        # the floor of a meadow is in the shade of its own blades: darker than the grass seen from afar
        floor = k.n("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY", inputs={0: 1.0, 7: (.62, .66, .58, 1)})
        k.l(grass, floor.inputs[6])
        grass = floor.outputs[2]
        # and patchy: bare soil, dead thatch and moss in it, half a metre across
        grass = k.mix(k.math("MULTIPLY", k.ramp(k.noise(pos, 1.8, 5), .45, .7), .55), grass, srgb("#3b3226"))
        grass = k.mix(k.math("MULTIPLY", k.ramp(k.noise(pos, 3.1, 4), .55, .75), .5), grass, srgb("#6d6440"))
        dark = k.mix(k.ramp(fine, .3, .75), (0.55, .6, .5, 1), (1.1, 1.1, 1.05, 1))
        grass = k.mix(1.0, grass, grass)
        grass_n = k.n("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY", inputs={0: 1.0})
        k.l(grass, grass_n.inputs[6])
        k.l(dark, grass_n.inputs[7])
        grass = grass_n.outputs[2]
        # rock: limestone greys and warmer browns, changing over kilometres; laid in beds that dip across the
        # range (tilted bands); darker and wetter down the gullies; pale scree fanned out below the cliffs
        tilt = k.n("ShaderNodeMapping", inputs={"Rotation": (.32, .18, .6)})
        k.l(pos, tilt.inputs["Vector"])
        beds = k.n("ShaderNodeTexWave", wave_type="BANDS", bands_direction="Z", wave_profile="SAW",
                   inputs={"Scale": .006, "Distortion": 9, "Detail": 6, "Detail Scale": 1.5, "Detail Roughness": .6})
        k.l(tilt.outputs[0], beds.inputs["Vector"])
        macro = k.noise(pos, .0007, 3)
        rock = k.mix(k.ramp(macro, .35, .65), srgb("#6a655d"), srgb("#57504a"))
        rock = k.mix(k.ramp(k.noise(pos, .012, 6), .3, .7), rock, k.mix(.5, rock, srgb("#857c70")))
        patchy = k.ramp(k.noise(pos, .003, 3), .4, .7)
        rock = k.mix(k.math("MULTIPLY", k.math("MULTIPLY", k.ramp(beds.outputs["Fac"], .6, .95), patchy), .35), rock, srgb("#3b3631"))
        rock = k.mix(k.math("MULTIPLY", k.math("MULTIPLY", k.ramp(beds.outputs["Fac"], .1, .25), patchy), .2), rock, srgb("#8d8478"))
        rock = k.mix(k.math("MULTIPLY", k.ramp(k.noise(pos, .004, 4), .6, .75), .35), rock, srgb("#6b5444"))
        rock = k.mix(k.math("MULTIPLY", k.ramp(flow, .25, .7), .6), rock, srgb("#2e2b28"))
        rock = k.mix(k.math("MULTIPLY", k.ramp(flow, .1, .3), k.ramp(up, .68, .82)), rock, srgb("#8f8a82"))
        # Real photo-scanned rock microstructure at its physical captured
        # scale (1.5m per tile), projected on all three axes to prevent
        # stretched cliffs. The existing geology/altitude palette remains.
        from . import mountain_rock
        rock_uv=k.n("ShaderNodeVectorMath",operation="SCALE",inputs={0:pos,"Scale":1/1.5}).outputs[0]
        scan=k.n("ShaderNodeTexImage",image=mountain_rock.image(self),projection="BOX",projection_blend=.22,extension="REPEAT",interpolation="Linear",inputs={"Vector":rock_uv});scan.name="Rock 06 scanned microstructure"
        scanned=k.n("ShaderNodeSeparateColor",mode="RGB",inputs={"Color":scan.outputs["Color"]})
        modulation=k.math("ADD",.45,k.math("MULTIPLY",scanned.outputs["Red"],1.10))
        rock=k.n("ShaderNodeMixRGB",blend_type="MULTIPLY",inputs={0:1.,1:rock,2:modulation}).outputs[0]
        jitter = k.math("MULTIPLY", k.math("SUBTRACT", big, .5), 160)
        alt_j = k.math("ADD", alt, jitter)
        steep = k.ramp(up, .84, .66)
        high = k.ramp(alt_j, snow_at * .55, snow_at * .8)
        rock_mask = k.math("MAXIMUM", steep, high)
        # above the trees the grass is short, browner and thin, rock showing through it
        alpine = k.ramp(alt_j, snow_at * .4, snow_at * .62)
        grass = k.mix(k.math("MULTIPLY", alpine, .7), grass, k.mix(k.ramp(fine, .4, .6), srgb("#7a7247"), srgb("#5c5a45")))
        rock_mask = k.math("MAXIMUM", rock_mask, k.math("MULTIPLY", alpine, k.ramp(k.noise(pos, .03, 4), .5, .62)))
        col = k.mix(rock_mask, grass, rock)
        # snow: above the snow line where it can lie, thinning into streaks below it
        # (snow does not hold on a cliff: the faces stay dark rock, with snow on the ledges and in the gullies)
        snow_mask = k.math("MULTIPLY", k.ramp(k.math("ADD", alt, k.math("MULTIPLY", k.math("SUBTRACT", mid, .5), 220)), snow_at - 60, snow_at + 40),
                           k.ramp(k.math("ADD", k.math("SUBTRACT", up, k.math("MULTIPLY", flow, .25)),
                                         k.math("MULTIPLY", k.math("SUBTRACT", k.noise(pos, .008, 5), .5), .35)), .74, .86))
        snow_mask = k.math("MAXIMUM", snow_mask, k.math("MULTIPLY", k.ramp(alt_j, snow_at + 300, snow_at + 600), k.ramp(up, .5, .66)))
        col = k.mix(snow_mask, col, srgb("#f3f6fa"))
        rough = k.math("ADD", k.math("MULTIPLY", snow_mask, -.45), .95)
        exposed=k.math("MULTIPLY",rock_mask,k.math("SUBTRACT",1.,snow_mask))
        rough=k.math("ADD",rough,k.math("MULTIPLY",exposed,k.math("SUBTRACT",scanned.outputs["Green"],.95)))
        bsdf = k.n("ShaderNodeBsdfPrincipled", inputs={"Roughness": .9, "Specular IOR Level": .35})
        k.l(col, bsdf.inputs["Base Color"])
        k.l(rough, bsdf.inputs["Roughness"])
        k.l(k.math("MULTIPLY", snow_mask, .12), bsdf.inputs["Subsurface Weight"])
        # small relief: cracks and lumps in the rock, a fine grain in grass and snow
        vor = k.n("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE", inputs={"Scale": .35})
        k.l(pos, vor.inputs["Vector"])
        relief = k.math("ADD", k.math("MULTIPLY", k.noise(pos, .25, 8), rock_mask),
                        k.math("MULTIPLY", k.ramp(vor.outputs["Distance"], 0, .06), k.math("MULTIPLY", rock_mask, .4)))
        relief = k.math("ADD", relief, k.math("MULTIPLY", fine, .15))
        # buttresses and ledges tens of metres across, in the light on the rock faces
        relief = k.math("ADD", relief, k.math("MULTIPLY", k.noise(pos, .018, 8, .6), k.math("MULTIPLY", rock_mask, 14)))
        # Combine metre-scale strata and centimetre-scale measured relief
        # in one derivative stack. Nested Bump nodes repeat expensive
        # evaluations of the entire rock/noise shader for every ray.
        scan_relief=k.math("MULTIPLY",scanned.outputs["Blue"],k.math("MULTIPLY",exposed,.035/1.2*.65/.6))
        relief=k.math("ADD",relief,scan_relief)
        bump=k.n("ShaderNodeBump",inputs={"Strength":.6,"Distance":1.2});bump.name="Terrain and rock scan combined relief"
        k.l(relief,bump.inputs["Height"]);k.l(bump.outputs["Normal"],bsdf.inputs["Normal"])
        out = k.n("ShaderNodeOutputMaterial")
        k.l(bsdf.outputs[0], out.inputs["Surface"])
        return m

    def road(self, o):
        """The asphalt: a strip along the road's line, its lines painted in the shader so they stay sharp."""
        bpy = self.bpy
        w = max(1.0, float(o.get("road") or 7))
        s = np.arange(-150, terrain.ROAD_LENGTH, 1.0)
        L, R = [], []
        for si in s:
            p, _ = terrain.road_at(si, -w / 2 - .6)
            q, _ = terrain.road_at(si, w / 2 + .6)
            L.append(to_b((p[0], terrain.road_y(np.clip(p[2], terrain.Z1, terrain.Z0)) + .04, p[2])))
            R.append(to_b((q[0], terrain.road_y(np.clip(q[2], terrain.Z1, terrain.Z0)) + .04, q[2])))
        n = len(s)
        verts = L + R
        faces = [[i, n + i, n + i + 1, i + 1] for i in range(n - 1)]
        uvs = []
        for i in range(n - 1):
            a, b = s[i], s[i + 1]
            uvs += [(0, a), (1, a), (1, b), (0, b)]
        ob = flora.mesh_object(bpy, "road", verts, faces, uvs, self.col, smooth=True)
        old = bpy.data.materials.get("asphalt")
        if old and old.users == 0:
            bpy.data.materials.remove(old)
        m = bpy.data.materials.new("asphalt")
        m.use_nodes = True
        k = Nodes(m.node_tree)
        uv = k.n("ShaderNodeUVMap", uv_map="UVMap").outputs[0]
        sep = k.n("ShaderNodeSeparateXYZ")
        k.l(uv, sep.inputs[0])
        u, v = sep.outputs["X"], sep.outputs["Y"]
        width = w + 1.2
        across = k.math("MULTIPLY", u, width)                       # metres from the left edge of the strip
        band = lambda a, b: k.math("MULTIPLY", k.ramp(across, a - .01, a + .01, False), k.ramp(across, b + .01, b - .01, False))
        edge = k.math("MAXIMUM", band(.6 + .25, .6 + .4), band(width - .6 - .4, width - .6 - .25))
        dash = k.math("LESS_THAN", k.math("FRACT", k.math("DIVIDE", v, 12)), 1 / 3)
        centre = k.math("MULTIPLY", band(width / 2 - .075, width / 2 + .075), dash)
        paint = k.math("MAXIMUM", edge, centre)
        shoulder = k.math("MAXIMUM", k.ramp(across, .75, .55), k.ramp(across, width - .75, width - .55))
        gp = k.n("ShaderNodeNewGeometry").outputs["Position"]
        grit = k.noise(gp, 6, 8, .7)
        tracks = k.math("MULTIPLY", k.math("ADD", band(width * .3 - .25, width * .3 + .25), band(width * .7 - .25, width * .7 + .25)), .5)
        asphalt = k.mix(k.ramp(grit, .3, .7), srgb("#1c1d1f"), srgb("#323336"))
        asphalt = k.mix(k.math("MULTIPLY", tracks, .35), asphalt, srgb("#1d1e20"))
        asphalt = k.mix(k.math("MULTIPLY", k.ramp(k.noise(gp, .08, 4), .55, .75), .5), asphalt, srgb("#3a3a39"))
        col = k.mix(shoulder, asphalt, k.mix(k.ramp(grit, .3, .7), srgb("#5b564e"), srgb("#7a746a")))
        worn_paint = k.math("MULTIPLY", paint, k.ramp(k.noise(gp, 1.5, 5), .25, .45))
        col = k.mix(worn_paint, col, srgb("#e8e6df"))
        # (asphalt's grit shades most of its own sheen: little of the sky is seen in it, even looking along it)
        bsdf = k.n("ShaderNodeBsdfPrincipled", inputs={"Specular IOR Level": .08})
        k.l(col, bsdf.inputs["Base Color"])
        k.l(k.math("ADD", k.math("MULTIPLY", tracks, -.1), k.math("ADD", k.math("MULTIPLY", worn_paint, -.3), .93)), bsdf.inputs["Roughness"])
        bump = k.n("ShaderNodeBump", inputs={"Strength": .35, "Distance": .02})
        k.l(grit, bump.inputs["Height"])
        k.l(bump.outputs["Normal"], bsdf.inputs["Normal"])
        k.l(bsdf.outputs[0], k.n("ShaderNodeOutputMaterial").inputs["Surface"])
        ob.data.materials.append(m)

    # ----- many of a thing, placed as instances -----
    def scatter(self, name, sources, places, rot, scale, which):
        """An object whose points each draw one of SOURCES (objects in the library), turned by ROT (radians, xyz)
        and sized by SCALE: Blender's geometry nodes making instances, so a forest costs one tree's memory."""
        bpy = self.bpy
        if name in self._mountain_scatters:self.clear(name)
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(places))
        me.vertices.foreach_set("co", np.asarray(places, np.float32).ravel())
        for attr, kind, data, field in (("rot", "FLOAT_VECTOR", rot, "vector"), ("scale", "FLOAT", scale, "value"), ("which", "INT", which, "value")):
            a = me.attributes.new(attr, kind, "POINT")
            a.data.foreach_set(field, np.asarray(data, np.int32 if kind == "INT" else np.float32).ravel())
        ob = bpy.data.objects.new(name, me)
        self.col.objects.link(ob)
        group = bpy.data.collections.new(name + "-kinds")
        self.lib.children.link(group)
        for src in sources:
            group.objects.link(src)
        ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
        ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
        ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
        k = Nodes(ng)
        gin, gout = k.n("NodeGroupInput"), k.n("NodeGroupOutput")
        info = k.n("GeometryNodeCollectionInfo", transform_space="ORIGINAL", inputs={"Separate Children": True, "Reset Children": True})
        info.inputs["Collection"].default_value = group
        inst = k.n("GeometryNodeInstanceOnPoints", inputs={"Pick Instance": True})
        k.l(gin.outputs[0], inst.inputs["Points"])
        k.l(info.outputs[0], inst.inputs["Instance"])
        for attr, kind, sock in (("rot", "FLOAT_VECTOR", "Rotation"), ("scale", "FLOAT", "Scale"), ("which", "INT", "Instance Index")):
            na = k.n("GeometryNodeInputNamedAttribute", data_type=kind)
            na.inputs["Name"].default_value = attr
            k.l(na.outputs["Attribute"], inst.inputs[sock])
        k.l(inst.outputs[0], gout.inputs[0])
        mod = ob.modifiers.new("scatter", "NODES")
        mod.node_group = ng
        self._mountain_scatters[name]=(ob,group,ng)
        return ob

    def library_object(self, name, mesh, material):
        ob = flora.mesh_object(self.bpy, name, *mesh, collection=self.lib, smooth=True)
        ob.data.materials.append(material)
        return ob

    def needle_material(self):
        """Spruce needles: the drawn branchlet (flora.needle_texture) cut out by its alpha, each tree a little
        different in its green, light passing through the needles where the sun is behind them."""
        bpy = self.bpy
        m = bpy.data.materials.get("needles")
        if m:
            return m
        path = CACHE / "needles-3.png"
        if not path.exists():
            CACHE.mkdir(parents=True, exist_ok=True)
            px = flora.needle_texture()
            im = bpy.data.images.new("needles-src", px.shape[1], px.shape[0], alpha=True)
            im.pixels.foreach_set(px.ravel())   # row 0 is the bottom in Blender: v 0, the trunk end
            im.filepath_raw, im.file_format = str(path), "PNG"
            im.save()
            bpy.data.images.remove(im)
        img = bpy.data.images.load(str(path), check_existing=True)
        m = bpy.data.materials.new("needles")
        m.use_nodes = True
        k = Nodes(m.node_tree)
        rnd = k.n("ShaderNodeObjectInfo").outputs["Random"]
        tex = k.n("ShaderNodeTexImage", interpolation="Cubic")
        tex.image = img
        k.l(k.n("ShaderNodeUVMap", uv_map="UVMap").outputs[0], tex.inputs["Vector"])
        tint = k.mix(rnd, (0.85, .95, .85, 1), (1.15, 1.05, .9, 1))
        col = k.n("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY", inputs={0: 1.0})
        k.l(tex.outputs["Color"], col.inputs[6])
        k.l(tint, col.inputs[7])
        col = col.outputs[2]
        bsdf = k.n("ShaderNodeBsdfPrincipled", inputs={"Roughness": .55, "Specular IOR Level": .45})
        k.l(col, bsdf.inputs["Base Color"])
        tr = k.n("ShaderNodeBsdfTranslucent")
        k.l(col, tr.inputs["Color"])
        leaf = k.n("ShaderNodeMixShader", inputs={"Fac": .25})
        k.l(bsdf.outputs[0], leaf.inputs[1])
        k.l(tr.outputs[0], leaf.inputs[2])
        cut = k.n("ShaderNodeMixShader")
        k.l(tex.outputs["Alpha"], cut.inputs["Fac"])
        k.l(k.n("ShaderNodeBsdfTransparent").outputs[0], cut.inputs[1])
        k.l(leaf.outputs[0], cut.inputs[2])
        k.l(cut.outputs[0], k.n("ShaderNodeOutputMaterial").inputs["Surface"])
        return m

    def bark_material(self):
        bpy = self.bpy
        m = bpy.data.materials.get("bark") or bpy.data.materials.new("bark")
        m.use_nodes = True
        k = Nodes(m.node_tree)
        pos = k.n("ShaderNodeNewGeometry").outputs["Position"]
        n1 = k.noise(pos, 18, 6)
        col = k.mix(k.ramp(n1, .3, .7), srgb("#3b2f27"), srgb("#5a4a3d"))
        bsdf = k.n("ShaderNodeBsdfPrincipled", inputs={"Roughness": .9})
        k.l(col, bsdf.inputs["Base Color"])
        bump = k.n("ShaderNodeBump", inputs={"Strength": .8, "Distance": .02})
        k.l(n1, bump.inputs["Height"])
        k.l(bump.outputs["Normal"], bsdf.inputs["Normal"])
        k.l(bsdf.outputs[0], k.n("ShaderNodeOutputMaterial").inputs["Surface"])
        return m

    def forest(self, o):
        """Spruces on the slopes, thick in stands and thin in clearings, none on the road, the cliffs or above the
        tree line: as terrain.js places its pines, but many more and real trees."""
        share = max(0.0, min(100.0, float(o.get("trees") or 0))) / 100
        if not share:
            return
        rng = np.random.default_rng(41)
        top = max(1.0, float(o.get("peaks") or 0))
        treeline = top * max(0.0, min(100.0, float(o.get("snow") or 0))) / 100 * .62
        half = (float(o.get("road") or 0) / 2) + 4
        n = int(140000 * share)
        # most near the valley, some far
        r = np.concatenate([rng.random(n // 2) ** 1.6 * 2500, rng.random(n - n // 2) ** 1.2 * 9000])
        a = rng.random(n) * 2 * np.pi
        x, z = np.sin(a) * r * 1.0, -900 + np.cos(a) * r * 1.4
        d = terrain.road_dist(x, z)
        y = self.height_at(x, z, o)
        alt = y - terrain.road_y(np.clip(z, terrain.Z1, terrain.Z0))
        e = 2.0
        slope = np.hypot(self.height_at(x + e, z, o) - y, self.height_at(x, z + e, o) - y) / e
        stand = terrain.fbm(x * .006 + 7, z * .006, 3)
        keep = ((d > half + 14 + rng.random(n) * 30) & (alt < treeline + rng.normal(0, 40, n)) & (slope < .9)
                & (rng.random(n) < terrain.smooth(.38, .58, stand) * .95 + .04))
        x, y, z = x[keep], y[keep], z[keep]
        self.log(f"{len(x)} trees")
        def make_spruces():
            bark, needles = self.bark_material(), self.needle_material()
            kinds = []
            for i in range(6):
                tr, nd = flora.spruce_cards(100 + i, 16 + i * 2.5)
                t_ob = self.library_object(f"spruce{i}", tr, bark)
                n_ob = flora.mesh_object(self.bpy, f"spruce{i}-needles", *nd, collection=self.lib, smooth=True)
                n_ob.data.materials.append(needles)
                n_ob.parent = t_ob
                # one object per kind: needles joined to the trunk
                me = self.join(t_ob, n_ob)
                kinds.append(me)
            return kinds
        kinds=self.mountain_sources("forest",make_spruces)
        m = len(x)
        rot = np.stack([rng.normal(0, .03, m), rng.normal(0, .03, m), rng.random(m) * 2 * np.pi], 1)
        size = (.55 + rng.random(m) ** .7 * .75) * np.where(alt[keep] > treeline * .7, .7, 1.0) if m else np.zeros(0)
        places = np.stack([x, -z, y - .2], 1)
        self.scatter("forest", kinds, places, rot, size, rng.integers(0, len(kinds), m))

    def join(self, a, b):
        bpy = self.bpy
        me = bpy.data.meshes.new(a.name + "-whole")
        import bmesh
        bm = bmesh.new()
        for ob in (a, b):
            bm.from_mesh(ob.data)
        bm.to_mesh(me)
        bm.free()
        for mat in (a.data.materials[0], b.data.materials[0]):
            me.materials.append(mat)
        # the needles' faces come after the trunk's: give them the second material
        nt = len(a.data.polygons)
        idx = np.zeros(len(me.polygons), np.int32)
        idx[nt:] = 1
        me.polygons.foreach_set("material_index", idx)
        ob = bpy.data.objects.new(a.name + "-tree", me)
        self.lib.objects.link(ob)
        resources.remove_generated_meshes(bpy,[b,a])
        return ob

    def boulder(self, name, seed):
        """A boulder as rock breaks: a few flat fracture faces meeting at edges chipped round, the surface rough
        at every scale from hand-sized lumps to grit, wider than tall."""
        import bmesh
        from mathutils import Vector, noise
        rng = np.random.default_rng(seed)
        bm = bmesh.new()
        pts = rng.normal(size=(int(13 + rng.integers(0, 6)), 3))
        pts /= np.linalg.norm(pts, axis=1, keepdims=True)
        pts *= (.75 + rng.random((len(pts), 1)) * .35)
        pts *= np.array([1.0 + rng.random() * .35, .8 + rng.random() * .35, .7 + rng.random() * .35])
        for p in pts:
            bm.verts.new(p)
        bmesh.ops.convex_hull(bm, input=bm.verts)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        # round the edges a little, as weather does, keeping the faces flat
        # cut finer for the surface's roughness, the faces kept flat (smooth 0) and their edges only just worn
        bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True, smooth=.06)
        for _ in range(3):
            bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True, smooth=0)
        off = Vector(rng.random(3) * 100)
        for v in bm.verts:
            q = v.co * 2.2 + off
            d = (noise.fractal(q, .55, 2.1, 6) * .08 + noise.ridged_multi_fractal(q * 3, .6, 2.2, 5, 1, 2) * .035
                 + noise.noise(q * 12) * .012)
            v.co += v.normal * d
        me = self.bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        for f in me.polygons:
            f.use_smooth = True
        ob = self.bpy.data.objects.new(name, me)
        self.lib.objects.link(ob)
        return ob

    def rocks(self, o):
        rng = np.random.default_rng(9)
        def make_rocks():
            mat = self.rock_material()
            kinds = []
            for i in range(6):
                ob = self.boulder(f"rock{i}", 30 + i)
                ob.data.materials.append(mat)
                kinds.append(ob)
            return kinds
        kinds=self.mountain_sources("rocks",make_rocks)
        n = 7000
        half = float(o.get("road") or 7) / 2 + 2
        s = rng.random(n) * 3200 - 150
        off = (half + 1 + rng.random(n) ** 1.4 * 500) * np.where(rng.random(n) < .5, -1, 1)
        pts = np.array([terrain.road_at(si, oi)[0] for si, oi in zip(s, off)])
        x, z = pts[:, 0], pts[:, 2]
        # in clusters where the ground is broken, few in the open meadow
        keep = rng.random(n) < terrain.smooth(.45, .62, terrain.fbm(x * .01 + 4, z * .01, 3)) * .9 + .1
        x, z, off = x[keep], z[keep], off[keep]
        m = len(x)
        y = self.height_at(x, z, o)
        size = (.15 + rng.random(m) ** 5 * 3.5) * np.where(np.abs(off) < half + 15, .55, 1)
        rot = np.stack([rng.normal(0, .15, m), rng.normal(0, .15, m), rng.random(m) * 6.28], 1)
        # sunk well into the soil, as boulders sit
        self.scatter("rocks", kinds, np.stack([x, -z, y - size * .45], 1), rot, size, rng.integers(0, len(kinds), m))

    def rock_material(self):
        """Weathered granite: speckled grey, darker and earthy at the foot where it meets the soil, lichen in
        pale and yellow-green patches, moss on the tops, rough at every scale."""
        bpy = self.bpy
        m = bpy.data.materials.get("rock") or bpy.data.materials.new("rock")
        m.use_nodes = True
        k = Nodes(m.node_tree)
        pos = k.n("ShaderNodeTexCoord").outputs["Object"]
        rnd = k.n("ShaderNodeObjectInfo").outputs["Random"]
        nz = k.n("ShaderNodeSeparateXYZ")
        k.l(k.n("ShaderNodeNewGeometry").outputs["Normal"], nz.inputs[0])
        sep = k.n("ShaderNodeSeparateXYZ")
        k.l(pos, sep.inputs[0])
        n1, n2 = k.noise(pos, 3, 8, .6), k.noise(pos, 14, 6, .7)
        speck = k.n("ShaderNodeTexVoronoi", inputs={"Scale": 90})
        k.l(pos, speck.inputs["Vector"])
        geo = k.n("ShaderNodeNewGeometry")
        # pointiness: high on the edges and knobs (worn pale by weather), low in hollows (dark, damp)
        edge = k.ramp(geo.outputs["Pointiness"], .5, .56)
        hollow = k.ramp(geo.outputs["Pointiness"], .49, .44)
        col = k.mix(k.ramp(n1, .3, .7), srgb("#45423e"), srgb("#635e57"))
        col = k.mix(k.math("MULTIPLY", rnd, .55), col, srgb("#6a6156"))
        col = k.mix(k.math("MULTIPLY", k.ramp(speck.outputs["Distance"], .05, 0), .45), col, srgb("#2a2826"))
        col = k.mix(k.math("MULTIPLY", k.ramp(n2, .62, .7), .35), col, srgb("#8b867d"))
        col = k.mix(k.math("MULTIPLY", edge, .4), col, srgb("#8f8a82"))
        col = k.mix(k.math("MULTIPLY", hollow, .75), col, srgb("#22201d"))
        # streaks where rain runs down the sides
        streak = k.n("ShaderNodeTexWave", wave_type="BANDS", bands_direction="X", inputs={"Scale": 6, "Distortion": 14, "Detail": 4})
        k.l(pos, streak.inputs["Vector"])
        col = k.mix(k.math("MULTIPLY", k.ramp(streak.outputs["Fac"], .8, .95), .12), col, srgb("#3d3a35"))
        # lichen: crusty patches, pale grey-green and a few yellow
        lich = k.noise(pos, 5, 4, .5)
        col = k.mix(k.math("MULTIPLY", k.ramp(lich, .63, .66), .7), col, srgb("#a3a38d"))
        col = k.mix(k.math("MULTIPLY", k.ramp(k.noise(pos, 7, 3), .71, .73), .6), col, srgb("#a89c45"))
        # moss where it faces up and is sheltered
        moss = k.math("MULTIPLY", k.ramp(nz.outputs["Z"], .6, .92), k.ramp(k.noise(pos, 2.2, 5), .5, .62))
        col = k.mix(k.math("MULTIPLY", moss, .85), col, srgb("#3d4a1f"))
        # earthy at the foot
        col = k.mix(k.math("MULTIPLY", k.ramp(sep.outputs["Z"], -.1, -.35), .7), col, srgb("#3a2f25"))
        bsdf = k.n("ShaderNodeBsdfPrincipled", inputs={"Specular IOR Level": .35})
        k.l(col, bsdf.inputs["Base Color"])
        k.l(k.math("ADD", k.math("MULTIPLY", moss, .1), .82), bsdf.inputs["Roughness"])
        # relief at three scales: lumps, the grain of the stone, grit; no regular cracks
        rough = k.n("ShaderNodeTexNoise", inputs={"Scale": 6, "Detail": 15, "Roughness": .72, "Distortion": .8})
        k.l(pos, rough.inputs["Vector"])
        h = k.math("ADD", k.math("MULTIPLY", rough.outputs["Fac"], .9), k.math("MULTIPLY", n2, .4))
        h = k.math("ADD", h, k.math("MULTIPLY", k.noise(pos, 60, 4), .2))
        bump = k.n("ShaderNodeBump", inputs={"Strength": 1.0, "Distance": .09})
        k.l(h, bump.inputs["Height"])
        k.l(bump.outputs["Normal"], bsdf.inputs["Normal"])
        k.l(bsdf.outputs[0], k.n("ShaderNodeOutputMaterial").inputs["Surface"])
        return m

    def grass_material(self):
        bpy = self.bpy
        m = bpy.data.materials.get("grass")
        if m:
            return m
        m = bpy.data.materials.new("grass")
        m.use_nodes = True
        k = Nodes(m.node_tree)
        rnd = k.n("ShaderNodeObjectInfo").outputs["Random"]
        uv = k.n("ShaderNodeUVMap", uv_map="UVMap").outputs[0]
        sep = k.n("ShaderNodeSeparateXYZ")
        k.l(uv, sep.inputs[0])
        # each tuft its own green, from deep to yellowing, and a few dry; darker where the meadow is lush
        gp = k.n("ShaderNodeNewGeometry").outputs["Position"]
        # UV u: the blade's number (whole) and where across it (fraction); 100 and up, seed stems and heads
        u = sep.outputs["X"]
        blade = k.math("DIVIDE", k.math("FLOOR", u), 100)
        across = k.math("FRACT", u)
        up = sep.outputs["Y"]
        mixed = k.math("FRACT", k.math("ADD", blade, k.math("MULTIPLY", rnd, 3.7)))
        base = k.mix(mixed, srgb("#2c4416"), srgb("#55702a"))
        base = k.mix(k.math("MULTIPLY", k.ramp(mixed, .8, .97), .8), base, srgb("#8d8450"))
        base = k.mix(k.ramp(blade, .995, 1.0), base, srgb("#a39466"))   # seed stems and heads
        base = k.mix(k.math("MULTIPLY", k.ramp(k.noise(gp, .06, 3), .4, .65), .45), base, srgb("#26371a"))
        # a blade's lines: a pale midrib down the middle, fine parallel veins either side, edges a shade lighter,
        # and on some the tip drying to straw
        off = k.math("ABSOLUTE", k.math("SUBTRACT", across, .5))
        rib = k.ramp(off, .045, .015)
        cells = k.math("FRACT", k.math("MULTIPLY", across, 11))
        vein = k.ramp(k.math("MINIMUM", cells, k.math("SUBTRACT", 1, cells)), .16, .04)
        edge = k.ramp(off, .43, .5)
        base = k.mix(k.math("MULTIPLY", vein, .32), base, k.mix(.6, base, srgb("#141f08")))
        base = k.mix(k.math("MULTIPLY", rib, .5), base, k.mix(.5, base, srgb("#c4cf8a")))
        base = k.mix(k.math("MULTIPLY", edge, .3), base, srgb("#9aa860"))
        base = k.mix(k.math("MULTIPLY", k.ramp(up, .8, 1), k.ramp(mixed, .45, .7)), base, srgb("#a69a62"))
        col = k.mix(k.ramp(up, .0, .6), k.mix(.5, base, srgb("#22300f")), base)
        bsdf = k.n("ShaderNodeBsdfPrincipled", inputs={"Roughness": .55, "Specular IOR Level": .45})
        k.l(col, bsdf.inputs["Base Color"])
        # the ridges of the veins and the raised midrib, in the light
        ridge = k.n("ShaderNodeBump", inputs={"Strength": .6, "Distance": .00035})
        k.l(k.math("SUBTRACT", k.math("MULTIPLY", rib, .8), k.math("MULTIPLY", vein, .5)), ridge.inputs["Height"])
        k.l(ridge.outputs["Normal"], bsdf.inputs["Normal"])
        tr = k.n("ShaderNodeBsdfTranslucent")
        k.l(col, tr.inputs["Color"])
        mixs = k.n("ShaderNodeMixShader", inputs={"Fac": .18})
        k.l(bsdf.outputs[0], mixs.inputs[1])
        k.l(tr.outputs[0], mixs.inputs[2])
        k.l(mixs.outputs[0], k.n("ShaderNodeOutputMaterial").inputs["Surface"])
        return m

    def grass(self, o, cam_pos, look_dir, width=1920, fov=50.):
        """Grass tufts round the camera and in front of it, thick near and thinning off; none on the road or
        where the land is too steep. Placed again only when the camera has moved far enough to need it."""
        from . import mountain_grass
        cam=np.asarray(cam_pos,float);horizontal=np.asarray([look_dir[0],look_dir[2]],float)
        length=np.linalg.norm(horizontal);vertical=length<.20
        radius=mountain_grass.RADIUS;altitude=0.
        if vertical:
            horizontal=np.zeros(2)
            height=float(self.height_at([cam[0]],[cam[2]],o)[0])
            altitude=max(0.,cam[1]-height)
            radius=min(radius,max(24.,math.ceil((altitude*math.tan(math.radians(fov)/2)*1.5+15.)/8)*8))
        else:horizontal/=length
        lod_key=(*mountain_grass.distances(width,fov),radius,int(altitude//16) if vertical else 0,math.ceil(fov/10))
        same_view=self.grass_look is not None and ((vertical and not self.grass_look.any()) or np.dot(horizontal,self.grass_look)>math.cos(math.radians(20)))
        if (self.grass_at is not None and same_view and self.grass_lod==lod_key and "grass" in self._mountain_scatters and
                np.linalg.norm(cam-self.grass_at)<25):
            return
        self.grass_at=cam;self.grass_look=horizontal.copy();self.grass_lod=lod_key
        self.clear("grass")
        def make_tufts():
            mat=self.grass_material()
            # Same eight source seeds at three subpixel-coverage levels.
            # Names are zero-padded in the same order as the instance index.
            return [self.library_object(f"tuft{level*8+i:02d}",flora.grass_clump(60+i,segments=segments,stride=stride),mat)
                    for level,(segments,stride) in enumerate(((6,1),(3,3),(2,7))) for i in range(8)]
        kinds=self.mountain_sources("grass",make_tufts)
        rows,lod=mountain_grass.candidates(cam,horizontal,width,fov,radius,altitude)
        x,z=rows[:,0].astype(float),rows[:,1].astype(float)
        half=float(o.get("road") or 0)/2+.9;d=terrain.road_dist(x,z)
        y=self.height_at(x,z,o)
        slope=np.abs(self.height_at(x+1,z,o)-y)+np.abs(self.height_at(x,z+1,o)-y)
        patch=terrain.fbm(x*.08+3,z*.08-5,3)
        keep=(d>half+rows[:,2]*.6)&(slope<1.8)&(rows[:,3]<terrain.smooth(.25,.6,patch)*.5+.5)
        x,y,z=x[keep],y[keep],z[keep];r=rows[keep];level=lod[keep]
        size=(.6+r[:,4]**2*.6)*(.75+patch[keep]*.5)*np.where(d[keep]<half+2.5,.65,1)
        # Stable attributes are hashed in the same per-cell sequence as
        # position; box-muller provides two real Gaussian tilt components.
        tilt=np.sqrt(-2*np.log(np.maximum(r[:,5],1e-12)))*.08;angle=r[:,6]*2*np.pi
        rot=np.stack([tilt*np.cos(angle),tilt*np.sin(angle),r[:,7]*2*np.pi],1)
        which=np.minimum(7,(r[:,8]*8).astype(np.int32))+level.astype(np.int32)*8
        self.scatter("grass",kinds,np.stack([x,-z,y-.02],1),rot,size,which)

    def animate_grass(self,t,wind):
        """Bend the 24 shared tuft meshes, not hundreds of thousands of
        instances. Roots are fixed, source seed/LOD share a continuous phase,
        and every scrub samples immutable rest vertices rather than adding
        displacement to the previous frame."""
        from .ocean import value
        sources=self._mountain_sources.get("grass") or ()
        if not sources:return
        ids=tuple(ob.data.as_pointer() for ob in sources);state=self._grass_wind_state
        if state is None or state[0]!=ids:
            rests=[]
            for ob in sources:
                data=np.empty(len(ob.data.vertices)*3,np.float32);ob.data.vertices.foreach_get("co",data)
                rest=data.reshape(-1,3);rest.flags.writeable=False;rests.append(rest)
            state=(ids,rests,None);self._grass_wind_state=state
        t=value(t,0,-1e7,1e7);strength=value(wind,0,0,100);key=(t if strength else None,strength)
        if state[2]==key:return
        # First still frame at zero wind already has pristine source meshes.
        if strength or state[2] is not None:
            amp=min(.55,.06*strength)
            for i,(ob,rest) in enumerate(zip(sources,state[1])):
                if not strength:coords=rest
                else:
                    phase=(i%8)*math.tau/8.;z=np.maximum(rest[:,2],0);tip=amp*z*z
                    dx=tip*(.7*math.sin(t*1.9+phase)+.3*math.sin(t*3.3+phase*1.7))
                    dy=tip*(.28*math.sin(t*2.1+phase+.9)+.12*math.sin(t*3.7-phase))
                    coords=rest.copy();coords[:,0]+=dx;coords[:,1]+=dy
                    # Approximate arc-length preservation: a bending blade
                    # loses vertical reach rather than stretching upward.
                    coords[:,2]-=(dx*dx+dy*dy)/(2*np.maximum(z,.05))
                ob.data.vertices.foreach_set("co",coords.ravel());ob.data.update()
        self._grass_wind_state=(ids,state[1],key)

    # ----- sky and sun -----
    def _release_hdri(self):
        image = getattr(self, "_hdri_image", None)
        if image is not None:
            self.bpy.data.images.remove(image)
            self._hdri_reset = True
        self._hdri_image = self._hdri_digest = self._hdri_average = None

    def _load_hdri(self, source):
        if getattr(self, "_hdri_digest", None) != source["digest"]:
            self._release_hdri()
            image = self.bpy.data.images.load(source["path"], check_existing=False)
            try:
                # The host deletes this frame's temporary file after the
                # reply. The one active image is packed for later frames,
                # then explicitly released on switch/clear.
                if not image.size[0] or not image.size[1] or not image.has_data:
                    raise ValueError("the HDR sky could not be decoded")
                image.pack()
            except Exception:
                self.bpy.data.images.remove(image)
                raise
            self._hdri_image, self._hdri_digest = image, source["digest"]
            self._hdri_reset = True
        return self._hdri_image

    def _hdri_air(self, image):
        # Approximate the horizon radiance for the legacy distance-fog
        # composite. Trace actual participating volumes with Cycles; do not
        # invent a blue sky or use an arbitrary directional sun.
        if self._hdri_average is None:
            w, h = image.size
            pix = image.pixels
            colors = []
            # Fetch four rows, not hundreds of single-pixel RNA slices
            # (each slice can copy Blender's entire underlying image).
            # Do not allocate another full-resolution float32 HDR image.
            for v in (.45, .48, .52, .55):
                i = min(h - 1, int(h * v)) * w * 4
                row = np.asarray(pix[i:i + w * 4], dtype=np.float32).reshape(w, 4)
                colors.append(row[:, :3].mean(axis=0))
            self._hdri_average = np.mean(colors, axis=0)
        return self._hdri_average

    def sky(self, o, source=None):
        bpy = self.bpy
        el, az = max(-10.0, min(90.0, float(o.get("sunEl") or 0))), float(o.get("sunAz") or 0)
        kind = o.get("sky") or "day"
        power = float(o.get("sunPower") if o.get("sunPower") is not None else 100) / 100
        hdr_key = None
        if source:
            turn = float(o.get("hdriTurn") or 0) % 360
            hdr_power = max(0., float(o.get("hdriPower") if o.get("hdriPower") is not None else 100) / 100)
            if not math.isfinite(turn) or not math.isfinite(hdr_power):
                raise ValueError("HDR sky turn and power must be finite")
            hdr_key = [source["digest"], turn, hdr_power, self.atmosphere_needed(o)]
        if not self.changed("sky", [el, az, kind, power, o.get("dust"), o.get("clouds"), o.get("backdrop"), hdr_key]):
            return
        k = Nodes(self.world.node_tree)
        out = k.n("ShaderNodeOutputWorld")
        if source or kind in ("studio","space","city") or (kind!="overcast" and not float(o.get("clouds") or 0)>0):
            from . import clouds
            clouds.release(self)
        # A worker carries its scene between frames and even between shots.
        # Never let the previous outdoor sun tint a non-solar environment.
        self.sun_dir = None
        self.sun_glow_power = 0.
        self.air_fill = None

        if source:
            try:
                image = self._load_hdri(source)
                tex = k.n("ShaderNodeTexEnvironment", projection="EQUIRECTANGULAR")
                tex.image = image
                # Three.js +Y up maps to Blender +Z up. Use world ray
                # direction; orientation is aligned with the editor.
                coord = k.n("ShaderNodeTexCoord").outputs["Generated"]
                rot = k.n("ShaderNodeVectorRotate", rotation_type="AXIS_ANGLE",
                          inputs={"Axis": (0, 0, 1), "Angle": math.radians(-turn)})
                k.l(coord, rot.inputs["Vector"])
                k.l(rot.outputs[0], tex.inputs["Vector"])
                bg = k.n("ShaderNodeBackground", inputs={"Strength": hdr_power})
                k.l(tex.outputs["Color"], bg.inputs["Color"])
                k.l(bg.outputs[0], out.inputs["Surface"])
                if self.atmosphere_needed(o):
                    self.air_fill = self._hdri_air(image) * hdr_power
            except Exception:
                self.keys.pop("sky", None)
                self._release_hdri()
                raise
            return
        self._release_hdri()

        def flat_sky(color, strength):
            linear = srgb(color)
            bg = k.n("ShaderNodeBackground", inputs={"Color": linear, "Strength": strength})
            k.l(bg.outputs[0], out.inputs["Surface"])
            # The legacy distance fog is a simple ambient-scattering
            # approximation. For a uniform world we know its actual linear
            # radiance, even when the horizon is outside the shot. A black
            # world has no ambient radiance. For practical-light scattering
            # the renderer uses the separate true participating-air volume.
            self.air_fill = np.array(linear[:3]) * strength

        if kind == "city":
            # a city's night sky: no sun or stars, low cloud glowing dull orange-brown from the streets
            flat_sky("#2c221d", .12)
            return
        if o.get("backdrop") and kind in ("studio", "space"):
            # a seamless backdrop goes on all round, out of the picture: its colour comes back as a soft fill
            flat_sky(o["backdrop"], .68)
            return
        if kind == "studio":
            flat_sky("#3a3c42", 1.)
            return
        if kind == "space":
            # black: a product on black, lit only by the studio's own lights
            flat_sky("#000000", 0.)
            return
        haze = {"day": 1.0, "sunset": 1.6, "dusk": 2.0, "haze": 4.0, "overcast": 8.0, "night": 1.0}.get(kind, 1.0)
        sky = k.n("ShaderNodeTexSky", sky_type="MULTIPLE_SCATTERING")
        sky.sun_elevation = math.radians(el)
        # Riptide's positive azimuth is to the camera's right (+x). Actual rendered solar discs match that direction.
        sky.sun_rotation = math.radians(az) % (2 * math.pi)
        sky.sun_disc = kind not in ("overcast",)
        sky.sun_intensity = power
        sky.altitude = 900
        sky.air_density = 1.0
        sky.aerosol_density = haze + float(o.get("dust") or 0) / 40
        sky.ozone_density = 1.0
        strength = {"night": .015, "overcast": .6}.get(kind, 1.0)
        bg = k.n("ShaderNodeBackground", inputs={"Strength": strength * .35})
        cover = max(0.0, min(100.0, float(o.get("clouds") or 0))) / 100
        if kind == "overcast":
            cover = max(cover, .85)
        if cover > 0:
            from . import clouds
            k.l(clouds.attach(self,k,sky.outputs[0],cover,kind,el,az,power),bg.inputs["Color"])
        else:
            k.l(sky.outputs[0], bg.inputs["Color"])
        k.l(bg.outputs[0], out.inputs["Surface"])
        self.sun_dir = np.array(to_b((math.sin(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el)),
                                      -math.cos(math.radians(az)) * math.cos(math.radians(el)))))
        self.sun_glow_power = max(0., power)

    def film_response(self, o):
        """Match the shot's chosen highlight response, preserving legacy scenes.

        Native/interactive lighting strength differs, so keep the native
        exposure calibration. Neutral AgX is not a claim of pixel parity.
        """
        vs = self.sc.view_settings
        vs.view_transform = "AgX"
        vs.look = "None" if o.get("filmResponse") == "agx" else "AgX - Medium High Contrast"
        vs.exposure = float(o.get("exposure") or 0) - 1.3

    # ----- the camera -----
    def camera(self, c, W, H):
        cam = self.cam
        pos = np.array(to_b(c["pos"]))
        fwd = np.array(to_b(c["dir"]))
        up = np.array(to_b(c.get("up") or [0, 1, 0]))
        fwd /= np.linalg.norm(fwd)
        right = np.cross(fwd, up)
        right /= np.linalg.norm(right) or 1
        up2 = np.cross(right, fwd)
        # Blender's camera looks down its -z, with y up
        R = np.stack([right, up2, -fwd], 1)
        from mathutils import Matrix
        M = Matrix.Identity(4)
        for i in range(3):
            for j in range(3):
                M[i][j] = float(R[i, j])
            M[i][3] = float(pos[i])
        cam.matrix_world = M
        cd = cam.data
        cd.sensor_fit = "VERTICAL"
        # Explicit aperture uses the same vertical full-frame sensor and
        # field of view as the editor. Reset all properties every shot so a
        # persistent native worker cannot affect old, legacy DOF projects.
        try:
            explicit = float(c.get("fStop", 0))
        except (TypeError, ValueError):
            explicit = 0
        physical = math.isfinite(explicit) and explicit > 0
        cd.sensor_height = 24 if physical else self.legacy_sensor_height
        cd.angle_y = math.radians(float(c["fov"]))
        cd.clip_start, cd.clip_end = .05, 60000
        dof = float(c.get("dof") or 0)
        cd.dof.use_dof = physical or dof > 0
        if physical:
            cd.dof.focus_distance = max(.05, cd.lens / 1000 + .001, float(c.get("focus") or 10))
            cd.dof.aperture_fstop = max(.7, min(64, explicit))
            cd.dof.aperture_blades = 0
        elif dof > 0:
            cd.dof.focus_distance = float(c.get("focus") or 10)
            stop = max(.7, 16 / (1 + dof / 6))
            if c.get("near"):
                # someone's face: the lens is closed until the hair behind the eyes is as sharp as the eyes, near enough
                s, behind, f = cd.dof.focus_distance, .11, cd.lens / 1000
                soft = cd.sensor_height / 1000 * (.0009 + .00002 * dof)
                if s > f + .05:
                    stop = max(stop, f * f * behind / (soft * (s - f) * (s + behind)))
            cd.dof.aperture_fstop = stop
        sc = self.sc
        sc.render.resolution_x, sc.render.resolution_y = W, H
        sc.render.resolution_percentage = 100
        return pos, fwd

    # ----- props and 3D layers, as the editor built them -----
    def import_props(self, glb_path, place, job=None):
        bpy = self.bpy
        from . import people, anime
        job = job or {}
        tiles = job.get("tiles") or {}
        # Hash large GLBs in fixed-size chunks rather than reading the whole file.
        digest = hashlib.sha1()
        if glb_path:
            with open(glb_path, "rb") as f:
                for chunk in iter(lambda: f.read(1024 * 1024), b""):
                    digest.update(chunk)
        # Tile contents (not just their names) affect the rendered material.
        def text_digest(value):
            h = hashlib.sha1()
            for i in range(0, len(value), 1024 * 1024):
                h.update(value[i:i + 1024 * 1024].encode())
            return h.hexdigest()
        tile_keys = [(k, text_digest(v)) for k, v in sorted(tiles.items())]
        hair_digest = hashlib.sha1()
        # Large strand arrays are encoded in the descriptor; hash without
        # retaining a second full JSON copy for the lifetime of a shot.
        for row in job.get("hair") or []:
            for k, v in sorted(row.items()):
                hair_digest.update(json.dumps(k).encode())
                hair_digest.update(b":")
                if isinstance(v, str):
                    for i in range(0, len(v), 1024 * 1024):
                        hair_digest.update(v[i:i + 1024 * 1024].encode())
                else:
                    hair_digest.update(json.dumps(v, sort_keys=True, default=str).encode())
                hair_digest.update(b"\0")
            hair_digest.update(b"\n")
        same = json.dumps([digest.hexdigest() if glb_path else "", place, hair_digest.hexdigest(), tile_keys], sort_keys=True, default=str)
        if same == getattr(self, "props_key", None):
            return
        self.props_key = None  # failed imports must not look like a cache hit
        self.tiles = {}
        owned = getattr(self, "_imported_data", None)
        if owned is None:
            self._imported_data = owned = resources.ImportedData(bpy)
        for ob in self.props:
            try:
                bpy.data.objects.remove(ob, do_unlink=True)
            except ReferenceError:
                pass
        self.props = []
        people.strands(self, None, None)
        # Reclaim the old pose before allocating a new one. Give immutable
        # named tiles one import to be reused by material dressing.
        owned.release_unused(keep_tiles=bool(glb_path))
        if not glb_path:
            self.rebuild_natively()
            self.props_key = same
            return
        before = set(bpy.data.objects)
        before_data = resources.snapshot(bpy)
        self.tiles = tiles
        try:
            try:
                bpy.ops.import_scene.gltf(filepath=str(glb_path), merge_vertices=True)
            finally:
                self.props = [ob for ob in bpy.data.objects if ob not in before]
            root = bpy.data.objects.new("props-root", None)
            self.col.objects.link(root)
            s = float(place.get("scale") or .01)
            root.scale = (s, s, s)
            root.location = (0, 0, float(place.get("lift") or 0))
            for ob in self.props:
                if ob.parent is None:
                    ob.parent = root
            self.props.append(root)
            people.strands(self, job.get("hair"), root)
            bpy.context.view_layer.update()
            people.one_skin(self)
            for ob in self.props:
                for slot in getattr(ob, "material_slots", []):
                    if slot.material and slot.material.node_tree:
                        self.dress(slot.material)
            anime.import_textures(self, glb_path)
        finally:
            # Includes new tiles and data made while dressing or joining skin.
            # Capture before rebuild_natively: its persistent robots aren't imports.
            self.tiles = {}  # Blender packed the tiles; no second base64 copy remains
            owned.capture(before_data)
            owned.release_unused()
        self.rebuild_natively()
        self.props_key = same

    def rebuild_natively(self):
        """A prop the editor marks with nativeBuild (its glTF extras) is a stand-in: hide it, and build the real thing
        here in its place, part by part, at its pose. Built once and kept, then posed again each frame."""
        bpy = self.bpy
        from . import robot
        builders = {"robot": robot.Robot}
        bpy.context.view_layer.update()
        built = getattr(self, "built", {})
        self.built = built
        used = set()
        for ob in list(self.props):
            kind = ob.get("nativeBuild") if hasattr(ob, "get") else None
            if kind not in builders:
                continue
            try:
                params = json.loads(ob.get("nativeParams") or "{}")
            except ValueError:
                params = {}
            for child in ob.children_recursive:
                child.hide_render = True
            # one of each kind and look is kept between frames; a second one in the same frame gets its own
            look = json.dumps({k: params.get(k) for k in ("shell", "lights", "eyes", "paper")}, sort_keys=True)
            n = 0
            while f"{kind}|{look}|{n}" in used:
                n += 1
            key = f"{kind}|{look}|{n}"
            used.add(key)
            if key not in built:
                col = bpy.data.collections.new(f"native-{kind}-{len(built)}")
                self.col.children.link(col)
                thing = builders[kind](bpy, col, name=f"{kind}{len(built)}")
                thing.build(params)
                built[key] = thing
            thing = built[key]
            thing.root.hide_render = False
            for o in thing.objects:
                o.hide_render = o.display_type == "WIRE"     # the cutters that shape it stay hidden
            # in place of the stand-in: its place and turn, at the real size (the editor's metres, millimetres here)
            from mathutils import Matrix
            m = ob.matrix_world.copy()
            scale = m.to_scale()[0] or 1
            loc, rot = m.to_translation(), m.to_quaternion()
            k = float(params.get("scale") or 1)
            thing.root.matrix_world = Matrix.LocRotScale(loc, rot, (scale * .001 * k,) * 3)
            thing.pose(params)
        for key, thing in built.items():
            if key not in used:
                for o in thing.objects:
                    o.hide_render = True

    def dress(self, mat):
        """Props from the editor come with plain physical materials; give car paint a clear coat, and glass
        real transmission."""
        b = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not b:
            return
        from . import people,shaped_land
        if shaped_land.dress(self,mat,b):
            return
        if people.dress(self, mat, b, self.tiles):
            return
        name = mat.name.lower()
        if "paint" in name or b.inputs["Coat Weight"].default_value > .5:
            b.inputs["Coat Weight"].default_value = 1
            b.inputs["Coat Roughness"].default_value = .03

    @staticmethod
    def nodes_of(mat):
        return Nodes(mat.node_tree, keep=True)

    def participating_air(self, o, pos):
        """Bounded, true Cycles scattering/absorption: light is blocked by the actual scene.
        The preview uses the same density, view reach and anisotropy settings. Native
        rays additionally sample indirect light and all real lights."""
        import bmesh
        bpy = self.bpy
        density = .16 * min(100., max(0., float(o.get("volume") or 0))) / 100.
        reach = min(60., max(2., float(o.get("volumeReach") or 20)))
        anisotropy = min(.8, max(0., float(o.get("volumeAnisotropy", 40) or 0) / 100.))
        ob = getattr(self, "_participating_air", None)
        if density <= 0:
            if ob is not None:
                ob.hide_render = True
            return False
        if ob is None:
            mesh = bpy.data.meshes.new("cinematic-air")
            bm = bmesh.new()
            try:
                bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=1.)
                bm.to_mesh(mesh)
            finally:
                bm.free()
            ob = bpy.data.objects.new("cinematic-air", mesh)
            self.col.objects.link(ob)
            mat = bpy.data.materials.new("cinematic participating air")
            mat.use_nodes = True
            k = Nodes(mat.node_tree)
            out = k.n("ShaderNodeOutputMaterial")
            scatter = k.n("ShaderNodeVolumeScatter", inputs={"Color": (1., 1., 1., 1.)})
            absorb = k.n("ShaderNodeVolumeAbsorption", inputs={"Color": (0., 0., 0., 1.)})
            add = k.n("ShaderNodeAddShader")
            k.l(scatter.outputs[0], add.inputs[0])
            k.l(absorb.outputs[0], add.inputs[1])
            k.l(add.outputs[0], out.inputs["Volume"])
            mesh.materials.append(mat)
            self._participating_air, self._air_scatter, self._air_absorb = ob, scatter, absorb
        ob.location, ob.scale, ob.hide_render = tuple(pos), (reach,) * 3, False
        self._air_scatter.inputs["Density"].default_value = density * .9
        self._air_scatter.inputs["Anisotropy"].default_value = anisotropy
        self._air_absorb.inputs["Density"].default_value = density * .1
        return True

    # ----- one frame -----
    def frame(self, job, out_png):
        sc = self.sc
        o = job["world"]
        W, H = int(job["width"]), int(job["height"])
        q = QUALITY.get(job.get("quality") or "good", QUALITY["good"])
        sc.cycles.samples = int(job.get("samples") or q["samples"])
        # someone's face close to: hair and skin need the light sampled more finely than a room does
        self.close = bool(job["camera"].get("near")) and job.get("quality") != "draft"
        if self.close and not job.get("samples"):
            sc.cycles.samples = int(q["samples"] * 1.5)
        sc.cycles.adaptive_threshold = .008 if self.close else .02
        vl = sc.view_layers[0]
        vl.cycles.denoising_store_passes = vl.use_pass_object_index = self.close
        atmosphere = self.atmosphere_needed(o)
        vl.use_pass_z = vl.use_pass_position = atmosphere
        b = q["bounces"]
        sc.cycles.max_bounces, sc.cycles.diffuse_bounces, sc.cycles.glossy_bounces = b, max(2, b // 2), max(2, b // 2)
        sc.cycles.transmission_bounces, sc.cycles.transparent_max_bounces, sc.cycles.volume_bounces = b, 8, 0
        self.film_response(o)
        took, mark = {}, [time.time()]

        def lap(name):
            now = time.time()
            took[name] = now - mark[0]
            mark[0] = now
        self.sky(o, job.get("_hdri"))
        from . import clouds
        clouds.update(self,job.get("worldTime",job.get("t",0)),o.get("wind"))
        lap("sky")
        ground = o.get("ground")
        # A worker may render successive worlds with different ground types.
        if self.changed("ground-kind", ground):
            self._land_fields=None
            from . import liquid
            liquid.clear(self)
            for name in ("floor", "land", "road", "forest", "rocks", "grass"):
                self.clear(name)
            if ground!="mountains":
                self.release_mountain_sources();self.release_land_material()
            from . import ocean
            ocean.clear(self)
            from . import desert
            desert.clear(self)
            from . import glacier
            glacier.clear(self)
            from . import field
            field.clear(self)
            for name in ("plain", "mountains", "land-mesh", "glacier"):
                self.keys.pop(name, None)
            self.grass_at=self.grass_look=self.grass_lod=None
        if ground == "mountains":
            self.build_mountains(o)
        elif ground == "glacier":
            from . import glacier
            glacier.build(self, o)
        elif ground not in ("ocean", "desert", "field"):
            self.plain_ground(o)
        lap("ground")
        pos, fwd = self.camera(job["camera"], W, H)
        if ground == "ocean":
            from . import ocean
            try:
                ocean.build(self,o,job["camera"]["pos"],job.get("worldTime",job.get("t",0)))
            except Exception:
                ocean.clear(self)
                raise
            lap("ocean")
        if ground == "desert":
            from . import desert
            desert.build(self,o,job["camera"]["pos"])
            lap("desert")
        if ground == "field":
            from . import field
            field.build(self,o,job["camera"]["pos"],job.get("worldTime",job.get("t",0)),job.get("worldDuration",0))
            lap("wheat")
        from . import liquid
        liquid.build(self,job.get("liquidPatch"),o,job.get("worldTime",job.get("t",0)))
        if job.get("liquidPatch"):lap("liquid")
        if self.participating_air(o, pos):
            sc.cycles.volume_bounces = 2
        if ground == "mountains":
            rp = (pos[0], pos[2], -pos[1])
            self.land_mesh(o, (pos[0], pos[2], -pos[1]), math.atan2(-fwd[1], fwd[0]), job.get("quality") or "good")
            lap("land")
            self.grass(o,rp,(fwd[0],fwd[2],-fwd[1]),W,job["camera"].get("fov") or 50.)
            self.animate_grass(job.get("worldTime",job.get("t",0)),o.get("wind"))
            lap("grass")
        self.import_props(job.get("glb"), job.get("props") or {}, job)
        from . import anime
        anime.apply(self, o)
        from . import particles
        particles.build(self, job.get("particles"))
        from . import people
        people.lamps(self, job.get("lights"), 2 ** 1.75)
        lap("props")
        t0 = time.time()
        # Cycles persistent data can keep the old pixels when an existing
        # environment image is replaced on the same running worker. Drop
        # that render cache on content transitions, not on ordinary frames
        # or animated sky turn/power.
        sc.render.use_persistent_data = not getattr(self, "_hdri_reset", False)
        if not self.close and not atmosphere:
            # No linear post-processing: Cycles can write the same colour-
            # managed PNG directly. Avoid a full multilayer EXR round-trip,
            # its decoded arrays and a duplicate float RGBA image in RAM.
            self.release_output_image()
            self.png_settings()
            sc.render.filepath = str(out_png)
            self.bpy.ops.render.render(write_still=True)
            lap("trace+save")
        else:
            exr = Path(out_png).with_suffix(".exr")
            sc.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
            sc.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
            sc.render.image_settings.color_depth = "32"
            sc.render.filepath = str(exr)
            try:
                self.bpy.ops.render.render(write_still=True)
                lap("trace")
                img = self.air(exr, o, pos)
                lap("air")
                self.save(img, out_png)
                lap("save")
            finally:
                exr.unlink(missing_ok=True)
        self._hdri_reset = False
        sc.render.use_persistent_data = True
        self.log(f"{W}x{H} at {sc.cycles.samples} samples on {self.device}: "
                 + ", ".join(f"{k} {v:.2f}s" for k, v in took.items()))
        return {"ms": int((time.time() - t0) * 1000), "device": self.device}

    def plain_ground(self, o):
        """Plain studio floor, with the ground colour, sky and light."""
        bpy = self.bpy
        if not self.changed("plain", [o.get("ground"), o.get("groundColor")]):
            return
        self.clear("floor")
        if o.get("ground") in (None, "none"):
            return
        me = bpy.data.meshes.new("floor")
        s = 20000
        me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
        ob = bpy.data.objects.new("floor", me)
        self.col.objects.link(ob)
        old = bpy.data.materials.get("floor")
        if old and old.users == 0:
            bpy.data.materials.remove(old)
        m = bpy.data.materials.new("floor")
        m.use_nodes = True
        b = m.node_tree.nodes.get("Principled BSDF")
        b.inputs["Base Color"].default_value = srgb(o.get("groundColor") or "#808080")
        b.inputs["Roughness"].default_value = .8
        me.materials.append(m)

    @staticmethod
    def atmosphere_needed(o):
        """True only for the legacy linear-space distance/height composite.
        A real bounded Cycles volume already includes haze in traced light."""
        return ((float(o.get("volume") or 0) <= 0 and float(o.get("haze") or 0) > 0)
                or float(o.get("fog") or 0) > 0)

    def air(self, exr, o, cam):
        """The air between the camera and everything: thicker low down, thinning with height, tinted the colour
        of the sky at the horizon and lit towards the sun (as the editor's height fog, from the same settings),
        laid over the traced picture before it is graded."""
        import OpenEXR
        ch = {}
        with OpenEXR.File(str(exr), separate_channels=True) as f:
            for part in f.parts:
                for name, c in part.channels.items():
                    ch[name] = np.asarray(c.pixels)
        names = list(ch)

        def get(*cands):
            for c in cands:
                for n in names:
                    if n.endswith(c):
                        return np.asarray(ch[n], np.float32)
            raise KeyError(cands)
        rgb = np.stack([get("Combined.R"), get("Combined.G"), get("Combined.B")], -1)
        if self.close:
            # cleaning the grain away takes the finest strands and pores with it: part of their light and shade goes back
            from . import people
            rgb = people.fine(rgb, np.stack([get("Noisy Image.R"), get("Noisy Image.G"), get("Noisy Image.B")], -1), get("Object Index.X", "IndexOB.X", "Object Index.V"))
        if not self.atmosphere_needed(o):
            return rgb
        P=np.stack([get("Position.X"),get("Position.Y"),get("Position.Z")],-1)
        Z=get("Depth.Z",".Z")
        # Combined and Position are now owned float32 stacks. Release the
        # separately decoded channels before performing the composite.
        ch.clear()
        from . import atmosphere
        return atmosphere.composite(rgb,P,Z,cam,np.array(self.cam.matrix_world)[:3,:3],self.cam.data.angle_y,o,
                                    getattr(self,"air_fill",None),getattr(self,"sun_dir",None),getattr(self,"sun_glow_power",0.))

    def png_settings(self):
        settings = self.sc.render.image_settings
        settings.media_type = "IMAGE"
        settings.file_format = "PNG"
        settings.color_depth = "8"
        settings.color_mode = "RGB"

    def release_output_image(self):
        """Drop only our own float staging image when it is no longer needed."""
        img = getattr(self, "_output_image", None)
        if img is not None:
            self.bpy.data.images.remove(img)
            self._output_image = None

    def save(self, rgb, out_png):
        bpy = self.bpy
        H, W, _ = rgb.shape
        img = getattr(self, "_output_image", None)
        if img is None:
            # Never reuse a glTF asset image merely because it is named frame.
            self._output_image = img = bpy.data.images.new("riptide-output", W, H, float_buffer=True)
        if img.size[0] != W or img.size[1] != H:
            img.scale(W, H)
        px = np.ones((H, W, 4), np.float32)
        px[..., :3] = rgb[::-1]
        img.pixels.foreach_set(px.ravel())
        sc = self.sc
        self.png_settings()
        img.save_render(str(out_png), scene=sc)

    @staticmethod
    def log(msg):
        print(f"[native] {msg}", flush=True)
