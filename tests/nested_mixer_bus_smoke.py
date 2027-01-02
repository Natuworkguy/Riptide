"""A nested sequence must not leak audio intentionally muted in its own mixer bus."""
import os
from playwright.sync_api import sync_playwright
from audio_cache_ownership_smoke import tone
from nested_group_video_audio_smoke import media


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');window.__audioEls=[];const A=window.Audio;window.Audio=function(...a){const el=new A(...a);__audioEls.push(el);return el};window.Audio.prototype=A.prototype;
      window.__files=[];window.__handle={name:'Mixer bus.rip',getFile:async()=>new File([__files.at(-1)],'Mixer bus.rip'),createWritable:async()=>{let data;return{write:async v=>{data=v},close:async()=>{__files.push(data)},abort:async()=>{}}}};window.showSaveFilePicker=async()=>__handle;window.showOpenFilePicker=async()=>[__handle];""")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=nested-bus',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    page.evaluate('''async ([a,b])=>{resizeComp(320,180);S.dur=2;await addSound('Original tone1',a,0);await addSound('Original tone2',b,0);window.__source=Pages.current().id;window.__bus='b-source';S.buses=[{kind:'bus',id:__bus,name:'Source mixer',volume:.25,muted:false}];for(const T of tracks())T.bus=__bus;refresh();
      window.__rms=b=>{if(!b)return 0;const a=b.getChannelData(0);let en=0;for(let i=0;i<a.length;i++)en+=a[i]*a[i];return Math.sqrt(en/a.length)};window.__delta=(a,b)=>{if(!a||!b||a.length!==b.length||a.numberOfChannels!==b.numberOfChannels)return null;let d=0;for(let c=0;c<a.numberOfChannels;c++){const x=a.getChannelData(c),y=b.getChannelData(c);for(let i=0;i<x.length;i++)d=Math.max(d,Math.abs(x[i]-y[i]))}return d};
      window.__direct=await mixBuffer(0,2);window.__outer=Pages.add({name:'Outer'}).id;S.buses=[{kind:'bus',id:__bus,name:'Unrelated same-ID outer mixer',volume:1,muted:false}];Nest.place(__source,0);window.__actual=async()=>{const b=await Nest.soundOf(Pages.list().find(p=>p.id===__source)),ctx=new OfflineAudioContext(2,44100*2,44100);await Nest.mixInto(ctx,0,2);const o=await ctx.startRendering();return {direct:__rms(__direct),nested:__rms(b),outer:__rms(o),nestedDiff:__delta(__direct,b),outerDiff:__delta(__direct,o)};};}''',[tone(220),tone(880)])
    before=page.evaluate('__actual()');print('Source quarter bus, unrelated same-ID outer full bus',before,flush=True)
    page.wait_for_function('()=>{Nest.syncSound(false,true);return __audioEls.some(a=>a._src?.startsWith("blob:")&&a.getAttribute("src"))}',timeout=60000)
    oldurl=page.evaluate('__audioEls.find(a=>a._src?.startsWith("blob:")&&a.getAttribute("src"))._src')
    assert page.evaluate('''async()=>{const p=Pages.list().find(x=>x.id===__source),a=await Nest.soundOf(p);S.buses[0].volume=.05;S.buses[0].muted=true;refresh();return a===await Nest.soundOf(p)}''')
    print('PASS: unrelated active same-ID outer bus edit reuses source PCM, no wrong ownership',flush=True)
    page.evaluate('''async()=>{Pages.open(__source);S.buses[0].muted=true;refresh();window.__direct=await mixBuffer(0,2);Pages.open(__outer)}''')
    muted=page.evaluate('__actual()');print('Muted source bus direct/nested/outer actual PCM',muted,flush=True)
    assert before['direct']>0 and before['nestedDiff'] is not None and before['nestedDiff']<1e-6 and before['outerDiff'] is not None and before['outerDiff']<1e-6,before
    assert muted['direct']==0 and muted['nested']==0 and muted['outer']==0,muted
    page.wait_for_function('''async()=>{Nest.syncSound(false,true);const a=__audioEls.find(e=>e._src?.startsWith('blob:')&&e.getAttribute('src'));if(!a)return false;const bytes=await(await fetch(a._src)).arrayBuffer(),ctx=new OfflineAudioContext(1,1,44100),b=await ctx.decodeAudioData(bytes);return __rms(b)===0}''',timeout=60000)
    assert not page.evaluate('async u=>{try{return(await fetch(u)).ok}catch{return false}}',oldurl)
    print('PASS: muted source bus actual preview WAV silent, previous audible object URL revoked',flush=True)
    page.locator('#save').dispatch_event('click');page.wait_for_function('__files.length===1 && !savingProject')
    page.evaluate('window.__old=S');page.locator('#open').dispatch_event('click');page.wait_for_function('S!==__old && !dirty')
    assert page.evaluate('__actual()')['nested']==0
    print('PASS: portable Save/Open retains intentional source mixer mute despite same-ID outer bus',flush=True)
    page.evaluate('''async()=>{Pages.open(__source);Object.assign(S.buses[0],{muted:false,volume:.4,fx:{...AudioFX.DEF,gain:-6}});refresh();window.__direct=await mixBuffer(0,2);Pages.open(__outer)}''')
    fx=page.evaluate('__actual()');print('Actual source bus -6dB FX and .4 gain',fx,flush=True)
    assert fx['direct']>0 and fx['direct']!=before['direct'] and fx['nestedDiff'] is not None and fx['nestedDiff']<1e-6 and fx['outerDiff'] is not None and fx['outerDiff']<1e-6,fx
    print('PASS: actual source bus effects/gain are sample-identical after nesting',flush=True)
    page.evaluate('''async src=>{Pages.open(__source);S.audioTracks=[];const f=new File([await(await fetch(src)).blob()],'Original bus footage.webm',{type:'video/webm'});const [v]=await addAssets([f]);addImageLayer(v);const l=S.layers.at(-1);l.out=2;l.p.bus=__bus;S.dur=2;window.__video=l.id;refresh();window.__direct=await mixBuffer(0,2);Pages.open(__outer)}''',media())
    vid=page.evaluate('__actual()');assert vid['direct']>0 and vid['nestedDiff'] is not None and vid['nestedDiff']<1e-6 and vid['outerDiff'] is not None and vid['outerDiff']<1e-6,vid
    page.evaluate('''async()=>{Pages.open(__source);setSelection([__video]);groupSelection();cur().p.gspeed=50;refresh();window.__direct=await mixBuffer(0,2);Pages.open(__outer)}''')
    grouped=page.evaluate('__actual()');assert grouped['direct']>0 and grouped['nestedDiff'] is not None and grouped['nestedDiff']<1e-6 and grouped['outerDiff'] is not None and grouped['outerDiff']<1e-6,grouped
    print('PASS: actual plain and grouped video source route/FX preserved sample-identically',flush=True)
    assert not errors,errors
    print('PASS: source mixer route, gain and mute preserved through nesting and cache invalidation',flush=True)
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
