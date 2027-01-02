"""Verify actual phone optics geometry and glTF material round-trip in Riptide.

Start a disposable server and set RIPTIDE_URL and RIPTIDE_CHROMIUM.
Optional OPTICS_OUTPUT directory captures real native/WebGL frames for review.
"""
import base64
import json
import os
from pathlib import Path
import struct
from io import BytesIO
from PIL import Image

from playwright.sync_api import sync_playwright

URL = os.getenv("RIPTIDE_URL", "http://127.0.0.1:5173")
OUT = os.getenv("OPTICS_OUTPUT")
BASELINE = os.getenv("OPTICS_BASELINE") == "1"
MACRO = os.getenv("OPTICS_MACRO") == "1"

def output(name, data):
    if OUT:
        out = Path(OUT)
        out.mkdir(parents=True, exist_ok=True)
        (out / name).write_bytes(base64.b64decode(data.split(",", 1)[-1]))

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),
        args=["--use-gl=angle", "--use-angle=swiftshader",
              "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width":1120,"height":800})
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL + "/?window=optics-smoke", wait_until="domcontentloaded")
    page.wait_for_function("typeof Native !== 'undefined' && !!World.custom.product")
    print("Editor loaded", flush=True)
    page.evaluate("""()=> {
      S.layers=[];S.assets={};S.w=320;S.h=208;time=0;
      const L=addWorld('studio'); Object.assign(L.p,{ground:'none',sky:'space',sunPower:0,render:'preview',
        grain:0,bloom:0,fringe:0,ao:0,exposure:0,dof:0,objects:[
        {id:'phone',name:'Original graphite handset',type:'product',kind:'handset', at:[0,0,0],finish:'satin',color:'#50545e',
          capFinish:'satin',cap:'#7b818d',text:'08:24'},
        {id:'camera',type:'camera',name:'Macro',at:[-.02,.126,-.22],lookAt:'phone',aim:.126,lens:95,dof:0},
        {id:'key',type:'softbox',at:[-.13,.21,-.13],aim:[-.014,.125,-.005],size:[.09,.23],power:125,body:false,panelVisible:false,color:'#fff4e9'},
        {id:'rim',type:'softbox',at:[.14,.15,-.045],aim:[-.014,.126,-.005],size:[.035,.14],power:60,body:false,panelVisible:false,color:'#e2e9ff'},
        {id:'fill',type:'softbox',at:[.005,.30,-.14],aim:[0,.12,0],size:[.16,.06],power:45,body:false,panelVisible:false,color:'#ffffff'}
      ],shots:[{t:0,cam:'camera'}]});World.ensureIds(L.p.objects);refresh();
    }""")
    if MACRO:
        page.evaluate("""()=>{const c=S.layers[0].p.objects.find(p=>p.id==='camera');Object.assign(c,{at:[-.013,.125,-.13],lookAt:'',turn:[0,180,0],lens:95});World.version++;refresh()}""")
    print("Scene prepared", flush=True)
    preview = page.evaluate("""()=>{const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),0,1);return c.toDataURL('image/png')}""")
    output("preview.png",preview)
    print("Preview rendered", flush=True)
    job = page.evaluate("""async()=>{const L=S.layers[0];return Native.describe(L,state(L,0),0,S.w,S.h,'final')}""")
    assert len(job["lights"]) == 3
    raw=base64.b64decode(job["glb"])
    length,tag=struct.unpack_from("<II",raw,12)
    assert tag == 0x4E4F534A
    model=json.loads(raw[20:20+length])
    if not BASELINE:
        nodes={n.get("name",""):n for n in model["nodes"]}
        assert all("Camera "+str(i) in nodes for i in (1,2,3)), nodes
        cover=[n for n in model["nodes"] if n.get("name","").startswith("Convex cover glass")]
        assert len(cover)==3, cover
        for n in cover:
            mesh=model["meshes"][n["mesh"]]
            primitive=mesh["primitives"][0]
            a=model["accessors"][primitive["attributes"]["POSITION"]]
            assert a["max"][2]-a["min"][2] > .0005, a # real curved depth
            material=model["materials"][primitive["material"]]
            assert material["extensions"]["KHR_materials_transmission"]["transmissionFactor"] == 1
            assert material["extensions"]["KHR_materials_ior"]["ior"] == 1.52
        for name in ("Machined barrel","Recessed inner collar","Aperture stop","Inner coated optic"):
            assert len([n for n in model["nodes"] if n.get("name","").startswith(name)])==3
        # Native-compatible texture maps, not unsupported bump-only shaders.
        materials=model["materials"]
        barrels=[n for n in model["nodes"] if n.get("name","").startswith("Machined barrel")]
        material_indices={model["meshes"][n["mesh"]]["primitives"][0]["material"] for n in barrels}
        assert len(material_indices)==1, "same finish must share its material"
        metal=materials[material_indices.pop()]
        assert "normalTexture" in metal and "metallicRoughnessTexture" in metal["pbrMetallicRoughness"]
        diffuser=nodes["Moulded flash diffuser"]
        dp=model["meshes"][diffuser["mesh"]]["primitives"][0]
        assert model["accessors"][dp["attributes"]["POSITION"]]["max"][2]-model["accessors"][dp["attributes"]["POSITION"]]["min"][2] > .0002
        assert "normalTexture" in materials[dp["material"]]
        normal_idx=metal["normalTexture"]["index"]
        normal_image=model["images"][model["textures"][normal_idx]["source"]]
        bv=model["bufferViews"][normal_image["bufferView"]]
        bin_offset=20+length+8
        off=bin_offset+bv.get("byteOffset",0)
        image=Image.open(BytesIO(raw[off:off+bv["byteLength"]])).convert("RGB")
        assert image.size==(192,192) and image.getextrema()[0][1]-image.getextrema()[0][0]>8
        for n in barrels:
            prim=model["meshes"][n["mesh"]]["primitives"][0]
            uv=model["accessors"][prim["attributes"]["TEXCOORD_0"]]
            assert uv["max"][0]-uv["min"][0]>10 and uv["max"][1]-uv["min"][1]>1
        # Polished chrome stays smooth and doesn't inherit the shared satin maps.
        polished=page.evaluate("""async()=>{const L=S.layers[0],p=L.p.objects.find(p=>p.id==='phone');p.capFinish='chrome';World.version++;return Native.describe(L,state(L,0),0,S.w,S.h,'final')}""")
        pb=base64.b64decode(polished["glb"]); pl=struct.unpack_from("<I",pb,12)[0]
        pm=json.loads(pb[20:20+pl])
        for n in pm["nodes"]:
            if n.get("name","").startswith("Machined barrel"):
                m=pm["materials"][pm["meshes"][n["mesh"]]["primitives"][0]["material"]]
                assert "normalTexture" not in m
        page.evaluate("""()=>{S.layers[0].p.objects.find(p=>p.id==='phone').capFinish='satin';World.version++;refresh()}""")
        saved=page.evaluate("()=>serialize()")
        page.evaluate("s=>loadText(s,'Optics test.rip')",saved)
        assert page.evaluate("S.layers[0].p.objects.find(p=>p.id==='phone').cap==='#7b818d'")
    if OUT:
        d=Path(OUT)
        (d/"scene.glb").write_bytes(raw)
        job.pop("glb")
        job["samples"]=32
        (d/"job.json").write_text(json.dumps(job))
    assert not errors, errors
    print("Product optics: actual preview + editable roundtrip +",len(model["meshes"]),"GLB meshes")
    browser.close()
