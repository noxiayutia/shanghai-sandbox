/**
 * 上海微缩沙盘 · 上海海关大楼 · 场景入口
 * ---------------------------------------------------------------------------
 * 与东方明珠那一页完全独立：渲染器、相机、灯光、控制器都在这里重新建一套，
 * 不共享任何状态，两页可以各自演进而互不影响。
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCustomsHouse } from '../models/customs-house.js';

/* -------------------------------------------------------------------------- */
/* 视角预设：建筑 58m 面宽 × 36m 进深 × 81.5m 高，target 取体量中段            */
/* -------------------------------------------------------------------------- */

const VIEWS = {
  front: { position: [0, 44, 140], target: [0, 40, 0] },
  side: { position: [140, 44, 0], target: [0, 40, 0] },
  iso: { position: [78, 92, 92], target: [0, 38, 0] },
  back: { position: [0, 44, -140], target: [0, 40, 0] },
};

/* -------------------------------------------------------------------------- */
/* 渲染器                                                                      */
/* -------------------------------------------------------------------------- */

const canvas = document.querySelector('#viewport');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeef1f4);

/* -------------------------------------------------------------------------- */
/* 相机与控制器                                                                */
/* -------------------------------------------------------------------------- */

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.5, 4000);
camera.position.fromArray(VIEWS.front.position);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.fromArray(VIEWS.front.target);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 30;
controls.maxDistance = 900;
controls.maxPolarAngle = Math.PI * 0.52;
controls.update();

/* -------------------------------------------------------------------------- */
/* 灯光：主光偏右前上方，模拟照在正立面上的偏侧光；冷补光压阴影面              */
/* -------------------------------------------------------------------------- */

const hemisphere = new THREE.HemisphereLight(0xdce8f2, 0xa89d8c, 1.05);
scene.add(hemisphere);

const keyLight = new THREE.DirectionalLight(0xfff3e2, 2.35);
keyLight.position.set(120, 180, 220);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xc8d8e8, 0.7);
fillLight.position.set(-170, 80, -130);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffe9cf, 0.35);
rimLight.position.set(-60, 140, 60);
scene.add(rimLight);

/* -------------------------------------------------------------------------- */
/* 场景内容                                                                    */
/* -------------------------------------------------------------------------- */

const building = createCustomsHouse();
// 建筑正立面朝 +Z，默认就与相机正面视角对齐，无需额外旋转
scene.add(building);

/* -------------------------------------------------------------------------- */
/* 视角切换                                                                    */
/* -------------------------------------------------------------------------- */

const viewBar = document.querySelector('#view-bar');
const buttons = Array.from(viewBar.querySelectorAll('button'));
let tween = null;

function setActiveButton(name) {
  for (const button of buttons) {
    button.classList.toggle('is-active', button.dataset.view === name);
  }
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function setView(name, { instant = false } = {}) {
  const view = VIEWS[name];
  if (!view) return false;

  setActiveButton(name);

  const toPosition = new THREE.Vector3().fromArray(view.position);
  const toTarget = new THREE.Vector3().fromArray(view.target);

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
    duration: 0.7,
  };
  return true;
}

for (const button of buttons) {
  button.addEventListener('click', () => setView(button.dataset.view));
}

/* -------------------------------------------------------------------------- */
/* 渲染循环                                                                    */
/* -------------------------------------------------------------------------- */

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

/* -------------------------------------------------------------------------- */
/* 窗口自适应                                                                  */
/* -------------------------------------------------------------------------- */

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* -------------------------------------------------------------------------- */
/* 调试接口                                                                    */
/* -------------------------------------------------------------------------- */

window.sandtable = {
  ready: false,
  scene,
  camera,
  controls,
  model: building,
  setView,
  getBounds() {
    const box3 = new THREE.Box3().setFromObject(building, true);
    const size = new THREE.Vector3();
    box3.getSize(size);
    return {
      min: box3.min.toArray().map((v) => Number(v.toFixed(2))),
      max: box3.max.toArray().map((v) => Number(v.toFixed(2))),
      size: size.toArray().map((v) => Number(v.toFixed(2))),
    };
  },
  getCameraState() {
    return {
      position: camera.position.toArray().map((v) => Number(v.toFixed(2))),
      target: controls.target.toArray().map((v) => Number(v.toFixed(2))),
    };
  },
};

requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    window.sandtable.ready = true;
  });
});
