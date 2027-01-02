"""Real survey terrain import preserves source samples, brushes, and native geometry."""
import base64,json,os
from pathlib import Path
import numpy as np
from PIL import Image,PngImagePlugin
from playwright.sync_api import sync_playwright
out=Path(os.getenv('LAND_RESOLUTION_OUT','/tmp/riptide-land-resolution'));out.mkdir(parents=True,exist_ok=True)
root=Path(__file__).resolve().parents[1]
dem=json.loads((root/'static/glacier-relief.js').read_text().split(' = ',1)[1].rstrip(';\n'))
a=np.frombuffer(base64.b64decode(dem['base64']),dtype='<i2').reshape(dem['n'],dem['n']).astype(float)*dem['unit']+dem['centreElevation']
# Central 170 original intervals, at the actual survey tile's spacing.
a=a[43:214,43:214];across=2*dem['span']/(dem['n']-1)*170
low=float(a.min());high=float(a.max());q=np.rint((a-low)/(high-low)*65535).astype(np.uint16)
# Actual importer shall reproduce the original 16-bit PNG's decoded quantization,
# not the unquantized float source height, which is limited to .05 m.
low=round(low,2);high=round(high,2);expected=np.rint((low+(high-low)*q.astype(float)/65535)/.05)*.05
meta=PngImagePlugin.PngInfo();meta.add_text('Comment',f'Heights from {low:.2f} m (black) to {high:.2f} m (white), {across} m across')
Image.fromarray(q).save(out/'survey.png',pnginfo=meta)
url='data:image/png;base64,'+base64.b64encode((out/'survey.png').read_bytes()).decode()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1100,'height':760});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')+'/?window=land-resolution',wait_until='domcontentloaded');page.wait_for_function("typeof Land!=='undefined'&&Land&&typeof HeightMap16!=='undefined'&&typeof Native!=='undefined'")
 v=page.evaluate("""async ({url,baseline})=>{S.layers=[];S.assets={};S.w=480;S.h=270;S.dur=4;time=0;let L=addWorld('studio');L.out=4;L.p.ground='land';L.p.sky='day';L.p.clouds=0;L.p.render='preview';L.p.groundColor='#626955';L.p.snow=0;L.p.objects=[];L.p.shots=[];
   await LIVE.ops.shape_land({layer:L.id,height_map:url,snow_line:3250});const c=Land.data(L),original=Array.from(c.H),n=baseline?128:c.n,across=c.size;
   const samples=[];for(let y=0;y<171;y++)for(let x=0;x<171;x++)samples.push(Land.at(c,(x/170-.5)*across,(y/170-.5)*across));
   const cameraAt=[-840,Land.at(c,-840,3000)+550,3000],aimAt=[240,Land.at(c,240,-1000)+25,-1000];
   L.p.objects=[{id:'camera',type:'camera',name:'Survey camera',at:cameraAt,lens:37,lookAt:'aim'},{id:'aim',type:'group',name:'Aim',hidden:true,at:aimAt}];L.p.shots=[{t:0,cam:'camera'}];Object.assign(L.p,{sunEl:30,sunAz:103,dof:0,aperture:0,bloom:0,grain:0,fringe:0,filmResponse:'agx'});refresh();
   const canvas=document.createElement('canvas');canvas.width=S.w;canvas.height=S.h;renderScene(canvas.getContext('2d'),0,1);const preview=canvas.toDataURL('image/png');const job=await Native.describe(L,state(L,0),0,480,270,'draft');
   if(baseline)return {n,across,samples,job,preview};
   const save=await serialize();loadText(save,'Survey.rip');L=S.layers.find(x=>x.type==='world');let d=Land.data(L);const reopen=d.n===n&&d.H.every((x,i)=>x===original[i]);
   const h=Land.at(d,0,0);await LIVE.ops.shape_land({layer:L.id,strokes:[{tool:'raise',at:[0,0],size:200,strength:100,repeat:2},{tool:'paint',paint:'rock',at:[0,0],size:200,strength:100}]});d=Land.data(L);const brush=d.H.length==171*171&&Land.at(d,0,0)>h+1&&d.K[85*171+85]===2;
   const exp=await LIVE.ops.shape_land({layer:L.id,save_heights:171});const png=await HeightMap16.decode(Uint8Array.from(atob(exp.heights_png),c=>c.charCodeAt(0)));const restored=png.width===171&&png.height===171;
   Land.remake(L,'flat',400,1);const compact=Land.data(L).n===128&&!L.p.land.grid&&Land.data(L).H.length===129*129;
   const big=new Uint16Array(1025*1025);big.fill(20000);Land.fromHeightMap(L,{width:1025,height:1025,values:big},50,0,400);const bounded=Land.data(L).n===512&&Land.data(L).H.length===513*513;
   Land.remake(L,'flat',400,1);
   return {n,across,samples,job,preview,reopen,brush,restored,compact,bounded};}""",{'url':url,'baseline':os.getenv('BASELINE')=='1'})
 assert not errors,errors
 job=v.pop('job');glb=base64.b64decode(job.pop('glb'));(out/'terrain.glb').write_bytes(glb);(out/'native.json').write_text(json.dumps(job));(out/'preview.png').write_bytes(base64.b64decode(v.pop('preview').split(',')[1]))
 approx=np.array(v.pop('samples')).reshape(171,171);err=np.abs(approx-expected)
 v.update({'max_error':float(err.max()),'mean_error':float(err.mean()),'wrong_count':int(np.count_nonzero(err>.06)),'glb_bytes':len(glb),'radar_height':float(expected[85,85])})
 (out/'metrics.json').write_text(json.dumps(v,indent=2));print(v,flush=True)
 if os.getenv('BASELINE')!='1':assert v['n']==170 and abs(v['across']-across)<.001 and v['max_error']<.001 and v['reopen'] and v['brush'] and v['restored'] and v['compact'] and v['bounded'],v
 b.close()
