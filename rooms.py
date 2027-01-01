"""Working together: several people edit one Riptide project at once, each in their own browser, through this server.

Someone shares the project they have open: it becomes a room here, with an id and a key, and the editor gives them a
link to the room (the editor's own address with ?room=<id>&k=<key>). Whoever opens the link with access to this
Riptide joins it: they get the project as it stands, then each change anyone makes. A change is what one step of undo
did, layer by layer: the layers it changed, added or took out on a page, the page's own settings, the project's
(colours, styles and the rest), new pictures, clips and sounds, and the list of pages. Every change states its base revision; a stale edit is refused and the client preserves a local draft. Where each person is pointing and what they have picked is passed on too, so the others see it.

A room lives in this server's memory, and ends a while after the last person leaves (the project itself stays in
each person's editor, to save as usual). Standard library only.
"""

import copy
import hmac
import json
import secrets
import threading
import time

WAIT_MOST = 25                  # seconds a browser waits for the next change
MOST_BYTES = 64_000_000         # one change (a new clip can be big)
ROOM_BYTES = 768_000_000        # every change a room holds back, before older ones are let go
MOST_CHANGES = 2000             # changes a room holds back, for people who were away a moment
MOST_PEOPLE = 32
IDLE_END = 6 * 3600             # a room nobody is in ends after this
AWAY = 60                       # someone not heard from in this long has left
COLOURS = ["#e8453c", "#2f8cff", "#21a366", "#c25ee0", "#f08c00", "#0fa3b1", "#d6336c", "#5c7cfa", "#82c91e", "#795548"]
BAGS = ("assets", "sounds")

_lock = threading.Condition()
_rooms: dict[str, dict] = {}


class RoomError(Exception):
    """Said to whoever asked, as it is."""


class RoomConflict(RoomError):
    def __init__(self, version: int):
        super().__init__(f"Shared project changed to revision {version}. Your edit was not applied.")
        self.version = version


def _member(R: dict, client: int, member: str | None) -> dict:
    p = R["people"].get(int(client))
    if not p or (member is not None and not _same(p["member"], member)):
        raise RoomError("Join the room first")
    return p


def _same(a: str, b: str) -> bool:
    return hmac.compare_digest(str(a).encode(), str(b).encode())


def _tidy() -> None:
    now = time.time()
    for rid in [r for r, R in _rooms.items() if not any(now - p["at"] < AWAY for p in R["people"].values()) and now - R["at"] > IDLE_END]:
        del _rooms[rid]


def _room(rid: str, key: str) -> dict:
    R = _rooms.get(str(rid))
    if not R or not _same(R["key"], key):
        raise RoomError("No such room, or its key is wrong. Ask for the link again.")
    return R


def _apply(P: dict, ch: dict) -> None:
    """One change into a project kept as {shared, pages: [{id, name, data}]}, data holding the page's own settings and
    its layers."""
    for k, v in (ch.get("shared") or {}).items():
        if k in BAGS:
            continue
        if v is None:
            P["shared"].pop(k, None)
        else:
            P["shared"][k] = v
    for bag, entries in (ch.get("bags") or {}).items():
        if bag not in BAGS or not isinstance(entries, dict):
            continue
        box = P["shared"].setdefault(bag, {})
        for k, v in entries.items():
            if v is None:
                box.pop(k, None)
            else:
                box[k] = v
    if isinstance(ch.get("pagelist"), list):
        have = {p["id"]: p for p in P["pages"]}
        P["pages"] = [have.get(q["id"]) or {"id": q["id"], "name": q.get("name") or q["id"], "data": {"layers": []}}
                      for q in ch["pagelist"] if isinstance(q, dict) and isinstance(q.get("id"), str)]
        for p, q in zip(P["pages"], ch["pagelist"]):
            p["name"] = q.get("name") or p["name"]
        if not P["pages"]:
            P["pages"] = [{"id": "p1", "name": "Page 1", "data": {"layers": []}}]
    for pid, pc in (ch.get("pages") or {}).items():
        if not isinstance(pc, dict):
            continue
        d = _pageof(P, pid)["data"]
        for k, v in (pc.get("own") or {}).items():
            if k == "layers":
                continue
            if v is None:
                d.pop(k, None)
            else:
                d[k] = v
        layers = d.setdefault("layers", [])
        at = {L.get("id"): i for i, L in enumerate(layers)}
        for lid, L in (pc.get("layers") or {}).items():
            key = _num(lid)
            if L is None:
                layers[:] = [x for x in layers if x.get("id") != key]
                at = {x.get("id"): i for i, x in enumerate(layers)}
            elif key in at:
                layers[at[key]] = L
            else:
                layers.append(L)
                at[key] = len(layers) - 1
        if isinstance(pc.get("order"), list):
            pos = {_num(i): n for n, i in enumerate(pc["order"])}
            layers.sort(key=lambda x: pos.get(x.get("id"), len(pos)))


def _pageof(P: dict, pid: str) -> dict:
    for p in P["pages"]:
        if p["id"] == pid:
            return p
    p = {"id": pid, "name": pid, "data": {"layers": []}}
    P["pages"].append(p)
    return p


def _num(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return v


def _size(x) -> int:
    return len(json.dumps(x, separators=(",", ":")))


def create(project: dict, name: str = "") -> dict:
    """A new room holding PROJECT ({shared, pages}), with whoever shares it not yet in it: its id and key."""
    if not isinstance(project, dict) or not isinstance(project.get("pages"), list) or not isinstance(project.get("shared"), dict):
        raise RoomError("That is not a project to share")
    n = _size(project)
    if n > ROOM_BYTES:
        raise RoomError(f"The project is too big to share here ({n // 1_000_000} MB; the most is {ROOM_BYTES // 1_000_000} MB)")
    with _lock:
        _tidy()
        rid = secrets.token_urlsafe(8)
        _rooms[rid] = {"key": secrets.token_urlsafe(18), "name": str(name or "Shared project")[:80], "project": project, "v": 0,
                       "log": [], "bytes": 0, "people": {}, "next": 1, "pv": 0, "at": time.time()}
        return {"room": rid, "key": _rooms[rid]["key"]}


def join(rid: str, key: str, name: str = "") -> dict:
    """In: who they are here (a number and a colour), and the project as it stands, at its version."""
    with _lock:
        _tidy()
        R = _room(rid, key)
        now = time.time()
        here = [p for p in R["people"].values() if now - p["at"] < AWAY]
        if len(here) >= MOST_PEOPLE:
            raise RoomError(f"The room is full ({MOST_PEOPLE} people)")
        c = R["next"]
        R["next"] += 1
        R["people"][c] = {"client": c, "name": (str(name or "").strip() or f"Person {c}")[:40], "colour": COLOURS[(c - 1) % len(COLOURS)],
                          "at": now, "cursor": None, "sel": [], "page": None, "member": secrets.token_urlsafe(24)}
        R["pv"] += 1
        R["at"] = now
        _lock.notify_all()
        return {"client": c, "member": R["people"][c]["member"], "colour": R["people"][c]["colour"], "version": R["v"], "project": copy.deepcopy(R["project"]), "name": R["name"]}


def push(rid: str, key: str, client: int, change: dict, base: int, member: str | None = None) -> dict:
    """A change someone made: applied, numbered, and passed to the others."""
    if not isinstance(change, dict):
        raise RoomError("A change is an object")
    n = _size(change)
    if n > MOST_BYTES:
        raise RoomError(f"That change is too big to share ({n // 1_000_000} MB; the most is {MOST_BYTES // 1_000_000} MB)")
    with _lock:
        R = _room(rid, key)
        p = _member(R, client, member)
        if type(base) is not int or base < 0:
            raise RoomError("A non-negative base revision is required")
        if base != R["v"]:
            raise RoomConflict(R["v"])
        # Apply to a separate structure so an invalid edit cannot partly mutate the room.
        project = copy.deepcopy(R["project"])
        _apply(project, change)
        R["project"] = project
        R["v"] += 1
        R["log"].append({"v": R["v"], "client": int(client), "change": change, "n": n})
        R["bytes"] += n
        while R["log"] and (len(R["log"]) > MOST_CHANGES or R["bytes"] > ROOM_BYTES):
            R["bytes"] -= R["log"].pop(0)["n"]
        p["at"] = R["at"] = time.time()
        _lock.notify_all()
        return {"version": R["v"]}


def here(rid: str, key: str, client: int, cursor=None, sel=None, page=None, member: str | None = None) -> dict:
    """Where someone is pointing (on the canvas, or None), what they have picked, and on which page."""
    with _lock:
        R = _room(rid, key)
        p = _member(R, client, member)
        if cursor is None or (isinstance(cursor, list) and len(cursor) == 2 and all(isinstance(v, (int, float)) for v in cursor)):
            p["cursor"] = cursor
        if isinstance(sel, list):
            p["sel"] = [s for s in sel if isinstance(s, (int, str))][:500]
        if page is None or isinstance(page, str):
            p["page"] = page
        p["at"] = time.time()
        R["pv"] += 1
        _lock.notify_all()
        return {}


def leave(rid: str, key: str, client: int, member: str | None = None) -> dict:
    with _lock:
        R = _room(rid, key)
        _member(R, client, member)
        R["people"].pop(int(client), None)
        R["pv"] += 1
        _lock.notify_all()
        return {}


def _people(R: dict, now: float) -> list:
    return [{k: p[k] for k in ("client", "name", "colour", "cursor", "sel", "page")} for p in R["people"].values() if now - p["at"] < AWAY]


def pull(rid: str, key: str, client: int, after: int, seen: int = -1, wait: float = WAIT_MOST, member: str | None = None) -> dict:
    """The changes after version AFTER (waiting up to WAIT seconds for one), and who is here if that changed since
    SEEN. When the room no longer holds every change since AFTER, the whole project comes instead."""
    wait = max(0.0, min(float(wait), WAIT_MOST))
    end = time.time() + wait
    with _lock:
        R = _room(rid, key)
        p = _member(R, client, member)
        while R["v"] <= after and R["pv"] <= seen:
            left = end - time.time()
            if left <= 0:
                break
            _lock.wait(left)
            R = _room(rid, key)
            p = _member(R, client, member)
        now = time.time()
        p["at"] = now
        out = {"version": R["v"], "seen": R["pv"], "people": _people(R, now)}
        first = R["log"][0]["v"] if R["log"] else R["v"] + 1
        if after < R["v"] and after + 1 < first:
            out["project"] = copy.deepcopy(R["project"])
        else:
            out["changes"] = [{"v": e["v"], "client": e["client"], "change": e["change"]} for e in R["log"] if e["v"] > after]
        return out


def info(rid: str, key: str) -> dict:
    with _lock:
        R = _room(rid, key)
        return {"name": R["name"], "version": R["v"], "people": _people(R, time.time())}
