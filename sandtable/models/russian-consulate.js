/**
 * 俄罗斯驻沪总领事馆（黄浦路 20 号，1917）—— 纯几何合批精模
 * ===========================================================================
 * 建筑特征（对照 06_外白渡桥/01_overview.jpg 左侧实拍）：
 *   · 坐落苏州河北岸、外白渡桥东侧河口转角（30 × 28 × 24 m）
 *   · 德国文艺复兴折衷主义米白抹灰立面，底层粗石拱券与二三层经典外廊阳台
 *   · 鲜明的赤红/陶瓦色陡坡孟莎式四坡屋面配白色老虎窗
 *   · 西南转角标志性四方收分绿铜/红瓦尖顶角楼（总高 24 m）俯瞰两河交汇口
 *   · 最低点 y = 0，正立面朝局部 +Z（面向苏州河口），按材质合批至 ≤ 10 mesh
 */

import * as THREE from 'three';
import { mergeGroupByMaterial } from './merge-by-material.js';

export const RUSSIAN_CONSULATE_SPEC = {
  width: 30,
  depth: 28,
  height: 24,
  bodyTop: 14.6,
  roofTop: 19.2,
  built: 1917,
  colors: {
    wall: 0xe6e0d2,
    trim: 0xf4efe4,
    base: 0xb6ae9f,
    tileRoof: 0x9b4d39,
    copperSpire: 0x4c7666,
    glass: 0x35434c,
  },
};

function placeBox(group, w, h, d, x, y, z, mat, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (name) m.name = name;
  group.add(m);
  return m;
}

export function createRussianConsulate() {
  const S = RUSSIAN_CONSULATE_SPEC;
  const C = S.colors;

  const mats = {
    wall: new THREE.MeshStandardMaterial({ color: C.wall, roughness: 0.82, metalness: 0.02, flatShading: true }),
    trim: new THREE.MeshStandardMaterial({ color: C.trim, roughness: 0.76, metalness: 0.02, flatShading: true }),
    base: new THREE.MeshStandardMaterial({ color: C.base, roughness: 0.9, metalness: 0.02, flatShading: true }),
    roof: new THREE.MeshStandardMaterial({ color: C.tileRoof, roughness: 0.84, metalness: 0.04, flatShading: true }),
    spire: new THREE.MeshStandardMaterial({ color: C.copperSpire, roughness: 0.5, metalness: 0.22, flatShading: true }),
    glass: new THREE.MeshStandardMaterial({ color: C.glass, roughness: 0.26, metalness: 0.34, flatShading: true }),
  };

  const raw = new THREE.Group();
  raw.name = 'RussianConsulate';

  const hw = S.width / 2; // 15
  const hd = S.depth / 2; // 14

  // 1. 基座与三层古典主体（主体 27 × 24 m，南向设凸出河景柱廊门厅）
  placeBox(raw, S.width, 0.9, S.depth, 0, 0.45, 0, mats.base, 'Plinth');
  placeBox(raw, 27.6, 4.4, 24.4, 0, 2.9, -0.8, mats.base);
  placeBox(raw, 27.2, S.bodyTop - 5.1, 24.0, 0, (5.1 + S.bodyTop) / 2, -0.8, mats.wall);

  // 水平腰线与顶部挑檐
  placeBox(raw, 28.4, 0.45, 25.2, 0, 5.1, -0.8, mats.trim);
  placeBox(raw, 28.2, 0.38, 25.0, 0, 9.8, -0.8, mats.trim);
  placeBox(raw, 29.0, 0.72, 25.8, 0, S.bodyTop, -0.8, mats.trim);

  // 2. 南向河景凸出外廊阳台（底层 4 柱门廊 + 二层白石宝瓶栏杆阳台）
  placeBox(raw, 13.6, 0.65, 3.6, 0, 5.1, hd - 1.8, mats.trim);
  placeBox(raw, 13.8, 1.05, 0.38, 0, 5.95, hd - 0.15, mats.trim);
  for (const cx of [-5.8, -2.0, 2.0, 5.8]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 4.2, 8), mats.trim);
    col.position.set(cx, 2.95, hd - 0.35);
    raw.add(col);
    // 二层外廊柱
    const col2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.4, 8), mats.trim);
    col2.position.set(cx, 7.6, hd - 0.35);
    raw.add(col2);
  }
  placeBox(raw, 13.8, 0.6, 3.8, 0, 9.9, hd - 1.8, mats.trim);

  // 3. 四面古典窗列（含三角/弧形窗楣）
  for (const bx of [-9.5, -4.8, 0, 4.8, 9.5]) {
    for (const fy of [2.9, 7.5, 12.2]) {
      placeBox(raw, 2.1, 2.8, 0.24, bx, fy, 11.25, mats.glass);
      placeBox(raw, 2.5, 0.24, 0.35, bx, fy + 1.55, 11.3, mats.trim);
      placeBox(raw, 2.1, 2.8, 0.24, bx, fy, -12.85, mats.glass);
    }
  }
  for (const sign of [-1, 1]) {
    for (const bz of [-8.8, -3.4, 2.0, 7.4]) {
      for (const fy of [2.9, 7.5, 12.2]) {
        placeBox(raw, 0.24, 2.8, 2.1, sign * 13.65, fy, bz, mats.glass);
        placeBox(raw, 0.35, 0.24, 2.5, sign * 13.7, fy + 1.55, bz, mats.trim);
      }
    }
  }

  // 4. 陡坡赤陶瓦孟莎式四坡屋顶 + 老虎窗
  const roofH = S.roofTop - S.bodyTop;
  const roofGeo = new THREE.CylinderGeometry(0.76, 1.0, roofH, 4);
  roofGeo.rotateY(Math.PI / 4);
  roofGeo.scale(28.2 / Math.SQRT2, 1, 25.0 / Math.SQRT2);
  const roofMesh = new THREE.Mesh(roofGeo, mats.roof);
  roofMesh.position.set(0, S.bodyTop + roofH / 2 + 0.2, -0.8);
  roofMesh.name = 'MansardRoof';
  raw.add(roofMesh);

  for (const dx of [-6.5, 0, 6.5]) {
    placeBox(raw, 2.2, 2.3, 2.2, dx, S.bodyTop + 1.9, 10.6, mats.trim);
    placeBox(raw, 1.35, 1.5, 0.2, dx, S.bodyTop + 1.9, 11.72, mats.glass);
  }

  // 5. 西南角标志性转角钟塔与绿铜尖顶（精准到达 y = 24 m）
  const tx = -hw + 4.4;
  const tz = hd - 4.8;
  placeBox(raw, 6.6, S.bodyTop + 3.2, 6.6, tx, (S.bodyTop + 3.2) / 2, tz, mats.wall);
  placeBox(raw, 7.3, 0.52, 7.3, tx, S.bodyTop + 3.2, tz, mats.trim);
  // 塔身拱窗
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2;
    placeBox(raw, i % 2 === 0 ? 1.8 : 0.2, 2.4, i % 2 === 0 ? 0.2 : 1.8, tx + Math.sin(a) * 3.35, S.bodyTop + 1.6, tz + Math.cos(a) * 3.35, mats.glass);
  }
  const spireBase = new THREE.Mesh(new THREE.ConeGeometry(4.4, 3.6, 8), mats.roof);
  spireBase.position.set(tx, S.bodyTop + 3.2 + 1.8, tz);
  spireBase.name = 'TowerRoof';
  raw.add(spireBase);
  const spireTip = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.6, 8), mats.spire);
  spireTip.position.set(tx, S.bodyTop + 3.2 + 3.6 + 1.3, tz);
  raw.add(spireTip);

  raw.userData.spec = S;
  return mergeGroupByMaterial(raw, {
    getBucketTag(mesh, mat) {
      if (mesh.name && (mesh.name.includes('Roof') || mesh.name === 'Plinth')) return 'Roof';
      if (mat === mats.roof) return 'Roof';
      if (mat === mats.glass) return 'Glass';
      return '';
    },
  });
}
