"""Actual Native.describe-produced ordinary shaped terrain, rendered and ray-tested in Cycles."""
import json,os,sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
p=Path(os.environ.get('SHAPED_LAND_OUT','/tmp/riptide-shaped-land'));j=json.loads((p/'native.json').read_text());manifest=json.loads((p/'manifest.json').read_text());j['glb']=str(p/'terrain.glb');j['samples']=10
w=World();from mathutils import Vector
w.sc.render.threads_mode='FIXED';w.sc.render.threads=3
r=w.frame(j,p/'native.png');b=w.bpy;land=b.data.objects.get('Land');assert land and land.type=='MESH';assert not b.data.objects.get('floor')
assert b.data.objects.get('Ground beyond') and b.data.objects.get('Water')
inv=land.matrix_world.inverted();hit,co,normal,idx=land.ray_cast(inv@Vector((0,4,100)),inv.to_3x3()@Vector((0,0,-1)))
assert hit;actual=(land.matrix_world@co).z;expected=manifest['height'];assert abs(actual-expected)<.051,(actual,expected)
ptr=land.as_pointer();g=w.bpy.data.objects.get('Land').data.as_pointer();w.frame(j,p/'native-revisit.png');assert b.data.objects.get('Land').as_pointer()==ptr and b.data.objects.get('Land').data.as_pointer()==g
A=np.array(Image.open(p/'native.png').convert('RGB'));B=np.array(Image.open(p/'native-revisit.png').convert('RGB'));assert np.max(np.abs(A.astype(int)-B.astype(int)))<=1
floor={**j,'world':{**j['world'],'ground':'floor','shapedLand':False,'sky':'studio'},'glb':None,'width':96,'height':64,'samples':2};w.frame(floor,p/'normal-floor.png');assert b.data.objects.get('Land') is None and b.data.objects.get('Water') is None and b.data.objects.get('floor') is not None
print('PASS actual native shaped terrain height',actual,'expected',expected,'paint/water, retained import and independent ground switch',r,flush=True)
