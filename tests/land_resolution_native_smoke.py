"""Real survey-height comparison: both native views use the exact same camera."""
import os,json,sys,time,resource
started=time.perf_counter()
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
p=Path(os.environ.get('LAND_RESOLUTION_OUT','/tmp/riptide-land-resolution-new'))
camera_path=Path(os.environ.get('LAND_RESOLUTION_CAMERA',str(p/'native.json')))
j=json.loads((p/'native.json').read_text());m=json.loads((p/'metrics.json').read_text())
j['glb']=str(p/'terrain.glb');j['camera']=json.loads(camera_path.read_text())['camera'];j['camera']['dof']=0
j['world'].update(dof=0,aperture=0,grain=0,fringe=0,bloom=0);j.update(samples=24,width=640,height=360)
w=World();from mathutils import Vector
w.sc.render.threads_mode='FIXED';w.sc.render.threads=3
r=w.frame(j,p/'native.png');land=w.bpy.data.objects.get('Land');assert land and not w.bpy.data.objects.get('floor')
inv=land.matrix_world.inverted();hit,co,_,_=land.ray_cast(inv@Vector((0,0,5000)),inv.to_3x3()@Vector((0,0,-1)));assert hit
actual=(land.matrix_world@co).z;assert abs(actual-m['radar_height'])<.051,(actual,m)
assert len(land.data.vertices)==(m['n']+1)**2,(len(land.data.vertices),m)
print('PASS survey terrain',len(land.data.vertices),'verts',actual,'center elevation',r,flush=True)
u=resource.getrusage(resource.RUSAGE_SELF);print("MEASURE",round(time.perf_counter()-started,3),"elapsed",round(u.ru_utime+u.ru_stime,3),"CPU",u.ru_maxrss,"peak KiB",flush=True)
