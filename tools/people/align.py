"""Finds how the head sits on the body."""
import numpy as np
from scipy.spatial import cKDTree as K
i=np.load('ict.npz');m=np.load('mhr0.npz')
V=i['V'];B=m['V'];S=m['S']
hd=B[(B[:,1]>146)]
t=K(hd)
eye=lambda a,b:(V[a:b].min(0)+V[a:b].max(0))/2
eL=eye(21451,22220);eR=eye(23021,23790);print('ict eyes',eL,eR)
src=V[:6706]
s=6.4/(eL[0]-eR[0]);R=np.eye(3);T=np.array([0,162.5,10.5])-s*(eL+eR)/2
for k in range(80):
    P=s*src@R.T+T;d,ix=t.query(P);w=d<np.quantile(d,.8);Q=hd[ix]
    a=src[w];q=Q[w];ca=a.mean(0);cq=q.mean(0);H=(a-ca).T@(q-cq);U,D,Vt=np.linalg.svd(H);sg=np.sign(np.linalg.det(Vt.T@U.T));Dg=np.diag([1,1,sg]);R=Vt.T@Dg@U.T;s=(D*[1,1,sg]).sum()/((a-ca)**2).sum();T=cq-s*R@ca
print('scale',s,'d',d.mean(),'R',np.round(R,3),'T',T)
A=s*V@R.T+T
print('eyes',s*R@eL+T,s*R@eR+T,'top',A[:11248,1].max(),'min',A[:11248].min(0),A[:11248].max(0))
np.savez('align.npz',s=s,R=R,T=T)
# distance of neck verts
P=A[:11248];tb=K(B);d,_=tb.query(P)
for y in range(134,176,3):
    q=(P[:,1]>=y)&(P[:,1]<y+3);print(y,q.sum(),d[q].mean().round(2) if q.any() else '',d[q].max().round(2) if q.any() else '')
