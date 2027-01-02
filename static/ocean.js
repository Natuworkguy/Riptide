// Shared numerical ocean spectrum for browser path geometry. Native mirrors
// these directional components in native/ocean.py; raster preview uses the GLSL
// version in world3d. Surface is open-water scattering, not a fluid solver.
const OceanSpectrum=(()=>{
  const waves=[[0.8480481,0.52991926,52,0.84,0,0.1],[0.78801075,-0.61566148,41,0.62,0,1.7],[0.91354546,0.40673664,32,0.528,0,3.9],[0.37460659,0.92718385,24,0.408,0,5.7],[0.98768834,-0.15643447,19,0.348,0,2.5],[0.7193398,0.69465837,14,0.288,0,0.9],[0.64278761,-0.76604444,11,0.252,0,4.6],[0.97437006,0.22495105,8.5,0.192,0,3.1],[-0.17364818,0.98480775,6.7,0.156,0,6.0],[0.9612617,0.27563736,5.4,0.18,1,4.2],[0.95105652,-0.30901699,4.3,0.145,1,0.6],[0.78801075,0.61566148,3.4,0.12,1,2.1],[0.48480962,0.87461971,2.7,0.094,1,5.1],[0.69465837,-0.7193398,2,0.075,1,3.6],[0.99756405,0.06975647,1.5,0.06,1,1.2],[0.10452846,0.9945219,1.2,0.045,1,4.8],[0.98162718,-0.190809,0.92,0.035,1,2.7]];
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
      let h=0,sx=0,sz=0,comp=0,prevComp=0,prevH=0;const fade=1-smooth(100,400,far);
      for(let i=0;i<waves.length;i++){
        const [dx,dz,wl,,,initial]=waves[i],a=amps[i]*(1-smooth(wl*5,wl*12,far)),p=ks[i]*(dx*x+dz*z)-omega[i]*t+initial;
        const sp=Math.sin(p),cp=Math.cos(p),harmonic=.45*a*Math.min(ks[i]*a,.28);
        h+=a*sp+harmonic*(2*sp*sp-1);sx+=dx*a*q*cp*fade;sz+=dz*a*q*cp*fade;comp+=q*a*ks[i]*sp;
        const last=Math.sin(p+omega[i]*.6);prevComp+=q*a*ks[i]*last;prevH+=a*last+harmonic*(2*last*last-1);
      }
      const foam=amplitude>1e-8&&chop>1e-8?Math.max(smooth(.105,.29,comp)*smooth(.25,1.25,h/amplitude),smooth(.13,.34,prevComp)*smooth(.25,1.25,prevH/amplitude)*.43)*Math.min(chop*1.25,1):0;
      h-=far*far/(2*6371000)*smooth(500,1000,far);
      return [h,sx,sz,foam];
    };
  }
  function glsl(){
    const fl=x=>Number(x).toFixed(8);
    const rows=waves.map((w,i)=>`if(i==${i})return vec4(${w.slice(0,4).map(fl).join(',')});`).join(' ');
    const phases=waves.map((w,i)=>`if(i==${i})return ${fl(w[5])};`).join(' ');
    return `const int NW=${waves.length}; const int SWELL=${waves.findIndex(w=>w[4])}; vec4 wave(int i){${rows} return vec4(0.,0.,1.,0.);} float wavePhase(int i){${phases} return 0.;}`;
  }
  function grid(rings=172,segs=128){
    const count=1+rings*segs,px=new Float32Array(count),pz=new Float32Array(count),far=new Float32Array(count),indices=[];
    for(let j=0;j<segs;j++) indices.push(0,1+(j+1)%segs,1+j);
    for(let i=0;i<rings;i++){
      const r=.25*(Math.pow(1.06,i+1)-1)/.06;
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
  return {sampler,grid,smooth,waveQ,glsl};
})();
if(typeof module !== 'undefined' && module.exports) module.exports=OceanSpectrum;
