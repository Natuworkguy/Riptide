"""Actual Cycles cloud coverage, motion, cache stability and sky transitions."""
import sys,tempfile
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native.cloud_atlas import build,body

def run():
    w=World()
    j={"world":{"sky":"day","ground":"none","sunEl":28,"sunAz":-42,"sunPower":110,"clouds":45,"wind":8,"fog":0,"haze":0},
       "camera":{"pos":[0,2,0],"dir":[0,.36,-.933],"up":[0,.933,.36],"fov":65},
       "width":192,"height":120,"samples":8,"quality":"draft"}
    with tempfile.TemporaryDirectory() as d:
        def frame(n,t=0,changes=None):
            job={**j,"world":{**j["world"],**(changes or {})},"worldTime":t}
            p=Path(d)/(n+".png");w.frame(job,p);return np.asarray(Image.open(p).convert("RGB"))
        zero=frame("clear",0,{"clouds":0})
        a=frame("clouds")
        n=w.world.node_tree.nodes.get("Cloud wind offset");assert n is not None
        node_ptr=n.as_pointer();total=len(w.world.node_tree.nodes)
        atlas=w._cloud_atlas
        assert atlas is not None and len(atlas.pixels)==1024*1024*4
        assert atlas.alpha_mode=="CHANNEL_PACKED"
        assert len({node.image.as_pointer() for node in w.world.node_tree.nodes if node.type=="TEX_IMAGE"})==1
        assert build() is build() and build().nbytes==4*1024*1024
        # Check alpha isn't treated as opacity in the packed data image.
        first=np.asarray(atlas.pixels[:4])
        assert np.max(np.abs(first-build()[0,0].astype(float)/255))<.005
        assert np.mean(np.abs(a.astype(float)-zero.astype(float)))>2
        b=frame("advected",75)
        assert w.world.node_tree.nodes.get("Cloud wind offset").as_pointer()==node_ptr
        assert len(w.world.node_tree.nodes)==total
        assert w._cloud_atlas==atlas
        assert np.mean(np.abs(a.astype(float)-b.astype(float)))>1
        c=frame("revisit")
        assert np.max(np.abs(a.astype(float)-c.astype(float)))<=1
        again=frame("clear-again",0,{"clouds":0})
        assert np.max(np.abs(zero.astype(float)-again.astype(float)))<=1
        assert w.world.node_tree.nodes.get("Cloud wind offset") is None
        assert w._cloud_atlas is None
        over=frame("overcast",0,{"sky":"overcast","clouds":0})
        assert np.mean(np.abs(over.astype(float)-zero.astype(float)))>3
        a=frame("studio",0,{"sky":"studio","clouds":75})
        b=frame("studio-clear",0,{"sky":"studio","clouds":0})
        assert np.max(np.abs(a.astype(float)-b.astype(float)))<=1
        assert w.world.node_tree.nodes.get("Cloud wind offset") is None
        assert w._cloud_atlas is None
        x=np.array([[.013,.17,.95]]);y=np.array([[.0,.49,.99]])
        for layer in range(4):
            np.testing.assert_allclose(body(x,y,layer),body(x+1,y,layer),atol=1e-6)
            np.testing.assert_allclose(body(x,y,layer),body(x,y+1,layer),atol=1e-6)
    print("PASS: actual native clouds, animated wind, same cached shader, revisited frame, clear/overcast/studio transitions")

if __name__=="__main__":run()
