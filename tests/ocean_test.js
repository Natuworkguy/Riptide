const assert=require('node:assert/strict');
const Ocean=require('../static/ocean.js');
// Values from native/ocean.py at identical world positions and time.
const fixture=[[0,-1,1,[-.805985326898457,-1.025084179571511,-.44994652360109105,0]],
 [2.5,.4,3,[-1.551186962958543,-.5935871600439111,-.23154632495070265,0]],
 [-7.2,-3.1,8,[1.838169249714988,-.5009680693663873,.07240544707863657,.2742974830803979]],
 [30,10,32,[.9932940369795159,-.2258359079565557,.19434659711617058,.0238488773623239]]];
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
console.log('Ocean: native spectrum parity, time, calm water, curvature and bounded mesh verified');
