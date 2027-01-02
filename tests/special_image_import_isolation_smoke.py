"""Real TIFF, linear DNG sensor data and OpenEXR source staging across New/Open."""
import base64
import io
import os
import struct
from PIL import Image
from playwright.sync_api import sync_playwright


def tiff_source():
    b=io.BytesIO()
    Image.new("RGB",(64,48),(70,120,180)).save(b,format="TIFF",compression="raw")
    return "data:image/tiff;base64,"+base64.b64encode(b.getvalue()).decode()


def dng_source(w=64,h=48,variant=False):
    """Minimal standards-shaped little-endian linear DNG, 16-bit RGB sensor values."""
    def channels(x,y):
        r=12000+round(x*18900/max(1,w-1));g=18000+round(y*14100/max(1,h-1));b=26000+round(x*12600/max(1,w-1))
        return (b,r,g) if variant else (r,g,b)
    pixels=b"".join(struct.pack("<HHH",*channels(x,y)) for y in range(h) for x in range(w))
    tags=[]
    def put(tag,typ,n,data): tags.append((tag,typ,n,data))
    def short(tag,*v):put(tag,3,len(v),struct.pack("<"+"H"*len(v),*v))
    def long(tag,*v):put(tag,4,len(v),struct.pack("<"+"I"*len(v),*v))
    def rat(tag,vals,signed=False):
        typ=10 if signed else 5
        put(tag,typ,len(vals),b"".join(struct.pack("<ii" if signed else "<II",n,d) for n,d in vals))
    long(256,w);long(257,h);short(258,16,16,16);short(259,1);short(262,34892)
    long(273,0);short(277,3);long(278,h);long(279,len(pixels));short(284,1)
    put(50706,1,4,bytes([1,4,0,0]));put(50707,1,4,bytes([1,1,0,0]))
    camera=b"Synthetic linear test camera\0";put(50708,2,len(camera),camera)
    long(50717,65535,65535,65535)
    rat(50721,[(1,1) if i%4==0 else (0,1) for i in range(9)],True)
    rat(50728,[(1,1)]*3);short(50778,21)
    tags.sort()
    start=8+2+12*len(tags)+4
    entries=[];extra=bytearray()
    for tag,typ,n,data in tags:
        if tag==273:
            entries.append((tag,typ,n,None))
        elif len(data)<=4:
            entries.append((tag,typ,n,data.ljust(4,b"\0")))
        else:
            entries.append((tag,typ,n,struct.pack("<I",start+len(extra))))
            extra+=data
            if len(extra)%2:extra+=b"\0"
    off=start+len(extra)
    ifd=struct.pack("<H",len(entries))+b"".join(struct.pack("<HHI",tag,typ,n)+(value if value is not None else struct.pack("<I",off)) for tag,typ,n,value in entries)+struct.pack("<I",0)
    raw=b"II"+struct.pack("<HI",42,8)+ifd+extra+pixels
    return "data:image/x-adobe-dng;base64,"+base64.b64encode(raw).decode()


def run(browser):
    page=browser.new_page(viewport={"width":1280,"height":800})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""sessionStorage.setItem('riptide.open','1');
      window.__target=JSON.stringify({format:'riptide',version:3,project:{w:320,h:180,bg:'#fff',dur:3,assets:{},sounds:{},audioTracks:[],layers:[]}});
      window.showOpenFilePicker=async()=>[{name:'Replacement.rip',getFile:async()=>new File([__target],'Replacement.rip')}];
    """)
    page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5173")+"?window=raw-image-import",wait_until="domcontentloaded",timeout=120000)
    page.wait_for_function("!document.body.classList.contains('booting')",timeout=120000)
    fixtures=page.evaluate("""async ([tiff,dng])=>{
      const c=document.createElement('canvas');c.width=64;c.height=48;const g=c.getContext('2d');g.fillStyle='#be4a32';g.fillRect(0,0,64,48);
      window.__exr=new File([await Exr.encode(c)],'HDR.exr',{type:'image/x-exr'});
      window.__tiff=new File([await(await fetch(tiff)).blob()],'Still.tiff',{type:'image/tiff'});
      window.__dng=new File([await(await fetch(dng)).blob()],'Sensor.dng',{type:'image/x-adobe-dng'});
      const raw=await Raw.load(__dng);return{w:raw.w,h:raw.h,sensor:!!raw.raw,exrBytes:__exr.size};
    }""",[tiff_source(),dng_source()])
    assert fixtures["sensor"] and fixtures["w"]==64 and fixtures["h"]==48 and fixtures["exrBytes"]>0,fixtures
    outcomes=[]
    # TIFF browser decoding is allowed to use its native reader or fallback;
    # pause the actual original file-read result to cross a project change.
    page.evaluate("""()=>{
      const read=File.prototype.arrayBuffer,bitmap=window.createImageBitmap;
      window.__restoreTiff=()=>{File.prototype.arrayBuffer=read;window.createImageBitmap=bitmap;};
      File.prototype.arrayBuffer=async function(){const b=await read.call(this);if(this.name==='Still.tiff')await new Promise(r=>window.__releaseTiff=r);return b;};
      // In browsers with native TIFF decoding, also cover that completed path.
      window.createImageBitmap=async function(f,...rest){const b=await bitmap(f,...rest);if(f.name==='Still.tiff')await new Promise(r=>window.__releaseTiff=r);return b;};
      window.__pending=addAssets([__tiff]).catch(e=>({error:e.message}));
    }""")
    page.wait_for_function("!!window.__releaseTiff",timeout=30000)
    page.evaluate("window.__before=S")
    page.locator("#new").dispatch_event("click")
    page.wait_for_function("S!==__before")
    tiff=page.evaluate("""async()=>{__restoreTiff();__releaseTiff();const result=await __pending;return{assets:Object.keys(S.assets),result};}""")
    print("Delayed actual TIFF",tiff,flush=True);outcomes.append(tiff)
    # Real first-stage EXR/DNG file reads can likewise cross a replacement
    # before decoded data is attached at all.
    for kind,name in [("exr","HDR.exr"),("dng","Sensor.dng")]:
        page.evaluate("window.__before=S")
        page.locator("#new").dispatch_event("click")
        page.wait_for_function("S!==__before")
        page.evaluate("""([kind,name])=>{
          const read=File.prototype.arrayBuffer;window.__restoreFirst=()=>{File.prototype.arrayBuffer=read;};
          delete window.__releaseFirst;
          File.prototype.arrayBuffer=async function(){const b=await read.call(this);
            if(this.name===name)await new Promise(r=>window.__releaseFirst=r);return b;};
          window.__pending=addAssets([kind==='exr'?__exr:__dng]).catch(e=>({error:e.message}));
        }""",[kind,name])
        page.wait_for_function("!!window.__releaseFirst",timeout=30000)
        page.evaluate("window.__before=S")
        page.locator("#open").dispatch_event("click")
        page.wait_for_function("S!==__before && projectName==='Replacement'")
        result=page.evaluate("""async()=>{__restoreFirst();__releaseFirst();const result=await __pending;return{assets:Object.keys(S.assets),result};}""")
        print("Delayed real first-stage decode",kind,result,flush=True);outcomes.append(result)
    # HDR/RAW have a second await to preserve the original source. The
    # asset must not be published half-written, nor write into the new doc.
    for kind,name in [("exr","HDR.exr"),("dng","Sensor.dng")]:
        page.evaluate("window.__before=S")
        page.locator("#new").dispatch_event("click")
        page.wait_for_function("S!==__before")
        page.evaluate("""([kind,name])=>{
          const read=FileReader.prototype.readAsDataURL;
          window.__restoreRaw=()=>{FileReader.prototype.readAsDataURL=read;};
          delete window.__releaseRaw;
          FileReader.prototype.readAsDataURL=function(f){
            if(f.name===name){window.__releaseRaw=()=>read.call(this,f);return;}
            return read.call(this,f);
          };
          window.__pending=addAssets([kind==='exr'?__exr:__dng]).catch(e=>({error:e.message}));
        }""",[kind,name])
        page.wait_for_function("!!window.__releaseRaw",timeout=30000)
        partial=page.evaluate("async()=>Object.keys(JSON.parse(await serialize()).project.assets)")
        page.evaluate("window.__before=S")
        page.locator("#open").dispatch_event("click")
        page.wait_for_function("S!==__before && projectName==='Replacement'")
        result=page.evaluate("""async()=>{__restoreRaw();__releaseRaw();const result=await __pending;return{assets:Object.keys(S.assets),result};}""")
        result["partial"]=partial
        print("Delayed preserved-source read",kind,result,flush=True);outcomes.append(result)
    assert all(o["assets"]==[] and o["result"]==[] and not o.get("partial",[]) for o in outcomes),outcomes
    print("PASS: actual TIFF decode and original EXR/DNG source reads cannot mutate or partially publish into a replaced document",flush=True)
    good=page.evaluate("""async()=>{const files=[__tiff,__exr,__dng],ids=await addAssets(files);
      return await Promise.all(ids.map(async(id,i)=>{const a=S.assets[id];return{name:a.name,w:a.w,h:a.h,source:i===1?a.exrSrc===await readURL(files[i]):i===2?a.rawSrc===await readURL(files[i]):a.src.startsWith('data:image/png'),raw:!!a.raw,exr:!!a.exr}}));}""")
    assert len(good)==3 and all(a["w"]==64 and a["h"]==48 and a["source"] for a in good),good
    assert good[1]["exr"] and good[2]["raw"],good
    print("PASS: original TIFF, EXR and synthetic 16-bit DNG still import normally with preserved editable original sources",flush=True)
    assert not errors,errors
    page.close()


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),
            args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        try:run(browser)
        finally:browser.close()
