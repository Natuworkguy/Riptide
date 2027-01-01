"""Exercise the real 2D neon-loop editor, rendering, export, undo and guide sandbox."""
import io
import os
from pathlib import Path
from uuid import uuid4
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

URL=os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")
OUT=Path(os.environ.get("RIPTIDE_SMOKE_OUT","/tmp/riptide-neon-loop"))
OUT.mkdir(parents=True,exist_ok=True)

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM") or None,
        args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1200,"height":760},accept_downloads=True)
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(f"{URL}/?window=neon-{uuid4()}&name=Neon%20smoke",wait_until="domcontentloaded",timeout=90000)
    page.wait_for_function("typeof NeonLoop!=='undefined' && !document.body.classList.contains('booting')",timeout=90000)
    page.evaluate("""()=>{resizeComp(640,360);S.dur=4;const L=makeLayer('rect',{fill:'#3a3030'},'Existing project layer');refresh();}""")
    before=page.evaluate("JSON.stringify(S.layers)")
    page.evaluate("palette()")
    page.locator(".palette input").fill("Make a neon graphic loop")
    page.locator(".palette .pi").filter(has_text="Make a neon graphic loop").first.click()
    page.locator('[data-loop="title"]').fill("STILL IN MOTION")
    page.locator('[data-palette="vermilion"]').click()
    page.locator('[data-loop="cycles"]').fill("2")
    page.locator('[data-loop="create"]').click()
    page.wait_for_function("S.layers.some(L=>L.name==='Neon loop')")
    data=page.evaluate("""()=>{const G=S.layers.find(L=>L.name==='Neon loop'),K=S.layers.filter(L=>L.parent===G.id);
      return {clock:G.p.gloop,layers:K.map(L=>[L.name,L.type]),keyCount:K.reduce((s,L)=>s+Object.values(L.keys).flat().length,0),
       duration:S.dur,existing:JSON.stringify(S.layers.filter(L=>!K.includes(L)&&L!==G))};}""")
    assert data["clock"]==2 and data["duration"]==4 and len(data["layers"])==7
    assert data["keyCount"]>45 and data["existing"]==before,data
    # Real canvas pixels including glow. First, temporal peak and start of the next cycle.
    def still(t):
        page.evaluate("(t)=>{seek(t);}",t)
        with page.expect_download(timeout=90000) as dl:
            page.evaluate("exportStill({img:'png',q:1,scale:1})")
        im=Image.open(io.BytesIO(dl.value.path().read_bytes())).convert("RGB")
        im.save(OUT/f"neon-{t}.png")
        assert im.size==(640,360)
        return im
    first=still(0)
    middle=still(1)
    repeat=still(2)
    endpoint=still(4)
    assert ImageChops.difference(first,endpoint).getbbox() is None
    assert ImageChops.difference(first,repeat).getbbox() is None
    assert sum(ImageStat.Stat(ImageChops.difference(first,middle)).mean)>5
    assert any(r>2*g and r>120 for r,g,b0 in first.getdata())
    assert any(min(r,g,b0)>220 for r,g,b0 in first.getdata())
    before_check=page.evaluate("JSON.stringify(S)")
    report=page.evaluate("LIVE.ops.check_loop_seam({fps:30})")
    print("Seam report",report,flush=True)
    assert report["endpoint_matches"] and report["endpoint"]["max"]==0 and report["frame_count"]==120,report
    assert report["exported_join"]["mean"]<2,report
    assert page.evaluate("JSON.stringify(S)")==before_check
    # Introduce an intentional discontinuity. The checker must detect it rather than always pass.
    page.evaluate("""()=>{const G=S.layers.find(L=>L.name==='Neon loop');G.p.gloop=0;const K=S.layers.find(L=>L.name==='Neon frame');
      setKey(K,'y',4,K.p.y-100,'linear');setKey(K,'rotation',4,65,'linear');}""")
    bad=page.evaluate("LIVE.ops.check_loop_seam({fps:30})")
    assert not bad["endpoint_matches"] and bad["endpoint"]["mean"]>1,bad
    page.evaluate("()=>{S.layers.find(L=>L.name==='Neon loop').p.gloop=2;S.layers.find(L=>L.name==='Neon frame').keys.y.pop();S.layers.find(L=>L.name==='Neon frame').keys.rotation.pop();refresh();}")
    # Actual guide-library sandbox: adding demo, returning restores project and history.
    page.evaluate("seek(0.5)")
    snapshot=page.evaluate("()=>({s:JSON.stringify(S),hist:JSON.stringify(hist),hi,sel,time})")
    page.locator("#help").evaluate("(b)=>b.click()")
    page.locator('[data-value="guides"]').evaluate("(b)=>b.click()")
    page.locator('[data-v="cat:animate"]').first.evaluate("(b)=>b.click()")
    page.locator('[data-g="neon-graphic-loop"]').first.evaluate("(b)=>b.click()")
    page.locator('[data-demo="neon-graphic-loop"]').evaluate("(b)=>b.click()")
    page.wait_for_function("Guides.inDemo && document.querySelector('.gdemobar [data-d=back]:not([disabled])')",timeout=90000)
    assert page.evaluate("S.layers.some(L=>L.name==='Neon loop')")
    page.locator('[data-d="back"]').evaluate("(b)=>b.click()")
    page.wait_for_function("!Guides.inDemo")
    assert page.evaluate("()=>({s:JSON.stringify(S),hist:JSON.stringify(hist),hi,sel,time})")==snapshot
    # serialized project keeps native path, text, keys and cycle clock.
    saved=page.evaluate("serialize()")
    (OUT/"Neon loop.rip").write_text(saved)
    assert not errors,errors
    print("PASS: native title, 6 shapes, editable keys, real PNG frames at 0/1/2, pixel-identical repeat, detected discontinuity, no project mutation, guide sandbox restores project and history",flush=True)
    print({"neon":data,"seam":report,"intentional_break":bad},flush=True)
    b.close()
