// Measure a motion graphic's actual frame-to-frame loop seam without editing it.
const LoopSeam = (() => {
  const round = (v,n=3) => +v.toFixed(n);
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
  async function showInspect() {
    let r;try{r=await inspect({thumbnails:true});}catch(e){return UI.alert('Check loop seam',e.message);}
    const w=document.createElement('div');w.className='modal-wrap loop-seam-check';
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
  COMMANDS.push({group:'Animate',label:'Check loop seam…',keys:[],run:showInspect});
  LIVE.ops.check_loop_seam=inspect;
  return {inspect,compare};
})();
