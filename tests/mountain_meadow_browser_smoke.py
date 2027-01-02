"""Real ordinary editor meadow off the road, world-anchored tile lifetime and camera movement."""
import os,base64,hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv('MOUNTAIN_MEADOW_OUT','/tmp/mountain-meadow-editor'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':760});errs=[]
 page.on('pageerror',lambda e:errs.append(str(e)));page.on('console',lambda m:errs.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text) else None);page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')+'/?window=mountain-meadow-smoke',wait_until='domcontentloaded');page.wait_for_function("typeof World !== 'undefined' && !!World.heights.mountains")
 page.evaluate("""()=>{S.layers=[];S.assets={};S.w=320;S.h=180;S.dur=6;time=0;const L=addWorld('studio');L.out=6;Object.assign(L.p,{ground:'mountains',peaks:900,snow:88,trees:0,road:7,groundColor:'#4d6a2c',sky:'day',sunEl:32,sunAz:-65,sunPower:100,clouds:0,haze:0,fog:0,eye:1.7,filmResponse:'agx',render:'preview',bloom:0,grain:0,fringe:0,ao:0,wind:0,objects:[],shots:[]});const x=1300,z=-2100,y=World.heights.mountains(x,z,L.p)+2.8;
 L.p.objects=[{id:'camera',type:'camera',name:'Meadow camera',at:[x,y,z],lens:12/Math.tan(58*Math.PI/360),lookAt:'aim'},{id:'aim',type:'group',name:'Meadow aim',hidden:true,at:[x+25,y+2,z-16]}];L.p.shots=[{t:0,cam:'camera'}];refresh();}""")
 def snap(name):
  v=page.evaluate("""()=>{const L=S.layers[0],o=state(L,0),{B,cam}=World.stage(L,o,0);const G=B.mountainMeadow,tiles=G.children.filter(m=>m.userData.meadowTile),details=tiles.map(m=>{const t=m.userData.meadowTile;return {key:`${t.tx},${t.tz},${t.lod}`,uuid:m.uuid,count:m.count,allocated:m.instanceMatrix.array.length,culled:m.frustumCulled,bounds:!!m.boundingSphere}});
  if(!window.firstTiles){window.firstTiles=tiles;window.tileDisposals=0;for(const q of tiles)q.addEventListener('dispose',()=>window.tileDisposals++)};const f=document.createElement('canvas');f.width=S.w;f.height=S.h;renderScene(f.getContext('2d'),0,1);return {group:G.uuid,details,total:G.userData.meadowClumps,tileCount:G.userData.meadowTileCount,disposed:window.tileDisposals,png:f.toDataURL('image/png')};}""")
  (out/(name+'.png')).write_bytes(base64.b64decode(v.pop('png').split(',')[1]));return v
 a=snap('first');s=snap('same');assert a['total']>1000 and a['total']<80000 and a['details']==s['details'];assert all(t['allocated']==t['count']*16 and t['culled'] and t['bounds'] for t in a['details']);assert a['tileCount']<500
 page.evaluate("""()=>{const L=S.layers[0];L.p.objects[0].at[0]+=24;L.p.objects[1].at[0]+=24;World.version++;refresh()}""")
 c=snap('moved');first={t['key']:t['uuid'] for t in a['details']};overlap=[t for t in c['details'] if t['key'] in first];assert len(overlap)>5 and all(first[t['key']]==t['uuid'] for t in overlap) and c['disposed']>0 and c['group']==a['group']
 assert hashlib.sha256((out/'first.png').read_bytes()).digest()!=hashlib.sha256((out/'moved.png').read_bytes()).digest();assert (out/'first.png').read_bytes()==(out/'same.png').read_bytes()
 # Every still-active instanced transform/color buffer is released when
 # an ordinary ground change removes the world-generated meadow.
 released=page.evaluate("""()=>{const L=S.layers[0],{B}=World.stage(L,state(L,0),0);const active=B.mountainMeadow.children.filter(m=>m.userData.meadowTile);let disposed=0;for(const m of active)m.addEventListener('dispose',()=>disposed++);L.p.ground='floor';World.version++;const after=World.stage(L,state(L,0),0);return {disposed,count:active.length,gone:after.B.mountainMeadow===null};}""")
 assert released['gone'] and released['disposed']==released['count']>0,released;assert not errs,errs
 print('PASS ordinary offroad meadow',a['total'],len(a['details']),c['total'],len(overlap),'retained',c['disposed'],'disposed',released,'all ground-switch buffers released',flush=True);b.close()
