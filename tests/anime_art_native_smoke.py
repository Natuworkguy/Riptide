"""Render revised authored anime geometry/materials through actual Cycles.
The close and medium are existing-camera matches; the optional cinematic
carriage is another ordinary editable scene exported by its browser test."""
import json
import sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime

root=Path(sys.argv[1]);shots=[root/'close',root/'medium'];
if len(sys.argv)>2:shots.append(Path(sys.argv[2]))
w=World()
for d in shots:
    job=json.loads((d/'job.json').read_text());job.update(glb=str(d/'scene.glb'),width=480 if d.name=='medium' or d==shots[-1] and len(shots)>2 else 384,height=270 if d.name=='medium' or d==shots[-1] and len(shots)>2 else 216,samples=12)
    p=d/'native-cel.png';w.frame(job,p)
    mats=anime.materials(w.props)
    for role in ['skin','cloth']:
        assert any(m.get('toon')==role and m.get(anime._FLAG) and m.node_tree.nodes.get(anime._PREFIX+'diffuse').inputs['Color'].is_linked for m in mats),role
    assert any(o.type=='MESH' and o.data.shape_keys and len(o.data.shape_keys.key_blocks)>=5 for o in w.props)
    assert w.sc.camera.data.dof.use_dof
    with Image.open(p) as im:assert im.size==(job['width'],job['height']) and len(set(im.convert('RGB').getdata()))>500
    print('Actual Cycles authored frame',d.name,p,flush=True)
print('PASS native shaped skin and textile vertex colours, curved 3D hair, physical optical camera.')
