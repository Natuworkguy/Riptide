"""Real imported glTF MToon metadata, identical authored source geometry,
normal/Cel preview and frozen native export."""
import base64,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
from uuid import uuid4
fixture=Path(os.getenv('RIPTIDE_MTOON_TEX_FIXTURES','/tmp/riptide-mtoon-tex-fixtures'))
out=Path(os.getenv('RIPTIDE_MTOON_TEX_OUT','/tmp/riptide-mtoon-tex-result'));out.mkdir(parents=True,exist_ok=True)
assets={p.stem:'data:model/gltf-binary;base64,'+base64.b64encode(p.read_bytes()).decode() for p in fixture.glob('*.glb')}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM','/tmp/chromium'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1200,'height':800});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text or 'GL_INVALID' in m.text) else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5279')+'/?window=mtoon-'+uuid4().hex)
    page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""assets=>{
      resizeComp(320,240);S.layers=[];S.dur=2;time=0;
      for(const [id,src] of Object.entries(assets))S.assets[id]={kind:'model',format:'glb',name:id,src};
      const L=addWorld('studio');Object.assign(L.p,{sky:'studio',ground:'none',style:'toon',ink:0,bloom:0,grain:0,fringe:0,filmResponse:'agx',sunPower:100,sunEl:30,sunAz:125,
      objects:[{type:'model',id:'sphere',asset:'constant',at:[0,0,0]},
      {type:'camera',id:'cam',at:[0,.45,2.5],rot:[0,0,0],lens:48,focus:2.5,dof:0}],shots:[{t:0,cam:'cam'}]});World.version++;refresh();
      for(const asset of Object.keys(assets))World.custom.model({type:'model',asset,id:'preload'});
    }""",assets)
    page.wait_for_function("Object.keys(S.assets).every(k=>World.modelInfo(k)?.loaded)",timeout=90000)
    result=page.evaluate("""async()=>{
      const L=S.layers[0],P=L.p.objects[0],data=[];
      for(const [asset,style] of [...['constant','shade','shade-uv0','shade-transform','shift','shift-red','shift-green','shift-negative','both','shared-shift','both-mask','ordinary-mask','ordinary'].map(a=>[a,'toon']),['both','natural'],['shared-shift','natural'],['ordinary','natural'],['both-mask','natural'],['ordinary-mask','natural'],['both','toon']]){
        P.asset=asset;L.p.style=style;World.version++;
        const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),0,1);
        const {B}=World.stage(L,state(L,0),0),m=[];let original=null;World.modelGroup(asset).traverse(n=>{if(n.isMesh)original=n.material;});
        B.props.traverse(n=>{if(n.isMesh){const pre=n.userData.preToon||n.material;m.push({type:n.material.type,sourceType:pre.type,source:pre===original,sameMap:n.material.map===pre.map,meta:pre.userData.gltfExtensions?.VRMC_materials_mtoon||null,
          sourceColor:pre.color?.toArray(),alpha:n.material.alphaTest,program:n.material.customProgramCacheKey?.(),vertexColors:pre.vertexColors,baseSpace:pre.map?.colorSpace,maps:Object.fromEntries(Object.entries(World.mtoonTextures(pre)||{}).map(([k,{tex,scale}])=>[k,{channel:tex.channel,scale,matrix:tex.matrix.elements,colorSpace:tex.colorSpace,private:tex!==pre.map}]))});}});
        const job=style==='toon'&&data.length<13?await Native.describe(L,{...state(L,0),render:'native'},0,S.w,S.h,'final'):null;
        data.push({asset,style,m,png:c.toDataURL('image/png').split(',')[1],job});
      }return data;
    }""")
    for i,d in enumerate(result):
        path=out/f"{i}-{d['asset']}-{d['style']}";path.mkdir(exist_ok=True)
        (path/'preview.png').write_bytes(base64.b64decode(d.pop('png')))
        if d['job']:
            job=d['job'];(path/'scene.glb').write_bytes(base64.b64decode(job.pop('glb')));(path/'job.json').write_text(json.dumps(job))
    (out/'materials.json').write_text(json.dumps(result,indent=2))
    for d in result:print(d['asset'],d['style'],d['m'],flush=True)
    files=[out/f"{i}-{d['asset']}-{d['style']}"/'preview.png' for i,d in enumerate(result)]
    def pixels(i):
        with Image.open(files[i]) as im:return im.convert('RGB').tobytes()
    def idx(asset,style='toon'):
        return next(i for i,d in enumerate(result) if d['asset']==asset and d['style']==style)
    def pic(asset,style='toon'):return pixels(idx(asset,style))
    def mat(asset,style='toon'):return result[idx(asset,style)]['m'][0]
    assert all(d['m'][0]['source'] and d['m'][0]['sameMap'] for d in result)
    assert mat('shade')['maps']['shade']['channel']==1 and mat('shade')['maps']['shade']['colorSpace']=='srgb'
    assert mat('shift')['maps']['shift']['colorSpace']=='' and mat('shared-shift')['baseSpace']=='srgb' and mat('shared-shift')['maps']['shift']['private']
    assert all(mat(k)['program'].startswith('riptide-mtoon-textures-v1:') for k in ('shade','shade-uv0','shade-transform','shift','shift-red','shift-green','shift-negative','both','shared-shift'))
    assert pic('shade')!=pic('constant') and pic('shade')!=pic('shade-uv0') and pic('shade')!=pic('shade-transform')
    assert pic('shift')!=pic('constant') and pic('shift')==pic('shift-red') and pic('shift-green')==pic('constant') and pic('shift-negative')!=pic('shift')
    assert pic('both')!=pic('shade') and pic('both')!=pic('shift')
    assert pic('both','natural')==pic('ordinary','natural')==pic('shared-shift','natural')
    assert pic('both-mask','natural')==pic('ordinary-mask','natural') and mat('both-mask')['alpha']>.5
    assert pic('both-mask')!=pic('both') and pic('both-mask')!=pic('ordinary-mask')
    assert pic('both')==pixels(len(files)-1)
    assert mat('shade-transform')['maps']['shade']['matrix']!=[1,0,0,0,1,0,0,0,1]
    assert not errors,errors
    browser.close()
print('PASS real WebGL authored shade/shift colors, UV channels and transforms, shared map identity, natural restore and exact red-only semantics.')
