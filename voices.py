"""Voices: the people and characters in Riptide's 3D worlds speak their lines out loud, in a Phonon voice made on
this computer.

Phonon is a small text-to-speech model that runs on the CPU with no connection. Its English model, Phonon 31m
(Apache 2.0), comes with a few dozen voices. Nothing is fetched until it is asked for: the editor's Download button
runs `download()`, which installs the runtime (the ptts package, pinned) into ~/.riptide/voices/lib and fetches the
model's files, pinned to one revision and each checked against the size and hash the hub lists for it, into
~/.riptide/voices/phonon-31m-en, saying how far it has got as it goes. From then on it works offline. What a voice
says is kept in ~/.riptide/voices/said, so a line already said is not made again.

The model comes with one voice of its own. Phonon's voice catalog has many more, each a small file: the editor lists
the catalog's English voices with what each sounds like (`catalog()`), and More voices fetches them (`more()`), pinned
and checked the same way, into ~/.riptide/voices/catalog, next to a voices.jsonl of the ones that are here. The model
looks voices up there, so they work offline too.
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
CATALOG_REPO = "gradium/phonon-voices"
CATALOG_REVISION = "a0637bef1714e5a42545a52932fedd71ed9ed522"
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


def catalog_dir() -> Path:
    return folder() / "catalog"


def _local_catalog() -> list[dict]:
    """The catalog voices on this computer, as the catalog lists them."""
    out = []
    try:
        lines = (catalog_dir() / "voices.jsonl").read_text(encoding="utf-8").splitlines()
    except OSError:
        return out
    for line in lines:
        try:
            v = json.loads(line)
        except ValueError:
            continue
        if isinstance(v, dict) and isinstance(v.get("name"), str):
            out.append(v)
    return out


def voice_names() -> list[str]:
    """The voices to speak in, by name: the model's own ("default" for its default voice), then the catalog voices
    fetched with More voices."""
    if _tts is not None:
        names = list(_tts.voices)
    else:
        d = model_dir()
        names = sorted({p.stem for p in (d / "voices").glob("*.safetensors")} | {p.stem for p in (d / "embeddings").glob("*.safetensors")})
        if (d / "default-voice.safetensors").exists() and "default" not in names:
            names.append("default")
    for v in _local_catalog():
        if v["name"] not in names:
            names.append(v["name"])
    return names


def _about() -> dict:
    """What each catalog voice on this computer sounds like, in the catalog's words."""
    return {v["name"]: str(v.get("description") or "") for v in _local_catalog()}


def _size_on_disk() -> int:
    return sum(p.stat().st_size for d in (model_dir(), catalog_dir()) if d.exists() for p in d.rglob("*") if p.is_file())


def status() -> dict:
    ready = downloaded()
    return {"ready": ready, "loaded": _tts is not None, "busy": STATE["busy"], "step": STATE["step"], "error": STATE["error"],
            "done": STATE["done"], "total": STATE["total"], "model": MODEL, "voices": voice_names() if ready else [],
            "about": _about() if ready else {}, "size": _size_on_disk() if ready else 0}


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


def _safe(rel: str, root: Path | None = None) -> Path:
    root = (root or model_dir()).resolve()
    target = (root / rel).resolve()
    if root not in target.parents:
        raise VoiceError("The voices listed a file outside their folder, so it was not used.")
    return target


def _fetch(f: dict, root: Path | None = None, base: str = "") -> None:
    rel, size = f["path"], int(f.get("size") or 0)
    lfs = f.get("lfs") or {}
    want_sha = lfs.get("oid") or lfs.get("sha256")
    size = int(lfs.get("size") or size)
    target = _safe(rel, root)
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
    url = f"{base or hub() + '/' + REPO}/resolve/{CATALOG_REVISION if base else REVISION}/{urllib.parse.quote(rel)}"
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
            for d in (model_dir(), catalog_dir(), folder() / "said"):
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
        # the catalog voices on this computer: where the model looks up a voice it does not have
        local = catalog_dir() / "voices.jsonl"
        more = {"voice_catalog": str(local)} if local.exists() and _local_catalog() else {}
        _tts = ptts.TTS(str(model_dir()), quant=quant, lang=LANG, **more)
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
        if voice and voice not in tts.voices and voice not in voice_names():
            raise VoiceError(f"There is no voice called {voice}. The voices are: {', '.join(voice_names())}.")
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


# ----- more voices, from Phonon's voice catalog -----
_catalog_base = ""            # where the catalog lives on the hub: a model repo, or a dataset one


def _api(base: str) -> str:
    """The hub's API address for a repo's address: /api/models/owner/name, or /api/datasets/owner/name."""
    if "/datasets/" in base:
        return base.replace(hub() + "/datasets/", hub() + "/api/datasets/")
    return base.replace(hub() + "/", hub() + "/api/models/")


def _catalog_get(path: str) -> bytes:
    """A file of the catalog, pinned to its revision, from wherever the hub keeps it: a model repo or a dataset one."""
    global _catalog_base
    import urllib.error  # pylint: disable=import-outside-toplevel
    bases = [_catalog_base] if _catalog_base else [f"{hub()}/{CATALOG_REPO}", f"{hub()}/datasets/{CATALOG_REPO}"]
    last: Exception | None = None
    for base in bases:
        try:
            with _get(f"{base}/resolve/{CATALOG_REVISION}/{urllib.parse.quote(path)}") as r:
                data = r.read()
            _catalog_base = base
            return data
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code not in (401, 403, 404):
                break
    if isinstance(last, urllib.error.HTTPError) and last.code == 404:
        raise VoiceError("The voice catalog had no list of its voices.")
    raise VoiceError(f"Could not reach the voice catalog ({last}).")


def _catalog_files(paths: list[str]) -> dict[str, dict]:
    """The size and hash the hub lists for each of PATHS in the catalog. Asked for by name, a few hundred at a time;
    a hub that does not answer that is read whole instead, every page of it (one page holds only part of a big repo)."""
    import urllib.error  # pylint: disable=import-outside-toplevel
    api = _api(_catalog_base or f"{hub()}/{CATALOG_REPO}")
    found: dict[str, dict] = {}
    try:
        for i in range(0, len(paths), 200):
            form = urllib.parse.urlencode([("paths", p) for p in paths[i:i + 200]] + [("expand", "false")]).encode()
            req = urllib.request.Request(f"{api}/paths-info/{CATALOG_REVISION}", data=form, method="POST", headers={
                "User-Agent": "Riptide", "Content-Type": "application/x-www-form-urlencoded"})
            with urllib.request.urlopen(req, timeout=60) as r:  # nosec B310 -- the hub's https address, or a test stand-in
                answer = json.loads(r.read())
            if not isinstance(answer, list):
                raise ValueError("not a list")
            for f in answer:
                if isinstance(f, dict) and f.get("type") == "file" and isinstance(f.get("path"), str):
                    found[f["path"]] = f
        if found:
            return found
    except (urllib.error.HTTPError, ValueError, TypeError):
        pass
    found = {}
    url, pages = f"{api}/tree/{CATALOG_REVISION}?recursive=true", 0
    while url and pages < 500:
        with _get(url) as r:
            listing, link = json.loads(r.read()), r.headers.get("Link", "")
        if not isinstance(listing, list):
            raise VoiceError("The voice catalog's list of files was not what was expected.")
        for f in listing:
            if isinstance(f, dict) and f.get("type") == "file" and isinstance(f.get("path"), str):
                found[f["path"]] = f
        pages += 1
        url = next((u for u, rel in _links(link) if rel == "next" and u.startswith(hub() + "/")), "")
    return found


def _links(header: str) -> list[tuple[str, str]]:
    """A Link header's addresses, each with its rel."""
    out = []
    for part in header.split(","):
        bits = part.split(";")
        url = bits[0].strip()
        if url.startswith("<") and url.endswith(">"):
            rel = next((b.split("=", 1)[1].strip().strip('"') for b in bits[1:] if b.strip().startswith("rel=")), "")
            out.append((url[1:-1], rel))
    return out


def _english(v: dict) -> bool:
    lang = str(v.get("language") or v.get("lang") or "en").lower()
    return lang in ("en", "eng") or lang.startswith(("en-", "en_", "eng-", "english"))


def _catalog_fetch() -> dict:
    # the list of voices is fetched by its own name, as the model itself finds it
    raw = _catalog_get("voices.jsonl")
    entries, seen = [], set()
    for line in raw.decode("utf-8", "replace").splitlines():
        try:
            v = json.loads(line)
        except ValueError:
            continue
        if not isinstance(v, dict) or not isinstance(v.get("name"), str) or not _english(v):
            continue
        rel = next((v[k] for k in ("filename", "file", "path") if isinstance(v.get(k), str)), "")
        rel = rel[2:] if rel.startswith("./") else rel
        if not rel or v["name"] in seen:
            continue
        seen.add(v["name"])
        entries.append((v, rel))
    if not entries:
        raise VoiceError("The voice catalog listed no English voices.")
    files = _catalog_files(["voices.jsonl"] + sorted({rel for _, rel in entries}))
    want = ((files.get("voices.jsonl") or {}).get("lfs") or {}).get("oid")
    if want and hashlib.sha256(raw).hexdigest() != want:
        raise VoiceError("The voice catalog's list was not the file expected, so it was not used.")
    voices = []
    for v, rel in entries:
        f = files.get(rel)
        if not f:
            continue            # a voice the catalog lists but does not hold
        voices.append({"name": v["name"], "description": str(v.get("description") or ""), "file": rel,
                       "size": int((f.get("lfs") or {}).get("size") or f.get("size") or 0), "entry": v, "listed": f})
    if not voices:
        raise VoiceError("The voice catalog's voices were not where its list says.")
    return {"revision": CATALOG_REVISION, "base": _catalog_base, "voices": voices}


def _catalog_index(refresh: bool = False) -> dict:
    """The catalog's English voices, looked up once and kept, so the list opens offline too."""
    global _catalog_base
    index = catalog_dir() / "index.json"
    if not refresh:
        try:
            data = json.loads(index.read_text(encoding="utf-8"))
            if data.get("revision") == CATALOG_REVISION and isinstance(data.get("voices"), list):
                _catalog_base = _catalog_base or str(data.get("base") or "")
                return data
        except (OSError, ValueError):
            pass
    try:
        data = _catalog_fetch()
    except OSError as exc:
        raise VoiceError(f"Could not look up more voices ({exc}). That needs the internet once.") from exc
    catalog_dir().mkdir(parents=True, exist_ok=True)
    index.write_text(json.dumps(data), encoding="utf-8")
    return data


def catalog() -> dict:
    """The English voices of Phonon's catalog: each one's name, what it sounds like, its size and whether it is here."""
    data = _catalog_index()
    have = {v["name"] for v in _local_catalog()} | set(voice_names() if downloaded() else [])
    voices = [{"name": v["name"], "description": v["description"], "size": v["size"], "have": v["name"] in have} for v in data["voices"]]
    return {"voices": voices, "missing": sum(1 for v in voices if not v["have"]),
            "size": sum(v["size"] for v in voices if not v["have"])}


def _more(names: list[str] | None) -> None:
    global _tts
    try:
        data = _catalog_index()
        local = {v["name"]: v for v in _local_catalog()}
        pick = [v for v in data["voices"] if (v["name"] in names if names is not None else v["name"] not in local)]
        STATE["total"] = sum(v["size"] for v in pick)
        STATE["done"] = 0
        STATE["step"] = f"Downloading {len(pick)} more voice{'s' if len(pick) != 1 else ''}"
        root = catalog_dir()
        base = data.get("base") or _catalog_base or f"{hub()}/{CATALOG_REPO}"
        try:
            for v in pick:
                _fetch(v["listed"], root, base)
                local[v["name"]] = v["entry"]
        finally:
            # the ones that came down, as the catalog lists them, for the model to look up
            part = root / "voices.jsonl.part"
            part.write_text("".join(json.dumps(e) + "\n" for e in local.values()), encoding="utf-8")
            part.replace(root / "voices.jsonl")
            with _said_lock:
                _tts = None     # loaded again with them on the next line said
        STATE["step"] = ""
        STATE["error"] = ""
    except OSError as exc:
        STATE["error"] = f"Could not download the voices ({exc}). They need the internet once."
        STATE["step"] = ""
    except Exception as exc:  # noqa: BLE001 -- said to the editor, which shows it
        STATE["error"] = str(exc)
        STATE["step"] = ""
    finally:
        STATE["busy"] = False


def more(names: list[str] | None = None) -> dict:
    """Start fetching catalog voices in the background: NAMES, or every English one that is not here yet."""
    if not downloaded():
        raise VoiceError("Download the voices first.")
    with _lock:
        if STATE["busy"]:
            raise VoiceError("The voices are still downloading.")
        if names is not None:
            names = [str(n) for n in names if isinstance(n, str)][:200]
        STATE.update(busy=True, error="", done=0, total=0, step="Looking up more voices")
        threading.Thread(target=_more, args=(names,), daemon=True).start()
    return status()
