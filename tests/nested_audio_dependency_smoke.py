"""Nested sequences must remix when an editable descendant's actual audio changes."""
import os
from playwright.sync_api import sync_playwright
from audio_cache_ownership_smoke import tone


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script('''sessionStorage.setItem('riptide.open','1');
      window.__audioEls=[];const A=window.Audio;window.Audio=function(...a){const el=new A(...a);__audioEls.push(el);return el;};window.Audio.prototype=A.prototype;
      window.__dominant=b=>{if(!b)return 0;const a=b.getChannelData(0),sr=b.sampleRate,start=Math.floor(.12*sr),end=Math.min(a.length,Math.floor(.62*sr));let en=0;for(let i=start;i<end;i++)en+=a[i]*a[i];if(en<1e-8)return 0;
      const power={};for(const f of [220,880]){let re=0,im=0;for(let i=start;i<end;i++){const t=2*Math.PI*f*i/sr;re+=a[i]*Math.cos(t);im+=a[i]*Math.sin(t)}power[f]=re*re+im*im}return power[220]>power[880]?220:880;};
      window.__mix=async id=>__dominant(await Nest.soundOf(Pages.list().find(p=>p.id===id)));
      window.__export=async()=>{const ctx=new OfflineAudioContext(2,44100,44100);await Nest.mixInto(ctx,0,1);return __dominant(await ctx.startRendering());};
      window.__freqURL=async url=>{const b=await(await fetch(url)).arrayBuffer(),a=new OfflineAudioContext(1,1,44100);return __dominant(await a.decodeAudioData(b));};''')
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=nested-deps',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    ids=page.evaluate('''async ([a,b])=>{resizeComp(320,180);S.dur=2;const old=await addSound('First tone.wav',a,0);const newClip=await addSound('Second tone.wav',b,0);deleteClip(newClip.id);
      const child=Pages.current().id,parent=Pages.add({name:'Parent'}).id;Nest.place(child,0);const outer=Pages.add({name:'Outer'}).id;Nest.place(parent,0);const layer=S.layers[0].id;seek(0);syncAudio(true);return {child,parent,outer,layer,old:old.sound,new:newClip.sound};}''',[tone(220),tone(880)])
    original=page.evaluate('''async p=>({mix:await __mix(p.parent),export:await __export()})''',ids)
    assert original=={'mix':220,'export':220},original
    page.wait_for_function('()=>{Nest.syncSound(false,true);return __audioEls.some(a=>a._src?.startsWith("blob:"));}',timeout=60000)
    oldurl=page.evaluate('__audioEls.find(a=>a._src?.startsWith("blob:"))._src');assert page.evaluate('__freqURL',oldurl)==220
    page.evaluate('''p=>{Pages.open(p.child);deleteClip(allClips()[0][1].id);addClip(p.new,0);Pages.open(p.outer);seek(0);syncAudio(true);}''',ids)
    changed=page.evaluate('''async p=>({mix:await __mix(p.parent),export:await __export()})''',ids)
    print('Nested mix/export first',original,'after actual descendant replacement',changed,flush=True)
    assert changed=={'mix':880,'export':880},changed
    page.wait_for_function('old=>{Nest.syncSound(false,true);return __audioEls.some(a=>a._src?.startsWith("blob:")&&a._src!==old);}',arg=oldurl,timeout=60000)
    newurl=page.evaluate('old=>__audioEls.find(a=>a._src?.startsWith("blob:")&&a._src!==old)._src',oldurl)
    assert page.evaluate('__freqURL',newurl)==880
    assert not page.evaluate('async u=>{try{return (await fetch(u)).ok}catch{return false}}',oldurl)
    assert page.evaluate('old=>!__audioEls.some(a=>a._src===old&&!a.paused)',oldurl)
    print('PASS: superseded nested preview WAV released and former decoder cannot continue playing',flush=True)
    assert page.evaluate('''async p=>{const pg=Pages.list().find(x=>x.id===p.parent),prev=await Nest.soundOf(pg);pg.data.bg='#952';return prev===await Nest.soundOf(pg);}''',ids)
    print('PASS: picture-only change reuses exact same mixed PCM rather than rendering audio again',flush=True)
    page.evaluate('''p=>{Pages.open(p.child);deleteClip(allClips()[0][1].id);Pages.open(p.outer);seek(0);syncAudio(true);}''',ids)
    silent=page.evaluate('''async p=>({mix:await __mix(p.parent),export:await __export()})''',ids)
    assert silent=={'mix':0,'export':0},silent
    page.evaluate('Nest.syncSound(false,true)')
    assert not page.evaluate('async u=>{try{return (await fetch(u)).ok}catch{return false}}',newurl)
    print('PASS: edited descendant changes outer nested PCM, live preview and export; removal yields silence',flush=True)
    assert not errors,errors
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
