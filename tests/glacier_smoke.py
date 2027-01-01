"""End-to-end editable glacier preset, rendered export, native parity and guide restore."""
import json
import os
from pathlib import Path
from uuid import uuid4
import numpy as np
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from native.glacier import height

OUT=Path(os.getenv("RIPTIDE_SMOKE_OUT","/tmp/riptide-glacier"))
OUT.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1000,"height":680},accept_downloads=True)
    errs=[]
    page.on("pageerror",lambda e:(errs.append(str(e)),print("PAGE ERROR",e,flush=True)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=glacier-"+str(uuid4()))
    print("Page loaded",flush=True)
    page.wait_for_function("typeof World!=='undefined'&&World.PRESETS.glacier&&!document.body.classList.contains('booting')")
    print("Editor ready",flush=True)
    page.evaluate("()=>{resizeComp(320,180);S.layers=[];S.dur=6;const L=addWorld('glacier');window.glacierLayer=L;time=0;L.p.ao=0;L.p.bloom=0;refresh();}")
    print("Glacier added",flush=True)
    def save_frame(name,t):
        page.evaluate("t=>{time=t;refresh(false,false)}",t)
        with page.expect_download(timeout=120000) as dl:
            page.evaluate("exportStill({img:'png',q:1,scale:1})")
        im=Image.open(dl.value.path()).convert("RGB")
        assert im.size==(320,180)
        im.save(OUT/(name+".png"))
        print("Exported",name,flush=True)
        return im
    im0=save_frame("ice-close",0)
    im1=save_frame("mountain-reveal",5.8)
    assert ImageChops.difference(im0,im1).getbbox()
    rows=page.evaluate("""()=>{let p=World.PRESETS.glacier.p;return [[0,7],[.2,4],[-1,-10],[30,-40],[160,-300],[-500,100]].map(([x,z])=>[x,z,World.glacier.height(x,z,p)]);}""")
    for x,z,h in rows:
        assert abs(float(height(x,z,{"peaks":930,"snow":55,"glacierRelief":"surveyed"}))-h)<1e-7,(x,z,h)
    job=page.evaluate("Native.describe(glacierLayer,state(glacierLayer,5.8),5.8,320,180,'draft')")
    assert job["world"]["ground"]=="glacier" and job["world"]["glacierRelief"]=="surveyed" and job["camera"]["pos"][1]>0
    (OUT/"native-job.json").write_text(json.dumps(job))
    saved=page.evaluate("serialize()")
    (OUT/"Glacier ascent.rip").write_text(saved)
    page.evaluate("txt=>loadText(txt,'Glacier ascent.rip')",saved)
    page.wait_for_function("S.layers.some(l=>l.p.ground==='glacier')")
    before=page.evaluate("JSON.stringify(S)")
    page.locator("#help").evaluate("(b)=>b.click()")
    page.locator('[data-value="guides"]').evaluate("(b)=>b.click()")
    page.locator('[data-v="cat:three"]').first.evaluate("(b)=>b.click()")
    page.locator('[data-g="glacier-ascent"]').first.evaluate("(b)=>b.click()")
    page.locator('[data-demo="glacier-ascent"]').evaluate("(b)=>b.click()")
    page.wait_for_function("Guides.inDemo && document.querySelector('.gdemobar [data-d=back]:not([disabled])')",timeout=90000)
    assert page.evaluate("S.layers.some(l=>l.p.ground==='glacier')")
    page.locator('[data-d="back"]').evaluate("(b)=>b.click()")
    page.wait_for_function("!Guides.inDemo")
    assert page.evaluate("JSON.stringify(S)")==before
    assert not errs,errs
    print("PASS: real PNG exports, shared terrain equation, native job, editable project and guide restore",flush=True)
    b.close()
