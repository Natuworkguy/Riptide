const assert=require('node:assert/strict'),G=require('../static/mountain-grid.js');
const h=(x,z)=>10*Math.sin(x*.07)+z*.035+Math.cos(z*.003)*30;
const [cx,cz]=G.centre(4645.8,-3409.7),a=G.build(cx,cz,h,1),b=G.build(cx+16,cz,h,1);
assert.equal(a.count,103499);assert.equal(a.sampled,81409);assert.equal(a.indices.length/3,156672);assert(a.count<640*640/3);
let area=0;
for(let i=0;i<a.indices.length;i+=3){const [u,v,w]=a.indices.subarray(i,i+3);assert(a.active[u]&&a.active[v]&&a.active[w]);const p=a.positions;const vx=p[3*v]-p[3*u],vz=p[3*v+2]-p[3*u+2],wx=p[3*w]-p[3*u],wz=p[3*w+2]-p[3*u+2];const signed=vz*wx-vx*wz;assert(signed>0);area+=signed/2;}
// Rings cover exactly one continuous square, with no overlaps or central hole.
assert.equal(area,(G.N*G.NEAR*2**(G.LEVELS-1))**2);
for(const [i,j,k,t] of a.seams){for(let c=0;c<3;c++)assert(Math.abs(a.positions[i*3+c]-(a.positions[j*3+c]*(1-t)+a.positions[k*3+c]*t))<1e-4);}
const shade=new Float32Array(a.count);for(let i=0;i<shade.length;i++)shade[i]=Math.sin(i*.1);G.stitch(shade,1,a.seams);for(const [i,j,k,t]of a.seams)assert(Math.abs(shade[i]-(shade[j]*(1-t)+shade[k]*t))<1e-7);
// Near vertices from the same world lattice retain exactly the same height
// when the camera crosses a centre cell (ignore stitched outermost edge).
const N=G.N,K=N+1,pts=new Map();for(let j=1;j<N;j++)for(let i=1;i<N;i++){const k=(j*K+i)*3;pts.set(a.positions[k]+','+a.positions[k+2],a.positions[k+1]);}let same=0;
for(let j=1;j<N;j++)for(let i=1;i<N;i++){const k=(j*K+i)*3,key=b.positions[k]+','+b.positions[k+2];if(pts.has(key)){assert.equal(b.positions[k+1],pts.get(key));same++;}}
assert(same>5000);const cached=G.build(cx+16,cz,h,1,a);assert(cached.reused>30000);assert.deepEqual(cached.positions,b.positions);assert.deepEqual(cached.indices,b.indices);console.log('Mountain clipmap: active vertices, full positive-winding area, exact seam heights/colors and stable near overlap',a.sampled,same);
