/**
 * 浦西地标精模 · 上海当代艺术博物馆（原南市发电厂）
 * ===========================================================================
 * 位置：世博浦西滨江（x = 西岸线 - 145 m, z = 5150 m），紧邻滨江路、坐落在世博浦西滨江公园东缘。
 * 构成：
 *   1. 灰白工业厂房主楼（88 × 30 × 58 m）+ 低矮附属厂房；
 *   2. 标志性红白相间大烟囱（约 165 m），带石质基座；
 *   3. 烟囱东侧面竖向「温度计」微光带（白昼极弱、夜景暖红自发光）；
 *   4. 烟囱顶部红色航空障碍灯（白昼熄灭、日落微亮、夜景高亮）。
 *
 * 三态灯光通过 lightingPresets.js 对以下命名网格注册：
 *   PsaHallWindows / PsaChimneyThermometer / PsaChimneyTopLight
 * 几何全部程序化生成，不引用外部模型；1 世界单位 = 1 米。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt } from './bund-field.js';
import { PUXI_LANDMARKS } from '../config/bund-layout.js';

const LANDMARK_SPEC = PUXI_LANDMARKS.powerStationOfArt;

/** 地标锚点：西岸线内退 145 m，既贴近江边又避开滨江路（数值见 config/bund-layout.js） */
const ANCHOR_X = LANDMARK_SPEC.anchor[0];
const ANCHOR_Z = LANDMARK_SPEC.anchor[1];

/** 供浦西分区生成通道与排树避让的保护盒 */
export const PUXI_LANDMARK_AABB = LANDMARK_SPEC.aabb;

const CHIMNEY_X = ANCHOR_X + 40;
const CHIMNEY_Z = ANCHOR_Z + 46;
const CHIMNEY_H = 165;
const CHIMNEY_R_BOTTOM = 7.2;
const CHIMNEY_R_TOP = 4.2;
const HALL_W = 104;
const HALL_D = 54;
const HALL_H = 32;

/** 确定性随机（保证每次加载贴图一致） */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* -------------------------------------------------------------------------- */
/* 程序化贴图                                                                  */
/* -------------------------------------------------------------------------- */

/** 红白相间烟囱条带（14 道，含轻微风化噪点） */
function createChimneyBandsTexture(anisotropy = 8) {
  const w = 128;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(8801);
  const bands = 14;
  const bh = h / bands;
  for (let i = 0; i < bands; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#e7dfd0' : '#a8433a';
    ctx.fillRect(0, i * bh, w, bh + 1);
  }
  // 竖向雨痕与轻微风化，避免纯色塑料感
  for (let i = 0; i < 700; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.06)' : 'rgba(80,52,44,0.07)';
    ctx.fillRect(x, y, 1.6, 8 + rng() * 26);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** 温度计式竖向微光渐变（底部琥珀 → 顶部暖红） */
function createThermometerTexture(anisotropy = 8) {
  const w = 32;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, '#ffcf82');
  grad.addColorStop(0.45, '#ff9a4a');
  grad.addColorStop(0.8, '#ff5a34');
  grad.addColorStop(1, '#ff2a1c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // 温度计划度横线
  ctx.fillStyle = 'rgba(60,24,18,0.35)';
  for (let y = 6; y < h; y += 12) ctx.fillRect(0, y, w * 0.42, 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/* -------------------------------------------------------------------------- */
/* 几何辅助                                                                    */
/* -------------------------------------------------------------------------- */

/** 贴合锥形烟囱表面的竖向微光带（局部坐标，网格再平移到烟囱位置） */
function buildThermometerRibbonGeometry() {
  const steps = 26;
  const y0 = 16;
  const y1 = 152;
  const halfW = 1.15;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const y = y0 + (y1 - y0) * t;
    const r = CHIMNEY_R_BOTTOM + (CHIMNEY_R_TOP - CHIMNEY_R_BOTTOM) * (y / CHIMNEY_H);
    const x = r + 0.32;
    positions.push(x, y, -halfW, x, y, halfW);
    uvs.push(0, t, 1, t);
  }
  for (let i = 0; i < steps; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* -------------------------------------------------------------------------- */
/* 主入口                                                                      */
/* -------------------------------------------------------------------------- */

export function buildPuxiLandmark({ anisotropy = 8 } = {}) {
  const group = new THREE.Group();
  group.name = 'PuxiLandmark:PowerStationOfArt';
  const textures = [];

  const baseY = heightAt(ANCHOR_X, ANCHOR_Z);

  // 1. 入口广场（浅暖石材，避免建筑直接压草地）
  const plazaMat = new THREE.MeshStandardMaterial({ color: 0xd3ccbe, roughness: 0.92, metalness: 0 });
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(108, 0.5, 132), plazaMat);
  plaza.position.set(ANCHOR_X, baseY + 0.2, ANCHOR_Z);
  plaza.receiveShadow = true;
  plaza.name = 'PsaPlaza';
  group.add(plaza);

  // 2. 主厂房：灰白长条工业体量 + 深灰压顶 + 屋面采光带/通风机组
  const hallMat = new THREE.MeshStandardMaterial({ color: 0xdedcd3, roughness: 0.78, metalness: 0.04 });
  const hall = new THREE.Mesh(new THREE.BoxGeometry(HALL_W, HALL_H, HALL_D), hallMat);
  hall.position.set(ANCHOR_X, baseY + HALL_H / 2, ANCHOR_Z);
  hall.castShadow = true;
  hall.receiveShadow = true;
  hall.name = 'PsaMainHall';
  group.add(hall);

  const roofMat = new THREE.MeshStandardMaterial({ color: 0x6a6e6b, roughness: 0.9, metalness: 0.05 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(HALL_W + 4, 1.8, HALL_D + 4), roofMat);
  roof.position.set(ANCHOR_X, baseY + HALL_H + 0.9, ANCHOR_Z);
  roof.castShadow = true;
  roof.receiveShadow = true;
  roof.name = 'PsaHallRoof';
  group.add(roof);

  // 屋面采光带（工业厂房天窗），从俯视角度也一眼可读
  const skylightGeoms = [];
  const skylightMat = new THREE.MeshStandardMaterial({
    color: 0x36424a,
    roughness: 0.22,
    metalness: 0.45,
  });
  for (let i = -2; i <= 2; i += 1) {
    const g = new THREE.BoxGeometry(6.4, 0.6, HALL_D * 0.62);
    g.translate(ANCHOR_X + i * 18, baseY + HALL_H + 1.9, ANCHOR_Z);
    skylightGeoms.push(g.toNonIndexed());
  }
  const skylights = new THREE.Mesh(mergeGeometries(skylightGeoms, false), skylightMat);
  skylights.name = 'PsaRoofSkylights';
  skylights.castShadow = false;
  skylights.receiveShadow = false;
  group.add(skylights);
  for (const g of skylightGeoms) g.dispose();

  // 屋面通风机组
  const ventMat = new THREE.MeshStandardMaterial({ color: 0xbfc1bb, roughness: 0.72, metalness: 0.15 });
  const ventGeoms = [];
  for (const vx of [-34, 0, 34]) {
    const g = new THREE.BoxGeometry(8, 2.6, 8);
    g.translate(ANCHOR_X + vx, baseY + HALL_H + 2.8, ANCHOR_Z + 9);
    ventGeoms.push(g.toNonIndexed());
  }
  const vents = new THREE.Mesh(mergeGeometries(ventGeoms, false), ventMat);
  vents.name = 'PsaRoofVents';
  vents.castShadow = true;
  vents.receiveShadow = false;
  group.add(vents);
  for (const g of ventGeoms) g.dispose();

  // 低矮附属厂房（西侧偏南，形成高低错落的厂房组群，离开主体后墙 10 m 防穿模）
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xd6d4cb, roughness: 0.82, metalness: 0.03 });
  const wing = new THREE.Mesh(new THREE.BoxGeometry(62, 18, 34), wingMat);
  wing.position.set(ANCHOR_X - 26, baseY + 9, ANCHOR_Z - 54);
  wing.castShadow = true;
  wing.receiveShadow = true;
  wing.name = 'PsaAnnexWing';
  group.add(wing);

  // 3. 主厂房长边竖向高窗（合并为 1 个 Mesh，夜间透出暖白展厅灯）
  const windowGeoms = [];
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x39434a,
    roughness: 0.28,
    metalness: 0.42,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  for (let i = -3; i <= 3; i += 1) {
    for (const side of [-1, 1]) {
      const g = new THREE.BoxGeometry(3.2, HALL_H * 0.68, 0.7);
      g.translate(ANCHOR_X + i * 13.3, baseY + HALL_H * 0.46, ANCHOR_Z + side * (HALL_D / 2 + 0.3));
      windowGeoms.push(g.toNonIndexed());
    }
  }
  const windows = new THREE.Mesh(mergeGeometries(windowGeoms, false), windowMat);
  windows.name = 'PsaHallWindows';
  windows.castShadow = false;
  windows.receiveShadow = true;
  group.add(windows);
  for (const g of windowGeoms) g.dispose();

  // 4. 烟囱基座 + 红白相间烟囱
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0xb6b0a3, roughness: 0.9, metalness: 0 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(11, 12.5, 14, 20), plinthMat);
  plinth.position.set(CHIMNEY_X, baseY + 7, CHIMNEY_Z);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  plinth.name = 'PsaChimneyPlinth';
  group.add(plinth);

  const bandsTex = createChimneyBandsTexture(anisotropy);
  textures.push(bandsTex);
  const chimneyMat = new THREE.MeshStandardMaterial({
    map: bandsTex,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.06,
  });
  const chimney = new THREE.Mesh(
    new THREE.CylinderGeometry(CHIMNEY_R_TOP, CHIMNEY_R_BOTTOM, CHIMNEY_H, 28, 1, false),
    chimneyMat,
  );
  chimney.position.set(CHIMNEY_X, baseY + CHIMNEY_H / 2, CHIMNEY_Z);
  chimney.castShadow = true;
  chimney.receiveShadow = true;
  chimney.name = 'PsaChimney';
  group.add(chimney);

  // 5. 烟囱东侧「温度计」微光带（贴合锥面）
  const thermometerTex = createThermometerTexture(anisotropy);
  textures.push(thermometerTex);
  const thermometerMat = new THREE.MeshStandardMaterial({
    map: thermometerTex,
    emissive: 0xffffff,
    emissiveMap: thermometerTex,
    emissiveIntensity: 0,
    color: 0x8a4436,
    roughness: 0.62,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const thermometer = new THREE.Mesh(buildThermometerRibbonGeometry(), thermometerMat);
  thermometer.position.set(CHIMNEY_X, baseY, CHIMNEY_Z);
  thermometer.name = 'PsaChimneyThermometer';
  thermometer.castShadow = false;
  thermometer.receiveShadow = false;
  group.add(thermometer);

  // 6. 烟囱顶部红色航空障碍灯
  const topLightMat = new THREE.MeshStandardMaterial({
    color: 0x2a0b08,
    emissive: 0xff2a1c,
    emissiveIntensity: 0,
    roughness: 0.35,
    metalness: 0.1,
  });
  const topLight = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), topLightMat);
  topLight.position.set(CHIMNEY_X, baseY + CHIMNEY_H + 1.6, CHIMNEY_Z);
  topLight.name = 'PsaChimneyTopLight';
  group.add(topLight);

  // 7. 烟囱检修环（三道细环，增强尺度感与夜景轮廓）
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x6d6a62, roughness: 0.7, metalness: 0.25 });
  const ringGeoms = [];
  for (const yy of [46, 96, 142]) {
    const r = CHIMNEY_R_BOTTOM + (CHIMNEY_R_TOP - CHIMNEY_R_BOTTOM) * (yy / CHIMNEY_H) + 0.5;
    const ring = new THREE.TorusGeometry(r, 0.55, 6, 28);
    ring.rotateX(Math.PI / 2);
    ring.translate(CHIMNEY_X, baseY + yy, CHIMNEY_Z);
    ringGeoms.push(ring.toNonIndexed());
  }
  const rings = new THREE.Mesh(mergeGeometries(ringGeoms, false), ringMat);
  rings.name = 'PsaChimneyRings';
  rings.castShadow = true;
  rings.receiveShadow = false;
  group.add(rings);
  for (const g of ringGeoms) g.dispose();

  const meshes = [];
  group.traverse((obj) => {
    if (obj.isMesh) meshes.push(obj);
  });

  function dispose() {
    group.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) m.dispose();
    });
    for (const tex of textures) tex.dispose();
  }

  return {
    group,
    stats: {
      meshes: meshes.length,
      drawCalls: meshes.length,
      anchor: [Number(ANCHOR_X.toFixed(1)), Number(ANCHOR_Z.toFixed(1))],
      chimneyHeight: CHIMNEY_H,
    },
    dispose,
  };
}
