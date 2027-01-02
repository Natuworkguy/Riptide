"""Actual editable 3D anime character: compare existing round and sculpted anime
under the identical composition, inspect expression/gaze surfaces, and export
the exact real staged geometry and camera for the native renderer.
Run through a local Riptide server, with RIPTIDE_CHROMIUM if needed."""
import base64
import json
import os
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright

out=Path(os.getenv("RIPTIDE_ANIME_LOOK_OUT","/tmp/riptide-anime-look"))
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    binary=os.environ.get("RIPTIDE_CHROMIUM")
    browser=p.chromium.launch(**({"executable_path":binary} if binary else {}),args=[
        "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":1280,"height":850})
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5186")+"/?window=anime-face-"+uuid4().hex)
    page.wait_for_function("typeof Toon!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""()=>{resizeComp(400,400);S.layers=[];S.dur=2;time=0;
        const l=addWorld('studio');l.name='Editable close up';
        Object.assign(l.p,{sky:'studio',ground:'none',sunEl:32,sunAz:120,sunPower:90,
          bloom:0,grain:0,fringe:0,ao:0,dof:0,style:'toon',ink:66,filmResponse:'agx',exposure:0,
          objects:[
            {id:'actor',type:'toon',name:'Mika',build:'adult',height:1.7,style:'round',skin:'#dfb6a4',eyes:'#79504c',hair:'#2f3142',hairStyle:'bob',top:'#334b68',bottom:'#243449',squash:0,at:[0,0,0],acts:[{t:0,do:'idle',mood:'neutral'}]},
            {id:'cam',type:'camera',name:'Close up',at:[0,1.55,1.95],lookAt:'actor',aim:'face',lens:78},
            {id:'key',type:'light',name:'Soft warm key',at:[-1.6,2.8,3.0],color:'#f5d7b9',power:55},
            {id:'fill',type:'light',name:'Cool fill',at:[2.4,1.8,1.0],color:'#bbd2f5',power:20},
          ],shots:[{t:0,cam:'cam'}]});World.version++;refresh();}""")
    for name,style,mood,cam,t,export in [
        ("round-front","round","neutral",[0,1.55,1.95],.63,True),
        ("anime-front","anime","neutral",[0,1.55,1.95],.63,True),
        ("anime-three-quarter","anime","happy",[.76,1.58,1.8],.63,True),
        ("anime-reaction","anime","surprised",[0,1.55,1.95],.63,False),
        ("round-again","round","neutral",[0,1.55,1.95],.63,False),
    ]:
        r=page.evaluate("""async ({style,mood,cam,t,export:exp})=>{
          const l=S.layers[0];l.p.objects[0].style=style;l.p.objects[0].acts=[{t:0,do:'idle',mood}];l.p.objects[1].at=cam;World.version++;
          const c=document.createElement('canvas');c.width=S.w;c.height=S.h;const started=performance.now();renderScene(c.getContext('2d'),t,1);const elapsed=performance.now()-started;
          const o=state(l,t),{B}=World.stage(l,o,t);let root=null;B.props.traverse(n=>{if(n.userData.toonOf==='actor')root=n;});
          const skull=root.userData.toon.skull;let verts=0,invalid=0,faces=0,inkSuppressed=0;skull.traverse(n=>{if(n.isMesh&&n.visible){faces++;const g=n.geometry,p=g?.attributes?.position;if(p){verts+=p.count;for(const x of p.array)if(!Number.isFinite(x))invalid++;}if(n.material.userData?.noInk)inkSuppressed++;}});
          const colors=new Set();const pix=c.getContext('2d').getImageData(0,0,S.w,S.h).data;for(let i=0;i<pix.length;i+=32)colors.add(pix[i]+','+pix[i+1]+','+pix[i+2]);
          const shadowSpan=B.sun.shadow.camera.right-B.sun.shadow.camera.left,shadowSize=B.sun.shadow.mapSize.x;const job=exp?await Native.describe(l,{...o,render:'native'},t,S.w,S.h,'final'):null;
          return {png:c.toDataURL('image/png').split(',')[1],job,verts,invalid,faces,inkSuppressed,colours:colors.size,drawn:skull.userData.drawnEyes?.length||0,shadowSpan,shadowSize,elapsed};
        }""",{"style":style,"mood":mood,"cam":cam,"t":t,"export":export})
        d=out/name;d.mkdir(exist_ok=True)
        (d/"preview.png").write_bytes(base64.b64decode(r.pop("png")))
        job=r.pop("job")
        if job:
            (d/"scene.glb").write_bytes(base64.b64decode(job.pop("glb")))
            (d/"job.json").write_text(json.dumps(job))
        print(name,r,flush=True)
        assert r["invalid"]==0 and r["colours"]>100 and r["verts"]>500
        if style=="anime":
            assert r["drawn"]==2 and r["inkSuppressed"]>=10,r
            assert r["shadowSpan"]<=2400 and r["shadowSize"]==2048,r
        else:
            assert r["shadowSpan"]==5000 and r["shadowSize"]==2048,r
    assert (out/"round-front/preview.png").read_bytes()==(out/"round-again/preview.png").read_bytes(), "Round style render changed across anime look switches"
    assert (out/"anime-front/preview.png").read_bytes()!=(out/"anime-reaction/preview.png").read_bytes()
    # Use the normal Scene Editor inspector; no separate anime mode exists.
    page.evaluate("""()=>{const L=S.layers[0];SceneEd.open(L);SceneEd.select('actor')}""")
    page.locator('[data-k="style"]').select_option("anime")
    assert page.evaluate("SceneEd.selected.type==='toon' && SceneEd.selected.style==='anime'")
    page.evaluate("SceneEd.close()")
    assert not errors,errors
    browser.close()
print("PASS: real 3D character, preview render, profile, expression and native scene export.",flush=True)
