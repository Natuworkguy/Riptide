"""Actual production volume pass in real WebGL. Optional RIPTIDE_CHROMIUM points
at a local Chromium. Does not touch user projects or require a live server."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from io import BytesIO
from PIL import Image, ImageChops, ImageStat
import os
root=Path(__file__).resolve().parents[1]/"static"
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('RIPTIDE_CHROMIUM'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
 page=b.new_page()
 errors=[]
 page.on("console",lambda c:errors.append(c.text) if "GL_INVALID_OPERATION" in c.text or "Shader Error" in c.text else None)
 page.on("pageerror",lambda e:errors.append(str(e)))
 page.set_content("<html><body></body></html>")
 page.add_script_tag(path=str(root/'vendor/three/three.min.js'))
 page.evaluate("window.World={PRESETS:{}}")
 page.add_script_tag(path=str(root/'volume3d.js'))
 print("scripts loaded",flush=True)
 page.evaluate("""() => {
 const T=window.RiptideThree;
 const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true,antialias:false}); renderer.setSize(256,144); renderer.shadowMap.enabled=true; renderer.shadowMap.type=T.PCFShadowMap; renderer.toneMapping=T.ACESFilmicToneMapping;
 document.body.appendChild(renderer.domElement); const s=new T.Scene(); s.background=new T.Color('#000000');
 const cam=new T.PerspectiveCamera(55,256/144,5,5000); cam.position.set(100,160,450);cam.lookAt(0,140,-100);
 function box(x,y,z,w,h,d,c){const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color:c}));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;s.add(m);return m}
 box(0,-10,0,800,20,1000,'#534c42');box(160,180,-350,450,360,30,'#7c6651');box(-260,180,-350,100,360,30,'#7c6651');
 const bars=[]; for(const x of [-205,-125,-45])bars.push(box(x,180,-350,12,360,20,'#403b34')); for(const y of [90,180,270])bars.push(box(-125,y,-350,190,12,20,'#403b34'));
 const spot=new T.SpotLight(0xffebd2,500000,2500,.5,.2,2);spot.position.set(-180,410,-600);spot.target.position.set(-20,50,200);spot.castShadow=true;spot.shadow.mapSize.set(1024,1024);s.add(spot,spot.target);
 const rt=new T.WebGLRenderTarget(256,144,{type:T.HalfFloatType});const ec=new T.EffectComposer(renderer,rt);for(const t of [ec.renderTarget1,ec.renderTarget2])t.depthTexture=new T.DepthTexture(256,144,T.FloatType);
 const v=World.volumePass();ec.addPass(new T.RenderPass(s,cam));ec.addPass(v);ec.addPass(new T.OutputPass());
 s.updateMatrixWorld(true);cam.updateMatrixWorld();
 window.drawTest=(amt,hide)=>{bars.forEach(m=>m.visible=!hide);World.configureVolume(v,{scene:s,sun:null},cam,{volume:amt,volumeReach:15,volumeAnisotropy:48});ec.render();return {spot:v.uniforms.uSpotOn.value,error:renderer.getContext().getError(),png:renderer.domElement.toDataURL()}}
 }""")
 print("scene built",flush=True)
 import base64
 images=[]
 for name,amt,hide in [('isolated-off',0,False),('isolated-on',56,False),('isolated-no-grid',56,True)]:
  result=page.evaluate("([a,h])=>drawTest(a,h)",[amt,hide])
  print(name,result['spot'],flush=True)
  assert result["spot"] == int(amt>0) and result["error"] == 0
  pixels=base64.b64decode(result['png'].split(',')[1])
  images.append(Image.open(BytesIO(pixels)).convert("RGB"))
  if os.environ.get("RIPTIDE_SMOKE_OUT"):
   path=Path(os.environ["RIPTIDE_SMOKE_OUT"]);path.mkdir(parents=True,exist_ok=True);(path/(name+".png")).write_bytes(pixels)
 assert not errors,errors
 assert ImageStat.Stat(ImageChops.difference(images[0],images[1])).mean[0] > 2
 assert ImageStat.Stat(ImageChops.difference(images[1],images[2])).mean[0] > 2
 print("PASS: live spot shadow map, stable no-error GL and geometric shadow differences")
 b.close()
