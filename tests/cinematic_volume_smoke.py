"""Real editor smoke: launch server.py, then run with Playwright Chromium.

Tests the actual world render/still exporter (not a shader-text fixture), editable
window geometry, a camera move, open-window vs mullions, and .rip roundtrip.
"""
import os
from pathlib import Path
from io import BytesIO
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

URL = os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173")


def run(browser):
    page = browser.new_page(viewport={"width": 1200, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda c: errors.append(c.text) if "Shader Error" in c.text or "VALIDATE_STATUS" in c.text else None)
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_function("typeof SceneEd !== 'undefined' && typeof World.volumePass === 'function'")
    page.evaluate("""() => {
        S.layers=[]; S.w=640; S.h=360; S.dur=2; time=0;
        const L=addWorld('cinema');
        // Retain a reference to the production pass to check actual hardware shadow-map binding.
        const configure=World.configureVolume;
        World.configureVolume=(pass,...args)=>{ window.testVolume=pass; configure(pass,...args); };
        Object.assign(L.p,{volume:0,bloom:0,grain:0,ao:0,fringe:0}); refresh();
    }""")
    out = Path(os.environ["RIPTIDE_SMOKE_OUT"]) if "RIPTIDE_SMOKE_OUT" in os.environ else None
    if out:
        out.mkdir(parents=True, exist_ok=True)

    def render(name):
        with page.expect_download(timeout=120000) as item:
            page.evaluate("exportStill({img:'png',q:1,scale:1})")
        data = item.value.path().read_bytes()
        if out:
            item.value.save_as(out / (name + ".png"))
        im = Image.open(BytesIO(data)).convert("RGB")
        assert im.size == (640, 360)
        assert ImageStat.Stat(im).stddev[0] > 8, "empty/flat render"
        return im

    off = render("mist-off")
    page.evaluate("()=>{S.layers[0].p.volume=56; refresh();}")
    on = render("mist-on")
    assert page.evaluate("testVolume.uniforms.uSpotOn.value === 1"), "No true practical shadow map"
    assert ImageStat.Stat(ImageChops.difference(off, on)).mean[0] > 1
    # Actual geometry, not a change to radial rays. The light remains fixed.
    page.evaluate("""()=>{S.layers[0].p.objects=S.layers[0].p.objects.filter(o=>!o.id.startsWith('mullion')&&!o.id.startsWith('transom')); refresh();}""")
    clear = render("mist-without-grid")
    assert ImageStat.Stat(ImageChops.difference(on, clear)).mean[0] > .7, "No response to real scene geometry"
    # Restore the original arrangement; save and reopen, then camera key.
    page.evaluate("()=>{applyWorld(S.layers[0],'cinema'); Object.assign(S.layers[0].p,{bloom:0,grain:0,ao:0,fringe:0}); refresh();}")
    saved = page.evaluate("serialize()")
    if out:
        (out / "Cinematic window study.rip").write_text(saved)
    page.evaluate("s=>loadText(s,'Cinematic window study.rip')", saved)
    assert page.evaluate("S.layers[0].p.volume === 56")
    page.evaluate("()=>{time=1.4; refresh();}")
    moving = render("mist-camera-moved")
    assert ImageStat.Stat(ImageChops.difference(on, moving)).mean[0] > .8
    assert not errors, errors
    print("PASS: real editable world, shadow-map-backed practical volume, grid responds, native still download, .rip roundtrip, animated camera.")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
        try:
            run(browser)
        finally:
            browser.close()
