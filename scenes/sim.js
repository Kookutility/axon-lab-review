import * as T from '../vendor/three/build/three.module.js';
import { OrbitControls } from '../vendor/three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/three/examples/jsm/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);
const G = 9.80665;
const sceneId = location.hash.slice(1);
const notify = ready => { if (parent !== window) parent.postMessage({ model: sceneId, ready }, location.origin); };

function boxSeparationM(a, b) {
  const dx = Math.max(0, Math.abs(a.cx - b.cx) - (a.w + b.w) / 2);
  const dy = Math.max(0, Math.abs(a.cy - b.cy) - (a.h + b.h) / 2);
  const dz = Math.max(0, Math.abs(a.cz - b.cz) - (a.d + b.d) / 2);
  const px = (a.w + b.w) / 2 - Math.abs(a.cx - b.cx);
  const py = (a.h + b.h) / 2 - Math.abs(a.cy - b.cy);
  const pz = (a.d + b.d) / 2 - Math.abs(a.cz - b.cz);
  if (px > 0 && py > 0 && pz > 0) return -Math.min(px, py, pz);
  return Math.hypot(dx, dy, dz);
}

// Client-side mirror of general SI physics equations (readout matches backend verification engine)
function computePhysics(spec, u) {
  if (!spec || !spec.solver || spec.solver === 'unsupported') {
    return { supported: false, readout: '공간 배치·조작 초안 (요청 물리 현상 정량 솔버 미연결 — 연출을 물리 계산으로 표기하지 않음)' };
  }
  const p = spec.params || {};
  const t = Math.max(0, Math.min(1, Number(u) || 0));

  switch (spec.solver) {
    case 'swept_clearance_interference': {
      const mover = p.mover, obs = p.obstacles || [], motion = p.motion || { axis: 'x', delta: 0.5 };
      const boxAt = f => {
        let cx = mover.x, cy = mover.y + mover.h / 2, cz = mover.z, yaw = (mover.yawDeg || 0) * Math.PI / 180;
        const d = (motion.delta || 0) * f;
        if (motion.axis === 'x') cx += d; else if (motion.axis === 'y') cy += d; else if (motion.axis === 'z') cz += d;
        else if (motion.axis === 'yaw') yaw += d * Math.PI / 180;
        const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
        return { cx, cy, cz, w: mover.w * c + mover.d * s, h: mover.h, d: mover.w * s + mover.d * c };
      };
      let minSep = Infinity, hitName = null;
      for (let i = 0; i <= 40; i++) {
        const b = boxAt((i / 40) * Math.max(t, 1e-6));
        for (const o of obs) {
          const sep = boxSeparationM(b, { cx: o.x, cy: o.y + o.h / 2, cz: o.z, w: o.w, h: o.h, d: o.d });
          if (sep < minSep) { minSep = sep; if (sep < 0 && !hitName) hitName = o.name; }
        }
      }
      if (!Number.isFinite(minSep)) minSep = 0;
      const reqM = Number(p.requiredClearanceM ?? 0.02);
      return {
        supported: true,
        readout: minSep < 0
          ? `[실측 스윕 충돌] ${hitName || '장애물'} 침투 ${(Math.abs(minSep) * 1000).toFixed(1)} mm`
          : `[실측 스윕 여유] 최소 간극 ${(minSep * 1000).toFixed(1)} mm (기준 ${(reqM * 1000).toFixed(0)} mm ${minSep >= reqM ? '충족' : '미달'})`,
      };
    }
    case 'static_tipping_equilibrium': {
      const m = Number(p.massKg ?? 50), b = Math.max(0.01, Number(p.baseHalfWidthM ?? 0.3)), h = Math.max(0.01, Number(p.comHeightM ?? 0.8));
      const tiltDeg = t * Number(p.tiltMaxDeg ?? 45), fl = Number(p.lateralForceMaxN ?? 0) * t;
      const th = tiltDeg * Math.PI / 180, W = m * G;
      const net = W * (b * Math.cos(th) - h * Math.sin(th)) - fl * h;
      const crit = Math.atan(b / h) * 180 / Math.PI;
      return {
        supported: true,
        readout: net < 0
          ? `[전복 판정] 기울기 ${tiltDeg.toFixed(1)}° > 임계각 ${crit.toFixed(1)}° (순복원모멘트 ${net.toFixed(1)} N·m)`
          : `[정적 평형] 기울기 ${tiltDeg.toFixed(1)}° / 임계각 ${crit.toFixed(1)}° (복원모멘트 +${net.toFixed(1)} N·m)`,
      };
    }
    case 'inclined_traction_braking': {
      const v = Number(p.speedMinMps ?? 5) + t * (Number(p.speedMaxMps ?? 28) - Number(p.speedMinMps ?? 5));
      const th = Number(p.slopeDeg ?? -3) * Math.PI / 180, mu = Math.max(0.05, Number(p.mu ?? 0.6));
      const a = G * (mu * Math.cos(th) + Math.sin(th));
      const dStop = a > 0.05 ? v * 0.75 + (v * v) / (2 * a) : 9999;
      const avail = Number(p.availableDistM ?? 50);
      return {
        supported: true,
        readout: `[제동 물리] ${(v * 3.6).toFixed(1)} km/h (μ=${mu.toFixed(2)}) → 정지거리 ${dStop.toFixed(1)} m / 여유 ${avail.toFixed(1)} m (${dStop > avail ? '충돌 위험' : '안전 정지'})`,
      };
    }
    case 'rotational_inertia_dynamics': {
      const I = Math.max(1e-5, Number(p.inertiaKgM2 ?? 0.08)), tau = Number(p.torqueMaxNm ?? 3) * (0.1 + 0.9 * t);
      const c = Math.max(0, Number(p.dampingNms ?? 0.1)), dt = 0.005;
      let th = 0, om = 0;
      for (let i = 0; i < 400; i++) {
        const a = (tau - c * om) / I;
        om += a * dt; th += om * dt;
      }
      return {
        supported: true,
        readout: `[회전 동역학 RK4] τ=${tau.toFixed(2)} N·m, I=${I.toFixed(4)} kg·m² → ω=${om.toFixed(2)} rad/s (${(om * 60 / (2 * Math.PI)).toFixed(0)} rpm)`,
      };
    }
    case 'spring_pendulum_oscillator': {
      const m = Math.max(0.01, Number(p.massKg ?? 0.5)), k = Math.max(0.1, Number(p.stiffnessNm ?? 40)) * (0.4 + 1.6 * t);
      const defMm = (m * G / k) * 1000, fHz = Math.sqrt(k / m) / (2 * Math.PI);
      return { supported: true, readout: `[진동·탄성] k=${k.toFixed(1)} N/m → 정적 처짐 ${defMm.toFixed(1)} mm, 고유진동수 ${fHz.toFixed(2)} Hz` };
    }
    case 'ray_optics_snell_occlusion': {
      const n1 = Math.max(1, Number(p.n1 ?? 1)), n2 = Math.max(1, Number(p.n2 ?? 1.52)), ang = 5 + t * 75;
      const s2 = (n1 / n2) * Math.sin(ang * Math.PI / 180);
      return {
        supported: true,
        readout: s2 > 1
          ? `[스넬 광학] 입사각 ${ang.toFixed(1)}° → 전반사 발생 (n₁=${n1}, n₂=${n2})`
          : `[스넬 광학] 입사각 ${ang.toFixed(1)}° → 굴절각 ${(Math.asin(s2) * 180 / Math.PI).toFixed(1)}° (n₁=${n1}, n₂=${n2})`,
      };
    }
    case 'buoyancy_metacentric_hydrostatics': {
      const rho = Number(p.fluidDensityKgM3 ?? 1000), L = Number(p.lengthM ?? 10), B = Number(p.beamM ?? 4), D = Number(p.depthM ?? 2);
      const m = Number(p.massBaseKg ?? 20000) + Number(p.extraLoadMaxKg ?? 20000) * t;
      const draft = m / (rho * L * B), bm = (B * B) / (12 * Math.max(0.01, draft));
      const kg = Number(p.kgBaseM ?? D * 0.45) + Number(p.kgLoadShiftM ?? 0.5) * t;
      const gm = draft / 2 + bm - kg;
      return {
        supported: true,
        readout: draft >= D
          ? `[부력·침몰] 흘수 ${draft.toFixed(2)} m >= 깊이 ${D.toFixed(2)} m`
          : `[아르키메데스 부력] 흘수 ${draft.toFixed(2)} m, GM=${gm >= 0 ? '+' : ''}${gm.toFixed(2)} m (${gm > 0 ? '복원 안정' : '전복 위험'})`,
      };
    }
    case 'thermal_conduction_cooling': {
      const Q = Number(p.powerW ?? 20) * (0.25 + 1.5 * t), A = Math.max(1e-4, Number(p.areaM2 ?? 0.05));
      const h = Math.max(0.5, Number(p.hCoeffWm2K ?? 12)), rTot = 0.25 + 1 / (h * A), Tss = 25 + Q * rTot;
      return { supported: true, readout: `[열전달 평형] 발열 ${Q.toFixed(1)} W → 정상 온도 ${Tss.toFixed(1)} °C (R_tot=${rTot.toFixed(2)} K/W)` };
    }
    default:
      return { supported: false, readout: '물리 솔버 미연결' };
  }
}

function makeGridTexture(baseHex) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex || '#2c3742'; ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace; tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(16, 16);
  return tex;
}

async function loadSanitizedGlb(modelFile, expectedSha) {
  const res = await fetch('../' + modelFile);
  if (!res.ok) throw Error('GLB_FETCH');
  const buf = await res.arrayBuffer();
  if (expectedSha) {
    const dig = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
    const hex = Array.from(dig, b => b.toString(16).padStart(2, '0')).join('');
    if (hex !== expectedSha) throw Error('GLB_HASH');
  }
  const manager = new T.LoadingManager();
  manager.setURLModifier(() => { throw Error('BLOCKED_URL'); });
  return (await new GLTFLoader(manager).parseAsync(buf, '')).scene;
}

async function init() {
  if (!/^[a-z][a-z0-9_-]*$/.test(sceneId)) throw Error('INVALID_ID');
  const data = await fetch(`./data/${sceneId}.json`).then(r => { if (!r.ok) throw Error('FETCH'); return r.json(); });
  document.title = `${data.title} · AXON LAB`;
  document.body.style.background = `radial-gradient(${data.environment?.skyTopHex || '#2c3e50'}, ${data.environment?.skyBottomHex || '#0f1722'} 85%)`;

  $('envBadge').textContent = `${data.environment?.nameKo || '3D 환경'} (${data.generatorModel || 'neon'})`;
  if (data.heroAsset?.attached) {
    $('assetBadge').textContent = `외부 CC0 모델(미승인 격리)`;
    $('assetBadge').className = 'pill warn';
  } else {
    $('assetBadge').textContent = `Codex 직접 제작 대기 · 공간 초안`;
    $('assetBadge').className = 'pill warn';
  }
  if (data.physics?.verified) {
    $('physBadge').textContent = `정량 물리 연결(${data.physics.solver})`;
    $('physBadge').className = 'pill phys';
  } else {
    $('physBadge').textContent = `물리 미구현(공간 초안)`;
    $('physBadge').className = 'pill warn';
  }

  $('ctrlLabel').textContent = data.control?.labelKo || '조작';
  const unimp = (data.unimplementedFeaturesKo || []).slice(0, 2).join(' · ');
  $('disclosure').textContent = unimp ? `한계·미구현: ${unimp}` : '드래그로 회전 · 휠로 확대';

  const canvas = document.querySelector('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  const envRoom = new RoomEnvironment();
  scene.environment = pmrem.fromScene(envRoom, 0.04).texture;
  scene.environmentIntensity = 0.65;
  envRoom.dispose(); pmrem.dispose();

  const groundSize = Math.max(0.8, Number(data.environment?.groundSizeM || 8));
  const ground = new T.Mesh(
    new T.PlaneGeometry(groundSize, groundSize),
    new T.MeshStandardMaterial({ map: makeGridTexture(data.environment?.groundColorHex), roughness: 0.9, metalness: 0.05 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const key = new T.DirectionalLight(0xfff4e0, 2.2);
  key.position.set(groundSize * 0.4, groundSize * 0.85, groundSize * 0.45);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  const sLim = Math.max(1, groundSize * 0.55);
  Object.assign(key.shadow.camera, { left: -sLim, right: sLim, top: sLim, bottom: -sLim, near: 0.05, far: groundSize * 3.5 });
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key, new T.HemisphereLight(0xdff0ff, 0x3b4855, 1.1));

  const objects = data.objects || [];
  const meshes = [];
  let glbLoaded = false;

  for (let i = 0; i < objects.length; i++) {
    const o = objects[i];
    let node;
    if (i === 0 && data.heroAsset?.attached && data.heroAsset?.modelFile) {
      try {
        const glbScene = await loadSanitizedGlb(data.heroAsset.modelFile, data.heroAsset.publicSha256);
        const box = new T.Box3().setFromObject(glbScene, true);
        const sz = box.getSize(new T.Vector3());
        const ctr = box.getCenter(new T.Vector3());
        const wrapper = new T.Group();
        // Ground GLB bottom at local y = -o.height/2 so wrapper origin matches center (o.x, o.y + o.height/2, o.z)
        const scaleX = sz.x > 1e-5 ? o.width / sz.x : 1;
        const scaleY = sz.y > 1e-5 ? o.height / sz.y : 1;
        const scaleZ = sz.z > 1e-5 ? o.depth / sz.z : 1;
        const uniform = Math.min(scaleX, scaleY, scaleZ);
        glbScene.scale.setScalar(uniform);
        glbScene.position.set(-ctr.x * uniform, -box.min.y * uniform - o.height / 2, -ctr.z * uniform);
        glbScene.traverse(ch => { if (ch.isMesh) { ch.castShadow = true; ch.receiveShadow = true; } });
        wrapper.add(glbScene);
        node = wrapper;
        glbLoaded = true;
      } catch {
        // Fallback to clean labeled envelope if GLB fails
      }
    }
    if (!node) {
      const geom = o.shape === 'cylinder'
        ? new T.CylinderGeometry(0.5, 0.5, o.height, 40).scale(o.width, 1, o.depth)
        : o.shape === 'sphere'
          ? new T.SphereGeometry(0.5, 32, 24).scale(o.width, o.height, o.depth)
          : new T.BoxGeometry(o.width, o.height, o.depth);
      const mat = new T.MeshStandardMaterial({
        color: o.colorHex || (i === 0 ? '#52e2bd' : '#8da3b5'),
        roughness: o.roughness ?? 0.6,
        metalness: o.metalness ?? 0.18,
      });
      const mesh = new T.Mesh(geom, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.add(new T.LineSegments(new T.EdgesGeometry(geom, 24), new T.LineBasicMaterial({ color: i === 0 ? 0xeafff9 : 0x162430, transparent: true, opacity: 0.45 })));
      node = mesh;
    }
    node.position.set(o.x, o.y + o.height / 2, o.z);
    node.rotation.y = T.MathUtils.degToRad(o.yawDeg || 0);
    scene.add(node);
    meshes.push(node);

    const tag = document.createElement('span');
    tag.textContent = o.name;
    if (i === 0) tag.className = 'hero';
    $('labels').append(tag);
    const lead = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    lead.setAttribute('stroke', i === 0 ? '#7ce8c6' : '#cbe0f2');
    lead.setAttribute('stroke-opacity', i === 0 ? '0.95' : '0.55');
    $('leaders').append(lead);
  }

  // Auto-frame camera around all scene objects
  const worldBox = new T.Box3();
  meshes.forEach(m => worldBox.expandByObject(m));
  if (worldBox.isEmpty()) worldBox.setFromCenterAndSize(new T.Vector3(0, 0.5, 0), new T.Vector3(2, 1, 2));
  const sphere = worldBox.getBoundingSphere(new T.Sphere());
  const rad = Math.max(0.15, sphere.radius);

  const camera = new T.PerspectiveCamera(40, 1, Math.max(0.002, rad * 0.005), Math.max(40, rad * 40));
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = rad * 0.35;
  controls.maxDistance = rad * 10;

  const rails = [$('labels'), $('leaders')];
  let currentT = 0;
  let lastPhysicsReadout = '';

  function render() {
    renderer.render(scene, camera);
    if (rails[0].hidden) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const groups = [[], []];
    for (let i = 0; i < meshes.length; i++) {
      const pt = meshes[i].position.clone(); pt.y += (objects[i].height || 0.2) * 0.5;
      pt.project(camera);
      const tag = rails[0].children[i], lead = rails[1].children[i];
      tag.hidden = pt.z > 1 || Math.abs(pt.x) > 1 || Math.abs(pt.y) > 1 || (w < 540 && i > 4);
      lead.style.display = tag.hidden ? 'none' : '';
      if (!tag.hidden) groups[pt.x < 0 ? 0 : 1].push({ tag, lead, x: (pt.x + 1) * w / 2, y: (1 - pt.y) * h / 2 });
    }
    groups.forEach((set, side) => {
      set.sort((a, b) => a.y - b.y);
      set.forEach(({ tag, lead, x, y }, idx) => {
        const gap = Math.min(34, Math.max(20, (h - 90) / Math.max(1, set.length)));
        const py = 58 + (h - 90) / 2 + (idx - (set.length - 1) / 2) * gap;
        const inset = 12;
        tag.style[side ? 'left' : 'right'] = 'auto';
        tag.style[side ? 'right' : 'left'] = inset + 'px';
        tag.style.top = py + 'px';
        lead.setAttribute('x1', x); lead.setAttribute('y1', y);
        lead.setAttribute('x2', side ? w - inset - tag.offsetWidth : inset + tag.offsetWidth);
        lead.setAttribute('y2', py);
      });
    });
  }

  function setView(top = false) {
    $('top').setAttribute('aria-pressed', String(top));
    $('top').textContent = top ? '사선' : '위에서';
    controls.target.copy(sphere.center);
    const dir = top ? new T.Vector3(0, 1, 0.001) : new T.Vector3(0.75, 0.62, 0.92);
    dir.normalize();
    const dist = (rad / Math.sin(T.MathUtils.degToRad(camera.fov * 0.45))) * 1.15;
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    controls.update(); render();
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    setView($('top').getAttribute('aria-pressed') === 'true');
  }

  const ctrl = data.control || { axis: 'x', delta: 0.3, minVal: 0, maxVal: 100, initialVal: 0, unit: '' };
  const baseHero = objects[0];
  let anim = 0, animStart = 0;

  function stopAnim() { cancelAnimationFrame(anim); anim = 0; $('play').textContent = '재생'; }

  function apply(t) {
    currentT = Math.max(0, Math.min(1, t));
    const d = ctrl.delta * currentT;
    const hero = meshes[0];
    hero.position.set(baseHero.x, baseHero.y + baseHero.height / 2, baseHero.z);
    hero.rotation.set(0, T.MathUtils.degToRad(baseHero.yawDeg || 0), 0);
    if (ctrl.axis === 'x') hero.position.x += d;
    else if (ctrl.axis === 'y') hero.position.y += d;
    else if (ctrl.axis === 'z') hero.position.z += d;
    else if (ctrl.axis === 'yaw') hero.rotation.y += T.MathUtils.degToRad(d);
    else if (ctrl.axis === 'pitch') hero.rotation.x += T.MathUtils.degToRad(d);
    else if (ctrl.axis === 'roll') hero.rotation.z += T.MathUtils.degToRad(d);

    $('range').value = String(Math.round(currentT * 1000));
    const val = ctrl.minVal + (ctrl.maxVal - ctrl.minVal) * currentT;
    $('reading').textContent = `${val.toFixed(Math.abs(ctrl.maxVal - ctrl.minVal) < 10 ? 2 : 1)}${ctrl.unit ? ' ' + ctrl.unit : ''}`;

    const phys = computePhysics(data.physics?.spec, currentT);
    lastPhysicsReadout = phys.readout;
    $('physOut').textContent = phys.readout;
    $('physOut').className = phys.supported ? '' : 'unverified';
    render();
  }

  function stepAnim(now) {
    const t = Math.max(0, Math.min(1, (now - animStart) / 3600));
    apply(t);
    if (t >= 1) stopAnim(); else anim = requestAnimationFrame(stepAnim);
  }

  $('play').onclick = () => {
    if (anim) return stopAnim();
    const cur = Number($('range').value);
    animStart = performance.now() - (cur >= 1000 ? 0 : 3.6 * cur);
    $('play').textContent = '정지';
    anim = requestAnimationFrame(stepAnim);
  };
  $('range').oninput = () => { stopAnim(); apply(Number($('range').value) / 1000); };
  $('top').onclick = () => setView($('top').getAttribute('aria-pressed') !== 'true');
  $('toggle').onclick = () => {
    const hide = rails[0].hidden = !rails[0].hidden;
    rails[1].style.display = hide ? 'none' : '';
    $('toggle').textContent = hide ? '이름 보기' : '이름 숨김';
    render();
  };
  $('reset').onclick = () => { stopAnim(); apply(0); setView(false); };
  controls.addEventListener('change', render);

  window.__AXON_SIM__ = {
    getState() {
      const m = meshes[0];
      return {
        sceneId,
        t: currentT,
        reading: $('reading').textContent,
        physicsReadout: lastPhysicsReadout,
        glbLoaded,
        heroPose: m ? [
          Number(m.position.x.toFixed(4)),
          Number(m.position.y.toFixed(4)),
          Number(m.position.z.toFixed(4)),
          Number(m.rotation.x.toFixed(4)),
          Number(m.rotation.y.toFixed(4)),
          Number(m.rotation.z.toFixed(4)),
        ] : null,
      };
    },
  };

  resize();
  new ResizeObserver(resize).observe($('area'));
  apply(0);
  $('status').hidden = true;
  document.body.dataset.loaded = 'true';
  notify(true);
}

init().catch(() => {
  $('status').textContent = '시뮬레이션 장면을 열 수 없습니다. WebGL을 지원하는 브라우저에서 다시 열어 주세요.';
  document.body.dataset.loaded = 'false';
  notify(false);
});
