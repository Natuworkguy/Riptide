"""Render production glacier geometry/material via Cycles in a clean test scene.
The standalone smoke uses a plain sky (old Blender versions lack the worker's
multiple-scattering sky) and does not need the EXR compositing dependencies.
Run blender -b -t 4 --python tests/glacier_native_smoke.py.
"""
import math
import os
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import bpy
import numpy as np
from native import glacier
from native.world import World

out=Path(os.getenv('RIPTIDE_SMOKE_OUT','/tmp/riptide-glacier'))
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
w=World.__new__(World)
w.bpy=bpy;w.keys={}
sc=w.sc=bpy.context.scene
w.col=sc.collection
sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=12;sc.cycles.use_denoising=False
sc.render.resolution_x=480;sc.render.resolution_y=270;sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.world=bpy.data.worlds.new('Overcast test');sc.world.use_nodes=True
bg=sc.world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value=(.66,.77,1,1);bg.inputs['Strength'].default_value=.7
sun=bpy.data.objects.new('Sun',bpy.data.lights.new('Sun','SUN'));sc.collection.objects.link(sun)
sun.rotation_euler=(math.radians(40),math.radians(-28),math.radians(15));sun.data.energy=1.6;sun.data.angle=.18
w.cam=bpy.data.objects.new('Camera',bpy.data.cameras.new('Camera'))
sc.collection.objects.link(w.cam);sc.camera=w.cam
w.legacy_sensor_height=w.cam.data.sensor_height
settings={'glacierRelief':'surveyed','peaks':930,'snow':55,'groundColor':'#87b1c5','filmResponse':'agx','exposure':.18}
glacier.build(w,settings)
obj=bpy.data.objects['glacier-ground']
assert len(obj.data.vertices)>(glacier.N+1)**2
assert obj["crevasse_walls"]>0 and obj["crevasse_cells"]>0
print("CREVASSE MESH",len(obj.data.vertices),len(obj.data.polygons),obj["crevasse_walls"],obj["crevasse_cells"],flush=True)
assert bpy.data.images.get("glacier-photo-grain") is not None
assert len(obj.data.color_attributes['IceColor'].data)==len(obj.data.vertices)
assert len(obj.data.materials)==3
indices=np.empty(len(obj.data.polygons),dtype=np.int32)
obj.data.polygons.foreach_get('material_index',indices)
assert set(indices)=={0,1,2}
assert all(mat.node_tree.nodes.get('Principled BSDF') for mat in obj.data.materials)
x,y,z,up=glacier.grid(settings)
fractions=glacier.material_fractions(x,y,z,up,settings)
assert np.max(np.abs(fractions.sum(axis=-1)-1))<1e-9
glacier.build(w,settings);assert bpy.data.objects['glacier-ground']==obj
w.film_response(settings)
def render(name,pos,target):
    direction=np.array(target)-np.array(pos)
    direction/=np.linalg.norm(direction)
    w.camera({'pos':pos,'dir':list(direction),'up':[0,1,0],'fov':61.93},480,270)
    sc.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(sc.render.filepath,check_existing=False)
    pix=np.empty(480*270*4,dtype=np.float32);im.pixels.foreach_get(pix)
    bpy.data.images.remove(im)
    assert np.std(pix[::4])>.025,'render missing terrain contrast'
    return pix
near=render('native-ice-close',[0,float(glacier.surface_height(0,7,settings))+1.75,7],[0,float(glacier.surface_height(0,5.8,settings)),5.8])
far=render('native-mountain-reveal',[.15,float(glacier.surface_height(.15,-4,settings))+1.75,-4],[0,750,-1800])
assert np.mean(np.abs(near-far))>.02
# A camera actually at the crevasse lip looking into the exposed ice walls.
# Surface contact is measured on the upper ice, not the crack floor.
lip=[.22,float(glacier.surface_height(.22,4.4,settings))+.48,4.4]
aim=[.22,float(glacier.height(.22,4,settings))+.85,4.]
crack=render('native-crevasse-lip',lip,aim)
assert np.std(crack[::4])>.025

# Authored IDs with similar names are not owned by the generator.
foreign_mesh=bpy.data.meshes.new('glacier-ground-authored')
foreign_mat=bpy.data.materials.new('glacier-ice-authored')
foreign_mesh.materials.append(foreign_mat)
foreign=bpy.data.objects.new('glacier-ground-authored',foreign_mesh);w.col.objects.link(foreign)
photo=w._glacier_photo
glacier.build(w,{**settings,'peaks':600})
assert len([o for o in bpy.data.objects if o.name.startswith('glacier-ground')])==2
assert w._glacier_photo==photo
glacier.clear(w)
assert bpy.data.objects.get(foreign.name)==foreign
assert bpy.data.materials.get(foreign_mat.name)==foreign_mat
assert w._glacier_ground is None and w._glacier_photo is None
assert not any(k in w.keys for k in ['glacier'])
print('PASS native Cycles terrain, ice color/bump, camera change, rebuild and pixel variation' ,flush=True)
