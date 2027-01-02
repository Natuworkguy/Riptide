"""Actual WebGL sky, weather controls, wind motion and native descriptor."""
import hashlib,json,base64,os
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv("CLOUD_OUTPUT","/tmp/cloud-editor"));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1100,"height":760});errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" and "Shader Error" in m.text else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=cloud-smoke",wait_until="domcontentloaded")
    page.wait_for_function("typeof Native!=='undefined'&&typeof World!=='undefined'")
    page.evaluate("""()=>{
      S.layers=[];S.assets={};S.w=400;S.h=250;S.dur=90;time=0;
      const L=addWorld('studio');L.out=90;
      Object.assign(L.p,{eye:2,ground:'none',sky:'day',sunEl:28,sunAz:-42,sunPower:110,clouds:45,wind:8,dust:0,haze:0,fog:0,filmResponse:'agx',exposure:0,bloom:0,grain:0,fringe:0,ao:0,style:'natural',dof:0,aperture:0,render:'preview',
        objects:[{id:'camera',name:'Sky camera',type:'camera',at:[0,2,0],turn:[21,0,0],lens:18.8,dof:0}],shots:[{t:0,cam:'camera'}]});refresh();
    }""")
    def frame(name,t,clouds):
        val=page.evaluate("""async ([t,clouds])=>{
          const L=S.layers[0];L.p.clouds=clouds;const o=state(L,t),{B}=World.stage(L,o,t);
          const canvas=document.createElement('canvas');canvas.width=S.w;canvas.height=S.h;renderScene(canvas.getContext('2d'),t,1);
          return {img:canvas.toDataURL('image/png'),env:B.envKey,atlas:B.uniforms.uCloudAtlas.value?.uuid,atlasReady:B.uniforms.uCloudAtlasReady.value,sun:B.sun.intensity,job:await Native.describe(L,o,t,S.w,S.h,'final')};
        }""",[t,clouds])
        (out/(name+".png")).write_bytes(base64.b64decode(val["img"].split(",")[1]));(out/(name+".json")).write_text(json.dumps(val["job"]))
        return val
    a=frame("clouds",0,45);b2=frame("advanced",75,45);c=frame("return",0,45);clear=frame("clear",0,0)
    assert a["img"]!=b2["img"] and a["img"]==c["img"] and a["img"]!=clear["img"]
    assert a["env"]!=b2["env"] and a["env"]==c["env"]
    assert a["atlasReady"]==b2["atlasReady"]==c["atlasReady"]==1 and clear["atlasReady"]==0
    assert a["atlas"]==b2["atlas"]==c["atlas"] and a["atlas"]
    assert 0<=a["sun"]<=clear["sun"]+1e-6 and a["sun"]==c["sun"]
    assert b2["job"]["worldTime"]==75
    assert not errors,errors
    b.close()
print("PASS actual WebGL cloud changes, wind, deterministic return, reflected environment and native descriptor")
