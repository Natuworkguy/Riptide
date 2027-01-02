"""Actual ordinary-editor anime acting shot: eye-leading look, authored
expression and rooted animated hair tips at existing Look/Act timeline keys.
No mode or preset; exports an editable .rip and actual native GLBs."""
import base64
import json
import os
import struct
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright
from PIL import Image

out=Path(os.getenv('RIPTIDE_ANIME_ACTING_OUT','/tmp/riptide-anime-acting'))
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    binary=os.environ.get('RIPTIDE_CHROMIUM')
    browser=pw.chromium.launch(**({'executable_path':binary} if binary else {}),args=[
        '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':920,'height':680})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text or 'GL_INVALID' in m.text) else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5232')+'/?window=acting-'+uuid4().hex)
    page.wait_for_function("typeof Toon!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate('''()=>{
      resizeComp(480,270);S.layers=[];S.dur=3;time=0;
      const L=addWorld('studio');L.name='Someone called her name';
      const box=(name,at,size,color,finish='paint',round=.008)=>({type:'box',name,at,size,color,finish,round});
      const scene=[
        box('Hall floor',[0,-.08,-1.1],[8,.16,8],'#4f433b','wood'),
        box('Warm painted foyer wall',[-1.74,1.7,-1.80],[3.48,3.4,.18],'#ad8b78','plaster'),
        box('Wainscot',[-1.74,.44,-1.69],[3.48,.88,.07],'#5f4941'),
        box('Wainscot rail',[-1.74,.88,-1.64],[3.48,.075,.11],'#80604c'),
        ...[-2.9,-2.2,-1.5,-.8].map(x=>box('Panel raised edge',[x,.48,-1.62],[.035,.69,.035],'#6b4e44')),
        box('Framed picture',[-.67,2.01,-1.65],[.68,.84,.09],'#583d32','wood'),
        box('Painted landscape print',[-.67,2.01,-1.59],[.61,.77,.025],'#7b9286'),
        box('Horizon on paper',[-.67,1.83,-1.57],[.55,.30,.004],'#b8b19a'),
        box('Distant shape on print',[-.69,2.08,-1.57],[.36,.16,.004],'#8b9b8f'),
        box('Blue evening through the doorway',[1.48,1.65,-4.4],[3.4,3.3,.20],'#526d91'),
        box('Door jamb',[.04,1.40,-1.7],[.12,2.8,.32],'#544741','wood'),
        box('Door jamb right',[1.84,1.40,-1.7],[.12,2.8,.32],'#544741','wood'),
        box('Door frame top',[.94,2.78,-1.7],[1.93,.12,.32],'#544741','wood'),
        box('Door return',[1.64,1.35,-2.64],[.16,2.7,1.61],'#3b4657'),
        box('Far hall skirting',[1.17,.10,-4.2],[2.2,.20,.14],'#394558'),
        ...[.6,1.25,1.9].map((x,i)=>box('Warm distant rectangle '+i,[x,1.88,-4.26],[.23,.36,.05],'#c0a17a')),
        box('Side table top',[-1.05,.98,-.63],[.74,.07,.50],'#735340','wood'),
        ...[-1.28,-.82].flatMap(x=>[-.81,-.45].map(z=>box('Tapered table leg',[x,.49,z],[.05,.92,.05],'#534038','wood'))),
        box('Envelope',[-1.01,1.021,-.63],[.24,.012,.16],'#d2bfa4','paper'),
        {type:'light',name:'Warm reflected practical',at:[-.83,1.97,1.05],color:'#ffd2a5',power:100,shadows:false},
        {type:'light',name:'Cool door edge',at:[1.20,2.05,-.65],color:'#9bbce9',power:135,shadows:false},
        {type:'group',id:'aim',name:'Composition target',at:[-.035,1.50,-.01],children:[]},
        {type:'group',id:'focus',name:'Eyes depth',at:[-.08,1.56,.075],children:[]},
        {type:'group',id:'old',name:'Letter on table',at:[-.59,1.43,1.9],children:[]},
        {type:'group',id:'arrival',name:'Someone at the door',at:[1.52,1.61,1.57],children:[]},
        {id:'hero',type:'toon',name:'Rina',style:'anime',build:'adult',height:1.72,hairStyle:'bob',
          skin:'#e7b7a0',eyes:'#69897f',hair:'#302733',outfit:'casual',sleeves:'long',top:'#43556d',bottom:'#283246',
          squash:0,blink:false,at:[-.08,0,0],turn:[0,0,0],animeExposure:2,
          acts:[{t:0,do:'idle',mood:'worried'},{t:1.24,do:'idle',mood:'surprised',blend:.14},{t:1.75,do:'idle',mood:'happy',blend:.42}],
          looks:[{t:0,at:'old'},{t:1,at:'arrival'}]},
        {type:'camera',id:'cam',name:'Quiet recognition',at:[.12,1.56,1.68],lens:78,lookAt:'aim',aim:0,focusOn:'focus',aperture:6.8,
          keys:{at:[{t:0,v:[.12,1.56,1.68],ease:'sineInOut'},{t:3,v:[.07,1.55,1.54]}]}},
      ];
      Object.assign(L.p,{sky:'studio',ground:'none',sunEl:30,sunAz:124,sunPower:68,style:'toon',ink:73,bloom:2,grain:0,fringe:0,ao:0,dof:0,filmResponse:'agx',exposure:0,objects:scene,shots:[{t:0,cam:'cam'}]});
      World.version++;refresh();
    }''')
    (out/'Someone called her name.rip').write_text(page.evaluate('serialize()'))
    records=[]
    for t,name,export in [(0.95,'before',False),(1.083,'eyes',False),(1.18,'follow',True),(2.15,'settled',False),(1.18,'revisit',False)]:
        r=page.evaluate('''async ({t,export:exp})=>{
          const L=S.layers.find(l=>l.type==='world'),o=state(L,t),c=document.createElement('canvas');c.width=S.w;c.height=S.h;
          const start=performance.now();renderScene(c.getContext('2d'),t,1);const png=c.toDataURL('image/png').split(',')[1],elapsed=performance.now()-start;
          const {B,cam}=World.stage(L,o,t);let actor=null;B.props.traverse(n=>{if(n.userData.toonOf==='hero')actor=n;});
          const h=actor.userData.toon,eyes=h.skull.userData.drawnEyes.map(e=>e.gaze.slice()),head=h.head.quaternion.toArray(),neck=h.neck.quaternion.toArray(),hair=h.skull.children.filter(n=>n.userData.hairFollow!=null&&n.morphTargetInfluences).map(n=>n.morphTargetInfluences.slice());
          const job=exp?await Native.describe(L,{...o,render:'native'},t,S.w,S.h,'final'):null;
          return {png,job,eyes,head,neck,hair,elapsed,cam:cam.position.toArray(),morphBytes:h.skull.children.filter(n=>n.userData.hairFollow!=null&&n.morphTargetInfluences).reduce((sum,n)=>sum+Object.values(n.geometry.morphAttributes).flat().reduce((a,b)=>a+b.array.byteLength,0),0)};
        }''',{'t':t,'export':export})
        d=out/name;d.mkdir(exist_ok=True)
        (d/'preview.png').write_bytes(base64.b64decode(r.pop('png')))
        with Image.open(d/'preview.png') as im:assert len(set(im.convert('RGB').getdata()))>500
        job=r.pop('job')
        if job:
            glb=base64.b64decode(job.pop('glb'));(d/'scene.glb').write_bytes(glb);(d/'job.json').write_text(json.dumps(job))
            size,_=struct.unpack_from('<II',glb,12);data=json.loads(glb[20:20+size]);
            assert len(glb)<12*1024*1024,(len(glb),'runtime rig refs must not inflate frame GLBs')
            assert any(n.get('extras',{}).get('toonOf')=='hero' for n in data['nodes'])
            assert all('toon' not in n.get('extras',{}) for n in data['nodes'])
            targets=sum(len(p.get('targets',[])) for m in data['meshes'] for p in m['primitives']);weights=[w for m in data['meshes'] for w in m.get('weights',[])]+[w for n in data['nodes'] for w in n.get('weights',[])]
            assert targets>=4 and max(weights or [0])>.06,(targets,weights)
            print('Actual exported hair morph target count',targets,'peak influence',max(weights),flush=True)
        peak=max(x for row in r['hair'] for x in row);print(name,'gaze',r['eyes'],'head',r['head'],'hair',peak,'elapsed',round(r['elapsed']/1000,2),flush=True)
        assert r['morphBytes']<1024*1024
        records.append(r)
    assert records[0]['eyes']!=records[1]['eyes'] and records[0]['head']!=records[3]['head']
    assert records[2]['hair']==records[4]['hair'] and records[2]['head']==records[4]['head'] and records[2]['eyes']==records[4]['eyes']
    # Actual GPU/software rasterizers may differ by one display-space LSB
    # after another draw; the pose/gaze/morph state above must be exact.
    with Image.open(out/'follow/preview.png') as a,Image.open(out/'revisit/preview.png') as b:
        d=[abs(x-y) for p,q in zip(a.convert('RGB').getdata(),b.convert('RGB').getdata()) for x,y in zip(p,q)]
        assert max(d)<=1 and sum(d)/len(d)<.001,(max(d),sum(d)/len(d))
    # Isolate the hair's real rendered contribution at the same time/camera;
    # the only test hook freezes the authored morph weights, not the actor,
    # gaze, lighting, camera, or source project. Remove it immediately.
    frozen=page.evaluate("""()=>{const freeze=({B})=>B.props.traverse(n=>{if(n.userData.hairFollow!=null&&n.morphTargetInfluences)n.morphTargetInfluences.fill(0);});
      World.stageHooks.push(freeze);try{const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),1.18,1);return c.toDataURL('image/png').split(',')[1];}
      finally{World.stageHooks.pop();}}""")
    (out/'frozen-hair.png').write_bytes(base64.b64decode(frozen))
    with Image.open(out/'follow/preview.png') as moving,Image.open(out/'frozen-hair.png') as frozen_image:
        diffs=sum(max(abs(a-b) for a,b in zip(x,y))>3 for x,y in zip(moving.convert('RGB').getdata(),frozen_image.convert('RGB').getdata()))
        assert diffs>=10,('hair motion should change the actual rendered image',diffs)
        print('Actual hair motion changed pixels',diffs,flush=True)
    # Drive the existing actual Pose editor's @look and Head pose keys,
    # then inspect the same underlying curved irises and hair geometry.
    manual=page.evaluate("""()=>{const L=S.layers.find(l=>l.type==='world'),P=L.p.objects.find(x=>x.id==='hero'),save=[P.looks,P.poseKeys];
      P.looks=[];P.poseKeys=[{t:0,pose:{'@look':[0,-26],Head:[0,-10,0]}},{t:2,pose:{'@look':[0,26],Head:[0,19,0]}}];World.version++;
      try{return [.35,1.65].map(t=>{const {B}=World.stage(L,state(L,t),t);let actor;B.props.traverse(n=>{if(n.userData.toonOf==='hero')actor=n;});const h=actor.userData.toon;
       return {gaze:h.skull.userData.drawnEyes[0].gaze[0],hair:Math.max(...h.skull.children.filter(n=>n.userData.hairFollow!=null).flatMap(n=>n.morphTargetInfluences))};});}
      finally{[P.looks,P.poseKeys]=save;World.version++;}}""")
    assert manual[0]['gaze']<-.25 and manual[1]['gaze']>.25 and max(x['hair'] for x in manual)>.01,manual
    print('Actual normal pose editor eye/head keys',manual,flush=True)
    assert not errors,errors
    (out/'acting-stats.json').write_text(json.dumps(records,indent=2));browser.close()
print('PASS real ordinary editable 3D acting shot: eye-leading gaze, rooted hair morphs, exact revisit and native GLB weights.')
