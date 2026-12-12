/**
 * 河口布局求解 —— 把 config/waibaidu-layout.js 的「意图」算成「能直接建模的数字」
 * ===========================================================================
 * 这一层解决四件事，全部是纯数学，不碰 three：
 *
 *   1. 落位：每栋建筑的 footprint 四角 / 世界 AABB / 朝向
 *   2. 找平：建筑与桥墩 / 桥台脚下的水平垫层标高
 *           顶面 = 脚下 5×5 采样最高点 + 50 mm（保证不埋）
 *           底面 = 最低点 − 1.2 m（保证不悬空）
 *   3. 净距：占位体互相净距、桥与建筑的净距、重叠清单
 *   4. 排树：按 GREENERY.belts 确定性地落在剖面上
 *
 * 四角高度、桥墩四角高度、净距、树种统计都在这里算完，
 * 页面和报告读到的是同一份数。
 */

import {
  REAL_MODELS,
  PLACEHOLDERS,
  BRIDGES,
  GREENERY,
  ROADS,
  SCENE_BOUNDS,
} from '../config/waibaidu-layout.js';
import { heightAt, bankAt, creekHalfWidthAt, isWater } from './waibaidu-field.js';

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

/**
 * 局部坐标 → 世界坐标。局部 +Z 是「正面」，rotation.y = yaw。
 * 与 three 的 Object3D.rotation.y 完全一致，所以模型直接套同一个 yaw 就行。
 */
export function toWorld(cx, cz, yawDeg, lx, lz) {
  const t = (yawDeg || 0) * DEG;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  return { x: cx + lx * cos + lz * sin, z: cz - lx * sin + lz * cos };
}

/** 接地轮廓的四个角，顺序：NE / SE / SW / NW（按世界方位标） */
export function footprintCorners(entry) {
  const { w, d } = entry.footprint;
  const [cx, cz] = entry.at;
  const locals = [
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
    [-w / 2, -d / 2],
  ];
  return locals.map(([lx, lz]) => {
    const p = toWorld(cx, cz, entry.yawDeg, lx, lz);
    return { ...p, y: heightAt(p.x, p.z) };
  });
}

/** 5×5 网格采样接地轮廓下的地形，比只取四角更稳（坡面上四角不是极值） */
function footprintSamples(entry) {
  const { w, d } = entry.footprint;
  const [cx, cz] = entry.at;
  const out = [];
  for (let i = 0; i < 5; i += 1) {
    for (let j = 0; j < 5; j += 1) {
      const lx = (i / 4 - 0.5) * w;
      const lz = (j / 4 - 0.5) * d;
      const p = toWorld(cx, cz, entry.yawDeg, lx, lz);
      out.push({ x: p.x, z: p.z, y: heightAt(p.x, p.z) });
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* 垫层                                                                        */
/* -------------------------------------------------------------------------- */

const PAD = {
  /** 垫层比 footprint 每边多出来多少，给勒脚 / 承台留一圈可见的边 */
  margin: 1.6,
  /** 顶面至少高出最高角点多少 —— 这条保证「不埋」 */
  lift: 0.05,
  /** 底面至少埋进最低角点多少 —— 这条保证「不悬空」 */
  sink: 1.2,
  /** 最薄也要有这么厚，否则薄得看不出是垫层 */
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

  // 顶面按 0.05 取整向上，避免出现 1.0000000002 这种标高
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
      size: {
        w: round2(entry.footprint.w + padSpec.margin * 2),
        d: round2(entry.footprint.d + padSpec.margin * 2),
      },
      /** 垫层顶面比最低角点高出多少 —— 也就是「台基看得见多高」 */
      aboveLowest: round2(padTop - groundMin),
    },
    /** 接地判定：顶面不低于任一角落、底面不高于任一角落 */
    seated: padTop >= groundMax && padBottom <= groundMin,
    wet,
  };
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

/* -------------------------------------------------------------------------- */
/* 建筑                                                                        */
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

/* -------------------------------------------------------------------------- */
/* 桥墩 / 桥台                                                                 */
/* -------------------------------------------------------------------------- */

function resolveBridge(spec) {
  const supports = spec.supports.map((s) => {
    const resolved = resolvePad(s, PIER_PAD);
    return {
      ...s,
      bridgeId: spec.id,
      bridgeName: spec.name,
      yaw: 0,
      ...resolved,
    };
  });

  const main = supports.find((s) => s.main) || supports[0];
  const deckAabb = {
    minX: round2(spec.at[0] - spec.width / 2),
    maxX: round2(spec.at[0] + spec.width / 2),
    minZ: round2(spec.at[1] - spec.length / 2),
    maxZ: round2(spec.at[1] + spec.length / 2),
  };

  return {
    ...spec,
    supports,
    mainSupport: main,
    deckAabb,
    /** 桥梁占位框（含桥台），排树与净距检查用 */
    blockAabb: {
      minX: round2(deckAabb.minX - 2),
      maxX: round2(deckAabb.maxX + 2),
      minZ: round2(deckAabb.minZ - 2),
      maxZ: round2(deckAabb.maxZ + 2),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 净距                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * 两个接地矩形之间的水平净距。
 * 所有建筑 yaw 都是 0 / ±90，世界 AABB 就是真实轮廓，不需要 OBB 分离轴。
 * @returns {number} 正数 = 净距，负数 = 重叠深度
 */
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
      if (gap < 60) {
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
    placeholderPairs,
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

/** 沿岸线排一列（黄浦江两岸） */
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
    out.push(makeTree(spec, x, zz, rand, belt.scale));
  }
  return out;
}

/** 沿苏州河岸线排一列 */
function beltAlongCreek(belt, rand, blocked) {
  const spec = SPECIES_BY_ID.get(belt.species);
  const out = [];
  const phase = belt.phase || 0;
  for (let x = belt.xFrom + phase; x <= belt.xTo; x += belt.step) {
    const hw = creekHalfWidthAt(x);
    const zBase = belt.bank === 'creek-south' ? hw + belt.offset : -hw - belt.offset;
    const jitter = (rand() - 0.5) * 2 * (belt.jitter || 0);
    const xx = x + jitter;
    const zz = zBase + jitter;
    if (isWater(xx, zz)) continue;
    if (insideAny(blocked, xx, zz, 2.5)) continue;
    out.push(makeTree(spec, xx, zz, rand, belt.scale));
  }
  return out;
}

/** 沿道路排一列（只用于南京东路这种 polyline） */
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

/** 椭圆绿地散植 */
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
    const id = belt.species[Math.floor(rand() * belt.species.length)];
    out.push(makeTree(SPECIES_BY_ID.get(id), x, z, rand, belt.scale));
  }
  return out;
}

function planTrees(buildings, bridges) {
  const rand = mulberry32(20261204);
  const blocked = [
    ...buildings.map((b) => b.aabb),
    ...bridges.map((b) => b.blockAabb),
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

  // 两栋正式模型的标高直接取垫层顶面 —— 模型自身的最低点就是 y = 0
  for (const b of real) b.placeY = b.pad.top;

  const trees = planTrees(buildings, bridges);
  const clearance = clearanceAudit(buildings, bridges);

  const heightSorted = [...buildings].sort((a, b) => b.height - a.height);
  const wetBuildings = buildings.filter((b) => b.wet > 0);

  return {
    bounds: SCENE_BOUNDS,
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
      mainPierCount: bridges.reduce((n, b) => n + b.supports.filter((s) => s.main).length, 0),
      tallest: heightSorted.slice(0, 5).map((b) => ({ id: b.id, name: b.name, height: b.height })),
      maxPadAboveLowest: buildings.reduce(
        (m, b) => (b.pad.aboveLowest > m.pad.aboveLowest ? b : m),
        buildings[0],
      ),
      maxPadAboveLowestLandmark: buildings
        .filter((b) => b.sourceId !== 'estimate-only')
        .reduce((m, b) => (b.pad.aboveLowest > m.pad.aboveLowest ? b : m), buildings[0]),
      wetBuildings: wetBuildings.map((b) => ({ id: b.id, name: b.name, wet: b.wet })),
      seatedBuildings: buildings.filter((b) => b.seated).length,
      seatedSupports: bridges.reduce((n, b) => n + b.supports.filter((s) => s.seated).length, 0),
    },
  };
}
