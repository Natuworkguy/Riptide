"""Actual native output matches exact held pose and snap at next key."""
import json,sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
root=Path(sys.argv[1]);w=World();images=[]
for i,expected in enumerate((.1,.1,.9)):
    d=root/str(i);job=json.loads((d/'job.json').read_text());job.update(glb=str(d/'scene.glb'),width=320,height=240,samples=12)
    p=d/'native.png';w.frame(job,p)
    morphs=[]
    for o in w.props:
        if o.type=='MESH' and o.data.shape_keys:
            morphs.append({k.name:k.value for k in o.data.shape_keys.key_blocks if k.name!='Basis'})
    assert morphs and all(abs(m['customAccent']-expected)<1e-6 for m in morphs)
    with Image.open(p) as im:images.append(im.convert('RGB').copy())
assert images[0].tobytes()==images[1].tobytes()
assert images[0].tobytes()!=images[2].tobytes()
print('PASS exact held native pixels and distinct next pose.')
