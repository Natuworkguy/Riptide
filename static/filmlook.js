// ---------- film looks: how a world is drawn, for animated films ----------
// A world's "Look" (in its Lens settings):
//   Natural: as it is.
//   Animated feature: the look of a big studio's animated film. A soft fill and more bounce light from the sky, so
//     shadows are never black; a rim of light from behind on everything, to lift the characters off the background;
//     colour a little richer, warm in the light and cool in the shade.
//   Cel shaded: every surface lit in a few flat bands, with ink lines round each shape and along its creases.
//   Painted: flat strokes of colour, as if painted with a brush, a faint line round the shapes, on paper.
//   Outlined: lit as it is, with ink lines round each shape: the look of a low-poly 3D sketch.
// "Ink lines %" sets how heavy the lines are (cel shaded, painted and outlined), "Rim light %" how strong the light
// from behind is (animated feature).
const FilmLook = (() => {
  const T = window.RiptideThree, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const MODES = { natural: 0, feature: 1, toon: 2, painted: 3, outline: 4 };
  const modeOf = o => MODES[o?.style] || 0;

  // ----- the pass: lines from the shapes' depth and facing, a grade, brush strokes -----
  const SHADER = {
    uniforms: { tDiffuse: { value: null }, tNormal: { value: null }, tDepth: { value: null }, uMode: { value: 0 }, uInk: { value: 1 }, uWidth: { value: 1 },
      uInkCol: { value: new T.Color(.05, .035, .03) }, uPx: { value: new T.Vector2() }, uStep: { value: 1 }, uNear: { value: 5 }, uFar: { value: 4e6 }, uSat: { value: 1 }, uSeed: { value: 0 }, uFocus: { value: 0 }, uBlurCoef: { value: 0 }, uPhysical: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse, tNormal, tDepth; uniform float uMode, uInk, uWidth, uNear, uFar, uSat, uSeed, uStep, uFocus, uBlurCoef, uPhysical; uniform vec3 uInkCol; uniform vec2 uPx; varying vec2 vUv;
      // how far away (1 / distance, which runs straight across any flat surface, so a flat floor draws no line)
      float inv(vec2 p) { float z = texture2D(tDepth, p).x; return (uFar - z * (uFar - uNear)) / (uNear * uFar); }
      vec3 nrm(vec2 p) { return texture2D(tNormal, p).xyz * 2. - 1.; }
      float lines() {
        float i0 = inv(vUv), e = 0.; vec3 n0 = nrm(vUv);
        for (int k = 0; k < 2; k++) {
          vec2 o = (k == 0 ? vec2(1., 0.) : vec2(0., 1.)) * uPx * uWidth;
          float a = inv(vUv + o), b = inv(vUv - o);
          // a step in distance (an outline) bends 1/distance sharply; a crease turns the facing
          e = max(e, smoothstep(.035, .09, abs(a + b - 2. * i0) / max(i0, 1e-9)));
          e = max(e, smoothstep(.3, .6, 1. - dot(nrm(vUv + o), n0)));
          e = max(e, smoothstep(.3, .6, 1. - dot(nrm(vUv - o), n0)));
        }
        // the sky draws no lines of its own
        return texture2D(tDepth, vUv).x >= 1. ? 0. : e;
      }
      // Cel ink has two jobs. A broad, continuous silhouette/occlusion line
      // frames the drawing; a finer, weaker crease line describes anatomy or
      // folds. Smooth skin normals and the sky do not receive noisy hatching.
      vec2 celLines() {
        float z0=texture2D(tDepth,vUv).r,i0=inv(vUv),sky0=step(.999999,z0),outer=0.,inner=0.,nearDepth=i0;
#ifdef RIPTIDE_ALPHA_MASK
        vec4 raw0=texture2D(tNormal,vUv);vec3 n0=normalize(raw0.xyz*2.-1.);
        float mask0=1.-step(.75,raw0.a);
#ifdef RIPTIDE_AUTHORED_OUTLINE
        float authored0=1.-step(.375,raw0.a);
        mask0*=1.-authored0;
#endif
#else
        vec3 n0=normalize(nrm(vUv));
#endif
        for(int k=0;k<2;k++){
          vec2 axis=(k==0?vec2(1.,0.):vec2(0.,1.))*uPx*uWidth;
          vec2 wide=axis*1.18,narrow=axis*.72;
          float za=texture2D(tDepth,vUv+wide).r,zb=texture2D(tDepth,vUv-wide).r;
          float sa=step(.999999,za),sb=step(.999999,zb);
          float exterior=max(abs(sky0-sa),abs(sky0-sb));
          // Inverse depth is linear across flat surfaces. Only a real
          // discontinuity creates the broad inner silhouette.
          float ia=inv(vUv+wide),ib=inv(vUv-wide);nearDepth=max(nearDepth,max(ia,ib));
          float occlusion=smoothstep(.035,.115,abs(ia+ib-2.*i0)/max(max(i0,ia),max(ib,1e-9)));
#ifdef RIPTIDE_AUTHORED_OUTLINE
          float authoredA=1.-step(.375,texture2D(tNormal,vUv+wide).a),authoredB=1.-step(.375,texture2D(tNormal,vUv-wide).a);
          outer=max(outer,max(exterior*.94,occlusion*(1.-sky0))*(1.-max(authored0,max(authoredA,authoredB))));
#else
          outer=max(outer,max(exterior*.94,occlusion*(1.-sky0)));
#endif
          if(sky0<.5){
            float na=1.-step(.999999,texture2D(tDepth,vUv+narrow).r),nb=1.-step(.999999,texture2D(tDepth,vUv-narrow).r);
#ifdef RIPTIDE_ALPHA_MASK
            vec4 rawA=texture2D(tNormal,vUv+narrow),rawB=texture2D(tNormal,vUv-narrow);
            float creaseA=smoothstep(.36,.72,1.-dot(normalize(rawA.xyz*2.-1.),n0))*na;
            float creaseB=smoothstep(.36,.72,1.-dot(normalize(rawB.xyz*2.-1.),n0))*nb;
            // A surviving alpha-tested surface is flagged in the normal
            // target. Its true cutout edge can be inked even when it lies
            // very close to another surface (hair over a forehead).
            float ma=1.-step(.75,rawA.a),mb=1.-step(.75,rawB.a);
#ifdef RIPTIDE_AUTHORED_OUTLINE
            ma*=step(.375,rawA.a);mb*=step(.375,rawB.a);
#endif
            float cut=max(abs(mask0-ma)*na,abs(mask0-mb)*nb)*.72;
            inner=max(inner,max(max(creaseA,creaseB),cut));
#else
            float creaseA=smoothstep(.36,.72,1.-dot(normalize(nrm(vUv+narrow)),n0))*na;
            float creaseB=smoothstep(.36,.72,1.-dot(normalize(nrm(vUv-narrow)),n0))*nb;
            inner=max(inner,max(creaseA,creaseB));
#endif
          }
        }
        // The bokeh pass has already blurred the lit picture. Do not paste
        // perfectly sharp contours over its out-of-focus background. Use
        // the same physical/legacy blur coefficient in scene units; for an
        // occluding edge use its nearer surface (the subject stays inked).
        float z=1./max(nearDepth,1e-9);
        float blur=abs(uFocus-z)*uBlurCoef/(uPhysical>.5?max(z,.0001):1.);
        float radius=min(.25,blur)*.4/max(uPx.x,1e-6),fade=1./(1.+.58*radius);
        return vec2(clamp(outer,0.,1.)*fade,clamp(inner,0.,1.)*fade*fade)*(1.-float(sky0>.5&&outer<.01));
      }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
      // brush strokes: each pixel takes the calmest of the four patches round it
      #define R 4
      vec3 brush() {
        vec3 m[4]; vec3 s[4];
        for (int q = 0; q < 4; q++) { m[q] = vec3(0.); s[q] = vec3(0.); }
        for (int j = -R; j <= R; j++) for (int i = -R; i <= R; i++) {
          vec3 c = texture2D(tDiffuse, vUv + vec2(float(i), float(j)) * uPx * uStep).rgb; c = c / (1. + c);
          if (i <= 0 && j <= 0) { m[0] += c; s[0] += c * c; } if (i >= 0 && j <= 0) { m[1] += c; s[1] += c * c; }
          if (i <= 0 && j >= 0) { m[2] += c; s[2] += c * c; } if (i >= 0 && j >= 0) { m[3] += c; s[3] += c * c; } }
        float n = float((R + 1) * (R + 1)), best = 1e9; vec3 col = vec3(0.);
        for (int q = 0; q < 4; q++) { vec3 mu = m[q] / n, v = abs(s[q] / n - mu * mu); float sig = v.r + v.g + v.b; if (sig < best) { best = sig; col = mu; } }
        return col / max(vec3(1e-4), 1. - col);
      }
      void main() {
        vec4 base = texture2D(tDiffuse, vUv); vec3 c = base.rgb;
        bool painted = abs(uMode - 3.) < .5;
        if (painted) c = brush();
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = max(vec3(0.), mix(vec3(l), c, uSat));
        if (uMode > .5 && uMode < 1.5) {
          // warm where it is lit, cool in the shade
          float k = smoothstep(.02, .6, l);
          c *= mix(vec3(.94, .98, 1.08), vec3(1.05, 1., .94), k);
        }
        if(abs(uMode-2.)<.5){
          vec2 e=celLines();
          vec3 contour=mix(uInkCol,min(c,vec3(.7))*.18,.27);
          vec3 crease=mix(uInkCol,min(c,vec3(.9))*.38,.64);
          c=mix(c,crease,clamp(e.y*uInk*.53,0.,.75));
          c=mix(c,contour,clamp(e.x*uInk*.91,0.,1.));
        }else if(uMode>1.5){float e=lines()*uInk;c=mix(c,uInkCol*(painted?2.:1.),clamp(e,0.,1.));}
        if (painted) { float g = hash(floor(vUv / uPx / 2.)) - .5; c *= 1. + g * .06; }
        gl_FragColor = vec4(c, base.a); }`,
  };
  function pass(W, H) {
    const p = new T.ShaderPass({ ...SHADER, uniforms: T.UniformsUtils.clone(SHADER.uniforms) });
    p.enabled = false; p.material.depthTest = false; p.material.depthWrite = false; return p;
  }

  // ----- the shapes' facing and depth, drawn on their own for the lines -----
  let target = null; const facing = new T.MeshNormalMaterial();
  // A geometric normal override without the source alpha test sees an
  // entire hair/leaf card as a rectangle. Preserve the exact visible cutout
  // in the depth/normal pass, including texture UV transform, opacity and
  // vertex alpha. Opaque scenes retain the original one-material fast path.
  const masked=m=>m&&m.alphaTest>0,maskFacing=new Map();
  const authoredFacing=new Map(),authoredHullSources=new WeakSet();
  function outlineFacing(m){
    let x=authoredFacing.get(m.side);if(x)return x;
    x=new T.MeshNormalMaterial({side:m.side});
    x.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('gl_FragColor.a = 1.0;','gl_FragColor.a = 0.25;');};
    x.customProgramCacheKey=()=> 'riptide-authored-outline-normal-v1';authoredFacing.set(m.side,x);return x;
  }
  function facingFor(m,used,authored=false){
    if(authored&&!masked(m))return outlineFacing(m);
    if(!masked(m))return facing;
    used.add(m);let x=maskFacing.get(m);
    if(!x){
      x=new T.MeshNormalMaterial();
      x.onBeforeCompile=shader=>{
        shader.vertexShader=shader.vertexShader
          .replace('#include <uv_pars_vertex>',`#include <uv_pars_vertex>
#include <color_pars_vertex>`)
          .replace('#include <uv_vertex>',`#include <uv_vertex>
#include <color_vertex>`);
        shader.fragmentShader=shader.fragmentShader
          .replace('#include <uv_pars_fragment>',`#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <color_pars_fragment>`)
          .replace('#include <normal_fragment_begin>',`#include <map_fragment>
#include <color_fragment>
#include <alphamap_fragment>
#include <alphatest_fragment>
#include <normal_fragment_begin>`)
          .replace('gl_FragColor.a = 1.0;','gl_FragColor.a = 0.5;');
      };
      x.customProgramCacheKey=()=> 'riptide-alpha-normal-v1';
      maskFacing.set(m,x);
    }
    // The normal shader already exposes common map, alphaMap, opacity and
    // UV-transform uniforms. Its color output is still the geometry normal.
    let update=false;
    for(const k of ['map','alphaMap','side','vertexColors','alphaTest']){
      const v=k==='map'||k==='alphaMap'?m[k]||null:m[k];
      if(x[k]!==v){x[k]=v;update=true;}
    }
    x.opacity=m.opacity??1;
    if(update)x.needsUpdate=true;
    return x;
  }
  function releaseFacing(used){
    for(const [source,mat] of maskFacing)if(!used.has(source)){mat.dispose();maskFacing.delete(source);}
  }
  function drawFacing(renderer, scene, cam, W, H) {
    if (!target || target.width !== W || target.height !== H) {
      target?.dispose(); target = new T.WebGLRenderTarget(W, H, { type: T.HalfFloatType }); target.depthTexture = new T.DepthTexture(W, H, T.FloatType);
    }
    // glows, sprites, dust and see-through things are not surfaces: no lines round them
    const hidden = [],meshes=[],used=new Set();let anyMask=false,anyOutline=false;
    scene.traverse(n => { if (!n.visible) return; const m = n.material, ms = Array.isArray(m) ? m : [m];
      if (n.isSprite || n.isPoints || n.isLine || n.userData.guide || ((n.isMesh) && ms.some(x => x && (x.blending === T.AdditiveBlending || (x.transparent && !x.depthWrite) || x.userData?.noInk)))) { n.visible = false; hidden.push(n); }
      else if(n.isMesh){if(ms.some(masked))anyMask=true;if(authoredHullSources.has(n))anyOutline=true;}
    });
    const sm=renderer.shadowMap,was = { rt: renderer.getRenderTarget(), over: scene.overrideMaterial, bg: scene.background, col: renderer.getClearColor(new T.Color()), a: renderer.getClearAlpha(), auto: renderer.autoClear,shadowAuto:sm.autoUpdate,shadowDirty:sm.needsUpdate };
    try {
      if(anyMask||anyOutline){
        scene.overrideMaterial=null;
        scene.traverseVisible(n=>{if(n.isMesh)meshes.push([n,n.material]);});
        for(const [n,m] of meshes)n.material=Array.isArray(m)?m.map(x=>facingFor(x,used,authoredHullSources.has(n))):facingFor(m,used,authoredHullSources.has(n));
        // A depth/normal post pass must not rebuild the scene's real shadow
        // atlas using its temporary materials.
        sm.autoUpdate=false;sm.needsUpdate=false;
      }else scene.overrideMaterial=facing;
      scene.background = null; renderer.autoClear = true;
      renderer.setRenderTarget(target); renderer.setClearColor(0x8080ff, 1); renderer.clear(); renderer.render(scene, cam);
    } finally {
      if(anyMask||anyOutline){for(const [n,m] of meshes)n.material=m;sm.autoUpdate=was.shadowAuto;sm.needsUpdate=was.shadowDirty;}
      scene.overrideMaterial = was.over; scene.background = was.bg; renderer.setRenderTarget(was.rt); renderer.setClearColor(was.col, was.a); renderer.autoClear = was.auto;
      for (const n of hidden) n.visible = true;
      // Drop stale material/texture references across scenes and project opens.
      releaseFacing(used);
    }
    target.riptideAlphaMask=anyMask;target.riptideAuthoredOutline=anyOutline;return target;
  }
  function maskInkVariant(p,on,outline=false){
    const defines=p.material.defines ||= {},was=!!defines.RIPTIDE_ALPHA_MASK,wasOutline=!!defines.RIPTIDE_AUTHORED_OUTLINE;
    if(was===on&&wasOutline===outline)return;
    if(on)defines.RIPTIDE_ALPHA_MASK=1;else delete defines.RIPTIDE_ALPHA_MASK;
    if(outline)defines.RIPTIDE_AUTHORED_OUTLINE=1;else delete defines.RIPTIDE_AUTHORED_OUTLINE;
    p.material.needsUpdate=true;
  }
  function shoot({ pass: p, B, cam, o, t, W, H, renderer }) {
    const mode = modeOf(o); p.enabled = mode > 0; if (!p.enabled) {maskInkVariant(p,false);return;}
    const u = p.uniforms, ink = clamp((o.ink ?? 100) / 100, 0, 3);
    u.uMode.value = mode; u.uPx.value.set(1 / W, 1 / H); u.uSeed.value = 0; u.uStep.value = clamp(Math.min(W, H) / 1080, .5, 2);
    u.uSat.value = mode === 1 ? 1.16 : mode === 2 ? 1.08 : mode === 4 ? 1 : 1.12;
    u.uInk.value = mode === 3 ? ink * .55 : ink; u.uWidth.value = Math.max(1, Math.min(W, H) / 540) * (.6 + .4 * Math.min(ink, 2));
    const optical=World.optics?.(cam,o),dof=cam.userData.dof??o.dof??0;
    u.uFocus.value=optical?optical.focus*World.M:(cam.userData.focus??(o.focus>0?o.focus*World.M:cam.userData.d||0));
    u.uBlurCoef.value=optical?optical.previewCoefficient:clamp(dof/100,0,2)*3e-5;
    u.uPhysical.value=optical?1:0;
    if (mode >= 2 && ink > 0) { const tg = drawFacing(renderer, B.scene, cam, W, H); u.tNormal.value = tg.texture; u.tDepth.value = tg.depthTexture; u.uNear.value = cam.near; u.uFar.value = cam.far; maskInkVariant(p,mode===2&&!!(tg.riptideAlphaMask||tg.riptideAuthoredOutline),mode===2&&!!tg.riptideAuthoredOutline); }
    else {u.uInk.value = 0;maskInkVariant(p,false);}
  }
  World.filmLook = { pass, shoot };

  // ----- the light: a rim from behind and a soft fill for the animated look; flat bands for cel shading -----
  // Four deliberately flat tones with narrow smooth transitions instead of
  // a hard four-texel step. Subtle normal motion no longer creates full-band
  // single-pixel flicker, while the broad areas remain graphic and flat.
  const bands = (() => {
    const vals=new Uint8Array(256),s=(a,b,v)=>{const f=clamp((v-a)/(b-a),0,1);return f*f*(3-2*f);};
    for(let i=0;i<vals.length;i++){const x=i/255;vals[i]=Math.round(70+80*s(.239,.261,x)+65*s(.489,.511,x)+40*s(.739,.761,x));}
    const d=new T.DataTexture(vals,256,1,T.RedFormat);d.minFilter=d.magFilter=T.LinearFilter;d.needsUpdate=true;return d;
  })();
  // A cel material's actual light response, not a screen filter. Skin,
  // painted eye details, cloth and hair retain their authored palette and
  // texture but use different tonal breaks and bounded directional accents.
  // Untagged imported PBR assets get a restrained neutral profile.
  const CEL_PROFILES={
    base:{band:[.19,.67,.10,.65],shadow:[.88,.92,1.04],key:[1.025,.995,.96],acc:[.025,.91,.025,.020]},
    skin:{band:[.28,.76,.065,.60],shadow:[1.0,.865,.94],key:[1.025,.99,.95],acc:[.012,.91,.018,.041]},
    face:{band:[.32,.78,.035,.68],shadow:[.97,.91,.97],key:[1.025,1.,.97],acc:[.015,.91,.005,.035]},
    hair:{band:[.13,.58,.11,.60],shadow:[.77,.86,1.09],key:[.97,1.015,1.05],acc:[.073,.895,.032,.020],accentMix:.10},
    cloth:{band:[.17,.65,.14,.65],shadow:[.85,.91,1.04],key:[1.03,.99,.94],acc:[.016,.92,.025,.025]},
    gloss:{band:[.17,.62,.13,.58],shadow:[.88,.92,1.06],key:[1.025,1.,1.],acc:[.18,.91,.035,.012]},
    shoe:{band:[.16,.63,.13,.66],shadow:[.86,.91,1.04],key:[1.025,.99,.95],acc:[.055,.87,.025,.02]},
  };
  const CEL_LIGHT=`uniform vec4 uCelBands,uCelAcc;
uniform vec3 uCelShadow,uCelKey;
uniform float uCelAccentMix;
uniform vec3 uCelSurface;
#include <roughnessmap_pars_fragment>
varying vec3 vViewPosition;
struct ToonMaterial { vec3 diffuseColor; float roughness; };
void RE_Direct_Toon(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in ToonMaterial material,inout ReflectedLight reflectedLight){
  vec3 N=normalize(geometryNormal),L=normalize(directLight.direction),V=normalize(geometryViewDir);
  float nl=dot(N,L), aa=max(uCelAcc.w,min(.07,.70*fwidth(nl)));
  float mid=smoothstep(uCelBands.z-aa,uCelBands.z+aa,nl),lit=smoothstep(uCelBands.w-aa,uCelBands.w+aa,nl);
  vec3 ramp=mix(uCelShadow*uCelBands.x,mix(uCelShadow,uCelKey,.58)*uCelBands.y,mid);
  ramp=mix(ramp,uCelKey,lit);
  reflectedLight.directDiffuse+=ramp*directLight.color*BRDF_Lambert(material.diffuseColor);
  vec3 hv=L+V;float nh=dot(N,hv/max(length(hv),1e-5));
  // A polished dielectric highlights tightly and strongly; rough cloth
  // spreads the reflection and has a lower peak. The source roughness map
  // is sampled once when the material is assembled, not per light.
  float rough=clamp(material.roughness,.055,1.);
  float threshold=clamp(uCelAcc.y+(.45-rough)*.11,.72,.97),width=mix(.012,.058,rough);
  float spec=smoothstep(threshold-width,threshold+width,nh)*smoothstep(.05,.24,nl);
  float peak=mix(1.25,.19,rough)/.78;
  float coatRough=clamp(uCelSurface.z,.035,1.);
  float coat=smoothstep(.97-.12*coatRough,.99-.08*coatRough,nh)*uCelSurface.y*(1.-coatRough)*.025*max(nl,0.);
  float rim=smoothstep(.73,.985,1.-abs(dot(N,V)))*max(0.,nl);
  vec3 tint=mix(material.diffuseColor,vec3(.86,.91,1.),uCelAccentMix);
  reflectedLight.directSpecular+=directLight.color*(tint*(uCelAcc.x*spec*peak+uCelAcc.z*rim)+vec3(coat));
}
void RE_IndirectDiffuse_Toon(const in vec3 irradiance,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in ToonMaterial material,inout ReflectedLight reflectedLight){
  reflectedLight.indirectDiffuse+=irradiance*mix(vec3(1.),uCelShadow,.68)*BRDF_Lambert(material.diffuseColor);
}
#define RE_Direct RE_Direct_Toon
#define RE_IndirectDiffuse RE_IndirectDiffuse_Toon`;
  // VRMC_materials_mtoon 1.0 authored lighting subset. GLTFLoader
  // retains this extension on the original material, including Basic
  // fallbacks exported with KHR_materials_unlit. Authored shade, shift
  // and parametric rim are supported; unlit outlines use a separate hull.
  // Matcap, UV animation and
  // full GI remain outside this subset. Unsupported texture resources,
  // vertex-color graphs and true blend retain their previous fallback.
  // Official spec: vrm-c/vrm-specification, VRMC_materials_mtoon-1.0.
  function mtoonOf(m){
    const e=m?.userData?.gltfExtensions?.VRMC_materials_mtoon;
    const maps=World.mtoonTextures?.(m);
    if(!e||e.specVersion!=='1.0'||(e.shadeMultiplyTexture!=null&&!maps?.shade)||(e.shadingShiftTexture!=null&&!maps?.shift)||
       m.userData?.noToon||m.transparent||m.vertexColors||m.transmission>.02||!(m.isMeshStandardMaterial||m.isMeshBasicMaterial))return null;
    const a=e.shadeColorFactor??[0,0,0],shift=e.shadingShiftFactor??0,toony=e.shadingToonyFactor??.9;
    if(!Array.isArray(a)||a.length!==3||!a.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||
       !Number.isFinite(shift)||!Number.isFinite(toony)||toony<0||toony>1)return null;
    const color=e.parametricRimColorFactor??[0,0,0],power=e.parametricRimFresnelPowerFactor??5,lift=e.parametricRimLiftFactor??0,mix=e.rimLightingMixFactor??1;
    const rim=Array.isArray(color)&&color.length===3&&color.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&color.some(v=>v>0)&&
      Number.isFinite(power)&&power<=10000&&Number.isFinite(lift)&&Number.isFinite(mix)&&mix>=0&&mix<=1&&(!e.rimMultiplyTexture||maps?.rim)
      ?{color,power:Math.max(.00001,power),lift:clamp(lift,-2,2),mix}:null;
    return {shade:a,shift:clamp(shift,-2,2),toony,maps,rim};
  }
  const MTOON_LIGHT=`uniform vec3 uMtoonShade;
uniform vec2 uMtoonShiftToony;
varying vec3 vViewPosition;
struct ToonMaterial { vec3 diffuseColor; };
void RE_Direct_Toon(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in ToonMaterial material,inout ReflectedLight reflectedLight){
  float nl=dot(normalize(geometryNormal),normalize(directLight.direction));
  // MToon lighting is an independent shade and lit color with a linear
  // feather around the authored shift. A tiny derivative floor only
  // antialiases transitions narrower than a pixel.
  float feather=max(1.-uMtoonShiftToony.y,max(.0001,.5*fwidth(nl)));
  float rate=clamp((nl+uMtoonShiftToony.x+MT_SHIFT+feather)/(2.*feather),0.,1.);
  vec3 authored=mix(MT_SHADE,material.diffuseColor,rate);
  reflectedLight.directDiffuse+=directLight.color*BRDF_Lambert(authored);
}
void RE_IndirectDiffuse_Toon(const in vec3 irradiance,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in ToonMaterial material,inout ReflectedLight reflectedLight){
  // Ordinary scene environment lighting, not the full VRM GI model.
  reflectedLight.indirectDiffuse+=irradiance*BRDF_Lambert(MT_SHADE);
}
#define RE_Direct RE_Direct_Toon
#define RE_IndirectDiffuse RE_IndirectDiffuse_Toon`;
  const toonMats = new WeakMap(), celSurfaces=new WeakMap();
  const plain = m => !!mtoonOf(m) || (m && m.isMeshStandardMaterial && (m.userData?.toon || m.onBeforeCompile === T.Material.prototype.onBeforeCompile) && !m.userData?.noToon &&
    (m.userData?.toon || (!(m.transmission>.02)&&!(m.metalness>.35)&&!(m.transparent&&m.opacity<.995))));
  const profileOf=m=>CEL_PROFILES[m.userData?.toon]||CEL_PROFILES.base;
  function shadeCel(x,m){
    const authored=mtoonOf(m);
    if(authored){
      x.onBeforeCompile=sh=>{
        sh.uniforms.uMtoonShade={value:new T.Vector3(...authored.shade)};
        sh.uniforms.uMtoonShiftToony={value:new T.Vector2(authored.shift,authored.toony)};
        let vertex='',vertexBody='',fragment='',shade='uMtoonShade',shift='0.',rimMask='vec3(1.)';
        const channels=new Set();
        for(const [key,{tex,scale}] of Object.entries(authored.maps||{})){
          if(key==='rim'&&!authored.rim)continue;
          const u='uMtoon'+key,v='vMtoon'+key,uv=tex.channel?'uv'+tex.channel:'uv';
          if(tex.channel&&!channels.has(tex.channel)){
            channels.add(tex.channel);vertex+=`#ifndef USE_UV${tex.channel}\nattribute vec2 ${uv};\n#endif\n`;
          }
          vertex+=`uniform mat3 ${u}Matrix; varying vec2 ${v};\n`;
          vertexBody+=`\n${v}=(${u}Matrix*vec3(${uv},1.)).xy;`;
          fragment+=`uniform sampler2D ${u}Map; varying vec2 ${v};\n`;
          sh.uniforms[u+'Map']={value:tex};sh.uniforms[u+'Matrix']={value:tex.matrix};
          if(key==='shade')shade=`(uMtoonShade*texture2D(${u}Map,${v}).rgb)`;
          else if(key==='rim')rimMask=`texture2D(${u}Map,${v}).rgb`;
          else{fragment+='uniform float uMtoonShiftScale;\n';sh.uniforms.uMtoonShiftScale={value:scale};shift=`(texture2D(${u}Map,${v}).r*uMtoonShiftScale)`;}
        }
        if(vertex)sh.vertexShader=vertex+sh.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>'+vertexBody);
        let lighting=MTOON_LIGHT.replaceAll('MT_SHADE',shade).replaceAll('MT_SHIFT',shift);
        if(authored.rim){
          const r=authored.rim;
          sh.uniforms.uMtoonRimColor={value:new T.Vector3(...r.color)};
          sh.uniforms.uMtoonRimParams={value:new T.Vector3(r.power,r.lift,r.mix)};
          // Independent illumination, not the base/shade surface RGB. A
          // fully unlit authored rim is emission; mix=1 uses the incident
          // direct illumination including scene shadows, plus ambient.
          fragment+='uniform vec3 uMtoonRimColor,uMtoonRimParams; vec3 riptideRimLighting;\n';
          lighting=lighting.replace('reflectedLight.directDiffuse+=directLight.color*BRDF_Lambert(authored);',
            'reflectedLight.directDiffuse+=directLight.color*BRDF_Lambert(authored); riptideRimLighting+=directLight.color*RECIPROCAL_PI;')
            .replace('reflectedLight.indirectDiffuse+=irradiance*BRDF_Lambert('+shade+');',
            'reflectedLight.indirectDiffuse+=irradiance*BRDF_Lambert('+shade+'); riptideRimLighting+=irradiance*RECIPROCAL_PI;');
          sh.fragmentShader=sh.fragmentShader.replace('#include <lights_fragment_begin>','riptideRimLighting=vec3(0.);\n#include <lights_fragment_begin>')
            .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
            `float rimFacing=pow(clamp(1.-dot(normalize(geometryNormal),normalize(geometryViewDir))+uMtoonRimParams.y,0.,1.),uMtoonRimParams.x);
             vec3 rim=rimFacing*uMtoonRimColor*${rimMask}*mix(vec3(1.),riptideRimLighting,uMtoonRimParams.z);
             vec3 outgoingLight=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse+totalEmissiveRadiance+rim;`);
        }
        sh.fragmentShader=sh.fragmentShader.replace('#include <lights_toon_pars_fragment>',fragment+lighting);
      };
      const maps=authored.maps; x.customProgramCacheKey=()=> (maps?'riptide-mtoon-textures-v1:'+Object.entries(maps).map(([k,{tex}])=>k+tex.channel).join(','):'riptide-mtoon-constant-v1')+(authored.rim?':rim-v1':'');return;
    }
    const p=profileOf(m),surface={value:new T.Vector3(m.roughness??.6,m.clearcoat??0,m.clearcoatRoughness??.1)};
    celSurfaces.set(x,surface);
    x.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,{uCelBands:{value:new T.Vector4(...p.band)},uCelAcc:{value:new T.Vector4(...p.acc)},
        uCelShadow:{value:new T.Vector3(...p.shadow)},uCelKey:{value:new T.Vector3(...p.key)},uCelAccentMix:{value:p.accentMix??.27},uCelSurface:surface});
      if(x.roughnessMap){const map=x.roughnessMap;if(map.matrixAutoUpdate)map.updateMatrix();
        sh.uniforms.roughnessMap={value:map};sh.uniforms.roughnessMapTransform={value:map.matrix};}
      sh.fragmentShader=sh.fragmentShader.replace('#include <lights_toon_pars_fragment>',CEL_LIGHT)
        .replace('#include <lights_toon_fragment>',`ToonMaterial material;
          material.diffuseColor=diffuseColor.rgb;material.roughness=uCelSurface.x;
          #ifdef USE_ROUGHNESSMAP
            material.roughness*=texture2D(roughnessMap,vRoughnessMapUv).g;
          #endif`)
        .replace('reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance',
          'reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + totalEmissiveRadiance');
    };
    x.customProgramCacheKey=()=> 'riptide-cel-light-v3';
  }
  function syncCel(x,m){
    let changed=false;const authored=mtoonOf(m);
    for(const k of ['map','normalMap','normalMapType','bumpMap','roughnessMap','aoMap','lightMap','alphaMap','emissiveMap','transparent','side','vertexColors','alphaTest','alphaHash','depthWrite','flatShading']){
      const value=authored&&k==='vertexColors'?false:m[k];
      if(x[k]!==value){x[k]=value;changed=true;}
    }
    x.color.copy(m.color);if(m.emissive)x.emissive.copy(m.emissive);
    x.opacity=m.opacity;x.emissiveIntensity=m.emissiveIntensity??1;
    if(m.normalScale)x.normalScale.copy(m.normalScale);
    x.bumpScale=m.bumpScale??1;x.aoMapIntensity=m.aoMapIntensity??1;x.lightMapIntensity=m.lightMapIntensity??1;
    x.userData={...m.userData};
    celSurfaces.get(x)?.value.set(m.roughness??.6,m.clearcoat??0,m.clearcoatRoughness??.1);
    if(x.roughnessMap?.matrixAutoUpdate)x.roughnessMap.updateMatrix();
    if(changed)x.needsUpdate=true;
  }
  function toonOf(m) {
    let x = toonMats.get(m); if (x) {syncCel(x,m);return x;}
    x = new T.MeshToonMaterial({ color: m.color.clone(), map: m.map, gradientMap: bands, emissive: m.emissive?.clone()||new T.Color(0), emissiveMap: m.emissiveMap||null, emissiveIntensity: m.emissiveIntensity??1,
      alphaMap: m.alphaMap, transparent: m.transparent, opacity: m.opacity, side: m.side, vertexColors: mtoonOf(m)?false:m.vertexColors, alphaTest: m.alphaTest, depthWrite: m.depthWrite, normalMap: m.normalMap||null });
    // the glossy bits keep a spark of shine: an eye's glint is drawn on its own
    if('flatShading' in x)x.flatShading=!!m.flatShading;
    x.userData={...m.userData};x.polygonOffset=m.polygonOffset;x.polygonOffsetFactor=m.polygonOffsetFactor;x.polygonOffsetUnits=m.polygonOffsetUnits;
    // Preserve ordinary source material texture/normal/alpha sampling. The
    // geometry, joints, morph weights, skinning, and material slots are untouched.
    x.normalScale.copy(m.normalScale||new T.Vector2(1,1));x.normalMapType=m.normalMapType;x.alphaHash=m.alphaHash;x.roughnessMap=m.roughnessMap;x.bumpMap=m.bumpMap;x.bumpScale=m.bumpScale??1;x.aoMap=m.aoMap;x.aoMapIntensity=m.aoMapIntensity??1;x.lightMap=m.lightMap;x.lightMapIntensity=m.lightMapIntensity??1;
    shadeCel(x,m);
    toonMats.set(m, x); return x;
  }
  // Authored unlit MToon outline hulls. These are renderer-owned children
  // sharing the original mesh's geometry, live bones and morph weights,
  // not new scene/model objects or a postprocessed imitation of the line.
  const hulls=new WeakMap(),hullMaterials=new WeakMap();
  function outlineOf(m){
    const e=m?.userData?.gltfExtensions?.VRMC_materials_mtoon;
    if(!mtoonOf(m)||m.alphaTest>0||m.transparent||m.userData?.noInk||e.outlineWidthMultiplyTexture)return null;
    const mode=e.outlineWidthMode,width=e.outlineWidthFactor??0,color=e.outlineColorFactor??[0,0,0],mix=e.outlineLightingMixFactor??1;
    if(!['worldCoordinates','screenCoordinates'].includes(mode)||!Number.isFinite(width)||width<=0||width>(mode==='worldCoordinates'?1:.25)||
       !Array.isArray(color)||color.length!==3||!color.every(v=>Number.isFinite(v)&&v>=0&&v<=1)||
       !Number.isFinite(mix)||mix<0||mix>1||(mix!==0&&color.some(v=>v!==0)))return null;
    // A black outline multiplied by any lighting is exactly black.
    return {mode,width,color};
  }
  function hullMaterial(source,info){
    let m=hullMaterials.get(source);if(m)return m;
    const uniforms=T.UniformsUtils.clone(T.ShaderLib.basic.uniforms);
    uniforms.diffuse.value.setRGB(...info.color);uniforms.uOutlineWidth={value:info.width*(info.mode==='worldCoordinates'?World.M:1)};
    let vertex='uniform float uOutlineWidth;\n'+T.ShaderLib.basic.vertexShader
      .replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )','#if 1')
      .replace('#include <project_vertex>',`#include <project_vertex>
        // BackSide flips the shading normal. The hull extrudes along the
        // original outward normal, after skin and normal-morph deformation.
        vec3 outward=-transformedNormal/max(length(transformedNormal),1e-8);
        ${info.mode==='worldCoordinates'?`mvPosition.xyz+=outward*uOutlineWidth;
          gl_Position=projectionMatrix*mvPosition;`:`vec4 nd=projectionMatrix*vec4(outward,0.);
          vec2 tangent=nd.xy*gl_Position.w-gl_Position.xy*nd.w;
          float aspect=max(1e-6,abs(projectionMatrix[1][1]/max(abs(projectionMatrix[0][0]),1e-6)));
          vec2 screen=tangent*vec2(aspect,1.);
          screen/=max(length(screen),1e-8);
          gl_Position.xy+=screen/vec2(aspect,1.)*(2.*uOutlineWidth*gl_Position.w);`}`);
    m=new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:T.ShaderLib.basic.fragmentShader,side:T.BackSide,fog:true,depthWrite:true,depthTest:true});
    m.userData.noInk=true;m.userData.noToon=true;hullMaterials.set(source,m);return m;
  }
  function syncOutline(n,source,info){
    let hull=hulls.get(n);
    if(!info){if(hull)hull.visible=false;authoredHullSources.delete(n);return;}
    if(!hull){
      const m=hullMaterial(source,info);
      hull=n.isSkinnedMesh?new T.SkinnedMesh(n.geometry,m):new T.Mesh(n.geometry,m);
      if(n.isSkinnedMesh){hull.skeleton=n.skeleton;hull.bindMode=n.bindMode;hull.bindMatrix.copy(n.bindMatrix);hull.bindMatrixInverse.copy(n.bindMatrixInverse);}
      hull.name='Authored outline (render only)';hull.userData.mtoonOutlineHull=true;
      hull.raycast=()=>{};hull.frustumCulled=false;hull.castShadow=hull.receiveShadow=false;
      n.add(hull);hulls.set(n,hull);
    }
    hull.material=hullMaterial(source,info);hull.morphTargetInfluences=n.morphTargetInfluences;
    hull.morphTargetDictionary=n.morphTargetDictionary;hull.visible=true;authoredHullSources.add(n);
  }
  // The ordinary outdoor shadow volume spans fifty metres. A head in a
  // close anime shot may otherwise cover only a handful of shadow texels.
  // Keep the same map dimensions/memory but devote its spatial coverage to a
  // nearby character and surrounding indoor/studio set. Restore the original
  // map outside the Cel look or in landscape shots. Quantized bounds and a
  // texel-aligned light target avoid continuously scaling/sliding its grid.
  function fitAnimeShadow(B,o,cam,mode){
    const sh=B.sun?.shadow,sc=sh?.camera;if(!sc)return;
    const original=B.celShadowBase||={bounds:[sc.left,sc.right,sc.bottom,sc.top],bias:sh.bias,normalBias:sh.normalBias,radius:sh.radius};
    let half=0;
    if(mode===2 && o.render!=='native' && o.render!=='path' && (o.ground==='none'||o.ground==='floor') && B.sun.intensity>0 && B.props){
      const fov=2*Math.tan(cam.fov*Math.PI/360);
      const fit=distance=>{
        const need=Math.max(245,distance*1.3,distance*fov*Math.max(cam.aspect,1)*1.35);
        half=Math.max(half,[300,480,760,1200].find(x=>x>=need)||1200);
      };
      // A user-imported/modelled character can use the same bounded detail
      // when a real close camera explicitly focuses on its model. No need
      // to replace the imported rig or opt into a special character type.
      const camera=cam.userData.prop?World.findPart(o.objects,cam.userData.prop)?.P:null;
      const focusId=camera?.focusOn||camera?.lookAt,target=focusId?World.findPart(o.objects,focusId)?.P:null;
      const distance=+cam.userData.focusAxial||0;
      if(target&&(target.type==='model'||(target.type==='mesh'&&target.armature))&&distance>0&&distance<=550)fit(distance);
      B.props.traverse(n=>{
        if(!n.userData.toon||n.userData.toonOf==null)return;
        const found=World.findPart(o.objects,n.userData.toonOf),P=found?.P;
        if(P?.style!=='anime')return;
        const h=n.userData.toon,p=h.skull.getWorldPosition(new T.Vector3()), projected=p.clone().project(cam),
          distance=p.distanceTo(cam.position),head=2*h.B.head*h.k*World.M;
        if(projected.z>=1||Math.abs(projected.x)>1.15||Math.abs(projected.y)>1.15||distance>550||head/(Math.max(1,distance)*fov)<.12)return;
        // The camera's nearby frustum and a generous several-metre casing for
        // local static shadow casters. Never zoom a wide, distant actor shot.
        fit(distance);
      });
    }
    const bounds=half?[-half,half,-half,half]:original.bounds;
    if([sc.left,sc.right,sc.bottom,sc.top].some((v,i)=>v!==bounds[i])){
      [sc.left,sc.right,sc.bottom,sc.top]=bounds;sc.updateProjectionMatrix();sh.needsUpdate=true;
    }
    if(!half){sh.bias=original.bias;sh.normalBias=original.normalBias;sh.radius=original.radius;return;}
    // A bias tuned for a fifty-metre map pushes a centimetre-wide nose
    // shadow away from the face. Express both slope/constant offsets in the
    // new texel scale while leaving the original settings on other shots.
    const texel=2*half/Math.max(1,sh.mapSize.x);
    sh.bias=-Math.max(.00018,3*texel/(sc.far-sc.near));sh.normalBias=Math.max(1.4,texel*1.7);sh.radius=3;
    sh.updateMatrices(B.sun);
    const right=new T.Vector3().setFromMatrixColumn(sc.matrixWorld,0).normalize(), up=new T.Vector3().setFromMatrixColumn(sc.matrixWorld,1).normalize(), target=B.sun.target.position,
      step=2*half/Math.max(1,sh.mapSize.x),x=target.dot(right),y=target.dot(up);
    const delta=right.multiplyScalar(Math.round(x/step)*step-x).add(up.multiplyScalar(Math.round(y/step)*step-y));
    B.sun.position.add(delta);target.add(delta);B.sun.target.updateMatrixWorld(true);B.sun.updateMatrixWorld(true);sh.updateMatrices(B.sun);
  }
  World.stageHooks.push(({ B, o, cam }) => {
    const mode = modeOf(o), scene = B.scene;
    fitAnimeShadow(B,o,cam,mode);
    // cel shading: every plain surface drawn in bands; put back as it was when the look changes
    const outlineItems=[];
    scene.traverse(n => {
      if (!n.isMesh||n.userData.mtoonOutlineHull) return;
      // Curved pigment patches are drawn detail on a continuous face, not
      // floating objects that should cast millimetre-scale shadow-map acne.
      if(n.userData.animePigment)n.castShadow=false;
      if (mode === 2 && o.render !== 'native') {
        const was = n.userData.preToon || n.material, ms = Array.isArray(was) ? was : [was];
        // glTF primitive meshes normally each have their own material. Do
        // not invent hulls for mixed-material slots, instances or cards.
        const info=o.render!=='path'&&!n.isInstancedMesh&&!Array.isArray(was)&&n.geometry?.attributes.normal?outlineOf(was):null;
        outlineItems.push([n,was,info]);
        if (!ms.some(plain)) return;
        n.userData.preToon = was; n.material = Array.isArray(was) ? was.map(m => plain(m) ? toonOf(m) : m) : toonOf(was);
      } else {if(n.userData.preToon){n.material=n.userData.preToon;delete n.userData.preToon;}outlineItems.push([n,null,null]);}
    });
    for(const item of outlineItems)syncOutline(...item);
    // the animated feature: a soft cool fill from beside the camera, more light bouncing about (the shade never goes
    // black), and the characters' rim of light from behind (toon.js)
    let L = B.filmLights;
    if (mode === 1) {
      if (!L) { const fill = new T.DirectionalLight(0xffffff, 0); fill.castShadow = false; scene.add(fill, fill.target); L = B.filmLights = { fill }; }
      const fwd = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
      const side = new T.Vector3(-fwd.z, 0, fwd.x);
      L.fill.position.copy(cam.position).addScaledVector(side, 1500).add(new T.Vector3(0, 900, 0)); L.fill.target.position.copy(cam.position).addScaledVector(fwd, 600);
      L.fill.color.copy(B.hemi.color).lerp(new T.Color(.75, .85, 1), .5); L.fill.intensity = .35 + .1 * B.sun.intensity; L.fill.visible = true;
      B.hemi.intensity *= 1.35;
    } else if (L) L.fill.visible = false;
    const R = World.toonRim;
    if (R) {
      R.uRim.value = mode === 1 ? clamp((o.rim ?? 60) / 100, 0, 3) * (.6 + .25 * B.sun.intensity) : 0;
      R.uRimCol.value.copy(B.sun.color).lerp(new T.Color(1, .96, .9), .4);
      // from behind and above what the camera sees, in the camera's own space
      R.uRimDir.value.set(.25, .75, -.6).normalize();
    }
  });

  return { MODES };
})();
