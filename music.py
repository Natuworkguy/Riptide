"""Music played on recordings of real instruments, for the editor: a score (a list of notes) in, a WAV out.

The playing is tools/sampler.py's, on the public domain VSCO 2 Community Edition library: an upright piano, string
sections, brass, woodwinds, harp and timpani, each note a recording of a player. The instruments a score uses are
fetched the first time (git, only their folders), and what the playing needs (numpy) is installed once, beside
Riptide, not into the system. What has been played is kept, so the same score is not played twice.
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import shutil
import subprocess  # nosec B404 -- pip, with fixed arguments
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).parent
HOME = Path.home() / ".riptide" / "music"
LIB = HOME / "lib"
PLAYED = HOME / "played"
KEEP = 40            # scores kept, played
MAX_NOTES = 6000
MAX_SECONDS = 600

_lock = threading.Lock()
_sampler = None


class MusicError(Exception):
    """Said to the editor, which shows it."""


def _numpy() -> None:
    if LIB.exists() and str(LIB) not in sys.path:
        sys.path.insert(0, str(LIB))
    if importlib.util.find_spec("numpy") is not None:
        return
    LIB.mkdir(parents=True, exist_ok=True)
    done = subprocess.run(  # nosec B603
        [sys.executable, "-m", "pip", "install", "-q", "--disable-pip-version-check", "--target", str(LIB), "numpy"],
        capture_output=True, text=True, check=False)
    importlib.invalidate_caches()
    if done.returncode or importlib.util.find_spec("numpy") is None:
        tail = (done.stderr or done.stdout).strip().splitlines()[-1:] or ["pip failed"]
        raise MusicError("Could not install what playing music needs: " + tail[0])


def _player():
    global _sampler
    if _sampler is None:
        _numpy()
        spec = importlib.util.spec_from_file_location("riptide_sampler", ROOT / "tools" / "sampler.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _sampler = mod
    return _sampler


def status() -> dict:
    """Which instruments are here already (the rest are fetched when a score first needs them)."""

    have = {}
    try:
        s = _player()
        for name, spec in s.INSTRUMENTS.items():
            have[name] = all((s.HOME / d).is_dir() and any((s.HOME / d).glob("*.wav")) for d in spec["dirs"])
        names, sections = list(s.INSTRUMENTS), dict(s.SECTIONS)
    except MusicError as exc:
        return {"ready": False, "error": str(exc), "git": shutil.which("git") is not None}
    return {"ready": True, "git": shutil.which("git") is not None, "instruments": names, "sections": sections, "here": have}


def _check(score: dict) -> dict:
    if not isinstance(score, dict) or not isinstance(score.get("notes"), list) or not score["notes"]:
        raise MusicError("A score is {\"bpm\": 90, \"notes\": [{\"i\": \"piano\", \"t\": 0, \"n\": \"C4\", \"d\": 1}]}")
    if len(score["notes"]) > MAX_NOTES:
        raise MusicError(f"A score can have up to {MAX_NOTES} notes")
    beat = 60 / float(score["bpm"]) if score.get("bpm") else 1.0
    end = max(float(n.get("t", 0)) + float(n.get("d", 1)) for n in score["notes"] if isinstance(n, dict)) * beat
    if end > MAX_SECONDS:
        raise MusicError(f"That score runs {round(end)} seconds: up to {MAX_SECONDS}")
    return score


def play(score: dict) -> bytes:
    """SCORE played, as a 16-bit stereo WAV at 44.1 kHz."""

    score = _check(score)
    # the player's own code is part of the key: a score played before it changed is played again
    player = (ROOT / "tools" / "sampler.py").read_bytes()
    key = hashlib.sha256(json.dumps(score, sort_keys=True).encode() + player).hexdigest()[:24]
    out = PLAYED / f"{key}.wav"
    if out.exists():
        return out.read_bytes()
    with _lock:
        if out.exists():
            return out.read_bytes()
        if shutil.which("git") is None:
            raise MusicError("Playing on real instruments needs git, to fetch the instruments the first time")
        s = _player()
        try:
            mix = s.render(score)
        except subprocess.CalledProcessError as exc:
            raise MusicError("Could not fetch the instruments: is this computer online?") from exc
        except (ValueError, RuntimeError, KeyError, TypeError) as exc:
            raise MusicError(str(exc)) from exc
        PLAYED.mkdir(parents=True, exist_ok=True)
        part = out.with_suffix(".part")
        s.write_wav(str(part), mix)
        part.replace(out)
        # the oldest played scores go, past KEEP
        kept = sorted(PLAYED.glob("*.wav"), key=lambda f: f.stat().st_mtime)
        for old in kept[:-KEEP]:
            old.unlink(missing_ok=True)
    return out.read_bytes()
