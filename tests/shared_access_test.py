"""Shared-project HTTP gate and explicit MCP targeting, without a browser."""
import hashlib
import queue
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server

client = server.app.test_client()
server.LISTEN_HOST = "0.0.0.0"
server.USER = server.PASSWORD = server.TOKEN = ""
project = {"shared": {}, "pages": [{"id": "p1", "name": "Sequence 1", "data": {"layers": []}}]}
assert client.post("/api/room", json={"project": project}).status_code == 403
server.TOKEN = "disposable-room-test-token"
headers = {"Authorization": "Bearer " + server.TOKEN}
assert client.post("/api/room", json={"project": project}).status_code == 401
r = client.post("/api/room", json={"project": project}, headers=headers).get_json()
rid, key = r["room"], r["key"]
root = f"/api/room/{rid}"
a = client.post(root + "/join", json={"key": key, "name": "A"}, headers=headers).get_json()
b = client.post(root + "/join", json={"key": key, "name": "B"}, headers=headers).get_json()
body = {"key": key, "client": a["client"], "member": a["member"], "change": {"shared": {"testing": True}}, "base": 0}
assert client.post(root + "/push", json=dict(body, member=b["member"]), headers=headers).status_code == 404
assert client.post(root + "/push", json=body, headers=headers).status_code == 200
stale = client.post(root + "/push", json=body, headers=headers)
assert stale.status_code == 409 and stale.get_json()["version"] == 1
assert client.get(root + f"/pull?client={a['client']}&after=0&wait=0", headers=dict(headers, **{"X-Riptide-Room-Key": key, "X-Riptide-Room-Member": b["member"]})).status_code == 404
grant = "a" * 48
server.live_tabs["test-window"] = {"name": "Shared test", "used": 0, "opened": 0, "q": queue.Queue(),
                                   "shared": {"room": rid, "revision": 1, "page": "p1", "enabled": True},
                                   "agent_hash": hashlib.sha256(grant.encode()).hexdigest()}
assert "agent_hash" not in client.get("/api/live/status", headers=headers).get_data(as_text=True)
assert grant not in client.get("/api/live/status", headers=headers).get_data(as_text=True)
assert client.post("/api/live/op", headers=headers, json={"op": "get_project", "window": "test-window"}).status_code == 403
body = {"op": "shared_project", "window": "test-window", "args": {"room": rid, "grant": "bad"}}
assert client.post("/api/live/op", headers=headers, json=body).status_code == 403
assert client.post("/api/live/op", headers=headers, json=dict(body, window="Shared test")).status_code == 404
assert server.live_tabs["test-window"]["q"].empty()
print("PASS: network sharing requires authentication, member IDs cannot be impersonated, stale HTTP writes conflict, shared MCP target and code cannot be bypassed.")
