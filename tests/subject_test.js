// Select subject (static/subject.js), on its own: the max flow against a plain shortest-path max flow on random
// graphs, then the cut on made-up pictures: a red disc on a mottled green and blue background, a person-like shape of
// two colours on a busy background, and a subject whose colours also appear outside the box. Each is checked by how
// much of the true shape it gets (intersection over union).
const Subject = require('../static/subject.js');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok', m); };

// ---- max flow on random graphs ----
function plainMaxflow(n, edges, tw) {
  // nodes 0..n-1, source n, sink n+1; Edmonds-Karp on an adjacency matrix
  const N = n + 2, C = Array.from({ length: N }, () => new Float64Array(N));
  for (const [i, j, a, b] of edges) { C[i][j] += a; C[j][i] += b; }
  tw.forEach(([s, t], i) => { C[n][i] += s; C[i][n + 1] += t; });
  let flow = 0;
  for (;;) {
    const prev = new Int32Array(N).fill(-1); prev[n] = n; const q = [n];
    while (q.length && prev[n + 1] < 0) { const u = q.shift(); for (let v = 0; v < N; v++) if (prev[v] < 0 && C[u][v] > 0) { prev[v] = u; q.push(v); } }
    if (prev[n + 1] < 0) return flow;
    let b = Infinity; for (let v = n + 1; v !== n; v = prev[v]) b = Math.min(b, C[prev[v]][v]);
    for (let v = n + 1; v !== n; v = prev[v]) { C[prev[v]][v] -= b; C[v][prev[v]] += b; }
    flow += b;
  }
}
let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let agree = 0;
for (let trial = 0; trial < 200; trial++) {
  const n = 3 + Math.floor(rnd() * 30), edges = [], tw = [];
  for (let i = 0; i < n; i++) tw.push([rnd() < .4 ? Math.floor(rnd() * 20) : 0, rnd() < .4 ? Math.floor(rnd() * 20) : 0]);
  for (let k = 0; k < n * 3; k++) { const i = Math.floor(rnd() * n), j = Math.floor(rnd() * n); if (i !== j) edges.push([i, j, Math.floor(rnd() * 15), Math.floor(rnd() * 15)]); }
  const G = Subject.Graph(n, 8); for (const [i, j, a, b] of edges) G.addEdge(i, j, a, b); tw.forEach(([s, t], i) => G.addT(i, s, t));
  const f = G.maxflow();
  // addT nets the two; the plain one sees both, so it carries min(s, t) more per node
  const extra = tw.reduce((s, [a, b]) => s + Math.min(a, b), 0);
  if (f + extra === plainMaxflow(n, edges, tw)) agree++;
  else if (agree === trial) console.log('first mismatch at', trial, f + extra, plainMaxflow(n, edges, tw));
}
ok(agree === 200, `max flow matches a plain max flow on 200 random graphs (${agree})`);

// ---- the cut ----
function picture(W, H, paint) { const data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = paint(x, y), j = (y * W + x) * 4; data[j] = c[0]; data[j + 1] = c[1]; data[j + 2] = c[2]; data[j + 3] = 255; } return { data, width: W, height: H }; }
function iou(alpha, truth, W, H) { let i = 0, u = 0; for (let k = 0; k < W * H; k++) { const a = alpha[k] > 127, t = truth(k % W, Math.floor(k / W)); if (a && t) i++; if (a || t) u++; } return i / u; }
const noise = (x, y, s) => { const v = Math.sin(x * 12.9898 + y * 78.233 + s) * 43758.5453; return v - Math.floor(v); };

{ // a red disc on a mottled background of greens and blues
  const W = 400, H = 300, inD = (x, y) => (x - 200) ** 2 + (y - 150) ** 2 < 80 ** 2;
  const img = picture(W, H, (x, y) => inD(x, y) ? [200 + 40 * noise(x, y, 1), 30 + 30 * noise(x, y, 2), 30 + 20 * noise(x, y, 3)]
    : (Math.floor(x / 30) + Math.floor(y / 30)) % 2 ? [40 + 40 * noise(x, y, 4), 140 + 50 * noise(x, y, 5), 60] : [40, 80 + 40 * noise(x, y, 6), 170 + 50 * noise(x, y, 7)]);
  const t0 = Date.now(), r = Subject.cut(img, [100, 50, 300, 250]), j = iou(r.alpha, inD, W, H);
  ok(j > .95, `red disc: ${(j * 100).toFixed(1)}% overlap in ${Date.now() - t0} ms`);
}
{ // a figure (a tan head on a dark blue body) on a busy background of many colours, box drawn loosely
  const W = 600, H = 400, head = (x, y) => (x - 300) ** 2 / 45 ** 2 + (y - 110) ** 2 / 55 ** 2 < 1, body = (x, y) => y >= 150 && y < 380 && Math.abs(x - 300) < 70 + (y - 150) * .25;
  const inF = (x, y) => head(x, y) || body(x, y);
  const img = picture(W, H, (x, y) => head(x, y) ? [215 + 20 * noise(x, y, 1), 170 + 20 * noise(x, y, 2), 140] : body(x, y) ? [30, 40 + 20 * noise(x, y, 3), 90 + 30 * noise(x, y, 4)]
    : [[180, 180, 170], [90, 150, 80], [200, 120, 60], [120, 120, 130]][(Math.floor(x / 47) * 3 + Math.floor(y / 39)) % 4].map((v, k) => v + 30 * noise(x, y, 10 + k)));
  const t0 = Date.now(), r = Subject.cut(img, [200, 40, 420, 395]), j = iou(r.alpha, inF, W, H);
  ok(j > .93, `two-colour figure on a busy background: ${(j * 100).toFixed(1)}% overlap in ${Date.now() - t0} ms`);
}
{ // a subject sharing a colour with the background (a green square with an orange centre, on green and grey)
  const W = 400, H = 300, inS = (x, y) => Math.abs(x - 200) < 70 && Math.abs(y - 150) < 70;
  const img = picture(W, H, (x, y) => (inS(x, y) ? (Math.abs(x - 200) < 30 && Math.abs(y - 150) < 30 ? [240, 140, 40] : [60, 170, 70]) : x < 110 ? [60, 172, 72] : [150, 150, 150]).map((v, k) => v + 12 * noise(x, y, k)));
  const r = Subject.cut(img, [115, 65, 285, 235]), j = iou(r.alpha, inS, W, H);
  ok(j > .85, `subject sharing a colour with the background: ${(j * 100).toFixed(1)}% overlap`);
}
{ // errors
  const img = picture(50, 50, () => [0, 0, 0]); const t = b => { try { Subject.cut(img, b); return 'no error'; } catch (e) { return e.message; } };
  ok(/bigger/.test(t([10, 10, 12, 12])), 'a tiny box is refused');
  ok(/background/.test(t([0, 0, 50, 50])), 'a box over the whole picture is refused');
}
if (fails) { console.log(`${fails} failed`); process.exit(1); } else console.log('ok subject: max flow and cuts');
