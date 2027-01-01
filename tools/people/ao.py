"""How shaded each point is by the rest of the body, and how thick the flesh behind it is (person1.npz -> ao.npz)."""
import numpy as np, trimesh
p=np.load('person1.npz');V=p['V'].astype(float);tri=p['tri'];mat=p['mat']
vis=np.isin(mat,[0,1,2,3,4,5,6,7,20]);T=tri[vis];m=trimesh.Trimesh(V,T,process=False)
from trimesh.ray.ray_pyembree import RayMeshIntersector
R=RayMeshIntersector(m)
skin=np.isin(mat,[0,1,20]);fn=np.cross(V[tri[:,1]]-V[tri[:,0]],V[tri[:,2]]-V[tri[:,0]]);N=np.zeros_like(V)
for k in range(3): np.add.at(N,tri[:,k],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
rng=np.random.default_rng(1);n=len(V);u=np.unique(tri[np.isin(mat,[0,1,2,3,20])])
def basis(n):
    a=np.where(np.abs(n[:,:1])<.8,[[1.,0,0]],[[0,1.,0]]);t=np.cross(a,n);t/=np.linalg.norm(t,axis=1,keepdims=True);return t,np.cross(n,t)
ao=np.zeros(n);K=128;t,b=basis(N[u])
for k in range(K):
    r=np.sqrt((k+.5)/K);a=k*2.399963+rng.random(len(u))*.6
    d=t*(r*np.cos(a))[:,None]+b*(r*np.sin(a))[:,None]+N[u]*np.sqrt(1-r*r)
    o=V[u]+N[u]*.03
    loc,ri,_=R.intersects_location(o,d,multiple_hits=False);h=np.full(len(u),1e9);h[ri]=np.linalg.norm(loc-o[ri],axis=1)
    ao[u]+=np.clip((h-1)/14,0,1)**.5*1. if False else np.where(h>25,1,(h/25)**.6)
ao/=K
th=np.full(n,40.)
acc=np.zeros(len(u));K=24
T2=RayMeshIntersector(trimesh.Trimesh(V,tri[skin],process=False))
for k in range(K):
    r=np.sqrt((k+.5)/K)*.6;a=k*2.399963
    d=-(t*(r*np.cos(a))+b*(r*np.sin(a))+N[u]*np.sqrt(1-r*r));o=V[u]-N[u]*.02
    loc,ri,_=T2.intersects_location(o,d,multiple_hits=False);h=np.full(len(u),4.);h[ri]=np.minimum(4,np.linalg.norm(loc-o[ri],axis=1));acc+=1/np.maximum(h,.05)
th[u]=10*K/acc
print(np.percentile(ao[u],[1,5,25,50,90]),np.percentile(th[u],[1,5,25,50,90]))
from scipy.spatial import cKDTree
face=np.unique(tri[mat==0]);lid=np.unique(tri[mat==10]);d,_=cKDTree(V[face]).query(V[lid]);print('lid shade distance',np.percentile(d,[0,10,50,90,100]))
ao[lid]=np.clip(d/.22,0,1)
np.savez('ao.npz',ao=ao,th=th)
