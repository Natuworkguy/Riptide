"""Actual Cycles frames of ordinary meadow source meshes under animated wind."""
import sys,tempfile,os
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import flora
w=World();b=w.bpy
sc=w.sc;sc.render.threads_mode='FIXED';sc.render.threads=3;sc.render.resolution_x=256;sc.render.resolution_y=144;sc.render.resolution_percentage=100;sc.cycles.samples=12;sc.render.image_settings.file_format='PNG'
o={'ground':'floor','groundColor':'#40532b','sky':'day','sunEl':30,'sunAz':10,'sunPower':100,'clouds':0,'filmResponse':'agx','exposure':0}
w.sky(o);w.film_response(o);w.plain_ground(o);w.camera({'pos':[0,.27,1.25],'dir':[0,.08,-1],'up':[0,1,0],'fov':40,'focus':1,'dof':0},256,144)
def make():
 mat=w.grass_material();return [w.library_object(f'tuft{level*8+i:02d}',flora.grass_clump(60+i,segments=s,stride=st),mat) for level,(s,st) in enumerate(((6,1),(3,3),(2,7))) for i in range(8)]
k=w.mountain_sources('grass',make);w.scatter('grass',k,np.array([[(i-3.5)*.13,0.,.005] for i in range(8)]),np.zeros((8,3)),np.ones(8),np.arange(8,dtype=int))
ids=tuple(ob.data.as_pointer() for ob in k)
def coords():
 out=[]
 for ob in k:
  a=np.empty(len(ob.data.vertices)*3,np.float32);ob.data.vertices.foreach_get('co',a);out.append(a.reshape(-1,3))
 return out
out=Path(os.environ.get('MOUNTAIN_WIND_OUT',tempfile.mkdtemp()));out.mkdir(parents=True,exist_ok=True)
def frame(name,t,wind):
 w.animate_grass(t,wind);sc.render.filepath=str(out/(name+'.png'));b.ops.render.render(write_still=True);assert ids==tuple(ob.data.as_pointer() for ob in k);return np.array(Image.open(sc.render.filepath).convert('RGB'))
rest=coords();still=frame('still',0,0);gust=frame('gust',.7,20);bend=coords();assert any(not np.array_equal(a,c) for a,c in zip(rest,bend))
for a,c in zip(rest,bend):
 roots=a[:,2]==0;assert np.array_equal(a[roots],c[roots]);assert np.max(np.abs(a-c))<.25
other=frame('other',1.3,20);again=frame('gust-again',.7,20);bend2=coords();assert all(np.array_equal(a,c) for a,c in zip(bend,bend2));assert np.max(np.abs(gust.astype(int)-again.astype(int)))<=1
returned=frame('restored',1.3,0);assert all(np.array_equal(a,c) for a,c in zip(rest,coords()));assert np.max(np.abs(still.astype(int)-returned.astype(int)))<=1
changed=int(np.any(gust!=other,axis=2).sum());assert changed>50
rest_bytes=sum(a.nbytes for a in w._grass_wind_state[1]);assert rest_bytes<1024*1024
print('PASS actual native moving grass; changed pixels',changed,'immutable rest bytes',rest_bytes,'exact source geometry revisit and zero wind restored',flush=True)
w.clear('grass');w.release_mountain_sources();assert w._grass_wind_state is None
