"""Actual Cycles field ... animated shared wheat, camera movement and cleanup."""
import json,subprocess,sys,tempfile
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native import field
from native.world import World

root=Path(__file__).resolve().parents[1]
def run():
    for lod in range(3):
        a=field.points(0,-8,.75,.96,lod)
        js=f"const F=require('./static/fielddata.js');const p=F.points(0,-8,.75,.96,{lod});console.log(JSON.stringify([p.length,p.slice(0,10)]))"
        n,p=json.loads(subprocess.check_output(["node","-e",js],cwd=root))
        assert n==len(a[0])
        assert np.allclose([[v["x"],-v["z"],v["y"]] for v in p],a[0][:10],atol=1e-7)
        assert np.allclose([v["h"] for v in p],a[2][:10],atol=1e-7)
    w=World()
    job={"world":{"ground":"field","groundColor":"#796447","plants":"#c9a45a","grass":55,"grassH":.96,"sway":4,"swayLoop":True,"sky":"sunset","sunEl":12,"sunAz":-30,"sunPower":110,"clouds":22,"fog":0,"haze":0},"camera":{"pos":[0,1.35,-5],"dir":[0,-.025,-1],"up":[0,1,0],"fov":41.1},"width":160,"height":100,"samples":8,"quality":"draft","worldDuration":6}
    with tempfile.TemporaryDirectory() as d:
        def frame(n,t=0,props=None,cam=None):
            j={**job,"world":{**job["world"],**(props or {})},"camera":{**job["camera"],**(cam or {})},"worldTime":t}
            p=Path(d)/(n+".png");w.frame(j,p);return np.asarray(Image.open(p).convert("RGB"))
        a=frame("first")
        owned=w._field
        assert len(owned["sources"])==24 and len(owned["scatters"])==3
        source=owned["sources"][0][0];ptr=source.data.as_pointer()
        co=np.array([v.co[:] for v in source.data.vertices])
        points=[ob.data.as_pointer() for ob,_,_ in owned["scatters"]]
        b=frame("wind",1.3)
        assert source.data.as_pointer()==ptr
        assert not np.allclose(co,np.array([v.co[:] for v in source.data.vertices]))
        assert points==[ob.data.as_pointer() for ob,_,_ in owned["scatters"]]
        assert np.mean(np.abs(a.astype(float)-b.astype(float)))>.5
        c=frame("loop",6)
        assert np.max(np.abs(a.astype(float)-c.astype(float)))<=1
        frame("travel",1.3,cam={"pos":[20,1.35,-5]})
        assert source.data.as_pointer()==ptr
        assert len([x for x in w.bpy.data.node_groups if x.name.startswith("Wheat level")])==3
        back=frame("back",0)
        assert np.max(np.abs(a.astype(float)-back.astype(float)))<=1
        foreign=w.bpy.data.objects.new("Wheat source user",w.bpy.data.meshes.new("Wheat source user"));w.col.objects.link(foreign)
        frame("empty",0,{"grass":0})
        assert not owned["scatters"]
        frame("floor",0,{"ground":"floor"})
        assert not owned["sources"] and not owned["scatters"] and not owned["materials"]
        assert w.bpy.data.objects.get(foreign.name).as_pointer()==foreign.as_pointer()
        assert len([x for x in w.bpy.data.node_groups if x.name.startswith("Wheat level")])==0
        frame("field-back",0)
        assert len(owned["sources"])==24 and len(owned["scatters"])==3
    print("PASS: native field placements match JS, actual wind and loop, reused instance meshes, owned cleanup")

if __name__=="__main__":run()
