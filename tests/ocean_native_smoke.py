"""Actual Cycles moving waves, bounded mesh lifetime, authored breaker and old ground."""
import json
from pathlib import Path
import sys
import subprocess
import tempfile
import time
import numpy as np
from PIL import Image

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import ocean, foam_atlas

def run():
    if len(sys.argv)>1:
        src=json.loads(Path(sys.argv[1]).read_text())
    else:
        src={"world":{"ground":"ocean","water":"#11514f","waves":1,"chop":70,"swell":0,"sky":"sunset",
             "sunEl":10,"sunAz":18,"sunPower":100,"clouds":28,"haze":0,"fog":0,"filmResponse":"agx","exposure":0},
             "camera":{"pos":[0,3,0],"dir":[0,-.025,-1],"up":[0,1,0],"fov":45,"focus":20,"dof":0},"worldTime":2.8}
    src.pop("glb",None)
    # Actual JS/Python values, not just one frozen set of fixture constants.
    pts=np.array([[x,z,np.hypot(x,z)] for x in [-42,-7.2,0,2.5,30,72] for z in [-18,-3.1,0,.4,10,75]])
    h,sx,sz,foam=ocean.components(pts[:,0],pts[:,1],2.8,1,.7,pts[:,2])
    js="const O=require('./static/ocean.js');const s=O.sampler(1,.7,2.8);console.log(JSON.stringify("+json.dumps(pts.tolist())+".map(p=>s(...p))))"
    expected=np.asarray(json.loads(subprocess.check_output(["node","-e",js],cwd=Path(__file__).resolve().parents[1])))
    assert np.allclose(np.column_stack([h,sx,sz,foam]),expected,atol=1e-8)
    # Renderer fields are generated from the same periodic scalar atlas,
    # with no camera, lighting or wave-time dependence in the baked data.
    texture=foam_atlas.build();js_atlas=np.frombuffer(subprocess.check_output(["node","-e","process.stdout.write(Buffer.from(require('./static/ocean.js').foamBuild()))"],cwd=Path(__file__).resolve().parents[1]),np.uint8).reshape(texture.shape)
    assert texture.shape==(512,512,4) and np.max(np.abs(texture.astype(int)-js_atlas.astype(int)))<=1
    src.update(width=192,height=120,samples=8,quality="draft")
    w=World()
    with tempfile.TemporaryDirectory() as d:
        def frame(name,t,**kw):
            job={**src,"world":{**src["world"],**kw},"worldTime":t}
            out=Path(d)/(name+".png")
            r=w.frame(job,out)
            print(name,r,flush=True)
            return np.array(Image.open(out).convert("RGB"))
        a=frame("first",2.8)
        ob=w.bpy.data.objects["ocean-surface"];ptr=ob.data.as_pointer();co=np.array([v.co[:] for v in ob.data.vertices])
        assert len(co)==33025 and len(ob.data.polygons)==33024
        assert ob.data.materials[0].node_tree.nodes.get("Sea capillary ripples") is not None
        atlas=w._ocean_foam_atlas; atlas_ptr=atlas.as_pointer(); assert list(atlas.size)==[512,512] and atlas.colorspace_settings.name=="Non-Color"
        assert len(ob.data.attributes["sea_foam"].data)==len(co) and len(ob.data.attributes["sea_crest"].data)==len(co)
        b=frame("second",3.8)
        ob2=w.bpy.data.objects["ocean-surface"]
        assert ob2.data.as_pointer()==ptr
        assert w._ocean_foam_atlas.as_pointer()==atlas_ptr
        assert not np.allclose(co,np.array([v.co[:] for v in ob2.data.vertices]))
        assert np.mean(np.abs(a.astype(float)-b.astype(float)))>2
        again=frame("first-again",2.8)
        assert np.max(np.abs(a.astype(float)-again.astype(float)))<=1, "persistent data retained incorrect animated ocean"
        br=frame("breaker",2.8,swell=5,curl=.55,waveDist=26,waveAngle=-28)
        breaker=w.bpy.data.objects["ocean-breaker"]; assert len(breaker.data.vertices)==9966
        assert np.mean(np.abs(br.astype(float)-a.astype(float)))>2
        bp=breaker.data.as_pointer()
        frame("curl",3.8,swell=5,curl=.9,waveDist=26,waveAngle=-28)
        assert w.bpy.data.objects["ocean-breaker"].data.as_pointer()==bp
        calm=frame("calm",2.8,waves=0,chop=0,swell=0)
        assert w.bpy.data.objects.get("ocean-breaker") is None
        assert np.allclose(ocean.surface(0,0,0,{"waves":0,"chop":0})[1],0)
        frame("floor",2.8,ground="floor")
        assert not [o for o in w.bpy.data.objects if o.name.startswith("ocean-")]
        assert not [m for m in w.bpy.data.meshes if m.name.startswith("ocean-")]
        assert not [m for m in w.bpy.data.materials if m.name.startswith("ocean-")]
        assert w._ocean_foam_atlas is None and not w.bpy.data.images.get("ocean-foam-atlas")
        frame("ocean-back",2.8)
        assert len([o for o in w.bpy.data.objects if o.name.startswith("ocean-")])==1
        # A user prop with an overlapping name is not owned by the sea.
        foreign=w.bpy.data.objects.new("ocean-custom-user",w.bpy.data.meshes.new("ocean-custom-user"))
        w.col.objects.link(foreign)
        frame("ground-switch",2.8,ground="floor")
        assert w.bpy.data.objects.get("ocean-custom-user").as_pointer() == foreign.as_pointer()
        # Positive sun azimuth must appear-right in the actual native frame,
        # matching the editor. Earlier native procedural sky was mirrored.
        sky={"world":{"ground":"none","sky":"day","sunEl":9,"sunAz":15,"sunPower":100,
             "clouds":0,"fog":0,"haze":0,"filmResponse":"agx"},
             "camera":{"pos":[0,2,0],"dir":[0,0,-1],"up":[0,1,0],"fov":45},
             "width":320,"height":208,"samples":8,"quality":"draft"}
        def sun_x(a):
            sky["world"]["sunAz"]=a;out=Path(d)/("sun"+str(a)+".png")
            w.frame(sky,out)
            pix=np.array(Image.open(out).convert("RGB")).astype(float).mean(2)
            ys,xs=np.where(pix>=pix.max()-2)
            assert pix.max()>=240
            return xs.mean()
        assert sun_x(15)>190 and sun_x(-15)<130
    print("PASS: Cycles animated sea, retained vertices, deterministic revisited frame, breaker shape, calm and ground lifecycle")
if __name__=="__main__":run()
