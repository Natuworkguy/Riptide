"""Real editor model import in Model mode and final native render.

Use an isolated server and a fixture directory with separate case.gltf,
case.bin, color.png, case.fbx, part.stl (small original models).
The fixture generator is described in docs/MODEL_IMPORT.md.
"""
import base64
import io
import json
import os
from pathlib import Path
import struct
from PIL import Image
from playwright.sync_api import sync_playwright

URL=os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")
FIX=Path(os.environ["RIPTIDE_MODEL_IMPORT_FIXTURES"]).resolve()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":1200,"height":800})
    page.add_init_script("sessionStorage.setItem('riptide.open','1');localStorage.setItem('riptide.remote3d','off')")
    errors=[];failed=[]
    page.on("pageerror",lambda e:errors.append(e.stack or str(e)))
    page.on("requestfailed",lambda req:failed.append(req.url))
    page.goto(URL+"/?window=model-import-test",wait_until="domcontentloaded",timeout=90000)
    page.wait_for_function("typeof Modeler!=='undefined' && typeof Library!=='undefined' && typeof ModelImport!=='undefined'")
    page.evaluate("""()=>{S.layers=[];S.assets={};S.w=320;S.h=240;
      LIVE.ops.add_layer({type:'rect',name:'Keep timeline',props:{fill:'#161618'}});
      setMode('model');
      // Exercise the very file input called by the command and cube menu.
      modelInput.id='test-model-input';modelInput.style.display='none';document.body.append(modelInput);
    }""")
    page.wait_for_function("Modeler.on && SceneEd.layer===S.model",timeout=60000)
    assert page.evaluate("modelInput.multiple && modelInput.accept.includes('.fbx') && modelInput.accept.includes('.stl')")
    picker=page.locator("#test-model-input")
    picker.set_input_files([str(FIX/x) for x in ["case.gltf","case.bin","color.png"]])
    page.wait_for_function("""()=>S.model.p.objects.some(p=>S.assets[p.asset]?.format==='gltf' && World.modelInfo(p.asset)?.loaded)""",timeout=150000)
    result=page.evaluate("""()=>{const p=S.model.p.objects.find(p=>S.assets[p.asset]?.format==='gltf'),a=S.assets[p.asset],g=World.modelGroup(p.asset);
      let tex=false;g.traverse(n=>{if(n.isMesh&&n.material?.map?.image)tex=true});
      const doc=JSON.parse(atob(a.src.split(',')[1]));
      return {id:p.asset,tex,clips:World.clipsOf(p.asset),embedded:doc.buffers.every(b=>b.uri.startsWith('data:'))&&doc.images.every(i=>i.uri.startsWith('data:')),
        count:Object.keys(S.assets).length,layers:S.layers.map(l=>l.name),selected:SceneEd.selected?.id===p.id};
    }""")
    assert result["tex"] and result["clips"] and result["embedded"] and result["selected"],result
    assert result["count"]==1 and result["layers"]==["Keep timeline"],result
    print("Split glTF placed on Model grid with texture+animation, timeline unchanged",errors,flush=True)
    picker.set_input_files([str(FIX/"part.stl"),str(FIX/"case.fbx")])
    page.wait_for_function("""()=>['stl','fbx'].every(f=>S.model.p.objects.some(p=>S.assets[p.asset]?.format===f&&World.modelInfo(p.asset)?.loaded))""",timeout=150000)
    info=page.evaluate("""()=>{const p=S.model.p.objects.find(p=>S.assets[p.asset]?.format==='stl');
      const g=World.modelGroup(p.asset),size=new RiptideThree.Box3().setFromObject(g).getSize(new RiptideThree.Vector3());
      return {size:size.toArray(),assets:Object.values(S.assets).map(a=>a.format),layers:S.layers.map(l=>l.name)};}""")
    assert all(abs(a-b)<1e-5 for a,b in zip(info["size"],[.1,.03,.05])),info
    assert sorted(info["assets"])==["fbx","gltf","stl"] and info["layers"]==["Keep timeline"],info
    print("FBX and real-size STL imported together",errors,flush=True)
    saved=page.evaluate("()=>serialize()")
    page.evaluate("s=>loadText(s,'Imported models.rip')",saved)
    page.wait_for_function("S.model.p.objects.length===3")
    # Actual native export of the imported textured model in a new video
    # world; keep the workshop geometry and project separately editable.
    png=page.evaluate("""async()=> {
      setMode('video'); const id=Object.keys(S.assets).find(k=>S.assets[k].format==='gltf');
      const L=addWorld('studio');Object.assign(L.p,{sky:'studio',ground:'none',render:'preview',
       grain:0,bloom:0,ao:0,dof:0,objects:[{id:'product',type:'model',asset:id,at:[0,0,0]},
        {id:'cam',type:'camera',at:[.4,.33,.6],lookAt:'product',aim:.15,lens:52,dof:0},
        {id:'key',type:'softbox',at:[.6,.8,.6],aim:[0,.15,0],size:[.4,.4],power:150,body:false,panelVisible:false}],
       shots:[{t:0,cam:'cam'}]});World.ensureIds(L.p.objects);World.version++;refresh();await World.loaded(0);
      const job=await Native.describe(L,state(L,0),0,320,240,'draft',true);job.samples=8;
      if (!job.glb?.byteLength) throw new Error('imported model did not export geometry');
      const glb=Array.from(new Uint8Array(job.glb.slice(0,20)));
      await Native.askStatus();const r=await Native.ask(job);
      return {image:r.img.src,glb,bytes:job.glb.byteLength,models:S.model.p.objects.length};
    }""")
    assert bytes(png["glb"][:4])==b"glTF" and png["bytes"]>1000 and png["models"]==3,png
    raw=base64.b64decode(png["image"].split(",",1)[-1])
    im=Image.open(io.BytesIO(raw)).convert("RGB")
    colors=im.getcolors(im.width*im.height)
    assert len(colors)>100, len(colors)
    if os.getenv("MODEL_IMPORT_SMOKE_OUT"):
        im.save(os.environ["MODEL_IMPORT_SMOKE_OUT"])
    print("Reopened packed project; native GLB render",png["bytes"],"bytes,",len(colors),"colors",errors,flush=True)
    # A missing resource must not add a partial model or unrelated texture.
    before=page.evaluate("Object.keys(S.assets).length")
    picker.set_input_files([str(FIX/"case.gltf")])
    page.wait_for_function("document.body.innerText.includes('Missing') && document.body.innerText.includes('case.bin')",timeout=60000)
    assert page.evaluate("Object.keys(S.assets).length")==before
    assert not errors,errors
    print("PASS actual model input, Model grid, multi-file texture/animation, FBX, STL scale, reopen, final native render, missing-file rejection",flush=True)
    browser.close()
