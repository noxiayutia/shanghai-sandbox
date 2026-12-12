/**
 * 三座跨苏州河的桥
 * ===========================================================================
 * 外白渡桥：两孔下承式钢桁架，桥轴南北向，接中山东一路。
 * 乍浦路桥 / 四川路桥：三孔混凝土梁桥，桥轴同样南北向。
 *
 * 三座桥的墩台都从 plan 里拿 pad.top —— 也就是「水平垫层顶面」。
 * 桥墩不是从河床直接长出来的：先有一块水平承台（垫层），墩身再坐在承台上，
 * 所以不管河床怎么起伏，墩底都不会悬空，也不会有一角埋进泥里。
 *
 * 桁架杆件很多，全部 merge 成 1 个 mesh；否则 200 多根杆件会把 draw call 打爆。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

/* -------------------------------------------------------------------------- */
/* 几何小工具                                                                  */
/* -------------------------------------------------------------------------- */

function boxGeo(w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

/** 在两点之间架一根方杆 */
function memberGeo(p1, p2, thickness) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  const g = new THREE.BoxGeometry(thickness, len, thickness);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
  const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

function mergeMesh(geoms, material, name) {
  if (!geoms.length) return null;
  const merged = mergeGeometries(geoms, false);
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  return mesh;
}


/** 桥头引道：从桥面顶落到岸上路面，避免桥端出现一步台阶 */
function rampGeo(width, deckTop, roadY, length, zEnd, dir) {
  const rise = Math.max(0.15, deckTop - roadY);
  const angle = Math.asin(Math.min(0.6, rise / length)) * dir;
  const g = new THREE.BoxGeometry(width, 0.3, length);
  g.rotateX(angle);
  const y0 = (deckTop + roadY) / 2 - 0.15 * Math.cos(angle);
  g.translate(0, y0, zEnd + (dir * length) / 2);
  return g;
}

function steelMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.52, metalness: 0.22, flatShading: true });
}

function stoneMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, flatShading: true });
}

/* -------------------------------------------------------------------------- */
/* 木板贴图                                                                    */
/* -------------------------------------------------------------------------- */

let woodTexture = null;
function getWoodTexture() {
  if (woodTexture) return woodTexture;
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b98a5a';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? '#6b4a32' : '#a8784c';
    ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = 'rgba(80, 55, 36, 0.18)';
    for (let k = 0; k < 3; k += 1) {
      const gx = 4 + ((y * 7 + k * 19) % (w - 8));
      ctx.fillRect(gx, y + 4 + k * 3, 1, 10);
    }
  }
  woodTexture = new THREE.CanvasTexture(canvas);
  woodTexture.wrapS = THREE.RepeatWrapping;
  woodTexture.wrapT = THREE.RepeatWrapping;
  woodTexture.repeat.set(1, 34);
  woodTexture.colorSpace = THREE.SRGBColorSpace;
  woodTexture.anisotropy = 4;
  return woodTexture;
}

/* -------------------------------------------------------------------------- */
/* 桥墩 / 桥台                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * 每个支撑点 = 水平垫层 + 承台 + 墩身。
 * 垫层顶面来自 plan，承台从 pad.top 起 0.8 m 高，稍微放大一圈。
 */
function buildSupport(spec, support, materials) {
  const pieces = [];
  const x = support.at[0] - spec.at[0];
  const z = support.at[1] - spec.at[1];
  const pad = support.pad;
  const deckTop = spec.deckY + 0.1;
  const deckBottom = spec.deckY - spec.deckThickness;

  // 水平垫层（承台底座）
  pieces.push(
    boxGeo(pad.size.w, pad.thickness, pad.size.d, x, pad.top - pad.thickness / 2, z),
  );

  if (support.kind === 'abutment') {
    const h = Math.max(0.35, deckTop - pad.top);
    pieces.push(boxGeo(support.footprint.w, h, support.footprint.d, x, pad.top + h / 2, z));
    // 两侧翼墙，把桥台和岸坡接住
    for (const side of [-1, 1]) {
      const wingW = 3.2;
      const wingD = support.footprint.d + 5;
      pieces.push(
        boxGeo(wingW, h * 0.8, wingD, x + side * (support.footprint.w / 2 + wingW / 2), pad.top + h * 0.4, z),
      );
    }
    return pieces;
  }

  // 桥墩：承台 + 墩身 + 分水尖
  const footingH = 0.9;
  const shaftW = Math.max(6, support.footprint.w - 8);
  const shaftD = Math.max(5, support.footprint.d - 4);
  const shaftBottom = pad.top + footingH;
  const shaftH = Math.max(0.8, deckBottom - shaftBottom);
  const midY = shaftBottom + shaftH / 2;

  pieces.push(boxGeo(support.footprint.w, footingH, support.footprint.d, x, pad.top + footingH / 2, z));
  pieces.push(boxGeo(shaftW, shaftH, shaftD, x, midY, z));

  // 两端圆形分水尖：圆柱半埋进墩身，外缘正好落在 footprint 内
  const noseR = Math.min(shaftD / 2, (support.footprint.w - shaftW) / 2);
  if (noseR > 0.6) {
    for (const side of [-1, 1]) {
      const g = new THREE.CylinderGeometry(noseR, noseR, shaftH, 10, 1);
      g.translate(x + side * (shaftW / 2), midY, z);
      pieces.push(g);
    }
  }

  // 墩帽
  pieces.push(
    boxGeo(shaftW + 1.4, 0.7, shaftD + 1.4, x, Math.max(shaftBottom + shaftH - 0.35, deckBottom - 0.35), z),
  );

  return pieces;
}

/* -------------------------------------------------------------------------- */
/* 外白渡桥：下承式钢桁架                                                      */
/* -------------------------------------------------------------------------- */

function buildWaibaidu(spec, plan) {
  const group = new THREE.Group();
  group.name = `Bridge:${spec.id}`;

  const steelGeoms = [];
  const stoneGeoms = [];
  const woodGeoms = [];
  const railGeoms = [];

  const halfL = spec.length / 2;
  const halfW = spec.width / 2;
  const deckY = spec.deckY;
  const deckBottom = deckY - spec.deckThickness;

  // 桥面主梁
  const deckGeoms = [boxGeo(spec.width, spec.deckThickness, spec.length, 0, deckY - spec.deckThickness / 2, 0)];
  // 车行道面
  const roadWidth = spec.width - 8.4;
  const roadGeoms = [boxGeo(roadWidth, 0.1, spec.length - 1.2, 0, deckY + 0.05, 0)];
  const yellowGeoms = [];
  const whiteGeoms = [];
  for (const x of [-0.18, 0.18]) {
    yellowGeoms.push(boxGeo(0.14, 0.02, spec.length - 2.4, x, deckY + 0.11, 0));
  }
  for (let z = -halfL + 3; z <= halfL - 3; z += 6) {
    for (const x of [-2.6, 2.6]) {
      whiteGeoms.push(boxGeo(0.12, 0.02, 3.2, x, deckY + 0.11, z));
    }
  }
  // 桥头引道
  const approachGeoms = [
    rampGeo(spec.width, deckY, 0.32, 10, halfL, 1),
    rampGeo(spec.width, deckY, 0.32, 10, -halfL, -1),
  ];

  // 两侧木栈道
  for (const side of [-1, 1]) {
    const x = side * (halfW - 2.2);
    woodGeoms.push(boxGeo(4.0, 0.24, spec.length - 1.0, x, deckY + 0.12, 0));
    // 内侧路缘
    stoneGeoms.push(boxGeo(0.35, 0.22, spec.length - 1.0, side * (halfW - 4.3), deckY + 0.11, 0));
  }

  // 栏杆：立柱 + 两道横杆
  for (const side of [-1, 1]) {
    const x = side * (halfW - 0.35);
    for (let z = -halfL + 1.2; z <= halfL - 1.2; z += 2.4) {
      railGeoms.push(boxGeo(0.16, 1.15, 0.16, x, deckY + 0.72, z));
    }
    for (const y of [deckY + 0.38, deckY + 1.24]) {
      railGeoms.push(boxGeo(0.18, 0.12, spec.length - 1.2, x, y, 0));
    }
    for (let z = -halfL + 1.2; z <= halfL - 1.2; z += 2.4) {
      railGeoms.push(boxGeo(0.1, 0.1, 2.0, x, deckY + 0.82, z));
    }
  }

  // 两片桁架
  const trussX = halfW - 1.25;
  const bottomY = deckY + 0.36;
  const panels = spec.panelCount;
  const panelLen = spec.length / panels;
  const topAt = (z) => {
    const t = Math.abs(Math.sin((Math.PI * z) / spec.length));
    return deckY + spec.trussMinHeight + (spec.trussHeight - spec.trussMinHeight) * t;
  };

  for (const side of [-1, 1]) {
    const x = side * trussX;
    // 上下弦
    for (let i = 0; i < panels; i += 1) {
      const z0 = -halfL + i * panelLen;
      const z1 = z0 + panelLen;
      steelGeoms.push(
        memberGeo(
          new THREE.Vector3(x, bottomY, z0),
          new THREE.Vector3(x, bottomY, z1),
          0.62,
        ),
      );
      steelGeoms.push(
        memberGeo(
          new THREE.Vector3(x, topAt(z0), z0),
          new THREE.Vector3(x, topAt(z1), z1),
          0.58,
        ),
      );
    }

    // 竖杆
    for (let i = 0; i <= panels; i += 1) {
      const z = -halfL + i * panelLen;
      steelGeoms.push(
        memberGeo(
          new THREE.Vector3(x, bottomY, z),
          new THREE.Vector3(x, topAt(z), z),
          0.38,
        ),
      );
    }

    // X 形斜杆
    for (let i = 0; i < panels; i += 1) {
      const z0 = -halfL + i * panelLen;
      const z1 = z0 + panelLen;
      steelGeoms.push(
        memberGeo(
          new THREE.Vector3(x, bottomY, z0),
          new THREE.Vector3(x, topAt(z1), z1),
          0.26,
        ),
      );
      steelGeoms.push(
        memberGeo(
          new THREE.Vector3(x, topAt(z0), z0),
          new THREE.Vector3(x, bottomY, z1),
          0.26,
        ),
      );
    }
  }

  // 上平联：横撑 + 交叉斜撑
  for (let i = 0; i <= panels; i += 1) {
    const z = -halfL + i * panelLen;
    const y = topAt(z);
    steelGeoms.push(boxGeo(trussX * 2, 0.34, 0.34, 0, y, z));
    if (i % 2 === 0) {
      steelGeoms.push(boxGeo(trussX * 2, 0.24, 0.24, 0, y + 0.55, z));
    }
  }
  for (let i = 0; i < panels; i += 1) {
    const z0 = -halfL + i * panelLen;
    const z1 = z0 + panelLen;
    const y0 = topAt(z0);
    const y1 = topAt(z1);
    steelGeoms.push(
      memberGeo(
        new THREE.Vector3(-trussX, y0, z0),
        new THREE.Vector3(trussX, y1, z1),
        0.18,
      ),
    );
    steelGeoms.push(
      memberGeo(
        new THREE.Vector3(trussX, y0, z0),
        new THREE.Vector3(-trussX, y1, z1),
        0.18,
      ),
    );
  }

  // 端部门架
  for (const z of [-halfL + 0.4, halfL - 0.4]) {
    for (const side of [-1, 1]) {
      steelGeoms.push(boxGeo(0.34, topAt(z) - bottomY, 0.34, side * trussX, (topAt(z) + bottomY) / 2, z));
    }
    steelGeoms.push(boxGeo(trussX * 2, 0.36, 0.36, 0, topAt(z), z));
  }

  // 墩台
  for (const support of plan.bridges.find((b) => b.id === spec.id).supports) {
    stoneGeoms.push(...buildSupport(spec, support, {}));
  }

  const steelMesh = mergeMesh(steelGeoms, steelMaterial(spec.color), 'TrussSteel');
  const stoneMesh = mergeMesh(stoneGeoms, stoneMaterial(spec.stoneColor), 'BridgeStone');
  const deckMesh = mergeMesh(
    deckGeoms,
    new THREE.MeshStandardMaterial({ color: deckBottom > 0 ? 0x77736a : 0x6b6860, roughness: 0.9, metalness: 0.04 }),
    'BridgeDeck',
  );
  const roadMesh = mergeMesh(
    roadGeoms,
    new THREE.MeshStandardMaterial({ color: spec.roadColor, roughness: 0.92, metalness: 0.02 }),
    'BridgeRoad',
  );
  const woodMesh = mergeMesh(
    woodGeoms,
    new THREE.MeshStandardMaterial({ map: getWoodTexture(), color: 0x9a7048, roughness: 0.86, metalness: 0 }),
    'BridgeWood',
  );
  const railMesh = mergeMesh(
    railGeoms,
    new THREE.MeshStandardMaterial({ color: spec.railColor, roughness: 0.58, metalness: 0.18 }),
    'BridgeRail',
  );
  const approachMesh = mergeMesh(
    approachGeoms,
    new THREE.MeshStandardMaterial({ color: 0x7a766d, roughness: 0.9, metalness: 0.03 }),
    'BridgeApproach',
  );
  const yellowMesh = mergeMesh(
    yellowGeoms,
    new THREE.MeshStandardMaterial({ color: 0xd8b24a, roughness: 0.7, metalness: 0 }),
    'BridgeCenterLine',
  );
  const whiteMesh = mergeMesh(
    whiteGeoms,
    new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.7, metalness: 0 }),
    'BridgeLaneLines',
  );

  for (const mesh of [deckMesh, roadMesh, woodMesh, steelMesh, railMesh, stoneMesh, approachMesh, yellowMesh, whiteMesh]) {
    if (mesh) group.add(mesh);
  }

  // 桥名石牌
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(7.5, 1.15, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x6f675a, roughness: 0.85, metalness: 0.05 }),
  );
  plaque.position.set(0, deckY + 1.35, halfL - 2.5);
  group.add(plaque);

  return group;
}

/* -------------------------------------------------------------------------- */
/* 乍浦路桥 / 四川路桥：混凝土梁桥                                              */
/* -------------------------------------------------------------------------- */

function buildBeamBridge(spec, plan) {
  const group = new THREE.Group();
  group.name = `Bridge:${spec.id}`;

  const concreteGeoms = [];
  const stoneGeoms = [];
  const railGeoms = [];

  const halfL = spec.length / 2;
  const halfW = spec.width / 2;
  const deckY = spec.deckY;
  const deckBottom = deckY - spec.deckThickness;

  // 主梁 + 两侧边梁
  concreteGeoms.push(boxGeo(spec.width, spec.deckThickness, spec.length, 0, deckY - spec.deckThickness / 2, 0));
  for (const side of [-1, 1]) {
    concreteGeoms.push(
      boxGeo(0.8, spec.deckThickness + 0.8, spec.length, side * (halfW - 0.4), deckY - spec.deckThickness / 2 - 0.25, 0),
    );
  }

  // 车行道面
  const roadWidth = spec.width - 6.0;
  const roadGeoms = [boxGeo(roadWidth, 0.1, spec.length - 1.2, 0, deckY + 0.05, 0)];
  const yellowGeoms = [];
  const whiteGeoms = [];
  for (const x of [-0.18, 0.18]) {
    yellowGeoms.push(boxGeo(0.14, 0.02, spec.length - 2.4, x, deckY + 0.11, 0));
  }
  for (let z = -halfL + 3; z <= halfL - 3; z += 6) {
    for (const x of [-3.2, 3.2]) {
      whiteGeoms.push(boxGeo(0.12, 0.02, 3.2, x, deckY + 0.11, z));
    }
  }
  const approachGeoms = [
    rampGeo(spec.width, deckY, spec.deckY - 1.15, 12, halfL, 1),
    rampGeo(spec.width, deckY, spec.deckY - 1.15, 12, -halfL, -1),
  ];

  // 人行道
  for (const side of [-1, 1]) {
    concreteGeoms.push(boxGeo(2.6, 0.18, spec.length - 1.0, side * (halfW - 1.7), deckY + 0.09, 0));
  }

  // 混凝土栏杆：立柱 + 压顶
  for (const side of [-1, 1]) {
    const x = side * (halfW - 0.35);
    for (let z = -halfL + 1.2; z <= halfL - 1.2; z += 2.6) {
      railGeoms.push(boxGeo(0.22, 0.95, 0.22, x, deckY + 0.62, z));
    }
    railGeoms.push(boxGeo(0.3, 0.14, spec.length - 1.2, x, deckY + 1.12, 0));
    railGeoms.push(boxGeo(0.24, 0.12, spec.length - 1.2, x, deckY + 0.28, 0));
  }

  // 墩台：垫层 + 承台 + 双柱 + 盖梁
  const supports = plan.bridges.find((b) => b.id === spec.id).supports;
  for (const support of supports) {
    const x = support.at[0] - spec.at[0];
    const z = support.at[1] - spec.at[1];
    const pad = support.pad;
    stoneGeoms.push(boxGeo(pad.size.w, pad.thickness, pad.size.d, x, pad.top - pad.thickness / 2, z));

    if (support.kind === 'abutment') {
      const h = Math.max(0.35, deckY + 0.1 - pad.top);
      concreteGeoms.push(
        boxGeo(support.footprint.w, h, support.footprint.d, x, pad.top + h / 2, z),
      );
      continue;
    }

    const footingH = 0.8;
    const capH = 1.0;
    const capY = deckBottom - capH / 2;
    const colBottom = pad.top + footingH;
    const colH = Math.max(0.8, deckBottom - capH - colBottom);
    const colMid = colBottom + colH / 2;

    concreteGeoms.push(boxGeo(support.footprint.w, footingH, support.footprint.d, x, pad.top + footingH / 2, z));
    // 盖梁
    concreteGeoms.push(boxGeo(support.footprint.w, capH, support.footprint.d * 0.72, x, capY, z));
    // 双柱
    for (const side of [-1, 1]) {
      const colX = x + side * (support.footprint.w / 2 - 4.2);
      concreteGeoms.push(boxGeo(2.4, colH, support.footprint.d * 0.55, colX, colMid, z));
    }
  }

  const concreteMesh = mergeMesh(
    concreteGeoms,
    new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.9, metalness: 0.02, flatShading: true }),
    'BeamConcrete',
  );
  const stoneMesh = mergeMesh(stoneGeoms, stoneMaterial(spec.stoneColor), 'BeamStone');
  const roadMesh = mergeMesh(
    roadGeoms,
    new THREE.MeshStandardMaterial({ color: spec.roadColor, roughness: 0.92, metalness: 0.02 }),
    'BeamRoad',
  );
  const railMesh = mergeMesh(
    railGeoms,
    new THREE.MeshStandardMaterial({ color: spec.railColor, roughness: 0.8, metalness: 0.02 }),
    'BeamRail',
  );
  const approachMesh = mergeMesh(
    approachGeoms,
    new THREE.MeshStandardMaterial({ color: 0x8d887c, roughness: 0.9, metalness: 0.02 }),
    'BeamApproach',
  );
  const yellowMesh = mergeMesh(
    yellowGeoms,
    new THREE.MeshStandardMaterial({ color: 0xd8b24a, roughness: 0.7, metalness: 0 }),
    'BeamCenterLine',
  );
  const whiteMesh = mergeMesh(
    whiteGeoms,
    new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.7, metalness: 0 }),
    'BeamLaneLines',
  );

  for (const mesh of [concreteMesh, roadMesh, railMesh, stoneMesh, approachMesh, yellowMesh, whiteMesh]) {
    if (mesh) group.add(mesh);
  }

  return group;
}

/* -------------------------------------------------------------------------- */
/* 出口                                                                        */
/* -------------------------------------------------------------------------- */

export function buildBridges(plan) {
  const root = new THREE.Group();
  root.name = 'Bridges';
  const stats = { count: 0, meshes: 0, triangles: 0 };

  for (const spec of plan.bridges) {
    const group = spec.kind === 'truss' ? buildWaibaidu(spec, plan) : buildBeamBridge(spec, plan);
    group.userData = { id: spec.id, name: spec.name, kind: spec.kind };
    root.add(group);
    stats.count += 1;
  }

  root.traverse((child) => {
    if (child.isMesh) {
      stats.meshes += 1;
      const count = child.geometry.index ? child.geometry.index.count : child.geometry.getAttribute('position').count;
      stats.triangles += count / 3;
    }
  });
  stats.triangles = Math.round(stats.triangles);

  return { group: root, stats };
}
