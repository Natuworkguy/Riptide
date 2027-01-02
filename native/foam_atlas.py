"""A periodic scalar whitewater microstructure, shared with the editor shader.

Only the small-scale torn strand/patch weights are baked, not whitecap
placement, wave motion, illumination or water colour. Two metres per tile; also carries two independent scalar capillary heights.
"""
import numpy as np
from .cloud_atlas import noise, smooth, lattice

SIZE=512
SPAN=2.

def build(size=SIZE):
    out=np.empty((size,size,4),np.uint8)
    x=(np.arange(size,dtype=np.float32)+.5)[None,:]/size
    for start in range(0,size,64):
        stop=min(start+64,size)
        y=(np.arange(start,stop,dtype=np.float32)+.5)[:,None]/size
        X=x+.0475*noise(x,y,28,1731);Y=y+.0475*noise(x,y,28,1759)
        torn=smooth(.42,.75,noise(X,Y,84,1811))
        ridge=1-smooth(.025,.11,np.abs(noise(X,Y*2,80,1877)-.52))
        detail=np.maximum(ridge*(.12+.88*torn)*.92,torn*.58)
        patch=smooth(.36,.70,.7*noise(x,y,11,1901)+.3*noise(x,y,19,1933))
        out[start:stop,:,0]=np.rint(255*detail).astype(np.uint8)
        out[start:stop,:,1]=np.rint(255*patch).astype(np.uint8)
        # Independent gravity-capillary height fields, stretched along two
        # directions. The integer shears preserve tile seams. These channels
        # carry only scalar surface height, never light or normal colours.
        wind=.68*noise(x,y*3,9,2111)+.32*noise(x+y,y*2,17,2137)
        cross=.65*noise(x*2+y,y*3,19,2179)+.35*noise(x-y,y*2,31,2203)
        out[start:stop,:,2]=np.rint(255*wind).astype(np.uint8)
        out[start:stop,:,3]=np.rint(255*cross).astype(np.uint8)
    lattice.cache_clear()
    return out

def image(world):
    old=getattr(world,"_ocean_foam_atlas",None)
    if old is not None:return old
    im=world.bpy.data.images.new("ocean-foam-atlas",width=SIZE,height=SIZE,alpha=True,float_buffer=False)
    im.colorspace_settings.name="Non-Color";im.alpha_mode="CHANNEL_PACKED"
    pixels=build().astype(np.float32);pixels*=1/255
    im.pixels.foreach_set(pixels.ravel());im.update();world._ocean_foam_atlas=im
    return im

def release(world):
    im=getattr(world,"_ocean_foam_atlas",None)
    if im is not None and im.users==0:
        world.bpy.data.images.remove(im);world._ocean_foam_atlas=None
