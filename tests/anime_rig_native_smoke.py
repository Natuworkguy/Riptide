"""Render and inspect the exact skinned textured GLB exported by anime_rig_smoke."""
import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime

d=Path(sys.argv[1])/"cel-bent"
job=json.loads((d/"job.json").read_text());job.update(glb=str(d/"scene.glb"),width=320,height=240,samples=12)
w=World();w.frame(job,d/"native-cel.png")
mats=anime.materials(w.props);converted=[m for m in mats if m.get(anime._FLAG)]
assert len(converted)==1 and len(mats)>=2
m=converted[0];toon=m.node_tree.nodes.get(anime._PREFIX+"diffuse")
assert toon.inputs["Color"].is_linked and toon.inputs["Normal"].is_linked
rough=m.node_tree.nodes.get(anime._PREFIX+"reflection-width");peak=m.node_tree.nodes.get(anime._PREFIX+"reflection-strength")
assert rough.inputs["Value"].is_linked and peak.inputs["Value"].is_linked
source=m.node_tree.nodes.get(m.get(anime._FLAG)).inputs["Roughness"]
assert source.is_linked and rough.inputs["Value"].links[0].from_socket==source.links[0].from_socket
assert any(not x.get(anime._FLAG) and next(n for n in x.node_tree.nodes if n.type=="BSDF_PRINCIPLED").inputs["Metallic"].default_value>.7 for x in mats)
line=w.sc.view_layers[0].freestyle_settings.linesets[0].linestyle
assert line.thickness_modifiers.get(anime._TAPER)
print("PASS: native imported animated GLB texture/normal links, metal preserved and cel line taper.")
