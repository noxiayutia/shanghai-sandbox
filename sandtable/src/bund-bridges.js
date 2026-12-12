/**
 * 总沙盘四座跨河桥梁：外白渡桥（精模）+ 乍浦路桥/四川路桥（三孔梁桥）+ 南浦大桥（精模 + 两岸引桥）
 * ===========================================================================
 * 合并了 bund-bridges.js（外白渡桥正式模型）与 waibaidu-bridges.js（乍浦路桥/四川路桥），
 * 并用重构后的 models/nanpu-bridge.js 替换了原南浦大桥占位体量。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, bankAt } from './bund-field.js';
import { getPlainAsphaltTexture, getAsphaltRoadTexture } from './cityContext.js';
import { createWaibaiduBridge, WAIBAIDU_SPEC } from '../models/waibaidu-bridge.js';
import { createZhapuBridge } from '../models/zhapu-bridge.js';
import { createSichuanBridge } from '../models/sichuan-bridge.js';
import { createNanpuBridge, NANPU_BRIDGE_SPEC } from '../models/nanpu-bridge.js';

function boxGeo(w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function mergeMesh(geoms, material, name) {
  if (!geoms.length) return null;
  const merged = mergeGeometries(geoms, false);
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  return mesh;
}

function rampGeo(width, deckTop, roadY, length, zEnd, dir) {
  const rise = Math.max(0.15, deckTop - roadY);
  const angle = Math.asin(Math.min(0.6, rise / length)) * dir;
  const g = new THREE.BoxGeometry(width, 0.3, length);
  g.rotateX(angle);
  const y0 = (deckTop + roadY) / 2 - 0.15 * Math.cos(angle);
  g.translate(0, y0, zEnd + (dir * length) / 2);
  return g;
}

function stoneMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, flatShading: true });
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

/* -------------------------------------------------------------------------- */
/* 1. 外白渡桥（正式精模 models/waibaidu-bridge.js）                           */
/* -------------------------------------------------------------------------- */

function placeWaibaidu(spec) {
  const [bx, bz] = spec.at;
  const yaw = ((spec.yawDeg || 0) * Math.PI) / 180;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const abutZ = spec.abutmentZ ?? 50;
  const roadLift = 0.14;

  // 按桥体实际旋转角（rotation.y = yaw）将局部桥轴坐标投影到世界 (x, z)
  const worldAtLocalZ = (localZ) => [bx + localZ * sinY, bz + localZ * cosY];

  const [sx, sz] = worldAtLocalZ(abutZ);
  const [nx, nz] = worldAtLocalZ(-abutZ);
  const southGround = heightAt(sx, sz);
  const northGround = heightAt(nx, nz);
  const bedGround = heightAt(bx, bz);

  const southTop = southGround + roadLift;
  const northTop = northGround + roadLift;
  const clearance = spec.deckClearance ?? 0.36;
  const roadTopWorld = Math.max(southTop, northTop) + clearance;
  const approachRun = spec.approachRun ?? 8;

  const bridge = createWaibaiduBridge({
    groundAt: (localZ) => {
      const [wx, wz] = worldAtLocalZ(localZ);
      const g = heightAt(wx, wz);
      const lift = Math.abs(localZ) >= abutZ - 2 ? roadLift : 0;
      return g + lift - roadTopWorld;
    },
    approachRun,
    roadMap: getPlainAsphaltTexture(),
    roadRoughness: 0.9,
    roadMetalness: 0.03,
    spec: {
      roadWidth: spec.roadWidth ?? WAIBAIDU_SPEC.roadWidth,
    },
  });

  bridge.name = `Bridge:${spec.id}`;
  bridge.position.set(bx, roadTopWorld, bz);
  bridge.rotation.y = yaw;

  const m = bridge.userData.measure;
  const halfL = spec.length / 2;

  bridge.userData.placement = {
    at: [bx, round3(roadTopWorld), bz],
    yaw: round3(yaw),
    yawDeg: spec.yawDeg || 0,
    southAbutmentGround: round3(southGround),
    northAbutmentGround: round3(northGround),
    bedGround: round3(bedGround),
    roadTopWorld: round3(roadTopWorld),
    walkwayTopWorld: round3(roadTopWorld + m.walkwayTopLocal),
  };
  bridge.userData.joints = {
    southAbutment: round3(roadTopWorld - southTop),
    northAbutment: round3(roadTopWorld - northTop),
    walkwayAboveGroundSouth: round3(m.walkwayTopLocal + roadTopWorld - southTop),
    walkwayAboveGroundNorth: round3(m.walkwayTopLocal + roadTopWorld - northTop),
  };
  bridge.userData.halfLength = halfL;
  bridge.userData.approachRun = approachRun;
  bridge.userData.roadWidth = m.roadWidth;

  return { group: bridge };
}

/* -------------------------------------------------------------------------- */
/* 2. 乍浦路桥 / 四川路桥（三孔混凝土梁桥，自 waibaidu-bridges.js 合入）       */
/* -------------------------------------------------------------------------- */

function buildBeamBridge(spec) {
  const group = new THREE.Group();
  group.name = `Bridge:${spec.id}`;
  group.position.set(spec.at[0], 0, spec.at[1]);

  const concreteGeoms = [];
  const stoneGeoms = [];
  const railGeoms = [];

  const halfL = spec.length / 2;
  const halfW = spec.width / 2;
  const deckY = spec.deckY;
  const deckBottom = deckY - spec.deckThickness;

  concreteGeoms.push(boxGeo(spec.width, spec.deckThickness, spec.length, 0, deckY - spec.deckThickness / 2, 0));
  for (const side of [-1, 1]) {
    concreteGeoms.push(
      boxGeo(0.8, spec.deckThickness + 0.8, spec.length, side * (halfW - 0.4), deckY - spec.deckThickness / 2 - 0.25, 0),
    );
  }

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

  const southGround = heightAt(spec.at[0], spec.at[1] + halfL + 10);
  const northGround = heightAt(spec.at[0], spec.at[1] - halfL - 10);
  const approachGeoms = [
    rampGeo(spec.width, deckY, Math.max(0.3, southGround + 0.08), 14, halfL, 1),
    rampGeo(spec.width, deckY, Math.max(0.3, northGround + 0.08), 14, -halfL, -1),
  ];

  for (const side of [-1, 1]) {
    concreteGeoms.push(boxGeo(2.6, 0.18, spec.length - 1.0, side * (halfW - 1.7), deckY + 0.09, 0));
  }

  for (const side of [-1, 1]) {
    const x = side * (halfW - 0.35);
    for (let z = -halfL + 1.2; z <= halfL - 1.2; z += 2.6) {
      railGeoms.push(boxGeo(0.22, 0.95, 0.22, x, deckY + 0.62, z));
    }
    railGeoms.push(boxGeo(0.3, 0.14, spec.length - 1.2, x, deckY + 1.12, 0));
    railGeoms.push(boxGeo(0.24, 0.12, spec.length - 1.2, x, deckY + 0.28, 0));
  }

  for (const support of spec.supports) {
    const x = support.at[0] - spec.at[0];
    const z = support.at[1] - spec.at[1];
    const pad = support.pad;
    stoneGeoms.push(boxGeo(pad.size.w, pad.thickness, pad.size.d, x, pad.top - pad.thickness / 2, z));

    if (support.kind === 'abutment') {
      const h = Math.max(0.35, deckY + 0.1 - pad.top);
      concreteGeoms.push(boxGeo(support.footprint.w, h, support.footprint.d, x, pad.top + h / 2, z));
      continue;
    }

    const footingH = 0.8;
    const capH = 1.0;
    const capY = deckBottom - capH / 2;
    const colBottom = pad.top + footingH;
    const colH = Math.max(0.8, deckBottom - capH - colBottom);
    const colMid = colBottom + colH / 2;

    concreteGeoms.push(boxGeo(support.footprint.w, footingH, support.footprint.d, x, pad.top + footingH / 2, z));
    concreteGeoms.push(boxGeo(support.footprint.w, capH, support.footprint.d * 0.72, x, capY, z));
    for (const side of [-1, 1]) {
      const colX = x + side * (support.footprint.w / 2 - 4.2);
      concreteGeoms.push(boxGeo(2.4, colH, support.footprint.d * 0.55, colX, colMid, z));
    }
  }

  const meshes = [
    mergeMesh(concreteGeoms, new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.9, metalness: 0.02, flatShading: true }), 'BeamConcrete'),
    mergeMesh(stoneGeoms, stoneMaterial(spec.stoneColor), 'BeamStone'),
    mergeMesh(roadGeoms, new THREE.MeshStandardMaterial({ color: spec.roadColor, roughness: 0.92, metalness: 0.02 }), 'BeamRoad'),
    mergeMesh(railGeoms, new THREE.MeshStandardMaterial({ color: spec.railColor, roughness: 0.8, metalness: 0.02 }), 'BeamRail'),
    mergeMesh(approachGeoms, new THREE.MeshStandardMaterial({ color: 0x8d887c, roughness: 0.9, metalness: 0.02 }), 'BeamApproach'),
    mergeMesh(yellowGeoms, new THREE.MeshStandardMaterial({ color: 0xd8b24a, roughness: 0.7, metalness: 0 }), 'BeamCenterLine'),
    mergeMesh(whiteGeoms, new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.7, metalness: 0 }), 'BeamLaneLines'),
  ];
  for (const mesh of meshes) if (mesh) group.add(mesh);

  return { group };
}

/* -------------------------------------------------------------------------- */
/* 3. 南浦大桥（正式精模 models/nanpu-bridge.js + 浦西螺旋引桥 + 浦东下坡引桥） */
/* -------------------------------------------------------------------------- */

/**
 * 沿 CatmullRomCurve3 放样连续平顺高架桥面（顶面深灰沥青带连续 UV + 混凝土箱梁 + 两侧防撞护栏 + 接地实心台座）
 * 横向保持严格水平，杜绝 Frenet 标架扭转。
 */
function buildSweptViaduct({
  curve,
  segments,
  widthFn,
  deckT = 2.4,
  railH = 1.25,
  railCapH = 0.2,
  railEndT = 1.0,
  roadCycle = 36,
}) {
  const frames = [];
  let accumS = 0;
  let prevPt = null;

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    let tx = tan.x;
    let tz = tan.z;
    const hLen = Math.hypot(tx, tz) || 1;
    tx /= hLen;
    tz /= hLen;
    // 水平右法线 (-tz, 0, tx)，使桥面横向始终水平
    const rx = -tz;
    const rz = tx;

    if (prevPt) {
      accumS += p.distanceTo(prevPt);
    }
    prevPt = p;

    const w = typeof widthFn === 'function' ? widthFn(t) : widthFn;
    const gY = heightAt(p.x, p.z);
    // 临近落地时箱梁底厚度平滑收薄，与地面道路自然衔接
    const clear = p.y - gY;
    const localDeckT = Math.min(deckT, Math.max(0.24, clear + 0.2));

    frames.push({
      t,
      s: accumS,
      p,
      rx,
      rz,
      halfW: w / 2,
      deckT: localDeckT,
      groundY: gY,
    });
  }

  const roadPos = [];
  const roadUv = [];
  const boxPos = [];
  const railPos = [];
  const railCapPos = [];
  const abutmentPos = [];

  const pushTri = (arr, ax, ay, az, bx, by, bz, cx, cy, cz) => {
    arr.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };
  const pushQuad = (arr, a, b, c, d) => {
    pushTri(arr, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    pushTri(arr, a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  };

  for (let i = 0; i < segments; i += 1) {
    const f0 = frames[i];
    const f1 = frames[i + 1];

    const pt = (f, offX, offY) => [f.p.x + f.rx * offX, f.p.y + offY, f.p.z + f.rz * offX];

    // 1. 顶面沥青路面（法线朝 +Y，UV：u 跨宽 0..1，v 沿弧长每 roadCycle 米平铺）
    const l0 = pt(f0, -f0.halfW, 0);
    const r0 = pt(f0, f0.halfW, 0);
    const r1 = pt(f1, f1.halfW, 0);
    const l1 = pt(f1, -f1.halfW, 0);
    // (l0, r0, r1) 与 (l0, r1, l1) 检查法线：cross(r0-l0, r1-l0) = cross(right, fwd) = (0, +1, 0)
    pushQuad(roadPos, l0, r0, r1, l1);
    const v0 = f0.s / roadCycle;
    const v1 = f1.s / roadCycle;
    roadUv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);

    // 2. 箱梁侧面与底面（底面略内收 0.8 m，更具现浇箱梁立体感）
    const bHalf0 = Math.max(2, f0.halfW - 0.8);
    const bHalf1 = Math.max(2, f1.halfW - 0.8);
    const bl0 = pt(f0, -bHalf0, -f0.deckT);
    const br0 = pt(f0, bHalf0, -f0.deckT);
    const br1 = pt(f1, bHalf1, -f1.deckT);
    const bl1 = pt(f1, -bHalf1, -f1.deckT);

    // 左侧腹板（朝外）
    pushQuad(boxPos, l0, l1, bl1, bl0);
    // 右侧腹板（朝外）
    pushQuad(boxPos, r0, br0, br1, r1);
    // 底面（朝 -Y）
    pushQuad(boxPos, bl0, bl1, br1, br0);

    // 3. 两侧连续浅灰混凝土防撞护栏与压顶条（仅在高架/坡道段生成，落地转为地面路后收口）
    if (f0.t <= railEndT) {
      const railFade = f0.t > railEndT - 0.04 ? Math.max(0, (railEndT - f0.t) / 0.04) : 1;
      const rh0 = railH * railFade;
      const rch0 = railCapH * railFade;
      const railFade1 = f1.t > railEndT - 0.04 ? Math.max(0, (railEndT - f1.t) / 0.04) : 1;
      const rh1 = railH * railFade1;
      const rch1 = railCapH * railFade1;

      for (const side of [-1, 1]) {
        const innerOff0 = side * (f0.halfW + 0.02);
        const outerOff0 = side * (f0.halfW + 0.48);
        const innerOff1 = side * (f1.halfW + 0.02);
        const outerOff1 = side * (f1.halfW + 0.48);

        const aIn0 = Math.min(innerOff0, outerOff0);
        const aOut0 = Math.max(innerOff0, outerOff0);
        const aIn1 = Math.min(innerOff1, outerOff1);
        const aOut1 = Math.max(innerOff1, outerOff1);

        // 护栏主体 4 面（顶/左/右）
        const rbL0 = pt(f0, aIn0, 0);
        const rbR0 = pt(f0, aOut0, 0);
        const rtL0 = pt(f0, aIn0, rh0);
        const rtR0 = pt(f0, aOut0, rh0);
        const rbL1 = pt(f1, aIn1, 0);
        const rbR1 = pt(f1, aOut1, 0);
        const rtL1 = pt(f1, aIn1, rh1);
        const rtR1 = pt(f1, aOut1, rh1);

        pushQuad(railPos, rtL0, rtR0, rtR1, rtL1);
        pushQuad(railPos, rbL0, rtL0, rtL1, rbL1);
        pushQuad(railPos, rbR0, rbR1, rtR1, rtR0);

        // 压顶条（略宽）
        const cIn0 = aIn0 - 0.08;
        const cOut0 = aOut0 + 0.08;
        const cIn1 = aIn1 - 0.08;
        const cOut1 = aOut1 + 0.08;
        const cbL0 = pt(f0, cIn0, rh0);
        const cbR0 = pt(f0, cOut0, rh0);
        const ctL0 = pt(f0, cIn0, rh0 + rch0);
        const ctR0 = pt(f0, cOut0, rh0 + rch0);
        const cbL1 = pt(f1, cIn1, rh1);
        const cbR1 = pt(f1, cOut1, rh1);
        const ctL1 = pt(f1, cIn1, rh1 + rch1);
        const ctR1 = pt(f1, cOut1, rh1 + rch1);

        pushQuad(railCapPos, ctL0, ctR0, ctR1, ctL1);
        pushQuad(railCapPos, cbL0, ctL0, ctL1, cbL1);
        pushQuad(railCapPos, cbR0, cbR1, ctR1, ctR0);
      }
    }

    // 4. 落地低净空段（梁底距地 < 3.6 m 且高于地面 0.35 m）：实心混凝土路基台座埋入地面，杜绝悬空
    const clear0 = f0.p.y - f0.deckT - f0.groundY;
    const clear1 = f1.p.y - f1.deckT - f1.groundY;
    if ((clear0 < 3.6 && f0.p.y - f0.groundY > 0.35) || (clear1 < 3.6 && f1.p.y - f1.groundY > 0.35)) {
      const gBot0 = f0.groundY - 1.6;
      const gBot1 = f1.groundY - 1.6;
      const abL0 = [f0.p.x - f0.rx * bHalf0, gBot0, f0.p.z - f0.rz * bHalf0];
      const abR0 = [f0.p.x + f0.rx * bHalf0, gBot0, f0.p.z + f0.rz * bHalf0];
      const abL1 = [f1.p.x - f1.rx * bHalf1, gBot1, f1.p.z - f1.rz * bHalf1];
      const abR1 = [f1.p.x + f1.rx * bHalf1, gBot1, f1.p.z + f1.rz * bHalf1];
      pushQuad(abutmentPos, bl0, bl1, abL1, abL0);
      pushQuad(abutmentPos, br0, abR0, abR1, br1);
    }
  }

  const makeGeo = (pos, uv = null) => {
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };

  return {
    frames,
    roadGeo: makeGeo(roadPos, roadUv),
    boxGeo: makeGeo(boxPos),
    railGeo: makeGeo(railPos),
    railCapGeo: makeGeo(railCapPos),
    abutmentGeo: makeGeo(abutmentPos),
  };
}

/** 沿放样曲线等弧长生成整齐圆柱混凝土桥墩 + 顶部横向盖梁 */
function buildViaductPiers(frames, { step = 36, mode = 'single', pierR = 2.0, skipStartS = 18 } = {}) {
  const pierGeoms = [];
  const totalS = frames[frames.length - 1].s;
  let nextS = skipStartS;

  for (let i = 1; i < frames.length - 1; i += 1) {
    const f = frames[i];
    if (f.s < nextS || f.s > totalS - 18) continue;
    const beamBotY = f.p.y - f.deckT;
    const clearance = beamBotY - f.groundY;
    if (clearance < 3.4) {
      nextS = f.s + step;
      continue;
    }

    const bottomY = f.groundY - 2.0;
    const capH = 1.9;
    const colH = beamBotY - capH - bottomY;
    if (colH <= 0.6) {
      nextS = f.s + step;
      continue;
    }

    const yaw = Math.atan2(f.rx, f.rz);
    if (mode === 'single') {
      // 螺旋盘桥采用居中单排大型圆柱墩 + 简洁 T 形盖梁，完全避开下层匝道绝不穿模
      const col = new THREE.CylinderGeometry(pierR, pierR * 1.08, colH, 14);
      col.translate(f.p.x, bottomY + colH / 2, f.p.z);
      pierGeoms.push(col.toNonIndexed());

      const capW = Math.max(10, f.halfW * 2 - 3.2);
      const cap = new THREE.BoxGeometry(4.2, capH, capW);
      cap.rotateY(yaw);
      cap.translate(f.p.x, beamBotY - capH / 2, f.p.z);
      pierGeoms.push(cap.toNonIndexed());
    } else {
      // 浦东宽幅下坡引桥采用对称双圆柱墩 + 简洁盖梁（与主桥边跨桥墩完全同造型）
      const spanOffset = Math.max(6.5, f.halfW * 0.64);
      for (const side of [-1, 1]) {
        const px = f.p.x + f.rx * side * spanOffset;
        const pz = f.p.z + f.rz * side * spanOffset;
        const gLocal = heightAt(px, pz);
        const bot = gLocal - 2.0;
        const h = beamBotY - capH - bot;
        if (h <= 0.6) continue;
        const col = new THREE.CylinderGeometry(pierR, pierR * 1.06, h, 14);
        col.translate(px, bot + h / 2, pz);
        pierGeoms.push(col.toNonIndexed());
      }
      const capW = Math.max(12, f.halfW * 2 - 3.0);
      const cap = new THREE.BoxGeometry(4.4, capH, capW);
      cap.rotateY(yaw);
      cap.translate(f.p.x, beamBotY - capH / 2, f.p.z);
      pierGeoms.push(cap.toNonIndexed());
    }

    nextS = f.s + step;
  }

  // 清除 uv 属性确保 mergeGeometries 一致
  for (const g of pierGeoms) {
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
  }
  return pierGeoms;
}

function buildNanpu(spec) {
  const group = new THREE.Group();
  group.name = `Bridge:${spec.id}`;

  const bz = spec.at[1];
  const bank = bankAt(bz);
  const riverMidX = (bank.west + bank.east) / 2;
  const localMidZ = (NANPU_BRIDGE_SPEC.deckStartZ + NANPU_BRIDGE_SPEC.deckEndZ) / 2; // 210 m

  // 与城市道路完全统一的深灰沥青 + 白色车道虚实线贴图
  const sharedRoadTex = getAsphaltRoadTexture(6);

  // 1. 精模主桥（局部 +Z → 世界 +X，两座主塔位置完全不变）
  const model = createNanpuBridge({ foundationBottomY: -13.5, roadMap: sharedRoadTex });
  model.name = 'Model:nanpu-bridge';
  model.rotation.y = Math.PI / 2;
  model.position.set(riverMidX - localMidZ, 0, bz);
  group.add(model);

  const deckW = NANPU_BRIDGE_SPEC.deckW;
  const deckT = NANPU_BRIDGE_SPEC.deckT;
  const deckTopY = NANPU_BRIDGE_SPEC.deckTopY;
  const westCutX = riverMidX - localMidZ + NANPU_BRIDGE_SPEC.deckStartZ; // ≈ -62.63
  const eastCutX = riverMidX - localMidZ + NANPU_BRIDGE_SPEC.deckEndZ;   // ≈ 749.37

  // 共享引桥 PBR 材质（与主桥 100% 统一，杜绝色差与材质断层）
  const approachRoadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: sharedRoadTex,
    roughness: 0.88,
    metalness: 0.04,
  });
  const approachBoxMat = new THREE.MeshStandardMaterial({
    color: 0x96938b,
    roughness: 0.85,
    metalness: 0.04,
  });
  const approachRailMat = new THREE.MeshStandardMaterial({
    color: 0xc8c5bc,
    roughness: 0.84,
    metalness: 0.04,
  });
  const approachRailCapMat = new THREE.MeshStandardMaterial({
    color: 0xdcd9d0,
    roughness: 0.78,
    metalness: 0.05,
  });
  const approachPierMat = new THREE.MeshStandardMaterial({
    color: 0xc2beb5,
    roughness: 0.88,
    metalness: 0.02,
  });

  // 2. 浦西端（西侧）：经典 1.5 圈螺旋盘旋下坡引桥，平稳落地接入浦西地面主干道（外马路）
  const spiralCx = westCutX - 20;      // ≈ -82.6
  const spiralRStart = 84;
  const spiralREnd = 104;              // 缓慢外扩 20 m，上下圈水平与竖直完全错开
  const spiralCz = bz + spiralRStart;  // ≈ 3597（保证起点切线严格沿 -X 与主桥平切口无缝对齐）
  const spiralTurns = 1.5;             // 1.5 圈 = 540°，末端正朝 +X 指向外马路
  const spiralTotalAngle = spiralTurns * Math.PI * 2;
  const spiralExitZ = spiralCz + spiralREnd; // ≈ 3701
  const puxiRoadX = bankAt(spiralExitZ).west - 66; // 外马路中心线 x ≈ 6.5

  const westPts = [];
  // 2a. 切口过渡段（严格水平沿 -X 接出，保证切线 100% 连续）
  westPts.push(new THREE.Vector3(westCutX + 0.4, deckTopY, bz));
  westPts.push(new THREE.Vector3(westCutX - 10, deckTopY - 0.35, bz));
  westPts.push(new THREE.Vector3(spiralCx, deckTopY - 0.8, bz));

  // 2b. 1.5 圈螺旋缓坡下降段（y: 45.2 -> 7.2）
  const spiralSteps = 48;
  for (let i = 1; i <= spiralSteps; i += 1) {
    const u = i / spiralSteps;
    const angle = -Math.PI / 2 - u * spiralTotalAngle;
    const r = spiralRStart + (spiralREnd - spiralRStart) * u;
    const x = spiralCx + r * Math.cos(angle);
    const z = spiralCz + r * Math.sin(angle);
    const y = THREE.MathUtils.lerp(deckTopY - 0.8, 7.2, u);
    westPts.push(new THREE.Vector3(x, y, z));
  }

  // 2c. 螺旋末端向东缓坡落地段，平滑接入外马路地面标高
  const landSteps = 8;
  const landStartX = spiralCx;
  const landEndX = puxiRoadX - 2;
  const landEndY = heightAt(landEndX, spiralExitZ) + 0.14;
  for (let i = 1; i <= landSteps; i += 1) {
    const u = i / landSteps;
    const smooth = u * u * (3 - 2 * u);
    const x = THREE.MathUtils.lerp(landStartX, landEndX, u);
    const y = THREE.MathUtils.lerp(7.2, landEndY, smooth);
    westPts.push(new THREE.Vector3(x, y, spiralExitZ));
  }

  const westCurve = new THREE.CatmullRomCurve3(westPts, false, 'centripetal', 0.25);
  const westViaduct = buildSweptViaduct({
    curve: westCurve,
    segments: 160,
    // 切口处宽 30 m，在引出过渡段平滑收窄为 20 m 盘桥匝道
    widthFn: (t) => {
      const k = THREE.MathUtils.clamp(t / 0.1, 0, 1);
      const s = k * k * (3 - 2 * k);
      return THREE.MathUtils.lerp(deckW, 20, s);
    },
    deckT,
    railH: NANPU_BRIDGE_SPEC.railH,
    railCapH: NANPU_BRIDGE_SPEC.railCapH,
    railEndT: 0.96,
    roadCycle: 36,
  });
  const westPierGeoms = buildViaductPiers(westViaduct.frames, {
    step: 34,
    mode: 'single',
    pierR: 2.35,
    skipStartS: 28,
  });

  // 3. 浦东端（东侧）：平缓连续下坡引桥，平滑落地并直接汇入东侧地面主干道
  const eastDownLen = 500;
  const eastGroundRun = 280; // 落地后顺延为地面主干道直抵东缘，彻底消除悬空断头
  const eastLandX = eastCutX + eastDownLen; // ≈ 1249.4
  const eastEndX = Math.min(1560, eastLandX + eastGroundRun); // ≈ 1529.4
  const eastLandY = heightAt(eastLandX, bz) + 0.14;

  const eastPts = [];
  const eastDownSteps = 22;
  for (let i = 0; i <= eastDownSteps; i += 1) {
    const u = i / eastDownSteps;
    // 余弦 S 缓和纵坡：起坡与落地切线水平，中间匀坡下降
    const smooth = 0.5 - 0.5 * Math.cos(Math.PI * u);
    const x = i === 0 ? eastCutX - 0.4 : eastCutX + eastDownLen * u;
    const y = THREE.MathUtils.lerp(deckTopY, eastLandY, smooth);
    eastPts.push(new THREE.Vector3(x, y, bz));
  }
  const eastGroundSteps = 8;
  for (let i = 1; i <= eastGroundSteps; i += 1) {
    const u = i / eastGroundSteps;
    const x = THREE.MathUtils.lerp(eastLandX, eastEndX, u);
    const y = heightAt(x, bz) + 0.14;
    eastPts.push(new THREE.Vector3(x, y, bz));
  }

  const eastCurve = new THREE.CatmullRomCurve3(eastPts, false, 'centripetal', 0.25);
  const railEndRatio = eastDownLen / (eastDownLen + (eastEndX - eastLandX));
  const eastViaduct = buildSweptViaduct({
    curve: eastCurve,
    segments: 96,
    widthFn: (t) => {
      const k = THREE.MathUtils.clamp(t / 0.25, 0, 1);
      return THREE.MathUtils.lerp(deckW, 28, k);
    },
    deckT,
    railH: NANPU_BRIDGE_SPEC.railH,
    railCapH: NANPU_BRIDGE_SPEC.railCapH,
    railEndT: railEndRatio,
    roadCycle: 36,
  });
  const eastPierGeoms = buildViaductPiers(eastViaduct.frames, {
    step: 44,
    mode: 'double',
    pierR: NANPU_BRIDGE_SPEC.pierR,
    skipStartS: 38,
  });

  // 合批输出两端引桥几何
  const roadGeoms = [westViaduct.roadGeo, eastViaduct.roadGeo].filter(Boolean);
  const boxGeoms = [westViaduct.boxGeo, eastViaduct.boxGeo].filter(Boolean);
  const railGeoms = [westViaduct.railGeo, eastViaduct.railGeo].filter(Boolean);
  const railCapGeoms = [westViaduct.railCapGeo, eastViaduct.railCapGeo].filter(Boolean);
  const pierGeoms = [
    ...westPierGeoms,
    ...eastPierGeoms,
    westViaduct.abutmentGeo,
    eastViaduct.abutmentGeo,
  ].filter(Boolean);

  const meshes = [
    mergeMesh(roadGeoms, approachRoadMat, 'NanpuApproachRoad'),
    mergeMesh(boxGeoms, approachBoxMat, 'NanpuApproachDeckBox'),
    mergeMesh(railGeoms, approachRailMat, 'NanpuApproachRail'),
    mergeMesh(railCapGeoms, approachRailCapMat, 'NanpuApproachRailCap'),
    mergeMesh(pierGeoms, approachPierMat, 'NanpuApproachPiers'),
  ];
  for (const mesh of meshes) if (mesh) group.add(mesh);

  group.userData.placement = {
    riverMidX: round3(riverMidX),
    westTowerX: round3(riverMidX - localMidZ + NANPU_BRIDGE_SPEC.nearTowerZ),
    eastTowerX: round3(riverMidX - localMidZ + NANPU_BRIDGE_SPEC.farTowerZ),
    westCutX: round3(westCutX),
    eastCutX: round3(eastCutX),
    westSpiralCenter: [round3(spiralCx), round3(spiralCz)],
    eastLandX: round3(eastLandX),
    deckTopY,
  };

  return { group };
}

/* -------------------------------------------------------------------------- */
/* 出口                                                                        */
/* -------------------------------------------------------------------------- */

function placeCreekArchBridge(spec, factory) {
  const [bx, bz] = spec.at;
  const group = factory({
    deckY: spec.deckY,
    supports: spec.supports,
    at: spec.at,
    groundAt: (localZ) => heightAt(bx, bz + localZ),
  });
  group.name = `Bridge:${spec.id}`;
  group.position.set(bx, 0, bz);
  group.userData.placement = {
    at: [bx, 0, bz],
    deckTopWorld: spec.deckY,
    length: spec.length,
    width: spec.width,
  };
  return { group };
}

export function buildBridges(plan) {
  const root = new THREE.Group();
  root.name = 'Bridges';
  const stats = { count: 0, meshes: 0, triangles: 0, realCount: 0, placements: [] };

  for (const spec of plan.bridges) {
    let built;
    if (spec.kind === 'truss') built = placeWaibaidu(spec);
    else if (spec.kind === 'zhapu') built = placeCreekArchBridge(spec, createZhapuBridge);
    else if (spec.kind === 'sichuan') built = placeCreekArchBridge(spec, createSichuanBridge);
    else if (spec.kind === 'beam') built = buildBeamBridge(spec);
    else built = buildNanpu(spec);

    built.group.userData.id = spec.id;
    built.group.userData.name = spec.name;
    built.group.userData.kind = spec.kind;
    root.add(built.group);
    stats.count += 1;
    if (spec.real) {
      stats.realCount += 1;
      stats.placements.push({
        id: spec.id,
        ...built.group.userData.placement,
        joints: built.group.userData.joints || null,
      });
    }
  }

  root.traverse((child) => {
    if (child.isMesh) {
      stats.meshes += 1;
      const geo = child.geometry;
      const count = geo.index ? geo.index.count : geo.getAttribute('position').count;
      stats.triangles += count / 3;
    }
  });
  stats.triangles = Math.round(stats.triangles);

  return { group: root, stats };
}
