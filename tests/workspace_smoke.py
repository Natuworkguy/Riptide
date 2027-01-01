"""Exercise the compact workspace in the real editor, with an isolated server."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright


def run(browser):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    page.on("pageerror", lambda e: (print(str(e), flush=True), errors.append(str(e))))
    page.add_init_script("sessionStorage.setItem('riptide.open', '1')")
    page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173"), wait_until="domcontentloaded", timeout=120000)
    page.wait_for_selector("body.compact-workspace", timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')", timeout=120000)
    assert page.locator("#top .tools [data-add=text]").is_visible()
    assert not page.locator("#typeStudio").is_visible()
    assert not page.locator("#present").is_visible()
    assert page.locator("#pagebtn").inner_text().strip() == "Sequence 1"
    assert page.locator("#help").is_visible()
    shot = os.environ.get("RIPTIDE_SMOKE_OUT")
    if shot:
        Path(shot).mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(Path(shot) / "clean-video-workspace.png"))
    print("PASS: default UI", flush=True)
    # Real native handler creates ordinary editable Text, not a template.
    page.locator("#top .tools [data-add=text]").dispatch_event("click")
    assert page.evaluate("S.layers.some(L => L.type === 'text')")
    page.locator("#workspaceMore").dispatch_event("click")
    page.locator(".pop:not(.out) .mitem").filter(has_text="Polygon").dispatch_event("click")
    assert page.evaluate("S.layers.some(L => L.type === 'polygon')")
    print("PASS: Text and secondary shapes", flush=True)
    # The demoted studio still opens via More; don't change the composition.
    page.locator("#workspaceMore").dispatch_event("click")
    page.locator(".pop:not(.out) .mitem").filter(has_text="Title & kinetic text templates").dispatch_event("click")
    page.wait_for_selector(".typestudio")
    page.locator(".ts-close").first.dispatch_event("click")
    page.wait_for_selector(".typestudio", state="detached")
    print("PASS: typography template launch", flush=True)
    before = page.evaluate("S.layers.map(L=>L.type)")
    page.locator("#pagebtn").dispatch_event("click")
    page.locator(".pop:not(.out) .mitem").filter(has_text="New sequence").dispatch_event("click")
    assert page.evaluate("Pages.list().length") == 2
    assert page.locator("#pagebtn").inner_text().strip() == "Sequence 2"
    page.locator("#pagebtn").dispatch_event("click")
    page.locator(".pop:not(.out) .mitem[data-value='open:p1']").dispatch_event("click")
    assert page.evaluate("S.layers.map(L=>L.type)") == before
    # Existing expert/prototype projects still show their tools.
    page.evaluate("LIVE.ops.add_screen({size:'tablet'})")
    assert page.locator("#present").is_visible()
    assert not errors, errors
    page.close()
    print("PASS: plain text, secondary shapes and typography; separate sequences preserve original layers; prototype remains accessible.")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
        try:
            run(browser)
        finally:
            browser.close()
