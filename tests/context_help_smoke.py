"""Actual editor Help cursor: no actions on buttons, settings, 2D and 3D objects."""
import os
from uuid import uuid4
from playwright.sync_api import sync_playwright

URL = os.getenv("RIPTIDE_URL", "http://127.0.0.1:5173")
STATE = """() => ({
  project: JSON.stringify(S), hist: JSON.stringify(hist), hi, time, dirty,
  sel, multi: [...multi], selKey, selKeys, selClip, tab,
  selected3d: SceneEd.selectedId, mode: S.mode || 'video'
})"""


def click_through(page, selector):
    box = page.locator(selector).first.bounding_box()
    assert box and box["width"] > 0, selector
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.locator(".glibwrap.context-guide").wait_for()
    return page.locator(".glibwrap.context-guide h2").inner_text()


def arm(page):
    page.keyboard.press("Shift+F1")
    page.locator("#contextHelpShield").wait_for()


def close(page):
    page.keyboard.press("Escape")
    page.locator(".glibwrap.context-guide").wait_for(state="detached")


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(
            executable_path=os.getenv("RIPTIDE_CHROMIUM") or None,
            args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader",
                  "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
        )
        page = b.new_page(viewport={"width": 1200, "height": 820})
        errors = []
        page.on("pageerror", lambda e: (errors.append(str(e)), print(e, flush=True)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        page.goto(f"{URL}/?window=context-{uuid4()}&name=Context%20test", wait_until="domcontentloaded", timeout=90000)
        page.wait_for_function("typeof Guides!=='undefined'&&!document.body.classList.contains('booting')", timeout=90000)
        page.evaluate("""() => {
          resizeComp(320,180);
          LIVE.ops.add_layer({type:'rect',name:'My jacket <proof>',props:{fill:'#336699',x:160,y:90,w:140,h:85}});
          refresh();
        }""")
        original = page.evaluate(STATE)
        arm(page)
        # Real clicks, including SVG icons, don't invoke an undo, save or editor handler.
        assert click_through(page, "#undo").lower() == "undo"
        assert page.locator(".gbody [data-g=undo]").count()
        close(page)
        arm(page)
        assert click_through(page, "#export").startswith("Export")
        close(page)
        arm(page)
        assert "My jacket <proof>" in click_through(page, "#c")
        assert page.locator(".gbody [data-g=add-shape]").count()
        close(page)
        assert page.evaluate(STATE) == original

        # Help menu entry and alternate cancellation do not trigger the target.
        page.locator("#help").evaluate("(e)=>e.click()")
        page.locator("[data-value=contextHelp]").evaluate("(e)=>e.click()")
        page.locator("#contextHelpShield").wait_for()
        page.keyboard.press("Escape")
        assert not page.locator("#contextHelpShield").count()
        arm(page)
        page.locator("#contextHelpBanner button").click()
        assert not page.locator("#contextHelpShield").count()
        assert page.evaluate(STATE) == original

        # Settings remains open with the previous preference state, and the
        # contextual result contains a concrete explanation of the actual field.
        page.evaluate("Settings.open()")
        setting = page.locator(".prefs [data-g=motion] [data-v=calm]")
        before = page.evaluate("localStorage.getItem('riptide.motion')")
        arm(page)
        assert click_through(page, ".prefs [data-g=motion] [data-v=calm]") == "Calm"
        assert "does not disable animation in your film" in page.locator(".gbody").inner_text()
        close(page)
        assert setting.is_visible() and page.evaluate("localStorage.getItem('riptide.motion')") == before
        # Disabled controls are still explainable, and never clicked directly.
        page.locator(".prefs [data-go=sayAll]").evaluate("(b)=>b.disabled=true")
        arm(page)
        assert click_through(page, ".prefs [data-go=sayAll]") == "Say every line again"
        assert "unavailable" in page.locator(".gbody").inner_text()
        close(page)
        page.keyboard.press("Escape")
        assert not page.locator(".prefs-wrap").count()
        assert page.evaluate(STATE) == original
        print("Buttons, 2D layer, menu, settings, disabled target and exact project preservation passed", flush=True)
        # The authored existing shape demo is reached through context help,
        # then restores the same content, selection, history and playhead.
        arm(page)
        click_through(page, "#c")
        page.locator(".gbody [data-g=add-shape]").first.evaluate("(b)=>b.click()")
        assert page.locator(".gbody h2").inner_text() == "Add a shape and style it"
        page.locator(".gbody [data-demo=add-shape]").evaluate("(b)=>b.click()")
        page.wait_for_function("Guides.inDemo&&document.querySelector('.gdemobar [data-d=back]:not([disabled])')", timeout=90000)
        page.locator("[data-d=back]").evaluate("(b)=>b.click()")
        page.wait_for_function("!Guides.inDemo", timeout=90000)
        assert page.evaluate(STATE) == original
        print("Existing guide demo opened from context and restored the exact project", flush=True)


        # Raycast an actual 3D object without changing the scene selection. The
        # selected object is not the hit object, so a selected-object shortcut
        # alone would fail the test.
        page.evaluate("""() => {
          setMode('model'); Modeler.add('box',{size:[1,1,1],at:[0,0,0],name:'A real cube'});
          Modeler.look('persp'); SceneEd.select(null); SceneEd.redraw();
        }""")
        page.wait_for_function("SceneEd.open_ && SceneEd.api.B")
        target = page.evaluate("""() => {
          const P=Modeler.parts().find(p=>p.name==='A real cube');
          const n=SceneEd.api.findNode(P.id), point=new RiptideThree.Box3().setFromObject(n).getCenter(new RiptideThree.Vector3());
          const ndc=point.project(SceneEd.api.cam), r=SceneEd.api.canvas.getBoundingClientRect();
          return {x:r.left+(ndc.x+1)*r.width/2,y:r.top+(1-ndc.y)*r.height/2};
        }""")
        before3d = page.evaluate(STATE)
        arm(page)
        page.mouse.click(target["x"], target["y"])
        page.locator(".glibwrap.context-guide").wait_for()
        assert page.locator(".gbody h2").inner_text() == "A real cube"
        assert page.locator(".gbody [data-g=scene-editor]").count()
        close(page)
        assert page.evaluate(STATE) == before3d
        print('3D raycast matched the unselected cube and left the scene untouched', flush=True)
        # An unknown widget always gets a contextual page without false docs.
        page.evaluate("""() => {
          const b=document.createElement('button');b.id='contextUnmapped';b.textContent='Quux obscure widget';b.style='position:fixed;left:20px;bottom:100px;z-index:800';b.onclick=()=>{window.contextFired=true};document.body.appendChild(b);
        }""")
        arm(page)
        assert click_through(page, "#contextUnmapped") == "Quux obscure widget"
        assert "not a dedicated lesson" in page.locator(".gbody").inner_text()
        assert not page.evaluate("!!window.contextFired")
        close(page)
        # Keyboard-focused control works too.
        page.locator("#contextUnmapped").focus()
        arm(page)
        page.keyboard.press("Enter")
        assert page.locator(".gbody h2").inner_text() == "Quux obscure widget"
        assert not page.evaluate("!!window.contextFired")
        close(page)
        assert page.evaluate(STATE) == before3d

        # Existing guide still opens from the explicitly picked object.
        arm(page)
        click_through(page, ".sced .tree .row[data-id]")
        page.locator(".gbody [data-g=scene-editor]").first.evaluate("(b)=>b.click()")
        assert page.locator(".gbody h2").inner_text() == "The scene editor"
        close(page)
        assert page.evaluate(STATE) == before3d
        assert not errors, errors
        b.close()
        print("PASS 3D object hit test, fallback, keyboard and demo restoration", flush=True)


if __name__ == "__main__":
    main()
