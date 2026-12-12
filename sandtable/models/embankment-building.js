/**
 * 河滨大楼（远东第一公寓 / Embankment Building，北苏州路 400 号，1935）—— 标志性 S 形折板精模
 * ===========================================================================
 * 建筑特征：
 *   · 坐落苏州河北岸乍浦路桥与四川路桥之间，总占地 90 × 40 m、8 层 Art Deco 现代派公寓（32 m）
 *   · 标志性 S 形双折翼平面（南翼临苏州河、斜向连接中段、北翼东伸错落），彻底告别直方 box 占位
 *   · 暖米褐抹灰/面砖主墙 + 连续水平挑出白色混凝土阳台飘带 + 深灰钢框横带窗 + 竖向楼梯间玻璃棱柱
 *   · 顶部 Art Deco 阶梯女儿墙与中央抬升电梯机房/水箱塔冠（精准到达 32 m）
 *   · 最低点 y = 0，正立面朝局部 +Z（面向苏州河），严格收束在 90 × 40 m 场基内，合批至 ≤ 10 mesh
 */

import * as THREE from 'three';
import { mergeGroupByMaterial } from './merge-by-material.js';

export const EMBANKMENT_SPEC = {
  width: 90,
  depth: 40,
  height: 32,
  floors: 8,
  bodyTop: 28.4,
  built: 1935,
  colors: {
    base: 0x8f8476,
    wall: 0xcab89d,
    slabBand: 0xe2dac8,
    parapet: 0xb7a48a,
    glass: 0x333f48,
    roof: 0x676259,
    trimDark: 0x6d5b4c,
  },
};

/**
 * 构建 S 形折板平面的水平截面 Shape（在 XY 平面定义，sx = x, sy = -z，
 * 绕 X 轴旋转 -90° 后挤压沿 +Y，严格落在 x ∈ [-45, +45], z ∈ [-20, +20] 内）。
 */
function buildSShape(expand = 0) {
  // S 形中轴控制折线（从西端南翼 → 中段北折 → 东端南折），厚 12.2 m（外扩 expand）
  const spine = [
    [-39, 12.5],
    [-16, 12.5],
    [-4, 0.0],
    [10, -12.0],
    [39, -12.0],
  ];
  const halfT = 6.2 + expand;
  const left = [];
  const right = [];

  for (let i = 0; i < spine.length; i += 1) {
    const p = spine[i];
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(spine.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // 左法线 (-dz, dx)
    const nx = -dz;
    const nz = dx;
    // 折角处做适度斜接补偿
    let miter = 1.0;
    if (i > 0 && i < spine.length - 1) {
      let ax = p[0] - prev[0];
      let az = p[1] - prev[1];
      const al = Math.hypot(ax, az) || 1;
      ax /= al;
      az /= al;
      const dot = Math.max(0.55, nx * -az + nz * ax);
      miter = Math.min(1.28, 1 / dot);
    }
    left.push([p[0] + nx * halfT * miter, p[1] + nz * halfT * miter]);
    right.push([p[0] - nx * halfT * miter, p[1] - nz * halfT * miter]);
  }

  // 在东侧临河端再加一截向南回收的短回折翼，形成更饱满的「S」字双弯轮廓（x ∈ [26, 44], z ∈ [-14, +14]）
  // 简化为清晰的 S 折带主干 + 西北端短翼与东南端短翼
  const poly = [...left, ...right.reverse()];
  const shape = new THREE.Shape();
  poly.forEach(([x, z], idx) => {
    const cx = Math.max(-44.4, Math.min(44.4, x));
    const cz = Math.max(-19.4, Math.min(19.4, z));
    if (idx === 0) shape.moveTo(cx, -cz);
    else shape.lineTo(cx, -cz);
  });
  shape.closePath();
  return shape;
}

function extrudeS(y0, height, expand, mat, name) {
  const geo = new THREE.ExtrudeGeometry(buildSShape(expand), {
    depth: height,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 4,
  });
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y0;
  if (name) mesh.name = name;
  return mesh;
}

function placeBox(group, w, h, d, x, y, z, mat, rotY = 0, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rotY) m.rotation.y = rotY;
  if (name) m.name = name;
  group.add(m);
  return m;
}

export function createEmbankmentBuilding() {
  const S = EMBANKMENT_SPEC;
  const C = S.colors;

  const mats = {
    base: new THREE.MeshStandardMaterial({ color: C.base, roughness: 0.9, metalness: 0.02, flatShading: true }),
    wall: new THREE.MeshStandardMaterial({ color: C.wall, roughness: 0.84, metalness: 0.02, flatShading: true }),
    band: new THREE.MeshStandardMaterial({ color: C.slabBand, roughness: 0.78, metalness: 0.02, flatShading: true }),
    parapet: new THREE.MeshStandardMaterial({ color: C.parapet, roughness: 0.86, metalness: 0.02, flatShading: true }),
    glass: new THREE.MeshStandardMaterial({ color: C.glass, roughness: 0.24, metalness: 0.36, flatShading: true }),
    roof: new THREE.MeshStandardMaterial({ color: C.roof, roughness: 0.92, metalness: 0.02, flatShading: true }),
    dark: new THREE.MeshStandardMaterial({ color: C.trimDark, roughness: 0.86, metalness: 0.04, flatShading: true }),
  };

  const raw = new THREE.Group();
  raw.name = 'EmbankmentBuilding';

  // 1. 底层石材基座（S 形主体 + 东/西端翼勾角，呈现标准 S 形折板轮廓）
  raw.add(extrudeS(0, 4.2, 0.35, mats.base, 'BaseS'));
  // 东端南伸折翼（形成 S 右弯，x ∈ [30.5, 43.2], z ∈ [-12, +16]）
  placeBox(raw, 12.6, 4.2, 26.0, 36.8, 2.1, 2.5, mats.base);
  // 西端北伸折翼（形成 S 左弯，x ∈ [-43.2, -30.5], z ∈ [-16, +12]）
  placeBox(raw, 12.6, 4.2, 26.0, -36.8, 2.1, -2.5, mats.base);

  // 2. 2–8 层 S 形折板主体 + 连续水平挑出阳台飘带与通长深色带窗（Art Deco 水平流线感）
  const bodyStart = 4.2;
  const floorH = (S.bodyTop - bodyStart) / (S.floors - 1); // ~3.46 m

  for (let f = 0; f < S.floors - 1; f += 1) {
    const y0 = bodyStart + f * floorH;
    // 窗台实体墙带
    raw.add(extrudeS(y0, floorH * 0.44, 0, mats.wall));
    placeBox(raw, 12.2, floorH * 0.44, 25.4, 36.8, y0 + floorH * 0.22, 2.5, mats.wall);
    placeBox(raw, 12.2, floorH * 0.44, 25.4, -36.8, y0 + floorH * 0.22, -2.5, mats.wall);

    // 凹进水平通长带窗（玻璃层略内收，形成真实阴影凹槽）
    raw.add(extrudeS(y0 + floorH * 0.44, floorH * 0.44, -0.32, mats.glass));
    placeBox(raw, 11.6, floorH * 0.44, 24.8, 36.8, y0 + floorH * 0.66, 2.5, mats.glass);
    placeBox(raw, 11.6, floorH * 0.44, 24.8, -36.8, y0 + floorH * 0.66, -2.5, mats.glass);

    // 挑出白色混凝土水平遮阳/阳台楼板线脚
    raw.add(extrudeS(y0 + floorH * 0.88, floorH * 0.14, 0.36, mats.band));
    placeBox(raw, 12.9, floorH * 0.14, 26.1, 36.8, y0 + floorH * 0.95, 2.5, mats.band);
    placeBox(raw, 12.9, floorH * 0.14, 26.1, -36.8, y0 + floorH * 0.95, -2.5, mats.band);
  }

  // 3. 标志性竖向转角窗间壁柱与楼梯间通高竖窗（打断长水平线条，增强 Art Deco 立体韵律）
  const verticalCores = [
    [-36.8, 12.8],
    [-16.2, 12.5],
    [-3.5, 0.0],
    [10.2, -12.0],
    [36.8, -12.2],
    [36.8, 14.5],
    [-36.8, -14.5],
  ];
  for (const [vx, vz] of verticalCores) {
    placeBox(raw, 3.4, S.bodyTop - 1.0, 3.4, vx, (S.bodyTop + 1.0) / 2, vz, mats.parapet);
    placeBox(raw, 1.4, S.bodyTop - 4.2, 3.65, vx, (S.bodyTop + 4.2) / 2, vz, mats.glass);
  }

  // 4. 顶部 Art Deco 阶梯女儿墙 + 屋面盖板 + 中央阶梯机房塔冠（精准 32 m）
  raw.add(extrudeS(S.bodyTop, 1.25, 0.15, mats.parapet));
  placeBox(raw, 12.5, 1.25, 25.7, 36.8, S.bodyTop + 0.625, 2.5, mats.parapet);
  placeBox(raw, 12.5, 1.25, 25.7, -36.8, S.bodyTop + 0.625, -2.5, mats.parapet);

  raw.add(extrudeS(S.bodyTop + 0.65, 0.3, -0.5, mats.roof, 'MainRoof'));
  placeBox(raw, 11.2, 0.3, 24.4, 36.8, S.bodyTop + 0.8, 2.5, mats.roof, 0, 'EastRoof');
  placeBox(raw, 11.2, 0.3, 24.4, -36.8, S.bodyTop + 0.8, -2.5, mats.roof, 0, 'WestRoof');

  // 中央转折点 Art Deco 阶梯塔冠（28.4 → 32.0 m）
  placeBox(raw, 14.0, 2.2, 10.6, -3.5, S.bodyTop + 1.1, 0, mats.wall, Math.PI / 5);
  placeBox(raw, 9.6, 1.4, 7.6, -3.5, S.bodyTop + 2.9, 0, mats.band, Math.PI / 5);
  placeBox(raw, 8.8, 0.25, 6.8, -3.5, S.height - 0.125, 0, mats.dark, Math.PI / 5, 'CrownRoof');

  raw.userData.spec = S;
  return mergeGroupByMaterial(raw, {
    getBucketTag(mesh, mat) {
      if (mesh.name && mesh.name.includes('Roof')) return 'Roof';
      if (mat === mats.roof) return 'Roof';
      if (mat === mats.glass) return 'Glass';
      return '';
    },
  });
}
