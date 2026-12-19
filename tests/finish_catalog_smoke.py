"""Exercise the built-in Finish picker in both editors with Chromium/WebGL."""
import base64
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173")
MATERIAL = """() => {
  const p = SceneEd.selected, root = p && SceneEd.api.findNode(p.id);
  let shape;
  root?.traverse(n => { if (n.isMesh && !shape) shape = n; });
  return shape?.material;
}"""


def check_picker(page, catalog, collect=False):
    picker = page.locator(".sced .insp [data-k=finish]")
    assert picker.locator("optgroup").count() >= 5
    assert set(picker.locator("option").evaluate_all("(opts) => opts.map(o => o.value)")) == set(catalog)
    for i, name in enumerate(catalog):
        picker.select_option(name)
        page.wait_for_function(f"""name => {{
          const m = ({MATERIAL})();
          const p = SceneEd.selected;
          return p?.finish === name && m === World.finish(name) && m.isMeshPhysicalMaterial;
        }}""", arg=name)
        if collect:
            page.evaluate("""async ([i, name]) => {
                await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
                const src = SceneEd.api.canvas, board = window.testFinishBoard, g = board.getContext('2d');
                const col = i % 5, row = Math.floor(i / 5), x = 12 + col * 216, y = 66 + row * 203;
                const cut = Math.min(src.width, src.height) * .87;
                g.drawImage(src, (src.width-cut)/2, (src.height-cut)/2, cut, cut, x+13, y, 178, 178);
                g.fillStyle = '#e9eaeb'; g.font = '600 15px system-ui'; g.fillText(name, x+13, y+194);
                const bytes = g.getImageData(x+13,y,178,178).data;
                window.testFinishFrames.push(Array.from(bytes.filter((_,j) => j % 139 === 0)).join(','));
            }""", [i, name])


def run(browser):
    page = browser.new_page(viewport={"width": 1250, "height": 770})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_function("typeof Modeler !== 'undefined'")
    catalog = page.evaluate("World.FINISHES")
    assert len(catalog) >= 25
    page.locator("#mode").click()
    page.get_by_text("Make 3D things on a grid, to print or to film", exact=True).click()
    page.locator('[data-m="add:sphere"]').click()
    page.get_by_role("button", name="Materials", exact=True).click()
    page.evaluate("""n => {
      SceneEd.frame(SceneEd.selected.id);
      Modeler.look('persp');
      // Hide guides without selecting a different prop, so the picker stays active.
      SceneEd.extras.push({ helpers: () => false });
      const board = document.createElement('canvas');
      board.width = 1092; board.height = 77 + Math.ceil(n/5) * 203;
      const g = board.getContext('2d'); g.fillStyle = '#151619'; g.fillRect(0,0,board.width,board.height);
      g.fillStyle = '#f4f4f6'; g.font = '600 25px system-ui'; g.fillText('Riptide • Model mode finish test', 17, 34);
      window.testFinishBoard = board; window.testFinishFrames = [];
      SceneEd.redraw();
    }""", len(catalog))
    check_picker(page, catalog, collect=True)
    unique = page.evaluate("new Set(window.testFinishFrames).size")
    assert unique >= len(catalog) - 2, (unique, len(catalog))
    out = os.environ.get("RIPTIDE_SMOKE_OUT")
    if out:
        Path(out).mkdir(parents=True, exist_ok=True)
        data = page.evaluate("window.testFinishBoard.toDataURL('image/jpeg', .92).split(',')[1]")
        (Path(out) / "Riptide Model material sampler.jpg").write_bytes(base64.b64decode(data))

    picker = page.locator(".sced .insp [data-k=finish]")
    picker.select_option("wood")
    tint = page.locator('.sced .insp [data-k="color"]')
    tint.fill("#827263")
    page.get_by_role("button", name="Use finish colour").click()
    page.wait_for_function("!SceneEd.selected.color")
    assert tint.input_value() == "#ba8352"

    # The same source file can occupy both roles; only albedo should decode as sRGB.
    page.evaluate("""() => {
        const t = document.createElement('canvas');
        t.width=t.height=4;
        t.getContext('2d').fillRect(0,0,4,4);
        const url=t.toDataURL();
        S.assets['material-test'] = { kind:'material', name:'Test material', maps:{color:url,rough:url} };
        SceneEd.refreshUI();
    }""")
    picker.select_option("lib:material-test")
    page.wait_for_function(f"""() => {{
        const m=({MATERIAL})();
        return m?.map?.image?.width === 4 && m.roughnessMap?.image?.width === 4;
    }}""")
    assert page.evaluate(f"""() => {{
        const m=({MATERIAL})();
        return m.map.colorSpace === 'srgb' && m.roughnessMap.colorSpace === '';
    }}""")
    page.evaluate("""() => {
        delete S.assets['material-test'];
        setMode('video');
        SceneEd.open(addWorld('studio'));
        SceneEd.addKind('box');
    }""")
    check_picker(page, catalog)
    assert not errors, errors
    page.close()
    print(f"PASS: {len(catalog)} finishes selectable and rendered in Model and Scene; "
          f"{unique} distinct Model viewport frames; tint reset and import colour spaces verified.")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader",
                  "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
        try:
            run(browser)
        finally:
            browser.close()
