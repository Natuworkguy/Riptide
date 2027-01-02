"""Native camera movement should not reimport unchanged landscape geometry."""
import os,json,base64,hashlib,struct
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv('CAMERA_TRANSPORT_OUT','/tmp/riptide-camera-transport'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1000,'height':700});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'/?window=camera-transport',wait_until='domcontentloaded');page.wait_for_function("typeof Land!=='undefined'&&Land&&typeof Native!=='undefined'")
 v=page.evaluate("""async()=>{S.layers=[];S.assets={};resizeComp(320,180);S.dur=4;time=0;const L=addWorld('studio');L.out=4;Object.assign(L.p,{ground:'land',sky:'day',clouds:0,render:'preview',dof:0,objects:[],shots:[]});
   await LIVE.ops.shape_land({layer:L.id,start:'hills',across:80});const c=Land.data(L),y=Land.at(c,0,0)+20;
   L.p.objects=[{id:'camera',type:'camera',name:'Traveling camera',at:[0,y,25],keys:{at:[{t:0,v:[0,y,25],ease:'linear'},{t:3,v:[10,y+3,20],ease:'linear'}]},lens:35,lookAt:'aim'},{id:'aim',type:'group',name:'Aim',hidden:true,at:[0,y-20,0]}];L.p.shots=[{t:0,cam:'camera'}];refresh();
   const jobs=[];for(const t of [0,1.5,3])jobs.push(await Native.describe(L,state(L,t),t,320,180,'draft'));
   const bin0=await Native.describe(L,state(L,0),0,320,180,'draft',true),bin1=await Native.describe(L,state(L,1.5),1.5,320,180,'draft',true);const cached=bin0.glb===bin1.glb;
   // An actual brush dab and rebuilt terrain changes the immutable payload.
   await LIVE.ops.shape_land({layer:L.id,strokes:[{tool:'raise',at:[0,0],size:12,strength:100,repeat:2}]});const edited=await Native.describe(L,state(L,0),0,320,180,'draft',true);const invalidated=edited.glb!==bin0.glb;
   // Dynamic water samplers must not use the static transport cache.
   await LIVE.ops.shape_land({layer:L.id,water_level:1});const water0=await Native.describe(L,state(L,0),0,320,180,'draft',true),water1=await Native.describe(L,state(L,1.5),1.5,320,180,'draft',true),waterFresh=water0.glb!==water1.glb;await LIVE.ops.shape_land({layer:L.id,water_level:'none'});
   L.p.objects.push({id:'actor',type:'box',name:'Moving prop',at:[0,y-5,0],size:[2,2,2],keys:{at:[{t:0,v:[0,y-5,0],ease:'linear'},{t:3,v:[5,y-5,0],ease:'linear'}]}});refresh();
   const dynamic=[];for(const t of [0,3])dynamic.push(await Native.describe(L,state(L,t),t,320,180,'draft'));
   L.p.objects=L.p.objects.filter(x=>x.id!=='actor');L.p.objects[0].children=[{id:'rigbox',type:'box',name:'Camera attached object',at:[0,0,-4],size:[1,1,1]}];refresh();
   const attached=await Native.describe(L,state(L,0),0,320,180,'draft');return {jobs,dynamic,attached,cached,invalidated,waterFresh};}""")
 assert v['cached'] and v['invalidated'] and v['waterFresh'],{k:v[k] for k in ['cached','invalidated','waterFresh']}
 print('actual binary cache reused, edit invalidated, animated water fresh',flush=True)
 dynamic=[hashlib.sha256(base64.b64decode(j['glb'])).hexdigest() for j in v['dynamic']];assert len(set(dynamic))==2
 a=base64.b64decode(v['attached']['glb']);aj=json.loads(a[20:20+struct.unpack_from('<I',a,12)[0]]);assert any(n.get('extras',{}).get('partId')=='rigbox' for n in aj['nodes']),aj['nodes']
 v=v['jobs'];positions=[];sha=[];jsons=[]
 for i,job in enumerate(v):
  glb=base64.b64decode(job.pop('glb'));(out/f'{i}.glb').write_bytes(glb);(out/f'{i}.json').write_text(json.dumps(job));positions.append(job['camera']['pos']);sha.append(hashlib.sha256(glb).hexdigest());j=json.loads(glb[20:20+struct.unpack_from('<I',glb,12)[0]]);jsons.append([(n.get('name'),n.get('extras'),n.get('translation')) for n in j['nodes']])
 result={'positions':positions,'sha':sha,'nodes':jsons};print(json.dumps(result),flush=True);assert len({tuple(p) for p in positions})==3 and not errors,errors
 if os.getenv('BASELINE')!='1':assert len(set(sha))==1,result
 b.close()
