"""Garments cut from the body's own surface, sewn a little bigger than it, and let fall on it as cloth: drape.py name..."""
import numpy as np, sys, time
from scipy.spatial import cKDTree
import scipy.sparse as sp
D=np.load('person1.npz',allow_pickle=True);V=D['V'].astype(float)-1.05*D['BS'][0].astype(float);tri=D['tri'];mat=D['mat'];names=[str(n) for n in D['names']];W=D['W'];G={n:D['G'][k][:3,3] for k,n in enumerate(names)}
skin=np.isin(mat,[0,1,20]);T=tri[skin];used=np.unique(T);re=np.full(len(V),-1);re[used]=np.arange(len(used));T=re[T];P=V[used];WW=W[used]
def normals(P,T):
    f=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]);N=np.zeros_like(P)
    for k in range(3): np.add.at(N,T[:,k],f)
    return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-12)
N=normals(P,T);tree=cKDTree(P)
arm=np.array([any(s in n for s in('uparm','lowarm','wrist','index','middle','ring','pinky','thumb')) for n in names]);leg=np.array([any(s in n for s in('upleg','lowleg','foot','ball','talocrural','subtalar','transversetarsal')) for n in names])
wa=WW[:,arm].sum(1);wl=WW[:,leg].sum(1)
def along(p,pts):  # distance along a chain of joints, and the nearest place on it
    s=np.zeros(len(p));best=np.full(len(p),1e9);c=np.zeros_like(p);L=0
    for i,(a,b) in enumerate(zip(pts[:-1],pts[1:])):
        d=b-a;l=np.linalg.norm(d);t=(p-a)@d/l/l;t=np.clip(t,-9 if i==0 else 0,9 if i==len(pts)-2 else 1);q=a+t[:,None]*d;e=np.linalg.norm(p-q,axis=1);m=e<best;best[m]=e[m];c[m]=q[m];s[m]=L+t[m]*l;L+=l
    return s,c
A={1:[G['l_uparm'],G['l_lowarm'],G['l_wrist']],-1:[G['r_uparm'],G['r_lowarm'],G['r_wrist']]};LG={1:[G['l_upleg'],G['l_lowleg'],G['l_foot']],-1:[G['r_upleg'],G['r_lowleg'],G['r_foot']]}
def limb(p,ch):
    s=np.zeros(len(p));c=np.zeros_like(p)
    for g in(1,-1): m=p[:,0]*g>=0;s[m],c[m]=along(p[m],ch[g])
    return s,c
sa,ca=limb(P,A);sl,cl=limb(P,LG)
x,y,z=P.T;ax=np.abs(x)
def neck(r=7.4,drop=0,vee=0,back=0): # the opening round the neck: how wide, how far it falls in front, or the depth of a V
    u=np.clip(ax/r,0,1.1)**2;line=np.where(z>0,139.8-drop+(5.2+drop)*u,144.6-back+(1.2+back)*u);q=np.maximum(np.hypot(x,(z+.4)*np.where(z<0,1.12,.98))-r,line-y)
    if vee: q=np.where((z>0)&(y>112),np.minimum(q,np.where(y>140-vee,ax-(y-(140-vee))*(r/(vee+4)),99)),q)
    return np.minimum(q,150.5-y)
far=lambda c:np.where(c,99.,-1.)
def cut(P,T,f):
    f=np.where(np.abs(f)<1e-4,1e-4,f);keep=(f[T]>0);n=keep.sum(1);out=[T[n==3]];newp=[P];cnt=len(P);mid={}
    def m(a,b):
        nonlocal cnt
        k=(min(a,b),max(a,b))
        if k not in mid: t=f[a]/(f[a]-f[b]);newp.append((P[a]+(P[b]-P[a])*t)[None]);mid[k]=cnt;cnt+=1
        return mid[k]
    add=[]
    for t in T[(n==1)|(n==2)]:
        g=f[t]>0
        i=int(np.argmax(g)) if g.sum()==1 else int(np.argmin(g));a,b,c=t[i],t[(i+1)%3],t[(i+2)%3]
        if g.sum()==1: add.append((a,m(a,b),m(a,c)))
        else: u,v=m(a,b),m(a,c);add+=[(u,b,c),(u,c,v)]
    return clean(np.concatenate(newp),np.concatenate([out[0],np.array(add,int).reshape(-1,3)]))
def clean(P,T):
    u=np.unique(T);r=np.full(len(P),-1);r[u]=np.arange(len(u));return P[u],r[T]
def loops(T):
    e=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]);k=set(map(tuple,e.tolist()));nx={a:b for a,b in k if (b,a) not in k};out=[]
    while nx:
        s=next(iter(nx));l=[s];c=nx.pop(s)
        while c!=s and c in nx: l.append(c);c=nx.pop(c)
        out.append(l)
    return out
def biggest(P,T):
    n=len(P);e=np.concatenate([T[:,[0,1]],T[:,[1,2]]]);c,l=sp.csgraph.connected_components(sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),directed=False);k=np.bincount(l[T[:,0]]).argmax();return clean(P,T[l[T[:,0]]==k])
def remesh(P,T,size,it=6):
    import pymeshlab as ml
    ms=ml.MeshSet();ms.add_mesh(ml.Mesh(P,T));ms.meshing_isotropic_explicit_remeshing(iterations=it,targetlen=ml.PureValue(size),adaptive=False,checksurfdist=False,featuredeg=60);m=ms.current_mesh();return clean(m.vertex_matrix().copy(),m.face_matrix().copy())
def tube(P,T,yc,hem,flare,front=0,steps=None):
    """Carries the garment on below yc as an open tube round both legs."""
    L=[l for l in loops(T) if abs(np.mean(P[l,1])-yc)<1.5];L=max(L,key=len);r=P[L];m=int(steps or (yc-hem)/1.3);pts=[P];tt=[T];prev=np.array(L);n=len(L);cnt=len(P);c=r.mean(0)
    body=used is not None
    for i in range(1,m+1):
        u=i/m;yy=yc+(hem-yc)*u;q=r.copy();d=(r-c)*[1,0,1];ln=np.linalg.norm(d,axis=1,keepdims=True);q=c*[1,0,1]+d*(1+0*u)+d/ln*flare*(yc-hem)*u;q[:,1]=yy
        pts.append(q);cur=np.arange(cnt,cnt+n);cnt+=n;a,b=prev,np.roll(prev,-1);e,f=cur,np.roll(cur,-1);tt.append(np.stack([a,e,b],1));tt.append(np.stack([b,e,f],1));prev=cur
    # turned the same way round as the rest
    X=np.concatenate(pts);TT=np.concatenate(tt[1:]);
    fn=np.cross(X[TT[:,1]]-X[TT[:,0]],X[TT[:,2]]-X[TT[:,0]]);o=((X[TT].mean(1)-c)*[1,0,1]*fn).sum()
    if o<0: TT=TT[:,::-1]
    return X,np.concatenate([T,TT])
def colour(E,n):
    col=np.full(len(E),-1);seen=[set() for _ in range(n)]
    for i,(a,b) in enumerate(E):
        c=0
        while c in seen[a] or c in seen[b]: c+=1
        col[i]=c;seen[a].add(c);seen[b].add(c)
    return [np.where(col==c)[0] for c in range(col.max()+1)]
def drape(X,T,ease,gap,secs=1.6,stiff=1.,bend=.12,hold=None,seed=0,grav=981.,sub=9,friction=.5,noise=.12,tight=None):
    """X at the body; ease(X)->the places it was cut to lie at, from which its lengths come."""
    n=len(X);R=ease(X);e=np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1);E,inv,ct=np.unique(e,axis=0,return_inverse=True,return_counts=True)
    L0=np.linalg.norm(R[E[:,0]]-R[E[:,1]],axis=1);opp=np.concatenate([T[:,2],T[:,0],T[:,1]]);o=np.argsort(inv.reshape(-1),kind='stable');s=np.cumsum(ct)-ct;two=ct==2;B=np.stack([opp[o[s[two]]],opp[o[s[two]+1]]],1);B0=np.linalg.norm(R[B[:,0]]-R[B[:,1]],axis=1)
    cE=colour(E,n);cB=colour(B,n);rng=np.random.default_rng(seed);d,k=tree.query(X,k=1);X=X+normals(X,T)*rng.random(n)[:,None]*noise;v=np.zeros_like(X);dt=1/60/sub;w=np.ones(n)
    if hold is not None: w=np.where(hold,0.15,1.)
    Xh=X.copy();steps=int(secs*60)
    tr=cE;aS=1e-7/dt/dt/stiff
    for st in range(steps):
        damp=.985 if st<steps*.75 else .93
        for q in range(sub):
            v[:,1]-=grav*dt*min(1,st/12);v*=damp**(1/3);X0=X;X=X+v*dt
            for c in cE:
                a,b=E[c].T;d=X[a]-X[b];l=np.linalg.norm(d,axis=1)+1e-9;ws=w[a]+w[b];lam=(l-L0[c])/(ws+aS)
                lam=np.where(lam<0,lam*.45,lam);g=d/l[:,None]*lam[:,None];np.subtract.at(X,a,g*w[a][:,None]) if 0 else X.__setitem__(a,X[a]-g*w[a][:,None]);X[b]+=g*w[b][:,None]
            for c in cB:
                a,b=B[c].T;d=X[a]-X[b];l=np.linalg.norm(d,axis=1)+1e-9;lam=bend*(l-B0[c])/2;lam=np.where(lam>0,lam*.3,lam);g=d/l[:,None]*lam[:,None];X[a]-=g;X[b]+=g
            if q%3==0: _,k=tree.query(X,k=1)
            h=((X-P[k])*N[k]).sum(1);gp=gap(P[k][:,1]) if callable(gap) else gap;hit=h<gp;push=np.where(hit,gp-h,0)[:,None]*N[k];X=X+push
            tang=(X-X0);tang-=((tang*N[k]).sum(1))[:,None]*N[k];X=X-np.where(hit,friction,0)[:,None]*tang
            if hold is not None: X=X+(Xh-X)*np.where(hold,.25,0)[:,None]
            v=(X-X0)/dt;sp_=np.linalg.norm(v,axis=1,keepdims=True);v*=np.minimum(1,400/(sp_+1e-9))
    return X
def smooth(X,T,k=1,f=.5):
    n=len(X);e=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]);M=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr();M.data[:]=1;d=np.asarray(M.sum(1)).ravel()
    for _ in range(k): X=X+f*(M@X/d[:,None]-X)
    return X
def crisp(X,T,by=.8,k=14):
    """The folds drawn a little deeper than so few points can hold."""
    X=X+by*(X-smooth(X,T,k,.6))*np.clip(edge_distance(X,T)/3,0,1)[:,None]
    for _ in range(3): _d,k_=tree.query(X,k=1);h=((X-P[k_])*N[k_]).sum(1);X=X+np.where(h<.18,.18-h,0)[:,None]*N[k_]
    return X
# ----- how much bigger than the body each garment is cut -----
def eased(torso,sleeve,legs,length=1.0,waistY=None):
    def f(X):
        d,k=tree.query(X,k=1);a=wa[k];l=wl[k];R=X.copy();c=np.array([0,0,-.5]);t=torso(X[:,1]) if callable(torso) else torso
        q=X.copy();q[:,[0,2]]=(X[:,[0,2]]-[0,-.5])*np.reshape(t,(-1,1)) + [0,-.5];q[:,1]=X[:,1]*length
        s,cc=limb(X,A);sv=sleeve(s) if callable(sleeve) else sleeve;qa=cc+(X-cc)*np.reshape(sv,(-1,1));u=np.where((X[:,0]>0)[:,None],G['l_wrist']-G['l_uparm'],G['r_wrist']-G['r_uparm']);u=u/np.linalg.norm(u,axis=1,keepdims=True);qa+=u*(np.clip(s,0,60)*(length-1)*1.1)[:,None]
        s2,c2=limb(X,LG);lv=legs(s2) if callable(legs) else legs;ql=c2+(X-c2)*np.reshape(lv,(-1,1));ql[:,1]=q[:,1]
        a=np.clip((a-.35)/.5,0,1)[:,None];b=np.clip((l-.35)/.5,0,1)[:,None];return q*(1-a)*(1-b)+qa*a+ql*b*(1-a)
    return f
def body_region(f,off,size):
    X,TT=cut(P+N*off,T,f);X,TT=biggest(X,TT);return remesh(X,TT,size)

def rim(X,T,t,deep=1.3):
    """The turned-in edge of every opening, so the cloth has a thickness there."""
    N_=normals(X,T);n=len(X);P2=[X];T2=[T];own=[np.arange(len(X))]
    for l in loops(T):
        l=np.array(l);m=len(l);c=X[l].mean(0)
        # inwards along the cloth, away from the opening
        nb=np.zeros((m,3));idx={v:i for i,v in enumerate(l)};cnt=np.zeros(m)
        for f in T[np.isin(T,l).any(1)]:
            g=X[f].mean(0)
            for v in f:
                if v in idx: nb[idx[v]]+=g-X[v];cnt[idx[v]]+=1
        d=nb/np.maximum(cnt,1)[:,None];d-=(d*N_[l]).sum(1)[:,None]*N_[l];d/=np.linalg.norm(d,axis=1,keepdims=True)+1e-9
        r0=X[l]-N_[l]*t*.5-d*.06;r1=X[l]-N_[l]*t;r2=X[l]-N_[l]*t+d*deep;base=n;n+=3*m;P2+=[r0,r1,r2];own+=[l,l,cKDTree(X).query(r2)[1] if deep>1 else l];a=l;b=np.roll(l,-1);R=[a,np.arange(base,base+m),np.arange(base+m,base+2*m),np.arange(base+2*m,base+3*m)]
        for u,v in zip(R[:-1],R[1:]): u1,v1=np.roll(u,-1),np.roll(v,-1);T2+=[np.stack([u,v,u1],1)[:,::-1],np.stack([u1,v,v1],1)[:,::-1]]
    rim.own=np.concatenate(own);return np.concatenate(P2),np.concatenate(T2)
def edge_distance(X,T):
    l=np.array(sorted({v for q in loops(T) for v in q}));d,_=cKDTree(X[l]).query(X);return d
def pack(name,X,T,kind,thick,extra=(),edges=True,layer=1,cut=None):
    """extra: more pieces (X,T,tag) such as a collar or buttons. The tag of each point: 0 cloth, 1 rib, 2 button, 3 sole, 4 lace"""
    m0=X;own=np.arange(len(X));d=edge_distance(X if cut is None else cut,T) if edges else np.full(len(X),9.);n0=len(X);lab=np.zeros(len(X))
    # the band at a hem is as deep all round as it hangs
    if edges and cut is not None:
        for l in loops(T):
            l=np.array(l);c=cut[l]
            if c[:,1].mean()<106 and abs(c[:,0].mean())<4 and np.abs(c[:,0]).max()>12:
                near=(cut[:,1]<c[:,1].mean()+16)&(np.abs(cut[:,0])<26);rest=np.array([v for q in loops(T) if q[0]!=l[0] for v in q]);dh=cKDTree(X[l]).query(X)[0]
                front=np.abs(c[:,0]).min()<8 and np.ptp(c[:,1])>20
                if not front: d=np.where(near,np.minimum(dh,cKDTree(cut[rest]).query(cut)[0] if len(rest) else 99),d)
    if edges: X2,T2=rim(X,T,thick,1.3 if cut is None else .5);d=np.r_[d,np.zeros(len(X2)-n0)];lab=np.zeros(len(X2));X,T=X2,T2;own=rim.own
    for (a,b,t) in extra: T=np.concatenate([T,b+len(X)]);X=np.concatenate([X,a]);d=np.r_[d,np.full(len(a),9.)];lab=np.r_[lab,np.full(len(a),t)];own=np.r_[own,np.arange(len(own),len(own)+len(a))]
    # where each point was cut from, in the scans' stance: the weave and the seams go by it
    if cut is not None: k=np.minimum(own,len(own)-1);c=np.zeros_like(X);m=own<len(cut);c[m]=cut[own[m]]+(X[m]-m0[own[m]])*0;c[~m]=X[~m]
    np.savez(f'wear_{name}.npz',posed=cut is not None,cut=(c if cut is not None else X).astype('f4'),X=X.astype('f4'),T=T.astype('i4'),kind=kind,thick=thick,d=d,lab=lab,layer=layer,own=own);print(name,len(X),len(T))
def ringloop(X,T,near):
    """the opening nearest a place, its points in order"""
    return min(loops(T),key=lambda l:np.linalg.norm(X[l].mean(0)-near))
def even(p,n):
    q=np.vstack([p,p[:1]]);s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))];t=np.linspace(0,s[-1],n,endpoint=False);return np.stack([np.interp(t,s,q[:,k]) for k in range(3)],1)
def grid(rows,closed=True):
    m=len(rows[0]);X=np.concatenate(rows);T=[]
    for i in range(len(rows)-1):
        a=np.arange(m if closed else m-1)+i*m;b=(np.arange(m if closed else m-1)+1)%m+i*m;T+=[np.stack([a,b,a+m],1),np.stack([b,b+m,a+m],1)]
    return X,np.concatenate(T)
def outward(X,T,c):
    n=np.cross(X[T[:,1]]-X[T[:,0]],X[T[:,2]]-X[T[:,0]]);return T if ((X[T].mean(1)-c)*n).sum()>0 else T[:,::-1]
