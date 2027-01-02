"""Actual video audio inside a retimed group remains in sync when sequence is nested."""
import os,base64,subprocess
from playwright.sync_api import sync_playwright


def media():
    raw=subprocess.check_output(['ffmpeg','-v','error','-f','lavfi','-i','color=0x256d91:s=160x90:r=10:d=4','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2','-f','lavfi','-i','sine=frequency=880:sample_rate=48000:duration=2','-filter_complex','[1:a][2:a]concat=n=2:v=0:a=1[a]','-map','0:v','-map','[a]','-c:v','libvpx','-c:a','libopus','-shortest','-f','webm','-'])
    return 'data:video/webm;base64,'+base64.b64encode(raw).decode()


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1');")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=nested-group-video-audio',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    page.evaluate('''async src=>{resizeComp(320,180);S.dur=4;const f=new File([await(await fetch(src)).blob()],'Original two-tone video.webm',{type:'video/webm'});const [v]=await addAssets([f]);addImageLayer(v);S.layers.at(-1).p.apan=40;setSelection([S.layers.at(-1).id]);groupSelection();cur().p.gspeed=50;window.__g=cur().id;window.__source=Pages.current().id;refresh();
      window.__freq=b=>{if(!b)return 0;const a=b.getChannelData(0),sr=b.sampleRate,i0=Math.floor(2.1*sr),i1=Math.min(a.length,Math.floor(2.6*sr)),p={};let en=0;for(let i=i0;i<i1;i++)en+=a[i]*a[i];if(en<1e-8)return 0;for(const f of [110,220,440,880,1760]){let re=0,im=0;for(let i=i0;i<i1;i++){const t=2*Math.PI*f*i/sr;re+=a[i]*Math.cos(t);im+=a[i]*Math.sin(t)}p[f]=re*re+im*im}return +Object.keys(p).sort((a,b)=>p[b]-p[a])[0];};
      window.__nestBuffer=async()=>{const c=new OfflineAudioContext(2,44100*4,44100);await Nest.mixInto(c,0,4);return c.startRendering()};window.__compare=(a,b)=>{if(!a||!b||a.length!==b.length||a.numberOfChannels!==b.numberOfChannels)return null;let max=0;for(let c=0;c<a.numberOfChannels;c++){const x=a.getChannelData(c),y=b.getChannelData(c);for(let i=0;i<x.length;i++)max=Math.max(max,Math.abs(x[i]-y[i]))}return max};}''',media())
    direct=page.evaluate('async()=>{window.__direct=await mixBuffer(0,4);return __freq(__direct)}');assert direct==220,direct
    page.evaluate('window.__outer=Pages.add({name:"Outer",duration:4}).id;Nest.place(__source,0)')
    nested=page.evaluate('async()=>{window.__nested=await Nest.soundOf(Pages.list().find(p=>p.id===__source));return __freq(__nested)}');outer=page.evaluate('async()=>{window.__outerBuf=await __nestBuffer();return __freq(__outerBuf)}')
    print('Actual video audio direct half-speed group',direct,'nested PCM',nested,'outer export',outer,flush=True)
    assert nested==direct and outer==direct,(direct,nested,outer)
    delta=page.evaluate('({nested:__compare(__direct,__nested),outer:__compare(__direct,__outerBuf)})');print('Actual max full stereo sample difference',delta,flush=True)
    assert delta['nested'] is not None and delta['nested']<1e-6 and delta['outer'] is not None and delta['outer']<1e-6,delta
    print('PASS: grouped footage audio remains sample-identical through nesting and outer export including actual pan',flush=True)
    page.evaluate('Pages.open(__source);S.layers.find(l=>l.id===__g).p.gspeed=100;refresh()')
    direct=page.evaluate('async()=>{window.__direct=await mixBuffer(0,4);return __freq(__direct)}');assert direct==880,direct
    page.evaluate('Pages.open(__outer)');changed=page.evaluate('async()=>{const b=await Nest.soundOf(Pages.list().find(p=>p.id===__source));return {freq:__freq(b),delta:__compare(__direct,b)}}')
    assert changed['freq']==880 and changed['delta'] is not None and changed['delta']<1e-6,changed
    print('PASS: hidden grouped source speed edit refreshes actual cached PCM',flush=True)
    page.evaluate('''()=>{Pages.open(__source);const G=S.layers.find(l=>l.id===__g);G.keys.gtime=[{t:0,v:3.8,ease:'linear'},{t:3.8,v:0,ease:'linear'}];refresh()}''')
    direct=page.evaluate('async()=>{window.__direct=await mixBuffer(0,4);return __freq(__direct)}');assert direct==440,direct
    page.evaluate('Pages.open(__outer)');reverse=page.evaluate('async()=>{const b=await Nest.soundOf(Pages.list().find(p=>p.id===__source));return {freq:__freq(b),delta:__compare(__direct,b),outer:__freq(await __nestBuffer())}}')
    assert reverse['freq']==440 and reverse['outer']==440 and reverse['delta'] is not None and reverse['delta']<1e-6,reverse
    print('PASS: keyed reverse grouped video source remains sample-identical in nested PCM',flush=True)
    page.evaluate('''()=>{Pages.open(__source);const G=S.layers.find(l=>l.id===__g);delete G.keys.gtime;G.p.gspeed=0;G.p.gstart=2.4;refresh()}''')
    assert page.evaluate('async()=>__freq(await mixBuffer(0,4))')==0
    page.evaluate('Pages.open(__outer)');assert page.evaluate('async()=>__freq(await Nest.soundOf(Pages.list().find(p=>p.id===__source)))')==0
    assert page.evaluate('async()=>__freq(await __nestBuffer())')==0
    print('PASS: frozen grouped source video is silent in direct, nested and outer mix',flush=True)
    assert not errors,errors
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
