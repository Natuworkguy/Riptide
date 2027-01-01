"""Two real isolated editors and a real MCP stdio session, on a disposable authenticated server."""
import asyncio
import json
import os
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from playwright.sync_api import sync_playwright

URL = os.environ["RIPTIDE_URL"]
TOKEN = os.environ["RIPTIDE_TOKEN"]
ROOT = Path(__file__).resolve().parent.parent


async def actual_mcp(target):
    params = StdioServerParameters(command=sys.executable, args=[str(ROOT / "mcp_server.py")],
                                   env=dict(os.environ), cwd=str(ROOT))
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as client:
            await client.initialize()

            async def call(name, args=None, bad=False):
                r = await client.call_tool(name, args or {}, read_timeout_seconds=25)
                assert bool(r.is_error) == bad, (name, r)
                if bad:
                    return str(r.content)
                return r.structured_content or json.loads(r.content[0].text)

            found = await call("list_windows")
            print("MCP listed windows with shared routing metadata", flush=True)
            assert len(found["windows"]) == 2
            assert all(w["shared"]["room"] == target["room"] for w in found["windows"])
            assert target["grant"] not in json.dumps(found)
            await call("use_window", {"window": target["window"]})
            assert "shared" in (await call("get_project", bad=True)).lower()
            base = dict(target, operation="get_project")
            assert "code" in (await call("shared_project", dict(base, grant="wrong"), bad=True)).lower()
            stale = dict(base, revision=base["revision"] - 1)
            assert "revision" in (await call("shared_project", stale, bad=True)).lower()
            answer = await call("shared_project", base)
            assert "layers" in answer
            result = await call("shared_project", dict(base, operation="add_layer",
                                args={"type": "text", "name": "MCP marker", "props": {"text": "Agent was here"}}))
            assert result["shared"]["revision"] > base["revision"], result
            assert "revision" in (await call("shared_project", dict(base, operation="add_layer",
                               args={"type": "text", "name": "stale marker"}), bad=True)).lower()
            return result


def api(path, data=None, token=TOKEN):
    h = {"Content-Type": "application/json"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(URL + path, None if data is None else json.dumps(data).encode(), headers=h)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def setup(client, name):
    page = client.new_page()
    page.add_init_script(f"sessionStorage.setItem('riptide.open','1');localStorage.setItem('riptide.name',{json.dumps(name)})")
    return page


def ready(page):
    page.wait_for_selector("body.compact-workspace", timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')", timeout=120000, polling=100)


def room_ready(page, version=None):
    page.wait_for_function("Together.room() && Together.room().people.length >= 2", timeout=30000,polling=100)
    if version is not None:
        page.wait_for_function("(v)=>Together.room() && Together.room().version >= v", arg=version, timeout=30000,polling=100)


def run(browser):
    auth = {"username": "test", "password": TOKEN}
    a = setup(browser.new_context(http_credentials=auth, viewport={"width": 1080, "height": 720}), "Alice")
    b = setup(browser.new_context(http_credentials=auth, viewport={"width": 1120, "height": 760}), "Bob")
    a.goto(URL, wait_until="domcontentloaded", timeout=120000)
    ready(a)
    a.evaluate('S.w=320; S.h=180; refresh()')
    errors = []
    a.on("pageerror", lambda e: (print("alice error",str(e),flush=True),errors.append(str(e))))
    a.on("console", lambda m: print("alice:",m.text,flush=True) if m.text.startswith("Room draft") else None)
    b.on("pageerror", lambda e: (print("bob error",str(e),flush=True),errors.append(str(e))))
    b.on("console", lambda m: print("bob:",m.text,flush=True) if m.text.startswith("Room draft") else None)
    # User explicitly shares through the Work together UI.
    a.evaluate("Together.open()")
    a.locator('[data-a=start]').dispatch_event("click")
    a.wait_for_function("Together.room()", polling=100)
    link = a.evaluate("Together.room().link")
    b.goto(link, wait_until="domcontentloaded", timeout=120000)
    ready(b)
    room_ready(a)
    room_ready(b)
    print("Two independent browser clients joined via explicit invite.", flush=True)
    rid = a.evaluate("Together.room().id")
    assert a.evaluate("!Together.agentInfo().enabled")
    # Clicking Text in A makes the actual editable layer arrive in B.
    a.bring_to_front()
    a.locator("#top .tools [data-add=text]").dispatch_event("click")
    a.wait_for_function("Together.room().version > 0", polling=100)
    v = a.evaluate("Together.room().version")
    b.bring_to_front()
    room_ready(b, v)
    assert b.evaluate("S.layers.some(L=>L.type==='text')")
    assert a.evaluate("S.layers.length") == b.evaluate("S.layers.length")
    print("PASS: ordinary text layer replicated.", flush=True)
    # Independent cursor selections, never serialized as project changes.
    a.bring_to_front()
    a.evaluate("sel=S.layers[0].id; cv.dispatchEvent(new PointerEvent('pointermove',{clientX:400,clientY:350,bubbles:true}))")
    b.wait_for_function("Together.room().people.some(p=>p.name==='Alice' && p.cursor && p.sel.length)", timeout=10000,polling=100)
    assert b.evaluate("sel") != a.evaluate("sel")
    # Credential and membership negatives.
    ar = a.evaluate("Together.room()")
    br = b.evaluate("Together.room()")
    code, _ = api(f"/api/room/{rid}/push", {"key": ar["key"], "client": ar["client"], "member": br["member"], "base": v, "change": {}})
    assert code == 404
    code, _ = api(f"/api/room/{rid}/push", {"key": ar["key"], "client": ar["client"], "member": ar["member"], "base": v, "change": {}}, token="")
    assert code == 401
    # Enable MCP via the existing room dialog, get its private one-window code.
    a.bring_to_front()
    a.evaluate("Together.open()")
    a.locator('[data-a=agent]').dispatch_event("click")
    a.wait_for_function("Together.agentInfo().enabled", polling=100)
    code = a.locator('[data-a=copy-agent]').locator("..").locator("input").input_value()
    a.locator('[data-a=close]').dispatch_event("click")
    target = a.evaluate("({...Together.agentInfo(),window:new URLSearchParams(location.search).get('window')})")
    target.pop("enabled")
    target["grant"] = code
    a.wait_for_timeout(3200)  # live registration heartbeat
    with ThreadPoolExecutor(1) as pool:
        result = pool.submit(lambda: asyncio.run(actual_mcp(target))).result(timeout=100)
    room_ready(b, result["shared"]["revision"])
    assert b.evaluate("S.layers.some(L=>L.name==='MCP marker' && L.p.text==='Agent was here')")
    assert not b.evaluate("S.layers.some(L=>L.name==='stale marker')")
    print("Real MCP scoped edit replicated; wrong code, implicit edit and stale revision refused.", flush=True)
    # Revocation; a subsequent browser request cannot reuse the code.
    a.bring_to_front()
    a.evaluate("Together.open()")
    a.locator('[data-a=agent]').dispatch_event("click")
    revoked = dict(target, revision=result["shared"]["revision"])
    code, body = api("/api/live/op", {"window": revoked["window"], "op": "shared_project",
                    "args": {"room": revoked["room"], "page": revoked["page"], "revision": revoked["revision"],
                             "grant": revoked["grant"], "op": "get_project"}})
    assert code in (200, 403) and "code" in str(body)
    a.locator('[data-a=close]').dispatch_event("click")
    if os.environ.get("RIPTIDE_TEST_3D") == "1":
        v=a.evaluate("Together.room().version")
        # Independent 3D camera orbit; world state is synchronized.
        a.evaluate("(()=>{const w=makeLayer('world',NEW_LAYER.world(),'Shared world');applyWorld(w,'studio',false);w.hidden=true;refresh()})()")
        a.wait_for_function("(v)=>Together.room().version > v", arg=v)
        v = a.evaluate("Together.room().version")
        room_ready(b, v)
        print("PASS: world layer replicated; opening independent viewports.", flush=True)
        a.evaluate("SceneEd.open(S.layers.find(L=>L.type==='world'))")
        b.evaluate("SceneEd.open(S.layers.find(L=>L.type==='world'))")
        old = b.evaluate("SceneEd.api.cam.position.toArray()")
        a.evaluate("SceneEd.api.cam.position.x += 50; SceneEd.api.orbit.update()")
        assert a.evaluate("SceneEd.api.cam.position.toArray()") != old
        assert b.evaluate("SceneEd.api.cam.position.toArray()") == old
        a.evaluate("SceneEd.close(true)")
        b.evaluate("SceneEd.close(true)")
        print("Layer state shared; viewport cameras independent.", flush=True)
    assert not errors, errors
    print("PASS: wrong room credentials and unauthenticated server refused; revocation works.", flush=True)


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"])
        try:
            run(browser)
        finally:
            browser.close()
