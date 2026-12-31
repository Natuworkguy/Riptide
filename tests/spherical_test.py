"""spherical.py: an MP4 marked as 360 video still plays, frame for frame, and says it is equirectangular."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import spherical  # noqa: E402


def run(tmp: Path, faststart: bool):
    src = tmp / ("fast.mp4" if faststart else "plain.mp4")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=128x64:rate=10:duration=1",
           "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"]
    if faststart:
        cmd += ["-movflags", "+faststart"]
    subprocess.run(cmd + [str(src)], check=True)
    data = src.read_bytes()
    marked = spherical.inject(data)
    assert spherical.is_marked(marked) and not spherical.is_marked(data)
    assert spherical.inject(marked) == marked, "marking twice changes nothing"
    out = tmp / ("fast-360.mp4" if faststart else "plain-360.mp4")
    out.write_bytes(marked)
    # every frame decodes the same as before
    def frames(p):
        r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-map", "0:v", "-f", "framemd5", "-"], capture_output=True, text=True, check=True)
        assert not r.stderr.strip(), r.stderr
        return [ln.split(",")[-1].strip() for ln in r.stdout.splitlines() if ln and not ln.startswith("#")]
    a, b = frames(src), frames(out)
    assert a == b and len(a) == 10, (len(a), len(b))
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(out), "-map", "0:a", "-f", "md5", "-"], capture_output=True, text=True, check=True)
    r0 = subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-map", "0:a", "-f", "md5", "-"], capture_output=True, text=True, check=True)
    assert r.stdout == r0.stdout, "the sound is the same"
    probe = json.loads(subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", str(out)], capture_output=True, text=True, check=True).stdout)
    v = next(s for s in probe["streams"] if s["codec_type"] == "video")
    side = [d for d in v.get("side_data_list", []) if "pherical" in d.get("side_data_type", "")]
    return side


def main():
    if not shutil.which("ffmpeg"):
        print("skipped: no ffmpeg")
        return
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        for fast in (True, False):
            side = run(tmp, fast)
            assert side and side[0].get("projection") == "equirectangular", side
    try:
        spherical.inject(b"\x00\x00\x00\x08free")
        raise AssertionError("a file with no moov is refused")
    except ValueError:
        pass
    print("all passed")


if __name__ == "__main__":
    main()
