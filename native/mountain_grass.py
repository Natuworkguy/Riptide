"""World-anchored meadow sampling for the native mountain renderer.

Each tile owns one deterministic candidate sequence. Lower density rings
use prefixes of the same sequence, so camera movement does not reroll an
entire meadow and disappearing far blades are a stable subset.
"""
import math
import numpy as np

TILE=8.
DENSITIES=(40.,26.,7.)
RADIUS=240.


def seed(tx,tz):
    h=(int(tx)*374761393+int(tz)*668265263+19317)&0xffffffff
    h=((h^(h>>13))*1274126177)&0xffffffff
    return (h^(h>>16))&0xffffffff


def tile(tx,tz,lod):
    count=int(TILE*TILE*DENSITIES[lod]);rng=np.random.default_rng(seed(tx,tz))
    v=rng.random((count,9),dtype=np.float32)
    v[:,0]=(v[:,0]+tx)*TILE;v[:,1]=(v[:,1]+tz)*TILE
    return v


def distances(width=1920,fov=50.):
    # Near blade widths remain actual thin folded surfaces. Very long
    # lenses or 4K+ renders conservatively keep full detail farther out.
    v=math.tan(math.radians(max(5.,min(150.,float(fov))))/2)
    near=max(15.,float(width)*.004/max(.1,2.4*v))
    near=min(110.,near)
    near=math.ceil(near/TILE)*TILE
    return near,min(RADIUS,math.ceil(max(60.,4*near)/TILE)*TILE)


def candidates(cam,look,width=1920,fov=50.,radius=RADIUS,altitude=0.):
    cx,cz=float(cam[0]),float(cam[2]);fx,fz=map(float,look);ln=math.hypot(fx,fz)
    full=ln<1e-8
    if not full:fx,fz=fx/ln,fz/ln
    near,mid=distances(width,fov)
    # An actual 8m square can intersect the view even if its centre is
    # outside. Include a conservative angular margin plus all nearby tiles.
    radius=max(8.,min(RADIUS,float(radius)));edge=TILE*math.sqrt(.5);half=math.pi if full else max(.95,math.radians(float(fov))/2+.40)
    specs=[];counts=np.array([int(TILE*TILE*d) for d in DENSITIES]);capacity=0
    for tz in range(math.floor((cz-radius)/TILE),math.floor((cz+radius)/TILE)+1):
        for tx in range(math.floor((cx-radius)/TILE),math.floor((cx+radius)/TILE)+1):
            x=(tx+.5)*TILE-cx;z=(tz+.5)*TILE-cz;d=math.hypot(x,z)
            # Distance to tile, not to centre: conservative geometry for
            # the nearer half of each tile. Small 360-degree patch for
            # underfoot/contact shadows, view wedge beyond it.
            dmin=max(0.,d-edge)
            if dmin>radius:continue
            if not full and dmin>8. and (x*fx+z*fz)/max(d,1e-8)<math.cos(min(math.pi,half+math.asin(min(1.,edge/max(d,edge))))):continue
            # A conservative slant distance avoids near-detail allocation
            # directly beneath high overhead cameras. Keep half the measured
            # altitude as a margin for steep terrain around the centre.
            detail_d=math.hypot(dmin,max(0.,altitude*.5))
            lod=0 if detail_d<near else 1 if detail_d<mid else 2
            specs.append((tx,tz,lod));capacity+=int(counts[lod])
    # Allocate the upper bound once, then fill a stable prefix. Concatenating
    # hundreds of per-tile arrays held two copies of an entire meadow.
    rows=np.empty((capacity,9),np.float32);lods=np.empty(capacity,np.int8);at=0
    for tx,tz,lod in specs:
        values=tile(tx,tz,lod)
        # Clip only the very far boundary; the same physical tile retains
        # its exact seed, positions and attributes everywhere.
        dx=values[:,0]-cx;dz=values[:,1]-cz;r2=dx*dx+dz*dz
        valid=r2<=radius*radius
        if not full:valid&=((r2<64.)|((dx*fx+dz*fz)>=math.cos(half)*np.sqrt(r2)))
        # The edge-most part of a tile may use a lower LOD than its
        # nearest corner. Keep the matching deterministic prefix rather
        # than overpopulating every boundary tile at the highest density.
        point_d=np.sqrt(r2+max(0.,altitude*.5)**2)
        levels=np.where(point_d<near,0,np.where(point_d<mid,1,2)).astype(np.int8)
        valid&=np.arange(len(values))<counts[levels]
        n=int(np.count_nonzero(valid));rows[at:at+n]=values[valid];lods[at:at+n]=levels[valid];at+=n
    return rows[:at],lods[:at]
