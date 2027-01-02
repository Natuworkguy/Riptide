// Real animated wave geometry for the browser path tracer. The raster sea
// shader remains a fast preview; this replaces the former static plane.
const OceanPath=(()=>{
  const T=window.RiptideThree,M=World.M;
  let surf=null,breaker=null,grid=null,last='',lastBreaker=null;
  const foamColor=new T.Color('#e5ebdf');
  const medium=()=>new T.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,metalness:0,ior:1.333,roughness:.04,side:T.DoubleSide});
  function make(){
    grid=OceanSpectrum.grid();const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(new Float32Array(grid.count*3),3));
    g.setAttribute('color',new T.BufferAttribute(new Float32Array(grid.count*3),3));
    g.setIndex(new T.BufferAttribute(grid.indices,1));surf=new T.Mesh(g,medium());surf.name='Animated sea surface';
    surf.frustumCulled=false;
  }
  function snapshot(B,o,cam,ground){
    if(!surf)make();
    const t=B.uniforms?.uTime?.value||0,chop=Math.max(0,Math.min(1.5,(+o.chop||0)/100));
    const cx=Math.round(cam.position.x/M),cz=Math.round(cam.position.z/M);
    const key=JSON.stringify([cx,cz,t,o.waves,chop,o.water,ground]);
    const color=World.lin(o.water||'#0b4a46');
    if(key!==last){
      const sample=OceanSpectrum.sampler(o.waves,chop,t),p=surf.geometry.attributes.position,c=surf.geometry.attributes.color,tmp=color.clone();
      for(let i=0;i<grid.count;i++){
        const x=grid.px[i]+cx,z=grid.pz[i]+cz,[h,sx,sz,foam]=sample(x,z,grid.far[i]);
        p.setXYZ(i,(x+sx)*M,ground+h*M,(z+sz)*M);
        // The path mesh cannot resolve centimetre foam strands at its
        // vertex spacing: use their measured mean coverage, plus the broad
        // texture patch, rather than aliasing tiny detail onto large faces.
        const far=OceanSpectrum.smooth(2,15,grid.far[i]);
        const patch=OceanSpectrum.foamPatch(x+sx+.16*t,-z-sz+.06*t)*(1-far)+.401*far;
        const cover=Math.max(OceanSpectrum.smooth(.29,.73,foam)*(.1+.9*patch)*.243,OceanSpectrum.smooth(.85,.995,foam)*patch*.23);
        const crest=OceanSpectrum.smooth(.1,1.35,h/Math.max(.05,+o.waves||.05));
        tmp.setRGB(color.r*(1.+.28*crest),color.g*(1.+.45*crest),color.b*(1.+.38*crest)).lerp(foamColor,cover);
        c.setXYZ(i,tmp.r,tmp.g,tmp.b);
      }
      p.needsUpdate=c.needsUpdate=true;surf.geometry.computeVertexNormals();surf.geometry.computeBoundingSphere();
      surf.material.roughness=.017+.068*chop;last=key;
    }
    const items=[surf], src=B.breaker;
    if(src&&+o.swell>0){
      const tag=JSON.stringify([src.geometry.uuid,o.water]);
      if(tag!==lastBreaker){
        if(breaker)breaker.geometry.dispose();
        const g=src.geometry.clone(),thin=g.attributes.aThin,flow=g.attributes.aFoam,curl=g.attributes.aCurl;
        const colors=new Float32Array(g.attributes.position.count*3),tmp=color.clone(),lip=new T.Color('#248b79');
        for(let i=0;i<thin.count;i++){
          const a=thin.getX(i),f=flow.getX(i),cr=curl.getX(i);
          const foam=(.2+.8*a)*OceanSpectrum.smooth(.15,.6,cr)*(a>.5?1:OceanSpectrum.smooth(.55,.82,f));
          tmp.copy(color).lerp(lip,a*.7).lerp(foamColor,Math.min(1,foam));
          colors.set([tmp.r,tmp.g,tmp.b],i*3);
        }
        g.setAttribute('color',new T.BufferAttribute(colors,3));
        if(breaker)breaker.geometry=g;else breaker=new T.Mesh(g,medium());
        breaker.name='Authored breaking wave';lastBreaker=tag;
      }
      breaker.position.copy(src.position);breaker.quaternion.copy(src.quaternion);
      breaker.material.roughness=.027+.018*chop;items.push(breaker);
    }
    return {items,key:[key,src&&+o.swell>0?lastBreaker:'',o.waveDist,o.waveAngle].join('|')};
  }
  return {snapshot};
})();
