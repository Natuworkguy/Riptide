// Path tracing cannot directly include Three.js InstancedMesh. Expand a
// bounded visible subset into one low-detail solid crop mesh, preserving the
// same position, height, wind and tint rather than dropping the wheat.
const FieldPath=(()=>{
  const T=window.RiptideThree;let cached=null,owner=null;
  function snapshot(B,o,cam,ground,t,L){
    if(o.ground!=='field'||!B.wheat)return {items:[],key:''};
    const M=World.M,tm=World.worldTime(L,t),duration=World.worldTime(L,S.dur);
    const dir=new T.Vector3();cam.getWorldDirection(dir);
    const px=cam.position.x/M,pz=cam.position.z/M,flat=Math.hypot(dir.x,dir.z),
      fov=Math.atan(Math.tan(cam.fov*Math.PI/360)*cam.aspect),cone=Math.cos(Math.min(Math.PI/2,fov+.24)),wind=Math.max(0,+(o.sway??o.wind)||0),loop=!!o.swayLoop;
    const key=[B.keys.wheat,Math.round(px),Math.round(pz),Math.round(dir.x*20),Math.round(dir.z*20),tm,wind,duration,loop,ground].join('|');
    if(owner===B&&cached?.key===key)return cached;
    release(owner);owner=B;
    const crops=[];
    for(const {lod,points} of B.wheat.userData.crop){
      const template=FieldData.template(lod,7,true);
      for(const p of points){
        const x=p.x-px,z=p.z-pz,d=Math.hypot(x,z);
        if(d>65||d>3&&flat>.1&&(x*dir.x+z*dir.z)<cone*d*flat)continue;
        // Distance-dependent stable thinning, not a random resample of the
        // field on every frame. Keep the nearest stalks in the shot.
        if(lod===2&&p.tint>.24)continue;
        if(lod===1&&p.tint>.58)continue;
        crops.push({p,d,template});
      }
    }
    crops.sort((a,b)=>a.d-b.d);
    let triangles=0,count=0;for(const crop of crops){const n=crop.template.index.length/3;if(triangles+n>50000)break;triangles+=n;count++}crops.length=count;
    let vertices=0,indices=0;
    for(const {template} of crops){vertices+=template.position.length/3;indices+=template.index.length;}
    if(!vertices)return cached={key,items:[]};
    const pos=new Float32Array(vertices*3),col=new Float32Array(vertices*3),idx=new Uint32Array(indices);
    const base=new T.Color(o.plants||'#c9a45a'),cc=new T.Color();
    let vi=0,ii=0;
    for(const {p,template} of crops){
      cc.copy(base).offsetHSL((p.tint-.5)*.035,(p.tint-.5)*.09,(p.tint-.5)*.14);
      const bend=FieldData.bend(tm,wind,p.phase,duration,loop),v=template.position,n=v.length/3;
      for(let j=0;j<n;j++){
        const y=v[j*3+1],dr=bend*y*y,at=(vi+j)*3;
        pos[at]=(p.x+(v[j*3]+dr)*p.h)*M;pos[at+1]=ground+(p.y+y*p.h)*M;pos[at+2]=(p.z+(v[j*3+2]+dr*.4)*p.h)*M;
        col[at]=cc.r*template.tone[j];col[at+1]=cc.g*template.tone[j];col[at+2]=cc.b*template.tone[j];
      }
      for(let j=0;j<template.index.length;j++)idx[ii++]=template.index[j]+vi;
      vi+=n;
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('color',new T.BufferAttribute(col,3));g.setIndex(new T.BufferAttribute(idx,1));g.computeVertexNormals();
    // Path tracer expands material IDs; one material for the whole bounded mesh.
    const mat=new T.MeshStandardMaterial({color:0xffffff,roughness:.76,side:T.DoubleSide,vertexColors:true});
    const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;
    return cached={key,items:[mesh]};
  }
  function release(B){if(owner===B&&cached){for(const item of cached.items){item.geometry.dispose();item.material.dispose()}cached=null;owner=null}}
  return {snapshot,release};
})();
