/**
 * 上海国金中心双子塔（Shanghai IFC Twin Towers，260 m / 250 m）精模
 * ===========================================================================
 * 建筑特征：
 *   · 整体占地 145 × 95 m（含底部石材商业裙楼与前侧圆形下沉广场），最低点 y = 0
 *   · 南座（+X 侧，260 m）与北座（−X 侧，250 m）双子塔：切角菱形/矩形现代玻璃幕墙塔楼，
 *     顶部为标志性的「斜切钻石状发光玻璃冠顶」，两座斜冠相向呼应
 *   · 底座由暖米色石材商业裙楼（IFC Mall）串联，正前方（+Z，面向东方明珠与外滩）
 *     设标志性下沉圆形广场与透明玻璃圆柱苹果旗舰店入口
 *   · 按材质 mergeGeometries 合并至 8 个 mesh（≤ 14）
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const IFC_SPEC = {
  width: 145,
  depth: 95,
  height: 260,
  southTowerHeight: 260,
  northTowerHeight: 250,
  podiumHeight: 24,
  built: 2010,
  colors: {
    curtain: 0x678395,
    frameSilver: 0xbac5cc,
    crownGlass: 0x5c798d,
    roofDark: 0x2f353b,
    podiumStone: 0xd2c7b3,
    podiumTrim: 0xe3dac8,
    podiumGlass: 0x567180,
    appleGlass: 0x9ac6dc,
    plazaDark: 0x8d887e,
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
/* 国金中心银蓝玻璃幕墙 Canvas 贴图                                            */
/* -------------------------------------------------------------------------- */

let ifcCurtainTex = null;
function getIfcCurtainTexture() {
  if (typeof document === 'undefined') return null;
  if (ifcCurtainTex) return ifcCurtainTex;

  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#adc6d6');
  grad.addColorStop(0.5, '#7f9dad');
  grad.addColorStop(1, '#638090');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 水平楼层幕墙线与避难层浅色带
  for (let y = 0; y < h; y += 8) {
    ctx.fillStyle = y % 64 === 0 ? 'rgba(232, 240, 246, 0.6)' : 'rgba(38, 56, 68, 0.3)';
    ctx.fillRect(0, y, w, y % 64 === 0 ? 3 : 1.5);
  }
  // 细密竖向铝合金分格
  ctx.fillStyle = 'rgba(220, 232, 240, 0.28)';
  for (let x = 0; x < w; x += 10) {
    ctx.fillRect(x, 0, 1.5, h);
  }

  ifcCurtainTex = new THREE.CanvasTexture(canvas);
  ifcCurtainTex.wrapS = THREE.RepeatWrapping;
  ifcCurtainTex.wrapT = THREE.RepeatWrapping;
  ifcCurtainTex.repeat.set(2, 3);
  ifcCurtainTex.colorSpace = THREE.SRGBColorSpace;
  ifcCurtainTex.anisotropy = 4;
  return ifcCurtainTex;
}

/* -------------------------------------------------------------------------- */
/* 切角菱形塔身 + 斜切钻石状发光玻璃冠顶                                        */
/* -------------------------------------------------------------------------- */

/**
 * 构造八角切角矩形截面（可指定顶面沿 X 向斜切，形成标志性钻石斜冠）
 * @param {number} cx        塔心 X
 * @param {number} cz        塔心 Z
 * @param {number} w         X 向宽
 * @param {number} d         Z 向深
 * @param {number} chamfer   四角切角量
 * @param {number} y0        底标高
 * @param {number} yTopLow   斜切低端顶标高
 * @param {number} yTopHigh  斜切高端顶标高
 * @param {number} slopeDir  +1 表示 +X 侧高，-1 表示 -X 侧高
 */
function chamferedSlopedPrism(cx, cz, w, d, chamfer, y0, yTopLow, yTopHigh, slopeDir, { capTop = true } = {}) {
  const hw = w / 2;
  const hd = d / 2;
  const ch = Math.min(chamfer, hw * 0.45, hd * 0.45);

  const ring2D = [
    [hw - ch, hd],
    [-hw + ch, hd],
    [-hw, hd - ch],
    [-hw, -hd + ch],
    [-hw + ch, -hd],
    [hw - ch, -hd],
    [hw, -hd + ch],
    [hw, hd - ch],
  ];

  const topYAt = (lx) => {
    const k = (lx * slopeDir + hw) / w; // 0 .. 1
    return yTopLow + (yTopHigh - yTopLow) * k;
  };

  const bot = ring2D.map(([x, z]) => [cx + x, y0, cz + z]);
  const top = ring2D.map(([x, z]) => [cx + x, topYAt(x), cz + z]);
  const n = ring2D.length;

  const pos = [];
  const uvs = [];
  const pushTri = (a, b, c, uva, uvb, uvc) => {
    pos.push(...a, ...b, ...c);
    uvs.push(...uva, ...uvb, ...uvc);
  };

  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const u0 = (i / n) * 2;
    const u1 = ((i + 1) / n) * 2;
    const v0 = y0 / 120;
    const v1i = top[i][1] / 120;
    const v1j = top[j][1] / 120;
    pushTri(bot[i], top[i], bot[j], [u0, v0], [u0, v1i], [u1, v0]);
    pushTri(bot[j], top[i], top[j], [u1, v0], [u0, v1i], [u1, v1j]);
  }

  // 底封口（与可选顶封口）
  const cBot = [cx, y0, cz];
  const cTop = [cx, (yTopLow + yTopHigh) / 2, cz];
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    pushTri(cBot, bot[i], bot[j], [0.5, 0.5], [0, 0], [1, 0]);
    if (capTop) {
      pushTri(cTop, top[j], top[i], [0.5, 0.5], [0, 0], [1, 0]);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/** 独立拆出斜切钻石冠顶盖面，赋予深炭灰高粗糙度屋顶材质，避免夜景顶面泛白发光 */
function chamferedSlopedRoofCap(cx, cz, w, d, chamfer, yTopLow, yTopHigh, slopeDir) {
  const hw = w / 2;
  const hd = d / 2;
  const ch = Math.min(chamfer, hw * 0.45, hd * 0.45);
  const ring2D = [
    [hw - ch, hd],
    [-hw + ch, hd],
    [-hw, hd - ch],
    [-hw, -hd + ch],
    [-hw + ch, -hd],
    [hw - ch, -hd],
    [hw, -hd + ch],
    [hw, hd - ch],
  ];
  const topYAt = (lx) => {
    const k = (lx * slopeDir + hw) / w;
    return yTopLow + (yTopHigh - yTopLow) * k;
  };
  const top = ring2D.map(([x, z]) => [cx + x, topYAt(x) + 0.08, cz + z]);
  const cTop = [cx, (yTopLow + yTopHigh) / 2 + 0.08, cz];
  const pos = [];
  const n = ring2D.length;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    pos.push(...cTop, ...top[j], ...top[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function addIfcTower(curtainGeoms, frameGeoms, glowGeoms, roofGeoms, cx, cz, totalH, slopeDir) {
  const crownBase = totalH - 28; // 顶部 28 m 为钻石斜冠
  const w = 44;
  const d = 38;
  const chamfer = 7.5;

  // 主塔身（y = 0 → crownBase，顶面由冠部与独立屋顶封盖）
  curtainGeoms.push(chamferedSlopedPrism(cx, cz, w, d, chamfer, 0, crownBase, crownBase, slopeDir, { capTop: false }));
  roofGeoms.push(chamferedSlopedRoofCap(cx, cz, w, d, chamfer, crownBase, crownBase, slopeDir));

  // 标志性斜切钻石状冠顶立面（侧面玻璃 + 顶部独立深炭灰屋盖）
  glowGeoms.push(
    chamferedSlopedPrism(cx, cz, w - 1.2, d - 1.2, chamfer, crownBase, totalH - 18, totalH, slopeDir, { capTop: false }),
  );
  roofGeoms.push(chamferedSlopedRoofCap(cx, cz, w - 1.2, d - 1.2, chamfer, totalH - 18, totalH, slopeDir));

  // 钻石冠顶外框金属折脊（沿四角与顶部斜檐勾边）
  const hw = w / 2;
  const hd = d / 2;
  for (const sx of [-1, 1]) {
    const colH = sx * slopeDir > 0 ? totalH : totalH - 18;
    for (const sz of [-1, 1]) {
      frameGeoms.push(boxGeo(1.15, colH, 1.15, cx + sx * (hw - 2.2), colH / 2, cz + sz * (hd - 2.2)));
    }
  }
  // 塔身避难层横向银色金属腰线
  for (const ry of [72, 138, 198, crownBase]) {
    if (ry < crownBase + 1) {
      frameGeoms.push(boxGeo(w + 0.6, 2.0, d - chamfer * 1.4, cx, ry, cz));
      frameGeoms.push(boxGeo(w - chamfer * 1.4, 2.0, d + 0.6, cx, ry, cz));
    }
  }
}

export function createIfcTowers() {
  const spec = IFC_SPEC;
  const c = spec.colors;
  const group = new THREE.Group();
  group.name = 'IfcTwinTowers';

  const curtainGeoms = [];
  const frameGeoms = [];
  const glowGeoms = [];
  const roofGeoms = [];
  const podiumStoneGeoms = [];
  const podiumTrimGeoms = [];
  const podiumGlassGeoms = [];
  const appleGlassGeoms = [];
  const plazaDarkGeoms = [];

  /* ---- 1. 双子塔主体（南座 +X 高 260 m、北座 -X 高 250 m，斜冠相向扬起） ---- */
  addIfcTower(curtainGeoms, frameGeoms, glowGeoms, roofGeoms, 42, -16, spec.southTowerHeight, -1);
  addIfcTower(curtainGeoms, frameGeoms, glowGeoms, roofGeoms, -42, -16, spec.northTowerHeight, 1);

  /* ---- 2. 石材商业裙楼（IFC Mall，y = 0 → 24 m，约束于 145 × 95 m 内） ---- */
  // 整体基座台地
  plazaDarkGeoms.push(boxGeo(spec.width - 1, 1.2, spec.depth - 1, 0, 0.6, 0));

  // 后段连通两座塔楼的主裙楼（140 × 54 × 24 m）
  podiumStoneGeoms.push(boxGeo(140, spec.podiumHeight, 54, 0, spec.podiumHeight / 2, -16));
  podiumTrimGeoms.push(boxGeo(142, 1.4, 56, 0, spec.podiumHeight + 0.3, -16));
  // 裙楼屋顶深炭灰面层
  roofGeoms.push(boxGeo(138, 0.35, 52, 0, spec.podiumHeight + 1.02, -16));
  podiumTrimGeoms.push(boxGeo(141, 1.0, 55, 0, 12.2, -16));

  // 裙楼正面橱窗玻璃带
  podiumGlassGeoms.push(boxGeo(134, 9.2, 1.2, 0, 6.2, 11.1));
  podiumGlassGeoms.push(boxGeo(134, 8.2, 1.2, 0, 17.5, 11.1));

  // 左右前探弧翼（合抱前方圆形下沉广场）
  for (const side of [-1, 1]) {
    podiumStoneGeoms.push(boxGeo(38, 18.5, 28, side * 50, 9.25, 24));
    podiumTrimGeoms.push(boxGeo(39.4, 1.2, 29.4, side * 50, 18.8, 24));
    podiumGlassGeoms.push(boxGeo(34, 12.5, 1.2, side * 50, 7.6, 38.1));
  }

  /* ---- 3. 标志性圆形下沉广场与苹果店透明玻璃圆柱入口（+Z 侧前庭） ---- */
  const px = 0;
  const pz = 24.5;
  // 环形广场石材围栏台阶（阶梯圆台）
  podiumTrimGeoms.push(cylGeo(21.5, 22.5, 1.4, 28, px, 1.4, pz));
  plazaDarkGeoms.push(cylGeo(19.2, 19.2, 1.55, 28, px, 1.5, pz));

  // 苹果店标志性全透明玻璃圆柱入口（Ø 17 m × 高 11.5 m）
  appleGlassGeoms.push(cylGeo(8.5, 8.5, 11.5, 24, px, 1.8 + 5.75, pz));
  // 圆柱顶银白无边圆盘屋盖 + 内部玻璃螺旋梯意象核心柱
  frameGeoms.push(cylGeo(8.8, 8.8, 0.75, 24, px, 13.6, pz));
  frameGeoms.push(cylGeo(2.4, 2.4, 11.2, 12, px, 1.8 + 5.6, pz));

  /* ---- 合并材质网格（8 个 mesh ≤ 14） ---- */
  const tex = getIfcCurtainTexture();
  const meshes = [
    mergeMesh(
      curtainGeoms,
      new THREE.MeshStandardMaterial({
        map: tex,
        color: tex ? 0xffffff : c.curtain,
        roughness: 0.3,
        metalness: 0.24,
      }),
      'IfcTowerCurtains',
      true,
    ),
    mergeMesh(frameGeoms, new THREE.MeshStandardMaterial({ color: c.frameSilver, roughness: 0.38, metalness: 0.26 }), 'IfcSilverFrame'),
    mergeMesh(
      glowGeoms,
      new THREE.MeshStandardMaterial({
        map: tex,
        color: c.crownGlass,
        roughness: 0.24,
        metalness: 0.58,
      }),
      'IfcDiamondCrowns',
      true,
    ),
    mergeMesh(
      roofGeoms,
      new THREE.MeshStandardMaterial({
        color: c.roofDark,
        roughness: 0.9,
        metalness: 0.04,
      }),
      'IfcTowerRoofs',
    ),
    mergeMesh(podiumStoneGeoms, new THREE.MeshStandardMaterial({ color: c.podiumStone, roughness: 0.84, metalness: 0.02, flatShading: true }), 'IfcPodiumStone'),
    mergeMesh(podiumTrimGeoms, new THREE.MeshStandardMaterial({ color: c.podiumTrim, roughness: 0.78, metalness: 0.04, flatShading: true }), 'IfcPodiumTrim'),
    mergeMesh(podiumGlassGeoms, new THREE.MeshStandardMaterial({ color: c.podiumGlass, roughness: 0.32, metalness: 0.2 }), 'IfcPodiumGlass'),
    mergeMesh(
      appleGlassGeoms,
      new THREE.MeshStandardMaterial({
        color: c.appleGlass,
        roughness: 0.18,
        metalness: 0.18,
        transparent: true,
        opacity: 0.72,
      }),
      'IfcAppleGlassCylinder',
    ),
    mergeMesh(plazaDarkGeoms, new THREE.MeshStandardMaterial({ color: c.plazaDark, roughness: 0.9, metalness: 0 }), 'IfcPlazaBase'),
  ];

  for (const m of meshes) if (m) group.add(m);
  return group;
}
