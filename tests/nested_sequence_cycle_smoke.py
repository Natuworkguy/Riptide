"""All ordinary sequence placement entry points must reject cyclic compositions."""
import os
from playwright.sync_api import sync_playwright


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1');")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=sequence-cycle',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    ids=page.evaluate('''()=>{resizeComp(320,180);S.bg='#e01a27';const a=Pages.current().id;Pages.rename(a,'Red source');refresh();
      const b=Pages.add({name:'Middle'}).id,l=Nest.place(a,0);l.p.pageBg='show';const extra=makeLayer('rect',{x:20,y:20,w:20,h:20,fill:'#19ab42'},'Unrelated normal layer');refresh();const c=Pages.add({name:'Outer'}).id;const lc=Nest.place(b,0);lc.p.pageBg='show';refresh();
      const d=Pages.add({name:'Blue alternative',background:'#1e42f2'}).id;Pages.open(b);setSelection([l.id,extra.id]);refresh();window.__pixel=()=>{const cv=document.createElement('canvas');cv.width=S.w;cv.height=S.h;const g=cv.getContext('2d');renderScene(g,.1,1,{frame:true});return [...g.getImageData(160,90,1,1).data]};
      return {a,b,c,d,middle:l.id,pixel:__pixel()};}''')
    assert ids['pixel'][0]>200 and ids['pixel'][2]<70,ids
    page.evaluate('window.__beforeCopy=snapshot();window.__beforeUid=uid')
    page.locator('#pagebtn').dispatch_event('click');page.locator('.pop:not(.out) .mitem').filter(has_text='Copy the selected layers to Red source').dispatch_event('click')
    assert page.evaluate('snapshot()===__beforeCopy&&uid===__beforeUid')
    copied=page.evaluate('''p=>{Pages.open(p.a);return {self:S.layers.filter(l=>l.type==='page'&&l.p.pageId===p.a).length,total:S.layers.length,pixel:__pixel()}}''',ids)
    print('Actual copy into own source fixture',copied,flush=True)
    page.evaluate('''p=>{Pages.open(p.b);setSelection([p.middle]);refresh()}''',ids)
    page.locator("[data-menu='pageId']").dispatch_event('click');menu=page.locator('.pop:not(.out) .mitem');options=menu.all_inner_texts();print('Actual inspector target options',options,flush=True)
    bad=menu.filter(has_text='Outer')
    if bad.count():bad.dispatch_event('click')
    reassigned=page.evaluate('''p=>({target:S.layers.find(l=>l.id===p.middle).p.pageId,pixel:__pixel()})''',ids)
    print('Actual indirect cycle reassignment',reassigned,flush=True)
    assert copied['self']==0 and copied['total']==0 and copied['pixel']==ids['pixel'],copied
    assert 'Outer' not in options and reassigned['target']==ids['a'],reassigned
    if not menu.filter(has_text='Blue alternative').count():page.locator("[data-menu='pageId']").dispatch_event('click')
    page.locator('.pop:not(.out) .mitem').filter(has_text='Blue alternative').dispatch_event('click')
    valid=page.evaluate('''p=>({target:S.layers.find(l=>l.id===p.middle).p.pageId,pixel:__pixel()})''',ids);assert valid['target']==ids['d'] and valid['pixel'][2]>200 and valid['pixel'][0]<70,valid
    page.evaluate('window.__snap=snapshot();window.__hi=hi')
    denied=page.evaluate('''async p=>{let a,b;try{await LIVE.ops.add_layer({type:'page',props:{pageId:p.b}});a='unexpected success'}catch(e){a=e.message}try{await LIVE.ops.update_layer({id:p.middle,props:{name:'Must not be renamed',pageId:p.c}});b='unexpected success'}catch(e){b=e.message}return {a,b,same:snapshot()===__snap&&hi===__hi}}''',ids)
    assert denied['same'] and 'unexpected success' not in (denied['a'],denied['b']),denied
    print('PASS: invalid mixed-batch copy and inspector/agent retargeting refused atomically; valid blue placement still renders',flush=True)
    deep=page.evaluate('''async()=>{const first=Pages.add({name:'Deep origin'}).id;let prev=first;for(let i=1;i<=6;i++){const next=Pages.add({name:'Deep sequence '+i}).id;Nest.place(prev,0);prev=next;}Pages.open(first);const snap=snapshot(),h=hi,u=uid;let msg;try{await LIVE.ops.place_page({page:prev,at:0});msg='unexpected success'}catch(e){msg=e.message}return {msg,same:snapshot()===snap&&hi===h&&uid===u,links:Pages.list().length}}''')
    assert deep['same'] and 'cycle' in deep['msg'],deep
    print('PASS: six-level indirect cycle rejected before mutation, independent of renderer recursion limit',flush=True)
    assert not errors,errors
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
