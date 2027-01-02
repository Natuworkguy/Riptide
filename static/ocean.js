// Shared numerical ocean spectrum for browser path geometry. Native mirrors
// these seven components in native/ocean.py; raster preview uses the GLSL
// version in world3d. Surface is open-water scattering, not a fluid solver.
const OceanSpectrum=(()=>{
  const waves=[[.8,.6,48],[.95,-.31,27],[.6,.8,15],[.99,.1,8.3],[.4,-.92,4.6],[.86,.5,2.4],[.2,.98,1.3]];
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),num=(v,d,a,b)=>Number.isFinite(+v)?clamp(+v,a,b):d;
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
  function waveQ(amplitude,chop) {
    const a=num(amplitude,.6,0,6), c=num(chop,.5,0,1.5);
    const steep=waves.reduce((s,w,i)=>s+.6*a*(i<3?1-i*.22:.22*c/(i-1))*2*Math.PI/w[2],0);
    return Math.min(.6,.6*.78/Math.max(steep,1e-6));
  }
  function sampler(amplitude,chop,t){
    amplitude=num(amplitude,.6,0,6);chop=num(chop,.5,0,1.5);t=num(t,0,-1e7,1e7);
    const amps=waves.map((w,i)=>amplitude*(i<3?1-i*.22:.22*chop/(i-1)));
    const q=waveQ(amplitude,chop);
    const ks=waves.map(w=>2*Math.PI/w[2]),omega=ks.map(k=>Math.sqrt(9.8*k));
    return (x,z,far)=>{
      let h=0,sx=0,sz=0,comp=0;const fade=1-smooth(100,400,far);
      for(let i=0;i<waves.length;i++){
        const [dx,dz,wl]=waves[i],a=amps[i]*(1-smooth(wl*5,wl*12,far)),p=ks[i]*(dx*x+dz*z)-omega[i]*t+i*1.7;
        const sp=Math.sin(p),cp=Math.cos(p);
        h+=a*sp;sx+=dx*a*q*cp*fade;sz+=dz*a*q*cp*fade;comp+=q*a*ks[i]*sp;
      }
      const foam=amplitude>1e-8&&chop>1e-8?smooth(.12,.45,comp)*smooth(.55,1.5,h/amplitude)*Math.min(chop,1):0;
      h-=far*far/(2*6371000)*smooth(500,1000,far);
      return [h,sx,sz,foam];
    };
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
  return {sampler,grid,smooth,waveQ};
})();
if(typeof module !== 'undefined' && module.exports) module.exports=OceanSpectrum;
