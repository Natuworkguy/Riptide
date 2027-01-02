"""Render the actual frozen glTF facial targets in native Cycles."""
import json,sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
root=Path(sys.argv[1]);job=json.loads((root/'job.json').read_text());job.update(glb=str(root/'scene.glb'),width=320,height=240,samples=12)
w=World();p=root/'native.png';w.frame(job,p)
names={}
for obj in w.props:
    if obj.type=='MESH' and obj.data.shape_keys:
        names[obj.name]={k.name:k.value for k in obj.data.shape_keys.key_blocks if k.name!='Basis'}
print('Native imported shape keys',names)
assert any(v.get('eyeBlinkLeft',0)>.5 for v in names.values())
assert any(v.get('blinkLeft',0)>.5 for v in names.values())
assert any(v.get('jawOpen',0)>.05 or v.get('mouthFunnel',0)>.05 for v in names.values())
assert any(sum(v.get(k,0) for k in ('aa','ih','ou','ee','oh'))>.05 for v in names.values())
with Image.open(p) as im:assert len(im.convert('RGB').getcolors(320*240))>150
print('PASS actual native frozen artist facial morphs')
