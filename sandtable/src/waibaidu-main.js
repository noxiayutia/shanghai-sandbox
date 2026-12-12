/**
 * 外白渡桥河口区域 · 场景入口
 * ===========================================================================
 * 这一页把两栋已验收单体（海关大楼 / 东方明珠）放进苏州河汇入黄浦江的河口，
 * 周围按 config/waibaidu-layout.js 补齐地形、江面、苏州河、道路、步道、三座桥
 * 与 40 多栋占位体量。
 *
 * 分工：
 *   config/waibaidu-layout.js  —— 谁在哪、多大、多高（唯一摆位来源）
 *   src/waibaidu-field.js      —— 高程函数（唯一落地标高来源）
 *   src/waibaidu-plan.js       —— 垫层、四角标高、净距、树位（纯数学）
 *   src/waibaidu-*.js          —— 只负责把 plan 变成 three 对象
 *   本文件                     —— 渲染器 / 相机 / 灯光 / 视角 / 报告出口
 *
 * 前面的 index.html、customs.html、bund.html 保持原样，互不影响。
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { VIEWS, SCENE_BOUNDS } from '../config/waibaidu-layout.js';
import { buildPlan } from './waibaidu-plan.js';
import {
  buildTerrain,
  buildWater,
  buildRoads,
  buildRiversidePaths,
  buildGreenPatches,
} from './waibaidu-terrain.js';
import { buildBuildings } from './waibaidu-buildings.js';
import { buildBridges } from './waibaidu-bridges.js';
import { buildTrees } from './waibaidu-trees.js';
import { renderMarkdown } from './waibaidu-report.js';

/* -------------------------------------------------------------------------- */
/* 渲染器                                                                      */
/* -------------------------------------------------------------------------- */

const canvas = document.querySelector('#viewport');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe8ee);
// 2.3 km 景深，加一点点雾把远端压淡，不然天与地会硬切
scene.fog = new THREE.FogExp2(0xdfe8ee, 0.00009);

/* -------------------------------------------------------------------------- */
/* 相机与控制器                                                                */
/* -------------------------------------------------------------------------- */

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 1, 40000);
const initialView = VIEWS.estuary;
camera.position.fromArray(initialView.position);
camera.fov = initialView.fov;
camera.updateProjectionMatrix();

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.fromArray(initialView.target);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 45;
controls.maxDistance = 16000;
// 正俯视要求极角正好 90°，所以上限卡在 90°，不允许翻到地平线以下
controls.maxPolarAngle = Math.PI * 0.5;
controls.update();

/* -------------------------------------------------------------------------- */
/* 灯光：主光从东南偏高处打，正好照亮外滩那排朝东的立面                        */
/* -------------------------------------------------------------------------- */

const hemisphere = new THREE.HemisphereLight(0xdce8f2, 0xa89f8c, 0.82);
scene.add(hemisphere);

const keyLight = new THREE.DirectionalLight(0xfff4e3, 2.05);
keyLight.position.set(2400, 2600, 1400);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xc7d8e8, 0.6);
fillLight.position.set(-1600, 900, -1200);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffe8d0, 0.28);
rimLight.position.set(-300, 1200, 2400);
scene.add(rimLight);

/* -------------------------------------------------------------------------- */
/* 场景内容                                                                    */
/* -------------------------------------------------------------------------- */

const t0 = performance.now();

const plan = buildPlan();
const terrain = buildTerrain();
const water = buildWater();
const roads = buildRoads();
const paths = buildRiversidePaths();
const green = buildGreenPatches();
const buildings = buildBuildings(plan);
const bridges = buildBridges(plan);
const trees = buildTrees(plan);

scene.add(terrain.group, water, roads.group, paths.group, green);
scene.add(buildings.group, bridges.group, trees.group);

const t1 = performance.now();

/* -------------------------------------------------------------------------- */
/* 统计                                                                        */
/* -------------------------------------------------------------------------- */

function sceneTotals() {
  let meshes = 0;
  let triangles = 0;
  scene.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    meshes += 1;
    const geo = child.geometry;
    const count = geo.index ? geo.index.count : geo.getAttribute('position').count;
    const instanced = child.isInstancedMesh ? child.count : 1;
    triangles += (count / 3) * instanced;
  });
  return { meshes, triangles: Math.round(triangles) };
}

const totals = sceneTotals();

const report = {
  builtAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
  bounds: SCENE_BOUNDS,
  stats: plan.stats,
  build: {
    ms: Math.round(t1 - t0),
    meshes: totals.meshes,
    triangles: totals.triangles,
    pads: plan.buildings.length + plan.stats.supportCount,
    treeMeshes: trees.stats.instancedMeshes,
    terrain: terrain.stats,
    roads: roads.stats,
    paths: paths.stats,
    bridges: bridges.stats,
    buildings: buildings.stats,
  },
  buildings: plan.buildings.map((b) => ({
    id: b.id,
    name: b.name,
    kind: b.kind,
    bank: b.bank,
    yawDeg: b.yawDeg,
    at: b.at,
    footprint: b.footprint,
    height: b.height,
    pad: b.pad,
    corners: b.corners,
    ground: b.ground,
    seated: b.seated,
    wet: b.wet,
  })),
  bridges: plan.bridges.map((b) => ({
    id: b.id,
    name: b.name,
    kind: b.kind,
    at: b.at,
    length: b.length,
    width: b.width,
    deckY: b.deckY,
    deckAabb: b.deckAabb,
    supports: b.supports.map((s) => ({
      id: s.id,
      kind: s.kind,
      main: s.main,
      at: s.at,
      footprint: s.footprint,
      pad: s.pad,
      corners: s.corners,
      ground: s.ground,
      seated: s.seated,
    })),
  })),
  clearance: plan.clearance,
  trees: plan.trees,
};

// 页头那行统计按实际构建结果填，避免改配置之后文案和模型对不上
const hintMeta = document.querySelector('#hint-meta');
if (hintMeta) {
  const span = (SCENE_BOUNDS.zMax - SCENE_BOUNDS.zMin) / 1000;
  hintMeta.textContent = `${plan.stats.buildingCount} 栋建筑 · ${plan.stats.bridgeCount} 座跨河桥 · ${plan.trees.total} 株树 · ${span.toFixed(2)} km 江段`;
}

/* -------------------------------------------------------------------------- */
/* 视角切换                                                                    */
/* -------------------------------------------------------------------------- */

const viewBar = document.querySelector('#view-bar');
const buttons = [];

for (const [name, view] of Object.entries(VIEWS)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.view = name;
  button.textContent = view.label;
  button.addEventListener('click', () => setView(name));
  viewBar.appendChild(button);
  buttons.push(button);
}

function setActiveButton(name) {
  for (const button of buttons) button.classList.toggle('is-active', button.dataset.view === name);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

let tween = null;
let currentView = null;

function setView(name, { instant = false } = {}) {
  const view = VIEWS[name];
  if (!view) return false;

  setActiveButton(name);
  currentView = name;

  const toPosition = new THREE.Vector3().fromArray(view.position);
  const toTarget = new THREE.Vector3().fromArray(view.target);
  const toFov = view.fov ?? camera.fov;
  const toUp = new THREE.Vector3().fromArray(view.up ?? [0, 1, 0]);

  // up 必须先切：正俯视要换 up，其余视角回到 +Y，否则 OrbitControls 的极角基准会错
  camera.up.copy(toUp);

  if (instant) {
    tween = null;
    camera.position.copy(toPosition);
    camera.fov = toFov;
    camera.updateProjectionMatrix();
    controls.target.copy(toTarget);
    controls.update();
    return true;
  }

  tween = {
    fromPosition: camera.position.clone(),
    toPosition,
    fromTarget: controls.target.clone(),
    toTarget,
    fromFov: camera.fov,
    toFov,
    t: 0,
    duration: 0.9,
  };
  return true;
}

setView('estuary', { instant: true });

/* -------------------------------------------------------------------------- */
/* 指北针                                                                      */
/* -------------------------------------------------------------------------- */

const compassNeedle = document.querySelector('#compass-needle');
const northVec = new THREE.Vector3(0, 0, -1);
const camRight = new THREE.Vector3();
const camUp = new THREE.Vector3();

function updateCompass() {
  if (!compassNeedle) return;
  camRight.setFromMatrixColumn(camera.matrixWorld, 0);
  camUp.setFromMatrixColumn(camera.matrixWorld, 1);
  const ax = northVec.dot(camRight);
  const ay = northVec.dot(camUp);
  const deg = (Math.atan2(ax, ay) * 180) / Math.PI;
  compassNeedle.setAttribute('transform', `rotate(${deg.toFixed(1)} 22 22)`);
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
    camera.fov = tween.fromFov + (tween.toFov - tween.fromFov) * k;
    camera.updateProjectionMatrix();
    if (tween.t >= 1) tween = null;
  }

  controls.update();
  updateCompass();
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
/* 调试与交付接口                                                              */
/* -------------------------------------------------------------------------- */

window.sandtable = {
  ready: false,
  scene,
  camera,
  controls,
  plan,
  report,
  setView,
  markdown: () => renderMarkdown(report),
  getBounds() {
    const box3 = new THREE.Box3().setFromObject(scene, true);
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
      fov: Number(camera.fov.toFixed(2)),
      up: camera.up.toArray(),
    };
  },
};

requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    window.sandtable.ready = true;
  });
});
