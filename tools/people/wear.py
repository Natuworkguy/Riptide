import sys,drape as DR;from drape import *
import posed
I=np.interp
CR=.5
over=lambda g,w=.55:(lambda Y:I(Y,[99,103],[g+w,g]))     # clear of the trousers' waistband
def top(name,kind,nk,hem,sleeve,torso,slv,thick,gap=.28,off=.6,size=.95,extra=None,front=None,long=None,shape=None,layer=1,length=1.0,bend=.12,cuff=None,secs=1.6,pre=None,neckr=9.8,edge=0,iron=0,sleek=0):
    f=np.minimum.reduce([nk,y-hem]+([np.where(wa>.5,sleeve-sa,99)] if sleeve is not None else [np.where(y>112,15.6+.12*np.clip(y-128,0,20)-ax,np.where(wa>.4,-1,99))]))
    if front is not None: f=np.minimum(f,front)
    if long: # carried on below the hips as one round of cloth, then opened down the front
        cy,to,flare,opened=long;X,TT=cut(P+N*off,T,f);X,TT=biggest(X,TT);X,TT=tube(X,TT,cy,to,flare);X,TT=cut(X,TT,np.where((X[:,2]>0)&(X[:,1]<115),opened(X),99));X,TT=biggest(X,TT);X,TT=remesh(X,TT,size);R1=eased(torso,slv,1,length);R=lambda X:np.where((X[:,1]<cy)[:,None],np.c_[X[:,0]*torso(cy),X[:,1]*length,(X[:,2]+.5)*torso(cy)-.5],R1(X))
    else: X,TT=body_region(f,off,size);R=eased(torso,slv,1,length)
    r=np.hypot(X[:,0],X[:,2]+.6);hold=(X[:,1]>136)&(r<neckr)&(np.abs(X[:,0])<neckr-.2)
    if edge: l_=ringloop(X,TT,np.array([0,138,2]));hold=hold|(cKDTree(X[l_]).query(X)[0]<edge)
    lay=R(X);X=drape(X,TT,R,over(gap),hold=hold,bend=bend,secs=secs);C0=X.copy();top.cut=C0
    sl_,_c=limb(X,A);cuff_=(np.abs(X[:,0])>38)&(sl_>sl_.max()-2.6) if sleeve is not None and sleeve>45 else np.zeros(len(X),bool);X=posed.settle(X,TT,lay,over(gap),hold=hold|cuff_,bend=bend);X=hems(X,TT);X=armsdown(lambda:crisp(smooth(X,TT,1+iron,.25+.05*iron),TT,CR*(iron==0)))
    if sleek and sleeve is not None: # stiff cloth: a sleeve keeps the shape it was cut to, with only its small folds
        Y=brought(C0,TT)
        a0=22 if sleek<50 else 7 if sleek==60 else -10;m=np.clip((np.abs(C0[:,0])-a0)/8,0,1)*(np.clip((C0[:,1]-93)/4,0,1) if long else 1)*np.where(onarm(C0),np.clip((24-sl_)/12,0,1) if sleek==60 else 1.,1.);d=X-Y;low=smooth(d,TT,200 if sleek==60 else 90,.5);X=X+(Y+low+(.08 if sleek==60 else .45)*(d-smooth(d,TT,9,.5))-X)*m[:,None]
    for _ in range(4 if sleek else 0): # and it lies on the shoulders, not in them
        k=posed.tree1.query(X)[1];h=((X-posed.P1[k])*posed.N1[k]).sum(1);p=np.where(h>-3,np.clip(gap+(.5 if sleek==60 else .1)-h,0,1.2),0)*(np.abs(C0[:,0])<38);p=np.maximum(p,smooth(p[:,None],TT,4,.5)[:,0]);X=X+posed.N1[k]*p[:,None]
    X=hems(X,TT,6)
    if long: ms=np.clip((99-C0[:,1])/8,0,1)*~onarm(C0);X=X+(brought(C0,TT)-X)*ms[:,None] # the skirt of a coat hangs clear of the hands
    X=unfold(X,TT,42 if kind in('chunky','wool') else 52)
    if sleeve is not None and sleeve>45: X=cuffs(X,TT,C0,1. if cuff is None else cuff);X=unfold(X,TT,42 if kind in('chunky','wool') else 52,300,np.clip((sl_-(sl_.max()-4.5))/2.5,0,1)*(np.abs(C0[:,0])>38))
    if sleek==60: X=lieflat(X,TT,C0,gap+1.1);X=unfold(X,TT,42)
    if shape: X,C0=unfold(shape(X,TT,C0),TT,68),unfold(shape(C0,TT,C0),TT,68)
    pack(name,X,TT,kind,thick,extra(X,TT) if extra else (),layer=layer,cut=C0);return X,TT
def unfold(X,TT,most,k=140,hold=None):
    """Cloth folded over on itself so sharply that it would break up is eased open, there and only there, until no crease is sharper than MOST degrees."""
    X=X.copy();n=len(X);e=np.sort(np.concatenate([TT[:,[0,1]],TT[:,[1,2]],TT[:,[2,0]]]),1);t=np.tile(np.arange(len(TT)),3);o=np.lexsort((e[:,1],e[:,0]));e,t=e[o],t[o];s=(e[1:]==e[:-1]).all(1);a,b,ed=t[:-1][s],t[1:][s],e[:-1][s]
    opp=TT[a].sum(1)-ed.sum(1);opq=TT[b].sum(1)-ed.sum(1);E=np.concatenate([TT[:,[0,1]],TT[:,[1,2]],TT[:,[2,0]]]);M=sp.coo_matrix((np.ones(len(E)*2),(np.r_[E[:,0],E[:,1]],np.r_[E[:,1],E[:,0]])),(n,n)).tocsr();M.data[:]=1;g=np.asarray(M.sum(1)).ravel();fix=np.zeros(n,bool)
    for l in loops(TT): fix[np.array(l)]=True
    for i in range(k):
        f=np.cross(X[TT[:,1]]-X[TT[:,0]],X[TT[:,2]]-X[TT[:,0]]);f/=np.linalg.norm(f,axis=1,keepdims=True)+1e-12;d=(f[a]*f[b]).sum(1)<np.cos(np.radians(most))
        if not d.any(): break
        w=np.zeros(n)
        for q in(ed[:,0],ed[:,1],opp,opq): w[q[d]]=1
        w=np.minimum(1,w+.6*(M@w>0));w[fix]*=.3;w=w if hold is None else w*(1-hold);X=X+.55*w[:,None]*((M@X)/g[:,None]-X)
    return X
def lieflat(X,TT,C0,gap,times=140):
    """Where a full sleeve is sewn in, a thick knit has no small gathers: it lies over the shoulder in one round piece."""
    E=np.concatenate([TT[:,[0,1]],TT[:,[1,2]],TT[:,[2,0]]]);M=sp.coo_matrix((np.ones(len(E)*2),(np.r_[E[:,0],E[:,1]],np.r_[E[:,1],E[:,0]])),(len(X),)*2).tocsr();M.data[:]=1;g=np.asarray(M.sum(1)).ravel()
    a=.7643*(np.abs(C0[:,0])-17.6)-.6428*(C0[:,1]-141.9)-.0523*(C0[:,2]+3.2);w=np.clip((np.abs(C0[:,0])-13)/5,0,1)*np.clip((22-a)/9,0,1)*np.clip((C0[:,1]-104)/8,0,1)
    for l in loops(TT): w*=np.clip((cKDTree(X[np.array(l)]).query(X)[0]-1)/4,0,1)
    for i in range(times):
        X=X+.6*w[:,None]*((M@X)/g[:,None]-X)
        if i%10==9: k=posed.tree1.query(X)[1];h=((X-posed.P1[k])*posed.N1[k]).sum(1);q=np.where(h>-4,np.clip(gap-h,0,2),0)*(w>0);q=np.maximum(q,smooth(q[:,None],TT,3,.5)[:,0]);X=X+posed.N1[k]*q[:,None]
    return X
def onarm(C): return (np.abs(C[:,0])>27)|((np.abs(C[:,0])>20)&(C[:,1]>119))
def cuffs(X,TT,C0,loose,deep=7.):
    """The end of each sleeve set as a round band about the wrist: straight at its edge, and running into the sleeve above it."""
    X=X.copy()
    for g in(1,-1):
        e1,w1=A[g][1],A[g][2];L1=np.linalg.norm(w1-e1);u1=(w1-e1)/L1;arm=(x*g>0)&(wa>.5);near=lambda p,r_:arm&(np.linalg.norm(P-p,axis=1)<r_)
        b=np.bincount(posed.JSi[posed.skinA][near((e1+w1)/2,6)][:,0]).argmax();M=posed.M1[b];go=lambda p:p@M[:3,:3].T+M[:3,3];e0,w0=go(e1),go(w1);u=M[:3,:3]@u1
        v1=np.cross(u1,[0,0,1.]);v1/=np.linalg.norm(v1);k1=np.cross(u1,v1);v,k=M[:3,:3]@v1,M[:3,:3]@k1
        l=max([l for l in loops(TT) if (C0[l,0]*g).mean()>38],key=len);l=np.array(l);c1=C0[l].mean(0);side=C0[:,0]*g>30
        t1=(C0-e1)@u1;end1=np.median(t1[l]);end=min(end1,L1+.6);back=end1-t1  # how far back from the edge
        pa=posed.P1[arm];ta=(pa-e0)@u;ra=pa-e0-ta[:,None]*u;grid_=np.arange(end-deep-2,end+3,.5);C_=[];R_=[]
        for q in grid_: n_=np.argsort(np.abs(ta-q))[:14];n_=np.union1d(n_,np.where(np.abs(ta-q)<.7)[0]);c=np.array([.5*(np.ptp(ra[n_]@d_)+2*(ra[n_]@d_).min()) for d_ in(v,k)]);C_.append(c);R_.append(np.hypot(ra[n_]@v-c[0],ra[n_]@k-c[1]).max())
        C_=np.array(C_);R_=np.array(R_);R_=np.maximum.accumulate(R_[::-1])[::-1]*0+np.convolve(np.pad(R_,3,'edge'),np.ones(7)/7,'valid')
        d1=C0-c1;th=np.arctan2(d1@k1,d1@v1);tl=np.unwrap(th[l]);s_=np.sign(tl[-1]-tl[0]);ideal=np.arange(len(l))*s_*2*np.pi/len(l);ideal+=np.mean(tl-ideal)
        off=np.zeros(len(X));has=np.zeros(len(X));off[l]=.9*(ideal-tl);has[l]=1;f=off.copy()
        for _ in range(8): f=np.where(has>0,off,smooth(f[:,None],TT,1,.9)[:,0])
        th=th+f;t=end-back*np.clip(end/end1,0,1.2);t[l]=end
        # near the edge the points stand in even rows, whatever the drape made of them
        Eg=np.concatenate([TT[:,[0,1]],TT[:,[1,2]],TT[:,[2,0]]]);Mg=sp.coo_matrix((np.ones(len(Eg)*2),(np.r_[Eg[:,0],Eg[:,1]],np.r_[Eg[:,1],Eg[:,0]])),(len(X),)*2).tocsr();Mg.data[:]=1;dg=np.asarray(Mg.sum(1)).ravel();free=side&(back<5.2);free[l]=False;cs=np.stack([np.cos(th),np.sin(th),t],1)
        for _ in range(60): cs[free]=((Mg@cs)/dg[:,None])[free]
        th=np.arctan2(cs[:,1],cs[:,0]);t=cs[:,2];back=np.where(free|(has>0),np.minimum(back,1e9)*0+np.maximum(0,(end-t)/np.clip(end/end1,.2,1.2)),back)
        cx=np.stack([np.interp(t,grid_,C_[:,i]) for i in(0,1)],1);rad=np.minimum(np.interp(t,grid_,R_),np.interp(L1-1.5,grid_,R_)+.25)+loose+.14*np.clip(back,0,deep)
        W=e0+t[:,None]*u+(cx[:,0]+rad*np.cos(th))[:,None]*v+(cx[:,1]+rad*np.sin(th))[:,None]*k
        m=np.clip((deep-back)/(deep-2.2),0,1)*side;m=m*m*(3-2*m);X=X+(W-X)*m[:,None];Z=smooth(X,TT,3,.5);X=X+(Z-X)*((m>0)&(m<.98))[:,None]
    return X
def brought(X,TT):
    # the cloth as it was laid on the scans' stance, carried down with the arms, its weights evened so it bends in one curve
    k=tree.query(X)[1];n=len(X);W=np.zeros((n,len(posed.M1)));np.add.at(W,(np.arange(n)[:,None],posed.JSi[posed.skinA][k]),posed.JSw[posed.skinA][k]);W=smooth(W,TT,24,.5);W/=W.sum(1,keepdims=True)
    B=np.einsum('nb,bij->nij',W,posed.M1);S=smooth(X,TT,8,.4);return np.einsum('ijk,ik->ij',B[:,:3,:3],S)+B[:,:3,3]
def hems(X,TT,k=22):
    # an edge is sewn: it runs evenly, and the cloth beside it goes along
    n=len(X);D0=np.zeros_like(X);w=np.zeros(n);cut_=top.cut
    for l in loops(TT):
        l=np.array(l);p=X[l].copy();c=cut_[l];t=np.roll(c,-1,0)-np.roll(c,1,0);t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9;t2=np.roll(c,-6,0)-c;t1=c-np.roll(c,6,0);cs=(t1*t2).sum(1)/(np.linalg.norm(t1,axis=1)*np.linalg.norm(t2,axis=1)+1e-9);free=np.clip((cs-.2)/.5,.1,1)[:,None]
        for _ in range(k): p=p+.5*free*(.5*(np.roll(p,1,0)+np.roll(p,-1,0))-p)
        D0[l]=p-X[l];w[l]=1
    e=np.concatenate([TT[:,[0,1]],TT[:,[1,2]],TT[:,[2,0]]]);M=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr();M.data[:]=1;g=np.asarray(M.sum(1)).ravel();fix=w>0;Q=D0.copy()
    for _ in range(5): Q=np.where(fix[:,None],D0,.92*(M@Q)/g[:,None])
    return X+Q
def armsdown(f):
    was=DR.tree,DR.P,DR.N;DR.tree,DR.P,DR.N=posed.tree1,posed.P1,posed.N1
    try: return f()
    finally: DR.tree,DR.P,DR.N=was
def tee(): top('tee','knit',neck(7.6,.6),91,19,lambda Y:I(Y,[90,100,112,125,138,146],[1.18,1.24,1.24,1.14,1.05,1.0]),lambda s:I(s,[-5,3,20],[1.06,1.30,1.46]),.16,length=1.04)
def fitted(): top('fitted','knit',neck(8.2,2.6),93,14,lambda Y:I(Y,[90,100,112,125,138,146],[1.0,1.04,1.06,1.01,1.0,1.0]),lambda s:I(s,[-5,3,20],[1.0,1.03,1.05]),.14,gap=.2,off=.3)
def tank(): top('tank','knit',neck(9.4,5.5,back=2.2),92,None,lambda Y:I(Y,[90,100,112,125,138,146],[1.03,1.08,1.10,1.03,1.0,1.0]),1,.14,gap=.2,off=.35)
def longsleeve(): top('longsleeve','knit',neck(7.6,.6),91,52,lambda Y:I(Y,[90,100,112,125,138,146],[1.14,1.20,1.21,1.13,1.04,1.0]),lambda s:I(s,[-5,3,25,45,53],[1.05,1.22,1.32,1.36,1.12]),.16,cuff=0.45,length=1.03)
def collar(X,TT,h=2.9,fall=4.4,point=3.0):
    # a shirt collar: a stand rising from the neckline and a leaf turned down over it, its points spread at the front
    l=ringloop(X,TT,np.array([0,144,0]));q=even(X[l],180)
    for _ in range(12): q=.5*q+.25*(np.roll(q,1,0)+np.roll(q,-1,0))
    a=np.arctan2(q[:,0],q[:,2]);o=np.argsort((a%(2*np.pi)));q=q[o];a=a[o]%(2*np.pi);c=q.mean(0);u=np.minimum(a,2*np.pi-a)/np.pi;keep=u>.004;q=q[keep];u=u[keep]
    d=(q-c)*[1,0,1];d/=np.linalg.norm(d,axis=1,keepdims=True);up=np.array([0,1.,0]);s=np.clip(u/.30,0,1);s=s*s*(3-2*s);H=h*(.62+.38*s);side=np.sign(q[:,:1])*np.array([[1.,0,0]]);w=np.clip(1-u/.17,0,1)**1.4;w=w[:,None]
    rows=[q+d*.32-up*.9,q+d*.10]
    for t in (.3,.6,.85,1): rows.append(q-d*(.10+.55*t)+up*(H*t)[:,None])
    topr=rows[-1];F=fall*(1-.10*(1-s))
    for t in (.0,.12,.3,.5,.7,.86,1):
        turn=np.sin(min(1,t/.12)*np.pi/2);out=.30*turn+t*(1.15+.85*(1-s));rows.append(topr+d*out[:,None]+up*(.16*np.sin(np.pi*min(1,t/.24))-F*t)[:,None]+side*w*point*t**1.15*.62-up*w*point*t*.42+d*w*.55*t)
    n_=len(rows[0]);A,B=grid(rows,False);F=outward(A[ :],B,c+np.array([0,2,0]));A[6*n_:]=clear(A[6*n_:],X,TT,.38);return A,F
def clear(p,X,TT,g):
    # kept off the garment it lies on
    NN=normals(X,TT);tr=cKDTree(X)
    for _ in range(3): k=tr.query(p,k=5)[1];nk=NN[k].mean(1);nk/=np.linalg.norm(nk,axis=1,keepdims=True)+1e-9;h=((p[:,None]-X[k])*nk[:,None]).sum(2).min(1);p=p+nk*np.clip(g-h,0,1.5)[:,None]
    return p
def band(X,TT,h=1.5):
    # the stand under the leaf, closed at the front, with the top button on it
    l=ringloop(X,TT,np.array([0,144,0]));q=even(X[l],150)
    for _ in range(12): q=.5*q+.25*(np.roll(q,1,0)+np.roll(q,-1,0))
    c=q.mean(0);d=(q-c)*[1,0,1];d/=np.linalg.norm(d,axis=1,keepdims=True);up=np.array([0,1.,0]);A,B=grid([q+d*.42-up*1.5,q+d*.34-up*.6,q+d*.16+up*.4,q+up*h,q-d*.16+up*h,q-d*.12+up*.2]);A,B=A,outward(A,B,c+np.array([0,.4,0]));return A,B
def standup(X,TT,h=3.6,edge=lambda y:2.6+.02*(y-92)):
    # a collar that stands: along the neckline from one front edge round to the other
    l=np.array(max(loops(TT),key=len));p=top.cut[l];on=(p[:,1]>128)&((np.abs(p[:,0])>edge(p[:,1])+.45)|(p[:,2]<0));k=int(np.argmin(on+0.*1));on=np.roll(on,-k);l=np.roll(l,-k);i=np.where(on)[0];g=np.split(i,np.where(np.diff(i)>1)[0]+1);i=max(g,key=len);q=X[l[i]]
    if q[0,0]>q[-1,0]: q=q[::-1]
    for _ in range(20): q[1:-1]=.5*q[1:-1]+.25*(q[:-2]+q[2:])
    sl=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))];t=np.linspace(0,sl[-1],110);q=np.stack([np.interp(t,sl,q[:,j]) for j in range(3)],1);u=np.abs(t/sl[-1]*2-1);c=np.array([0,q[:,1].mean(),-.8]);d=(q-c)*[1,0,1];d/=np.linalg.norm(d,axis=1,keepdims=True);up=np.array([0,1.,0]);H=(h*(1-.30*u**3)*(1-np.clip((u-.95)/.05,0,1)**2*.35))[:,None]
    rows=[q+d*.30-up*.7,q+d*.34,q+d*.26+up*H*.35,q+d*.12+up*H*.7,q+d*.02+up*H*.95,q-d*.18+up*H,q-d*.42+up*H*.94,q-d*.40+up*H*.6,q-d*.30+up*H*.1,q-d*.2-up*.6]
    A,B=grid(rows,False);return A,outward(A,B,c+np.array([0,1.5,0]))
def buttons(X,ys,xo=.0,r=.55,zmin=0):
    out=[]
    for yy in ys:
        k=np.where((X[:,2]>zmin))[0];i=k[np.argmin((X[k,0]-xo)**2+(X[k,1]-yy)**2-0*X[k,2])];p=X[i]+np.array([0,0,.22]);a=np.linspace(0,2*np.pi,14,endpoint=False);n=np.array([0,np.clip((yy-125)/60,-.3,.45),1.]);n/=np.linalg.norm(n);s=np.cross([0,1,0],n);s/=np.linalg.norm(s);t=np.cross(n,s)
        ring=lambda q,h:p+(np.cos(a)[:,None]*s+np.sin(a)[:,None]*t)*q+n*h
        A,B=grid([ring(r,-.1),ring(r,.05),ring(r*.86,.10),ring(r*.6,.05),ring(.01,.05)]);out.append((A,outward(A,B,p-n),2))
    return out
def shirt(): top('shirt','woven',neck(7.5,.3),88.5,52.5,lambda Y:I(Y,[88,100,112,125,138,146],[1.14,1.22,1.23,1.15,1.05,1.0]),lambda s:I(s,[-5,3,25,44,50,53],[1.05,1.21,1.27,1.26,1.16,1.12]),.14,cuff=0.8,length=1.0,bend=.2,extra=lambda X,TT:[(*collar(X,TT),0),(*band(X,TT),0)]+buttons(X,[137,128.5,120,111.5,103,94.5]))
def sweater(): top('sweater','wool',neck(8.3,.5),90,53.5,lambda Y:I(Y,[89,94,97,112,125,138,146],[1.03,1.05,1.24,1.24,1.15,1.05,1.0]),lambda s:I(s,[-5,3,25,46,49,54],[1.03,1.12,1.28,1.44,1.12,1.06]),.34,cuff=0.8,gap=.5,off=.9,size=1.08,length=1.05,bend=.4,layer=2)
def hood(X,TT,b0=None):
    l=ringloop(X,TT,np.array([0,144,0]));q=even(X[l],96);c=q.mean(0);a=np.arctan2(q[:,0],q[:,2])%(2*np.pi);o=np.argsort(a);q=q[o];a=a[o];u=np.minimum(a,2*np.pi-a)/np.pi;d=(q-c)*[1,0,1];d/=np.linalg.norm(d,axis=1,keepdims=True);b=sm_(u,.12,.95) if b0 is None else np.full(len(u),b0);rows=[]
    for k in range(17):
        t=k/16*np.pi*1.62-.25;R=1.05+2.0*b;hx=(1-np.cos(t))*R*(.8+1.35*b)-.35;hy=np.sin(t)*(1.4+1.5*b)-(np.clip(t-1.6,0,9)**1.35)*(.55+3.3*b);w=1+.10*np.sin(a*9+k*.4)*b;rows.append(q+d*((hx-(1.0 if b0 else 0))*w)[:,None]+np.array([0,1.,0])*(hy+(1.5*np.clip(t+.45,0,1) if b0 else 0)+.35*np.sin(a*5+1.3)*b)[:,None])
    A,B=grid(rows);return A,outward(A,B,c+np.array([0,1.,0]))
def sm_(v,a,b): t=np.clip((v-a)/(b-a),0,1);return t*t*(3-2*t)
def hoodie(): top('hoodie','fleece',neck(8.5,.5,back=.6),89,54,lambda Y:I(Y,[88,93,96,112,125,138,146],[1.05,1.07,1.30,1.32,1.20,1.07,1.02]),lambda s:I(s,[-5,3,25,46,50,55],[1.05,1.20,1.38,1.54,1.14,1.08]),.4,cuff=0.8,gap=.55,off=1.0,size=1.08,length=1.06,bend=.35,layer=2,extra=lambda X,TT:[(*hood(X,TT),0)])
def chunky(): top('chunky','chunky',neck(11.2,1.2,back=1.0),97,53.5,lambda Y:I(Y,[95,101,104,112,125,138,146],[1.04,1.06,1.30,1.33,1.24,1.10,1.03]),lambda s:I(s,[-5,3,25,45,49,54],[1.05,1.18,1.42,1.78,1.12,1.06]),.55,cuff=0.9,gap=.6,off=1.1,size=1.08,length=1.05,bend=.45,layer=2,neckr=13.4,extra=lambda X,TT:[(*hood(X,TT,.40),5)])
def jacket():
    def ex(X,TT):
        return [(*standup(X,TT),0)]
    top('jacket','leather',neck(8.8,1.2),92,54,lambda Y:I(Y,[88,93,96,112,125,138,146],[1.10,1.13,1.24,1.25,1.18,1.08,1.03]),lambda s:I(s,[-5,3,25,46,50,55],[1.08,1.24,1.36,1.44,1.16,1.12]),.4,cuff=1.2,gap=.85,off=1.2,size=1.08,length=1.05,bend=.5,sleek=30,layer=3,extra=ex,front=np.where((z>0)&(y>85),ax-(2.6+.02*(y-92)),99))
def roll(X,TT,h=6.2,fold=4.6):
    # a neck that rises and is turned down over itself
    l=ringloop(X,TT,np.array([0,144,0]));q=even(X[l],110)
    for _ in range(25): q=.5*q+.25*(np.roll(q,1,0)+np.roll(q,-1,0))
    c=q.mean(0);d=(q-c)*[1,0,1];d/=np.linalg.norm(d,axis=1,keepdims=True);up=np.array([0,1.,0]);a=np.arctan2(q[:,0],q[:,2]);H=(h*(.86+.14*np.clip(-np.cos(a),-1,1)))[:,None];wob=(.10*np.sin(a*5+1)+.07*np.sin(a*9))[:,None]
    body=lambda p,g:(lambda k:p+N[k]*np.clip(g-((p-P[k])*N[k]).sum(1),0,None)[:,None])(tree.query(p,k=1)[1])
    rows=[q+d*.45-up*.9]+[body(q+up*H*t-d*(1.6*min(1,t*1.4)),.35)+d*.25 for t in (.15,.4,.7,.95)];topr=rows[-1]
    rows+=[topr+up*.45+d*.25,topr+up*.4+d*(.62+wob)]+[topr+d*(.75+.35*t+wob*(1+t))-up*fold*t for t in (.2,.45,.7,.9,1.)]+[topr+d*.75-up*fold*.97]
    A,B=grid(rows);return A,outward(A,B,c+np.array([0,2,0]))
def turtleneck(): top('turtleneck','knit',neck(7.2,.2),92,53,lambda Y:I(Y,[90,100,112,125,138,146],[1.02,1.05,1.07,1.03,1.0,1.0]),lambda s:I(s,[-5,3,25,45,53],[1.0,1.06,1.10,1.12,1.05]),.16,cuff=0.45,gap=.22,off=.35,extra=lambda X,TT:[(*roll(X,TT),5)])
def polo(): top('polo','knit',neck(7.6,.5),91,20,lambda Y:I(Y,[90,100,112,125,138,146],[1.10,1.15,1.16,1.09,1.03,1.0]),lambda s:I(s,[-5,3,20],[1.04,1.18,1.20]),.16,length=1.03,extra=lambda X,TT:[(*collar(X,TT,h=2.4,fall=4.0,point=2.2),0),(*band(X,TT,1.2),0)]+buttons(X,[137.2,131.5,125.8]))
def offshoulder(): top('offshoulder','chunky',neck(12.0,2.6,back=1.6),101,53.5,lambda Y:I(Y,[95,101,104,112,125,138,146],[1.02,1.04,1.22,1.26,1.18,1.08,1.03]),lambda s:I(s,[-5,3,25,45,49,54],[1.02,1.12,1.42,1.78,1.12,1.06]),.55,cuff=1.5,gap=.6,off=1.1,size=1.08,length=1.05,bend=.55,sleek=60,layer=2,neckr=1.,edge=3.4,iron=5,extra=lambda X,TT:[(*fallen(X,TT),5)])
def fallen(X,TT,W=8.5):
    # a deep knitted band turned down round the shoulders
    l=min(loops(TT),key=lambda l:-X[l,1].mean());q=even(X[l],170)
    for _ in range(10): q=.5*q+.25*(np.roll(q,1,0)+np.roll(q,-1,0))
    return leaf(X,TT,q,np.full(len(q),W),lift=.75,closed=True)
def leaf(X,TT,q,W,lift=.45,stand=None,closed=False,side=None):
    # cloth turned back from an edge, lying on the garment it belongs to
    NN=normals(X,TT);tr=cKDTree(X);n=len(q);t=np.roll(q,-1,0)-np.roll(q,1,0)
    if not closed: t[0]=q[1]-q[0];t[-1]=q[-1]-q[-2]
    t/=np.linalg.norm(t,axis=1,keepdims=True)+1e-9;k=tr.query(q,k=6)[1];nn=NN[k].mean(1);d=np.cross(nn,t);ins=X[tr.query(q,k=30)[1]].mean(1)-q;d*=np.sign((d*ins).sum(1))[:,None];d/=np.linalg.norm(d,axis=1,keepdims=True)+1e-9
    if side is not None: d=np.where(side[:,None]!=0,np.c_[side,np.zeros(n),np.zeros(n)],d)
    for _ in range(6):
        e=.5*d+.25*(np.roll(d,1,0)+np.roll(d,-1,0))
        if not closed: e[0]=d[0];e[-1]=d[-1]
        d=e/np.linalg.norm(e,axis=1,keepdims=True)
    S=np.zeros(n) if stand is None else stand;kw=np.clip(np.asarray(W)/1.6,0,1)*np.ones(n);kw=(kw*kw*(3-2*kw))[:,None];rows=[q-nn*(.15+.12*(1-kw))+d*.5*kw];p=q.copy();m=11
    for i in range(m+1):
        u=i/m
        if i: p=p+d*(W/m)[:,None]
        kk=tr.query(p,k=4)[1];nk=NN[kk].mean(1);nk/=np.linalg.norm(nk,axis=1,keepdims=True)+1e-9;h=((p-X[kk].mean(1))*nk).sum(1);g=lift*(.35+.65*np.sin(min(1,u/.25)*np.pi/2)) ;p=p+nk*(g*kw[:,0]-.12*(1-kw[:,0])-h)[:,None];rows.append(p+np.array([0,1.,0])*(S*np.cos(u*np.pi/2)**.8)[:,None]);
    rows.append(p-nk*lift*.55*kw);rows.append(p-nk*lift*.55*kw-d*.8*kw);A,B=grid(rows,closed);return A,outward(A,B,np.array([0,118.,-1.]))
def lapels(X,TT,low=0):
    l=ringloop(X,TT,np.array([0,132,3]));q=even(X[l],260);k=int(np.argmin(q[:,1]));q=np.roll(q,-k,0);
    for _ in range(14): q[2:-2]=.5*q[2:-2]+.25*(q[1:-3]+q[3:-1])
    q=q[1:-1];side=None
    s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))];s=np.minimum(s,s[-1]-s);n1=np.interp(133.5,q[:len(q)//2,1],s[:len(q)//2]) if q[len(q)//4,1]>110 else 28
    w=np.where(s<n1,8.4*np.clip(s/n1,0,1)**.62,np.where(s<n1+1.3,2.6,5.4-1.0*np.clip((s-n1-1.3)/16,0,1)));st=2.4*np.clip((s-n1-1)/6,0,1)
    if low: u=np.clip(s/low,0,1);w=w*u*u*(3-2*u) # rolled out from nothing at the top button
    return leaf(X,TT,q,w,lift=.55,stand=st)
def blazer(): top('blazer','suiting',neck(8.4,.4,vee=27),86.5,53,lambda Y:I(Y,[86,92,103,112,125,138,146],[1.13,1.12,1.10,1.13,1.13,1.08,1.03]),lambda s:I(s,[-5,3,25,46,53],[1.08,1.20,1.26,1.28,1.24]),.3,cuff=1.6,gap=.75,off=1.1,size=1.05,length=1.0,bend=.55,sleek=30,layer=3,edge=3.2,iron=5,front=np.where((y<101)&(z>0),ax-6.2*np.clip((101-y)/14.5,0,1)**1.5+.0,99),extra=lambda X,TT:[(*lapels(X,TT,5.),0)]+buttons(X,[110,102.5],r=.85))
def coat(): top('coat','suiting',neck(8.6,.4,vee=20),92,52,lambda Y:I(Y,[90,92,103,112,125,138,146],[1.16,1.16,1.15,1.17,1.16,1.10,1.04]),lambda s:I(s,[-5,3,25,46,53],[1.10,1.24,1.30,1.32,1.30]),.36,cuff=2.0,gap=.95,off=1.3,size=1.2,length=1.0,bend=.6,sleek=30,layer=3,edge=3.2,iron=5,long=(92,58,.13,lambda X:np.abs(X[:,0])-4.5*np.clip((96-X[:,1])/38,0,1)**1.3),extra=lambda X,TT:[(*lapels(X,TT,7.),0)]+buttons(X,[115,105.5,96],r=1.0))
def puffer():
    # quilted: filled bands round the body and down the sleeves, stitched flat between
    def fill(X,TT,C):
        rim=np.clip(edge_distance(C,TT)/4.0,0,1)[:,None]*np.clip((26-np.abs(C[:,:1]))/6,0,1);X=X+rim*(smooth(X,TT,60,.5)-X);s,_=limb(C,A);arm=np.clip((np.abs(C[:,0])-20)/6,0,1);u=np.where(np.abs(C[:,0])>24,s/6.2,(C[:,1]-94)/6.8);b=np.abs(np.sin(np.pi*u))**.5;e=np.clip(edge_distance(C,TT)/3.0,0,1);return X+normals(X,TT)*((1.25-.50*arm)*b*e)[:,None]
    top('puffer','nylon',neck(9.0,1.0),93,53,lambda Y:I(Y,[88,93,96,112,125,138,146],[1.08,1.10,1.13,1.14,1.12,1.06,1.02]),lambda s:I(s,[-5,3,25,46,50,55],[1.05,1.10,1.14,1.18,1.12,1.08]),.5,cuff=1.1,gap=.9,off=1.3,size=.95,length=1.0,bend=.6,sleek=70,iron=5,layer=3,shape=fill,extra=lambda X,TT:[(*standup(X,TT),0)],front=np.where((z>0)&(y>85),ax-(1.6+.02*(y-92)),99))
def cardigan(): top('cardigan','wool',neck(8.6,.8,vee=16),87,51,lambda Y:I(Y,[86,90,94,112,125,138,146],[1.05,1.08,1.22,1.22,1.15,1.06,1.02]),lambda s:I(s,[-5,3,25,46,54],[1.06,1.16,1.22,1.24,1.20]),.4,cuff=1.3,gap=.7,off=1.05,size=1.08,length=1.0,bend=.55,sleek=70,layer=3,iron=5,front=np.where((z>0)&(y>85),ax-(2.2+.02*(y-87)),99))
def pants(name,kind,ease,hem,waist=101,length=1.035,thick=.2,gap=.3,size=1.0,bend=.35,hips=1.03,off=.5,layer=1):
    f=np.minimum.reduce([waist-y,y-hem,np.where(wa>.5,-1,99)]);X,TT=body_region(f,off,size);R0=eased(lambda Y:I(Y,[80,90,98,102],[hips,hips,1.0,1.0]),1,lambda s:I(s,[-10,0,15,42,60,85],ease))
    R=lambda X:(lambda Q:np.c_[Q[:,0],np.where(Q[:,1]<78,78-(78-Q[:,1])*length,Q[:,1]),Q[:,2]])(R0(X));X=drape(X,TT,R,gap,hold=X[:,1]>waist-3,bend=bend,friction=.7);X=crisp(smooth(X,TT,1,.25),TT,CR);pack(name,X,TT,kind,thick,layer=layer)
def jeans(): pants('jeans','denim',[1.0,1.03,1.08,1.20,1.42,1.95],7.0)
def openneck(X,TT,edge):
    # the neckline of an open front, from one front edge round to the other
    l=np.array(max(loops(TT),key=len));p=top.cut[l];on=(p[:,1]>128)&((np.abs(p[:,0])>edge(p[:,1])+.45)|(p[:,2]<0));k=int(np.argmin(on+0.*1));on=np.roll(on,-k);l=np.roll(l,-k);i=np.where(on)[0];g=np.split(i,np.where(np.diff(i)>1)[0]+1);i=max(g,key=len);q=X[l[i]]
    if q[0,0]>q[-1,0]: q=q[::-1]
    for _ in range(20): q[1:-1]=.5*q[1:-1]+.25*(q[:-2]+q[2:])
    sl=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))];t=np.linspace(0,sl[-1],130);return np.stack([np.interp(t,sl,q[:,j]) for j in range(3)],1),t/sl[-1]
def denimjacket():
    ed=lambda yy:1.5+.012*(yy-92)
    def ex(X,TT):
        q,t=openneck(X,TT,ed);u=np.abs(t*2-1);W=5.6+1.5*u**3;return [(*leaf(X,TT,q,W,lift=.5,stand=2.0*(1-u**4)),0)]+buttons(X,[133,125,117,109,101],xo=3.0,r=.62)
    top('denimjacket','denim',neck(8.0,.6),95,50.5,lambda Y:I(Y,[95,98,112,125,138,146],[1.15,1.18,1.21,1.18,1.08,1.03]),lambda s:I(s,[-5,3,25,46,53],[1.08,1.19,1.25,1.26,1.24]),.3,cuff=1.3,gap=.75,off=1.1,size=1.05,length=1.0,bend=.55,sleek=70,layer=3,iron=5,extra=ex,front=np.where((z>0)&(y>85),ax-ed(y),99))
def vest(): top('vest','wool',neck(8.0,.6,vee=13),90,None,lambda Y:I(Y,[89,94,97,112,125,138,146],[1.06,1.08,1.13,1.16,1.15,1.08,1.03]),1,.34,gap=.62,off=1.0,size=1.05,length=1.0,bend=.55,layer=3,iron=4)
def longskirt(): skirtlike('longskirt','woven',np.minimum.reduce([103-y,y-92,np.where(wa>.5,-1,99)]),92,20,.30,1.0,1,None,.15,hold_=lambda X:X[:,1]>100,size=1.25)
def slim(): pants('slim','denim',[1.0,1.01,1.03,1.07,1.09,1.32],9.5,length=1.03)
def trousers(): pants('trousers','woven',[1.02,1.08,1.16,1.32,1.58,2.0],9.0,length=.995,bend=.3,hips=1.06,thick=.16)
def joggers(): pants('joggers','fleece',[1.04,1.14,1.24,1.38,1.50,1.22],9,length=1.05,hips=1.08,thick=.3,gap=.4)
def shorts(): pants('shorts','woven',[1.03,1.14,1.26,1.40,1.4,1.4],55,length=1.0,hips=1.06,thick=.18)
def leggings(): pants('leggings','stretch',[1,1,1,1,1,1],9,length=1.0,hips=1.0,thick=.1,gap=.14,off=.16)
def skirtlike(name,kind,topf,cuty,hem,flare,torso,slv,sleeve,thick,size=1.08,hold_=None,gap=.3,layer=1,bend=.1,post=None):
    X,TT=cut(P+N*.5,T,topf);X,TT=biggest(X,TT);X,TT=tube(X,TT,cuty,hem,flare);X,TT=remesh(X,TT,size)
    R0=eased(torso,slv,1);R=lambda X:(lambda Q:np.where((X[:,1]<cuty)[:,None],X*[1.0,1,1.0],Q))(R0(X));X=drape(X,TT,R,gap,hold=hold_(X),bend=bend,secs=2.2);X=crisp(smooth(X,TT,1,.25),TT,CR);X=post(X) if post else X;pack(name,X,TT,kind,thick,layer=layer)
def skirt(): skirtlike('skirt','woven',np.minimum.reduce([103-y,y-92,np.where(wa>.5,-1,99)]),92,52,.42,1.0,1,None,.15,hold_=lambda X:X[:,1]>100)
def knife(X,n=26,deep=1.15):
    # knife pleats: each laid over the next, opening toward the hem
    q=X.copy();a=np.arctan2(X[:,0],X[:,2]+.5);f=(a/(2*np.pi)*n)%1;A=deep*np.clip((95-X[:,1])/26,0,1)**.8;r=np.hypot(X[:,0],X[:,2]+.5);k=1+A*.5*(1+np.cos(2*np.pi*f))/np.maximum(r,1);q[:,0]=X[:,0]*k;q[:,2]=(X[:,2]+.5)*k-.5;return q
def pleats(n=22,top_=103.2,yoke=98.5,hem=61.5,flare=.235,deep=1.5):
    # knife pleats laid by hand: each face runs out to its edge, turns under and starts again behind it
    B=P[(wa<.5)];rows=np.r_[np.linspace(top_,yoke,5),np.linspace(yoke-1.2,hem,30)];A0=np.linspace(0,2*np.pi,181)[:-1];R=[]
    for yy in np.r_[rows]:
        q=B[np.abs(B[:,1]-max(yy,74))<1.0];a=np.arctan2(q[:,0],q[:,2]+.5);r=np.hypot(q[:,0],q[:,2]+.5);U=np.stack([np.sin(A0),np.cos(A0)],1);h=np.array([(q[:,[0,2]]+[0,.5])@u for u in U]).max(1)  # how far the body reaches each way
        rr=np.array([np.min(h/np.maximum(np.cos(A0-t),.35)+(np.cos(A0-t)<=.35)*99) for t in A0]);R.append(rr)
    R=np.array(R)
    for k in range(1,len(R)): R[k]=np.maximum(R[k],R[k-1]*(rows[k]>80)+R[k]*(rows[k]<=80))
    k0=np.argmin(np.abs(rows-86));
    for k in range(k0,len(R)): R[k]=R[k0]
    R=R+.55+flare*np.clip(94-rows,0,None)[:,None]+.012*np.clip(98-rows,0,5)[:,None]
    prof=[(0,0.),(.25,.14),(.5,.36),(.75,.64),(1.03,1.),(1.03,1.),(1.045,.62),(1.0,0.)]  # along a pleat, and how far out
    pts=[];m=len(prof)
    for k,yy in enumerate(rows):
        t=np.clip((yoke-yy)/(yoke-hem),0,1);dp=deep*(.10+.90*t**.8)*(yy<yoke+.1);
        for i in range(n):
            for u,o in prof:
                uu=u if yy<yoke+.1 else min(u,1.);a=(i+uu)/n*2*np.pi;r=np.interp(a%(2*np.pi),np.r_[A0,2*np.pi],np.r_[R[k],R[k][0]]);r=r+dp*(o-.45)+.35*t*t*np.sin(3*a+.6)+.25*t*t*np.sin(7*a);pts.append([np.sin(a)*r,yy+.25*t*np.sin(5*a),np.cos(a)*r-.5])
    X=np.array(pts);TT=[];w=n*m
    for k in range(len(rows)-1):
        for i in range(n):
            for c in range(m-1):
                if c==4: continue
                a,b=k*w+i*m+c,k*w+i*m+c+1;TT+=[(a,a+w,b),(b,a+w,b+w)]
            a=k*w+i*m+m-1;b=k*w+((i+1)%n)*m;TT+=[(a,a+w,b),(b,a+w,b+w)]
    TT=np.array(TT);f=np.cross(X[TT[:,1]]-X[TT[:,0]],X[TT[:,2]]-X[TT[:,0]]);
    if ((X[TT].mean(1)*[1,0,1]*f).sum(1)>0).mean()<.5: TT=TT[:,::-1]
    pack('pleats',X,TT,'woven',.12,edges=False);w_=dict(np.load('wear_pleats.npz'));o_=np.arange(len(X));o_[5::8]=o_[4::8];w_['own']=o_;w_['d']=np.minimum(np.minimum(X[:,1]-hem,20),np.where(X[:,1]>yoke,np.abs(X[:,1]-yoke)+3,20));np.savez('wear_pleats.npz',**w_)
def dress(): skirtlike('dress','silk',np.minimum.reduce([neck(9.0,4.5,back=1),y-96,np.where(y>112,15.8+.12*np.clip(y-128,0,20)-ax,np.where(wa>.4,-1,99))]),96,50,.40,lambda Y:I(Y,[96,103,112,125,138],[1.03,1.0,1.0,1.0,1.0]),1,None,.12,hold_=lambda X:(X[:,1]>104)&(X[:,1]<108)|(X[:,1]>138),gap=.22)
# what is always worn underneath
def base():
    f=np.minimum.reduce([y-91,neck(9.6,6,back=2.5),np.where(y>112,14.6+.12*np.clip(y-128,0,20)-ax,np.where(wa>.4,-1,99))]);X,TT=cut(P+N*.13,T,f);X,TT=biggest(X,TT);pack('undertop','%s'%'stretch',X,'stretch',.08) if 0 else pack('undertop',X,TT,'stretch',.08,layer=0)
    f=np.minimum.reduce([100-y,np.where(wl>.3,99,99),y-(66),np.where(wa>.5,-1,99)]);X,TT=cut(P+N*.13,T,f);X,TT=biggest(X,TT);pack('undershorts',X,TT,'stretch',.08,layer=0)
if __name__=='__main__':
    for n in sys.argv[1:]: t=time.time();globals()[n]();print(n,round(time.time()-t),'s')
