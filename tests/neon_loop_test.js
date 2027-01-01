// Headless contracts for the preset and the measured RGB seam difference. The browser smoke independently runs the renderer.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const S={w:1280,h:720,dur:5,layers:[{id:1,name:'Kept',type:'rect',p:{}}]};
let uid=2;
const c={S,FPS:30,COMMANDS:[],LIVE:{ops:{}},makeLayer(type,p,name){const L={type,p,name,id:uid++,keys:{}};S.layers.push(L);return L;},
  setKey(L,k,t,v,ease){(L.keys[k]??=[]).push({t,v,ease});},tidyGroups(){},setSelection(){},refresh(){},status(){},freshLayer:null};
vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../static/neonloop.js'),'utf8'),c);
const ops=c.LIVE.ops;
assert.equal(typeof ops.make_neon_loop,'function');
assert.equal(typeof ops.check_loop_seam,'function');
assert.throws(()=>ops.make_neon_loop({cycles:0}),/1 to 8/);
assert.throws(()=>ops.make_neon_loop({palette:'bad'}),/vermilion/);
assert.throws(()=>ops.make_neon_loop({title:'   '}),/title/);
assert.equal(S.layers.length,1);
const result=ops.make_neon_loop({title:'New creative work',cycles:2,palette:'electric'});
assert.equal(result.period,2.5);
assert.equal(result.duration,5);assert.equal(result.frames,150);assert.equal(S.layers[0].name,'Kept');
const G=S.layers.find(L=>L.id===result.id),children=S.layers.filter(L=>L.parent===G.id);
assert.equal(G.p.gloop,2.5);assert.equal(children.length,7);
assert.equal(children.find(L=>L.name==='Title').p.text,'New creative work');
assert.equal(children.find(L=>L.name==='Neon frame').p.stroke,'#45c8ff');
for(const L of children)for(const rows of Object.values(L.keys)){
  assert.equal(rows[0].t,0);assert.equal(rows.at(-1).t,2.5);assert.equal(rows[0].v,rows.at(-1).v);
  assert.equal(rows[0].ease,'sineInOut');
}
const compare=vm.runInContext('NeonLoop.compare',c);
assert.equal(compare([0,10,20,255],[0,10,20,255]).max,0);
const m=compare([0,10,20,255,100,20,5,255],[20,20,20,255,100,20,5,255]);
assert.equal(m.changed_percent,50);assert.equal(m.mean,5);assert.equal(m.max,20);
assert.throws(()=>compare([1],[1,2]),/equally sized/);
console.log('PASS: valid bounded options, seven native editable layers preserved, symmetric keys, matching and changed RGBA pixels, MCP registrations');
