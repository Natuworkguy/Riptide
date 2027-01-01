"""Real Blender glTF lifecycle and same-quality render check.

Run blender -b -t 4 --python tests/native_resource_smoke.py .
Set RIPTIDE_BASELINE=1 to record the old behavior without bounded-count assertions.
The worker's actual import and clear routines run in an isolated Blender scene.
"""
import os
import sys
import tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))

import bpy
import numpy as np
from native.world import World

def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    w=World.__new__(World)
    w.bpy=bpy
    w.sc=bpy.context.scene
    w.col=w.sc.collection
    w.props=[]
    w.keys={}
    return w

def counts():
    d=bpy.data
    return {k:(sum(im.type!='RENDER_RESULT' for im in d.images) if k=='images' else len(getattr(d,k))) for k in ['objects','meshes','materials','images','actions','armatures']}

def generate(path, i):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.mesh.primitive_cube_add(size=100)
    obj=bpy.context.object
    obj.name='Cube'
    obj.data.name='Pose mesh'
    obj.data.vertices[0].co.x += i*.1
    mat=bpy.data.materials.new('Material')
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    image=bpy.data.images.new('Fixture texture',width=64,height=64,alpha=True)
    pixels=np.ones(64*64*4,dtype=np.float32)
    pixels[0::4]=.25+i*.01
    pixels[1::4]=.45
    pixels[2::4]=.8
    image.pixels.foreach_set(pixels)
    image.pack()
    tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image
    mat.node_tree.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
    obj.data.materials.append(mat)
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_cameras=False,export_lights=False)

def image(w,path):
    from mathutils import Vector
    sc=w.sc
    sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=4;sc.cycles.use_denoising=False
    sc.render.resolution_x=128;sc.render.resolution_y=128;sc.render.resolution_percentage=100
    sc.render.image_settings.file_format='PNG'
    if not sc.camera:
        cam=bpy.data.objects.new('Camera',bpy.data.cameras.new('Camera'));sc.collection.objects.link(cam);sc.camera=cam
        cam.location=(3,-4,2.8);cam.rotation_euler=(-Vector(cam.location)).to_track_quat('-Z','Y').to_euler()
        sun=bpy.data.objects.new('Sun',bpy.data.lights.new('Sun','SUN'));sc.collection.objects.link(sun)
        sun.rotation_euler=(.4,-.3,.1);sun.data.energy=2
        sc.world=bpy.data.worlds.new('Test sky');sc.world.use_nodes=True
        sc.world.node_tree.nodes.get('Background').inputs[1].default_value=.4
    sc.render.filepath=str(path);bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(str(path),check_existing=False)
    arr=np.empty(128*128*4,np.float32);im.pixels.foreach_get(arr);bpy.data.images.remove(im)
    return arr

with tempfile.TemporaryDirectory() as tmp:
    tmp=Path(tmp)
    paths=[tmp/f'pose{i}.glb' for i in range(12)]
    for i,path in enumerate(paths): generate(path,i)
    w=setup()
    # Persistent unrelated geometry and cache must not be deleted by scoped reclamation.
    kept=bpy.data.meshes.new('library geometry')
    unrelated=bpy.data.images.new('unrelated cache',32,32)
    baseline=counts()
    snapshots=[]
    for i,path in enumerate(paths+[paths[0]]):
        w.import_props(path,{'scale':.01,'lift':0})
        snapshots.append(counts())
        if i==0:
            first=image(w,tmp/'before.png')
        if i==len(paths):
            last=image(w,tmp/'after.png')
    print('ID_COUNTS',baseline,snapshots[0],snapshots[-1],flush=True)
    assert np.array_equal(first,last),'same-quality repeated first pose must render pixel-identically'
    if os.environ.get('RIPTIDE_BASELINE')!='1':
        # Same content retains the exact live mesh; a changed tile under the
        # same key invalidates the material cache even if the GLB is identical.
        w.import_props(paths[0],{'scale':.01,'lift':0},{'tiles':{'fixture':'first'}})
        active=next(ob for ob in w.props if ob.type=='MESH')
        w.import_props(paths[0],{'scale':.01,'lift':0},{'tiles':{'fixture':'first'}})
        assert next(ob for ob in w.props if ob.type=='MESH')==active
        w.import_props(paths[0],{'scale':.01,'lift':0},{'tiles':{'fixture':'second'}})
        assert next(ob for ob in w.props if ob.type=='MESH')!=active
        assert w.tiles=={},'packed image payload should not remain in Python'
    # Regenerate a large floor-like mesh several times and verify old data clears.
    for i in range(8):
        w.clear('test-ground')
        me=bpy.data.meshes.new('test-ground')
        ob=bpy.data.objects.new('test-ground',me);w.col.objects.link(ob)
    print('GROUND_MESHES',sum(m.name.startswith('test-ground') for m in bpy.data.meshes),flush=True)
    assert bpy.data.meshes.get(kept.name)==kept and bpy.data.images.get(unrelated.name)==unrelated
    if os.environ.get('RIPTIDE_BASELINE')!='1':
        for k in ('meshes','materials','images','armatures','actions'):
            assert snapshots[-1][k]<=snapshots[0][k]+1,(k,snapshots)
        assert sum(m.name.startswith('test-ground') for m in bpy.data.meshes)==1
        w.import_props(None,{})
        assert not w.props
        assert counts()['meshes']<=baseline['meshes']+1,counts()
        assert counts()['images']<=baseline['images'],counts()
    print('PASS exact repeated-pose pixels, resource bounds, unrelated library preserved',flush=True)
