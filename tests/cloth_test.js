const assert = require('node:assert/strict');
const D = require('../static/dynamics.js');
const distance = (a, b, i, j) => Math.hypot(...[0,1,2].map(d => a[i*3+d] - b[j*3+d]));
function run() {
  const nx=18, ny=12;
  const W=D.world({wind:[7,0,3]});
  const points=(i,j)=>[2*i/(nx-1)-1, 2-j/(ny-1), 0];
  const c=W.addCloth({cols:nx,rows:ny,points,mass:.35,pinned:i=>i===0,stretch:.98,bend:.24,thick:.004,passes:2,turbulence:.4});
  const initial=c.x.slice();
  for(let f=0;f<100;f++) W.step();
  assert(c.x.every(Number.isFinite));
  for(let j=0;j<ny;j++) assert(distance(initial,c.x,j*nx,j*nx)<1e-10);
  assert(distance(initial,c.x,nx-1,nx-1)>.15,'wind should move the free edge');
  let strain=0;
  for(let j=0;j<ny;j++) for(let i=0;i<nx-1;i++){
    const k=j*nx+i;strain=Math.max(strain,Math.abs(distance(c.x,c.x,k,k+1)/(2/(nx-1))-1));
  }
  assert(strain<.10,'stretch constraint is ineffective: '+strain);
  return c.x;
}
assert.deepEqual(run(),run(),'repeatability');
{
  const W=D.world({wind:[0,0,0]});
  const body=W.addBody({shapes:[{kind:'sphere',r:.35}],x:[0,.8,0],fixed:true});
  const c=W.addCloth({cols:16,rows:16,points:(i,j)=>[1.4*i/15-.7,1.4,1.4*j/15-.7],mass:.4,thick:.008,passes:2,bend:.12});
  for(let f=0;f<120;f++) W.step();
  assert(c.x.every(Number.isFinite));
  let near=100, floor=100;
  for(let k=0;k<c.n;k++){
    floor=Math.min(floor,c.x[k*3+1]);
    near=Math.min(near,Math.hypot(c.x[k*3]-body.x[0],c.x[k*3+1]-body.x[1],c.x[k*3+2]-body.x[2]));
  }
  assert(floor>=.008-1e-5,'floor penetration '+floor);
  assert(near>=.35+.008-1e-5,'sphere penetration '+near);
  assert(near<.4,'cloth did not touch sphere');
}
{
  const fold=selfCollision=>{
    const W=D.world({ground:null,gravity:[0,0,0],wind:[0,0,0]});
    // A folded sheet with opposing nonadjacent grid vertices at the same position.
    const c=W.addCloth({cols:9,rows:4,points:(i,j)=>[Math.abs(i-4)*.12,j*.12,0],mass:.1,thick:.016,passes:2,selfCollision});
    W.step();
    return distance(c.x,c.x,0,8);
  };
  assert(fold(false)<1e-8);
  assert(fold(true)>.015,'fold contact did not separate overlapped particles');
}
{
  const W=D.world({wind:[50,0,30],gravity:[0,-9.81,0],ground:null});
  const c=W.addCloth({cols:9,rows:8,points:(i,j)=>[i*.1,1-j*.1,0],mass:.012,thick:.002,pinned:i=>i===0,
    pin:(i,j,t)=>[t*.3,1-j*.1+.1*Math.sin(t),0],passes:3,drag:2});
  for(let f=0;f<90;f++)W.step();
  assert(c.x.every(Number.isFinite));
  for(let j=0;j<8;j++){
    const k=(j*9)*3;assert(Math.abs(c.x[k]-.45)<1e-7 && Math.abs(c.x[k+1]-(1-j*.1+.1*Math.sin(1.5)))<1e-7,'animated pin failed');
  }
}
console.log('cloth simulation: deterministic gust, fixed and moving pins, stable stretch, sphere/floor contact, nonadjacent vertex self-contact, strong-gust stability');
