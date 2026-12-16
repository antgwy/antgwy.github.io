/* A presentation is a read-only snapshot of a caller-authorized set. No writes to albums. */
(()=>{
'use strict';
const orders=Object.freeze({custom:'自定义顺序',taken_asc:'拍摄时间 · 从早到晚',taken_desc:'拍摄时间 · 从晚到早',uploaded:'上传时间 · 最新在前',title:'标题',random:'随机'});
const validOrder=k=>Object.hasOwn(orders,k);
const seedOk=s=>typeof s==='string'&&/^[a-zA-Z0-9._-]{1,48}$/.test(s);
const newSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase().padStart(6,'0');
const byId=(a,b)=>a.id===b.id?0:a.id<b.id?-1:1;
const rank=i=>Number(i.sort_order)||0;
const collator=new Intl.Collator('zh-CN',{numeric:true});
function stamp(s){
 if(!s)return NaN;
 const t=String(s).trim().replace(/^(\d{4}):(\d\d):(\d\d)/,'$1-$2-$3').replace(' ','T');
 return Date.parse(/^\d{4}-\d\d-\d\dT[\d:.]+$/.test(t)?t+'Z':t)
}
function sorted(items,order,seed='1'){
 const a=items.slice();
 if(order==='random'){
  // FNV-1a + Mulberry32 Fisher-Yates. Canonical ID order, not the gallery's current sort.
  a.sort(byId);
  let state=2166136261;
  for(const ch of String(seed))state=Math.imul(state^ch.charCodeAt(0),16777619);
  for(let i=a.length-1;i>0;i--){
   let t=state=(state+0x6d2b79f5)|0;
   t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);
   const j=Math.floor(((t^t>>>14)>>>0)/4294967296*(i+1));
   [a[i],a[j]]=[a[j],a[i]]
  }
  return a
 }
 const stable=(x,y)=>rank(x)-rank(y)||byId(x,y);
 if(order==='title')return a.sort((x,y)=>collator.compare(x.title||'未命名照片',y.title||'未命名照片')||stable(x,y));
 if(['taken_asc','taken_desc','uploaded'].includes(order)){
  const key=order==='uploaded'?'created_at':'taken_at',sign=order==='taken_asc'?1:-1;
  const times=new Map(a.map(x=>[x,stamp(x[key])]));
  return a.sort((x,y)=>{
   const l=times.get(x),r=times.get(y);
   return Number(isNaN(l))-Number(isNaN(r))||sign*(l-r)||stable(x,y)
  })
 }
 return a.sort(stable)
}
const key='antgwy.gallery.presentation.v1';
const defaults={seconds:5,captions:true,pages:true,transition:'fade',loop:'off',end:'stop',order:'custom',seed:'',track:'',audioMode:'single',volume:32,muted:false,sync:'fixed'};
const pick=(v,min,max,fallback)=>Number.isInteger(v)&&v>=min&&v<=max?v:fallback;
function read(){
 const p={...defaults};
 try{
  const x=JSON.parse(localStorage.getItem(key));
  if(!x||typeof x!=='object')return p;
  for(const k of ['captions','pages','muted'])if(typeof x[k]==='boolean')p[k]=x[k];
  for(const [k,v] of Object.entries({transition:['fade','slide','ken','none'],loop:['off','all','one'],end:['stop','home','exit'],audioMode:['single','list','shuffle'],sync:['fixed','song']}))if(v.includes(x[k]))p[k]=x[k];
  if(validOrder(x.order))p.order=x.order;
  if(seedOk(x.seed))p.seed=x.seed;
  if(typeof x.track==='string'&&x.track.length<=128)p.track=x.track;
  p.seconds=pick(x.seconds,2,30,5);p.volume=pick(x.volume,0,100,32)
 }catch{}
 return p
}
const glyphs={
 prev:'M16 5l-7 7 7 7',next:'M8 5l7 7-7 7',play:'M7 4v16l13-8z',pause:'M8 5v14M16 5v14',
 music:'M9 17V6l12-3v12M9 17a3 3 0 1 1-3-3h3M21 15a3 3 0 1 1-3-3h3M9 10l12-3',
 options:'M3 7h3m5 0h10M3 17h10m5 0h3M6 4v6h5V4zM13 14v6h5v-6z',
 share:'M12 15V3m-5 5 5-5 5 5M4 13v7h16v-7',
 exit:'M5 5l14 14M19 5 5 19',help:'M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.2M12 2a10 10 0 1 0 .01 0',
 strip:'M2 5h8v6H2zM14 5h8v6h-8zM2 15h8v5H2zM14 15h8v5h-8z'
};
const icon=k=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+glyphs[k]+'"/></svg>';
const btn=(k,label,g=k)=>'<button type="button" data-ppt="'+k+'" title="'+label+'" aria-label="'+label+'">'+icon(g)+'</button>';
const row=(k,label)=>'<label>'+label+'<select data-ppt="'+k+'"></select></label>';
const jump=(k,label)=>'<button type="button" data-ppt="'+k+'">'+label+'</button>';
// Only static strings enter the template. Photo, album & song metadata always use textContent.
const markup=`
<div data-ppt="picture" class="ps-stage" aria-label="照片，点击左右两侧翻页"></div>
<div class="ps-loading" data-ppt="loading">正在载入…</div>
<div class="ps-error" data-ppt="failure" hidden>这张照片暂时无法显示。${jump('retry','重试')}</div>
<div class="ps-top ps-ui">
 <div class="ps-heading"><span data-ppt="name"></span><b data-ppt="page"></b></div>
 ${btn('share','复制演示链接')}${btn('help','快捷键与手势')}${btn('exit','退出演示')}
</div>
<div class="ps-base">
 <div class="ps-caption" data-ppt="caption" aria-live="polite"><strong data-ppt="title"></strong><p data-ppt="desc"></p></div>
 <div class="ps-ui ps-controls">
  <div class="ps-time"><span data-ppt="info"></span><span data-ppt="remaining"></span></div>
  <div class="ps-line"><div data-ppt="progress"></div></div>
  <div class="ps-keys">
   ${btn('strip','缩略图')}${btn('prev','上一张')}${btn('play','暂停','pause')}${btn('next','下一张')}${btn('music','背景音乐')}${btn('options','演示选项')}
  </div>
  <div class="ps-rail" role="group" aria-label="缩略图导航" data-ppt="rail" hidden></div>
 </div>
</div>
<div class="ps-alert" data-ppt="notice" role="status" hidden></div>
<div class="ps-shade" data-ppt="shade" hidden>
 <section class="ps-sheet" aria-label="演示设置">
  <header><strong data-ppt="heading"></strong>${btn('close','关闭面板','exit')}</header>
  <div class="ps-scroll" data-ppt="scroll">
   <div data-ppt="prefs">
    ${row('order','播放顺序')}
    <div data-ppt="seedBox" hidden><label>随机种子<input type="text" data-ppt="seed" autocomplete="off" maxlength="48" spellcheck="false"></label>
     <div class="ps-actions">${jump('apply','应用种子')}${jump('shuffle','换一个')}</div>
     <small>1–48 位英数字、点、横线或下划线。相同照片和种子，顺序相同。</small></div>
    <small data-ppt="orderHint"></small>
    ${row('transition','转场')}
    <label>每页时长<select data-ppt="seconds"></select></label>
    ${row('loop','循环')}${row('end','播完后')}
    <div class="ps-actions">${jump('captions','标题和描述')}${jump('pages','页码')}</div>
    ${jump('goMusic','背景音乐与同步 ›')}
   </div>
   <div data-ppt="sounds" hidden>
    ${row('track','曲目')}
    <small data-ppt="now"></small>
    ${row('audioMode','音乐播放')}
    <div class="ps-actions">${jump('mute','静音')}${jump('nextTrack','下一首')}</div>
    <label><span data-ppt="level"></span><input type="range" min="0" max="100" step="1" data-ppt="volume"></label>
    ${row('sync','翻页同步')}
    <small data-ppt="timing"></small>
    ${jump('goOptions','演示选项 ›')}
   </div>
   <div data-ppt="tips" hidden>
    <p>← / PageUp　上一张</p><p>→ / 空格 / PageDown　下一张</p><p>Home / End　首张 / 末张</p>
    <p>P　暂停或继续　　?　帮助</p><p>Esc　退出面板或演示</p>
    <p>轻触两侧或左右滑动翻页。轻触中央唤出或收起控件；点左下角四格图标直接跳页。</p>
    <p>横屏观看更适合宽幅照片。演示调整只保存在本机，不改变站长设置。</p>
   </div>
  </div>
 </section>
</div>`;
let live;
function open(ctx){
 if(!Array.isArray(ctx.images)||!ctx.images.length)return false;
 live?.close();
 const {images,album,admin=false,publicIds,shared=false}=ctx;
 const prefs=read(), p={...prefs};
 if(admin)p.track='';
 p.order=[ctx.order,album?.show_order,p.order].find(validOrder)||'custom';
 p.seed=[ctx.seed,album?.show_seed,p.seed].find(seedOk)||newSeed();
 let list=sorted(images,p.order,p.seed),n=pick(ctx.page,1,list.length,1)-1;
 const tracks=ctx.tracks||[],choices=[...(window.GalleryMusic?.builtins||[]),...tracks];
 const available=id=>id==='off'||id==='none'||choices.some(t=>t.id===id);
 const defaultTrack=[album?.bgm_id,ctx.bgm_id,'builtin:1'].find(available)||'off';
 const playlist=(album?.bgm_list?.length?album.bgm_list:ctx.bgm_list)||[];
 const currentTrack=()=>p.track&&available(p.track)?p.track:defaultTrack;
 const saved={x:scrollX,y:scrollY,focus:document.activeElement,html:document.documentElement.style.overflow,body:document.body.style.overflow};
 const el=document.createElement('section');
 el.id='ppt';el.tabIndex=-1;el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','全屏演示');
 el.innerHTML=markup;
 const $=k=>el.querySelector('[data-ppt="'+k+'"]');
 const stage=$('picture'),rail=$('rail'),bar=$('progress'),remain=$('remaining'),sheet=$('shade');
 let done=false,ownFS=false,panel='',idle,notice,raf,stamp0=0,elapsed=0,playing=!shared,finished=false;
 let pending=true,layer,ken,preload,serial=0,gesture,started=false,transport,sound={};
 const visible=()=>!el.classList.contains('ps-idle');
 function say(msg,ms=2300){
  clearTimeout(notice);$('notice').textContent=msg;$('notice').hidden=false;
  notice=setTimeout(()=>$('notice').hidden=true,ms)
 }
 function idleSoon(){
  clearTimeout(idle);
  if(!panel&&playing&&rail.hidden)idle=setTimeout(()=>{
   if(!el.matches(':focus-within')||!el.querySelector('button:focus-visible'))el.classList.add('ps-idle')
  },2800)
 }
 function wake(){el.classList.remove('ps-idle');idleSoon()}
 function persist(...keys){
  if(admin)return;
  for(const k of keys)prefs[k]=p[k];
  try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}
 }
 function options(k,map){
  $(k).replaceChildren(...Object.entries(map).map(([v,name])=>new Option(name,v)));$(k).value=p[k]
 }
 options('order',orders);
 options('transition',{fade:'淡入淡出',slide:'滑动',ken:'缓缓推近 · Ken Burns',none:'无转场'});
 options('loop',{off:'不循环',all:'整组循环',one:'重复当前页'});
 options('end',{stop:'停在末页',home:'回到首页',exit:'退出演示'});
 options('seconds',Object.fromEntries(Array.from({length:29},(_,i)=>[i+2,i+2+' 秒'])));
 options('audioMode',{single:'单曲循环',list:'顺序轮播',shuffle:'随机轮播'});
 options('sync',{fixed:'固定每页时长',song:'一曲播完一组'});
 $('track').replaceChildren(new Option('跟随默认',''),new Option('关闭音乐','off'),...choices.map(t=>new Option(t.name,t.id)));
 $('track').value=available(p.track)?p.track:'';
 $('name').textContent=album?.name||(admin?'顺序预览':'照片演示');
 $('volume').value=p.volume;
 const canShare=!admin&&!!publicIds&&(!album||album.visibility==='public')&&images.every(i=>i.visibility==='public'&&publicIds.has(i.id)&&(!i.album_id||ctx.albums?.some(a=>a.id===i.album_id&&a.visibility==='public')));
 $('share').hidden=!canShare;
 
 function shareURL(){
  if(!canShare)return '';
  const u=new URL(location.pathname,location.origin);
  u.searchParams.set('show','1');
  if(album)u.searchParams.set('album',album.id);
  u.searchParams.set('order',p.order);if(p.order==='random')u.searchParams.set('seed',p.seed);
  u.searchParams.set('page',String(n+1));
  const all=album?ctx.allImages?.filter(i=>i.album_id===album.id&&publicIds.has(i.id)).length:publicIds.size;
  if(all!==list.length)u.searchParams.set('ids',list.map(i=>i.id).join(','));
  return u.href
 }
 $('share').onclick=async()=>{
  const url=shareURL();if(!url)return;
  if(url.length>7500)return say('选片链接太长，请减少照片或直接分享整本相册。');
  try{await navigator.clipboard.writeText(url);say(G.demo?'已复制演示链接 · 示例仅限本机':'已复制演示链接 · 第 '+(n+1)+' 张')}
  catch{window.prompt('复制公开演示链接',url)}
 };
 let budget=p.seconds,songAnchor=0,lastPosition=0,manualMusic=false;
 const syncOK=()=>p.sync==='song'&&sound.duration>0&&Number.isFinite(sound.duration)&&['playing','paused'].includes(sound.status);
 function rebase(fromStart=false){
  if(syncOK()){
   const pos=fromStart?0:transport?.snapshot().elapsed||0;
   // Re-anchor when the visitor jumps to another photo; the song is never sought.
   const left=sound.duration-pos;
   lastPosition=songAnchor=pos;
   budget=p.loop==='one'?sound.duration/list.length:Math.max(.02,(left>.02?left:sound.duration)/(list.length-n))
  }else budget=p.seconds;
  elapsed=0;stamp0=performance.now();paintTime()
 }
 function paintTime(){
  const ratio=Math.min(1,elapsed/budget);
  bar.style.transform='scaleX('+ratio+')';
  const s=(finished?'已播完':(!playing?'已暂停 · ':'')+Math.max(0,budget-elapsed).toFixed(1)+' 秒');
  if(remain.textContent!==s)remain.textContent=s
 }
 function settings(){
  $('seedBox').hidden=p.order!=='random';if(document.activeElement!==$('seed'))$('seed').value=p.seed;
  $('orderHint').textContent=(p.order.startsWith('taken')?'缺少拍摄时间的照片排在最后。':'')+(album?.show_order?'仅调整本次放映，不改写相册。':'播放偏好仅保存在本机。');
  $('end').disabled=p.loop!=='off';
  $('seconds').disabled=syncOK();
  for(const k of ['captions','pages']){
   $(k).setAttribute('aria-pressed',String(p[k]));$(k).textContent=(k==='captions'?'字幕':'页码')+' · '+(p[k]?'开':'关')
  }
  $('caption').hidden=!p.captions;$('page').hidden=!p.pages;
  $('level').textContent='音量 '+p.volume+'%';
  $('mute').textContent=p.muted?'取消静音':'静音';$('mute').setAttribute('aria-pressed',String(p.muted));
  $('timing').textContent=syncOK()?'当前曲长 '+sound.duration.toFixed(1)+' 秒，均分约 '+(sound.duration/list.length).toFixed(2)+' 秒 / 页。手动翻页后重分剩余时间。':(p.sync==='song'?'暂无可用曲长，使用固定时长。':'每页 '+p.seconds+' 秒，切页时音乐连续。');
  const current=choices.find(t=>t.id===currentTrack());
  const state={off:'已关闭',loading:'正在加载',playing:'正在播放',paused:'已暂停',blocked:'请轻触播放以启用音乐',error:'曲目不可用'};
  $('now').textContent=(sound.name||current?.name||'无音乐')+' · '+(state[sound.status]||'等待播放');
  $('nextTrack').disabled=!started||!playing||['off','none'].includes(currentTrack());
  $('info').textContent=[orders[p.order]+(p.order==='random'?' · '+p.seed:''),p.loop==='all'?'整组循环':p.loop==='one'?'单页循环':'',p.muted?'静音':sound.status==='playing'?sound.name:''].filter(Boolean).join('　/　');
 }
 function musicChange(s){
  if(done)return;
  const before=syncOK(),dur=sound.duration,old=sound.track;
  const boundary=before&&s.status==='loading'&&!manualMusic&&playing&&n===list.length-1;
  sound=s;
  // Uploaded songs and non-looping AudioBufferSources notify 'loading' for the
  // next track before the last RAF can observe the old track's final sample.
  if(boundary){
   queueMicrotask(()=>{if(!done&&playing&&n===list.length-1)step(1,true)})
  }else if(!finished&&(before!==syncOK()||dur!==s.duration||old!==s.track)){
   if(p.sync==='song')rebase()
  }
  settings()
 }
 try{transport=window.GalleryMusic?.create(musicChange)}catch{}
 function audio(restart=false){
  if(!transport)return;
  const track=currentTrack();
  started=true;manualMusic=true;
  try{
   transport.start({track,tracks,playlist:playlist.length>1&&playlist.includes(track)?playlist:[],mode:p.audioMode,seed:p.seed,volume:p.volume,muted:p.muted,restart})
  }catch{say('暂时无法播放音乐，演示继续')}finally{manualMusic=false}
 }
 function pauseState(){
  const b=$('play'),t=playing?'暂停':finished?'重新播放':'继续播放';
  b.innerHTML=icon(playing?'pause':'play');b.title=t;b.setAttribute('aria-label',t);
  if(ken)playing?ken.play():ken.pause();
  settings();paintTime();wake()
 }
 function toggle(){
  if(playing){
   playing=false;transport?.pause()
  }else{
   playing=true;
   if(finished){go(0);audio(true)}
   else if(started&&sound.status==='paused')transport?.resume();
   else audio();
   stamp0=performance.now()
  }
  pauseState()
 }
 function step(dir,auto=false){
  let j=n+dir;
  if(auto&&p.loop==='one')j=n;
  if(j<0||j>=list.length){
   if(p.loop==='all')j=(j+list.length)%list.length;
   else if(!auto){say(j<0?'已经是第一张':'已经是最后一张');return}
   else{
    if(p.end==='exit'){close();return}
    playing=false;transport?.pause();
    if(p.end==='home'){go(0);if(syncOK()){transport?.stop();started=false}}
    else{finished=true;elapsed=budget}
    pauseState();return
   }
  }
  go(j,dir)
 }
 function tick(t){
  if(done)return;
  if(playing&&!pending&&(!panel||syncOK())&&!(p.sync==='song'&&sound.status==='loading')){
   if(syncOK()&&p.loop!=='one'){
    const position=transport.snapshot().elapsed;
    elapsed=position<lastPosition-.01?budget:Math.max(0,position-songAnchor);
    lastPosition=position
   }else elapsed+=Math.max(0,t-stamp0)/1000;
   if(elapsed>=budget)step(1,true);
   else paintTime()
  }
  stamp0=t;
  if(!done)raf=requestAnimationFrame(tick)
 }
 function center(){
  if(rail.hidden)return;
  const b=rail.children[n];if(!b)return;
  const box=rail.getBoundingClientRect(),to=b.getBoundingClientRect();
  rail.scrollLeft+=to.left-box.left+(to.width-box.width)/2
 }
 function film(){
  if(rail.hidden)return;
  if(!rail.childElementCount){
   const f=document.createDocumentFragment();
   list.forEach((v,j)=>{
    const b=document.createElement('button'),pic=new Image();
    b.type='button';b.dataset.page=j+1;b.title=(j+1)+' · '+(v.title||'未命名照片');b.setAttribute('aria-label',b.title);
    pic.alt='';pic.loading='lazy';pic.src=G.media(v,'thumb',admin);b.append(pic);b.onclick=()=>go(j);f.append(b)
   });rail.append(f)
  }
  rail.querySelector('[aria-current=true]')?.removeAttribute('aria-current');
  rail.children[n].setAttribute('aria-current','true');center()
 }
 function animatePhoto(pic,dir){
  if(ken)ken.cancel();ken=null;
  for(const z of stage.children)if(z!==layer)z.remove();
  const old=layer;layer=pic;stage.append(pic);
  const type=matchMedia('(prefers-reduced-motion: reduce)').matches?'none':p.transition;
  if(type==='none'||!pic.animate){old?.remove();return}
  const timing={duration:Math.min(380,budget*420),easing:'cubic-bezier(.2,.7,.25,1)',fill:'forwards'};
  if(type==='slide'){
   pic.animate([{transform:'translateX('+dir*100+'%)'},{transform:'translateX(0)'}],timing);
   if(old)old.animate([{transform:'none'},{transform:'translateX('+dir*-100+'%)'}],timing).onfinish=()=>old.remove()
  }else{
   pic.animate([{opacity:0},{opacity:1}],timing).onfinish=()=>old?.remove();
   if(type==='ken'){
    ken=pic.animate([{transform:'scale(1)'},{transform:'scale(1.055)'}],{duration:budget*1000,easing:'ease-in-out',fill:'forwards'});
    if(!playing)ken.pause()
   }
  }
 }
 function go(j,dir=j>=n?1:-1){
  if(done||j<0||j>=list.length)return;
  const ticket=++serial;
  n=j;pending=true;finished=false;rebase();
  const item=list[n];
  el.dataset.photo=item.id;el.dataset.page=n+1;
  $('page').textContent=String(n+1).padStart(2,'0')+' / '+String(list.length).padStart(2,'0');
  $('title').textContent=item.title||'未命名照片';$('desc').textContent=item.description||'';
  $('failure').hidden=true;$('loading').hidden=false;film();
  const pic=preload?.dataset.id===item.id?preload:new Image();preload=null;
  pic.alt=item.title||'未命名照片';pic.draggable=false;
  const next=list[n+1]||(p.loop==='all'?list[0]:null);
  function paint(ok){
   if(done||ticket!==serial||!pending)return;
   pic.onload=pic.onerror=null;
   pending=false;stamp0=performance.now();$('loading').hidden=true;
   if(ok){animatePhoto(pic,dir);if(syncOK())rebase()}
   else{stage.replaceChildren();layer=undefined;$('failure').hidden=false}
   if(next&&next.id!==item.id){
    preload=new Image();preload.dataset.id=next.id;
    preload.src=G.media(next,'preview',admin)
   }
  }
  pic.onload=()=>paint(true);pic.onerror=()=>paint(false);
  if(!pic.src)pic.src=G.media(item,'preview',admin);
  if(pic.complete)paint(pic.naturalWidth>0)
 }
 $('retry').onclick=()=>go(n);
 $('play').onclick=toggle;
 $('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
 $('strip').onclick=()=>{
  rail.hidden=!rail.hidden;$('strip').setAttribute('aria-expanded',String(!rail.hidden));film();wake()
 };
 function drawer(name){
  panel=name;sheet.hidden=!name;stamp0=performance.now();wake();
  if(!name){el.focus({preventScroll:true});return}
  for(const k of ['prefs','sounds','tips'])$(k).hidden=k!==name;
  $('heading').textContent={prefs:'演示选项',sounds:'背景音乐',tips:'快捷键与手势'}[name];
  $('scroll').scrollTop=0;$('close').focus({preventScroll:true})
 }
 $('close').onclick=()=>drawer('');
 $('help').onclick=()=>drawer('tips');
 $('options').onclick=$('goOptions').onclick=()=>drawer('prefs');
 $('music').onclick=$('goMusic').onclick=()=>drawer('sounds');
 sheet.onclick=e=>{if(e.target===sheet)drawer('')};
 for(const k of ['loop','end','transition','seconds']){
  $(k).onchange=()=>{
   p[k]=k==='seconds'?Number($(k).value):$(k).value;
   if(k==='seconds')rebase();
   persist(k);settings()
  }
 }
 for(const k of ['captions','pages','mute']){
  const prop=k==='mute'?'muted':k;
  $(k).onclick=()=>{p[prop]=!p[prop];persist(prop);if(k==='mute')transport?.mute(p.muted);settings()}
 }
 function reorder(){
  list=sorted(images,p.order,p.seed);rail.replaceChildren();
  if(!album)persist('order','seed');
  if(p.audioMode==='shuffle')transport?.setMode('shuffle',p.seed);
  settings();go(0)
 }
 $('order').onchange=()=>{p.order=$('order').value;reorder()};
 $('shuffle').onclick=()=>{p.seed=newSeed();reorder()};
 function apply(){
  const str=$('seed').value.trim();if(!seedOk(str))return say('请填写 1–48 位英数字、点、横线或下划线。');
  p.seed=str;reorder()
 }
 $('apply').onclick=apply;
 $('seed').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();apply()}};
 $('track').onchange=()=>{
  p.track=$('track').value;persist('track');
  if(playing)audio();else{transport?.stop();started=false;sound={}}
  settings()
 };
 $('audioMode').onchange=()=>{p.audioMode=$('audioMode').value;persist('audioMode');transport?.setMode(p.audioMode,p.seed)};
 $('volume').oninput=()=>{p.volume=Number($('volume').value);transport?.volume(p.volume);persist('volume');settings()};
 $('nextTrack').onclick=()=>{manualMusic=true;try{transport?.next()}finally{manualMusic=false}};
 $('sync').onchange=()=>{
  p.sync=$('sync').value;persist('sync');
  if(p.sync==='song'){go(0);if(playing)audio(true)}
  rebase(true);settings()
 };
 function keydown(e){
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==='Tab'){
   wake();
   const controls=[...(panel?sheet:el).querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')].filter(o=>o.getClientRects().length);
   const index=controls.indexOf(document.activeElement);
   if(index===-1||index===(e.shiftKey?0:controls.length-1)){
    e.preventDefault();controls[e.shiftKey?controls.length-1:0]?.focus({preventScroll:true})
   }
   return
  }
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();panel?drawer(''):close();return}
  if(e.target.matches('input,select,textarea'))return;
  if(e.key==='?'){e.preventDefault();drawer(panel==='tips'?'':'tips');return}
  if(panel)return;
  switch(e.key){
   case 'ArrowLeft':case 'PageUp':step(-1);break;
   case 'ArrowRight':case 'PageDown':case ' ':step(1);break;
   case 'Home':go(0);break;
   case 'End':go(list.length-1);break;
   case 'p':case 'P':if(!e.repeat)toggle();break;
   default:return
  }
  e.preventDefault();e.stopPropagation();wake()
 }
 stage.onpointerdown=e=>{
  if(e.button!==0||!e.isPrimary){gesture=null;return}
  gesture={x:e.clientX,y:e.clientY,id:e.pointerId};
  try{stage.setPointerCapture?.(e.pointerId)}catch{}
 };
 stage.onpointercancel=()=>{gesture=null};
 stage.onpointerup=e=>{
  if(e.pointerId!==gesture?.id)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
  gesture=null;
  if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.3){step(dx<0?1:-1);wake();return}
  if(Math.abs(dx)>12||Math.abs(dy)>12)return;
  const x=e.clientX/el.clientWidth;
  if(x<.32||x>.68){step(x<.32?-1:1);wake()}
  else if(visible()){clearTimeout(idle);el.classList.add('ps-idle')}
  else wake()
 };
 el.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')wake()});
 el.addEventListener('focusin',wake);
 el.addEventListener('click',e=>{if(e.target.closest('button'))wake()});
 function fs(){
  if(document.fullscreenElement===el){ownFS=true;return}
  if(ownFS)close()
 }
 function close(){
  if(done)return;
  done=true;live=undefined;
  cancelAnimationFrame(raf);clearTimeout(idle);clearTimeout(notice);
  document.removeEventListener('keydown',keydown,true);
  document.removeEventListener('fullscreenchange',fs);
  window.removeEventListener('pagehide',close);
  if(document.fullscreenElement===el)document.exitFullscreen?.()?.catch(()=>{});
  transport?.stop();el.remove();
  document.documentElement.style.overflow=saved.html;document.body.style.overflow=saved.body;
  saved.focus?.focus?.({preventScroll:true});window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'})
 }
 $('exit').onclick=close;
 document.body.append(el);document.documentElement.style.overflow='hidden';document.body.style.overflow='hidden';
 document.addEventListener('keydown',keydown,true);document.addEventListener('fullscreenchange',fs);
 window.addEventListener('pagehide',close);
 function full(){
  if(!document.fullscreenElement&&document.fullscreenEnabled&&el.requestFullscreen){
   try{el.requestFullscreen().catch(()=>{})}catch{}
  }
 }
 if(!shared)full();else el.addEventListener('click',e=>{if(e.target.closest('[data-ppt=play]'))full()},{once:true});
 el.focus({preventScroll:true});
 live={close,get analyser(){return transport?.analyser},current:()=>({page:n+1,id:list[n].id,ids:list.map(i=>i.id),playing,order:p.order,seed:p.seed,seconds:budget,elapsed,music:transport?.snapshot(),shareUrl:shareURL()})};
 if(playing)audio();go(n);pauseState();raf=requestAnimationFrame(tick);
 if(shared)say('已定位第 '+(n+1)+' 张 · 点播放开始放映',3500);
 else if(matchMedia('(pointer:coarse)').matches||innerWidth<600)say('左右滑动翻页 · 轻触中央显隐控件 · 可横屏观看',2900);
 return true
}
function fromURL(ctx){
 const q=new URL(location.href).searchParams;
 if(q.get('show')!=='1'||!ctx.publicIds||q.has('token')||q.has('photo'))return false;
 const a=q.get('album'),album=ctx.albums.find(x=>x.id===a&&x.visibility==='public');
 if(a&&!album)return false;
 const ids=q.has('ids')?new Set(q.get('ids').split(',')):null;
 const images=ctx.images.filter(i=>i.visibility==='public'&&ctx.publicIds.has(i.id)&&(!ids||ids.has(i.id))&&(!album||i.album_id===album.id));
 if(!images.length||ids&&images.length!==ids.size)return false;
 const order=q.get('order'),seed=q.get('seed'),page=Number(q.get('page')||1);
 if((order&&!validOrder(order))||(order==='random'&&!seedOk(seed))||!pick(page,1,images.length,0))return false;
 return open({...ctx,album,images,admin:false,shared:true,page,order,seed})
}
window.GalleryShow={orders,sorted,open,fromURL,close:()=>live?.close(),current:()=>live?.current(),get analyser(){return live?.analyser}};
})();
