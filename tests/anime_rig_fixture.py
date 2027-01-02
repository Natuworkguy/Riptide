"""Original two-joint textured skinned asset for the actual cel renderer test.
Build with pinned bpy; no external characters, models, images or animation."""
import math
import sys
from pathlib import Path

import bpy
from PIL import Image

out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
# A hand-authored stylized mechanical fabric sleeve, with a metal cuff.
n,rings=24,17
v=[];faces=[];slots=[]
for j in range(rings):
    z=j/(rings-1)*1.20
    radius=.13+.045*math.sin(math.pi*z/1.2)
    for i in range(n):
        a=i/n*2*math.pi;v.append((radius*math.cos(a),radius*math.sin(a),z))
for j in range(rings-1):
    for i in range(n):
        x=j*n+i;y=j*n+(i+1)%n;faces.append((x,y,y+n,x+n));slots.append(1 if j>=rings-3 else 0)
# cap triangles
v.append((0,0,0));bottom=len(v)-1;v.append((0,0,1.2));top=len(v)-1
for i in range(n):
    faces.append((bottom,(i+1)%n,i));slots.append(0)
    faces.append((top,(rings-1)*n+i,(rings-1)*n+(i+1)%n));slots.append(1)
data=bpy.data.meshes.new("Authored skinned sleeve mesh")
data.from_pydata(v,[],faces);data.update()
obj=bpy.data.objects.new("Textured articulated sleeve",data);bpy.context.collection.objects.link(obj)
uv=data.uv_layers.new(name="UVMap")
for p,slot in zip(data.polygons,slots):
    p.material_index=slot;p.use_smooth=True
    ids=[data.loops[k].vertex_index for k in p.loop_indices]
    seam=0 in [i%n for i in ids] and n-1 in [i%n for i in ids]
    for k in p.loop_indices:
        i=data.loops[k].vertex_index
        u=(i%n)/n if i<rings*n else .5
        if seam and i<rings*n and i%n==0:u=1.
        uv.data[k].uv=(u,(v[i][2]/1.2))
# Original fabric palette and a shallow geometric woven normal map.
im=Image.new("RGB",(64,64));normal=Image.new("RGB",(64,64));roughness=Image.new("RGB",(64,64))
for y in range(64):
    for x in range(64):
        stripe=((x//16+y//16)%2)==0
        im.putpixel((x,y),(147,81,55) if stripe else (57,103,126))
        normal.putpixel((x,y),(128+round(12*math.sin(x/64*math.tau*4)),128+round(10*math.cos(y/64*math.tau*4)),252))
        r=round(42+178*y/63);roughness.putpixel((x,y),(r,r,r))
for a,name in [(im,"fabric.png"),(normal,"fabric-normal.png"),(roughness,"fabric-roughness.png")]:a.save(out/name)
m=bpy.data.materials.new("Art-directed cloth texture")
m.use_nodes=True;t=m.node_tree.nodes;l=m.node_tree.links
bs=t.get("Principled BSDF");bs.inputs["Roughness"].default_value=.78
tex=t.new("ShaderNodeTexImage");tex.image=bpy.data.images.load(str((out/"fabric.png").resolve()));tex.image.pack();l.new(tex.outputs["Color"],bs.inputs["Base Color"])
nt=t.new("ShaderNodeTexImage");nt.image=bpy.data.images.load(str((out/"fabric-normal.png").resolve()));nt.image.colorspace_settings.name="Non-Color";nt.image.pack()
nn=t.new("ShaderNodeNormalMap");nn.inputs["Strength"].default_value=.3;l.new(nt.outputs["Color"],nn.inputs["Color"]);l.new(nn.outputs["Normal"],bs.inputs["Normal"])
rt=t.new("ShaderNodeTexImage");rt.image=bpy.data.images.load(str((out/"fabric-roughness.png").resolve()));rt.image.colorspace_settings.name="Non-Color";rt.image.pack();l.new(rt.outputs["Color"],bs.inputs["Roughness"])
metal=bpy.data.materials.new("Original metal cuff");metal.use_nodes=True;mb=metal.node_tree.nodes.get("Principled BSDF")
mb.inputs["Base Color"].default_value=(.25,.20,.10,1);mb.inputs["Metallic"].default_value=.92;mb.inputs["Roughness"].default_value=.26
data.materials.append(m);data.materials.append(metal)
# The two real bones have smooth overlapping vertex weights and a clip.
arm=bpy.data.armatures.new("Original two-joint armature");rig=bpy.data.objects.new("Authored sleeve rig",arm);bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
root=arm.edit_bones.new("Root");root.head=(0,0,0);root.tail=(0,0,.6)
tip=arm.edit_bones.new("Tip");tip.head=(0,0,.6);tip.tail=(0,0,1.2);tip.parent=root;tip.use_connect=True
bpy.ops.object.mode_set(mode="OBJECT")
g0=obj.vertex_groups.new(name="Root");g1=obj.vertex_groups.new(name="Tip")
for i,(_,_,z) in enumerate(v):
    f=max(0,min(1,(z-.43)/.34));f=f*f*(3-2*f)
    g0.add([i],1-f,"REPLACE");g1.add([i],f,"REPLACE")
obj.parent=rig;mod=obj.modifiers.new("Real deformation","ARMATURE");mod.object=rig
bone=rig.pose.bones["Tip"];bone.rotation_mode="XYZ"
for frame,angle in [(1,0),(13,.65),(25,-.25),(37,0)]:
    bone.rotation_euler.x=angle;bone.keyframe_insert(data_path="rotation_euler",frame=frame)
bpy.context.scene.frame_start=1;bpy.context.scene.frame_end=37;bpy.context.scene.render.fps=24;bpy.context.scene.frame_set(1)
bpy.ops.export_scene.gltf(filepath=str((out/"animated-sleeve.glb").resolve()),export_format="GLB",export_animations=True)
print("Original rigged textured GLB",out/"animated-sleeve.glb",flush=True)
