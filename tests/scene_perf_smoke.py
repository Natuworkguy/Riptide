"""Exercise the real Scene Editor pointer controls in Chromium.

Launch the isolated Riptide server first, then
RIPTIDE_URL=http://127.0.0.1:5194 RIPTIDE_CHROMIUM=/tmp/chromium python tests/scene_perf_smoke.py
Set RIPTIDE_BASELINE=1 to measure the unpatched editor instead of asserting savings.
The deterministic work counts are more portable than timings.
"""
import json
import os
import statistics
from uuid import uuid4

from playwright.sync_api import sync_playwright


def run():
    with sync_playwright() as p:
        binary = os.environ.get("RIPTIDE_CHROMIUM")
        browser = p.chromium.launch(**({"executable_path": binary} if binary else {}), args=[
            "--use-gl=angle", "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader", "--disable-dev-shm-usage",
        ])
        page = browser.new_page(viewport={"width": 1260, "height": 840}, device_scale_factor=2)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        page.goto(os.getenv("RIPTIDE_URL", "http://127.0.0.1:5194") + "/?window=sceneperf-" + uuid4().hex)
        page.wait_for_function("typeof SceneEd !== 'undefined' && !document.body.classList.contains('booting')")
        page.evaluate("""() => {
          S.layers=[]; resizeComp(640,360); S.dur=4;
          const L=addWorld('studio'); L.p.objects=[]; L.p.ground='floor'; L.p.sky='studio'; L.p.shadows=true;
          for(let z=-2;z<=2;z++) for(let x=-2;x<=2;x++) L.p.objects.push({
            type:'box',id:'box'+x+':'+z,name:'Cube',at:[x*.7,.25,z*.7],size:[.36,.5,.36],finish:'steel'});
          for(let i=0;i<6;i++) makeLayer('shape3d',{shape:'cube',w:40,h:40,d:40,x:S.w/2+i*40,y:S.h/2,fill:'#bdb8ae'},'Layer '+i);
          time=0;
          refresh();
          SceneEd.open(L);
          window.perfScene=L;
          // Count real work, not mock draw calls; original functions still run.
          window.perfData={stages:0,renders:[],seq:0};
          const stage=World.stage;
          World.stage=(...a)=>{ window.perfData.stages++; return stage(...a); };
          const R=World.renderer, render=R.render;
          R.render=function(...a){
            const t=performance.now(); const result=render.apply(this,a);
            window.perfData.renders.push({ms:performance.now()-t,w:R.domElement.width,h:R.domElement.height,shadow:R.shadowMap.autoUpdate});
            window.perfData.seq++;
            return result;
          };
          SceneEd.redraw();
        }""")
        page.wait_for_function("SceneEd.api.B?.members?.length === 6 && perfData.seq>0", timeout=60000)
        page.wait_for_timeout(350)
        vp = page.locator(".sced .vp canvas").bounding_box()
        assert vp and vp["width"] > 200
        point = (vp["x"] + vp["width"]*.3, vp["y"] + vp["height"]*.3)
        page.mouse.move(*point)
        page.wait_for_timeout(300)
        before = page.evaluate("""() => {
          window.perfData={stages:0,renders:[],seq:0};
          window.firstMembers=SceneEd.api.B.members.slice();
          window.firstCam=SceneEd.api.cam.position.toArray();
          return {w:SceneEd.api.canvas.width,h:SceneEd.api.canvas.height};
        }""")
        page.mouse.down()
        for i in range(1, 9):
            seq = page.evaluate("perfData.seq")
            page.mouse.move(point[0]+i*13, point[1]+i*3)
            page.wait_for_function("n=>perfData.seq>n", arg=seq, timeout=30000)
        moving = page.evaluate("""() => ({
          stages:perfData.stages,renders:perfData.renders.slice(),
          members:SceneEd.api.B.members.every((m,i)=>m===firstMembers[i]),
          moved:SceneEd.api.cam.position.distanceTo(new RiptideThree.Vector3(...firstCam))>1
        })""")
        page.mouse.up()
        page.wait_for_timeout(650)
        final = page.evaluate("""() => ({
          w:World.renderer.domElement.width,h:World.renderer.domElement.height,
          last:perfData.renders.at(-1),count:perfData.renders.length,
          beforeTime:time
        })""")
        assert moving["moved"], moving
        assert moving["renders"], moving
        # Scene changes and timeline seeks remain real scene rebuilds.
        stage0 = page.evaluate("perfData.stages")
        page.evaluate("""() => { perfScene.p.objects[0].at[0]=1.234; SceneEd.redraw(); }""")
        page.wait_for_function("n=>perfData.stages>n && Math.abs(SceneEd.api.findNode('box-2:-2').position.x-123.4)<.01", arg=stage0, timeout=30000)
        page.evaluate("""() => {
          perfScene.p.objects[0].keys={at:[{t:0,v:[1.234,.25,-1.4],ease:'linear'},{t:2,v:[2.345,.25,-1.4],ease:'linear'}]};
          SceneEd.redraw();
        }""")
        scrub=page.locator(".sced .scrub")
        scrub.evaluate("(e)=>{e.value=2;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'));}")
        page.wait_for_function("time===2 && Math.abs(SceneEd.api.findNode('box-2:-2').position.x-234.5)<.05", timeout=30000)
        page.wait_for_timeout(650)
        assert not errors, errors
        metrics = {"canvas": before, "motionStages": moving["stages"], "motionRenders": len(moving["renders"]),
                   "motionPixelsMax": max(r["w"]*r["h"] for r in moving["renders"]),
                   "motionPixelsMin": min(r["w"]*r["h"] for r in moving["renders"]),
                   "shadowPassDisabled": sum(not r["shadow"] for r in moving["renders"]),
                   "memberIdentityRetained": moving["members"], "settled": final,
                   "medianRenderCpuMs": round(statistics.median(r["ms"] for r in moving["renders"]),2)}
        print(json.dumps(metrics, indent=2))
        assert final["w"] == before["w"] and final["h"] == before["h"], final
        if not os.getenv("RIPTIDE_BASELINE"):
            assert moving["stages"] <= 2, moving
            assert moving["members"], "camera-only motion unnecessarily rebuilt a 3D layer"
            assert metrics["motionPixelsMin"] < before["w"]*before["h"]*.65, metrics
            assert metrics["shadowPassDisabled"] >= 5, metrics
        browser.close()


if __name__ == "__main__":
    run()
