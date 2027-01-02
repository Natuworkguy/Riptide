// Glacial valley, in metres. Real geometry and physically lit surfaces, not a video background.
// The near part of the grid has centimetre-scale spacing; the mountains farther out use wider cells.
// native/glacier.py mirrors the deterministic height and colour formulas for the final renderer.
(() => {
  const T = window.RiptideThree; if (!T || typeof World === 'undefined') return;
  const M = World.M, N = 384, clamp = (x,a,b) => Math.max(a,Math.min(b,x)),
    number=(v,d)=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(+v)?+v:d,
    mix=(a,b,t)=>a+(b-a)*t, sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
  function hash(x,y) { let h=Math.imul(x|0,374761393)+Math.imul(y|0,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296; }
  function noise(x,y) { const i=Math.floor(x),j=Math.floor(y),u=sm(0,1,x-i),v=sm(0,1,y-j);return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v); }
  function fbm(x,y,n=5) {let s=0,w=0,a=.5;for(let i=0;i<n;i++){s+=a*noise(x,y);w+=a;a*=.5;x*=2.03;y*=2.03;}return s/w;}
  // Surveyed mountains: a local 12 km elevation sample from the public-domain
  // USGS 3DEP tile. Keep it separate from the editable, fictional close ice.
  let survey=null;const relief=window.RiptideGlacierRelief;
  if(relief?.n===257&&relief?.span===6000&&typeof relief.base64==='string'){
    const raw=atob(relief.base64);if(raw.length===relief.n**2*2){
      survey=new Int16Array(relief.n**2);for(let i=0;i<survey.length;i++){const v=raw.charCodeAt(i*2)|raw.charCodeAt(i*2+1)<<8;survey[i]=(v<<16)>>16;}
    }
  }
  function surveyedHeight(x,z){
    if(!survey)return 0;
    const n=relief.n,s=relief.span,u=clamp((x/s+1)*(n-1)/2,0,n-1),v=clamp((z/s+1)*(n-1)/2,0,n-1);
    const i=Math.min(n-2,Math.floor(u)),j=Math.min(n-2,Math.floor(v)),f=u-i,g=v-j;
    return mix(mix(survey[j*n+i],survey[j*n+i+1],f),mix(survey[(j+1)*n+i],survey[(j+1)*n+i+1],f),g)*relief.unit;
  }
  const surveyed=o=>o.glacierRelief==='surveyed'&&!!survey;
  const ridge=(x,z)=>1-Math.abs(noise(x,z)*2-1);
  // Warped transverse fractures: softened narrow troughs separated by uneven blocks of blue ice.
  function fracture(x,z) {
    const f=z*.69+x*.21+(fbm(x*.28+8,z*.24,4)-.5)*4.4+Math.sin(x*.34)*.45;
    return 1-sm(.018,.16,Math.abs(Math.sin(f*Math.PI)));
  }
  function height(x,z,o={}) {
    const d=-z, centre=9*Math.sin(z*.008), across=Math.abs(x-centre);
    const broad=36*Math.tanh(d/90)+.09*d;
    const wing=sm(18,220,across), far=sm(45,310,Math.hypot(x,z));
    const mass=.25+.75*sm(.26,.78,fbm(x*.0019+11,z*.0016-3,4));
    const ar= ridge(x*.0044+(fbm(x*.0018,z*.0018)-.5)*2,z*.0052+7);
    const peaks=clamp(number(o.peaks,900),0,2500);
    const strata=ridge(x*.018+9,z*.023-4), ribs=ridge(x*.059,z*.061+13);
    const rockHeight=peaks*wing*far*mass*(.16+.57*ar**1.5+.15*strata**2+.06*ribs**2+.06*fbm(x*.025,z*.023));
    const chipped=ridge(x*1.8+fbm(x*.9,z*.9)*1.3,z*1.6+8);
    const ice=(fbm(x*.31,z*.28,5)-.5)*1.2+(fbm(x*1.55+5,z*1.35,5)-.5)*.7
      + (chipped**4-.35)*.30+(fbm(x*5.4+7,z*5.1,3)-.5)*.10
      - fracture(x,z)*(.16+.65*fbm(x*.16,z*.2));
    const old=broad+rockHeight+ice*(1-sm(40,105,across))+(fbm(x*.045,z*.045,4)-.5)*5*wing;
    if(!surveyed(o))return old;
    const r=Math.hypot(x,z), real=surveyedHeight(x,z)*peaks/930;
    // Preserve contact with the close camera keys, taper into surveyed terrain;
    // detail finer than the DEM is explicitly synthetic geological relief.
    const blend=sm(20,145,r),fine=(fbm(x*.017,z*.018,5)-.5)*6+ (ridge(x*.053,z*.047)**3-.3)*3;
    return mix(old,real+fine*sm(60,220,r),blend);
  }
  function tint(x,y,z,up,o,palette,c,rk,masks=null,at=0) {
    const across=Math.abs(x-9*Math.sin(z*.008)),patch=fbm(x*.85+5,z*.72+11,5),r=Math.hypot(x,z);
    const ridgeSnow=sm(.46,.69,up)*sm(0,1,patch*1.8);
    const snow=sm(.36,.73,patch)*(1-sm(.52,.82,1-up));
    const high=sm(120,550,y+(50-number(o.snow,60))*5),f=fracture(x,z);
    const rock=surveyed(o)?sm(25,140,r)*sm(.69,.25,up):sm(18,85,across);
    const snowy=clamp(snow*(1-f)*.9+high*.22,0,1),rockSnow=high*ridgeSnow;
    const extra=surveyed(o)?sm(25,130,r)*sm(.48,.86,up)*(.65+.35*high):0;
    const dirt=sm(.35,.50,1-up)*sm(.4,.67,fbm(x*1.6+18,z*1.8,4))*.65*(1-sm(18,90,across));
    c.copy(palette.deep).lerp(palette.ice,sm(.19,.6,patch));
    c.lerp(palette.white,snowy);c.lerp(rk.copy(palette.stone).lerp(palette.lightStone,patch).lerp(palette.white,rockSnow),rock);
    c.lerp(palette.white,extra);c.lerp(palette.dirt,dirt);
    c.multiplyScalar((1-f*.46*(1-sm(18,90,across)))*(.83+.34*fbm(x*5.6,z*5.2,3)));
    if(masks){masks[at]=(1-snowy)*(1-rock)*(1-extra)*(1-dirt);masks[at+1]=((snowy*(1-rock)+rock*rockSnow)*(1-extra)+extra)*(1-dirt);masks[at+2]=rock*(1-rockSnow)*(1-extra)*(1-dirt)+dirt;}
    return c;
  }
  const spread=(u,s,near)=>{const a=Math.abs(u),q=Math.max(0,(a-.6)/.4);
    return Math.sign(u)*(a<=.6?near*a/.6:near+(s-near)*(.02*q+.98*q*q));};
  let bump;
  function bumpMap() {
    if(bump)return bump;
    const n=256,data=new Uint8Array(n*n*4);
    // Tileable lattice noise (not a repeating sine grating): tiny pits and
    // grains continue across the UV seam without a directional band pattern.
    const loopNoise=(x,y,c)=>{
      x*=c/n;y*=c/n;const i=Math.floor(x),j=Math.floor(y),u=sm(0,1,x-i),v=sm(0,1,y-j);
      const h=(a,b)=>hash((a+c)%c+c*19,(b+c)%c+c*11);
      return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v);
    };
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const v=.31*loopNoise(x,y,13)+.29*loopNoise(x,y,29)+.24*loopNoise(x,y,61)+.16*loopNoise(x,y,119);
      const i=(y*n+x)*4;data[i]=data[i+1]=data[i+2]=Math.round(clamp(v,0,1)*255);data[i+3]=255;
    }
    bump=new T.DataTexture(data,n,n);bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.minFilter=T.LinearMipmapLinearFilter;bump.magFilter=T.LinearFilter;bump.generateMipmaps=true;bump.needsUpdate=true;return bump;
  }
  let photoTile;
  function photoTexture(){
    const p=window.RiptideGlacierTexture;
    if(photoTile)return photoTile;
    if(!p||p.n!==256||typeof p.base64!=='string')return null;
    const raw=atob(p.base64);if(raw.length!==p.n*p.n*3)return null;
    const data=new Uint8Array(p.n*p.n*4);
    for(let j=0;j<p.n*p.n;j++){data[j*4]=raw.charCodeAt(j*3);data[j*4+1]=raw.charCodeAt(j*3+1);data[j*4+2]=raw.charCodeAt(j*3+2);data[j*4+3]=255;}
    photoTile=new T.DataTexture(data,p.n,p.n);photoTile.wrapS=photoTile.wrapT=T.RepeatWrapping;
    photoTile.minFilter=T.LinearMipmapLinearFilter;photoTile.magFilter=T.LinearFilter;photoTile.generateMipmaps=true;
    photoTile.anisotropy=8;photoTile.needsUpdate=true;return photoTile;
  }
  let photoColorTile;
  function subtlePhoto(photo){
    if(photoColorTile)return photoColorTile;
    const src=photo.image.data,n=photo.image.width,pixels=new Uint8Array(src.length);
    for(let i=0;i<src.length;i+=4){
      const v=199+Math.round(.22*(.2126*src[i]+.7152*src[i+1]+.0722*src[i+2]));
      pixels[i]=pixels[i+1]=pixels[i+2]=v;pixels[i+3]=255;
    }
    const tex=new T.DataTexture(pixels,n,n);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.minFilter=T.LinearMipmapLinearFilter;
    tex.magFilter=T.LinearFilter;tex.generateMipmaps=true;tex.anisotropy=8;tex.needsUpdate=true;
    return photoColorTile=tex;
  }
  function build(o) {
    const g=new T.PlaneGeometry(1,1,N,N);g.rotateX(-Math.PI/2);
    const p=g.attributes.position,uv=g.attributes.uv,col=new Float32Array(p.count*3),weights=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const span=surveyed(o)?5950:820,depth=surveyed(o)?5950:1200;
      const x=spread(p.getX(i)*2,span,12),z=1+spread(p.getZ(i)*2,depth,18);
      p.setXYZ(i,x*M,height(x,z,o)*M,z*M);uv.setXY(i,x*2,z*2);
    }
    g.computeVertexNormals();
    const palette={deep:new T.Color('#28536d'),ice:new T.Color(o.groundColor||'#87b1c5'),white:new T.Color('#d3e3ed'),stone:new T.Color('#565e67'),lightStone:new T.Color('#89919a'),dirt:new T.Color('#43565f')};
    const n=g.attributes.normal,c=new T.Color(),rk=new T.Color();
    for(let i=0;i<p.count;i++){
      tint(p.getX(i)/M,p.getY(i)/M,p.getZ(i)/M,n.getY(i),o,palette,c,rk,weights,i*3);col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b;
    }
    g.setAttribute('color',new T.BufferAttribute(col,3));
    // Sort quads into three material batches, rather than thousands of
    // tiny draw calls where ice, powder and exposed rock meet.
    const old=g.index.array,quads=old.length/6,classes=new Uint8Array(quads),counts=[0,0,0];
    for(let i=0;i<quads;i++){
      const a=old[i*6]*3,b=old[i*6+1]*3,d=old[i*6+2]*3,e=old[i*6+4]*3;
      let kind=0,best=-1;
      for(let k=0;k<3;k++){const v=weights[a+k]+weights[b+k]+weights[d+k]+weights[e+k];if(v>best){best=v;kind=k}}
      classes[i]=kind;counts[kind]+=6;
    }
    const offsets=[0,counts[0],counts[0]+counts[1]],cursor=offsets.slice(),index=new Uint32Array(old.length);
    for(let i=0;i<quads;i++){const k=classes[i],pos=cursor[k];for(let j=0;j<6;j++)index[pos+j]=old[i*6+j];cursor[k]+=6;}
    g.setIndex(new T.BufferAttribute(index,1));g.clearGroups();
    for(let i=0;i<3;i++)if(counts[i])g.addGroup(offsets[i],counts[i],i);
    const photo=surveyed(o)?photoTexture():null,noise=bumpMap();
    const materials=[
      new T.MeshPhysicalMaterial({vertexColors:true,roughness:.27,metalness:0,ior:1.31,specularIntensity:.96,map:photo?subtlePhoto(photo):null,roughnessMap:photo,bumpMap:photo||noise,bumpScale:.9}),
      new T.MeshPhysicalMaterial({vertexColors:true,roughness:.90,metalness:0,ior:1.31,specularIntensity:.74,bumpMap:noise,bumpScale:.30}),
      new T.MeshPhysicalMaterial({vertexColors:true,roughness:.75,metalness:0,ior:1.52,specularIntensity:.74,bumpMap:noise,bumpScale:1.7})
    ];
    materials[0].name='Bare blue ice';materials[1].name='Granular snow';materials[2].name='Exposed rock';
    const mesh=new T.Mesh(g,materials);mesh.userData.materialCounts=counts;
    mesh.name='Glacier and mountain valley';mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;return mesh;
  }
  World.heights=World.heights||{};World.heights.glacier=height;
  World.stageHooks.push(({B,o,ground})=>{
    const key=o.ground==='glacier'?[o.peaks,o.snow,o.groundColor,o.glacierRelief].join('|'):null;
    const ice=World.rebuild(B,'glacierGround',key,()=>build(o));if(ice)ice.position.y=ground;
  });
  // The camera is a real editable scene camera: all position and aim keys are on the timeline.
  const p={ground:'glacier',glacierRelief:'surveyed',groundColor:'#8aa6b8',peaks:930,snow:55,sky:'day',sunEl:24,sunAz:65,sunPower:95,
    clouds:70,fog:.6,haze:5,hazeFall:600,hazeGlow:55,eye:1.7,filmResponse:'agx',exposure:.18,bloom:4,grain:12,fringe:1,
    lens:20,dof:0,ao:25,render:'preview',samples:64,letterbox:'none',shutter:90,pov:false};
  const at=(x,z)=>[x,height(x,z,p)+1.75,z];
  World.PRESETS.glacier={label:'Glacier ascent',hint:'Blue ice fractures, a glacial valley and a handheld climb from close ice to distant peaks',p,
    objects:d=>[
      {id:'glacier-camera',name:'Climb camera',type:'camera',at:at(0,7),lens:20,shake:18,lookAt:'glacier-aim',
        keys:{at:[{t:0,v:at(0,7),ease:'linear'},{t:d*.28,v:at(.22,4),ease:'linear'},{t:d*.58,v:at(-.1,1),ease:'linear'},{t:d,v:at(.15,-4)}]}},
      {id:'glacier-aim',name:'Camera aim',type:'group',hidden:true,at:[0,height(0,5.8,p),5.8],
        keys:{at:[{t:0,v:[0,height(0,5.8,p),5.8],ease:'sineInOut'},{t:d*.30,v:[0,height(0,-2,p),-2],ease:'sineInOut'},{t:d*.65,v:[-4,22,-60],ease:'sineInOut'},{t:d,v:[0,750,-1800]}]}}
    ]};
  World.glacier={height,build,fracture,surveyedHeight};
})();
