/**
 * 上海海洋水族馆（陆家嘴环路 1388 号，2002）—— 双玻璃金字塔地景馆精模
 * ===========================================================================
 * 建筑特征：
 *   · 紧邻东方明珠北侧，占地 110 × 80 m、总高 25 m 的低层大跨海洋主题地景建筑
 *   · 标志性两座高低错落的蓝绿玻璃金字塔采光顶（大金字塔 25 m + 副金字塔 20.5 m）
 *   · 暖米白砂岩墙面与波浪形海洋蓝铝板飘檐交错，临街一侧（局部 +Z）设大跨弧形入口雨棚与阶梯前广场
 *   · 最低点 y = 0，正立面朝局部 +Z（接入 yawDeg = -90 后朝西面向东方明珠与黄浦江），合批至 ≤ 10 mesh
 */

import * as THREE from 'three';
import { mergeGroupByMaterial } from './merge-by-material.js';

export const OCEAN_AQUARIUM_SPEC = {
  width: 110,
  depth: 80,
  height: 25,
  built: 2002,
  colors: {
    plaza: 0xbcb8ae,
    sandstone: 0xd6cfc0,
    sandstoneDark: 0xb8b0a0,
    oceanBlue: 0x2e6f95,
    waveSilver: 0xd6dfe4,
    pyramidGlass: 0x4f93ad,
    steelRib: 0xdce4ea,
    roof: 0x6f7578,
  },
};

function placeBox(group, w, h, d, x, y, z, mat, rotY = 0, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rotY) m.rotation.y = rotY;
  if (name) m.name = name;
  group.add(m);
  return m;
}

/** 构造带钢肋框架的玻璃金字塔采光顶 */
function addGlassPyramid(group, cx, cz, baseY, baseSize, height, glassMat, ribMat) {
  const r = baseSize / Math.SQRT2;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r, height, 4), glassMat);
  cone.rotation.y = Math.PI / 4;
  cone.position.set(cx, baseY + height / 2, cz);
  cone.name = 'PyramidGlass';
  group.add(cone);

  // 四条斜向白色钢结构脊肋
  const half = baseSize / 2;
  const slopeLen = Math.hypot(half, half, height);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const start = new THREE.Vector3(cx + sx * half, baseY, cz + sz * half);
      const end = new THREE.Vector3(cx, baseY + height, cz);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const dir = end.clone().sub(start).normalize();
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, slopeLen, 6), ribMat);
      rib.position.copy(mid);
      rib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      group.add(rib);
    }
  }
  // 底座水平收口框
  placeBox(group, baseSize + 0.6, 0.6, baseSize + 0.6, cx, baseY + 0.3, cz, ribMat);
}

export function createOceanAquarium() {
  const S = OCEAN_AQUARIUM_SPEC;
  const C = S.colors;

  const mats = {
    plaza: new THREE.MeshStandardMaterial({ color: C.plaza, roughness: 0.9, metalness: 0.02, flatShading: true }),
    stone: new THREE.MeshStandardMaterial({ color: C.sandstone, roughness: 0.84, metalness: 0.02, flatShading: true }),
    stoneDark: new THREE.MeshStandardMaterial({ color: C.sandstoneDark, roughness: 0.88, metalness: 0.02, flatShading: true }),
    oceanBlue: new THREE.MeshStandardMaterial({ color: C.oceanBlue, roughness: 0.42, metalness: 0.32, flatShading: true }),
    silver: new THREE.MeshStandardMaterial({ color: C.waveSilver, roughness: 0.4, metalness: 0.42, flatShading: true }),
    glass: new THREE.MeshStandardMaterial({ color: C.pyramidGlass, roughness: 0.18, metalness: 0.62, flatShading: true }),
    roof: new THREE.MeshStandardMaterial({ color: C.roof, roughness: 0.9, metalness: 0.04, flatShading: true }),
  };

  const raw = new THREE.Group();
  raw.name = 'OceanAquarium';

  // 1. 满铺亲水台地广场基底（110 × 80 m）
  placeBox(raw, S.width, 0.6, S.depth, 0, 0.3, 0, mats.plaza, 0, 'PlazaBase');

  // 2. 主展馆地景式折体（西侧主展厅 + 东侧副展厅，交错错落）
  placeBox(raw, 96, 12.2, 56, 0, 6.4, -5, mats.stone);
  placeBox(raw, 94, 0.35, 54, 0, 12.6, -5, mats.roof, 0, 'MainRoof');
  // 前排海洋弧形展廊凸体
  placeBox(raw, 68, 9.6, 18, -6, 5.1, 24, mats.stoneDark);
  placeBox(raw, 66, 0.35, 16.5, -6, 10.0, 24, mats.roof, 0, 'FrontRoof');

  // 3. 标志性海洋波浪蓝色立面装饰带与通长玻璃展窗
  placeBox(raw, 97.2, 2.2, 57.2, 0, 11.4, -5, mats.oceanBlue);
  placeBox(raw, 69.2, 1.6, 19.2, -6, 8.8, 24, mats.oceanBlue);
  // 正立面通长斜格玻璃幕墙入口大厅
  placeBox(raw, 48, 6.2, 0.5, -6, 4.1, 33.1, mats.glass, 0, 'EntryGlass');
  for (let x = -28; x <= 16; x += 4.4) {
    placeBox(raw, 0.3, 6.4, 0.75, x, 4.1, 33.2, mats.silver);
  }

  // 4. 弧形波浪悬挑入口大雨棚 + 5 根斜撑钢柱（收束于局部 +Z 场基内）
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 28, 9.5, 20, 1, true, -0.42, 0.84),
    mats.silver,
  );
  canopy.rotation.z = Math.PI / 2;
  canopy.scale.set(0.26, 1, 0.28);
  canopy.position.set(-6, 8.8, 35.6);
  canopy.name = 'CanopyRoof';
  raw.add(canopy);
  for (const px of [-22, -14, -6, 2, 10]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 8.2, 8), mats.silver);
    col.position.set(px, 4.5, 36.8);
    raw.add(col);
  }

  // 5. 核心标志：两座高低错落的蓝绿玻璃金字塔采光顶（主金字塔顶精确 25 m，副金字塔 20.5 m）
  addGlassPyramid(raw, -16, -4, 12.5, 25.0, 12.3, mats.glass, mats.silver);
  addGlassPyramid(raw, 22, -8, 12.5, 17.5, 8.0, mats.glass, mats.silver);

  // 连接双金字塔的拱形采光天窗脊廊
  const skylight = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.2, 22, 12, 1, false, 0, Math.PI),
    mats.glass,
  );
  skylight.rotation.z = Math.PI / 2;
  skylight.rotation.y = Math.PI / 2;
  skylight.position.set(5, 12.6, -6);
  skylight.name = 'SkylightGlass';
  raw.add(skylight);

  raw.userData.spec = S;
  return mergeGroupByMaterial(raw, {
    getBucketTag(mesh, mat) {
      if (mesh.name && (mesh.name.includes('Roof') || mesh.name.includes('Plaza'))) return 'Roof';
      if (mat === mats.roof || mat === mats.plaza) return 'Roof';
      if (mat === mats.glass) return 'AquariumGlass';
      if (mat === mats.oceanBlue) return 'OceanBlue';
      return '';
    },
  });
}
