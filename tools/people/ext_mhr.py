"""Reads the body from the Momentum Human Rig release (its assets folder in src/mhr)."""
import fbx,numpy as np,sys
def load(lod):
    r=fbx.parse(f'src/mhr/assets/lod{lod}.fbx')
    o=next(n for n in r if n[0]=='Objects')[2]; con=next(n for n in r if n[0]=='Connections')[2]
    par={}; 
    links=[(c[1][1],c[1][2]) for c in con]
    idn={c[1][0]:c for c in o}
    nm=lambda c:c[1][1].split(b'\0')[0].decode()
    mesh=next(c for c in o if c[0]=='Geometry' and c[1][2]==b'Mesh')
    V=fbx.kid(mesh,'Vertices')[1][0].reshape(-1,3); PI=fbx.kid(mesh,'PolygonVertexIndex')[1][0]
    uvn=fbx.kid(mesh,'LayerElementUV'); UV=fbx.kid(uvn,'UV')[1][0].reshape(-1,2); UI=fbx.kid(uvn,'UVIndex')[1][0]
    sizes=np.diff(np.concatenate([[-1],np.where(PI<0)[0]])); assert (sizes==3).all(),np.unique(sizes)
    F=np.where(PI<0,~PI,PI).reshape(-1,3); FU=UI.reshape(-1,3)
    # bones
    bones={}
    for c in o:
        if c[0]=='Model' and c[1][2] in(b'LimbNode',b'Root'):
            p=fbx.kid(c,'Properties70'); P={q[1][0].decode():q[1][4:] for q in p[2]}
            bones[c[1][0]]={'name':nm(c),'props':{k:P[k] for k in P if k in('Lcl Translation','Lcl Rotation','PreRotation','RotationOrder','Lcl Scaling')}}
    for a,b in links:
        if a in bones and b in bones: bones[a]['parent']=bones[b]['name']
    skin=[];  # cluster->bone
    cl={c[1][0]:c for c in o if c[0]=='Deformer' and c[1][2]==b'Cluster'}
    W={};G={}
    for a,b in links:
        if a in bones and b in cl:
            c=cl[b]; i=fbx.kid(c,'Indexes'); 
            if i is not None: W[bones[a]['name']]=(i[1][0],fbx.kid(c,'Weights')[1][0])
            tl=fbx.kid(c,'TransformLink')[1][0].reshape(4,4).T; G[bones[a]['name']]=tl
    shapes={}
    for c in o:
        if c[0]=='Geometry' and c[1][2]==b'Shape':
            d=np.zeros_like(V); ix=fbx.kid(c,'Indexes')[1][0]; d[ix]=fbx.kid(c,'Vertices')[1][0].reshape(-1,3); shapes[int(nm(c).split('_')[1])]=d
    S=np.stack([shapes[k] for k in sorted(shapes)])
    return V,F,UV,FU,bones,W,G,S
if __name__=='__main__':
    for l in map(int,sys.argv[1:]):
        V,F,UV,FU,b,W,G,S=load(l); print(l,V.shape,F.shape,UV.shape,S.shape,V.min(0),V.max(0),len(W))
        names=[x['name'] for x in b.values()]; pa=[names.index(x['parent']) if 'parent' in x else -1 for x in b.values()]
        w=np.zeros((len(V),len(names)),np.float32)
        for n,(i,v) in W.items(): w[i,names.index(n)]=v
        g=np.stack([G.get(n,np.eye(4)) for n in names])
        np.savez(f'mhr{l}.npz',V=V.astype('f4'),F=F,UV=UV.astype('f4'),FU=FU,names=np.array(names),parent=pa,W=w,G=g,S=S.astype('f4'))
        print(list(b.values())[2:4])
