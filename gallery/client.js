/* Production adapter. No fallback to a local gallery; the demo build swaps this file. */
(()=>{
'use strict';
const base='/gallery/api/', key=()=>new URL(location.href).searchParams.get('token')||'', csrf={};
const albums=new Map();
function link(path,params={}) {
 const u=new URL(base+path,location.origin);
 for(const [k,v] of Object.entries(params)) if(v) u.searchParams.set(k,v);
 return u.href
}
function share(item,album=false){
 const u=new URL('/gallery/',location.origin);
 u.searchParams.set(album?'album':'photo',item.id);
 const parent=album?null:albums.get(item.album_id);
 const secret=item.visibility==='link'?item.token||key():parent?.visibility==='link'?parent.token||key():'';
 if(secret) u.searchParams.set('token',secret);
 return u.href
}
function error(status,b){return new Error(b?.error||({401:'请先通过站长身份验证',403:'暂无访问权限，请登录或刷新重试',413:'文件超过限制',429:'操作太频繁，请稍后重试'}[status])||'请求未完成，请重新尝试')}
async function json(path,options){
 const r=await fetch(path,{cache:'no-store',credentials:'same-origin',...options});
 const b=await r.json().catch(()=>null);
 if (!r.ok||!b||b.error) throw error(r.status,b);
 return b
}
async function state(admin=false){
 const data=await json(link(admin?'admin/state':'state',{token:admin?'':key()}));
 csrf[admin]=data.csrf;
 for(const a of data.albums) albums.set(a.id,a);
 return data
}
async function headers(admin=true){
 if(!csrf[admin]) await state(admin);
 if(!csrf[admin]) throw Error('无法验证请求来源，请刷新页面');
 return {'X-Gallery-CSRF':csrf[admin]}
}
const action=async body=>json(link('admin/action'),{method:'POST',headers:{...await headers(),'Content-Type':'application/json'},body:JSON.stringify(body)});
const media=(o,variant,admin=false)=>link((admin?'admin/':'')+'media/'+encodeURIComponent(o.id||o)+'/'+variant,{token:admin?'':key()});
const audio=(o,admin=false)=>link((admin?'admin/':'')+'audio/'+encodeURIComponent(o.id),{token:admin?'':key()});
const uploadAudio=(file,name,progress,signal)=>upload(file,{name},progress,signal,false,true);
async function upload(file,meta={},progress,signal,guest=false,sound=false){
 const h=await headers(!guest);
 return new Promise((ok,fail)=>{
   const x=new XMLHttpRequest(), f=new FormData();
   f.append('meta',JSON.stringify(meta));f.append('file',file);
   x.open('POST',link(guest?'submit':sound?'admin/audio':'admin/upload'));
   for(const [k,v] of Object.entries(h))x.setRequestHeader(k,v);
   const abort=()=>x.abort();
   if(signal?.aborted)return fail(new DOMException('已取消','AbortError'));
   signal?.addEventListener('abort',abort,{once:true});
   x.upload.onprogress=e=>{if(e.lengthComputable)progress?.(Math.round(100*e.loaded/e.total))};
   x.onloadend=()=>signal?.removeEventListener('abort',abort);
   x.onabort=()=>fail(new DOMException('已取消','AbortError'));
   x.onerror=()=>fail(Error('网络中断，请重试'));
   x.onload=()=>{let b;try{b=JSON.parse(x.responseText)}catch{}
      if(x.status>=200&&x.status<300&&b&&!b.error){progress?.(100);ok(b)}else fail(error(x.status,b))};
   x.send(f)
 })
}
function download(url){const a=document.createElement('a');a.href=url;a.download='';document.body.append(a);a.click();a.remove()}
const zip=async(ids,admin=false,albumId=null)=>{
 if(!ids.length)throw Error('还没有可下载的照片');
 // Keep request lines short; each ZIP goes directly to disk instead of browser RAM.
 const url=link((admin?'admin/':'')+'zip',{ids:albumId?'':ids.join(','),album:albumId,token:admin?'':key()});
 if(url.length>=8100)throw Error('选择太多，请分批下载或使用相册下载');
 download(url)
};
const backup=async()=>download(link('admin/backup'));
async function restore(file){
 const f=new FormData();f.append('file',file);
 return json(link('admin/restore'),{method:'POST',headers:await headers(),body:f})
}
window.G=Object.freeze({state,action,upload,audio,uploadAudio,zip,media,share,backup,restore,demo:false});
})();
