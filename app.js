import {submitOpinion,isSaved,MAX_COMMENT} from './feedback.js?v=5';

const $=id=>document.getElementById(id);
const lists={models:[],scenes:[]},last={},drafts=new Map();
let list='',index=-1,item=null,activeFrame=null,loadTimer;
const scene=()=>list==='scenes';
const key=(group,entry)=>group+'/'+entry.id+'/'+entry.sha256;
const draft=()=>drafts.get(key(list,item));
const pad=n=>String(n).padStart(2,'0');
const linkOptions={target:'_blank',rel:'noopener noreferrer'};
const touch=matchMedia('(pointer: coarse)').matches;
const thumbs=new Map();

function paintOpinion(){
 const d=draft();
 if(!d)return;
 const busy=d.state==='sending';
 $('modelScore').hidden=scene();
 for(const [i,b] of [...$('stars').children].entries()){
  b.disabled=busy||scene();b.classList.toggle('lit',i<d.rating);
  b.setAttribute('aria-pressed',String(i+1===d.rating));
 }
 $('starText').textContent=d.rating?d.rating+' / 5':'별점 선택';
 $('modelScore').classList.toggle('warn',!!d.rating&&d.rating<=3);
 $('comment').readOnly=busy;
 $('review').disabled=busy||(!d.comment.trim()&&!d.rating);
 $('review').textContent=busy?'보내는 중…':d.rating?'평가 제출':'의견 제출';
 $('length').textContent=d.comment.length+' / '+MAX_COMMENT;
 $('notice').textContent=({sending:'의견을 보내고 있어요.',queued:'접수했어요. GitHub에 자동으로 저장됩니다.',saved:d.low?'이 모델의 사용 제외를 기록했어요.':'비공개 GitHub에 저장했어요.'})[d.state]||'의견은 팀의 비공개 GitHub 저장소에만 기록됩니다.';
 $('notice').classList.toggle('ok',d.state==='saved'||d.state==='queued');
 $('error').textContent=d.error||'';
 $('error').hidden=!d.error;
}
async function trackReceipt(d,id){
 for(const ms of [3500,5000,7000,11000,18000,35000]){
  await new Promise(resolve=>setTimeout(resolve,ms));
  if(d.id!==id||d.state!=='queued')return;
  try{
   if(await isSaved(id)&&d.id===id){
    d.state='saved';
    if(d===draft())paintOpinion();
    return;
   }
  }catch{/* A durable receipt already exists. The local synchronizer retries separately. */}
 }
}
function setupOpinion(){
 $('comment').maxLength=MAX_COMMENT;
 for(let i=1;i<=5;i++){
  const b=document.createElement('button'); b.type='button';b.textContent='★';
  b.setAttribute('aria-label',i+'점');
  b.onclick=()=>{
   const d=draft();if(scene()||d.state==='sending')return;
   d.rating=d.rating===i?undefined:i;d.id=null;d.state='';d.error='';paintOpinion();
  };
  $('stars').append(b);
 }
 $('comment').oninput=()=>{
  const d=draft();
  d.comment=$('comment').value;d.state='';d.error='';d.id=null;
  paintOpinion();
 };
 $('comment').onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing&&(e.metaKey||e.ctrlKey)){
   e.preventDefault();$('review').click();
  }
 };
 $('review').onclick=async()=>{
  const d=draft();
  if(!item||(!d.comment.trim()&&!d.rating)||d.state==='sending')return;
  d.state='sending';d.error='';paintOpinion();
  try{
   d.id??=crypto.randomUUID();
   d.state=await submitOpinion(item,d.comment,d.id,d.rating);
   d.low=!!d.rating&&d.rating<=3;d.rating=undefined;
   d.comment='';
   if(d===draft())$('comment').value='';
   if(d.state==='queued')void trackReceipt(d,d.id);
  }catch(e){
   d.state='';
   d.error=e.message==='COMMENT'?'입력한 문자와 길이를 확인해 주세요.':e.message==='RATE'?'접수가 밀려 있어요. 잠시 후 다시 제출해 주세요.':'저장 여부를 확인하지 못했어요. 내용은 남겨 뒀으니 다시 제출해 주세요.';
  }finally{if(d===draft())paintOpinion()}
 };
}
function showOpinion(){
 const k=key(list,item);
 if(!drafts.has(k))drafts.set(k,{state:'',comment:''});
 $('comment').value=draft().comment;
 $('comment').placeholder=scene()?'이 장면에서 원하는 조작과 더 필요한 기능을 알려 주세요.':'모양이나 재질에서 좋았던 점, 바꾸고 싶은 점을 적어 주세요.';
 $('opinionLabel').textContent=scene()?'장면에 대한 의견':'모델에 대한 의견';
 paintOpinion();
}
function catalog(){
 const nav=$('catalog');
 nav.replaceChildren();
 for(const entry of lists[list]){
  const a=document.createElement('a'),img=document.createElement('img'),title=document.createElement('span');
  a.href='#'+entry.id;
  img.src=entry.thumb;img.alt='';img.draggable=false;
  title.textContent=entry.name;
  a.append(img,title);nav.append(a);thumbs.set(entry.id,a);
 }
 nav.scrollLeft=0;
}
function showMedia(){
 const stage=$('stage'),holder=$('viewer');
 const viewer=item.viewer||item.file;
 const still=scene()&&!/\.html(?:[?#]|$)/.test(viewer);
 stage.classList.toggle('still',still);
 stage.classList.toggle('interactive',scene()&&!still);
 stage.classList.toggle('scene',scene());
 $('position').textContent=pad(index+1)+' / '+pad(lists[list].length);
 $('kind').textContent=scene()?(still?'시뮬레이션 상황 · 캡처 화면':'시뮬레이션 상황 · 조작 초안'):'정적 3D 시제품';
 $('foot').textContent=scene()?(still?'캡처한 장면입니다. 물체를 움직이거나 물리 효과를 시험할 수 없습니다.':'상황을 설명하는 미리보기입니다. 실제 물리 결과를 검증한 자료가 아닙니다.'):'모양과 재질을 살펴보는 시제품입니다. 실제 동작이나 물리 효과는 재현하지 않습니다.';
 $('zoom').textContent=touch?'두 손가락으로 확대':'휠로 확대';
 clearTimeout(loadTimer);
 activeFrame=null;
 $('loading').hidden=false;$('loading').textContent='불러오는 중';
 if(still){
  const img=document.createElement('img');
  img.alt=item.name+' · 캡처 화면';
  img.onload=()=>{if(img.isConnected)$('loading').hidden=true};
  img.onerror=()=>{if(img.isConnected)$('loading').textContent='캡처 화면을 불러올 수 없습니다.'};
  img.src=item.file;holder.replaceChildren(img);
  return;
 }
 const frame=document.createElement('iframe');activeFrame=frame;
 frame.title=item.name+' 미리보기';
 frame.setAttribute('sandbox','allow-scripts allow-same-origin');
 frame.src=scene()?viewer:'./preview.html#'+item.id;
 if(scene())frame.onload=()=>{if(activeFrame===frame)$('loading').hidden=true};
 holder.replaceChildren(frame);
 loadTimer=setTimeout(()=>{$('loading').hidden=true},12000);
}
addEventListener('message',event=>{
 if(!activeFrame||event.origin!==location.origin||event.source!==activeFrame.contentWindow||event.data?.model!==item.id)return;
 $('loading').hidden=true;
});
function render(group,idx){
 const changed=list!==group;
 list=group;index=idx;last[group]=idx;
 const entries=lists[list];item=entries[index];
 if(!item)return;
 for(const a of document.querySelectorAll('[data-list]')){
  if(a.dataset.list===list)a.setAttribute('aria-current','page');
  else a.removeAttribute('aria-current');
 }
 document.title=item.name+' · AXON LAB';
 $('status').hidden=true;document.querySelector('main').hidden=false;
 if(changed)catalog();
 for(const [id,a] of thumbs)id===item.id?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current');
 const thumb=thumbs.get(item.id),rail=$('catalog');
 if(thumb.offsetLeft<rail.scrollLeft||thumb.offsetLeft+thumb.offsetWidth>rail.scrollLeft+rail.clientWidth){
  rail.scrollLeft=thumb.offsetLeft-(rail.clientWidth-thumb.offsetWidth)/2;
 }
 $('name').textContent=item.name;
 $('description').textContent=item.description;
 $('prompt').hidden=!scene()||!item.prompt;$('prompt').textContent=scene()?item.prompt||'':'';
 $('credit').replaceChildren();
 if(item.credit&&item.credit!=='AXON LAB'){
  const source=document.createElement(item.url?'a':'span');
  source.textContent='출처 · '+item.credit+(item.url?' ↗':'');
  if(item.url)Object.assign(source,linkOptions,{href:item.url});
  $('credit').append(source);
  if(item.licenseUrl){
   const terms=Object.assign(document.createElement('a'),linkOptions,{href:item.licenseUrl,textContent:'이용 조건 ↗'});
   $('credit').append(' · ',terms);
  }
 }
 for(const btn of document.querySelectorAll('.step'))btn.hidden=entries.length<2||!!item.viewer;
 showMedia();showOpinion();
}
function route(){
 const hash=location.hash.slice(1);
 const group=hash==='scenes'||hash.startsWith('scene-')?'scenes':'models';
 const rows=lists[group];
 if(!rows.length){
  $('status').hidden=false;$('status').textContent='목록을 불러올 수 없습니다. 잠시 후 새로고침해 주세요.';
  document.querySelector('main').hidden=true;return;
 }
 const found=rows.findIndex(x=>x.id===hash);
 const idx=found>=0?found:last[group]??0;
 const selected=rows[idx];
 if(hash!==selected.id)history.replaceState(null,'','#'+selected.id);
 if(group!==list||idx!==index||!$('status').hidden)render(group,idx);
}
function move(delta){
 const entries=lists[list];
 location.hash=entries[(index+delta+entries.length)%entries.length].id;
}
async function loadLists(){
 const stamp=Date.now();
 const data=await Promise.allSettled(['gallery','scenes'].map(async name=>{
  const response=await fetch('./'+name+'.json?t='+stamp,{cache:'no-store'});
  if(!response.ok)throw Error();
  const rows=await response.json();
  return rows.filter(entry=>/^[a-z][a-z0-9_-]*$/.test(entry.id)&&/^[a-f0-9]{64}$/.test(entry.sha256));
 }));
 return {models:data[0].value||[],scenes:data[1].value||[]};
}
async function pollUpdates(){
 try{
  const fresh=await loadLists();
  let changed=false;
  for(const group of ['models','scenes']){
   if(fresh[group].length&&fresh[group].length!==lists[group].length){
    lists[group]=fresh[group];
    if(group===list)changed=true;
   }
  }
  if(changed&&item){
   const newIdx=lists[list].findIndex(x=>x.id===item.id);
   if(newIdx>=0)index=newIdx;
   $('position').textContent=pad(index+1)+' / '+pad(lists[list].length);
   catalog();
   for(const [id,a] of thumbs)id===item.id?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current');
  }
 }catch{}
}
async function init(){
 const initial=await loadLists();
 lists.models=initial.models;lists.scenes=initial.scenes;
 setupOpinion();
 document.querySelector('.previous').onclick=()=>move(-1);
 document.querySelector('.next').onclick=()=>move(1);
 $('expand').hidden=!document.fullscreenEnabled;
 $('expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen();
 document.addEventListener('fullscreenchange',()=>$('expand').setAttribute('aria-label',document.fullscreenElement?'전체 화면 닫기':'전체 화면'));
 addEventListener('hashchange',route);route();
 setInterval(pollUpdates,30000);
}
init().catch(()=>{$('status').textContent='갤러리를 불러올 수 없습니다. 잠시 후 새로고침해 주세요.'});
