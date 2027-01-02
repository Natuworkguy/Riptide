"""Fast production-mesh WebGL smoke. Run with RIPTIDE_CHROMIUM if needed."""
import base64
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
import io, os, json
root=Path(__file__).resolve().parents[1]/"static"
out=Path(os.environ.get("RIPTIDE_SMOKE_OUT","/tmp/riptide-glacier"))
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("RIPTIDE_CHROMIUM"),args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    page=browser.new_page()
    page.set_content("<html><body></body></html>")
    page.add_script_tag(path=str(root/"vendor/three/three.min.js"))
    page.evaluate("window.World={M:100,heights:{},stageHooks:[],PRESETS:{}}")
    page.add_script_tag(path=str(root/"glacier-relief.js"))
    page.add_script_tag(path=str(root/"glacier-texture.js"))
    page.add_script_tag(path=str(root/"glacier.js"))
    result=page.evaluate("""()=>{
      const T=window.RiptideThree,o=World.PRESETS.glacier.p,g=World.glacier.build(o);
      const s=new T.Scene();s.add(g);s.background=new T.Color('#8997a2');
      const light=new T.DirectionalLight(0xedf3ff,2);light.position.set(300,1300,700);s.add(light,new T.HemisphereLight(0xc9d9ff,0x536676,1.5));
      const cam=new T.PerspectiveCamera(61.93,320/180,5,4e6);
      const r=new T.WebGLRenderer({preserveDrawingBuffer:true});r.setSize(320,180);r.toneMapping=T.AgXToneMapping;
      const [C,A]=World.PRESETS.glacier.objects(6);
      const shot=i=>{cam.position.fromArray(C.keys.at[i].v).multiplyScalar(100);cam.lookAt(new T.Vector3().fromArray(A.keys.at[i].v).multiplyScalar(100));r.render(s,cam);return r.domElement.toDataURL()};
      cam.position.set(.22*100,(World.glacier.surfaceHeight(.22,4.4,o)+.48)*100,4.4*100);cam.lookAt(new T.Vector3(.22*100,(World.glacier.height(.22,4,o)+.85)*100,4*100));r.render(s,cam);const lip=r.domElement.toDataURL();
      return {lip,photo:!!g.material[0].map,groups:g.geometry.groups.length,materials:g.material.length,count:g.geometry.attributes.position.count,cuts:g.userData.crevasse,near:shot(0),far:shot(3),err:r.getContext().getError()};
    }""")
    assert result["photo"] and result["groups"]==3 and result["materials"]==3 and result["count"]>385**2 and result["cuts"]["walls"]>0 and result["cuts"]["cells"]>0 and result["err"]==0,result["err"]
    imgs=[]
    for key in ["near","far","lip"]:
        data=base64.b64decode(result[key].split(",")[1]); im=Image.open(io.BytesIO(data)).convert("RGB")
        assert im.size==(320,180) and im.getextrema()[0][1]-im.getextrema()[0][0]>20
        im.save(out/(key+"-webgl.png"));imgs.append(im)
    assert imgs[0].tobytes()!=imgs[1].tobytes()
    print("CREVASSE MESH",result["count"],result["cuts"],flush=True)
    print("PASS production glacier preview mesh and PBR material rendered at both real camera keys",flush=True)
    browser.close()
