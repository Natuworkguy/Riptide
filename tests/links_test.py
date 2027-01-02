"""Linked models (links.py): only models, only inside the home folder, and a stamp that changes with the file."""

import json, os, sys, tempfile
from pathlib import Path

home = Path(tempfile.mkdtemp())
os.environ["HOME"] = str(home)
os.environ.pop("MODEL_APPS", None)
sys.path.insert(0, str(Path(__file__).parent.parent))
import links  # noqa: E402


def refused(path):
    try:
        links.resolve(str(path))
    except ValueError:
        return True
    return False


good = home / "Scans" / "My wrist.glb"
good.parent.mkdir()
good.write_bytes(b"glTF one")
a = links.state(str(good))
assert a["name"] == "My wrist.glb" and links.state(good.as_uri())["stamp"] == a["stamp"]
good.write_bytes(b"glTF two!")
assert links.state(str(good))["stamp"] != a["stamp"]
(home / "notes.txt").write_text("x")
(home / ".keys").mkdir()
(home / ".keys" / "a.glb").write_bytes(b"x")
other = Path(tempfile.mkdtemp()) / "b.glb"
other.write_bytes(b"x")
(home / "way-out.glb").symlink_to(other)
for bad in (home / "notes.txt", home / ".keys" / "a.glb", other, home / "way-out.glb", home / "Scans" / ".." / "gone.glb", ""):
    assert refused(bad), bad
part = home / "Scans" / "Part.stl"
part.write_bytes(b"fixture")
assert links.state(str(part))["name"] == "Part.stl"
links.announce(5173)
note = json.loads((home / ".model-apps" / "riptide.json").read_text())
assert note["open"].endswith("?file={file}")
assert "stl" in note["takes"] and "fbx" in note["takes"]
print("links: ok")
