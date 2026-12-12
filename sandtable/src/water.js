/**
 * 黄浦江与苏州河动态写实水体 + 沿江深灰色防汛墙 / 亲水驳岸模块
 * ===========================================================================
 * 1. 使用 DataTexture 程序化生成 512×512 无缝平铺水波法线贴图（RepeatWrapping + Mipmaps），零外部图片依赖。
 * 2. 使用 three/addons/objects/Water.js 替换纯色水面，将黄浦江与苏州河精准拼合为单次平面反射 pass，
 *    并按 Water.js 局部 XY 平面法线 +Z 的约定旋转至水平面（rotation.x = -PI/2, position.y = waterLevel）。
 * 3. 沿黄浦江两岸（浦西含苏州河口断开、浦东全段）与苏州河两岸构建有厚度的深灰色防汛墙与亲水驳岸台阶，
 *    彻底消除水面与陆地之间的生硬接缝。
 */

import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  HUANGPU_RIVER,
  SUZHOU_CREEK,
  PUXI_BUND,
  PUDONG_LUJIAZUI,
  SANDTABLE_BOUNDS,
} from '../config/bund-layout.js';
import {
  bankAt,
  creekHalfWidthAt,
  buildStations,
  bankPolyline,
  heightAt,
} from './bund-field.js';
import { getBundPromenadeTexture, getBundFlowerWallTexture } from './cityContext.js';

/* -------------------------------------------------------------------------- */
/* 1. 程序化无缝平铺水波法线贴图（纯数学周期叠加，无外部 URL）                   */
/* -------------------------------------------------------------------------- */

/**
 * 利用整数波数 (kx, ky) 的多频方向波叠加 + 域扭曲生成严格周期高度场，
 * 再以环形中心差分求切线空间法线，保证四边 100% 无缝平铺。
 */
export function createWaterNormalMap(size = 512, anisotropy = 8) {
  // 多组整数波数波列（低频涌浪 + 中频江波 + 高频微涟漪）
  const waves = [
    { kx: 1, ky: 2, amp: 0.42, phase: 0.4 },
    { kx: -2, ky: 1, amp: 0.38, phase: 1.7 },
    { kx: 2, ky: 3, amp: 0.30, phase: 2.9 },
    { kx: -3, ky: 2, amp: 0.28, phase: 4.1 },
    { kx: 4, ky: -1, amp: 0.22, phase: 0.9 },
    { kx: 3, ky: 5, amp: 0.19, phase: 5.2 },
    { kx: -5, ky: 3, amp: 0.17, phase: 2.1 },
    { kx: 6, ky: 4, amp: 0.14, phase: 3.6 },
    { kx: -4, ky: -6, amp: 0.13, phase: 1.1 },
    { kx: 7, ky: -5, amp: 0.11, phase: 4.8 },
    { kx: 9, ky: 6, amp: 0.085, phase: 0.3 },
    { kx: -8, ky: 7, amp: 0.08, phase: 2.5 },
    { kx: 11, ky: -7, amp: 0.065, phase: 5.7 },
    { kx: -12, ky: -9, amp: 0.055, phase: 1.9 },
    { kx: 15, ky: 11, amp: 0.042, phase: 3.3 },
    { kx: -16, ky: 13, amp: 0.036, phase: 0.7 },
    { kx: 21, ky: -17, amp: 0.026, phase: 4.4 },
    { kx: -23, ky: 19, amp: 0.022, phase: 2.8 },
    { kx: 29, ky: 23, amp: 0.016, phase: 1.3 },
    { kx: -31, ky: -25, amp: 0.014, phase: 5.1 },
  ];

  const TWO_PI = Math.PI * 2;
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;

      // 轻微周期域扭曲，破除纯正弦波的规则网格感，仍保持整数周期无缝
      const warpU =
        u +
        0.022 * Math.sin(TWO_PI * (2 * v + u) + 0.8) +
        0.012 * Math.cos(TWO_PI * (3 * u - 2 * v) + 2.1);
      const warpV =
        v +
        0.022 * Math.cos(TWO_PI * (2 * u - v) + 1.5) +
        0.012 * Math.sin(TWO_PI * (3 * v + 2 * u) + 0.4);

      let h = 0;
      for (let w = 0; w < waves.length; w += 1) {
        const wave = waves[w];
        const arg = TWO_PI * (wave.kx * warpU + wave.ky * warpV) + wave.phase;
        // 轻微尖化波峰，贴近真实风成水波轮廓
        const s = Math.sin(arg);
        h += wave.amp * (s + 0.16 * s * s);
      }
      height[row + x] = h;
    }
  }

  // 环形中心差分计算切线空间法线并编码至 RGBA Uint8Array（强化自然江波起伏感，破除镜面水银感）
  const data = new Uint8Array(size * size * 4);
  const strength = 2.45;
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;
  const wrap = isPow2 ? (i) => i & mask : (i) => (i + size) % size;

  for (let y = 0; y < size; y += 1) {
    const yPrev = wrap(y - 1) * size;
    const yNext = wrap(y + 1) * size;
    const row = y * size;

    for (let x = 0; x < size; x += 1) {
      const xPrev = wrap(x - 1);
      const xNext = wrap(x + 1);

      const dhdx = (height[row + xNext] - height[row + xPrev]) * strength;
      const dhdy = (height[yNext + x] - height[yPrev + x]) * strength;

      let nx = -dhdx;
      let ny = -dhdy;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (row + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/* -------------------------------------------------------------------------- */
/* 2. 黄浦江 + 苏州河组合水面几何（无重叠、单次平面反射 pass）                  */
/* -------------------------------------------------------------------------- */

function buildRiverSurfaceGeometry() {
  const stations = buildStations(28);
  const nS = stations.length;
  const nC = 5;
  const position = new Float32Array(nS * nC * 3);

  for (let j = 0; j < nS; j += 1) {
    const z = stations[j];
    const { west, east } = bankAt(z);
    // 稍微插入防汛驳岸底脚内侧，彻底杜绝岸边白缝
    const xs = [west - 0.5, west + 30, (west + east) / 2, east - 30, east + 0.5];
    for (let i = 0; i < nC; i += 1) {
      const o = (j * nC + i) * 3;
      position[o] = xs[i];
      position[o + 1] = 0;
      position[o + 2] = z;
    }
  }

  const index = [];
  for (let j = 0; j < nS - 1; j += 1) {
    for (let i = 0; i < nC - 1; i += 1) {
      const a = j * nC + i;
      const b = a + 1;
      const c = a + nC + 1;
      const d = a + nC;
      index.push(a, c, b, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function buildCreekSurfaceGeometry() {
  const xs = [];
  for (let x = SUZHOU_CREEK.xFrom; x <= SUZHOU_CREEK.mouthX - 1; x += 8) xs.push(x);
  // 最后一列精准对接黄浦江西岸边缘，避免与主江面重叠闪烁
  const fractions = [-1, -0.5, 0, 0.5, 1];
  const nX = xs.length + 1;
  const nC = fractions.length;
  const position = new Float32Array(nX * nC * 3);

  for (let i = 0; i < nX; i += 1) {
    const isMouth = i === nX - 1;
    const xBase = isMouth ? SUZHOU_CREEK.mouthX : xs[i];
    // 河口扩口段让水面宽到驳岸内脚，避免水岸间露斜坡缝隙
    const mouthExtra = xBase > 58 ? 5.6 * Math.min(1, (xBase - 58) / (SUZHOU_CREEK.mouthX - 58)) : 0.8;
    const hw = creekHalfWidthAt(Math.min(xBase, SUZHOU_CREEK.mouthX)) + mouthExtra;

    for (let j = 0; j < nC; j += 1) {
      const z = SUZHOU_CREEK.centerZ + fractions[j] * hw;
      // 河口端点精确贴合黄浦江水面西缘 (bankAt(z).west - 0.5)，零重叠、零缝隙
      const x = isMouth ? bankAt(z).west - 0.5 : Math.min(xBase, bankAt(z).west - 0.5);
      const o = (i * nC + j) * 3;
      position[o] = x;
      position[o + 1] = 0;
      position[o + 2] = z;
    }
  }

  const index = [];
  for (let i = 0; i < nX - 1; i += 1) {
    for (let j = 0; j < nC - 1; j += 1) {
      const a = i * nC + j;
      const b = a + 1;
      const c = a + nC + 1;
      const d = a + nC;
      index.push(a, b, c, a, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function buildCombinedWaterGeometry() {
  const river = buildRiverSurfaceGeometry().toNonIndexed();
  const creek = buildCreekSurfaceGeometry().toNonIndexed();
  const merged = mergeGeometries([river, creek], false);
  river.dispose();
  creek.dispose();

  // Water.js 的反射平面默认局部法线为 (0, 0, +1)，因此把水平 XZ 几何绕 X 轴旋转 +90° 到 XY 平面，
  // 再在 Water 网格上设置 rotation.x = -PI/2 与 position.y = waterLevel，即可精确还原世界坐标与 +Y 法线。
  merged.rotateX(Math.PI / 2);
  merged.computeBoundingSphere();
  return merged;
}

/* -------------------------------------------------------------------------- */
/* 3. 沿江深灰色防汛墙 / 亲水驳岸厚度（消除水陆生硬接缝）                       */
/* -------------------------------------------------------------------------- */

/**
 * 沿给定折线扫掠一个矩形截面实体条带（顶面 + 两侧面 + 两端封口）
 * @param {Array<[number, number]>} points  [[x, z], ...]
 * @param {number} leftOffset   相对折线左侧偏移（按折线前进方向左法线）
 * @param {number} rightOffset  相对折线右侧偏移
 * @param {number|function} bottomY  底标高（常数或 (x, z) => y）
 * @param {number|function} topY     顶标高（常数或 (x, z) => y）
 */
function extrudedBankStrip(points, offsetA, offsetB, bottomY, topY) {
  const n = points.length;
  if (n < 2) return null;

  const leftOffset = Math.max(offsetA, offsetB);
  const rightOffset = Math.min(offsetA, offsetB);
  const yBotFn = typeof bottomY === 'function' ? bottomY : () => bottomY;
  const yTopFn = typeof topY === 'function' ? topY : () => topY;

  // 每个断面 4 个点：[0]左底、[1]右底、[2]右顶、[3]左顶
  const ringPts = new Float32Array(n * 4 * 3);
  for (let i = 0; i < n; i += 1) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // 左法线 (-dz, dx)
    const nx = -dz;
    const nz = dx;

    const lx = p[0] + nx * leftOffset;
    const lz = p[1] + nz * leftOffset;
    const rx = p[0] + nx * rightOffset;
    const rz = p[1] + nz * rightOffset;

    const y0 = yBotFn(p[0], p[1]);
    const y1 = yTopFn(p[0], p[1]);

    const o = i * 12;
    ringPts[o + 0] = lx;
    ringPts[o + 1] = y0;
    ringPts[o + 2] = lz;

    ringPts[o + 3] = rx;
    ringPts[o + 4] = y0;
    ringPts[o + 5] = rz;

    ringPts[o + 6] = rx;
    ringPts[o + 7] = y1;
    ringPts[o + 8] = rz;

    ringPts[o + 9] = lx;
    ringPts[o + 10] = y1;
    ringPts[o + 11] = lz;
  }

  // 非索引展开，保证侧壁与顶面拥有硬朗平直的建筑折角法线
  const positions = [];
  const pushTri = (ia, ib, ic) => {
    positions.push(
      ringPts[ia * 3], ringPts[ia * 3 + 1], ringPts[ia * 3 + 2],
      ringPts[ib * 3], ringPts[ib * 3 + 1], ringPts[ib * 3 + 2],
      ringPts[ic * 3], ringPts[ic * 3 + 1], ringPts[ic * 3 + 2],
    );
  };
  const pushQuad = (a, b, c, d) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  for (let i = 0; i < n - 1; i += 1) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // 顶面（法线朝 +Y）
    pushQuad(a + 3, b + 3, b + 2, a + 2);
    // 左侧立面（法线朝左外侧）
    pushQuad(a + 0, b + 0, b + 3, a + 3);
    // 右侧立面（法线朝右外侧）
    pushQuad(a + 1, a + 2, b + 2, b + 1);
  }
  // 两端封口（法线分别朝起点外侧与终点外侧）
  pushQuad(0, 3, 2, 1);
  const last = (n - 1) * 4;
  pushQuad(last + 0, last + 1, last + 2, last + 3);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建沿黄浦江两岸 + 苏州河两岸的深灰色防汛墙与亲水驳岸
 */
function buildRiverEmbankments() {
  const group = new THREE.Group();
  group.name = 'RiverEmbankments';

  const wallGeoms = [];   // 深灰花岗岩/混凝土防汛墙主体
  const apronGeoms = [];  // 水线处更深色的湿润亲水驳岸护脚平台
  const copingGeoms = []; // 顶面深灰石材压顶条

  const waterY = HUANGPU_RIVER.waterLevel; // -3.0 m
  const footBottomY = waterY - 1.4;        // 深入水下 1.4 m，永不悬空露底
  const apronTopY = waterY + 0.68;         // 露出江面约 0.68 m 的亲水驳岸平台

  const B = SANDTABLE_BOUNDS;
  const mouthNorthZ = SUZHOU_CREEK.centerZ - SUZHOU_CREEK.mouthHalfWidth - 8; // -654，完整包覆河口北岸地形转角
  const mouthSouthZ = SUZHOU_CREEK.centerZ + SUZHOU_CREEK.mouthHalfWidth + 8; // -546，完整包覆河口南岸地形转角

  // 折线沿 +Z 前进时，左法线 (-dz, dx) = (-1, 0) 朝西（浦西陆侧），右法线 = (+1, 0) 朝东（江心/浦东陆侧）
  // 1. 浦西防汛墙与亲水驳岸（在苏州河口处自然断开，避免堵住河口）
  const puxiSegments = [
    [B.zMin, mouthNorthZ],
    [mouthSouthZ, B.zMax],
  ];
  const puxiTopY = PUXI_BUND.profile.promenadeY + 0.24; // +1.64 m，高于 1.4 m 步道形成坚实岸缘

  for (const [zFrom, zTo] of puxiSegments) {
    const line = bankPolyline('puxi', zFrom, zTo, 0, 18);
    // 主防汛挡墙：紧贴外滩步道外沿（位于现有 Parapet offset=-2 东侧，零重叠）
    // x 范围 [west - 1.4, west + 1.0]，厚度 2.4 m
    wallGeoms.push(extrudedBankStrip(line, 1.4, -1.0, footBottomY, puxiTopY));
    // 顶部微挑石材压顶
    copingGeoms.push(extrudedBankStrip(line, 1.55, -1.15, puxiTopY, puxiTopY + 0.16));
    // 临水亲水驳岸护脚台阶：x 范围 [west + 0.85, west + 2.55]
    apronGeoms.push(extrudedBankStrip(line, -0.85, -2.55, footBottomY, apronTopY));
  }

  // 南外滩至世博浦西段（z > 1050 原本无防汛护墙），补一段连续深灰色防汛墙冠
  const puxiSouthLine = bankPolyline('puxi', 1050, B.zMax, 0, 22);
  wallGeoms.push(extrudedBankStrip(puxiSouthLine, 1.4, 0.55, puxiTopY, puxiTopY + 0.82));
  copingGeoms.push(extrudedBankStrip(puxiSouthLine, 1.5, 0.45, puxiTopY + 0.82, puxiTopY + 0.96));

  // 2. 浦东全段防汛墙与亲水驳岸（陆家嘴至世博滨江贯通）
  const pudongLine = bankPolyline('pudong', B.zMin, B.zMax, 0, 18);
  const pudongTopY = PUDONG_LUJIAZUI.profile.bankY + 0.92; // +0.92 m（与 0~1.2m 缓坡自然衔接）
  // 折线沿 +Z 前进，左法线朝西（江心），右法线朝东（浦东陆侧）
  // 主挡墙 x 范围 [east - 0.95, east + 1.65]，厚度 2.6 m
  wallGeoms.push(extrudedBankStrip(pudongLine, 0.95, -1.65, footBottomY, pudongTopY));
  copingGeoms.push(extrudedBankStrip(pudongLine, 1.1, -1.8, pudongTopY, pudongTopY + 0.15));
  // 浦东亲水驳岸平台：x 范围 [east - 2.6, east - 0.8]
  apronGeoms.push(extrudedBankStrip(pudongLine, 2.6, 0.8, footBottomY, apronTopY));

  // 3. 苏州河南北两岸深灰色石砌驳岸（过外白渡桥后以平滑圆弧无缝汇入浦西防汛墙，消除河口北岸斜切尖角）
  for (const bank of ['creek-south', 'creek-north']) {
    const isSouth = bank === 'creek-south';
    const cornerZ = isSouth ? mouthSouthZ : mouthNorthZ;
    const endX = bankAt(cornerZ).west;
    const bendStartX = 82; // 外白渡桥东侧起弯，平滑切向接入黄浦江西岸防汛墙
    const pts = [];

    // 直线/微扩口段（桥西至桥东）
    for (let x = SUZHOU_CREEK.xFrom; x <= bendStartX; x += 10) {
      const clampedX = Math.min(x, SUZHOU_CREEK.mouthX);
      const hw = creekHalfWidthAt(clampedX);
      const bankOffset = x <= 56 ? 0.9 : 0.9 + 2.1 * Math.min(1, (x - 56) / (bendStartX - 56));
      const z = SUZHOU_CREEK.centerZ + (isSouth ? hw + bankOffset : -(hw + bankOffset));
      pts.push([x, z]);
    }

    // 河口转角平滑二次贝塞尔圆弧段（贴紧外沿完整包裹地形底角，消除水线小尖角）
    const p0 = pts[pts.length - 1];
    const p2 = [endX + 0.6, cornerZ];
    const p1 = [endX + 0.8, p0[1]];
    const arcSegs = 8;
    for (let k = 1; k <= arcSegs; k += 1) {
      const t = k / arcSegs;
      const omt = 1 - t;
      const ax = omt * omt * p0[0] + 2 * omt * t * p1[0] + t * t * p2[0];
      const az = omt * omt * p0[1] + 2 * omt * t * p1[1] + t * t * p2[1];
      pts.push([ax, az]);
    }

    // 沿 +X 前进时左法线朝南(+Z)，南岸左为陆侧、右为水侧；北岸相反
    const landOffset = isSouth ? 1.1 : -1.1;
    const waterOffset = isSouth ? -1.0 : 1.0;
    const topFn = (x, z) => {
      const g = heightAt(x, z);
      return Math.max(waterY + 1.5, Math.min(g + 0.24, puxiTopY));
    };
    wallGeoms.push(extrudedBankStrip(pts, landOffset, waterOffset, footBottomY, topFn));
    copingGeoms.push(
      extrudedBankStrip(
        pts,
        isSouth ? 1.2 : -1.2,
        isSouth ? -1.1 : 1.1,
        topFn,
        (x, z) => topFn(x, z) + 0.14,
      ),
    );

    // 水线湿润亲水护脚：转角末端止于内收点，与浦西护脚自然衔接无外挑尖角
    const apronPts = pts.slice(0, pts.length - 1);
    const apronA = isSouth ? -0.85 : 0.85;
    const apronB = isSouth ? -2.0 : 2.0;
    apronGeoms.push(extrudedBankStrip(apronPts, apronA, apronB, footBottomY, apronTopY - 0.1));
  }

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x4b4f54,
    roughness: 0.88,
    metalness: 0.05,
  });
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x353a3e,
    roughness: 0.72,
    metalness: 0.08,
  });
  const copingMat = new THREE.MeshStandardMaterial({
    color: 0x5c6064,
    roughness: 0.82,
    metalness: 0.06,
  });

  const addMerged = (geoms, mat, name) => {
    const valid = geoms.filter(Boolean);
    if (!valid.length) return;
    const merged = mergeGeometries(valid, false);
    for (const g of valid) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  addMerged(wallGeoms, wallMat, 'FloodwallBody');
  addMerged(apronGeoms, apronMat, 'WaterfrontApron');
  addMerged(copingGeoms, copingMat, 'FloodwallCoping');

  // 4. 外滩核心段亲水观景平台细部（观景挑台外扩弧段 / 上堤阶梯 / 立体花墙 / 花岗岩柱头与复古铁艺栏杆 / 复古路灯）
  group.add(buildBundPromenadeDetails(wallMat, apronMat, copingMat));

  return group;
}

/* -------------------------------------------------------------------------- */
/* 3b. 外滩亲水观景平台细部（对照 03_外滩亲水观景平台实拍）                      */
/* -------------------------------------------------------------------------- */

const BUND_VIEWING_ARCS = [
  { zCenter: -342, halfLen: 32, bulge: 6.4 }, // 怡和/格林邮船对岸挑台
  { zCenter: -200, halfLen: 42, bulge: 7.4 }, // 陈毅广场/和平饭店/南京东路主挑台
  { zCenter: -58, halfLen: 30, bulge: 6.2 },  // 交通/台湾银行对岸挑台
  { zCenter: 48, halfLen: 42, bulge: 7.2 },   // 海关大楼/汇丰银行主挑台
  { zCenter: 222, halfLen: 38, bulge: 6.6 },  // 外滩金融广场/招商局/亚细亚挑台
];

function promenadeOuterBulgeAt(z) {
  let b = 0;
  for (let i = 0; i < BUND_VIEWING_ARCS.length; i += 1) {
    const a = BUND_VIEWING_ARCS[i];
    const dz = Math.abs(z - a.zCenter);
    if (dz < a.halfLen) {
      const t = (z - (a.zCenter - a.halfLen)) / (a.halfLen * 2);
      const val = a.bulge * Math.pow(Math.sin(Math.PI * t), 0.62);
      if (val > b) b = val;
    }
  }
  return b;
}

function normalizeMergedGeo(raw, keepUv = false) {
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!keepUv && g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

function buildBundPromenadeDetails(wallMat, apronMat, copingMat) {
  const group = new THREE.Group();
  group.name = 'BundPromenadeDetails';

  const waterY = HUANGPU_RIVER.waterLevel; // -3.0
  const footBottomY = waterY - 1.4;
  const apronTopY = waterY + 0.68;
  const promY = PUXI_BUND.profile.promenadeY; // 1.4
  const deckTopY = promY + 0.11; // 1.51 m，微高于 1.48 m 主步道杜绝 Z-fighting

  const deckPavingGeoms = [];
  const darkBorderGeoms = [];
  const arcWallGeoms = [];
  const arcApronGeoms = [];
  const granitePierGeoms = [];
  const darkStairGeoms = [];
  const stairNosingGeoms = [];
  const ironRailGeoms = [];
  const flowerWallGeoms = [];
  const lampPostGeoms = [];
  const lampGlobeGeoms = [];

  const pushBox = (arr, w, h, d, x, y, z, rotY = 0, keepUv = false) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    arr.push(normalizeMergedGeo(g, keepUv));
  };

  /* ---- 1. 五处外扩弧段观景挑台（带双色花岗岩顶面铺装、深灰边框、悬挑墙身与涉水承台） ---- */
  for (const arc of BUND_VIEWING_ARCS) {
    const segs = 22;
    const z0 = arc.zCenter - arc.halfLen;
    const z1 = arc.zCenter + arc.halfLen;
    const innerPts = [];
    const outerPts = [];
    const outerLine = [];

    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const z = z0 + (z1 - z0) * t;
      const west = bankAt(z).west;
      const bulge = arc.bulge * Math.pow(Math.sin(Math.PI * t), 0.62);
      innerPts.push([west - 2.6, z]);
      outerPts.push([west + bulge, z]);
      outerLine.push([west + bulge, z]);
    }

    // 1a. 挑台顶面铺装网格（世界米制 UV 复用双色花岗岩铺装贴图，法线朝 +Y）
    const pos = [];
    const uv = [];
    for (let i = 0; i < segs; i += 1) {
      const [ax, az] = innerPts[i];
      const [bx, bz] = outerPts[i];
      const [cx, cz] = outerPts[i + 1];
      const [dx, dz] = innerPts[i + 1];
      // 三角形 (a, d, c) 与 (a, c, b) 法线朝 +Y
      pos.push(
        ax, deckTopY, az, dx, deckTopY, dz, cx, deckTopY, cz,
        ax, deckTopY, az, cx, deckTopY, cz, bx, deckTopY, bz,
      );
      uv.push(
        0.15, az / 24, 0.15, dz / 24, 0.88, cz / 24,
        0.15, az / 24, 0.88, cz / 24, 0.88, bz / 24,
      );
    }
    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    topGeo.computeVertexNormals();
    deckPavingGeoms.push(topGeo);

    // 1b. 挑台外沿深炭灰石材镶边 + 实体挡墙体 + 水线涉水护脚
    const wallStrip = extrudedBankStrip(outerLine, 1.35, -0.45, footBottomY, deckTopY - 0.02);
    if (wallStrip) arcWallGeoms.push(normalizeMergedGeo(wallStrip, false));
    const copingStrip = extrudedBankStrip(outerLine, 1.5, -0.6, deckTopY - 0.02, deckTopY + 0.12);
    if (copingStrip) darkBorderGeoms.push(normalizeMergedGeo(copingStrip, false));
    const apronStrip = extrudedBankStrip(outerLine, -0.35, -2.0, footBottomY, apronTopY);
    if (apronStrip) arcApronGeoms.push(normalizeMergedGeo(apronStrip, false));

    // 1c. 挑台内部实心填筑底板（从江面下支撑起整个外扩平台，杜绝侧面仰视镂空）
    const midZ = arc.zCenter;
    const midWest = bankAt(midZ).west;
    pushBox(
      arcWallGeoms,
      arc.bulge + 1.8,
      deckTopY - footBottomY - 0.04,
      arc.halfLen * 1.36,
      midWest + arc.bulge * 0.42,
      (deckTopY + footBottomY) / 2 - 0.02,
      midZ,
      0,
      false,
    );
  }

  /* ---- 2. 外滩核心段连续临江护栏：低石基 + 花岗岩栏杆柱头 + 复古铁艺栏杆 + 复古路灯 ---- */
  const railZ0 = -470;
  const railZ1 = 410;
  const railPts = [];
  for (let z = railZ0; z <= railZ1 + 0.01; z += 3.2) {
    const zz = Math.min(z, railZ1);
    const x = bankAt(zz).west + promenadeOuterBulgeAt(zz) - 0.65;
    railPts.push([x, zz]);
  }

  // 2a. 连续低矮花岗岩栏杆底座石埂
  const plinthStrip = extrudedBankStrip(railPts, 0.34, -0.34, deckTopY - 0.05, deckTopY + 0.34);
  if (plinthStrip) granitePierGeoms.push(normalizeMergedGeo(plinthStrip, false));

  // 2b. 沿外曲线每隔 ~9.6 m 立一根花岗岩柱头（每 3 段一柱），柱间拉复古铁艺栏杆，隔柱顶立复古路灯
  const pierStep = 3; // 3 * 3.2 = 9.6 m
  const pierIndices = [];
  for (let i = 0; i < railPts.length; i += pierStep) pierIndices.push(i);
  if (pierIndices[pierIndices.length - 1] !== railPts.length - 1) {
    pierIndices.push(railPts.length - 1);
  }

  for (let k = 0; k < pierIndices.length; k += 1) {
    const idx = pierIndices[k];
    const [px, pz] = railPts[idx];
    const prev = railPts[Math.max(0, idx - 1)];
    const next = railPts[Math.min(railPts.length - 1, idx + 1)];
    const yaw = Math.atan2(next[0] - prev[0], next[1] - prev[1]);

    // 花岗岩栏杆柱墩（基座 + 刻槽柱身 + 挑檐柱头 + 矮方顶）
    pushBox(granitePierGeoms, 0.84, 0.24, 0.84, px, deckTopY + 0.12, pz, yaw, false);
    pushBox(granitePierGeoms, 0.68, 1.06, 0.68, px, deckTopY + 0.72, pz, yaw, false);
    pushBox(granitePierGeoms, 0.88, 0.16, 0.88, px, deckTopY + 1.32, pz, yaw, false);
    pushBox(granitePierGeoms, 0.62, 0.12, 0.62, px, deckTopY + 1.46, pz, yaw, false);

    // 隔柱顶立外滩标志性复古暗铁艺柱头路灯（对照 02_perspective.jpg 实拍）
    if (k % 2 === 1 && k < pierIndices.length - 1) {
      const baseLampY = deckTopY + 1.52;
      const post = new THREE.CylinderGeometry(0.09, 0.16, 3.85, 7);
      post.translate(px, baseLampY + 1.925, pz);
      lampPostGeoms.push(normalizeMergedGeo(post, false));

      const collar = new THREE.CylinderGeometry(0.24, 0.14, 0.28, 7);
      collar.translate(px, baseLampY + 3.88, pz);
      lampPostGeoms.push(normalizeMergedGeo(collar, false));

      const cap = new THREE.ConeGeometry(0.32, 0.34, 7);
      cap.translate(px, baseLampY + 4.56, pz);
      lampPostGeoms.push(normalizeMergedGeo(cap, false));

      const globe = new THREE.CylinderGeometry(0.22, 0.18, 0.56, 8);
      globe.translate(px, baseLampY + 4.18, pz);
      lampGlobeGeoms.push(normalizeMergedGeo(globe, false));
    }
  }

  // 2c. 柱间复古铁艺栏杆（上扶手 + 装饰中横杆 + 下横杆 + 等距竖/斜铁艺花格）
  for (let i = 0; i < railPts.length - 1; i += 1) {
    const [x0, z0] = railPts[i];
    const [x1, z1] = railPts[i + 1];
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    if (segLen < 0.2) continue;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const yaw = Math.atan2(x1 - x0, z1 - z0);

    // 上扶手、装饰横梁与下横梁
    pushBox(ironRailGeoms, 0.14, 0.09, segLen, mx, deckTopY + 1.18, mz, yaw, false);
    pushBox(ironRailGeoms, 0.08, 0.06, segLen, mx, deckTopY + 0.98, mz, yaw, false);
    pushBox(ironRailGeoms, 0.09, 0.07, segLen, mx, deckTopY + 0.42, mz, yaw, false);

    // 铁艺竖向栏杆立挺（每 ~0.85 m 一根）
    const bars = Math.max(2, Math.round(segLen / 0.85));
    for (let b = 1; b < bars; b += 1) {
      const f = b / bars;
      const bx = x0 + (x1 - x0) * f;
      const bz = z0 + (z1 - z0) * f;
      pushBox(ironRailGeoms, 0.06, 0.78, 0.06, bx, deckTopY + 0.8, bz, yaw, false);
    }
  }

  /* ---- 3. 西侧上堤大阶梯（6 处宽幅深炭灰花岗岩台阶）+ 立体花墙/花坛带 ---- */
  const stairZones = [
    [-412, -384], // 半岛酒店/北外滩口
    [-328, -296], // 怡和/横滨正金/中国银行口
    [-218, -176], // 南京东路/和平饭店/陈毅广场主上堤大阶梯
    [-86, -54],   // 交通/台湾银行口
    [24, 68],     // 海关大楼/汇丰银行主上堤大阶梯
    [206, 246],   // 外滩金融广场/招商局口
  ];

  const dTop = 28.0; // 接亲水观景平台西沿 (y = 1.48)
  const dBot = 39.4; // 接中山东一路人行道东沿 (y = 0.34)
  const stepCount = 6;
  const stepRun = (dBot - dTop) / stepCount;
  const yStairBot = PUXI_BUND.profile.roadY + 0.04;
  const yStairTop = deckTopY - 0.02;
  const totalRise = yStairTop - yStairBot;

  for (const [zs0, zs1] of stairZones) {
    const zMid = (zs0 + zs1) / 2;
    const stairW = zs1 - zs0;
    const west0 = bankAt(zs0).west;
    const west1 = bankAt(zs1).west;
    const westMid = bankAt(zMid).west;
    const yaw = Math.atan2(west1 - west0, zs1 - zs0);

    for (let s = 0; s < stepCount; s += 1) {
      const frac = (s + 1) / stepCount;
      const h = totalRise * frac;
      const dMid = dBot - (s + 0.5) * stepRun;
      const sx = westMid - dMid;
      // 深炭灰花岗岩阶梯主体（略埋入地坪 0.35 m 确保微坡零悬空）
      pushBox(
        darkStairGeoms,
        stepRun + 0.18,
        h + 0.35,
        stairW,
        sx,
        yStairBot - 0.35 + (h + 0.35) / 2,
        zMid,
        yaw,
        false,
      );
      // 阶梯前缘浅灰防滑踏步条（还原 02_perspective.jpg 明暗分明的踏步线条）
      pushBox(
        stairNosingGeoms,
        0.16,
        0.045,
        stairW - 0.2,
        sx - stepRun / 2 + 0.08,
        yStairBot + h + 0.015,
        zMid,
        yaw,
        false,
      );
    }

    // 台阶南北两侧花岗岩挡土护墙（Cheek Walls）
    for (const side of [-1, 1]) {
      const cz = zMid + side * (stairW / 2 + 0.45);
      const cw = bankAt(cz).west;
      pushBox(
        granitePierGeoms,
        dBot - dTop + 0.6,
        totalRise + 0.55,
        0.85,
        cw - (dTop + dBot) / 2,
        yStairBot - 0.25 + (totalRise + 0.55) / 2,
        cz,
        yaw,
        false,
      );
    }
  }

  // 台阶之间的立体花墙与花坛带（对照 01_overview.jpg 与 03_detail.jpg）
  const flowerSpans = [
    [-446, -416],
    [-380, -332],
    [-292, -222],
    [-172, -90],
    [-50, 20],
    [72, 202],
    [250, 360],
  ];
  for (const [fz0, fz1] of flowerSpans) {
    const zMid = (fz0 + fz1) / 2;
    const fLen = fz1 - fz0;
    const west0 = bankAt(fz0).west;
    const west1 = bankAt(fz1).west;
    const westMid = bankAt(zMid).west;
    const yaw = Math.atan2(west1 - west0, fz1 - fz0);

    // 阶梯挡土花坛石座（压顶 + 底座）
    pushBox(granitePierGeoms, 4.4, 0.32, fLen, westMid - 30.8, yStairBot + 0.16, zMid, yaw, false);
    pushBox(granitePierGeoms, 4.6, 0.22, fLen + 0.4, westMid - 30.8, deckTopY + 0.52, zMid, yaw, false);
    // 立体绿植花墙主体（带 UV 映射花墙贴图）
    pushBox(
      flowerWallGeoms,
      4.1,
      deckTopY + 0.42 - (yStairBot + 0.28),
      fLen - 0.4,
      westMid - 30.8,
      (deckTopY + 0.42 + yStairBot + 0.28) / 2,
      zMid,
      yaw,
      true,
    );
  }

  /* ---- 4. 按材质合批输出（整条外滩亲水观景平台细部仅增 ~10 个 Mesh） ---- */
  const addBatch = (geoms, mat, name, castShadow = true, receiveShadow = true) => {
    if (!geoms.length) return;
    const merged = mergeGeometries(geoms, false);
    for (const g of geoms) g.dispose();
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    group.add(mesh);
  };

  const arcPavingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getBundPromenadeTexture(),
    roughness: 0.86,
    metalness: 0.02,
  });
  const granitePierMat = new THREE.MeshStandardMaterial({
    color: 0xbcb5a6,
    roughness: 0.84,
    metalness: 0.03,
  });
  const darkStairMat = new THREE.MeshStandardMaterial({
    color: 0x4b4e52,
    roughness: 0.86,
    metalness: 0.04,
  });
  const stairNosingMat = new THREE.MeshStandardMaterial({
    color: 0xb8b4aa,
    roughness: 0.82,
    metalness: 0.02,
  });
  const ironRailMat = new THREE.MeshStandardMaterial({
    color: 0x262a2e,
    roughness: 0.52,
    metalness: 0.36,
  });
  const flowerWallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getBundFlowerWallTexture(),
    roughness: 0.92,
    metalness: 0,
  });
  const lampPostMat = new THREE.MeshStandardMaterial({
    color: 0x2b3035,
    roughness: 0.48,
    metalness: 0.42,
  });
  const lampGlobeMat = new THREE.MeshStandardMaterial({
    color: 0xf6f0dc,
    emissive: 0xffe4a8,
    emissiveIntensity: 0.25,
    roughness: 0.28,
    metalness: 0.08,
  });

  addBatch(deckPavingGeoms, arcPavingMat, 'BundViewingArcPaving', false, true);
  addBatch(darkBorderGeoms, copingMat, 'BundViewingArcCoping', true, true);
  addBatch(arcWallGeoms, wallMat, 'BundViewingArcWalls', true, true);
  addBatch(arcApronGeoms, apronMat, 'BundViewingArcAprons', false, true);
  addBatch(granitePierGeoms, granitePierMat, 'BundGranitePiers', true, true);
  addBatch(ironRailGeoms, ironRailMat, 'BundIronRailings', true, true);
  addBatch(darkStairGeoms, darkStairMat, 'BundAscentStairs', true, true);
  addBatch(stairNosingGeoms, stairNosingMat, 'BundAscentStairNosings', false, true);
  addBatch(flowerWallGeoms, flowerWallMat, 'BundFlowerWalls', true, true);
  addBatch(lampPostGeoms, lampPostMat, 'BundPromenadeLampPosts', true, false);
  addBatch(lampGlobeGeoms, lampGlobeMat, 'BundPromenadeLampGlobes', false, false);

  return group;
}

/* -------------------------------------------------------------------------- */
/* 4. 对外主入口                                                               */
/* -------------------------------------------------------------------------- */

export function createWaterSystem({
  sunDirection = new THREE.Vector3(-0.48, 0.56, 0.67).normalize(),
  sunColor = 0xfff0d4,
  waterColor = 0x1c3f4c,
  distortionScale = 2.8,
  // 适中的法线波纹尺度：既保留自然江波起伏、打散过锐树冠镜面倒影，又不显碎噪
  waveScale = 0.95,
  flowSpeed = 0.36,
  anisotropy = 16,
  fog = true,
  excludeFromReflection = [],
} = {}) {
  const group = new THREE.Group();
  group.name = 'Water';

  const normalMap = createWaterNormalMap(512, anisotropy);
  const waterGeometry = buildCombinedWaterGeometry();

  const water = new Water(waterGeometry, {
    textureWidth: 512,
    textureHeight: 512,
    waterNormals: normalMap,
    sunDirection: sunDirection.clone().normalize(),
    sunColor,
    waterColor,
    distortionScale,
    fog,
  });

  // 新增夜景倒影增强 uniform（白昼均为 0，丝毫不改白昼已调优的深青蓝绿水面）
  water.material.uniforms.uNightReflectBoost = { value: 0.0 };
  water.material.uniforms.uShoreGlowStrength = { value: 0.0 };

  // 微调 Water.js 片段着色器：
  // - 白昼（uNightReflectBoost=0）：基础反射率 0.06、最大反射混合度 0.56，去除「水银镜面/泛白」观感；
  // - 夜景（uNightReflectBoost=1）：抬升反射混合度（0.24~0.84）并提亮两岸真实灯光倒影，
  //   叠加微弱的金色与蓝白色碎波霓虹反光，让黄浦江不再是一条死黑色带。
  water.material.fragmentShader = water.material.fragmentShader
    .replace(
      'uniform vec3 waterColor;',
      'uniform vec3 waterColor;\nuniform float uNightReflectBoost;\nuniform float uShoreGlowStrength;',
    )
    .replace('float rf0 = 0.3;', 'float rf0 = mix( 0.06, 0.24, uNightReflectBoost );')
    .replace(
      'float reflectance = rf0 + ( 1.0 - rf0 ) * pow( ( 1.0 - theta ), 5.0 );',
      'float maxRefl = mix( 0.56, 0.84, uNightReflectBoost );\n\t\tfloat reflPow = mix( 4.0, 2.35, uNightReflectBoost );\n\t\tfloat reflectance = clamp( rf0 + ( maxRefl - rf0 ) * pow( ( 1.0 - theta ), reflPow ), rf0, maxRefl );',
    )
    .replace(
      'vec3 albedo = mix( ( sunColor * diffuseLight * 0.3 + scatter ) * getShadowMask(), ( vec3( 0.1 ) + reflectionSample * 0.9 + reflectionSample * specularLight ), reflectance);',
      `vec3 reflBoost = reflectionSample * mix( 0.84, 1.78, uNightReflectBoost );
      vec3 nightWaveShimmer = vec3( 0.0 );
      if ( uShoreGlowStrength > 0.001 ) {
        float waveSpark = pow( clamp( abs( surfaceNormal.x ) * 1.55 + abs( surfaceNormal.z ) * 1.2, 0.0, 1.0 ), 1.45 );
        float colorBand = 0.5 + 0.5 * sin( worldPosition.z * 0.0042 + surfaceNormal.x * 5.2 );
        vec3 warmGold = vec3( 0.56, 0.36, 0.13 );
        vec3 coolNeon = vec3( 0.18, 0.36, 0.58 );
        float shoreRipple = 0.54 + 0.46 * cos( worldPosition.x * 0.0052 - worldPosition.z * 0.0014 );
        nightWaveShimmer = mix( coolNeon, warmGold, colorBand ) * waveSpark * shoreRipple * uShoreGlowStrength * 0.78;
      }
      vec3 albedo = mix( ( sunColor * diffuseLight * 0.24 + scatter * 1.15 ), ( reflBoost + reflectionSample * specularLight * 0.72 ), reflectance ) + nightWaveShimmer;`,
    );
  water.material.needsUpdate = true;

  water.name = 'HuangpuSurface';
  water.rotation.x = -Math.PI / 2;
  water.position.y = HUANGPU_RIVER.waterLevel;
  water.material.uniforms['size'].value = waveScale;
  // 关闭水面阴影接收，避免南浦大桥桥下在斜射阴影贴图下出现大块黑色噪点，保留纯粹平面镜面与倒影
  water.receiveShadow = false;
  water.castShadow = false;

  // 在江面平面反射渲染 pass 中隐藏悬浮标签等非物理对象，避免水面出现倒置文字牌
  let reflectionExclusions = excludeFromReflection.filter(Boolean);
  const baseOnBeforeRender = water.onBeforeRender;
  water.onBeforeRender = function patchedOnBeforeRender(renderer, scene, camera, geometry, material, renderGroup) {
    if (reflectionExclusions.length === 0) {
      baseOnBeforeRender.call(this, renderer, scene, camera, geometry, material, renderGroup);
      return;
    }
    const prevVisibility = reflectionExclusions.map((obj) => obj.visible);
    for (const obj of reflectionExclusions) obj.visible = false;
    try {
      baseOnBeforeRender.call(this, renderer, scene, camera, geometry, material, renderGroup);
    } finally {
      for (let i = 0; i < reflectionExclusions.length; i += 1) {
        reflectionExclusions[i].visible = prevVisibility[i];
      }
    }
  };

  function setReflectionExclusions(objects) {
    reflectionExclusions = (objects || []).filter(Boolean);
  }

  const embankments = buildRiverEmbankments();

  group.add(water, embankments);

  function update(delta) {
    water.material.uniforms['time'].value += delta * flowSpeed;
  }

  function dispose() {
    water.geometry.dispose();
    water.material.dispose();
    normalMap.dispose();
    embankments.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
  }

  return {
    group,
    water,
    embankments,
    normalMap,
    setReflectionExclusions,
    update,
    dispose,
  };
}
