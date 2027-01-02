"""Actual ordinary sculpted terrain + paint + water through Native.describe.
Run with RIPTIDE_URL against a real local Riptide server; original fixture only.
"""
import os,json,base64,struct
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv('SHAPED_LAND_OUT','/tmp/riptide-shaped-land'));out.mkdir(parents=True,exist_ok=True);expect=os.getenv('EXPECT_SHAPED','1')=='1'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':760});errs=[]
 page.on('pageerror',lambda e:errs.append(str(e)));page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')+'/?window=shaped-native-smoke',wait_until='domcontentloaded');page.wait_for_function("typeof Land!=='undefined'&&Land&&typeof Native!=='undefined'")
 page.evaluate("""()=>{S.layers=[];S.assets={};S.w=320;S.h=180;S.dur=4;time=0;const L=addWorld('studio');L.out=4;Object.assign(L.p,{ground:'land',groundColor:'#587448',water:'#345c6a',eye:1.7,sky:'day',sunEl:28,sunAz:40,sunPower:100,clouds:0,haze:0,fog:0,filmResponse:'agx',render:'preview',bloom:0,grain:0,fringe:0,ao:0,objects:[],shots:[]});const c=Land.data(L);c.size=30;c.water=1.5;
 for(let j=0;j<129;j++)for(let i=0;i<129;i++){const id=j*129+i,x=(i/128-.5)*30,z=(j/128-.5)*30;c.H[id]=Math.round((.35+5.5*Math.exp(-(x*x+(z+4)**2)/42)+2*Math.exp(-((x-9)**2+(z-7)**2)/25))/.05)*.05;if(x>1&&z<2){c.K[id]=2;c.A[id]=210;}if(x<-4&&z<0)c.G.rocks[id]=255;}
 Land.save(L,c);L.p.objects=[{id:'camera',type:'camera',name:'Terrain camera',at:[0,8,16],lens:12/Math.tan(55*Math.PI/360),lookAt:'aim'},{id:'aim',type:'group',name:'Terrain aim',hidden:true,at:[0,2,-3]}];L.p.shots=[{t:0,cam:'camera'}];refresh();}""")
 v=page.evaluate("""async()=>{const L=S.layers[0],o=state(L,0),{B}=World.stage(L,o,0),land=B.shapedLand,probe=Land.at(Land.data(L),0,-4);const f=document.createElement('canvas');f.width=S.w;f.height=S.h;renderScene(f.getContext('2d'),0,1);const j=await Native.describe(L,o,0,320,180,'draft');return {job:j,probe,uuid:land.children[0].geometry.uuid,vertices:land.children[0].geometry.attributes.position.count,preview:f.toDataURL('image/png')};}""")
 job=v['job'];(out/'preview.png').write_bytes(base64.b64decode(v['preview'].split(',')[1]));print('actual descriptor world',job['world']['ground'],'GLB bytes',len(job.get('glb','')),'terrain height',v['probe'],flush=True)
 if not expect:
  assert job['world']['ground']=='land' and not job['world'].get('shapedLand');b.close();raise SystemExit
 assert not errs,errs;assert job['world']['ground']=='none' and job['world']['shapedLand'] and v['vertices']==129*129
 glb=base64.b64decode(job.pop('glb'));assert glb[:4]==b'glTF';n,t=struct.unpack_from('<II',glb,12);gltf=json.loads(glb[20:20+n]);names=[x.get('name','') for x in gltf.get('nodes',[])];assert 'Land' in names and 'Ground beyond' in names and 'Water' in names,names
 (out/'terrain.glb').write_bytes(glb);(out/'native.json').write_text(json.dumps(job));(out/'manifest.json').write_text(json.dumps({'height':v['probe'],'nodes':names,'vertices':v['vertices']}));
 # Same layer ID/version/size, different actual stored source: must not
 # reuse decoded height arrays or an old built terrain mesh.
 q=page.evaluate("""()=>{const L=S.layers[0],first=Land.data(L),before=first.H[0],d=L.p.land,raw=atob(d.h),u=Uint8Array.from(raw,c=>c.charCodeAt(0)),h=new Int16Array(u.buffer);h.fill(80);let encoded='';for(let i=0;i<u.length;i+=4096)encoded+=String.fromCharCode.apply(null,u.subarray(i,i+4096));L.p.land={...d,h:btoa(encoded)};const c=Land.data(L),{B}=World.stage(L,state(L,0),0);return {before,after:c.H[0],uuid:B.shapedLand.children[0].geometry.uuid};}""")
 assert q['before']!=q['after'] and q['after']==4 and q['uuid']!=v['uuid'],q
 print('PASS real shaped terrain height/paint/water GLB and same-ID source replacement',names,flush=True);b.close()
