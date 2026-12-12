/**
 * 建筑落位 —— 6 栋正式精模 + 合并后的全城占位体量
 * ===========================================================================
 * 每栋建筑都是「水平垫层 + 建筑主体」两层结构：
 *   - 垫层顶面严格水平（y = padTop），并按 padOffset 精准覆盖前广场等非对称场基
 *   - 垫层底面埋入坡面以下 1.2 m，保证任何缓坡或起伏处零悬空、零埋角
 */

import * as THREE from 'three';
import { STYLES } from '../config/bund-layout.js';
import { createCustomsHouse } from '../models/customs-house.js';
import { createOrientalPearlTower } from '../models/oriental-pearl-tower.js';
import { createHsbcBuilding } from '../models/hsbc-building.js';
import { createPeaceHotel } from '../models/peace-hotel.js';
import { createChinaArtPalace } from '../models/china-art-palace.js';
import { createMercedesBenzArena } from '../models/mercedes-benz-arena.js';
import { createBroadwayMansions } from '../models/broadway-mansions.js';
import { createPostOffice } from '../models/post-office.js';
import { createPeoplesHeroesMonument } from '../models/peoples-heroes-monument.js';
import { createShanghaiTower } from '../models/shanghai-tower.js';
import { createSwfc } from '../models/swfc.js';
import { createJinMaoTower } from '../models/jin-mao-tower.js';
import { createConventionCenter } from '../models/convention-center.js';
import { createIfcTowers } from '../models/ifc-towers.js';
import { createAuroraPlaza } from '../models/aurora-plaza.js';
import { createAstorHouse } from '../models/astor-house.js';
import { createRussianConsulate } from '../models/russian-consulate.js';
import { createEmbankmentBuilding } from '../models/embankment-building.js';
import { createCitigroupTower } from '../models/citigroup-tower.js';
import { createExchangePlaza } from '../models/exchange-plaza.js';
import { createOceanAquarium } from '../models/ocean-aquarium.js';

const FACTORIES = {
  createCustomsHouse,
  createOrientalPearlTower,
  createHsbcBuilding,
  createPeaceHotel,
  createChinaArtPalace,
  createMercedesBenzArena,
  createBroadwayMansions,
  createPostOffice,
  createPeoplesHeroesMonument,
  createShanghaiTower,
  createSwfc,
  createJinMaoTower,
  createConventionCenter,
  createIfcTowers,
  createAuroraPlaza,
  createAstorHouse,
  createRussianConsulate,
  createEmbankmentBuilding,
  createCitigroupTower,
  createExchangePlaza,
  createOceanAquarium,
};

/* -------------------------------------------------------------------------- */
/* 材质与贴图                                                                  */
/* -------------------------------------------------------------------------- */

const styleMaterials = new Map();

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 为外滩前排、苏州河北岸等占位建筑生成带真实窗户、壁柱、石材/砖混颗粒的程序化立面贴图，
 * 彻底消除精模旁“纯色无窗纸盒楼”违和感。
 */
function facadeWindowTexture(styleKey, floors, bays) {
  const fClamp = Math.max(3, Math.min(20, Math.round(floors)));
  const bClamp = Math.max(4, Math.min(14, Math.round(bays)));
  const key = `win:${styleKey}:${fClamp}:${bClamp}`;
  if (styleMaterials.has(key)) return styleMaterials.get(key);

  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = seededRng(fClamp * 97 + bClamp * 31 + styleKey.charCodeAt(0) * 13);

  const isModernGlass = styleKey === 'glass90' || styleKey === 'supertall' || styleKey === 'goldtower';
  const isBrick = styleKey === 'brick';
  const isArtDeco = styleKey === 'artdeco';

  // 白/极浅底色（叠加 MeshStandardMaterial.color 保留各建筑固有暖石/红砖/灰蓝基调）
  ctx.fillStyle = '#f2efe9';
  ctx.fillRect(0, 0, w, h);

  // 砖混或花岗岩石材细颗粒肌理
  for (let i = 0; i < 1600; i += 1) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,252,245,0.16)' : 'rgba(62,56,48,0.12)';
    ctx.fillRect(rng() * w, rng() * h, 2, 2);
  }

  const rowH = h / fClamp;
  const colW = w / bClamp;

  if (isModernGlass) {
    for (let r = 0; r < fClamp; r += 1) {
      const y = r * rowH;
      ctx.fillStyle = '#e8edf2';
      ctx.fillRect(0, y, w, rowH * 0.28);
      for (let c = 0; c < bClamp; c += 1) {
        const tone = 76 + Math.round(rng() * 44);
        ctx.fillStyle = `rgb(${tone},${tone + 14},${tone + 26})`;
        ctx.fillRect(c * colW + 2, y + rowH * 0.28, colW - 3, rowH * 0.68);
      }
    }
  } else {
    // 顶部石材檐口线脚 + 底层粗面基座带
    ctx.fillStyle = '#dcd6ca';
    ctx.fillRect(0, 0, w, Math.max(6, rowH * 0.35));
    ctx.fillStyle = '#cbc3b4';
    ctx.fillRect(0, h - rowH * 1.15, w, rowH * 1.15);

    // 水平楼层腰线（外滩新古典/砖混常见）
    if (isBrick) {
      ctx.strokeStyle = 'rgba(110,82,66,0.16)';
      ctx.lineWidth = 1;
      for (let y = 0; y < h; y += 6) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }

    for (let r = 0; r < fClamp; r += 1) {
      const y = r * rowH;
      const isGround = r === fClamp - 1;
      // 层间线脚
      ctx.fillStyle = 'rgba(128,118,104,0.22)';
      ctx.fillRect(0, y, w, 1.5);

      for (let c = 0; c < bClamp; c += 1) {
        const x = c * colW;
        const padX = isArtDeco ? colW * 0.16 : colW * 0.22;
        const ww = colW - padX * 2;
        const wy = y + rowH * (isGround ? 0.14 : 0.22);
        const wh = rowH * (isGround ? 0.78 : 0.56);

        // 深邃窗洞（暗灰蓝玻璃 + 窗框投影）
        const shade = 52 + Math.round(rng() * 34);
        ctx.fillStyle = `rgb(${shade},${shade + 6},${shade + 12})`;
        if (isGround && !isArtDeco) {
          // 底层经典拱形落地窗/门廊
          const rad = ww / 2;
          ctx.beginPath();
          ctx.arc(x + colW / 2, wy + rad, rad, Math.PI, 0, false);
          ctx.lineTo(x + padX + ww, wy + wh);
          ctx.lineTo(x + padX, wy + wh);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(x + padX, wy, ww, wh);
        }

        // 浅色窗台与过梁压条
        ctx.fillStyle = '#fbf8f1';
        ctx.fillRect(x + padX - 1.5, wy + wh, ww + 3, Math.max(2, rowH * 0.08));
        ctx.fillStyle = 'rgba(248,244,235,0.72)';
        ctx.fillRect(x + padX - 1, wy - 2, ww + 2, 2);
      }
    }

    // Art Deco / 新古典竖向浅石材壁柱肋条
    if (isArtDeco || styleKey === 'neoclassic' || styleKey === 'colonial') {
      ctx.fillStyle = 'rgba(246,242,232,0.42)';
      for (let c = 0; c <= bClamp; c += 1) {
        ctx.fillRect(c * colW - 1.5, 0, 3, h);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  styleMaterials.set(key, texture);
  return texture;
}

let clockTexture = null;
function getClockTexture() {
  if (clockTexture) return clockTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.46;

  ctx.fillStyle = '#f2ede0';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6f6556';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.strokeStyle = '#3e3a32';
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    ctx.lineWidth = i % 3 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
    ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
    ctx.stroke();
  }
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + r * 0.45, cy - r * 0.28);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - r * 0.65);
  ctx.stroke();

  clockTexture = new THREE.CanvasTexture(canvas);
  clockTexture.colorSpace = THREE.SRGBColorSpace;
  return clockTexture;
}

function addClockFaces(parent, size, y, zFront, zBack, xSide) {
  const material = new THREE.MeshStandardMaterial({
    map: getClockTexture(),
    roughness: 0.7,
    metalness: 0.05,
  });
  const geometry = new THREE.PlaneGeometry(size, size);
  const faces = [
    { x: 0, z: zFront, rot: 0 },
    { x: 0, z: zBack, rot: Math.PI },
    { x: xSide, z: 0, rot: Math.PI / 2 },
    { x: -xSide, z: 0, rot: -Math.PI / 2 },
  ];
  for (const f of faces) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(f.x, y, f.z);
    mesh.rotation.y = f.rot;
    parent.add(mesh);
  }
}

const capCache = new Map();
function capMaterials(style) {
  const key = `${style.trim}:${style.roof}`;
  if (!capCache.has(key)) {
    const trim = solid(style.trim, 0.82, 0.02);
    const roof = solid(style.roof, 0.92, 0);
    capCache.set(key, [trim, trim, roof, trim, trim, trim]);
  }
  return capCache.get(key);
}

const solidMaterials = new Map();
function solid(color, roughness = 0.85, metalness = 0.02) {
  const key = `${color}:${roughness}:${metalness}`;
  if (!solidMaterials.has(key)) {
    solidMaterials.set(
      key,
      new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true }),
    );
  }
  return solidMaterials.get(key);
}

function facadeMaterials(styleKey, style, floors, widthMeters = 40) {
  const bays = Math.max(4, Math.min(14, Math.round(widthMeters / 5.5)));
  const isModernGlass = styleKey === 'glass90' || styleKey === 'supertall' || styleKey === 'goldtower';
  const side = new THREE.MeshStandardMaterial({
    color: style.wall,
    map: facadeWindowTexture(styleKey, floors, bays),
    roughness: isModernGlass ? 0.24 : 0.85,
    metalness: isModernGlass ? 0.62 : 0.04,
  });
  const roof = solid(style.roof, 0.92, 0);
  return [side, side, roof, roof, side, side];
}

/** 屋顶四边女儿墙顶边（给外滩与苏州河占位楼增加建筑轮廓厚度） */
function addParapetRim(parent, w, d, topY, rimH, rimT, material) {
  const y = topY + rimH / 2;
  addBox(parent, w, rimH, rimT, material, 0, y, d / 2 - rimT / 2, 'ParapetN');
  addBox(parent, w, rimH, rimT, material, 0, y, -d / 2 + rimT / 2, 'ParapetS');
  addBox(parent, rimT, rimH, d - rimT * 2, material, w / 2 - rimT / 2, y, 0, 'ParapetE');
  addBox(parent, rimT, rimH, d - rimT * 2, material, -w / 2 + rimT / 2, y, 0, 'ParapetW');
}

const box = (w, h, d, material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);

function addBox(parent, w, h, d, material, x = 0, y = 0, z = 0, name) {
  const mesh = box(w, h, d, material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

/* -------------------------------------------------------------------------- */
/* 占位体量                                                                    */
/* -------------------------------------------------------------------------- */

function buildMassing(entry) {
  const { w, d } = entry.footprint;
  const h = entry.height;
  const styleKey = entry.style && STYLES[entry.style] ? entry.style : 'neoclassic';
  const style = STYLES[styleKey];
  const floors = entry.floors || Math.max(3, Math.round(h / 4.2));
  const facade = facadeMaterials(styleKey, style, floors, Math.max(w, d));
  const trim = solid(style.trim, 0.84, 0.03);
  const cap = capMaterials(style);
  const group = new THREE.Group();
  group.name = `Mass:${entry.id}`;

  const shell = (bw, bh, bd, y0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), facade);
    mesh.position.y = y0 + bh / 2;
    group.add(mesh);
    return mesh;
  };

  switch (entry.massing) {
    case 'lowrise': {
      shell(w, h * 0.86, d, 0);
      addBox(group, w + 1.6, h * 0.05, d + 1.6, cap, 0, h * 0.885, 0, 'Cornice');
      addParapetRim(group, w + 0.6, d + 0.6, h * 0.91, Math.max(0.9, h * 0.04), 0.75, trim);
      addBox(group, w * 0.34, h * 0.11, d * 0.3, solid(style.roof), 0, h * 0.965, 0, 'Penthouse');
      break;
    }
    case 'podium': {
      shell(w, h * 0.13, d, 0);
      shell(w * 0.7, h * 0.85, d * 0.7, h * 0.13);
      addBox(group, w * 0.7 + 1.2, h * 0.02, d * 0.7 + 1.2, cap, 0, h * 0.99, 0, 'Crown');
      break;
    }
    case 'dome': {
      shell(w, h * 0.6, d, 0);
      addBox(group, w + 1.4, h * 0.02, d + 1.4, cap, 0, h * 0.61, 0, 'Cornice');
      const drumR = w * 0.24;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(drumR, drumR * 1.06, h * 0.1, 16), trim);
      drum.position.y = h * 0.67;
      group.add(drum);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(drumR * 1.12, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2),
        solid(style.roof, 0.6, 0.12),
      );
      dome.position.y = h * 0.72;
      group.add(dome);
      break;
    }
    case 'pyramid': {
      shell(w, h * 0.72, d, 0);
      addBox(group, w + 1.2, h * 0.03, d + 1.2, cap, 0, h * 0.735, 0, 'Cornice');
      const roofH = h * 0.25;
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry((w * 0.92) / Math.SQRT2, roofH, 4),
        solid(style.roof, 0.55, 0.15),
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.y = h * 0.75 + roofH / 2;
      group.add(roof);
      break;
    }
    case 'tiered': {
      const t = [0.58, 0.24, 0.18];
      const sw = [1, 0.76, 0.52];
      let y = 0;
      for (let i = 0; i < 3; i += 1) {
        shell(w * sw[i], h * t[i], d * sw[i], y);
        y += h * t[i];
        if (i < 2) addBox(group, w * sw[i] + 1, h * 0.012, d * sw[i] + 1, cap, 0, y, 0, 'Setback');
      }
      addBox(group, w * 0.3, h * 0.03, d * 0.3, solid(style.roof), 0, h * 0.985, 0, 'Cap');
      break;
    }
    case 'taper': {
      const rBottom = (w / 2) * Math.SQRT2;
      const rTop = rBottom * (h > 500 ? 0.42 : 0.62);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, 4, 1), facade);
      mesh.rotation.y = Math.PI / 4;
      mesh.position.y = h / 2;
      group.add(mesh);
      break;
    }
    case 'tower': {
      shell(w, h * 0.62, d, 0);
      addBox(group, w + 1.4, h * 0.025, d + 1.4, cap, 0, h * 0.632, 0, 'Cornice');
      const tw = Math.min(w * 0.38, 26);
      const td = Math.min(d * 0.38, 26);
      shell(tw, h * 0.26, td, h * 0.64);
      addBox(group, tw + 1.0, h * 0.02, td + 1.0, cap, 0, h * 0.91, 0, 'TowerCornice');
      const roofH = h * 0.08;
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry((tw * 0.92) / Math.SQRT2, roofH, 4),
        solid(style.roof, 0.55, 0.15),
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.y = h * 0.92 + roofH / 2;
      group.add(roof);
      addClockFaces(group, Math.min(tw, td) * 0.42, h * 0.76, td / 2 + 0.05, -td / 2 - 0.05, tw / 2 + 0.05);
      break;
    }
    case 'box':
    default: {
      shell(w, h * 0.94, d, 0);
      addBox(group, w + 1.4, h * 0.035, d + 1.4, cap, 0, h * 0.9575, 0, 'Cornice');
      addParapetRim(group, w + 0.4, d + 0.4, h * 0.975, Math.max(1.0, Math.min(2.2, h * 0.035)), 0.85, trim);
      addBox(group, w * 0.32, Math.max(2.0, h * 0.06), d * 0.28, solid(style.roof), 0, h * 0.975 + Math.max(1.0, h * 0.03), 0, 'RoofPenthouse');
      break;
    }
  }

  addBox(group, w + 0.5, 0.9, d + 0.5, solid(style.trim, 0.9), 0, 0.45, 0, 'Plinth');
  return group;
}

/* -------------------------------------------------------------------------- */
/* 接地柔和阴影                                                                */
/* -------------------------------------------------------------------------- */

let shadowTexture = null;
function contactShadowTexture() {
  if (shadowTexture) return shadowTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(38,34,28,0.55)');
  grad.addColorStop(0.55, 'rgba(38,34,28,0.3)');
  grad.addColorStop(1, 'rgba(38,34,28,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  shadowTexture = new THREE.CanvasTexture(canvas);
  shadowTexture.colorSpace = THREE.SRGBColorSpace;
  return shadowTexture;
}

function contactShadow(w, d) {
  const material = new THREE.MeshBasicMaterial({
    map: contactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}

/* -------------------------------------------------------------------------- */
/* 主入口                                                                      */
/* -------------------------------------------------------------------------- */

export function buildBuildings(plan) {
  const root = new THREE.Group();
  root.name = 'Buildings';
  const stats = { padMeshes: 0, placeholderMeshes: 0, realMeshes: 0, triangles: 0 };

  const padMaterial = new THREE.MeshStandardMaterial({
    color: 0xb6ae9c,
    roughness: 0.9,
    metalness: 0,
  });

  for (const entry of plan.buildings) {
    const group = new THREE.Group();
    group.name = `Building:${entry.id}`;
    group.position.set(entry.at[0], entry.pad.top, entry.at[1]);
    group.rotation.y = entry.yaw;

    const [ox, oz] = entry.pad.offset || [0, 0];

    // 水平垫层：精准居中于 [ox, oz]，覆盖整个主体与非对称前广场
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(entry.pad.size.w, entry.pad.thickness, entry.pad.size.d),
      padMaterial,
    );
    pad.position.set(ox, -entry.pad.thickness / 2, oz);
    pad.name = 'Pad';
    group.add(pad);
    stats.padMeshes += 1;

    const shadow = contactShadow(entry.pad.size.w + 10, entry.pad.size.d + 10);
    shadow.position.set(ox, 0.012, oz);
    group.add(shadow);

    let body;
    if (entry.kind === 'real') {
      const factory = FACTORIES[entry.factory];
      if (!factory) throw new Error(`未注册的精模工厂：${entry.factory}`);
      body = factory();
      stats.realMeshes += countMeshes(body);
    } else {
      body = buildMassing(entry);
      stats.placeholderMeshes += countMeshes(body);
    }
    body.name = entry.kind === 'real' ? `Model:${entry.id}` : `Massing:${entry.id}`;
    group.add(body);

    group.userData = {
      id: entry.id,
      name: entry.name,
      kind: entry.kind,
      height: entry.height,
      padTop: entry.pad.top,
    };

    root.add(group);
  }

  stats.triangles = countTriangles(root);
  return { group: root, stats };
}

function countMeshes(node) {
  let n = 0;
  node.traverse((child) => {
    if (child.isMesh) n += 1;
  });
  return n;
}

function countTriangles(node) {
  let n = 0;
  node.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const geo = child.geometry;
    const count = geo.index ? geo.index.count : geo.getAttribute('position').count;
    n += count / 3;
  });
  return Math.round(n);
}
