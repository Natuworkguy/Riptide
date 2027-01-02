"""Round-trip an ordinary editable anime project using the standard Open
implementation, then export its real posed GLB without runtime rig refs.
Optionally compare the same pre-fix GLB for exact mesh/material/target data."""
import base64
import hashlib
import json
import os
import struct
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright

source=Path(os.environ['RIPTIDE_ANIME_EXPORT_PROJECT'])
out=Path(os.getenv('RIPTIDE_ANIME_EXPORT_OUT','/tmp/riptide-anime-export-memory'));out.mkdir(parents=True,exist_ok=True)
text=source.read_text();before=json.loads(text)['project']
with sync_playwright() as pw:
    binary=os.environ.get('RIPTIDE_CHROMIUM')
    b=pw.chromium.launch(**({'executable_path':binary} if binary else {}),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=b.new_page(viewport={'width':800,'height':620});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5236')+'/?window=anime-export-'+uuid4().hex)
    page.wait_for_function("typeof loadText==='function' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    r=page.evaluate('''async text=>{
      loadText(text,'Anime acting reference.rip');const saved=await serialize();
      // The genuine Open path must reconstruct the same ordinary actor,
      // including its editable acts, looks, materials and camera.
      loadText(saved,'Anime reopened.rip');const L=S.layers.find(l=>l.type==='world');const t=1.18,o=state(L,t),{B}=World.stage(L,o,t);
      let a;B.props.traverse(n=>{if(n.userData.toonOf==='hero')a=n;});
      const h=a.userData.toon,weights=h.skull.children.filter(n=>n.userData.hairFollow!=null).flatMap(n=>n.morphTargetInfluences);
      const start=performance.now(),job=await Native.describe(L,{...o,render:'native'},t,S.w,S.h,'final'),elapsed=performance.now()-start;
      return {saved,after:await serialize(),job,elapsed,peak:Math.max(...weights),rigAccessible:!!a.userData.toon?.skull,enumerable:Object.keys(a.userData).includes('toon')};
    }''',text)
    assert r['rigAccessible'] and not r['enumerable'] and r['peak']>.06,r
    (out/'Anime reopened.rip').write_text(r['after']);job=r.pop('job');glb=base64.b64decode(job.pop('glb'));(out/'scene.glb').write_bytes(glb);(out/'job.json').write_text(json.dumps(job))
    after=json.loads(r['after'])['project'];saved=json.loads(r['saved'])['project'];
    def props(p):return next(l for l in p['layers'] if l['type']=='world')['p']
    for key in ['objects','shots','style','filmResponse','sunPower','ink']:
        assert props(saved)[key]==props(after)[key],key
    old=next(o for o in props(before)['objects'] if o.get('id')=='hero');new=next(o for o in props(after)['objects'] if o.get('id')=='hero')
    for key in ['acts','looks','style','hairStyle','hair','top','bottom','skin','eyes','outfit','height']:
        assert old[key]==new[key],key
    assert not errors,errors;b.close()
def parse(d):
    n,k=struct.unpack_from('<II',d,12);assert k==0x4e4f534a
    return json.loads(d[20:20+n]),d[20+n:],n
j,binary,json_bytes=parse(glb)
assert len(glb)<12*1024*1024
assert any(n.get('extras',{}).get('toonOf')=='hero' for n in j['nodes'])
assert all('toon' not in n.get('extras',{}) for n in j['nodes'])
assert any(m.get('extras',{}).get('noInk') for m in j['materials'])
assert any(m.get('extras',{}).get('toon')=='hair' for m in j['materials'])
weights=[w for m in j.get('meshes',[])+j.get('nodes',[]) for w in m.get('weights',[])]
assert max(weights or [0])>.06
print('Roundtrip/export actual GLB',len(glb),'JSON',json_bytes,'binarySHA',hashlib.sha256(binary).hexdigest(),'weights',max(weights),'describe ms',round(r['elapsed']),flush=True)
if os.getenv('RIPTIDE_ANIME_EXPORT_BASELINE'):
    original=Path(os.environ['RIPTIDE_ANIME_EXPORT_BASELINE']).read_bytes();old,old_bin,old_json=parse(original)
    assert old['materials']==j['materials']
    assert len(old['meshes'])==len(j['meshes'])
    assert len(old['skins'])==len(j['skins'])
    # Accessor metadata and binary buffers are exactly the geometry, actual
    # skins, texture bytes and morph targets; no geometry can be omitted as
    # a shortcut to a smaller JSON chunk.
    assert old['accessors']==j['accessors']
    assert old['skins']==j['skins'] and old['textures']==j['textures']
    def view(doc,buf,index):
        v=doc['bufferViews'][index];offset=v.get('byteOffset',0)
        # parse() returns the BIN chunk including its 8-byte chunk header.
        return buf[8+offset:8+offset+v['byteLength']]
    # PNG encoding promises may finish in a different order; compare every
    # accessor and every image by its logical reference, not file ordering.
    for a in old['accessors']:
        if 'bufferView' in a:assert view(old,old_bin,a['bufferView'])==view(j,binary,a['bufferView'])
    assert len(old['images'])==len(j['images'])
    for a,b in zip(old['images'],j['images']):
        assert a.get('mimeType')==b.get('mimeType') and view(old,old_bin,a['bufferView'])==view(j,binary,b['bufferView'])
    assert [{k:v for k,v in n.items() if k!='extras'} for n in old['nodes']]==[{k:v for k,v in n.items() if k!='extras'} for n in j['nodes']]
    assert len(glb)<len(original)*.4
    print('Exact referenced geometry, texture bytes, material flags, skins and morph weights:',len(original),'->',len(glb),'JSON',old_json,'->',json_bytes,flush=True)
print('PASS standard project Save/Open and actual compact native GLB export without runtime references.')
