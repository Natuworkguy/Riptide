"""Real editor smoke: run server.py, install Playwright Chromium, then run this file.

RIPTIDE_URL defaults to http://127.0.0.1:5173. RIPTIDE_CHROMIUM optionally
selects a Chrome executable. RIPTIDE_SMOKE_OUT may name an output directory.
"""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173")


def run(browser):
    page = browser.new_page(viewport={"width": 1400, "height": 850})
    issues = []
    page.on("pageerror", lambda e: issues.append(str(e)))
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_function("typeof SceneEd !== 'undefined' && typeof Keep !== 'undefined'")
    # Seed a clean 4-second studio shot. From here on the inspector, keys
    # and scrubbing use the same DOM controls as a normal editing session.
    page.evaluate("""() => {
      S.layers = []; S.w = 640; S.h = 360; S.dur = 4; time = 0;
      const L = addWorld('studio');
      L.p = {...L.p, eye: 1.5, pitch: -6, lens: 38, bloom: 12, grain: 0, fringe: 0,
        dof: 0, ao: 0, objects: [
        {id: 'hero', name: 'Amber sphere', type: 'sphere',
          at: [-0.65, 0.62, -3.3], size: [1, 1, 1], finish: 'plastic', color: '#ed732f'},
        {id: 'reference', name: 'Reference sphere', type: 'sphere',
          at: [0.65, 0.62, -3.3], size: [1, 1, 1], finish: 'plastic', color: '#ed732f'},
      ]};
      refresh(); SceneEd.open(L);
    }""")
    page.locator(".sced .row[data-id=hero]").click()
    page.locator(".sced [data-k=finish]").select_option("copper")
    rough = page.locator(".sced #scene-mat-roughness")
    glow = page.locator(".sced #scene-mat-glow")
    assert rough.input_value() == "0.24"
    # Capture before and after real rendering, not just the inspector value.
    effect = """id => {
      const node = SceneEd.api.findNode(id);
      let m = null; node?.traverse(n => { if (n.isMesh) m = n.material; });
      return m && [m.roughness, m.metalness, m.emissiveIntensity, m.emissive.getHex()];
    }"""
    page.wait_for_function(f"({effect})('hero')?.[1] === 1")
    reference = page.evaluate(effect, "reference")
    assert reference[:2] == [0.42, 0]
    before = page.evaluate("SceneEd.api.canvas.toDataURL()")
    rough.press("End")
    page.wait_for_function(f"({effect})('hero')?.[0] === 1")
    assert page.evaluate(effect, "reference") == reference
    assert before != page.evaluate("SceneEd.api.canvas.toDataURL()")
    page.get_by_role("button", name="Key Emission at the playhead").click()
    scrub = page.locator(".sced .scrub")

    def seek(t):
      scrub.evaluate("(e, t) => { e.value = t; e.dispatchEvent(new Event('input', {bubbles: true})); }", str(t))

    seek(2)
    glow.press("End")
    page.wait_for_function(f"({effect})('hero')?.[2] === 8")
    seek(1)
    page.wait_for_function(f"Math.abs((({effect})('hero')?.[2] ?? -1) - 4) < .05")
    assert page.locator(".sced .mat-tune:has(#scene-mat-glow) output").inner_text() == "4.00"
    saved = page.evaluate("""async () => { SceneEd.close(); return await serialize(); }""")
    page.evaluate("""saved => { loadText(saved, 'Material light-up.rip'); SceneEd.open(S.layers[0]); }""", saved)
    page.locator(".sced .row[data-id=hero]").click()
    assert page.locator(".sced [data-k=finish]").input_value() == "copper"
    assert rough.input_value() == "1"
    seek(2)
    page.wait_for_function(f"({effect})('hero')?.[2] === 8")
    # Use the app's own still exporter, including its world preparation.
    page.locator(".sced [data-act=done]").click()
    images = []
    out = Path(os.environ["RIPTIDE_SMOKE_OUT"]) if "RIPTIDE_SMOKE_OUT" in os.environ else None
    if out:
      out.mkdir(parents=True, exist_ok=True)
      (out / "Material light-up.rip").write_text(saved)
    for t in (0, 2):
      with page.expect_download(timeout=60000) as download:
        page.evaluate("""t => { time = t; return exportStill({img:'png', q:1, scale:1}); }""", t)
      item = download.value
      images.append(item.path().read_bytes())
      if out:
        item.save_as(out / f"Material light-up {t}s.png")
    assert all(i.startswith(b"\x89PNG\r\n\x1a\n") and len(i) > 3000 for i in images)
    assert images[0] != images[1]
    assert not issues, issues
    print("PASS: assigned copper, edited live WebGL roughness, keyed 0/8 emission, scrubbed 4, reopened .rip, exported two distinct PNG frames.")


if __name__ == "__main__":
    with sync_playwright() as p:
      browser = p.chromium.launch(
          executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
          args=["--use-gl=angle", "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
      )
      try:
        run(browser)
      finally:
        browser.close()
