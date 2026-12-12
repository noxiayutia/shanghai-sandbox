/**
 * 浦西腹地新增路网 / 地标与既有建筑、桥梁、水域的快速穿模审计（Node，纯数学层）。
 * 用法：node tools/puxi-audit.mjs
 */
import { buildPlan } from '../src/bund-plan.js';
import { bankAt, isWater, isCreekWater } from '../src/bund-field.js';
import { ROADS, PLACEHOLDERS, PUXI_LANDMARKS, CITY_PARKS, PUXI_LILONG } from '../config/bund-layout.js';
import { parkBoundary, parkPoint, parkSize } from '../src/parkPlan.js';

const plan = buildPlan();
const newRoads = ROADS.list.filter((r) => r.puxiDistrict || r.pudongDistrict);

function sampleRoad(road, step = 4) {
  const pts = [];
  if (road.kind === 'bankOffset') {
    for (let z = road.zFrom; z <= road.zTo; z += step) {
      pts.push([(road.bank === 'puxi' ? bankAt(z).west : bankAt(z).east) + road.offset, z]);
    }
  } else if (road.kind === 'polyline') {
    for (let i = 0; i < road.points.length - 1; i += 1) {
      const [x0, z0] = road.points[i];
      const [x1, z1] = road.points[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(2, Math.ceil(len / step));
      for (let k = 0; k <= n; k += 1) {
        const t = k / n;
        pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
      }
    }
  }
  return pts;
}

const buildingBoxes = plan.buildings.map((b) => ({
  id: b.id,
  minX: b.aabb.minX,
  maxX: b.aabb.maxX,
  minZ: b.aabb.minZ,
  maxZ: b.aabb.maxZ,
}));

let issues = 0;
for (const road of newRoads) {
  const half = road.width / 2 + 1;
  const pts = sampleRoad(road);
  const hits = new Map();
  let water = 0;
  let outOfBounds = 0;
  for (const [x, z] of pts) {
    if (isWater(x, z) || isCreekWater(x, z)) water += 1;
    if (x < -820 + road.width / 2 || x > 1580 - road.width / 2 || z < -1100 || z > 6450) outOfBounds += 1;
    for (const b of buildingBoxes) {
      if (
        x + half > b.minX &&
        x - half < b.maxX &&
        z + half > b.minZ &&
        z - half < b.maxZ
      ) {
        hits.set(b.id, (hits.get(b.id) || 0) + 1);
      }
    }
  }
  if (water || outOfBounds || hits.size) {
    issues += 1;
    console.log(
      `[road] ${road.id} (${road.name}) water=${water} outOfBounds=${outOfBounds} buildings=${JSON.stringify([...hits])}`,
    );
  }
}

// 地标保护盒 vs 既有建筑
const lm = PUXI_LANDMARKS.powerStationOfArt;
for (const b of buildingBoxes) {
  if (
    lm.aabb.minX < b.maxX &&
    lm.aabb.maxX > b.minX &&
    lm.aabb.minZ < b.maxZ &&
    lm.aabb.maxZ > b.minZ
  ) {
    issues += 1;
    console.log(`[landmark] overlaps building ${b.id}`);
  }
}

// 新增道路 vs 南浦大桥浦西螺旋引桥实际环形投影
const spiral = { cx: -82.6, cz: 3597, r0: 82, r1: 106, zMax: 3705 };
for (const road of newRoads) {
  const pts = sampleRoad(road);
  let worst = Infinity;
  for (const [x, z] of pts) {
    const r = Math.hypot(x - spiral.cx, z - spiral.cz);
    if (z > 3480 && z < 3710 && r > spiral.r0 && r < spiral.r1) {
      worst = Math.min(worst, r);
    }
  }
  if (Number.isFinite(worst)) {
    issues += 1;
    console.log(`[spiral] road ${road.id} passes through spiral ring (r=${worst.toFixed(1)})`);
  }
}

// 街区公园必须符合道路围合边界：不得为椭圆、不得越界、不得与既有建筑相交
for (const park of CITY_PARKS) {
  const pts = parkBoundary(park, 5);
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  const { width, length } = parkSize(park);
  if (width <= 0 || length <= 0 || Math.min(...xs) < -820 || Math.max(...xs) > 1580) {
    issues += 1;
    console.log(`[park] ${park.id} boundary out of bounds (W=${width} L=${length})`);
  }
  const [cx, cz] = parkPoint(park, 0.5, 0.5);
  for (const b of buildingBoxes) {
    if (cx > b.minX && cx < b.maxX && cz > b.minZ && cz < b.maxZ) {
      issues += 1;
      console.log(`[park] ${park.id} center overlaps building ${b.id}`);
    }
  }
}

// 里弄街区格子：边界必须在沙盘内且宽度足以排下 3 栋联排
for (const block of PUXI_LILONG.blocks) {
  const w = block.offsetE - block.offsetW;
  const l = block.zTo - block.zFrom;
  if (w < 24 || l < 40) {
    issues += 1;
    console.log(`[lilong] ${block.id} too small (${w} × ${l})`);
  }
  for (const z of [block.zFrom, block.zTo]) {
    const x0 = bankAt(z).west + block.offsetW;
    const x1 = bankAt(z).west + block.offsetE;
    if (x0 < -820 || x1 > 1580) {
      issues += 1;
      console.log(`[lilong] ${block.id} out of bounds at z=${z} (${x0.toFixed(0)}..${x1.toFixed(0)})`);
    }
  }
}

console.log(
  `\n新增道路 ${newRoads.length} 条；街区公园 ${CITY_PARKS.length} 座；里弄街区 ${PUXI_LILONG.blocks.length} 格；问题 ${issues} 项。既有占位体 ${PLACEHOLDERS.length} 栋。`,
);
