/**
 * 总沙盘地形 / 双水面（黄浦江 + 苏州河）/ 道路 / 滨江与滨河步道 / 绿地
 * ===========================================================================
 * 合并自 bund-terrain.js 与 waibaidu-terrain.js，并针对 7.55 km 西南弯道升级了
 * 严格定长单调扫掠列算法，保证任意 z 处三块扫掠带列数恒定、公共边顶点严格重合。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  HUANGPU_RIVER,
  SUZHOU_CREEK,
  PUXI_BUND,
  PUDONG_LUJIAZUI,
  ROADS,
  RIVERSIDE_PATHS,
  CITY_PARKS,
  SANDTABLE_BOUNDS,
} from '../config/bund-layout.js';
import {
  heightAt,
  bankAt,
  creekHalfWidthAt,
  buildStations,
  bankPolyline,
  creekPolyline,
  WAIBAIDU_CORRIDOR,
  sampleWaibaiduCorridor,
  sampleSuzhouApproach,
  lerp,
  smoothstep,
} from './bund-field.js';
import {
  getUrbanGroundTexture,
  getParkLawnTexture,
  getAsphaltRoadTexture,
  getPlainAsphaltTexture,
  getPlazaStoneTexture,
  getBundPromenadeTexture,
} from './cityContext.js';
import { WAIBAIDU_SPEC } from '../models/waibaidu-bridge.js';
import { WARM_PALETTE } from './daylightTheme.js';
import { parkBoundary, parkPoint, parkSize } from './parkPlan.js';

/* -------------------------------------------------------------------------- */
/* 定长单调列坐标（保证扫掠网格每行长度恒定，绝不出现越界或裂口）              */
/* -------------------------------------------------------------------------- */

/** 浦西近岸精确剖面偏移（20 点，west - 220 >= -760 > xMin=-820 恒成立） */
const PUXI_NEAR_OFFSETS = [
  220, 180, 145, 120, 102, 92, 86, 80, 72, 60, 48, 40, 36, 32, 28, 20, 12, 6, 2, 0,
];
const PUXI_INLAND_SEGMENTS = 14;

/** 浦东近岸精确剖面偏移（24 点，east + 420 <= 1164 < xMax=1580 恒成立） */
const PUDONG_NEAR_OFFSETS = [
  0, 2, 5, 8, 14, 22, 30, 38, 44, 50, 56, 66, 76, 86, 96, 108, 120, 140, 165, 200, 240, 290, 350, 420,
];
const PUDONG_INLAND_SEGMENTS = 14;

/** 河槽单侧偏移（11 点，全部 < min(width)/2 = 206 m，镜像 + 中心共 23 列恒定） */
const CHANNEL_HALF_OFFSETS = [0, 0.7, 1.6, 4, 10, 22, 45, 70, 100, 140, 185];

function puxiColumns(z) {
  const west = bankAt(z).west;
  const split = west - PUXI_NEAR_OFFSETS[0];
  const cols = [];
  for (let i = 0; i < PUXI_INLAND_SEGMENTS; i += 1) {
    const t = i / PUXI_INLAND_SEGMENTS;
    cols.push(SANDTABLE_BOUNDS.xMin + (split - SANDTABLE_BOUNDS.xMin) * t);
  }
  for (const d of PUXI_NEAR_OFFSETS) cols.push(west - d);
  return cols;
}

function pudongColumns(z) {
  const east = bankAt(z).east;
  const cols = [];
  for (const u of PUDONG_NEAR_OFFSETS) cols.push(east + u);
  const split = east + PUDONG_NEAR_OFFSETS[PUDONG_NEAR_OFFSETS.length - 1];
  for (let i = 1; i <= PUDONG_INLAND_SEGMENTS; i += 1) {
    const t = i / PUDONG_INLAND_SEGMENTS;
    cols.push(split + (SANDTABLE_BOUNDS.xMax - split) * t);
  }
  return cols;
}

function channelColumns(z) {
  const { west, width } = bankAt(z);
  const cols = [];
  for (const u of CHANNEL_HALF_OFFSETS) cols.push(west + u);
  cols.push(west + width / 2);
  for (let i = CHANNEL_HALF_OFFSETS.length - 1; i >= 0; i -= 1) {
    cols.push(west + width - CHANNEL_HALF_OFFSETS[i]);
  }
  return cols;
}

/* -------------------------------------------------------------------------- */
/* 扫掠条带                                                                    */
/* -------------------------------------------------------------------------- */

function sweep(stations, columnsAt, yFn, uvScale = 160) {
  const nS = stations.length;
  const cols = stations.map(columnsAt);
  const nC = cols[0].length;

  const position = new Float32Array(nS * nC * 3);
  const uv = new Float32Array(nS * nC * 2);
  for (let j = 0; j < nS; j += 1) {
    const z = stations[j];
    const list = cols[j];
    for (let i = 0; i < nC; i += 1) {
      const x = list[i];
      const o = (j * nC + i) * 3;
      position[o] = x;
      position[o + 1] = yFn(x, z);
      position[o + 2] = z;

      const uo = (j * nC + i) * 2;
      uv[uo] = x / uvScale;
      uv[uo + 1] = z / uvScale;
    }
  }

  const index = [];
  for (let j = 0; j < nS - 1; j += 1) {
    for (let i = 0; i < nC - 1; i += 1) {
      const a = j * nC + i;
      const b = a + 1;
      const c = a + nC + 1;
      const d = a + nC;
      // 两个三角形共用对角线 a–c，绕序法线朝 +Y
      index.push(a, c, b, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, vertexCount: nS * nC, triangleCount: index.length / 3 };
}

/* -------------------------------------------------------------------------- */
/* 地形与顶点着色                                                              */
/* -------------------------------------------------------------------------- */

function insideShoal(x, z) {
  const s = SUZHOU_CREEK.shoal;
  const nx = (x - s.center[0]) / s.radius[0];
  const nz = (z - s.center[1]) / s.radius[1];
  return nx * nx + nz * nz < 1;
}

function colorizeByHeight(geometry, { land, bed, wet, shoal, bank, isShoal }) {
  const pos = geometry.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > HUANGPU_RIVER.waterLevel + 0.05) {
      c.setHex(isShoal && isShoal(x, z) ? shoal : (bank ?? land));
    } else if (y > HUANGPU_RIVER.waterLevel - 1.0) {
      c.setHex(wet);
    } else {
      c.setHex(bed);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export function buildTerrain() {
  const group = new THREE.Group();
  group.name = 'Terrain';
  const stations = buildStations(18);
  const stats = { stations: stations.length, vertices: 0, triangles: 0, meshes: 0 };

  const puxiMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getUrbanGroundTexture('puxi'),
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
  });
  const pudongMaterial = new THREE.MeshStandardMaterial({
    color: WARM_PALETTE.ground.pudongTint,
    map: getUrbanGroundTexture('pudong'),
    roughness: 0.95,
    metalness: 0,
  });
  const bedMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });

  const puxi = sweep(stations, puxiColumns, heightAt, 160);
  colorizeByHeight(puxi.geometry, {
    land: 0xf6f1e7,
    bed: HUANGPU_RIVER.bed.color,
    wet: HUANGPU_RIVER.bed.wetColor,
    shoal: 0xeee7d8,
  });
  const puxiMesh = new THREE.Mesh(puxi.geometry, puxiMaterial);
  puxiMesh.name = 'PuxiFlatland';
  group.add(puxiMesh);

  const bed = sweep(stations, channelColumns, heightAt);
  colorizeByHeight(bed.geometry, {
    land: HUANGPU_RIVER.bed.color,
    bed: HUANGPU_RIVER.bed.color,
    wet: HUANGPU_RIVER.bed.wetColor,
    shoal: HUANGPU_RIVER.bed.shoalColor,
    bank: 0x9e9788,
    isShoal: insideShoal,
  });
  const bedMesh = new THREE.Mesh(bed.geometry, bedMaterial);
  bedMesh.name = 'RiverChannel';
  group.add(bedMesh);

  const pudong = sweep(stations, pudongColumns, heightAt);
  const pudongMesh = new THREE.Mesh(pudong.geometry, pudongMaterial);
  pudongMesh.name = 'PudongSlope';
  group.add(pudongMesh);

  for (const part of [puxi, bed, pudong]) {
    stats.vertices += part.vertexCount;
    stats.triangles += part.triangleCount;
    stats.meshes += 1;
  }

  const base = buildBaseSlab();
  const fascia = buildEdgeFascia();
  group.add(base, fascia);
  for (const node of [base, fascia]) {
    node.traverse((child) => {
      if (child.isMesh) stats.meshes += 1;
    });
  }

  return { group, stats };
}

function buildBaseSlab() {
  const padX = 460;
  const padZ = 180;
  const width = SANDTABLE_BOUNDS.xMax - SANDTABLE_BOUNDS.xMin + padX * 2;
  const depth = SANDTABLE_BOUNDS.zMax - SANDTABLE_BOUNDS.zMin + padZ * 2;
  const cx = (SANDTABLE_BOUNDS.xMin + SANDTABLE_BOUNDS.xMax) / 2;
  const cz = (SANDTABLE_BOUNDS.zMin + SANDTABLE_BOUNDS.zMax) / 2;

  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(width, 6, depth),
    new THREE.MeshStandardMaterial({ color: WARM_PALETTE.stone.slab, roughness: 0.95, metalness: 0 }),
  );
  slab.position.set(cx, -15.4, cz);
  slab.name = 'BaseSlab';

  const rimMat = new THREE.MeshStandardMaterial({ color: WARM_PALETTE.stone.rim, roughness: 0.94, metalness: 0 });
  const rimH = 0.65;
  const rimW = 20;
  const rimY = -12.4 + rimH / 2;
  const rimGroup = new THREE.Group();
  rimGroup.name = 'BaseRim';
  const strips = [
    [width + rimW * 2, rimW, cx, cz - depth / 2 - rimW / 2],
    [width + rimW * 2, rimW, cx, cz + depth / 2 + rimW / 2],
    [rimW, depth, cx - width / 2 - rimW / 2, cz],
    [rimW, depth, cx + width / 2 + rimW / 2, cz],
  ];
  for (const [w, d, x, z] of strips) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, rimH, d), rimMat);
    mesh.position.set(x, rimY, z);
    rimGroup.add(mesh);
  }

  const group = new THREE.Group();
  group.add(slab, rimGroup);
  group.name = 'Base';
  return group;
}

function buildEdgeFascia() {
  const group = new THREE.Group();
  group.name = 'EdgeFascia';
  const B = SANDTABLE_BOUNDS;
  const bottom = -12.4;
  const step = 40;

  const material = new THREE.MeshStandardMaterial({
    color: WARM_PALETTE.stone.fascia,
    roughness: 0.96,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  const strips = [
    { fixed: 'x', at: B.xMin, from: B.zMin, to: B.zMax },
    { fixed: 'x', at: B.xMax, from: B.zMin, to: B.zMax },
    { fixed: 'z', at: B.zMin, from: B.xMin, to: B.xMax },
    { fixed: 'z', at: B.zMax, from: B.xMin, to: B.xMax },
  ];

  for (const strip of strips) {
    const pts = [];
    for (let t = strip.from; t <= strip.to + 1e-6; t += step) pts.push(t);
    if (pts[pts.length - 1] < strip.to) pts.push(strip.to);

    const position = new Float32Array(pts.length * 2 * 3);
    pts.forEach((t, i) => {
      const x = strip.fixed === 'x' ? strip.at : t;
      const z = strip.fixed === 'x' ? t : strip.at;
      const y = heightAt(x, z);
      position.set([x, bottom, z], i * 6);
      position.set([x, y, z], i * 6 + 3);
    });

    const index = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `Fascia:${strip.fixed}${strip.at}`;
    group.add(mesh);
  }

  return group;
}

/* -------------------------------------------------------------------------- */
/* 双水面：黄浦江 + 苏州河                                                     */
/* -------------------------------------------------------------------------- */

export function buildWater() {
  const group = new THREE.Group();
  group.name = 'Water';

  const riverMaterial = new THREE.MeshStandardMaterial({
    color: HUANGPU_RIVER.surface.color,
    roughness: HUANGPU_RIVER.surface.roughness,
    metalness: HUANGPU_RIVER.surface.metalness,
    transparent: true,
    opacity: HUANGPU_RIVER.surface.opacity,
    depthWrite: true,
  });

  const river = sweep(
    buildStations(28),
    (z) => {
      const { west, east } = bankAt(z);
      return [west + 0.2, west + 30, (west + east) / 2, east - 30, east - 0.2];
    },
    () => HUANGPU_RIVER.waterLevel,
  );
  const riverMesh = new THREE.Mesh(river.geometry, riverMaterial);
  riverMesh.name = 'HuangpuSurface';
  group.add(riverMesh);

  // 苏州河独立水面（中心 z = SUZHOU_CREEK.centerZ = -600，比江面低 2 cm 避免 Z-fighting）
  const creekMaterial = new THREE.MeshStandardMaterial({
    color: SUZHOU_CREEK.surface.color,
    roughness: SUZHOU_CREEK.surface.roughness,
    metalness: SUZHOU_CREEK.surface.metalness,
    transparent: true,
    opacity: SUZHOU_CREEK.surface.opacity,
    depthWrite: true,
  });

  const xs = [];
  for (let x = SUZHOU_CREEK.xFrom; x <= SUZHOU_CREEK.mouthX + 4; x += 8) xs.push(x);
  if (xs[xs.length - 1] < SUZHOU_CREEK.mouthX + 4) xs.push(SUZHOU_CREEK.mouthX + 4);

  const fractions = [-1, -0.5, 0, 0.5, 1];
  const position = new Float32Array(xs.length * fractions.length * 3);
  xs.forEach((x, i) => {
    const hw = creekHalfWidthAt(Math.min(x, SUZHOU_CREEK.mouthX));
    fractions.forEach((f, j) => {
      const o = (i * fractions.length + j) * 3;
      position[o] = x;
      position[o + 1] = SUZHOU_CREEK.waterLevel;
      position[o + 2] = SUZHOU_CREEK.centerZ + f * hw;
    });
  });

  const index = [];
  const nC = fractions.length;
  for (let i = 0; i < xs.length - 1; i += 1) {
    for (let j = 0; j < nC - 1; j += 1) {
      const a = i * nC + j;
      const b = a + 1;
      const c = a + nC + 1;
      const d = a + nC;
      // 沿 X 扫掠绕序须反写为 (a,b,c)/(a,c,d)，法线才朝 +Y
      index.push(a, b, c, a, c, d);
    }
  }

  const creekGeometry = new THREE.BufferGeometry();
  creekGeometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  creekGeometry.setIndex(index);
  creekGeometry.computeVertexNormals();
  const creekMesh = new THREE.Mesh(creekGeometry, creekMaterial);
  creekMesh.name = 'SuzhouCreekSurface';
  group.add(creekMesh);

  return group;
}

/* -------------------------------------------------------------------------- */
/* 带状面与矮墙                                                                */
/* -------------------------------------------------------------------------- */

function ribbonGeometry(points, width, yFn, lift, vTileMeters = 24) {
  const n = points.length;
  const half = width / 2;
  const position = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  let accumLen = 0;

  for (let i = 0; i < n; i += 1) {
    const p = points[i];
    if (i > 0) {
      accumLen += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]);
    }
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;

    for (let s = 0; s < 2; s += 1) {
      const sign = s === 0 ? -1 : 1;
      const x = p[0] + nx * half * sign;
      const z = p[1] + nz * half * sign;
      const o = (i * 2 + s) * 3;
      position[o] = x;
      position[o + 1] = yFn(x, z) + lift;
      position[o + 2] = z;

      const uo = (i * 2 + s) * 2;
      uv[uo] = s;
      uv[uo + 1] = accumLen / vTileMeters;
    }
  }

  const index = [];
  for (let i = 0; i < n - 1; i += 1) {
    const a = i * 2;
    index.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, triangles: index.length / 3 };
}

function wallGeometry(points, thickness, baseYFn, height) {
  const n = points.length;
  const half = thickness / 2;
  const position = new Float32Array(n * 4 * 3);

  for (let i = 0; i < n; i += 1) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;
    const y0 = baseYFn(p[0], p[1]);
    const y1 = y0 + height;
    const corners = [
      [p[0] - nx * half, y0, p[1] - nz * half],
      [p[0] + nx * half, y0, p[1] + nz * half],
      [p[0] + nx * half, y1, p[1] + nz * half],
      [p[0] - nx * half, y1, p[1] - nz * half],
    ];
    corners.forEach((c, k) => {
      const o = (i * 4 + k) * 3;
      position[o] = c[0];
      position[o + 1] = c[1];
      position[o + 2] = c[2];
    });
  }

  const index = [];
  for (let i = 0; i < n - 1; i += 1) {
    const b = i * 4;
    const e = (i + 1) * 4;
    index.push(b + 0, b + 3, e + 3, b + 0, e + 3, e + 0);
    index.push(b + 1, e + 1, e + 2, b + 1, e + 2, b + 2);
    index.push(b + 3, b + 2, e + 2, b + 3, e + 2, e + 3);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, triangles: index.length / 3 };
}

/* -------------------------------------------------------------------------- */
/* 道路                                                                        */
/* -------------------------------------------------------------------------- */

function subdividePolyline(points, maxStep = 24) {
  const out = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const segs = Math.max(1, Math.ceil(len / maxStep));
    for (let s = 0; s < segs; s += 1) {
      const t = s / segs;
      out.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
    }
  }
  out.push([...points[points.length - 1]]);
  return out;
}

function roadPoints(road) {
  if (road.kind === 'bankOffset') {
    return bankPolyline(road.bank, road.zFrom, road.zTo, road.offset, 16);
  }
  if (road.kind === 'creekOffset') {
    return creekPolyline(road.bank, road.xFrom, road.xTo, road.offset, 14);
  }
  if (road.kind === 'polyline') {
    return subdividePolyline(road.points, 24);
  }
  if (road.kind === 'ring') {
    const [cx, cz] = road.center;
    const pts = [];
    const segments = 96;
    for (let i = 0; i <= segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * road.radius, cz + Math.sin(a) * road.radius]);
    }
    return pts;
  }
  return [];
}

/* -------------------------------------------------------------------------- */
/* 外白渡桥南北梯形渐缩段 + 圆角 T 字路口广场 + 桥内外连续对齐车道标线         */
/* -------------------------------------------------------------------------- */

/**
 * 变宽沥青带状网格（统一世界米制 UV，自动校验绕序确保法线朝 +Y）
 * @param {Array<{ax:number, az:number, bx:number, bz:number}>} rows
 */
function variableStripGeometry(rows, lift = 0.14, uvScale = 20) {
  const n = rows.length;
  const position = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);

  for (let i = 0; i < n; i += 1) {
    const r = rows[i];
    const o0 = i * 6;
    position[o0 + 0] = r.ax;
    position[o0 + 1] = heightAt(r.ax, r.az) + lift;
    position[o0 + 2] = r.az;
    position[o0 + 3] = r.bx;
    position[o0 + 4] = heightAt(r.bx, r.bz) + lift;
    position[o0 + 5] = r.bz;

    const uo = i * 4;
    uv[uo + 0] = r.ax / uvScale;
    uv[uo + 1] = r.az / uvScale;
    uv[uo + 2] = r.bx / uvScale;
    uv[uo + 3] = r.bz / uvScale;
  }

  // 检测首段叉积 Y 分量，确保顶面法线恒朝 +Y
  let flip = false;
  if (n >= 2) {
    const r0 = rows[0];
    const r1 = rows[1];
    const e1x = r0.bx - r0.ax;
    const e1z = r0.bz - r0.az;
    const e2x = r1.ax - r0.ax;
    const e2z = r1.az - r0.az;
    // (e1 x e2).y = e1z * e2x - e1x * e2z
    if (e1z * e2x - e1x * e2z < 0) flip = true;
  }

  const index = [];
  for (let i = 0; i < n - 1; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 3;
    const d = a + 2;
    if (!flip) index.push(a, b, c, a, c, d);
    else index.push(a, c, b, a, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo.toNonIndexed();
}

/** 沿任意折线生成贴地窄标线带（法线朝 +Y） */
function markRibbonGeometry(pts, width, lift = 0.158) {
  if (pts.length < 2) return null;
  const half = width / 2;
  const rows = [];
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;
    rows.push({
      ax: p[0] - nx * half,
      az: p[1] - nz * half,
      bx: p[0] + nx * half,
      bz: p[1] + nz * half,
    });
  }
  return variableStripGeometry(rows, lift, 20);
}

/** 二次贝塞尔曲线采样点列 */
function sampleQuadBezier(p0, p1, p2, segs = 12) {
  const out = [];
  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const mt = 1 - t;
    out.push([
      mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0],
      mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1],
    ]);
  }
  return out;
}

/**
 * 由二维闭合轮廓 (x, z) 生成贴合地形的圆角沥青广场网格（世界米制 UV、法线朝 +Y）
 */
function buildPlazaPolygonGeometry(ptsXZ, lift = 0.14, uvScale = 20) {
  // Shape 位于 XY 平面，令 sx = x, sy = -z，则逆时针多边形旋转到 XZ 后法线朝 +Y
  const shape = new THREE.Shape();
  ptsXZ.forEach(([x, z], idx) => {
    if (idx === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();

  const raw = new THREE.ShapeGeometry(shape, 16).toNonIndexed();
  const pos = raw.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = -pos.getY(i);
    pos.setXYZ(i, x, heightAt(x, z) + lift, z);
    uv[i * 2] = x / uvScale;
    uv[i * 2 + 1] = z / uvScale;
  }
  raw.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  raw.computeVertexNormals();
  return raw;
}

/**
 * 沿任意中心折线按指定步长和周期切出白色虚线带（支持相位锁定至外白渡桥中心）
 */
function pushDashedLine(targetGeoms, pts, width, dashLen, period, phaseOffset = 0, lift = 0.158) {
  if (pts.length < 2) return;
  const cum = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cum.push(total);
  }
  if (total < 0.5) return;

  const sampleAt = (s) => {
    let lo = 0;
    let hi = cum.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(1e-5, cum[hi] - cum[lo]);
    const t = (s - cum[lo]) / segLen;
    return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t];
  };

  const dashHalf = dashLen / 2;
  const kMin = Math.floor((phaseOffset - dashHalf) / period) - 1;
  const kMax = Math.ceil((phaseOffset + total + dashHalf) / period) + 1;
  for (let k = kMin; k <= kMax; k += 1) {
    const center = k * period - phaseOffset;
    const s0 = Math.max(0, center - dashHalf);
    const s1 = Math.min(total, center + dashHalf);
    if (s1 - s0 < 0.35) continue;
    const steps = Math.max(2, Math.ceil((s1 - s0) / 1.5));
    const sub = [];
    for (let i = 0; i <= steps; i += 1) {
      sub.push(sampleAt(s0 + ((s1 - s0) * i) / steps));
    }
    const g = markRibbonGeometry(sub, width, lift);
    if (g) targetGeoms.push(g);
  }
}

/**
 * 构建外白渡桥南北两端全部过渡路面、圆角 T 字路口广场及连续对齐标线
 */
function buildWaibaiduRoadTransitions(group, stats) {
  const C = WAIBAIDU_CORRIDOR;
  const mSpec = WAIBAIDU_SPEC.markings;
  const asphaltLift = 0.14;
  const markLift = 0.158;

  const plainAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getPlainAsphaltTexture(),
    roughness: 0.9,
    metalness: 0.03,
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: WAIBAIDU_SPEC.colors.centerLine,
    roughness: 0.78,
    metalness: 0,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: WAIBAIDU_SPEC.colors.laneLine,
    roughness: 0.78,
    metalness: 0,
  });
  const curbEdgeMat = new THREE.MeshStandardMaterial({
    color: WARM_PALETTE.asphalt.curb,
    roughness: 0.9,
    metalness: 0.02,
  });

  const transitionAsphaltGeoms = [];
  const plazaAsphaltGeoms = [];
  const yellowGeoms = [];
  const whiteGeoms = [];
  const curbGeoms = [];

  /* ---- 1. 南端梯形渐缩路面（z = -415 → zPlazaSouthBot）+ 南桥头圆角 T 字路口广场 ---- */
  const zSouthMouthN = C.southJunctionZ - C.southSuzhouEndW / 2; // -536.0
  const zSouthMouthS = C.southJunctionZ + C.southSuzhouEndW / 2; // -520.0
  const zSouthPlazaTop = C.southApproachEndZ; // ≈ -538.68
  const zSouthPlazaBot = zSouthMouthS + 9.0; // -511.0（南圆角过渡终点）

  // 1a. 南端梯形渐缩带（避开人民英雄纪念塔，无缝衔接 z = -415 的 36 m 主干道与 z = -511 的圆角广场）
  const southTaperRows = [];
  const southSteps = 32;
  for (let i = 0; i <= southSteps; i += 1) {
    const z = lerp(C.southWideZ, zSouthPlazaBot, i / southSteps);
    const cs = sampleWaibaiduCorridor(z);
    southTaperRows.push({ ax: cs.leftX, az: z, bx: cs.rightX, bz: z });
  }
  transitionAsphaltGeoms.push(variableStripGeometry(southTaperRows, asphaltLift, 20));

  // 1b. 南苏州路东端弯曲过渡段（x = 12 → 54，平滑收束至 16 m 垂直进入南路口广场）
  const southSuzhouRows = [];
  const ssSteps = 18;
  for (let i = 0; i <= ssSteps; i += 1) {
    const x = lerp(C.southSuzhouStartX, C.southSuzhouEndX, i / ssSteps);
    const ss = sampleSuzhouApproach('south', x);
    southSuzhouRows.push({ ax: x, az: ss.northZ, bx: x, bz: ss.southZ });
  }
  transitionAsphaltGeoms.push(variableStripGeometry(southSuzhouRows, asphaltLift, 20));

  // 1c. 南桥头完整圆角沥青 T 字路口广场（消除折角缝隙，平滑连接桥南引桥、南苏州路与渐缩段）
  const csSTop = sampleWaibaiduCorridor(zSouthPlazaTop);
  const csSBot = sampleWaibaiduCorridor(zSouthPlazaBot);
  const southFilletN = sampleQuadBezier(
    [C.southSuzhouEndX, zSouthMouthN],
    [csSTop.leftX, zSouthMouthN],
    [csSTop.leftX, zSouthPlazaTop],
    10,
  );
  const southEastEdge = [];
  for (let i = 0; i <= 10; i += 1) {
    const z = lerp(zSouthPlazaTop, zSouthPlazaBot, i / 10);
    southEastEdge.push([sampleWaibaiduCorridor(z).rightX, z]);
  }
  const southFilletS = sampleQuadBezier(
    [csSBot.leftX, zSouthPlazaBot],
    [csSBot.leftX, zSouthMouthS],
    [C.southSuzhouEndX, zSouthMouthS],
    10,
  );
  const southPlazaPts = [...southFilletN, ...southEastEdge, ...southFilletS];
  plazaAsphaltGeoms.push(buildPlazaPolygonGeometry(southPlazaPts, asphaltLift, 20));

  /* ---- 2. 北端直行对中 + 50 m 平滑梯形过渡路面（zPlazaNorthTop → z = -726）+ 北桥头圆角 T 字路口广场 ---- */
  const zNorthMouthS = C.northJunctionZ + C.northSuzhouEndW / 2; // -671.0
  const zNorthMouthN = C.northJunctionZ - C.northSuzhouEndW / 2; // -685.0
  const zNorthPlazaBot = C.northApproachEndZ; // ≈ -661.32
  const zNorthStraightEnd = Math.min(zNorthPlazaBot, zNorthMouthS + 5.5); // -665.5（下桥先直行一段再平顺起弯分叉）
  const zNorthPlazaTop = zNorthMouthN - 8.0; // -693.0（北圆角过渡终点）

  // 2a. 北端梯形过渡带（从圆角路口广场北缘平滑展宽至 4 车道 22 m 东大名路）
  const northTaperRows = [];
  const northSteps = 22;
  for (let i = 0; i <= northSteps; i += 1) {
    const z = lerp(zNorthPlazaTop, C.northWideZ, i / northSteps);
    const cs = sampleWaibaiduCorridor(z);
    northTaperRows.push({ ax: cs.leftX, az: z, bx: cs.rightX, bz: z });
  }
  transitionAsphaltGeoms.push(variableStripGeometry(northTaperRows, asphaltLift, 20));

  // 2b. 北苏州路东端弯曲过渡段（x = 18 → 59，收紧外缘半径后平顺进入北路口广场）
  const northSuzhouRows = [];
  const nsSteps = 20;
  for (let i = 0; i <= nsSteps; i += 1) {
    const x = lerp(C.northSuzhouStartX, C.northSuzhouEndX, i / nsSteps);
    const ns = sampleSuzhouApproach('north', x);
    northSuzhouRows.push({ ax: x, az: ns.northZ, bx: x, bz: ns.southZ });
  }
  transitionAsphaltGeoms.push(variableStripGeometry(northSuzhouRows, asphaltLift, 20));

  // 2c. 北桥头完整圆角沥青 T 字路口广场（桥北出口先沿桥轴直行至 zNorthStraightEnd，再圆角分叉至北苏州路与东大名路）
  const csNBot = sampleWaibaiduCorridor(zNorthPlazaBot);
  const csNStraight = sampleWaibaiduCorridor(zNorthStraightEnd);
  const csNTop = sampleWaibaiduCorridor(zNorthPlazaTop);
  const northFilletS = [
    ...sampleQuadBezier(
      [C.northSuzhouEndX, zNorthMouthS],
      [csNStraight.leftX, zNorthMouthS],
      [csNStraight.leftX, zNorthStraightEnd],
      10,
    ),
    [csNBot.leftX, zNorthPlazaBot],
  ];
  const northEastEdge = [];
  for (let i = 0; i <= 12; i += 1) {
    const z = lerp(zNorthPlazaBot, zNorthPlazaTop, i / 12);
    northEastEdge.push([sampleWaibaiduCorridor(z).rightX, z]);
  }
  const northFilletN = sampleQuadBezier(
    [csNTop.leftX, zNorthPlazaTop],
    [csNTop.leftX, zNorthMouthN],
    [C.northSuzhouEndX, zNorthMouthN],
    10,
  );
  const northPlazaPts = [...northFilletS, ...northEastEdge, ...northFilletN];
  plazaAsphaltGeoms.push(buildPlazaPolygonGeometry(northPlazaPts, asphaltLift, 20));

  /* ---- 3. 桥内外连续对齐的车道标线（双黄中心实线 + 白色边缘实线 + 同相白色虚线 + 路口停止线） ---- */
  const cOff = mSpec.centerLineOffset;
  const cW = mSpec.centerLineWidth;
  const lOffBridge = mSpec.laneLineOffset;
  const lW = mSpec.laneLineWidth;
  const eW = mSpec.edgeLineWidth;
  const bridgeEdgeInset = C.bridgeRoadWidth / 2 - mSpec.edgeLineOffset; // 0.48 m

  // 3a. 南段全线中心双黄实线（线宽与间距由 36 m 主干道平顺收敛至桥内标准，毫米级对接）
  const southFullSteps = 44;
  for (const side of [-1, 1]) {
    const rows = [];
    for (let i = 0; i <= southFullSteps; i += 1) {
      const z = lerp(C.southWideZ, zSouthPlazaTop, i / southFullSteps);
      const cs = sampleWaibaiduCorridor(z);
      const wideT = smoothstep(C.southNarrowZ, C.southWideZ, z);
      const off = lerp(cOff, (C.southWideWidth * 4) / 512, wideT);
      const hw = lerp(cW / 2, (C.southWideWidth * 2) / 512, wideT);
      const cxLine = cs.cx + side * off;
      rows.push({ ax: cxLine - hw, az: z, bx: cxLine + hw, bz: z });
    }
    yellowGeoms.push(variableStripGeometry(rows, markLift, 20));
  }

  // 3b. 南段主直行车道白虚线（从 8 车道内侧虚线 ±3.96 m 平滑收敛到桥内 ±2.45 m，周期相位锁定至桥心）
  const southInnerWide = C.southWideWidth * 0.88 / 8; // 3.96 m
  const southPhaseAtBridge = (zSouthPlazaTop - C.bridgeAt[1]) / C.cosY; // 与桥内 localZ 对齐
  for (const side of [-1, 1]) {
    const ptsFromBridge = [];
    for (let i = 0; i <= southFullSteps; i += 1) {
      const z = lerp(zSouthPlazaTop, C.southWideZ, i / southFullSteps);
      const cs = sampleWaibaiduCorridor(z);
      const uTaper = smoothstep(C.southNarrowZ, C.southWideZ, z);
      const off = lerp(lOffBridge, southInnerWide, uTaper);
      ptsFromBridge.push([cs.cx + side * off, z]);
    }
    pushDashedLine(whiteGeoms, ptsFromBridge, lW, mSpec.dashLength, mSpec.dashPeriod, southPhaseAtBridge, markLift);
  }

  // 3c. 南段外侧并道白虚线（±7.92 m 与 ±11.88 m 在渐缩段优雅收口，绝不指向纪念塔）
  for (const [startOff, endZ, endOff] of [
    [southInnerWide * 2, -478, 5.2],
    [southInnerWide * 3, -448, 9.6],
  ]) {
    for (const side of [-1, 1]) {
      const pts = [];
      const steps = 16;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const z = lerp(C.southWideZ, endZ, t);
        const cs = sampleWaibaiduCorridor(z);
        const off = lerp(startOff, endOff, smoothstep(0, 1, t));
        const maxSafe = cs.width / 2 - 2.4;
        if (off > maxSafe) break;
        pts.push([cs.cx + side * off, z]);
      }
      if (pts.length >= 2) {
        pushDashedLine(whiteGeoms, pts, lW, mSpec.dashLength, mSpec.dashPeriod, 0, markLift);
      }
    }
  }

  // 3d. 南段东侧白实边线与浅灰路缘带（连续贯通至桥南东侧实边线）
  {
    const eastEdgeLine = [];
    const eastCurbRows = [];
    for (let i = 0; i <= southFullSteps; i += 1) {
      const z = lerp(C.southWideZ, zSouthPlazaTop, i / southFullSteps);
      const cs = sampleWaibaiduCorridor(z);
      const wideT = smoothstep(C.southNarrowZ, C.southWideZ, z);
      const edgeInset = lerp(bridgeEdgeInset, C.southWideWidth * 0.06, wideT);
      const curbW = lerp(0.28, C.southWideWidth * 0.039, wideT);
      eastEdgeLine.push([cs.rightX - edgeInset, z]);
      eastCurbRows.push({ ax: cs.rightX - curbW, az: z, bx: cs.rightX, bz: z });
    }
    whiteGeoms.push(markRibbonGeometry(eastEdgeLine, eW, markLift));
    curbGeoms.push(variableStripGeometry(eastCurbRows, asphaltLift + 0.008, 20));
  }

  // 3e. 南段西侧白实边线与浅灰路缘带（在路口处顺着圆角倒角曲线拐入南苏州路）
  {
    const westEdgeLine = [];
    const westCurbRows = [];
    for (let i = 0; i <= southSteps; i += 1) {
      const z = lerp(C.southWideZ, zSouthPlazaBot, i / southSteps);
      const cs = sampleWaibaiduCorridor(z);
      const wideT = smoothstep(C.southNarrowZ, C.southWideZ, z);
      const edgeInset = lerp(bridgeEdgeInset, C.southWideWidth * 0.06, wideT);
      const curbW = lerp(0.28, C.southWideWidth * 0.039, wideT);
      westEdgeLine.push([cs.leftX + edgeInset, z]);
      westCurbRows.push({ ax: cs.leftX, az: z, bx: cs.leftX + curbW, bz: z });
    }
    whiteGeoms.push(markRibbonGeometry(westEdgeLine, eW, markLift));
    curbGeoms.push(variableStripGeometry(westCurbRows, asphaltLift + 0.008, 20));

    // 南路口南北两个圆角外缘白实边线及平滑过渡浅灰路缘带
    const insetFilletS = sampleQuadBezier(
      [csSBot.leftX + 0.55, zSouthPlazaBot],
      [csSBot.leftX + 0.55, zSouthMouthS - 0.65],
      [C.southSuzhouEndX, zSouthMouthS - 0.65],
      10,
    );
    const insetFilletN = sampleQuadBezier(
      [C.southSuzhouEndX, zSouthMouthN + 0.65],
      [csSTop.leftX + bridgeEdgeInset, zSouthMouthN + 0.65],
      [csSTop.leftX + bridgeEdgeInset, zSouthPlazaTop],
      10,
    );
    whiteGeoms.push(markRibbonGeometry(insetFilletS, eW, markLift));
    whiteGeoms.push(markRibbonGeometry(insetFilletN, eW, markLift));
    curbGeoms.push(markRibbonGeometry(southFilletS, 0.36, asphaltLift + 0.008));
    curbGeoms.push(markRibbonGeometry(southFilletN, 0.34, asphaltLift + 0.008));
  }

  // 3f. 北段全线中心双黄实线（线宽与间距由桥内标准平顺展宽至 22 m 四车道东大名路）
  const northFullSteps = 32;
  for (const side of [-1, 1]) {
    const rows = [];
    for (let i = 0; i <= northFullSteps; i += 1) {
      const z = lerp(zNorthPlazaBot, C.northWideZ, i / northFullSteps);
      const cs = sampleWaibaiduCorridor(z);
      const wideT = smoothstep(C.northNarrowZ, C.northWideZ, z);
      const off = lerp(cOff, (C.northWideWidth * 4) / 512, wideT);
      const hw = lerp(cW / 2, (C.northWideWidth * 2) / 512, wideT);
      const cxLine = cs.cx + side * off;
      rows.push({ ax: cxLine - hw, az: z, bx: cxLine + hw, bz: z });
    }
    yellowGeoms.push(variableStripGeometry(rows, markLift, 20));
  }

  // 3g. 北段 4 车道白虚线（从桥内 ±2.45 m 经 42 m 梯形过渡平滑展宽至 4 车道东大名路 ±4.84 m，相位锁定桥心）
  const northLaneWide = (C.northWideWidth * 0.88) / 4; // 4.84 m
  const northPhaseAtBridge = (C.bridgeAt[1] - zNorthPlazaBot) / C.cosY;
  for (const side of [-1, 1]) {
    const ptsFromBridge = [];
    for (let i = 0; i <= northFullSteps; i += 1) {
      const z = lerp(zNorthPlazaBot, C.northWideZ, i / northFullSteps);
      const cs = sampleWaibaiduCorridor(z);
      const uTaper = smoothstep(C.northNarrowZ, C.northWideZ, z);
      const off = lerp(lOffBridge, northLaneWide, uTaper);
      ptsFromBridge.push([cs.cx + side * off, z]);
    }
    pushDashedLine(whiteGeoms, ptsFromBridge, lW, mSpec.dashLength, mSpec.dashPeriod, northPhaseAtBridge, markLift);
  }

  // 3h. 北段东侧与西侧白实边线及浅灰路缘带（在北路口处顺着圆角拐入北苏州路）
  {
    const eastEdgeLine = [];
    const eastCurbRows = [];
    for (let i = 0; i <= northFullSteps; i += 1) {
      const z = lerp(zNorthPlazaBot, C.northWideZ, i / northFullSteps);
      const cs = sampleWaibaiduCorridor(z);
      const wideT = smoothstep(C.northNarrowZ, C.northWideZ, z);
      const edgeInset = lerp(bridgeEdgeInset, C.northWideWidth * 0.06, wideT);
      const curbW = lerp(0.28, C.northWideWidth * 0.039, wideT);
      eastEdgeLine.push([cs.rightX - edgeInset, z]);
      eastCurbRows.push({ ax: cs.rightX - curbW, az: z, bx: cs.rightX, bz: z });
    }
    whiteGeoms.push(markRibbonGeometry(eastEdgeLine, eW, markLift));
    curbGeoms.push(variableStripGeometry(eastCurbRows, asphaltLift + 0.008, 20));

    const westEdgeLine = [];
    const westCurbRows = [];
    for (let i = 0; i <= northSteps; i += 1) {
      const z = lerp(zNorthPlazaTop, C.northWideZ, i / northSteps);
      const cs = sampleWaibaiduCorridor(z);
      const wideT = smoothstep(C.northNarrowZ, C.northWideZ, z);
      const edgeInset = lerp(bridgeEdgeInset, C.northWideWidth * 0.06, wideT);
      const curbW = lerp(0.28, C.northWideWidth * 0.039, wideT);
      westEdgeLine.push([cs.leftX + edgeInset, z]);
      westCurbRows.push({ ax: cs.leftX, az: z, bx: cs.leftX + curbW, bz: z });
    }
    whiteGeoms.push(markRibbonGeometry(westEdgeLine, eW, markLift));
    curbGeoms.push(variableStripGeometry(westCurbRows, asphaltLift + 0.008, 20));

    const insetFilletS = [
      ...sampleQuadBezier(
        [C.northSuzhouEndX, zNorthMouthS - 0.65],
        [csNStraight.leftX + bridgeEdgeInset, zNorthMouthS - 0.65],
        [csNStraight.leftX + bridgeEdgeInset, zNorthStraightEnd],
        10,
      ),
      [csNBot.leftX + bridgeEdgeInset, zNorthPlazaBot],
    ];
    const insetFilletN = sampleQuadBezier(
      [csNTop.leftX + 0.65, zNorthPlazaTop],
      [csNTop.leftX + 0.65, zNorthMouthN + 0.65],
      [C.northSuzhouEndX, zNorthMouthN + 0.65],
      10,
    );
    whiteGeoms.push(markRibbonGeometry(insetFilletS, eW, markLift));
    whiteGeoms.push(markRibbonGeometry(insetFilletN, eW, markLift));
    curbGeoms.push(markRibbonGeometry(northFilletS, 0.34, asphaltLift + 0.008));
    curbGeoms.push(markRibbonGeometry(northFilletN, 0.36, asphaltLift + 0.008));
  }

  // 3i. 南/北苏州路弯曲接入段标线（双黄中心线 + 4 车道白虚线 + 边线 + 路口停止线）
  for (const side of ['south', 'north']) {
    const isSouth = side === 'south';
    const x0 = isSouth ? C.southSuzhouStartX : C.northSuzhouStartX;
    const x1 = isSouth ? C.southSuzhouEndX : C.northSuzhouEndX;
    const steps = 18;

    // 中心双黄实线（在停止线前 1.2 m 整齐收口）
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= steps; i += 1) {
        const x = lerp(x0, x1 - 1.2, i / steps);
        const info = sampleSuzhouApproach(side, x);
        pts.push([x, info.cz + s * cOff]);
      }
      yellowGeoms.push(markRibbonGeometry(pts, cW, markLift));
    }

    // 4 车道同向白虚线
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= steps; i += 1) {
        const x = lerp(x0, x1 - 1.6, i / steps);
        const info = sampleSuzhouApproach(side, x);
        pts.push([x, info.cz + s * (info.width * 0.22)]);
      }
      pushDashedLine(whiteGeoms, pts, lW, mSpec.dashLength, mSpec.dashPeriod, 0, markLift);
    }

    // 两侧白实边线与浅灰路缘带
    for (const edge of ['north', 'south']) {
      const linePts = [];
      const curbRows = [];
      for (let i = 0; i <= steps; i += 1) {
        const x = lerp(x0, x1, i / steps);
        const info = sampleSuzhouApproach(side, x);
        const inset = lerp(info.width * 0.06, 0.65, smoothstep(0, 1, i / steps));
        const curbW = lerp(info.width * 0.039, 0.35, smoothstep(0, 1, i / steps));
        if (edge === 'north') {
          linePts.push([x, info.northZ + inset]);
          curbRows.push({ ax: x, az: info.northZ, bx: x, bz: info.northZ + curbW });
        } else {
          linePts.push([x, info.southZ - inset]);
          curbRows.push({ ax: x, az: info.southZ - curbW, bx: x, bz: info.southZ });
        }
      }
      whiteGeoms.push(markRibbonGeometry(linePts, eW, markLift));
      curbGeoms.push(variableStripGeometry(curbRows, asphaltLift + 0.008, 20));
    }

    // 路口白色停止线（位于口门处，清晰划分 T 字路口让行边界）
    const endInfo = sampleSuzhouApproach(side, x1);
    const stopPts = [
      [x1 - 0.6, endInfo.northZ + 0.85],
      [x1 - 0.6, endInfo.southZ - 0.85],
    ];
    whiteGeoms.push(markRibbonGeometry(stopPts, 0.42, markLift));
  }

  /* ---- 4. 按材质合并，严格控制 Draw Call（仅增 5 个 Mesh） ---- */
  const addMerged = (geoms, mat, name) => {
    const valid = geoms.filter(Boolean);
    if (!valid.length) return;
    const merged = mergeGeometries(valid, false);
    for (const g of valid) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    group.add(mesh);
    stats.triangles += Math.round(merged.getAttribute('position').count / 3);
  };

  addMerged(transitionAsphaltGeoms, plainAsphaltMat, 'RoadTransition:waibaidu-tapers');
  addMerged(plazaAsphaltGeoms, plainAsphaltMat, 'RoadPlaza:waibaidu-junctions');
  addMerged(curbGeoms, curbEdgeMat, 'RoadTransition:waibaidu-curbs');
  addMerged(yellowGeoms, yellowMat, 'RoadMark:waibaidu-yellow');
  addMerged(whiteGeoms, whiteMat, 'RoadMark:waibaidu-white');
}

/* -------------------------------------------------------------------------- */
/* 纵横主干道十字路口：纯色沥青路口方片 + 四向斑马线 / 停止线                    */
/* -------------------------------------------------------------------------- */

/**
 * 由「bankOffset 纵向干道 × 水平 polyline 横向干道」自动推导全部交叉口。
 * 同时识别道路端点接入的丁字口（arms 标记哪些方向真的有路），避免在无路的一侧画斑马线。
 */
function deriveRoadJunctions() {
  const ns = ROADS.list.filter((r) => r.kind === 'bankOffset' && (r.lanes ?? 0) > 0);
  const ew = ROADS.list.filter(
    (r) =>
      r.kind === 'polyline' &&
      (r.lanes ?? 0) > 0 &&
      r.points.length === 2 &&
      Math.abs(r.points[0][1] - r.points[1][1]) < 1,
  );
  const out = [];
  for (const v of ns) {
    for (const h of ew) {
      const z = h.points[0][1];
      // 纵向道路必须完整跨过横向道路宽度
      if (z < v.zFrom + h.width / 2 + 2 || z > v.zTo - h.width / 2 - 2) continue;
      const base = v.bank === 'puxi' ? bankAt(z).west : bankAt(z).east;
      const x = base + v.offset;
      const xa = Math.min(h.points[0][0], h.points[1][0]);
      const xb = Math.max(h.points[0][0], h.points[1][0]);
      // 两条道路走廊必须相交
      if (x + v.width / 2 < xa || x - v.width / 2 > xb) continue;
      // 外白渡桥南北桥头已有专属圆角 T 字广场与连续标线，不重复叠加
      if (z < 1000) continue;
      const arms = {
        n: z > v.zFrom + h.width / 2 + 6,
        s: z < v.zTo - h.width / 2 - 6,
        w: x > xa + v.width / 2 + 6,
        e: x < xb - v.width / 2 - 6,
      };
      if (Object.values(arms).filter(Boolean).length < 2) continue;
      out.push({ id: `${v.id}__${h.id}`, x, z, wZ: v.width, wX: h.width, arms });
    }
  }
  return out;
}

/** 矩形贴地带（世界米制 UV、法线朝 +Y） */
function rectStripGeometry(x0, z0, x1, z1, lift, uvScale = 20) {
  return variableStripGeometry(
    [
      { ax: x0, az: z0, bx: x1, bz: z0 },
      { ax: x0, az: z1, bx: x1, bz: z1 },
    ],
    lift,
    uvScale,
  );
}

function buildJunctionMarkings(group, stats) {
  const junctions = deriveRoadJunctions();
  if (!junctions.length) return;

  const capMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getPlainAsphaltTexture(),
    roughness: 0.9,
    metalness: 0.03,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: WAIBAIDU_SPEC.colors.laneLine,
    roughness: 0.8,
    metalness: 0,
  });

  const caps = [];
  const zebras = [];
  const stops = [];
  const CAP_LIFT = 0.16; // 道路面 0.14 + 0.02
  const MARK_LIFT = 0.178;

  const rect = (list, x0, z0, x1, z1, lift) => {
    if (x1 - x0 < 0.15 || z1 - z0 < 0.15) return;
    list.push(rectStripGeometry(x0, z0, x1, z1, lift));
  };

  for (const j of junctions) {
    const hx = j.wZ / 2; // 纵向道路半宽 → 路口方片的 x 半宽
    const hz = j.wX / 2; // 横向道路半宽 → 路口方片的 z 半宽
    // 1. 与路面同材质的纯色深灰沥青路口方片，干净盖住交叉穿透的车道虚线
    rect(caps, j.x - hx, j.z - hz, j.x + hx, j.z + hz, CAP_LIFT);

    const crossW = j.wZ - 4;
    const crossL = j.wX - 4;
    const stripeDepth = 5.0;
    const barCount = Math.max(5, Math.min(11, Math.round(j.wZ / 5.2)));
    const barCountZ = Math.max(5, Math.min(11, Math.round(j.wX / 5.2)));

    // 2. 存在道路的入口方向补白色斑马线 + 停止线（丁字口缺失的一侧不画）
    for (const side of [-1, 1]) {
      // 南北入口（沿 z 行进）→ 条纹沿 z 铺、沿 x 等距
      if (side < 0 ? j.arms.n : j.arms.s) {
        const z0 = side < 0 ? j.z - hz - 2.4 - stripeDepth : j.z + hz + 2.4;
        const z1 = z0 + stripeDepth;
        for (let k = 0; k < barCount; k += 1) {
          const cell = crossW / barCount;
          const sx = j.x - crossW / 2 + cell * (k + 0.14);
          rect(zebras, sx, z0, sx + cell * 0.72, z1, MARK_LIFT);
        }
        const sz0 = side < 0 ? j.z - hz - stripeDepth - 5.2 : j.z + hz + stripeDepth + 4.4;
        rect(stops, j.x - crossW / 2, sz0, j.x + crossW / 2, sz0 + 0.8, MARK_LIFT);
      }

      // 东西入口（沿 x 行进）→ 条纹沿 x 铺、沿 z 等距
      if (side < 0 ? j.arms.w : j.arms.e) {
        const x0 = side < 0 ? j.x - hx - 2.4 - stripeDepth : j.x + hx + 2.4;
        const x1 = x0 + stripeDepth;
        for (let k = 0; k < barCountZ; k += 1) {
          const cell = crossL / barCountZ;
          const sz = j.z - crossL / 2 + cell * (k + 0.14);
          rect(zebras, x0, sz, x1, sz + cell * 0.72, MARK_LIFT);
        }
        const sx0 = side < 0 ? j.x - hx - stripeDepth - 5.2 : j.x + hx + stripeDepth + 4.4;
        rect(stops, sx0, j.z - crossL / 2, sx0 + 0.8, j.z + crossL / 2, MARK_LIFT);
      }
    }
  }

  const addMerged = (geoms, mat, name) => {
    if (!geoms.length) return;
    const merged = mergeGeometries(geoms, false);
    for (const g of geoms) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    group.add(mesh);
    stats.triangles += merged.getAttribute('position').count / 3;
  };

  addMerged(caps, capMat, 'RoadPlaza:junction-caps');
  addMerged(zebras, whiteMat, 'RoadMark:junction-zebras');
  addMerged(stops, whiteMat, 'RoadMark:junction-stops');
  stats.junctions = junctions.length;
}

export function buildRoads() {
  const group = new THREE.Group();
  group.name = 'Roads';
  const stats = { count: 0, triangles: 0, length: 0 };

  const asphaltByLanes = new Map();
  function getAsphaltMat(lanes) {
    const key = lanes >= 8 ? 8 : lanes >= 6 ? 6 : 4;
    if (!asphaltByLanes.has(key)) {
      asphaltByLanes.set(
        key,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: getAsphaltRoadTexture(key),
          roughness: 0.9,
          metalness: 0.03,
        }),
      );
    }
    return asphaltByLanes.get(key);
  }

  const plazaStone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getPlazaStoneTexture(),
    roughness: 0.88,
    metalness: 0,
  });

  for (const road of ROADS.list) {
    const pts = roadPoints(road);
    if (pts.length < 2) continue;

    const isAxis = road.lanes === 0;
    const surface = ribbonGeometry(pts, road.width, heightAt, isAxis ? 0.08 : 0.14, isAxis ? 18 : 26);
    const mesh = new THREE.Mesh(surface.geometry, isAxis ? plazaStone : getAsphaltMat(road.lanes ?? 4));
    mesh.name = `Road:${road.id}`;
    group.add(mesh);

    let len = 0;
    for (let i = 1; i < pts.length; i += 1) {
      len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }

    stats.count += 1;
    stats.triangles += surface.triangles;
    stats.length += len;
  }

  buildWaibaiduRoadTransitions(group, stats);
  buildJunctionMarkings(group, stats);

  return { group, stats };
}

/* -------------------------------------------------------------------------- */
/* 滨江 / 滨河步道                                                             */
/* -------------------------------------------------------------------------- */

export function buildRiversidePaths() {
  const group = new THREE.Group();
  group.name = 'RiversidePaths';
  const stats = { count: 0, triangles: 0, parapetLength: 0 };

  for (const path of RIVERSIDE_PATHS) {
    const mid = (path.from + path.to) / 2;
    const width = Math.abs(path.to - path.from);
    const isCreek = path.bank === 'creek-south' || path.bank === 'creek-north';
    const pts = isCreek
      ? creekPolyline(path.bank, path.xFrom, path.xTo, mid, 12)
      : bankPolyline(path.bank, path.zFrom, path.zTo, mid, 14);

    const isBundMain = path.id === 'bund-promenade';
    const paving = ribbonGeometry(pts, width, heightAt, 0.08, isBundMain ? 24 : 24);
    const pavingMat = isBundMain
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: getBundPromenadeTexture(),
          roughness: 0.86,
          metalness: 0.02,
        })
      : new THREE.MeshStandardMaterial({ color: path.color, roughness: 0.9, metalness: 0 });
    const mesh = new THREE.Mesh(paving.geometry, pavingMat);
    mesh.name = `Path:${path.id}`;
    group.add(mesh);
    stats.triangles += paving.triangles;

    if (path.parapet) {
      // 外滩核心亲水观景平台段（z ∈ [-470, 410]）改由 water.js 细化为外扩弧段挑台 + 花岗岩柱头 + 复古铁艺栏杆
      const parapetSpans = isBundMain
        ? [
            [path.zFrom, -470],
            [410, path.zTo],
          ]
        : [[path.zFrom, path.zTo]];
      const parapetMat = new THREE.MeshStandardMaterial({
        color: path.parapet.color,
        roughness: 0.88,
        metalness: 0,
        side: THREE.DoubleSide,
      });

      if (isCreek) {
        const edge = creekPolyline(path.bank, path.xFrom, path.xTo, path.from, 12);
        const wall = wallGeometry(edge, path.parapet.thickness, heightAt, path.parapet.height);
        const wallMesh = new THREE.Mesh(wall.geometry, parapetMat);
        wallMesh.name = `Parapet:${path.id}`;
        group.add(wallMesh);
        stats.triangles += wall.triangles;
        stats.parapetLength += distanceOf(edge);
      } else {
        for (const [sz0, sz1] of parapetSpans) {
          if (sz1 - sz0 < 2) continue;
          const edge = bankPolyline(path.bank, sz0, sz1, path.from, 14);
          const wall = wallGeometry(edge, path.parapet.thickness, heightAt, path.parapet.height);
          const wallMesh = new THREE.Mesh(wall.geometry, parapetMat);
          wallMesh.name = `Parapet:${path.id}`;
          group.add(wallMesh);
          stats.triangles += wall.triangles;
          stats.parapetLength += distanceOf(edge);
        }
      }
    }

    stats.count += 1;
  }

  return { group, stats };
}

function distanceOf(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i += 1) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return len;
}

/* -------------------------------------------------------------------------- */
/* 绿地（世博片区采用贴合道路网格的圆角矩形街区公园 + 浅色园内步行小径）          */
/* -------------------------------------------------------------------------- */

/**
 * 构建圆角矩形边界点列（用于世博街区公园，消除生硬「绿圆饼」观感）
 */
function roundedRectBoundary(cx, cz, hx, hz, cornerR, segsPerCorner = 6) {
  const r = Math.min(cornerR, hx * 0.45, hz * 0.45);
  const corners = [
    [cx + hx - r, cz + hz - r, 0, Math.PI / 2],
    [cx - hx + r, cz + hz - r, Math.PI / 2, Math.PI],
    [cx - hx + r, cz - hz + r, Math.PI, Math.PI * 1.5],
    [cx + hx - r, cz - hz + r, Math.PI * 1.5, Math.PI * 2],
  ];
  const pts = [];
  for (const [ox, oz, a0, a1] of corners) {
    for (let i = 0; i <= segsPerCorner; i += 1) {
      const a = a0 + ((a1 - a0) * i) / segsPerCorner;
      pts.push([ox + Math.cos(a) * r, oz + Math.sin(a) * r]);
    }
  }
  return pts;
}

/**
 * 园区内部「子矩形」的圆角边界（归一化 u/v 区间 + 米制圆角半径），
 * 自动继承 bank 类公园的岸线弯曲，供中心小广场与景观水池使用。
 */
function parkSubBoundary(spec, u0, v0, u1, v1, cornerR, segsPerCorner = 4) {
  const { width: W, length: L } = parkSize(spec);
  const r = Math.min(cornerR, ((u1 - u0) * W) / 2.1, ((v1 - v0) * L) / 2.1);
  const ru = r / W;
  const rv = r / L;
  const cu0 = u0 + ru;
  const cu1 = u1 - ru;
  const cv0 = v0 + rv;
  const cv1 = v1 - rv;
  const corners = [
    [cu1, cv1, 0, Math.PI / 2],
    [cu0, cv1, Math.PI / 2, Math.PI],
    [cu0, cv0, Math.PI, Math.PI * 1.5],
    [cu1, cv0, Math.PI * 1.5, Math.PI * 2],
  ];
  const pts = [];
  for (const [cu, cv, a0, a1] of corners) {
    for (let i = 0; i <= segsPerCorner; i += 1) {
      const a = a0 + ((a1 - a0) * i) / segsPerCorner;
      pts.push(parkPoint(spec, cu + Math.cos(a) * ru, cv + Math.sin(a) * rv));
    }
  }
  return pts;
}

/**
 * 由闭合二维轮廓生成贴合地形的同心环网格（含世界米制 UV）
 */
function buildPatchFromBoundary(cx, cz, boundaryPts, rings = 6, lift = 0.05) {
  const segments = boundaryPts.length;
  const position = [];
  const uv = [];
  const index = [];
  const push = (x, z) => {
    position.push(x, heightAt(x, z) + lift, z);
    uv.push(x / 42, z / 42);
    return position.length / 3 - 1;
  };
  const centerIdx = push(cx, cz);

  const ringStart = [];
  for (let r = 1; r <= rings; r += 1) {
    ringStart.push(position.length / 3);
    const k = r / rings;
    for (let s = 0; s < segments; s += 1) {
      const [bx, bz] = boundaryPts[s];
      push(cx + (bx - cx) * k, cz + (bz - cz) * k);
    }
  }

  for (let s = 0; s < segments; s += 1) {
    const n = (s + 1) % segments;
    index.push(centerIdx, ringStart[0] + n, ringStart[0] + s);
  }
  for (let r = 1; r < rings; r += 1) {
    for (let s = 0; s < segments; s += 1) {
      const n = (s + 1) % segments;
      const a = ringStart[r - 1] + s;
      const b = ringStart[r - 1] + n;
      const c = ringStart[r] + n;
      const d = ringStart[r] + s;
      index.push(a, b, c, a, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 沿黄浦江岸线样条生成一段贴地连续滨江草坪带（支持自动切片避让跨河桥梁与桥台区间）
 */
function bankLawnRibbonGeometry(bank, zFrom, zTo, offsetA, offsetB, step = 18, lift = 0.045) {
  if (zTo - zFrom < 4) return null;
  const zs = [];
  for (let z = zFrom; z <= zTo + 1e-6; z += step) zs.push(Math.min(z, zTo));
  if (zs[zs.length - 1] < zTo - 0.5) zs.push(zTo);

  const n = zs.length;
  const offInner = Math.min(offsetA, offsetB);
  const offOuter = Math.max(offsetA, offsetB);
  const position = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);

  for (let i = 0; i < n; i += 1) {
    const z = zs[i];
    const b = bankAt(z);
    const base = bank === 'puxi' ? b.west : b.east;
    const x0 = base + offInner;
    const x1 = base + offOuter;

    const o0 = i * 6;
    position[o0 + 0] = x0;
    position[o0 + 1] = heightAt(x0, z) + lift;
    position[o0 + 2] = z;
    position[o0 + 3] = x1;
    position[o0 + 4] = heightAt(x1, z) + lift;
    position[o0 + 5] = z;

    const uo = i * 4;
    uv[uo + 0] = x0 / 42;
    uv[uo + 1] = z / 42;
    uv[uo + 2] = x1 / 42;
    uv[uo + 3] = z / 42;
  }

  const index = [];
  for (let i = 0; i < n - 1; i += 1) {
    const a = i * 2;
    // x0 < x1、z 递增，(a, a+2, a+3, a+1) 法线朝 +Y
    index.push(a, a + 2, a + 3, a, a + 3, a + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo.toNonIndexed();
}

/**
 * 沿苏州河南北两岸生成连续滨河草坪带（自动避让乍浦路桥、四川路桥与外白渡桥桥头）
 */
function creekLawnRibbonGeometry(bank, xFrom, xTo, offsetInner, offsetOuter, step = 14, lift = 0.045) {
  if (xTo - xFrom < 4) return null;
  const xs = [];
  for (let x = xFrom; x <= xTo + 1e-6; x += step) xs.push(Math.min(x, xTo));
  if (xs[xs.length - 1] < xTo - 0.5) xs.push(xTo);

  const isSouth = bank === 'creek-south';
  const n = xs.length;
  const position = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);

  for (let i = 0; i < n; i += 1) {
    const x = xs[i];
    const hw = creekHalfWidthAt(Math.min(x, SUZHOU_CREEK.mouthX));
    const zA = SUZHOU_CREEK.centerZ + (isSouth ? hw + offsetInner : -(hw + offsetInner));
    const zB = SUZHOU_CREEK.centerZ + (isSouth ? hw + offsetOuter : -(hw + offsetOuter));
    const zMin = Math.min(zA, zB);
    const zMax = Math.max(zA, zB);

    const o0 = i * 6;
    position[o0 + 0] = x;
    position[o0 + 1] = heightAt(x, zMin) + lift;
    position[o0 + 2] = zMin;
    position[o0 + 3] = x;
    position[o0 + 4] = heightAt(x, zMax) + lift;
    position[o0 + 5] = zMax;

    const uo = i * 4;
    uv[uo + 0] = x / 42;
    uv[uo + 1] = zMin / 42;
    uv[uo + 2] = x / 42;
    uv[uo + 3] = zMax / 42;
  }

  const index = [];
  for (let i = 0; i < n - 1; i += 1) {
    const a = i * 2;
    // x 递增、zMin < zMax，法线朝 +Y
    index.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo.toNonIndexed();
}

/** 按避让区间切割 [from, to]，返回若干安全连续段 */
function subtractSpans(from, to, avoidSpans) {
  let segments = [[from, to]];
  for (const [a0, a1] of avoidSpans) {
    const next = [];
    for (const [s0, s1] of segments) {
      if (a1 <= s0 || a0 >= s1) {
        next.push([s0, s1]);
      } else {
        if (a0 > s0 + 2) next.push([s0, a0]);
        if (a1 < s1 - 2) next.push([a1, s1]);
      }
    }
    segments = next;
  }
  return segments;
}

export function buildGreenPatches(plan = null) {
  const group = new THREE.Group();
  group.name = 'GreenPatches';
  const material = new THREE.MeshStandardMaterial({
    color: 0xeef2e6,
    map: getParkLawnTexture(),
    roughness: 0.94,
    metalness: 0,
  });
  const footpathMat = new THREE.MeshStandardMaterial({
    color: WARM_PALETTE.stone.footpath,
    map: getPlazaStoneTexture(),
    roughness: 0.88,
    metalness: 0,
  });
  // 大型公园内嵌的深青蓝色景观水池（纯色低粗糙度，与草坪 / 石板路拉开质感）
  const pondMat = new THREE.MeshStandardMaterial({
    color: 0x1c4754,
    roughness: 0.26,
    metalness: 0.12,
    envMapIntensity: 0.7,
  });

  const addFootpath = (pts, width, name) => {
    const sub = subdividePolyline(pts, 12);
    const pathGeo = ribbonGeometry(sub, width, heightAt, 0.09, 10);
    const mesh = new THREE.Mesh(pathGeo.geometry, footpathMat);
    mesh.name = name;
    group.add(mesh);
  };

  const addFlatPolygon = (ptsXZ, mat, name, lift) => {
    const mesh = new THREE.Mesh(buildPlazaPolygonGeometry(ptsXZ, lift, 20), mat);
    mesh.name = name;
    group.add(mesh);
  };

  // 1. 7.55 km 全段黄浦江东西两岸连续滨江草坪绿化带（自动避让外白渡桥、苏州河各桥与南浦大桥桥台）
  const riversideLawnGeoms = [];
  const B = SANDTABLE_BOUNDS;
  const nanpuAvoid = [3466, 3560];
  const waibaiduAvoid = [-676, -522];

  // 浦西全段：北外滩（外白渡桥右侧） + 外滩 + 南外滩—世博浦西（避让外白渡桥与南浦大桥）
  const puxiSpans = subtractSpans(B.zMin + 8, B.zMax - 12, [waibaiduAvoid, nanpuAvoid]);
  for (const [s0, s1] of puxiSpans) {
    // 北外滩沿江草坪（步道与东大名路之间，紧贴北外滩沿江）
    if (s1 <= -660) {
      const g = bankLawnRibbonGeometry('puxi', s0, s1, -43, -22, 16, 0.045);
      if (g) riversideLawnGeoms.push(g);
      const gEdge = bankLawnRibbonGeometry('puxi', s0, s1, -6.5, -2.2, 16, 0.095);
      if (gEdge) riversideLawnGeoms.push(gEdge);
    } else if (s0 < 1050) {
      // 外滩段 (-522 ~ 1050) 与南外滩延伸段 (1050 ~ 3466) 分宽铺设
      const mid = Math.min(s1, 1050);
      if (mid > s0 + 4) {
        const gBund = bankLawnRibbonGeometry('puxi', s0, mid, -41.5, -26.5, 16, 0.045);
        if (gBund) riversideLawnGeoms.push(gBund);
      }
      if (s1 > 1050 + 4) {
        const gSouth = bankLawnRibbonGeometry('puxi', Math.max(s0, 1050), s1, -51, -25, 20, 0.045);
        if (gSouth) riversideLawnGeoms.push(gSouth);
      }
    } else {
      // 南浦大桥以南至世博浦西：滨江路与步道之间的窄幅绿带保持连续，
      // 并在世博段（z >= 4370）向腹地展开成宽幅滨江公园草坪（跟随岸线，天然避让道路与江面）
      const expoParkStart = Math.max(s0, 3960);
      if (expoParkStart > s0) {
        const gPre = bankLawnRibbonGeometry('puxi', s0, expoParkStart, -51, -25, 20, 0.045);
        if (gPre) riversideLawnGeoms.push(gPre);
      }
      if (s1 > expoParkStart) {
        const gEdge = bankLawnRibbonGeometry('puxi', expoParkStart, s1, -51, -25, 20, 0.045);
        if (gEdge) riversideLawnGeoms.push(gEdge);
        const gPark = bankLawnRibbonGeometry('puxi', expoParkStart, s1, -190, -92, 24, 0.06);
        if (gPark) riversideLawnGeoms.push(gPark);
      }
    }
  }

  // 浦东全段（-1092 → +6438，仅在南浦大桥桥塔与引桥区避让）：临水亲水草坡 + 林荫滨江大草坪带
  const pudongSpans = subtractSpans(B.zMin + 8, B.zMax - 12, [nanpuAvoid]);
  for (const [s0, s1] of pudongSpans) {
    // 临水亲水草坡（紧贴浦东防汛墙内侧到步道之间）
    const gWaterEdge = bankLawnRibbonGeometry('pudong', s0, s1, 2.2, 13.5, 18, 0.045);
    if (gWaterEdge) riversideLawnGeoms.push(gWaterEdge);
    // 主滨江绿化草坪带（夹在浦东滨江步道与滨江大道/世博滨江路之间，全段连续不断裂）
    const gBelt = bankLawnRibbonGeometry('pudong', s0, s1, 34, 59.5, 18, 0.045);
    if (gBelt) riversideLawnGeoms.push(gBelt);
  }

  // 苏州河南北两岸窄幅滨河绿带（自动避让四川路桥 -462、乍浦路桥 -222 与外白渡桥桥头）
  const creekBridgeAvoid = [
    [-480, -444],
    [-238, -206],
  ];
  const creekSpans = subtractSpans(SUZHOU_CREEK.xFrom + 14, 42, creekBridgeAvoid);
  for (const [x0, x1] of creekSpans) {
    const gs = creekLawnRibbonGeometry('creek-south', x0, x1, 6.2, 11.2, 14, 0.045);
    const gn = creekLawnRibbonGeometry('creek-north', x0, x1, 6.2, 11.2, 14, 0.045);
    if (gs) riversideLawnGeoms.push(gs);
    if (gn) riversideLawnGeoms.push(gn);
  }

  // 2. 建筑物与滨江路之间的空白地块补齐片状街角绿地（消除“楼直接插在光灰水泥板上”的生硬感）
  const buildingBoxes = plan
    ? plan.buildings.map((b) => ({
        minX: b.aabb.minX - 6,
        maxX: b.aabb.maxX + 6,
        minZ: b.aabb.minZ - 6,
        maxZ: b.aabb.maxZ + 6,
      }))
    : [];
  const bridgeBoxes = plan
    ? plan.bridges.map((br) => ({
        minX: br.blockAabb.minX - 8,
        maxX: br.blockAabb.maxX + 8,
        minZ: br.blockAabb.minZ - 8,
        maxZ: br.blockAabb.maxZ + 8,
      }))
    : [];

  const canPlacePocketLawn = (cx, cz, hx, hz) => {
    const b = { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz };
    for (const o of buildingBoxes) {
      if (b.minX < o.maxX && b.maxX > o.minX && b.minZ < o.maxZ && b.maxZ > o.minZ) return false;
    }
    for (const o of bridgeBoxes) {
      if (b.minX < o.maxX && b.maxX > o.minX && b.minZ < o.maxZ && b.maxZ > o.minZ) return false;
    }
    if (Math.abs(cz - SUZHOU_CREEK.centerZ) < SUZHOU_CREEK.mouthHalfWidth + hz + 24 && cx < SUZHOU_CREEK.mouthX + 20) {
      return false;
    }
    return true;
  };

  // 沿浦东滨江大道东侧（offset +96..+122）与浦西滨江路西侧（offset -88..-112）巡检空白街角并铺设圆角口袋草坪
  for (let z = -1020; z <= 6320; z += 180) {
    if (z > 3430 && z < 3600) continue;
    if (z > -720 && z < -480) continue;
    const bank = bankAt(z);
    const candidates = [
      { cx: bank.east + 108, cz: z, hx: 15, hz: 32 },
      { cx: bank.west - 98, cz: z + 60, hx: 14, hz: 28 },
    ];
    for (const c of candidates) {
      if (!canPlacePocketLawn(c.cx, c.cz, c.hx, c.hz)) continue;
      const pts = roundedRectBoundary(c.cx, c.cz, c.hx, c.hz, 7, 4);
      const geo = buildPatchFromBoundary(c.cx, c.cz, pts, 2, 0.042);
      riversideLawnGeoms.push(geo.toNonIndexed());
    }
  }
  // 北外滩与苏州河北岸建筑间固定街角口袋绿地（紧贴东大名路西侧、上海大厦周边空地）
  for (const [cx, cz, hx, hz] of [
    [24, -840, 22, 34],
    [32, -980, 24, 38],
    [-42, -735, 22, 24],
    [-265, -730, 26, 22],
  ]) {
    if (canPlacePocketLawn(cx, cz, hx, hz)) {
      const pts = roundedRectBoundary(cx, cz, hx, hz, 8, 4);
      riversideLawnGeoms.push(buildPatchFromBoundary(cx, cz, pts, 2, 0.042).toNonIndexed());
    }
  }

  if (riversideLawnGeoms.length) {
    const mergedLawn = mergeGeometries(riversideLawnGeoms, false);
    for (const g of riversideLawnGeoms) g.dispose();
    const riversideMesh = new THREE.Mesh(mergedLawn, material);
    riversideMesh.name = 'Green:riverside-belts';
    group.add(riversideMesh);
  }

  // 3. 街区公园：严格贴合道路围合边界的圆角多边形 + 石板十字/环路小径 +
  //    中心小广场 + 大型公园景观水池（不再有任何正圆 / 椭圆草坪贴片）
  for (const spec of CITY_PARKS) {
    const { width: W, length: L } = parkSize(spec);
    const [ccx, ccz] = parkPoint(spec, 0.5, 0.5);
    const boundary = parkBoundary(spec, 5);
    const patchMat = spec.id === 'lujiazui-park' ? material.clone() : material;
    const lawnMesh = new THREE.Mesh(buildPatchFromBoundary(ccx, ccz, boundary, 6, 0.05), patchMat);
    lawnMesh.name = `Green:${spec.id}`;
    group.add(lawnMesh);

    // 3a. 浅灰石板十字步行小径（贯穿园区中心，与两端园门相接）
    const pathW = Math.max(2.4, Math.min(4.4, Math.min(W, L) * 0.032));
    addFootpath(
      [parkPoint(spec, 0.045, 0.5), parkPoint(spec, 0.955, 0.5)],
      pathW,
      `ParkPath:${spec.id}:ew`,
    );
    addFootpath(
      [parkPoint(spec, 0.5, 0.045), parkPoint(spec, 0.5, 0.955)],
      pathW,
      `ParkPath:${spec.id}:ns`,
    );

    // 3b. 大型公园增设环形休闲步道（米制椭圆半径，避免长条公园被拉成畸形环）
    if (spec.paths === 'crossLoop') {
      const ru = Math.min(W * 0.33, 95) / W;
      const rv = Math.min(L * 0.33, 110) / L;
      const loopPts = [];
      for (let i = 0; i <= 28; i += 1) {
        const a = (i / 28) * Math.PI * 2;
        loopPts.push(parkPoint(spec, 0.5 + Math.cos(a) * ru, 0.5 + Math.sin(a) * rv));
      }
      addFootpath(loopPts, Math.max(2.2, pathW * 0.78), `ParkPath:${spec.id}:loop`);
    }

    // 3c. 中心小广场（十字交点处的浅灰石板方场）
    if (spec.plaza) {
      const [phw, phz] = spec.plaza;
      const pu = phw / W;
      const pv = phz / L;
      addFlatPolygon(
        parkSubBoundary(spec, 0.5 - pu, 0.5 - pv, 0.5 + pu, 0.5 + pv, Math.min(phw, phz) * 0.4),
        footpathMat,
        `ParkPath:${spec.id}:plaza`,
        0.105,
      );
    }

    // 3d. 深青蓝色景观水池（带一圈浅灰石板池岸）
    if (spec.pond) {
      const { u, v, hw, hz } = spec.pond;
      const pu = hw / W;
      const pv = hz / L;
      const rim = 3.2;
      addFlatPolygon(
        parkSubBoundary(
          spec,
          u - pu - rim / W,
          v - pv - rim / L,
          u + pu + rim / W,
          v + pv + rim / L,
          Math.min(hw, hz) * 0.6,
        ),
        footpathMat,
        `ParkPath:${spec.id}:pondRim`,
        0.085,
      );
      addFlatPolygon(
        parkSubBoundary(spec, u - pu, v - pv, u + pu, v + pv, Math.min(hw, hz) * 0.55),
        pondMat,
        `ParkPond:${spec.id}`,
        0.1,
      );
    }
  }

  return group;
}
