"""Actual editor pointer, weight controls, pose gizmo, MCP, GLB/.rip and Guide sandbox on disposable project."""
import os, asyncio, base64, json, struct, sys
from pathlib import Path
from uuid import uuid4
from concurrent.futures import ThreadPoolExecutor
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from playwright.sync_api import sync_playwright
URL=os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')
STATE="() => ({project:JSON.stringify(S),hist:JSON.stringify(hist),hi,time,dirty,sel,multi:[...multi],selKey,selKeys,selClip,tab,mode:S.mode||'video'})"

def strip():
    v=[];f=[[0,1,2,3]]
    for y in (0,.2,.4):
        for x,z in ((-.065,-.035),(.065,-.035),(.065,.035),(-.065,.035)):v.extend([x,y,z])
    for k in range(2):
        for j in range(4):
            a=k*4+j;b=k*4+(j+1)%4;f.append([a,a+4,b+4,b])
    f.append([8,11,10,9]);return {'v':v,'f':f}

async def mcp_test(window):
    root=Path(__file__).resolve().parent.parent
    async with stdio_client(StdioServerParameters(command=sys.executable,args=[str(root/'mcp_server.py')],env=dict(os.environ),cwd=str(root))) as (rd,wr):
        async with ClientSession(rd,wr) as c:
            await c.initialize();r=await c.call_tool('use_window',{'window':window},read_timeout_seconds=30);assert not r.is_error,r
            r=await c.call_tool('armature',{'limit':2},read_timeout_seconds=30);assert not r.is_error,r;b=r.structured_content or json.loads(r.content[0].text)
            assert b['bound'] and len(b['joints'])==2 and b['next_offset']==2,b
            for a in ({'action':'set_weight','revision':'old','joint':'j2','vertices':[8],'weight':1},{'action':'set_weight','revision':b['revision'],'joint':'j2','vertices':[1000],'weight':1},{'action':'unbind','revision':b['revision']}):
                r=await c.call_tool('armature',a,read_timeout_seconds=30);assert r.is_error,r
            r=await c.call_tool('armature',{'action':'set_weight','revision':b['revision'],'joint':'j2','vertices':[8,9,10,11],'weight':.9},read_timeout_seconds=30);assert not r.is_error,r
            a=r.structured_content or json.loads(r.content[0].text);assert a['revision']!=b['revision'];return a

def main():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM') or None,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        page=browser.new_page(viewport={'width':1000,'height':700},accept_downloads=True);errors=[];page.on('pageerror',lambda e:(errors.append(str(e)),print('Browser error',e,flush=True)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')");window='rig-test-'+str(uuid4());page.goto(f'{URL}/?window={window}&name=Rig%20test',wait_until='domcontentloaded',timeout=90000)
        page.wait_for_function("typeof Armature!=='undefined'&&typeof Guides!=='undefined'&&!document.body.classList.contains('booting')",timeout=90000)
        page.evaluate("""m=>{resizeComp(320,180);setMode('model');const P=Modeler.add('box',{name:'Rig practice only'});Mesh.makeEditable(P);P.mesh=UVLayout.unwrap(m);P.scale=1;P.at=[0,.02,0];P.smooth=true;Mesh.changed(P);SceneEd.select(P.id);Modeler.look('front');}""",strip());print('Prepared mesh with valid UVs',flush=True)
        click=lambda a:page.locator(f'.sced [data-rig={a}]').evaluate('(b)=>b.click()')
        click('toggle');click('create');page.wait_for_function('SceneEd.selected.armature?.joints.length===1',timeout=30000);print('Root',page.evaluate('SceneEd.selected.armature'),flush=True);click('add_joint');print('After add',page.evaluate('({r:SceneEd.selected.armature,status:document.querySelector("#status")?.textContent})'),flush=True);page.wait_for_function('SceneEd.selected.armature?.joints.length===2',timeout=30000)
        for k,v in [('name','Bend'),('at0','0'),('at1','.2'),('at2','0')]:page.locator(f'[data-rig-field={k}]').fill(v)
        click('apply_joint');page.wait_for_function('SceneEd.selected.armature.joints[1]?.name==="Bend"',timeout=30000)
        print('Named parent/rest joint created via controls',flush=True)
        click('bind');page.wait_for_function("SceneEd.selected.armature.weights && SceneEd.api.findNode(SceneEd.selected.id)?.children.some(x=>x.isSkinnedMesh)",timeout=90000)
        page.wait_for_function("document.querySelector('.sced [data-pose=bones]')",timeout=90000)
        # The actual joint-dot click on a newly bound rig, before entering the rest cage.
        page.locator('.sced [data-pose=bones]').evaluate('(b)=>b.click()');page.wait_for_function('Pose.state.on&&!SceneEd.api.gizmo.object',timeout=30000)
        joint=page.evaluate("""()=>{const a=SceneEd.api,r=a.canvas.getBoundingClientRect(),T=RiptideThree;let b;a.findNode(SceneEd.selected.id).traverse(n=>{if(n.isBone&&n.name==='Bend')b=n;});const v=b.getWorldPosition(new T.Vector3()).project(a.cam);return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height};}""")
        page.mouse.click(joint['x'],joint['y']);page.wait_for_function("Pose.state.bone==='Bend'",timeout=30000);print('Actual viewport bend-joint pick passed',flush=True)
        page.locator('.sced [data-pose=bones]').evaluate('(b)=>b.click()')
        uv=page.evaluate('JSON.stringify(SceneEd.selected.mesh.uv)')
        click('select_points');page.wait_for_function("Mesh.state.mode==='vertex'&&Mesh.state.editing&&SceneEd.api.findNode(SceneEd.selected.id)?.children.some(n=>n.isMesh&&!n.isSkinnedMesh)",timeout=90000)
        # Click a real projected point, not the programmatic selection route.
        pick=page.evaluate("""()=>{const P=SceneEd.selected,a=SceneEd.api,r=a.canvas.getBoundingClientRect(),T=RiptideThree;let mesh; a.findNode(P.id).traverse(n=>{if(n.isMesh&&n.userData.partId===P.id&&!n.isSkinnedMesh)mesh=n});if(!mesh)return null;const i=10,v=new T.Vector3(...P.mesh.v.slice(i*3,i*3+3)).applyMatrix4(mesh.matrixWorld).project(a.cam);return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height};}""");assert pick
        page.mouse.click(pick['x'],pick['y']);page.wait_for_function('Mesh.state.sel.size>0',timeout=30000)
        picked=page.evaluate('[...Mesh.state.sel]');assert picked
        page.locator('[data-rig-select]').select_option('j2');page.locator('[data-rig-field=weight]').fill('1');click('set_weight')
        for i in picked:assert page.evaluate('i=>SceneEd.selected.armature.weights[i].some(([j,w])=>j==="j2"&&w===1)',i)
        assert page.evaluate('JSON.stringify(SceneEd.selected.mesh.uv)')==uv
        print('Actual point pointer and normalized assigned weight passed',picked,flush=True)
        # Explicit topology lock while rig exists.
        page.locator('.sced [data-mesh=face]').evaluate('(b)=>b.click()');before=page.evaluate('JSON.stringify(SceneEd.selected.mesh)');page.locator('.sced [data-mesh=extrude]').evaluate('(b)=>b.click()');assert page.evaluate('JSON.stringify(SceneEd.selected.mesh)')==before
        page.locator('.sced [data-mesh=done]').evaluate('(b)=>b.click()');page.wait_for_function('!Mesh.state.editing',timeout=90000);page.wait_for_function("SceneEd.api.findNode(SceneEd.selected.id)?.children.some(x=>x.isSkinnedMesh)",timeout=90000)
        page.evaluate('SceneEd.refreshUI()')
        page.locator('.sced [data-pose=bones]').evaluate('(b)=>b.click()');page.wait_for_function('Pose.state.on&&!SceneEd.api.gizmo.object',timeout=30000);page.evaluate('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))')
        # After rest editing, selecting a named joint from the real dropdown is
        # deterministic even if rendering is rebuilding a bone under the cursor.
        page.locator('[data-posebone]').select_option('Bend');page.wait_for_function("Pose.state.bone==='Bend'",timeout=30000)
        # Actual gizmo events on the selected bone, same registered handlers as a rotation drag.
        page.wait_for_function("SceneEd.api.gizmo.object?.isBone&&SceneEd.api.gizmo.object.name==='Bend'",timeout=30000)
        page.evaluate("""()=>{const g=SceneEd.api.gizmo,b=g.object;g.dispatchEvent({type:'dragging-changed',value:true});b.rotateZ(Math.PI/3);g.dispatchEvent({type:'objectChange'});g.dispatchEvent({type:'dragging-changed',value:false});}""")
        page.wait_for_function("Math.abs(SceneEd.selected.pose?.Bend?.[2]||0)>=50",timeout=30000)
        print('Actual named joint selection and rotation gizmo passed after rest editing',flush=True)
        with ThreadPoolExecutor(1) as pool:result=pool.submit(lambda:asyncio.run(mcp_test(window))).result(timeout=150)
        assert result['bound'];print('Real MCP rejected stale/invalid/unauthorized destructive edits and accepted exact weights',flush=True)
        page.evaluate("""()=>{const P=SceneEd.selected;Armature.modify(P,'pose',{joint:'j2',turn:[0,0,0],time:0});Armature.modify(P,'pose',{joint:'j2',turn:[0,0,60],time:2});seek(1);Modeler.stage();}""")
        assert page.evaluate("Math.abs(Pose.poseAt(SceneEd.selected,1).Bend[2]-30)<1e-4")
        expected=page.evaluate('structuredClone(SceneEd.selected)')
        with page.expect_download(timeout=90000) as dl:page.evaluate("Modeler.save('glb')")
        data=dl.value.path().read_bytes();magic,version,total=struct.unpack_from('<4sII',data);assert magic==b'glTF' and version==2 and total==len(data);size,kind=struct.unpack_from('<I4s',data,12);assert kind==b'JSON';doc=json.loads(data[20:20+size]);assert doc.get('skins') and len(doc['skins'][0]['joints'])==2 and doc.get('animations'),doc.keys();assert any('JOINTS_0'in pr['attributes'] and 'WEIGHTS_0'in pr['attributes'] and 'TEXCOORD_0'in pr['attributes'] for mesh in doc['meshes'] for pr in mesh['primitives'])
        reopened=page.evaluate("""b64=>new Promise((resolve,reject)=>{const a=Uint8Array.from(atob(b64),x=>x.charCodeAt(0));new RiptideThree.GLTFLoader().parse(a.buffer,'',g=>{let m;g.scene.traverse(x=>{if(x.isSkinnedMesh)m=x;});resolve({bones:m?.skeleton?.bones.map(b=>b.name),weights:m?.geometry.attributes.skinWeight.count,uv:m?.geometry.attributes.uv.count,clips:g.animations.length});},reject)})""",base64.b64encode(data).decode());assert reopened['bones']==['Root','Bend'] and reopened['weights']==reopened['uv'] and reopened['clips']==1,reopened
        text=page.evaluate('serialize()');page.evaluate("txt=>loadText(txt,'Rig saved.rip')",text);page.wait_for_function('S.mode==="model" && SceneEd.open_',timeout=90000);r=page.evaluate("S.model.p.objects.find(x=>x.name==='Rig practice only')");assert r['armature']==expected['armature'] and r['mesh']==expected['mesh'] and r['poseKeys']==expected['poseKeys']
        print('GLB skeleton, weights, UVs and animation reopened; .rip retained exact rig and keys',flush=True)
        before=page.evaluate(STATE);page.evaluate("Guides.open('guide:model-armature')");page.locator('[data-demo=model-armature]').evaluate('(b)=>b.click()');page.wait_for_function("Guides.inDemo&&document.querySelector('.gdemobar [data-d=back]:not([disabled])')",timeout=120000)
        demo=page.evaluate("S.layers.find(x=>x.type==='world').p.objects.map(P=>({bound:!!P.armature.weights,keys:P.poseKeys?.length||0}))");assert demo==[{'bound':True,'keys':0},{'bound':True,'keys':4}],demo
        page.locator('[data-d=back]').evaluate('(b)=>b.click()');page.wait_for_function('!Guides.inDemo&&S.mode==="model"',timeout=120000);after=page.evaluate(STATE);assert after==before,[k for k in before if before[k]!=after[k]];print('Animated guide demo restores exact original project',flush=True)
        page.evaluate("Guides.coach.start('model-armature')")
        for i in range(8):
            page.wait_for_function('n=>Guides.coach.where?.i===n',arg=i,timeout=40000);page.locator('.gcacts [data-c=do]').evaluate('(b)=>b.click()')
        page.wait_for_function('Guides.coach.where?.i===8',timeout=40000);assert not errors,errors
        browser.close();print('PASS full real custom rig/weight/pose/round-trip/coach test',flush=True)
if __name__=='__main__':main()
