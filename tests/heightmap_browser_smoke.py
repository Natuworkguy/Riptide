"""Real editor 16-bit terrain import, large elevations, roundtrip and native GLB."""
import os,base64,json,struct
from pathlib import Path
import numpy as np
from PIL import Image,PngImagePlugin
from playwright.sync_api import sync_playwright
out=Path(os.getenv('HEIGHTMAP_OUT','/tmp/riptide-heightmap'));out.mkdir(parents=True,exist_ok=True)
y,x=np.indices((129,129));original=(10000+x*17+y*31).astype(np.uint16);meta=PngImagePlugin.PngInfo();meta.add_text('Comment','Heights from 2000.00 m (black) to 2150.00 m (white), 1600 m across');Image.fromarray(original).save(out/'high16.png',pnginfo=meta)
expected=np.round((2000+150*original.astype(float)/65535)/.05)*.05;url='data:image/png;base64,'+base64.b64encode((out/'high16.png').read_bytes()).decode()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':760});errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')+'/?window=heightmap-smoke',wait_until='domcontentloaded');page.wait_for_function("typeof Land!=='undefined'&&Land&&typeof HeightMap16!=='undefined'&&typeof Native!=='undefined'")
 v=page.evaluate("""async url=>{S.layers=[];S.assets={};S.w=320;S.h=180;S.dur=4;time=0;const L=addWorld('studio');L.out=4;L.p.ground='land';L.p.sky='day';L.p.clouds=0;L.p.render='preview';L.p.groundColor='#587448';L.p.objects=[];L.p.shots=[];
   const im=new Image();im.src=url;await im.decode();Land.fromPicture(L,im,60,0);const compact=!L.p.land.hBits&&atob(L.p.land.h).length===129*129*2;const small=Array.from(Land.data(L).H);const lowSaved=await serialize();loadText(lowSaved,'Low terrain.rip');const lowWorld=S.layers.find(x=>x.type==='world');const legacy=compact&&small.every((v,i)=>v===Land.data(lowWorld).H[i]);const L2=lowWorld;Land.fromPicture(L2,im,2150,2000);const old=Array.from(Land.data(L2).H);
   await LIVE.ops.shape_land({layer:L2.id,height_map:url});let C=Land.data(L2),accurate=Array.from(C.H);const bits=L2.p.land.hBits,across=C.size;
   const exp=await LIVE.ops.shape_land({layer:L2.id,save_heights:129}),bin=Uint8Array.from(atob(exp.heights_png),c=>c.charCodeAt(0)),round=await HeightMap16.decode(bin);Land.fromHeightMap(L2,round,round.metadata.high,round.metadata.low,round.metadata.across);const restored=Array.from(Land.data(L2).H);
   const saved=await serialize();loadText(saved,'High terrain.rip');const W=S.layers.find(x=>x.type==='world');const reopened=Array.from(Land.data(W).H);
   const height=Land.at(Land.data(W),0,0);W.p.objects=[{id:'camera',type:'camera',name:'DEM camera',at:[0,height+30,80],lens:25,lookAt:'aim'},{id:'aim',type:'group',name:'Aim',hidden:true,at:[0,height,0]}];W.p.shots=[{t:0,cam:'camera'}];refresh();const j=await Native.describe(W,state(W,0),0,320,180,'draft');return {legacy,old,accurate,restored,reopened,bits,across,metadata:round.metadata,height,job:j};}""",url)
 for name in ('accurate','restored','reopened'):
  z=np.array(v[name]).reshape(129,129);assert np.max(np.abs(z-expected))<.001,(name,float(np.max(np.abs(z-expected))))
 old=np.array(v['old']).reshape(129,129);assert np.count_nonzero(np.abs(old-expected)>.06)>1000
 assert v['legacy'] and v['bits']==32 and v['across']==1600 and not errs,errs
 job=v['job'];assert job['world']['shapedLand'] and job['world']['ground']=='none';glb=base64.b64decode(job.pop('glb'));(out/'terrain.glb').write_bytes(glb);(out/'native.json').write_text(json.dumps(job));(out/'manifest.json').write_text(json.dumps({'height':v['height'],'metadata':v['metadata'],'bits':v['bits']}))
 print('PASS actual high terrain 16-bit import, old 8-bit mismatches',np.count_nonzero(np.abs(old-expected)>.06),'exact quantized array, metadata',v['metadata'],'Int32, portable reopen and native GLB',flush=True);b.close()
