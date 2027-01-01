"""Working together (rooms.py), on its own: a room made from a project, two people in it, changes to layers on the
open page and on another, a new page, pictures, revision conflicts, waiting for a change, who is here, someone
away for long enough that the room sends the whole project, limits and wrong keys."""
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import rooms  # noqa: E402

fails = 0


def ok(c, m):
    global fails
    if not c:
        fails += 1
        print("FAIL", m)
    else:
        print("ok", m)


P = {"shared": {"vars": {}, "assets": {}}, "pages": [
    {"id": "p1", "name": "Page 1", "data": {"w": 1920, "h": 1080, "layers": [{"id": 1, "type": "rect", "p": {"x": 10}}, {"id": 2, "type": "text", "p": {"text": "Hi"}}]}},
    {"id": "p2", "name": "Page 2", "data": {"w": 800, "h": 600, "layers": []}}]}
r = rooms.create(P, "Poster")
rid, key = r["room"], r["key"]
a = rooms.join(rid, key, "Ana")
b = rooms.join(rid, key, "Ben")
ok(a["client"] == 1 and b["client"] == 2 and a["colour"] != b["colour"], "two people, each with a number and a colour")
ok(b["project"]["pages"][0]["data"]["layers"][1]["p"]["text"] == "Hi" and b["version"] == 0, "the joiner gets the project as it stands")

def push(rid, key, client, change):
    base = rooms.info(rid, key)["version"]
    return rooms.push(rid, key, client, change, base)


v = push(rid, key, 1, {"pages": {"p1": {"layers": {"1": {"id": 1, "type": "rect", "p": {"x": 99}}}}}})["version"]
got = rooms.pull(rid, key, 2, 0, wait=0)
ok(v == 1 and [c["v"] for c in got["changes"]] == [1] and got["changes"][0]["client"] == 1, "a change is numbered and passed on")
ok(rooms._rooms[rid]["project"]["pages"][0]["data"]["layers"][0]["p"]["x"] == 99, "the room's project has it")

push(rid, key, 2, {"pages": {"p1": {"layers": {"3": {"id": 3, "type": "ellipse", "p": {}}, "2": None}, "order": [3, 1]}}})
L = rooms._rooms[rid]["project"]["pages"][0]["data"]["layers"]
ok([x["id"] for x in L] == [3, 1], "a layer added, one taken out, the order kept")

push(rid, key, 1, {"pages": {"p2": {"own": {"bg": "#000000"}, "layers": {"7": {"id": 7, "type": "rect", "p": {}}}}}})
p2 = rooms._rooms[rid]["project"]["pages"][1]["data"]
ok(p2["bg"] == "#000000" and p2["layers"][0]["id"] == 7, "a change on another page goes to that page")

push(rid, key, 2, {"pagelist": [{"id": "p2", "name": "Back"}, {"id": "p1", "name": "Front"}, {"id": "p3", "name": "New"}]})
pages = rooms._rooms[rid]["project"]["pages"]
ok([(p["id"], p["name"]) for p in pages] == [("p2", "Back"), ("p1", "Front"), ("p3", "New")] and pages[2]["data"]["layers"] == [], "pages renamed, moved and added")

push(rid, key, 1, {"bags": {"assets": {"a1": {"name": "logo.png", "src": "data:image/png;base64,AAAA"}}}, "shared": {"vars": {"brand": "#ff0000"}}})
sh = rooms._rooms[rid]["project"]["shared"]
ok(sh["assets"]["a1"]["name"] == "logo.png" and sh["vars"]["brand"] == "#ff0000", "a new picture and the project's colours")

base = rooms.info(rid, key)["version"]
push(rid, key, 1, {"pages": {"p1": {"layers": {"1": {"id": 1, "type": "rect", "p": {"x": 1}}}}}})
try:
    rooms.push(rid, key, 2, {"pages": {"p1": {"layers": {"1": {"id": 1, "type": "rect", "p": {"x": 2}}}}}}, base)
    ok(False, "a stale edit is refused")
except rooms.RoomConflict as exc:
    ok(exc.version == base + 1, "a stale edit is refused with current revision")
x = [L for L in rooms._rooms[rid]["project"]["pages"][1]["data"]["layers"] if L["id"] == 1][0]["p"]["x"]
ok(x == 1, "stale edit cannot overwrite the accepted change")

# waiting: a pull that has seen everything waits until someone changes something
seen = rooms.pull(rid, key, 2, 0, wait=0)
after, s = seen["version"], seen["seen"]
out = {}


def wait():
    t = time.time()
    out["r"] = rooms.pull(rid, key, 2, after, s, wait=5)
    out["t"] = time.time() - t


th = threading.Thread(target=wait)
th.start()
time.sleep(0.4)
push(rid, key, 1, {"shared": {"tstyles": {}}})
th.join()
ok(0.3 < out["t"] < 2 and [c["v"] for c in out["r"]["changes"]] == [after + 1], "a waiting pull wakes on a change")

t = time.time()
r0 = rooms.pull(rid, key, 2, after + 1, out["r"]["seen"], wait=0.5)
ok(time.time() - t >= 0.45 and r0["changes"] == [], "with nothing new it waits its time and comes back empty")

rooms.here(rid, key, 1, cursor=[100, 200], sel=[1], page="p1")
r1 = rooms.pull(rid, key, 2, after + 1, out["r"]["seen"], wait=2)
ana = [p for p in r1["people"] if p["client"] == 1][0]
ok(ana["cursor"] == [100, 200] and ana["sel"] == [1] and ana["name"] == "Ana", "where someone points and what they picked")

# away for long: the room has let older changes go, so the whole project comes
old = rooms.MOST_CHANGES
rooms.MOST_CHANGES = 3
for i in range(6):
    push(rid, key, 1, {"shared": {"n": i}})
r2 = rooms.pull(rid, key, 2, 2, wait=0)
ok("project" in r2 and "changes" not in r2 and r2["project"]["shared"]["n"] == 5, "someone far behind gets the whole project")
rooms.MOST_CHANGES = old

for bad, why in [(lambda: rooms.join(rid, "wrong", "X"), "a wrong key"), (lambda: push(rid, key, 99, {}), "someone not in the room"),
                 (lambda: rooms.create({"pages": "x"}), "not a project"), (lambda: rooms.pull("nope", key, 1, 0, wait=0), "no such room")]:
    try:
        bad()
        ok(False, why + " is turned down")
    except rooms.RoomError:
        ok(True, why + " is turned down")

# Room membership credentials cannot impersonate other participants.
try:
    rooms.push(rid, key, 1, {}, rooms.info(rid, key)["version"], b["member"])
    ok(False, "a mismatched member credential is refused")
except rooms.RoomError:
    ok(True, "a mismatched member credential is refused")

# Two independent writers at exactly the same revision: only one is accepted.
base = rooms.info(rid, key)["version"]
gate = threading.Barrier(2)
results = []
def race(client, member):
    gate.wait()
    try:
        rooms.push(rid, key, client, {"shared": {"winner": client}}, base, member)
        results.append("accepted")
    except rooms.RoomConflict:
        results.append("conflict")

ts = [threading.Thread(target=race, args=(client, member)) for client, member in [(1, a["member"]), (2, b["member"])]]
for t in ts: t.start()
for t in ts: t.join()
ok(sorted(results) == ["accepted", "conflict"] and rooms.info(rid, key)["version"] == base + 1, "concurrent writers cannot silently overwrite each other")

big = rooms.MOST_BYTES
rooms.MOST_BYTES = 100
try:
    push(rid, key, 1, {"shared": {"x": "y" * 200}})
    ok(False, "a change over the limit is turned down")
except rooms.RoomError:
    ok(True, "a change over the limit is turned down")
rooms.MOST_BYTES = big

rooms.leave(rid, key, 1)
ok([p["client"] for p in rooms.info(rid, key)["people"]] == [2], "someone leaves")

print("all passed" if not fails else f"{fails} failed")
sys.exit(1 if fails else 0)
