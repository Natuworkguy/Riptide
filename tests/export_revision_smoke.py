"""Real editor + Flask encoder: a movie export must not silently mix edits.

All projects and temp export sessions here are synthetic and isolated by TMPDIR.
"""
import base64
import io
import os
from pathlib import Path
import tempfile
import zipfile
from PIL import Image
from playwright.sync_api import sync_playwright


def colors(page):
    url = page.evaluate("readURL(__result.blob)")
    raw = base64.b64decode(url.split(",", 1)[1])
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        return [Image.open(io.BytesIO(z.read(n))).convert("RGB").getpixel((32, 18))
                for n in sorted(z.namelist())]


def run(browser):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173") + "?window=export-revision-fixture", wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')", timeout=120000)
    page.evaluate("""() => {
      resizeComp(64,36); S.dur=2;
      window.__rect=LIVE.ops.add_layer({type:'rect',name:'Solid frame',props:{x:32,y:18,w:64,h:36,fill:'#ff0000',radius:0,strokeWidth:0}}).id;
      seek(.9); setSelection([__rect]);
      window.__opts={format:'png',fps:10,res:0,aspect:'canvas',fit:'fill',alpha:false,audio:false,start:0,end:.3,duration:.3,frames:3,quality:'high'};
      const own=window.fetch.bind(window);
      window.__other=own;
      window.fetch=async (path, opts) => {
        if (__holdFailure && typeof path==='string' && /\\/api\\/export\\/[^/]+\\/frame\\/1$/.test(path)) {
          __holdFailure=false; return new Response('Synthetic frame upload failure',{status:500});
        }
        const res=await own(path,opts);
        if(typeof path==='string' && /\\/api\\/export\\/[^/]+\\/frame\\/0$/.test(path)) {
          window.__job=path.split('/')[3];
          if(window.__hold) { __hold=false; await new Promise(ok=>window.__release=ok); }
        }
        return res;
      };
      window.__holdFailure=false;
      window.__start=async (agent=false) => {
        window.__done=false; window.__error=null; window.__result=null; window.__release=null;
        try { window.__result=await (agent?LIVE.ops.render_video({format:'png',fps:24,start:0,end:.125,resolution:0,name:'Agent proof',folder:window.__agentFolder}):runExport(__opts)); }
        catch(e) { window.__error=e.message; } finally { __done=true; }
      };
    }""")
    other = page.evaluate("async()=>await (await __other('/api/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({format:'png',fps:10,quality:'high'})})).json()")
    root = Path(tempfile.gettempdir()) / "riptide-exports"
    assert (root / other["id"]).is_dir()
    page.evaluate("""async other => { const c=document.createElement("canvas"); c.width=2;c.height=2; c.getContext("2d").fillRect(0,0,2,2); const b=await new Promise(ok=>c.toBlob(ok,"image/png")); await __other("/api/export/"+other.id+"/frame/0",{method:"POST",body:b}); }""", other)
    other_frame = (root / other["id"] / "f00000.png").read_bytes()
    page.evaluate("__hold=true; void __start()")
    page.wait_for_function("(!!__release && !!__job) || __done", timeout=60000)
    assert page.evaluate("!!__release"), page.evaluate("({error:__error,result:!!__result})")
    job = page.evaluate("__job")
    assert (root / job / "f00000.png").is_file()
    page.evaluate("""() => {
       LIVE.ops.update_layer({id:__rect,props:{fill:'#00ff00'}});
       seek(.7); setSelection([]);
       __release();
    }""")
    page.wait_for_function("__done", timeout=60000)
    if page.evaluate("!!__result"):
        # The old implementation reproducibly returns a red/green mixed zip.
        raise AssertionError(f"Export incorrectly returned mixed frames {colors(page)}; editor state={page.evaluate('({time,sel})')}")
    error = page.evaluate("__error")
    assert error and "changed" in error.lower(), error
    assert page.evaluate("Math.abs(time-.7)<.001 && sel===null && S.layers.find(L=>L.id===__rect).p.fill==='#00ff00'")
    assert not (root / job).exists() and (root / other["id"] / "f00000.png").read_bytes() == other_frame
    print("PASS: committed mid-upload edit cancels export; playhead, selection, edit and unrelated server job survive", flush=True)

    # A wrong cancellation token must not delete even a valid, extant job.
    assert page.evaluate("""async other => (await __other('/api/export/'+other.id,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:'not-owned'})})).status""", other) == 403
    assert (root / other["id"]).is_dir()
    assert page.evaluate("""async other => (await __other('/api/export/'+other.id,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:other.cancel_token})})).ok""", other)
    assert not (root / other["id"]).exists()
    print("PASS: server rejects wrong cancellation token and deletes only its matching temporary job", flush=True)

    page.evaluate("void __start()")
    page.wait_for_function("__done", timeout=60000)
    assert not page.evaluate("__error")
    assert colors(page) == [(0, 255, 0)] * 3
    assert page.evaluate("Math.abs(time-.7)<.001 && sel===null")
    print("PASS: retry makes three identical correct frames without changing the editor playhead", flush=True)

    # During a drag, a property can move before the pointer-up commits undo.
    page.evaluate("__hold=true; void __start()")
    page.wait_for_function("!!__release || __done", timeout=60000)
    assert page.evaluate("!!__release")
    job = page.evaluate("__job")
    page.evaluate("""() => { S.layers.find(L=>L.id===__rect).p.fill="#0000ff"; window.dispatchEvent(new PointerEvent("pointermove",{buttons:1})); __release(); }""")
    page.wait_for_function("__done", timeout=60000)
    assert page.evaluate("!!__error && !__result && S.layers.find(L=>L.id===__rect).p.fill==='#0000ff'")
    assert not (root / job).exists()
    page.evaluate("refresh()")
    print("PASS: uncommitted drag edit is also detected without serializing every idle render frame", flush=True)

    page.evaluate("__hold=true; void __start()")
    page.wait_for_function("!!__release", timeout=60000)
    job = page.evaluate("__job")
    page.evaluate("""() => {
      Pages.add({name:'Independent sequence'});
      window.__newLayer=LIVE.ops.add_layer({type:'text',name:'Keep this edit',props:{text:'Keep this edit'}}).id;
      seek(.45); setSelection([__newLayer]); __release();
    }""")
    page.wait_for_function("__done", timeout=60000)
    assert page.evaluate("!!__error && !__result && Pages.current().name==='Independent sequence' && sel===__newLayer && Math.abs(time-.45)<.001 && S.layers.some(L=>L.id===__newLayer)")
    assert not (root / job).exists()
    print("PASS: sequence change mid-upload aborts old export and preserves new sequence selection/playhead", flush=True)

    page.evaluate("__holdFailure=true; void __start()")
    page.wait_for_function("__done", timeout=60000)
    assert page.evaluate("!!__error && !__result")
    assert not (root / page.evaluate("__job")).exists()
    print("PASS: server upload failure also reclaims the exact incomplete job", flush=True)

    # Queued exports belong to the cut the user prepared. A mid-render edit
    # stops the queue instead of quietly exporting the remaining variants.
    page.evaluate("queueAdd(__opts); queueAdd(__opts); __hold=true; __release=null; window.__queueDone=false; void runQueue().finally(()=>__queueDone=true)")
    page.wait_for_function("!!__release || __queueDone", timeout=60000)
    assert page.evaluate("!!__release && !__queueDone")
    job = page.evaluate("__job")
    page.evaluate("LIVE.ops.update_layer({id:__newLayer,props:{text:'New edit'}}); __release()")
    page.wait_for_function("__queueDone", timeout=60000)
    assert page.evaluate("EXPORT_QUEUE.length===2") and not (root / job).exists()
    page.evaluate("EXPORT_QUEUE.splice(0)")
    page.locator(".modal-wrap:not(.out) [data-ok]").dispatch_event("click")
    print("PASS: changed cut stops the queue, with both unfinished versions still queued", flush=True)

    # The MCP tool used from Flash/agents calls the same guarded loop and still
    # returns the actual saved-file path and frame count on success.
    with tempfile.TemporaryDirectory(prefix="riptide-agent-proof-") as folder:
        page.evaluate("folder=>window.__agentFolder=folder", folder)
        page.evaluate("__hold=true; void __start(true)")
        page.wait_for_function("!!__release || __done", timeout=60000)
        assert page.evaluate("!!__release")
        job = page.evaluate("__job")
        page.evaluate("LIVE.ops.update_layer({id:__newLayer,props:{text:'Agent-side edit'}}); __release()")
        page.wait_for_function("__done", timeout=60000)
        assert page.evaluate("!!__error && !__result") and not list(Path(folder).iterdir()) and not (root / job).exists()
        page.evaluate("void __start(true)")
        page.wait_for_function("__done", timeout=60000)
        result = page.evaluate("__result")
        assert result and result["ok"] and result["frames"] == 3
        kept = Path(result["path"])
        assert kept.parent == Path(folder) and kept.is_file()
        with zipfile.ZipFile(kept) as z:
            assert len(z.namelist()) == 3
        print("PASS: MCP render_video aborts edited cuts without a file, then writes its requested file on retry", flush=True)

    # The exposure selected during async decoding/upload must stay the
    # editor's current cel, not the export frame's different drawing.
    page.evaluate("""() => {
      S.layers=[]; S.w=64;S.h=36;S.dur=2;
      for(const [id,color] of [["red-cel","#ff0000"],["blue-cel","#0000ff"]]){const c=document.createElement("canvas");c.width=64;c.height=36;const g=c.getContext("2d");g.fillStyle=color;g.fillRect(0,0,64,36);S.assets[id]={name:id,src:c.toDataURL(),w:64,h:36};}
      const L=makeLayer("image",{asset:"red-cel",x:32,y:18,w:64,h:36,radius:0,strokeWidth:0},"Two exposures");
      L.cels=[{t:0,asset:"red-cel"},{t:.1,asset:"blue-cel"}];window.__cel=L.id;seek(.9);setSelection([L.id]);refresh();
      __hold=true;void __start();
    }""")
    page.wait_for_function("!!__release || __done", timeout=60000)
    assert page.evaluate("!!__release && S.layers.find(L=>L.id===__cel).p.asset==='blue-cel' && Math.abs(time-.9)<.001")
    page.evaluate("__release()")
    page.wait_for_function("__done", timeout=60000)
    assert not page.evaluate("__error")
    assert colors(page)==[(255,0,0),(0,0,255),(0,0,255)]
    assert page.evaluate("S.layers.find(L=>L.id===__cel).p.asset==='blue-cel' && sel===__cel && Math.abs(time-.9)<.001")
    print("PASS: export exposes original red/blue cels correctly while keeping user's active blue cel", flush=True)
    assert not list(root.iterdir()), [p.name for p in root.iterdir()]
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
