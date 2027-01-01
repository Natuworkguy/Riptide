"""Browser proof: isolated mouth art, timing, editing, camera cuts and guide restoration."""
import base64
import asyncio
import httpx2
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from concurrent.futures import ThreadPoolExecutor
import io
import math
import os
import json
import subprocess
import tempfile
from pathlib import Path
import struct
import wave
from uuid import uuid4
from playwright.sync_api import sync_playwright

URL = os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173")

def vocal():
    # Non-musical, artificial signal fixture: two loud windows separated by silence.
    buf = io.BytesIO()
    with wave.open(buf, "wb") as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(16000)
        f.writeframes(b"".join(struct.pack("<h", int(9000 * math.sin(i * .15)) if
                     .25 < i/16000 < .75 or 1.25 < i/16000 < 1.75 else 0)
                     for i in range(32000)))
    return "data:audio/wav;base64," + base64.b64encode(buf.getvalue()).decode()

async def test_mcp(window):
    async with httpx2.AsyncClient(trust_env=False, timeout=60) as client:
        async with streamable_http_client(URL + "/mcp", http_client=client) as streams:
            async with ClientSession(streams[0],streams[1]) as s:
                await s.initialize()
                picked=await s.call_tool("use_window",{"window":window})
                assert not picked.model_dump(by_alias=True).get("isError"),picked
                listed=await s.list_tools()
                assert {"performance_draft","performance_sheet","beat_camera_cuts","beat_picture_cuts"}<={t.name for t in listed.tools}
                r=await s.call_tool("performance_draft",{"text":"Hello moon","start":0,"end":1,"hold":2})
                assert not r.model_dump(by_alias=True).get("isError"),r
                result=r.model_dump(by_alias=True).get("structuredContent") or json.loads(r.content[0].text)
                assert len(result["cues"])>=2,result

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1350, "height": 900})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        window="test-performance-"+uuid4().hex
        page.goto(URL + "/?window="+window)
        page.wait_for_function("typeof PerformanceSheet !== 'undefined' && !document.body.classList.contains('booting')")
        page.evaluate("""async src=>{
            resizeComp(640,360); S.dur=5;
            LIVE.ops.add_layer({type:'rect',name:'Unchanged character art',props:{fill:'#cca878',w:320,h:250}});
            const c=await addSound('Synthetic vocal timing fixture',src,1);
            refresh();
        }""", vocal())
        with ThreadPoolExecutor(max_workers=1) as runner:
            runner.submit(lambda:asyncio.run(test_mcp(window))).result(timeout=90)
        before = page.evaluate("JSON.stringify(S.layers[0])")
        page.locator("#psOpen").click()
        page.locator("[data-text]").fill("Maya moves")
        page.locator("[data-draft]").click()
        page.wait_for_function("document.querySelectorAll('.ps-cue').length>2")
        if os.environ.get("RIPTIDE_SMOKE_SCREEN"):
            page.screenshot(path=os.environ["RIPTIDE_SMOKE_SCREEN"])
        draft = page.evaluate("""()=>Array.from(document.querySelectorAll('.ps-cue'),r=>[+r.querySelector('input').value,r.querySelector('select').value])""")
        assert draft[0] == [30, "rest"], draft
        assert [pose for f,pose in draft if f<=60][-1]=="rest", draft
        assert any(pose != "rest" for _,pose in draft), draft
        page.locator("[data-apply]").click()
        page.wait_for_function("!document.querySelector('.ps-dialog')")
        assert page.evaluate("JSON.stringify(S.layers[0])") == before
        info = page.evaluate("""()=>{const L=cur();return {id:L.id,cels:L.cels,assets:Object.keys(S.assets),rows:L.performanceSheet.rows}}""")
        assert len(info["cels"]) == len(draft)
        # Actual canvas rendering changes at timed cels. Preload every sprite to avoid measuring loading.
        rendered = page.evaluate("""async ()=>{const L=cur();await Promise.all(L.cels.map(c=>imageFor(c.asset).decode()));
            const codes=[];for(const c of L.cels){seek(c.t);render(false);codes.push(cv.toDataURL())}return new Set(codes).size}""")
        assert rendered >= 3, rendered
        page.locator("#psOpen").click()
        assert page.locator("[data-text]").input_value()=="Maya moves"
        page.locator(".ps-cue").first.locator("select").select_option("round")
        page.locator("[data-apply]").click()
        assert page.evaluate("cur().cels[0].asset === cur().performanceSheet.palette.round")
        assert page.evaluate("JSON.stringify(S.layers[0])") == before
        page.evaluate("undoRedo(-1)")
        assert page.evaluate("S.layers.find(l=>l.performanceSheet).cels[0].asset===S.layers.find(l=>l.performanceSheet).performanceSheet.palette.rest")
        page.evaluate("undoRedo(1)")
        assert page.evaluate("S.layers.find(l=>l.performanceSheet).cels[0].asset===S.layers.find(l=>l.performanceSheet).performanceSheet.palette.round")
        # Save/reopen in the same disposable test browser; all cels and audio are still present.
        page.evaluate("""async()=>{const data=await serialize();loadText(data,'Performance test.rip');}""")
        assert page.evaluate("S.layers.find(l=>l.performanceSheet).cels.length") == len(draft)
        assert page.evaluate("allClips().length") == 1
        # Export from cold image cache, exactly on the drawing boundaries.
        page.evaluate('''()=>{for(const id of Object.keys(IMG))delete IMG[id];S.markers=[{t:1,label:'In'},{t:3,label:'Out'}];refresh()}''')
        page.locator("#export").click()
        page.locator('[data-k=format][data-v="mp4"]').click()
        page.locator('[data-k=res][data-v="0"]').click()
        page.locator('[data-k=fps][data-v="30"]').click()
        page.locator('[data-k=range][data-v="markers"]').click()
        if "on" not in (page.locator("[data-audio]").get_attribute("class") or ""):
            page.locator("[data-audio]").click()
        with page.expect_download(timeout=120000) as complete:
            page.locator("[data-ok]").click()
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/"mouth.mp4"
            complete.value.save_as(out)
            report=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_entries",
                "stream=codec_type,nb_frames,r_frame_rate","-of","json",str(out)]))
            assert any(st["codec_type"]=="audio" for st in report["streams"]), report
            v=next(st for st in report["streams"] if st["codec_type"]=="video")
            assert v["nb_frames"]=="60" and v["r_frame_rate"]=="30/1",v
            # Real decoded video frames change, not just a UI selection or cue count.
            h=subprocess.check_output(["ffmpeg","-v","error","-i",str(out),"-map","0:v","-f","framemd5","-"],text=True)
            assert len({line.split(",")[-1].strip() for line in h.splitlines() if line and not line.startswith("#")})>=3
        # Real guide demo path preserves the project on exit.
        original=page.evaluate("JSON.stringify(S)")
        page.evaluate("Guides.open('performance-sheet')")
        page.locator('[data-demo="performance-sheet"]').click()
        page.wait_for_function("document.body.classList.contains('gdemo') && S.layers.some(l=>l.performanceSheet)")
        page.locator("[data-d=back]").click(timeout=5000)
        page.wait_for_function("!document.body.classList.contains('gdemo')")
        assert page.evaluate("JSON.stringify(S)") == original
        # Camera cut list, preserving cuts outside a partial edit and using global beat time under world retiming.
        cam = page.evaluate("""()=>{let L=makeLayer('world',{...World.DEFAULTS,pace:50,objects:World.ensureIds([
          {type:'camera',name:'Wide',at:[0,2,5]}, {type:'camera',name:'Close',at:[0,2,2]}]),shots:[]},'Stage');
          L.in=0;L.out=5;const [a,b]=L.p.objects.map(p=>p.id);L.p.shots=[{t:0,cam:a},{t:4,cam:b}];
          S.markers=[.5,1,1.5,2,2.5,3,3.5,4].map(t=>({t,beat:true}));setSelection([L.id]);refresh();
          return {id:L.id,cameras:[a,b]}}""")
        page.locator("#beats").click()
        page.get_by_text("Cut cameras to the beat…", exact=True).click()
        page.locator("[data-every]").select_option("2")
        page.locator("[data-apply]").click()
        page.wait_for_function("!document.querySelector('.ps-dialog')")
        cuts=page.evaluate("cur().p.shots")
        assert [c["t"] for c in cuts] == [0,1,2,3,4], cuts
        assert [c["cam"] for c in cuts] == [cam["cameras"][i%2] for i in range(5)], cuts
        actual=page.evaluate("""()=>{const L=cur();return [World.shotAt(L.p,.99),World.shotAt(L.p,1),World.worldTime(L,1)]}""")
        assert actual == [*cam["cameras"],.5], actual
        # Partial range restores the camera used outside the cut range.
        partial=page.evaluate("""cam=>{const L=cur(),old=structuredClone(L.p.shots);const p=PerformanceSheet.cameraCut({layer:L.id,cameras:cam.cameras.slice().reverse(),every:1,start:1,end:2.5});return [old,L.p.shots,p.cuts]}""",cam)
        assert partial[1][0]==partial[0][0] and partial[1][-1]==partial[0][-1],partial
        assert any(c["t"]==2.5 and c["cam"]==cam["cameras"][0] for c in partial[1]),partial
        # A picture montage uses regular editable layers, leaves source assets and existing layers alone.
        prior=page.evaluate("JSON.stringify(S.layers)")
        page.locator("#beats").click()
        page.get_by_text("Picture montage on the beat…",exact=True).click()
        page.locator(".ps-pics input").nth(0).check()
        page.locator(".ps-pics input").nth(1).check()
        page.locator("[data-start]").fill("0")
        page.locator("[data-end]").fill("2")
        page.locator("[data-every]").select_option("1")
        page.locator("[data-apply]").click()
        page.wait_for_function("!document.querySelector('.ps-dialog')")
        assert page.evaluate("JSON.stringify(S.layers.slice(0,-4))")==prior
        montage=page.evaluate("S.layers.slice(-4).map(l=>[l.type,l.in,l.out,l.p.asset])")
        assert [(l[1],l[2]) for l in montage]==[(0,.5),(.5,1),(1,1.5),(1.5,2)],montage
        assert montage[0][3]==montage[2][3] and montage[1][3]==montage[3][3] and montage[0][3]!=montage[1][3]
        assert not errors, errors
        print("PASS: vocal timing, live exposure rendering, editing, undo/redo, save/reopen, actual 60-frame MP4 with audio, isolated guide demo, beat-camera cuts, picture montage, real MCP.")
        browser.close()
if __name__ == "__main__":
    main()
