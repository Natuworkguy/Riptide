"""Real Guide sandbox, Mac menu/Open/New, cancellation and original media integrity."""
import base64
import os
import subprocess
from playwright.sync_api import sync_playwright


def fixtures():
    video=subprocess.check_output(["ffmpeg","-v","error","-f","lavfi","-i","color=red:s=64x36:r=10:d=1","-c:v","libvpx","-an","-f","webm","-"])
    audio=subprocess.check_output(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=360:sample_rate=48000:duration=1","-c:a","pcm_s16le","-f","wav","-"])
    return ["data:video/webm;base64,"+base64.b64encode(video).decode(),"data:audio/wav;base64,"+base64.b64encode(audio).decode()]


STATE="""()=>({project:JSON.stringify(S),name:projectName,handle:fileHandle?.name,dirty,
  hist:JSON.stringify(hist),hi,time,sel,selClip,selKey,selKeys,multi:[...multi],
  video:VBLOB[__vid]===__originalVideo,sound:SND[__sid]===__originalSound})"""


def enter(page, during=None):
    page.evaluate("Guides.open('guide:add-shape')")
    if during:
        page.locator("[data-demo='add-shape']").evaluate("(b)=>{b.click();window.riptideMenu('"+during+"');}")
    else:
        page.locator("[data-demo='add-shape']").dispatch_event("click")
    page.wait_for_function("Guides.inDemo && document.querySelector('.gdemobar [data-d=back]:not([disabled])')",timeout=90000)


def run(browser):
    page=browser.new_page(viewport={"width":1280,"height":800})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');
      window.__io={opens:0,saves:[],cancel:false};
      window.__handle={name:'Precious.rip',createWritable:async()=>{let data;return {write:async v=>data=v,close:async()=>{__io.saves.push(data);},abort:async()=>{}}}};
      window.showSaveFilePicker=async()=>__handle;
      window.showOpenFilePicker=async()=>{
        __io.opens++;
        if(__io.defer) await new Promise(resolve=>{__io.release=resolve;});
        if(__io.cancel) throw new DOMException('Cancelled','AbortError');
        return [{name:'Other.rip',getFile:async()=>new File([__io.candidate||JSON.stringify({format:'riptide',version:3,project:{w:320,h:180,dur:3,bg:'#fff',assets:{},sounds:{},layers:[],audioTracks:[]}})],'Other.rip')}];
      };
    """)
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"?window=guide-project-safety",wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    page.evaluate("""async ([video,audio])=>{
      resizeComp(320,180);
      const f=new File([await(await fetch(video)).blob()],'Original footage.webm',{type:'video/webm'});
      const [vid]=await addAssets([f]);addImageLayer(vid);
      const c=await addSound('Original sound.wav',audio,0);
      window.__vid=vid;window.__sid=c.sound;window.__originalVideo=VBLOB[vid];window.__originalSound=SND[c.sound];
      seek(.5);
    }""",fixtures())
    page.locator("#save").dispatch_event("click")
    page.wait_for_function("!savingProject && __io.saves.length===1 && !dirty")
    before=page.evaluate(STATE)
    # The actual desktop menu remains callable while the editor is inert
    # during the demo's first asynchronous preparation turn.
    enter(page,"open")
    baseline=page.evaluate("({opens:__io.opens,name:projectName,video:VBLOB[__vid]===__originalVideo,sound:SND[__sid]===__originalSound})")
    assert baseline=={"opens":0,"name":"Precious","video":True,"sound":True},baseline
    page.locator("[data-d=back]").dispatch_event("click")
    page.wait_for_function("!Guides.inDemo")
    assert page.evaluate(STATE)==before
    print("PASS: Open native menu during guide preparation cannot replace the project or destroy original media",flush=True)
    # A demo uses its own edits. Opening another file must consider the
    # clean original, not require a discard confirmation for the demo.
    enter(page)
    page.evaluate("__io.cancel=true")
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("__io.opens===1 && !Guides.inDemo",timeout=30000)
    assert page.evaluate(STATE)==before
    assert not page.locator(".modal-wrap:not(.out)").count()
    print("PASS: cancel Open after a finished demo returns clean original project without false unsaved warning",flush=True)
    # A dirty original must be restored BEFORE asking about a new project.
    page.evaluate("newLayer('text'); seek(.75)")
    dirty_before=page.evaluate(STATE)
    enter(page)
    page.evaluate("window.riptideMenu('new')")
    page.get_by_text("Discard unsaved changes?",exact=True).wait_for(timeout=30000)
    assert not page.evaluate("Guides.inDemo")
    assert page.evaluate(STATE)==dirty_before
    page.get_by_role("button",name="Cancel",exact=True).dispatch_event("click")
    page.wait_for_function("!document.querySelector('.modal-wrap:not(.out)')")
    assert page.evaluate(STATE)==dirty_before
    print("PASS: New asks about restored dirty original; Cancel leaves full media, selection and history unchanged",flush=True)
    # A malformed file after a real discard confirmation must still leave
    # the original in the editor, not a demo or a half-open replacement.
    enter(page)
    page.evaluate("__io.cancel=false;__io.candidate='not a valid project'")
    page.locator("#open").dispatch_event("click")
    page.get_by_role("button",name="Discard",exact=True).dispatch_event("click")
    page.get_by_text("Could not open file",exact=True).wait_for(timeout=30000)
    assert page.evaluate(STATE)==dirty_before
    page.get_by_role("button",name="OK",exact=True).dispatch_event("click")
    print("PASS: Open invalid project after demo and confirmation preserves the dirty user project",flush=True)
    enter(page)
    # Exercise the exact previously destructive pruning boundary. An edited
    # playing demo commits its last change when the Save wrapper leaves it.
    page.evaluate("()=>{if(!playing)togglePlay();commits=24;S.bg='#00ff00';}")
    page.locator("#save").dispatch_event("click")
    try:
        page.wait_for_function("!Guides.inDemo && !savingProject && __io.saves.length===2 && !dirty")
    except Exception:
        print("Save diagnostic",page.evaluate("({demo:Guides.inDemo,savingProject,dirty,saves:__io.saves.length,name:projectName,status:document.querySelector('#status').textContent,modal:document.querySelector('.modal-wrap:not(.out)')?.textContent,video:!!VBLOB[__vid],sound:!!SND[__sid]})"),flush=True)
        raise
    assert page.evaluate("""()=>{const p=JSON.parse(__io.saves[1]).project;return p.assets[__vid].src && p.sounds[__sid].src===__originalSound && p.layers.some(l=>l.type==='text') && !p.layers.some(l=>l.name==='Clay square');}""")
    assert page.evaluate("VBLOB[__vid]===__originalVideo && SND[__sid]===__originalSound")
    print("PASS: Save from playing demo at the cache-pruning boundary writes original edit and exact media, never practice layers",flush=True)
    clean=page.evaluate(STATE)
    page.evaluate("__io.defer=true;__io.candidate='broken file from delayed picker'")
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("!!__io.release")
    enter(page)
    page.evaluate("__io.defer=false;__io.release();delete __io.release")
    page.get_by_text("Could not open file",exact=True).wait_for(timeout=30000)
    assert not page.evaluate("Guides.inDemo")
    assert page.evaluate(STATE)==clean
    page.get_by_role("button",name="OK",exact=True).dispatch_event("click")
    print("PASS: delayed Open picker completion after a demo starts rechecks sandbox before file adoption",flush=True)
    page.evaluate("newLayer('text')")
    dirty_before=page.evaluate(STATE)
    enter(page)
    page.evaluate("""()=>{const dt=new DataTransfer();dt.items.add(new File(['invalid'],'Dropped.rip',{type:'application/x-riptide+json'}));
      window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));}""")
    page.get_by_text("Discard unsaved changes?",exact=True).wait_for(timeout=30000)
    assert page.evaluate(STATE)==dirty_before and not page.evaluate("Guides.inDemo")
    page.get_by_role("button",name="Cancel",exact=True).dispatch_event("click")
    assert page.evaluate(STATE)==dirty_before
    print("PASS: dropped project file from guide restores original before discard confirmation",flush=True)
    assert not errors,errors
    page.close()


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        try:run(browser)
        finally:browser.close()
