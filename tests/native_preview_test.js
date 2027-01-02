// Exercise the production native.js scheduling code with delayed status/frame replies.
// Run: node tests/native_preview_test.js (no Blender, network or real project).
'use strict';
const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict');
const requests = [], stages = [], paints = [];
const camera = { position: {clone: () => ({divideScalar(){return this},y:0,toArray:()=>[0,0,0]})}, quaternion:{}, fov:50, userData:{} };
class Vector3 { applyQuaternion(){return this} toArray(){return [0,0,-1]} }
const ctx = {save(){},restore(){},fillRect(){},fillText(){},drawImage(img){paints.push(img.src)}};
const mock = {window:{RiptideThree:{Vector3}}, World:{M:100,FIELDS:['ground'],version:0,
  draw(){},prepareFrame:async()=>{},loaded:async()=>{}, stateKey:JSON.stringify,bars(){},optics:()=>null,
  stage(L,o,t){ stages.push([L.id,mock.S.w,mock.S.h,mock.S.layers.includes(L)]);return { B:{},cam:camera }; }},
  S:{w:640,h:360,layers:[]}, setTimeout, clearTimeout, AbortController,
  visibleAt:()=>true, state:L=>L.p, Image:class {async decode(){}}, status(){},
  fetch(url,opts){ if(url.startsWith('/api/native/status')) return Promise.resolve({json:async()=>({available:true})});
    return new Promise(resolve=>requests.push({job:JSON.parse(opts.body),signal:opts.signal,
      reply:src=>resolve({ok:true,json:async()=>({image:src})})})); }
};
vm.createContext(mock);
vm.runInContext(fs.readFileSync('static/native.js','utf8')+'\nthis.Native=Native;',mock);
const {Native,World}=mock;
const layer=id=>({id,type:'world',p:{render:'native',ground:'floor'}});
function draw(L,t=0){Native.beginScene();if(L)World.draw(ctx,L,L.p,t);Native.endScene()}
let current; mock.render=()=>draw(current);
const wait=async(fn)=>{const deadline=Date.now()+5000;while(!fn()){assert(Date.now()<deadline,'timed out');await new Promise(r=>setTimeout(r,10))}};
(async()=>{
  current=layer(1); mock.S.layers=[current]; draw(current);
  await wait(()=>requests.length===1);
  for(let i=0;i<15;i++)draw(current);
  await new Promise(r=>setTimeout(r,300));
  assert.equal(requests.length,1,'redrawing must not duplicate a pending request');
  requests[0].reply('red'); await wait(()=>Native.views.get(current)?.img?.src==='red');
  const old=current, oldView=Native.views.get(old);
  // Replacement document with identical layer ID and properties must never show old pixels.
  current=layer(1);mock.S={w:640,h:360,layers:[current]}; paints.length=0;draw(current);
  assert.equal(Native.views.size,1);assert.equal(oldView.img,null);assert.deepEqual(paints,[]);
  await wait(()=>requests.length===2);
  requests[1].reply('blue');await wait(()=>Native.views.get(current)?.img?.src==='blue');
  const blue=Native.views.get(current);
  draw(current,1);await wait(()=>requests.length===3);
  mock.S.layers=[];current=null;draw(null);
  assert.equal(Native.views.size,0);assert.equal(blue.img,null);assert.equal(requests[2].signal.aborted,true);
  requests[2].reply('late');await new Promise(r=>setTimeout(r,50));
  assert.equal(Native.views.size,0);assert.equal(blue.img,null);
  // Nested page: same global project object is temporarily swapped. Stage must use
  // the nested dimensions and layers, not the open page's restored contents.
  const nested=layer(8), root=mock.S, outerLayers=root.layers;
  Native.beginScene(); Object.assign(root,{w:300,h:200,layers:[nested]});
  World.draw(ctx,nested,nested.p,0);Object.assign(root,{w:640,h:360,layers:outerLayers});Native.endScene();
  await wait(()=>requests.length===4);
  assert.deepEqual(stages.at(-1),[8,300,200,true]);
  assert.equal(requests[3].job.width,300);assert.equal(requests[3].job.height,200);
  assert.equal(mock.S,root);draw(null);requests[3].reply('nested');
  await new Promise(r=>setTimeout(r,50));assert.equal(Native.views.size,0);
  // A final from a deleted project must not be published into its successor.
  current=layer(1);mock.S.layers=[current];
  const final=World.prepareFrame(0);await wait(()=>requests.length===5);
  assert.equal(requests[4].job.quality,'final');
  current=layer(1);mock.S={w:640,h:360,layers:[current]};draw(current);
  requests[4].reply('stale-final');
  await assert.rejects(final,/page changed/);assert.equal(Native.finals.size,0);
  mock.S.layers=[];current=null;draw(null);
  World.optics=()=>({fStop:8,sensorHeight:24,focus:.5});
  const physical=await Native.describe(layer(9),{render:'native'},0,640,360,'final');
  assert.equal(physical.camera.fStop,8); assert.equal(physical.camera.sensorHeight,24); assert.equal(physical.camera.focus,.5);
  console.log('native preview: duplicate requests, reused IDs, cancellation, nesting and stale exports OK');
})().catch(e=>{console.error(e);process.exitCode=1});
