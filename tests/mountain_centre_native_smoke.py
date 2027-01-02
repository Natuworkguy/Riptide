"""Actual near-camera terrain, downward ray coverage and retained ring mesh."""
import sys,math
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
w=World();o={'ground':'mountains','peaks':900,'road':7,'snow':62,'trees':0,'groundColor':'#4d6a2c'};cam=(1300.,190.56,-2100.);x,y,z=cam
w.land_mesh(o,cam,0.,'draft');ob=w.bpy.data.objects['land'];ptr=ob.data.as_pointer()
assert len(ob.data.vertices)==641284 and len(ob.data.polygons)==641283
for dx,dz in [(0,0),(.05,0),(.1,.1),(.31,0),(.7,.3)]:
    hit,co,no,idx=ob.ray_cast((x+dx,-z-dz,y+100),(0,0,-1),distance=400)
    assert hit and no.z>.9,(dx,dz,hit,no)
    want=float(w.height_at([x+dx],[z+dz],o)[0]);assert abs(co.z-want)<.02,(co.z,want)
assert len(ob.data.attributes['flow'].data)==len(ob.data.vertices)
w.land_mesh(o,(x+.5,y,z+.5),math.radians(2),'draft');assert w.bpy.data.objects['land'].data.as_pointer()==ptr
print('PASS: actual near-camera centre and surrounding land rays, exact terrain height and retained mesh')
