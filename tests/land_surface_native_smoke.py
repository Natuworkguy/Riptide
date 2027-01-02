"""Actual native render of the same photo/height asset and portable reopen."""
import json,os,sys,time,resource
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
p=Path(os.environ.get('LAND_SURFACE_OUT','/tmp/riptide-land-surface-photo'));start=time.perf_counter()
w=World();w.sc.render.threads_mode='FIXED';w.sc.render.threads=3
for k in ['job','openedJob']:
 j=json.loads((p/f'{k}.json').read_text());j['glb']=str(p/f'{k}.glb');j.update(samples=16 if j['width']<=320 else 24)
 result=w.frame(j,p/f'{k}-native.png')
 land=w.bpy.data.objects.get('Land');assert land
 mat=land.data.materials[0];tex=next((n for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'),None);assert tex and tex.image
 assert not any(n.name=='Riptide rock microstructure' for n in mat.node_tree.nodes), 'unpainted photographic image must not allocate rock relief'
 print(k,'native texture',list(tex.image.size),tex.image.name,'vertices',len(land.data.vertices),result,flush=True)
A=np.array(Image.open(p/'job-native.png').convert('RGB'));B=np.array(Image.open(p/'openedJob-native.png').convert('RGB'))
assert np.max(np.abs(A.astype(int)-B.astype(int)))<=1
if A.shape[1]<=320:
 h,w=A.shape[:2];a,b,c,d=[A[y,x].astype(int) for y,x in [(h//4,w//4),(h//4,3*w//4),(3*h//4,w//4),(3*h//4,3*w//4)]]
 assert a[0]>a[1]+20 and b[1]>b[0]+20 and c[2]>c[0]+20 and min(d[:2])>d[2]+15,(a,b,c,d)
print('PASS native image source, reopened rendered frame repeat ≤1 LSB; elapsed',time.perf_counter()-start,'peak KiB',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,flush=True)
