"""Render the original editable rain-window scene through actual Cycles."""
import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime
from PIL import Image

d=Path(sys.argv[1])/"recognition"
job=json.loads((d/"job.json").read_text())
job.update(glb=str(d/"scene.glb"),width=640,height=360,samples=24)
w=World();w.frame(job,d/"native-cel.png")
mats=anime.materials(w.props);converted=[m for m in mats if m.get(anime._FLAG)]
assert len(converted)>5
assert any(m.node_tree.nodes.get(anime._PREFIX+"graphic-reflection") for m in converted)
assert w.sc.camera.data.dof.use_dof
line=w.sc.view_layers[0].freestyle_settings.linesets[0].linestyle
assert line.thickness_modifiers.get(anime._TAPER)
with Image.open(d/"native-cel.png") as im:
    assert im.size==(640,360) and len(im.convert('RGB').getcolors(640*360))>1000
print('PASS: real Cycles cel materials, tapered lines, physical focus and authored editable rain-window GLB.',len(converted))
