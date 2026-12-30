"""Named sliders for the face and body: each one a direction through the scans' own shape space that changes one
measurement and leaves the others as near as it can to where they were."""
import numpy as np, json
p=np.load('person1.npz');V=p['V'];N=64;ID=p['ID'][:N].astype(float)
L=[1225,1888,1052,367,1719,1722,2199,1447,966,3661,4390,3927,3924,2608,3272,4088,3443,268,493,1914,2044,1401,3615,4240,4114,2734,2509,978,4527,4942,4857,1140,2075,1147,4269,3360,1507,1542,1537,1528,1518,1511,3742,3751,3756,3721,3725,3732,5708,5695,2081,0,4275,6200,6213,6346,6461,5518,5957,5841,5702,5711,5533,6216,6207,6470,5517,5966]
print(V[L].round(1).tolist())
x,y,z=0,1,2
def lm(k): return V[L[k]],ID[:,L[k]]
def pt(P):  # nearest skin point to P
    s=np.arange(9409);k=s[np.argmin(((V[s]-P)**2).sum(1))];return V[k],ID[:,k]
def d(a,b,ax): return a[1][:,ax]-b[1][:,ax]
def dist(a,b): n=(a[0]-b[0])/np.linalg.norm(a[0]-b[0]);return (a[1]-b[1])@n
c=lambda *k:(np.mean([V[L[j]] for j in k],0),np.mean([ID[:,L[j]] for j in k],0))
eyeL,eyeR=c(42,45),c(36,39)
M={}
# (68-point order: 0-16 jaw from their right ear to left, 17-26 brows, 27-35 nose, 36-47 eyes, 48-67 mouth)
M['eyeSize']=(dist(lm(43),lm(47))+dist(lm(44),lm(46))+dist(lm(37),lm(41))+dist(lm(38),lm(40)))/4+.25*(dist(lm(42),lm(45))+dist(lm(36),lm(39)))/2
M['eyeSpacing']=dist(lm(42),lm(39))
M['eyeTilt']=(d(lm(45),lm(42),y)+d(lm(36),lm(39),y))/2
M['eyeDepth']=-(d(eyeL,lm(27),z)+d(eyeR,lm(27),z))/2
M['browHeight']=(d(c(23,24,25),eyeL,y)+d(c(18,19,20),eyeR,y))/2
M['browRidge']=(d(c(22,23,24),eyeL,z)+d(c(19,20,21),eyeR,z))/2
M['noseWidth']=dist(lm(35),lm(31))
M['noseLength']=-d(lm(33),lm(27),y)
M['noseSize']=d(lm(30),c(31,35),z)
M['noseTip']=d(lm(30),lm(33),y)
M['noseBridge']=d(c(28,29),c(39,42),z)
M['mouthWidth']=dist(lm(54),lm(48))
M['upperLip']=-(d(lm(62),lm(51),y))+.5*d(lm(51),lm(33),z)
M['lowerLip']=-(d(lm(57),lm(66),y))+.5*d(lm(57),lm(8),z)
M['mouthHeight']=d(c(48,54),lm(33),y)
M['jawWidth']=dist(lm(12),lm(4))
M['chinLength']=-d(lm(8),lm(57),y)
M['chinForward']=d(lm(8),c(4,12),z)
M['chinWidth']=dist(lm(10),lm(6))
M['cheekbones']=dist(pt([6.3,158.5,8.5]),pt([-6.3,158.5,8.5]))
M['cheekFullness']=d(pt([4.6,155,10]),c(4,12),z)+.5*dist(pt([5.2,154.5,8.5]),pt([-5.2,154.5,8.5]))
M['faceLength']=d(pt([0,168,11.5]),lm(8),y)
M['forehead']=d(pt([0,168.5,11.5]),lm(27),z)
ear=[v for v in range(9409) if abs(V[v,0])>8.0 and 153<V[v,1]<164];eL=[v for v in ear if V[v,0]>0]
M['earSize']=ID[:,max(eL,key=lambda v:V[v,1]),y]-ID[:,min(eL,key=lambda v:V[v,1]),y]
eo=max(eL,key=lambda v:V[v,0]);M['earOut']=ID[:,eo,x]-ID[:,int(np.argmin(((V[:9409]-[7.4,158,1.5])**2).sum(1))),x]
G=np.stack(list(M.values()));sd=np.linalg.norm(G,axis=1);Gn=G/sd[:,None]
D=Gn.T@np.linalg.inv(Gn@Gn.T+.06*np.eye(len(G)))   # 64 x measures: one unit of each measure's own spread
print({k:(round(s,2),round(float(np.linalg.norm(D[:,j])),2),round(float(Gn[j]@D[:,j]),2)) for j,(k,s) in enumerate(zip(M,sd))})
out={'face':{k:np.round(D[:,j],3).tolist() for j,k in enumerate(M)}}
# the body: girths measured as slices of the skin
B=p['BS'][:20].astype(float);nI=int(p['nI']);skin=np.unique(p['tri'][p['mat']==20])
def ring(yc,h,xr=(-22,22),axis=None):
    k=skin[(np.abs(V[skin,1]-yc)<h)&(V[skin,0]>xr[0])&(V[skin,0]<xr[1])];c=V[k].mean(0);n=(V[k]-c)*[1,0,1];n/=np.linalg.norm(n,axis=1)[:,None]+1e-9
    return (B[:,k]*n).sum(2).mean(1)*2*np.pi
def front(yc,h,zmin): k=skin[(np.abs(V[skin,1]-yc)<h)&(V[skin,2]>zmin)&(np.abs(V[skin,0])<16)];return B[:,k,2].mean(1)
def back(yc,h,zmax): k=skin[(np.abs(V[skin,1]-yc)<h)&(V[skin,2]<zmax)&(np.abs(V[skin,0])<14)];return -B[:,k,2].mean(1)
def side(yc,h,xmin,xmax): k=skin[(np.abs(V[skin,1]-yc)<h)&(V[skin,0]>xmin)&(V[skin,0]<xmax)];return B[:,k,0].mean(1)
Mb={'waist':ring(107,2.5),'hips':side(90,4,12,30),'chest':front(127,4,6),'belly':front(103,5,7),'seat':back(88,4,-9),'shoulders':side(138,5,15,26),'back':back(128,5,-8),
 'thighs':ring(75,3,(0,25)),'calves':ring(36,3,(5,25)),'arms':ring(130,2.5,(22,40))}
G=np.stack(list(Mb.values()));sd=np.linalg.norm(G,axis=1);Gn=G/sd[:,None];D=Gn.T@np.linalg.inv(Gn@Gn.T+.05*np.eye(len(G)))
print({k:(round(s,2),round(float(np.linalg.norm(D[:,j])),2),round(float(Gn[j]@D[:,j]),2)) for j,(k,s) in enumerate(zip(Mb,sd))})
out['body']={k:np.round(D[:,j],3).tolist() for j,k in enumerate(Mb)}
json.dump(out,open('controls.json','w'))
