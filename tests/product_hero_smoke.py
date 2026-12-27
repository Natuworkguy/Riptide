"""Real_browser regression of the editable Hero product shot.

Start server.py first in an isolated checkout; set RIPTIDE_URL and optionally
RIPTIDE_CHROMIUM to a compatible Chromium executable.
"""
import base64
import hashlib
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


def main():
    with sync_playwright() as p:
        executable = os.environ.get("RIPTIDE_CHROMIUM")
        kwargs = {"executable_path": executable} if executable else {}
        browser = p.chromium.launch(**kwargs, args=["--use-gl=angle", "--use-angle=swiftshader",
                                                  "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
        page = browser.new_page(viewport={"width": 1200, "height": 820})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173") + "/?window=hero-smoke&name=Hero%20test")
        page.wait_for_function("typeof Product !== 'undefined' && typeof Guides !== 'undefined'")
        page.wait_for_function("!document.body.classList.contains('booting')")
        before = page.evaluate("""() => {
          resizeComp(400,225);
          const id=LIVE.ops.add_layer({type:'rect',name:'Keep me',props:{fill:'#efb0ce'}}).id;
          time=1; refresh(true,false);
          return JSON.stringify(S.layers.find(l=>l.id===id));
        }""")
        page.evaluate("COMMANDS.find(c=>c.label.startsWith('Create a product hero shot')).run()")
        page.locator("#hero-kind").select_option("handset")
        page.locator("#hero-look").select_option("midnight")
        page.locator("#hero-motion").select_option("twist")
        page.locator("#hero-label").fill("08:24\nFIELD NOTES")
        page.locator("#hero-duration").fill("4")
        page.locator(".hero-shot [data-make]").evaluate("(b)=>b.click()")
        page.wait_for_function("!document.querySelector('.hero-shot')")
        check = page.evaluate("""() => {
          const L=S.layers.find(l=>l.type==='world'), rig=World.findPart(L.p.objects,'hero-pivot').P,
            item=World.findPart(L.p.objects,'hero').P, camera=World.findPart(L.p.objects,'hero-camera').P;
          const before=JSON.stringify(S); let bad;
          try { LIVE.ops.product_hero_shot({duration:-2}); } catch(e) { bad=e.message; }
          const keys=rig.keys.turn;
          return {original: JSON.stringify(S.layers.find(l=>l.name==='Keep me')),
            at:L.in, end:L.out, clock:L.p.clock, moves: keys.map(k=>k.v),
            pivot: item.at, itemHeight:Product.prodSize(item)[1], text:item.text,
            camera:camera.lookAt, focus:camera.focusOn, cameraKeys:camera.keys.at.length,
            lights:World.findPart(L.p.objects,'hero-lights').P.children.length,
            lightGlare: L.p.streaks, bloom: L.keys.bloom.length,
            valid:!!World.gl(), invalidSafe:!!bad && JSON.stringify(S)===before,
            guide:Guides.GUIDES.some(g=>g.id==='heroreveal' && g.steps.length>=8 && !!g.demo)};
        }""")
        assert check["original"] == before, check
        assert (check["at"], check["end"], check["clock"]) == (1, 5, 0), check
        assert check["moves"][0] != check["moves"][2] != check["moves"][-1] == [0, 0, 0], check
        assert check["pivot"][1] == -check["itemHeight"] / 2, check
        assert check["camera"] == check["focus"] == "hero-pivot" and check["cameraKeys"] >= 4, check
        assert check["lights"] >= 3 and check["bloom"] >= 3 and 0 < check["lightGlare"] < 10, check
        assert check["text"] == "08:24\nFIELD NOTES", check
        assert check["valid"] and check["invalidSafe"] and check["guide"], check

        # Render actual 3D pixels from first, middle and settled frames.
        # Screen capture thumbnails are optional; no generated assets are saved
        # in the repository or in a user's project.
        frames = page.evaluate("""() => [1.05,3.1,4.75].map(t=>{
          const c=document.createElement('canvas'); c.width=S.w; c.height=S.h;
          const ctx=c.getContext('2d'); renderScene(ctx,t,1);
          const data=ctx.getImageData(0,0,c.width,c.height).data;
          let low=255,high=0,n=0;
          for(let i=0;i<data.length;i+=4) {
            const l=(data[i]+data[i+1]+data[i+2])/3;
            low=Math.min(low,l);high=Math.max(high,l); if(l>120)n++;
          }
          return {png:c.toDataURL('image/png'),low,high,n};
        })""")
        images = [base64.b64decode(f["png"].split(",", 1)[1]) for f in frames]
        assert len({hashlib.sha256(im).digest() for im in images}) == 3, "frames did not change"
        assert all(f["high"] - f["low"] > 50 and f["n"] > 40 for f in frames), [
            {k: v for k, v in f.items() if k != "png"} for f in frames
        ]
        if os.environ.get("HERO_FRAMES_DIR"):
            directory = Path(os.environ["HERO_FRAMES_DIR"])
            directory.mkdir(parents=True, exist_ok=True)
            for i, im in enumerate(images):
                (directory / f"hero-{i}.png").write_bytes(im)
        # Play/replay the actual timeline; wait for two different times.
        page.evaluate("seek(1.05); if(!playing)togglePlay()")
        page.wait_for_function("playing && time>1.05", timeout=90000)
        page.evaluate("if(playing)togglePlay()")
        # Editing the actual product and scene still works; the saved JSON
        # holds geometry, the shot list and keys, not a single flattened clip.
        editable = page.evaluate("""() => {
          const L=S.layers.find(l=>l.type==='world'), item=World.findPart(L.p.objects,'hero').P;
          item.color='#8dabc3'; refresh();
          const restored=JSON.parse(snapshot()), w=restored.layers.find(l=>l.id===L.id);
          return World.findPart(w.p.objects,'hero').P.color==='#8dabc3' &&
            World.findPart(w.p.objects,'hero-pivot').P.keys.turn.length===5 &&
            w.p.shots[0].cam==='hero-camera';
        }""")
        assert editable
        assert not errors, errors
        print("Product hero: UI, validation, project preservation, 3 rendered frames, playback, editable save and guide passed.", {
            k: v for k, v in check.items() if k != "original"
        })
        browser.close()


if __name__ == "__main__":
    main()
