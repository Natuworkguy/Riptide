"""Exercise Help > Guide library > Characters and people > Direct a person.

Start server.py in an isolated checkout. This test uses a fresh browser
context and throwaway window ID, never an existing user's project.
"""
import os
from uuid import uuid4

from playwright.sync_api import sync_playwright

URL = os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173")
STATE = """() => ({
  project: JSON.stringify(S), hist: JSON.stringify(hist), hi, time, dirty,
  sel, multi: [...multi], selKey, selKeys, selClip, tab, mode: S.mode || 'video'
})"""


def open_guide(page):
    # Dispatch the actual menu/button click handlers, without waiting for
    # software WebGL's first frame inside Playwright's click action.
    page.locator("#help").evaluate("(b) => b.click()")
    page.locator('[data-value="guides"]').evaluate("(b) => b.click()")
    page.locator('[data-v="cat:people"]').first.evaluate("(b) => b.click()")
    page.locator('[data-g="directions"]').first.evaluate("(b) => b.click()")
    page.locator('[data-demo="directions"]').evaluate("(b) => b.click()")


def main():
    with sync_playwright() as p:
        executable = os.environ.get("RIPTIDE_CHROMIUM")
        kwargs = {"executable_path": executable} if executable else {}
        browser = p.chromium.launch(**kwargs, args=[
            "--use-gl=angle", "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader", "--disable-dev-shm-usage",
        ])
        page = browser.new_page(viewport={"width": 1100, "height": 760})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        page.goto(f"{URL}/?window=guide-test-{uuid4()}&name=Guide%20test")
        page.wait_for_function("typeof Guides !== 'undefined' && typeof LIVE !== 'undefined'")
        page.wait_for_function("!document.body.classList.contains('booting')")
        print("Editor ready", flush=True)
        page.evaluate("""() => {
          resizeComp(320,180);
          const a = LIVE.ops.add_layer({type:'rect', name:'Keep me', props:{fill:'#ff3366'}}).id;
          const b = LIVE.ops.add_layer({type:'ellipse', name:'Keep me too', props:{fill:'#3399ff'}}).id;
          setSelection([a,b],b); seek(1.25); refresh(true,false);
        }""")
        page.evaluate("Promise.race([Keep.save(), new Promise(resolve=>setTimeout(resolve,1500))])")
        print("Fixture made", flush=True)
        before = page.evaluate(STATE)
        # Simulate a stuck WebKit autosave, which used to close the guide and
        # wait forever before creating the sandbox.
        page.evaluate("() => { window.realSave=Keep.save; Keep.save=()=>new Promise(()=>{}); }")
        open_guide(page)
        print("Watch the demo clicked", flush=True)
        page.wait_for_function("Guides.inDemo && document.querySelector('.gdemobar [data-d=back]:not([disabled])')", timeout=90000)
        page.wait_for_function("playing && time > 0", timeout=90000)
        result = page.evaluate("""() => {
          const L=S.layers.find(x=>x.type==='world'), actor=L?.p.objects.find(x=>x.name==='Ana'),
            cam=L?.p.objects.find(x=>x.type==='camera');
          return {title:document.querySelector('.gdemobar').innerText, duration:S.dur,
            beats:actor?.plan?.beats.map(x=>x.do), camera:cam?.lookAt===actor?.id && cam?.follow===actor?.id,
            shot:L?.p.shots[0].cam===cam?.id, frame:document.querySelector('#stage canvas')?.width};
        }""")
        assert result["beats"] == ["walk", "wave", "stroll", "phone", "run"], result
        assert result["camera"] and result["shot"], result
        assert result["duration"] >= 15 and "Direct a person" in result["title"], result
        page.locator('[data-d="replay"]').evaluate("(b)=>b.click()")
        if os.environ.get("RIPTIDE_GUIDE_SCREENSHOT"):
            page.screenshot(path=os.environ["RIPTIDE_GUIDE_SCREENSHOT"])
        page.locator('[data-d="back"]').evaluate("(b)=>b.click()")
        page.wait_for_function("!Guides.inDemo && !document.querySelector('.gdemobar')")
        assert page.evaluate(STATE) == before, (page.evaluate(STATE), before)
        page.evaluate("() => { Keep.save=window.realSave; }")
        page.evaluate("Promise.race([Keep.save(), new Promise(resolve=>setTimeout(resolve,1500))])")
        assert not errors, errors
        browser.close()
        print("Guide demo: stalled autosave, real 3D actor, playback, replay and exact restoration passed.", result)


if __name__ == "__main__":
    main()
