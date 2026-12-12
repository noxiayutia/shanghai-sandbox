/**
 * 上海南浦大桥 · 主桥段 —— 纯几何模型工厂（1 世界单位 = 1 米，+Y 向上，正面 +Z，最低点 y = 0）
 * ===========================================================================
 * 重修要点：
 * 1. 保持两座 H 型主塔位置（nearTowerZ = 0, farTowerZ = 420，主跨 420 m，塔高 150 m，桥面顶标高 46 m）完全不变；
 * 2. 斜拉索改用极细 CylinderGeometry + InstancedMesh 合批（仅 1 个 Draw Call），严格绷直、严禁下垂弧度，
 *    两塔主跨侧与边跨侧对称布置干净扇形双排拉索（顶部约 1/3 高度区间锚固）；
 * 3. 统一主桥与引桥深灰沥青路面、白色车道虚实线、双黄中心线与浅灰混凝土防撞护栏，全部采用 MeshStandardMaterial；
 * 4. 边跨辅助墩改为简洁整齐的浅暖灰圆柱混凝土双柱墩 + 盖梁；保留主塔上横梁双面红色「南浦大桥」题字牌。
 */

import * as THREE from 'three';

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
      clearRect() {},
      fillRect() {},
      strokeRect() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      fill() {},
      stroke() {},
      fillText() {},
      strokeText() {},
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale() {},
      measureText: () => ({ width: 0 }),
    }),
  };
}

/** 保持主塔中心与主跨几何不变；对称延伸边跨至 -196 / +616（中点仍为 210），使边跨与主跨拉索几乎完全对称 */
export const NANPU_BRIDGE_SPEC = {
  nearTowerZ: 0,
  farTowerZ: 420,
  deckStartZ: -196,
  deckEndZ: 616,
  deckW: 30,
  deckT: 2.6,
  deckTopY: 46,
  lanes: 6,
  towerH: 150,
  colW: 5.2,
  colD: 8.0,
  colGap: 36,
  crossBeamY: 122,
  crossBeamH: 9.2,
  crossBeamT: 5.2,
  lowerBeamY: 40.5,
  lowerBeamH: 4.8,
  capH: 2.4,
  cablesPerFan: 22,
  cableR: 0.16,
  cableTopY: 144,
  cableAnchorDrop: 40, // 顶部约 1/3 塔高区间（y: 144 -> 104）
  cableNearZ: 24,
  cableFarZ: 196,      // 主跨侧锚固至接近跨中（420/2 = 210）
  cableNearZSide: 24,
  cableFarZSide: 188,  // 边跨侧几乎完全对称，彻底消除左短右长
  cableDeckX: 15.35,   // 桥面两侧护栏外缘
  cableTowerX: 18.0,   // 主塔双柱中心线
  railH: 1.25,
  railCapH: 0.2,
  railPostStep: 16,
  pierR: 1.9,
  pierX: 10.0,
  pierStep: 48,
};

let cachedDefaultRoadMap = null;
let cachedSignMap = null;

function createDefaultAsphaltTexture() {
  if (cachedDefaultRoadMap) return cachedDefaultRoadMap;
  const w = 512;
  const h = 512;
  const canvas = createSafeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // 与 cityContext.getAsphaltRoadTexture 一致的深灰沥青底色
  ctx.fillStyle = '#4c5054';
  ctx.fillRect(0, 0, w, h);

  const usableW = w * 0.88;
  const leftEdge = w * 0.06;
  const lanes = NANPU_BRIDGE_SPEC.lanes;
  const laneW = usableW / lanes;

  // 轮迹微弱磨损带
  for (let i = 0; i < lanes; i += 1) {
    const cx = leftEdge + (i + 0.5) * laneW;
    ctx.fillStyle = 'rgba(32,35,38,0.16)';
    ctx.fillRect(cx - laneW * 0.24, 0, laneW * 0.14, h);
    ctx.fillRect(cx + laneW * 0.1, 0, laneW * 0.14, h);
  }

  // 两侧浅灰路缘带
  ctx.fillStyle = '#8b8e8f';
  ctx.fillRect(0, 0, leftEdge * 0.65, h);
  ctx.fillRect(w - leftEdge * 0.65, 0, leftEdge * 0.65, h);

  // 两侧白色边缘实线
  ctx.fillStyle = 'rgba(238,240,236,0.9)';
  ctx.fillRect(leftEdge, 0, 5, h);
  ctx.fillRect(w - leftEdge - 5, 0, 5, h);

  // 中央双黄实线
  const midX = w / 2;
  ctx.fillStyle = 'rgba(224,184,78,0.92)';
  ctx.fillRect(midX - 6, 0, 4, h);
  ctx.fillRect(midX + 2, 0, 4, h);

  // 同向白色车道虚线
  ctx.fillStyle = 'rgba(236,238,232,0.88)';
  const dashCount = 4;
  const dashStep = h / dashCount;
  const dashLen = dashStep * 0.46;
  for (let i = 1; i < lanes; i += 1) {
    if (i === lanes / 2) continue;
    const lx = leftEdge + i * laneW;
    for (let d = 0; d < dashCount; d += 1) {
      ctx.fillRect(lx - 2, d * dashStep + dashStep * 0.12, 4, dashLen);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cachedDefaultRoadMap = tex;
  return tex;
}

function createBridgeSignTexture() {
  if (cachedSignMap) return cachedSignMap;
  const canvas = createSafeCanvas(1024, 256);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 经典朱红色「南浦大桥」题字（略带细微暖金描边，白昼/日落/夜景均清晰利落）
  ctx.font = 'bold 162px "Microsoft YaHei", "SimHei", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(92, 16, 14, 0.55)';
  ctx.strokeText('南浦大桥', canvas.width / 2, canvas.height / 2 + 8);
  ctx.fillStyle = '#c82b24';
  ctx.fillText('南浦大桥', canvas.width / 2, canvas.height / 2 + 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cachedSignMap = tex;
  return tex;
}

function addBox(parent, w, h, d, x, y, z, mat, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  if (name) mesh.name = name;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function createNanpuBridge(options = {}) {
  const { foundationBottomY = null, roadMap = null } = options;
  const spec = NANPU_BRIDGE_SPEC;

  const deckBottom = spec.deckTopY - spec.deckT;
  const deckCenter = spec.deckTopY - spec.deckT / 2;
  const deckLen = spec.deckEndZ - spec.deckStartZ;
  const deckMid = (spec.deckStartZ + spec.deckEndZ) / 2;

  const group = new THREE.Group();
  group.name = 'NanpuBridge';

  // 统一 PBR 材质体系（MeshStandardMaterial，与场景三态光照和引桥完全一致）
  const mats = {
    tower: new THREE.MeshStandardMaterial({ color: 0xe3e0d8, roughness: 0.78, metalness: 0.04 }),
    towerShade: new THREE.MeshStandardMaterial({ color: 0xd0ccc2, roughness: 0.82, metalness: 0.04 }),
    base: new THREE.MeshStandardMaterial({ color: 0xb6b2a8, roughness: 0.88, metalness: 0.02 }),
    foundation: new THREE.MeshStandardMaterial({ color: 0x9c988e, roughness: 0.92, metalness: 0.02 }),
    deckSide: new THREE.MeshStandardMaterial({ color: 0x96938b, roughness: 0.85, metalness: 0.04 }),
    deckBottom: new THREE.MeshStandardMaterial({ color: 0x807d76, roughness: 0.88, metalness: 0.04 }),
    rail: new THREE.MeshStandardMaterial({ color: 0xc8c5bc, roughness: 0.84, metalness: 0.04 }),
    railCap: new THREE.MeshStandardMaterial({ color: 0xdcd9d0, roughness: 0.78, metalness: 0.05 }),
    pier: new THREE.MeshStandardMaterial({ color: 0xc2beb5, roughness: 0.88, metalness: 0.02 }),
    cable: new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.42, metalness: 0.45 }),
  };

  // 路面贴图克隆并按主桥全长平铺（约每 36 m 重复一次虚线周期，与引桥与城市主干道一致）
  const baseRoadTex = roadMap || createDefaultAsphaltTexture();
  const deckRoadTex = baseRoadTex.clone();
  deckRoadTex.wrapS = THREE.RepeatWrapping;
  deckRoadTex.wrapT = THREE.RepeatWrapping;
  deckRoadTex.repeat.set(1, Math.max(1, Math.round(deckLen / 36)));
  deckRoadTex.needsUpdate = true;

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: deckRoadTex,
    roughness: 0.88,
    metalness: 0.04,
  });

  // 1. 主桥桥面箱梁（顶面铺深灰沥青+标线，两侧/底面为浅中灰混凝土）
  const deckMaterials = [
    mats.deckSide,
    mats.deckSide,
    roadMat,
    mats.deckBottom,
    mats.deckSide,
    mats.deckSide,
  ];
  const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(spec.deckW, spec.deckT, deckLen), deckMaterials);
  deckMesh.name = 'NanpuMainDeckRoad';
  deckMesh.position.set(0, deckCenter, deckMid);
  group.add(deckMesh);

  // 2. 两侧连续浅灰混凝土防撞护栏 + 压顶条 + 简洁立柱
  for (const side of [-1, 1]) {
    const rx = side * (spec.deckW / 2 + 0.25);
    addBox(group, 0.45, spec.railH, deckLen, rx, spec.deckTopY + spec.railH / 2, deckMid, mats.rail, 'NanpuMainRail');
    addBox(
      group,
      0.62,
      spec.railCapH,
      deckLen,
      rx,
      spec.deckTopY + spec.railH + spec.railCapH / 2,
      deckMid,
      mats.railCap,
      'NanpuMainRailCap',
    );
  }

  // 3. 两座 H 型主塔（严格对称，带下部收分塔座、上下横梁与顶帽）
  const buildTower = (tz, tag) => {
    const halfGap = spec.colGap / 2;
    for (const side of [-1, 1]) {
      const cx = side * halfGap;
      // 塔基承台
      addBox(group, spec.colW + 3.2, 2.4, spec.colD + 3.2, cx, 1.2, tz, mats.base, `NanpuTowerBase-${tag}`);
      // 塔柱主体
      addBox(group, spec.colW, spec.towerH - 2.4, spec.colD, cx, (spec.towerH + 2.4) / 2, tz, mats.tower, `NanpuTowerCol-${tag}`);
      // 桥面以下加厚收分段
      const lowerH = deckBottom - 8;
      addBox(group, spec.colW + 1.6, lowerH, spec.colD + 1.2, cx, 2.4 + lowerH / 2, tz, mats.towerShade, `NanpuTowerLower-${tag}`);
      // 塔顶帽檐
      addBox(group, spec.colW + 0.7, spec.capH, spec.colD + 0.7, cx, spec.towerH + spec.capH / 2, tz, mats.towerShade, `NanpuTowerCap-${tag}`);
    }
    const beamSpan = spec.colGap + spec.colW;
    // 上横梁与下横梁
    addBox(group, beamSpan, spec.crossBeamH, spec.crossBeamT, 0, spec.crossBeamY, tz, mats.tower, `NanpuTowerUpperBeam-${tag}`);
    addBox(group, beamSpan, spec.lowerBeamH, spec.crossBeamT, 0, spec.lowerBeamY, tz, mats.towerShade, `NanpuTowerLowerBeam-${tag}`);
  };

  buildTower(spec.nearTowerZ, 'west');
  buildTower(spec.farTowerZ, 'east');

  // 4. 经典红色「南浦大桥」题字牌（双塔上横梁双面，清晰利落）
  const signTex = createBridgeSignTexture();
  const signGeo = new THREE.PlaneGeometry(27.5, 6.8);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.45,
    metalness: 0.05,
    emissive: new THREE.Color(0xc82b24),
    emissiveMap: signTex,
    emissiveIntensity: 0.22,
  });

  for (const tz of [spec.nearTowerZ, spec.farTowerZ]) {
    const front = new THREE.Mesh(signGeo, signMat);
    front.name = `NanpuSign-${tz}-pos`;
    front.position.set(0, spec.crossBeamY, tz + spec.crossBeamT / 2 + 0.09);
    group.add(front);

    const back = new THREE.Mesh(signGeo, signMat);
    back.name = `NanpuSign-${tz}-neg`;
    back.position.set(0, spec.crossBeamY, tz - spec.crossBeamT / 2 - 0.09);
    back.rotation.y = Math.PI;
    group.add(back);
  }

  // 5. 边跨圆柱混凝土辅助墩 + 简洁盖梁（统一浅暖灰混凝土，疏密得当）
  const pierZs = [];
  for (let z = spec.nearTowerZ - spec.pierStep; z >= spec.deckStartZ + 18; z -= spec.pierStep) {
    pierZs.push(z);
  }
  for (let z = spec.farTowerZ + spec.pierStep; z <= spec.deckEndZ - 18; z += spec.pierStep) {
    pierZs.push(z);
  }

  const capH = 2.0;
  const pierBottomY = typeof foundationBottomY === 'number' && foundationBottomY < 0 ? foundationBottomY : 0;
  const colH = deckBottom - capH - pierBottomY;
  const cylGeo = new THREE.CylinderGeometry(spec.pierR, spec.pierR * 1.06, colH, 14);
  const capGeo = new THREE.BoxGeometry(spec.deckW - 3.0, capH, 4.4);

  for (const pz of pierZs) {
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(cylGeo, mats.pier);
      col.name = `NanpuSidePier-${pz}-${side}`;
      col.position.set(side * spec.pierX, pierBottomY + colH / 2, pz);
      group.add(col);
    }
    const cap = new THREE.Mesh(capGeo, mats.pier);
    cap.name = `NanpuSidePierCap-${pz}`;
    cap.position.set(0, deckBottom - capH / 2, pz);
    group.add(cap);
  }

  // 6. 两座主塔水下承台（延伸至河床 foundationBottomY，保证落入黄浦江不悬空）
  if (typeof foundationBottomY === 'number' && foundationBottomY < 0) {
    const h = 0.6 - foundationBottomY;
    const capW = spec.colGap + spec.colW + 9;
    const capD = spec.colD + 7;
    for (const tz of [spec.nearTowerZ, spec.farTowerZ]) {
      addBox(group, capW, h, capD, 0, foundationBottomY + h / 2, tz, mats.foundation, `NanpuTowerFoundation-${tz}`);
    }
  }

  // 7. 笔直对称扇形斜拉索（单次 InstancedMesh 合批，零下垂弧度）
  const totalCables = 2 * 2 * 2 * spec.cablesPerFan; // 2 塔 × 2 侧 × 2 排 × 22 根 = 176 根
  const unitCableGeo = new THREE.CylinderGeometry(spec.cableR, spec.cableR, 1, 6, 1);
  const cableInst = new THREE.InstancedMesh(unitCableGeo, mats.cable, totalCables);
  cableInst.name = 'NanpuStayCables';

  const upAxis = new THREE.Vector3(0, 1, 0);
  const pTop = new THREE.Vector3();
  const pDeck = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const mat4 = new THREE.Matrix4();

  let idx = 0;
  for (const tz of [spec.nearTowerZ, spec.farTowerZ]) {
    for (const zDir of [-1, 1]) {
      const isMainSpan = (tz === spec.nearTowerZ && zDir > 0) || (tz === spec.farTowerZ && zDir < 0);
      const nearOff = isMainSpan ? spec.cableNearZ : spec.cableNearZSide;
      const farOff = isMainSpan ? spec.cableFarZ : spec.cableFarZSide;

      for (const xSide of [-1, 1]) {
        for (let i = 0; i < spec.cablesPerFan; i += 1) {
          // t = 0 为最远最顶拉索（扇形最外沿），t = 1 为最近最底拉索（扇形最内沿），彻底避免拉索交叉
          const t = i / (spec.cablesPerFan - 1);
          const yTop = spec.cableTopY - t * spec.cableAnchorDrop;
          const zDeck = tz + zDir * (farOff - t * (farOff - nearOff));

          pTop.set(xSide * spec.cableTowerX, yTop, tz);
          pDeck.set(xSide * spec.cableDeckX, spec.deckTopY + 0.4, zDeck);

          dir.subVectors(pDeck, pTop);
          const len = dir.length();
          mid.addVectors(pTop, pDeck).multiplyScalar(0.5);
          quat.setFromUnitVectors(upAxis, dir.normalize());
          scale.set(1, len, 1);
          mat4.compose(mid, quat, scale);
          cableInst.setMatrixAt(idx, mat4);
          idx += 1;
        }
      }
    }
  }
  cableInst.instanceMatrix.needsUpdate = true;
  group.add(cableInst);

  group.userData = {
    units: 'meter',
    up: '+Y',
    forward: '+Z',
    origin: 'near tower base center at XZ (0, 0)',
    minY: 0,
    dim: { ...spec },
  };

  return group;
}
