// Evaluates the actual Guidebook (function bodies left intact), without the editor.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const context={navigator:{platform:'Linux'},document:{querySelector(){}}};vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../static/guidebook.js'),'utf8')+'\nthis.book=GUIDEBOOK;',context);
const {GUIDES,PATHS,CATS}=context.book,by=new Map(GUIDES.map(g=>[g.id,g]));
assert.equal(by.size,GUIDES.length);assert.equal(new Set(PATHS.map(p=>p.id)).size,PATHS.length);const cats=new Set(CATS.map(x=>x[0]));
for(const g of GUIDES){assert(cats.has(g.cat),g.id);assert(g.steps.length&&g.steps.every(s=>typeof s[0]==='string'&&s[0]),g.id);}
for(const p of PATHS){assert(p.g.every(id=>by.has(id)),p.id);if(p.chapters)assert.equal(p.chapters.reduce((n,x)=>n+x[2],0),p.g.length,p.id);}
const course=PATHS.find(p=>p.id==='learn-3d');assert.equal(course.chapters.length,6);assert.equal(course.g.length,30);assert.equal(new Set(course.g).size,30);assert.equal(course.g.at(-1),'learn-3d-capstone');for(const id of ['model-views','model-exact','model-edges','model-uv-layout','materials3d','model-armature','model-reach','world','scene-editor','softlights','shots','keyframes','3d-rigid-bodies','cloth-motion','3d-emitters','pathtrace','glb-out','export'])assert(course.g.includes(id),id);
for(const id of ['first','model','world','product','cartoon','film-desk'])assert(PATHS.some(p=>p.id===id),id);for(const id of ['directions','cloth-motion','model-uv-layout','model-armature','particles'])assert(by.has(id),id);
const cap=by.get('learn-3d-capstone');assert(cap.demo&&cap.steps.length===11);assert(cap.steps.slice(0,10).every(s=>typeof s[2]==='function'&&typeof s[3]==='function'));assert(cap.steps.at(-1)[4].check);
console.log(`${GUIDES.length} unique guides, ${PATHS.length} valid paths, 6 Learn 3D chapters / 30 ordered guides, 11-step capstone`);
