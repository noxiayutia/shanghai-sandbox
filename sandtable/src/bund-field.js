/**
 * 总沙盘统一地形场 —— 全场唯一的高程函数
 * ===========================================================================
 * 合并了原外滩全景高程场（bund-field.js）与外白渡桥河口高程场（waibaidu-field.js）：
 *   浦西滨江剖面 + 苏州河扩口切槽 + 河口泥沙滩 + 黄浦江主槽（含世博西南弯道）+ 浦东缓坡
 * 全部在同一个解析函数 heightAt(x, z) 中分段定义，任何相邻网格公共边天然连续。
 *
 * 本文件零 three 依赖，Node 中可直接运行验证。
 */

import {
  HUANGPU_RIVER,
  SUZHOU_CREEK,
  PUXI_BUND,
  PUDONG_LUJIAZUI,
  BRIDGES,
  ROADS,
  SANDTABLE_BOUNDS,
} from '../config/bund-layout.js';

/* -------------------------------------------------------------------------- */
/* 小工具                                                                      */
/* -------------------------------------------------------------------------- */

export const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

const SECTIONS = HUANGPU_RIVER.sections;
const CREEK = SUZHOU_CREEK;
const PP = PUXI_BUND.profile;
const DP = PUDONG_LUJIAZUI.profile;
const RELIEF = PUXI_BUND.relief;

/* -------------------------------------------------------------------------- */
/* 岸线与苏州河半宽                                                            */
/* -------------------------------------------------------------------------- */

/**
 * 取某个 z 处的黄浦江横断面。z 超出站表两端就按端站的值外推。
 * @returns {{west:number, east:number, width:number, z:number}}
 */
export function bankAt(z) {
  const first = SECTIONS[0];
  const last = SECTIONS[SECTIONS.length - 1];

  let west;
  let width;
  if (z <= first.z) {
    west = first.west;
    width = first.width;
  } else if (z >= last.z) {
    west = last.west;
    width = last.width;
  } else {
    let i = 0;
    while (i < SECTIONS.length - 2 && z > SECTIONS[i + 1].z) i += 1;
    const a = SECTIONS[i];
    const b = SECTIONS[i + 1];
    const t = (z - a.z) / (b.z - a.z);
    west = lerp(a.west, b.west, t);
    width = lerp(a.width, b.width, t);
  }
  return { z, west, width, east: west + width };
}

/**
 * 苏州河在某个 x 处的半宽。河口段从 mouthBlendStart 开始平滑放宽至 mouthHalfWidth。
 */
export function creekHalfWidthAt(x) {
  if (x <= CREEK.mouthBlendStart) return CREEK.halfWidth;
  if (x >= CREEK.mouthX) return CREEK.mouthHalfWidth;
  return lerp(
    CREEK.halfWidth,
    CREEK.mouthHalfWidth,
    smoothstep(CREEK.mouthBlendStart, CREEK.mouthX, x),
  );
}

/* -------------------------------------------------------------------------- */
/* 微地形起伏                                                                  */
/* -------------------------------------------------------------------------- */

export function reliefAt(x, z) {
  const a =
    RELIEF.ampA *
    Math.sin(x * RELIEF.freqAx + RELIEF.phaseAx) *
    Math.cos(z * RELIEF.freqAz + RELIEF.phaseAz);
  const b =
    RELIEF.ampB *
    Math.sin(x * RELIEF.freqBx + RELIEF.phaseBx) *
    Math.sin(z * RELIEF.freqBz);
  return a + b;
}

/* -------------------------------------------------------------------------- */
/* 浦西 / 浦东竖向剖面                                                         */
/* -------------------------------------------------------------------------- */

function puxiProfile(d) {
  if (d <= PP.promenadeDepth) return PP.promenadeY;
  if (d <= PP.kerbDepth) {
    return lerp(PP.promenadeY, PP.roadY, (d - PP.promenadeDepth) / (PP.kerbDepth - PP.promenadeDepth));
  }
  if (d <= PP.roadDepth) return PP.roadY;
  if (d <= PP.terraceDepth) {
    return lerp(PP.roadY, PP.terraceY, (d - PP.roadDepth) / (PP.terraceDepth - PP.roadDepth));
  }
  return PP.terraceY + PP.inlandRise * smoothstep(0, PP.inlandRiseRun, d - PP.terraceDepth);
}

function pudongProfile(u) {
  if (u <= 0) return DP.bankY;
  if (u <= DP.crestDepth) return lerp(DP.bankY, DP.crestY, u / DP.crestDepth);
  if (u <= DP.promenadeDepth) return DP.crestY;
  if (u <= DP.roadInnerDepth) {
    return lerp(DP.crestY, DP.roadY, (u - DP.promenadeDepth) / (DP.roadInnerDepth - DP.promenadeDepth));
  }
  if (u <= DP.roadDepth) return DP.roadY;
  if (u <= DP.terraceDepth) {
    return lerp(DP.roadY, DP.terraceY, (u - DP.roadDepth) / (DP.terraceDepth - DP.roadDepth));
  }
  return DP.terraceY + DP.inlandRise * smoothstep(0, DP.inlandRiseRun, u - DP.terraceDepth);
}

/* -------------------------------------------------------------------------- */
/* 苏州河河槽与河口滩地                                                        */
/* -------------------------------------------------------------------------- */

function creekCut(x, z) {
  const west = bankAt(z).west;
  if (x > west + 0.01) return null;
  const hw = creekHalfWidthAt(x);
  const az = Math.abs(z - CREEK.centerZ);
  if (az >= hw + CREEK.bankBlend) return null;
  return smoothstep(hw + CREEK.bankBlend, hw - CREEK.bedFlat, az);
}

function mouthFactor(x, z) {
  const west = bankAt(z).west;
  if (x < west - 0.01) return 0;
  const fade = smoothstep(west + 60, west, x);
  if (fade <= 0) return 0;
  const az = Math.abs(z - CREEK.centerZ);
  const t = smoothstep(
    CREEK.mouthHalfWidth + CREEK.bankBlend,
    CREEK.mouthHalfWidth - CREEK.bedFlat,
    az,
  );
  return t * fade;
}

function applyShoal(x, z, y) {
  const s = CREEK.shoal;
  const nx = (x - s.center[0]) / s.radius[0];
  const nz = (z - s.center[1]) / s.radius[1];
  const r2 = nx * nx + nz * nz;
  if (r2 >= 1) return y;
  const f = 1 - r2;
  const target = s.top - (1 - f) * s.falloff;
  return Math.max(y, target);
}

function puxiGround(x, z) {
  const d = bankAt(z).west - x;
  let y = puxiProfile(d);
  if (d > PP.terraceDepth) {
    y += reliefAt(x, z) * smoothstep(0, 60, d - PP.terraceDepth);
  }
  const t = creekCut(x, z);
  if (t !== null) y = lerp(y, CREEK.bedLevel, t);
  return applyShoal(x, z, y);
}

function pudongGround(x, z, u) {
  let y = pudongProfile(u);
  if (u > DP.terraceDepth) {
    y += reliefAt(x, z) * PUDONG_LUJIAZUI.reliefScale * smoothstep(0, 80, u - DP.terraceDepth);
  }
  return y;
}

function channelY(u, width) {
  const v = width - u;
  const near = Math.min(u, v);
  const top = u <= v ? PP.promenadeY : DP.bankY;

  if (near <= 1) return lerp(top, -3.8, near);
  if (near <= 45) return lerp(-3.8, -9.5, (near - 1) / 44);
  return lerp(-9.5, HUANGPU_RIVER.bedLevel, clamp01((near - 45) / 120));
}

/* -------------------------------------------------------------------------- */
/* 出口                                                                        */
/* -------------------------------------------------------------------------- */

export function heightAt(x, z) {
  const { west, east, width } = bankAt(z);
  if (x < west) return puxiGround(x, z);
  if (x > east) return pudongGround(x, z, x - east);

  let y = channelY(x - west, width);
  const mouth = mouthFactor(x, z);
  if (mouth > 0) y = lerp(y, CREEK.bedLevel, mouth);
  return applyShoal(x, z, y);
}

export function isWater(x, z) {
  return heightAt(x, z) < HUANGPU_RIVER.waterLevel - 0.02;
}

export function isCreekWater(x, z) {
  if (x > CREEK.mouthX + 4) return false;
  if (Math.abs(z - CREEK.centerZ) > creekHalfWidthAt(x)) return false;
  return heightAt(x, z) < CREEK.waterLevel - 0.02;
}

/**
 * 扫掠用的 z 站表：
 *   - 苏州河口区间 (centerZ ± 62 m) 加密到 3 m，确保 70~92 m 河槽与滩地轮廓清晰
 *   - 核心外滩段 (-1100 ~ 1200) 步长 14 m
 *   - 南外滩至世博段 (1200 ~ 6450) 步长 22 m，在 7.55 km 大跨度下兼顾精度与面数
 */
export function buildStations(step = 18) {
  const { zMin, zMax } = SANDTABLE_BOUNDS;
  const zs = [];

  for (let z = zMin; z <= 1200; z += Math.min(step, 14)) zs.push(z);
  for (let z = 1200; z <= zMax; z += Math.max(step, 22)) zs.push(z);
  if (zs[zs.length - 1] < zMax) zs.push(zMax);

  // 苏州河两岸与滩地加密到 3 m
  for (let k = -CREEK.mouthHalfWidth - 16; k <= CREEK.mouthHalfWidth + 16; k += 3) {
    zs.push(CREEK.centerZ + k);
  }
  zs.push(CREEK.centerZ);

  // 纳入所有河道断面控制点，保证弯道转折精确
  for (const s of SECTIONS) {
    if (s.z >= zMin && s.z <= zMax) zs.push(s.z);
  }

  return [...new Set(zs.map((z) => Math.round(z * 100) / 100))].sort((a, b) => a - b);
}

export function bankPolyline(bank, zFrom, zTo, offset, step = 12) {
  const pts = [];
  for (let z = zFrom; z <= zTo + 1e-6; z += step) {
    const b = bankAt(z);
    pts.push([(bank === 'puxi' ? b.west : b.east) + offset, z]);
  }
  if (pts.length === 0 || pts[pts.length - 1][1] < zTo - 1e-6) {
    const b = bankAt(zTo);
    pts.push([(bank === 'puxi' ? b.west : b.east) + offset, zTo]);
  }
  return pts;
}

/** 沿苏州河岸线连成折线。offset 为正 = 离开河岸向陆侧。 */
export function creekPolyline(bank, xFrom, xTo, offset, step = 12) {
  const isSouth = bank === 'south' || bank === 'creek-south';
  const pts = [];
  for (let x = xFrom; x <= xTo + 1e-6; x += step) {
    const hw = creekHalfWidthAt(x);
    pts.push([x, CREEK.centerZ + (isSouth ? hw + offset : -hw - offset)]);
  }
  if (pts.length === 0 || pts[pts.length - 1][0] < xTo - 1e-6) {
    const hw = creekHalfWidthAt(xTo);
    pts.push([xTo, CREEK.centerZ + (isSouth ? hw + offset : -hw - offset)]);
  }
  return pts;
}

export const TERRAIN = {
  waterLevel: HUANGPU_RIVER.waterLevel,
  bedLevel: HUANGPU_RIVER.bedLevel,
  creek: CREEK,
  bounds: SANDTABLE_BOUNDS,
};

/* -------------------------------------------------------------------------- */
/* 外白渡桥南北过渡走廊唯一数学基准（桥体、渐缩道路、路口广场、车流与避让共用） */
/* -------------------------------------------------------------------------- */

const WAIBAIDU_BRIDGE = BRIDGES.find((b) => b.id === 'waibaidu');
const SOUTH_ROAD = ROADS.list.find((r) => r.id === 'zhongshan-east-south');
const NORTH_ROAD = ROADS.list.find((r) => r.id === 'zhongshan-east-north');
const SOUTH_SUZHOU_ROAD = ROADS.list.find((r) => r.id === 'south-suzhou');
const NORTH_SUZHOU_ROAD = ROADS.list.find((r) => r.id === 'north-suzhou');

const wbYaw = ((WAIBAIDU_BRIDGE?.yawDeg || 0) * Math.PI) / 180;
const wbSinY = Math.sin(wbYaw);
const wbCosY = Math.cos(wbYaw);
const wbTanY = Math.tan(wbYaw);
const wbBx = WAIBAIDU_BRIDGE ? WAIBAIDU_BRIDGE.at[0] : 69.6;
const wbBz = WAIBAIDU_BRIDGE ? WAIBAIDU_BRIDGE.at[1] : -600;
const wbHalfL = (WAIBAIDU_BRIDGE?.length ?? 106.7) / 2;
const wbApproachRun = WAIBAIDU_BRIDGE?.approachRun ?? 8;
const wbRoadWidth = WAIBAIDU_BRIDGE?.roadWidth ?? (WAIBAIDU_BRIDGE?.width ?? 18.4) - 8.4;

/** 外白渡桥南北桥头与两岸道路衔接的唯一参数集合 */
export const WAIBAIDU_CORRIDOR = {
  bridgeAt: [wbBx, wbBz],
  yaw: wbYaw,
  sinY: wbSinY,
  cosY: wbCosY,
  tanY: wbTanY,
  halfLength: wbHalfL,
  approachRun: wbApproachRun,
  bridgeRoadWidth: wbRoadWidth,
  // 南端：桥南引桥末端 z ≈ -538.68，直线对中段至 -524，不对称梯形渐缩至 -415（提前 ~77 m 避开纪念塔）
  southPortalZ: wbBz + wbHalfL * wbCosY,
  southApproachEndZ: wbBz + (wbHalfL + wbApproachRun) * wbCosY,
  southNarrowZ: -524,
  southWideZ: SOUTH_ROAD ? SOUTH_ROAD.zFrom : -415,
  southWideWidth: SOUTH_ROAD ? SOUTH_ROAD.width : 36,
  southRoadOffset: SOUTH_ROAD ? SOUTH_ROAD.offset : -60,
  // 北端：桥北门架 z ≈ -653.32、引桥末端 z ≈ -661.32，先沿桥轴直行至 -676（总直段约 22.7 m），再经 50 m 梯形渐宽至 -726 接入东大名路
  northPortalZ: wbBz - wbHalfL * wbCosY,
  northApproachEndZ: wbBz - (wbHalfL + wbApproachRun) * wbCosY,
  northNarrowZ: -676,
  northWideZ: NORTH_ROAD ? NORTH_ROAD.zTo : -726,
  northWideWidth: NORTH_ROAD ? NORTH_ROAD.width : 22,
  northRoadOffset: NORTH_ROAD ? NORTH_ROAD.offset : -60,
  // 南/北苏州路弯曲接入段与圆角 T 字路口参数
  southSuzhouStartX: SOUTH_SUZHOU_ROAD ? SOUTH_SUZHOU_ROAD.xTo : 12,
  southSuzhouEndX: 54,
  southSuzhouStartW: SOUTH_SUZHOU_ROAD ? SOUTH_SUZHOU_ROAD.width : 20,
  southSuzhouEndW: 16,
  southJunctionZ: -528.0,
  northSuzhouStartX: NORTH_SUZHOU_ROAD ? NORTH_SUZHOU_ROAD.xTo : 18,
  northSuzhouEndX: 59,
  northSuzhouStartW: NORTH_SUZHOU_ROAD ? NORTH_SUZHOU_ROAD.width : 18,
  northSuzhouEndW: 14.0,
  northJunctionZ: -678.0,
};

/** 按桥体局部 Z 取世界中心线 (x, z) */
export function waibaiduAxisAtLocalZ(localZ) {
  return [wbBx + localZ * wbSinY, wbBz + localZ * wbCosY];
}

/** 按世界 Z 取外白渡桥中心轴线延长线的 X 坐标 */
export function waibaiduAxisX(z) {
  return wbBx + (z - wbBz) * wbTanY;
}

/**
 * 采样外白渡桥南北主干道过渡断面（z ∈ [northWideZ, southWideZ]）
 * 返回严格一致的左/右缘坐标、中心轴与实时路宽。
 */
export function sampleWaibaiduCorridor(z) {
  const C = WAIBAIDU_CORRIDOR;
  const hwBridge = C.bridgeRoadWidth / 2;

  // 1. 南端不对称渐缩段（提前 ~77 m 开始，东缘优先内收避开纪念塔，西缘同步平滑收束无凸肩）
  if (z >= C.southNarrowZ && z <= C.southWideZ) {
    const u = clamp01((C.southWideZ - z) / (C.southWideZ - C.southNarrowZ));
    const sEast = smoothstep(0.0, 0.72, u);
    const sWest = smoothstep(0.0, 1.0, u);
    const wideCx = bankAt(z).west + C.southRoadOffset;
    const wideHalf = C.southWideWidth / 2;
    const bridgeCx = waibaiduAxisX(z);
    const leftX = lerp(wideCx - wideHalf, bridgeCx - hwBridge, sWest);
    const rightX = lerp(wideCx + wideHalf, bridgeCx + hwBridge, sEast);
    return {
      z,
      leftX,
      rightX,
      cx: (leftX + rightX) / 2,
      width: rightX - leftX,
      u,
      region: 'south-taper',
    };
  }

  // 2. 南端对中直段 / 桥身 / 北端对中直段（严格锁定桥轴与 bridgeRoadWidth）
  if (z >= C.northNarrowZ && z < C.southNarrowZ) {
    const cx = waibaiduAxisX(z);
    return {
      z,
      leftX: cx - hwBridge,
      rightX: cx + hwBridge,
      cx,
      width: C.bridgeRoadWidth,
      u: 1,
      region: z > C.southApproachEndZ ? 'south-collar' : z < C.northApproachEndZ ? 'north-collar' : 'bridge',
    };
  }

  // 3. 北端 42 m 平滑对称梯形渐缩段（bridgeRoadWidth 10 m → 4 车道东大名路 22 m）
  if (z >= C.northWideZ && z < C.northNarrowZ) {
    const v = clamp01((C.northNarrowZ - z) / (C.northNarrowZ - C.northWideZ));
    const s = smoothstep(0, 1, v);
    const wideCx = bankAt(z).west + C.northRoadOffset;
    const bridgeCx = waibaiduAxisX(z);
    const cx = lerp(bridgeCx, wideCx, s);
    const width = lerp(C.bridgeRoadWidth, C.northWideWidth, s);
    return {
      z,
      leftX: cx - width / 2,
      rightX: cx + width / 2,
      cx,
      width,
      v,
      region: 'north-taper',
    };
  }

  // 区间外回退至直段参数
  const isNorth = z < C.northWideZ;
  const cx = bankAt(z).west + (isNorth ? C.northRoadOffset : C.southRoadOffset);
  const width = isNorth ? C.northWideWidth : C.southWideWidth;
  return { z, leftX: cx - width / 2, rightX: cx + width / 2, cx, width, region: isNorth ? 'north-main' : 'south-main' };
}

/**
 * 采样南/北苏州路东端弯曲过渡段断面，平顺接入桥头圆角 T 字路口广场。
 * @param {'south'|'north'} side
 * @param {number} x
 */
export function sampleSuzhouApproach(side, x) {
  const C = WAIBAIDU_CORRIDOR;
  const isSouth = side === 'south';
  const x0 = isSouth ? C.southSuzhouStartX : C.northSuzhouStartX;
  const x1 = isSouth ? C.southSuzhouEndX : C.northSuzhouEndX;
  const w0 = isSouth ? C.southSuzhouStartW : C.northSuzhouStartW;
  const w1 = isSouth ? C.southSuzhouEndW : C.northSuzhouEndW;
  const zEnd = isSouth ? C.southJunctionZ : C.northJunctionZ;

  const u = clamp01((x - x0) / (x1 - x0));
  const hw0 = creekHalfWidthAt(x0);
  const offset = isSouth ? (SOUTH_SUZHOU_ROAD?.offset ?? 16) : (NORTH_SUZHOU_ROAD?.offset ?? 16);
  const z0 = CREEK.centerZ + (isSouth ? hw0 + offset : -(hw0 + offset));

  // 北岸收紧外缘半径并贴近苏州河/桥头内侧平稳起弯，消除急弯折角并与俄罗斯领事馆保持 ≥ 6 m 完整人行道
  const sPos = isSouth ? smoothstep(0, 1, u) : Math.pow(smoothstep(0, 1, u), 1.45);
  const sWidth = smoothstep(0, 1, u);
  const cz = lerp(z0, zEnd, sPos);
  const width = lerp(w0, w1, sWidth);
  return {
    x,
    cz,
    northZ: cz - width / 2,
    southZ: cz + width / 2,
    width,
    u,
  };
}

/** 判断点 (x, z) 是否落入外白渡桥南北渐缩带、弯曲苏州路接入段或圆角路口广场（供排树与配楼避让） */
export function isOnWaibaiduApproach(x, z, pad = 2.0) {
  const C = WAIBAIDU_CORRIDOR;
  // 1. 南北主干道过渡带（含桥头直段）
  if (z >= C.northWideZ - pad && z <= C.southWideZ + pad) {
    const cs = sampleWaibaiduCorridor(z);
    if (x >= cs.leftX - pad && x <= cs.rightX + pad) return true;
  }
  // 2. 南苏州路东端弯曲段 + 南桥头圆角路口广场
  if (x >= C.southSuzhouStartX - pad && x <= C.bridgeAt[0] + C.bridgeRoadWidth / 2 + pad && z >= -544 - pad && z <= -512 + pad) {
    const ss = sampleSuzhouApproach('south', Math.min(Math.max(x, C.southSuzhouStartX), C.southSuzhouEndX));
    if (x <= C.southSuzhouEndX + 1 && z >= ss.northZ - pad && z <= ss.southZ + pad) return true;
    // 南 T 字路口广场范围
    if (x >= C.southSuzhouEndX - 2 && z >= C.southApproachEndZ - 2 - pad && z <= C.southJunctionZ + C.southSuzhouEndW / 2 + 8 + pad) {
      const cs = sampleWaibaiduCorridor(z);
      if (x <= cs.rightX + pad) return true;
    }
  }
  // 3. 北苏州路东端弯曲段 + 北桥头圆角路口广场
  if (x >= C.northSuzhouStartX - pad && x <= C.bridgeAt[0] + C.bridgeRoadWidth / 2 + 6 + pad && z >= -702 - pad && z <= -640 + pad) {
    const ns = sampleSuzhouApproach('north', Math.min(Math.max(x, C.northSuzhouStartX), C.northSuzhouEndX));
    if (x <= C.northSuzhouEndX + 1 && z >= ns.northZ - pad && z <= ns.southZ + pad) return true;
    // 北 T 字路口广场范围
    if (x >= C.northSuzhouEndX - 2 && z >= C.northJunctionZ - C.northSuzhouEndW / 2 - 8 - pad && z <= C.northApproachEndZ + 2 + pad) {
      const cs = sampleWaibaiduCorridor(z);
      if (x <= cs.rightX + pad) return true;
    }
  }
  return false;
}
