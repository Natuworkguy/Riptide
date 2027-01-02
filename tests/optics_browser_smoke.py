"""Real editor aperture controls, GLB descriptor and browser ray camera tests."""
import base64
import json
import os
from pathlib import Path
import hashlib

from playwright.sync_api import sync_playwright

URL = os.getenv("RIPTIDE_URL", "http://127.0.0.1:5173")
OUT = Path(os.getenv("OPTICS_OUTPUT", "/tmp/riptide-lens-fixture"))
OUT.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page = b.new_page(viewport={"width":1100,"height":760})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" and ("Shader Error" in msg.text or "VALIDATE_STATUS" in msg.text) else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(URL+"/?window=optical-plane-smoke", wait_until="domcontentloaded")
    page.wait_for_function("typeof Native !== 'undefined' && typeof World.pathLens === 'function'")
    page.evaluate("""()=>{
      S.layers=[];S.assets={};S.w=320;S.h=200;time=0;
      const L=addWorld('studio'), boards=[];
      for(const [id,x,z] of [['near',-.125,0],['middle',0,.2],['far',.185,.4]]) {
        const children=[];
        for(let i=0;i<11;i++) children.push({id:id+'bar'+i,type:'box',at:[(i-5)*.008,.0,0],size:[.008,.14,.003],finish:'paper',color:i%2?'#171717':'#e7e3dc'});
        boards.push({id,type:'group',name:id,at:[x,.35,z],children});
      }
      Object.assign(L.p,{eye:.35,ground:'none',sky:'space',sunPower:0,render:'preview',grain:0,bloom:0,fringe:0,ao:0,exposure:0,filmResponse:'agx',dof:0,aperture:0,
        objects:[...boards,{id:'camera',type:'camera',name:'85 mm optics',at:[0,.42,-.8],turn:[0,180,0],lens:85,focus:1,aperture:2},
          {id:'key',type:'softbox',at:[-.2,.75,-.5],aim:[0,.42,.2],size:[.4,.5],power:120,body:false,panelVisible:false,color:'#ffffff'},
          {id:'fill',type:'softbox',at:[.3,.55,-.4],aim:[0,.42,.2],size:[.25,.35],power:70,body:false,panelVisible:false,color:'#ffffff'}],
        shots:[{t:0,cam:'camera'}]});World.ensureIds(L.p.objects); refresh();
    }""")
    print("Editor ready",flush=True)
    def shot(aperture,focus,name):
        result=page.evaluate("""async([a,f])=>{
          const L=S.layers[0],P=L.p.objects.find(p=>p.id==='camera');
          P.aperture=a;P.focus=f;World.version++;refresh();
          const o=state(L,0), {cam}=World.stage(L,o,0), opt=World.optics(cam,o), pc=World.pathLens(cam,o);
          const c=document.createElement('canvas');c.width=S.w;c.height=S.h;
          renderScene(c.getContext('2d'),0,1);
          const job=await Native.describe(L,o,0,S.w,S.h,'final');
          return {job,frame:c.toDataURL('image/png'),pathStop:pc.fStop,pathFocus:pc.focusDistance,pathDiameter:pc.bokehSize*.001/World.M,physical:pc.userData.planarFocus,
            optical:opt ? {focal:opt.focalMm,focus:opt.focus,stop:opt.fStop} : null};
        }""",[aperture,focus])
        raw=base64.b64decode(result["job"].pop("glb"))
        d=OUT/name;d.mkdir(exist_ok=True)
        (d/"scene.glb").write_bytes(raw)
        (d/"job.json").write_text(json.dumps(result["job"]))
        (d/"preview.png").write_bytes(base64.b64decode(result["frame"].split(",")[1]))
        return result
    p2=shot(2,1,"f2")
    p16=shot(16,1,"f16")
    rack=shot(2,1.2,"rack")
    before=shot(0,1,"legacy")
    assert p2["job"]["camera"]["fStop"]==2 and p16["job"]["camera"]["fStop"]==16
    assert p2["job"]["camera"]["sensorHeight"]==24
    assert abs(p2["pathDiameter"]-.0425)<1e-6 and abs(p16["pathDiameter"]-.0053125)<1e-6
    assert abs(p2["pathFocus"]-100)<1e-9 and abs(rack["pathFocus"]-120)<1e-9
    assert p2["physical"] and not before["physical"] and "fStop" not in before["job"]["camera"]
    assert hashlib.sha256((OUT/"f2"/"preview.png").read_bytes()).digest()!=hashlib.sha256((OUT/"f16"/"preview.png").read_bytes()).digest()
    # Manual focus must win over a tracked object; automatic off-axis focus
    # must be measured to the plane, not toward the diagonal target.
    focus=page.evaluate("""()=>{
      const L=S.layers[0], P=L.p.objects.find(p=>p.id==='camera');P.aperture=4;P.focusOn='far';P.focus=0;
      let c=World.stage(L,state(L,0),0).cam, auto=World.optics(c,state(L,0)).focus;
      P.focus=.9;c=World.stage(L,state(L,0),0).cam;
      return {auto,manual:World.optics(c,state(L,0)).focus};
    }""")
    assert abs(focus["auto"]-1.2)<1e-6 and abs(focus["manual"]-.9)<1e-6, focus
    page.evaluate("""async()=>{const L=S.layers[0],P=L.p.objects.find(p=>p.id==='camera');P.focusOn='';P.aperture=2;P.focus=1;World.version++;
      const saved=await serialize();loadText(saved,'Optics.rip');
    }""")
    assert page.evaluate("S.layers[0].p.objects.find(p=>p.id==='camera').aperture===2")
    if os.getenv("OPTICS_TRACE")=="1":
        print("Rendering actual browser path-traced aperture",flush=True)
        data=page.evaluate("""async()=>{
          const L=S.layers[0],o=state(L,0);o.render='path';
          const {B,cam}=World.stage(L,o,0);
          await World.traceFrame(L,o,0,B,cam,96,60,4);
          return World.renderer.domElement.toDataURL('image/png');
        }""")
        (OUT/"path-traced.png").write_bytes(base64.b64decode(data.split(",")[1]))
    # The actual inspector's input writes the selected camera, not just a
    # programmatically constructed job.
    page.evaluate("()=>{SceneEd.open(S.layers[0]); SceneEd.select('camera')}")
    field=page.locator('input[data-k="aperture"]').filter(visible=True)
    assert field.count()==1
    field.fill("8")
    field.press("Tab")
    assert page.evaluate("SceneEd.selected.aperture===8")
    assert not errors, errors
    print("Browser physical lens: actual preview, native descriptor, correct path aperture diameter, focus rack, off-axis and save/reopen passed",flush=True)
    b.close()
