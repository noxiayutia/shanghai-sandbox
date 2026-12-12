/**
 * 上海大厦（Broadway Mansions，1934）—— 八字折翼 Art Deco 退台塔楼精模
 * ===========================================================================
 * 对照 `references/02_waterfront_promenade/06_外白渡桥_Waibaidu_Bridge/03_detail.jpg` 实拍：
 *   · 标志性「八字形」展开双翼平面（左右两翼向前外展约 24°，合抱面向苏州河与外白渡桥）
 *   · Art Deco 五段逐级退台塔身，中央主塔登顶至 75 m，含顶层观测挑檐与旗杆（总高 78 m）
 *   · 底层两层花岗岩粗石基座 + 暖赭褐色面砖主体 + 竖向窗带 Canvas 纹理
 *   · 最低点 y = 0，主立面朝局部 +Z，占地 64 × 42 m，按材质合并至 ≤ 10 mesh
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BROADWAY_SPEC = {
  width: 64,
  depth: 42,
  height: 78,
  podiumHeight: 9.2,
  towerTop: 75.0,
  wingAngleDeg: 24,
  built: 1934,
  colors: {
    granite: 0x8d8478,
    brick: 0xb68656,
    brickTrim: 0xc89a69,
    roof: 0x6f6152,
    metal: 0xc2bcb2,
    glass: 0x45535b,
  },
};

function normalizeGeo(raw, keepUv = false) {
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!keepUv && g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

function boxGeo(w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function cylGeo(rTop, rBot, h, segs, x, y, z) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs, 1);
  g.translate(x, y, z);
  return g;
}

function mergeMesh(geoms, material, name, keepUv = false) {
  if (!geoms.length) return null;
  const prepared = geoms.map((g) => normalizeGeo(g, keepUv));
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  return mesh;
}

/* -------------------------------------------------------------------------- */
/* 红褐面砖 + Art Deco 竖向窗带 Canvas 贴图                                    */
/* -------------------------------------------------------------------------- */

let brickWindowTex = null;
function getBrickWindowTexture() {
  if (typeof document === 'undefined') return null;
  if (brickWindowTex) return brickWindowTex;

  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 暖赭红褐面砖底色（实拍色感）
  ctx.fillStyle = '#b98856';
  ctx.fillRect(0, 0, w, h);

  // 细微水平砖缝与竖向壁柱明暗
  const cols = 8;
  const rows = 8;
  const cw = w / cols;
  const ch = h / rows;

  for (let c = 0; c < cols; c += 1) {
    // 竖向 Art Deco 砖壁柱高光
    ctx.fillStyle = c % 2 === 0 ? 'rgba(225, 185, 138, 0.24)' : 'rgba(130, 86, 48, 0.16)';
    ctx.fillRect(c * cw, 0, 5, h);
  }

  for (let r = 0; r < rows; r += 1) {
    // 层间腰线
    ctx.fillStyle = 'rgba(118, 78, 44, 0.28)';
    ctx.fillRect(0, r * ch, w, 3);

    for (let c = 0; c < cols; c += 1) {
      const wx = c * cw + 6;
      const wy = r * ch + 7;
      const ww = cw - 12;
      const wh = ch - 13;

      // 窗框阴影
      ctx.fillStyle = '#4e3e33';
      ctx.fillRect(wx - 1, wy - 1, ww + 2, wh + 2);
      // 暗钢窗玻璃
      ctx.fillStyle = (r + c) % 5 === 0 ? '#5c6b72' : '#435057';
      ctx.fillRect(wx, wy, ww, wh);
      // 窗格十字棂
      ctx.fillStyle = '#8b735c';
      ctx.fillRect(wx + ww * 0.48, wy, 2, wh);
      ctx.fillRect(wx, wy + wh * 0.46, ww, 2);
      // 石窗台线
      ctx.fillStyle = '#d8bc95';
      ctx.fillRect(wx - 1, wy + wh + 1, ww + 2, 2);
    }
  }

  brickWindowTex = new THREE.CanvasTexture(canvas);
  brickWindowTex.wrapS = THREE.RepeatWrapping;
  brickWindowTex.wrapT = THREE.RepeatWrapping;
  brickWindowTex.repeat.set(2, 3);
  brickWindowTex.colorSpace = THREE.SRGBColorSpace;
  brickWindowTex.anisotropy = 4;
  return brickWindowTex;
}

/** 根据盒子尺寸缩放 UV，保证各退台段窗格比例统一 */
function scaledBoxGeo(w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv');
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  for (let i = 0; i < uv.count; i += 1) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, (pos.getX(i) + w / 2) / 28, (pos.getZ(i) + d / 2) / 28);
    } else if (nx > 0.5) {
      uv.setXY(i, (pos.getZ(i) + d / 2) / 26, (pos.getY(i) + h / 2) / 26);
    } else {
      uv.setXY(i, (pos.getX(i) + w / 2) / 26, (pos.getY(i) + h / 2) / 26);
    }
  }
  uv.needsUpdate = true;
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

export function createBroadwayMansions() {
  const spec = BROADWAY_SPEC;
  const c = spec.colors;
  const group = new THREE.Group();
  group.name = 'BroadwayMansions';

  const graniteGeoms = [];
  const brickGeoms = [];
  const trimGeoms = [];
  const roofGeoms = [];
  const glassGeoms = [];
  const metalGeoms = [];

  const wingAngle = (spec.wingAngleDeg * Math.PI) / 180;
  const podH = spec.podiumHeight;

  /* ---- 1. 底层花岗岩粗石基座（含八字折翼底座 + 入口雨棚） ---- */
  // 中央主基座
  graniteGeoms.push(boxGeo(28, podH, 24, 0, podH / 2, -2));
  // 左右八字折翼基座（翼长 23 m、进深 15.5 m，前端向 +Z 展开）
  for (const side of [-1, 1]) {
    const rot = -side * wingAngle;
    const wx = side * 17.8;
    const wz = 4.2;
    graniteGeoms.push(boxGeo(22.0, podH, 15.2, wx, podH / 2, wz, rot));
    // 基座石勒脚与顶部线脚
    trimGeoms.push(boxGeo(22.6, 0.75, 15.8, wx, podH + 0.15, wz, rot));
  }
  // 中央基座顶线脚与主入口花岗岩门廊
  trimGeoms.push(boxGeo(28.8, 0.75, 24.8, 0, podH + 0.15, -2));
  graniteGeoms.push(boxGeo(14, 5.2, 4.2, 0, 2.6, 11.4));
  glassGeoms.push(boxGeo(10.4, 3.8, 0.5, 0, 2.1, 13.4));
  metalGeoms.push(boxGeo(12.2, 0.42, 3.2, 0, 5.1, 14.2)); // 入口雨棚

  /* ---- 2. Art Deco 五段逐级退台塔身（中央体量 + 八字折翼退台） ---- */
  // 第 1 段（低区展开双翼：y = 9.2 → 35 m）
  const t1H = 25.8;
  brickGeoms.push(scaledBoxGeo(26, t1H, 22, 0, podH + t1H / 2, -2));
  for (const side of [-1, 1]) {
    const rot = -side * wingAngle;
    brickGeoms.push(scaledBoxGeo(21.0, t1H, 14.2, side * 17.6, podH + t1H / 2, 4.0, rot));
    trimGeoms.push(boxGeo(21.6, 0.65, 14.8, side * 17.6, podH + t1H + 0.1, 4.0, rot));
    roofGeoms.push(boxGeo(20.4, 0.35, 13.6, side * 17.6, podH + t1H + 0.4, 4.0, rot));
  }

  // 第 2 段（中区双翼内收：y = 35 → 50 m）
  const t2Y = 35;
  const t2H = 15;
  brickGeoms.push(scaledBoxGeo(25, t2H, 21, 0, t2Y + t2H / 2, -2));
  for (const side of [-1, 1]) {
    const rot = -side * wingAngle;
    brickGeoms.push(scaledBoxGeo(15.6, t2H, 13.6, side * 15.2, t2Y + t2H / 2, 2.6, rot));
    trimGeoms.push(boxGeo(16.2, 0.65, 14.2, side * 15.2, t2Y + t2H + 0.1, 2.6, rot));
    roofGeoms.push(boxGeo(15.0, 0.35, 13.0, side * 15.2, t2Y + t2H + 0.4, 2.6, rot));
  }

  // 第 3 段（高区肩部塔楼：y = 50 → 61 m）
  const t3Y = 50;
  const t3H = 11;
  brickGeoms.push(scaledBoxGeo(24, t3H, 19.5, 0, t3Y + t3H / 2, -2));
  for (const side of [-1, 1]) {
    const rot = -side * wingAngle;
    brickGeoms.push(scaledBoxGeo(9.6, t3H, 12.0, side * 12.4, t3Y + t3H / 2, 1.4, rot));
    trimGeoms.push(boxGeo(10.2, 0.6, 12.6, side * 12.4, t3Y + t3H + 0.1, 1.4, rot));
    roofGeoms.push(boxGeo(9.0, 0.32, 11.4, side * 12.4, t3Y + t3H + 0.35, 1.4, rot));
  }
  trimGeoms.push(boxGeo(24.8, 0.65, 20.3, 0, t3Y + t3H + 0.1, -2));

  // 第 4 段（中央主塔上段：y = 61 → 70 m，带两侧小角塔凸肋）
  const t4Y = 61;
  const t4H = 9;
  brickGeoms.push(scaledBoxGeo(18.8, t4H, 16.4, 0, t4Y + t4H / 2, -2));
  for (const side of [-1, 1]) {
    brickGeoms.push(scaledBoxGeo(4.8, t4H - 2.0, 7.6, side * 10.6, t4Y + (t4H - 2.0) / 2, -1.6));
  }
  trimGeoms.push(boxGeo(19.6, 0.7, 17.2, 0, t4Y + t4H + 0.1, -2));
  roofGeoms.push(boxGeo(18.2, 0.35, 15.8, 0, t4Y + t4H + 0.4, -2));

  // 第 5 段（顶层观测塔冠 + 竖向 Art Deco 装饰肋：y = 70 → 75 m）
  const t5Y = 70;
  const t5H = 5.0;
  brickGeoms.push(scaledBoxGeo(13.6, t5H, 12.2, 0, t5Y + t5H / 2, -2));
  // 顶层挑檐与观景女儿墙
  trimGeoms.push(boxGeo(15.2, 0.75, 13.8, 0, t5Y + t5H - 0.15, -2));
  roofGeoms.push(boxGeo(13.2, 0.45, 11.8, 0, t5Y + t5H + 0.35, -2));

  // 中央正面竖向 Art Deco 阶梯装饰凸肋（贯通立面增强纵深感）
  for (const sx of [-4.2, 0, 4.2]) {
    trimGeoms.push(boxGeo(1.1, 61.5, 0.9, sx, podH + 30.75, 8.9));
  }

  // 顶层旗杆（升至 78 m）
  metalGeoms.push(cylGeo(0.08, 0.14, 3.0, 6, 0, spec.towerTop + 1.5, -2));

  /* ---- 合并材质网格（6 个 mesh ≤ 14） ---- */
  const brickTex = getBrickWindowTexture();
  const meshes = [
    mergeMesh(graniteGeoms, new THREE.MeshStandardMaterial({ color: c.granite, roughness: 0.92, metalness: 0.02, flatShading: true }), 'BroadwayGranite'),
    mergeMesh(
      brickGeoms,
      new THREE.MeshStandardMaterial({
        map: brickTex,
        color: brickTex ? 0xffffff : c.brick,
        roughness: 0.84,
        metalness: 0.02,
      }),
      'BroadwayBrickBody',
      true,
    ),
    mergeMesh(trimGeoms, new THREE.MeshStandardMaterial({ color: c.brickTrim, roughness: 0.82, metalness: 0.02, flatShading: true }), 'BroadwayTrim'),
    mergeMesh(roofGeoms, new THREE.MeshStandardMaterial({ color: c.roof, roughness: 0.9, metalness: 0 }), 'BroadwayRoof'),
    mergeMesh(glassGeoms, new THREE.MeshStandardMaterial({ color: c.glass, roughness: 0.35, metalness: 0.18 }), 'BroadwayEntranceGlass'),
    mergeMesh(metalGeoms, new THREE.MeshStandardMaterial({ color: c.metal, roughness: 0.48, metalness: 0.25 }), 'BroadwayMetal'),
  ];

  for (const m of meshes) if (m) group.add(m);
  return group;
}
