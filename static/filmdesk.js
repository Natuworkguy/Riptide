// ---------- film desk ----------
// A scene-first film, not a flattened video. Each shot is a normal world
// clip, camera, character direction plan and set of editable text/audio clips.
// The film's stable cast and prop identifiers outlive local scene part IDs.
const FilmDesk = (() => {
  const round = n => Math.round(n * 1000) / 1000;
  const clone = x => structuredClone(x);
  const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
  const bodyChoices = Actors.BODY_CHOICES;
  const toonChoices = Toon.builds;
  const animeActs = Toon.acts.filter(([id])=>!['walk','run','sneak'].includes(id));
  const animeMoods = [['','By action'],...Toon.moods];
  const exposures = [[1,'On ones · 24 poses/s'],[2,'On twos · 12 poses/s'],[3,'On threes · 8 poses/s']];
  const animeAction = x => animeActs.some(([id]) => id === x);
  // Hold only the character's articulated pose (including pose keys), not the
  // shot clock, camera, lights, any composited effect, or the character root.
  // The phase is relative to the shot and the same on scrub or frame export.
  function exposureTime(P,t) {
    const n = +P.animeExposure;
    return [1,2,3].includes(n) ? Math.floor(t*24/n + 1e-7)*n/24 : t;
  }
  const drawToon = World.custom.toon;
  World.custom.toon = (P,t=0) => drawToon(P,exposureTime(P,t));
  SceneEd.extras.push({
    inspector(P) {
      if (P.type!=='toon') return '';
      return '<div class="hd">Pose exposure</div><label class="f wide"><span>Exposure</span><select data-k="animeExposure">'+
        [['','Smooth'],...exposures.map(([k,v])=>[String(k),v])].map(([k,v])=>'<option value="'+k+'"'+(String(P.animeExposure??'')===k?' selected':'')+'>'+v+'</option>').join('')+
        '</select></label><p class="note">Hold only the character poses on a 24 fps drawing clock. The camera and world stay smooth.</p>';
    },
  });


  // Original editable benchmark location: a sheltered station platform.
  // Restrained palette, broad architectural shapes and a foreground/background
  // separation let an animator judge acting and silhouettes rather than visual noise.
  const block=(name,at,size,color)=>({type:'box',name,at,size,color,finish:'paint'});
  const station = {label:'Station platform at dusk',room:[-1,-.7,1,.7],
    p:{sky:'dusk',sunEl:12,sunAz:125,sunPower:95,clouds:12,wind:0,ground:'none',fog:5,haze:0,ink:58},
    objects:()=>[
      block('Platform floor',[0,-.09,-.8],[12,.18,9],'#6e777e'),
      block('Platform edge',[0,.01,-2.2],[12,.025,.15],'#d3ad73'),
      block('Window sill',[0,.42,-3],[12,.84,.28],'#334955'),
      block('Sill cap',[0,.86,-2.95],[12,.065,.45],'#73878e'),
      block('Roof beam',[0,2.84,-3],[12,.26,.45],'#435962'),
      ...[-4,-2,2,4].map((x,i)=>block('Mullion '+(i+1),[x,1.85,-3],[.15,2,.4],'#344850')),
      block('Roof soffit',[0,3.15,-.4],[12,.25,5.5],'#637078'),
      block('Bench seat',[-2.3,.47,-1.4],[1.65,.09,.48],'#957451'),
      ...[-2.95,-1.65].map(x=>block('Bench support',[x,.23,-1.4],[.11,.46,.35],'#303c47')),
      ...[-5,-3.1,2.2,4.5,6.2].map((x,i)=>block('Distant building '+(i+1),[x,.2+i*.04,-12-i%2*2],[1.6,3+i%3*.9,1],'#687d88')),
      {type:'light',name:'Warm key',light:'point',at:[-1.8,2.7,2.5],color:'#ffd1a0',power:65},
      {type:'light',name:'Cool separation',light:'point',at:[1.6,2.4,-2],color:'#8fbedc',power:45},
    ]};
  const sets = { studio: { label: 'Studio', room: [-2, -2, 2, 2], p: World.PRESETS.studio.p, objects: () => [] },
    park: Shorts.SETS.park, room: Shorts.SETS.room, lab: Shorts.SETS.lab, station };
  const sizes = ['wide', 'medium', 'close', 'side', 'back', 'low', 'high'];
  const acts = ['stand', 'wave', 'talk', 'point', 'nod', 'shrug', 'phone', 'walk', 'stroll', 'run'];
  const gait = x => !!Motion.SPEEDS[x];
  const fail = text => { throw new Error(text); };
  const bounded = (v, lo, hi, label) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) fail(label + ' must be between ' + lo + ' and ' + hi);
    return v;
  };
  const word = (v, max, label) => {
    if (typeof v !== 'string' || !v.trim() || v.length > max) fail(label + ' must be 1–' + max + ' characters');
    return v.trim();
  };
  const ident = (v, label) => {
    if (typeof v !== 'string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(v)) fail(label + ' must be a short ID (letters, digits, dash, underscore)');
    return v;
  };
  const colour = v => {
    if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) fail('Use a six-digit hex colour');
    return v;
  };
  function appearance(c, current = {}) {
    const result = { name: word(c.name ?? current.name, 80, 'Cast name'), body: c.body ?? current.body,
      height: bounded(c.height ?? current.height ?? 1.72, 1.2, 2.25, 'Height') };
    const kind = c.kind ?? current.kind ?? 'person';
    if (!['person','toon'].includes(kind)) fail('Unknown character type');
    if (current.kind && current.kind !== kind) fail('A linked cast cannot switch character types');
    if (!(kind === 'toon' ? toonChoices : bodyChoices).some(([id]) => id === result.body)) fail('Unknown body. Choose a body from the Cast list.');
    if (kind === 'toon') {
      result.kind = kind;
      result.hairStyle = c.hairStyle ?? current.hairStyle ?? 'swoop';
      if (!Toon.hairStyles.some(([id]) => id === result.hairStyle)) fail('Unknown hair style');
      for (const [k,v] of Object.entries({skin:'#dbb3a0',hair:'#222333',eyes:'#6b5144',top:'#374960',bottom:'#263247',shoes:'#27262c'})) result[k]=colour(c[k]??current[k]??v);
      result.style = c.style ?? current.style ?? 'anime';
      if (!['anime','round','mannequin'].includes(result.style)) fail('Unknown character style');
    }
    return result;
  }
  const point = (v, box, label) => {
    if (!Array.isArray(v) || v.length !== 2) fail(label + ' must be [x, z] in metres');
    return [bounded(v[0], box[0], box[2], label + ' X'), bounded(v[1], box[1], box[3], label + ' Z')];
  };
  const assetOf = id => {
    if (typeof id !== 'string' || S.assets?.[id]?.kind !== 'model') fail('Choose an imported 3D model from this project');
    return id;
  };
  const EXAMPLE = {
    title: 'Small discoveries', voice: 'none',
    cast: [{id: 'ana', name: 'Ana', body: 'woman', height: 1.7}],
    prop: {name:'Field notebook', color:'#d97757'},
    shots: [
      { title:'01 · Find the idea', set:'studio', actor:'ana', shot:'wide', action:'walk', say:'A good idea starts with a small question.', duration:5 },
      { title:'02 · Consider it', set:'studio', actor:'ana', shot:'medium', action:'point', say:'Turn it around. Look for another way.', duration:4 },
      { title:'03 · Share it', set:'studio', actor:'ana', shot:'close', action:'wave', say:'Then show someone what you found.', duration:4 }
    ],
  };
  function check(src) {
    const d = typeof src === 'string' ? JSON.parse(src) : clone(src);
    if (!d || typeof d !== 'object' || Array.isArray(d)) fail('A film needs a script object');
    d.title = word(d.title ?? 'Narrated film', 100, 'Film title');
    if (!Array.isArray(d.cast) || !d.cast.length || d.cast.length > 12) fail('Add between one and twelve cast members');
    const cast = new Map();
    for (const c of d.cast) {
      const id = ident(c?.id, 'Cast ID');
      if (cast.has(id)) fail('Duplicate cast ID: ' + id);
      cast.set(id, {id, ...appearance(c)});
    }
    if (!Array.isArray(d.shots) || !d.shots.length || d.shots.length > 40) fail('Add between one and forty shots');
    const prop = d.prop ? {name:word(d.prop.name,80,'Prop name'), color:colour(d.prop.color ?? '#d97757'),
      ...(d.prop.asset ? {asset:assetOf(d.prop.asset)} : {})} : null;
    const shots = d.shots.map((b, i) => {
      if (!b || typeof b !== 'object') fail('Shot ' + (i + 1) + ' needs a description');
      const set = b.set ?? 'studio', spec = sets[set];
      if (!spec) fail('Unknown set in shot ' + (i+1));
      const actor = b.actor ?? d.cast[0].id;
      if (!cast.has(actor)) fail('Unknown cast member in shot ' + (i+1));
      const anime = cast.get(actor).kind === 'toon';
      const shot = b.shot ?? 'medium', action = b.action ?? (anime ? 'idle' : 'stand');
      if (!sizes.includes(shot)) fail('Unknown camera size in shot ' + (i+1));
      if (!(anime ? animeAction(action) : acts.includes(action))) fail('Unknown action in shot ' + (i+1));
      const say = b.say ?? '';
      if (typeof say !== 'string' || say.length > 600) fail('Narration must be under 600 characters per shot');
      const box = spec.room, mid = [(box[0]+box[2])/2,(box[1]+box[3])/2];
      const at = point(b.at ?? (!anime && gait(action) ? [Math.max(box[0],mid[0]-.55),mid[1]] : mid), box, 'Starting place');
      const to = !anime && gait(action) ? point(b.to ?? [Math.min(box[2],mid[0]+.55),mid[1]], box, 'Destination') : null;
      if (!anime && gait(action) && Math.hypot(to[0]-at[0],to[1]-at[1]) < .05) fail('Walking needs a different destination');
      const duration = bounded(b.duration ?? 4, 1, 60, 'Shot duration');
      let timing = null;
      if (anime) {
        const exposure = b.timing?.exposure ?? 2;
        if (![1,2,3].includes(exposure)) fail('Choose ones, twos or threes');
        const cues = b.timing?.cues ?? [];
        if (!Array.isArray(cues) || cues.length > 64) fail('Up to 64 acting cues per shot');
        const maxFrame=Math.ceil(duration*24-1e-7);
        const seen=new Set();
        const checked=cues.map(c=>{
          if (!c || !Number.isInteger(c.frame) || c.frame<0 || c.frame>=maxFrame || c.frame % exposure !== 0 || seen.has(c.frame)) fail('Cue frames must be unique exposure starts, within the shot (0–'+(maxFrame-1)+')');
          seen.add(c.frame);
          if (!animeAction(c.action)) fail('Unknown acting cue');
          if (c.mood && !Toon.MOODS[c.mood]) fail('Unknown acting expression');
          return {frame:c.frame,action:c.action,mood:c.mood||''};
        }).sort((a,b)=>a.frame-b.frame);
        if (!seen.has(0)) checked.unshift({frame:0,action,mood:''});
        const camera=b.timing?.camera ?? 'locked';
        if (!['locked','push'].includes(camera)) fail('Unknown camera move');
        timing={exposure,cues:checked,camera};
      }
      let sound = null;
      if (b.sound != null && b.sound !== '') {
        if (typeof b.sound !== 'string' || !S.sounds?.[b.sound] || !SND[b.sound]) fail('That narration recording is not available in this project');
        const dur = bounded(S.sounds[b.sound].dur, .04, 120, 'Recording length');
        sound = {id:b.sound, dur, from:0, to:dur};
      }
      const mood = b.mood || '';
      if (mood && !(anime ? Toon.MOODS[mood] : People.MOODS[mood])) fail('Unknown expression: ' + mood);
      return {title:word(b.title ?? 'Shot ' + (i+1),100,'Shot title'), set, actor, shot, action, say:say.trim(), at,to,duration,sound,mood,...(timing?{timing}:{})};
    });
    const voice = d.voice == null || d.voice === false || d.voice === 'none' ? null : word(d.voice,100,'Voice');
    return {title:d.title,cast:[...cast.values()],shots,voice,prop};
  }
  function shotProps(shot, cast, identity, shotId, prop, propID) {
    const {name, body, height} = cast;
    const take = {type:'person', id:shotId+'-actor', name, body, height, move:'idle', at:[shot.at[0],0,shot.at[1]],
      turn:[0,0,0], filmCast:identity};
    // The rig is never re-generated, stretched or modified to make a pose.
    // Every scene uses the same validated body and height; only directions change.
    const action = {do:shot.action};
    if (gait(shot.action)) action.to = shot.to;
    else action.for = Math.max(.7, Math.min(4, shot.duration-.25));
    if (shot.mood) action.mood = shot.mood;
    if (cast.kind === 'toon') {
      const {exposure,cues}=shot.timing;
      const {kind,body,id,...look}=cast;
      Object.assign(take,look,{type:'toon',build:body,animeExposure:exposure,squash:0,
        acts:cues.map(c=>({t:c.frame/24,do:c.action,...(c.mood?{mood:c.mood}:{}),blend:.125}))});
      delete take.body;delete take.move;
    } else take.plan = {start:0, beats:[action]};
    const camSpec = Shorts.SHOTS[shot.shot], offset = [...camSpec.off];
    // Fit horizontal as well as vertical framing, including small canvases.
    const ratio = Math.max(.75, Math.min(1.8, S.w / S.h / (16/9)));
    offset[0] /= ratio; offset[2] /= ratio;
    if(cast.kind==='toon'&&shot.shot==='wide'){offset[0]*=.65;offset[2]*=.65;}
    const cam = {type:'camera', id:shotId+'-camera', name:shot.shot+' framing', lens:camSpec.lens, aim:camSpec.aim,
      at:[shot.at[0]+offset[0], offset[1],shot.at[1]+offset[2]], lookAt:take.id, follow:take.id, offset, lag:.15};
    if (cast.kind === 'toon') {
      // Keep outlines and faces crisp, without a camera's legacy depth blur.
      delete cam.follow;delete cam.offset;delete cam.lag;
      if (shot.timing.camera === 'push') {
        const end=cam.at.map((v,i)=>i===1?v:shot.at[i===0?0:1]+(v-shot.at[i===0?0:1])*.85);
        cam.keys={at:[{t:0,v:[...cam.at],ease:'sineInOut'},{t:shot.duration,v:end}]};
      }
    } else if (camSpec.dof) cam.dof = camSpec.dof;
    const objects = sets[shot.set].objects().filter(P => !['camera','person','toon','blocky'].includes(P.type));
    if (prop) {
      const at = [shot.at[0]-.65, .85, shot.at[1]+.15];
      const pedestal = {type:'box', name:'Prop stand', at:[at[0],.4,at[2]],size:[.46,.8,.46],color:'#343945',finish:'paint'};
      const P = prop.asset ? {type:'model', asset:prop.asset, at, size:[.32,.32,.32]} :
        {type:'box', at, size:[.28,.08,.38], round:.015, finish:'paint', color:prop.color};
      objects.push(pedestal, {...P,id:shotId+'-prop',name:prop.name,filmProp:propID});
    }
    objects.push(take,cam);
    World.ensureIds(objects);
    return {objects,take,cam};
  }
  function captions(shot, start, len, spoken, shotId) {
    if (!shot.say) return;
    // Small chunks keep the title-safe area legible. Existing caption groups
    // are intentionally not replaced (Captions.make clears old captions).
    const words = shot.say.split(/\s+/), chunks = [];
    for (let i=0;i<words.length;i+=7) chunks.push(words.slice(i,i+7).join(' '));
    let a = start+.15;
    chunks.forEach((line,i) => {
      const end = round(Math.min(start+len,start+.15+spoken*(i+1)/chunks.length));
      const size = Math.max(10, Math.min(S.h*.055, S.w/15, S.w/Math.max(12,line.length)*1.35));
      const L=makeLayer('text',{text:line,x:S.w/2,y:S.h*.89,size:Math.round(size),weight:600,font:'Inter',
        fill:'#ffffff',stroke:'#101318',strokeWidth:Math.max(1,size*.11),align:'center',lineh:100},'Narration: '+line.slice(0,36));
      L.in=round(a); L.out=end; L.filmCaption=shotId;
      a=end;
    });
  }
  async function build(src) {
    if (S.mode && S.mode !== 'video') fail('Switch to Video mode before building a film');
    if (typeof SceneEd !== 'undefined' && SceneEd.open_) fail('Close the Scene Editor before building a film');
    if (playing) fail('Pause the timeline before building a film');
    const d=check(src), origin=S, oldStep=hist[hi], oldName=projectName;
    const notes=[];
    let voice=d.voice;
    if (voice) {
      await Voices.look();
      if (!Voices.ready || !Voices.voices.includes(voice)) fail('The selected voice is unavailable. Download it in Sound → Voices, or choose captions only.');
    }
    const cast=new Map(d.cast.map(c=>[c.id,c])), prepared=[];
    const filmId=newId('f'), propId=d.prop?filmId+'-prop':null;
    let dur=0;
    // Prepare all narration before committing anything to this project.
    for (const [i,shot] of d.shots.entries()) {
      const shotId=filmId+'-shot'+(i+1), identity=filmId+'-'+shot.actor;
      const rig=shotProps(shot,cast.get(shot.actor),identity,shotId,d.prop,propId);
      let audio=shot.sound;
      if (voice && shot.say && !audio) {
        const a=await Voices.said(shot.say,voice);
        if (!a.src || !Number.isFinite(a.dur) || a.dur<=0 || a.dur>120) fail('Narration could not be prepared for '+shot.title);
        audio={...a};
      }
      const spoken=audio ? Math.max(.04,audio.to-audio.from) : Math.max(.5,shot.say.split(/\s+/).filter(Boolean).length/2.7);
      const planEnd=Motion.span(rig.take)?.end || 0;
      const len=round(Math.max(shot.duration,spoken+.35,planEnd+.25));
      if (dur+len>300) fail('The film exceeds five minutes; split it into parts');
      prepared.push({shot,shotId,identity,rig,audio,spoken,len}); dur+=len;
    }
    if (origin!==S || hist[hi]!==oldStep || oldName!==projectName || playing || (S.mode && S.mode!=='video') || SceneEd.open_) fail('The project changed while preparing. Nothing was added; try again.');
    const hasContent=S.layers.length || (S.audioTracks||[]).some(T=>T.clips.length);
    const start=hasContent?S.dur:0;
    if (!Number.isFinite(start) || start<0 || start+dur>3600) fail('The resulting timeline is too long');
    // For an append, freeze the old implicit end at its old duration. A
    // previously full-length layer must not silently extend into the film.
    // Copy containers before applying so an unexpected rendering error can
    // restore the original document and undo state.
    const saved={layers:S.layers,markers:S.markers,sounds:S.sounds,audioTracks:S.audioTracks,dur:S.dur,
      hist,hi,dirty,time,sel,selKey,selKeys,multi,selClip};
    const addedSounds=[];
    const previousFields=['layers','markers','sounds','audioTracks','dur'];
    try {
    S.layers=S.layers.map(L=>hasContent&&(L.out==null||L.out>start)?{...L,out:start}:L);
    S.markers=[...(S.markers||[])];S.sounds={...(S.sounds||{})};S.audioTracks=[...(S.audioTracks||[])];
    S.dur=round(start+dur);
    let at=start, narrationTrack=null;
    if (prepared.some(b=>b.audio)) { narrationTrack=Shorts.audio.track(d.title+' · Narration',1); narrationTrack.narration=true; }
    for (const b of prepared) {
      const {shot,shotId,rig,audio,spoken,len}=b;
      const L=makeLayer('world',{...NEW_LAYER.world(),...clone(sets[shot.set].p),style:shot.timing?'toon':'feature',pace:100,clock:0,
        render:'preview',dof:0,bloom:4,grain:0,fringe:0,exposure:.1,objects:rig.objects,shots:[{t:0,cam:rig.cam.id}]},shot.title);
      L.in=round(at); L.out=round(at+len);
      L.filmShot={film:filmId,id:shotId,title:d.title,narration:shot.say,set:shot.set,actor:b.identity,prop:propId,...(shot.timing?{timing:shot.timing}:{})};
      (S.markers||=[]).push({t:L.in,label:shot.title});
      captions(shot,at,len,spoken,shotId);
      if (audio) {
        const sid=audio.id||newId('s');
        if (!audio.id) {(S.sounds||={})[sid]={name:'Narration: '+shot.title,dur:audio.dur};SND[sid]=audio.src;addedSounds.push(sid);}
        Shorts.audio.clipOn(narrationTrack,sid,at+.15,spoken,[0,.03],audio.from);
      } else if (shot.say) notes.push(shot.title+': timed captions only; record or import narration in the timeline');
      at+=len;
    }
    World.version++;
    const first=S.layers.find(L=>L.filmShot?.film===filmId);
    time=first.in; setSelection([first.id]); syncAudio(true); refresh();
    status('Made '+prepared.length+' editable shots'+(narrationTrack?' with narration':d.shots.some(s=>s.say)?' (captions only)':' (silent)'));
    return {ok:true,film:filmId,title:d.title,start,duration:round(dur),shotCount:prepared.length,
      narrationTrack:narrationTrack?.id||null,notes,shots:list(filmId).shots,cast:list(filmId).cast,props:list(filmId).props};
    } catch(error) {
      for(const field of previousFields){if(saved[field]===undefined)delete S[field];else S[field]=saved[field];}
      for(const id of addedSounds)delete SND[id];
      hist=saved.hist;hi=saved.hi;time=saved.time;sel=saved.sel;selKey=saved.selKey;selKeys=saved.selKeys;multi=saved.multi;selClip=saved.selClip;
      try{refresh(true,false);updateHistoryButtons();setDirty(saved.dirty);syncAudio(true);}catch(_){}
      throw error;
    }
  }
  function list(film) {
    const result={shots:[],cast:[],props:[]}, cast=new Map(), props=new Map();
    const add=(map,id,P,L,kind)=>{
      if (!map.has(id)) map.set(id,kind==='cast'?{identity:id,name:P.name,body:P.body??P.build,height:P.height,...(P.type==='toon'?{kind:'toon',style:P.style||'round',hairStyle:P.hairStyle,skin:P.skin,hair:P.hair,eyes:P.eyes,top:P.top,bottom:P.bottom,shoes:P.shoes}:{}),instances:[]}:
        {identity:id,name:P.name,type:P.type,color:P.color,asset:P.asset,instances:[]});
      const item=map.get(id);
      item.instances.push({layer:L.id,part:P.id});
      if (kind==='cast' && (item.body!==(P.body??P.build) || item.height!==P.height || item.name!==P.name ||
        item.kind==='toon' && (item.style!==(P.style||'round') || ['hairStyle','skin','hair','eyes','top','bottom','shoes'].some(k=>item[k]!==P[k])))) item.inconsistent=true;
      if (kind==='prop' && (item.asset!==P.asset || item.color!==P.color || item.name!==P.name)) item.inconsistent=true;
    };
    for (const L of S.layers.filter(l=>l.type==='world'&&l.filmShot&&(!film||l.filmShot.film===film))) {
      const camera=L.p.shots?.[0]?.cam, shot={...L.filmShot,layer:L.id,name:L.name,start:lin(L),end:lout(L),camera};
      // Derive the exposure and cue list from editable scene data, not a stale
      // storyboard snapshot (the user may have changed an act in Scene Editor).
      if (shot.timing) {
        const actor=L.p.objects.find(P=>P.filmCast===L.filmShot.actor && P.type==='toon');
        if (actor) shot.timing={exposure:+actor.animeExposure||0,cues:(actor.acts||[]).map(a=>({frame:Math.round(+a.t*24000)/1000,action:a.do,mood:a.mood||''})),camera:World.findPart(L.p.objects,camera)?.P?.keys?.at?.length?'keyed':'locked'};
        else shot.timing=null;
      }
      result.shots.push(shot);
      const walk=parts=>{for(const P of parts||[]){if(P.filmCast)add(cast,P.filmCast,P,L,'cast');if(P.filmProp)add(props,P.filmProp,P,L,'prop');walk(P.children);}};
      walk(L.p.objects);
    }
    result.shots.sort((a,b)=>a.start-b.start);
    result.cast=[...cast.values()];result.props=[...props.values()];return result;
  }
  function changeCast(a) {
    const record=list().cast.find(c=>c.identity===a?.identity);
    if (!record) fail('Cast identity not found; use film_list first');
    const next=appearance(a,record);
    for (const inst of record.instances) {
      const L=S.layers.find(l=>l.id===inst.layer), P=World.findPart(L.p.objects,inst.part)?.P;
      if (P?.type==='person') Object.assign(P,next);
      else if (P?.type==='toon') {const {body,kind,...look}=next;Object.assign(P,look,{build:body});}
    }
    World.version++;refresh();SceneEd.refreshUI?.();
    return {ok:true,identity:record.identity,...next,instances:record.instances};
  }
  function changeProp(a) {
    const record=list().props.find(c=>c.identity===a?.identity);
    if (!record) fail('Prop identity not found; use film_list first');
    if (record.type==='model' && !a.asset && a.color!=null) fail('Imported model materials are edited in the model, not with a flat colour');
    const next={name:word(a.name??record.name,80,'Prop name')};
    if (a.asset!=null) {next.type='model';next.asset=assetOf(a.asset);}
    else if(a.color!=null){next.color=colour(a.color);}
    for(const inst of record.instances) {
      const L=S.layers.find(l=>l.id===inst.layer),P=World.findPart(L.p.objects,inst.part)?.P;
      if(P) {Object.assign(P,next);if(next.asset){delete P.color;delete P.finish;P.size=[.32,.32,.32];}}
    }
    World.version++;refresh();SceneEd.refreshUI?.();
    return {ok:true,identity:record.identity,instances:record.instances};
  }
  function jump(layer) {
    const L=S.layers.find(l=>l.id===layer);if(!L)return;
    if (playing)togglePlay();setSelection([L.id]);seek(Math.min(S.dur,lin(L)+.001));
  }
  let modal=null, working=false;
  function close() {if(working)return;modal?.remove();modal=null;}
  const opts=(entries,chosen)=>entries.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===chosen?' selected':'')+'>'+esc(v)+'</option>').join('');
  let draft=null;
  function animeDraft(){
    return {title:'A familiar face',voice:'none',cast:[{id:'lead',kind:'toon',name:'Mika',body:'tall',height:1.68,hairStyle:'bob',top:'#53677e',bottom:'#263348'}],
      shots:[
        {title:'01 · Wait',actor:'lead',set:'station',shot:'wide',action:'idle',duration:3,say:'',timing:{exposure:3,camera:'locked',cues:[{frame:0,action:'idle',mood:'worried'},{frame:36,action:'look',mood:'surprised'}]}},
        {title:'02 · Recognise',actor:'lead',set:'station',shot:'close',action:'idle',duration:2,say:'',timing:{exposure:2,camera:'push',cues:[{frame:0,action:'idle',mood:'surprised'},{frame:24,action:'idle',mood:'happy'}]}},
        {title:'03 · Answer',actor:'lead',set:'station',shot:'medium',action:'wave',duration:3,say:'',timing:{exposure:1,camera:'locked',cues:[{frame:0,action:'wave',mood:'happy'},{frame:48,action:'idle',mood:'happy'}]}}
      ]};
  }
  function readForm(){
    const q=k=>modal.querySelector('[data-f="'+k+'"]');
    draft.title=q('title').value;draft.cast[0]={id:'lead',name:q('person').value,body:q('body').value,height:Number(q('height').value),
      ...(draft.cast[0].kind==='toon'?{kind:'toon',hairStyle:q('hairStyle').value,...Object.fromEntries(['skin','hair','eyes','top','bottom','shoes'].map(k=>[k,q(k).value]))}:{})};
    draft.voice=q('voice').value||'none';
    draft.prop=q('prop').checked?{name:q('propName').value||'Recurring prop',color:q('propColor').value,...(q('asset').value?{asset:q('asset').value}:{})}:null;
    draft.shots=[...modal.querySelectorAll('.fd-shot')].map((row,i)=>{
      const f=k=>row.querySelector('[data-s="'+k+'"]').value;
      return {title:f('title')||'Shot '+(i+1),actor:'lead',set:f('set'),shot:f('shot'),action:f('action'),say:f('say'),duration:Number(f('duration')),sound:f('sound')||null,...(draft.cast[0].kind==='toon'?{timing:{exposure:Number(f('exposure')),camera:f('camera'),
        cues:[...row.querySelectorAll('.fd-cue')].map(c=>({frame:Number(c.querySelector('[data-cue="frame"]').value),action:c.querySelector('[data-cue="action"]').value,mood:c.querySelector('[data-cue="mood"]').value}))}}:{})};
    });
  }
  function paint(){
    const d=draft, a=d.cast[0], soundChoices=[['','None (voice or captions)'],...Object.entries(S.sounds||{}).filter(([id])=>SND[id]).map(([id,s])=>[id,s.name])];
    const voices=[['none','Captions only'],...(Voices.ready?Voices.voices.map(v=>[v,v]):[])];
    const current=list(),anime=a.kind==='toon', choices=anime?toonChoices:bodyChoices;
    const selectActions=anime?animeActs:acts.map(x=>[x,x]);
    const colours=['skin','hair','eyes','top','bottom','shoes'];
    modal.querySelector('.fd-content').innerHTML=`
      <section class="fd-section"><header><div><h3>${anime?'New anime sequence':'New narrated film'}</h3><small>Appends after your current timeline. Each shot stays editable.</small></div><button class="tb" data-fd="example">Film example</button><button class="tb" data-fd="animeNew">New anime</button><button class="tb" data-fd="anime">Anime example</button></header>
      <label>Film title<input data-f="title" value="${esc(d.title)}"></label>
      <div class="fd-grid"><label>Lead character<input data-f="person" value="${esc(a.name)}"></label><label>Body<select data-f="body">${opts(choices,a.body)}</select></label><label>Height (m)<input type="number" min="1.2" max="2.25" step=".01" data-f="height" value="${a.height}"></label></div>
      ${anime?`<label>Hair shape<select data-f="hairStyle">${opts(Toon.hairStyles,a.hairStyle||'swoop')}</select></label><div class="fd-grid">${colours.map(k=>`<label>${k}<input type="color" data-f="${k}" value="${appearance(a)[k]}"></label>`).join('')}</div><small>Character poses use traditional 24-frame exposure timing. Cameras and effects remain smooth.</small>`:''}
      <label>Narration voice<select data-f="voice">${opts(voices,d.voice)}</select></label><small>Use downloaded voices, or attach an existing recording to any shot. Silent captions are never claimed as spoken audio.</small>
      <div class="fd-prop"><label><span><input type="checkbox" data-f="prop" ${d.prop?'checked':''}> Reuse a prop in every shot</span></label><div class="fd-grid"><label>Prop name<input data-f="propName" value="${esc(d.prop?.name||'Notebook')}"></label><label>Colour<input type="color" data-f="propColor" value="${esc(d.prop?.color||'#d97757')}"></label><label>Imported 3D asset<select data-f="asset">${opts([['','Built-in object'],...Object.entries(S.assets||{}).filter(([,a])=>a.kind==='model').map(([id,a])=>[id,a.name])],d.prop?.asset||'')}</select></label></div></div></section>
      <section class="fd-section"><header><div><h3>Storyboard</h3><small>Order is the edit. Minimum durations grow to fit recorded narration and motion.</small></div><button class="tb" data-fd="add">+ Add shot</button></header>
      ${d.shots.map((s,i)=>`<div class="fd-shot" data-row="${i}"><header><strong>Shot ${i+1}</strong><button class="tb" title="Move shot earlier" data-fd="up" data-i="${i}" ${i===0?'disabled':''}>↑</button><button class="tb" title="Move shot later" data-fd="down" data-i="${i}" ${i===d.shots.length-1?'disabled':''}>↓</button><button class="tb" data-fd="remove" data-i="${i}" ${d.shots.length===1?'disabled':''}>Remove</button></header>
      <label>Shot name<input data-s="title" value="${esc(s.title)}"></label>
      <div class="fd-grid"><label>Set<select data-s="set">${opts(Object.entries(sets).map(([k,v])=>[k,v.label]),s.set)}</select></label><label>Camera<select data-s="shot">${opts(sizes.map(x=>[x,x]),s.shot)}</select></label><label>Direction<select data-s="action">${opts(selectActions,s.action)}</select></label><label>Minimum seconds<input type="number" data-s="duration" min="1" max="60" step=".5" value="${esc(s.duration)}"></label></div>
      ${anime?`<div class="fd-grid"><label>Exposure<select data-s="exposure">${opts(exposures.map(([k,v])=>[String(k),v]),String(s.timing?.exposure??2))}</select></label><label>Camera motion<select data-s="camera">${opts([['locked','Locked'],['push','Slow dolly in']],s.timing?.camera||'locked')}</select></label></div>
      <small>Acting cues: frame 0 starts the shot. A cue changes performance on that exposure frame. Use 24 frames per second.</small>
      ${(s.timing?.cues||[]).map((c,j)=>`<div class="fd-cue fd-grid"><label>Frame<input data-cue="frame" type="number" min="0" max="1439" value="${esc(c.frame)}" step="1"></label><label>Act<select data-cue="action">${opts(animeActs,c.action)}</select></label><label>Expression<select data-cue="mood">${opts(animeMoods,c.mood||'')}</select></label><button class="tb" data-fd="cueRemove" data-i="${i}" data-j="${j}" aria-label="Remove acting cue">Remove cue</button></div>`).join('')}
      <button class="tb" data-fd="cueAdd" data-i="${i}">+ Acting cue</button>`:''}
      <label>Narration<textarea rows="2" data-s="say">${esc(s.say)}</textarea></label><label>Existing recording<select data-s="sound">${opts(soundChoices,s.sound||'')}</select></label></div>`).join('')}
      </section>
      ${current.shots.length?`<section class="fd-section"><header><div><h3>Shots in this project</h3><small>Jump to a shot, then edit its scene, camera, layers and sound in the existing editor.</small></div></header>
      ${current.shots.map(s=>`<button class="fd-jump" data-fd="jump" data-layer="${s.layer}"><span>${esc(s.name)}</span><span>${s.start.toFixed(1)}–${s.end.toFixed(1)} s →</span></button>`).join('')}
      <h3>Cast continuity</h3>${current.cast.map(c=>`<div class="fd-cast" data-identity="${esc(c.identity)}"><header><b>${esc(c.name)} · ${c.instances.length} shots</b>${c.inconsistent?'<small class="fd-warn">Appearance differs across shots</small>':''}</header><div class="fd-grid"><label>Body<select data-cast-body>${opts(c.kind==='toon'?toonChoices:bodyChoices,c.body)}</select></label><label>Height<input data-cast-height type="number" value="${esc(c.height)}" min="1.2" max="2.25" step=".01"></label></div>${c.kind==='toon'?`<label>Hair shape<select data-cast-hair>${opts(Toon.hairStyles,c.hairStyle)}</select></label><div class="fd-grid">${colours.map(k=>`<label>${k}<input type="color" data-cast-colour="${k}" value="${esc(c[k])}"></label>`).join('')}</div>`:''}<button class="tb" data-fd="cast">Apply appearance to every linked shot</button></div>`).join('')}
      <h3>Reusable props</h3>${current.props.map(c=>`<div class="fd-cast" data-identity="${esc(c.identity)}"><header><b>${esc(c.name)} · ${c.instances.length} shots</b>${c.inconsistent?'<small class="fd-warn">Appearance differs across shots</small>':''}</header><label>Model<select data-prop-asset>${opts([['','Keep current'],...Object.entries(S.assets||{}).filter(([,a])=>a.kind==='model').map(([id,a])=>[id,a.name])],c.asset||'')}</select></label>${c.type==='model'?'':'<label>Colour<input data-prop-color type="color" value="'+esc(c.color||'#d97757')+'"></label>'}<button class="tb" data-fd="prop">Apply to every linked shot</button></div>`).join('')}</section>`:''}`;
  }
  function exampleDraft() {const d=clone(EXAMPLE);d.cast[0].id='lead';d.shots.forEach(s=>s.actor='lead');return d;}
  async function open(){
    if(modal){modal.querySelector('input')?.focus();return;}
    UI.close();draft=exampleDraft();draft.title='Untitled film';draft.shots=draft.shots.slice(0,1);draft.shots[0].title='Opening';draft.shots[0].say='';
    modal=document.createElement('div');modal.className='modal-wrap fd-wrap';
    modal.innerHTML='<div class="modal fd-modal" role="dialog" aria-label="Film desk"><header class="fd-head"><div><h2>Film desk</h2><p>Direct a cast. Cut between scenes. Keep every layer.</p></div><button class="tb" data-fd="close" aria-label="Close Film desk">Close</button></header><div class="fd-content"></div><footer><div class="fd-status" role="status"></div><button class="btn primary" data-fd="build">Build editable film</button></footer></div>';
    document.body.appendChild(modal);paint();
    // Do not block opening the workspace on voice discovery.
    const shown=modal;Voices.look().then(()=>{if(modal===shown&&!working){readForm();paint();}}).catch(()=>{});
    modal.onclick=async e=>{
      const b=e.target.closest('[data-fd]');if(!b||working)return;
      const action=b.dataset.fd, i=+b.dataset.i;
      if(action==='close'){close();return;}
      const out=modal.querySelector('.fd-status');out.textContent='';
      try {
        if(action==='jump'){const id=+b.dataset.layer;close();jump(id);return;}
        if(action==='cast'){const row=b.closest('.fd-cast');changeCast({identity:row.dataset.identity,body:row.querySelector('[data-cast-body]').value,height:Number(row.querySelector('[data-cast-height]').value),...(row.querySelector('[data-cast-hair]')?{hairStyle:row.querySelector('[data-cast-hair]').value,...Object.fromEntries([...row.querySelectorAll('[data-cast-colour]')].map(c=>[c.dataset.castColour,c.value]))}:{})});readForm();paint();out.textContent='Appearance updated in every linked shot';return;}
        if(action==='prop'){const row=b.closest('.fd-cast'), asset=row.querySelector('[data-prop-asset]').value, color=row.querySelector('[data-prop-color]')?.value;
          changeProp({identity:row.dataset.identity,...(asset?{asset}:{...(color?{color}:{})})});readForm();paint();out.textContent='Prop updated in every linked shot';return;}
        readForm();
        if(action==='example'){draft=exampleDraft();paint();return;}
        if(action==='anime'||action==='animeNew'){draft=animeDraft();if(action==='animeNew'){draft.title='Untitled anime';draft.shots=[{...draft.shots[0],title:'Opening',set:'studio',timing:{exposure:2,camera:'locked',cues:[{frame:0,action:'idle',mood:''}]}}];}paint();return;}
        if(action==='cueAdd'){const t=draft.shots[i].timing, s=draft.shots[i];if(t.cues.length>=64)fail('Up to 64 cues');
          const frame=Array.from({length:Math.ceil(s.duration*24/t.exposure)},(_,k)=>k*t.exposure).find(f=>!t.cues.some(c=>c.frame===f));
          if(frame==null)fail('All exposure frames already have cues');t.cues.push({frame,action:'idle',mood:''});paint();return;}
        if(action==='cueRemove'){draft.shots[i].timing.cues.splice(+b.dataset.j,1);paint();return;}
        if(action==='add'){if(draft.shots.length>=40)fail('Up to forty shots');draft.shots.push({title:'Shot '+(draft.shots.length+1),set:'studio',actor:'lead',shot:'medium',action:draft.cast[0].kind==='toon'?'idle':'stand',say:'',duration:4,...(draft.cast[0].kind==='toon'?{timing:{exposure:2,camera:'locked',cues:[]}}:{})});paint();return;}
        if(action==='remove'){if(draft.shots.length>1)draft.shots.splice(i,1);paint();return;}
        if(action==='up'||action==='down'){const j=i+(action==='up'?-1:1);if(j>=0&&j<draft.shots.length)[draft.shots[i],draft.shots[j]]=[draft.shots[j],draft.shots[i]];paint();return;}
        if(action==='build'){
          working=true;modal.querySelectorAll('button,input,select,textarea').forEach(x=>x.disabled=true);
          out.textContent='Preparing scene directions and narration…';
          try{await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));const r=await build(draft);working=false;close();status('Made '+r.shotCount+' editable shots. Open Film desk to change cast and jump between them.');}
          finally{working=false;if(modal){modal.querySelectorAll('button,input,select,textarea').forEach(x=>x.disabled=false);paint();}}
        }
      }catch(error){out.textContent=error.message;working=false;}
    };
    modal.addEventListener('keydown',e=>{if(e.key==='Escape'&&!working){e.stopPropagation();close();}});
  }
  COMMANDS.push({group:'Film',label:'Film desk: make a narrated film…',keys:[],run:open});
  document.querySelector('#filmDeskBtn')?.addEventListener('click',open);
  Object.assign(LIVE.ops,{
    film_build:a=>build(a.script),
    film_list:a=>({ok:true,...list(a?.film)}),
    film_update_cast:changeCast, film_update_prop:changeProp,
    film_anime_options:()=>({ok:true,builds:toonChoices,actions:animeActs,moods:animeMoods,exposures,example:animeDraft()}),
  });
  return {build,check,list,changeCast,changeProp,open,EXAMPLE,animeDraft,exposureTime};
})();
