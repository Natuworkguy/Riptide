"""Real Chromium, MCP, UV visibility and GLB/.rip round-trip against a disposable Riptide server."""
import asyncio
import base64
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

URL = os.getenv('RIPTIDE_URL', 'http://127.0.0.1:5173')
STATE = """() => ({project:JSON.stringify(S),hist:JSON.stringify(hist),hi,time,dirty,sel,multi:[...multi],selKey,selKeys,selClip,tab,mode:S.mode||'video'})"""
CARD = {'v': [-.18,0,0, 0,0,0, .18,0,0, -.18,.18,0, 0,.18,0, .18,.18,0], 'f': [[0,1,4,3],[1,2,5,4]]}

async def mcp_test(window):
    root = Path(__file__).resolve().parent.parent
    params = StdioServerParameters(command=sys.executable, args=[str(root/'mcp_server.py')], env=dict(os.environ), cwd=str(root))
    async with stdio_client(params) as (read, write):
        async with ClientSession(read,write) as client:
            await client.initialize()
            r=await client.call_tool('use_window',{'window':window},read_timeout_seconds=30)
            assert not r.is_error,r
            r=await client.call_tool('uv_layout',{'limit':1},read_timeout_seconds=30)
            assert not r.is_error,r
            before=r.structured_content or json.loads(r.content[0].text)
            assert before['island_count']==2 and before['next_offset']==1 and before['textured'],before
            for args in ({'action':'transform','revision':'old','island':1,'by':[.01,0],'confirm_texture':True},
                         {'action':'transform','revision':before['revision'],'island':1,'by':[.01,0]}):
                r=await client.call_tool('uv_layout',args,read_timeout_seconds=30)
                assert r.is_error,r
            r=await client.call_tool('uv_layout',{'action':'transform','revision':before['revision'],'island':1,'by':[.01,0],'confirm_texture':True},read_timeout_seconds=30)
            assert not r.is_error,r
            after=r.structured_content or json.loads(r.content[0].text)
            assert after['revision']!=before['revision']
            return after


def check_glb(data,expected):
    magic, version, total=struct.unpack_from('<4sII',data)
    assert magic==b'glTF' and version==2 and total==len(data)
    size,kind=struct.unpack_from('<I4s',data,12)
    assert kind==b'JSON'
    scene=json.loads(data[20:20+size]); pos=20+size
    binary=data[pos+8:]
    primitives=[p for mesh in scene['meshes'] for p in mesh['primitives'] if 'TEXCOORD_0' in p['attributes']]
    assert primitives and scene.get('images') and scene.get('textures'),scene.keys()
    a=scene['accessors'][primitives[0]['attributes']['TEXCOORD_0']];v=scene['bufferViews'][a['bufferView']]
    assert a['componentType']==5126 and a['type']=='VEC2'
    at=v.get('byteOffset',0)+a.get('byteOffset',0); stride=v.get('byteStride',8)
    got=[struct.unpack_from('<ff',binary,at+i*stride) for i in range(a['count'])]
    assert len(got)==12,got
    unique={(round(x,5),round(y,5)) for x,y in got}; want={(round(x[i],5),round(x[i+1],5)) for x in expected for i in range(0,len(x),2)}
    # glTF exporters may flip V when translating between texture origins.
    assert unique==want or unique=={(x,round(1-y,5)) for x,y in want},(unique,want)
    return len(got)


def main():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM') or None,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        page=browser.new_page(viewport={'width':1000,'height':700},accept_downloads=True)
        errors=[];page.on('pageerror',lambda e:(errors.append(str(e)),print('Browser error',e,flush=True)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        window='uv-test-'+str(uuid4());page.goto(f'{URL}/?window={window}&name=UV%20test',wait_until='domcontentloaded',timeout=90000)
        page.wait_for_function("typeof UVLayout!=='undefined'&&typeof Guides!=='undefined'&&!document.body.classList.contains('booting')",timeout=90000)
        page.evaluate("""m=>{resizeComp(320,180);setMode('model');const P=Modeler.add('box',{name:'UV practice only'});Mesh.makeEditable(P);P.mesh=m;P.scale=1;P.at=[0,.02,0];P.smooth=false;Mesh.changed(P);SceneEd.select(P.id);Modeler.look('front');Mesh.startEdit(P,'edge');Mesh.selectEdges(P,['1,4']);}""",CARD)
        print('Editable practice mesh ready',flush=True)
        click=lambda a:page.locator(f'.sced .insp [data-uv={a}]').evaluate('(b)=>b.click()')
        click('toggle');click('mark');assert page.evaluate("SceneEd.selected.mesh.uvSeams.includes('1,4')")
        click('unwrap');assert page.evaluate('UVLayout.islands(SceneEd.selected.mesh).items.length')==2
        page.locator('.sced [data-uv-island="1"]').first.evaluate('(p)=>p.dispatchEvent(new MouseEvent("click",{bubbles:true}))')
        assert page.locator('[data-uv-select]').input_value()=='1'
        before=page.evaluate('structuredClone(SceneEd.selected.mesh)')
        for field,value in [('u','.1'),('v','-.05'),('scale','.8'),('angle','90')]:
            page.locator(f'[data-uv-d={field}]').fill(value)
        click('transform');after=page.evaluate('structuredClone(SceneEd.selected.mesh)')
        assert after['uv'][0]==before['uv'][0] and after['uv'][1]!=before['uv'][1] and after['v']==before['v']
        click('pack');assert page.evaluate('UVLayout.feedback(SceneEd.selected.mesh).overlapping_bounds')==0
        page.locator('.sced .insp [data-mesh=face]').evaluate('(b)=>b.click()');before=page.evaluate('JSON.stringify(SceneEd.selected.mesh)')
        page.locator('.sced .insp [data-mesh=extrude]').evaluate('(b)=>b.click()');assert page.evaluate('JSON.stringify(SceneEd.selected.mesh)')==before
        click('checker');page.locator('.modal-wrap [data-ok]').evaluate('(b)=>b.click()')
        page.wait_for_function('SceneEd.selected.tex && imageFor(SceneEd.selected.tex)?.naturalWidth===512',timeout=60000)
        drawn=page.evaluate("""()=>{Modeler.stage();let n=SceneEd.api.findNode(SceneEd.selected.id),mesh; n.traverse(x=>{if(x.isMesh&&x.geometry?.userData?.unwrapped)mesh=x;});return !!mesh?.material?.map&&mesh.geometry.attributes.uv.count===12;}""")
        assert drawn,'Checker is not on the actual drawn mesh'
        print('Seams, island transform/pack, topology protection and checker UI passed',flush=True)
        with ThreadPoolExecutor(1) as t:result=t.submit(lambda:asyncio.run(mcp_test(window))).result(timeout=130)
        assert result['seam_count']==1
        page.locator('.sced .insp [data-mesh=done]').evaluate('(b)=>b.click()')
        expected=page.evaluate('structuredClone(SceneEd.selected.mesh)')
        with page.expect_download(timeout=90000) as dl:page.evaluate("Modeler.save('glb')")
        data=dl.value.path().read_bytes();assert check_glb(data,expected['uv'])==12
        loaded=page.evaluate("""b64=>new Promise((resolve,reject)=>{const a=Uint8Array.from(atob(b64),x=>x.charCodeAt(0));new RiptideThree.GLTFLoader().parse(a.buffer,'',g=>{let m;g.scene.traverse(x=>{if(x.isMesh&&x.material?.map)m=x;});resolve({uv:m?.geometry?.attributes?.uv?.count,map:!!m?.material?.map});},reject)})""",base64.b64encode(data).decode())
        assert loaded=={'uv':12,'map':True},loaded
        text=page.evaluate('serialize()');page.evaluate("txt=>loadText(txt,'UV saved.rip')",text)
        page.wait_for_function('S.mode==="model" && SceneEd.open_',timeout=90000)
        reopened=page.evaluate("S.model.p.objects.find(x=>x.name==='UV practice only').mesh")
        assert reopened==expected and page.evaluate("!!S.assets[S.model.p.objects.find(x=>x.name==='UV practice only').tex]")
        print('Real MCP revision/texture checks, GLB export & Three GLB reopen, .rip reopen passed',flush=True)
        before=page.evaluate(STATE);page.evaluate("Guides.open('guide:model-uv-layout')")
        page.locator('[data-demo=model-uv-layout]').evaluate('(b)=>b.click()')
        page.wait_for_function("Guides.inDemo && document.querySelector('.gdemobar [data-d=back]:not([disabled])')",timeout=120000)
        demo=page.evaluate("S.layers.find(x=>x.type==='world').p.objects.map(P=>({name:P.name,islands:UVLayout.islands(P.mesh).items.length,tex:!!S.assets[P.tex]}))")
        assert [x['islands'] for x in demo]==[1,2] and all(x['tex'] for x in demo),demo
        page.locator('[data-d=back]').evaluate('(b)=>b.click()');page.wait_for_function('!Guides.inDemo&&S.mode==="model"',timeout=120000)
        after=page.evaluate(STATE);assert before==after,[k for k in before if before[k]!=after[k]]
        print('Guide demo and exact project restoration passed',flush=True)
        page.evaluate("Guides.coach.start('model-uv-layout')")
        for i in range(7):
            page.wait_for_function('n=>Guides.coach.where?.i===n',arg=i,timeout=40000)
            page.locator('.gcacts [data-c=do]').evaluate('(b)=>b.click()')
        page.wait_for_function('Guides.coach.where?.i===7',timeout=40000)
        page.locator('.gcacts [data-c=next]').evaluate('(b)=>b.click()');page.wait_for_function('Guides.coach.where?.i===8',timeout=40000)
        page.locator('.gcacts [data-c=do]').evaluate('(b)=>b.click()');page.wait_for_function('!Mesh.state.editing',timeout=40000)
        assert not errors,errors
        browser.close();print('PASS coached UV practice; all browser and round-trip checks passed',flush=True)

if __name__=='__main__':main()
