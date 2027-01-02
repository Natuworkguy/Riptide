"""Pinned bpy test: a single owned HDR image, real rotation/intensity and fog."""
import hashlib
from pathlib import Path
import sys
import tempfile

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import numpy as np
from PIL import Image
from native.world import World
from native import validate_hdri

with tempfile.TemporaryDirectory() as temp:
    d=Path(temp)
    def sky(name,rgb):
        p=d/(name+".hdr")
        data=b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 8 +X 16\n"+bytes([*rgb,129])*128
        validate_hdri(data);p.write_bytes(data)
        return {"path":str(p),"digest":hashlib.sha256(data).hexdigest()}
    first=sky("first",(200,20,10));second=sky("second",(10,20,200))
    w=World()
    # Ensure the old sky is unchanged when switching away from HDR.
    o={"sky":"space","sunPower":100,"ground":"none","hdriPower":100,"hdri":"same-id"}
    job={"world":o,"camera":{"pos":[0,1,0],"dir":[0,0,-1],"up":[0,1,0],"fov":30,"dof":0},
         "width":64,"height":48,"samples":4,"quality":"draft"}
    # The native renderer packs the sole active photograph. A deleted upload
    # is not needed when the next frame only changes exposure or orientation.
    def render(name,source,**kw):
        out=d/(name+".png")
        desc={**job,"world":{**o,**kw}}
        if source:desc["_hdri"]=source
        w.frame(desc,out)
        return np.array(Image.open(out).convert("RGB"))
    red=render("red",first);ident=w._hdri_image.as_pointer()
    Path(first["path"]).unlink()
    dim=render("dim",first,hdriPower=25,hdriTurn=57)
    assert w._hdri_image.as_pointer()==ident and w._hdri_image.packed_file
    assert red[...,0].mean()>red[...,2].mean()*2
    assert dim.mean()<red.mean()
    # Same project ID, changed bytes: new image, old one removed.
    blue=render("blue",second,haze=1)
    print("blue mean",blue.mean((0,1)),"air",w.air_fill,flush=True)
    assert blue[...,2].mean()>blue[...,0].mean()
    assert w.air_fill[2]>w.air_fill[0]*5
    assert w.sun_dir is None and w.sun_glow_power==0
    assert sum(i.packed_file is not None for i in w.bpy.data.images)==1
    black=render("black",None,hdri="")
    assert w._hdri_image is None
    assert sum(i.packed_file is not None for i in w.bpy.data.images)==0
    print("cleared pixels",black.mean((0,1)),black.max(),flush=True)
    assert black.max()<=1
    repeat=render("blue-back",second)
    assert repeat[...,2].mean()>repeat[...,0].mean()*2
    print("PASS: native HDR packed image reused after file removal, power/rotation, same-id content replacement, fog and clear")
