"""Real imported MASK card, actual scene editor Cel render and depth/ink pixels."""
import base64,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
from uuid import uuid4
fixture=Path(os.getenv('RIPTIDE_CEL_ALPHA_FIXTURE','/tmp/riptide-cel-alpha-fixtures/hair.glb'))
out=Path(os.getenv('RIPTIDE_CEL_ALPHA_OUT','/tmp/riptide-cel-alpha-baseline'));out.mkdir(parents=True,exist_ok=True)
src='data:model/gltf-binary;base64,'+base64.b64encode(fixture.read_bytes()).decode()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM','/tmp/chromium'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1200,'height':800});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text or 'GL_INVALID' in m.text) else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5269')+'/?window=cel-alpha-'+uuid4().hex)
    page.wait_for_function("typeof World!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    page.evaluate("""src=>{
      resizeComp(400,300);S.layers=[];S.dur=2;time=0;
      S.assets.hair={kind:'model',format:'glb',name:'Original alpha haircut',src};
      const L=addWorld('studio');Object.assign(L.p,{sky:'studio',ground:'none',style:'toon',ink:100,bloom:0,grain:0,fringe:0,filmResponse:'agx',sunPower:100,
      objects:[{type:'model',id:'hair',asset:'hair',at:[0,0,0]},
      {type:'camera',id:'cam',at:[0,.5,3],rot:[0,0,0],lens:45,focus:3,dof:0}],shots:[{t:0,cam:'cam'}]});World.version++;refresh();
    }""",src)
    page.wait_for_function("World.modelInfo('hair')?.loaded",timeout=90000)
    result=page.evaluate("""async()=>{
      const L=S.layers[0],T=window.RiptideThree,source=World.modelGroup('hair'),original=[];
      source.traverse(n=>{if(n.isMesh)original.push(n.material);});
      const result=[];
      for(const [style,ink] of [['toon',0],['toon',100],['natural',0],['toon',100]]){
        Object.assign(L.p,{style,ink});World.version++;
        const c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),0,1);
        const {B,cam}=World.stage(L,state(L,0),0),m=[];let rect=null;
        B.props.updateMatrixWorld(true);cam.updateMatrixWorld(true);
        B.props.traverse(n=>{
          if(!n.isMesh)return;const pre=n.userData.preToon||n.material;
          m.push({name:n.name,alpha:n.material.alphaTest,sourceAlpha:pre.alphaTest,sourceMap:!!pre.map,sameMap:n.material.map===pre.map,converted:n.material.isMeshToonMaterial===true,original:original.includes(pre),vertexColors:pre.vertexColors,mapOffset:pre.map?.offset?.toArray(),mapRepeat:pre.map?.repeat?.toArray()});
          if(n.name==='HairCard'){
            const a=n.geometry.attributes.position,q=[];for(let i=0;i<a.count;i++){const v=new T.Vector3().fromBufferAttribute(a,i).applyMatrix4(n.matrixWorld).project(cam);q.push([(v.x+1)*S.w/2,(1-v.y)*S.h/2]);}
            rect=[Math.min(...q.map(v=>v[0])),Math.min(...q.map(v=>v[1])),Math.max(...q.map(v=>v[0])),Math.max(...q.map(v=>v[1]))];
          }
        });
        const job=style==='toon'&&ink===100&&result.length===1?await Native.describe(L,{...state(L,0),render:'native'},0,S.w,S.h,'final'):null;
        result.push({style,ink,m,rect,png:c.toDataURL('image/png').split(',')[1],job});
      }
      return result;
    }""")
    for i,d in enumerate(result):
        (out/f'preview-{i}.png').write_bytes(base64.b64decode(d.pop('png')))
        if d['job']:
            job=d['job'];(out/'scene.glb').write_bytes(base64.b64decode(job.pop('glb')));(out/'job.json').write_text(json.dumps(job))
    (out/'materials.json').write_text(json.dumps(result,indent=2))
    a,b=Image.open(out/'preview-0.png').convert('RGB'),Image.open(out/'preview-1.png').convert('RGB')
    x0,y0,x1,y1=result[1]['rect'];margin=5
    ghost=0;inside=0;hair_edge=0
    for y in range(max(0,round(y0+.16*(y1-y0))),min(a.height,round(y1-.16*(y1-y0)))):
        for x in range(max(0,round(x0)-margin),min(a.width,round(x1)+margin)):
            drift=max(abs(i-j) for i,j in zip(a.getpixel((x,y)),b.getpixel((x,y))))
            if drift>12:
                if abs(x-x0)<margin or abs(x-x1)<margin:ghost+=1
                elif x0+.22*(x1-x0)<x<x1-.22*(x1-x0):inside+=1
    # Top cutout is against the opaque face, with nearly parallel planes
    # that the ordinary depth threshold cannot distinguish. Measure the
    # actual texture silhouette instead of the face rectangle.
    for x in range(int(x0+.31*(x1-x0)),int(x0+.69*(x1-x0))):
        u=(x+.5-x0)/(x1-x0)
        transformed=os.getenv('RIPTIDE_CEL_ALPHA_VARIANT')=='transform'
        if transformed:u=.10+.80*u
        v=.15+.12*((u-.5)/.30)**2
        if transformed:v=(v-.04)/.90
        top=y0+v*(y1-y0)
        for y in range(round(top)-4,round(top)+5):
            if max(abs(i-j) for i,j in zip(a.getpixel((x,y)),b.getpixel((x,y))))>12:hair_edge+=1
    print('Actual projected alpha card rectangle',result[1]['rect'],'phantom margin pixels',ghost,'interior ink pixels',inside,'true hair edge pixels',hair_edge,flush=True)
    (out/'metric.json').write_text(json.dumps({'ghost':ghost,'interior':inside,'hair_edge':hair_edge,'rect':result[1]['rect']}))
    mask=next(m for m in result[1]['m'] if m['name']=='HairCard')
    natural=next(m for m in result[2]['m'] if m['name']=='HairCard')
    assert mask['original'] and mask['sourceAlpha']>0.5 and mask['converted'] and mask['sameMap']
    assert not natural['converted']
    if os.getenv('RIPTIDE_CEL_ALPHA_VARIANT')=='transform':
        assert mask['vertexColors'] and all(abs(x-y)<1e-6 for x,y in zip(mask['mapOffset'],[.1,.04])) and all(abs(x-y)<1e-6 for x,y in zip(mask['mapRepeat'],[.8,.9]))
    assert not errors,errors
    if os.getenv('RIPTIDE_CEL_ALPHA_EXPECT')=='fixed':
        assert ghost<=2 and inside>10 and hair_edge>20,(ghost,inside,hair_edge)
        assert (out/'preview-1.png').read_bytes()==(out/'preview-3.png').read_bytes()
    elif os.getenv('RIPTIDE_CEL_ALPHA_EXPECT')=='baseline':assert ghost>20,ghost
    browser.close()
