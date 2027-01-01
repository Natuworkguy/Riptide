// Editable motion-graphic loops: a luminous symbol, typography and its own cyclic clock.
// No baked clip or soundtrack. All art is ordinary paths, text, shapes and editable keys.
const NeonLoop = (() => {
  const round = (v, n=3) => +v.toFixed(n);
  const PALETTES = {
    vermilion: { line:'#ff352f', hot:'#ff766b', glow:'#ef1722', paper:'#f8f8fa', cold:'#cbd7e3' },
    electric: { line:'#45c8ff', hot:'#a2ebff', glow:'#117fdc', paper:'#f8fcff', cold:'#c6dce9' },
    acid: { line:'#c4ff48', hot:'#efffaf', glow:'#8ddc21', paper:'#f6fff4', cold:'#d1dcce' },
  };
  function options(a={}) {
    const title = String(a.title ?? 'STILL IN MOTION').trim().replace(/\s+/g,' ').slice(0,72);
    if (!title) throw new Error('Give the loop a title');
    const palette = String(a.palette ?? 'vermilion'), cycles = +(a.cycles ?? 2);
    if (!PALETTES[palette]) throw new Error('Choose vermilion, electric or acid');
    if (!Number.isInteger(cycles) || cycles < 1 || cycles > 8) throw new Error('Choose 1 to 8 complete cycles');
    if (!(Number.isFinite(S.dur) && S.dur >= .5 && S.dur <= 3600)) throw new Error('Set a composition length of at least half a second');
    const frameCount = Math.round(S.dur * FPS), period = S.dur / cycles;
    if (period * FPS < 8) throw new Error('Use fewer cycles or a longer timeline: each cycle needs at least 8 frames');
    return {title,palette,cycles,period,frameCount};
  }
  function create(a={}) {
    const o=options(a), P=PALETTES[o.palette], d=o.period, W=S.w,H=S.h, u=Math.min(W,H)/1080;
    if (!(u>0 && Number.isFinite(u))) throw new Error('Set the composition size first');
    const cx=W/2,cy=H*.55, m=Math.min(H*.40,W*.52), kids=[];
    const layer=(type,props,name)=>{ const L=makeLayer(type,{...props},name); kids.push(L); return L; };
    const path=(name,shape,x,y,w,h,stroke,width,glow,amount,size)=>layer('path',
      {pathd:shape,vb:'0 0 100 100',pfill:false,x,y,w,h,stroke,strokeWidth:width,cap:'butt',join:'miter',
        ogColor:glow,ogOpacity:amount,ogSize:size,fill:'#050507'},name);
    // The backdrop is an ordinary layer, so adding/removing the group never changes the composition background.
    layer('rect',{x:cx,y:H/2,w:W,h:H,radius:0,fill:'#050507',strokeWidth:0},'Black backdrop');
    const aura=layer('ellipse',{x:cx,y:cy,w:m*2.2,h:m*1.9,fill:P.glow,fill2:'#050507',
      grad:'radial',opacity:.13,blur:45*u,strokeWidth:0},'Ambient light');
    // Outline geometry, not an opaque rectangle; the glow wraps both sides of the stroke.
    const stand=path('Hollow pedestal','M8 98 V8 H92 V98',cx,H*.89,m*.32,H*.29,P.cold,12*u,P.cold,60,34*u);
    const square=path('Neon frame','M5 5 H95 V95 H5 Z',cx,cy,m,m,P.line,16*u,P.glow,92,72*u);
    const inner=path('White pulse mark','M20 50 H80 M50 20 V80',cx,cy,m*.58,m*.58,P.paper,19*u,P.cold,80,54*u);
    const slash=path('Pulse highlight','M4 45 H96',cx,cy,m*.35,m*.35,P.hot,3*u,P.glow,65,33*u);
    slash.p.opacity=.0; slash.p.rotation=-20;
    // Size to actual canvas and title length, including tracking. Title is native editable text.
    const sz=Math.min(70*u,W*.78/(Math.max(4,Array.from(o.title).length)*.86));
    const title=layer('text',{text:o.title,x:cx,y:H*.145,font:'Inter',weight:600,size:sz,spacing:sz*.26,align:'center',
      lineh:100,fill:P.paper,strokeWidth:0,ogColor:P.cold,ogOpacity:36,ogSize:40*u},'Title');
    function track(L,k,rows) { for(const [f,v,e] of rows) setKey(L,k,round(f*d),v,e||'sineInOut'); }
    // Every track returns to the same value at each cycle's exact end. Easing has matching zero velocity at the join.
    const moveY=[[0,cy+m*.075],[.5,cy-m*.095],[1,cy+m*.075]];
    const turn=[[0,-13],[.5,17],[1,-13]];
    const scale=[[0,.96],[.25,1.035],[.5,1.065],[.75,1],[1,.96]];
    for(const L of [square,inner,slash]) {
      track(L,'y',moveY);track(L,'rotation',turn.map(([t,v])=>[t,v+(L===slash?-20:0)]));track(L,'scale',scale);
    }
    track(square,'ogOpacity',[[0,73],[.30,100],[.5,84],[.75,100],[1,73]]);
    track(square,'stroke',[[0,P.line],[.30,P.hot],[.5,P.line],[.75,P.hot],[1,P.line]]);
    track(inner,'ogOpacity',[[0,52],[.3,94],[.5,68],[.75,92],[1,52]]);
    track(inner,'opacity',[[0,.88],[.3,1],[.5,.94],[.75,1],[1,.88]]);
    track(stand,'ogOpacity',[[0,38],[.5,75],[1,38]]);
    track(aura,'opacity',[[0,.09],[.3,.21],[.5,.13],[.75,.18],[1,.09]]);
    track(slash,'opacity',[[0,0],[.29,0],[.40,.66],[.53,0],[1,0]]);
    track(title,'ogOpacity',[[0,32],[.5,52],[1,32]]);
    const G=makeLayer('group',{x:cx,y:H/2,w:W,h:H,ax:cx,ay:H/2,w0:W,h0:H,gloop:d,fill:'#8b8b98'},'Neon loop');
    // Group time repeats one editable cycle. Changing the group period or key times later is supported by the editor.
    for(const L of kids) { L.parent=G.id;L.in=0;L.out=S.dur; }
    G.in=0;G.out=S.dur;tidyGroups();setSelection([G.id]);freshLayer=G.id;refresh();
    status('Neon loop added: edit its title, paths, glow and one cycle of keys.');
    return {ok:true,id:G.id,layers:kids.map(L=>({id:L.id,name:L.name})),cycles:o.cycles,period:d,duration:S.dur,
      frames:o.frameCount,frame_rate:FPS,keys:kids.reduce((n,L)=>n+Object.values(L.keys).reduce((x,ks)=>x+ks.length,0),0)};
  }
  // Read only the rendered 2D composition; no seeking media or pretending a pending native render is a finished frame.
  // Compare the theoretical endpoint AND the last frame that the real export includes (which excludes an extra end frame).
  function compare(a,b) {
    if(a.length!==b.length||a.length===0||a.length%4)throw new Error('Frames must be equally sized RGBA buffers');
    let sum=0,changed=0,max=0;
    for(let i=0;i<a.length;i+=4) {
      const r=Math.abs(a[i]-b[i]),g=Math.abs(a[i+1]-b[i+1]),b0=Math.abs(a[i+2]-b[i+2]);
      sum+=r+g+b0; const q=Math.max(r,g,b0); if(q>3)changed++; if(q>max)max=q;
    }
    return {mean:round(sum/(a.length*3/4),5),changed_percent:round(changed*400/a.length,4),max};
  }
  function thumb(c) {const k=Math.min(1,420/Math.max(c.width,c.height));if(k===1)return c.toDataURL('image/png');
    const d=document.createElement('canvas');d.width=Math.round(c.width*k);d.height=Math.round(c.height*k);d.getContext('2d').drawImage(c,0,0,d.width,d.height);return d.toDataURL('image/png');}
  async function inspect(a={}) {
    const fps=+(a.fps??FPS),start=+(a.start??0),end=+(a.end??S.dur);
    if(!(Number.isFinite(fps)&&fps>=1&&fps<=240&&Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>start&&end<=S.dur+1e-6))
      throw new Error('Choose a valid interval and frame rate');
    const n=Math.round((end-start)*fps);
    if(n<4)throw new Error('Check a range of at least four frames');
    if(playing)throw new Error('Pause the timeline before checking the loop');
    if(S.layers.some(L=>L.cels?.length || L.p?.frame || (!L.hidden&&['video','world','model','shape3d','page'].includes(L.type))))
      throw new Error('This checker is for ordinary 2D motion graphics, not frame-by-frame drawings, layout frames, video, nested pages or native 3D.');
    const project=S; await Fonts.ready(S.layers);
    if(S!==project||playing)throw new Error('The project or playback changed while preparing the check');
    const k=Math.min(1,Math.sqrt(2100000/(S.w*S.h))),w=Math.max(1,Math.round(S.w*k)),h=Math.max(1,Math.round(S.h*k));
    const frames={};
    const times={first:start,next:start+1/fps,previous:start+(n-2)/fps,last:start+(n-1)/fps,endpoint:end};
    const prevFps=RFPS;
    try { for(const [name,t] of Object.entries(times)) {
      const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});
      renderScene(g,Math.min(end,t),k,{fps,frame:true,dx:0,dy:0});frames[name]={pixels:g.getImageData(0,0,w,h).data,
        thumbnail:a.thumbnails?thumb(c):undefined};
    } } finally { RFPS=prevFps; }
    const endpoint=compare(frames.first.pixels,frames.endpoint.pixels), seam=compare(frames.last.pixels,frames.first.pixels);
    const interior=[compare(frames.first.pixels,frames.next.pixels),compare(frames.previous.pixels,frames.last.pixels)];
    return {ok:true,frame_rate:fps,frame_count:n,endpoint,exported_join:seam,neighbor_steps:interior,
      endpoint_matches:endpoint.max===0,join_mean_ratio:round(seam.mean/Math.max(.001,...interior.map(x=>x.mean)),3),
      preview_size:[w,h],...(a.thumbnails?{thumbnails:Object.fromEntries(['first','last','endpoint'].map(n=>[n,frames[n].thumbnail]))}:{}),
      note:`${k===1?'Native-size':'Reduced-size'} rendered RGB pixels, not a guarantee of perceptual smoothness. Audio seams are not measured.`};
  }
  async function open() {
    const choice=await choose();if(!choice)return;
    try{create(choice);}catch(e){UI.alert('Cannot make loop',e.message);}
  }
  const choose=()=>new Promise(resolve=>{
    const w=document.createElement('div');w.className='modal-wrap neonloop-maker';
    w.innerHTML='<div class="modal" role="dialog" aria-modal="true" aria-label="Neon loop settings"><h3>Neon loop</h3><p>Adds an editable group, leaving your existing work intact. Complete cycles fill the timeline.</p><label class="ff">Title <input class="mfield" type="text" maxlength="72" value="STILL IN MOTION" data-loop="title"></label><div class="ff"><label>Accent</label><div class="seg"><button class="tb small on" data-palette="vermilion" aria-pressed="true">Vermilion</button><button class="tb small" data-palette="electric" aria-pressed="false">Electric blue</button><button class="tb small" data-palette="acid" aria-pressed="false">Acid green</button></div></div><label class="ff">Cycles <input class="mfield" type="number" min="1" max="8" step="1" value="2" data-loop="cycles"></label><div class="mbtns"><button class="btn" data-loop="cancel">Cancel</button><button class="btn primary" data-loop="create">Add loop</button></div></div>';
    document.body.appendChild(w);
    let palette='vermilion';
    const finish=v=>{w.remove();resolve(v);};
    function accept() {const title=w.querySelector('[data-loop="title"]').value,cycles=+w.querySelector('[data-loop="cycles"]').value;
      try {options({title,palette,cycles});}catch(e){w.querySelector('p').textContent=e.message;return;}
      finish({title,palette,cycles});}
    w.addEventListener('click',e=>{
      const b=e.target.closest('[data-palette]');
      if(b){palette=b.dataset.palette;w.querySelectorAll('[data-palette]').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',x===b?'true':'false');});}
      else if(e.target===w||e.target.closest('[data-loop="cancel"]'))finish(null);
      else if(e.target.closest('[data-loop="create"]'))accept();
    });
    w.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();finish(null);}else if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();e.stopPropagation();accept();}},true);
    const field=w.querySelector('[data-loop="title"]');field.focus();field.select();
  });
  async function showInspect() {
    let r;try{r=await inspect({thumbnails:true});}catch(e){return UI.alert('Check loop seam',e.message);}
    const w=document.createElement('div');w.className='modal-wrap neonloop-check';
    const title=r.endpoint_matches?'The endpoint matches':'The endpoint differs';
    w.innerHTML='<div class="modal" role="dialog" aria-modal="true" aria-label="Loop seam report" style="width:min(760px,94vw)"><h3></h3><p class="loop-report"></p><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px" data-loop-frames></div><p style="font-size:12px">'+r.note+'</p><div class="mbtns"><button class="btn primary" data-loop-close>Done</button></div></div>';
    w.querySelector('h3').textContent=title;
    w.querySelector('.loop-report').textContent=`Endpoint mean change: ${r.endpoint.mean}/255. Last exported frame → first: ${r.exported_join.mean}/255; adjacent steps: ${r.neighbor_steps.map(x=>x.mean).join(' and ')}. ${r.frame_count} frames at ${round(r.frame_rate)} fps.`;
    for(const [key,label] of [['last','Last exported'],['first','First'],['endpoint','At end (not exported)']]) {
      const fig=document.createElement('figure');fig.style.margin='0';const img=new Image();img.src=r.thumbnails[key];img.alt=label;img.style.width='100%';const cap=document.createElement('figcaption');cap.textContent=label;fig.append(img,cap);w.querySelector('[data-loop-frames]').append(fig);
    }
    document.body.appendChild(w);w.addEventListener('click',e=>{if(e.target===w||e.target.closest('[data-loop-close]'))w.remove();});
    w.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();w.remove();}},true);w.querySelector('[data-loop-close]').focus();
  }
  COMMANDS.push({group:'Animate',label:'Make a neon graphic loop…',keys:[],run:open},
    {group:'Animate',label:'Check loop seam…',keys:[],run:showInspect});
  LIVE.ops.make_neon_loop=create;
  LIVE.ops.check_loop_seam=inspect;
  return {create,inspect,compare};
})();
