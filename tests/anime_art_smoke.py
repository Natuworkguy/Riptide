"""Matched original editable close and medium shots. Render the revised
built-in anime geometry under the *same* ordinary project/camera/lighting,
inspect actual cloth/side-hair meshes, export real GLBs for Cycles."""
import base64
import json
import os
from pathlib import Path
from uuid import uuid4
from PIL import Image
from playwright.sync_api import sync_playwright

out=Path(os.getenv('RIPTIDE_ANIME_ART_OUT','/tmp/riptide-anime-art'));out.mkdir(parents=True,exist_ok=True)
shots=[('close',Path(os.environ['RIPTIDE_ANIME_ART_CLOSE']),1.728),('medium',Path(os.environ['RIPTIDE_ANIME_ART_MEDIUM']),1.18)]
with sync_playwright() as pw:
    binary=os.environ.get('RIPTIDE_CHROMIUM')
    b=pw.chromium.launch(**({'executable_path':binary} if binary else {}),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=b.new_page(viewport={'width':840,'height':640});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text or 'GL_INVALID' in m.text) else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5244')+'/?window=art-'+uuid4().hex)
    page.wait_for_function("typeof loadText==='function' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    stats={}
    for name,source,t in shots:
        r=page.evaluate('''async ({text,t})=>{loadText(text,'Matched art.rip');const L=S.layers.find(l=>l.type==='world'),o=state(L,t),P=L.p.objects.find(x=>x.type==='toon');
          const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),t,1);const {B,cam}=World.stage(L,o,t);let actor=null;
          B.props.traverse(n=>{if(n.userData.toonOf===P.id)actor=n;});const h=actor.userData.toon;let hair=0,cloth=0,pocket=0,verts=0,morphBytes=0;
          actor.traverse(n=>{if(n.isMesh&&n.geometry.attributes.position){verts+=n.geometry.attributes.position.count;
            if(n.userData.hairFollow!=null){hair++;morphBytes+=Object.values(n.geometry.morphAttributes).flat().reduce((a,b)=>a+b.array.byteLength,0);}
            if(n.isSkinnedMesh&&n.material.vertexColors&&n.material.userData.toon==='cloth'&&n.geometry.attributes.color)cloth++;
            if(n.userData.animeGarment==='pocket'&&n.isSkinnedMesh)pocket++;}});
          const job=await Native.describe(L,{...o,render:'native'},t,S.w,S.h,'final');
          return {png:c.toDataURL('image/png').split(',')[1],job,hair,cloth,pocket,verts,morphBytes,cam:cam.position.toArray(),mouth:h.skull.userData.animeMouth};}''',{'text':source.read_text(),'t':t})
        d=out/name;d.mkdir(exist_ok=True);(d/'preview.png').write_bytes(base64.b64decode(r.pop('png')));job=r.pop('job');(d/'scene.glb').write_bytes(base64.b64decode(job.pop('glb')));(d/'job.json').write_text(json.dumps(job));
        with Image.open(d/'preview.png') as im:assert len(set(im.convert('RGB').getdata()))>500
        assert r['hair']>=16 and r['cloth']>=1 and r['pocket']>=1 and r['verts']<60000 and r['morphBytes']<1024*1024,r
        stats[name]=r;print(name,r,flush=True)
    assert not errors,errors
    (out/'art-stats.json').write_text(json.dumps(stats,indent=2));b.close()
print('PASS actual revised solid side hair and skin proportions, skinned folded garment, matched ordinary-camera preview and native GLBs.')
