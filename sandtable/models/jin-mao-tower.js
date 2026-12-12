/**
 * 金茂大厦（Jin Mao Tower，421 m）—— 13 段密檐退台 + 八角尖塔精模
 * ===========================================================================
 * 建筑特征：
 *   · 总高 421 m（塔顶冠高 366 m + 55 m 钢制宝塔尖顶），占地 54 × 54 m，最低点 y = 0
 *   · 按实楼中国传统密檐宝塔比例生成 13 段递减退台（十字切角八边形平面）
 *   · 四面外挂赭金/不锈钢竖向装饰翼肋与密檐飞挑（全部合并为 1 个金属网格）
 *   · 顶部密檐八角形尖顶塔冠 + 多级收分不锈钢塔尖，配底层扇形/八角裙楼
 *   · 按材质 mergeGeometries 合并至 6 个 mesh（≤ 12）
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const JIN_MAO_SPEC = {
  width: 54,
  depth: 54,
  height: 421,
  crownBaseY: 366,
  podiumHeight: 24,
  built: 1999,
  colors: {
    glass: 0x6f8594,
    metalGold: 0xc9b998,
    eaveTrim: 0xded3bb,
    podiumStone: 0xa79e8e,
    crownGlow: 0xfff1d2,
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

function cylGeo(rTop, rBot, h, segs, x, y, z, rotY = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs, 1);
  if (rotY) g.rotateY(rotY);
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
/* 金茂玻璃幕墙 + 水平铝格栅 Canvas 贴图                                       */
/* -------------------------------------------------------------------------- */

let jinMaoTex = null;
function getJinMaoTexture() {
  if (typeof document === 'undefined') return null;
  if (jinMaoTex) return jinMaoTex;

  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#627988';
  ctx.fillRect(0, 0, w, h);

  // 水平铝合金遮阳格栅条（金茂典型细密横纹）
  for (let y = 0; y < h; y += 8) {
    ctx.fillStyle = 'rgba(214, 202, 178, 0.55)';
    ctx.fillRect(0, y, w, 2);
  }
  // 竖向窗框分格
  ctx.fillStyle = 'rgba(195, 186, 168, 0.35)';
  for (let x = 0; x < w; x += 16) {
    ctx.fillRect(x, 0, 2, h);
  }

  jinMaoTex = new THREE.CanvasTexture(canvas);
  jinMaoTex.wrapS = THREE.RepeatWrapping;
  jinMaoTex.wrapT = THREE.RepeatWrapping;
  jinMaoTex.repeat.set(2, 2);
  jinMaoTex.colorSpace = THREE.SRGBColorSpace;
  jinMaoTex.anisotropy = 4;
  return jinMaoTex;
}

/** 构造十字切角八边形平面的单段塔体（由中央八角体 + 十字突出翼组成） */
function addPagodaTier(glassGeoms, metalGeoms, eaveGeoms, y0, h, halfSize) {
  const ym = y0 + h / 2;
  const wMain = halfSize * 1.62;
  const wWing = halfSize * 0.88;
  const fullSpan = halfSize * 2.0;

  // 主体玻璃核心（八角形 + 十字突出中翼）
  glassGeoms.push(boxGeo(wMain, h, wMain, 0, ym, 0));
  glassGeoms.push(boxGeo(fullSpan, h, wWing, 0, ym, 0));
  glassGeoms.push(boxGeo(wWing, h, fullSpan, 0, ym, 0));

  // 四面外挂赭金/不锈钢竖向装饰翼肋（每面 3 道清晰金属肋条）
  const finOffset = halfSize + 0.22;
  const finSpread = wWing * 0.36;
  for (const dir of [-1, 1]) {
    for (const s of [-finSpread, 0, finSpread]) {
      metalGeoms.push(boxGeo(0.55, h, 0.72, s, ym, dir * finOffset));
      metalGeoms.push(boxGeo(0.72, h, 0.55, dir * finOffset, ym, s));
    }
    // 转角双金属立柱
    for (const cDir of [-1, 1]) {
      metalGeoms.push(boxGeo(0.7, h, 0.7, dir * (wMain / 2), ym, cDir * (wMain / 2)));
    }
  }

  // 每段顶部的密檐飞挑檐口线脚
  const eaveH = Math.max(0.85, Math.min(1.65, h * 0.055));
  eaveGeoms.push(boxGeo(wMain + 0.9, eaveH, wMain + 0.9, 0, y0 + h - eaveH / 2, 0));
  eaveGeoms.push(boxGeo(fullSpan + 1.0, eaveH, wWing + 0.8, 0, y0 + h - eaveH / 2, 0));
  eaveGeoms.push(boxGeo(wWing + 0.8, eaveH, fullSpan + 1.0, 0, y0 + h - eaveH / 2, 0));
}

export function createJinMaoTower() {
  const spec = JIN_MAO_SPEC;
  const c = spec.colors;
  const group = new THREE.Group();
  group.name = 'JinMaoTower';

  const glassGeoms = [];
  const metalGeoms = [];
  const eaveGeoms = [];
  const podiumGeoms = [];
  const glowGeoms = [];

  /* ---- 1. 底层裙楼与台座（y = 0 → 24 m，约束于 54 × 54 m 内） ---- */
  podiumGeoms.push(boxGeo(53.6, 2.4, 53.6, 0, 1.2, 0));
  // 八角切角裙楼体量 + 入口雨棚
  podiumGeoms.push(cylGeo(26.5, 27.6, 18.0, 8, 0, 2.4 + 9.0, 0, Math.PI / 8));
  eaveGeoms.push(cylGeo(27.2, 27.2, 1.4, 8, 0, 21.1, 0, Math.PI / 8));
  // 入口玻璃门厅
  glassGeoms.push(boxGeo(20, 12, 5.5, 0, 8.4, 24.0));
  metalGeoms.push(boxGeo(22, 0.9, 6.2, 0, 14.6, 24.4));

  /* ---- 2. 13 段密檐递减退台（y = 0 → 366 m，按实楼 8 进制黄金比例递减） ---- */
  // 13 段相对高度权重（自下而上逐段缩短，总和归一化到 366 m）
  const weights = [16, 13.5, 11.5, 10, 8.8, 7.6, 6.6, 5.6, 4.7, 3.9, 3.2, 2.5, 2.1];
  const weightSum = weights.reduce((a, b) => a + b, 0);

  let yCur = 0;
  for (let i = 0; i < weights.length; i += 1) {
    const tierH = (weights[i] / weightSum) * spec.crownBaseY;
    const t = i / (weights.length - 1); // 0 → 1
    // 半宽由底层 23.2 m 优雅退台至第 13 段 10.6 m
    const halfSize = 23.2 - 12.6 * Math.pow(t, 0.92);
    addPagodaTier(glassGeoms, metalGeoms, eaveGeoms, yCur, tierH, halfSize);
    yCur += tierH;
  }

  /* ---- 3. 顶部密檐八角形宝塔冠（366 → 384 m）+ 37 m 钢制塔尖（→ 421.0 m） ---- */
  // 4 层逐级急收的镂空感八角宝塔冠檐
  const crownSteps = [
    { y0: 366, h: 5.5, r: 10.2 },
    { y0: 371.5, h: 4.8, r: 7.8 },
    { y0: 376.3, h: 4.2, r: 5.4 },
    { y0: 380.5, h: 3.5, r: 3.4 },
  ];
  for (const s of crownSteps) {
    glowGeoms.push(cylGeo(s.r * 0.85, s.r * 0.96, s.h, 8, 0, s.y0 + s.h / 2, 0, Math.PI / 8));
    eaveGeoms.push(cylGeo(s.r * 1.12, s.r * 1.04, 0.85, 8, 0, s.y0 + s.h - 0.3, 0, Math.PI / 8));
    metalGeoms.push(cylGeo(s.r * 1.02, s.r * 1.02, 0.5, 8, 0, s.y0 + s.h * 0.45, 0, Math.PI / 8));
  }

  // 多级收分钢制宝塔尖顶（384 → 421.0 m）
  metalGeoms.push(cylGeo(1.15, 2.2, 12.0, 8, 0, 390.0, 0, Math.PI / 8));
  metalGeoms.push(cylGeo(0.55, 1.15, 13.0, 8, 0, 402.5, 0, Math.PI / 8));
  metalGeoms.push(cylGeo(0.12, 0.55, 12.0, 8, 0, 415.0, 0, Math.PI / 8));
  // 尖顶避雷球座
  eaveGeoms.push(cylGeo(1.6, 1.6, 0.7, 8, 0, 396.0, 0, Math.PI / 8));

  /* ---- 合并材质网格（5 个 mesh ≤ 12） ---- */
  const tex = getJinMaoTexture();
  const meshes = [
    mergeMesh(
      glassGeoms,
      new THREE.MeshStandardMaterial({
        map: tex,
        color: tex ? 0xffffff : c.glass,
        roughness: 0.34,
        metalness: 0.22,
      }),
      'JinMaoGlassBody',
      true,
    ),
    mergeMesh(
      metalGeoms,
      new THREE.MeshStandardMaterial({ color: c.metalGold, roughness: 0.42, metalness: 0.26, flatShading: true }),
      'JinMaoMetalFinsAndSpire',
    ),
    mergeMesh(
      eaveGeoms,
      new THREE.MeshStandardMaterial({ color: c.eaveTrim, roughness: 0.48, metalness: 0.22, flatShading: true }),
      'JinMaoEaves',
    ),
    mergeMesh(
      podiumGeoms,
      new THREE.MeshStandardMaterial({ color: c.podiumStone, roughness: 0.85, metalness: 0.04, flatShading: true }),
      'JinMaoPodium',
    ),
    mergeMesh(
      glowGeoms,
      new THREE.MeshStandardMaterial({
        color: c.crownGlow,
        emissive: 0xffe0a8,
        emissiveIntensity: 0.08,
        roughness: 0.3,
        metalness: 0.15,
      }),
      'JinMaoCrownGlow',
    ),
  ];

  for (const m of meshes) if (m) group.add(m);
  return group;
}
