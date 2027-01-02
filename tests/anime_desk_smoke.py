"""Exercise the editable Anime sequence in the real Film desk and WebGL scene."""
import os
import base64
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright

def main():
    binary = os.environ.get("RIPTIDE_CHROMIUM")
    with sync_playwright() as p:
        browser = p.chromium.launch(**({"executable_path": binary} if binary else {}), args=[
            "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
            "--disable-dev-shm-usage",
        ])
        page = browser.new_page(viewport={"width":1280,"height":850})
        errors=[]
        page.on("pageerror", lambda e:errors.append(str(e)))
        page.add_init_script("sessionStorage.setItem('riptide.open','1')")
        page.goto(os.environ.get("RIPTIDE_URL","http://127.0.0.1:5174")+"/?window=test-anime-"+uuid4().hex)
        page.wait_for_function("typeof FilmDesk!=='undefined' && !document.body.classList.contains('booting')")
        page.evaluate("resizeComp(320,180);S.layers=[];S.dur=1;refresh()")
        page.locator("#filmDeskBtn").click()
        page.locator('[data-fd="anime"]').click()
        assert page.locator(".fd-shot").count()==3
        assert page.locator(".fd-cue").count()==6
        # Editing cues and appearance happens through the real UI.
        page.locator('[data-f="top"]').fill("#405777")
        page.locator(".fd-shot").nth(1).locator('[data-fd="cueAdd"]').click()
        assert page.locator(".fd-shot").nth(1).locator(".fd-cue").count()==3
        page.locator(".fd-shot").nth(1).locator('[data-fd="cueRemove"]').last.click()
        page.locator('[data-fd="build"]').evaluate("(b)=>{setTimeout(()=>b.click(),0)}")
        page.wait_for_function("FilmDesk.list().shots.length===3 && !document.querySelector('.fd-modal')",timeout=120000)
        result=page.evaluate("""()=>{
          const f=FilmDesk.list(), worlds=f.shots.map(s=>S.layers.find(L=>L.id===s.layer)), actors=worlds.map(L=>L.p.objects.find(P=>P.type==='toon'));
          const a=actors[0], m=actors[1], cam=worlds[1].p.objects.find(P=>P.type==='camera');
          const state=(P,t)=>{const g=World.custom.toon(P,t);g.updateMatrixWorld(true);const q=[];g.traverse(n=>q.push(n.matrixWorld.elements.map(v=>+v.toFixed(8))));return JSON.stringify(q)};
          const pose=state(a,1.5), same=state(a,1.5+1/24), change=state(a,1.5+.5);
          const fst=World.keyed(cam,'at',0,cam.at), later=World.keyed(cam,'at',1/24,cam.at);
          let invalid=false;try{const d=FilmDesk.animeDraft();d.shots[0].timing.cues.push({frame:1,action:'idle'});FilmDesk.check(d);}catch(e){invalid=true;}
          const copy=JSON.parse(JSON.stringify(S)), original=actors.map(P=>JSON.stringify(P.acts));
          FilmDesk.changeCast({identity:f.cast[0].identity,top:'#553344'});
          const recoloured=actors.every(P=>P.top==='#553344'), beatsUnchanged=actors.every((P,i)=>JSON.stringify(P.acts)===original[i]);
          const exportCopy=JSON.parse(JSON.stringify(S));
          return {exposure:actors.map(P=>P.animeExposure),styles:worlds.map(L=>L.p.style),timing:f.shots.map(s=>s.timing.exposure),
             consistent:f.cast.length===1&&!f.cast[0].inconsistent,kind:f.cast[0].kind,ids:actors.map(P=>P.id),
             same:pose===same,change:pose!==change,dolly:JSON.stringify(fst)!==JSON.stringify(later),
             invalid,recoloured,beatsUnchanged,serialized:exportCopy.layers.filter(L=>L.filmShot).every(L=>L.p.objects.find(P=>P.type==='toon').animeExposure),
             spans:f.shots.map(s=>[s.start,s.end])};
        }""")
        print(result,flush=True)
        assert result['exposure']==[3,2,1] and result['styles']==['toon']*3
        assert result['consistent'] and result['kind']=='toon' and len(set(result['ids']))==3
        assert result['same'] and result['change'] and result['dolly'] and result['invalid']
        assert result['recoloured'] and result['beatsUnchanged'] and result['serialized']
        assert all(a[1]==b[0] for a,b in zip(result['spans'],result['spans'][1:]))
        # Linked appearance control in the live form.
        page.locator("#filmDeskBtn").click()
        page.locator('[data-cast-colour="top"]').fill("#345678")
        page.locator('[data-fd="cast"]').click()
        assert page.evaluate("S.layers.filter(L=>L.filmShot).every(L=>L.p.objects.find(P=>P.type==='toon').top==='#345678')")
        page.locator('[data-fd="close"]').click()
        page.evaluate("""()=>{const L=S.layers.find(L=>L.filmShot);SceneEd.open(L);SceneEd.select(L.p.objects.find(P=>P.type==='toon').id)}""")
        page.locator('[data-k="animeExposure"]').select_option("2")
        assert page.evaluate("String(SceneEd.selected.animeExposure)==='2'")
        page.locator('[data-k="animeExposure"]').select_option("3")
        page.evaluate("SceneEd.close()")
        # Render actual 3D scene through the real WebGL canvas, not a generated image.
        frames=page.evaluate("""()=>{const out=[];for(const s of FilmDesk.list().shots){const c=document.createElement('canvas');c.width=320;c.height=180;
            renderScene(c.getContext('2d'),s.start+.75,1);const data=c.getContext('2d').getImageData(0,0,320,180).data;
            const colors=new Set();for(let i=0;i<data.length;i+=64) colors.add(data[i]+','+data[i+1]+','+data[i+2]);
            out.push({colours:colors.size,png:c.toDataURL('image/png')});}return out}""")
        print("Distinct sampled colours per rendered frame:",[f['colours'] for f in frames],flush=True)
        assert all(f['colours']>15 for f in frames)
        if os.environ.get("RIPTIDE_ANIME_OUTPUT"):
            dest=Path(os.environ["RIPTIDE_ANIME_OUTPUT"]);dest.mkdir(parents=True,exist_ok=True)
            for i,f in enumerate(frames):
                (dest/f"shot-{i+1}.png").write_bytes(base64.b64decode(f["png"].split(",",1)[1]))
        assert not errors,errors
        browser.close()

if __name__=="__main__":
    main()
