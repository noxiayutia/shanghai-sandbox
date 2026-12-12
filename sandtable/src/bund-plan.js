/**
 * 总沙盘布局求解 —— 把 config/bund-layout.js 的「意图」算成「能直接建模的数字」
 * ===========================================================================
 * 纯数学层，不碰 three，Node 里可直接运行验证：
 *   1. 落位：每栋建筑的 footprint 四角 / 世界 AABB / 朝向（支持 padOffset 非对称前广场）
 *   2. 找平：建筑与全部 4 座桥梁墩台的水平垫层标高（5×5 网格采样，seated 硬校验）
 *   3. 净距：建筑间净距、桥梁与建筑净距、零重叠审计
 *   4. 排树：黄浦江两岸 + 苏州河两岸 + 道路 + 绿地散植（避让全部建筑、桥与水域）
 */

import {
  REAL_MODELS,
  PLACEHOLDERS,
  BRIDGES,
  GREENERY,
  CITY_PARKS,
  ROADS,
  SUZHOU_CREEK,
  SANDTABLE_BOUNDS,
  PUXI_LANDMARKS,
} from '../config/bund-layout.js';
import { heightAt, bankAt, creekHalfWidthAt, isWater, isOnWaibaiduApproach } from './bund-field.js';
import { parkPoint, parkSize, parkInside } from './parkPlan.js';

const DEG = Math.PI / 180;

/* -------------------------------------------------------------------------- */
/* 确定性随机                                                                  */
/* -------------------------------------------------------------------------- */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* -------------------------------------------------------------------------- */
/* 平面几何                                                                    */
/* -------------------------------------------------------------------------- */

export function toWorld(cx, cz, yawDeg, lx, lz) {
  const t = (yawDeg || 0) * DEG;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  return { x: cx + lx * cos + lz * sin, z: cz - lx * sin + lz * cos };
}

/** 接地轮廓四角（支持 padOffset 局部偏移，覆盖前广场等非对称投影） */
export function footprintCorners(entry) {
  const { w, d } = entry.footprint;
  const [cx, cz] = entry.at;
  const [ox, oz] = entry.padOffset || [0, 0];
  const locals = [
    [ox + w / 2, oz - d / 2], // 东北
    [ox + w / 2, oz + d / 2], // 东南
    [ox - w / 2, oz + d / 2], // 西南
    [ox - w / 2, oz - d / 2], // 西北
  ];
  return locals.map(([lx, lz]) => {
    const p = toWorld(cx, cz, entry.yawDeg, lx, lz);
    return { ...p, y: heightAt(p.x, p.z) };
  });
}

/** 5×5 网格采样接地轮廓下的地形，保证坡面上也能取到真实极值 */
function footprintSamples(entry) {
  const { w, d } = entry.footprint;
  const [cx, cz] = entry.at;
  const [ox, oz] = entry.padOffset || [0, 0];
  const out = [];
  for (let i = 0; i < 5; i += 1) {
    for (let j = 0; j < 5; j += 1) {
      const lx = ox + (i / 4 - 0.5) * w;
      const lz = oz + (j / 4 - 0.5) * d;
      const p = toWorld(cx, cz, entry.yawDeg, lx, lz);
      out.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z) });
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* 水平垫层                                                                    */
/* -------------------------------------------------------------------------- */

const PAD = {
  margin: 1.6,
  lift: 0.05,
  sink: 1.2,
  minThickness: 0.6,
};

const PIER_PAD = { ...PAD, margin: 1.2, sink: 1.4 };

function resolvePad(entry, padSpec = PAD) {
  const corners = footprintCorners(entry).map((c) => ({ ...c, y: round2(c.y) }));
  const samples = footprintSamples(entry);
  const ys = samples.map((s) => s.y);

  const groundMin = Math.min(...ys);
  const groundMax = Math.max(...ys);
  const groundMean = ys.reduce((a, b) => a + b, 0) / ys.length;
  const wet = samples.filter((s) => isWater(s.x, s.z)).length;

  const padTop = Math.round(Math.ceil((groundMax + padSpec.lift) / 0.05) * 0.05 * 1000) / 1000;
  const padBottom = Math.min(groundMin - padSpec.sink, padTop - padSpec.minThickness);
  const padThickness = round2(padTop - padBottom);

  const xs = corners.map((c) => c.x);
  const zs = corners.map((c) => c.z);
  const aabb = {
    minX: round2(Math.min(...xs)),
    maxX: round2(Math.max(...xs)),
    minZ: round2(Math.min(...zs)),
    maxZ: round2(Math.max(...zs)),
  };

  return {
    corners,
    aabb,
    ground: {
      min: round2(groundMin),
      max: round2(groundMax),
      mean: round2(groundMean),
      relief: round2(groundMax - groundMin),
    },
    pad: {
      top: padTop,
      bottom: round2(padBottom),
      thickness: padThickness,
      margin: padSpec.margin,
      offset: entry.padOffset || [0, 0],
      size: {
        w: round2(entry.footprint.w + padSpec.margin * 2),
        d: round2(entry.footprint.d + padSpec.margin * 2),
      },
      aboveLowest: round2(padTop - groundMin),
    },
    seated: padTop >= groundMax && padBottom <= groundMin,
    wet,
  };
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

/* -------------------------------------------------------------------------- */
/* 建筑与桥梁支撑                                                              */
/* -------------------------------------------------------------------------- */

function resolveBuilding(entry, kind) {
  const resolved = resolvePad(entry, PAD);
  return {
    ...entry,
    kind,
    yaw: (entry.yawDeg || 0) * DEG,
    ...resolved,
  };
}

function resolveBridge(spec) {
  const supports = (spec.supports || []).map((s) => {
    const resolved = resolvePad(s, PIER_PAD);
    return {
      ...s,
      bridgeId: spec.id,
      bridgeName: spec.name,
      yaw: 0,
      ...resolved,
    };
  });

  const main = supports.find((s) => s.main) || supports[0] || null;
  const isX = spec.axis === 'x';
  const halfX = isX ? spec.length / 2 : spec.width / 2;
  const halfZ = isX ? spec.width / 2 : spec.length / 2;
  const deckAabb = {
    minX: round2(spec.at[0] - halfX),
    maxX: round2(spec.at[0] + halfX),
    minZ: round2(spec.at[1] - halfZ),
    maxZ: round2(spec.at[1] + halfZ),
  };

  // 桥头及引桥净空避让包围盒：外白渡桥两端留足 26 m 桥口净空，南浦大桥含完整东西高架引桥
  const extraAlong = spec.kind === 'truss' ? (spec.approachRun ?? 16) + 14 : spec.axis === 'x' ? (spec.approachLength ?? 120) + 18 : 16;
  const extraAcross = spec.kind === 'truss' ? 12 : spec.axis === 'x' ? 16 : 9;
  return {
    ...spec,
    supports,
    mainSupport: main,
    deckAabb,
    blockAabb: {
      minX: round2(deckAabb.minX - (isX ? extraAlong : extraAcross)),
      maxX: round2(deckAabb.maxX + (isX ? extraAlong : extraAcross)),
      minZ: round2(deckAabb.minZ - (isX ? extraAcross : extraAlong)),
      maxZ: round2(deckAabb.maxZ + (isX ? extraAcross : extraAlong)),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 净距审计                                                                    */
/* -------------------------------------------------------------------------- */

export function gapBetween(a, b) {
  const gx = Math.max(a.aabb.minX - b.aabb.maxX, b.aabb.minX - a.aabb.maxX);
  const gz = Math.max(a.aabb.minZ - b.aabb.maxZ, b.aabb.minZ - a.aabb.maxZ);
  if (gx > 0 || gz > 0) return Math.hypot(Math.max(gx, 0), Math.max(gz, 0));
  return -Math.min(-gx, -gz);
}

function clearanceAudit(buildings, bridges) {
  const pairs = [];
  for (let i = 0; i < buildings.length; i += 1) {
    for (let j = i + 1; j < buildings.length; j += 1) {
      const gap = gapBetween(buildings[i], buildings[j]);
      if (gap < 120) {
        pairs.push({
          a: buildings[i].id,
          aName: buildings[i].name,
          b: buildings[j].id,
          bName: buildings[j].name,
          gap: round2(gap),
        });
      }
    }
  }
  pairs.sort((x, y) => x.gap - y.gap);

  const placeholderPairs = pairs.filter((p) => {
    const a = buildings.find((b) => b.id === p.a);
    const b = buildings.find((z) => z.id === p.b);
    return a && b && a.kind === 'placeholder' && b.kind === 'placeholder';
  });

  const bridgePairs = [];
  for (const bridge of bridges) {
    for (const building of buildings) {
      const gap = gapBetween({ aabb: bridge.deckAabb }, building);
      if (gap < 40) {
        bridgePairs.push({
          bridge: bridge.name,
          building: building.name,
          gap: round2(gap),
        });
      }
    }
  }
  bridgePairs.sort((a, b) => a.gap - b.gap);

  return {
    pairs,
    overlaps: pairs.filter((p) => p.gap < 0),
    minGap: pairs.length ? pairs[0].gap : null,
    minGapPlaceholder: placeholderPairs.length ? placeholderPairs[0].gap : null,
    bridgePairs,
    minBridgeGap: bridgePairs.length ? bridgePairs[0].gap : null,
    bridgeOverlaps: bridgePairs.filter((p) => p.gap < 0),
  };
}

/* -------------------------------------------------------------------------- */
/* 排树                                                                        */
/* -------------------------------------------------------------------------- */

const SPECIES_BY_ID = new Map(GREENERY.species.map((s) => [s.id, s]));

function insideAny(aabbList, x, z, margin) {
  return aabbList.some(
    (b) => x > b.minX - margin && x < b.maxX + margin && z > b.minZ - margin && z < b.maxZ + margin,
  );
}

/** 防止行道树落入任何主干道沥青行车道内 */
function onAnyMainRoad(x, z, pad = 2.0) {
  if (isOnWaibaiduApproach(x, z, pad)) return true;
  const bank = bankAt(z);
  for (const r of ROADS.list) {
    if (r.kind === 'bankOffset') {
      if (z < r.zFrom - 4 || z > r.zTo + 4) continue;
      const cx = (r.bank === 'puxi' ? bank.west : bank.east) + r.offset;
      if (Math.abs(x - cx) < r.width / 2 + pad) return true;
    } else if (r.kind === 'creekOffset') {
      if (x < r.xFrom - 4 || x > r.xTo + 4) continue;
      const hw = creekHalfWidthAt(Math.min(x, SUZHOU_CREEK.mouthX));
      const cz = SUZHOU_CREEK.centerZ + (r.bank === 'south' ? hw + r.offset : -hw - r.offset);
      if (Math.abs(z - cz) < r.width / 2 + 0.3) return true;
    } else if (r.puxiDistrict && r.kind === 'polyline' && Array.isArray(r.points)) {
      // 浦西腹地新增横向干道：行道树带与交叉口避让（只对新增路网生效，不影响既有树位）
      const pts = r.points;
      const limitSq = (r.width / 2 + pad) ** 2;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const vx = bx - ax;
        const vz = bz - az;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1e-6) continue;
        let t = ((x - ax) * vx + (z - az) * vz) / lenSq;
        t = Math.max(0, Math.min(1, t));
        const dx = x - (ax + vx * t);
        const dz = z - (az + vz * t);
        if (dx * dx + dz * dz < limitSq) return true;
      }
    }
  }
  return false;
}

function makeTree(spec, x, z, rand, scaleRange) {
  const y = heightAt(x, z);
  const s = scaleRange[0] + rand() * (scaleRange[1] - scaleRange[0]);
  const h = (spec.height[0] + rand() * (spec.height[1] - spec.height[0])) * s;
  const crown = (spec.crown[0] + rand() * (spec.crown[1] - spec.crown[0])) * s;
  return {
    species: spec.id,
    x: round2(x),
    y: round2(y),
    z: round2(z),
    height: round2(h),
    crown: round2(crown),
    scale: round2(s),
    yaw: round2(rand() * 360),
  };
}

function beltAlongBank(belt, rand, blocked) {
  const spec = SPECIES_BY_ID.get(belt.species);
  const out = [];
  const phase = belt.phase || 0;
  for (let z = belt.zFrom + phase; z <= belt.zTo; z += belt.step) {
    const b = bankAt(z);
    const baseX = belt.bank === 'puxi' ? b.west : b.east;
    const jitter = (rand() - 0.5) * 2 * (belt.jitter || 0);
    const x = baseX + belt.offset + jitter;
    const zz = z + (rand() - 0.5) * 2 * (belt.jitter || 0);
    if (isWater(x, zz)) continue;
    if (insideAny(blocked, x, zz, 2.5)) continue;
    if (onAnyMainRoad(x, zz, 1.5)) continue;
    out.push(makeTree(spec, x, zz, rand, belt.scale));
  }
  return out;
}

function beltAlongCreek(belt, rand, blocked) {
  const spec = SPECIES_BY_ID.get(belt.species);
  const out = [];
  const phase = belt.phase || 0;
  const isSouth = belt.bank === 'creek-south';
  for (let x = belt.xFrom + phase; x <= belt.xTo; x += belt.step) {
    const hw = creekHalfWidthAt(x);
    const zBase = SUZHOU_CREEK.centerZ + (isSouth ? hw + belt.offset : -hw - belt.offset);
    const jitter = (rand() - 0.5) * 2 * (belt.jitter || 0);
    const xx = x + jitter;
    const zz = zBase + jitter;
    if (isWater(xx, zz)) continue;
    if (insideAny(blocked, xx, zz, 2.5)) continue;
    if (onAnyMainRoad(xx, zz, 1.5)) continue;
    out.push(makeTree(spec, xx, zz, rand, belt.scale));
  }
  return out;
}

function beltAlongRoad(belt, rand, blocked) {
  const road = ROADS.list.find((r) => r.id === belt.road);
  const spec = SPECIES_BY_ID.get(belt.species);
  const out = [];
  if (!road || road.kind !== 'polyline') return out;

  const pts = road.points;
  const phase = belt.phase || 0;
  for (let seg = 0; seg < pts.length - 1; seg += 1) {
    const [x0, z0] = pts[seg];
    const [x1, z1] = pts[seg + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const nx = -dz / len;
    const nz = dx / len;
    for (let t = phase; t <= len; t += belt.step) {
      const cx = x0 + (dx / len) * t;
      const cz = z0 + (dz / len) * t;
      const x = cx + nx * belt.side * belt.offset;
      const z = cz + nz * belt.side * belt.offset;
      if (isWater(x, z)) continue;
      if (insideAny(blocked, x, z, 2.5)) continue;
      out.push(makeTree(spec, x, z, rand, belt.scale));
    }
  }
  return out;
}

function beltScatter(belt, rand, blocked) {
  const out = [];
  const [cx, cz] = belt.center;
  const [rx, rz] = belt.radius;
  let guard = 0;
  while (out.length < belt.count && guard < belt.count * 24) {
    guard += 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand());
    const x = cx + Math.cos(a) * rx * r;
    const z = cz + Math.sin(a) * rz * r;
    if (isWater(x, z)) continue;
    if (insideAny(blocked, x, z, 3)) continue;
    if (onAnyMainRoad(x, z, 2.0)) continue;
    const id = belt.species[Math.floor(rand() * belt.species.length)];
    out.push(makeTree(SPECIES_BY_ID.get(id), x, z, rand, belt.scale));
  }
  return out;
}

/**
 * 街区公园成簇乔木：替代原来「均匀撒点的小绿点」。
 * 每座公园用独立种子生成若干树簇，簇内 3~9 株高低错落地聚在 8~12 m 半径内；
 * 树簇避开十字/环路小径、中心广场与景观水池，形成真实的林地—草坪疏密节奏。
 */
function planParkGroves(blocked) {
  const groves = [];
  for (const spec of CITY_PARKS) {
    const g = spec.grove;
    const rand = mulberry32(g.seed);
    const { width: W, length: L } = parkSize(spec);
    const trees = [];
    let guard = 0;
    let placed = 0;
    while (placed < g.clusters && guard < g.clusters * 18) {
      guard += 1;
      const u = 0.1 + rand() * 0.8;
      const v = 0.08 + rand() * 0.84;
      // 让开十字小径
      if (Math.abs(u - 0.5) < 0.075 || Math.abs(v - 0.5) < 0.055) continue;
      // 让开中心广场
      if (spec.plaza && Math.abs(u - 0.5) < spec.plaza[0] / W + 0.045 && Math.abs(v - 0.5) < spec.plaza[1] / L + 0.045) continue;
      // 让开景观水池
      if (spec.pond && Math.abs(u - spec.pond.u) < (spec.pond.hw + 7) / W && Math.abs(v - spec.pond.v) < (spec.pond.hz + 7) / L) continue;
      // 让开环形步道（米制环半径）
      if (spec.paths === 'crossLoop') {
        const ru = Math.min(W * 0.33, 95) / W;
        const rv = Math.min(L * 0.33, 110) / L;
        const t = Math.hypot((u - 0.5) / ru, (v - 0.5) / rv);
        if (Math.abs(t - 1) < 0.14) continue;
      }
      placed += 1;
      const count = g.perCluster[0] + Math.floor(rand() * (g.perCluster[1] - g.perCluster[0] + 1));
      // 每簇一个整体高度系数，簇与簇之间才有明显的高低错落
      const clusterScale = 0.78 + rand() * 0.52;
      const scaleRange = [g.scale[0] * clusterScale, g.scale[1] * clusterScale];
      const spu = g.spread / W;
      const spv = g.spread / L;
      for (let k = 0; k < count; k += 1) {
        const a = rand() * Math.PI * 2;
        const r = Math.sqrt(rand());
        const uu = Math.max(0.03, Math.min(0.97, u + Math.cos(a) * spu * r));
        const vv = Math.max(0.03, Math.min(0.97, v + Math.sin(a) * spv * r));
        const [x, z] = parkPoint(spec, uu, vv);
        if (!parkInside(spec, x, z, 3)) continue;
        if (isWater(x, z) || insideAny(blocked, x, z, 2.5) || onAnyMainRoad(x, z, 1.0)) continue;
        const id = g.species[Math.floor(rand() * g.species.length)];
        trees.push(makeTree(SPECIES_BY_ID.get(id), x, z, rand, scaleRange));
      }
    }
    groves.push({ id: `grove:${spec.id}`, name: `${spec.name} · 成簇乔木`, count: trees.length, trees });
  }
  return groves;
}

function planTrees(buildings, bridges) {
  const rand = mulberry32(20261210);
  const blocked = [
    ...buildings.map((b) => b.aabb),
    ...bridges.map((b) => b.blockAabb),
    // 南浦大桥浦西螺旋引桥 + 浦东下坡落地引桥完整占地避让（外扩安全距离）
    { minX: -215, maxX: 55, minZ: 3480, maxZ: 3730 },
    { minX: -90, maxX: 1580, minZ: 3478, maxZ: 3548 },
    // 浦西地标（当代艺术博物馆主楼 + 烟囱 + 广场）整体避让
    PUXI_LANDMARKS.powerStationOfArt.aabb,
  ];

  const byBelt = [];
  const all = [];
  for (const belt of GREENERY.belts) {
    let trees;
    if (belt.scatter) trees = beltScatter(belt, rand, blocked);
    else if (belt.road) trees = beltAlongRoad(belt, rand, blocked);
    else if (belt.bank === 'creek-south' || belt.bank === 'creek-north') {
      trees = beltAlongCreek(belt, rand, blocked);
    } else trees = beltAlongBank(belt, rand, blocked);

    byBelt.push({ id: belt.id, name: belt.name, count: trees.length });
    all.push(...trees.map((t) => ({ ...t, belt: belt.id })));
  }

  // 街区公园成簇乔木走独立种子，绝不扰动上面既有行道树带的随机序列
  for (const grove of planParkGroves(blocked)) {
    byBelt.push({ id: grove.id, name: grove.name, count: grove.count });
    all.push(...grove.trees.map((t) => ({ ...t, belt: grove.id })));
  }

  const bySpecies = GREENERY.species.map((s) => {
    const list = all.filter((t) => t.species === s.id);
    return {
      id: s.id,
      name: s.name,
      latin: s.latin,
      form: s.form,
      count: list.length,
      heightRange: s.height,
      crownRange: s.crown,
      note: s.note,
    };
  });

  return {
    trees: all,
    byBelt,
    bySpecies,
    total: all.length,
    maxTop: round2(Math.max(...all.map((t) => t.y + t.height), 0)),
  };
}

/* -------------------------------------------------------------------------- */
/* 主入口                                                                      */
/* -------------------------------------------------------------------------- */

export function buildPlan() {
  const real = REAL_MODELS.map((e) => resolveBuilding(e, 'real'));
  const placeholders = PLACEHOLDERS.map((e) => resolveBuilding(e, 'placeholder'));
  const buildings = [...real, ...placeholders];
  const bridges = BRIDGES.map(resolveBridge);

  for (const b of real) b.placeY = b.pad.top;

  const trees = planTrees(buildings, bridges);
  const clearance = clearanceAudit(buildings, bridges);

  const heightSorted = [...buildings].sort((a, b) => b.height - a.height);
  const wetBuildings = buildings.filter((b) => b.wet > 0);

  return {
    bounds: SANDTABLE_BOUNDS,
    real,
    placeholders,
    buildings,
    bridges,
    trees,
    clearance,
    stats: {
      buildingCount: buildings.length,
      realCount: real.length,
      placeholderCount: placeholders.length,
      byBank: {
        puxi: buildings.filter((b) => b.bank === 'puxi').length,
        pudong: buildings.filter((b) => b.bank === 'pudong').length,
      },
      bridgeCount: bridges.length,
      supportCount: bridges.reduce((n, b) => n + b.supports.length, 0),
      seatedBuildings: buildings.filter((b) => b.seated).length,
      seatedSupports: bridges.reduce((n, b) => n + b.supports.filter((s) => s.seated).length, 0),
      wetBuildings: wetBuildings.map((b) => ({ id: b.id, name: b.name, wet: b.wet })),
      tallest: heightSorted.slice(0, 5).map((b) => ({ id: b.id, name: b.name, height: b.height })),
      maxPadAboveLowest: buildings.reduce(
        (m, b) => (b.pad.aboveLowest > m.pad.aboveLowest ? b : m),
        buildings[0],
      ),
    },
  };
}
