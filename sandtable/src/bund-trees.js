/**
 * 树木 —— 实例化渲染
 * ===========================================================================
 * 700 多棵树如果每棵一个 mesh，draw call 会直接压垮帧率。
 * 这里按「树种 × 构件」分组合并：每个树种只有 1 个树干 InstancedMesh +
 * 1 个树冠 InstancedMesh（阔叶树多一个副冠团），总 draw call 控制在 11 个。
 *
 * 树的位置由 src/bund-plan.js 排好（纯数学），这里只负责摆和上色。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GREENERY } from '../config/bund-layout.js';
import { WARM_PALETTE } from './daylightTheme.js';

/** 把几何体的原点挪到底部，这样实例矩阵的 scale.y 就是「树高」 */
function bottomAnchored(geometry) {
  geometry.computeBoundingBox();
  const { min } = geometry.boundingBox;
  geometry.translate(0, -min.y, 0);
  return geometry;
}

function trunkGeometry() {
  const geo = new THREE.CylinderGeometry(0.11, 0.22, 1, 7, 1);
  geo.translate(0, 0.5, 0);
  return geo;
}

/**
 * 构建不规则蓬松多簇树冠（合并 3 个错位压扁的多面体叶团，告别单球“棒棒糖”）
 */
function canopyGeometry(form) {
  if (form === 'conifer') {
    // 2 层错叠针叶塔冠
    const lower = new THREE.ConeGeometry(1.05, 0.72, 7, 1);
    lower.translate(0, 0.36, 0);
    const upper = new THREE.ConeGeometry(0.72, 0.56, 7, 1);
    upper.rotateY(0.45);
    upper.translate(0.05, 0.74, -0.04);
    const merged = mergeGeometries([lower.toNonIndexed(), upper.toNonIndexed()], false);
    lower.dispose();
    upper.dispose();
    return merged;
  }

  if (form === 'willow') {
    const a = new THREE.IcosahedronGeometry(0.88, 1);
    a.scale(1.12, 0.66, 1.05);
    a.translate(0, 0.08, 0);
    const b = new THREE.IcosahedronGeometry(0.68, 1);
    b.scale(1.08, 0.62, 0.96);
    b.translate(0.46, -0.1, 0.28);
    const c = new THREE.IcosahedronGeometry(0.64, 1);
    c.scale(1.0, 0.64, 1.1);
    c.translate(-0.42, -0.14, -0.24);
    const merged = mergeGeometries([a.toNonIndexed(), b.toNonIndexed(), c.toNonIndexed()], false);
    a.dispose();
    b.dispose();
    c.dispose();
    return merged;
  }

  // 阔叶行道树（悬铃木/香樟/银杏/广玉兰）：3 团随机错位压扁叶簇构成蓬松自然树冠
  const main = new THREE.DodecahedronGeometry(0.86, 1);
  main.scale(1.08, 0.76, 1.02);
  main.translate(0, 0.12, 0);

  const lobeA = new THREE.DodecahedronGeometry(0.66, 0);
  lobeA.scale(1.14, 0.72, 0.96);
  lobeA.rotateY(0.7);
  lobeA.translate(0.48, -0.05, 0.24);

  const lobeB = new THREE.DodecahedronGeometry(0.62, 0);
  lobeB.scale(1.0, 0.74, 1.12);
  lobeB.rotateY(2.1);
  lobeB.translate(-0.44, 0.04, -0.32);

  const merged = mergeGeometries([main.toNonIndexed(), lobeA.toNonIndexed(), lobeB.toNonIndexed()], false);
  main.dispose();
  lobeA.dispose();
  lobeB.dispose();
  return merged;
}

/** 用坐标做多通道确定性伪随机，打破行道树机械整齐感 */
function hash2(x, z, seed = 0) {
  const v = Math.sin(x * (0.731 + seed * 0.13) + z * (1.317 + seed * 0.29) + seed * 19.19) * 43758.5453;
  return v - Math.floor(v);
}

/** 暖橄榄 / 日光绿（降饱和，避免在暖色调沙盘里显得翠绿突兀；色值见 WARM_PALETTE.trees） */
const NATURAL_GREENS = WARM_PALETTE.trees.natural;
const GINKGO_GREENS = WARM_PALETTE.trees.ginkgo;

export function buildTrees(plan) {
  const group = new THREE.Group();
  group.name = 'Trees';
  const stats = { instancedMeshes: 0, total: plan.trees.total };

  const bySpeciesBuckets = new Map();
  for (const tree of plan.trees.trees) {
    if (!bySpeciesBuckets.has(tree.species)) bySpeciesBuckets.set(tree.species, []);
    bySpeciesBuckets.get(tree.species).push(tree);
  }

  const trunkGeo = trunkGeometry();
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  for (const spec of GREENERY.species) {
    const list = bySpeciesBuckets.get(spec.id) || [];
    if (list.length === 0) continue;

    const trunkMat = new THREE.MeshStandardMaterial({
      color: spec.trunk,
      roughness: 0.95,
      metalness: 0,
      flatShading: true,
    });
    // 白底材质，通过 setColorAt 精准呈现 4 种深浅不一的自然绿
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0,
      flatShading: true,
    });
    const palette = spec.id === 'ginkgo' ? GINKGO_GREENS : NATURAL_GREENS;

    const isConifer = spec.form === 'conifer';
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    const canopyMesh = new THREE.InstancedMesh(canopyGeometry(spec.form), canopyMat, list.length);
    trunkMesh.name = `Trunk:${spec.id}`;
    canopyMesh.name = `Canopy:${spec.id}`;

    // 阔叶树叠加第 4 个随机偏置蓬松副冠团，进一步丰富光影明暗层次
    const addBlob = spec.form === 'broadleaf';
    let blobMesh = null;
    if (addBlob) {
      const subGeo = new THREE.DodecahedronGeometry(0.72, 0);
      subGeo.scale(1.15, 0.72, 0.95);
      blobMesh = new THREE.InstancedMesh(subGeo, canopyMat, list.length);
      blobMesh.name = `CanopyB:${spec.id}`;
    }

    const trunkH = (h) => (isConifer ? h * 0.28 : h * 0.42);

    list.forEach((tree, i) => {
      const rHeight = hash2(tree.x, tree.z, 1);
      const rYaw = hash2(tree.x, tree.z, 2);
      const rColor = hash2(tree.x, tree.z, 3);
      const rCrown = hash2(tree.x, tree.z, 4);

      // 0.75 ~ 1.30 倍随机高度缩放 + 全周随机 Y 轴旋转
      const heightScale = 0.75 + rHeight * 0.55;
      const crownScale = 0.84 + rCrown * 0.34;
      const randYaw = rYaw * Math.PI * 2;
      const effHeight = tree.height * heightScale;
      const effCrown = tree.crown * crownScale;
      const trunkHeight = trunkH(effHeight);
      const cos = Math.cos(randYaw);
      const sin = Math.sin(randYaw);

      // 4 种深浅不一的自然绿分配
      const greenHex = palette[Math.min(palette.length - 1, Math.floor(rColor * palette.length))];

      // 树干（轻微随机粗细变化 0.78~1.28）
      const trunkGirth = 0.78 + hash2(tree.x, tree.z, 5) * 0.5;
      position.set(tree.x, tree.y, tree.z);
      quaternion.setFromAxisAngle(up, randYaw);
      thumbScale(scale, 1.15 * trunkGirth, trunkHeight, 1.15 * trunkGirth);
      matrix.compose(position, quaternion, scale);
      trunkMesh.setMatrixAt(i, matrix);

      // 主多簇蓬松树冠
      const crownCenterY = isConifer
        ? tree.y + effHeight - (effHeight - trunkHeight * 0.8)
        : tree.y + trunkHeight + effCrown * 0.48;
      position.set(tree.x, crownCenterY, tree.z);
      if (isConifer) {
        thumbScale(scale, effCrown, effHeight - trunkHeight * 0.8, effCrown);
      } else {
        thumbScale(scale, effCrown * (0.94 + rCrown * 0.16), effCrown * (0.78 + rHeight * 0.24), effCrown * (0.94 + (1 - rCrown) * 0.16));
      }
      matrix.compose(position, quaternion, scale);
      canopyMesh.setMatrixAt(i, matrix);
      color.setHex(greenHex);
      canopyMesh.setColorAt(i, color);

      if (blobMesh) {
        const subAngle = randYaw + 1.85;
        const sc = Math.cos(subAngle);
        const ss = Math.sin(subAngle);
        position.set(
          tree.x + sc * effCrown * 0.44,
          tree.y + trunkHeight + effCrown * 0.78,
          tree.z - ss * effCrown * 0.44,
        );
        const bs = effCrown * (0.52 + rCrown * 0.22);
        thumbScale(scale, bs, bs * 0.78, bs * 0.92);
        matrix.compose(position, quaternion, scale);
        blobMesh.setMatrixAt(i, matrix);
        // 顶部向阳副冠略提亮，增加树冠立体感
        color.setHex(greenHex).multiplyScalar(1.06);
        blobMesh.setColorAt(i, color);
      }
    });

    for (const mesh of [trunkMesh, canopyMesh, blobMesh]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      group.add(mesh);
      stats.instancedMeshes += 1;
    }
  }

  return { group, stats };
}

function thumbScale(target, x, y, z) {
  target.set(Math.max(0.01, x), Math.max(0.01, y), Math.max(0.01, z));
}
