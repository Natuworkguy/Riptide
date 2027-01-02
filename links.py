"""Models kept in step with their files.

A model brought in from a file another app writes (a scanner, a modeller) stays linked to it: the editor asks here
whether the file changed, and fetches it again when it did. Only 3D models, only inside this person's home folder.

Riptide also leaves a note in ~/.model-apps, a folder any app may read to list what can open a model: one small file
each, with the app's name and the address that opens a file in it ({file} is where the file's path goes).
"""

import json
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit

KINDS = {".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".obj": "model/obj", ".fbx": "application/octet-stream", ".stl": "model/stl"}
MOST = 300 * 1024 * 1024


def resolve(given: str) -> Path:
    """The model file at GIVEN, a path or a file:// address. Raises ValueError when it is not one Riptide may read."""

    given = (given or "").strip()
    if given.startswith("file:"):
        given = unquote(urlsplit(given).path)
    if not given:
        raise ValueError("No file was named")
    path = Path(given).expanduser().resolve()
    if path.suffix.lower() not in KINDS:
        raise ValueError(f"{path.name} is not a .glb, .gltf, .obj, .fbx or .stl model")
    home = Path.home().resolve()
    inside = path.relative_to(home).parts if path.is_relative_to(home) else None
    if inside is None or any(p.startswith(".") for p in inside):
        raise ValueError("Riptide opens linked models from your home folder only")
    if not path.is_file():
        raise ValueError(f"{path.name} is not there any more")
    if path.stat().st_size > MOST:
        raise ValueError(f"{path.name} is too big")
    return path


def state(given: str) -> dict:
    path = resolve(given)
    s = path.stat()
    return {"ok": True, "path": str(path), "name": path.name, "size": s.st_size, "stamp": f"{s.st_mtime_ns:x}-{s.st_size:x}"}


def announce(port: int) -> None:
    """Leave the note that says Riptide can open models, for any app that looks."""

    folder = Path(os.environ.get("MODEL_APPS") or Path.home() / ".model-apps").expanduser()
    note = {"name": "Riptide", "open": f"http://127.0.0.1:{port}/?file={{file}}", "takes": ["glb", "gltf", "obj", "fbx", "stl"]}
    try:
        folder.mkdir(parents=True, exist_ok=True)
        fresh = folder / ".riptide.tmp"
        fresh.write_text(json.dumps(note, indent=2) + "\n")
        fresh.replace(folder / "riptide.json")
    except OSError:
        pass    # nothing depends on it
