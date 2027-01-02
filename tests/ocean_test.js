const assert=require('node:assert/strict');
const Ocean=require('../static/ocean.js');
// Values from native/ocean.py at identical world positions and time.
const fixture=[[0.0, -1.0, 1.0, [0.6963340990743185, 0.16836259228463604, -0.07421916672729686, 0.042335278457257174]], [2.5, 0.4, 3.0, [1.7335650247610004, -0.018670491456948768, -0.1183744777477844, 0.875]], [-7.2, -3.1, 8.0, [-0.39418208751522327, -0.049011005823747913, -0.021301022482308755, 0.0]], [30.0, 10.0, 32.0, [1.7095316700362875, 0.1389971169255197, 0.12403878341552356, 0.011561039397313358]]];
const s=Ocean.sampler(1,.7,2.8);
const u=Ocean.uniforms({Vector4:class {constructor(...v){this.v=v}}});assert.equal(u.uWaveRows.value.length,51);assert.equal(u.uWavePhases.value.length,51);assert(Ocean.glsl().includes('uWaveRows[NW]'));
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
// Packed original scalar microstructure: deterministic, bounded, periodic,
// distinct capillary layers and no per-world or per-frame texture allocation.
const small=Ocean.foamBuild(64);assert.deepEqual(small,Ocean.foamBuild(64));
const means=[0,0,0,0];let different=0;for(let i=0;i<small.length;i+=4){for(let c=0;c<4;c++)means[c]+=small[i+c]/255;if(small[i+2]!==small[i+3])different++;}
assert(means.every(v=>v/(64*64)>.1&&v/(64*64)<.9));assert(different>64*64*.9);
for(const [x,y] of [[0,0],[.037,-14.12],[-372.421,5.01],[2.39,3.19]])assert(Math.abs(Ocean.foamPatch(x,y)-Ocean.foamPatch(x+Ocean.FOAM_SPAN,y+Ocean.FOAM_SPAN))<1e-10);
const T={DataTexture:class{constructor(data,width,height){this.image={data,width,height}}},RGBAFormat:1,UnsignedByteType:1,NoColorSpace:0,RepeatWrapping:1,LinearFilter:1,LinearMipmapLinearFilter:2};
const tile=Ocean.foamTexture(T);assert.equal(Ocean.foamTexture(T),tile);assert.equal(tile.image.data.length,512*512*4);assert(tile.generateMipmaps);
console.log('Ocean foam/capillary atlas: deterministic independent fields, periodicity and shared texture verified');
