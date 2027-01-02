"""Measure the same actual 1080p EXR composite on two renderer revisions.

From a bpy environment:
  python tests/aerial_memory_smoke.py --capture /tmp/air-fixture.exr
  RIPTIDE_SOURCE_ROOT=/path/to/old/tree python tests/aerial_memory_smoke.py --input /tmp/air-fixture.exr --rgb /tmp/before.npy
  python tests/aerial_memory_smoke.py --input /tmp/air-fixture.exr --rgb /tmp/after.npy

The studio is uniform, so the new directional outdoor model does not
change its appearance. Report process peak RSS and actual elapsed time
for the identical EXR, not GPU memory or full-frame render speed.
"""
import argparse,json,os,resource,shutil,sys,time
from pathlib import Path
import numpy as np
sys.path.insert(0,os.environ.get("RIPTIDE_SOURCE_ROOT",str(Path(__file__).resolve().parents[1])))
from native.world import World

p=argparse.ArgumentParser();m=p.add_mutually_exclusive_group(required=True);m.add_argument("--capture",type=Path);m.add_argument("--input",type=Path);p.add_argument("--rgb",type=Path)
args=p.parse_args()
w=World()
o={"sky":"studio","ground":"floor","groundColor":"#7d7a73","sunPower":100,"clouds":0,"haze":25,"hazeFall":100,"fog":2,"filmResponse":"agx"}
j={"world":o,"camera":{"pos":[0,3,0],"dir":[0,-.18,-.984],"up":[0,.984,.18],"fov":50},"width":1920,"height":1080,"quality":"draft","samples":4}
if args.capture:
    path=args.capture.resolve();path.parent.mkdir(parents=True,exist_ok=True)
    png=path.with_name(path.stem+"-preview.png")
    original=w.air
    def cap(exr,o,cam):
        shutil.copyfile(exr,path);return original(exr,o,cam)
    w.air=cap;w.frame(j,png)
else:
    w.close=False;w.sky(o);pos,_=w.camera(j["camera"],j["width"],j["height"])
    t=time.monotonic();rgb=w.air(args.input,o,pos)
    print(json.dumps({"shape":rgb.shape,"dtype":str(rgb.dtype),"seconds":time.monotonic()-t,
                      "peak_rss_mib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024}))
    if args.rgb:np.save(args.rgb,rgb)
