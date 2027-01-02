"""Exercise actual named morph weight authoring, source clip ownership,
undo, project save/reopen, no-clip interpolation and native frozen geometry."""
import base64,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from uuid import uuid4
fixture=Path(os.getenv('RIPTIDE_IMPORT_FACE_FIXTURES','/tmp/riptide-import-face-fixtures'))/'arkit.glb'
out=Path(os.getenv('RIPTIDE_EXPRESSION_OUT','/tmp/riptide-expression-output'));out.mkdir(parents=True,exist_ok=True)
src='data:model/gltf-binary;base64,'+base64.b64encode(fixture.read_bytes()).decode()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM','/tmp/chromium'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1200,'height':800});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5260')+'/?window=expression-'+uuid4().hex)
    page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""src=>{
      resizeComp(320,240);S.layers=[];S.dur=3;time=0;
      S.assets.actor={kind:'model',format:'glb',name:'Artist shape fixture',src};
      const L=addWorld('studio');Object.assign(L.p,{sky:'studio',ground:'none',style:'toon',ink:65,bloom:0,grain:0,fringe:0,filmResponse:'agx',sunPower:100,
      objects:[{type:'model',id:'actor',asset:'actor',at:[0,0,0]},
      {type:'camera',id:'cam',at:[0,.235,1.5],rot:[0,0,0],lens:55,focus:1.5,dof:0}],shots:[{t:0,cam:'cam'}]});World.version++;refresh();
    }""",src)
    page.wait_for_function("World.modelInfo('actor')?.loaded",timeout=90000)
    page.evaluate("""()=>{const P=S.layers[0].p.objects[0];P.clip=World.clipsOf('actor').find(n=>n.includes('Base'));P.clipOnce=true;resetHistory();SceneEd.open(S.layers[0]);SceneEd.select('actor');SceneEd.refreshUI();}""")
    page.wait_for_function("SceneEd.wrap?.querySelector('[data-poseshape]')",timeout=30000)
    # Exact name with quotes and angle brackets cannot be interpreted as HTML.
    fancy='Smile "soft" <take>'
    shapes=page.evaluate("World.modelInfo('actor').shapes")
    assert fancy in shapes and 'customAccent' in shapes and 'Brow up' in shapes
    pick=page.locator('.sced [data-poseshape]')
    pick.select_option(fancy)
    weight=page.locator('.sced [data-shapeweight]')
    weight.fill('80');weight.press('Tab')
    assert page.evaluate("S.layers[0].p.objects[0].pose['@shape:Smile \"soft\" <take>']")==[.8,1,0]
    # Ordinary history changes the actual project, not a side cache.
    page.evaluate("undoRedo(-1)")
    assert not page.evaluate("S.layers[0].p.objects[0].pose?.['@shape:Smile \"soft\" <take>']")
    page.evaluate("undoRedo(1)")
    assert page.evaluate("S.layers[0].p.objects[0].pose['@shape:Smile \"soft\" <take>']")==[.8,1,0]
    page.evaluate("()=>{SceneEd.close(true);SceneEd.open(S.layers[0]);SceneEd.select('actor');SceneEd.refreshUI();}")
    pick.select_option('customAccent')
    weight.fill('90');weight.press('Tab')
    page.locator('.sced [data-pose=key]').click()
    # At 1 s release the custom shape, not the other explicit smile.
    page.evaluate("()=>{time=1;SceneEd.redraw();SceneEd.refreshUI();}")
    page.locator('.sced [data-pose=shape-release]').click()
    keys=page.evaluate("S.layers[0].p.objects[0].poseKeys")
    print('Ordinary pose keys',keys,flush=True)
    assert len(keys)==2 and keys[0]['t']==0 and abs(keys[1]['t']-1)<.01
    assert keys[0]['pose']['@shape:customAccent']==[.9,1,0]
    assert '@shape:customAccent' not in keys[1]['pose']
    assert keys[1]['pose']['@shape:'+fancy]==[.8,1,0]
    page.screenshot(path=str(out/'actual-inspector.png'))
    r=page.evaluate("""()=>{
      const P=S.layers[0].p.objects[0],read=g=>{const a=[];g.traverse(n=>{if(n.morphTargetDictionary)a.push(Object.fromEntries(Object.entries(n.morphTargetDictionary).map(([k,i])=>[k,n.morphTargetInfluences[i]])));});return a;},
        source=read(World.modelGroup('actor')),results=[];
      for(const t of [0,.25,.5,.75,1,.5]){
        const base=read(World.custom.model({...P,pose:{},poseKeys:[]},t)),actual=read(World.custom.model(P,t)),pose=Pose.poseAt(P,t);
        results.push({t,base,actual,pose});
      }
      const noClip={...P,clip:''},noclip=[.5,1,.5].map(t=>read(World.custom.model(noClip,t)));
      const speech={...P,poseKeys:[],say:'Moo wow',sayAt:.15,pose:{}};
      const speechBefore=read(World.custom.model(speech,.42)),speechAfter=read(World.custom.model({...speech,pose:{'@shape:jawOpen':[.1,1,0]}},.42)),
        scalar=Pose.poseAt({poseKeys:[{t:0,pose:{'@shape:customAccent':[.2,1,0]}},{t:1,pose:{'@shape:customAccent':[1.6,1,0]}}]},.5);
      return {results,source,after:read(World.modelGroup('actor')),noclip,speechBefore,speechAfter,scalar};
    }""")
    assert r['source']==r['after']
    assert abs(r['scalar']['@shape:customAccent'][0]-.9)<1e-8 and r['scalar']['@shape:customAccent'][1]==1
    for a,b in zip(r['speechBefore'],r['speechAfter']):
        assert abs(b['jawOpen']-.1)<1e-8 and abs(a['jawOpen']-.1)>.05
        assert all(a[k]==b[k] for k in a if k!='jawOpen')
    assert r['results'][2]==r['results'][-1]
    assert r['noclip'][0]==r['noclip'][2] and r['noclip'][0]!=r['noclip'][1]
    for d in r['results']:
        k=d['pose'].get('@shape:customAccent',[0,0])
        for a,b in zip(d['actual'],d['base']):
            assert abs(a['customAccent']-(b['customAccent']+(k[0]-b['customAccent'])*k[1]))<1e-6
            assert abs(a[fancy]-.8)<1e-6
            assert a['jawOpen']==b['jawOpen']
    assert abs(r['results'][2]['pose']['@shape:customAccent'][1]-.5)<1e-8
    assert abs(r['results'][2]['pose']['@shape:customAccent'][0]-.9)<1e-8
    # Real serialized .rip; load then sample the same imported source and
    # ordinary pose keys. No project-owned source asset is replaced.
    saved=page.evaluate('serialize()');(out/'Expression study.rip').write_text(saved)
    page.evaluate("s=>loadText(s,'Expression study.rip')",saved)
    page.wait_for_function("World.modelInfo('actor')?.loaded && S.layers[0].p.objects[0].poseKeys?.length===2",timeout=90000)
    assert page.evaluate("S.layers[0].p.objects[0].poseKeys")==keys
    result=page.evaluate("""async()=>{
      const L=S.layers[0],P=L.p.objects[0],a=[];
      const originalClip=P.clip;P.clip='';World.version++;
      const n=[];for(const t of [.5,1,.5]){
        const {B}=World.stage(L,state(L,t),t);const m=[];B.props.traverse(x=>{if(x.morphTargetInfluences)m.push(x.morphTargetInfluences.slice());});n.push(m);
      }
      if(JSON.stringify(n[0])!==JSON.stringify(n[2])||JSON.stringify(n[0])===JSON.stringify(n[1]))throw Error('no-clip stage is stale');
      P.clip=originalClip;World.version++;
      for(const t of [0,.5,1,.5]){
        if(a.length===3){P.poseKeys=P.poseKeys.map(k=>{const pose={...k.pose};delete pose['@shape:customAccent'];return {...k,pose};});World.version++;}
        const {B}=World.stage(L,state(L,t),t),m=[];B.props.traverse(n=>{if(n.morphTargetDictionary)m.push(Object.fromEntries(Object.entries(n.morphTargetDictionary).map(([k,i])=>[k,n.morphTargetInfluences[i]])));});
        const c=document.createElement('canvas');c.width=320;c.height=240;renderScene(c.getContext('2d'),t,1);
        const job=await Native.describe(L,{...state(L,t),render:'native'},t,320,240,'final');
        a.push({m,png:c.toDataURL('image/png').split(',')[1],job});
      }return a;
    }""")
    for i,d in enumerate(result):
        path=out/str(i);path.mkdir(exist_ok=True)
        (path/'preview.png').write_bytes(base64.b64decode(d['png']))
        job=d['job'];(path/'scene.glb').write_bytes(base64.b64decode(job.pop('glb')));(path/'job.json').write_text(json.dumps(job))
        assert abs(d['m'][0][fancy]-.8)<1e-6
        assert abs(d['m'][0]['customAccent']-(r['results'][i*2]['actual'][0]['customAccent'] if i<3 else r['results'][2]['base'][0]['customAccent']))<1e-6
    (out/'comparison.json').write_text(json.dumps(r,indent=2))
    print('PASS exact shape names, ordinary Pose editing/undo, clip release, no-clip, save/open and actual WebGL/native exports.',flush=True)
    assert not errors,errors
    browser.close()
