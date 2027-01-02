"""Real editor surface image, normal import, render, GLB, all-page removal/undo."""
import os,base64,json,struct,io
from pathlib import Path
from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright
out=Path(os.getenv('LAND_SURFACE_OUT','/tmp/riptide-land-surface'));out.mkdir(parents=True,exist_ok=True)
photo=os.getenv('LAND_SURFACE_PHOTO')
if photo:
 src=Path(photo).read_bytes();mime='image/jpeg';name='USGS survey photograph.jpg';height='data:image/png;base64,'+base64.b64encode(Path(os.environ['LAND_SURFACE_HEIGHT']).read_bytes()).decode()
else:
 arr=np.zeros((128,128,3),np.uint8);arr[:64,:64]=[220,40,35];arr[:64,64:]=[35,210,45];arr[64:,:64]=[30,55,225];arr[64:,64:]=[225,190,40];buf=io.BytesIO();Image.fromarray(arr).save(buf,format='PNG');src=buf.getvalue();mime='image/png';name='Four colors.png';height=None
url='data:'+mime+';base64,'+base64.b64encode(src).decode()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':760});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text[:800]) if m.type=='error' and 'Shader Error' in m.text else None);page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')+'/?window=land-surface',wait_until='domcontentloaded',timeout=120000);page.wait_for_function("typeof Land!=='undefined'&&Land&&typeof Native!=='undefined'")
 v=page.evaluate("""async ({url,mime,name,height})=>{S.layers=[];S.assets={};resizeComp(height?640:320,height?360:180);S.dur=4;time=0;
   const [id]=await addAssets([new File([await(await fetch(url)).blob()],name,{type:mime})]);if(height)S.assets[id].credit='Data available from U.S. Geological Survey, National Map USGSImageryOnly; orthorectified aerial photograph, aligned to 3DEP DEM';
   const L=addWorld('studio');L.out=4;L.name=height?'Rainier survey':'Surface image';Object.assign(L.p,{ground:'land',sky:'day',clouds:height?35:0,wind:0,render:'preview',groundColor:'#626955',sunEl:height?52:65,sunAz:height?156:90,exposure:0,bloom:0,grain:0,fringe:0,dof:0,aperture:0,filmResponse:'agx',objects:[],shots:[]});
   await LIVE.ops.shape_land({layer:L.id,...(height?{height_map:height}:{start:'flat',across:40}),surface_asset:id});const d=Land.data(L);
   const cameraAt=height?[-840,Land.at(d,-840,3000)+550,3000]:[0,30,0.001],aimAt=height?[240,Land.at(d,240,-1000)+25,-1000]:[0,0,0];
   L.p.objects=[{id:'camera',type:'camera',name:'Survey camera',at:cameraAt,lens:height?37:32,lookAt:'aim'},{id:'aim',type:'group',name:'Aim',hidden:true,at:aimAt}];L.p.shots=[{t:0,cam:'camera'}];refresh();
   const draw=()=>{const cv=document.createElement('canvas');cv.width=S.w;cv.height=S.h;renderScene(cv.getContext('2d'),0,1);return cv.toDataURL('image/png')};
   let B=World.stage(L,state(L,0),0).B;await B.shapedLand._surfaceReady;const preview=draw();const tex=B.shapedLand.children[0].material.map;
   const exportGlb=await LIVE.ops.export_scene({id:L.id,time:0});const job=await Native.describe(L,state(L,0),0,S.w,S.h,'draft');const owner=S;S={...S,dur:12};const inScope=Native.describe(L,state(L,0),0,S.w,S.h,'draft');S=owner;const captured=(await inScope).worldDuration===12;
   const saved=await serialize();loadText(saved,'Rainier survey.rip');const W=S.layers.find(x=>x.type==='world');const opened=Land.data(W);const sameSrc=S.assets[id].src===url&&opened.surface===id;const openedJob=await Native.describe(W,state(W,0),0,S.w,S.h,'draft');
   const reopened=draw();const firstMap=World.stage(W,state(W,0),0).B.shapedLand.children[0].material.map;const first=Pages.current().id,second=Pages.add({name:'Second view'}).id,L2=addWorld('studio');L2.out=4;await LIVE.ops.shape_land({layer:L2.id,start:'flat',across:40,surface_asset:id});const secondLand=World.stage(L2,state(L2,0),0).B.shapedLand;await secondLand._surfaceReady;const secondMap=secondLand.children[0].material.map,sharedSource=secondMap.source===firstMap.source;window.__removedMaps=0;secondMap.addEventListener('dispose',()=>window.__removedMaps++);
   Pages.open(first);const actual=S.layers.find(x=>x.type==='world');let T=World.stage(actual,state(actual,0),0).B;await T.shapedLand._surfaceReady;const map=T.shapedLand.children[0].material.map;let disposed=0;map.addEventListener('dispose',()=>disposed++);
   await LIVE.ops.shape_land({layer:actual.id,surface_asset:''});World.stage(actual,state(actual,0),0);const cleared=Land.data(actual).surface===''&&disposed>0&&S.assets[id].src===url;
   await LIVE.ops.shape_land({layer:actual.id,surface_asset:id});refresh();const firstAgain=World.stage(actual,state(actual,0),0).B.shapedLand.children[0].material.map;firstAgain.addEventListener('dispose',()=>window.__removedMaps++);window.__surfaceScan=()=>Pages.list().map(p=>({id:p.id,surfaces:(p.data||S).layers.filter(x=>x.type==='world').map(x=>x.p.land?.surface||'')}));
   return {id,first,second,preview,reopened,saved,job,openedJob,exportGlb:exportGlb.glb,sameSrc,cleared,sharedSource,captured,used:!!document.querySelector('[data-asset="'+id+'"] .used')};
 }""",{'url':url,'mime':mime,'name':name,'height':height})
 for k in ['job','openedJob']:
  job=v.pop(k);glb=base64.b64decode(job.pop('glb'));(out/f'{k}.glb').write_bytes(glb);(out/f'{k}.json').write_text(json.dumps(job))
  j=json.loads(glb[20:20+struct.unpack_from('<I',glb,12)[0]]);node=next(x for x in j['nodes'] if x.get('name')=='Land');mat=j['materials'][j['meshes'][node['mesh']]['primitives'][0]['material']];assert 'baseColorTexture' in mat['pbrMetallicRoughness']
 for k in ['preview','reopened']:(out/f'{k}.png').write_bytes(base64.b64decode(v.pop(k).split(',')[1]))
 glb=base64.b64decode(v.pop('exportGlb'));(out/'export.glb').write_bytes(glb);j=json.loads(glb[20:20+struct.unpack_from('<I',glb,12)[0]]);assert j.get('images')
 (out/'Rainier survey.rip').write_text(v.pop('saved'))
 if not photo:
  im=np.array(Image.open(out/'preview.png').convert('RGB'));h,w=im.shape[:2];qa,qb,qc,qd=[im[y,x].astype(int) for y,x in [(h//4,w//4),(h//4,3*w//4),(3*h//4,w//4),(3*h//4,3*w//4)]]
  assert qa[0]>qa[1]+20 and qb[1]>qb[0]+20 and qc[2]>qc[0]+20 and min(qd[:2])>qd[2]+20,(qa,qb,qc,qd)
 assert v['sameSrc'] and v['cleared'] and v['sharedSource'] and v['captured'] and v['used'],v
 before=page.evaluate('__surfaceScan()');assert sum(v['id'] in d['surfaces'] for d in before)==2,before
 page.locator(f"[data-rm='{v['id']}']").dispatch_event('click');dialog=page.locator('.modal-wrap:not(.out)');dialog.wait_for();assert '2 other layers' in dialog.inner_text()
 dialog.get_by_role('button',name='Cancel',exact=True).dispatch_event('click');assert page.evaluate('__surfaceScan()')==before
 page.locator(f"[data-rm='{v['id']}']").dispatch_event('click');dialog.wait_for();dialog.get_by_role('button',name='Remove',exact=True).dispatch_event('click');page.wait_for_function('id=>!S.assets[id]',arg=v['id'])
 assert page.evaluate('__removedMaps')>=2
 after=page.evaluate('__surfaceScan()');assert all(not any(d['surfaces']) for d in after) and sum(len(d['surfaces']) for d in after)==2,after
 page.locator('#undo').dispatch_event('click');assert page.evaluate('__surfaceScan()')==before
 assert not errors,errors
 print('PASS exact image source, actual preview+native glTF export, reopening, sampler release, all-page texture removal/Undo',v,flush=True);b.close()
