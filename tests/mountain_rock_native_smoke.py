"""Exact CC0 scalar tile, real native material graph, scoped texture release."""
import sys,json,subprocess,hashlib,tempfile
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import mountain_rock
raw,span=mountain_rock.read();assert raw.shape==(256,256,4) and span==1.5
assert all(np.ptp(raw[:,:,i])>20 for i in range(3));assert raw[:,:,2].mean()<240
js="global.window={};require('./static/mountain-rock-texture.js');process.stdout.write(Buffer.from(window.RiptideMountainRock.base64,'base64'))"
a=subprocess.check_output(['node','-e',js],cwd=Path(__file__).resolve().parents[1]);assert a==raw.tobytes()
w=World();b=w.bpy;foreign=b.data.materials.new('land');o={'peaks':900,'snow':88,'groundColor':'#4d6a2c'}
m=w.land_material(o);assert m!=foreign;im=w._mountain_rock_tile;ptr=im.as_pointer();assert list(im.size)==[256,256] and im.colorspace_settings.name=='Non-Color'
nodes=m.node_tree.nodes;scan=nodes['Rock 06 scanned microstructure'];assert scan.image==im and scan.projection=='BOX';assert nodes['Terrain and rock scan combined relief'].inputs['Height'].is_linked and nodes['Terrain and rock scan combined relief'].outputs['Normal'].is_linked
assert mountain_rock.image(w).as_pointer()==ptr
w.release_land_material();assert w._mountain_rock_tile is None and w._mountain_land_material is None and b.data.materials.get('land')==foreign
w.land_material(o)
with tempfile.TemporaryDirectory() as tmp:
    job={'world':{'ground':'floor','sky':'studio','groundColor':'#555555','filmResponse':'agx'},'camera':{'pos':[0,2,2],'dir':[0,-.5,-1],'up':[0,1,0],'fov':50},'quality':'draft','width':96,'height':64,'samples':2}
    w.frame(job,Path(tmp)/'floor.png')
assert w._mountain_rock_tile is None and w._mountain_land_material is None and b.data.materials.get('land')==foreign
print('PASS: exact shared photo-scalar bytes, actual native triplanar material and scoped texture lifecycle')
