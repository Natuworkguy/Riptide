// Real mesh engine topology and UV contracts, no renderer required: node tests/mesh_edges_test.js
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
globalThis.window = globalThis; globalThis.self = globalThis;
const root = path.join(__dirname, '../static');
vm.runInThisContext(fs.readFileSync(path.join(root, 'vendor/three/three.min.js'), 'utf8'));
globalThis.World = { M: 100, PARTS: [], custom: {}, MATERIAL_FIELDS: {}, version: 0 };
globalThis.SceneEd = { extras: [] }; globalThis.document = { addEventListener() {} };
vm.runInThisContext(fs.readFileSync(path.join(root, 'mesh.js'), 'utf8'));
let count = 0; const test = (name, fn) => { fn(); count++; console.log('ok', name); };
const fresh = () => Mesh.cube(2, 2, 2), closed = m => [...Mesh.edges(m).values()].every(e => e.faces.length === 2);
const meshOk = m => assert(m.f.every(f => f.length >= 3 && new Set(f).size === f.length && f.every(i => Number.isInteger(i) && i >= 0 && i < m.v.length / 3)));
test('cube ring through opposite quad edges stays on its connected ring', () => {
  const m = fresh(), seed = [...Mesh.edges(m).keys()][0], ring = Mesh.edgeRing(m, [seed]);
  assert.strictEqual(ring.length, 4); assert(ring.includes(seed)); assert.strictEqual(new Set(ring).size, 4);
  assert.strictEqual(Mesh.edges(m).size, 12); assert(closed(m));
});
test('split connected ring is closed and inserts one shared point per edge', () => {
  const m = fresh(), original = JSON.stringify(m), ring = Mesh.edgeRing(m, [[...Mesh.edges(m).keys()][0]]);
  const r = Mesh.splitEdges(m, ring); assert.strictEqual(JSON.stringify(m), original); assert.strictEqual(r.added, 4);
  assert.strictEqual(r.mesh.v.length / 3, 12); assert.strictEqual(r.mesh.f.length, 6); assert.strictEqual(r.edges.length, 8);
  assert(closed(r.mesh)); meshOk(r.mesh); assert.strictEqual(Mesh.edges(r.mesh).size, 16);
});
test('split preserves separate per-corner UVs on a seam', () => {
  const m = {v:[0,0,0, 1,0,0, 1,1,0, 0,1,0, 1,-1,0, 0,-1,0],f:[[0,1,2,3],[1,0,5,4]],uv:[[0,0, .4,0, .4,.4, 0,.4],[.9,.9, .5,.9, .5,.5, .9,.5]]};
  const r = Mesh.splitEdges(m, ['0,1']).mesh;
  assert(Mesh.uvOk(r)); assert.deepStrictEqual(r.f,[[0,6,1,2,3],[1,6,0,5,4]]);
  assert.deepStrictEqual(r.uv[0].slice(2,4),[.2,0]); assert.deepStrictEqual(r.uv[1].slice(2,4),[.7,.9]); assert.strictEqual(Mesh.edges(r).get('0,6').faces.length,2); meshOk(r);
});
test('boundary expansion follows one open rim and rejects a closed edge', () => {
  const m = {v:[0,0,0,1,0,0,1,1,0,0,1,0],f:[[0,1,2,3]]};
  assert.strictEqual(Mesh.edgeBoundary(m,['0,1']).length,4);
  const c = fresh(); assert.throws(()=>Mesh.edgeBoundary(c,[[...Mesh.edges(c).keys()][0]]),/boundary/);
});
test('shared endpoint moves once and source mesh is untouched', () => {
  const m = fresh(), E = [...Mesh.edges(m)], a = E[0], b = E.find(([k,e])=>k!==a[0] && [e.a,e.b].includes(a[1].a));
  const p = Mesh.moveEdges(m,[a[0],b[0]],[.2,0,0]); assert.strictEqual(p.points,3);
  assert(Math.abs(p.mesh.v[a[1].a*3]-m.v[a[1].a*3]-.2)<1e-6); assert.deepStrictEqual(p.mesh.f,m.f);
});
test('invalid or non-manifold split leaves mesh unchanged', () => {
  const m = {v:[0,0,0,1,0,0,0,1,0,0,-1,0,0,0,1],f:[[0,1,2],[1,0,3],[0,1,4]]}; const before=JSON.stringify(m);
  assert.throws(()=>Mesh.splitEdges(m,['0,1']),/non-manifold/); assert.throws(()=>Mesh.splitEdges(m,['40,41']),/valid/); assert.strictEqual(JSON.stringify(m),before);
});
console.log(`${count} passed`);
