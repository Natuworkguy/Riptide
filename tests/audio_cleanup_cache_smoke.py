"""Actual 50/60Hz analysis, noise profile, LUFS and live-chain ownership across Open."""
import base64
import io
import json
import math
import os
import random
import struct
import wave
from playwright.sync_api import sync_playwright


def noisy_hum(freq, gain):
    b=io.BytesIO()
    rng=random.Random(freq)
    sr=24000
    with wave.open(b,"wb") as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr)
        vals=[]
        for i in range(3*sr):
            t=i/sr
            hum=.50*math.sin(2*math.pi*freq*t)+.20*math.sin(4*math.pi*freq*t)+.1*math.sin(6*math.pi*freq*t)
            signal=0 if t<1.1 else .3*math.sin(2*math.pi*360*t)*(0.35+.65*math.sin(2*math.pi*2*t)**2)
            vals.append(round(32767*gain*(hum+signal+.015*rng.uniform(-1,1))))
        w.writeframes(struct.pack("<"+"h"*len(vals),*vals))
    return "data:audio/wav;base64,"+base64.b64encode(b.getvalue()).decode()


def run(browser):
    page=browser.new_page(viewport={"width":1280,"height":800})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');
      window.showOpenFilePicker=async()=>[{name:'Other recording.rip',getFile:async()=>new File([__next],'Other recording.rip')}];
      window.__profileSig=a=>Array.from(a.profile).reduce((s,v,i)=>s+v*(i+1),0);
      window.__note=T=>{const div=document.createElement('div');div.innerHTML=AudioFX.sectionsHTML(T);return div.querySelector('[data-meas]').textContent;};
    """)
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"?window=audio-cleanup-cache",wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    a,b=noisy_hum(50,.08),noisy_hum(60,.32)
    before=page.evaluate("""async ([a,b])=>{
      const c=await addSound('Recording.wav',a,0),T=allClips()[0][0];
      window.__sid=c.sound;window.__tid=T.id;
      AudioFX.fxPut(T,{...AudioFX.DEF,nr:35});syncAudio(true);refresh();
      const analysis=await AudioFX.analyseOwner(T),meas=await AudioFX.measure(T);
      window.__oldAc=AudioFX.live.ac;window.__oldChain=AudioFX.live.chains.get('t:'+T.id);
      window.__first=await serialize();
      const saved=JSON.parse(__first);saved.project.sounds[c.sound].src=b;window.__next=JSON.stringify(saved);
      return {hum:analysis.hum,profile:__profileSig(analysis),lufs:meas.lufs,note:__note(T),chain:!!__oldChain,context:!!__oldAc};
    }""",[a,b])
    assert before["hum"]==50 and before["chain"] and before["context"] and "LUFS" in before["note"],before
    print("First recording analysis",before,flush=True)
    page.locator("#open").dispatch_event("click")
    page.get_by_role("button",name="Discard",exact=True).dispatch_event("click")
    page.wait_for_function("projectName==='Other recording' && !dirty")
    after=page.evaluate("""async()=>{const T=tracks()[0],note=__note(T),analysis=await AudioFX.analyseOwner(T);
      const beforeClean=JSON.stringify(T.fx),result=await AudioFX.cleanVoice(T);refresh();
      return{hum:analysis.hum,profile:__profileSig(analysis),note,chainReused:AudioFX.live.chains.get('t:'+T.id)===__oldChain,
        contextReused:AudioFX.live.ac===__oldAc,autoHum:result.hum,settings:beforeClean,source:SND[__sid]===JSON.parse(__next).project.sounds[__sid].src};}""")
    print("After same-ID 60Hz recording Open",after,flush=True)
    assert after["hum"]==60 and after["autoHum"]==60 and after["profile"]!=before["profile"],after
    assert after["note"].startswith("Measure it") and not after["chainReused"] and not after["contextReused"] and after["source"],after
    assert json.loads(after["settings"])["nr"]==35
    page.wait_for_function("__oldAc.state==='closed'",timeout=15000)
    print("PASS: actual automatic cleanup detects 60Hz not old 50Hz; new noise profile, stale LUFS cleared, old live context retired, settings/original source preserved",flush=True)
    page.locator("#undo").dispatch_event("click")
    assert page.evaluate("tracks()[0].fx.nr===35 && !tracks()[0].fx.hum && SND[__sid]===JSON.parse(__next).project.sounds[__sid].src")
    print("PASS: Undo restores prior editable audio settings without changing source bytes",flush=True)
    # Actual old source analyses and LUFS work should not repopulate after
    # replacing project during a delayed genuine fetch.
    page.evaluate("""()=>{
      loadText(__next,'Waiting analysis.rip');
      const T=tracks()[0],src=SND[__sid],orig=window.fetch;
      window.__release=[];window.__restore=()=>{window.fetch=orig;};
      window.fetch=async(input,...rest)=>{const response=await orig(input,...rest);if(input===src)await new Promise(r=>__release.push(r));return response;};
      window.__pendingAnalysis=AudioFX.analyseOwner(T).catch(e=>({error:e.message}));
      window.__pendingMeasure=AudioFX.measure(T).catch(e=>({error:e.message}));
      window.__pendingClean=AudioFX.cleanVoice(T).catch(e=>({error:e.message}));
    }""")
    page.wait_for_function("window.__release?.length>=1",timeout=30000)
    page.evaluate("window.__next=__first;window.__beforeProject=S")
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("S!==__beforeProject && projectName==='Other recording'")
    pending=page.evaluate("""async()=>{__restore();for(const release of __release)release();await Promise.allSettled([__pendingAnalysis,__pendingMeasure,__pendingClean]);
      const T=tracks()[0],n=__note(T),a=await AudioFX.analyseOwner(T);return{hum:a.hum,note:n,nr:T.fx.nr,trackHum:T.fx.hum||0,source:SND[__sid]===JSON.parse(__first).project.sounds[__sid].src};}""")
    assert pending=={"hum":50,"note":"Measure it to see how loud it is, the way broadcasters do","nr":35,"trackHum":0,"source":True},pending
    print("PASS: pending genuine analysis/measurement/automatic cleanup cannot alter new same-ID project's settings, profile or LUFS display",flush=True)
    assert not errors,errors
    page.close()


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage","--autoplay-policy=no-user-gesture-required"])
        try:run(browser)
        finally:browser.close()
