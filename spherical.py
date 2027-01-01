"""Marks an MP4 as 360 or VR180 video: the spherical video metadata that 360 players, VR headsets and video sites read.
360 gets both kinds players know: the first (an XML uuid box in the video track) and the second (sv3d in the video's
sample description, an equirectangular projection all round). VR180 gets the second only: st3d says the two eyes are
side by side, and sv3d's equirectangular projection is cropped to the half in front (a quarter of the way round cut
from each side). A file whose index (moov) comes before the media (as a fast start file's does) has every chunk's
place moved by what the index grew, so the video still plays."""

from __future__ import annotations

import struct

UUID = bytes.fromhex("ffcc8263f8554a938814587a02521fdd")
XML = (
    '<?xml version="1.0"?><rdf:SphericalVideo xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"'
    ' xmlns:GSpherical="http://ns.google.com/videos/1.0/spherical/">'
    "<GSpherical:Spherical>true</GSpherical:Spherical><GSpherical:Stitched>true</GSpherical:Stitched>"
    "<GSpherical:StitchingSoftware>Riptide</GSpherical:StitchingSoftware>"
    "<GSpherical:ProjectionType>equirectangular</GSpherical:ProjectionType></rdf:SphericalVideo>"
).encode()
CONTAINERS = {b"moov", b"trak", b"mdia", b"minf", b"stbl", b"edts", b"dinf", b"udta"}


def boxes(data: bytes, start: int = 0, end: int | None = None):
    """(type, start, header length, total length) for each box in DATA[start:end]."""
    end = len(data) if end is None else end
    i = start
    while i + 8 <= end:
        size, kind = struct.unpack(">I4s", data[i:i + 8])
        head = 8
        if size == 1:
            size = struct.unpack(">Q", data[i + 8:i + 16])[0]
            head = 16
        elif size == 0:
            size = end - i
        if size < head or i + size > end:
            raise ValueError(f"a broken {kind!r} box at {i}")
        yield kind, i, head, size
        i += size


def _box(kind: bytes, body: bytes) -> bytes:
    if len(body) + 8 < 2 ** 32:
        return struct.pack(">I4s", len(body) + 8, kind) + body
    return struct.pack(">I4sQ", 1, kind, len(body) + 16) + body


def _full(kind: bytes, payload: bytes) -> bytes:
    return _box(kind, b"\0\0\0\0" + payload)


def v2(mode: str) -> bytes:
    """the second kind of spherical metadata for MODE (equirect or vr180): st3d and sv3d, for the sample entry."""
    quarter = 0x40000000
    bounds = (0, 0, quarter, quarter) if mode == "vr180" else (0, 0, 0, 0)
    proj = _box(b"proj", _full(b"prhd", struct.pack(">iii", 0, 0, 0)) + _full(b"equi", struct.pack(">IIII", *bounds)))
    sv3d = _box(b"sv3d", _full(b"svhd", b"Riptide\0") + proj)
    return (_full(b"st3d", bytes([2])) if mode == "vr180" else b"") + sv3d


def _handler(data: bytes, s: int, e: int) -> bytes | None:
    """the handler type of the trak in DATA[s:e] (vide for video)."""
    for k, i, h, n in boxes(data, s, e):
        if k == b"mdia":
            for k2, i2, h2, n2 in boxes(data, i + h, i + n):
                if k2 == b"hdlr":
                    return data[i2 + h2 + 8:i2 + h2 + 12]
    return None


def _rewrite(data: bytes, s: int, e: int, shift: int, in_video: bool, mode: str) -> bytes:
    """the boxes in DATA[s:e] again, chunk offsets moved by SHIFT, the spherical boxes added to the video track."""
    out = []
    for k, i, h, n in boxes(data, s, e):
        if k in CONTAINERS:
            video = k == b"trak" and _handler(data, i + h, i + n) == b"vide"
            body = _rewrite(data, i + h, i + n, shift, in_video or video, mode)
            if video and mode == "equirect":
                body += _box(b"uuid", UUID + XML)
            out.append(_box(k, body))
        elif k == b"stsd" and in_video:
            # the sample description: its count, then each picture format's entry, its 78 bytes of fields, its boxes
            # and the second kind of spherical metadata after them
            body = data[i + h:i + h + 8]
            for k2, i2, h2, n2 in boxes(data, i + h + 8, i + n):
                body += _box(k2, data[i2 + h2:i2 + n2] + v2(mode))
            out.append(_box(k, body))
        elif k in (b"stco", b"co64") and shift:
            body = bytearray(data[i + h:i + n])
            count = struct.unpack(">I", body[4:8])[0]
            w, fmt = (4, ">I") if k == b"stco" else (8, ">Q")
            for j in range(count):
                at = 8 + j * w
                v = struct.unpack(fmt, body[at:at + w])[0] + shift
                if k == b"stco" and v >= 2 ** 32:
                    raise ValueError("the file is too big to mark as 360 video")
                body[at:at + w] = struct.pack(fmt, v)
            out.append(_box(k, bytes(body)))
        else:
            out.append(data[i:i + n])
    return b"".join(out)


def _moov(data: bytes):
    top = list(boxes(data))
    moov = next((b for b in top if b[0] == b"moov"), None)
    if not moov:
        raise ValueError("no moov box: not an MP4")
    return top, moov


def is_marked(data: bytes) -> bool:
    try:
        _, (k, i, h, n) = _moov(data)
    except ValueError:
        return False
    index = data[i:i + n]
    return (UUID in index and b"GSpherical:Spherical>true" in index) or b"sv3d" in index


def inject(data: bytes, mode: str = "equirect") -> bytes:
    """DATA, an MP4, marked as 360 video (MODE equirect) or VR180 (vr180); unchanged if it is marked already."""
    if mode not in ("equirect", "vr180"):
        raise ValueError("mode is equirect or vr180")
    top, (k, i, h, n) = _moov(data)
    if is_marked(data):
        return data
    has_video = any(kk == b"trak" and _handler(data, ii + hh, ii + nn) == b"vide" for kk, ii, hh, nn in boxes(data, i + h, i + n))
    if not has_video:
        raise ValueError("no video track to mark")
    # the media after the index moves by what the index grows
    media_after = any(kk == b"mdat" and ii > i for kk, ii, hh, nn in top)
    new = _box(b"moov", _rewrite(data, i + h, i + n, 0, False, mode))
    if media_after:
        new = _box(b"moov", _rewrite(data, i + h, i + n, len(new) - n, False, mode))
    return data[:i] + new + data[i + n:]
