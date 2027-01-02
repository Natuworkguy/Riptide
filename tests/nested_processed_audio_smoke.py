"""Processed audio clip exports must retain the same actual PCM when nested."""
import base64,io,math,os,struct,wave
from playwright.sync_api import sync_playwright


def source():
    b=io.BytesIO();sr=24000;raw=[]
    for i in range(sr*2):
        level=.14 if i<sr else .4; x=level*math.sin(2*math.pi*451*i/sr)+.06*math.sin(2*math.pi*1800*i/sr)
        if i>6000:x+=.14*math.exp(-(i-6000)/24000)*math.sin(2*math.pi*451*(i-6000)/sr)
        if i in (3000,16000,28000,39000):x=.95
        raw.append(struct.pack('<h',round(max(-.98,min(.98,x))*32767)))
    with wave.open(b,'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes(b''.join(raw))
    return 'data:audio/wav;base64,'+base64.b64encode(b.getvalue()).decode()


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');window.__audioEls=[];const A=window.Audio;window.Audio=function(...a){const el=new A(...a);__audioEls.push(el);return el};window.Audio.prototype=A.prototype;
      window.__files=[];window.__handle={name:'Processed audio.rip',getFile:async()=>new File([__files.at(-1)],'Processed audio.rip'),createWritable:async()=>{let data;return{write:async v=>{data=v},close:async()=>{__files.push(data)},abort:async()=>{}}}};
      window.showSaveFilePicker=async()=>__handle;window.showOpenFilePicker=async()=>[__handle];""")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=nested-processed-audio',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    page.evaluate('''async src=>{resizeComp(320,180);S.dur=2;const c=await addSound('Original damaged diagnostic tone',src,0);window.__sid=c.sound;window.__source=Pages.current().id;window.__plain=await mixBuffer(0,2);window.__outer=Pages.add({name:'Outer',duration:2}).id;Nest.place(__source,0);
      window.__delta=(a,b)=>{if(!a||!b||a.length!==b.length||a.numberOfChannels!==b.numberOfChannels)return null;let d=0;for(let c=0;c<a.numberOfChannels;c++){const x=a.getChannelData(c),y=b.getChannelData(c);for(let i=0;i<x.length;i++)d=Math.max(d,Math.abs(x[i]-y[i]))}return d};
      window.__cases={repair:{fix:{clicks:100,even:60,attack:15}},spectral:{spec:[{t0:.1,t1:1.8,f0:420,f1:500,db:-18}]},derev:{fix:{clicks:75},spec:[{t0:.1,t1:1.8,f0:420,f1:500,db:-18}],derev:65,rt60:.4},tune:{fix:{clicks:75},spec:[{t0:.1,t1:1.8,f0:420,f1:500,db:-18}],derev:65,rt60:.4,tune:{...Tune.parseKey('C major'),speed:20,amount:100}}};
      window.__check=async name=>{Pages.open(__source);const c=allClips()[0][1];for(const k of ['fix','spec','derev','rt60','tune'])delete c[k];Object.assign(c,__cases[name]);refresh();const direct=await mixBuffer(0,2);window.__lastDirect=direct;window.__expectedWav=wavBlob(direct);Pages.open(__outer);const nested=await Nest.soundOf(Pages.list().find(p=>p.id===__source));const ctx=new OfflineAudioContext(2,44100*2,44100);await Nest.mixInto(ctx,0,2);const outer=await ctx.startRendering();return {changed:__delta(__plain,direct),nested:__delta(direct,nested),outer:__delta(direct,outer),source:SND[__sid]===src};};}''',source())
    results={}
    page.evaluate('''()=>{window.__wavMatches=async()=>{Nest.syncSound(false,true);const a=__audioEls.find(e=>e._src?.startsWith('blob:')&&e.getAttribute('src'));if(!a)return false;try{const x=new Uint8Array(await(await fetch(a._src)).arrayBuffer()),y=new Uint8Array(await __expectedWav.arrayBuffer());return x.length===y.length&&x.every((v,i)=>v===y[i]);}catch{return false;}}}''')
    for name in ['repair','spectral','derev','tune']:
        results[name]=page.evaluate('__check',name);print(name,results[name],flush=True)
        page.wait_for_function('__wavMatches()',timeout=60000)
        print('PASS: actual nested playback WAV byte-identical to current processed export',name,flush=True)
    assert all(x['changed'] is not None and x['changed']>1e-4 and x['nested'] is not None and x['nested']<1e-6 and x['outer'] is not None and x['outer']<1e-6 and x['source'] for x in results.values()),results
    page.locator('#save').dispatch_event('click');page.wait_for_function('__files.length===1 && !savingProject')
    page.evaluate('window.__old=S');page.locator('#open').dispatch_event('click');page.wait_for_function('S!==__old && !dirty')
    recovered=page.evaluate('''async()=>{const b=await Nest.soundOf(Pages.list().find(p=>p.id===__source));return {delta:__delta(__lastDirect,b),source:SND[__sid]===JSON.parse(__files[0]).project.sounds[__sid].src}}''')
    assert recovered['delta'] is not None and recovered['delta']<1e-6 and recovered['source'],recovered
    page.wait_for_function('__wavMatches()',timeout=60000)
    print('PASS: actual Save/Open restores all editable combined processing, exact PCM and preview WAV',flush=True)
    assert not errors,errors
    print('PASS: actual repaired, spectral, dereverberated and tuned PCM is sample-identical in direct/nested/outer exports; source bytes unchanged',flush=True)
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
