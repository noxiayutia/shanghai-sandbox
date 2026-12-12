/**
 * 树木 —— 实例化渲染
 * ===========================================================================
 * 700 多棵树如果每棵一个 mesh，draw call 会直接压垮帧率。
 * 这里按「树种 × 构件」分组合并：每个树种只有 1 个树干 InstancedMesh +
 * 1 个树冠 InstancedMesh（阔叶树多一个副冠团）。
 *
 * 树的位置由 src/waibaidu-plan.js 排好（纯数学），这里只负责摆和上色。
 */

import * as THREE from 'three';
import { GREENERY } from '../config/waibaidu-layout.js';

function trunkGeometry() {
  const geo = new THREE.CylinderGeometry(0.12, 0.2, 1, 6, 1);
  geo.translate(0, 0.5, 0);
  return geo;
}

function canopyGeometry(form) {
  if (form === 'conifer') {
    const geo = new THREE.ConeGeometry(1, 1, 7, 1);
    geo.translate(0, 0.5, 0);
    return geo;
  }
  if (form === 'willow') {
    const geo = new THREE.SphereGeometry(1, 8, 6);
    geo.scale(1, 0.72, 1);
    return geo;
  }
  return new THREE.IcosahedronGeometry(1, 1);
}

/** 用坐标做一次确定性的微扰，让同种树不至于像复制粘贴 */
function jitterOf(x, z) {
  const v = Math.sin(x * 0.731 + z * 1.317) * 43758.5453;
  return v - Math.floor(v);
}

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
    const canopyMat = new THREE.MeshStandardMaterial({
      color: spec.canopy,
      roughness: 0.9,
      metalness: 0,
      flatShading: true,
    });

    const isConifer = spec.form === 'conifer';
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    const canopyMesh = new THREE.InstancedMesh(canopyGeometry(spec.form), canopyMat, list.length);
    trunkMesh.name = `Trunk:${spec.id}`;
    canopyMesh.name = `Canopy:${spec.id}`;

    // 阔叶树加一个副冠团，破掉「棒棒糖」造型
    const addBlob = spec.form === 'broadleaf';
    const blobMesh = addBlob
      ? new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), canopyMat, list.length)
      : null;
    if (blobMesh) blobMesh.name = `CanopyB:${spec.id}`;

    const trunkH = (h) => (isConifer ? h * 0.28 : h * 0.42);

    list.forEach((tree, i) => {
      const j = jitterOf(tree.x, tree.z);
      const trunkHeight = trunkH(tree.height);
      const cos = Math.cos((tree.yaw * Math.PI) / 180);
      const sin = Math.sin((tree.yaw * Math.PI) / 180);

      // 树干（几何体底径 0.2 m，缩放 1.15 倍后约 φ0.46 m，对 10~20 m 的树合适）
      position.set(tree.x, tree.y, tree.z);
      quaternion.setFromAxisAngle(up, (tree.yaw * Math.PI) / 180);
      thumbScale(scale, 1.15, trunkHeight, 1.15);
      matrix.compose(position, quaternion, scale);
      trunkMesh.setMatrixAt(i, matrix);

      // 树冠
      const crownCenterY = isConifer
        ? tree.y + tree.height - (tree.height - trunkHeight * 0.8)
        : tree.y + trunkHeight + tree.crown * 0.55;
      position.set(tree.x, crownCenterY, tree.z);
      if (isConifer) {
        thumbScale(scale, tree.crown, tree.height - trunkHeight * 0.8, tree.crown);
      } else {
        thumbScale(scale, tree.crown, tree.crown * (0.82 + j * 0.22), tree.crown);
      }
      matrix.compose(position, quaternion, scale);
      canopyMesh.setMatrixAt(i, matrix);
      color.setHex(spec.canopy).multiplyScalar(0.88 + j * 0.24);
      canopyMesh.setColorAt(i, color);

      if (blobMesh) {
        position.set(
          tree.x + cos * tree.crown * 0.52,
          tree.y + trunkHeight + tree.crown * 0.95,
          tree.z - sin * tree.crown * 0.52,
        );
        const bs = tree.crown * (0.44 + j * 0.2);
        thumbScale(scale, bs, bs * 0.86, bs);
        matrix.compose(position, quaternion, scale);
        blobMesh.setMatrixAt(i, matrix);
        color.setHex(spec.canopy).multiplyScalar(0.8 + j * 0.22);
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
