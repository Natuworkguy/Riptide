"""Original normal-editor spoken scene, real local Flite audio and actual
Actors.align() envelope/word timing. Render the actual anime closed lips,
rounded vowel and labiodental teeth/lower-lip shape in Chromium and export
representative GLBs. No external voice service, fake phoneme or new UI."""
import base64
import json
import math
import os
import struct
import subprocess
import wave
from pathlib import Path
from uuid import uuid4
from PIL import Image
from playwright.sync_api import sync_playwright

out=Path(os.getenv('RIPTIDE_ANIME_DIALOGUE_OUT','/tmp/riptide-anime-dialogue'));out.mkdir(parents=True,exist_ok=True)
text='Mom, we found the blue box.'
wav=Path(os.getenv('RIPTIDE_ANIME_DIALOGUE_WAV',str(out/'original-voice.wav')))
if not wav.exists():
    subprocess.run(['ffmpeg','-y','-hide_banner','-loglevel','error','-f','lavfi','-i',f"flite=text='{text}':voice=slt",'-af','atempo=0.88','-ar','24000','-ac','1',str(wav)],check=True)
with wave.open(str(wav),'rb') as w:
    assert w.getsampwidth()==2 and w.getnchannels()==1
    sr=w.getframerate();raw=w.readframes(w.getnframes());samples=struct.unpack('<'+'h'*(len(raw)//2),raw)
step=sr//100;rms=[math.sqrt(sum((v/32768)**2 for v in samples[i:i+step])/len(samples[i:i+step])) for i in range(0,len(samples),step)]
peak=sorted(rms)[int(len(rms)*.95)];active=[i for i,x in enumerate(rms) if x>max(.006,peak*.10)];start=active[0]/100;end=(active[-1]+1)/100;dur=len(samples)/sr
voice='data:audio/wav;base64,'+base64.b64encode(wav.read_bytes()).decode()
with sync_playwright() as pw:
    binary=os.environ.get('RIPTIDE_CHROMIUM')
    browser=pw.chromium.launch(**({'executable_path':binary} if binary else {}),args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':880,'height':650});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' and ('Shader Error' in m.text or 'VALIDATE_STATUS' in m.text or 'GL_INVALID' in m.text) else None)
    page.add_init_script("sessionStorage.setItem('riptide.open','1')")
    page.goto(os.getenv('RIPTIDE_URL','http://127.0.0.1:5242')+'/?window=dialogue-'+uuid4().hex)
    page.wait_for_function("typeof Actors!=='undefined' && typeof Native!=='undefined' && !document.body.classList.contains('booting')")
    voiceinfo=page.evaluate('''async ({text,rms,start,end,dur,voice})=>{
      resizeComp(384,216);S.layers=[];S.audioTracks=[];S.sounds={};S.dur=dur+1.25;time=0;
      const L=addWorld('studio');L.name='The blue box';
      const box=(name,at,size,color,finish='paint',round=.008)=>({type:'box',name,at,size,color,finish,round});
      const scene=[
        box('Warm plaster wall',[-1.2,1.65,-1.6],[2.4,3.3,.20],'#a58a72','plaster'),
        box('Dark wood door rail',[.07,1.55,-1.47],[.11,3.1,.12],'#56443b','wood'),
        box('Doorway to dusk',[1.27,1.6,-2.9],[2.2,3.2,.20],'#496780'),
        box('Warm distant wall light',[1.12,1.9,-2.78],[.23,.36,.02],'#d0b38b'),
        box('Side table',[-.67,.99,-.37],[.82,.08,.46],'#705341','wood'),
        box('Blue box',[-.49,1.10,-.28],[.27,.16,.22],'#2f6d9f','paint',.015),
        box('Blue box lid',[-.49,1.196,-.28],[.285,.032,.232],'#4b93c2','paint',.012),
        {type:'light',name:'Warm reflected key',at:[-.72,1.92,.82],color:'#ffdab7',power:95,shadows:false},
        {type:'light',name:'Cool door edge',at:[.73,2.05,-.55],color:'#91bde5',power:108,shadows:false},
        {type:'group',id:'aim',name:'Face composition',at:[0,1.574,-.025],children:[]},
        {type:'group',id:'focus',name:'Mouth and eye depth',at:[0,1.57,.08],children:[]},
        {id:'speaker',type:'toon',name:'Mira',style:'anime',build:'adult',height:1.72,hairStyle:'bob',hair:'#43313c',skin:'#d8a98a',eyes:'#628a76',top:'#4e6b80',outfit:'casual',sleeves:'long',bottom:'#283645',blink:false,squash:0,at:[0,0,0],
          acts:[{t:0,do:'idle',mood:'surprised'},{t:dur+.42,do:'idle',mood:'happy',blend:.32}],look:'camera',animeExposure:2},
        {id:'camera',type:'camera',name:'Quiet dialogue close-up',at:[.075,1.58,1.36],lens:85,lookAt:'aim',aim:0,focusOn:'focus',aperture:7.1},
      ];
      const P=scene.find(x=>x.id==='speaker'),vox=Actors.align(text,rms,start,end);P.say=text;P.sayAt=.32+start;P.sayVox=vox;P.sayRate=14;
      Object.assign(L.p,{sky:'studio',ground:'none',sunEl:35,sunAz:134,sunPower:62,style:'toon',ink:70,bloom:0,grain:0,fringe:0,ao:0,dof:0,filmResponse:'agx',exposure:0,objects:scene,shots:[{t:0,cam:'camera'}]});
      World.version++;refresh();const clip=await addSound('Mira: original spoken line',voice,.32);if(!clip)throw Error('Audio could not be imported');
      const track=S.audioTracks.find(T=>T.clips.some(c=>c.id===clip.id));P.voice=track.id;World.version++;refresh();
      const cand=[];for(let t=P.sayAt;t<=P.sayAt+end-start;t+=.008)cand.push({t,lip:Actors.mouthAt(P,t)});
      const peak=(k)=>cand.reduce((a,b)=>b.lip[k]*b.lip.articulation>a.lip[k]*a.lip.articulation?b:a);
      return {words:Actors.wordsOf({text,t:P.sayAt,vox}),samples:vox.env.length,track:track.id,clip:clip.id,len:clip.len,closed:peak('press'),round:peak('round'),tuck:peak('tuck')};
    }''',dict(text=text,rms=rms,start=start,end=end,dur=dur,voice=voice))
    assert len(voiceinfo['words'])==6 and voiceinfo['samples']>40 and abs(voiceinfo['len']-dur)<.03,voiceinfo
    for k,threshold in [('closed',.60),('round',.55),('tuck',.45)]:assert voiceinfo[k]['lip'][{'closed':'press','round':'round','tuck':'tuck'}[k]]>threshold,voiceinfo
    saved=json.loads(page.evaluate('serialize()'));assert any(s.get('src','').startswith('data:audio/wav') for s in saved['project']['sounds'].values())
    (out/'The blue box.rip').write_text(json.dumps(saved))
    records={}
    for t,name,export in [(0.12,'emotion',False),(voiceinfo['closed']['t'],'closed',True),(voiceinfo['round']['t'],'rounded',True),(voiceinfo['tuck']['t'],'tucked',False)]:
        r=page.evaluate('''async ({t,export:exp})=>{const L=S.layers.find(l=>l.type==='world'),o=state(L,t),c=document.createElement('canvas');c.width=S.w;c.height=S.h;renderScene(c.getContext('2d'),t,1);
          const {B}=World.stage(L,o,t);let actor;B.props.traverse(n=>{if(n.userData.toonOf==='speaker')actor=n;});const h=actor.userData.toon,m=h.skull.userData.animeMouth;
          const job=exp?await Native.describe(L,{...o,render:'native'},t,S.w,S.h,'final'):null;
          return {png:c.toDataURL('image/png').split(',')[1],job,m,head:h.head.quaternion.toArray(),time:t};}''',{'t':t,'export':export})
        d=out/name;d.mkdir(exist_ok=True);(d/'preview.png').write_bytes(base64.b64decode(r.pop('png')))
        with Image.open(d/'preview.png') as im:assert len(set(im.convert('RGB').getdata()))>500
        job=r.pop('job');
        if job:(d/'scene.glb').write_bytes(base64.b64decode(job.pop('glb')));(d/'job.json').write_text(json.dumps(job))
        records[name]=r;print(name,r,flush=True)
    assert records['emotion']['m']['open']>.6 and records['closed']['m']['closed'] and records['closed']['m']['aperture']<.009
    assert records['rounded']['m']['round']>.55 and records['rounded']['m']['width']<records['closed']['m']['width']
    assert records['tucked']['m']['tuck']>.45 and records['tucked']['m']['teeth'],records['tucked']
    assert records['closed']['head']!=records['rounded']['head']
    assert not errors,errors
    (out/'dialogue-stats.json').write_text(json.dumps({'voice':voiceinfo,'frames':records},indent=2));browser.close()
print('PASS actual ordinary-editor dialogue, embedded original local speech, timed articulation and native GLBs.')
