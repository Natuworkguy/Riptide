"""Periodic, physically scaled cloud density atlas.

The density field is shared by every camera and solar angle. Baking only the
four scalar cloud-body fields, not sky radiance, keeps the real sun, directional
extinction and shadows fully dynamic. Wind is a continuous texture coordinate
offset, so no texture is rebuilt as the timeline is scrubbed.
"""
from functools import lru_cache
import numpy as np

SIZE=1024
SPAN_KM=64.
HEIGHTS=(3.15,2.6,2.05,1.5)

def _hash(x,y,seed):
    # Native uint32 overflow is intentional. Repeat the lattice at both tile
    # boundaries, not the interpolation samples.
    h=x.astype(np.uint32)*np.uint32(374761393)+y.astype(np.uint32)*np.uint32(668265263)+np.uint32(seed)
    h=(h^(h>>np.uint32(13)))*np.uint32(1274126177)
    return ((h^(h>>np.uint32(16))).astype(np.float32)/np.float32(4294967296.))

@lru_cache(maxsize=32)
def lattice(cells,seed):
    y,x=np.indices((cells,cells),dtype=np.uint32)
    return _hash(x,y,seed)

def noise(x,y,cells,seed):
    xx=x*cells; yy=y*cells
    xf=np.floor(xx); yf=np.floor(yy)
    xi=xf.astype(np.int32); yi=yf.astype(np.int32)
    u=xx-xf; v=yy-yf
    u=u*u*(3-2*u);v=v*v*(3-2*v)
    x0=xi%cells;x1=(xi+1)%cells;y0=yi%cells;y1=(yi+1)%cells
    grid=lattice(cells,seed)
    a,b,c,d=grid[y0,x0],grid[y0,x1],grid[y1,x0],grid[y1,x1]
    return (a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v).astype(np.float32)

def smooth(a,b,v):
    t=np.clip((v-a)/(b-a),0,1);return t*t*(3-2*t)

def weather_fields(x,y):
    # Connected, asymmetric weather clusters. Large scale coverage persists
    # from the flat cloud base to the cauliflower tops; only the smaller
    # erosion lobes drift with altitude within a cluster.
    wx=x+.035*(noise(x,y,9,401)-.5)
    wy=y+.035*(noise(x,y,9,405)-.5)
    weather=.68*noise(wx,wy,6,503)+.32*noise(wx,wy,13,541)
    return wx,wy,smooth(.27,.75,weather)

def layer_body(wx,wy,cluster,layer):
    z=(3-layer)/3
    h=wx+z*.012;v=wy-z*.009
    broad=.58*noise(h,v,23,721)+.27*noise(h,v,46,739)+.15*noise(h,v,97,761)
    billow=smooth(.25,.83,noise(h,v,75,911))
    erosion=noise(h,v,173,1009)-.5
    micro=noise(h,v,310,1049)-.5
    # Atmospheric convection produces a coherent mass, not independent
    # dots on every slice. Weather controls broad empty sky/cluster edges.
    return np.clip(.33+.46*broad+.34*(cluster-.5)+.13*billow+.095*erosion+.045*micro-.04*z*z,0,1)

def body(x,y,layer):
    return layer_body(*weather_fields(x,y),layer)

@lru_cache(maxsize=1)
def build(size=SIZE):
    out=np.empty((size,size,4),np.uint8)
    x=(np.arange(size,dtype=np.float32)+.5)/size
    for start in range(0,size,64):
        stop=min(size,start+64)
        y=((np.arange(start,stop,dtype=np.float32)+.5)/size)[:,None]
        weather=weather_fields(x[None,:],y)
        for layer in range(4):
            out[start:stop,:,layer]=np.rint(layer_body(*weather,layer)*255).astype(np.uint8)
    lattice.cache_clear()
    out.flags.writeable=False
    return out
