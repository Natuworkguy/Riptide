"""Actual nested placement within a retimed group must export its mapped source frame."""
import os,base64,io,math,struct,wave
from playwright.sync_api import sync_playwright
from nested_video_instances_smoke import footage


def diagnostic_audio():
    b=io.BytesIO()
    with wave.open(b,'wb') as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(24000)
        w.writeframes(b''.join(struct.pack('<h',round(7000*math.sin(2*math.pi*(220 if i<48000 else 880)*i/24000))) for i in range(96000)))
    return 'data:audio/wav;base64,'+base64.b64encode(b.getvalue()).decode()


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');window.__audioEls=[];const A=window.Audio;window.Audio=function(...a){const el=new A(...a);__audioEls.push(el);return el};window.Audio.prototype=A.prototype;""")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=nested-placement-group',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    page.evaluate('''async ([src,audio])=>{resizeComp(320,180);S.dur=4;const f=new File([await(await fetch(src)).blob()],'Original two-color footage.webm',{type:'video/webm'});const [vid]=await addAssets([f]);addImageLayer(vid);await addSound('Original diagnostic tone',audio,0);window.__src=Pages.current().id;Pages.add({name:'Outer',duration:4});const l=Nest.place(__src,0);window.__placed=l.id;
      window.__image=async t=>{seek(t);await seekVideos(t);const cv=document.createElement('canvas');cv.width=S.w;cv.height=S.h;const g=cv.getContext('2d');renderScene(g,t,1,{frame:true});return [...g.getImageData(160,90,1,1).data]};window.__nested=()=>Object.entries(VEL).find(([k])=>k.startsWith('nest:'))?.[1];window.__freq=b=>{const a=b.getChannelData(0),p={};let en=0;for(let i=2.1*44100;i<2.6*44100;i++)en+=a[i]*a[i];if(en<1e-8)return 0;for(const f of [110,220,440,880,1760]){let re=0,im=0;for(let i=2.1*44100;i<2.6*44100;i++){const t=2*Math.PI*f*i/44100;re+=a[i]*Math.cos(t);im+=a[i]*Math.sin(t)}p[f]=re*re+im*im}return +Object.keys(p).sort((a,b)=>p[b]-p[a])[0]};window.__mixAt=async()=>{const c=new OfflineAudioContext(2,44100*4,44100);await Nest.mixInto(c,0,4);return __freq(await c.startRendering())};}''',[footage(),diagnostic_audio()])
    first=page.evaluate('__image(.8)');second=page.evaluate('__image(2.4)');print('Ungrouped controls',first,second,flush=True)
    assert first[0]>200 and first[2]<50 and second[2]>200 and second[0]<50,(first,second)
    assert page.evaluate('__mixAt()')==880
    page.evaluate('setSelection([__placed]);groupSelection();window.__g=cur().id;window.__outer=Pages.current().id;cur().p.gspeed=50;refresh()')
    out=page.evaluate('__image(2.4)');print('Half-speed group actual frame at 2.4s (expected source 1.2s red)',out,flush=True)
    mix=page.evaluate('__mixAt()');print('Half-speed group actual audio frequency at 2.4s (expected 110Hz)',mix,flush=True)
    page.evaluate('seek(.2)');page.locator('#play').dispatch_event('click');page.wait_for_function('playing&&__nested()&&!__nested().paused&&time>.4',timeout=20000)
    rate=page.evaluate('__nested().playbackRate');print('Actual nested preview rate in half-speed placement',rate,flush=True)
    page.wait_for_function('()=>__audioEls.some(a=>a._src?.startsWith("blob:")&&!a.paused&&a.playbackRate===.5)',timeout=20000)
    page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    assert out[0]>200 and out[2]<50,out
    assert mix==110,mix
    assert rate==.5,rate
    print('PASS: grouped nested placement export and real audio/video preview use the same mapped timeline',flush=True)
    page.evaluate('''()=>{Pages.add({name:'Third level',duration:4});window.__top=Pages.current().id;Nest.place(__outer,0)}''')
    assert page.evaluate('async()=>__freq(await Nest.soundOf(Pages.list().find(p=>p.id===__outer)))')==110
    page.evaluate('Pages.open(__outer);S.layers.find(l=>l.id===__g).p.gspeed=100;refresh();Pages.open(__top)')
    assert page.evaluate('async()=>__freq(await Nest.soundOf(Pages.list().find(p=>p.id===__outer)))')==880
    print('PASS: changing hidden grouped placement speed invalidates third-level nested audio cache',flush=True)
    page.evaluate('''()=>{Pages.open(__outer);const G=S.layers.find(l=>l.id===__g);G.keys.gtime=[{t:0,v:4,ease:'linear'},{t:4,v:0,ease:'linear'}];refresh()}''')
    reverse=page.evaluate('__image(2.4)');reverse_mix=page.evaluate('__mixAt()');assert reverse[0]>200 and reverse[2]<50 and reverse_mix==220,(reverse,reverse_mix)
    page.evaluate('seek(.2)');page.locator('#play').dispatch_event('click');page.wait_for_function('playing&&time>.4&&__nested()?.paused&&__nested().currentTime>2',timeout=20000);page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    print('PASS: keyed reverse group films correct red frame, mixes reverse 220Hz source, and steps silently in live preview',flush=True)
    page.evaluate('''()=>{const G=S.layers.find(l=>l.id===__g);delete G.keys.gtime;G.p.gspeed=0;G.p.gstart=2.4;refresh()}''')
    freeze=page.evaluate('__image(2.4)');freeze_mix=page.evaluate('__mixAt()');assert freeze[2]>200 and freeze[0]<50 and freeze_mix==0,(freeze,freeze_mix)
    page.evaluate('seek(.2)');page.locator('#play').dispatch_event('click');page.wait_for_function('playing&&time>.4&&__nested()?.paused&&Math.abs(__nested().currentTime-2.4)<.06',timeout=20000);page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    print('PASS: frozen group holds correct blue frame with actual silent offline mix and parked preview',flush=True)
    assert not errors,errors
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
        try:run(browser)
        finally:browser.close()
