"""Actual Chromium imported audio library sources, Save/Open and document isolation.

The fixture is an original diagnostic tone, not music or user data.
"""
import base64
import os
import subprocess
from playwright.sync_api import sync_playwright


def fixture():
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
        "sine=frequency=440:sample_rate=48000:duration=1", "-c:a", "pcm_s16le", "-f", "wav", "-"])
    return "data:audio/wav;base64," + base64.b64encode(raw).decode()


def run(browser):
    page = browser.new_page(viewport={"width":1280,"height":800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');
      window.__files=[];
      window.__handle = {name:'Audio library.rip',createWritable:async()=>{
        let data;return {write:async v=>{data=v;},close:async()=>{__files.push(data);},abort:async()=>{}};
      },getFile:async()=>new File([__files.at(-1)],'Audio library.rip')};
      window.showSaveFilePicker=async()=>__handle;
      window.showOpenFilePicker=async()=>[__handle];
    """)
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"?window=audio-library",wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    src = fixture()
    page.evaluate("""async src=>{
      const f=new File([await(await fetch(src)).blob()],'Original tone.wav',{type:'audio/wav'});
      await addAssets([f]); const c=allClips()[0][1]; window.__sid=c.sound; window.__cid=c.id;
    }""",src)
    page.keyboard.press("Delete")
    assert page.evaluate("allClips().length===0 && !!S.sounds[__sid] && !!SND[__sid]")
    assert page.locator("[data-rm-sound]").count() == 1
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("__files.length===1 && !savingProject")
    stored = page.evaluate("({sounds:Object.keys(JSON.parse(__files[0]).project.sounds),source:JSON.parse(__files[0]).project.sounds[__sid]?.src===SND[__sid]})")
    assert stored["source"] and len(stored["sounds"]) == 1, stored
    print("PASS: actual Save retains an unused original audio source after deleting its clip",flush=True)
    page.evaluate("window.__beforeOpen=S")
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("S!==__beforeOpen && projectName==='Audio library' && !!S.sounds[__sid] && !!SND[__sid] && !dirty")
    assert page.evaluate("SND[__sid]===JSON.parse(__files[0]).project.sounds[__sid].src")
    page.locator("[data-sound]").dispatch_event("click")
    assert page.evaluate("allClips().length===1 && allClips()[0][1].sound===__sid")
    page.keyboard.press("Delete")
    page.evaluate("HistoryPanel.saveVersion('Sound in library')")
    page.locator("[data-rm-sound]").dispatch_event("click")
    assert page.evaluate("!S.sounds[__sid] && !!SND[__sid]")
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("__files.length===2 && !savingProject")
    assert page.evaluate("!JSON.parse(__files[1]).project.sounds[__sid] && JSON.parse(__files[1]).versions.sounds[__sid]===SND[__sid]")
    page.evaluate("window.__beforeOpen=S")
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("S!==__beforeOpen && !dirty && HistoryPanel.versions().length===1 && !S.sounds[__sid]")
    page.evaluate("HistoryPanel.restore(HistoryPanel.versions()[0])")
    assert page.evaluate("!!S.sounds[__sid] && !!SND[__sid] && allClips().length===0")
    page.locator("[data-sound]").dispatch_event("click")
    assert page.evaluate("allClips().length===1")
    print("PASS: explicit source removal stays removed, named-version restore recovers original unused audio",flush=True)
    page.evaluate("seek(0); syncAudio(true)")
    page.evaluate("window.__oldAudio=CLIPEL.get(selClip)")
    assert page.evaluate("!!__oldAudio")
    page.locator("#new").dispatch_event("click")
    page.get_by_role("button",name="Discard",exact=True).dispatch_event("click")
    page.wait_for_function("projectName==='Untitled' && Object.keys(S.sounds).length===0")
    assert page.evaluate("!SND[__sid] && __oldAudio.paused && !__oldAudio.getAttribute('src') && !CLIPEL.size")
    changed=page.evaluate("""async src=>{
      const pending=addSound('Late.wav',src);
      loadText(JSON.stringify({format:'riptide',version:3,project:{w:320,h:180,dur:3,bg:'#fff',layers:[],assets:{},sounds:{},audioTracks:[]}}),'Other.rip');
      const result=await pending; return {result,sounds:Object.keys(S.sounds),sources:Object.keys(SND),tracks:S.audioTracks.length};
    }""",src)
    assert changed=={"result":None,"sounds":[],"sources":[],"tracks":0},changed
    print("PASS: actual New releases old original sound/decoder; pending import cannot attach to another project",flush=True)
    sid=page.evaluate("""async src=>{const c=await addSound('Undo source.wav',src); deleteClip(c.id); return c.sound;}""",src)
    page.locator("[data-rm-sound]").dispatch_event("click")
    assert page.evaluate("id=>!S.sounds[id] && !!SND[id]",sid)
    page.evaluate("Keep.save()")
    page.wait_for_timeout(1600)
    page.reload(wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    page.wait_for_function("id=>!S.sounds[id] && !!SND[id] && hi>0",arg=sid,timeout=30000)
    page.locator("#undo").dispatch_event("click")
    assert page.evaluate("id=>!!S.sounds[id] && !!SND[id]",sid)
    print("PASS: deliberately removed library audio is preserved only for browser recovery and Undo after reload",flush=True)
    assert not errors,errors
    page.close()


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        try: run(browser)
        finally: browser.close()
