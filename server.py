"""Riptide server: serves the editor and turns rendered frames into video.

Projects are .rip files saved by the browser; the server only handles exports:
MP4 (H.264/AAC), WebM (VP9/Opus), MOV (ProRes) and GIF through ffmpeg, or a zip of PNG frames (no ffmpeg needed).

On its own it listens on this computer only. `riptide server` runs it for other computers too, such as in the cloud,
listening on every network on port 8080, locked with a token or password (the editor's Settings, Server, then connects
to it):

    RIPTIDE_TOKEN=random riptide server

RIPTIDE_TOKEN=random makes a new URL safe token each time it starts and prints it; any other value is the token. A
token or a password needs no user name; RIPTIDE_USER adds one to the password. --token, --password and --user do the
same as the variables (one typed on the command line shows in the list of running programs, so the variable is
better), and --host and --port pick where it listens. --allow-origin lets an editor served from another address use it;
Riptide's own editor on any computer (http://127.0.0.1:5173) always may.
"""
import argparse
import base64
import hashlib
import hmac
import json
import mimetypes
import os
import queue
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import uuid
import zipfile
from io import BytesIO
from pathlib import Path

from flask import Flask, Response, abort, jsonify, request, send_file, send_from_directory

import calls
import chapters
import spherical
import cutout
import footage
import links
import music
import ruffle
import rooms
import native
import transcribe as speech
import updater
import voices
from launch import fingerprint, open_link
import render_host as render_host_module
from render_host import RenderError, RenderHost
import copies

ROOT = Path(__file__).parent
STATIC = ROOT / "static"
EXPORTS = Path(tempfile.gettempdir()) / "riptide-exports"
EXPORTS.mkdir(exist_ok=True)
# video files an agent brings in (mcp_server.py add_video): kept here for the editor to fetch, a day at most
MEDIA = Path(tempfile.gettempdir()) / "riptide-media"
# where a render an agent asks for is saved when it names no folder
RENDERS = (Path.home() / "Movies" if (Path.home() / "Movies").is_dir() else Path.home()) / "Riptide Renders"

PORT = 5173
LISTEN_HOST = "127.0.0.1"   # where it listens (riptide server listens on every network)
# which Riptide this server is (its server-side files when it started); the files on disk may be newer after an update
BUILD = fingerprint()
app = Flask(__name__, static_folder=None)

# ---------- who may use this server ----------
# It can be locked with a password (RIPTIDE_PASSWORD, or --password), a token (RIPTIDE_TOKEN, or --token), or both.
# Either needs no user name; the password asks for one only when one is set (RIPTIDE_USER, or --user). It comes as a
# bearer token (Authorization: Bearer ...), which is what the editor sends when its user name is left empty
# (Settings, Server), or as HTTP Basic, which a browser asks for itself when the server's own page is opened (leave
# the user name empty there too, unless the server has one). This server's own helpers (its windowless browser for
# 3D, its MCP server) use a key made fresh each time it starts.
USER = os.environ.get("RIPTIDE_USER", "")
PASSWORD = os.environ.get("RIPTIDE_PASSWORD", "")
TOKEN = os.environ.get("RIPTIDE_TOKEN", "")
MADE = "random"     # a token of this word asks for a new random one


def _made(token: str) -> str:
    """TOKEN as given, or a new URL safe one when it is the word random."""

    return secrets.token_urlsafe(32) if token.strip().lower() == MADE else token


GIVEN_TOKEN = TOKEN
TOKEN = _made(TOKEN)
INTERNAL = secrets.token_urlsafe(32)
# pages served from these addresses may use this server from the browser (CORS): Riptide's own editor on any
# computer, and any added with --allow-origin or RIPTIDE_ORIGINS (comma separated)
ORIGINS = {"http://127.0.0.1:5173", "http://localhost:5173"} | {o.strip().rstrip("/") for o in os.environ.get("RIPTIDE_ORIGINS", "").split(",") if o.strip()}


def _same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def _let_in() -> bool:
    """Whether this request may use the server."""

    if not (PASSWORD or TOKEN):
        return True
    if _same(request.headers.get("X-Riptide-Internal", ""), INTERNAL):
        return True
    kind, _, given = (request.headers.get("Authorization") or "").strip().partition(" ")
    if kind.lower() == "bearer":
        given = given.strip()
        return bool(given) and (bool(TOKEN) and _same(given, TOKEN) or bool(PASSWORD) and not USER and _same(given, PASSWORD))
    a = request.authorization
    if not (a and a.type == "basic"):
        return False
    if TOKEN and _same(a.password or "", TOKEN):
        return True
    return bool(PASSWORD) and _same(a.password or "", PASSWORD) and (not USER or _same(a.username or "", USER))


def _call_guest() -> bool:
    """The other side of a video call (calls.py), let in by the call's key alone: its page, the same for every call
    with nothing of anyone's in it, and that call's own messages."""

    path = request.path
    if request.method == "GET" and (path.startswith("/call/_/") or path.count("/") == 2 and path.startswith("/call/")):
        return True
    parts = path.split("/")
    if len(parts) in (5, 6) and parts[:3] == ["", "api", "call"] and parts[4] == "guest" and parts[5:] in ([], ["info"]):
        given = request.args.get("k", "")
        if not given and request.method == "POST":
            given = str((request.get_json(force=True, silent=True) or {}).get("k") or "")
        return calls.guest_ok(parts[3], given)
    return False


@app.before_request
def gate():
    if request.method == "OPTIONS":
        return Response(status=204)     # the browser asks first whether another page may call this; it carries no password
    if request.path.startswith("/api/room") and LISTEN_HOST not in ("127.0.0.1", "localhost", "::1") and not (PASSWORD or TOKEN):
        return jsonify(ok=False, error="Set a server password or token before sharing a project over the network."), 403
    if _let_in() or _call_guest():
        return None
    # user: whether it has a user name, so the editor can say what it wants
    r = jsonify(error="This Riptide server wants its user name and password." if USER else "This Riptide server wants its password or token.",
                user=bool(USER))
    r.status_code = 401
    if not request.headers.get("X-Riptide"):
        # someone opening this server's own page: the browser asks for the user name and password
        r.headers["WWW-Authenticate"] = 'Basic realm="Riptide", charset="UTF-8"'
    return r


@app.after_request
def cors(r):
    origin = (request.headers.get("Origin") or "").rstrip("/")
    if origin in ORIGINS and origin != request.host_url.rstrip("/"):
        r.headers["Access-Control-Allow-Origin"] = origin
        r.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type, X-Riptide"
        r.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
        r.headers["Access-Control-Max-Age"] = "600"
        r.headers.add("Vary", "Origin")
    return r
app.config["MAX_CONTENT_LENGTH"] = 400 * 1024 * 1024  # an 8K PNG frame can be tens of MB
sessions: dict[str, dict] = {}
# quality -> (x264 crf, x264 preset, vp9 crf); lower crf = better quality, bigger file

def frame_rate(v) -> str:
    """The frame rate for ffmpeg: the NTSC rates exact (30000/1001 for 29.97), others whole, 1 to 60."""
    try:
        r = float(v)
    except (TypeError, ValueError):
        r = 30.0
    r = max(1.0, min(r, 60.0))
    for whole in (24, 30, 60):
        if abs(r - whole * 1000 / 1001) < 0.006:
            return f"{whole * 1000}/1001"
    return str(int(round(r)))

QUALITY = {"draft": (28, "veryfast", 42), "standard": (22, "medium", 33), "high": (17, "slow", 26), "max": (12, "slow", 18)}
FORMATS = {
    "mp4": ("video/mp4", ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart"], ["-c:a", "aac", "-b:a", "192k"]),
    "webm": ("video/webm", ["-c:v", "libvpx-vp9", "-b:v", "0", "-pix_fmt", "yuv420p", "-row-mt", "1"], ["-c:a", "libopus", "-b:a", "160k"]),
    # ProRes 422 HQ, or 4444 with its alpha when the background is transparent: for handing to another editor
    "mov": ("video/quicktime", ["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le", "-vendor", "apl0"], ["-c:a", "pcm_s16le"]),
    "gif": ("image/gif", [], []),
}
# a transparent background, kept: WebM's VP9 carries alpha, and MOV switches to ProRes 4444
ALPHA = {
    "webm": ["-c:v", "libvpx-vp9", "-b:v", "0", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-row-mt", "1"],
    "mov": ["-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", "yuva444p10le", "-alpha_bits", "16", "-vendor", "apl0"],
}


@app.get("/")
def index():
    return send_from_directory(STATIC, "index.html")


@app.get("/api/server")
def server_info():
    # the editor asks before it works with this server from another one (Settings, Server)
    from version import __version__
    return jsonify(riptide=True, version=__version__, password=bool(PASSWORD or TOKEN), user=bool(USER))


# ---------- live bridge: lets the MCP server (mcp_server.py) drive the editors open in a browser ----------
# Every open Riptide window subscribes to /api/live/events (Server-Sent Events), each with an id of its own and the
# name of its project. An agent's request comes in on /api/live/op, is pushed to the window it names (by id or
# project name), or else to the one last used, is run against the live project there, and the window posts the
# result back. /api/live/open opens another window and answers with its id once it is ready.
live_lock = threading.Lock()
live_tabs: dict[str, dict] = {}              # window id -> {"q": Queue, "name", "opened", "used"}
live_waiting: dict[str, dict] = {}           # op id -> {"event": Event, "result": ...}
live_known: dict[str, str] = {}              # every session a window has shown since the server started: id -> name


def _windows() -> list[dict]:
    """The open windows, the one last used first."""

    with live_lock:
        found = [{"id": k, "name": t["name"], "used": t["used"], "opened": t["opened"]} for k, t in live_tabs.items()]
    found.sort(key=lambda w: (w["used"], w["opened"]), reverse=True)
    return found


def _window_named(name: str | None) -> str | None:
    """The window NAME means: its id, the name of its project, or nothing for the one last used."""

    found = _windows()
    if not found:
        return None
    if not name:
        return found[0]["id"]
    wanted = str(name).strip().lower()
    for w in found:
        if w["id"] == name:
            return w["id"]
    for w in found:
        if w["name"].lower() == wanted:
            return w["id"]
    for w in found:
        if w["name"].lower().startswith(wanted):
            return w["id"]
    return ""


@app.get("/api/live/events")
def live_events():
    q: queue.Queue = queue.Queue()
    wid = (request.args.get("window") or "")[:64] or uuid.uuid4().hex[:8]
    now = time.time()
    with live_lock:
        old = live_tabs.get(wid)
        live_tabs[wid] = {"q": q, "name": (request.args.get("name") or "Untitled")[:200], "opened": old["opened"] if old else now,
                          "used": old["used"] if old else now, "page": (request.args.get("page") or "")[:40]}
        live_known[wid] = live_tabs[wid]["name"]

    def stream():
        try:
            yield "retry: 1500\n\n"
            while True:
                try:
                    msg = q.get(timeout=15)
                except queue.Empty:
                    yield ": ping\n\n"           # keeps the connection open and detects closed windows
                    continue
                if msg is None:                  # the page said goodbye
                    return
                yield f"data: {json.dumps(msg)}\n\n"
        finally:
            with live_lock:
                if live_tabs.get(wid, {}).get("q") is q:
                    live_tabs.pop(wid, None)

    return Response(stream(), mimetype="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/api/live/bye")
def live_bye():
    """A page leaving its session (closed, reloaded, swapped to another): no longer open, at once, rather than when
    its connection is next found closed."""

    body = request.get_json(force=True, silent=True) or {}
    with live_lock:
        tab = live_tabs.get(str(body.get("window") or ""))
        if tab and tab.get("page") and tab.get("page") == str(body.get("page") or ""):
            live_tabs.pop(str(body["window"]), None)
            tab["q"].put(None)
    return jsonify(ok=True)


@app.post("/api/live/hello")
def live_hello():
    """A window says what its project is called now, and that it is the one in use when it is."""

    body = request.get_json(silent=True) or {}
    with live_lock:
        tab = live_tabs.get(str(body.get("window") or ""))
        if tab:
            if isinstance(body.get("name"), str):
                tab["name"] = body["name"][:200] or "Untitled"
                live_known[str(body.get("window"))] = tab["name"]
            if body.get("used"):
                tab["used"] = time.time()
            if isinstance(body.get("layers"), int):
                tab["layers"] = body["layers"]
            shared = body.get("shared")
            # Public routing metadata only; never room keys or MCP codes.
            tab["shared"] = {k: shared.get(k) for k in ("room", "revision", "enabled", "page")} if isinstance(shared, dict) else None
            grant_hash = body.get("agentHash")
            tab["agent_hash"] = grant_hash if tab["shared"] and isinstance(grant_hash, str) and len(grant_hash) == 64 else None
    return jsonify(ok=bool(tab))


@app.post("/api/live/op")
def live_op():
    body = request.get_json(silent=True) or {}
    op, args = body.get("op"), body.get("args") or {}
    if not isinstance(op, str) or not isinstance(args, dict):
        abort(400, "op and an arguments object are required")
    # A shared operation must target an exact id, never a display name or last-used window.
    if op == "shared_project":
        wid = body.get("window")
        if not isinstance(wid, str) or not any(w["id"] == wid for w in _windows()):
            return jsonify(ok=False, error="Select an exact open shared window id using list_windows."), 404
    else:
        wid = _window_named(body.get("window"))
    if wid is None:
        return jsonify(ok=False, error="Riptide is not open in a browser. Open http://127.0.0.1:5173 and try again."), 503
    if not wid:
        # a session a window showed before, swapped out of view: ask the window in use to swap back to it, and
        # wait (the user decides)
        wid = _held_session(body)
    if not wid:
        names = ", ".join(f'"{w["name"]}" ({w["id"]})' for w in _windows())
        return jsonify(ok=False, error=f"No Riptide window is showing {body.get('window')!r}. Open ones: {names}. "
                                       "If it is a session swapped out of view, the user can swap back to it from "
                                       "the Sessions menu (the project's name in the top bar)."), 404
    with live_lock:
        tab = live_tabs.get(wid)
    if tab is None:
        return jsonify(ok=False, error="That Riptide window has just closed."), 404
    if op == "shared_project":
        # Do not forward the private code over the event stream or expose it in window metadata.
        grant = args.get("grant") if isinstance(args, dict) else None
        digest = hashlib.sha256(grant.encode()).hexdigest() if isinstance(grant, str) and len(grant) == 48 else ""
        if not tab.get("shared") or args.get("room") != tab["shared"].get("room") or not tab.get("agent_hash") or not _same(tab["agent_hash"], digest):
            return jsonify(ok=False, error="Shared MCP access is not enabled for this window or the code is wrong."), 403
        args = {k: v for k, v in args.items() if k != "grant"}
        args["grantHash"] = digest
    if op != "shared_project" and tab.get("shared"):
        return jsonify(ok=False, error="Shared project: use shared_project with its exact window id, room, revision, sequence and private MCP code."), 403
    oid = uuid.uuid4().hex
    slot = {"event": threading.Event(), "result": None}
    live_waiting[oid] = slot
    tab["q"].put({"id": oid, "op": op, "args": args, "explicitWindow": body.get("window")})
    try:
        if not slot["event"].wait(timeout=float(body.get("timeout", 60))):
            return jsonify(ok=False, error="The editor did not answer in time (is the tab in the background or busy exporting?)"), 504
        result = slot["result"]
        if isinstance(result, dict):
            result.setdefault("window", {"id": wid, "name": tab["name"]})
        return jsonify(result)
    finally:
        live_waiting.pop(oid, None)


def _held_session(body: dict) -> str:
    """The session BODY's window names, once the user has swapped a window to it; "" if it is not a known session,
    or the user did not swap in time."""

    want = str(body.get("window") or "")
    with live_lock:
        sid = want if want in live_known else next((k for k, n in live_known.items() if n.lower() == want.lower()), "")
        name = live_known.get(sid, "")
    found = _windows()
    if not sid or not found:
        return ""
    with live_lock:
        tab = live_tabs.get(found[0]["id"])
    if tab:
        tab["q"].put({"notice": "wants", "window": sid, "name": name, "by": str(body.get("by") or "An agent")[:60]})
    deadline = time.monotonic() + min(float(body.get("timeout", 60)), 120)
    while time.monotonic() < deadline:
        with live_lock:
            if sid in live_tabs:
                return sid
        time.sleep(0.25)
    return ""


@app.post("/api/live/result/<oid>")
def live_result(oid):
    slot = live_waiting.get(oid)
    if slot:
        slot["result"] = request.get_json(silent=True)
        slot["event"].set()
    return jsonify(ok=True)


@app.get("/api/live/status")
def live_status():
    found = _windows()
    with live_lock:
        layers = {k: t.get("layers") for k, t in live_tabs.items()}
        shared = {k: t.get("shared") for k, t in live_tabs.items()}
    return jsonify(tabs=len(found), windows=[{"id": w["id"], "name": w["name"], "last_used": i == 0, "layers": layers.get(w["id"]),
                                              "empty": layers.get(w["id"]) == 0, "shared": shared.get(w["id"])} for i, w in enumerate(found)])


@app.post("/api/live/open")
def live_open():
    """Open another Riptide window, with a new project, and answer with it once it is ready."""

    body = request.get_json(silent=True) or {}
    wid = uuid.uuid4().hex[:8]
    query = {"window": wid}
    for key in ("name", "width", "height", "duration", "background"):
        if body.get(key) not in (None, ""):
            query[key] = str(body[key])
    open_link(f"{request.host_url.rstrip('/')}/?{urllib.parse.urlencode(query)}")
    deadline = time.monotonic() + float(body.get("timeout", 20))
    while time.monotonic() < deadline:
        with live_lock:
            if wid in live_tabs:
                return jsonify(ok=True, window={"id": wid, "name": live_tabs[wid]["name"]})
        time.sleep(0.2)
    return jsonify(ok=False, error="The new Riptide window did not open in time. Open http://127.0.0.1:5173 yourself."), 504


# ---------- video calls Riptide holds for Flash (calls.py, static/calls.js, flash/call.py) ----------
def _call_answer(fn, *a):
    try:
        return jsonify(ok=True, **fn(*a))
    except calls.CallError as exc:
        return jsonify(ok=False, error=str(exc)), 404


@app.post("/api/call")
def call_new():
    """A new call, ringing, to be held in the window named: its id, key and link."""
    body = request.get_json(silent=True) or {}
    base, local_only = calls.public_base(request.host_url, LISTEN_HOST, PORT)
    return jsonify(ok=True, **calls.create(str(body.get("to") or ""), str(body.get("window") or ""), base, local_only))


@app.get("/api/call/<cid>")
def call_info(cid):
    return _call_answer(calls.info, cid)


@app.post("/api/call/<cid>/state")
def call_state(cid):
    body = request.get_json(silent=True) or {}
    return _call_answer(calls.set_status, cid, str(body.get("status") or ""), str(body.get("why") or ""))


def _call_box(cid, side):
    if request.method == "POST":
        body = request.get_json(force=True, silent=True) or {}
        return _call_answer(lambda: (calls.post(cid, side, body.get("msg")), {})[1])
    try:
        after, wait = int(request.args.get("after", 0)), float(request.args.get("wait", calls.WAIT_MOST))
    except ValueError:
        abort(400, "after and wait are numbers")
    return _call_answer(calls.take, cid, side, after, wait)


@app.route("/api/call/<cid>/host", methods=["GET", "POST"])
def call_host(cid):
    return _call_box(cid, "host")


@app.route("/api/call/<cid>/guest", methods=["GET", "POST"])
def call_guest(cid):
    return _call_box(cid, "guest")


@app.get("/api/call/<cid>/guest/info")
def call_guest_info(cid):
    return _call_answer(calls.guest_info, cid)


def _guest_page(r):
    # the call's key is in the page's address: sent nowhere else, and the page kept nowhere
    r.headers["Referrer-Policy"] = "no-referrer"
    r.headers["Cache-Control"] = "no-store"
    r.headers["X-Frame-Options"] = "DENY"
    return r


@app.get("/call/<cid>")
def call_page(cid):
    return _guest_page(send_from_directory(STATIC, "call.html"))


@app.get("/call/_/<name>")
def call_page_file(name):
    if name not in ("call.js", "call.css"):
        abort(404)
    return _guest_page(send_from_directory(STATIC, name))


# ---------- working together (rooms.py): several people editing one project at once ----------
# A room is reached only with its key, on top of this server's own password or token.
def _room_answer(fn, *a, **k):
    try:
        return jsonify(ok=True, **fn(*a, **k))
    except rooms.RoomConflict as exc:
        return jsonify(ok=False, conflict=True, version=exc.version, error=str(exc)), 409
    except rooms.RoomError as exc:
        return jsonify(ok=False, error=str(exc)), 404
    except (TypeError, ValueError):
        abort(400, "That is not a room request")


@app.post("/api/room")
def room_new():
    """A new room holding the project sent ({shared, pages}): its id and key."""
    body = request.get_json(silent=True) or {}
    return _room_answer(rooms.create, body.get("project"), str(body.get("name") or ""))


@app.post("/api/room/<rid>/<what>")
def room_post(rid, what):
    body = request.get_json(silent=True) or {}
    key, client = str(body.get("key") or ""), body.get("client")
    member = str(body.get("member") or "")
    if what == "join":
        return _room_answer(rooms.join, rid, key, str(body.get("name") or ""))
    if what == "push":
        return _room_answer(rooms.push, rid, key, int(client or 0), body.get("change"), body.get("base"), member)
    if what == "here":
        return _room_answer(rooms.here, rid, key, int(client or 0), body.get("cursor"), body.get("sel"), body.get("page"), member)
    if what == "leave":
        return _room_answer(rooms.leave, rid, key, int(client or 0), member)
    abort(404)


@app.get("/api/room/<rid>/pull")
def room_pull(rid):
    q = request.args
    try:
        client, after, seen = int(q.get("client", 0)), int(q.get("after", 0)), int(q.get("seen", -1))
        wait = float(q.get("wait", rooms.WAIT_MOST))
    except ValueError:
        abort(400, "client, after, seen and wait are numbers")
    return _room_answer(rooms.pull, rid, str(request.headers.get("X-Riptide-Room-Key") or q.get("k") or ""), client, after, seen, wait, str(request.headers.get("X-Riptide-Room-Member") or ""))


@app.get("/api/room/<rid>")
def room_info(rid):
    return _room_answer(rooms.info, rid, str(request.args.get("k") or ""))


# ---------- MCP over HTTP at /mcp ----------
# mcp_server.py's streamable-HTTP app runs on a private port inside this process; /mcp forwards to it, so agents
# connect with the plain URL http://127.0.0.1:5173/mcp. It is stateless with JSON responses, so every call is
# one ordinary POST.
MCP_PORT = 5174
MCP_HEADERS = ("content-type", "accept", "mcp-session-id", "mcp-protocol-version", "last-event-id", "authorization")


def start_mcp():
    import uvicorn
    import mcp_server
    # it calls this server back on this computer, with the key that lets it in when there is a password
    mcp_server.RIPTIDE, mcp_server.KEY = render_host.url, INTERNAL
    config = uvicorn.Config(mcp_server.http_app(), host="127.0.0.1", port=MCP_PORT, log_level="warning", lifespan="on")
    threading.Thread(target=uvicorn.Server(config).run, name="riptide-mcp", daemon=True).start()


@app.route("/mcp", methods=["GET", "POST", "DELETE"])
def mcp_proxy():
    import urllib.error
    import urllib.request
    headers = {k: v for k, v in request.headers.items() if k.lower() in MCP_HEADERS}
    req = urllib.request.Request(f"http://127.0.0.1:{MCP_PORT}/mcp", data=request.get_data() or None,
                                 headers=headers, method=request.method)
    try:
        r = urllib.request.urlopen(req, timeout=120)
    except urllib.error.HTTPError as e:
        r = e
    except urllib.error.URLError:
        return jsonify(error="The MCP server is not running (did server.py fail to import mcp_server?)"), 503
    keep = {k: v for k, v in r.headers.items() if k.lower() in ("content-type", "mcp-session-id", "mcp-protocol-version", "cache-control")}
    if "text/event-stream" in r.headers.get("content-type", ""):
        return Response(iter(lambda: r.read1(65536) if hasattr(r, "read1") else r.read(65536), b""), status=r.status, headers=keep)
    return Response(r.read(), status=r.status, headers=keep)


# ---------- updates: is there a newer Riptide, from the releases or the dev branch (updater.py) ----------
@app.get("/api/build")
def build():
    # the launcher and the editor ask: a server older than the files on disk is started again
    disk = fingerprint()
    return jsonify(build=BUILD, disk=disk, stale=disk != BUILD)


@app.get("/api/update/info")
def update_info():
    return jsonify({**updater.info(), "settings": updater.settings(), "status": updater.status(), "stale": fingerprint() != BUILD})


@app.post("/api/update/restart")
def update_restart():
    # this server stops and the one on disk starts, from a process of its own that outlives this one
    return jsonify(updater.start_restart())


@app.post("/api/update/settings")
def update_settings():
    return jsonify(updater.save_settings(request.get_json(silent=True) or {}))


@app.get("/api/update/check")
def update_check():
    dev = request.args.get("dev")
    return jsonify(updater.check(None if dev is None else dev in ("1", "true")))


@app.post("/api/update/apply")
def update_apply():
    body = request.get_json(silent=True) or {}
    dev = bool(body["dev"]) if "dev" in body else updater.settings()["dev"]
    # the updater stops this server once the new Riptide is in place, and starts the new one
    return jsonify(updater.start_apply(dev, os.getpid()))


@app.get("/api/update/status")
def update_status():
    return jsonify(updater.status())


# ---------- 3D drawn here: worlds rendered by the server's own windowless browser (render_host.py) ----------
render_host = RenderHost(f"http://127.0.0.1:{PORT}", key=INTERNAL)
native_renderer = native.Renderer()


@app.get("/api/native/status")
def native_status():
    # asked with ?setup=1 when a world is set to Photoreal: installs the renderer the first time (about 250 MB)
    if request.args.get("setup"):
        native.start_setup()
    return jsonify({**native_renderer.status(), "binary_glb": True, "binary_hdri": True, "liquid_patch": True})


@app.post("/api/native/frame")
def native_frame():
    binary = request.mimetype == "multipart/form-data"
    if binary:
        # The glTF and descriptor are independent uploaded files. The
        # request's normal size/auth limits still apply, and filenames never
        # determine where renderer input is written.
        descriptor, model = request.files.get("job"), request.files.get("glb")
        sky = request.files.get("hdri")
        if descriptor is None or (model is None and sky is None):
            return jsonify(error="send the job and GLB or HDR sky as files"), 400
        try:
            d = json.load(descriptor.stream)
        except (ValueError, UnicodeError):
            return jsonify(error="invalid native frame job"), 400
    else:
        d = request.get_json(force=True, silent=True) or {}
    if not isinstance(d, dict) or not isinstance(d.get("world"), dict) or not isinstance(d.get("camera"), dict):
        return jsonify(error="send the world and its camera"), 400
    glb = d.pop("glb", None)
    hdr_data = d.pop("hdriData", None)
    d.pop("_hdri", None)
    try:
        model_bytes = (model.read() if model is not None else None) if binary else (base64.b64decode(glb) if glb else None)
    except (TypeError, ValueError):
        return jsonify(error="invalid native frame GLB"), 400
    try:
        if binary:
            if hdr_data is not None:
                raise ValueError("send the HDR sky as a separate file")
            hdr_bytes = sky.read(native.MAX_HDR_BYTES + 1) if sky is not None else None
        elif hdr_data is not None:
            if not isinstance(hdr_data, str) or len(hdr_data) > 4 * ((native.MAX_HDR_BYTES + 2) // 3):
                raise ValueError("HDR sky must be at most 64 MiB")
            hdr_bytes = base64.b64decode(hdr_data, validate=True)
        else:
            hdr_bytes = None
        if hdr_bytes is not None:
            native.validate_hdri(hdr_bytes)
            if not isinstance(d["world"].get("hdri"), str) or not d["world"]["hdri"]:
                raise ValueError("select the HDR sky in the world")
        elif d["world"].get("hdri"):
            raise ValueError("the selected HDR sky was not sent; refresh the editor and reimport the sky if needed")
    except (TypeError, ValueError) as e:
        return jsonify(error=str(e)), 400
    try:
        if hdr_bytes is not None:
            return jsonify(native_renderer.frame(d, model_bytes, hdri=hdr_bytes))
        return jsonify(native_renderer.frame(d, model_bytes))
    except native.NativeError as e:
        return jsonify(error=str(e)), 503


@app.get("/api/render/status")
def render_status():
    # the first look sets the server up to draw if it cannot yet (Playwright, a browser), in the background
    render_host_module.start_setup()
    return jsonify(render_host.status())


@app.post("/api/render/asset")
def render_asset():
    d = request.get_json(force=True, silent=True) or {}
    if not isinstance(d.get("id"), str) or not isinstance(d.get("asset"), dict):
        return jsonify(error="send an id and an asset"), 400
    render_host.add_asset(d["id"], d["asset"])
    return jsonify(ok=True)


@app.post("/api/render/frame")
def render_frame():
    d = request.get_json(force=True, silent=True) or {}
    if not isinstance(d.get("frame"), dict):
        return jsonify(error="send a frame to draw"), 400
    try:
        return jsonify(render_host.frame(d))
    except RenderError as e:
        return jsonify(error=str(e)), 503


# installing Riptide as an app reads its manifest by this type
mimetypes.add_type("application/manifest+json", ".webmanifest")


@app.post("/api/cutout/mask")
def cutout_mask():
    # a person cut out of the picture sent, as a greyscale mask (cutout.py); "not yet" while it is first set up
    if not cutout.ready():
        return jsonify(cutout.status()), 202
    try:
        return Response(cutout.mask(request.get_data()), mimetype="image/png")
    except cutout.CutoutError as exc:
        return jsonify({"error": str(exc)}), 400


@app.get("/api/speech/status")
def speech_status():
    # whether a speech to text command is set up (transcribe.py, RIPTIDE_TRANSCRIBER) for Edit by words
    return jsonify({"ready": bool(speech.command())})


@app.post("/api/speech/words")
def speech_words():
    # the words said in the 16 kHz mono WAV sent, each with its times, from the speech to text command set up
    try:
        return jsonify({"words": speech.transcribe(request.get_data(), request.args.get("language") or None)})
    except speech.NoEngine as exc:
        return jsonify({"error": str(exc), "engine": False}), 409
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 502


@app.get("/api/cutout/status")
def cutout_status():
    cutout.ready()
    return jsonify(cutout.status())


@app.get("/api/voices/status")
def voices_status():
    # the Phonon voices people speak their lines in (voices.py): downloaded only when asked, then offline
    return jsonify(voices.status())


@app.post("/api/voices/download")
def voices_download():
    return jsonify(voices.download())


@app.post("/api/voices/remove")
def voices_remove():
    try:
        return jsonify(voices.remove())
    except voices.VoiceError as exc:
        return jsonify({"error": str(exc)}), 409


@app.get("/api/voices/catalog")
def voices_catalog():
    # the English voices of Phonon's catalog, to fetch more of them (looked up once, then kept)
    try:
        return jsonify(voices.catalog())
    except voices.VoiceError as exc:
        return jsonify({"error": str(exc)}), 502


@app.post("/api/voices/more")
def voices_more():
    a = request.get_json(silent=True) or {}
    try:
        return jsonify(voices.more(a.get("names") if isinstance(a.get("names"), list) else None))
    except voices.VoiceError as exc:
        return jsonify({"error": str(exc)}), 409


@app.post("/api/voices/say")
def voices_say():
    # a line said in one of the voices, as a WAV; 409 when the voices are not downloaded yet
    a = request.get_json(silent=True) or {}
    if not voices.downloaded():
        return jsonify({"error": "The voices are not downloaded yet.", **voices.status()}), 409
    try:
        return Response(voices.say(a.get("text", ""), a.get("voice", "")), mimetype="audio/wav")
    except voices.VoiceError as exc:
        return jsonify({"error": str(exc)}), 400


@app.get("/api/music/status")
def music_status():
    # music played on recordings of real instruments (music.py): which instruments are here already
    return jsonify(music.status())


@app.post("/api/music/play")
def music_play():
    # a score played on real instruments, as a WAV; the first time an instrument is used it is fetched, which takes a while
    try:
        return Response(music.play(request.get_json(silent=True) or {}), mimetype="audio/wav")
    except music.MusicError as exc:
        return jsonify({"error": str(exc)}), 400


@app.get("/api/ruffle/status")
def ruffle_status():
    # the Flash player for .swf files (ruffle.py): fetched the first time it is asked for
    ruffle.ready()
    return jsonify(ruffle.status())


@app.get("/ruffle/<name>")
def ruffle_file(name):
    f = ruffle.file(name)
    if not f:
        abort(404)
    return send_file(f, mimetype="application/wasm" if name.endswith(".wasm") else "text/javascript", max_age=86400)


@app.get("/api/footage/search")
def footage_search():
    # real clips that may be used in anything (footage.py): public domain, CC0 or CC BY, each with its credit
    try:
        return jsonify(footage.search(request.args.get("q", ""), request.args.get("source", "all"),
                                      min(30, int(request.args.get("limit", 12) or 12))))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@app.get("/api/footage/file")
def footage_file():
    # a clip, downloaded once and then served from this computer, so the editor can use it as its own
    try:
        path = footage.fetch(request.args.get("url", ""), request.args.get("manifest", ""))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except OSError as exc:
        return jsonify({"error": f"couldn't download it: {exc}"}), 502
    return send_file(path, mimetype=footage.MIME.get(path.suffix, "video/mp4"), conditional=True, max_age=86400)


MEDIA_NAME = re.compile(r"^[0-9a-f]{32}\.[a-z0-9]{1,5}$")


@app.get("/api/link")
def link_state():
    # whether a linked model's file changed (links.py)
    try:
        return jsonify(links.state(request.args.get("path", "")))
    except (ValueError, OSError) as e:
        return jsonify(ok=False, error=str(e)), 404


@app.get("/api/link/file")
def link_file():
    try:
        path = links.resolve(request.args.get("path", ""))
    except (ValueError, OSError) as e:
        return jsonify(ok=False, error=str(e)), 404
    r = send_file(path, mimetype=links.KINDS[path.suffix.lower()], max_age=0)
    r.headers["X-Content-Type-Options"] = "nosniff"
    return r


@app.post("/api/live/media")
def live_media_in():
    # a video file sent by the MCP server, from the computer it runs on; the editor then fetches it from here
    MEDIA.mkdir(exist_ok=True)
    now = time.time()
    for old in MEDIA.iterdir():
        try:
            if now - old.stat().st_mtime > 86400:
                old.unlink()
        except OSError:
            pass
    ext = os.path.splitext(request.args.get("name", ""))[1].lower().lstrip(".")
    ext = ext if re.fullmatch(r"[a-z0-9]{1,5}", ext) else "mp4"
    name = f"{uuid.uuid4().hex}.{ext}"
    (MEDIA / name).write_bytes(request.get_data())
    return jsonify(ok=True, url=f"/api/live/media/{name}")


@app.get("/api/live/media/<name>")
def live_media_out(name):
    if not MEDIA_NAME.match(name) or not (MEDIA / name).is_file():
        abort(404, "No such file")
    return send_file(MEDIA / name, mimetype=mimetypes.guess_type(name)[0] or "application/octet-stream", conditional=True)


@app.post("/api/transcode")
def transcode():
    """A copy of the footage sent (copies.py): kind=proxy, a light one to edit with; kind=playable, a full-size one
    the browser can play, for footage it can't."""
    kind = request.args.get("kind", "proxy")
    if kind not in copies.KINDS:
        abort(400, "kind is proxy or playable")
    data = request.get_data()
    if not data:
        abort(400, "No footage sent")
    try:
        out, alpha, cached = copies.make(data, kind, request.args.get("name", ""))
    except copies.NoFfmpeg as exc:
        return jsonify(ok=False, error=str(exc)), 501
    except copies.CopyError as exc:
        return jsonify(ok=False, error=str(exc)), 422
    return jsonify(ok=True, url=f"/api/transcode/{out.name}", alpha=alpha, cached=cached)


@app.get("/api/transcode/<name>")
def transcode_out(name):
    path = copies.path(name)
    if not path:
        abort(404, "No such copy")
    return send_file(path, mimetype="video/webm" if name.endswith(".webm") else "video/mp4", conditional=True, max_age=86400)


def _kept(data: bytes, ext: str) -> "Response":
    """A finished render saved to a file on this computer (?keep=1, as an agent asks), its path answered."""

    folder = Path(os.path.expanduser(request.args.get("folder") or str(RENDERS)))
    try:
        folder.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        abort(400, f"Cannot make the folder {folder}: {exc}")
    stem = "".join(c if c.isalnum() or c in " -_." else "-" for c in (request.args.get("name") or "Riptide")).strip(" .") or "Riptide"
    path, n = folder / f"{stem}.{ext}", 2
    while path.exists():
        path, n = folder / f"{stem} {n}.{ext}", n + 1
    path.write_bytes(data)
    return jsonify(ok=True, path=str(path), bytes=len(data))


@app.get("/<path:p>")
def static_file(p):
    return send_from_directory(STATIC, p)


@app.post("/api/export")
def start_export():
    cfg = request.get_json(silent=True) or {}
    fmt = cfg.get("format", "mp4")
    if fmt not in (*FORMATS, "png"):
        abort(400, f"Unknown format {fmt!r}")
    quality = cfg.get("quality", "high")
    if quality not in QUALITY:
        abort(400, f"Unknown quality {quality!r}")
    sid = uuid.uuid4().hex
    cancel_token = secrets.token_urlsafe(32)
    fps = frame_rate(cfg.get("fps", 30))
    folder = EXPORTS / sid
    folder.mkdir()
    sessions[sid] = {"dir": folder, "fps": fps, "format": fmt, "quality": quality, "audio": None, "cancel_token": cancel_token,
                     "alpha": bool(cfg.get("alpha")) and fmt in ALPHA,
                     # the markers as the video's own chapters (chapters.py)
                     "chapters": cfg.get("chapters") if isinstance(cfg.get("chapters"), list) else None,
                     # a world filmed all round (or VR180) fills the frame: the MP4 is marked as such (spherical.py)
                     "spherical": cfg.get("spherical") if cfg.get("spherical") in ("equirect", "vr180") else None}
    return jsonify(id=sid, cancel_token=cancel_token)


@app.delete("/api/export/<sid>")
def cancel_export(sid):
    # Only the client that started this export has its cancellation token.
    # Remove the stored job folder, never a path from the request. If finish
    # has already taken ownership, leave its encoder/output alone.
    s = sessions.get(sid)
    if not s:
        return jsonify(ok=True, cancelled=False)
    data = request.get_json(silent=True)
    token = data.get("token") if isinstance(data, dict) else None
    if not isinstance(token, str) or not token.isascii() or not hmac.compare_digest(token, s["cancel_token"]):
        abort(403, "Invalid export cancellation token")
    owned = sessions.pop(sid, None)
    if owned is None:
        return jsonify(ok=True, cancelled=False)
    shutil.rmtree(owned["dir"], ignore_errors=True)
    return jsonify(ok=True, cancelled=True)


def session(sid):
    s = sessions.get(sid)
    if not s:
        abort(404, "Unknown export session")
    return s


@app.post("/api/export/<sid>/frame/<int:n>")
def add_frame(sid, n):
    s = session(sid)
    (s["dir"] / f"f{n:05d}.png").write_bytes(request.get_data())
    return jsonify(ok=True)


@app.post("/api/export/<sid>/audio")
def add_audio(sid):
    s = session(sid)
    path = s["dir"] / "audio.bin"
    path.write_bytes(request.get_data())
    s["audio"] = {"path": path, "offset": float(request.args.get("offset", 0)),
                  "volume": max(0.0, min(float(request.args.get("volume", 1)), 4.0)),
                  "fadein": max(0.0, float(request.args.get("fadein", 0))), "fadeout": max(0.0, float(request.args.get("fadeout", 0))),
                  "end": float(request.args.get("end", 0))}
    return jsonify(ok=True)


def fail(s, msg):
    shutil.rmtree(s["dir"], ignore_errors=True)
    abort(500, msg)


@app.post("/api/export/<sid>/finish")
def finish_export(sid):
    s = sessions.pop(sid, None) or abort(404, "Unknown export session")
    folder, fps, fmt = s["dir"], s["fps"], s["format"]
    duration = float(request.args.get("duration", 0))
    frames = sorted(folder.glob("f*.png"))
    if not frames:
        fail(s, "No frames were rendered")

    if fmt == "png":
        buf = BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
            for i, f in enumerate(frames):
                z.write(f, f"frame_{i:05d}.png")
        shutil.rmtree(folder, ignore_errors=True)
        if request.args.get("keep"):
            return _kept(buf.getvalue(), "zip")
        buf.seek(0)
        return send_file(buf, mimetype="application/zip", download_name="frames.zip")

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        fail(s, "ffmpeg is not installed. Run: brew install ffmpeg (PNG sequence export works without it)")
    mime, vargs, aargs = FORMATS[fmt]
    if s.get("alpha"):
        vargs = ALPHA[fmt]
    out = folder / f"out.{fmt}"
    cmd = [ffmpeg, "-y", "-loglevel", "error", "-framerate", str(fps), "-i", str(folder / "f%05d.png")]
    if fmt == "gif":
        cmd += ["-vf", "split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a", "-loop", "0"]
    else:
        a = s["audio"]
        meta_in, meta_out = chapters.args(s.get("chapters"), duration, folder, 2 if a else 1)
        if a:
            # positive offset delays the audio, negative skips into it
            if a["offset"] >= 0:
                cmd += ["-itsoffset", f"{a['offset']:.3f}", "-i", str(a["path"])]
            else:
                cmd += ["-ss", f"{-a['offset']:.3f}", "-i", str(a["path"])]
            cmd += meta_in
            # volume with the fades, evaluated per frame on the output timeline (t = seconds into the exported video):
            # fade in from where the audio starts, fade out into `end` (the audio's end or the export's, whichever is first)
            gain = f"{a['volume']}"
            if a["fadein"] > 0:
                gain += f"*min(1,max(0,(t-({a['offset']:.4f}))/{a['fadein']:.4f}))"
            if a["fadeout"] > 0 and a["end"] > 0:
                gain += f"*min(1,max(0,({a['end']:.4f}-t)/{a['fadeout']:.4f}))"
            cmd += ["-map", "0:v", "-map", "1:a", "-af", f"volume='{gain}':eval=frame,apad"] + aargs
        else:
            cmd += meta_in
        cmd += meta_out
        crf, preset, vp9 = QUALITY[s["quality"]]
        # ProRes has its own fixed quality per profile
        vargs = vargs + (["-crf", str(crf), "-preset", preset] if fmt == "mp4" else ["-crf", str(vp9)] if fmt == "webm" else [])
        cmd += ["-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2"] + vargs
        if duration > 0:
            cmd += ["-t", f"{duration:.3f}"]
    cmd.append(str(out))
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        fail(s, "ffmpeg failed: " + r.stderr[-600:])
    data = out.read_bytes()
    if s.get("spherical") and fmt == "mp4":
        try:
            data = spherical.inject(data, s["spherical"])
        except ValueError:
            pass  # left as a flat video: still plays, only not turned into a view you look about in
    shutil.rmtree(folder, ignore_errors=True)
    if request.args.get("keep"):
        return _kept(data, fmt)
    return send_file(BytesIO(data), mimetype=mime, download_name=f"riptide.{fmt}")


def options(argv=None):
    a = argparse.ArgumentParser(prog="riptide server", description="Riptide's server, for other computers too (Settings, Server).")
    a.add_argument("--host", default="127.0.0.1", help="the address to listen on: 0.0.0.0 for every network this computer is on")
    a.add_argument("--port", type=int, default=PORT)
    a.add_argument("--user", default=None, help="a user name to ask for with the password (or RIPTIDE_USER); with none, only the password counts")
    a.add_argument("--password", default=None, help="the password it asks for (RIPTIDE_PASSWORD is better: this shows in the list of programs)")
    a.add_argument("--token", default=None, help="a token it takes with no user name (RIPTIDE_TOKEN is better, for the same reason);"
                   " random makes a new one and prints it")
    a.add_argument("--allow-origin", action="append", default=[], metavar="URL",
                   help="an address the editor is served from that may use this server from the browser (Riptide's own always may)")
    return a.parse_args(argv)


if __name__ == "__main__":
    opt = options()
    PORT = opt.port
    USER = USER if opt.user is None else opt.user
    PASSWORD = PASSWORD if opt.password is None else opt.password
    if opt.token is not None:
        GIVEN_TOKEN, TOKEN = opt.token, _made(opt.token)
    ORIGINS |= {o.strip().rstrip("/") for o in opt.allow_origin if o.strip()}
    LISTEN_HOST = opt.host
    local = opt.host in ("127.0.0.1", "localhost", "::1")
    # its own helpers reach it on this computer
    render_host.url = f"http://{opt.host if opt.host not in ('0.0.0.0', '::', '') else '127.0.0.1'}:{PORT}"
    MCP_PORT = PORT + 1
    start_mcp()
    if local:
        links.announce(PORT)
    from version import __version__
    print(f" * Riptide {__version__}")
    print(f" * MCP endpoint: http://127.0.0.1:{PORT}/mcp")
    if not local:
        print(f" * Listening on {opt.host}:{PORT}, for other computers too")
        if not (PASSWORD or TOKEN):
            print(" * WARNING: no password or token. Anyone who can reach this address can use this Riptide, export on it and"
                  " update it. Set RIPTIDE_TOKEN or RIPTIDE_PASSWORD, and put it behind https.")
    if PASSWORD or TOKEN:
        print(f" * Locked: {' and '.join(w for w, on in (('a token', TOKEN), ('a password' + (' with a user name' if USER else ''), PASSWORD)) if on)}")
    if TOKEN != GIVEN_TOKEN:
        print(f" * Token: {TOKEN}")
        print("   Type it under Password or token in Settings, Server. It is new each time this starts; to keep it, set"
              " RIPTIDE_TOKEN to it.")
    app.run(host=opt.host, port=PORT, debug=False, threaded=True)
