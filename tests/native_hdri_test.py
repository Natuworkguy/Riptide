"""Native HDR input and cache tests, no Blender required."""
import base64
import io
import json
from pathlib import Path
import sys
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import native
import server

hdr = b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n" + bytes([100, 40, 15, 129]) * 8
native.validate_hdri(hdr)
for bad in (b"not hdr", hdr.replace(b"+X 4", b"+X 80000"), hdr.replace(b"-Y 2", b"-Y 1"),
            hdr.replace(b"FORMAT=32-bit_rle_rgbe", b"FORMAT=32-bit_rle_xyze"), hdr[:-32]):
    try:
        native.validate_hdri(bad)
    except ValueError:
        pass
    else:
        raise AssertionError("accepted invalid HDR header")

seen = []
def frame(job, glb, *, hdri):
    seen.append((job, glb, hdri))
    return {"image":"data:image/png;base64,fixture", "ms":1}
server.native_renderer.frame = frame
server.native_renderer.status = lambda: {"available": True}
client = server.app.test_client()
assert client.get("/api/native/status").json["binary_hdri"]
job = {"world":{"sky":"space","hdri":"fixture"},"camera":{"pos":[0,1,0],"dir":[0,0,-1]}}
# JSON and the separate multipart file agree, including when there are no meshes.
assert client.post("/api/native/frame",json={**job,"hdriData":base64.b64encode(hdr).decode()}).status_code == 200
def multipart(desc,sky,model=None):
    d={"job":(io.BytesIO(json.dumps(desc).encode()),"job.json"),"hdri":(io.BytesIO(sky),"any-user-filename.hdr")}
    if model is not None:d["glb"]=(io.BytesIO(model),"scene.glb")
    return client.post("/api/native/frame",data=d)
assert multipart({**job,"_hdri":{"path":"/not/a/renderer/file"}},hdr).status_code==200
assert seen == [(job,None,hdr),(job,None,hdr)]
assert multipart(job,hdr, b"glTF").status_code==200
assert seen[-1] == (job,b"glTF",hdr)
assert multipart(job,b"wrong").status_code==400
assert multipart({"world":{},"camera":{}},hdr).status_code==400
assert client.post("/api/native/frame",json={**job,"hdriData":"not base64!"}).status_code==400
assert client.post("/api/native/frame",json={**job,"_hdri":{"path":"/not/a/renderer/file"}}).status_code==400
assert len(seen)==3

class Fixture(native.Renderer):
    def _frame(self, job, glb, timeout, *, hdri=None):
        self.count = getattr(self,"count",0)+1
        return {"image":"fixture"+str(self.count),"ms":10}
r=Fixture()
try:
    assert not r.frame(job,hdri=hdr).get("again")
    assert r.frame(job,hdri=hdr)["again"]
    different = hdr[:-4]+b"\x11\x22\x33\x81"
    assert not r.frame(job,hdri=different).get("again")
    assert not r.frame(job,hdri=hdr,glb=b"glb").get("again")
    assert r.count==3
finally:
    r.dir.rmdir()

# Simulate worker reply failure and verify the owned .hdr and .glb are cleaned.
r=native.Renderer()
try:
    r.proc=Mock();r.proc.poll.return_value=None;r.proc.stdin=io.StringIO()
    def reject(timeout):
        desc=json.loads(r.proc.stdin.getvalue())["job"]
        sky=Path(desc["_hdri"]["path"]);model=Path(desc["glb"])
        assert sky.parent==model.parent==r.dir
        assert sky.read_bytes()==hdr and model.read_bytes()==b"glb"
        assert desc["_hdri"]["path"]!="/not/a/renderer/file"
        return {"ok":False,"error":"test rejection"}
    r._answer=reject
    try:
        r._frame({**job,"_hdri":{"path":"/not/a/renderer/file"}},b"glb",hdri=hdr)
    except native.NativeError:
        pass
    else:
        raise AssertionError("worker failure swallowed")
    assert not list(r.dir.iterdir())
finally:
    r.dir.rmdir()
print("HDR input: formats, dimensions, missing/invalid payloads, JSON/multipart bytes, cache identity and owned temp cleanup passed")
