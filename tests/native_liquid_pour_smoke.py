"""Real ordinary pour, actual editor payload and native stream proof."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv("RIPTIDE_SMOKE_OUT","/tmp/native-liquid-pour"));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":960,"height":650});errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=liquid-pour")
    page.wait_for_function("typeof World!=='undefined'&&typeof Native!=='undefined'&&typeof Liquid!=='undefined'",timeout=90000)
    job=page.evaluate("""async()=>{
      S.layers=[];S.assets={};S.w=320;S.h=180;S.dur=2;time=.25;
      const L=addWorld('studio');L.out=2;
      Object.assign(L.p,{ground:'floor',groundColor:'#505765',sky:'day',sunEl:35,sunAz:60,sunPower:100,clouds:0,bloom:0,dof:0,grain:0,fringe:0,exposure:0,samples:16,
        objects:[{id:'cam',type:'camera',at:[1.3,1.8,3.5],name:'Pour camera',lookAt:'aim',lens:32,dof:0},
          {id:'aim',type:'group',at:[0,.5,.5],hidden:true},{id:'pour',type:'liquid',name:'Pour',kind:'water',from:'pour',flow:80,height:1.2,width:.3,at:[0,0,0],turn:[0,0,0]}],shots:[{t:0,cam:'cam'}]});
      refresh();const o=state(L,.25),{B}=World.stage(L,o,.25);if(!B.liquidStream?.children.length)throw new Error('missing actual editor stream');
      return await Native.describe(L,o,.25,320,180,'final');
    }""")
    assert len(job["liquidPatch"]["streams"])==1
    assert job["liquidPatch"]["streams"][0]["flow"]>0
    assert not errors,errors
    (out/"pour.json").write_text(json.dumps(job,separators=(",",":")))
    b.close()
print("PASS actual ordinary editor pour and native stream descriptor")
