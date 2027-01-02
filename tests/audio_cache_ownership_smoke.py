"""Actual sample and processed audio PCM, preview URLs and nested mix document ownership."""
import base64
import io
import math
import os
import struct
import wave
from playwright.sync_api import sync_playwright


def tone(f):
    b=io.BytesIO()
    with wave.open(b,"wb") as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(24000)
        w.writeframes(b"".join(struct.pack("<h",round(7000*math.sin(2*math.pi*f*i/24000))) for i in range(24000)))
    return "data:audio/wav;base64,"+base64.b64encode(b.getvalue()).decode()


def run(browser):
    page=browser.new_page(viewport={"width":1280,"height":800})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');
      window.showOpenFilePicker=async()=>[{name:'Different audio.rip',getFile:async()=>new File([__next],'Different audio.rip')}];
      window.__dominant=b=>{
        const a=b.getChannelData(0),sr=b.sampleRate,start=Math.floor(.12*sr),end=Math.min(a.length,Math.floor(.62*sr));
        let power={};for(const f of [220,880]){let re=0,im=0;for(let i=start;i<end;i++){const t=2*Math.PI*f*i/sr;re+=a[i]*Math.cos(t);im+=a[i]*Math.sin(t);}power[f]=re*re+im*im;}
        return power[220]>power[880]?220:880;
      };
      window.__mods=[()=>Repair,()=>Spectral,()=>Derev,()=>Tune];
      window.__readMix=async(pg,c)=>{
        const raw=await decodeSound(c.sound);await SoundBank.load([c.sound]);
        const out={core:__dominant(raw),sample:__dominant(await SoundBank.buffer(c.sound)),root:await SoundBank.rootOf(c.sound)};
        for(const [name,get] of [['repair',__mods[0]],['spectral',__mods[1]],['derev',__mods[2]],['tune',__mods[3]]])
          out[name]=__dominant(await get().bufferFor(c,raw));
        const mix=await Nest.soundOf(pg);out.nested=__dominant(mix);return out;
      };
      window.__urls=c=>__mods.map(get=>get().urlFor(c));
      window.__freqURL=async url=>{const b=await(await fetch(url)).arrayBuffer(),a=new OfflineAudioContext(1,1,44100);return __dominant(await a.decodeAudioData(b));};
    """)
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"?window=audio-cache-ownership",wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    first=tone(220);second=tone(880)
    before=page.evaluate("""async ([a,b])=>{
      const c=await addSound('Original.wav',a,0);window.__sid=c.sound;window.__cid=c.id;
      c.fix={clicks:10};c.spec=[{t0:.2,t1:.5,f0:1800,f1:2800,db:6}];c.derev=25;c.rt60=.4;c.tune={...Tune.parseKey('chromatic'),speed:30,amount:0};refresh();
      const orig=Pages.current().id;window.__pid=orig;
      Pages.add({name:'Outer sequence'});Nest.place(orig,0);
      const pg=S.pages.find(p=>p.id===orig),clip=pg.data.audioTracks[0].clips[0];
      const out=await __readMix(pg,clip); __urls(clip);
      const saved=JSON.parse(await serialize());window.__first=JSON.stringify(saved);
      saved.project.sounds[c.sound].src=b;window.__next=JSON.stringify(saved);return out;
    }""",[first,second])
    assert all(before[n]==220 for n in ["core","sample","repair","spectral","derev","tune","nested"]),before
    page.wait_for_function("()=>__urls(S.pages.find(p=>p.id===__pid).data.audioTracks[0].clips[0]).every(Boolean)",timeout=60000)
    old_urls=page.evaluate("__urls(S.pages.find(p=>p.id===__pid).data.audioTracks[0].clips[0])")
    assert page.evaluate("async urls=>await Promise.all(urls.map(__freqURL))",old_urls)==[220]*4
    old_bytes=page.evaluate("async urls=>(await Promise.all(urls.map(async u=>(await(await fetch(u)).blob()).size))).reduce((a,b)=>a+b,0)",old_urls)
    assert old_bytes>0
    print("Original real PCM/sample/DSP/nested mix",before,"preview WAV bytes",old_bytes,flush=True)
    page.locator("#open").dispatch_event("click")
    page.get_by_role("button",name="Discard",exact=True).dispatch_event("click")
    page.wait_for_function("projectName==='Different audio' && !dirty")
    released=page.evaluate("""async urls=>({sampleReady:!!SoundBank.ready(__sid),urls:await Promise.all(urls.map(async u=>{try{return(await fetch(u)).ok;}catch{return false;}}))})""",old_urls)
    after=page.evaluate("""async()=>{const pg=S.pages.find(p=>p.id===__pid),c=pg.data.audioTracks[0].clips[0];return __readMix(pg,c);}""")
    page.wait_for_function("()=>__urls(S.pages.find(p=>p.id===__pid).data.audioTracks[0].clips[0]).every(Boolean)",timeout=60000)
    new_urls=page.evaluate("__urls(S.pages.find(p=>p.id===__pid).data.audioTracks[0].clips[0])")
    new_freqs=page.evaluate("async urls=>await Promise.all(urls.map(__freqURL))",new_urls)
    print("After actual same-ID Open",after,"preview WAV frequencies",new_freqs,"old URLs accessible",released,flush=True)
    assert all(after[n]==880 for n in ["core","sample","repair","spectral","derev","tune","nested"]),after
    assert new_freqs==[880]*4 and not released["sampleReady"] and released["urls"]==[False]*4,(new_freqs,released)
    assert before["root"]!=after["root"]
    assert page.evaluate("src=>SND[__sid]===src",second)
    print("PASS: actual same-ID Open plays correct new sample, four processed audio buffers/WAVs and nested mix; released obsolete preview WAV bytes",old_bytes,flush=True)
    # Real source fetch is held after retrieval, then another document with
    # the same IDs replaces it. Only the new document may retain audio.
    page.evaluate("""()=>{
      loadText(__next,'Waiting sample.rip');
      const orig=window.fetch, source=SND[__sid];window.__releaseAudio=[];window.__restoreFetch=()=>{window.fetch=orig;};
      window.fetch=async(input,...rest)=>{const r=await orig(input,...rest);if(input===source)await new Promise(resolve=>__releaseAudio.push(resolve));return r;};
      window.__pendingSample=SoundBank.load([__sid]).catch(e=>e.message);
      const pg=S.pages.find(p=>p.id===__pid);__urls(pg.data.audioTracks[0].clips[0]);
    }""")
    page.wait_for_function("window.__releaseAudio?.length>=2",timeout=30000)
    page.evaluate("window.__next=__first;window.__before=S")
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("S!==__before && projectName==='Different audio'")
    page.evaluate("async()=>{__restoreFetch();for(const release of __releaseAudio)release();await __pendingSample;}")
    # Old scheduled URL completions must not populate the replacement.
    page.wait_for_timeout(250)
    after_pending=page.evaluate("""async()=>{const pg=S.pages.find(p=>p.id===__pid),c=pg.data.audioTracks[0].clips[0];return __readMix(pg,c);}""")
    assert all(after_pending[n]==220 for n in ["core","sample","repair","spectral","derev","tune","nested"]),after_pending
    page.wait_for_function("()=>__urls(S.pages.find(p=>p.id===__pid).data.audioTracks[0].clips[0]).every(Boolean)",timeout=60000)
    pending_freqs=page.evaluate("async()=>await Promise.all(__urls(S.pages.find(p=>p.id===__pid).data.audioTracks[0].clips[0]).map(__freqURL))")
    assert pending_freqs==[220]*4,pending_freqs
    assert page.evaluate("src=>SND[__sid]===src",first)
    print("PASS: real old pending sample/processed source fetches cannot poison replacement project's sample, mix or preview WAVs",flush=True)
    assert not errors,errors
    page.close()


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        try:run(browser)
        finally:browser.close()
