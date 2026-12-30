import sys;from drape import *
I=np.interp
CR=.5
over=lambda g,w=.55:(lambda Y:I(Y,[99,103],[g+w,g]))     # clear of the trousers' waistband
def top(name,kind,nk,hem,sleeve,torso,slv,thick,gap=.28,off=.6,size=.95,extra=None,front=None,layer=1,length=1.0,bend=.12,cuff=None,secs=1.6,pre=None):
    f=np.minimum.reduce([nk,y-hem]+([np.where(wa>.5,sleeve-sa,99)] if sleeve is not None else [np.where(y>112,15.6+.12*np.clip(y-128,0,20)-ax,np.where(wa>.4,-1,99))]))
    if front is not None: f=np.minimum(f,front)
    X,TT=body_region(f,off,size);R=eased(torso,slv,1,length)
    r=np.hypot(X[:,0],X[:,2]+.6);hold=(X[:,1]>136)&(r<9.8)&(np.abs(X[:,0])<9.6)
    X=drape(X,TT,R,over(gap),hold=hold,bend=bend,secs=secs);X=crisp(smooth(X,TT,1,.25),TT,CR)
    pack(name,X,TT,kind,thick,extra(X,TT) if extra else (),layer=layer);return X,TT
def tee(): top('tee','knit',neck(7.6,.6),91,19,lambda Y:I(Y,[90,100,112,125,138,146],[1.18,1.24,1.24,1.14,1.05,1.0]),lambda s:I(s,[-5,3,20],[1.06,1.30,1.46]),.16,length=1.04)
def fitted(): top('fitted','knit',neck(8.2,2.6),93,14,lambda Y:I(Y,[90,100,112,125,138,146],[1.0,1.04,1.06,1.01,1.0,1.0]),lambda s:I(s,[-5,3,20],[1.0,1.03,1.05]),.14,gap=.2,off=.3)
def tank(): top('tank','knit',neck(9.4,5.5,back=2.2),92,None,lambda Y:I(Y,[90,100,112,125,138,146],[1.03,1.08,1.10,1.03,1.0,1.0]),1,.14,gap=.2,off=.35)
def longsleeve(): top('longsleeve','knit',neck(7.6,.6),91,52,lambda Y:I(Y,[90,100,112,125,138,146],[1.14,1.20,1.21,1.13,1.04,1.0]),lambda s:I(s,[-5,3,25,45,53],[1.05,1.22,1.32,1.36,1.12]),.16,length=1.03)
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
    A,B=grid(rows,False);return A,outward(A[ :],B,c+np.array([0,2,0]))
def buttons(X,ys,xo=.0,r=.55,zmin=0):
    out=[]
    for yy in ys:
        k=np.where((X[:,2]>zmin))[0];i=k[np.argmin((X[k,0]-xo)**2+(X[k,1]-yy)**2-0*X[k,2])];p=X[i]+np.array([0,0,.22]);a=np.linspace(0,2*np.pi,14,endpoint=False);n=np.array([0,np.clip((yy-125)/60,-.3,.45),1.]);n/=np.linalg.norm(n);s=np.cross([0,1,0],n);s/=np.linalg.norm(s);t=np.cross(n,s)
        ring=lambda q,h:p+(np.cos(a)[:,None]*s+np.sin(a)[:,None]*t)*q+n*h
        A,B=grid([ring(r,-.1),ring(r,.05),ring(r*.86,.10),ring(r*.6,.05),ring(.01,.05)]);out.append((A,outward(A,B,p-n),2))
    return out
def shirt(): top('shirt','woven',neck(7.5,.3),88.5,52.5,lambda Y:I(Y,[88,100,112,125,138,146],[1.14,1.22,1.23,1.15,1.05,1.0]),lambda s:I(s,[-5,3,25,46,50,53],[1.05,1.22,1.33,1.42,1.12,1.10]),.14,length=1.03,bend=.2,extra=lambda X,TT:[(*collar(X,TT),0)]+buttons(X,[137,128.5,120,111.5,103,94.5]))
def sweater(): top('sweater','wool',neck(8.3,.5),90,53.5,lambda Y:I(Y,[89,94,97,112,125,138,146],[1.03,1.05,1.24,1.24,1.15,1.05,1.0]),lambda s:I(s,[-5,3,25,46,49,54],[1.03,1.12,1.28,1.44,1.12,1.06]),.34,gap=.5,off=.9,size=1.08,length=1.05,bend=.4,layer=2)
def hood(X,TT,b0=None):
    l=ringloop(X,TT,np.array([0,144,0]));q=even(X[l],96);c=q.mean(0);a=np.arctan2(q[:,0],q[:,2])%(2*np.pi);o=np.argsort(a);q=q[o];a=a[o];u=np.minimum(a,2*np.pi-a)/np.pi;d=(q-c)*[1,0,1];d/=np.linalg.norm(d,axis=1,keepdims=True);b=sm_(u,.12,.95) if b0 is None else np.full(len(u),b0);rows=[]
    for k in range(17):
        t=k/16*np.pi*1.62-.25;R=1.05+2.0*b;hx=(1-np.cos(t))*R*(.8+1.35*b)-.35;hy=np.sin(t)*(1.4+1.5*b)-(np.clip(t-1.6,0,9)**1.35)*(.55+3.3*b);w=1+.10*np.sin(a*9+k*.4)*b;rows.append(q+d*((hx-(.45 if b0 else 0))*w)[:,None]+np.array([0,1.,0])*(hy+(1.0*np.clip(t+.25,0,1) if b0 else 0)+.35*np.sin(a*5+1.3)*b)[:,None])
    A,B=grid(rows);return A,outward(A,B,c+np.array([0,1.,0]))
def sm_(v,a,b): t=np.clip((v-a)/(b-a),0,1);return t*t*(3-2*t)
def hoodie(): top('hoodie','fleece',neck(8.5,.5,back=.6),89,54,lambda Y:I(Y,[88,93,96,112,125,138,146],[1.05,1.07,1.30,1.32,1.20,1.07,1.02]),lambda s:I(s,[-5,3,25,46,50,55],[1.05,1.20,1.38,1.54,1.14,1.08]),.4,gap=.55,off=1.0,size=1.08,length=1.06,bend=.35,layer=2,extra=lambda X,TT:[(*hood(X,TT),0)])
def chunky(): top('chunky','chunky',neck(11.2,1.2,back=1.0),97,53.5,lambda Y:I(Y,[95,101,104,112,125,138,146],[1.04,1.06,1.30,1.33,1.24,1.10,1.03]),lambda s:I(s,[-5,3,25,45,49,54],[1.05,1.18,1.42,1.78,1.12,1.06]),.55,gap=.6,off=1.1,size=1.08,length=1.05,bend=.45,layer=2,extra=lambda X,TT:[(*hood(X,TT,.34),0)])
def jacket():
    def ex(X,TT):
        l=ringloop(X,TT,np.array([0,144,0]));return []
    top('jacket','leather',neck(8.8,1.2),92,54,lambda Y:I(Y,[88,93,96,112,125,138,146],[1.10,1.13,1.24,1.25,1.18,1.08,1.03]),lambda s:I(s,[-5,3,25,46,50,55],[1.08,1.24,1.36,1.44,1.16,1.12]),.4,gap=.85,off=1.2,size=1.08,length=1.05,bend=.5,layer=3,front=np.where((z>0)&(y>85),ax-(2.6+.02*(y-92)),99))
def pants(name,kind,ease,hem,waist=101,length=1.035,thick=.2,gap=.3,size=1.0,bend=.35,hips=1.03,off=.5,layer=1):
    f=np.minimum.reduce([waist-y,y-hem,np.where(wa>.5,-1,99)]);X,TT=body_region(f,off,size);R0=eased(lambda Y:I(Y,[80,90,98,102],[hips,hips,1.0,1.0]),1,lambda s:I(s,[-10,0,15,42,60,85],ease))
    R=lambda X:(lambda Q:np.c_[Q[:,0],np.where(Q[:,1]<78,78-(78-Q[:,1])*length,Q[:,1]),Q[:,2]])(R0(X));X=drape(X,TT,R,gap,hold=X[:,1]>waist-3,bend=bend,friction=.7);X=crisp(smooth(X,TT,1,.25),TT,CR);pack(name,X,TT,kind,thick,layer=layer)
def jeans(): pants('jeans','denim',[1.0,1.03,1.08,1.20,1.42,1.95],7.0)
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
def pleats(): skirtlike('pleats','woven',np.minimum.reduce([103-y,y-92,np.where(wa>.5,-1,99)]),92,63,.27,1.0,1,None,.12,size=.95,hold_=lambda X:X[:,1]>98,post=knife)
def dress(): skirtlike('dress','silk',np.minimum.reduce([neck(9.0,4.5,back=1),y-96,np.where(y>112,15.8+.12*np.clip(y-128,0,20)-ax,np.where(wa>.4,-1,99))]),96,50,.40,lambda Y:I(Y,[96,103,112,125,138],[1.03,1.0,1.0,1.0,1.0]),1,None,.12,hold_=lambda X:(X[:,1]>104)&(X[:,1]<108)|(X[:,1]>138),gap=.22)
# what is always worn underneath
def base():
    f=np.minimum.reduce([y-91,neck(9.6,6,back=2.5),np.where(y>112,14.6+.12*np.clip(y-128,0,20)-ax,np.where(wa>.4,-1,99))]);X,TT=cut(P+N*.13,T,f);X,TT=biggest(X,TT);pack('undertop','%s'%'stretch',X,'stretch',.08) if 0 else pack('undertop',X,TT,'stretch',.08,layer=0)
    f=np.minimum.reduce([100-y,np.where(wl>.3,99,99),y-(66),np.where(wa>.5,-1,99)]);X,TT=cut(P+N*.13,T,f);X,TT=biggest(X,TT);pack('undershorts',X,TT,'stretch',.08,layer=0)
if __name__=='__main__':
    for n in sys.argv[1:]: t=time.time();globals()[n]();print(n,round(time.time()-t),'s')
