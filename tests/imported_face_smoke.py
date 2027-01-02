"""Real Chromium imported-face test. Generate fixtures first."""
import base64,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from uuid import uuid4
fixtures=Path(os.getenv('RIPTIDE_IMPORT_FACE_FIXTURES','/tmp/riptide-import-face-fixtures'))
out=Path(os.getenv('RIPTIDE_IMPORT_FACE_OUT','/tmp/riptide-import-face-output'));out.mkdir(parents=True,exist_ok=True)
assets={p.stem:'data:model/gltf-binary;base64,'+base64.b64encode(p.read_bytes()).decode() for p in fixtures.glob('*.glb')}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM','/tmp/chromium'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1200,'height':800})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5256')+'/?window=import-face-'+uuid4().hex)
    page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""assets=>{
      resizeComp(320,240);S.layers=[];S.dur=4;time=0;
      for(const [id,src] of Object.entries(assets))S.assets[id]={kind:'model',format:'glb',name:id,src};
      const L=addWorld('studio');Object.assign(L.p,{sky:'studio',ground:'none',style:'toon',ink:65,bloom:0,grain:0,fringe:0,filmResponse:'agx',sunPower:100,
      objects:[{type:'model',id:'arkit',asset:'arkit',at:[-.24,0,0]},{type:'model',id:'vrm',asset:'vrm',at:[.24,0,0]},
      {type:'camera',id:'cam',at:[0,.235,2],rot:[0,0,0],lens:55,focus:2,dof:0}],shots:[{t:0,cam:'cam'}]});World.version++;refresh();
    }""",assets)
    page.wait_for_function("World.modelInfo('arkit')?.loaded && World.modelInfo('vrm')?.loaded",timeout=90000)
    r=page.evaluate("""()=>{
      const capture=g=>{const data=[];g.traverse(n=>{if(n.morphTargetDictionary)data.push({name:n.name,morph:Object.fromEntries(Object.entries(n.morphTargetDictionary).map(([k,i])=>[k,n.morphTargetInfluences[i]])),skin:!!n.isSkinnedMesh});});return data;};
      const result={};for(const id of ['arkit','vrm']){
        const cap=World.modelInfo(id),clips=World.clipsOf(id),clip=clips.find(c=>c.includes('Base'))||clips[0],P={id,asset:id,type:'model',clip,clipOnce:true};
        const source=capture(World.modelGroup(id)),base=capture(World.custom.model(P,.42)),idle=capture(World.custom.model({...P,say:'Moo wow',sayAt:2},.42));
        const active=capture(World.custom.model({...P,say:'Moo wow',sayAt:.15,pose:{'@look':[18,28,0],'@blink':[85,0,0]}},.42));
        const skeleton=g=>{const a=[];g.traverse(n=>{if(n.isBone)a.push([n.name,n.quaternion.toArray()]);});return a;};
        const motion={...P,clip:clips.find(c=>c.includes('Head'))||clip};
        const rest=World.custom.model(motion,.42),speaking=World.custom.model({...motion,say:'Moo wow',sayAt:.15},.42);
        result[id]={cap,clips,base,idle,active,source,after:capture(World.modelGroup(id)),base2:capture(World.custom.model(P,.42)),boneBase:skeleton(rest),boneSpeech:skeleton(speaking)};

      }return result;
    }""")
    (out/'source-comparison.json').write_text(json.dumps(r,indent=2))
    for profile,d in r.items():
        print(profile,d['cap'],d['clips'],flush=True)
        assert d['cap']['face']['speech'] and d['cap']['face']['blink'] and d['cap']['face']['gaze']
        assert d['base']==d['idle']==d['base2'] and d['source']==d['after']
        assert d['boneBase']==d['boneSpeech']
        assert d['source'][0]['morph']['customAccent']!=d['base'][0]['morph']['customAccent']
        assert d['active']!=d['base']
        for a,b in zip(d['active'],d['base']):assert a['morph']['customAccent']==b['morph']['customAccent']
    assert r['arkit']['cap']['bones'] and not r['vrm']['cap']['bones']
    # Dynamic without source clip; stage itself must not retain its previous face.
    result=page.evaluate("""async ()=>{
      const L=S.layers[0];for(const P of L.p.objects.slice(0,2)){P.say='Moo wow';P.sayAt=.15;P.pose={'@look':[14,28,0],'@blink':[70,0,0]};}
      World.version++;let result=[];
      for(const t of [.42,1.8,.42]){
        const {B}=World.stage(L,state(L,t),t),m=[];B.props.traverse(n=>{if(n.morphTargetInfluences)m.push(n.morphTargetInfluences.slice());});
        const c=document.createElement('canvas');c.width=320;c.height=240;renderScene(c.getContext('2d'),t,1);
        const job=t===.42&&result.length===0?await Native.describe(L,{...state(L,t),render:'native'},t,320,240,'final'):null;
        result.push({weights:m,png:c.toDataURL('image/png').split(',')[1],job});
      }return result;
    }""")
    assert result[0]['weights']==result[2]['weights'] and result[0]['weights']!=result[1]['weights']
    for i,d in enumerate(result):
        (out/f'preview-{i}.png').write_bytes(base64.b64decode(d['png']))
        if d['job']:
            job=d['job'];(out/'scene.glb').write_bytes(base64.b64decode(job.pop('glb')));(out/'job.json').write_text(json.dumps(job))
    print('Actual dynamic face no-clip revisit passed',flush=True)
    page.evaluate("()=>{SceneEd.open(S.layers[0]);SceneEd.select('vrm');SceneEd.refreshUI();}")
    page.wait_for_function("SceneEd.wrap?.querySelector('[data-k=say]') && SceneEd.wrap?.querySelector('[data-pose=key]')",timeout=30000)
    assert page.locator('.sced [data-k=say]').count()==1
    assert page.locator('.sced [data-look="0"]').count()==1
    assert page.locator('.sced [data-pose="blink:100"]').count()==1
    assert page.locator('.sced [data-pose=bones]').count()==0
    page.locator('.sced [data-pose="blink:100"]').click()
    assert page.evaluate("SceneEd.selected.pose['@blink'][0]")==100
    page.evaluate("()=>{SceneEd.select('arkit');SceneEd.refreshUI();}")
    assert page.locator('.sced [data-pose=bones]').count()==1
    assert page.locator('.sced [data-k=say]').count()==1
    page.screenshot(path=str(out/'actual-inspector.png'))
    print('Actual normal Model/Pose inspectors validated',flush=True)
    assert not errors,errors
    browser.close()
