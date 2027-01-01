"""Render the production Cycles participating_air method with actual geometry.
Run: blender -b -t 6 --python tests/volumetric_native_smoke.py
Set RIPTIDE_SMOKE_OUT to retain comparisons in an explicit output folder.
Uses a separate scene and no user project. Works without OIDN; low sample images
are intentionally noisy and this is not a full native worker integration test.
"""
import sys, math, os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import bpy
from mathutils import Vector
from native.world import World, srgb
import tempfile
out=Path(os.environ.get('RIPTIDE_SMOKE_OUT') or tempfile.mkdtemp(prefix='riptide-volume-'));out.mkdir(parents=True,exist_ok=True)
# Build the study as independent editable objects in the actual native world.
# Debian Blender was compiled without the Cycles denoiser enum required
# by Riptide's normal setup. Instantiate the test scene and call the production
# participating_air method unchanged through actual Cycles.
bpy.ops.wm.read_factory_settings(use_empty=True)
w=World.__new__(World); w.bpy=bpy
sc=w.sc=bpy.context.scene; sc.render.engine="CYCLES"
sc.world=bpy.data.worlds.new("test world")
w.col=bpy.data.collections.new("test world collection");sc.collection.children.link(w.col)
w.cam=bpy.data.objects.new("camera",bpy.data.cameras.new("camera"))
sc.collection.objects.link(w.cam);sc.camera=w.cam
sc.view_settings.view_transform="AgX"
sc.view_settings.look="AgX - Medium High Contrast"
sc.render.resolution_x=640
sc.render.resolution_y=360
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.cycles.samples=12
sc.cycles.use_denoising=False
sc.cycles.device='CPU'
sc.cycles.volume_bounces=2
sc.render.threads_mode='FIXED'
sc.render.threads=6
sc.view_settings.exposure=0
sc.world.use_nodes=True
sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.02,.027,.035,1)
sc.world.node_tree.nodes.get('Background').inputs[1].default_value=.3
mats={}
def mat(name,color,rough=.65):
 if name in mats: return mats[name]
 m=bpy.data.materials.new(name); m.use_nodes=True
 n=m.node_tree.nodes; p=n.get('Principled BSDF');p.inputs['Base Color'].default_value=srgb(color);p.inputs['Roughness'].default_value=rough
 tex=n.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=90;tex.inputs['Detail'].default_value=3
 bump=n.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.18;bump.inputs['Distance'].default_value=.013
 m.node_tree.links.new(tex.outputs['Fac'],bump.inputs['Height']);m.node_tree.links.new(bump.outputs['Normal'],p.inputs['Normal'])
 mats[name]=m;return m
def box(name,at,size,color,kind='plaster',bevel=.015):
 bpy.ops.mesh.primitive_cube_add(size=1,location=(at[0],-at[2],at[1]))
 o=bpy.context.object;o.name=name;o.dimensions=(size[0],size[2],size[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 o.data.materials.append(mat(kind+color,color,.55 if kind=='wood' else .78))
 if bevel:mod=o.modifiers.new('Gently bevel real edges','BEVEL');mod.width=bevel;mod.segments=3; o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
 return o
box('Floor',(0,-.12,0),(8,.24,10),'#4e4941','wood')
box('Ceiling',(0,4.15,0),(8,.3,10),'#716d61')
box('Left wall',(-4,2,0),(.25,4,10),'#635f56')
box('Right wall',(4,2,0),(.25,4,10),'#635f56')
box('Upper wall',(0,3.65,-3.55),(8,1.1,.25),'#93897a')
box('Lower wall',(0,.36,-3.55),(8,.72,.25),'#93897a')
box('Left panel',(-3.3,2,-3.55),(1.4,2.6,.25),'#93897a')
box('Right panel',(1.95,2,-3.55),(4.1,2.6,.25),'#93897a')
bars=[]
for i,x in enumerate([-2.62,-1.35,-.08]):bars.append(box('Mullion'+str(i),(x,2,-3.56),(.1,2.6,.2),'#37302b','wood'))
for i,y in enumerate([.75,1.5,2.25,3.28]):bars.append(box('Transom'+str(i),(-1.35,y,-3.56),(2.6,.12,.22),'#37302b','wood'))
box('Window sill',(-1.35,.72,-3.45),(2.75,.13,.5),'#554332','wood')
box('Writing table',(.4,.85,-.1),(1.65,.1,.82),'#6f4428','wood')
for i,x in enumerate([-.35,1.15]):
 for j,z in enumerate([-.46,.26]):box(f'Leg{i}{j}',(x,.4,z),(.095,.8,.095),'#6f4428','wood')
box('Book cover',(.15,.929,-.15),(.36,.038,.26),'#4c211e','wood',.004)
box('Book pages',(.15,.956,-.15),(.349,.027,.247),'#d6c5a7','paper',.002)
# A real green lamp with area light pointing onto the desk.
def cylinder(name,at,r1,r2,depth,color,rough=.4):
 bpy.ops.mesh.primitive_cone_add(vertices=64,radius1=r1,radius2=r2,depth=depth,location=(at[0],-at[2],at[1]))
 o=bpy.context.object;o.name=name;o.data.materials.append(mat(name,color,rough))
 for f in o.data.polygons:f.use_smooth=True
 return o
cylinder('Lamp base',(-.23,.93,-.42),.14,.12,.04,'#b18c49',.25)
cylinder('Lamp stem',(-.23,1.12,-.42),.034,.034,.36,'#a89969',.3)
cylinder('Green shade',(-.23,1.38,-.42),.19,.095,.24,'#405941',.42)
cylinder('Cup',(.83,1.005,-.15),.08,.09,.19,'#ad6246',.32)
def light(name,kind,at,target,energy,color,angle=36):
 d=bpy.data.lights.new(name,kind);d.energy=energy;d.color=color
 if kind=='SPOT':d.spot_size=math.radians(angle*2);d.spot_blend=.3;d.shadow_soft_size=.045
 if kind=='AREA':d.size=.25
 o=bpy.data.objects.new(name,d);sc.collection.objects.link(o);o.location=(at[0],-at[2],at[1]);o.rotation_euler=(Vector((target[0],-target[2],target[1]))-o.location).to_track_quat('-Z','Y').to_euler()
 return o
light('Window studio source','SPOT',(-2.5,4.9,-7),(-.4,.5,2.3),4500,(1,.91,.78))
light('Warm practical','AREA',(-.23,1.28,-.42),(-.12,.9,-.30),25,(1,.64,.28))
pos=(1.1,-4.6,1.65);w.cam.location=pos
w.cam.rotation_euler=(Vector((-.55,0,1.65))-w.cam.location).to_track_quat('-Z','Y').to_euler()
w.cam.data.lens=30
for name,volume,remove in [("native-on",56,False),("native-off",0,False),("native-unblocked",56,True)]:
 for ob in bars:ob.hide_render=remove
 active=w.participating_air(dict(volume=volume,volumeReach=15,volumeAnisotropy=48),pos)
 assert active==bool(volume)
 sc.render.filepath=str(out/(name+'.png'));bpy.ops.render.render(write_still=True)
 if name=="native-on": bpy.ops.wm.save_as_mainfile(filepath=str(out/"Cinematic window study.blend"))
 print('RENDERED',name,flush=True)
for ob in bars:ob.hide_render=False
w.participating_air(dict(volume=56,volumeReach=15,volumeAnisotropy=48),pos)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Cinematic window study.blend'))
