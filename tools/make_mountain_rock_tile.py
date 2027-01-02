"""Prepare a compact CC0 rock microstructure tile from exact source images.

Rob Tuytel, Rock 06, Poly Haven, 1.5m x 1.5m. Fetch the 1K variants of
Diffuse JPG, Rough JPG, Displacement PNG from the official asset downloads.
See docs/MOUNTAIN_ROCK.md. Outputs linear scalar data, not baked lighting.
"""
import argparse,base64,hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('diffuse',type=Path);p.add_argument('rough',type=Path);p.add_argument('height',type=Path);p.add_argument('--output',type=Path,default=Path(__file__).resolve().parents[1]/'static'/'mountain-rock-texture.js');a=p.parse_args()
checks=[(a.diffuse,'72a5bd7c0d441c750bf9b7c97e764e33'),(a.rough,'e86d5b5d63213ca6099fe91558a053c9'),(a.height,'560957b9904ba12b1ad98fa0ee3144c4')]
for f,h in checks:assert hashlib.md5(f.read_bytes()).hexdigest()==h,f'{f}: source hash differs'
n=256
rgb=np.asarray(Image.open(a.diffuse).convert('RGB').resize((n,n),Image.Resampling.LANCZOS),np.float32)/255
linear=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
lum=linear@np.array([.2126,.7152,.0722],np.float32)
rel=np.clip(.5*lum/float(lum.mean()),0,1)
rough=np.asarray(Image.open(a.rough).convert('L').resize((n,n),Image.Resampling.LANCZOS),np.uint8)
height_source=np.asarray(Image.open(a.height));assert height_source.ndim==2 and height_source.dtype==np.uint16
height=np.rint(np.clip(np.asarray(Image.fromarray(height_source.astype(np.float32)/65535).resize((n,n),Image.Resampling.LANCZOS)),0,1)*255).astype(np.uint8)
rgba=np.stack([np.rint(rel*255).astype(np.uint8),rough,height,np.full_like(rough,255)],axis=-1)
raw=np.ascontiguousarray(rgba[::-1]).tobytes()
data={'n':n,'span':1.5,'source':'Rob Tuytel, Rock 06, Poly Haven (CC0 1.0)','sha256':hashlib.sha256(raw).hexdigest(),'base64':base64.b64encode(raw).decode()}
a.output.write_text('// Compact photo-scanned linear rock microstructure. See docs/MOUNTAIN_ROCK.md.\nwindow.RiptideMountainRock = '+json.dumps(data,separators=(',',':'))+';\n')
print('packed bytes',len(raw),'channels mean',rgba.mean(axis=(0,1)), 'sha256',data['sha256'])
