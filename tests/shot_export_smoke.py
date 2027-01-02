"""Exercise the real editor and video encoder. Start server.py first."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import sync_playwright


def run(browser, out):
    page = browser.new_page(viewport={"width": 1200, "height": 800})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173"))
    page.wait_for_function("typeof Shots !== 'undefined'")

    ranges = page.evaluate("""() => [
        shotExportRange([{t: 1.11}, {t: .615}, {t: .615}, {t: NaN}], .4, 1.4, .7, 24),
        shotExportRange([{t: .615}, {t: 1.11}], .4, 1.4, .615, 24),
        shotExportRange([], .4, 1.4, .399, 24),
        shotExportRange([{t: .5}, {t: .501}], .4, 1.4, .5, 24),
    ]""")
    assert ranges[0] == ranges[1] == {
        "number": 2, "first": 15, "start": 15 / 24, "end": 1.11, "frames": 12, "duration": .5,
    }
    assert ranges[2] is None and ranges[3]["frames"] == 1
    assert page.evaluate("shotExportRange([{t:.501},{t:.502}], 0, 1, .501, 24).frames") == 0

    page.evaluate("""() => {
      S.layers = []; S.w = 320; S.h = 180; S.dur = 1; time = .36; projectName = 'Studio cuts';
      const L = addWorld('studio');
      const cameras = [
        {id:'A', name:'Wide', type:'camera', at:[0,1.4,4], turn:[-8, 0, 0], lens:35},
        {id:'B', name:'Close-up', type:'camera', at:[.3,1.0,3], turn:[-5, 0, 0], lens:50},
      ];
      L.in = .11; L.out = .91;
      Object.assign(L.p, {pace: 50, clock: .1, grain:0, bloom:0, dof:0,
        defaultCam:'A', shots:[{t:.251,cam:'B'}, {t:.499,cam:'A'}],
        objects:[...cameras, {id:'subject', type:'sphere', at:[0,.5,0],
          size:[1,1,1], color:'#ed732f', finish:'copper'}]});
      time = .36; sel = L.id; refresh();
      window.sampledShotFrames = [];
      const seek = seekVideos;
      seekVideos = async (t, ...args) => {
        sampledShotFrames.push([t, World.shotAt(L.p, t)]);
        return await seek(t, ...args);
      };

    }""")
    page.locator("#export").click()
    range_button = page.get_by_role("button", name="Current shot")
    assert range_button.is_enabled()
    page.locator('[data-k=fps][data-v="24"]').click()
    page.locator('[data-k=res][data-v="0"]').click()
    range_button.click()
    assert "5 frames · Shot 2 · Close-up" in page.locator(".formnote").inner_text()
    with page.expect_download(timeout=180000) as completed:
        page.locator("[data-ok]").click()
    item = completed.value
    assert item.suggested_filename == "Studio cuts-shot-02.mp4"
    video = out / item.suggested_filename
    item.save_as(video)
    stream = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=nb_frames,r_frame_rate,width,height", "-of", "json", video,
    ]))["streams"][0]
    assert stream == {"width": 320, "height": 180, "r_frame_rate": "24/1", "nb_frames": "5"}, stream
    assert page.evaluate("sampledShotFrames") == [[f / 24, "B"] for f in range(7, 12)]
    assert not errors, errors
    print(f"PASS: Export → Current shot rendered 5 frames at 24 fps; {video}")


if __name__ == "__main__":
    out = Path(os.environ.get("RIPTIDE_SMOKE_OUT", tempfile.mkdtemp(prefix="riptide-shot-")))
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"), args=[
            "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
            "--disable-dev-shm-usage",
        ])
        try:
            run(browser, out)
        finally:
            browser.close()
