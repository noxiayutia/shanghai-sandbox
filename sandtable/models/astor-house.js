/**
 * 浦江饭店（原礼查饭店 / Astor House Hotel，黄浦路 15 号，1907）—— 纯几何合批精模
 * ===========================================================================
 * 建筑特征：
 *   · 坐落苏州河北岸、外白渡桥北桥头，新古典与维多利亚巴洛克风格（70 × 45 × 36 m）
 *   · 围合式 U 形庭院平面，底层粗石拱廊基座，二至四层通长外廊柱式与壁柱节奏
 *   · 东南转角圆弧入口塔楼 + 巴洛克绿色铜穹顶与两翼角亭，配暗红褐孟莎式斜坡屋面与老虎窗
 *   · 最低点 y = 0，正立面朝局部 +Z（面向苏州河与外白渡桥），按材质合批至 ≤ 12 mesh
 */

import * as THREE from 'three';
import { mergeGroupByMaterial } from './merge-by-material.js';

export const ASTOR_HOUSE_SPEC = {
  width: 70,
  depth: 45,
  height: 36,
  baseH: 5.4,
  bodyTop: 22.8,
  mansardTop: 27.2,
  built: 1907,
  colors: {
    plaster: 0xdcd4c3,
    plasterLight: 0xebe4d6,
    baseStone: 0xa69d8d,
    terracotta: 0x8d5240,
    mansardRoof: 0x6e4236,
    copperDome: 0x4b7464,
    glass: 0x35424a,
    balconyRail: 0xcbc2b0,
  },
};

function placeBox(group, w, h, d, x, y, z, mat, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (name) m.name = name;
  group.add(m);
  return m;
}

export function createAstorHouse() {
  const S = ASTOR_HOUSE_SPEC;
  const C = S.colors;

  const mats = {
    plaster: new THREE.MeshStandardMaterial({ color: C.plaster, roughness: 0.84, metalness: 0.02, flatShading: true }),
    trim: new THREE.MeshStandardMaterial({ color: C.plasterLight, roughness: 0.78, metalness: 0.02, flatShading: true }),
    base: new THREE.MeshStandardMaterial({ color: C.baseStone, roughness: 0.92, metalness: 0.02, flatShading: true }),
    accent: new THREE.MeshStandardMaterial({ color: C.terracotta, roughness: 0.86, metalness: 0.02, flatShading: true }),
    roof: new THREE.MeshStandardMaterial({ color: C.mansardRoof, roughness: 0.88, metalness: 0.04, flatShading: true }),
    copper: new THREE.MeshStandardMaterial({ color: C.copperDome, roughness: 0.52, metalness: 0.22, flatShading: true }),
    glass: new THREE.MeshStandardMaterial({ color: C.glass, roughness: 0.28, metalness: 0.32, flatShading: true }),
  };

  const raw = new THREE.Group();
  raw.name = 'AstorHouse';

  const hw = S.width / 2; // 35
  const hd = S.depth / 2; // 22.5

  // 1. 底层花岗岩基座与 U 形主楼体量（南主翼 + 东西两翼，北侧留内庭院）
  placeBox(raw, S.width, 0.8, S.depth, 0, 0.4, 0, mats.base, 'Plinth');
  // 南主翼（长 70，深 17）
  placeBox(raw, S.width, S.baseH, 17, 0, S.baseH / 2, hd - 8.5, mats.base);
  placeBox(raw, S.width, S.bodyTop - S.baseH, 16.6, 0, (S.baseH + S.bodyTop) / 2, hd - 8.5, mats.plaster);
  // 东西两翼（宽 16，向北延伸 28 m）
  for (const sign of [-1, 1]) {
    placeBox(raw, 16, S.baseH, S.depth - 16.5, sign * (hw - 8), S.baseH / 2, -8.25, mats.base);
    placeBox(raw, 15.6, S.bodyTop - S.baseH, S.depth - 16.8, sign * (hw - 8), (S.baseH + S.bodyTop) / 2, -8.25, mats.plaster);
  }
  // 北侧低层中庭礼堂裙房
  placeBox(raw, 38, 12.5, 22, 0, 6.25, -8.5, mats.plaster);
  placeBox(raw, 36, 0.4, 20, 0, 12.6, -8.5, mats.roof, 'CourtRoof');

  // 2. 水平古典檐口与腰线（环绕主翼与两翼）
  for (const [y, h, ext] of [
    [S.baseH, 0.55, 0.8],
    [11.4, 0.42, 0.55],
    [17.1, 0.42, 0.55],
    [S.bodyTop, 0.85, 1.3],
  ]) {
    placeBox(raw, S.width + ext, h, 17 + ext, 0, y, hd - 8.5, mats.trim);
    for (const sign of [-1, 1]) {
      placeBox(raw, 16 + ext, h, S.depth - 16.5 + ext * 0.5, sign * (hw - 8), y, -8.25, mats.trim);
    }
  }

  // 3. 南正立面：底层券廊 + 2–4 层通长柱廊窗列与赤陶砖腰带
  const bayCount = 13;
  const bayStep = (S.width - 8) / (bayCount - 1);
  for (let i = 0; i < bayCount; i += 1) {
    const x = -hw + 4 + i * bayStep;
    // 底层拱门/窗
    placeBox(raw, 2.2, 3.6, 0.25, x, 2.7, hd + 0.05, mats.glass);
    // 2–4 层柱间高窗与浅色窗台
    for (const fy of [8.4, 14.2, 19.9]) {
      placeBox(raw, 2.1, 3.3, 0.22, x, fy, hd - 0.15, mats.glass);
      placeBox(raw, 2.6, 0.24, 0.36, x, fy - 1.75, hd + 0.05, mats.trim);
    }
    // 贯通 2–4 层爱奥尼/科林斯式外廊壁柱
    if (i < bayCount - 1) {
      const px = x + bayStep / 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, S.bodyTop - S.baseH - 0.8, 8), mats.trim);
      col.position.set(px, (S.baseH + S.bodyTop) / 2, hd + 0.22);
      raw.add(col);
    }
  }
  // 标志性红褐维多利亚砖饰横带
  placeBox(raw, S.width + 0.35, 0.72, 0.28, 0, 11.95, hd + 0.08, mats.accent);
  placeBox(raw, S.width + 0.35, 0.72, 0.28, 0, 17.65, hd + 0.08, mats.accent);

  // 东西侧立面开窗与壁柱
  for (const sign of [-1, 1]) {
    const sx = sign * (hw + 0.05);
    for (let z = -hd + 4.5; z <= hd - 4.5; z += 5.4) {
      for (const fy of [3.0, 8.4, 14.2, 19.9]) {
        placeBox(raw, 0.22, 3.1, 2.1, sx, fy, z, mats.glass);
      }
      placeBox(raw, 0.35, S.bodyTop - S.baseH, 0.55, sx + sign * 0.12, (S.baseH + S.bodyTop) / 2, z + 2.7, mats.trim);
    }
  }

  // 4. 孟莎式四坡红褐屋面 + 老虎窗
  const mansardH = S.mansardTop - S.bodyTop;
  const makeMansard = (w, d, cx, cz) => {
    const g = new THREE.CylinderGeometry(0.84, 1.0, mansardH, 4);
    g.rotateY(Math.PI / 4);
    g.scale(w / Math.SQRT2, 1, d / Math.SQRT2);
    const m = new THREE.Mesh(g, mats.roof);
    m.position.set(cx, S.bodyTop + mansardH / 2 + 0.2, cz);
    m.name = 'MansardRoof';
    raw.add(m);
  };
  makeMansard(S.width - 1.2, 16.4, 0, hd - 8.5);
  for (const sign of [-1, 1]) {
    makeMansard(15.2, S.depth - 16.5, sign * (hw - 8), -8.25);
  }
  // 南向孟莎屋面老虎窗
  for (const dx of [-22, -14, -6, 6, 14, 22]) {
    placeBox(raw, 2.4, 2.6, 2.2, dx, S.bodyTop + 1.8, hd - 1.2, mats.trim);
    placeBox(raw, 1.5, 1.7, 0.2, dx, S.bodyTop + 1.8, hd - 0.05, mats.glass);
  }

  // 5. 东南转角标志性巴洛克圆弧角塔与绿铜穹顶（+X, +Z 面向外白渡桥北桥头，总高 36 m）
  const tx = hw - 5.2;
  const tz = hd - 5.2;
  const rotunda = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 6.0, S.bodyTop + 2.0, 16), mats.plaster);
  rotunda.position.set(tx, (S.bodyTop + 2.0) / 2, tz);
  raw.add(rotunda);

  // 角塔鼓座柱廊（24.8 → 29.8 m）
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.0, 4.8, 16), mats.trim);
  drum.position.set(tx, 27.2, tz);
  raw.add(drum);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.4, 7), mats.trim);
    c.position.set(tx + Math.cos(a) * 5.0, 27.2, tz + Math.sin(a) * 5.0);
    raw.add(c);
  }
  // 巴洛克绿铜穹顶 + 采光小亭 + 避雷针（精准到达 y = 36 m）
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    mats.copper,
  );
  dome.position.set(tx, 29.5, tz);
  dome.name = 'CopperDomeRoof';
  raw.add(dome);
  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.2, 8), mats.copper);
  finial.position.set(tx, 34.9, tz);
  raw.add(finial);

  // 西南角次对称巴洛克方亭顶（高度 31.2 m，形成礼查饭店双角楼经典剪影）
  const swx = -hw + 5.6;
  const swz = hd - 5.6;
  placeBox(raw, 9.6, 4.2, 9.6, swx, S.bodyTop + 2.1, swz, mats.trim);
  const swRoof = new THREE.Mesh(new THREE.ConeGeometry(6.8, 4.2, 4), mats.copper);
  swRoof.rotation.y = Math.PI / 4;
  swRoof.position.set(swx, S.bodyTop + 6.3, swz);
  swRoof.name = 'WestTurretRoof';
  raw.add(swRoof);

  raw.userData.spec = S;
  return mergeGroupByMaterial(raw, {
    getBucketTag(mesh, mat) {
      if (mesh.name && (mesh.name.includes('Roof') || mesh.name === 'Plinth')) return 'Roof';
      if (mat === mats.roof) return 'Roof';
      if (mat === mats.glass) return 'Glass';
      if (mat === mats.copper) return 'CopperDome';
      return '';
    },
  });
}
