"""Packs the draped garments into wear.bin.gz: each point with the body points that carry it, how open it is, and its place along the edge."""
import numpy as np,json,gzip,glob,sys
from drape import *
import posed
from trimesh.ray.ray_pyembree import RayMeshIntersector
import trimesh
mat_=D['mat'];tr=D['tri'];keep=np.isin(mat_,[0,1,20,2,3,8,10]);lo=tr.min(1)
used_all=np.unique(tr[keep]);mapA=np.full(len(V),-1);mapA[used_all]=np.arange(len(used_all));skinA=mapA[used]  # point numbers as the people file has them
assert len(used_all)==34522,len(used_all)
ORDER='undertop undershorts tee fitted tank longsleeve shirt sweater chunky hoodie turtleneck polo offshoulder jacket blazer cardigan denimjacket vest coat puffer jeans slim trousers joggers shorts leggings skirt longskirt pleats dress sneakers boots loafers'.split()
H={'wears':{}};ch=[]
def put(n,a): a=np.ascontiguousarray(a);ch.append(a);return [str(a.dtype),list(a.shape)]
limbs=np.where(wa>.5,np.where(x>0,1,2),0)
for n in ORDER:
    w=np.load(f'wear_{n}.npz');X=w['X'].astype(float);F=w['T'];d=w['d'];lab=w['lab'];NN=normals(X,F);po=bool(w['posed']) if 'posed' in w else False;CU=w['cut'].astype(float) if po else X;PB,NB=(posed.P1,posed.N1) if po else (P,N)
    shoe=n in('sneakers','boots','loafers')
    NC=normals(CU,F) if not po else np.where((np.linalg.norm(normals(CU,F),axis=1)>.5)[:,None],normals(CU,F),NN);dd,ii=tree.query(CU,k=14);good=(np.einsum('ijk,ik->ij',N[ii],NC)>.15)|shoe
    # sleeves follow arms and the body follows the body
    wt=1/(dd+.35)**2*np.where(good,1,1e-4);o=np.argsort(-wt,1)[:,:5];idx=np.take_along_axis(ii,o,1);wt=np.take_along_axis(wt,o,1);wt/=wt.sum(1,keepdims=True)
    if n=='pleats': idx=idx[w['own']];wt=wt[w['own']]
    # openness: rays among the cloth itself and the body
    m=trimesh.Trimesh(np.vstack([X,PB-NB*.05]),np.vstack([F,T+len(X)]),process=False);R=RayMeshIntersector(m);ao=np.zeros(len(X));K=48
    # an arm moves away from the side it hangs by, so it hardly darkens it, and a hand not at all
    onb=wa>.5;farb=.7643*(np.abs(P[:,0])-17.6)-.6428*(P[:,1]-141.9)-.0523*(P[:,2]+3.2);onc=(CU[:,1]>84)&((np.abs(CU[:,0])>25.5)|((CU[:,1]>113)&(np.abs(CU[:,0])>21)));armv=np.concatenate([onc,onb]);TF=m.faces;handf=np.r_[np.zeros(len(F),bool),(onb&(farb>44))[T].any(1)];armf=armv[TF].all(1);body_=~onc
    a0=np.where(np.abs(NN[:,:1])<.8,[[1.,0,0]],[[0,1.,0]]);t_=np.cross(a0,NN);t_/=np.linalg.norm(t_,axis=1,keepdims=True)+1e-9;b_=np.cross(NN,t_)
    for k in range(K):
        r=np.sqrt((k+.5)/K);a=k*2.399963;q=t_*(r*np.cos(a))+b_*(r*np.sin(a))+NN*np.sqrt(1-r*r);o_=X+NN*.12;loc,ri,_=R.intersects_location(o_,q,multiple_hits=False);h=np.full(len(X),1e9);tr_=_;h[ri]=np.linalg.norm(loc-o_[ri],axis=1);bk=np.zeros(len(X),int);bk[ri]=np.where(handf[tr_],2,np.where(armf[tr_],1,0));h=np.where(body_&(bk==2),1e9,np.where(body_&(bk==1),np.maximum(h,8),h));ao+=np.where(h>14,1,(np.maximum(h,0)/14)**.5)
    ao/=K
    # a posed piece keeps the thickness of its edges but not the strip behind them, which can come through the cloth
    if po and 'own' in w and n!='pleats':
        ow=w['own'];s_=int(np.argmax(ow!=np.arange(len(ow))));far=np.zeros(len(X),bool)
        while s_<len(X) and ow[s_]!=s_:
            m_=next(m for m in range(3,(len(X)-s_)//3+1) if np.array_equal(ow[s_:s_+m],ow[s_+m:s_+2*m]) and np.array_equal(ow[s_:s_+m],ow[s_+2*m:s_+3*m]));far[s_+2*m_:s_+3*m_]=1;s_+=3*m_
        F=F[~far[F].any(1)]
    # the turned under side of an edge is as open as the cloth beside it, so it never shows as a black line
    e_=d<.05;ao[e_]=np.maximum(ao[e_],.92*ao[~e_][cKDTree(X[~e_]).query(X[e_],k=4)[1]].mean(1)) if e_.any() and (~e_).any() else ao[e_]
    # place along the nearest edge, for ribs and stitches
    s=np.zeros(len(X));n0=(lab==0)
    try:
        L=loops(cut_edges) if False else None
    except Exception: pass
    # what of the body is wholly under it
    inner=X[(d>1.6)|(lab>0)&(lab!=2)];cov=[]
    if len(inner):
        tc=cKDTree(X);dc,ic=tc.query(PB,k=1);v=((X[ic]-PB)*NB).sum(1);lat=np.linalg.norm((X[ic]-PB)-v[:,None]*NB,axis=1);lim=9 if n in('skirt','longskirt','pleats','dress','coat') else 5;c=(d[ic]>1.7)&(v>(-1.6 if po else -.6))&(v<lim+(3 if po else 0))&(lat<(4 if po else 2.4))
        if po: tc=cKDTree(CU);dc,ic=tc.query(P,k=1);v=((CU[ic]-P)*N).sum(1);lat=np.linalg.norm((CU[ic]-P)-v[:,None]*N,axis=1);c&=(d[ic]>1.7)&(v>-.6)&(v<lim)&(lat<2.4)
        if po: c&=~((y>134)&(np.hypot(x,z+.6)<(17 if n=='offshoulder' else 12.4)))
        if shoe: c=(y<(15.2 if n=='boots' else 6.0 if n=='sneakers' else 4.4))&(wl>.5)
        if po:
            nb=np.array([k for k in cKDTree(P).query(P,k=9)[1]])
            for _ in range(8): c=c|(c[nb].mean(1)>.62)
            c&=~((y>134)&(np.hypot(x,z+.6)<(17 if n=='offshoulder' else 12.4)))
        if po and np.abs(CU[:,0]).max()>50: # and never past where a cuff ends, as it hangs
            c|=(wa>.5)&(np.abs(x)>25) # a long sleeve goes all round the arm, whatever a wide one hangs clear of
            for g in(1,-1):
                me=(x*g>0)&(wa>.5);at=lambda p:PB[me&(np.linalg.norm(P-p,axis=1)<5.5)].mean(0);e0,w0=at(A[g][1]),at(A[g][2]);u=(w0-e0)/np.linalg.norm(w0-e0);cf=(CU[:,0]*g>38)&(d<.25);end=np.percentile((X[cf]-e0)@u,8);c&=~(me&(np.abs(x)>38)&((PB-e0)@u>end-.15))
        cov=skinA[np.where(c)[0]]
    lo_,hi_=X.min(0),X.max(0);q=np.round((X-lo_)/(hi_-lo_)*65535).astype('<u2');assert len(X)<65536
    H['wears'][n]={'n':len(X),'t':len(F),'lo':lo_.round(4).tolist(),'hi':hi_.round(4).tolist(),'kind':str(w['kind']),'layer':int(w['layer']),'lift':float(w['lift']) if 'lift' in w else 0,
      'posed':int(po),'clo':CU.min(0).round(4).tolist(),'chi':CU.max(0).round(4).tolist(),'a':[['pos']+put('',q)]+([['cut']+put('',np.round((CU-CU.min(0))/(CU.max(0)-CU.min(0))*65535).astype('<u2'))] if po else [])+[['idx']+put('',F.astype('<u2')),['by']+put('',skinA[idx].astype('<u2')),['bw']+put('',np.round(wt*255).astype('u1')),['info']+put('',np.stack([np.clip(d*12.5,0,255),ao*255,lab*40,np.zeros(len(X))],1).round().astype('u1')),['cov']+put('',np.asarray(cov).astype('<u2')),['own']+put('',(w['own'] if 'own' in w else np.arange(len(X))).astype('<u2'))]}
    print(n,len(X),len(F),'covers',len(cov),'open',ao.mean().round(2))
h=json.dumps(H,separators=(',',':')).encode();h+=b' '*(-len(h)%4);raw=b'RPW1'+np.uint32(len(h)).tobytes()+h
for a in ch: b=a.tobytes();raw+=b+b'\0'*(-len(b)%4)
gz=gzip.compress(raw,9,mtime=0);open('wear.bin.gz','wb').write(gz);print(len(raw)//1024,len(gz)//1024,'KB')
