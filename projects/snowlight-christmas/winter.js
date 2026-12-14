'use strict';
const $=id=>document.getElementById(id);
const stage=$('stage'), sky=$('sky'), cx=sky.getContext('2d',{alpha:true}), reduce=matchMedia('(prefers-reduced-motion: reduce)');
const TAU=Math.PI*2, rnd=(a,b)=>a+Math.random()*(b-a), clamp=v=>Math.max(0,Math.min(v,1)), ease=x=>1-Math.pow(1-x,3);
const colors=['#fff5e0','#ffe2a0','#d5efe9','#fff6ef','#d8aca5','#fbefbe'];
let w,h,small,tx,cy,th,rr,dpr, points=[], belt=[], dust=[], stars=[], snow=[], burst=[], bloom=[], start, prev=0, phase='', sent=false, fire=0, snowOn=true, raf=0;
const mark=(x,y,r,c,a)=>{if(a<=0)return;cx.globalAlpha=a;cx.fillStyle=c;cx.fillRect(x-r/2,y-r/2,r,r)};
function glow(x,y,r,c,a){cx.globalAlpha=a;const g=cx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,c);g.addColorStop(1,'transparent');cx.fillStyle=g;cx.fillRect(x-r,y-r,r*2,r*2)}
function resize(){
  w=stage.clientWidth;h=stage.clientHeight;small=w<=720;
  dpr=Math.min(window.devicePixelRatio||1,1.75);sky.width=Math.round(w*dpr);sky.height=Math.round(h*dpr);cx.setTransform(dpr,0,0,dpr,0,0);
  tx=w*(small?.50:.674);th=Math.min(h*(small?.445:.665),w*(small?.86:.53));cy=h*(small?.15:.145);rr=th*.345;
  points=Array.from({length:small?4300:8100},(_,i)=>{
    let y=Math.pow(Math.random(),.82),a=rnd(0,TAU),r=(Math.random()<.64?rnd(.7,1):Math.sqrt(Math.random()))*(.035+y*.965), ring=.94+.065*Math.cos(y*TAU*10), z=r*Math.sin(a);
    return {x:r*Math.cos(a)*ring,z,y,a:rnd(0,TAU),spin:rnd(.5,1.95),s:rnd(.78,2.05),c:colors[i%colors.length],delay:rnd(0,.46),sx:rnd(-.2,1.2)*w,sy:rnd(-.22,1.15)*h,lit:rnd(.48,1),pulse:rnd(0,TAU)};
  });
  belt=Array.from({length:small?350:630},(_,i,a)=>i); // visualized as a continuous luminous coil
  dust=Array.from({length:small?870:1680},(_,i)=>({a:rnd(0,TAU),r:rnd(.55,2.1),s:rnd(.5,1.8),a0:rnd(.16,.68),c:colors[i%3]}));
  stars=Array.from({length:small?165:285},()=>({x:rnd(0,w),y:rnd(0,h),r:rnd(.6,2.1),o:rnd(.12,.62),p:rnd(0,TAU)}));
  snow=Array.from({length:small?68:115},()=>({x:rnd(0,w),y:rnd(0,h),r:rnd(.7,2.5),p:rnd(0,TAU),v:rnd(8,27)}));
}
function ribbon(t,vis){
  for(let side=0;side<2;side++){
    for(let i=0;i<belt.length-1;i++){
      const y=i/(belt.length-1),a=y*TAU*6.15+t*.37,sin=Math.sin(a);
      if((sin>0?1:0)!==side)continue;
      const n=(i+1)/(belt.length-1),na=n*TAU*6.15+t*.37;
      cx.globalAlpha=vis*(side?.86:.29);cx.strokeStyle=side?'#ffe3b6':'#f5d7bd';cx.lineWidth=side?1.48:.76;
      cx.beginPath();cx.moveTo(tx+Math.cos(a)*rr*y,cy+y*th+sin*rr*y*.23);
      cx.lineTo(tx+Math.cos(na)*rr*n,cy+n*th+Math.sin(na)*rr*n*.23);cx.stroke();
      if(side&&i%3===0) mark(tx+Math.cos(a)*rr*y,cy+y*th+sin*rr*y*.23,1.9,'#fff7e6',vis*.48);
    }
  }
}
function setPhase(p,label){if(p===phase)return;phase=p;stage.dataset.phase=p;$('phase').textContent=label}
function createBurst(){
  const n=small?640:1240;
  burst=Array.from({length:n},(_,i)=>{const a=rnd(0,TAU),v=rnd(.23,1.04),scale=Math.hypot(w,h),p=rnd(.84,1.7);return {a,x:Math.cos(a)*scale*v,y:Math.sin(a)*scale*v,p,r:rnd(.65,2.6),c:colors[i%6]}});
}
function firework(t){
  const sides=fire++%2;
  const x=small?(sides?.81:.19)*w:(sides?.89:.48)*w,y=h*rnd(.14,.39),color=fire%3===0?'#efb0ba':fire%3===1?'#f5cd82':'#bfe4db';
  bloom.push({x,y,t,c:color,r:Math.min(w,h)*rnd(.10,.19),spr:Array.from({length:small?40:62},(_,i)=>({a:i*.63+rnd(-.15,.15),r:rnd(.37,1),l:rnd(.7,1.2)}))});
}
function frame(now){
  const t=(now-start)/1000,dt=Math.min(.045,(now-(prev||now))/1000),still=reduce.matches;prev=now;
  const a=still?19:t;
  if(a<4.15)setPhase('gather','星光正在汇聚');else if(a<5.35)setPhase('burst','星树点亮');else setPhase('revealed','雪夜来信已送达');
  cx.globalAlpha=1;cx.clearRect(0,0,w,h);
  for(const q of stars){mark(q.x,q.y,q.r,'#d3e6dc',q.o*(.79+.21*Math.sin(a*.7+q.p)))}
  const settled=clamp((a-.1)/4.05), vis=clamp((a-2.75)/1.38), b=rr*.25, wing=still?0:a*.29, cw=Math.cos(wing),sw=Math.sin(wing);
  glow(tx,cy+th*.57,th*.81,'#39606229',settled*.92);
  glow(tx,cy+th*.97,rr*2.1,'#cd9e4b37',vis*.75);
  for(const p of dust){
    const angle=p.a+a*.028,rrr=p.r*rr;
    mark(tx+Math.cos(angle)*rrr,cy+th+Math.sin(angle)*rrr*.25,p.s,p.c,vis*p.a0);
  }
  for(const p of points){
    const k=ease(clamp((settled-p.delay)/(1-p.delay))), old=1-k;
    const x=p.x*cw-p.z*sw,z=p.x*sw+p.z*cw, targetX=tx+x*rr,targetY=cy+p.y*th+z*b;
    const swirl=old*k*rr*.9;
    const px=p.sx*old+targetX*k+Math.cos(p.a+a*p.spin)*swirl,py=p.sy*old+targetY*k+Math.sin(p.a+a*p.spin)*swirl*.64;
    const brightness=p.lit*(.65+.35*Math.sin(a*(still?0:1.5)+p.pulse))*(.33+.6*k)*(.85+.15*z);
    if(a<4.15&&p.s>1.6&&k>.2&&old>.12){
      cx.globalAlpha=brightness*.44;cx.strokeStyle=p.c;cx.lineWidth=.7;cx.beginPath();cx.moveTo(px,py);cx.lineTo(px+(p.sx-targetX)*old*.036,py+(p.sy-targetY)*old*.036);cx.stroke();
    }
    mark(px,py,p.s*(.8+.2*k)*(1+z*.23),p.c,brightness);
  }
  ribbon(still?0:a,vis);
  if(vis>0)for(let i=0;i<39;i++){
    const y=.16+(i/40)*.81,angle=i*2.39996+wing,s=Math.sin(angle),x=tx+Math.cos(angle)*rr*y*.96,Y=cy+y*th+s*rr*y*.22;
    const op=(.55+.2*Math.sin(a*1.45+i*1.7))*vis*(s>0?1:.58),color=colors[(i*7)%colors.length];
    glow(x,Y,7,color,op*.25);mark(x,Y,i%8===0?3.1:2.3,color,op);
  }
  if(vis>0){
    const top=cy-4, pulse=.9+.1*Math.sin(a*2.1);
    glow(tx,top,39,'#ffed944f',vis);
    cx.globalAlpha=vis*pulse;cx.strokeStyle='#ffe99b';cx.lineWidth=1.12;
    for(let i=0;i<8;i++){const x=(i+.0)*TAU/8,l=i%2===0?(i%4===0?20:26):9;cx.beginPath();cx.moveTo(tx,top);cx.lineTo(tx+Math.cos(x)*l,top+Math.sin(x)*l);cx.stroke()}
    glow(tx,top,9,'#fffbe2',vis);
  }
  if(a>=4.15&&!sent&&!still){createBurst();sent=true}
  const d=a-4.15;
  if(d>=0&&d<2.15&&!still){
    const k=1-Math.pow(1-clamp(d/2.1),2),rad=Math.hypot(w,h)*.82*k;
    cx.globalAlpha=.38*Math.pow(1-clamp(d/1.6),2);cx.strokeStyle='#ffe9ae';cx.lineWidth=1.4;cx.beginPath();cx.arc(tx,cy+th*.61,rad,0,TAU);cx.stroke();
    if(d<.38) glow(tx,cy+th*.61,th*1.4,'#ffe1a683',.78*(1-d/.38));
    for(const p of burst){const f=Math.pow(1-clamp(d/2.15),p.p),time=1-Math.pow(1-clamp(d/2.15),2.3);mark(tx+p.x*time,cy+th*.61+p.y*time,p.r,p.c,f*.93)}
  }
  if(!still&&a>5.25&&snowOn){
    const ramp=clamp((a-5.25)/1.6);
    for(const p of snow){p.y=(p.y+p.v*dt)%(h+8);p.x=(p.x+Math.sin(a*.54+p.p)*8*dt+w)%w;mark(p.x,p.y,p.r,'#eef9f1',ramp*(.21+p.r*.16))}
  }
  if(!still&&a>7.25&&a>7.25+fire*4.9){firework(a)}
  bloom=bloom.filter(o=>a-o.t<3.5);
  for(const o of bloom){
    const b=a-o.t;if(b<.47){const f=b/.47;mark(o.x,o.y+(1-f)*h*.33,2.1,o.c,.8);glow(o.x,o.y+(1-f)*h*.33,8,o.c,.45);continue}
    const u=(b-.47)/3.03,e=1-Math.pow(1-u,2.6);
    for(const s of o.spr){const dx=Math.cos(s.a)*o.r*s.r,dy=Math.sin(s.a)*o.r*s.r;const x=o.x+dx*e,y=o.y+dy*e+u*u*31;cx.globalAlpha=(1-u)*.38;cx.strokeStyle=o.c;cx.lineWidth=.7;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x-dx*.073,y-dy*.073-2);cx.stroke();mark(x,y,1.5,o.c,(1-u)*s.l*.66)}
  }
  if(!still)raf=requestAnimationFrame(frame);
}
function replay(){cancelAnimationFrame(raf);start=performance.now();prev=0;sent=false;fire=0;burst=[];bloom=[];setPhase('gather','星光正在汇聚');frame(start)}
addEventListener('resize',()=>{resize();if(reduce.matches)frame(performance.now())});reduce.addEventListener('change',replay);

const defaults={title:'Merry Christmas',message:'愿今夜的星光，照亮你想去的地方。'};
function clean(val,max){return typeof val==='string'?val.trim().slice(0,max):''}
function sanitize(val){return {title:clean(val?.title,48)||defaults.title,message:clean(val?.message,140)||defaults.message}}
function readCard(){
  const hash=new URLSearchParams(location.hash.slice(1));
  if(hash.has('wish')){try{return sanitize(JSON.parse(hash.get('wish')))}catch{}}
  try{return sanitize(JSON.parse(localStorage.getItem('winter-post-card-v2')))}catch{return defaults}
}
let active=readCard();
function paintText(){
  const h1=$('headline'),custom=active.title!==defaults.title;
  if(custom)h1.textContent=active.title;
  else h1.replaceChildren(document.createTextNode('Merry '),document.createElement('br'),document.createTextNode('Christmas'));
  h1.classList.toggle('custom',custom);h1.classList.toggle('long',custom&&active.title.length>21);
  $('wish').textContent=active.message;document.title=custom?active.title+' · 雪夜来信':'雪夜来信 · A Christmas Wish';
}
const dialog=$('editor'), getForm=()=>sanitize({title:$('title').value,message:$('message').value});
$('replay').addEventListener('click',replay);
$('edit').addEventListener('click',()=>{$('title').value=active.title;$('message').value=active.message;$('snow').checked=snowOn;$('copyStatus').textContent='';$('shareFallback').hidden=true;dialog.showModal()});
$('dismiss').addEventListener('click',()=>dialog.close());
$('snow').addEventListener('change',()=>{snowOn=$('snow').checked});
$('card').addEventListener('submit',e=>{e.preventDefault();active=getForm();paintText();try{localStorage.setItem('winter-post-card-v2',JSON.stringify(active))}catch{};if(location.hash){history.replaceState(null,'',location.pathname+location.search)}dialog.close()});
$('share').addEventListener('click',async()=>{
  const url=new URL(location.href);url.hash=new URLSearchParams({wish:JSON.stringify(getForm())}).toString();
  try{await navigator.clipboard.writeText(url.href);$('copyStatus').textContent='专属链接已复制。链接里含你填写的文字，请只分享给你想送的人。';$('shareFallback').hidden=true}
  catch{const field=$('shareFallback');field.hidden=false;field.value=url.href;field.focus();field.select();$('copyStatus').textContent='请复制下方链接，链接里含你填写的文字。'}
});
addEventListener('hashchange',()=>{active=readCard();paintText()});
paintText();resize();replay();
