"""Real editor verification for the standalone checker, without a preset."""
import os
from uuid import uuid4
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=b.new_page(viewport={"width":1000,"height":680})
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=loop-"+str(uuid4()))
    page.wait_for_function("typeof LoopSeam!=='undefined'&&!document.body.classList.contains('booting')")
    assert page.evaluate("!COMMANDS.some(c=>/neon graphic loop/i.test(c.label)) && !LIVE.ops.make_neon_loop")
    page.evaluate("""()=>{resizeComp(320,180);S.layers=[];S.dur=4;const L=makeLayer('rect',{x:60,y:90,w:40,h:40,fill:'#da503e'},'Existing animation');window.testLoop=L;setKey(L,'x',0,60,'sineInOut');setKey(L,'x',2,260,'sineInOut');setKey(L,'x',4,60,'sineInOut');refresh();}""")
    before=page.evaluate("JSON.stringify(S)")
    r=page.evaluate("LIVE.ops.check_loop_seam({fps:30})")
    assert r["endpoint_matches"] and r["frame_count"]==120
    assert page.evaluate("JSON.stringify(S)")==before
    page.evaluate("setKey(testLoop,'x',4,180,'linear')")
    r=page.evaluate("LIVE.ops.check_loop_seam({fps:30})")
    assert not r["endpoint_matches"] and r["endpoint"]["mean"]>0
    page.evaluate("palette()")
    page.locator(".palette input").fill("Check loop seam")
    page.locator(".palette .pi").filter(has_text="Check loop seam").first.click()
    page.wait_for_selector(".loop-seam-check")
    page.locator("[data-loop-close]").click()
    print("PASS preset absent, checker still detects intact and broken animations, no project mutation")
    b.close()
