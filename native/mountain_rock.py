"""The same small original CC0 scalar tile used by the interactive terrain."""
import base64,json,hashlib
from pathlib import Path
import numpy as np

PATH=Path(__file__).resolve().parents[1]/'static'/'mountain-rock-texture.js'

def read():
    raw=json.loads(PATH.read_text().split('window.RiptideMountainRock = ',1)[1].strip().rstrip(';'))
    n=raw['n'];span=float(raw['span']);data=base64.b64decode(raw['base64'],validate=True)
    if n!=256 or span!=1.5 or len(data)!=n*n*4 or hashlib.sha256(data).hexdigest()!=raw['sha256']:
        raise ValueError('Invalid mountain rock microstructure')
    return np.frombuffer(data,np.uint8).reshape(n,n,4),span

def image(world):
    old=getattr(world,'_mountain_rock_tile',None)
    if old is not None:return old
    data,_=read();im=world.bpy.data.images.new('mountain-rock-microstructure',width=256,height=256,alpha=True,float_buffer=False)
    im.colorspace_settings.name='Non-Color';im.alpha_mode='CHANNEL_PACKED'
    pixels=data.astype(np.float32);pixels*=1/255;im.pixels.foreach_set(pixels.ravel());im.update();world._mountain_rock_tile=im
    return im

def release(world):
    im=getattr(world,'_mountain_rock_tile',None)
    if im is not None and im.users==0:
        world.bpy.data.images.remove(im);world._mountain_rock_tile=None
