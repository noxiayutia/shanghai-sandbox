/**
 * 建筑落位 —— 两栋已验收单体 + 其余地标的体量占位
 * ===========================================================================
 * 每栋建筑都是「垫层 + 体量」两层结构：
 *
 *   y = padTop ─┬─ 建筑（局部最低点 y = 0）
 *               └─ 垫层顶面（严格水平）
 *   y = padBottom ─ 垫层底面（埋进坡里 1.2 m）
 *
 * 所以不管脚下是平地、河岸还是 0.78% 的缓坡，建筑四个角一定落在同一张
 * 水平面上，既不会悬空，也不会有一角陷进坡里。
 */

import * as THREE from 'three';
import { STYLES } from '../config/waibaidu-layout.js';
import { createCustomsHouse } from '../models/customs-house.js';
import { createOrientalPearlTower } from '../models/oriental-pearl-tower.js';

const FACTORIES = {
  createCustomsHouse,
  createOrientalPearlTower,
};

/* -------------------------------------------------------------------------- */
/* 材质                                                                        */
/* -------------------------------------------------------------------------- */

const styleMaterials = new Map();

/** 楼层横缝贴图：纯白底 + 一道灰线，靠 repeat.y = 层数拉出层高节奏 */
let bandCanvas = null;
function bandTexture(floors) {
  if (!bandCanvas) {
    bandCanvas = document.createElement('canvas');
    bandCanvas.width = 32;
    bandCanvas.height = 32;
    const ctx = bandCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#d2d2d2';
    ctx.fillRect(0, 0, 32, 3);
    ctx.fillStyle = '#e4e4e4';
    ctx.fillRect(0, 3, 32, 2);
  }
  const key = `band:${floors}`;
  if (styleMaterials.has(key)) return styleMaterials.get(key);

  const texture = new THREE.CanvasTexture(bandCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, Math.max(2, floors));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  styleMaterials.set(key, texture);
  return texture;
}

const capCache = new Map();

/** 檐口 / 退台这类「压在体量顶上」的薄板：顶面换成屋面色 */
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

/** 带楼层横缝的墙体材质组；BoxGeometry 材质顺序 [+X, −X, +Y, −Y, +Z, −Z] */
function facadeMaterials(style, floors) {
  const side = new THREE.MeshStandardMaterial({
    color: style.wall,
    map: bandTexture(floors),
    roughness: 0.85,
    metalness: 0.03,
    flatShading: true,
  });
  const roof = solid(style.roof, 0.92, 0);
  return [side, side, roof, roof, side, side];
}

/* -------------------------------------------------------------------------- */
/* 几何小工具                                                                  */
/* -------------------------------------------------------------------------- */

const box = (w, h, d, material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);

function addBox(parent, w, h, d, material, x = 0, y = 0, z = 0, name) {
  const mesh = box(w, h, d, material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

/* -------------------------------------------------------------------------- */
/* 钟面                                                                        */
/* -------------------------------------------------------------------------- */

let clockTexture = null;
function clockFaceTexture() {
  if (clockTexture) return clockTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const c = size / 2;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.94, 0, Math.PI * 2);
  ctx.fillStyle = '#f1ead9';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#5a5348';
  ctx.stroke();

  ctx.strokeStyle = '#5a5348';
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const r0 = c * 0.78;
    const r1 = c * 0.88;
    ctx.lineWidth = i % 3 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0);
    ctx.lineTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1);
    ctx.stroke();
  }

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(c + Math.sin(-Math.PI / 3) * c * 0.46, c - Math.cos(-Math.PI / 3) * c * 0.46);
  ctx.stroke();
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(c + Math.sin(Math.PI / 6) * c * 0.68, c - Math.cos(Math.PI / 6) * c * 0.68);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(c, c, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#5a5348';
  ctx.fill();

  clockTexture = new THREE.CanvasTexture(canvas);
  clockTexture.colorSpace = THREE.SRGBColorSpace;
  clockTexture.anisotropy = 4;
  return clockTexture;
}

function addClockFaces(parent, size, y, zFront, zBack, xSide) {
  const material = new THREE.MeshBasicMaterial({
    map: clockFaceTexture(),
    transparent: true,
    depthWrite: false,
  });
  const geometry = new THREE.CircleGeometry(size / 2, 24);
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

/* -------------------------------------------------------------------------- */
/* 占位体量                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * 按 massing 类型叠几块体量。刻意不做细部 —— 这些位置等的就是
 * 「以后谁验收通过谁替换成正式模型」。
 */
function buildMassing(entry) {
  const { w, d } = entry.footprint;
  const h = entry.height;
  const style = STYLES[entry.style] || STYLES.neoclassic;
  const floors = entry.floors || Math.max(3, Math.round(h / 4.2));
  const facade = facadeMaterials(style, floors);
  const trim = solid(style.trim, 0.82, 0.02);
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
      const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(drumR, drumR * 1.06, h * 0.1, 16),
        trim,
      );
      drum.position.y = h * 0.67;
      group.add(drum);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(drumR * 1.12, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2),
        solid(style.roof, 0.6, 0.12),
      );
      dome.position.y = h * 0.72;
      group.add(dome);
      const finial = new THREE.Mesh(
        new THREE.CylinderGeometry(drumR * 0.1, drumR * 0.14, h * 0.04, 8),
        solid(style.trim),
      );
      finial.position.y = h * 0.72 + drumR * 1.12 + h * 0.02;
      group.add(finial);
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
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(rTop, rBottom, h, 4, 1),
        facade,
      );
      mesh.rotation.y = Math.PI / 4;
      mesh.position.y = h / 2;
      group.add(mesh);
      break;
    }
    case 'tower': {
      // 方盒基座 + 中央塔楼 + 四坡锥顶，用于邮政总局 / 浦江饭店 / 领事馆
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
      shell(w, h * 0.955, d, 0);
      addBox(group, w + 1.4, h * 0.045, d + 1.4, cap, 0, h * 0.9775, 0, 'Cornice');
      break;
    }
  }

  // 勒脚：把建筑与垫层的接缝盖住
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
  grad.addColorStop(0, 'rgba(38,34,28,0.5)');
  grad.addColorStop(0.55, 'rgba(38,34,28,0.26)');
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

    // 垫层：顶面严格水平，正好落在 y = 0（局部），底面到 -thickness
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(entry.pad.size.w, entry.pad.thickness, entry.pad.size.d),
      padMaterial,
    );
    pad.position.y = -entry.pad.thickness / 2;
    pad.name = 'Pad';
    group.add(pad);
    stats.padMeshes += 1;

    const shadow = contactShadow(entry.pad.size.w + 10, entry.pad.size.d + 10);
    shadow.position.y = 0.012;
    group.add(shadow);

    let body;
    if (entry.kind === 'real') {
      const factory = FACTORIES[entry.factory];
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
