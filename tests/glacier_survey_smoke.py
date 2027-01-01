"""Actual editor controls, legacy setting, native job and exact relief parity."""
import os
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.glacier import height

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":960,"height":650})
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=glacier-"+str(uuid4()))
    page.wait_for_function("World.PRESETS.glacier && window.RiptideGlacierRelief && window.RiptideGlacierTexture && !document.body.classList.contains('booting')")
    page.evaluate("""()=>{resizeComp(160,90);S.layers=[];S.dur=4;const L=addWorld('glacier');L.p.ao=0;L.p.bloom=0;L.p.grain=0;time=0;window.surveyLayer=L;tab='props';sel=L.id;refresh();}""")
    assert page.evaluate("surveyLayer.p.glacierRelief")== "surveyed"
    page.wait_for_selector('[data-menu="glacierRelief"]')
    assert "Surveyed mountain relief" in page.locator('[data-menu="glacierRelief"]').inner_text()
    rows=page.evaluate("""()=>[[0,7],[30,-40],[160,-300],[0,-3000],[-500,100]].map(([x,z])=>[x,z,World.glacier.height(x,z,surveyLayer.p)])""")
    for x,z,h in rows:
        assert abs(float(height(x,z,{"peaks":930,"snow":55,"glacierRelief":"surveyed"}))-h)<1e-7,(x,z,h)
    job=page.evaluate("Native.describe(surveyLayer,state(surveyLayer,0),0,160,90,'draft')")
    assert job["world"]["glacierRelief"]=="surveyed"
    page.locator('[data-menu="glacierRelief"]').evaluate("(b)=>b.click()")
    page.get_by_text('Procedural valley',exact=True).last.evaluate("(b)=>b.click()")
    page.wait_for_function("surveyLayer.p.glacierRelief==='procedural'")
    assert page.evaluate("World.glacier.height(0,-1000,surveyLayer.p)")!=page.evaluate("World.glacier.height(0,-1000,{...surveyLayer.p,glacierRelief:'surveyed'})")
    page.evaluate("delete surveyLayer.p.glacierRelief;refresh()")
    assert "Procedural valley" in page.locator('[data-menu="glacierRelief"]').inner_text()
    print("PASS surveyed preset, actual inspector switch, legacy fallback, shared relief, native job",flush=True)
    b.close()
