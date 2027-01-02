// The same world-space dune height field used by native/desert.py.
const Dunes=(()=>{
  const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
  const center=(x,z)=>[Math.floor(x/16+.5)*16,Math.floor(z/16+.5)*16];
  const mod=x=>x-Math.floor(x);
  function legacyHeight(x,z,far){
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
  function duneProfile(phase,height,spacing,windward=1.35,angle=27){
    const crest=1-Math.max(.14,Math.min(.55,height/(spacing*Math.tan(angle*Math.PI/180)))),p=mod(phase);
    return p<crest?(p/crest)**windward:(1-p)/(1-crest);
  }
  function height(x,z,far){
    const radial=Math.hypot(x,z);if(radial<=18)return legacyHeight(x,z,far);
    const a=.925*x+.38*z,b=-.38*x+.925*z;
    const warp=25*Math.sin(b*.009)+9*Math.sin(b*.027+Math.sin(a*.005)*1.3)+3*Math.sin(b*.066+a*.009);
    const phase=(a+warp+14*Math.sin(a*.004+b*.006))/112;
    const amp=(12.5+5.5*Math.sin(b*.005+a*.002)+3*Math.sin(b*.013-a*.005))*(.77+.23*Math.sin(a*.007+Math.sin(b*.004)*1.6));
    const primary=amp*(duneProfile(phase,amp,112)-.41),secondaryAmp=.85+.35*Math.sin(b*.045+a*.015);
    let secondary=secondaryAmp*(duneProfile((a+5*Math.sin(b*.07)+.17*b-14)/31,secondaryAmp,31,1.2,20)-.43);
    const crest=1-Math.max(.14,Math.min(.55,amp/(112*Math.tan(27*Math.PI/180)))),p=mod(phase);
    const lee=smooth(crest-.06,crest+.035,p)*(1-smooth(.92,1,p));secondary*=1-.72*lee;
    const broadAmp=13+5*Math.sin(b*.0024+a*.0013),broadPhase=(a+70*Math.sin(b*.0028)+18*Math.sin(b*.009))/530;
    const broad=broadAmp*(.5*Math.sin(2*Math.PI*broadPhase)+.16*Math.sin(b*.012+a*.006));
    const raw=primary*(1-smooth(350,1050,far))+secondary*(1-smooth(105,330,far))+broad;
    if(radial>=145)return raw;
    const blend=smooth(18,145,radial);
    return legacyHeight(x,z,far)*(1-blend)+raw*blend;
  }
  function grid(cx,cz,M=100,flat=false,positionsOnly=false){
    const rings=132,segs=192,count=1+rings*segs,position=new Float32Array(count*3),uv=positionsOnly?null:new Float32Array(count*2),indices=positionsOnly?null:[];
    function vertex(i,x,z,r){
      x+=cx;z+=cz;position.set([x*M,flat?0:height(x,z,r)*M,z*M],i*3);
      if(uv)uv.set([(.925*x+.38*z)/2.4,(-.38*x+.925*z)/2.4],i*2);
    }
    vertex(0,0,0,0);
    if(indices)for(let j=0;j<segs;j++)indices.push(0,1+(j+1)%segs,1+j);
    for(let i=0;i<rings;i++){
      const r=.35*(1.055**(i+1)-1)/.055;
      for(let j=0;j<segs;j++){
        const k=1+i*segs+j,a=j*2*Math.PI/segs;vertex(k,Math.cos(a)*r,Math.sin(a)*r,r);
        if(indices&&i<rings-1){const b=1+i*segs+(j+1)%segs,c=k+segs,d=b+segs;indices.push(k,b,c,b,d,c);}
      }
    }
    return {position,uv,indices:indices?new Uint32Array(indices):null};
  }
  // Exact interpolation of the radial mesh triangles, used by surface
  // simulations. The sampler is anchored to the source rather than the
  // animated camera; a fluid simulation must not change when a shot cuts.
  function surfaceSampler(cx,cz,M=100){
    const rings=132,segs=192,step=2*Math.PI/segs,cosHalf=Math.cos(step/2);
    const g=grid(cx,cz,M,false,true),p=g.position,radii=Array.from({length:rings},(_,i)=>.35*(1.055**(i+1)-1)/.055);
    const index=(row,j)=>1+row*segs+(j+segs)%segs;
    function tri(x,z,a,b,c,strict){
      const ax=p[a*3]/M,az=p[a*3+2]/M,bx=p[b*3]/M,bz=p[b*3+2]/M,cx=p[c*3]/M,cz=p[c*3+2]/M;
      const den=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
      if(Math.abs(den)<1e-14)return null;
      const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/den,v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/den,w=1-u-v;
      if(strict&&Math.min(u,v,w)<-1e-6)return null;
      return (u*p[a*3+1]+v*p[b*3+1]+w*p[c*3+1])/M;
    }
    return (x,z)=>{
      const dx=x-cx,dz=z-cz,r=Math.hypot(dx,dz);
      if(r<1e-9)return p[1]/M;
      let theta=Math.atan2(dz,dx);if(theta<0)theta+=Math.PI*2;
      const j=Math.min(segs-1,Math.floor(theta/step));
      // The polygon ring is inscribed; classify against its actual chord.
      const radial=r*Math.cos(theta-(j+.5)*step)/cosHalf;
      let lo=0,hi=rings;while(lo<hi){const m=(lo+hi)>>1;if(radii[m]<radial)lo=m+1;else hi=m;}
      if(lo>=rings)return height(x,z,r);
      if(lo===0)return tri(x,z,0,index(0,j+1),index(0,j),false);
      const a=index(lo-1,j),b=index(lo-1,j+1),c=index(lo,j),d=index(lo,j+1);
      const q=tri(x,z,a,b,c,true);
      return q===null?tri(x,z,b,d,c,false):q;
    };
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
  return {center,height,grid,ripple,surfaceSampler};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Dunes;
