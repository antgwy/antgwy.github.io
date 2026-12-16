/* Presentation transport. No request or AudioContext is created on page load.
   Local gain changes, positions and playlists are never written to the API. */
(() => {
'use strict';
const builtins = [
  {id:'builtin:1', name:'潮痕 · 内置合成', duration:32, builtin:true},
  {id:'builtin:2', name:'松窗 · 内置合成', duration:40, builtin:true},
  {id:'builtin:3', name:'星渡 · 内置合成', duration:24, builtin:true}
];
// Three original 8-bar scores. Units: MIDI pitch, quarter note. Each voice
// wraps its own release into the next cycle, so no loop-boundary cut is needed.
const scores = [
  { // D major, 60 BPM. Sea-glass chimes with a descending bass.
    chords:[[38,57,61,66],[37,57,64,69],[35,54,62,69],[31,55,59,66],[40,55,62,66],[33,57,62,64],[31,55,59,66],[33,52,61,69]],
    melody:[[0,69,2],[2,74,1.5],[3.5,76,2],[6,73,2],[8,71,2],[10.5,69,1],[12,66,3.8],[16,69,2],[18,74,1],[19,78,2.4],[22,76,1.6],[24,71,2],[26,69,1],[27.5,64,1.4],[29,62,2]],
    arp:[0,1.5,3], color:[.30,.095,.07], release:1.55
  },
  { // E minor, 48 BPM. Wide breath, soft reeds and falling thirds.
    chords:[[40,55,59,66],[36,55,59,64],[31,54,59,62],[38,54,57,64],[33,52,60,67],[35,54,59,62],[36,55,62,64],[38,54,57,64]],
    melody:[[.5,71,3.2],[4,67,2],[6,64,2.8],[10,62,1.5],[12,66,3.3],[16.5,69,3],[20,66,1.3],[21.5,64,1.3],[23,62,2.4],[26,60,1.4],[28,59,3]],
    arp:[0,2.5], color:[.055,.16,.04], release:2.5
  },
  { // G major, 80 BPM. Bell-and-keyboard syncopation over broken tenths.
    chords:[[31,55,59,66],[35,54,59,62],[36,55,59,64],[38,54,57,64],[40,55,59,62],[35,54,59,62],[36,55,59,64],[38,54,57,62]],
    melody:[[0,67,1.5],[1.5,71,.7],[2.5,74,1.8],[5,78,1],[6,74,1.4],[8,76,1.2],[9.5,74,.65],[10.5,71,1.6],[13,69,2.7],[16,67,1.4],[17.5,71,.7],[18.5,76,1.7],[21,74,1],[22,71,1],[23.5,69,1],[25,67,1.2],[26.5,64,1.2],[28,66,1.2],[29.5,62,2.1]],
    arp:[0,.75,1.5,2.5,3.5], color:[.19,.07,.21], release:1.2
  }
];
const cache = new Map();
function synth(ctx, item) {
  if (cache.has(item.id)) return cache.get(item.id);
  const ix=builtins.indexOf(item), s=scores[ix], beat=item.duration/32, rate=22050;
  const buf=ctx.createBuffer(1,rate*item.duration,rate), samples=buf.getChannelData(0);
  const wave=new Float32Array(8192);
  for (let k=0;k<wave.length;k++) wave[k]=Math.sin(k*2*Math.PI/wave.length);
  function tone(t,key,length,gain,attack,partials,detune=1){
    const freq=440*2**((key-69)/12)*detune*wave.length/rate;
    const n=Math.floor(length*rate), a=Math.max(2,Math.floor(attack*rate));
    let i=Math.floor(t*rate)%samples.length;
    for(let k=0;k<n;k++){
      const p=k*freq, env=k<a?k/a:(n-k)/(n-a);
      const v=wave[p&8191]+partials[0]*wave[(p*2)&8191]+partials[1]*wave[(p*3)&8191]+partials[2]*wave[(p*4)&8191];
      samples[i]+=gain*env*env*(3-2*env)*v;
      if(++i===samples.length)i=0;
    }
  }
  s.chords.forEach(([bass,...notes],bar)=>{
    const start=bar*4*beat;
    tone(start,bass,4.7*beat,.075,.22,[.32,.08,0]);
    notes.forEach((key,n)=>{
      tone(start+.05*n,key,5.25*beat,.032,.87,[.07,.04,0],n===1?.998:1.002);
    });
    s.arp.forEach((off,j)=>{
      const key=notes[[0,2,1,2,0][j]];
      tone(start+off*beat,key,s.release,.046,.045,s.color);
    });
  });
  for (const [at,key,len] of s.melody){
    const t=at*beat, duration=len*beat+s.release*.62;
    tone(t,key,duration,.125,ix===1?.32:.052,s.color);
    tone(t+beat*.75,key,duration*.8,.024,.1,[.045,.02,0],1.002);
  }
  cache.set(item.id,buf);
  return buf;
}
function create(onchange=()=>{}) {
  let ctx, gain, analyser, active, shutdown, pauseTimer, volume=32, muted=false;
  let mode='single', seed='gallery', track='none', status='off', error='', wanted=false;
  let list=builtins, order=[], bag=[], random=0, busy=0;
  const current=()=>list.find(x=>x.id===track);
  const length=()=>Number.isFinite(active?.media?.duration)?active.media.duration:Number(current()?.duration)||0;
  function elapsed(){
    if(!active)return 0;
    if(active.media)return active.media.currentTime||0;
    const t=Math.max(0,ctx.currentTime-active.at);
    return active.source.loop?t%length():Math.min(length(),t);
  }
  const snapshot=()=>({track,name:current()?.name||'',duration:length(),elapsed:elapsed(),status,mode,volume,muted,error});
  function emit(){onchange(snapshot())}
  function ramp(param,target,seconds){
    const now=ctx.currentTime;
    if(typeof param.cancelAndHoldAtTime==='function')param.cancelAndHoldAtTime(now);
    else {const v=param.value;param.cancelScheduledValues(now);param.setValueAtTime(v,now)}
    param.linearRampToValueAtTime(target,now+seconds);
  }
  function adjust(seconds=.06){
    if(gain)ramp(gain.gain,muted||!wanted?0:volume*.0075,seconds);
  }
  function dispose(voice,fade=.4){
    if(!voice)return;
    const {media,source,channel}=voice;
    clearTimeout(voice.timer);
    clearInterval(voice.tick);
    source.onended=null;
    if(media)media.onended=media.onerror=media.onloadedmetadata=media.onplaying=null;
    if(ctx?.state!=='running')fade=0;
    if(fade)ramp(channel.gain,0,fade);
    const cleanup=()=>{
      if(media){media.pause();media.removeAttribute('src');media.load()}
      else {try {source.stop()} catch{}}
      source.disconnect();channel.disconnect();
    };
    if(fade)setTimeout(cleanup,fade*1000+60);else cleanup();
  }
  function resetBag(){
    random=2166136261;
    for(const c of seed)random=Math.imul(random^c.charCodeAt(0),16777619)>>>0;
    bag=[];
  }
  function choose(){
    if(order.length<2)return track;
    if(mode!=='shuffle')return order[(order.indexOf(track)+1)%order.length];
    if(!bag.length){
      bag=order.filter(x=>x!==track);
      for(let i=bag.length-1;i>0;i--){
        random=(Math.imul(random,1664525)+1013904223)>>>0;
        const j=Math.floor(random/4294967296*(i+1));
        [bag[i],bag[j]]=[bag[j],bag[i]];
      }
    }
    return bag.shift();
  }
  function closeLater(){
    clearTimeout(shutdown);
    shutdown=setTimeout(()=>{
      if(!ctx||active)return;
      ctx.close().catch(()=>{});
      ctx=gain=analyser=null;
    },850);
  }
  function fail(code='error'){
    ++busy;wanted=false;status=code;error=code==='blocked'?'请点击启用音乐':'音乐无法播放，可换一首';
    dispose(active,0);active=null;closeLater();emit();
  }
  function stop(){
    ++busy;clearTimeout(pauseTimer);
    wanted=false;status='off';track='none';error='';
    dispose(active,.48);active=null;closeLater();emit();
  }
  function pause(){
    if(!active||!wanted)return;
    wanted=false;status='paused';adjust(.04);
    active.media?.pause();
    pauseTimer=setTimeout(()=>{if(!wanted&&active)ctx?.suspend().catch(()=>{})},55);
    emit();
  }
  function resume(){
    if(!active){if(track!=='none')launch(track);return}
    const ticket=busy;
    clearTimeout(pauseTimer);
    wanted=true;adjust(.1);
    const ops=[ctx.resume()];
    if(active.media)ops.push(active.media.play());
    Promise.all(ops).then(()=>{
      if(ticket===busy&&wanted)active.ready()
    }).catch(e=>{if(ticket===busy&&wanted)fail(e.name==='NotAllowedError'?'blocked':'error')});
  }
  function ended(voice){
    if(voice!==active||!wanted)return;
    launch(mode==='single'?track:choose());
  }
  function launch(id){
    if(id==='none'||id==='off'){stop();return}
    const ticket=++busy;
    clearTimeout(shutdown);clearTimeout(pauseTimer);
    track=id;status='loading';wanted=true;error='';
    const item=current();
    dispose(active);active=null;
    if(!item){fail();return}
    if(!ctx&&navigator.userActivation&&!navigator.userActivation.hasBeenActive){fail('blocked');return}
    try {
      if(!ctx){
        ctx=new (window.AudioContext||window.webkitAudioContext)();
        gain=ctx.createGain();gain.gain.value=0;
        analyser=ctx.createAnalyser();analyser.fftSize=2048;
        gain.connect(analyser);analyser.connect(ctx.destination);
      }
      const unlocked=ctx.resume();
      adjust(.09);
      const channel=ctx.createGain();channel.gain.value=0;channel.connect(gain);
      let source,media=null;
      if(item.builtin){
        source=ctx.createBufferSource();
        source.buffer=synth(ctx,item);
        source.loop=mode==='single'||order.length<=1;
      }else{
        const url=new URL(item.url,location.href);
        if(!item.url||url.origin!==location.origin||!['https:','http:','blob:'].includes(url.protocol))throw Error();
        media=new Audio();
        media.preload='auto';
        media.crossOrigin='use-credentials';
        media.src=url.href;
        source=ctx.createMediaElementSource(media);
      }
      source.connect(channel);
      const voice=active={source,channel,media,at:ctx.currentTime};
      const ready=()=>{
        if(ticket!==busy||!wanted)return;
        clearTimeout(voice.timer);
        if(!voice.started){voice.started=true;ramp(channel.gain,1,Math.min(.48,(length()||4)/5))}
        if(status!=='playing'){status='playing';emit()}
      };
      voice.ready=ready;
      voice.tick=setInterval(()=>{
        if(!wanted||!voice.started||voice.ending||!length()||voice!==active||source.loop)return;
        const left=length()-elapsed();
        if(left>0&&left<=Math.min(.45,length()/5)){
          voice.ending=true;ramp(channel.gain,0,left);
        }
      },80);
      voice.timer=setTimeout(()=>{if(ticket===busy&&wanted)fail(ctx.state==='running'?'error':'blocked')},15000);
      emit();
      if(media){
        media.onloadedmetadata=()=>{if(ticket===busy)emit()};
        media.onerror=()=>{if(ticket===busy)fail()};
        media.onended=()=>ended(voice);
        media.onplaying=ready;
        // Keep play() in the gesture, not in a fetch/metadata continuation.
        Promise.all([unlocked,media.play()]).then(ready).catch(e=>{
          if(ticket===busy&&wanted)fail(e.name==='NotAllowedError'?'blocked':'error');
        });
      }else{
        source.onended=()=>ended(voice);
        source.start(voice.at);
        unlocked.then(ready).catch(()=>{if(ticket===busy&&wanted)fail('blocked')});
      }
    }catch{if(ticket===busy)fail()}
  }
  function setMode(value,key=seed){
    mode=['single','list','shuffle'].includes(value)?value:'single';
    seed=String(key);resetBag();
    if(active&&!active.media){
      active.source.loop=mode==='single'||order.length<=1;
      if(active.source.loop&&active.ending){active.ending=false;ramp(active.channel.gain,1,.12)}
    }
    emit();
  }
  function start(o={}){
    const id=String(o.track??'builtin:1');
    window.GalleryMusic.active=api;
    if(o.tracks)list=builtins.concat(o.tracks.map(x=>({id:String(x.id),url:x.url,name:String(x.name),duration:+x.duration||0})));
    const ids=list.map(x=>x.id);
    order=[...new Set((o.playlist||[]).filter(x=>ids.includes(x)))];
    if(!order.includes(id))order=ids;
    if(o.mode)mode=['single','list','shuffle'].includes(o.mode)?o.mode:'single';
    if(o.seed!==undefined)seed=String(o.seed);
    if(Number.isFinite(o.volume))volume=Math.max(0,Math.min(100,o.volume));
    if(o.muted!==undefined)muted=!!o.muted;
    resetBag();
    if(active&&track===id&&!o.restart){
      if(!active.media)active.source.loop=mode==='single'||order.length<=1;
      adjust();if(!wanted||ctx.state!=='running')resume();else emit();
      return;
    }
    launch(id);
  }
  const api={start,stop,pause,resume,snapshot,setMode,
    volume(v){volume=Math.max(0,Math.min(100,Number(v)||0));adjust();emit()},
    mute(v){muted=!!v;adjust();emit()},
    next(){if(order.length)launch(choose())},
    get analyser(){return analyser||null}
  };
  return api;
}
window.GalleryMusic={builtins,create,active:null};
})();
