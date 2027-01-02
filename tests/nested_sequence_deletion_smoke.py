"""Removing a source sequence must never retarget old placements to a new unrelated sequence."""
import os
from playwright.sync_api import sync_playwright


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');window.__files=[];window.__handle={name:'Sequence deletion.rip',getFile:async()=>new File([__files.at(-1)],'Sequence deletion.rip'),createWritable:async()=>{let data;return{write:async v=>{data=v},close:async()=>{__files.push(data)},abort:async()=>{}}}};window.showSaveFilePicker=async()=>__handle;window.showOpenFilePicker=async()=>[__handle];""")
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=sequence-delete',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    info=page.evaluate('''()=>{resizeComp(320,180);S.dur=3;S.bg='#e01a27';const source=Pages.current().id;Pages.rename(source,'Red source');refresh();
      const a=Pages.add({name:'First composite'}).id,l1=Nest.place(source,0);l1.p.pageBg='show';const kept1=makeLayer('rect',{x:25,y:25,w:30,h:30,fill:'#19ab42'},'Keep green').id;refresh();
      const b=Pages.add({name:'Second composite'}).id,l2=Nest.place(source,0);l2.p.pageBg='show';const kept2=makeLayer('rect',{x:25,y:25,w:30,h:30,fill:'#19ab42'},'Keep green too').id;refresh();
      window.__scan=()=>Pages.list().map(p=>{const d=p.data||S;return {id:p.id,name:p.name,layers:d.layers.map(l=>({id:l.id,type:l.type,to:l.p.pageId||null,name:l.name}))}});
      window.__pixel=id=>{const l=S.layers.find(l=>l.id===id),c=l&&Nest.frame(l,.1);return c?[...c.getContext('2d').getImageData(160,90,1,1).data]:null};
      const pixel=__pixel(l2.id);Pages.open(source);return {source,a,b,l1:l1.id,l2:l2.id,kept1,kept2,pixel};}''')
    assert info['pixel'][0]>200 and info['pixel'][2]<70,info
    before=page.evaluate('__scan()');page.evaluate('window.__snap=snapshot();window.__historyAt=hi')
    refusal=page.evaluate('''async id=>{try{await LIVE.ops.pages({action:'delete',page:id});return 'unexpected success'}catch(e){return e.message}}''',info['source'])
    assert 'placement' in refusal and page.evaluate('snapshot()===__snap&&hi===__historyAt'),refusal
    print('PASS: programmatic delete cannot silently cascade across source placements',flush=True)
    def delete_source():
        page.locator('#pagebtn').dispatch_event('click');page.locator('.pop:not(.out) .mitem').filter(has_text='Delete Red source').dispatch_event('click')
    delete_source()
    dialog=page.locator('.modal-wrap:not(.out)')
    if dialog.count():
        msg=dialog.inner_text();print('Actual source deletion confirmation',msg,flush=True)
        assert '2' in msg and 'sequence' in msg,msg
        dialog.get_by_role('button',name='Cancel',exact=True).dispatch_event('click');assert page.evaluate('snapshot()===__snap&&hi===__historyAt')
        delete_source();page.evaluate('id=>Pages.rename(id,"Temporarily changed")',info['b']);dialog.get_by_role('button',name='Delete',exact=True).dispatch_event('click')
        assert page.evaluate('id=>Pages.list().some(p=>p.id===id)',info['source'])
        page.evaluate('id=>Pages.rename(id,"Second composite")',info['b'])
        print('PASS: stale confirmation cannot delete after intervening project edit',flush=True)
        delete_source();dialog.get_by_role('button',name='Delete',exact=True).dispatch_event('click')
    else: print('No confirmation for referenced source deletion',flush=True)
    page.wait_for_function('id=>!Pages.list().some(p=>p.id===id)',arg=info['source'])
    after=page.evaluate('__scan()');dangling=[l for p in after for l in p['layers'] if l['to']==info['source']]
    if dangling:
        result=page.evaluate('''p=>{const fresh=Pages.add({name:'Unrelated blue',background:'#1e42f2'}).id;Pages.open(p.a);return {fresh,old:p.source,pixel:__pixel(p.l1),dangling:__scan()}}''',info)
        print('Actual baseline old placement now shows unrelated new sequence',result,flush=True)
        assert not dangling,dangling
    assert len(after)==2 and all(any(l['id']==info['kept1'] or l['id']==info['kept2'] for l in p['layers']) for p in after),after
    page.locator('#undo').dispatch_event('click');assert page.evaluate('__scan()')==before
    page.locator('#redo').dispatch_event('click');assert page.evaluate('__scan()')==after
    page.locator('#undo').dispatch_event('click');assert page.evaluate('__scan()')==before
    page.evaluate('id=>Pages.open(id)',info['b']);assert page.evaluate('__pixel',info['l2'])==info['pixel']
    print('PASS: actual Cancel keeps exact project/history; Undo restores original source/placements and real red pixels',flush=True)
    # Return to the source and repeat the confirmed deletion. Legacy files may
    # already contain a dangling placement; new pages must not adopt its ID.
    page.evaluate('id=>Pages.open(id)',info['source']);delete_source();dialog.get_by_role('button',name='Delete',exact=True).dispatch_event('click');page.wait_for_function('id=>!Pages.list().some(p=>p.id===id)',arg=info['source'])
    page.locator('#save').dispatch_event('click');page.wait_for_function('__files.length===1 && !savingProject')
    page.evaluate('window.__old=S');page.locator('#open').dispatch_event('click');page.wait_for_function('S!==__old && !dirty')
    assert page.evaluate('__scan()')==after
    print('PASS: actual portable Save/Open preserves coherent deletion and unrelated layers',flush=True)
    safe=page.evaluate('''p=>{Pages.open(p.a);const legacy=makeLayer('page',{pageBg:'show'},'Legacy missing source');legacy.p.pageId=p.source;refresh();const fresh=Pages.add({name:'Unrelated blue',background:'#1e42f2'}).id;Pages.open(p.a);return {fresh,old:p.source,pixel:__pixel(legacy.id),layers:__scan()}}''',info)
    assert safe['fresh']!=safe['old'] and safe['pixel'] is None,safe
    assert not errors,errors
    print('PASS: legacy dangling reference cannot be silently rebound to newly-created unrelated page',flush=True)
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
