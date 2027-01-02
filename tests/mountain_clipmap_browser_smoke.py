"""Actual ordinary World editor: camera-centred terrain reuse, disposal and save/open."""
import os,base64,hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv('MOUNTAIN_CLIPMAP_OUT','/tmp/mountain-clipmap-editor'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':760});errs=[]
 page.on('pageerror',lambda e:errs.append(str(e)));page.on('console',lambda m:errs.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text) else None);page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')+'/?window=mountain-clipmap-smoke',wait_until='domcontentloaded');page.wait_for_function("typeof World !== 'undefined' && !!World.heights.mountains && typeof MountainGrid !== 'undefined'")
 samples=[[0.,0.,-1.0493610647288265],[100.,-500.,14.852802102620997],[1300.,-2100.,168.57776271628114],[4645.877,-3409.696,578.0944412767425],[8000.,-7000.,1212.8503486621598],[-2200.,-4000.,475.89484444132535]]
 # These are direct native terrain.parts + the shared fine rock relief,
 # before hydraulic erosion. The analytic browser field must agree.
 heights=page.evaluate("pts=>pts.map(([x,z])=>World.heights.mountains(x,z,{peaks:900,road:7}))",samples)
 assert max(abs(h-s[2]) for h,s in zip(heights,samples))<1e-8
 page.evaluate("""()=>{S.layers=[];S.assets={};S.w=320;S.h=180;S.dur=6;time=0;const L=addWorld('studio');L.out=6;Object.assign(L.p,{ground:'mountains',peaks:900,snow:88,trees:0,road:7,groundColor:'#4d6a2c',sky:'day',sunEl:32,sunAz:-65,sunPower:100,clouds:0,haze:0,fog:0,eye:1.7,filmResponse:'agx',render:'preview',bloom:0,grain:0,fringe:0,ao:0,objects:[],shots:[]});const x=4645.877,z=-3409.696,y=World.heights.mountains(x,z,L.p)+15;
   L.p.objects=[{id:'camera',type:'camera',name:'Ridge camera',at:[x,y,z],lens:12/Math.tan(58*Math.PI/360),lookAt:'aim'},{id:'aim',type:'group',name:'Ridge aim',hidden:true,at:[x+33,y+25,z-2]}];L.p.shots=[{t:0,cam:'camera'}];refresh();}""")
 def snap(name):
  v=page.evaluate("""()=>{const L=S.layers[0],o=state(L,0),{B,cam}=World.stage(L,o,0);const m=B.mountainLand,r=B.mountainRoad;if(!window.oldMount){window.oldMount=m;window.oldRoad=r;window.disposedMount=0;m.geometry.addEventListener('dispose',()=>window.disposedMount++)};const f=document.createElement('canvas');f.width=S.w;f.height=S.h;renderScene(f.getContext('2d'),0,1);return {uuid:m.geometry.uuid,road:r?.uuid,meadow:B.mountainMeadow?.uuid,centre:m.userData.mountainClipmap.centre,vertices:m.geometry.attributes.position.count,reused:m.userData.mountainClipmap.reused,cam:cam.position.toArray(),dispose:window.disposedMount,png:f.toDataURL('image/png')};}""")
  (out/(name+'.png')).write_bytes(base64.b64decode(v.pop('png').split(',')[1]));return v
 a=snap('first');same=snap('same');assert a['uuid']==same['uuid'] and same['dispose']==0 and a['vertices']==103499
 page.evaluate("""()=>{const L=S.layers[0];L.p.objects[0].at[0]+=35;L.p.objects[1].at[0]+=35;World.version++;refresh()}""")
 c=snap('moved');assert c['uuid']!=a['uuid'] and c['road']==a['road'] and c['centre']!=a['centre'] and c['dispose']==1 and c['reused']>10000
 assert hashlib.sha256((out/'first.png').read_bytes()).digest()!=hashlib.sha256((out/'moved.png').read_bytes()).digest()
 page.evaluate("""()=>{S.layers[0].p.groundColor='#67834a';World.version++;refresh()}""")
 e=snap('color');assert e['centre']==c['centre'] and e['road']==c['road'] and e['meadow']==c['meadow'] and e['reused']>70000
 page.evaluate("""async()=>{const saved=await serialize();loadText(saved,'Mountain clipmap.rip')}""")
 d=snap('reopened');assert d['centre']==c['centre'];assert not errs,errs
 print('PASS ordinary editor camera clipmap reuse/rebuild, stable road, save/open',a,c,flush=True);b.close()
