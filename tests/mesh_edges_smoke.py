"""Real browser edge editing, revision checked MCP, coach and sandbox restoration.
Run server.py on a disposable local port; set RIPTIDE_URL and RIPTIDE_CHROMIUM.
"""
import os
import asyncio
import json
import sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from uuid import uuid4
from playwright.sync_api import sync_playwright

URL = os.environ.get('RIPTIDE_URL', 'http://127.0.0.1:5173')
STATE = """() => ({project: JSON.stringify(S), hist: JSON.stringify(hist), hi, time, dirty,
    sel, multi: [...multi], selKey, selKeys, selClip, tab, mode: S.mode || 'video'})"""


async def actual_mcp(window):
    root = Path(__file__).resolve().parent.parent
    params = StdioServerParameters(command=sys.executable, args=[str(root / 'mcp_server.py')], env=dict(os.environ), cwd=str(root))
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as client:
            await client.initialize()
            selected = await client.call_tool('use_window', {'window': window}, read_timeout_seconds=25)
            assert not selected.is_error, selected
            r = await client.call_tool('mesh_topology', {'action': 'inspect', 'limit': 2}, read_timeout_seconds=25)
            assert not r.is_error, r
            found = r.structured_content or json.loads(r.content[0].text)
            assert found['vertices'] == 12 and len(found['edges']) == 2 and found['next_offset'] == 2, found
            stale = await client.call_tool('mesh_topology', {'action': 'split', 'revision': 'stale', 'edges': [found['edges'][0]['id']]}, read_timeout_seconds=25)
            assert stale.is_error, stale
            return found


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM') or None, args=[
            '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
        page = browser.new_page(viewport={'width': 1000, 'height': 700})
        errors = []
        page.on('pageerror', lambda e: (errors.append(str(e)), print('Browser error:', e, flush=True)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        page.goto(f'{URL}/?window=mesh-test-{uuid4()}&name=Mesh%20test', wait_until='domcontentloaded', timeout=90000)
        print('DOM loaded', flush=True)
        page.wait_for_function("typeof Guides !== 'undefined' && typeof LIVE !== 'undefined' && !document.body.classList.contains('booting')", timeout=90000)
        print('Editor ready', flush=True)
        page.evaluate("""() => {
          resizeComp(320,180); setMode('model'); Modeler.add('box',{name:'Practice only',size:[.3,.2,.25]}); Modeler.look('front');
        }""")
        print('Model mode ready', flush=True)
        page.locator('.sced .mbar [data-m=edit]').evaluate('(b)=>b.click()')
        page.wait_for_function('Mesh.state.editing && SceneEd.api.findNode(Mesh.state.editing)', timeout=90000)
        page.locator('.sced .insp [data-mesh=edge]').evaluate('(b)=>b.click()')
        page.wait_for_function("Mesh.state.mode === 'edge' && SceneEd.api.cam", timeout=90000)
        # Find a real projected visible face boundary and click just inward
        # (the actual viewport pointer path, not Mesh.selectEdges).
        pick = page.evaluate("""() => {
          const T=RiptideThree, P=SceneEd.selected, a=SceneEd.api, r=a.canvas.getBoundingClientRect(); let mesh;
          a.findNode(P.id).traverse(n=>{if(!mesh&&n.isMesh&&n.userData.partId===P.id)mesh=n;});
          if(!mesh) return null;
          const proj=i=>new T.Vector3(...P.mesh.v.slice(i*3,i*3+3)).applyMatrix4(mesh.matrixWorld).project(a.cam);
          for(let fi=0;fi<P.mesh.f.length;fi++) {const f=P.mesh.f[fi], pts=f.map(proj), cx=pts.reduce((z,p)=>z+p.x,0)/pts.length, cy=pts.reduce((z,p)=>z+p.y,0)/pts.length;
            for(let j=0;j<f.length;j++){const k=(j+1)%f.length, A=pts[j], B=pts[k], x=(A.x+B.x)/2, y=(A.y+B.y)/2;
              const dx=(cx-x),dy=(cy-y), len=Math.hypot(dx*r.width/2,dy*r.height/2); if(len<8) continue;
              const ndc=new T.Vector2(x+dx*4/len,y+dy*4/len), ray=new T.Raycaster(); ray.setFromCamera(ndc,a.cam);
              const hit=ray.intersectObject(mesh,false)[0]; if(!hit||mesh.geometry.userData.tri[hit.faceIndex]!==fi)continue;
              const x0=r.left+(ndc.x+1)/2*r.width,y0=r.top+(1-ndc.y)/2*r.height;
              if(x0>r.left+12&&x0<r.right-12&&y0>r.top+12&&y0<r.bottom-12)return {x:x0,y:y0,id:[f[j],f[k]].sort((a,b)=>a-b).join(',')};
            }} return null;
        }""")
        assert pick, 'Could not find a visible perimeter'
        print('Projected edge', pick, flush=True)
        page.mouse.click(pick['x'], pick['y'])
        page.wait_for_function('id=>Mesh.state.sel.has(id)', arg=pick['id'], timeout=12000)
        assert page.evaluate('Mesh.state.sel.size') == 1
        print('Edge picked', flush=True)
        # Feed the actual gizmo drag path a world-local movement; it invokes
        # the same registered drag/objectChange events as a physical pointer.
        before = page.evaluate('SceneEd.selected.mesh.v.slice()')
        outcome = page.evaluate("""() => {const a=SceneEd.api,g=a.gizmo,p=g.object;
          if(!p)throw Error('Edge gizmo not attached');
          g.dispatchEvent({type:'dragging-changed',value:true});p.position.y+=.04;p.updateMatrix();g.dispatchEvent({type:'objectChange'});g.dispatchEvent({type:'dragging-changed',value:false});
          const m=SceneEd.selected.mesh;return {v:m.v.slice(),picked:Mesh.edgePoints(m,Mesh.state.sel)};
        }""")
        for i in range(len(before)//3):
            delta = outcome['v'][3*i+1] - before[3*i+1]
            assert abs(delta - (.04 if i in outcome['picked'] else 0)) < 1e-5
        page.locator('.sced .insp [data-mesh=ring-edge]').evaluate('(b)=>b.click()')
        assert page.evaluate('Mesh.state.sel.size') == 4
        page.locator('.sced .insp [data-mesh=split-edge]').evaluate('(b)=>b.click()')
        result = page.evaluate("LIVE.ops.mesh_topology({action:'inspect'})")
        assert result['vertices'] == 12 and result['boundary_edges'] == 0 and result['non_manifold_edges'] == 0, result
        assert result['selected_count'] == 8
        rev = result['revision']; edge = result['edges'][0]['id']
        stale = page.evaluate("""id=>{try{LIVE.ops.mesh_topology({action:'split',revision:'stale',edges:[id]});return false;}catch(e){return /inspect/.test(e.message)}}""", edge)
        assert stale and page.evaluate("LIVE.ops.mesh_topology({action:'inspect'}).vertices") == 12
        page.evaluate("""a=>LIVE.ops.mesh_topology({action:'move',revision:a[0],edges:[a[1]],by:[.01,0,0]})""", [rev, edge])
        assert page.evaluate("LIVE.ops.mesh_topology({action:'inspect'}).revision") != rev
        page.locator('.sced .insp [data-mesh=done]').evaluate('(b)=>b.click()')
        assert page.evaluate('!Mesh.state.editing')
        # A real model-mode guide demo must preserve the original project.
        window = page.evaluate("new URLSearchParams(location.search).get('window')")
        with ThreadPoolExecutor(1) as pool:
            actual = pool.submit(lambda: asyncio.run(actual_mcp(window))).result(timeout=75)
        print('Edge and real MCP edits passed', actual['edge_count'], flush=True)
        before_demo = page.evaluate(STATE)
        page.evaluate("Guides.open('guide:model-edges')")
        print('Guide opened', flush=True)
        page.locator('[data-demo=model-edges]').evaluate('(b)=>b.click()')
        print('Demo button clicked', flush=True)
        page.wait_for_function("Guides.inDemo && document.querySelector('.gdemobar [data-d=back]:not([disabled])')", timeout=90000)
        print('Demo rendered', flush=True)
        summary = page.evaluate("""() => { const L=S.layers.find(x=>x.type==='world');return L.p.objects.filter(p=>p.type==='mesh').map(p=>({name:p.name,points:p.mesh.v.length/3,faces:p.mesh.f.length})); }""")
        assert [x['points'] for x in summary] == [8,12], summary
        page.locator('[data-d=back]').evaluate('(b)=>b.click()')
        page.wait_for_function('!Guides.inDemo && S.mode === "model"', timeout=90000)
        after_demo = page.evaluate(STATE)
        differences = [k for k in before_demo if before_demo[k] != after_demo[k]]
        assert not differences, f'Demo changed original model state: {differences}'
        # Guide coach starts from an original practice shape and can do actual steps.
        print('Demo restoration passed', flush=True)
        page.evaluate("Guides.coach.start('model-edges')")
        for i in range(1,8):
            page.wait_for_function('n=>Guides.coach.where?.i===n-1', arg=i, timeout=20000)
            page.locator('.gcacts [data-c=do]').evaluate('(b)=>b.click()')
        page.wait_for_function('Guides.coach.where?.i===7', timeout=20000)
        page.locator('.gcacts [data-c=next]').evaluate('(b)=>b.click()')
        page.wait_for_function('Guides.coach.where?.i===8', timeout=20000)
        page.locator('.gcacts [data-c=do]').evaluate('(b)=>b.click()')
        page.wait_for_function("!Mesh.state.editing", timeout=20000)
        assert not errors, errors
        browser.close()
        print('PASS real visible edge pick, gizmo movement, ring/split, revision-checked MCP, exact model sandbox restoration and guided practice')


if __name__ == '__main__':
    main()
