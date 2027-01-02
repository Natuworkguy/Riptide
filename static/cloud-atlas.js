// Four scalar cloud density slices, matching native/cloud_atlas.py.
// One world-space periodic texture shared by every editor sky, water/metal
// reflection and camera. No per-frame generation or per-world duplicates.
(function(root){
  const SIZE=512,SPAN_KM=64;
  const sm=(a,b,x)=>{let t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
  function hash(x,y,seed){let h=(Math.imul(x,374761393)+Math.imul(y,668265263)+seed)>>>0;
    h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296}
  function noise(cells,seed){
    const grid=new Float32Array(cells*cells);
    for(let j=0;j<cells;j++)for(let i=0;i<cells;i++)grid[j*cells+i]=hash(i,j,seed);
    const wrap=i=>((i%cells)+cells)%cells;
    return (x,y)=>{const xx=x*cells,yy=y*cells,xi=Math.floor(xx),yi=Math.floor(yy);
      let u=xx-xi,v=yy-yi;u=u*u*(3-2*u);v=v*v*(3-2*v);
      const x0=wrap(xi),x1=wrap(xi+1),y0=wrap(yi)*cells,y1=wrap(yi+1)*cells;
      const a=grid[y0+x0],b=grid[y0+x1],c=grid[y1+x0],d=grid[y1+x1];
      return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v}
  }
  function sampler(){
    const wx=noise(9,401),wy=noise(9,405),weather6=noise(6,503),weather13=noise(13,541),
      b23=noise(23,721),b46=noise(46,739),b97=noise(97,761),billow75=noise(75,911),
      erode173=noise(173,1009),micro310=noise(310,1049);
    return (x,y,out,at=0)=>{
      const X=x+.035*(wx(x,y)-.5),Y=y+.035*(wy(x,y)-.5);
      const cluster=sm(.27,.75,.68*weather6(X,Y)+.32*weather13(X,Y));
      for(let layer=0;layer<4;layer++){
        const z=(3-layer)/3,h=X+z*.012,v=Y-z*.009;
        const broad=.58*b23(h,v)+.27*b46(h,v)+.15*b97(h,v),billow=sm(.25,.83,billow75(h,v));
        const erosion=erode173(h,v)-.5,micro=micro310(h,v)-.5;
        out[at+layer]=Math.max(0,Math.min(1,.33+.46*broad+.34*(cluster-.5)+.13*billow+.095*erosion+.045*micro-.04*z*z));
      }
      return out;
    };
  }
  function build(size=SIZE){
    const data=new Uint8Array(size*size*4),sample=sampler(),v=new Float32Array(4);
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){sample((i+.5)/size,(j+.5)/size,v);
      const at=(j*size+i)*4;for(let k=0;k<4;k++)data[at+k]=Math.round(v[k]*255)}
    return data;
  }
  let cache=null;
  function texture(T){
    if(cache)return cache;
    cache=new T.DataTexture(build(),SIZE,SIZE,T.RGBAFormat,T.UnsignedByteType);
    cache.name='Cloud density atlas';cache.colorSpace=T.NoColorSpace;
    cache.wrapS=cache.wrapT=T.RepeatWrapping;
    cache.magFilter=T.LinearFilter;cache.minFilter=T.LinearMipmapLinearFilter;
    cache.generateMipmaps=true;cache.needsUpdate=true;
    return cache;
  }
  function texel(data,size,x,y,layer){
    const fx=x*size-.5,fy=y*size-.5,ix=Math.floor(fx),iy=Math.floor(fy);
    const u=fx-ix,v=fy-iy,wrap=i=>((i%size)+size)%size;
    const p=(i,j)=>data[(wrap(j)*size+wrap(i))*4+layer]/255;
    const a=p(ix,iy),b=p(ix+1,iy),c=p(ix,iy+1),d=p(ix+1,iy+1);
    return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;
  }
  function transmission(data,size,sun,t,wind,cover){
    if(!data||cover<=0||sun.y<.002)return 1;
    const up=Math.max(.012,sun.y),fade=sm(.025,.18,sun.y),wx=t*wind*.001,wy=wx*.4;
    let tr=1;
    for(let layer=0;layer<4;layer++){
      const h=3.15-layer*.55,altitude=(h-1.5)/1.65,weight=[.65,.95,1,.8][layer];
      const x=(sun.x/up*h+wx)/SPAN_KM,y=(-sun.z/up*h+wy)/SPAN_KM;
      const low=.78-cover*.25+altitude*altitude*.035-(1-weight)*.01;
      const den=sm(low-.021,low+.031,texel(data,size,x,y,layer))*weight;
      tr*=1-(1-Math.exp(-den*.89/Math.max(up,.065)))*fade;
    }
    return tr;
  }
  const api={SIZE,SPAN_KM,build,sampler,texture,transmission};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.RiptideCloudAtlas=api;
})(typeof window!=='undefined'?window:globalThis);
