const assert=require('node:assert/strict');
const C=require('../static/cloud-atlas.js');
const s=C.sampler(),a=new Float32Array(4),b=new Float32Array(4);
for(const [x,y] of [[.1,.2],[.67,.98],[-.23,.76],[.997,.004]]){
  s(x,y,a);s(x+1,y,b);assert(Math.max(...a.map((v,i)=>Math.abs(v-b[i])))<1e-6);
  s(x,y+1,b);assert(Math.max(...a.map((v,i)=>Math.abs(v-b[i])))<1e-6);
  for(const v of a)assert(v>=0&&v<=1);
}
s(.15,.31,a);const nativeSample=[.50131291,.54721469,.61482942,.60902107];
assert(Math.max(...a.map((v,i)=>Math.abs(v-nativeSample[i])))<1e-6);
const sample=C.build(48);assert.equal(sample.length,48*48*4);assert.deepEqual(sample,C.build(48));
assert(new Set(sample).size>120);
const coverage=level=>sample.reduce((n,v)=>n+(v/255>.78-level*.25),0);
assert(coverage(.85)>coverage(.45)&&coverage(.45)>coverage(.15));
assert.equal(C.SPAN_KM,64);
const sun={x:0,y:.8,z:-.6};
assert.equal(C.transmission(sample,48,sun,0,4,0),1);
const opaque=new Uint8Array(8*8*4).fill(255), transparent=new Uint8Array(8*8*4);
assert(C.transmission(opaque,8,sun,0,4,.6)<.1);
assert.equal(C.transmission(transparent,8,sun,0,4,.6),1);
assert.equal(C.transmission(sample,48,sun,20,4,.5),C.transmission(sample,48,sun,20,4,.5));

console.log('PASS deterministic periodic cloud layers and increasing cover');
