// ---------- a made person's skin, eyes and mouth ----------
// Skin is worked out for the person: how much melanin and blood it holds, and where (lips, cheeks, nose, ears, lids,
// knuckles, palms), its freckles, spots, pores and lines, drawn once into textures over the face and the body. It is
// lit as skin is: light goes in, spreads through the flesh and comes out redder a little way off, shows red through
// the thin of an ear, and shines off two layers of oil. The eyes are balls with a clear dome over the iris, which
// bends the view of it; the iris's fibres and the white's veins are drawn from noise.
// (Parts are adapted from MIT-licensed work: see human/LICENSE.txt.)
if (typeof Human !== 'undefined' && Human) (() => {
  const T = window.RiptideThree, { clamp, mix, num } = Human;
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ----- small tables shared by everyone -----
  const once = {}, keep = (k, f) => once[k] ||= f();
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // how light spreads under skin: for each angle to the light (across) and how sharply the surface curves (up), what
  // is added to plain shading, from a measured six-layer profile
  const PROFILE = [[.080, .233, .455, .649], [.220, .100, .336, .344], [.432, .118, .198, 0], [.753, .113, .007, .007], [1.411, .358, .004, 0], [2.722, .078, 0, 0]];
  const diffusion = () => keep('diffusion', () => {
    const w = 129, h = 65, data = new Uint16Array(w * h * 4), half = T.DataUtils.toHalfFloat;
    for (let j = 0; j < h; j++) {
      const curve = 1.5 * (j / (h - 1)) ** 2, S = [];
      for (const [sig, r, g, b] of PROFILE) for (let i = -32; i <= 32; i++) { const t = i / 8, a = curve * sig * t; if (Math.abs(a) <= Math.PI) S.push([Math.cos(a), Math.sin(a), Math.exp(-.5 * t * t), r, g, b]); }
      for (let i = 0; i < w; i++) {
        const c = i * 2 / (w - 1) - 1, s = Math.sqrt(1 - c * c); let r = 0, g = 0, b = 0, rw = 0, gw = 0, bw = 0;
        for (const [x, y, k, a, d, e] of S) { const q = k * (Math.max(0, x * c + y * s) - Math.max(0, c)); r += q * a; g += q * d; b += q * e; rw += k * a; gw += k * d; bw += k * e; }
        const o = (j * w + i) * 4; data[o] = half(r / rw); data[o + 1] = half(g / gw); data[o + 2] = half(b / bw);
      }
    }
    const t = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t;
  });
  // the fine net of furrows and pits in skin close to, 55 mm of it, that repeats without a seam: slopes and depth
  const relief = () => keep('relief', () => {
    const n = 512, r = rng(0x9E3779B9), mm = 55, px = mm / n, gx = 46, gy = 42, dep = new Float32Array(n * n), low = new Float32Array(n * n), TAU = Math.PI * 2;
    for (let w = 0; w < 6; w++) { const kx = Math.round((r() * 2 - 1) * 4), ky = Math.round((r() * 2 - 1) * 4) || 1, ph = r() * TAU, amp = 1 / (1 + Math.hypot(kx, ky)); for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) low[i] += Math.cos(TAU * (kx * x + ky * y) / n + ph) * amp * .3; }
    const pts = Float32Array.from({ length: gx * gy * 2 }, () => r()), sx = mm / gx, sy = mm / gy;
    for (let y = 0, i = 0; y < n; y++) { const cv = y / n * gy, cy = Math.floor(cv); for (let x = 0; x < n; x++, i++) {
      const cu = x / n * gx, cx = Math.floor(cu); let f1 = 1e9, f2 = 1e9;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const k = (((cy + oy + gy) % gy) * gx + (cx + ox + gx) % gx) * 2, dx = (cx + ox + pts[k] - cu) * sx, dy = (cy + oy + pts[k + 1] - cv) * sy, d = dx * dx + dy * dy; if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; }
      const t = (Math.sqrt(f2) - Math.sqrt(f1)) / .27; if (t < 1) dep[i] = .028 * (.65 + .35 * low[i]) * (1 - t) * (1 - t);
    } }
    for (let p = 0; p < 420; p++) { const cx = r() * n, cy = r() * n, rad = (.1 + r() * r() * .22) / px, d0 = .015 + r() * .045, span = Math.ceil(rad * 2.6), inv = 1 / (rad * rad), x0 = Math.floor(cx), y0 = Math.floor(cy);
      for (let oy = -span; oy <= span; oy++) { const yy = y0 + oy, dy = yy - cy, row = (((yy % n) + n) % n) * n; for (let ox = -span; ox <= span; ox++) { const xx = x0 + ox, dx = xx - cx; dep[row + ((xx % n) + n) % n] += d0 * Math.exp(-(dx * dx + dy * dy) * inv); } } }
    const out = new Uint8Array(n * n * 4), k = 254 / (2 * px), H = i => low[i] * .01 - dep[i], b = v => clamp(v, 0, 255);
    for (let y = 0, i = 0; y < n; y++) { const u = ((y + n - 1) % n) * n, d = ((y + 1) % n) * n, c = y * n; for (let x = 0; x < n; x++, i++) { out[i * 4] = b(128.5 + (H(c + (x + 1) % n) - H(c + (x + n - 1) % n)) * k); out[i * 4 + 1] = b(128.5 + (H(d + x) - H(u + x)) * k); out[i * 4 + 2] = b(dep[i] * 4250); out[i * 4 + 3] = 255; } }
    const t = new T.DataTexture(out, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
  });
  const maskMap = () => keep('mask', () => { const t = new T.DataTexture(Human.data.A.mask, 1024, 1024); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t; });

  // ----- drawing the skin -----
  const NOISE = `
float hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
vec3 hash3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z)*2.-1.;}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
// spots scattered at random: how near the middle of one, 0 to 1, for a cell size, share of cells and size range
float spots(vec3 p,float cell,float share,float r0,float r1){vec3 q=p/cell,b=floor(q);float m=0.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 c=b+vec3(x,y,z),h=hash3(c+3.7);if(hash(c+11.3)>share)continue;float r=mix(r0,r1,h.x*h.y);m=max(m,1.-smoothstep(r*.35,r,length((q-c-h)*cell)));}return m;}
float blob(vec3 p,vec3 c,vec3 r){vec3 d=(p-c)/r;return exp(-dot(d,d));}
vec3 mir(vec3 p){return vec3(abs(p.x),p.yz);}`;
  const VERT = `attribute vec3 rest;attribute vec3 restN;varying vec3 vP;varying vec3 vN;varying vec2 vU;uniform vec2 shift;void main(){vP=rest;vN=restN;vU=uv;gl_Position=vec4(uv*2.-1.+shift,0.,1.);}`;
  const COMMON = `precision highp float;varying vec3 vP;varying vec3 vN;varying vec2 vU;uniform sampler2D mask;uniform bool isFace;uniform float seed,melanin,blood,freckle,age,poreAmt,oil,flush,beard,mottle,spotty;uniform vec4 lipColor,shadowColor,blushColor;uniform vec3 beardColor;uniform vec4 browC;uniform vec3 pts[24];
${NOISE}
#define LD(m) ((.502-(m).r)*2.)
float lipOf(vec4 m){return smoothstep(-.035,.05,LD(m));}
float beardOf(vec3 p,vec4 m){vec3 a=mir(p);
 float jaw=smoothstep(160.2,157.6,p.y+.35*max(0.,a.x-4.))*smoothstep(-.5,2.,p.z)*smoothstep(.12,.3,-LD(m));
 float cheek=smoothstep(.0,1.4,length(vec2(max(0.,3.4-a.x),max(0.,p.y-157.2)))-0.)*0.;
 float line=smoothstep(158.1,156.6,p.y-max(0.,a.x-2.2)*.42);
 float tash=blob(a,vec3(1.1,157.35,14.6),vec3(2.1,.75,2.5));
 float low=smoothstep(149.9,151.9,p.y+.9*smoothstep(9.,12.,p.z)-.12*max(0.,6.-p.z));
 float side=smoothstep(5.,6.6,a.x)*smoothstep(164.5,160.5,p.y)*smoothstep(1.2,3.,p.z)*smoothstep(8.5,6.5,p.z);
 float under=1.-.75*blob(a,vec3(1.6,154.1,13.5),vec3(.8,.5,1.5));
 return clamp(max(max(line*under,tash*1.2)*jaw,side)*low,0.,1.);}

// ----- hands: the creases over each joint, the knuckles, the cords and veins of the back, the lines of the palm -----
uniform vec3 jt[30];uniform float soft;
float seg2(vec2 p,vec2 a,vec2 b){vec2 e=b-a,q=p-a;return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.));}
// the lines time leaves: from the nose round the mouth, and down from its corners
float folds(vec3 a){float n=.14*vn(a*vec3(1.3,1.1,1.));float d=min(seg2(a.xy+n,vec2(2.25,158.6),vec2(3.15,156.9)),seg2(a.xy+n,vec2(3.15,156.9),vec2(3.75,155.)));float m=seg2(a.xy+n,vec2(3.0,155.2),vec2(3.25,153.1));return (exp(-d*d/.075)*(.6+.5*vn(a*2.1))+.5*exp(-m*m/.05))*smoothstep(8.5,10.5,a.z);}
float handOf(vec3 p,out vec2 tint){
 int S=p.x>0.?0:1;vec3 back=pts[4+S],mid=pts[S],al=pts[6+S],ac=normalize(cross(al,back));tint=vec2(0.);vec3 hq=p-mid;float far=length(hq);if(far>15.)return 0.;
 float h=0.,front=dot(vN,back),B=smoothstep(-.1,.45,front),F=smoothstep(.1,-.45,front);
 for(int f=0;f<5;f++){int o=S*15+f*3;vec3 a=jt[o],b=jt[o+1],c=jt[o+2],bk=f==0?pts[20+S]:back;
  for(int k=1;k<3;k++){vec3 j=k==1?b:c,d=k==1?normalize(normalize(b-a)+normalize(c-b)):normalize(c-b),q=p-j;float s_=dot(q,d);vec3 r=q-s_*d;float l=length(r);if(l>1.35||abs(s_)>1.3)continue;
   float up=dot(vN,bk),lat=dot(r,cross(d,bk)),near_=1.-smoothstep(1.05,1.3,l),bb=smoothstep(0.,.5,up)*near_,pp=smoothstep(0.,-.5,up)*near_,w=.10*vn(p*2.3+float(o+k));
   float arch=s_+sign(s_)*.30*lat*lat+w,z=arch/(k==1?.50:.34),env=exp(-z*z);float lines=pow(.5+.5*cos(arch*(k==1?26.:31.)+2.2*vn(p*vec3(3.1))),2.6);
   h-=bb*env*lines*(k==1?.42:.28)*(.55+.6*vn(p*4.1+7.));h+=bb*env*.10;tint.x+=bb*env*.55;
   float e1=(s_+w*.6)/.045,e2=(s_-.24+w)/.04;h-=pp*(.40*exp(-e1*e1)+(k==1?.24:0.)*exp(-e2*e2));tint.x+=pp*.25*exp(-e1*e1);}
  if(f>0){vec3 q=p-a;float l=length(q-dot(q,back)*back);float g=exp(-l*l/.55)*B;h+=g*.75;tint.x+=g*.45;h-=g*.13*(.5+.5*cos(dot(q,al)*17.+3.*vn(p*2.)))*(.6+.6*vn(p*5.));
   vec3 w=mix(a,mid-al*8.5,.82),ab=w-a;float t=clamp(dot(q,ab)/dot(ab,ab),0.,1.);vec3 e=q-ab*t;e-=dot(e,back)*back;float dd=length(e);h+=B*.55*exp(-dd*dd/.045)*smoothstep(0.,.18,t)*smoothstep(1.,.55,t);}
  vec3 tp=c+normalize(c-b)*1.6;tint.x+=.35*exp(-dot(p-tp,p-tp)/1.2);}
 float u=dot(hq,al),v=dot(hq,ac)*(S==0?1.:-1.),area=smoothstep(1.2,-.4,u)*smoothstep(-10.5,-7.5,u);
 // veins wander toward the wrist
 vec3 vp=vec3(v*.62+.35*vn(p*.5+3.),u*.17,seed);float ve=abs(vn(vp*1.25)-.02)/.15;float vein=exp(-ve*ve)*B*area*(.55+.3*age);h+=vein*.36;tint.y+=vein;
 // skin of the back: a fine net
 h-=B*area*.055*(abs(sin(u*21.+v*9.+3.*vn(p*2.)))+abs(sin(u*17.-v*13.+3.*vn(p*2.+5.))));
 float n1=.12*vn(p*1.3),l1=(u+1.7-.085*(v+1.)*(v+1.)+n1)/.06,l2=(u+3.2+.20*v+.05*v*v+n1)/.06,rr=length(vec2(u+6.6,(v-3.9)*1.05))-4.3+n1,l3=rr/.07;float g1=smoothstep(3.6,2.,abs(v+.4));
 float pl=max(max(exp(-l1*l1)*g1,exp(-l2*l2)*g1),exp(-l3*l3)*smoothstep(-9.,-7.,u)*step(v,3.6));h-=F*area*(.55*pl+.10*pow(abs(vn(p*vec3(3.,2.,3.))),.5));tint.x+=F*area*pl*.5;
 return h;
}`;
  const COLOUR = COMMON + `uniform float rough0;uniform vec3 crease;uniform vec2 browL;
float sunny(vec3 a){return isFace?blob(a,vec3(2.2,159.2,13.),vec3(3.2,2.6,5.)):.1;}
void main(){
 vec4 m=isFace?texture2D(mask,vU):vec4(0.,1.,0.,1.);vec3 p=vP,a=mir(p),s=p+seed*vec3(3.1,1.7,2.3);
 float mel=melanin,hem=blood;
 float big=fbm(s*.22),mid=fbm(s*.9+5.),fine=fbm(s*4.2+9.);
 mel*=1.+mottle*(.15*big+.13*mid+.10*fine);hem*=1.+mottle*(.40*mid+.27*fbm(s*2.1+21.)+.22*fine)*(isFace?1.:.55);
 float lip=0.,brow=0.,wetline=0.;
 if(isFace||p.y>144.){
  // blood near the surface: cheeks, the nose, ears, lids, the chin; less at the temples, forehead and round the mouth
  hem+=flush*.17*blob(a,vec3(4.7,158.6,11.),vec3(2.7,2.3,5.));
  hem+=.20*blob(a,vec3(.5,159.2,15.),vec3(1.5,1.1,1.7))+.20*blob(a,vec3(1.75,159.,13.8),vec3(.55,.75,1.));
  hem+=.24*smoothstep(7.2,8.4,a.x)*smoothstep(155.,157.,p.y)*smoothstep(168.,165.,p.y);
  hem+=.05*blob(a,vec3(0.,152.6,13.),vec3(1.8,1.2,2.));
  hem-=.06*blob(a,vec3(2.2,167.8,11.),vec3(4.5,2.,5.));
  float eye=1.-smoothstep(0.,.75,m.g*2.);
  hem+=isFace?.22*(1.-smoothstep(0.,.35,m.g*2.))+.08*eye:0.;
  mel*=1.+(isFace?.16*(1.-smoothstep(.1,1.05,m.g*2.))*(1.+.8*age):0.);
  {float u=blob(a,vec3(2.7,160.6,12.),vec3(1.5,.62,2.))+.5*blob(a,vec3(1.75,161.6,12.6),vec3(.5,.7,2.));mel*=1.+.24*u;hem+=.10*u*(.7+.6*vn(s*2.));}       // under the eyes
  mel*=1.-.10*blob(a,vec3(0.,157.4,14.5),vec3(1.6,.5,2.));
  mel*=1.+.07*smoothstep(153.,147.,p.y);
  // the crease from the nose round the mouth, and at its corners
  float fold=blob(a,vec3(2.55,157.6,12.8),vec3(.5,1.1,2.));mel*=1.+.05*fold;hem+=.05*fold;
 }
 // the body: palms and soles pale and pink, knuckles, elbows and knees deeper
 if(!isFace){
  float palm=0.,joint=0.;
  for(int i=0;i<4;i++){float d=length(p-pts[i]);if(i<2)palm=max(palm,(1.-smoothstep(9.,13.,d))*smoothstep(.1,.6,-dot(vN,normalize(pts[4+i]))));}
  for(int i=8;i<20;i++){float d=length(p-pts[i]);joint=max(joint,exp(-d*d/(i<16?.5:9.)));}
  vec2 ht;handOf(p,ht);hem+=.20*ht.x;mel*=1.+.10*ht.y;hem-=.05*ht.y;
  palm=max(palm,smoothstep(3.2,1.2,p.y)*smoothstep(-.5,-.9,vN.y));
  mel=mix(mel*(1.+.22*joint),mel*.42+.02,palm);hem+=.12*joint+.18*palm;
 }
 // freckles, moles, sun and age spots
 float sun=isFace?.25+blob(a,vec3(2.6,160.,13.),vec3(3.6,2.2,5.)):.18*smoothstep(-.4,.5,vN.z);
 float fr=max(spots(s,.34,.55,.04,.13),.8*spots(s+31.,.2,.42,.025,.075))*(.55+.45*vn(s*3.));
 mel+=freckle*fr*sun*(.5+.35*vn(s*.8));
 float mole=spots(s+77.,isFace?3.1:5.,.20*spotty,.05,.12);mel+=mole*.9*(.6+.5*melanin);
 float speck=spots(s+61.,.62,.30*spotty,.025,.06);mel+=speck*.30*(.5+.5*melanin);
 float aged=spots(s+13.,1.1,.4,.1,.35)*(.6+.4*vn(s*6.));mel+=age*aged*.18*sun;
 float bump_=spots(s+51.,1.5,.30*spotty,.05,.15);hem+=bump_*.45*(.4+.9*vn(s*.4+3.)+.4);
 // small broken vessels and marks healed over
 {float v_=abs(vn(s*vec3(2.6,2.6,2.6)+17.))/.06;hem+=.10*exp(-v_*v_)*smoothstep(.0,.5,vn(s*.7+30.))*sunny(a);}
 // the fine salt and pepper of real skin: vessels and pigment cells
 float grain=vn(s*17.)*.5+vn(s*31.)*.35;mel*=1.+.19*grain;hem*=1.+.34*vn(s*13.+4.)+.26*vn(s*5.3+2.);
 if(isFace){float blotch=smoothstep(.12,.55,fbm(s*2.7+40.));hem+=(.05+.09*age)*blotch*(blob(a,vec3(4.4,158.4,11.),vec3(3.,2.6,5.))+.8*blob(a,vec3(.8,159.3,14.6),vec3(1.8,1.4,2.))+.4*blob(a,vec3(0.,153.,13.),vec3(2.2,1.3,2.)));
  float pore=spots(s,.115,.9,.022,.048)*(blob(a,vec3(.6,159.6,14.6),vec3(1.9,1.8,2.6))+.8*blob(a,vec3(3.2,159.,12.6),vec3(2.4,2.,3.2)));mel*=1.+.34*pore*poreAmt/(1.+.8*melanin);hem*=1.+.36*pore*poreAmt;
  float fo=folds(a);mel*=1.+(.16*age+.10*crease.x)*fo;hem+=(.10*age+.10*crease.x)*fo;mel*=1.+age*.12*blob(a,vec3(2.8,161.,12.),vec3(1.8,.8,2.2));}
 // Pigment and blood take their share of each colour; what is left comes back.
 vec3 c=vec3(.93,.82,.71)*exp(-mel*vec3(1.,1.42,1.86)-hem*vec3(.13,1.18,1.02));
 float rough=rough0+(isFace?0.:.05);
 if(isFace){
  lip=lipOf(m);float ring=smoothstep(-.16,.0,LD(m))*(1.-lip);
  float in_=1.-smoothstep(0.,.42,m.a*2.);
  float red=mix(.20,.46,soft)*(1.-.45*age);vec3 L=vec3(.86,.64,.57)*exp(-(mel*mix(.80,.64,soft)+.10)*vec3(1.,1.36,1.62)-(blood*.8+red+.22*in_)*vec3(.18,1.28,1.05));
  float cr=vn(vec3(p.x*9.,p.y*1.6,p.z*2.)+seed);L*=1.+.10*cr+.05*fine;
  c=mix(c,L,lip*.96);c*=1.-.05*ring;
  vec3 K=lipColor.rgb*(1.+.10*cr);c=mix(c,K,lipColor.a*smoothstep(.12,.6,lip));
  rough=mix(rough,mix(.50,.40,soft),lip);rough+=.05*vn(s*3.1)+.05*grain*(1.-lip);
  // shine: the forehead, nose and chin; the cheeks and temples drier
  float shine=.9*blob(a,vec3(0.,167.2,12.5),vec3(4.,1.9,4.))+blob(a,vec3(0.,160.8,15.),vec3(1.2,2.6,2.6))+.55*blob(a,vec3(0.,152.7,13.5),vec3(1.4,1.,2.))+.5*blob(a,vec3(4.6,160.7,11.),vec3(1.7,.9,2.5));
  rough-=(.02+.14*oil)*clamp(shine,0.,1.)*(1.-lip);
  // the wet rim of the lids
  wetline=1.-smoothstep(.015,.10,m.g*2.);c=mix(c,vec3(.62,.33,.28)*mix(1.,.55,clamp(melanin*.45,0.,1.)),wetline*.75);rough=mix(rough,.24,wetline);
  // make-up
  float lidArea=blob(a,vec3(3.1,163.65,12.2),vec3(1.9,.75,2.5))*smoothstep(.02,.12,m.g*2.);
  c=mix(c,shadowColor.rgb,shadowColor.a*lidArea);
  c=mix(c,blushColor.rgb*(.4+.6*c/max(max(c.r,c.g),.05)),blushColor.a*.55*blob(a,vec3(5.,159.,10.8),vec3(2.4,1.5,4.)));
  // shaved hair showing through
  float b=beardOf(p,m)*beard;float dots=.55+.45*smoothstep(-.1,.5,vn(s*24.)+.4*vn(s*47.));
  c=mix(c,mix(c*vec3(.60,.56,.54),beardColor,.18),clamp(b*.7*dots,0.,.8));rough=mix(rough,.55,b*.5);
  // the brow's own shadow under its hairs
  {float t=clamp((a.x-.98)/4.55,0.,1.),y=mix(163.95,164.02,soft)+browL.x+(mix(.40,.56,soft)+browL.y)*pow(sin(min(1.,t/.68)*1.5708),1.25)-(t>.68?(mix(.42,.50,soft)+browL.y*.5)*pow((t-.68)/.32,1.6):0.),h=mix(.62,.50,soft)*mix(1.,.3,smoothstep(.48,1.,t));c=mix(c,mix(c*.72,browC.rgb,.35),browC.a*exp(-pow((a.y-y)/h,2.)*1.3)*smoothstep(.5,1.7,a.x)*smoothstep(5.9,4.9,a.x)*step(6.,a.z)*(.8+.3*vn(s*9.)));}
 }
 rough+=.05*mid+.08*grain+.05*fine;
 gl_FragColor=vec4(clamp(c,.004,.95),clamp(rough,.2,.8));
}`;
  // height in millimetres: pores (deep and round on the nose and cheeks), lip lines, brow and eye lines, the smile fold
  // (creases: how far the face smiles, lifts its brows and narrows its eyes; ONLY them, for the preview to add as it goes)
  const HEIGHT = COMMON + `uniform vec3 crease;uniform float only;
void main(){
 vec4 m=isFace?texture2D(mask,vU):vec4(0.,1.,0.,1.);vec3 p=vP,a=mir(p),s=p+seed*vec3(3.1,1.7,2.3);float h=0.,moved=0.;
 float lip=isFace?lipOf(m):0.;
 h+=.05*fbm(s*1.3)+.016*fbm(s*6.);
 if(isFace||p.y>144.){
  float nose=blob(a,vec3(.6,159.6,14.6),vec3(1.7,1.7,2.4)),cheek=blob(a,vec3(3.2,159.,12.6),vec3(2.2,1.9,3.)),brow=blob(a,vec3(0.,166.5,12.8),vec3(4.,2.2,3.)),chin=blob(a,vec3(0.,152.8,13.4),vec3(2.2,1.4,2.));
  float P=clamp(.18+nose+.75*cheek+.35*brow+.45*chin,0.,1.)*(1.-lip);
  h-=poreAmt*P*(.26*spots(s,.115,.9,.022,.048)+.15*spots(s+9.,.075,.8,.014,.03));
  h-=poreAmt*(1.-lip)*.05*spots(s+23.,.095,.8,.016,.04);h+=poreAmt*(1.-lip)*(.030*fbm(s*9.)+.018*vn(s*21.));
  // lines that come with age, and a hint of them at any
  float w=vn(vec3(p.x*.35,p.y*1.1,seed))*.35;
  float fore=blob(a,vec3(0.,167.4,12.),vec3(4.2,2.,4.));
  float ln=0.;for(int i=0;i<4;i++){float y=165.9+float(i)*.95+w+.10*cos(p.x*.7+float(i));float d=(p.y-y)/.055;ln+=exp(-d*d)*(.55+.45*vn(vec3(p.x*.9,float(i)*7.,seed)));}
  moved+=fore*ln*(.55+.6*age)*crease.y+folds(a)*(.85+.5*age)*crease.x;h-=fore*ln*(.05+.85*age);h-=folds(a)*1.05*age*age+folds(a)*.10;h-=age*.10*(abs(vn(s*vec3(2.2,5.,2.2)))+abs(vn(s*vec3(5.,2.4,3.)+9.)))*(1.-lip);
  // crow's feet: fans out from the outer corner of each eye
  vec2 e=vec2(a.x-4.65,p.y-162.2);float r=length(e),th=atan(e.y,e.x);float fan=pow(.5+.5*cos(th*9.+vn(s*1.7)*1.4),6.);
  {float cf=smoothstep(.15,.6,r)*smoothstep(2.4,.7,r)*smoothstep(-.1,.5,e.x)*fan;h-=cf*(.02+.75*age);moved+=cf*(.42+.6*age)*max(crease.x*.9,crease.z);}
  // under the eyes
  if(isFace){float g=m.g*2.;float u=smoothstep(162.6,161.6,p.y)*(1.-smoothstep(4.4,5.,a.x));{float l1=exp(-pow((g-.55-.05*vn(s*1.6))/.06,2.)),l2=exp(-pow((g-.95-.08*vn(s*1.2))/.09,2.)),l3=exp(-pow((g-.30)/.035,2.));h-=u*(l1*(.05+.30*age)+l2*.45*age)*(.7+.3*vn(s*2.));moved+=u*(l1*.42+l2*.30+l3*.16)*(.6+.5*vn(s*2.))*max(crease.x,crease.z);}
   h+=u*blob(a,vec3(3.,161.,12.),vec3(1.5,.5,2.))*.9*age;
   // tiny crossing lines of the lids
   h-=(1.-smoothstep(.5,1.1,g))*.02*(abs(sin(p.y*31.+3.*vn(s*3.)))+abs(sin(p.x*17.+p.y*22.)));}
  // lips: soft pleats running into the mouth, a ridge round the edge
  float bend=p.x*(1.+.09*(p.y-155.6)*sign(p.y-155.6));float pl=vn(vec3(bend*5.5,p.y*.7,seed))*.6+vn(vec3(bend*12.,p.y*1.1,seed+4.))*.5;
  h+=lip*(.11*pl-.10*exp(-pow(vn(vec3(bend*7.5,p.y*.6,seed+9.))/.09,2.)));
  if(isFace)h+=.10*exp(-pow((LD(m)+.02)/.055,2.));
 }
 if(!isFace){vec2 ht;h+=handOf(p,ht);
  h-=.02*spots(s,.16,.8,.02,.05);}
 h-=.05*spots(s+51.,1.5,.22*spotty,.05,.13)*-1.;
 gl_FragColor=vec4(only>.5?-moved:h-moved,0.,0.,1.);
}`;
  // the height's slope along the skin, as a direction in the scan's own space, so it can be bent with the body
  const SLOPE = `precision highp float;varying vec3 vP;varying vec3 vN;varying vec2 vU;uniform sampler2D tall;uniform float size;
void main(){vec3 px=dFdx(vP),py=dFdy(vP);float e=1./size;
 float hx=(texture2D(tall,vU+vec2(e,0.)).r-texture2D(tall,vU-vec2(e,0.)).r)*.05,hy=(texture2D(tall,vU+vec2(0.,e)).r-texture2D(tall,vU-vec2(0.,e)).r)*.05;
 float A=dot(px,px),B=dot(px,py),C=dot(py,py),D=A*C-B*B;vec3 g=D>1e-12?(px*(C*hx-B*hy)+py*(A*hy-B*hx))/D:vec3(0.);float l=length(g);if(l>1.2)g*=1.2/l;
 gl_FragColor=vec4(g,1.);}`;
  // the same as a picture of which way the skin faces, across and up the sheet, for other renderers
  const FACING = `precision highp float;varying vec3 vP;varying vec3 vN;varying vec2 vU;uniform sampler2D tall;uniform float size;
void main(){vec3 px=dFdx(vP),py=dFdy(vP),N=normalize(vN);float e=1./size;
 float hx=(texture2D(tall,vU+vec2(e,0.)).r-texture2D(tall,vU-vec2(e,0.)).r)*.05,hy=(texture2D(tall,vU+vec2(0.,e)).r-texture2D(tall,vU-vec2(0.,e)).r)*.05;
 float A=dot(px,px),B=dot(px,py),C=dot(py,py),D=A*C-B*B;vec3 g=D>1e-14?(px*(C*hx-B*hy)+py*(A*hy-B*hx))/D:vec3(0.);float l=length(g);if(l>1.2)g*=1.2/l;
 vec3 t=normalize(px-N*dot(N,px)),b=cross(N,t);b*=dot(b,py)<0.?-1.:1.;gl_FragColor=vec4(normalize(vec3(-dot(g,t),-dot(g,b),1.))*.5+.5,1.);}`;
  const colour = (v, d) => { const c = new T.Color(); try { c.set(v || d); } catch { c.set(d); } return c; };
  // a skin from its look: tone 0 (palest) to 100 (deepest), and the rest 0 to 100
  function lookOf(W) {
    const s = W.skin || {}, d = Human.dice((+W.seed || 0) * 13 + 5), f = clamp(num(W.fem, 0), -1, 1);
    const tone = clamp(num(s.tone, 8 + 80 * d.u() ** 1.3), 0, 100), m = tone / 100;
    return { tone, melanin: .10 + 2.35 * m ** 1.55, blood: (.20 + .16 * (1 - m)) * (1 + num(s.redness, 0) / 100), freckle: num(s.freckles, d.u() < .22 && m < .45 ? 55 * d.u() : 0) / 100, age: clamp((num(W.age, 28) - 25) / 50, 0, 1), pores: num(s.pores, 50 - 14 * f) / 50, oil: num(s.shine, 35) / 100, flush: num(s.blush, 45) / 45, mottle: num(s.mottle, 50) / 50, spotty: num(s.spots, 40) / 50, seed: (+W.seed || 0) % 97 };
  }
  // the way a thumb's nail faces: between the back of the hand and across from it, square to the thumb
  function thumbBack(back, a, b, c) { const d = c.clone().sub(b).normalize(), bend = d.clone().sub(b.clone().sub(a).normalize()); bend.addScaledVector(d, -bend.dot(d)).normalize(); if (bend.dot(back) < 0) bend.negate(); const n = back.clone().addScaledVector(d, -back.dot(d)).normalize().add(bend).normalize(); return n; }
  const packs = new Map();
  const SIZE = 2048;
  // OPT: for another renderer, drawn SIZE across for the face, its creases as the face is now, and which way it faces
  function draw(W, opt = null) {
    const L = lookOf(W), whole = ['stubble', 'short', 'full', 'long'].includes(W.hair?.beard), mk = W.makeup || {}, hair = W.hair || {}, key = JSON.stringify([L, mk, hair.beard, hair.shadow, Human.hair?.colorOf(W), Math.round((+W.fem || 0) * 4), Human.hair?.browOf?.(W).y, W.brows?.color, W.brows?.style === 'none', opt]); let Z = SIZE;
    if (packs.has(key)) return packs.get(key);
    const R = World.renderer; if (!R) return null;
    const { A, H } = Human.data, g = keep('bakeGeo', () => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(H.drawn * 3), 3)); const uv = new Float32Array(H.drawn * 2); for (let i = 0; i < uv.length; i++) uv[i] = A.uv[i] / 65535; g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setAttribute('rest', new T.BufferAttribute(Human.spread(A.pos, 3), 3)); g.setAttribute('restN', new T.BufferAttribute(Human.spread(Human.normalsOf(A.pos), 3), 3)); return g; });
    // the places on the body that differ: hands, their palms' way, the fingers' knuckles, elbows and knees
    const J = n => new T.Vector3(...H.joints[H.boneAt[n]]), pts = Array.from({ length: 24 }, () => new T.Vector3(0, -999, 0)), jt = Array.from({ length: 30 }, () => new T.Vector3());
    ['Left', 'Right'].forEach((s, i) => {
      const w = J(s + 'Hand'), m = J(s + 'HandMiddle1'), ix = J(s + 'HandIndex1'), pk = J(s + 'HandPinky1'), across = ix.clone().sub(pk), palm = m.clone().sub(w).cross(across).normalize(); if (i === 0) palm.negate();
      // (PALM is the way the back of the hand faces)
      pts[i].copy(m); pts[4 + i].copy(palm); pts[20 + i].copy(thumbBack(palm, J(s + 'HandThumb1'), J(s + 'HandThumb2'), J(s + 'HandThumb3')));
      ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].forEach((f, k) => { for (let a = 0; a < 3; a++) jt[i * 15 + k * 3 + a].copy(J(s + 'Hand' + f + (a + 1))); }); pts[6 + i].copy(m).sub(w).normalize();
      ['Index', 'Middle', 'Ring', 'Pinky'].forEach((f, k) => pts[8 + i * 4 + k].copy(J(s + 'Hand' + f + '2')).addScaledVector(palm, .75));
      pts[16 + i].copy(J(s + 'ForeArm')).add(new T.Vector3(i ? -2 : 2, -1, -4.5)); pts[18 + i].copy(J(s + 'Leg')).add(new T.Vector3(0, 0, 6)); 
    });
    const bc = colour(hair.beardColor || Human.hair?.COLORS[Human.hair.colorOf(W)] || Human.hair?.colorOf(W), '#3a2a20'), br = colour((W.brows || {}).color || Human.hair?.COLORS[Human.hair.colorOf(W)] || Human.hair?.colorOf(W), '#3a2a20').multiplyScalar(.6), lip = colour(mk.lips, '#a03038'), sh = colour(mk.shadow, '#6b4a3a'), bl = colour(mk.blush, '#d06a60');
    const U = { mask: { value: maskMap() }, isFace: { value: true }, seed: { value: L.seed }, melanin: { value: L.melanin }, blood: { value: L.blood }, freckle: { value: L.freckle * 1.6 }, age: { value: L.age }, poreAmt: { value: L.pores }, oil: { value: L.oil }, flush: { value: L.flush }, mottle: { value: L.mottle }, spotty: { value: L.spotty }, beard: { value: Math.max(num(hair.shadow, 0) / 100, whole ? .62 : 0) }, beardColor: { value: bc }, browC: { value: new T.Vector4(br.r, br.g, br.b, (W.brows || {}).style === 'none' ? 0 : .5) },
      lipColor: { value: new T.Vector4(lip.r, lip.g, lip.b, mk.lips ? num(mk.lipsAmount, 80) / 100 : 0) }, shadowColor: { value: new T.Vector4(sh.r, sh.g, sh.b, mk.shadow ? num(mk.shadowAmount, 50) / 100 : 0) }, blushColor: { value: new T.Vector4(bl.r, bl.g, bl.b, mk.blush ? num(mk.blushAmount, 50) / 100 : 0) }, pts: { value: pts }, jt: { value: jt }, soft: { value: clamp(.5 + .5 * num(W.fem, 0), 0, 1) }, rough0: { value: .64 }, shift: { value: new T.Vector2() }, tall: { value: null }, size: { value: SIZE }, crease: { value: new T.Vector3(...(opt?.crease || [0, 0, 0])) }, only: { value: 0 }, browL: { value: (q => new T.Vector2(q?.y || 0, q?.arch || 0))(Human.hair?.browOf?.(W)) } };
    const mat = f => new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: f, uniforms: U, depthTest: false, depthWrite: false, side: T.DoubleSide, blending: T.NoBlending, toneMapped: false });
    const M = { c: mat(COLOUR), h: mat(HEIGHT), s: mat(SLOPE), n: mat(FACING) }, scene = new T.Scene(), cam = new T.Camera(), mesh = new T.Mesh(g, M.c); mesh.frustumCulled = false; scene.add(mesh);
    const was = { t: R.getRenderTarget(), a: R.autoClear, s: R.shadowMap.autoUpdate }; R.autoClear = false; R.shadowMap.autoUpdate = false;
    const target = (type, space) => { const t = new T.WebGLRenderTarget(Z, Z, { type, depthBuffer: false, generateMipmaps: !opt, minFilter: opt ? T.LinearFilter : T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: 8 }); if (space) t.texture.colorSpace = space; return t; };
    const high = () => new T.WebGLRenderTarget(Z, Z, { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    const out = {};
    // drawn once, then its edges run out a few points past the seams
    const flat = keep('flat', () => new T.PlaneGeometry(2, 2)), fill = new T.ShaderMaterial({ uniforms: { src: { value: null }, e: { value: 1 / SIZE } }, depthTest: false, depthWrite: false, blending: T.NoBlending, toneMapped: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'varying vec2 u;uniform sampler2D src;uniform float e;void main(){vec4 c=texture2D(src,u);if(c.a<.05){vec4 s=vec4(0.);float n=0.;for(int r=1;r<=6&&n<.5;r++)for(int k=0;k<8;k++){float a=float(k)*.7853982;vec4 q=texture2D(src,u+vec2(cos(a),sin(a))*e*float(r));if(q.a>.05){s+=q;n+=1.;}}if(n>.5)c=s/n;}gl_FragColor=c;}' });
    const quad = new T.Mesh(flat, fill); quad.frustumCulled = false; const qs = new T.Scene(); qs.add(quad);
    const print = (to, m) => { fill.uniforms.e.value = 1 / Z; const tmp = new T.WebGLRenderTarget(Z, Z, { type: to.texture.type, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); tmp.texture.colorSpace = to.texture.colorSpace; mesh.material = m; R.setRenderTarget(tmp); R.clear(); R.render(scene, cam); fill.uniforms.src.value = tmp.texture; R.setRenderTarget(to); R.render(qs, cam); tmp.dispose(); };
    const wasClear = R.getClearColor(new T.Color()).clone(), wasA = R.getClearAlpha(); R.setClearColor(0x000000, 0);
    ['face', 'body'].forEach((part, k) => {
      U.isFace.value = k === 0; Z = opt && !k ? opt.size : SIZE; U.size.value = Z; const tall = high(), [from, count] = H.groups[k];
      const sub = new T.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) sub.setAttribute(n, a); sub.setIndex(new T.BufferAttribute(A.idx.subarray(from, from + count), 1)); mesh.geometry = sub;
      const c = target(T.UnsignedByteType, T.SRGBColorSpace), s = target(opt ? T.UnsignedByteType : T.HalfFloatType); print(c, M.c); print(tall, M.h); U.tall.value = tall.texture; print(s, opt ? M.n : M.s); U.tall.value = null; out[part] = { color: c, slope: s };
      // the creases a face makes as it moves, on their own
      if (!opt && !k) { Z = 1024; U.size.value = Z; const t2 = high(), q = target(T.HalfFloatType); U.crease.value.set(1, 0, 0); U.only.value = 1; print(t2, M.h); U.tall.value = t2.texture; print(q, M.s); U.tall.value = null; U.crease.value.set(0, 0, 0); U.only.value = 0; t2.dispose(); out[part].crease = q; }
      tall.dispose(); sub.dispose();
    });
    R.setClearColor(wasClear, wasA); R.setRenderTarget(was.t); R.autoClear = was.a; R.shadowMap.autoUpdate = was.s; fill.dispose(); for (const m of Object.values(M)) m.dispose();
    const pack = { ...out, L, opt }; if (opt) return pack; packs.set(key, pack);
    if (packs.size > 14) { const k = packs.keys().next().value, o = packs.get(k); packs.delete(k); for (const p of ['face', 'body']) { o[p].color.dispose(); o[p].slope.dispose(); o[p].crease?.dispose(); o[p].flat?.map.dispose(); o[p].flat?.rough.dispose(); } o.gone = true; }
    return pack;
  }

  // ----- lighting it -----
  const SKIN_PARS = `
uniform sampler2D skinSlope,skinRelief,skinDiffusion,skinCrease;uniform float skinMoved;uniform vec4 skinSet;
varying vec3 vRest;varying vec3 vSkin;varying vec3 vRestN;
vec3 skinMacro;float skinCurve,skinShade;vec3 skinShadow=vec3(1.);vec4 skinOpen=vec4(1.,0.,0.,0.);vec3 skinA,skinB,skinC;
vec3 underSkin(float c,vec3 k){vec3 v=(sqrt(clamp(k/1.5,0.,1.))*64.+.5)/65.;float x=(c*64.+64.5)/129.;return vec3(texture2D(skinDiffusion,vec2(x,v.r)).r,texture2D(skinDiffusion,vec2(x,v.g)).g,texture2D(skinDiffusion,vec2(x,v.b)).b);}
void RE_Direct_Skin(const in IncidentLight light,const in vec3 pos,const in vec3 N,const in vec3 V,const in vec3 cc,const in PhysicalMaterial mat,inout ReflectedLight sum){
 vec3 L=light.direction;
 // what the hair lets by from that side
 float by=clamp(skinOpen.x+dot(skinOpen.yzw,vec3(dot(L,skinA),dot(L,skinB),dot(L,skinC))),0.,1.);by=mix(.06,1.,smoothstep(.05,.75,by));skinShadow*=by;
 float nl=saturate(dot(N,L)),t=clamp(dot(skinMacro,L),-1.,1.);
 PhysicalMaterial oil=mat;oil.roughness=max(.41,mat.roughness*.80);   // (a studio lamp is a panel, not a point: its shine is broad)
 vec3 spec=mix(BRDF_GGX(L,V,N,mat),BRDF_GGX(L,V,N,oil),skinSet.x);
 sum.directSpecular+=nl*light.color*spec*(1.22-.5*skinSet.w)*mix(.25,1.,skinShade)*by*mix(1.,.22,pow(1.-saturate(dot(skinMacro,V)),1.6));
 // red spreads furthest, so it follows the broad shape of the flesh, and blue the fine detail
 vec3 k=vec3(1.,.8,.7)*skinCurve*skinSet.y;
 vec3 n3=vec3(mix(nl,max(t,0.),.78),mix(nl,max(t,0.),.45),mix(nl,max(t,0.),.3));
 vec3 lit=max(vec3(0.),n3+underSkin(t,k)*vec3(1.1,1.,1.));
 float back=max(0.,-t),thick=vSkin.y*40.;vec3 thru=exp(-thick*vec3(.30,.78,1.15)/(.62+.38*back))*vec3(1.25,.42,.24)*back*(.35+.65*pow(saturate(-dot(L,V)),3.))*skinSet.z;
 vec3 shade=mix(vec3(1.),pow(skinShadow,vec3(.62,1.,1.12)),1.);vec3 base=light.color;
 sum.directDiffuse+=base*(1.-.16*smoothstep(.72,1.,skinSet.w))*BRDF_Lambert(mat.diffuseColor)*(lit*shade+thru*mix(.35,1.,skinShadow.r));
 float fuzz=pow(1.-saturate(dot(skinMacro,V)),4.)*(.2+.8*max(t+.2,0.));sum.directSpecular+=light.color*skinShadow*fuzz*skinSet.w*.05;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
`;
  const blank = () => keep('blank', () => { const t = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; });
  const noBox = () => keep('noBox', () => { const t = new T.Data3DTexture(new Uint8Array([255, 128, 128, 128]), 1, 1, 1); t.format = T.RGBAFormat; t.needsUpdate = true; return t; });
  // the skin's shadows come in on their own, so the flesh can soften and redden their edges
  const lightsBegin = () => keep('lights', () => T.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= (\( directLight\.visible && receiveShadow \) \?[^;]*);/g, 'skinShadow = vec3( $1 );').replace(/(getPointLightInfo|getSpotLightInfo|getDirectionalLightInfo|getSunLightInfo)\(/g, 'skinShadow = vec3( 1.0 ); $1('));
  function skinMaterial(part, pack) {
    const m = new T.MeshPhysicalMaterial({ map: pack[part].color.texture, roughness: 1, ior: 1.42, specularIntensity: 1 }), L = pack.L;
    m.name = 'Skin ' + part; const U = m.userData.skin = { skinSlope: { value: pack[part].slope.texture }, skinCrease: { value: pack[part].crease?.texture || blank() }, skinMoved: { value: 0 }, skinRelief: { value: relief() }, skinDiffusion: { value: diffusion() }, skinSet: { value: new T.Vector4(.30 + .35 * L.oil, 1, 1, 1 - .5 * clamp(L.melanin / 2, 0, 1)) }, skinFine: { value: .5 + .5 * L.pores }, scalpColor: { value: new T.Color(0, 0, 0) }, scalpAmt: { value: 0 }, hairLine: { value: Array.from({ length: 14 }, () => new T.Vector2()) }, hairWho: { value: new T.Vector4() }, hairBox: { value: noBox() }, hairLo: { value: new T.Vector3() }, hairSize: { value: new T.Vector3(1, 1, 1) }, hairOn: { value: 0 } };
    // (functions and uniforms are left out of copies and saved files)
    Object.defineProperty(m.userData, 'skin', { enumerable: false, value: U });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest;attribute vec3 restN;attribute vec3 skinInfo;varying vec3 vOwn;varying vec3 vRest;varying vec3 vRestN;varying vec3 vSkin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=rest;vRestN=restN;vSkin=skinInfo;vOwn=position*100.;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', () => '#include <lights_physical_pars_fragment>\n' + SKIN_PARS + 'uniform float skinFine,scalpAmt,hairOn;uniform vec3 scalpColor,hairLo,hairSize;uniform highp sampler3D hairBox;varying vec3 vOwn;uniform vec2 hairLine[14];uniform vec4 hairWho;\nfloat scalpHere(vec3 p){float l=hairLine[0].y;for(int i=1;i<14;i++){if(p.z<=hairLine[i].x){l=mix(hairLine[i-1].y,hairLine[i].y,smoothstep(0.,1.,(p.z-hairLine[i-1].x)/(hairLine[i].x-hairLine[i-1].x)));break;}l=hairLine[i].y;}\n if(p.z>4.)l+=hairWho.y+(hairWho.x<0.?-hairWho.x*.9*clamp(1.-abs(abs(p.x)-4.8)/2.6,0.,1.):0.);if(p.z>4.)l+=-hairWho.z*exp(-pow((p.x-hairWho.w*.9)/1.7,2.))-hairWho.w*.16*sin(p.x*.8+1.);l+=.28*sin(p.x*2.7+p.z*1.9)+.16*sin(p.x*6.1-p.z*4.3);return smoothstep(-.15,1.,p.y-l)*smoothstep(147.,149.,p.y)*(p.y<167.&&abs(p.x)>6.2&&p.z>-4.&&p.z<4.?smoothstep(.45,.75,vSkin.y):1.);}')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness*texture2D(map,vMapUv).a,.95,scalpAmt*scalpHere(vRest)*(vRest.y>147.?1.:0.));')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,scalpColor*(.6+.8*fract(sin(dot(floor(vRest*42.),vec3(12.9,78.2,37.7)))*43758.5)),scalpAmt*scalpHere(vRest)*(vRest.y>147.?1.:0.));')
        .replace('#include <normal_fragment_maps>', () => `skinMacro=normal;skinShade=vSkin.z;
 // under hair, as much light as the hair lets by
 if(hairOn>.5){vec3 q=(vOwn-hairLo+.5)/hairSize;if(all(greaterThan(q,vec3(0.)))&&all(lessThan(q,vec3(1.)))){vec3 o_=q+normalize(vRestN)*1.2/hairSize;vec4 h_=texture(hairBox,o_);skinShade*=clamp(h_.r*1.75,.12,1.);
  // the light's way, turned from the view to the head: read off how the head's own places run across the picture
  vec3 vx=dFdx(-vViewPosition),vy=dFdy(-vViewPosition),ox=dFdx(vOwn)*.01,oy=dFdy(vOwn)*.01,on=normalize(vRestN),c1=cross(vy,normal),c2=cross(normal,vx);float dt=dot(vx,c1);if(abs(dt)>1e-14){c1/=dt;c2/=dt;skinA=c1*ox.x+c2*oy.x+normal*on.x;skinB=c1*ox.y+c2*oy.y+normal*on.y;skinC=c1*ox.z+c2*oy.z+normal*on.z;skinOpen=vec4(h_.r*1.1,(h_.yzw-.50196)*2.);float in_=smoothstep(0.,2.,min(min(min(q.x,q.y),q.z),min(min(1.-q.x,1.-q.y),1.-q.z))*20.);skinOpen=mix(vec4(1.,0.,0.,0.),skinOpen,in_);}}}
{ vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),rx=dFdx(vRest),ry=dFdy(vRest),W=pow(abs(normalize(vRestN)),vec3(4.));W/=W.x+W.y+W.z;
 vec3 g=texture2D(skinSlope,vMapUv).xyz;if(skinMoved>.01)g+=texture2D(skinCrease,vMapUv).xyz*skinMoved;
 vec4 a=texture2D(skinRelief,vRest.zy/5.5),b=texture2D(skinRelief,vRest.xz/5.5),c=texture2D(skinRelief,vRest.xy/5.5);
 g=clamp(g,-2.,2.);g+=skinFine*.62*(vec3(0.,a.y-.502,a.x-.502)*W.x+vec3(b.x-.502,0.,b.y-.502)*W.y+vec3(c.x-.502,c.y-.502,0.)*W.z);
 float hx=dot(g,rx),hy=dot(g,ry);vec3 r1=cross(py,normal),r2=cross(normal,px);float d=dot(px,r1);
 float s=length(px)/max(1e-6,length(rx));vec3 q=sign(d)*(hx*r1+hy*r2)*s;normal=normalize(abs(d)*normal-q);
 skinCurve=vSkin.x; }`)
        .replace('#include <lights_fragment_begin>', () => lightsBegin())
        .replace('#include <aomap_fragment>', `{ float ao=pow(skinShade,1.22);vec3 red=mix(vec3(ao),pow(vec3(ao),vec3(.62,.86,1.)),.8);reflectedLight.indirectDiffuse*=red;reflectedLight.indirectSpecular*=ao*ao*mix(1.,ao,.5);float deep=smoothstep(.0,.42,ao);reflectedLight.directDiffuse*=mix(vec3(1.),red,.45)*mix(vec3(.30,.16,.12),vec3(1.),deep);reflectedLight.directSpecular*=deep; }`)
        .replace('#include <opaque_fragment>', 'if(!(outgoingLight.r>=0.&&outgoingLight.g>=0.&&outgoingLight.b>=0.&&outgoingLight.r+outgoingLight.g+outgoingLight.b<1e4))outgoingLight=diffuseColor.rgb*.3;outgoingLight=min(outgoingLight,vec3(3.5));\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'riptide-human-skin';
    return m;
  }

  // ----- eyes -----
  const EYES = { brown: ['#4a2610', '#7d4a22'], hazel: ['#74491d', '#7d7440'], green: ['#6b5c34', '#647560'], blue: ['#8a9aa4', '#48667f'], grey: ['#8d979c', '#56636c'], amber: ['#8a4f16', '#9c6a22'], black: ['#23130c', '#40261a'] };
  const smooth01 = t => t * t * (3 - 2 * t), bell = x => Math.exp(-x * x);
  // the iris: bundles of fibres round a ragged collar, clefts in it, furrows, and a dark rim
  const PATTERNS = [[803, 73, .53, .98, .62, .54, 1], [491, 98, .44, .76, .39, .81, 1.1], [207, 95, .56, .85, .84, .38, .89], [983, 48, .54, .91, .58, .98, 1.05], [193, 87, .52, .88, .75, .71, .95]];
  const irisMap = p => keep('iris' + p, () => {
    const [seed, bundles, collar, depth, furrows, curl, contrast] = PATTERNS[p], next = rng(seed), tab = Float32Array.from({ length: 32768 }, () => 2 * next() - 1), n = 512, out = new Uint8Array(n * n * 4), sat = v => clamp(v, 0, 1), TAU = Math.PI * 2;
    const N = (a, c, y) => { const x = (a + 2) * c, ix = Math.floor(x), iy = Math.floor(y), u = smooth01(x - ix), v = smooth01(y - iy), row = iy * 641, l = ix % c, r = l + 1 === c ? 0 : l + 1; return mix(mix(tab[(row + l) & 32767], tab[(row + r) & 32767], u), mix(tab[(row + 641 + l) & 32767], tab[(row + 641 + r) & 32767], u), v); };
    for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k += 4) {
      const u = (2 * x + 1) / n - 1, v = (2 * y + 1) / n - 1, r = Math.hypot(u, v); if (r < .1 || r > 1.04) { out[k + 1] = 120; continue; }
      const a = Math.atan2(v, u) / TAU, f = a + curl * (.009 * N(a, 18, 4 * r) + .003 * N(a, 43, 7 * r) + .0011 * N(a, 135, 11 * r)), ridge = collar + .067 * N(f, 17, 9) + .044 * N(f, 57, 8) + .022 * N(f, 122, 9), d = r - ridge - .016 * N(f, 210, 4 * r);
      const beam = N(f, bundles, 5 * r + 11), stretch = r + .089 * beam, thread = N(f, 233, 8 * r + 20) + .55 * N(f, 376, r * 11 + 33), grain = N(a, 479, r * 75 + 18), open = N(f, 45, r * 7 + 21) + .28 * beam + .1 * thread;
      const pit = sm(.06, .78, open) * bell((d - .052) / .173), lip = bell((d + .016 * beam + .007 * thread) / .022), gate = bell((stretch - .64) / .42), rim = sm(.78, 1, r), groove = sm(.54, .73, r) * bell((Math.cos(58 * r + 1.7 * N(a, 13, 29) + .5 * beam) - 1) / .26) * furrows;
      const pig = N(f, 23, r * 2 + 18), border = sm(-.058, .105, d + .043 * thread + .026 * beam), weave = N(f + .008 * r, 143, 15 * r + 17), twist = N(f - .022 * r, 197, 12 * r + 6), lace = bell((d + .046 * beam + .018 * weave) / .022);
      const body = beam * .103 + (thread * .17 + grain * .105 + weave * .113 + twist * .105) * (.41 + .59 * gate) * depth + (.25 * lip + .18 * lace - .28 * pit) * depth - .098 * groove + .075 * gate - .14;
      out[k] = 255 * sat(.461 + contrast * (.74 * body + .054 * pig) - .076 * rim + .055 * border); out[k + 1] = 255 * sat(.69 + body * 1.08 - .32 * rim + .062 * border - .15 * bell((r - .25) / .065)); out[k + 2] = 255 * sat(sm(.2, 1.03, r) + .065 * pig + .085 * body); out[k + 3] = 255 * sat(.5 + body * 1.42 - .1 * rim);
    }
    const t = new T.DataTexture(out, n, n); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
  });
  // the white: fine veins that wander in from the corners and fork, over broader ones deeper down
  const veins = () => keep('veins', () => {
    const n = 1024, D = 26, px = n / D, rand = rng(7891), out = new Uint8Array(n * n * 4), TAU = Math.PI * 2;
    const stroke = (x, y, w, s, deep) => { const u = x * px + n / 2, v = y * px + n / 2, r = w * px + (deep ? 1.22 : .47), e = Math.ceil(r * 1.85); for (let j = Math.max(0, Math.floor(v) - e); j <= Math.min(n - 1, Math.ceil(v) + e); j++) for (let i = Math.max(0, Math.floor(u) - e); i <= Math.min(n - 1, Math.ceil(u) + e); i++) { const k = (j * n + i) * 4 + deep; out[k] = Math.max(out[k], s * Math.exp(-((i - u) ** 2 + (j - v) ** 2) / (r * r))); } };
    const grow = (x, y, ang, w, lim, lev, deep) => { const st = .032, ph = rand() * TAU, sway = deep ? .12 : .38, amp = deep ? 65 : 174; let drift = 0, fork = .48 + rand(), h = ang;
      for (let d = 0; d < lim; d += st) { const q = Math.hypot(x, y); if (q < 6.2 || q > 14.5) break; const fade = 1 - d / lim, tap = (.46 + .54 * fade) * sm(0, .24, fade); stroke(x, y, w * tap, amp * tap * Math.min(1, w / .025), deep);
        drift = .86 * drift + (rand() - .5) * sway * .16; h += drift + .075 * (ang - h) + sway * .043 * Math.sin(7 * d + ph); x += st * Math.cos(h); y += st * Math.sin(h);
        if (lev && d > fork && fade > .19) { grow(x, y, h + (rand() < .5 ? -1 : 1) * (.29 + .72 * rand()), w * .62, (lim - d) * (.46 + .6 * rand()), lev - 1, deep); fork = d + .75 + 1.75 * rand(); } } };
    for (const deep of [1, 0]) for (let i = 0, c = deep ? 21 : 48; i < c; i++) { const a = TAU * (i + rand()) / c, r = 11.75 + rand() * 1.75; grow(r * Math.cos(a), r * Math.sin(a), a + Math.PI + (rand() - .5) * .61, deep ? .059 + .031 * rand() : .019 + .024 * rand(), 4 + rand() * 5, deep ? 1 : 2, deep); }
    const t = new T.DataTexture(out, n, n); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
  });
  // the ball, 1.4737 cm across its middle in the scans, with the clear dome's bulge; made in centimetres about its centre
  const BALL = 1.482, BULGE = .232, IRIS = .59;
  const eyeGeo = () => keep('eyeGeo', () => {
    const rings = [], N = 96, M = 72, pos = [], nor = [], idx = [];
    // (past what the lids ever show it draws in, so the skin at the outer corners need not bulge over it)
    const at = th => { const t = clamp((th - 1.02) / .55, 0, 1), B = BALL * (1 - .17 * t * t * (3 - 2 * t)), r = B * Math.sin(th), z = B * Math.cos(th); return [r, z + (th < 1.5 ? BULGE * Math.exp(-((r / .76) ** 4)) : 0)]; };
    for (let j = 0; j <= M; j++) { const f = j / M, th = f < .62 ? f / .62 * .95 : .95 + (f - .62) / .38 * (2.2 - .95); const [r, z] = at(th), a = at(Math.max(0, th - .002)), b = at(th + .002); let nr = -(b[1] - a[1]), nz = b[0] - a[0]; const l = Math.hypot(nr, nz) || 1; nr /= l; nz /= l; if (!j) { nr = 0; nz = 1; }
      for (let i = 0; i <= N; i++) { const p = i / N * Math.PI * 2, c = Math.cos(p), s = Math.sin(p); pos.push(r * c, r * s, z); nor.push(nr * c, nr * s, nz); } }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(pos.flatMap((v, i) => i % 3 === 2 ? [] : [.5 + v / 2.6]), 2)); g.setIndex(idx); return g;
  });
  function eyeMaterial(W, side, big = 1) { // (balls differ in size far more than irises do)
    const e = W.eyes || {}, d = Human.dice((+W.seed || 0) * 17 + 9), L = lookOf(W), dark = L.tone > 45;
    const names = dark ? ['black', 'brown', 'brown', 'brown'] : ['brown', 'hazel', 'blue', 'green', 'grey', 'brown', 'blue', 'amber'], pick = names[Math.floor(d.u() * names.length)];
    const pair = EYES[e.color] || (e.color ? [e.inner || e.color, e.color] : EYES[pick]), pat = Math.floor(d.u() * PATTERNS.length);
    const m = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .07, ior: 1.38 }); m.name = 'Eye';
    const U = { irisMap: { value: irisMap(((+e.pattern || pat) % PATTERNS.length + PATTERNS.length) % PATTERNS.length) }, veinMap: { value: veins() }, inner: { value: colour(pair[0]) }, outer: { value: colour(pair[1]) }, eyeSet: { value: new T.Vector4(IRIS / clamp(mix(1, big, .8), .8, 1.25) * (1 + num(e.size, 0) * .06), clamp(num(e.pupil, 34) / 100, .12, .8), num(e.red, 30) / 100, side) } };
    Object.defineProperty(m.userData, 'eye', { enumerable: false, value: U });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vE,vEye;varying vec3 vEz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE=position;{mat4 mi=inverse(modelMatrix);vEye=(isOrthographic?normalize((mi*vec4(inverse(viewMatrix)[2].xyz,0.)).xyz)*1e4:(mi*vec4(cameraPosition,1.)).xyz);vEz=normalize(normalMatrix*vec3(0.,0.,1.));}');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', () => `#include <lights_physical_pars_fragment>
uniform sampler2D irisMap,veinMap;uniform vec3 inner,outer;uniform vec4 eyeSet;varying vec3 vE,vEye,vEz;vec3 eyeN;float eyeIris,eyeLip;
void RE_Direct_Eye(const in IncidentLight light,const in vec3 pos,const in vec3 N,const in vec3 V,const in vec3 cc,const in PhysicalMaterial mat,inout ReflectedLight sum){
 vec3 L=light.direction;float nl=saturate(dot(N,L));vec3 R=reflect(-V,N);
 // a light shows in the wet surface as itself: a soft panel, about as big as a studio lamp looks from there
 vec3 X=normalize(cross(vec3(0.,1.,.01),L)),Y=cross(L,X);vec2 q=vec2(dot(R,X),dot(R,Y));L=normalize(L+V*.85);X=normalize(cross(vec3(0.,1.,.01),L));Y=cross(L,X);q=vec2(dot(R,X),dot(R,Y));float in_=step(0.,dot(R,L)),edge=pow(pow(abs(q.x)/.150,5.)+pow(abs(q.y)/.185,5.),.2);
 float F=.026+.974*pow(1.-saturate(dot(N,V)),5.);sum.directSpecular+=light.color*in_*(1.-smoothstep(.86,1.04,edge))*F*12.*step(.0,dot(N,L));
 L=light.direction;float d=dot(eyeN,L);vec3 soft=mix(vec3(saturate(d)),vec3(saturate(d*.62+.38),saturate(d*.70+.30),saturate(d*.76+.24)),1.-eyeIris);
 // light through the dome gathers on the far side of the iris
 vec2 sd=L.xy-vEz.xy*dot(L,vEz);soft*=1.+eyeIris*.55*clamp(-dot(normalize(sd+1e-5),normalize((eyeN-vEz).xy+1e-5))*0.,0.,1.);
 sum.directDiffuse+=light.color*BRDF_Lambert(mat.diffuseColor)*soft;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Eye
`)
        .replace('#include <map_fragment>', () => `
{ vec3 E=vE,dir=normalize(E-vEye),n;float r=length(E.xy),ir=eyeSet.x;
 float ex=exp(-pow(r/.76,4.)),db=-${BULGE}*ex*4.*pow(r/.76,3.)/.76;float zs=sqrt(max(.0,${(BALL * BALL).toFixed(5)}-r*r));vec2 u=r>1e-4?E.xy/r:vec2(0.);n=normalize(vec3(u*(r/max(zs,.05)-db),1.));
 vec3 t=refract(dir,n,1./1.34);float z0=sqrt(${(BALL * BALL).toFixed(5)}-ir*ir)+.012;float k=t.z<-.02?(z0-.075*0.-E.z)/t.z:0.;vec3 h=E+t*k;
 float q=length(h.xy)/ir;vec2 w=q>1e-4?h.xy/(q*ir):vec2(0.);
 float pu=eyeSet.y;float s=q<pu?.25*q/pu:.25+.75*(q-pu)/(1.-pu);vec4 I=texture2D(irisMap,.5+.5*w*s);vec4 I2=texture2D(irisMap,.5+.5*w*s,-1.);
 float limb=smoothstep(1.06,.86,q);
 vec3 c=mix(inner,outer,smoothstep(.12,.80,I2.b));float v=(I2.r-.42)*1.0;c*=clamp(1.+3.1*v,.18,2.6);c*=mix(.5,1.12,I2.g);
 c+=vec3(.05,.035,.02)*smoothstep(.55,.75,I2.r);
 c=mix(c,vec3(dot(c,vec3(.3,.6,.1))),.26)*mix(.92,.60,smoothstep(pu,.85,q));c*=mix(.20,1.,smoothstep(1.,.80,q));                         // the dark ring
 float pup=smoothstep(pu+.035+.02*(I.g-.5),pu-.01,q);c=mix(c,vec3(.0025),pup);c*=mix(.55,1.,smoothstep(pu,pu+.16,q));
 vec2 vv=E.xy*10./26.+.5;vv.x=eyeSet.w>0.?vv.x:1.-vv.x;vec4 V_=texture2D(veinMap,vv);float side=smoothstep(.6,1.45,abs(E.x));
 vec3 wht=mix(vec3(.43,.385,.35),vec3(.43,.30,.25),side*.7);wht=mix(wht,vec3(.62,.13,.09),clamp(V_.r*eyeSet.z*1.5*(.25+.75*side),0.,.62));wht=mix(wht,vec3(.55,.42,.50),clamp(V_.g*eyeSet.z*1.3,0.,.4));
 // the clear edge melts into the white
 float inn=smoothstep(ir*1.10,ir*.93,r+.02*(V_.g));eyeIris=inn;
 vec3 lc=mix(wht,wht*vec3(.42,.44,.48),smoothstep(ir*1.28,ir*1.0,r)*.75);diffuseColor.rgb=mix(lc,c,inn*limb);
 // the upper lid and its lashes shade the ball, and the corners lie deep
 diffuseColor.rgb*=mix(.55,1.,smoothstep(.62,.05,E.y))*mix(.55,1.,smoothstep(1.38,.85,abs(E.x)))*mix(.8,1.,smoothstep(-.75,-.45,E.y));
 vec3 inz=normalize(vEz);vec3 tx=normalize(dFdx(vViewPosition));eyeN=mix(normalize(vNormal),inz,inn); }`)
        .replace('#include <opaque_fragment>', 'if(!(outgoingLight.r>=0.&&outgoingLight.g>=0.&&outgoingLight.b>=0.&&outgoingLight.r+outgoingLight.g+outgoingLight.b<1e4))outgoingLight=diffuseColor.rgb*.3;outgoingLight=min(outgoingLight,vec3(3.5));\n#include <opaque_fragment>')
        .replace('#include <aomap_fragment>', '');
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', () => 'material.roughness=.05;eyeN=normalize(eyeN);\n#include <lights_fragment_begin>');
    };
    m.customProgramCacheKey = () => 'riptide-human-eye';
    return m;
  }

  // ----- onto the person -----
  // how sharply each point curves (per millimetre), from how its neighbours' normals lean away
  function curves(P, N) {
    const { A, H } = Human.data, c = new Float32Array(H.n), k = new Uint16Array(H.n), idx = A.idx, of = A.of, end = H.groups[1][0] + H.groups[1][1];
    for (let i = 0; i < end; i += 3) for (let e = 0; e < 3; e++) { const a = of[idx[i + e]], b = of[idx[i + (e + 1) % 3]], dx = P[b * 3] - P[a * 3], dy = P[b * 3 + 1] - P[a * 3 + 1], dz = P[b * 3 + 2] - P[a * 3 + 2], l2 = dx * dx + dy * dy + dz * dz; if (l2 < 1e-8) continue;
      const q = Math.abs((N[b * 3] - N[a * 3]) * dx + (N[b * 3 + 1] - N[a * 3 + 1]) * dy + (N[b * 3 + 2] - N[a * 3 + 2]) * dz) / l2 * .1; c[a] += q; c[b] += q; k[a]++; k[b]++; }
    for (let i = 0; i < c.length; i++) c[i] = k[i] ? c[i] / k[i] : 0;
    // evened out over the neighbours, as the light is
    for (let pass = 0; pass < 3; pass++) { const s = new Float32Array(c.length), w = new Uint16Array(c.length); for (let i = 0; i < end; i += 3) for (let e = 0; e < 3; e++) { const a = of[idx[i + e]], b = of[idx[i + (e + 1) % 3]]; s[a] += c[b]; s[b] += c[a]; w[a]++; w[b]++; } for (let i = 0; i < c.length; i++) if (w[i]) c[i] = .4 * c[i] + .6 * s[i] / w[i]; }
    return c;
  }
  const restAttr = () => keep('rest', () => ({ rest: new T.BufferAttribute(Human.spread(Human.data.A.pos, 3), 3), restN: new T.BufferAttribute(Human.spread(Human.normalsOf(Human.data.A.pos), 3), 3) }));
  Human.PARTS_OF.push((g, kit) => {
    const { A, H } = Human.data, W = kit.W, pack = draw(W), by = {}; g.children.forEach(m => { if (m.isSkinnedMesh) by[m.name] = m; });
    const cur = curves(kit.S.P, kit.S.N), info = new Float32Array(H.drawn * 3); for (let i = 0; i < H.drawn; i++) { const o = A.of[i]; info[i * 3] = Math.min(1.5, cur[o]); info[i * 3 + 1] = A.thick[o] / 255; info[i * 3 + 2] = A.ao[o] / 255; }
    const ia = new T.BufferAttribute(info, 3), R = restAttr();
    for (const n of ['face', 'body']) { const geo = by[n].geometry; geo.setAttribute('rest', R.rest); geo.setAttribute('restN', R.restN); geo.setAttribute('skinInfo', ia); if (pack) by[n].material = skinMaterial(n, pack); }
    kit.skin = pack;
    // the mouth: wet pink flesh that darkens going back, and teeth
    const depth = (z0, z1, lo, side = .35) => { const c = new Float32Array(H.drawn * 3); for (let i = 0; i < H.drawn; i++) { const z = A.pos[A.of[i] * 3 + 2], q = lo + (1 - lo) * sm(z0, z1, z - Math.abs(A.pos[A.of[i] * 3]) * side); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = q; } return new T.BufferAttribute(c, 3); };
    by.mouth.geometry.setAttribute('color', keep('mouthC', () => depth(5.5, 12, .03))); 
    // enamel: each tooth its own shade, warmer where it leaves the gum, clearer and greyer along its edge, the row darker the further back it goes
    { const c = new Float32Array(H.drawn * 3), d = Human.dice((+W.seed || 0) * 103 + 31), at = new Map(), old = clamp((num(W.age, 28) - 25) / 50, 0, 1); for (const t of Human.teeth()) { const own = 1 + .05 * clamp(d.g(), -2, 2), warm = .03 * d.g() + (t.n === 2 ? .06 : t.n > 2 ? .03 : 0) + .10 * old, back = t.mid[2] - Math.abs(t.mid[0]) * .75, deep = .05 + .95 * sm(8.4, 12.0, back); for (const v of t.pts) { const e = (A.pos[v * 3 + 1] - t.lo[1]) / (t.hi[1] - t.lo[1]), g = t.upper ? e : 1 - e, side = Math.abs(A.pos[v * 3] - t.mid[0]) / Math.max(.1, (t.hi[0] - t.lo[0]) / 2), neck = sm(.30, .75, g), edge = sm(.16, 0, g), l = own * deep * mix(1, .74, sm(.62, 1, side) * (t.n < 4 ? 1 : .4)) * mix(1, .84, neck) * mix(1, .86, edge); at.set(v, [l, l * (1 - .7 * warm - .08 * neck), l * (1 - 1.3 * warm - .15 * neck + .07 * edge)]); } }
      for (let i = 0; i < H.drawn; i++) { const q = at.get(A.of[i]); if (q) for (let a = 0; a < 3; a++) c[i * 3 + a] = Math.max(0, q[a]); } by.teeth.geometry.setAttribute('color', new T.BufferAttribute(c, 3)); }
    by.mouth.material = keep('mouthM', () => new T.MeshPhysicalMaterial({ name: 'Mouth', color: '#a8504a', roughness: .32, clearcoat: .6, clearcoatRoughness: .18, vertexColors: true }));
    const wh = clamp(num(W.teeth, 48) / 100, 0, 1), tc = new T.Color().setRGB(mix(.56, .84, wh), mix(.41, .71, wh), mix(.27, .58, wh));
    by.teeth.material = new T.MeshPhysicalMaterial({ name: 'Teeth', color: tc, roughness: .36, clearcoat: .35, clearcoatRoughness: .14, envMapIntensity: .25, vertexColors: true });
    by.teeth.castShadow = by.mouth.castShadow = false;
    // the soft shade the lids and lashes throw on the ball (the scans' own film of tears isn't drawn: the ball is wet)
    by.tear.visible = false;
    const shade = keep('shadeC', () => { const c = new Float32Array(H.drawn * 4); for (let i = 0; i < H.drawn; i++) { const o = A.of[i], a = 1 - A.ao[o] / 255, x = Math.abs(A.pos[o * 3]), y = A.pos[o * 3 + 1]; c[i * 4 + 3] = Math.pow(a, 1.35) * .86 * mix(.30, 1, sm(1.95, 2.35, x)) * mix(.42, 1, sm(162.15, 162.6, y)); } return new T.BufferAttribute(c, 4); });
    by.lidshade.geometry.setAttribute('color', shade); by.lidshade.material = keep('shadeM', () => new T.MeshBasicMaterial({ name: 'Lid shade', color: 0x0a0302, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })); by.lidshade.renderOrder = 2; by.lidshade.castShadow = by.lidshade.receiveShadow = false;
    // the eyes, each on its own bone, so looking about turns them
    ['Left', 'Right'].forEach((s, j) => { const bone = kit.B.list[H.boneAt[s + 'Eye']], k = kit.S.eyes[j][3] / H.eyes[j][3], m = new T.Mesh(eyeGeo(), eyeMaterial(W, j ? -1 : 1, k)); m.name = s + 'EyeBall'; m.scale.setScalar(Human.CM * k); m.position.set((j ? -.007 : .007) * .01, -.0115 * .01, -.122 * .01 * k); m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; bone.add(m); });
  });
  // ----- fingernails: a thin curved plate laid on the end of each finger, with a pale moon and a white edge -----
  Human.PARTS_OF.push((g, kit) => {
    const { A, H } = Human.data, S = kit.S, W = kit.W, pos = [], nor = [], col = [], si = [], sw = [], idx = [], V = (a, b, c) => new T.Vector3(a, b, c), pt = i => V(S.P[i * 3], S.P[i * 3 + 1], S.P[i * 3 + 2]), byBone = {};
    for (let i = 0; i < H.n; i++) if (A.sw[i * 4] > 150) (byBone[A.si[i * 4]] ||= []).push(i);
    const polish = W.nails?.color ? colour(W.nails.color) : null, long = .10 + num(W.nails?.length, 0) / 100 * .7, L0 = kit.skin?.L || lookOf(W), m = L0.melanin, bed = new T.Color(.80 * Math.exp(-m * .32), .50 * Math.exp(-m * .52), .42 * Math.exp(-m * .62));
    for (const s of ['Left', 'Right']) for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      const b3 = H.boneAt[s + 'Hand' + f + '3'], J3 = S.J[b3], J2 = S.J[H.boneAt[s + 'Hand' + f + '2']], P3 = byBone[b3]; if (!P3) continue; const pts = P3.map(pt), d2 = J3.clone().sub(J2).normalize();
      // the way the finger points at its end, and the way its back faces
      let far = 0; for (const p of pts) far = Math.max(far, p.clone().sub(J3).dot(d2)); const tipPts = pts.filter(p => p.clone().sub(J3).dot(d2) > far * .55), cen = tipPts.reduce((a, p) => a.add(p), V(0, 0, 0)).multiplyScalar(1 / Math.max(1, tipPts.length)), d = cen.clone().sub(J3).normalize().lerp(d2, .5).normalize();
      const hd = S.J[H.boneAt[s + 'Hand']], of = q => S.J[H.boneAt[s + 'Hand' + q + '1']], back = of('Middle').clone().sub(hd).cross(of('Pinky').clone().sub(of('Index'))).multiplyScalar(s === 'Left' ? 1 : -1).normalize();
      const n = f === 'Thumb' ? thumbBack(back, S.J[H.boneAt[s + 'HandThumb1']], J2, J3) : back.clone(); n.addScaledVector(d, -n.dot(d)).normalize(); const side = d.clone().cross(n).normalize(), at = new Map(P3.map((q, i) => { const v = pts[i].clone().sub(J3); return [q, [v.dot(side), v.dot(d), v.dot(n)]]; })), loc = [...at.values()];
      const tris = []; for (let i = 0; i < A.idx.length; i += 3) { const q = at.get(A.of[A.idx[i]]), r = q && at.get(A.of[A.idx[i + 1]]), t = r && at.get(A.of[A.idx[i + 2]]); if (t) tris.push([q, r, t]); }
      let end = 0, w = 0; for (const q of loc) end = Math.max(end, q[1]); for (const q of loc) if (q[1] > end - 1.3 && q[1] < end - .4) w = Math.max(w, Math.abs(q[0])); const Ln = f === 'Thumb' ? 1.45 : f === 'Pinky' ? 1.0 : 1.2, hw = w * .80, U = 10, R = 14, base = pos.length / 3;
      // how high the finger's back stands at a place, off its own surface
      const top = (x, y) => { let z = -9; for (const [q, r, t] of tris) { const D = (r[1] - t[1]) * (q[0] - t[0]) + (t[0] - r[0]) * (q[1] - t[1]); if (Math.abs(D) < 1e-9) continue; const a = ((r[1] - t[1]) * (x - t[0]) + (t[0] - r[0]) * (y - t[1])) / D, b = ((t[1] - q[1]) * (x - t[0]) + (q[0] - t[0]) * (y - t[1])) / D; if (a > -.02 && b > -.02 && a + b < 1.02) z = Math.max(z, a * q[2] + b * r[2] + (1 - a - b) * t[2]); } return z; };
      // a smooth curved plate through it: across and along, no lumps
      const fitTo = (() => { const M_ = Array.from({ length: 5 }, () => new Float64Array(6)), P_ = []; for (let i = -4; i <= 4; i++) for (let j = 0; j <= 7; j++) { const x = i / 4 * hw, y = end - Ln - .1 + (Ln - .12) * j / 7, z = top(x, y); if (z > -5 && z > -.1) P_.push([x, y - end, z]); }
        for (const [x, y, z] of P_) { const r = [1, x, x * x, y, y * y]; for (let i = 0; i < 5; i++) { for (let j = 0; j < 5; j++) M_[i][j] += r[i] * r[j]; M_[i][5] += r[i] * z; } } for (let i = 0; i < 5; i++) M_[i][i] += 1e-4;
        for (let i = 0; i < 5; i++) { let k = i; for (let j = i + 1; j < 5; j++) if (Math.abs(M_[j][i]) > Math.abs(M_[k][i])) k = j; [M_[i], M_[k]] = [M_[k], M_[i]]; for (let j = 0; j < 5; j++) if (j !== i) { const q = M_[j][i] / M_[i][i]; for (let c = i; c < 6; c++) M_[j][c] -= q * M_[i][c]; } }
        const C = M_.map((r, i) => r[5] / r[i]); C[2] = clamp(C[2], -.9 / hw, -.15 / hw); const f = (x, y) => C[0] + C[1] * x + C[2] * x * x + C[3] * (y - end) + C[4] * (y - end) ** 2; const over = P_.map(([x, y, z]) => Math.abs(x) < hw * .8 ? z - f(x, y + end) : 0).sort((p, q) => q - p); return { f, up: over[Math.floor(P_.length * .06)] || 0 }; })(), high = (x, y) => fitTo.f(x, y) + fitTo.up;
      const y0 = end - Ln - .10, row = []; for (let j = 0; j <= R; j++) { const v = j / R, ww = hw * Math.sqrt(1 - Math.max(0, 1 - v / .3) ** 2.4) * (1 - .10 * sm(.75, 1, v)), y = y0 + (Ln + long) * v - .0; for (let i = 0; i <= U; i++) { const u = i / U * 2 - 1, yy = y - .10 * u * u * sm(.7, 1, v), x = u * ww, on = Math.min(yy, end - .18), h = high(x * .92, on) + .012 + .028 * sm(0, .3, v) * (1 - u * u * .6) - .05 * Math.max(0, yy - end + .2); row.push(J3.clone().addScaledVector(side, x).addScaledVector(d, yy).addScaledVector(n, h)); const edge = sm(.86, .90, v - .03 * u * u), moon = (1 - sm(.16, .26, v + .12 * u * u)) * .35, c = polish || bed.clone().lerp(new T.Color(.72, .62, .53).multiplyScalar(Math.exp(-m * .14)), Math.max(moon * .7, edge * .55)); col.push(c.r, c.g, c.b); si.push(b3, 0, 0, 0); sw.push(1, 0, 0, 0); } }
      for (const p of row) pos.push(p.x * Human.CM, p.y * Human.CM, p.z * Human.CM); const flip = side.clone().cross(d).dot(n) < 0; for (let j = 0; j < R; j++) for (let i = 0; i < U; i++) { const a = base + j * (U + 1) + i, b = a + U + 1; if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new T.Float32BufferAttribute(col, 3)); geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4)); geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new T.SkinnedMesh(geo, new T.MeshPhysicalMaterial({ name: 'Nails', vertexColors: true, roughness: polish ? .16 : .34, clearcoat: polish ? 1 : .35, clearcoatRoughness: .15, side: T.DoubleSide })); mesh.name = 'nails'; mesh.frustumCulled = false; mesh.bind(g.children.find(q => q.isSkinnedMesh).skeleton, new T.Matrix4()); mesh.receiveShadow = true; geo.boundingSphere = mesh.boundingSphere = new T.Sphere(V(0, .9, 0), 1.6); g.add(mesh);
  });
  Human.skin = { draw, lookOf, EYES };
})();
