"""Render actual closed and rounded anime mouth geometry exported from the
ordinary voiced editor sample. Native sees the same curved lip surfaces,
source material flags and physical camera; no screenshot as geometry."""
import json
import sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime

root=Path(sys.argv[1]);w=World();images=[]
for name in ['closed','rounded']:
    d=root/name;job=json.loads((d/'job.json').read_text());job.update(glb=str(d/'scene.glb'),width=384,height=216,samples=12)
    p=d/'native-cel.png';w.frame(job,p);assert w.sc.camera.data.dof.use_dof
    assert any(m.get('noInk') for m in anime.materials(w.props))
    with Image.open(p) as im:images.append(im.convert('RGB').copy())
# The close portrait places the visible mouth in the lower-central face.
a,b=images;diff=sum(max(abs(x-y) for x,y in zip(c,d))>4 for c,d in zip(a.crop((130,118,250,178)).getdata(),b.crop((130,118,250,178)).getdata()))
assert diff>12,diff
print('PASS actual native closed/rounded dialogue frames; changed close-face pixels',diff)
