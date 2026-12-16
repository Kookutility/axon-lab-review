import {buildReviewURL, reviewsURL, MAX_COMMENT} from './feedback.js';

const $=id=>document.getElementById(id);
const lists={models:[],scenes:[]},last={},drafts=new Map();
const labels=['별점 선택','매우 아쉬움','아쉬움','보통','만족','매우 만족'];
let list='',index=-1,item=null,activeFrame=null,loadTimer;
const scene=()=>list==='scenes';
const key=(group,entry)=>group+'/'+entry.id+'/'+entry.sha256;
const draft=()=>drafts.get(key(list,item));
const pad=n=>String(n).padStart(2,'0');
const linkOptions={target:'_blank',rel:'noopener noreferrer'};
const touch=matchMedia('(pointer: coarse)').matches;
const thumbs=new Map();

function drawStars(value){
 for(const [i,node] of [...$('stars').children].entries())node.classList.toggle('lit',i<value);
 $('ratingText').textContent=labels[value];
}
function setupRating(){
 $('comment').maxLength=MAX_COMMENT;
 for(let i=1;i<=5;i++){
  const label=document.createElement('label'),input=document.createElement('input');
  input.type='radio';input.name='score';input.value=String(i);
  input.setAttribute('aria-label',i+'점 · '+labels[i]);
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use=document.createElementNS(icon.namespaceURI,'use');
  use.setAttribute('href','#star');icon.setAttribute('aria-hidden','true');icon.append(use);
  label.append(input,icon);$('stars').append(label);
  label.onpointerenter=()=>drawStars(i);
  input.onchange=()=>{draft().score=i;drawStars(i);$('review').disabled=false;$('error').hidden=true};
 }
 $('stars').onpointerleave=()=>drawStars(draft().score);
 $('comment').oninput=()=>{
  draft().comment=$('comment').value;
  $('length').textContent=draft().comment.length+' / '+MAX_COMMENT;
  $('error').hidden=true;
 };
 $('review').onclick=()=>{
  if(!item||!draft().score)return;
  try{
   const url=buildReviewURL(item,draft().score,draft().comment);
   window.open(url,'_blank','noopener,noreferrer');
  }catch{
   $('error').textContent='평가 링크를 열 수 없습니다. 별점과 의견을 확인해 주세요.';
   $('error').hidden=false;
  }
 };
}
function showRating(){
 const k=key(list,item);
 if(!drafts.has(k))drafts.set(k,{score:0,comment:''});
 const {score,comment}=draft();
 for(const input of $('stars').querySelectorAll('input'))input.checked=Number(input.value)===score;
 drawStars(score);
 $('comment').value=comment;
 $('comment').placeholder=scene()?'상황이 잘 전달되는지, 더 보고 싶은 부분은 무엇인지 알려 주세요.':'비율이나 재질, 더 다듬으면 좋을 부분을 알려 주세요.';
 $('question').textContent=scene()?'이 상황이 얼마나 잘 표현됐나요?':'외형이 얼마나 마음에 드시나요?';
 $('length').textContent=comment.length+' / '+MAX_COMMENT;
 $('review').disabled=!score;
 $('review').textContent=scene()?'GitHub에서 상황 평가 계속하기 ↗':'GitHub에서 모델 평가 계속하기 ↗';
 $('error').hidden=true;
 $('reviews').hidden=false;
 $('reviews').href=reviewsURL(item);
 $('reviews').setAttribute('aria-label',item.name+' 공개 평가 보기 · 새 창');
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
 const still=scene()&&!item.file.endsWith('.html');
 stage.classList.toggle('still',still);
 stage.classList.toggle('scene',scene());
 $('position').textContent=pad(index+1)+' / '+pad(lists[list].length);
 $('kind').textContent=scene()?(still?'시뮬레이션 상황 · 캡처 화면':'시뮬레이션 상황 · 미리보기'):'정적 3D 시제품';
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
 frame.src=scene()?item.file:'./preview.html#'+item.id;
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
 for(const btn of document.querySelectorAll('.step'))btn.hidden=entries.length<2;
 showMedia();showRating();
}
function route(){
 const hash=location.hash.slice(1);
 const group=hash==='scenes'||hash.startsWith('scene-')?'scenes':'models';
 const rows=lists[group];
 if(!rows.length){
  $('status').hidden=false;$('status').textContent='목록을 불러올 수 없습니다. 잠시 후 새로고침해 주세요.';
  document.querySelector('main').hidden=true;$('reviews').hidden=true;return;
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
async function init(){
 const data=await Promise.allSettled(['gallery','scenes'].map(async name=>{
  const response=await fetch('./'+name+'.json');
  if(!response.ok)throw Error();
  const rows=await response.json();
  return rows.filter(entry=>/^[a-z][a-z0-9_-]*$/.test(entry.id)&&/^[a-f0-9]{64}$/.test(entry.sha256));
 }));
 for(const [i,group] of ['models','scenes'].entries())lists[group]=data[i].value||[];
 setupRating();
 document.querySelector('.previous').onclick=()=>move(-1);
 document.querySelector('.next').onclick=()=>move(1);
 $('expand').hidden=!document.fullscreenEnabled;
 $('expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen();
 document.addEventListener('fullscreenchange',()=>$('expand').setAttribute('aria-label',document.fullscreenElement?'전체 화면 닫기':'전체 화면'));
 addEventListener('hashchange',route);route();
}
init().catch(()=>{$('status').textContent='갤러리를 불러올 수 없습니다. 잠시 후 새로고침해 주세요.'});
