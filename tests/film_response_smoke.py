"""Actual Riptide preview/PNG and native descriptor tests for HDR film response."""
import base64
import io
import os
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

URL=os.getenv('RIPTIDE_URL','http://127.0.0.1:5173')
OUT=Path(os.getenv('RIPTIDE_SMOKE_OUT','/tmp/riptide-film-response'))
OUT.mkdir(parents=True,exist_ok=True)

def main():
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM') or None,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        page=b.new_page(viewport={'width':1280,'height':800},accept_downloads=True)
        errs=[]
        page.on('pageerror',lambda e:errs.append(str(e)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        page.goto(URL+'/?window=film-response-smoke&name=Film%20response',wait_until='domcontentloaded',timeout=90000)
        page.wait_for_function("typeof World!=='undefined'&&typeof Native!=='undefined'&&!document.body.classList.contains('booting')",timeout=90000)
        # Draw the actual cinematic preset: editable props, real window opening, lights and camera.
        page.evaluate("""()=>{resizeComp(480,270);S.layers=[];S.dur=4;
          const L=addWorld('cinema');window.testFilm=L;time=0;L.p.grain=0;L.p.fringe=0;L.p.dof=0;
          L.p.bloom=0;delete L.p.filmResponse;refresh();tab='props';sel=L.id;refresh();
        }""")
        report=page.evaluate("({tone:World.renderer?.toneMapping,legacy:RiptideThree.ACESFilmicToneMapping,default:World.DEFAULTS.filmResponse,preset:World.PRESETS.cinema.p.filmResponse})")
        assert report['tone']==report['legacy'] and report['default']=='legacy' and report['preset']=='agx',report

        def render(name):
            with page.expect_download(timeout=90000) as dl:
                page.evaluate("exportStill({img:'png',q:1,scale:1})")
            data=dl.value.path().read_bytes()
            im=Image.open(io.BytesIO(data)).convert('RGB')
            assert im.size==(480,270) and len(data)>2500
            im.save(OUT/(name+'.png'))
            return im
        before=render('cinema-original')
        # Click the actual Lens inspector menu and choose AgX. Dropdown is part of existing
        # inspector, not a separate studio or a hidden code-only setting.
        page.wait_for_function("document.querySelector('[data-menu=filmResponse]')",timeout=15000)
        page.locator('[data-menu=filmResponse]').evaluate('(b)=>b.click()')
        page.get_by_text('Neutral film (AgX)',exact=True).last.evaluate('(b)=>b.click()')
        page.wait_for_function("testFilm.p.filmResponse==='agx'",timeout=15000)
        after=render('cinema-neutral')
        assert ImageChops.difference(before,after).getbbox()
        assert page.evaluate("World.renderer.toneMapping===RiptideThree.AgXToneMapping")
        job=page.evaluate("Native.describe(testFilm,state(testFilm,0),0,480,270,'draft')")
        assert job['world']['filmResponse']=='agx' and job['glb']
        # Return to legacy after using the shared renderer: original pixels must return.
        page.evaluate("delete testFilm.p.filmResponse;refresh()")
        restored=render('cinema-original-again')
        assert ImageChops.difference(before,restored).getbbox() is None
        page.evaluate("testFilm.p.filmResponse='agx';refresh()")
        saved=page.evaluate('serialize()')
        (OUT/'Film response study.rip').write_text(saved)
        page.evaluate("txt=>loadText(txt,'Film response study.rip')",saved)
        page.wait_for_function("S.layers.some(L=>L.p?.filmResponse==='agx')",timeout=90000)
        # Tiny path-traced studio frame uses the same chosen response in its real tracer.
        page.evaluate("""()=>{resizeComp(160,90);S.layers=[];const L=addWorld('studio');
          Object.assign(L.p,{render:'path',filmResponse:'agx',samples:1,grain:0,bloom:0,fringe:0,dof:0,ao:0,
            objects:[{id:'s',type:'sphere',at:[0,1.1,-3],size:[1,1,1],finish:'copper',color:'#bd7b45'}]});refresh();time=0;}""")
        with page.expect_download(timeout=150000) as dl:
            page.evaluate("exportStill({img:'png',q:1,scale:1})")
        traced=Image.open(dl.value.path()).convert('RGB')
        assert traced.size==(160,90) and traced.getextrema()[0][1]>traced.getextrema()[0][0],traced.getextrema()
        traced.save(OUT/'path-traced-neutral.png')
        assert page.evaluate("World.renderer.toneMapping===RiptideThree.AgXToneMapping")
        assert not errs,errs
        print('PASS actual original/AgX PNG differs, old shot exactly restored, native descriptor, .rip save and real path-traced export verified',flush=True)
        b.close()

if __name__=='__main__':main()
