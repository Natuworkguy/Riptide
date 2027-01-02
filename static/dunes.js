// The same world-space dune height field used by native/desert.py.
const Dunes=(()=>{
  const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
  const center=(x,z)=>[Math.floor(x/16+.5)*16,Math.floor(z/16+.5)*16];
  const mod=x=>x-Math.floor(x);
  function height(x,z,far){
    const a=.925*x+.38*z,b=-.38*x+.925*z;
    const warp=14*Math.sin(b*.016)+5*Math.sin(b*.048+Math.sin(a*.009)*1.1)+2.2*Math.sin(b*.103+a*.016);
    const p=mod((a+warp)/52),f=p<.79?(p/.79)**1.26:(1-p)/.21;
    const amp=4.3+1.6*Math.sin(b*.011+Math.sin(a*.007)*1.6);
    const q=mod((a+3*Math.sin(b*.066)-9)/27),small=q<.76?(q/.76)**1.13:(1-q)/.24;
    let h=amp*(f-.43)*(1-smooth(220,650,far))+.8*(small-.45)*(1-smooth(100,330,far));
    h+=.8*Math.sin(a*.005)+.45*Math.sin(b*.008);
    h+=(3.2*Math.sin(a*.013+1.6*Math.sin(b*.008))+.9*Math.sin(b*.017+a*.009))*smooth(180,650,far);
    return h*smooth(3,35,Math.hypot(x,z));
  }
  function grid(cx,cz,M=100){
    const rings=132,segs=192,count=1+rings*segs,position=new Float32Array(count*3),uv=new Float32Array(count*2),indices=[];
    function vertex(i,x,z,r){
      x+=cx;z+=cz;position.set([x*M,height(x,z,r)*M,z*M],i*3);
      uv.set([(.925*x+.38*z)/2.4,(-.38*x+.925*z)/2.4],i*2);
    }
    vertex(0,0,0,0);
    for(let j=0;j<segs;j++)indices.push(0,1+(j+1)%segs,1+j);
    for(let i=0;i<rings;i++){
      const r=.35*(1.055**(i+1)-1)/.055;
      for(let j=0;j<segs;j++){
        const k=1+i*segs+j,a=j*2*Math.PI/segs;vertex(k,Math.cos(a)*r,Math.sin(a)*r,r);
        if(i<rings-1){const b=1+i*segs+(j+1)%segs,c=k+segs,d=b+segs;indices.push(k,b,c,b,d,c);}
      }
    }
    return {position,uv,indices:new Uint32Array(indices)};
  }
  // Seamless directional microrelief in a 2.4m square. Wave trains vary
  // in spacing and amplitude; a second band and granular noise break up
  // otherwise clean, repeating grooves.
  function ripple(u,v){
    const a=u*Math.PI*2,b=v*Math.PI*2;
    const p=20*a+3.0*Math.sin(3*b+Math.sin(2*a))+1.6*Math.sin(5*b-2*a)+.9*Math.sin(4*a+b);
    const envelope=.42+.27*Math.sin(2*b+a)+.22*Math.cos(3*a-4*b);
    return Math.pow(.5+.5*Math.sin(p),2)*envelope+.10*Math.sin(31*a+7*b)*Math.sin(27*b-19*a);
  }
  return {center,height,grid,ripple};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Dunes;
