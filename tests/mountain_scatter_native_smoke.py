"""Actual Blender scatter lifecycle, including foreign name collision.
Optionally exercises real full mountain grass with an existing erosion cache.
"""
import sys,tempfile,os,json
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World

w=World();b=w.bpy
base_groups=len(b.data.node_groups);base_collections=len(b.data.collections)
foreign=b.data.objects.new('grass-user-object',b.data.meshes.new('grass-user-object'));w.col.objects.link(foreign)
calls=0
def source():
    global calls
    calls+=1;me=b.data.meshes.new('fixture-tuft');me.from_pydata([(0,0,0),(.1,0,0),(0,0,.2)],[],[(0,1,2)]);ob=b.data.objects.new('fixture-tuft',me);w.lib.objects.link(ob)
    mat=b.data.materials.new('fixture-tuft-material');me.materials.append(mat)
    return [ob]
for i in range(8):
    kinds=w.mountain_sources('grass',source);assert calls==1
    ob=w.scatter('grass',kinds,np.array([[i,0,0.],[i,1,0.]]),np.zeros((2,3)),np.ones(2),np.zeros(2,int))
    assert len(ob.data.vertices)==2 and len(b.data.node_groups)==base_groups+1 and len(b.data.collections)==base_collections+1
    w.clear('grass')
    assert len(b.data.node_groups)==base_groups and len(b.data.collections)==base_collections
    assert b.data.objects.get('grass-user-object')==foreign and b.data.objects.get('fixture-tuft')==kinds[0]
assert calls==1
w.release_mountain_sources();assert b.data.objects.get('fixture-tuft') is None and b.data.materials.get('fixture-tuft-material') is None
assert b.data.objects.get('grass-user-object')==foreign
if os.environ.get('MOUNTAIN_REAL_GRASS')=='1':
    o={'ground':'mountains','peaks':900,'road':7,'snow':62,'trees':0,'groundColor':'#4d6a2c'};cam=(1300.,190.56,-2100.)
    w.grass(o,cam,(1.,0.,0.));a=w._mountain_scatters['grass'][0];pa=a.as_pointer();kinds=[k.as_pointer() for k in w._mountain_sources['grass']]
    coords=np.empty(len(a.data.vertices)*3,np.float32);a.data.vertices.foreach_get('co',coords);x0=coords.reshape(-1,3)[:,0];assert len(x0)>0 and float(x0.mean())>cam[0]
    w.grass(o,cam,(1.,0.,.05));assert w._mountain_scatters['grass'][0].as_pointer()==pa
    w.grass(o,cam,(-1.,0.,0.));c=w._mountain_scatters['grass'][0];coords=np.empty(len(c.data.vertices)*3,np.float32);c.data.vertices.foreach_get('co',coords);x1=coords.reshape(-1,3)[:,0]
    assert len(x1)>0 and float(x1.mean())<cam[0] and [k.as_pointer() for k in w._mountain_sources['grass']]==kinds
    assert len([a for a in b.data.node_groups if a.name.startswith('grass')])==1 and len([a for a in b.data.collections if a.name.startswith('grass-kinds')])==1
    print('actual pan grass distribution',len(x0),float(x0.mean()),len(x1),float(x1.mean()),flush=True)
    # Normal frame/ground switch must release the active grass cache and source shapes.
    job={'world':{'ground':'floor','sky':'studio','groundColor':'#555555','filmResponse':'agx'},'camera':{'pos':[0,2,2],'dir':[0,-.5,-1],'up':[0,1,0],'fov':50},'quality':'draft','width':96,'height':64,'samples':2}
    with tempfile.TemporaryDirectory() as t:w.frame(job,Path(t)/'floor.png')
    assert not w._mountain_scatters and not w._mountain_sources and w.grass_at is None and b.data.objects.get('grass-user-object')==foreign
print('PASS: actual scatter replacement, source reuse/release, scoped ownership',flush=True)
