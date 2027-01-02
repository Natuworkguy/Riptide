"""Render the editor's physical focus chart in Cycles and check actual focus.
Run optics_browser_smoke.py first, then this with pinned native Python.
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World

root=Path(sys.argv[1]).resolve()
world=World()
results=[]
def render(name, outname=None):
    d=root/name
    job=json.loads((d/"job.json").read_text())
    job.update(glb=str(d/"scene.glb"),width=640,height=400,samples=48)
    out=d/(outname or "native.png")
    a=time.monotonic()
    r=world.frame(job,out)
    c=world.cam.data
    results.append({"name":name,"result":r,"time":time.monotonic()-a,"sensor":c.sensor_height,"lens":c.lens,"fStop":c.dof.aperture_fstop,"focus":c.dof.focus_distance,"useDOF":c.dof.use_dof})
    return np.array(Image.open(out).convert("RGB")).astype(float)

legacy=render("legacy","legacy-before.png")
f2=render("f2")
assert abs(world.cam.data.lens-85)<.01 and abs(world.cam.data.sensor_height-24)<.001
assert world.cam.data.dof.use_dof and abs(world.cam.data.dof.aperture_fstop-2)<1e-6 and abs(world.cam.data.dof.focus_distance-1)<1e-6
f16=render("f16")
assert abs(world.cam.data.dof.aperture_fstop-16)<1e-6
rack=render("rack")
assert abs(world.cam.data.dof.focus_distance-1.2)<1e-5
repeat=render("legacy","legacy-after.png")
assert not world.cam.data.dof.use_dof and world.cam.data.sensor_height==world.legacy_sensor_height
assert np.max(np.abs(legacy-repeat))<=1, "legacy camera inherited physical settings"
# Quantify edges of the chart's horizontal stripe variation, away from the
# panel edges; the centred card is the focus plane. Both outer cards have
# less defocus at f/16, and the far card is sharper after racking focus.
def contrast(im, x0,x1,y0=220,y1=340):
    a=im[y0:y1,x0:x1,:].mean(axis=2)
    return float(np.mean(np.diff(a,axis=1)**2))
regions=[(55,145),(270,370),(475,610)]
sharpness={name:[contrast(im,*x) for x in regions] for name,im in
           (("f2",f2),("f16",f16),("rack",rack))}
print("edge energy (far, middle, near)",sharpness,flush=True)
assert sharpness["f16"][0] > sharpness["f2"][0]*2
assert sharpness["f16"][2] > sharpness["f2"][2]*2
assert sharpness["rack"][0] > sharpness["f2"][0]*2
assert sharpness["rack"][1] < sharpness["f2"][1]*.6
assert abs(sharpness["f16"][1]/sharpness["f2"][1]-1)<.15
(root/"results.json").write_text(json.dumps({"frames":results,"edge_energy":sharpness},indent=2))
print("PASS: native physical f-stops, 24mm sensor, exact focus rack, legacy persistent-worker reset",flush=True)
