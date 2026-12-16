(()=>{
'use strict';
const $=id=>document.getElementById(id),body=document.body,stage=$('stage'),sky=$('sky'),panel=$('panel'),scrollBox=$('scroll');
const desktop=matchMedia('(min-width:1024px)'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
const STORAGE='snowlight:v3',LEGACY='winter-post-card-v2';
const tracks=['铃儿响叮当','平安夜','Deck the Halls'];
const specs={
 size:['粒子大小',35,220,5,100],density:['粒子密度',25,180,5,100],light:['亮度',20,200,5,100],glow:['光晕',0,200,5,100],
 turns:['螺旋圈数',1,10,.05,6.15,' 圈'],thick:['螺旋粗细',25,250,5,100],ribbonLight:['螺旋亮度',10,190,5,100],ribbonSpeed:['螺旋速度',0,250,5,100],
 height:['树高',60,115,1,100],width:['树宽',55,140,1,100],balls:['挂饰数量',0,90,1,39,' 颗'],ballSize:['挂饰大小',35,240,5,100],dust:['地面星尘量',0,200,5,100],
 topSize:['星大小',25,185,5,100],topLight:['星亮度',10,200,5,100],rays:['光芒长度',0,200,5,100],topPulse:['星闪烁强度',0,200,5,100],
 spin:['旋转速度',0,250,5,100],twinkle:['闪烁强度',0,200,5,100],snowAmount:['飘雪量',0,200,5,100],snowSpeed:['飘雪速度',0,250,5,100],fireworks:['烟花频率',0,250,5,100],power:['爆发强度',0,200,5,100],volume:['音乐音量',0,100,1,35]
};
const defaults={title:'Merry Christmas',message:'愿今夜的星光，照亮你想去的地方。',theme:0,ribbon:true,music:false,song:0,muted:false};
const keys=Object.keys(specs);
for(const k of keys)defaults[k]=specs[k][4];
const sets=[
 ['经典金','#f3d399','#ffe4aa','#d9ece3','#192f36','#050d15',{}],
 ['冰雪蓝','#a9dcff','#91caff','#b5fffc','#143658','#040c1b',{size:85,density:120,light:120,glow:130,turns:5.25,thick:80,ribbonSpeed:65,height:105,width:93,balls:46,topSize:115,rays:130,spin:70,snowAmount:145,snowSpeed:75}],
 ['玫瑰粉','#ffa7bc','#ffacc0','#ffe3bd','#4a2035','#120815',{size:115,density:90,glow:145,turns:4.5,thick:125,ribbonLight:125,ribbonSpeed:85,width:110,balls:52,ballSize:120,topLight:125,topPulse:125,twinkle:80,snowAmount:65,power:130}],
 ['翡翠绿','#82ebbd','#99f7c9','#ffde89','#103d38','#031412',{density:135,light:105,glow:95,turns:7.25,thick:85,ribbonSpeed:80,height:104,width:105,balls:66,dust:135,rays:85,spin:65,twinkle:135,snowAmount:70,fireworks:75}],
 ['极光紫','#c6a9ff','#ba94ff','#88ffe1','#302456','#0c081e',{size:95,density:115,glow:160,turns:5.75,thick:125,ribbonLight:140,ribbonSpeed:140,width:98,balls:58,ballSize:125,dust:160,topSize:115,rays:150,topPulse:150,spin:125,twinkle:130,snowAmount:95,fireworks:130,power:150}]
];
const paths={
 repeat:'M3 4v6h6M3.3 10a9 9 0 1 1 1.2 7',
 pause:'M8 5v14M16 5v14',play:'M7 4.5 19 12 7 19.5Z',
 sound:'M4 10h3l5-4v12l-5-4H4ZM16 9q3 3 0 6M18.5 5.5q6 6.5 0 13',
 soundOff:'M3 10h3l5-4v12l-5-4H3ZM15.5 9.5l5 5m0-5-5 5',
 expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
 edit:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
 pen:'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4M5 15l4 4',
 close:'M6 6l12 12M6 18 18 6',
 dice:'M9 3 3 6q-2 1-1 3l5 11q1 2 3 1l11-5q2-1 1-3L17 2q-1-2-3-1L9 3M7 8v.8M12 11v.8M17 14v.8',
 undo:'M3 5v6h6M3 11a9 9 0 1 1 2 7',
 link:'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
 download:'M4 15v5h16v-5M12 3v12M7 10l5 5 5-5',
 down:'M6 9l6 6 6-6',
 base:'M4 6a2 2 0 1 1 4 0 2 2 0 0 1-4 0M15 5a2 2 0 1 1 4 0 2 2 0 0 1-4 0M3 16a3 3 0 1 1 6 0 3 3 0 0 1-6 0M14 16a3 3 0 1 1 6 0 3 3 0 0 1-6 0',
 spiral:'M12 12a2 2 0 1 0-2 2 4 4 0 1 0 4-6 6 6 0 1 0-5 10 8 8 0 1 0 2-14C2 4 0 17 8 21',
 tree:'M12 2 5 11h3l-5 7h18l-5-7h3ZM12 18v4',
 star:'m12 2 3 6.4 7 1-5 5 1.2 7L12 18l-6.2 3.4L7 14.5l-5-5 7-1Z',
 motion:'M2 8h10a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M5 16h7a3 3 0 1 1-3 3',
 note:'M9 17V6l11-3v12M9 10l11-3M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M20 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0',
 card:'M2 5h20v14H2ZM2 6l10 8L22 6'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(n=>n.insertAdjacentHTML('afterbegin',icon(n.dataset.icon)));
const clamp=(v,l=0,h=1)=>Math.min(h,Math.max(l,v));
function snap(k,v){
 const [,a,b,d,f]=specs[k];
 return typeof v==='number'&&Number.isFinite(v)?+(a+Math.round((clamp(v,a,b)-a)/d)*d).toFixed(2):f;
}
function clean(s,n){
 return typeof s==='string'?Array.from(s.replace(/[\x00-\x09\x0b-\x1f]/g,'').trim()).slice(0,n).join(''):'';
}
function card(v){
 return {title:clean(v?.title,48)||defaults.title,message:clean(v?.message,140)||defaults.message};
}
function sanitise(v){
 const o={...defaults,...card(v)};
 for(const k of keys)o[k]=snap(k,v?.[k]);
 for(const k of ['ribbon','music','muted'])if(typeof v?.[k]==='boolean')o[k]=v[k];
 for(const k of ['song','theme'])if(Number.isInteger(v?.[k]))o[k]=clamp(v[k],0,k==='song'?2:4);
 return o;
}
function encode(p){
 const a=keys.map(k=>Math.round((p[k]-specs[k][1])/specs[k][3]));
 a.push(p.theme,+p.ribbon,+p.music,p.song,+p.muted);
 return '1.'+btoa(String.fromCharCode(...a)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}
function decode(s){
 const result={};
 if(!/^1\.[a-zA-Z0-9_-]{1,60}$/.test(s))return result;
 try{
  const a=Array.from(atob(s.slice(2).replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
  const n=keys.length;if(a.length!==n+5)return result;
  keys.forEach((k,i)=>result[k]=specs[k][1]+specs[k][3]*a[i]);
  Object.assign(result,{theme:a[n],ribbon:!!a[n+1],music:!!a[n+2],song:a[n+3],muted:!!a[n+4]});
 }catch{}
 return result;
}
let shared=false;
function read(){
 const hash=location.hash;
 shared=/^#(?:wish|p)=/.test(hash);
 if(hash.length>8192)return {...defaults};
 const h=new URLSearchParams(hash.slice(1));
 shared=h.has('wish')||h.has('p');
 if(shared){
  let text={};try{text=card(JSON.parse(h.get('wish')))}catch{}
  return sanitise({...text,...decode(h.get('p')||'')});
 }
 try{
  const item=JSON.parse(localStorage.getItem(STORAGE));
  if(item?.v===1){saved(item.time);return sanitise(item.data)}
  const old=JSON.parse(localStorage.getItem(LEGACY));
  if(old){$('saved').textContent='已恢复祝福';return sanitise(old)}
 }catch{}
 return {...defaults};
}
function saved(t){$('saved').textContent=Number.isFinite(t)&&t>0&&t<864e13?'已保存到本机 '+new Date(t).toTimeString().slice(0,5):'已恢复设置'}
const params=read();
let saveJob=0,toastJob=0,paused=false,preview=false,snowMemory=params.snowAmount||100;
function toast(s){
 clearTimeout(toastJob);$('toast').hidden=false;$('toast').textContent=s;
 toastJob=setTimeout(()=>$('toast').hidden=true,2500);
}
function removeHash(){
 if(!shared)return;
 try{history.replaceState(null,'',location.pathname+location.search)}catch{}
 shared=false;
}
function persist(){
 clearTimeout(saveJob);saveJob=0;
 try{
  const time=Date.now();localStorage.setItem(STORAGE,JSON.stringify({v:1,time,data:params}));saved(time);
 }catch{$('saved').textContent='仅本页生效，未保存'}
}
function dirty(){
 removeHash();clearTimeout(saveJob);$('saved').textContent='保存中…';
 saveJob=setTimeout(persist,250);
}
const groups=[
 ['base','基础',keys.slice(0,4)],
 ['spiral','螺旋',keys.slice(4,8)],
 ['tree','树形',keys.slice(8,13)],
 ['star','树顶',keys.slice(13,17)],
 ['motion','动态',keys.slice(17,23)],
 ['note','音乐',['volume']],
 ['card','贺卡',[]]
];
function slider(k){
 const [name,min,max,step]=specs[k];
 return '<label class="rail" for="'+k+'"><span>'+name+'</span><output id="out-'+k+'" for="'+k+'"></output><input id="'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" aria-label="'+name+'"></label>';
}
function check(k,t){
 return '<label class="switch">'+t+'<input type="checkbox" id="'+k+'" aria-label="'+t+'"><b></b></label>';
}
const before={
 spiral:check('ribbon','螺旋光带'),
 note:check('music','播放音乐')+'<label for="song" class="track">曲目<select id="song" aria-label="曲目">'+tracks.map((t,i)=>'<option value="'+i+'">'+t+'</option>').join('')+'</select>'+icon('down')+'</label>',
 card:'<label class="field">标题<input id="title" maxlength="48" autocomplete="off" placeholder="Merry Christmas"></label><label class="field">祝福语<textarea id="message" rows="3" maxlength="140" placeholder="'+defaults.message+'"></textarea></label>'+check('snow','播放飘雪')
};
const after={motion:'<div class="two"><button id="again">'+icon('repeat')+'重播</button><button id="hold">暂停</button></div>',note:'<div class="line"><span id="playing" role="status"></span><button id="silence">静音</button></div>',card:'<button id="done">完成编辑</button>'};
$('groups').innerHTML=groups.map(([k,t,items])=>'<details id="g-'+k+'"'+(k==='base'?' open':'')+'><summary>'+icon(k)+t+icon('down')+'</summary><div class="content">'+(before[k]||'')+items.map(slider).join('')+(after[k]||'')+'</div></details>').join('');
$('presets').innerHTML=sets.map(([name,color],i)=>'<button data-preset="'+i+'" style="--chip:'+color+'"><i></i>'+name+'</button>').join('');
function createMusic(onState){
 const j='E.E.E...E.E.E...E.G.C.D.E.......F.F.F.F.F.E.E.EE',d='G..FE.D.C.D.E.C.DEFDE..DC.b.C...';
 const songs=[
 [72,30/114,8,j+'E.D.D.E.D...G...'+j+'G.G.F.D.C.......','CCCCFCGGCCCCFCGC'],
 [62,10/52,12,'G..AG.E.....G..AG.E.....d...d.B.....c...c.G.....A...A.c..BA.G..AG.E.....A...A.c..BA.G..AG.E.....d...d.f..dB.c.....e.....c.G.E.G..FD.C...........','CCGCFCFCGCGC'],
 [65,30/104,8,d+d+'D..EF.D.E..FG.D.EFG.ABc.B.A.G...'+'G..FE.D.C.D.E.C.AAAAG..FE.D.C...','CCGCCCGCGCGCCCFC']
 ];
 const chords={C:[0,4,7],F:[-7,-3,0],G:[-5,-1,2]},notes=[-1,0,2,4,5,7,9,11,12,14,16,17];
 let a,out,post,bus,input,index=-1,tick=0,next=0,timer,sleep,failed=false,enabled=false,paused=false,quiet=false,last='',wanted=-1;
 function status(){
  const s=!enabled?'已关闭':failed?'设备不支持':paused?'已暂停':quiet?'已静音':a&&a.state==='running'?'播放中':'待点按';
  if(s!==last)onState(last=s)
 }
 function ramp(g,v,t=.045){
  const k=g.gain,n=a.currentTime;
  if(k.cancelAndHoldAtTime)k.cancelAndHoldAtTime(n);else{let x=k.value;k.cancelScheduledValues(n);k.setValueAtTime(x,n)}
  k.linearRampToValueAtTime(v,n+t)
 }
 function boot(){
  a=new (window.AudioContext||window.webkitAudioContext)();
  out=a.createGain();out.gain.value=0;
  let c=a.createDynamicsCompressor();c.threshold.value=-16;c.knee.value=9;c.ratio.value=8;c.attack.value=.003;c.release.value=.15;
  let lim=a.createWaveShaper();lim.curve=Float32Array.from({length:513},(_,i)=>.68*Math.tanh((i-256)/174));
  post=a.createAnalyser();post.fftSize=2048;
  c.connect(lim);lim.connect(out);out.connect(post);post.connect(a.destination);a.onstatechange=status;
  return c
 }
 let compressor;
 function tone(f,start,dur,level,rise=.01,type='sine'){
  let o=a.createOscillator(),g=a.createGain();
  o.type=type;o.frequency.value=f;
  const p=g.gain;p.setValueAtTime(0,start);p.linearRampToValueAtTime(level,start+rise);
  p.exponentialRampToValueAtTime(.00002,start+dur);
  p.linearRampToValueAtTime(0,start+dur+.012);
  o.connect(g);g.connect(input);o.start(start);o.stop(start+dur+.02)
 }
 function play(){
  let [root,step,n,score,harmony]=songs[index],slow=index===1,round=index===2,now=a.currentTime;
  if(next<now) next=now+.018;
  while(next<now+.32){
   const t=next,bar=Math.floor(tick/n),k=tick%n,
   ch=chords[slow&&bar===10&&k<6?'C':(round&&bar%4===3&&k<4?'G':harmony[bar])],
   hz=m=>440*2**((root+m-69)/12);
   if(score[tick]!=='.'){
    let len=1;while(score[tick+len]==='.')len++;
    let f=hz(notes['bCDEFGABcdef'.indexOf(score[tick])]),v=(k===0?.178:k%2?.13:.151);
    tone(f,t,step*len*(slow?1.8:1.55)+.65,v,slow?.04:.012);
    tone(f*2.002,t,.43+step*.6,v*(slow?.13:.28));
    tone(f*3.017,t,.31,v*(round?.14:.064),.006);
   }
   if(!k){
    tone(hz(ch[0]-(slow?12:24)),t,step*n*1.52,.087,.033,'triangle');
    for(let i=0;i<3;i++)tone(hz(ch[i]-12),t+.016*i,step*n*1.96,.044,slow?.36:.14);
   }
   if(slow&&k%2===0)tone(hz(ch[[0,1,2,1,2,1][k/2]]-(k%6===4?0:12)),t,1.1,.035,.04);
   if(!slow&&k===4)tone(hz(ch[2]-24),t,step*4,.058,.022,'triangle');
   if(!slow&&(k===2||k===6)){
    if(round){for(let i=0;i<3;i++)tone(hz(ch[i]-12),t+i*.042,.65,.051,.018,'triangle')}
    else for(const i of [1,2])tone(hz(ch[i]-12),t,.58,.046,.026);
   }
   if(slow?!k&&bar%2===0:round?k===2||k===6:k%2===0||k===7){
    const v=slow?.0025:k%2?.002:.004;
    for(const f of [2993,3751,4895,6110])tone(f*(1+k*.004),t,.13+(f%7)*.018,v,.004)
   }
   next+=step;tick=(tick+1)%score.length;
  }
 }
 function tune(id){
  if(bus){
   const old=bus;ramp(old,0,.085);
   setTimeout(()=>old.disconnect(),160)
  }
  input=a.createGain();bus=a.createGain();bus.gain.value=0;
  const echo=a.createDelay(),mix=a.createGain();echo.delayTime.value=songs[id][1]*1.5;mix.gain.value=id===1?.18:.105;
  input.connect(echo);echo.connect(mix);mix.connect(bus);input.connect(bus);bus.connect(compressor);
  index=id;tick=0;next=a.currentTime+.095;ramp(bus,1,.22)
 }
 function sync(p,hold=false,gesture=false){
  enabled=!!p.music;paused=hold;quiet=!!p.muted||p.volume===0;
  if(!a&&enabled&&gesture&&!failed)try{compressor=boot()}catch{failed=true}
  if(!a||failed){status();return}
  clearTimeout(sleep);
  if(enabled&&!paused){
   if(index!==p.song)tune(p.song);
   if(!timer||a.state!=='running')a.resume().catch(status);
   if(!timer){play();timer=setInterval(play,80)}
  }else{
   clearInterval(timer);timer=0;
   sleep=setTimeout(()=>{if(!enabled||paused)a.suspend().catch(status)},Math.ceil(90+2048000/a.sampleRate))
  }
  let level=enabled&&!paused&&!quiet?p.volume/100:0;
  if(wanted!==level){ramp(out,level);wanted=level}
  status()
 }
 function cue(){
  if(enabled&&!paused&&!quiet&&a&&a.state==='running'&&input)
   for(let i=0;i<3;i++)tone([1046.5,1318.5,1568][i]*2**((songs[index][0]%12)/12),a.currentTime+.014+.06*i,.68,.029,.009)
 }
 return{sync,analyser:()=>post||null,cue}
}
function createScene(){
 const {sin,cos,min,max,PI,hypot}=Math,T=2*PI;
 let seed=120426;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const points=new Float32Array(14580*12);
 for(let i=0;i<points.length;i+=12){
  const y=rand()**.82,a=rand()*T,r=(.035+y*.965)*(rand()<.64?.70+.30*rand():Math.sqrt(rand()))*(.938+.068*cos(10*T*y));
  points[i]=r*cos(a);points[i+1]=r*sin(a);points[i+2]=y;
  points[i+3]=.78+1.27*rand();points[i+4]=.48+.52*rand();points[i+5]=T*rand();
  points[i+6]=rand()*.46;points[i+7]=rand()*1.4-.2;points[i+8]=rand()*1.37-.22;
  points[i+9]=rand()*T;points[i+10]=rand()*1.45+.5;points[i+11]=rand();
 }
 const pool=Array.from({length:3360},()=>({x:rand(),y:rand(),r:rand(),s:rand(),u:rand(),v:rand(),a:T*rand()}));
 const idles={},palettes=sets.map(([name,accent,c,d],k)=>k?[c,d,'#fff6f1',accent,d,c]:['#fff5e0','#ffe2a0','#d5efe9','#fff6ef','#edb6ab','#fbefbe']);
 function spot(color){
  if(idles[color])return idles[color];
  const el=document.createElement('canvas');el.width=el.height=96;
  const c=el.getContext('2d'),g=c.createRadialGradient(48,48,0,48,48,48);
  for(const [a,s] of [[0,'ff'],[.12,'bf'],[.32,'5d'],[.6,'19'],[1,'00']])g.addColorStop(a,color+s);
  c.fillStyle=g;c.fillRect(0,0,96,96);return idles[color]=el;
 }
 let skyCache,skyKey;
 let turn,coil,fall,flash,cycle,last,oldRate,baseCount,goal,fadeStart,live;
 function reset(){turn=coil=fall=cycle=0;last=0;flash=-20;oldRate=goal=-1;live=0}
 reset();
 function draw(c,L,p,t,dt,still,low,paused=false){
  const {w,h,small,tx,cy,th,rr}=L,[,accent,main,alt,centre,edge]=sets[p.theme],colors=palettes[p.theme];
  const settled=clamp((t-.1)/4.05),vis=clamp((t-2.75)/1.38),lit=p.light*(low?.0117:.01),grain=p.size*(low?.0115:.01);
  const gl=p.glow*.01*(low?.46:1),tw=p.twinkle*.01,D=hypot(w,h),fy=cy+th;
  const count=Math.round((small?4300:8100)*p.density*.01*(low?.55:1));
  if(!still&&t!==last){
   turn+=dt*p.spin*.0029;coil+=dt*p.ribbonSpeed*.0037;
   if(t>5.25)fall+=dt*p.snowSpeed*.01;
   if(t>7.25)cycle+=dt*p.fireworks/490;
   last=t;
  }
  if(goal!==count){baseCount=live;goal=count;fadeStart=t}
  if(still||paused||!baseCount)live=baseCount=goal;
  else live=baseCount+(goal-baseCount)*clamp((t-fadeStart)/.22);
  const ang=still?0:turn,A=cos(ang),B=sin(ang);
  function dot(x,y,s,a){
   if(a<=.007)return;
   c.globalAlpha=min(1,a);c.fillRect(x-s/2,y-s/2,s,s)
  }
  function halo(x,y,r,col,a,ry=r){
   if(r<=0||ry<=0||a<=.001)return;
   c.globalAlpha=min(1,a);c.drawImage(spot(col),x-r,y-ry,r*2,ry*2)
  }
  function glint(x,y,r,col,a){
   c.fillStyle=col;c.globalAlpha=clamp(a);c.beginPath();
   c.moveTo(x-r,y);c.lineTo(x-r*.11,y-r*.12);c.lineTo(x,y-r*1.35);c.lineTo(x+r*.11,y-r*.12);
   c.lineTo(x+r,y);c.lineTo(x+r*.11,y+r*.12);c.lineTo(x,y+r*1.35);c.lineTo(x-r*.11,y+r*.12);c.fill()
  }
  c.save();
  c.globalAlpha=1;c.globalCompositeOperation='source-over';
  const yg=cy+.50*th,key=[w,h,tx,cy,th,rr,p.theme,p.glow,low].join(',');
  const cached=settled===1&&vis===1;
  if(!cached||skyKey!==key){
   const out=c;
   if(cached){
    skyCache=skyCache||document.createElement('canvas');
    const k=min(1,430/max(w,h));
    skyCache.width=max(1,Math.ceil(w*k));skyCache.height=max(1,Math.ceil(h*k));
    c=skyCache.getContext('2d');c.scale(skyCache.width/w,skyCache.height/h);skyKey=key
   }
   const g=c.createRadialGradient(tx,yg,0,tx,yg,max(th*.89,D*.53));
   g.addColorStop(0,centre);g.addColorStop(.9,edge);g.addColorStop(1,edge);c.fillStyle=g;c.fillRect(0,0,w,h);
   halo(tx,cy+th*.68,th*.81,alt,settled*.066*gl);
   halo(tx,fy-rr*.08,rr*2.15,main,vis*(low?.21:.11)*gl,rr*1.49);
   halo(tx,fy+rr*.09,rr*2.25,main,vis*(low?.267:.135)*gl,rr*.21);
   c=out
  }
  if(cached)c.drawImage(skyCache,0,0,w,h);
  c.fillStyle='#dbf4f3';
  for(let i=0;i<(small?165:285);i++){
   const q=pool[1810+i],a=(.12+.50*q.u)*(.79+.20*tw*sin(.7*t+q.a)),x=w*q.x,y=h*q.y;
   dot(x,y,.6+q.r*1.5,a);
   if(i%27===0)glint(x,y,2+q.v*2,'#dbf4f3',a*.8)
  }
  const dust=(small?870:1680)*p.dust*.01*(low?.55:1);
  if(vis>0)for(let k=0;k<3;k++){
   c.fillStyle=colors[k];
   for(let i=k;i<dust;i+=3){
    const q=pool[i],a=q.a+t*.028,r=(.55+1.55*q.r)*rr,x=tx+cos(a)*r,y=fy+sin(a)*r*.23;
    const o=(.16+.52*q.s)*vis*(.77+.22*tw*sin(q.v*T+1.22*t));
    dot(x,y,.55+q.y*1.35,o);
    if(i%63===k&&q.s>.44){halo(x,y,6,main,.31*o*gl);glint(x,y,2.7,colors[k],o)}
   }
  }
  const thick=p.thick*.01,bright=vis*p.ribbonLight*.01,phase=still?0:coil;
  function ribbon(front){
   if(!p.ribbon||!vis)return;
   const n=Math.ceil((small?315:525)*max(1,p.turns/7)*(low?.71:1));
   c.beginPath();c.moveTo(tx,cy);
   for(let i=1;i<=n;i++){
    const u=i/n,theta=u*p.turns*T+phase,s=sin(theta),r=rr*u*1.013;
    const nx=tx+cos(theta)*r,ny=cy+th*u+s*r*.225;
    if((s>0)===front)c.lineTo(nx,ny);else c.moveTo(nx,ny);
    if(front&&s>.04&&i%3===0){
     c.fillStyle=colors[2];dot(nx,ny,(1.25+.8*thick)*(.72+.28*s),bright*(.58+.21*tw*sin(6*u+t+theta)));
     if(i%21===0)halo(nx,ny,7*thick,main,bright*gl*.46)
    }
   }
   c.lineJoin='round';
   if(front&&gl>.02){
    c.strokeStyle=main;
    if(!low){c.globalAlpha=clamp(.10*gl*bright);c.lineWidth=7*thick;c.stroke()}
    c.globalAlpha=clamp((low?.5:.24)*gl*bright);c.lineWidth=(low?3.7:3.12)*thick;c.stroke()
   }
   c.globalAlpha=clamp(bright*(front?.84:.25));c.lineWidth=thick*(front?1.38:.79);
   c.strokeStyle=front?main:alt;c.stroke();
   if(front){c.globalAlpha=clamp(bright*.73);c.lineWidth=.53*thick;c.strokeStyle='#fffcf0';c.stroke()}
  }
  ribbon(false);
  const N=min(Math.round(live),small?7740:14580);
  for(let k=0;k<6;k++){
   const col=colors[k];c.fillStyle=col;
   for(let i=k;i<N;i+=6){
    const j=i*12,q=points,x=q[j]*A-q[j+1]*B,z=q[j]*B+q[j+1]*A;
    let X=tx+x*rr,Y=cy+q[j+2]*th+z*rr*.25;
    const size=q[j+3]*grain*(1+.23*z);
    const pulse=.69+.31*tw*sin(1.5*t+q[j+5]),o=q[j+4]*pulse*lit*(.86+.15*z);
    let u=1;
    if(settled<1){
     const f=(1-clamp((settled-q[j+6])/(1-q[j+6])))**3;
     u=1-f;
     const a=q[j+9]+t*q[j+10],swirl=f*u*rr*.9,dx=(q[j+7]*w-X)*f,dy=(q[j+8]*h-Y)*f;
     X+=dx+cos(a)*swirl;Y+=dy+sin(a)*swirl*.64;
     if(q[j+3]>1.6&&u>.2&&f>.12&&!low){
      c.globalAlpha=clamp(o*.32);c.strokeStyle=col;c.lineWidth=.69;c.beginPath();c.moveTo(X,Y);c.lineTo(X+dx*.036,Y+dy*.036);c.stroke()
     }
    }
    if(q[j+11]>(low?.98:.935)&&z>-.15){
     halo(X,Y,7*grain,col,o*gl*.28*u);
     if(q[j+11]>.992&&pulse>.7)glint(X,Y,3.8*grain,col,o*vis)
    }
    dot(X,Y,size*(.8+.2*u),o*(.33+.63*u))
   }
  }
  ribbon(true);
  if(vis>0)for(let i=0;i<p.balls;i++){
   const y=.15+(i+.5)*.81/p.balls,a=i*2.39996+ang,s=sin(a),x=tx+cos(a)*rr*y*.96,Y=cy+y*th+s*rr*y*.22;
   const col=colors[(i+1)%6],r=(i%8===0?2.54:1.75)*p.ballSize*.01,o=vis*(s>0?1:.64)*(.78+.18*tw*sin(t*1.45+i*1.7));
   halo(x,Y,6*r,col,o*.53*gl);c.fillStyle=col;c.globalAlpha=clamp(o);
   c.beginPath();c.arc(x,Y,r,0,T);c.fill();
   c.fillStyle='#fffef4';dot(x-r*.24,Y-r*.31,r*.72,o);
   if(i%8===0)glint(x,Y,3.2*r,'#fff7e3',o*.94)
  }
  if(vis>0){
   const y=cy-4,z=p.topSize*.01,a=vis*p.topLight*.01*(.92+.135*p.topPulse*.01*sin(t*2.1)),r=p.rays*.01;
   halo(tx,y,64*z,main,a*.62*gl);halo(tx,y,25*z,main,a*.8);
   c.save();c.translate(tx,y);c.scale(z,z);c.fillStyle=main;
   if(r>0)for(let i=0;i<8;i++){
    c.rotate(T/8);
    const cap=max(6,(y-(L.vertical&&L.mode==='card'?59:6))*.5);
    const len=min((i%2===0?15:i%4===1?32:25)*(.8+.2*z),i%4===1?w*.16:cap)*r/z;
    c.globalAlpha=clamp(a*.88);c.beginPath();c.moveTo(-.89,0);c.lineTo(0,-len);c.lineTo(.89,0);c.fill()
   }
   glint(0,0,11,main,a);glint(0,0,7,'#fffdf2',a);
   halo(0,0,9,'#ffffff',a);c.restore();
  }
  if(!still&&p.power>0){
   const d=t-max(4.15,flash);
   if(d>=0&&d<2.15){
    const force=p.power*.01,origin=cy+.61*th,k=1-(1-clamp(d/2.1))**2,rad=.82*D*k*(.75+.25*force);
    c.globalAlpha=clamp(force*.38*(1-clamp(d/1.6))**2);c.strokeStyle=main;c.lineWidth=1.4;
    c.beginPath();c.arc(tx,origin,rad,0,T);c.stroke();
    if(!low&&gl>0){c.lineWidth=9;c.globalAlpha=clamp(.065*gl*force*(1-clamp(d/.82)));c.stroke()}
    if(d<.38)halo(tx,origin,th*1.5,main,min(.74,.68*force)*(1-d/.38));
    const time=D*(1-(1-d/2.15)**2.3)*(.72+.28*force);
    for(let i=0;i<(small?640:1240)*force*(low?.6:1);i++){
     const q=pool[i],r=time*(.23+q.r*.81);
     const dx=cos(q.a)*r,dy=sin(q.a)*r,col=colors[i%6];
     if(!low&&i%8===0&&d<.82){
      c.globalAlpha=clamp(.48*force*(1-d/.82));c.strokeStyle=col;c.lineWidth=.85;
      c.beginPath();c.moveTo(tx+dx,origin+dy);c.lineTo(tx+dx*.945,origin+dy*.945);c.stroke()
     }
     c.fillStyle=col;dot(tx+dx,origin+dy,.65+q.u*1.95,(1-d/2.15)**(.84+.86*q.s)*min(1,force))
    }
   }
  }
  if(t>5.25&&p.snowAmount){
   const drift=still?0:fall,ramp=clamp((t-5.25)/1.6);
   c.fillStyle='#f0fbff';
   for(let i=0;i<(small?68:115)*p.snowAmount*.01;i++){
    const q=pool[2600+i],x=(q.x*w+sin(q.a+drift*.54)*14+w)%w,y=(q.y*h+(8+19*q.u)*drift)%(h+8)-4;
    dot(x,y,.7+1.8*q.r,ramp*(.31+.31*q.r));
    if(q.r>.93&&!low)halo(x,y,5,'#ffffff',ramp*.19*gl)
   }
  }
  if(t>7.25&&p.fireworks&&!still){
   if(oldRate>=0&&p.fireworks!==oldRate)cycle=Math.ceil(cycle)+.0001;
   const m=Math.floor(cycle);
   for(let j=m;j>=max(m-1,0);j--){
    const b=(cycle-j)*490/p.fireworks;if(b>=3.5)continue;
    const q=pool[100+j%500],x=small?(j%2?.81:.19)*w:clamp(tx+(j%2?1:-1)*rr*1.41,.462*w,.9*w);
    const y=h*(.14+.24*q.y),col=j%3===0?accent:j%3===1?alt:colors[4],r=min(w,h)*(.10+.09*q.r);
    c.fillStyle=col;
    if(b<.47){const Y=y+(1-b/.47)*h*.33;dot(x,Y,2,.8);halo(x,Y,8,col,.52*gl);continue}
    const u=(b-.47)/3.03,e=1-(1-u)**2.6;
    halo(x,y,r*.6,col,(1-u)**4*.57*gl);
    c.strokeStyle=col;c.lineWidth=.72;c.beginPath();
    for(let i=0;i<(small?44:70);i++){
     const z=pool[(j%9)*180+i],a=T*z.u,dx=cos(a)*r*(.37+.63*z.r),dy=sin(a)*r*(.37+.63*z.r);
     const X=x+dx*e,Y=y+dy*e+u*u*31;
     c.moveTo(X,Y);c.lineTo(X-dx*.074,Y-dy*.074-2);dot(X,Y,1.52,(1-u)*(.48+.38*z.x))
    }
    c.globalAlpha=(1-u)*.55;c.stroke()
   }
  }
  oldRate=p.fireworks;c.restore()
 }
 return {draw,reset,previewBurst(){flash=last}}
}
const scene=createScene(),ctx=sky.getContext('2d',{alpha:false});
let layout,letter,t=0,last=0,raf=0,low=false,prevPhase='',perfMS=0,frames=0,slowTime=0;
function geometry(w,h,mode,dpr){
 const small=w<730&&h>w*1.07, tiny=mode==='tray', center=mode==='free'||tiny;
 const extra=small&&!center?clamp((params.message.length-42)/115+(params.title.length-26)/80,0,1):0;
 let base=Math.min(h*(center?.675:small?.444-.093*extra:.655),w*(center?1.08:small?.885:.54));
 const headline=small&&!center?Math.min(89,h*.16):0;
 if(small&&!center)base=Math.max(1,Math.min(base,(h-headline-(168+extra*49))/(1.15+.09)));
 const th=base*params.height/100;
 const rr=Math.min(base*.345*params.width/100,w*(small||center?.432:.247));
 const tx=w*(center||small?.5:.694),cy=Math.max(headline,(center?h*.485:small?h*(.36-.04*extra):h*.48)-th/2);
 return {w,h,small:small||w<=720||tiny,tx,cy,th,rr,mode,dpr,vertical:small};
}
function typeset(l){
 if(l.mode!=='card')return null;
 const {w,h,vertical:v,dpr,cy,th,rr,tx}=l;
 const tall=h>500;
 const left=v?.062*w:w*.071, area=v?w-left*2:Math.min(w*.38,tx-rr*.96-left);
 const available=v?Math.max(62,h-82-(cy+th+rr*.19)):Math.max(80,h-(tall?206:105));
 const standard=params.title===defaults.title;
 const serif='"Georgia","Times New Roman","Songti SC","Noto Serif CJK SC",serif';
 const sans='"PingFang SC","Microsoft YaHei",system-ui,sans-serif';
 const a=document.createElement('canvas'),c=a.getContext('2d');
 function fit(s,maxW,size,face,italic,tracking,rows,limit){
  let lines,lh;
  const source=s.replace(/\n{3,}/g,'\n\n');
  let chars=Array.from(source),hard=source.includes('\n');
  do{
   c.font=(italic?'italic ':'')+size+'px '+face;
   c.letterSpacing=tracking*size+'px';
   lines=[];let line='';
   for(const ch of chars){
    if(ch==='\n'||c.measureText(line+ch).width>maxW){
     if(!line&&ch!=='\n')continue;
     lines.push(line.trimEnd());line='';
    }
    if(ch!=='\n'&&(line||ch!==' '))line+=ch;
   }
   if(line)lines.push(line);
   lh=size*(face===sans?1.59:standard?1.02:1.2);
   if(lines.length<=rows&&lines.length*lh<=limit)break;
   if(hard&&(lines.length>rows*1.5||size<=11)){
    chars=Array.from(source.replace(/\s*\n\s*/g,' '));hard=false;continue;
   }
   if(size<=8)break;
   size-=1;
  }while(size>0);
  return {lines,lh,font:c.font,spacing:tracking*size+'px',height:lines.length*lh};
 }
 const label=available>(v?132:224)&&params.message.length<90&&params.title.length<=32;
 const eyebrow=label?(v?23:34):0;
 const gap=v?10:Math.min(26,h*.033);
 const budget=available-eyebrow-gap;
 const one=standard&&!v?'Merry\nChristmas':params.title;
 const title=fit(one,area*.986,Math.floor(standard?Math.min(v?w*.119:w*.093,h*(v?.068:.136)):Math.min(v?w*.088:w*.059,h*.099)),serif,standard,standard?-.048:0,standard?(v?1:2):4,budget*(params.message.length>80?.4:.68));
 const greeting=fit(params.message,area,Math.round(v?clamp(w*.041,14,20):clamp(w*.0165,15,21)),sans,false,.018,12,Math.max(18,budget-title.height));
 const total=eyebrow+title.height+gap+greeting.height;
 const start=v?Math.max(cy+th+rr*.15,(h-80+cy+th+rr*.15-total)/2):h*.5-total/2;
 const pad=18;
 a.width=Math.ceil((area+2*pad)*dpr);a.height=Math.ceil((total+2*pad)*dpr);
 c.scale(dpr,dpr);c.translate(pad,pad);
 c.textBaseline='middle';c.textAlign=v?'center':'left';
 const x=v?area*.5:0;
 c.shadowColor='#0309106b';c.shadowBlur=6*dpr;
 let y=0;
 if(label){
  c.font='500 '+(v?10:clamp(w*.010,10,13))+'px system-ui';c.fillStyle=sets[params.theme][1];
  c.letterSpacing='.21em';
  c.fillText('A WISH IN STARLIGHT',x,7,area);
  y=eyebrow;
 }
 function draw(block,color){
  c.fillStyle=color;c.font=block.font;c.letterSpacing=block.spacing;
  for(const s of block.lines){c.fillText(s,x,y+block.lh*.5,area);y+=block.lh}
 }
 const ink=c.createLinearGradient(0,y,0,y+title.height*1.12);
 ink.addColorStop(0,'#fff9ed');ink.addColorStop(1,sets[params.theme][2]);
 draw(title,ink);y+=gap;
 draw(greeting,'#e3ece6');
 return {a,left:left-pad,top:start-pad,width:a.width/dpr,height:a.height/dpr};
}
function paint(c,l,b,dt){
 c.save();c.setTransform(l.dpr,0,0,l.dpr,0,0);
 scene.draw(c,l,params,t,dt,reduce.matches,low,paused);
 c.restore();
 if(b&&t>=5.35){
  c.save();c.setTransform(l.dpr,0,0,l.dpr,0,0);
  c.globalAlpha=clamp((t-5.35)/1.28);
  c.drawImage(b.a,b.left,b.top+(1-c.globalAlpha)*12,b.width,b.height);
  c.restore();
 }
}
function resize(){
 const w=stage.clientWidth||1,h=stage.clientHeight||1,dpr=Math.min(window.devicePixelRatio||1,low?1.15:w<=768?1.65:1.75);
 const mode=preview?'free':(!desktop.matches&&!panel.hidden)?'tray':'card';
 layout=geometry(w,h,mode,dpr);
 if(sky.width!==Math.round(w*dpr)||sky.height!==Math.round(h*dpr)){
  sky.width=Math.round(w*dpr);sky.height=Math.round(h*dpr);
 }
 letter=typeset(layout);repaint();
}
function repaint(){
 if(layout&&!document.hidden)paint(ctx,layout,letter,0);
}
function phase(){
 const p=t<4.15?'gather':t<5.35?'burst':'revealed';
 if(stage.dataset.phase!==p)stage.dataset.phase=p;
 const label=paused?'画面已暂停':reduce.matches?'静态雪景':p==='gather'?'星光正在汇聚':p==='burst'?'星树点亮':'雪夜来信已送达';
 if(prevPhase!==label){prevPhase=label;$('phase').textContent=label}
}
function frame(now){
 raf=0;
 if(paused||document.hidden||reduce.matches)return;
 const elapsed=last?Math.max(0,now-last):0;
 const dt=elapsed/1000;last=now;t+=dt;
 if(t-dt<4.15&&t>=4.15&&params.power>0)music.cue();
 phase();paint(ctx,layout,letter,dt);
 if(!low&&elapsed>0){
  perfMS+=elapsed;frames++;
  if(perfMS>=950){
   slowTime=frames*1000/perfMS<26?slowTime+perfMS:0;frames=0;perfMS=0;
   if(slowTime>1800){
    low=true;$('quality').textContent='已开启流畅模式 · 适当减少粒子与光晕';$('quality').hidden=false;
    resize();
   }
  }
 }
 raf=requestAnimationFrame(frame);
}
function schedule(){
 cancelAnimationFrame(raf);raf=last=frames=perfMS=slowTime=0;
 phase();repaint();
 if(!paused&&!document.hidden&&!reduce.matches)raf=requestAnimationFrame(frame);
}
function replay(){
 t=reduce.matches?19:0;scene.reset();paused=false;syncPlayback();schedule();
 if(reduce.matches)toast('已依系统偏好显示静态雪景');
}
let voice='',burstJob=0,lastFocus=null;
const music=createMusic(label=>{voice=label;musicButtons()});
function button(key,pic,text,show){
 const el=$(key);
 el.title=text;el.setAttribute('aria-label',text);
 el.innerHTML=icon(pic)+(show?text:'');
}
function musicButtons(){
 const live=voice==='播放中',off=!params.music,quiet=params.muted||!params.volume;
 $('playing').textContent=voice;
 $('status').textContent=off?'音乐已关闭':voice;
 $('current').textContent=tracks[params.song];
 $('play').dataset.on=live;
 button('play',live?'pause':'play',live?'暂停音乐':'播放音乐');
 const action=off?'开启音乐':quiet?'取消静音':'静音';
 for(const id of ['mute','silence'])button(id,off||quiet?'soundOff':'sound',action,id==='silence');
}
function syncPlayback(gesture=false){
 body.classList.toggle('paused',paused);
 for(const id of ['pause','hold'])button(id,paused?'play':'pause',paused?'继续':'暂停',id==='hold');
 music.sync(params,paused||document.hidden,gesture);
 musicButtons();
}
function value(k){
 const [,a,b,,,unit='%']=specs[k],v=params[k],el=$(k);
 el.value=v;el.style.setProperty('--progress',((v-a)/(b-a)*100)+'%');
 const label=v+unit;el.setAttribute('aria-valuetext',label);$('out-'+k).value=label;
}
function textUpdate(){
 const {title,message}=card(params);
 $('headline').textContent=title;$('wish').textContent=message;
 document.title=title===defaults.title?'雪夜来信 · A Christmas Wish':title+' · 雪夜来信';
}
function syncUI(){
 for(const k of keys)value(k);
 for(const k of ['ribbon','music'])$(k).checked=params[k];
 $('snow').checked=params.snowAmount>0;
 if(params.snowAmount)snowMemory=params.snowAmount;
 for(const k of ['title','message','song'])$(k).value=params[k];
 body.style.setProperty('--a',sets[params.theme][1]);
 document.querySelectorAll('[data-preset]').forEach(n=>n.setAttribute('aria-pressed',+n.dataset.preset===params.theme));
 textUpdate();syncPlayback();
}
function display(open,focus=false){
 body.classList.toggle('open',open);panel.hidden=!open;
 $('toggle').setAttribute('aria-expanded',open);
 stage.inert=false;
 if(focus)(open?$('close'):$('toggle')).focus({preventScroll:true});
 resize();
}
function jump(section){
 display(true);
 const target=$('g-'+section);
 target.open=true;
 if(innerHeight>500)scrollBox.scrollTop+=target.getBoundingClientRect().top-scrollBox.getBoundingClientRect().top;
 else panel.scrollTop+=target.getBoundingClientRect().top-panel.getBoundingClientRect().top;
 target.querySelector('summary').focus({preventScroll:true});
}
function screen(on){
 if(on){lastFocus=document.activeElement;preview=true;body.classList.add('clean');$('toast').hidden=true;stage.inert=false;panel.hidden=true;sky.tabIndex=0;sky.focus()}
 else{preview=false;body.classList.remove('clean');sky.removeAttribute('tabindex');display(body.classList.contains('open'));lastFocus?.focus?.({preventScroll:true});return}
 resize();
}
function tweak(k){
 value(k);
 if(k==='volume')music.sync(params,paused||document.hidden,true);
 else if(k==='snowAmount'){
  $('snow').checked=!!params.snowAmount;
  if(params.snowAmount)snowMemory=params.snowAmount;
 }else if(k==='power'&&t>=5.35&&!reduce.matches){
  clearTimeout(burstJob);
  if(!paused&&params.power)burstJob=setTimeout(()=>{if(!paused&&t>=5.35)scene.previewBurst()},110);
 }
 if(k==='height'||k==='width')resize();
 else if(paused||reduce.matches)repaint();
 dirty();
}
for(const k of keys)$(k).oninput=()=>{params[k]=snap(k,+$(k).value);tweak(k)};
$('snow').onchange=()=>{params.snowAmount=$('snow').checked?snowMemory:0;tweak('snowAmount')};
$('ribbon').onchange=()=>{params.ribbon=$('ribbon').checked;repaint();dirty()};
for(const k of ['title','message']){
 $(k).oninput=()=>{params[k]=card({[k]:$(k).value})[k];textUpdate();resize();dirty()};
 $(k).onblur=()=>{$(k).value=params[k]};
}
function applyPreset(i,random=false){
 const selected={...defaults,...sets[i][6]};
 for(const k of keys){
  if(k==='volume')continue;
  const x=selected[k],jitter=1+(Math.random()-.5)*.6;
  params[k]=snap(k,random?x*jitter:x);
 }
 params.ribbon=true;params.theme=i;
 syncUI();resize();dirty();
}
$('presets').onclick=e=>{const target=e.target.closest('button');if(target)applyPreset(+target.dataset.preset)};
$('random').onclick=()=>applyPreset((params.theme+1+Math.floor(Math.random()*4))%5,true);
$('reset').onclick=()=>{
 clearTimeout(saveJob);saveJob=0;removeHash();Object.assign(params,defaults);snowMemory=100;
 try{localStorage.removeItem(STORAGE);localStorage.removeItem(LEGACY);$('saved').textContent='已恢复默认'}
 catch{$('saved').textContent='仅本页恢复默认'}
 syncUI();resize();
};
$('toggle').onclick=()=>display(true,true);
$('close').onclick=()=>display(false,true);
$('done').onclick=()=>{if(!desktop.matches)display(false,true);else{$('g-card').open=false;$('edit').focus()}};
$('edit').onclick=()=>jump('card');
$('tune').onclick=()=>jump('note');
$('clear').onclick=$('preview').onclick=()=>screen(true);
sky.onclick=()=>{if(preview)screen(false);else if(!desktop.matches&&!panel.hidden)display(false,true)};
$('pause').onclick=$('hold').onclick=()=>{paused=!paused;syncPlayback(true);schedule()};
$('replay').onclick=$('again').onclick=replay;
function audioChange(resume=false){
 $('music').checked=params.music;value('volume');
 if(resume&&paused&&params.music){paused=false;schedule()}
 syncPlayback(true);dirty();
}
function enable(){
 params.music=true;params.muted=false;
 if(!params.volume)params.volume=defaults.volume;
}
$('play').onclick=()=>{if(voice==='播放中')params.music=false;else enable();audioChange(true)};
$('music').onchange=()=>{if($('music').checked)enable();else params.music=false;audioChange()};
$('mute').onclick=$('silence').onclick=()=>{
 if(!params.music||params.muted||!params.volume)enable();else params.muted=true;
 $('music').checked=params.music;value('volume');syncPlayback(true);dirty();
};
$('song').onchange=()=>{params.song=+$('song').value;music.sync(params,paused||document.hidden,true);musicButtons();dirty()};
document.addEventListener('click',e=>{
 if(params.music&&!reduce.matches&&e.isTrusted&&voice==='待点按')music.sync(params,paused||document.hidden,true);
});
addEventListener('keydown',e=>{
 if($('fallback').open)return;
 if(preview&&(e.key==='Escape'||e.key==='Enter'||e.key===' ')){e.preventDefault();screen(false)}
 else if(e.key==='Escape'&&!panel.hidden)display(false,true);
});
let drag=null;
$('handle').onpointerdown=e=>{
 if(desktop.matches||e.target.closest('button'))return;
 drag=e.clientY;$('handle').setPointerCapture(e.pointerId)
};
$('handle').onpointermove=e=>{if(drag!==null)panel.style.transform='translateY('+Math.max(0,e.clientY-drag)+'px)'};
$('handle').onpointerup=$('handle').onpointercancel=e=>{
 if(drag===null)return;
 panel.style.transform='';
 if(e.type==='pointerup'&&e.clientY-drag>56)display(false,true);
 drag=null;
};
function fallback(text,url,image){
 $('hint').textContent=text;$('url').hidden=image;$('image').hidden=!image;
 if(image)$('image').src=url;else $('url').value=url;
 $('fallback').showModal();if(!image)$('url').select();
}
$('back').onclick=()=>$('fallback').close();
$('share').onclick=async()=>{
 const url=new URL(location.href);url.search='';
 url.hash=new URLSearchParams({wish:JSON.stringify(card(params)),p:encode(params)}).toString();
 try{await navigator.clipboard.writeText(url.href);toast('已复制链接，包含祝福与全部设置')}
 catch{fallback('链接中含祝福与全部设置，请手动复制。',url.href,false)}
};
$('save').onclick=()=>{
 const full=!desktop.matches&&!panel.hidden;
 const w=layout.w,h=full?body.clientHeight:layout.h;
 const d=Math.min(2,3400/Math.max(w,h)),out=document.createElement('canvas');
 out.width=Math.round(w*d);out.height=Math.round(h*d);
 const l=geometry(w,h,'card',d);
 paint(out.getContext('2d',{alpha:false}),l,typeset(l),0);
 out.toBlob(blob=>{
  if(!blob){toast('无法保存图片，请稍后重试');return}
  const a=document.createElement('a'),u=URL.createObjectURL(blob);
  a.href=u;a.download='雪夜来信.png';
  if(!('download'in a)||(/iPhone|iPad/.test(navigator.userAgent)&&!window.chrome)){
   fallback('长按图片即可保存。',u,true);
   $('fallback').onclose=()=>URL.revokeObjectURL(u);
  }else{
   body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
   toast('已生成 PNG 图片');
  }
 },'image/png');
};
addEventListener('hashchange',()=>{
 if(saveJob)persist();
 Object.assign(params,read());if(shared)$('saved').textContent='来自分享链接';syncUI();resize();
});
function onChange(m,fn){if(m.addEventListener)m.addEventListener('change',fn);else m.addListener(fn)}
onChange(desktop,()=>{if(!preview)display(desktop.matches)});
onChange(reduce,()=>{t=reduce.matches?19:5.36;scene.reset();schedule()});
addEventListener('resize',resize);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&saveJob)persist();syncPlayback();schedule();
});
addEventListener('pagehide',()=>{if(saveJob)persist()});
if(shared)$('saved').textContent='来自分享链接';
t=reduce.matches?19:0;syncUI();display(desktop.matches);schedule();
})();
