"""Real browser + live editor smoke test. Start server.py in an isolated checkout."""
import asyncio
import base64
import json
import io
import os
import struct
import wave
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlencode, urlsplit
from uuid import uuid4

import httpx2
from playwright.sync_api import sync_playwright
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

URL = os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5173")


def recording():
    stream = io.BytesIO()
    with wave.open(stream, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(16000)
        out.writeframes(struct.pack("<" + "h" * 32000, *([0] * 32000)))
    return "data:audio/wav;base64," + base64.b64encode(stream.getvalue()).decode()


async def mcp_film_list(window):
    # A local disposable server is not an external proxy destination.
    async with httpx2.AsyncClient(trust_env=urlsplit(URL).hostname not in
                                 {"localhost", "127.0.0.1", "::1"}, timeout=70) as client:
        async with streamable_http_client(URL + "/mcp", http_client=client) as streams:
            # Both 2.x stream records and 1.x tuple clients use the first two
            # streams for MCP request and response traffic.
            read, write = streams[:2]
            async with ClientSession(read, write) as session:
                await session.initialize()
                picked = await session.call_tool("use_window", {"window": window})
                assert not picked.model_dump(by_alias=True).get("isError"), picked
                listed = await session.list_tools()
                assert {"film_build", "film_list", "film_update_cast", "film_update_prop", "film_anime_options"} <= {
                    t.name for t in listed.tools}
                anime = await session.call_tool("film_anime_options", {})
                assert not anime.model_dump(by_alias=True).get("isError"), anime
                options = anime.model_dump(by_alias=True).get("structuredContent") or json.loads(anime.content[0].text)
                assert options["example"]["cast"][0]["kind"] == "toon", options
                assert [n for n, _ in options["exposures"]] == [1, 2, 3], options
                result = await session.call_tool("film_list", {})
                assert not result.model_dump(by_alias=True).get("isError"), result
                return result.model_dump(by_alias=True).get("structuredContent") or json.loads(result.content[0].text)


def main():
    with sync_playwright() as p:
        binary = os.environ.get("RIPTIDE_CHROMIUM")
        browser = p.chromium.launch(**({"executable_path": binary} if binary else {}), args=[
            "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
            "--disable-dev-shm-usage",
        ])
        page = browser.new_page(viewport={"width": 1280, "height": 850})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        window = "test-film-" + uuid4().hex
        page.goto(URL + "/?" + urlencode({"window": window,
                                          "name": "Isolated film workspace"}))
        page.wait_for_function("typeof FilmDesk !== 'undefined' && typeof Guides !== 'undefined' && !document.body.classList.contains('booting')")
        page.evaluate("""src => {
          resizeComp(320,180); S.dur=2;
          LIVE.ops.add_layer({type:'rect',name:'Keep this',props:{fill:'#333333'}});
          S.sounds ||= {}; S.sounds.testNarration={name:'Test recording',dur:2}; SND.testNarration=src;
          refresh();
        }""", recording())
        # The first shot is created using the real Film desk form.
        before = page.evaluate("JSON.stringify({...S.layers[0],out:2})")
        page.locator("#filmDeskBtn").click()
        page.locator('[data-fd="example"]').click()
        page.locator('[data-f="prop"]').check()
        page.locator(".fd-shot").first.locator('[data-s="sound"]').select_option("testNarration")
        page.locator('[data-fd="build"]').evaluate("(b)=>{setTimeout(()=>b.click(),0)}")
        page.wait_for_function("FilmDesk.list().shots.length===3 && !document.querySelector('.fd-modal')", timeout=120000)
        info = page.evaluate("LIVE.ops.film_list({})")
        # Real MCP transport and server route, targeting only this isolated window.
        with ThreadPoolExecutor(max_workers=1) as runner:
            over_mcp = runner.submit(lambda: asyncio.run(mcp_film_list(window))).result(timeout=90)
        assert over_mcp["shots"] == info["shots"] and over_mcp["cast"] == info["cast"], over_mcp
        assert len(info["cast"]) == 1 and len(info["cast"][0]["instances"]) == 3, info
        assert len(info["props"]) == 1 and len(info["props"][0]["instances"]) == 3
        assert info["shots"][0]["start"] == 2
        assert page.evaluate("JSON.stringify(S.layers[0])") == before
        # A real recording is in a separate editable track; later lines are caption-only.
        audio = page.evaluate("S.audioTracks.find(t=>t.narration).clips")
        assert len(audio) == 1 and audio[0]["sound"] == "testNarration"
        assert abs(audio[0]["start"] - 2.15) < .001 and abs(audio[0]["len"] - 2) < .001
        # Confirm local world-clock reset and actual direction plan travel.
        movement = page.evaluate("""() => {
          const shots=FilmDesk.list().shots, L=S.layers.find(l=>l.id===shots[0].layer);
          const P=L.p.objects.find(p=>p.filmCast);
          return [World.worldTime(L,L.in),World.planAt(P,0).at,World.planAt(P,1).at,
            L.p.shots[0].cam,L.p.objects.find(p=>p.type==='camera').lookAt===P.id];
        }""")
        assert movement[0] == 0 and movement[1] != movement[2] and movement[4], movement
        before_motion = page.evaluate("""() => FilmDesk.list().cast[0].instances.map(i=>{
          const L=S.layers.find(l=>l.id===i.layer), P=World.findPart(L.p.objects,i.part).P;
          return JSON.stringify([P.at,P.turn,P.plan,L.p.shots]);})""")
        identity = info["cast"][0]["identity"]
        update = page.evaluate("(identity)=>LIVE.ops.film_update_cast({identity,body:'man',height:1.8})", identity)
        assert len(update["instances"]) == 3
        assert page.evaluate("FilmDesk.list().cast[0].inconsistent||false") is False
        assert page.evaluate("FilmDesk.list().cast[0].body") == "man"
        after_motion = page.evaluate("""() => FilmDesk.list().cast[0].instances.map(i=>{
          const L=S.layers.find(l=>l.id===i.layer), P=World.findPart(L.p.objects,i.part).P;
          return JSON.stringify([P.at,P.turn,P.plan,L.p.shots]);})""")
        assert before_motion == after_motion
        # Undo restores all linked appearances in one step.
        page.evaluate("undoRedo(-1)")
        assert page.evaluate("FilmDesk.list().cast[0].body") == "woman"
        page.evaluate("undoRedo(1)")
        assert page.evaluate("FilmDesk.list().cast[0].body") == "man"
        prop = info["props"][0]["identity"]
        page.evaluate("(identity)=>LIVE.ops.film_update_prop({identity,color:'#225588'})", prop)
        assert page.evaluate("FilmDesk.list().props[0].color") == "#225588"
        # Failure leaves the document and history alone.
        before_bad = page.evaluate("JSON.stringify([S,hist,hi])")
        bad = page.evaluate("""async () => {try {
          await LIVE.ops.film_build({script:{...FilmDesk.EXAMPLE,shots:[{actor:'unknown'}]}});
          return false;
        }catch(e){return e.message.includes('Unknown cast member')}}""")
        assert bad and page.evaluate("JSON.stringify([S,hist,hi])") == before_bad
        # Show a real rendered frame from the second shot, and test the project
        # serializer/reloader (only this disposable window, never a user file).
        s = info["shots"][1]
        page.evaluate("(x)=>{seek(x.start+.25);render()}", s)
        page.wait_for_timeout(1000)
        if os.environ.get("RIPTIDE_FILM_SCREENSHOT"):
            page.screenshot(path=os.environ["RIPTIDE_FILM_SCREENSHOT"])
        restored = page.evaluate("""async () => {
          const text=await serialize(); loadText(text,'Guide-test.rip'); return LIVE.ops.film_list({});
        }""")
        assert restored["cast"][0]["identity"] == identity and restored["cast"][0]["body"] == "man"
        assert restored["props"][0]["color"] == "#225588"
        assert len(restored["shots"]) == 3
        # Guide content preserved and its new path points to the new tutorial.
        assert page.evaluate("GUIDEBOOK.GUIDES.some(g=>g.id==='directions') && GUIDEBOOK.GUIDES.some(g=>g.id==='film-desk' && typeof g.demo==='function')")
        assert not errors, errors
        browser.close()
    print("Film desk passed: actual editor, cast continuity, narration clip, scene animation, undo, validation and round-trip.")


if __name__ == "__main__":
    main()
