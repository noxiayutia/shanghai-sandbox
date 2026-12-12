/**
 * 上海环球金融中心（SWFC，492 m）—— 双弧面收分 + 真镂空倒梯形风洞精模
 * ===========================================================================
 * 建筑特征：
 *   · 总高 492 m，底层 58 × 58 m 方形平面，最低点 y = 0
 *   · 沿高度由两道对角大圆弧斜面切削收敛至顶部 54 × 8 m 刀刃轮廓
 *   · y = 415 → 465 m 之间由左右独立翼墙 + 顶部观光连桥构造「真实穿透镂空」
 *     的倒梯形开瓶器风洞（正/背面完全通透可见天空，零遮挡）
 *   · 局部 +Z 为风洞正立面（沙盘 yawDeg = -90 时面朝外滩，跨江一眼可穿透风洞）
 *   · 冷银蓝幕墙分格 Canvas 贴图 + 底部商业裙楼，按材质合并至 6 个 mesh（≤ 10）
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SWFC_SPEC = {
  width: 58,
  depth: 58,
  height: 492,
  holeBottomY: 415,
  holeTopY: 465,
  podiumHeight: 22,
  built: 2008,
  colors: {
    curtain: 0x5c798d,
    frameSteel: 0xaab9c4,
    skywalkGlow: 0xdff2ff,
    podiumStone: 0x9fa5a8,
    podiumGlass: 0x4e6778,
    darkRoof: 0x2f363c,
  },
};

function normalizeGeo(raw, keepUv = false) {
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!keepUv && g.getAttribute('uv')) g.deleteAttribute('uv');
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
/* 冷银蓝斜交幕墙 Canvas 贴图                                                  */
/* -------------------------------------------------------------------------- */

let swfcTex = null;
function getSwfcTexture() {
  if (typeof document === 'undefined') return null;
  if (swfcTex) return swfcTex;

  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 冷钢蓝灰斜交幕墙底色渐变（白昼棱角分明、拒绝发白）
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#7e9aaf');
  grad.addColorStop(0.55, '#557388');
  grad.addColorStop(1, '#3b5569');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 水平楼层幕墙带
  for (let y = 0; y < h; y += 8) {
    ctx.fillStyle = y % 64 === 0 ? 'rgba(202, 218, 230, 0.5)' : 'rgba(26, 40, 52, 0.36)';
    ctx.fillRect(0, y, w, y % 64 === 0 ? 3 : 1.5);
  }
  // 竖向幕墙龙骨
  ctx.fillStyle = 'rgba(188, 208, 224, 0.24)';
  for (let x = 0; x < w; x += 12) {
    ctx.fillRect(x, 0, 1.5, h);
  }

  swfcTex = new THREE.CanvasTexture(canvas);
  swfcTex.wrapS = THREE.RepeatWrapping;
  swfcTex.wrapT = THREE.RepeatWrapping;
  swfcTex.colorSpace = THREE.SRGBColorSpace;
  swfcTex.anisotropy = 4;
  return swfcTex;
}

/* -------------------------------------------------------------------------- */
/* 截面轮廓函数：由方形底面经双弧斜切收敛至顶部刀刃                            */
/* -------------------------------------------------------------------------- */

/**
 * 返回高度 y 处的外包轮廓参数：
 *   - hx: X 向半宽（底部 29 m → 顶部 26.8 m，保持挺拔刀刃面宽）
 *   - hz: Z 向半厚（底部 29 m → 顶部 3.8 m，双弧面斜切收薄）
 *   - chamferX / chamferZ: 前后对角切角折点，形成标志性大圆弧斜切脊线
 */
function profileAt(y, H) {
  const t = Math.max(0, Math.min(1, y / H));
  const hx = 29.0 - 2.2 * Math.pow(t, 1.15);
  // 双弧面平滑收分（中下部厚实、上部迅速收薄为刀刃）
  const hz = 29.0 * (1 - 0.87 * Math.pow(t, 1.08));
  // 切角随高度展开，中段呈现优雅的六边形双弧面过渡
  const arc = Math.sin(t * Math.PI);
  const cx = hx * (1 - 0.16 * arc);
  const cz = hz * (1 - 0.12 * arc);
  return { hx, hz, cx, cz };
}

/** 给定高度 y，返回闭合的 8 顶点顺/逆时针截面环（用于主体与顶桥放样） */
function fullRingAt(y, H) {
  const { hx, hz, cx, cz } = profileAt(y, H);
  // 按 +X → +Z → -X → -Z 逆时针排列（从 +Y 向下看为逆时针，放样法线朝外）
  return [
    [cx, y, hz],
    [-cx, y, hz],
    [-hx, y, cz],
    [-hx, y, -cz],
    [-cx, y, -hz],
    [cx, y, -hz],
    [hx, y, -cz],
    [hx, y, cz],
  ];
}

/** 通用放样棱柱（rings 为高度递增的闭合点环数组，含顶底封口） */
function loftClosedRings(rings, totalH, capBottom = true, capTop = true) {
  const pos = [];
  const uvs = [];
  const n = rings[0].length;

  const pushTri = (a, b, c, uva, uvb, uvc) => {
    pos.push(...a, ...b, ...c);
    uvs.push(...uva, ...uvb, ...uvc);
  };

  for (let r = 0; r < rings.length - 1; r += 1) {
    const bot = rings[r];
    const top = rings[r + 1];
    const v0 = (bot[0][1] / totalH) * 2.5;
    const v1 = (top[0][1] / totalH) * 2.5;
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const u0 = (i / n) * 2;
      const u1 = ((i + 1) / n) * 2;
      // 外侧面（确保法线朝外）
      pushTri(bot[i], top[i], bot[j], [u0, v0], [u0, v1], [u1, v0]);
      pushTri(bot[j], top[i], top[j], [u1, v0], [u0, v1], [u1, v1]);
    }
  }

  const capRing = (ring, upward) => {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const p of ring) {
      cx += p[0];
      cy += p[1];
      cz += p[2];
    }
    const center = [cx / n, cy / n, cz / n];
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      if (upward) {
        pushTri(center, ring[j], ring[i], [0.5, 0.5], [0, 0], [1, 0]);
      } else {
        pushTri(center, ring[i], ring[j], [0.5, 0.5], [0, 0], [1, 0]);
      }
    }
  };

  if (capBottom) capRing(rings[0], false);
  if (capTop) capRing(rings[rings.length - 1], true);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/** 构造风洞单侧翼墙截面（side = -1 左翼，+1 右翼；中间完全留空穿透！） */
function wingRingAt(y, H, side, holeHalfX) {
  const { hx, hz } = profileAt(y, H);
  const xOuter = side * hx;
  const xInner = side * holeHalfX;
  const xMin = Math.min(xOuter, xInner);
  const xMax = Math.max(xOuter, xInner);
  return [
    [xMax, y, hz],
    [xMin, y, hz],
    [xMin, y, -hz],
    [xMax, y, -hz],
  ];
}

export function createSwfc() {
  const spec = SWFC_SPEC;
  const H = spec.height; // 492
  const yBotHole = spec.holeBottomY; // 415
  const yTopHole = spec.holeTopY; // 465
  const c = spec.colors;

  const group = new THREE.Group();
  group.name = 'SWFC';

  const curtainGeoms = [];
  const steelFrameGeoms = [];
  const apertureRimGeoms = [];
  const glowGeoms = [];
  const podiumStoneGeoms = [];
  const podiumGlassGeoms = [];

  /* ---- 1. 主塔身（y = 0 → 415 m，双弧面收分放样） ---- */
  const lowerRings = [];
  const lowerSteps = 18;
  for (let i = 0; i <= lowerSteps; i += 1) {
    const y = (yBotHole * i) / lowerSteps;
    lowerRings.push(fullRingAt(y, H));
  }
  curtainGeoms.push(loftClosedRings(lowerRings, H, true, true));

  /* ---- 2. 真镂空倒梯形风洞段（y = 415 → 465 m，左右完全独立翼墙） ---- */
  // 倒梯形：底宽 26 m（half = 13 m），顶宽 35 m（half = 17.5 m）
  const holeHalfAt = (y) => {
    const k = (y - yBotHole) / (yTopHole - yBotHole);
    return 13.0 + 4.5 * k;
  };
  for (const side of [-1, 1]) {
    const wRings = [];
    for (let i = 0; i <= 5; i += 1) {
      const y = yBotHole + ((yTopHole - yBotHole) * i) / 5;
      wRings.push(wingRingAt(y, H, side, holeHalfAt(y)));
    }
    curtainGeoms.push(loftClosedRings(wRings, H, true, true));
  }

  /* ---- 3. 顶部观光连桥（y = 465 → 492 m，贯通左右翼墙，精准达 492 m） ---- */
  const bridgeRings = [];
  for (let i = 0; i <= 4; i += 1) {
    const y = yTopHole + ((H - yTopHole) * i) / 4;
    bridgeRings.push(fullRingAt(y, H));
  }
  curtainGeoms.push(loftClosedRings(bridgeRings, H, true, true));

  /* ---- 4. 风洞倒梯形“开瓶器”独立白色轮廓泛光框 + 100 层观光天桥发光带 ---- */
  const botProf = profileAt(yBotHole, H);
  const topProf = profileAt(yTopHole, H);
  const botBeam = new THREE.BoxGeometry(27.0, 2.0, botProf.hz * 2 + 0.7);
  botBeam.translate(0, yBotHole + 1.0, 0);
  apertureRimGeoms.push(botBeam);

  const topBeam = new THREE.BoxGeometry(36.0, 2.0, topProf.hz * 2 + 0.7);
  topBeam.translate(0, yTopHole - 1.0, 0);
  apertureRimGeoms.push(topBeam);

  // 倒梯形左右两道斜内框（沿 x = ±(13.0 -> 17.5), y = 415 -> 465 精准倾斜）
  const holeH = yTopHole - yBotHole;
  const dxSlope = 4.5;
  const sideLen = Math.hypot(dxSlope, holeH);
  const tiltAngle = Math.atan2(dxSlope, holeH);
  const midHoleY = (yBotHole + yTopHole) / 2;
  const midProf = profileAt(midHoleY, H);
  for (const side of [-1, 1]) {
    const sideBar = new THREE.BoxGeometry(1.65, sideLen, midProf.hz * 2 + 0.75);
    sideBar.rotateZ(-side * tiltAngle);
    sideBar.translate(side * 15.25, midHoleY, 0);
    apertureRimGeoms.push(sideBar);
  }

  // 100 层观光天桥水平亮玻璃带（y = 474 m）
  const obsProf = profileAt(474, H);
  const obsStrip = new THREE.BoxGeometry(obsProf.hx * 2 + 0.35, 5.2, obsProf.hz * 2 + 0.35);
  obsStrip.translate(0, 474, 0);
  glowGeoms.push(obsStrip);

  // 塔身沿双弧面外缘的银白金属脊线（增强立体折面辨识度）
  for (const side of [-1, 1]) {
    const ridge = new THREE.BoxGeometry(1.1, yBotHole, 1.1);
    ridge.translate(side * 27.6, yBotHole / 2, 0);
    steelFrameGeoms.push(ridge);
  }

  // 避难层金属腰带环（每 ~95 m 一道）
  for (const ry of [96, 192, 288, 384]) {
    const p = profileAt(ry, H);
    const belt = new THREE.BoxGeometry(p.hx * 2 + 0.4, 2.4, p.hz * 2 + 0.4);
    belt.translate(0, ry, 0);
    steelFrameGeoms.push(belt);
  }

  /* ---- 5. 底部基座与裙楼（落地 y = 0，约束于 58 × 58 m 内） ---- */
  const plinth = new THREE.BoxGeometry(57.8, 3.0, 57.8);
  plinth.translate(0, 1.5, 0);
  podiumStoneGeoms.push(plinth);

  const podGlass = new THREE.BoxGeometry(56.4, spec.podiumHeight - 3.0, 56.4);
  podGlass.translate(0, 3.0 + (spec.podiumHeight - 3.0) / 2, 0);
  podiumGlassGeoms.push(podGlass);

  const podEave = new THREE.BoxGeometry(57.6, 1.2, 57.6);
  podEave.translate(0, spec.podiumHeight + 0.4, 0);
  podiumStoneGeoms.push(podEave);

  /* ---- 合并材质网格（5 个 mesh ≤ 10） ---- */
  const tex = getSwfcTexture();
  const meshes = [
    mergeMesh(
      curtainGeoms,
      new THREE.MeshStandardMaterial({
        map: tex,
        color: tex ? 0xffffff : c.curtain,
        roughness: 0.32,
        metalness: 0.24,
      }),
      'SwfcCurtainWall',
      true,
    ),
    mergeMesh(
      steelFrameGeoms,
      new THREE.MeshStandardMaterial({ color: c.frameSteel, roughness: 0.4, metalness: 0.26 }),
      'SwfcSteelTrim',
    ),
    mergeMesh(
      apertureRimGeoms,
      new THREE.MeshStandardMaterial({
        color: 0xdce6ee,
        roughness: 0.34,
        metalness: 0.32,
      }),
      'SwfcApertureRim',
    ),
    mergeMesh(
      glowGeoms,
      new THREE.MeshStandardMaterial({
        color: c.skywalkGlow,
        emissive: 0x99c8e8,
        emissiveIntensity: 0.08,
        roughness: 0.25,
        metalness: 0.15,
      }),
      'SwfcObservatoryStrip',
    ),
    mergeMesh(
      podiumStoneGeoms,
      new THREE.MeshStandardMaterial({ color: c.podiumStone, roughness: 0.8, metalness: 0.06 }),
      'SwfcPodiumStone',
    ),
    mergeMesh(
      podiumGlassGeoms,
      new THREE.MeshStandardMaterial({ color: c.podiumGlass, roughness: 0.35, metalness: 0.2 }),
      'SwfcPodiumGlass',
    ),
  ];

  for (const m of meshes) if (m) group.add(m);
  return group;
}
