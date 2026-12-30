"""Where the lips, lids, brows, hairline and beard lie on the face's own texture, measured on the average face."""
import numpy as np, heapq
from scipy.spatial import cKDTree as K
from scipy.ndimage import gaussian_filter, distance_transform_edt
from collections import defaultdict
p=np.load('person1.npz');V=p['V'];s=p['mat']==0;tri=p['tri'][s];uv=p['uv'][s];N=1024
L=[1225,1888,1052,367,1719,1722,2199,1447,966,3661,4390,3927,3924,2608,3272,4088,3443,268,493,1914,2044,1401,3615,4240,4114,2734,2509,978,4527,4942,4857,1140,2075,1147,4269,3360,1507,1542,1537,1528,1518,1511,3742,3751,3756,3721,3725,3732,5708,5695,2081,0,4275,6200,6213,6346,6461,5518,5957,5841,5702,5711,5533,6216,6207,6470,5517,5966]
# the place on the average face under each texel
P=np.zeros((N,N,3),'f4');ok=np.zeros((N,N),bool)
Q=uv*N-.5
for a,q in zip(tri,Q):
    x0,y0=np.floor(q.min(0)).astype(int)-1;x1,y1=np.ceil(q.max(0)).astype(int)+2;x0,y0=max(x0,0),max(y0,0);x1,y1=min(x1,N),min(y1,N)
    X,Y=np.meshgrid(np.arange(x0,x1),np.arange(y0,y1));d=(q[1,1]-q[2,1])*(q[0,0]-q[2,0])+(q[2,0]-q[1,0])*(q[0,1]-q[2,1])
    if abs(d)<1e-9: continue
    u=((q[1,1]-q[2,1])*(X-q[2,0])+(q[2,0]-q[1,0])*(Y-q[2,1]))/d;v=((q[2,1]-q[0,1])*(X-q[2,0])+(q[0,0]-q[2,0])*(Y-q[2,1]))/d;w=1-u-v
    m=(u>=-.02)&(v>=-.02)&(w>=-.02)
    P[Y[m],X[m]]=u[m][:,None]*V[a[0]]+v[m][:,None]*V[a[1]]+w[m][:,None]*V[a[2]];ok[Y[m],X[m]]=1
i=distance_transform_edt(~ok,return_distances=False,return_indices=True);P=P[i[0],i[1]]
nb=defaultdict(dict);border={}
for t in tri:
    for j in range(3):
        a,b=int(t[j]),int(t[(j+1)%3]);d=float(np.linalg.norm(V[a]-V[b]));nb[a][b]=nb[b][a]=d
        if (b,a) in border: del border[(b,a)]
        else: border[(a,b)]=1
uvAt={int(v):u for t,q in zip(tri,uv) for v,u in zip(t,q)}
def path(a,b):
    D={a:0};pr={};h=[(0,a)]
    while h:
        d,x=heapq.heappop(h)
        if x==b: break
        if d>D[x]: continue
        for y,w in nb[x].items():
            if d+w<D.get(y,1e9): D[y]=d+w;pr[y]=x;heapq.heappush(h,(d+w,y))
    o=[b]
    while o[-1]!=a:o.append(pr[o[-1]])
    return o[::-1]
def dense(pts,n=1500,smooth=2.):
    pts=np.array(pts);c=np.vstack([pts,pts[:1]]);d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))];t=np.linspace(0,d[-1],n,endpoint=False)
    o=np.stack([np.interp(t,d,c[:,k]) for k in range(c.shape[1])],1);f=np.fft.rfftfreq(n);g=np.exp(-2*(np.pi*f*smooth*n/len(pts)*.5)**2)
    return np.fft.irfft(np.fft.rfft(o,axis=0)*g[:,None],n,axis=0)
from PIL import Image,ImageDraw
def inside(poly):
    im=Image.new('L',(N*2,N*2));ImageDraw.Draw(im).polygon([tuple(x) for x in (poly*N*2)],fill=255);return np.asarray(im.resize((N,N),Image.BOX),float)/255
def sdf(vs):
    pts=np.array([np.r_[V[v],uvAt[v]] for v in vs]);c=dense(pts);d=K(c[:,:3]).query(P.reshape(-1,3))[0].reshape(N,N);i=inside(c[:,3:]);return np.where(i>.5,-d,d)
lips=[]
ring=L[48:60]
for a,b in zip(ring,ring[1:]+ring[:1]): lips+=path(a,b)[:-1]
lip=sdf(lips)
nx=dict(border);loops=[]
while nx:
    a=next(iter(nx));o=[a[0] if isinstance(a,tuple) else a];nx.pop(a);c=a[1]
    while c!=o[0]:
        o.append(c);k=next((e for e in nx if e[0]==c),None)
        if k is None:break
        nx.pop(k);c=k[1]
    loops.append(o)
print([(len(o),V[o].mean(0).round(1).tolist()) for o in loops])
eyes=[o for o in loops if 2<abs(V[o].mean(0)[0])<4 and 161<V[o].mean(0)[1]<164]
eye=np.minimum(*[K(dense([V[v] for v in o])[:,:3]).query(P.reshape(-1,3))[0].reshape(N,N) for o in eyes[:2]])
mouth=[o for o in loops if abs(V[o].mean(0)[0])<.5 and 154<V[o].mean(0)[1]<157][0];mo=K(dense([V[v] for v in mouth])[:,:3]).query(P.reshape(-1,3))[0].reshape(N,N)
# the brow: a band along the ridge, full at the inner end, thinning to the tail
def brow(ks,sg):
    B=np.array([V[L[k]] for k in ks]);t=np.linspace(0,1,200);d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(B,axis=0),axis=1))];d/=d[-1]
    from scipy.interpolate import CubicSpline
    C=CubicSpline(d,B)(t);C[:,1]+=.12
    dd,j=K(C).query(P.reshape(-1,3));T=t[j].reshape(N,N);dd=dd.reshape(N,N);hw=.42*np.interp(T,[0,.12,.55,.8,1],[.75,1,.95,.6,.16]);side=(P[...,0]*sg>0)
    return np.clip((hw-dd)/.25+.0,0,1)*side,T
b1,T1=brow([22,23,24,25,26],1);b2,T2=brow([21,20,19,18,17],-1);br=np.maximum(b1,b2)
e=lambda x,k:np.clip(x/k*127+128,0,255).round().astype('u1')
M=np.stack([e(lip,1.0),np.clip(eye/2.0*255,0,255).astype('u1'),np.clip(br*255,0,255).astype('u1'),np.clip(mo/2*255,0,255).astype('u1')],-1)
np.save('mask.npy',M);np.save('maskP.npy',P)
