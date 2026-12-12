/**
 * 东方明珠广播电视塔（Oriental Pearl Tower，468 m）—— 对照多视图精修 3D 模型与程序化 PBR 材质套件
 * ===========================================================================
 * 依据多视图参考图：
 *   · 06_东方明珠_正立面与标高示意图.jpg（78m 环幕 / 90-98m 下球游乐层 / 259m 透明悬空观光廊 /
 *     263m 观光廊 / 267m 旋转餐厅 / 351m 太空舱 / 468m 天线总高 / 底层上海历史博物馆）
 *   · 07_东方明珠_浦东东侧高空俯视与底座.jpg（三巨柱分离成束、三斜撑各带 1 颗小球与三角连梁、
 *     下/上球体银白金属顶底壳 + 玫红菱格网架带 + 内凹深色玻璃观光环、圆形裙楼与入口雨棚、红白相间航空涂装天线）
 *
 * 空间边界（严格锁死，与 bund-layout.js / bund-joints.js 完全一致）：
 *   · 总高：468.0 m（最低点 y = 0.0 m，最高点 y = 468.0 m）
 *   · 占地：80 × 80 m（全部构件严格约束于径向 R ≤ 40.0 m，即 x, z ∈ [-40.0, +40.0]）
 *   · 朝向：局部 +Z 为主入口正面（经 yawDeg = -90 旋转后朝世界 -X 面向黄浦江）
 *
 * 几何与合批（总计 12 个 Draw Call，远低于 15~25 上限）：
 *   1. PearlPlazaStone          —— 三级圆形花岗岩广场台阶、台基、裙楼石材基座、入口踏步与斜撑锚固墩
 *   2. PearlConcreteStructure   —— 三根带竖肋巨型立柱、三根斜撑、三角联系横梁、核心筒、楼层圈梁与带肋颈部
 *   3. PearlColumnCollars       —— InstancedMesh 三立柱分段水平结构环箍（24 实例）
 *   4. PearlSphereShellSilver   —— 下球/上球/太空舱/5中段小球/3斜撑小球的银白阳极氧化金属顶底壳体
 *   5. PearlSphereZoneMagenta   —— 下球/上球/太空舱/5小球的玫红金属三角网架区带（夜景 LED 点阵发光）
 *   6. PearlSphereGlass         —— 78m/90-98m/259m/263m/267m/351m 内凹高反光玻璃观光带与悬空观光廊
 *   7. PearlSphereMullions      —— 球体观光带内凹窗框竖梃、259m 悬空廊钢撑与赤道结构环箍
 *   8. PearlPodiumGlass         —— 上海历史博物馆圆形裙楼内凹弧形幕墙、主入口玻璃大堂与采光带
 *   9. PearlPodiumMullions      —— InstancedMesh 圆形裙楼 36 根径向金属窗梃与屋面放射肋
 *  10. PearlCanopyMetal         —— 扇形肋条入口雨棚、檐口、雨棚钢柱、裙楼屋面环檐与天线检修平台
 *  11. PearlAntennaMast         —— 359.5 → 468.0 m 四段收分天线（上部红白航空警示涂装 + 夜景航标灯点）
 *  12. PearlNightRings          —— 球体赤道与天线标志性轮廓细光环（白昼隐藏、日落微启、夜景璀璨勾边）
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const DEG = Math.PI / 180;

/** 三根立柱 / 三根斜撑的方位角（度）。90° 指向 +Z，即正面。 */
const COLUMN_AZIMUTHS = [90, 210, 330];

/**
 * 全部核心标高与尺寸集中导出（保持与 bund-joints.js 等上游引用的完全兼容），单位：米。
 */
export const TOWER_SPEC = {
  totalHeight: 468,

  plaza: {
    steps: [
      { radius: 40.0, height: 0.6 },
      { radius: 38.8, height: 0.6 },
      { radius: 37.6, height: 0.8 },
    ],
  },

  terrace: { radius: 28.5, height: 2.2 },
  podium: { radius: 23.0, height: 11.4, segments: 36 },

  /** 三根主立柱：分离成束以清晰露出中段五颗小球与竖井纵深 */
  columns: {
    count: 3,
    circumRadius: 8.4,
    radius: 3.65,
    baseY: 2.0,
    topY: 263.0,
    segments: 16,
  },

  /** 三根斜撑：自下球体下部斜向锚固至广场外圈（外缘 ≤ 36.8 m，严格不超 40 m） */
  struts: {
    radiusTop: 2.95,
    radiusFoot: 3.45,
    radius: 3.2,
    topRadius: 10.6,
    topY: 67.5,
    footRadius: 31.6,
    footY: 3.4,
    sphereT: 0.46,
    sphereRadius: 5.7,
    segments: 14,
  },

  /** 下球体（直径 50 m，球心 90 m：含 78m 环幕带 + 90/98m 游乐与观光带） */
  lowerSphere: { y: 90, radius: 25, bandHeight: 6.2, bandY: 0 },

  /** 上球体（直径 45 m，球心 263 m：含 259m 悬空透明观光层 + 263m 观光廊 + 267m 旋转餐厅） */
  upperSphere: { y: 263, radius: 22.5, bandHeight: 5.4 },

  /** 中段五颗小球（位于下球顶 115 m 与上球底 240.5 m 之间等距排布） */
  smallSpheres: { radius: 8.3, ys: [128, 153, 178, 203, 228] },

  /** 太空舱（实测标高 351 m）与带肋过渡颈部 */
  capsule: { y: 351, radius: 8.6 },
  neck: { fromY: 285.5, toY: 342.4 },

  /** 天线四段收分（359.5 → 468.0 m，精确锁定总高 468.0 m） */
  antenna: {
    baseY: 359.5,
    tipY: 468.0,
    segments: [
      { y0: 359.5, y1: 392.0, r0: 4.35, r1: 3.35 },
      { y0: 392.0, y1: 420.0, r0: 3.35, r1: 2.25 },
      { y0: 420.0, y1: 448.0, r0: 2.25, r1: 1.2 },
      { y0: 448.0, y1: 468.0, r0: 1.2, r1: 0.22 },
    ],
  },
};

const PLAZA_TOP = TOWER_SPEC.plaza.steps.reduce((sum, step) => sum + step.height, 0);

/* -------------------------------------------------------------------------- */
/* 工具函数：确定性随机 & 几何体归一化合批                                      */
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

function pointAt(azimuthDeg, radius, y) {
  const a = azimuthDeg * DEG;
  return new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius);
}

function normalizeGeo(raw, keepUv = true) {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr === 'position' || attr === 'normal') continue;
    if (attr === 'uv' && keepUv) continue;
    g.deleteAttribute(attr);
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (keepUv && !g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  g.clearGroups();
  return g;
}

function mergeMesh(geoms, material, name, keepUv = true) {
  if (!geoms.length) return null;
  const prepared = geoms.map((g) => normalizeGeo(g, keepUv));
  for (const g of geoms) g.dispose();
  const merged = prepared.length === 1 ? prepared[0] : mergeGeometries(prepared, false);
  if (prepared.length > 1) {
    for (const g of prepared) g.dispose();
  }
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  return mesh;
}

/** 创建倾斜圆柱并直接返回已烘焙变换的 BufferGeometry */
function makeCylinderBetweenGeo(start, end, rTop, rBottom, segments = 14) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const length = dir.length();
  const geo = new THREE.CylinderGeometry(rTop, rBottom, length, segments, 1);
  const mid = start.clone().addScaledVector(dir, 0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize(),
  );
  const mat4 = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(mat4);
  return geo;
}

/** 创建水平圆环几何体（用于赤道箍、平台边檐、夜景细光环） */
function makeRingGeo(radius, tube, y, radialSegs = 8, tubularSegs = 40) {
  const geo = new THREE.TorusGeometry(radius, tube, radialSegs, tubularSegs);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, y, 0);
  return geo;
}

/**
 * 创建球面纬度带（严格按 phi0 -> phi1 切片，零重叠面、彻底杜绝 Z-fighting）。
 * 同时支持为内凹玻璃带的上下沿自动补封闭水平托檐（annulus），做出真实窗洞深度感。
 */
function makeSphereZoneGeo(centerY, radius, phi0, phi1, widthSegs = 48, heightSegs = 8) {
  const geo = new THREE.SphereGeometry(
    radius,
    widthSegs,
    heightSegs,
    0,
    Math.PI * 2,
    phi0,
    phi1 - phi0,
  );
  geo.translate(0, centerY, 0);
  return geo;
}

/** 创建水平圆环板（用于连接内凹玻璃窗带与外层球壳的上下窗台/挑檐） */
function makeAnnulusGeo(innerR, outerR, y, thickness, segments = 48) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, Math.max(0.1, innerR), 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: segments,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y - thickness / 2, 0);
  return geo;
}

/* -------------------------------------------------------------------------- */
/* 程序化 PBR 材质套件（零外部图片依赖：map / roughnessMap / bumpMap / emissiveMap） */
/* -------------------------------------------------------------------------- */

let cachedPbrSuite = null;

function createTextureFromCanvas(
  canvas,
  { repeatX = 1, repeatY = 1, isSRGB = true, wrapT = null } = {},
) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = wrapT || (repeatY === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping);
  tex.repeat.set(repeatX, repeatY);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** 1. 广场与基座花岗岩：暖灰颗粒 + 放射/块石分缝 */
function buildPlazaStoneTextures() {
  const w = 512;
  const h = 512;
  const rng = mulberry32(199401);

  const mapC = makeCanvas(w, h);
  const roughC = makeCanvas(w, h);
  const bumpC = makeCanvas(w, h);
  const mCtx = mapC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const bCtx = bumpC.getContext('2d');

  mCtx.fillStyle = '#c5bdb0';
  mCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // 块石色差
  const cols = 8;
  const rows = 8;
  const cw = w / cols;
  const ch = h / rows;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const d = (rng() - 0.5) * 14;
      const baseR = Math.round(197 + d);
      const baseG = Math.round(189 + d);
      const baseB = Math.round(176 + d * 0.9);
      mCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      mCtx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);

      const rv = Math.round(212 + (rng() - 0.5) * 24);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
    }
  }

  // 石材细颗粒
  for (let i = 0; i < 6500; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const v = rng() > 0.5 ? 255 : 55;
    const alpha = 0.04 + rng() * 0.07;
    mCtx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    mCtx.fillRect(x, y, 2, 2);

    const bv = Math.round(118 + rng() * 24);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // 分缝暗线
  mCtx.strokeStyle = 'rgba(72,66,58,0.45)';
  mCtx.lineWidth = 2;
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 2;
  for (let c = 0; c <= cols; c += 1) {
    mCtx.beginPath();
    mCtx.moveTo(c * cw, 0);
    mCtx.lineTo(c * cw, h);
    mCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(c * cw, 0);
    bCtx.lineTo(c * cw, h);
    bCtx.stroke();
  }
  for (let r = 0; r <= rows; r += 1) {
    mCtx.beginPath();
    mCtx.moveTo(0, r * ch);
    mCtx.lineTo(w, r * ch);
    mCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, r * ch);
    bCtx.lineTo(w, r * ch);
    bCtx.stroke();
  }

  return {
    map: createTextureFromCanvas(mapC, { repeatX: 4, repeatY: 4, isSRGB: true }),
    roughnessMap: createTextureFromCanvas(roughC, { repeatX: 4, repeatY: 4, isSRGB: false }),
    bumpMap: createTextureFromCanvas(bumpC, { repeatX: 4, repeatY: 4, isSRGB: false }),
  };
}

/** 2. 预制清水混凝土立柱与斜撑：浅米灰浇筑分段纹 + 竖向拉槽 + 夜景底部向上渐变洗墙泛光 */
function buildConcreteTextures() {
  const w = 512;
  const h = 512;
  const rng = mulberry32(199402);

  const mapC = makeCanvas(w, h);
  const roughC = makeCanvas(w, h);
  const bumpC = makeCanvas(w, h);
  const emiC = makeCanvas(w, h);
  const mCtx = mapC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const bCtx = bumpC.getContext('2d');
  const eCtx = emiC.getContext('2d');

  // 清水米灰混凝土底色（贴合 07 航拍实拍的浅暖米灰）
  mCtx.fillStyle = '#d3cabd';
  mCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // 水平浇筑分节接缝
  const bands = 16;
  const bh = h / bands;
  for (let i = 0; i < bands; i += 1) {
    const shade = Math.round((rng() - 0.5) * 10);
    mCtx.fillStyle = `rgb(${211 + shade},${202 + shade},${189 + shade})`;
    mCtx.fillRect(0, i * bh + 1, w, bh - 2);
    mCtx.fillStyle = 'rgba(92,84,74,0.34)';
    mCtx.fillRect(0, i * bh, w, 2);
    bCtx.fillStyle = '#424242';
    bCtx.fillRect(0, i * bh, w, 2);
  }

  // 竖向模板拼接与细腻竖肋阴影
  const cols = 12;
  const cw = w / cols;
  for (let c = 0; c < cols; c += 1) {
    mCtx.fillStyle = 'rgba(85,78,68,0.22)';
    mCtx.fillRect(c * cw, 0, 2, h);
    bCtx.fillStyle = '#565656';
    bCtx.fillRect(c * cw, 0, 2, h);
    bCtx.fillStyle = '#a6a6a6';
    bCtx.fillRect(c * cw + 2, 0, 2, h);
  }

  // 细微矿物颗粒
  for (let i = 0; i < 4800; i += 1) {
    const x = rng() * w;
    const y = rng() * h;
    const v = rng() > 0.5 ? 245 : 70;
    mCtx.fillStyle = `rgba(${v},${v},${v},0.045)`;
    mCtx.fillRect(x, y, 2, 2);
  }

  // 夜景自下而上渐变洗墙泛光（仅底部 26% 柔和暖玫洗墙，上部 74% 严格纯黑零自发光）
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  const grad = eCtx.createLinearGradient(0, h, 0, h * 0.68);
  grad.addColorStop(0.0, '#c87294');
  grad.addColorStop(0.35, '#7a3d5a');
  grad.addColorStop(0.75, '#24111c');
  grad.addColorStop(1.0, '#000000');
  eCtx.fillStyle = grad;
  eCtx.fillRect(0, h * 0.68, w, h * 0.32);

  return {
    map: createTextureFromCanvas(mapC, { repeatX: 2, repeatY: 1, isSRGB: true }),
    roughnessMap: createTextureFromCanvas(roughC, { repeatX: 2, repeatY: 1, isSRGB: false }),
    bumpMap: createTextureFromCanvas(bumpC, { repeatX: 2, repeatY: 1, isSRGB: false }),
    emissiveMap: createTextureFromCanvas(emiC, { repeatX: 2, repeatY: 1, isSRGB: true }),
  };
}

/** 3. 球体银白阳极氧化铝板壳体：经纬分板 + 三角网架暗缝 */
function buildSilverShellTextures() {
  const w = 512;
  const h = 256;
  const rng = mulberry32(199403);

  const mapC = makeCanvas(w, h);
  const roughC = makeCanvas(w, h);
  const bumpC = makeCanvas(w, h);
  const mCtx = mapC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const bCtx = bumpC.getContext('2d');

  mCtx.fillStyle = '#e5e2dc';
  mCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#707070';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#828282';
  bCtx.fillRect(0, 0, w, h);

  const cols = 32;
  const rows = 12;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const d = (rng() - 0.5) * 14;
      const v = Math.round(228 + d);
      mCtx.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
      mCtx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);

      const rv = Math.round(98 + (rng() - 0.5) * 26);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
    }
  }

  // 金属板拼缝与微弱菱形网架暗线
  mCtx.strokeStyle = 'rgba(90,94,102,0.36)';
  mCtx.lineWidth = 1.2;
  bCtx.strokeStyle = '#404040';
  bCtx.lineWidth = 1.5;
  for (let r = 0; r <= rows; r += 1) {
    mCtx.beginPath();
    mCtx.moveTo(0, r * ch);
    mCtx.lineTo(w, r * ch);
    mCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, r * ch);
    bCtx.lineTo(w, r * ch);
    bCtx.stroke();
  }
  for (let c = 0; c <= cols; c += 1) {
    mCtx.beginPath();
    mCtx.moveTo(c * cw, 0);
    mCtx.lineTo(c * cw, h);
    mCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(c * cw, 0);
    bCtx.lineTo(c * cw, h);
    bCtx.stroke();
  }

  return {
    map: createTextureFromCanvas(mapC, { repeatX: 2, repeatY: 1, isSRGB: true }),
    roughnessMap: createTextureFromCanvas(roughC, { repeatX: 2, repeatY: 1, isSRGB: false }),
    bumpMap: createTextureFromCanvas(bumpC, { repeatX: 2, repeatY: 1, isSRGB: false }),
  };
}

/**
 * 4. 球体标志性玫红金属三角网架区带：
 *    · 白昼：深玫红/绯紫金属菱格空间网架 + 银灰节点（高度还原 07 航拍质感）
 *    · 夜景：离散珍珠 LED 节点矩阵 + 菱格微光（绝非整球均匀平涂！）
 */
function buildMagentaSpaceFrameTextures() {
  const w = 1024;
  const h = 512;
  const rng = mulberry32(199404);

  const mapC = makeCanvas(w, h);
  const roughC = makeCanvas(w, h);
  const bumpC = makeCanvas(w, h);
  const emiC = makeCanvas(w, h);
  const mCtx = mapC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const bCtx = bumpC.getContext('2d');
  const eCtx = emiC.getContext('2d');

  // 玫红金属板底色
  mCtx.fillStyle = '#a73a62';
  mCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#686868';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#7e7e7e';
  bCtx.fillRect(0, 0, w, h);
  // 夜景默认纯黑底，只点亮离散 LED 珍珠节点与纤细网架高光
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  const cols = 32;
  const rows = 12;
  const cw = w / cols;
  const ch = h / rows;

  // 三角/菱形金属面片明暗变化
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x0 = c * cw;
      const y0 = r * ch;
      const delta = (rng() - 0.5) * 26;
      const rr = Math.min(255, Math.max(0, Math.round(166 + delta)));
      const gg = Math.min(255, Math.max(0, Math.round(58 + delta * 0.45)));
      const bb = Math.min(255, Math.max(0, Math.round(98 + delta * 0.65)));
      mCtx.fillStyle = `rgb(${rr},${gg},${bb})`;
      mCtx.fillRect(x0, y0, cw, ch);

      const rv = Math.round(84 + rng() * 38);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x0, y0, cw, ch);
    }
  }

  // 三角空间网架银灰斜杆（同时压入 bump 与 roughness 区分金属杆与板面）
  mCtx.strokeStyle = 'rgba(222,208,215,0.52)';
  mCtx.lineWidth = 2.0;
  bCtx.strokeStyle = '#d0d0d0';
  bCtx.lineWidth = 2.4;
  rCtx.strokeStyle = '#424242';
  rCtx.lineWidth = 2.0;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x0 = c * cw;
      const y0 = r * ch;
      const xm = x0 + cw * 0.5;
      const y1 = y0 + ch;

      // 菱形/三角形网架杆件
      const drawTri = (ctx) => {
        ctx.beginPath();
        ctx.moveTo(x0, y1);
        ctx.lineTo(xm, y0);
        ctx.lineTo(x0 + cw, y1);
        ctx.closePath();
        ctx.stroke();
      };
      drawTri(mCtx);
      drawTri(bCtx);
      drawTri(rCtx);

      // 夜景：在网架交叉节点处点亮离散珍珠 LED 灯珠（带随机色彩与明暗呼吸感）
      const nodeRoll = rng();
      if (nodeRoll > 0.14) {
        const colors = ['#ff4fa8', '#ff6bc0', '#d855ff', '#ff9ec8', '#ffd29a'];
        const col = colors[Math.floor(rng() * colors.length)];
        const radius = nodeRoll > 0.72 ? 4.4 : 3.0;
        const grad = eCtx.createRadialGradient(xm, y0 + 2, 0.4, xm, y0 + 2, radius * 2.2);
        grad.addColorStop(0.0, '#ffffff');
        grad.addColorStop(0.32, col);
        grad.addColorStop(1.0, 'rgba(0,0,0,0)');
        eCtx.fillStyle = grad;
        eCtx.beginPath();
        eCtx.arc(xm, y0 + 2, radius * 2.2, 0, Math.PI * 2);
        eCtx.fill();
      }
      // 极克制的细弱菱格暗光丝，突出球体立体网架而不糊成一片
      if (rng() > 0.58) {
        eCtx.strokeStyle = 'rgba(180,32,110,0.22)';
        eCtx.lineWidth = 1.1;
        drawTri(eCtx);
      }
    }
  }

  return {
    map: createTextureFromCanvas(mapC, { repeatX: 2, repeatY: 1, isSRGB: true }),
    roughnessMap: createTextureFromCanvas(roughC, { repeatX: 2, repeatY: 1, isSRGB: false }),
    bumpMap: createTextureFromCanvas(bumpC, { repeatX: 2, repeatY: 1, isSRGB: false }),
    emissiveMap: createTextureFromCanvas(emiC, { repeatX: 2, repeatY: 1, isSRGB: true }),
  };
}

/**
 * 5. 球体观光玻璃与旋转餐厅幕墙：
 *    · 白昼：深青蓝低粗糙度高反光玻璃 + 金属竖梃分格（清晰反射 scene.environment 天空）
 *    · 夜景：随机观光层/餐厅暖金与冷白窗格灯火（不均匀平涂）
 */
function buildSphereGlassTextures() {
  const w = 1024;
  const h = 256;
  const rng = mulberry32(199405);

  const mapC = makeCanvas(w, h);
  const roughC = makeCanvas(w, h);
  const bumpC = makeCanvas(w, h);
  const emiC = makeCanvas(w, h);
  const mCtx = mapC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const bCtx = bumpC.getContext('2d');
  const eCtx = emiC.getContext('2d');

  // 深蓝灰通透玻璃底
  mCtx.fillStyle = '#25394c';
  mCtx.fillRect(0, 0, w, h);
  // 玻璃低粗糙度（~0.14），金属窗框高粗糙度（~0.55）
  rCtx.fillStyle = '#242424';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  const cols = 48;
  const rows = 3;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = c * cw;
      const y = r * ch;

      // 玻璃室内景深微妙色差
      const tint = Math.round((rng() - 0.5) * 18);
      mCtx.fillStyle = `rgb(${36 + tint},${58 + tint},${78 + tint})`;
      mCtx.fillRect(x + 2, y + 3, cw - 4, ch - 6);

      // 夜景：约 62% 观光/餐厅窗格随机点亮暖金/琥珀/柔白室内灯光
      const litRoll = rng();
      if (litRoll > 0.36) {
        const warm = rng() > 0.25;
        const bright = 0.45 + rng() * 0.55;
        const cr = Math.round((warm ? 255 : 210) * bright);
        const cg = Math.round((warm ? 212 : 232) * bright);
        const cb = Math.round((warm ? 148 : 255) * bright);
        eCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
        eCtx.fillRect(x + 3, y + 5, cw - 6, ch - 10);
      }

      // 窗框金属竖梃与横档（暗银灰、粗糙度更高、凹凸凸起）
      mCtx.fillStyle = '#68737f';
      mCtx.fillRect(x, y, 3, ch);
      mCtx.fillRect(x, y, cw, 4);
      rCtx.fillStyle = '#929292';
      rCtx.fillRect(x, y, 3, ch);
      rCtx.fillRect(x, y, cw, 4);
      bCtx.fillStyle = '#d4d4d4';
      bCtx.fillRect(x, y, 3, ch);
      bCtx.fillRect(x, y, cw, 4);
    }
  }

  return {
    map: createTextureFromCanvas(mapC, { repeatX: 2, repeatY: 1, isSRGB: true }),
    roughnessMap: createTextureFromCanvas(roughC, { repeatX: 2, repeatY: 1, isSRGB: false }),
    bumpMap: createTextureFromCanvas(bumpC, { repeatX: 2, repeatY: 1, isSRGB: false }),
    emissiveMap: createTextureFromCanvas(emiC, { repeatX: 2, repeatY: 1, isSRGB: true }),
  };
}

/** 6. 裙楼上海历史博物馆弧形玻璃幕墙：竖向分格 + 夜景自下而上暖金大堂光 */
function buildPodiumGlassTextures() {
  const w = 512;
  const h = 256;
  const rng = mulberry32(199406);

  const mapC = makeCanvas(w, h);
  const roughC = makeCanvas(w, h);
  const bumpC = makeCanvas(w, h);
  const emiC = makeCanvas(w, h);
  const mCtx = mapC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const bCtx = bumpC.getContext('2d');
  const eCtx = emiC.getContext('2d');

  mCtx.fillStyle = '#2d4354';
  mCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#2a2a2a';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#747474';
  bCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  const cols = 36;
  const rows = 4;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r += 1) {
    // 越靠近底层大堂（r 越大），夜景越暖亮
    const floorBias = (r + 1) / rows;
    for (let c = 0; c < cols; c += 1) {
      const x = c * cw;
      const y = r * ch;
      const d = Math.round((rng() - 0.5) * 16);
      mCtx.fillStyle = `rgb(${44 + d},${66 + d},${82 + d})`;
      mCtx.fillRect(x + 2, y + 2, cw - 4, ch - 4);

      if (rng() < 0.35 + floorBias * 0.5) {
        const k = (0.35 + floorBias * 0.65) * (0.7 + rng() * 0.3);
        eCtx.fillStyle = `rgb(${Math.round(255 * k)},${Math.round(196 * k)},${Math.round(124 * k)})`;
        eCtx.fillRect(x + 3, y + 4, cw - 6, ch - 8);
      }

      // 窗框
      mCtx.fillStyle = '#7b8288';
      mCtx.fillRect(x, y, 2, ch);
      mCtx.fillRect(x, y, cw, 3);
      rCtx.fillStyle = '#8e8e8e';
      rCtx.fillRect(x, y, 2, ch);
      rCtx.fillRect(x, y, cw, 3);
      bCtx.fillStyle = '#cccccc';
      bCtx.fillRect(x, y, 2, ch);
      bCtx.fillRect(x, y, cw, 3);
    }
  }

  return {
    map: createTextureFromCanvas(mapC, { repeatX: 2, repeatY: 1, isSRGB: true }),
    roughnessMap: createTextureFromCanvas(roughC, { repeatX: 2, repeatY: 1, isSRGB: false }),
    bumpMap: createTextureFromCanvas(bumpC, { repeatX: 2, repeatY: 1, isSRGB: false }),
    emissiveMap: createTextureFromCanvas(emiC, { repeatX: 2, repeatY: 1, isSRGB: true }),
  };
}

/**
 * 7. 天线塔桅材质（严格对照 07 航拍：下部银灰钢桅 + 上部红白相间航空警示涂装 + 夜景航标红灯）
 *    UV.y ∈ [0, 1] 映射整根天线 y = 359.5 -> 468.0 m
 */
function buildAntennaTextures() {
  const w = 128;
  const h = 512;

  const mapC = makeCanvas(w, h);
  const roughC = makeCanvas(w, h);
  const bumpC = makeCanvas(w, h);
  const emiC = makeCanvas(w, h);
  const mCtx = mapC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const bCtx = bumpC.getContext('2d');
  const eCtx = emiC.getContext('2d');

  // 默认下半段（v ∈ [0, 0.52]，Canvas y ∈ [0.48*h, h]）为浅银灰钢结构
  mCtx.fillStyle = '#c8c3ba';
  mCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#6c6c6c';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // 下半段钢构水平法兰与竖向肋条
  for (let y = Math.round(h * 0.48); y < h; y += 16) {
    mCtx.fillStyle = 'rgba(72,74,80,0.35)';
    mCtx.fillRect(0, y, w, 2);
    bCtx.fillStyle = '#b8b8b8';
    bCtx.fillRect(0, y, w, 2);
  }

  // 上半段（Canvas y ∈ [0, 0.48*h]）：9 道经典红白相间航空涂装（对照 07 航拍天线塔尖）
  const stripeAreaH = h * 0.48;
  const stripes = 9;
  const sh = stripeAreaH / stripes;
  for (let i = 0; i < stripes; i += 1) {
    const isRed = i % 2 === 0;
    mCtx.fillStyle = isRed ? '#c8342d' : '#ece9e2';
    mCtx.fillRect(0, i * sh, w, sh + 1);
    rCtx.fillStyle = isRed ? '#747474' : '#646464';
    rCtx.fillRect(0, i * sh, w, sh + 1);
  }

  // 夜景：仅在天线顶部与分段接头处点亮 3 道克制的红色航空障碍灯环
  const beaconYs = [8, Math.round(h * 0.24), Math.round(h * 0.48)];
  for (const by of beaconYs) {
    eCtx.fillStyle = '#ff3838';
    eCtx.fillRect(0, by, w, 5);
  }

  return {
    map: createTextureFromCanvas(mapC, { repeatX: 1, repeatY: 1, isSRGB: true }),
    roughnessMap: createTextureFromCanvas(roughC, { repeatX: 1, repeatY: 1, isSRGB: false }),
    bumpMap: createTextureFromCanvas(bumpC, { repeatX: 1, repeatY: 1, isSRGB: false }),
    emissiveMap: createTextureFromCanvas(emiC, { repeatX: 1, repeatY: 1, isSRGB: true }),
  };
}

function getPbrSuite() {
  if (cachedPbrSuite) return cachedPbrSuite;
  cachedPbrSuite = {
    plaza: buildPlazaStoneTextures(),
    concrete: buildConcreteTextures(),
    silver: buildSilverShellTextures(),
    magenta: buildMagentaSpaceFrameTextures(),
    sphereGlass: buildSphereGlassTextures(),
    podiumGlass: buildPodiumGlassTextures(),
    antenna: buildAntennaTextures(),
  };
  return cachedPbrSuite;
}

/* -------------------------------------------------------------------------- */
/* 建筑构件几何装配                                                            */
/* -------------------------------------------------------------------------- */

/** 为整根天线统一映射 UV.y ∈ [0, 1]（自 baseY 至 tipY），精确呈现红白航空涂装 */
function applyVerticalHeightUv(geo, yMin, yMax) {
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (!pos || !uv) return geo;
  const span = Math.max(0.001, yMax - yMin);
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    const v = Math.min(1, Math.max(0, (y - yMin) / span));
    uv.setY(i, v);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * 构建带真实前后层次的球体（银白金属顶底壳 + 玫红网架带 + 内凹玻璃观光带 + 3D 窗框竖梃与结构环箍）
 */
function buildDetailedSphere({
  y,
  radius,
  zones,
  glassBands,
  ringPhis,
  mullionCount,
  nightRingPhis,
  outSilver,
  outMagenta,
  outGlass,
  outMullions,
  outNightRings,
  cantileverRingY = null,
}) {
  // 1. 银白金属壳体分区
  for (const [p0, p1] of zones.silver) {
    outSilver.push(makeSphereZoneGeo(y, radius, p0, p1, 48, 8));
  }

  // 2. 玫红金属三角网架分区（比银白壳微凸 0.08m，无共面重叠）
  for (const [p0, p1] of zones.magenta) {
    outMagenta.push(makeSphereZoneGeo(y, radius + 0.08, p0, p1, 48, 8));
  }

  // 3. 内凹玻璃观光带 + 上下封闭挑檐 + 3D 立体金属竖梃
  for (const [p0, p1, recess] of glassBands) {
    const rGlass = radius - recess;
    outGlass.push(makeSphereZoneGeo(y, rGlass, p0, p1, 48, 4));

    const yTop = y + radius * Math.cos(p0);
    const yBot = y + radius * Math.cos(p1);
    const rOuterTop = radius * Math.sin(p0) + 0.14;
    const rInnerTop = rGlass * Math.sin(p0) - 0.05;
    const rOuterBot = radius * Math.sin(p1) + 0.14;
    const rInnerBot = rGlass * Math.sin(p1) - 0.05;

    outMullions.push(makeAnnulusGeo(rInnerTop, rOuterTop, yTop, 0.36, 48));
    outMullions.push(makeAnnulusGeo(rInnerBot, rOuterBot, yBot, 0.36, 48));

    // 环绕玻璃带的实体竖向窗梃，消除贴图平面感
    const phiMid = (p0 + p1) * 0.5;
    const bandH = Math.max(0.8, yTop - yBot);
    const rMullion = (rGlass + 0.28) * Math.sin(phiMid);
    const yMid = (yTop + yBot) * 0.5;
    const count = mullionCount || 28;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const mGeo = new THREE.BoxGeometry(0.28, bandH + 0.1, 0.52);
      mGeo.rotateY(-a + Math.PI / 2);
      mGeo.translate(Math.cos(a) * rMullion, yMid, Math.sin(a) * rMullion);
      outMullions.push(mGeo);
    }
  }

  // 4. 球体分界结构金属环箍
  for (const phi of ringPhis) {
    const ry = y + radius * Math.cos(phi);
    const rr = radius * Math.sin(phi) + 0.14;
    outMullions.push(makeRingGeo(rr, 0.32, ry, 8, 48));
  }

  // 5. 259m 透明悬空观光廊外挑钢环（仅上球体）
  if (cantileverRingY !== null) {
    const dy = cantileverRingY - y;
    const rSurface = Math.sqrt(Math.max(1, radius * radius - dy * dy));
    outMullions.push(makeAnnulusGeo(rSurface - 0.3, rSurface + 1.15, cantileverRingY - 0.45, 0.32, 48));
    outGlass.push(
      (() => {
        const rail = new THREE.CylinderGeometry(
          rSurface + 1.12,
          rSurface + 1.12,
          1.35,
          48,
          1,
          true,
        );
        rail.translate(0, cantileverRingY + 0.25, 0);
        return rail;
      })(),
    );
  }

  // 6. 夜景标志性细窄赤道轮廓光环（白昼自动隐藏）
  for (const phi of nightRingPhis) {
    const ry = y + radius * Math.cos(phi);
    const rr = radius * Math.sin(phi) + 0.34;
    outNightRings.push(makeRingGeo(rr, 0.24, ry, 6, 48));
  }
}

/* -------------------------------------------------------------------------- */
/* 主工厂：createOrientalPearlTower                                            */
/* -------------------------------------------------------------------------- */

/**
 * 创建精修版东方明珠广播电视塔模型。
 * @returns {THREE.Group} 根节点，最低点 y = 0，最高点 y = 468，径向 R ≤ 40 m
 */
export function createOrientalPearlTower() {
  const pbr = getPbrSuite();
  const tower = new THREE.Group();
  tower.name = 'OrientalPearlTower';

  // --- 材质实例（每栋独立，安全支持三态外观切换而不污染全局共享材质） ---
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pbr.plaza.map,
    roughnessMap: pbr.plaza.roughnessMap,
    bumpMap: pbr.plaza.bumpMap,
    bumpScale: 0.16,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.38,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pbr.concrete.map,
    roughnessMap: pbr.concrete.roughnessMap,
    bumpMap: pbr.concrete.bumpMap,
    bumpScale: 0.22,
    emissiveMap: pbr.concrete.emissiveMap,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.84,
    metalness: 0.05,
    envMapIntensity: 0.44,
  });

  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xbeb5a8,
    roughness: 0.62,
    metalness: 0.28,
    envMapIntensity: 0.65,
  });

  const silverShellMat = new THREE.MeshStandardMaterial({
    color: 0xf4f1eb,
    map: pbr.silver.map,
    roughnessMap: pbr.silver.roughnessMap,
    bumpMap: pbr.silver.bumpMap,
    bumpScale: 0.14,
    roughness: 0.38,
    metalness: 0.56,
    envMapIntensity: 1.12,
  });

  const magentaZoneMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pbr.magenta.map,
    roughnessMap: pbr.magenta.roughnessMap,
    bumpMap: pbr.magenta.bumpMap,
    bumpScale: 0.26,
    emissiveMap: pbr.magenta.emissiveMap,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.36,
    metalness: 0.52,
    envMapIntensity: 1.04,
  });

  const sphereGlassMat = new THREE.MeshStandardMaterial({
    color: 0xdbe9f6,
    map: pbr.sphereGlass.map,
    roughnessMap: pbr.sphereGlass.roughnessMap,
    bumpMap: pbr.sphereGlass.bumpMap,
    bumpScale: 0.12,
    emissiveMap: pbr.sphereGlass.emissiveMap,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.18,
    metalness: 0.68,
    envMapIntensity: 1.38,
  });

  const mullionMat = new THREE.MeshStandardMaterial({
    color: 0xadb5be,
    roughness: 0.42,
    metalness: 0.62,
    envMapIntensity: 0.92,
  });

  const podiumGlassMat = new THREE.MeshStandardMaterial({
    color: 0xd4e4f0,
    map: pbr.podiumGlass.map,
    roughnessMap: pbr.podiumGlass.roughnessMap,
    bumpMap: pbr.podiumGlass.bumpMap,
    bumpScale: 0.1,
    emissiveMap: pbr.podiumGlass.emissiveMap,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.2,
    metalness: 0.62,
    envMapIntensity: 1.24,
  });

  const canopyMetalMat = new THREE.MeshStandardMaterial({
    color: 0xd8d3c9,
    roughness: 0.46,
    metalness: 0.45,
    envMapIntensity: 0.88,
  });

  const antennaMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pbr.antenna.map,
    roughnessMap: pbr.antenna.roughnessMap,
    bumpMap: pbr.antenna.bumpMap,
    bumpScale: 0.1,
    emissiveMap: pbr.antenna.emissiveMap,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.42,
    metalness: 0.48,
    envMapIntensity: 0.95,
  });

  const nightRingMat = new THREE.MeshStandardMaterial({
    color: 0xff9ed2,
    emissive: new THREE.Color(0xff4da8),
    emissiveIntensity: 0,
    roughness: 0.25,
    metalness: 0.2,
    envMapIntensity: 0.4,
  });

  // --- 几何分桶数组 ---
  const plazaGeos = [];
  const concreteGeos = [];
  const silverGeos = [];
  const magentaGeos = [];
  const sphereGlassGeos = [];
  const mullionGeos = [];
  const podiumGlassGeos = [];
  const canopyMetalGeos = [];
  const antennaGeos = [];
  const nightRingGeos = [];

  /* ------------------------------------------------------------------------ */
  /* 1. 塔座三级花岗岩广场 + 上海历史博物馆圆形裙楼 + 入口扇形雨棚（R ≤ 40 m）  */
  /* ------------------------------------------------------------------------ */
  let stepY = 0;
  for (const step of TOWER_SPEC.plaza.steps) {
    const g = new THREE.CylinderGeometry(step.radius, step.radius, step.height, 48, 1);
    g.translate(0, stepY + step.height / 2, 0);
    plazaGeos.push(g);
    stepY += step.height;
  }

  // 台基平台与围栏石环
  const terraceH = TOWER_SPEC.terrace.height;
  const terraceR = TOWER_SPEC.terrace.radius;
  const terraceGeo = new THREE.CylinderGeometry(terraceR, terraceR + 0.6, terraceH, 48, 1);
  terraceGeo.translate(0, PLAZA_TOP + terraceH / 2, 0);
  plazaGeos.push(terraceGeo);

  // 圆形裙楼（上海历史博物馆）：底层石材勒脚 + 内凹弧形玻璃幕墙 + 顶部外挑环檐与放射采光顶
  const podiumBaseY = PLAZA_TOP + terraceH;
  const podiumH = TOWER_SPEC.podium.height;
  const podiumR = TOWER_SPEC.podium.radius;

  const podiumDado = new THREE.CylinderGeometry(podiumR + 0.5, podiumR + 0.7, 1.8, 36, 1);
  podiumDado.translate(0, podiumBaseY + 0.9, 0);
  plazaGeos.push(podiumDado);

  const podiumDrumGlass = new THREE.CylinderGeometry(
    podiumR - 0.25,
    podiumR - 0.25,
    podiumH - 1.8,
    36,
    1,
  );
  podiumDrumGlass.translate(0, podiumBaseY + 1.8 + (podiumH - 1.8) / 2, 0);
  podiumGlassGeos.push(podiumDrumGlass);

  // 裙楼顶外挑金属檐口与缓坡采光圆屋面
  const podiumTopY = podiumBaseY + podiumH;
  const podiumFascia = new THREE.CylinderGeometry(podiumR + 1.8, podiumR + 1.2, 1.5, 36, 1);
  podiumFascia.translate(0, podiumTopY + 0.75, 0);
  canopyMetalGeos.push(podiumFascia);

  const podiumRoof = new THREE.CylinderGeometry(13.5, podiumR + 0.6, 2.6, 36, 1);
  podiumRoof.translate(0, podiumTopY + 1.5 + 1.3, 0);
  plazaGeos.push(podiumRoof);

  // 正面入口雨棚与玻璃门厅（+Z 方向，最外沿 z = 37.8 m < 40.0 m）
  const canopyY = podiumBaseY + 7.4;
  const lobbyGlass = new THREE.BoxGeometry(15.0, 7.2, 4.4);
  lobbyGlass.translate(0, podiumBaseY + 3.6, 23.8);
  podiumGlassGeos.push(lobbyGlass);

  // 入口玻璃门框与雨棚主顶板（分三层叠檐做立体感）
  const canopyMain = new THREE.BoxGeometry(22.4, 0.75, 13.6);
  canopyMain.translate(0, canopyY, 29.8);
  canopyMetalGeos.push(canopyMain);

  const canopyFascia = new THREE.BoxGeometry(23.2, 0.55, 1.4);
  canopyFascia.translate(0, canopyY - 0.45, 36.2);
  canopyMetalGeos.push(canopyFascia);

  // 入口雨棚屋面 5 道纵向结构肋条
  for (const rx of [-8.8, -4.4, 0, 4.4, 8.8]) {
    const rib = new THREE.BoxGeometry(0.45, 0.5, 13.4);
    rib.translate(rx, canopyY + 0.55, 29.8);
    canopyMetalGeos.push(rib);
  }

  // 入口雨棚 6 根钢立柱（扎实落在广场面 PLAZA_TOP 上）
  const postH = canopyY - 0.35 - PLAZA_TOP;
  for (const px of [-9.4, 0, 9.4]) {
    for (const pz of [26.8, 35.2]) {
      if (px === 0 && pz === 26.8) continue;
      const post = new THREE.CylinderGeometry(0.38, 0.44, postH, 10, 1);
      post.translate(px, PLAZA_TOP + postH / 2, pz);
      canopyMetalGeos.push(post);
    }
  }

  // 入口前踏步（连接广场面与裙楼台基）
  for (let s = 0; s < 3; s += 1) {
    const stH = terraceH / 3;
    const st = new THREE.BoxGeometry(18.0 + s * 1.4, stH, 1.8);
    st.translate(0, PLAZA_TOP + stH * (2.5 - s), 33.4 + s * 1.6);
    plazaGeos.push(st);
  }

  /* ------------------------------------------------------------------------ */
  /* 2. 三根巨型立柱 + 三根斜撑 + 3 颗斜撑小球 + 三角联系横梁                    */
  /* ------------------------------------------------------------------------ */
  const colSpec = TOWER_SPEC.columns;
  const strutSpec = TOWER_SPEC.struts;
  const collarMatrices = [];
  const dummy = new THREE.Object3D();

  const collarYs = [24, 42, 60, 128, 153, 178, 203, 228];

  for (const az of COLUMN_AZIMUTHS) {
    const colPt = pointAt(az, colSpec.circumRadius, colSpec.baseY);

    // 主立柱：由底座直通上球体中心（映射竖向 UV 支持底部渐隐洗墙）
    const colH = colSpec.topY - colSpec.baseY;
    const colGeo = new THREE.CylinderGeometry(
      colSpec.radius,
      colSpec.radius,
      colH,
      colSpec.segments,
      1,
    );
    colGeo.translate(colPt.x, colSpec.baseY + colH / 2, colPt.z);
    applyVerticalHeightUv(colGeo, colSpec.baseY, colSpec.topY);
    concreteGeos.push(colGeo);

    // 立柱底部扩大墩座
    const colFoot = new THREE.CylinderGeometry(colSpec.radius + 0.25, colSpec.radius + 0.95, 4.2, 16, 1);
    colFoot.translate(colPt.x, PLAZA_TOP + 2.1, colPt.z);
    applyVerticalHeightUv(colFoot, colSpec.baseY, colSpec.topY);
    concreteGeos.push(colFoot);

    // 每根立柱外侧 3 道竖向结构肋（打破纯圆柱单调感）
    for (const offsetDeg of [-48, 0, 48]) {
      const ribPt = pointAt(az + offsetDeg, colSpec.radius - 0.12, 0);
      const ribGeo = new THREE.BoxGeometry(0.65, colH - 6, 0.72);
      ribGeo.rotateY(-(az + offsetDeg) * DEG + Math.PI / 2);
      ribGeo.translate(colPt.x + ribPt.x, colSpec.baseY + colH / 2, colPt.z + ribPt.z);
      applyVerticalHeightUv(ribGeo, colSpec.baseY, colSpec.topY);
      concreteGeos.push(ribGeo);
    }

    // 记录立柱水平结构环箍实例矩阵（InstancedMesh）
    for (const cy of collarYs) {
      dummy.position.set(colPt.x, cy, colPt.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      collarMatrices.push(dummy.matrix.clone());
    }

    // 斜撑主杆（自下球体下部斜撑至广场外缘锚固墩）
    const sTop = pointAt(az, strutSpec.topRadius, strutSpec.topY);
    const sFoot = pointAt(az, strutSpec.footRadius, strutSpec.footY);
    const strutGeo = makeCylinderBetweenGeo(
      sTop,
      sFoot,
      strutSpec.radiusTop,
      strutSpec.radiusFoot,
      strutSpec.segments,
    );
    applyVerticalHeightUv(strutGeo, PLAZA_TOP, 110);
    concreteGeos.push(strutGeo);

    // 斜撑落地花岗岩锚固基座墩（扎实包覆斜切端面，外缘 R = 31.6 + 4.9 = 36.5 m < 37.6 m）
    const padH = 3.8;
    const padGeo = new THREE.CylinderGeometry(strutSpec.radiusFoot + 0.85, strutSpec.radiusFoot + 1.45, padH, 16, 1);
    padGeo.translate(sFoot.x, PLAZA_TOP + padH / 2, sFoot.z);
    plazaGeos.push(padGeo);

    // 斜撑中段小球（11 颗明珠中的底层 3 颗，清晰见于 06 与 07 参考图！）
    const sMid = new THREE.Vector3().lerpVectors(sTop, sFoot, strutSpec.sphereT);
    const strutBall = new THREE.SphereGeometry(strutSpec.sphereRadius, 28, 18);
    strutBall.translate(sMid.x, sMid.y, sMid.z);
    silverGeos.push(strutBall);

    // 斜撑小球赤道金属装饰环
    const strutBallRing = makeRingGeo(strutSpec.sphereRadius + 0.14, 0.24, sMid.y, 6, 28);
    strutBallRing.translate(sMid.x, 0, sMid.z);
    mullionGeos.push(strutBallRing);

    // 三角联系桁架横梁/斜撑：将每颗斜撑小球锚固回对应的主立柱（还原 06/07 经典下三角架）
    const tieAnchorUpper = pointAt(az, colSpec.circumRadius, sMid.y);
    const tieAnchorLower = pointAt(az, colSpec.circumRadius, sMid.y - 12.5);
    const tieHoriz = makeCylinderBetweenGeo(sMid, tieAnchorUpper, 1.55, 1.55, 10);
    applyVerticalHeightUv(tieHoriz, PLAZA_TOP, 110);
    concreteGeos.push(tieHoriz);

    const tieDiag = makeCylinderBetweenGeo(sMid, tieAnchorLower, 1.35, 1.35, 10);
    applyVerticalHeightUv(tieDiag, PLAZA_TOP, 110);
    concreteGeos.push(tieDiag);
  }

  // 三根立柱之间的底层与球下联系圈梁
  for (const ringY of [26.0, 52.0]) {
    const tieRing = makeRingGeo(colSpec.circumRadius, 1.35, ringY, 8, 24);
    applyVerticalHeightUv(tieRing, PLAZA_TOP, 110);
    concreteGeos.push(tieRing);
  }

  /* ------------------------------------------------------------------------ */
  /* 3. 下球体（球心 90 m，半径 25 m：78m 环幕 + 90/98m 游乐观光层）            */
  /* ------------------------------------------------------------------------ */
  buildDetailedSphere({
    y: TOWER_SPEC.lowerSphere.y,
    radius: TOWER_SPEC.lowerSphere.radius,
    zones: {
      silver: [
        [0.0, 1.02],
        [2.14, Math.PI],
      ],
      magenta: [
        [1.02, 1.46],
        [1.72, 2.14],
      ],
    },
    glassBands: [[1.46, 1.72, 0.65]],
    ringPhis: [1.02, 1.46, 1.72, 2.14],
    nightRingPhis: [1.02, 1.46, 1.72, 2.14],
    mullionCount: 36,
    outSilver: silverGeos,
    outMagenta: magentaGeos,
    outGlass: sphereGlassGeos,
    outMullions: mullionGeos,
    outNightRings: nightRingGeos,
  });

  /* ------------------------------------------------------------------------ */
  /* 4. 中段五颗小球（128..228 m）+ 中央电梯核心筒 + 4 道联系楼层环板           */
  /* ------------------------------------------------------------------------ */
  const coreH = 242 - 112;
  const coreGeo = new THREE.CylinderGeometry(4.4, 4.4, coreH, 16, 1);
  coreGeo.translate(0, 112 + coreH / 2, 0);
  applyVerticalHeightUv(coreGeo, colSpec.baseY, colSpec.topY);
  concreteGeos.push(coreGeo);

  const beadR = TOWER_SPEC.smallSpheres.radius;
  for (const by of TOWER_SPEC.smallSpheres.ys) {
    // 银白上下盖 + 玫红中段 + 细窄内凹玻璃窗带
    silverGeos.push(makeSphereZoneGeo(by, beadR, 0.0, 1.1, 24, 6));
    silverGeos.push(makeSphereZoneGeo(by, beadR, Math.PI - 1.1, Math.PI, 24, 6));
    magentaGeos.push(makeSphereZoneGeo(by, beadR + 0.06, 1.1, 1.42, 24, 4));
    magentaGeos.push(makeSphereZoneGeo(by, beadR + 0.06, 1.72, Math.PI - 1.1, 24, 4));
    sphereGlassGeos.push(makeSphereZoneGeo(by, beadR - 0.3, 1.42, 1.72, 24, 3));
    mullionGeos.push(makeRingGeo(beadR * Math.sin(1.42) + 0.1, 0.2, by + beadR * Math.cos(1.42), 6, 24));
    mullionGeos.push(makeRingGeo(beadR * Math.sin(1.72) + 0.1, 0.2, by + beadR * Math.cos(1.72), 6, 24));
    nightRingGeos.push(makeRingGeo(beadR + 0.22, 0.16, by, 6, 24));
  }

  // 小球之间的 4 道瘦腰联系楼层环板
  for (const gapY of [140.5, 165.5, 190.5, 215.5]) {
    const slab = new THREE.CylinderGeometry(9.0, 9.0, 1.25, 18, 1);
    slab.translate(0, gapY, 0);
    applyVerticalHeightUv(slab, colSpec.baseY, colSpec.topY);
    concreteGeos.push(slab);
  }

  /* ------------------------------------------------------------------------ */
  /* 5. 上球体（球心 263 m，半径 22.5 m：259m 悬空廊 + 263m 观光 + 267m 餐厅）   */
  /* ------------------------------------------------------------------------ */
  buildDetailedSphere({
    y: TOWER_SPEC.upperSphere.y,
    radius: TOWER_SPEC.upperSphere.radius,
    zones: {
      silver: [
        [0.0, 0.68],
        [1.04, 1.16], // 267m 旋转餐厅上方标志性银白结构环带（对应 06 示意图白条）
        [2.32, Math.PI],
      ],
      magenta: [
        [0.68, 1.04],
        [1.36, 1.72], // 263m 主观光廊玫红网架腹带
        [1.96, 2.32],
      ],
    },
    glassBands: [
      [1.16, 1.36, 0.58], // 267m 旋转餐厅全景玻璃带
      [1.72, 1.96, 0.62], // 259m 悬空透明观光层玻璃带
    ],
    ringPhis: [0.68, 1.04, 1.16, 1.36, 1.72, 1.96, 2.32],
    nightRingPhis: [1.04, 1.36, 1.72, 1.96],
    mullionCount: 36,
    cantileverRingY: 259.0,
    outSilver: silverGeos,
    outMagenta: magentaGeos,
    outGlass: sphereGlassGeos,
    outMullions: mullionGeos,
    outNightRings: nightRingGeos,
  });

  /* ------------------------------------------------------------------------ */
  /* 6. 颈部（285.5 → 342.4 m）+ 太空舱（351 m）+ 四段收分天线（→ 468.0 m）     */
  /* ------------------------------------------------------------------------ */
  const { fromY: neckFrom, toY: neckTo } = TOWER_SPEC.neck;
  const neckMid = neckFrom + (neckTo - neckFrom) * 0.52;

  const neckLower = new THREE.CylinderGeometry(6.5, 8.4, neckMid - neckFrom, 18, 1);
  neckLower.translate(0, neckFrom + (neckMid - neckFrom) / 2, 0);
  applyVerticalHeightUv(neckLower, 120, 350);
  concreteGeos.push(neckLower);

  const neckUpper = new THREE.CylinderGeometry(5.3, 6.5, neckTo - neckMid, 18, 1);
  neckUpper.translate(0, neckMid + (neckTo - neckMid) / 2, 0);
  applyVerticalHeightUv(neckUpper, 120, 350);
  concreteGeos.push(neckUpper);

  // 颈部 6 道竖向结构肋与 3 道水平加强环
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const rib = new THREE.BoxGeometry(0.55, neckTo - neckFrom - 2, 0.8);
    rib.rotateY(-a + Math.PI / 2);
    rib.translate(Math.cos(a) * 6.4, (neckFrom + neckTo) * 0.5, Math.sin(a) * 6.4);
    applyVerticalHeightUv(rib, 120, 350);
    concreteGeos.push(rib);
  }
  for (const ny of [296, 315, 334]) {
    const rN = ny < neckMid ? 7.6 : 6.0;
    mullionGeos.push(makeRingGeo(rN, 0.32, ny, 8, 24));
  }

  // 351 m 太空舱
  buildDetailedSphere({
    y: TOWER_SPEC.capsule.y,
    radius: TOWER_SPEC.capsule.radius,
    zones: {
      silver: [
        [0.0, 1.04],
        [2.1, Math.PI],
      ],
      magenta: [
        [1.04, 1.38],
        [1.76, 2.1],
      ],
    },
    glassBands: [[1.38, 1.76, 0.42]],
    ringPhis: [1.04, 1.38, 1.76, 2.1],
    nightRingPhis: [1.38, 1.76],
    mullionCount: 20,
    outSilver: silverGeos,
    outMagenta: magentaGeos,
    outGlass: sphereGlassGeos,
    outMullions: mullionGeos,
    outNightRings: nightRingGeos,
  });

  // 天线四段收分（359.5 → 468.0 m，精确锁定总高 468.0 m）
  const antBaseY = TOWER_SPEC.antenna.baseY;
  const antTipY = TOWER_SPEC.antenna.tipY;
  for (const seg of TOWER_SPEC.antenna.segments) {
    const segH = seg.y1 - seg.y0;
    const g = new THREE.CylinderGeometry(seg.r1, seg.r0, segH, 16, 1);
    g.translate(0, seg.y0 + segH / 2, 0);
    applyVerticalHeightUv(g, antBaseY, antTipY);
    antennaGeos.push(g);
  }

  // 天线检修平台与分段环箍
  for (const [py, pr, ph] of [
    [376, 4.3, 0.7],
    [392, 4.1, 0.9],
    [420, 2.8, 0.7],
    [448, 1.65, 0.55],
  ]) {
    const plat = new THREE.CylinderGeometry(pr, pr * 0.92, ph, 20, 1);
    plat.translate(0, py, 0);
    canopyMetalGeos.push(plat);
  }

  // 夜景天线标志性细光环（分段处 + 塔尖航标）
  nightRingGeos.push(makeRingGeo(4.25, 0.2, 392, 6, 24));
  nightRingGeos.push(makeRingGeo(2.95, 0.18, 420, 6, 20));
  nightRingGeos.push(makeRingGeo(0.55, 0.16, 466.8, 6, 14));

  /* ------------------------------------------------------------------------ */
  /* 7. 合批装配与 InstancedMesh 重复构件                                      */
  /* ------------------------------------------------------------------------ */
  const meshesToAdd = [
    mergeMesh(plazaGeos, plazaMat, 'PearlPlazaStone', true),
    mergeMesh(concreteGeos, concreteMat, 'PearlConcreteStructure', true),
    mergeMesh(silverGeos, silverShellMat, 'PearlSphereShellSilver', true),
    mergeMesh(magentaGeos, magentaZoneMat, 'PearlSphereZoneMagenta', true),
    mergeMesh(sphereGlassGeos, sphereGlassMat, 'PearlSphereGlass', true),
    mergeMesh(mullionGeos, mullionMat, 'PearlSphereMullions', false),
    mergeMesh(podiumGlassGeos, podiumGlassMat, 'PearlPodiumGlass', true),
    mergeMesh(canopyMetalGeos, canopyMetalMat, 'PearlCanopyMetal', false),
    mergeMesh(antennaGeos, antennaMat, 'PearlAntennaMast', true),
  ];

  for (const m of meshesToAdd) {
    if (m) tower.add(m);
  }

  // 夜景细窄轮廓光环（白昼默认隐藏，零多余发灰负担）
  const nightRingsMesh = mergeMesh(nightRingGeos, nightRingMat, 'PearlNightRings', false);
  if (nightRingsMesh) {
    nightRingsMesh.visible = false;
    tower.add(nightRingsMesh);
  }

  // InstancedMesh 1：三立柱 24 道水平结构环箍
  const collarGeo = new THREE.CylinderGeometry(
    colSpec.radius + 0.38,
    colSpec.radius + 0.38,
    1.1,
    18,
    1,
  );
  const columnCollarsInst = new THREE.InstancedMesh(collarGeo, collarMat, collarMatrices.length);
  columnCollarsInst.name = 'PearlColumnCollars';
  for (let i = 0; i < collarMatrices.length; i += 1) {
    columnCollarsInst.setMatrixAt(i, collarMatrices[i]);
  }
  columnCollarsInst.instanceMatrix.needsUpdate = true;
  tower.add(columnCollarsInst);

  // InstancedMesh 2：圆形裙楼 36 根径向金属窗梃
  const podiumMullionCount = 36;
  const podiumMullionGeo = new THREE.BoxGeometry(0.32, podiumH - 1.6, 0.72);
  const podiumMullionsInst = new THREE.InstancedMesh(
    podiumMullionGeo,
    mullionMat,
    podiumMullionCount,
  );
  podiumMullionsInst.name = 'PearlPodiumMullions';
  for (let i = 0; i < podiumMullionCount; i += 1) {
    const a = (i / podiumMullionCount) * Math.PI * 2;
    const r = podiumR + 0.08;
    dummy.position.set(Math.cos(a) * r, podiumBaseY + 1.8 + (podiumH - 1.8) / 2, Math.sin(a) * r);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    podiumMullionsInst.setMatrixAt(i, dummy.matrix);
  }
  podiumMullionsInst.instanceMatrix.needsUpdate = true;
  tower.add(podiumMullionsInst);

  /* ------------------------------------------------------------------------ */
  /* 8. 统一三态外观切换接口：updateLightingMode('day' | 'sunset' | 'night')    */
  /* ------------------------------------------------------------------------ */
  const WHITE = new THREE.Color(0xffffff);
  const BLACK = new THREE.Color(0x000000);
  const SUNSET_WARM = new THREE.Color(0xffd8ae);
  const SUNSET_ROSE = new THREE.Color(0xff9ac2);
  const RING_NIGHT = new THREE.Color(0xff4da8);
  const RING_SUNSET = new THREE.Color(0xff9dc4);
  const SILVER_DAY = new THREE.Color(0xf4f1eb);
  const SILVER_SUNSET = new THREE.Color(0xf0dfd4);
  const SILVER_NIGHT = new THREE.Color(0x8a92a4);
  const MAGENTA_DAY = new THREE.Color(0xffffff);
  const MAGENTA_SUNSET = new THREE.Color(0xffe0ea);
  const MAGENTA_NIGHT = new THREE.Color(0x7c3462);

  function updateLightingMode(mode) {
    const isNight = mode === 'night';
    const isSunset = mode === 'sunset';

    // 1. 广场花岗岩、金属窗框、立柱环箍、雨棚金属：严格零自发光，仅随环境调低夜景反射
    plazaMat.envMapIntensity = isNight ? 0.16 : isSunset ? 0.34 : 0.38;
    collarMat.envMapIntensity = isNight ? 0.22 : isSunset ? 0.56 : 0.65;
    mullionMat.envMapIntensity = isNight ? 0.28 : isSunset ? 0.80 : 0.92;
    canopyMetalMat.envMapIntensity = isNight ? 0.24 : isSunset ? 0.76 : 0.88;

    // 2. 预制混凝土立柱与斜撑：夜景仅保留底部柔和向上渐变洗墙泛光（上部严格纯黑）
    concreteMat.envMapIntensity = isNight ? 0.18 : isSunset ? 0.38 : 0.44;
    if (isNight) {
      concreteMat.emissive.copy(WHITE);
      concreteMat.emissiveIntensity = 0.42;
    } else if (isSunset) {
      concreteMat.emissive.copy(SUNSET_ROSE);
      concreteMat.emissiveIntensity = 0.12;
    } else {
      concreteMat.emissive.copy(BLACK);
      concreteMat.emissiveIntensity = 0;
    }

    // 3. 球体银白金属顶底壳：严格零自发光，夜景压暗基色以突出玫红 LED 点阵与玻璃观光带
    silverShellMat.color.copy(isNight ? SILVER_NIGHT : isSunset ? SILVER_SUNSET : SILVER_DAY);
    silverShellMat.envMapIntensity = isNight ? 0.34 : isSunset ? 0.98 : 1.12;

    // 4. 球体玫红金属网架带：夜景通过 emissiveMap 点亮离散珍珠 LED 点阵（严禁整球均匀平涂）
    magentaZoneMat.color.copy(isNight ? MAGENTA_NIGHT : isSunset ? MAGENTA_SUNSET : MAGENTA_DAY);
    magentaZoneMat.envMapIntensity = isNight ? 0.32 : isSunset ? 0.92 : 1.04;
    if (isNight) {
      magentaZoneMat.emissive.copy(WHITE);
      magentaZoneMat.emissiveIntensity = 1.25;
    } else if (isSunset) {
      magentaZoneMat.emissive.copy(SUNSET_ROSE);
      magentaZoneMat.emissiveIntensity = 0.28;
    } else {
      magentaZoneMat.emissive.copy(BLACK);
      magentaZoneMat.emissiveIntensity = 0;
    }

    // 5. 球体观光玻璃与旋转餐厅幕墙：白昼高反光天空倒影，夜景随机室内窗格暖金灯火
    sphereGlassMat.envMapIntensity = isNight ? 0.34 : isSunset ? 1.18 : 1.38;
    if (isNight) {
      sphereGlassMat.emissive.copy(WHITE);
      sphereGlassMat.emissiveIntensity = 1.08;
    } else if (isSunset) {
      sphereGlassMat.emissive.copy(SUNSET_WARM);
      sphereGlassMat.emissiveIntensity = 0.3;
    } else {
      sphereGlassMat.emissive.copy(BLACK);
      sphereGlassMat.emissiveIntensity = 0;
    }

    // 6. 裙楼上海历史博物馆玻璃幕墙：夜景自下而上渐变暖金大堂灯光
    podiumGlassMat.envMapIntensity = isNight ? 0.30 : isSunset ? 1.04 : 1.24;
    if (isNight) {
      podiumGlassMat.emissive.copy(WHITE);
      podiumGlassMat.emissiveIntensity = 0.94;
    } else if (isSunset) {
      podiumGlassMat.emissive.copy(SUNSET_WARM);
      podiumGlassMat.emissiveIntensity = 0.26;
    } else {
      podiumGlassMat.emissive.copy(BLACK);
      podiumGlassMat.emissiveIntensity = 0;
    }

    // 7. 红白航空涂装天线：夜景仅点亮 3 道克制红色航标警示灯环
    antennaMat.envMapIntensity = isNight ? 0.28 : isSunset ? 0.82 : 0.95;
    if (isNight) {
      antennaMat.emissive.copy(WHITE);
      antennaMat.emissiveIntensity = 1.2;
    } else if (isSunset) {
      antennaMat.emissive.copy(WHITE);
      antennaMat.emissiveIntensity = 0.35;
    } else {
      antennaMat.emissive.copy(BLACK);
      antennaMat.emissiveIntensity = 0;
    }

    // 8. 标志性球体赤道与天线细轮廓光环：白昼完全隐藏
    if (nightRingsMesh) {
      nightRingsMesh.visible = isNight || isSunset;
      if (isNight) {
        nightRingMat.emissive.copy(RING_NIGHT);
        nightRingMat.emissiveIntensity = 1.38;
      } else if (isSunset) {
        nightRingMat.emissive.copy(RING_SUNSET);
        nightRingMat.emissiveIntensity = 0.42;
      } else {
        nightRingMat.emissive.copy(BLACK);
        nightRingMat.emissiveIntensity = 0;
      }
    }
  }

  tower.userData.spec = TOWER_SPEC;
  tower.userData.updateLightingMode = updateLightingMode;
  tower.updateLightingMode = updateLightingMode;

  return tower;
}
