"""Real editor/WebGL particle regression using an isolated local server.
RIPTIDE_URL=http://127.0.0.1:5203 RIPTIDE_CHROMIUM=/tmp/chromium python tests/particles_smoke.py
"""
import os
from uuid import uuid4
from playwright.sync_api import sync_playwright
from pathlib import Path
import base64

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=b.new_page(viewport={"width":1260,"height":840})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda c: errors.append(c.text) if "Shader Error" in c.text else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5203")+"/?window=particles-"+uuid4().hex)
    page.wait_for_function("typeof Particle3D !== 'undefined' && typeof LIVE !== 'undefined' && !document.body.classList.contains('booting')",timeout=90000)
    result=page.evaluate("""()=>{
        const A={...Particles.DEFAULTS,...Particles.PRESETS.embers,ptKind:'embers',ptEmitter:'ellipse',w:200,h:80,ptRate:900,ptLimit:37,ptSeed:0};
        const first=Particles.alive(A,1), second=Particles.alive(A,1);
        const points=Array.from({length:40},(_,i)=>Particles.at({...A,ptSpeed:0,ptGravity:0,ptWind:0},i,0));
        const c=document.createElement('canvas');c.width=640;c.height=360;
        const g=c.getContext('2d');g.fillStyle='#10151b';g.fillRect(0,0,640,360);g.translate(320,290);
        const colors=['#fff1ad','#ff7c27','#5b1c0c'];
        for(const kind of Particles.KINDS.map(x=>x[0]))Particles.draw(g,{...Particles.DEFAULTS,...Particles.PRESETS[kind],ptKind:kind,w:190,h:15},2,colors);
        const P={...Particle3D.PRESETS.embers,id:'test',emitLimit:64,emitRate:200,emitLife:2,emitStart:1,emitStop:2,emitSeed:0};
        const X=Particle3D.config(P,2), ps=Particle3D.alive(X,2), at=Particle3D.alive(X,2);
        const C=Particle3D.config({...P,emitter:'sphere',emitWidth:4,emitHeight:2,emitDepth:3,emitSpeed:0,emitGravity:0},2);
        const sphere=Array.from({length:40},(_,i)=>Particle3D.sample(C,i,0));
        const T=window.RiptideThree,gl=new T.WebGLRenderer({preserveDrawingBuffer:true,antialias:true});gl.setSize(640,360);
        const scene=new T.Scene();scene.background=new T.Color('#10151b');const cam=new T.PerspectiveCamera(45,640/360,1,3000);cam.position.set(0,150,560);cam.lookAt(0,140,0);
        const E={...Particle3D.PRESETS.embers,id:'render',emitRate:300,emitSize:.09,emitEndSize:.025,emitSpread:35,emitSpeed:1.8,emitWind:.1};
        function draw(t){const pts=Particle3D.build(E,t);pts.material.uniforms.uPx.value=360/(2*Math.tan(Math.PI/8));scene.add(pts);gl.render(scene,cam);return gl.domElement.toDataURL();}
        const blank=draw(-1),image=draw(2),later=draw(3),again=draw(2);
        const rows=Particle3D.nativeRows([scene],1.7);
        const native=rows.length>0&&rows.length<=8192&&rows.every(r=>r.length===9&&r.every(Number.isFinite));
        const glError=gl.getContext().getError();gl.dispose();
        return {twoD:first.length<=37&&first.length>0&&JSON.stringify(first)===JSON.stringify(second),
          ellipse:points.every(p=>p&&(p[0]/100)**2+(p[1]/40)**2<=1.001),
          threeD:ps.length<=64&&ps.length>0&&JSON.stringify(ps)===JSON.stringify(at),
          sphere:sphere.every(p=>(p[0]/2)**2+p[1]**2+(p[2]/1.5)**2<=1.001),
          timing:Particle3D.alive(X,0).length===0&&Particle3D.alive(X,6).length===0,
          render:image!==blank&&later!==image&&again===image,native,glError,image};
    }""")
    png=result.pop("image")
    print(result,flush=True)
    assert all(result[k] for k in ["twoD","ellipse","threeD","sphere","timing","render","native"]),result
    assert result["glError"]==0
    if os.environ.get("RIPTIDE_SMOKE_OUT"):
        Path(os.environ["RIPTIDE_SMOKE_OUT"]).write_bytes(base64.b64decode(png.split(",")[1]))
    # actual editor inspector and MCP bridge create/edit schema
    result=page.evaluate("""()=>{
      S.layers=[];resizeComp(640,360);S.dur=5;
      const a=LIVE.ops.add_layer({type:'particles',props:{ptKind:'embers',ptEmitter:'ellipse',ptEndSize:50,ptColorMode:'life'}});
      const L=S.layers.find(x=>x.id===a.id);setSelection([L.id],L.id);refresh();
      const has2=!!document.querySelector('[data-menu="ptEmitter"]') && !!document.querySelector('[data-color="fill2"]') && !!document.querySelector('[data-color="mid1"]');
      const k=LIVE.ops.set_keyframes({id:L.id,prop:'ptEndSize',keys:[{t:0,v:50},{t:2,v:150}]});
      const w=LIVE.ops.add_world({scene:'studio',props:{objects:[{...Particle3D.PRESETS.embers,type:'fx',kind:'emitter',id:'emitter-ui',name:'Embers',at:[0,0,0]}]}});
      const W=S.layers.find(x=>x.id===w.id);
      LIVE.ops.update_layer({id:W.id,props:{objects:W.p.objects.map(P=>({...P,emitRate:77}))}});
      const schema=!!k.ok&&!!w.ok&&L.keys.ptEndSize.length===2&&W.p.objects[0].emitRate===77;
      refresh();SceneEd.open(W);SceneEd.select('emitter-ui');
      const preset=document.querySelector('[data-emit-preset="mist"]');preset?.click();
      const P=W.p.objects[0],after=P.emitter==='box'&&P.emitBlend==='normal';
      const seed=document.querySelector('[data-k="emitSeed"]');seed.value='71';seed.dispatchEvent(new Event('change',{bubbles:true}));
      const key=document.querySelector('[data-emit-key="emitAlpha"]');key?.click();
      const alpha=document.querySelector('[data-emit-value="emitAlpha"]');alpha.value='.4';alpha.dispatchEvent(new Event('change',{bubbles:true}));
      const json=JSON.parse(JSON.stringify(S));SceneEd.close();
      return {has2,schema,after,key:P.keys?.emitAlpha?.length===1,seed:P.emitSeed,alpha:P.keys?.emitAlpha?.[0]?.v,saved:json.layers.find(x=>x.id===W.id)?.p.objects[0].emitSeed===71};
    }""")
    print(result,flush=True)
    assert result['has2'] and result['schema'] and result['after'] and result['key'] and result['seed']==71 and result['alpha']==.4 and result['saved'],result
    # Guide uses its disposable sandbox, then returns to the caller's project.
    page.evaluate("Promise.race([Keep.save(),new Promise(r=>setTimeout(r,1500))])")
    before=page.evaluate("JSON.stringify(S)")
    page.evaluate("Guides.open('cat:fx')")
    page.locator('[data-g="particles"]').first.evaluate("(b)=>b.click()")
    page.locator('[data-demo="particles"]').evaluate("(b)=>b.click()")
    page.wait_for_function("Guides.inDemo && S.layers.some(l=>l.type==='particles'&&l.p.ptKind==='embers')",timeout=90000)
    page.locator('[data-d="back"]').evaluate("(b)=>b.click()")
    page.wait_for_function("!Guides.inDemo",timeout=90000)
    assert page.evaluate("JSON.stringify(S)")==before
    assert not errors,errors
    print("PASS: deterministic 2D and 3D, real WebGL, legacy particle kinds, live inspector and project serialization",flush=True)
    b.close()
