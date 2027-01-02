// World-aligned square terrain clipmap. Eleven nested resolutions, with
// exact coincident edges and interpolated fine border midpoints. Positions
// are evaluated in metres; no camera-dependent change to the terrain shape.
const MountainGrid=(()=>{
  const N=96,LEVELS=11,NEAR=.5,SNAP=16,K=N+1,PER=K*K,Q=N/4,H=N-Q;
  const centre=(x,z)=>[Math.round(x/SNAP)*SNAP,Math.round(z/SNAP)*SNAP];
  function build(cx,cz,height,unit=100,previous=null){
    const count=PER*LEVELS,positions=new Float32Array(count*3),active=new Uint8Array(count),seams=[];
    const cells=N*N+(LEVELS-1)*(N*N-(N/2)**2),indices=new Uint32Array(cells*6);
    const at=(l,i,j)=>l*PER+j*K+i;
    let cursor=0,sampled=0,reused=0;
    for(let l=0;l<LEVELS;l++){
      const step=NEAR*2**l;
      const sx=previous?(cx-previous.centre[0])/step:NaN,sz=previous?(cz-previous.centre[1])/step:NaN;
      const canReuse=previous?.positions?.length===positions.length&&Number.isInteger(sx)&&Number.isInteger(sz);
      for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
        const id=at(l,i,j),x=cx+(i-N/2)*step,z=cz+(j-N/2)*step;
        const live=l===0||i<=Q||i>=H||j<=Q||j>=H;
        active[id]=live?1:0;let y=0;
        if(live){sampled++;
          const oi=i+sx,oj=j+sz;
          // Old outer border may be a stitched midpoint rather than an
          // analytic terrain sample. Only reuse active, interior vertices
          // of the same world lattice and settings; the old mesh itself
          // owns the only cache, so no growing map or retained scene copies.
          if(canReuse&&oi>0&&oi<N&&oj>0&&oj<N&&(l===0||oi<=Q||oi>=H||oj<=Q||oj>=H)){
            y=previous.positions[at(l,oi,oj)*3+1];reused++;
          }else y=height(x,z)*unit;
        }
        positions[id*3]=x*unit;positions[id*3+1]=y;positions[id*3+2]=z*unit;
        if(i===N||j===N||l>0&&i>=Q&&i<H&&j>=Q&&j<H)continue;
        const a=id,b=id+1,c=id+K,d=c+1;
        indices[cursor++]=a;indices[cursor++]=c;indices[cursor++]=b;indices[cursor++]=b;indices[cursor++]=c;indices[cursor++]=d;
      }
    }
    // Fine border vertices at even indices coincide with the coarse ring;
    // odd ones lie on the exact line segment joining adjacent coarse verts.
    // Apply the same mapping to normals and colors to avoid a shading seam.
    const pair=(l,i,j,ci,cj,alongX)=>{
      const low=Math.floor(alongX?ci:cj),high=Math.ceil(alongX?ci:cj),t=(alongX?ci:cj)-low;
      const a=alongX?at(l+1,low,cj):at(l+1,ci,low),b=alongX?at(l+1,high,cj):at(l+1,ci,high);
      seams.push([at(l,i,j),a,b,t]);
    };
    for(let l=0;l<LEVELS-1;l++){
      for(let v=0;v<=N;v++){
        pair(l,v,0,Q+v/2,Q,true);pair(l,v,N,Q+v/2,H,true);
        if(v>0&&v<N){pair(l,0,v,Q,Q+v/2,false);pair(l,N,v,H,Q+v/2,false);}
      }
    }
    for(const [i,a,b,t] of seams)positions[i*3+1]=positions[a*3+1]*(1-t)+positions[b*3+1]*t;
    if(cursor!==indices.length)throw Error('Mountain clipmap index count');
    return {positions,indices,active,seams,count,sampled,reused,centre:[cx,cz],levels:LEVELS};
  }
  function stitch(data,stride,seams,normal=false){
    for(const [i,a,b,t] of seams){const k=i*stride,ka=a*stride,kb=b*stride;
      for(let j=0;j<stride;j++)data[k+j]=data[ka+j]*(1-t)+data[kb+j]*t;
      if(normal){const len=Math.hypot(data[k],data[k+1],data[k+2])||1;for(let j=0;j<3;j++)data[k+j]/=len;}
    }
    return data;
  }
  return {build,stitch,centre,N,LEVELS,NEAR,SNAP};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MountainGrid;
