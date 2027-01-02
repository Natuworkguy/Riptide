"""Actual WebGL height fog without a camera-dependent colour switch."""
import os,base64,json
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv("AIR_OUTPUT","/tmp/aerial-editor"));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1100,"height":760});errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" and "Shader Error" in m.text else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=aerial-smoke",wait_until="domcontentloaded")
    page.wait_for_function("typeof Native!=='undefined'&&typeof World!=='undefined'")
    page.evaluate("""()=>{
      S.layers=[];S.assets={};S.w=320;S.h=180;S.dur=6;time=0;
      const L=addWorld('studio');L.out=6;Object.assign(L.p,{eye:60,ground:'floor',groundColor:'#9a9185',sky:'sunset',sunEl:10,sunAz:0,sunPower:100,clouds:0,wind:0,dust:0,haze:35,hazeFall:250,hazeGlow:60,volume:0,fog:0,filmResponse:'agx',exposure:0,bloom:0,grain:0,fringe:0,ao:0,style:'natural',dof:0,aperture:0,render:'preview',
        objects:[{id:'panel',type:'box',at:[0,15,-200],size:[20,20,.3],finish:'plastic',color:'#99918c'},
          {id:'camera',name:'Valley camera',type:'camera',at:[0,60,0],turn:[-5,0,0],lens:25.734,dof:0}],shots:[{t:0,cam:'camera'}]});refresh();
    }""")
    def snap(name,pitch,haze):
        a=page.evaluate("""async ([pitch,haze])=>{
          const L=S.layers[0];L.p.objects[1].turn[0]=pitch;L.p.haze=haze;World.version++;
          const o=state(L,0),lk=World.look(o),cv=document.createElement('canvas');cv.width=S.w;cv.height=S.h;renderScene(cv.getContext('2d'),0,1);
          return {image:cv.toDataURL('image/png'),palette:[lk.air.hor,lk.air.side,lk.air.anti],job:await Native.describe(L,o,0,S.w,S.h,'final')};
        }""",[pitch,haze])
        (out/(name+".png")).write_bytes(base64.b64decode(a["image"].split(",")[1]));(out/(name+".json")).write_text(json.dumps(a["job"]))
        return a
    a=snap("horizon",-5,35);c=snap("down",-32,35);clear=snap("clear",-32,0)
    assert a["palette"]==c["palette"] and c["image"]!=clear["image"]
    assert a["job"]["world"]["haze"]==35 and c["job"]["world"]["haze"]==35
    assert not errors,errors
    b.close()
print("PASS actual WebGL directional aerial perspective, camera-independent sky palette and native descriptor")
