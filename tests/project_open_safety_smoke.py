"""Open malformed or failing documents without sacrificing the current project.

Real editor controls; all project/media inputs are generated test fixtures.
"""
import base64
import json
import os
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright


def fixture_video(color):
    # A seekable WebM contains its duration metadata (unlike an ffmpeg
    # streaming pipe), matching a normal imported movie.
    with tempfile.TemporaryDirectory(prefix="riptide-open-fixture-") as tmp:
        path = Path(tmp) / "video.webm"
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
            f"color={color}:s=32x32:r=5:d=1", "-c:v", "libvpx", "-an", str(path)
        ], check=True)
        raw = path.read_bytes()
    return "data:video/webm;base64," + base64.b64encode(raw).decode()


def fixture_sound():
    raw = subprocess.check_output([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
        "sine=frequency=440:sample_rate=24000:duration=1", "-c:a", "pcm_s16le", "-f", "wav", "-"
    ])
    return "data:audio/wav;base64," + base64.b64encode(raw).decode()


STATE = """() => ({
  project: JSON.stringify(S), hist:JSON.stringify(hist), hi, dirty,
  name:projectName, uid, time, sel, selClip, selKey,
  selKeys:JSON.stringify(selKeys), multi:[...multi].sort(), mode:S.mode||'video',
  versions:JSON.stringify(HistoryPanel.versions()),
  sameBlob:VBLOB[__oldVideo]===__oldBlob,
  sameSound:SND[__oldSound]===__oldAudio,
  sameHandle:fileHandle===__oldHandle,
  videoAvailable:!!VURL[__oldVideo],
  historicalImage:fromSnapshot(hist[hi])?.assets?.imageproof?.src===__oldImage,
  sameImage:S.assets.imageproof?.src===__oldImage,
  bigKeys:[...BIG.keys()].sort()
})"""



def assert_preserved(page, before):
    after = page.evaluate(STATE)
    diff = {}
    for k in before:
        if before[k] == after[k]:
            continue
        if k == "project":
            a, b = json.loads(before[k]), json.loads(after[k])
            fields = [x for x in set(a) | set(b) if a.get(x) != b.get(x)]
            detail = {"fields": fields}
            if "layers" in fields:
                detail["layerFields"] = [
                    {"id": x.get("id"), "fields": [f for f in set(x) | set(y) if x.get(f) != y.get(f)],
                     "props": [f for f in set(x.get("p",{})) | set(y.get("p",{})) if x.get("p",{}).get(f) != y.get("p",{}).get(f)]}
                    for x, y in zip(a.get("layers", []), b.get("layers", [])) if x != y
                ]
            diff[k] = detail
        elif k in ("hist", "versions"):
            a, b = json.loads(before[k]), json.loads(after[k])
            diff[k] = {"beforeCount": len(a), "afterCount": len(b), "firstDifferent": next((i for i, (x,y) in enumerate(zip(a,b)) if x != y), None)}
        elif k == "bigKeys":
            diff[k] = {"beforeCount":len(before[k]), "afterCount":len(after[k])}
        else:
            diff[k] = [before[k], after[k]]
    assert not diff, diff

def open_mock(page, text, name="Broken.rip", fail=True):
    page.evaluate("([text,name])=>{window.__openText=text; window.__openName=name;}", [text, name])
    page.locator("#open").dispatch_event("click")
    page.locator(".modal-wrap:not(.out) h3").filter(has_text="Discard unsaved changes?").wait_for(timeout=60000)
    page.locator(".modal-wrap:not(.out) [data-ok]").dispatch_event("click")
    if fail:
        page.locator(".modal-wrap:not(.out) h3").filter(has_text="Could not open file").wait_for(timeout=60000)
        error = page.locator(".modal-wrap:not(.out) p").inner_text()
        assert error
        page.locator(".modal-wrap:not(.out) [data-ok]").dispatch_event("click")
        return error
    page.wait_for_function("projectName === 'Replacement'", timeout=30000)


def document(**patch):
    return json.dumps({
        "format": "riptide", "version": 3,
        "project": {"w": 96, "h": 64, "dur": 2, "bg": "#ffffff", "layers": [], "assets": {}, "sounds": {}, "audioTracks": [], **patch}
    })


def run(browser):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');
      window.showOpenFilePicker=async()=>[{name:__openName,getFile:async()=>new File([__openText],__openName,{type:'application/x-riptide+json'})}];
    """)
    page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173") + "?window=open-safety-fixture", wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')", timeout=120000)
    red, blue, sound = fixture_video("red"), fixture_video("blue"), fixture_sound()
    page.evaluate("""async ([red,sound]) => {
      resizeComp(96,64); S.dur=3;
      // Media bytes are actual valid diagnostic fixtures. Seed their known
      // metadata directly; separate playback/import tests cover decoder
      // discovery, and this test should not wait indefinitely on a busy host.
      const v=await (await fetch(red)).blob();
      window.__oldVideo='fixture-old-video'; window.__oldBlob=v;
      VBLOB[__oldVideo]=v; VURL[__oldVideo]=URL.createObjectURL(v);
      S.assets[__oldVideo]={kind:'video',name:'Original movie.webm',w:32,h:32,dur:1}; addImageLayer(__oldVideo);
      window.__oldSound='fixture-old-sound'; window.__oldAudio=sound;
      SND[__oldSound]=sound; (S.sounds ||= {})[__oldSound]={name:'Original diagnostic tone.wav',dur:1}; addClip(__oldSound,0);
      const c=document.createElement('canvas'); c.width=96;c.height=64;const g=c.getContext('2d'), pixel=g.createImageData(96,64);let rand=17;
      for(let i=0;i<pixel.data.length;i++) {rand=(Math.imul(rand,1664525)+1013904223)>>>0;pixel.data[i]=i%4===3?255:rand>>>24;}g.putImageData(pixel,0,0);
      window.__oldImage=c.toDataURL(); if(__oldImage.length<8192)throw Error('Expected a large history asset');
      S.assets.imageproof={name:'Original image',src:__oldImage,w:96,h:64};addImageLayer('imageproof');
      const id=LIVE.ops.add_layer({type:'text',name:'Do not lose',props:{text:'Unsaved work',x:48,y:32,size:14}}).id;
      projectName='Precious project'; window.__oldHandle={name:'Precious project.rip'}; fileHandle=__oldHandle;
      HistoryPanel.saveVersion('Keep this version'); seek(.4); setSelection([id]); refresh(); setDirty(true);
    }""", [red, sound])
    before = page.evaluate(STATE)
    assert before["historicalImage"] and before["sameBlob"] and before["sameSound"] and before["bigKeys"]
    print("Original project and real media/history fixture prepared", flush=True)

    # This passed old loadText's shallow dimensions/layers check, then threw
    # in Pages.maxId AFTER replacing S and clearing all its original videos.
    detail = open_mock(page, document(pages=[None]))
    assert_preserved(page, before)
    print("PASS: malformed page rejected through actual Open; all current project/history/media state unchanged", detail, flush=True)
    for text in ['{broken', document(w=1000000000), document(layers=[None]),
                 document(assets={"bad": None}), document(audioTracks=[{"clips": None}])]:
        open_mock(page, text)
        assert_preserved(page, before)
    print("PASS: invalid JSON, unsupported canvas size and invalid layer/media/audio structure leave current work intact", flush=True)

    # Force a genuine renderer exception after a valid candidate has been
    # installed. This verifies rollback, not just upfront schema rejection.
    page.evaluate("""() => {
      window.__realRefresh=refresh; window.__failedRender=false;
      refresh=function(...a){ if(!__failedRender && S.layers.some(L=>L.name==='Renderer fails')) { __failedRender=true; throw Error('Synthetic renderer failure'); } return __realRefresh(...a); };
    }""")
    candidate = document(layers=[{"id": 91, "name": "Renderer fails", "type": "text", "p": {"text": "Candidate"}, "keys": {}}],
                         assets={"replacement": {"kind": "video", "name": "Replacement", "w": 32, "h": 32, "dur": 1, "src": blue}})
    detail = open_mock(page, candidate)
    page.evaluate("() => { refresh=__realRefresh; }")
    assert "Synthetic renderer failure" in detail and page.evaluate("__failedRender")
    assert_preserved(page, before)
    print("PASS: valid candidate with injected render error restores original editable project, exact Blob and sound bytes", flush=True)

    # A late error during version adoption occurs after resetHistory, so the
    # rollback must also preserve the exact previous undo and named versions.
    assert_preserved(page, before)
    page.evaluate("""() => {
      window.__realUnpack=HistoryPanel.unpack;
      HistoryPanel.unpack=function(d){ if(d?.list?.some(v=>v.name==='Fail during versions')) throw Error('Synthetic version adoption failure'); return __realUnpack(d); };
    }""")
    bad_version = json.loads(candidate)
    bad_version["project"]["layers"][0]["name"] = "Late candidate"
    bad_version["versions"] = {"list": [{"id": "late", "name": "Fail during versions", "at": 10, "snap": json.dumps(bad_version["project"])}]}
    detail = open_mock(page, json.dumps(bad_version))
    # Playwright invokes function-valued expressions; return void rather
    # than accidentally invoking unpack(undefined) and clearing versions.
    page.evaluate("() => { HistoryPanel.unpack=__realUnpack; }")
    assert "Synthetic version adoption failure" in detail, detail
    page.evaluate("Keep.save()")
    assert_preserved(page, before)
    print("PASS: failure after history reset rolls back exact undo steps, version, selection, playhead and media", flush=True)

    # A valid legacy raw .wob with old single-track audio must still replace
    # the document only on success; the new video is the new original bytes.
    valid = json.loads(document(
        layers=[{"id": 19, "name": "Replacement", "type": "text", "p": {"text": "Replacement"}, "keys": {}}],
        assets={"newmovie": {"kind": "video", "name": "New movie", "w": 32, "h": 32, "dur": 1, "src": blue}},
        audio={"name": "Legacy audio.wav", "dur": 1, "src": sound}
    ))["project"]
    open_mock(page, json.dumps(valid), name="Replacement.wob", fail=False)
    page.wait_for_function("!!VBLOB.newmovie && !VLOAD.newmovie", timeout=30000)
    assert page.evaluate("""async ([blue,sound]) => {
      const sid=Object.keys(S.sounds)[0];
      return S.layers.length===1 && S.layers[0].name==='Replacement' && !dirty && !S.audio && S.audioTracks.length===1
        && SND[sid]===sound && await readURL(VBLOB.newmovie)===blue && !VBLOB[__oldVideo] && !SND[__oldSound] && !IMG.imageproof && HistoryPanel.versions().length===0;
    }""", [blue, sound])
    assert not errors, errors
    print("PASS: successful legacy .wob Open replaces the correct project, decodes new media and migrates its old audio", flush=True)
    page.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
        try:
            run(browser)
        finally:
            browser.close()
