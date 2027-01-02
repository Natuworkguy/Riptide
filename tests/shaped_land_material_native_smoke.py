"""Real Cycles render of the corresponding ordinary painted terrain."""
import os,json,sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
p=Path(os.environ.get('LAND_MATERIAL_OUT','/tmp/riptide-land-material-new'));baseline=os.environ.get('BASELINE')=='1'
w=World();w.sc.render.threads_mode='FIXED';w.sc.render.threads=3
for kind in ['rock'] if baseline else ['rock','grass']:
 j=json.loads((p/f'{kind}.json').read_text());j.update(samples=24,glb=str(p/f'{kind}.glb'))
 w.frame(j,p/f'{kind}-native.png')
 land=w.bpy.data.objects.get('Land');mat=land.data.materials[0];names=[a.name for a in land.data.attributes]
 print(kind,'attrs',names,'material',mat.name,flush=True)
 if not baseline:
  attr=next((a for a in land.data.attributes if a.name.lower()=='_land_rock'),None);assert attr
  scan=mat.node_tree.nodes.get('Riptide rock microstructure');assert scan and scan.image
  from native import mountain_rock
  expected,_=mountain_rock.read();pixels=np.empty(expected.size,np.float32);scan.image.pixels.foreach_get(pixels)
  assert np.max(np.abs(np.rint(pixels*255).astype(int)-expected.ravel().astype(int)))==0
  print('source image exact',scan.image.name,'users',scan.image.users,flush=True)
if not baseline:
 old=scan.image
 floor={**j,'world':{**j['world'],'ground':'floor','shapedLand':False,'sky':'studio'},'glb':None,'width':96,'height':64,'samples':2}
 w.frame(floor,p/'floor.png');assert not any(im.name.startswith('tile-shaped-land-rock-06') for im in w.bpy.data.images)
 print('scoped tile released on ordinary ground switch',flush=True)
