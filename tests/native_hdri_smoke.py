"""Real Riptide editor and native renderer share an imported HDR environment.

Run against an isolated server with RIPTIDE_NATIVE_PYTHON configured.
An original directional RGBE fixture tests orientation without a licensed image.
"""
import base64
import colorsys
import io
from pathlib import Path
import os
from math import frexp
from PIL import Image
from playwright.sync_api import sync_playwright

URL = os.getenv("RIPTIDE_URL","http://127.0.0.1:5173")
OUT = os.getenv("HDRI_SMOKE_OUT")
def hdr(colors):
    # Old-style RGBE, 64×32, four differently colored directional regions.
    b=bytearray(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 32 +X 64\n")
    for y in range(32):
        for x in range(64):
            c=colors[x//16]
            v,e=frexp(max(c))
            b.extend([min(255,int(z*256*v/max(c))) for z in c]+[e+128])
    return base64.b64encode(b).decode()

def png(data,name):
    raw=base64.b64decode(data.split(",",1)[-1])
    im=Image.open(io.BytesIO(raw)).convert("RGB")
    if OUT:
        out=Path(OUT);out.mkdir(parents=True,exist_ok=True);im.save(out/(name+".png"))
    # center pixel; the diagonal camera looks deep into a color region.
    return im.getpixel((im.width//2,im.height//2))

def hue(rgb):
    h,s,v=colorsys.rgb_to_hsv(*(v/255 for v in rgb))
    if s<.12 or v<.04:return str(rgb)
    h*=360
    if h<30 or h>=330:return "red"
    if h<75:return "yellow"
    if h<165:return "green"
    if h<285:return "blue"
    return str(rgb)

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":1100,"height":760})
    page.add_init_script("sessionStorage.setItem('riptide.open','1');localStorage.setItem('riptide.remote3d','off')")
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(URL+"/?window=hdr-smoke",wait_until="domcontentloaded")
    page.wait_for_function("typeof Native!=='undefined' && typeof Library!=='undefined'")
    print("Editor loaded",flush=True)
    data=hdr([(2,.06,.06),(.06,2,.06),(.06,.06,2),(2,2,.06)])
    page.evaluate("""async data=>{
        S.layers=[];S.assets={};S.w=128;S.h=96;time=0;
        const L=addWorld('studio');Object.assign(L.p,{sky:'space',ground:'none',sunPower:0,render:'preview',
          grain:0,bloom:0,fringe:0,ao:0,exposure:0,dof:0,hdriPower:100,
          objects:[{id:'cam',type:'camera',name:'Diagonal',at:[0,1,0],turn:[0,-45,0],lens:55}],shots:[{t:0,cam:'cam'}]});
        L.p.hdri=await Library.importSky(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'directions.hdr'));
        World.ensureIds(L.p.objects);World.version++;refresh();await World.loaded(0);
    }""",data)
    print("Imported sky",flush=True)
    assert page.evaluate("async()=> !Remote.on && (await Native.askStatus()).binary_hdri")
    def pair(turn,power=100):
        result=page.evaluate("""async ([turn,power])=>{
          const L=S.layers[0];Object.assign(L.p,{hdriTurn:turn,hdriPower:power});World.version++;
          await World.loaded(0);
          const c=document.createElement('canvas');c.width=S.w;c.height=S.h;
          const ctx=c.getContext('2d');World.draw(ctx,L,state(L,0),0);
          const preview=c.toDataURL('image/png');
          const job=await Native.describe(L,state(L,0),0,S.w,S.h,'draft',true);job.samples=4;
          const bytes=job.hdriData?.byteLength;
          const reply=await Native.ask(job);
          ctx.drawImage(reply.img,0,0,S.w,S.h);
          return {preview,native:c.toDataURL('image/png'),bytes,dir:job.camera.dir};
        }""",[turn,power])
        assert result["bytes"]==len(base64.b64decode(data)),result["bytes"]
        assert result["dir"][0]>.6 and result["dir"][2]<-.6,result["dir"]
        a=png(result["preview"],f"preview-{turn}-{power}");b=png(result["native"],f"native-{turn}-{power}")
        print(turn,power,a,b,hue(a),hue(b),flush=True)
        return a,b
    for turn,expected in [(0,"green"),(90,"blue"),(180,"yellow"),(270,"red")]:
        a,b=pair(turn)
        assert hue(a)==hue(b)==expected,(turn,a,b)
    a,b=pair(0,0);assert max(a)<5 and max(b)<5,(a,b)
    # Reopen exact project; HDR data is still there, and restore correct
    # rotation/power after clearing. Repeated native jobs hit the host cache.
    saved=page.evaluate("()=>serialize()")
    page.evaluate("s=>loadText(s,'HDR test.rip')",saved)
    a,b=pair(0);assert hue(a)==hue(b)=="green"
    cleared=page.evaluate("""async()=>{const L=S.layers[0];L.p.hdri='';World.version++;refresh();
      const job=await Native.describe(L,state(L,0),0,S.w,S.h,'draft',true);job.samples=4;
      const r=await Native.ask(job);return {hasSky:!!job.hdriData,png:r.img.src}}""")
    assert not cleared["hasSky"] and max(png(cleared["png"],"native-cleared"))<5
    assert not errors,errors
    print("PASS: real editor and native HDR orientation, power, project round-trip, and clearing",flush=True)
    browser.close()
