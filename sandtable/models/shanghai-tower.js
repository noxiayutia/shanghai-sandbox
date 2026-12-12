/**
 * 上海中心大厦（Shanghai Tower，632 m）—— 对照多视图精修 3D 模型与程序化 PBR 材质套件
 * ===========================================================================
 * 依据多视图参考图：
 *   · 01_上海中心大厦_鸟瞰与9区立面标高.png（9 区实测加强层标高 + 鸟瞰斜切弧冠与 Zone 9 深色设备带）
 *   · 02_上海中心大厦_仰视侧立面与截面旋转.jpg（仰视阶梯幕墙分格 + 核心筒/8 巨柱/伸臂桁架/圆角三角加强层）
 *
 * 空间边界（严格锁死，与 bund-layout.js 完全一致）：
 *   · 总高：632.0 m（最低点 y = 0.0 m，最高点 y = 632.0 m）
 *   · 占地：82 × 82 m（全部构件严格约束于 x, z ∈ [-40.5, +40.5]）
 *   · 零穿模：塔身外幕墙自裙楼屋面（y = 25.2 m）平滑拔地而起，裙楼外轮廓全程包络并留出 3.8~6.5 m 退台净距
 *
 * 几何与合批（总计 11 个 Draw Call，≤ 15）：
 *   1. ShanghaiTowerOuterCurtain  —— 120° 连续螺旋扭转圆角三角双层玻璃幕墙外壳（含 V 形螺旋凹槽与斜切马鞍弧冠）
 *   2. ShanghaiTowerFacadeRibs    —— 实体螺旋主肋骨架 + V 形凹槽双侧折边立脊 + 实测 9 区外立面实体铝合金腰带环
 *   3. ShanghaiTowerCrown         —— 562 → 632 m 斜切螺旋弧形风洞塔冠（包边冠檐 + 内凹护墙 + 风机翅片 + 保护环）
 *   4. ShanghaiTowerCrownLouver   —— 542 → 564 m Zone 9 深色内凹设备/观光百叶环带（呼应鸟瞰图顶部标志性暗带）
 *   5. ShanghaiTowerCrownGlow     —— 塔冠顶部标志性细窄轮廓光带（白昼隐藏、日落微启、夜景冰蓝勾边）
 *   6. ShanghaiTowerAtriumRings   —— 实测 9 区标高（33.45..542.00 m）逐区旋转圆角三角加强层双层楼板与外沿钢柱
 *   7. ShanghaiTowerInnerTower    —— 双层皮内部圆形分段收进塔身（全高连续 UV 映射，透显真实双层纵深与随机办公窗灯）
 *   8. ShanghaiTowerMegaFrame     —— 8 根分段收进巨型结构柱 + 8 层径向伸臂桁架 + 中央阶梯式混凝土核心筒
 *   9. ShanghaiTowerPodiumStone   —— 底部流线形圆角三角花岗岩台座、五层水平外挑檐口、主入口雨棚梁柱与踏步
 *  10. ShanghaiTowerPodiumGlass   —— 五层内凹流线形玻璃幕墙裙楼（高光天空反射 + 夜景自下而上渐变大堂暖光）
 *  11. ShanghaiTowerPodiumMullions—— InstancedMesh 48 根实体裙楼竖向金属窗梃阵列
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SHANGHAI_TOWER_SPEC = {
  width: 82,
  depth: 82,
  height: 632,
  shaftTop: 580,
  twistDeg: 120,
  baseRadius: 31.6,
  topRadius: 19.5,
  podiumHeight: 26.4,
  built: 2015,
  /** 实测 9 区加强层标高（m，对应参考图 01 右侧 Strengthening floors：Zone 2 ~ Zone 9 底部加强层） */
  zoneElevations: [33.45, 99.0, 173.7, 239.4, 314.1, 393.3, 465.4, 542.0],
  colors: {
    glassOuter: 0xd8e6f0,
    facadeRib: 0x9eb4c4,
    innerTower: 0x50677a,
    coreConcrete: 0x3b4854,
    atriumRing: 0xa6b8c6,
    crownFrame: 0xa2b6c4,
    crownLouver: 0x263442,
    crownGlow: 0x7cd8ff,
    podiumStone: 0xc8c4ba,
    podiumGlass: 0x4b6a80,
    podiumMullion: 0x899aa6,
  },
};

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

function normalizeGeo(raw, keepUv = false) {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr === 'position' || attr === 'normal') continue;
    if (attr === 'uv' && keepUv) continue;
    g.deleteAttribute(attr);
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  g.clearGroups();
  return g;
}

function mergeMesh(geoms, material, name, keepUv = false) {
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

/* -------------------------------------------------------------------------- */
/* 参数化截面与高度映射函数                                                    */
/* -------------------------------------------------------------------------- */

/** 圆角三角形截面半径因子（含位于 theta = 0 的标志性 V 形螺旋竖向凹槽） */
function sectionRadius(theta) {
  let r = 1.0 + 0.132 * Math.cos(3 * theta);
  let d = ((theta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  const notchWidth = 0.22;
  if (Math.abs(d) < notchWidth) {
    const k = 1 - Math.abs(d) / notchWidth;
    // 平滑偏锐利的 V 形凹槽，使螺旋暗脊在各角度均清晰可辨
    r -= 0.185 * Math.pow(k, 1.15);
  }
  return r;
}

/** 仅含圆角三角形轮廓（用于底部流线裙楼，无深 V 槽，全程包络主塔底座零穿插） */
function podiumSectionRadius(theta) {
  return 1.0 + 0.075 * Math.cos(3 * theta);
}

function radiusScaleAt(y, spec) {
  const tNorm = Math.min(1, Math.max(0, y / spec.shaftTop));
  return spec.baseRadius + (spec.topRadius - spec.baseRadius) * Math.pow(tNorm, 1.04);
}

function twistAt(y, spec) {
  const twistRad = (spec.twistDeg * Math.PI) / 180;
  return (y / spec.shaftTop) * twistRad;
}

/**
 * 顶部斜切马鞍弧冠标高函数（严格映射至 [580.0, 632.0] m）：
 * 加入二次谐波使最高点形成锐利刀锋状翘角、对侧呈优雅内凹弧线，贴合参考图 01 鸟瞰与立面轮廓。
 */
function crownProfileRaw(angle) {
  return Math.cos(angle) + 0.14 * Math.cos(2 * angle);
}
// cos(a) + 0.14*cos(2a) = 0.28*c^2 + c - 0.14，在 c ∈ [-1, 1] 上单调递增：
// c = -1 => -0.86，c = +1 => +1.14，严格映射至 [0, 1] 保证最高点 === 632.0 m、最低点 === 580.0 m
function crownTopYAt(theta0, spec) {
  const twistRad = (spec.twistDeg * Math.PI) / 180;
  const worldThetaTop = theta0 + twistRad;
  const raw = crownProfileRaw(worldThetaTop - Math.PI * 0.65);
  const norm = Math.max(0, Math.min(1, (raw + 0.86) / 2.0));
  return spec.shaftTop + (spec.height - spec.shaftTop) * norm;
}

/* -------------------------------------------------------------------------- */
/* 程序化 PBR 材质套件（零外部图片依赖：map / roughnessMap / bumpMap / emissiveMap） */
/* -------------------------------------------------------------------------- */

let cachedPbrSuite = null;

function createTextureFromCanvas(canvas, { repeatX = 1, repeatY = 1, isSRGB = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = repeatY === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function getPbrTextureSuite(spec) {
  if (typeof document === 'undefined') return null;
  if (cachedPbrSuite) return cachedPbrSuite;

  const maxH = spec.height;
  const zones = spec.zoneElevations;

  /* ---- A. 外层双层玻璃幕墙 512 × 1024 PBR 套件 ---- */
  const cw = 512;
  const ch = 1024;
  const mapCv = document.createElement('canvas');
  const roughCv = document.createElement('canvas');
  const bumpCv = document.createElement('canvas');
  const emisCv = document.createElement('canvas');
  for (const cv of [mapCv, roughCv, bumpCv, emisCv]) {
    cv.width = cw;
    cv.height = ch;
  }
  const mCtx = mapCv.getContext('2d');
  const rCtx = roughCv.getContext('2d');
  const bCtx = bumpCv.getContext('2d');
  const eCtx = emisCv.getContext('2d');
  const rng = mulberry32(63209);

  // 1. 底色：清透冷钢蓝灰双层幕墙玻璃，自下而上渐变银蓝高光
  const bgGrad = mCtx.createLinearGradient(0, ch, 0, 0);
  bgGrad.addColorStop(0.0, '#46647a');
  bgGrad.addColorStop(0.42, '#5e8097');
  bgGrad.addColorStop(0.80, '#789ab2');
  bgGrad.addColorStop(1.0, '#90afc6');
  mCtx.fillStyle = bgGrad;
  mCtx.fillRect(0, 0, cw, ch);

  // 玻璃基础粗糙度低（高反光：灰度 ~36 => 有效 roughness ~0.12），凹凸基准为内凹（86）
  rCtx.fillStyle = 'rgb(36, 36, 36)';
  rCtx.fillRect(0, 0, cw, ch);
  bCtx.fillStyle = 'rgb(86, 86, 86)';
  bCtx.fillRect(0, 0, cw, ch);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, cw, ch);

  // 2. 124 层鱼鳞阶梯玻璃分格 + 水平窗间墙铝板 + 竖向幕墙龙骨
  const floors = 124;
  const cols = 32;
  const fh = ch / floors;
  const colW = cw / cols;

  for (let f = 0; f < floors; f += 1) {
    const py = ch - (f + 1) * fh;
    const elev = (f / floors) * maxH;
    const isMechBand = elev >= 542 && elev <= 564;
    const isCrownZone = elev > 564;
    const floorDark = rng() < 0.30;
    const floorLitProb = isCrownZone || isMechBand ? 0.0 : floorDark ? 0.08 : 0.44;
    const floorTemp = rng();

    // Zone 9 深色设备/观光百叶带（542 ~ 564 m，呼应参考图 01 鸟瞰图顶部暗带）
    if (isMechBand) {
      mCtx.fillStyle = 'rgba(20, 32, 44, 0.72)';
      mCtx.fillRect(0, py, cw, fh);
      rCtx.fillStyle = 'rgb(168, 168, 168)';
      rCtx.fillRect(0, py, cw, fh);
      bCtx.fillStyle = 'rgb(52, 52, 52)';
      bCtx.fillRect(0, py, cw, fh);
    }

    // 单个玻璃板块微妙反射色差与夜景随机窗格
    for (let c = 0; c < cols; c += 1) {
      const px = c * colW;
      if (!isMechBand) {
        const tint = Math.round((rng() - 0.5) * 20);
        if (tint !== 0) {
          mCtx.fillStyle =
            tint > 0 ? `rgba(220,238,250,${tint / 135})` : `rgba(18,36,52,${-tint / 115})`;
          mCtx.fillRect(px + 1, py + 2, colW - 2, fh - 2.4);
        }
      }

      // 夜景随机窗格（多色温办公与中庭微光）
      if (elev > 30 && elev < 540 && rng() < floorLitProb) {
        const pick = rng() < 0.56 ? floorTemp : rng();
        if (pick < 0.38) {
          eCtx.fillStyle = rng() < 0.5 ? '#ffd485' : '#ffe4ad';
        } else if (pick < 0.74) {
          eCtx.fillStyle = '#eef5ff';
        } else {
          eCtx.fillStyle = '#9cd8ff';
        }
        eCtx.globalAlpha = 0.24 + rng() * 0.44;
        eCtx.fillRect(px + 2, py + fh * 0.28, colW - 4, fh * 0.46);
      }
    }
    eCtx.globalAlpha = 1;

    // 水平楼层阶梯折线（参考图 02 仰视视角极具辨识度的横向玻璃叠级）
    mCtx.fillStyle = isCrownZone
      ? 'rgba(186, 206, 220, 0.50)'
      : isMechBand
        ? 'rgba(130, 150, 166, 0.42)'
        : 'rgba(26, 44, 58, 0.48)';
    mCtx.fillRect(0, py, cw, Math.max(1.5, fh * 0.24));
    mCtx.fillStyle = 'rgba(218, 234, 246, 0.38)';
    mCtx.fillRect(0, py + fh * 0.24, cw, 1.0);

    // 水平铝板处粗糙度提高（哑光金属），凹凸凸起
    rCtx.fillStyle = 'rgb(154, 154, 154)';
    rCtx.fillRect(0, py, cw, Math.max(1.5, fh * 0.24));
    bCtx.fillStyle = 'rgb(196, 196, 196)';
    bCtx.fillRect(0, py, cw, Math.max(1.5, fh * 0.24));
  }

  // 竖向幕墙金属竖梃
  for (let c = 0; c < cols; c += 1) {
    const px = c * colW;
    const isMajor = c % 4 === 0;
    mCtx.fillStyle = isMajor ? 'rgba(202, 220, 234, 0.48)' : 'rgba(176, 198, 214, 0.24)';
    mCtx.fillRect(px, 0, isMajor ? 2.2 : 1.1, ch);
    rCtx.fillStyle = isMajor ? 'rgb(162, 162, 162)' : 'rgb(116, 116, 116)';
    rCtx.fillRect(px, 0, isMajor ? 2.2 : 1.1, ch);
    bCtx.fillStyle = isMajor ? 'rgb(218, 218, 218)' : 'rgb(154, 154, 154)';
    bCtx.fillRect(px, 0, isMajor ? 2.2 : 1.1, ch);
  }

  // 3. 实测 9 区加强层腰线（严格按 zoneElevations 对齐 3D 外立面实体环带）
  for (const elev of zones) {
    const py = Math.round((1 - elev / maxH) * ch);
    mCtx.fillStyle = 'rgba(210, 224, 234, 0.80)';
    mCtx.fillRect(0, py - 4, cw, 7);
    mCtx.fillStyle = 'rgba(20, 34, 46, 0.70)';
    mCtx.fillRect(0, py + 3, cw, 3);
    mCtx.fillRect(0, py - 6, cw, 2);

    rCtx.fillStyle = 'rgb(178, 178, 178)';
    rCtx.fillRect(0, py - 5, cw, 10);
    bCtx.fillStyle = 'rgb(240, 240, 240)';
    bCtx.fillRect(0, py - 4, cw, 7);

    // 夜景空中中庭环带柔和泛光（极克制）
    const rg = eCtx.createLinearGradient(0, py - 6, 0, py + 6);
    rg.addColorStop(0, 'rgba(130, 206, 255, 0)');
    rg.addColorStop(0.5, 'rgba(170, 226, 255, 0.34)');
    rg.addColorStop(1, 'rgba(130, 206, 255, 0)');
    eCtx.fillStyle = rg;
    eCtx.fillRect(0, py - 6, cw, 12);
  }

  // 4. 夜景螺旋竖向微光肋带（6 条细柔冰蓝丝带，随 UV 螺旋上升）
  for (let s = 0; s < 6; s += 1) {
    const sx = ((s + 0.5) / 6) * cw;
    const lg = eCtx.createLinearGradient(sx - 5, 0, sx + 5, 0);
    lg.addColorStop(0, 'rgba(120, 200, 255, 0)');
    lg.addColorStop(0.5, s % 2 === 0 ? 'rgba(156, 220, 255, 0.42)' : 'rgba(210, 236, 255, 0.22)');
    lg.addColorStop(1, 'rgba(120, 200, 255, 0)');
    eCtx.fillStyle = lg;
    eCtx.fillRect(sx - 5, ch * 0.06, 10, ch * 0.88);
  }

  // 5. 顶部 564 → 632 m 标志性冰蓝格栅媒体光幕（水平 LED 细纹格栅，避免均匀平涂）
  const crownStartPx = Math.round((1 - 564 / maxH) * ch);
  for (let y = 2; y < crownStartPx; y += 3) {
    const t = 1 - y / crownStartPx; // 越靠近顶部越亮
    const alpha = 0.12 + 0.72 * Math.pow(t, 1.35);
    eCtx.fillStyle = `rgba(148, 224, 255, ${alpha.toFixed(3)})`;
    eCtx.fillRect(0, y, cw, 1.4);
  }

  /* ---- B. 双层皮内部塔身 256 × 512 贴图（全高 0..560 m 连续 UV，透显真实办公灯格） ---- */
  const iw = 256;
  const ih = 512;
  const inMapCv = document.createElement('canvas');
  const inEmisCv = document.createElement('canvas');
  inMapCv.width = inEmisCv.width = iw;
  inMapCv.height = inEmisCv.height = ih;
  const imCtx = inMapCv.getContext('2d');
  const ieCtx = inEmisCv.getContext('2d');
  const rngIn = mulberry32(63277);

  imCtx.fillStyle = '#304352';
  imCtx.fillRect(0, 0, iw, ih);
  ieCtx.fillStyle = '#000000';
  ieCtx.fillRect(0, 0, iw, ih);

  const inRows = 104;
  const inCols = 18;
  const inRh = ih / inRows;
  const inCw = iw / inCols;
  for (let r = 0; r < inRows; r += 1) {
    const py = ih - (r + 1) * inRh;
    const elev = (r / inRows) * 560;
    // 内筒楼板层间横带
    imCtx.fillStyle = '#4e6374';
    imCtx.fillRect(0, py, iw, Math.max(1.2, inRh * 0.26));

    // 避开裙楼内部与顶部设备层
    const isZoneBand = zones.some((z) => Math.abs(elev - z) < 5.0);
    const floorOff = rngIn() < 0.34;
    const prob = isZoneBand ? 0.14 : floorOff ? 0.08 : 0.52;
    const fTemp = rngIn();
    for (let c = 0; c < inCols; c += 1) {
      const px = c * inCw;
      imCtx.fillStyle = rngIn() > 0.5 ? '#253745' : '#2d4252';
      imCtx.fillRect(px + 1.5, py + inRh * 0.26, inCw - 3, inRh * 0.68);

      if (elev > 30 && elev < 538 && rngIn() < prob) {
        const pick = rngIn() < 0.6 ? fTemp : rngIn();
        ieCtx.fillStyle = pick < 0.48 ? '#ffd078' : pick < 0.82 ? '#fff2d8' : '#b8e2ff';
        ieCtx.globalAlpha = 0.36 + rngIn() * 0.54;
        ieCtx.fillRect(px + 2.5, py + inRh * 0.30, inCw - 5, inRh * 0.52);
      }
    }
    ieCtx.globalAlpha = 1;
  }

  /* ---- C. 裙楼石材花岗岩 256 × 256 PBR 套件（暖灰颗粒感 + 干挂石材分缝） ---- */
  const sw = 256;
  const sh = 256;
  const stMapCv = document.createElement('canvas');
  const stRoughCv = document.createElement('canvas');
  const stBumpCv = document.createElement('canvas');
  stMapCv.width = stRoughCv.width = stBumpCv.width = sw;
  stMapCv.height = stRoughCv.height = stBumpCv.height = sh;
  const smCtx = stMapCv.getContext('2d');
  const srCtx = stRoughCv.getContext('2d');
  const sbCtx = stBumpCv.getContext('2d');
  const rngSt = mulberry32(63255);

  smCtx.fillStyle = '#c8c4ba';
  smCtx.fillRect(0, 0, sw, sh);
  srCtx.fillStyle = 'rgb(205,205,205)';
  srCtx.fillRect(0, 0, sw, sh);
  sbCtx.fillStyle = 'rgb(110,110,110)';
  sbCtx.fillRect(0, 0, sw, sh);

  const blkH = 32;
  const blkW = 64;
  for (let row = 0; row < sh / blkH; row += 1) {
    const py = row * blkH;
    const off = (row % 2) * (blkW / 2);
    for (let col = -1; col <= sw / blkW + 1; col += 1) {
      const px = col * blkW + off;
      const d = Math.round((rngSt() - 0.5) * 14);
      smCtx.fillStyle = `rgb(${198 + d},${194 + d},${184 + d})`;
      smCtx.fillRect(px + 1, py + 1, blkW - 2, blkH - 2);
      srCtx.fillStyle = `rgb(${192 + d},${192 + d},${192 + d})`;
      srCtx.fillRect(px + 1, py + 1, blkW - 2, blkH - 2);
      sbCtx.fillStyle = 'rgb(156,156,156)';
      sbCtx.fillRect(px + 1, py + 1, blkW - 2, blkH - 2);
    }
  }
  for (let i = 0; i < 2400; i += 1) {
    const px = rngSt() * sw;
    const py = rngSt() * sh;
    smCtx.fillStyle = rngSt() > 0.5 ? 'rgba(255,252,245,0.16)' : 'rgba(65,62,56,0.14)';
    smCtx.fillRect(px, py, 2, 2);
  }

  /* ---- D. 裙楼玻璃幕墙 256 × 128 PBR 套件（高反射 + 夜景自下而上渐变暖光大堂） ---- */
  const pw = 256;
  const ph = 128;
  const pgMapCv = document.createElement('canvas');
  const pgRoughCv = document.createElement('canvas');
  const pgEmisCv = document.createElement('canvas');
  pgMapCv.width = pgRoughCv.width = pgEmisCv.width = pw;
  pgMapCv.height = pgRoughCv.height = pgEmisCv.height = ph;
  const pgmCtx = pgMapCv.getContext('2d');
  const pgrCtx = pgRoughCv.getContext('2d');
  const pgeCtx = pgEmisCv.getContext('2d');
  const rngPg = mulberry32(63233);

  const pGrad = pgmCtx.createLinearGradient(0, ph, 0, 0);
  pGrad.addColorStop(0, '#365064');
  pGrad.addColorStop(1, '#587890');
  pgmCtx.fillStyle = pGrad;
  pgmCtx.fillRect(0, 0, pw, ph);
  pgrCtx.fillStyle = 'rgb(44,44,44)';
  pgrCtx.fillRect(0, 0, pw, ph);
  pgeCtx.fillStyle = '#000000';
  pgeCtx.fillRect(0, 0, pw, ph);

  const pFloors = 5;
  const pCols = 16;
  const pfh = ph / pFloors;
  const pcw = pw / pCols;
  for (let f = 0; f < pFloors; f += 1) {
    const py = ph - (f + 1) * pfh;
    pgmCtx.fillStyle = 'rgba(205, 215, 222, 0.55)';
    pgmCtx.fillRect(0, py, pw, 3);
    pgrCtx.fillStyle = 'rgb(155,155,155)';
    pgrCtx.fillRect(0, py, pw, 3);

    // 底部首层大堂暖金洗墙感最强，向上逐层自然衰减
    const floorFade = Math.pow(1 - f / pFloors, 1.15);
    for (let c = 0; c < pCols; c += 1) {
      const px = c * pcw;
      const isGround = f === 0;
      if (isGround || rngPg() < 0.62) {
        pgeCtx.fillStyle = isGround ? '#ffcf80' : rngPg() < 0.65 ? '#ffda96' : '#eef4ff';
        pgeCtx.globalAlpha = isGround
          ? 0.65 + rngPg() * 0.25
          : (0.20 + rngPg() * 0.40) * floorFade;
        pgeCtx.fillRect(px + 2, py + 5, pcw - 4, pfh - 7);
      }
    }
    pgeCtx.globalAlpha = 1;
  }

  cachedPbrSuite = {
    curtainMap: createTextureFromCanvas(mapCv, { repeatX: 3, repeatY: 1, isSRGB: true }),
    curtainRough: createTextureFromCanvas(roughCv, { repeatX: 3, repeatY: 1, isSRGB: false }),
    curtainBump: createTextureFromCanvas(bumpCv, { repeatX: 3, repeatY: 1, isSRGB: false }),
    curtainEmissive: createTextureFromCanvas(emisCv, { repeatX: 3, repeatY: 1, isSRGB: true }),
    innerMap: createTextureFromCanvas(inMapCv, { repeatX: 3, repeatY: 1, isSRGB: true }),
    innerEmissive: createTextureFromCanvas(inEmisCv, { repeatX: 3, repeatY: 1, isSRGB: true }),
    stoneMap: createTextureFromCanvas(stMapCv, { repeatX: 4, repeatY: 2, isSRGB: true }),
    stoneRough: createTextureFromCanvas(stRoughCv, { repeatX: 4, repeatY: 2, isSRGB: false }),
    stoneBump: createTextureFromCanvas(stBumpCv, { repeatX: 4, repeatY: 2, isSRGB: false }),
    podiumGlassMap: createTextureFromCanvas(pgMapCv, { repeatX: 4, repeatY: 1, isSRGB: true }),
    podiumGlassRough: createTextureFromCanvas(pgRoughCv, { repeatX: 4, repeatY: 1, isSRGB: false }),
    podiumGlassEmissive: createTextureFromCanvas(pgEmisCv, { repeatX: 4, repeatY: 1, isSRGB: true }),
  };
  return cachedPbrSuite;
}

/* -------------------------------------------------------------------------- */
/* 1. 外层 120° 连续螺旋扭转幕墙外壳（高细分 72×64，自裙楼屋面平滑起拔）         */
/* -------------------------------------------------------------------------- */

function buildTwistedShellGeo(spec) {
  const radSegs = 72;
  const heightSegs = 64;
  const yStart = 25.2; // 嵌入裙楼不透明屋面板下方 0.8 m，彻底杜绝与裙楼玻璃穿模/重影
  const maxCrown = spec.height;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let row = 0; row <= heightSegs; row += 1) {
    const v = row / heightSegs;
    for (let col = 0; col <= radSegs; col += 1) {
      const u = col / radSegs;
      const theta0 = ((col % radSegs) / radSegs) * Math.PI * 2;
      const yMax = crownTopYAt(theta0, spec);
      const y = yStart + v * (yMax - yStart);
      const rScale = radiusScaleAt(y, spec);
      const r = sectionRadius(theta0) * rScale;
      const a = theta0 + twistAt(y, spec);
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uvs.push(u, y / maxCrown);
    }
  }

  const stride = radSegs + 1;
  for (let row = 0; row < heightSegs; row += 1) {
    for (let col = 0; col < radSegs; col += 1) {
      const a = row * stride + col;
      const b = a + 1;
      const c = (row + 1) * stride + col;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/* -------------------------------------------------------------------------- */
/* 2. 实体螺旋立面肋条骨架 + V 形凹槽双侧金属立脊 + 实测 9 区外立面实体腰带环     */
/* -------------------------------------------------------------------------- */

function buildHelicalRibStrip(spec, theta0, radialOut, halfWidth, heightSegs = 48) {
  const yMax = crownTopYAt(theta0, spec) - 0.15;
  const yMin = 26.2;
  const pos = [];
  const pushQuad = (p0, p1, p2, p3) => {
    pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  };

  // 每条肋条做成向外突出的三面体棱柱（正面 + 两侧面），避免 Z-fighting 且侧光高光锐利
  const rings = [];
  for (let i = 0; i <= heightSegs; i += 1) {
    const t = i / heightSegs;
    const y = yMin + t * (yMax - yMin);
    const rBase = sectionRadius(theta0) * radiusScaleAt(y, spec);
    const a = theta0 + twistAt(y, spec);
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const tx = -sinA;
    const tz = cosA;

    const rIn = rBase + 0.08;
    const rOut = rBase + radialOut;
    rings.push({
      inL: [cosA * rIn - tx * halfWidth, y, sinA * rIn - tz * halfWidth],
      inR: [cosA * rIn + tx * halfWidth, y, sinA * rIn + tz * halfWidth],
      outL: [cosA * rOut - tx * (halfWidth * 0.72), y, sinA * rOut - tz * (halfWidth * 0.72)],
      outR: [cosA * rOut + tx * (halfWidth * 0.72), y, sinA * rOut + tz * (halfWidth * 0.72)],
    });
  }

  for (let i = 0; i < heightSegs; i += 1) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    pushQuad(r0.outL, r1.outL, r1.outR, r0.outR);
    pushQuad(r0.inL, r1.inL, r1.outL, r0.outL);
    pushQuad(r0.outR, r1.outR, r1.inR, r0.inR);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** 外立面实测加强层实体铝合金凸缘环带（紧贴外幕墙外侧凸出 0.42 m，提供真实 3D 分区光影层次） */
function buildExteriorZoneBeltGeo(spec, yCenter, bandHeight = 1.65, radialOut = 0.42) {
  const radSegs = 64;
  const rScale = radiusScaleAt(yCenter, spec);
  const twist = twistAt(yCenter, spec);
  const yBot = yCenter - bandHeight / 2;
  const yTop = yCenter + bandHeight / 2;

  const inTop = [];
  const inBot = [];
  const outTop = [];
  const outBot = [];

  for (let i = 0; i <= radSegs; i += 1) {
    const theta0 = ((i % radSegs) / radSegs) * Math.PI * 2;
    const rBase = sectionRadius(theta0) * rScale;
    const rIn = rBase + 0.04;
    const rOut = rBase + radialOut;
    const a = theta0 + twist;
    const c = Math.cos(a);
    const s = Math.sin(a);
    inTop.push([c * rIn, yTop, s * rIn]);
    inBot.push([c * rIn, yBot, s * rIn]);
    outTop.push([c * rOut, yTop, s * rOut]);
    outBot.push([c * rOut, yBot, s * rOut]);
  }

  const pos = [];
  const pushQuad = (p0, p1, p2, p3) => {
    pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  };
  for (let i = 0; i < radSegs; i += 1) {
    // 外立面
    pushQuad(outBot[i], outTop[i], outTop[i + 1], outBot[i + 1]);
    // 顶面挑檐
    pushQuad(outTop[i], inTop[i], inTop[i + 1], outTop[i + 1]);
    // 底面阴影檐
    pushQuad(inBot[i], outBot[i], outBot[i + 1], inBot[i + 1]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function buildFacadeRibsGeoms(spec) {
  const geoms = [];
  // V 形凹槽双侧加粗金属折边立脊 + 槽底压条（强雕塑感）
  geoms.push(buildHelicalRibStrip(spec, -0.22, 0.72, 0.42, 52));
  geoms.push(buildHelicalRibStrip(spec, 0.22, 0.72, 0.42, 52));
  geoms.push(buildHelicalRibStrip(spec, 0.0, 0.52, 0.34, 52));

  // 其余 12 条均布螺旋主竖梃骨架（避开 V 槽附近）
  const count = 15;
  for (let k = 1; k < count; k += 1) {
    const theta0 = (k / count) * Math.PI * 2;
    if (theta0 < 0.32 || theta0 > Math.PI * 2 - 0.32) continue;
    geoms.push(buildHelicalRibStrip(spec, theta0, 0.42, 0.25, 44));
  }

  // 实测 8 道加强层外立面实体铝合金凸缘环带（Zone 2 ~ Zone 9）
  for (const elev of spec.zoneElevations) {
    geoms.push(buildExteriorZoneBeltGeo(spec, elev, 1.65, 0.40));
  }
  return geoms;
}

/* -------------------------------------------------------------------------- */
/* 3. 顶部斜切螺旋弧形风洞塔冠（562 → 632 m）、Zone 9 百叶带与轮廓光带           */
/* -------------------------------------------------------------------------- */

function buildCrownRimAndInnerWallGeo(spec) {
  const radSegs = 72;
  const innerScale = 0.86;
  const outerWrap = 1.004; // 铝合金冠檐微包住玻璃幕墙顶边，收口干净无毛刺

  const ptsOuterTop = [];
  const ptsOuterDrop = [];
  const ptsInnerTop = [];
  const ptsInnerBot = [];

  for (let col = 0; col <= radSegs; col += 1) {
    const theta0 = ((col % radSegs) / radSegs) * Math.PI * 2;
    const y = crownTopYAt(theta0, spec);
    const rScale = radiusScaleAt(y, spec);
    const rOuter = sectionRadius(theta0) * rScale * outerWrap;
    const rInner = rOuter * innerScale;
    const a = theta0 + twistAt(y, spec);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    ptsOuterTop.push([ca * rOuter, y, sa * rOuter]);
    ptsOuterDrop.push([ca * rOuter, y - 1.35, sa * rOuter]);
    ptsInnerTop.push([ca * rInner, y, sa * rInner]);
    // 内凹风洞护墙下探至 562 m，与顶部风机/观光平台完全封闭咬合
    ptsInnerBot.push([ca * rInner, 562.0, sa * rInner]);
  }

  const pos = [];
  const pushQuad = (p0, p1, p2, p3) => {
    pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  };
  for (let i = 0; i < radSegs; i += 1) {
    // 外侧金属包边收口檐
    pushQuad(ptsOuterDrop[i], ptsOuterTop[i], ptsOuterTop[i + 1], ptsOuterDrop[i + 1]);
    // 顶部金属收边宽檐
    pushQuad(ptsOuterTop[i], ptsInnerTop[i], ptsInnerTop[i + 1], ptsOuterTop[i + 1]);
    // 顶部内壁风洞护墙（朝内）
    pushQuad(ptsInnerTop[i], ptsInnerBot[i], ptsInnerBot[i + 1], ptsInnerTop[i + 1]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Zone 9（542 → 563 m）深色内凹设备/观光百叶结构环（呼应参考图 01 鸟瞰图顶部暗带） */
function buildZone9LouverBandGeoms(spec) {
  const geoms = [];
  const radSegs = 48;
  const y0 = 543.5;
  const y1 = 562.5;
  const rScale = radiusScaleAt((y0 + y1) * 0.5, spec);
  const twist = twistAt((y0 + y1) * 0.5, spec);

  // 内凹暗色百叶背板环
  const ptsBot = [];
  const ptsTop = [];
  for (let i = 0; i <= radSegs; i += 1) {
    const theta0 = ((i % radSegs) / radSegs) * Math.PI * 2;
    const r = sectionRadius(theta0) * rScale * 0.945;
    const a = theta0 + twist;
    ptsBot.push([Math.cos(a) * r, y0, Math.sin(a) * r]);
    ptsTop.push([Math.cos(a) * r, y1, Math.sin(a) * r]);
  }
  const pos = [];
  for (let i = 0; i < radSegs; i += 1) {
    pos.push(
      ...ptsBot[i], ...ptsTop[i], ...ptsTop[i + 1],
      ...ptsBot[i], ...ptsTop[i + 1], ...ptsBot[i + 1],
    );
  }
  const backing = new THREE.BufferGeometry();
  backing.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  backing.computeVertexNormals();
  geoms.push(backing);

  // 24 道深色竖向百叶翅片，强化近景金属格栅质感
  for (let k = 0; k < 24; k += 1) {
    const theta0 = (k / 24) * Math.PI * 2;
    const r = sectionRadius(theta0) * rScale * 0.958;
    const a = theta0 + twist;
    const fin = new THREE.BoxGeometry(0.55, y1 - y0 - 0.6, 1.15);
    fin.rotateY(-a);
    fin.translate(Math.cos(a) * r, (y0 + y1) * 0.5, Math.sin(a) * r);
    geoms.push(fin);
  }
  return geoms;
}

/** 塔冠外缘细窄轮廓灯带（仅夜景/日落点亮，绝不平涂整个屋顶） */
function buildCrownGlowStripGeo(spec) {
  const radSegs = 72;
  const stripH = 1.5;
  const ptsTop = [];
  const ptsBot = [];

  for (let col = 0; col <= radSegs; col += 1) {
    const theta0 = ((col % radSegs) / radSegs) * Math.PI * 2;
    const y = crownTopYAt(theta0, spec) - 0.15;
    const rScale = radiusScaleAt(y, spec);
    const r = sectionRadius(theta0) * rScale * 1.008; // 贴于冠檐外侧 0.16 m 极细勾边
    const a = theta0 + twistAt(y, spec);
    ptsTop.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    ptsBot.push([Math.cos(a) * r, y - stripH, Math.sin(a) * r]);
  }

  const pos = [];
  for (let i = 0; i < radSegs; i += 1) {
    pos.push(
      ...ptsBot[i], ...ptsTop[i], ...ptsTop[i + 1],
      ...ptsBot[i], ...ptsTop[i + 1], ...ptsBot[i + 1],
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/* -------------------------------------------------------------------------- */
/* 4. 实测 9 区旋转圆角三角加强层环带（参考图 01 + 02 Strengthened story）     */
/* -------------------------------------------------------------------------- */

function buildStrengthenedRingGeo(spec, yCenter, thickness = 4.6) {
  const radSegs = 48;
  const rScale = radiusScaleAt(yCenter, spec);
  const twist = twistAt(yCenter, spec);
  const yBot = yCenter - thickness / 2;
  const yTop = yCenter + thickness / 2;

  const outTop = [];
  const outBot = [];
  const inTop = [];
  const inBot = [];

  for (let i = 0; i <= radSegs; i += 1) {
    const theta0 = ((i % radSegs) / radSegs) * Math.PI * 2;
    const rOut = sectionRadius(theta0) * rScale * 0.968; // 位于外幕墙内侧，零穿模
    const rIn = rScale * 0.72; // 贴合内部圆形塔身
    const a = theta0 + twist;
    const c = Math.cos(a);
    const s = Math.sin(a);
    outTop.push([c * rOut, yTop, s * rOut]);
    outBot.push([c * rOut, yBot, s * rOut]);
    inTop.push([c * rIn, yTop, s * rIn]);
    inBot.push([c * rIn, yBot, s * rIn]);
  }

  const pos = [];
  const pushQuad = (p0, p1, p2, p3) => {
    pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  };
  for (let i = 0; i < radSegs; i += 1) {
    pushQuad(outBot[i], outTop[i], outTop[i + 1], outBot[i + 1]);
    pushQuad(outTop[i], inTop[i], inTop[i + 1], outTop[i + 1]);
    pushQuad(inBot[i], outBot[i], outBot[i + 1], inBot[i + 1]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/* -------------------------------------------------------------------------- */
/* 5. 流线形圆角三角裙楼生成函数                                               */
/* -------------------------------------------------------------------------- */

function buildRoundedTriangleExtrude(baseR, height, y0, radSegs = 56, topScale = 1.0) {
  const pos = [];
  const uvs = [];
  const indices = [];

  for (let row = 0; row <= 1; row += 1) {
    const y = y0 + row * height;
    const sc = row === 0 ? 1.0 : topScale;
    for (let col = 0; col <= radSegs; col += 1) {
      const u = col / radSegs;
      const theta = ((col % radSegs) / radSegs) * Math.PI * 2;
      const r = podiumSectionRadius(theta) * baseR * sc;
      pos.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      uvs.push(u, row);
    }
  }
  const stride = radSegs + 1;
  for (let col = 0; col < radSegs; col += 1) {
    const a = col;
    const b = col + 1;
    const c = stride + col;
    const d = stride + col + 1;
    indices.push(a, c, b, b, c, d);
  }

  // 顶盖
  const centerIdx = pos.length / 3;
  pos.push(0, y0 + height, 0);
  uvs.push(0.5, 0.5);
  for (let col = 0; col < radSegs; col += 1) {
    const c = stride + col;
    const d = stride + col + 1;
    indices.push(centerIdx, d, c);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/* -------------------------------------------------------------------------- */
/* 主构建入口：createShanghaiTower                                             */
/* -------------------------------------------------------------------------- */

export function createShanghaiTower() {
  const spec = SHANGHAI_TOWER_SPEC;
  const c = spec.colors;
  const pbr = getPbrTextureSuite(spec);
  const group = new THREE.Group();
  group.name = 'ShanghaiTower';

  /* ---- 1. 外层 120° 连续螺旋扭转双层玻璃幕墙（自裙楼屋面起拔至 632.0 m） ---- */
  const outerMat = new THREE.MeshStandardMaterial({
    map: pbr ? pbr.curtainMap : null,
    roughnessMap: pbr ? pbr.curtainRough : null,
    bumpMap: pbr ? pbr.curtainBump : null,
    bumpScale: 0.34,
    emissiveMap: pbr ? pbr.curtainEmissive : null,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    color: pbr ? 0xe6f0f7 : c.glassOuter,
    roughness: 0.78, // 与 roughnessMap 相乘：玻璃 ~0.11，铝框 ~0.50
    metalness: 0.68,
    envMapIntensity: 1.38,
    transparent: true,
    opacity: 0.80,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const outerShell = new THREE.Mesh(buildTwistedShellGeo(spec), outerMat);
  outerShell.name = 'ShanghaiTowerOuterCurtain';
  outerShell.renderOrder = 2;
  group.add(outerShell);

  /* ---- 2. 实体螺旋立面肋条骨架 + V 形凹槽双侧立脊 + 实测 9 区外立面实体腰带环 ---- */
  const ribsMat = new THREE.MeshStandardMaterial({
    color: c.facadeRib,
    roughness: 0.35,
    metalness: 0.64,
    envMapIntensity: 1.08,
  });
  const ribsMesh = mergeMesh(buildFacadeRibsGeoms(spec), ribsMat, 'ShanghaiTowerFacadeRibs', false);
  group.add(ribsMesh);

  /* ---- 3. 顶部斜切螺旋弧形风洞塔冠（562 → 632 m：包边冠檐 + 内凹护墙 + 风机槽） ---- */
  const crownGeoms = [buildCrownRimAndInnerWallGeo(spec)];
  // 顶部观景与风洞中庭平台（y = 562 m，与内凹风洞护墙严丝合缝）
  const deckGeo = new THREE.CylinderGeometry(16.6, 17.2, 3.2, 36);
  deckGeo.translate(0, 562.2, 0);
  crownGeoms.push(deckGeo);
  // 顶部风力发电机立柱槽 + 环向百叶格栅（12 道竖向金属翅片）
  for (let k = 0; k < 12; k += 1) {
    const a = (k / 12) * Math.PI * 2;
    const isMajor = k % 2 === 0;
    const fin = new THREE.BoxGeometry(isMajor ? 1.35 : 0.75, isMajor ? 24 : 18, isMajor ? 3.4 : 2.2);
    fin.rotateY(-a);
    fin.translate(Math.cos(a) * 14.6, isMajor ? 575 : 573, Math.sin(a) * 14.6);
    crownGeoms.push(fin);
  }
  // 顶部环向风机保护栏环
  for (const ry of [570, 579, 587]) {
    const louverRing = new THREE.TorusGeometry(15.0, 0.42, 6, 36);
    louverRing.rotateX(Math.PI / 2);
    louverRing.translate(0, ry, 0);
    crownGeoms.push(louverRing);
  }
  const crownMat = new THREE.MeshStandardMaterial({
    color: c.crownFrame,
    roughness: 0.36,
    metalness: 0.60,
    envMapIntensity: 1.12,
    side: THREE.DoubleSide,
  });
  const crownMesh = mergeMesh(crownGeoms, crownMat, 'ShanghaiTowerCrown', false);
  group.add(crownMesh);

  /* ---- 4. Zone 9（542 → 563 m）深色内凹设备/观光百叶环带 ---- */
  const crownLouverMat = new THREE.MeshStandardMaterial({
    color: c.crownLouver,
    roughness: 0.56,
    metalness: 0.48,
    envMapIntensity: 0.65,
  });
  const crownLouverMesh = mergeMesh(
    buildZone9LouverBandGeoms(spec),
    crownLouverMat,
    'ShanghaiTowerCrownLouver',
    false,
  );
  group.add(crownLouverMesh);

  /* ---- 5. 塔冠标志性细窄轮廓光带（白昼隐藏，日落微启，夜景冰蓝勾边） ---- */
  const crownGlowMat = new THREE.MeshStandardMaterial({
    color: 0x9ce2ff,
    emissive: new THREE.Color(c.crownGlow),
    emissiveIntensity: 0,
    roughness: 0.25,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });
  const crownGlowMesh = new THREE.Mesh(buildCrownGlowStripGeo(spec), crownGlowMat);
  crownGlowMesh.name = 'ShanghaiTowerCrownGlow';
  crownGlowMesh.visible = false;
  crownGlowMesh.renderOrder = 3;
  group.add(crownGlowMesh);

  /* ---- 6. 实测 9 区逐区旋转圆角三角加强层环带（33.45 .. 542.00 m） ---- */
  const ringGeoms = [];
  for (const elev of spec.zoneElevations) {
    ringGeoms.push(buildStrengthenedRingGeo(spec, elev, 4.8));
    // 加强层外沿环向钢桁架短柱（12 根/层），透过外幕墙展现双层结构层次
    const rScale = radiusScaleAt(elev, spec);
    const twist = twistAt(elev, spec);
    for (let k = 0; k < 12; k += 1) {
      const theta0 = (k / 12) * Math.PI * 2;
      const rCol = sectionRadius(theta0) * rScale * 0.92;
      const a = theta0 + twist;
      const strut = new THREE.BoxGeometry(0.9, 6.2, 0.9);
      strut.rotateY(-a);
      strut.translate(Math.cos(a) * rCol, elev, Math.sin(a) * rCol);
      ringGeoms.push(strut);
    }
  }
  const atriumRingMat = new THREE.MeshStandardMaterial({
    color: c.atriumRing,
    roughness: 0.44,
    metalness: 0.44,
    envMapIntensity: 0.9,
  });
  const ringMesh = mergeMesh(ringGeoms, atriumRingMat, 'ShanghaiTowerAtriumRings', false);
  group.add(ringMesh);

  /* ---- 7. 双层皮内部圆形分段收进塔身（全高连续 UV，透显双层纵深与随机办公窗灯） ---- */
  const innerTowerGeoms = [];
  const innerZones = [25.0, ...spec.zoneElevations, 560.0];
  const innerMaxH = 560.0;
  for (let i = 0; i < innerZones.length - 1; i += 1) {
    const y0 = innerZones[i];
    const y1 = innerZones[i + 1];
    const h = y1 - y0;
    const rBot = radiusScaleAt(y0, spec) * 0.74;
    const rTop = radiusScaleAt(y1, spec) * 0.74;
    const seg = new THREE.CylinderGeometry(rTop, rBot, h, 32, 1, false);
    // 将每段圆筒的 V 坐标按真实标高连续映射至 [y0/560, y1/560]，杜绝层高拉伸
    const uvAttr = seg.getAttribute('uv');
    const v0 = y0 / innerMaxH;
    const v1 = y1 / innerMaxH;
    for (let j = 0; j < uvAttr.count; j += 1) {
      const localV = uvAttr.getY(j);
      uvAttr.setY(j, v0 + localV * (v1 - v0));
    }
    seg.translate(0, y0 + h / 2, 0);
    innerTowerGeoms.push(seg);
  }
  const innerTowerMat = new THREE.MeshStandardMaterial({
    map: pbr ? pbr.innerMap : null,
    emissiveMap: pbr ? pbr.innerEmissive : null,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    color: pbr ? 0xd8e4ee : c.innerTower,
    roughness: 0.46,
    metalness: 0.28,
    envMapIntensity: 0.55,
  });
  const innerTowerMesh = mergeMesh(innerTowerGeoms, innerTowerMat, 'ShanghaiTowerInnerTower', true);
  group.add(innerTowerMesh);

  /* ---- 8. 8 根径向巨型结构柱 + 8 层径向伸臂桁架 + 中央阶梯式混凝土核心筒（参考图 02） ---- */
  const megaGeoms = [];
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let i = 0; i < spec.zoneElevations.length; i += 1) {
      const y0 = i === 0 ? 25.0 : spec.zoneElevations[i - 1];
      const y1 = spec.zoneElevations[i];
      const h = y1 - y0;
      const rMid = radiusScaleAt((y0 + y1) * 0.5, spec) * 0.80;
      const colW = Math.max(1.2, 2.5 - i * 0.16);
      const col = new THREE.BoxGeometry(colW, h, colW * 1.35);
      col.rotateY(-a);
      col.translate(ca * rMid, y0 + h / 2, sa * rMid);
      megaGeoms.push(col);

      // 加强层径向伸臂桁架臂（连接内筒与巨型结构柱，呼应参考图 02 Mega frame）
      const rZone = radiusScaleAt(y1, spec);
      const armLen = rZone * 0.26;
      const armR = rZone * 0.72;
      const outrigger = new THREE.BoxGeometry(armLen, 3.8, 1.3);
      outrigger.rotateY(-a);
      outrigger.translate(ca * armR, y1, sa * armR);
      megaGeoms.push(outrigger);
    }
  }
  // 中央阶梯式核心筒顶部设备舱（560 → 586 m）
  const coreCapLower = new THREE.BoxGeometry(15.6, 15.5, 15.6);
  coreCapLower.translate(0, 567.8, 0);
  megaGeoms.push(coreCapLower);
  const coreCapUpper = new THREE.BoxGeometry(11.2, 11.0, 11.2);
  coreCapUpper.translate(0, 581.0, 0);
  megaGeoms.push(coreCapUpper);

  const megaMat = new THREE.MeshStandardMaterial({
    color: c.coreConcrete,
    roughness: 0.62,
    metalness: 0.22,
    envMapIntensity: 0.45,
  });
  const megaMesh = mergeMesh(megaGeoms, megaMat, 'ShanghaiTowerMegaFrame', false);
  group.add(megaMesh);

  /* ---- 9. 底部流线形圆角三角裙楼：花岗岩台座 + 五层外挑檐口 + 主入口雨棚（严格约束 82×82 m 内） ---- */
  const podiumStoneGeoms = [];
  // 底层圆角三角石材台座（最大外径 37.4 * 1.075 = 40.21 m < 40.5 m）
  podiumStoneGeoms.push(buildRoundedTriangleExtrude(37.4, 1.8, 0.0, 56, 0.994));
  // 阶梯状过渡基座
  podiumStoneGeoms.push(buildRoundedTriangleExtrude(36.7, 0.8, 1.8, 56, 0.996));
  // 五层水平外挑金属/石材檐口（在玻璃幕墙 r=36.0 外挑 0.85 m，形成清晰前后阴影层次）
  for (const ry of [8.0, 13.6, 19.2, 24.8]) {
    podiumStoneGeoms.push(buildRoundedTriangleExtrude(36.85, 0.78, ry, 56, 0.997));
  }
  // 顶部女儿墙冠檐与裙楼屋面板（y = 25.4 → 26.4 m，主塔外壳自此平顺拔出）
  podiumStoneGeoms.push(buildRoundedTriangleExtrude(36.6, 1.0, 25.4, 56, 0.992));

  // 主入口外挑流线雨棚（位于 +Z 平直侧，podium 玻璃在 z = 36.0 m，雨棚前缘 z = 40.25 m < 40.5 m）
  const canopyDeck = new THREE.BoxGeometry(22.0, 0.95, 5.2);
  canopyDeck.translate(0, 8.35, 37.65);
  podiumStoneGeoms.push(canopyDeck);
  const canopyFascia = new THREE.BoxGeometry(22.6, 0.38, 5.5);
  canopyFascia.translate(0, 8.95, 37.65);
  podiumStoneGeoms.push(canopyFascia);
  // 入口雨棚 4 根结构圆柱
  for (const sx of [-9.4, -4.0, 4.0, 9.4]) {
    const col = new THREE.CylinderGeometry(0.42, 0.48, 8.35, 10, 1);
    col.translate(sx, 4.175, 39.55);
    podiumStoneGeoms.push(col);
  }
  // 入口宽大花岗岩踏步（前缘 z = 40.25 m < 40.5 m）
  for (let s = 0; s < 3; s += 1) {
    const step = new THREE.BoxGeometry(20.6 + s * 1.1, 0.32, 1.3);
    step.translate(0, 0.16 + (2 - s) * 0.32, 38.2 + s * 0.68);
    podiumStoneGeoms.push(step);
  }

  const podiumStoneMat = new THREE.MeshStandardMaterial({
    map: pbr ? pbr.stoneMap : null,
    roughnessMap: pbr ? pbr.stoneRough : null,
    bumpMap: pbr ? pbr.stoneBump : null,
    bumpScale: 0.18,
    color: pbr ? 0xdad6ce : c.podiumStone,
    roughness: 0.88,
    metalness: 0.08,
    envMapIntensity: 0.55,
  });
  group.add(mergeMesh(podiumStoneGeoms, podiumStoneMat, 'ShanghaiTowerPodiumStone', true));

  /* ---- 10. 五层内凹流线形玻璃幕墙裙楼（r = 36.0，与主塔 35.2 m 外壳全程零穿插） ---- */
  const podiumGlassGeoms = [buildRoundedTriangleExtrude(36.0, 22.8, 2.6, 56, 0.99)];
  const podiumGlassMat = new THREE.MeshStandardMaterial({
    map: pbr ? pbr.podiumGlassMap : null,
    roughnessMap: pbr ? pbr.podiumGlassRough : null,
    emissiveMap: pbr ? pbr.podiumGlassEmissive : null,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    color: pbr ? 0xd2e4f0 : c.podiumGlass,
    roughness: 0.72,
    metalness: 0.65,
    envMapIntensity: 1.18,
  });
  group.add(mergeMesh(podiumGlassGeoms, podiumGlassMat, 'ShanghaiTowerPodiumGlass', true));

  /* ---- 11. InstancedMesh 实体裙楼竖向窗梃骨架（48 根环向立梃，零纸盒感） ---- */
  const mullionCount = 48;
  const mullionGeo = new THREE.BoxGeometry(0.40, 22.8, 0.72);
  const mullionMat = new THREE.MeshStandardMaterial({
    color: c.podiumMullion,
    roughness: 0.36,
    metalness: 0.60,
    envMapIntensity: 0.92,
  });
  const mullionsInst = new THREE.InstancedMesh(mullionGeo, mullionMat, mullionCount);
  mullionsInst.name = 'ShanghaiTowerPodiumMullions';
  const dummy = new THREE.Object3D();
  for (let i = 0; i < mullionCount; i += 1) {
    const theta = (i / mullionCount) * Math.PI * 2;
    const r = podiumSectionRadius(theta) * 36.18;
    dummy.position.set(Math.cos(theta) * r, 2.6 + 11.4, Math.sin(theta) * r);
    dummy.rotation.set(0, -theta + Math.PI / 2, 0);
    dummy.updateMatrix();
    mullionsInst.setMatrixAt(i, dummy.matrix);
  }
  mullionsInst.instanceMatrix.needsUpdate = true;
  group.add(mullionsInst);

  /* ------------------------------------------------------------------------ */
  /* 统一外观三态切换接口：updateLightingMode('day' | 'sunset' | 'night')      */
  /* ------------------------------------------------------------------------ */

  const WHITE = new THREE.Color(0xffffff);
  const BLACK = new THREE.Color(0x000000);
  const SUNSET_WARM = new THREE.Color(0xffe0b2);
  const CROWN_NIGHT = new THREE.Color(c.crownGlow);
  const CROWN_SUNSET = new THREE.Color(0xa6ddff);

  function updateLightingMode(mode) {
    const isNight = mode === 'night';
    const isSunset = mode === 'sunset';

    // 1. 外层螺旋玻璃幕墙：白昼通透高反射，夜景压低环境反射并点亮随机窗格 + 螺旋微光 + 顶部 LED 格栅光幕
    outerMat.envMapIntensity = isNight ? 0.34 : isSunset ? 1.18 : 1.38;
    outerMat.opacity = isNight ? 0.85 : isSunset ? 0.82 : 0.80;
    if (isNight) {
      outerMat.emissive.copy(WHITE);
      outerMat.emissiveIntensity = 1.08;
    } else if (isSunset) {
      outerMat.emissive.copy(SUNSET_WARM);
      outerMat.emissiveIntensity = 0.24;
    } else {
      outerMat.emissive.copy(BLACK);
      outerMat.emissiveIntensity = 0;
    }

    // 2. 双层皮内塔身：仅通过 emissiveMap 点亮随机办公楼层窗格
    innerTowerMat.envMapIntensity = isNight ? 0.20 : isSunset ? 0.45 : 0.55;
    if (isNight) {
      innerTowerMat.emissive.copy(WHITE);
      innerTowerMat.emissiveIntensity = 0.88;
    } else if (isSunset) {
      innerTowerMat.emissive.copy(SUNSET_WARM);
      innerTowerMat.emissiveIntensity = 0.24;
    } else {
      innerTowerMat.emissive.copy(BLACK);
      innerTowerMat.emissiveIntensity = 0;
    }

    // 3. 顶部标志性细窄轮廓光带（严禁平涂整个屋顶与冠檐，仅勾边光带点亮）
    crownGlowMesh.visible = isNight || isSunset;
    if (isNight) {
      crownGlowMat.emissive.copy(CROWN_NIGHT);
      crownGlowMat.emissiveIntensity = 1.34;
    } else if (isSunset) {
      crownGlowMat.emissive.copy(CROWN_SUNSET);
      crownGlowMat.emissiveIntensity = 0.36;
    } else {
      crownGlowMat.emissive.copy(BLACK);
      crownGlowMat.emissiveIntensity = 0;
    }

    // 4. 金属骨架、冠檐、Zone 9 百叶、加强层、巨型柱与石材基座：严格零自发光，仅调环境反射强度
    ribsMat.envMapIntensity = isNight ? 0.30 : isSunset ? 0.94 : 1.08;
    crownMat.envMapIntensity = isNight ? 0.32 : isSunset ? 0.96 : 1.12;
    crownLouverMat.envMapIntensity = isNight ? 0.22 : isSunset ? 0.55 : 0.65;
    atriumRingMat.envMapIntensity = isNight ? 0.28 : isSunset ? 0.78 : 0.90;
    megaMat.envMapIntensity = isNight ? 0.18 : 0.45;
    podiumStoneMat.envMapIntensity = isNight ? 0.18 : isSunset ? 0.48 : 0.55;
    mullionMat.envMapIntensity = isNight ? 0.28 : isSunset ? 0.80 : 0.92;

    // 5. 五层裙楼玻璃幕墙：夜景自下而上渐变暖金大堂光透出
    podiumGlassMat.envMapIntensity = isNight ? 0.30 : isSunset ? 0.96 : 1.18;
    if (isNight) {
      podiumGlassMat.emissive.copy(WHITE);
      podiumGlassMat.emissiveIntensity = 0.86;
    } else if (isSunset) {
      podiumGlassMat.emissive.copy(SUNSET_WARM);
      podiumGlassMat.emissiveIntensity = 0.26;
    } else {
      podiumGlassMat.emissive.copy(BLACK);
      podiumGlassMat.emissiveIntensity = 0;
    }
  }

  group.userData.updateLightingMode = updateLightingMode;
  group.updateLightingMode = updateLightingMode;

  return group;
}
