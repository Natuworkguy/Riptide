"""Screens: their font, text alignment, centring and see-through background. Start server.py first."""
import os

from playwright.sync_api import sync_playwright

CHECK = r"""async () => {
  const R = {};
  S.layers = []; S.bg = '#0000ff'; refresh();
  const G = Proto.addScreen('phone');
  const a = makeLayer('text', {text: 'Hello', size: 40}); a.p.x = G.p.ax - 100; a.p.y = G.p.ay - 200; adopt([a]);
  const b = makeLayer('rect', {w: 80, h: 40}); b.p.x = G.p.ax - 60; b.p.y = G.p.ay - 120; adopt([b]);
  R.inside = a.parent === G.id && b.parent === G.id;
  R.changed = Proto.setFont(G, 'Georgia'); Proto.setAlign(G, 'left');
  R.font = a.p.font; R.align = a.p.align;
  // new text put on the screen takes its font and alignment
  const c = makeLayer('text', {text: 'New'}); c.p.x = G.p.ax; c.p.y = G.p.ay; adopt([c]);
  R.fresh = [c.parent === G.id, c.p.font, c.p.align];
  // text that already has its own font keeps it
  const d = makeLayer('text', {text: 'Own', font: 'Arial'}); d.p.x = G.p.ax; d.p.y = G.p.ay + 200; adopt([d]);
  R.own = d.p.font;
  // centring keeps what is on the screen in its middle, as one block
  G.p.center = 'both'; render();
  const bs = groupKids(G).map(L => box(L, time));
  const l = Math.min(...bs.map(b => b.x - b.ex)), r = Math.max(...bs.map(b => b.x + b.ex));
  const t = Math.min(...bs.map(b => b.y - b.ey)), bt = Math.max(...bs.map(b => b.y + b.ey));
  R.off = [Math.abs((l + r) / 2 - G.p.ax), Math.abs((t + bt) / 2 - G.p.ay)];
  const gaps = [a.p.x - b.p.x, a.p.y - b.p.y];
  G.p.center = 'x'; b.p.y += 50; render(); R.yKept = b.p.y; R.gapX = a.p.x - b.p.x - gaps[0];
  // along an auto layout that does not hug
  G.p.center = 'y'; G.p.layout = 'col'; G.p.hug = false; render();
  const cs = groupKids(G).map(L => box(L, time));
  R.colOff = Math.abs((Math.min(...cs.map(b => b.y - b.ey)) + Math.max(...cs.map(b => b.y + b.ey))) / 2 - G.p.ay);
  G.p.layout = 'none'; G.p.center = 'none';
  // a half see-through fill shows the canvas behind it
  G.p.ffill = '#ff0000'; G.p.fopacity = 50;
  const oc = document.createElement('canvas'); oc.width = S.w; oc.height = S.h; renderScene(oc.getContext('2d'), time, 1);
  const cb = canvasBox(G);
  R.mixed = [...oc.getContext('2d').getImageData(Math.round(cb.x - cb.ex + 4), Math.round(cb.y + cb.ey - 4), 1, 1).data];
  R.seeThrough = Proto.seeThrough(G);
  // the PNG keeps it see-through
  const res = await LIVE.ops.save_screen_png({screen: G.id, scale: 1});
  const img = new Image(); img.src = res.png; await img.decode();
  const k = document.createElement('canvas'); k.width = img.width; k.height = img.height;
  const kc = k.getContext('2d'); kc.drawImage(img, 0, 0);
  R.png = [res.w, res.h, [...kc.getImageData(4, img.height - 4, 1, 1).data]];
  R.css = Proto.cssFor([G]).includes('background: rgba(255, 0, 0, 0.5);');
  R.svg = Design.svgOf({ids: [G.id]}).svg.includes('fill-opacity="0.5"');
  R.style = (await LIVE.ops.style_screen({screen: G.name, font: 'Inter', text_align: 'right', center: 'y', fill_opacity: 0})).style;
  R.listed = LIVE.ops.list_screens().screens[0].style;
  R.next = (() => { const N = Proto.nextScreen(); return [N.p.fopacity, N.p.center, N.sfont, N.salign]; })();
  setSelection([G.id]); refresh();
  R.panel = ['#props .sec.screen', '#props [data-row="fopacity"]', '#props [data-row="center"]', '#props [data-smenu="font"]',
    '#props [data-smenu="align"]', '#props [data-spng]'].every(q => document.querySelector(q));
  return R;
}"""


def check(R):
    assert R["inside"]
    assert R["changed"] == 1 and R["font"] == "Georgia" and R["align"] == "left"
    assert R["fresh"] == [True, "Georgia", "left"]
    assert R["own"] == "Arial"
    assert max(R["off"]) < 0.02, R["off"]
    assert abs(R["gapX"]) < 0.02, "centring moves the block, not the layers apart"
    assert R["colOff"] < 0.5, R["colOff"]
    r, g, b, a = R["mixed"]
    assert abs(r - 128) <= 2 and g == 0 and abs(b - 127) <= 2 and a == 255, R["mixed"]
    assert R["seeThrough"]
    w, h, (pr, pg, pb, pa) = R["png"]
    assert (w, h) == (393, 852) and pr == 255 and pg == pb == 0 and abs(pa - 128) <= 2, R["png"]
    assert R["css"] and R["svg"]
    assert R["style"] == {"font": "Inter", "text_align": "right", "center": "y", "fill": "#ff0000",
                          "fill_opacity": 0, "see_through": True}
    assert R["listed"] == R["style"]
    assert R["next"] == [0, "y", "Inter", "right"]
    assert R["panel"]


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1400, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173"))
        page.wait_for_function("typeof Proto !== 'undefined'")
        check(page.evaluate(CHECK))
        assert not errors, errors
        browser.close()
    print("screens smoke passed")


if __name__ == "__main__":
    main()
