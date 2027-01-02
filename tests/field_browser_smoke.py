"""Real editor wheat geometry, wind, camera travel, native descriptor and path."""
import base64,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT=Path(os.getenv("FIELD_OUTPUT","/tmp/field-editor"));OUT.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1100,"height":760});errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" and "Shader Error" in m.text else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=field-smoke",wait_until="domcontentloaded")
    page.wait_for_function("typeof Native!=='undefined' && typeof FieldPath!=='undefined'")
    page.evaluate("""()=>{
      S.layers=[];S.assets={};S.w=320;S.h=208;S.dur=6;time=0;
      const L=addWorld('studio');L.out=6;Object.assign(L.p,{eye:1.35,ground:'field',groundColor:'#796447',plants:'#c9a45a',grass:55,grassH:.96,sway:4,swayLoop:true,sky:'sunset',sunEl:12,sunAz:-30,sunPower:110,clouds:22,dust:0,haze:0,fog:0,filmResponse:'agx',exposure:0,bloom:0,grain:0,fringe:0,ao:0,style:'natural',dof:0,aperture:0,render:'preview',
      objects:[{id:'camera',name:'Field camera',type:'camera',at:[0,1.35,-5],turn:[-1.432,0,0],lens:32,dof:0}],shots:[{t:0,cam:'camera'}]});refresh();
    }""")
    print("Actual editor ready",flush=True)
    def snap(t,name):
        a=page.evaluate("""async t=>{
          const L=S.layers[0],o=state(L,t),{B,cam}=World.stage(L,o,t),frame=document.createElement('canvas');
          frame.width=S.w;frame.height=S.h;renderScene(frame.getContext('2d'),t,1);
          return {id:B.wheat.uuid,n:B.wheat.userData.crop.reduce((n,a)=>n+a.points.length,0),tileCount:B.wheat.children.length,key:B.keys.wheat,frame:frame.toDataURL('image/png'),job:await Native.describe(L,o,t,S.w,S.h,'final')};
        }""",t)
        (OUT/(name+".png")).write_bytes(base64.b64decode(a["frame"].split(",")[1]))
        (OUT/(name+".json")).write_text(json.dumps(a["job"]))
        print(name,a["n"],a["tileCount"],flush=True)
        return a
    a=snap(0,"start");c=snap(1.3,"wind")
    assert a["id"]==c["id"] and a["n"]>10000 and a["tileCount"]>15
    assert a["frame"]!=c["frame"] and c["job"]["worldDuration"]==6
    page.evaluate("S.layers[0].p.objects[0].at[0]=24;World.version++;refresh()")
    d=snap(0,"travel")
    assert a["id"]!=d["id"] and a["key"]!=d["key"]
    page.evaluate("S.layers[0].p.objects[0].at[0]=0;World.version++;refresh()")
    r=snap(0,"back")
    assert a["key"]==r["key"] and a["frame"]==r["frame"]
    path=page.evaluate("""()=>{
      const L=S.layers[0],o=state(L,0),{B,cam}=World.stage(L,o,0),g=FieldPath.snapshot(B,o,cam,-o.eye*World.M,0,L);
      const again=FieldPath.snapshot(B,o,cam,-o.eye*World.M,0,L);
      return {tri:g.items[0].geometry.index.count/3,same:g===again};
    }""")
    assert 10000<path["tri"]<=50000 and path["same"],path
    print("Path geometry",path,flush=True)
    page.evaluate("async()=>{const saved=await serialize();loadText(saved,'Wheat.rip')}")
    assert page.evaluate("S.layers[0].p.ground==='field'&&S.layers[0].p.swayLoop")
    assert page.evaluate("Guides.GUIDES.some(g=>g.id==='golden-field'&&g.demo)")
    if os.getenv("FIELD_TRACE")=="1":
        print("Tracing actual browser crop",flush=True)
        png=page.evaluate("""async()=>{
          const L=S.layers[0],o=state(L,0);o.render='path';const {B,cam}=World.stage(L,o,0);
          await World.traceFrame(L,o,0,B,cam,80,50,2);return World.renderer.domElement.toDataURL('image/png');
        }""")
        (OUT/"path.png").write_bytes(base64.b64decode(png.split(",")[1]))
    assert not errors,errors
    b.close()
print("PASS: editor wheat, moving wind, camera, bounded path mesh and save/reopen",flush=True)
