"""Copies of footage made with ffmpeg on this computer: light ones (proxies) to edit heavy footage smoothly while
exports still read the original, and full-size playable ones for footage the browser can't play (ProRes, DNxHD, AVI
and the like), H.264, or VP9 when the footage has transparency, so it is kept. Each is kept under ~/.riptide/copies,
named by what it was made from, so making it again is instant."""

from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

COPIES = Path(os.environ.get("RIPTIDE_COPIES") or Path.home() / ".riptide" / "copies")
KINDS = ("proxy", "playable")
NAME = re.compile(r"^[0-9a-f]{24}\.(mp4|webm)$")


class CopyError(Exception):
    pass


class NoFfmpeg(CopyError):
    pass


def _has_alpha(ffprobe: str | None, src: Path) -> bool:
    if not ffprobe:
        return False
    r = subprocess.run([ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=pix_fmt",
                        "-of", "default=nw=1:nk=1", str(src)], capture_output=True, text=True, timeout=60)
    return r.stdout.strip().startswith(("yuva", "rgba", "argb", "bgra", "abgr", "gbrap", "ya"))


def command(ffmpeg: str, src: Path, dst: Path, kind: str, alpha: bool) -> list[str]:
    cmd = [ffmpeg, "-y", "-loglevel", "error", "-i", str(src), "-map", "0:v:0", "-map", "0:a:0?"]
    if kind == "proxy":
        # 540 lines at most, a keyframe every 15 frames so scrubbing lands at once
        return cmd + ["-vf", "scale=-2:'min(540,ih)'", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-g", "15",
                      "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(dst)]
    if alpha:
        return cmd + ["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "18", "-row-mt", "1",
                      "-c:a", "libopus", "-b:a", "192k", str(dst)]
    return cmd + ["-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "medium", "-crf", "16",
                  "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", str(dst)]


def make(data: bytes, kind: str, name: str = "") -> tuple[Path, bool, bool]:
    """The copy's path, whether it kept transparency, and whether it was already made."""
    if kind not in KINDS:
        raise CopyError("kind is proxy or playable")
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise NoFfmpeg("ffmpeg is not installed. Run: brew install ffmpeg")
    COPIES.mkdir(parents=True, exist_ok=True)
    key = hashlib.sha1(kind.encode() + b":" + data).hexdigest()[:24]
    for done in (COPIES / f"{key}.mp4", COPIES / f"{key}.webm"):
        if done.is_file():
            return done, done.suffix == ".webm", True
    ext = os.path.splitext(name)[1].lower().lstrip(".")
    ext = ext if re.fullmatch(r"[a-z0-9]{1,5}", ext) else "mov"
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / f"in.{ext}"
        src.write_bytes(data)
        alpha = kind == "playable" and _has_alpha(shutil.which("ffprobe"), src)
        out = COPIES / f"{key}.{'webm' if alpha else 'mp4'}"
        part = Path(tmp) / out.name
        r = subprocess.run(command(ffmpeg, src, part, kind, alpha), capture_output=True, text=True, timeout=3600)
        if r.returncode != 0 or not part.is_file():
            raise CopyError("ffmpeg couldn't read that footage: " + r.stderr[-400:].strip())
        shutil.move(str(part), out)
    return out, alpha, False


def path(name: str) -> Path | None:
    p = COPIES / name
    return p if NAME.match(name) and p.is_file() else None
