// No packages: the actual bundled Three.js and model import helpers.
const assert=require('node:assert/strict');
global.window=global;require('../static/vendor/three/three.min.js');
const M=require('../static/modelimport.js');
global.FileReader=class {
  async readAsDataURL(b) { try { this.result='data:'+b.type+';base64,'+Buffer.from(await b.arrayBuffer()).toString('base64');this.onload(); } catch(e) { this.onerror(e); } }
};
const file=(name,contents,type='')=>new File([contents],name,{type});
const model=doc=>file('device.gltf',JSON.stringify({asset:{version:'2.0'},...doc}));
const bin=file('mesh data.bin',new Uint8Array([1,2,3,4]));
const image=file('albedo.png',new Uint8Array([5,6,7,8]));
const source={buffers:[{uri:'mesh%20data.bin',byteLength:4}],images:[{uri:'textures/albedo.png'}],
  nodes:[{translation:[1,2,3]}],skins:[{joints:[0]}],animations:[{name:'Turn',channels:[],samplers:[]}]};
(async()=>{
  const unrelated=file('other.png',new Uint8Array([0]));
  const result=await M.prepare([model(source),bin,image,unrelated]);
  assert.equal(result.length,2);assert.equal(result[1],unrelated);
  const parsed=JSON.parse(await result[0].text());
  assert.match(parsed.buffers[0].uri,/^data:application\/octet-stream;base64,AQIDBA==$/);
  assert.match(parsed.images[0].uri,/^data:image\/png;base64,BQYHCA==$/);
  assert.deepEqual(parsed.nodes,source.nodes);assert.deepEqual(parsed.skins,source.skins);
  assert.deepEqual(parsed.animations,source.animations);
  assert.equal((await M.prepare([result[0]]))[0],result[0]);
  await assert.rejects(M.prepare([model(source),bin]),/Missing "textures\/albedo.png"/);
  await assert.rejects(M.prepare([model(source),bin,image,file('albedo.png','duplicate')]),/More than one/);
  await assert.rejects(M.prepare([model({buffers:[{uri:'https://example.invalid/x.bin'}]}),bin]),/external path/);
  await assert.rejects(M.prepare([model({buffers:[{uri:'..\/x.bin'}]}),bin]),/external path/);
  const a = new ArrayBuffer(134),dv = new DataView(a);
  dv.setUint32(80,1,true);[0,0,0,100,0,0,0,50,30].forEach((v,i)=>dv.setFloat32(96+i*4,v,true));
  const geo=M.stlGeometry(RiptideThree,a);geo.computeBoundingBox();
  const size=geo.boundingBox.getSize(new RiptideThree.Vector3());
  assert(Math.abs(size.x-.1)<1e-6 && Math.abs(size.y-.03)<1e-6 && Math.abs(size.z-.05)<1e-6);
  const ascii=new TextEncoder().encode('solid test\nfacet normal 0 0 1\n outer loop\n vertex 0 0 0\n vertex 100 0 0\n vertex 0 50 30\n endloop\nendfacet\nendsolid test\n');
  const b=M.stlGeometry(RiptideThree,ascii.buffer);
  assert.deepEqual(Array.from(geo.attributes.position.array),Array.from(b.attributes.position.array));
  assert.throws(()=>M.stlGeometry(RiptideThree,new ArrayBuffer(30)),/Unreadable/);
  dv.setFloat32(96,Infinity,true);assert.throws(()=>M.stlGeometry(RiptideThree,a),/invalid vertices/);
  console.log('Model import: split glTF keeps transforms/skins/animations; missing, ambiguous and external references rejected; binary/ASCII STL metre scale and invalid triangles tested');
})().catch(e=>{console.error(e);process.exit(1)});
