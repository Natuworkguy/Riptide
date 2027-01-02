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
assert.equal(JSON.parse(JSON.stringify(a.userData)).toonOf,P.id);
assert(!Object.keys(a.userData).includes('toon')&&a.userData.toon.skull===skull);
console.log('Anime head geometry',A);
assert(A.meshes>=20&&A.verts>10000&&A.invalid===0&&A.degenerate===0,A);
assert.equal(skull.userData.drawnEyes.length,2);
// Authored facial guide normals must stay finite and unit-length, even when
// combined with actual sculpted nose/cheek normals. Other meshes are untouched.
skull.traverse(n=>{
 if(!n.isMesh||!n.geometry.attributes.normal)return;
 const normals=n.geometry.attributes.normal;
 const used=n.geometry.index?new Set(n.geometry.index.array):Array.from({length:normals.count},(_,i)=>i);
 for(const i of used){
  const x=normals.getX(i),y=normals.getY(i),z=normals.getZ(i);
  assert(Number.isFinite(x+y+z));
  const len=Math.hypot(x,y,z);assert(len>.94&&len<1.06,len);
 }
});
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
// Proportion, actual textured iris vertex data, satin lock colour, and skinned
// garment detail are bounded mesh work, not painted full-screen surfaces.
const headHeights=P.height/(2*a.userData.toon.B.head*a.userData.toon.B.skull[1]*a.userData.toon.k);
assert(headHeights>6&&headHeights<8.5,headHeights);
let iris=0,locks=0,skinned=0,totalVertices=0,textile=0,pocket=0,complexion=0;
a.traverse(n=>{
  if(!n.isMesh||!n.geometry.attributes.position)return;
  totalVertices+=n.geometry.attributes.position.count;
  if(n.material.vertexColors&&n.material.userData.toon==='face'){
    iris++;
    const colours=n.geometry.attributes.color;assert(colours&&colours.count===n.geometry.attributes.position.count);
    assert(Array.from(colours.array).every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  }
  if(n.material.vertexColors&&n.material.userData.toon==='hair')locks++;
  if(n.material.vertexColors&&n.material.userData.toon==='cloth'){
    const rgb=n.geometry.attributes.color;assert(rgb&&rgb.count===n.geometry.attributes.position.count);
    assert(Math.min(...rgb.array)<.985&&Math.max(...rgb.array)>.95);textile++;
  }
  if(n.material.vertexColors&&n.material.userData.toon==='skin'){
    const rgb=n.geometry.attributes.color;assert(rgb&&rgb.count===n.geometry.attributes.position.count);
    assert(Math.min(...rgb.array)<.97&&Math.max(...rgb.array)===1);complexion++;
  }
  if(n.userData.animeGarment==='pocket'){assert(n.isSkinnedMesh&&n.geometry.index.count>0);pocket++;}
  if(n.isSkinnedMesh){skinned++;assert(n.geometry.attributes.skinWeight&&n.geometry.index.count>0);}
});
assert.equal(iris,2);assert(locks>=16);assert(skinned>=7);assert(textile>=1&&pocket===1&&complexion===1);assert(totalVertices<250000);
// Scrub hundreds of distinct gaze positions in the same actor. Dynamic
// surface-patch memory (including reserved iris vertex colours) is bounded.
for(let i=0;i<320;i++){const x=Math.sin(i*.81),y=Math.cos(i*.33);for(const e of skull.userData.drawnEyes)e.place(x,y);}
const cache=Toon.animeCacheUsage();assert(cache.bytes<=cache.limit&&cache.entries<=1152,cache);
console.log('Dynamic facial cache budget',cache);
console.log('Authored adult proportions and bounded geometry',{headHeights,iris,locks,skinned,totalVertices,textile,pocket,complexion});
// Existing Look keys are the sole direction input. The pupils acquire the
// new fixation first, the head/neck then follow, and rooted hair tips lag
// and settle. With no simulation history, arbitrary scrub/revisit is exact.
World.findPart=(arr,id)=>({P:arr.find(p=>p.id===id)});
const aim=World.stageHooks[0],talking={...P,id:'turning',blink:false,looks:[{t:0,at:[0,1.62,3]},{t:1,at:[1.8,1.62,1.4]},{t:2,at:null}]};
const stateAt=t=>{
 const group=new T.Group(),node=World.custom.toon(talking,t);group.add(node);group.updateMatrixWorld(true);
 const h=node.children[0].userData.toon,ctx={B:{props:group},o:{objects:[talking]},ground:0,t};
 aim(ctx);const snapshot=()=>({head:h.head.quaternion.toArray(),neck:h.neck.quaternion.toArray(),gaze:h.skull.userData.drawnEyes.map(e=>e.gaze.slice()),hair:h.skull.children.filter(n=>n.userData.hairFollow!=null&&n.morphTargetInfluences).map(n=>n.morphTargetInfluences.slice())});
 const out=snapshot();aim(ctx);assert.deepEqual(snapshot(),out,'same-frame restaging must not accumulate the turn');
 return {out,h};
};
const beforeLook=stateAt(.95),earlyLook=stateAt(1.083),middleLook=stateAt(1.18),settledLook=stateAt(1.70),releasedLook=stateAt(2.70);
const angle=(a,b)=>new T.Quaternion(...a).angleTo(new T.Quaternion(...b));
const hairPeak=x=>Math.max(...x.out.hair.flat());
assert(earlyLook.out.gaze[0][0]-beforeLook.out.gaze[0][0]>.25,earlyLook.out);
assert(angle(beforeLook.out.head,earlyLook.out.head)<.18,earlyLook.out);
assert(angle(beforeLook.out.head,settledLook.out.head)>.18,settledLook.out);
assert(hairPeak(middleLook)>.08&&hairPeak(settledLook)<hairPeak(middleLook)*.16,[hairPeak(middleLook),hairPeak(settledLook)]);
assert(hairPeak(releasedLook)<.04,releasedLook.out);
assert.deepEqual(stateAt(1.18).out,middleLook.out);
let morphBytes=0;for(const n of middleLook.h.skull.children.filter(n=>n.userData.hairFollow!=null&&n.morphTargetInfluences)){const g=n.geometry;assert(g.morphTargetsRelative&&g.morphAttributes.position.length===4);
 for(const key of ['position','normal'])for(const a of g.morphAttributes[key]){
  morphBytes+=a.array.byteLength;assert(Array.from(a.array).every(Number.isFinite));
  if(key==='position')assert(a.getX(0)===0&&a.getY(0)===0&&a.getZ(0)===0);
 }
 // At each full author-created tip extreme the indexed hair surface
 // remains real nondegenerate geometry, not a sprite or rigid rotation.
 for(const target of g.morphAttributes.position){
  const p=g.attributes.position,idx=g.index.array,A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3(),D=new T.Vector3();
  const v=(out,i)=>out.fromBufferAttribute(p,i).add(D.fromBufferAttribute(target,i));
  for(let i=0;i<idx.length;i+=3){v(A,idx[i]);v(B,idx[i+1]).sub(A);v(C,idx[i+2]).sub(A);assert(B.cross(C).lengthSq()>1e-16);}
 }
}
assert(morphBytes<1024*1024,morphBytes);
console.log('Deterministic eye-lead/head follow/hair settlement',{earlyEye:earlyLook.out.gaze[0][0],earlyHead:angle(beforeLook.out.head,earlyLook.out.head),settledHead:angle(beforeLook.out.head,settledLook.out.head),hairPeak:hairPeak(middleLook),lateHair:hairPeak(settledLook),morphBytes});
const castA={...P,id:'actor-a',look:'actor-b'},castB={...P,id:'actor-b',look:'actor-a'};
const mutual=(reverse)=>{const group=new T.Group(),a=World.custom.toon(castA,1.2),b=World.custom.toon(castB,1.2);
 a.position.set(-80,0,0);b.position.set(80,0,95);group.add(...(reverse?[b,a]:[a,b]));group.updateMatrixWorld(true);
 const ctx={B:{props:group},o:{objects:[castA,castB]},ground:0,t:1.2};
 const values=()=>[a,b].map(x=>{const h=x.children[0].userData.toon;return [h.head.quaternion.toArray(),h.neck.quaternion.toArray(),h.skull.userData.drawnEyes.map(e=>e.gaze.slice())];});
 aim(ctx);const result=values();aim(ctx);assert.deepEqual(values(),result);return result;
};
assert.deepEqual(mutual(false),mutual(true),'mutual eye contact must not depend on cast traversal order');
// The standard pose editor's manual @look is meaningful on drawn anime
// eyes too (there are no conventional Eye bones). Manual head key motion
// also contributes to the same rooted follow-through morphs.
const baseGaze=Toon.figure(P,.7).userData.toon.skull.userData.drawnEyes[0].gaze[0];
globalThis.Pose={poseAt:(_p,t)=>({'@look':[0,t*30],Head:[0,t*50,0]})};
const direct=Toon.figure(P,.7).userData.toon.skull;
assert(direct.userData.drawnEyes[0].gaze[0]-baseGaze>.35,[direct.userData.drawnEyes[0].gaze[0],baseGaze]);
assert(direct.children.filter(n=>n.userData.hairFollow!=null).some(n=>n.morphTargetInfluences.some(w=>w>.05)));
delete globalThis.Pose;
// Exercise the production FilmLook shadow fitting using real Three objects,
// before the separate actual Chromium portrait verifies the rendered pixels.
World.findPart=(arr,id)=>({P:arr.find(p=>p.id===id)});
vm.runInThisContext(fs.readFileSync('static/filmlook.js','utf8'));
const look=World.stageHooks[World.stageHooks.length-1], scene=new T.Scene(),props=new T.Group();
props.add(World.custom.toon(P,.6));scene.add(props);props.traverse(n=>{if(n.isMesh)n.castShadow=true;});
const sun=new T.DirectionalLight(0xffffff,3),hemi=new T.HemisphereLight(0xffffff,0x444444,1);
sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0004;sun.shadow.normalBias=2;sun.shadow.radius=4;
Object.assign(sun.shadow.camera,{left:-2500,right:2500,bottom:-2500,top:2500,near:10,far:40000});
sun.shadow.camera.updateProjectionMatrix();sun.position.set(10000,12000,15000);sun.target.position.set(0,0,0);scene.add(sun,sun.target,hemi);scene.updateMatrixWorld(true);
const B={scene,props,sun,hemi},cam=new T.PerspectiveCamera(25,1.3,5,4e6);
const stage=(dist,style='toon',render='preview',ground='none')=>{
  cam.position.set(0,155,dist);cam.lookAt(0,145,0);cam.updateMatrixWorld(true);
  look({B,o:{style,render,ground,objects:[P]},cam});
  return sun.shadow.camera.right-sun.shadow.camera.left;
};
assert.equal(stage(195),600);assert.equal(sun.shadow.mapSize.x,2048);
let pigments=0;props.traverse(n=>{if(n.userData.animePigment){pigments++;assert(!n.castShadow);}});assert(pigments>=15);
assert(sun.shadow.normalBias<2&&Math.abs(sun.shadow.bias)<.0004);
assert.equal(stage(750),5000);assert.equal(sun.shadow.normalBias,2);assert.equal(sun.shadow.bias,-.0004);assert.equal(sun.shadow.radius,4);
assert.equal(stage(195,'natural'),5000);
assert.equal(stage(195,'toon','native'),5000);
assert.equal(stage(195,'toon','preview','field'),5000);
assert.equal(stage(195),600);assert.equal(stage(195),600);
// Same renderer hook translates a mapped, editable matte source but leaves
// untagged high-metal PBR surfaces alone and restores exact sources.
const sourceMap=new T.Texture(),sourceNormal=new T.Texture(),sourceRoughness=new T.Texture();
const source=new T.MeshStandardMaterial({color:'#748b9a',map:sourceMap,normalMap:sourceNormal,roughnessMap:sourceRoughness,roughness:.74});
const metal=new T.MeshStandardMaterial({metalness:.9,roughness:.2});
const matteMesh=new T.Mesh(new T.BoxGeometry(10,10,10),source),metalMesh=new T.Mesh(new T.BoxGeometry(10,10,10),metal);
props.add(matteMesh,metalMesh);stage(195);
assert(matteMesh.material.isMeshToonMaterial);assert.equal(matteMesh.material.map,sourceMap);
assert.equal(matteMesh.material.normalMap,sourceNormal);assert.equal(matteMesh.material.roughnessMap,sourceRoughness);assert.equal(metalMesh.material,metal);
const shader={uniforms:{},fragmentShader:'#include <lights_toon_pars_fragment> #include <lights_toon_fragment> reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance'};
matteMesh.material.onBeforeCompile(shader);
assert(shader.uniforms.uCelBands&&shader.uniforms.uCelAccentMix);assert.equal(shader.uniforms.uCelSurface.value.x,.74);assert.equal(shader.uniforms.roughnessMap.value,sourceRoughness);assert(shader.fragmentShader.includes('texture2D(roughnessMap,vRoughnessMapUv).g'));assert(shader.fragmentShader.includes('reflectedLight.directSpecular'));
const editColor=new T.Color('#bd6a90');source.color.copy(editColor);source.roughness=.23;stage(195);assert.equal(shader.uniforms.uCelSurface.value.x,.23);
assert(matteMesh.material.color.equals(editColor));stage(195,'natural');
assert.equal(matteMesh.material,source);assert.equal(metalMesh.material,metal);

cam.userData.prop='custom-camera';cam.userData.focusAxial=210;
look({B,o:{style:'toon',render:'preview',ground:'none',objects:[{id:'custom-camera',type:'camera',focusOn:'custom-model'},{id:'custom-model',type:'model'}]},cam});
assert.equal(sun.shadow.camera.right-sun.shadow.camera.left,600);
cam.userData.focusAxial=800;
look({B,o:{style:'toon',render:'preview',ground:'none',objects:[{id:'custom-camera',type:'camera',focusOn:'custom-model'},{id:'custom-model',type:'model'}]},cam});
assert.equal(sun.shadow.camera.right-sun.shadow.camera.left,5000);
console.log('PASS: actual sculpted anime anatomy, gaze, expression, blink, material/garment detail, bounded close shadow map and legacy isolation.');
{
// Use the production Actors speech alignment and timed-mouth implementation,
// not the earlier stub. Distinct takes of the same words may have the exact
// same total duration, count and sample length but different pauses/energy.
vm.runInThisContext(fs.readFileSync('static/actors.js','utf8').replace('const Actors =','globalThis.Actors ='));
const voiceText='Mom blue',envA=Array(60).fill(20),envB=Array(60).fill(90);
const takeA={text:voiceText,hz:50,env:envA,words:[[0,.30],[.45,1.2]]},takeB={text:voiceText,hz:50,env:envB,words:[[0,.50],[.70,1.2]]};
const lineA={text:voiceText,t:0,vox:takeA},lineB={text:voiceText,t:0,vox:takeB};
assert.equal(Actors.wordsOf(lineA)[0].s1,.30);assert.equal(Actors.wordsOf(lineB)[0].s1,.50);assert.equal(Actors.wordsOf(lineA)[1].s0,.45);
const va=Actors.mouthAt({say:[lineA]},.15),vb=Actors.mouthAt({say:[lineB]},.15);
assert(vb.energy-va.energy>.5);assert.deepEqual(Actors.mouthAt({say:[lineA]},.15),va);
const talkingAnime={...P,id:'dialogue',blink:false,acts:[{t:0,do:'idle',mood:'surprised'}],say:'Mom, we found the blue box.',sayAt:.50,sayRate:7};
const candidates=[];for(let t=.51;t<5.1;t+=.01)candidates.push({t,lip:Actors.mouthAt(talkingAnime,t)});
const peak=k=>candidates.reduce((a,b)=>(b.lip[k]*b.lip.articulation>a.lip[k]*a.lip.articulation?b:a));
const vPress=peak('press'),vRound=peak('round'),vTuck=peak('tuck'),vWide=candidates.filter(x=>x.lip.round<.15&&x.lip.press<.10).reduce((a,b)=>b.lip.wide>a.lip.wide?b:a);
const mouthAt=(t,q=talkingAnime)=>Toon.figure(q,t).userData.toon.skull.userData.animeMouth;
const closed=mouthAt(vPress.t),rounded=mouthAt(vRound.t),tucked=mouthAt(vTuck.t),wide=mouthAt(vWide.t),emotion=mouthAt(.1);
assert(vPress.lip.press>.65&&closed.closed&&closed.aperture<.009&&!closed.teeth,[vPress,closed]);
assert(emotion.open>.60 && emotion.aperture>.055,emotion); // expression only outside speech
assert(rounded.round>.60&&rounded.width<wide.width*.82,[rounded,wide]);
assert(tucked.tuck>.6&&tucked.teeth,[vTuck,tucked]);
assert(mouthAt(vRound.t,{...talkingAnime,mouth:'line'}).closed&&!mouthAt(vRound.t,{...talkingAnime,mouth:'line'}).teeth);
assert.equal(mouthAt(vRound.t,{...talkingAnime,mouth:'none'}),undefined);
const active=Toon.figure(talkingAnime,vRound.t).userData.toon,quiet=Toon.figure({...talkingAnime,say:''},vRound.t).userData.toon;
assert(active.head.quaternion.angleTo(quiet.head.quaternion)>.001);
const bound=Toon.animeCacheUsage();assert(bound.bytes<=bound.limit);
console.log('Actual anime dialogue mouth shapes',{closed,rounded,tucked,wide,emotion,voicedEnergy:[va.energy,vb.energy]});
console.log('PASS: timed speech take isolation, closed bilabials even in emotion, round vowels, F/V teeth, actual speech-coupled head and bounded geometry.');
}
