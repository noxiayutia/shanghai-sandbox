/**
 * 中华艺术宫（原 2010 上海世博会中国馆 · 东方之冠） —— 精修 3D 模型与程序化 PBR 材质套件
 * ===========================================================================
 * 1 世界单位 = 1 米，+Y 向上，正面 +Z（经 layout yawDeg=180 后朝北面向世博轴与梅奔），最低点 y = 0。
 *
 * 严格锁死空间边界：
 *   - 坐标/朝向由 config/bund-layout.js 控制（at: [390, 6020], yawDeg: 180）
 *   - 总高 68.75 m（与 layout height: 68.8 一致，屋顶 132×132 m）
 *   - 占地范围严格落在 X ∈ [-75, 75]、Z ∈ [-66, 97]（匹配 footprint 156×165, padOffset [0, 15]）
 *
 * 参照多视图（04_正立面平视实景 / 05_45度斜视透视 / 06_高空鸟瞰顶视布局 / 07_仰视底部斗拱细节）精修要点：
 *   1. 五层出挑「东方之冠」纵横交叉斗拱叠梁：每层外伸出真实方头梁端 + 梁端方形浮雕篆纹盖板（InstancedMesh）
 *   2. 斗拱层底面深炭灰钢肋百叶吊顶（图 07 仰视特写）+ 斗拱层间大幅内凹深色玻璃幕墙与竖向格栅立挺
 *   3. 四组双拼中国红巨柱（带内凹拉丝银灰竖向百叶槽）+ 中央宏伟贯通门洞与标志性斜向观光扶梯廊道
 *   4. 高空九宫格屋顶花园与中央回字形下沉采光中庭（图 06 鸟瞰布局）+ 顶层叠篆纹样带与女儿墙红格栅
 *   5. 92 m 宽浅白花岗岩大台阶、同心圆放射铺装、东西两侧竖向金属格栅辅翼、旗杆列与前广场
 *   6. 完整白昼/黄金日落/璀璨夜景三态切换：红体零平涂自发光，由 2 盏暖红/暖金仰打 PointLight 塑出斗拱雕塑层次
 */

import * as THREE from 'three';
import { mergeGroupByMaterial } from './merge-by-material.js';

export const CHINA_ART_PALACE_SPEC = {
  tierCount: 5,
  tierFirstHalf: 42,
  tierRise: 6,
  tierH: 6,
  tierBeamH: 2.45,
  tierBeamT: 2.8,
  reveal: 1.65,
  coreHalf: 26,
  coreW: 10,
  columnH: 27,
  gateH: 21,
  coreBoxHalf: 35,
  platformY: 6,
  stairSteps: 12,
  stairRise: 0.5,
  stairRun: 2,
  stairW: 92,
  plazaW: 150,
  plazaD: 34,
  wingW: 30,
  wingD: 18,
  wingH: 8,
  wingX: 60,
};

/* -------------------------------------------------------------------------- */
/* 工具函数                                                                    */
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
      fill: noop,
      stroke: noop,
      fillText: noop,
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

function addBox(parent, w, h, d, x, y, z, mat, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (name) m.name = name;
  parent.add(m);
  return m;
}

/* -------------------------------------------------------------------------- */
/* 程序化 PBR 材质套件（零外部图片依赖）                                         */
/* -------------------------------------------------------------------------- */

function createChinaRedCladdingTextures(baseHex = '#be2b2f', seed = 301001) {
  const rng = mulberry32(seed);
  const base = new THREE.Color(baseHex);
  const br = Math.round(base.r * 255);
  const bg = Math.round(base.g * 255);
  const bb = Math.round(base.b * 255);

  const map = makeTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);

      // 故宫红瓦楞铝板微色差（中国馆实景采用多色阶中国红组合）
      const rows = 16;
      const cols = 8;
      const rh = h / rows;
      const cw = w / cols;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const d = Math.round((rng() - 0.5) * 16);
          ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, br + d))},${Math.min(255, Math.max(0, bg + Math.round(d * 0.45)))},${Math.min(255, Math.max(0, bb + Math.round(d * 0.45)))})`;
          ctx.fillRect(c * cw + 1, r * rh + 1, cw - 2, rh - 2);
        }
      }

      // 细密水平金属板分缝 + 竖向接缝
      ctx.strokeStyle = 'rgba(72, 14, 16, 0.45)';
      ctx.lineWidth = 1.5;
      for (let r = 0; r <= rows; r += 1) {
        ctx.beginPath();
        ctx.moveTo(0, r * rh);
        ctx.lineTo(w, r * rh);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(80, 18, 20, 0.34)';
      ctx.lineWidth = 1.2;
      for (let c = 0; c <= cols; c += 1) {
        ctx.beginPath();
        ctx.moveTo(c * cw, 0);
        ctx.lineTo(c * cw, h);
        ctx.stroke();
      }
    },
    { srgb: true, repeat: [2, 1] },
  );

  const roughnessMap = makeTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#787878'; // 烤漆缎面金属
      ctx.fillRect(0, 0, w, h);
      const rows = 16;
      const rh = h / rows;
      ctx.strokeStyle = '#c4c4c4';
      ctx.lineWidth = 1.5;
      for (let r = 0; r <= rows; r += 1) {
        ctx.beginPath();
        ctx.moveTo(0, r * rh);
        ctx.lineTo(w, r * rh);
        ctx.stroke();
      }
    },
    { srgb: false, repeat: [2, 1] },
  );

  const bumpMap = makeTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#c8c8c8';
      ctx.fillRect(0, 0, w, h);
      const rows = 16;
      const rh = h / rows;
      ctx.strokeStyle = '#404040';
      ctx.lineWidth = 1.8;
      for (let r = 0; r <= rows; r += 1) {
        ctx.beginPath();
        ctx.moveTo(0, r * rh);
        ctx.lineTo(w, r * rh);
        ctx.stroke();
      }
    },
    { srgb: false, repeat: [2, 1] },
  );

  return { map, roughnessMap, bumpMap };
}

function createSoffitLouverTextures() {
  // 图 07 仰视特写：斗拱横梁之间的深炭灰密集钢肋百叶吊顶
  const map = makeTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#20262b';
      ctx.fillRect(0, 0, w, h);
      const slats = 32;
      const step = w / slats;
      for (let i = 0; i < slats; i += 1) {
        ctx.fillStyle = '#384148';
        ctx.fillRect(i * step + 2, 0, step * 0.45, h);
        ctx.fillStyle = '#151a1e';
        ctx.fillRect(i * step + step * 0.55, 0, step * 0.45, h);
      }
      ctx.fillStyle = '#2b3238';
      for (let y = 0; y < h; y += 64) {
        ctx.fillRect(0, y, w, 5);
      }
    },
    { srgb: true, repeat: [4, 4] },
  );

  const bumpMap = makeTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#303030';
      ctx.fillRect(0, 0, w, h);
      const slats = 32;
      const step = w / slats;
      ctx.fillStyle = '#dcdcdc';
      for (let i = 0; i < slats; i += 1) {
        ctx.fillRect(i * step + 1, 0, step * 0.45, h);
      }
    },
    { srgb: false, repeat: [4, 4] },
  );

  return { map, bumpMap };
}

function createTierGlassTextures() {
  const rng = mulberry32(301002);
  const cols = 40;

  const map = makeTexture(
    1024,
    128,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#19222b');
      grad.addColorStop(0.5, '#273542');
      grad.addColorStop(1, '#1a242e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const cw = w / cols;
      for (let c = 0; c < cols; c += 1) {
        const v = 28 + Math.round(rng() * 18);
        ctx.fillStyle = `rgb(${v},${v + 12},${v + 22})`;
        ctx.fillRect(c * cw + 2, 8, cw - 4, h - 16);
      }

      // 细密深灰竖向遮阳格栅
      ctx.fillStyle = '#5a636b';
      for (let c = 0; c <= cols; c += 1) {
        ctx.fillRect(c * cw - 1.5, 0, 3, h);
      }
      ctx.fillRect(0, 0, w, 6);
      ctx.fillRect(0, h - 6, w, 6);
    },
    { srgb: true, clampT: true },
  );

  const roughnessMap = makeTexture(
    512,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#242424';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#b4b4b4';
      const cw = w / cols;
      for (let c = 0; c <= cols; c += 1) ctx.fillRect(c * cw - 1, 0, 2, h);
    },
    { srgb: false, clampT: true },
  );

  // 夜景：斗拱层间内凹玻璃透出克制暖白/暖金室内展厅光格
  const emissiveMap = makeTexture(
    1024,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      for (let c = 0; c < cols; c += 1) {
        if (rng() < 0.36) continue;
        const pick = rng();
        ctx.fillStyle = pick < 0.58 ? '#ffcf82' : '#fff0d4';
        ctx.globalAlpha = 0.42 + rng() * 0.44;
        ctx.fillRect(c * cw + 4, 16, cw - 8, h - 32);
      }
      ctx.globalAlpha = 1;
    },
    { srgb: true, clampT: true },
  );

  return { map, roughnessMap, emissiveMap };
}

function createSealCapTextures() {
  // 图 07 特写：斗拱梁端头方形中国红浮雕叠篆盖板
  const drawSeal = (ctx, w, h, bg, fg) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.lineWidth = 7;
    ctx.strokeRect(32, 32, w - 64, h - 64);

    // 几何回纹 / 叠篆笔画
    ctx.beginPath();
    ctx.moveTo(52, 52);
    ctx.lineTo(w - 52, 52);
    ctx.moveTo(52, h - 52);
    ctx.lineTo(w - 52, h - 52);
    ctx.moveTo(w / 2, 32);
    ctx.lineTo(w / 2, h - 32);
    ctx.moveTo(52, h / 2);
    ctx.lineTo(w - 52, h / 2);
    ctx.stroke();

    ctx.lineWidth = 5;
    ctx.strokeRect(72, 72, w - 144, h - 144);
  };

  const map = makeTexture(256, 256, (ctx, w, h) => drawSeal(ctx, w, h, '#8f1b20', '#e4635e'), {
    srgb: true,
    clampT: true,
  });
  const bumpMap = makeTexture(256, 256, (ctx, w, h) => drawSeal(ctx, w, h, '#404040', '#f0f0f0'), {
    srgb: false,
    clampT: true,
  });
  return { map, bumpMap };
}

function createSealBandTexture() {
  return makeTexture(
    1024,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#82191e';
      ctx.fillRect(0, 0, w, h);
      for (let g = 0; g < 3; g += 1) {
        const gx = 70 + g * 320;
        for (let r = 0; r < 2; r += 1) {
          for (let c = 0; c < 5; c += 1) {
            const x = gx + c * 52;
            const y = 20 + r * 48;
            ctx.fillStyle = '#b93f41';
            ctx.fillRect(x, y, 40, 38);
            ctx.fillStyle = '#e8c49b';
            ctx.fillRect(x + 8, y + 8, 8, 22);
            ctx.fillRect(x + 24, y + 8, 8, 22);
            ctx.fillRect(x + 8, y + 23, 24, 6);
          }
        }
      }
    },
    { srgb: true, clampT: true },
  );
}

function createColumnSlotTextures() {
  // 图 04 / 05：巨柱立面中嵌入的浅灰银金属百叶竖槽
  const map = makeTexture(
    128,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#b9bdbd';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 12) {
        ctx.fillStyle = '#8b9196';
        ctx.fillRect(0, y, w, 4);
        ctx.fillStyle = '#d8dcd8';
        ctx.fillRect(0, y + 4, w, 3);
      }
    },
    { srgb: true, repeat: [1, 2] },
  );
  const bumpMap = makeTexture(
    128,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#909090';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 6) {
        ctx.fillStyle = '#383838';
        ctx.fillRect(0, y, w, 2);
        ctx.fillStyle = '#e4e4e4';
        ctx.fillRect(0, y + 2, w, 2);
      }
    },
    { srgb: false, repeat: [1, 2] },
  );
  return { map, bumpMap };
}

function createSignMaterial() {
  const tex = makeTexture(
    1024,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#15181c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#c49b56';
      ctx.lineWidth = 8;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.fillStyle = '#f3dca8';
      ctx.font = 'bold 136px "Microsoft YaHei", "SimHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const step = (w - 120) / 5;
      const chars = '中华艺术宫';
      for (let i = 0; i < 5; i += 1) {
        ctx.fillText(chars[i], 60 + step * (i + 0.5), h / 2 + 4);
      }
    },
    { srgb: true, clampT: true },
  );
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.42,
    metalness: 0.25,
  });
}

function createCirclePavingMaterial() {
  const tex = makeTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      ctx.strokeStyle = 'rgba(116, 112, 104, 0.82)';
      for (const r of [70, 100, 132, 170, 210, 240]) {
        ctx.lineWidth = r === 210 ? 9 : 5;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.lineWidth = 4;
      for (let i = 0; i < 24; i += 1) {
        const a = (i / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 135, cy + Math.sin(a) * 135);
        ctx.lineTo(cx + Math.cos(a) * 205, cy + Math.sin(a) * 205);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(116, 112, 104, 0.48)';
      ctx.beginPath();
      ctx.arc(cx, cy, 46, 0, Math.PI * 2);
      ctx.fill();
    },
    { srgb: true, clampT: true },
  );
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.88,
    metalness: 0.02,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createPlazaStoneTextures() {
  const rng = mulberry32(301003);
  const map = makeTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#7e8180';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const d = Math.round((rng() - 0.5) * 14);
          ctx.fillStyle = `rgb(${126 + d},${128 + d},${126 + d})`;
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
        }
      }
      for (let i = 0; i < 3200; i += 1) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(32,34,36,0.12)';
        ctx.fillRect(rng() * w, rng() * h, 2, 2);
      }
      ctx.strokeStyle = 'rgba(70, 74, 76, 0.48)';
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
    { srgb: true, repeat: [6, 2] },
  );
  return { map };
}

/* -------------------------------------------------------------------------- */
/* 主工厂：createChinaArtPalace                                                */
/* -------------------------------------------------------------------------- */

export function createChinaArtPalace() {
  const S = CHINA_ART_PALACE_SPEC;
  const L = {
    ground: 0,
    plazaTop: 0.4,
    platform: S.platformY,
    gateTop: S.platformY + S.gateH,
    colTop: S.platformY + S.columnH,
    tierTop: S.platformY + S.columnH + S.tierCount * S.tierH,
    roofPlateTop: S.platformY + S.columnH + S.tierCount * S.tierH + 3,
  };
  const topHalf = S.tierFirstHalf + (S.tierCount - 1) * S.tierRise; // 66 m (132×132 m)
  const passageHalf = S.coreHalf - S.coreW / 2; // 21 m

  // 1. 构建程序化 PBR 材质套件
  const redMainTex = createChinaRedCladdingTextures('#c22b2f', 301001);
  const redDarkTex = createChinaRedCladdingTextures('#8d1e22', 301011);
  const soffitTex = createSoffitLouverTextures();
  const glassTex = createTierGlassTextures();
  const sealCapTex = createSealCapTextures();
  const colSlotTex = createColumnSlotTextures();
  const plazaTex = createPlazaStoneTextures();

  const mats = {
    redMain: new THREE.MeshStandardMaterial({
      map: redMainTex.map,
      roughnessMap: redMainTex.roughnessMap,
      bumpMap: redMainTex.bumpMap,
      bumpScale: 0.14,
      roughness: 0.52,
      metalness: 0.28,
      envMapIntensity: 0.72,
    }),
    redDark: new THREE.MeshStandardMaterial({
      map: redDarkTex.map,
      roughnessMap: redDarkTex.roughnessMap,
      bumpMap: redDarkTex.bumpMap,
      bumpScale: 0.12,
      roughness: 0.58,
      metalness: 0.24,
      envMapIntensity: 0.56,
    }),
    redBright: null,
    coreDark: null,
    soffitLouver: new THREE.MeshStandardMaterial({
      map: soffitTex.map,
      bumpMap: soffitTex.bumpMap,
      bumpScale: 0.22,
      roughness: 0.62,
      metalness: 0.48,
      envMapIntensity: 0.55,
    }),
    tierGlass: new THREE.MeshStandardMaterial({
      map: glassTex.map,
      roughnessMap: glassTex.roughnessMap,
      emissiveMap: glassTex.emissiveMap,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.22,
      metalness: 0.65,
      envMapIntensity: 1.28,
    }),
    glassDeep: new THREE.MeshStandardMaterial({
      color: 0x1c252e,
      roughness: 0.28,
      metalness: 0.58,
      envMapIntensity: 0.95,
    }),
    atriumSkylight: new THREE.MeshStandardMaterial({
      color: 0xdce4e8,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.24,
      metalness: 0.35,
      envMapIntensity: 1.15,
    }),
    colSlot: new THREE.MeshStandardMaterial({
      map: colSlotTex.map,
      bumpMap: colSlotTex.bumpMap,
      bumpScale: 0.15,
      roughness: 0.52,
      metalness: 0.45,
      envMapIntensity: 0.78,
    }),
    sealCap: new THREE.MeshStandardMaterial({
      map: sealCapTex.map,
      bumpMap: sealCapTex.bumpMap,
      bumpScale: 0.24,
      roughness: 0.56,
      metalness: 0.26,
    }),
    sealBand: new THREE.MeshStandardMaterial({
      map: createSealBandTexture(),
      roughness: 0.58,
      metalness: 0.22,
    }),
    escalatorMetal: new THREE.MeshStandardMaterial({
      color: 0x2b323a,
      roughness: 0.46,
      metalness: 0.55,
    }),
    silverMetal: new THREE.MeshStandardMaterial({
      color: 0xd2d6d8,
      roughness: 0.36,
      metalness: 0.68,
      envMapIntensity: 1.05,
    }),
    plaza: new THREE.MeshStandardMaterial({
      map: plazaTex.map,
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: 0.36,
    }),
    road: new THREE.MeshStandardMaterial({
      color: 0x35393e,
      roughness: 0.92,
      metalness: 0.02,
    }),
    roadLine: null,
    stair: new THREE.MeshStandardMaterial({
      color: 0xd8d8d3,
      roughness: 0.86,
      metalness: 0.03,
      envMapIntensity: 0.42,
    }),
    stairEdge: new THREE.MeshStandardMaterial({
      color: 0xb2b4b0,
      roughness: 0.84,
      metalness: 0.05,
    }),
    passageFloor: null,
    goldTrim: new THREE.MeshStandardMaterial({
      color: 0xc9a45c,
      roughness: 0.42,
      metalness: 0.62,
    }),
    wing: null,
    wingLine: new THREE.MeshStandardMaterial({
      color: 0x868c90,
      roughness: 0.58,
      metalness: 0.42,
    }),
    wingTop: null,
    green: new THREE.MeshStandardMaterial({
      color: 0x4b6e3e,
      roughness: 0.94,
      metalness: 0,
    }),
    poster: null,
    signText: createSignMaterial(),
    circlePaving: createCirclePavingMaterial(),
  };
  mats.redBright = mats.redMain;
  mats.coreDark = mats.redDark;
  mats.roadLine = mats.stair;
  mats.passageFloor = mats.stairEdge;
  mats.wing = mats.stairEdge;
  mats.wingTop = mats.stair;
  mats.poster = mats.redMain;

  const raw = new THREE.Group();
  raw.name = 'ChinaArtPalaceRaw';

  // 收集用于 InstancedMesh 的变换矩阵
  const sealCapMatrices = [];
  const mullionMatrices = [];
  const wingLouverMatrices = [];
  const dummy = new THREE.Object3D();

  /* ---------------- A. 前广场、大台阶与同心圆铺装 ---------------- */
  {
    addBox(raw, S.plazaW, 0.4, S.plazaD, 0, 0.2, 68, mats.plaza);
    addBox(raw, S.plazaW, 0.06, 12, 0, 0.43, 91, mats.road);
    for (let i = -3; i <= 3; i += 1) {
      addBox(raw, 13, 0.02, 0.45, i * 22, 0.47, 91, mats.roadLine);
    }

    const riseTotal = S.platformY - L.plazaTop;
    const runTotal = S.stairSteps * S.stairRun;
    const slopeAng = Math.atan2(riseTotal, runTotal);
    const slopeLen = Math.hypot(riseTotal, runTotal);
    const zBot = S.coreHalf + S.coreW / 2 + runTotal;
    const zTop = S.coreHalf + S.coreW / 2;

    const ramp = addBox(
      raw,
      S.stairW,
      0.6,
      slopeLen,
      0,
      (L.plazaTop + S.platformY) / 2,
      (zBot + zTop) / 2,
      mats.stair,
    );
    ramp.rotation.x = slopeAng;

    for (let i = 0; i < S.stairSteps; i += 1) {
      const t = (i + 0.5) / S.stairSteps;
      const z = zBot - t * runTotal;
      const y = L.plazaTop + t * riseTotal + 0.31;
      const stepEdge = addBox(raw, S.stairW, 0.14, 0.45, 0, y, z, mats.stairEdge);
      stepEdge.rotation.x = slopeAng;
    }

    const circleDecal = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), mats.circlePaving);
    circleDecal.rotation.x = -Math.PI / 2 + slopeAng;
    circleDecal.position.set(0, L.plazaTop + riseTotal / 2 + 0.34, (zBot + zTop) / 2);
    raw.add(circleDecal);

    addBox(raw, S.stairW, 0.5, 8, 0, S.platformY - 0.25, 22, mats.stair);

    // 两侧灯柱与绿化槽
    for (const side of [-1, 1]) {
      for (const lz of [30, 42]) {
        addBox(raw, 0.28, 7.2, 0.28, side * (S.stairW / 2 + 1.2), L.plazaTop + 3.6, lz, mats.silverMetal);
        addBox(raw, 1.6, 0.2, 0.5, side * (S.stairW / 2 + 1.2), L.plazaTop + 7.2, lz, mats.silverMetal);
      }
      addBox(raw, 12, 1.0, 26, side * 68, 0.9, 38, mats.green);
      addBox(raw, 12, 2.0, 0.8, side * 68, 1.4, 51, mats.wingTop);
    }

    // 广场前缘高耸旗杆列（图 04 实景显著特征，3 根位于正面广场前侧）
    for (const fx of [-26, -13, 0, 13, 26]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 24, 8), mats.silverMetal);
      pole.position.set(fx, 12.4, 72);
      raw.add(pole);
      addBox(raw, 0.9, 0.6, 0.9, fx, 0.7, 72, mats.stairEdge);
    }
  }

  /* ---------------- B. 四组双拼中国红巨柱（含内凹银灰竖向百叶槽） ---------------- */
  {
    const ch = S.coreHalf;
    const cw = S.coreW;
    const py = S.platformY;
    const h = S.columnH;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * ch;
        const cz = sz * ch;
        // 主核心柱身
        addBox(raw, cw, h, cw, cx, py + h / 2, cz, mats.redMain);
        // 柱脚勒脚基座 + 柱顶加深过渡
        addBox(raw, cw + 1.3, 1.1, cw + 1.3, cx, py + 0.55, cz, mats.redDark);
        addBox(raw, cw + 0.8, 1.2, cw + 0.8, cx, py + h - 0.6, cz, mats.redDark);

        // 四面各两条浅灰银色金属百叶竖槽（图 04/05 标志性双拼巨柱分缝，加外凸窄红肋框出真实凹槽感）
        for (const offset of [-2.2, 2.2]) {
          addBox(raw, 1.55, h - 2.2, 0.28, cx + offset, py + h / 2, cz + cw / 2 + 0.08, mats.colSlot);
          addBox(raw, 1.55, h - 2.2, 0.28, cx + offset, py + h / 2, cz - cw / 2 - 0.08, mats.colSlot);
          addBox(raw, 0.28, h - 2.2, 1.55, cx + cw / 2 + 0.08, py + h / 2, cz + offset, mats.colSlot);
          addBox(raw, 0.28, h - 2.2, 1.55, cx - cw / 2 - 0.08, py + h / 2, cz + offset, mats.colSlot);
        }
        // 外凸红竖柱肋增强凹凸层次
        for (const offset of [-4.4, 0, 4.4]) {
          addBox(raw, 0.9, h - 1.6, 0.32, cx + offset, py + h / 2, cz + cw / 2 + 0.12, mats.redBright);
          addBox(raw, 0.9, h - 1.6, 0.32, cx + offset, py + h / 2, cz - cw / 2 - 0.12, mats.redBright);
          addBox(raw, 0.32, h - 1.6, 0.9, cx + cw / 2 + 0.12, py + h / 2, cz + offset, mats.redBright);
          addBox(raw, 0.32, h - 1.6, 0.9, cx - cw / 2 - 0.12, py + h / 2, cz + offset, mats.redBright);
        }
      }
    }
  }

  /* ---------------- C. 中央宏伟贯通大厅与斜向观光扶梯廊道 ---------------- */
  {
    const ph = passageHalf;
    const zSpan = S.coreHalf + S.coreW / 2; // 31 m
    const py = S.platformY;
    const gh = S.gateH;

    addBox(raw, ph * 2, 0.3, zSpan * 2, 0, py + 0.15, 0, mats.passageFloor);
    addBox(raw, 0.55, 0.03, zSpan * 2, 0, py + 0.32, 0, mats.goldTrim);
    // 大厅高空藻井式深红格栅顶棚
    addBox(raw, ph * 2, 0.6, zSpan * 2, 0, py + gh + 0.3, 0, mats.soffitLouver);
    for (let k = -7; k <= 7; k += 1) {
      addBox(raw, 0.5, 0.45, zSpan * 2, k * 2.6, py + gh - 0.1, 0, mats.redDark);
    }

    // 东西两侧深色幕墙内壁与立柱
    for (const side of [-1, 1]) {
      for (const [za, zb] of [[-zSpan, -9], [9, zSpan]]) {
        const len = zb - za;
        const zc = (za + zb) / 2;
        addBox(raw, 0.7, gh, len, side * ph, py + gh / 2, zc, mats.redDark);
        for (let i = 0; i < 6; i += 1) {
          const z = za + ((i + 0.5) * len) / 6;
          addBox(raw, 0.9, gh - 1.2, 0.55, side * (ph - 0.1), py + gh / 2, z, mats.redMain);
          addBox(raw, 0.8, gh - 1.6, 1.8, side * (ph - 0.05), py + gh / 2, z + 0.85, mats.glassDeep);
        }
      }
    }

    // 两道门架横梁与入口门框
    for (const zGate of [-zSpan, zSpan]) {
      addBox(raw, ph * 2 + 2, 1.3, 1.1, 0, py + gh, zGate, mats.redDark);
      addBox(raw, 1.1, gh, 1.1, -ph - 0.5, py + gh / 2, zGate, mats.redDark);
      addBox(raw, 1.1, gh, 1.1, ph + 0.5, py + gh / 2, zGate, mats.redDark);
    }

    // 标志性斜向跨越中庭的黑色钢构观光扶梯通道（图 04 / 05 均可一眼看到！）
    const escLen = 30;
    const esc1 = addBox(raw, 3.6, 2.4, escLen, -4.5, py + 9.2, 2, mats.escalatorMetal);
    esc1.rotation.x = -0.52;
    esc1.rotation.y = 0.26;
    const esc2 = addBox(raw, 3.6, 2.4, escLen, 4.5, py + 12.2, -2, mats.escalatorMetal);
    esc2.rotation.x = 0.52;
    esc2.rotation.y = -0.26;

    // 背面内门厅牌匾
    const innerSign = new THREE.Mesh(new THREE.PlaneGeometry(24, 3.2), mats.signText);
    innerSign.position.set(0, py + gh - 5.2, -zSpan + 0.65);
    raw.add(innerSign);
  }

  /* ---------------- D. 核心筒箱体 + 五层出挑「东方之冠」交叉斗拱 ---------------- */
  {
    const coreH = S.tierCount * S.tierH;
    addBox(raw, S.coreBoxHalf * 2, coreH, S.coreBoxHalf * 2, 0, L.colTop + coreH / 2, 0, mats.coreDark);

    const bT = S.tierBeamT;
    const bH = S.tierBeamH;
    const glassH = S.tierH - bH;

    for (let i = 0; i < S.tierCount; i += 1) {
      const half = S.tierFirstHalf + i * S.tierRise; // 42, 48, 54, 60, 66
      const y0 = L.colTop + i * S.tierH;
      const beamY = y0 + bH / 2;

      // 1) 四周主斗拱箱梁（外缘实心中国红叠梁）
      addBox(raw, 2 * half, bH, bT, 0, beamY, half - bT / 2, mats.redMain);
      addBox(raw, 2 * half, bH, bT, 0, beamY, -(half - bT / 2), mats.redMain);
      addBox(raw, bT, bH, 2 * half - 2 * bT, half - bT / 2, beamY, 0, mats.redMain);
      addBox(raw, bT, bH, 2 * half - 2 * bT, -(half - bT / 2), beamY, 0, mats.redMain);

      // 2) 斗拱底面深炭灰钢肋百叶吊顶（图 07 仰视特写核心特征！）
      const prevHalf = i === 0 ? S.coreBoxHalf : S.tierFirstHalf + (i - 1) * S.tierRise;
      const overhang = half - prevHalf;
      const soffitY = y0 + 0.14;
      addBox(raw, 2 * half - 1.2, 0.28, overhang + 1.2, 0, soffitY, half - overhang / 2 - 0.6, mats.soffitLouver);
      addBox(raw, 2 * half - 1.2, 0.28, overhang + 1.2, 0, soffitY, -(half - overhang / 2 - 0.6), mats.soffitLouver);
      addBox(raw, overhang + 1.2, 0.28, 2 * prevHalf, half - overhang / 2 - 0.6, soffitY, 0, mats.soffitLouver);
      addBox(raw, overhang + 1.2, 0.28, 2 * prevHalf, -(half - overhang / 2 - 0.6), soffitY, 0, mats.soffitLouver);

      // 3) 纵横正交悬挑梁头（每面向外伸出真实方头斗拱端头，顶层严控在 67.2 m 内防越界）
      const beamCount = 4 + i;
      const span = half - 6.5;
      const stubOut = i === S.tierCount - 1 ? 1.1 : 2.1;
      const stubW = 2.45;
      for (let k = 0; k < beamCount; k += 1) {
        const pos = -span + (2 * span * k) / (beamCount - 1);

        // +Z 与 -Z 方向挑出梁端头
        for (const sz of [-1, 1]) {
          addBox(raw, stubW, bH * 0.96, stubOut + 1.2, pos, beamY, sz * (half + stubOut / 2 - 0.4), mats.redBright);
          // 端头方形浮雕篆纹盖板（收集进 InstancedMesh）
          dummy.position.set(pos, beamY, sz * (half + stubOut + 0.24));
          dummy.rotation.set(0, sz > 0 ? 0 : Math.PI, 0);
          dummy.scale.set(stubW * 0.92, bH * 0.9, 1);
          dummy.updateMatrix();
          sealCapMatrices.push(dummy.matrix.clone());
        }

        // +X 与 -X 方向挑出梁端头
        for (const sx of [-1, 1]) {
          addBox(raw, stubOut + 1.2, bH * 0.96, stubW, sx * (half + stubOut / 2 - 0.4), beamY, pos, mats.redBright);
          dummy.position.set(sx * (half + stubOut + 0.24), beamY, pos);
          dummy.rotation.set(0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
          dummy.scale.set(stubW * 0.92, bH * 0.9, 1);
          dummy.updateMatrix();
          sealCapMatrices.push(dummy.matrix.clone());
        }
      }

      // 4) 四角斗形厚实转角承托块
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(raw, 4.4, bH + 0.8, 4.4, sx * (half - 1.8), y0 + (bH + 0.8) / 2, sz * (half - 1.8), mats.redMain);
        }
      }

      // 5) 斗拱层间大幅内凹深色玻璃幕墙 + 真实竖向遮阳格栅立挺（InstancedMesh）
      const gHalf = half - S.reveal;
      const gY = y0 + bH + glassH / 2;
      for (const s of [-1, 1]) {
        addBox(raw, 2 * gHalf, glassH - 0.16, 0.22, 0, gY, s * gHalf, mats.tierGlass);
        addBox(raw, 0.22, glassH - 0.16, 2 * gHalf, s * gHalf, gY, 0, mats.tierGlass);
        // 内凹窗洞上下窗台板
        addBox(raw, 2 * gHalf, 0.16, S.reveal, 0, y0 + bH + 0.08, s * (gHalf + S.reveal / 2), mats.redDark);
        addBox(raw, S.reveal, 0.16, 2 * gHalf, s * (gHalf + S.reveal / 2), y0 + bH + 0.08, 0, mats.redDark);
      }

      // 每层四周竖向格栅立挺
      const mCount = 14 + i * 2;
      for (let m = 0; m <= mCount; m += 1) {
        const p = -gHalf + 1.2 + ((2 * gHalf - 2.4) * m) / mCount;
        for (const s of [-1, 1]) {
          dummy.position.set(p, gY, s * (gHalf + 0.35));
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.32, glassH - 0.2, 0.42);
          dummy.updateMatrix();
          mullionMatrices.push(dummy.matrix.clone());

          dummy.position.set(s * (gHalf + 0.35), gY, p);
          dummy.rotation.set(0, Math.PI / 2, 0);
          dummy.scale.set(0.32, glassH - 0.2, 0.42);
          dummy.updateMatrix();
          mullionMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  /* ---------------- E. 九宫格屋顶花园 + 中央回字形下沉采光中庭（图 06 鸟瞰） ---------------- */
  {
    const th = topHalf; // 66 m
    const y0 = L.tierTop; // 63 m
    const yTop = L.roofPlateTop; // 66 m

    // 顶层大檐板（厚 3 m）+ 下缘阴影压条
    addBox(raw, 2 * th, 3.0, 2 * th, 0, y0 + 1.5, 0, mats.redMain);
    addBox(raw, 2 * th + 1.2, 0.48, 2 * th + 1.2, 0, y0 + 0.24, 0, mats.redDark);

    // 屋顶四周红色宽女儿墙边框
    const rimW = 5.5;
    addBox(raw, 2 * th, 0.9, rimW, 0, yTop + 0.45, th - rimW / 2, mats.redMain);
    addBox(raw, 2 * th, 0.9, rimW, 0, yTop + 0.45, -(th - rimW / 2), mats.redMain);
    addBox(raw, rimW, 0.9, 2 * th - 2 * rimW, th - rimW / 2, yTop + 0.45, 0, mats.redMain);
    addBox(raw, rimW, 0.9, 2 * th - 2 * rimW, -(th - rimW / 2), yTop + 0.45, 0, mats.redMain);

    // 屋顶外圈浅白采光顶板与屋顶绿化条带（图 06 鸟瞰白色+绿带+红井字格）
    addBox(raw, 2 * th - 2 * rimW - 2, 0.2, 2 * th - 2 * rimW - 2, 0, yTop + 0.1, 0, mats.atriumSkylight);
    for (const gridPos of [-22, 22]) {
      addBox(raw, 2 * th - 2 * rimW, 0.55, 3.2, 0, yTop + 0.35, gridPos, mats.redDark);
      addBox(raw, 3.2, 0.55, 2 * th - 2 * rimW, gridPos, yTop + 0.35, 0, mats.redDark);
    }
    for (const gz of [-44, 44]) {
      addBox(raw, 88, 0.85, 5.5, 0, yTop + 0.5, gz, mats.green);
    }

    // 中央回字形抬升中庭体量（44×44 m，中央真正下沉 18×18 m 采光井，最高 y = 68.75 m）
    const ctrOut = 22;
    const ctrIn = 9;
    const ctrH = 2.75;
    const ringThick = ctrOut - ctrIn;
    addBox(raw, ctrOut * 2, ctrH, ringThick, 0, yTop + ctrH / 2, ctrIn + ringThick / 2, mats.redMain);
    addBox(raw, ctrOut * 2, ctrH, ringThick, 0, yTop + ctrH / 2, -(ctrIn + ringThick / 2), mats.redMain);
    addBox(raw, ringThick, ctrH, ctrIn * 2, ctrIn + ringThick / 2, yTop + ctrH / 2, 0, mats.redMain);
    addBox(raw, ringThick, ctrH, ctrIn * 2, -(ctrIn + ringThick / 2), yTop + ctrH / 2, 0, mats.redMain);
    // 中央采光井深色玻璃底板
    addBox(raw, ctrIn * 2, 0.3, ctrIn * 2, 0, yTop + 0.4, 0, mats.glassDeep);

    // 顶层檐口正背两面叠篆装饰带 + 两端白色斜条镂空格栅
    const bandFront = new THREE.Mesh(new THREE.PlaneGeometry(76, 2.2), mats.sealBand);
    bandFront.position.set(0, y0 + 1.5, th + 0.08);
    raw.add(bandFront);

    const bandBack = new THREE.Mesh(new THREE.PlaneGeometry(76, 2.2), mats.sealBand);
    bandBack.rotation.y = Math.PI;
    bandBack.position.set(0, y0 + 1.5, -th - 0.08);
    raw.add(bandBack);

    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i += 1) {
        const bar = addBox(raw, 0.48, 1.9, 0.14, side * (51 + i * 1.55), y0 + 1.5, th + 0.1, mats.silverMetal);
        bar.rotation.z = 0.34;
      }
    }
  }

  /* ---------------- F. 两侧现代竖向格栅辅翼与后侧辅房 ---------------- */
  {
    for (const side of [-1, 1]) {
      const wx = side * S.wingX;
      addBox(raw, S.wingW, S.wingH, S.wingD, wx, L.plazaTop + S.wingH / 2, 34, mats.wing);
      addBox(raw, S.wingW + 1.2, 0.6, S.wingD + 1.2, wx, L.plazaTop + 0.3, 34, mats.wingLine);
      addBox(raw, S.wingW, 0.4, S.wingD, wx, L.plazaTop + S.wingH, 34, mats.wingTop);

      // 辅翼正面细密竖向金属格栅（收集进 InstancedMesh）
      for (let k = -7; k <= 7; k += 1) {
        dummy.position.set(wx + k * 1.9, L.plazaTop + S.wingH / 2, 34 + S.wingD / 2 + 0.12);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.18, S.wingH - 0.6, 0.24);
        dummy.updateMatrix();
        wingLouverMatrices.push(dummy.matrix.clone());
      }
    }

    // 左侧辅翼黑底金字「中华艺术宫」灯箱 + 右侧辅翼展讯海报框
    const wingSign = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.4), mats.signText);
    wingSign.position.set(-S.wingX, L.plazaTop + 4.6, 34 + S.wingD / 2 + 0.28);
    raw.add(wingSign);
    addBox(raw, 8.5, 5.2, 0.16, S.wingX - 6, L.plazaTop + 4.6, 34 + S.wingD / 2 + 0.24, mats.poster);

    // 后侧低矮辅房与平台四周走道
    for (const side of [-1, 1]) {
      addBox(raw, 24, 6, 16, side * 50, L.plazaTop + 3, -46, mats.wing);
      addBox(raw, 24, 0.4, 16, side * 50, L.plazaTop + 6, -46, mats.wingTop);
    }
    const walkOffset = S.coreHalf + S.coreW / 2 + 6;
    for (const side of [-1, 1]) {
      addBox(raw, 12, 0.5, 92, side * walkOffset, S.platformY - 0.25, 0, mats.stair);
    }
    addBox(raw, 92, 0.5, 12, 0, S.platformY - 0.25, -walkOffset, mats.stair);
  }

  /* ---------------- G. 按材质合批 + InstancedMesh 高密度建筑构件 ---------------- */
  const group = mergeGroupByMaterial(raw);
  group.name = 'ChinaArtPalace';

  if (sealCapMatrices.length) {
    const capGeo = new THREE.PlaneGeometry(1, 1);
    const imCaps = new THREE.InstancedMesh(capGeo, mats.sealCap, sealCapMatrices.length);
    imCaps.name = 'DougongSealCaps';
    sealCapMatrices.forEach((m, i) => imCaps.setMatrixAt(i, m));
    imCaps.instanceMatrix.needsUpdate = true;
    group.add(imCaps);
  }

  if (mullionMatrices.length) {
    const mGeo = new THREE.BoxGeometry(1, 1, 1);
    const imMullions = new THREE.InstancedMesh(mGeo, mats.redDark, mullionMatrices.length);
    imMullions.name = 'TierGlassMullions';
    mullionMatrices.forEach((m, i) => imMullions.setMatrixAt(i, m));
    imMullions.instanceMatrix.needsUpdate = true;
    group.add(imMullions);
  }

  if (wingLouverMatrices.length) {
    const lGeo = new THREE.BoxGeometry(1, 1, 1);
    const imLouvers = new THREE.InstancedMesh(lGeo, mats.wingLine, wingLouverMatrices.length);
    imLouvers.name = 'WingFacadeLouvers';
    wingLouverMatrices.forEach((m, i) => imLouvers.setMatrixAt(i, m));
    imLouvers.instanceMatrix.needsUpdate = true;
    group.add(imLouvers);
  }

  /* ---------------- H. 夜景专属 2 盏暖红/暖金斗拱仰打泛光（白昼关闭） ---------------- */
  const coreUpLight = new THREE.PointLight(0xff8a3c, 0, 165, 1.32);
  coreUpLight.name = 'ChinaArtNightCoreUpLight';
  coreUpLight.position.set(0, 24, 0);
  coreUpLight.visible = false;
  group.add(coreUpLight);

  const frontUpLight = new THREE.PointLight(0xffb462, 0, 145, 1.45);
  frontUpLight.name = 'ChinaArtNightFrontUpLight';
  frontUpLight.position.set(0, 19, 58);
  frontUpLight.visible = false;
  group.add(frontUpLight);

  /* ---------------- I. 统一三态外观切换接口：updateLightingMode(mode) ---------------- */
  const WHITE = new THREE.Color(0xffffff);
  const BLACK = new THREE.Color(0x000000);
  const SUNSET_WARM = new THREE.Color(0xffd8a8);
  const ATRIUM_NIGHT = new THREE.Color(0xffdfa8);

  function updateLightingMode(mode) {
    const isNight = mode === 'night';
    const isSunset = mode === 'sunset';

    // 1. 红色斗拱主体、屋顶、广场、台阶、辅翼：严禁均匀平涂 emissive！仅调环境反射强度
    mats.redMain.envMapIntensity = isNight ? 0.24 : isSunset ? 0.65 : 0.72;
    mats.redDark.envMapIntensity = isNight ? 0.20 : isSunset ? 0.50 : 0.56;
    mats.redBright.envMapIntensity = isNight ? 0.26 : isSunset ? 0.70 : 0.78;
    mats.soffitLouver.envMapIntensity = isNight ? 0.18 : isSunset ? 0.48 : 0.55;
    mats.colSlot.envMapIntensity = isNight ? 0.24 : isSunset ? 0.70 : 0.78;
    mats.plaza.envMapIntensity = isNight ? 0.12 : isSunset ? 0.30 : 0.36;
    mats.stair.envMapIntensity = isNight ? 0.14 : isSunset ? 0.36 : 0.42;
    mats.wing.envMapIntensity = isNight ? 0.18 : isSunset ? 0.46 : 0.52;
    mats.silverMetal.envMapIntensity = isNight ? 0.28 : isSunset ? 0.92 : 1.05;

    // 2. 斗拱层间内凹玻璃幕墙：白昼通透天空反射，夜景透出克制暖白/暖金室内展厅灯格
    mats.tierGlass.envMapIntensity = isNight ? 0.28 : isSunset ? 1.08 : 1.28;
    if (isNight) {
      mats.tierGlass.emissive.copy(WHITE);
      mats.tierGlass.emissiveIntensity = 0.92;
    } else if (isSunset) {
      mats.tierGlass.emissive.copy(SUNSET_WARM);
      mats.tierGlass.emissiveIntensity = 0.24;
    } else {
      mats.tierGlass.emissive.copy(BLACK);
      mats.tierGlass.emissiveIntensity = 0;
    }

    // 3. 屋顶采光顶板与「中华艺术宫」灯箱：夜景微弱柔和点亮
    mats.atriumSkylight.envMapIntensity = isNight ? 0.26 : isSunset ? 0.95 : 1.15;
    if (isNight) {
      mats.atriumSkylight.emissive.copy(ATRIUM_NIGHT);
      mats.atriumSkylight.emissiveIntensity = 0.26;
      mats.signText.emissive.copy(WHITE);
      mats.signText.emissiveIntensity = 0.95;
    } else if (isSunset) {
      mats.atriumSkylight.emissive.copy(SUNSET_WARM);
      mats.atriumSkylight.emissiveIntensity = 0.1;
      mats.signText.emissive.copy(WHITE);
      mats.signText.emissiveIntensity = 0.32;
    } else {
      mats.atriumSkylight.emissive.copy(BLACK);
      mats.atriumSkylight.emissiveIntensity = 0;
      mats.signText.emissive.copy(BLACK);
      mats.signText.emissiveIntensity = 0;
    }

    // 4. 局部暖红/暖金仰打 PointLight：从下方照亮 5 层斗拱底面与四组巨柱，恢复雕塑级明暗层次
    coreUpLight.visible = isNight || isSunset;
    coreUpLight.intensity = isNight ? 840 : isSunset ? 95 : 0;
    frontUpLight.visible = isNight || isSunset;
    frontUpLight.intensity = isNight ? 360 : isSunset ? 55 : 0;
  }

  group.userData = {
    name: '中华艺术宫（原 2010 上海世博会中国馆 · 东方之冠）',
    units: 'meter',
    up: '+Y',
    facade: '+Z',
    origin: '建筑台基中心 XZ (0,0)',
    minY: 0,
    spec: S,
    updateLightingMode,
  };
  group.updateLightingMode = updateLightingMode;

  return group;
}
