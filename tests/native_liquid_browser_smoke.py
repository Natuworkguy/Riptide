"""Capture actual normal-editor shallow-fluid states for the native worker."""
import os,json,base64,zlib
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv("RIPTIDE_SMOKE_OUT","/tmp/native-liquid-editor"));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":960,"height":650})
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)));page.on("console",lambda m:errors.append(m.text) if m.type=="error" and "Shader Error" in m.text else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=native-liquid-smoke")
    page.wait_for_function("typeof World!=='undefined'&&typeof Liquid!=='undefined'&&typeof Native!=='undefined'",timeout=90000)
    import io
    import numpy as np
    from PIL import Image
    for ground in ["desert","floor"]:
        page.evaluate("""ground=>{
          S.layers=[];S.assets={};S.w=320;S.h=180;S.dur=3;time=0;const L=addWorld('studio');window.liquidWorld=L;L.out=3;
          const x=ground==='desert'?72:0,z=ground==='desert'?-26:0;
          const sample=ground==='desert'?Dunes.surfaceSampler(...Dunes.center(x,z),100):()=>0;
          const spring={id:'water',name:'Spring',type:'liquid',kind:'water',from:'spring',flow:400,at:[x,0,z],carve:35};
          Object.assign(L.p,{ground,groundColor:ground==='desert'?'#c69b6a':'#505765',eye:1.7,sky:'day',sunEl:35,sunAz:55,sunPower:100,clouds:0,fog:0,haze:0,bloom:0,grain:0,fringe:0,dof:0,aperture:0,exposure:0,ao:0,render:'preview',samples:16,filmResponse:'agx',
            objects:[{id:'cam',type:'camera',name:'Water close',at:[x+.7,sample(x+.7,z+3.2)+2.3,z+3.2],lookAt:'aim',lens:28,dof:0},{id:'aim',type:'group',hidden:true,at:[x,sample(x,z)+.04,z]},spring],shots:[{t:0,cam:'cam'}]});
          refresh();
        }""",ground)
        original=None
        for t,name in [(0,"dry"),(1.35,"wet"),(0,"revisit")]:
            result=page.evaluate("""async(t)=>{
              const L=liquidWorld,o=state(L,t),{B}=World.stage(L,o,t),sim=Liquid.simulate(L,o,t);
              const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;renderScene(canvas.getContext('2d'),t,1);
              const job=await Native.describe(L,o,t,320,180,'final');
              return {job,img:canvas.toDataURL('image/png'),maxDepth:sim.s.d.reduce((a,b)=>Math.max(a,b),0)};
            }""",t)
            job=result["job"];patch=job["liquidPatch"]
            assert patch["n"]==200
            if patch.get("encoding")=="deflate-f32-u8":
                raw=zlib.decompress(base64.b64decode(patch["data"]))
                assert len(raw)==480000
                packed=np.frombuffer(raw,dtype="<f4",count=40000,offset=160000)
                assert abs(float(packed.max())-result["maxDepth"])<1e-6
                print("exact compressed liquid payload bytes",len(base64.b64decode(patch["data"])),flush=True)
            else:
                assert len(base64.b64decode(patch["bed"]))==160000 and len(base64.b64decode(patch["depth"]))==160000
            (out/f"{ground}-{name}.json").write_text(json.dumps(job,separators=(",",":")))
            raw=base64.b64decode(result["img"].split(",",1)[1])
            (out/f"{ground}-{name}-preview.png").write_bytes(raw)
            pixels=np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"),dtype=float)
            if name=="dry":original=pixels.copy()
            if name=="revisit":
                delta=np.abs(pixels-original)
                assert delta.max()<=1,(ground,delta.max(),delta.mean())
                assert result["maxDepth"]==0
            if name=="wet":assert result["maxDepth"]>.002,result["maxDepth"]
            print(ground,name,"actual max depth",result["maxDepth"],flush=True)
    # Disabling the liquid releases its generated state (and all snapshots).
    assert page.evaluate("""()=>{const L=liquidWorld;L.p.objects=L.p.objects.filter(o=>o.type!=='liquid');refresh();World.stage(L,state(L,0),0);return !Liquid.runs.has(L.id)}""")
    assert not errors,errors
    b.close()
print("PASS real editor water simulation, dry/wet/rewind and exact native patch payload")
