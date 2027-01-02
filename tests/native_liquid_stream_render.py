"""Actual native Cycles render of the ordinary editor's falling stream."""
import json,sys,os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
base=Path(os.getenv("RIPTIDE_LIQUID_FIXTURE","/tmp/native-liquid-pour"))
j=json.loads((base/"pour.json").read_text());j.pop("glb",None);j.update(width=320,height=180,samples=16)
w=World();w.sc.render.threads_mode="FIXED";w.sc.render.threads=3
w.frame(j,base/"pour-native.png")
ob=w._liquid_objects.get("stream")
assert ob is not None and len(ob.data.vertices)==396 and len(ob.data.polygons)==386
assert ob.data.materials[0].name.startswith("Liquid water")
assert (base/"pour-native.png").stat().st_size>1000
print("PASS actual Cycles water stream",len(ob.data.vertices),len(ob.data.polygons))
