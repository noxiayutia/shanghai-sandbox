/**
 * 上海外滩全景骨架 · 场景入口
 * ===========================================================================
 * 这一页把前面两个单体（东方明珠 / 海关大楼）第一次放进同一张场景里，
 * 周围按 config/bund-layout.js 的布置补齐地形、江面、道路、步道、桥与占位体量。
 *
 * 分工：
 *   config/bund-layout.js  —— 谁在哪、多大、多高（唯一的摆位来源）
 *   src/bund-field.js      —— 高程函数（唯一的落地标高来源）
 *   src/bund-plan.js       —— 把上面两个算成垫层、四角标高、净距、树位
 *   src/bund-*.js          —— 只负责把 plan 变成 three 对象
 *   本文件                 —— 渲染器 / 相机 / 灯光 / 视角 / 报告出口
 *
 * 单体页面（index.html、customs.html）保持原样，互不影响。
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { VIEWS, SANDTABLE_BOUNDS } from '../config/bund-layout.js';
import { buildPlan } from './bund-plan.js';
import { buildTerrain, buildRoads, buildRiversidePaths, buildGreenPatches } from './bund-terrain.js';
import { createEnvironment } from './environment.js';
import { createWaterSystem } from './water.js';
import { createCityContext } from './cityContext.js';
import { createAmbientTraffic } from './ambientTraffic.js';
import { createLightingPresets, resolveToneMapping } from './lightingPresets.js';
import { WARM_DAY } from './daylightTheme.js';
import { buildBuildings } from './bund-buildings.js';
import { buildBridges } from './bund-bridges.js';
import { buildJoints } from './bund-joints.js';
import { buildLabels } from './bund-labels.js';
import { buildTrees } from './bund-trees.js';
import { renderMarkdown } from './bund-report.js';

/* -------------------------------------------------------------------------- */
/* 渲染器                                                                      */
/* -------------------------------------------------------------------------- */

const canvas = document.querySelector('#viewport');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// 初始即按「日昼」主题编译材质，避免启动后 applyMode('day') 再切 toneMapping 触发全场景重编译
renderer.toneMapping = resolveToneMapping(WARM_DAY.toneMapping);
renderer.toneMappingExposure = WARM_DAY.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();

/* -------------------------------------------------------------------------- */
/* 相机与控制器（大尺度 7.55 km：near = 4 >= 2, far = 80000 >= 25000）         */
/* -------------------------------------------------------------------------- */

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 4, 80000);
const initialView = VIEWS.panorama;
camera.position.fromArray(initialView.position);
camera.fov = initialView.fov;
camera.updateProjectionMatrix();

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.fromArray(initialView.target);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 60;
controls.maxDistance = 30000;
// 正俯视要求极角正好 90°，所以上限就卡在 90°，不允许翻到地平线以下
controls.maxPolarAngle = Math.PI * 0.5;
controls.update();

/* -------------------------------------------------------------------------- */
/* 物理天空 / IBL 反射 / 地平线雾效 / 远景地平面 / 动态跟随阴影                 */
/* -------------------------------------------------------------------------- */

const environment = createEnvironment(renderer, scene);
environment.update(controls.target);

/* -------------------------------------------------------------------------- */
/* 场景内容                                                                    */
/* -------------------------------------------------------------------------- */

const t0 = performance.now();

const plan = buildPlan();
const terrain = buildTerrain();
const waterSystem = createWaterSystem({
  sunDirection: environment.sunDirection,
  sunColor: WARM_DAY.water.sunColor,
  anisotropy: Math.min(16, renderer.capabilities.getMaxAnisotropy()),
  fog: scene.fog !== null,
});
const roads = buildRoads();
const paths = buildRiversidePaths();
const green = buildGreenPatches(plan);
const buildings = buildBuildings(plan);
const bridges = buildBridges(plan);
const trees = buildTrees(plan);
const cityContext = createCityContext(plan, {
  anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
});
const ambientTraffic = createAmbientTraffic();

// 接口过渡铺装 —— 依赖 buildings 与 bridges 的实际落位，必须放在它们之后
const joints = buildJoints(plan, bridges);

// 景点标签：先刷新世界矩阵，直接绑定至对应精模主体（排除垫层/阴影贴片/引桥）的 Box3 顶部中心
scene.add(buildings.group, bridges.group);
scene.updateMatrixWorld(true);
const anchors = {};
for (const [id, nodeName, preferChild] of [
  ['shanghai-tower', 'Building:shanghai-tower', 'Model:shanghai-tower'],
  ['swfc', 'Building:swfc', 'Model:swfc'],
  ['jin-mao', 'Building:jin-mao', 'Model:jin-mao'],
  ['oriental-pearl', 'Building:oriental-pearl', 'Model:oriental-pearl'],
  ['customs-house', 'Building:customs-house', 'Model:customs-house'],
  ['hsbc-building', 'Building:hsbc-building', 'Model:hsbc-building'],
  ['sassoon-house', 'Building:sassoon-house', 'Model:sassoon-house'],
  ['peoples-heroes-monument', 'Building:peoples-heroes-monument', 'Model:peoples-heroes-monument'],
  ['broadway-mansions', 'Building:broadway-mansions', 'Model:broadway-mansions'],
  ['post-office', 'Building:post-office', 'Model:post-office'],
  ['mercedes-benz-arena', 'Building:mercedes-benz-arena', 'Model:mercedes-benz-arena'],
  ['china-art-palace', 'Building:china-art-palace', 'Model:china-art-palace'],
  ['waibaidu', 'Bridge:waibaidu', 'Truss'],
  ['nanpu', 'Bridge:nanpu', 'Model:nanpu-bridge'],
]) {
  const rootTarget = scene.getObjectByName(nodeName);
  if (!rootTarget) continue;
  const target = (preferChild && rootTarget.getObjectByName(preferChild)) || rootTarget;
  const box3 = new THREE.Box3().setFromObject(target, true);
  const center = new THREE.Vector3();
  box3.getCenter(center);
  anchors[id] = {
    x: Number(center.x.toFixed(2)),
    y: Number(box3.max.y.toFixed(2)),
    z: Number(center.z.toFixed(2)),
  };
}

const labels = buildLabels(anchors);
waterSystem.setReflectionExclusions([labels.group]);

scene.add(terrain.group, waterSystem.group, roads.group, paths.group, green);
scene.add(trees.group, cityContext.group, ambientTraffic.group);
scene.add(joints.group, labels.group);

environment.applyShadows({
  terrainGroup: terrain.group,
  roadsGroup: roads.group,
  pathsGroup: paths.group,
  greenGroup: green,
  buildingsGroup: buildings.group,
  bridgesGroup: bridges.group,
  treesGroup: trees.group,
  jointsGroup: joints.group,
  labelsGroup: labels.group,
  waterSystem,
});

const lightingPresets = createLightingPresets({
  renderer,
  scene,
  camera,
  environment,
  waterSystem,
  terrainGroup: terrain.group,
  roadsGroup: roads.group,
  pathsGroup: paths.group,
  buildingsGroup: buildings.group,
  bridgesGroup: bridges.group,
  cityContextGroup: cityContext.group,
  greenGroup: green,
  labelsGroup: labels.group,
  labelsController: labels,
  ambientTraffic,
});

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
  bounds: SANDTABLE_BOUNDS,
  stats: plan.stats,
  build: {
    ms: Math.round(t1 - t0),
    meshes: totals.meshes,
    triangles: totals.triangles,
    pads: plan.buildings.length,
    treeMeshes: trees.stats.instancedMeshes,
    terrain: terrain.stats,
    roads: roads.stats,
    paths: paths.stats,
    bridges: bridges.stats,
    buildings: buildings.stats,
    cityContext: cityContext.stats,
    ambientTraffic: ambientTraffic.stats,
    joints: joints.stats,
    labels: labels.stats,
  },
  /** 三处地标的实际接装参数（不是配置里的意图值，是算出来的落位值） */
  landmarks: {
    real: plan.real.map((b) => ({
      id: b.id,
      name: b.name,
      at: [b.at[0], b.pad.top, b.at[1]],
      yawDeg: b.yawDeg,
      scale: 1,
      padTop: b.pad.top,
      padSize: b.pad.size,
      groundUnder: b.ground,
    })),
    bridge: bridges.stats.placements,
  },
  /** 三处接口的高差实测 */
  joints: joints.stats.records,
  labels: labels.stats.items,
  buildings: plan.buildings.map((b) => ({
    id: b.id,
    name: b.name,
    kind: b.kind,
    bank: b.bank,
    at: b.at,
    footprint: b.footprint,
    height: b.height,
    pad: b.pad,
    corners: b.corners,
    ground: b.ground,
    seated: b.seated,
  })),
  bridges: plan.bridges,
  clearance: plan.clearance,
  trees: plan.trees,
};

// 页头统计按实际构建结果动态填入
const hintMeta = document.querySelector('#hint-meta');
if (hintMeta) {
  const span = (SANDTABLE_BOUNDS.zMax - SANDTABLE_BOUNDS.zMin) / 1000;
  hintMeta.textContent = `${plan.stats.buildingCount} 栋建筑（${plan.stats.realCount} 精模）· ${bridges.stats.count} 座跨河桥（${bridges.stats.realCount} 精模）· ${plan.trees.total} 株树 · ${span.toFixed(2)} km 江段`;
}

/* -------------------------------------------------------------------------- */
/* 氛围切换（白昼 / 黄金日落 / 璀璨夜景）                                       */
/* -------------------------------------------------------------------------- */

const moodBar = document.querySelector('#mood-bar');
const moodButtons = [];

function setMood(mode) {
  const ok = lightingPresets.applyMode(mode);
  if (!ok) return false;
  for (const btn of moodButtons) {
    btn.classList.toggle('is-active', btn.dataset.mood === mode);
  }
  environment.update(controls.target);
  return true;
}

if (moodBar) {
  for (const m of lightingPresets.modes) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.mood = m.id;
    btn.textContent = m.label;
    btn.addEventListener('click', () => setMood(m.id));
    moodBar.appendChild(btn);
    moodButtons.push(btn);
  }
}

const requestedMood = new URLSearchParams(window.location.search).get('mood');
setMood(requestedMood && lightingPresets.modes.some((m) => m.id === requestedMood) ? requestedMood : 'day');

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

/**
 * 动态计算「正俯视」机位：根据 7.55 km 沙盘真实包围盒、画布宽高比与 FOV，
 * 让沙盘横向占满视口宽度约 88%（85%~90%），并将 target 轻微向 +X（屏幕上方）偏移以避开顶部两行导航栏。
 */
function computeTopViewPose(aspect, fovDeg = 34) {
  const spanZ = SANDTABLE_BOUNDS.zMax - SANDTABLE_BOUNDS.zMin;
  const spanX = SANDTABLE_BOUNDS.xMax - SANDTABLE_BOUNDS.xMin;
  const cx = (SANDTABLE_BOUNDS.xMin + SANDTABLE_BOUNDS.xMax) * 0.5;
  const cz = (SANDTABLE_BOUNDS.zMin + SANDTABLE_BOUNDS.zMax) * 0.5;
  const halfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const safeAspect = Math.max(0.6, aspect || 16 / 9);

  const hForWidth = (spanZ / 0.88) / (2 * halfTan * safeAspect);
  const hForHeight = (spanX / 0.72) / (2 * halfTan);
  const height = Math.max(hForWidth, hForHeight);

  const visibleSpanX = 2 * height * halfTan;
  const targetX = cx + visibleSpanX * 0.068;

  return {
    position: new THREE.Vector3(targetX, height, cz),
    target: new THREE.Vector3(targetX, 0, cz),
    fov: fovDeg,
  };
}

function resolveViewPose(name, view) {
  if (view.dynamicTopFit) {
    return computeTopViewPose(camera.aspect, view.fov ?? 34);
  }
  return {
    position: new THREE.Vector3().fromArray(view.position),
    target: new THREE.Vector3().fromArray(view.target),
    fov: view.fov ?? camera.fov,
  };
}

function setView(name, { instant = false } = {}) {
  const view = VIEWS[name];
  if (!view) return false;

  setActiveButton(name);
  currentView = name;

  const pose = resolveViewPose(name, view);
  const toPosition = pose.position;
  const toTarget = pose.target;
  const toFov = pose.fov;
  const toUp = new THREE.Vector3().fromArray(view.up ?? [0, 1, 0]);

  // up 必须先切：正俯视要「东为上」，其余视角回到 +Y，否则 OrbitControls 的极角基准会错
  camera.up.copy(toUp);

  if (instant) {
    tween = null;
    camera.position.copy(toPosition);
    camera.fov = toFov;
    camera.updateProjectionMatrix();
    controls.target.copy(toTarget);
    controls.update();
    lightingPresets.updateDynamicFog(camera.position.distanceTo(controls.target), {
      isTopView: name === 'top',
      immediate: true,
    });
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

// 支持 ?view=waibaidu 这类深链，交付截图和联调都用得上
const requestedView = new URLSearchParams(window.location.search).get('view');
setView(VIEWS[requestedView] ? requestedView : 'panorama', { instant: true });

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
  // 正俯视时南北向被压到接近 0，仍能靠 x 分量给出方向
  const deg = (Math.atan2(ax, ay) * 180) / Math.PI;
  compassNeedle.setAttribute('transform', `rotate(${deg.toFixed(1)} 22 22)`);
}

/* -------------------------------------------------------------------------- */
/* 渲染循环                                                                    */
/* -------------------------------------------------------------------------- */

const clock = new THREE.Clock();

/** 宏观片区导览标签（总览全景 / 正俯视 / 相机距离 > 2600m 时替代单体小标签，支持点击平滑飞往对应区域） */
const MACRO_ZONES = [
  {
    id: 'bund-suzhou',
    title: '外滩·苏州河口',
    sub: 'The Bund · Suzhou Creek',
    anchor: new THREE.Vector3(-40, 72, -260),
    accent: '#c0935b',
    view: 'bund',
  },
  {
    id: 'lujiazui',
    title: '陆家嘴金融城',
    sub: 'Lujiazui CBD',
    anchor: new THREE.Vector3(1060, 200, 220),
    accent: '#4a94c8',
    view: 'lujiazui',
  },
  {
    id: 'nanpu',
    title: '南浦大桥',
    sub: 'Nanpu Bridge',
    anchor: new THREE.Vector3(343, 155, 3513),
    accent: '#5f809c',
    view: 'nanpu',
  },
  {
    id: 'expo',
    title: '世博片区',
    sub: 'Shanghai Expo Zone',
    anchor: new THREE.Vector3(390, 82, 5710),
    accent: '#c94a44',
    view: 'expo',
  },
];

const macroLabelsLayer = document.querySelector('#macro-labels');
const macroLabelItems = [];
if (macroLabelsLayer) {
  macroLabelsLayer.innerHTML = '';
  for (const zone of MACRO_ZONES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'macro-label';
    btn.dataset.zone = zone.id;
    btn.dataset.view = zone.view;
    btn.innerHTML = `
      <span class="macro-label-card">
        <span class="macro-label-bar" style="background:${zone.accent}"></span>
        <span class="macro-label-text">
          <span class="macro-label-title">${zone.title}</span>
          <span class="macro-label-sub">${zone.sub}</span>
        </span>
        <span class="macro-label-arrow" aria-hidden="true">›</span>
      </span>
      <span class="macro-label-stem" style="background:${zone.accent}"></span>
      <span class="macro-label-dot" style="background:${zone.accent}"></span>
    `;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setView(zone.view);
    });
    macroLabelsLayer.appendChild(btn);
    macroLabelItems.push({ zone, el: btn });
  }
}

const macroProjVec = new THREE.Vector3();
const MACRO_LABEL_DISTANCE = 2600;

/** 近景时收起标签：接口近景要看清铺装接缝，标签飘在画面里反而挡视线 */
const labelNodes = labels.group.children.filter((n) => n.isSprite);
const HIDE_LABEL_WITHIN = 140;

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
  const camDist = camera.position.distanceTo(controls.target);
  const isTopView = currentView === 'top' && Math.abs(camera.up.x) > 0.5;
  lightingPresets.updateDynamicFog(camDist, { isTopView });

  environment.update(controls.target);
  waterSystem.update(delta);
  ambientTraffic.update(delta);
  updateCompass();

  // 两级标签切换：宏观视角或相机距目标 > 2600m 时显示大号片区导览标签，隐藏密密麻麻的单体标签
  const showMacroLabels =
    camDist > MACRO_LABEL_DISTANCE ||
    (tween !== null && (currentView === 'panorama' || currentView === 'top'));

  if (macroLabelsLayer) {
    macroLabelsLayer.classList.toggle('is-hidden', !showMacroLabels);
    if (showMacroLabels) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      for (let i = 0; i < macroLabelItems.length; i += 1) {
        const { zone, el } = macroLabelItems[i];
        macroProjVec.copy(zone.anchor).project(camera);
        const onScreen =
          macroProjVec.z >= -1 &&
          macroProjVec.z <= 1 &&
          macroProjVec.x >= -1.08 &&
          macroProjVec.x <= 1.08 &&
          macroProjVec.y >= -1.08 &&
          macroProjVec.y <= 1.08;
        if (!onScreen) {
          el.style.display = 'none';
        } else {
          const sx = (macroProjVec.x * 0.5 + 0.5) * vw;
          const sy = (-macroProjVec.y * 0.5 + 0.5) * vh;
          el.style.display = 'flex';
          el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
      }
    }
  }

  for (const node of labelNodes) {
    const d = camera.position.distanceTo(node.position);
    const show = !showMacroLabels && d > HIDE_LABEL_WITHIN && camera.position.y < 6000;
    node.visible = show;
    const line = node.userData?.leaderLine;
    if (line) line.visible = show;

    if (show && node.userData && node.userData.baseHeight) {
      // 远景自动缩小标签字号并收短悬空高度，同步更新细指引线顶端
      const farT = THREE.MathUtils.clamp((d - 1600) / 2000, 0, 1);
      const scaleK = THREE.MathUtils.lerp(1.0, 0.68, farT);
      const liftK = THREE.MathUtils.lerp(1.0, 0.68, farT);
      const h = node.userData.baseHeight * scaleK;
      const topY = node.userData.anchorY + node.userData.baseLift * liftK;
      node.scale.set(h * node.userData.aspect, h, 1);
      node.position.y = topY;
      if (line) {
        const posAttr = line.geometry.getAttribute('position');
        const lineTopY = Math.max(node.userData.anchorY + 1.2, topY - 1.2);
        if (Math.abs(posAttr.getY(1) - lineTopY) > 0.05) {
          posAttr.setY(1, lineTopY);
          posAttr.needsUpdate = true;
        }
      }
    }
  }

  lightingPresets.render();
});

/* -------------------------------------------------------------------------- */
/* 窗口自适应                                                                  */
/* -------------------------------------------------------------------------- */

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  lightingPresets.resize(window.innerWidth, window.innerHeight);
  // 若当前处于正俯视且未在补间动画中，窗口尺寸变化时自动重算贴合高度
  if (currentView === 'top' && !tween) {
    const pose = computeTopViewPose(camera.aspect, VIEWS.top.fov ?? 34);
    camera.position.copy(pose.position);
    controls.target.copy(pose.target);
    controls.update();
    lightingPresets.updateDynamicFog(camera.position.distanceTo(controls.target), {
      isTopView: true,
      immediate: true,
    });
  }
});

/* -------------------------------------------------------------------------- */
/* 调试与交付接口                                                              */
/* -------------------------------------------------------------------------- */

window.sandtable = {
  ready: false,
  renderer,
  scene,
  camera,
  controls,
  environment,
  waterSystem,
  cityContext,
  ambientTraffic,
  lightingPresets,
  plan,
  report,
  joints: joints.stats.records,
  labels: labels.stats.items,
  setView,
  setMood,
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

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    renderer.setAnimationLoop(null);
    controls.dispose();
    lightingPresets.dispose();
    labels.dispose();
    ambientTraffic.dispose();
    cityContext.dispose();
    waterSystem.dispose();
    environment.dispose();
    renderer.dispose();
  });
}
