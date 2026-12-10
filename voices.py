"""Voices: the people and characters in Riptide's 3D worlds speak their lines out loud, in a Phonon voice made on
this computer.

Phonon is a small text-to-speech model that runs on the CPU with no connection. Its English model, Phonon 31m
(Apache 2.0), comes with a few dozen voices. Nothing is fetched until it is asked for: the editor's Download button
runs `download()`, which installs the runtime (the ptts package, pinned) into ~/.riptide/voices/lib and fetches the
model's files, pinned to one revision and each checked against the size and hash the hub lists for it, into
~/.riptide/voices/phonon-31m-en, saying how far it has got as it goes. From then on it works offline. What a voice
says is kept in ~/.riptide/voices/said, so a line already said is not made again.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import shutil
import subprocess  # nosec B404 -- pip, with fixed arguments
import sys
import threading
import urllib.parse
import urllib.request
import wave
from pathlib import Path

REPO = "gradium/phonon-31m-en"
REVISION = "92741c5b07d085ff840e26fea8ce43110b87852f"
MODEL = "Phonon 31m"
RUNTIME = "ptts==0.8.4"
PIP = (RUNTIME, "numpy")
LANG = "en"
LONGEST = 600                # characters a line may have
CHUNK = 1 << 20

_lock = threading.Lock()     # one download or set-up at a time
_said_lock = threading.Lock()  # and one line said at a time
_tts = None
STATE = {"step": "", "error": "", "busy": False, "done": 0, "total": 0}


class VoiceError(Exception):
    pass


def hub() -> str:
    # where the model comes from; the tests point it at a stand-in
    return (os.environ.get("RIPTIDE_VOICE_HUB") or "https://huggingface.co").rstrip("/")


def folder() -> Path:
    return Path(os.environ.get("RIPTIDE_HOME") or Path.home() / ".riptide") / "voices"


def model_dir() -> Path:
    return folder() / REPO.split("/")[1]


def _lib() -> Path:
    return folder() / "lib"


def _marker() -> Path:
    return model_dir() / "riptide.json"


def _importable() -> bool:
    lib = str(_lib())
    if lib not in sys.path and _lib().exists():
        sys.path.insert(0, lib)
    import importlib.util
    return importlib.util.find_spec("ptts") is not None and importlib.util.find_spec("numpy") is not None


def downloaded() -> bool:
    try:
        return json.loads(_marker().read_text()).get("revision") == REVISION
    except (OSError, ValueError):
        return False


def voice_names() -> list[str]:
    """The model's own voices, by name, from its voices folder (and "default" for its default voice)."""
    if _tts is not None:
        return list(_tts.voices)
    d = model_dir()
    names = sorted({p.stem for p in (d / "voices").glob("*.safetensors")} | {p.stem for p in (d / "embeddings").glob("*.safetensors")})
    if (d / "default-voice.safetensors").exists() and "default" not in names:
        names.append("default")
    return names


def _size_on_disk() -> int:
    return sum(p.stat().st_size for p in model_dir().rglob("*") if p.is_file()) if model_dir().exists() else 0


def status() -> dict:
    ready = downloaded()
    return {"ready": ready, "loaded": _tts is not None, "busy": STATE["busy"], "step": STATE["step"], "error": STATE["error"],
            "done": STATE["done"], "total": STATE["total"], "model": MODEL, "voices": voice_names() if ready else [],
            "size": _size_on_disk() if ready else 0}


# ----- getting it -----
def _get(url: str, timeout: float = 60):
    req = urllib.request.Request(url, headers={"User-Agent": "Riptide"})
    return urllib.request.urlopen(req, timeout=timeout)  # nosec B310 -- the hub's https address, or a test stand-in


def _wanted(listing: list[dict]) -> list[dict]:
    """The files a local checkpoint needs, from the hub's list of the repo: config, tokenizer, the q8 weights (or the
    full ones if there are none), the default voice and the voices."""
    files = {f["path"]: f for f in listing if f.get("type") == "file"}
    weights = "model.q8.gguf" if "model.q8.gguf" in files else "model.safetensors"
    need = ["config.json", "tokenizer.json", weights]
    missing = [n for n in need if n not in files]
    if missing:
        raise VoiceError(f"The voice model's files were not all there ({', '.join(missing)} missing).")
    extra = [p for p in files if p == "default-voice.safetensors"
             or (p.count("/") == 1 and p.split("/")[0] in ("voices", "embeddings") and p.endswith(".safetensors"))]
    return [files[p] for p in need + sorted(extra)]


def _safe(rel: str) -> Path:
    target = (model_dir() / rel).resolve()
    if model_dir().resolve() not in target.parents:
        raise VoiceError("The voice model listed a file outside its folder, so it was not used.")
    return target


def _fetch(f: dict) -> None:
    rel, size = f["path"], int(f.get("size") or 0)
    lfs = f.get("lfs") or {}
    want_sha = lfs.get("oid") or lfs.get("sha256")
    size = int(lfs.get("size") or size)
    target = _safe(rel)
    if target.exists() and target.stat().st_size == size and not want_sha:
        STATE["done"] += size
        return
    if target.exists() and want_sha and target.stat().st_size == size:
        h = hashlib.sha256()
        with target.open("rb") as fh:
            for block in iter(lambda: fh.read(CHUNK), b""):
                h.update(block)
        if h.hexdigest() == want_sha:
            STATE["done"] += size
            return
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_name(target.name + ".part")
    h, got = hashlib.sha256(), 0
    url = f"{hub()}/{REPO}/resolve/{REVISION}/{urllib.parse.quote(rel)}"
    with _get(url, timeout=120) as r, part.open("wb") as out:
        while True:
            block = r.read(CHUNK)
            if not block:
                break
            out.write(block)
            h.update(block)
            got += len(block)
            STATE["done"] += len(block)
    if size and got != size:
        part.unlink(missing_ok=True)
        raise VoiceError(f"{rel} came down short ({got} of {size} bytes). Try again.")
    if want_sha and h.hexdigest() != want_sha:
        part.unlink(missing_ok=True)
        raise VoiceError(f"{rel} was not the file expected, so it was not used.")
    part.replace(target)


def _model() -> None:
    STATE["step"] = "Looking up the voice model"
    try:
        with _get(f"{hub()}/api/models/{REPO}/tree/{REVISION}?recursive=true") as r:
            listing = json.loads(r.read())
        files = _wanted(listing)
        STATE["total"] = sum(int((f.get("lfs") or {}).get("size") or f.get("size") or 0) for f in files)
        STATE["done"] = 0
        STATE["step"] = f"Downloading {MODEL} and its voices"
        model_dir().mkdir(parents=True, exist_ok=True)
        for f in files:
            _fetch(f)
    except OSError as exc:
        raise VoiceError(f"Could not download the voices ({exc}). They need the internet once.") from exc
    _marker().write_text(json.dumps({"repo": REPO, "revision": REVISION, "files": [f["path"] for f in files]}))


def _install() -> None:
    STATE["step"] = "Installing the voice runtime (once)"
    _lib().mkdir(parents=True, exist_ok=True)
    done = subprocess.run(  # nosec B603
        [sys.executable, "-m", "pip", "install", "-q", "--disable-pip-version-check", "--target", str(_lib()), *PIP],
        capture_output=True, text=True, check=False)
    if done.returncode or not _importable():
        tail = (done.stderr or done.stdout).strip().splitlines()[-1:] or ["pip failed"]
        raise VoiceError("Could not install what the voices need: " + tail[0])


def _setup() -> None:
    try:
        if not _importable():
            _install()
        if not downloaded():
            _model()
        STATE["step"] = ""
        STATE["error"] = ""
    except Exception as exc:  # noqa: BLE001 -- said to the editor, which shows it
        STATE["error"] = str(exc)
        STATE["step"] = ""
    finally:
        STATE["busy"] = False


def download() -> dict:
    """Start getting the runtime and the model in the background (once); how far it has got is in status()."""
    with _lock:
        if not STATE["busy"] and not (downloaded() and _importable()):
            STATE.update(busy=True, error="", done=0, total=0, step="Starting")
            threading.Thread(target=_setup, daemon=True).start()
    return status()


def remove() -> dict:
    """Take the model and what it has said off this computer (the runtime stays, it is small)."""
    global _tts
    with _lock:
        if STATE["busy"]:
            raise VoiceError("The voices are still downloading.")
        with _said_lock:
            _tts = None
            for d in (model_dir(), folder() / "said"):
                if d.exists():
                    shutil.rmtree(d)
    return status()


# ----- saying -----
def _load():
    global _tts
    if _tts is None:
        if not downloaded():
            raise VoiceError("The voices are not downloaded yet.")
        if not _importable():
            raise VoiceError("The voice runtime is not installed yet. Download the voices again.")
        os.environ.setdefault("HF_HUB_OFFLINE", "1")   # the model is all here: never reach out for it
        import ptts  # pylint: disable=import-outside-toplevel
        quant = "q8_0" if (model_dir() / "model.q8.gguf").exists() else None
        _tts = ptts.TTS(str(model_dir()), quant=quant, lang=LANG)
    return _tts


def _wav(samples, rate: int) -> bytes:
    import numpy as np  # pylint: disable=import-outside-toplevel
    pcm = (np.clip(np.asarray(samples, dtype=np.float32).reshape(-1), -1, 1) * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


def say(text: str, voice: str = "") -> bytes:
    """TEXT said in VOICE (one of voice_names(); the model's own voice when empty), as a mono 16-bit WAV."""
    text = " ".join(str(text or "").split())
    if not text:
        raise VoiceError("There are no words to say.")
    if len(text) > LONGEST:
        raise VoiceError(f"A line can have up to {LONGEST} characters. Split it in two.")
    voice = str(voice or "").strip()
    key = hashlib.sha256(json.dumps([REPO, REVISION, voice, text]).encode()).hexdigest()[:32]
    kept = folder() / "said" / f"{key}.wav"
    if kept.exists():
        return kept.read_bytes()
    with _said_lock:
        tts = _load()
        if voice and voice not in tts.voices:
            raise VoiceError(f"There is no voice called {voice}. The voices are: {', '.join(tts.voices)}.")
        try:
            samples = tts.synth(text, voice=voice or None)
        except Exception as exc:  # noqa: BLE001 -- said to the editor
            raise VoiceError(f"The voice could not say that: {exc}") from exc
        data = _wav(samples, int(tts.sample_rate))
    kept.parent.mkdir(parents=True, exist_ok=True)
    part = kept.with_name(kept.name + ".part")
    part.write_bytes(data)
    part.replace(kept)
    return data
