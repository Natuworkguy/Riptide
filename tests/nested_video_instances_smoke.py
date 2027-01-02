"""Two placements of one editable sequence must film distinct footage in-points."""
import base64,os,subprocess
from playwright.sync_api import sync_playwright


def footage():
    raw=subprocess.check_output(['ffmpeg','-v','error','-f','lavfi','-i','color=red:s=320x180:r=10:d=2','-f','lavfi','-i','color=blue:s=320x180:r=10:d=2','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0','-c:v','libvpx','-f','webm','-'])
    return 'data:video/webm;base64,'+base64.b64encode(raw).decode()


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1');")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=nested-video-instances',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    page.evaluate('''async src=>{resizeComp(320,180);S.dur=4;const f=new File([await(await fetch(src)).blob()],'Original red and blue.webm',{type:'video/webm'});const [v]=await addAssets([f]);addImageLayer(v);
      window.__source=Pages.current().id;window.__vid=v;window.__direct=S.layers[0].id;window.__actual=async(t,x)=>{await seekVideos(t);const cv=document.createElement('canvas');cv.width=S.w;cv.height=S.h;const g=cv.getContext('2d');renderScene(g,t,1,{frame:true});return [...g.getImageData(x,90,1,1).data]};}''',footage())
    page.wait_for_function('VEL[__direct]?.readyState>=2',timeout=60000)
    first=page.evaluate('__actual(.2,160)');second=page.evaluate('__actual(2.4,160)');print('Single direct source frames',first,second,flush=True)
    assert first[0]>200 and first[2]<50 and second[2]>200 and second[0]<50,(first,second)
    page.evaluate('''()=>{Pages.add({name:'Two offsets',width:640,height:180,duration:4});
      const a=Nest.place(__source,0),b=Nest.place(__source,0);Object.assign(a.p,{x:160,y:90,w:320,h:180,pageIn:0});Object.assign(b.p,{x:480,y:90,w:320,h:180,pageIn:2.2});window.__a=a.id;window.__b=b.id;refresh();
      window.__draw=t=>{const cv=document.createElement('canvas');cv.width=S.w;cv.height=S.h;const g=cv.getContext('2d');renderScene(g,t,1,{frame:true});return {left:[...g.getImageData(160,90,1,1).data],right:[...g.getImageData(480,90,1,1).data],decoders:Object.values(VEL).map(v=>({t:v.currentTime,ready:v.readyState}))};};window.__pixels=async t=>{await seekVideos(t);return __draw(t);};window.__nested=()=>Object.entries(VEL).filter(([k])=>k.startsWith('nest:')).map(([,v])=>v);}''')
    out=page.evaluate('__pixels(.2)')
    print('Actual two-in-point export frame',out,flush=True)
    assert out['left'][0]>200 and out['left'][2]<50 and out['right'][2]>200 and out['right'][0]<50,out
    assert len(out['decoders'])==3 and all(d['ready']>=2 for d in out['decoders']),out
    print('PASS: actual differently timed nested footage rendered red/blue simultaneously',flush=True)
    page.evaluate('seek(.2)')
    page.wait_for_function('()=>{const p=__draw(.2);return p.left[0]>200&&p.right[2]>200}',timeout=60000)
    page.locator('#play').dispatch_event('click')
    page.wait_for_function('()=>{const a=__nested();return playing&&a.length===2&&a.every(v=>!v.paused&&v.muted)&&Math.abs(Math.abs(a[0].currentTime-a[1].currentTime)-2.2)<.2}',timeout=20000)
    page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    print('PASS: both real nested preview decoders play silently and independently with distinct media clocks',flush=True)
    page.evaluate('''()=>{window.__previous=__nested().sort((a,b)=>a.currentTime-b.currentTime);window.__beforeBlob=VBLOB[__vid];window.__beforeURL=VURL[__vid];setSelection([__b]);removeLayer();}''')
    assert page.evaluate('''()=>__nested().length===1 && __previous[1].paused && !__previous[1].getAttribute('src') && VBLOB[__vid]===__beforeBlob && VURL[__vid]===__beforeURL''')
    page.locator('#undo').dispatch_event('click');out=page.evaluate('__pixels(.2)')
    assert out['left'][0]>200 and out['right'][2]>200,out
    print('PASS: removing the second placement disposes only its decoder, source Blob/URL identical; Undo restores correct two-frame render',flush=True)
    assert not errors,errors
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
