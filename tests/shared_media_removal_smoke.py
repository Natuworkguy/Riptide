"""Real multi-sequence shared media removal, cancellation, undo and Save/Open."""
import os
from playwright.sync_api import sync_playwright
from split_audio_retention_smoke import fixture as video_fixture
from audio_library_smoke import fixture as audio_fixture


def run(browser):
    page=browser.new_page(viewport={'width':1280,'height':800})
    errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script('''sessionStorage.setItem('riptide.open','1'); window.__files=[];
      window.__handle={name:'Shared media.rip',getFile:async()=>new File([__files.at(-1)],'Shared media.rip'),createWritable:async()=>{let data;return {write:async v=>{data=v},close:async()=>{__files.push(data)},abort:async()=>{}}}};
      window.showSaveFilePicker=async()=>__handle;window.showOpenFilePicker=async()=>[__handle];''')
    page.goto(os.environ.get('RIPTIDE_URL','http://127.0.0.1:5173')+'?window=shared-media',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    vs=video_fixture()
    info=page.evaluate('''async ([vs,as])=>{resizeComp(320,180);S.dur=4;
      const f=async(s,n,t)=>new File([await(await fetch(s)).blob()],n,{type:t});
      const [v]=await addAssets([await f(vs,'Shared footage.webm','video/webm')]);
      const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;const ctx=canvas.getContext('2d');ctx.fillStyle='#34b';ctx.fillRect(0,0,32,32);
      const [i]=await addAssets([await f(canvas.toDataURL(),'Shared.png','image/png')]);
      ctx.fillStyle='#a51';ctx.fillRect(0,0,32,32);const [other]=await addAssets([await f(canvas.toDataURL(),'Other.png','image/png')]);
      await addAssets([await f(as,'Shared.wav','audio/wav')]);const a=allClips()[0][1].sound;
      addImageLayer(i);addImageLayer(v);await Split.split(S.layers.at(-1));const split=allClips().find(([,c])=>c.sound!==a)[1].sound;
      const first=Pages.current().id;const second=Pages.add({name:'Second'}).id;addImageLayer(i);addImageLayer(v);addClip(a,0);
      const third=Pages.add({name:'Unrelated'}).id;addImageLayer(other);Pages.open(second);
      window.__scan=()=>Pages.list().map(p=>{const d=p.data||S;return {id:p.id,layers:d.layers.map(l=>l.p.asset).filter(Boolean),clips:(d.audioTracks||[]).flatMap(t=>t.clips.map(c=>({sound:c.sound,link:c.link||null})))}});
      return {v,i,other,a,split,first,second,third};}''',[vs,audio_fixture()])
    def remove(id, sound=False):
        page.locator(f"[data-rm{'-sound' if sound else ''}='{id}']").dispatch_event('click')
    def dialog(): return page.locator('.modal-wrap:not(.out)')
    def confirm(): dialog().get_by_role('button',name='Remove',exact=True).dispatch_event('click')
    def scan(): return page.evaluate('__scan()')
    before=scan();print('Before:',before,flush=True)
    page.evaluate('id=>Pages.open(id)',info['third'])
    assert page.locator(f"[data-asset='{info['i']}'] .used").count()==1
    assert page.locator(f"[data-sound='{info['a']}'] .used").count()==1
    page.evaluate('id=>Pages.open(id)',info['second'])
    remove(info['i']);page.wait_for_function("!!document.querySelector('.modal-wrap:not(.out)')")
    msg=dialog().inner_text();print('Image prompt:',msg,flush=True)
    dialog().get_by_role('button',name='Cancel',exact=True).dispatch_event('click');assert scan()==before
    remove(info['i']);confirm();page.wait_for_function('id=>!S.assets[id]',arg=info['i']);after_image=scan();print('After image:',after_image,flush=True)
    remove(info['a'],True)
    page.wait_for_function("!!document.querySelector('.modal-wrap:not(.out)')")
    amsg=dialog().inner_text();print('Audio prompt:',amsg,flush=True)
    assert '2 audio clips in 2 sequences' in amsg,amsg
    dialog().get_by_role('button',name='Cancel',exact=True).dispatch_event('click');assert scan()==after_image
    remove(info['a'],True);confirm()
    page.wait_for_function('id=>!S.sounds[id]',arg=info['a']);after_audio=scan();print('After audio:',after_audio,flush=True)
    assert all(info['i'] not in p['layers'] for p in after_image),after_image
    assert all(c['sound']!=info['a'] for p in after_audio for c in p['clips']),after_audio
    assert '2 layers' in msg and '2 sequences' in msg,msg
    page.locator('#undo').dispatch_event('click');assert any(c['sound']==info['a'] for c in scan()[0]['clips'])
    page.locator('#undo').dispatch_event('click');assert scan()==before
    page.locator('#redo').dispatch_event('click');page.locator('#redo').dispatch_event('click');assert scan()==after_audio
    remove(info['v']);confirm();page.wait_for_function('id=>!S.assets[id]',arg=info['v']);after_video=scan()
    assert all(info['v'] not in p['layers'] for p in after_video),after_video
    assert after_video[0]['clips']==[{'sound':info['split'],'link':None}],after_video
    assert after_video[2]==before[2]
    page.locator('#save').dispatch_event('click');page.wait_for_function('__files.length===1 && !savingProject')
    assert page.evaluate('v=>JSON.parse(__files[0]).project.sounds[v.split].src',info)==vs
    page.evaluate('window.__before=S');page.locator('#open').dispatch_event('click');page.wait_for_function('S!==__before && !dirty')
    assert scan()==after_video
    assert not errors,errors
    print('PASS: all-page removal, Cancel, Undo/Redo, unrelated sequence and exact split source preserved through actual Save/Open',flush=True)
    page.close()

if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        try:run(browser)
        finally:browser.close()
