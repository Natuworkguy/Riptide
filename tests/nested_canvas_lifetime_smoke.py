"""Actual full-HD nested canvases are derived pixels, never persistent project media."""
import os
from playwright.sync_api import sync_playwright


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script('''sessionStorage.setItem('riptide.open','1');window.__files=[];
      window.__handle={name:'Nested canvas.rip',getFile:async()=>new File([__files.at(-1)],'Nested canvas.rip'),createWritable:async()=>{let data;return {write:async v=>{data=v},close:async()=>{__files.push(data)},abort:async()=>{}}}};
      window.showSaveFilePicker=async()=>__handle;window.showOpenFilePicker=async()=>[__handle];''')
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=nested-canvas-life',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    before=page.evaluate('''()=>{resizeComp(1920,1080); S.bg='#4579ab';S.dur=2;makeLayer('rect',{x:960,y:540,w:600,h:420,fill:'#f4c232',strokeWidth:0},'Original yellow shape');refresh();const source=Pages.current().id;window.__source=source;window.__outer=Pages.add({name:'Composite'}).id;
      window.__held=[];window.__ids=[];for(let i=0;i<4;i++){const l=Nest.place(source,0);l.p.pageBg='show';const cv=Nest.frame(l,.1);__held.push(cv);__ids.push(l.id);}
      window.__bytes=()=>[...new Set(__held)].reduce((n,c)=>n+c.width*c.height*4,0);window.__pixel=c=>[...c.getContext('2d').getImageData(100,100,1,1).data];
      refresh();window.__image=__held[0].toDataURL();return {bytes:__bytes(),pixel:__pixel(__held[0]),dims:__held.map(c=>[c.width,c.height])};}''')
    assert before['bytes']==4*1920*1080*4 and before['pixel'][3]==255,before
    page.evaluate('setSelection([__ids[0]]); removeLayer()')
    removed=page.evaluate('({bytes:__bytes(),removed:[__held[0].width,__held[0].height],others:__held.slice(1).map(c=>[c.width,c.height])})')
    page.locator('#undo').dispatch_event('click')
    restored=page.evaluate('''()=>{const l=S.layers.find(l=>l.id===__ids[0]);const c=Nest.frame(l,.1);__held.push(c);return {pixel:__pixel(c),width:c.width,height:c.height,exact:c.toDataURL()===__image};}''')
    assert restored=={'pixel':before['pixel'],'width':1920,'height':1080,'exact':True},restored
    page.evaluate('Pages.open(__source)')
    assert page.evaluate('__bytes()')==0
    page.evaluate('''()=>{Pages.open(__outer);for(const l of S.layers){const c=Nest.frame(l,.1);if(c.toDataURL()!==__image)throw Error('sequence revisit pixels changed');__held.push(c);}}''')
    print('PASS: switching away releases previous canvas backing; returning reconstructs exact full-frame PNG',flush=True)
    page.locator('#save').dispatch_event('click');page.wait_for_function('__files.length===1 && !savingProject')
    page.evaluate('window.__old=S');page.locator('#open').dispatch_event('click');page.wait_for_function('S!==__old && !dirty')
    assert page.evaluate('__bytes()')==0
    page.evaluate('''()=>{for(const l of S.layers){const c=Nest.frame(l,.1);if(c.toDataURL()!==__image)throw Error('reopen pixels changed');__held.push(c)}}''')
    print('PASS: actual same-ID Open releases previous derived surfaces and reconstructs exact full-frame PNG',flush=True)
    page.locator('#new').dispatch_event('click');page.wait_for_function("projectName==='Untitled' && S.layers.length===0")
    after=page.evaluate('({bytes:__bytes(),dims:__held.map(c=>[c.width,c.height])})')
    print('Actual full-HD derived surface bytes',before,'after layer deletion',removed,'after New',after,flush=True)
    assert removed['bytes']<=3*1920*1080*4+4,removed
    assert after['bytes']<=20,after
    assert not errors,errors
    print('PASS: deleted/new-document nested render buffers released; Undo reconstructs exact source pixels',flush=True)
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
