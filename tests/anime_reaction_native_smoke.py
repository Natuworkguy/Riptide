"""Actual Cycles render of the original authored reaction. The inputs are
ordinary editable Riptide GLBs and camera state, made by anime_reaction_smoke."""
import json
import sys
import time
from pathlib import Path
from PIL import Image
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime

root=Path(sys.argv[1])
world=World()
results=[]
for case in ("awaiting","recognition","resolve"):
    d=root/case
    job=json.loads((d/"job.json").read_text())
    job.update(glb=str(d/"scene.glb"),width=640,height=360,samples=24)
    start=time.monotonic()
    stats=world.frame(job,d/"native-cel.png")
    pixels=np.array(Image.open(d/"native-cel.png").convert("RGB"))
    materials=anime.materials(world.props)
    pigment=[ob for ob in world.props if ob.type=="MESH" and ob.get("animePigment")]
    count=sum(bool(m.get(anime._FLAG)) for m in materials)
    assert count>=5 and world.sc.render.use_freestyle
    assert len(pigment)>=15 and all(not ob.visible_shadow for ob in pigment)
    assert all(not m.get(anime._FLAG) for m in materials if m.get("noToon"))
    assert pixels.max()-pixels.min()>40
    assert world.cam.data.dof.use_dof
    row={"case":case,"seconds":time.monotonic()-start,"converted":count,"pigment":len(pigment),
         "camera":job["camera"]["pos"],"focus":world.cam.data.dof.focus_distance}
    results.append(row);print(row,flush=True)
assert results[0]["camera"]!=results[-1]["camera"]
assert (root/"awaiting/native-cel.png").read_bytes()!=(root/"resolve/native-cel.png").read_bytes()
(root/"native-stats.json").write_text(json.dumps(results,indent=2))
print("PASS: actual native Cycles reaction, camera movement, cel lighting, physical focus, authored facial pigment preserved.")
