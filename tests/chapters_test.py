"""The markers become an exported video's own chapters: the list is put in order and starts at the beginning, the
metadata file reads back, and (where ffmpeg is installed) a made video carries them."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import chapters  # noqa: E402

fails = 0


def check(name, ok, got=None):
    global fails
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f": {got!r}"))
    fails += 0 if ok else 1


c = chapters.clean([{"t": 2.5, "title": "Part two"}, {"t": 0.8, "title": "Intro; the = sign"}, {"t": 0.85, "title": "too close"},
                    {"t": 9, "title": "past the end"}, {"t": "x"}, {"t": 3.2}], 4.0)
check("in order, from the start, one too close and one past the end left out", [x["t"] for x in c] == [0.0, 0.8, 2.5, 3.2], c)
check("a chapter at the start, and one with no name gets a number", c[0]["title"] == "Start" and c[3]["title"] == "Chapter 4", c)
m = chapters.metadata(c, 4.0)
check("the metadata file's marks are escaped", "title=Intro\\; the \\= sign" in m, m)
check("each chapter ends where the next starts, the last at the end", "START=800\nEND=2500" in m and "START=3200\nEND=4000" in m, m)
check("fewer than two chapters adds nothing", chapters.args([{"t": 0, "title": "Only"}], 4.0, Path(tempfile.gettempdir()), 1) == ([], []))

ff, fp = shutil.which("ffmpeg"), shutil.which("ffprobe")
if ff and fp:
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        ins, outs = chapters.args([{"t": 0, "title": "Intro"}, {"t": 1.5, "title": "Middle"}, {"t": 3, "title": "End"}], 4.0, d, 1)
        out = d / "v.mp4"
        cmd = [ff, "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=64x64:d=4:r=10"] + ins + outs + ["-c:v", "libx264", "-pix_fmt", "yuv420p", str(out)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        check("ffmpeg writes the video", r.returncode == 0, r.stderr[-300:])
        if r.returncode == 0:
            p = subprocess.run([fp, "-v", "error", "-show_chapters", "-of", "json", str(out)], capture_output=True, text=True)
            got = [(round(float(x["start_time"]), 2), x.get("tags", {}).get("title")) for x in json.loads(p.stdout or "{}").get("chapters", [])]
            check("the video carries its three chapters", got == [(0.0, "Intro"), (1.5, "Middle"), (3.0, "End")], got)
else:
    print("skip the video itself: ffmpeg is not installed here")

print("all passed" if not fails else f"{fails} failed")
sys.exit(1 if fails else 0)
