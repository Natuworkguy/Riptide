"""Real Guide Library chapter navigation, capstone rendering, exact demo restoration, and checked guided exercise."""
import base64, os
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright
URL=os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')
STATE="() => ({project:JSON.stringify(S),hist:JSON.stringify(hist),hi,time,dirty,sel,multi:[...multi],selKey,selKeys,selClip,tab,mode:S.mode||'video'})"

def main():
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM') or None,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        page=b.new_page(viewport={'width':1100,'height':760});errors=[];page.on('pageerror',lambda e:(errors.append(str(e)),print('Browser error',e,flush=True)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')");page.goto(f'{URL}/?window=learn-test-{uuid4()}&name=Learn%20practice',wait_until='domcontentloaded',timeout=90000)
        page.wait_for_function("typeof Guides!=='undefined'&&!document.body.classList.contains('booting')",timeout=90000)
        original=page.evaluate("""()=>{resizeComp(320,180);const a=LIVE.ops.add_layer({type:'rect',name:'Original A',props:{fill:'#336699'}}).id,b=LIVE.ops.add_layer({type:'ellipse',name:'Original B',props:{fill:'#dd9955'}}).id;setSelection([a,b],b);seek(1.25);return [a,b];}""")
        before=page.evaluate(STATE);page.evaluate("Guides.open('paths')");page.locator('[data-p=learn-3d]').evaluate('(b)=>b.click()')
        headings=page.locator('.glib .gbody h3.gh').all_text_contents();assert len(headings)==6 and 'Get comfortable' in headings[0] and 'Finish the shot' in headings[-1],headings
        rows=page.locator('.glib .gbody .gsteps.path [data-g]');assert rows.count()==29;assert rows.last.get_attribute('data-g')=='learn-3d-capstone'
        page.locator('.glib .gbody [data-g="3d-workspace-basics"]').evaluate('(b)=>b.click()');assert page.locator('.glib .gbody h2').inner_text()=='Understand the 3D workspace';assert page.locator('.glib .gbody [data-v="path:learn-3d"]').count()==1
        page.locator('.glib .gsearch input').fill('Learn 3D');assert page.locator('.glib .gbody [data-p=learn-3d]').count()==1;page.locator('.glib .gsearch input').press('Enter');assert page.locator('.glib .gbody h2').inner_text()=='Learn 3D'
        page.locator('.glib .gbody [data-g=learn-3d-capstone]').evaluate('(b)=>b.click()');assert page.locator('.glib .gbody .gsteps li').count()==11;page.locator('[data-demo=learn-3d-capstone]').evaluate('(b)=>b.click()')
        print('29 ordered guides, six visible chapters, breadcrumb, search and 11 capstone steps passed',flush=True)
        page.wait_for_function("Guides.inDemo&&document.querySelector('.gdemobar [data-d=back]:not([disabled])')",timeout=120000)
        demo=page.evaluate("""()=>{const L=S.layers.find(x=>x.type==='world'),P=L.p.objects.find(x=>x.armature),C=L.p.objects.find(x=>x.type==='camera');const T=RiptideThree;function point(t){const st=World.stage(L,state(L,t),t);st.B.scene.updateMatrixWorld(true);let m;st.B.props.traverse(x=>{if(x.isSkinnedMesh&&x.userData.customArmatureMesh)m=x;});if(!m)throw Error('No real skinned object in capstone');m.skeleton.update();const g=m.geometry.attributes.position;let i=0;for(let j=1;j<g.count;j++)if(g.getY(j)>g.getY(i))i=j;return m.applyBoneTransform(i,new T.Vector3().fromBufferAttribute(g,i)).toArray();}const a=point(0),z=point(1.8);const cv=document.createElement('canvas');cv.width=S.w;cv.height=S.h;const c=cv.getContext('2d');if(!World.draw(c,L,state(L,1.8),1.8))throw Error('World render failed');const d=c.getImageData(0,0,cv.width,cv.height).data;let mins=[255,255,255],maxs=[0,0,0],orange=0;for(let i=0;i<d.length;i+=4){for(let j=0;j<3;j++){mins[j]=Math.min(mins[j],d[i+j]);maxs[j]=Math.max(maxs[j],d[i+j]);}if(d[i]>d[i+1]*1.12&&d[i+1]>d[i+2]*1.05)orange++;}return {P:P.name,uv:UVLayout.uvValid(P.mesh),weights:P.armature.weights.length,keyCount:P.poseKeys.length,camera:L.p.shots[0].cam===C.id,lights:L.p.objects.filter(x=>x.type==='softbox').length,moved:Math.hypot(...a.map((x,i)=>x-z[i])),range:maxs.map((v,i)=>v-mins[i]),orange,png:cv.toDataURL('image/png')};}""")
        png=demo.pop('png');assert demo['uv'] and demo['weights']==12 and demo['keyCount']==4 and demo['camera'] and demo['lights']==2 and demo['moved']>.08 and max(demo['range'])>40 and demo['orange']>30,demo
        if os.getenv('RIPTIDE_CAPSTONE_PNG'):Path(os.environ['RIPTIDE_CAPSTONE_PNG']).write_bytes(base64.b64decode(png.split(',')[1]))
        page.locator('[data-d=back]').evaluate('(b)=>b.click()');page.wait_for_function('!Guides.inDemo',timeout=120000);after=page.evaluate(STATE);assert before==after,[k for k in before if before[k]!=after[k]]
        print('Real capstone render, posed skin movement, camera/light setup, exact original restoration:',demo,flush=True)
        orig_layers=page.evaluate('ids=>JSON.stringify(S.layers.filter(L=>ids.includes(L.id)))',original)
        page.evaluate("Guides.coach.start('learn-3d-capstone','learn-3d')")
        for i in range(10):
            page.wait_for_function('n=>Guides.coach.where?.i===n',arg=i,timeout=60000)
            page.locator('.gcacts [data-c=do]').evaluate('(b)=>b.click()');print('Coached step',i+1,flush=True)
        page.wait_for_function('Guides.coach.where?.i===10',timeout=60000)
        assert page.locator('.gcoach .gcrow.ok').count()==7,page.locator('.gcoach .gclive').inner_text()
        assert page.evaluate('ids=>JSON.stringify(S.layers.filter(L=>ids.includes(L.id)))',original)==orig_layers
        state=page.evaluate("""()=>{const L=S.layers.find(x=>x.name==='Learn 3D – practice studio'),P=L.p.objects.find(x=>x.armature);return {newWorld:!!L,uv:UVLayout.uvValid(P.mesh),bound:!!P.armature.weights,keys:P.poseKeys.length,light:L.p.objects.some(x=>x.type==='softbox'),shot:L.p.shots.length,view:SceneEd.api.view};}""")
        assert state=={'newWorld':True,'uv':True,'bound':True,'keys':2,'light':True,'shot':1,'view':'film'},state
        page.locator('.gcacts [data-c=next]').evaluate('(b)=>b.click()');page.wait_for_function("Guides.done.includes('learn-3d-capstone')",timeout=30000)
        assert not errors,errors;b.close();print('PASS 11-step capstone with 7 readiness checks and untouched original layers',state,flush=True)
if __name__=='__main__':main()
