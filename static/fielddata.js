// World-space crop placement, shared numerically with native/field.py.
// Geometry and shading may use different LODs in the preview and Cycles.
const FieldData=(()=>{
  const levels=[[0,14,.23],[11,43,.48],[38,115,1.15]],tau=2*Math.PI;
  const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
  function hash(x,z,seed){let h=(Math.imul(x,0x9e3779b1)^Math.imul(z,0x85ebca77)^seed)>>>0;h=Math.imul(h^(h>>>16),0x7feb352d)>>>0;h=Math.imul(h^(h>>>15),0x846ca68b)>>>0;return ((h^(h>>>16))>>>0)/4294967296}
  const center=(x,z)=>[Math.floor(x/8+.5)*8,Math.floor(z/8+.5)*8];
  function terrainHeight(x,z){
    return .5*smooth(5,35,Math.hypot(x,z))*(1.5*Math.sin(x*.015+z*.013)+1.05*Math.sin(z*.025+.75*Math.sin(x*.011))+.4*Math.sin(x*.065+z*.042));
  }
  function canopy(x,z,far,share,height){
    return terrainHeight(x,z)+smooth(42,100,far)*Math.min(1,share*1.6)*height*(.59+.09*Math.sin(x*.47+z*.25)*Math.cos(z*.43));
  }
  function points(cx,cz,share,height,lod){
    const [inner,outer,step]=levels[lod],out=[];
    for(let j=Math.floor((cz-outer)/step);j<=Math.ceil((cz+outer)/step);j++) for(let i=Math.floor((cx-outer)/step);i<=Math.ceil((cx+outer)/step);i++){
      const x=(i+.12+.76*hash(i,j,11+lod))*step,z=(j+.12+.76*hash(i,j,29+lod))*step,r=Math.hypot(x-cx,z-cz);
      const cover=(1-smooth(outer-4,outer,r))*(lod?smooth(inner,inner+3,r):1);
      const patch=.8+.2*Math.sin(x*.29+1.2*Math.sin(z*.16))*Math.cos(z*.23);
      if(Math.hypot(x,z)<=3.5||hash(i,j,89+lod)>=cover*share*patch)continue;
      const h=height*(.76+.32*hash(i,j,49+lod))*(.95+.07*Math.sin(x*.26+z*.12));
      const angle=((x*1.16+z*.78+.7*hash(i,j,117))%tau+tau)%tau;
      out.push({x,z,y:terrainHeight(x,z),h,phase:Math.floor(angle/tau*8),tint:hash(i,j,170)});
    }
    return out;
  }
  // Editable world geometry, not an image: each small clump has tapered
  // stems, convex grain heads and two pointed leaves. Native adds kernels
  // and awns for the closest level.
  function template(lod,seed=7,path=false,detail=false){
    const pos=[],ids=[],color=[];
    function mesh(pts,faces,tone){
      const b=pos.length/3;for(const p of pts){pos.push(...p);color.push(tone)}
      for(const f of faces)for(let k=1;k<f.length-1;k++)ids.push(b+f[0],b+f[k],b+f[k+1])
    }
    function rings(cx,cz,h,ys,rs,sides,tone){
      const pts=[],faces=[];
      for(let r=0;r<ys.length;r++)for(let s=0;s<sides;s++){const a=s*tau/sides;pts.push([cx+rs[r]*Math.cos(a),ys[r]*h,cz+rs[r]*Math.sin(a)])}
      for(let r=0;r<ys.length-1;r++)for(let s=0;s<sides;s++){const b=r*sides+s,n=r*sides+(s+1)%sides;faces.push([b,b+sides,n+sides,n])}
      mesh(pts,faces,tone)
    }
    const count=path?(lod===0?3:2):[6,4,3][lod],radii=[.095,.21,.51],sides=lod===0&&detail&&!path?4:3;
    for(let k=0;k<count;k++){
      const a=tau*hash(k,seed,401),r=radii[lod]*Math.sqrt((k+.4)/count),x=r*Math.cos(a),z=r*Math.sin(a),h=.82+.28*hash(k,seed,525);
      if(lod===2||path||lod===1){
        // The distant ear has only a few pixels of projected detail.
        // Use crossed tapering silhouettes rather than tubes.
        for(let side=0;side<2;side++){
          const ang=a+side*Math.PI/2,dx=Math.cos(ang),dz=Math.sin(ang);
          mesh([[x-dx*.004,0,z-dz*.004],[x+dx*.004,0,z+dz*.004],[x+dx*.002,.83*h,z+dz*.002],[x-dx*.002,.83*h,z-dz*.002]],[[0,1,2,3]],.68);
          mesh([[x,.79*h,z],[x+dx*.019,.86*h,z+dz*.019],[x,1*h,z],[x-dx*.019,.86*h,z-dz*.019]],[[0,1,2,3]],1.04);
        }
      }else{
        rings(x,z,h,[0,.72,.85],[.0042,.0028,.0018],3,.68);
        rings(x,z,h,[.79,.84,.93,1],[.006,.020,.017,.001],sides,1.04);
      }
      if(lod===0&&detail&&!path){
        // Individual protruding spikelet ridges, visible in the preview
        // close to the camera rather than a smooth capsule silhouette.
        for(let row=0;row<3;row++)for(let n=0;n<3;n++){
          const b=n*tau/3+row*.9,dx=Math.cos(b),dz=Math.sin(b),y=(.83+.038*row)*h,rr=.016;
          const c=[x+rr*dx,y,z+rr*dz];
          mesh([[c[0]-dz*.006,c[1],c[2]+dx*.006],[c[0]+dz*.006,c[1],c[2]-dx*.006],[c[0]+dx*.012,c[1]+.014,c[2]+dz*.012],[c[0],c[1]+.027,c[2]]],[[0,1,2],[0,2,3],[2,1,3]],1.12);
        }
      }
      if(lod===0&&!path){
        const a2=a+1.2,dx=Math.cos(a2),dz=Math.sin(a2);
        mesh([[x-dz*.004,.34*h,z+dx*.004],[x+dz*.004,.34*h,z-dx*.004],[x+dx*.09+dz*.013,.47*h,z+dz*.09-dx*.013],[x+dx*.09-dz*.013,.47*h,z+dz*.09+dx*.013],[x+dx*.18,.39*h,z+dz*.18]],[[0,1,2,3],[3,2,4]],.58)
      }
    }
    return {position:new Float32Array(pos),index:new Uint32Array(ids),tone:new Float32Array(color)}
  }
  function frequency(duration,loop,f){return loop&&duration>0?tau*Math.max(1,Math.round(f*duration/tau))/duration:f}
  function bend(t,wind,phase,duration,loop){
    const ph=phase*tau/8;return wind*.018*(Math.sin(t*frequency(duration,loop,1.7)+ph)*.6+Math.sin(t*frequency(duration,loop,3.1)+ph*2.7)*.25);
  }
  return {levels,hash,center,points,template,frequency,bend,terrainHeight,canopy};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=FieldData;
