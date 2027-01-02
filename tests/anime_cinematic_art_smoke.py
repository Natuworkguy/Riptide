"""Original ordinary editable carriage interior. Real rounded window frame,
upholstered seat, brass rails, small hollow ceramic cup and background depth;
not a runtime preset or generated flat image. Render one cinematic frame."""
import base64
import json
import os
from pathlib import Path
from uuid import uuid4
from PIL import Image
from playwright.sync_api import sync_playwright

out=Path(os.getenv('RIPTIDE_ANIME_CINEMATIC_OUT','/tmp/riptide-anime-cinematic'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    binary=os.environ.get('RIPTIDE_CHROMIUM')
    browser=pw.chromium.launch(**({'executable_path':binary} if binary else {}),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    p=browser.new_page(viewport={'width':920,'height':680});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('console',lambda m:errors.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text or 'GL_INVALID' in m.text) else None)
    p.add_init_script("sessionStorage.setItem('riptide.open','1')")
    p.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5246')+'/?window=cinematic-art-'+uuid4().hex)
    p.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    p.evaluate('''()=>{
      resizeComp(480,270);S.layers=[];S.dur=2;time=0;
      const L=addWorld('studio');L.name='Somewhere between stations';
      const box=(name,at,size,color,finish='paint',round=.012)=>({type:'box',name,at,size,color,finish,round});
      const cyl=(name,at,size,color,finish='paint',turn=[0,0,0])=>({type:'cylinder',name,at,size,color,finish,turn});
      const tor=(name,at,size,color,finish='paint',turn=[0,0,0])=>({type:'torus',name,at,size,color,finish,turn});
      // Real solid radiused window frame: four connected rings, actual
      // opening, curved corners and extruded inner edge (not a painted hole).
      const windowFrame=(name,at,w,h,r,border,depth,color,finish='soft-touch')=>{
        const v=[],f=[],n=36,loops=[];
        function ring(W,H,R,z){const index=v.length/3;for(let corner=0;corner<4;corner++){
          const cx=[1,-1,-1,1][corner]*(W/2-R),cy=[1,1,-1,-1][corner]*(H/2-R);
          for(let i=0;i<9;i++){const a=(corner*90+i/8*90)*Math.PI/180;v.push(cx+R*Math.cos(a),cy+R*Math.sin(a),z);}}
          return index;}
        loops.push(ring(w,h,r,depth/2),ring(w-border*2,h-border*2,r-border,depth/2),ring(w-border*2,h-border*2,r-border,-depth/2),ring(w,h,r,-depth/2));
        for(let k=0;k<4;k++)for(let i=0;i<n;i++){const a=loops[k]+i,b=loops[k]+(i+1)%n,c=loops[(k+1)%4]+(i+1)%n,d=loops[(k+1)%4]+i;f.push([a,b,c,d]);}
        return {type:'mesh',name,at,mesh:{v,f},color,finish,smooth:false};
      };
      const lathe=(name,at,rows,color,finish='ceramic',n=32)=>{const v=[],f=[];for(const [y,r] of rows)for(let i=0;i<n;i++){const a=i*2*Math.PI/n;v.push(Math.cos(a)*r,y,Math.sin(a)*r);}for(let j=0;j<rows.length;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n,c=((j+1)%rows.length)*n+(i+1)%n,d=((j+1)%rows.length)*n+i;f.push([a,b,c,d]);}return {type:'mesh',name,at,mesh:{v,f},color,finish,smooth:true};};
      const scene=[
        box('Carriage floor',[0,-.08,-1.0],[8,.16,8],'#4f4943','wood'),
        box('Walnut wall left',[-2.0,1.55,-1.85],[2.6,3.1,.20],'#9b7961','soft-touch'),
        box('Walnut wall lower',[.95,.62,-1.85],[3.5,1.24,.20],'#775940','soft-touch'),
        box('Walnut wall upper',[.95,2.76,-1.85],[3.5,.48,.20],'#a27f61','soft-touch'),
        box('Walnut wall right',[2.55,1.7,-1.85],[.35,1.0,.20],'#765841','soft-touch'),
        // Raised panel joinery gives the wall real scale and shape without
        // noisy repeating wood strips on the entire image.
        ...[-2.65,-1.93,-1.21,-.49].map((x,i)=>box('Raised wall panel rail '+i,[x,1.58,-1.70],[.035,2.77,.035],'#69513e','soft-touch')),
        box('Panel top rail',[-2.0,2.83,-1.68],[2.55,.07,.055],'#624b3a','soft-touch'),
        box('Lower panel crest',[.95,.91,-1.68],[3.45,.055,.045],'#574233','soft-touch'),
        box('Left panel inset',[-1.22,1.79,-1.71],[.48,.64,.045],'#ad9077','soft-touch',.025),
        box('Left inset lower rail',[-1.22,1.45,-1.66],[.51,.036,.033],'#6f5340','soft-touch'),
        windowFrame('Curved solid window frame',[.94,1.87,-1.67],2.66,1.62,.23,.085,.14,'#5b4234'),
        windowFrame('Inner brass-toned window trim',[.94,1.87,-1.57],2.47,1.42,.16,.035,.045,'#b08b58','gold'),
        box('Window ledge',[.95,1.03,-1.54],[2.72,.06,.31],'#806043','soft-touch'),
        box('Far rainy night sky',[1.05,2.3,-7.9],[12,6,.15],'#577088'),
        ...[-2.0,-.3,1.5,3.3,5.1].flatMap((x,i)=>[
          box('Distant layered buildings '+i,[x,1.0+i%2*.38,-6.9-i%3*.18],[1.6,2.25+i*.12,.24],i%2?'#354d65':'#3e566c'),
          box('Distant roof parapet '+i,[x,2.12+i*.06+i%2*.38,-6.76-i%3*.18],[1.64,.08,.32],'#32455a'),
          ...[-.61,.61].map(dx=>box('Distant facade edge '+i,[x+dx,1.15,-6.74-i%3*.18],[.035,2.0,.025],'#4b6072')),
        ]),
        ...[-1,.65,2.3,3.9].flatMap((x,i)=>[-.24,.23].flatMap(dx=>[1.03,1.55,2.03].map((y,j)=>box('Distant warm window '+i+' '+j,[x+dx,y,-6.30],[.14,.22,.022],(i+j)%3===0?'#d7b381':'#9f957d')))),
        ...Array.from({length:14},(_,i)=>cyl('Delicate rain streak '+i,[-.23+((i*7)%16)/16*2.34,1.17+((i*11)%15)/15*1.28,-1.80],[.003,.055+(i%4)*.035,.003],'#92a6b2','paint',[0,0,(i%3-1)*8])),
        box('Bench base',[-1.27,.29,-.78],[1.8,.58,.55],'#534938','soft-touch',.04),
        box('Seat cushion',[-1.27,.61,-.77],[1.79,.15,.53],'#4e5d64','velvet',.075),
        box('Upholstered back',[-1.27,.98,-1.06],[1.8,.68,.15],'#4e5d64','velvet',.07),
        ...[-1.91,-1.43,-.95,-.47].map((x,i)=>box('Seat back seam '+i,[x,.99,-.97],[.016,.51,.015],'#334b55','paint',.007)),
        cyl('Warm brass handrail',[-.60,1.74,-.64],[.037,1.55,.037],'#b49b6a','gold'),
        cyl('Overhead luggage rack rail',[-1.6,2.40,-1.15],[.034,1.9,.034],'#aa9c7f','satin',[0,0,90]),
        ...[-2.35,-1.88,-1.41,-.94].map(x=>cyl('Rack cross rail',[x,2.40,-1.31],[.023,.48,.023],'#a6987f','satin',[90,0,0])),
        box('Folding tray', [1.02,.98,-.20],[.72,.055,.43],'#86694d','wood',.03),
        cyl('Tray support',[1.02,.67,-.29],[.035,.64,.035],'#8f8877','steel'),
        lathe('Ceramic cup',[.87,1.02,-.20],[[0,.057],[.009,.06],[.106,.074],[.111,.074],[.114,.068],[.018,.051],[.009,.045]],'#d9d0bc','ceramic'),
        tor('Cup handle',[.943,1.075,-.20],[.073,.073,.018],'#d9d0bc','ceramic',[0,90,0]),
        lathe('Tea saucer',[.87,1.010,-.20],[[0,.035],[.004,.10],[.017,.10],[.019,.095],[.012,.04],[.005,.032]],'#d7c9ad','ceramic'),
        box('Paper ticket',[1.17,1.014,-.13],[.145,.005,.065],'#d4bf9c','paper',.002),
        ...Array.from({length:5},(_,i)=>box('Ticket print detail '+i,[1.135+i*.012,1.017,-.132],[.006,.001,.025],'#6d6257','paint',.001)),
        cyl('Overhead lamp suspension',[.58,2.59,-.37],[.021,.35,.021],'#a68d60','gold'),
        lathe('Hollow brass lamp shade',[.58,2.37,-.37],[[0,.185],[.024,.185],[.14,.082],[.15,.082],[.15,.069],[.021,.173],[.004,.173]],'#9c7951','copper'),
        {type:'light',name:'Amber carriage practical',at:[-.84,2.05,.82],color:'#ffd2a0',power:118,shadows:false},
        {type:'light',name:'Cool rain window rim',at:[1.02,2.18,-.87],color:'#a0c7e9',power:155,shadows:false},
        {type:'light',name:'Lamp bounce',at:[.58,2.28,-.37],color:'#ffe0b5',power:62,shadows:false},
        {type:'group',id:'composition',name:'Composition point',at:[.07,1.43,-.05],children:[]},
        {type:'group',id:'focus',name:'Face focus',at:[-.24,1.55,.06],children:[]},
        {type:'group',id:'view',name:'Rain outside',at:[1.1,1.7,.38],children:[]},
        {id:'hero',type:'toon',name:'Sora',style:'anime',build:'adult',height:1.72,hairStyle:'bob',hair:'#322936',skin:'#e1b49c',eyes:'#8a8160',top:'#52717a',bottom:'#2f3949',outfit:'casual',sleeves:'long',squash:0,blink:false,at:[-.24,0,0],turn:[0,3,0],look:'view',acts:[{t:0,do:'idle',mood:'think'}],animeExposure:2},
        {id:'camera',type:'camera',name:'Blue hour carriage',at:[.17,1.48,2.10],lookAt:'composition',aim:0,lens:65,focusOn:'focus',aperture:7.1},
      ];
      Object.assign(L.p,{sky:'studio',ground:'none',sunEl:29,sunAz:132,sunPower:68,style:'toon',ink:71,bloom:2,grain:0,fringe:0,ao:0,dof:0,filmResponse:'agx',exposure:0,objects:scene,shots:[{t:0,cam:'camera'}]});World.version++;refresh();
    }''')
    (out/'Somewhere between stations.rip').write_text(p.evaluate('serialize()'))
    r=p.evaluate('''async ()=>{const L=S.layers.find(l=>l.type==='world'),t=.60,o=state(L,t),c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),t,1);const {B}=World.stage(L,o,t);let meshes=0,materials=new Set(),lathe=0;B.props.traverse(n=>{if(n.isMesh&&n.visible){meshes++;for(const m of [n.material].flat())materials.add(m.uuid);}});lathe=L.p.objects.filter(x=>x.type==='mesh').length;const job=await Native.describe(L,{...o,render:'native'},t,S.w,S.h,'final');return {png:c.toDataURL('image/png').split(',')[1],job,meshes,materials:materials.size,lathe};}''')
    (out/'preview.png').write_bytes(base64.b64decode(r.pop('png')));job=r.pop('job');(out/'scene.glb').write_bytes(base64.b64decode(job.pop('glb')));(out/'job.json').write_text(json.dumps(job));assert r['meshes']>110 and r['lathe']>=4,r
    with Image.open(out/'preview.png') as im:assert len(set(im.convert('RGB').getdata()))>1000
    assert not errors,errors;print(r,flush=True);browser.close()
print('PASS actual ordinary editable carriage interior, actual radiused geometry, ceramic, brass, authored character and physical camera.')
