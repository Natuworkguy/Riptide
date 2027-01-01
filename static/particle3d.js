// Advanced, local-space particle emitter for the existing World Effect prop.
// No stepping from previous frames: samples derive from birth time and seed.
const Particle3D = (() => {
  const T = window.RiptideThree, M = World.M, LIMIT = 2048, cache = new Map();
  const num=(v,d,lo,hi)=>Number.isFinite(+v)&&v!==null&&v!==''?Math.min(hi,Math.max(lo,+v)):d;
  const rgb=(v,d)=>/^#[0-9a-f]{6}$/i.test(v)?v:d;
  const DEFAULTS={emitter:'point',emitWidth:1,emitHeight:1,emitDepth:1,emitRate:100,emitBurst:0,emitStart:0,emitStop:0,emitLife:3,emitSeed:1,
    emitSpeed:1.4,emitSpread:45,emitGravity:-.2,emitDrag:.4,emitWind:.3,emitSize:.07,emitEndSize:.03,emitAlpha:.85,emitFadeIn:8,emitFadeOut:55,
    emitColor:'#ffdf85',emitEndColor:'#e45420',emitBlend:'add',emitLimit:1024};
  const PRESETS={
    embers:{...DEFAULTS},
    sparks:{...DEFAULTS,emitRate:145,emitBurst:30,emitLife:1.2,emitSpeed:4,emitSpread:65,emitGravity:-7,emitDrag:.22,emitSize:.045,emitEndSize:.008},
    dust:{...DEFAULTS,emitter:'box',emitWidth:4,emitHeight:3,emitDepth:4,emitRate:60,emitLife:6,emitSpeed:.12,emitSpread:180,emitGravity:0,emitWind:.08,emitSize:.025,emitEndSize:.045,emitAlpha:.65,emitBlend:'normal',emitColor:'#fff2cf',emitEndColor:'#c8ad88'},
    smoke:{...DEFAULTS,emitter:'sphere',emitWidth:.45,emitHeight:.18,emitDepth:.45,emitRate:35,emitLife:5,emitSpeed:.8,emitGravity:.04,emitSize:.2,emitEndSize:1.5,emitAlpha:.12,emitFadeIn:15,emitFadeOut:90,emitBlend:'normal',emitColor:'#bfc2c5',emitEndColor:'#5b6470'},
    mist:{...DEFAULTS,emitter:'box',emitWidth:5,emitHeight:.5,emitDepth:4,emitRate:24,emitLife:8,emitSpeed:.12,emitSpread:180,emitGravity:0,emitWind:.4,emitSize:.6,emitEndSize:1.9,emitAlpha:.055,emitFadeIn:25,emitFadeOut:85,emitBlend:'normal',emitColor:'#b7d1df',emitEndColor:'#92acbd'},
    snow:{...DEFAULTS,emitter:'box',emitWidth:8,emitHeight:2,emitDepth:8,emitRate:100,emitLife:10,emitSpeed:.4,emitSpread:180,emitGravity:-.13,emitDrag:.1,emitWind:.25,emitSize:.045,emitEndSize:.025,emitAlpha:.9,emitBlend:'normal',emitColor:'#ffffff',emitEndColor:'#d2e5ff'}
  };
  // Stable integer hash, independent of array order and render history.
  function rand(seed,id,k){let h=Math.imul(id^Math.imul(seed,0x9e3779b1),0x85ebca6b)^Math.imul(k+31,0xc2b2ae35);h=Math.imul(h^(h>>>15),0x2c1b3c6d);return ((h^(h>>>12))>>>0)/4294967296;}
  function config(P,t){
    const r=(k,lo,hi)=>num(World.keyed(P,k,t,P[k]??DEFAULTS[k]),DEFAULTS[k],lo,hi);
    return {shape:['point','box','sphere'].includes(P.emitter)?P.emitter:'point',
      width:r('emitWidth',0,1000),height:r('emitHeight',0,1000),depth:r('emitDepth',0,1000),rate:r('emitRate',0,2000),burst:Math.floor(r('emitBurst',0,LIMIT)),
      start:r('emitStart',0,100000),stop:r('emitStop',0,100000),life:r('emitLife',.05,120),seed:Math.round(r('emitSeed',-2147483648,2147483647)),
      speed:r('emitSpeed',0,1000),spread:r('emitSpread',0,180)*Math.PI/180,gravity:r('emitGravity',-1000,1000),drag:r('emitDrag',0,100),wind:r('emitWind',-1000,1000),
      size:r('emitSize',.001,30),endSize:r('emitEndSize',0,30),alpha:r('emitAlpha',0,1),fi:r('emitFadeIn',0,100)/100,fo:r('emitFadeOut',0,100)/100,
      color:rgb(P.emitColor,DEFAULTS.emitColor),endColor:rgb(P.emitEndColor,DEFAULTS.emitEndColor),add:P.emitBlend!=='normal',limit:Math.floor(r('emitLimit',1,LIMIT))};
  }
  function sample(C,id,age){
    const r=k=>rand(C.seed,id,k), life=C.life*(.75+r(1)*.5);
    if(age<0||age>=life)return null;
    let x=0,y=0,z=0;
    if(C.shape==='box'){x=(r(2)-.5)*C.width;y=(r(3)-.5)*C.height;z=(r(4)-.5)*C.depth;}
    if(C.shape==='sphere'){const h=r(3)*2-1,a=r(4)*Math.PI*2,R=Math.cbrt(r(2))*.5,L=Math.sqrt(1-h*h);x=Math.cos(a)*L*R*C.width;y=h*R*C.height;z=Math.sin(a)*L*R*C.depth;}
    const h=1-r(5)*(1-Math.cos(C.spread)),a=r(6)*Math.PI*2,L=Math.sqrt(Math.max(0,1-h*h)),sp=C.speed*(.6+.8*r(7));
    const vx=Math.cos(a)*L*sp,vy=h*sp,vz=Math.sin(a)*L*sp;
    const k=C.drag,f=k>.0001?-Math.expm1(-k*age)/k:age;
    x+=vx*f+C.wind*age; y+=vy*f+(k>.0001?C.gravity/k*(age-f):.5*C.gravity*age*age);z+=vz*f;
    const u=age/life,size=(C.size*(1-u)+C.endSize*u)*(.65+.7*r(8));
    const alpha=C.alpha*(C.fi===0?1:Math.min(1,u/C.fi))*(C.fo===0?1:Math.min(1,(1-u)/C.fo));
    return [x,y,z,size,alpha,u];
  }
  function alive(C,t){
    const time=t-C.start, out=[];
    if(!Number.isFinite(time)||time<0||time>1e8)return out;
    // Rate and lifetime are emitter-level constants. Bounded candidate loop even for corrupt imported data.
    for(let i=0;i<C.burst&&out.length<C.limit;i++){const p=sample(C,-1-i,time);if(p)out.push(p);}
    if(C.rate>0){const first=Math.max(0,Math.ceil((time-C.life*1.25)*C.rate)),last=Math.floor(Math.min(time,C.stop>0?C.stop-1e-8:time)*C.rate);
      for(let i=Math.max(first,last-C.limit+1);i<=last&&out.length<C.limit;i++){const p=sample(C,i,time-i/C.rate);if(p)out.push(p);}}
    return out;
  }
  function build(P,t){
    const C=config(P,t), id=P.id||'emitter';let B=cache.get(id);
    if(!B){
      const geo=new T.BufferGeometry();
      for(const [name,n] of [['position',3],['aDatum',3]])geo.setAttribute(name,new T.BufferAttribute(new Float32Array(LIMIT*n),n).setUsage(T.DynamicDrawUsage));
      const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uPx:{value:800},uColor:{value:new T.Color()},uEnd:{value:new T.Color()}},
        vertexShader:`attribute vec3 aDatum;uniform float uPx;uniform vec3 uColor,uEnd;varying vec4 vTint;
          void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(aDatum.x*uPx/max(1.,-p.z),1.,128.);vTint=vec4(mix(uColor,uEnd,aDatum.z),aDatum.y);}`,
        fragmentShader:`varying vec4 vTint;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>=1.)discard;float a=pow(1.-d*d,2.);gl_FragColor=vec4(vTint.rgb,vTint.a*a);}`});
      const pts=new T.Points(geo,mat);pts.frustumCulled=false;pts.userData.fxMat=mat;pts.userData.nativeParticles=true;B={geo,mat,pts};cache.set(id,B);
      if(cache.size>64){const key=cache.keys().next().value,old=cache.get(key);cache.delete(key);old.geo.dispose();old.mat.dispose();}
    }
    const ps=alive(C,t), pos=B.geo.attributes.position,dat=B.geo.attributes.aDatum;
    for(let i=0;i<ps.length;i++){const p=ps[i];pos.setXYZ(i,p[0]*M,p[1]*M,p[2]*M);dat.setXYZ(i,p[3]*M,p[4],p[5]);}
    pos.needsUpdate=dat.needsUpdate=true;B.geo.setDrawRange(0,ps.length);B.mat.uniforms.uColor.value.set(C.color);B.mat.uniforms.uEnd.value.set(C.endColor);
    const blend=C.add?T.AdditiveBlending:T.NormalBlending;if(B.mat.blending!==blend){B.mat.blending=blend;B.mat.needsUpdate=true;}
    return B.pts;
  }
  const fields=[['emitWidth','Width m',.1,0,1000],['emitHeight','Height m',.1,0,1000],['emitDepth','Depth m',.1,0,1000],['emitRate','Rate /s',1,0,2000],['emitBurst','Burst',1,0,LIMIT],['emitStart','Start s',.1,0,100000],['emitStop','Emit for s (0 = continuous)',.1,0,100000],['emitLife','Life s',.1,.05,120],['emitSeed','Seed',1,-2147483648,2147483647],['emitSpeed','Speed m/s',.1,0,1000],['emitSpread','Cone half-angle °',1,0,180],['emitGravity','Gravity m/s²',.1,-1000,1000],['emitDrag','Drag /s',.1,0,100],['emitWind','Wind m/s',.1,-1000,1000],['emitSize','Birth size m',.01,.001,30],['emitEndSize','End size m',.01,0,30],['emitAlpha','Opacity',.01,0,1],['emitFadeIn','Fade in %',1,0,100],['emitFadeOut','Fade out %',1,0,100],['emitLimit','Particle budget',1,1,LIMIT]];
  const keyable=new Set(['emitSize','emitEndSize','emitAlpha']);
  const currentTime=()=>SceneEd.layer?World.worldTime(SceneEd.layer,time):0;
  function inspector(P){
    const t=currentTime(),opts=(name,items,def)=>`<select data-k="${name}">${items.map(([k,l])=>`<option value="${k}" ${(P[name]||def)===k?'selected':''}>${l}</option>`).join('')}</select>`;
    return `<div class="hd">Particle emitter</div><label class="f"><span>Shape</span>${opts('emitter',[['point','Point'],['box','Box'],['sphere','Sphere / ellipsoid']],'point')}</label>
      <div class="acts">${Object.keys(PRESETS).map(k=>`<button class="tb small" data-emit-preset="${k}">${k[0].toUpperCase()+k.slice(1)}</button>`).join('')}</div>
      ${fields.filter(([k])=>!['emitWidth','emitHeight','emitDepth'].includes(k)||(P.emitter||'point')!=='point').map(([k,label,step,min,max])=>{
        const v=num(World.keyed(P,k,t,P[k]??DEFAULTS[k]),DEFAULTS[k],min,max),ks=P.keys?.[k]||[];
        return `<label class="f"><span>${label}</span><input type="number" step="${step}" min="${min}" max="${max}" ${keyable.has(k)?'data-emit-value':'data-k'}="${k}" value="${+v.toFixed(3)}">${keyable.has(k)?`<button class="key ${ks.some(x=>Math.abs(x.t-t)<.005)?'here':''}" data-emit-key="${k}" title="Toggle key at playhead">◆</button>`:''}</label>`;}).join('')}
      <label class="f"><span>Birth colour</span><input type="color" data-k="emitColor" value="${rgb(P.emitColor,DEFAULTS.emitColor)}"></label>
      <label class="f"><span>End colour</span><input type="color" data-k="emitEndColor" value="${rgb(P.emitEndColor,DEFAULTS.emitEndColor)}"></label>
      <label class="f"><span>Blend</span>${opts('emitBlend',[['add','Additive glow'],['normal','Soft opacity']],'add')}</label>
      <p class="note">Scrub any time. Birth timing and local trajectories are deterministic; ◆ animates visual size and opacity. A moving emitter carries its particles with it.</p>`;
  }
  function click(b){const P=SceneEd.selected;if(P?.kind!=='emitter')return false;
    const k=b.dataset.emitPreset;if(k&&PRESETS[k]){Object.assign(P,PRESETS[k]);if(P.keys)for(const k of keyable)delete P.keys[k];SceneEd.record();SceneEd.refreshUI();return true;}
    const prop=b.dataset.emitKey;if(!keyable.has(prop))return false;const t=+currentTime().toFixed(3),v=World.keyed(P,prop,t,P[prop]??DEFAULTS[prop]);P.keys||={};const ks=P.keys[prop]||=[];const i=ks.findIndex(k=>Math.abs(k.t-t)<.005);
    if(i>=0)ks.splice(i,1);else {ks.push({t,v,ease:'easeInOut'});ks.sort((a,b)=>a.t-b.t);}SceneEd.record();SceneEd.refreshUI();return true;}
  function input(i,P){const prop=i.dataset.emitValue;if(P?.kind!=='emitter'||!keyable.has(prop)||!Number.isFinite(+i.value))return false;const f=fields.find(x=>x[0]===prop),v=num(i.value,DEFAULTS[prop],f[3],f[4]),ks=P.keys?.[prop];
    if(ks?.length){const t=+currentTime().toFixed(3),k=ks.find(x=>Math.abs(x.t-t)<.005);if(k)k.v=v;else{ks.push({t,v,ease:'easeInOut'});ks.sort((a,b)=>a.t-b.t);}}else P[prop]=v;return true;}
  function nativeRows(roots,eye){
    const rows=[],p=new T.Vector3(),col=new T.Color();
    for(const root of roots){root.updateMatrixWorld(true);root.traverseVisible(n=>{
      if(!n.userData.nativeParticles||rows.length>=8192)return;
      const pos=n.geometry.attributes.position, d=n.geometry.attributes.aDatum, u=n.material.uniforms;
      for(let i=0;i<n.geometry.drawRange.count&&rows.length<8192;i++){
        if(d.getY(i)<=.003)continue;
        p.fromBufferAttribute(pos,i).applyMatrix4(n.matrixWorld).divideScalar(M);p.y+=eye;
        col.copy(u.uColor.value).lerp(u.uEnd.value,d.getZ(i));
        rows.push([p.x,p.y,p.z,d.getX(i)/M,d.getY(i),col.r,col.g,col.b,n.material.blending===T.AdditiveBlending?1:0]);
      }
    });}
    return rows;
  }
  return {DEFAULTS,PRESETS,config,sample,alive,build,inspector,click,input,nativeRows};
})();
