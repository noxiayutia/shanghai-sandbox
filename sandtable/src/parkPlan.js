/**
 * 街区公园平面解析（纯数学，零 three 依赖）
 * ===========================================================================
 * CITY_PARKS 里的每块公园都由「道路围合的矩形 / 圆角多边形」定义，坐标系分两种：
 *   - bank：横向以相对江岸的偏移（offsetW / offsetE）表示，随 bankAt(z) 弯曲，
 *           因此园区四条边界与同样用 bankOffset 定义的主干道严格平行；
 *   - rect：cx / cz / hx / hz 绝对矩形。
 *
 * 归一化园内坐标 u（横向 0=西 / 1=东）、v（纵向 0=北 / 1=南）是全模块的通用语言：
 * 园内小径、中心广场、景观水池、成簇乔木、沿边灌木带、配楼避让盒全部由此推导，
 * 保证「形状只定义一次」，不再出现椭圆绿饼与方块建筑打架的情况。
 */

import { bankAt } from './bund-field.js';

/** 把两种 frame 统一成 { bank, offsetW, offsetE, zFrom, zTo } */
export function parkFrame(spec) {
  const f = spec.frame;
  if (f.kind === 'bank') {
    return { bank: f.bank, offsetW: f.offsetW, offsetE: f.offsetE, zFrom: f.zFrom, zTo: f.zTo };
  }
  return {
    bank: null,
    offsetW: f.cx - f.hx,
    offsetE: f.cx + f.hx,
    zFrom: f.cz - f.hz,
    zTo: f.cz + f.hz,
  };
}

/** 归一化 (u, v) → 世界 (x, z) */
export function parkPoint(spec, u, v) {
  const f = parkFrame(spec);
  const z = f.zFrom + (f.zTo - f.zFrom) * v;
  const base = f.bank === 'puxi' ? bankAt(z).west : f.bank === 'pudong' ? bankAt(z).east : 0;
  return [base + f.offsetW + (f.offsetE - f.offsetW) * u, z];
}

/** 世界 (x, z) → 归一化 (u, v)，用于内部判定与避让 */
export function parkUV(spec, x, z) {
  const f = parkFrame(spec);
  const base = f.bank === 'puxi' ? bankAt(z).west : f.bank === 'pudong' ? bankAt(z).east : 0;
  return [
    (x - base - f.offsetW) / (f.offsetE - f.offsetW),
    (z - f.zFrom) / (f.zTo - f.zFrom),
  ];
}

export function parkSize(spec) {
  const f = parkFrame(spec);
  return { width: f.offsetE - f.offsetW, length: f.zTo - f.zFrom };
}

/**
 * 圆角多边形边界点列（顺序与 bund-terrain.js 的 roundedRectBoundary 一致，
 * 因此可直接喂给 buildPatchFromBoundary 而不翻转法线）。
 */
export function parkBoundary(spec, segsPerCorner = 5) {
  const { width, length } = parkSize(spec);
  const r = Math.min(spec.cornerR ?? 12, width * 0.45, length * 0.45);
  const ru = r / width;
  const rv = r / length;
  const corners = [
    [1 - ru, 1 - rv, 0, Math.PI / 2],
    [ru, 1 - rv, Math.PI / 2, Math.PI],
    [ru, rv, Math.PI, Math.PI * 1.5],
    [1 - ru, rv, Math.PI * 1.5, Math.PI * 2],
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

/** 圆角矩形内部判定（供树簇 / 灌木 / 配楼避让使用，inset 单位为米） */
export function parkInside(spec, x, z, inset = 0) {
  const { width, length } = parkSize(spec);
  const [u, v] = parkUV(spec, x, z);
  const iu = inset / width;
  const iv = inset / length;
  if (u < iu || u > 1 - iu || v < iv || v > 1 - iv) return false;
  const r = Math.min(spec.cornerR ?? 12, width * 0.45, length * 0.45);
  if (!r) return true;
  // 圆角处：到最近两条边的距离都小于 r 时，落在以 (r, r) 为圆心的 1/4 圆内才合格
  const dx = Math.min(u, 1 - u) * width;
  const dz = Math.min(v, 1 - v) * length;
  if (dx >= r || dz >= r) return true;
  return (r - dx) ** 2 + (r - dz) ** 2 <= r * r;
}

/**
 * 把园区切成若干 AABB 薄片（沿 z 方向），供背景配楼避让使用。
 * bank 类公园随岸线弯曲，单个 AABB 无法贴合，切片后误差小于一个切片内的岸线位移。
 */
export function parkBoxSlices(spec, slice = 60, margin = 8) {
  const f = parkFrame(spec);
  const total = f.zTo - f.zFrom;
  const n = Math.max(1, Math.ceil(total / slice));
  const dz = total / n;
  const boxes = [];
  for (let i = 0; i < n; i += 1) {
    const v0 = i / n;
    const v1 = (i + 1) / n;
    const [x0] = parkPoint(spec, 0, v0);
    const [x1] = parkPoint(spec, 0, v1);
    const [xa] = parkPoint(spec, 1, v0);
    const [xb] = parkPoint(spec, 1, v1);
    const minX = Math.min(x0, x1, xa, xb);
    const maxX = Math.max(x0, x1, xa, xb);
    boxes.push({
      minX: minX - margin,
      maxX: maxX + margin,
      minZ: f.zFrom + dz * i - margin,
      maxZ: f.zFrom + dz * (i + 1) + margin,
    });
  }
  return boxes;
}

/** 边界上等间距采样的「沿边灌木带」落点（内缩 inset 米） */
export function parkEdgePoints(spec, step = 7, inset = 4) {
  const { width, length } = parkSize(spec);
  const iu = inset / width;
  const iv = inset / length;
  const u0 = iu;
  const u1 = 1 - iu;
  const v0 = iv;
  const v1 = 1 - iv;
  const spanU = (u1 - u0) * width;
  const spanV = (v1 - v0) * length;
  const out = [];
  const nu = Math.max(2, Math.round(spanU / step));
  const nv = Math.max(2, Math.round(spanV / step));
  for (let i = 0; i <= nu; i += 1) {
    const u = u0 + ((u1 - u0) * i) / nu;
    out.push(parkPoint(spec, u, v0));
    out.push(parkPoint(spec, u, v1));
  }
  for (let j = 1; j < nv; j += 1) {
    const v = v0 + ((v1 - v0) * j) / nv;
    out.push(parkPoint(spec, u0, v));
    out.push(parkPoint(spec, u1, v));
  }
  return out;
}
