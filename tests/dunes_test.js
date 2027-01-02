const D=require('../static/dunes.js'), assert=require('node:assert/strict');
const g=D.grid(0,0,1);
assert.equal(g.position.length/3,25345);
assert.equal(g.uv.length/2,25345);
assert.equal(g.indices.length/3,50496);
assert(g.position.every(Number.isFinite));
assert(D.height(0,0,0)===0);
assert.deepEqual(D.center(-7.9,7.9),[0,0]);
assert.deepEqual(D.center(-8.1,8.1),[-16,16]);
let min=0,max=0, slope=0;
for(let x=-160;x<=160;x+=.5)for(let z=-160;z<=160;z+=.5){
  const h=D.height(x,z,Math.hypot(x,z));min=Math.min(min,h);max=Math.max(max,h);
  const dx=(D.height(x+.25,z,Math.hypot(x+.25,z))-D.height(x-.25,z,Math.hypot(x-.25,z)))/.5,
    dz=(D.height(x,z+.25,Math.hypot(x,z+.25))-D.height(x,z-.25,Math.hypot(x,z-.25)))/.5;
  slope=Math.max(slope,Math.atan(Math.hypot(dx,dz)));
}
assert(min<-1&&max>3&&slope<.75);
for(let i=0;i<100;i++){
  const u=i/99,v=(i*29%99)/99;
  assert(Math.abs(D.ripple(u,v)-D.ripple(u+1,v))<1e-9);
  assert(Math.abs(D.ripple(u,v)-D.ripple(u,v-1))<1e-9);
}
const gm=D.grid(32,-16,100),surface=D.surfaceSampler(32,-16,100);
const posOnly=D.grid(32,-16,100,false,true),flat=D.grid(32,-16,100,true);
assert.deepEqual(posOnly.position,gm.position);assert.equal(posOnly.uv,null);assert.equal(posOnly.indices,null);
assert(flat.position.every((v,i)=>i%3===1?v===0:v===gm.position[i]));
assert.deepEqual(flat.indices,gm.indices);
let maxError=0;
for(let i=0;i<gm.indices.length;i+=73*3){
  const [a,b,c]=gm.indices.slice(i,i+3);
  const q=[0,1,2].map(k=>(gm.position[a*3+k]*.24+gm.position[b*3+k]*.37+gm.position[c*3+k]*.39)/100);
  maxError=Math.max(maxError,Math.abs(surface(q[0],q[2])-q[1]));
}
assert(maxError<.002, maxError);
console.log('Exact radial mesh sampling max error',maxError);
console.log('PASS: bounded dune geometry, real relief, slope, smooth seamless ripple texture',min,max,slope*180/Math.PI);
