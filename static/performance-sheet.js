// Music-video performance sheet. The finished result is ordinary, editable picture cels,
// not a flattened video. A vocal recording stays in its own audio track.
const PerformanceSheet = (() => {
  const POSES = [['rest','Rest'],['closed','M / B / P'],['open','A / AH'],['wide','E / EE'],['round','O / OO'],['teeth','F / V'],['small','Other consonants']];
  const names = new Map(POSES);
  const fail = msg => { throw new Error(msg); };
  const finite = (n, label) => { if (typeof n !== 'number' || !Number.isFinite(n)) fail(label + ' must be a number'); return n; };
  const frameOf = t => Math.round(t * FPS);
  const layerBy = v => S.layers.find(l=>String(l.id)===String(v) || l.name===v);
  const projectFPS = () => FPS; // Riptide's timeline frame rate, independent of export frame rate.
  const assetOK = (id, seen = new Set()) => { const A=S.assets?.[id]; if(!A||seen.has(id))return false; seen.add(id); return A.kind==='painted'?assetOK(A.base,seen):!!A.src && !['video','model','font','audio'].includes(A.kind); };
  const shape = s => s === 'm' ? 'closed' : s === 'f' ? 'teeth' : ['a','ah','uh','h'].includes(s) ? 'open' : ['ee','e','i','y'].includes(s) ? 'wide' : ['o','oo','w','r','er','sh'].includes(s) ? 'round' : 'small';
  const weight = s => ['a','ah','e','ee','o','oo','er'].includes(s) ? 1 : ['m','f','uh','i','th','s','sh'].includes(s) ? .75 : .5;
  function range(start,end) {
    const a=frameOf(finite(start,'Start')), b=frameOf(finite(end,'End'));
    if(a<0 || b>frameOf(S.dur) || b<=a || b-a>FPS*300) fail('Choose a positive range of at most five minutes inside the timeline.');
    return [a,b];
  }
  // Timings use relative word boundaries from the existing voice aligner. They are an
  // approximation, especially for singing; a user can replace every cue in the sheet.
  function draft({text,start,end,hold=2,rms=null}) {
    const [a,b]=range(start,end), dur=(b-a)/FPS;
    if(typeof text!=='string'||!text.trim()||text.length>10000) fail('Enter the words for this phrase (up to 10,000 characters).');
    if(![1,2,3].includes(hold)) fail('Choose one, two or three frames per drawing.');
    let words=text.trim().split(/\s+/).map(w=>Actors.soundsOf(w)), timings;
    if(!words.some(w=>w.length))fail('No pronounceable words found. Enter English words or edit mouth cues manually.');
    if (rms) {
      const alignment=Actors.align(text,rms,0,dur);
      timings=alignment?.words;
    }
    if(!timings || timings.length!==words.length) {
      const weights=words.map(w=>w.reduce((sum,s)=>sum+weight(s),0)), total=weights.reduce((x,y)=>x+y,0);
      if(!total) fail('No pronounceable words found. Enter English words or edit mouth cues manually.');
      let t=0; timings=weights.map(w=>{const x=t;t+=dur*w/total;return [x,t];});
    }
    const marks=[];
    for(let i=0;i<words.length;i++){
      let [t,z]=timings[i]; const total=words[i].reduce((x,s)=>x+weight(s),0);
      for(const s of words[i]){const next=t+(z-timings[i][0])*weight(s)/total;marks.push({from:t,to:next,pose:shape(s)});t=next;}
    }
    const sorted=rms?[...rms].sort((x,y)=>x-y):null, gate=sorted?Math.max(.003,sorted[Math.floor(sorted.length*.95)]*.09):0;
    const cues=[]; let j=0;
    for(let k=a;k<b;k+=hold){
      const t=(k-a+Math.min(hold,b-k)/2)/FPS;
      while(j<marks.length&&marks[j].to<=t)j++;
      const silent=!!rms && (rms[Math.min(rms.length-1,Math.floor(t*100))]||0)<gate;
      const pose=!silent&&marks[j]&&marks[j].from<=t?marks[j].pose:'rest';
      if(cues.at(-1)?.pose!==pose)cues.push({frame:k,pose});
    }
    return {start:a,end:b,cues};
  }
  async function vocalRms(clip,start,end) {
    if(!clip||!SND[clip.sound]) fail('Choose an imported vocal recording or leave audio off.');
    if(start<clip.start-1/FPS || end>clip.start+clip.len+1/FPS) fail('The phrase range must be inside the vocal clip.');
    const buf=await decodeSound(clip.sound), sr=buf.sampleRate, channels=Array.from({length:buf.numberOfChannels},(_,i)=>buf.getChannelData(i));
    const offset=clip.in+start-clip.start, n=Math.ceil((end-start)*100), result=new Float32Array(n);
    for(let i=0;i<n;i++){
      const a=Math.max(0,Math.floor((offset+i/100)*sr)), b=Math.min(buf.length,Math.floor((offset+(i+1)/100)*sr));
      let e=0;
      for(const ch of channels)for(let k=a;k<b;k++)e+=ch[k]*ch[k];
      result[i]=b>a?Math.sqrt(e/((b-a)*channels.length)):0;
    }
    return result;
  }
  // Seven original simple, transparent mouths. The animator can replace each with their own
  // equally framed art; no external image or music is needed for these starter drawings.
  function sprite(pose){
    const c=document.createElement('canvas');c.width=320;c.height=180;
    const g=c.getContext('2d');g.translate(160,90);g.lineCap='round';g.lineJoin='round';
    const dims={rest:[74,3],closed:[75,2],open:[64,56],wide:[90,25],round:[43,53],teeth:[71,16],small:[55,20]};
    const [rx,ry]=dims[pose];g.fillStyle='#301b29';g.strokeStyle='#321723';g.lineWidth=8;
    if(pose==='rest'||pose==='closed'){g.beginPath();g.moveTo(-rx,0);g.quadraticCurveTo(0,pose==='rest'?15:-4,rx,0);g.stroke();return c.toDataURL('image/png');}
    g.beginPath();g.ellipse(0,0,rx,ry,0,0,Math.PI*2);g.fill();g.stroke();g.save();g.clip();
    g.fillStyle='#fff0dc';g.fillRect(-rx,-ry-2,2*rx,Math.min(18,ry*.7));g.fillStyle='#e87b88';g.beginPath();g.ellipse(0,ry*.85,rx*.62,ry*.43,0,0,Math.PI*2);g.fill();
    if(pose==='teeth'){g.fillStyle='#fff0dc';g.fillRect(-rx*.8,-ry,rx*1.6,ry);}
    g.restore();return c.toDataURL('image/png');
  }
  function validateSheet({start,end,cues,palette},existing=null){
    const [a,b]=range(start,end);
    if(!Array.isArray(cues)||!cues.length||cues.length>b-a)fail('Add at least one drawing cue, no more than one per frame.');
    const rows=cues.map(c=>{
      if(!Number.isInteger(c.frame)||c.frame<a||c.frame>=b||!names.has(c.pose))fail('Every cue needs a valid frame in the phrase and mouth shape.');
      if(c.asset && !assetOK(c.asset))fail('A custom drawing is missing from Media.');
      return {frame:c.frame,pose:c.pose,...(c.asset?{asset:c.asset}:{})};
    }).sort((x,y)=>x.frame-y.frame);
    if(rows[0].frame!==a||rows.some((c,i)=>i&&c.frame===rows[i-1].frame))fail('The first cue must begin at the start; cue frames must be unique.');
    const map={};
    for(const [p] of POSES){const id=palette?.[p];if(id){if(!assetOK(id))fail('Choose a picture for '+names.get(p));map[p]=id;}}
    if(existing && (existing.type!=='image'||!existing.performanceSheet||existing.parent!=null||groupOf(existing)||existing.locked))fail('Select an ungrouped performance-sheet mouth layer to revise.');
    return {a,b,rows,map};
  }
  function apply(a){
    const existing=a.layer==null?null:layerBy(a.layer);
    if(a.layer!=null&&!existing)fail('Mouth layer not found.');
    const {a:begin,b:end,rows,map}=validateSheet(a,existing);
    const pos=a.position;
    if(pos!=null&&(!Array.isArray(pos)||pos.length!==2||pos.some(x=>typeof x!=='number'||!Number.isFinite(x))))fail('Position must be [x, y] in canvas pixels.');
    const w=a.width??Math.round(S.w*.16), h=a.height??w*180/320;
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w>S.w*4||h>S.h*4)fail('Choose a positive mouth size.');
    S.assets ||= {};
    for(const [p] of POSES)if(!map[p]){
      const id=newId('mouth'); S.assets[id]={name:'Mouth · '+names.get(p),src:sprite(p),w:320,h:180};map[p]=id;
    }
    const L=existing||makeLayer('image',{asset:map[rows[0].pose],x:pos?.[0]??S.w/2,y:pos?.[1]??S.h*.57,w,h,radius:0,strokeWidth:0},'Mouth performance');
    // Cels owns p.asset on seek. Reset its remembered asset before changing the list.
    Cels.reset(L);
    L.in=begin/FPS;L.out=end/FPS;
    L.cels=rows.map(r=>({t:r.frame/FPS,asset:r.asset||map[r.pose]}));
    L.p.asset=L.cels[0].asset; L.performanceSheet={palette:map,rows,text:typeof a.text==='string'?a.text.slice(0,10000):(existing?.performanceSheet.text||''),clip:typeof a.clip==='string'?a.clip:(existing?.performanceSheet.clip||''),hold:[1,2,3].includes(a.hold)?a.hold:(existing?.performanceSheet.hold||2)};
    setSelection([L.id]);time=L.in;refresh();status('Mouth performance · '+rows.length+' editable drawing cues');
    return {ok:true,layer:L.id,cues:rows,palette:map};
  }
  function current(L){
    if(!L?.performanceSheet)return null;
    const palette=L.performanceSheet.palette, priorRows=new Map((L.performanceSheet.rows||[]).map(r=>[r.frame,r]));
    return {start:lin(L),end:lout(L),palette,text:L.performanceSheet.text||'',clip:L.performanceSheet.clip||'',hold:L.performanceSheet.hold||2,cues:L.cels.map(c=>{const prior=priorRows.get(frameOf(c.t)); const pose=prior?.pose||POSES.find(([p])=>palette[p]===c.asset)?.[0]||'rest';return {frame:frameOf(c.t),pose,...(palette[pose]!==c.asset?{asset:c.asset}:{})};})};
  }
  // Camera cuts are absolute timeline time, not a world's retimed animation clock.
  function cameraCut({layer,cameras,every=4,start,end}){
    const L=layerBy(layer);if(L?.type!=='world'||L.locked)fail('Choose an unlocked world layer containing at least two camera props.');
    if(!Array.isArray(cameras)||cameras.length<2||new Set(cameras).size!==cameras.length||!cameras.every(id=>World.findPart(L.p.objects,id)?.P?.type==='camera'))fail('Choose at least two distinct cameras in the world.');
    const [a,b]=range(start??lin(L),end??lout(L));
    if(a<frameOf(lin(L))||b>frameOf(lout(L)))fail('The cut range must be inside the world layer.');
    const points=cutPoints(a,b,every);
    const cuts=points.map((f,i)=>({t:f/FPS,cam:cameras[i%cameras.length]}));
    const prior=L.p.shots||[], after=World.shotAt(L.p,b/FPS);
    L.p.shots=[...prior.filter(s=>frameOf(s.t)<a||frameOf(s.t)>=b),...cuts];
    if(!L.p.shots.some(s=>frameOf(s.t)===b)&&b<frameOf(lout(L)))L.p.shots.push({t:b/FPS,cam:after??null});
    L.p.shots.sort((x,y)=>x.t-y.t);refresh();status(cuts.length+' editable camera shots on the beat');
    return {ok:true,cuts};
  }
  function cutPoints(a,b,every) {
    if(!Number.isInteger(every)||every<1||every>32)fail('Cut every 1–32 beats.');
    const beats=[...new Set(beatTimes().filter(Number.isFinite).map(frameOf))].filter(f=>f>a&&f<b).sort((a,b)=>a-b);
    const points=[a,...beats.filter((_,i)=>(i+1)%every===0)];
    if(points.length<2)fail('Not enough beat markers for that cut interval. Find beats or add timeline markers first.');
    if(points.length>2000)fail('Choose a shorter montage range or a larger beat interval.');
    return points;
  }
  function pictureCut({assets,every=4,start,end,fit='fill'}) {
    if(!Array.isArray(assets)||assets.length<2||assets.length>200||!assets.every(assetOKForMontage))fail('Choose at least two imported pictures (up to 200).');
    if(!['fill','fit'].includes(fit))fail('Fit must be fill or fit.');
    const [a,b]=range(start,end), points=cutPoints(a,b,every);
    // All validation before modifying project. Each image remains an ordinary timeline layer.
    const shots=points.map((f,i)=>{
      const id=assets[i%assets.length], A=S.assets[id], sx=S.w/A.w, sy=S.h/A.h, scale=fit==='fill'?Math.max(sx,sy):Math.min(sx,sy);
      return {id,name:'Beat shot '+(i+1)+' · '+(A.name||'Picture'),w:A.w*scale,h:A.h*scale,start:f/FPS,end:(points[i+1]??b)/FPS};
    });
    const layers=shots.map(p=>{const L=makeLayer('image',{asset:p.id,w:p.w,h:p.h,x:S.w/2,y:S.h/2,radius:0,strokeWidth:0},p.name);L.in=p.start;L.out=p.end;return L.id;});
    setSelection([layers[0]]);time=a/FPS;refresh();status(layers.length+' picture shots on the beat');
    return {ok:true,layers,shots};
  }
  const assetOKForMontage = id => assetOK(id)&&Number.isFinite(S.assets[id].w)&&S.assets[id].w>0&&Number.isFinite(S.assets[id].h)&&S.assets[id].h>0;
  function pictureMenu(){
    if(S.mode)return status('Switch to Video mode for a beat montage.');
    const art=Object.entries(S.assets||{}).filter(([id])=>assetOKForMontage(id));
    if(art.length<2)return status('Import at least two storyboard or animation pictures first.');
    const owner=S,d=document.createElement('dialog');d.className='ps-dialog ps-camera';
    d.innerHTML=`<header><div><h2>Picture montage on the beat</h2><p>Choose and order artwork. New editable shots go above existing layers.</p></div><button class="tb" data-close>Close</button></header><section><p>Tick the pictures to include. Rearrange them using ↑ and ↓.</p><div class="ps-pics" data-list></div><div class="ps-row"><label>Start (s)<input type="number" data-start step=".0333333" value="${frame(time)}"></label><label>End (s)<input type="number" data-end step=".0333333" value="${S.dur}"></label><label>Every<select data-every>${[1,2,4,8,16].map(n=>`<option value="${n}" ${n===4?'selected':''}>${n} beats</option>`).join('')}</select></label></div><label>Pictures<select data-fit><option value="fill">Fill canvas (crop)</option><option value="fit">Fit inside canvas</option></select></label></section><footer><span role="alert" data-error></span><button class="tb" data-apply>Build montage</button></footer>`;
    const list=d.querySelector('[data-list]');
    for(const [id,A] of art){const r=document.createElement('div');r.className='ps-cam';r._id=id;r.innerHTML=`<label><input type="checkbox"> <img alt=""> <span>${esc(A.name||id)}</span></label><button class="tb small" aria-label="Move picture earlier">↑</button><button class="tb small" aria-label="Move picture later">↓</button>`;r.querySelector('img').src=A.src||imageFor(id)?.toDataURL?.()||'';const [up,down]=r.querySelectorAll('button');up.onclick=()=>r.previousElementSibling&&list.insertBefore(r,r.previousElementSibling);down.onclick=()=>r.nextElementSibling&&list.insertBefore(r.nextElementSibling,r);list.append(r);}
    d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();
    d.querySelector('[data-apply]').onclick=()=>{try{if(S!==owner)fail('The project changed.');pictureCut({assets:[...list.children].filter(r=>r.querySelector('input').checked).map(r=>r._id),start:+d.querySelector('[data-start]').value,end:+d.querySelector('[data-end]').value,every:+d.querySelector('[data-every]').value,fit:d.querySelector('[data-fit]').value});d.close();}catch(e){d.querySelector('[data-error]').textContent=e.message;}};
    document.body.append(d);d.showModal();
  }
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function open(){
    if(S.mode) return status('Switch to Video mode for the performance sheet.');
    if(document.querySelector('.ps-dialog'))return;
    const owner=S, selected=cur(), existing=current(selected), clip=beatClip();
    const d=document.createElement('dialog');d.className='ps-dialog';
    const assets=Object.entries(S.assets||{}).filter(([id])=>assetOK(id));
    const audio=allClips().filter(([,c])=>SND[c.sound]);
    d.innerHTML=`<header><div><h2>Performance sheet</h2><p>Animate a 2D mouth on your art, with editable drawings timed to words.</p></div><button class="tb" data-close>Close</button></header>
      <div class="ps-content"><section><label>Words <textarea data-text rows="3" placeholder="Type this phrase…"></textarea></label>
      <label>Vocal recording <select data-audio><option value="">No recording · timed text only</option>${audio.map(([T,c])=>`<option value="${esc(c.id)}">${esc(S.sounds?.[c.sound]?.name||T.name)}</option>`).join('')}</select></label>
      <div class="ps-row"><label>Start (s)<input data-start type="number" min="0" step="0.0333333333"></label><label>End (s)<input data-end type="number" min="0" step="0.0333333333"></label><label>Hold<select data-hold><option value="1">On ones</option><option value="2" selected>On twos</option><option value="3">On threes</option></select></label></div>
      <p class="ps-help">Use an isolated vocal stem. The timing is approximate, especially for singing. Correct cue frames by ear before export.</p>
      <button class="tb" data-draft>Generate drawing cues</button>
      <h3>Mouth art</h3><p class="ps-help">Import transparent pictures with the same canvas and alignment. Leave a slot blank to use the starter mouth.</p><div class="ps-palette">${POSES.map(([p,n])=>`<label><img alt="" data-preview="${p}"><span>${n}</span><select data-pose="${p}"><option value="">Starter</option>${assets.map(([id,A])=>`<option value="${esc(id)}">${esc(A.name||id)}</option>`).join('')}</select></label>`).join('')}</div></section>
      <section><h3>Exposure sheet</h3><p class="ps-help">Frame numbers use the timeline’s ${projectFPS()} fps. A drawing holds until the next cue.</p><div class="ps-cues" aria-label="Editable mouth cues"></div><button class="tb small" data-add>Add cue</button></section></div>
      <footer><span role="alert" data-error></span><button class="tb" data-apply>${existing?'Update mouth layer':'Add editable mouth layer'}</button></footer>`;
    const q=s=>d.querySelector(s), start=q('[data-start]'), end=q('[data-end]'), audioSel=q('[data-audio]'), cues=q('.ps-cues');
    start.value=existing?.start??frame(clip?.start??Math.min(time,Math.max(0,S.dur-1/FPS)));end.value=existing?.end??Math.min(S.dur,clip?clip.start+clip.len:+start.value+3);
    if(existing){audioSel.value=existing.clip;q('[data-text]').value=existing.text;q('[data-hold]').value=existing.hold;}else if(clip)audioSel.value=clip.id;
    for(const [p] of POSES)q('[data-pose="'+p+'"]').value=existing?.palette[p]||'';
    const updateArt=()=>{for(const [p] of POSES){const id=q('[data-pose="'+p+'"]').value, img=q('[data-preview="'+p+'"]');img.src=id?(S.assets[id].src||imageFor(id)?.toDataURL?.()||sprite(p)):sprite(p);}};updateArt();
    const row=c=>{const e=document.createElement('div');e.className='ps-cue';e.innerHTML=`<label>Frame<input type="number" step="1" value="${c.frame}"></label><label>Drawing<select>${POSES.map(([p,n])=>`<option value="${p}">${n}</option>`).join('')}</select></label><button class="tb small" aria-label="Remove cue">×</button>`;e.querySelector('select').value=c.pose; e._asset=c.asset; if(c.asset){e.querySelector('label:nth-child(2)').firstChild.textContent='Custom drawing'; e.querySelector('select').onchange=()=>{e._asset=null;e.querySelector('label:nth-child(2)').firstChild.textContent='Drawing';};} e.querySelector('button').onclick=()=>e.remove();cues.append(e);};
    const display=rows=>{cues.replaceChildren();rows.forEach(row);};
    const read=()=>({start:+start.value,end:+end.value,text:q('[data-text]').value,clip:audioSel.value,hold:+q('[data-hold]').value,cues:[...cues.children].map(e=>({frame:e.querySelector('input').valueAsNumber,pose:e.querySelector('select').value,asset:e._asset})),palette:Object.fromEntries(POSES.map(([p])=>[p,q('[data-pose="'+p+'"]').value]))});
    display(existing?.cues||[{frame:frameOf(+start.value),pose:'rest'}]);
    audioSel.onchange=()=>{const c=audio.find(([,c])=>c.id===audioSel.value)?.[1];if(c){start.value=frame(c.start);end.value=frame(Math.min(S.dur,c.start+c.len));}};
    d.addEventListener('change',e=>{if(e.target.matches('[data-pose]'))updateArt();});
    const error=e=>{q('[data-error]').textContent=e.message||String(e);};
    q('[data-draft]').onclick=async()=>{const btn=q('[data-draft]');btn.disabled=true;q('[data-error]').textContent='';try{
      const r=read(),[a,b]=range(r.start,r.end), c=audio.find(([,c])=>c.id===audioSel.value)?.[1];
      const rms=c?await vocalRms(c,a/FPS,b/FPS):null;
      if(S!==owner||!d.isConnected)fail('The project changed; reopen the performance sheet.');
      display(draft({text:q('[data-text]').value,start:a/FPS,end:b/FPS,hold:+q('[data-hold]').value,rms}).cues);
    }catch(e){error(e);}finally{btn.disabled=false;}};
    q('[data-add]').onclick=()=>{const last=cues.lastElementChild?.querySelector('input').valueAsNumber;row({frame:Number.isFinite(last)?last+1:frameOf(+start.value),pose:'rest'});};
    q('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();
    q('[data-apply]').onclick=()=>{try{if(S!==owner||existing&&layerBy(selected.id)!==selected)fail('The project changed; reopen the sheet.');apply({...read(),layer:existing?selected.id:null});d.close();}catch(e){error(e);}};
    document.body.append(d);d.showModal();
  }
  function cameraMenu(){
    const L=cur();if(L?.type!=='world')return status('Select a 3D world with at least two cameras.');
    const cams=[];const scan=objects=>{for(const p of objects||[]){if(p.type==='camera')cams.push(p);if(p.children)scan(p.children);}};scan(L.p.objects);
    if(cams.length<2)return status('Add at least two cameras to the world first.');
    const d=document.createElement('dialog');d.className='ps-dialog ps-camera';
    d.innerHTML=`<header><div><h2>Cut cameras to the beat</h2><p>Choose the cameras and their order. Existing cuts outside this world range stay unchanged.</p></div><button class="tb" data-close>Close</button></header><section><label>Camera order (top to bottom; uncheck to omit)</label><div data-cams></div><label>Cut every <select data-every>${[1,2,4,8,16].map(n=>`<option value="${n}" ${n===4?'selected':''}>${n} beat${n===1?'':'s'}</option>`).join('')}</select></label></section><footer><span role="alert" data-error></span><button class="tb" data-apply>Make camera cuts</button></footer>`;
    const list=d.querySelector('[data-cams]');for(const c of cams){const r=document.createElement('div');r.className='ps-cam';r.innerHTML=`<label><input type="checkbox" checked> ${esc(c.name||c.id)}</label><button class="tb small" aria-label="Move camera earlier">↑</button><button class="tb small" aria-label="Move camera later">↓</button>`;r._id=c.id;const [up,down]=r.querySelectorAll('button');up.onclick=()=>r.previousElementSibling&&list.insertBefore(r,r.previousElementSibling);down.onclick=()=>r.nextElementSibling&&list.insertBefore(r.nextElementSibling,r);list.append(r);}
    const owner=S;d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();d.querySelector('[data-apply]').onclick=()=>{try{if(S!==owner||layerBy(L.id)!==L)fail('The project changed.');cameraCut({layer:L.id,cameras:[...list.children].filter(r=>r.querySelector('input').checked).map(r=>r._id),every:+d.querySelector('[data-every]').value});d.close();}catch(e){d.querySelector('[data-error]').textContent=e.message;}};
    document.body.append(d);d.showModal();
  }
  function demo(){
    // A deliberately simple original character for the tutorial: the mouth is a
    // separate layer, so replacement drawings never repaint the eyes or head.
    const w=S.w,h=S.h;makeLayer('rect',{x:w*.5,y:h*.48,w:w*.43,h:h*.67,fill:'#e7b26d',radius:Math.min(w,h)*.12,stroke:'#211c2c',strokeWidth:5},'Demo robot head');
    for(const x of [.42,.58])makeLayer('ellipse',{x:w*x,y:h*.38,w:w*.055,h:h*.1,fill:'#312936',strokeWidth:0},'Eye');
    const end=Math.min(S.dur,3), p=draft({text:'Make a little magic',start:0,end,hold:2});
    return apply({start:0,end:p.end/FPS,cues:p.cues,width:w*.29,height:h*.26,position:[w*.5,h*.56]});
  }
  document.getElementById('psOpen')?.addEventListener('click',open);
  COMMANDS.push({group:'Animate',label:'Performance sheet: 2D lip sync…',keys:[],run:open},{group:'Timeline',label:'Cut cameras to the beat…',keys:[],run:cameraMenu},{group:'Timeline',label:'Picture montage on the beat…',keys:[],run:pictureMenu});
  Object.assign(LIVE.ops,{performance_sheet:apply,performance_draft:async a=>{
    const [start,end]=range(a.start,a.end), clip=a.clip==null?null:allClips().find(([,c])=>c.id===a.clip)?.[1], owner=S;
    if(a.clip!=null&&!clip)fail('Vocal clip not found.');
    const rms=clip?await vocalRms(clip,start/FPS,end/FPS):null;
    if(S!==owner)fail('The project changed.');
    return draft({...a,start:start/FPS,end:end/FPS,rms});
  },beat_camera_cuts:cameraCut,beat_picture_cuts:pictureCut});
  return {open,cameraMenu,pictureMenu,draft,apply,current,cameraCut,pictureCut,demo,POSES};
})();
