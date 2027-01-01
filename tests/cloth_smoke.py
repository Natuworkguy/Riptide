"""Real Riptide editor cloth smoke test. Start server.py on localhost first."""
import os
from pathlib import Path
import tempfile
from playwright.sync_api import sync_playwright


def run(browser, output):
    page = browser.new_page(viewport={"width": 1100, "height": 750})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(os.environ.get("RIPTIDE_URL", "http://127.0.0.1:5273"))
    page.wait_for_function("typeof SceneEd !== 'undefined' && typeof SimWorld !== 'undefined'")
    page.evaluate("""() => {
      S.layers=[]; S.w=480; S.h=270; S.dur=3; time=0;
      const L=addWorld('studio');
      Object.assign(L.p,{sky:'haze', ground:'floor', wind:7, eye:1.5, bloom:0, grain:0,
        dof:0, ao:0, fringe:0, sunEl:30, sunAz:35,
        objects:[
          {id:'pole', name:'Pole', type:'cylinder', at:[-.85,1.25,0], size:[.05,2.5,1], finish:'steel'},
          {id:'cloth-test', name:'Flag', type:'cloth', size:[1.7,1], at:[0,2,0], hang:'left',
           color:'#9e3025', fabric:'canvas', weight:190, detail:9, stiff:24, stretch:98, thickness:3, turbulence:45, passes:2, selfCollision:'off'},
          {id:'cam', name:'Film camera', type:'camera', at:[2,2,5.5], turn:[-3,17,0], lens:42}
        ], defaultCam:'cam'});
      refresh(); SceneEd.open(L);
    }""")
    page.locator(".sced .row[data-id=cloth-test]").click()
    assert page.locator(".sced [data-k=fabric]").input_value() == "canvas"
    # Editing the user-facing preset applies genuine physical settings.
    page.locator(".sced [data-k=fabric]").select_option("silk")
    page.locator(".sced [data-cloth-preset]").click()
    assert page.locator(".sced [data-k=weight]").input_value() == "65"
    page.locator(".sced [data-k=fabric]").select_option("canvas")
    page.locator(".sced [data-cloth-preset]").click()
    assert page.locator(".sced [data-k=weight]").input_value() == "420"
    # Draw frames in the actual renderer; inspect world-space pins and material.
    result = page.evaluate("""async () => {
      const T=window.RiptideThree,L=SceneEd.layer;
      const o=state(L,0), P=L.p.objects[1];
      const frame=async t=>{
        await World.prepareFrame(t);
        const {B,cam}=World.stage(L,state(L,t),t);
        B.scene.updateMatrixWorld(true);
        const node=B.props.children.find(x=>x.userData.partId==='cloth-test');
        let mesh; node.traverse(x=>{if(x.isMesh)mesh=x;});
        const pos=mesh.geometry.attributes.position, world=i=>new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld).toArray();
        World.gl().setSize(480,270,false); World.shoot(B,cam,state(L,t),t,480,270);
        return {pin: world(0), end:world(pos.count-1), place:node.position.toArray(),
          fabric:!!mesh.material.map&&!!mesh.material.bumpMap, normal:mesh.geometry.attributes.normal.count,
          picture:World.renderer.domElement.toDataURL('image/png')};
      };
      const a=await frame(0), b=await frame(1.4), c=await frame(0), d=await frame(1.4);
      return {a,b,c,d,settings:JSON.parse(JSON.stringify(L.p.objects[1]))};
    }""")
    a, b, c, d = (result[x] for x in "abcd")
    # Pinned vertices stay in world coordinates; free corner moves;
    # repositioning the gizmo no longer changes the physics origin.
    assert a["pin"] == c["pin"]
    assert all(abs(a["pin"][i] - b["pin"][i]) < .001 for i in range(3)), (a["pin"],b["pin"])
    assert max(abs(a["end"][i] - b["end"][i]) for i in range(3)) > 5
    assert b["end"] == d["end"], "backward seek changed the simulated frame"
    assert a["place"] == [0,200,0] and b["place"] == a["place"]
    assert a["fabric"] and a["normal"] > 25
    assert a["picture"] != b["picture"] and b["picture"] == d["picture"]
    assert result["settings"]["fabric"] == "canvas" and result["settings"]["weight"] == 420
    import base64
    for name, frame in [("initial", a), ("gust", b)]:
        (output / ("cloth-" + name + ".png")).write_bytes(base64.b64decode(frame["picture"].split(",")[1]))
    # Pin the cloth to an actual driven rigid prop, then move it 0.4 m right.
    page.locator(".sced [data-k=pinTo]").select_option("pole")
    pins = page.evaluate("""async () => {
      const L=SceneEd.layer,T=window.RiptideThree;
      L.p.objects[0].keys={at:[{t:0,v:[-.85,1.25,0],ease:'linear'},
        {t:1,v:[-.45,1.25,0],ease:'linear'}]};
      async function pin(t) {
        await World.prepareFrame(t); const {B}=World.stage(L,state(L,t),t); B.scene.updateMatrixWorld(true);
        const node=B.props.children.find(x=>x.userData.partId==='cloth-test');
        let mesh; node.traverse(x=>{if(x.isMesh)mesh=x;});
        return new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position,0).applyMatrix4(mesh.matrixWorld).toArray();
      }
      return [await pin(0),await pin(1.1),await pin(0)];
    }""")
    assert abs(pins[1][0]-pins[0][0]-40) < .001, pins
    assert pins[0] == pins[2], pins
    # A garment cut must change rest coordinates/constraint lengths, not just the image.
    page.locator(".sced [data-k=clothPattern]").select_option("cape")
    cut = page.evaluate("""async () => {
      const L=SceneEd.layer, T=window.RiptideThree;
      await World.prepareFrame(0);
      const {B}=World.stage(L,state(L,0),0);
      const node=B.props.children.find(x=>x.userData.partId==='cloth-test');
      let m; node.traverse(x=>{if(x.isMesh)m=x;});
      const p=m.geometry.attributes.position, nx=m.geometry.parameters.widthSegments+1;
      const width=(a,b)=>Math.abs(p.getX(a)-p.getX(b));
      const pleats=Array.from({length:nx},(_,i)=>p.getZ(i));
      return {top:width(0,nx-1),bottom:width(p.count-nx,p.count-1),
              pleat:Math.max(...pleats)-Math.min(...pleats),finite:Array.from(p.array).every(Number.isFinite)};
    }""")
    assert cut["top"] < .7 * cut["bottom"] and cut["pleat"] > 1 and cut["finite"], cut
    assert not errors, errors
    print("PASS: editor fabric presets, anchored mesh, actual moving cloth frames, replay determinism")
    page.close()


if __name__ == "__main__":
    out=Path(os.environ.get("RIPTIDE_SMOKE_OUT", tempfile.mkdtemp(prefix="riptide-cloth-")))
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("RIPTIDE_CHROMIUM"),args=[
            "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
        try:
            run(browser,out)
        finally:
            browser.close()
