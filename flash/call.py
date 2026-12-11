"""Riptide's video call engine for Flash: Flash has no way of its own to make a video call, and this is one.

Flash runs this once for each step of a call (flash-extension.json, video_calls), with {"action", ...} as JSON on
stdin, and takes the last JSON line it writes: {"ok": true, ...} or {"ok": false, "error"}. The call itself lives in
a Riptide window (static/calls.js), opened first when none is: Flash's face and voice go out from there, and what the
other side says comes back to it as text. The other side answers at the call's link, in a browser of their own, and
the call's id is that link, so Flash can send it to them. calls.py has the rest.

    call     {"to", "say", "video"}  ->  {"call": the link, "status": "ringing"}
    say      {"call", "text"}        ->  {"status"}
    listen   {"call", "wait"}        ->  {"heard", "status"}
    status   {"call"}                ->  {"status"}
    hang_up  {"call"}                ->  {"status": "ended"}

Standard library only, since it runs on Flash's own Python.
"""

import json
import sys
import urllib.error
import urllib.parse

import send
from send import SendError, ask


def window_of(call: str) -> tuple[str, dict]:
    """The call's id and how it stands (the window holding it among it)."""
    cid = urllib.parse.quote(call_id(call), safe="")
    if not cid:
        raise SendError("Give the call's id, from call.")
    found = ask(f"/api/call/{cid}", timeout=10)
    if found.get("ok") is False:
        raise SendError(found.get("error") or "Riptide does not know that call.")
    return cid, found


def call_id(call: str) -> str:
    """The id in CALL, which is the call's link (or its id alone)."""
    call = str(call or "").strip()
    if "/call/" in call:
        call = call.split("/call/", 1)[1]
    return call.split("?", 1)[0].split("#", 1)[0].strip("/")


def ended(cid: str, why: str) -> dict:
    """The call marked ended, for WHY."""
    ask(f"/api/call/{cid}/state", {"status": "ended", "why": why}, timeout=10)
    return {"status": "ended"}


def in_window(cid: str, found: dict, op: str, args: dict, wait: float) -> dict:
    """OP run on the call in the window holding it; ended when that window is gone."""
    if found.get("status") == "ended":
        return {"status": "ended", "heard": ""} if op == "call_listen" else {"status": "ended"}
    if not any(w.get("id") == found.get("window") for w in send.open_windows()):
        return ended(cid, "The Riptide window holding the call was closed.")
    answer = ask("/api/live/op", {"op": op, "args": {"id": cid, **args}, "timeout": wait,
                                  "window": found["window"]}, timeout=wait + 10)
    if answer.get("ok") is False:
        if answer.get("gone"):
            return ended(cid, "The Riptide window holding the call was reloaded.")
        raise SendError(answer.get("error") or "Riptide could not do that on the call.")
    return answer.get("result", answer)


def place(to: str, say: str) -> dict:
    """A new call to TO, ringing in the chat's own Riptide window (or the one used last), opened if need be."""
    window = send.target("")
    if not window:
        open_now = send.open_windows()
        if not open_now:
            raise SendError("Riptide has no window open to hold the call.")
        window = open_now[0]["id"]
    made = ask("/api/call", {"to": to, "window": window}, timeout=10)
    if made.get("ok") is False:
        raise SendError(made.get("error") or "Riptide could not make the call.")
    answer = ask("/api/live/op", {"op": "call_start", "args": {
        "id": made["id"], "key": made["key"], "link": made["link"], "local": made.get("local"),
        "ice": made.get("ice") or [], "to": to, "say": say}, "timeout": 30, "window": window}, timeout=40)
    if answer.get("ok") is False:
        ended(made["id"], "Riptide could not hold the call.")
        raise SendError(answer.get("error") or "Riptide could not hold the call.")
    return {"call": made["link"], "status": "ringing"}


def step(asked: dict) -> dict:
    action = str(asked.get("action") or "").strip().lower()
    if action == "call":
        to = " ".join(str(asked.get("to") or "").split())
        if not to:
            raise SendError("Say who to call.")
        return place(to, " ".join(str(asked.get("say") or "").split()))
    if action not in ("say", "listen", "status", "hang_up"):
        raise SendError("action is call, say, listen, status or hang_up.")
    cid, found = window_of(str(asked.get("call") or ""))
    if action == "status":
        if found.get("status") != "ended" and not any(w.get("id") == found.get("window") for w in send.open_windows()):
            return ended(cid, "The Riptide window holding the call was closed.")
        return {"status": found.get("status") or "ended"}
    if action == "say":
        text = " ".join(str(asked.get("text") or "").split())
        if not text:
            raise SendError("Say what to say, in text.")
        return {"status": in_window(cid, found, "call_say", {"text": text}, 170).get("status", "connected")}
    if action == "listen":
        try:
            wait = max(1.0, min(60.0, float(asked.get("wait") or 20)))
        except (TypeError, ValueError):
            wait = 20.0
        heard = in_window(cid, found, "call_listen", {"wait": wait}, wait + 5)
        return {"heard": str(heard.get("heard") or ""), "status": heard.get("status") or "connected"}
    if found.get("status") != "ended" and any(w.get("id") == found.get("window") for w in send.open_windows()):
        try:
            in_window(cid, found, "call_end", {}, 15)
        except SendError:
            pass
    return ended(cid, "Flash hung up.")


def main() -> int:
    try:
        asked = json.load(sys.stdin) if not sys.stdin.isatty() else {}
        if not isinstance(asked, dict):
            raise SendError("Flash sent no request.")
        print(json.dumps({"ok": True, **step(asked)}))
    except SendError as why:
        print(json.dumps({"ok": False, "error": str(why)}))
    except ValueError:
        print(json.dumps({"ok": False, "error": "Flash's request was not JSON."}))
    except (urllib.error.URLError, OSError) as why:
        print(json.dumps({"ok": False, "error": f"Could not reach Riptide at {send.riptide_url()}: {why}"}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
