/**
 * 上海微缩沙盘 · 场景入口
 * ---------------------------------------------------------------------------
 * 这里只负责「把模型放进场景」：渲染器、相机、灯光、控制器、视角切换。
 * 塔本身的所有几何都在 models/oriental-pearl-tower.js，方便后续并进大场景。
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createOrientalPearlTower } from '../models/oriental-pearl-tower.js';

/* -------------------------------------------------------------------------- */
/* 视角预设：全部以米为单位，target 取塔身中段，保证 468m 全高都进画          */
/* -------------------------------------------------------------------------- */

const VIEWS = {
  front: { position: [0, 236, 720], target: [0, 234, 0] },
  side: { position: [720, 236, 0], target: [0, 234, 0] },
  iso: { position: [465, 614, 465], target: [0, 234, 0] },
  back: { position: [0, 236, -720], target: [0, 234, 0] },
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
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeef1f4);

/* -------------------------------------------------------------------------- */
/* 相机与控制器                                                                */
/* -------------------------------------------------------------------------- */

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 1, 8000);
camera.position.fromArray(VIEWS.front.position);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.fromArray(VIEWS.front.target);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 40;
controls.maxDistance = 2400;
controls.maxPolarAngle = Math.PI * 0.52;
controls.update();

/* -------------------------------------------------------------------------- */
/* 灯光：一盏主光 + 一盏补光 + 半球环境光，不做阴影贴图和任何后期               */
/* -------------------------------------------------------------------------- */

const hemisphere = new THREE.HemisphereLight(0xdfe9f2, 0xb6ad9f, 1.35);
scene.add(hemisphere);

const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.1);
keyLight.position.set(420, 760, 560);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xcfe0f0, 0.75);
fillLight.position.set(-560, 320, -420);
scene.add(fillLight);

/* -------------------------------------------------------------------------- */
/* 场景内容                                                                    */
/* -------------------------------------------------------------------------- */

// 不铺地面：这是一座要并进大沙盘的单体，自己带一块地盘反而会和大场景打架。
// 需要看地平线时，把下面的 previewGround 取消注释即可。
// const previewGround = new THREE.Mesh(
//   new THREE.CircleGeometry(900, 48),
//   new THREE.MeshStandardMaterial({ color: 0xe9ecee, roughness: 1, metalness: 0 }),
// );
// previewGround.rotation.x = -Math.PI / 2;
// previewGround.position.y = -0.05;
// previewGround.name = 'PreviewGround';
// scene.add(previewGround);

const tower = createOrientalPearlTower();
scene.add(tower);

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
/* 调试接口：给截图脚本和后续联调用的                                          */
/* -------------------------------------------------------------------------- */

window.sandtable = {
  ready: false,
  scene,
  camera,
  controls,
  model: tower,
  setView,
  getBounds() {
    // precise=true：按顶点算真实包围盒，避免倾斜圆柱的 AABB 膨胀把下界撑到负数
    const box = new THREE.Box3().setFromObject(tower, true);
    const size = new THREE.Vector3();
    box.getSize(size);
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
};

// 等一帧真的画出来再置位，截图脚本据此判断可以拍了
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    window.sandtable.ready = true;
  });
});
