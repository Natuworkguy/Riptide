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
settings={'glacierRelief':'surveyed','peaks':930,'snow':55,'groundColor':'#87b1c5','filmResponse':'agx','exposure':.18}
glacier.build(w,settings)
obj=bpy.data.objects['glacier-ground']
assert len(obj.data.vertices)==(glacier.N+1)**2
assert bpy.data.images.get("glacier-photo-grain") is not None
assert len(obj.data.color_attributes['IceColor'].data)==len(obj.data.vertices)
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
near=render('native-ice-close',[0,float(glacier.height(0,7,settings))+1.75,7],[0,float(glacier.height(0,5.8,settings)),5.8])
far=render('native-mountain-reveal',[.15,float(glacier.height(.15,-4,settings))+1.75,-4],[0,750,-1800])
assert np.mean(np.abs(near-far))>.02
glacier.build(w,{**settings,'peaks':600})
assert len([o for o in bpy.data.objects if o.name.startswith('glacier-ground')])==1
print('PASS native Cycles terrain, ice color/bump, camera change, rebuild and pixel variation',flush=True)
