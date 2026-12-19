"""Run server.py, then run this with Playwright and Chromium installed."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173")
MESH = """() => {
  const p = SceneEd.selected, object = p && SceneEd.api.findNode(p.id);
  let m;
  object?.traverse(n => { if (n.isMesh && !m) m = n; });
  return m;
}"""


def run(browser, old=False):
    page = browser.new_page(viewport={"width": 1400, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if old:
        base = Path(os.environ["RIPTIDE_RUST_BASELINE"])
        for name in ("world3d", "mesh", "modeler"):
            page.route(f"**/{name}.js", lambda route, _request, n=name: route.fulfill(
                path=base / f"{n}.js", content_type="application/javascript"))
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_function("typeof Modeler !== 'undefined'")
    page.locator("#mode").click()
    page.get_by_text("Make 3D things on a grid, to print or to film", exact=True).click()
    page.wait_for_function("Modeler.on")
    page.locator('[data-m="add:box"]').click()
    finish = page.locator('.sced .insp [data-k="finish"]')
    if not old:
        page.keyboard.press("n")
        page.wait_for_function("document.body.classList.contains('m-no-insp')")
        page.get_by_role("button", name="Materials", exact=True).click()
        assert finish.evaluate("(e) => e === document.activeElement")
    finish.select_option("rust")
    page.wait_for_function(f"""() => {{
      const mat = ({MESH})()?.material;
      return mat?.map && {'mat.metalnessMap' if not old else '!mat.metalnessMap'};
    }}""")
    page.evaluate("Modeler.look('persp')")
    viewport = page.locator(".sced .vp canvas")
    screenshot = viewport.screenshot(animations="disabled")
    if old:
        page.close()
        return screenshot

    maps = page.evaluate(f"""() => {{
      const m = ({MESH})().material;
      const samples = (map, channel) => {{
        const c = map.image, d = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const out = [];
        for (let i = channel; i < d.length; i += 4 * 17) out.push(d[i]);
        return out;
      }};
      const red = samples(m.map,0), green = samples(m.map,1), blue = samples(m.map,2);
      const metal = samples(m.metalnessMap,2), rough = samples(m.roughnessMap,1);
      return {{
        rawSteel: metal.filter(x => x > 180).length,
        oxide: metal.filter((x,i) => x < 28 && rough[i] > 205 && red[i] > green[i]*1.4 && green[i] > blue[i]*1.35).length,
        maxRed: Math.max(...red),
        heightVaries: new Set(samples(m.bumpMap,0)).size > 20,
        size: red.length,
        rgbSpace: m.map.colorSpace,
        maskSpace: m.roughnessMap.colorSpace
      }};
    }}""")
    assert maps["rawSteel"] > maps["size"] * .07, maps
    assert maps["oxide"] > maps["size"] * .10, maps
    assert maps["heightVaries"] and maps["maxRed"] > 158, maps
    assert maps["rgbSpace"] == "srgb" and maps["maskSpace"] == "", maps

    rough = page.locator("#scene-mat-roughness")
    rough.press("Home")
    page.wait_for_function(f"({MESH})().material.roughness === 0")
    rough.press("End")
    page.wait_for_function(f"({MESH})().material.roughness === 1")
    page.get_by_role("button", name="Points and faces", exact=True).click()
    page.wait_for_function(f"""() => {{
      const m = ({MESH})(), uv = m?.geometry.attributes.uv;
      return SceneEd.selected?.type === 'mesh' && m.material.metalnessMap &&
        uv?.count === m.geometry.attributes.position.count && new Set(uv.array).size > 1;
    }}""")
    page.get_by_role("button", name="Points and faces", exact=True).click()

    # Model mode is saved separately from the video timeline.
    page.evaluate("""async () => {
      const data = await serialize();
      loadText(data, 'Rust workshop.rip');
    }""")
    page.wait_for_function("Modeler.parts()[0]?.finish === 'rust'")
    page.evaluate("SceneEd.select(Modeler.parts()[0].id)")
    page.wait_for_function(f"Boolean(({MESH})()?.material.metalnessMap)")
    assert page.locator('.sced .insp [data-k="finish"]').input_value() == "rust"

    # The same material is available in a normal Scene editor world too.
    page.evaluate("""() => {
      setMode('video');
      const layer = addWorld('studio');
      SceneEd.open(layer);
      SceneEd.addKind('box');
    }""")
    page.locator('.sced .insp [data-k="finish"]').select_option("rust")
    page.wait_for_function(f"Boolean(({MESH})()?.material.metalnessMap)")
    assert page.get_by_role("button", name="Key Roughness at the playhead").is_visible()
    assert not errors, errors
    page.close()
    return screenshot


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader",
                  "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
        )
        updated = run(browser)
        if os.environ.get("RIPTIDE_RUST_BASELINE"):
            before = run(browser, old=True)
            assert before != updated
            folder = Path(os.environ["RIPTIDE_SMOKE_OUT"])
            folder.mkdir(parents=True, exist_ok=True)
            (folder / "rust-before.png").write_bytes(before)
            (folder / "rust-after.png").write_bytes(updated)
        browser.close()
    print("PASS: Model Materials shortcut, true steel and oxide regions, live roughness, mesh UVs, save/reopen, and Scene editor.")
