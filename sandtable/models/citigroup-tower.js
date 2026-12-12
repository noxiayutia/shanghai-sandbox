/**
 * 花旗集团大厦（花园石桥路 33 号，2005）—— 陆家嘴临江 LED 巨幕塔楼精模
 * ===========================================================================
 * 建筑特征：
 *   · 坐落陆家嘴滨江前排、震旦国际大楼南侧（46 × 44 × 180 m，40 层）
 *   · 四层石材+玻璃商业裙房 + 阶梯退台双段式蓝银色双层玻璃幕墙主塔
 *   · 竖向银灰铝合金翼肋 + 标志性面向黄浦江一侧（局部 +Z）巨幅彩色 LED 幕墙（花旗大屏）
 *   · 顶部不对称错层金属构架塔冠与停机坪收头（精准到达 180 m）
 *   · 最低点 y = 0，正立面朝局部 +Z（接入 yawDeg = -90 后朝西正对外滩），合批至 ≤ 10 mesh
 */

import * as THREE from 'three';
import { mergeGroupByMaterial } from './merge-by-material.js';

export const CITIGROUP_TOWER_SPEC = {
  width: 46,
  depth: 44,
  height: 180,
  podiumH: 20,
  mainTop: 162,
  built: 2005,
  colors: {
    podiumStone: 0xc2c6ca,
    curtainGlass: 0x6f93ad,
    steelFrame: 0xc6d0d8,
    crownMetal: 0xb8c4ce,
    roof: 0x3b4249,
  },
};

function createSafeCanvas(w, h) {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return {
    width: w,
    height: h,
    getContext: () => ({
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      fillRect() {},
      strokeRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      fill() {},
      stroke() {},
      fillText() {},
      createLinearGradient: () => ({ addColorStop() {} }),
    }),
  };
}

let curtainTex = null;
function getCurtainTexture() {
  if (curtainTex) return curtainTex;
  const w = 256;
  const h = 512;
  const canvas = createSafeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#5f849e';
  ctx.fillRect(0, 0, w, h);

  const rows = 36;
  const cols = 10;
  const rh = h / rows;
  const cw = w / cols;
  for (let r = 0; r < rows; r += 1) {
    const y = r * rh;
    // 银灰水平层间铝板带
    ctx.fillStyle = r % 6 === 0 ? '#cad4dc' : '#a7b7c4';
    ctx.fillRect(0, y, w, rh * 0.28);
    for (let c = 0; c < cols; c += 1) {
      const shade = 74 + ((r * 17 + c * 31) % 34);
      ctx.fillStyle = `rgb(${shade},${shade + 26},${shade + 46})`;
      ctx.fillRect(c * cw + 2, y + rh * 0.28, cw - 3, rh * 0.68);
    }
  }
  curtainTex = new THREE.CanvasTexture(canvas);
  curtainTex.wrapS = THREE.RepeatWrapping;
  curtainTex.wrapT = THREE.RepeatWrapping;
  curtainTex.colorSpace = THREE.SRGBColorSpace;
  curtainTex.anisotropy = 8;
  return curtainTex;
}

let ledTex = null;
function getCitigroupLedTexture() {
  if (ledTex) return ledTex;
  const w = 256;
  const h = 512;
  const canvas = createSafeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0a2548');
  grad.addColorStop(0.5, '#123e74');
  grad.addColorStop(1, '#081e3a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 水平 LED 像素灯条网格
  for (let y = 0; y < h; y += 6) {
    ctx.fillStyle = 'rgba(100, 185, 255, 0.18)';
    ctx.fillRect(0, y, w, 2);
  }
  // 顶部花旗蓝红弧形光带与现代城市标语色块示意
  ctx.fillStyle = '#e5383b';
  ctx.fillRect(28, 52, w - 56, 12);
  ctx.fillStyle = '#6ec6ff';
  ctx.fillRect(28, 72, w - 56, 8);

  // 竖向"I ♥ SH" 暖金与红心发光像素视觉意象
  ctx.fillStyle = '#fff0c2';
  ctx.font = 'bold 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('I', w / 2, 165);
  ctx.fillStyle = '#ff4d6d';
  ctx.fillText('♥', w / 2, 245);
  ctx.fillStyle = '#ffe599';
  ctx.fillText('SH', w / 2, 330);

  // 底部蓝色波浪光带
  ctx.fillStyle = '#4ea8de';
  ctx.fillRect(22, 412, w - 44, 10);
  ctx.fillStyle = '#90e0ef';
  ctx.fillRect(42, 434, w - 84, 6);

  ledTex = new THREE.CanvasTexture(canvas);
  ledTex.colorSpace = THREE.SRGBColorSpace;
  ledTex.anisotropy = 8;
  return ledTex;
}

function placeBox(group, w, h, d, x, y, z, mat, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (name) m.name = name;
  group.add(m);
  return m;
}

export function createCitigroupTower() {
  const S = CITIGROUP_TOWER_SPEC;
  const C = S.colors;

  const mats = {
    podium: new THREE.MeshStandardMaterial({ color: C.podiumStone, roughness: 0.78, metalness: 0.12, flatShading: true }),
    glass: new THREE.MeshStandardMaterial({
      color: 0xd8e8f4,
      map: getCurtainTexture(),
      roughness: 0.2,
      metalness: 0.68,
    }),
    frame: new THREE.MeshStandardMaterial({ color: C.steelFrame, roughness: 0.38, metalness: 0.56, flatShading: true }),
    crown: new THREE.MeshStandardMaterial({ color: C.crownMetal, roughness: 0.34, metalness: 0.62, flatShading: true }),
    roof: new THREE.MeshStandardMaterial({ color: C.roof, roughness: 0.9, metalness: 0.04, flatShading: true }),
    led: new THREE.MeshStandardMaterial({
      map: getCitigroupLedTexture(),
      roughness: 0.3,
      metalness: 0.2,
    }),
  };

  const raw = new THREE.Group();
  raw.name = 'CitigroupTower';

  // 1. 四层石材+玻璃商业裙房（46 × 44 × 20 m）
  placeBox(raw, S.width, S.podiumH, S.depth, 0, S.podiumH / 2, 0, mats.podium);
  placeBox(raw, S.width + 0.4, 1.1, S.depth + 0.4, 0, S.podiumH, 0, mats.frame);
  placeBox(raw, S.width - 1.2, 0.3, S.depth - 1.2, 0, S.podiumH + 0.55, 0, mats.roof, 'PodiumRoof');
  // 裙房临江入口雨棚与通高玻璃大厅
  placeBox(raw, 28, 12, 0.6, 0, 7.5, S.depth / 2 + 0.1, mats.glass);
  placeBox(raw, 20, 0.55, 3.2, 0, 6.4, S.depth / 2 + 1.5, mats.frame);

  // 2. 主塔身（双翼略错动矩形玻璃幕墙：下段 20 → 162 m，宽 36.8 × 深 34.4 m）
  const tw = 36.8;
  const td = 34.4;
  placeBox(raw, tw, S.mainTop - S.podiumH, td, 0, (S.podiumH + S.mainTop) / 2, -1.2, mats.glass, 'CurtainMain');
  // 东侧略高挑副翼（形成标志性错落收分，至 172 m）
  placeBox(raw, 16.5, 172 - S.podiumH, 28.0, -9.2, (S.podiumH + 172) / 2, -3.5, mats.glass, 'CurtainWing');

  // 3. 竖向银色铝合金装饰翼肋与水平设备层避难环带
  for (const fx of [-18.4, -12.2, -6.1, 0, 6.1, 12.2, 18.4]) {
    placeBox(raw, 0.65, S.mainTop - S.podiumH + 4, 0.9, fx, (S.podiumH + S.mainTop) / 2 + 2, -1.2 + td / 2 + 0.25, mats.frame);
    placeBox(raw, 0.65, S.mainTop - S.podiumH, 0.9, fx, (S.podiumH + S.mainTop) / 2, -1.2 - td / 2 - 0.25, mats.frame);
  }
  for (const fz of [-13.5, -5.5, 2.5, 10.5]) {
    for (const sign of [-1, 1]) {
      placeBox(raw, 0.9, S.mainTop - S.podiumH, 0.65, sign * (tw / 2 + 0.25), (S.podiumH + S.mainTop) / 2, -1.2 + fz, mats.frame);
    }
  }
  for (const ry of [66, 114, 162]) {
    placeBox(raw, tw + 1.2, 1.5, td + 1.2, 0, ry, -1.2, mats.frame);
  }

  // 4. 标志性临江巨幅 LED 幕墙面板（局部 +Z，面积约 31 × 116 m，接入后朝西正对外滩）
  const ledMesh = new THREE.Mesh(new THREE.PlaneGeometry(31.2, 118), mats.led);
  ledMesh.position.set(0, 92, -1.2 + td / 2 + 0.42);
  ledMesh.name = 'CitigroupLedScreen';
  raw.add(ledMesh);

  // 5. 阶梯塔冠与金属格栅装饰框架（162 → 180 m）
  placeBox(raw, 33.0, 9.5, 29.0, 0, 166.75, -1.5, mats.crown, 'TowerCrown');
  placeBox(raw, 24.0, 6.2, 22.0, -3.2, 174.6, -2.5, mats.crown, 'TowerCrownUpper');
  // 顶冠横向装饰挑檐框与屋顶盖板（精准 180 m）
  placeBox(raw, 35.0, 1.4, 30.8, 0, 171.8, -1.5, mats.frame, 'TowerCrownRim');
  placeBox(raw, 25.4, 1.2, 23.2, -3.2, 178.4, -2.5, mats.frame, 'TowerCrownTop');
  placeBox(raw, 22.0, 0.6, 20.0, -3.2, 179.7, -2.5, mats.roof, 'TopRoof');

  raw.userData.spec = S;
  return mergeGroupByMaterial(raw, {
    getBucketTag(mesh, mat) {
      if (mesh.name === 'CitigroupLedScreen') return 'CitigroupLedScreen';
      if (mesh.name && mesh.name.includes('Roof')) return 'Roof';
      if (mesh.name && mesh.name.includes('Crown')) return 'Crown';
      if (mat === mats.glass) return 'CurtainGlass';
      if (mat === mats.roof) return 'Roof';
      return '';
    },
  });
}
