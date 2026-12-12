/**
 * 城市肌理与街景上下文模块（严格控制 Draw Call 的第二阶段升级）
 * ===========================================================================
 * 1. 程序化 CanvasTexture 工厂（暖化色值统一取自 daylightTheme.js 的 WARM_PALETTE）：
 *    - 城市地面微噪点 + 街区网格纹理（供 bund-terrain.js 替换纯米黄底板）
 *    - 公园草坪微肌理纹理（供绿地贴图）
 *    - 沥青颗粒 + 白色虚实车道线纹理（供道路带状网格）
 *    - 3 套建筑立面窗格纹理（浦东现代玻璃幕墙 / 浦西近代街区 / 现代住宅板楼）
 * 2. 空间网格 + 包围盒 + 道路/绿地/水域避让检测，批量生成 ~1000+ 低多边形城市背景配楼，
 *    全部合批为 3 组主体 InstancedMesh + 1 组屋顶机房 InstancedMesh，白底材质 + setColorAt 色差。
 * 3. 陆家嘴环岛（世纪大道 × 陆家嘴环路交汇处）圆形高架天桥「明珠环」+ InstancedMesh 批量路灯与斑马线。
 * 4. 陆家嘴中心绿地、外滩与浦东沿江带低矮灌木丛（InstancedMesh 批量渲染）。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ROADS,
  CITY_PARKS,
  PUXI_LILONG,
  SUZHOU_CREEK,
  SANDTABLE_BOUNDS,
} from '../config/bund-layout.js';
import {
  heightAt,
  bankAt,
  creekHalfWidthAt,
  isWater,
  isCreekWater,
  bankPolyline,
  creekPolyline,
  isOnWaibaiduApproach,
} from './bund-field.js';
import { WARM_PALETTE } from './daylightTheme.js';
import { parkBoxSlices, parkEdgePoints, parkPoint, parkInside } from './parkPlan.js';
import { buildPuxiLandmark, PUXI_LANDMARK_AABB } from './puxiLandmark.js';

/* -------------------------------------------------------------------------- */
/* 确定性随机数                                                                */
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

/** 由坐标得到稳定的 0~1 伪随机（不消耗 rng 序列，供浦西屋顶分色使用） */
function hash01(x, z, seed = 0) {
  const v = Math.sin(x * (0.731 + seed * 0.13) + z * (1.317 + seed * 0.29) + seed * 19.19) * 43758.5453;
  return v - Math.floor(v);
}

/* -------------------------------------------------------------------------- */
/* 1. 程序化 CanvasTexture（地表 / 草坪 / 沥青道路 / 建筑立面）                 */
/* -------------------------------------------------------------------------- */

const textureCache = new Map();

function configureRepeatingTexture(canvas, anisotropy = 8) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 周期无缝 2D 数值噪声（多尺度 fBM，用于彻底消除地面瓷砖方格感）
 */
function periodicNoise2D(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const hash = (ix, iy) => {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    let h = Math.imul(wx * 374761393 + wy * 668265263 + seed * 1442695041, 1274126177);
    h = (h ^ (h >>> 13)) >>> 0;
    return (h % 10000) / 10000;
  };

  const n00 = hash(x0, y0);
  const n10 = hash(x0 + 1, y0);
  const n01 = hash(x0, y0 + 1);
  const n11 = hash(x0 + 1, y0 + 1);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * 城市铺装地面纹理：无方格瓷砖线，采用多尺度无缝 fBM 噪点 + 混凝土/沥青微颗粒，
 * 色调压暗至中暖灰，拉出与浅色建筑之间的清晰底图反差。
 */
export function getUrbanGroundTexture(variant = 'puxi', anisotropy = 8) {
  const key = `ground:${variant}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const isPudong = variant === 'pudong';
  // 暖石灰基色（三模式共享：日昼呈温润石灰岩，日落自然偏暖，夜景由暗部/夜景贴图主导）
  const [baseR, baseG, baseB] = isPudong ? WARM_PALETTE.ground.pudong : WARM_PALETTE.ground.puxi;
  const seed = isPudong ? 41 : 17;
  const rng = mulberry32(isPudong ? 202602 : 202601);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      // 4 阶无缝周期 fBM（大尺度地坪明暗起伏 + 中细混凝土肌理）
      const n1 = periodicNoise2D(u, v, 4, seed);
      const n2 = periodicNoise2D(u, v, 8, seed + 13);
      const n3 = periodicNoise2D(u, v, 16, seed + 29);
      const n4 = periodicNoise2D(u, v, 32, seed + 53);
      const fbm = n1 * 0.44 + n2 * 0.28 + n3 * 0.18 + n4 * 0.1;

      // 细微沥青/水泥骨料颗粒
      const grain = (rng() - 0.5) * 14;
      const drift = (fbm - 0.5) * 30 + grain;
      // 轻微暖冷色温漂移
      const warmShift = (n2 - 0.5) * 8;

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(baseR + drift + warmShift)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(baseG + drift + warmShift * 0.4)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(baseB + drift - warmShift * 0.5)));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = configureRepeatingTexture(canvas, anisotropy);
  textureCache.set(key, tex);
  return tex;
}

/**
 * 公园草坪纹理（柔和草地色斑、修剪纹理与细碎噪点）
 */
export function getParkLawnTexture(anisotropy = 8) {
  const key = 'ground:lawn';
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(202603);

  ctx.fillStyle = WARM_PALETTE.lawn.base;
  ctx.fillRect(0, 0, size, size);

  // 柔和修剪带
  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? 'rgba(255,255,240,0.05)' : 'rgba(35,55,25,0.05)';
    ctx.fillRect(0, y, size, 16);
  }

  // 有机草地明暗斑块
  for (let i = 0; i < 180; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 8 + rng() * 24;
    ctx.fillStyle = rng() > 0.5 ? WARM_PALETTE.lawn.patchLight : WARM_PALETTE.lawn.patchDark;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 细草粒噪点
  for (let i = 0; i < 3800; i += 1) {
    ctx.fillStyle = rng() > 0.5 ? WARM_PALETTE.lawn.grainLight : WARM_PALETTE.lawn.grainDark;
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  const tex = configureRepeatingTexture(canvas, anisotropy);
  textureCache.set(key, tex);
  return tex;
}

/**
 * 程序化沥青路面纹理（沥青颗粒 + 边缘白实线 + 虚线车道分隔 + 双黄/白中心线）
 * UV 约定：u 跨路宽 [0, 1]，v 沿路长平铺
 */
export function getAsphaltRoadTexture(lanes = 6, anisotropy = 8) {
  const laneKey = lanes >= 8 ? 8 : lanes >= 6 ? 6 : 4;
  const key = `road:asphalt:${laneKey}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(202610 + laneKey);

  // 暖炭灰沥青底色（原冷蓝灰 #4c5054）
  ctx.fillStyle = WARM_PALETTE.asphalt.road;
  ctx.fillRect(0, 0, w, h);

  // 轮迹微弱磨损带
  const halfLanes = laneKey / 2;
  const usableW = w * 0.88;
  const leftEdge = w * 0.06;
  const laneW = usableW / laneKey;
  for (let i = 0; i < laneKey; i += 1) {
    const cx = leftEdge + (i + 0.5) * laneW;
    ctx.fillStyle = WARM_PALETTE.asphalt.wear;
    ctx.fillRect(cx - laneW * 0.24, 0, laneW * 0.14, h);
    ctx.fillRect(cx + laneW * 0.1, 0, laneW * 0.14, h);
  }

  // 沥青骨料颗粒噪点
  for (let i = 0; i < 9000; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const shade = rng() > 0.5 ? WARM_PALETTE.asphalt.speckLight : WARM_PALETTE.asphalt.speckDark;
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, 2, 2);
  }

  // 两侧路缘石暖浅灰边带
  ctx.fillStyle = WARM_PALETTE.asphalt.curb;
  ctx.fillRect(0, 0, leftEdge * 0.65, h);
  ctx.fillRect(w - leftEdge * 0.65, 0, leftEdge * 0.65, h);

  // 两侧白色边缘实线
  ctx.fillStyle = WARM_PALETTE.asphalt.edgeLine;
  ctx.fillRect(leftEdge, 0, 5, h);
  ctx.fillRect(w - leftEdge - 5, 0, 5, h);

  // 中央双黄实线（主干道质感）
  const midX = w / 2;
  ctx.fillStyle = WARM_PALETTE.asphalt.centerLine;
  ctx.fillRect(midX - 6, 0, 4, h);
  ctx.fillRect(midX + 2, 0, 4, h);

  // 同向车道白色虚线
  ctx.fillStyle = WARM_PALETTE.asphalt.breakLine;
  const dashCount = 4;
  const dashStep = h / dashCount;
  const dashLen = dashStep * 0.46;
  for (let i = 1; i < laneKey; i += 1) {
    if (i === halfLanes) continue;
    const lx = leftEdge + i * laneW;
    for (let d = 0; d < dashCount; d += 1) {
      ctx.fillRect(lx - 2, d * dashStep + dashStep * 0.12, 4, dashLen);
    }
  }

  const tex = configureRepeatingTexture(canvas, anisotropy);
  textureCache.set(key, tex);
  return tex;
}

/**
 * 纯净无缝沥青颗粒贴图（无预设车道线，供外白渡桥桥面、梯形渐缩段与圆角 T 字路口广场共用，
 * 底色、颗粒度与粗糙度与 getAsphaltRoadTexture 完全一致，杜绝色差接缝）
 */
export function getPlainAsphaltTexture(anisotropy = 8) {
  const key = 'road:asphalt:plain';
  if (textureCache.has(key)) return textureCache.get(key);

  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(202619);

  // 与 getAsphaltRoadTexture 综合轮迹与骨料噪点后的视觉明度严格一致（暖炭灰）
  ctx.fillStyle = WARM_PALETTE.asphalt.plain;
  ctx.fillRect(0, 0, w, h);

  // 柔和微弱沥青摊铺明暗斑块（无缝周期感）
  for (let i = 0; i < 64; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 18 + rng() * 34;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(96,94,89,0.05)' : 'rgba(30,29,27,0.06)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 与主干道同密度的沥青骨料颗粒噪点
  for (let i = 0; i < 9000; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? WARM_PALETTE.asphalt.speckLight : WARM_PALETTE.asphalt.speckDark;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = configureRepeatingTexture(canvas, anisotropy);
  textureCache.set(key, tex);
  return tex;
}

/**
 * 广场/礼仪轴石材铺装纹理
 */
export function getPlazaStoneTexture(anisotropy = 8) {
  const key = 'road:plaza';
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(202620);

  ctx.fillStyle = WARM_PALETTE.stone.plaza;
  ctx.fillRect(0, 0, size, size);

  const tile = 32;
  const [tileR, tileG, tileB] = WARM_PALETTE.stone.plazaTile;
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      const d = Math.round((rng() - 0.5) * 14);
      ctx.fillStyle = `rgb(${tileR + d},${tileG + d},${tileB + d})`;
      ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
    }
  }

  ctx.strokeStyle = WARM_PALETTE.stone.plazaGrout;
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += tile) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = configureRepeatingTexture(canvas, anisotropy);
  textureCache.set(key, tex);
  return tex;
}

/**
 * 外滩亲水观景平台双色花岗岩铺装纹理（对照 03_外滩亲水观景平台实拍）：
 * 浅暖灰大规格花岗岩铺板 + 深炭灰纵向沿江镶边带与横向分格带（UV.u 跨步道宽，UV.v 沿江向平铺）
 */
export function getBundPromenadeTexture(anisotropy = 8) {
  const key = 'road:bund-promenade';
  if (textureCache.has(key)) return textureCache.get(key);

  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(202625);

  ctx.fillStyle = WARM_PALETTE.stone.promenade;
  ctx.fillRect(0, 0, w, h);

  const tileW = 32;
  const tileH = 32;
  const [promR, promG, promB] = WARM_PALETTE.stone.promenadeTile;
  for (let y = 0; y < h; y += tileH) {
    for (let x = 0; x < w; x += tileW) {
      const d = Math.round((rng() - 0.5) * 14);
      ctx.fillStyle = `rgb(${promR + d},${promG + d},${promB + d})`;
      ctx.fillRect(x + 1, y + 1, tileW - 2, tileH - 2);
    }
  }

  const drawDarkBand = (x, y, bw, bh) => {
    ctx.fillStyle = WARM_PALETTE.stone.promenadeBand;
    ctx.fillRect(x, y, bw, bh);
    for (let i = 0; i < (bw * bh) / 18; i += 1) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(186,182,174,0.12)' : 'rgba(38,36,32,0.16)';
      ctx.fillRect(x + rng() * bw, y + rng() * bh, 2, 2);
    }
  };
  drawDarkBand(0, 0, 26, h);
  drawDarkBand(w * 0.24, 0, 18, h);
  drawDarkBand(w * 0.72, 0, 18, h);
  drawDarkBand(w - 28, 0, 28, h);
  drawDarkBand(0, 0, w, 24);
  drawDarkBand(0, h * 0.5, w, 20);

  ctx.strokeStyle = 'rgba(92,86,78,0.26)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += tileW) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += tileH) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  for (let i = 0; i < 4800; i += 1) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.08)' : 'rgba(58,54,48,0.09)';
    ctx.fillRect(rng() * w, rng() * h, 2, 2);
  }

  const tex = configureRepeatingTexture(canvas, anisotropy);
  textureCache.set(key, tex);
  return tex;
}

/**
 * 外滩亲水平台立体花墙/花坛带纹理（对照 03_detail.jpg 绿植波浪与粉紫花卉拼色）
 */
export function getBundFlowerWallTexture(anisotropy = 8) {
  const key = 'bund:flower-wall';
  if (textureCache.has(key)) return textureCache.get(key);

  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(202626);

  ctx.fillStyle = '#3b642c';
  ctx.fillRect(0, 0, w, h);

  // 波浪状浅绿/紫红/粉白花卉组团（还原实拍 01/03 的立体花墙肌理）
  for (let i = 0; i < 900; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const wave = Math.sin((x / w) * Math.PI * 4) * 26 + h * 0.55;
    let color;
    if (Math.abs(y - wave) < 15 && rng() < 0.55) {
      const r = rng();
      color = r < 0.38 ? '#c73a6b' : r < 0.7 ? '#ebe3d5' : '#6b2338';
    } else if (y < wave) {
      color = rng() > 0.45 ? '#5b8a34' : '#7ea844';
    } else {
      color = rng() > 0.4 ? '#2e5224' : '#4a232b';
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 2.5 + rng() * 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = configureRepeatingTexture(canvas, anisotropy);
  textureCache.set(key, tex);
  return tex;
}

/**
 * 5 套建筑立面程序化窗格纹理（浦东 3 种现代立面 + 浦西近代街区 + 现代住宅板楼）
 * 均使用浅白/高明度底，配合 InstancedMesh.setColorAt 叠加真实建筑色差。
 */
function createBuildingFacadeTexture(style, anisotropy = 8) {
  const key = `facade:${style}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const seedMap = {
    pudongGlass: 301,
    pudongWarmOffice: 304,
    pudongDarkGrid: 305,
    puxiBlock: 302,
    residentialSlab: 303,
    oldTownPlaster: 306,
    oldTownBrick: 307,
    expoPavilion: 308,
  };
  const rng = mulberry32(seedMap[style] || 301);
  const F = WARM_PALETTE.facade;

  if (style === 'pudongGlass') {
    // 风格 1：温和日光灰玻璃幕墙（全玻幕墙 + 暖银灰铝板腰线 + 竖向龙骨）
    ctx.fillStyle = F.glassBase;
    ctx.fillRect(0, 0, w, h);

    const rows = 24;
    const cols = 10;
    const rh = h / rows;
    const cw = w / cols;

    for (let r = 0; r < rows; r += 1) {
      const y = r * rh;
      ctx.fillStyle = F.glassBand;
      ctx.fillRect(0, y, w, rh * 0.25);
      for (let c = 0; c < cols; c += 1) {
        const tone = 82 + Math.round(rng() * 52);
        ctx.fillStyle = `rgb(${tone},${tone + F.glassWin[0]},${tone + F.glassWin[1]})`;
        ctx.fillRect(c * cw + 2, y + rh * 0.25, cw - 3, rh * 0.72);
        ctx.fillStyle = 'rgba(236,240,232,0.24)';
        ctx.fillRect(c * cw + 2, y + rh * 0.25, cw - 3, rh * 0.16);
      }
    }
    ctx.fillStyle = F.glassBottom;
    ctx.fillRect(0, h - rh * 1.4, w, rh * 1.4);
  } else if (style === 'pudongWarmOffice') {
    // 风格 2：暖灰现代石材+通长横带窗办公楼
    ctx.fillStyle = F.warmBase;
    ctx.fillRect(0, 0, w, h);

    const rows = 18;
    const cols = 8;
    const rh = h / rows;
    const cw = w / cols;

    for (let r = 0; r < rows; r += 1) {
      const y = r * rh;
      // 较宽的暖石材横梁
      ctx.fillStyle = F.warmBeam;
      ctx.fillRect(0, y, w, rh * 0.42);
      // 凹进通长暖灰玻璃带
      for (let c = 0; c < cols; c += 1) {
        const tone = 68 + Math.round(rng() * 34);
        ctx.fillStyle = `rgb(${tone},${tone + 5},${tone + 8})`;
        ctx.fillRect(c * cw + 3, y + rh * 0.42, cw - 6, rh * 0.54);
      }
    }
    // 竖向浅石材壁柱强调办公楼结构感
    ctx.fillStyle = 'rgba(240,235,226,0.75)';
    for (let c = 0; c <= cols; c += 2) {
      ctx.fillRect(c * cw - 2, 0, 4, h);
    }
    ctx.fillStyle = F.warmDarkBand;
    ctx.fillRect(0, h - rh * 1.3, w, rh * 1.3);
  } else if (style === 'pudongDarkGrid') {
    // 风格 3：深灰钢框格金融大厦（粗黑灰结构框架 + 宽幅暖灰玻璃格）
    ctx.fillStyle = F.darkGridBase;
    ctx.fillRect(0, 0, w, h);

    const rows = 20;
    const cols = 6;
    const rh = h / rows;
    const cw = w / cols;

    for (let r = 0; r < rows; r += 1) {
      const y = r * rh;
      for (let c = 0; c < cols; c += 1) {
        const tone = 54 + Math.round(rng() * 32);
        ctx.fillStyle = `rgb(${tone},${tone + F.darkGridWin[0]},${tone + F.darkGridWin[1]})`;
        ctx.fillRect(c * cw + 4, y + 4, cw - 8, rh - 8);
        ctx.fillStyle = F.darkGridHighlight;
        ctx.fillRect(c * cw + 4, y + 4, cw - 8, 4);
      }
    }
    // 粗外框网格线
    ctx.strokeStyle = F.darkGridFrame;
    ctx.lineWidth = 4;
    for (let c = 0; c <= cols; c += 1) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, h);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r += 4) {
      ctx.beginPath();
      ctx.moveTo(0, r * rh);
      ctx.lineTo(w, r * rh);
      ctx.stroke();
    }
  } else if (style === 'puxiBlock') {
    // 浦西街区石材/砖混中低层：清晰实体墙柱 + 竖长窗洞 + 顶部檐口
    ctx.fillStyle = F.puxiBase;
    ctx.fillRect(0, 0, w, h);

    const rows = 14;
    const cols = 8;
    const rh = h / rows;
    const cw = w / cols;

    ctx.fillStyle = F.puxiCornice;
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, rh * 2 - 3, w, 5);

    for (let r = 1; r < rows; r += 1) {
      const y = r * rh;
      for (let c = 0; c < cols; c += 1) {
        const wx = c * cw + cw * 0.2;
        const ww = cw * 0.6;
        const wy = y + rh * 0.2;
        const wh = rh * 0.58;
        const shade = 74 + Math.round(rng() * 38);
        ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 7})`;
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = '#fbf9f4';
        ctx.fillRect(wx - 1, wy + wh, ww + 2, 2.5);
      }
    }
    ctx.fillStyle = '#77746d';
    ctx.fillRect(0, h - rh * 1.2, w, rh * 1.2);
  } else if (style === 'oldTownPlaster') {
    // 老城厢·粉墙黛瓦院落：暖白粉墙 + 深木窗框 + 石质墙裙
    ctx.fillStyle = F.oldTownPlaster;
    ctx.fillRect(0, 0, w, h);
    const rows = 4;
    const cols = 5;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r += 1) {
      const y = r * rh;
      // 楼层深色木梁
      ctx.fillStyle = 'rgba(96,82,66,0.34)';
      ctx.fillRect(0, y, w, 2.5);
      for (let c = 0; c < cols; c += 1) {
        const wx = c * cw + cw * 0.24;
        const wy = y + rh * 0.28;
        const ww = cw * 0.52;
        const wh = rh * 0.5;
        ctx.fillStyle = F.oldTownTimber;
        ctx.fillRect(wx - 1.5, wy - 1.5, ww + 3, wh + 3);
        ctx.fillStyle = rng() > 0.55 ? '#6f6558' : '#5e574c';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = 'rgba(236,229,215,0.55)';
        ctx.fillRect(wx, wy + wh * 0.46, ww, 1.6);
        ctx.fillRect(wx + ww * 0.48, wy, 1.4, wh);
      }
    }
    // 石质墙裙
    ctx.fillStyle = F.oldTownStone;
    ctx.fillRect(0, h - 52, w, 52);
    ctx.fillStyle = 'rgba(120,108,92,0.28)';
    for (let x = 0; x < w; x += 42) ctx.fillRect(x, h - 52, 1.6, 52);
    // 粉墙表面轻微雨痕/斑驳
    for (let i = 0; i < 320; i += 1) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,252,242,0.10)' : 'rgba(122,110,94,0.08)';
      ctx.fillRect(rng() * w, rng() * h, 2, 2);
    }
  } else if (style === 'oldTownBrick') {
    // 石库门·砖红坡顶街区：清水砖墙 + 石质门楣窗楣
    ctx.fillStyle = F.oldTownBrick;
    ctx.fillRect(0, 0, w, h);
    // 砖缝肌理
    ctx.strokeStyle = 'rgba(217,202,184,0.28)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 9) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      const off = (y / 9) % 2 === 0 ? 0 : 12;
      for (let x = off; x < w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 9);
        ctx.stroke();
      }
    }
    const rows = 4;
    const cols = 5;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r += 1) {
      const y = r * rh;
      for (let c = 0; c < cols; c += 1) {
        const wx = c * cw + cw * 0.24;
        const wy = y + rh * 0.24;
        const ww = cw * 0.52;
        const wh = rh * 0.52;
        ctx.fillStyle = F.oldTownStone;
        ctx.fillRect(wx - 3, wy - 4, ww + 6, 3);
        ctx.fillStyle = F.oldTownBrickWindow;
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = 'rgba(214,203,184,0.5)';
        ctx.fillRect(wx, wy + wh * 0.48, ww, 1.5);
        ctx.fillRect(wx + ww * 0.5, wy, 1.2, wh);
      }
    }
    // 石库门门套（底部）
    ctx.fillStyle = F.oldTownStone;
    ctx.fillRect(w * 0.36, h - 74, w * 0.28, 74);
    ctx.fillStyle = '#2f2a25';
    ctx.fillRect(w * 0.4, h - 66, w * 0.2, 66);
  } else if (style === 'expoPavilion') {
    // 世博浦西工业风展馆：浅灰金属板 + 通长黑玻璃带 + 竖向肋 + 砖红压顶
    ctx.fillStyle = F.expoBase;
    ctx.fillRect(0, 0, w, h);
    const rows = 8;
    const rh = h / rows;
    for (let r = 0; r < rows; r += 1) {
      const y = r * rh;
      ctx.fillStyle = F.expoGlass;
      ctx.fillRect(0, y + rh * 0.3, w, rh * 0.42);
      ctx.fillStyle = 'rgba(210,224,222,0.16)';
      ctx.fillRect(0, y + rh * 0.3, w, rh * 0.12);
    }
    ctx.fillStyle = F.expoRib;
    for (let x = 0; x < w; x += 26) ctx.fillRect(x, 0, 2, h);
    ctx.fillStyle = F.expoAccent;
    ctx.fillRect(0, 0, w, 9);
    ctx.fillStyle = '#b9bcb6';
    ctx.fillRect(0, h - 40, w, 40);
    for (let i = 0; i < 260; i += 1) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,248,0.08)' : 'rgba(84,88,86,0.08)';
      ctx.fillRect(rng() * w, rng() * h, 2, 2);
    }
  } else {
    // 现代住宅/混合高层板楼：横向宽窗 + 阳台分户节奏
    ctx.fillStyle = F.slabBase;
    ctx.fillRect(0, 0, w, h);

    const rows = 18;
    const cols = 6;
    const rh = h / rows;
    const cw = w / cols;

    for (let r = 0; r < rows; r += 1) {
      const y = r * rh;
      ctx.fillStyle = F.slabEdge;
      ctx.fillRect(0, y, w, 3);
      for (let c = 0; c < cols; c += 1) {
        const shade = 92 + Math.round(rng() * 44);
        const isBalcony = c % 2 === 0;
        ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 8})`;
        if (isBalcony) {
          ctx.fillRect(c * cw + 4, y + rh * 0.2, cw - 8, rh * 0.54);
          ctx.fillStyle = F.slabBalcony;
          ctx.fillRect(c * cw + 3, y + rh * 0.58, cw - 6, rh * 0.24);
        } else {
          ctx.fillRect(c * cw + 7, y + rh * 0.24, cw - 14, rh * 0.46);
        }
      }
    }
  }

  const tex = configureRepeatingTexture(canvas, anisotropy);
  textureCache.set(key, tex);
  return tex;
}

/* -------------------------------------------------------------------------- */
/* 2. 道路中心线采样与空间避让检测器（防止任何背景建筑穿模）                     */
/* -------------------------------------------------------------------------- */

function sampleRoadPolyline(road) {
  if (road.kind === 'bankOffset') {
    return bankPolyline(road.bank, road.zFrom, road.zTo, road.offset, 24);
  }
  if (road.kind === 'creekOffset') {
    return creekPolyline(road.bank, road.xFrom, road.xTo, road.offset, 20);
  }
  if (road.kind === 'polyline') {
    return road.points;
  }
  if (road.kind === 'ring') {
    const [cx, cz] = road.center;
    const pts = [];
    const segs = 48;
    for (let i = 0; i <= segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * road.radius, cz + Math.sin(a) * road.radius]);
    }
    return pts;
  }
  return [];
}

function pointToSegmentDistSq(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return (px - ax) ** 2 + (pz - az) ** 2;
  let t = ((px - ax) * vx + (pz - az) * vz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return dx * dx + dz * dz;
}

/** 陆家嘴明珠环高架天桥中心（世纪大道 × 陆家嘴环路西入口） */
const MINGZHUHUAN = {
  cx: 996,
  cz: 304,
  radius: 52,
  deckWidth: 9.2,
  clearanceY: 7.8,
};

function createObstacleChecker(plan, {
  includePuxiDistrict = false,
  extraBoxes = [],
  extraBridgeBoxes = [],
} = {}) {
  // 1. 现有 79 栋建筑 AABB（精模外扩 16 m，占位体量外扩 10 m）
  const buildingBoxes = plan.buildings.map((b) => {
    const pad = b.kind === 'real' ? 16 : 10;
    return {
      minX: b.aabb.minX - pad,
      maxX: b.aabb.maxX + pad,
      minZ: b.aabb.minZ - pad,
      maxZ: b.aabb.maxZ + pad,
    };
  });
  // 已落盘的其他背景配楼（用于浦西分区重建时避让旧肌理）
  for (const b of extraBoxes) {
    buildingBoxes.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ });
  }

  // 2. 现有 4 座桥梁及其引桥投影 AABB
  const bridgeBoxes = plan.bridges.map((br) => ({
    minX: br.blockAabb.minX - 18,
    maxX: br.blockAabb.maxX + 18,
    minZ: br.blockAabb.minZ - 18,
    maxZ: br.blockAabb.maxZ + 18,
  }));
  // 额外保护南浦大桥浦西螺旋引桥（含外扩 15 m 安全距离）与浦东下坡落地引桥走廊，彻底清理穿模配楼
  bridgeBoxes.push({ minX: -215, maxX: 55, minZ: 3480, maxZ: 3730 });
  bridgeBoxes.push({ minX: -90, maxX: 1580, minZ: 3478, maxZ: 3548 });
  // 保护世博轴礼仪广场核心视廊（梅奔中心与中华艺术宫之间）
  bridgeBoxes.push({ minX: 180, maxX: 600, minZ: 5280, maxZ: 6160 });
  for (const b of extraBridgeBoxes) bridgeBoxes.push(b);

  // 3. 道路线段与环路（puxiDistrict 为后加的浦西腹地路网：主生成通道默认不参与，
  //    以免改变浦东随机序列；浦西分区重建时再纳入避让）
  const roadSegments = [];
  const ringRoads = [];
  for (const road of ROADS.list) {
    if (road.puxiDistrict && !includePuxiDistrict) continue;
    if (road.kind === 'ring') {
      ringRoads.push({ cx: road.center[0], cz: road.center[1], r: road.radius, halfW: road.width / 2 + 8 });
      continue;
    }
    const pts = sampleRoadPolyline(road);
    const halfW = road.width / 2 + 8;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      roadSegments.push({
        ax,
        az,
        bx,
        bz,
        halfW,
        minX: Math.min(ax, bx) - halfW,
        maxX: Math.max(ax, bx) + halfW,
        minZ: Math.min(az, bz) - halfW,
        maxZ: Math.max(az, bz) + halfW,
      });
    }
  }

  // 4. 街区公园：按路网围合的圆角多边形切成薄片 AABB 严格避让（bank 类公园随岸线弯曲）
  const parkZones = [];
  for (const spec of CITY_PARKS) {
    for (const box of parkBoxSlices(spec, 60, 7)) parkZones.push(box);
  }

  // 5. 已放置背景配楼的空间哈希网格（cell = 80m）
  const CELL = 80;
  const placedGrid = new Map();
  const cellKey = (cx, cz) => `${cx},${cz}`;

  function registerBox(box) {
    const x0 = Math.floor(box.minX / CELL);
    const x1 = Math.floor(box.maxX / CELL);
    const z0 = Math.floor(box.minZ / CELL);
    const z1 = Math.floor(box.maxZ / CELL);
    for (let cx = x0; cx <= x1; cx += 1) {
      for (let cz = z0; cz <= z1; cz += 1) {
        const k = cellKey(cx, cz);
        let list = placedGrid.get(k);
        if (!list) {
          list = [];
          placedGrid.set(k, list);
        }
        list.push(box);
      }
    }
  }

  function overlapsPlaced(box) {
    const x0 = Math.floor(box.minX / CELL);
    const x1 = Math.floor(box.maxX / CELL);
    const z0 = Math.floor(box.minZ / CELL);
    const z1 = Math.floor(box.maxZ / CELL);
    for (let cx = x0; cx <= x1; cx += 1) {
      for (let cz = z0; cz <= z1; cz += 1) {
        const list = placedGrid.get(cellKey(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i += 1) {
          const o = list[i];
          if (box.minX < o.maxX && box.maxX > o.minX && box.minZ < o.maxZ && box.maxZ > o.minZ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  function canPlaceFootprint(cx, cz, w, d, extraGap = 5) {
    const hw = w / 2;
    const hd = d / 2;
    const rad = Math.hypot(hw, hd);
    const B = SANDTABLE_BOUNDS;

    if (cx - hw < B.xMin + 18 || cx + hw > B.xMax - 18) return false;
    if (cz - hd < B.zMin + 18 || cz + hd > B.zMax - 18) return false;

    // 避让黄浦江及两岸滨江步道/防汛带（浦西外滩保留前排历史立面与中山东一路通道）
    const bank = bankAt(cz);
    if (cx + hw > bank.west - 98 && cx - hw < bank.east + 96) return false;

    // 避让苏州河及南北苏州路沿河带
    if (cx - hw < SUZHOU_CREEK.mouthX + 20) {
      const creekHw = creekHalfWidthAt(Math.min(cx, SUZHOU_CREEK.mouthX));
      if (Math.abs(cz - SUZHOU_CREEK.centerZ) - hd < creekHw + 32) return false;
    }

    // 避让陆家嘴明珠环高架天桥
    if (Math.hypot(cx - MINGZHUHUAN.cx, cz - MINGZHUHUAN.cz) < MINGZHUHUAN.radius + rad + 18) {
      return false;
    }

    // 四角与中心不可落水
    const checkPts = [
      [cx, cz],
      [cx - hw, cz - hd],
      [cx + hw, cz - hd],
      [cx + hw, cz + hd],
      [cx - hw, cz + hd],
    ];
    for (const [px, pz] of checkPts) {
      if (isWater(px, pz) || isCreekWater(px, pz)) return false;
    }

    // 避让外白渡桥南北渐缩带、弯曲苏州路接入段与圆角路口广场
    for (const [px, pz] of checkPts) {
      if (isOnWaibaiduApproach(px, pz, 8)) return false;
    }

    const box = { minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd };

    // 避让现有 79 栋建筑
    for (let i = 0; i < buildingBoxes.length; i += 1) {
      const o = buildingBoxes[i];
      if (box.minX < o.maxX && box.maxX > o.minX && box.minZ < o.maxZ && box.maxZ > o.minZ) {
        return false;
      }
    }

    // 避让桥梁与世博中轴广场
    for (let i = 0; i < bridgeBoxes.length; i += 1) {
      const o = bridgeBoxes[i];
      if (box.minX < o.maxX && box.maxX > o.minX && box.minZ < o.maxZ && box.maxZ > o.minZ) {
        return false;
      }
    }

    // 避让街区公园（圆角多边形的 AABB 薄片集合）
    for (let i = 0; i < parkZones.length; i += 1) {
      const o = parkZones[i];
      if (box.minX < o.maxX && box.maxX > o.minX && box.minZ < o.maxZ && box.maxZ > o.minZ) {
        return false;
      }
    }

    // 避让环路
    for (let i = 0; i < ringRoads.length; i += 1) {
      const r = ringRoads[i];
      const dist = Math.hypot(cx - r.cx, cz - r.cz);
      if (Math.abs(dist - r.r) < r.halfW + rad) return false;
    }

    // 避让主干道线段
    for (let i = 0; i < roadSegments.length; i += 1) {
      const s = roadSegments[i];
      if (box.maxX < s.minX || box.minX > s.maxX || box.maxZ < s.minZ || box.minZ > s.maxZ) continue;
      const limit = s.halfW + rad;
      if (pointToSegmentDistSq(cx, cz, s.ax, s.az, s.bx, s.bz) < limit * limit) {
        return false;
      }
    }

    // 避让已放置的同批背景配楼
    const padded = {
      minX: box.minX - extraGap,
      maxX: box.maxX + extraGap,
      minZ: box.minZ - extraGap,
      maxZ: box.maxZ + extraGap,
    };
    if (overlapsPlaced(padded)) return false;

    return true;
  }

  return { canPlaceFootprint, registerBox };
}

/* -------------------------------------------------------------------------- */
/* 3. 批量生成城市背景配楼（InstancedMesh 合批）                                */
/* -------------------------------------------------------------------------- */

function buildBackgroundBuildings(plan, anisotropy) {
  const group = new THREE.Group();
  group.name = 'CityBackgroundBuildings';

  // 主生成通道沿用固定种子与原有 rng 调用顺序：浦东陆家嘴背景肌理保持与旧版逐实例一致。
  // 浦西腹地（外滩以南）在这里只做「占位不落盘」的旧肌理，真正的分区重建走独立种子。
  const checker = createObstacleChecker(plan);
  const rng = mulberry32(20261210);
  const puxiRng = mulberry32(20261212);
  const B = SANDTABLE_BOUNDS;
  /** 浦西腹地分区重建的 z 起点（外滩精模群以南） */
  const PUXI_DISTRICT_Z0 = 1000;

  const buckets = {
    pudongGlass: [],
    pudongWarmOffice: [],
    pudongDarkGrid: [],
    puxiBlock: [],
    residentialSlab: [],
    // 浦西腹地新增风格
    oldTownPlaster: [],
    oldTownBrick: [],
    expoPavilion: [],
  };
  const setbacks = [];
  const penthouses = [];
  const crownLightStrips = [];
  /** 浦西独立屋顶薄板（InstancedMesh.setColorAt 分色，覆盖原浅灰屋顶面） */
  const puxiRoofSlabs = [];
  /** 浦西老城厢坡屋顶（三角棱柱，实例色区分青灰/砖红） */
  const pitchRoofs = [];
  /** 已落盘（非占位）的背景配楼足迹，供浦西分区重建避让 */
  const drawnBgBoxes = [];

  // 浦东 3 套现代色板：温和日光灰幕墙 / 暖灰现代办公 / 暖深灰框格（见 WARM_PALETTE.cityBuilding）
  const pudongGlassPalette = WARM_PALETTE.cityBuilding.pudongGlass;
  const pudongWarmPalette = WARM_PALETTE.cityBuilding.pudongWarm;
  const pudongDarkPalette = WARM_PALETTE.cityBuilding.pudongDark;
  // 浦西街区色板：暖灰 / 浅灰石材 / 赭灰砖混
  const puxiPalette = WARM_PALETTE.cityBuilding.puxi;
  // 住宅板楼色板：浅暖灰 / 淡暖灰
  const slabPalette = WARM_PALETTE.cityBuilding.slab;
  // 浦西腹地四分区色板与独立屋顶色板
  const puxiFinanceWarmPalette = WARM_PALETTE.cityBuilding.puxiFinanceWarm;
  const puxiFinanceGlassPalette = WARM_PALETTE.cityBuilding.puxiFinanceGlass;
  const puxiResidencePalette = WARM_PALETTE.cityBuilding.puxiResidence;
  const puxiOldTownWallPalette = WARM_PALETTE.cityBuilding.puxiOldTownWall;
  const puxiOldTownBrickPalette = WARM_PALETTE.cityBuilding.puxiOldTownBrick;
  const expoPavilionPalette = WARM_PALETTE.cityBuilding.expoPavilion;
  const puxiRoofPalettes = WARM_PALETTE.puxiRoofs;

  const pickFrom = (arr, r = puxiRng) => arr[Math.min(arr.length - 1, Math.floor(r() * arr.length))];
  const legacyRoofColor = (cx, cz) => {
    const h = hash01(cx, cz, 7);
    return puxiRoofPalettes.legacy[Math.min(puxiRoofPalettes.legacy.length - 1, Math.floor(h * puxiRoofPalettes.legacy.length))];
  };

  // 按街区网格遍历整个 2400 × 7550 m 沙盘，保留规律次干道缝隙（每 ~180 m 留一条街道走廊）
  const stepX = 56;
  const stepZ = 56;

  for (let gx = B.xMin + 42; gx <= B.xMax - 42; gx += stepX) {
    // 规则南北向小街留白
    const streetGapX = Math.abs((((gx + 1000) % 224) + 224) % 224 - 112) < 10;
    if (streetGapX) continue;

    for (let gz = B.zMin + 42; gz <= B.zMax - 42; gz += stepZ) {
      // 规则东西向小街留白
      const streetGapZ = Math.abs((((gz + 2000) % 224) + 224) % 224 - 112) < 10;
      if (streetGapZ) continue;

      const jx = (rng() - 0.5) * 18;
      const jz = (rng() - 0.5) * 18;
      const cx = gx + jx;
      const cz = gz + jz;

      const bank = bankAt(cz);
      const isPudong = cx > bank.east;
      const isPuxi = cx < bank.west;
      if (!isPudong && !isPuxi) continue;
      // 浦西腹地（外滩以南）由独立分区通道重建：这里只沿用旧随机序列做占位，不落盘
      const isDistrictPuxi = isPuxi && cz >= PUXI_DISTRICT_Z0;

      // 控制不同片区的城市密度与疏密节奏
      const distLujiazui = Math.hypot(cx - 1290, cz - 260);
      const distBund = Math.hypot(cx - (-180), cz - 0);
      const densityProb = isPudong
        ? distLujiazui < 1200
          ? 0.88
          : gz < 3600
            ? 0.72
            : 0.58
        : distBund < 1100
          ? 0.84
          : gz < 3600
            ? 0.72
            : 0.6;
      if (rng() > densityProb) continue;

      let style;
      let w;
      let d;
      let h;
      let palette;

      if (isPudong) {
        // 浦东（陆家嘴与世博片区）：蓝灰玻璃幕墙 + 暖灰现代办公 + 深灰框格 3 种立面交替，丰富天际线层次
        const nearCbd = distLujiazui < 1400;
        if (nearCbd || rng() < 0.72) {
          const styleRoll = rng();
          if (styleRoll < 0.44) {
            style = 'pudongGlass';
            palette = pudongGlassPalette;
          } else if (styleRoll < 0.74) {
            style = 'pudongWarmOffice';
            palette = pudongWarmPalette;
          } else {
            style = 'pudongDarkGrid';
            palette = pudongDarkPalette;
          }
          w = 24 + rng() * 24;
          d = 24 + rng() * 24;
          if (distLujiazui < 750) {
            h = 75 + rng() * 90;
          } else if (distLujiazui < 1600) {
            h = 46 + rng() * 82;
          } else if (cz < 4000) {
            h = 34 + rng() * 58;
          } else {
            h = 24 + rng() * 44;
          }
        } else {
          style = 'residentialSlab';
          w = 34 + rng() * 22;
          d = 16 + rng() * 12;
          if (rng() > 0.5) [w, d] = [d, w];
          h = 28 + rng() * 38;
          palette = slabPalette;
        }
      } else {
        // 浦西：外滩后方偏向中低层历史/近代街区建筑，越往西内陆偶有中高层商办点缀
        const inlandDist = bank.west - cx;
        if (cz < 1400 && inlandDist < 420) {
          style = 'puxiBlock';
          w = 24 + rng() * 26;
          d = 20 + rng() * 24;
          h = 16 + rng() * 26;
          palette = puxiPalette;
        } else if (rng() < 0.68) {
          style = 'puxiBlock';
          w = 24 + rng() * 26;
          d = 20 + rng() * 24;
          h = 18 + rng() * 34;
          palette = puxiPalette;
        } else {
          style = 'residentialSlab';
          w = 32 + rng() * 20;
          d = 16 + rng() * 10;
          if (rng() > 0.5) [w, d] = [d, w];
          h = 26 + rng() * 36;
          palette = slabPalette;
        }
      }

      if (!checker.canPlaceFootprint(cx, cz, w, d, 6)) continue;

      const groundY = Math.min(
        heightAt(cx, cz),
        heightAt(cx - w * 0.4, cz - d * 0.4),
        heightAt(cx + w * 0.4, cz + d * 0.4),
      );
      if (groundY < -1.0) continue;

      checker.registerBox({
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
      });

      const colorHex = palette[Math.floor(rng() * palette.length)];
      const yaw = (Math.floor(rng() * 4) * Math.PI) / 2;
      const baseY = groundY - 0.8; // 埋入地坪 0.8 m，确保微坡零悬空

      // 为约 40% 中高层楼宇加一层屋顶退台（Setback），再为约 60% 加设备间/塔冠，打破平顶千篇一律感
      let topY = baseY + h + 0.8;
      let topW = w;
      let topD = d;

      if (!isDistrictPuxi) {
        buckets[style].push({ cx, baseY, cz, w, h: h + 0.8, d, yaw, colorHex });
        drawnBgBoxes.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
        // 浦西旧肌理也铺独立屋顶薄板，统一解决「浅米灰屋顶糊进地里」
        if (isPuxi) {
          puxiRoofSlabs.push({ cx, cz, baseY: topY, w, d, yaw, colorHex: legacyRoofColor(cx, cz) });
        }
      }

      const isModernTower = style === 'pudongGlass' || style === 'pudongWarmOffice' || style === 'pudongDarkGrid';
      if (h > 36 && rng() < 0.42) {
        const sw = w * (0.64 + rng() * 0.16);
        const sd = d * (0.64 + rng() * 0.16);
        const sh = isModernTower ? 7 + rng() * 14 : 4 + rng() * 6;
        if (!isDistrictPuxi) {
          setbacks.push({ cx, baseY: topY, cz, w: sw, h: sh, d: sd, yaw, colorHex });
          if (isPuxi) {
            puxiRoofSlabs.push({
              cx,
              cz,
              baseY: topY + sh,
              w: sw,
              d: sd,
              yaw,
              colorHex: legacyRoofColor(cx + 3, cz + 5),
            });
          }
        }
        topY += sh;
        topW = sw;
        topD = sd;
      }
      // 为约 38% 的现代中高层大楼顶边增加细窄冷白或暖金轮廓灯带（夜景开启）
      if (isModernTower && h > 40 && rng() < 0.38) {
        const stripPalette = [0xcbe8ff, 0x9cd4ff, 0xffd782, 0xffe6b0];
        const strip = {
          cx,
          baseY: topY - 1.15,
          cz,
          w: topW + 0.45,
          h: 1.35,
          d: topD + 0.45,
          yaw,
          colorHex: stripPalette[Math.floor(rng() * stripPalette.length)],
        };
        if (!isDistrictPuxi) crownLightStrips.push(strip);
      }
      if (rng() < 0.62) {
        const pw = w * (0.28 + rng() * 0.22);
        const pd = d * (0.28 + rng() * 0.22);
        const ph = isModernTower ? 3.5 + rng() * 6.5 : 2.2 + rng() * 3.8;
        const penthouse = {
          cx: cx + (rng() - 0.5) * w * 0.14,
          baseY: topY,
          cz: cz + (rng() - 0.5) * d * 0.14,
          w: pw,
          h: ph,
          d: pd,
          yaw,
          colorHex,
        };
        if (!isDistrictPuxi) penthouses.push(penthouse);
      }
    }
  }

  /* ---------------------------------------------------------------------- */
  /* 浦西腹地四分区重建（独立种子，不扰动浦东主随机序列）                      */
  /* ---------------------------------------------------------------------- */
  function buildPuxiDistrictFabric() {
    const districtChecker = createObstacleChecker(plan, {
      includePuxiDistrict: true,
      extraBoxes: drawnBgBoxes,
      extraBridgeBoxes: [PUXI_LANDMARK_AABB],
    });
    const r = puxiRng;
    const jitter = (amount) => (r() - 0.5) * 2 * amount;
    const groundAt = (cx, cz, w, d) =>
      Math.min(
        heightAt(cx, cz),
        heightAt(cx - w * 0.4, cz - d * 0.4),
        heightAt(cx + w * 0.4, cz + d * 0.4),
      );
    const stats = { finance: 0, oldTown: 0, dongjiadu: 0, expo: 0 };

    function addBoxBuilding({ district, cx, cz, w, d, h, style, palette, gap = 4, setbacksProb = 0.55, yaw = null }) {
      // 先定朝向：90°/270° 时占地宽深互换，避让盒按真实朝向计算，严禁旋转后穿模
      const useYaw = yaw ?? (Math.floor(r() * 4) * Math.PI) / 2;
      const rotated = Math.abs(Math.round(useYaw / (Math.PI / 2))) % 2 === 1;
      const bw = rotated ? d : w;
      const bd = rotated ? w : d;
      if (!districtChecker.canPlaceFootprint(cx, cz, bw, bd, gap)) return false;
      const groundY = groundAt(cx, cz, bw, bd);
      if (groundY < -1.0) return false;
      districtChecker.registerBox({
        minX: cx - bw / 2,
        maxX: cx + bw / 2,
        minZ: cz - bd / 2,
        maxZ: cz + bd / 2,
      });

      const colorHex = pickFrom(palette, r);
      const baseY = groundY - 0.8;
      const topY = baseY + h + 0.8;
      buckets[style].push({ cx, baseY, cz, w, h: h + 0.8, d, yaw: useYaw, colorHex });
      puxiRoofSlabs.push({ cx, cz, baseY: topY, w, d, yaw: useYaw, colorHex: pickFrom(puxiRoofPalettes[district], r) });

      let finalTopY = topY;
      let finalW = w;
      let finalD = d;
      if (h >= 55 && r() < setbacksProb) {
        const sw = w * (0.62 + r() * 0.2);
        const sd = d * (0.62 + r() * 0.2);
        const sh = 5 + r() * (h > 100 ? 16 : 9);
        setbacks.push({ cx, baseY: topY, cz, w: sw, h: sh, d: sd, yaw: useYaw, colorHex });
        finalTopY = topY + sh;
        finalW = sw;
        finalD = sd;
        puxiRoofSlabs.push({
          cx,
          cz,
          baseY: finalTopY,
          w: finalW,
          d: finalD,
          yaw: useYaw,
          colorHex: pickFrom(puxiRoofPalettes[district], r),
        });
      }
      if (h >= 70 && r() < 0.5) {
        const stripPalette = [0xffd782, 0xffe6b0, 0xcbe8ff];
        crownLightStrips.push({
          cx,
          baseY: finalTopY - 1.15,
          cz,
          w: finalW + 0.45,
          h: 1.35,
          d: finalD + 0.45,
          yaw: useYaw,
          colorHex: pickFrom(stripPalette, r),
        });
      }
      if (r() < 0.5) {
        const pw = w * (0.24 + r() * 0.2);
        const pd = d * (0.24 + r() * 0.2);
        const ph = 3 + r() * 7;
        penthouses.push({
          cx: cx + (r() - 0.5) * w * 0.14,
          baseY: finalTopY + 0.3,
          cz: cz + (r() - 0.5) * d * 0.14,
          w: pw,
          h: ph,
          d: pd,
          yaw: useYaw,
          colorHex,
        });
      }
      return true;
    }

    function addPitchedBuilding({ cx, cz, w, d, h, isBrick, yaw = null, gap = 1.0 }) {
      const useYaw = yaw ?? (Math.floor(r() * 4) * Math.PI) / 2;
      const rotated = Math.abs(Math.round(useYaw / (Math.PI / 2))) % 2 === 1;
      const bw = rotated ? d : w;
      const bd = rotated ? w : d;
      if (!districtChecker.canPlaceFootprint(cx, cz, bw, bd, gap)) return false;
      const groundY = groundAt(cx, cz, bw, bd);
      if (groundY < -1.0) return false;
      districtChecker.registerBox({
        minX: cx - bw / 2,
        maxX: cx + bw / 2,
        minZ: cz - bd / 2,
        maxZ: cz + bd / 2,
      });
      const style = isBrick ? 'oldTownBrick' : 'oldTownPlaster';
      const palette = isBrick ? puxiOldTownBrickPalette : puxiOldTownWallPalette;
      const roofPalette = isBrick ? puxiRoofPalettes.oldTownBrick : puxiRoofPalettes.oldTownTeal;
      const baseY = groundY - 0.6;
      buckets[style].push({
        cx,
        baseY,
        cz,
        w,
        h: h + 0.6,
        d,
        yaw: useYaw,
        colorHex: pickFrom(palette, r),
      });
      pitchRoofs.push({
        cx,
        cz,
        baseY: baseY + h + 0.6,
        w: w * 1.08,
        h: 3.2 + r() * 1.8,
        d: d * 1.08,
        yaw: useYaw,
        colorHex: pickFrom(roofPalette, r),
      });
      return true;
    }

    // 1. 北段 · 十六铺 / BFC 南外滩金融带：80~172 m 现代中高层商办，暖灰石材 + 温灰玻璃
    for (let gz = 1015; gz <= 2035; gz += 62) {
      const west = bankAt(gz).west;
      for (let gx = B.xMin + 60; gx <= west - 130; gx += 62) {
        if (r() > 0.92) continue;
        const cx = gx + jitter(9);
        const cz = gz + jitter(9);
        const w = 30 + r() * 22;
        const d = 30 + r() * 22;
        // 高度分层：少量 145~178 m 峰值 + 100~145 m 主体 + 88~108 m 裙楼，形成错落天际线
        const hRoll = r();
        const h = hRoll < 0.2 ? 145 + r() * 25 : hRoll < 0.7 ? 100 + r() * 45 : 90 + r() * 18;
        const styleRoll = r();
        const style =
          styleRoll < 0.5 ? 'pudongWarmOffice' : styleRoll < 0.84 ? 'pudongGlass' : 'residentialSlab';
        const palette =
          style === 'pudongGlass'
            ? puxiFinanceGlassPalette
            : style === 'residentialSlab'
              ? puxiResidencePalette
              : puxiFinanceWarmPalette;
        if (addBoxBuilding({ district: 'finance', cx, cz, w, d, h, style, palette, gap: 5 })) stats.finance += 1;
      }
    }

    // 2. 中北段 · 老城厢 / 豫园：深青灰坡屋顶传统院落 + 砖红坡顶石库门，低矮密集
    // 既有大体量占位体（如南市沿江街区 I/J）补一层大坡屋顶，统一旧城屋面语言
    for (const b of plan.buildings) {
      if (b.kind === 'real') continue;
      if (b.at[1] < 2060 || b.at[1] > 3050) continue;
      if (b.at[0] > bankAt(b.at[1]).west - 100) continue;
      pitchRoofs.push({
        cx: b.at[0],
        cz: b.at[1],
        baseY: b.pad.top + b.height,
        w: b.footprint.w * 1.05,
        h: 4.6,
        d: b.footprint.d * 1.05,
        yaw: b.yaw,
        colorHex: pickFrom(puxiRoofPalettes.oldTownTeal, r),
      });
    }
    // 2b. 老城厢里弄：每个街区格子内按东西向成排紧贴生成长条状联排建筑。
    //     排由 3~6 栋条形体块紧挨组成、排间只留 4~7 m 弄堂，首排贴齐横向干道人行道红线；
    //     屋面约 65% 深青灰/瓦灰 + 35% 暗陶土/铁锈砖红，墙体统一暖灰 / 旧米白石砖。
    const LILONG = PUXI_LILONG;
    const between = (a, b) => a + r() * (b - a);
    for (const block of LILONG.blocks) {
      let zEdge = block.zFrom + 1.6;
      let guard = 0;
      while (zEdge < block.zTo - 8 && guard < 80) {
        guard += 1;
        const depth = between(LILONG.depth[0], LILONG.depth[1]);
        const lane = between(LILONG.lane[0], LILONG.lane[1]);
        const cz = zEdge + depth / 2;
        if (cz + depth / 2 > block.zTo - 1.6) break;
        const west = bankAt(cz).west;
        const x0 = west + block.offsetW + 2;
        const x1 = west + block.offsetE - 2;
        const span = x1 - x0;
        if (span < 24) break;
        const n = Math.max(LILONG.perRow[0], Math.min(LILONG.perRow[1], Math.round(span / 30)));
        const seg = span / n;
        // 同一排基本同色（真实里弄成片同批建造），仅少量混入另一种屋面做层次
        const rowBrick = r() < LILONG.brickRatio;
        const rowHeight = between(LILONG.height[0], LILONG.height[1]);
        for (let k = 0; k < n; k += 1) {
          const gap = between(LILONG.barGap[0], LILONG.barGap[1]);
          const w = Math.max(8, seg - gap);
          const cx = x0 + seg * (k + 0.5);
          const h = rowHeight * (0.9 + r() * 0.18);
          const isBrick = rowBrick ? r() < 0.88 : r() < 0.1;
          if (addPitchedBuilding({ cx, cz, w, d: depth, h, isBrick, yaw: 0, gap: 0.15 })) {
            stats.oldTown += 1;
          }
        }
        zEdge = cz + depth / 2 + lane;
      }
    }

    // 3. 中段 · 董家渡 / 南浦大桥北侧：50~120 m 点楼 + 板楼混合，退台丰富
    for (let gz = 3070; gz <= 3800; gz += 60) {
      const west = bankAt(gz).west;
      for (let gx = B.xMin + 60; gx <= west - 128; gx += 60) {
        if (r() > 0.8) continue;
        const cx = gx + jitter(9);
        const cz = gz + jitter(9);
        const isPoint = r() < 0.52;
        const w = isPoint ? 26 + r() * 10 : 56 + r() * 26;
        const d = isPoint ? 26 + r() * 10 : 18 + r() * 10;
        // 董家渡：20% 110~130 m 塔楼 + 52% 78~110 m + 28% 48~78 m 板楼/点楼混合
        const hRoll = r();
        const h = hRoll < 0.2 ? 105 + r() * 15 : hRoll < 0.72 ? 75 + r() * 30 : 50 + r() * 25;
        const styleRoll = r();
        const style = styleRoll < 0.72 ? 'residentialSlab' : 'pudongWarmOffice';
        const palette = style === 'residentialSlab' ? puxiResidencePalette : puxiFinanceWarmPalette;
        if (addBoxBuilding({ district: 'dongjiadu', cx, cz, w, d, h, style, palette, gap: 6 })) {
          stats.dongjiadu += 1;
        }
      }
    }

    // 4. 南段 · 世博浦西园区：低矮开阔工业风展馆体块 + 滨江草坪（大体量与低密度）
    for (let gz = 3865; gz <= 6390; gz += 84) {
      const west = bankAt(gz).west;
      // 世博段 z >= 3960 起，西侧 190 m 内是宽幅滨江公园草坪，建筑整体退让
      const margin = gz >= 3960 ? 205 : 118;
      for (let gx = B.xMin + 60; gx <= west - margin; gx += 84) {
        if (r() > 0.74) continue;
        const cx = gx + jitter(14);
        const cz = gz + jitter(14);
        const w = 50 + r() * 70;
        const d = 34 + r() * 44;
        const h = 10 + r() * 20;
        if (
          addBoxBuilding({
            district: 'expo',
            cx,
            cz,
            w,
            d,
            h,
            style: 'expoPavilion',
            palette: expoPavilionPalette,
            gap: 10,
            setbacksProb: 0,
          })
        ) {
          stats.expo += 1;
        }
      }
    }

    return stats;
  }

  const districtStats = buildPuxiDistrictFabric();

  /* ---------------------------------------------------------------------- */
  /* 浦东中段街区重建：沿新补的纵向主干道 + 横向联络路切出的街区格子补配楼，      */
  /* 让正俯视下浦东腹地与浦西一样有清晰的「街坊—道路」肌理（独立种子）            */
  /* ---------------------------------------------------------------------- */
  function buildPudongDistrictFabric() {
    const pdChecker = createObstacleChecker(plan, {
      includePuxiDistrict: true,
      extraBoxes: drawnBgBoxes,
    });
    const r2 = mulberry32(20261214);
    const count = { pudongMid: 0 };

    const avenues = [{ offset: 76, halfW: 16 }];
    for (const road of ROADS.list) {
      if (road.pudongDistrict && road.kind === 'bankOffset') {
        avenues.push({ offset: road.offset, halfW: road.width / 2 });
      }
    }
    avenues.sort((a, b) => a.offset - b.offset);

    const cross = [{ z: 900, halfW: 0 }];
    for (const road of ROADS.list) {
      if (road.pudongDistrict && road.kind === 'polyline') {
        cross.push({ z: road.points[0][1], halfW: road.width / 2 });
      }
    }
    cross.push({ z: 5200, halfW: 0 });
    cross.sort((a, b) => a.z - b.z);

    function place(cx, cz, w, d, h, style, palette) {
      if (!pdChecker.canPlaceFootprint(cx, cz, w, d, 6)) return false;
      const groundY = Math.min(
        heightAt(cx, cz),
        heightAt(cx - w * 0.4, cz - d * 0.4),
        heightAt(cx + w * 0.4, cz + d * 0.4),
      );
      if (groundY < -1.0) return false;
      pdChecker.registerBox({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
      buckets[style].push({
        cx,
        baseY: groundY - 0.8,
        cz,
        w,
        h: h + 0.8,
        d,
        yaw: 0,
        colorHex: palette[Math.floor(r2() * palette.length)],
      });
      return true;
    }

    for (let i = 0; i < avenues.length - 1; i += 1) {
      const oW = avenues[i].offset + avenues[i].halfW + 11;
      const oE = avenues[i + 1].offset - avenues[i + 1].halfW - 11;
      if (oE - oW < 42) continue;
      for (let j = 0; j < cross.length - 1; j += 1) {
        const zFrom = cross[j].z + cross[j].halfW + 13;
        const zTo = cross[j + 1].z - cross[j + 1].halfW - 13;
        if (zTo - zFrom < 90) continue;
        // 每个街区按 2 排 × 2~3 列的规整街坊排布，不随机散点
        const cols = oE - oW > 200 ? 3 : 2;
        const rows = zTo - zFrom > 420 ? 3 : 2;
        const cellW = (oE - oW) / cols;
        const cellL = (zTo - zFrom) / rows;
        for (let rr = 0; rr < rows; rr += 1) {
          for (let cc = 0; cc < cols; cc += 1) {
            if (r2() > 0.86) continue;
            const z = zFrom + (rr + 0.5) * cellL;
            const off = oW + (cc + 0.5) * cellW;
            const cx = bankAt(z).east + off;
            const w = Math.min(cellW * (0.62 + r2() * 0.2), 62);
            const d = Math.min(cellL * (0.5 + r2() * 0.2), 48);
            const nearLujiazui = z < 1900;
            const h = nearLujiazui ? 48 + r2() * 72 : 30 + r2() * 52;
            const styleRoll = r2();
            const style = styleRoll < 0.42 ? 'pudongGlass' : styleRoll < 0.82 ? 'pudongWarmOffice' : 'residentialSlab';
            const palette =
              style === 'pudongGlass'
                ? pudongGlassPalette
                : style === 'pudongWarmOffice'
                  ? pudongWarmPalette
                  : slabPalette;
            if (place(cx, z, w, d, h, style, palette)) count.pudongMid += 1;
          }
        }
      }
    }
    return count;
  }

  const pudongMidStats = buildPudongDistrictFabric();

  // 底部锚定的单位立方体（y ∈ [0, 1]）
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  unitBox.translate(0, 0.5, 0);

  // 白昼柔和暖浅灰屋顶材质（消除高空俯视冷灰麻点噪点；夜景由 lightingPresets 切回深炭灰）
  const roofMat = new THREE.MeshStandardMaterial({
    name: 'BgBuildings:roofMat',
    color: 0xcfc8bb,
    roughness: 0.9,
    metalness: 0.03,
  });

  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  let totalCount = 0;
  let drawCalls = 0;

  for (const [style, items] of Object.entries(buckets)) {
    if (!items.length) continue;

    const facadeTex = createBuildingFacadeTexture(style, anisotropy);
    const isGlass = style === 'pudongGlass';
    const isDarkGrid = style === 'pudongDarkGrid';
    const isWarmOffice = style === 'pudongWarmOffice';
    const isOldTown = style === 'oldTownPlaster' || style === 'oldTownBrick';
    const isExpo = style === 'expoPavilion';
    // 材质底色严格设为白色 0xffffff，避免与 setColorAt 叠加后发黑
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: facadeTex,
      roughness: isGlass
        ? 0.18
        : isDarkGrid
          ? 0.26
          : isWarmOffice
            ? 0.52
            : isOldTown
              ? 0.92
              : isExpo
                ? 0.55
                : 0.82,
      metalness: isGlass
        ? 0.72
        : isDarkGrid
          ? 0.58
          : isWarmOffice
            ? 0.25
            : isOldTown
              ? 0.02
              : isExpo
                ? 0.18
                : 0.04,
    });

    const mesh = new THREE.InstancedMesh(
      unitBox,
      [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat],
      items.length,
    );
    mesh.name = `BgBuildings:${style}`;

    items.forEach((b, i) => {
      pos.set(b.cx, b.baseY, b.cz);
      quat.setFromAxisAngle(up, b.yaw);
      scale.set(b.w, b.h, b.d);
      matrix.compose(pos, quat, scale);
      mesh.setMatrixAt(i, matrix);

      col.setHex(b.colorHex);
      mesh.setColorAt(i, col);
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    totalCount += items.length;
    drawCalls += 2; // 侧面 + 屋顶 2 个材质组
  }

  // 合并所有屋顶退台层到单个 InstancedMesh（顶面同步使用深炭灰屋顶材质）
  if (setbacks.length) {
    const setbackMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: createBuildingFacadeTexture('pudongWarmOffice', anisotropy),
      roughness: 0.48,
      metalness: 0.32,
    });
    const setbackMesh = new THREE.InstancedMesh(
      unitBox,
      [setbackMat, setbackMat, roofMat, roofMat, setbackMat, setbackMat],
      setbacks.length,
    );
    setbackMesh.name = 'BgBuildings:setbacks';
    setbacks.forEach((s, i) => {
      pos.set(s.cx, s.baseY, s.cz);
      quat.setFromAxisAngle(up, s.yaw);
      scale.set(s.w, s.h, s.d);
      matrix.compose(pos, quat, scale);
      setbackMesh.setMatrixAt(i, matrix);

      col.setHex(s.colorHex).multiplyScalar(0.95);
      setbackMesh.setColorAt(i, col);
    });
    setbackMesh.instanceMatrix.needsUpdate = true;
    if (setbackMesh.instanceColor) setbackMesh.instanceColor.needsUpdate = true;
    setbackMesh.castShadow = true;
    setbackMesh.receiveShadow = true;
    group.add(setbackMesh);
    drawCalls += 2;
  }

  // 合并所有屋顶机房/设备间到单个 InstancedMesh（白昼柔和浅灰防高空黑点，夜景切回深炭灰）
  if (penthouses.length) {
    const pentMat = new THREE.MeshStandardMaterial({
      name: 'BgBuildings:pentMat',
      color: 0xc8c1b4,
      roughness: 0.88,
      metalness: 0.05,
    });
    const pentMesh = new THREE.InstancedMesh(unitBox, pentMat, penthouses.length);
    pentMesh.name = 'BgBuildings:penthouses';
    penthouses.forEach((p, i) => {
      pos.set(p.cx, p.baseY, p.cz);
      quat.setFromAxisAngle(up, p.yaw);
      scale.set(p.w, p.h, p.d);
      matrix.compose(pos, quat, scale);
      pentMesh.setMatrixAt(i, matrix);

      col.setHex(p.colorHex).multiplyScalar(0.85);
      pentMesh.setColorAt(i, col);
    });
    pentMesh.instanceMatrix.needsUpdate = true;
    if (pentMesh.instanceColor) pentMesh.instanceColor.needsUpdate = true;
    pentMesh.castShadow = true;
    pentMesh.receiveShadow = true;
    group.add(pentMesh);
    drawCalls += 1;
  }

  // 合并部分大楼顶边细窄冷白/暖金轮廓灯带（单次 InstancedMesh，仅 +1 Draw Call，白昼隐藏、夜景亮起）
  if (crownLightStrips.length) {
    const t = 0.035;
    const nBar = new THREE.BoxGeometry(1, 1, t);
    nBar.translate(0, 0.5, 0.5 - t / 2);
    const sBar = new THREE.BoxGeometry(1, 1, t);
    sBar.translate(0, 0.5, -0.5 + t / 2);
    const eBar = new THREE.BoxGeometry(t, 1, 1 - t * 2);
    eBar.translate(0.5 - t / 2, 0.5, 0);
    const wBar = new THREE.BoxGeometry(t, 1, 1 - t * 2);
    wBar.translate(-0.5 + t / 2, 0.5, 0);
    const ringStripGeo = mergeGeometries(
      [nBar.toNonIndexed(), sBar.toNonIndexed(), eBar.toNonIndexed(), wBar.toNonIndexed()],
      false,
    );
    nBar.dispose();
    sBar.dispose();
    eBar.dispose();
    wBar.dispose();

    // 使用 MeshBasicMaterial + 实例色乘高动态系数，保证冷白/暖金灯带逐实例独立发光且不吃环境光
    const stripMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: true,
    });
    const stripMesh = new THREE.InstancedMesh(ringStripGeo, stripMat, crownLightStrips.length);
    stripMesh.name = 'BgBuildings:crownLightStrips';
    crownLightStrips.forEach((s, i) => {
      pos.set(s.cx, s.baseY, s.cz);
      quat.setFromAxisAngle(up, s.yaw);
      scale.set(s.w, s.h, s.d);
      matrix.compose(pos, quat, scale);
      stripMesh.setMatrixAt(i, matrix);

      col.setHex(s.colorHex).multiplyScalar(1.38);
      stripMesh.setColorAt(i, col);
    });
    stripMesh.instanceMatrix.needsUpdate = true;
    if (stripMesh.instanceColor) stripMesh.instanceColor.needsUpdate = true;
    stripMesh.castShadow = false;
    stripMesh.receiveShadow = false;
    stripMesh.visible = false; // 白昼隐藏，日落微亮、夜景全亮
    group.add(stripMesh);
    drawCalls += 1;
  }

  // 浦西独立屋顶薄板：覆盖原共享 roofMat 的浅米灰顶面，
  // 用 InstancedMesh.setColorAt 铺开深青灰 / 砖红陶土 / 暖深灰 / 浅冷灰，解决「屋顶和地面顺色」。
  if (puxiRoofSlabs.length) {
    const slabGeo = new THREE.BoxGeometry(1, 1, 1);
    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.05,
    });
    const slabMesh = new THREE.InstancedMesh(slabGeo, slabMat, puxiRoofSlabs.length);
    slabMesh.name = 'BgBuildings:puxiRoofSlabs';
    puxiRoofSlabs.forEach((s, i) => {
      pos.set(s.cx, s.baseY + 0.1, s.cz);
      quat.setFromAxisAngle(up, s.yaw);
      scale.set(s.w + 0.35, 0.5, s.d + 0.35);
      matrix.compose(pos, quat, scale);
      slabMesh.setMatrixAt(i, matrix);
      col.setHex(s.colorHex);
      slabMesh.setColorAt(i, col);
    });
    slabMesh.instanceMatrix.needsUpdate = true;
    if (slabMesh.instanceColor) slabMesh.instanceColor.needsUpdate = true;
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    group.add(slabMesh);
    drawCalls += 1;
  }

  // 老城厢坡屋顶：三角棱柱 + 实例色（深青灰传统院落 / 砖红石库门）
  if (pitchRoofs.length) {
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-0.5, 0);
    roofShape.lineTo(0.5, 0);
    roofShape.lineTo(0, 1);
    roofShape.closePath();
    const pitchedRoofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 1, bevelEnabled: false });
    pitchedRoofGeo.translate(0, 0, -0.5);
    pitchedRoofGeo.computeVertexNormals();
    const pitchedRoofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.02,
      flatShading: true,
    });
    const pitchMesh = new THREE.InstancedMesh(pitchedRoofGeo, pitchedRoofMat, pitchRoofs.length);
    pitchMesh.name = 'BgBuildings:puxiPitchRoofs';
    pitchRoofs.forEach((p, i) => {
      pos.set(p.cx, p.baseY, p.cz);
      quat.setFromAxisAngle(up, p.yaw);
      scale.set(p.w, p.h, p.d);
      matrix.compose(pos, quat, scale);
      pitchMesh.setMatrixAt(i, matrix);
      col.setHex(p.colorHex);
      pitchMesh.setColorAt(i, col);
    });
    pitchMesh.instanceMatrix.needsUpdate = true;
    if (pitchMesh.instanceColor) pitchMesh.instanceColor.needsUpdate = true;
    pitchMesh.castShadow = true;
    pitchMesh.receiveShadow = true;
    group.add(pitchMesh);
    drawCalls += 1;
  }

  return {
    group,
    stats: {
      buildings: totalCount,
      districtBuildings: districtStats,
      pudongMidBuildings: pudongMidStats.pudongMid,
      puxiRoofSlabs: puxiRoofSlabs.length,
      pitchRoofs: pitchRoofs.length,
      penthouses: penthouses.length,
      crownLightStrips: crownLightStrips.length,
      drawCalls,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 4. 陆家嘴环岛圆形高架天桥「明珠环」                                           */
/* -------------------------------------------------------------------------- */

function buildMingzhuhuanSkywalk() {
  const group = new THREE.Group();
  group.name = 'MingzhuhuanSkywalk';

  const { cx, cz, radius, deckWidth, clearanceY } = MINGZHUHUAN;
  const baseY = heightAt(cx, cz);
  const deckY = baseY + clearanceY;
  const innerR = radius - deckWidth / 2;
  const outerR = radius + deckWidth / 2;

  // 1. 环形钢箱梁桥面 + 4 条放射状人行坡道引桥（合并为 1 个 Mesh）
  const deckShape = new THREE.Shape();
  deckShape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  deckShape.holes.push(hole);

  const ringGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 1.35,
    bevelEnabled: false,
    curveSegments: 56,
  });
  ringGeo.rotateX(Math.PI / 2); // 挤压方向朝下，顶面位于 y = 0
  ringGeo.translate(cx, deckY, cz);

  const structureGeoms = [ringGeo.index ? ringGeo.toNonIndexed() : ringGeo.clone()];
  ringGeo.dispose();

  // 4 个方向的人行天桥延伸引桥与落地扶梯坡道
  const armAngles = [0.68, 2.25, 3.82, 5.39]; // 避开世纪大道行车道正中，落于街角
  for (const ang of armAngles) {
    const armLen = 30;
    const armW = 6.2;
    const armGeo = new THREE.BoxGeometry(armLen, 1.15, armW);
    armGeo.rotateY(-ang);
    const midR = outerR + armLen / 2 - 2;
    armGeo.translate(cx + Math.cos(ang) * midR, deckY - 0.65, cz + Math.sin(ang) * midR);
    structureGeoms.push(armGeo.toNonIndexed());
    armGeo.dispose();

    // 落地斜坡/扶梯梯段
    const rampLen = 20;
    const rampGeo = new THREE.BoxGeometry(rampLen, 0.9, armW * 0.72);
    const slope = Math.atan2(clearanceY - 0.4, rampLen);
    rampGeo.rotateZ(-slope);
    rampGeo.rotateY(-ang);
    const rDist = outerR + armLen + rampLen / 2 - 3;
    rampGeo.translate(cx + Math.cos(ang) * rDist, baseY + clearanceY * 0.48, cz + Math.sin(ang) * rDist);
    structureGeoms.push(rampGeo.toNonIndexed());
    rampGeo.dispose();
  }

  // 12 根纤细圆柱钢桥墩
  const pierCount = 12;
  for (let i = 0; i < pierCount; i += 1) {
    const a = (i / pierCount) * Math.PI * 2;
    const px = cx + Math.cos(a) * radius;
    const pz = cz + Math.sin(a) * radius;
    const gy = heightAt(px, pz) - 0.8;
    const h = deckY - 1.2 - gy;
    const pier = new THREE.CylinderGeometry(0.65, 0.8, h, 10);
    pier.translate(px, gy + h / 2, pz);
    structureGeoms.push(pier.toNonIndexed());
    pier.dispose();
  }

  // 清理 UV 差异并合并
  const normStruct = structureGeoms.map((g) => {
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
    g.computeVertexNormals();
    return g;
  });
  const mergedDeck = mergeGeometries(normStruct, false);
  for (const g of normStruct) g.dispose();

  const deckMesh = new THREE.Mesh(
    mergedDeck,
    new THREE.MeshStandardMaterial({
      color: 0xd8d3c8,
      roughness: 0.48,
      metalness: 0.28,
    }),
  );
  deckMesh.name = 'MingzhuhuanDeckAndPiers';
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  // 2. 内外圈半透明蓝灰玻璃护栏（合并为 1 个 Mesh）
  const outerRail = new THREE.CylinderGeometry(outerR - 0.15, outerR - 0.15, 1.35, 56, 1, true);
  outerRail.translate(cx, deckY + 0.68, cz);
  const innerRail = new THREE.CylinderGeometry(innerR + 0.15, innerR + 0.15, 1.35, 56, 1, true);
  innerRail.translate(cx, deckY + 0.68, cz);
  const railMerged = mergeGeometries([outerRail.toNonIndexed(), innerRail.toNonIndexed()], false);
  outerRail.dispose();
  innerRail.dispose();

  const railMesh = new THREE.Mesh(
    railMerged,
    new THREE.MeshStandardMaterial({
      color: 0x95aab0,
      roughness: 0.16,
      metalness: 0.35,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
    }),
  );
  railMesh.name = 'MingzhuhuanGlassRail';
  railMesh.castShadow = false;
  railMesh.receiveShadow = true;
  group.add(railMesh);

  // 3. 环岛中央绿化岛台（1 个 Mesh）
  const islandGeo = new THREE.CylinderGeometry(28, 29, 0.75, 32);
  islandGeo.translate(cx, baseY + 0.32, cz);
  const islandMesh = new THREE.Mesh(
    islandGeo,
    new THREE.MeshStandardMaterial({
      color: 0x7f8a60,
      roughness: 0.92,
      metalness: 0,
    }),
  );
  islandMesh.name = 'MingzhuhuanCenterIsland';
  islandMesh.receiveShadow = true;
  group.add(islandMesh);

  return { group, drawCalls: 3 };
}

/* -------------------------------------------------------------------------- */
/* 5. InstancedMesh 批量路灯与路口斑马线                                        */
/* -------------------------------------------------------------------------- */

/**
 * 程序化径向暖色路灯光晕贴图（用于 AdditiveBlending 地面光斑 InstancedMesh，零真实 PointLight 开销）
 */
function createStreetLampGlowTexture() {
  const key = 'fx:lamp-ground-glow';
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;

  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255, 224, 152, 0.78)');
  grad.addColorStop(0.24, 'rgba(255, 198, 108, 0.44)');
  grad.addColorStop(0.58, 'rgba(240, 162, 76, 0.14)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

function buildStreetLamps() {
  const group = new THREE.Group();
  group.name = 'StreetLamps';

  const placements = [];

  // 沿主要道路两侧采样布灯（包含外滩、陆家嘴、世博轴周边、世博大道与浦西腹地新路网）
  const targetIds = new Set([
    'zhongshan-east-south',
    'zhongshan-east-north',
    'nanjing-east',
    'binjiang-ave',
    'century-ave',
    'lujiazui-ring',
    'expo-ave',
    'expo-axis',
    'pudong-expo-riverside-road',
    'puxi-expo-road',
    'south-bund-road',
    // 浦西腹地新增路网：中山南路（南北两段，绕开螺旋引桥）/ 河南南路 / 西藏南路 + 5 条横向干道
    'puxi-zhongshan-south-n',
    'puxi-zhongshan-south-s',
    'puxi-henan-south',
    'puxi-xizang-south',
    'puxi-cross-lujiabang',
    'puxi-cross-dongjiadu',
    'puxi-cross-bansongyuan',
    'puxi-cross-nanchelzhan',
    'puxi-cross-nanpu-approach',
    // 浦东中段新增路网：3 条纵向主干道 + 6 条横向联络路（三态夜景同步布灯）
    'pudong-south-ave-1',
    'pudong-south-ave-2',
    'pudong-south-ave-3',
    'pudong-cross-1400',
    'pudong-cross-2200',
    'pudong-cross-3000',
    'pudong-cross-3900',
    'pudong-cross-4700',
    'pudong-cross-5200',
  ]);

  for (const road of ROADS.list) {
    if (!targetIds.has(road.id)) continue;
    const pts = sampleRoadPolyline(road);
    if (pts.length < 2) continue;

    const lampOffset = road.width / 2 + 1.6;
    const spacing = road.id === 'lujiazui-ring' || road.id === 'century-ave' ? 36 : 48;
    let accum = spacing * 0.5;

    for (let i = 0; i < pts.length - 1; i += 1) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      if (segLen < 0.5) continue;
      const dx = (x1 - x0) / segLen;
      const dz = (z1 - z0) / segLen;
      const nx = -dz;
      const nz = dx;

      let dist = accum;
      while (dist <= segLen) {
        const t = dist / segLen;
        const bx = x0 + (x1 - x0) * t;
        const bz = z0 + (z1 - z0) * t;

        for (const side of [-1, 1]) {
          // 环路仅在内外交错布灯节省实例并更自然
          if (road.id === 'lujiazui-ring' && side === -1 && Math.floor(i) % 2 === 0) continue;
          const lx = bx + nx * lampOffset * side;
          const lz = bz + nz * lampOffset * side;
          if (isWater(lx, lz) || isCreekWater(lx, lz)) continue;

          // 灯臂朝向路面中心
          const inwardX = -nx * side;
          const inwardZ = -nz * side;
          const yaw = Math.atan2(inwardX, inwardZ);
          placements.push({ x: lx, y: heightAt(lx, lz), z: lz, yaw });
        }
        dist += spacing;
      }
      accum = dist - segLen;
    }
  }

  if (!placements.length) return { group, stats: { count: 0, drawCalls: 0 } };

  // 合并灯杆 + 悬臂几何（局部 +Z 为悬臂伸出方向）
  const poleH = 9.2;
  const pole = new THREE.CylinderGeometry(0.14, 0.24, poleH, 6);
  pole.translate(0, poleH / 2, 0);
  const arm = new THREE.BoxGeometry(0.16, 0.16, 2.2);
  arm.translate(0, poleH - 0.18, 1.05);
  const base = new THREE.CylinderGeometry(0.32, 0.4, 0.7, 6);
  base.translate(0, 0.35, 0);

  const poleGeo = mergeGeometries([pole.toNonIndexed(), arm.toNonIndexed(), base.toNonIndexed()], false);
  pole.dispose();
  arm.dispose();
  base.dispose();

  const headGeo = new THREE.BoxGeometry(0.45, 0.22, 0.95);
  headGeo.translate(0, poleH - 0.26, 2.05);

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x3b4046,
    roughness: 0.52,
    metalness: 0.65,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xf4f2ea,
    emissive: 0xffeec8,
    emissiveIntensity: 0.22,
    roughness: 0.3,
    metalness: 0.15,
  });

  const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, placements.length);
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, placements.length);
  poleMesh.name = 'StreetLampPoles';
  headMesh.name = 'StreetLampHeads';

  // 灯杆正下方暖色路灯光晕贴片（单次 InstancedMesh + AdditiveBlending，白昼隐藏、夜景柔和点亮路面）
  const glowGeo = new THREE.PlaneGeometry(1, 1);
  glowGeo.rotateX(-Math.PI / 2);
  const glowMat = new THREE.MeshBasicMaterial({
    map: createStreetLampGlowTexture(),
    color: 0xffd796,
    transparent: true,
    opacity: 0.64,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const glowMesh = new THREE.InstancedMesh(glowGeo, glowMat, placements.length);
  glowMesh.name = 'StreetLampGroundGlows';
  glowMesh.visible = false; // 白昼隐藏零开销，日落/夜景开启

  const matrix = new THREE.Matrix4();
  const glowMatrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const glowPos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const identityQuat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const glowScale = new THREE.Vector3(24, 1, 24);
  const up = new THREE.Vector3(0, 1, 0);

  placements.forEach((p, i) => {
    pos.set(p.x, p.y, p.z);
    quat.setFromAxisAngle(up, p.yaw);
    matrix.compose(pos, quat, scale);
    poleMesh.setMatrixAt(i, matrix);
    headMesh.setMatrixAt(i, matrix);

    // 光晕中心落在灯臂正下方（沿灯臂方向偏移 2.8m 贴合路面），避免沉入路面之下
    const gx = p.x + Math.sin(p.yaw) * 2.8;
    const gz = p.z + Math.cos(p.yaw) * 2.8;
    const gy = Math.max(p.y, heightAt(gx, gz)) + 0.28;
    glowPos.set(gx, gy, gz);
    glowMatrix.compose(glowPos, identityQuat, glowScale);
    glowMesh.setMatrixAt(i, glowMatrix);
  });

  poleMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  glowMesh.instanceMatrix.needsUpdate = true;
  poleMesh.castShadow = true;
  poleMesh.receiveShadow = false;
  headMesh.castShadow = false;
  headMesh.receiveShadow = false;
  glowMesh.castShadow = false;
  glowMesh.receiveShadow = false;
  glowMesh.renderOrder = 3;

  group.add(poleMesh, headMesh, glowMesh);
  return { group, stats: { count: placements.length, drawCalls: 3 } };
}

/**
 * 重点路口白色斑马线（单次 InstancedMesh 合批）
 */
function buildCrosswalks() {
  const crossings = [
    // 南京东路 × 中山东一路
    { x: 64, z: -192, width: 22, yaw: 0 },
    { x: 24, z: -192, width: 22, yaw: Math.PI / 2 },
    // 中山东一路外滩核心过街斑马线（海关大楼、汇丰、和平饭店前）
    { x: bankAt(0).west - 60, z: 0, width: 32, yaw: 0 },
    { x: bankAt(90).west - 60, z: 90, width: 32, yaw: 0 },
    { x: bankAt(-120).west - 60, z: -120, width: 32, yaw: 0 },
    // 陆家嘴明珠环外围世纪大道 & 环路过街斑马线
    { x: 928, z: 248, width: 44, yaw: Math.atan2(760, 920) - Math.PI / 2 },
    { x: 1068, z: 364, width: 44, yaw: Math.atan2(760, 920) - Math.PI / 2 },
    { x: 1290, z: 34, width: 24, yaw: Math.PI / 2 },
    { x: 1290, z: 626, width: 24, yaw: Math.PI / 2 },
    // 世博大道 × 世博轴
    { x: 350, z: 5740, width: 32, yaw: Math.PI / 2 },
    { x: 430, z: 5740, width: 32, yaw: Math.PI / 2 },
    { x: 390, z: 5712, width: 36, yaw: 0 },
    { x: 390, z: 5768, width: 36, yaw: 0 },
  ];

  // 生成斑马线条纹纹理（透明底 + 白色粗横条）
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(244,244,240,0.92)';
  const stripes = 8;
  const sw = 256 / stripes;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillRect(i * sw + sw * 0.22, 6, sw * 0.56, 52);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const geo = new THREE.PlaneGeometry(1, 5.4);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    roughness: 0.85,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, crossings.length);
  mesh.name = 'RoadCrosswalks';

  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  crossings.forEach((c, i) => {
    pos.set(c.x, heightAt(c.x, c.z) + 0.21, c.z);
    quat.setFromAxisAngle(up, -c.yaw);
    scale.set(c.width, 1, 1);
    matrix.compose(pos, quat, scale);
    mesh.setMatrixAt(i, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  return { mesh, drawCalls: 1 };
}

/* -------------------------------------------------------------------------- */
/* 6. 陆家嘴中心绿地与沿江带低矮灌木丛（InstancedMesh 批量渲染）                */
/* -------------------------------------------------------------------------- */

function buildShrubClusters(plan) {
  const rng = mulberry32(202699);
  const shrubs = [];

  // 4 种自然灌木绿（白底材质 + setColorAt）
  const shrubPalette = WARM_PALETTE.lawn.shrubColors;

  // 快速建筑与桥梁 AABB 避让，避免灌木长进建筑底座、桥口或主干道
  const buildingBoxes = plan.buildings.map((b) => ({
    minX: b.aabb.minX - 3,
    maxX: b.aabb.maxX + 3,
    minZ: b.aabb.minZ - 3,
    maxZ: b.aabb.maxZ + 3,
  }));
  const bridgeBoxes = plan.bridges.map((br) => ({
    minX: br.blockAabb.minX - 4,
    maxX: br.blockAabb.maxX + 4,
    minZ: br.blockAabb.minZ - 4,
    maxZ: br.blockAabb.maxZ + 4,
  }));
  // 灌木避让南浦大桥浦西螺旋引桥与浦东下坡落地引桥
  bridgeBoxes.push({ minX: -210, maxX: 50, minZ: 3484, maxZ: 3726 });
  bridgeBoxes.push({ minX: -90, maxX: 1580, minZ: 3482, maxZ: 3544 });

  function insideBlocked(x, z) {
    for (let i = 0; i < buildingBoxes.length; i += 1) {
      const o = buildingBoxes[i];
      if (x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ) return true;
    }
    for (let i = 0; i < bridgeBoxes.length; i += 1) {
      const o = bridgeBoxes[i];
      if (x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ) return true;
    }
    return false;
  }

  function pushCluster(cx, cz, count, spread) {
    for (let k = 0; k < count; k += 1) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * spread;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (isWater(x, z) || isCreekWater(x, z) || insideBlocked(x, z) || isOnWaibaiduApproach(x, z, 2.5)) continue;
      const y = heightAt(x, z);
      if (y < -0.5) continue;
      shrubs.push({
        x,
        y: y - 0.15,
        z,
        rx: 1.5 + rng() * 2.2,
        ry: 0.9 + rng() * 1.4,
        rz: 1.5 + rng() * 2.2,
        yaw: rng() * Math.PI * 2,
        colorHex: shrubPalette[Math.floor(rng() * shrubPalette.length)],
      });
    }
  }

  // 单株低矮灌木（沿街区公园边界成带，避免均匀撒点的「小绿点」观感）
  function pushEdgeShrub(x, z) {
    if (isWater(x, z) || isCreekWater(x, z) || insideBlocked(x, z) || isOnWaibaiduApproach(x, z, 2.5)) return;
    const y = heightAt(x, z);
    if (y < -0.5) return;
    shrubs.push({
      x,
      y: y - 0.15,
      z,
      rx: 1.15 + rng() * 1.0,
      ry: 0.7 + rng() * 0.75,
      rz: 1.15 + rng() * 1.0,
      yaw: rng() * Math.PI * 2,
      colorHex: shrubPalette[Math.floor(rng() * shrubPalette.length)],
    });
  }

  // 1. 街区公园：沿圆角多边形边界一圈低矮灌木带 + 少量林下灌木团
  for (const spec of CITY_PARKS) {
    const { step, inset } = spec.shrub;
    for (const [x, z] of parkEdgePoints(spec, step, inset)) {
      pushEdgeShrub(x + (rng() - 0.5) * 1.2, z + (rng() - 0.5) * 1.2);
    }
    const innerClusters = Math.max(3, Math.round(spec.grove.clusters * 0.35));
    for (let i = 0; i < innerClusters; i += 1) {
      const [x, z] = parkPoint(spec, 0.16 + rng() * 0.68, 0.14 + rng() * 0.72);
      if (parkInside(spec, x, z, 8)) pushCluster(x, z, 2, 3.6);
    }
  }

  // 2. 明珠环中心绿化岛低矮花灌木
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2 + rng() * 0.2;
    const r = 10 + rng() * 14;
    pushCluster(MINGZHUHUAN.cx + Math.cos(a) * r, MINGZHUHUAN.cz + Math.sin(a) * r, 2, 3.0);
  }

  // 3. 浦东 7.55 km 全段沿江绿化带与街角灌木（自动避让南浦大桥桥区，不再中段截断）
  for (let z = -1060; z <= 6380; z += 44) {
    if (z > 3465 && z < 3560) continue; // 精准避让南浦大桥桥塔与引桥
    const east = bankAt(z).east;
    const off = 38 + rng() * 18;
    pushCluster(east + off, z + (rng() - 0.5) * 14, 2 + Math.floor(rng() * 3), 4.5);
    // 建筑与滨江路之间的空白街角补充低矮灌木丛
    if (Math.abs(z % 176) < 44) {
      pushCluster(east + 106 + (rng() - 0.5) * 8, z + (rng() - 0.5) * 18, 2, 4.2);
    }
  }

  // 4. 浦西 7.55 km 全段沿江花坛带（北外滩 + 外滩 + 南外滩—世博浦西，精准避让外白渡桥与南浦大桥）
  for (let z = -1060; z <= 6380; z += 42) {
    if (z > -682 && z < -516) continue; // 避让苏州河口与外白渡桥南北桥头
    if (z > 3465 && z < 3560) continue; // 避让南浦大桥西引桥
    const west = bankAt(z).west;
    const off = z < 1050 ? -29 - rng() * 10 : -30 - rng() * 18;
    pushCluster(west + off, z + (rng() - 0.5) * 12, 2, 3.8);
    if (Math.abs(z % 168) < 42 && (z < -720 || z > 1100)) {
      pushCluster(west - 98 + (rng() - 0.5) * 8, z + (rng() - 0.5) * 16, 2, 3.8);
    }
  }

  const shrubGeo = new THREE.DodecahedronGeometry(1, 0);
  shrubGeo.translate(0, 0.55, 0);

  const shrubMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0,
    flatShading: true,
  });

  const mesh = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubs.length);
  mesh.name = 'UrbanShrubs';

  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  shrubs.forEach((s, i) => {
    pos.set(s.x, s.y, s.z);
    quat.setFromAxisAngle(up, s.yaw);
    scale.set(s.rx, s.ry, s.rz);
    matrix.compose(pos, quat, scale);
    mesh.setMatrixAt(i, matrix);

    col.setHex(s.colorHex);
    mesh.setColorAt(i, col);
  });

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return { mesh, stats: { count: shrubs.length, drawCalls: 1 } };
}

/* -------------------------------------------------------------------------- */
/* 6b. 老城厢里弄街区地坪：比主干道略浅、比大底板略深的暖深灰石板底块          */
/* -------------------------------------------------------------------------- */

function buildLilongGround(anisotropy) {
  const group = new THREE.Group();
  group.name = 'LilongGround';

  const mat = new THREE.MeshStandardMaterial({
    color: PUXI_LILONG.groundColor,
    map: getPlazaStoneTexture(anisotropy),
    roughness: 0.93,
    metalness: 0.02,
  });

  const geoms = [];
  for (const block of PUXI_LILONG.blocks) {
    const zs = [];
    for (let z = block.zFrom; z <= block.zTo; z += 20) zs.push(z);
    if (zs[zs.length - 1] < block.zTo - 0.5) zs.push(block.zTo);
    const n = zs.length;
    const position = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    for (let i = 0; i < n; i += 1) {
      const z = zs[i];
      const west = bankAt(z).west;
      const x0 = west + block.offsetW;
      const x1 = west + block.offsetE;
      const o = i * 6;
      position[o] = x0;
      position[o + 1] = heightAt(x0, z) + 0.028;
      position[o + 2] = z;
      position[o + 3] = x1;
      position[o + 4] = heightAt(x1, z) + 0.028;
      position[o + 5] = z;
      const uo = i * 4;
      uv[uo] = x0 / 12;
      uv[uo + 1] = z / 12;
      uv[uo + 2] = x1 / 12;
      uv[uo + 3] = z / 12;
    }
    const index = [];
    for (let i = 0; i < n - 1; i += 1) {
      const a = i * 2;
      // x0 < x1、z 递增 → 法线朝 +Y
      index.push(a, a + 2, a + 3, a, a + 3, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geoms.push(geo.toNonIndexed());
    geo.dispose();
  }

  if (geoms.length) {
    const merged = mergeGeometries(geoms, false);
    for (const g of geoms) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = 'LilongGround:oldTown';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return { group, stats: { blocks: PUXI_LILONG.blocks.length, drawCalls: geoms.length ? 1 : 0 } };
}

/* -------------------------------------------------------------------------- */
/* 7. 对外主入口                                                               */
/* -------------------------------------------------------------------------- */

export function createCityContext(plan, { anisotropy = 8 } = {}) {
  const group = new THREE.Group();
  group.name = 'CityContext';

  const bg = buildBackgroundBuildings(plan, anisotropy);
  const skywalk = buildMingzhuhuanSkywalk();
  const lamps = buildStreetLamps();
  const crosswalks = buildCrosswalks();
  const shrubs = buildShrubClusters(plan);
  const lilongGround = buildLilongGround(anisotropy);
  const landmark = buildPuxiLandmark({ anisotropy });

  group.add(bg.group, skywalk.group, lamps.group, crosswalks.mesh, shrubs.mesh, lilongGround.group, landmark.group);

  const stats = {
    backgroundBuildings: bg.stats.buildings,
    districtBuildings: bg.stats.districtBuildings,
    pudongMidBuildings: bg.stats.pudongMidBuildings,
    puxiRoofSlabs: bg.stats.puxiRoofSlabs,
    pitchRoofs: bg.stats.pitchRoofs,
    penthouses: bg.stats.penthouses,
    streetLamps: lamps.stats.count,
    shrubs: shrubs.stats.count,
    landmark: landmark.stats,
    estimatedDrawCalls:
      bg.stats.drawCalls +
      skywalk.drawCalls +
      lamps.stats.drawCalls +
      crosswalks.drawCalls +
      shrubs.stats.drawCalls +
      lilongGround.stats.drawCalls +
      landmark.stats.drawCalls,
  };

  function dispose() {
    landmark.dispose();
    group.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) m.dispose();
      } else if (obj.material) {
        obj.material.dispose();
      }
    });
    for (const tex of textureCache.values()) tex.dispose();
    textureCache.clear();
  }

  return { group, stats, dispose };
}
