"""The average body standing with its arms down, and cloth let settle on it there (after drape.py has laid it on the scans' stance)."""
import json,base64,numpy as np,drape as D_
from drape import *
from scipy.spatial.transform import Rotation as Rn,Slerp
A_=json.load(open('avg.json'));f_=lambda k,t,c:np.frombuffer(base64.b64decode(A_[k]),t).reshape(-1,c)
JP,JSi,JSw=f_('P','f4',3).astype(float),f_('si','u2',4).astype(int),f_('sw','u2',4).astype(float);JSw=JSw/JSw.sum(1,keepdims=True)
M1=np.array(A_['M']).reshape(-1,4,4).transpose(0,2,1);M1[:,:3,3]*=100;J0=np.array(A_['J']);par=np.array(A_['parent'])
mat_=D['mat'];tr_=D['tri'];keep_=np.isin(mat_,[0,1,20,2,3,8,10]);ua=np.unique(tr_[keep_]);mA=np.full(len(V),-1);mA[ua]=np.arange(len(ua));skinA=mA[used]
print('body agrees to',np.abs(JP[skinA]-P).max().round(3),'cm')
q0=Rn.identity(len(M1));q1=Rn.from_matrix(M1[:,:3,:3])
def bonesAt(s):
    r=Rn.from_rotvec(q1.as_rotvec()*s).as_matrix();at=np.zeros_like(J0);at[0]=J0[0]
    for i in range(1,len(J0)): p=par[i];at[i]=at[p]+r[p]@(J0[i]-J0[p])
    M=np.zeros((len(J0),4,4));M[:,:3,:3]=r;M[:,:3,3]=at-np.einsum('ijk,ik->ij',r,J0);M[:,3,3]=1
    if s>=1: M=M1.copy()
    return M
def lbs(X,si,sw,M): B=(M[si]*sw[...,None,None]).sum(1);return np.einsum('ijk,ik->ij',B[:,:3,:3],X)+B[:,:3,3]
def bodyAt(s): return lbs(P,JSi[skinA],JSw[skinA],bonesAt(s))
P1=bodyAt(1);N1=normals(P1,T);tree1=cKDTree(P1)
e=np.abs(lbs(J0,np.arange(len(J0))[:,None].repeat(4,1),np.tile([1.,0,0,0],(len(J0),1)),bonesAt(.9999))-lbs(J0,np.arange(len(J0))[:,None].repeat(4,1),np.tile([1.,0,0,0],(len(J0),1)),M1)).max();print('chain agrees to',e.round(3),'cm')
def settle(X,T_,R,gap,hold=None,bend=.12,move=.9,rest=.9,sub=8,friction=.45,thick=.5,grav=981.,seed=0):
    """X as laid on the stance, R its cut lengths' places. Arms come down over `move` seconds and the cloth finds its folds."""
    n=len(X);e=np.sort(np.concatenate([T_[:,[0,1]],T_[:,[1,2]],T_[:,[2,0]]]),1);E,inv,ct=np.unique(e,axis=0,return_inverse=True,return_counts=True);L0=np.linalg.norm(R[E[:,0]]-R[E[:,1]],axis=1);opp=np.concatenate([T_[:,2],T_[:,0],T_[:,1]]);o=np.argsort(inv.reshape(-1),kind='stable');s0=np.cumsum(ct)-ct;two=ct==2;B=np.stack([opp[o[s0[two]]],opp[o[s0[two]+1]]],1);B0=np.linalg.norm(R[B[:,0]]-R[B[:,1]],axis=1);cE=colour(E,n);cB=colour(B,n)
    adj=sp.coo_matrix((np.ones(len(E)*2),(np.r_[E[:,0],E[:,1]],np.r_[E[:,1],E[:,0]])),(n,n)).tocsr();adj2=((adj@adj+adj)>0).tocsr()
    _,k0=tree.query(X,k=1);si,sw=JSi[skinA][k0],JSw[skinA][k0];w=np.ones(n) if hold is None else np.where(hold,.15,1.);v=np.zeros_like(X);dt=1/60/sub;aS=1e-7/dt/dt;steps=int((move+rest)*60);Pa=bodyAt(0);X00=X.copy();pairs=None
    ease=lambda t:t*t*(3-2*t)
    for st in range(steps):
        s=ease(min(1,(st+1)/(move*60)));Pb=bodyAt(s) if st<move*60 else P1;Nb=normals(Pb,T) if st<move*60 else N1;tr=cKDTree(Pb) if st<move*60 else tree1;damp=.985 if st<steps*.75 else .92
        Xh=lbs(X00,si,sw,bonesAt(s)) if hold is not None else None
        for q in range(sub):
            v[:,1]-=grav*dt;v*=damp**(1/3);Xp=X;X=X+v*dt;f=(q+1)/sub
            for c in cE:
                a,b=E[c].T;d=X[a]-X[b];l=np.linalg.norm(d,axis=1)+1e-9;lam=(l-L0[c])/(w[a]+w[b]+aS);lam=np.where(lam<0,lam*.5,lam);g=d/l[:,None]*lam[:,None];X[a]-=g*w[a][:,None];X[b]+=g*w[b][:,None]
            for c in cB:
                a,b=B[c].T;d=X[a]-X[b];l=np.linalg.norm(d,axis=1)+1e-9;lam=bend*(l-B0[c])/2;lam=np.where(lam>0,lam*.3,lam);g=d/l[:,None]*lam[:,None];X[a]-=g;X[b]+=g
            if q%4==0:
                pr=cKDTree(X).query_pairs(thick,output_type='ndarray')
                if len(pr): nb=np.asarray(adj2[pr[:,0],pr[:,1]]).ravel();pr=pr[~nb.astype(bool)]
                pairs=pr
            if pairs is not None and len(pairs):
                a,b=pairs.T;d=X[a]-X[b];l=np.linalg.norm(d,axis=1)+1e-9;lam=np.clip(thick-l,0,None)*.5;g=d/l[:,None]*lam[:,None];cnt=np.bincount(pairs.ravel(),minlength=n);cnt=np.maximum(cnt,1);dx=np.zeros_like(X)
                np.add.at(dx,a,g);np.add.at(dx,b,-g);X=X+dx/cnt[:,None]**.5
            if q%4==0: _,k=tr.query(X,k=1)
            bp=Pa[k]+(Pb[k]-Pa[k])*f;h=((X-bp)*Nb[k]).sum(1);gp=gap(P[k][:,1]) if callable(gap) else gap;hit=h<gp;X=X+np.where(hit,gp-h,0)[:,None]*Nb[k]
            bm=(Pb[k]-Pa[k])/sub;tang=(X-Xp)-bm;tang-=((tang*Nb[k]).sum(1))[:,None]*Nb[k];X=X-np.where(hit,friction,0)[:,None]*tang
            if hold is not None: X=X+(Xh-X)*np.where(hold,.25,0)[:,None]
            v=(X-Xp)/dt;sp_=np.linalg.norm(v,axis=1,keepdims=True);v*=np.minimum(1,400/(sp_+1e-9))
        Pa=Pb
    return X
