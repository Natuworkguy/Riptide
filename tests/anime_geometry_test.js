// The production Toon mesh builder, using real Three geometry in Node. This
// catches invalid or degenerate topology even without a browser/GPU.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
globalThis.window=globalThis;globalThis.self=globalThis;
vm.runInThisContext(fs.readFileSync('static/vendor/three/three.min.js','utf8'));
const T=window.RiptideThree;
globalThis.World={M:100,lin:c=>new T.Color(c),custom:{},PARTS:[],stageHooks:[],PRESETS:{},keyed:(_p,_k,_t,v)=>v};
globalThis.SceneEd={extras:[],add(){}};
let blink=0;
globalThis.Actors={blinkAt:()=>blink,mouthAt:()=>({open:0,wide:0,round:0,talking:false})};
vm.runInThisContext(fs.readFileSync('static/toon.js','utf8').replace('const Toon =','globalThis.Toon ='));
const P={id:'fixture',type:'toon',build:'adult',style:'anime',height:1.7,hairStyle:'bob',acts:[{t:0,do:'idle',mood:'neutral'}]};
const summary=(skull)=>{
 let meshes=0,verts=0,degenerate=0,invalid=0;
 skull.traverse(n=>{
   if(!n.isMesh||!n.visible)return;
   meshes++;
   const p=n.geometry.attributes.position,idx=n.geometry.index?.array;
   if(!p)return;
   verts+=p.count;
   invalid+=Array.from(p.array).filter(x=>!Number.isFinite(x)).length;
   if(!idx)return;
   for(let i=0;i<idx.length;i+=3){
     const a=new T.Vector3().fromBufferAttribute(p,idx[i]),b=new T.Vector3().fromBufferAttribute(p,idx[i+1]).sub(a),c=new T.Vector3().fromBufferAttribute(p,idx[i+2]).sub(a);
     if(b.cross(c).lengthSq()<1e-16)degenerate++;
   }
 });
 return {meshes,verts,degenerate,invalid};
};
assert(Toon.styles.some(([k])=>k==='anime'));
const a=Toon.figure(P,.6),skull=a.userData.toon.skull,A=summary(skull);
console.log('Anime head geometry',A);
assert(A.meshes>=20&&A.verts>10000&&A.invalid===0&&A.degenerate===0,A);
assert.equal(skull.userData.drawnEyes.length,2);
const before=skull.children.map(n=>n.geometry?.uuid).join(',');
skull.userData.drawnEyes[0].place(.8,-.3);
assert.notEqual(skull.children.map(n=>n.geometry?.uuid).join(','),before);
const surprise=Toon.figure({...P,acts:[{t:0,do:'idle',mood:'surprised'}]},.6).userData.toon.skull;
assert.notEqual(summary(surprise).verts,A.verts);
blink=1;
const closed=Toon.figure(P,.6).userData.toon.skull;
assert(summary(closed).meshes<A.meshes);
blink=0;
const round=Toon.figure({...P,style:'round'},.6).userData.toon.skull;
assert(!round.userData.drawnEyes);
const again=Toon.figure(P,.6).userData.toon.skull;
assert.deepEqual(summary(again),A);
console.log('PASS: actual sculpted anime topology, gaze, expression, blink, original style isolation.');
