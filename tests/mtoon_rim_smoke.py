"""Real imported glTF MToon metadata, identical authored source geometry,
normal/Cel preview and frozen native export."""
import base64,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
from uuid import uuid4
fixture=Path(os.getenv('RIPTIDE_MTOON_RIM_FIXTURES','/tmp/riptide-mtoon-rim-fixtures'))
out=Path(os.getenv('RIPTIDE_MTOON_RIM_OUT','/tmp/riptide-mtoon-rim-result'));out.mkdir(parents=True,exist_ok=True)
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
      objects:[{type:'model',id:'sphere',asset:'off',at:[0,0,0]},
      {type:'camera',id:'cam',at:[0,.45,2.5],rot:[0,0,0],lens:48,focus:2.5,dof:0}],shots:[{t:0,cam:'cam'}]});World.version++;refresh();
      for(const asset of Object.keys(assets))World.custom.model({type:'model',asset,id:'preload'});
    }""",assets)
    page.wait_for_function("Object.keys(S.assets).every(k=>World.modelInfo(k)?.loaded)",timeout=90000)
    result=page.evaluate("""async()=>{
      const L=S.layers[0],P=L.p.objects[0],data=[];
      for(const [asset,style] of [...['off','emission','lit','half','wide','lift','zero','red','mask','mask-invalid','masked-rim','masked-off','default-shade'].map(a=>[a,'toon']),['emission','natural'],['off','natural'],['masked-rim','natural'],['masked-off','natural'],['off','dark'],['emission','dark'],['lit','dark'],['emission','toon']]){
        P.asset=asset;L.p.style=style==='dark'?'toon':style;L.p.sunPower=style==='dark'?0:100;World.version++;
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
    for name in ('emission','lit','half','wide','lift','zero','red','mask','masked-rim','default-shade'):
        assert mat(name)['program'].endswith(':rim-v1'),(name,mat(name))
    assert mat('off')['program']=='riptide-mtoon-constant-v1' and mat('mask-invalid')['program']==mat('off')['program']
    assert pic('mask-invalid')==pic('off') and pic('emission')!=pic('off') and pic('lit')!=pic('emission') and pic('half')!=pic('lit')
    assert pic('mask')!=pic('emission') and pic('red')!=pic('emission') and pic('zero')!=pic('emission') and pic('lift')!=pic('emission') and pic('wide')!=pic('emission')
    assert pic('emission','natural')==pic('off','natural') and pic('masked-rim','natural')==pic('masked-off','natural')
    assert pic('masked-rim')!=pic('masked-off') and mat('masked-rim')['alpha']>.5
    assert pic('emission')==pixels(len(files)-1)
    assert mat('mask')['maps']['rim']['channel']==1 and mat('mask')['maps']['rim']['colorSpace']=='srgb'
    def delta(a,b,r0,r1,style='toon'):
        A=pic(a,style);B=pic(b,style);v=[sum(max(0,A[i*3+k]-B[i*3+k]) for k in range(3)) for i in range(320*240) if r0*r0<=(i%320-160)**2+(i//320-120)**2<=r1*r1]
        return sum(v)/len(v)
    center=delta('emission','off',0,25);edge=delta('emission','off',80,86)
    assert edge>center+8,(center,edge)
    assert delta('wide','off',45,70)>delta('emission','off',45,70)+3
    emit_dark=delta('emission','off',80,86,'dark');lit_dark=delta('lit','off',80,86,'dark')
    assert emit_dark>lit_dark+5,(emit_dark,lit_dark)
    print('Rim center/edge, emission/lit dark sRGB delta',center,edge,emit_dark,lit_dark,flush=True)
    assert not errors,errors
    browser.close()
print('PASS authored parametric rim color, Fresnel shape, light mix, mask UV, exact source and alpha restoration in WebGL.')
