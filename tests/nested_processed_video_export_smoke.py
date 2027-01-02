"""Cold-cache nested exports must prepare authored video effects before filming."""
import base64, os, subprocess, io
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from nested_video_instances_smoke import footage


def noisy_footage():
    raw=subprocess.check_output(['ffmpeg','-v','error','-f','lavfi','-i','color=gray:s=320x180:r=10:d=2','-vf','noise=alls=26:allf=t+u:all_seed=17','-c:v','libvpx','-crf','6','-b:v','1M','-f','webm','-'])
    return 'data:video/webm;base64,'+base64.b64encode(raw).decode()


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1');")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=nested-processed-video',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    print('Editor ready',flush=True)
    page.evaluate('''async src=>{resizeComp(320,180);S.dur=4;const files=await Promise.all(src.map(async(x,i)=>new File([await(await fetch(x)).blob()],i?'Original noise.webm':'Original red and blue.webm',{type:'video/webm'})));const [v,n]=await addAssets(files);window.__media=[v,n];for(const id of [v,n])S.assets[id].tgrid={dur:.1,b:0};addImageLayer(v);const l=S.layers.at(-1);window.__source=Pages.current().id;window.__layer=l.id;
      window.__frame=async t=>{time=t;await seekVideos(t);const cv=document.createElement('canvas');cv.width=S.w;cv.height=S.h;const g=cv.getContext('2d');renderScene(g,t,1,{frame:true});return {center:[...g.getImageData(160,90,1,1).data],png:cv.toDataURL()}};}''',[footage(),noisy_footage()])
    print('Fixtures imported',flush=True)
    for mode,t in [('blend',1.95),('flow',1.95),('nr',.55),('cut',2.1)]:
        page.evaluate('''mode=>{Pages.open(__source);Tween.clear();TimeNR.clear();
          const a=S.layers.find(l=>l.id===__layer);S.layers=[a];a.p.asset=mode==='nr'?__media[1]:__media[0];a.p.tween='none';a.p.tnr=0;a.in=0;a.out=4;a.p.vin=0;Object.assign(a.p,{x:160,y:90,w:320,h:180});delete a.tin;delete a.tout;
          if(mode==='cut'){a.out=2;const b=makeLayer('video',{...a.p,vin:2},'Blue second clip');b.in=2;b.out=4;}
          window.__setEffect=(layers,on)=>{layers[0].p.tween=on&&(mode==='blend'||mode==='flow')?mode:'none';layers[0].p.tnr=on&&mode==='nr'?100:0;layers[0].p.tnrSpan=1;layers[0].p.tnrMotion=20;
            if(mode==='cut'){if(on)layers[1].tin={kind:'smooth',dur:.2,dir:'left'};else delete layers[1].tin;}};
          __setEffect(S.layers,false);refresh();}''',mode)
        print(mode,'configured',flush=True)
        raw=page.evaluate('__frame',t)
        page.evaluate('''()=>{__setEffect(S.layers,true);Tween.clear();TimeNR.clear();}''')
        direct=page.evaluate('__frame',t)
        print(mode,'raw',raw['center'],'direct processed',direct['center'],flush=True)
        assert direct['png']!=raw['png'],(mode,'effect must visibly change rendered frame')
        page.evaluate('''mode=>{__setEffect(S.layers,false);Tween.clear();TimeNR.clear();
          Pages.add({name:'Nested '+mode,width:320,height:180,duration:4});Nest.place(__source,0);
          Tween.clear();TimeNR.clear();__setEffect(Pages.list().find(p=>p.id===__source).data.layers,true);}''',mode)
        nested=page.evaluate('__frame',t)
        print(mode,'cold nested actual',nested['center'],flush=True)
        a,b=[Image.open(io.BytesIO(base64.b64decode(x['png'].split(',')[1]))).convert('RGB') for x in (direct,nested)]
        diff=ImageChops.difference(a,b);print(mode,'pixel difference bbox',diff.getbbox(),flush=True)
        assert not diff.getbbox(),(mode,direct['center'],nested['center'])
        print('PASS:',mode,'cold nested actual entire rendered RGB is pixel-identical to direct effect',flush=True)
    assert not errors,errors
    page.close()


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
