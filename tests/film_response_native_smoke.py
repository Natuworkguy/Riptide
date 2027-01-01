"""Real Cycles neutral/legacy HDR chip chart comparison in a disposable scene.
Run blender -b -t 4 --python tests/film_response_native_smoke.py.
"""
import os
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import bpy
from native.world import World
from mathutils import Vector

out=Path(os.getenv('RIPTIDE_SMOKE_OUT','/tmp/riptide-film-response'))
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
w=World.__new__(World)
sc=w.sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.device='CPU'
sc.cycles.samples=8
sc.cycles.use_denoising=False
sc.render.resolution_x=384
sc.render.resolution_y=192
sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.render.film_transparent=False
sc.world=bpy.data.worlds.new('Dark studio')
sc.world.use_nodes=True
sc.world.node_tree.nodes.get('Background').inputs[1].default_value=0
cam=bpy.data.objects.new('Chart camera',bpy.data.cameras.new('Chart camera'))
sc.collection.objects.link(cam)
sc.camera=cam
cam.location=(0,0,6)
cam.rotation_euler=(Vector((0,0,0))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=8
# Neutral and coloured scene-linear emission swatches, from midtones into HDR.
for y,col in ((.65,(.18,.18,.18,1)),(-.65,(1,.08,.015,1))):
 for i,intensity in enumerate((.25,1,2,4,8,16,32)):
  bpy.ops.mesh.primitive_plane_add(size=.86,location=((i-3)*1.1,y,0))
  ob=bpy.context.object
  mat=bpy.data.materials.new(f'Emitter {i} {y}')
  mat.use_nodes=True
  n=mat.node_tree.nodes
  n.clear()
  surf=n.new('ShaderNodeOutputMaterial')
  em=n.new('ShaderNodeEmission')
  em.inputs['Color'].default_value=col
  em.inputs['Strength'].default_value=intensity
  mat.node_tree.links.new(em.outputs[0],surf.inputs['Surface'])
  ob.data.materials.append(mat)
for name,settings in [('native-original',{}),('native-neutral',{'filmResponse':'agx'}),('native-neutral-plus-one',{'filmResponse':'agx','exposure':1}),('native-original-again',{})]:
 w.film_response(settings)
 assert sc.view_settings.look==('None' if settings.get('filmResponse')=='agx' else 'AgX - Medium High Contrast')
 assert abs(sc.view_settings.exposure-(settings.get('exposure',0)-1.3))<1e-6
 sc.render.filepath=str(out/(name+'.png'))
 bpy.ops.render.render(write_still=True)
 print('RENDERED',name,flush=True)

# Read actual rendered pixels back; test the response, not just the configured
# setting. Blender loads images with their colour space, so compare values
# belonging to the same output encoding rather than assuming 8-bit values.
def read(name):
    im=bpy.data.images.load(str(out/(name+'.png')),check_existing=False)
    import numpy as np
    px=np.empty(384*192*4,dtype=np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(192,384,4)

import numpy as np
old,neutral,plus,restored=(read(x) for x in ('native-original','native-neutral','native-neutral-plus-one','native-original-again'))
assert np.array_equal(old,restored), 'legacy response leaked across renders'
assert not np.array_equal(old,neutral)
centres=[round(192+(i-3)*52.8) for i in range(7)]
assert all(np.diff(neutral[127,centres,0])>0), 'neutral highlight steps should increase'
assert plus[127,centres[2],0]>neutral[127,centres[2],0], 'one stop brighter'
# Saturated HDR red channel no longer clips at the fifth chip (8x).
assert neutral[65,centres[4],0]<old[65,centres[4],0]
print('PASS rendered neutral highlight steps, exposure shift, clipping and exact legacy restoration',flush=True)
