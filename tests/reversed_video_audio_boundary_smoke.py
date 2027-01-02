"""Reverse footage must not lose all audio when its stream is shorter than the picture."""
import os,base64,subprocess
from playwright.sync_api import sync_playwright


def media(seconds):
    raw=subprocess.check_output(['ffmpeg','-v','error','-f','lavfi','-i','color=0x256d91:s=160x90:r=10:d=4','-f','lavfi','-i',f'sine=frequency=440:sample_rate=48000:duration={seconds}','-c:v','libvpx','-c:a','libopus','-f','webm','-'])
    return 'data:video/webm;base64,'+base64.b64encode(raw).decode()


def run_case(browser,seconds,grouped):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1');")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+f'?window=reverse-boundary-{seconds}-{grouped}',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    info=page.evaluate('''async ([src,group])=>{resizeComp(320,180);S.dur=4;const f=new File([await(await fetch(src)).blob()],'Original unequal length streams.webm',{type:'video/webm'});const [v]=await addAssets([f]);addImageLayer(v);const L=S.layers.at(-1);L.out=4;window.__v=v;window.__source=Pages.current().id;
      if(group){setSelection([L.id]);groupSelection();cur().keys.gtime=[{t:0,v:4,ease:group==='ease'?'easeInOut':'linear'},{t:4,v:0,ease:'linear'}];}else L.p.reverse=true;refresh();
      window.__rms=(b,a,z)=>{if(!b)return 0;const x=b.getChannelData(0),sr=b.sampleRate;let q=0,n=0;for(let i=Math.floor(a*sr);i<Math.min(x.length,Math.floor(z*sr));i++){q+=x[i]*x[i];n++}return Math.sqrt(q/Math.max(n,1));};
      window.__measure=b=>{let first=null;if(b){const x=b.getChannelData(0);for(let i=0;i<x.length;i++)if(Math.abs(x[i])>1e-4){first=i/b.sampleRate;break;}}return {early:__rms(b,.1,.5),before:__rms(b,1.2,1.7),after:__rms(b,2.3,3.3),tail:__rms(b,3.4,3.9),first};};
      window.__delta=(a,b)=>{if(!a||!b||a.length!==b.length||a.numberOfChannels!==b.numberOfChannels)return null;let d=0;for(let c=0;c<a.numberOfChannels;c++){const x=a.getChannelData(c),y=b.getChannelData(c);for(let i=0;i<x.length;i++)d=Math.max(d,Math.abs(x[i]-y[i]))}return d};
      const raw=await clipSound(v);window.__direct=await mixBuffer(0,4);return {decoded:raw.duration,video:S.assets[v].dur,direct:__measure(__direct)};}''',[media(seconds),grouped])
    page.evaluate('Pages.add({name:"Outer",duration:4});Nest.place(__source,0)')
    out=page.evaluate('''async()=>{const b=await Nest.soundOf(Pages.list().find(p=>p.id===__source)),ctx=new OfflineAudioContext(2,44100*4,44100);await Nest.mixInto(ctx,0,4);const outer=await ctx.startRendering();return {nested:__measure(b),outer:__measure(outer),delta:__delta(__direct,b),outerDelta:__delta(__direct,outer)};}''')
    print('Actual original stream durations and PCM',seconds,grouped,info,out,flush=True)
    for result in [info['direct'],out['nested'],out['outer']]:
        assert result['after']>.01 and result['tail']>.01,result
        if seconds==2: assert result['early']<1e-6 and result['before']<1e-6 and abs(result['first']-2)<.02,result
        else: assert result['early']>.01,result
    assert out['delta'] is not None and out['delta']<1e-6 and out['outerDelta'] is not None and out['outerDelta']<1e-6,out
    assert not errors,errors
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:
            for args in [(4,True),(2,False),(2,True),(2,'ease')]:run_case(browser,*args)
            print('PASS: full reverse and partial shorter audio lead-in retain valid soundtrack, exact direct/nested/outer PCM',flush=True)
        finally:browser.close()
