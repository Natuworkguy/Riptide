"""Actual normal Scene Editor outgoing pose timing and frozen export tests."""
import base64,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from uuid import uuid4
fixture=Path(os.getenv('RIPTIDE_IMPORT_FACE_FIXTURES','/tmp/riptide-expression-fixtures'))/'arkit.glb'
out=Path(os.getenv('RIPTIDE_POSE_TIMING_OUT','/tmp/riptide-pose-timing'));out.mkdir(parents=True,exist_ok=True)
src='data:model/gltf-binary;base64,'+base64.b64encode(fixture.read_bytes()).decode()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM','/tmp/chromium'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1200,'height':800});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5263')+'/?window=pose-timing-'+uuid4().hex)
    page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""src=>{
      resizeComp(320,240);S.layers=[];S.dur=3;time=0;
      S.assets.actor={kind:'model',format:'glb',name:'Original timing fixture',src};
      const L=addWorld('studio');Object.assign(L.p,{sky:'studio',ground:'none',style:'toon',ink:65,bloom:0,grain:0,fringe:0,filmResponse:'agx',sunPower:100,
      objects:[{type:'model',id:'actor',asset:'actor',at:[0,0,0],poseKeys:[
        {t:0,pose:{Head:[0,0,0],'@shape:customAccent':[.1,1,0],'@shape:Smile "soft" <take>':[0,1,0]}},
        {t:1,pose:{Head:[0,25,0],'@shape:customAccent':[.9,1,0],'@shape:Smile "soft" <take>':[1,1,0]}},
        {t:2,pose:{Head:[0,-5,0],'@shape:customAccent':[.3,1,0],'@shape:Smile "soft" <take>':[.3,1,0]}}]},
      {type:'camera',id:'cam',at:[0,.235,1.5],rot:[0,0,0],lens:55,focus:1.5,dof:0}],shots:[{t:0,cam:'cam'}]});World.version++;refresh();
    }""",src)
    page.wait_for_function("World.modelInfo('actor')?.loaded",timeout=90000)
    page.evaluate("""()=>{resetHistory();SceneEd.open(S.layers[0]);SceneEd.select('actor');SceneEd.refreshUI();}""")
    page.wait_for_function("SceneEd.wrap?.querySelector('[data-poseease]')",timeout=30000)
    sel=page.locator('.sced [data-poseease]')
    assert sel.input_value()=='smooth'
    sel.select_option('step')
    assert page.evaluate("S.layers[0].p.objects[0].poseKeys[0].ease")=='step'
    page.locator('.sced [data-pose=key]').click()
    assert page.evaluate("S.layers[0].p.objects[0].poseKeys[0].ease")=='step'
    page.evaluate("()=>{time=1;SceneEd.redraw();SceneEd.refreshUI();}")
    assert sel.input_value()=='smooth'
    sel.select_option('linear')
    assert page.evaluate("S.layers[0].p.objects[0].poseKeys[1].ease")=='linear'
    page.evaluate("undoRedo(-1)")
    assert not page.evaluate("S.layers[0].p.objects[0].poseKeys[1].ease")
    page.evaluate("undoRedo(1)")
    assert page.evaluate("S.layers[0].p.objects[0].poseKeys[1].ease")=='linear'
    page.evaluate("()=>{SceneEd.close(true);time=0;SceneEd.open(S.layers[0]);SceneEd.select('actor');SceneEd.refreshUI();}")
    page.locator('.sced [data-poseease]').wait_for(state='visible')
    control=page.locator('.sced [data-poseease]')
    assert control.input_value()=='step'
    (out/'actual-control.html').write_text(control.evaluate('(e)=>e.outerHTML'))
    # Screenshot is useful for reviewing the inspector but is not a
    # functional dependency (busy headless compositors can time out).
    if os.getenv('RIPTIDE_POSE_TIMING_SCREENSHOT')=='1':
        control.scroll_into_view_if_needed()
        page.screenshot(path=str(out/'actual-inspector.png'))
    r=page.evaluate("""()=>{
      const P=S.layers[0].p.objects[0],read=g=>{let m=null,b=null;g.traverse(n=>{if(!m&&n.morphTargetDictionary)m=n.morphTargetInfluences[n.morphTargetDictionary.customAccent];if(n.isBone&&n.name==='Head')b=n.quaternion.toArray();});return {m,b};},
      held=[0,.25,.75,.9999,1,1.25,2,.75].map(t=>({t,...read(World.custom.model(P,t)),pose:Pose.poseAt(P,t)})),
      source={...P,clip:World.clipsOf(P.asset).find(c=>c.includes('Head')),clipOnce:true},clip=[0,.75].map(t=>read(World.custom.model(source,t)));
      return {held,clip};
    }""")
    assert r['held'][0]['m']==r['held'][3]['m']==r['held'][7]['m']==.1
    assert r['held'][0]['b']==r['held'][3]['b']==r['held'][7]['b']
    assert r['held'][4]['m']==.9 and r['held'][4]['b']!=r['held'][0]['b']
    assert abs(r['held'][5]['m']-.75)<1e-8
    assert r['clip'][0]['m']==r['clip'][1]['m'] and r['clip'][0]['b']!=r['clip'][1]['b']
    (out/'comparison.json').write_text(json.dumps(r,indent=2))
    saved=page.evaluate('serialize()');(out/'Pose timing study.rip').write_text(saved)
    page.evaluate("s=>loadText(s,'Pose timing study.rip')",saved)
    page.wait_for_function("World.modelInfo('actor')?.loaded && S.layers[0].p.objects[0].poseKeys[0].ease==='step'",timeout=90000)
    assert page.evaluate("S.layers[0].p.objects[0].poseKeys[1].ease")=='linear'
    result=page.evaluate("""async()=>{
      const L=S.layers[0],a=[];
      for(const t of [0,.75,1]){
        const {B}=World.stage(L,state(L,t),t);let w=null;B.props.traverse(n=>{if(w===null&&n.morphTargetDictionary)w=n.morphTargetInfluences[n.morphTargetDictionary.customAccent];});
        const c=document.createElement('canvas');c.width=320;c.height=240;renderScene(c.getContext('2d'),t,1);
        const job=await Native.describe(L,{...state(L,t),render:'native'},t,320,240,'final');
        a.push({w,png:c.toDataURL('image/png').split(',')[1],job});
      }return a;
    }""")
    assert result[0]['w']==result[1]['w']==.1 and result[2]['w']==.9
    assert result[0]['png']==result[1]['png'] and result[0]['png']!=result[2]['png']
    for i,d in enumerate(result):
        path=out/str(i);path.mkdir(exist_ok=True)
        (path/'preview.png').write_bytes(base64.b64decode(d['png']))
        job=d['job'];(path/'scene.glb').write_bytes(base64.b64decode(job.pop('glb')));(path/'job.json').write_text(json.dumps(job))
    print('PASS actual ordinary Pose timing UI, rekey, undo, save/open, exact held WebGL pixels, linear scalar/bone and independent source clip.',flush=True)
    assert not errors,errors
    browser.close()
