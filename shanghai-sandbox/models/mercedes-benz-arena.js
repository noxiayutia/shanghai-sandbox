/**
 * 梅赛德斯-奔驰文化中心（原 2010 世博演艺中心） —— 精修 3D 模型与程序化 PBR 材质套件
 * ===========================================================================
 * 1 世界单位 = 1 米，+Y 向上，正面 +Z（面向世博大道与中华艺术宫），最低点 y = 0。
 *
 * 严格锁死空间边界：
 *   - 坐标/朝向由 config/bund-layout.js 控制（at: [390, 5400], yawDeg: 0）
 *   - 总高 35.0 m（roofTopCenter = 35.0，与 layout height: 35.1 一致）
 *   - 占地范围严格落在 X ∈ [-150, 150]、Z ∈ [-64, 170]（匹配 footprint 300×235, padOffset [0, 53]）
 *
 * 参照多视图（01_高空俯视航拍 / 02_广场正立面平视 / 03_仰视腹面与雨棚）精修要点：
 *   1. 飞碟状双曲面透镜屋盖 + 三层檐口（银白顶唇 / 深色全景环形观景玻璃带 / 菱形金属板腹面）
 *   2. 屋面放射+同心金属板缝 + 腹面菱形斜交三角金属板分格 + 屋面/腹面 InstancedMesh 采光孔与亮环
 *   3. 弧形悬挑白色钢拱肋玻璃雨棚（主入口 + 东侧迎宾翼棚）与玻璃门厅立挺
 *   4. 大幅内收的连续环形深色玻璃幕墙 + 顶部深色阴影凹槽 + 8 根倒锥形斜柱与两级六边形承台
 *   5. 覆土草坡、中央 36 m 大台阶、两侧 12 级斜坡台阶、下沉采光庭院、放射状圆形玻璃穹顶与花岗岩铺装广场
 *   6. 檐口双面立体标识（+Z 英文 / -Z 中文）+ 草坡前立体标牌 + 完整白昼/黄金日落/璀璨夜景三态切换
 */

import * as THREE from 'three';
import { mergeGroupByMaterial } from './merge-by-material.js';

export const MERCEDES_ARENA_SPEC = {
  roofRX: 92,
  roofRZ: 62,
  roofTopCenter: 35,
  roofTopDrop: 5,
  roofBottomCenter: 15,
  roofBottomRise: 4.5,
  edgeT: 0.96,
  chamferTop: 2.5,
  chamferBottom: 1.8,
  bodyRatio: 0.72,
  glassThick: 1.6,
  glassBottom: 5,
  glassTop: 15,
  shadowOutT: 0.765,
  shadowInT: 0.7,
  shadowDrop: 1,
  entranceGap: 0.5,
  passageHalfW: 13,
  passageZ0: -40,
  passageZ1: 36,
  passageH: 9,
  platformY: 5,
  plazaW: 300,
  plazaD: 120,
  plazaZ: 110,
  stairSteps: 8,
  stairRise: 0.575,
  stairRun: 3,
  stairW: 36,
  stairZ0: 95,
  platformZ0: 36,
  recessZ: 48,
  slopeSteps: 12,
  strutCount: 8,
  strutBottomT: 0.99,
  strutTopT: 0.82,
  strutTopR: 5.4,
  strutBottomR: 3.0,
  footingR: 7.0,
  footingH: 2.2,
  shoeR: 3.6,
  shoeH: 3.0,
  canopyRibs: 11,
  canopyHalfW: 17.5,
  canopyZ0: 51,
  canopyZ1: 35.5,
  canopyTop: 13.4,
};

/* -------------------------------------------------------------------------- */
/* 工具函数：安全离屏画布、确定性随机、轮廓曲面采样                               */
/* -------------------------------------------------------------------------- */

function createSafeCanvas(w, h) {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  const noop = () => {};
  const grad = { addColorStop: noop };
  return {
    width: w,
    height: h,
    getContext: () => ({
      clearRect: noop,
      fillRect: noop,
      strokeRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      ellipse: noop,
      fill: noop,
      stroke: noop,
      fillText: noop,
      strokeText: noop,
      save: noop,
      restore: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      measureText: () => ({ width: 0 }),
    }),
  };
}

function makeTexture(w, h, drawFn, { srgb = true, repeat = [1, 1], clampT = false } = {}) {
  const canvas = createSafeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function contourScale(angle) {
  return 1 - 0.03 * Math.sin(angle) + 0.015 * Math.cos(2 * angle) - 0.01 * Math.sin(3 * angle);
}

function roofTopY(t) {
  return MERCEDES_ARENA_SPEC.roofTopCenter - MERCEDES_ARENA_SPEC.roofTopDrop * t * t;
}

function roofBottomY(t) {
  return MERCEDES_ARENA_SPEC.roofBottomCenter + MERCEDES_ARENA_SPEC.roofBottomRise * t * t;
}

function ellipsePoint(angle, t, mul = 1) {
  const r = contourScale(angle) * t * mul;
  return new THREE.Vector3(
    MERCEDES_ARENA_SPEC.roofRX * r * Math.cos(angle),
    0,
    MERCEDES_ARENA_SPEC.roofRZ * r * Math.sin(angle),
  );
}

function makeIndexedGeometry(positions, uvs, indices) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (uvs) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  } else {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* -------------------------------------------------------------------------- */
/* 程序化 PBR 材质套件（零外部图片依赖）                                         */
/* -------------------------------------------------------------------------- */

function createRoofShellTextures() {
  const rng = mulberry32(201001);
  // 极坐标展开：u = 方位角 [0, 1]（绕屋面一圈），v = 径向 [0, 1]（中心→外缘）
  const map = makeTexture(
    1024,
    1024,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#e3e6e4');
      grad.addColorStop(0.65, '#d8dddc');
      grad.addColorStop(1, '#cfd5d4');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 同心环带 + 细密铝板微色差
      const rings = 22;
      const cols = 48;
      const rh = h / rings;
      const cw = w / cols;
      for (let r = 0; r < rings; r += 1) {
        const y = r * rh;
        for (let c = 0; c < cols; c += 1) {
          const delta = Math.round((rng() - 0.5) * 12);
          ctx.fillStyle = `rgb(${216 + delta},${220 + delta},${219 + delta})`;
          ctx.fillRect(c * cw + 1, y + 1, cw - 2, rh - 2);
        }
      }

      // 细密板缝
      ctx.strokeStyle = 'rgba(116, 124, 128, 0.42)';
      ctx.lineWidth = 1.2;
      for (let r = 1; r < rings; r += 1) {
        ctx.beginPath();
        ctx.moveTo(0, r * rh);
        ctx.lineTo(w, r * rh);
        ctx.stroke();
      }
      for (let c = 0; c < cols; c += 1) {
        ctx.beginPath();
        ctx.moveTo(c * cw, 0);
        ctx.lineTo(c * cw, h);
        ctx.stroke();
      }

      // 4 条标志性主放射分区深缝（航拍图可见 4 扇区）
      ctx.strokeStyle = 'rgba(84, 92, 98, 0.72)';
      ctx.lineWidth = 3.2;
      for (let s = 0; s < 4; s += 1) {
        const sx = ((s + 0.5) / 4) * w;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
        ctx.stroke();
      }
    },
    { srgb: true, clampT: true },
  );

  const roughnessMap = makeTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#6c6c6c'; // 约 0.42 金属铝板光滑度
      ctx.fillRect(0, 0, w, h);
      const rings = 22;
      const cols = 48;
      const rh = h / rings;
      const cw = w / cols;
      for (let r = 0; r < rings; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const v = 98 + Math.round(rng() * 28);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(c * cw + 1, r * rh + 1, cw - 2, rh - 2);
        }
      }
      ctx.strokeStyle = '#c8c8c8'; // 拼缝处粗糙
      ctx.lineWidth = 1.5;
      for (let r = 1; r < rings; r += 1) {
        ctx.beginPath();
        ctx.moveTo(0, r * rh);
        ctx.lineTo(w, r * rh);
        ctx.stroke();
      }
      for (let c = 0; c < cols; c += 1) {
        ctx.beginPath();
        ctx.moveTo(c * cw, 0);
        ctx.lineTo(c * cw, h);
        ctx.stroke();
      }
    },
    { srgb: false, clampT: true },
  );

  const bumpMap = makeTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#c8c8c8';
      ctx.fillRect(0, 0, w, h);
      const rings = 22;
      const cols = 48;
      const rh = h / rings;
      const cw = w / cols;
      ctx.strokeStyle = '#404040';
      ctx.lineWidth = 1.5;
      for (let r = 1; r < rings; r += 1) {
        ctx.beginPath();
        ctx.moveTo(0, r * rh);
        ctx.lineTo(w, r * rh);
        ctx.stroke();
      }
      for (let c = 0; c < cols; c += 1) {
        ctx.beginPath();
        ctx.moveTo(c * cw, 0);
        ctx.lineTo(c * cw, h);
        ctx.stroke();
      }
    },
    { srgb: false, clampT: true },
  );

  return { map, roughnessMap, bumpMap };
}

function createSoffitDiamondTextures() {
  const rng = mulberry32(201002);
  // 仰视腹面：实拍图 02 / 03 中极具辨识度的斜交菱形/三角铝板网格 + 散点小孔
  const map = makeTexture(
    1024,
    512,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#9ea5a8');
      grad.addColorStop(0.55, '#b8bfc0');
      grad.addColorStop(1, '#cdd3d2');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 细微金属板斑驳
      const stepX = 32;
      const stepY = 32;
      for (let y = 0; y < h; y += stepY) {
        for (let x = 0; x < w; x += stepX) {
          const d = Math.round((rng() - 0.5) * 14);
          ctx.fillStyle = `rgba(${186 + d},${192 + d},${193 + d},0.35)`;
          ctx.fillRect(x, y, stepX, stepY);
        }
      }

      // 斜向交叉菱形网格 + 横向环缝
      ctx.strokeStyle = 'rgba(72, 80, 86, 0.58)';
      ctx.lineWidth = 1.6;
      for (let i = -h; i < w + h; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(i, h);
        ctx.lineTo(i + h, 0);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(84, 92, 98, 0.42)';
      ctx.lineWidth = 1.2;
      for (let y = 32; y < h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // 腹面散布的小圆通风/筒灯暗孔
      for (let i = 0; i < 85; i += 1) {
        const px = rng() * w;
        const py = 24 + rng() * (h - 48);
        const rad = 2.2 + rng() * 3.2;
        ctx.fillStyle = 'rgba(42, 48, 54, 0.78)';
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(232, 236, 238, 0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    },
    { srgb: true, clampT: true },
  );

  const bumpMap = makeTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#d0d0d0';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#383838';
      ctx.lineWidth = 1.6;
      for (let i = -h; i < w + h; i += 16) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i, h);
        ctx.lineTo(i + h, 0);
        ctx.stroke();
      }
    },
    { srgb: false, clampT: true },
  );

  const roughnessMap = makeTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#747474';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d2d2d2';
      ctx.lineWidth = 1.5;
      for (let i = -h; i < w + h; i += 16) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i, h);
        ctx.lineTo(i + h, 0);
        ctx.stroke();
      }
    },
    { srgb: false, clampT: true },
  );

  return { map, bumpMap, roughnessMap };
}

function createCorniceGlassTextures() {
  const rng = mulberry32(201003);
  const cols = 48;
  const map = makeTexture(
    1024,
    128,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#182430');
      grad.addColorStop(0.45, '#25384a');
      grad.addColorStop(1, '#1a2835');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const cw = w / cols;
      for (let c = 0; c < cols; c += 1) {
        const shade = 26 + Math.round(rng() * 20);
        ctx.fillStyle = `rgb(${shade},${shade + 14},${shade + 28})`;
        ctx.fillRect(c * cw + 2, 10, cw - 4, h - 20);
      }

      // 细密银灰竖向窗框立挺 + 上下水平压条
      ctx.fillStyle = '#9aa5ac';
      ctx.fillRect(0, 0, w, 9);
      ctx.fillRect(0, h - 9, w, 9);
      for (let c = 0; c < cols; c += 1) {
        ctx.fillRect(c * cw - 1.5, 0, 3, h);
      }
    },
    { srgb: true, clampT: true },
  );

  const roughnessMap = makeTexture(
    512,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#242424'; // 玻璃高反光
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#a8a8a8'; // 金属框较哑光
      ctx.fillRect(0, 0, w, 5);
      ctx.fillRect(0, h - 5, w, 5);
      const cw = w / cols;
      for (let c = 0; c < cols; c += 1) {
        ctx.fillRect(c * cw - 1, 0, 2, h);
      }
    },
    { srgb: false, clampT: true },
  );

  // 夜景：仅檐口观景玻璃随机灯格 + 上下极细冰蓝/银白 LED 轮廓光丝
  const emissiveMap = makeTexture(
    1024,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      const cw = w / cols;
      for (let c = 0; c < cols; c += 1) {
        if (rng() < 0.34) continue;
        const warm = rng() < 0.42;
        ctx.fillStyle = warm ? '#ffd692' : '#bfe4ff';
        ctx.globalAlpha = 0.42 + rng() * 0.45;
        ctx.fillRect(c * cw + 4, 22, cw - 8, h - 44);
      }
      ctx.globalAlpha = 1;

      // 极细檐口轮廓冷白/冰蓝光带（梅奔标志性飞碟腰线灯）
      const topLine = ctx.createLinearGradient(0, 4, 0, 16);
      topLine.addColorStop(0, '#9bdcff');
      topLine.addColorStop(1, 'rgba(155, 220, 255, 0)');
      ctx.fillStyle = topLine;
      ctx.fillRect(0, 4, w, 12);

      const botLine = ctx.createLinearGradient(0, h - 16, 0, h - 4);
      botLine.addColorStop(0, 'rgba(155, 220, 255, 0)');
      botLine.addColorStop(1, '#c8eeff');
      ctx.fillStyle = botLine;
      ctx.fillRect(0, h - 16, w, 12);
    },
    { srgb: true, clampT: true },
  );

  return { map, roughnessMap, emissiveMap };
}

function createCurtainWallTextures() {
  const rng = mulberry32(201004);
  const cols = 32;
  const rows = 3;

  const map = makeTexture(
    1024,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#1f2e3b';
      ctx.fillRect(0, 0, w, h);

      const cw = w / cols;
      const rh = h / rows;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const v = 30 + Math.round(rng() * 22);
          ctx.fillStyle = `rgb(${v},${v + 15},${v + 28})`;
          ctx.fillRect(c * cw + 2, r * rh + 4, cw - 4, rh - 8);
        }
      }

      // 铝合金竖挺 + 水平楼层腰线
      ctx.fillStyle = '#8b959b';
      for (let c = 0; c <= cols; c += 1) {
        ctx.fillRect(c * cw - 1.5, 0, 3, h);
      }
      for (let r = 0; r <= rows; r += 1) {
        ctx.fillRect(0, r * rh - 3, w, 6);
      }
    },
    { srgb: true, clampT: true },
  );

  const roughnessMap = makeTexture(
    512,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#222222';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#b4b4b4';
      const cw = w / cols;
      const rh = h / rows;
      for (let c = 0; c <= cols; c += 1) ctx.fillRect(c * cw - 1, 0, 2, h);
      for (let r = 0; r <= rows; r += 1) ctx.fillRect(0, r * rh - 2, w, 4);
    },
    { srgb: false, clampT: true },
  );

  const bumpMap = makeTexture(
    512,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#606060';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#dcdcdc';
      const cw = w / cols;
      const rh = h / rows;
      for (let c = 0; c <= cols; c += 1) ctx.fillRect(c * cw - 1, 0, 2, h);
      for (let r = 0; r <= rows; r += 1) ctx.fillRect(0, r * rh - 2, w, 4);
    },
    { srgb: false, clampT: true },
  );

  // 夜景：大堂与商业环形廊道温暖透光（下亮上收 + 随机熄灯格）
  const emissiveMap = makeTexture(
    1024,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      const rh = h / rows;
      for (let r = 0; r < rows; r += 1) {
        const floorProb = r === rows - 1 ? 0.78 : r === 1 ? 0.56 : 0.36;
        for (let c = 0; c < cols; c += 1) {
          if (rng() > floorProb) continue;
          const pick = rng();
          ctx.fillStyle = pick < 0.52 ? '#ffd286' : pick < 0.82 ? '#fff0d6' : '#a8dcff';
          ctx.globalAlpha = (r === rows - 1 ? 0.65 : 0.42) + rng() * 0.3;
          ctx.fillRect(c * cw + 4, r * rh + 8, cw - 8, rh - 16);
        }
      }
      ctx.globalAlpha = 1;
    },
    { srgb: true, clampT: true },
  );

  return { map, roughnessMap, bumpMap, emissiveMap };
}

function createPlazaStoneTextures() {
  const rng = mulberry32(201005);
  const map = makeTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#9fa3a2';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const d = Math.round((rng() - 0.5) * 14);
          ctx.fillStyle = `rgb(${158 + d},${161 + d},${159 + d})`;
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
        }
      }
      for (let i = 0; i < 3600; i += 1) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(40,42,44,0.10)';
        ctx.fillRect(rng() * w, rng() * h, 2, 2);
      }
      ctx.strokeStyle = 'rgba(92, 96, 98, 0.45)';
      ctx.lineWidth = 1.5;
      for (let p = 0; p <= w; p += step) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }
    },
    { srgb: true, repeat: [12, 5] },
  );

  const bumpMap = makeTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#c0c0c0';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#505050';
      ctx.lineWidth = 2;
      for (let p = 0; p <= w; p += 32) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }
    },
    { srgb: false, repeat: [12, 5] },
  );

  return { map, bumpMap };
}

function createGrassTexture() {
  const rng = mulberry32(201006);
  return makeTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#536e42';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 4200; i += 1) {
        const g = 88 + Math.round(rng() * 34);
        ctx.fillStyle = `rgba(${Math.round(g * 0.72)},${g},${Math.round(g * 0.52)},0.42)`;
        ctx.fillRect(rng() * w, rng() * h, 3, 3);
      }
    },
    { srgb: true, repeat: [4, 4] },
  );
}

function createSignMaterial(text, { w = 1536, h = 192, px = 106, fontFamily = '"Microsoft YaHei", Arial, sans-serif' } = {}) {
  const tex = makeTexture(
    w,
    h,
    (ctx, cw, ch) => {
      ctx.clearRect(0, 0, cw, ch);
      ctx.font = `700 ${px}px ${fontFamily}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const spacing = px * 0.055;
      const widths = [...text].map((chItem) => ctx.measureText(chItem).width);
      const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, text.length - 1);
      let x = (cw - total) / 2;
      const y = ch / 2 + px * 0.04;

      // 细微深色投影增强白昼可读性
      ctx.fillStyle = 'rgba(18, 26, 36, 0.55)';
      let sx = x;
      for (let i = 0; i < text.length; i += 1) {
        ctx.fillText(text[i], sx + 3, y + 4);
        sx += widths[i] + spacing;
      }

      ctx.fillStyle = '#f8fafc';
      for (let i = 0; i < text.length; i += 1) {
        ctx.fillText(text[i], x, y);
        x += widths[i] + spacing;
      }
    },
    { srgb: true, clampT: true },
  );

  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.35,
    metalness: 0.25,
    transparent: true,
    alphaTest: 0.08,
    side: THREE.DoubleSide,
  });
}

/* -------------------------------------------------------------------------- */
/* 几何构建辅助                                                                */
/* -------------------------------------------------------------------------- */

function addBox(parent, w, h, d, x, y, z, mat, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (name) m.name = name;
  parent.add(m);
  return m;
}

function addEllipticalBand(parent, t0, y0, t1, y1, mat, segments = 96, uRepeat = 1) {
  const pos = [];
  const uvs = [];
  const idx = [];
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const a = u * Math.PI * 2;
    const p0 = ellipsePoint(a, t0);
    const p1 = ellipsePoint(a, t1);
    pos.push(p0.x, y0, p0.z);
    uvs.push(u * uRepeat, 0);
    pos.push(p1.x, y1, p1.z);
    uvs.push(u * uRepeat, 1);
  }
  for (let i = 0; i < segments; i += 1) {
    const k = i * 2;
    const n = (i + 1) * 2;
    idx.push(k, n, k + 1, n, n + 1, k + 1);
  }
  parent.add(new THREE.Mesh(makeIndexedGeometry(pos, uvs, idx), mat));
}

function addWedge(parent, w, z0, z1, x, h0, h1, mat) {
  const x0 = x - w / 2;
  const x1 = x + w / 2;
  const pos = [
    x0, 0, z0, x1, 0, z0, x1, h0, z0, x0, h0, z0,
    x0, 0, z1, x1, 0, z1, x1, h1, z1, x0, h1, z1,
  ];
  const uvs = [
    0, 0, 1, 0, 1, 0.2, 0, 0.2,
    0, 1, 1, 1, 1, 0.8, 0, 0.8,
  ];
  const idx = [
    0, 1, 2, 0, 2, 3,
    4, 6, 5, 4, 7, 6,
    3, 2, 6, 3, 6, 7,
    0, 4, 5, 0, 5, 1,
    0, 3, 7, 0, 7, 4,
    1, 5, 6, 1, 6, 2,
  ];
  parent.add(new THREE.Mesh(makeIndexedGeometry(pos, uvs, idx), mat));
}

/* -------------------------------------------------------------------------- */
/* 主工厂：createMercedesBenzArena                                             */
/* -------------------------------------------------------------------------- */

export function createMercedesBenzArena() {
  const T = MERCEDES_ARENA_SPEC;

  // 1. 构建完整 PBR 材质集
  const roofTex = createRoofShellTextures();
  const soffitTex = createSoffitDiamondTextures();
  const corniceTex = createCorniceGlassTextures();
  const curtainTex = createCurtainWallTextures();
  const plazaTex = createPlazaStoneTextures();
  const grassTex = createGrassTexture();

  const mats = {
    roofShell: new THREE.MeshStandardMaterial({
      map: roofTex.map,
      roughnessMap: roofTex.roughnessMap,
      bumpMap: roofTex.bumpMap,
      bumpScale: 0.14,
      roughness: 0.56,
      metalness: 0.42,
      envMapIntensity: 1.05,
      side: THREE.DoubleSide,
    }),
    roofEdge: null,
    soffit: new THREE.MeshStandardMaterial({
      map: soffitTex.map,
      roughnessMap: soffitTex.roughnessMap,
      bumpMap: soffitTex.bumpMap,
      bumpScale: 0.18,
      roughness: 0.54,
      metalness: 0.44,
      envMapIntensity: 0.85,
      side: THREE.DoubleSide,
    }),
    corniceLip: new THREE.MeshStandardMaterial({
      color: 0xe2e6e5,
      roughness: 0.35,
      metalness: 0.54,
      envMapIntensity: 1.14,
      side: THREE.DoubleSide,
    }),
    corniceGlass: new THREE.MeshStandardMaterial({
      map: corniceTex.map,
      roughnessMap: corniceTex.roughnessMap,
      emissiveMap: corniceTex.emissiveMap,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.24,
      metalness: 0.64,
      envMapIntensity: 1.32,
      side: THREE.DoubleSide,
    }),
    corniceAccent: new THREE.MeshStandardMaterial({
      color: 0xe2eef7,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.3,
      metalness: 0.4,
    }),
    shadowBand: new THREE.MeshStandardMaterial({
      color: 0x262e36,
      roughness: 0.72,
      metalness: 0.28,
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
    }),
    curtainGlass: new THREE.MeshStandardMaterial({
      map: curtainTex.map,
      roughnessMap: curtainTex.roughnessMap,
      bumpMap: curtainTex.bumpMap,
      bumpScale: 0.08,
      emissiveMap: curtainTex.emissiveMap,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.22,
      metalness: 0.68,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    }),
    glassInner: new THREE.MeshStandardMaterial({
      color: 0x1b242c,
      roughness: 0.78,
      metalness: 0.15,
      side: THREE.DoubleSide,
    }),
    mullionMetal: new THREE.MeshStandardMaterial({
      color: 0xbac2c6,
      roughness: 0.38,
      metalness: 0.66,
      envMapIntensity: 1.0,
    }),
    ribWhite: new THREE.MeshStandardMaterial({
      color: 0xecebe6,
      roughness: 0.40,
      metalness: 0.38,
      envMapIntensity: 0.90,
    }),
    strutWhite: null,
    footing: null,
    shoe: null,
    canopyGlass: new THREE.MeshStandardMaterial({
      color: 0x8db8c2,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.16,
      metalness: 0.35,
      transparent: true,
      opacity: 0.48,
      envMapIntensity: 1.28,
      side: THREE.DoubleSide,
    }),
    plaza: new THREE.MeshStandardMaterial({
      map: plazaTex.map,
      bumpMap: plazaTex.bumpMap,
      bumpScale: 0.06,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.42,
    }),
    stair: new THREE.MeshStandardMaterial({
      color: 0xd0d2cd,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.46,
    }),
    stairEdge: new THREE.MeshStandardMaterial({
      color: 0xaab0ac,
      roughness: 0.84,
      metalness: 0.08,
    }),
    passageFloor: null,
    innerWall: new THREE.MeshStandardMaterial({
      color: 0x3a444d,
      roughness: 0.72,
      metalness: 0.24,
    }),
    ceiling: null,
    grass: new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.28,
    }),
    grassDark: null,
    roofHoleDark: new THREE.MeshStandardMaterial({
      color: 0x20272e,
      roughness: 0.55,
      metalness: 0.35,
      side: THREE.DoubleSide,
    }),
    roofDotLit: new THREE.MeshStandardMaterial({
      color: 0xf0f4f5,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.32,
      metalness: 0.3,
      side: THREE.DoubleSide,
    }),
    signEn: createSignMaterial('Mercedes-Benz Arena', { px: 102 }),
    signZh: createSignMaterial('梅赛德斯－奔驰文化中心', { px: 106 }),
  };
  mats.roofEdge = mats.corniceLip;
  mats.strutWhite = mats.ribWhite;
  mats.footing = mats.stairEdge;
  mats.shoe = mats.mullionMetal;
  mats.passageFloor = mats.stairEdge;
  mats.ceiling = mats.innerWall;
  mats.grassDark = mats.grass;

  const raw = new THREE.Group();
  raw.name = 'MercedesBenzArenaRaw';

  /* ---------------- A. 飞碟双曲面透镜屋盖 + 三层檐口 ---------------- */
  {
    const rings = 16;
    const segs = 96;
    const topPos = [];
    const topUv = [];
    const topIdx = [];
    const botPos = [];
    const botUv = [];
    const botIdx = [];
    const vIdx = (r, s) => r * (segs + 1) + s;

    for (let r = 0; r <= rings; r += 1) {
      const v = r / rings;
      const t = v * T.edgeT;
      for (let s = 0; s <= segs; s += 1) {
        const u = s / segs;
        const a = u * Math.PI * 2;
        const p = ellipsePoint(a, t);
        topPos.push(p.x, roofTopY(t), p.z);
        topUv.push(u, v);
        botPos.push(p.x, roofBottomY(t), p.z);
        botUv.push(u * 2, v);
      }
    }
    for (let r = 0; r < rings; r += 1) {
      for (let s = 0; s < segs; s += 1) {
        const a0 = vIdx(r, s);
        const a1 = vIdx(r, s + 1);
        const b0 = vIdx(r + 1, s);
        const b1 = vIdx(r + 1, s + 1);
        topIdx.push(a0, a1, b0, a1, b1, b0);
        botIdx.push(a0, b0, a1, a1, b0, b1);
      }
    }
    raw.add(new THREE.Mesh(makeIndexedGeometry(topPos, topUv, topIdx), mats.roofShell));
    raw.add(new THREE.Mesh(makeIndexedGeometry(botPos, botUv, botIdx), mats.soffit));

    // 三段檐口收口：上倒角 → 竖直银白裙边 → 下倒角
    const topChamferY = roofTopY(1) - T.chamferTop;
    const botChamferY = roofBottomY(1) + T.chamferBottom;
    addEllipticalBand(raw, T.edgeT, roofTopY(T.edgeT), 1.0, topChamferY, mats.roofEdge, segs, 1);
    addEllipticalBand(raw, 1.0, topChamferY, 1.0, botChamferY, mats.corniceLip, segs, 1);
    addEllipticalBand(raw, 1.0, botChamferY, T.edgeT, roofBottomY(T.edgeT), mats.soffit, segs, 2);

    // 檐口外圈突出亮边唇 + 深色全景环形观景玻璃带（真实几何体层次）
    const glassY0 = botChamferY + 1.3;
    const glassY1 = glassY0 + 3.45;
    addEllipticalBand(raw, 1.006, glassY0, 1.006, glassY1, mats.corniceGlass, segs, 2);
    // 上下水平立体金属檐唇 + 细窄夜景轮廓灯槽
    addEllipticalBand(raw, 1.002, roofTopY(1) - 0.1, 1.012, roofTopY(1) + 0.45, mats.corniceLip, segs, 1);
    addEllipticalBand(raw, 1.008, glassY1, 1.016, glassY1 + 0.45, mats.corniceLip, segs, 1);
    addEllipticalBand(raw, 1.008, glassY0 - 0.42, 1.016, glassY0, mats.corniceLip, segs, 1);
    // 夜景细窄腰线发光槽（置于玻璃带上下缘，绝不平涂壳体）
    addEllipticalBand(raw, 1.013, glassY0 - 0.12, 1.013, glassY0 + 0.12, mats.corniceAccent, segs, 1);
  }

  /* ---------------- B. 屋顶下沿内凹阴影带 + 环形深色玻璃幕墙 ---------------- */
  {
    const gap = T.entranceGap;
    const arcs = [
      [Math.PI / 2 + gap / 2, Math.PI - gap],
      [Math.PI * 1.5 + gap / 2, Math.PI - gap],
    ];
    const sY0 = T.glassTop - T.shadowDrop;
    const sY1 = roofBottomY(T.shadowOutT) + 0.45;

    for (const [startA, spanA] of arcs) {
      // 1) 顶部阴影凹槽体
      const sPos = [];
      const sIdx = [];
      const segs = 64;
      for (let i = 0; i <= segs; i += 1) {
        const a = startA + (i / segs) * spanA;
        const po = ellipsePoint(a, T.shadowOutT);
        const pi = ellipsePoint(a, T.shadowInT);
        sPos.push(po.x, sY0, po.z, po.x, sY1, po.z, pi.x, sY0, pi.z, pi.x, sY1, pi.z);
      }
      const quad = (a, b, c, d) => sIdx.push(a, b, c, b, d, c);
      for (let i = 0; i < segs; i += 1) {
        const k = i * 4;
        const n = (i + 1) * 4;
        quad(k, n, k + 1, n + 1);
        quad(n + 2, k + 2, n + 3, k + 3);
        quad(k + 1, n + 1, k + 3, n + 3);
        quad(n, k, n + 2, k + 2);
      }
      quad(0, 2, 1, 3);
      quad(segs * 4 + 1, segs * 4 + 3, segs * 4, segs * 4 + 2);
      raw.add(new THREE.Mesh(makeIndexedGeometry(sPos, null, sIdx), mats.shadowBand));

      // 2) 外层玻璃幕墙（带 UV 供高分辨率 PBR 与夜景随机窗灯使用）
      const gY0 = T.glassBottom;
      const gY1 = T.glassTop;
      const gPos = [];
      const gUv = [];
      const gIdx = [];
      const innerT = T.bodyRatio - T.glassThick / T.roofRX;
      for (let i = 0; i <= segs; i += 1) {
        const u = i / segs;
        const a = startA + u * spanA;
        const po = ellipsePoint(a, T.bodyRatio);
        const pi = ellipsePoint(a, innerT);
        gPos.push(po.x, gY0, po.z, po.x, gY1, po.z, pi.x, gY0, pi.z, pi.x, gY1, pi.z);
        gUv.push(u * 2, 1, u * 2, 0, u * 2, 1, u * 2, 0);
      }
      const gQuad = (a, b, c, d) => gIdx.push(a, b, c, b, d, c);
      for (let i = 0; i < segs; i += 1) {
        const k = i * 4;
        const n = (i + 1) * 4;
        gQuad(k, n, k + 1, n + 1);
        gQuad(n + 2, k + 2, n + 3, k + 3);
        gQuad(k + 1, n + 1, k + 3, n + 3);
        gQuad(n, k, n + 2, k + 2);
      }
      gQuad(0, 2, 1, 3);
      gQuad(segs * 4 + 1, segs * 4 + 3, segs * 4, segs * 4 + 2);
      raw.add(new THREE.Mesh(makeIndexedGeometry(gPos, gUv, gIdx), mats.curtainGlass));

      // 3) 内衬深色墙体（消除玻璃透空纸盒感）
      const inPos = [];
      const inIdx = [];
      for (let i = 0; i <= segs; i += 1) {
        const a = startA + (i / segs) * spanA;
        const p = ellipsePoint(a, T.bodyRatio - 0.1);
        inPos.push(p.x, gY0 + 0.4, p.z, p.x, gY1 - 1.6, p.z);
      }
      for (let i = 0; i < segs; i += 1) {
        const k = i * 2;
        const n = (i + 1) * 2;
        inIdx.push(k, n, k + 1, n, n + 1, k + 1);
      }
      raw.add(new THREE.Mesh(makeIndexedGeometry(inPos, null, inIdx), mats.glassInner));

      // 4) 室内环形走道底板
      const ringStart = Math.PI * 2 - startA - spanA;
      const ringGeo = new THREE.RingGeometry(
        T.roofRX * T.bodyRatio - 6,
        T.roofRX * T.bodyRatio - 1.8,
        40,
        1,
        ringStart,
        spanA,
      );
      const ring = new THREE.Mesh(ringGeo, mats.passageFloor);
      ring.scale.set(1, T.roofRZ / T.roofRX, 1);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = gY0 + 0.12;
      raw.add(ring);
    }
  }

  /* ---------------- C. 前后贯通入口通廊与玻璃门厅 ---------------- */
  {
    const z0 = T.passageZ0;
    const z1 = T.passageZ1;
    const len = z1 - z0;
    const zMid = (z0 + z1) / 2;
    const py = T.platformY;
    const ph = T.passageH;
    const hw = T.passageHalfW;

    addBox(raw, hw * 2, 0.35, len, 0, py - 0.175, zMid, mats.passageFloor);
    addBox(raw, 0.28, 0.03, len - 4, 0, py + 0.025, zMid, mats.stairEdge);

    for (const side of [-1, 1]) {
      addBox(raw, 0.9, ph, len, side * (hw + 0.45), py + ph / 2, zMid, mats.innerWall);
      addBox(raw, 0.25, ph - 2, len - 2, side * (hw - 0.15), py + (ph - 2) / 2 + 1, zMid, mats.glassInner);
      for (let z = z0 + 3; z < z1; z += 5) {
        addBox(raw, 0.16, ph - 2.6, 0.24, side * (hw - 0.32), py + (ph - 2.6) / 2 + 1.3, z, mats.mullionMetal);
      }
    }
    addBox(raw, hw * 2 + 2, 0.5, len, 0, py + ph + 0.25, zMid, mats.ceiling);
    for (let z = z0 + 2; z < z1; z += 4) {
      addBox(raw, hw * 2, 0.14, 0.24, 0, py + ph - 0.05, z, mats.mullionMetal);
    }
    for (const zEnd of [z1 - 1, z0 + 1]) {
      for (const side of [-1, 1]) {
        addBox(raw, 1.1, ph, 1.1, side * (hw + 0.2), py + ph / 2, zEnd, mats.ribWhite);
      }
      addBox(raw, hw * 2 + 1.5, 1.0, 1.1, 0, py + ph, zEnd, mats.ribWhite);
      for (let k = -2; k <= 2; k += 1) {
        addBox(raw, 0.18, ph - 1.8, 0.18, k * 5.2, py + (ph - 1.8) / 2 + 0.9, zEnd + 0.5, mats.mullionMetal);
      }
    }
  }

  /* ---------------- D. 8 根倒锥形白色斜柱 + 两级六边形承台 ---------------- */
  {
    const up = new THREE.Vector3(0, 1, 0);
    const yBot = T.footingH + T.shoeH - 0.3;
    const yTop = roofBottomY(T.strutTopT) - 0.5;
    for (let i = 0; i < T.strutCount; i += 1) {
      const a = (i / T.strutCount) * Math.PI * 2 + Math.PI / T.strutCount;
      const pBot = ellipsePoint(a, T.strutBottomT);
      const pTop = ellipsePoint(a, T.strutTopT);

      const footing = new THREE.Mesh(
        new THREE.CylinderGeometry(T.footingR * 0.9, T.footingR, T.footingH, 6, 1),
        mats.footing,
      );
      footing.position.set(pBot.x, T.footingH / 2, pBot.z);
      raw.add(footing);

      const shoe = new THREE.Mesh(
        new THREE.CylinderGeometry(T.shoeR * 0.85, T.shoeR, T.shoeH, 6, 1),
        mats.shoe,
      );
      shoe.position.set(pBot.x, T.footingH + T.shoeH / 2, pBot.z);
      raw.add(shoe);

      const v0 = new THREE.Vector3(pBot.x, yBot, pBot.z);
      const v1 = new THREE.Vector3(pTop.x, yTop, pTop.z);
      const dir = v1.clone().sub(v0);
      const len = dir.length();
      const strut = new THREE.Mesh(
        new THREE.CylinderGeometry(T.strutTopR, T.strutBottomR, len, 8, 1),
        mats.strutWhite,
      );
      strut.position.copy(v0).add(v1).multiplyScalar(0.5);
      strut.quaternion.setFromUnitVectors(up, dir.normalize());
      raw.add(strut);
    }
  }

  /* ---------------- E. 弧形悬挑白色钢拱肋玻璃雨棚（主入口 + 东侧弧翼棚） ---------------- */
  {
    // 1) 主入口弧形拱肋雨棚（11 道白色弧肋 + 曲面玻璃顶板）
    const ribCount = T.canopyRibs;
    const segU = 18;
    const cPos = [];
    const cIdx = [];
    const cIdxFn = (i, j) => i * (segU + 1) + j;

    for (let i = 0; i < ribCount; i += 1) {
      const u = i / (ribCount - 1);
      const zBase = T.canopyZ0 + (T.canopyZ1 - T.canopyZ0) * u;
      const pts = [];
      for (let j = 0; j <= segU; j += 1) {
        const s = j / segU;
        const x = -T.canopyHalfW + s * T.canopyHalfW * 2;
        const arch = Math.sin(s * Math.PI);
        const y = T.platformY + (T.canopyTop - T.platformY) * arch * (0.74 + 0.26 * (1 - u));
        const z = zBase - 3.2 * arch;
        pts.push(new THREE.Vector3(x, y, z));
        cPos.push(x, y + 0.22, z);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      raw.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.34, 6, false), mats.ribWhite));
    }
    for (let i = 0; i < ribCount - 1; i += 1) {
      for (let j = 0; j < segU; j += 1) {
        const a0 = cIdxFn(i, j);
        const a1 = cIdxFn(i, j + 1);
        const b0 = cIdxFn(i + 1, j);
        const b1 = cIdxFn(i + 1, j + 1);
        cIdx.push(a0, b0, a1, a1, b0, b1);
      }
    }
    raw.add(new THREE.Mesh(makeIndexedGeometry(cPos, null, cIdx), mats.canopyGlass));

    // 2) 右侧（+X）实拍可见的弧形白色钢拱迎宾雨棚（图 01 / 02 / 03 显著标志）
    const wingRibs = 12;
    const wPos = [];
    const wIdx = [];
    const wSeg = 10;
    const wFn = (i, j) => i * (wSeg + 1) + j;
    for (let i = 0; i < wingRibs; i += 1) {
      const u = i / (wingRibs - 1);
      const ang = -0.22 + u * 0.72;
      const cx = 56 + Math.cos(ang) * 28;
      const cz = 54 + Math.sin(ang) * 26;
      const span = 12.5 - u * 4.2;
      const hPeak = 9.2 - u * 3.8;
      const pts = [];
      for (let j = 0; j <= wSeg; j += 1) {
        const s = j / wSeg;
        const arch = Math.sin(s * Math.PI);
        const px = cx + (s - 0.5) * span * Math.cos(ang + Math.PI / 2);
        const pz = cz + (s - 0.5) * span * Math.sin(ang + Math.PI / 2);
        const py = 0.6 + hPeak * arch;
        pts.push(new THREE.Vector3(px, py, pz));
        wPos.push(px, py + 0.18, pz);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      raw.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.24, 5, false), mats.ribWhite));
    }
    for (let i = 0; i < wingRibs - 1; i += 1) {
      for (let j = 0; j < wSeg; j += 1) {
        const a0 = wFn(i, j);
        const a1 = wFn(i, j + 1);
        const b0 = wFn(i + 1, j);
        const b1 = wFn(i + 1, j + 1);
        wIdx.push(a0, b0, a1, a1, b0, b1);
      }
    }
    raw.add(new THREE.Mesh(makeIndexedGeometry(wPos, null, wIdx), mats.canopyGlass));
  }

  /* ---------------- F. 广场、大台阶、覆土草坡、下沉庭院与圆形玻璃采光顶 ---------------- */
  {
    // 铺装大广场（高分辨率花岗岩纹理，无 CAD 线框）
    addBox(raw, T.plazaW, 0.4, T.plazaD, 0, 0.2, T.plazaZ, mats.plaza);

    // 中央 36 m 宽 8 级大台阶
    const zStart = T.stairZ0;
    const zEnd = zStart - T.stairSteps * T.stairRun;
    for (let i = 0; i < T.stairSteps; i += 1) {
      const h = 0.4 + (i + 1) * T.stairRise;
      const z = zStart - i * T.stairRun - T.stairRun / 2;
      addBox(raw, T.stairW, h, T.stairRun, 0, h / 2, z, mats.stair);
      addBox(raw, T.stairW, 0.12, 0.32, 0, h + 0.06, z - T.stairRun / 2 + 0.16, mats.stairEdge);
    }

    // 门厅平台 + 凹入口短墙
    const platLen = zEnd - T.platformZ0;
    const platZ = (zEnd + T.platformZ0) / 2;
    addBox(raw, T.stairW, T.platformY, platLen, 0, T.platformY / 2, platZ, mats.stair);
    const recLen = T.recessZ - T.platformZ0;
    const recZ = (T.recessZ + T.platformZ0) / 2;
    for (const side of [-1, 1]) {
      addBox(raw, 1.2, 7.5, recLen, side * (T.stairW / 2), T.platformY + 3.75, recZ, mats.ribWhite);
    }

    // 两侧对称覆土草坡 + 12 级斜坡台阶
    for (const side of [-1, 1]) {
      addWedge(raw, 60, 100, 58, side * 105, 0.5, T.platformY + 0.5, mats.grass);
      for (let i = 0; i < T.slopeSteps; i += 1) {
        const h = 0.4 + (i + 1) * 0.38;
        const z = 96 - i * 2.4 - 1.2;
        addBox(raw, 17, h, 2.4, side * 66, h / 2, z, mats.stair);
      }
    }

    // 椭圆形下沉绿地
    const sunkenGrass = new THREE.Mesh(new THREE.CircleGeometry(15, 28), mats.grassDark);
    sunkenGrass.rotation.x = -Math.PI / 2;
    sunkenGrass.scale.set(0.85, 1.25, 1);
    sunkenGrass.position.set(-86, 0.55, 46);
    raw.add(sunkenGrass);

    // 左侧圆形放射状钢构玻璃采光穹顶
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(9, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      mats.canopyGlass,
    );
    dome.position.set(-108, 4.2, 90);
    raw.add(dome);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 9), mats.mullionMetal);
      rib.position.set(-108 + Math.cos(a) * 4.5, 8.5, 90 + Math.sin(a) * 4.5);
      rib.rotation.y = -a;
      rib.rotation.x = Math.PI / 4;
      raw.add(rib);
    }
    const domeRing = new THREE.Mesh(new THREE.TorusGeometry(9, 0.35, 6, 28), mats.mullionMetal);
    domeRing.rotation.x = -Math.PI / 2;
    domeRing.position.set(-108, 4.2, 90);
    raw.add(domeRing);

    // 广场庭院灯柱
    for (const [lx, lz] of [[-70, 132], [70, 132], [-140, 108], [140, 108], [-70, 62], [70, 62]]) {
      addBox(raw, 0.35, 9, 0.35, lx, 4.9, lz, mats.mullionMetal);
      addBox(raw, 1.6, 0.3, 1.6, lx, 9.4, lz, mats.ribWhite);
    }
  }

  /* ---------------- G. 檐口双面立体标识 + 草坡前立体标牌 ---------------- */
  {
    const signY = roofBottomY(1) + T.chamferBottom + 3.05;
    const zFront = T.roofRZ * contourScale(Math.PI / 2) + 1.45;
    const zBack = -T.roofRZ * contourScale(-Math.PI / 2) - 1.45;

    const signEn = new THREE.Mesh(new THREE.PlaneGeometry(46, 3.2), mats.signEn);
    signEn.position.set(0, signY, zFront);
    signEn.name = 'SignEn';
    raw.add(signEn);

    const signZh = new THREE.Mesh(new THREE.PlaneGeometry(44, 3.2), mats.signZh);
    signZh.position.set(0, signY, zBack);
    signZh.rotation.y = Math.PI;
    signZh.name = 'SignZh';
    raw.add(signZh);

    // 草坡前白色立体标牌（图 02 可见，位于台阶右侧草坡前缘，不遮挡主入口）
    const lawnSign = new THREE.Mesh(new THREE.PlaneGeometry(24, 2.2), mats.signEn);
    lawnSign.position.set(34, 4.2, 84);
    lawnSign.name = 'LawnSignEn';
    raw.add(lawnSign);
  }

  /* ---------------- H. 按材质合批静态几何 + InstancedMesh 细部 ---------------- */
  const group = mergeGroupByMaterial(raw);
  group.name = 'MercedesBenzArena';

  // 1) 屋面 164 个采光孔与亮环（2 个 InstancedMesh 替代 164 个独立 Mesh！）
  const rng = mulberry32(20261206);
  const darkMatrices = [];
  const litMatrices = [];
  const dummy = new THREE.Object3D();
  const holeRings = [0.14, 0.24, 0.34, 0.44, 0.54, 0.64, 0.74, 0.84, 0.92];
  for (const rFrac of holeRings) {
    const count = Math.round(9 + rFrac * 16);
    for (let i = 0; i < count; i += 1) {
      const ang = ((i + rng() * 0.6) / count) * Math.PI * 2;
      const t = Math.min(0.955, rFrac + (rng() - 0.5) * 0.042);
      const p = ellipsePoint(ang, t);
      const rad = 0.48 + rng() * 0.82;
      const isLit = rng() > 0.68;

      dummy.position.set(p.x, roofTopY(t) + 0.14, p.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(rad, rad, 1);
      dummy.updateMatrix();
      if (isLit) litMatrices.push(dummy.matrix.clone());
      else darkMatrices.push(dummy.matrix.clone());
    }
  }

  const dotGeo = new THREE.CircleGeometry(1, 10);
  if (darkMatrices.length) {
    const imDark = new THREE.InstancedMesh(dotGeo, mats.roofHoleDark, darkMatrices.length);
    imDark.name = 'RoofSkylightHoles';
    darkMatrices.forEach((m, i) => imDark.setMatrixAt(i, m));
    imDark.instanceMatrix.needsUpdate = true;
    group.add(imDark);
  }
  if (litMatrices.length) {
    const imLit = new THREE.InstancedMesh(dotGeo, mats.roofDotLit, litMatrices.length);
    imLit.name = 'RoofLightDots';
    litMatrices.forEach((m, i) => imLit.setMatrixAt(i, m));
    imLit.instanceMatrix.needsUpdate = true;
    group.add(imLit);
  }

  // 2) 檐口观景玻璃带 + 底部玻璃幕墙的立体金属竖挺（InstancedMesh，消除纯贴图平面感）
  const mullionGeo = new THREE.BoxGeometry(0.24, 1, 0.36);
  const mullionMats = [];
  const corniceMullionCount = 64;
  const glassY0 = roofBottomY(1) + T.chamferBottom + 1.3;
  const glassH = 3.45;
  for (let i = 0; i < corniceMullionCount; i += 1) {
    const a = (i / corniceMullionCount) * Math.PI * 2;
    const p = ellipsePoint(a, 1.008);
    dummy.position.set(p.x, glassY0 + glassH / 2, p.z);
    dummy.rotation.set(0, -a, 0);
    dummy.scale.set(1, glassH, 1);
    dummy.updateMatrix();
    mullionMats.push(dummy.matrix.clone());
  }
  const curtainH = T.glassTop - T.glassBottom;
  const gap = T.entranceGap;
  for (const [startA, spanA] of [
    [Math.PI / 2 + gap / 2, Math.PI - gap],
    [Math.PI * 1.5 + gap / 2, Math.PI - gap],
  ]) {
    const steps = 28;
    for (let i = 0; i <= steps; i += 1) {
      const a = startA + (i / steps) * spanA;
      const p = ellipsePoint(a, T.bodyRatio + 0.004);
      dummy.position.set(p.x, T.glassBottom + curtainH / 2, p.z);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1.1, curtainH, 1.2);
      dummy.updateMatrix();
      mullionMats.push(dummy.matrix.clone());
    }
  }
  const imMullions = new THREE.InstancedMesh(mullionGeo, mats.mullionMetal, mullionMats.length);
  imMullions.name = 'FacadeMullions';
  mullionMats.forEach((m, i) => imMullions.setMatrixAt(i, m));
  imMullions.instanceMatrix.needsUpdate = true;
  group.add(imMullions);

  /* ---------------- I. 夜景专属 2 盏克制建筑洗墙泛光（白昼关闭） ---------------- */
  const entranceLight = new THREE.PointLight(0xd8eeff, 0, 120, 1.55);
  entranceLight.name = 'ArenaNightEntranceLight';
  entranceLight.position.set(0, 13, 58);
  entranceLight.visible = false;
  group.add(entranceLight);

  const soffitUpLight = new THREE.PointLight(0x88c8ff, 0, 125, 1.5);
  soffitUpLight.name = 'ArenaNightSoffitLight';
  soffitUpLight.position.set(0, 11.5, 0);
  soffitUpLight.visible = false;
  group.add(soffitUpLight);

  /* ---------------- J. 统一三态外观切换接口：updateLightingMode(mode) ---------------- */
  const WHITE = new THREE.Color(0xffffff);
  const BLACK = new THREE.Color(0x000000);
  const SUNSET_WARM = new THREE.Color(0xffdcb0);
  const ICE_BLUE = new THREE.Color(0x8cd2ff);
  const SIGN_NIGHT = new THREE.Color(0xeef7ff);

  function updateLightingMode(mode) {
    const isNight = mode === 'night';
    const isSunset = mode === 'sunset';

    // 1. 金属屋盖、腹面、斜柱、广场、台阶、草坡：严格零自发光！仅调 envMapIntensity
    mats.roofShell.envMapIntensity = isNight ? 0.28 : isSunset ? 0.92 : 1.05;
    mats.roofEdge.envMapIntensity = isNight ? 0.30 : isSunset ? 0.96 : 1.12;
    mats.soffit.envMapIntensity = isNight ? 0.26 : isSunset ? 0.78 : 0.85;
    mats.corniceLip.envMapIntensity = isNight ? 0.30 : isSunset ? 1.0 : 1.15;
    mats.mullionMetal.envMapIntensity = isNight ? 0.28 : isSunset ? 0.88 : 1.0;
    mats.ribWhite.envMapIntensity = isNight ? 0.26 : isSunset ? 0.86 : 0.95;
    mats.strutWhite.envMapIntensity = isNight ? 0.24 : isSunset ? 0.74 : 0.82;
    mats.plaza.envMapIntensity = isNight ? 0.14 : isSunset ? 0.36 : 0.42;
    mats.stair.envMapIntensity = isNight ? 0.16 : isSunset ? 0.40 : 0.46;
    mats.grass.envMapIntensity = isNight ? 0.10 : isSunset ? 0.24 : 0.28;

    // 2. 檐口全景玻璃带 + 细窄腰线光带
    mats.corniceGlass.envMapIntensity = isNight ? 0.30 : isSunset ? 1.12 : 1.32;
    if (isNight) {
      mats.corniceGlass.emissive.copy(WHITE);
      mats.corniceGlass.emissiveIntensity = 1.05;
      mats.corniceAccent.emissive.copy(ICE_BLUE);
      mats.corniceAccent.emissiveIntensity = 1.25;
    } else if (isSunset) {
      mats.corniceGlass.emissive.copy(SUNSET_WARM);
      mats.corniceGlass.emissiveIntensity = 0.26;
      mats.corniceAccent.emissive.copy(ICE_BLUE);
      mats.corniceAccent.emissiveIntensity = 0.35;
    } else {
      mats.corniceGlass.emissive.copy(BLACK);
      mats.corniceGlass.emissiveIntensity = 0;
      mats.corniceAccent.emissive.copy(BLACK);
      mats.corniceAccent.emissiveIntensity = 0;
    }

    // 3. 底部内凹玻璃幕墙（仅随机窗格透光）
    mats.curtainGlass.envMapIntensity = isNight ? 0.28 : isSunset ? 1.14 : 1.35;
    if (isNight) {
      mats.curtainGlass.emissive.copy(WHITE);
      mats.curtainGlass.emissiveIntensity = 0.92;
    } else if (isSunset) {
      mats.curtainGlass.emissive.copy(SUNSET_WARM);
      mats.curtainGlass.emissiveIntensity = 0.24;
    } else {
      mats.curtainGlass.emissive.copy(BLACK);
      mats.curtainGlass.emissiveIntensity = 0;
    }

    // 4. 弧形玻璃雨棚（夜景克制冷白微光）
    mats.canopyGlass.envMapIntensity = isNight ? 0.28 : isSunset ? 1.08 : 1.28;
    if (isNight) {
      mats.canopyGlass.emissive.setHex(0x6fb8e8);
      mats.canopyGlass.emissiveIntensity = 0.36;
    } else if (isSunset) {
      mats.canopyGlass.emissive.setHex(0xffd2a0);
      mats.canopyGlass.emissiveIntensity = 0.12;
    } else {
      mats.canopyGlass.emissive.copy(BLACK);
      mats.canopyGlass.emissiveIntensity = 0;
    }

    // 5. 屋顶零星亮环点阵 + 双面立体字标识
    if (isNight) {
      mats.roofDotLit.emissive.copy(ICE_BLUE);
      mats.roofDotLit.emissiveIntensity = 0.95;
      mats.signEn.emissive.copy(SIGN_NIGHT);
      mats.signEn.emissiveIntensity = 1.28;
      mats.signZh.emissive.copy(SIGN_NIGHT);
      mats.signZh.emissiveIntensity = 1.28;
    } else if (isSunset) {
      mats.roofDotLit.emissive.copy(ICE_BLUE);
      mats.roofDotLit.emissiveIntensity = 0.25;
      mats.signEn.emissive.copy(SIGN_NIGHT);
      mats.signEn.emissiveIntensity = 0.38;
      mats.signZh.emissive.copy(SIGN_NIGHT);
      mats.signZh.emissiveIntensity = 0.38;
    } else {
      mats.roofDotLit.emissive.copy(BLACK);
      mats.roofDotLit.emissiveIntensity = 0;
      mats.signEn.emissive.copy(BLACK);
      mats.signEn.emissiveIntensity = 0;
      mats.signZh.emissive.copy(BLACK);
      mats.signZh.emissiveIntensity = 0;
    }

    // 6. 局部建筑洗墙泛光
    entranceLight.visible = isNight || isSunset;
    entranceLight.intensity = isNight ? 260 : isSunset ? 38 : 0;
    soffitUpLight.visible = isNight || isSunset;
    soffitUpLight.intensity = isNight ? 185 : isSunset ? 24 : 0;
  }

  group.userData = {
    name: '梅赛德斯-奔驰文化中心（原 2010 上海世博会演艺中心）',
    units: 'meter',
    up: '+Y',
    facade: '+Z',
    origin: '建筑台基中心 XZ (0,0)',
    minY: 0,
    spec: T,
    updateLightingMode,
  };
  group.updateLightingMode = updateLightingMode;

  return group;
}
