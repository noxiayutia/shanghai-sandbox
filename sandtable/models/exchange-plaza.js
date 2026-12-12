/**
 * 东方汇经中心（陆家嘴金融城，88 m）—— 现代折角双层幕墙金融大厦精模
 * ===========================================================================
 * 建筑特征：
 *   · 坐落陆家嘴核心区、花旗集团大厦北侧（44 × 42 × 88 m，20 层）
 *   · 三层花岗岩+玻璃裙房底座 + 四角微切棱柱玻璃幕墙主体
 *   · 标志性临江一侧通高凹进转角玻璃中庭槽 + 密排水平银白铝合金遮阳百叶翼
 *   · 顶部双层错落金属机房塔冠与发光轮廓檐框（精准 88 m）
 *   · 最低点 y = 0，正立面朝局部 +Z（接入 yawDeg = -90 后朝西面向外滩），合批至 ≤ 8 mesh
 */

import * as THREE from 'three';
import { mergeGroupByMaterial } from './merge-by-material.js';

export const EXCHANGE_PLAZA_SPEC = {
  width: 44,
  depth: 42,
  height: 88,
  podiumH: 13.5,
  bodyTop: 78.5,
  colors: {
    stoneBase: 0xbec2c4,
    curtainGlass: 0x7a96a8,
    atriumGlass: 0x567b96,
    aluminum: 0xd0d6dc,
    roof: 0x3b4147,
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
    getContext: () => ({ fillStyle: '', fillRect() {} }),
  };
}

let facadeTex = null;
function getExchangeFacadeTexture() {
  if (facadeTex) return facadeTex;
  const w = 256;
  const h = 512;
  const canvas = createSafeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#738fa0';
  ctx.fillRect(0, 0, w, h);

  const rows = 20;
  const cols = 8;
  const rh = h / rows;
  const cw = w / cols;
  for (let r = 0; r < rows; r += 1) {
    const y = r * rh;
    ctx.fillStyle = '#d3dbe0';
    ctx.fillRect(0, y, w, rh * 0.3);
    for (let c = 0; c < cols; c += 1) {
      const shade = 78 + ((r * 23 + c * 19) % 30);
      ctx.fillStyle = `rgb(${shade},${shade + 22},${shade + 36})`;
      ctx.fillRect(c * cw + 3, y + rh * 0.3, cw - 6, rh * 0.66);
    }
  }
  facadeTex = new THREE.CanvasTexture(canvas);
  facadeTex.wrapS = THREE.RepeatWrapping;
  facadeTex.wrapT = THREE.RepeatWrapping;
  facadeTex.colorSpace = THREE.SRGBColorSpace;
  facadeTex.anisotropy = 8;
  return facadeTex;
}

function createChamferedPrism(w, h, d, chamfer, mat) {
  const hw = w / 2;
  const hd = d / 2;
  const c = Math.min(chamfer, hw * 0.35, hd * 0.35);
  const s = new THREE.Shape();
  s.moveTo(-hw + c, -hd);
  s.lineTo(hw - c, -hd);
  s.lineTo(hw, -hd + c);
  s.lineTo(hw, hd - c);
  s.lineTo(hw - c, hd);
  s.lineTo(-hw + c, hd);
  s.lineTo(-hw, hd - c);
  s.lineTo(-hw, -hd + c);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, steps: 1 });
  geo.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

function placeBox(group, w, h, d, x, y, z, mat, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (name) m.name = name;
  group.add(m);
  return m;
}

export function createExchangePlaza() {
  const S = EXCHANGE_PLAZA_SPEC;
  const C = S.colors;

  const mats = {
    stone: new THREE.MeshStandardMaterial({ color: C.stoneBase, roughness: 0.78, metalness: 0.1, flatShading: true }),
    glass: new THREE.MeshStandardMaterial({
      color: 0xdce7ef,
      map: getExchangeFacadeTexture(),
      roughness: 0.22,
      metalness: 0.64,
    }),
    atrium: new THREE.MeshStandardMaterial({ color: C.atriumGlass, roughness: 0.18, metalness: 0.72, flatShading: true }),
    alu: new THREE.MeshStandardMaterial({ color: C.aluminum, roughness: 0.36, metalness: 0.54, flatShading: true }),
    roof: new THREE.MeshStandardMaterial({ color: C.roof, roughness: 0.9, metalness: 0.04, flatShading: true }),
  };

  const raw = new THREE.Group();
  raw.name = 'ExchangePlaza';

  // 1. 三层花岗岩+玻璃商业裙房（44 × 42 × 13.5 m）
  placeBox(raw, S.width, S.podiumH, S.depth, 0, S.podiumH / 2, 0, mats.stone);
  placeBox(raw, S.width - 1.2, 0.3, S.depth - 1.2, 0, S.podiumH + 0.15, 0, mats.roof, 'PodiumRoof');
  placeBox(raw, 24, 9.5, 0.6, 0, 5.2, S.depth / 2 + 0.05, mats.atrium, 'PodiumGlass');
  placeBox(raw, 18, 0.45, 3.0, 0, 5.8, S.depth / 2 + 1.4, mats.alu);

  // 2. 四角切角主玻璃棱柱塔楼（13.5 → 78.5 m，35 × 33 m，切角 3.8 m）
  const tw = 35.0;
  const td = 33.0;
  const tower = createChamferedPrism(tw, S.bodyTop - S.podiumH, td, 3.8, mats.glass);
  tower.position.set(0, S.podiumH, 0);
  tower.name = 'MainCurtainWall';
  raw.add(tower);

  // 临江通高中央竖向玻璃中庭凸槽
  placeBox(raw, 10.6, S.bodyTop - S.podiumH + 3.2, 1.8, 0, (S.podiumH + S.bodyTop) / 2 + 1.6, td / 2 + 0.4, mats.atrium, 'AtriumGlass');

  // 水平银白铝合金遮阳百叶环带（每 2 层一道，强化现代精工质感）
  for (let y = S.podiumH + 6.5; y <= S.bodyTop; y += 6.5) {
    const fin = createChamferedPrism(tw + 1.1, 0.55, td + 1.1, 4.0, mats.alu);
    fin.position.set(0, y, 0);
    raw.add(fin);
  }

  // 3. 顶部阶梯金属塔冠与屋顶机房（78.5 → 88.0 m）
  const crownBase = createChamferedPrism(31.0, 5.4, 29.0, 3.4, mats.alu);
  crownBase.position.set(0, S.bodyTop, 0);
  crownBase.name = 'TowerCrown';
  raw.add(crownBase);

  const crownTop = createChamferedPrism(22.0, 3.8, 20.5, 2.6, mats.alu);
  crownTop.position.set(0, S.bodyTop + 5.4, -1.2);
  crownTop.name = 'TowerCrownUpper';
  raw.add(crownTop);

  placeBox(raw, 20.0, 0.3, 18.5, 0, S.height - 0.15, -1.2, mats.roof, 'TopRoof');

  raw.userData.spec = S;
  return mergeGroupByMaterial(raw, {
    getBucketTag(mesh, mat) {
      if (mesh.name && mesh.name.includes('Roof')) return 'Roof';
      if (mesh.name && mesh.name.includes('Crown')) return 'Crown';
      if (mat === mats.glass) return 'CurtainGlass';
      if (mat === mats.atrium) return 'AtriumGlass';
      if (mat === mats.roof) return 'Roof';
      return '';
    },
  });
}
