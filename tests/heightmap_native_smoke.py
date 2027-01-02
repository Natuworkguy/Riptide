"""Native rendering of the same high-altitude 16-bit terrain imported in the editor."""
import json,os,sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
p=Path(os.environ.get('HEIGHTMAP_OUT','/tmp/riptide-heightmap'))
j=json.loads((p/'native.json').read_text());m=json.loads((p/'manifest.json').read_text())
j['glb']=str(p/'terrain.glb');j['samples']=10
w=World();from mathutils import Vector
w.sc.render.threads_mode='FIXED';w.sc.render.threads=3
w.frame(j,p/'native.png');land=w.bpy.data.objects.get('Land')
assert land and not w.bpy.data.objects.get('floor')
inv=land.matrix_world.inverted()
hit,co,_,_=land.ray_cast(inv@Vector((0,0,3000)),inv.to_3x3()@Vector((0,0,-1)))
assert hit
actual=(land.matrix_world@co).z
assert abs(actual-m['height'])<.051,(actual,m)
w.frame(j,p/'native-revisit.png')
a=np.array(Image.open(p/'native.png').convert('RGB'));b=np.array(Image.open(p/'native-revisit.png').convert('RGB'))
assert np.max(np.abs(a.astype(int)-b.astype(int)))<=1
print('PASS native altitude',actual,'expected',m['height'], 'same frame within 1 LSB',flush=True)
