"""Actual editor: a desert spring must not sit on an obsolete terrain.
The real simulation's cell heights match the actual radial ground mesh, and
changing cameras never recenters terrain underneath the simulated water.
"""
import json,os,base64
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright
out=Path(os.getenv("RIPTIDE_SMOKE_OUT","/tmp/riptide-dune-liquid"));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":960,"height":650});errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" and "Shader Error" in m.text else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=dune-liquid-"+str(uuid4()))
    try:page.wait_for_function("typeof World!=='undefined' && World.PRESETS.desert && typeof Liquid!=='undefined' && !document.body.classList.contains('booting')",timeout=90000)
    except Exception:print("PAGE ERRORS",errors,flush=True);raise
    page.evaluate("""()=>{
      S.layers=[];S.assets={};S.w=320;S.h=180;S.dur=3;time=0;
      const L=addWorld('studio');window.duneL=L; L.out=3;
      const x=72,z=-26,anchor=Dunes.center(x,z),sample=Dunes.surfaceSampler(...anchor,100);
      const cam=(id,x,z)=>({id,type:'camera',name:id,at:[x,sample(x,z)+2.5,z],lookAt:'aim',lens:24});
      const spring={id:'spring',name:'Spring',type:'liquid',kind:'water',from:'spring',flow:400,at:[x,0,z],carve:35};
      Object.assign(L.p,{ground:'desert',groundColor:'#c69b6a',eye:1.7,sky:'day',sunEl:35,sunAz:35,sunPower:100,clouds:0,fog:0,haze:0,bloom:0,grain:0,ao:0,render:'preview',
        objects:[cam('wide',80,-32),cam('side',88,-10),{id:'aim',type:'group',hidden:true,at:[x,sample(x,z)+.2,z]},spring],
        shots:[{t:0,cam:'wide'},{t:1,cam:'side'}]});
      refresh();
    }""")
    def capture(t,name):
        r=page.evaluate("""async(t)=>{
          const L=duneL,o=state(L,t),{B,cam}=World.stage(L,o,t),sim=Liquid.simulate(L,o,t),g=sim.geo;
          const ref=Dunes.surfaceSampler(...B.duneCenter,100);let err=0;
          for(let j=1;j<Liquid.N;j+=17)for(let i=1;i<Liquid.N;i+=19){const x=g.X0+(i+.5)*Liquid.CELL,z=g.Z0+(j+.5)*Liquid.CELL;err=Math.max(err,Math.abs(g.base[i+j*Liquid.N]-ref(x,z)))}
          const canvas=document.createElement('canvas');canvas.width=S.w;canvas.height=S.h;renderScene(canvas.getContext('2d'),t,1);
          const job=await Native.describe(L,o,t,S.w,S.h,'draft');
          return {baseError:err,center:B.duneCenter,land:B.land.geometry.uuid,patch:B.liquidSand?.geometry.uuid,top:!!B.liquidTop,depth:sim.s.d.reduce((a,b)=>Math.max(a,b),0),camera:cam.position.toArray(),jobCenter:job.world.duneCenter,img:canvas.toDataURL('image/png')};
        }""",t)
        (out/f"{name}.png").write_bytes(base64.b64decode(r.pop("img").split(",",1)[1]))
        return r
    # A dry patch must be the same sand, not a visible rectangular tile.
    dry=page.evaluate("""()=>{
      const L=duneL,objs=L.p.objects.map(o=>({...o}));
      const render=()=>{const canvas=document.createElement('canvas');canvas.width=S.w;canvas.height=S.h;renderScene(canvas.getContext('2d'),0,1);return canvas.toDataURL('image/png')};
      L.p.objects=objs.filter(o=>o.id!=='spring');time=0;refresh();const bare=render();
      L.p.objects=objs.map(o=>o.id==='spring'?{...o,flow:0}:o);time=0;refresh();const patch=render();
      L.p.objects=objs;time=0;refresh();return {bare,patch};
    }""")
    import numpy as np,io
    from PIL import Image
    dryImages=[]
    for k in ("bare","patch"):
        raw=base64.b64decode(dry[k].split(",",1)[1]);(out/f"dry-{k}.png").write_bytes(raw)
        dryImages.append(np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"),dtype=float))
    dryMean=float(np.mean(np.abs(dryImages[0]-dryImages[1])))
    print("Dry patch versus same underlying sand mean channel error",dryMean,flush=True)
    assert dryMean<5,dryMean
    a=capture(.15,"spring");b2=capture(1.05,"angle");c=capture(.15,"revisit")
    assert a["baseError"]<2e-6 and b2["baseError"]<2e-6,(a,b2)
    assert a["center"]==b2["center"]==c["center"]==a["jobCenter"]==b2["jobCenter"]
    assert a["land"]==b2["land"]==c["land"] and a["patch"]==b2["patch"]
    assert a["top"] and b2["top"] and b2["depth"]>0
    assert a["camera"]!=b2["camera"] and a["camera"]==c["camera"]
    assert abs(a["depth"]-c["depth"])<1e-8 and not errors,(a,c,errors)
    (out/"metrics.json").write_text(json.dumps({"first":a,"second":b2,"revisit":c,"dry_mean_channel_error":dryMean},indent=2))
    print("PASS exact dune/actual fluid contact, stable two-camera terrain, real water, deterministic rewind and native anchor",a["baseError"],b2["depth"],flush=True)
    b.close()
