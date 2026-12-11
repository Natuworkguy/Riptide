"""Video calls that Riptide holds for Flash (flash/call.py is Flash's side of it).

A call lives in a Riptide window: the window sends Flash's face (a canvas) and voice (the Phonon voices, or the other
side's own browser speaking it), and takes in what the other side says as text, which their browser turns their
speech into (or they type). The other side answers in a browser of their own, at the call's link, /call/<id>?k=<key>,
which needs no password or token: the call's own key lets them in, to that call and nothing else. This holds the calls
and passes the two browsers' messages to each other (an offer, an answer, network candidates), so they can connect
straight to each other. Standard library only.

RIPTIDE_PUBLIC_URL is the address other people reach this Riptide at (an https address that leads here, say), for the
links; without it, a server listening on every network gives this computer's address on the network, and one
listening only here gives an address that works only on this computer. RIPTIDE_ICE_SERVERS is a JSON list of the
servers the two browsers may use to find a way to each other across networks (each {"urls": ..., "username"?,
"credential"?}, as browsers take them); with none, they connect on the same network only.
"""

import hmac
import json
import os
import secrets
import socket
import threading
import time

STATUSES = ("ringing", "connected", "ended")
RING_SECONDS = 15 * 60          # a call nobody answers ends after this
KEEP_ENDED = 30 * 60            # an ended call is remembered this long, for its status
MOST_MESSAGES = 400             # messages kept for each side
MOST_BYTES = 64_000             # one message (an offer is a few thousand)
WAIT_MOST = 25                  # seconds a browser waits for its next message

_lock = threading.Condition()
_calls: dict[str, dict] = {}


class CallError(Exception):
    """Said to whoever asked, as it is."""


def _same(a: str, b: str) -> bool:
    return hmac.compare_digest(str(a).encode(), str(b).encode())


def ice_servers() -> list:
    """RIPTIDE_ICE_SERVERS, as the browsers take it; [] when it is not set or not a list of servers."""
    try:
        given = json.loads(os.environ.get("RIPTIDE_ICE_SERVERS") or "[]")
    except ValueError:
        return []
    if isinstance(given, dict):
        given = [given]
    found = []
    for s in given if isinstance(given, list) else []:
        if isinstance(s, str):
            s = {"urls": s}
        if isinstance(s, dict) and isinstance(s.get("urls"), (str, list)):
            found.append({k: s[k] for k in ("urls", "username", "credential") if k in s})
    return found


def network_address() -> str:
    """This computer's address on its network ("" when it has none): the one a connection out would leave from.
    Nothing is sent."""
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(("10.255.255.255", 1))
        found = probe.getsockname()[0]
    except OSError:
        found = ""
    finally:
        probe.close()
    return "" if found.startswith("127.") or found == "0.0.0.0" else found


def public_base(host_url: str, listen_host: str, port: int) -> tuple[str, bool]:
    """The address a call's link starts with, and whether only this computer can open it."""
    given = (os.environ.get("RIPTIDE_PUBLIC_URL") or "").strip().rstrip("/")
    if given:
        return given, False
    if listen_host not in ("127.0.0.1", "localhost", "::1", ""):
        here = network_address() if listen_host in ("0.0.0.0", "::") else listen_host
        if here:
            return f"http://{here}:{port}", False
    return host_url.rstrip("/"), True


def _tidy() -> None:
    """Forget calls ended long ago, and end ones nobody answered. Call with the lock held."""
    now = time.time()
    for cid, c in list(_calls.items()):
        if c["status"] == "ringing" and now - c["created"] > RING_SECONDS:
            _end(c, "Nobody answered.")
        if c["status"] == "ended" and now - c["ended"] > KEEP_ENDED:
            _calls.pop(cid, None)


def _end(c: dict, why: str = "") -> None:
    if c["status"] != "ended":
        c["status"], c["ended"], c["why"] = "ended", time.time(), why or c.get("why", "")
        for side in ("host", "guest"):
            c["box"][side].append({"n": c["seq"] + 1, "msg": {"type": "bye", "why": c["why"]}})
            c["seq"] += 1
        _lock.notify_all()


def create(to: str, window: str, base: str, local_only: bool) -> dict:
    """A new call to TO, held in Riptide window WINDOW, ringing: its id, key and link."""
    with _lock:
        _tidy()
        cid = secrets.token_urlsafe(8)
        key = secrets.token_urlsafe(16)
        _calls[cid] = {"id": cid, "key": key, "to": str(to or "")[:200], "window": str(window or "")[:64],
                       "status": "ringing", "created": time.time(), "joined": 0, "ended": 0, "why": "",
                       "seq": 0, "box": {"host": [], "guest": []}, "local": bool(local_only)}
        return {"id": cid, "key": key, "link": f"{base}/call/{cid}?k={key}", "local": bool(local_only),
                "status": "ringing", "ice": ice_servers()}


def id_of(call: str) -> str:
    """The call's id from CALL: its id, or its whole link."""
    call = str(call or "").strip()
    if "/call/" in call:
        call = call.split("/call/", 1)[1]
    return call.split("?", 1)[0].split("#", 1)[0].strip("/")


def get(cid: str) -> dict:
    with _lock:
        _tidy()
        c = _calls.get(id_of(cid))
        if c is None:
            raise CallError("There is no such call. It may have ended a while ago, or Riptide restarted since.")
        return c


def info(cid: str) -> dict:
    """How the call stands, for Flash's side and the window holding it (never its key)."""
    c = get(cid)
    with _lock:
        return {"id": c["id"], "to": c["to"], "window": c["window"], "status": c["status"], "why": c["why"],
                "local": c["local"]}


def guest_ok(cid: str, key: str) -> bool:
    """Whether KEY is the key of call CID, which is not over."""
    with _lock:
        c = _calls.get(id_of(cid))
        return bool(c and key and _same(key, c["key"]) and c["status"] != "ended")


def guest_info(cid: str) -> dict:
    """What the other side's page needs: who it is for, and the servers to connect through."""
    c = get(cid)
    return {"to": c["to"], "status": c["status"], "ice": ice_servers()}


def set_status(cid: str, status: str, why: str = "") -> dict:
    """The window holding the call says how it stands."""
    if status not in STATUSES:
        raise CallError(f"A call is {', '.join(STATUSES)}.")
    c = get(cid)
    with _lock:
        if c["status"] == "ended":
            return info(cid)
        if status == "ended":
            _end(c, str(why or "")[:200])
        else:
            c["status"] = status
            if status == "connected" and not c["joined"]:
                c["joined"] = time.time()
            _lock.notify_all()
    return info(cid)


def post(cid: str, side: str, msg) -> None:
    """A message from SIDE (host: the Riptide window; guest: the other side's page) to the other one."""
    if side not in ("host", "guest"):
        raise CallError("side is host or guest")
    if not isinstance(msg, dict) or not isinstance(msg.get("type"), str):
        raise CallError("A message is an object with a type.")
    if len(json.dumps(msg)) > MOST_BYTES:
        raise CallError("That message is too big.")
    c = get(cid)
    other = "guest" if side == "host" else "host"
    with _lock:
        if c["status"] == "ended":
            raise CallError("This call has ended.")
        c["seq"] += 1
        box = c["box"][other]
        box.append({"n": c["seq"], "msg": msg})
        del box[:-MOST_MESSAGES]
        if msg["type"] == "bye":
            _end(c, str(msg.get("why") or ("They hung up." if side == "guest" else "Flash hung up."))[:200])
        _lock.notify_all()


def take(cid: str, side: str, after: int, wait: float = WAIT_MOST) -> dict:
    """The messages for SIDE since number AFTER, waiting up to WAIT seconds for one: {"messages", "next", "status"}."""
    if side not in ("host", "guest"):
        raise CallError("side is host or guest")
    c = get(cid)
    deadline = time.monotonic() + max(0.0, min(float(wait), WAIT_MOST))
    with _lock:
        while True:
            found = [m for m in c["box"][side] if m["n"] > after]
            left = deadline - time.monotonic()
            if found or left <= 0 or (c["status"] == "ended" and not found):
                return {"messages": [m["msg"] for m in found], "next": max([after] + [m["n"] for m in found]),
                        "status": c["status"]}
            _lock.wait(timeout=left)
