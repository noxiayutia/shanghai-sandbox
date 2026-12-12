/**
 * 河口地形场 —— 全场唯一的高程函数
 * ===========================================================================
 * 所有落地高度、四角标高、树底标高、桥墩承台标高都从 heightAt() 取。
 * 这里没有任何 three 依赖，Node 里也能直接跑。
 *
 * 地形不是「一块平板挖条河」，而是一个解析函数 h(x, z)：
 *   浦西滨江剖面 + 苏州河河槽 + 黄浦江主河槽 + 浦东缓坡 + 河口滩地
 * 全部在同一个函数里按离岸距离分段，岸线 / 河槽 / 缓坡的接缝天然连续。
 *
 * 苏州河与黄浦江的交汇是这一页最关键的地方：
 *   在 x = mouthX 处，浦西河槽的高程与主河槽的「河口凹陷」取同一个 t，
 *   所以两条扫掠带在公共边上顶点严格重合，不会裂口。
 */

import {
  HUANGPU_RIVER,
  SUZHOU_CREEK,
  PUXI_BUND,
  PUDONG_RIVERSIDE,
  SCENE_BOUNDS,
} from '../config/waibaidu-layout.js';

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
const DP = PUDONG_RIVERSIDE.profile;
const RELIEF = PUXI_BUND.relief;

/* -------------------------------------------------------------------------- */
/* 岸线                                                                        */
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
 * 苏州河在某个 x 处的半宽。河口段从 x = −40 开始放宽，
 * 到 mouthX 达到 46 m（河宽 92 m）。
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

/**
 * 两个不同波长的正弦叠加，幅度合计约 ±0.46 m。
 * 存在的意义是让「每栋建筑脚下必须水平」这条要求有真实的坡可考。
 */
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

/** 浦西竖向剖面，只依赖「离水际线的内退距离 d」 */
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

/** 浦东竖向剖面，只依赖「离东岸的内退距离 u」 */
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

/** 浦西地面（不含苏州河切槽） */
function puxiBase(x, z) {
  const d = bankAt(z).west - x;
  let y = puxiProfile(d);
  // 只有抬到台地以上才叠起伏，步道与车行道保持绝对平，
  // 不然铺装面会跟着地形扭曲，看着像一块翘起的板。
  if (d > PP.terraceDepth) {
    y += reliefAt(x, z) * smoothstep(0, 60, d - PP.terraceDepth);
  }
  return y;
}

/* -------------------------------------------------------------------------- */
/* 苏州河河槽                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * 苏州河切槽：在浦西地面上按 |z| 切一道梯形槽。
 * 河底平台宽 3 m，边坡水平宽 6 m —— 坡必须陡，否则水面交线在粗网格上会锯齿。
 */
function creekCut(x, z) {
  if (x > CREEK.mouthX + 0.01) return null;
  const hw = creekHalfWidthAt(x);
  const az = Math.abs(z);
  if (az >= hw + CREEK.bankBlend) return null;
  const t = smoothstep(hw + CREEK.bankBlend, hw - CREEK.bedFlat, az);
  return t;
}

/** 浦西地面：滨江剖面 + 苏州河河槽 + 河口滩地 */
function puxiGround(x, z) {
  let y = puxiBase(x, z);
  const t = creekCut(x, z);
  if (t !== null) y = lerp(y, CREEK.bedLevel, t);
  return applyShoal(x, z, y);
}

/* -------------------------------------------------------------------------- */
/* 黄浦江主河槽                                                                */
/* -------------------------------------------------------------------------- */

/**
 * 河槽横断面：只依赖离最近一岸的距离，保证江心两侧严格连续。
 * 岸壁必须陡：地形与江面（−3 m）的交线就是「水际线」，
 * 这里让岸顶在 1 m 内下到 −3.8 m，交线只有几十厘米的锯齿。
 */
function channelY(u, width) {
  const v = width - u;
  const near = Math.min(u, v);
  const top = u <= v ? PP.promenadeY : DP.bankY;

  if (near <= 1) return lerp(top, -3.8, near);
  if (near <= 45) return lerp(-3.8, -9.5, (near - 1) / 44);
  return lerp(-9.5, HUANGPU_RIVER.bedLevel, clamp01((near - 45) / 120));
}

/**
 * 河口凹陷：苏州河汇入黄浦江时，主河槽西岸在这一段被切开。
 * 在 x = mouthX 处与苏州河切槽取同一个 t，所以两条扫掠带的高程严格接上。
 */
function mouthFactor(x, z) {
  if (x < CREEK.mouthX) return 0;
  const fade = smoothstep(CREEK.mouthX + 60, CREEK.mouthX, x);
  if (fade <= 0) return 0;
  const az = Math.abs(z);
  const t = smoothstep(
    CREEK.mouthHalfWidth + CREEK.bankBlend,
    CREEK.mouthHalfWidth - CREEK.bedFlat,
    az,
  );
  return t * fade;
}

/* -------------------------------------------------------------------------- */
/* 河口滩地                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * 一块高出常水位的泥沙滩，压在河口北侧。
 * 椭圆内按 f = 1 − r² 抬起河床，中心到 shoal.top，边缘回落到河床以下。
 */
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

/* -------------------------------------------------------------------------- */
/* 出口                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * 全场高程。这是唯一入口，别的模块不要自己写剖面。
 * @param {number} x 东为正
 * @param {number} z 南为正
 * @returns {number} 米
 */
export function heightAt(x, z) {
  const b = bankAt(z);
  if (x < b.west) return puxiGround(x, z);
  if (x > b.east) {
    let y = pudongProfile(x - b.east);
    if (x - b.east > DP.terraceDepth) {
      y +=
        reliefAt(x, z) *
        PUDONG_RIVERSIDE.reliefScale *
        smoothstep(0, 80, x - b.east - DP.terraceDepth);
    }
    return y;
  }

  let y = channelY(x - b.west, b.width);
  const mouth = mouthFactor(x, z);
  if (mouth > 0) y = lerp(y, CREEK.bedLevel, mouth);
  return applyShoal(x, z, y);
}

/** 该点是否在水下 */
export function isWater(x, z) {
  return heightAt(x, z) < HUANGPU_RIVER.waterLevel - 0.02;
}

/** 该点是否在苏州河水面范围内（不含黄浦江主槽） */
export function isCreekWater(x, z) {
  if (x > CREEK.mouthX + 4) return false;
  if (Math.abs(z) > creekHalfWidthAt(x)) return false;
  return heightAt(x, z) < CREEK.waterLevel - 0.02;
}

/**
 * 扫掠用的 z 站表。
 * 苏州河两岸要加密到 3 m，否则 70 m 宽的河槽在 12 m 的站距下会被抹成一段斜槽；
 * 河口滩地的南北边界也落在这一段加密区里。
 */
export function buildStations(step = 12) {
  const { zMin, zMax } = SCENE_BOUNDS;
  const zs = [];
  for (let z = zMin; z <= zMax; z += step) zs.push(z);
  if (zs[zs.length - 1] < zMax) zs.push(zMax);

  for (let k = -CREEK.mouthHalfWidth - 16; k <= CREEK.mouthHalfWidth + 16; k += 3) {
    zs.push(k);
  }
  zs.push(0);

  return [...new Set(zs.map((z) => Math.round(z * 100) / 100))].sort((a, b) => a - b);
}

/** 沿 z 站表把黄浦江岸线连成折线，供道路 / 步道 / 挡墙复用 */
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
  const pts = [];
  for (let x = xFrom; x <= xTo + 1e-6; x += step) {
    const hw = creekHalfWidthAt(x);
    pts.push([x, bank === 'south' ? hw + offset : -hw - offset]);
  }
  if (pts.length === 0 || pts[pts.length - 1][0] < xTo - 1e-6) {
    const hw = creekHalfWidthAt(xTo);
    pts.push([xTo, bank === 'south' ? hw + offset : -hw - offset]);
  }
  return pts;
}

export const TERRAIN = {
  waterLevel: HUANGPU_RIVER.waterLevel,
  bedLevel: HUANGPU_RIVER.bedLevel,
  creek: CREEK,
  bounds: SCENE_BOUNDS,
};
