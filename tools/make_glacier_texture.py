"""Make a seamless fine-grain modulation tile from USDA CC0 glacier photo.

Input: USDA Forest Service Alaska Region, Glacier ice (52716427770).
Crop is relative to the frame: avoid all poster text/logos at the left.
Not a measured albedo, normal or roughness map; we remove broad lighting and
derive only a subtle surface-grain modulation. Source credit in GLACIER.md.
"""
import argparse,base64,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageFilter
p=argparse.ArgumentParser()
p.add_argument("photo",type=Path);p.add_argument("out",type=Path)
a=p.parse_args()
im=Image.open(a.photo).convert("RGB");w,h=im.size
# Only the ice face, well clear of the text and graphic strip.
crop=im.crop((round(w*.43),round(h*.065),round(w*.74),round(h*.63))).resize((256,256),Image.Resampling.LANCZOS)
raw=np.float32(crop)/255
broad=np.float32(crop.filter(ImageFilter.GaussianBlur(13)))/255
detail=np.clip((raw-broad)*1.9+.78,.40,1.0)
# Offset seam then feather the join over a narrow margin; preserve the central details.
tile=np.roll(detail,(128,128),axis=(0,1))
width=24
for axis in (0,1):
    d=np.moveaxis(tile,axis,0).copy()
    for i in range(width):
        f=(1-i/width)**2*.5
        l,r=d[i].copy(),d[-i-1].copy()
        d[i]=l*(1-f)+r*f;d[-i-1]=r*(1-f)+l*f
    tile=np.moveaxis(d,0,axis)
px=np.uint8(np.rint(np.clip(tile,0,1)*255))
# Seam edges explicitly match for bilinear repeat; build only one shared map.
px[-1]=px[0];px[:,-1]=px[:,0]
payload={"n":256,"source":"USDA Forest Service Alaska Region, Glacier ice (CC0), 2023-02-27","base64":base64.b64encode(px.tobytes()).decode("ascii")}
a.out.write_text("// Photo-derived ice surface grain; see docs/GLACIER.md.\nwindow.RiptideGlacierTexture = "+json.dumps(payload,separators=(",",":"))+";\n")
