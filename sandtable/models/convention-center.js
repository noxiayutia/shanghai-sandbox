/**
 * 上海国际会议中心（1999）—— 标志双玻璃球滨江会展精模
 * ===========================================================================
 * 建筑特征：
 *   · 坐落东方明珠西侧滨江前排，占地 136 × 64 m，总高 42 m，最低点 y = 0
 *   · 低矮米白花岗岩展馆长条主体 + 临江通透玻璃大堂与挑檐
 *   · 标志性东西（沿江主轴）并立两大经纬网格玻璃球体：
 *     主球 Ø 42 m（顶高 42 m）、副球 Ø 30 m（顶高 32 m），外覆经纬钢架肋条网格
 *   · 主立面朝局部 +Z（沙盘 yawDeg = -90 时正对外滩，双球清晰入画）
 *   · 按材质 mergeGeometries 合并至 6 个 mesh（≤ 10）
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const CONVENTION_CENTER_SPEC = {
  width: 136,
  depth: 64,
  height: 42,
  mainHallHeight: 20.5,
  mainSphereRadius: 20.4,
  subSphereRadius: 15,
  built: 1999,
  colors: {
    stone: 0xd9d2c3,
    stoneTrim: 0xe8e2d5,
    roof: 0x9b968a,
    sphereGlass: 0x5c8fa3,
    steelRibs: 0xcfd6db,
    hallGlass: 0x4f6d7d,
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
/* 玻璃球体经纬网 Canvas 贴图                                                  */
/* -------------------------------------------------------------------------- */

let sphereGridTex = null;
function getSphereGridTexture() {
  if (typeof document === 'undefined') return null;
  if (sphereGridTex) return sphereGridTex;

  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#96c2d4');
  grad.addColorStop(0.5, '#5b8ea3');
  grad.addColorStop(1, '#3d6678');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 经纬分格钢框纹
  ctx.strokeStyle = 'rgba(225, 236, 242, 0.55)';
  ctx.lineWidth = 2;
  for (let x = 0; x < w; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  sphereGridTex = new THREE.CanvasTexture(canvas);
  sphereGridTex.wrapS = THREE.RepeatWrapping;
  sphereGridTex.wrapT = THREE.ClampToEdgeWrapping;
  sphereGridTex.colorSpace = THREE.SRGBColorSpace;
  sphereGridTex.anisotropy = 4;
  return sphereGridTex;
}

/** 为指定球体生成经纬实体钢架肋环（全部合并至 steelGeoms） */
function addSphereSteelGrid(steelGeoms, cx, cy, cz, r, latCount, lonCount) {
  const tubeR = r > 18 ? 0.34 : 0.26;
  // 纬圈（水平钢环）
  for (let i = 1; i < latCount; i += 1) {
    const phi = (i / latCount) * Math.PI; // 0 → π
    const ringR = Math.sin(phi) * (r + 0.14);
    const y = cy + Math.cos(phi) * (r + 0.14);
    if (y < 0.8 || ringR < 1.5) continue;
    const t = new THREE.TorusGeometry(ringR, tubeR, 5, 24);
    t.rotateX(Math.PI / 2);
    t.translate(cx, y, cz);
    steelGeoms.push(t);
  }
  // 经圈（竖向钢环，避开地下部分）
  for (let j = 0; j < lonCount; j += 1) {
    const theta = (j / lonCount) * Math.PI;
    const t = new THREE.TorusGeometry(r + 0.14, tubeR, 5, 24);
    t.rotateY(theta);
    t.translate(cx, cy, cz);
    steelGeoms.push(t);
  }
}

export function createConventionCenter() {
  const spec = CONVENTION_CENTER_SPEC;
  const c = spec.colors;
  const group = new THREE.Group();
  group.name = 'ConventionCenter';

  const stoneGeoms = [];
  const trimGeoms = [];
  const roofGeoms = [];
  const hallGlassGeoms = [];
  const sphereGlassGeoms = [];
  const steelGeoms = [];

  const W = spec.width; // 136
  const D = spec.depth; // 64
  const H = spec.mainHallHeight; // 20.5

  /* ---- 1. 低矮米白花岗岩展馆长条主体（落地 y = 0） ---- */
  // 宽阔石材台基（136 × 64 m）
  stoneGeoms.push(boxGeo(W, 1.8, D, 0, 0.9, 0));

  // 主展厅体量（退置于后侧 −Z，给前排双玻璃球留出宏大外挑空间）
  stoneGeoms.push(boxGeo(W - 4, H - 1.8, 34, 0, 1.8 + (H - 1.8) / 2, -11));
  // 前排临江玻璃长廊裙房（连接双球）
  hallGlassGeoms.push(boxGeo(W - 14, 13.5, 18, 0, 1.8 + 6.75, 12));
  // 临江立面水平米白遮阳挑檐与竖向石柱
  trimGeoms.push(boxGeo(W - 2, 1.6, 36.5, 0, H + 0.5, -11));
  trimGeoms.push(boxGeo(W - 10, 1.2, 20.5, 0, 15.6, 12));
  roofGeoms.push(boxGeo(W - 6, 0.5, 32, 0, H + 1.2, -11));

  // 前立面节奏柱廊
  for (let x = -56; x <= 56; x += 14) {
    trimGeoms.push(boxGeo(1.4, 13.8, 1.6, x, 1.8 + 6.9, 21.4));
  }

  // 两端侧翼阶梯折角墙体
  for (const side of [-1, 1]) {
    stoneGeoms.push(boxGeo(14, H - 4.0, 26, side * (W / 2 - 9), 1.8 + (H - 4.0) / 2, 9));
    trimGeoms.push(boxGeo(15.2, 1.2, 27.2, side * (W / 2 - 9), H - 1.8, 9));
  }

  /* ---- 2. 标志性双玻璃球体（主球 Ø 42 m + 副球 Ø 30 m） ---- */
  // 主球：中心 (-26, 21.0, +9.5)，半径 20.4 m → 经线钢环底面 > 0，顶高 41.86 m
  const r1 = spec.mainSphereRadius;
  const s1x = -26;
  const s1y = 21.0;
  const s1z = 9.5;
  const sp1 = new THREE.SphereGeometry(r1, 24, 16);
  sp1.translate(s1x, s1y, s1z);
  sphereGlassGeoms.push(sp1);
  addSphereSteelGrid(steelGeoms, s1x, s1y, s1z, r1, 6, 6);
  // 主球托座环基
  const base1 = new THREE.CylinderGeometry(16.5, 19.5, 3.6, 20, 1);
  base1.translate(s1x, 1.8, s1z);
  trimGeoms.push(base1);

  // 副球：中心 (+34, 17.0, +11.5)，半径 15 m → 最低点 y = 2.0，最高点 32.0 m
  const r2 = spec.subSphereRadius; // 15
  const s2x = 34;
  const s2y = 17.0;
  const s2z = 11.5;
  const sp2 = new THREE.SphereGeometry(r2, 22, 14);
  sp2.translate(s2x, s2y, s2z);
  sphereGlassGeoms.push(sp2);
  addSphereSteelGrid(steelGeoms, s2x, s2y, s2z, r2, 5, 5);
  // 副球托座环基
  const base2 = new THREE.CylinderGeometry(11.8, 14.5, 4.0, 20, 1);
  base2.translate(s2x, 2.0, s2z);
  trimGeoms.push(base2);

  /* ---- 合并材质网格（6 个 mesh ≤ 10） ---- */
  const sTex = getSphereGridTexture();
  const meshes = [
    mergeMesh(stoneGeoms, new THREE.MeshStandardMaterial({ color: c.stone, roughness: 0.85, metalness: 0.02, flatShading: true }), 'ConventionStone'),
    mergeMesh(trimGeoms, new THREE.MeshStandardMaterial({ color: c.stoneTrim, roughness: 0.78, metalness: 0.04, flatShading: true }), 'ConventionTrim'),
    mergeMesh(roofGeoms, new THREE.MeshStandardMaterial({ color: c.roof, roughness: 0.9, metalness: 0 }), 'ConventionRoof'),
    mergeMesh(hallGlassGeoms, new THREE.MeshStandardMaterial({ color: c.hallGlass, roughness: 0.32, metalness: 0.2 }), 'ConventionHallGlass'),
    mergeMesh(
      sphereGlassGeoms,
      new THREE.MeshStandardMaterial({
        map: sTex,
        color: sTex ? 0xffffff : c.sphereGlass,
        roughness: 0.25,
        metalness: 0.22,
      }),
      'ConventionGlassSpheres',
      true,
    ),
    mergeMesh(steelGeoms, new THREE.MeshStandardMaterial({ color: c.steelRibs, roughness: 0.42, metalness: 0.26 }), 'ConventionSphereSteelRibs'),
  ];

  for (const m of meshes) if (m) group.add(m);
  return group;
}
