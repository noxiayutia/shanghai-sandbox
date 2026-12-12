/**
 * 乍浦路桥（1927）—— 三孔浅拱腹混凝土悬臂梁桥精模
 * ===========================================================================
 * 建筑特征：
 *   · 1927 年建于苏州河口西侧（外白渡桥上游），三孔悬臂式浅拱腹钢筋混凝土梁桥
 *   · 桥身中跨两主墩上方两侧外挑半圆形观景挑台（带弧形托梁与曲栏）
 *   · 复古花瓶柱式栏杆 + 四座桥头古典花岗岩石柱 + 复古双头路灯
 *   · 河中双墩带圆端分水尖与压顶盖梁，两端石砌桥台与引道坡平滑接地
 *
 * 尺寸约定：
 *   · 桥轴沿局部 Z（南 +Z / 北 −Z），桥宽沿局部 X
 *   · 独立调用 createZhapuBridge() 时默认墩底 min.y = 0，便于单体盒检
 *   · 沙盘接入传入 { deckY, supports, at, groundAt } 时以世界 y = 0 为基准精准落座河床
 *   · 按材质 mergeGeometries 合并至 10 个 mesh（≤ 12）
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ZHAPU_SPEC = {
  length: 96,
  width: 20,
  deckY: 3.2,
  deckThickness: 0.85,
  archSpringDrop: 2.35,
  pierZ: 17,
  abutmentZ: 45,
  balconyRadius: 3.6,
  built: 1927,
  colors: {
    concrete: 0xc2bcb0,
    stone: 0xa69f90,
    road: 0x5c5b56,
    rail: 0xd4cec2,
    approach: 0x8d887c,
    centerLine: 0xd8b24a,
    laneLine: 0xe8e4d8,
    lampPost: 0x3b4042,
    lampGlobe: 0xfff1cf,
  },
};

function normalizeGeo(raw) {
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

function boxGeo(w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function cylGeo(rTop, rBot, h, segs, x, y, z) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs, 1);
  g.translate(x, y, z);
  return g;
}

function sphereGeo(r, wSegs, hSegs, x, y, z) {
  const g = new THREE.SphereGeometry(r, wSegs, hSegs);
  g.translate(x, y, z);
  return g;
}

function mergeMesh(geoms, material, name) {
  if (!geoms.length) return null;
  const prepared = geoms.map(normalizeGeo);
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  return mesh;
}

/** 沿 Z 方向（−halfL → +halfL）生成三孔浅拱腹侧面轮廓并沿 X 挤出 */
function archedBeamGeo(length, width, deckY, crownThick, springDrop, pierZ, abutZ) {
  const halfL = length / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-halfL, deckY);
  shape.lineTo(halfL, deckY);
  shape.lineTo(halfL, deckY - crownThick - 0.5);

  const spans = [
    [abutZ, pierZ, 10],
    [pierZ, -pierZ, 16],
    [-pierZ, -abutZ, 10],
  ];

  for (const [zStart, zEnd, segs] of spans) {
    const mid = (zStart + zEnd) / 2;
    const halfSpan = Math.abs(zStart - zEnd) / 2;
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const z = zStart + (zEnd - zStart) * t;
      const u = (z - mid) / halfSpan; // −1 .. 1
      const archLift = Math.sqrt(Math.max(0, 1 - u * u)) * springDrop;
      const y = deckY - crownThick - springDrop + archLift;
      shape.lineTo(z, y);
    }
  }

  shape.lineTo(-halfL, deckY - crownThick - 0.5);
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 8 });
  // ExtrudeGeometry 位于 XY 平面并沿 +Z 挤出；将 X→Z、Z→X 映射到桥轴沿 Z、桥宽沿 X
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

/** 半圆形外挑观景台（水平半圆扇板） */
function semiDiscGeo(radius, height, side, xEdge, yCenter, zCenter) {
  const shape = new THREE.Shape();
  const segs = 12;
  shape.moveTo(0, -radius);
  for (let i = 0; i <= segs; i += 1) {
    const a = -Math.PI / 2 + (Math.PI * i) / segs;
    shape.lineTo(Math.cos(a) * radius * side, Math.sin(a) * radius);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  g.rotateX(Math.PI / 2);
  g.translate(xEdge, yCenter + height / 2, zCenter);
  return g;
}

function rampGeo(width, deckTop, roadY, length, zEnd, dir) {
  const rise = Math.max(0.15, deckTop - roadY);
  const angle = Math.asin(Math.min(0.55, rise / length)) * dir;
  const g = new THREE.BoxGeometry(width, 0.32, length);
  g.rotateX(angle);
  const y0 = (deckTop + roadY) / 2 - 0.16 * Math.cos(angle);
  g.translate(0, y0, zEnd + (dir * length) / 2);
  return g;
}

/**
 * @param {object} [options]
 * @param {number} [options.deckY]     桥面标高；独立模式默认 8.2（使墩底落在 y = 0）
 * @param {Array}  [options.supports]  来自 bund-plan.js 的支撑点数组（含 pad）
 * @param {Array}  [options.at]        桥中心世界坐标 [x, z]
 * @param {function} [options.groundAt] (localZ) => 地面标高
 */
export function createZhapuBridge(options = {}) {
  const spec = ZHAPU_SPEC;
  const standalone = options.supports == null;
  const deckY = options.deckY ?? (standalone ? 8.2 : spec.deckY);
  const c = spec.colors;

  const halfL = spec.length / 2;
  const halfW = spec.width / 2;
  const pierZ = spec.pierZ;
  const abutZ = spec.abutmentZ;

  const group = new THREE.Group();
  group.name = 'ZhapuBridge';

  const concreteGeoms = [];
  const stoneGeoms = [];
  const roadGeoms = [];
  const railGeoms = [];
  const approachGeoms = [];
  const yellowGeoms = [];
  const whiteGeoms = [];
  const lampPostGeoms = [];
  const lampGlobeGeoms = [];

  /* ---- 1. 三孔浅拱腹主梁 + 外侧装饰挑檐 ---- */
  concreteGeoms.push(
    archedBeamGeo(spec.length, spec.width - 0.6, deckY, spec.deckThickness, spec.archSpringDrop, pierZ, abutZ),
  );
  for (const side of [-1, 1]) {
    // 两侧挑檐边梁
    concreteGeoms.push(boxGeo(0.95, 0.65, spec.length + 0.4, side * (halfW - 0.35), deckY - 0.25, 0));
    // 人行道抬高铺装
    concreteGeoms.push(boxGeo(2.9, 0.2, spec.length - 0.6, side * (halfW - 1.65), deckY + 0.1, 0));
    // 路缘石
    stoneGeoms.push(boxGeo(0.32, 0.24, spec.length - 0.6, side * (halfW - 3.15), deckY + 0.12, 0));
  }

  /* ---- 2. 两侧半圆形观景挑台（位于两座中墩 z = ±pierZ 上方） ---- */
  const balR = spec.balconyRadius;
  for (const zPier of [-pierZ, pierZ]) {
    for (const side of [-1, 1]) {
      const xEdge = side * (halfW - 0.2);
      // 挑台底板 + 阶梯托座
      concreteGeoms.push(semiDiscGeo(balR, 0.55, side, xEdge, deckY - 0.08, zPier));
      concreteGeoms.push(semiDiscGeo(balR * 0.78, 0.65, side, xEdge, deckY - 0.68, zPier));
      stoneGeoms.push(semiDiscGeo(balR + 0.16, 0.18, side, xEdge, deckY + 0.12, zPier));

      // 挑台弧形栏杆（9 根花瓶立柱 + 弧段扶手）
      const segs = 8;
      for (let i = 0; i <= segs; i += 1) {
        const a = -Math.PI / 2 + (Math.PI * i) / segs;
        const px = xEdge + Math.cos(a) * (balR - 0.25) * side;
        const pz = zPier + Math.sin(a) * (balR - 0.25);
        railGeoms.push(cylGeo(0.11, 0.15, 0.96, 6, px, deckY + 0.68, pz));
        if (i < segs) {
          const a2 = -Math.PI / 2 + (Math.PI * (i + 1)) / segs;
          const px2 = xEdge + Math.cos(a2) * (balR - 0.25) * side;
          const pz2 = zPier + Math.sin(a2) * (balR - 0.25);
          const dx = px2 - px;
          const dz = pz2 - pz;
          const segLen = Math.hypot(dx, dz);
          const rotY = Math.atan2(dx, dz);
          railGeoms.push(boxGeo(0.26, 0.16, segLen + 0.06, (px + px2) / 2, deckY + 1.18, (pz + pz2) / 2, rotY));
          railGeoms.push(boxGeo(0.22, 0.14, segLen + 0.06, (px + px2) / 2, deckY + 0.26, (pz + pz2) / 2, rotY));
        }
      }

      // 挑台端头复古双头路灯
      const lx = xEdge + side * (balR - 0.55);
      lampPostGeoms.push(cylGeo(0.1, 0.16, 3.6, 8, lx, deckY + 2.0, zPier));
      lampPostGeoms.push(boxGeo(0.12, 0.1, 1.3, lx, deckY + 3.55, zPier));
      lampGlobeGeoms.push(sphereGeo(0.24, 8, 6, lx, deckY + 3.78, zPier - 0.62));
      lampGlobeGeoms.push(sphereGeo(0.24, 8, 6, lx, deckY + 3.78, zPier + 0.62));
    }
  }

  /* ---- 3. 车行道与交通标线 ---- */
  const roadWidth = spec.width - 6.4;
  roadGeoms.push(boxGeo(roadWidth, 0.12, spec.length - 0.6, 0, deckY + 0.06, 0));
  for (const x of [-0.18, 0.18]) {
    yellowGeoms.push(boxGeo(0.14, 0.02, spec.length - 2.0, x, deckY + 0.13, 0));
  }
  for (let z = -halfL + 3; z <= halfL - 3; z += 6) {
    for (const x of [-3.3, 3.3]) {
      whiteGeoms.push(boxGeo(0.12, 0.02, 3.0, x, deckY + 0.13, z));
    }
  }

  /* ---- 4. 复古花瓶柱式栏杆 + 四座桥头古典石柱与双头路灯 ---- */
  for (const side of [-1, 1]) {
    const x = side * (halfW - 0.36);
    // 分段连续扶手（在观景挑台开口处断开，顺接挑台）
    const railSegments = [
      [-halfL + 1.8, -pierZ - balR + 0.2],
      [-pierZ + balR - 0.2, pierZ - balR + 0.2],
      [pierZ + balR - 0.2, halfL - 1.8],
    ];
    for (const [z0, z1] of railSegments) {
      const len = z1 - z0;
      const zm = (z0 + z1) / 2;
      railGeoms.push(boxGeo(0.28, 0.16, len, x, deckY + 1.18, zm));
      railGeoms.push(boxGeo(0.24, 0.14, len, x, deckY + 0.26, zm));
      const count = Math.max(2, Math.round(len / 1.55));
      for (let i = 0; i <= count; i += 1) {
        const pz = z0 + (len * i) / count;
        if (i % 5 === 0) {
          stoneGeoms.push(boxGeo(0.46, 1.12, 0.46, x, deckY + 0.72, pz));
        } else {
          railGeoms.push(cylGeo(0.09, 0.14, 0.84, 6, x, deckY + 0.72, pz));
        }
      }
    }

    // 桥头古典花岗岩石柱 + 复古双头路灯
    for (const dir of [-1, 1]) {
      const zp = dir * (halfL - 0.9);
      stoneGeoms.push(boxGeo(1.7, 0.45, 1.7, x, deckY + 0.225, zp));
      stoneGeoms.push(boxGeo(1.3, 1.9, 1.3, x, deckY + 1.4, zp));
      stoneGeoms.push(boxGeo(1.55, 0.26, 1.55, x, deckY + 2.48, zp));

      const baseTop = deckY + 2.61;
      lampPostGeoms.push(cylGeo(0.11, 0.17, 2.5, 8, x, baseTop + 1.25, zp));
      lampPostGeoms.push(boxGeo(1.3, 0.1, 0.1, x, baseTop + 2.3, zp));
      lampGlobeGeoms.push(sphereGeo(0.25, 8, 6, x - 0.62, baseTop + 2.55, zp));
      lampGlobeGeoms.push(sphereGeo(0.25, 8, 6, x + 0.62, baseTop + 2.55, zp));
    }
  }

  /* ---- 5. 桥墩（圆端分水尖 + 压顶盖梁）与桥台 ---- */
  const archSpringY = deckY - spec.deckThickness - spec.archSpringDrop;

  if (standalone) {
    // 独立模式：底面齐平 y = 0
    for (const zAbut of [-abutZ, abutZ]) {
      stoneGeoms.push(boxGeo(spec.width + 2, 1.0, 9.0, 0, 0.5, zAbut));
      concreteGeoms.push(boxGeo(spec.width, deckY - 1.0, 7.6, 0, 1.0 + (deckY - 1.0) / 2, zAbut));
    }
    for (const zPier of [-pierZ, pierZ]) {
      const pierH = Math.max(1.5, archSpringY - 0.9);
      stoneGeoms.push(boxGeo(spec.width + 4.4, 0.9, 6.2, 0, 0.45, zPier));
      concreteGeoms.push(boxGeo(spec.width + 1.0, pierH, 4.0, 0, 0.9 + pierH / 2, zPier));
      for (const side of [-1, 1]) {
        concreteGeoms.push(cylGeo(2.0, 2.15, pierH, 10, side * (halfW + 0.5), 0.9 + pierH / 2, zPier));
      }
      stoneGeoms.push(boxGeo(spec.width + 4.6, 0.65, 4.9, 0, archSpringY + 0.15, zPier));
    }
  } else {
    const [bx, bz] = options.at || [0, 0];
    const groundAt = options.groundAt || (() => 0.4);

    // 引道坡衔接南北两岸道路
    const southG = groundAt(halfL + 10);
    const northG = groundAt(-halfL - 10);
    approachGeoms.push(
      rampGeo(spec.width, deckY, Math.max(0.3, southG + 0.08), 14, halfL, 1),
      rampGeo(spec.width, deckY, Math.max(0.3, northG + 0.08), 14, -halfL, -1),
    );

    for (const support of options.supports) {
      const x = support.at[0] - bx;
      const z = support.at[1] - bz;
      const pad = support.pad;
      stoneGeoms.push(boxGeo(pad.size.w, pad.thickness, pad.size.d, x, pad.top - pad.thickness / 2, z));

      if (support.kind === 'abutment') {
        const h = Math.max(0.35, deckY - 0.1 - pad.top);
        concreteGeoms.push(boxGeo(support.footprint.w, h, support.footprint.d, x, pad.top + h / 2, z));
        continue;
      }

      // 河中圆端分水尖桥墩
      const footingH = 0.85;
      const shaftBottom = pad.top + footingH;
      const shaftTop = archSpringY + 0.25;
      const shaftH = Math.max(1.0, shaftTop - shaftBottom);
      const shaftMid = shaftBottom + shaftH / 2;

      stoneGeoms.push(boxGeo(support.footprint.w, footingH, support.footprint.d, x, pad.top + footingH / 2, z));
      concreteGeoms.push(boxGeo(spec.width + 0.8, shaftH, 4.2, x, shaftMid, z));
      for (const side of [-1, 1]) {
        concreteGeoms.push(cylGeo(2.1, 2.25, shaftH, 10, x + side * (halfW + 0.4), shaftMid, z));
      }
      stoneGeoms.push(boxGeo(spec.width + 4.4, 0.65, 5.0, x, shaftTop - 0.1, z));
    }
  }

  /* ---- 合并材质网格（9~10 mesh ≤ 12） ---- */
  const meshes = [
    mergeMesh(concreteGeoms, new THREE.MeshStandardMaterial({ color: c.concrete, roughness: 0.88, metalness: 0.02, flatShading: true }), 'ZhapuConcrete'),
    mergeMesh(stoneGeoms, new THREE.MeshStandardMaterial({ color: c.stone, roughness: 0.92, metalness: 0, flatShading: true }), 'ZhapuStone'),
    mergeMesh(roadGeoms, new THREE.MeshStandardMaterial({ color: c.road, roughness: 0.92, metalness: 0.02 }), 'ZhapuRoad'),
    mergeMesh(railGeoms, new THREE.MeshStandardMaterial({ color: c.rail, roughness: 0.82, metalness: 0.02 }), 'ZhapuRail'),
    mergeMesh(approachGeoms, new THREE.MeshStandardMaterial({ color: c.approach, roughness: 0.9, metalness: 0.02 }), 'ZhapuApproach'),
    mergeMesh(yellowGeoms, new THREE.MeshStandardMaterial({ color: c.centerLine, roughness: 0.7 }), 'ZhapuCenterLine'),
    mergeMesh(whiteGeoms, new THREE.MeshStandardMaterial({ color: c.laneLine, roughness: 0.7 }), 'ZhapuLaneLines'),
    mergeMesh(lampPostGeoms, new THREE.MeshStandardMaterial({ color: c.lampPost, roughness: 0.55, metalness: 0.22 }), 'ZhapuLampPosts'),
    mergeMesh(
      lampGlobeGeoms,
      new THREE.MeshStandardMaterial({ color: c.lampGlobe, emissive: 0xffe4a8, emissiveIntensity: 0.45, roughness: 0.35 }),
      'ZhapuLampGlobes',
    ),
  ];

  for (const m of meshes) if (m) group.add(m);
  return group;
}
