"""Typography Studio: isolated-browser UI + actual layer rendering and undo.
Start Riptide's server locally before running. No on-disk project is touched.
"""
import asyncio
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import sync_playwright

URL = os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173")


def main():
    with sync_playwright() as p:
        exe = os.environ.get("RIPTIDE_CHROMIUM")
        options = {"executable_path": exe} if exe else {}
        browser = p.chromium.launch(**options, args=[
            "--use-gl=angle", "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader", "--disable-dev-shm-usage",
        ])
        page = browser.new_page(viewport={"width": 1400, "height": 900})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        page.goto(f"{URL}/?window=type-test-{uuid4()}&name=Typography", wait_until="domcontentloaded")
        page.wait_for_function("typeof TypeStudio !== 'undefined'")
        page.wait_for_function("!document.body.classList.contains('booting')")
        page.evaluate("""() => {
          resizeComp(640,360);
          LIVE.ops.add_layer({type:'ellipse', name:'Existing project'});
          seek(.5);
        }""")
        print("Loaded test project", flush=True)
        before = page.evaluate("JSON.stringify(S)")
        count = page.evaluate("hist.length")
        page.locator("#typeStudio").evaluate("(b)=>b.click()")
        page.locator('.typestudio [name=beats]').fill("Look closer.\n*Every detail matters.\nMade to move.")
        page.locator('.typestudio [name=seconds]').fill("1.8")
        page.locator('.typestudio [name=motion]').select_option("tracking")
        page.wait_for_function("document.querySelector('.ts-preview canvas').width > 0")
        assert page.evaluate("JSON.stringify(S)") == before
        assert page.evaluate("hist.length") == count
        page.locator('.typestudio [data-play]').evaluate('(b)=>b.click()')
        page.wait_for_timeout(250)
        page.locator('.typestudio [data-play]').evaluate('(b)=>b.click()')
        page.locator('.ts-beats button').nth(1).evaluate('(b)=>b.click()')
        if os.environ.get("RIPTIDE_TYPE_SCREENSHOT"):
            page.screenshot(path=os.environ["RIPTIDE_TYPE_SCREENSHOT"])
        assert page.locator('.ts-summary').inner_text().startswith("4 editable layers")
        print("Preview passed", flush=True)
        page.locator('.typestudio [data-add-type]').evaluate('(b)=>b.click()')
        page.wait_for_function("!document.querySelector('.typestudio')")
        data = page.evaluate("""() => {
          const ls=S.layers.slice(1), text=ls.filter(x=>x.type==='text');
          const frame=document.createElement('canvas'); frame.width=S.w;frame.height=S.h;
          const c=frame.getContext('2d');
          const image=t=>{renderScene(c,t); return frame.toDataURL();};
          const boundsOk=text.every(L=>{
            const b=bounds(L,L.in+.5);return b.w<=S.w*.83 && b.h<=S.h*.53;});
          return {layers:ls.map(l=>({type:l.type,text:l.p.text,start:l.in,end:l.out,fill:l.p.fill,
            keys:Object.keys(l.keys)})), duration:S.dur, original:S.layers[0].name, history:hist.length,
            distinct:image(.52)!==image(1.2)&&image(1.2)!==image(3.1), boundsOk};
        }""")
        print("Rendered inserted layers", data, flush=True)
        assert data["history"] == count + 1
        assert data["original"] == "Existing project"
        assert data["duration"] >= 5.9
        assert len(data["layers"]) == 4
        assert [x["text"] for x in data["layers"][1:]] == ["Look closer.", "Every detail matters.", "Made to move."]
        assert data["layers"][2]["fill"] == "#91caff"
        assert all("spacing" in x["keys"] and "opacity" in x["keys"] for x in data["layers"][1:])
        assert data["distinct"] and data["boundsOk"], data
        page.evaluate("undoRedo(-1)")
        assert page.evaluate("JSON.stringify(S)") == before
        assert page.evaluate("hist.length") == count + 1
        # Portrait title layout through the real LIVE operation: independently
        # editable roles, fit even with a long headline, no background overlay.
        result = page.evaluate("""() => {
          resizeComp(360,640);
          const before=JSON.stringify(S), n=hist.length;
          let rejected=false;
          try { LIVE.ops.make_typography({kind:'sequence',beats:[{text:'bad',duration:-1}]}); }
          catch(e){rejected=true;}
          const unchanged=JSON.stringify(S)===before&&hist.length===n;
          const r=LIVE.ops.make_typography({kind:'title',theme:'editorial',align:'left',motion:'cut',
            kicker:'FIELD NOTES',headline:'A much longer headline that needs room to breathe',
            detail:'Carefully designed objects for everyday life.',seconds:3,start:0,background:false});
          const ls=r.ids.map(id=>S.layers.find(L=>L.id===id));
          return {rejected,unchanged,ids:r.ids,types:ls.map(L=>L.type),
            roles:ls.map(L=>L.name),bounds:ls.map(L=>{const b=bounds(L,1);return [b.w,b.h,b.o.y]}),delta:hist.length-n};
        }""")
        assert result["rejected"] and result["unchanged"] and result["delta"] == 1
        assert result["types"] == ["text"] * 3
        assert result["roles"] == ["Title · Kicker", "Title · Headline", "Title · Detail"]
        assert all(w <= 300 and y - h/2 > 0 and y + h/2 < 640 for w, h, y in result["bounds"]), result
        # Use the real MCP tool wrapper, through the HTTP/SSE editor
        # bridge, not just the JavaScript helper. The server and browser
        # are isolated and this is the only open project.
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        from mcp_server import make_typography
        # Playwright's sync API owns an event loop in this thread.
        with ThreadPoolExecutor(max_workers=1) as pool:
            wire = pool.submit(lambda: asyncio.run(make_typography(
                kind="sequence", theme="signal", motion="punch", background=False,
                start=0, beats=[{"text": "Directed by an agent", "duration": 1.25}]))).result()
        assert wire["ok"] and len(wire["ids"]) == 1 and wire["duration"] == 1.25, wire
        assert page.evaluate("(id)=>S.layers.find(L=>L.id===id).keys.scale.length", wire["ids"][0]) == 2
        # Verify the guide exists and actually builds a demo through its
        # provided demo content without depending on the UI's sandbox code.
        guide = page.evaluate("""() => {
          const g=Guides.GUIDES.find(g=>g.id==='typography-studio');
          const n=S.layers.length; g.demo(); return {steps:g.steps.length,added:S.layers.length-n};
        }""")
        assert guide["steps"] >= 9 and guide["added"] == 4, guide
        assert not errors, errors
        browser.close()
        print("Typography Studio: live preview, motion, real rendered frames, exact undo, portrait title, validation and guide demo passed.")


if __name__ == "__main__":
    main()
