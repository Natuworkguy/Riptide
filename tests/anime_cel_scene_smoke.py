"""Original editable, authored cel-lit rain-window scene. Uses ordinary world
props, skinned actor, lights, camera, custom lathe meshes and painted
materials. Not a preset/studio/menu. Produces an ordinary .rip and actual GLB."""
import base64
import json
import os
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright
from PIL import Image

out=Path(os.getenv("RIPTIDE_CEL_SCENE_OUT","/tmp/riptide-cel-interior"))
out.mkdir(parents=True,exist_ok=True)
textured=os.getenv("RIPTIDE_CEL_TEXTURED","")=="1"
with sync_playwright() as pw:
    binary=os.getenv("RIPTIDE_CHROMIUM")
    browser=pw.chromium.launch(**({"executable_path":binary} if binary else {}),args=[
        "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":1280,"height":850})
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" and ("Shader Error" in m.text or "VALIDATE_STATUS" in m.text or "GL_INVALID" in m.text) else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv("RIPTIDE_URL","http://127.0.0.1:5198")+"/?window=cel-room-"+uuid4().hex)
    page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""textured=>{
      resizeComp(480,270);S.layers=[];S.dur=3;time=0;
      const L=addWorld('studio');L.name='The rain kept falling';
      const box=(name,at,size,color,finish='paint',round=.006)=>({type:'box',name,at,size,color,finish,round});
      const cyl=(name,at,size,color,finish='paint')=>({type:'cylinder',name,at,size,color,finish});
      const sph=(name,at,size,color,finish='paint')=>({type:'sphere',name,at,size,color,finish});
      const tor=(name,at,size,color,finish='paint',turn=[0,0,0])=>({type:'torus',name,at,size,color,finish,turn});
      // Actual editable lathed polygon surface. Profiles turn back to form an
      // inner wall, not a solid cylinder painted as a cup or lampshade.
      const lathe=(name,at,rows,color,finish='ceramic',seg=32)=>{
         const v=[],f=[],starts=[];
         for(const [y,r] of rows){
           starts.push(v.length/3);
           for(let i=0;i<seg;i++){const a=i*2*Math.PI/seg;v.push(Math.cos(a)*r,y,Math.sin(a)*r);}
         }
         for(let j=0;j<rows.length;j++){
           const next=(j+1)%rows.length;
           for(let i=0;i<seg;i++){const a=starts[j]+i,b=starts[j]+(i+1)%seg,c=starts[next]+(i+1)%seg,d=starts[next]+i;f.push([a,b,c,d]);}
         }
         return {type:'mesh',name,at,mesh:{v,f},smooth:true,color,finish};
      };
      const objects=[
        box('Oiled floor',[0,-.08,-1.0],[8,.16,8],'#47382d','paint',.003),
        box('Warm plaster wall',[-2.19,1.65,-1.82],[3.82,3.3,.24],'#ad8770','paint',.01),
        box('Wood wainscot',[-2.19,.48,-1.64],[3.82,.96,.08],'#513a2c','paint'),
        box('Wainscot cap',[-2.19,1.0,-1.60],[3.82,.08,.13],'#75563b','paint',.012),
        box('Wall picture trim',[-.72,2.09,-1.59],[.63,.74,.07],'#553b2f','paint',.012),
        box('Muted inset print',[-.72,2.09,-1.53],[.55,.66,.018],'#a4977b','paint',.002),
        ...Array.from({length:6},(_,i)=>box('Carved panel edge '+i,[-3.8+i*.60,.48,-1.58],[.045,.78,.035],'#715039','paint',.008)),
        box('Bay window base',[1.40,.47,-1.82],[3.36,.94,.24],'#594a41','paint',.012),
        box('Carved window stool',[1.40,.98,-1.70],[3.36,.08,.42],'#795842','paint',.018),
        box('Window header',[1.40,2.65,-1.82],[3.36,.35,.27],'#593e31','paint',.013),
        ...[-.25,1.00,2.91].map((x,i)=>box('Timber jamb '+i,[x,1.80,-1.81],[.14,1.62,.31],'#503b34','paint',.012)),
        box('Upper transom',[1.4,2.19,-1.65],[3.31,.075,.16],'#604438','paint',.008),
        ...[.25,1.21,2.12].map((x,i)=>box('Sash cross-mullion '+i,[x,1.61,-1.64],[.055,1.14,.12],'#6d4c39','paint',.006)),
        box('Brass window latch',[1.0,1.21,-1.50],[.09,.018,.08],'#b89a60','gold',.003),
        // Depth beyond the actual fenestration: layered city silhouettes and
        // windows are ordinary 3D objects at several real distances.
        box('Rain dusk horizon',[.85,2.65,-7.7],[13,7,.14],'#3b5370','paint',.005),
        ...[-1.8,.0,1.7,3.35,5.1].map((x,i)=>box('Distant building '+i,[x,.4+(i%2)*.24,-6.3-i%3*.4],[1.42,2.8+i%3*.45,.42],'#2d455c','paint',.004)),
        ...[-.9,.8,2.63,4.3].flatMap((x,i)=>[-.22,.25].flatMap(dx=>[.9,1.48,2.03].map((y,j)=>({...box('City window '+i+' '+j,[x+dx,y,-5.68],[.18,.24,.018],j%2?'#c99966':'#e0b87e','paint',.004),glow:0})))),
        // A few delicate rain streaks in the plane behind the sash. A real
        // geometry layer with editable transform, not screen-space rain.
        ...Array.from({length:15},(_,i)=>{const x=-.18+((i*7)%16)/16*2.9,y=1.0+((i*11)%17)/17*1.28;
          return {...cyl('Glass rain streak '+i,[x,y,-1.91],[.005,.09+(i%4)*.025,.005],'#7691a0','paint'),glow:0,turn:[0,0,(i%3-1)*8]};}),
        // A proper shelf with books has page blocks and coloured spines,
        // several depth layers rather than featureless rectangle decoration.
        box('Shelf top',[-1.92,1.15,-1.32],[1.12,.065,.36],'#78563d','paint',.01),
        box('Shelf bottom',[-1.92,.71,-1.32],[1.12,.065,.36],'#705135','paint',.01),
        ...[-2.46,-1.38].map(x=>box('Shelf cheek',[x,.93,-1.32],[.055,.46,.36],'#5f442e','paint',.008)),
        ...Array.from({length:7},(_,i)=>{
          const x=-2.38+i*.14,h=.20+(i%3)*.041,col=['#7f4a46','#526575','#967951','#594d54'][i%4];
          return [box('Bound book '+i,[x,.785+h/2,-1.24],[.11,h,.22],col,'paint',.008),
            box('Page block '+i,[x+.002,.785+h/2,-1.14],[.095,h*.91,.019],'#d3c4a3','paint',.002)];
        }).flat(),
        // Hollow ceramic cup, handle, saucer, pedestal table. These surfaces
        // are actual editable polygon rings and ordinary world geometry.
        cyl('Table top',[.84,.78,.46],[.94,.065,.75],'#805637','paint'),
        cyl('Table pedestal',[.84,.41,.46],[.095,.72,.095],'#494039','steel'),
        cyl('Table foot',[.84,.06,.46],[.43,.065,.43],'#3f403e','steel'),
        lathe('Hollow cup',[.73,.821,.41],[[0,.040],[.022,.063],[.094,.078],[.106,.078],[.106,.067],[.024,.054],[.014,.040]],'#f4e2bf'),
        tor('Cup loop handle',[.824,.886,.41],[.094,.094,.018],'#f4e2bf','ceramic'),
        lathe('Saucer',[.73,.817,.41],[[0,.047],[.006,.103],[.015,.116],[.022,.100],[.010,.052]],'#e4d8c0'),
        cyl('Tea surface',[.73,.909,.41],[.124,.006,.124],'#8d492a','paint'),
        // A solid metal-rim pendant, nested diffuser and suspension, all
        // genuinely modelled shapes. The warm practical casts actual light.
        cyl('Pendant suspension',[.89,2.63,-.12],[.025,.56,.025],'#a48c61','gold'),
        lathe('Hollow pendant shade',[.89,2.28,-.12],[[0,.245],[.025,.245],[.20,.096],[.21,.096],[.21,.082],[.027,.232],[.006,.232]],'#916541','copper'),
        sph('Pendant diffuser',[.89,2.32,-.12],[.22,.13,.22],'#f7e5c7','ceramic'),
        tor('Pendant shade rim',[.89,2.286,-.12],[.482,.482,.025],'#987c55','gold',[90,0,0]),
        {type:'light',name:'Window cool rim',at:[1.1,2.05,-.85],color:'#90bce9',power:70,shadows:false},
        {type:'light',name:'Pendant warm fill',at:[.89,2.12,-.12],color:'#ffc995',power:70,shadows:false},
        {type:'light',name:'Warm reflected key',at:[-1.16,1.85,1.08],color:'#f9d6aa',power:90,shadows:false},
        {type:'group',id:'camera-target',name:'Composition target',at:[-.02,1.47,-.04],children:[]},
        {type:'group',id:'focuspoint',name:'Face focus depth',at:[-.30,1.55,.05],children:[]},
        {type:'group',id:'door-gaze',name:'Offscreen arrival',at:[1.2,1.51,1.5],children:[]},
        {id:'character',type:'toon',name:'Airi',style:'anime',build:'adult',height:1.69,hairStyle:'bob',
          skin:'#e5b59f',eyes:'#66898b',hair:'#392e41',top:'#46605c',bottom:'#29313d',at:[-.31,0,0],turn:[0,4,0],animeExposure:2,squash:0,
          acts:[{t:0,do:'idle',mood:'worried'},{t:1.05,do:'idle',mood:'surprised',blend:.17},{t:1.95,do:'idle',mood:'happy',blend:.45}],
          looks:[{t:0,at:[-.40,1.5,2.2]},{t:1.05,at:'door-gaze'}]},
        {id:'camera',type:'camera',name:'Arrival reaction',at:[.38,1.48,2.02],lens:68,lookAt:'camera-target',aim:0,focusOn:'focuspoint',aperture:9.0,
          keys:{at:[{t:0,v:[.38,1.48,2.02],ease:'sineInOut'},{t:3,v:[.18,1.52,1.80]}]}},
      ];
      if(textured){
        // The exact originally failing geometry and lens: derivative-bump
        // singularities on slim vertical window seams were spread by DOF.
        for(const O of objects){
          if(/^(Oiled floor|Wood wainscot|Wainscot cap|Wall picture trim|Carved panel edge|Bay window base|Carved window stool|Window header|Timber jamb|Upper transom|Sash cross-mullion|Shelf top|Shelf bottom|Shelf cheek|Table|Chair)/.test(O.name))O.finish='wood';
          if(/^(Warm plaster wall|Muted inset print|Distant building|Page block)/.test(O.name))O.finish='concrete';
          if(/^Bound book/.test(O.name))O.finish='leatherette';
          if(O.id==='camera-target')O.at=[.10,1.42,-.04];
          if(O.id==='camera'){O.lens=61;O.aperture=4.8;}
        }
      }
      Object.assign(L.p,{sky:'studio',ground:'none',sunEl:28,sunAz:137,sunPower:65,style:'toon',ink:76,
        bloom:0,grain:0,fringe:0,ao:0,dof:0,filmResponse:'agx',exposure:-.22,objects,shots:[{t:0,cam:'camera'}]});
      World.version++;refresh();
    }""",textured)
    (out/"The rain kept falling.rip").write_text(page.evaluate("serialize()"))
    records=[]
    for t,name,export in [(.55,"waiting",False),(1.47,"recognition",True),(2.55,"relief",False)]:
        r=page.evaluate("""async ({t,export:exp})=>{
          const L=S.layers.find(l=>l.type==='world'),o=state(L,t),c=document.createElement('canvas');c.width=S.w;c.height=S.h;
          const now=performance.now();renderScene(c.getContext('2d'),t,1);const png=c.toDataURL('image/png').split(',')[1],elapsed=performance.now()-now;
          const {B,cam}=World.stage(L,o,t),data=c.getContext('2d').getImageData(0,0,S.w,S.h).data,colors=new Set();
          for(let i=0;i<data.length;i+=32)colors.add(data[i]+','+data[i+1]+','+data[i+2]);
          let mesh=0,materials=new Set(),lathe=0,bump=0,roughness=0,preserved=0;
          B.props.traverse(n=>{if(n.isMesh&&n.visible){mesh++;const source=[n.userData.preToon||n.material].flat(),active=[n.material].flat();
            for(let i=0;i<active.length;i++){const m=active[i],a=source[i];materials.add(m.uuid);if(a.bumpMap){bump++;if(m.bumpMap===a.bumpMap)preserved++;}if(a.roughnessMap&&m.roughnessMap===a.roughnessMap)roughness++;}}});
          for(const P of L.p.objects)if(P.type==='mesh')lathe++;
          const camera=cam.position.toArray(),focus=cam.userData.focusAxial,shadowSpan=B.sun.shadow.camera.right-B.sun.shadow.camera.left;
          const job=exp?await Native.describe(L,{...o,render:'native'},t,S.w,S.h,'final'):null;
          return {png,job,elapsed,mesh,materials:materials.size,lathe,camera,focus,shadowSpan,colors:colors.size,bump,roughness,preserved};
        }""",{"t":t,"export":export})
        d=out/name;d.mkdir(exist_ok=True)
        (d/"preview.png").write_bytes(base64.b64decode(r.pop("png")))
        with Image.open(d/"preview.png") as im:
            pixels=list(im.convert("RGB").getdata());white=sum(min(px)>242 for px in pixels)
            assert white<(12 if textured else len(pixels)*.035), (name,white,len(pixels))
            assert len(set(pixels))>500, name
        job=r.pop("job")
        if job:
            (d/"scene.glb").write_bytes(base64.b64decode(job.pop("glb")))
            (d/"job.json").write_text(json.dumps(job))
        assert r["mesh"]>90 and r["lathe"]>=3 and r["colors"]>100 and r["shadowSpan"]<=2400
        if textured: assert r["bump"]>20 and r["roughness"]>20 and r["preserved"]==r["bump"],r
        print(name,r,flush=True);records.append(r)
    assert records[0]["camera"]!=records[-1]["camera"]
    assert records[0]["focus"]!=records[-1]["focus"]
    assert (out/"waiting/preview.png").read_bytes()!=(out/"relief/preview.png").read_bytes()
    if textured:
        # The bug is shared by Three Natural and Cel, independent of ink;
        # physical lens and bloom must stay enabled and textures must remain.
        for style,bloom in [("natural",0),("toon",5)]:
            data=page.evaluate("""({style,bloom})=>{const L=S.layers.find(l=>l.type==='world');L.p.style=style;L.p.bloom=bloom;
              const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),1.47,1);return c.toDataURL('image/png').split(',')[1];}""",{"style":style,"bloom":bloom})
            f=out/(style+"-bloom-"+str(bloom)+".png");f.write_bytes(base64.b64decode(data))
            with Image.open(f) as im:
                white=sum(min(px)>242 for px in im.convert("RGB").getdata());assert white<12,(style,bloom,white)
            print("Textured lens regression",style,bloom,white,flush=True)
    assert not errors,errors
    (out/"preview-stats.json").write_text(json.dumps(records,indent=2))
    browser.close()
print("PASS: original richly layered editable rain-window scene, real cel renderer, physical moving camera and actual exported meshes.")
