"""Build small original textured/animated glTF, embedded FBX and print STL fixtures.

Run using pinned bpy and Pillow:
    python tests/model_import_fixture.py /tmp/riptide-models
"""
from pathlib import Path
import math
import struct
import sys

import bpy
from PIL import Image

d=Path(sys.argv[1]).resolve()
d.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,.15))
o=bpy.context.object
o.name="Textured calibration case"
o.scale=(.20,.12,.30)
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
im=Image.new("RGB",(64,64))
for y in range(64):
    for x in range(64):
        im.putpixel((x,y),(218,92,39) if (x//16+y//16)%2 else (36,117,173))
im.save(d/"color.png")
mat=bpy.data.materials.new("Painted checkered shell")
mat.use_nodes=True
tex=mat.node_tree.nodes.new("ShaderNodeTexImage")
tex.image=bpy.data.images.load(str(d/"color.png"))
bs=mat.node_tree.nodes.get("Principled BSDF")
mat.node_tree.links.new(tex.outputs["Color"],bs.inputs["Base Color"])
bs.inputs["Roughness"].default_value=.35
o.data.materials.append(mat)
o.rotation_euler.z=0
o.keyframe_insert("rotation_euler",frame=1)
o.rotation_euler.z=math.pi/2
o.keyframe_insert("rotation_euler",frame=24)
bpy.context.scene.frame_set(1)
bpy.ops.export_scene.gltf(filepath=str(d/"case.gltf"),export_format="GLTF_SEPARATE",export_animations=True)
bpy.ops.export_scene.fbx(filepath=str(d/"case.fbx"),path_mode="COPY",embed_textures=True)
verts=[(0,0,0),(100,0,0),(0,50,0),(0,0,30)]
faces=[(0,2,1),(0,1,3),(0,3,2),(1,2,3)]
raw=bytearray(80)+struct.pack("<I",len(faces))
for f in faces:
    raw+=struct.pack("<12fH",0,0,0,*[x for i in f for x in verts[i]],0)
(d/"part.stl").write_bytes(raw)
print("Fixtures:",*(p.name for p in d.iterdir()))
