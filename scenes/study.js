import * as T from '../vendor/three/build/three.module.js';
import {OrbitControls} from '../vendor/three/examples/jsm/controls/OrbitControls.js';
const $=id=>document.getElementById(id);
function matTexture(){
 const sheet=document.createElement('canvas');sheet.width=1536;sheet.height=1024;
 const ink=sheet.getContext('2d');
 ink.fillStyle='#294c51';ink.fillRect(0,0,sheet.width,sheet.height);
 for(let i=0;i<25;i++){
  ink.fillStyle=i%5?'#345960':'#52767b';
  ink.fillRect(i*64,0,2,1024);ink.fillRect(0,i*64,1536,2);
 }
 const texture=new T.CanvasTexture(sheet);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
 return texture;
}
async function init(){
 const {objects,motion}=await (await fetch('./study.json')).json();
 const canvas=document.querySelector('canvas'),renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
 renderer.setPixelRatio(Math.min(2,devicePixelRatio));
 renderer.shadowMap.enabled=true;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(37,1,.0001,10);
 const controls=new OrbitControls(camera,canvas);
 controls.enablePan=false;controls.minDistance=.065;controls.maxDistance=.9;
 const key=new T.DirectionalLight(0xfff1d5,2.4);key.position.set(-.22,.47,.2);
 key.castShadow=true;key.shadow.mapSize.set(1024,1024);
 Object.assign(key.shadow.camera,{left:-.17,right:.17,top:.17,bottom:-.17,near:.1,far:1});
 key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.0001;key.shadow.bias=-.0001;
 scene.add(key,new T.HemisphereLight(0xeaf5ff,0x647586,1.7));
 const colors=[0x52e2bd,0xb4c7d5,0xd0dce1,0x9aabb8,0x536980,0xa35e32,0xd49959];
 const meshes=objects.map((o,i)=>{
  const {width:w,height:h,depth:d}=o;
  const surface=i===objects.length-1;
  const g=o.shape==='cylinder'?new T.CylinderGeometry(.5,.5,h,72).scale(w,1,d):new T.BoxGeometry(w,h,d);
  const m=new T.MeshStandardMaterial(surface?{map:matTexture(),roughness:.93}:{color:colors[i]||0x99adbe,metalness:i<5?.34:.03,roughness:.47});
  const part=new T.Mesh(g,m);
  part.castShadow=!surface;part.receiveShadow=true;part.position.set(o.x,o.y+h/2,o.z);part.rotation.y=T.MathUtils.degToRad(o.yaw);
  const edge=new T.LineSegments(new T.EdgesGeometry(g,20),new T.LineBasicMaterial({color:i?0x192834:0xeafff9,transparent:true,opacity:.52}));
  part.add(edge);scene.add(part);
  const tag=document.createElement('span');tag.textContent=o.name;$('labels').append(tag);
  const lead=document.createElementNS('http://www.w3.org/2000/svg','line');
  lead.setAttribute('stroke',i?'#d4e6f5':'#80ffe0');lead.setAttribute('stroke-opacity',i?'.7':'1');
  $('leaders').append(lead);return part;
 });
 const moving=objects.findIndex(o=>o.name===motion.part);
 const rails=[$('labels'),$('leaders')];
 const compact=()=>canvas.clientWidth<600||canvas.clientHeight<350;
 function render(){
  renderer.render(scene,camera);
  if(rails[0].hidden)return;
  const w=canvas.clientWidth,h=canvas.clientHeight,small=compact();
  const groups=[[],[]];
  for(const [i,mesh] of meshes.entries()){
   const point=mesh.position.clone();point.y+=objects[i].height/2;point.project(camera);
   const tag=rails[0].children[i],lead=rails[1].children[i];
   tag.hidden=point.z>1||Math.abs(point.x)>1||Math.abs(point.y)>1||small&&![moving,2,6,1].includes(i);
   lead.style.display=tag.hidden?'none':'';
   if(!tag.hidden)groups[point.x<0?0:1].push({tag,lead,x:(point.x+1)*w/2,y:(1-point.y)*h/2});
  }
  groups.forEach((set,side)=>{
   set.sort((a,b)=>a.y-b.y);
   set.forEach(({tag,lead,x,y},i)=>{
    const gap=Math.min(small?26:42,(h-62)/set.length);
    const py=(h+36)/2+(i-(set.length-1)/2)*gap;
    const inset=small?8:16;
    tag.style[side?'left':'right']='auto';tag.style[side?'right':'left']=inset+'px';
    tag.style.top=py+'px';
    for(const [k,v] of Object.entries({x1:x,y1:y,x2:side?w-inset-tag.offsetWidth:inset+tag.offsetWidth,y2:py}))lead.setAttribute(k,v);
   });
  });
 }
 function setView(top=false){
  $('top').setAttribute('aria-pressed',String(top));
  $('top').textContent=top?'사선 보기':'위에서 보기';
  controls.target.set(0,.01,-.019);
  camera.position.set(...(top?[0,1,.0001]:[.23,1,.77])).setLength(Math.max(.195,.35/camera.aspect)).add(controls.target);
  controls.update();render();
 }
 function resize(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  setView($('top').getAttribute('aria-pressed')==='true');
 }
 controls.addEventListener('change',render);
 controls.addEventListener('start',()=>{$('top').setAttribute('aria-pressed','false');$('top').textContent='위에서 보기'});
 $('top').onclick=()=>setView($('top').getAttribute('aria-pressed')!=='true');
 $('toggle').onclick=()=>{
  const hide=rails[0].hidden=!rails[0].hidden;
  rails[1].style.display=hide?'none':'';
  $('toggle').textContent=hide?'이름 보기':'이름 숨기기';render();
 };
 let animation=0,start=0;
 function stop(){cancelAnimationFrame(animation);animation=0;$('play').textContent='재생'}
 function apply(t){
  const distance=motion.delta*t;
  meshes[moving].position[motion.axis]=objects[moving][motion.axis]+distance;
  $('range').value=Math.round(1000*t);
  $('reading').textContent=(Math.abs(distance)*1000).toFixed(1)+' mm';
  render();
 }
 function advance(time){
  const t=Math.max(0,Math.min(1,(time-start)/4000));
  apply(t);if(t===1)stop();else animation=requestAnimationFrame(advance);
 }
 $('play').onclick=()=>{
  if(animation)return stop();
  const from=Number($('range').value);
  start=performance.now()-(from===1000?0:4*from);
  $('play').textContent='정지';animation=requestAnimationFrame(advance);
 };
 $('range').oninput=()=>{stop();apply(Number($('range').value)/1000)};
 $('reset').onclick=()=>{stop();apply(0);setView()};
 resize();new ResizeObserver(resize).observe($('area'));
 $('status').hidden=true;
}
init().catch(()=>{$('status').textContent='화면을 열 수 없습니다. WebGL이 지원되는 브라우저를 사용해 주세요.'});
