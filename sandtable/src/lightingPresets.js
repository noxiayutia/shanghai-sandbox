/**
 * 材质质感强化 + 「白昼 / 黄金日落 / 璀璨夜景」一键氛围切换 + Bloom 后处理模块
 * ===========================================================================
 * 1. 精模材质区分与严谨夜景自发光边界：
 *    - 严禁给广场地台、台阶、地面铺装、屋顶主体设置均匀 emissive，夜景下保持暗石材/深炭灰受光质感。
 *    - 陆家嘴现代玻璃幕墙：温和暖日光灰底色（不再冷钢青）、白昼高环境反射、夜景自动压至 0.25~0.38。
 *    - 梅奔文化中心：金属飞碟壳体与立柱保持暗银灰受光，仅外圈腰线、底部玻璃幕墙、雨棚与屋顶零星亮环发光。
 *    - 中华艺术宫：压低斗拱红体自发光，配 2 盏局部暖红/暖金仰打 PointLight 凸显斗拱底面雕塑层次，广场保持暗石材。
 *    - 东方明珠：按部位克隆独立材质，球体具金属质感玫红/紫红渐变发光，塔尖克制微光不爆 Bloom。
 * 2. 城市路灯与地面夜间氛围（全 InstancedMesh + 零大量真实光源）：
 *    - 路灯灯头高自发光 + 灯杆正下方 AdditiveBlending 径向暖黄光晕贴片 + 主干道微弱暖边光晕。
 *    - 地表与道路最低暗部从纯黑托起至极暗蓝灰 (#0b1220)，使绿地、广场与路网自然衔接。
 * 3. 深色夜间 UI 与 3D 地标浮标同步自适应 + 白昼直出 / 日落夜景克制 Bloom。
 */

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { WARM_DAY, WARM_PALETTE } from './daylightTheme.js';

/* -------------------------------------------------------------------------- */
/* 确定性随机                                                                  */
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

/* -------------------------------------------------------------------------- */
/* 1. 程序化纹理：花岗岩 / 多色温夜景窗灯 / 地标发光 / 道路暖光晕                */
/* -------------------------------------------------------------------------- */

function createGraniteNoiseTexture(anisotropy = 8) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(9001);

  ctx.fillStyle = '#ece6db';
  ctx.fillRect(0, 0, size, size);

  const blockH = 32;
  const blockW = 64;
  for (let row = 0; row < size / blockH; row += 1) {
    const y = row * blockH;
    const offset = (row % 2) * (blockW / 2);
    for (let col = -1; col <= size / blockW + 1; col += 1) {
      const x = col * blockW + offset;
      const d = Math.round((rng() - 0.5) * 14);
      ctx.fillStyle = `rgb(${236 + d},${230 + d},${218 + d})`;
      ctx.fillRect(x + 1, y + 1, blockW - 2, blockH - 2);
    }
  }

  for (let i = 0; i < 4200; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,252,244,0.16)' : 'rgba(92,82,68,0.15)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 程序化多色温夜景窗灯贴图（emissiveMap）：
 * - 3 种色温随机分布：暖黄 (#ffcb6b)、中性白 (#fff3db)、冷青白 (#a9dcff)
 * - 约 30%~42% 楼层/房间随机熄灯，彻底打破配楼灯光千篇一律感
 */
function createNightWindowEmissiveMap(
  { style = 'tower', seed = 7701, warmWeight = 0.42, neutralWeight = 0.34, darkFloorProb = 0.24, roomOffProb = 0.34 } = {},
  anisotropy = 8,
) {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(seed);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  const isTower = style === 'tower';
  const isPuxi = style === 'puxi';
  const rows = isTower ? 26 : isPuxi ? 14 : 18;
  const cols = isTower ? 10 : isPuxi ? 8 : 6;
  const rh = h / rows;
  const cw = w / cols;

  for (let r = 0; r < rows; r += 1) {
    const floorDark = rng() < darkFloorProb;
    const floorLitProb = floorDark ? 0.08 : 1.0 - roomOffProb * (0.75 + rng() * 0.5);
    const floorTintRoll = rng();
    const y = r * rh;

    for (let c = 0; c < cols; c += 1) {
      if (rng() > floorLitProb) continue;

      const x = c * cw;
      const padX = isTower ? 2.4 : cw * 0.22;
      const padY = rh * 0.24;
      const ww = cw - padX * 2;
      const wh = rh * 0.52;

      const pick = rng() < 0.55 ? floorTintRoll : rng();
      if (pick < warmWeight) {
        ctx.fillStyle = rng() < 0.5 ? '#ffca68' : '#ffd88a';
      } else if (pick < warmWeight + neutralWeight) {
        ctx.fillStyle = rng() < 0.5 ? '#fff2d8' : '#f8f4e8';
      } else {
        ctx.fillStyle = rng() < 0.5 ? '#a8dcff' : '#c6e8ff';
      }

      ctx.globalAlpha = 0.42 + rng() * 0.56;
      ctx.fillRect(x + padX, y + padY, Math.max(1.5, ww), Math.max(1.5, wh));
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 夜间道路沥青贴图上的程序化暖色路灯光晕/光斑 emissiveMap（沿路缘形成柔和暖光节奏 + 极暗蓝灰路面基底）
 */
function createRoadNightEmissiveMap(anisotropy = 8) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 极暗午夜蓝灰路面基底，彻底告别纯黑死板色带
  ctx.fillStyle = '#152033';
  ctx.fillRect(0, 0, w, h);

  // 道路两侧路缘柔和暖黄路灯光晕带（UV.u ∈ [0,1] 跨路宽，UV.v 沿路长平铺）
  const leftEdge = ctx.createLinearGradient(0, 0, w * 0.34, 0);
  leftEdge.addColorStop(0, 'rgba(130, 92, 44, 0.52)');
  leftEdge.addColorStop(0.5, 'rgba(84, 62, 34, 0.22)');
  leftEdge.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = leftEdge;
  ctx.fillRect(0, 0, w * 0.34, h);

  const rightEdge = ctx.createLinearGradient(w, 0, w * 0.66, 0);
  rightEdge.addColorStop(0, 'rgba(130, 92, 44, 0.52)');
  rightEdge.addColorStop(0.5, 'rgba(84, 62, 34, 0.22)');
  rightEdge.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rightEdge;
  ctx.fillRect(w * 0.66, 0, w * 0.34, h);

  // 沿道路行进方向间隔分布的柔和路灯光斑池
  for (const py of [48, 176]) {
    for (const px of [24, w - 24]) {
      const g = ctx.createRadialGradient(px, py, 2, px, py, 58);
      g.addColorStop(0, 'rgba(220, 162, 82, 0.56)');
      g.addColorStop(0.5, 'rgba(165, 112, 48, 0.20)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, 58, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 隐约可见的中央标线反光微丝，让夜间路网走势一目了然
  ctx.fillStyle = 'rgba(160, 138, 92, 0.24)';
  ctx.fillRect(w / 2 - 2, 0, 4, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 上海中心大厦专属夜景贴图：柔和竖向/螺旋微光 + 9 道中庭环带 + 顶部冰蓝冠灯渐变
 */
function createShanghaiTowerNightEmissiveMap(anisotropy = 8) {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(63201);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  const rows = 44;
  const cols = 18;
  const rh = h / rows;
  const cw = w / cols;
  for (let r = 4; r < rows - 1; r += 1) {
    const floorDark = rng() < 0.28;
    const prob = floorDark ? 0.1 : 0.48;
    const y = r * rh;
    for (let c = 0; c < cols; c += 1) {
      if (rng() > prob) continue;
      const pick = rng();
      ctx.fillStyle = pick < 0.35 ? '#ffd68a' : pick < 0.68 ? '#eef4ff' : '#9ed8ff';
      ctx.globalAlpha = 0.28 + rng() * 0.42;
      ctx.fillRect(c * cw + 2, y + rh * 0.25, cw - 4, rh * 0.48);
    }
  }
  ctx.globalAlpha = 1;

  for (let s = 0; s < 6; s += 1) {
    const sx = ((s + 0.5) / 6) * w;
    const g = ctx.createLinearGradient(sx - 5, 0, sx + 5, 0);
    g.addColorStop(0, 'rgba(130, 205, 255, 0)');
    g.addColorStop(0.5, s % 2 === 0 ? 'rgba(165, 224, 255, 0.52)' : 'rgba(218, 240, 255, 0.32)');
    g.addColorStop(1, 'rgba(130, 205, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - 5, 0, 10, h * 0.94);
  }

  for (let z = 1; z <= 9; z += 1) {
    const y = Math.round((z / 9.5) * h);
    const rg = ctx.createLinearGradient(0, y - 4, 0, y + 4);
    rg.addColorStop(0, 'rgba(140, 212, 255, 0)');
    rg.addColorStop(0.5, 'rgba(170, 226, 255, 0.42)');
    rg.addColorStop(1, 'rgba(140, 212, 255, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, y - 4, w, 8);
  }

  const crownGrad = ctx.createLinearGradient(0, 0, 0, h * 0.16);
  crownGrad.addColorStop(0, 'rgba(168, 232, 255, 0.95)');
  crownGrad.addColorStop(0.45, 'rgba(110, 205, 255, 0.68)');
  crownGrad.addColorStop(1, 'rgba(80, 175, 245, 0)');
  ctx.fillStyle = crownGrad;
  ctx.fillRect(0, 0, w, h * 0.16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 外滩第一排历史建筑专用：低角度暖金色洗墙泛光贴图
 */
function createBundWashEmissiveMap(withWindows = false, anisotropy = 8) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(withWindows ? 8812 : 8811);

  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, '#c8832e');
  grad.addColorStop(0.32, '#f0a640');
  grad.addColorStop(0.68, '#a66824');
  grad.addColorStop(1, '#4c2d10');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const beams = 8;
  const bw = w / beams;
  for (let i = 0; i < beams; i += 1) {
    const cx = (i + 0.5) * bw;
    const bg = ctx.createRadialGradient(cx, h * 0.88, 2, cx, h * 0.52, bw * 1.45);
    bg.addColorStop(0, 'rgba(255, 214, 130, 0.58)');
    bg.addColorStop(0.55, 'rgba(255, 178, 76, 0.24)');
    bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }

  if (withWindows) {
    const rows = 8;
    const cols = 8;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (rng() < 0.36) continue;
        ctx.fillStyle = rng() < 0.72 ? 'rgba(255, 224, 148, 0.78)' : 'rgba(255, 242, 206, 0.68)';
        ctx.fillRect(c * cw + cw * 0.22, r * rh + rh * 0.24, cw * 0.56, rh * 0.52);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 东方明珠大球体专属：金属质感玫红/紫红渐变发光贴图
 */
function createOrientalPearlSphereEmissiveMap(variant = 'lower', anisotropy = 8) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (variant === 'upper') {
    grad.addColorStop(0.0, '#2a082c');
    grad.addColorStop(0.24, '#8e1b6e');
    grad.addColorStop(0.46, '#ff3f96');
    grad.addColorStop(0.54, '#ff68b6');
    grad.addColorStop(0.76, '#7a196e');
    grad.addColorStop(1.0, '#220728');
  } else {
    grad.addColorStop(0.0, '#26082a');
    grad.addColorStop(0.22, '#7d1b72');
    grad.addColorStop(0.45, '#e83490');
    grad.addColorStop(0.55, '#ff56a8');
    grad.addColorStop(0.78, '#6a1868');
    grad.addColorStop(1.0, '#1f0624');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let y = 16; y < h; y += 16) {
    const eqDist = Math.abs(y / h - 0.5) * 2;
    const alpha = Math.max(0.06, 0.42 * (1 - eqDist));
    ctx.fillStyle = `rgba(255, 198, 232, ${alpha.toFixed(2)})`;
    for (let x = 0; x < w; x += 12) {
      ctx.fillRect(x + 2, y, 5, 2.5);
    }
  }

  ctx.fillStyle = 'rgba(24, 4, 28, 0.26)';
  for (let x = 0; x < w; x += 32) {
    ctx.fillRect(x, 0, 2, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/* -------------------------------------------------------------------------- */
/* 2. 深蓝夜空渐变穹顶                                                         */
/* -------------------------------------------------------------------------- */

function createNightSkyDome(scale = 440000, brightnessScale = 1.0) {
  const mat = new THREE.ShaderMaterial({
    name: 'NightSkyShader',
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x020610) },
      midColor: { value: new THREE.Color(0x071226) },
      horizonColor: { value: new THREE.Color(0x14223a) },
      glowColor: { value: new THREE.Color(0x21304a) },
      uBrightness: { value: brightnessScale },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPosition;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPosition = wp.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 glowColor;
      uniform float uBrightness;
      varying vec3 vWorldPosition;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 dir = normalize(vWorldPosition - cameraPosition);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.24, 0.85, h));

        float horizonGlow = exp(-abs(dir.y) * 14.0);
        col += glowColor * horizonGlow * 0.34;

        if (dir.y > 0.18) {
          vec3 grid = dir * 480.0;
          vec3 starCell = floor(grid);
          vec3 f = fract(grid) - 0.5;
          float rnd = hash31(starCell);
          if (rnd > 0.9975) {
            float d = length(f);
            float pin = smoothstep(0.26, 0.04, d);
            float brightness = (rnd - 0.9975) / 0.0025;
            col += vec3(0.75, 0.85, 1.0) * pin * brightness * smoothstep(0.18, 0.55, dir.y) * 0.32;
          }
        }

        col *= uBrightness;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const dome = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  dome.name = 'NightSkyDome';
  dome.scale.setScalar(scale);
  dome.frustumCulled = false;
  dome.visible = false;
  return dome;
}

/* -------------------------------------------------------------------------- */
/* 3. 精模材质区分 + 夜景发光注册表                                            */
/* -------------------------------------------------------------------------- */

const LUJIAZUI_GLASS_IDS = new Set([
  'shanghai-tower',
  'swfc',
  'jin-mao',
  'ifc-towers',
  'aurora-plaza',
  'convention-center',
  'citigroup-tower',
  'exchange-plaza',
  'ocean-aquarium',
]);

const BUND_HISTORIC_IDS = new Set([
  'customs-house',
  'hsbc-building',
  'sassoon-house',
  'broadway-mansions',
  'post-office',
  'peoples-heroes-monument',
  'astor-house',
  'russian-consulate',
  'embankment-building',
]);

/** 严禁施加均匀夜景自发光的地面/广场/台阶/屋顶关键字 */
function isNoGlowSurfaceName(name = '') {
  const n = name.toLowerCase();
  return (
    n.includes('plaza') ||
    n.includes('pad') ||
    n.includes('step') ||
    n.includes('stair') ||
    n.includes('paving') ||
    n.includes('ground') ||
    n.includes('terrace') ||
    n.includes('roof') ||
    n.includes('plinth') ||
    n.includes('apron') ||
    n.includes('floor') ||
    n.includes('road') ||
    n.includes('grass')
  );
}

function isGlassLikeMaterial(mat, meshName = '') {
  if (isNoGlowSurfaceName(meshName)) return false;
  const n = meshName.toLowerCase();
  if (n.includes('glass') || n.includes('curtain') || n.includes('outer') || n.includes('sphere')) {
    return true;
  }
  if (mat.isMeshStandardMaterial && mat.roughness <= 0.42 && !n.includes('stone') && !n.includes('base')) {
    return true;
  }
  return false;
}

function upgradeLambertToStandard(mat, { map = null, roughness = 0.84, metalness = 0.04, envMapIntensity = 0.42, flatShading = true } = {}) {
  return new THREE.MeshStandardMaterial({
    color: mat.color ? mat.color.clone() : new THREE.Color(0xd5cec0),
    map: mat.map || map,
    transparent: mat.transparent,
    opacity: mat.opacity,
    side: mat.side,
    roughness,
    metalness,
    envMapIntensity,
    flatShading,
  });
}

function enhanceMaterialsAndBuildNightRegistry({
  terrainGroup,
  roadsGroup,
  pathsGroup,
  buildingsGroup,
  bridgesGroup,
  cityContextGroup,
  greenGroup,
  waterSystem,
  anisotropy,
}) {
  const graniteTex = createGraniteNoiseTexture(anisotropy);

  const towerNightMapA = createNightWindowEmissiveMap(
    { style: 'tower', seed: 7701, warmWeight: 0.36, neutralWeight: 0.34, darkFloorProb: 0.24, roomOffProb: 0.34 },
    anisotropy,
  );
  const towerNightMapB = createNightWindowEmissiveMap(
    { style: 'tower', seed: 7711, warmWeight: 0.52, neutralWeight: 0.3, darkFloorProb: 0.28, roomOffProb: 0.36 },
    anisotropy,
  );
  const towerNightMapC = createNightWindowEmissiveMap(
    { style: 'tower', seed: 7723, warmWeight: 0.24, neutralWeight: 0.32, darkFloorProb: 0.24, roomOffProb: 0.35 },
    anisotropy,
  );
  const puxiEmissiveMap = createNightWindowEmissiveMap(
    { style: 'puxi', seed: 7731, warmWeight: 0.66, neutralWeight: 0.24, darkFloorProb: 0.26, roomOffProb: 0.4 },
    anisotropy,
  );
  const slabEmissiveMap = createNightWindowEmissiveMap(
    { style: 'slab', seed: 7741, warmWeight: 0.62, neutralWeight: 0.26, darkFloorProb: 0.28, roomOffProb: 0.42 },
    anisotropy,
  );

  const shanghaiTowerNightMap = createShanghaiTowerNightEmissiveMap(anisotropy);
  const bundWashMap = createBundWashEmissiveMap(false, anisotropy);
  const bundFrontWindowWashMap = createBundWashEmissiveMap(true, anisotropy);
  const pearlLowerSphereMap = createOrientalPearlSphereEmissiveMap('lower', anisotropy);
  const pearlUpperSphereMap = createOrientalPearlSphereEmissiveMap('upper', anisotropy);
  const roadNightEmissiveMap = createRoadNightEmissiveMap(anisotropy);

  const nightTargets = [];
  const handledMats = new Set();
  const envScalableMats = [];
  const trackedEnvMats = new Set();
  const pearlSphereMats = [];
  // 梅奔屋顶零星点光源环（MeshBasicMaterial）与建筑分格线（LineBasicMaterial，夜景压暗去线框感）
  const arenaRoofDotMats = [];
  const arenaLineMats = [];
  // 世博双地标专属局部夜景 PointLight（白昼关闭、仅夜景开启，最多 4 盏零负担）
  const landmarkNightLights = [];
  // 拥有独立 updateLightingMode(mode) 接口的精模外观更新控制器
  const customLightingControllers = [];

  let crownLightStripsMesh = null;
  let streetLampGroundGlowsMesh = null;
  const lawnMaterials = [];
  let lujiazuiParkMat = null;
  let mingzhuhuanIslandMat = null;
  let urbanShrubsMat = null;
  // 背景配楼屋顶与机房材质（白昼柔和浅冷灰防高空黑灰麻点，夜景切回深炭灰防泛白）
  const bgRoofMats = [];
  const bgPentMats = [];
  const seenBgRoofMats = new Set();

  const trackEnvMat = (mat, nightCap = 0.34) => {
    if (!mat || !mat.isMeshStandardMaterial || trackedEnvMats.has(mat)) return;
    trackedEnvMats.add(mat);
    envScalableMats.push({
      mat,
      dayEnv: mat.envMapIntensity ?? 1.0,
      nightEnv: Math.min(mat.envMapIntensity ?? 1.0, nightCap),
    });
  };

  const registerTarget = (mat, config) => {
    if (!mat || handledMats.has(mat)) return;
    if (!('emissive' in mat)) return;
    handledMats.add(mat);
    nightTargets.push({
      mat,
      baseEmissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
      baseIntensity: mat.emissiveIntensity ?? 0,
      baseEmissiveMap: mat.emissiveMap || null,
      ...config,
    });
  };

  // A. 遍历现有 79 栋精模与占位建筑
  if (buildingsGroup) {
    for (const bGroup of buildingsGroup.children) {
      const id = bGroup.userData?.id || '';
      const kind = bGroup.userData?.kind || '';
      if (
        id === 'shanghai-tower' ||
        id === 'oriental-pearl' ||
        id === 'mercedes-benz-arena' ||
        id === 'china-art-palace'
      ) {
        const customBody = bGroup.children.find(
          (ch) => typeof ch.updateLightingMode === 'function' || typeof ch.userData?.updateLightingMode === 'function',
        );
        if (customBody) {
          customLightingControllers.push(customBody.updateLightingMode || customBody.userData.updateLightingMode);
          continue;
        }
      }
      const isLujiazuiGlass = LUJIAZUI_GLASS_IDS.has(id);
      const isBundHistoric = BUND_HISTORIC_IDS.has(id);
      const isOrientalPearl = id === 'oriental-pearl';
      const isChinaArt = id === 'china-art-palace';
      const isArena = id === 'mercedes-benz-arena';

      // 为世博双地标建立共享材质升级缓存，避免重复创建材质并精准区分广场/壳体/发光带
      const upgradedCache = new Map();

      // 梅奔文化中心：添加 2 盏极克制的局部冷白/冰蓝 PointLight（仅夜景开启，不投阴影）
      // 分别打亮入口雨棚/斜柱前缘与飞碟悬挑底面金属轮廓，绝不把大广场涂平
      if (isArena) {
        const entranceLight = new THREE.PointLight(0xd8eeff, 0, 115, 1.55);
        entranceLight.name = 'ArenaNightEntranceLight';
        entranceLight.position.set(0, 12.5, 58);
        entranceLight.visible = false;
        bGroup.add(entranceLight);
        landmarkNightLights.push({ light: entranceLight, nightIntensity: 260, sunsetIntensity: 38 });

        const underShellLight = new THREE.PointLight(0x88c8ff, 0, 115, 1.5);
        underShellLight.name = 'ArenaNightUnderShellLight';
        underShellLight.position.set(0, 12.0, 0);
        underShellLight.visible = false;
        bGroup.add(underShellLight);
        landmarkNightLights.push({ light: underShellLight, nightIntensity: 185, sunsetIntensity: 24 });
      }

      // 中华艺术宫：添加 2 盏暖红/暖金仰打局部 PointLight（仅夜景开启，不投阴影）
      // 从下往上照亮 5 层悬挑斗拱底面与四组巨柱，恢复斗拱层层受光/背光的雕塑级明暗层次，
      // 同时在入口与柱脚投出柔和暖光过渡，让大广场保持暗灰石材
      if (isChinaArt) {
        const coreUpLight = new THREE.PointLight(0xff8a3c, 0, 155, 1.32);
        coreUpLight.name = 'ChinaArtNightCoreUpLight';
        coreUpLight.position.set(0, 24, 0);
        coreUpLight.visible = false;
        bGroup.add(coreUpLight);
        landmarkNightLights.push({ light: coreUpLight, nightIntensity: 840, sunsetIntensity: 95 });

        const frontUpLight = new THREE.PointLight(0xffb25e, 0, 140, 1.48);
        frontUpLight.name = 'ChinaArtNightFrontUpLight';
        frontUpLight.position.set(0, 19, 60);
        frontUpLight.visible = false;
        bGroup.add(frontUpLight);
        landmarkNightLights.push({ light: frontUpLight, nightIntensity: 360, sunsetIntensity: 55 });
      }

      bGroup.traverse((obj) => {
        // 梅奔文化中心自带的 LineSegments 广场与屋顶分格线（LineBasicMaterial 不受光照，夜景需压暗防 CAD 线框感）
        if (isArena && (obj.isLineSegments || obj.isLine) && obj.material && obj.material.isLineBasicMaterial) {
          if (!upgradedCache.has(obj.material)) {
            const cloned = obj.material.clone();
            upgradedCache.set(obj.material, cloned);
            arenaLineMats.push({
              mat: cloned,
              dayColor: cloned.color.clone(),
              dayOpacity: cloned.opacity,
              nightColor: new THREE.Color(0x283446),
              nightOpacity: 0.22,
            });
          }
          obj.material = upgradedCache.get(obj.material);
          return;
        }

        if (!obj.isMesh || !obj.material) return;
        if (obj.name === 'Pad') return;

        // 梅奔文化中心屋顶零星点光源环（MeshBasicMaterial 0xf0f0ec）：保留屋顶冷白/冰蓝点光
        if (isArena && obj.material.isMeshBasicMaterial) {
          const hex = obj.material.color ? obj.material.color.getHex() : 0;
          if (hex === 0xf0f0ec) {
            if (!upgradedCache.has(obj.material)) {
              const cloned = obj.material.clone();
              upgradedCache.set(obj.material, cloned);
              arenaRoofDotMats.push({
                mat: cloned,
                dayColor: new THREE.Color(0xd8dcd8),
                nightColor: new THREE.Color(0x9ce0ff),
              });
            }
            obj.material = upgradedCache.get(obj.material);
          }
          return;
        }

        if (obj.material.isMeshBasicMaterial) return;

        const hasUv = Boolean(obj.geometry && obj.geometry.getAttribute('uv'));

        // 1. 东方明珠：按部件克隆独立材质
        if (isOrientalPearl) {
          let parentName = '';
          let p = obj;
          while (p && p !== bGroup) {
            parentName += ` ${p.name}`;
            p = p.parent;
          }
          const inLower = parentName.includes('LowerSphere');
          const inUpper = parentName.includes('UpperSphere');
          const inCapsuleGroup = parentName.includes('CapsuleAndAntenna');
          const inTrunk = parentName.includes('Trunk');
          const inLegs = parentName.includes('Legs');

          const mat = Array.isArray(obj.material) ? obj.material[0].clone() : obj.material.clone();
          obj.material = mat;

          const geoType = obj.geometry?.type || '';
          const posY = obj.position?.y ?? 0;

          if (inLower || inUpper) {
            if (geoType === 'IcosahedronGeometry') {
              mat.flatShading = false;
              mat.roughness = 0.24;
              mat.metalness = 0.72;
              mat.envMapIntensity = 1.45;
              mat.needsUpdate = true;
              trackEnvMat(mat, 0.38);

              pearlSphereMats.push({
                mat,
                dayColor: mat.color.clone(),
                sunsetColor: new THREE.Color(inUpper ? 0xc28a9a : 0xba8494),
                nightColor: new THREE.Color(inUpper ? 0x6a2356 : 0x5d1d4d),
              });
              registerTarget(mat, {
                emissiveMap: inUpper ? pearlUpperSphereMap : pearlLowerSphereMap,
                nightColor: new THREE.Color(0xffffff),
                nightIntensity: inUpper ? 1.24 : 1.12,
                sunsetColor: new THREE.Color(0xe688b4),
                sunsetIntensity: 0.22,
              });
            } else if (geoType === 'CylinderGeometry') {
              mat.roughness = 0.18;
              mat.metalness = 0.65;
              mat.envMapIntensity = 1.4;
              trackEnvMat(mat, 0.36);
              registerTarget(mat, {
                nightColor: new THREE.Color(0xffe4b5),
                nightIntensity: 0.92,
                sunsetIntensity: 0.2,
              });
            } else {
              mat.roughness = 0.26;
              mat.metalness = 0.68;
              trackEnvMat(mat, 0.36);
              registerTarget(mat, {
                nightColor: new THREE.Color(0xff52a8),
                nightIntensity: 1.02,
                sunsetIntensity: 0.24,
              });
            }
          } else if (inCapsuleGroup) {
            if (geoType === 'IcosahedronGeometry') {
              mat.flatShading = false;
              mat.roughness = 0.24;
              mat.metalness = 0.72;
              mat.envMapIntensity = 1.4;
              mat.needsUpdate = true;
              trackEnvMat(mat, 0.38);
              pearlSphereMats.push({
                mat,
                dayColor: mat.color.clone(),
                sunsetColor: new THREE.Color(0xbe7290),
                nightColor: new THREE.Color(0x6d2556),
              });
              registerTarget(mat, {
                emissiveMap: pearlUpperSphereMap,
                nightColor: new THREE.Color(0xffc6e0),
                nightIntensity: 0.96,
                sunsetColor: new THREE.Color(0xff98c6),
                sunsetIntensity: 0.22,
              });
            } else if (posY > 356) {
              mat.roughness = 0.32;
              mat.metalness = 0.72;
              trackEnvMat(mat, 0.34);
              const isTipRing = geoType === 'TorusGeometry';
              registerTarget(mat, {
                nightColor: new THREE.Color(isTipRing ? 0xff7a7a : 0xffcfb0),
                nightIntensity: isTipRing ? 0.68 : 0.3,
                sunsetIntensity: 0.06,
              });
            } else {
              mat.roughness = 0.45;
              mat.metalness = 0.4;
              trackEnvMat(mat, 0.3);
              registerTarget(mat, {
                nightColor: new THREE.Color(geoType === 'TorusGeometry' ? 0xff62b2 : 0xaac4ea),
                nightIntensity: geoType === 'TorusGeometry' ? 0.82 : 0.22,
                sunsetIntensity: 0.05,
              });
            }
          } else if (inTrunk) {
            if (geoType === 'IcosahedronGeometry') {
              mat.flatShading = false;
              mat.roughness = 0.28;
              mat.metalness = 0.65;
              mat.needsUpdate = true;
              trackEnvMat(mat, 0.34);
              pearlSphereMats.push({
                mat,
                dayColor: mat.color.clone(),
                sunsetColor: new THREE.Color(0xb87692),
                nightColor: new THREE.Color(0x581f48),
              });
              registerTarget(mat, {
                nightColor: new THREE.Color(0xd23e96),
                nightIntensity: 0.56,
                sunsetIntensity: 0.14,
              });
            } else {
              trackEnvMat(mat, 0.28);
            }
          } else if (inLegs) {
            trackEnvMat(mat, 0.28);
            registerTarget(mat, {
              nightColor: new THREE.Color(0x98bce8),
              nightIntensity: 0.2,
              sunsetIntensity: 0.04,
            });
          } else {
            trackEnvMat(mat, 0.28);
          }
          return;
        }

        // 2. 梅赛德斯-奔驰文化中心夜景重做：
        //    - 飞碟壳体、底面、檐口、斜柱：暗银灰受光金属材质，彻底关闭均匀蓝光；
        //    - 广场、台阶、草坡、通道地面：高粗糙度暗石材/草坡，严禁任何自发光；
        //    - 仅外圈腰线玻璃带 (0x536a73)、底部环形玻璃幕墙 (0x2f4046 / 0x1d2a30)、雨棚玻璃 (0x8fc3c9) 发冷白/冰蓝光。
        if (isArena) {
          const origMat = obj.material;
          if (!upgradedCache.has(origMat)) {
            const hex = origMat.color ? origMat.color.getHex() : 0x888888;
            // 识别飞碟外圈腰线玻璃带 (5466995 = 0x536b73) / 底部玻璃幕墙 / 弧形雨棚玻璃 (9422537 = 0x8fc6c9)
            const isBeltGlass = hex === 0x536b73; // corniceGlass
            const isLowerCurtain = hex === 0x2f4046; // glass
            const isInnerCurtain = hex === 0x1d2a30; // glassInner
            const isCanopyGlass = hex === 0x8fc6c9; // glassPale
            // 识别金属飞碟壳体与斜柱
            const isShellMetal =
              hex === 0xd9dbd8 || // shell
              hex === 0xb9bdbc || // shellEdge
              hex === 0xa9aeae || // soffit
              hex === 0xdfe2df || // cornicePale
              hex === 0xb9c0bd || // corniceFrame
              hex === 0xe3e1db || // strut
              hex === 0xeeeae1;   // rib

            const nextMat = upgradeLambertToStandard(origMat, {
              roughness: isBeltGlass || isLowerCurtain || isCanopyGlass ? 0.2 : isShellMetal ? 0.36 : 0.92,
              metalness: isBeltGlass || isLowerCurtain ? 0.55 : isShellMetal ? 0.54 : 0.02,
              envMapIntensity: isShellMetal ? 0.95 : isBeltGlass ? 1.15 : 0.28,
              flatShading: !isShellMetal,
            });
            upgradedCache.set(origMat, nextMat);
            trackEnvMat(nextMat, isShellMetal ? 0.36 : 0.22);

            if (isBeltGlass) {
              // 飞碟外圈标志性冰蓝/冷白发光腰带
              registerTarget(nextMat, {
                nightColor: new THREE.Color(0x90d8ff),
                nightIntensity: 1.55,
                sunsetIntensity: 0.3,
              });
            } else if (isLowerCurtain) {
              // 底部环形玻璃幕墙柔和冷白/冰蓝内透光
              registerTarget(nextMat, {
                nightColor: new THREE.Color(0x7ac6ff),
                nightIntensity: 0.72,
                sunsetIntensity: 0.16,
              });
            } else if (isInnerCurtain) {
              registerTarget(nextMat, {
                nightColor: new THREE.Color(0x529ae0),
                nightIntensity: 0.42,
                sunsetIntensity: 0.08,
              });
            } else if (isCanopyGlass) {
              // 入口弧形雨棚与圆形采光顶柔和冷白微光
              registerTarget(nextMat, {
                nightColor: new THREE.Color(0xb8e4ff),
                nightIntensity: 0.58,
                sunsetIntensity: 0.12,
              });
            }
            // 注意：广场 (0x9a9b98)、台阶 (0xd2d3ce)、草坡 (0x4e7145)、壳体 (0xd9dbd8) 均绝不注册 emissive！
          }
          obj.material = upgradedCache.get(origMat);
          return;
        }

        // 3. 中华艺术宫夜景重做：
        //    - 广场、台阶、道路、附属裙房、绿地、屋顶盖板：暗灰高粗糙度材质，严禁任何自发光；
        //    - 红色斗拱与巨柱：大幅压低自发光（0.02~0.08），由局部仰打暖光 PointLight 照出层层斗拱底面立体明暗；
        //    - 仅斗拱层间内凹玻璃带 (0x2c353c) 透出克制暖白内光。
        if (isChinaArt) {
          const origMat = obj.material;
          if (!upgradedCache.has(origMat)) {
            const hex = origMat.color ? origMat.color.getHex() : 0x888888;
            const isMainRed = hex === 0xc02a2f; // red
            const isLightRed = hex === 0xdb4a4c; // redLight
            const isDarkRed = hex === 0x8e1e22 || hex === 0x6d2327; // redDark / coreDark
            const isRedBody = isMainRed || isLightRed || isDarkRed;
            const isGlass = hex === 0x2c353c; // glass（斗拱层间内凹玻璃）
            const isGlassDeep = hex === 0x1e252c; // glassDeep

            const nextMat = upgradeLambertToStandard(origMat, {
              roughness: isGlass || isGlassDeep ? 0.24 : isRedBody ? 0.58 : 0.92,
              metalness: isGlass ? 0.48 : isRedBody ? 0.12 : 0.02,
              envMapIntensity: isGlass ? 0.9 : isRedBody ? 0.45 : 0.24,
              flatShading: true,
            });
            upgradedCache.set(origMat, nextMat);
            trackEnvMat(nextMat, isRedBody ? 0.26 : 0.2);

            if (isMainRed || isLightRed) {
              // 极克制微弱底红（0.07），绝不发亮糊成一片，立体明暗完全交由仰打 PointLight 呈现
              registerTarget(nextMat, {
                nightColor: new THREE.Color(0x9a1e1c),
                nightIntensity: isLightRed ? 0.09 : 0.07,
                sunsetIntensity: 0.02,
              });
            } else if (isDarkRed) {
              registerTarget(nextMat, {
                nightColor: new THREE.Color(0x6b1414),
                nightIntensity: 0.02,
                sunsetIntensity: 0.0,
              });
            } else if (isGlass) {
              // 斗拱层间凹进玻璃带透出克制暖金白室内光
              registerTarget(nextMat, {
                nightColor: new THREE.Color(0xffd28c),
                nightIntensity: 0.48,
                sunsetIntensity: 0.12,
              });
            } else if (isGlassDeep) {
              registerTarget(nextMat, {
                nightColor: new THREE.Color(0xe8a862),
                nightIntensity: 0.24,
                sunsetIntensity: 0.05,
              });
            }
            // 注意：大广场 (0x747574)、台阶 (0xdcdcd7)、道路 (0x35373a)、附属用房 (0xb6b8b6)、屋顶盖板 (0xa83133) 均严禁自发光！
          }
          obj.material = upgradedCache.get(origMat);
          return;
        }

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];

        for (let mi = 0; mi < mats.length; mi += 1) {
          let mat = mats[mi];
          if (!mat || mat.isMeshBasicMaterial) continue;

          // 4. 陆家嘴现代玻璃幕墙类精模
          if (isLujiazuiGlass) {
            // 严禁给广场地台、台阶、屋顶主体加自发光
            if (isNoGlowSurfaceName(obj.name)) {
              if (mat.isMeshStandardMaterial) {
                mat.roughness = Math.max(mat.roughness, 0.88);
                mat.metalness = Math.min(mat.metalness, 0.05);
                mat.envMapIntensity = 0.26;
                trackEnvMat(mat, 0.22);
              }
              continue;
            }

            if (obj.name === 'AuroraLedScreen' || obj.name === 'Batch:CitigroupLedScreen' || obj.name === 'CitigroupLedScreen') {
              trackEnvMat(mat, 0.32);
              registerTarget(mat, {
                emissiveMap: mat.map || mat.emissiveMap,
                nightColor: new THREE.Color(0xffffff),
                nightIntensity: 1.15,
                sunsetIntensity: 0.45,
              });
              continue;
            }

            if (id === 'shanghai-tower') {
              if (obj.name === 'ShanghaiTowerOuterCurtain') {
                mat.color.setHex(WARM_PALETTE.glazing.curtain);
                mat.roughness = 0.3;
                mat.metalness = 0.5;
                mat.envMapIntensity = 1.1;
                trackEnvMat(mat, 0.36);
                registerTarget(mat, {
                  emissiveMap: shanghaiTowerNightMap,
                  nightColor: new THREE.Color(0xffffff),
                  nightIntensity: 1.18,
                  sunsetIntensity: 0.22,
                });
              } else if (obj.name === 'ShanghaiTowerCrown') {
                mat.roughness = 0.32;
                mat.metalness = 0.55;
                mat.envMapIntensity = 1.1;
                trackEnvMat(mat, 0.34);
                registerTarget(mat, {
                  nightColor: new THREE.Color(0x7cd8ff),
                  nightIntensity: 1.15,
                  sunsetIntensity: 0.18,
                });
              } else if (obj.name === 'ShanghaiTowerAtriumRings') {
                trackEnvMat(mat, 0.32);
                registerTarget(mat, {
                  nightColor: new THREE.Color(0xa6dbff),
                  nightIntensity: 0.36,
                  sunsetIntensity: 0.06,
                });
              } else if (obj.name === 'ShanghaiTowerInnerCore') {
                trackEnvMat(mat, 0.28);
                registerTarget(mat, {
                  nightColor: new THREE.Color(0x4b7cb8),
                  nightIntensity: 0.22,
                  sunsetIntensity: 0.04,
                });
              } else {
                trackEnvMat(mat, 0.3);
              }
              continue;
            }

            if (id === 'swfc') {
              if (obj.name === 'SwfcCurtainWall') {
                mat.color.setHex(WARM_PALETTE.glazing.curtainPale);
                mat.roughness = 0.3;
                mat.metalness = 0.52;
                mat.envMapIntensity = 1.1;
                trackEnvMat(mat, 0.36);
                registerTarget(mat, {
                  emissiveMap: towerNightMapA,
                  nightColor: new THREE.Color(0xffffff),
                  nightIntensity: 1.02,
                  sunsetIntensity: 0.18,
                });
              } else if (obj.name === 'SwfcApertureRim') {
                trackEnvMat(mat, 0.34);
                registerTarget(mat, {
                  nightColor: new THREE.Color(0xf2f8ff),
                  nightIntensity: 1.62,
                  sunsetIntensity: 0.28,
                });
              } else if (obj.name === 'SwfcObservatoryStrip') {
                trackEnvMat(mat, 0.34);
                registerTarget(mat, {
                  nightColor: new THREE.Color(0xdcf2ff),
                  nightIntensity: 1.38,
                  sunsetIntensity: 0.22,
                });
              } else if (obj.name === 'SwfcSteelTrim') {
                trackEnvMat(mat, 0.32);
                registerTarget(mat, {
                  nightColor: new THREE.Color(0xc4dcf2),
                  nightIntensity: 0.24,
                  sunsetIntensity: 0.05,
                });
              } else {
                trackEnvMat(mat, 0.3);
              }
              continue;
            }

            if (id === 'jin-mao') {
              if (obj.name === 'JinMaoCrownGlow') {
                trackEnvMat(mat, 0.32);
                registerTarget(mat, {
                  nightColor: new THREE.Color(0xffd482),
                  nightIntensity: 1.32,
                  sunsetIntensity: 0.22,
                });
                continue;
              }
              if (obj.name === 'JinMaoEaves') {
                trackEnvMat(mat, 0.3);
                registerTarget(mat, {
                  nightColor: new THREE.Color(0xffca72),
                  nightIntensity: 0.44,
                  sunsetIntensity: 0.08,
                });
                continue;
              }
            }

            if (id === 'ifc-towers' && obj.name === 'IfcDiamondCrowns') {
              mat.roughness = 0.24;
              mat.metalness = 0.64;
              mat.envMapIntensity = 1.25;
              trackEnvMat(mat, 0.32);
              registerTarget(mat, {
                emissiveMap: towerNightMapC,
                nightColor: new THREE.Color(0x9bd0ff),
                nightIntensity: 0.52,
                sunsetIntensity: 0.08,
              });
              continue;
            }

            const nameLower = obj.name.toLowerCase();
            if (isGlassLikeMaterial(mat, obj.name)) {
              if (mat.isMeshStandardMaterial) {
                // 温和日光感：降低镜面金属度、放宽高光，让暖白基色与柔和高光主导，
                // 不再把冷蓝天空当作镜面硬反射（原 0.55 倍 / metalness≥0.66）
                mat.roughness = THREE.MathUtils.clamp(mat.roughness * 0.72, 0.18, 0.32);
                mat.metalness = Math.max(mat.metalness, 0.52);
                mat.envMapIntensity = 1.2;
                trackEnvMat(mat, 0.34);
              }
              if (hasUv) {
                registerTarget(mat, {
                  emissiveMap: id === 'ifc-towers' ? towerNightMapB : towerNightMapA,
                  nightColor: new THREE.Color(0xffffff),
                  nightIntensity: id === 'aurora-plaza' ? 1.08 : 1.05,
                  sunsetIntensity: 0.18,
                });
              } else {
                registerTarget(mat, {
                  nightColor: new THREE.Color(0x7ab4eb),
                  nightIntensity: 0.28,
                  sunsetIntensity: 0.06,
                });
              }
            } else if (mat.isMeshStandardMaterial) {
              mat.envMapIntensity = 0.9;
              trackEnvMat(mat, 0.3);
              if (nameLower.includes('crown')) {
                registerTarget(mat, {
                  nightColor: new THREE.Color(id === 'aurora-plaza' ? 0xffcf72 : 0xd2e8ff),
                  nightIntensity: id === 'aurora-plaza' ? 0.72 : 0.45,
                  sunsetIntensity: 0.1,
                });
              }
            }
            continue;
          }

          // 5. 外滩历史石材精模：低角度暖金色泛光打亮立面，严禁给广场/台阶/屋顶加均匀自发光
          if (isBundHistoric) {
            if (isNoGlowSurfaceName(obj.name)) {
              if (mat.isMeshLambertMaterial && !mat.map) {
                const upgraded = upgradeLambertToStandard(mat, { roughness: 0.9, metalness: 0.02, envMapIntensity: 0.26 });
                if (Array.isArray(obj.material)) obj.material[mi] = upgraded;
                else obj.material = upgraded;
                mat = upgraded;
              }
              trackEnvMat(mat, 0.22);
              continue;
            }

            const isMetalOrGlass =
              (mat.isMeshStandardMaterial && (mat.roughness < 0.45 || mat.metalness > 0.2)) ||
              (mat.color && mat.color.r < 0.35 && mat.color.g < 0.38 && mat.color.b < 0.42);

            if (!isMetalOrGlass) {
              if (mat.isMeshLambertMaterial && !mat.map) {
                const upgraded = upgradeLambertToStandard(mat, {
                  map: hasUv ? graniteTex : null,
                  roughness: 0.84,
                  metalness: 0.04,
                  envMapIntensity: 0.42,
                });
                if (Array.isArray(obj.material)) {
                  obj.material[mi] = upgraded;
                } else {
                  obj.material = upgraded;
                }
                mat = upgraded;
              } else if (mat.isMeshStandardMaterial) {
                mat.roughness = THREE.MathUtils.clamp(mat.roughness, 0.78, 0.88);
                mat.metalness = Math.min(mat.metalness, 0.06);
                mat.envMapIntensity = 0.42;
                if (!mat.map && hasUv) {
                  mat.map = graniteTex;
                  mat.needsUpdate = true;
                }
              }
              trackEnvMat(mat, 0.25);

              const useWashMap = hasUv && id !== 'customs-house';
              registerTarget(mat, {
                emissiveMap: useWashMap ? bundWashMap : null,
                nightColor: new THREE.Color(useWashMap ? 0xffc670 : 0xd48734),
                nightIntensity:
                  id === 'peoples-heroes-monument'
                    ? 0.36
                    : id === 'customs-house'
                      ? 0.26
                      : hasUv
                        ? 0.54
                        : 0.26,
                sunsetIntensity: 0.08,
              });
            } else {
              trackEnvMat(mat, 0.3);
              const nameLow = obj.name.toLowerCase();
              const isClock = nameLow.includes('clock');
              const isDarkGlass = nameLow.includes('glass');
              registerTarget(mat, {
                emissiveMap: isClock && mat.map ? mat.map : null,
                nightColor: new THREE.Color(isClock ? 0xffeec2 : isDarkGlass ? 0xffcb78 : 0xffcc6e),
                nightIntensity: isClock ? 1.05 : isDarkGlass ? 0.22 : 0.62,
                sunsetIntensity: isClock ? 0.2 : 0.1,
              });
            }
            continue;
          }

          // 6. 其余 79 栋内的占位建筑：区分浦东现代办公 vs 外滩第一排 vs 浦西内陆，压暗楼顶杜绝发白
          if (kind === 'placeholder' && mat.isMeshStandardMaterial) {
            const isPudong = bGroup.position.x > 400;
            const isBundFrontRow =
              !isPudong &&
              bGroup.position.x > -180 &&
              bGroup.position.z > -720 &&
              bGroup.position.z < 1150;
            const nameLower = obj.name.toLowerCase();
            const isRoofSlot =
              (Array.isArray(obj.material) && (mi === 2 || mi === 3)) ||
              nameLower.includes('penthouse') ||
              nameLower.includes('cap') ||
              isNoGlowSurfaceName(obj.name);

            if (isRoofSlot) {
              if (!seenBgRoofMats.has(mat)) {
                seenBgRoofMats.add(mat);
                bgRoofMats.push(mat);
              }
              mat.roughness = Math.max(mat.roughness, 0.9);
              mat.metalness = Math.min(mat.metalness, 0.04);
              mat.envMapIntensity = 0.26;
              trackEnvMat(mat, 0.22);
            } else {
              if (isPudong) {
                mat.roughness = 0.24;
                mat.metalness = 0.62;
                mat.envMapIntensity = 1.3;
                trackEnvMat(mat, 0.34);
              } else {
                mat.roughness = 0.85;
                mat.metalness = 0.04;
                mat.envMapIntensity = 0.4;
                trackEnvMat(mat, 0.24);
              }
              if (hasUv) {
                if (isBundFrontRow) {
                  registerTarget(mat, {
                    emissiveMap: bundFrontWindowWashMap,
                    nightColor: new THREE.Color(0xffc970),
                    nightIntensity: 0.92,
                    sunsetIntensity: 0.2,
                  });
                } else {
                  registerTarget(mat, {
                    emissiveMap: isPudong ? towerNightMapB : puxiEmissiveMap,
                    nightColor: new THREE.Color(isPudong ? 0xffffff : 0xffd284),
                    nightIntensity: isPudong ? 1.05 : 0.72,
                    sunsetIntensity: 0.16,
                  });
                }
              }
            }
          }
        }
      });
    }
  }

  // B. 背景配楼（cityContext.js）多色温错落窗灯 + 楼顶轮廓灯带 + 路灯灯头与地面光晕
  if (cityContextGroup) {
    cityContextGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;

      const matsAll = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let mi = 0; mi < matsAll.length; mi += 1) {
        const mm = matsAll[mi];
        if (!mm || !mm.isMeshStandardMaterial || seenBgRoofMats.has(mm)) continue;
        if (mm.name === 'BgBuildings:roofMat') {
          seenBgRoofMats.add(mm);
          bgRoofMats.push(mm);
        } else if (mm.name === 'BgBuildings:pentMat') {
          seenBgRoofMats.add(mm);
          bgPentMats.push(mm);
        }
      }

      if (obj.name === 'BgBuildings:crownLightStrips') {
        crownLightStripsMesh = obj;
        return;
      }

      if (obj.name === 'StreetLampGroundGlows') {
        streetLampGroundGlowsMesh = obj;
        return;
      }

      if (obj.name === 'MingzhuhuanCenterIsland' && obj.material.isMeshStandardMaterial) {
        mingzhuhuanIslandMat = obj.material;
        return;
      }

      if (obj.name === 'UrbanShrubs' && obj.material.isMeshStandardMaterial) {
        urbanShrubsMat = obj.material;
        return;
      }

      if (obj.name === 'BgBuildings:pudongGlass' || obj.name === 'BgBuildings:pudongTower') {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const sideMat = mats[0];
        if (sideMat && sideMat.isMeshStandardMaterial) {
          // 配楼玻璃：更柔和的半哑光，避免大量冷蓝镜面把远景天际线拉回钢青色
          sideMat.roughness = 0.4;
          sideMat.metalness = 0.4;
          sideMat.envMapIntensity = 1.0;
          trackEnvMat(sideMat, 0.3);
          registerTarget(sideMat, {
            emissiveMap: towerNightMapA,
            nightColor: new THREE.Color(0xffffff),
            nightIntensity: 1.12,
            sunsetIntensity: 0.18,
          });
        }
        if (mats[2]) trackEnvMat(mats[2], 0.22);
      } else if (obj.name === 'BgBuildings:pudongWarmOffice') {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const sideMat = mats[0];
        if (sideMat && sideMat.isMeshStandardMaterial) {
          sideMat.roughness = 0.52;
          sideMat.metalness = 0.25;
          sideMat.envMapIntensity = 0.85;
          trackEnvMat(sideMat, 0.28);
          registerTarget(sideMat, {
            emissiveMap: towerNightMapB,
            nightColor: new THREE.Color(0xffffff),
            nightIntensity: 1.0,
            sunsetIntensity: 0.16,
          });
        }
        if (mats[2]) trackEnvMat(mats[2], 0.22);
      } else if (obj.name === 'BgBuildings:pudongDarkGrid') {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const sideMat = mats[0];
        if (sideMat && sideMat.isMeshStandardMaterial) {
          sideMat.roughness = 0.26;
          sideMat.metalness = 0.58;
          sideMat.envMapIntensity = 1.25;
          trackEnvMat(sideMat, 0.32);
          registerTarget(sideMat, {
            emissiveMap: towerNightMapC,
            nightColor: new THREE.Color(0xffffff),
            nightIntensity: 1.1,
            sunsetIntensity: 0.18,
          });
        }
        if (mats[2]) trackEnvMat(mats[2], 0.22);
      } else if (obj.name === 'BgBuildings:setbacks') {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        if (mats[0]) trackEnvMat(mats[0], 0.28);
        if (mats[2]) trackEnvMat(mats[2], 0.22);
      } else if (obj.name === 'BgBuildings:penthouses') {
        trackEnvMat(obj.material, 0.22);
      } else if (obj.name === 'BgBuildings:puxiBlock') {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const sideMat = mats[0];
        if (sideMat && sideMat.isMeshStandardMaterial) {
          sideMat.roughness = 0.86;
          sideMat.metalness = 0.04;
          sideMat.envMapIntensity = 0.38;
          trackEnvMat(sideMat, 0.22);
          registerTarget(sideMat, {
            emissiveMap: puxiEmissiveMap,
            nightColor: new THREE.Color(0xffe0a4),
            nightIntensity: 0.68,
            sunsetIntensity: 0.12,
          });
        }
        if (mats[2]) trackEnvMat(mats[2], 0.2);
      } else if (obj.name === 'BgBuildings:residentialSlab') {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const sideMat = mats[0];
        if (sideMat && sideMat.isMeshStandardMaterial) {
          sideMat.roughness = 0.78;
          sideMat.metalness = 0.08;
          sideMat.envMapIntensity = 0.5;
          trackEnvMat(sideMat, 0.24);
          registerTarget(sideMat, {
            emissiveMap: slabEmissiveMap,
            nightColor: new THREE.Color(0xffe6b6),
            nightIntensity: 0.62,
            sunsetIntensity: 0.1,
          });
        }
        if (mats[2]) trackEnvMat(mats[2], 0.2);
      } else if (obj.name === 'BgBuildings:oldTownPlaster' || obj.name === 'BgBuildings:oldTownBrick') {
        // 浦西老城厢坡屋顶院落：粉墙/砖墙保持哑光，夜景只透出克制暖黄窗光
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const sideMat = mats[0];
        if (sideMat && sideMat.isMeshStandardMaterial) {
          sideMat.roughness = 0.92;
          sideMat.metalness = 0.02;
          sideMat.envMapIntensity = 0.3;
          trackEnvMat(sideMat, 0.2);
          registerTarget(sideMat, {
            emissiveMap: puxiEmissiveMap,
            nightColor: new THREE.Color(0xffe0a4),
            nightIntensity: 0.42,
            sunsetIntensity: 0.08,
          });
        }
      } else if (obj.name === 'BgBuildings:expoPavilion') {
        // 世博浦西工业风展馆：金属板半哑光，夜景通长玻璃带透出中性暖白
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const sideMat = mats[0];
        if (sideMat && sideMat.isMeshStandardMaterial) {
          sideMat.roughness = 0.55;
          sideMat.metalness = 0.18;
          sideMat.envMapIntensity = 0.6;
          trackEnvMat(sideMat, 0.24);
          registerTarget(sideMat, {
            emissiveMap: towerNightMapB,
            nightColor: new THREE.Color(0xfff0d2),
            nightIntensity: 0.6,
            sunsetIntensity: 0.12,
          });
        }
      } else if (obj.name === 'BgBuildings:puxiRoofSlabs' || obj.name === 'BgBuildings:puxiPitchRoofs') {
        // 浦西独立屋顶板 / 坡屋顶：只做环境反射收束，不参与夜景自发光
        trackEnvMat(obj.material, 0.18);
      } else if (obj.name === 'LilongGround:oldTown') {
        // 老城厢里弄街区石板地坪：白昼暖深灰，夜景极暗蓝灰底亮、绝不泛白成平板
        trackEnvMat(obj.material, 0.2);
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0x111a27),
          nightIntensity: 0.5,
          sunsetIntensity: 0.0,
        });
      } else if (obj.name === 'PsaHallWindows') {
        // 当代艺术博物馆主厂房高窗：夜间暖白展厅灯
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0xffd9a0),
          nightIntensity: 0.92,
          sunsetIntensity: 0.16,
        });
      } else if (obj.name === 'PsaChimneyThermometer') {
        // 烟囱温度计式微光带：日落微亮、夜景暖红
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0xffffff),
          nightIntensity: 1.25,
          sunsetIntensity: 0.32,
        });
      } else if (obj.name === 'PsaChimneyTopLight') {
        // 烟囱顶部红色航空障碍灯
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0xff1a12),
          nightIntensity: 3.2,
          sunsetIntensity: 0.7,
        });
      } else if (obj.name === 'StreetLampHeads') {
        // 暖黄色高亮路灯灯头，配合 Bloom 呈现细密夜间路灯星链
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0xffde8a),
          nightIntensity: 2.85,
          sunsetIntensity: 0.92,
        });
      } else if (obj.name === 'MingzhuhuanGlassRail') {
        trackEnvMat(obj.material, 0.34);
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0x74c6ff),
          nightIntensity: 0.72,
          sunsetIntensity: 0.14,
        });
      }
    });
  }

  // C. 跨河桥梁夜景轮廓泛光（南浦大桥 + 外白渡桥）
  if (bridgesGroup) {
    bridgesGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      let rootName = '';
      let p = obj;
      while (p && p !== bridgesGroup) {
        if (p.name.startsWith('Bridge:')) rootName = p.name;
        p = p.parent;
      }
      if (rootName === 'Bridge:nanpu') {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const lowerName = obj.name.toLowerCase();
        const isSign = lowerName.includes('sign');
        const isCable = lowerName.includes('cable');
        const isTower = lowerName.includes('tower') && !lowerName.includes('foundation');
        const isRailCap = lowerName.includes('railcap');
        const isRoadMesh = lowerName.includes('road');
        for (let mi = 0; mi < mats.length; mi += 1) {
          const m = mats[mi];
          if (!m || !('emissive' in m)) continue;
          if (isSign) {
            // 红色「南浦大桥」题字牌：夜景保持清晰鲜红自发光，不偏黄也不发白
            registerTarget(m, {
              nightColor: new THREE.Color(0xe03228),
              nightIntensity: 0.95,
              sunsetIntensity: 0.35,
            });
            continue;
          }
          // 主桥箱梁第 2 号材质（顶面沥青路面）或引桥路面：与城市沥青道路一致保持暗蓝灰底色
          const isRoadFace = (Array.isArray(obj.material) && mi === 2 && isRoadMesh) || (!Array.isArray(obj.material) && isRoadMesh);
          if (isRoadFace) {
            trackEnvMat(m, 0.26);
            registerTarget(m, {
              nightColor: new THREE.Color(0x182336),
              nightIntensity: 0.42,
              sunsetIntensity: 0.04,
            });
            continue;
          }
          trackEnvMat(m, 0.3);
          if (isCable) {
            registerTarget(m, {
              nightColor: new THREE.Color(0xffe6a8),
              nightIntensity: 0.92,
              sunsetIntensity: 0.14,
            });
          } else if (isTower) {
            registerTarget(m, {
              nightColor: new THREE.Color(0xffdfa0),
              nightIntensity: 0.68,
              sunsetIntensity: 0.12,
            });
          } else if (isRailCap) {
            // 主桥与浦西螺旋引桥、浦东下坡引桥护栏压顶柔和暖金轮廓灯带，夜景勾勒螺旋盘桥曲线
            registerTarget(m, {
              nightColor: new THREE.Color(0xffd890),
              nightIntensity: 0.48,
              sunsetIntensity: 0.08,
            });
          } else {
            registerTarget(m, {
              nightColor: new THREE.Color(0x3a4860),
              nightIntensity: 0.24,
              sunsetIntensity: 0.04,
            });
          }
        }
      } else if (rootName === 'Bridge:waibaidu') {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const isBridgeRoad = obj.name === 'Roadway';
        const isBridgeMark = obj.name === 'CenterLine' || obj.name === 'LaneLines';
        for (const m of mats) {
          if (!m || !('emissive' in m)) continue;
          if (isBridgeRoad) {
            // 桥内沥青与两岸道路保持一致的暗蓝灰夜景基底，不套桁架蓝色泛光
            trackEnvMat(m, 0.26);
            registerTarget(m, {
              nightColor: new THREE.Color(0x182336),
              nightIntensity: 0.45,
              sunsetIntensity: 0.04,
            });
          } else if (isBridgeMark) {
            trackEnvMat(m, 0.2);
            registerTarget(m, {
              nightColor: new THREE.Color(0x888476),
              nightIntensity: 0.22,
              sunsetIntensity: 0.02,
            });
          } else {
            trackEnvMat(m, 0.3);
            registerTarget(m, {
              nightColor: new THREE.Color(0x9ec8ff),
              nightIntensity: 0.38,
              sunsetIntensity: 0.06,
            });
          }
        }
      }
    });
  }

  // D. 地表、道路与滨江步道夜间最低暗部提亮（极暗蓝灰 #0b1220 + 道路路缘暖光斑，彻底告别纯黑死板地面）
  if (terrainGroup) {
    terrainGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.material || !obj.material.isMeshStandardMaterial) return;
      if (obj.name === 'PuxiFlatland' || obj.name === 'PudongSlope') {
        trackEnvMat(obj.material, 0.24);
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0x0b1220),
          nightIntensity: 0.85,
          sunsetIntensity: 0.0,
        });
      }
    });
  }

  if (roadsGroup) {
    roadsGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.material || !obj.material.isMeshStandardMaterial) return;
      trackEnvMat(obj.material, 0.26);
      const isAxis = obj.name === 'Road:expo-axis';
      const isMark = obj.name.startsWith('RoadMark:');
      const isPlainAsphalt = obj.name.startsWith('RoadTransition:') || obj.name.startsWith('RoadPlaza:');
      if (isMark) {
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0x888476),
          nightIntensity: 0.22,
          sunsetIntensity: 0.02,
        });
      } else if (isPlainAsphalt) {
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0x182336),
          nightIntensity: 0.45,
          sunsetIntensity: 0.04,
        });
      } else if (isAxis) {
        // 世博轴礼仪广场铺装：极暗蓝灰石材底亮 + 柔和暖边氛围，绝不发亮成平板
        registerTarget(obj.material, {
          emissiveMap: roadNightEmissiveMap,
          nightColor: new THREE.Color(0x8e9bb0),
          nightIntensity: 0.32,
          sunsetIntensity: 0.0,
        });
      } else {
        // 城市沥青主干道：暗蓝灰路面基底 + 路缘暖黄路灯光斑节奏，夜间清晰勾勒全城路网
        registerTarget(obj.material, {
          emissiveMap: roadNightEmissiveMap,
          nightColor: new THREE.Color(0xc2cad6),
          nightIntensity: 0.56,
          sunsetIntensity: 0.08,
        });
      }
    });
  }

  if (pathsGroup) {
    pathsGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.material || !obj.material.isMeshStandardMaterial) return;
      trackEnvMat(obj.material, 0.22);
      registerTarget(obj.material, {
        nightColor: new THREE.Color(0x0d1626),
        nightIntensity: 0.65,
        sunsetIntensity: 0.0,
      });
    });
  }

  // 外滩亲水平台挑台铺装与复古路灯球体夜景联动
  if (waterSystem && waterSystem.embankments) {
    waterSystem.embankments.traverse((obj) => {
      if (!obj.isMesh || !obj.material || !obj.material.isMeshStandardMaterial) return;
      if (obj.name === 'BundPromenadeLampGlobes') {
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0xffdfa0),
          nightIntensity: 2.35,
          sunsetIntensity: 0.85,
        });
      } else if (obj.name === 'BundViewingArcPaving') {
        trackEnvMat(obj.material, 0.22);
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0x0d1626),
          nightIntensity: 0.65,
          sunsetIntensity: 0.0,
        });
      }
    });
  }

  // E. 收集绿地草坪材质（黄金日落降饱和压暗，夜景也保持柔和极暗蓝绿暗部不死黑）
  if (greenGroup) {
    const seen = new Set();
    greenGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      if (obj.name.startsWith('ParkPath:') && obj.material.isMeshStandardMaterial) {
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0x111a28),
          nightIntensity: 0.55,
          sunsetIntensity: 0.0,
        });
        return;
      }
      if (obj.name.startsWith('ParkPond:') && obj.material.isMeshStandardMaterial) {
        // 园内景观水池：白昼深青蓝，日落泛暖，夜景只留极暗蓝绿水光不死黑
        trackEnvMat(obj.material, 0.28);
        registerTarget(obj.material, {
          nightColor: new THREE.Color(0x1d4257),
          nightIntensity: 0.55,
          sunsetIntensity: 0.08,
        });
        return;
      }
      if (!obj.name.startsWith('Green:')) return;
      if (obj.name === 'Green:lujiazui-park') {
        lujiazuiParkMat = obj.material;
      } else if (!seen.has(obj.material)) {
        seen.add(obj.material);
        lawnMaterials.push(obj.material);
      }
      registerTarget(obj.material, {
        nightColor: new THREE.Color(0x0a141c),
        nightIntensity: 0.72,
        sunsetIntensity: 0.0,
      });
    });
  }

  return {
    nightTargets,
    envScalableMats,
    pearlSphereMats,
    arenaRoofDotMats,
    arenaLineMats,
    landmarkNightLights,
    customLightingControllers,
    crownLightStripsMesh,
    streetLampGroundGlowsMesh,
    lawnMaterials,
    lujiazuiParkMat,
    mingzhuhuanIslandMat,
    urbanShrubsMat,
    bgRoofMats,
    bgPentMats,
    textures: [
      graniteTex,
      towerNightMapA,
      towerNightMapB,
      towerNightMapC,
      puxiEmissiveMap,
      slabEmissiveMap,
      shanghaiTowerNightMap,
      bundWashMap,
      bundFrontWindowWashMap,
      pearlLowerSphereMap,
      pearlUpperSphereMap,
      roadNightEmissiveMap,
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* 4. 三种氛围参数表（白昼 / 黄金日落 / 璀璨夜景）                               */
/* -------------------------------------------------------------------------- */

/**
 * 色调映射名称 → three 常量。日昼（WARM_DAY.toneMapping）默认使用 Neutral，
 * 让暖白立面更干净、灰部更通透；日落 / 夜景保留 ACESFilmic 的电影感高光。
 */
const TONE_MAPPING_BY_ID = {
  ACESFilmic: THREE.ACESFilmicToneMapping,
  Neutral: THREE.NeutralToneMapping,
};

export function resolveToneMapping(name) {
  return TONE_MAPPING_BY_ID[name] ?? THREE.ACESFilmicToneMapping;
}

// 「日昼」整份预设（天空 / 雾 / 光照 / 曝光 / 色调映射 / 水体 / 草坪 / 远景地坪）
// 全部来自 src/daylightTheme.js 的 WARM_DAY，这里是唯一调参数值的入口。
const PRESETS = {
  day: WARM_DAY,
  sunset: {
    label: '黄金日落',
    useNightDome: false,
    toneMapping: 'ACESFilmic',
    sky: {
      elevationDeg: 6.2,
      azimuthDeg: -66,
      turbidity: 8.5,
      rayleigh: 3.0,
      mieCoefficient: 0.007,
      mieDirectionalG: 0.85,
    },
    envIntensity: 0.56,
    fog: { color: 0xdeb08c, near: 7500, far: 36000 },
    sun: { color: 0xffa652, intensity: 3.15 },
    hemi: { sky: 0xf0a672, ground: 0x4b3f44, intensity: 0.52 },
    water: {
      waterColor: 0x1f3947,
      sunColor: 0xffb35c,
      distortionScale: 2.6,
      nightReflectBoost: 0.22,
      shoreGlowStrength: 0.16,
    },
    distantGround: { color: 0x9c8e80, seamColor: 0xa89684, nightCityGlow: 0.0 },
    bgRoof: { roof: 0xb4aba2, pent: 0xa89f96 },
    lawn: { lujiazui: 0x8a8572, other: 0x9c9884, island: 0x586348, shrubs: 0xc4bca8 },
    exposure: 1.02,
    bloom: { enabled: true, threshold: 0.88, strength: 0.22, radius: 0.45 },
    nightFactor: 0.25,
  },
  night: {
    label: '璀璨夜景',
    useNightDome: true,
    toneMapping: 'ACESFilmic',
    sky: {
      elevationDeg: 38,
      azimuthDeg: -20,
      turbidity: 2,
      rayleigh: 1,
      mieCoefficient: 0.003,
      mieDirectionalG: 0.8,
    },
    envIntensity: 0.26,
    fog: { color: 0x0b1220, near: 6200, far: 30000 },
    sun: { color: 0x6f96cc, intensity: 0.36 },
    // 地面半球光压低防楼顶发白，地色取极暗午夜蓝灰 #0e1728 承接建筑阴影与道路
    hemi: { sky: 0x172b4a, ground: 0x0e1728, intensity: 0.21 },
    water: {
      waterColor: 0x0a1c32,
      sunColor: 0x86b0e4,
      distortionScale: 2.35,
      nightReflectBoost: 1.0,
      shoreGlowStrength: 1.0,
    },
    distantGround: { color: 0x121a28, seamColor: 0x161f30, nightCityGlow: 1.0 },
    bgRoof: { roof: 0x343942, pent: 0x3d434c },
    lawn: { lujiazui: 0x525d57, other: 0x56615b, island: 0x354238, shrubs: 0x7a8580 },
    exposure: 1.06,
    bloom: { enabled: true, threshold: 0.86, strength: 0.34, radius: 0.46 },
    nightFactor: 1.0,
  },
};

function computeSunDir(elevationDeg, azimuthDeg) {
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg);
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta).normalize();
}

/* -------------------------------------------------------------------------- */
/* 5. 主入口：createLightingPresets                                            */
/* -------------------------------------------------------------------------- */

export function createLightingPresets({
  renderer,
  scene,
  camera,
  environment,
  waterSystem,
  terrainGroup,
  roadsGroup,
  pathsGroup,
  buildingsGroup,
  bridgesGroup,
  cityContextGroup,
  greenGroup,
  labelsGroup,
  labelsController,
  ambientTraffic,
}) {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const {
    nightTargets,
    envScalableMats,
    pearlSphereMats,
    arenaRoofDotMats,
    arenaLineMats,
    landmarkNightLights,
    customLightingControllers,
    crownLightStripsMesh,
    streetLampGroundGlowsMesh,
    lawnMaterials,
    lujiazuiParkMat,
    mingzhuhuanIslandMat,
    urbanShrubsMat,
    bgRoofMats,
    bgPentMats,
    textures,
  } = enhanceMaterialsAndBuildNightRegistry({
    terrainGroup,
    roadsGroup,
    pathsGroup,
    buildingsGroup,
    bridgesGroup,
    cityContextGroup,
    greenGroup,
    waterSystem,
    anisotropy,
  });

  const nightDome = createNightSkyDome(440000, 1.0);
  scene.add(nightDome);

  const envCache = new Map();
  if (environment.envRenderTarget) {
    envCache.set('day', environment.envRenderTarget);
  }

  function getOrBakeEnv(mode, preset, sunDir) {
    if (envCache.has(mode)) return envCache.get(mode);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const bakeScene = new THREE.Scene();

    let bakeObj;
    if (preset.useNightDome) {
      bakeObj = createNightSkyDome(50, 0.52);
      bakeObj.visible = true;
    } else {
      bakeObj = new Sky();
      bakeObj.scale.setScalar(50);
      const u = bakeObj.material.uniforms;
      const bakeCfg = preset.envSky ? { ...preset.sky, ...preset.envSky } : preset.sky;
      u['turbidity'].value = bakeCfg.turbidity;
      u['rayleigh'].value = bakeCfg.rayleigh;
      u['mieCoefficient'].value = bakeCfg.mieCoefficient;
      u['mieDirectionalG'].value = bakeCfg.mieDirectionalG;
      u['sunPosition'].value.copy(sunDir);
    }
    bakeScene.add(bakeObj);

    const rt = pmrem.fromScene(bakeScene, 0, 0.1, 100);
    bakeObj.geometry.dispose();
    bakeObj.material.dispose();
    pmrem.dispose();

    envCache.set(mode, rt);
    return rt;
  }

  const size = renderer.getSize(new THREE.Vector2());
  const dpr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x * dpr), Math.max(1, size.y * dpr), {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  });
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.34, 0.46, 0.86);
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  let currentMode = 'day';
  let useComposer = false;

  function applyMode(mode) {
    const preset = PRESETS[mode];
    if (!preset) return false;
    currentMode = mode;

    const isNight = mode === 'night';
    const isSunset = mode === 'sunset';
    const sunDir = computeSunDir(preset.sky.elevationDeg, preset.sky.azimuthDeg);

    // 1. 切换物理天空或深蓝夜空穹顶
    environment.sky.visible = !preset.useNightDome;
    nightDome.visible = preset.useNightDome;
    if (!preset.useNightDome) {
      const u = environment.sky.material.uniforms;
      u['turbidity'].value = preset.sky.turbidity;
      u['rayleigh'].value = preset.sky.rayleigh;
      u['mieCoefficient'].value = preset.sky.mieCoefficient;
      u['mieDirectionalG'].value = preset.sky.mieDirectionalG;
      u['sunPosition'].value.copy(sunDir);
    }

    // 2. 更新太阳方向与主光 / 半球光
    environment.sunDirection.copy(sunDir);
    if (typeof environment.syncSunBasis === 'function') {
      environment.syncSunBasis(sunDir);
    }
    environment.sunLight.color.setHex(preset.sun.color);
    environment.sunLight.intensity = preset.sun.intensity;
    environment.hemiLight.color.setHex(preset.hemi.sky);
    environment.hemiLight.groundColor.setHex(preset.hemi.ground);
    environment.hemiLight.intensity = preset.hemi.intensity;

    // 3. 重新烘焙/切换 PMREM 环境贴图，并同步夜景 envMapIntensity 收束
    const envRT = getOrBakeEnv(mode, preset, sunDir);
    scene.environment = envRT.texture;
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = preset.envIntensity;
    }
    for (let i = 0; i < envScalableMats.length; i += 1) {
      const item = envScalableMats[i];
      item.mat.envMapIntensity = isNight ? item.nightEnv : item.dayEnv;
    }

    // 4. 同步线性雾色与远景地平面（并按当前相机距离动态适配高空雾效）
    if (scene.fog && scene.fog.isFog) {
      scene.fog.color.setHex(preset.fog.color);
      scene.fog.near = preset.fog.near;
      scene.fog.far = preset.fog.far;
    } else {
      scene.fog = new THREE.Fog(preset.fog.color, preset.fog.near, preset.fog.far);
    }
    updateDynamicFog(lastFogState.cameraDistance, {
      isTopView: lastFogState.isTopView,
      immediate: true,
    });
    if (environment.distantGround && environment.distantGround.material) {
      environment.distantGround.material.color.setHex(preset.distantGround.color);
    }
    if (environment.distantGroundUniforms) {
      environment.distantGroundUniforms.uNightCityGlow.value = preset.distantGround.nightCityGlow;
      if (environment.distantGroundUniforms.uSeamColor && preset.distantGround.seamColor !== undefined) {
        environment.distantGroundUniforms.uSeamColor.value.setHex(preset.distantGround.seamColor);
      }
      if (environment.distantGroundUniforms.uHorizonTint) {
        environment.distantGroundUniforms.uHorizonTint.value.setHex(preset.fog.color);
      }
    }

    // 4b. 同步背景配楼屋顶与机房颜色（白昼柔和浅冷灰去黑点，夜景深炭灰防泛白）
    if (preset.bgRoof) {
      for (let i = 0; i < bgRoofMats.length; i += 1) {
        bgRoofMats[i].color.setHex(preset.bgRoof.roof);
      }
      for (let i = 0; i < bgPentMats.length; i += 1) {
        bgPentMats[i].color.setHex(preset.bgRoof.pent);
      }
    }

    // 5. 同步黄浦江水体高光方向、底色与夜景霓虹碎波倒影
    if (waterSystem && waterSystem.water) {
      const wu = waterSystem.water.material.uniforms;
      wu['sunDirection'].value.copy(sunDir);
      wu['sunColor'].value.setHex(preset.water.sunColor);
      wu['waterColor'].value.setHex(preset.water.waterColor);
      wu['distortionScale'].value = preset.water.distortionScale;
      if (wu['uNightReflectBoost']) wu['uNightReflectBoost'].value = preset.water.nightReflectBoost;
      if (wu['uShoreGlowStrength']) wu['uShoreGlowStrength'].value = preset.water.shoreGlowStrength;
    }

    // 6. 同步东方明珠球体金属基色 & 梅奔屋顶零星冷白点光
    for (let i = 0; i < pearlSphereMats.length; i += 1) {
      const p = pearlSphereMats[i];
      p.mat.color.copy(isNight ? p.nightColor : isSunset ? p.sunsetColor : p.dayColor);
    }
    for (let i = 0; i < arenaRoofDotMats.length; i += 1) {
      const d = arenaRoofDotMats[i];
      d.mat.color.copy(isNight ? d.nightColor : d.dayColor);
    }
    for (let i = 0; i < arenaLineMats.length; i += 1) {
      const l = arenaLineMats[i];
      l.mat.color.copy(isNight ? l.nightColor : l.dayColor);
      l.mat.opacity = isNight ? l.nightOpacity : l.dayOpacity;
    }

    // 7. 同步世博双地标局部 PointLight（白昼彻底关闭，日落微启，夜景勾勒斗拱与飞碟雕塑立体感）
    for (let i = 0; i < landmarkNightLights.length; i += 1) {
      const item = landmarkNightLights[i];
      if (isNight) {
        item.light.visible = true;
        item.light.intensity = item.nightIntensity;
      } else if (isSunset) {
        item.light.visible = true;
        item.light.intensity = item.sunsetIntensity;
      } else {
        item.light.visible = false;
        item.light.intensity = 0;
      }
    }

    // 8. 同步精模 / 背景配楼 / 外滩洗墙 / 道路地表暗部 / 路灯灯头自发光
    for (let i = 0; i < nightTargets.length; i += 1) {
      const t = nightTargets[i];
      const m = t.mat;
      if (isNight) {
        if (t.emissiveMap && m.emissiveMap !== t.emissiveMap) {
          m.emissiveMap = t.emissiveMap;
          m.needsUpdate = true;
        }
        m.emissive.copy(t.nightColor);
        m.emissiveIntensity = t.nightIntensity;
      } else if (isSunset && t.sunsetIntensity > 0) {
        if (t.emissiveMap && m.emissiveMap !== t.emissiveMap) {
          m.emissiveMap = t.emissiveMap;
          m.needsUpdate = true;
        }
        m.emissive.copy(t.sunsetColor || t.nightColor);
        m.emissiveIntensity = t.sunsetIntensity;
      } else {
        if (m.emissiveMap !== t.baseEmissiveMap) {
          m.emissiveMap = t.baseEmissiveMap;
          m.needsUpdate = true;
        }
        m.emissive.copy(t.baseEmissive);
        m.emissiveIntensity = t.baseIntensity;
      }
    }

    // 8b. 调用拥有独立三态外观更新方法的精模控制器（如上海中心大厦）
    for (let i = 0; i < customLightingControllers.length; i += 1) {
      customLightingControllers[i](mode);
    }

    // 9. 同步大楼顶边轮廓灯带 & 路灯地面暖色光晕贴片（白昼完全隐藏零开销）
    if (crownLightStripsMesh) {
      crownLightStripsMesh.visible = isNight || isSunset;
      crownLightStripsMesh.material.color.setScalar(isNight ? 1.0 : 0.42);
    }
    if (streetLampGroundGlowsMesh) {
      streetLampGroundGlowsMesh.visible = isNight || isSunset;
      streetLampGroundGlowsMesh.material.opacity = isNight ? 0.66 : 0.24;
    }

    // 10. 同步陆家嘴中心绿地、其他草坪与灌木在不同时段下的色彩饱和度/亮度
    if (lujiazuiParkMat) lujiazuiParkMat.color.setHex(preset.lawn.lujiazui);
    for (let i = 0; i < lawnMaterials.length; i += 1) {
      lawnMaterials[i].color.setHex(preset.lawn.other);
    }
    if (mingzhuhuanIslandMat) mingzhuhuanIslandMat.color.setHex(preset.lawn.island);
    if (urbanShrubsMat) urbanShrubsMat.color.setHex(preset.lawn.shrubs);

    // 11. 同步 3D 地标浮标主题（璀璨夜景切换深色半透明毛玻璃卡片，白昼/日落恢复浅色）
    if (labelsController && typeof labelsController.setTheme === 'function') {
      labelsController.setTheme(isNight ? 'dark' : isSunset ? 'sunset' : 'light');
    } else if (labelsGroup) {
      const labelTint = isNight ? 0x9aa6b8 : isSunset ? 0xded9d0 : 0xffffff;
      labelsGroup.traverse((obj) => {
        if (obj.isSprite && obj.material && obj.material.color) {
          obj.material.color.setHex(labelTint);
        }
      });
    }

    // 12. 同步动态车流与游船灯光状态
    if (ambientTraffic && typeof ambientTraffic.setNightFactor === 'function') {
      ambientTraffic.setNightFactor(preset.nightFactor);
    }

    // 13. 曝光、色调映射与 Bloom 管线开关
    renderer.toneMapping = resolveToneMapping(preset.toneMapping);
    renderer.toneMappingExposure = preset.exposure;
    useComposer = preset.bloom.enabled;
    bloomPass.threshold = preset.bloom.threshold;
    bloomPass.strength = preset.bloom.strength;
    bloomPass.radius = preset.bloom.radius;

    // 同步 DOM 主题属性
    if (typeof document !== 'undefined') {
      document.body.dataset.mood = mode;
      document.body.classList.toggle('theme-dark', isNight);
    }
    return true;
  }

  const lastFogState = { cameraDistance: 1200, isTopView: false };

  /**
   * 按相机距目标点距离与视角动态适配距离雾：
   * - 正俯视白昼模式将 fog.near/far 推至极远（等效临时关闭距离雾，且不触发着色器重编译）
   * - 高空宏观视角（distance > 2800m）平滑拉大雾距，确保 7.55 km 江段清晰通透不发灰
   * - 近景视角严格恢复各时段预设雾距
   */
  function updateDynamicFog(cameraDistance = 1200, { isTopView = false, immediate = false } = {}) {
    lastFogState.cameraDistance = cameraDistance;
    lastFogState.isTopView = isTopView;
    const preset = PRESETS[currentMode];
    if (!preset || !scene.fog || !scene.fog.isFog) return;

    const baseNear = preset.fog.near;
    const baseFar = preset.fog.far;
    let targetNear = baseNear;
    let targetFar = baseFar;

    if (isTopView && currentMode === 'day') {
      targetNear = 60000;
      targetFar = 180000;
    } else if (isTopView) {
      targetNear = Math.max(baseNear, cameraDistance + 14000);
      targetFar = Math.max(baseFar, cameraDistance + 55000);
    } else if (cameraDistance > 2800) {
      const t = THREE.MathUtils.smoothstep(cameraDistance, 2800, 7200);
      targetNear = Math.max(baseNear, cameraDistance + THREE.MathUtils.lerp(0, 7200, t));
      targetFar = Math.max(baseFar, cameraDistance + THREE.MathUtils.lerp(0, 44000, t));
    }

    if (immediate) {
      scene.fog.near = targetNear;
      scene.fog.far = targetFar;
    } else {
      const alpha = 0.16;
      scene.fog.near += (targetNear - scene.fog.near) * alpha;
      scene.fog.far += (targetFar - scene.fog.far) * alpha;
    }
  }

  function render() {
    if (useComposer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  function resize(width, height) {
    const pr = renderer.getPixelRatio();
    composer.setPixelRatio(pr);
    composer.setSize(width, height);
    bloomPass.setSize(width, height);
  }

  function dispose() {
    composer.dispose();
    rt.dispose();
    nightDome.geometry.dispose();
    nightDome.material.dispose();
    for (const [k, cachedRT] of envCache.entries()) {
      if (k !== 'day') cachedRT.dispose();
    }
    envCache.clear();
    for (const tex of textures) tex.dispose();
  }

  applyMode('day');

  return {
    modes: Object.entries(PRESETS).map(([id, p]) => ({ id, label: p.label })),
    getMode: () => currentMode,
    applyMode,
    updateDynamicFog,
    render,
    resize,
    dispose,
    bloomPass,
    composer,
  };
}
