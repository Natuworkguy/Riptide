"""Chapters in an exported video: the project's markers as the file's own chapters (players and video sites list
them), written with ffmpeg's metadata file. Kept apart from the server so it can be tested without it."""
from __future__ import annotations

from pathlib import Path


def clean(chapters, duration: float) -> list[dict]:
    """The chapters asked for, as [{t, title}] with t in seconds from the video's start: in order, inside the video,
    one at the very start, and none closer than a tenth of a second to the one before."""
    out = []
    for c in chapters if isinstance(chapters, list) else []:
        try:
            t = float(c.get("t", 0))
        except (TypeError, ValueError, AttributeError):
            continue
        title = str(c.get("title") or "").strip()[:200]
        if t != t or t < 0 or (duration > 0 and t >= duration):
            continue
        out.append({"t": t, "title": title})
    out.sort(key=lambda c: c["t"])
    kept = []
    for c in out:
        if kept and c["t"] - kept[-1]["t"] < 0.1:
            continue
        kept.append(c)
    if kept and kept[0]["t"] > 0.05:
        kept.insert(0, {"t": 0.0, "title": "Start"})
    elif kept:
        kept[0]["t"] = 0.0
    for i, c in enumerate(kept):
        if not c["title"]:
            c["title"] = f"Chapter {i + 1}"
    return kept


def _esc(s: str) -> str:
    # the metadata file's own marks, and line ends, taken as letters
    return "".join("\\" + ch if ch in "=;#\\\n" else ch for ch in s)


def metadata(chapters: list[dict], duration: float) -> str:
    lines = [";FFMETADATA1"]
    for i, c in enumerate(chapters):
        start = int(round(c["t"] * 1000))
        end = int(round((chapters[i + 1]["t"] if i + 1 < len(chapters) else max(duration, c["t"] + 0.001)) * 1000))
        lines += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={start}", f"END={max(start + 1, end)}", f"title={_esc(c['title'])}"]
    return "\n".join(lines) + "\n"


def args(chapters, duration: float, folder: Path, index: int) -> tuple[list[str], list[str]]:
    """ffmpeg's arguments that add the chapters: the metadata file as input number INDEX, and the output option that
    takes its chapters; both empty when there are fewer than two."""
    ch = clean(chapters, duration)
    if len(ch) < 2:
        return [], []
    meta = folder / "chapters.txt"
    meta.write_text(metadata(ch, duration), encoding="utf-8")
    return ["-f", "ffmetadata", "-i", str(meta)], ["-map_chapters", str(index)]
