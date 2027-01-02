const F=require('../static/fielddata.js'),assert=require('node:assert/strict');
const p=F.levels.map((_,i)=>F.points(0,-8,.75,.96,i));
assert.deepEqual(p.map(x=>x.length),[4738,12436,15985]);
for(const [lod,a] of p.entries()){
  assert(a.every(v=>Number.isFinite(v.x+v.y+v.z+v.h)&&Math.hypot(v.x,v.z)>3.5&&v.phase>=0&&v.phase<8));
  const b=F.points(8,-8,.75,.96,lod),pb=new Map(b.map(x=>[x.x+','+x.z,x]));
  const common=a.filter(x=>pb.has(x.x+','+x.z));assert(common.length>100);
  assert(common.every(x=>JSON.stringify(x)===JSON.stringify(pb.get(x.x+','+x.z))));
  const g=F.template(lod,7,false,true),gp=F.template(lod,7,true);
  assert(g.position.every(Number.isFinite)&&g.index.every(i=>i<g.position.length/3));
  assert(g.position.length>gp.position.length);
}
for(let phase=0;phase<8;phase++)assert(Math.abs(F.bend(0,4,phase,6,true)-F.bend(6,4,phase,6,true))<1e-9);
assert.equal(F.terrainHeight(0,0),0);assert(Math.abs(F.canopy(0,0,0,.75,.96))<1e-8);
console.log('PASS: stable crop positions, LOD templates, looped wind and terrain');
