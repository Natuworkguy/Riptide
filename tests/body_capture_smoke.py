"""Disposable editor smoke: actual guide demo and motion capture inspector."""
import os
from uuid import uuid4
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":1100,"height":760})
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"/?window=motion-"+str(uuid4()))
    page.wait_for_function("typeof MotionCapture !== 'undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""() => { resizeComp(320,180); LIVE.ops.add_layer({type:'rect',name:'Keep me'}); refresh(); }""")
    before=page.evaluate("JSON.stringify(S)")
    page.locator("#help").evaluate("(b)=>b.click()")
    page.locator('[data-value="guides"]').evaluate("(b)=>b.click()")
    page.locator('[data-v="cat:people"]').first.evaluate("(b)=>b.click()")
    page.locator('[data-g="phone-motion"]').first.evaluate("(b)=>b.click()")
    page.locator('[data-demo="phone-motion"]').evaluate("(b)=>b.click()")
    page.wait_for_function("Guides.inDemo && document.querySelector('.gdemobar [data-d=back]:not([disabled])')",timeout=90000)
    assert page.evaluate("S.layers.find(x=>x.type==='world').p.objects.find(x=>x.name==='Motion study').poseKeys.length")==25
    page.locator('[data-d="back"]').evaluate("(b)=>b.click()")
    page.wait_for_function("!Guides.inDemo")
    assert page.evaluate("JSON.stringify(S)")==before
    print("Guide playback and original project restored",flush=True)
    page.evaluate("""() => {
      S.dur=5;const id=LIVE.ops.add_world({scene:'studio'}).id,L=S.layers.find(x=>x.id===id);
      const actor={type:'toon',name:'Test rig',at:[0,0,0],height:1.7};
      L.p.objects=[actor];World.ensureIds(L.p.objects);L.out=5; refresh();
      SceneEd.open(L);SceneEd.select(actor.id);
    }""")
    page.wait_for_selector('[data-capture="example"]',timeout=90000)
    page.locator('[data-capture="example"]').evaluate("(b)=>b.click()")
    page.wait_for_selector('[data-capture="apply"]')
    assert page.evaluate("SceneEd.selected.poseKeys===undefined")
    assert page.locator('svg[aria-label^="Retargeted skeleton"]').count()==1
    page.locator('[data-capture="apply"]').evaluate("(b)=>b.click()")
    page.wait_for_function("SceneEd.selected.poseKeys?.length===25")
    print("Retargeted preview, explicit apply and 25 stored keys passed",flush=True)
    first=page.evaluate("JSON.stringify(SceneEd.selected.poseKeys)")
    # Existing pose animation never changes until the replacement is approved.
    page.locator('[data-capture="example"]').evaluate("(b)=>b.click()")
    page.locator('[data-capture="apply"]').evaluate("(b)=>b.click()")
    page.wait_for_selector('.modal-wrap [data-c]')
    page.locator('.modal-wrap [data-c]').last.evaluate("(b)=>b.click()")
    assert page.evaluate("JSON.stringify(SceneEd.selected.poseKeys)")==first
    page.evaluate("undoRedo(-1)")
    assert page.evaluate("!S.layers.flatMap(l=>l.p.objects||[]).find(x=>x.name==='Test rig').poseKeys")
    print("Replacement confirmation/cancel and project undo passed",flush=True)
    browser.close()
