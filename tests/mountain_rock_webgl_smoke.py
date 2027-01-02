"""Actual production mountain mesh/material in a real Chromium WebGL context."""
import base64,io,os,json
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'static';out=Path(os.environ.get('MOUNTAIN_ROCK_OUT','/tmp/mountain-rock-webgl'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('RIPTIDE_CHROMIUM'),args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']);page=b.new_page();page.set_content('<html><body></body></html>')
 errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
 page.add_script_tag(path=str(root/'vendor/three/three.min.js'))
 page.evaluate("""window.World={M:100,heights:{},stageHooks:[],PRESETS:{},lin:x=>new RiptideThree.Color(x),rng:s=>()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296},rebuild:(B,k,key,make)=>k==='mountainLand'?(B.land=make()):null}""")
 page.add_script_tag(path=str(root/'mountain-rock-texture.js'));page.add_script_tag(path=str(root/'mountain-grid.js'));page.add_script_tag(path=str(root/'terrain.js'))
 v=page.evaluate("""()=>{
   const T=RiptideThree,o={ground:'mountains',peaks:900,snow:88,groundColor:'#4d6a2c',trees:0,road:7};
   const cam=new T.PerspectiveCamera(58,320/180,1,4e6),x=4645.877,z=-3409.696,y=World.heights.mountains(x,z,o)+15;
   cam.position.set(x*100,y*100,z*100);cam.lookAt((x+33)*100,(y+25)*100,(z-2)*100);
   const B={sun:{shadow:{camera:{right:6000}}}};const start=performance.now();World.stageHooks[0]({B,o,ground:0,t:0,cam});const meshMs=performance.now()-start;
   const mesh=B.land,scene=new T.Scene();scene.background=new T.Color('#869eb8');scene.add(mesh);
   let shader;const compile=mesh.material.onBeforeCompile;mesh.material.onBeforeCompile=s=>{compile(s);shader=s};
   const light=new T.DirectionalLight(0xfff5e0,2);light.position.set(-1000,2000,900);scene.add(light,new T.HemisphereLight(0xaac6ef,0x5b5048,1.2));
   const r=new T.WebGLRenderer({preserveDrawingBuffer:true});r.setSize(320,180);r.toneMapping=T.AgXToneMapping;r.render(scene,cam);
   const tex=shader.uniforms.mountainRockTile.value,m=mesh.geometry.attributes.terrainRockMask.array;return {meshMs,clipmap:mesh.userData.mountainClipmap,image:r.domElement.toDataURL(),size:tex.image.data.length,rock:m.some(x=>x>.75),err:r.getContext().getError(),rough:shader.fragmentShader.includes('roughnessFactor=mix(roughnessFactor,rockMicro.g,vRockMask)')};
 }""")
 assert not errs,errs;assert v['err']==0 and v['size']==256*256*4 and v['rock'] and v['rough'] and v['clipmap']['vertices']==103499,v
 im=Image.open(io.BytesIO(base64.b64decode(v['image'].split(',')[1]))).convert('RGB');assert im.getextrema()[0][1]-im.getextrema()[0][0]>20;im.save(out/'mountain-rock-preview.png');print('PASS actual camera-centered terrain photo microstructure WebGL',v['clipmap'],v['meshMs'],flush=True);b.close()
