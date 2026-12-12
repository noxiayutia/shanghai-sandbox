/**
 * 第一阶段写实光影环境模块（暖日光物理天空 / IBL 烘焙 / 暖雾 / 远景地平面 / 动态跟随阴影）
 * ===========================================================================
 * 适用于 1:1 米制超大尺度场景（约 7.55 km）：
 *   1. 使用 three/addons/objects/Sky.js 构建物理大气散射天空，日昼参数取 WARM_DAY
 *      （暖主光 + 低饱和暖天蓝 → 暖米白地平线，与「黄金日落」拉开区分）。
 *   2. 使用 PMREMGenerator 将 Sky 烘焙为场景环境贴图（scene.environment），为玻璃幕墙与金属材质提供暖调天空反射。
 *   3. 添加与地平线色彩衔接的暖米灰 Fog，并在矩形沙盘外围铺设暖调低饱和远景地平面，消除悬浮边界感。
 *   4. 配置柔和暖日光主 DirectionalLight + 温润暖白 HemisphereLight，开启 2048x2048 PCFSoftShadowMap，
 *      并在每帧让主光源与 light.target 动态跟随 controls.target（阴影视锥 ±1000m + 纹素对齐防抖动）。
 *
 * 注意：日昼的天空 / 雾 / 光照 / 曝光统一收口在 src/daylightTheme.js 的 WARM_DAY；
 * 启动时在这里烘焙 PMREM，lightingPresets.applyMode('day') 会复用该贴图，切勿两边各写一套数值。
 */

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { SANDTABLE_BOUNDS } from '../config/bund-layout.js';
import { WARM_DAY } from './daylightTheme.js';

/**
 * 启动默认值 = 日昼主题（WARM_DAY），保证启动时烘焙的 PMREM 环境图、
 * 天空、雾、光照与 lightingPresets 的 PRESETS.day 完全同源。
 * 调整日昼请改 src/daylightTheme.js，不要在此另写一套数值。
 */
const DEFAULT_CONFIG = {
  // 上午晴天暖日光：高度角 34°、南偏西 -36°（天空散射参数见 WARM_DAY.sky）
  ...WARM_DAY.sky,
  // 线性暖米灰雾：核心城区完全通透，极远天际线暖调柔和淡出
  fogColor: WARM_DAY.fog.color,
  fogNear: WARM_DAY.fog.near,
  fogFar: WARM_DAY.fog.far,
  // 天空 IBL 强度（与环境反射同步，玻璃幕墙吃暖白天空）
  environmentIntensity: WARM_DAY.envIntensity,
  // 环境图烘焙使用更暖的 envSky（可见天空仍用上面的 sky 参数）
  envSky: WARM_DAY.envSky,
  // 主平行光 / 半球光初始值（applyMode 会按同一份预设再次同步）
  sunColor: WARM_DAY.sun.color,
  sunIntensity: WARM_DAY.sun.intensity,
  hemiSky: WARM_DAY.hemi.sky,
  hemiGround: WARM_DAY.hemi.ground,
  hemiIntensity: WARM_DAY.hemi.intensity,
  // 动态跟随阴影参数（±1000m 局部高精视锥）
  shadowRange: 1000,
  shadowMapSize: 2048,
  shadowSunDistance: 2200,
  shadowNear: 200,
  shadowFar: 4800,
  shadowBias: -0.0004,
  shadowNormalBias: 0.65,
  // 远景地平面参数（暖石灰，与无瓷砖沙盘地坪无缝衔接，弱化矩形切边）
  distantGroundRadius: 65000,
  distantGroundY: -0.35,
  distantGroundColor: WARM_DAY.distantGround.color,
  distantGroundSeamColor: WARM_DAY.distantGround.seamColor,
};

/**
 * 根据高度角与方位角计算单位太阳方向向量（+X 东、+Y 上、+Z 南）
 */
function computeSunDirection(elevationDeg, azimuthDeg) {
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg);
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta).normalize();
}

/**
 * 配置 Sky 着色器参数
 */
function configureSkyUniforms(sky, sunDirection, cfg) {
  const u = sky.material.uniforms;
  u['turbidity'].value = cfg.turbidity;
  u['rayleigh'].value = cfg.rayleigh;
  u['mieCoefficient'].value = cfg.mieCoefficient;
  u['mieDirectionalG'].value = cfg.mieDirectionalG;
  u['sunPosition'].value.copy(sunDirection);
}

/**
 * 程序化生成无缝平铺的「远景夜间城市光网与星点光斑」贴图，
 * 夜景下叠加在沙盘外围远景地平面上并随距离指数淡出，彻底消除矩形城市硬边界。
 */
function createDistantNightGlowTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  let seed = 20261299;
  const rng = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // 1. 远景极柔和城区底光晕斑块（克制低亮，不抢核心城区主角光）
  for (let i = 0; i < 36; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 40;
    const warm = rng() < 0.76;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, warm ? 'rgba(255, 194, 112, 0.12)' : 'rgba(136, 192, 245, 0.08)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 2. 极细城市干道光脉
  ctx.lineWidth = 1.0;
  for (let i = 0; i < 20; i += 1) {
    const horiz = i % 2 === 0;
    const pos = Math.round(((i + 0.5) / 20) * size + (rng() - 0.5) * 14);
    ctx.strokeStyle = rng() < 0.78 ? 'rgba(255, 192, 108, 0.14)' : 'rgba(164, 206, 248, 0.1)';
    ctx.beginPath();
    if (horiz) {
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
    } else {
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
    }
    ctx.stroke();
  }

  // 3. 细腻密集的远景城市微光星点（小半径 0.6~1.4 px，呈现真实万家灯火星尘感而非粗圆斑）
  for (let i = 0; i < 2600; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const pick = rng();
    const color =
      pick < 0.62
        ? 'rgba(255, 198, 108, 0.72)'
        : pick < 0.86
          ? 'rgba(255, 238, 204, 0.64)'
          : 'rgba(156, 212, 255, 0.58)';
    const rad = rng() < 0.88 ? 0.55 + rng() * 0.65 : 1.15 + rng() * 0.55;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 构建外围远景地平面：大圆盘中间挖空 SANDTABLE_BOUNDS 矩形区域，
 * 白昼为中暖灰远景地坪，夜景下通过自定义着色器叠加远景城市光斑并按距离指数淡出，
 * 彻底消除沙盘矩形硬边界。
 */
function buildDistantGround(cfg) {
  const B = SANDTABLE_BOUNDS;
  const cx = (B.xMin + B.xMax) / 2;
  const cz = (B.zMin + B.zMax) / 2;

  // Shape 位于 XY 平面，经 rotateX(-PI/2) 后 (sx, sy, 0) -> (sx, 0, -sy)，故 sy = -z
  const shape = new THREE.Shape();
  shape.absarc(cx, -cz, cfg.distantGroundRadius, 0, Math.PI * 2, false);

  const hole = new THREE.Path();
  hole.moveTo(B.xMin, -B.zMin);
  hole.lineTo(B.xMin, -B.zMax);
  hole.lineTo(B.xMax, -B.zMax);
  hole.lineTo(B.xMax, -B.zMin);
  hole.closePath();
  shape.holes.push(hole);

  const geometry = new THREE.ShapeGeometry(shape, 48);
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();

  const nightGlowTex = createDistantNightGlowTexture();
  const distantUniforms = {
    uNightGlowMap: { value: nightGlowTex },
    uNightCityGlow: { value: 0.0 },
    uCityBounds: { value: new THREE.Vector4(B.xMin, B.xMax, B.zMin, B.zMax) },
    uSeamColor: { value: new THREE.Color(cfg.distantGroundSeamColor) },
    uHorizonTint: { value: new THREE.Color(cfg.fogColor) },
  };

  const material = new THREE.MeshStandardMaterial({
    color: cfg.distantGroundColor,
    roughness: 0.97,
    metalness: 0,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNightGlowMap = distantUniforms.uNightGlowMap;
    shader.uniforms.uNightCityGlow = distantUniforms.uNightCityGlow;
    shader.uniforms.uCityBounds = distantUniforms.uCityBounds;
    shader.uniforms.uSeamColor = distantUniforms.uSeamColor;
    shader.uniforms.uHorizonTint = distantUniforms.uHorizonTint;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDistantWorldXZ;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvDistantWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz;',
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uNightGlowMap;
        uniform float uNightCityGlow;
        uniform vec4 uCityBounds;
        uniform vec3 uSeamColor;
        uniform vec3 uHorizonTint;
        varying vec2 vDistantWorldXZ;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float dxC = max(max(uCityBounds.x - vDistantWorldXZ.x, vDistantWorldXZ.x - uCityBounds.y), 0.0);
          float dzC = max(max(uCityBounds.z - vDistantWorldXZ.y, vDistantWorldXZ.y - uCityBounds.w), 0.0);
          float edgeDistC = length(vec2(dxC, dzC));
          // 贴近沙盘边界处向沙盘地坪色平滑过渡，并叠加大尺度低频肌理，消除矩形硬切边
          float seamK = exp(-edgeDistC / 1400.0);
          float macroGrain = (sin(vDistantWorldXZ.x * 0.0022) * cos(vDistantWorldXZ.y * 0.0021)
            + sin((vDistantWorldXZ.x + vDistantWorldXZ.y) * 0.0009)) * 0.018;
          vec3 blendedGround = mix(diffuseColor.rgb, uSeamColor, seamK * 0.85) + vec3(macroGrain);
          // 极远地平线柔化汇入天际雾色，避免高空放宽雾距时远方出现生硬圆盘边
          float farHorizonK = smoothstep(5500.0, 32000.0, edgeDistC) * (1.0 - uNightCityGlow * 0.65);
          diffuseColor.rgb = mix(blendedGround, uHorizonTint, farHorizonK * 0.72);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uNightCityGlow > 0.001) {
          float dx = max(max(uCityBounds.x - vDistantWorldXZ.x, vDistantWorldXZ.x - uCityBounds.y), 0.0);
          float dz = max(max(uCityBounds.z - vDistantWorldXZ.y, vDistantWorldXZ.y - uCityBounds.w), 0.0);
          float edgeDist = length(vec2(dx, dz));
          // 轻微有机扰动边界距离，避免衰减本身呈现生硬矩形等高线
          float jitter = sin(vDistantWorldXZ.x * 0.0007) * cos(vDistantWorldXZ.y * 0.0006) * 320.0;
          float dEff = max(0.0, edgeDist + jitter);
          float nearFade = exp(-dEff / 1850.0);
          float farFade = exp(-dEff / 5200.0);

          vec2 uvA = vDistantWorldXZ * 0.00148;
          vec2 uvB = vDistantWorldXZ * 0.00064 + vec2(0.37, 0.61);
          vec3 glowA = texture2D(uNightGlowMap, uvA).rgb;
          vec3 glowB = texture2D(uNightGlowMap, uvB).rgb;

          vec3 sprawl = glowA * nearFade * 0.42 + glowB * farFade * 0.18;
          // 贴近沙盘外沿的极克制底光漫晕，无缝融合街区与外围夜色而不抢眼
          vec3 seamHalo = vec3(0.036, 0.030, 0.024) * exp(-edgeDist / 520.0);
          totalEmissiveRadiance += (sprawl + seamHalo) * uNightCityGlow;
        }`,
      );
  };
  material.customProgramCacheKey = () => 'distant-ground-night-sprawl-v2';

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'DistantGround';
  mesh.position.y = cfg.distantGroundY;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return { mesh, uniforms: distantUniforms, texture: nightGlowTex };
}

/**
 * 初始化物理天空、IBL、雾效、远景地平面与动态跟随阴影光源
 */
export function createEnvironment(renderer, scene, options = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...options };
  const sunDirection = computeSunDirection(cfg.elevationDeg, cfg.azimuthDeg);

  // 1. 物理天空（替换原有纯灰白背景）
  const sky = new Sky();
  sky.name = 'PhysicalSky';
  sky.scale.setScalar(450000);
  sky.frustumCulled = false;
  configureSkyUniforms(sky, sunDirection, cfg);
  scene.background = null;
  scene.add(sky);

  // 2. 用 PMREMGenerator 将当前 Sky 场景烘焙为 IBL 环境贴图
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const skyBakeScene = new THREE.Scene();
  const bakeSky = new Sky();
  // PMREMGenerator.fromScene 默认 near=0.1, far=100，将烘焙用天空盒缩放到 50 以确保无裁剪
  bakeSky.scale.setScalar(50);
  // 环境图用更暖的 envSky 烘焙（玻璃幕墙反射呈温和日光），可见天空保持 cfg 的冷暖和度
  configureSkyUniforms(bakeSky, sunDirection, cfg.envSky ? { ...cfg, ...cfg.envSky } : cfg);
  skyBakeScene.add(bakeSky);

  const envRenderTarget = pmremGenerator.fromScene(skyBakeScene, 0, 0.1, 100);
  scene.environment = envRenderTarget.texture;
  if ('environmentIntensity' in scene) {
    scene.environmentIntensity = cfg.environmentIntensity;
  }

  bakeSky.geometry.dispose();
  bakeSky.material.dispose();
  pmremGenerator.dispose();

  // 3. 线性远景雾：近中景完全通透锐利，仅在极远地平线自然淡出
  scene.fog = new THREE.Fog(cfg.fogColor, cfg.fogNear, cfg.fogFar);

  // 4. 外围低饱和度远景地平面（含夜景城市远景光斑与距离指数淡出）
  const distantGroundBuilt = buildDistantGround(cfg);
  const distantGround = distantGroundBuilt.mesh;
  const distantGroundUniforms = distantGroundBuilt.uniforms;
  const distantNightGlowTex = distantGroundBuilt.texture;
  scene.add(distantGround);

  // 5. 主光照系统：温润暖米白天光半球光 + 柔和暖日光平行光（数值全部来自 WARM_DAY）
  const hemiLight = new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity);
  hemiLight.name = 'SkyHemisphereLight';
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
  sunLight.name = 'SunDirectionalLight';
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(cfg.shadowMapSize, cfg.shadowMapSize);

  const range = cfg.shadowRange;
  sunLight.shadow.camera.left = -range;
  sunLight.shadow.camera.right = range;
  sunLight.shadow.camera.top = range;
  sunLight.shadow.camera.bottom = -range;
  sunLight.shadow.camera.near = cfg.shadowNear;
  sunLight.shadow.camera.far = cfg.shadowFar;
  sunLight.shadow.bias = cfg.shadowBias;
  sunLight.shadow.normalBias = cfg.shadowNormalBias;
  sunLight.shadow.camera.updateProjectionMatrix();

  scene.add(sunLight);
  scene.add(sunLight.target);

  // 构造光源正交基，用于阴影纹素对齐（消除相机平移/旋转时的阴影边缘闪烁）
  const worldUp = new THREE.Vector3(0, 1, 0);
  const lightRight = new THREE.Vector3();
  const lightUp = new THREE.Vector3();
  const texelSize = (range * 2) / cfg.shadowMapSize;
  const focusPos = new THREE.Vector3();
  const snappedTarget = new THREE.Vector3();

  function syncSunBasis(dir = sunDirection) {
    sunDirection.copy(dir).normalize();
    lightRight.crossVectors(worldUp, sunDirection).normalize();
    lightUp.crossVectors(sunDirection, lightRight).normalize();
  }
  syncSunBasis(sunDirection);

  /**
   * 每帧调用：让主光源与 light.target 动态跟随 controls.target
   */
  function update(target) {
    if (!target) return;
    // 将阴影中心锁定在地面高度附近，按光源空间纹素步进对齐
    focusPos.set(target.x, 0, target.z);

    const u = Math.round(focusPos.dot(lightRight) / texelSize) * texelSize;
    const v = Math.round(focusPos.dot(lightUp) / texelSize) * texelSize;
    const w = focusPos.dot(sunDirection);

    snappedTarget
      .copy(lightRight)
      .multiplyScalar(u)
      .addScaledVector(lightUp, v)
      .addScaledVector(sunDirection, w);

    sunLight.target.position.copy(snappedTarget);
    sunLight.position.copy(snappedTarget).addScaledVector(sunDirection, cfg.shadowSunDistance);
    sunLight.target.updateMatrixWorld();
  }

  /**
   * 统一配置场景各分组的投射/接收阴影属性，避免误给透明接触阴影片、标签或天空盒开阴影
   */
  function applyShadows({
    terrainGroup,
    roadsGroup,
    pathsGroup,
    greenGroup,
    buildingsGroup,
    bridgesGroup,
    treesGroup,
    jointsGroup,
    labelsGroup,
    waterSystem,
  } = {}) {
    if (terrainGroup) {
      terrainGroup.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = false;
        obj.receiveShadow = true;
      });
    }

    for (const grp of [roadsGroup, greenGroup, jointsGroup]) {
      if (!grp) continue;
      grp.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = false;
        obj.receiveShadow = true;
      });
    }

    if (pathsGroup) {
      pathsGroup.traverse((obj) => {
        if (!obj.isMesh) return;
        const isParapet = obj.name.startsWith('Parapet:');
        obj.castShadow = isParapet;
        obj.receiveShadow = true;
      });
    }

    if (buildingsGroup) {
      buildingsGroup.traverse((obj) => {
        if (!obj.isMesh) return;
        // 跳过建筑底部的透明软阴影贴片（MeshBasicMaterial）
        if (obj.material && obj.material.isMeshBasicMaterial) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          return;
        }
        // 垫层只接收阴影，避免自身边缘产生伪影
        if (obj.name === 'Pad') {
          obj.castShadow = false;
          obj.receiveShadow = true;
          return;
        }
        obj.castShadow = true;
        obj.receiveShadow = true;
      });
    }

    if (bridgesGroup) {
      bridgesGroup.traverse((obj) => {
        if (!obj.isMesh) return;
        if (obj.material && obj.material.isMeshBasicMaterial) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          return;
        }
        obj.castShadow = true;
        obj.receiveShadow = true;
      });
    }

    if (treesGroup) {
      treesGroup.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
      });
    }

    if (labelsGroup) {
      labelsGroup.traverse((obj) => {
        obj.castShadow = false;
        obj.receiveShadow = false;
      });
    }

    if (waterSystem && waterSystem.water) {
      // 严禁水面接收主光源阴影贴图，彻底消除波纹水面上桥下黑色颗粒噪点
      waterSystem.water.receiveShadow = false;
      waterSystem.water.castShadow = false;
    }

    if (waterSystem && waterSystem.embankments) {
      waterSystem.embankments.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
      });
    }
  }

  function dispose() {
    scene.environment = null;
    envRenderTarget.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
    distantGround.geometry.dispose();
    distantGround.material.dispose();
    distantNightGlowTex.dispose();
  }

  return {
    sky,
    sunDirection,
    sunColor: sunLight.color,
    sunLight,
    hemiLight,
    distantGround,
    distantGroundUniforms,
    envRenderTarget,
    syncSunBasis,
    update,
    applyShadows,
    dispose,
  };
}
