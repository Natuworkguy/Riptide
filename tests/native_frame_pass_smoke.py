"""Real native worker frame/passes and matched-quality visual regression.

Run with the pinned native environment (bpy, OpenEXR, numpy, Pillow).
RIPTIDE_SMOKE_OUT selects a disposable output directory, RIPTIDE_BASELINE=1
records unoptimized behavior, RIPTIDE_FRAME_SIZE=1920x1080 measures larger frames.
RIPTIDE_SOURCE_ROOT can select an original checkout for before/after comparisons.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.environ.get("RIPTIDE_SOURCE_ROOT", str(Path(__file__).resolve().parents[1])))
import bpy
import numpy as np
import OpenEXR

from native.world import World

out = Path(os.environ.get("RIPTIDE_SMOKE_OUT") or tempfile.mkdtemp(prefix="riptide-frame-pass-"))
out.mkdir(parents=True, exist_ok=True)
width, height = map(int, os.environ.get("RIPTIDE_FRAME_SIZE", "640x360").split("x"))


def material(name, base, roughness, metal=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = m.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*base, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    return m


def box(name, location, size, bevel, mat, rotation=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    ob = bpy.context.object
    ob.name = name
    ob.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mod = ob.modifiers.new("Rounded product edges", "BEVEL")
    mod.width = bevel
    mod.segments = 5
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for face in ob.data.polygons:
        face.use_smooth = True
    mod = ob.modifiers.new("Weighted surface normals", "WEIGHTED_NORMAL")
    bpy.ops.object.modifier_apply(modifier=mod.name)
    ob.rotation_euler.z = rotation
    ob.data.materials.append(mat)
    return ob


def product_glb(path):
    # Original, real physical geometry. A small ceramic and anodized metal
    # enclosure staged in a studio; not a flattened picture or generated asset.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    alloy = material("Anodized copper", (.37, .17, .075), .26, .87)
    ceramic = material("Matte dark ceramic", (.038, .049, .055), .38)
    inset = material("Dark polished insert", (.02, .025, .03), .19, .2)
    box("Body", (0, 0, .835), (1.6, .68, 1.35), .085, alloy, .16)
    box("Ceramic front", (.055, -.34, .835), (1.44, .09, 1.17), .06, ceramic, .16)
    box("Gloss inset", (.06, -.40, 1.055), (1.06, .035, .37), .024, inset, .16)
    box("Plinth", (0, 0, .08), (2.2, 1.45, .16), .035, ceramic)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB",
                              export_cameras=False, export_lights=False)


path = out / "test-product.glb"
product_glb(path)
w = World()
# An unrelated source image named frame must survive the staging/output path.
source_image = (None if os.environ.get("RIPTIDE_BASELINE") == "1"
                else bpy.data.images.new("frame", 8, 8, float_buffer=True))
w.sc.render.threads_mode = "FIXED"
w.sc.render.threads = 4
w.sc.cycles.seed = 4
w.sc.cycles.use_animated_seed = False
camera = {"pos": [2.0, 1.5, 4.3], "dir": [-2.0, -.75, -4.3], "fov": 34, "dof": 0}
settings = {"ground": "plain", "groundColor": "#646265", "sky": "studio",
            "backdrop": "#3a414a", "filmResponse": "agx"}
lights = [
    {"kind": "panel", "at": [-2.4, 2.8, 2.8], "dir": [2.4, -2.1, -2.8], "power": 32,
     "colour": [1, .84, .65], "size": [1.3, 2.2], "angle": .95},
    {"kind": "panel", "at": [2.1, 2.4, -.4], "dir": [-2.1, -1.7, .4], "power": 55,
     "colour": [.62, .8, 1], "size": [.7, 2.6], "angle": .95},
]
current = {}
base_air = w.air


def observe_exr(exr, o, cam):
    with OpenEXR.File(str(exr), header_only=True) as f:
        names = [c.name for part in f.parts for c in part.header["channels"]]
    current.update(channels=names, exr_bytes=Path(exr).stat().st_size)
    return base_air(exr, o, cam)


w.air = observe_exr
variants = [
    ("clean", {}, False),
    ("haze", {"haze": 52, "hazeFall": 8, "fog": 16}, False),
    ("volume", {"volume": 32, "haze": 52, "volumeReach": 7}, False),
    ("volume-and-fog", {"volume": 32, "haze": 52, "volumeReach": 7, "fog": 16}, False),
    ("close", {}, True),
    ("clean-again", {}, False),
]
if os.environ.get("RIPTIDE_CLEAN_ONLY") == "1":
    variants = variants[:1]

results = {}
baseline = os.environ.get("RIPTIDE_BASELINE") == "1"
for name, override, close in variants:
    current = {"channels": [], "exr_bytes": 0}
    job = {"world": {**settings, **override}, "width": width, "height": height,
           "samples": 4, "quality": "good", "camera": {**camera, "near": close},
           "glb": str(path), "props": {"scale": 1}, "lights": lights}
    result = w.frame(job, str(out / f"{name}.png"))
    current.update(result)
    try:
        import resource
        rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        current["peak_process_rss_bytes"] = rss if sys.platform == "darwin" else rss * 1024
    except ImportError:
        current["peak_process_rss_bytes"] = None
    current["depth_pass"] = bool(w.sc.view_layers[0].use_pass_z)
    current["position_pass"] = bool(w.sc.view_layers[0].use_pass_position)
    results[name] = current.copy()
    has_position = any("Position." in n for n in current["channels"])
    has_depth = any(n.endswith(".Depth.Z") for n in current["channels"])
    want = name in ("haze", "volume-and-fog")
    if not baseline:
        assert has_position == want and has_depth == want, (name, current["channels"])
        assert current["depth_pass"] == want and current["position_pass"] == want
        assert (current["exr_bytes"] == 0) == (not want and not close), current
        assert (getattr(w, "_output_image", None) is None) == (not want and not close)
        assert not (out / f"{name}.exr").exists(), "Temporary EXR must be removed"
        assert bpy.data.images.get("frame") == source_image
        assert tuple(source_image.size) == (8, 8), "Asset image must not be resized"
    print("FRAME", name, json.dumps(current), flush=True)

from PIL import Image
with Image.open(out / "clean.png") as im:
    assert im.size == (width, height)
    pixels = np.asarray(im)
    assert np.std(pixels) > 5 and len(np.unique(pixels)) > 20
if "clean-again" in results:
    with Image.open(out / "clean-again.png") as im:
        assert np.array_equal(pixels, np.asarray(im)), "Pass state leaked between frames"
    with Image.open(out / "haze.png") as im:
        assert not np.array_equal(pixels, np.asarray(im)), "Haze must still affect actual pixels"
    with Image.open(out / "volume.png") as im:
        assert not np.array_equal(pixels, np.asarray(im)), "True participating media must still affect actual pixels"

reference = os.environ.get("RIPTIDE_COMPARE_OUT")
if reference:
    for name in results:
        with Image.open(Path(reference) / f"{name}.png") as before, Image.open(out / f"{name}.png") as after:
            diff = np.abs(np.asarray(before).astype(np.int16) - np.asarray(after).astype(np.int16))
            # Direct PNG encoding differs from generated-image save_render by
            # at most one 8-bit rounding/dither level; composited frames exact.
            limit = 0 if results[name]["exr_bytes"] else 1
            assert diff.max() <= limit, (name, diff.max(), diff.mean())
            results[name]["max_8bit_channel_difference"] = int(diff.max())
            results[name]["mean_8bit_channel_difference"] = float(diff.mean())
(out / "results.json").write_text(json.dumps(results, indent=2))
print("PASS", out, flush=True)
