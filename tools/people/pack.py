"""Packs the joined person (person1.npz) into the one file Riptide's editor reads: person.bin.gz."""
import numpy as np, json, gzip, sys
p=np.load('person1.npz');V=p['V'];tri=p['tri'];uv=p['uv'].copy();mat=p['mat'];names=list(p['names']);W=p['W']
# materials: 0 face, 1 body (with the back of the head laid into the corner its own head left free), 2 mouth, 3 teeth, 4 tear, 5 lid shadow
out=np.full(len(tri),-1);lo=tri.min(1);nI=int(p['nI'])
back=(mat==1)
out[mat==0]=0;out[mat==20]=1
sock=back&(lo>=11248)&(tri.max(1)<14062);out[back&~sock]=1;out[sock]=2;out[mat==2]=2;out[mat==3]=3;out[mat==8]=4;out[mat==10]=5
b=back&~sock;u=uv[b];u[...,0]=.012+(u[...,0]-1.0)*.466;u[...,1]=.545+u[...,1]*.445;uv[b]=u
keep=out>=0;tri,uv,out=tri[keep],uv[keep],out[keep]
o=np.argsort(out,kind='stable');tri,uv,out=tri[o],uv[o],out[o]
used=np.unique(tri);re=np.full(len(V),-1);re[used]=np.arange(len(used));tri=re[tri];P=V[used]
print('points',len(used),'triangles',len(tri))
key=np.concatenate([tri.reshape(-1,1).astype(np.int64),np.round(uv.reshape(-1,2)*65535).astype(np.int64),out.repeat(3)[:,None]],1)
gu,inv=np.unique(key,axis=0,return_inverse=True);idx=inv.reshape(-1);print('drawn points',len(gu))
# bones
S={'c_spine0':'Hips','root':'Hips','c_spine1':'Spine','c_spine2':'Spine1','c_spine3':'Spine2','c_neck':'Neck','c_neck_twist0_proc':'Neck','c_neck_twist1_proc':'Neck','c_head':'Head'}
bones=['Hips','Spine','Spine1','Spine2','Neck','Head','LeftEye','RightEye'];par=[-1,0,1,2,3,4,5,5]
G={n:p['G'][k][:3,3] for k,n in enumerate(names)}
pos=[G['root'],[0,103,-2.5],[0,116.4,-4.7],[0,130,-4.5],[0,146,-.2],[0,153.7,2.5],G['l_eye'],G['r_eye']];mp=dict(S);tw=[]
def add(n,parent,at): bones.append(n);par.append(bones.index(parent));pos.append(at);return n
for sd,s in(('Left','l_'),('Right','r_')):
    add(sd+'Shoulder','Spine2',G[s+'clavicle']);add(sd+'Arm',sd+'Shoulder',G[s+'uparm']);add(sd+'ForeArm',sd+'Arm',G[s+'lowarm']);add(sd+'Hand',sd+'ForeArm',G[s+'wrist'])
    mp[s+'clavicle']=sd+'Shoulder';mp[s+'wrist']=mp[s+'wrist_twist']=mp[s+'pinky0']=mp[s+'thumb0']=sd+'Hand'
    for f in('thumb','index','middle','ring','pinky'):
        for k in(1,2,3):
            n=f'{sd}Hand{f.capitalize()}{k}';add(n,sd+'Hand' if k==1 else f'{sd}Hand{f.capitalize()}{k-1}',G[f'{s}{f}{k}']);mp[f'{s}{f}{k}']=n
    add(sd+'UpLeg','Hips',G[s+'upleg']);add(sd+'Leg',sd+'UpLeg',G[s+'lowleg']);add(sd+'Foot',sd+'Leg',G[s+'foot']);add(sd+'ToeBase',sd+'Foot',G[s+'ball'])
    for x in('foot','talocrural','subtalar','transversetarsal'): mp[s+x]=sd+'Foot'
    mp[s+'ball']=sd+'ToeBase';mp[s+'upleg']=sd+'UpLeg';mp[s+'lowleg']=sd+'Leg';mp[s+'uparm']=sd+'Arm';mp[s+'lowarm']=sd+'ForeArm'
    for seg,b_,ks,fr in(('uparm','Arm',range(5),lambda k:k/4),('lowarm','ForeArm',range(1,5),lambda k:k/5),('upleg','UpLeg',range(1,5),lambda k:k/4)):
        for k in ks:
            n=f'{sd}{b_}Twist{k}'; 
            if fr(k)>=1: mp[f'{s}{seg}_twist{k}_proc']=sd+b_;continue
            add(n,sd+b_,pos[bones.index(sd+b_)]);mp[f'{s}{seg}_twist{k}_proc']=n;tw.append([bones.index(n),bones.index(sd+b_),fr(k)])
    for k in range(1,5): mp[f'{s}lowleg_twist{k}_proc']=sd+'Leg'
w=np.zeros((len(used),len(bones)))
for k,n in enumerate(names):
    c=W[used,k]
    if c.any(): w[:,bones.index(mp[n] if n in mp else mp[n.replace('_null','3')])]+=c
top=np.argsort(-w,1)[:,:4];tv=np.take_along_axis(w,top,1);print('weight kept',(tv.sum(1)/w.sum(1)).min());tv/=tv.sum(1,keepdims=True)
# eyes: a ball fitted to each, and how each shape moves it
def ball(A):
    c=[];
    for a,b_ in((21451,22221),(23021,23791)): q=A[a:b_];mid=(q.min(0)+q.max(0))/2;c.append([*mid,(q[:,0].max()-q[:,0].min())/2])
    return np.array(c)
e0=ball(V);eID=np.stack([ball(V+d)-e0 for d in p['ID']])
print('eyes',e0)
hdr={'n':len(used),'drawn':len(gu),'tris':len(tri),'groups':[[int((out<k).sum()*3),int((out==k).sum()*3)] for k in range(6)],'bones':bones,'parent':par,'joints':np.round(np.array(pos),4).tolist(),'twist':tw,'eyes':e0.round(4).tolist()}
ch=[];
def put(name,a):
    a=np.ascontiguousarray(a);ch.append((name,a));hdr.setdefault('chunks',[]).append([name,str(a.dtype),list(a.shape)])
put('pos',P.astype('<f4'));put('of',gu[:,0].astype('<u2'));put('uv',gu[:,1:3].astype('<u2'));put('idx',idx.astype('<u2') if len(gu)<65536 else idx.astype('<u4'))
put('si',top.astype('u1'));put('sw',np.round(tv*255).astype('u1'))
def shapes(name,A,fine):
    A=A[:,used];mx=np.abs(A).reshape(len(A),-1).max(1);hdr[name+'Max']=mx.round(6).tolist()
    q=A/mx[:,None,None]
    put(name+'F',np.round(q[:fine]*32767).astype('<i2'))
    if len(A)>fine: put(name+'C',np.round(q[fine:]*127).astype('i1'))
NID=64
shapes('id',p['ID'][:NID],14);put('idEye',eID[:NID].astype('<f4'));
# body shapes only where they move something
B=p['BS'][:,used];on=np.where(np.abs(B).max((0,2))>1e-3)[0];put('bsOn',on.astype('<u2'));mx=np.abs(B).reshape(len(B),-1).max(1);hdr['bsMax']=mx.round(6).tolist();q=B[:,on]/mx[:,None,None]
put('bsF',np.round(q[:6]*32767).astype('<i2'));put('bsC',np.round(q[6:]*127).astype('i1'))
q=np.load('ao.npz');put('ao',np.round(q['ao'][used]*255).astype('u1'));put('thick',np.round(np.clip(q['th'][used],0,40)/40*255).astype('u1'))
put('mask',np.load('mask.npy').astype('u1'))
# expressions, each only the points it moves
E=p['EX'][:,used];hdr['ex']=[];ii=[];dd=[]
for k,n in enumerate(p['exn']):
    if n.startswith('PupilDilate'): continue
    m=np.abs(E[k]).max(1);o_=np.where(m>.002)[0];mm=m.max();hdr['ex'].append([str(n),len(o_),round(float(mm),6)]);ii.append(o_);dd.append(E[k][o_]/mm)
put('exI',np.concatenate(ii).astype('<u2'));put('exD',np.round(np.concatenate(dd)*32767).astype('<i2'))
# the lashes' cards, as guides: base and how shapes and blinks carry them
a,b_=25351,26719;put('lash',V[a:b_].astype('<f4'));put('lashID',np.round(p['ID'][:NID,a:b_]/1.5*32767).clip(-32767,32767).astype('<i2'))
lk=[k for k,n in enumerate(p['exn']) if n.startswith(('eye','cheekS','cheekR','brow'))];hdr['lashEx']=[str(p['exn'][k]) for k in lk];put('lashE',np.round(p['EX'][lk][:,a:b_]/2*32767).astype('<i2'))
hdr['controls']=json.load(open('controls.json'))
h=json.dumps(hdr,separators=(',',':')).encode();h+=b' '*(-len(h)%4)
raw=b'RPH1'+np.uint32(len(h)).tobytes()+h
for n,a_ in ch: d=a_.tobytes();raw+=d+b'\0'*(-len(d)%4);print(n,a_.shape,len(d)//1024,'KB')
gz=gzip.compress(raw,9,mtime=0);open(sys.argv[1] if len(sys.argv)>1 else 'person.bin.gz','wb').write(gz);print('total',len(raw)//1024,len(gz)//1024)
