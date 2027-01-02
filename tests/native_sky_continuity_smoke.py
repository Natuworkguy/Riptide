"""Render real native Cycles frames in a disposable, original product studio.

Run with the pinned bpy/OpenEXR environment:
    RIPTIDE_SMOKE_OUT=/tmp/sky-study python tests/native_sky_continuity_smoke.py
RIPTIDE_SOURCE_ROOT can select the original checkout. Set RIPTIDE_SKY_BASELINE=1
to capture the old images without enforcing the new correctness gates.
"""
from __future__ import annotations

import json
import math
import os
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, os.environ.get("RIPTIDE_SOURCE_ROOT",
                                 str(Path(__file__).resolve().parents[1])))
import bpy
import numpy as np
from PIL import Image
from native.world import World, srgb

out = Path(os.environ.get("RIPTIDE_SMOKE_OUT") or
           tempfile.mkdtemp(prefix="riptide-sky-"))
out.mkdir(parents=True, exist_ok=True)
baseline = os.environ.get("RIPTIDE_SKY_BASELINE") == "1"
W, H = map(int, os.environ.get("RIPTIDE_FRAME_SIZE", "640x360").split("x"))


def material(name, color, roughness, metal=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = srgb(color)
    p.inputs["Roughness"].default_value = roughness
    p.inputs["Metallic"].default_value = metal
    return m


def lathe(name, profile, mat, slices=96):
    """Closed radial cross-section with actual thickness and curved normals."""
    vertices = [(r * math.cos(2 * math.pi * j / slices),
                 r * math.sin(2 * math.pi * j / slices), z)
                for r, z in profile for j in range(slices)]
    faces = [(i * slices + j, i * slices + (j + 1) % slices,
              (i + 1) % len(profile) * slices + (j + 1) % slices,
              (i + 1) % len(profile) * slices + j)
             for i in range(len(profile)) for j in range(slices)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    mesh.materials.append(mat)
    for f in mesh.polygons:
        f.use_smooth = True
    return ob


def lamp_glb(path):
    # Original, metre-scale ceramic/brass desk lamp: no downloaded image,
    # flat billboard or Blender-only material. All parts are editable meshes.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    brass = material("Brushed warm brass", "#AD8850", .29, .86)
    enamel = material("Olive enamel", "#53634A", .27, .13)
    porcelain = material("Ivory inner enamel", "#DAD2B6", .46)
    foot = material("Charcoal rubber", "#292B2C", .74)
    lathe("Rubber foot", [(.012, .009), (.154, .009), (.159, .013),
                        (.159, .025), (.012, .025)], foot)
    lathe("Brass base", [(.01, .025), (.158, .025), (.166, .032),
                        (.166, .044), (.161, .052), (.144, .057),
                        (.029, .057), (.01, .052)], brass)
    lathe("Ceramic column", [(.016, .057), (.073, .057), (.078, .065),
                           (.082, .090), (.084, .126), (.079, .19),
                           (.061, .26), (.035, .31), (.026, .34),
                           (.016, .34)], enamel)
    lathe("Stem", [(.009, .335), (.024, .335), (.024, .348),
                  (.011, .354), (.011, .51), (.026, .516),
                  (.026, .532), (.009, .532)], brass)
    lathe("Shade", [(.013, .55), (.033, .55), (.08, .542), (.124, .523),
                   (.165, .492), (.199, .451), (.216, .411),
                   (.218, .399), (.214, .394), (.209, .398),
                   (.207, .411), (.192, .447), (.158, .486),
                   (.118, .517), (.078, .536), (.032, .544),
                   (.013, .544)], enamel)
    lathe("Inner shade", [(.014, .542), (.032, .542), (.076, .534),
                         (.115, .515), (.155, .485), (.189, .446),
                         (.205, .409), (.207, .401), (.204, .401),
                         (.202, .407), (.186, .444), (.152, .483),
                         (.112, .513), (.075, .531), (.031, .539),
                         (.014, .539)], porcelain)
    lathe("Rolled brass lip", [(.207, .399), (.210, .394), (.216, .394),
                             (.219, .399), (.218, .405), (.211, .405)], brass)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB",
                              export_cameras=False, export_lights=False)


path = out / "olive-desk-lamp.glb"
lamp_glb(path)
w = World()
# Use the CPU for a repeatable golden-image test; this is not a GPU benchmark.
w.device = w.sc.cycles.device = "CPU"
if hasattr(w.sc.cycles, "denoising_use_gpu"):
    w.sc.cycles.denoising_use_gpu = False
w.sc.render.threads_mode = "FIXED"
w.sc.render.threads = 4
w.sc.cycles.seed = 12
w.sc.cycles.use_animated_seed = False
camera = {"pos": [.78, .55, 1.38], "dir": [-.78, -.22, -1.38], "fov": 28,
          "focus": 1.52, "dof": 0}
settings = {"ground": "none", "sky": "space", "filmResponse": "agx",
            "haze": 90, "hazeFall": 250, "hazeGlow": 100, "fog": 35}
lights = [
    {"kind": "panel", "at": [-.6, .85, .62], "dir": [.6, -.50, -.62],
     "power": 4, "colour": [1, .89, .72], "size": [.35, .60], "angle": .95},
    {"kind": "panel", "at": [.52, .65, -.65], "dir": [-.52, -.32, .65],
     "power": 8, "colour": [.74, .84, 1], "size": [.16, .70], "angle": .95},
]
# Match the sun to the central camera direction to expose stale directional
# glow, then return to non-solar worlds without changing their camera/lights.
solar = {"sky": "day", "sunEl": 0, "sunAz": -30, "sunPower": 100}
variants = [
    ("black-clean", {"haze": 0, "fog": 0}),
    ("black-before", {}),
    ("black-low-before", {}),
    ("warm-before", {"sky": "studio", "backdrop": "#67452C"}),
    ("city-before", {"sky": "city"}),
    ("day", solar),
    ("black-after", {}),
    ("black-low-after", {}),
    ("warm-after", {"sky": "studio", "backdrop": "#67452C"}),
    ("city-after", {"sky": "city"}),
    ("day-again", solar),
    ("day-off", {**solar, "sunPower": 0}),
    ("day-off-no-glow", {**solar, "sunPower": 0, "hazeGlow": 0}),
]
results = {}
for name, override in variants:
    view = ({**camera, "pos": [.78, .97, 1.38], "dir": [-.78, -.67, -1.38]}
            if "black-low" in name else camera)
    job = {"world": {**settings, **override}, "width": W, "height": H,
           "samples": 12, "quality": "good", "camera": view,
           "glb": str(path), "props": {"scale": 1}, "lights": lights}
    results[name] = w.frame(job, str(out / (name + ".png")))
    print("FRAME", name, results[name], flush=True)

def read(name):
    with Image.open(out / (name + ".png")) as im:
        return np.asarray(im.convert("RGB")).copy()


def delta(a, b):
    diff = np.abs(read(a).astype(np.int16) - read(b).astype(np.int16))
    return {"max": int(diff.max()), "mean": float(diff.mean())}


for kind in ("black", "black-low", "warm", "city"):
    results[kind + "-continuity"] = delta(kind + "-before", kind + "-after")
results["day-continuity"] = delta("day", "day-again")
results["sun-off-continuity"] = delta("day-off", "day-off-no-glow")
# Away from the lamp, a black environment cannot emit blue/white fog.
background = read("black-low-before")[:, :W // 12]
results["black-background-max"] = int(background.max())
results["black-background-mean"] = float(background.mean())
print(json.dumps(results, indent=2))
(out / "results.json").write_text(json.dumps(results, indent=2))
if not baseline:
    for name in ("black", "black-low", "warm", "city", "day", "sun-off"):
        assert results[name + "-continuity"]["max"] == 0, name
    assert results["black-background-max"] <= 1, "Black studio must stay black"
    assert read("black-before").max() > 80, "Subject must remain illuminated"
