"""Finite height-integral math and deterministic angular sky inputs."""
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.atmosphere import composite,palette,direction_colour

def uniform_old(rgb,P,Z,cam,o,air):
    v=P-cam[None,None,:];dist=np.linalg.norm(v,axis=-1);dirs=v/np.maximum(dist,1e-6)[...,None]
    # no background in this fixture; actual sky pixels covered by smoke
    b=1/max(1.,float(o["hazeFall"]));dh=dirs[...,2]*dist
    density=o["haze"]*4e-5+o["fog"]*2e-6;bd=b*dh
    k=np.where(np.abs(bd)>1e-4,(1-np.exp(-np.clip(bd,-50,50)))/np.where(np.abs(bd)>1e-4,bd,1),1)
    amount=1-np.exp(-density*np.exp(-b*max(cam[2],0))*dist*k)
    return rgb*(1-amount[...,None])+air*amount[...,None]

rng=np.random.default_rng(42)
P=rng.uniform(-250,250,(120,200,3)).astype(np.float32)
P[...,2]=np.abs(P[...,2]);rgb=rng.random(P.shape,dtype=np.float32)*3
Z=np.ones(P.shape[:2],np.float32)*30;cam=np.array([0,0,32.],np.float64)
o={"haze":25,"fog":2,"hazeFall":100}
air=np.array([.4,.35,.6])
want=uniform_old(rgb,P,Z,cam,o,air)
got=composite(rgb.copy(),P.copy(),Z,cam,np.eye(3),.8,o,air,None,0)
assert got.dtype==np.float32 and np.isfinite(got).all()
assert np.max(np.abs(want-got))<2e-6
for kind in ("day","sunset","dusk","haze","overcast","night"):
    for el in (-10,-2,0,20,80):
        for h in (2,100,10000):
            a=palette({"sky":kind,"sunEl":el,"sunPower":100,"clouds":45},h)
            assert np.isfinite(a).all() and (a>=0).all()
zen=np.array([[[0,0,1],[0,0,-1],[0,1,0]]],np.float32)
c=direction_colour(zen,np.array([0,1,.2]),palette({"sky":"sunset","sunEl":10},2));assert np.isfinite(c).all()
# Invalid/infinite depth is safely treated as sky rather than poisoning
# every following denominator.
bad=Z.copy();bad[0,0]=np.inf;bad[1,1]=np.nan
safe=composite(rgb.copy(),P.copy(),bad,cam,np.eye(3),.8,o,air,None,0)
assert np.isfinite(safe).all()
print("PASS stable angular atmosphere and float32 uniform-composite parity")
