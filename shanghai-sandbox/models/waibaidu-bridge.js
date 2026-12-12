/**
 * 外白渡桥 —— 独立模型（两孔下承式钢桁架 · 实拍细节增强版）
 * ===========================================================================
 * 参照 `references/02_waterfront_promenade/06_外白渡桥_Waibaidu_Bridge/` 实拍：
 *   · 两孔对称变高驼峰式（Camelback）钢桁架，跨中最高、两端与中央主墩处收低
 *   · 上下弦节点铆接节点板（gusset plates）+ 端门斜撑 + 中墩门架
 *   · 南北桥头花岗岩石柱墩 + 复古铸铁球形路灯
 *   · 清晰 Canvas 贴图桥名牌「外白渡桥 · 1908」+ 桁架侧边绿白标牌
 *
 * 局部坐标约定（与调用方 100% 兼容）：
 *   · 原点 = 桥面车行道铺装顶面中心，桥轴沿局部 Z（南 +Z / 北 −Z）
 *   · 高度以「车行道铺装顶面 y = 0」为基准，向下为负
 *   · 整桥按材质合并，保持 mesh ≤ 14
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

/* -------------------------------------------------------------------------- */
/* 规格                                                                        */
/* -------------------------------------------------------------------------- */

export const WAIBAIDU_SPEC = {
  /** [实测] 全长 106.7 m、桥面总宽 18.4 m、桁架内车行道精确宽 10.0 m */
  length: 106.7,
  width: 18.4,
  roadWidth: 10.0,
  /** 桥内车道标线标准偏移（与两岸渐缩段/路口广场共享同一基准） */
  markings: {
    centerLineOffset: 0.2,
    centerLineWidth: 0.14,
    laneLineOffset: 2.45,
    laneLineWidth: 0.13,
    edgeLineOffset: 4.52,
    edgeLineWidth: 0.14,
    dashPeriod: 6.5,
    dashLength: 3.0,
  },
  /** 桥面板厚 */
  deckThickness: 0.5,
  /** 桁架：每孔跨中最高 8.4 m，桥端与中墩处最低 3.6 m */
  trussHeight: 8.4,
  trussMinHeight: 3.6,
  /** 16 个节间（每孔 8 节间）[估算] */
  panelCount: 16,
  /** 人行道（木栈道）顶面比车行道铺装高多少 */
  walkwayLift: 0.14,
  /** 车行道铺装厚度 */
  roadThickness: 0.1,

  /** 墩台：两桥台 + 中央主墩，局部 Z 位置 */
  supports: [
    { id: 'south-abutment', kind: 'abutment', z: 50, w: 24, d: 10 },
    { id: 'main-pier', kind: 'pier', z: 0, w: 26, d: 12 },
    { id: 'north-abutment', kind: 'abutment', z: -50, w: 24, d: 10 },
  ],

  colors: {
    steel: 0x8f9ba3,
    stone: 0xa8a294,
    deck: 0x6b6860,
    road: 0x4c5054,
    wood: 0x9a7048,
    rail: 0xb0b8be,
    centerLine: 0xe0b84e,
    laneLine: 0xeef0ec,
    plaque: 0x3b4d4a,
    lampPost: 0x363b3e,
    lampGlobe: 0xfff3d4,
  },
};

/* -------------------------------------------------------------------------- */
/* 几何工具（统一非索引属性，确保 mergeGeometries 零失败）                      */
/* -------------------------------------------------------------------------- */

function normalizeGeo(raw, keepUv = false) {
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!keepUv && g.getAttribute('uv')) g.deleteAttribute('uv');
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

/** 两点之间的方杆（桁架杆件） */
function memberGeo(p1, p2, thickness) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  const g = new THREE.BoxGeometry(thickness, len, thickness);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
  g.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  return g;
}

/** 带世界米制平面 UV 的盒体（用于桥内沥青铺装，确保与两岸沥青颗粒尺度一致） */
function roadBoxGeo(w, h, d, x, y, z, uvScale = 20) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y, z);
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    uv[i * 2] = pos.getX(i) / uvScale;
    uv[i * 2 + 1] = pos.getZ(i) / uvScale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** 带坡度的变宽实体引桥板（附带统一米制平面 UV，无缝衔接两岸沥青路面） */
function slopedSlabGeo(w0, y0, y1, z0, z1, thickness, w1 = w0, uvScale = 20) {
  const hw0 = w0 / 2;
  const hw1 = w1 / 2;
  const bottom0 = y0 - thickness;
  const bottom1 = y1 - thickness;

  const v = [
    [-hw0, y0, z0],
    [hw0, y0, z0],
    [hw1, y1, z1],
    [-hw1, y1, z1],
    [-hw0, bottom0, z0],
    [hw0, bottom0, z0],
    [hw1, bottom1, z1],
    [-hw1, bottom1, z1],
  ];

  // 确保无论 z0 < z1 还是 z0 > z1，顶面法线一律朝 +Y
  const forward = z1 >= z0;
  const faces = forward
    ? [
        [0, 3, 2, 1],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [3, 7, 6, 2],
        [0, 4, 7, 3],
        [1, 2, 6, 5],
      ]
    : [
        [0, 1, 2, 3],
        [4, 7, 6, 5],
        [0, 4, 5, 1],
        [3, 2, 6, 7],
        [0, 3, 7, 4],
        [1, 5, 6, 2],
      ];

  const positions = [];
  const uvs = [];
  for (const [a, b, c, d] of faces) {
    for (const idx of [a, b, c, a, c, d]) {
      const p = v[idx];
      positions.push(p[0], p[1], p[2]);
      uvs.push(p[0] / uvScale, p[2] / uvScale);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/** 沿引桥坡面贴合的标线带（双黄中心线与白色虚线车道线顺畅贯通至两岸路面） */
function slopedStripeGeo(xCenter, width, y0, y1, z0, z1, lift = 0.02) {
  const hw = width / 2;
  const a0 = [xCenter - hw, y0 + lift, z0];
  const b0 = [xCenter + hw, y0 + lift, z0];
  const b1 = [xCenter + hw, y1 + lift, z1];
  const a1 = [xCenter - hw, y1 + lift, z1];
  const pos =
    z1 >= z0
      ? [...a0, ...a1, ...b1, ...a0, ...b1, ...b0]
      : [...a0, ...b0, ...b1, ...a0, ...b1, ...a1];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function mergeMesh(geoms, material, name, keepUv = false) {
  if (!geoms.length) return null;
  const prepared = geoms.map((g) => normalizeGeo(g, keepUv));
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  return mesh;
}

/* -------------------------------------------------------------------------- */
/* Canvas 贴图（木栈道 + 桥名牌）                                              */
/* -------------------------------------------------------------------------- */

let woodTexture = null;
function getWoodTexture() {
  if (typeof document === 'undefined') return null;
  if (woodTexture) return woodTexture;

  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b98a5a';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? '#6b4a32' : '#a8784c';
    ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = 'rgba(80, 55, 36, 0.18)';
    for (let k = 0; k < 3; k += 1) {
      const gx = 4 + ((y * 7 + k * 19) % (w - 8));
      ctx.fillRect(gx, y + 4 + k * 3, 1, 10);
    }
  }
  woodTexture = new THREE.CanvasTexture(canvas);
  woodTexture.wrapS = THREE.RepeatWrapping;
  woodTexture.wrapT = THREE.RepeatWrapping;
  woodTexture.repeat.set(1, 34);
  woodTexture.colorSpace = THREE.SRGBColorSpace;
  woodTexture.anisotropy = 4;
  return woodTexture;
}

let plaqueTexture = null;
function getPlaqueTexture() {
  if (typeof document === 'undefined') return null;
  if (plaqueTexture) return plaqueTexture;

  const w = 512;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#2d4542';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#d9c698';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  ctx.fillStyle = '#f4ecd8';
  ctx.font = '700 44px "PingFang SC", "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('外 白 渡 桥  ·  1908', w / 2, h / 2 + 2);

  plaqueTexture = new THREE.CanvasTexture(canvas);
  plaqueTexture.colorSpace = THREE.SRGBColorSpace;
  plaqueTexture.anisotropy = 4;
  return plaqueTexture;
}

/* -------------------------------------------------------------------------- */
/* 墩台                                                                        */
/* -------------------------------------------------------------------------- */

function buildSupport(support, ground, deckBottom) {
  const pieces = [];
  const { z, w, d } = support;
  const stoneTop = 0;

  if (support.id === 'north-abutment') {
    // 北端桥台紧凑收齐至驳岸线内：宽 19.2 m 紧贴 18.4 m 桥体、深 7.2 m 收于 localZ ∈ [-54.4, -47.2]，
    // 消除两侧凸出驳岸及切入沥青路面的灰白翼墙与垫块（南端桥台保持原样不改动）
    const compactW = 19.2;
    const compactD = 7.2;
    const abutZ = z - 0.8;
    const topY = Math.min(deckBottom + 0.08, -0.18);
    const padThickness = 1.2;
    pieces.push(boxGeo(compactW + 0.8, padThickness, compactD + 0.8, 0, ground - padThickness / 2, abutZ));
    const h = Math.max(0.2, topY - ground);
    pieces.push(boxGeo(compactW, h, compactD, 0, ground + h / 2, abutZ));
    return pieces;
  }

  const padThickness = 1.2;
  pieces.push(boxGeo(w + 2.4, padThickness, d + 2.4, 0, ground - padThickness / 2, z));

  if (support.kind === 'abutment') {
    const h = Math.max(0.2, stoneTop - ground);
    pieces.push(boxGeo(w, h, d, 0, ground + h / 2, z));
    for (const side of [-1, 1]) {
      const wingW = 3.2;
      const wingD = d + 5;
      const wingH = h + 0.4;
      pieces.push(boxGeo(wingW, wingH, wingD, side * (w / 2 + wingW / 2), ground + wingH / 2, z));
    }
    return pieces;
  }

  // 中央主墩：沉箱承台 + 圆端分水墩身 + 防撞墩帽
  const footingH = 1.0;
  const shaftW = Math.max(6, w - 8);
  const shaftD = Math.max(5, d - 4);
  const shaftBottom = ground + footingH;
  const shaftH = Math.max(0.8, deckBottom - shaftBottom);
  const midY = shaftBottom + shaftH / 2;

  pieces.push(boxGeo(w, footingH, d, 0, ground + footingH / 2, z));
  pieces.push(boxGeo(shaftW, shaftH, shaftD, 0, midY, z));

  const noseR = Math.min(shaftD / 2, (w - shaftW) / 2);
  if (noseR > 0.6) {
    for (const side of [-1, 1]) {
      pieces.push(cylGeo(noseR, noseR, shaftH, 12, side * (shaftW / 2), midY, z));
    }
  }

  pieces.push(
    boxGeo(shaftW + 2.0, 0.75, shaftD + 1.6, 0, Math.min(deckBottom - 0.35, shaftBottom + shaftH), z),
  );

  return pieces;
}

/* -------------------------------------------------------------------------- */
/* 主入口                                                                      */
/* -------------------------------------------------------------------------- */

export function createWaibaiduBridge(options = {}) {
  const {
    groundAt = null,
    approachRun = 8,
    roadMap = null,
    roadRoughness = 0.9,
    roadMetalness = 0.03,
  } = options;
  const spec = {
    ...WAIBAIDU_SPEC,
    ...(options.spec || {}),
    markings: { ...WAIBAIDU_SPEC.markings, ...((options.spec || {}).markings || {}) },
    colors: { ...WAIBAIDU_SPEC.colors, ...((options.spec || {}).colors || {}) },
    supports: (options.spec && options.spec.supports) || WAIBAIDU_SPEC.supports,
  };

  const group = new THREE.Group();
  group.name = 'WaibaiduBridge';

  const c = spec.colors;
  const halfL = spec.length / 2;
  const halfW = spec.width / 2;

  const deckY = -spec.roadThickness;
  const deckBottom = deckY - spec.deckThickness;
  const walkwayTop = spec.walkwayLift;

  const ground = (localZ) => (groundAt ? groundAt(localZ) : -0.65);

  const steelGeoms = [];
  const stoneGeoms = [];
  const woodGeoms = [];
  const railGeoms = [];
  const lampPostGeoms = [];
  const lampGlobeGeoms = [];

  /* ---- 桥面板 + 车行道铺装 ---- */
  const deckGeoms = [
    boxGeo(spec.width, spec.deckThickness, spec.length, 0, deckY - spec.deckThickness / 2, 0),
    // 两侧底部钢板主纵梁边翼
    boxGeo(0.55, 0.95, spec.length, -(halfW - 0.3), deckY - 0.55, 0),
    boxGeo(0.55, 0.95, spec.length, halfW - 0.3, deckY - 0.55, 0),
  ];

  const roadWidth = spec.roadWidth ?? spec.width - 8.4;
  const roadGeoms = [roadBoxGeo(roadWidth, spec.roadThickness, spec.length - 0.6, 0, deckY + spec.roadThickness / 2, 0)];

  const mSpec = spec.markings;
  const yellowGeoms = [];
  const whiteGeoms = [];
  const markY = deckY + spec.roadThickness + 0.012;
  const markHalfL = halfL - 0.4;

  // 双黄中心实线（贯通整座桥面）
  for (const x of [-mSpec.centerLineOffset, mSpec.centerLineOffset]) {
    yellowGeoms.push(boxGeo(mSpec.centerLineWidth, 0.018, markHalfL * 2, x, markY, 0));
  }
  // 两侧白色边缘实线（贴近内侧路缘石）
  for (const x of [-mSpec.edgeLineOffset, mSpec.edgeLineOffset]) {
    whiteGeoms.push(boxGeo(mSpec.edgeLineWidth, 0.018, markHalfL * 2, x, markY, 0));
  }
  // 桥内同向车道白色虚线（按统一周期 6.5 m、实段 3.0 m 连续排布，与两岸渐缩段同相衔接）
  const dashPeriod = mSpec.dashPeriod;
  const dashHalf = mSpec.dashLength / 2;
  const nDash = Math.floor(markHalfL / dashPeriod);
  for (let k = -nDash; k <= nDash; k += 1) {
    const zc = k * dashPeriod;
    const z0 = Math.max(-markHalfL, zc - dashHalf);
    const z1 = Math.min(markHalfL, zc + dashHalf);
    if (z1 - z0 < 0.4) continue;
    for (const x of [-mSpec.laneLineOffset, mSpec.laneLineOffset]) {
      whiteGeoms.push(boxGeo(mSpec.laneLineWidth, 0.018, z1 - z0, x, markY, (z0 + z1) / 2));
    }
  }

  /* ---- 两侧木栈道人行道 ---- */
  for (const side of [-1, 1]) {
    const x = side * (halfW - 2.2);
    woodGeoms.push(boxGeo(4.0, 0.24, spec.length - 1.0, x, walkwayTop - 0.12, 0));
    stoneGeoms.push(boxGeo(0.35, 0.22, spec.length - 1.0, side * (halfW - 4.3), walkwayTop - 0.01, 0));
  }

  /* ---- 外侧钢栏杆 ---- */
  for (const side of [-1, 1]) {
    const x = side * (halfW - 0.35);
    for (let z = -halfL + 1.2; z <= halfL - 1.2; z += 2.4) {
      railGeoms.push(boxGeo(0.16, 1.15, 0.16, x, walkwayTop + 0.58, z));
    }
    for (const y of [walkwayTop + 0.24, walkwayTop + 1.1]) {
      railGeoms.push(boxGeo(0.18, 0.12, spec.length - 1.2, x, y, 0));
    }
    for (let z = -halfL + 1.2; z <= halfL - 1.2; z += 2.4) {
      railGeoms.push(boxGeo(0.1, 0.1, 2.0, x, walkwayTop + 0.68, z));
    }
  }

  /* ---- 两孔对称驼峰式钢桁架（实拍：南孔与北孔各成一道抛物线弧冠） ---- */
  const trussX = halfW - 4.1;
  const bottomY = walkwayTop + 0.22;
  const panels = spec.panelCount;
  const halfPanels = panels / 2;
  const panelLen = spec.length / panels;

  const topAt = (z) => {
    const t = Math.pow(Math.abs(Math.sin((2 * Math.PI * z) / spec.length)), 0.72);
    return deckY + spec.trussMinHeight + (spec.trussHeight - spec.trussMinHeight) * t;
  };

  for (const side of [-1, 1]) {
    const x = side * trussX;

    for (let i = 0; i < panels; i += 1) {
      const z0 = -halfL + i * panelLen;
      const z1 = z0 + panelLen;
      const y0 = topAt(z0);
      const y1 = topAt(z1);

      // 下弦杆 & 上弦杆
      steelGeoms.push(memberGeo(new THREE.Vector3(x, bottomY, z0), new THREE.Vector3(x, bottomY, z1), 0.62));
      steelGeoms.push(memberGeo(new THREE.Vector3(x, y0, z0), new THREE.Vector3(x, y1, z1), 0.58));

      // 腹杆交叉斜撑
      steelGeoms.push(memberGeo(new THREE.Vector3(x, bottomY, z0), new THREE.Vector3(x, y1, z1), 0.26));
      steelGeoms.push(memberGeo(new THREE.Vector3(x, y0, z0), new THREE.Vector3(x, bottomY, z1), 0.26));
    }

    // 竖杆 + 上下弦铆接节点板（gusset plates）
    for (let i = 0; i <= panels; i += 1) {
      const z = -halfL + i * panelLen;
      const yt = topAt(z);
      steelGeoms.push(memberGeo(new THREE.Vector3(x, bottomY, z), new THREE.Vector3(x, yt, z), 0.38));
      // 下弦节点板
      steelGeoms.push(boxGeo(0.76, 0.86, 1.05, x, bottomY + 0.35, z));
      // 上弦节点板
      steelGeoms.push(boxGeo(0.74, 0.82, 1.05, x, yt - 0.28, z));
    }
  }

  /* ---- 上平联横梁与交叉风撑（避开两端与中墩低矮门架处，保留足够车行净空） ---- */
  for (let i = 0; i <= panels; i += 1) {
    const z = -halfL + i * panelLen;
    const y = topAt(z);
    const isPortal = i === 0 || i === halfPanels || i === panels;
    const beamY = isPortal ? Math.max(y, bottomY + 5.2) : y;

    if (isPortal) {
      // 端门 / 中门架竖柱加高 + 横梁 + 两侧八字斜撑（knee braces）
      for (const side of [-1, 1]) {
        const px = side * trussX;
        steelGeoms.push(boxGeo(0.52, beamY - bottomY + 0.35, 0.52, px, (beamY + bottomY) / 2, z));
        steelGeoms.push(
          memberGeo(
            new THREE.Vector3(px, beamY - 1.65, z),
            new THREE.Vector3(px - side * 1.9, beamY, z),
            0.24,
          ),
        );
      }
      steelGeoms.push(boxGeo(trussX * 2 + 0.5, 0.54, 0.48, 0, beamY, z));
      steelGeoms.push(boxGeo(trussX * 2 + 0.3, 0.26, 0.3, 0, beamY + 0.55, z));
    } else {
      steelGeoms.push(boxGeo(trussX * 2, 0.34, 0.34, 0, y, z));
      if (i % 2 === 0) steelGeoms.push(boxGeo(trussX * 2, 0.22, 0.22, 0, y + 0.45, z));
    }
  }

  for (let i = 0; i < panels; i += 1) {
    if (i === 0 || i === halfPanels - 1 || i === halfPanels || i === panels - 1) continue;
    const z0 = -halfL + i * panelLen;
    const z1 = z0 + panelLen;
    const y0 = topAt(z0);
    const y1 = topAt(z1);
    steelGeoms.push(memberGeo(new THREE.Vector3(-trussX, y0, z0), new THREE.Vector3(trussX, y1, z1), 0.16));
    steelGeoms.push(memberGeo(new THREE.Vector3(trussX, y0, z0), new THREE.Vector3(-trussX, y1, z1), 0.16));
  }

  /* ---- 南北桥头花岗岩柱墩 + 复古球形路灯 ---- */
  for (const dir of [-1, 1]) {
    const zPillar = dir * (halfL + 0.6);
    for (const side of [-1, 1]) {
      const xPillar = side * (halfW - 0.65);
      // 花岗岩桥头柱墩（基座 + 柱身 + 压顶）
      stoneGeoms.push(boxGeo(1.75, 0.55, 1.75, xPillar, walkwayTop + 0.275, zPillar));
      stoneGeoms.push(boxGeo(1.35, 1.85, 1.35, xPillar, walkwayTop + 1.475, zPillar));
      stoneGeoms.push(boxGeo(1.62, 0.28, 1.62, xPillar, walkwayTop + 2.54, zPillar));

      // 铸铁复古路灯柱 + 双叉灯臂
      const baseTop = walkwayTop + 2.68;
      lampPostGeoms.push(cylGeo(0.11, 0.17, 2.35, 8, xPillar, baseTop + 1.175, zPillar));
      lampPostGeoms.push(boxGeo(1.25, 0.1, 0.1, xPillar, baseTop + 2.15, zPillar));
      // 球形灯罩（主顶球 + 两侧副球）
      lampGlobeGeoms.push(sphereGeo(0.28, 10, 8, xPillar, baseTop + 2.52, zPillar));
      lampGlobeGeoms.push(sphereGeo(0.2, 8, 6, xPillar - 0.62, baseTop + 2.32, zPillar));
      lampGlobeGeoms.push(sphereGeo(0.2, 8, 6, xPillar + 0.62, baseTop + 2.32, zPillar));
    }
  }

  // 桥身中段人行道外侧复古单头路灯
  for (const zLamp of [-halfL * 0.5, 0, halfL * 0.5]) {
    for (const side of [-1, 1]) {
      const xLamp = side * (halfW - 0.4);
      lampPostGeoms.push(cylGeo(0.08, 0.12, 3.2, 8, xLamp, walkwayTop + 1.6, zLamp));
      lampGlobeGeoms.push(sphereGeo(0.24, 8, 6, xLamp, walkwayTop + 3.38, zLamp));
    }
  }

  /* ---- 墩台 ---- */
  const supportGround = [];
  for (const support of spec.supports) {
    const g = ground(support.z);
    supportGround.push({ id: support.id, kind: support.kind, z: support.z, groundLocal: g, groundWorld: g });
    stoneGeoms.push(...buildSupport(support, g, deckBottom));
  }

  /* ---- 桥头紧凑等宽沥青引桥（严格保持 bridgeRoadWidth，与两岸圆角路口广场及渐缩段零台阶衔接） ---- */
  const approachGeoms = [];
  for (const dir of [1, -1]) {
    const zStart = dir * (halfL - 0.5);
    const zEnd = dir * (halfL + approachRun);
    const yEnd = ground(zEnd);
    const roadTopEnd = yEnd;

    // 1. 隐藏式桥台垫座（严格收束在车行道宽以内，消除突出路面的灰白“翼板”）
    approachGeoms.push(slopedSlabGeo(roadWidth + 0.35, -0.08, roadTopEnd - 0.08, zStart, zEnd, 0.72, roadWidth + 0.35));

    // 2. 等宽深灰沥青引桥车行道（与桥内严格等宽 = bridgeRoadWidth，平滑落坡至岸上路面标高）
    roadGeoms.push(slopedSlabGeo(roadWidth, 0.0, roadTopEnd, zStart, zEnd, 0.16, roadWidth));

    // 3. 贯通引桥的双黄中心线（严格与桥内/两岸中心轴对齐）
    for (const lx of [-mSpec.centerLineOffset, mSpec.centerLineOffset]) {
      yellowGeoms.push(slopedStripeGeo(lx, mSpec.centerLineWidth, 0.0, roadTopEnd, zStart, zEnd, 0.018));
    }

    // 4. 贯通引桥的两侧白色边缘实线（严格贴合 bridgeRoadWidth 边缘）
    for (const lx of [-mSpec.edgeLineOffset, mSpec.edgeLineOffset]) {
      whiteGeoms.push(slopedStripeGeo(lx, mSpec.edgeLineWidth, 0.0, roadTopEnd, zStart, zEnd, 0.018));
    }

    // 5. 贯通引桥的白色虚线车道线（延续桥内 6.5 m 周期，无缝衔接两岸车道）
    const absStart = Math.abs(zStart);
    const absEnd = Math.abs(zEnd);
    const kMin = Math.floor(absStart / dashPeriod);
    const kMax = Math.ceil(absEnd / dashPeriod);
    for (let k = kMin; k <= kMax; k += 1) {
      const cAbs = k * dashPeriod;
      const a0 = Math.max(absStart, cAbs - dashHalf);
      const a1 = Math.min(absEnd, cAbs + dashHalf);
      if (a1 - a0 < 0.35) continue;
      const t0 = (a0 - absStart) / (absEnd - absStart);
      const t1 = (a1 - absStart) / (absEnd - absStart);
      const zd0 = dir * a0;
      const zd1 = dir * a1;
      const yd0 = roadTopEnd * t0;
      const yd1 = roadTopEnd * t1;
      for (const lx of [-mSpec.laneLineOffset, mSpec.laneLineOffset]) {
        whiteGeoms.push(slopedStripeGeo(lx, mSpec.laneLineWidth, yd0, yd1, zd0, zd1, 0.018));
      }
    }
  }

  /* ---- 材质与合并网格（共 12 个 mesh ≤ 14） ---- */
  const steelMaterial = new THREE.MeshStandardMaterial({
    color: c.steel,
    roughness: 0.52,
    metalness: 0.22,
    flatShading: true,
  });
  const stoneMaterial = new THREE.MeshStandardMaterial({
    color: c.stone,
    roughness: 0.92,
    metalness: 0,
    flatShading: true,
  });
  const approachMaterial = new THREE.MeshStandardMaterial({
    color: c.stone,
    roughness: 0.92,
    metalness: 0,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  const roadMaterial = new THREE.MeshStandardMaterial({
    color: roadMap ? 0xffffff : c.road,
    map: roadMap || null,
    roughness: roadRoughness,
    metalness: roadMetalness,
  });

  const meshes = [
    mergeMesh(deckGeoms, new THREE.MeshStandardMaterial({ color: c.deck, roughness: 0.9, metalness: 0.04 }), 'Deck'),
    mergeMesh(roadGeoms, roadMaterial, 'Roadway', Boolean(roadMap)),
    mergeMesh(
      woodGeoms,
      new THREE.MeshStandardMaterial({ map: getWoodTexture(), color: c.wood, roughness: 0.86, metalness: 0 }),
      'Walkway',
      true,
    ),
    mergeMesh(steelGeoms, steelMaterial, 'Truss'),
    mergeMesh(railGeoms, new THREE.MeshStandardMaterial({ color: c.rail, roughness: 0.58, metalness: 0.18 }), 'Railing'),
    mergeMesh(stoneGeoms, stoneMaterial, 'Abutments'),
    mergeMesh(approachGeoms, approachMaterial, 'Approach'),
    mergeMesh(yellowGeoms, new THREE.MeshStandardMaterial({ color: c.centerLine, roughness: 0.78 }), 'CenterLine'),
    mergeMesh(whiteGeoms, new THREE.MeshStandardMaterial({ color: c.laneLine, roughness: 0.78 }), 'LaneLines'),
    mergeMesh(
      lampPostGeoms,
      new THREE.MeshStandardMaterial({ color: c.lampPost, roughness: 0.55, metalness: 0.22 }),
      'LampPosts',
    ),
    mergeMesh(
      lampGlobeGeoms,
      new THREE.MeshStandardMaterial({
        color: c.lampGlobe,
        emissive: 0xffe4a8,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        metalness: 0,
      }),
      'LampGlobes',
    ),
  ];

  for (const mesh of meshes) {
    if (mesh) group.add(mesh);
  }

  /* ---- 桥名牌（Canvas 贴图「外白渡桥 · 1908」，挂于南北端门横梁） ---- */
  const portalBeamY = Math.max(topAt(halfL), bottomY + 5.2);
  const plaqueGeoms = [];
  for (const dir of [1, -1]) {
    const g = new THREE.BoxGeometry(6.8, 1.15, 0.28);
    if (dir < 0) g.rotateY(Math.PI);
    g.translate(0, portalBeamY + 0.1, dir * (halfL - 0.1));
    plaqueGeoms.push(g);
  }
  const plaqueTex = getPlaqueTexture();
  const plaqueMat = new THREE.MeshStandardMaterial({
    map: plaqueTex,
    color: plaqueTex ? 0xffffff : c.plaque,
    roughness: 0.72,
    metalness: 0.08,
  });
  const plaqueMesh = mergeMesh(plaqueGeoms, plaqueMat, 'Plaque', true);
  if (plaqueMesh) group.add(plaqueMesh);

  /* ---- 量测数据（保持与既有调用完全兼容，补充车行道精确宽度与标线基准） ---- */
  group.userData.measure = {
    roadTopLocal: 0,
    roadWidth: round3(roadWidth),
    markings: { ...mSpec },
    walkwayTopLocal: round3(walkwayTop),
    deckBottomLocal: round3(deckBottom),
    trussTopLocal: round3(topAt(halfL / 2)),
    approachEndLocal: round3(ground(halfL + approachRun)),
    approachRun,
    halfLength: halfL,
    supports: supportGround.map((s) => ({ ...s, groundLocal: round3(s.groundLocal) })),
  };

  return group;
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}
