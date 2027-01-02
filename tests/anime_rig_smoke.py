"""Render a real imported two-joint, textured/normal-mapped GLB in the normal
Cel look. Verify the actual animated skin, texture references, metallic cuff,
source material isolation, and ordinary Natural switch. Build anime_rig_fixture
first; no user files or modeler changes."""
import base64
import json
import os
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright

fixture=Path(os.environ["RIPTIDE_CEL_RIG_FIXTURE"])
out=Path(os.getenv("RIPTIDE_CEL_RIG_OUT","/tmp/riptide-cel-rig-render"))
out.mkdir(parents=True,exist_ok=True)
src="data:model/gltf-binary;base64,"+base64.b64encode(fixture.read_bytes()).decode()
with sync_playwright() as pw:
    binary=os.getenv("RIPTIDE_CHROMIUM")
    browser=pw.chromium.launch(**({"executable_path":binary} if binary else {}),args=[
        "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":1200,"height":800})
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" and ("Shader Error" in m.text or "VALIDATE_STATUS" in m.text or "GL_INVALID" in m.text) else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5196")+"/?window=cel-rig-"+uuid4().hex)
    page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""src=>{
        resizeComp(320,240);S.layers=[];S.dur=2;time=0;
        S.assets.celRig={kind:'model',format:'glb',name:'Original animated sleeve',src};
        const L=addWorld('studio');
        Object.assign(L.p,{sky:'studio',ground:'none',style:'toon',ink:75,filmResponse:'agx',sunPower:100,
          bloom:0,grain:0,fringe:0,objects:[{id:'rig',type:'model',asset:'celRig',at:[0,0,0]},
            {id:'cam',type:'camera',at:[.55,.68,2.6],lookAt:'rig',aim:.64,lens:35}],shots:[{t:0,cam:'cam'}]});
        World.version++;refresh();
    }""",src)
    page.wait_for_function("World.modelInfo('celRig')?.loaded && World.clipsOf('celRig').length>0",timeout=90000)
    page.evaluate("""()=>{const L=S.layers[0];L.p.objects[0].clip=World.clipsOf('celRig')[0];L.p.objects[0].clipOnce=true;World.version++;}""")
    results=[]
    for style,t,name in [("toon",.10,"cel-early"),("toon",.63,"cel-bent"),("natural",.63,"natural-bent")]:
        r=page.evaluate("""async ({style,t})=>{
          const L=S.layers[0];L.p.style=style;World.version++;
          const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),t,1);
          const {B}=World.stage(L,state(L,t),t);const source=World.modelGroup('celRig'),original=[];
          source.traverse(n=>{if(n.isSkinnedMesh)original.push(n.material);});
          let skin=0,tex=0,norm=0,rough=0,metal=0,converted=0,preserved=0,bone=null,unchanged=true;
          B.props.traverse(n=>{if(!n.isSkinnedMesh)return;skin++;const m=n.material,pre=n.userData.preToon;
            if(m.isMeshToonMaterial){converted++;if(pre?.map&&m.map===pre.map)tex++;if(pre?.normalMap&&m.normalMap===pre.normalMap)norm++;if(pre?.roughnessMap&&m.roughnessMap===pre.roughnessMap)rough++;}
            else if(m.metalness>.7)metal++;
            if(original.includes(pre||m))preserved++;
            if(n.skeleton){const tip=n.skeleton.bones.find(b=>b.name==='Tip');if(tip)bone=tip.quaternion.toArray();}
          });
          for(const m of original)if(m.isMeshToonMaterial)unchanged=false;
          const job=style==='toon'&&t>.5?await Native.describe(L,{...state(L,t),render:'native'},t,S.w,S.h,'final'):null;
          const data=c.getContext('2d').getImageData(0,0,S.w,S.h).data,colors=new Set();
          for(let i=0;i<data.length;i+=32)colors.add(data[i]+','+data[i+1]+','+data[i+2]);
          return {png:c.toDataURL('image/png').split(',')[1],job,skin,tex,norm,rough,metal,converted,preserved,bone,unchanged,colours:colors.size};
        }""",{"style":style,"t":t})
        path=out/name;path.mkdir(exist_ok=True)
        (path/"preview.png").write_bytes(base64.b64decode(r.pop("png")))
        job=r.pop("job")
        if job:
            (path/"scene.glb").write_bytes(base64.b64decode(job.pop("glb")))
            (path/"job.json").write_text(json.dumps(job))
        print(name,r,flush=True)
        assert r["skin"]>=2 and r["bone"] and r["unchanged"] and r["metal"]>=1 and r["preserved"]==r["skin"]
        assert r["colours"]>100
        if style=="toon":assert r["converted"]>=1 and r["tex"]>=1 and r["norm"]>=1 and r["rough"]>=1
        else:assert r["converted"]==0
        results.append(r)
    assert results[0]["bone"]!=results[1]["bone"]
    assert results[1]["bone"]==results[2]["bone"]
    assert (out/"cel-early/preview.png").read_bytes()!=(out/"cel-bent/preview.png").read_bytes()
    assert not errors,errors
    browser.close()
print("PASS: imported real skinned/animated textured GLB, preserved source material and metal/normal map, actual cel frames.")
