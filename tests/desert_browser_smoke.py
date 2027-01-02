"""Actual editor dune geometry, saved controls, path tracing and world camera."""
import base64,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv("DESERT_OUTPUT","/tmp/desert-editor"));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1100,"height":760});errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" and "Shader Error" in m.text else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=dunes-smoke",wait_until="domcontentloaded")
    page.wait_for_function("typeof Native !== 'undefined' && typeof Dunes !== 'undefined'")
    page.evaluate("""()=>{
      S.layers=[];S.assets={};S.w=400;S.h=250;S.dur=6;time=0;
      const L=addWorld('studio');L.out=6;Object.assign(L.p,{eye:3.2,ground:'desert',groundColor:'#c69b6a',sky:'sunset',sunEl:9,sunAz:-35,sunPower:110,clouds:32,dust:0,haze:0,fog:0,filmResponse:'agx',exposure:0,bloom:0,grain:0,fringe:0,ao:0,style:'natural',dof:0,aperture:0,render:'preview',
      objects:[{id:'camera',name:'Dune camera',type:'camera',at:[0,3.2,0],turn:[-3.2,0,0],lens:32,dof:0}],shots:[{t:0,cam:'camera'}]});refresh();
    }""")
    def snapshot(name):
        a=page.evaluate("""async()=>{
          const L=S.layers[0],o=state(L,0),{B,cam}=World.stage(L,o,0);
          const g=B.land.geometry,frame=document.createElement('canvas');frame.width=S.w;frame.height=S.h;renderScene(frame.getContext('2d'),0,1);
          return {uuid:g.uuid,n:g.attributes.position.count,key:B.keys.land,uv:g.attributes.uv.count,rr:g.attributes.position.array[1],frame:frame.toDataURL('image/png'),job:await Native.describe(L,o,0,S.w,S.h,'final')};
        }""")
        (out/(name+".png")).write_bytes(base64.b64decode(a["frame"].split(",")[1]));(out/(name+".json")).write_text(json.dumps(a["job"]))
        return a
    a=snapshot("preview");a2=snapshot("same")
    assert a["uuid"]==a2["uuid"] and a["n"]==a["uv"]==25345
    assert (out/"preview.png").stat().st_size>10000
    page.evaluate("S.layers[0].p.objects[0].at[0]=32;World.version++;refresh()")
    c=snapshot("traveled")
    assert a["uuid"]!=c["uuid"] and a["key"]!=c["key"]
    page.evaluate("S.layers[0].p.objects[0].at[0]=0;World.version++;refresh()")
    d=snapshot("return")
    assert a["key"]==d["key"] and a["frame"]==d["frame"]
    page.evaluate("async()=>{const saved=await serialize();loadText(saved,'Dunes.rip')}")
    assert page.evaluate("S.layers[0].p.ground==='desert' && S.layers[0].p.groundColor==='#c69b6a'")
    assert page.evaluate("Guides.GUIDES.some(g=>g.id==='desert-light' && g.demo)")
    if os.getenv("DESERT_TRACE")=="1":
        png=page.evaluate("""async clear=>{const L=S.layers[0],o=state(L,0);o.render='path';if(clear)o.clouds=0;const {B,cam}=World.stage(L,o,0);
        await World.traceFrame(L,o,0,B,cam,clear?48:96,clear?30:60,clear?1:2);return World.renderer.domElement.toDataURL('image/png')}""",os.getenv("DESERT_TRACE_CLEAR")=="1")
        (out/"path.png").write_bytes(base64.b64decode(png.split(",")[1]))
    assert not errors,errors
    b.close()
print("PASS: actual editor desert, stable terrain, moving camera, saved controls and guide")
