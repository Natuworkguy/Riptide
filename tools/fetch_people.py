"""Fetch avatars from the Microsoft Rocketbox Avatar Library (MIT) and lay them out for tools/make_people_more.py.

    python tools/fetch_people.py DEST Female_Adult_03 Business_Male_01 ...

For each avatar named, from Adults, Professions or Children: its .fbx, and its textures turned from 2048 px TGA
into 1024 px <code>_{body,head}_{color,normal}.jpg, <code>_{body,head}_orm.jpg (roughness in green, 0.95 - 1.6 x
the specular map, kept between 0.35 and 0.95, so lips, eyes and wet skin shine where the library says they do; red
1, blue 0) and <code>_opacity_color.png, in DEST/<Name>/. Only the files used are fetched (git, with the library
cloned once without its files into DEST/.library); nothing large is written but what is kept. Needs git and Pillow.
"""

from __future__ import annotations

import io
import subprocess  # nosec B404 -- git, to fetch the avatars
import sys
from pathlib import Path

from PIL import Image

REPO = "https://github.com/microsoft/Microsoft-Rocketbox"
GROUPS = ("Adults", "Professions", "Children")
SIZE = 1024


def git(lib: Path, *args: str) -> bytes:
    return subprocess.run(["git", "-C", str(lib), *args], check=True, capture_output=True).stdout  # nosec B603 B607


def library(dest: Path) -> Path:
    lib = dest / ".library"
    if not (lib / ".git").exists():
        subprocess.run(["git", "clone", "-q", "--filter=blob:none", "--no-checkout", "--depth", "1", REPO, str(lib)], check=True)  # nosec B603 B607
    return lib


def where(lib: Path, name: str) -> str:
    for g in GROUPS:
        p = f"Assets/Avatars/{g}/{name}"
        if git(lib, "ls-tree", "--name-only", "HEAD", p + "/").strip():
            return p
    raise SystemExit(f"There is no avatar called {name}")


def picture(lib: Path, path: str) -> Image.Image:
    return Image.open(io.BytesIO(git(lib, "show", f"HEAD:{path}")))


def fetch(dest: Path, name: str) -> None:
    lib = library(dest)
    at = where(lib, name)
    files = git(lib, "ls-tree", "-r", "--name-only", "HEAD", at + "/").decode().split()
    out = dest / name
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{name}.fbx").write_bytes(git(lib, "show", f"HEAD:{at}/Export/{name}.fbx"))
    tex = {Path(f).name: f for f in files if "/Textures/" in f}
    code = next(n.split("_")[0] for n in tex if n.endswith("_body_color.tga"))
    # a map, or the first of its variants where the library has a few (f110_head_color_a.tga)
    pick = lambda stem: tex.get(f"{stem}.tga") or next((tex[n] for n in sorted(tex) if n.startswith(stem + "_")), None)
    for part in ("body", "head"):
        for kind in ("color", "normal"):
            im = picture(lib, pick(f"{code}_{part}_{kind}")).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
            im.save(out / f"{code}_{part}_{kind}.jpg", quality=92)
        spec = pick(f"{code}_{part}_specular")
        if spec:
            s = picture(lib, spec).convert("L").resize((SIZE, SIZE), Image.LANCZOS)
            g = s.point(lambda v: round(255 * min(.95, max(.35, .95 - 1.6 * v / 255))))
            Image.merge("RGB", (Image.new("L", g.size, 255), g, Image.new("L", g.size, 0))).save(out / f"{code}_{part}_orm.jpg", quality=95)
    op = pick(f"{code}_opacity_color")
    if op:
        picture(lib, op).convert("RGBA").resize((SIZE, SIZE), Image.LANCZOS).save(out / f"{code}_opacity_color.png")
    print("fetched", name, code)


def main() -> None:
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    dest = Path(sys.argv[1]).expanduser()
    dest.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:]:
        fetch(dest, name)


if __name__ == "__main__":
    main()
