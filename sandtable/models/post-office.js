/**
 * 上海邮政总局（1924）—— 科林斯转角柱廊 + 巴洛克钟楼精模
 * ===========================================================================
 * 建筑特征：
 *   · 坐落苏州河北岸四川路桥北桥头，四层折衷主义花岗岩立面（70 × 60 m）
 *   · 标志性东南转角圆弧鼓座（+X, +Z 角）绕以通高科林斯柱廊
 *   · 转角上方矗立巴洛克四面大钟塔（含 Canvas 四面钟盘）、绿色氧化铜穹顶与塔顶双组经典雕塑剪影
 *   · 最低点 y = 0，主立面朝局部 +Z（面向苏州河与四川路桥），总高 52 m，按材质合并至 ≤ 10 mesh
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const POST_OFFICE_SPEC = {
  width: 70,
  depth: 60,
  height: 52,
  mainBodyHeight: 22.5,
  cornerRadius: 12.2,
  built: 1924,
  colors: {
    granite: 0xc8c0b0,
    baseStone: 0x9c9486,
    trim: 0xded7c8,
    roof: 0x6f685e,
    copperDome: 0x528271,
    sculpture: 0xd8d2c4,
    glass: 0x45535c,
    metal: 0x4b504e,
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

function sphereGeo(r, wSegs, hSegs, x, y, z, phiLength = Math.PI * 2, thetaLength = Math.PI) {
  const g = new THREE.SphereGeometry(r, wSegs, hSegs, 0, phiLength, 0, thetaLength);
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
/* Canvas 贴图：古典花岗岩窗立面 + 巴洛克钟盘                                  */
/* -------------------------------------------------------------------------- */

let facadeTex = null;
function getFacadeTexture() {
  if (typeof document === 'undefined') return null;
  if (facadeTex) return facadeTex;

  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#c8c0b0';
  ctx.fillRect(0, 0, w, h);

  // 4 层立面节奏：底层高拱窗 + 二三层巨柱间长窗 + 四层方窗
  const cols = 6;
  const cw = w / cols;

  // 底层粗石腰线
  ctx.fillStyle = '#a49c8d';
  ctx.fillRect(0, h * 0.72, w, h * 0.28);
  ctx.fillStyle = '#ded7c8';
  ctx.fillRect(0, h * 0.7, w, 5);
  ctx.fillRect(0, h * 0.22, w, 5);

  for (let c = 0; c < cols; c += 1) {
    const cx = c * cw + cw / 2;
    // 竖向附壁柱
    ctx.fillStyle = '#dcd5c6';
    ctx.fillRect(c * cw + 2, h * 0.24, 6, h * 0.45);

    // 四层方窗
    ctx.fillStyle = '#47545c';
    ctx.fillRect(cx - 10, 14, 20, 28);
    // 三层长窗
    ctx.fillRect(cx - 10, 72, 20, 42);
    // 二层长窗
    ctx.fillRect(cx - 10, 126, 20, 42);
    // 底层拱券窗
    ctx.beginPath();
    ctx.arc(cx, 208, 11, Math.PI, 0);
    ctx.lineTo(cx + 11, 242);
    ctx.lineTo(cx - 11, 242);
    ctx.closePath();
    ctx.fill();
  }

  facadeTex = new THREE.CanvasTexture(canvas);
  facadeTex.wrapS = THREE.RepeatWrapping;
  facadeTex.wrapT = THREE.ClampToEdgeWrapping;
  facadeTex.colorSpace = THREE.SRGBColorSpace;
  facadeTex.anisotropy = 4;
  return facadeTex;
}

let clockDialTex = null;
function getClockDialTexture() {
  if (typeof document === 'undefined') return null;
  if (clockDialTex) return clockDialTex;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.45;

  ctx.fillStyle = '#f4efe2';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6f6656';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.strokeStyle = '#2d2a24';
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    ctx.lineWidth = i % 3 === 0 ? 3.5 : 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
    ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
    ctx.stroke();
  }
  // 指针 10:10
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - r * 0.48, cy - r * 0.28);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + r * 0.56, cy - r * 0.34);
  ctx.stroke();

  clockDialTex = new THREE.CanvasTexture(canvas);
  clockDialTex.colorSpace = THREE.SRGBColorSpace;
  return clockDialTex;
}

function facadeBox(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv');
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  for (let i = 0; i < uv.count; i += 1) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, 0.02, 0.02);
    } else if (nx > 0.5) {
      uv.setXY(i, (pos.getZ(i) + d / 2) / 28, (pos.getY(i) + h / 2) / h);
    } else {
      uv.setXY(i, (pos.getX(i) + w / 2) / 28, (pos.getY(i) + h / 2) / h);
    }
  }
  uv.needsUpdate = true;
  g.translate(x, y, z);
  return g;
}

export function createPostOffice() {
  const spec = POST_OFFICE_SPEC;
  const c = spec.colors;
  const group = new THREE.Group();
  group.name = 'ShanghaiPostOffice';

  const baseGeoms = [];
  const wallGeoms = [];
  const trimGeoms = [];
  const roofGeoms = [];
  const copperGeoms = [];
  const sculptureGeoms = [];
  const clockGeoms = [];
  const glassGeoms = [];

  const W = spec.width; // 70
  const D = spec.depth; // 60
  const H = spec.mainBodyHeight; // 22.5

  /* ---- 1. 四层折衷主义 U/L 形围合主楼 + 东南转角圆弧鼓座 ---- */
  // 主体西翼与北翼（为东南角圆弧转角预留弧面过渡）
  baseGeoms.push(boxGeo(W - 4, 2.2, D - 4, -1.5, 1.1, -1.5));
  wallGeoms.push(facadeBox(W - 14, H - 2.2, D - 4, -6.5, 2.2 + (H - 2.2) / 2, -1.5));
  wallGeoms.push(facadeBox(18, H - 2.2, D - 18, W / 2 - 11.5, 2.2 + (H - 2.2) / 2, -8.5));

  // 主楼通长檐口 + 女儿墙 + 屋面
  trimGeoms.push(boxGeo(W - 12.6, 1.35, D - 2.6, -6.5, H + 0.4, -1.5));
  trimGeoms.push(boxGeo(19.4, 1.35, D - 16.6, W / 2 - 11.5, H + 0.4, -8.5));
  roofGeoms.push(boxGeo(W - 15.6, 0.5, D - 5.6, -6.5, H + 1.0, -1.5));
  roofGeoms.push(boxGeo(16.6, 0.5, D - 19.6, W / 2 - 11.5, H + 1.0, -8.5));

  // 南立面（面向苏州河）与东立面（面向四川北路）通高巨型科林斯柱廊
  const colY0 = 5.8;
  const colH = H - colY0 - 1.2;
  const colMidY = colY0 + colH / 2;
  for (let x = -W / 2 + 6; x <= 14; x += 6.2) {
    trimGeoms.push(cylGeo(0.55, 0.64, colH, 8, x, colMidY, D / 2 - 2.8));
    trimGeoms.push(boxGeo(1.5, 0.7, 1.5, x, colY0 + colH + 0.3, D / 2 - 2.8));
  }
  for (let z = -D / 2 + 6; z <= 10; z += 6.4) {
    trimGeoms.push(cylGeo(0.55, 0.64, colH, 8, W / 2 - 2.2, colMidY, z));
    trimGeoms.push(boxGeo(1.5, 0.7, 1.5, W / 2 - 2.2, colY0 + colH + 0.3, z));
  }

  /* ---- 2. 东南转角圆弧鼓座 + 通高科林斯列柱（最具辨识度转角） ---- */
  const cx = W / 2 - 13.0; // +22
  const cz = D / 2 - 13.0; // +17
  const rDrum = spec.cornerRadius;

  baseGeoms.push(cylGeo(rDrum + 0.8, rDrum + 1.2, 6.0, 20, cx, 3.0, cz));
  // 弧形内退主体
  baseGeoms.push(cylGeo(rDrum - 1.4, rDrum - 1.4, H - 6.0, 20, cx, 6.0 + (H - 6.0) / 2, cz));
  // 弧形通高科林斯柱廊（绕转角排布 14 根）
  const colCount = 14;
  for (let i = 0; i < colCount; i += 1) {
    const a = (i / colCount) * Math.PI * 2;
    const px = cx + Math.cos(a) * (rDrum - 0.15);
    const pz = cz + Math.sin(a) * (rDrum - 0.15);
    trimGeoms.push(cylGeo(0.52, 0.62, colH, 8, px, colMidY, pz));
    trimGeoms.push(boxGeo(1.45, 0.75, 1.45, px, colY0 + colH + 0.3, pz));
    trimGeoms.push(boxGeo(1.45, 0.65, 1.45, px, colY0 - 0.25, pz));
  }
  // 转角环形大檐口与女儿墙栏板
  trimGeoms.push(cylGeo(rDrum + 1.4, rDrum + 0.9, 1.65, 24, cx, H + 0.45, cz));
  trimGeoms.push(cylGeo(rDrum + 0.5, rDrum + 0.5, 1.2, 24, cx, H + 1.8, cz));

  /* ---- 3. 巴洛克四面大钟塔（y = 24 → 52 m） ---- */
  const tBaseY = H + 1.5; // 24.0
  // 钟塔基座方台
  trimGeoms.push(boxGeo(15.2, 4.2, 15.2, cx, tBaseY + 2.1, cz));
  trimGeoms.push(boxGeo(16.2, 0.75, 16.2, cx, tBaseY + 4.4, cz));

  // 钟塔中段（四面钟室 + 四角成对巴洛克倚柱）
  const clkY = tBaseY + 4.8; // 28.8
  const clkH = 10.4;
  trimGeoms.push(boxGeo(12.2, clkH, 12.2, cx, clkY + clkH / 2, cz));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      trimGeoms.push(boxGeo(2.3, clkH + 0.8, 2.3, cx + sx * 5.8, clkY + clkH / 2, cz + sz * 5.8));
    }
  }
  // 四面暗色拱券窗框
  glassGeoms.push(boxGeo(5.2, 4.6, 12.5, cx, clkY + 2.8, cz));
  glassGeoms.push(boxGeo(12.5, 4.6, 5.2, cx, clkY + 2.8, cz));

  // 四面大钟盘（Canvas 贴图）
  const dialY = clkY + 7.4;
  const dialR = 2.1;
  const dialFaces = [
    { x: cx, z: cz + 6.22, rotY: 0 },
    { x: cx, z: cz - 6.22, rotY: Math.PI },
    { x: cx + 6.22, z: cz, rotY: Math.PI / 2 },
    { x: cx - 6.22, z: cz, rotY: -Math.PI / 2 },
  ];
  for (const f of dialFaces) {
    const g = new THREE.PlaneGeometry(dialR * 2, dialR * 2);
    g.rotateY(f.rotY);
    g.translate(f.x, dialY, f.z);
    clockGeoms.push(g);
  }

  // 钟室顶部挑檐 + 四组古典山花与双组群雕剪影（面向东南与西北）
  const domeBaseY = clkY + clkH; // 39.2
  trimGeoms.push(boxGeo(14.6, 1.0, 14.6, cx, domeBaseY + 0.5, cz));

  // 塔顶双组经典群雕剪影（置于东南与西南檐口台座上）
  for (const [dx, dz] of [[5.2, 5.2], [-5.2, 5.2], [5.2, -5.2], [-5.2, -5.2]]) {
    // 雕像基座 + 三人物剪影（高举火炬/羽翼意象）
    sculptureGeoms.push(boxGeo(2.2, 1.4, 2.2, cx + dx, domeBaseY + 1.7, cz + dz));
    sculptureGeoms.push(cylGeo(0.42, 0.58, 3.0, 6, cx + dx, domeBaseY + 3.9, cz + dz));
    sculptureGeoms.push(sphereGeo(0.45, 6, 5, cx + dx, domeBaseY + 5.6, cz + dz));
    sculptureGeoms.push(cylGeo(0.32, 0.45, 2.2, 6, cx + dx * 0.82, domeBaseY + 3.4, cz + dz * 0.82));
  }

  // 绿色氧化铜巴洛克鼓座 + 葱形/半球穹顶 + 采光亭与塔尖（最高点精确落于 52.0 m）
  const drumY = domeBaseY + 1.0; // 40.2
  trimGeoms.push(cylGeo(5.1, 5.4, 2.6, 16, cx, drumY + 1.3, cz));
  // 绿色铜穹顶（y = 42.8 → 48.2）
  const domeGeo = sphereGeo(5.3, 18, 10, cx, drumY + 2.6, cz, Math.PI * 2, Math.PI / 2);
  copperGeoms.push(domeGeo);
  // 顶部采光灯笼亭 + 细尖塔（升至 52.0 m）
  copperGeoms.push(cylGeo(1.45, 1.65, 1.8, 10, cx, 48.6, cz));
  copperGeoms.push(cylGeo(0.08, 1.25, 2.5, 10, cx, 50.75, cz));

  /* ---- 合并材质网格（8 个 mesh ≤ 16） ---- */
  const fTex = getFacadeTexture();
  const cTex = getClockDialTexture();
  const meshes = [
    mergeMesh(baseGeoms, new THREE.MeshStandardMaterial({ color: c.baseStone, roughness: 0.92, metalness: 0.02, flatShading: true }), 'PostOfficeBase'),
    mergeMesh(
      wallGeoms,
      new THREE.MeshStandardMaterial({ map: fTex, color: fTex ? 0xffffff : c.granite, roughness: 0.85, metalness: 0.02 }),
      'PostOfficeFacade',
      true,
    ),
    mergeMesh(trimGeoms, new THREE.MeshStandardMaterial({ color: c.trim, roughness: 0.82, metalness: 0.02, flatShading: true }), 'PostOfficeColonnadeAndTower'),
    mergeMesh(roofGeoms, new THREE.MeshStandardMaterial({ color: c.roof, roughness: 0.9, metalness: 0 }), 'PostOfficeRoof'),
    mergeMesh(copperGeoms, new THREE.MeshStandardMaterial({ color: c.copperDome, roughness: 0.58, metalness: 0.16 }), 'PostOfficeCopperDome'),
    mergeMesh(sculptureGeoms, new THREE.MeshStandardMaterial({ color: c.sculpture, roughness: 0.78, metalness: 0.04, flatShading: true }), 'PostOfficeSculptures'),
    mergeMesh(glassGeoms, new THREE.MeshStandardMaterial({ color: c.glass, roughness: 0.38, metalness: 0.18 }), 'PostOfficeGlass'),
    mergeMesh(
      clockGeoms,
      new THREE.MeshStandardMaterial({ map: cTex, color: 0xffffff, roughness: 0.65, metalness: 0.04 }),
      'PostOfficeClockDials',
      true,
    ),
  ];

  for (const m of meshes) if (m) group.add(m);
  return group;
}
