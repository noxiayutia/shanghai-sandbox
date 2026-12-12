/**
 * 动态水陆交通与城市生机模块（全 InstancedMesh 合批渲染）
 * ===========================================================================
 * 1. 黄浦江 10 艘游船 / 驳船沿江航线匀速往返，自动贴合江道曲率并附带淡白 V 形尾流（3 Draw Calls）。
 * 2. 主干道（陆家嘴环路、中山东一路、世纪大道、滨江大道、南京东路、世博大道等）移动车流，
 *    白昼呈现城市车辆行驶动态，夜景自动切换为暖白前灯 + 红色尾灯流光（3 Draw Calls）。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HUANGPU_RIVER, ROADS, BRIDGES, SANDTABLE_BOUNDS } from '../config/bund-layout.js';
import {
  heightAt,
  bankAt,
  bankPolyline,
  WAIBAIDU_CORRIDOR,
  sampleWaibaiduCorridor,
  lerp,
  clamp01,
} from './bund-field.js';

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
/* 1. 游船尾流程序化贴图（淡白 V 形泡沫渐变）                                    */
/* -------------------------------------------------------------------------- */

function createWakeTexture() {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // V 形柔和尾流：顶部为船尾（窄且亮），底部逐渐散开淡出
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(235, 245, 250, 0.72)');
  grad.addColorStop(0.25, 'rgba(225, 240, 248, 0.42)');
  grad.addColorStop(0.7, 'rgba(215, 234, 244, 0.14)');
  grad.addColorStop(1.0, 'rgba(215, 234, 244, 0.0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.42, 0);
  ctx.lineTo(w * 0.58, 0);
  ctx.lineTo(w * 0.96, h);
  ctx.lineTo(w * 0.04, h);
  ctx.closePath();
  ctx.fill();

  // 两条较清晰的 V 形侧波脊线
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(w * 0.45, 4);
  ctx.lineTo(w * 0.12, h * 0.92);
  ctx.moveTo(w * 0.55, 4);
  ctx.lineTo(w * 0.88, h * 0.92);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* -------------------------------------------------------------------------- */
/* 2. 黄浦江 10 艘游船 / 驳船 + 尾流（3 个 InstancedMesh）                      */
/* -------------------------------------------------------------------------- */

function buildRiverBoats() {
  const group = new THREE.Group();
  group.name = 'HuangpuBoats';

  const rng = mulberry32(202655);
  const zMin = SANDTABLE_BOUNDS.zMin + 140;
  const zMax = SANDTABLE_BOUNDS.zMax - 140;
  const zSpan = zMax - zMin;

  // 10 艘游船 / 驳船分布在不同航道与南北位置，错开往返
  const boatCount = 10;
  const boats = [];
  const hullColors = [0xdde2e6, 0x42515e, 0xe8e4dc, 0x3b4d5a, 0xcfd6dc];

  for (let i = 0; i < boatCount; i += 1) {
    const dir = i % 2 === 0 ? 1 : -1; // +1 向南航行、-1 向北航行
    const isCruise = i % 3 !== 0;     // 7 艘观光游船 + 3 艘货驳船
    // 双向分航道（向南偏西、向北偏东），避免相撞
    const laneFrac = dir > 0 ? 0.32 + (rng() - 0.5) * 0.1 : 0.68 + (rng() - 0.5) * 0.1;
    boats.push({
      dir,
      isCruise,
      laneFrac,
      z: zMin + ((i + 0.5) / boatCount) * zSpan,
      speed: isCruise ? 16 + rng() * 6 : 11 + rng() * 4, // 适度夸张米/秒便于沙盘观赏动态
      length: isCruise ? 30 + rng() * 10 : 38 + rng() * 12,
      width: isCruise ? 7.8 + rng() * 1.8 : 9.2 + rng() * 2.0,
      height: isCruise ? 6.2 + rng() * 1.8 : 4.4 + rng() * 1.2,
      hullColor: hullColors[i % hullColors.length],
      phase: rng() * Math.PI * 2,
    });
  }

  // 标准化单位船体几何（长 1 沿 +Z，宽 1 沿 X，高 1 沿 +Y，底部位于 y = 0）
  const mainHull = new THREE.BoxGeometry(1.0, 0.45, 0.82);
  mainHull.translate(0, 0.225, -0.05);
  const bow = new THREE.ConeGeometry(0.5, 0.28, 4);
  bow.rotateY(Math.PI / 4);
  bow.rotateX(Math.PI / 2);
  bow.scale(1.414, 0.45, 1.0);
  bow.translate(0, 0.225, 0.5);

  const hullGeo = mergeGeometries([mainHull.toNonIndexed(), bow.toNonIndexed()], false);
  mainHull.dispose();
  bow.dispose();

  // 上层观光舱几何（用于夜景游船暖光倒影）
  const cabinLower = new THREE.BoxGeometry(0.76, 0.34, 0.58);
  cabinLower.translate(0, 0.6, -0.04);
  const cabinUpper = new THREE.BoxGeometry(0.56, 0.22, 0.36);
  cabinUpper.translate(0, 0.86, 0.02);
  const cabinGeo = mergeGeometries([cabinLower.toNonIndexed(), cabinUpper.toNonIndexed()], false);
  cabinLower.dispose();
  cabinUpper.dispose();

  // 船尾尾流平面（位于局部 -Z 后方，贴水面略抬 0.08 m）
  const wakeGeo = new THREE.PlaneGeometry(1.0, 1.0);
  wakeGeo.rotateX(-Math.PI / 2);
  // rotateX(-PI/2) 后局部 (x, y, 0) -> (x, 0, -y)，将尾流锚定在船尾向 -Z 延伸
  wakeGeo.translate(0, 0, -0.5);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.18,
  });

  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0xf4f2ec,
    emissive: 0xffd27a,
    emissiveIntensity: 0.0,
    roughness: 0.35,
    metalness: 0.25,
  });

  const wakeTex = createWakeTexture();
  const wakeMat = new THREE.MeshBasicMaterial({
    map: wakeTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const hullMesh = new THREE.InstancedMesh(hullGeo, hullMat, boatCount);
  const cabinMesh = new THREE.InstancedMesh(cabinGeo, cabinMat, boatCount);
  const wakeMesh = new THREE.InstancedMesh(wakeGeo, wakeMat, boatCount);

  hullMesh.name = 'RiverBoatHulls';
  cabinMesh.name = 'RiverBoatCabins';
  wakeMesh.name = 'RiverBoatWakes';

  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  cabinMesh.castShadow = true;
  cabinMesh.receiveShadow = true;
  wakeMesh.castShadow = false;
  wakeMesh.receiveShadow = false;

  const col = new THREE.Color();
  boats.forEach((b, i) => {
    col.setHex(b.hullColor);
    hullMesh.setColorAt(i, col);
    col.setHex(b.isCruise ? 0xf8f4ec : 0xbcc4ca);
    cabinMesh.setColorAt(i, col);
  });
  if (hullMesh.instanceColor) hullMesh.instanceColor.needsUpdate = true;
  if (cabinMesh.instanceColor) cabinMesh.instanceColor.needsUpdate = true;

  group.add(hullMesh, cabinMesh, wakeMesh);

  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const waterY = HUANGPU_RIVER.waterLevel;
  let elapsed = 0;

  function sampleChannelX(z, frac) {
    const b = bankAt(z);
    return b.west + b.width * frac;
  }

  function update(delta) {
    elapsed += delta;
    for (let i = 0; i < boatCount; i += 1) {
      const b = boats[i];
      b.z += b.dir * b.speed * delta;
      // 到达南北两端平滑掉头折返并切换航道
      if (b.z > zMax) {
        b.z = zMax;
        b.dir = -1;
        b.laneFrac = 0.68;
      } else if (b.z < zMin) {
        b.z = zMin;
        b.dir = 1;
        b.laneFrac = 0.32;
      }

      const x0 = sampleChannelX(b.z, b.laneFrac);
      const zAhead = THREE.MathUtils.clamp(b.z + b.dir * 20, zMin, zMax);
      const x1 = sampleChannelX(zAhead, b.laneFrac);
      const yaw = Math.atan2(x1 - x0, zAhead - b.z);

      const bob = Math.sin(elapsed * 1.8 + b.phase) * 0.08;
      pos.set(x0, waterY - 0.3 + bob, b.z);
      quat.setFromAxisAngle(up, yaw);
      scale.set(b.width, b.height, b.length);
      matrix.compose(pos, quat, scale);
      hullMesh.setMatrixAt(i, matrix);
      cabinMesh.setMatrixAt(i, matrix);

      // 尾流紧贴船尾后方水面
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      const wakePulse = 0.92 + 0.12 * Math.sin(elapsed * 2.5 + b.phase);
      const wakeLen = b.length * 1.85 * wakePulse;
      const wakeW = b.width * 1.75;
      pos.set(x0 - fwdX * (b.length * 0.45), waterY + 0.09, b.z - fwdZ * (b.length * 0.45));
      scale.set(wakeW, 1, wakeLen);
      matrix.compose(pos, quat, scale);
      wakeMesh.setMatrixAt(i, matrix);
    }

    hullMesh.instanceMatrix.needsUpdate = true;
    cabinMesh.instanceMatrix.needsUpdate = true;
    wakeMesh.instanceMatrix.needsUpdate = true;
  }

  function setNightFactor(factor) {
    cabinMat.emissiveIntensity = THREE.MathUtils.lerp(0.0, 1.85, factor);
    wakeMat.opacity = THREE.MathUtils.lerp(0.55, 0.25, factor);
  }

  // 初始化首帧位置
  update(0);

  return {
    group,
    count: boatCount,
    drawCalls: 3,
    update,
    setNightFactor,
    dispose() {
      hullGeo.dispose();
      cabinGeo.dispose();
      wakeGeo.dispose();
      hullMat.dispose();
      cabinMat.dispose();
      wakeMat.dispose();
      wakeTex.dispose();
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 3. 主干道移动车流（车身 + 暖白前灯 + 红尾灯，3 个 InstancedMesh）             */
/* -------------------------------------------------------------------------- */

function buildZhongshanWaibaiduTrack() {
  const C = WAIBAIDU_CORRIDOR;
  const br = BRIDGES.find((b) => b.id === 'waibaidu');
  const southRoad = ROADS.list.find((r) => r.id === 'zhongshan-east-south');
  const northRoad = ROADS.list.find((r) => r.id === 'zhongshan-east-north');
  const zMin = northRoad ? northRoad.zFrom : -1095;
  const zMax = southRoad ? southRoad.zTo : 1050;

  const abutZ = br?.abutmentZ ?? 50;
  const roadLift = 0.14;
  const clearance = br?.deckClearance ?? 0.36;
  const sx = C.bridgeAt[0] + abutZ * C.sinY;
  const sz = C.bridgeAt[1] + abutZ * C.cosY;
  const nx = C.bridgeAt[0] - abutZ * C.sinY;
  const nz = C.bridgeAt[1] - abutZ * C.cosY;
  const bridgeRoadTopY = Math.max(heightAt(sx, sz), heightAt(nx, nz)) + roadLift + clearance;

  const pts = [];
  const halfWs = [];
  const ys = [];

  // 分区加密采样（过渡段加密至 3 m），确保下桥直行段与北端展宽段车辆航向丝滑稳定
  const zs = [];
  for (let z = zMin; z < C.northWideZ; z += 22) zs.push(z);
  for (let z = C.northWideZ; z <= C.southWideZ; z += 3) zs.push(z);
  for (let z = C.southWideZ + 22; z < zMax; z += 22) zs.push(z);
  zs.push(zMax);

  const portalAbs = C.halfLength * C.cosY;
  const approachAbs = (C.halfLength + C.approachRun) * C.cosY;

  for (const z of zs) {
    let x;
    let width;
    if (z >= C.northWideZ && z <= C.southWideZ) {
      const cs = sampleWaibaiduCorridor(z);
      x = cs.cx;
      width = cs.width;
    } else if (z < C.northWideZ) {
      x = bankAt(z).west + C.northRoadOffset;
      width = C.northWideWidth;
    } else {
      x = bankAt(z).west + C.southRoadOffset;
      width = C.southWideWidth;
    }

    const dz = Math.abs(z - C.bridgeAt[1]);
    let y;
    if (dz <= portalAbs) {
      y = bridgeRoadTopY + 0.04;
    } else if (dz <= approachAbs) {
      const t = clamp01((dz - portalAbs) / (approachAbs - portalAbs));
      y = lerp(bridgeRoadTopY + 0.04, heightAt(x, z) + 0.18, t);
    } else {
      y = heightAt(x, z) + 0.18;
    }

    pts.push([x, z]);
    halfWs.push(width / 2);
    ys.push(y);
  }

  const cumLen = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cumLen.push(total);
  }

  return {
    id: 'zhongshan-waibaidu-corridor',
    pts,
    halfWs,
    ys,
    cumLen,
    totalLen: total,
    width: C.southWideWidth,
    isRing: false,
  };
}

function buildRoadTrack(road) {
  let pts = [];
  if (road.kind === 'bankOffset') {
    pts = bankPolyline(road.bank, road.zFrom, road.zTo, road.offset, 24);
  } else if (road.kind === 'polyline') {
    pts = road.points;
  } else if (road.kind === 'ring') {
    const [cx, cz] = road.center;
    const segs = 72;
    for (let i = 0; i <= segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * road.radius, cz + Math.sin(a) * road.radius]);
    }
  }
  if (pts.length < 2) return null;

  const cumLen = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cumLen.push(total);
  }
  return { id: road.id, pts, cumLen, totalLen: total, width: road.width, isRing: road.kind === 'ring' };
}

function sampleTrack(track, dist, laneFrac, dir) {
  const s = ((dist % track.totalLen) + track.totalLen) % track.totalLen;
  const cum = track.cumLen;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const segLen = Math.max(1e-4, cum[hi] - cum[lo]);
  const t = (s - cum[lo]) / segLen;
  const [x0, z0] = track.pts[lo];
  const [x1, z1] = track.pts[hi];

  let dx = (x1 - x0) / segLen;
  let dz = (z1 - z0) / segLen;
  if (dir < 0) {
    dx = -dx;
    dz = -dz;
  }
  // 右手车道法线（靠右行驶）：在 +X 东、+Z 南、+Y 上坐标系中，右侧法线为 (-dz, dx)
  const rightX = -dz;
  const rightZ = dx;

  const localHalfW = track.halfWs ? lerp(track.halfWs[lo], track.halfWs[hi], t) : track.width / 2;
  const maxSafe = Math.max(1.3, localHalfW - 1.45);
  // 对变宽桥走廊（4 车道桥面 / 渐宽段）：内/外车道严格居中于标线中央（桥上 ±1.33 m / ±3.45 m，不压虚线）
  const targetOffset = track.halfWs
    ? localHalfW * (laneFrac < 0.55 ? 0.265 : 0.69)
    : localHalfW * 0.68 * laneFrac;
  const offset = Math.min(maxSafe, Math.max(1.25, targetOffset));

  const x = x0 + (x1 - x0) * t + rightX * offset;
  const z = z0 + (z1 - z0) * t + rightZ * offset;
  const y = track.ys ? lerp(track.ys[lo], track.ys[hi], t) : heightAt(x, z) + 0.18;
  const yaw = Math.atan2(dx, dz);
  return { x, y, z, yaw };
}

function buildRoadTraffic() {
  const group = new THREE.Group();
  group.name = 'RoadTraffic';

  const rng = mulberry32(202688);
  const trackIds = new Set([
    'nanjing-east',
    'binjiang-ave',
    'century-ave',
    'lujiazui-ring',
    'expo-ave',
    'pudong-expo-riverside-road',
    // 浦东中段新路网：一条纵向主干道 + 一条横向联络路的夜间车流光带
    'pudong-south-ave-1',
    'pudong-cross-3000',
  ]);

  const tracks = [buildZhongshanWaibaiduTrack()];
  for (const road of ROADS.list) {
    if (!trackIds.has(road.id)) continue;
    const tr = buildRoadTrack(road);
    if (tr && tr.totalLen > 120) tracks.push(tr);
  }

  const cars = [];
  const carColors = [0xd8dde0, 0x3b4248, 0xedf0f2, 0x566470, 0x2a2f36, 0x8f9aa3, 0xa8443e];

  for (const track of tracks) {
    // 按道路长度配比车流密度（陆家嘴环路、世纪大道、中山东一路-外白渡桥走廊更密集）
    const density =
      track.id === 'lujiazui-ring' || track.id === 'century-ave' || track.id === 'zhongshan-waibaidu-corridor'
        ? 1 / 52
        : 1 / 95;
    const count = Math.max(8, Math.round(track.totalLen * density));

    for (let i = 0; i < count; i += 1) {
      const dir = i % 2 === 0 ? 1 : -1;
      const laneFrac = i % 4 < 2 ? 0.38 : 0.76;
      cars.push({
        track,
        dir,
        dist: rng() * track.totalLen,
        speed: 14 + rng() * 11, // ~50~90 km/h 视觉流畅节奏
        laneFrac,
        colorHex: carColors[Math.floor(rng() * carColors.length)],
        scaleL: 0.9 + rng() * 0.35,
      });
    }
  }

  const carCount = cars.length;

  // 低模轿车几何（长 4.6 m 沿 +Z，宽 1.95 m 沿 X，高 1.5 m）
  const bodyLower = new THREE.BoxGeometry(1.95, 0.72, 4.6);
  bodyLower.translate(0, 0.56, 0);
  const bodyTop = new THREE.BoxGeometry(1.68, 0.58, 2.35);
  bodyTop.translate(0, 1.18, -0.2);
  const carGeo = mergeGeometries([bodyLower.toNonIndexed(), bodyTop.toNonIndexed()], false);
  bodyLower.dispose();
  bodyTop.dispose();

  // 双前灯流光几何（暖白，精准贴合车头保险杠）
  const hlLeft = new THREE.BoxGeometry(0.48, 0.3, 0.95);
  hlLeft.translate(-0.68, 0.62, 2.55);
  const hlRight = new THREE.BoxGeometry(0.48, 0.3, 0.95);
  hlRight.translate(0.68, 0.62, 2.55);
  const headlightGeo = mergeGeometries([hlLeft.toNonIndexed(), hlRight.toNonIndexed()], false);
  hlLeft.dispose();
  hlRight.dispose();

  // 双尾灯流光几何（霓虹红，精准贴合车尾）
  const tlLeft = new THREE.BoxGeometry(0.48, 0.28, 1.05);
  tlLeft.translate(-0.68, 0.65, -2.58);
  const tlRight = new THREE.BoxGeometry(0.48, 0.28, 1.05);
  tlRight.translate(0.68, 0.65, -2.58);
  const taillightGeo = mergeGeometries([tlLeft.toNonIndexed(), tlRight.toNonIndexed()], false);
  tlLeft.dispose();
  tlRight.dispose();

  const carMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.42,
    metalness: 0.45,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffe4a8,
    emissiveIntensity: 0.15,
    roughness: 0.2,
    metalness: 0.1,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xb82020,
    emissive: 0xff2b2b,
    emissiveIntensity: 0.15,
    roughness: 0.25,
    metalness: 0.1,
  });

  const bodyMesh = new THREE.InstancedMesh(carGeo, carMat, carCount);
  const headMesh = new THREE.InstancedMesh(headlightGeo, headlightMat, carCount);
  const tailMesh = new THREE.InstancedMesh(taillightGeo, taillightMat, carCount);

  bodyMesh.name = 'TrafficCarBodies';
  headMesh.name = 'TrafficHeadlights';
  tailMesh.name = 'TrafficTaillights';

  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  headMesh.castShadow = false;
  tailMesh.castShadow = false;

  const col = new THREE.Color();
  cars.forEach((c, i) => {
    col.setHex(c.colorHex);
    bodyMesh.setColorAt(i, col);
  });
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;

  group.add(bodyMesh, headMesh, tailMesh);

  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function update(delta) {
    for (let i = 0; i < carCount; i += 1) {
      const c = cars[i];
      c.dist += c.dir * c.speed * delta;
      const sample = sampleTrack(c.track, c.dist, c.laneFrac, c.dir);

      pos.set(sample.x, sample.y, sample.z);
      quat.setFromAxisAngle(up, sample.yaw);
      scale.set(1, 1, c.scaleL);
      matrix.compose(pos, quat, scale);
      bodyMesh.setMatrixAt(i, matrix);
      headMesh.setMatrixAt(i, matrix);
      tailMesh.setMatrixAt(i, matrix);
    }

    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    tailMesh.instanceMatrix.needsUpdate = true;
  }

  function setNightFactor(factor) {
    headlightMat.emissiveIntensity = THREE.MathUtils.lerp(0.15, 3.2, factor);
    taillightMat.emissiveIntensity = THREE.MathUtils.lerp(0.15, 3.5, factor);
  }

  update(0);

  return {
    group,
    count: carCount,
    drawCalls: 3,
    update,
    setNightFactor,
    dispose() {
      carGeo.dispose();
      headlightGeo.dispose();
      taillightGeo.dispose();
      carMat.dispose();
      headlightMat.dispose();
      taillightMat.dispose();
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 4. 对外主入口                                                               */
/* -------------------------------------------------------------------------- */

export function createAmbientTraffic() {
  const group = new THREE.Group();
  group.name = 'AmbientTraffic';

  const boats = buildRiverBoats();
  const traffic = buildRoadTraffic();
  group.add(boats.group, traffic.group);

  function update(delta) {
    boats.update(delta);
    traffic.update(delta);
  }

  function setNightFactor(factor) {
    boats.setNightFactor(factor);
    traffic.setNightFactor(factor);
  }

  function dispose() {
    boats.dispose();
    traffic.dispose();
  }

  return {
    group,
    stats: {
      boats: boats.count,
      cars: traffic.count,
      drawCalls: boats.drawCalls + traffic.drawCalls,
    },
    update,
    setNightFactor,
    dispose,
  };
}
