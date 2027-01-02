// Fast CI contract: load the production FilmDesk module with minimal editor
// dependencies and check true frame sampling plus storyboard validation.
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const pairs=ids=>ids.map(id=>[id,id]), room={label:'Set',room:[-6,-6,6,6],p:{},objects:()=>[]};
const ws={Actors:{BODY_CHOICES:pairs(['woman','man'])},
  Toon:{builds:pairs(['kid','adult','tall']),acts:pairs(['idle','wave','look','walk','run','sneak']),
    moods:pairs(['worried','surprised','happy']),MOODS:{worried:{},surprised:{},happy:{}},hairStyles:pairs(['swoop','bob'])},
  World:{custom:{toon:(_p,t)=>t},PRESETS:{studio:{p:{}}}}, Shorts:{SETS:{park:room,room,lab:room}},
  SceneEd:{extras:[]},Motion:{SPEEDS:{}},People:{MOODS:{}},S:{},COMMANDS:[],LIVE:{ops:{}},
  document:{querySelector:()=>null},structuredClone};
vm.createContext(ws);
vm.runInContext(fs.readFileSync('static/filmdesk.js','utf8')+'\nthis.testDesk=FilmDesk;',ws);
const desk=ws.testDesk, scene=desk.check(desk.animeDraft());
assert.equal(scene.shots.length,3);
assert.equal(scene.cast[0].style,'anime');
{const old=desk.animeDraft();old.cast[0].style='round';assert.equal(desk.check(old).cast[0].style,'round');}
for(const exposure of [1,2,3]){
  for(let n=0;n<36;n++){
    const t=n/24, expected=Math.floor(n/exposure)*exposure/24;
    assert.equal(desk.exposureTime({animeExposure:exposure},t),expected);
    assert.equal(ws.World.custom.toon({animeExposure:exposure},t),expected);
  }
}
assert.equal(desk.exposureTime({},.123),.123);
assert.equal(desk.exposureTime({animeExposure:0},.123),.123);
for(const frame of [-3,1,72,36,3.5]){
  const d=desk.animeDraft();d.shots[0].timing.cues.push({frame,action:'idle'});
  assert.throws(()=>desk.check(d),/Cue frames/);
}
{
  const d=desk.animeDraft();d.shots[0].timing.exposure=4;
  assert.throws(()=>desk.check(d),/ones, twos or threes/);
}
{
  const d=desk.animeDraft();d.shots[0].timing.cues[0].action='walk';
  assert.throws(()=>desk.check(d),/Unknown acting cue/);
}
assert.equal(ws.LIVE.ops.film_anime_options().example.cast[0].kind,'toon');
assert(!ws.LIVE.ops.film_anime_options().actions.some(([x])=>x==='walk'));
assert.equal(desk.check(desk.EXAMPLE).cast[0].kind,undefined);
console.log('Anime timing passed: all three cadences, smooth fallback, cue grid, stationary acting, legacy storyboards.');
