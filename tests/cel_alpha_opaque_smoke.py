"""Matched actual opaque anime Cel frames from baseline and fixed engines.
No alpha-card variants should alter normal/depth shading or ink."""
import base64,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from uuid import uuid4
from PIL import Image
out=Path(os.getenv('RIPTIDE_CEL_OPAQUE_OUT','/tmp/riptide-cel-alpha-opaque'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM','/tmp/chromium'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1200,'height':800});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    saved=os.getenv('RIPTIDE_CEL_OPAQUE_BASELINE_PNG')
    files=[Path(saved)] if saved else []
    engines=[('fixed',os.environ['RIPTIDE_CEL_FIXED_URL'])] if saved else [('baseline',os.environ['RIPTIDE_CEL_BASELINE_URL']),('fixed',os.environ['RIPTIDE_CEL_FIXED_URL'])]
    for name,url in engines:
        page.goto(url+'/?window=opaque-'+uuid4().hex)
        page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
        r=page.evaluate("""()=>{
          resizeComp(320,240);S.layers=[];S.dur=2;time=.5;
          const L=addWorld('studio');Object.assign(L.p,{sky:'studio',ground:'none',style:'toon',ink:80,bloom:0,grain:0,fringe:0,filmResponse:'agx',sunPower:100,
          objects:[{type:'toon',id:'opaque',style:'anime',build:'adult',height:1.7,hairStyle:'bob',hair:'#392c3f',skin:'#e5b39c',eyes:'#98704c',top:'#334946',bottom:'#263248',at:[0,0,0],blink:'off',acts:[{t:0,do:'idle',mood:'neutral'}]},
          {type:'group',id:'target',at:[0,1.48,0],children:[]},
          {type:'camera',id:'cam',at:[.22,1.54,2.1],lookAt:'target',aim:0,lens:55,focus:2.1,dof:0}],shots:[{t:0,cam:'cam'}]});World.version++;refresh();
          const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),.5,1);
          const {B}=World.stage(L,state(L,.5),.5);let masks=0,meshes=0;B.props.traverse(n=>{if(n.isMesh){meshes++;for(const m of Array.isArray(n.material)?n.material:[n.material])if(m.alphaTest>0)masks++;}});
          return {png:c.toDataURL('image/png').split(',')[1],masks,meshes};
        }""")
        assert not r['masks'] and r['meshes']>50,r
        path=out/(name+'.png');path.write_bytes(base64.b64decode(r['png']));files.append(path)
    with Image.open(files[0]) as a,Image.open(files[1]) as b:
        drift=[max(abs(x-y) for x,y in zip(i,j)) for i,j in zip(a.convert('RGB').getdata(),b.convert('RGB').getdata())]
    # A new headless context can have subpixel shadow quantization drift
    # even on the same engine. Bound it tightly; a shifted ink contour or
    # material change would be much larger.
    metric={'max8bit':max(drift),'mean8bit':sum(drift)/len(drift),'changed':sum(d>0 for d in drift),'over5':sum(d>5 for d in drift)}
    print('Matched opaque anime Cel frame',metric,flush=True)
    assert metric['max8bit']<=5 and metric['mean8bit']<.05,metric
    assert not errors,errors
    print('PASS matched actual opaque anime Cel frames within tight cross-context quantization bound',flush=True)
    browser.close()
