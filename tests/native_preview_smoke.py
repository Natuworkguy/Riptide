"""Drive the actual editor canvas with controlled native frame replies.

The responses are intentionally tiny known-colour PNGs; this tests the real
editor's project/layer lifecycle, not Cycles quality or hardware performance.
Launch an isolated server, set RIPTIDE_URL/RIPTIDE_CHROMIUM as needed.
"""
import os
from uuid import uuid4
from playwright.sync_api import sync_playwright

MOCK = """
sessionStorage.setItem('riptide.open','1');
(() => {
  const original = window.fetch.bind(window), q = window.nativeRequests = [];
  window.fetch = (input, opts) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url.startsWith('/api/native/status')) return Promise.resolve(new Response(JSON.stringify({available:true})));
    if (url === '/api/native/frame') return new Promise(resolve => {
      const job=JSON.parse(opts.body);
      q.push({width:job.width,height:job.height,quality:job.quality,samples:job.samples,signal:opts.signal,
        reply(color) {const c=document.createElement('canvas');c.width=c.height=2;
          const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,2,2);
          resolve(new Response(JSON.stringify({image:c.toDataURL(),ms:1})));}});
    });
    return original(input,opts);
  };
})();
"""
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"), args=[
        "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width":960,"height":650})
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(MOCK)
    page.goto(os.getenv("RIPTIDE_URL", "http://127.0.0.1:5194")+"/?window=native-"+uuid4().hex)
    page.wait_for_function("typeof Native !== 'undefined' && Native && !document.body.classList.contains('booting')")
    page.evaluate("""() => {
      window.setupNative = () => {
        S={w:160,h:90,bg:'#ffffff',dur:5,layers:[],assets:{},sounds:{},audioTracks:[]};
        time=0;sel=null;uid=1;
        const L=makeLayer('world',{...NEW_LAYER.world(),render:'native',sky:'studio',ground:'floor',objects:[],shadows:false},'Native world');
        window.nativeLayer=L;render(false);return L.id;
      };
      window.nativePixel=()=>Array.from(ctx.getImageData(80,45,1,1).data);
      World.gl();setupNative();
    }""")
    page.wait_for_function("nativeRequests.length===1",timeout=30000)
    page.evaluate("() => {for(let i=0;i<20;i++)render(false)}")
    page.wait_for_timeout(350)
    assert page.evaluate("nativeRequests.length")==1
    page.evaluate("nativeRequests[0].reply('#ff0000')")
    page.wait_for_function("nativePixel()[0]===255 && nativePixel()[1]===0")
    page.wait_for_function("nativeRequests.length===2")
    if os.getenv("RIPTIDE_BASELINE"):
        second=page.evaluate("nativeRequests[1].quality")
        page.evaluate("setupNative()")
        reused=page.evaluate("nativePixel()")
        page.evaluate("() => {S.layers=[];render(false)}")
        retained=page.evaluate("Native.views.size")
        assert second=="draft" and reused==[255,0,0,255] and retained==1,(second,reused,retained)
        print("BASELINE real canvas: redundant draft; replacement reuses red pixels; deleted world cache retains 1")
        browser.close()
        raise SystemExit(0)
    assert page.evaluate("nativeRequests[1].quality")=="good"
    # Replace the actual project, deliberately reusing the layer ID; old pixels and
    # the in-flight higher-quality response must not appear in the new canvas.
    page.evaluate("() => {window.priorLayer=nativeLayer;setupNative()}")
    assert page.evaluate("priorLayer.id===nativeLayer.id")
    assert page.evaluate("nativePixel()") != [255,0,0,255]
    assert page.evaluate("nativeRequests[1].signal.aborted")
    page.evaluate("nativeRequests[1].reply('#ff0000')")
    page.wait_for_function("nativeRequests.length===3")
    page.evaluate("nativeRequests[2].reply('#00ff00')")
    page.wait_for_function("nativePixel()[0]===0 && nativePixel()[1]===255")
    # Let the settled preview complete, then prepare a native final with exactly
    # the requested pixels and samples. No redundant browser rendering is needed.
    page.wait_for_function("nativeRequests.length===4 && nativeRequests[3].quality==='good'")
    page.evaluate("nativeRequests[3].reply('#00ff00')")
    page.wait_for_function("Native.views.get(nativeLayer)?.good===true")
    page.evaluate("""() => {
      const renderer=World.renderer, original=renderer.render;
      window.nativeRasterDraws=0;
      renderer.render=function(...args){nativeRasterDraws++;return original.apply(this,args)};
      nativeLayer.p.samples=16; exportOpts={...exportOpts,res:180,aspect:'canvas'};
      window.finalDone=false;window.nativeFinalPromise=World.prepareFrame(0).then(()=>{finalDone=true});
    }""")
    page.wait_for_function("nativeRequests.some(r=>r.quality==='final')")
    assert page.evaluate("nativeRequests.find(r=>r.quality==='final').width")==320
    assert page.evaluate("nativeRequests.find(r=>r.quality==='final').height")==180
    assert page.evaluate("nativeRequests.find(r=>r.quality==='final').samples")==16
    page.evaluate("nativeRequests.find(r=>r.quality==='final').reply('#0000ff')")
    page.wait_for_function("finalDone",timeout=30000)
    assert page.evaluate("nativeRasterDraws")==0, "native final needlessly rendered in WebGL"
    page.evaluate("render(false)")
    assert page.evaluate("nativePixel()")==[0,0,255,255]
    assert page.evaluate("Native.finals.size")==1
    retained=page.evaluate("Native.views.size")
    page.evaluate("() => {S.layers=[];render(false)}")
    assert page.evaluate("Native.views.size")==0 and retained==1
    assert page.evaluate("Native.finals.size")==0
    before=page.evaluate("nativeRequests.length")
    page.wait_for_timeout(1100)
    assert page.evaluate("nativeRequests.length")==before, "deleted world scheduled another native frame"
    assert not errors, errors
    print("PASS real canvas: 20 paints -> 1 request; red -> new project placeholder -> green; native final 320x180 drawn with no redundant WebGL pass; deleted world cache 1 -> 0")
    browser.close()
