"""Original editable cinematic reaction, directly built with ordinary world actors,
curves and camera. No new preset or editor. Exports actual frame GLBs and .rip."""
import base64
import json
import os
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright

root=Path(os.getenv("RIPTIDE_ANIME_REACTION_OUT","/tmp/riptide-anime-reaction"))
root.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    binary=os.environ.get("RIPTIDE_CHROMIUM")
    browser=p.chromium.launch(**({"executable_path":binary} if binary else {}),args=[
        "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":1280,"height":850})
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5190")+"/?window=anime-reaction-"+uuid4().hex)
    page.wait_for_function("typeof Toon!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""()=>{
      resizeComp(640,360);S.layers=[];S.dur=3;time=0;
      const L=addWorld('studio');L.name='After the last train';
      const box=(name,at,size,color,finish='paint')=>({type:'box',name,at,size,color,finish});
      const scene=[
        box('Platform floor',[0,-.07,-1],[9,.14,9],'#292c33','concrete'),
        box('Window base',[0,.45,-1.8],[8,.9,.22],'#292f37'),
        box('Window sill',[0,.92,-1.78],[8,.07,.40],'#63554c'),
        box('Overhead beam',[0,2.70,-1.83],[8,.32,.30],'#2c3038'),
        box('Transom',[0,1.97,-1.82],[8,.085,.21],'#2b3b46'),
        box('Warm wall under the roof',[-1.35,1.65,-1.85],[2.15,3.4,.21],'#6f564d'),
        box('Warm wall vertical trim',[-.28,1.6,-1.75],[.09,3.2,.165],'#3e3635'),
        ...[.55,1.8,3.1].map(x=>box('Steel window mullion',[x,1.83,-1.8],[.105,1.85,.26],'#34424b')),
        box('Dusk beyond the glass',[0,2.35,-5.7],[15,7,.12],'#3f5877'),
        ...[-4.8,-2.5,-.9,1.15,3.6,5.0].map((x,i)=>box('Distant building '+i,[x,.18+i%2*.19,-5.3-i%3*.07],[1.65,2.2+i%3*.45,.3],'#28394b')),
        ...[.78,1.15,1.52,3.23,3.6].flatMap((x,i)=>[.58,1.10,1.64].map(y=>({...box('Distant illuminated window',[x,y,-4.93],[.12,.20,.018],'#c49d70'),glow:12}))),
        box('Column near camera',[1.01,1.25,.20],[.24,2.5,.45],'#252d36','concrete'),
        box('Bench seat',[-2.1,.52,-1.05],[1.8,.10,.44],'#866a54','wood'),
        box('Bench back',[-2.1,.83,-1.29],[1.8,.36,.08],'#665345','wood'),
        ...[-2.8,-1.4].map(x=>box('Bench leg',[x,.26,-1.05],[.10,.50,.28],'#384454')),
        {type:'light',name:'Amber station practical',at:[-1.06,2.15,.66],color:'#ffc98b',power:125,shadows:false},
        {type:'light',name:'Cool window rim',at:[1.0,2.35,-1.2],color:'#8aacdf',power:170,shadows:false},
        {type:'group',id:'framepoint',name:'Camera composition target',at:[.01,1.49,0],children:[]},
        {type:'group',id:'soundpoint',name:'Offscreen gaze target',at:[1.45,1.50,1.5],children:[]},
        {id:'mika',type:'toon',name:'Mika',style:'anime',build:'adult',height:1.72,hairStyle:'bob',hair:'#392c3f',
          skin:'#e5b39c',eyes:'#98704c',top:'#334946',bottom:'#263248',squash:0,at:[-.21,0,0],turn:[0,4,0],
          acts:[{t:0,do:'idle',mood:'worried'},{t:1.00,do:'idle',mood:'surprised',blend:.14},{t:1.8,do:'idle',mood:'determined',blend:.4}],
          looks:[{t:0,at:[-.4,1.47,2.3]},{t:1.0,at:'soundpoint'}],animeExposure:2},
        {type:'group',id:'focuspoint',name:'Face depth',at:[-.21,1.55,.075],children:[]},
        {id:'cam',type:'camera',name:'Reaction dolly',at:[.28,1.56,1.78],lens:69,lookAt:'framepoint',aim:0,focusOn:'focuspoint',aperture:5.6,
          keys:{at:[{t:0,v:[.28,1.56,1.78],ease:'sineInOut'},{t:3,v:[.11,1.55,1.58]}]}},
      ];
      Object.assign(L.p,{sky:'studio',ground:'none',sunEl:29,sunAz:130,sunPower:62,
        style:'toon',ink:72,bloom:3,grain:0,fringe:0,ao:0,dof:0,filmResponse:'agx',exposure:.0,
        objects:scene,shots:[{t:0,cam:'cam'}]});World.version++;refresh();
    }""")
    saved=page.evaluate("serialize()")
    (root/"After the last train.rip").write_text(saved)
    records=[]
    for t,name in [(.42,"awaiting"),(1.42,"recognition"),(2.42,"resolve")]:
        r=page.evaluate("""async t=>{
          const L=S.layers.find(l=>l.type==='world'),o=state(L,t),c=document.createElement('canvas');c.width=S.w;c.height=S.h;
          const a=performance.now();renderScene(c.getContext('2d'),t,1);const png=c.toDataURL('image/png').split(',')[1],elapsed=performance.now()-a;
          const {B,cam}=World.stage(L,o,t);let nmesh=0,verts=0,triangles=0,invalid=0,actor=null;
          B.props.traverse(n=>{if(n.userData.toonOf==='mika')actor=n;});
          actor.traverse(n=>{if(n.isMesh&&n.visible&&n.geometry.attributes.position){nmesh++;const p=n.geometry.attributes.position;verts+=p.count;triangles+=(n.geometry.index?.count||p.count)/3;for(const v of p.array)if(!Number.isFinite(v))invalid++;}});
          const camPos=cam.position.toArray(),job=await Native.describe(L,{...o,render:'native'},t,S.w,S.h,'final');
          return {png,job,camPos,elapsed,nmesh,verts,triangles,invalid};
        }""",t)
        d=root/name;d.mkdir(exist_ok=True)
        (d/"preview.png").write_bytes(base64.b64decode(r.pop("png")))
        job=r.pop("job");(d/"scene.glb").write_bytes(base64.b64decode(job.pop("glb")))
        (d/"job.json").write_text(json.dumps(job))
        print(name,r,flush=True)
        assert r["invalid"]==0 and r["verts"]<300000 and r["triangles"]<300000
        records.append(r)
    assert records[0]["camPos"]!=records[-1]["camPos"]
    assert (root/"awaiting/preview.png").read_bytes()!=(root/"resolve/preview.png").read_bytes()
    (root/"preview-stats.json").write_text(json.dumps(records,indent=2))
    assert not errors,errors
    browser.close()
print("PASS: original editable 3D reaction, actual camera movement, acting and GLB scene export.")
