"""Measure actual RAW/OpenEXR typed-array decoder ownership, not process RSS."""
import os
from playwright.sync_api import sync_playwright
from special_image_import_isolation_smoke import dng_source


def run(browser):
    page=browser.new_page(viewport={"width":1280,"height":800})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');
      window.showOpenFilePicker=async()=>[{name:'Different source.rip',getFile:async()=>new File([__different],'Different source.rip')}];
      // Observe actual module-owned decoder Maps, not copies of their data.
      // The hook retains only the same Map object; count and byte lengths
      // measure arrays still referenced by the application.
      const orig=Map.prototype.set;
      Map.prototype.set=function(k,v){const r=orig.call(this,k,v);
        if(typeof k==='string' && k.startsWith('a') && v?.kind==='dng' && v.data instanceof Float32Array)window.__rawDecoder=this;
        if(typeof k==='string' && k.startsWith('a') && v?.layers instanceof Map && Array.isArray(v.data) && v.data.every(x=>x instanceof Float32Array))window.__exrDecoder=this;
        return r;
      };
      window.__measure=()=>({rawCount:window.__rawDecoder?.size||0,exrCount:window.__exrDecoder?.size||0,
        rawBytes:[...(__rawDecoder?.values()||[])].reduce((n,v)=>n+v.data.byteLength,0),
        exrBytes:[...(__exrDecoder?.values()||[])].reduce((n,v)=>n+v.data.reduce((m,a)=>m+a.byteLength,0),0)});
      window.__makeExr=async color=>{const c=document.createElement('canvas');c.width=1024;c.height=768;const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,c.width,c.height);return new File([await Exr.encode(c)],'HDR.exr',{type:'image/x-exr'});};
    """)
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"?window=pro-image-cache",wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    result=page.evaluate("""async ([a,b])=>{
      const exrA=await __makeExr('#c83a2a'),exrB=await __makeExr('#2965ce');
      const rawA=new File([await(await fetch(a)).blob()],'Sensor.dng',{type:'image/x-adobe-dng'});
      const rawB=new File([await(await fetch(b)).blob()],'Sensor.dng',{type:'image/x-adobe-dng'});
      const [eid,rid]=await addAssets([exrA,rawA]);window.__eid=eid;window.__rid=rid;
      const project=JSON.parse(await serialize());window.__first=JSON.stringify(project);
      project.project.assets[eid].exrSrc=await readURL(exrB);
      project.project.assets[rid].rawSrc=await readURL(rawB);
      // Expected display after re-developing comes from the new actual files.
      window.__exrExpect=Exr.picture(await Exr.decode(await exrB.arrayBuffer()),{ev:0,view:'standard',layer:''}).toDataURL('image/png');
      window.__rawExpect=(await Raw.load(rawB)).src;
      window.__different=JSON.stringify(project);
      return {measure:__measure(),oldExr:S.assets[eid].src!==__exrExpect,oldRaw:S.assets[rid].src!==__rawExpect};
    }""",[dng_source(1024,768),dng_source(1024,768,True)])
    assert result["oldExr"] and result["oldRaw"],result
    actual=result["measure"]
    assert actual=={"rawCount":1,"exrCount":1,"rawBytes":9437184,"exrBytes":12582912},actual
    print("Imported decoded bytes",actual,flush=True)
    # A valid candidate failing during adoption must keep the originals,
    # including in-memory-only decoded source caches.
    restored=page.evaluate("""()=>{
      const real=HistoryPanel.unpack;HistoryPanel.unpack=()=>{throw Error('Deliberate adoption failure');};
      try{loadText(__different,'Must fail.rip');}catch(e){}finally{HistoryPanel.unpack=real;}
      return {measure:__measure(),ids:[!!S.assets[__eid],!!S.assets[__rid]]};
    }""")
    assert restored=={"measure":actual,"ids":[True,True]},restored
    page.locator("#new").dispatch_event("click")
    page.get_by_role("button",name="Discard",exact=True).dispatch_event("click")
    page.wait_for_function("projectName==='Untitled' && Object.keys(S.assets).length===0")
    after_new=page.evaluate("__measure()")
    print("Decoded bytes still retained after New",after_new,flush=True)
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("projectName==='Different source' && !!S.assets[__eid]")
    before_redecode=page.evaluate("__measure()")
    rec=page.evaluate("""async()=>{await Exr.reshow(__eid,{ev:0});await Raw.redevelop(__rid,{},true);
      return {exrCorrect:S.assets[__eid].src===__exrExpect,rawCorrect:S.assets[__rid].src===__rawExpect,measure:__measure()};}""")
    print("Same IDs but different source after Open",{"before":before_redecode,**rec},flush=True)
    zero={"rawCount":0,"exrCount":0,"rawBytes":0,"exrBytes":0}
    assert after_new==zero and before_redecode==zero and rec["exrCorrect"] and rec["rawCorrect"],{"new":after_new,"beforeReDecode":before_redecode,"reDecode":rec}
    print("PASS: successful New/Open releases all old decoder arrays and same asset IDs decode their own new sources",flush=True)
    # Emulate documented in-memory-only originals (too large to embed) using
    # small real sources. Undo/named versions must still retain their decoder.
    page.evaluate("""()=>{delete S.assets[__eid].exrSrc;delete S.assets[__rid].rawSrc;refresh();HistoryPanel.saveVersion('Decoded originals');}""")
    eid=page.evaluate("__eid");rid=page.evaluate("__rid")
    page.locator("[data-rm='"+eid+"']").dispatch_event("click")
    page.locator("[data-rm='"+rid+"']").dispatch_event("click")
    page.evaluate("()=>{commits=24;S.bg='#fafafa';commit();}")
    assert page.evaluate("__measure()")==actual
    # Simulate an aged-out undo chain; named version alone owns these sources.
    page.evaluate("()=>{hist=[snapshot()];hi=0;commits=24;S.bg='#f9f9f9';commit();}")
    assert page.evaluate("__measure()")==actual
    page.evaluate("HistoryPanel.restore(HistoryPanel.versions()[0])")
    assert page.evaluate("async()=>{await Exr.reshow(__eid,{ev:0});await Raw.redevelop(__rid,{},true);return S.assets[__eid].src===__exrExpect&&S.assets[__rid].src===__rawExpect;}")
    # Remove both again and deliberately no longer retain their undo/version
    # references, then cross the real periodic history-pruning boundary.
    page.locator("[data-rm='"+eid+"']").dispatch_event("click")
    page.locator("[data-rm='"+rid+"']").dispatch_event("click")
    page.evaluate("()=>{HistoryPanel.unpack(null);hist=[snapshot()];hi=0;commits=24;S.bg='#f8f8f8';commit();}")
    assert page.evaluate("__measure()")==zero
    print("PASS: decoder retention obeys actual undo and named-version references; releases only when references are gone",flush=True)
    # Actual source fetches can be in flight while another file with the
    # same IDs is opened. They must not re-populate the new document cache.
    page.evaluate("""()=>{
      loadText(__different,'Decode waiting.rip');
      const orig=window.fetch,raw=S.assets[__rid].rawSrc,hdr=S.assets[__eid].exrSrc;
      window.__restoreFetch=()=>{window.fetch=orig;};
      window.__release={};
      window.fetch=async(input,...rest)=>{const r=await orig(input,...rest);
        const k=input===raw?'raw':input===hdr?'hdr':null;
        if(k)await new Promise(resolve=>__release[k]=resolve);
        return r;
      };
      window.__pendingRaw=Raw.redevelop(__rid,{},true).catch(e=>e.message);
      window.__pendingHdr=Exr.reshow(__eid,{ev:0}).catch(e=>e.message);
    }""")
    page.wait_for_function("!!window.__release?.raw && !!window.__release?.hdr",timeout=30000)
    page.evaluate("window.__different=__first;window.__before=S")
    page.locator("#open").dispatch_event("click")
    page.wait_for_function("S!==__before && projectName==='Different source'")
    delayed=page.evaluate("""async()=>{__restoreFetch();__release.raw();__release.hdr();const errors=await Promise.all([__pendingRaw,__pendingHdr]);return{errors,measure:__measure(),source:S.assets[__rid].rawSrc===JSON.parse(__first).project.assets[__rid].rawSrc};}""")
    assert delayed["measure"]==zero and delayed["source"] and all("project changed" in e.lower() for e in delayed["errors"]),delayed
    print("PASS: delayed actual RAW/EXR source fetches cannot restore stale decoder arrays into a replacement with the same asset IDs",flush=True)
    assert not errors,errors
    page.close()


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        try:run(browser)
        finally:browser.close()
