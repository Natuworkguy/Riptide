"""Shoes grown round the foot: its shape swelled and smoothed until the toes are one, cut off at the ankle, on a sole."""
import sys;from drape import *
from skimage.measure import marching_cubes
from scipy import ndimage as nd
from trimesh.proximity import signed_distance
import trimesh
def foot(g):
    k=np.where((wl>.5)&(x*g>0)&(y<34))[0];return k
def make(name,top,sole,swell,kind,drop=1.2,toe=.0,lace=True,heel=0,plat=0,h=.3):
    parts=[];XX=[];TT=[];LAB=[];cnt=0
    body=trimesh.Trimesh(P,T,process=False)
    for g in(1,-1):
        k=foot(g);lo=P[k].min(0)-[3,4.5,3];hi=np.array([P[k].max(0)[0]+3,max(top+4,16),P[k].max(0)[2]+3.5]);n=np.ceil((hi-lo)/h).astype(int)
        gx=np.stack(np.meshgrid(*[lo[i]+np.arange(n[i])*h for i in range(3)],indexing='ij'),-1);q=gx.reshape(-1,3);d,i=tree.query(q);sd=((q-P[i])*N[i]).sum(1);sd=np.where(d>1.5,np.sign(sd)*d,sd)
        S=sd.reshape(n)
        ins=S<0;big=nd.distance_transform_edt(~ins)*h;cl=big<1.25;full=nd.distance_transform_edt(cl)*h>1.25;full|=ins   # the toes closed into one
        full=nd.binary_fill_holes(full);D=nd.distance_transform_edt(~full)*h-nd.distance_transform_edt(full)*h
        Y=gx[...,1];up=nd.gaussian_filter(D-swell,1.3/h*.5)
        # sole: the footprint, wider than the upper, square at the edge
        foot2=(nd.gaussian_filter(D,1.0/h*.5)-swell)[:,(Y[0,:,0]>.6)&(Y[0,:,0]<4.2),:].min(1);fp=nd.gaussian_filter(np.repeat(foot2[:,None,:],n[1],1),[2,0,2])
        z0=lo[2];Z=gx[...,2];zmin,zmax=P[k][:,2].min(),P[k][:,2].max();u=np.clip((Z-zmin)/(zmax-zmin),0,1)
        bot=-sole-plat*0;arch=np.where(u>.86,(u-.86)*7.5,0)*toe;heelcut=0
        if heel: # a raised heel is left out: flat soles only
            pass
        ds=np.maximum(fp-.42,np.maximum(bot+arch-Y,Y-(1.15+.5*np.clip((.35-u)*2,0,1))));ds=nd.gaussian_filter(ds,.5)
        upc=np.maximum(up,.7-Y)
        for F,lab in((upc,0),(ds,3)):
            v,f,_,_=marching_cubes(F,0,spacing=(h,h,h));v=v+lo;f=f[:,::-1]
            if lab==0: # open at the top, lower round the ankle bones than behind
                line=top-drop*np.clip((v[:,2]-P[k][:,2].min()-3)/6,0,1)*0+np.where(True,1.6*np.clip((v[:,2]+2)/5,0,1),0)*(1 if top<13 else 0);v,f=cut(v,f,line-v[:,1]);v,f=biggest(v,f)
            v,f=remesh(v,f,.85 if lab==0 else .8,5);v=smooth(v,f,1 if lab==0 else 4,.4)
            fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]);
            if ((v[f].mean(1)-v.mean(0))*fn).sum()<0: f=f[:,::-1]
            if lab==0: nn=len(v);dd=edge_distance(v,f);v2,f2=rim(v,f,.35,1.8);XX.append(v2);TT.append(f2+cnt);LAB.append((np.zeros(len(v2)),np.r_[dd,np.zeros(len(v2)-nn)]));cnt+=len(v2);uv,uf=v,f
            else: XX.append(v);TT.append(f+cnt);LAB.append((np.full(len(v),3.),np.full(len(v),9.)));cnt+=len(v)
        if lace:
            tr=trimesh.Trimesh(uv,uf,process=False);an=P[np.array(k)][P[k][:,1]>8][:, :].mean(0);c=G['l_foot'] if g>0 else G['r_foot'];b=G['l_ball'] if g>0 else G['r_ball'];ax_=(b-c)*[1,0,1];ax_/=np.linalg.norm(ax_);sd_=np.cross([0,1,0],ax_);m=int(5+max(0,(top-9)/1.8))
            for i in range(m):
                t=i/(m-1);o=c*[1,0,1]+ax_*(11.8-6.2*min(1,t*(m-1)/4)*1.0) if top<12 else c*[1,0,1]+ax_*(11.5-7.2*min(1,t*1.6));o=o+np.array([0,30.,0])
                hh=np.linspace(-1.75,1.75,15);ray=o+sd_*hh[:,None]
                if top>=12 and t>.62: # up the shin of a boot, from in front
                    yy=8.5+(top-9.5)*(t-.62)/.38;ray=c*[1,0,1]+ax_*20+np.array([0,yy,0])+sd_*hh[:,None];loc,ri,_=tr.ray.intersects_location(ray,np.tile(-ax_,(15,1)),multiple_hits=False)
                else: loc,ri,_=tr.ray.intersects_location(ray,np.tile([0,-1.,0],(15,1)),multiple_hits=False)
                if len(ri)<15: continue
                p=np.zeros((15,3));p[ri]=loc;nn=normals(uv,uf)[cKDTree(uv).query(p)[1]];p=p+nn*.16;a=np.linspace(0,2*np.pi,7,endpoint=False);d_=np.gradient(p,axis=0);d_/=np.linalg.norm(d_,axis=1,keepdims=True);s2=np.cross(d_,nn);p[0]-=nn[0]*.3;p[-1]-=nn[-1]*.3
                rows=[p+nn*(np.sin(q)*.13)+s2*(np.cos(q)*.30) for q in a];A_=np.stack(rows,1);X_,T_=grid(list(A_));T_=outward(X_,T_,p.mean(0)-nn.mean(0)*.0);XX.append(X_);TT.append(T_+cnt);LAB.append((np.full(len(X_),4.),np.full(len(X_),9.)));cnt+=len(X_)
    X=np.concatenate(XX);F=np.concatenate(TT);lab=np.concatenate([l[0] for l in LAB]);d=np.concatenate([l[1] for l in LAB])
    np.savez(f'wear_{name}.npz',X=X.astype('f4'),T=F.astype('i4'),kind=kind,thick=.35,d=d,lab=lab,layer=0,lift=sole);print(name,len(X),len(F))
def sneakers(): make('sneakers',8.6,2.1,.38,'canvas',toe=.35)
def boots(): make('boots',17,2.4,.42,'leather',toe=.25)
def loafers(): make('loafers',6.6,1.4,.26,'leather',toe=.2,lace=False)
if __name__=='__main__':
    for n in sys.argv[1:]: t=time.time();globals()[n]();print(n,round(time.time()-t),'s')
