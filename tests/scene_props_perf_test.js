// Exercise the actual Three object graph without rasterization; verifies caching
// and animation independently of hardware/driver timing. Run with node.
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
globalThis.window = globalThis; globalThis.self = globalThis;
const root = path.join(__dirname, '../static');
vm.runInThisContext(fs.readFileSync(path.join(root,'vendor/three/three.min.js'),'utf8'));
globalThis.S = {w:640,h:360,dur:4,layers:[]};
globalThis.R3D = {_:{cameraState:()=>({zoom:1,x:320,y:180,orbit:0,tilt:0,dolly:0})}};
vm.runInThisContext(fs.readFileSync(process.env.RIPTIDE_WORLD_JS || path.join(root,'world3d.js'),'utf8'));
const L={id:'props-test',p:{pace:100},in:0}; S.layers=[L];
const box=(id,at=[0,0,0])=>({type:'box',id,at,size:[1,1,1],finish:'plastic',color:'#cab39a'});
const props=Array.from({length:100},(_,i)=>({type:'group',id:'g'+i,at:[i*.1,0,0],children:Array.from({length:10},(_,j)=>box(i+'-'+j,[j*.1,0,0]))}));
const dyn={...box('moving'),keys:{at:[{t:0,v:[0,0,0]},{t:2,v:[2,0,0]}]}};
const body=box('body'), other=box('live');
World.simTag=(_,t)=>'@sim'+t;
World.simPose=(P,t)=>P===body?{x:[0,t,0],q:[0,0,0,1]}:null;
World.custom.testmoving=(P,t)=>new RiptideThree.Group();
other.type='testmoving';
const o={...World.DEFAULTS,sky:'studio',ground:'none',objects:[...props,dyn,body,other]};
const first=World.stage(L,o,0).B;
const byId=(B,id)=>B.props.children.find(n=>n.userData.partId===id);
const before=props.map(P=>byId(first,P.id)), moved=byId(first,'moving'), fell=byId(first,'body');
const timings=[];
let B;
for(let i=1;i<=12;i++) {let t=performance.now(); B=World.stage(L,o,i/12).B;timings.push(performance.now()-t);}
const retained=props.filter((P,i)=>byId(B,P.id)===before[i]).length;
assert.strictEqual(byId(B,'moving').position.x,100);
assert.strictEqual(byId(B,'body').position.y,100);
assert.notStrictEqual(byId(B,'moving'),moved);assert.notStrictEqual(byId(B,'body'),fell);
if(!process.env.RIPTIDE_BASELINE) {
 assert.strictEqual(retained,100);
 const old=byId(B,'g0'), old1=byId(B,'g1'); props[0].children[0].at[0]=2;
 B=World.stage(L,o,1.1).B;assert.notStrictEqual(byId(B,'g0'),old);assert.strictEqual(byId(B,'g1'),old1);
 assert.strictEqual(byId(B,'g0').children[0].position.x,200);
 World.version++;B=World.stage(L,o,1.2).B;assert.notStrictEqual(byId(B,'g1'),old1);
 o.objects.splice(0,1);B=World.stage(L,o,1.3).B;assert(!byId(B,'g0'));
 assert.strictEqual(B.props.children.length,o.objects.length);
}
console.log(JSON.stringify({retained,staticMeshes:1000,samples:12,stageMedianMs:+timings.sort((a,b)=>a-b)[6].toFixed(2)}));
