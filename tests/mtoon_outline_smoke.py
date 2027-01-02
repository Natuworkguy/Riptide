"""Actual authored inverted outline hull in ordinary Cel editor: world/screen
width, native handoff, exact source restoration and live imported rig."""
import base64,json,os,struct
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright
from PIL import Image
fixture=Path(os.getenv('RIPTIDE_MTOON_OUTLINE_FIXTURES','/tmp/riptide-mtoon-outline-fixtures'))
out=Path(os.getenv('RIPTIDE_MTOON_OUTLINE_OUT','/tmp/riptide-mtoon-outline-result'));out.mkdir(parents=True,exist_ok=True)
assets={p.stem:'data:model/gltf-binary;base64,'+base64.b64encode(p.read_bytes()).decode() for p in fixture.glob('*.glb')}
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM','/tmp/chromium'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=browser.new_page(viewport={'width':800,'height':600});errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text or 'GL_INVALID' in m.text) else None)
 page.add_init_script("sessionStorage.setItem('riptide.open','1')");page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5290')+'/?window=outline-'+uuid4().hex)
 page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
 page.evaluate("""assets=>{
   resizeComp(320,240);S.layers=[];S.dur=2;time=0;
   for(const [id,src] of Object.entries(assets))S.assets[id]={kind:'model',format:'glb',name:id,src};
   const L=addWorld('studio');Object.assign(L.p,{sky:'studio',ground:'none',style:'toon',ink:0,bloom:0,grain:0,fringe:0,filmResponse:'agx',sunPower:100,sunEl:30,sunAz:125,
   objects:[{type:'model',id:'actor',asset:'off',at:[0,0,0]},{type:'camera',id:'cam',at:[0,.45,2.5],rot:[0,0,0],lens:48,focus:2.5,dof:0}],shots:[{t:0,cam:'cam'}]});World.version++;refresh();
   for(const asset of Object.keys(assets))World.custom.model({type:'model',asset,id:'preload'});
 }""",assets);page.wait_for_function("Object.keys(S.assets).every(k=>World.modelInfo(k)?.loaded)",timeout=90000)
 result=page.evaluate("""async()=>{
   const L=S.layers[0],P=L.p.objects[0],C=L.p.objects[1],data=[];
   const cases=[['off-near','off',2.5],['off-far','off',5],['world-near','world',2.5],['world-far','world',5],['screen-near','screen',2.5],['screen-far','screen',5],['world-ink','world',2.5,0,100],['black-near','black-default',2.5],['black-ink','black-default',2.5,0,100],['lit-unsupported','lit-unsupported',2.5],['map-unsupported','width-map-unsupported',2.5],['mask-off','mask-off',2.5],['mask-unsupported','mask-unsupported',2.5],['world-natural','world',2.5,0,0,'natural'],['off-natural','off',2.5,0,0,'natural'],['rig-world-0','rig-world',3.4,0],['rig-world-1','rig-world',3.4,.5],['rig-off-0','rig-off',3.4,0],['rig-off-1','rig-off',3.4,.5],['rig-screen-1','rig-screen',3.4,.5],['world-repeat','world',2.5]];
   for(const [name,asset,z,t=0,ink=0,style='toon'] of cases){
     P.asset=asset;P.clip=asset.startsWith('rig-')?World.clipsOf(asset)[0]:undefined;P.clipSpeed=1;L.p.style=style;L.p.ink=ink;C.at=[0,asset.startsWith('rig-')?.6:.45,z];C.focus=z;World.version++;
     const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),t,1);
     const {B}=World.stage(L,state(L,t),t),hulls=[],raw=[];
     World.modelGroup(asset).traverse(n=>{if(n.isMesh)raw.push(n.material);});
     B.props.traverse(n=>{if(n.userData.mtoonOutlineHull&&n.visible){const m=n.parent.userData.preToon||n.parent.material;
       hulls.push({skinned:!!n.isSkinnedMesh,sharedGeometry:n.geometry===n.parent.geometry,sharedRig:n.skeleton===n.parent.skeleton,source:raw.includes(m),shader:n.material.isShaderMaterial,nonPicking:n.raycast.toString().includes('=>{}'),bones:n.skeleton?.bones.map(b=>b.quaternion.toArray())||[]});}});
     const nativeNames=['off-near','off-far','world-near','world-far','screen-near','screen-far','world-ink','black-near','black-ink','lit-unsupported','map-unsupported','mask-off','mask-unsupported','world-natural','off-natural','rig-world-0','rig-world-1','rig-off-0','rig-off-1','rig-screen-1'];
     const job=nativeNames.includes(name)?await Native.describe(L,{...state(L,t),render:'native'},t,S.w,S.h,'final'):null;
     const afterNative=[];B.props.traverse(n=>{if(n.userData.mtoonOutlineHull&&n.visible)afterNative.push(n.name);});
     data.push({name,asset,style,hulls,afterNative,png:c.toDataURL('image/png').split(',')[1],job});
   }return data;
 }""")
 by={d['name']:d for d in result}
 for d in result:
  path=out/d['name'];path.mkdir(exist_ok=True);(path/'preview.png').write_bytes(base64.b64decode(d.pop('png')))
  if d['job']:
   job=d.pop('job');raw=base64.b64decode(job.pop('glb'));ln=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+ln]);assert not any('Authored outline (render only)' in n.get('name','') for n in g['nodes']);(path/'scene.glb').write_bytes(raw);(path/'job.json').write_text(json.dumps(job));assert not d['afterNative']
  print(d['name'],d['hulls'],flush=True)
 (out/'state.json').write_text(json.dumps(result,indent=2))
 for name in ('world-near','world-far','screen-near','screen-far','world-ink','black-near','black-ink','rig-world-0','rig-world-1','rig-screen-1','world-repeat'):
  h=by[name]['hulls'];assert len(h)==1 and all(h[0][k] for k in ('sharedGeometry','sharedRig','source','shader','nonPicking')),(name,h)
 for name in ('off-near','off-far','world-natural','off-natural','lit-unsupported','map-unsupported','mask-off','mask-unsupported','rig-off-0','rig-off-1'):assert not by[name]['hulls'],name
 assert by['rig-world-0']['hulls'][0]['skinned'] and by['rig-world-1']['hulls'][0]['skinned'] and by['rig-world-0']['hulls'][0]['bones']!=by['rig-world-1']['hulls'][0]['bones']
 def pic(name):
  with Image.open(out/name/'preview.png') as im:return im.convert('RGB').tobytes()
 def magenta(rgb):r,g,b=rgb;return r>95 and r>g*1.3 and b>g*1.2
 def row_width(name):
  v=pic(name);return sum(magenta(v[i:i+3]) for i in range(120*320*3,121*320*3,3))
 def amount(name):
  v=pic(name);return sum(magenta(v[i:i+3]) for i in range(0,len(v),3))
 widths={name:row_width(name) for name in ('world-near','world-far','screen-near','screen-far','world-ink')};print('Actual authored rim row widths',widths,flush=True)
 assert widths['world-near']>widths['world-far']+2 and widths['world-far']>0,widths
 assert abs(widths['screen-near']-widths['screen-far'])<=2 and widths['screen-near']>=6,widths
 assert abs(widths['world-ink']-widths['world-near'])<=2,widths
 def black_width(name):
  v=pic(name);return sum(max(v[i:i+3])<25 for i in range(120*320*3,121*320*3,3))
 assert black_width('black-near')>=6 and abs(black_width('black-near')-black_width('black-ink'))<=2
 assert pic('world-near')==pic('world-repeat') and pic('world-natural')==pic('off-natural') and pic('lit-unsupported')==pic('off-near') and pic('map-unsupported')==pic('off-near') and pic('mask-unsupported')==pic('mask-off')
 assert all(not magenta(pic(name)[i:i+3]) for name in ('rig-world-0','rig-world-1') for i in range(0,320*3,3))
 assert all(not magenta(pic(name)[i:i+3]) for name in ('rig-world-0','rig-world-1') for i in range(239*320*3,240*320*3,3))
 assert amount('rig-world-0')>20 and amount('rig-world-1')>20 and pic('rig-world-0')!=pic('rig-world-1') and pic('rig-world-0')!=pic('rig-off-0') and pic('rig-world-1')!=pic('rig-off-1')
 assert not errors,errors
 browser.close()
print('PASS actual authored outline hull widths, live rig geometry, no source or native GLB mutation, Natural restore, ineligible fallback.')
