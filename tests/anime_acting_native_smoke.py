"""Render the actual peak hair-morph GLB exported by anime_acting_smoke.
Freeze only its morph weights in a second GLB and compare actual Cycles
images under the exact same camera, lighting and scene geometry."""
import json
import struct
import sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World

root=Path(sys.argv[1])/'follow'
source=root/'scene.glb'; data=source.read_bytes();length,kind=struct.unpack_from('<II',data,12)
assert kind==0x4e4f534a
j=json.loads(data[20:20+length]);weights=[]
for part in j.get('meshes',[])+j.get('nodes',[]):
    if 'weights'in part:
        weights+=part['weights'];part['weights']=[0.0]*len(part['weights'])
assert max(weights or [0])>.06
payload=json.dumps(j,separators=(',',':')).encode();payload+=b' '*((-len(payload))%4)
rest=data[20+length:];frozen=root/'frozen.glb'
frozen.write_bytes(struct.pack('<III',0x46546c67,2,20+len(payload)+len(rest))+struct.pack('<II',len(payload),kind)+payload+rest)
job=json.loads((root/'job.json').read_text());job.update(glb=str(source),width=480,height=270,samples=20)
w=World();w.frame(job,root/'native-cel.png')
keys=[k for o in w.props if o.type=='MESH' and o.data.shape_keys for k in list(o.data.shape_keys.key_blocks)[1:]]
assert len(keys)>=4 and max(k.value for k in keys)>.06,(len(keys),[k.value for k in keys])
assert w.sc.camera.data.dof.use_dof
peak=max(k.value for k in keys)
job['glb']=str(frozen);w.frame(job,root/'native-frozen.png')
keys=[k for o in w.props if o.type=='MESH' and o.data.shape_keys for k in list(o.data.shape_keys.key_blocks)[1:]]
assert keys and max(abs(k.value) for k in keys)<1e-6
with Image.open(root/'native-cel.png') as a,Image.open(root/'native-frozen.png') as b:
    diffs=sum(max(abs(x-y) for x,y in zip(c,d))>3 for c,d in zip(a.convert('RGB').getdata(),b.convert('RGB').getdata()))
    assert diffs>=10,diffs
print('PASS actual Cycles shape keys:',len(keys),'peak',peak,'changed rendered pixels',diffs)
