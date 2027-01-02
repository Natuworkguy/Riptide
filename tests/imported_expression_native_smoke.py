"""Verify artist-authored scalar morph animation survives real native import."""
import json,sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
root=Path(sys.argv[1]);expected=json.loads((root/'comparison.json').read_text())['results'];w=World();images=[]
for i in range(4):
    d=root/str(i);job=json.loads((d/'job.json').read_text());job.update(glb=str(d/'scene.glb'),width=320,height=240,samples=12)
    p=d/'native.png';w.frame(job,p)
    morphs=[]
    for o in w.props:
        if o.type=='MESH' and o.data.shape_keys:
            morphs.append({k.name:k.value for k in o.data.shape_keys.key_blocks if k.name!='Basis'})
    assert morphs
    for m in morphs:
        assert abs(m['customAccent']-(expected[i*2]['actual'][0]['customAccent'] if i<3 else expected[2]['base'][0]['customAccent']))<1e-5
        assert abs(m['Smile "soft" <take>']-.8)<1e-5
    with Image.open(p) as im:images.append(im.convert('RGB').copy())
diff=sum(max(abs(a-b) for a,b in zip(x,y))>5 for x,y in zip(images[1].getdata(),images[3].getdata()))
assert diff>15,diff
print('PASS actual native expression interpolation and same-time expression-only changed pixels:',diff)
