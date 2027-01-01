const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
globalThis.window=globalThis;globalThis.self=globalThis;
const root=path.join(__dirname,'../static');
vm.runInThisContext(fs.readFileSync(path.join(root,'vendor/three/three.min.js'),'utf8'));
globalThis.World={};globalThis.SceneEd={extras:[]};globalThis.document={addEventListener(){}};
for(const f of ['pose.js','motioncapture.js'])vm.runInThisContext(fs.readFileSync(path.join(root,f),'utf8'));
const T=RiptideThree,rig=new T.Group(),bones=[];
function bone(name,parent,p){let b=new T.Bone(); b.name=name;b.position.set(...p);parent.add(b);bones.push(b);return b;}
const hips=bone('Hips',rig,[0,0,0]),spine=bone('Spine',hips,[0,.2,0]),neck=bone('Neck',spine,[0,.4,0]);bone('Head',neck,[0,.25,0]);
for(const [side,s] of [['Left',1],['Right',-1]]) {
 const arm=bone(side+'Arm',spine,[s*.2,.4,0]),elbow=bone(side+'ForeArm',arm,[s*.3,0,0]);bone(side+'Hand',elbow,[s*.25,0,0]);
 const leg=bone(side+'UpLeg',hips,[s*.1,0,0]),knee=bone(side+'Leg',leg,[0,-.43,0]);bone(side+'Foot',knee,[0,-.43,0]);
}
World.poseHook(rig,{},0);rig.updateMatrixWorld(true);
const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([0,0,0, .1,0,0, 0,.1,0],3));
g.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,0,0,0,1,0,0,0,2,0,0,0],4));
g.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0],4));
const sk=new T.SkinnedMesh(g,new T.MeshBasicMaterial());rig.add(sk);sk.bind(new T.Skeleton(bones));
const original=bones.map(b=>b.quaternion.toArray()),weights=Array.from(g.attributes.skinWeight.array);
const example=MotionCapture.example(),result=MotionCapture.plan(rig,example,1);
assert.equal(result.keys.length,25);assert.equal(result.links,10);assert.equal(result.accepted,25);
assert.notDeepEqual(result.keys[12].pose.RightArm,result.keys[0].pose.RightArm);
assert.deepEqual(bones.map(b=>b.quaternion.toArray()),original);assert.deepEqual(Array.from(g.attributes.skinWeight.array),weights);
const project=JSON.parse(JSON.stringify({poseKeys:result.keys}));World.poseHook(rig,project,2);rig.updateMatrixWorld(true);
const {found}=Pose.rolesOf(rig),v=found.handr.getWorldPosition(new T.Vector3()).sub(found.forer.getWorldPosition(new T.Vector3())).normalize();
const p=example.frames[12].points,target=new T.Vector3(...p.rightWrist).sub(new T.Vector3(...p.rightElbow)).normalize();
assert(v.dot(target)>.9999);
bones.forEach((b,i)=>{b.quaternion.fromArray(original[i]);b.userData.rest=b.quaternion.clone();});rig.updateMatrixWorld(true);
const bad=MotionCapture.example();bad.frames[3].points={};bad.frames[4].points.rightWrist=[0,0,0,.1];
const hold=MotionCapture.plan(rig,bad);assert.equal(hold.dropped,1);assert(hold.missing.includes('forer'));assert.deepEqual(hold.keys[3].pose,hold.keys[2].pose);
assert.throws(()=>MotionCapture.parse({version:1,space:'wrong',frames:[]}));
const invalid=MotionCapture.example();invalid.frames[4].t=31;assert.throws(()=>MotionCapture.plan(rig,invalid),/times/);
console.log('Motion capture: 25 real skeleton keys, world direction, skin preservation, JSON round trip, missing data and input bounds passed.');
