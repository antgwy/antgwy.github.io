/* Public gallery. Data comes from the same API as the owner tools, never from their cache. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const paths={
 back:'M20 12H4m7-7-7 7 7 7',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
 search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
 filters:'M3 7h3m5 0h10M3 17h10m5 0h3M6 4v6h5V4zM13 14v6h5v-6z',
 check:'M5 11l5 5L21 5M21 12v7q0 2-2 2H5q-2 0-2-2V5q0-2 2-2h10',
 masonry:'M3 3h7v10H3zM14 3h7v6h-7zM3 17h7v4H3zM14 13h7v8h-7z',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 link:'M10 14l4-4M7 11 5 13a4.25 4.25 0 0 0 6 6l3-3M10 8l3-3a4.25 4.25 0 0 1 6 6l-2 2',
 download:'M4 16v5h16v-5M12 3v13m-5-5 5 5 5-5',
 close:'M5 5l14 14M19 5 5 19',play:'M6 3l14 9-14 9z',pause:'M7 4v16M17 4v16',
 zoom:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6M6 10h8m-4-4v8',
 fit:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6M6 10h8',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5',
 auto:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 2v20M14 5v14M16 6v12M18 8v8M20 10v4',
 dark:'M20 14A9 9 0 0 1 10 4 9 9 0 1 0 20 14Z',
 light:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
 star:'m12 2 3 6.5 7 .9-5.2 5 1.4 7.1L12 18l-6.2 3.5 1.4-7.1L2 9.4l7-.9Z',
 empty:'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M14 8h1',
 shuffle:'M3 5h2c6 0 8 14 14 14h3m-3-3 3 3-3 3M3 19h2q3 0 5-4m4-6q2-4 5-4h3m-3-3 3 3-3 3'
};
function icon(k){return '<svg class="g-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'}
document.querySelectorAll('[data-gicon]').forEach(n=>n.innerHTML=icon(n.dataset.gicon));
const el=(tag,c,txt)=>{const n=document.createElement(tag);if(c)n.className=c;if(txt!=null)n.textContent=txt;return n};
function pref(k,v){try{if(v===undefined)return localStorage.getItem('antgwy.gallery.'+k);localStorage.setItem('antgwy.gallery.'+k,v)}catch{}}
function button(id,ico,label){const b=$(id);b.innerHTML=icon(ico);b.title=label;b.setAttribute('aria-label',label)}
function theme(t){const list=['auto','light','dark'],name=['跟随系统','浅色','深色'];let i=Math.max(0,list.indexOf(t));document.documentElement.dataset.theme=list[i];button('theme',list[i],'主题：'+name[i]+'，切换至'+name[(i+1)%3]);$('theme').onclick=()=>{const v=list[(i+1)%3];pref('theme',v);theme(v);toast('主题：'+name[(i+1)%3])}}
theme(pref('theme'));
const box=$('lightbox'), guest=$('guestBox'), container=$('photos'), stage=$('gesture'), large=$('large');
let timer;
function toast(msg){const n=$('gToast');(box.open?box:guest.open?guest:document.body).append(n);n.textContent=msg;n.hidden=false;clearTimeout(timer);timer=setTimeout(()=>n.hidden=true,3200)}
const params=()=>new URL(location.href).searchParams;
const isAdmin=()=>/\/gallery\/admin(?:\/index\.html|\/)?$/.test(location.pathname);
const byName=(a,b)=>a.localeCompare(b,'zh-CN',{numeric:true});
const title=i=>i.title||'未命名照片';
const shot=i=>String(i.taken_at||i.created_at||'');
const date=i=>shot(i).slice(0,10);
const tags=i=>Array.isArray(i.tags)?i.tags:[];
const canDownload=i=>!!i.allow_download;
let images=[],albums=[],idx=[],showAlbums=false,layout=pref('layout')==='grid'?'grid':'masonry',loaded=false,picking=false,cols=0,request=0,errors=false;
let music={};
function showOptions(){
 const publicIds=new Set(images.filter(i=>i.visibility==='public'&&(!i.album_id||albumFor(i)?.visibility==='public')).map(i=>i.id));
 return {...music,albums,allImages:images,publicIds,admin:false}
}
function present(arr,album){
 if(!arr.length)return toast('目前没有可放映的照片');
 GalleryShow.open({...showOptions(),images:arr,album})
}
$('present').onclick=()=>present(idx,albums.find(a=>a.id===$('album').value));
$('presentSelected').onclick=()=>{
 const picks=images.filter(i=>selected.has(i.id));
 present(picks,albums.find(a=>picks.every(i=>i.album_id===a.id)))
};
const selected=new Set(),randomKeys=new Map();
const inAlbum=a=>images.filter(i=>i.album_id===a.id);
const albumFor=i=>albums.find(a=>a.id===i.album_id);
function setOpts(id,label,values){
 const s=$(id),old=s.value;
 s.replaceChildren(new Option(label,''));
 for(const [k,v] of values)s.add(new Option(v,k));
 if([...s.options].some(o=>o.value===old))s.value=old;
}
function busy(){
 container.classList.remove('g-masonry');
 container.replaceChildren();container.setAttribute('aria-busy','true');container.style.setProperty('--cols',numCols());
 for(let n=0;n<8;n++)container.append(el('div','g-skeleton'));
 $('empty').hidden=true
}
function empty(h,p,label,action){
 $('empty').hidden=false;
 $('empty').querySelector('h2').textContent=h;
 $('empty').querySelector('p').textContent=p;
 $('retry').hidden=!label;$('retry').textContent=label||'';$('retry').onclick=action||null;
}
function setMode(m){
 showAlbums=m;setPicking(false);
 $('allTab').setAttribute('aria-pressed',String(!m));$('albumTab').setAttribute('aria-pressed',String(m));
 $('galleryTools').querySelector('.g-actions').hidden=m;$('present').hidden=m;
 $('search').placeholder=m?'搜索相册名称、描述':'搜索标题、描述、标签';
 $('search').setAttribute('aria-label',$('search').placeholder);
 if(m)filters(false);
}
function removeDeepLink(){
 const u=new URL(location.href);
 if(!['token','photo','album','show'].some(k=>u.searchParams.has(k)))return false;
 const had=u.searchParams.has('token');
 ['photo','album','token','show','order','seed','page','ids'].forEach(k=>u.searchParams.delete(k));history.replaceState(null,'',u.href);
 return had
}
function clearFilters(){for(const k of ['search','album','tag','year'])$(k).value='';$('sharedHint').hidden=true}
function all(m=false){clearFilters();setMode(m);if(removeDeepLink())load(false);else draw()}
function filters(on){$('filtersPanel').hidden=!on;$('filters').setAttribute('aria-expanded',String(on))}
function chooseAlbum(a){clearFilters();setMode(false);$('album').value=a.id;draw();scrollTo(0,0)}
async function load(follow=true){
 const seq=++request;
 loaded=false;errors=false;
 busy();$('count').textContent='';$('galleryTools').hidden=true;$('gCollection').hidden=true;$('submitGuest').hidden=true;
 try{
  const s=await G.state(false);if(seq!==request)return;
  images=s.images;albums=s.albums;
  music={tracks:(s.tracks||[]).map(t=>({...t,url:G.audio(t)})),bgm_id:s.bgm_id||'builtin:1',bgm_list:s.bgm_list||[]};
  if(!Array.isArray(images)||!Array.isArray(albums))throw Error('图库数据暂不可用');
  images=images.filter(i=>i.visibility!=='private'&&(!i.status||i.status==='active'));
  albums=albums.filter(a=>a.visibility!=='private').sort((a,b)=>(a.sort_order||0)-(b.sort_order||0));
  $('submitGuest').hidden=!s.guest_enabled;
  setOpts('album','全部相册',albums.map(a=>[a.id,a.name]));
  setOpts('tag','全部标签',[...new Set(images.flatMap(tags))].sort(byName).map(t=>[t,t]));
  setOpts('year','全部年份',[...new Set(images.map(i=>date(i).slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort().reverse().map(y=>[y,y+' 年']));
  $('galleryTools').hidden=false;loaded=true;
  const q=params(),album=q.get('album'),photo=q.get('photo');
  if(follow&&q.get('show')==='1'){
   const a=albums.find(a=>a.id===album&&a.visibility==='public');
   if(a)chooseAlbum(a);else draw();
   if(!GalleryShow.fromURL({...showOptions(),images}))toast('演示链接无效或照片已不可见');
  }else if(follow&&(album||photo||q.has('token'))){
   const a=albums.find(a=>a.id===album),i=images.find(i=>i.id===photo);
   if(a)chooseAlbum(a);
   else draw();
   if(i){const n=idx.indexOf(i);if(n>=0)open(n)}
   if((album&&!a)||(photo&&!i)||(!album&&!photo)){
    $('sharedHint').hidden=false;$('sharedHint').textContent='链接已失效或无权访问，以下为可浏览内容。'
   }
  }else draw();
 }catch(e){
  if(seq!==request)return;
  errors=true;container.replaceChildren();empty('暂时无法访问图库',e.message||'请检查网络连接。','重新加载',()=>load());
 }finally{if(seq===request)container.setAttribute('aria-busy','false')}
}
function numCols(){const w=container.clientWidth||innerWidth-32;return w<570?2:w<980?3:4}
function findPhotos(){
 const q=$('search').value.trim().toLocaleLowerCase(),a=$('album').value,t=$('tag').value,y=$('year').value;
 const found=images.filter(i=>(!q||[title(i),i.description,...tags(i)].join(' ').toLocaleLowerCase().includes(q))&&(!a||i.album_id===a)&&(!t||tags(i).includes(t))&&(!y||date(i).slice(0,4)===y));
 const newest=(a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''));
 const sorter=$('sort').value;
 if(sorter==='random')for(const i of found)if(!randomKeys.has(i.id))randomKeys.set(i.id,Math.random());
 return found.sort(({curated:(a,b)=>Number(!!b.featured)-Number(!!a.featured)||(a.sort_order||0)-(b.sort_order||0)||newest(a,b),new:newest,old:(a,b)=>newest(b,a),name:(a,b)=>byName(title(a),title(b)),random:(a,b)=>randomKeys.get(a.id)-randomKeys.get(b.id)})[sorter])
}
function alignTiles(){
 if(showAlbums||layout!=='masonry'||!loaded||$('gallery').hidden)return;
 const cards=[...container.querySelectorAll('.g-tile')],gap=parseFloat(getComputedStyle(container).columnGap)||12;
 const spans=cards.map(card=>Math.ceil((card.getBoundingClientRect().height+gap)/4));
 cards.forEach((card,j)=>card.style.gridRowEnd='span '+Math.max(spans[j],1))
}
function draw(){
 if(!loaded)return;
 container.classList.toggle('g-masonry',!showAlbums&&layout==='masonry');
 cols=numCols();container.style.setProperty('--cols',cols);
 container.replaceChildren();$('empty').hidden=true;
 const q=$('search').value.trim().toLocaleLowerCase();
 const a=albums.find(v=>v.id===$('album').value);
 $('gCollection').hidden=!a||showAlbums;
 if(a&&!showAlbums){
  $('albumName').textContent=a.name;$('albumDesc').textContent=a.description||'';
  const available=inAlbum(a).filter(canDownload);
  $('presentAlbum').disabled=!inAlbum(a).length;$('presentAlbum').onclick=()=>present(inAlbum(a),a);
  $('albumZip').hidden=!available.length;$('albumZip').onclick=()=>zip(available,a);
  $('albumShare').onclick=()=>share(a,true);
 }
 $('filters').classList.toggle('active',!!($('tag').value||$('year').value||a));
 $('shuffle').hidden=$('sort').value!=='random';
 $('viewM').setAttribute('aria-pressed',String(layout==='masonry'));$('viewG').setAttribute('aria-pressed',String(layout==='grid'));
 if(showAlbums){
  const found=albums.filter(a=>(a.name+' '+(a.description||'')).toLocaleLowerCase().includes(q));
  $('count').textContent=found.length+' 个相册';
  if(!found.length)empty(q?'没有找到相册':'暂时没有公开相册','',q?'清除搜索':'浏览照片',()=>all(!!q));
  for(const a of found){
   const members=inAlbum(a),cover=members.find(i=>i.id===a.cover_id)||members[0];
   container.append(tile(cover,a.name,members.length+' 张',1.25,()=>chooseAlbum(a),true));
  }
  return
 }
 idx=findPhotos();
 $('count').textContent=idx.length+' 张';
 $('pick').disabled=!idx.length&&!picking;$('present').disabled=!idx.length;
 if(!idx.length)empty(images.length?'没有匹配的照片':'暂时没有公开照片',images.length?'可以更换关键词或筛选条件。':'',images.length?'清除筛选':'刷新',images.length?()=>all():()=>load());
 const frag=document.createDocumentFragment();
 idx.forEach((i,n)=>{
  const ratio=layout==='grid'?1:Math.max(.38,Math.min(3,i.width/i.height||1.35));
  frag.append(tile(i,title(i),date(i),ratio,()=>picking?toggle(i):open(n),false))
 });
 container.append(frag);alignTiles();updateSelection()
}
function tile(image,name,details,ratio,action,collection){
 const wrap=el('div','g-tile'),b=el('button','g-tileBtn'),f=el('span','g-frame');
 f.style.setProperty('--ratio',ratio);
 b.type='button';b.onclick=action;b.setAttribute('aria-label',(collection?'打开相册：':picking?'选择：':'查看：')+name);
 if(image){
  const pic=el('img');pic.alt='';pic.loading='lazy';pic.decoding='async';pic.width=image.width||500;pic.height=image.height||400;
  f.append(pic);
  const retry=el('button','g-btn g-error','重新加载');retry.hidden=true;retry.setAttribute('aria-label','重新加载：'+name);
  retry.onclick=()=>{retry.hidden=true;pic.src=G.media(image,'thumb')};
  pic.onload=()=>{pic.classList.add('ready');retry.hidden=true};
  pic.onerror=()=>{retry.hidden=false};
  pic.src=G.media(image,'thumb');wrap.append(retry);
  if(!collection){
   b.dataset.open=image.id;
   if(picking){b.disabled=false;b.setAttribute('aria-pressed',String(selected.has(image.id)));
     const chip=el('span','g-chip');chip.textContent=b.disabled?'仅浏览':selected.has(image.id)?'✓':'';f.append(chip)}
  }
 }else{f.classList.add('g-fallback');f.innerHTML=icon('empty')}
 const label=el('span','g-label');
 if(image?.featured&&!collection){const s=el('span');s.innerHTML=icon('star');s.title='精选';label.append(s)}
 label.append(el('b','',name),el('small','',details));b.append(f,label);wrap.prepend(b);return wrap
}
function setPicking(on){picking=on;selected.clear();$('selection').hidden=!on;$('pick').setAttribute('aria-pressed',String(on));updateSelection()}
function toggle(i){if(selected.has(i.id))selected.delete(i.id);else selected.add(i.id);updateSelection()}
function updateSelection(){
 if(!picking)return;
 $('selectedCount').textContent='已选 '+selected.size;
 const eligible=images.filter(i=>selected.has(i.id)&&canDownload(i)).length;
 $('zip').disabled=!eligible;$('zip').textContent=eligible===selected.size?'下载 ZIP':'下载 '+eligible+' 张';
 $('presentSelected').disabled=!selected.size;
 $('selectAll').textContent=idx.some(i=>!selected.has(i.id))?'全选':'取消全选';
 for(const b of container.querySelectorAll('[data-open]:not(:disabled)')){
  const yes=selected.has(b.dataset.open);b.setAttribute('aria-pressed',String(yes));const n=b.querySelector('.g-chip');if(n)n.textContent=yes?'✓':''
 }
}
async function zip(list,album){
 const ids=list.filter(canDownload).map(i=>i.id);
 if(!ids.length)return toast('未选择允许下载的照片');
 if(!album&&ids.length>200)return toast('多选每次最多 200 张，请分批或按相册下载');
 const b=$(album?'albumZip':'zip');b.disabled=true;
 try{await G.zip(ids,false,album?.id);toast('已请求打包 '+ids.length+' 张原图')}
 catch(e){toast(e.message)}finally{b.disabled=false}
}
async function share(i,collection=false){
 if(i.visibility==='private')return;
 const u=new URL(G.share(i,collection),location.href);
 const linkOnly=i.visibility==='link'||(!collection&&albumFor(i)?.visibility==='link');
 if(!linkOnly)u.searchParams.delete('token');
 const hint=G.demo?'演示链接仅适用于本浏览器':linkOnly?'已复制专属链接，请仅发送给受信任的人':'链接已复制';
 try{await navigator.clipboard.writeText(u.href);toast(hint)}
 catch{window.prompt('复制链接'+(G.demo?'（本机演示）':''),u.href)}
}
let slide=0,playing=0,scale=1,x=0,y=0,lastTap=null,start=null,pair=null;
const pointers=new Map();
function project(){
 const bx=Math.max(0,(large.offsetWidth*scale-stage.clientWidth)/2),by=Math.max(0,(large.offsetHeight*scale-stage.clientHeight)/2);
 x=Math.max(-bx,Math.min(x,bx));y=Math.max(-by,Math.min(y,by));
 large.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+scale+')';stage.style.cursor=scale>1?'grab':'zoom-in'
}
function zoom(next,cx,cy){
 const rect=stage.getBoundingClientRect(),nx=(cx??(rect.left+rect.width/2))-rect.left-rect.width/2,ny=(cy??(rect.top+rect.height/2))-rect.top-rect.height/2;
 const z=Math.max(1,Math.min(6,next));x=nx-(nx-x)*z/scale;y=ny-(ny-y)*z/scale;scale=z;project();
 button('zoom',scale===1?'zoom':'fit',scale===1?'放大':'适应屏幕');
}
function pairNow(){
 const [a,b]=[...pointers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
}
stage.onpointerdown=e=>{
 if(e.button!==0)return;
 // Synthetic accessibility/QA events have no active OS pointer to capture.
 if(e.isTrusted){try{stage.setPointerCapture(e.pointerId)}catch(error){if(error.name!=='NotFoundError')throw error}}
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointers.size===1){start={x:e.clientX,y:e.clientY,ox:x,oy:y,t:performance.now()};pair=null}
 else{pair=pairNow();start=null;lastTap=null;pause()}
};
stage.onpointermove=e=>{
 if(!pointers.has(e.pointerId))return;
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pair&&pointers.size>=2){
  const curr=pairNow();x+=curr.x-pair.x;y+=curr.y-pair.y;zoom(scale*curr.d/pair.d,curr.x,curr.y);pair=curr
 }else if(start&&scale>1){x=start.ox+e.clientX-start.x;y=start.oy+e.clientY-start.y;project()}
};
function drop(e){
 if(!pointers.delete(e.pointerId))return;
 if(pair||e.type!=='pointerup'){if(!pointers.size)pair=null;start=null;return}
 if(!start)return;
 const dx=e.clientX-start.x,dy=e.clientY-start.y,now=performance.now(),dt=now-start.t;start=null;
 if(scale===1&&Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.4&&dt<1200){lastTap=null;step(dx<0?1:-1);return}
 if(Math.hypot(dx,dy)>9||dt>350){lastTap=null;return}
 if(lastTap&&now-lastTap.t<340&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<35){
  pause();zoom(scale===1?2.5:1,e.clientX,e.clientY);lastTap=null
 }else lastTap={x:e.clientX,y:e.clientY,t:now}
}
stage.onpointerup=drop;stage.onpointercancel=drop;stage.onlostpointercapture=drop;
stage.addEventListener('wheel',e=>{e.preventDefault();pause();zoom(scale*(e.deltaY<0?1.15:1/1.15),e.clientX,e.clientY)},{passive:false});
function pause(){clearInterval(playing);playing=0;button('play','play','幻灯片播放');$('play').setAttribute('aria-pressed','false')}
function showInfo(on){$('info').hidden=!on;$('boxInfo').setAttribute('aria-expanded',String(on));project()}
function meta(k,v){if(v)$('metadata').append(el('dt','',k),el('dd','',v))}
function paint(){
 const i=idx[slide],name=title(i);
 lastTap=null;start=null;pair=null;pointers.clear();zoom(1);
 $('ordinal').textContent=(slide+1)+'/'+idx.length;
 $('caption').textContent=name;
 $('prev').hidden=$('next').hidden=$('play').hidden=idx.length<2;
 const link=$('original');link.hidden=!canDownload(i);link.removeAttribute('href');
 if(!link.hidden){link.href=G.media(i,'original');link.download=G.demo?(i.original_name||i.filename||(link.href.startsWith('blob:')?'':name+'.jpg')):''}
 $('metaTitle').textContent=name;$('metaDescription').textContent=i.description||'';$('metaDescription').hidden=!i.description;
 $('metadata').replaceChildren();meta('相册',albumFor(i)?.name);meta('标签',tags(i).join(' · '));
 meta('拍摄时间',i.taken_at&&String(i.taken_at).replace('T',' ').replace('Z',''));
 meta('相机参数',typeof i.camera==='string'?i.camera:'');
 meta('尺寸',i.width&&i.height&&i.width+' × '+i.height);meta('原图大小',i.size&&(i.size>1048576?(i.size/1048576).toFixed(2)+' MB':Math.ceil(i.size/1024)+' KB'));
 $('reloadImage').hidden=true;large.className='loading';large.alt=name;
 large.onload=()=>{large.className='';project()};large.onerror=()=>{large.className='';$('reloadImage').hidden=false;pause()};
 large.src=G.media(i,'preview');
}
function open(n){if(!idx[n])return;slide=n;box.showModal();showInfo(false);paint()}
function step(by){if(idx.length<2)return;slide=(slide+by+idx.length)%idx.length;paint()}
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('boxClose').onclick=()=>box.close();
$('reloadImage').onclick=paint;$('boxShare').onclick=()=>share(idx[slide]);
$('boxInfo').onclick=()=>showInfo($('info').hidden);
$('zoom').onclick=()=>{pause();zoom(scale===1?2.5:1)};
$('play').onclick=()=>{
 if(playing){pause();return}
 zoom(1);playing=setInterval(()=>step(1),4500);button('play','pause','暂停幻灯片');$('play').setAttribute('aria-pressed','true')
};
box.addEventListener('close',()=>{pause();large.onload=large.onerror=null;large.removeAttribute('src');pointers.clear();if(params().has('photo'))all();else if(cols!==numCols())draw()});
box.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey)return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowLeft'?-1:1)}
 if(e.key==='Escape'){e.preventDefault();box.close()}
 if(e.key==='+'||e.key==='-'){e.preventDefault();pause();zoom(scale+(e.key==='+'?.5:-.5))}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
$('allTab').onclick=()=>all(false);$('albumTab').onclick=()=>all(true);
$('filters').onclick=()=>filters($('filtersPanel').hidden);
$('exitAlbum').onclick=()=>all(false);$('reset').onclick=()=>all(false);
for(const k of ['album','tag','year','sort'])$(k).onchange=draw;
$('search').oninput=draw;
$('shuffle').onclick=()=>{randomKeys.clear();draw()};
$('viewM').onclick=()=>{pref('layout',layout='masonry');draw()};
$('viewG').onclick=()=>{pref('layout',layout='grid');draw()};
$('pick').onclick=()=>{setPicking(!picking);draw()};
$('pickEnd').onclick=()=>{setPicking(false);draw()};
$('selectAll').onclick=()=>{
 const more=idx.some(i=>!selected.has(i.id));
 if(more)idx.forEach(i=>selected.add(i.id));else selected.clear();
 updateSelection()
};
$('zip').onclick=()=>zip(images.filter(i=>selected.has(i.id)));
window.addEventListener('resize',()=>{if(box.open)project();if(loaded&&!$('gallery').hidden){if(cols!==numCols()&&!box.open)draw();else alignTiles()}});
let guestAbort;
$('submitGuest').onclick=()=>{$('guestStatus').textContent='';guest.showModal()};
$('guestClose').onclick=()=>guest.close();
guest.onclose=()=>guestAbort?.abort();
$('guestForm').onsubmit=async e=>{
 e.preventDefault();if(guestAbort)return;
 const file=$('guestFile').files[0];if(!file)return;
 const bar=$('guestProgress'),send=$('guestSend'),status=$('guestStatus');
 bar.value=0;bar.hidden=false;send.disabled=true;status.textContent='正在提交…';
 guestAbort=new AbortController();
 try{
  await G.upload(file,{title:$('guestName').value.trim(),description:$('guestDesc').value.trim()},n=>bar.value=n,guestAbort.signal,true);
  $('guestForm').reset();status.textContent=G.demo?'已加入本机演示待审队列。':'已提交，等待站长审核。';
 }catch(e){status.textContent=e.name==='AbortError'?'已取消':e.message||'投稿失败，请重试'}
 finally{guestAbort=null;bar.hidden=true;send.disabled=false}
};
window.closeAdmin=()=>{
 document.body.classList.remove('admin-active');$('admin').hidden=true;$('gallery').hidden=false;
 if(isAdmin()&&!G.demo){location.assign('/gallery/');return}
 clearFilters();setMode(false);load(false)
};
$('manage').onclick=()=>{
 if(!G.demo&&!isAdmin()){location.assign('/gallery/admin/');return}
 enterAdmin()
};
async function enterAdmin(){
 try{await window.openAdmin()}
 catch(e){toast(e.message||'请完成站长身份验证')}
}
window.addEventListener('DOMContentLoaded',()=>{
 $('demoBanner').hidden=!window.G?.demo;
 if(isAdmin()){if(!window.G?.demo){$('gallery').hidden=true;enterAdmin();return}}
 load()
});
window.addEventListener('pageshow',e=>{if(!e.persisted)return;if(isAdmin())location.reload();else if(!box.open)load()})
})();
