"""Actual optical/blend and temporal-noise derived frames belong to their source footage."""
import os,base64,subprocess
from playwright.sync_api import sync_playwright


def footage(color):
    raw=subprocess.check_output(['ffmpeg','-v','error','-f','lavfi','-i',f'color={color}:s=320x180:r=10:d=2','-c:v','libvpx','-f','webm','-'])
    return 'data:video/webm;base64,'+base64.b64encode(raw).decode()


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script('''sessionStorage.setItem('riptide.open','1');window.__videos=[];const make=document.createElement.bind(document);document.createElement=(tag,...args)=>{const x=make(tag,...args);if(tag.toLowerCase()==='video')__videos.push(x);return x};
      window.showOpenFilePicker=async()=>{window.__wasPendingAtOpen=window.__pendingDone===false;return [{name:'Blue replacement.rip',getFile:async()=>new File([__next],'Blue replacement.rip')}];};''')
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=processed-video-ownership',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    first=page.evaluate('''async ([red,blue])=>{window.__red=red;resizeComp(320,180);S.dur=2;const f=new File([await(await fetch(red)).blob()],'Original red.webm',{type:'video/webm'});const [id]=await addAssets([f]);S.assets[id].tgrid={dur:.1,b:0};addImageLayer(id);addImageLayer(id);const [a,b]=S.layers;a.p.tween='blend';b.p.tnr=70;b.p.tnrSpan=1;
      window.__id=id;window.__a=a.id;window.__b=b.id;window.__pixel=c=>[...c.getContext('2d').getImageData(100,100,1,1).data];window.__smooth=async(a,b)=>{a.in=0;a.out=1;b.in=1;b.out=2;b.tin={kind:"smooth",dur:.2,dir:"left"};await Tween.prepare(1.1);const c=Tween.cut(b,1.1);a.out=2;b.in=0;delete b.tin;return c};
      exporting=true;const A=await Tween.make(a,.025),B=await TimeNR.make(b,.2);a.p.tween="flow";const F=await Tween.make(a,.025);a.p.tween="none";b.p.tnr=0;const C=await __smooth(a,b);exporting=false;window.__old=[A,B,F,C];window.__hidden=__videos.filter(v=>v._url===VURL[id]&&!Object.values(VEL).includes(v));
      const saved=JSON.parse(await serialize());saved.project.assets[id].src=blue;saved.project.assets[id].name='Original blue.webm';window.__next=JSON.stringify(saved);return {blend:__pixel(A),nr:__pixel(B),flow:__pixel(F),cut:__pixel(C),bytes:__old.reduce((s,c)=>s+c.width*c.height*4,0),hidden:__hidden.length};}''',[footage('red'),footage('blue')])
    print('Original processed fixture prepared',first,flush=True)
    assert first['blend'][0]>200 and first['nr'][0]>200 and first['flow'][0]>200 and first['cut'][0]>200 and first['hidden']>=2,first
    page.locator('#open').dispatch_event('click');page.get_by_role('button',name='Discard',exact=True).dispatch_event('click');print('Actual Open dispatched',flush=True);page.wait_for_function("projectName==='Blue replacement'&&!dirty&&!!VURL[__id]",timeout=60000)
    page.wait_for_function('()=>{const v=videoEl(S.layers.find(l=>l.id===__a));return v?.readyState>=2}',timeout=60000)
    after=page.evaluate('''()=>{const a=S.layers.find(l=>l.id===__a),b=S.layers.find(l=>l.id===__b);a.p.tween='blend';b.p.tnr=70;const v=videoEl(a),cv=document.createElement('canvas');cv.width=1;cv.height=1;const g=cv.getContext('2d');g.drawImage(v,0,0,1,1);exporting=true;const blend=Tween.frame(a,.025),nr=TimeNR.frame(b,.2);a.p.tween='flow';const flow=Tween.frame(a,.025);a.p.tween='none';b.p.tnr=0;a.out=1;b.in=1;b.tin={kind:'smooth',dur:.2,dir:'left'};const cut=Tween.cut(b,1.1);a.out=2;b.in=0;delete b.tin;exporting=false;return {direct:[...g.getImageData(0,0,1,1).data],cachedBlend:blend?__pixel(blend):null,cachedNR:nr?__pixel(nr):null,cachedFlow:flow?__pixel(flow):null,cachedCut:cut?__pixel(cut):null,oldBytes:__old.reduce((s,c)=>s+c.width*c.height*4,0),oldSources:__hidden.map(v=>v.getAttribute('src'))};}''')
    print('Actual original red processed',first,'after same-ID blue Open',after,flush=True)
    assert after['direct'][2]>200 and after['direct'][0]<50,after
    assert after['oldBytes']==0 and all(x is None for x in after['oldSources']),after
    updated=page.evaluate('''async()=>{const a=S.layers.find(l=>l.id===__a),b=S.layers.find(l=>l.id===__b);a.p.tween='blend';b.p.tnr=70;exporting=true;const A=await Tween.make(a,.025),B=await TimeNR.make(b,.2);a.p.tween='flow';const F=await Tween.make(a,.025);a.p.tween='none';b.p.tnr=0;const C=await __smooth(a,b);exporting=false;window.__fresh=[A,B,F,C];return {blend:__pixel(A),nr:__pixel(B),flow:__pixel(F),cut:__pixel(C)}}''')
    assert all(p[2]>200 and p[0]<50 for p in updated.values()),updated
    print('PASS: blend, optical flow, temporal NR and Smooth Cut all render actual replacement blue pixels',flush=True)
    page.evaluate('window.__blueBlob=VBLOB[__id];window.__blueHidden=__videos.filter(v=>v._url===VURL[__id]&&!Object.values(VEL).includes(v))')
    page.locator('[data-rm="'+page.evaluate('__id')+'"]').dispatch_event('click');page.get_by_role('button',name='Remove',exact=True).dispatch_event('click');page.wait_for_function('!S.assets[__id]')
    assert page.evaluate('__fresh.every(c=>c.width*c.height===0)&&__blueHidden.every(v=>!v.getAttribute("src"))&&VBLOB[__id]===__blueBlob')
    page.locator('#undo').dispatch_event('click');assert page.evaluate('!!S.assets[__id]&&VBLOB[__id]===__blueBlob')
    page.evaluate('''async()=>{const a=S.layers.find(l=>l.id===__a);a.p.tween='blend';exporting=true;const f=await Tween.make(a,.025);a.p.tween='none';exporting=false;if(__pixel(f)[2]<200)throw Error('Undo footage wrong');__fresh=[f]}''')
    print('PASS: actual library Remove frees all derived surfaces/hidden decoders without deleting Undo source; Undo recreates blue frame',flush=True)
    page.evaluate('''async()=>{const a=S.layers.find(l=>l.id===__a),b=S.layers.find(l=>l.id===__b);const saved=JSON.parse(await serialize());saved.project.assets[__id].src=__red;window.__next=JSON.stringify(saved);
      delete S.assets[__id].tgrid;a.p.tween='blend';b.p.tnr=70;exporting=true;window.__pendingDone=false;window.__pending=Promise.all([Tween.make(a,.075),TimeNR.make(b,.4)]).then(r=>{__pendingDone=true;return r});a.p.tween='none';b.p.tnr=0;exporting=false;}''')
    assert page.evaluate('!__pendingDone')
    page.evaluate('window.__beforePendingOpen=S');page.locator('#open').dispatch_event('click')
    if page.get_by_role('button',name='Discard',exact=True).count():page.get_by_role('button',name='Discard',exact=True).dispatch_event('click')
    page.wait_for_function('S!==__beforePendingOpen&&!dirty&&!!VURL[__id]',timeout=60000)
    result=page.evaluate('''async()=>({pending:await __pending,wasPending:__wasPendingAtOpen})''')
    assert result=={'pending':[None,None],'wasPending':True},result
    red=page.evaluate('''async()=>{const a=S.layers.find(l=>l.id===__a),b=S.layers.find(l=>l.id===__b);a.p.tween='blend';b.p.tnr=70;exporting=true;const A=await Tween.make(a,.075),B=await TimeNR.make(b,.4);a.p.tween='none';b.p.tnr=0;exporting=false;window.__fresh=[A,B];return [__pixel(A),__pixel(B)]}''')
    assert all(p[0]>200 and p[2]<50 for p in red),red
    print('PASS: genuine pending old video/grid reads canceled by actual Open; replacement red effects do not receive stale blue frames',flush=True)
    page.locator('#new').dispatch_event('click');
    if page.get_by_role('button',name='Discard',exact=True).count():page.get_by_role('button',name='Discard',exact=True).dispatch_event('click')
    page.wait_for_function("projectName==='Untitled' && S.layers.length===0")
    assert page.evaluate('__fresh.every(c=>c.width*c.height===0)')
    assert not errors,errors
    print('PASS: same-ID Open uses correct blue processed frames and New releases actual derived canvas backing and hidden decoders',flush=True)
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
