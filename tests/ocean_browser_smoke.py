"""Real editor ocean with current ground controls, native descriptor, and path mesh."""
import base64, hashlib, json, os
from pathlib import Path
from playwright.sync_api import sync_playwright
OUT=Path(os.getenv("OCEAN_OUTPUT","/tmp/ocean-editor"))
OUT.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1100,"height":760})
    errs=[]
    page.on("pageerror",lambda e:errs.append(str(e)))
    page.on("console",lambda m:errs.append(m.text) if m.type=="error" and ("Shader Error" in m.text or "VALIDATE_STATUS" in m.text) else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=ocean-smoke",wait_until="domcontentloaded")
    page.wait_for_function("typeof Native !== 'undefined' && typeof OceanPath !== 'undefined'")
    page.evaluate("""()=>{
      S.layers=[];S.assets={};S.w=320;S.h=208;S.dur=8;time=0;
      const L=addWorld('studio');L.out=8;
      Object.assign(L.p,{eye:3,ground:'ocean',groundColor:'#76777a',water:'#11514f',waves:1,chop:70,swell:0,sky:'sunset',sunEl:10,sunAz:18,sunPower:100,clouds:28,dust:0,haze:0,fog:0,filmResponse:'agx',exposure:0,bloom:0,grain:0,fringe:0,ao:0,style:'natural',dof:0,aperture:0,pace:50,render:'preview',
        objects:[{id:'camera',name:'Sea camera',type:'camera',at:[0,3,0],turn:[-1.432,0,0],lens:12/Math.tan(45*Math.PI/360),dof:0}],shots:[{t:0,cam:'camera'}]});
      refresh();
    }""")
    print("Editor ready",flush=True)
    def snap(t,name):
        v=page.evaluate("""async t=>{
          const L=S.layers[0],o=state(L,t),{B,cam}=World.stage(L,o,t);
          const a=OceanPath.snapshot(B,o,cam,-o.eye*World.M);
          const surf=a.items[0],p=surf.geometry.attributes.position,y=p.array[1];
          const frame=document.createElement('canvas');frame.width=S.w;frame.height=S.h;renderScene(frame.getContext('2d'),t,1);
          const job=await Native.describe(L,o,t,S.w,S.h,'final');
          const foam=B.uniforms.uFoamAtlas.value;
          return {mesh:surf.geometry.uuid,points:p.count,firstY:y,items:a.items.length,frame:frame.toDataURL('image/png'),job,foamAtlas:foam?.uuid,foamSize:foam?.image?.data?.length};
        }""",t)
        (OUT/(name+".png")).write_bytes(base64.b64decode(v["frame"].split(",")[1]))
        (OUT/(name+".json")).write_text(json.dumps(v["job"]))
        return v
    a=snap(0,"start");c=snap(5.6,"moving")
    assert not errs,errs
    assert a["mesh"]==c["mesh"] and a["points"]==22017
    assert a["foamAtlas"] and a["foamAtlas"]==c["foamAtlas"] and a["foamSize"]==512*512*4
    assert a["firstY"]!=c["firstY"]
    assert abs(c["job"]["worldTime"]-2.8)<1e-8
    assert all((OUT/(n+".png")).stat().st_size>10000 for n in ("start","moving")), "timeline must display the ocean"
    assert hashlib.sha256((OUT/"start.png").read_bytes()).digest()!=hashlib.sha256((OUT/"moving.png").read_bytes()).digest()
    page.evaluate("""()=>{S.layers[0].p.swell=5;S.layers[0].p.curl=.55;S.layers[0].p.waveDist=26;S.layers[0].p.waveAngle=-28;World.version++;refresh()}""")
    q=snap(5.6,"breaker")
    assert q["items"]==2 and (OUT/"breaker.png").stat().st_size>10000
    page.evaluate("""async()=>{const saved=await serialize();loadText(saved,'Ocean.rip')}""")
    assert page.evaluate("S.layers[0].p.swell===5 && S.layers[0].p.water==='#11514f'")
    assert page.evaluate("Guides.GUIDES.some(g=>g.id==='ocean-shot' && g.demo && g.steps.length>=3)")
    if os.getenv("OCEAN_TRACE")=="1":
        print("Rendering actual browser path trace",flush=True)
        png=page.evaluate("""async clear=>{
          const L=S.layers[0];L.p.swell=0;const o=state(L,5.6);o.render='path';if(clear)o.clouds=0;
          const {B,cam}=World.stage(L,o,5.6);
          await World.traceFrame(L,o,5.6,B,cam,clear?64:96,clear?40:60,clear?1:2);
          return World.renderer.domElement.toDataURL('image/png');
        }""",os.getenv("OCEAN_TRACE_CLEAR")=="1")
        (OUT/"path.png").write_bytes(base64.b64decode(png.split(",")[1]))
    assert not errs,errs
    print("PASS: real browser moving preview and breaker, retained mesh, native world clock, save/reopen",flush=True)
    b.close()
