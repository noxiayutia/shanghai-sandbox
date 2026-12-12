/**
 * 震旦国际大楼（Aurora Plaza，185 m）—— 金色弧冠 + 临江巨幕精模
 * ===========================================================================
 * 建筑特征：
 *   · 总高 185 m，占地 54 × 46 m，最低点 y = 0
 *   · 标志性暖香槟金色幕墙立面 + 顶部舒展的「金色弧形大挑檐顶冠」
 *   · 临黄浦江一侧（局部 +Z，沙盘 yawDeg = -90 时面朝外滩）嵌巨幅深蓝 LED 幕墙面板
 *     （Canvas 绘制简洁高雅的城市天际线光带与「震旦 AURORA」标识）
 *   · 按材质 mergeGeometries 合并至 6 个 mesh（≤ 10）
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const AURORA_SPEC = {
  width: 54,
  depth: 46,
  height: 185,
  shaftTop: 168,
  podiumHeight: 22,
  built: 2003,
  colors: {
    goldGlass: 0xc9b078,
    goldMetal: 0xd8be7e,
    goldCrown: 0xdec480,
    podiumStone: 0xb4a488,
    darkRoof: 0x6b604e,
  },
};

function normalizeGeo(raw, keepUv = false) {
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!keepUv && g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

function boxGeo(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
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
/* Canvas 贴图：香槟金幕墙 + 临江深蓝 LED 巨幕                                 */
/* -------------------------------------------------------------------------- */

let goldWallTex = null;
function getGoldWallTexture() {
  if (typeof document === 'undefined') return null;
  if (goldWallTex) return goldWallTex;

  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#e3ca8a');
  grad.addColorStop(0.5, '#c7ab6c');
  grad.addColorStop(1, '#a98e55');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 水平金窗带
  for (let y = 0; y < h; y += 10) {
    ctx.fillStyle = 'rgba(72, 60, 38, 0.34)';
    ctx.fillRect(0, y, w, 4);
    ctx.fillStyle = 'rgba(255, 242, 200, 0.25)';
    ctx.fillRect(0, y + 4, w, 2);
  }
  // 竖向金色幕墙肋
  ctx.fillStyle = 'rgba(248, 232, 185, 0.32)';
  for (let x = 0; x < w; x += 16) {
    ctx.fillRect(x, 0, 2, h);
  }

  goldWallTex = new THREE.CanvasTexture(canvas);
  goldWallTex.wrapS = THREE.RepeatWrapping;
  goldWallTex.wrapT = THREE.RepeatWrapping;
  goldWallTex.repeat.set(2, 3);
  goldWallTex.colorSpace = THREE.SRGBColorSpace;
  goldWallTex.anisotropy = 4;
  return goldWallTex;
}

let ledScreenTex = null;
function getLedScreenTexture() {
  if (typeof document === 'undefined') return null;
  if (ledScreenTex) return ledScreenTex;

  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 深蓝夜空 LED 幕墙底色
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#102848');
  bg.addColorStop(0.55, '#173b69');
  bg.addColorStop(1, '#0d2240');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 细密 LED 水平灯条扫描质感
  ctx.fillStyle = 'rgba(90, 165, 235, 0.14)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 1.5);
  }

  // 优雅的金色与青色城市光带流线
  const waveGrad = ctx.createLinearGradient(0, 140, w, 390);
  waveGrad.addColorStop(0, 'rgba(72, 180, 240, 0.45)');
  waveGrad.addColorStop(0.5, 'rgba(242, 200, 110, 0.55)');
  waveGrad.addColorStop(1, 'rgba(72, 180, 240, 0.38)');
  ctx.strokeStyle = waveGrad;
  for (let k = 0; k < 5; k += 1) {
    ctx.lineWidth = 4 - k * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, 220 + k * 34);
    ctx.bezierCurveTo(w * 0.33, 175 + k * 28, w * 0.66, 285 + k * 24, w, 210 + k * 30);
    ctx.stroke();
  }

  // 顶部简洁「震 旦 / AURORA」标牌（对照实拍金色顶额）
  ctx.fillStyle = '#e8c46a';
  ctx.fillRect(14, 16, w - 28, 74);
  ctx.fillStyle = '#9c2424';
  ctx.font = '700 40px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('震   旦', w / 2, 46);
  ctx.fillStyle = '#5c4620';
  ctx.font = '600 15px "Segoe UI", sans-serif';
  ctx.fillText('A U R O R A', w / 2, 74);

  // 底部简洁城市剪影光点
  ctx.fillStyle = 'rgba(255, 224, 148, 0.65)';
  const bars = [22, 46, 30, 62, 78, 52, 36, 48, 28];
  const bw = (w - 40) / bars.length;
  for (let i = 0; i < bars.length; i += 1) {
    ctx.fillRect(20 + i * bw + 4, h - 24 - bars[i], bw - 8, bars[i]);
  }

  ledScreenTex = new THREE.CanvasTexture(canvas);
  ledScreenTex.colorSpace = THREE.SRGBColorSpace;
  ledScreenTex.anisotropy = 4;
  return ledScreenTex;
}

/** 构造震旦标志性金色弧形大挑檐顶冠（沿 Z 挤出的优美弧拱翼冠） */
function curvedCrownGeo(width, depth, baseY, peakY) {
  const hw = width / 2;
  const segs = 16;
  const shape = new THREE.Shape();

  // 上弧线（两侧微翘、中央拱起至 peakY）
  for (let i = 0; i <= segs; i += 1) {
    const t = (i / segs) * 2 - 1; // -1 .. 1
    const x = t * hw;
    const y = baseY + 5.5 + (peakY - baseY - 5.5) * Math.cos((t * Math.PI) / 2);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  // 下弧线（留出厚重舒展的弧形大挑檐）
  for (let i = segs; i >= 0; i -= 1) {
    const t = (i / segs) * 2 - 1;
    const x = t * hw;
    const y = baseY + (peakY - baseY - 9.0) * Math.cos((t * Math.PI) / 2);
    shape.lineTo(x, y);
  }
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

export function createAuroraPlaza() {
  const spec = AURORA_SPEC;
  const c = spec.colors;
  const group = new THREE.Group();
  group.name = 'AuroraPlaza';

  const goldWallGeoms = [];
  const goldMetalGeoms = [];
  const crownGeoms = [];
  const podiumGeoms = [];
  const roofGeoms = [];

  const W = spec.width; // 54
  const D = spec.depth; // 46
  const H = spec.shaftTop; // 168

  /* ---- 1. 底层石材与香槟金裙楼（y = 0 → 22 m） ---- */
  podiumGeoms.push(boxGeo(W, 2.4, D, 0, 1.2, 0));
  podiumGeoms.push(boxGeo(W - 2.0, spec.podiumHeight - 2.4, D - 2.0, 0, 2.4 + (spec.podiumHeight - 2.4) / 2, 0));
  goldMetalGeoms.push(boxGeo(W - 0.6, 1.4, D - 0.6, 0, spec.podiumHeight + 0.3, 0));

  /* ---- 2. 主体金色幕墙塔身（略微阶梯式分翼，y = 22 → 168 m） ---- */
  const shaftH = H - spec.podiumHeight;
  const shaftMid = spec.podiumHeight + shaftH / 2;
  // 中央主塔体
  goldWallGeoms.push(boxGeo(44, shaftH, 34, 0, shaftMid, -2));
  // 东西两侧弧肩附翼
  for (const side of [-1, 1]) {
    goldWallGeoms.push(boxGeo(5.2, shaftH - 10, 26, side * 23.6, spec.podiumHeight + (shaftH - 10) / 2, -2));
    // 竖向金色金属立肋
    goldMetalGeoms.push(boxGeo(1.1, shaftH + 4, 1.4, side * 22.2, shaftMid + 2, 15.2));
    goldMetalGeoms.push(boxGeo(1.1, shaftH + 4, 1.4, side * 22.2, shaftMid + 2, -19.2));
  }

  // 水平金色腰带
  for (const ry of [62, 108, 152, H]) {
    goldMetalGeoms.push(boxGeo(46, 1.5, 36, 0, ry, -2));
  }

  /* ---- 3. 标志性金色弧形大挑檐顶冠（y = 168 → 185 m） ---- */
  // 顶冠内退机电幕墙盒
  roofGeoms.push(boxGeo(38, 11.5, 28, 0, H + 5.75, -2));
  // 外挑舒展的金色双层弧形大挑檐翼冠（宽 53 m，最高点精准落于 185.0 m）
  crownGeoms.push(curvedCrownGeo(53.0, 39.5, H + 2.5, spec.height));
  // 冠顶下方横向金属装饰肋栅
  for (let x = -18; x <= 18; x += 6) {
    goldMetalGeoms.push(boxGeo(0.8, 12.0, 31.0, x, H + 6.0, -2));
  }

  /* ---- 4. 合并材质网格（5 个主体 mesh + 1 个临江 LED 巨幕 = 6 mesh ≤ 10） ---- */
  const wTex = getGoldWallTexture();
  const meshes = [
    mergeMesh(
      goldWallGeoms,
      new THREE.MeshStandardMaterial({
        map: wTex,
        color: wTex ? 0xffffff : c.goldGlass,
        roughness: 0.34,
        metalness: 0.24,
      }),
      'AuroraGoldCurtain',
      true,
    ),
    mergeMesh(goldMetalGeoms, new THREE.MeshStandardMaterial({ color: c.goldMetal, roughness: 0.38, metalness: 0.28 }), 'AuroraGoldTrim'),
    mergeMesh(crownGeoms, new THREE.MeshStandardMaterial({ color: c.goldCrown, roughness: 0.32, metalness: 0.28 }), 'AuroraCurvedCrown'),
    mergeMesh(podiumGeoms, new THREE.MeshStandardMaterial({ color: c.podiumStone, roughness: 0.82, metalness: 0.04, flatShading: true }), 'AuroraPodium'),
    mergeMesh(roofGeoms, new THREE.MeshStandardMaterial({ color: c.darkRoof, roughness: 0.85, metalness: 0.06 }), 'AuroraRoofCore'),
  ];
  for (const m of meshes) if (m) group.add(m);

  // 临黄浦江一侧（局部 +Z，沙盘 yawDeg = -90 时正对外滩）巨幅深蓝 LED 幕墙面板
  const ledTex = getLedScreenTexture();
  const ledPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(39.0, 126.0),
    new THREE.MeshStandardMaterial({
      map: ledTex,
      color: 0xffffff,
      emissive: 0x1e4a7d,
      emissiveMap: ledTex,
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.1,
    }),
  );
  ledPanel.name = 'AuroraLedScreen';
  ledPanel.position.set(0, 96.0, 15.35);
  group.add(ledPanel);

  return group;
}
