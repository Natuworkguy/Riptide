"""Real Chromium: direct playback ownership follows the active sequence/layer.

The fixture is an original solid-colour clip with a steady diagnostic audio tone,
generated locally. No user footage or sound is used.
"""
import base64
import os
import subprocess
from playwright.sync_api import sync_playwright


def fixture():
    raw = subprocess.check_output([
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=0x256d91:s=160x90:r=10:d=20",
        "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=20",
        "-c:v", "libvpx", "-c:a", "libopus", "-shortest", "-f", "webm", "-"
    ])
    return "data:video/webm;base64," + base64.b64encode(raw).decode()


def run(browser):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open', '1')")
    page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173") + "?window=video-life-fixture", wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')", timeout=120000)
    page.evaluate("""async src => {
      resizeComp(320,180); S.dur=25;
      const b=await (await fetch(src)).blob();
      const id=await addVideoAsset(new File([b],'Original test footage.webm',{type:'video/webm'}));
      if(!id) throw Error('Could not decode the fixture');
      addImageLayer(id);
      window.__asset=id; window.__videoLayer=S.layers.at(-1).id; window.__p1=Pages.current().id;
      seek(0);
    }""", fixture())
    page.locator("#play").dispatch_event("click")
    page.wait_for_function("playing && VEL[__videoLayer] && !VEL[__videoLayer].paused && !VEL[__videoLayer].muted && VEL[__videoLayer].currentTime > .2", timeout=20000)
    page.evaluate("window.__first = VEL[__videoLayer]")
    page.locator("#pagebtn").dispatch_event("click")
    page.locator(".pop:not(.out) .mitem").filter(has_text="New sequence").dispatch_event("click")
    state = page.evaluate("({p:S.page,playing,paused:__first.paused,muted:__first.muted,at:__first.currentTime,layers:S.layers.length})")
    assert state["playing"] and state["layers"] == 0 and state["paused"] and state["muted"], state
    page.wait_for_timeout(300)
    assert abs(page.evaluate("__first.currentTime") - state["at"]) < .12
    assert page.evaluate("!!VBLOB[__asset]")
    print("PASS: switching to empty sequence immediately pauses/mutes the old real video", flush=True)

    # The same source sequence, placed in the active sequence, must resume in
    # the nested compositor, muted at the decoder while its own mix plays.
    page.evaluate("window.__nestedVideo=()=>Object.entries(VEL).find(([key])=>key.startsWith('nest:'))?.[1]; Nest.place(__p1,0); seek(0)")
    page.wait_for_function("__nestedVideo() && !__nestedVideo().paused && __nestedVideo().muted && __nestedVideo().currentTime > .2", timeout=15000)
    page.wait_for_function("Nest.playingNow().some(x=>!x.paused && x.at>.15)", timeout=20000)
    # The software renderer may be busy while the mix is prepared; seek back
    # into the clip and wait for actual media-clock progress, not fixed wall time.
    page.evaluate("seek(1)")
    page.wait_for_function("playing && !__nestedVideo().paused && __nestedVideo().muted && __nestedVideo().currentTime>.5 && __nestedVideo().currentTime<10", timeout=15000)
    nested_at = page.evaluate("__nestedVideo().currentTime")
    page.wait_for_function("at => playing && !__nestedVideo().paused && __nestedVideo().muted && __nestedVideo().currentTime > at + .15", arg=nested_at, timeout=8000)
    assert page.evaluate("__first.paused && __first.muted && __nestedVideo()!==__first")
    page.evaluate("window.__oldNested=__nestedVideo()")
    print("PASS: nested source still decodes and advances silently; its separate mix is playing", flush=True)

    page.locator("#pagebtn").dispatch_event("click")
    page.locator(".pop:not(.out) .mitem[data-value='open:p1']").dispatch_event("click")
    page.wait_for_function("playing && !VEL[__videoLayer].paused && !VEL[__videoLayer].muted", timeout=10000)
    page.wait_for_timeout(900)
    assert page.evaluate("!VEL[__videoLayer].paused && !VEL[__videoLayer].muted && !Nest.playingNow().some(x=>!x.paused) && __oldNested.paused && !__oldNested.getAttribute('src')")
    page.evaluate("window.__removed = VEL[__videoLayer]; setSelection([__videoLayer])")
    page.keyboard.press("Delete")
    page.wait_for_function("!S.layers.some(L=>L.id===__videoLayer)", timeout=10000)
    removed = page.evaluate("({paused:__removed.paused,muted:__removed.muted,src:__removed.getAttribute('src'),cached:Object.values(VEL).includes(__removed),media:!!VBLOB[__asset]})")
    assert removed == {"paused": True, "muted": True, "src": None, "cached": False, "media": True}, removed
    print("PASS: removed direct decoder is disposed, while its source media stays available", flush=True)

    page.locator("#undo").dispatch_event("click")
    page.wait_for_function("S.layers.some(L=>L.id===__videoLayer) && VEL[__videoLayer] && VEL[__videoLayer]!==__removed && !VEL[__videoLayer].paused && !VEL[__videoLayer].muted", timeout=15000)
    page.locator("#play").dispatch_event("click")
    page.wait_for_function("!playing && VEL[__videoLayer].paused && VEL[__videoLayer].muted")
    assert not errors, errors
    page.close()
    print("PASS: Undo recreates the decoder from the retained source and Pause stops the new decoder", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"])
        try:
            run(browser)
        finally:
            browser.close()
