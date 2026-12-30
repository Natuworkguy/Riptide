"""Reads the head from the ICT Face Kit (a copy in src/ICT-FaceKit)."""
import numpy as np,glob,os,re
from multiprocessing import Pool
D='src/ICT-FaceKit/FaceXModel/'
def vv(f):
    return np.array([l.split()[1:4] for l in open(D+f) if l.startswith('v ')],'f4')
if __name__=='__main__':
    L=open(D+'generic_neutral_mesh.obj').read().splitlines()
    vt=np.array([l.split()[1:3] for l in L if l.startswith('vt ')],'f4'); F=[];M=[];m='';ms=[]
    for l in L:
        if l.startswith('usemtl'): m=l.split()[1]; ms.append(m) if m not in ms else 0
        if l.startswith('f '):
            c=[tuple(int(x) for x in p.split('/')[:2]) for p in l.split()[1:]]
            F.append([x[0]-1 for x in c]+([-1] if len(c)==3 else [])+[x[1]-1 for x in c]+([-1] if len(c)==3 else [])); M.append(ms.index(m))
    fs=sorted(f for f in os.listdir(D) if f.endswith('.obj') and f!='generic_neutral_mesh.obj')
    with Pool(4) as p: A=p.map(vv,['generic_neutral_mesh.obj']+fs)
    V=A[0]; ids=[i for i,f in enumerate(fs) if f.startswith('identity')]; ex=[i for i,f in enumerate(fs) if not f.startswith('identity')]
    np.savez('ict.npz',V=V,VT=vt,F=np.array(F),M=np.array(M),mats=np.array(ms),ID=np.stack([A[i+1]-V for i in ids]),EX=np.stack([A[i+1]-V for i in ex]),ex=np.array([fs[i][:-4] for i in ex]))
    print(V.shape,vt.shape,len(F),ms,V.min(0),V.max(0),[fs[i][:-4] for i in ex])
