"""Collage art, frosted glass and marker strokes. Start server.py first."""
import os

from playwright.sync_api import sync_playwright

CHECK = r"""async () => {
  const R = {};
  const made = await LIVE.ops.make_collage({letter: 'R', line1: 'VECTOR', line2: 'TO', seed: 3});
  R.made = [made.ok, made.width, made.height];
  R.names = S.layers.map(L => L.name);
  time = S.dur; render();
  // how many pixels in a strip across the stroke are part-way between the ink and the paper
  const soft = c => { let n = 0; const d = c.getContext('2d').getImageData(100, 80, 200, 40).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 40 && d[i] < 230) n++; return n; };
  const at = (c, x, y) => [...c.getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data];
  const shot = () => { const c = document.createElement('canvas'); c.width = S.w; c.height = S.h; renderScene(c.getContext('2d'), time, 1); return c; };
  // the word is white only where it crosses the letter
  const knock = S.layers.find(L => L.name === 'Word over the letter');
  R.matte = knock.p.matte;
  // frosted glass blurs what is under it: a sharp edge behind a pane comes out soft
  S.layers = []; S.bg = '#ffffff'; S.w = 400; S.h = 200;
  makeLayer('rect', {x: 100, y: 100, w: 200, h: 200, radius: 0, fill: '#000000', strokeWidth: 0});
  const P = makeLayer('rect', {x: 200, y: 100, w: 160, h: 120, radius: 0, fill: '#ffffff', strokeWidth: 0, frost: 0, frostTint: 0, frostEdge: 0});
  P.hidden = true; let c = shot(); R.sharp = [at(c, 196, 100)[0], at(c, 204, 100)[0]];
  P.hidden = false; P.p.frost = 10; c = shot(); R.soft = [at(c, 196, 100)[0], at(c, 204, 100)[0]];
  R.outside = at(c, 205, 30)[0];
  P.p.frostTint = 100; P.p.fill = '#ff0000'; c = shot(); R.tinted = at(c, 230, 100);
  // a marker stroke has a ragged, see-through edge, and multiplied it does not darken itself
  S.layers = [];
  const M = makeLayer('path', {x: 200, y: 100, w: 300, h: 60, pathd: 'M10 50 L290 50', vb: '0 0 300 100', stroke: '#1479f0', strokeWidth: 30, marker: 0, pfill: false});
  c = shot(); R.solidEdge = at(c, 200, 100); R.solidSoft = soft(c);
  M.p.marker = 80; c = shot(); R.markerMid = at(c, 200, 100); R.markerSoft = soft(c);
  M.blend = 'multiply'; c = shot(); R.multiplied = at(c, 200, 100);
  setSelection([P.id]); refresh();
  return R;
}"""


def check(R):
    assert R["made"] == [True, 1280, 600]
    for name in ["Map", "Letter", "Word", "Word over the letter", "Shape", "Bar", "Arrow", "Fine line", "Glass 1", "Glass pill"]:
        assert name in R["names"], name
    # the white word sits just under the letter's copy that it is seen through
    names = R["names"]
    assert names.index("Letter (shape for the white word)") == names.index("Word over the letter") + 1
    assert R["matte"] == "alpha"
    assert R["sharp"][0] < 10 and R["sharp"][1] > 245, R["sharp"]
    assert 40 < R["soft"][0] and R["soft"][1] < 215, R["soft"]
    assert R["outside"] > 245
    r, g, b, a = R["tinted"]
    assert r > 200 and g < 60 and b < 60, R["tinted"]
    mr, mg, mb, _ = R["markerMid"]
    assert mb > 200 and mr < 80, R["markerMid"]
    assert R["solidEdge"][2] > 200 and R["solidEdge"][0] < 80, R["solidEdge"]
    assert R["markerSoft"] > R["solidSoft"] * 1.5, (R["markerSoft"], R["solidSoft"])
    assert R["multiplied"][2] > 200 and R["multiplied"][0] < 80, R["multiplied"]


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1400, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173"))
        page.wait_for_function("typeof Collage !== 'undefined'")
        check(page.evaluate(CHECK))
        assert not errors, errors
        browser.close()
    print("collage smoke passed")


if __name__ == "__main__":
    main()
