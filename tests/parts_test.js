// Model mode's precise parts, without a browser: node tests/parts_test.js. The editor around them is stood in for, so
// this checks what parts.js itself does: makes the two parts on the floor a centimetre apart, shows their sizes and the
// fit, runs the drop test from the inspector's button, and plays the drop with the box landing on the floor and the
// lid inside it, then puts both back.
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert'), S0 = path.join(__dirname, '../static/');
globalThis.window = globalThis; globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(S0 + 'vendor/three/three.min.js', 'utf8'));
const T = window.RiptideThree;
globalThis.Dynamics = require(S0 + 'dynamics.js'); globalThis.Cad = require(S0 + 'cad.js');
const objs = [], M = 100;
let raf = []; globalThis.requestAnimationFrame = f => raf.push(f); globalThis.performance = { now: () => 0 };
let now = 0; const tick = ms => { now += ms; const r = raf; raf = []; r.forEach(f => f(now)); };
globalThis.performance.now = () => now;
const timeouts = []; globalThis.setTimeout = (f) => timeouts.push(f);
globalThis.status = () => {}; globalThis.setMode = () => {};
globalThis.UI = { toast() {}, menu() {} };
globalThis.document = { addEventListener() {} };
// a prop's points in the world (metres, floor at 0): mesh v turned YXZ by turn, moved by at
const worldPts = P => { const q = new T.Quaternion().setFromEuler(new T.Euler(...(P.turn || [0,0,0]).map(d => d*Math.PI/180), 'YXZ')), out = [];
  for (let i = 0; i < P.mesh.v.length; i += 3) out.push(new T.Vector3(P.mesh.v[i], P.mesh.v[i+1], P.mesh.v[i+2]).applyQuaternion(q).add(new T.Vector3(...P.at))); return out; };
const box = P => { const pts = worldPts(P), lo = [1e9,1e9,1e9], hi = [-1e9,-1e9,-1e9]; for (const p of pts) ['x','y','z'].forEach((k,i)=>{lo[i]=Math.min(lo[i],p[k]);hi[i]=Math.max(hi[i],p[k]);});
  return { size: hi.map((h,i)=>h-lo[i]), mid: [(lo[0]+hi[0])/2, lo[1], (lo[2]+hi[2])/2], lift: lo[1], lo, hi }; };
let selected = null, n = 0;
globalThis.Modeler = { on: true, parts: () => objs, stage() {}, box, look() {}, get selected() { return selected; } };
globalThis.World = { available: true, M, ensureIds: l => l.forEach(P => P.id ||= 'p' + (++n)), stage: () => ({}), pending: 0 };
const extras = []; globalThis.SceneEd = { extras, select: id => selected = objs.find(P => P.id === id), record() {}, refreshUI() {}, redraw() {}, frame() {}, api: {} };
vm.runInThisContext(fs.readFileSync(S0 + 'parts.js', 'utf8').replace('const Parts =', 'globalThis.Parts ='));
const [body, lid] = Parts.slidingBox();
const mm = v => +(v * 1000).toFixed(3);
assert.deepStrictEqual(box(body).size.map(mm), [60, 40, 80]); assert.deepStrictEqual(box(lid).size.map(mm), [57, 2, 78.5]);
assert.strictEqual(mm(box(body).lift), 0); assert.strictEqual(mm(box(lid).lift), 0);
assert.strictEqual(+((box(lid).lo[0] - box(body).hi[0]) * 1000).toFixed(3), 10, 'a centimetre apart');
const h = extras[0].inspectorTop(body);
assert(/Gap round the lid: <b>0.3 mm<\/b>/.test(h) && /lift its front 0.6 mm/.test(h) && /data-cadact="drop"/.test(h));
const before = body.at.slice();
extras[0].click({ dataset: { cadact: 'drop' } }); timeouts.shift()();
assert(Parts.last.pass, 'survives a metre');
assert.strictEqual((extras[0].inspectorTop(body).match(/class="cadrow/g) || []).length, 6);
tick(1); for (let i = 0; i < 400 && raf.length; i++) tick(1000 / 60);
assert(Math.abs(box(body).lift) < 5e-4, 'the box ends on the floor');
const bb = box(body), lb = box(lid);
assert(lb.lo[0] >= bb.lo[0] - 1e-4 && lb.hi[0] <= bb.hi[0] + 1e-4 && lb.lo[2] >= bb.lo[2] - 1e-4 && lb.hi[2] <= bb.hi[2] + 1e-4, 'the lid is still in the box');
timeouts.forEach(f => f());
assert.deepStrictEqual(body.at, before); assert.strictEqual(body.turn, undefined);
console.log('ok parts: made, inspected, dropped, played and put back');
