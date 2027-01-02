"""Native real frames, exact numerical parity and bounded terrain ownership."""
import json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native import desert
from native.world import World

def run():
    pts=np.array([[x,z,np.hypot(x,z)] for x in [-1000,-35,-3,0,3,35,1000] for z in [-1200,-130,-2,0,2,130,1200]],float)
    js="const D=require('./static/dunes.js');console.log(JSON.stringify("+json.dumps(pts.tolist())+".map(p=>D.height(...p))))"
    assert np.allclose(desert.height(*pts.T),json.loads(subprocess.check_output(["node","-e",js],cwd=Path(__file__).resolve().parents[1])),atol=1e-8)
    w=World()
    base={"world":{"ground":"desert","groundColor":"#c69b6a","sky":"sunset","sunEl":9,"sunAz":-35,"sunPower":110,"clouds":32,"fog":0,"haze":0},"camera":{"pos":[0,3.2,0],"dir":[0,-.0558,-.9984],"up":[0,1,0],"fov":41.1},"width":160,"height":100,"samples":8,"quality":"draft"}
    with tempfile.TemporaryDirectory() as d:
        def frame(n,properties=None,cam=None):
            j={**base,"world":{**base["world"],**(properties or {})},"camera":{**base["camera"],**(cam or {})}}
            path=Path(d)/(n+".png");w.frame(j,path);return np.asarray(Image.open(path).convert("RGB"))
        a=frame("dunes")
        ob=w._desert_object;ptr=ob.data.as_pointer()
        assert len(ob.data.vertices)==25345 and len(ob.data.polygons)==25344
        original=np.array([v.co[:] for v in ob.data.vertices])
        b=frame("travel",cam={"pos":[32,3.2,0]})
        assert w._desert_object.data.as_pointer()==ptr
        assert not np.allclose(original,np.array([v.co[:] for v in ob.data.vertices]))
        assert np.mean(np.abs(a.astype(float)-b.astype(float)))>2
        c=frame("return")
        assert np.max(np.abs(a.astype(float)-c.astype(float)))<=1
        # An actual fluid source may anchor the editor terrain. Native
        # must honor that same radial center across camera moves.
        aa=frame("anchor",{"duneCenter":[80,-32]}, {"pos":[72,3.2,-16]})
        anchored=np.array([v.co[:] for v in w._desert_object.data.vertices])
        np.testing.assert_allclose(anchored, desert.surface(80,-32),atol=1e-5)
        frame("anchor-travel",{"duneCenter":[80,-32]}, {"pos":[120,3.2,0]})
        np.testing.assert_array_equal(anchored,np.array([v.co[:] for v in w._desert_object.data.vertices]))
        assert w._desert_object.data.as_pointer()==ptr
        # Owned resources clean up without touching user assets.
        foreign=w.bpy.data.objects.new("Aeolian dunes",w.bpy.data.meshes.new("Aeolian dunes"))
        w.col.objects.link(foreign)
        floor=frame("floor",{"ground":"floor"})
        assert w._desert_object is None and len([m for m in w.bpy.data.materials if m.name.startswith("Aeolian sand")])==0
        assert w.bpy.data.objects.get(foreign.name).as_pointer()==foreign.as_pointer()
        assert np.mean(np.abs(a.astype(float)-floor.astype(float)))>2
        frame("desert-again")
        assert w._desert_object.data.as_pointer()!=0
    print("PASS: native desert relief, JS/Python height parity, reuse, revisited frame and owned geometry cleanup")

if __name__=="__main__":run()
