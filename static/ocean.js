// Shared numerical ocean spectrum for browser path geometry. Native mirrors
// these directional components in native/ocean.py; raster preview uses the GLSL
// version in world3d. Surface is open-water scattering, not a fluid solver.
const OceanSpectrum=(()=>{
  const waves=[[0.96727077,0.25374643,43.29679,0.46978967,0,0.61714099],[0.78848263,0.61505702,52.112935,0.59562619,0,5.0753173],[0.74729194,0.66449587,58.36422,0.36073135,0,5.38165347],[0.62374675,-0.78162651,34.986869,0.34674952,0,2.92983422],[0.72332276,-0.69051009,40.234746,0.43962885,0,2.87414959],[0.93101338,-0.36498504,47.459626,0.26625409,0,6.05937659],[0.95017602,0.31171385,27.514533,0.29529636,0,5.02343539],[0.93807469,0.34643307,32.120041,0.3743936,0,4.20035935],[0.81199733,0.58366115,36.778318,0.22674542,0,2.4805675],[0.49265678,0.87022371,21.107364,0.22818355,0,5.29738163],[0.34257513,0.93949043,24.144803,0.28930415,0,0.30450123],[0.12461233,0.99220551,26.959666,0.17521237,0,3.29782156],[0.95089409,-0.30951643,16.622246,0.19462715,0,5.26028168],[0.99956902,-0.02935591,19.0138,0.24675942,0,4.84834524],[0.99228105,0.12400937,21.506284,0.14944585,0,3.46149064],[0.88317998,0.46903425,11.830936,0.16107074,0,1.62786167],[0.69839089,0.71571654,14.190385,0.20421469,0,1.14756329],[0.47659896,0.87912083,16.335883,0.12367932,0,3.43968064],[0.42320571,-0.90603363,9.344856,0.1409369,0,2.68204325],[0.68303478,-0.73038585,10.770435,0.17868786,0,1.1360636],[0.80907419,-0.58770653,12.58263,0.10821941,0,3.65836218],[0.99986124,-0.01665864,7.454139,0.1073805,0,1.36965566],[0.95749898,0.28843665,8.352947,0.13614313,0,0.27956936],[0.93144162,0.36389079,9.695976,0.08245288,0,5.55620575],[0.10387475,0.99459039,5.688919,0.08724665,0,2.80049233],[-0.2856175,0.9583437,6.707194,0.11061629,0,4.43154552],[-0.38465887,0.9230588,7.654518,0.06699297,0,3.8245357],[0.99538279,-0.09598486,4.530141,0.11274952,1,4.45910485],[0.97402033,0.22646061,5.32533,0.14295029,1,2.55447926],[0.76519642,0.64379689,6.284049,0.08657552,1,2.08196736],[0.84851793,-0.52916663,3.613366,0.090826,1,5.97517878],[0.91813381,-0.3962705,4.239065,0.1151544,1,4.37821691],[0.99837939,0.05690866,4.83528,0.0697414,1,2.83595848],[0.90913299,0.41650594,2.90886,0.07516635,1,5.97802417],[0.69740615,0.71667612,3.319531,0.09530019,1,3.58890328],[0.44764452,0.8942116,3.948681,0.05771702,1,1.4425586],[0.78722764,0.61666251,2.324231,0.05888031,1,3.57522213],[0.45495798,0.89051291,2.746629,0.07465182,1,4.39128255],[0.28396416,0.95883489,3.140888,0.04521166,1,4.46724705],[0.32239243,-0.94660611,1.751436,0.04697897,1,6.09421687],[0.60801972,-0.79392192,1.963318,0.05956262,1,0.83795237],[0.93087599,-0.36533532,2.335347,0.03607314,1,5.85103679],[0.9570552,-0.28990575,1.313734,0.03758317,1,0.52044813],[0.9809555,0.19423262,1.464015,0.0476501,1,1.14380177],[0.95228242,0.30521829,1.744865,0.02885851,1,2.80189566],[0.4416563,0.89718433,1.055107,0.02818738,1,2.4187111],[-0.02048157,0.99979023,1.181807,0.03573757,1,1.87091793],[-0.31689923,0.94845921,1.357892,0.02164388,1,5.54042298],[0.8511189,-0.52497297,0.795629,0.02192352,1,2.41993864],[0.94863077,-0.3163853,0.918237,0.02779589,1,6.17974855],[0.99088014,0.13474621,1.049816,0.01683413,1,4.80093317]];
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),num=(v,d,a,b)=>Number.isFinite(+v)?clamp(+v,a,b):d;
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
  const amplitudes=(a,c)=>waves.map(w=>a*w[3]*(w[4]?c:1));
  function waveQ(amplitude,chop) {
    const a=num(amplitude,.6,0,6),c=num(chop,.5,0,1.5),amps=amplitudes(a,c);
    const steep=waves.reduce((s,w,i)=>s+amps[i]*2*Math.PI/w[2],0);
    return Math.min(.82,.78/Math.max(steep,1e-6));
  }
  function sampler(amplitude,chop,t){
    amplitude=num(amplitude,.6,0,6);chop=num(chop,.5,0,1.5);t=num(t,0,-1e7,1e7);
    const amps=amplitudes(amplitude,chop),q=waveQ(amplitude,chop);
    const ks=waves.map(w=>2*Math.PI/w[2]),omega=ks.map(k=>Math.sqrt(9.8*k));
    return (x,z,far)=>{
      let h=0,sx=0,sz=0,comp=0,prevComp=0,prevH=0,variance=0;const fade=1-smooth(100,400,far);
      for(let i=0;i<waves.length;i++){
        const [dx,dz,wl,,,initial]=waves[i],a=amps[i]*(1-smooth(.22,.48,(.12+.065*far)/wl));if(a<1e-9)continue;variance+=.5*(a/amplitude)**2;const p=ks[i]*(dx*x+dz*z)-omega[i]*t+initial;
        const sp=Math.sin(p),cp=Math.cos(p),harmonic=.45*a*Math.min(ks[i]*a,.28);
        h+=a*sp+harmonic*(2*sp*sp-1);sx+=dx*a*q*cp*fade;sz+=dz*a*q*cp*fade;comp+=q*a*ks[i]*sp;
        const last=Math.sin(p+omega[i]*.6);prevComp+=q*a*ks[i]*last;prevH+=a*last+harmonic*(2*last*last-1);
      }
      if(amplitude>1e-8){const skew=.075*Math.min(amplitude,1.5);h+=skew*clamp((h/amplitude)**2-variance,-1,3);prevH+=skew*clamp((prevH/amplitude)**2-variance,-1,3);}
      const foam=amplitude>1e-8&&chop>1e-8?Math.max(smooth(.32,.72,comp/Math.max(q,1e-8))*smooth(.55,1.65,h/amplitude),smooth(.40,.80,prevComp/Math.max(q,1e-8))*smooth(.55,1.65,prevH/amplitude)*.35)*Math.min(chop*1.25,1):0;
      h-=far*far/(2*6371000)*smooth(500,1000,far);
      return [h,sx,sz,foam];
    };
  }
  let shaderUniforms=null;
  function uniforms(T){
    if(!shaderUniforms)shaderUniforms={
      uWaveRows:{value:waves.map(w=>new T.Vector4(...w.slice(0,4)))},
      uWavePhases:{value:new Float32Array(waves.map(w=>w[5]))}
    };
    return shaderUniforms;
  }
  function glsl(){
    // A bounded uniform table avoids a long if-chain for every active
    // component in every ocean vertex. Both arrays are shared, immutable.
    return `const int NW=${waves.length}; const int SWELL=${waves.findIndex(w=>w[4])};
      uniform vec4 uWaveRows[NW];uniform float uWavePhases[NW];
      vec4 wave(int i){return uWaveRows[i];}float wavePhase(int i){return uWavePhases[i];}`;
  }
  function grid(rings=172,segs=128){
    const count=1+rings*segs,px=new Float32Array(count),pz=new Float32Array(count),far=new Float32Array(count),indices=[];
    for(let j=0;j<segs;j++) indices.push(0,1+(j+1)%segs,1+j);
    for(let i=0;i<rings;i++){
      const r=.12*(Math.pow(1.065,i+1)-1)/.065;
      for(let j=0;j<segs;j++){
        const k=1+i*segs+j,a=j*2*Math.PI/segs;px[k]=Math.cos(a)*r;pz[k]=Math.sin(a)*r;far[k]=r;
        if(i<rings-1){
          const b=1+i*segs+(j+1)%segs,c=k+segs,d=b+segs;
          indices.push(k,b,c,b,d,c);
        }
      }
    }
    return {px,pz,far,indices:new Uint32Array(indices),count};
  }
  // Original procedural microstructure shared with native/foam_atlas.py.
  // The periodic texture holds only strand and patch weights, not lighting.
  const FOAM_SIZE=512,FOAM_SPAN=2;
  function foamBuild(size=FOAM_SIZE){
    const hash=(x,y,seed)=>{let h=(Math.imul(x,374761393)+Math.imul(y,668265263)+seed)>>>0;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296};
    function noise(cells,seed){const grid=new Float32Array(cells*cells);for(let j=0;j<cells;j++)for(let i=0;i<cells;i++)grid[j*cells+i]=hash(i,j,seed);const wrap=i=>((i%cells)+cells)%cells;
      return(x,y)=>{const xx=x*cells,yy=y*cells,xi=Math.floor(xx),yi=Math.floor(yy);let u=xx-xi,v=yy-yi;u=u*u*(3-2*u);v=v*v*(3-2*v);const x0=wrap(xi),x1=wrap(xi+1),y0=wrap(yi)*cells,y1=wrap(yi+1)*cells;const a=grid[y0+x0],b=grid[y0+x1],c=grid[y1+x0],d=grid[y1+x1];return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;};}
    const wx=noise(28,1731),wy=noise(28,1759),n84=noise(84,1811),n80=noise(80,1877),p11=noise(11,1901),p19=noise(19,1933),w9=noise(9,2111),w17=noise(17,2137),c19=noise(19,2179),c31=noise(31,2203),out=new Uint8Array(size*size*4);
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      const x=(i+.5)/size,y=(j+.5)/size,X=x+.0475*wx(x,y),Y=y+.0475*wy(x,y);
      const torn=smooth(.42,.75,n84(X,Y)),ridge=1-smooth(.025,.11,Math.abs(n80(X,Y*2)-.52));
      const detail=Math.max(ridge*(.12+.88*torn)*.92,torn*.58),patch=smooth(.36,.70,.7*p11(x,y)+.3*p19(x,y)),at=(j*size+i)*4;
      out[at]=Math.round(255*detail);out[at+1]=Math.round(255*patch);out[at+2]=Math.round(255*(.68*w9(x,y*3)+.32*w17(x+y,y*2)));out[at+3]=Math.round(255*(.65*c19(x*2+y,y*3)+.35*c31(x-y,y*2)));
    }return out;
  }
  let foamCache=null,foamBytes=null;
  const bytes=()=>foamBytes||(foamBytes=foamBuild());
  function foamTexture(T){if(foamCache)return foamCache;const tex=new T.DataTexture(bytes(),FOAM_SIZE,FOAM_SIZE,T.RGBAFormat,T.UnsignedByteType);tex.name='Ocean foam microstructure';tex.colorSpace=T.NoColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;return foamCache=tex;}
  function foamPatch(x,y){const data=bytes(),s=FOAM_SIZE,fx=x/FOAM_SPAN*s-.5,fy=y/FOAM_SPAN*s-.5,ix=Math.floor(fx),iy=Math.floor(fy),u=fx-ix,v=fy-iy,wrap=i=>((i%s)+s)%s,p=(i,j)=>data[(wrap(j)*s+wrap(i))*4+1]/255;
    const a=p(ix,iy),b=p(ix+1,iy),c=p(ix,iy+1),d=p(ix+1,iy+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;}
  return {sampler,grid,smooth,waveQ,glsl,uniforms,foamBuild,foamTexture,foamPatch,FOAM_SIZE,FOAM_SPAN};
})();
if(typeof module !== 'undefined' && module.exports) module.exports=OceanSpectrum;
