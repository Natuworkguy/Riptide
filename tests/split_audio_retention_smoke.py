"""Real split-off audio survives removal of the originating video picture.

A generated flat frame and diagnostic sine tone are not user data or music.
"""
import base64
import os
import subprocess
from playwright.sync_api import sync_playwright


def fixture():
    raw=subprocess.check_output(["ffmpeg","-v","error","-f","lavfi","-i","color=blue:s=96x54:r=10:d=2",
      "-f","lavfi","-i","sine=frequency=340:sample_rate=48000:duration=2","-c:v","libvpx","-c:a","libopus","-shortest","-f","webm","-"])
    return "data:video/webm;base64,"+base64.b64encode(raw).decode()


def run(browser):
    page=browser.new_page(viewport={"width":1280,"height":800})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');
      window.__files=[];
      window.__handle={name:'Split audio.rip',getFile:async()=>new File([__files.at(window.__whichFile ?? -1)],'Split audio.rip'),createWritable:async()=>{
        let data;return{write:async v=>{data=v;},close:async()=>{__files.push(data);},abort:async()=>{}};
      }};
      window.showSaveFilePicker=async()=>__handle;window.showOpenFilePicker=async()=>[__handle];
      window.__fingerprint=async sid=>{const b=await decodeSound(sid),c=b.getChannelData(0);let sum=0,energy=0;
        for(let i=0;i<c.length;i++){sum+=c[i]*(i%101);energy+=c[i]*c[i];}
        return{length:c.length,rate:b.sampleRate,channels:b.numberOfChannels,sum,energy};};
    """)
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"?window=split-audio",wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    src=fixture()
    info=page.evaluate("""async src=>{
      resizeComp(320,180); S.dur=4;
      const f=new File([await(await fetch(src)).blob()],'Original footage.webm',{type:'video/webm'});
      const [vid]=await addAssets([f]);addImageLayer(vid); await Split.split(S.layers.at(-1));
      const c=allClips()[0][1]; return{vid,sid:c.sound,cid:c.id,fingerprint:await __fingerprint(c.sound)};
    }""",src)
    vid,sid=info["vid"],info["sid"]
    assert info["fingerprint"]["energy"]>0
    page.locator("[data-rm='"+vid+"']").dispatch_event("click")
    page.get_by_role("button",name="Remove",exact=True).dispatch_event("click")
    page.wait_for_function("p=>!S.assets[p.vid] && !!S.sounds[p.sid] && allClips().length===1 && !allClips()[0][1].link",arg=info)
    page.locator("#undo").dispatch_event("click")
    assert page.evaluate("p=>!!S.assets[p.vid] && S.layers.some(l=>l.p.asset===p.vid) && !!S.sounds[p.sid]",info)
    page.locator("#redo").dispatch_event("click")
    assert page.evaluate("p=>!S.assets[p.vid] && !!S.sounds[p.sid] && !!VBLOB[p.vid]",info)
    print("PASS: removing picture keeps actual independently split audio, Undo and Redo preserve source",flush=True)
    page.evaluate("Keep.save()")
    page.wait_for_timeout(1700)
    page.reload(wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    page.wait_for_function("p=>!S.assets[p.vid] && !!S.sounds[p.sid] && !!SND[p.sid] && !!VBLOB[p.vid]",arg=info,timeout=30000)
    assert page.evaluate("sid=>__fingerprint(sid)",sid)==info["fingerprint"]
    print("PASS: reload recovery retains orphaned split audio's real source without restoring deleted library picture",flush=True)
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("!savingProject && (__files.length===1 || !!document.querySelector('.modal-wrap:not(.out)'))")
    result=page.evaluate("""p=>{
      const f=__files.length?JSON.parse(__files[0]).project:null;
      return {saved:!!f,asset:!!f?.assets[p.vid],source:f?.sounds[p.sid]?.src||null,modal:document.querySelector('.modal-wrap:not(.out)')?.textContent||''};
    }""",info)
    assert result["saved"] and not result["asset"] and result["source"]==src,{**result,"source":bool(result["source"])}
    print("PASS: actual Save writes exact original audio-bearing file bytes, zero restored video card or layer",flush=True)
    page.evaluate("HistoryPanel.saveVersion('Audio only')")
    page.locator("[data-rm-sound='"+sid+"']").dispatch_event("click")
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("__files.length===2 && !savingProject")
    assert page.evaluate("p=>!JSON.parse(__files[1]).project.sounds[p.sid] && JSON.parse(__files[1]).versions.sounds[p.sid]===JSON.parse(__files[0]).project.sounds[p.sid].src",info)
    page.evaluate("window.__before=S; window.__whichFile=0")
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("p=>S!==__before && !dirty && !!S.sounds[p.sid] && !S.assets[p.vid]",arg=info)
    assert page.evaluate("sid=>__fingerprint(sid)",sid)==info["fingerprint"]
    assert page.evaluate("p=>!!SND[p.sid] && !SND[p.sid].startsWith('blob:') && !S.assets[p.vid] && S.layers.length===0",info)
    page.evaluate("seek(0)")
    page.locator("#play").dispatch_event("click")
    page.wait_for_function("playing && [...CLIPEL.values()].some(a=>!a.paused && !a.muted && a.currentTime>.1)",timeout=20000)
    page.locator("#play").dispatch_event("click")
    page.wait_for_function("!playing")
    print("PASS: ordinary portable Save/Open restores independently split audio, exact decoded PCM and live playback",flush=True)
    # Play/pause can record the current position; Save is unnecessary but the
    # real Open guard must still be respected if anything is dirty.
    page.evaluate("window.__before=S; window.__whichFile=1")
    page.locator("#open").dispatch_event("click")
    if page.get_by_role("button",name="Discard",exact=True).count():
        page.get_by_role("button",name="Discard",exact=True).dispatch_event("click")
    page.wait_for_function("S!==__before && HistoryPanel.versions().length===1 && !dirty")
    page.evaluate("HistoryPanel.restore(HistoryPanel.versions()[0])")
    assert page.evaluate("p=>!S.assets[p.vid] && !!S.sounds[p.sid] && allClips().length===1",info)
    assert page.evaluate("sid=>__fingerprint(sid)",sid)==info["fingerprint"]
    page.evaluate("seek(0)")
    page.locator("#play").dispatch_event("click")
    page.wait_for_function("playing && [...CLIPEL.values()].some(a=>!a.paused && !a.muted && a.currentTime>.1)",timeout=20000)
    page.locator("#play").dispatch_event("click")
    print("PASS: named-version Save/Open restored byte-identical decoded PCM and actual audio playback, not the removed video card",flush=True)
    assert not errors,errors
    page.close()


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage","--autoplay-policy=no-user-gesture-required"])
        try:run(browser)
        finally:browser.close()
