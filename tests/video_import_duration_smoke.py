"""Actual Chromium import, layer placement and Save/Open of finite and streaming WebM."""
import base64
import os
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright


def fixtures():
    cmd = ["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
           "color=0x3695b3:s=96x54:r=10:d=1", "-an", "-c:v", "libvpx", "-f", "webm"]
    streamed = subprocess.check_output(cmd + ["-"])
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "normal.webm"
        subprocess.run(cmd + [str(path)], check=True)
        normal = path.read_bytes()
    return ["data:video/webm;base64," + base64.b64encode(x).decode() for x in (streamed, normal)]


def run(browser):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173") + "?window=duration-fixture", wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')", timeout=120000)
    page.evaluate("resizeComp(320,180); S.dur=3")
    sources = fixtures()
    result = page.evaluate("""async sources => {
      const names=['Streaming recording.webm','Ordinary footage.webm'];
      const files=await Promise.all(sources.map(async (src,i)=>new File([await(await fetch(src)).blob()],names[i],{type:'video/webm'})));
      // Observe the browser's actual initial metadata before invoking the app's import path.
      const initial=await Promise.all(files.map(f=>new Promise((resolve,reject)=>{
        const v=document.createElement('video'), url=URL.createObjectURL(f);
        v.preload='metadata'; v.onloadedmetadata=()=>{const d=String(v.duration);v.removeAttribute('src');v.load();URL.revokeObjectURL(url);resolve(d);};v.onerror=()=>reject(Error('Fixture did not decode'));v.src=url;
      })));
      const ids=await addAssets(files); if(ids.length!==2) throw Error('Missing asset');
      ids.forEach(id=>addImageLayer(id));
      const saved=await serialize(), p=JSON.parse(saved).project;
      window.__sources=sources;window.__ids=ids;window.__saved=saved;
      return {initial,durations:ids.map(id=>S.assets[id].dur),layerEnds:S.layers.map(l=>l.out),
        timeline:S.dur,sameBytes:ids.map((id,i)=>p.assets[id].src===sources[i]),converted:ids.map(id=>!!S.assets[id].converted)};
    }""", sources)
    assert result["initial"][0] == "Infinity", result
    assert result["initial"][1] == "1", result
    assert .85 <= result["durations"][0] <= 1.05 and result["durations"][1] == 1, result
    assert result["timeline"] == 3 and result["sameBytes"] == [True, True] and result["converted"] == [False, False], result
    assert all(.85 <= x <= 1.05 for x in result["layerEnds"]), result
    print("PASS: real streaming Infinity becomes finite; both sources remain byte-identical and no timeline inflation", result, flush=True)
    page.evaluate("loadText(__saved,'Duration check.rip')")
    page.wait_for_function("__ids.every(id=>VBLOB[id])", timeout=20000)
    saved = page.evaluate("""async ()=>{const p=JSON.parse(await serialize()).project;return {dur:p.dur,assets:__ids.map((id,i)=>[p.assets[id].dur,p.assets[id].src===__sources[i]])}}""")
    assert saved["dur"] == 3 and all(.85 <= a[0] <= 1.05 and a[1] for a in saved["assets"]), saved
    print("PASS: real project reload and subsequent Save keep finite durations and original video bytes", flush=True)
    # Make the import cross an actual document replacement while browser metadata is pending.
    changed = page.evaluate("""async src=>{
      const f=new File([await(await fetch(src)).blob()],'Late recording.webm',{type:'video/webm'});
      const pending=addVideoAsset(f);
      loadText(JSON.stringify({format:'riptide',version:3,project:{w:320,h:180,dur:3,bg:'#fff',assets:{},sounds:{},layers:[],audioTracks:[]}}),'Different project.rip');
      const id=await pending;
      return {id,assets:Object.keys(S.assets),name:projectName,blobs:Object.keys(VBLOB)};
    }""", sources[0])
    assert changed == {"id": None, "assets": [], "name": "Different project", "blobs": []}, changed
    print("PASS: a pending video import is not attached to a different project", flush=True)
    unreadable = page.evaluate("""async ()=> {
      const f=new File([new Uint8Array([1,3,5,7])],'Unreadable.webm',{type:'video/webm'});
      const id=await addVideoAsset(f);
      return {id,assets:Object.keys(S.assets),blobs:Object.keys(VBLOB),dur:S.dur};
    }""")
    assert unreadable == {"id": None, "assets": [], "blobs": [], "dur": 3}, unreadable
    print("PASS: unreadable video and failed conversion leave the current timeline and asset library intact", flush=True)
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
        try:
            run(browser)
        finally:
            browser.close()
