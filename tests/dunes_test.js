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
console.log('PASS: bounded dune geometry, real relief, slope, smooth seamless ripple texture',min,max,slope*180/Math.PI);
