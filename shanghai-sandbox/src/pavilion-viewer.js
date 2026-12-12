/**
 * 上海精细化建筑单体库 · 通用单体预览器
 * ---------------------------------------------------------------------------
 * 每栋建筑一个入口文件（src/*-main.js），入口只负责「把工厂函数交给本模块」。
 * 本模块按 config/shanghai-layout.js 里的数字建场景，不硬编码任何与建筑相关的
 * 坐标、尺寸或视角——换一栋楼只换入口，不改这里。
 *
 * 分工：
 *   · models/*.js  → 纯几何，不碰相机/灯光/地面
 *   · config       → 全部数字（world at/yaw/footprint/height + 四组预览视角）
 *   · 本文件        → 渲染器、相机、灯光、接地地面、视角缓动、窗口自适应
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PAVILIONS, VIEW_LABELS, SITE } from '../config/shanghai-layout.js';
import './pavilion.css';

const CANVAS = '#viewport';
const VIEW_BAR = '#view-bar';
const HUD = '#hud';

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function el(selector) {
  return document.querySelector(selector);
}

/**
 * @param {object} options
 * @param {string} options.id             对应 config PAVILIONS 里的 id
 * @param {Function} options.create       模型工厂函数（models/*.js 导出）
 * @param {object} [options.createOptions] 工厂参数（桥梁类才需要传）
 */
export function mountPavilion({ id, create, createOptions = {} }) {
  const spec = PAVILIONS.find((p) => p.id === id);
  if (!spec) throw new Error(`config/shanghai-layout.js 里没有 id = "${id}" 的单体`);

  const canvas = el(CANVAS);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9edf1);

  // 中性「摄影棚」环境贴图：玻璃幕墙与金属材质没有 IBL 会直接发黑，
  // 用 RoomEnvironment 烘一张中性反射底，观感才和主沙盘一致。
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.38;

  /* ------------------------------ 相机 ------------------------------ */
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.5, 20000);
  // 支持 ?view=front|side|iso|top 指定初始视角（截图脚本与外部链接都用它）
  const wanted = new URLSearchParams(window.location.search).get('view');
  const initialView = wanted && spec.views[wanted] ? wanted : spec.defaultView || VIEW_LABELS[0][0];
  const [frontPos, frontTarget] = spec.views[initialView];
  camera.position.fromArray(frontPos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.fromArray(frontTarget);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = Math.max(spec.footprint[0], spec.footprint[1]) * 0.35;
  controls.maxDistance = spec.height * 8 + 1200;
  controls.maxPolarAngle = Math.PI * 0.54;
  controls.update();

  /* ------------------------------ 灯光 ------------------------------ */
  // 主光 / 补光 / 轮廓光的位置按单体尺度等比放大，保证大塔楼与小桥墩光影观感一致
  const s = Math.max(spec.height, spec.footprint[0], spec.footprint[1], 20);

  const hemisphere = new THREE.HemisphereLight(0xdce8f2, 0xa89d8c, 0.85);
  scene.add(hemisphere);

  const keyLight = new THREE.DirectionalLight(0xfff3e2, 2.3);
  keyLight.position.set(s * 0.9, s * 1.6, s * 1.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = s * 0.0016;
  const sc = keyLight.shadow.camera;
  const pad = Math.max(spec.footprint[0], spec.footprint[1]) * 0.95;
  sc.left = -pad;
  sc.right = pad;
  sc.top = pad;
  sc.bottom = -pad;
  sc.near = s * 0.1;
  sc.far = s * 6;
  sc.updateProjectionMatrix();
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xc8d8e8, 0.62);
  fillLight.position.set(-s * 1.3, s * 0.7, -s * 1.0);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffe9cf, 0.34);
  rimLight.position.set(-s * 0.5, s * 1.2, s * 0.5);
  scene.add(rimLight);

  /* ------------------------------ 模型 ------------------------------ */
  const model = create(createOptions);
  if (spec.yawDeg) model.rotation.y = THREE.MathUtils.degToRad(spec.yawDeg);
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
  });
  scene.add(model);

  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  /* ------------------------------ 接地地面 ------------------------------ */
  // 「摄影棚」式处理：地面是一块只吃阴影的透明板（ShadowMaterial），
  // 背景保持整片干净，于是既没有地平线切画面，又能看出建筑确实落在地上。
  // 再铺一小片极淡的尺度网格，方便读「1:1 米制」到底多大。
  const groundY = Math.min(box.min.y, 0) - 0.02;
  const span = Math.max(size.x, size.z, spec.height * 0.6);
  const groundGeo = new THREE.PlaneGeometry(span * 16, span * 16);
  groundGeo.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.ShadowMaterial({ color: 0x3c4148, opacity: 0.17 })
  );
  ground.position.set(center.x, groundY, center.z);
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(span * 2.4, 24, 0xc4ccd4, 0xd6dde4);
  grid.material.transparent = true;
  grid.material.opacity = 0.26;
  grid.position.set(center.x, groundY + 0.012, center.z);
  scene.add(grid);

  // 接地软影：投影只在大尺度上给出方向感，脚下一圈浅渐变才真正让建筑「坐住」。
  const contactTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
    g.addColorStop(0, 'rgba(46,50,56,0.55)');
    g.addColorStop(0.55, 'rgba(46,50,56,0.22)');
    g.addColorStop(1, 'rgba(46,50,56,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();

  const contactGeo = new THREE.PlaneGeometry(size.x * 1.7, size.z * 1.7);
  contactGeo.rotateX(-Math.PI / 2);
  const contact = new THREE.Mesh(
    contactGeo,
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    })
  );
  contact.position.set(center.x, groundY + 0.008, center.z);
  contact.renderOrder = 1;
  scene.add(contact);

  // 尺寸线：正立面宽度处一条浅色标尺，帮助判断「1:1 米制」是真的
  const rulerZ = size.z / 2 + Math.max(size.z * 0.35, 18);
  const rulerGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(center.x - size.x / 2, groundY + 0.03, center.z + rulerZ),
    new THREE.Vector3(center.x + size.x / 2, groundY + 0.03, center.z + rulerZ),
  ]);
  const ruler = new THREE.Line(
    rulerGeo,
    new THREE.LineBasicMaterial({ color: 0x94a1ad, transparent: true, opacity: 0.8 })
  );
  scene.add(ruler);

  /* ------------------------------ 视角切换 ------------------------------ */
  const viewBar = el(VIEW_BAR);
  viewBar.innerHTML = VIEW_LABELS.map(
    ([key, label]) =>
      `<button type="button" data-view="${key}"${key === initialView ? ' class="is-active"' : ''}>${label}</button>`
  ).join('');

  const buttons = Array.from(viewBar.querySelectorAll('button'));
  let tween = null;

  function setView(name, { instant = false } = {}) {
    const view = spec.views[name];
    if (!view) return false;
    for (const button of buttons) button.classList.toggle('is-active', button.dataset.view === name);

    const toPosition = new THREE.Vector3().fromArray(view[0]);
    const toTarget = new THREE.Vector3().fromArray(view[1]);

    if (instant) {
      tween = null;
      camera.position.copy(toPosition);
      controls.target.copy(toTarget);
      controls.update();
      return true;
    }
    tween = {
      fromPosition: camera.position.clone(),
      toPosition,
      fromTarget: controls.target.clone(),
      toTarget,
      t: 0,
      duration: 0.72,
    };
    return true;
  }

  for (const button of buttons) {
    button.addEventListener('click', () => setView(button.dataset.view));
  }

  window.addEventListener('keydown', (event) => {
    const index = ['1', '2', '3', '4'].indexOf(event.key);
    if (index >= 0 && VIEW_LABELS[index]) setView(VIEW_LABELS[index][0]);
  });

  /* ------------------------------ 信息面板 ------------------------------ */
  const hud = el(HUD);
  if (hud) {
    const grade = spec.grade === 'A' ? '精修级' : '精模级';
    hud.innerHTML = `
      <div class="hud-kicker">${spec.built} · ${spec.style}</div>
      <h1>${spec.name}<span>${spec.nameEn}</span></h1>
      <div class="hud-meta">
        <span>高 <b>${spec.height}</b> m</span>
        <span>占地 <b>${spec.footprint[0]} × ${spec.footprint[1]}</b> m</span>
        <span>${grade}</span>
        <span>参考图 <b>${spec.refs.files}</b> 张</span>
      </div>
      <ul class="hud-list">${spec.detail.map((d) => `<li>${d}</li>`).join('')}</ul>
    `;
  }

  /* ------------------------------ 渲染循环 ------------------------------ */
  const clock = new THREE.Clock();

  renderer.setAnimationLoop(() => {
    const delta = Math.min(clock.getDelta(), 0.1);

    if (tween) {
      tween.t = Math.min(1, tween.t + delta / tween.duration);
      const k = easeInOutCubic(tween.t);
      camera.position.lerpVectors(tween.fromPosition, tween.toPosition, k);
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k);
      if (tween.t >= 1) tween = null;
    }

    controls.update();
    renderer.render(scene, camera);
  });

  /* ------------------------------ 自适应 ------------------------------ */
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ------------------------------ 调试接口 ------------------------------ */
  window.pavilion = {
    ready: false,
    site: SITE,
    spec,
    scene,
    camera,
    controls,
    model,
    setView,
    getBounds() {
      return {
        min: box.min.toArray().map((v) => Number(v.toFixed(2))),
        max: box.max.toArray().map((v) => Number(v.toFixed(2))),
        size: size.toArray().map((v) => Number(v.toFixed(2))),
      };
    },
    getCameraState() {
      return {
        position: camera.position.toArray().map((v) => Number(v.toFixed(2))),
        target: controls.target.toArray().map((v) => Number(v.toFixed(2))),
      };
    },
    lightScale: s,
  };

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.pavilion.ready = true;
    });
  });

  return { scene, camera, controls, model, renderer, spec };
}
