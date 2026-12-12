/**
 * 四川路桥（1922）—— 三孔双肋拱梁混凝土桥精模
 * ===========================================================================
 * 建筑特征：
 *   · 1922 年建于上海邮政总局正南侧，三孔肋拱式钢筋混凝土桥
 *   · 桥腹可见多道平行混凝土拱肋 + 拱上立柱支撑桥面板
 *   · 装饰方柱式石质护栏 + 桥头四座厚重古典方柱灯台与复古灯具
 *   · 双柱带横系梁桥墩，河床圆端承台扎实落地
 *
 * 尺寸约定：
 *   · 桥轴沿局部 Z（南 +Z / 北 −Z），桥宽沿局部 X
 *   · 独立调用 createSichuanBridge() 时默认墩底 min.y = 0
 *   · 沙盘接入传入 { deckY, supports, at, groundAt } 时以世界 y = 0 为基准精准落座河床
 *   · 按材质 mergeGeometries 合并至 10 个 mesh（≤ 12）
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SICHUAN_SPEC = {
  length: 100,
  width: 22,
  deckY: 3.6,
  deckThickness: 0.85,
  archRise: 2.65,
  pierZ: 18,
  abutmentZ: 47,
  built: 1922,
  colors: {
    concrete: 0xc5bfb2,
    stone: 0xaba496,
    road: 0x5c5b56,
    rail: 0xd6d1c5,
    approach: 0x8e897d,
    centerLine: 0xd8b24a,
    laneLine: 0xe8e4d8,
    lampPost: 0x3b4244,
    lampGlobe: 0xfff0cc,
  },
};

function normalizeGeo(raw) {
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

function boxGeo(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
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

/** 单跨抛物线混凝土拱肋（ExtrudeGeometry） */
function archRibGeo(z0, z1, springY, rise, ribThickness, ribWidth, xPos) {
  const segs = 14;
  const mid = (z0 + z1) / 2;
  const halfSpan = Math.abs(z1 - z0) / 2;
  const shape = new THREE.Shape();

  // 拱肋上缘
  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const z = z0 + (z1 - z0) * t;
    const u = (z - mid) / halfSpan;
    const y = springY + (1 - u * u) * rise + ribThickness;
    if (i === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  }
  // 拱肋下缘
  for (let i = segs; i >= 0; i -= 1) {
    const t = i / segs;
    const z = z0 + (z1 - z0) * t;
    const u = (z - mid) / halfSpan;
    const y = springY + (1 - u * u) * rise;
    shape.lineTo(z, y);
  }
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, { depth: ribWidth, bevelEnabled: false });
  g.translate(0, 0, -ribWidth / 2);
  g.rotateY(-Math.PI / 2);
  g.translate(xPos, 0, 0);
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

export function createSichuanBridge(options = {}) {
  const spec = SICHUAN_SPEC;
  const standalone = options.supports == null;
  const deckY = options.deckY ?? (standalone ? 8.6 : spec.deckY);
  const c = spec.colors;

  const halfL = spec.length / 2;
  const halfW = spec.width / 2;
  const pierZ = spec.pierZ;
  const abutZ = spec.abutmentZ;
  const deckBottom = deckY - spec.deckThickness;
  const springY = deckBottom - spec.archRise - 0.55;

  const group = new THREE.Group();
  group.name = 'SichuanBridge';

  const concreteGeoms = [];
  const stoneGeoms = [];
  const roadGeoms = [];
  const railGeoms = [];
  const approachGeoms = [];
  const yellowGeoms = [];
  const whiteGeoms = [];
  const lampPostGeoms = [];
  const lampGlobeGeoms = [];

  /* ---- 1. 桥面主梁板 + 边纵梁 + 人行道 ---- */
  concreteGeoms.push(boxGeo(spec.width, spec.deckThickness, spec.length, 0, deckY - spec.deckThickness / 2, 0));
  for (const side of [-1, 1]) {
    concreteGeoms.push(boxGeo(1.0, spec.deckThickness + 0.5, spec.length + 0.4, side * (halfW - 0.45), deckY - spec.deckThickness / 2 - 0.18, 0));
    concreteGeoms.push(boxGeo(3.2, 0.2, spec.length - 0.8, side * (halfW - 1.8), deckY + 0.1, 0));
    stoneGeoms.push(boxGeo(0.32, 0.24, spec.length - 0.8, side * (halfW - 3.45), deckY + 0.12, 0));
  }

  /* ---- 2. 三孔多肋混凝土拱 + 拱上立柱 ---- */
  const spans = [
    [-abutZ + 2.0, -pierZ - 1.4],
    [-pierZ + 1.4, pierZ - 1.4],
    [pierZ + 1.4, abutZ - 2.0],
  ];
  // 4 道平行拱肋（外侧双主肋 + 内侧双副肋）
  const ribXs = [-halfW + 1.4, -4.4, 4.4, halfW - 1.4];

  for (const [z0, z1] of spans) {
    const mid = (z0 + z1) / 2;
    const halfSpan = (z1 - z0) / 2;
    for (const rx of ribXs) {
      const isOuter = Math.abs(rx) > halfW - 3;
      concreteGeoms.push(archRibGeo(z0, z1, springY, spec.archRise, isOuter ? 0.82 : 0.68, isOuter ? 1.25 : 0.95, rx));

      // 拱上空腹立柱（spandrel columns）
      const colSteps = 5;
      for (let i = 1; i < colSteps; i += 1) {
        const zc = z0 + ((z1 - z0) * i) / colSteps;
        const u = (zc - mid) / halfSpan;
        const archTopY = springY + (1 - u * u) * spec.archRise + 0.65;
        const colH = deckBottom - archTopY;
        if (colH > 0.22) {
          concreteGeoms.push(boxGeo(isOuter ? 0.85 : 0.65, colH, 0.72, rx, archTopY + colH / 2, zc));
        }
      }
    }
  }

  /* ---- 3. 车行道与标线 ---- */
  const roadWidth = spec.width - 7.0;
  roadGeoms.push(boxGeo(roadWidth, 0.12, spec.length - 0.8, 0, deckY + 0.06, 0));
  for (const x of [-0.2, 0.2]) {
    yellowGeoms.push(boxGeo(0.14, 0.02, spec.length - 2.4, x, deckY + 0.13, 0));
  }
  for (let z = -halfL + 3; z <= halfL - 3; z += 6) {
    for (const x of [-3.6, 3.6]) {
      whiteGeoms.push(boxGeo(0.12, 0.02, 3.2, x, deckY + 0.13, z));
    }
  }

  /* ---- 4. 装饰方柱式护栏 + 桥头四座方柱灯台 ---- */
  for (const side of [-1, 1]) {
    const x = side * (halfW - 0.42);
    railGeoms.push(boxGeo(0.32, 0.18, spec.length - 2.6, x, deckY + 1.22, 0));
    railGeoms.push(boxGeo(0.28, 0.16, spec.length - 2.6, x, deckY + 0.26, 0));

    // 节奏分明的石墩柱 + 装饰方格立柱
    for (let z = -halfL + 3.0; z <= halfL - 3.0; z += 1.9) {
      const nearPier = Math.abs(Math.abs(z) - pierZ) < 1.1 || Math.abs(z) < 1.0;
      if (nearPier) {
        stoneGeoms.push(boxGeo(0.68, 1.32, 0.68, x, deckY + 0.74, z));
        stoneGeoms.push(boxGeo(0.8, 0.14, 0.8, x, deckY + 1.44, z));
      } else {
        railGeoms.push(boxGeo(0.18, 0.88, 0.18, x, deckY + 0.74, z));
      }
    }

    // 桥墩正上方与桥中路灯
    for (const zl of [-pierZ, pierZ]) {
      lampPostGeoms.push(cylGeo(0.1, 0.15, 3.1, 8, x, deckY + 3.05, zl));
      lampGlobeGeoms.push(sphereGeo(0.25, 8, 6, x, deckY + 4.75, zl));
    }

    // 桥头四座厚重方柱灯台
    for (const dir of [-1, 1]) {
      const zp = dir * (halfL - 1.0);
      stoneGeoms.push(boxGeo(2.05, 0.5, 2.05, x, deckY + 0.25, zp));
      stoneGeoms.push(boxGeo(1.62, 2.15, 1.62, x, deckY + 1.575, zp));
      stoneGeoms.push(boxGeo(1.88, 0.28, 1.88, x, deckY + 2.79, zp));
      stoneGeoms.push(boxGeo(1.2, 0.35, 1.2, x, deckY + 3.1, zp));

      // 古典灯柱与顶部球灯
      const topY = deckY + 3.28;
      lampPostGeoms.push(cylGeo(0.14, 0.22, 1.5, 8, x, topY + 0.75, zp));
      lampPostGeoms.push(boxGeo(1.15, 0.1, 0.1, x, topY + 1.35, zp));
      lampGlobeGeoms.push(sphereGeo(0.32, 10, 8, x, topY + 1.72, zp));
      lampGlobeGeoms.push(sphereGeo(0.2, 8, 6, x - 0.56, topY + 1.52, zp));
      lampGlobeGeoms.push(sphereGeo(0.2, 8, 6, x + 0.56, topY + 1.52, zp));
    }
  }

  /* ---- 5. 双柱带横系梁桥墩与桥台 ---- */
  if (standalone) {
    for (const zAbut of [-abutZ, abutZ]) {
      stoneGeoms.push(boxGeo(spec.width + 2.4, 1.0, 9.2, 0, 0.5, zAbut));
      concreteGeoms.push(boxGeo(spec.width + 0.6, deckY - 1.0, 7.8, 0, 1.0 + (deckY - 1.0) / 2, zAbut));
    }
    for (const zPier of [-pierZ, pierZ]) {
      const pierTop = springY + 0.45;
      const colH = Math.max(1.2, pierTop - 1.0);
      const colMid = 1.0 + colH / 2;
      stoneGeoms.push(boxGeo(spec.width + 3.2, 1.0, 6.2, 0, 0.5, zPier));
      // 双柱 + 横系梁 + 墩帽盖梁
      for (const side of [-1, 1]) {
        concreteGeoms.push(boxGeo(4.2, colH, 3.8, side * (halfW - 4.0), colMid, zPier));
        concreteGeoms.push(cylGeo(1.9, 2.0, colH, 10, side * (halfW - 1.9), colMid, zPier));
      }
      concreteGeoms.push(boxGeo(spec.width - 7.5, 1.05, 2.4, 0, colMid, zPier));
      stoneGeoms.push(boxGeo(spec.width + 2.6, 0.85, 4.6, 0, pierTop + 0.15, zPier));
    }
  } else {
    const [bx, bz] = options.at || [0, 0];
    const groundAt = options.groundAt || (() => 0.4);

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

      const footingH = 0.9;
      const colBottom = pad.top + footingH;
      const pierTop = springY + 0.5;
      const colH = Math.max(1.0, pierTop - colBottom);
      const colMid = colBottom + colH / 2;

      stoneGeoms.push(boxGeo(support.footprint.w, footingH, support.footprint.d, x, pad.top + footingH / 2, z));
      for (const side of [-1, 1]) {
        concreteGeoms.push(boxGeo(4.2, colH, 3.8, x + side * (halfW - 4.0), colMid, z));
        concreteGeoms.push(cylGeo(1.9, 2.0, colH, 10, x + side * (halfW - 1.9), colMid, z));
      }
      // 中部横系梁
      concreteGeoms.push(boxGeo(spec.width - 7.5, 1.05, 2.4, x, colMid, z));
      // 墩帽盖梁
      stoneGeoms.push(boxGeo(spec.width + 2.6, 0.85, 4.6, x, pierTop + 0.1, z));
    }
  }

  /* ---- 合并材质网格（9~10 mesh ≤ 12） ---- */
  const meshes = [
    mergeMesh(concreteGeoms, new THREE.MeshStandardMaterial({ color: c.concrete, roughness: 0.88, metalness: 0.02, flatShading: true }), 'SichuanConcrete'),
    mergeMesh(stoneGeoms, new THREE.MeshStandardMaterial({ color: c.stone, roughness: 0.92, metalness: 0, flatShading: true }), 'SichuanStone'),
    mergeMesh(roadGeoms, new THREE.MeshStandardMaterial({ color: c.road, roughness: 0.92, metalness: 0.02 }), 'SichuanRoad'),
    mergeMesh(railGeoms, new THREE.MeshStandardMaterial({ color: c.rail, roughness: 0.82, metalness: 0.02 }), 'SichuanRail'),
    mergeMesh(approachGeoms, new THREE.MeshStandardMaterial({ color: c.approach, roughness: 0.9, metalness: 0.02 }), 'SichuanApproach'),
    mergeMesh(yellowGeoms, new THREE.MeshStandardMaterial({ color: c.centerLine, roughness: 0.7 }), 'SichuanCenterLine'),
    mergeMesh(whiteGeoms, new THREE.MeshStandardMaterial({ color: c.laneLine, roughness: 0.7 }), 'SichuanLaneLines'),
    mergeMesh(lampPostGeoms, new THREE.MeshStandardMaterial({ color: c.lampPost, roughness: 0.55, metalness: 0.22 }), 'SichuanLampPosts'),
    mergeMesh(
      lampGlobeGeoms,
      new THREE.MeshStandardMaterial({ color: c.lampGlobe, emissive: 0xffe4a8, emissiveIntensity: 0.45, roughness: 0.35 }),
      'SichuanLampGlobes',
    ),
  ];

  for (const m of meshes) if (m) group.add(m);
  return group;
}
