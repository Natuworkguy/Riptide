"""Actual small Cycles particle render from the editor interchange format.
Run: blender -b -t 2 --python tests/particles_native_smoke.py
Set RIPTIDE_SMOKE_OUT to save the two frames. No existing projects opened.
"""
import os, sys, tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import bpy
from mathutils import Vector
from native import particles
from native.world import World
out=Path(os.environ.get("RIPTIDE_SMOKE_OUT") or tempfile.mkdtemp(prefix="particle-native-"))
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
w=World.__new__(World);w.bpy=bpy;w.sc=bpy.context.scene
sc=w.sc;sc.render.engine="CYCLES";sc.cycles.samples=4;sc.cycles.use_denoising=False;sc.cycles.device="CPU"
sc.render.resolution_x=160;sc.render.resolution_y=100;sc.render.resolution_percentage=100
sc.render.image_settings.file_format="PNG"
sc.world=bpy.data.worlds.new("Dark studio");sc.world.use_nodes=True
sc.world.node_tree.nodes['Background'].inputs[0].default_value=(.02,.025,.03,1)
w.col=bpy.data.collections.new("Particle test");sc.collection.children.link(w.col)
cam=bpy.data.objects.new("Camera",bpy.data.cameras.new("Camera"));sc.collection.objects.link(cam);sc.camera=cam
cam.location=(0,-5,1);cam.rotation_euler=(Vector((0,0,1))-cam.location).to_track_quat('-Z','Y').to_euler();bpy.context.view_layer.update()
def render(name):
    sc.render.filepath=str(out/(name+'.png'));bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(sc.render.filepath);px=list(im.pixels);bpy.data.images.remove(im);return px
blank=render("blank")
rows=[[-.3,1.1,-.1,.7,.9,1,.35,.06,1],[.25,.8,-.2,.55,.8,.25,.65,1,0]]
assert len(particles.clean(rows+[["invalid"],[0,0,0,1,1,0,1,float("nan"),0]]))==2
particles.build(w,rows)
assert len(w.particle_sprites)==2 and all(len(ob.data.vertices)==4 for ob in w.particle_sprites)
frame=render("particles")
assert max(frame)>0 and sum(abs(a-b) for a,b in zip(frame,blank))>10
particles.build(w,[])
assert not w.particle_sprites and not any(ob.name.startswith("Particle sprites") for ob in bpy.data.objects)
print("PASS: real native Cycles particle sprites render visible pixels and are removed cleanly")
