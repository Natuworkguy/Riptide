"""Exercise real project save/reopen with delayed, failing, and concurrent file I/O.

Uses browser-controlled file handles only; no personal data or files are touched.
A tiny original color video is generated locally for embedded media.
"""
import base64
import os
import subprocess
from playwright.sync_api import sync_playwright
import json


def fixture(color):
    raw = subprocess.check_output([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
        f"color={color}:s=32x32:r=5:d=0.4", "-c:v", "libvpx", "-an", "-f", "webm", "-"
    ])
    return "data:video/webm;base64," + base64.b64encode(raw).decode()


def run(browser):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""
      sessionStorage.setItem('riptide.open', '1');
      window.__io = { pick: 0, open: 0, saves: [], failures: 0, aborts: 0, delay: true };
      window.showSaveFilePicker = async opts => {
        __io.pickerOptions = opts;
        const name = __io.nextName || 'First.rip'; __io.pick++;
        return {name, createWritable: async () => {
          __io.open++;
          let data; return {
            write: async value => {
              data = value;
              if (__io.delay) await new Promise(ok => { __io.release = ok; });
              if (__io.fail) { __io.failures++; throw new Error('Disk full'); }
            },
            close: async () => __io.saves.push({name, data}),
            abort: async () => { __io.aborts++; }
          };
        }};
      };
    """)
    page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173") + "?window=save-smoke", wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')", timeout=120000)
    page.locator("#top .tools [data-add=text]").dispatch_event("click")
    assert page.evaluate("dirty")
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("!!__io.release")
    page.locator("#top .tools [data-add=text]").dispatch_event("click")
    page.locator("#save").dispatch_event("click")
    page.locator("#new").dispatch_event("click")
    page.wait_for_function("document.querySelector('#status').textContent.includes('Wait for')")
    assert page.evaluate("__io.pick === 1 && __io.open === 1 && S.layers.length === 2")
    assert page.evaluate("__io.pickerOptions.excludeAcceptAllOption && JSON.stringify(__io.pickerOptions.types).includes('.rip') && !JSON.stringify(__io.pickerOptions.types).includes('.swf')")
    page.evaluate("__io.release(); delete __io.release; __io.delay = false")
    page.wait_for_function("!savingProject && __io.saves.length === 1")
    assert page.evaluate("JSON.parse(__io.saves[0].data).project.layers.length === 1 && S.layers.length === 2 && dirty")
    assert page.locator("#docstate").inner_text() == "Edited"
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("__io.saves.length === 2 && !savingProject")
    assert page.evaluate("!dirty && JSON.parse(__io.saves[1].data).project.layers.length === 2 && __io.pick === 1")
    print("PASS: actual Save, edits while saving, duplicate Save and New blocked, next Save writes newest edit", flush=True)

    page.evaluate("""() => {
      __io.nextName = 'Failed.rip'; __io.fail = true;
      newLayer('text');
    }""")
    page.evaluate("save(true)")
    assert page.evaluate("dirty && __io.aborts === 1 && projectName === 'First' && fileHandle.name === 'First.rip'")
    assert page.get_by_text("Could not save", exact=True).is_visible()
    page.evaluate("UI.close(); __io.fail = false")
    # A canceled Save As must also keep the original file.
    page.evaluate("""async () => {
      const pick = showSaveFilePicker;
      window.showSaveFilePicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
      await save(true); window.showSaveFilePicker = pick;
    }""")
    assert page.evaluate("dirty && projectName === 'First' && fileHandle.name === 'First.rip'")
    page.evaluate("save(false)")
    assert page.evaluate("!dirty && __io.saves.at(-1).name === 'First.rip'")
    print("PASS: failed and canceled Save As keep the original destination and edits; failed write aborted", flush=True)

    # A realistic pair of embedded assets. Delay actual FileReader so an edit
    # can remove the second video while the first is being encoded.
    red, blue = fixture("red"), fixture("blue")
    page.evaluate("""async ([red, blue]) => {
      for (const [id, src] of [['red', red], ['blue', blue]]) {
        const b = await (await fetch(src)).blob();
        VBLOB[id] = b; VURL[id] = URL.createObjectURL(b);
        S.assets[id] = {kind:'video', name:id, w:32, h:32, dur:0.4};
      }
      refresh();
      HistoryPanel.saveVersion('Both clips');
      const read = FileReader.prototype.readAsDataURL;
      FileReader.prototype.readAsDataURL = function(blob) {
        if (!window.__heldRead) { window.__heldRead = () => read.call(this, blob); return; }
        read.call(this, blob);
      };
      window.__restoreReader = () => { FileReader.prototype.readAsDataURL = read; };
    }""", [red, blue])
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("!!window.__heldRead")
    page.locator('[data-rm="blue"]').dispatch_event("click")
    page.evaluate("""() => {
      HistoryPanel.saveVersion('Only red');
      __restoreReader(); __heldRead();
    }""")
    page.wait_for_function("!savingProject")
    assert page.evaluate("""([red, blue]) => {
      const saved = JSON.parse(__io.saves.at(-1).data);
      return saved.project.assets.red.src === red && saved.project.assets.blue.src === blue
          && saved.versions.list.map(v=>v.name).join(',') === 'Both clips'
          && dirty && !S.assets.blue;
    }""", [red, blue])
    assert page.evaluate("!!VBLOB.blue")
    page.evaluate("VBLOB.unreferenced = VBLOB.red; VURL.unreferenced = URL.createObjectURL(VBLOB.red); tidyVideoCaches()")
    assert page.evaluate("!!VBLOB.blue && !VBLOB.unreferenced && !VURL.unreferenced")
    page.evaluate("save(false)")
    assert page.evaluate("""blue => {
      const saved = JSON.parse(__io.saves.at(-1).data);
      return !saved.project.assets.blue && saved.versions.videos.blue === blue;
    }""", blue)
    page.evaluate("HistoryPanel.restore(HistoryPanel.versions().find(v=>v.name==='Both clips'))")
    assert page.evaluate("!!S.assets.blue && !!VBLOB.blue")
    print("PASS: complete save snapshot during edits; removed media still available to named versions", flush=True)

    # Reopen a saved project whose embedded movie fetch has not finished yet.
    # An immediate Save must include its bytes, not silently drop the footage.
    page.evaluate("""([red, blue]) => {
      const baseFetch = window.fetch.bind(window); window.__releaseVideo = {};
      window.fetch = (src, ...args) => {
        if (src === red || src === blue) return new Promise(ok => { __releaseVideo[src] = () => ok(baseFetch(src, ...args)); });
        return baseFetch(src, ...args);
      };
      const data = src => JSON.stringify({format:'riptide', version:3, project:{
        w:64,h:64,dur:1,layers:[],assets:{same:{kind:'video',name:'tiny',w:32,h:32,dur:0.4,src}},sounds:{},audioTracks:[]
      }});
      loadText(data(red), 'Red.rip', fileHandle);
      window.__projectWith = data;
    }""", [red, blue])
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("!savingProject")
    assert page.evaluate("(red) => JSON.parse(__io.saves.at(-1).data).project.assets.same.src === red", red)
    page.evaluate("blue => loadText(__projectWith(blue), 'Blue.rip', fileHandle)", blue)
    # Keep (the actual IndexedDB autosave) is also allowed to run mid-decode.
    page.evaluate("Keep.save()")
    page.evaluate("red=>__releaseVideo[red]()", red)
    page.wait_for_timeout(250)
    assert page.evaluate("(blue)=>VLOAD.same?.src === blue && !VBLOB.same", blue)
    page.evaluate("blue=>__releaseVideo[blue]()", blue)
    page.wait_for_function("!!VBLOB.same && !VLOAD.same")
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("!savingProject")
    assert page.evaluate("(blue) => JSON.parse(__io.saves.at(-1).data).project.assets.same.src === blue", blue)
    print("PASS: immediate Save after Open preserves pending footage; superseded source cannot replace newer project video", flush=True)
    page.evaluate("red => loadText(__projectWith(red), 'Pending.rip', fileHandle)", red)
    assert page.evaluate("!!VLOAD.same && !VBLOB.same")
    page.evaluate("Keep.save()")
    page.reload(wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')", timeout=120000)
    page.wait_for_function("projectName === 'Pending' && !!VBLOB.same", timeout=30000)
    assert page.evaluate("async red => JSON.parse(await serialize()).project.assets.same.src === red", red)
    assert page.evaluate("Object.keys(VBLOB).every(id => id === 'same')")
    print("PASS: reload restores the project despite interrupted embedded video conversion", flush=True)
    page.evaluate("S.assets.lost = {kind:'video',name:'Lost clip',w:32,h:32,dur:0.4}; refresh()")
    page.evaluate("save(true)")
    assert page.evaluate("dirty && __io.open === 0 && __io.saves.length === 0")
    assert page.get_by_text("Could not save", exact=True).is_visible()
    assert not errors, errors
    page.close()

    # Safari/Firefox-style fallback: the actual downloaded file, not just
    # simulated File System Access API calls, also round-trips.
    fallback = browser.new_page(viewport={"width": 1280, "height": 800}, accept_downloads=True)
    fallback.add_init_script("sessionStorage.setItem('riptide.open','1'); delete window.showSaveFilePicker")
    fallback.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173") + "?window=save-download", wait_until="domcontentloaded", timeout=120000)
    fallback.wait_for_function("!document.body.classList.contains('booting')", timeout=120000)
    assert fallback.evaluate("!FS")
    fallback.evaluate("UI.prompt = async () => 'Download project'; newLayer('text')")
    with fallback.expect_download() as dl:
        fallback.locator("#save").dispatch_event("click")
    download = dl.value
    assert download.suggested_filename == "Download project.rip"
    with open(download.path(), encoding="utf-8") as fp:
        project = json.load(fp)
    assert len(project["project"]["layers"]) == 1
    fallback.evaluate("data => loadText(data, 'Download project.rip')", json.dumps(project))
    assert fallback.evaluate("!dirty && S.layers.length === 1")
    fallback.close()
    print("PASS: missing footage fails before a writable opens; real browser download reopens successfully", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
        try:
            run(browser)
        finally:
            browser.close()
