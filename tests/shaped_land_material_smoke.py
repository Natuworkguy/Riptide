"""Ordinary painted land keeps vertex weights and carries real material detail to GLB."""
import os,json,base64,struct
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
out=Path(os.getenv('LAND_MATERIAL_OUT','/tmp/riptide-land-material'));out.mkdir(parents=True,exist_ok=True)
baseline=os.getenv('BASELINE')=='1'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':760});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text[:800]) if m.type=='error' and 'Shader Error' in m.text else None);page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')+'/?window=land-material',wait_until='domcontentloaded');page.wait_for_function("typeof Land!=='undefined'&&Land&&typeof Native!=='undefined'")
 r=page.evaluate("""async baseline=>{S.layers=[];S.assets={};S.w=480;S.h=270;S.dur=4;time=0;const L=addWorld('studio');L.out=4;Object.assign(L.p,{ground:'land',sky:'day',clouds:0,wind:0,render:'preview',groundColor:'#607846',sunEl:28,sunAz:32,exposure:0,bloom:0,grain:0,fringe:0,dof:0,aperture:0,filmResponse:'agx',objects:[],shots:[]});
   await LIVE.ops.shape_land({layer:L.id,start:'flat',across:40,strokes:[{tool:'paint',paint:'rock',at:[0,0],size:120,strength:100}]});
   L.p.objects=[{id:'camera',type:'camera',name:'Surface camera',at:[0,1.6,3],lens:32,lookAt:'aim'},{id:'aim',type:'group',name:'Aim',hidden:true,at:[0,0,-1]}];L.p.shots=[{t:0,cam:'camera'}];refresh();
   const draw=()=>{const cv=document.createElement('canvas');cv.width=S.w;cv.height=S.h;renderScene(cv.getContext('2d'),0,1);return cv.toDataURL('image/png')};
   const preview=draw(),{B}=World.stage(L,state(L,0),0),mesh=B.shapedLand.children[0],mask=mesh.geometry.attributes._land_rock?.array,center=64*129+64;
   const job=await Native.describe(L,state(L,0),0,480,270,'draft');
   if(baseline)return {preview,job};
   const old=Array.from(mask),rock=mask[center],edge=mask[0];
   // Existing paint operation must remove the texture weight, not replace
   // the material or leave rock texture on a newly painted patch.
   await LIVE.ops.shape_land({layer:L.id,strokes:[{tool:'paint',paint:'grass',at:[0,0],size:120,strength:100}]});
   const m2=World.stage(L,state(L,0),0).B.shapedLand.children[0],grass=m2.geometry.attributes._land_rock.array[center],grassPreview=draw();
   const grassJob=await Native.describe(L,state(L,0),0,480,270,'draft');
   return {preview,job,grassPreview,grassJob,rock,edge,grass,maskLength:old.length};
 }""",baseline)
 assert not errors,errors
 for prefix,job,preview in [('rock',r.pop('job'),r.pop('preview'))]+([] if baseline else [('grass',r.pop('grassJob'),r.pop('grassPreview'))]):
  glb=base64.b64decode(job.pop('glb'));(out/f'{prefix}.glb').write_bytes(glb);(out/f'{prefix}.json').write_text(json.dumps(job));(out/f'{prefix}-preview.png').write_bytes(base64.b64decode(preview.split(',')[1]))
  j=json.loads(glb[20:20+struct.unpack_from('<I',glb,12)[0]])
  m=next(x for x in j['nodes'] if x.get('name')=='Land')
  attrs=j['meshes'][m['mesh']]['primitives'][0]['attributes']
  if not baseline:assert '_LAND_ROCK' in attrs and 'COLOR_0' in attrs,attrs
 if not baseline:assert r['rock']==1 and r['grass']==0 and r['maskLength']==129*129,r
 print(r,flush=True);b.close()
