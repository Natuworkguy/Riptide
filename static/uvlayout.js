// UV Layout: a deliberately bounded, deterministic planar-chart editor.
// A manual layout is stored on the cage as per-face-corner UVs, rather than
// on a temporary render mesh. Cut edges are explicit; projection adds cuts
// at dominant-axis changes to avoid pretending to be a conformal solver.
const UVLayout = (() => {
  const MAX_FACES = 5000, MAX_CORNERS = 50000;
  const round = x => Math.round(x * 1e7) / 1e7;
  const key = (a,b) => a < b ? `${a},${b}` : `${b},${a}`;
  const v = (m,i) => m.v.slice(i*3,i*3+3);
  const dot = (a,b) => a.reduce((s,x,i)=>s+x*b[i],0);
  const sub = (a,b) => a.map((x,i)=>x-b[i]);
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const AXES = [[[0,0,-1],[0,1,0]],[[0,0,1],[0,1,0]],[[1,0,0],[0,0,-1]],[[1,0,0],[0,0,1]],[[1,0,0],[0,1,0]],[[-1,0,0],[0,1,0]]];
  const report = msg => { if (typeof status === 'function') status(msg); };
  function validate(m) {
    if (!m || !Array.isArray(m.v) || m.v.length%3 || !m.v.every(Number.isFinite) || !Array.isArray(m.f) || !m.f.length || m.f.length>MAX_FACES || m.f.reduce((s,f)=>s+(Array.isArray(f)?f.length:MAX_CORNERS+1),0)>MAX_CORNERS) throw Error('UV Layout supports a compact mesh of up to 5,000 faces and 50,000 corners');
    if (m.f.some(f=>f.length<3 || f.length>256 || new Set(f).size!==f.length || f.some(i=>!Number.isInteger(i)||i<0||i>=m.v.length/3))) throw Error('Repair invalid or repeated face corners before UV editing');
    return m;
  }
  function normal(m,f) { const a=v(m,f[0]);let n=[0,0,0];for(let i=1;i<f.length-1;i++){const c=cross(sub(v(m,f[i]),a),sub(v(m,f[i+1]),a));n=n.map((x,k)=>x+c[k]);}return n; }
  const flatArea = uv => { let a=0;for(let i=0;i<uv.length;i+=2){const j=(i+2)%uv.length;a+=uv[i]*uv[j+1]-uv[j]*uv[i+1];}return a/2; };
  const side = n => {const a=n.map(Math.abs);const i=a.indexOf(Math.max(...a));return 2*i+(n[i]<0?1:0);};
  const uvValid = m => Array.isArray(m.uv) && m.uv.length===m.f.length && m.f.every((f,i)=>Array.isArray(m.uv[i]) && m.uv[i].length===f.length*2 && m.uv[i].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e4));
  const seamSet = m => {const E=Mesh.edges(m);return new Set(Array.isArray(m.uvSeams)?m.uvSeams.filter(k=>typeof k==='string'&&E.has(k)):[]);};
  function mark(m,ids,on=true) {
    validate(m);const E=Mesh.edges(m);if(!Array.isArray(ids)||!ids.length||ids.length>2000||ids.some(id=>!E.has(id)))throw Error('Pick 1–2,000 exact edge IDs from this mesh');
    const seams=seamSet(m);ids.forEach(id=>on?seams.add(id):seams.delete(id));return {...m,uvSeams:[...seams].sort()};
  }
  function components(m, join) {
    const E=Mesh.edges(m), adj=m.f.map(()=>[]);
    for(const [id,e] of E) if(e.faces.length===2&&join(id,e)){const [a,b]=e.faces;adj[a].push(b);adj[b].push(a);}
    const groups=Array(m.f.length).fill(-1);
    for(let i=0;i<groups.length;i++)if(groups[i]===-1){const q=[i];groups[i]=i;for(let j=0;j<q.length;j++)for(const n of adj[q[j]])if(groups[n]===-1){groups[n]=i;q.push(n);}}
    return groups;
  }
  function groupsOf(m) {
    if(!uvValid(m))throw Error('Unwrap this mesh first');
    if(Array.isArray(m.uvGroups)&&m.uvGroups.length===m.f.length&&m.uvGroups.every((x,i)=>Number.isInteger(x)&&x>=0&&x<=i&&m.uvGroups[x]===x))return m.uvGroups.slice();
    const point=(f,i)=>m.uv[f].slice(m.f[f].indexOf(i)*2,m.f[f].indexOf(i)*2+2);
    return components(m,(_,e)=>{const [a,b]=e.faces;return [e.a,e.b].every(i=>Math.hypot(...sub(point(a,i),point(b,i)))<1e-6);});
  }
  function bounds(m,group) {
    const b=[Infinity,Infinity,-Infinity,-Infinity];
    for(let i=0;i<group.length;i+=2){b[0]=Math.min(b[0],group[i]);b[1]=Math.min(b[1],group[i+1]);b[2]=Math.max(b[2],group[i]);b[3]=Math.max(b[3],group[i+1]);}return b;
  }
  function islands(m) {
    const groups=groupsOf(m), by=new Map();
    groups.forEach((id,fi)=>{if(!by.has(id))by.set(id,{id,faces:[],bounds:[Infinity,Infinity,-Infinity,-Infinity]});const it=by.get(id),b=bounds(m,m.uv[fi]);it.faces.push(fi);it.bounds=[Math.min(it.bounds[0],b[0]),Math.min(it.bounds[1],b[1]),Math.max(it.bounds[2],b[2]),Math.max(it.bounds[3],b[3])];});
    return {groups,items:[...by.values()]};
  }
  function pack(m,margin=.02) {
    validate(m);if(!Number.isFinite(margin)||margin<.001||margin>.08)throw Error('Margin must be from 0.001 to 0.08 of the UV square');
    const {groups,items}=islands(m), sizes=items.map(x=>({...x,w:Math.max(1e-7,x.bounds[2]-x.bounds[0]),h:Math.max(1e-7,x.bounds[3]-x.bounds[1])})).sort((a,b)=>b.h-a.h||b.w-a.w||a.id-b.id);
    const layout=k=>{let x=margin,y=margin,row=0;const at=new Map();for(const s of sizes){const w=s.w*k,h=s.h*k;if(x+w>1-margin+1e-10&&x>margin){x=margin;y+=row+margin;row=0;}if(x+w>1-margin+1e-10||y+h>1-margin+1e-10)return null;at.set(s.id,[x,y]);x+=w+margin;row=Math.max(row,h);}return at;};
    let lo=0,hi=(1-2*margin)/Math.max(...sizes.map(s=>Math.max(s.w,s.h)));if(!layout(0))throw Error('Too many islands for this padding; use a smaller margin');
    for(let i=0;i<45;i++){const mid=(lo+hi)/2;if(layout(mid))lo=mid;else hi=mid;}
    if(lo<=1e-12)throw Error('The islands cannot fit at this margin');const at=layout(lo), by=new Map(items.map(x=>[x.id,x.bounds]));
    const uv=m.uv.map((a,fi)=>a.map((x,i)=>round((x-by.get(groups[fi])[i%2])*lo+at.get(groups[fi])[i%2])));
    return {...m,uv,uvGroups:groups,uvManual:true};
  }
  function unwrap(m,margin=.02) {
    validate(m);const ns=m.f.map(f=>normal(m,f));if(ns.some(n=>Math.hypot(...n)<1e-10))throw Error('A face has no usable area; repair it before unwrapping');
    const dirs=ns.map(side), seams=seamSet(m), groups=components(m,(id,e)=>!seams.has(id)&&dirs[e.faces[0]]===dirs[e.faces[1]]);
    const uv=m.f.map((f,i)=>f.flatMap(j=>AXES[dirs[i]].map(a=>dot(v(m,j),a))));
    if(uv.some(a=>Math.abs(flatArea(a))<1e-10))throw Error('A projected face has no usable area; split or repair the face first');
    // Dominant-axis charts are fast and preserve planes. A folded/concave
    // chart can still overlap internally: report that conservatively below.
    return pack({...m,uv,uvGroups:groups,uvSeams:[...seams].sort(),uvManual:true},margin);
  }
  function transform(m,id,by=[0,0],scale=1,angle=0) {
    validate(m);if(!Number.isInteger(id)||!Array.isArray(by)||by.length!==2||by.some(x=>!Number.isFinite(x)||Math.abs(x)>4)||!Number.isFinite(scale)||scale<.01||scale>100||!Number.isFinite(angle)||Math.abs(angle)>3600)throw Error('Use an island ID, a finite U/V offset within ±4, scale 0.01–100 and a finite angle');
    const {groups,items}=islands(m), it=items.find(x=>x.id===id);if(!it)throw Error('Select an island from the current layout');
    const b=it.bounds,c=[(b[0]+b[2])/2,(b[1]+b[3])/2],r=angle*Math.PI/180,cs=Math.cos(r)*scale,sn=Math.sin(r)*scale,uv=m.uv.map((a,fi)=>{if(groups[fi]!==id)return a.slice();const n=[];for(let i=0;i<a.length;i+=2){const x=a[i]-c[0],y=a[i+1]-c[1];n.push(round(c[0]+x*cs-y*sn+by[0]),round(c[1]+x*sn+y*cs+by[1]));}return n;});
    const out={...m,uv,uvGroups:groups,uvManual:true};if(!uvValid(out))throw Error('These UVs would be too large or invalid');return out;
  }
  function feedback(m) {
    const {groups,items}=islands(m), outside=items.filter(x=>x.bounds[0]<-1e-6||x.bounds[1]<-1e-6||x.bounds[2]>1+1e-6||x.bounds[3]>1+1e-6).length;
    const hits=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>1e-6&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>1e-6;
    let overlapping=0;for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++)if(hits(items[i].bounds,items[j].bounds))overlapping++;
    let stretched=0,folded=0;const boxes=m.uv.map(a=>bounds(m,a));
    for(let fi=0;fi<m.f.length;fi++){const f=m.f[fi],uv=m.uv[fi],ratio=[];for(let j=0;j<f.length;j++){const k=(j+1)%f.length,a=Math.hypot(...sub(v(m,f[k]),v(m,f[j]))),b=Math.hypot(uv[2*k]-uv[2*j],uv[2*k+1]-uv[2*j+1]);if(a>1e-9)ratio.push(b/a);}if(!ratio.length||Math.min(...ratio)<1e-10||Math.max(...ratio)/Math.min(...ratio)>1.5||Math.abs(flatArea(uv))<1e-10)stretched++;for(let j=0;j<fi;j++)if(groups[j]===groups[fi]&&hits(boxes[fi],boxes[j]))folded++;}
    return {islands:items.length,outside,overlapping_bounds:overlapping,possible_internal_overlaps:folded,stretched_faces:stretched};
  }
  function revision(m){let h=2166136261;const s=JSON.stringify([m.v,m.f,m.uv,m.uvSeams,m.uvGroups,m.uvManual]);for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return(h>>>0).toString(16);}
  const protectedUV = m => !!(m?.uvManual||m?.uvSeams?.length);
  // Model/Scene inspector: one expandable panel, with click-to-select map,
  // numeric controls and honest diagnostics. No permanent material override.
  let opened=null, selected=null;
  const active = () => typeof SceneEd !== 'undefined' && SceneEd.selected;
  function part(which){if(typeof Mesh.topologyPart!=='function')throw Error('Open Model mode or Edit scene first');const P=Mesh.topologyPart(which);if(P.type!=='mesh'||!P.mesh)throw Error('Make this shape editable first');validate(P.mesh);return P;}
  const textured = P => !!P.tex;
  function modify(P,action,a={}){
    const m=P.mesh;if(action!=='clear'&&(Mesh.hasMods(P)||+P.subdiv>0))throw Error('Apply or turn off live modelling modifiers and subdivision before manual UV work');if(P.shapeEdit)throw Error('Finish editing the shape key first');if(Mesh.state.editing&&Mesh.state.editing!==P.id)throw Error('Finish editing the currently active mesh first');if(Mesh.state.sculpt)throw Error('Finish sculpting before editing UVs');
    if(['unwrap','pack','transform','clear'].includes(action)&&textured(P)&&a.confirm_texture!==true)throw Error('This shape wears a picture. Confirm that changing its UV layout will move the picture/paint.');
    let out;if(action==='mark'||action==='unmark')out=mark(m,a.edges,action==='mark');else if(action==='unwrap')out=unwrap(m,a.margin??.02);else if(action==='pack')out=pack(m,a.margin??.02);else if(action==='transform')out=transform(m,a.island,a.by??[0,0],a.scale??1,a.angle??0);else if(action==='clear'){out={...m};delete out.uv;delete out.uvGroups;delete out.uvSeams;delete out.uvManual;}else throw Error('Unknown UV action');
    P.mesh=out;Mesh.changed(P);SceneEd.refreshUI();return out;
  }
  function tool(a={}){
    const P=part(a.part),act=a.action||'inspect';if(act!=='inspect'){if(a.revision!==revision(P.mesh))throw Error('UV layout changed; inspect it again and use the returned revision');modify(P,act,a);}
    const m=P.mesh,have=uvValid(m),all=have?islands(m).items:[],offset=Math.max(0,Math.min(all.length,Math.floor(+a.offset||0))),limit=Math.max(1,Math.min(100,Math.floor(+a.limit||50))),seams=[...seamSet(m)];
    return {ok:true,part:P.id,revision:revision(m),manual:!!m.uvManual,has_uv:have,textured:textured(P),seam_count:seams.length,seams:seams.slice(0,2000),island_count:all.length,feedback:have?feedback(m):null,offset,next_offset:offset+limit<all.length?offset+limit:null,islands:all.slice(offset,offset+limit).map(x=>({id:x.id,face_count:x.faces.length,faces:x.faces.slice(0,100),bounds:x.bounds.map(round)}))};
  }
  const btn=(a,l,disabled=false)=>`<button class="tb small" data-uv="${a}"${disabled?' disabled':''}>${l}</button>`;
  function mapSvg(m,items,current){let paths='';for(const it of items){const picked=it.id===current;for(const fi of it.faces){const uv=m.uv[fi],p=[];for(let i=0;i<uv.length;i+=2)p.push(`${round(uv[i]*200)},${round((1-uv[i+1])*200)}`);paths+=`<polygon data-uv-island="${it.id}" points="${p.join(' ')}" fill="${picked?'#f6a34f':'#7897d1'}" fill-opacity="${picked?.5:.23}" stroke="${picked?'#ffd293':'#b7c8e5'}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;}}
    return `<svg class="uv-map" viewBox="-2 -2 204 204" aria-label="UV islands on a checker square" style="width:100%;height:auto;background:#1b2029;border-radius:6px;overflow:hidden"><defs><pattern id="uv-checker" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#353c49"/><path fill="#202631" d="M0 0h20v20H0zM20 20h20v20H20z"/></pattern></defs><rect width="200" height="200" fill="url(#uv-checker)" stroke="#77859c"/>${paths}</svg>`;}
  function inspector(P){if(P.type!=='mesh'||!P.mesh)return '';const on=opened===P.id;let h=`<div class="hd">UV Layout</div><div class="acts">${btn('toggle',on?'Hide UV layout':'Open UV layout')}</div>`;if(!on)return h;
    try{validate(P.mesh);const m=P.mesh,have=uvValid(m),seams=seamSet(m),editing=Mesh.state.editing===P.id&&Mesh.state.mode==='edge',canMark=editing&&Mesh.state.sel.size>0;h+=`<div class="uvlayout"><p class="note">${seams.size} marked seam${seams.size===1?'':'s'}. Mark edges in Edit mesh → Edges; red lines mark cuts for the next unwrap.</p><div class="acts">${btn('mark','Mark seam',!canMark)}${btn('unmark','Unmark seam',!canMark)}</div><div class="acts">${btn('unwrap',have?'Unwrap again':'Unwrap')}${btn('pack','Pack islands',!have)}</div>`;
      if(have){const {items}=islands(m);if(!items.some(x=>x.id===selected))selected=items[0]?.id??null;const d=feedback(m);h+=mapSvg(m,items,selected)+`<label class="f"><span>Island</span><select data-uv-select>${items.map((x,i)=>`<option value="${x.id}"${selected===x.id?' selected':''}>${i+1} · ${x.faces.length} face${x.faces.length===1?'':'s'}</option>`).join('')}</select></label><p class="note">Click an island or select it above. U moves right, V moves up; transformations are relative to its centre.</p><div class="v3"><label>U offset<input aria-label="U offset" data-uv-d="u" type="number" step=".01" value="0"></label><label>V offset<input aria-label="V offset" data-uv-d="v" type="number" step=".01" value="0"></label><label>Scale<input aria-label="Island scale" data-uv-d="scale" type="number" step=".1" min=".01" value="1"></label></div><label class="f"><span>Turn °</span><input aria-label="Island angle" data-uv-d="angle" type="number" step="15" value="0"></label><div class="acts">${btn('transform','Apply transform')}${btn('checker','Use checker picture')}</div><p class="note">${d.islands} islands · ${d.outside} outside square · ${d.overlapping_bounds} overlapping island bounds · ${d.stretched_faces} stretched/degenerate face estimates.${d.possible_internal_overlaps?` ${d.possible_internal_overlaps} possible internal face overlaps.`:''} Bounds and stretch are conservative checks, not a conformal solve.</p>`;}
      h+=`<p class="note">Planar charts add cuts at orientation changes. Apply topology-changing modifiers before manual UV work. Marked seams and manual coordinates are saved with the mesh.</p>${protectedUV(m)?`<div class="acts">${btn('clear','Clear seams & layout')}</div>`:''}</div>`;return h;
    }catch(e){return h+`<p class="note">${esc(e.message)}</p>`;}}
  async function handle(P,act){const rev=revision(P.mesh),a={};if(act==='mark'||act==='unmark')a.edges=[...Mesh.state.sel];if(act==='transform'){const root=document.querySelector('.sced .uvlayout'),num=k=>Number(root.querySelector(`[data-uv-d="${k}"]`).value);a.island=selected;a.by=[num('u'),num('v')];a.scale=num('scale');a.angle=num('angle');}
    if(act==='checker'||act==='clear'||(textured(P)&&['unwrap','pack','transform'].includes(act))){const ok=await UI.dialog({title:act==='clear'?'Clear UV layout?':act==='checker'?'Use a checker picture?':'Change the picture layout?',body:act==='clear'?'This removes marked seams and saved UVs so topology can change. Any picture on the shape will no longer use these coordinates. Undo can restore them.':act==='checker'?'Creates and assigns a real checker picture to this shape. Any current picture remains in project assets. Undo restores the previous assignment.':'Changing UV coordinates moves the existing picture or paint. Undo can restore the layout.',ok:act==='clear'?'Clear':act==='checker'?'Use checker':'Change layout'});if(!ok)return;if(active()!==P||revision(P.mesh)!==rev)throw Error('Selection or layout changed; try again');a.confirm_texture=true;}
    if(act==='checker'){await checker(P,()=>active()===P&&revision(P.mesh)===rev);report('Checker picture assigned (Undo restores the previous picture)');return;}
    modify(P,act,a);report(act==='mark'?'Marked UV seam(s)':act==='unmark'?'Removed UV seam mark(s)':act==='unwrap'?'Unwrapped into planar charts':act==='pack'?'Packed UV islands with padding':act==='clear'?'Cleared UV seams and layout':'Applied island transform');}
  async function checker(P,still=()=>true,save=true){
    if(!uvValid(P.mesh))throw Error('Unwrap first');
    const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d');
    for(let y=0;y<8;y++)for(let x=0;x<8;x++){g.fillStyle=(x+y)%2?'#e2e5e7':'#33425b';g.fillRect(x*64,y*64,64,64);g.font='11px sans-serif';g.fillStyle=(x+y)%2?'#33425b':'#e2e5e7';g.fillText(`${x+1},${8-y}`,x*64+5,y*64+15);}
    const src=c.toDataURL('image/png'),id='uv-'+crypto.randomUUID(),im=new Image();im.src=src;im._src=src;await im.decode();
    if(!still())throw Error('Selection or layout changed; try again');S.assets[id]={name:'UV checker.png',src,w:512,h:512};IMG[id]=im;P.tex=id;
    if(save){Mesh.changed(P);SceneEd.refreshUI();}return id;
  }
  if(typeof SceneEd!=='undefined'){
    SceneEd.extras.push({inspector,click(b){const act=b.dataset.uv,P=active();if(!act||!P)return false;if(act==='toggle'){opened=opened===P.id?null:P.id;selected=null;SceneEd.refreshUI();return true;}handle(P,act).catch(e=>report(e.message));return true;},input(i){if(i.dataset.uvSelect===undefined)return false;selected=+i.value;SceneEd.refreshUI();return false;}});
    if(typeof document!=='undefined')document.addEventListener('click',e=>{const p=e.target.closest?.('[data-uv-island]');if(!p||!p.closest('.sced .uv-map'))return;selected=+p.dataset.uvIsland;SceneEd.refreshUI();});
  }
  if(typeof LIVE!=='undefined')LIVE.ops.uv_layout=tool;
  return {validate,uvValid,mark,unwrap,pack,transform,islands,feedback,revision,protectedUV,tool,modify,checker};
})();
