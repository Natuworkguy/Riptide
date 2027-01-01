const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
globalThis.window=globalThis;globalThis.self=globalThis;const root=path.join(__dirname,'../static');
vm.runInThisContext(fs.readFileSync(path.join(root,'vendor/three/three.min.js'),'utf8'));
globalThis.World={M:100,PARTS:[],custom:{},MATERIAL_FIELDS:{},version:0};globalThis.SceneEd={extras:[]};globalThis.document={addEventListener(){}};
for(const f of ['pose.js','mesh.js','uvlayout.js','armature.js'])vm.runInThisContext(fs.readFileSync(path.join(root,f),'utf8'));
const T=RiptideThree,m=()=>({v:[0,0,0,1,0,0,0,1,0,1,1,0,0,2,0,1,2,0],f:[[0,1,3,2],[2,3,5,4]]}),close=(a,b)=>Math.abs(a-b)<1e-5;
const rig=mesh=>Armature.jointEdit(Armature.create(mesh),mesh,'add_joint',{parent:'j1',name:'Bend',at:[-.5,1,0]});
let n=0;const test=(name,f)=>{f();console.log('ok',name);n++;};
test('parent hierarchy and local rest transforms compose; invalid cycle and duplicate names refused',()=>{const a=m(),r=rig(a),b=Armature.jointEdit(r,a,'add_joint',{parent:'j2',name:'Tip',at:[0,1,0]});assert.deepEqual(Armature.restPoints(b),[[.5,0,0],[0,1,0],[0,2,0]]);assert.throws(()=>Armature.jointEdit(b,a,'edit_joint',{joint:'j2',parent:'j3'}),/parent/);assert.throws(()=>Armature.jointEdit(b,a,'add_joint',{parent:'j1',name:'Bend'}),/name/);assert.throws(()=>Armature.jointEdit(b,a,'remove_joint',{joint:'j2'}),/leaf/);});
test('proximity weights normalized and nearer joint favoured, no mutation',()=>{const a=m(),r=rig(a),b=Armature.autoWeights(r,a);assert.equal(r.weights,null);assert.equal(b.weights.length,6);for(const w of b.weights)assert(close(w.reduce((s,x)=>s+x[1],0),1));assert(b.weights[0].find(x=>x[0]==='j1')[1]>.9);assert(b.weights[4].find(x=>x[0]==='j2')[1]>.5);});
test('precise multi-point weight assignment retains unaffected points and resets rest editing constraints',()=>{const a=m(),b=Armature.autoWeights(rig(a),a),r=Armature.setWeight(b,a,'j2',[4,5],.75);assert.deepEqual(r.weights[0],b.weights[0]);for(const w of r.weights.slice(4)){assert(close(w.find(x=>x[0]==='j2')[1],.75));assert(close(w.reduce((s,x)=>s+x[1],0),1));}assert.throws(()=>Armature.setWeight(b,a,'j2',[100],.5),/indices/);assert.throws(()=>Armature.jointEdit(b,a,'edit_joint',{joint:'j2',name:'No'}),/Unbind/);});
test('real Three SkinnedMesh deforms cage corners and preserves UV seams; parent transforms do not corrupt bind',()=>{let a=UVLayout.unwrap(UVLayout.mark(m(),['2,3'])),r=Armature.autoWeights(rig(a),a);r=Armature.setWeight(r,a,'j1',[0,1,2,3],1);r=Armature.setWeight(r,a,'j2',[4,5],1);const g=Mesh.geometry(a),P={id:'x',name:'Arm',mesh:a,armature:r,pose:{Bend:[0,0,90]}};const sk=Armature.skin(P,g,new T.MeshStandardMaterial(),0),parent=new T.Group();parent.position.set(65,40,20);parent.rotation.y=.3;parent.scale.setScalar(1.5);parent.add(sk);parent.updateMatrixWorld(true);sk.skeleton.update();const idx=g.cageIndices.indexOf(4),pos=new T.Vector3().fromBufferAttribute(sk.geometry.attributes.position,idx);sk.applyBoneTransform(idx,pos);assert(close(pos.x,-1)&&close(pos.y,1),pos.toArray());const bottom=g.cageIndices.indexOf(0),b=new T.Vector3().fromBufferAttribute(sk.geometry.attributes.position,bottom);sk.applyBoneTransform(bottom,b);assert(close(b.x,0)&&close(b.y,0));assert.deepEqual(Array.from(g.attributes.uv.array),Array.from(sk.geometry.attributes.uv.array));assert.equal(sk.geometry.attributes.skinIndex.count,g.attributes.position.count);assert.equal(sk.skeleton.bones[1].name,'Bend');});
test('normal pose keys sample real quaternion animation tracks; saved project data round trips',()=>{const a=m(),r=Armature.autoWeights(rig(a),a),P={name:'Rig',mesh:a,armature:r,poseKeys:[{t:0,pose:{Bend:[0,0,0]}},{t:2,pose:{Bend:[0,0,90]}}]},p=JSON.parse(JSON.stringify(P));Armature.validateRig(p.armature,p.mesh);const sk=Armature.skin(p,Mesh.geometry(a),new T.MeshStandardMaterial(),1);const b=sk.skeleton.bones[1];assert(close(new T.Euler().setFromQuaternion(b.quaternion).z,Math.PI/4));const c=Armature.clip(p,sk);assert.equal(c.tracks.length,2);assert.equal(c.duration,2);assert(c.tracks[1].times.length>=49);assert(c.tracks[1].name.endsWith('.quaternion'));});
test('bound rig blocks topology-changing operations instead of silently losing skin or UVs',()=>{const a=m(),P={mesh:a,armature:Armature.autoWeights(rig(a),a)};assert.throws(()=>Mesh.splitPicked(P,['2,3']),/armature/);assert.throws(()=>Mesh.simplify(P,.5),/armature/);assert.equal(P.mesh.f.length,2);});
const reachRig=mesh=>{let r=rig(mesh);r=Armature.jointEdit(r,mesh,'add_joint',{parent:'j2',name:'Tip',at:[0,1,0],turn:[15,25,0]});return Armature.autoWeights(r,mesh);};
test('IK hits reachable target, bends toward pole and preserves unrelated tip rotation',()=>{
  const a=m(),r=reachRig(a),pose={Tip:[15,-20,30]},copy=JSON.stringify([r,pose]),result=Armature.solveReach(r,a,pose,'j3',[1.1,1,.3],[.2,0,2]);
  assert(result.reachable&&result.error_m<1e-5,JSON.stringify(result));assert.deepEqual(result.pose.Tip,pose.Tip);assert.equal(JSON.stringify([r,pose]),copy);
  const neg=Armature.solveReach(r,a,pose,'j3',[1.1,1,.3],[.2,0,-2]);assert(neg.reachable&&neg.error_m<1e-5);assert.notDeepEqual(neg.pose.Root,result.pose.Root);
});
test('IK clamps unreachable and handles folded or collinear requests',()=>{
  const a=m(),r=reachRig(a),root=Armature.restPoints(r)[0],length=Math.hypot(.5,1)+1;
  const far=Armature.solveReach(r,a,{},'j3',[5,0,0]);assert(!far.reachable&&close(Math.hypot(...far.achieved.map((x,i)=>x-root[i])),length));
  const near=Armature.solveReach(r,a,{},'j3',root);assert(!near.reachable&&close(near.error_m,Math.hypot(.5,1)-1));
  let q=Armature.jointEdit(Armature.create(a),a,'add_joint',{parent:'j1',name:'Elbow',at:[0,1,0]});q=Armature.jointEdit(q,a,'add_joint',{parent:'j2',name:'End',at:[0,1,0]});q=Armature.autoWeights(q,a);
  assert(Armature.solveReach(q,a,{},'j3',root).error_m<1e-5);
  assert(Armature.solveReach(q,a,{},'j3',[.5,2,0],[.5,3,0]).error_m<1e-5);
});
test('IK works with a rotated non-root parent and arbitrary rest orientations',()=>{
 const a=m();let r=Armature.create(a);r=Armature.jointEdit(r,a,'add_joint',{parent:'j1',name:'Shoulder',at:[.1,.3,.1],turn:[30,45,15]});r=Armature.jointEdit(r,a,'add_joint',{parent:'j2',name:'Elbow',at:[.2,.6,.1],turn:[-20,5,35]});r=Armature.jointEdit(r,a,'add_joint',{parent:'j3',name:'Hand',at:[.1,.65,.05]});r=Armature.autoWeights(r,a);
 const pose={Root:[22,43,15],Shoulder:[11,12,13],Hand:[31,17,19]},skin=Armature.skin({mesh:a,armature:r,pose},Mesh.geometry(a),new T.MeshStandardMaterial(),0);skin.updateMatrixWorld(true);
 const A=skin.skeleton.bones[1].getWorldPosition(new T.Vector3()).divideScalar(World.M).toArray();
 for(let i=0;i<80;i++){const t=A.map((x,j)=>x+.45*Math.sin(i*1.17+j*2));const result=Armature.solveReach(r,a,pose,'j4',t,[.2,1,.9]);assert(result.reachable&&result.error_m<1e-5,JSON.stringify(result));assert.deepEqual(result.pose.Root,pose.Root);assert.deepEqual(result.pose.Hand,pose.Hand);}
 assert.throws(()=>Armature.solveReach(r,a,pose,'j2',[0,1,0]),/two parent/);assert.throws(()=>Armature.solveReach(r,a,pose,'j4',[0,Infinity,0]),/finite/);
});
console.log(`${n} passed`);
