"""Real editor: a hidden visible fitting still emits the same native light.

Run against a disposable Riptide server with Playwright Chromium installed.
No model downloads or real user project involved.
"""
import json
import base64
import os
import struct
from playwright.sync_api import sync_playwright

URL = os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173")


def mesh_count(uri):
    if not uri:
        return 0
    raw = base64.b64decode(uri)
    size, tag = struct.unpack_from("<II", raw, 12)
    assert tag == 0x4E4F534A
    return len(json.loads(raw[20:20 + size]).get("meshes", []))


with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
        args=["--use-gl=angle", "--use-angle=swiftshader",
              "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
    page = browser.new_page()
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_function("typeof Native !== 'undefined' && !!World.custom.softbox")
    page.evaluate("""()=>{
      S.layers=[]; S.assets={}; S.w=320;S.h=240;time=0;
      const L=addWorld(); Object.assign(L.p,{ground:'none',sky:'studio',render:'preview',
      objects:[{id:'fill',name:'Window fill',type:'softbox',at:[0,2,2],
          aim:[0,1,0],power:120,body:false,size:[1,1],color:'#ffffff'}]});
      refresh();
    }""")
    def describe():
        return page.evaluate("""async()=>{const L=S.layers[0];return await Native.describe(L,state(L,0),0,320,240,'final')}""")
    shown = describe()
    assert len(shown["lights"]) == 1 and shown["lights"][0]["kind"] == "panel"
    assert mesh_count(shown.get("glb")) == 1
    page.evaluate("()=>{S.layers[0].p.objects[0].panelVisible=false;World.version++;refresh();}")
    hidden = describe()
    assert hidden["lights"] == shown["lights"], "A hidden fitting must not change illumination"
    assert mesh_count(hidden.get("glb")) == 0
    # Reopen actual .rip serialization, preserving the edited state.
    saved = page.evaluate("()=>serialize()")
    page.evaluate("s=>loadText(s,'Softbox visibility test.rip')",saved)
    assert page.evaluate("S.layers[0].p.objects[0].panelVisible === false")
    again = describe()
    assert again["lights"] == shown["lights"] and mesh_count(again.get("glb")) == 0
    # Previously saved scenes without the setting still show their panel.
    page.evaluate("()=>{delete S.layers[0].p.objects[0].panelVisible;World.version++;refresh();}")
    assert mesh_count(describe().get("glb")) == 1
    browser.close()
    print("PASS: real visible/hidden panel GLBs, identical area emitter, project round-trip and legacy default")
