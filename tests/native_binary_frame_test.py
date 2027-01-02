"""Both HTTP encodings submit identical bytes to the native renderer."""
import base64
import io
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server

job = {"world": {"sky": "studio"}, "camera": {"pos": [0, 1, 3], "dir": [0, 0, -1]}}
blob = b"glTF\x02\0\0\0native-test-not-a-real-model"
seen = []

def frame(desc, glb):
    seen.append((desc, glb))
    return {"image": "data:image/png;base64,fixture", "ms": 1, "device": "CPU"}

server.native_renderer.frame = frame
server.native_renderer.status = lambda: {"available": True}
client = server.app.test_client()
assert client.get("/api/native/status").json["binary_glb"] is True
assert client.post("/api/native/frame", json={**job, "glb": base64.b64encode(blob).decode()}).status_code == 200
assert client.post("/api/native/frame", data={
    "job": (io.BytesIO(json.dumps(job).encode()), "job.json"),
    "glb": (io.BytesIO(blob), "scene.glb"),
}).status_code == 200
assert seen == [(job, blob), (job, blob)]
assert client.post("/api/native/frame", data={"job":(io.BytesIO(b"[]"),"job.json"),"glb":(io.BytesIO(blob),"scene.glb")}).status_code == 400
assert client.post("/api/native/frame", data={"job":(io.BytesIO(b"{"),"job.json"),"glb":(io.BytesIO(blob),"scene.glb")}).status_code == 400
assert client.post("/api/native/frame", data={"job":(io.BytesIO(json.dumps(job).encode()),"job.json")}).status_code == 400
assert len(seen) == 2
print("PASS: identical legacy/binary renderer bytes, malformed & missing files rejected")
