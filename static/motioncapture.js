// Local body landmark retargeting. Only rotations are baked: the character's mesh,
// skin weights, rest transforms, scale and editable bone names never change.
const MotionCapture = (() => {
  const T = window.RiptideThree, LIMIT = 512, SECONDS = 30;
  const pairs = [
    ['spine','neck','root','centerShoulder'], ['neck','head','centerShoulder','centerHead'],
    ...['l','r'].flatMap(s => {
      const side = s === 'l' ? 'left' : 'right';
      return [['arm'+s,'fore'+s,side+'Shoulder',side+'Elbow'],['fore'+s,'hand'+s,side+'Elbow',side+'Wrist'],
        ['upLeg'+s,'leg'+s,side+'Hip',side+'Knee'],['leg'+s,'foot'+s,side+'Knee',side+'Ankle']];
    }),
  ];
  function parse(data) {
    if (!data || data.version !== 1 || data.space !== 'x-right-y-up-z-toward-camera' || !Array.isArray(data.frames) ||
      data.frames.length < 2 || data.frames.length > LIMIT) throw Error('Choose a version 1 body capture with 2–512 frames.');
    let prev = -Infinity;
    return data.frames.map(f => {
      if (!f || !Number.isFinite(f.t) || f.t < 0 || f.t > SECONDS || f.t - prev < .001 || !f.points || typeof f.points !== 'object')
        throw Error('Capture times must increase strictly and fit within 30 seconds.');
      prev = f.t; const points = {};
      for (const name of new Set(pairs.flatMap(p => p.slice(2)))) {
        const p = f.points[name]; if (p == null) continue;
        if (!Array.isArray(p) || ![3,4].includes(p.length) || !p.every(Number.isFinite) ||
          p.slice(0,3).some(v => Math.abs(v)>100) || (p.length===4 && (p[3]<0 || p[3]>1))) throw Error('Invalid landmark coordinates.');
        if (p.length===3 || p[3]>=.5) points[name] = new T.Vector3(...p.slice(0,3));
      }
      return {t:f.t,points};
    });
  }
  const pos = bone => bone.getWorldPosition(new T.Vector3());
  function plan(node,data,start=0,base={}) {
    if (!node || !Number.isFinite(start) || start<0) throw Error('Select a rigged character first.');
    const frames = parse(data), {bones,found}=Pose.rolesOf(node);
    const desc=(parent,child)=>{for(let x=child?.parent;x;x=x.parent)if(x===parent)return true;return false;};
    const links = pairs.filter(([a,b]) => found[a] && found[b] && desc(found[a],found[b]));
    if (links.length<2) throw Error('This character needs recognizable humanoid bone chains.');
    if (new Set(bones.map(b=>b.name)).size!==bones.length || bones.some(b=>!b.userData.rest))
      throw Error('Rig has duplicate bone names or its rest pose is unavailable.');
    const saved = bones.map(b => b.quaternion.clone()), old=new Map(), keys=[], previews=[], missing=new Set();
    let accepted=0, dropped=0;
    const q = new T.Quaternion(); node.getWorldQuaternion(q);
    try {
      for (const [index,frame] of frames.entries()) {
        // Missing/low-confidence limbs hold their last good target. Completely empty
        // frames freeze the previous key rather than inventing an observed movement.
        let good=0;
        for (const [r,,a,b] of links) {
          const A=frame.points[a], B=frame.points[b], dir=A&&B&&B.clone().sub(A);
          if (dir && dir.lengthSq()>1e-10) { old.set(r,dir.normalize()); good++; } else missing.add(r);
        }
        if(!good){dropped++; if(!old.size)continue;} else accepted++;
        for (const b of bones) {
          b.quaternion.copy(b.userData.rest);
          const angles=base[b.name];if(Array.isArray(angles)&&angles.length===3) b.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(...angles.map(v=>v*Math.PI/180),'XYZ')));
        }
        node.updateMatrixWorld(true);
        const pose=JSON.parse(JSON.stringify(base));
        for (const [r,tip] of links) {
          const goal=old.get(r); if(!goal)continue;
          const b=found[r], now=pos(found[tip]).sub(pos(b));
          if(now.lengthSq()<1e-10)continue;
          const turn=new T.Quaternion().setFromUnitVectors(now.normalize(),goal.clone().applyQuaternion(q));
          const pw=b.parent.getWorldQuaternion(new T.Quaternion()), bw=b.getWorldQuaternion(new T.Quaternion());
          b.quaternion.copy(pw.invert().multiply(turn).multiply(bw)); b.updateMatrixWorld(true);
          const rel=b.userData.rest.clone().invert().multiply(b.quaternion), e=new T.Euler().setFromQuaternion(rel,'XYZ');
          pose[b.name]=[e.x,e.y,e.z].map(v=>Math.round(v*180/Math.PI*100)/100);
        }
        keys.push({t:Math.round((start+frame.t)*1000)/1000,pose});
        if ([0,Math.floor(frames.length/2),frames.length-1].includes(index)) previews.push(links.map(([a,b])=>[node.worldToLocal(pos(found[a])).toArray(),node.worldToLocal(pos(found[b])).toArray()]));
      }
    } finally {bones.forEach((b,i)=>b.quaternion.copy(saved[i]));node.updateMatrixWorld(true);}
    if(accepted<2 || keys.length<2)throw Error('Not enough usable body frames. Keep the person fully visible.');
    return {keys,previews,links:links.length,accepted,dropped,missing:[...missing],duration:frames.at(-1).t};
  }
  function example() {
    return {version:1,space:'x-right-y-up-z-toward-camera',frames:Array.from({length:25},(_,i)=>{
      const t=i/12, u=Math.sin(i/24*Math.PI);
      return {t,points:{root:[0,0,0],centerShoulder:[0,.6,0],centerHead:[0,.85,0],
        leftShoulder:[.22,.6,0],leftElbow:[.34,.29,0],leftWrist:[.4,.04,.02],
        rightShoulder:[-.22,.6,0],rightElbow:[-.34-.24*u,.29+.4*u,0],rightWrist:[-.4-.18*u,.04+.96*u,.12*u],
        leftHip:[.1,0,0],leftKnee:[.1,-.43,0],leftAnkle:[.1,-.86,0],
        rightHip:[-.1,0,0],rightKnee:[-.1,-.43,0],rightAnkle:[-.1,-.86,0]}};
    })};
  }
  let pending=null;
  const selected=()=>SceneEd.selected, node=P=>SceneEd.api.findNode(P.id);
  const scoped=P=>pending?.part===P && pending.layer===SceneEd.layer;
  function review(P,data) {
    if(P.clip)throw Error('Clear the character’s existing model animation clip first.');
    const start=SceneEd.time, result=plan(node(P),data,start,Pose.poseAt(P,start));
    const layer=SceneEd.layer, end=World.worldTime(layer,Math.min(S.dur,layer.out??S.dur));
    if(result.keys.at(-1).t>end+.001)throw Error('Extend the scene duration or move the playhead earlier.');
    pending={part:P,layer,result,start,original:JSON.stringify([P.pose,P.poseKeys,P.clip])};
    SceneEd.refreshUI(); return result;
  }
  async function apply(P) {
    if(!scoped(P))return;
    const item=pending;
    if(item.original!==JSON.stringify([P.pose,P.poseKeys,P.clip]))throw Error('The pose changed. Review the capture again.');
    if((P.poseKeys||[]).length && !await UI.dialog({title:'Replace all pose keys?',body:'This replaces the selected character’s existing pose animation. Undo restores it.',ok:'Replace pose keys'}))return;
    if(!scoped(P)||pending!==item||selected()!==P||item.original!==JSON.stringify([P.pose,P.poseKeys,P.clip]))throw Error('Selection or animation changed. Review again.');
    P.poseKeys=item.result.keys; delete P.pose; pending=null; SceneEd.record(); status('Body motion applied. Undo restores the previous pose.');
  }
  function preview(plan) {
    const points=plan.previews.flat(2), xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const lo=Math.min(...ys),hi=Math.max(...ys),center=(Math.min(...xs)+Math.max(...xs))/2;
    const scale=72/Math.max(hi-lo,Math.max(...xs)-Math.min(...xs),1e-6);
    const v=(p,i)=>[(i+.5)*100+(p[0]-center)*scale,84-(p[1]-lo)*scale];
    return '<svg role="img" aria-label="Retargeted skeleton preview, front view: start, middle and end" viewBox="0 0 300 100" style="width:100%;max-height:100px">'+
      plan.previews.map((segs,i)=>segs.map(([a,b])=>{const A=v(a,i),B=v(b,i);return '<line x1="'+A[0]+'" y1="'+A[1]+'" x2="'+B[0]+'" y2="'+B[1]+'" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';}).join('')).join('')+'</svg>';
  }
  // The synthetic take exercises the same retargeting code without recording a person.
  SceneEd.extras.push({
    inspector(P) {
      if(!['model','mesh','person','toon','blocky'].includes(P.type))return '';
      const n=node(P);if(!n || Object.keys(Pose.rolesOf(n).found).length<4)return '';
      const p=scoped(P)&&pending.result;
      return '<div class="hd">Motion capture</div><p class="note">Import local body landmarks from a phone clip. Approximate body joints only; not fingers, face or root travel.</p>'+
        '<div class="acts"><button class="tb small" data-capture="import">Choose capture…</button><button class="tb small" data-capture="example">Try sample</button></div>'+
        (p?preview(p)+'<p class="note">'+p.keys.length+' editable keys · '+p.accepted+' detected frames · '+p.dropped+' empty frames · '+p.links+' matched bone chains. Missing/low-confidence joints held: '+p.missing.length+'.</p><div class="acts"><button class="tb small" data-capture="apply">Apply motion</button><button class="tb small" data-capture="cancel">Cancel</button></div>':'');
    },
    click(btn) {
      const a=btn.dataset.capture,P=selected();if(!a||!P)return false;
      const report=e=>status(e.message);
      try {
        if(a==='cancel'){pending=null;SceneEd.refreshUI();}
        if(a==='example')review(P,example());
        if(a==='apply')apply(P).catch(report);
        if(a==='import'){
          const input=document.createElement('input');input.type='file';input.accept='.json,application/json';
          input.onchange=async()=>{try{const f=input.files[0];if(!f)return;if(f.size>2*1024*1024)throw Error('Capture file exceeds 2 MiB.');const data=JSON.parse(await f.text());if(selected()!==P)throw Error('Select the original character and choose the capture again.');review(P,data);}catch(e){report(e);}};
          input.click();
        }
      }catch(e){report(e);}
      return true;
    }
  });
  return {plan,parse,example,review};
})();
