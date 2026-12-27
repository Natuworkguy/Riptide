// Verify the actual HDRI preprocessing, with real Three's float conversion;
// the optional renderer/loader stands in for the GPU and on-disk HDR parser.
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert');
globalThis.window=globalThis;globalThis.self=globalThis;
const root=path.join(__dirname,'../static');
vm.runInThisContext(fs.readFileSync(path.join(root,'vendor/three/three.min.js'),'utf8'));
const T=window.RiptideThree;
let source, sampled, disposed=0, fail=false;
window.RiptideThree={...T,HDRLoader:class{load(_,ok){ok(source);}},PMREMGenerator:class{
  fromEquirectangular(t){sampled=t;if(fail)throw new Error('fixture');return{texture:new T.Texture()};}
  dispose(){disposed++;}
}};
globalThis.World={PARTS:[],custom:{},M:100,version:0,renderer:{},deg:x=>x*Math.PI/180};
globalThis.SceneEd={extras:[],redraw(){}};
globalThis.S={assets:{hdri:{kind:'hdri',src:'fixture',name:'fixture'},bad:{kind:'hdri',src:'bad',name:'bad'}}};
globalThis.document={createElement:()=>({addEventListener(){}}),body:{appendChild(){}}};
globalThis.status=()=>{};
vm.runInThisContext(fs.readFileSync(path.join(root,'library.js'),'utf8'));
const data=new Uint16Array(2048*1024*4);
const h=T.DataUtils.toHalfFloat; data.fill(h(1));
data[0]=h(13);data[4]=h(5);data[2048*4]=h(5);data[2048*4+4]=h(1); // 6 average (not half-float bit-pattern average)
source=new T.DataTexture(data,2048,1024,T.RGBAFormat,T.HalfFloatType);
let sourceDisposed=false;source.addEventListener('dispose',()=>sourceDisposed=true);
const B={scene:new T.Scene()}; const o={hdri:'hdri',hdriTurn:25,hdriPower:75};
assert(World.hdriHook(B,o));assert.strictEqual(sampled.image.width,1024);assert.strictEqual(sampled.image.height,512);
assert.strictEqual(T.DataUtils.fromHalfFloat(sampled.image.data[0]),6);
assert.strictEqual(B.scene.background,source);assert.strictEqual(B.scene.background.image.width,2048);
assert(!sourceDisposed);assert.strictEqual(World.pending,0);assert.strictEqual(disposed,1);
assert.strictEqual(B.scene.environmentIntensity,.75);
assert(World.hdriHook(B,o));assert.strictEqual(disposed,1,'cached filtered environment reused');
source=new T.DataTexture(new Float32Array(1024*512*4),1024,512,T.RGBAFormat,T.FloatType);
fail=true;assert(!World.hdriHook(B,{hdri:'bad'}));assert.strictEqual(World.pending,0);assert.strictEqual(disposed,2);
console.log('HDRI: full-resolution background preserved, linear half-float averaging, cached lighting and failure cleanup passed.');
