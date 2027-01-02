"""Bounded native liquid descriptor and real watertight partial-cell geometry."""
import sys,base64,zlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import numpy as np
from native import liquid
N=liquid.N
x,z,_=liquid.grid()
bed=np.zeros(N*N,np.float32)
# One actual shallow pool on a dry 50m patch, with a varying physical depth.
r=np.hypot(x-25,z-25);depth=np.maximum(0,(.7-r)*.2).astype(np.float32)
extra=np.zeros((N*N,4),np.uint8);extra[:,0]=(depth>0)*255
def enc(a):return base64.b64encode(a.tobytes()).decode("ascii")
patch=dict(version=1,n=N,cell=.25,x0=0,z0=0,kind="water",bed=enc(bed),depth=enc(depth),extra=enc(extra),streams=[])
a,b,k,h,d,e,ss=liquid.decode(patch);assert k=="water" and np.array_equal(d,depth)
raw=bed.tobytes()+depth.tobytes()+extra.tobytes()
compressed=dict(patch,encoding="deflate-f32-u8",data=base64.b64encode(zlib.compress(raw)).decode())
aa,bb,kk,hh,dd,ee,_=liquid.decode(compressed)
np.testing.assert_array_equal(hh,bed);np.testing.assert_array_equal(dd,depth);np.testing.assert_array_equal(ee,extra)
assert len(compressed["data"])<len(patch["bed"])+len(patch["depth"])+len(patch["extra"])
for bad in (zlib.compress(raw+b"x"),zlib.compress(raw)+b"trailing",zlib.compress(b"")):
 try:liquid.decode(dict(compressed,data=base64.b64encode(bad).decode()))
 except ValueError:pass
 else:raise AssertionError("invalid compressed stream accepted")

verts,faces,attrs,key,walls=liquid.geometry(a,b,h,d,e,"desert")
assert walls>0 and 0<len(verts)<1000 and len(attrs)==len(verts)
# Actual closed boundary: every undirected edge occurs exactly twice.
edges={}
for face in faces:
 assert len(set(face))==len(face)
 for i,v in enumerate(face):
  w=face[(i+1)%len(face)];pair=tuple(sorted((v,w)));edges[pair]=edges.get(pair,0)+1
assert set(edges.values())=={2},set(edges.values())
assert max(verts[:,2])>0 and min(verts[:,2])<0
assert liquid.geometry(a,b,h,d,e,"desert")[3]==key
assert liquid.geometry(a,b,h,np.zeros_like(d),e,"desert")[0].size==0
for broken in [dict(patch,depth="x"),dict(patch,x0=1e300),dict(patch,depth=enc(np.full_like(depth,np.nan))),dict(patch,kind="bad")]:
 try:liquid.decode(broken)
 except ValueError:pass
 else:raise AssertionError("invalid descriptor accepted")
stream=[{"sx":24.,"sz":24.,"x":25.,"z":25.,"h":2.,"flow":1.,"width":.4}]
v,f=liquid.stream_geometry(0,0,h,stream,"desert")
assert len(v)==33*12 and np.all(np.isfinite(v))
print("PASS valid fixed-size format, rejected malformed state, compact closed liquid mesh and actual stream")
