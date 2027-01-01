"""The spreadsheet picker must never paint an empty toolbar on a blank canvas."""
import os
from playwright.sync_api import sync_playwright


def run(browser):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open', '1')")
    page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173"), wait_until="domcontentloaded", timeout=120000)
    page.wait_for_selector("body.compact-workspace", timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')", timeout=120000)
    bar = page.locator("#mergebar")
    box = bar.evaluate("""e => {
        const r = e.getBoundingClientRect(), s = getComputedStyle(e);
        return {hidden: e.hidden, content: e.textContent, display: s.display, width:r.width, height:r.height}
    }""")
    print("Blank canvas spreadsheet bar:", box, flush=True)
    assert box["hidden"] and not box["content"]
    if os.environ.get("RIPTIDE_REPRODUCE_BLOB"):
        assert box["display"] == "flex" and box["width"] == 30 and box["height"] == 22, box
        print("Reproduced screenshot: an empty 30×22 CSS pixel box.", flush=True)
        return
    assert box["display"] == "none" and box["width"] == 0 and box["height"] == 0, box
    assert not bar.is_visible()
    page.locator("#top .tools [data-add=text]").dispatch_event("click")
    page.evaluate("S.layers.find(L=>L.type==='text').p.text = '{{Name}}'; refresh()")
    page.evaluate("DataMerge.load('Name\\nAlice\\nBob', 'names.csv')")
    assert bar.is_visible()
    assert bar.locator(".mrow").inner_text() == "Row 1 of 2"
    assert page.evaluate("S.layers.find(L=>L.type==='text').p.text") == "Alice"
    bar.locator('[data-m=next]').dispatch_event("click")
    assert bar.locator(".mrow").inner_text() == "Row 2 of 2"
    assert page.evaluate("S.layers.find(L=>L.type==='text').p.text") == "Bob"
    page.evaluate("Pages.add({name:'Blank'})")
    assert not bar.is_visible()
    page.evaluate("Pages.open('p1')")
    assert bar.is_visible() and bar.locator(".mrow").inner_text() == "Row 2 of 2"
    bar.locator('[data-m=done]').dispatch_event("click")
    assert not bar.is_visible()
    assert page.evaluate("S.layers.find(L=>L.type==='text').p.text") == "{{Name}}"
    assert not errors, errors
    page.close()
    print("PASS: no blank-canvas blob; merge bar appears for data, rows work, blank page hides it, returning restores it, Done hides and restores text.", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
        try:
            run(browser)
        finally:
            browser.close()
