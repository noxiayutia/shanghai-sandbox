/**
 * 河口地形 / 水面 / 道路 / 步道 / 绿地
 * ===========================================================================
 * 全部按「扫掠条带（sweep strip）」建，不用平面网格再挖洞：
 *
 *   浦西陆域 ─┐
 *   主河槽   ─┼─ 三条带共用同一份 z 站表，公共边上的 x 完全相同，
 *   浦东陆域 ─┘   顶点坐标也就完全相同 → 不会漏缝，也不用缝合。
 *
 * 浦西条带内部已经包含苏州河切槽，所以苏州河不需要另做一条扫掠带；
 * 它的水面是一张独立的、沿 x 方向放宽的带状网格。
 *
 * 主河槽与浦西条带在 x = west 处共用一列顶点；河口处两侧都取同一个
 * 切槽系数 t，所以苏州河汇入口不会裂出一条缝。
 */

import * as THREE from 'three';
import {
  HUANGPU_RIVER,
  SUZHOU_CREEK,
  PUXI_BUND,
  PUDONG_RIVERSIDE,
  ROADS,
  RIVERSIDE_PATHS,
  GREENERY,
  SCENE_BOUNDS,
} from '../config/waibaidu-layout.js';
import { heightAt, bankAt, creekHalfWidthAt, buildStations, bankPolyline, creekPolyline } from './waibaidu-field.js';

/* -------------------------------------------------------------------------- */
/* 列坐标                                                                      */
/* -------------------------------------------------------------------------- */

/** 浦西：从水际线往西退（正值 = 内退距离） */
const PUXI_OFFSETS = [
  0, 2, 6, 12, 20, 28, 32, 36, 44, 52, 62, 72, 80, 86, 92, 100, 110, 124, 142, 165, 195, 228, 262,
  300, 340, 380, 430, 490, 560, 640, 720,
];
/** 浦西内陆固定列，保证起伏被采到 */
const PUXI_FIXED = [-720, -680, -640, -600, -560, -520, -480, -440, -400, -360, -320, -280, -240, -200, -160, -120];

/** 浦东：从东岸往东 */
const PUDONG_OFFSETS = [
  0, 2, 5, 8, 14, 22, 30, 38, 44, 50, 56, 66, 76, 86, 96, 104, 112, 120, 130, 145, 165, 190, 220,
  255, 290, 330, 370, 400, 440, 490, 550, 620, 700, 780, 860, 940, 1020, 1100,
];
/** 浦东内侧固定列：压在陆家嘴那几栋占位体的 x 上，让垫层与地形对得上 */
const PUDONG_FIXED = [1000, 1080, 1160, 1230, 1300, 1370, 1430, 1490, 1550];

/** 河槽：只依赖离最近一岸的距离，按「到西岸的偏移」列，取到江心为止 */
function channelColumns(width) {
  const half = width / 2;
  const left = [0, 0.7, 1.6, 4, 10, 22, 45, 70, 100, 140, 190, 250].filter((v) => v < half);
  const cols = [...left];
  for (let i = left.length - 1; i >= 0; i -= 1) cols.push(width - left[i]);
  return uniqueSorted(cols);
}

function uniqueSorted(values) {
  const seen = new Set();
  const out = [];
  for (const v of values) {
    const k = Math.round(v * 100) / 100;
    if (!Number.isFinite(k)) continue;
    if (k < SCENE_BOUNDS.xMin - 1e-6 || k > SCENE_BOUNDS.xMax + 1e-6) continue;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(k);
  }
  out.sort((a, b) => a - b);
  return out;
}

function puxiColumns(z) {
  const west = bankAt(z).west;
  const cols = PUXI_OFFSETS.map((d) => west - d);
  for (const x of PUXI_FIXED) if (x < west - 0.01) cols.push(x);
  cols.push(west);
  return uniqueSorted(cols);
}

function pudongColumns(z) {
  const east = bankAt(z).east;
  const cols = PUDONG_OFFSETS.map((u) => east + u);
  for (const x of PUDONG_FIXED) if (x > east + 0.01) cols.push(x);
  cols.push(east);
  return uniqueSorted(cols);
}

/* -------------------------------------------------------------------------- */
/* 扫掠                                                                        */
/* -------------------------------------------------------------------------- */

function sweep(stations, columnsAt, yFn) {
  const nS = stations.length;
  const cols = stations.map(columnsAt);
  const nC = cols[0].length;

  const position = new Float32Array(nS * nC * 3);
  for (let j = 0; j < nS; j += 1) {
    const z = stations[j];
    const list = cols[j];
    for (let i = 0; i < nC; i += 1) {
      const x = list[i];
      const o = (j * nC + i) * 3;
      position[o] = x;
      position[o + 1] = yFn(x, z);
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
      // 两个三角形必须共用同一条对角线 a–c，否则会交叉成蝴蝶结，
      // 渲染出来就是一排锯齿状的空洞。绕序保证法线朝 +Y。
      index.push(a, c, b, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, vertexCount: nS * nC, triangleCount: index.length / 3 };
}

/* -------------------------------------------------------------------------- */
/* 地形                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * 按高程给顶点上色：
 *   常水位以上 → 陆地色（河床条带用滩地色）
 *   水面以下 1 m 内 → 湿沙色
 *   更深处 → 河床色
 * 这样苏州河两岸会自然出现一条湿痕，河口滩地也会从水里「浮」出来。
 */
function colorizeByHeight(geometry, { land, bed, wet, shoal, bank, isShoal }) {
  const pos = geometry.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > HUANGPU_RIVER.waterLevel + 0.05) {
      // 主河槽的岸壁也在这张网格里：只有真正落在滩地椭圆内的顶点才用沙色，
      // 其余露出水面的岸壁用石驳岸色，否则整条西岸会被涂成一大块沙滩。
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

/** 河口滩地椭圆（与 heightAt 里的 shoal 同一套参数） */
function insideShoal(x, z) {
  const s = SUZHOU_CREEK.shoal;
  const nx = (x - s.center[0]) / s.radius[0];
  const nz = (z - s.center[1]) / s.radius[1];
  return nx * nx + nz * nz < 1;
}

export function buildTerrain() {
  const group = new THREE.Group();
  group.name = 'Terrain';
  const stations = buildStations(12);
  const stats = { stations: stations.length, vertices: 0, triangles: 0, meshes: 0 };

  const puxiMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.97,
    metalness: 0,
  });
  const pudongMaterial = new THREE.MeshStandardMaterial({
    color: PUDONG_RIVERSIDE.ground.land,
    roughness: 0.97,
    metalness: 0,
  });
  const bedMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });

  const puxi = sweep(stations, puxiColumns, heightAt);
  colorizeByHeight(puxi.geometry, {
    land: PUXI_BUND.ground.land,
    bed: HUANGPU_RIVER.bed.color,
    wet: HUANGPU_RIVER.bed.wetColor,
    shoal: PUXI_BUND.ground.land,
  });
  const puxiMesh = new THREE.Mesh(puxi.geometry, puxiMaterial);
  puxiMesh.name = 'PuxiFlatland';
  group.add(puxiMesh);

  const bed = sweep(
    stations,
    (z) => {
      const b = bankAt(z);
      return channelColumns(b.width).map((u) => b.west + u);
    },
    heightAt,
  );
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

/** 沙盘底板：向四周多留一圈展台，正俯视时读成一块放在台面上的实体模型 */
function buildBaseSlab() {
  const padX = 420;
  const padZ = 110;
  const width = SCENE_BOUNDS.xMax - SCENE_BOUNDS.xMin + padX * 2;
  const depth = SCENE_BOUNDS.zMax - SCENE_BOUNDS.zMin + padZ * 2;
  const cx = (SCENE_BOUNDS.xMin + SCENE_BOUNDS.xMax) / 2;
  const cz = (SCENE_BOUNDS.zMin + SCENE_BOUNDS.zMax) / 2;

  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(width, 6, depth),
    new THREE.MeshStandardMaterial({ color: 0x9a9384, roughness: 0.95, metalness: 0 }),
  );
  slab.position.set(cx, -15.4, cz);
  slab.name = 'BaseSlab';

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x7d7566, roughness: 0.94, metalness: 0 });
  const rimH = 0.55;
  const rimW = 16;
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

/**
 * 沙盘四周的切面。
 * 没有它，地形边缘就是一张「纸」，斜俯视时模型会像飘在空中。
 */
function buildEdgeFascia() {
  const group = new THREE.Group();
  group.name = 'EdgeFascia';
  const B = SCENE_BOUNDS;
  const bottom = -12.4;
  const step = 40;

  const material = new THREE.MeshStandardMaterial({
    color: 0x8d8778,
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
/* 水面                                                                        */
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
    buildStations(24),
    (z) => {
      const { west, east } = bankAt(z);
      return [west + 0.2, west + 30, (west + east) / 2, east - 30, east - 0.2];
    },
    () => HUANGPU_RIVER.waterLevel,
  );
  const riverMesh = new THREE.Mesh(river.geometry, riverMaterial);
  riverMesh.name = 'HuangpuSurface';
  group.add(riverMesh);

  // 苏州河水面：沿 x 方向放宽，比主江面低 2 cm，避免在同一标高互相闪烁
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
      position[o + 2] = f * hw;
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
      // 这里 x 是行、z 是列，绕序与 sweep() 相反；
      // 写成 (a,b,c)/(a,c,d) 法线才朝 +Y，否则水面从上方看是背面，整条河会消失。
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
/* 带状面与墙                                                                  */
/* -------------------------------------------------------------------------- */

/** 沿折线生成一条水平带状面 */
function ribbonGeometry(points, width, yFn, lift) {
  const n = points.length;
  const half = width / 2;
  const position = new Float32Array(n * 2 * 3);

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

    for (let s = 0; s < 2; s += 1) {
      const sign = s === 0 ? -1 : 1;
      const x = p[0] + nx * half * sign;
      const z = p[1] + nz * half * sign;
      const o = (i * 2 + s) * 3;
      position[o] = x;
      position[o + 1] = yFn(x, z) + lift;
      position[o + 2] = z;
    }
  }

  const index = [];
  for (let i = 0; i < n - 1; i += 1) {
    const a = i * 2;
    index.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, triangles: index.length / 3 };
}

/** 沿折线挤出一道有厚度的矮墙（防汛墙 / 栏杆基座） */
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

function roadPoints(road) {
  if (road.kind === 'bankOffset') {
    return bankPolyline(road.bank, road.zFrom, road.zTo, road.offset, 12);
  }
  if (road.kind === 'creekOffset') {
    return creekPolyline(road.bank, road.xFrom, road.xTo, road.offset, 12);
  }
  if (road.kind === 'polyline') return road.points.map((p) => [...p]);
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

export function buildRoads() {
  const group = new THREE.Group();
  group.name = 'Roads';
  const stats = { count: 0, triangles: 0, length: 0 };

  const asphalt = new THREE.MeshStandardMaterial({
    color: ROADS.surface,
    roughness: 0.92,
    metalness: 0.02,
  });
  const marking = new THREE.MeshStandardMaterial({
    color: ROADS.marking,
    roughness: 0.8,
    metalness: 0,
  });

  for (const road of ROADS.list) {
    const pts = roadPoints(road);
    if (pts.length < 2) continue;

    const surface = ribbonGeometry(pts, road.width, heightAt, 0.07);
    const mesh = new THREE.Mesh(surface.geometry, asphalt);
    mesh.name = `Road:${road.id}`;
    group.add(mesh);

    // 中央分隔线，俯视时这一条比路面本身更能读出「这是条路」
    const line = ribbonGeometry(pts, 0.8, heightAt, 0.1);
    const lineMesh = new THREE.Mesh(line.geometry, marking);
    lineMesh.name = `RoadLine:${road.id}`;
    group.add(lineMesh);

    let len = 0;
    for (let i = 1; i < pts.length; i += 1) {
      len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }

    stats.count += 1;
    stats.triangles += surface.triangles + line.triangles;
    stats.length += len;
  }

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
      ? creekPolyline(path.bank, path.xFrom, path.xTo, mid, 10)
      : bankPolyline(path.bank, path.zFrom, path.zTo, mid, 10);

    const paving = ribbonGeometry(pts, width, heightAt, 0.06);
    const mesh = new THREE.Mesh(
      paving.geometry,
      new THREE.MeshStandardMaterial({ color: path.color, roughness: 0.9, metalness: 0 }),
    );
    mesh.name = `Path:${path.id}`;
    group.add(mesh);
    stats.triangles += paving.triangles;

    if (path.parapet) {
      const edge = isCreek
        ? creekPolyline(path.bank, path.xFrom, path.xTo, path.from, 10)
        : bankPolyline(path.bank, path.zFrom, path.zTo, path.from, 10);
      const wall = wallGeometry(edge, path.parapet.thickness, heightAt, path.parapet.height);
      const wallMesh = new THREE.Mesh(
        wall.geometry,
        new THREE.MeshStandardMaterial({
          color: path.parapet.color,
          roughness: 0.88,
          metalness: 0,
          side: THREE.DoubleSide,
        }),
      );
      wallMesh.name = `Parapet:${path.id}`;
      group.add(wallMesh);
      stats.triangles += wall.triangles;
      stats.parapetLength += distanceOf(edge);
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
/* 绿地                                                                        */
/* -------------------------------------------------------------------------- */

export function buildGreenPatches() {
  const group = new THREE.Group();
  group.name = 'GreenPatches';
  const material = new THREE.MeshStandardMaterial({ color: 0x9fae74, roughness: 0.95, metalness: 0 });

  for (const belt of GREENERY.belts) {
    if (!belt.center) continue;
    const [cx, cz] = belt.center;
    const [rx, rz] = belt.radius;
    const segments = 40;
    const rings = 6;
    const position = [];
    const index = [];
    const push = (x, z) => {
      position.push(x, heightAt(x, z) + 0.04, z);
      return position.length / 3 - 1;
    };
    const centerIdx = push(cx, cz);

    const ringStart = [];
    for (let r = 1; r <= rings; r += 1) {
      ringStart.push(position.length / 3);
      for (let s = 0; s < segments; s += 1) {
        const a = (s / segments) * Math.PI * 2;
        const k = r / rings;
        push(cx + Math.cos(a) * rx * k, cz + Math.sin(a) * rz * k);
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
    geometry.setIndex(index);
    geometry.computeVertexNormals();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `Green:${belt.id}`;
    group.add(mesh);
  }

  return group;
}
