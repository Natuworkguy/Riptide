const assert=require('node:assert/strict');
const Ocean=require('../static/ocean.js');
// Values from native/ocean.py at identical world positions and time.
const fixture=[[0,-1,1,[-0.1711215668412855,-0.12485753023634577,0.02042049560003671,0]],
 [2.5,.4,3,[-0.8876600795120542,-0.10945178825255825,-0.1898759058301943,0]],
 [-7.2,-3.1,8,[-0.0931857018638728,-0.33823474928374436,0.07455593544101727,0]],
 [30,10,32,[1.5797020791943002,0.6628342994171486,0.229619563295743,0.21506923891364693]]];
const s=Ocean.sampler(1,.7,2.8);
for(const [x,z,d,want] of fixture) s(x,z,d).forEach((v,i)=>assert.ok(Math.abs(v-want[i])<1e-9));
assert.deepEqual(Ocean.sampler(0,0,2.8)(1,2,3),[0,0,0,0]);
assert.notDeepEqual(Ocean.sampler(1,.7,3)(2.5,.4,3),s(2.5,.4,3));
const far=Ocean.sampler(1,.7,2.8)(50000,0,50000);
assert.ok(far[0]<-190 && far[0]>-200 && far[1]===0 && far[2]===0 && far[3]===0);
const g=Ocean.grid();
assert.equal(g.count,22017);assert.equal(g.far[0],0);assert.ok(g.far.at(-1)>60000);
assert.equal(g.indices.length%3,0);
for(const ix of g.indices)assert.ok(ix<g.count);
let total=0,white=0,mean=0,squares=0,minJac=1;
for(let x=-50;x<=50;x+=.5)for(let z=-50;z<=50;z+=.5){
  const v=s(x,z,0),e=.01,a=s(x+e,z,0),b=s(x,z+e,0),jxx=1+(a[1]-v[1])/e,jzz=1+(b[2]-v[2])/e,jxz=(b[1]-v[1])/e,jzx=(a[2]-v[2])/e;
  minJac=Math.min(minJac,jxx*jzz-jxz*jzx);
  total++;mean+=v[0];squares+=v[0]**2;white+=v[3]>.4;
}
const rms=Math.sqrt(squares/total-(mean/total)**2);
assert(rms>.8&&rms<1.25&&white/total>.015&&white/total<.1&&minJac>.15,{rms,white:white/total,minJac});
console.log('Ocean: spectrum parity, time, calm water, curvature, foam coverage and no folded horizontal mesh verified',{rms,white:white/total,minJac});
