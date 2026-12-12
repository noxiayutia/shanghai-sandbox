/**
 * 上海市人民英雄纪念塔（1994）—— 实拍精模
 * ===========================================================================
 * 严格对照 `references/02_waterfront_promenade/05_人民英雄纪念塔_Monument_Peoples_Heroes/`
 * 的 `01_overview.jpg` 与 `02_perspective.jpg` 实拍图建模：
 *   · 三根并立渐收枪状浅灰花岗岩主塔柱（呈 120° 围合，自下而上略微内倾相聚，顶部直指 60 m）
 *   · 塔柱间底部留出高耸通透门洞、中上部设退进深色凹槽与连接横梁，轮廓锋利挺拔
 *   · 环形阶梯下沉广场基座 + 暗色花岗岩浮雕壁带 + 红色花坛
 *   · 正面标志性弧形花岗岩题字照壁（Canvas 绘制烫金题字「上海市人民英雄纪念塔」+ 两侧通透门框）
 *   · 最低点 y = 0，基座直径 36 m，总高 60 m，按材质合并至 6 个 mesh（≤ 8）
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const HEROES_MONUMENT_SPEC = {
  diameter: 36,
  width: 36,
  depth: 36,
  height: 60,
  plinthHeight: 2.6,
  built: 1994,
  colors: {
    graniteLight: 0xd6d2c7,
    granitePlinth: 0xb6b1a5,
    reliefDark: 0x5c554c,
    innerShadow: 0x3f4346,
    flowerBed: 0x7b2528,
    inscriptionWall: 0xc2bdb2,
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
/* 实拍定制：渐收内倾「枪状」花岗岩主塔柱（直接构造封闭六面棱台，零变形）       */
/* -------------------------------------------------------------------------- */

/**
 * 在局部径向坐标系构造一根沿径向排布、随高度向中心内倾且截面渐收的枪状塔柱：
 *   - radialDir: angle 指向外侧
 *   - 底部宽 (radialThick0 × tangWidth0)，中心径向距 r0
 *   - 顶部宽 (radialThick1 × tangWidth1)，中心径向距 r1
 */
function taperedPylonGeo(angle, y0, y1, r0, r1, radT0, radT1, tanW0, tanW1) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // 局部坐标：u 沿径向向外，v 沿切向
  const toXYZ = (u, v, y) => [u * cos - v * sin, y, u * sin + v * cos];

  const b0 = toXYZ(r0 - radT0 / 2, -tanW0 / 2, y0);
  const b1 = toXYZ(r0 + radT0 / 2, -tanW0 / 2, y0);
  const b2 = toXYZ(r0 + radT0 / 2, tanW0 / 2, y0);
  const b3 = toXYZ(r0 - radT0 / 2, tanW0 / 2, y0);

  const t0 = toXYZ(r1 - radT1 / 2, -tanW1 / 2, y1);
  const t1 = toXYZ(r1 + radT1 / 2, -tanW1 / 2, y1);
  const t2 = toXYZ(r1 + radT1 / 2, tanW1 / 2, y1);
  const t3 = toXYZ(r1 - radT1 / 2, tanW1 / 2, y1);

  const verts = [b0, b1, b2, b3, t0, t1, t2, t3];
  const faces = [
    [4, 5, 6, 7], // 顶面
    [0, 3, 2, 1], // 底面
    [0, 1, 5, 4], // −切向侧面
    [2, 3, 7, 6], // +切向侧面
    [1, 2, 6, 5], // 外侧面
    [3, 0, 4, 7], // 内侧面
  ];

  const pos = [];
  for (const [a, b, c, d] of faces) {
    pos.push(...verts[a], ...verts[b], ...verts[c]);
    pos.push(...verts[a], ...verts[c], ...verts[d]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/* -------------------------------------------------------------------------- */
/* Canvas 题字牌：「上海市人民英雄纪念塔」（暗金浮雕字）                        */
/* -------------------------------------------------------------------------- */

let inscriptionTex = null;
function getInscriptionTexture() {
  if (typeof document === 'undefined') return null;
  if (inscriptionTex) return inscriptionTex;

  const w = 512;
  const h = 112;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#aba69a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#8b8578';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = '#c8a64e';
  ctx.font = '700 44px "KaiTi", "STKaiti", "PingFang SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('上海市人民英雄纪念塔', w / 2, h / 2 + 2);

  inscriptionTex = new THREE.CanvasTexture(canvas);
  inscriptionTex.colorSpace = THREE.SRGBColorSpace;
  inscriptionTex.anisotropy = 4;
  return inscriptionTex;
}

export function createPeoplesHeroesMonument() {
  const spec = HEROES_MONUMENT_SPEC;
  const c = spec.colors;
  const group = new THREE.Group();
  group.name = 'PeoplesHeroesMonument';

  const lightStoneGeoms = [];
  const plinthGeoms = [];
  const reliefGeoms = [];
  const darkCoreGeoms = [];
  const flowerGeoms = [];

  const R = spec.diameter / 2; // 18 m

  /* ---- 1. 环形阶梯广场与下沉基座（y = 0 → 2.6 m） ---- */
  plinthGeoms.push(cylGeo(R, R, 0.55, 28, 0, 0.275, 0));
  plinthGeoms.push(cylGeo(R - 1.4, R - 1.1, 0.55, 28, 0, 0.825, 0));
  plinthGeoms.push(cylGeo(R - 2.8, R - 2.5, 0.65, 28, 0, 1.425, 0));
  // 中央承塔台座
  plinthGeoms.push(cylGeo(11.6, 12.2, 0.9, 24, 0, 2.2, 0));

  // 基座环形暗色花岗岩浮雕壁带（环绕广场外侧）
  reliefGeoms.push(cylGeo(R - 2.4, R - 2.4, 0.85, 24, 0, 1.95, 0));
  // 广场前侧红色花坛（对照实拍 02_perspective.jpg）
  flowerGeoms.push(boxGeo(11.5, 0.55, 2.6, 0, 2.0, 12.6));
  reliefGeoms.push(boxGeo(2.8, 0.85, 1.4, 0, 2.15, 13.7)); // 黑色献花石台

  /* ---- 2. 正面弧形花岗岩题字照壁（+Z 侧，带左右透空门框） ---- */
  const wallY = 2.6;
  // 中央题字屏壁主体
  plinthGeoms.push(boxGeo(12.2, 4.4, 1.1, 0, wallY + 2.2, 11.2));
  // 左右翼墙（略向内折形成弧面照壁感，留通透门洞）
  for (const side of [-1, 1]) {
    const rot = -side * 0.24;
    // 上方横楣
    plinthGeoms.push(boxGeo(5.6, 1.25, 1.0, side * 8.4, wallY + 3.85, 10.4, rot));
    // 外侧端柱
    plinthGeoms.push(boxGeo(1.25, 4.4, 1.05, side * 10.6, wallY + 2.2, 9.8, rot));
  }

  /* ---- 3. 三根并立渐收枪状花岗岩主塔柱（y = 2.6 → 60.0 m） ---- */
  // 120° 对称排列：两根朝前外展、一根在后（与实拍正视构图完全一致）
  const angles = [Math.PI / 6, (5 * Math.PI) / 6, (3 * Math.PI) / 2];
  const baseY = spec.plinthHeight; // 2.6
  const topY = spec.height; // 60.0

  for (const a of angles) {
    // 主枪身（从底层宽阔厚重一路渐收内倾至 60 m 尖端）
    lightStoneGeoms.push(taperedPylonGeo(a, baseY, topY, 6.2, 1.65, 3.8, 1.45, 3.4, 1.25));
    // 内侧退台阶梯肩肋（对照实拍 02_perspective.jpg 下部通透门洞上方的内挑棱角）
    lightStoneGeoms.push(taperedPylonGeo(a, baseY + 13.5, topY - 1.2, 3.6, 1.1, 1.7, 0.8, 1.75, 0.72));
    // 柱脚外侧加厚石基
    lightStoneGeoms.push(taperedPylonGeo(a, baseY, baseY + 9.0, 6.6, 5.5, 4.1, 3.4, 3.8, 3.1));
  }

  // 塔心深色竖向连接凹槽（中上段将三根塔柱隐约相连，顶部与下部留白通透）
  darkCoreGeoms.push(cylGeo(0.95, 1.45, 32.0, 6, 0, baseY + 33.5, 0));

  /* ---- 4. 合并材质网格（6 个 mesh ≤ 8） ---- */
  const meshes = [
    mergeMesh(lightStoneGeoms, new THREE.MeshStandardMaterial({ color: c.graniteLight, roughness: 0.78, metalness: 0.02, flatShading: true }), 'MonumentPylons'),
    mergeMesh(plinthGeoms, new THREE.MeshStandardMaterial({ color: c.granitePlinth, roughness: 0.88, metalness: 0, flatShading: true }), 'MonumentPlinth'),
    mergeMesh(reliefGeoms, new THREE.MeshStandardMaterial({ color: c.reliefDark, roughness: 0.85, metalness: 0.04, flatShading: true }), 'MonumentRelief'),
    mergeMesh(darkCoreGeoms, new THREE.MeshStandardMaterial({ color: c.innerShadow, roughness: 0.65, metalness: 0.12 }), 'MonumentInnerCore'),
    mergeMesh(flowerGeoms, new THREE.MeshStandardMaterial({ color: c.flowerBed, roughness: 0.92, metalness: 0 }), 'MonumentFlowerBed'),
  ];
  for (const m of meshes) if (m) group.add(m);

  // 正面烫金题字牌（Canvas 贴图）
  const inscTex = getInscriptionTexture();
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(10.8, 2.35),
    new THREE.MeshStandardMaterial({
      map: inscTex,
      color: inscTex ? 0xffffff : c.inscriptionWall,
      roughness: 0.72,
      metalness: 0.06,
    }),
  );
  plaque.name = 'MonumentInscription';
  plaque.position.set(0, wallY + 2.55, 11.78);
  group.add(plaque);

  return group;
}
