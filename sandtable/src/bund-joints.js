/**
 * 接口找平 —— 三处地标与周边铺装的「接缝」
 * ===========================================================================
 * 这一层只做一件事：把「地标最低一级台阶 / 塔座垫层」和「它脚下的铺装顶面」
 * 之间那道缝，用一段**有实体支撑、两端贴实**的过渡铺装跨接过去。
 *
 * 三个接口：
 *   1. 海关大楼东侧临街主入口（正门朝世界 +X，正对中山东一路）
 *      最低一级台阶落在垫层顶面 1.30，而垫层外沿地面只有 ~0.96 —— 0.34 m 的悬空。
 *   2. 东方明珠塔座入口（朝世界 −X，面向黄浦江一侧）
 *      垫层顶面 3.40，垫层西侧地面只有 ~2.27 —— 1.13 m 的落差。
 *   3. 外白渡桥南北桥台
 *      桥面人行道顶面 1.16，两岸铺装 0.37 —— 0.79 m，靠引道坡消化。
 *
 * 所有标高都不是写死的：上口取模型实际几何，下口取 `heightAt()` 加该处铺装的
 * 面层抬升量（道路 +0.07、步道 +0.06）。地形一改，接口跟着改。
 *
 * 每个过渡段的顶面还统一再抬 `TOP_GAP`（2 cm）—— 让它和它压住的那层铺装
 * **永不共面**，从根上避免 z-fighting 闪烁。
 */

import * as THREE from 'three';
import { heightAt, bankAt } from './bund-field.js';
import { ROADS } from '../config/bund-layout.js';
import { CUSTOMS_SPEC } from '../models/customs-house.js';
import { TOWER_SPEC } from '../models/oriental-pearl-tower.js';

/** 道路面层抬升量，与 bund-terrain.js 的 0.07 一致 */
const ROAD_SURFACE_LIFT = 0.07;
/** 滨江步道面层抬升量，与 bund-terrain.js 的 0.06 一致 */
const PATH_SURFACE_LIFT = 0.06;
/** 过渡段顶面相对被压铺装的额外抬升，杜绝共面 */
const TOP_GAP = 0.02;

const r3 = (v) => Math.round(v * 1000) / 1000;

/* -------------------------------------------------------------------------- */
/* 几何：一段带坡的实心铺装                                                    */
/* -------------------------------------------------------------------------- */

/**
 * 沿 +X 方向铺开的实心过渡段：
 *   x = 0      顶面 y = yTopStart
 *   x = length 顶面 y = yTopEnd
 *   Z 向宽 width，底面一律落到 yBase（= 地形，保证有实体支撑、不悬空）
 */
function apronGeometry(width, yTopStart, yTopEnd, length, yBase) {
  const hw = width / 2;
  const v = [
    // 顶面 4 点
    [0, yTopStart, -hw],
    [0, yTopStart, hw],
    [length, yTopEnd, hw],
    [length, yTopEnd, -hw],
    // 底面 4 点（落在 yBase）
    [0, yBase, -hw],
    [0, yBase, hw],
    [length, yBase, hw],
    [length, yBase, -hw],
  ];

  const faces = [
    [0, 1, 2, 3], // 顶
    [4, 7, 6, 5], // 底
    [0, 3, 7, 4], // 起点端面
    [1, 5, 6, 2], // 终点端面
    [0, 4, 5, 1], // −Z 侧
    [3, 2, 6, 7], // +Z 侧
  ];

  const positions = [];
  for (const [a, b, c, d] of faces) {
    positions.push(...v[a], ...v[b], ...v[c]);
    positions.push(...v[a], ...v[c], ...v[d]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * 沿地形铺一条薄铺装带（前庭 / 连接道）。
 * 顶面 = heightAt + lift，逐段采样，所以它永远是「贴地的铺装层」，
 * 不会像一块平板那样在坡上翘起或悬空。
 */
function pavedRibbon(x0, x1, zc, width, lift, segments = 26) {
  const hw = width / 2;
  const pts = [];
  for (let i = 0; i <= segments; i += 1) {
    const x = x0 + ((x1 - x0) * i) / segments;
    pts.push({ x, y: heightAt(x, zc) + lift });
  }

  const positions = [];
  for (let i = 0; i < segments; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    const z0 = zc - hw;
    const z1 = zc + hw;
    // 两个三角形，法线朝上
    positions.push(a.x, a.y, z0, a.x, a.y, z1, b.x, b.y, z1);
    positions.push(a.x, a.y, z0, b.x, b.y, z1, b.x, b.y, z0);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

/* -------------------------------------------------------------------------- */
/* 三个接口                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * 接口 1：海关大楼东侧主入口台阶 ↔ 中山东一路一侧的台地地面。
 *
 * 台阶是「五级、级高 0.32、级宽 0.64、净宽 17」，整体压在局部 +Z 一侧，
 * 最低一级底面落在模型局部 y = 0（= 垫层顶面 padTop），外沿伸到
 * depth/2 + run×count = 18 + 3.2 = 21.2 m。垫层只比 footprint 宽 1.6 m，
 * 也就是只到 19.6 m —— 剩下 1.6 m 的台阶是**悬空的**。
 */
function customsApron(customs) {
  const padTop = customs.pad.top;
  const yaw = customs.yaw; // 90°
  const [cx, cz] = customs.at;

  const frontZLocal = CUSTOMS_SPEC.depth / 2;
  const stepRun = CUSTOMS_SPEC.steps.run * CUSTOMS_SPEC.steps.count;
  const stepOuterLocal = frontZLocal + stepRun; // 21.2
  const padHalfLocal = (customs.footprint.d + 1.6 * 2) / 2; // 19.6（沿 +Z 方向是 d）

  // 台阶外沿、垫层外沿在世界 +X 上的落点（yaw=90 时局部 +Z → 世界 +X）
  const xStepOuter = cx + stepOuterLocal;
  const xPadOuter = cx + padHalfLocal;

  // 下口：取过渡段末端的地面，加台地面层（这里不是道路也不是步道，取 +0.02 的铺装面）
  const run = 4.0;
  const xEnd = xStepOuter + run;
  const groundEnd = heightAt(xEnd, cz);
  const yTopEnd = groundEnd + TOP_GAP;
  const yBase = Math.min(groundEnd, heightAt(cx + padHalfLocal, cz)) - 0.6;

  // 起点从垫层外沿开始，把台阶悬空的那 1.6 m 也一起托住
  const length = xEnd - xPadOuter;
  const geo = apronGeometry(
    CUSTOMS_SPEC.steps.width + 2, // 19 m，两侧各留 1 m
    padTop,
    yTopEnd,
    length,
    yBase,
  );

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: 0x8b8578, roughness: 0.96, metalness: 0, flatShading: true, side: THREE.DoubleSide }),
  );
  mesh.name = 'Joint:customs-entrance-apron';
  mesh.position.x = xPadOuter;

  // 从过渡段末端一直铺到中山东一路西缘的前庭铺装，贴着地形走
  const road = ROADS.list.find((r) => r.id === 'zhongshan-east-south' || r.id === 'zhongshan-east-1');
  const roadWestEdge = bankAt(cz).west + road.offset - road.width / 2;
  const forecourtGeo = pavedRibbon(xEnd, roadWestEdge, cz, CUSTOMS_SPEC.steps.width + 2, TOP_GAP);
  const forecourt = new THREE.Mesh(
    forecourtGeo,
    new THREE.MeshStandardMaterial({ color: 0x8b8578, roughness: 0.96, metalness: 0, side: THREE.DoubleSide }),
  );
  forecourt.name = 'Joint:customs-forecourt';
  forecourt.receiveShadow = false;

  const group = new THREE.Group();
  group.name = 'Joint:customs-entrance';
  group.add(mesh, forecourt);

  return {
    group,
    record: {
      id: 'customs-entrance',
      name: '海关大楼临街主入口 ↔ 中山东一路路面',
      where: '东侧（+X）正门，正对中山东一路',
      upperY: r3(padTop),
      lowerY: r3(yTopEnd),
      gap: r3(padTop - yTopEnd),
      length: r3(length),
      slope: r3((padTop - yTopEnd) / length),
      width: CUSTOMS_SPEC.steps.width + 2,
      material: '#8b8578（与基座粗面花岗石同色）',
      note: `台阶外沿 x=${r3(xStepOuter)}，垫层外沿 x=${r3(xPadOuter)}，台阶悬空段 ${r3(xStepOuter - xPadOuter)} m 由过渡段托住；前庭铺装再向东接至中山东一路西缘 x=${r3(roadWestEdge)}（水平 ${r3(roadWestEdge - xEnd)} m，贴地铺设）`,
    },
  };
}

/**
 * 接口 2：东方明珠塔座入口 ↔ 陆家嘴一侧的滨江地面。
 *
 * 模型入口朝局部 +Z，yaw = −90° 后朝世界 −X（面向黄浦江）。
 * 塔座台阶半径 40，垫层半宽 41.6 —— 台阶整个坐在垫层上，
 * 落差出现在**垫层外沿**：垫层顶面 3.40，外侧地面 ~2.27。
 */
function pearlApron(pearl) {
  const padTop = pearl.pad.top;
  const [cx, cz] = pearl.at;
  const padHalfX = pearl.pad.size.d / 2; // yaw=−90°，局部 d 落到世界 X

  const xPadWest = cx - padHalfX;
  const run = 6.0;
  const xEnd = xPadWest - run;
  const groundEnd = heightAt(xEnd, cz);
  const yTopEnd = groundEnd + PATH_SURFACE_LIFT + TOP_GAP;
  const yBase = groundEnd - 0.8;

  const width = 26;
  const geo = apronGeometry(width, padTop, yTopEnd, run, yBase);

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: 0xc4bcae, roughness: 0.95, metalness: 0, flatShading: true, side: THREE.DoubleSide }),
  );
  mesh.name = 'Joint:pearl-entrance-apron';

  const group = new THREE.Group();
  group.name = 'Joint:pearl-entrance';
  // apronGeometry 沿 +X 展开，这里要朝 −X，绕 Y 转 180°
  group.position.set(xPadWest, 0, cz);
  group.rotation.y = Math.PI;
  group.add(mesh);

  return {
    group,
    record: {
      id: 'pearl-entrance',
      name: '东方明珠塔座入口 ↔ 陆家嘴滨江地面',
      where: '西侧（−X）塔座入口，面向黄浦江',
      upperY: r3(padTop),
      lowerY: r3(yTopEnd),
      gap: r3(padTop - yTopEnd),
      length: r3(run),
      slope: r3((padTop - yTopEnd) / run),
      width,
      material: '#c4bcae（与塔座垫层同色）',
      note: `垫层西沿 x=${r3(xPadWest)}；塔座台阶半径 ${TOWER_SPEC.plaza.steps[0].radius} m，完全落在垫层内`,
    },
  };
}

/**
 * 接口 3：外白渡桥南北桥头 ↔ 两岸铺装。
 *
 * 桥面车行道顶面比两岸铺装高 0.65 m，模型自带的引道坡已经把**车行道**压到地面；
 * 但两侧木栈道人行道还比地面高 0.79 m，端头是一道硬坎。
 * 这里在每条人行道的延长线上各铺一段石质过渡坡，把人行道接到地面。
 */
function bridgeApron(bridge, dir) {
  const pad = bridge.userData.placement;
  const bx = pad.at[0];
  const bz = pad.at[2];
  const yaw = pad.yaw || 0;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const halfL = bridge.userData.halfLength;
  const walkwayTop = pad.walkwayTopWorld;

  // 紧凑石质人行道过渡坡（北端进一步收齐至 4.6 m 内，避免切入下桥直段沥青与驳岸边角；南端保持 6.0 m 不变）
  const run = dir < 0 ? Math.min(4.6, bridge.userData.approachRun ?? 8) : Math.min(6.0, bridge.userData.approachRun ?? 8);
  const localZStart = dir * halfL;
  const localZEnd = dir * (halfL + run);
  const xStart = bx + localZStart * sinY;
  const zStart = bz + localZStart * cosY;
  const xEnd = bx + localZEnd * sinY;
  const zEnd = bz + localZEnd * cosY;

  const groundEnd = heightAt(xEnd, zEnd) + PATH_SURFACE_LIFT;
  const yTopEnd = groundEnd + TOP_GAP;

  const group = new THREE.Group();
  group.name = `Joint:bridge-${dir > 0 ? 'south' : 'north'}-aprons`;

  const laneX = 7.0; // 与模型里木栈道中心 (halfW − 2.2) 一致
  const width = dir < 0 ? 3.4 : 3.6;

  for (const side of [-1, 1]) {
    const geo = apronGeometry(width, walkwayTop, yTopEnd, run, yTopEnd - 0.55);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.92, metalness: 0, flatShading: true, side: THREE.DoubleSide }),
    );
    mesh.name = 'Joint:bridge-walkway-ramp';
    mesh.position.set(side * laneX, 0, 0);
    mesh.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(mesh);
  }

  group.position.set(xStart, 0, zStart);
  group.rotation.y = yaw;

  return {
    group,
    record: {
      id: `bridge-${dir > 0 ? 'south' : 'north'}-walkway`,
      name: `外白渡桥${dir > 0 ? '南' : '北'}桥头人行道 ↔ 岸上铺装`,
      where: `x = ${r3(xStart)}, z = ${r3(zStart)}`,
      upperY: r3(walkwayTop),
      lowerY: r3(yTopEnd),
      gap: r3(walkwayTop - yTopEnd),
      length: r3(run),
      slope: r3((walkwayTop - yTopEnd) / run),
      width,
      material: '#a8a294（与桥台石材同色）',
      note: `桥台落地 ${r3(dir > 0 ? pad.southAbutmentGround : pad.northAbutmentGround)}，桥面 ${r3(pad.roadTopWorld)}`,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 出口                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * @param {object} plan    buildPlan() 的结果
 * @param {object} bridges buildBridges() 的结果
 */
export function buildJoints(plan, bridges) {
  const root = new THREE.Group();
  root.name = 'Joints';
  const records = [];

  const customs = plan.real.find((b) => b.id === 'customs-house');
  const pearl = plan.real.find((b) => b.id === 'oriental-pearl');

  if (customs) {
    const { group, record } = customsApron(customs);
    root.add(group);
    records.push(record);
  }
  if (pearl) {
    const { group, record } = pearlApron(pearl);
    root.add(group);
    records.push(record);
  }

  const bridge = bridges.group.children.find((c) => c.userData.id === 'waibaidu');
  if (bridge) {
    for (const dir of [1, -1]) {
      const { group, record } = bridgeApron(bridge, dir);
      root.add(group);
      records.push(record);
    }
  }

  return { group: root, stats: { count: records.length, records } };
}
