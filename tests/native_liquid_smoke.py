"""Actual native Cycles rendering of the captured real editor states."""
import sys,json,os
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import liquid
base=Path(os.getenv("RIPTIDE_LIQUID_FIXTURE","/tmp/native-liquid-editor"))
w=World();w.sc.render.threads_mode="FIXED";w.sc.render.threads=3
report={}
for ground in ["desert","floor"]:
    imgs={};bed_pointer=None
    for name in ["dry","wet","revisit"]:
        job=json.loads((base/f"{ground}-{name}.json").read_text())
        job.pop("glb",None) # The fixture contains just cameras and a liquid guide.
        job.update(width=320,height=180,samples=16)
        r=w.frame(job,base/f"{ground}-{name}-native.png")
        imgs[name]=np.asarray(Image.open(base/f"{ground}-{name}-native.png").convert("RGB"))
        assert job["liquidPatch"]["n"]==200
        if name=="wet":
            ob=w._liquid_objects.get("water")
            assert ob is not None and len(ob.data.vertices)>0 and ob["liquid_boundary_walls"]>0
            assert ob.data.materials[0].name.startswith("Liquid water")
            print(ground,"actual native water vertices",len(ob.data.vertices),"boundary walls",ob["liquid_boundary_walls"],flush=True)
        else:assert "water" not in w._liquid_objects
        if ground=="desert":
            assert w._liquid_hole is not None
            ob=w._liquid_objects["bed"]
            if bed_pointer is None:bed_pointer=ob.data.as_pointer()
            else:assert ob.data.as_pointer()==bed_pointer
        else:assert w._liquid_hole is None and "bed" not in w._liquid_objects
        print(name,r,flush=True)
    diff=np.abs(imgs["wet"].astype(float)-imgs["dry"].astype(float));rewind=np.abs(imgs["revisit"].astype(float)-imgs["dry"].astype(float))
    assert np.count_nonzero(np.max(diff,axis=2)>3)>25,(ground,diff.max(),diff.mean())
    assert rewind.max()<=1,(ground,rewind.max(),rewind.mean())
    report[ground]={"changed_pixels":int(np.count_nonzero(np.max(diff,axis=2)>3)),"rewind_max":float(rewind.max()),"mean_channel_diff":float(diff.mean())}
# Same names from other sources must never be purged.
foreign=w.bpy.data.objects.new("liquid-native-authored",w.bpy.data.meshes.new("liquid-native-authored"))
w.col.objects.link(foreign)
dry=json.loads((base/"floor-dry.json").read_text());dry.pop("glb",None);dry.pop("liquidPatch",None)
dry.update(width=160,height=90,samples=8);w.frame(dry,base/"liquid-removed.png")
assert not w._liquid_objects and w._liquid_hole is None and not w._liquid_materials
assert w.bpy.data.objects.get(foreign.name)==foreign
(base/"native-results.json").write_text(json.dumps(report,indent=2))
print("PASS actual native desert and floor water, bed/terrain lifecycle, dry/wet/rewind, original user resources",report,flush=True)
