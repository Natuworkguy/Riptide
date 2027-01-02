"""Real ordinary model Animation cues, interrupted crossfades and frozen native state."""
import base64,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from uuid import uuid4
fixture=Path(os.getenv('RIPTIDE_SEQUENCE_FIXTURE','/tmp/riptide-clip-fixtures/sequence.glb'))
out=Path(os.getenv('RIPTIDE_CLIP_SEQUENCE_OUT','/tmp/riptide-clip-sequence'));out.mkdir(parents=True,exist_ok=True)
src='data:model/gltf-binary;base64,'+base64.b64encode(fixture.read_bytes()).decode()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM','/tmp/chromium'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1200,'height':800});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5266')+'/?window=clip-sequence-'+uuid4().hex)
    page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""src=>{
      resizeComp(320,240);S.layers=[];S.dur=3;time=0;
      S.assets.actor={kind:'model',format:'glb',name:'Original clip sequence',src};
      const L=addWorld('studio');Object.assign(L.p,{sky:'studio',ground:'none',style:'toon',ink:65,bloom:0,grain:0,fringe:0,filmResponse:'agx',sunPower:100,
      objects:[{type:'model',id:'actor',asset:'actor',at:[0,0,0],clip:'Head turn',clipOnce:true},
      {type:'camera',id:'cam',at:[0,.235,1.5],rot:[0,0,0],lens:55,focus:1.5,dof:0}],shots:[{t:0,cam:'cam'}]});World.version++;refresh();
    }""",src)
    page.wait_for_function("World.modelInfo('actor')?.loaded && World.clipsOf('actor').length===3",timeout=90000)
    page.evaluate("""()=>{resetHistory();SceneEd.open(S.layers[0]);SceneEd.select('actor');SceneEd.refreshUI();}""")
    page.wait_for_function("SceneEd.wrap?.querySelector('[data-clip-act=key]')",timeout=30000)
    assert page.locator('.sced [data-k=clip]').input_value()=='Head turn'
    page.locator('.sced [data-clip-act=key]').click()
    page.evaluate("()=>{time=.6;SceneEd.refreshUI();SceneEd.redraw();}")
    page.locator('.sced [data-clip-cue=clip]').select_option('Head turn other "side"')
    blend=page.locator('.sced [data-clip-cue=blend]');blend.fill('.4');blend.press('Tab')
    page.evaluate("()=>{time=.7;SceneEd.refreshUI();SceneEd.redraw();}")
    page.locator('.sced [data-clip-cue=clip]').select_option('Base expression')
    blend.fill('.4');blend.press('Tab')
    keys=page.evaluate("S.layers[0].p.objects[0].clipKeys")
    print('Actual clip keys',keys,flush=True)
    assert [k['clip'] for k in keys]==['Head turn','Head turn other "side"','Base expression']
    assert [k['t'] for k in keys]==[0,.6,.7] and [k['blend'] for k in keys]==[0,.4,.4]
    page.locator('.sced [data-clip-act=remove]').click()
    assert page.evaluate("S.layers[0].p.objects[0].clipKeys.length")==2
    page.evaluate("undoRedo(-1)")
    assert page.evaluate("S.layers[0].p.objects[0].clipKeys")==keys
    page.evaluate("undoRedo(1)")
    assert page.evaluate("S.layers[0].p.objects[0].clipKeys.length")==2
    page.evaluate("undoRedo(-1)")
    page.evaluate("()=>{SceneEd.close(true);SceneEd.open(S.layers[0]);SceneEd.select('actor');SceneEd.refreshUI();}")
    control=page.locator('.sced [data-clip-cue=clip]')
    assert control.input_value()=='Base expression'
    (out/'actual-control.html').write_text(control.evaluate('(e)=>e.outerHTML'))
    r=page.evaluate("""()=>{
      const P=S.layers[0].p.objects[0],T=window.RiptideThree,read=g=>{let q=null,m=null;g.traverse(n=>{if(n.isBone&&n.name==='Head')q=n.quaternion.toArray();if(!m&&n.morphTargetDictionary)m=Object.fromEntries(Object.entries(n.morphTargetDictionary).map(([k,i])=>[k,n.morphTargetInfluences[i]]));});return {q,m};},
        src=(name,t,offset=0)=>read(World.custom.model({...P,clipKeys:[],clip:name,clipSpeed:1,clipOffset:offset,clipOnce:true},t)),
        rest=src('',0),source=read(World.modelGroup(P.asset)),
        A='Head turn',B='Head turn other "side"',C='Base expression',
        two={...P,clipKeys:P.clipKeys.slice(0,2)},repeat={...two,clipKeys:[two.clipKeys[0],{...two.clipKeys[1],clip:A,clipOffset:.2}]},
        legacy={...P,clip:A,clipSpeed:.75,clipOffset:.14,clipKeys:[]},
        q=(v)=>new T.Quaternion().fromArray(v),equal=(a,b)=>1-Math.abs(q(a).dot(q(b))),
        a=src(A,.8),b=src(B,.2),c=src(C,.1),expected=q(a.q).slerp(q(b.q),.5),actual=read(World.custom.model(two,.8)),
        interrupt=read(World.custom.model(P,.8)),layers=World.modelClipMix(P,.8),w=layers.find(x=>x.cue.clip===C).weight,
        combined=expected.clone().slerp(q(rest.q),w),morph=rest.m.customAccent+(c.m.customAccent-rest.m.customAccent)*w,
        recur=read(World.custom.model(repeat,.8)),rExp=q(a.q).slerp(q(src(A,.4).q),.5),
        freeze={...P,clipKeys:[{t:0,clip:A,clipSpeed:0,clipOffset:.3,clipOnce:true,blend:0}]},
        released={...P,clipKeys:[{t:0,clip:A,clipSpeed:1,clipOnce:true},{t:.6,clip:'',blend:.4}]},
        releaseExpected=q(src(A,.8).q).slerp(q(rest.q),.5),
        after=read(World.custom.model(P,.8)),
        start=read(World.custom.model(two,.6)),end=read(World.custom.model(two,1)),
        speech={...P,say:'Moo wow',sayAt:.5,pose:{'@shape:customAccent':[.8,1,0]}},
        speechAt=read(World.custom.model(speech,.8));
      return {source,sourceAfter:read(World.modelGroup(P.asset)),rest,a,b,c,actual,expected:expected.toArray(),interrupt,combined:combined.toArray(),morph,layers,
        midpointError:equal(actual.q,expected.toArray()),overlapError:equal(interrupt.q,combined.toArray()),repeatError:equal(recur.q,rExp.toArray()),recur,after,
        startError:equal(start.q,src(A,.6).q),endError:equal(end.q,src(B,.4).q),
        freezeError:equal(read(World.custom.model(freeze,.9)).q,src(A,.3).q),releaseError:equal(read(World.custom.model(released,.8)).q,releaseExpected.toArray()),
        legacy:read(World.custom.model(legacy,.3)),before:read(World.custom.model({...legacy,clipKeys:[{t:.6,clip:B,blend:.2}]},.3)),
        speechAt,baseBoundary:read(World.custom.model(legacy,.6)),
        cueBoundary:read(World.custom.model({...legacy,clipKeys:[{t:.6,clip:B,blend:.2}]},.6)),
        reverseBoundary:read(World.custom.model({...legacy,clipSpeed:-1,clipOffset:0},.6)),
        reverseCueBoundary:read(World.custom.model({...legacy,clipSpeed:-1,clipOffset:0,clipKeys:[{t:.6,clip:B,blend:.2}]},.6)),
        bounds:World.modelClipKeys({clipKeys:[{t:null,clip:A},{t:'',clip:A},{t:0,clip:A,clipSpeed:1e308,clipOffset:-1e308,blend:99}]}),
        loopError:equal(read(World.custom.model({...P,clipKeys:[{t:0,clip:A,clipSpeed:1,clipOnce:false,blend:0}]},1.5)).q,read(World.custom.model({...P,clip:A,clipKeys:[],clipOnce:false},1.5)).q)};
    }""")
    (out/'comparison.json').write_text(json.dumps(r,indent=2))
    print('Actual source quaternion errors',{k:v for k,v in r.items() if k.endswith('Error')},flush=True)
    assert r['source']==r['sourceAfter'] and r['legacy']==r['before'] and r['interrupt']==r['after']
    assert r['baseBoundary']==r['cueBoundary'] and r['reverseBoundary']==r['reverseCueBoundary']
    assert len(r['bounds'])==1 and r['bounds'][0]['clipSpeed']==100 and r['bounds'][0]['clipOffset']==-86400 and r['bounds'][0]['blend']==10
    for k,v in r.items():
        if k.endswith('Error'):assert abs(v)<1e-6,(k,v)
    assert abs(sum(x['weight'] for x in r['layers'])-1)<1e-8 and len(r['layers'])==3
    assert abs(r['interrupt']['m']['customAccent']-r['morph'])<1e-6
    assert abs(r['speechAt']['m']['customAccent']-.8)<1e-6
    assert r['speechAt']['q']==r['interrupt']['q']
    # Cue-only models must stay time-varying in the real stage cache.
    page.evaluate("()=>{const P=S.layers[0].p.objects[0];P.clip='';World.version++;refresh();}")
    saved=page.evaluate('serialize()');(out/'Source clip study.rip').write_text(saved)
    page.evaluate("s=>loadText(s,'Source clip study.rip')",saved)
    page.wait_for_function("World.modelInfo('actor')?.loaded && S.layers[0].p.objects[0].clipKeys?.length===3",timeout=90000)
    assert page.evaluate("S.layers[0].p.objects[0].clipKeys")==keys
    result=page.evaluate("""async()=>{
      const L=S.layers[0],a=[];
      for(const t of [.2,.8,1.2,.8]){
        const {B}=World.stage(L,state(L,t),t);let w=null,q=null;B.props.traverse(n=>{if(w===null&&n.morphTargetDictionary)w=n.morphTargetInfluences[n.morphTargetDictionary.customAccent];if(n.isBone&&n.name==='Head')q=n.quaternion.toArray();});
        const c=document.createElement('canvas');c.width=320;c.height=240;renderScene(c.getContext('2d'),t,1);
        const job=a.length<3?await Native.describe(L,{...state(L,t),render:'native'},t,320,240,'final'):null;
        a.push({w,q,png:c.toDataURL('image/png').split(',')[1],job});
      }return a;
    }""")
    assert result[1]['q']==result[3]['q'] and result[1]['w']==result[3]['w'] and result[1]['png']==result[3]['png']
    assert result[0]['q']!=result[1]['q'] and result[0]['png']!=result[1]['png']
    assert abs(result[1]['w']-r['morph'])<1e-6
    stats=[]
    for i,d in enumerate(result[:3]):
        path=out/str(i);path.mkdir(exist_ok=True)
        (path/'preview.png').write_bytes(base64.b64decode(d.pop('png')))
        job=d.pop('job');(path/'scene.glb').write_bytes(base64.b64decode(job.pop('glb')));(path/'job.json').write_text(json.dumps(job))
        stats.append(d)
    (out/'stage.json').write_text(json.dumps(stats))
    print('PASS actual ordinary clip cues, undo/save/open, overlapping and repeated source clip blending, source rig unchanged, and deterministic cue-only WebGL/native export.',flush=True)
    assert not errors,errors
    browser.close()
