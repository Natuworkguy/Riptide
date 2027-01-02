"""Native frozen source cue mix preserves actual imported morph state."""
import json,sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
root=Path(sys.argv[1]);stats=json.loads((root/'stage.json').read_text());w=World();images=[]
for i,expected in enumerate(stats):
    d=root/str(i);job=json.loads((d/'job.json').read_text());job.update(glb=str(d/'scene.glb'),width=320,height=240,samples=12)
    p=d/'native.png';w.frame(job,p)
    morphs=[]
    for o in w.props:
        if o.type=='MESH' and o.data.shape_keys:
            morphs.append({k.name:k.value for k in o.data.shape_keys.key_blocks if k.name!='Basis'})
    assert morphs and all(abs(m['customAccent']-expected['w'])<1e-6 for m in morphs)
    with Image.open(p) as im:images.append(im.convert('RGB').copy())
assert len({im.tobytes() for im in images})==3
print('PASS actual native mixed source animation frames and exact artist morph weights.')
