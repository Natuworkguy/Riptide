"""Generate Riptide's small surveyed-landscape sample from a USGS 3DEP DEM.
Input: USGS_1_n47w122.tif (1 arc-second public-domain USGS data).
Development dependency: scipy, numpy, Pillow. No network and no user input.
"""
import argparse
import base64
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

p=argparse.ArgumentParser()
p.add_argument("tif",type=Path)
p.add_argument("out",type=Path)
a=p.parse_args()
im=Image.open(a.tif)
data=np.array(im)
sx,sy,_=im.tag_v2[33550]
ix,iy,_,lon0,lat0,_=im.tag_v2[33922]
lat,lon=46.87,-121.73
mlat,mlon=111132,111320*np.cos(np.deg2rad(lat))
N,span=257,6000
u=np.linspace(-span,span,N)
x,z=np.meshgrid(u,u)
# Forward (-z) looks southwest towards the Rainier summit.
east=(z-x)*np.sqrt(.5)
north=(x+z)*np.sqrt(.5)
col=(lon+east/mlon-lon0)/sx+ix
row=(lat0-(lat+north/mlat))/sy+iy
assert col.min()>0 and row.min()>0 and col.max()<data.shape[1]-1 and row.max()<data.shape[0]-1
h=map_coordinates(data,[row,col],order=1)
assert np.isfinite(h).all() and h.min()>0
centre=float(h[N//2,N//2])
dm=np.rint((h-centre)*10)
assert dm.min()>=-32768 and dm.max()<=32767
payload={"n":N,"span":span,"unit":0.1,"centreElevation":centre,"source":"USGS 3DEP 1 Arc-second DEM (public domain); USGS_1_n47w122.tif","lat":lat,"lon":lon,"heading":"southwest","base64":base64.b64encode(dm.astype("<i2").tobytes()).decode("ascii")}
a.out.write_text("// Generated from public-domain USGS 3DEP: tools/make_glacier_relief.py.\nwindow.RiptideGlacierRelief = "+json.dumps(payload,separators=(",",":"))+";\n")
print("Sample",h.shape,"elevation range",int(h.min()),int(h.max()),"centre",centre)
