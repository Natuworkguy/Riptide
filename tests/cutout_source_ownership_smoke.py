"""Actual editor cut-out compositing with deterministic original fixture masks.

The fixture endpoint supplies known masks to test browser source ownership, not
the ONNX model's segmentation accuracy. No downloads or user footage.
"""
import base64, io, os
from PIL import Image
from playwright.sync_api import sync_playwright
from nested_video_instances_smoke import footage


def png(color, size=(320,180)):
    b=io.BytesIO();Image.new('RGB',size,color).save(b,format='PNG')
    return 'data:image/png;base64,'+base64.b64encode(b.getvalue()).decode()


def mask_for(body):
    image=Image.open(io.BytesIO(body)).convert('RGB')
    red,_,blue=image.getpixel((image.width//2,image.height//2))
    mask=Image.new('L',image.size,0)
    if red>blue:mask.paste(255,(0,0,image.width//2,image.height))
    else:mask.paste(255,(image.width//2,0,image.width,image.height))
    out=io.BytesIO();mask.save(out,format='PNG');return out.getvalue()


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    requests=[];held=[];hold=[False]
    def mask(route):
        data=route.request.post_data_buffer
        requests.append(data)
        if hold[0]: held.append((route,data));return
        route.fulfill(status=200,body=mask_for(data),content_type='image/png')
    page.route('**/api/cutout/mask',mask)
    page.add_init_script('''sessionStorage.setItem('riptide.open','1');window.showOpenFilePicker=async()=>[{name:'Blue replacement.rip',getFile:async()=>new File([__next],'Blue replacement.rip')}];''')
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=cutout-lifetime',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    first=page.evaluate('''async ([red,blue])=>{window.__red=red;resizeComp(320,180);S.dur=2;
      const f=new File([await(await fetch(red)).blob()],'Original red.png',{type:'image/png'});const [id]=await addAssets([f]);addImageLayer(id);const l=S.layers.at(-1);Object.assign(l.p,{cutout:true,x:160,y:90,w:320,h:180,cutEdge:1,cutGrow:0});window.__id=id;window.__layer=l.id;
      window.__pixels=c=>{const g=c.getContext('2d');return [[...g.getImageData(80,90,1,1).data],[...g.getImageData(240,90,1,1).data]]};
      window.__actual=async()=>{const l=S.layers.find(x=>x.id===__layer),im=imageFor(l.p.asset);await im.decode();await Cutout.ready([[l,im]]);const cut=Cutout.frame(l,im,l.p),cv=document.createElement('canvas');cv.width=320;cv.height=180;renderScene(cv.getContext('2d'),0,1,{frame:true});return {cut,cutPixels:__pixels(cut),framePixels:__pixels(cv)};};
      const before=await __actual();window.__before=before.cut;const saved=JSON.parse(await serialize());saved.project.assets[id].src=blue;saved.project.assets[id].name='Original blue.png';window.__next=JSON.stringify(saved);return {cut:before.cutPixels,frame:before.framePixels,bytes:__before.width*__before.height*4};}''',[png('red'),png('blue')])
    print('Original actual cut',first,flush=True)
    assert first['cut'][0][0]>200 and first['cut'][1][3]==0,first
    page.locator('#open').dispatch_event('click');page.get_by_role('button',name='Discard',exact=True).dispatch_event('click')
    page.wait_for_function("projectName==='Blue replacement'&&!dirty",timeout=60000)
    after=page.evaluate('''async()=>{const got=await __actual();window.__new=got.cut;return {cut:got.cutPixels,frame:got.framePixels,oldBytes:__before.width*__before.height*4}}''')
    print('Same-ID replacement actual cut',after,'mask requests',len(requests),flush=True)
    assert after['cut'][0][3]==0 and after['cut'][1][2]>200,after
    assert after['oldBytes']==0 and len(requests)>=2,after
    print('PASS: same-ID replacement renders blue-right, not original red-left, and frees old backing',flush=True)
    page.locator('[data-rm="'+page.evaluate('__id')+'"]').dispatch_event('click');page.get_by_role('button',name='Remove',exact=True).dispatch_event('click')
    page.wait_for_function('!S.assets[__id]')
    assert page.evaluate('__new.width*__new.height===0')
    page.locator('#undo').dispatch_event('click')
    undo=page.evaluate('''async()=>{const got=await __actual();window.__new=got.cut;return got.cutPixels}''')
    assert undo[0][3]==0 and undo[1][2]>200,undo
    print('PASS: actual Remove frees cutout backing; Undo reconstructs exact blue source pixels',flush=True)
    hold[0]=True
    page.evaluate('''async()=>{const saved=JSON.parse(await serialize());saved.project.assets[__id].src=__red;window.__next=JSON.stringify(saved);Cutout.clear();
      const l=S.layers.find(x=>x.id===__layer), im=imageFor(__id);window.__pendingDone=false;window.__pending=Cutout.ready([[l,im]]).then(()=>{__pendingDone=true});}''')
    for _ in range(100):
        if held:break
        page.wait_for_timeout(100)
    assert held and not page.evaluate('__pendingDone')
    hold[0]=False
    page.evaluate('window.__oldProject=S');page.locator('#open').dispatch_event('click')
    if page.get_by_role('button',name='Discard',exact=True).count():page.get_by_role('button',name='Discard',exact=True).dispatch_event('click')
    page.wait_for_function('S!==__oldProject&&!dirty',timeout=60000)
    page.wait_for_function('__pendingDone',timeout=30000)
    for route,data in held:
        try:route.fulfill(status=200,body=mask_for(data),content_type='image/png')
        except Exception:pass   # the old request was actually aborted
    fresh=page.evaluate('''async()=>{const got=await __actual();return got.cutPixels}''')
    assert fresh[0][0]>200 and fresh[1][3]==0 and not page.evaluate('Cutout.failed'),fresh
    print('PASS: genuine pending blue request canceled by Open; red replacement gets its own mask',flush=True)
    # Real full-resolution canvas allocations for 12 distinct edge settings.
    stats=page.evaluate('''async src=>{const [id]=await addAssets([new File([await(await fetch(src)).blob()],'Full HD test.png',{type:'image/png'})]);addImageLayer(id);const l=S.layers.at(-1),im=imageFor(id);await im.decode();await Cutout.ready([[l,im]]);window.__large=[];
      for(let i=0;i<12;i++)__large.push(Cutout.frame(l,im,{cutGrow:i/3,cutEdge:1+i/4}));return {retained:__large.reduce((n,c)=>n+c.width*c.height*4,0),freed:__large.filter(c=>c.width===0).length,latest:[...__large.at(-1).getContext('2d').getImageData(1500,540,1,1).data]};}''',png('blue',(1920,1080)))
    assert stats['retained']<=64*1024*1024 and stats['freed']>=4 and stats['latest'][2]>200,stats
    print('PASS: actual 12 Full HD canvases, requested 99,532,800 RGBA bytes; retained',stats,flush=True)
    page.locator('#new').dispatch_event('click');page.get_by_role('button',name='Discard',exact=True).dispatch_event('click')
    page.wait_for_function('projectName==="Untitled"&&!dirty')
    assert page.evaluate('__large.every(c=>c.width*c.height===0)')
    print('PASS: actual New releases every retained cutout canvas',flush=True)
    page.evaluate('''async src=>{resizeComp(320,180);S.dur=4;const [id]=await addAssets([new File([await(await fetch(src)).blob()],'Original colour motion.webm',{type:'video/webm'})]);addImageLayer(id);const l=S.layers.at(-1);Object.assign(l.p,{cutout:true,x:160,y:90,w:320,h:180,cutEdge:1,cutGrow:0});window.__vidlayer=l.id;
      window.__videoCut=async t=>{time=t;await seekVideos(t);const l=S.layers.find(x=>x.id===__vidlayer),v=videoFrame(l,t),c=document.createElement("canvas");c.width=S.w;c.height=S.h;renderScene(c.getContext("2d"),t,1,{frame:true});return {at:v.currentTime,px:__pixels(c)};};}''',footage())
    page.wait_for_function('VEL[__vidlayer]?.readyState>=2',timeout=60000)
    red=page.evaluate('__videoCut(.2)');blue=page.evaluate('__videoCut(2.4)');back=page.evaluate('__videoCut(.2)')
    assert red['px'][0][0]>200 and red['px'][1]==[255,255,255,255] and blue['px'][0]==[255,255,255,255] and blue['px'][1][2]>200 and back['px']==red['px'],(red,blue,back)
    print('PASS: one real video at different media times renders red-left, blue-right and exact red revisit',red,blue,back,flush=True)
    assert not errors,errors
    page.close()


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
