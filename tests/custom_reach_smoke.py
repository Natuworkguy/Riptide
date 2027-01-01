"""Real editor IK controls, MCP, GLB animation and guide sandbox."""
import asyncio
import json
import os
import struct
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from playwright.sync_api import sync_playwright

from custom_armature_smoke import STATE, strip

URL = os.getenv('RIPTIDE_URL', 'http://127.0.0.1:5173')


async def mcp_reach(window):
    root = Path(__file__).resolve().parent.parent
    async with stdio_client(StdioServerParameters(command=sys.executable, args=[str(root / 'mcp_server.py')],
                                                  env=dict(os.environ), cwd=str(root))) as (rd, wr):
        async with ClientSession(rd, wr) as client:
            await client.initialize()
            assert not (await client.call_tool('use_window', {'window': window})).is_error
            r = await client.call_tool('armature', {'limit': 2})
            before = r.structured_content or json.loads(r.content[0].text)
            assert before['bound'] and len(before['joints']) == 3
            args = dict(action='reach', joint='j3', revision=before['revision'], target=[-.2, .2, .08],
                        pole=[0, .15, .5], time=2)
            assert (await client.call_tool('armature', {**args, 'revision': 'stale'})).is_error
            assert (await client.call_tool('armature', {**args, 'joint': 'j2'})).is_error
            r = await client.call_tool('armature', args)
            assert not r.is_error, r
            out = r.structured_content or json.loads(r.content[0].text)
            assert out['reach']['reachable'] and out['reach']['error_m'] <= 1e-5, out
            assert out['revision'] != before['revision'] and 2 in out['pose_keys'], out
            return out


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM') or None,
                                    args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader',
                                          '--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        page = browser.new_page(viewport={'width': 1000, 'height': 700}, accept_downloads=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        window = 'reach-test-' + str(uuid4())
        page.goto(f'{URL}/?window={window}&name=IK%20test', wait_until='domcontentloaded', timeout=90000)
        page.wait_for_function("typeof Armature!=='undefined'&&typeof Guides!=='undefined'&&!document.body.classList.contains('booting')", timeout=90000)
        page.evaluate("""m=>{resizeComp(320,180);setMode('model');const P=Modeler.add('box',{name:'Reach only'});
            Mesh.makeEditable(P);P.mesh=UVLayout.unwrap(m);P.scale=1;P.at=[0,.02,0];P.smooth=true;Mesh.changed(P);
            SceneEd.select(P.id);Modeler.look('front');
            Armature.modify(P,'create');Armature.modify(P,'add_joint',{parent:'j1',name:'Elbow',at:[0,.2,0]});
            Armature.modify(P,'add_joint',{parent:'j2',name:'Tip',at:[0,.2,0]});Armature.modify(P,'bind');
        }""", strip())
        page.locator('.sced [data-rig=toggle]').evaluate('(b)=>b.click()')
        page.locator('[data-rig-select]').select_option('j3')
        for axis, value in enumerate(['.25','.18','0']):
            page.locator(f'[data-rig-field=target{axis}]').fill(value)
        page.locator('[data-rig-field=usepole]').check()
        for axis, value in enumerate(['0','.15','.5']):
            page.locator(f'[data-rig-field=pole{axis}]').fill(value)
        before = page.evaluate('structuredClone(SceneEd.selected.armature)')
        page.locator('.sced [data-rig=key_reach]').evaluate('(b)=>b.click()')
        page.wait_for_function('SceneEd.selected.poseKeys?.length === 1', timeout=30000)
        point = page.evaluate("""()=>{const P=SceneEd.selected,T=RiptideThree,g=Armature.skin(P,Mesh.geometry(P.mesh),new T.MeshStandardMaterial(),0);
            g.updateMatrixWorld(true);return g.skeleton.bones[2].getWorldPosition(new T.Vector3()).divideScalar(World.M).toArray()}""")
        assert max(abs(a-b) for a,b in zip(point,[.25,.18,0]))<1e-5, point
        assert page.evaluate('SceneEd.selected.armature') == before
        print('Actual inspector target and bend-guide key produced precise deforming pose',point,flush=True)
        with ThreadPoolExecutor(1) as pool:
            result = pool.submit(lambda: asyncio.run(mcp_reach(window))).result(timeout=150)
        print('Actual MCP reached second target, rejected stale and invalid chain',result['reach'],flush=True)
        assert page.evaluate('SceneEd.selected.poseKeys.length') == 2
        with page.expect_download(timeout=90000) as dl:
            page.evaluate("Modeler.save('glb')")
        data = dl.value.path().read_bytes()
        magic, version, total = struct.unpack_from('<4sII', data)
        assert magic == b'glTF' and version == 2 and total == len(data)
        size, kind = struct.unpack_from('<I4s', data, 12)
        assert kind == b'JSON'
        gltf = json.loads(data[20:20+size])
        assert len(gltf['skins'][0]['joints']) == 3 and gltf.get('animations')
        print('GLB has three skinned joints and actual quaternion animation',flush=True)
        original = page.evaluate(STATE)
        page.evaluate("Guides.open('guide:model-reach')")
        page.locator('[data-demo=model-reach]').evaluate('(b)=>b.click()')
        page.wait_for_function("Guides.inDemo&&document.querySelector('.gdemobar [data-d=back]:not([disabled])')",timeout=120000)
        assert page.evaluate("S.layers.find(x=>x.type==='world').p.objects[0].poseKeys.length") == 4
        page.locator('[data-d=back]').evaluate('(b)=>b.click()')
        page.wait_for_function('!Guides.inDemo&&S.mode==="model"',timeout=120000)
        after = page.evaluate(STATE)
        assert after == original, [k for k in original if original[k] != after[k]]
        assert not errors, errors
        print('Guide sandbox restored exact original project/history/selection',flush=True)
        browser.close()


if __name__ == '__main__':
    main()
