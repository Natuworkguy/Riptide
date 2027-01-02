"""Actual WebGL terrain rebuild / cold-world GPU ownership and deterministic revisit."""
import os,json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
 page=b.new_page(viewport={"width":1000,"height":700});errors=[];page.on("pageerror",lambda e:errors.append(str(e)));page.add_init_script("sessionStorage.setItem('riptide.open','1')")
 page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=land-lifetime",wait_until="domcontentloaded");page.wait_for_function("typeof World!=='undefined'&&typeof Land!=='undefined'")
 result=page.evaluate("""async()=>{S.layers=[];S.assets={};S.w=160;S.h=100;S.dur=6;time=0;const worlds=[],refs=[],draws=[],textures=[],events={water:0,terrain:0};
 const draw=()=>{const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),0,1);return c.toDataURL('image/png')};
 const make=(i)=>{S.layers=[];const L=addWorld('studio');L.out=6;Object.assign(L.p,{ground:'land',groundColor:'#587448',water:'#2b6471',sky:'studio',clouds:0,wind:0,eye:4,render:'preview',filmResponse:'agx',fog:0,haze:0,bloom:0,grain:0,fringe:0,ao:0});Land.remake(L,'hills',80,1);const c=Land.data(L);c.water=1;Land.save(L,c);S.layers=[L];time=0;refresh();return L};
 function observe(L){const {B}=World.stage(L,state(L,0),0);const land=B.shapedLand;const water=land.children.find(x=>x.userData.water),tex=water.material.normalMap;tex.addEventListener('dispose',()=>events.water++);land.children[0].geometry.addEventListener('dispose',()=>events.terrain++);return {B,land,tex}}
 for(let i=0;i<7;i++){const L=make(i);worlds.push(L);draws.push(draw());const x=observe(L);refs.push(x);textures.push(x.tex)}
 const afterEviction={...events},retained=refs.filter(x=>x.B.shapedLand).length,coldReferences=refs.filter(x=>x.B.cold&&x.B.solid?.includes(x.land)).length;
 // Exact saved source and geometry should return after eviction.
 S.layers=[worlds[0]];refresh();const again=draw(),same=again===draws[0];const x=observe(worlds[0]);const c=Land.data(worlds[0]);c.water=2;Land.save(worlds[0],c);refresh();draw();const afterRebuild={...events};const y=observe(worlds[0]);worlds[0].p.ground='floor';refresh();draw();const afterSwitch={...events};
 return {afterEviction,retained,coldReferences,same,afterRebuild,afterSwitch,recreated:x.tex!==textures[0],replaced:y.tex!==x.tex};}""")
 print(json.dumps(result),flush=True);assert not errors,errors
 if os.getenv('BASELINE')!='1':
  assert result['retained']<=4 and result['coldReferences']==0 and result['afterEviction']['water']>=3 and result['afterEviction']['terrain']>=3,result
  assert result['same'] and result['recreated'] and result['replaced'],result
  assert result['afterRebuild']['water']>result['afterEviction']['water'] and result['afterSwitch']['water']>result['afterRebuild']['water'],result
 b.close()
