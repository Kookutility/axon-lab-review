import * as T from './vendor/three/build/three.module.js';
import {OrbitControls} from './vendor/three/examples/jsm/controls/OrbitControls.js';
import {GLTFLoader} from './vendor/three/examples/jsm/loaders/GLTFLoader.js';
import {RoomEnvironment} from './vendor/three/examples/jsm/environments/RoomEnvironment.js';

const views={
  camera:[.49,.36,1],tractor:[1,.47,1.4],island:[.88,.62,1.48],
  sailboat:[.82,.47,1.5],prism:[1.35,.72,1.48],pool:[1,.88,1.45]
};
const message=document.querySelector('p'),canvas=document.querySelector('canvas'),button=document.querySelector('button');
const id=location.hash.slice(1);
const notify=ready=>{if(parent!==window)parent.postMessage({model:id,ready},location.origin)};

async function load() {
  if(!/^[a-z][a-z0-9_-]*$/.test(id))throw Error();
  const catalog=await fetch('./gallery.json').then(r=>r.json());
  const item=catalog.find(m=>m.id===id);
  if(!item||item.file!=='models/'+id+'.glb')throw Error();
  const response=await fetch('./'+item.file);
  if(!response.ok)throw Error();
  const data=await response.arrayBuffer();
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==item.sha256) throw Error();
  const manager=new T.LoadingManager();
  manager.setURLModifier(()=>{throw Error()});
  document.title=item.name+' · AXON LAB';
  return (await new GLTFLoader(manager).parseAsync(data,'')).scene;
}

function light(scene,renderer,model,base) {
  const studio=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
  scene.environment=pmrem.fromScene(studio,.035).texture;
  studio.dispose();pmrem.dispose();
  const key=new T.DirectionalLight(0xfff1dc,2.2),rim=new T.DirectionalLight(0xccedff,1.2);
  key.position.set(-3,5,3);rim.position.set(2,3,-4);
  scene.add(key,rim,new T.HemisphereLight(0xdeeeff,0xbba592,.72));
  if(id==='prism'){
    scene.background=new T.Color(0xb8c5d1);
    const tile=document.createElement('canvas');
    tile.width=tile.height=128;
    const ink=tile.getContext('2d');
    ink.fillStyle='#638298';ink.fillRect(0,0,128,128);
    ink.fillStyle='#416178';ink.fillRect(0,0,128,3);ink.fillRect(0,0,3,128);
    const map=new T.CanvasTexture(tile);
    map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;
    map.repeat.set(360,360);map.anisotropy=renderer.capabilities.getMaxAnisotropy();
    const ground=new T.Mesh(new T.PlaneGeometry(72,72),new T.MeshBasicMaterial({map}));
    ground.rotation.x=-Math.PI/2;ground.position.y=base-.005;
    model.traverse(o=>{if(o.isMesh)o.material.fog=false});
    scene.environmentIntensity=2.15;
    scene.fog=new T.FogExp2(0xb8c5d1,.12);
    scene.add(ground);
    return;
  }
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  scene.environmentIntensity=.57;renderer.toneMappingExposure=.88;
  key.castShadow=true;key.shadow.mapSize.set(1536,1536);
  Object.assign(key.shadow.camera,{left:-1.5,right:1.5,top:1.5,bottom:-1.5,near:.3,far:12});
  key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.0015;key.shadow.bias=-.0001;
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
  const ground=new T.Mesh(new T.PlaneGeometry(18,18),new T.ShadowMaterial({opacity:.3}));
  ground.rotation.x=-Math.PI/2;ground.position.y=base-.004;
  ground.receiveShadow=true;scene.add(ground);
}

// Fit the actual vertices in camera space, including tall masts and off-centre lenses.
function frame(model,camera,controls){
  const direction=new T.Vector3(...(Object.hasOwn(views,id)?views[id]:[1.05,.62,1.42])).normalize();
  camera.position.copy(direction);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const x=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0);
  const y=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
  const dy=Math.tan(T.MathUtils.degToRad(camera.fov*.5))*.78,dx=dy*camera.aspect;
  let left=0,right=0,top=0,bottom=0;
  const p=new T.Vector3();
  model.updateWorldMatrix(true,true);
  model.traverse(o=>{
    if(!o.isMesh)return;
    const a=o.geometry.getAttribute('position');
    for(let i=0;i<a.count;i++){
      p.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);
      const z=p.dot(direction),u=p.dot(x)/dx,v=p.dot(y)/dy;
      left=Math.max(left,z-u);right=Math.max(right,z+u);
      top=Math.max(top,z+v);bottom=Math.max(bottom,z-v);
    }
  });
  const distance=Math.max((left+right)/2,(top+bottom)/2);
  controls.target.copy(x).multiplyScalar((right-left)*dx/2).addScaledVector(y,(top-bottom)*dy/2);
  camera.position.copy(controls.target).addScaledVector(direction,distance);
  controls.update();
}

try{
  const model=await load();
  const bounds=new T.Box3().setFromObject(model,true),sphere=bounds.getBoundingSphere(new T.Sphere());
  if(!Number.isFinite(sphere.radius)||sphere.radius<=0)throw Error();
  const scene=new T.Scene(),group=new T.Group(),camera=new T.PerspectiveCamera(35,1,.003,80);
  group.add(model);group.scale.setScalar(1/sphere.radius);
  group.position.copy(sphere.center).multiplyScalar(-1/sphere.radius);scene.add(group);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(2,devicePixelRatio));
  renderer.toneMapping=T.ACESFilmicToneMapping;
  light(scene,renderer,model,(bounds.min.y-sphere.center.y)/sphere.radius);
  const controls=new OrbitControls(camera,canvas);
  controls.minDistance=.18;controls.maxDistance=24;
  const render=()=>renderer.render(scene,camera);
  const reset=()=>{frame(model,camera,controls);render()};
  controls.addEventListener('change',render);
  button.onclick=reset;
  canvas.addEventListener('keydown',event=>{
    const {key}=event;
    if(key==='Home'){reset();return}
    const offset=camera.position.clone().sub(controls.target);
    const polar=new T.Spherical().setFromVector3(offset);
    if(key==='ArrowLeft'||key==='ArrowRight')polar.theta+=key==='ArrowLeft'?.12:-.12;
    else if(key==='ArrowUp'||key==='ArrowDown')polar.phi+=key==='ArrowUp'?-.12:.12;
    else if(['+','=','-'].includes(key))polar.radius*=key==='-'?1.12:.9;
    else return;
    event.preventDefault();
    polar.phi=T.MathUtils.clamp(polar.phi,.01,Math.PI-.01);
    camera.position.setFromSpherical(polar).add(controls.target);controls.update();
  });
  function resize(){
    if(!innerWidth||!innerHeight)return;
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();reset();
  }
  addEventListener('resize',resize);resize();
  addEventListener('hashchange',()=>location.reload());
  await new Promise(requestAnimationFrame);render();
  message.hidden=true;button.hidden=false;document.body.dataset.loaded='true';notify(true);
}catch{
  message.textContent='모델을 표시할 수 없습니다. WebGL을 지원하는 브라우저에서 다시 열어 주세요.';
  document.body.dataset.loaded='false';notify(false);
}
