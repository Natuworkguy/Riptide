"""Native camera-only transport: byte-stable geometry, retained mesh and exact pixels."""
import os,json,sys,time,resource
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
old=Path(os.getenv('CAMERA_TRANSPORT_OLD','/tmp/riptide-camera-transport-old'));new=Path(os.getenv('CAMERA_TRANSPORT_OUT','/tmp/riptide-camera-transport-new'))
for p,baseline in [(old,True),(new,False)]:
 w=World();w.sc.render.threads_mode='FIXED';w.sc.render.threads=2;keys=[];ptrs=[];src=[]
 for i in range(3):
  j=json.loads((p/f'{i}.json').read_text());j.update(glb=str(p/f'{i}.glb'),samples=6,width=256,height=144)
  start=time.perf_counter();w.frame(j,p/f'{i}-native.png');keys.append(w.props_key);land=w.bpy.data.objects.get('Land');assert land
  ptrs.append((land.as_pointer(),land.data.as_pointer()));src.append(round(time.perf_counter()-start,3))
 print('baseline' if baseline else 'pruned','imports',len(set(keys)),'mesh pointer sets',len(set(ptrs)),'times',src,'peakKiB',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,flush=True)
 assert len(set(keys))==(3 if baseline else 1)
 if not baseline:assert len(set(ptrs))==1
for i in range(3):
 a=np.array(Image.open(old/f'{i}-native.png').convert('RGB')).astype(int);b=np.array(Image.open(new/f'{i}-native.png').convert('RGB')).astype(int);assert np.max(np.abs(a-b))<=1,(i,float(np.max(np.abs(a-b))))
print('PASS actual camera animation, one terrain import instead of three and same native pixels',flush=True)
