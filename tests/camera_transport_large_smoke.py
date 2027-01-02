"""Optional real high-detail project: identical binary GLB across camera cuts.
Set CAMERA_TRANSPORT_PROJECT to an editable dry Shaped land film project.
"""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright
project=json.loads(Path(os.environ['CAMERA_TRANSPORT_PROJECT']).read_text())
# Same 16:9 lens and original 3D geometry/image; reduce actual software preview
# resolution for this transport-only regression, not the source film file.
if isinstance(project.get('project'),dict):
 project['project']['w']=320;project['project']['h']=180
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['RIPTIDE_CHROMIUM'],args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':1000,'height':700});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'/?window=camera-transport-large',wait_until='domcontentloaded',timeout=120000);page.wait_for_function("typeof Land!=='undefined'&&typeof Native!=='undefined'",timeout=120000)
 v=page.evaluate("""async project=>{loadText(project,'Camera transport film.rip');const L=S.layers.find(x=>x.type==='world');resizeComp(320,180);await World.loaded(0);let buf=null;const poses=[],times=[],shared=[];
   for(const t of [0,3.5,6.5]){const start=performance.now(),j=await Native.describe(L,state(L,t),t,320,180,'draft',true);times.push(performance.now()-start);poses.push(j.camera.pos);if(buf)shared.push(j.glb===buf);else buf=j.glb;}
   return {times,poses,bytes:buf.byteLength,shared,grid:Land.data(L).H.length};}""",json.dumps(project))
 assert not errors,errors
 assert v['grid']>=100000 and all(v['shared']) and len({tuple(x) for x in v['poses']})==3,v
 print(v,flush=True);b.close()
