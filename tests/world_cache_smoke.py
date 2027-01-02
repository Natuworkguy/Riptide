"""Actual WebGL scene changes, GPU object counts, eviction and exact revisit."""
import os,json,hashlib,base64
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.getenv("CACHE_OUTPUT","/tmp/world-cache"));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1100,"height":760});errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" and "Shader Error" in m.text else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=world-cache",wait_until="domcontentloaded")
    page.wait_for_function("typeof World!=='undefined'&&typeof Native!=='undefined'")
    result=page.evaluate("""async baseline=>{
      S.layers=[];S.assets={};S.w=160;S.h=100;S.dur=6;time=0;
      const worlds=[],snap=[],refs=[],counts=[],events={geo:0,env:0,shadow:0};
      function draw(L){
        const c=document.createElement('canvas');c.width=S.w;c.height=S.h;
        renderScene(c.getContext('2d'),0,1);return c.toDataURL('image/png');
      }
      for(let i=0;i<8;i++){
        S.layers=[];const L=addWorld('studio');L.out=6;Object.assign(L.p,{ground:'desert',groundColor:'#c69b6a',sky:'studio',sunPower:100,clouds:0,wind:0,eye:3,render:'preview',filmResponse:'agx',fog:0,haze:0,bloom:0,grain:0,fringe:0,ao:0});
        S.layers=[L];time=0;refresh();snap.push(draw(L));const {B}=World.stage(L,state(L,0),0);refs.push(B);worlds.push(L);
        B.land.geometry.addEventListener('dispose',()=>events.geo++);
        (B.envTarget||B.env)?.addEventListener('dispose',()=>events.env++);
        B.sun.shadow.map?.addEventListener('dispose',()=>events.shadow++);
        counts.push({geo:World.renderer.info.memory.geometries,textures:World.renderer.info.memory.textures});
      }
      const retained=refs.filter(B=>B.land).length;
      const beforeRevisit={...events};S.layers=[worlds[0]];time=0;refresh();const again=draw(worlds[0]);
      const result={counts,events,beforeRevisit,retained,equal:snap[0]===again};
      if(!baseline){
        // More than the warm limit can legitimately be visible in one
        // composite. None of those live worlds may be evicted mid-frame.
        S.layers=worlds.slice(0,5);
        for(const L of S.layers)World.stage(L,state(L,0),0);
        result.allVisible=S.layers.every(L=>refs[worlds.indexOf(L)].land!==null);
        const held=refs[0];held.hold=true;
        for(const L of worlds.slice(3)){S.layers=[L];World.stage(L,state(L,0),0);}
        result.held=!!held.land;held.hold=false;
        // A kept supersampled image has a large canvas backing allocation.
        // Only the current composite's prepared worlds should be retained.
        World.supersample=2;S.layers=[worlds[0]];await World.prepareFrame(0);result.firstPrepared=World.cacheStats();
        S.layers=[worlds[7]];await World.prepareFrame(0);result.secondPrepared=World.cacheStats();
      }
      return result;
    }""",os.getenv("CACHE_BASELINE")=="1")
    (out/"metrics.json").write_text(json.dumps(result,indent=2));print(result,flush=True)
    if os.getenv("CACHE_BASELINE")!="1":
        assert result["retained"]<=4 and result["beforeRevisit"]["geo"]>=4
        assert result["beforeRevisit"]["env"]>=4 and result["equal"]
        assert result["allVisible"] and result["held"]
        assert result["firstPrepared"]["prepared"]==1 and result["secondPrepared"]["prepared"]==1
        assert result["firstPrepared"]["preparedPixelBytes"]==result["secondPrepared"]["preparedPixelBytes"]>0
        assert not errors,errors
    b.close()
print("PASS cache render and recreate" if os.getenv("CACHE_BASELINE")!="1" else "Baseline recorded")
