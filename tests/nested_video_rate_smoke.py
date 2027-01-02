"""Nested preview uses the same actual footage time mapping as the direct timeline."""
import os
from playwright.sync_api import sync_playwright
from video_playback_lifetime_smoke import fixture


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1');")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=nested-rate',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    page.evaluate('''async src=>{resizeComp(320,180);S.dur=10;const f=new File([await(await fetch(src)).blob()],'Diagnostic footage.webm',{type:'video/webm'});const [v]=await addAssets([f]);addImageLayer(v);const l=S.layers.at(-1);l.p.speed=200;l.out=10;window.__v=l.id;window.__src=Pages.current().id;refresh();seek(.2);
      window.__nested=()=>Object.entries(VEL).find(([k])=>k.startsWith('nest:'))?.[1];window.__rate=v=>({rate:v.playbackRate,paused:v.paused,muted:v.muted,media:v.currentTime,timeline:time});}''',fixture())
    page.wait_for_function('VEL[__v]?.readyState>=2',timeout=90000)
    page.locator('#play').dispatch_event('click');page.wait_for_function('playing&&VEL[__v]&&!VEL[__v].paused&&VEL[__v].currentTime>.5',timeout=60000)
    direct=page.evaluate('__rate(VEL[__v])');assert direct['rate']==2,direct
    page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    page.evaluate('''()=>{window.__outer=Pages.add({name:'Nested'}).id;Nest.place(__src,0);seek(.2)}''')
    page.locator('#play').dispatch_event('click');page.wait_for_function('playing&&__nested()&&!__nested().paused&&__nested().currentTime>.5',timeout=20000)
    nested=page.evaluate('__rate(__nested())')
    page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    page.evaluate('''()=>{Pages.open(__src);S.layers[0].p.reverse=true;refresh();seek(.2)}''')
    page.locator('#play').dispatch_event('click');page.wait_for_function('playing&&VEL[__v]?.currentTime>10',timeout=20000)
    direct_reverse=page.evaluate('__rate(VEL[__v])');assert direct_reverse['paused'] and direct_reverse['muted'],direct_reverse
    page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    page.evaluate('Pages.open(__outer); seek(.2)');page.locator('#play').dispatch_event('click');page.wait_for_function('playing&&__nested()?.currentTime>10',timeout=20000)
    nested_reverse=page.evaluate('__rate(__nested())')
    page.wait_for_function('at=>playing&&__nested().paused&&__nested().currentTime<at-.25',arg=nested_reverse['media'],timeout=20000)
    page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    print('Actual direct/nested 2x media clocks',direct,nested,'reverse',direct_reverse,nested_reverse,flush=True)
    assert nested['rate']==2,nested
    assert nested_reverse['paused'] and nested_reverse['muted'],nested_reverse
    print('PASS: nested 2x and reversed footage preview matches direct timeline mapping, actual reverse media clock decreases',flush=True)
    page.evaluate('''()=>{Pages.open(__src);const l=S.layers.find(l=>l.id===__v);l.p.reverse=false;l.p.speed=0;refresh();Pages.open(__outer);seek(.2)}''')
    page.locator('#play').dispatch_event('click');page.wait_for_function('playing&&time>.5&&__nested()?.paused&&__nested().currentTime<.05',timeout=20000)
    page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    print('PASS: actual nested freeze remains parked while parent timeline advances',flush=True)
    page.evaluate('''()=>{Pages.open(__src);const l=S.layers.find(l=>l.id===__v);l.p.speed=200;const g=makeLayer('group',{gspeed:50,w:320,h:180,w0:320,h0:180,ax:160,ay:90},'Half-speed group');l.parent=g.id;refresh();Pages.open(__outer);seek(.2)}''')
    page.locator('#play').dispatch_event('click');page.wait_for_function('playing&&time>.4&&__nested()&&!__nested().paused&&__nested().playbackRate===1',timeout=20000)
    page.locator('#play').dispatch_event('click');page.wait_for_function('!playing')
    print('PASS: actual 2x child inside half-speed group plays at 1x in nested preview',flush=True)
    assert not errors,errors
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
        try:run(browser)
        finally:browser.close()
