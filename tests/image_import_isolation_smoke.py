"""Actual Chromium image and numbered render-frame imports cannot leak to another project."""
import os
from playwright.sync_api import sync_playwright


def run(browser):
    page=browser.new_page(viewport={"width":1280,"height":800})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');
      window.__target=JSON.stringify({format:'riptide',version:3,project:{w:320,h:180,bg:'#fff',dur:3,assets:{},sounds:{},audioTracks:[],layers:[{id:1,type:'rect',name:'Unrelated target',p:{x:160,y:90,w:20,h:20,fill:'#d9b5a0'},keys:{}}]}});
      window.showOpenFilePicker=async()=>[{name:'Other project.rip',getFile:async()=>new File([__target],'Other project.rip')}];
      window.__png=async(w,h,paint,name)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');
        g.fillStyle=paint;g.fillRect(0,0,w,h);g.fillStyle='#f0eeee';g.fillRect(0,h/2,w/3,h/4);
        const b=await new Promise(r=>c.toBlob(r,'image/png'));return new File([b],name,{type:'image/png'});};
    """)
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"?window=image-import-isolation",wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    # Real PNG decode finishes, with only the return to the importer delayed.
    page.evaluate("""async ()=>{
      const f=await __png(1536,1024,'#32689b','Original still.png');
      window.__imageSource=await readURL(f);window.__decode=HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode=async function(){await __decode.call(this);if(this.src===__imageSource)await new Promise(r=>{window.__releaseImage=r});};
      window.__pending=addAssets([f]);
    }""")
    page.wait_for_function("!!window.__releaseImage",timeout=30000)
    page.evaluate("window.__oldProject=S")
    page.locator("#new").dispatch_event("click")
    page.wait_for_function("S!==__oldProject && projectName==='Untitled'")
    image=page.evaluate("""async ()=>{HTMLImageElement.prototype.decode=__decode;__releaseImage();await __pending;
      return{assets:Object.values(S.assets).map(a=>a.name),cached:Object.values(IMG).some(i=>i._src===__imageSource),layers:S.layers.length};}""")
    print("Delayed real PNG result",image,flush=True)
    # Start fresh again for the unrelated numbered render bundle.
    page.evaluate("window.__oldProject=S")
    page.locator("#new").dispatch_event("click")
    page.wait_for_function("S!==__oldProject")
    page.evaluate("""async ()=>{
      window.__frames=await Promise.all(['#cc322e','#31aa6a','#406ba6'].map((paint,i)=>__png(96,54,paint,'shot_000'+(i+1)+'.png')));
      window.__transcode=Proxies.playable;
      Proxies.playable=async file=>{const c=await __transcode(file);window.__converted=c;await new Promise(r=>{window.__releaseSequence=r});return c;};
      window.__pending=addAssets(__frames);
    }""")
    page.get_by_role("button",name="As one clip",exact=True).dispatch_event("click")
    page.wait_for_function("!!window.__releaseSequence",timeout=120000)
    assert page.evaluate("__converted.size>0")
    page.evaluate("window.__oldProject=S")
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("S!==__oldProject && projectName==='Other project'")
    sequence=page.evaluate("""async ()=>{Proxies.playable=__transcode;__releaseSequence();await __pending;
      return{assets:Object.values(S.assets).map(a=>a.name),blobs:Object.keys(VBLOB).length,layers:S.layers.map(l=>l.name)};}""")
    print("Delayed genuine frame-bundle transcode result",sequence,flush=True)
    assert image=={"assets":[],"cached":False,"layers":0},image
    assert sequence=={"assets":[],"blobs":0,"layers":["Unrelated target"]},sequence
    print("PASS: real delayed PNG decode across New and actual frame-bundle transcode across Open cannot attach to replacement project",flush=True)
    # Same operations remain functional when the document does not change.
    good=page.evaluate("""async ()=>{
      const f=await __png(1536,1024,'#32689b','Still.png'),[id]=await addAssets([f]);return{id,meta:S.assets[id],source:await readURL(f)};
    }""")
    assert good["meta"]["w"]==1536 and good["meta"]["h"]==1024 and good["meta"]["src"]==good["source"]
    page.evaluate("()=>{window.__pending=addAssets(__frames);}")
    page.get_by_role("button",name="As one clip",exact=True).dispatch_event("click")
    bundle=page.evaluate("""async ()=>{const [id]=await __pending;const a=S.assets[id];addImageLayer(id);return{meta:a,blob:VBLOB[id].size,layers:S.layers.map(l=>l.name)};}""")
    assert bundle["meta"]["sequence"]["frames"]==3 and bundle["blob"]>0 and bundle["layers"][0]=="Unrelated target",bundle
    assert len(bundle["layers"])==2
    print("PASS: normal PNG retains exact source bytes and genuine three-frame clip remains editable and placeable",flush=True)
    # A drop targets the sequence visible when it starts. The file library
    # is shared, so after switching pages it may still finish there but must
    # not automatically land on the other page's canvas.
    page.evaluate("""async ()=>{
      const f=await __png(200,100,'#8844aa','Sequence drop.png');
      const src=await readURL(f),decode=HTMLImageElement.prototype.decode;
      window.__restoreDrop=()=>{HTMLImageElement.prototype.decode=decode;};
      HTMLImageElement.prototype.decode=async function(){await decode.call(this);if(this.src===src)await new Promise(r=>{window.__releaseDrop=r;});};
      window.__pendingDrop=importAt([f]); window.__firstPage=Pages.current().id;
    }""")
    page.wait_for_function("!!window.__releaseDrop")
    page.evaluate("Pages.add({name:'Second sequence'})")
    switched=page.evaluate("""async()=>{__restoreDrop();__releaseDrop();await __pendingDrop;
      return{layers:S.layers.length,asset:Object.values(S.assets).some(a=>a.name==='Sequence drop.png'),
        firstLayers:S.pages.find(p=>p.id===__firstPage).data.layers.length};}""")
    assert switched=={"layers":0,"asset":True,"firstLayers":2},switched
    page.evaluate("""async()=>{await importAt([await __png(60,40,'#3388aa','Normal canvas drop.png')]);}""")
    assert page.evaluate("S.layers.length===1 && S.assets[S.layers[0].p.asset].name==='Normal canvas drop.png'")
    print("PASS: a drop completing after a sequence switch stays in shared library; normal canvas drop still places its layer",flush=True)
    # The first drop on a brand-new document must still place even when the
    # default sequence's formal ID has not been initialized yet.
    page.evaluate("""async()=>{loadText(JSON.stringify({format:'riptide',version:3,project:{w:320,h:180,dur:3,bg:'#fff',layers:[],assets:{},sounds:{},audioTracks:[]}}),'Fresh.rip');
      await importAt([await __png(60,40,'#00aacc','First drop.png')]);}""")
    assert page.evaluate("S.layers.length===1 && S.assets[S.layers[0].p.asset].name==='First drop.png'")
    print("PASS: first image drop on a fresh document still lands on the canvas",flush=True)
    assert not errors,errors
    page.close()


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        try:run(browser)
        finally:browser.close()
