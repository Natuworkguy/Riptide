"""Joins the scan-based head and body into one person and saves everything the later steps need."""
import numpy as np, trimesh
from collections import defaultdict
i=np.load('ict.npz');m=np.load('mhr1.npz');m0=np.load('mhr0.npz');al=np.load('align.npz')
s,R,T=al['s'],al['R'],al['T']
IV=s*i['V']@R.T+T; ID=s*i['ID']@R.T; EX=s*i['EX']@R.T; exn=list(i['ex'])
BV=m['V'].astype(float);BS=m['S'][list(range(20))+[40,41,42]].astype(float);BF=m['F'];BFU=m['FU'];BUV=m['UV'];W=m['W'].astype(float);names=list(m['names'])
for nm in ('c_jaw','c_teeth','r_eye','l_eye'): W[:,names.index('c_head')]+=W[:,names.index(nm)];W[:,names.index(nm)]=0
nI,nB=len(IV),len(BV)
cut=lambda P:P[...,1]-(147.4-.42*(P[...,2]-1))
def closest(P,V,F):
    q,d,t=trimesh.proximity.closest_point(trimesh.Trimesh(V,F,process=False),P)
    b=np.clip(trimesh.triangles.points_to_barycentric(V[F[t]],q),0,1);return q,t,b/b.sum(1,keepdims=True)
sm=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
# --- the head's neck follows the body's own surface, more the lower it is
fi=cut(IV);nk=np.where((fi<14)&(np.arange(nI)<11248))[0]
q,t,b=closest(IV[nk],BV,BF);q0=closest(IV[nk],m0['V'].astype(float),m0['F'])[0]
w=np.zeros(nI);w[nk]=1-sm((fi[nk]-1.2)/7.0)
HV=IV.copy();HV[nk]+=(q0-IV[nk])*w[nk,None]
HB=np.zeros((len(BS),nI,3));HB[:,nk]=np.einsum('kvca,vc->kva',BS[:,BF[t]],b)
HW=np.zeros((nI,len(names)));HW[:,names.index('c_head')]=1;HW[nk]=np.einsum('vck,vc->vk',W[BF[t]],b);HW/=HW.sum(1,keepdims=True)
# --- everything as one list of points and triangles, each corner with its place on its texture
V=np.vstack([HV,BV]);AID=np.concatenate([ID*(1-w)[None,:,None],np.zeros((len(ID),nB,3))],1);AEX=np.concatenate([EX*(1-w)[None,:,None],np.zeros((len(EX),nB,3))],1)
ABS=np.concatenate([HB,BS],1);AW=np.vstack([HW,W])
tri,uv,mat=[],[],[]
VT=i['VT']
for f,k in zip(i['F'],i['M']):
    c=[(f[j],f[4+j]) for j in range(4) if f[j]>=0]
    for a in ([0,1,2],[0,2,3])[:len(c)-2]: tri.append([c[j][0] for j in a]);uv.append([VT[c[j][1]] for j in a]);mat.append(k)
nh=len(tri);tri=np.vstack([np.array(tri),BF+nI]);uv=np.vstack([np.array(uv,float),BUV[BFU]]);mat=np.concatenate([mat,np.full(len(BF),20)])
skin=np.array([(a<11248).all() for a in tri[:nh]]+[True]*len(BF));body=mat==20
# --- both cut along a clean ring
new=[]  # (a,b,t)
def clip(mask,g,level,sign):
    """keeps the part of the triangles in MASK where sign*(g-level)>=0; returns kept triangles and the rim's edges"""
    memo={};T,U,M,rim=[],[],[],[]
    h=sign*(g-level)
    for x in np.where(mask)[0]:
        v=tri[x];inn=h[v]>=0
        if inn.all(): T.append(v.tolist());U.append(uv[x]);M.append(mat[x]);continue
        if not inn.any(): continue
        P,Q=[],[]
        for j in range(3):
            a,b_=v[j],v[(j+1)%3];ua,ub=uv[x][j],uv[x][(j+1)%3]
            if h[a]>=0:P.append(int(a));Q.append(ua)
            if (h[a]>=0)!=(h[b_]>=0):
                k=(min(a,b_),max(a,b_));t_=h[a]/(h[a]-h[b_])
                if k not in memo:
                    memo[k]=len(V)+len(new);new.append((a,b_,t_))
                P.append(memo[k]);Q.append(ua+(ub-ua)*t_)
        cutv=[p for p in P if p>=len(V)]
        for j in range(1,len(P)-1): T.append([P[0],P[j],P[j+1]]);U.append(np.array([Q[0],Q[j],Q[j+1]]));M.append(mat[x])
        for j in range(len(P)):
            a,b_=P[j],P[(j+1)%len(P)]
            if a>=len(V) and b_>=len(V): rim.append((a,b_))
    return T,U,M,rim
g=cut(V);near=np.hypot(V[:,0],V[:,2]-4)<15
hi=skin&~body;T1,U1,M1,r1=clip(hi,g,.45,1)
gb=np.where(near|(g<0),g,-9.);T2,U2,M2,r2=clip(body,gb,-.45,-1)
n0=len(V);na,nb_,nt=[np.array(x) for x in zip(*new)]
mix=lambda A,ax=0:np.concatenate([A,(np.take(A,na,ax)*(1-nt).reshape([-1 if d==ax else 1 for d in range(A.ndim)])+np.take(A,nb_,ax)*nt.reshape([-1 if d==ax else 1 for d in range(A.ndim)]))],ax)
V=mix(V);AID=mix(AID,1);AEX=mix(AEX,1);ABS=mix(ABS,1);AW=mix(AW);nw=mix(np.concatenate([w,np.zeros(nB)]))
def chain(E):
    nx=dict(E);out=[]
    while nx:
        a=next(iter(nx));L=[a];c=nx.pop(a)
        while c!=a and c in nx: L.append(c);c=nx.pop(c)
        out.append(L)
    return max(out,key=len)
H,B=chain(r1),chain(r2);print('rims',len(H),len(B),len(r1),len(r2))
ang=lambda P:np.arctan2(P[:,0],P[:,2]-.5)
def order(L):
    a=np.unwrap(ang(V[L]));L=L if a[-1]>a[0] else L[::-1];k=int(np.argmin(ang(V[L])));return L[k:]+L[:k]
H,B=order(H),order(B);ah=np.unwrap(np.append(ang(V[H]),0));ab=np.unwrap(np.append(ang(V[B]),0));ah[-1]=ah[0]+2*np.pi;ab[-1]=ab[0]+2*np.pi
strip=[];x=y=0
while x<len(H) or y<len(B):
    a0,a1=H[x%len(H)],H[(x+1)%len(H)];b0,b1=B[y%len(B)],B[(y+1)%len(B)]
    if x<len(H) and (y>=len(B) or ah[x+1]<ab[y+1]): strip.append([a0,b0,a1]);x+=1
    else: strip.append([a0,b0,b1]);y+=1
strip=np.array(strip);n=np.cross(V[strip[:,1]]-V[strip[:,0]],V[strip[:,2]]-V[strip[:,0]]);c=V[strip].mean(1)-[0,0,.5]
if ((n[:,[0,2]]*c[:,[0,2]]).sum(1)<0).mean()>.5: strip=strip[:,[0,2,1]]
_,tt,_=closest(V[strip].mean(1),BV,BF)
SU=np.stack([np.einsum('vc,vca->va',trimesh.triangles.points_to_barycentric(BV[BF[tt]],V[strip[:,k]]),BUV[BFU[tt]]) for k in range(3)],1)
rest=np.where(~skin)[0]
tri=np.vstack([T1,T2,strip,tri[rest]]).astype(int);uv=np.concatenate([np.array(U1),np.array(U2),SU,uv[rest]]);mat=np.concatenate([M1,M2,np.full(len(strip),20),mat[rest]])
# --- the join eased over by its neighbours, kept on the body's fine surface
nbr=defaultdict(set)
for a in tri[mat==20].tolist()+tri[(mat<2)].tolist():
    for j in range(3): nbr[a[j]].add(a[(j+1)%3]);nbr[a[(j+1)%3]].add(a[j])
g=cut(V);band=np.array([v for v in nbr if abs(g[v])<3.5 and np.hypot(*V[v][[0,2]])<14]);fade=(1-sm(np.abs(g[band])/3.5))
flat=np.concatenate([list(nbr[v]) for v in band]);seg=np.repeat(np.arange(len(band)),[len(nbr[v]) for v in band]);cnt=np.bincount(seg)
def ease(A,k):   # A: (..., points, 3)
    av=np.stack([np.bincount(seg,A[flat,d])/cnt for d in range(A.shape[1])],1);A[band]+=k*fade[:,None]*(av-A[band])
for it in range(14):
    ease(V,.5)
    if it%5==4: V[band]+=(closest(V[band],m0['V'].astype(float),m0['F'])[0]-V[band])*np.maximum(nw[band],(band>=nI)*1.)[:,None]
for A in (ABS,AID,AEX):
    for k in range(len(A)):
        for it in range(8): ease(A[k],.5)
for it in range(6): ease(AW,.5)
AW/=AW.sum(1,keepdims=True)
np.savez('person1.npz',V=V,tri=tri,uv=uv,mat=mat,mats=i['mats'],nI=nI,nB=nB,ID=AID.astype('f4'),BS=ABS.astype('f4'),EX=AEX.astype('f4'),exn=exn,W=AW.astype('f4'),names=names,G=m['G'],parent=m['parent'])
print(V.shape,tri.shape,np.bincount(mat))
