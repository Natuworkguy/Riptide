// Production Pose interpolation with real Three quaternions and anime
// face geometry. Custom mesh armature export remains on its old curve.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
globalThis.window=globalThis;globalThis.self=globalThis;
vm.runInThisContext(fs.readFileSync('static/vendor/three/three.min.js','utf8'));
const T=window.RiptideThree;
globalThis.World={M:100,lin:c=>new T.Color(c),custom:{},PARTS:[],stageHooks:[],PRESETS:{},keyed:(_p,_k,_t,v)=>v};
globalThis.SceneEd={extras:[],add(){}};globalThis.document={addEventListener(){}};
globalThis.Actors={blinkAt:()=>0,mouthAt:()=>({open:0,wide:0,round:0,talking:false})};
vm.runInThisContext(fs.readFileSync('static/pose.js','utf8').replace('const Pose =','globalThis.Pose ='));
vm.runInThisContext(fs.readFileSync('static/toon.js','utf8').replace('const Toon =','globalThis.Toon ='));
const a={Head:[0,0,0],'@shape:artist':[.1,1,0],'@look':[0,-24,0]},b={Head:[0,80,0],'@shape:artist':[.9,1,0],'@look':[0,24,0]};
const P=how=>({type:'model',poseKeys:[{t:0,pose:a,...(how?{ease:how}:{})},{t:1,pose:b}]});
const near=(x,y)=>assert(Math.abs(x-y)<1e-7,[x,y]);
assert.deepEqual(Pose.poseAt(P('step'),.9999),a);
assert.deepEqual(Pose.poseAt(P('step'),1),b);
near(Pose.poseAt(P('linear'),.25).Head[1],20);
near(Pose.poseAt(P('linear'),.25)['@shape:artist'][0],.3);
near(Pose.poseAt(P(),.25).Head[1],12.5);
near(Pose.poseAt(P(),.25)['@shape:artist'][0],.225);
assert.deepEqual(Pose.poseAt(P('smooth'),.25),Pose.poseAt(P(),.25));
assert.deepEqual(Pose.poseAt({...P('step'),type:'mesh'},.25),Pose.poseAt(P(),.25));
const release={type:'model',poseKeys:[{t:0,ease:'step',pose:{'@shape:artist':[.9,1,0]}},{t:1,pose:{}}]};
assert.deepEqual(Pose.poseAt(release,.8),release.poseKeys[0].pose);
assert.deepEqual(Pose.poseAt(release,1),{});
const actor={id:'original',type:'toon',style:'anime',build:'adult',hairStyle:'bob',height:1.7,acts:[{t:0,do:'idle',mood:'neutral'}],
 poseKeys:[{t:0,ease:'step',pose:{'@look':[0,-24,0]}},{t:1,pose:{'@look':[0,24,0]}}]};
const eyes=(p,t)=>Toon.figure(p,t).userData.toon.skull.userData.drawnEyes.map(e=>e.gaze.slice());
const t=.75,actual=eyes(actor,t),held=eyes({...actor,poseKeys:[],pose:actor.poseKeys[0].pose},t),next=eyes({...actor,poseKeys:[],pose:actor.poseKeys[1].pose},t);
assert.deepEqual(actual,held);assert.notDeepEqual(actual,next);
assert.deepEqual(eyes(actor,1),eyes({...actor,poseKeys:[],pose:actor.poseKeys[1].pose},1));
console.log('PASS actual quaternion pose interpolation, scalar ownership, exact hold boundary, custom mesh legacy curve, built-in anime eye geometry.');
