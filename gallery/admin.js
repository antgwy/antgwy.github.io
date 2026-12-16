/* 图库管理：只有 admin/state 成功后才装载真实数据。 */
(()=>{
'use strict';
const app=document.getElementById('admin'),pub=document.getElementById('gallery');
if(!app||!pub)return;
const $=(s,p=app)=>p.querySelector(s), $$=(s,p=app)=>[...p.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]));
const bytes=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GB':n>=1048576?(n/1048576).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':Number(n||0)+' B';
const btn=(a,t,c='',extra='')=>`<button type="button" class="${c}" data-act="${a}" ${extra}>${t}</button>`;
const tagList=s=>[...new Set(String(s||'').split(/[，,\n、]/).map(s=>s.trim()).filter(Boolean))];
const vis={private:'私密',link:'链接可见',public:'公开'};
const opt=(v,t,selected)=>`<option value="${esc(v)}" ${selected?'selected':''}>${esc(t)}</option>`;
const optionList=(o,v)=>Object.entries(o).map(([k,t])=>opt(k,t,k===v)).join('');
const field=(label,body)=>`<label class="ga-field"><span>${label}</span>${body}</label>`;
const input=(name,label,v='',max=160,req=false)=>field(label,`<input type="text" name="${name}" maxlength="${max}" value="${esc(v)}" ${req?'required':''}>`);
const select=(name,label,o)=>field(label,`<select name="${name}">${o}</select>`);
const desc=v=>field('描述',`<textarea name="description" rows="3" maxlength="3000">${esc(v)}</textarea>`);
const value=(p,name)=>$(`[name="${name}"]`,p).value.trim();
const byOrder=(a,b)=>a.sort_order-b.sort_order;
const tabs={active:'图片',albums:'相册',music:'放映与配乐',pending:'待审',trash:'回收站',tools:'备份与设置'};
let data=null,tab='active',selected=new Set(),busy=false,loading=false,queue=[],uploading=false,dirty=false,dragId='',filter='all',albumFilter='all',search='',save=null;
const albumName=id=>data.albums.find(a=>a.id===id)?.name||'未分类';
const albumOpts=id=>opt('','未分类',!id)+data.albums.map(a=>opt(a.id,a.name+' · '+vis[a.visibility],id===a.id)).join('');
const all=()=>tab==='albums'?data.albums:data.images.filter(i=>i.status===tab);
function visible(){
  const q=search.toLocaleLowerCase().trim();
  return all().filter(x=>(!q||[x.title,x.name,x.description,...(x.tags||[])].join(' ').toLocaleLowerCase().includes(q))
    && (filter==='all'||filter===x.visibility) && (albumFilter==='all'||(x.album_id||'')===albumFilter));
}
const ordered=()=>['active','albums'].includes(tab)&&!search&&filter==='all'&&albumFilter==='all';
const err=e=>e?.message||String(e||'操作失败，请重试。');
const title=x=>x?.title||x?.name||'未命名图片';
const idAttr=id=>`data-id="${esc(id)}"`;
function notify(msg,warn=false){
  const p=$('dialog[open] .ga-alert')||$('#ga-note');
  if(!p)return;
  p.hidden=!msg;p.textContent=msg||'';p.classList.toggle('ga-warn',warn);
  if(warn||msg)p.scrollIntoView({block:'nearest'});
}
function lock(on){
  busy=on;
  const target=$('dialog[open] form')||$('#ga-body');
  if(target)target.inert=on;
  app.setAttribute('aria-busy',String(on));
}
async function run(fn){
  if(busy||uploading)return;
  lock(true);
  try{await fn()}catch(e){notify(err(e),true)}finally{lock(false)}
}
async function refresh(){
  const s=await G.state(true);
  if(s?.admin!==true)throw Error('没有管理权限，请重新登录。');
  data=s;data.images.sort(byOrder);data.albums.sort(byOrder);
  if(albumFilter!=='all'&&albumFilter&&!data.albums.some(a=>a.id===albumFilter))albumFilter='all';
  selected=new Set([...selected].filter(id=>data.images.some(x=>x.id===id&&x.status===tab)));
}
function draw(){
  stopPreview();
  const n=t=>data.images.filter(x=>x.status===t).length;
  app.innerHTML=`<div id="ga-body">
    <div class="ga-row ga-between ga-head ga-gap"><div><h1>图库管理</h1>
    <p>${n('active')} 张图片 · ${data.albums.length} 本相册 · 已用 ${bytes(data.used_bytes)} / ${bytes(data.max_bytes)}</p></div>
    <div class="ga-row">${btn('back','返回图库','ga-text')}${btn('upload','＋ 上传图片','ga-primary')}</div></div>
    ${G.demo?'<div class="ga-note">本地演示 · 修改与上传留在当前浏览器，分享链接不能跨设备访问。</div>':''}
    <nav class="ga-tabs" aria-label="管理分区">${Object.entries(tabs).map(([k,v])=>`<button type="button" data-tab="${k}" aria-current="${tab===k}">${v}${['tools','music'].includes(k)?'':` <span>${k==='albums'?data.albums.length:n(k)}</span>`}</button>`).join('')}</nav>
    <div role="status" id="ga-note" class="ga-note" hidden></div>
    ${tab==='music'?musicTab():tab==='tools'?tools():`<div class="ga-col">
    ${tab==='pending'?guest():''}
    ${tab==='trash'?'<p class="ga-note">回收站内容不可公开访问，仍计入存储。彻底删除后无法恢复。</p>':''}
    <div class="ga-row ga-between">
      <div class="ga-row"><input id="ga-search" placeholder="${tab==='albums'?'搜索相册':'搜索图片或标签'}" aria-label="搜索" type="search" value="${esc(search)}">
      ${tab==='active'||tab==='albums'?`<select id="ga-filter" aria-label="可见性筛选">${opt('all','全部权限',filter==='all')}${optionList(vis,filter)}</select>`:''}
      ${tab==='active'?`<select id="ga-album" aria-label="筛选相册">${opt('all','全部相册',albumFilter==='all')}${albumOpts(albumFilter)}</select>`:''}
      ${btn('refresh','刷新','ga-text')}${tab==='active'?btn('show-preview','顺序预览'):''}</div>
      ${tab==='albums'?btn('album-new','新建相册','ga-primary'):''}
    </div>
    <div id="ga-selection"></div></div><div id="ga-list"></div>`}</div>
    <dialog aria-labelledby="ga-heading" class="ga-dialog"></dialog>`;
  if(tab==='music')musicEvents();else if(tab!=='tools')relist();
}
let scope='',draft=[],lead='',seedValue='',order='custom';
const tracks=()=>[...GalleryMusic.builtins,...(data.tracks||[])];
const findSong=id=>tracks().find(t=>t.id===id);
const getScope=()=>data.albums.find(a=>a.id===scope);
const newSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase();
function stopPreview(){const p=$('#ga-audition');if(p){p.pause();p.removeAttribute('src');p.load()}}
function musicTab(){
 if(!Array.isArray(data.tracks))return '<div class="ga-note">尚未接入音频服务，请先升级后端。图片操作不受影响。</div>';
 const album=getScope(),prefs=album||data;
 if(!album)scope='';
 lead=prefs.bgm_id??(album?'':'builtin:1');
 draft=(prefs.bgm_list||[]).filter(findSong);
 order=prefs.show_order||'custom';seedValue=prefs.show_seed||newSeed();
 return `<div class="ga-tools ga-sound"><section class="ga-box ga-col">
  <h2>放映编排</h2>
  ${field('应用范围',`<select id="ga-scope">${opt('','全站默认',!scope)}${data.albums.map(a=>opt(a.id,a.name+' · '+vis[a.visibility],a.id===scope)).join('')}</select>`)}
  ${field(scope?'相册默认顺序':'顺序预览 · 不改变访客偏好',`<select id="ga-order">${optionList(GalleryShow.orders,order)}</select>`)}
  <label class="ga-field" id="ga-seed-label" hidden>随机种子<span class="ga-row"><input id="ga-seed" type="text" maxlength="48" value="${esc(seedValue)}">${btn('show-seed','更换')}</span></label>
  <label class="ga-check"><input id="ga-private-audit" type="checkbox">站长预览包含受限照片</label>
  <div id="ga-sequence"></div><p class="ga-small">沿用「图片」中的拖拽排序。预览默认只列公开照片，受限相册仅站长预览，不改变照片权限。</p>
  ${field('首曲',`<select id="ga-track">${album?opt('','跟随全站',!lead):''}${opt('none','关闭音乐',lead==='none')}${tracks().map(t=>opt(t.id,t.name,t.id===lead)).join('')}</select>`)}
  <div id="ga-playlist"></div>
  <div class="ga-small">顺序或随机轮播时使用此列表。设为全站或公开相册配乐后，任何人都能收听，请先确认授权。仅上传不会公开。</div>
  <div class="ga-row">${btn('show-run','预览放映')}${btn('show-save',scope?'保存相册默认':'保存全站配乐','ga-primary')}</div>
  </section>
  <section class="ga-box ga-col"><h2>配乐库</h2>
   <div class="ga-small">MP3 / OGG / M4A / WAV · 每首 ≤ ${bytes(data.max_audio_bytes)} · 仅限站长</div>
   <input type="file" id="ga-audio-file" accept=".mp3,.ogg,.m4a,.wav" hidden multiple>
   <div class="ga-row">${btn('track-upload','＋ 上传音乐')}<progress id="ga-audio-progress" max="100" hidden></progress></div>
   <audio id="ga-audition" controls preload="none" hidden></audio>
   ${data.tracks.length?data.tracks.map(t=>`<div class="ga-record"><h3>${esc(t.name)}</h3>
   <p class="ga-small">${esc(t.format.toUpperCase())} · ${bytes(t.size)} · ${Math.round(t.duration)} 秒 · ${data.bgm_list?.includes(t.id)||data.albums.some(a=>a.visibility==='public'&&a.bgm_list?.includes(t.id))?'公开可听':data.albums.some(a=>a.visibility==='link'&&a.bgm_list?.includes(t.id))?'凭相册链接':'仅站长'}</p>
   <div class="ga-row">${btn('track-play','试听','',idAttr(t.id))}${btn('track-rename','改名','',idAttr(t.id))}${btn('track-delete','删除','ga-warn',idAttr(t.id))}</div></div>`).join(''):'<p class="ga-small">暂无上传曲目。可直接使用内置合成乐曲。</p>'}
   <h3>内置合成</h3>${GalleryMusic.builtins.map(t=>`<div class="ga-row ga-between"><span>${esc(t.name)} · ${t.duration}s</span>${btn('track-use','选作首曲','',idAttr(t.id))}</div>`).join('')}
  </section></div>`
}
function playlist(){
 const host=$('#ga-playlist');if(!host)return;
 const more=tracks().filter(t=>!draft.includes(t.id));
 host.innerHTML=!findSong(lead)?'':`<div class="ga-col">${draft.map((id,i)=>`<div class="ga-row ga-between"><span>${i+1} · ${esc(findSong(id)?.name)}</span>${i?btn('track-remove','移出','ga-text',idAttr(id)):''}</div>`).join('')}
 ${more.length&&draft.length<128?`<div class="ga-row"><select aria-label="候选曲目" id="ga-next-track">${more.map(t=>opt(t.id,t.name,false)).join('')}</select>${btn('track-add','加入列表')}</div>`:''}</div>`;
}
function arranged(){
 const include=$('#ga-private-audit')?.checked;
 return data.images.filter(i=>i.status==='active'&&(include||i.visibility==='public')&&(scope?i.album_id===scope:include||!i.album_id||data.albums.some(a=>a.id===i.album_id&&a.visibility==='public')))
}
function sequence(){
 const host=$('#ga-sequence');if(!host)return;
 $('#ga-seed-label').hidden=order!=='random';
 const list=GalleryShow.sorted(arranged(),order,seedValue);
 $('[data-act=show-run]').disabled=!list.length;
 host.innerHTML=list.length?`<div class="ga-ribbon" aria-label="顺序预览">${list.map((i,n)=>`<button data-act="show-run" data-page="${n+1}" type="button" title="${esc(title(i))}"><img loading="lazy" src="${esc(G.media(i,'thumb',true))}" alt="${esc(title(i))}"><b>${n+1}</b></button>`).join('')}</div>`:'当前范围暂无公开照片';
}
function musicEvents(){
 if(!$('#ga-scope'))return;
 $('#ga-scope').onchange=e=>{scope=e.target.value;draw()};
 $('#ga-private-audit').onchange=sequence;
 $('#ga-order').onchange=e=>{order=e.target.value;sequence()};
 $('#ga-seed').oninput=e=>{seedValue=e.target.value.trim();sequence()};
 $('#ga-track').onchange=e=>{lead=e.target.value;draft=findSong(lead)?[lead,...draft.slice(1).filter(id=>id!==lead)]:[];playlist()};
 $('#ga-audio-file').onchange=e=>{const files=Array.from(e.target.files);e.target.value='';if(!files.length)return;
  run(async()=>{
   const p=$('#ga-audio-progress'),out=[];p.hidden=false;
   for(const f of files){try{
    if(f.size>data.max_audio_bytes)throw Error('超过单曲容量上限');
    await G.uploadAudio(f,(f.name.replace(/\.[^.]+$/,'')||'未命名曲目').slice(0,160),v=>p.value=v)
   }catch(error){out.push(f.name+'：'+err(error))}}
   const prev={lead,draft,order,seedValue};await refresh();draw();
   ({lead,draft,order,seedValue}=prev);draft=draft.filter(findSong);
   $('#ga-track').value=lead;$('#ga-order').value=order;$('#ga-seed').value=seedValue;playlist();sequence();
   notify('已上传 '+(files.length-out.length)+' 首。'+out.join('；'),!!out.length)
  })
 };
 playlist();sequence();
}
function musicAction(a,id,b){
 const t=data.tracks?.find(t=>t.id===id);
 switch(a){
 case 'track-upload':$('#ga-audio-file').click();break;
 case 'track-play':{const p=$('#ga-audition');p.hidden=false;p.volume=.38;p.src=G.audio(t,true);p.play().catch(()=>notify('此浏览器不支持播放该曲目。',true));break}
 case 'track-rename':modal('更改曲名',input('name','曲名',t.name,160,true),'保存',form=>commit({op:'bgm_rename',id,name:value(form,'name')}));break;
 case 'track-delete':ask('删除配乐','将从所有列表移除「'+t.name+'」并删除文件，此操作无法撤销。','确认删除',()=>commit({op:'bgm_delete',id},'配乐已删除。'));break;
 case 'track-use':$('#ga-track').value=id;$('#ga-track').dispatchEvent(new Event('change'));break;
 case 'track-add':draft.push($('#ga-next-track').value);playlist();break;
 case 'track-remove':draft=draft.filter(k=>k!==id);playlist();break;
 case 'show-seed':$('#ga-seed').value=seedValue=newSeed();sequence();break;
 case 'show-preview':scope=id||(albumFilter==='all'?'':albumFilter);tab='music';clear();draw();break;
 case 'show-run':case 'show-save':{
  if(order==='random'&&!/^[a-zA-Z0-9._-]{1,48}$/.test(seedValue))return notify('种子请用 1–48 位英文字母、数字、点、横线或下划线。',true);
  const album=getScope(),prefs={bgm_id:lead,bgm_list:draft},sort={show_order:order,show_seed:order==='random'?seedValue:''};
  if(a==='show-save'){
   run(()=>commit({op:'show_settings',...prefs,...(scope?{id:scope,...sort}:{})},'放映设置已保存。'));break
  }
  stopPreview();
  GalleryShow.open({admin:true,images:arranged(),albums:data.albums,album:album?{...album,...prefs,...sort}:undefined,order,seed:seedValue,page:Number(b.dataset.page)||1,
   tracks:data.tracks.map(t=>({...t,url:G.audio(t,true)})),bgm_id:album?data.bgm_id:lead,bgm_list:album?data.bgm_list:draft});break
 }
 }
}

function guest(){
  return `<section class="ga-box ga-row ga-between"><div><h3>访客投稿 · ${data.guest_enabled?'已开放':'已关闭'}</h3><div class="ga-small">投稿先进入待审，审核通过前不会展示。</div></div>
    ${btn('guest',data.guest_enabled?'关闭投稿':'开放投稿')}</section>`;
}
function tools(){
  return `<div class="ga-tools">${guest()}
    <section class="ga-box ga-col"><h3>存储空间</h3><div>${bytes(data.used_bytes)} / ${bytes(data.max_bytes)} · 单张上限 ${bytes(data.max_file_bytes)}</div>
    <progress max="${Number(data.max_bytes)||1}" value="${Number(data.used_bytes)||0}"></progress><p class="ga-small">共 ${data.images.length} 张，包含待审与回收站。</p></section>
    <section class="ga-box ga-col"><h3>导出备份</h3><p class="ga-small">包含全部原图、配乐与元数据 JSON，可能含定位和私密链接。请妥善保管，勿上传至公开仓库。</p><div>${btn('backup','导出备份 ZIP')}</div></section>
    <section class="ga-box ga-col"><h3>导入恢复</h3><p class="ga-small">仅选择你信任的本站备份。相同哈希的图片将跳过，不覆盖现有内容。</p>
    <div><input id="ga-archive" type="file" accept=".zip,application/zip" hidden>${btn('import','选择备份 ZIP')}</div></section>
    <section class="ga-box ga-col"><h3>示例内容</h3><p class="ga-small">只移除程序生成的示例数据，不影响你的上传。</p><div>${btn('remove-demo','移除示例','ga-warn')}</div></section>
  </div>`;
}
function selectionUI(){
  const items=visible(),checked=items.length>0&&items.every(x=>selected.has(x.id));
  $('#ga-selection').innerHTML=`<div class="ga-row ga-between">
    ${tab==='albums'?'':`<div class="ga-row"><label class="ga-check"><input id="ga-all" type="checkbox" ${checked?'checked':''} ${!items.length?'disabled':''}>全选</label>
    ${selected.size?`<span class="ga-small">已选 ${selected.size} 张</span>
      ${tab==='active'?btn('bulk','批量编辑','ga-primary')+btn('zip','打包 ZIP')+btn('trash','移入回收站','ga-warn'):tab==='pending'?btn('approve','通过')+btn('reject','拒绝','ga-warn'):btn('restore','恢复')+btn('purge','彻底删除','ga-warn')}${btn('clear','取消选择','ga-text')}`:''}</div>`}
    <span class="ga-small">${items.length} ${tab==='albums'?'本':'张'}${ordered()?' · 拖动 ⠿ 或点「移位」排序':['active','albums'].includes(tab)?' · 清空筛选后可排序':''}</span></div>`;
  for(const el of $$('[data-check]')){
    el.checked=selected.has(el.dataset.check);el.closest('.ga-card').classList.toggle('ga-selected',el.checked);
  }
}
function relist(){
  const items=visible();
  $('#ga-list').innerHTML=items.length?`<div class="ga-list">${items.map(card).join('')}</div>`:
    `<div class="ga-empty">${search||filter!=='all'||albumFilter!=='all'?'没有符合筛选条件的记录':{active:'暂无图片，请先上传。',albums:'还没有相册。',pending:'没有待审核的投稿。',trash:'回收站为空。'}[tab]}</div>`;
  selectionUI();
}
function card(x){
  const album=tab==='albums',imgs=album?data.images.filter(i=>i.album_id===x.id&&i.status==='active'):null;
  const y=album?(imgs.find(i=>i.id===x.cover_id)||imgs[0]):x;
  const name=title(x),active=tab==='active',rowBtn=(a,t,c='')=>btn(a,t,c,idAttr(x.id));
  const detail=album?'album-edit':active?'edit':'inspect';
  const actions=album?rowBtn('album-edit','编辑')+rowBtn('show-preview','放映')+rowBtn('album-delete','删除','ga-warn'):
    active?rowBtn('edit','编辑')+rowBtn('trash','回收','ga-warn'):
    tab==='pending'?rowBtn('approve','通过')+rowBtn('reject','拒绝','ga-warn'):
    rowBtn('restore','恢复')+rowBtn('purge','彻底删除','ga-warn');
  const media=y?G.media(y,'thumb',true):null;
  return `<article class="ga-card" data-row="${esc(x.id)}">
    <div class="ga-thumb">${!album?`<label class="ga-check" title="选择"><input type="checkbox" aria-label="选择 ${esc(name)}" data-check="${esc(x.id)}"></label>`:''}
      <button type="button" data-act="${detail}" ${idAttr(x.id)} aria-label="查看 ${esc(name)}">${media?`<img draggable="false" loading="lazy" decoding="async" alt="${esc(name)}" src="${esc(media)}">`:'空相册'}</button>
      ${ordered()?`<span class="ga-drag" draggable="true" aria-hidden="true" title="拖动调整顺序">⠿</span>`:''}
    </div>
    <h3 title="${esc(name)}">${esc(name)}</h3>
    <div class="ga-row">${active||album?`<span class="ga-tag">${vis[x.visibility]||'私密'}</span>`:''}
    ${active&&x.featured?'<span class="ga-feature">精选</span>':''}${active?`<span class="ga-aux">${x.allow_download?'允许下载':'不开放下载'}</span>`:''}
    <span class="ga-aux">${album?imgs.length+' 张':esc(albumName(x.album_id))+' · '+bytes(x.size)}</span></div>
    <div class="ga-ctrl">${actions}${ordered()?rowBtn('move','移位'):''}</div></article>`;
}

function modal(heading,body,ok='',onSave=null,foot=''){
  const d=$('dialog');
  save=onSave;
  d.innerHTML=`<form>
  <div class="ga-row ga-between ga-top"><h2 id="ga-heading">${esc(heading)}</h2>${btn('close','关闭','ga-text')}</div>
  <div class="ga-pad ga-col">${body}<div class="ga-note ga-alert" role="status" hidden></div></div>
  ${ok||foot?`<div class="ga-row ga-between ga-bottom">${foot}${ok?'<button type="submit" class="ga-primary" data-act="save">'+esc(ok)+'</button>':''}</div>`:''}</form>`;
  d.oncancel=e=>{e.preventDefault();closeDialog()};
  d.querySelector('form').onsubmit=e=>{e.preventDefault();if(save&&!uploading&&!busy)run(()=>save(e.target))};
  if(!d.open)d.showModal();
  d.scrollTop=0;
}
function resetQueue(){
  for(const item of queue){item.control?.abort();URL.revokeObjectURL(item.url)}
  queue=[];uploading=dirty=false;
}
function closeDialog(){
  if(uploading){notify('上传中，可先取消队列。',true);return}
  if(busy)return;
  if(queue.some(x=>x.state==='wait'||x.state==='error')&&!confirm('放弃尚未完成的上传？'))return;
  const d=$('dialog');d.close();d.innerHTML='';save=null;
  const update=dirty;
  resetQueue();
  if(update)run(async()=>{await refresh();draw()});
}
async function commit(payload,text='已保存。'){
  const result=await G.action(payload);
  if($('dialog')?.open)$('dialog').close();
  selected.clear();
  await refresh();
  draw();notify(text);
  return result;
}
const descFlags='相册权限也生效。单独移出受限相册时，图片延续原有限制。开放下载后，原图可能包含定位等 EXIF 信息。';
function meta(x={}){
  return `${input('title','标题',x.title)}${desc(x.description)}
  ${input('tags','标签 · 逗号分隔',(x.tags||[]).join('，'),1250)}
  <div class="ga-pair">${select('album_id','相册',albumOpts(x.album_id))}${select('visibility','可见性',optionList(vis,x.visibility||'private'))}</div>
  <div class="ga-row ga-gap"><label class="ga-check"><input name="featured" type="checkbox" ${x.featured?'checked':''}>精选置顶</label>
  <label class="ga-check"><input type="checkbox" name="allow_download" ${x.allow_download?'checked':''}>允许下载原图</label></div>`;
}
function getTags(p){
  const tags=tagList(value(p,'tags'));
  if(tags.length>30||tags.some(t=>t.length>40))throw Error('最多 30 个标签，每个不超过 40 个字符。');
  return tags;
}
function metadata(p){
  return {title:value(p,'title'),description:value(p,'description'),tags:getTags(p),
    album_id:value(p,'album_id')||null,visibility:value(p,'visibility'),
    featured:$('[name=featured]',p).checked,allow_download:$('[name=allow_download]',p).checked};
}
function shareButton(x,isAlbum=false){
  if(x.visibility==='private'||x.status&&x.status!=='active')return '';
  const a=isAlbum?null:data.albums.find(a=>a.id===x.album_id);
  if(a?.visibility==='private')return '<p class="ga-small">私密相册中的图片无法分享。</p>';
  return btn(isAlbum?'share-album':'share','复制当前链接','',idAttr(x.id));
}
async function share(x,album){
  const url=G.share(x,album);
  try{await navigator.clipboard.writeText(url);notify('已复制链接。')}
  catch{notify('请手动复制下方链接。');const p=$('.ga-alert');const i=document.createElement('input');i.className='ga-copy';i.readOnly=true;i.value=url;p.append(i);i.select()}
}
function editor(x,viewOnly=false){
  const src=G.media(x,'preview',true);
  modal(viewOnly?'查看图片':'编辑图片',`<img class="ga-preview" src="${esc(src)}" alt="${esc(title(x))}">
  <div class="ga-small">${esc(x.width)} × ${esc(x.height)} · ${bytes(x.size)} · ${esc((x.created_at||'').slice(0,10))}</div>
  <div class="ga-row">${shareButton(x)}<a class="ga-label" download href="${esc(G.media(x,'original',true))}">下载原图</a></div>
  ${viewOnly?`<h3>${esc(title(x))}</h3><p>${esc(x.description)}</p>`:meta(x)+`<p class="ga-small">${descFlags}</p>`}`,
  viewOnly?'':'保存',viewOnly?null:p=>{
    const patch=metadata(p);
    if(patch.visibility===x.visibility)delete patch.visibility;
    return commit({op:'edit',ids:[x.id],patch});
  });
}
function bulk(ids){
  const keep=opt('keep','不更改',true),options=keep+opt('yes','是')+opt('no','否');
  modal(`批量编辑 · ${ids.length} 张`,`<div class="ga-pair">
    ${select('visibility','可见性',keep+optionList(vis))}
    ${select('album_id','移至相册',keep+albumOpts('none'))}
    ${select('allow_download','允许下载',options)}
    ${select('featured','精选置顶',options)}
    </div>${select('mode','标签',keep+opt('replace','替换全部标签（留空清除）'))}${input('tags','新标签 · 逗号分隔','',1250)}
    <p class="ga-small">${descFlags}</p>`,'应用更改',p=>{
    const patch={};
    for(const k of ['visibility','album_id','allow_download','featured']){
      const v=value(p,k);if(v==='keep')continue;
      patch[k]=k==='visibility'||k==='album_id'?v||null:v==='yes';
    }
    if(value(p,'mode')==='replace'||value(p,'tags'))patch.tags=getTags(p);
    if(!Object.keys(patch).length)throw Error('请至少选择一项更改。');
    return commit({op:'edit',ids,patch},`已更新 ${ids.length} 张图片。`);
  });
  const tags=$('dialog [name=tags]');tags.oninput=()=>{$('dialog [name=mode]').value='replace'};
  $('dialog [name=mode]').onchange=e=>{if(e.target.value==='keep')tags.value=''};
}
function albumEditor(a){
  const photos=a?data.images.filter(x=>x.album_id===a.id&&x.status==='active'):[];
  modal(a?'编辑相册':'新建相册',`${input('name','相册名称',a?.name||'',160,true)}
    ${desc(a?.description)}${select('visibility','相册可见性',optionList(vis,a?.visibility||'private'))}
    ${select('cover_id','相册封面',opt('','自动选择',!a?.cover_id)+photos.map(x=>opt(x.id,title(x)+' · '+vis[x.visibility],a.cover_id===x.id)).join(''))}
    <p class="ga-small">私密相册限制其中所有图片。链接相册通过链接展示其中的公开图。封面也受图片权限限制。</p>
    ${a?shareButton(a,true):''}`,'保存',p=>{
      if(!value(p,'name'))throw Error('请填写相册名称。');
      return commit({op:'album_save',...(a?{id:a.id}:{}),name:value(p,'name'),description:value(p,'description'),visibility:value(p,'visibility'),cover_id:value(p,'cover_id')||null});
  });
}
function sort(id,to){
  const ids=all().map(x=>x.id),from=ids.indexOf(id);
  if(from<0||to<0||to>=ids.length||!Number.isInteger(to))throw Error('请指定有效的位置。');
  ids.splice(from,1);ids.splice(to,0,id);
  return commit({op:tab==='albums'?'album_sort':'sort',ids},`已移至第 ${to+1} 位。`);
}
function move(id){
  const list=all(),n=list.findIndex(x=>x.id===id)+1;
  modal('调整顺序',`<p>${esc(title(list[n-1]))} · 第 ${n} / ${list.length} 位</p>
  ${field('移到第几位',`<input type="number" min="1" max="${list.length}" step="1" required name="pos" value="${n}">`)}
  <div class="ga-row">${btn('earlier','上移一位','',n<=1?'disabled':'')}${btn('later','下移一位','',n>=list.length?'disabled':'')}</div>`,'保存',p=>sort(id,Number(value(p,'pos'))-1));
  for(const [a,d] of [['earlier',-1],['later',1]])$(`dialog [data-act=${a}]`).onclick=()=>run(()=>sort(id,n-1+d));
}
function ask(heading,text,confirmText,fn){
  modal(heading,`<p>${esc(text)}</p>`,confirmText,fn,btn('close','取消','ga-text'));
}
function review(ids){
  modal(`通过 ${ids.length} 张投稿`,select('visibility','通过后的可见性',optionList(vis,'private'))+'<p class="ga-small">默认只对站长可见。选择公开将立即加入图库。</p>','确认通过',p=>commit({op:'approve',ids,visibility:value(p,'visibility')},'已通过审核。'));
}

function uploader(files=[]){
  modal('上传图片',`
    <label class="ga-drop" id="ga-drop" for="ga-files" role="button" tabindex="0">
      <strong>选择图片，或拖到这里</strong><span class="ga-small">支持粘贴 · 单张 ≤ ${bytes(data.max_file_bytes)} · 默认私密</span>
      <span class="ga-small">JPG / PNG / WebP / GIF / AVIF · HEIC 取决于服务器支持</span>
    </label><input id="ga-files" type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif,.heic,.heif" multiple>
    <div class="ga-small">展开每张图片下方的「上传信息」可编辑标题、标签与权限。原图会保留 EXIF 和可能的定位信息。</div>
    <div id="ga-queue" class="ga-queue"></div>`,
    '',null,`<div id="ga-total" class="ga-small" role="status"></div><div class="ga-row">${btn('stop','取消全部','','hidden')}${btn('start','开始上传','ga-primary','disabled')}</div>`);
  const drop=$('#ga-drop');
  drop.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();$('#ga-files').click()}};
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
  drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');addFiles(e.dataTransfer.files)};
  addFiles(files);
}
function addFiles(files){
  if(uploading)return;
  for(const file of files){
    const i=queue.length,x={file,url:URL.createObjectURL(file),state:'wait',progress:0};
    const div=document.createElement('div');div.className='ga-q ga-col';div.dataset.index=i;
    const base=file.name.replace(/\.[^.]+$/,'').slice(0,160);
    div.innerHTML=`<div class="ga-qline">
      <img alt="预览" class="ga-mini" src="${esc(x.url)}" loading="lazy">
      <div><b title="${esc(file.name)}">${i+1}. ${esc(file.name)}</b>
      <div class="ga-qstatus ga-small" role="status"></div><progress aria-label="文件 ${i+1} 上传进度" value="0" max="100"></progress></div>
      <div class="ga-ctrl">${btn('cancel','取消')}${btn('retry','重试','','hidden')}</div>
      </div>
      <details ${!i?'open':''}><summary>上传信息</summary><fieldset class="ga-col">${meta({title:base,allow_download:true})}</fieldset></details>`;
    x.el=div;queue.push(x);
    $('#ga-queue').append(div);
    if(file.size>data.max_file_bytes||!file.size){
      x.state='error';x.error=file.size?'超出单张上限':'空文件';
    }
    updateItem(x);
  }
  totals();
}
function totals(){
  const wait=queue.filter(x=>x.state==='wait').length,done=queue.filter(x=>x.state==='done').length;
  $('#ga-total').textContent=queue.length?`共 ${queue.length} 张，完成 ${done}，等待 ${wait}`:'尚未选择图片';
  $('[data-act=start]').disabled=uploading||!wait;
  $('[data-act=start]').textContent=uploading?'正在上传…':'开始上传';
  $('[data-act=stop]').hidden=!uploading;$('#ga-files').disabled=uploading;
  $('#ga-drop').classList.toggle('ga-disabled',uploading);
}
function updateItem(x){
  const el=x.el,s=x.state;el.dataset.state=s;
  $('.ga-qstatus',el).textContent=bytes(x.file.size)+' · '+({wait:'等待上传',running:x.progress===100?'正在处理':x.progress+'%',done:'已完成',error:x.error,canceled:'已取消'}[s]||'');
  $('[data-act=cancel]',el).hidden=!['wait','running'].includes(s);
  $('[data-act=retry]',el).hidden=!['error','canceled'].includes(s);
  $('[data-act=retry]',el).disabled=uploading;
  $('fieldset',el).disabled=s==='running'||s==='done';
  $('progress',el).value=x.progress;
}
function cancel(x){
  if(x.state==='running')x.control.abort();
  if(x.state==='wait'){x.state='canceled';updateItem(x);totals()}
}
async function start(only){
  if(busy||uploading)return;
  uploading=true;notify('');totals();
  try{
    for(const x of only?[only]:queue){
      if(!only&&x.state!=='wait')continue;
      x.state='running';x.control=new AbortController();x.progress=0;updateItem(x);
      try{
        if(!x.file.size||x.file.size>data.max_file_bytes)throw Error('空文件或超过单张上限');
        const m=metadata(x.el);dirty=true;
        const result=await G.upload(x.file,m,p=>{x.progress=Math.min(100,Math.max(0,Math.round(p)));updateItem(x)},x.control.signal);
        if(result?.duplicate)throw Error('图片重复，相同文件已存在。');
        x.state='done';x.progress=100;$('details',x.el).open=false;
      }catch(e){x.state=x.control.signal.aborted?'canceled':'error';x.error=err(e)}
      x.control=null;updateItem(x);totals();
    }
  }finally{
    uploading=false;queue.forEach(updateItem);totals();
    if(queue.some(x=>x.state==='error'))notify('有文件未成功，请检查原因，修改后可单独重试。',true);
    else if(queue.every(x=>x.state==='done'))notify('本批已上传。关闭窗口返回图库管理。');
  }
}
function importBackup(file){
  if(!file)return;
  if(data.max_restore_bytes&&file.size>data.max_restore_bytes){notify('备份超过恢复上限 '+bytes(data.max_restore_bytes)+'。',true);return}
  ask('导入备份',`确认恢复 ${file.name}？将写入备份中的图片、配乐及相册，包括其原有的公开权限。相同哈希的图片会跳过。`,'确认导入',async()=>{
    notify('正在读取备份，请勿关闭页面。');
    const result=await G.restore(file);$('dialog').close();
    await refresh();draw();notify(`导入完成：新增 ${result.added} 张，跳过 ${result.skipped} 张重复图片。`+(result.audio_added!=null?`配乐新增 ${result.audio_added} 首，跳过 ${result.audio_skipped} 首。`:""));
  });
}
function clear(){
  selected.clear();search='';filter=albumFilter='all';
}
function leave(){
  stopPreview();
  resetQueue();save=null;data=null;
  app.textContent='';app.hidden=true;pub.hidden=false;
  document.body.classList.remove('admin-active');
  window.closeAdmin?.();
}
app.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||busy)return;
  if(b.dataset.tab){tab=b.dataset.tab;clear();draw();return}
  const a=b.dataset.act,id=b.dataset.id,ids=id?[id]:[...selected],x=id&&data?.images.find(x=>x.id===id),album=id&&data?.albums.find(x=>x.id===id);
  if(a==='cancel'){cancel(queue[+b.closest('.ga-q').dataset.index]);return}
  if(a==='stop'){queue.forEach(cancel);return}
  if(a==='close'){closeDialog();return}
  if(uploading)return;
  if(a&&/^(track|show)-/.test(a)){musicAction(a,id,b);return}
  switch(a){
    case 'back':leave();break;
    case 'login':window.openAdmin();break;
    case 'refresh':run(async()=>{clear();await refresh();draw()});break;
    case 'upload':uploader();break;
    case 'start':start();break;
    case 'retry':start(queue[+b.closest('.ga-q').dataset.index]);break;
    case 'edit':editor(x);break;
    case 'inspect':editor(x,true);break;
    case 'bulk':bulk(ids);break;
    case 'clear':selected.clear();selectionUI();break;
    case 'album-new':albumEditor();break;
    case 'album-edit':albumEditor(album);break;
    case 'album-delete':ask('删除相册',`删除「${album.name}」？相片不会被删除，将移至未分类。受限相册中的图片会保留访问限制。`,'删除相册',()=>commit({op:'album_delete',id},'相册已删除，原图已保留。'));break;
    case 'move':move(id);break;
    case 'zip':run(async()=>{if(ids.length>200)throw Error('每次最多打包 200 张，请分批下载。');await G.zip(ids,true);notify('已请求下载 ZIP。')});break;
    case 'share':run(()=>share(x,false));break;
    case 'share-album':run(()=>share(album,true));break;
    case 'guest':run(()=>commit({op:'settings',guest_enabled:!data.guest_enabled},data.guest_enabled?'已关闭访客投稿。':'已开放访客投稿。'));break;
    case 'trash':ask('移入回收站',`将 ${ids.length} 张图片移入回收站？之后可以恢复。`,'移入回收站',()=>commit({op:'trash',ids},'已移入回收站。'));break;
    case 'restore':ask('恢复图片',`恢复 ${ids.length} 张图片及原有的可见性？`,'恢复',()=>commit({op:'restore',ids},'已恢复。'));break;
    case 'purge':ask('彻底删除图片',`将永久删除 ${ids.length} 张图片和它们的原文件。此操作无法撤销。`,'继续',()=>{
      if(confirm(`最后确认：永久删除这 ${ids.length} 张图片？`))return commit({op:'purge',ids},'图片已彻底删除。');
    });break;
    case 'reject':ask('拒绝投稿',`拒绝并删除 ${ids.length} 张待审投稿？无法恢复。`,'拒绝并删除',()=>commit({op:'reject',ids},'已拒绝投稿。'));break;
    case 'approve':review(ids);break;
    case 'backup':run(async()=>{await G.backup();notify('已请求导出备份，请检查下载结果。')});break;
    case 'import':$('#ga-archive').click();break;
    case 'remove-demo':ask('移除示例', '本次只会移除程序生成的示例相册和示例图片。此操作不可撤销。','移除示例',()=>commit({op:'remove_demo'},'已移除示例。'));break;
  }
});
app.addEventListener('input',e=>{
  if(e.target.id==='ga-search'){selected.clear();search=e.target.value;relist()}
});
app.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='ga-archive'){importBackup(t.files?.[0]);t.value='';return}
  if(t.id==='ga-files'){addFiles(t.files||[]);t.value='';return}
  if(t.id==='ga-filter'||t.id==='ga-album'){
    selected.clear();if(t.id==='ga-filter')filter=t.value;else albumFilter=t.value;relist();return
  }
  if(t.id==='ga-all'){selected=t.checked?new Set(visible().map(x=>x.id)):new Set();selectionUI()}
  else if(t.dataset.check){if(t.checked)selected.add(t.dataset.check);else selected.delete(t.dataset.check);selectionUI()}
});
document.addEventListener('paste',e=>{
  if(app.hidden||!data?.admin||busy||uploading)return;
  const f=[...(e.clipboardData?.files||[])];if(!f.length)return;
  if($('dialog[open]')&&!$('#ga-files'))return;
  e.preventDefault();if($('#ga-files'))addFiles(f);else uploader(f);
});
app.addEventListener('dragstart',e=>{
  if(!e.target.closest('.ga-drag')||!ordered()||busy)return;
  dragId=e.target.closest('[data-row]').dataset.row;
  e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragId);
});
function dragStop(){
  dragId='';$$('.ga-dropbefore').forEach(el=>el.classList.remove('ga-dropbefore'));
}
app.addEventListener('dragend',dragStop);
app.addEventListener('dragover',e=>{
  if(dragId){
    const row=e.target.closest('[data-row]');
    if(row){e.preventDefault();$$('.ga-dropbefore').forEach(x=>x.classList.remove('ga-dropbefore'));row.classList.add('ga-dropbefore')}
  }else if(e.dataTransfer?.types.includes('Files'))e.preventDefault();
});
app.addEventListener('drop',e=>{
  if(e.dataTransfer?.types.includes('Files')){
    e.preventDefault();if(busy||uploading||!data||e.target.closest('#ga-drop'))return;
    if($('#ga-files'))addFiles(e.dataTransfer.files);else if(!$('dialog[open]'))uploader(e.dataTransfer.files);
    return;
  }
  const row=e.target.closest('[data-row]');
  if(!row||!dragId||busy||!ordered())return;
  e.preventDefault();
  const id=dragId;dragStop();
  if(id!==row.dataset.row)run(()=>sort(id,all().findIndex(x=>x.id===row.dataset.row)));
});
window.openAdmin=async()=>{
  if(loading||busy||uploading)return;
  loading=true;
  try{
    await refresh();
    tab='active';clear();draw();
  }catch(e){
    data=null;
    app.innerHTML=`<section class="ga-empty"><h2>管理端未解锁</h2><p>${esc(err(e))}</p><p>请使用已授权的站长账户完成 Cloudflare Access 验证。</p><div class="ga-row">${btn('back','返回图库')}${btn('login','重试','ga-primary')}</div></section>`;
  }finally{
    pub.hidden=true;app.hidden=false;document.body.classList.add('admin-active');loading=false;window.scrollTo(0,0);
  }
};

})();

