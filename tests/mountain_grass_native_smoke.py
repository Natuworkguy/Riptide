"""Actual evaluated Blender LOD objects and optional moving meadow geometry."""
import sys,os
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import flora,resources
w=World();b=w.bpy;m=b.data.materials.new('fixture')
k=[w.library_object(f'tuft{level*8+i:02d}',flora.grass_clump(60+i,segments=s,stride=st),m)
   for level,(s,st) in enumerate(((6,1),(3,3),(2,7))) for i in range(8)]
ob=w.scatter('grass',k,np.array([[0.,0,0],[2.,0,0],[4.,0,0]]),np.zeros((3,3)),np.ones(3),np.array([0,8,16]));deps=b.context.evaluated_depsgraph_get()
ins=[(round(i.matrix_world.translation.x,2),i.object.original.name,len(i.object.data.polygons)) for i in deps.object_instances if i.is_instance and i.parent.original==ob]
assert sorted(ins)==[(0.,'tuft00',672),(2.,'tuft08',114),(4.,'tuft16',32)],ins
w.clear('grass');resources.remove_generated_meshes(b,k);b.data.materials.remove(m,do_unlink=False);print('Actual geometry-node instance LOD indices',ins,flush=True)
if os.environ.get('MOUNTAIN_REAL_GRASS')=='1':
    o={'ground':'mountains','peaks':900,'road':7,'snow':62,'trees':0,'groundColor':'#4d6a2c'};cam=(1300.,190.56,-2100.);look=(.84,0.,-.54)
    def snap(cam):
        w.grass(o,cam,look);g=w._mountain_scatters['grass'][0].data;n=len(g.vertices);co=np.empty(n*3,np.float32);g.vertices.foreach_get('co',co);co=co.reshape(-1,3)
        which=np.empty(n,np.int32);rot=np.empty(n*3,np.float32);size=np.empty(n,np.float32)
        for a,field,dst in [('which','value',which),('rot','vector',rot),('scale','value',size)]:g.attributes[a].data.foreach_get(field,dst)
        kinds=w._mountain_sources['grass'];faces=sum(len(k.data.polygons)*int((which==i).sum()) for i,k in enumerate(kinds));print('actual clumps/source archetypes/effective faces',n,len(kinds),faces,flush=True)
        return co,which,rot.reshape(-1,3),size
    A=snap(cam);B=snap((cam[0]+32,cam[1],cam[2]));key=lambda pts:np.rec.fromarrays([pts[:,0],pts[:,1]],names='x,z');_,ai,bi=np.intersect1d(key(A[0]),key(B[0]),return_indices=True)
    assert len(ai)>.65*min(len(A[0]),len(B[0]))
    assert np.array_equal(A[0][ai],B[0][bi]) and np.array_equal(A[1][ai]%8,B[1][bi]%8)
    assert np.array_equal(A[2][ai],B[2][bi]) and np.array_equal(A[3][ai],B[3][bi])
    print('Actual persistent world-space clumps across moved camera',len(ai),flush=True)
print('PASS: actual ordered LOD instance selection and stable source geometry',flush=True)
