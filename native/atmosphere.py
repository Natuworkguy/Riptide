"""Small deterministic physical sky-radiance approximation for aerial perspective.

The earlier native depth composite sampled the visible sky band as its fog
colour, so tilting a camera, framing away from the horizon or covering it
with a wall changed the colour of identical distant geometry. The native
sky itself remains Cycles; this is a bounded single-scattering Rayleigh/Mie
model for the angular horizon radiance used by the distance composite.
"""
from __future__ import annotations
from functools import lru_cache
import math
import numpy as np

R0,R1=6371e3,6471e3
RAY=np.array([5.802e-6,13.558e-6,33.1e-6],np.float64)
OZONE=np.array([.65e-6,1.881e-6,.085e-6],np.float64)
MIE,MIE_EXT=3.996e-6,4.44e-6
HR,HM,G=8e3,1.2e3,.8
KINDS={"day":.8,"sunset":1.,"dusk":.7,"haze":3.,"overcast":5.,"night":.8}

def ozone(h):
    return np.maximum(0,1-np.abs(h-25e3)/15e3)

def densities(h):
    h=np.maximum(h,0)
    return np.stack([np.exp(-h/HR),np.exp(-h/HM),ozone(h)],axis=-1)

def sun_depth(points,s,steps=12):
    pp=np.sum(points*points,axis=-1);b=points@s
    ground=b*b-(pp-R0*R0)
    blocked=(ground>0)&(-b-np.sqrt(np.maximum(ground,0))>0)
    distance=np.maximum(0,-b+np.sqrt(np.maximum(0,b*b-(pp-R1*R1))))
    ds=distance/steps
    ts=(np.arange(steps)+.5)*ds[...,None]
    pos=points[...,None,:]+ts[...,None]*s
    altitude=np.linalg.norm(pos,axis=-1)-R0
    return np.sum(densities(altitude)*ds[...,None,None],axis=-2),~blocked

def look(directions,s,haze,altitude=2.,steps=24):
    d=np.asarray(directions,np.float64).copy()
    d[:,2]=np.maximum(.001,d[:,2]);d/=np.linalg.norm(d,axis=1,keepdims=True)
    origin=np.array([0,0,R0+altitude])
    b=d@origin;far=-b+np.sqrt(b*b-(origin@origin-R1*R1))
    edges=np.linspace(0,1,steps+1)**2
    ds=far[:,None]*np.diff(edges)
    t=far[:,None]*(edges[:-1]+edges[1:])*.5
    points=origin+d[:,None,:]*t[...,None]
    h=np.linalg.norm(points,axis=-1)-R0
    local=densities(h)*ds[...,None]
    view=np.cumsum(local,axis=1)-local*.5
    sun,visible=sun_depth(points,s)
    depth=view+sun
    trans=np.exp(-(depth[...,0,None]*RAY+depth[...,1,None]*(MIE_EXT*haze)+depth[...,2,None]*OZONE))
    trans*=visible[...,None]
    sr=np.sum(trans*local[...,0,None],axis=1);sm=np.sum(trans*local[...,1,None],axis=1)
    mu=np.clip(d@s,-1,1)
    pr=3/(16*math.pi)*(1+mu*mu)
    pm=3/(8*math.pi)*((1-G*G)*(1+mu*mu))/((2+G*G)*(1+G*G-2*G*mu)**1.5)
    return 20*(sr*RAY*pr[:,None]+sm*(MIE*haze)*pm[:,None])

def direction(angle,up):
    return (math.sin(angle)*math.cos(up),math.cos(angle)*math.cos(up),math.sin(up))

# Scene-linear calibration of the single-scatter solution to actual clear
# Cycles horizon samples at normal altitude; the additive term represents
# missing diffuse/multiple scattering. This is intentionally approximate,
# but independent of camera framing and sky/cloud coverage in the picture.
# (reference solar elevation, RGB scale, RGB diffuse fill)
CAL={
    "day":(28,(2.90,3.00,3.20),(1.50,1.82,2.25)),
    "sunset":(10,(2.02,2.55,3.30),(1.15,1.14,1.30)),
    "dusk":(-2,(1.64,2.70,5.90),(.04,.06,.12)),
    "haze":(20,(2.35,2.70,3.16),(1.47,1.46,1.61)),
    "overcast":(28,(1.20,1.26,1.31),(.80,.73,.80)),
    "night":(14,(.0304,.0368,.0457),(.021,.024,.027)),
}

@lru_cache(maxsize=48)
def horizon_palette(kind,el,power,altitude,dust,cover):
    e=math.radians(el);s=np.array([0.,math.cos(e),math.sin(e)])
    haze=KINDS.get(kind,1.)+max(0,dust)/40
    raw=look([direction(0,.035),direction(math.pi/2,.035),direction(math.pi,.035)],s,haze,altitude,steps=32)
    ref,scale,fill=CAL.get(kind,CAL["day"])
    # Diffuse sky energy diminishes naturally as sunlight falls below the
    # horizon and the camera climbs out of dense air.
    light=max(.001,math.sin(e)+.05)
    reference=max(.001,math.sin(math.radians(ref))+.05)
    ambient=min(2.5,(light/reference)**.65)*math.exp(-altitude/18000.)
    horizon=raw*np.asarray(scale)+np.asarray(fill)*ambient
    horizon*=.35+.65*max(0,min(2,power))
    mean=horizon.mean(axis=0)
    directional=max(0,min(1,power))*(.85 if kind=="overcast" else (1-.18*cover))
    return np.asarray(mean+(horizon-mean)*directional,dtype=np.float32)

def value(v,d=0.,lo=-1e9,hi=1e9):
    try:x=float(v)
    except (ValueError,TypeError):x=d
    return min(hi,max(lo,x)) if math.isfinite(x) else d

def palette(o,altitude):
    # Quantize very fine controls so a slowly moving camera doesn't churn
    # the tiny cache. Camera heading is deliberately absent.
    h=value(altitude,2,2,99000)
    h=2. if h<50 else 50.*2**(round(math.log2(h/50)*3)/3)
    return horizon_palette(o.get("sky") or "day",round(value(o.get("sunEl"),0,-10,90),1),
                           round(value(o.get("sunPower"),100,0,200)/100,3),round(h,2),
                           round(value(o.get("dust"),0,0,100),2),round(value(o.get("clouds"),0,0,100)/100,2))

def direction_weights(dirs,s):
    x,y=dirs[...,0],dirs[...,1]
    sun=np.asarray(s[:2],np.float32);length=float(np.linalg.norm(sun))
    denom=np.maximum(np.hypot(x,y)*max(1e-6,length),1e-6)
    cos=np.clip((x*sun[0]+y*sun[1])/denom,-1,1)
    return np.maximum(cos,0)**2,np.maximum(-cos,0)

def direction_colour(dirs,s,palette):
    positive,negative=direction_weights(dirs,s)
    toward,side,away=palette
    out=np.empty(dirs.shape,np.float32)
    for k in range(3):
        out[...,k]=side[k]+(toward[k]-side[k])*positive+(away[k]-side[k])*negative
    return out

def composite(rgb,positions,depth,camera,rotation,fov,o,air_fill=None,sun_dir=None,sun_power=0.):
    """In-place float32 RGB aerial perspective, with stable angular radiance.

    Position pass is scratch data owned by the caller. Only sky pixels
    need reconstructed camera rays; don't allocate a full second HxWx3
    ray grid. Per-channel composition avoids extra full RGB temporaries.
    """
    rgb=np.asarray(rgb,np.float32)
    dirs=np.asarray(positions,np.float32)
    cam=np.asarray(camera,np.float32)
    dirs-=cam[None,None,:]
    dist=np.sqrt(np.einsum("...i,...i->...",dirs,dirs,dtype=np.float32))
    np.divide(dirs,np.maximum(dist,1e-6)[...,None],out=dirs)
    sky=(depth>1e8)|~np.isfinite(depth)
    if sky.any():
        H,W=sky.shape;yy,xx=np.nonzero(sky)
        ty=math.tan(fov/2)
        d=np.empty((len(xx),3),np.float32)
        d[:,0]=(xx.astype(np.float32)+.5-W/2)/(H/2)*ty
        d[:,1]=-(yy.astype(np.float32)+.5-H/2)/(H/2)*ty
        d[:,2]=-1
        d=d@np.asarray(rotation,np.float32).T
        d/=np.maximum(np.linalg.norm(d,axis=1,keepdims=True),1e-6)
        dirs[sky]=d;dist[sky]=1e5
    haze=0. if value(o.get("volume"),0)>0 else value(o.get("haze"),0,0,100)
    fog=value(o.get("fog"),0,0,100)
    density=haze*4e-5+fog*2e-6
    b=1/max(1.,value(o.get("hazeFall"),250,1,1e7))
    bd=dirs[...,2]*dist*b
    # expm1 is accurate for nearly horizontal rays; clip the exponential
    # for rays below a local ground plane as the existing renderer does.
    integ=np.ones_like(dist)
    np.divide(-np.expm1(-np.clip(bd,-50,50)),bd,out=integ,where=np.abs(bd)>1e-4)
    amount=-np.expm1(-density*math.exp(-b*max(float(cam[2]),0.))*dist*integ)
    amount[sky]*=np.clip(1-dirs[...,2][sky]/.3,0,1)*.85
    inverse=1-amount
    physical=air_fill is None and sun_dir is not None
    if physical:
        p=palette(o,cam[2]);w1,w2=direction_weights(dirs,sun_dir)
    else:
        # Studio, City, Space, and uploaded HDRI retain their calibrated
        # source radiance; unknown non-solar worlds use a fixed ambient tint.
        air=np.asarray(air_fill if air_fill is not None else [.275,.325,.4],np.float32)
    glow=value(o.get("hazeGlow"),60,0,300)/100*max(0,sun_power)
    if physical:glow*=.55 # Mie scattering is already in the base radiance.
    if sun_dir is not None and glow:
        s=np.asarray(sun_dir,np.float32)
        mu=np.clip(np.einsum("...i,i->...",dirs,s,dtype=np.float32),0,1)
        forward=(mu**6*.6+mu**40*1.4)*glow
    else:forward=0
    for c,k in enumerate((1.25,1.05,.8)):
        base=p[1,c]+(p[0,c]-p[1,c])*w1+(p[2,c]-p[1,c])*w2 if physical else air[c]
        rgb[...,c]=rgb[...,c]*inverse+base*(1+k*forward)*amount
    return rgb
