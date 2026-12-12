/**
 * 模型按材质合批工具（严格保持视觉与夜景材质识别完全一致）
 * ===========================================================================
 * 将一个包含大量零散 Mesh 的模型 Group 按 (material, hasUv, semanticTag) 合并为
 * 少量静态 BufferGeometry Mesh，大幅降低 Draw Call（单栋从数百~上千降至 ≤ 25 mesh）。
 *
 * 注意事项：
 *  1. 自动保留原始 material 对象引用，保证 lightingPresets.js 按材质颜色/属性识别完全不变；
 *  2. 对每个子 Mesh 烘焙相对根节点的变换矩阵，若行列式为负则自动翻转三角形绕序；
 *  3. 仅保留所有几何体一致拥有的核心属性（position / normal / uv），避免 mergeGeometries 因属性不齐报错；
 *  4. 自动跳过 InstancedMesh、Line/LineSegments、Sprite 等非普通静态 Mesh 节点（原样保留）。
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 归一化单个几何体：烘焙矩阵、转为非索引、补全法线、按需裁剪或保留 UV。
 */
function bakeGeometry(rawGeo, matrix, keepUv) {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  geo.applyMatrix4(matrix);

  // 若变换包含镜像缩放（det < 0），翻转三角形绕序避免背面翻转
  if (matrix.determinant() < 0) {
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1);
      const y1 = pos.getY(i + 1);
      const z1 = pos.getZ(i + 1);
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
      pos.setXYZ(i + 2, x1, y1, z1);
    }
    const uv = geo.getAttribute('uv');
    if (uv) {
      for (let i = 0; i < uv.count; i += 3) {
        const u1 = uv.getX(i + 1);
        const v1 = uv.getY(i + 1);
        uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2));
        uv.setXY(i + 2, u1, v1);
      }
    }
  }

  // 清除非标准附加属性，统一保留 position / normal / (可选 uv)
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName === 'position' || attrName === 'normal') continue;
    if (attrName === 'uv' && keepUv) continue;
    geo.deleteAttribute(attrName);
  }

  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  geo.clearGroups();
  return geo;
}

/**
 * 将源 Group 内全部普通 Mesh 按材质合批，返回一个新的轻量 THREE.Group。
 *
 * @param {THREE.Group} sourceRoot 原始未合批模型 Group
 * @param {object} [options]
 * @param {function(THREE.Mesh, THREE.Material): string} [options.getBucketTag]
 *        可选语义标签函数：同材质若返回不同标签（如 'Roof' / 'Steps' / 'ClockFace'），将分桶保留独立名称
 * @param {function(THREE.Mesh): boolean} [options.shouldKeepSeparate]
 *        返回 true 的 Mesh 不参与合批，烘焙世界矩阵后单独挂到结果根节点
 */
export function mergeGroupByMaterial(
  sourceRoot,
  { getBucketTag = null, shouldKeepSeparate = null } = {},
) {
  sourceRoot.updateMatrixWorld(true);
  const invRoot = sourceRoot.matrixWorld.clone().invert();
  const relMatrix = new THREE.Matrix4();

  const mergedRoot = new THREE.Group();
  mergedRoot.name = sourceRoot.name;
  mergedRoot.userData = { ...sourceRoot.userData };

  // key: `${matId}|${hasUv ? 1 : 0}|${tag}` -> { material, tag, hasUv, geoms }
  const matIds = new Map();
  let nextMatId = 1;
  const getMatId = (mat) => {
    let id = matIds.get(mat);
    if (!id) {
      id = nextMatId;
      nextMatId += 1;
      matIds.set(mat, id);
    }
    return id;
  };

  const buckets = new Map();
  const keepNodes = [];
  const geometriesToDispose = new Set();

  sourceRoot.traverse((obj) => {
    if (obj === sourceRoot) return;

    // 保留非普通 Mesh（如 InstancedMesh、LineSegments、Sprite）
    if (obj.isInstancedMesh || obj.isLine || obj.isLineSegments || obj.isSprite) {
      relMatrix.multiplyMatrices(invRoot, obj.matrixWorld);
      const clone = obj.clone();
      clone.position.set(0, 0, 0);
      clone.rotation.set(0, 0, 0);
      clone.scale.set(1, 1, 1);
      clone.applyMatrix4(relMatrix);
      keepNodes.push(clone);
      return;
    }

    if (!obj.isMesh || !obj.geometry || !obj.material) return;
    if (Array.isArray(obj.material)) {
      // 多材质槽网格直接原样保留（通常为带多面贴图的独立部件）
      relMatrix.multiplyMatrices(invRoot, obj.matrixWorld);
      const clone = obj.clone();
      clone.position.set(0, 0, 0);
      clone.rotation.set(0, 0, 0);
      clone.scale.set(1, 1, 1);
      clone.applyMatrix4(relMatrix);
      keepNodes.push(clone);
      return;
    }

    if (shouldKeepSeparate && shouldKeepSeparate(obj)) {
      relMatrix.multiplyMatrices(invRoot, obj.matrixWorld);
      const baked = bakeGeometry(obj.geometry, relMatrix, Boolean(obj.geometry.getAttribute('uv')));
      const m = new THREE.Mesh(baked, obj.material);
      m.name = obj.name || 'SeparatePart';
      m.castShadow = obj.castShadow;
      m.receiveShadow = obj.receiveShadow;
      keepNodes.push(m);
      geometriesToDispose.add(obj.geometry);
      return;
    }

    const mat = obj.material;
    const hasUv = Boolean(obj.geometry.getAttribute('uv'));
    const tag = getBucketTag ? getBucketTag(obj, mat) || '' : '';
    const key = `${getMatId(mat)}|${hasUv ? 1 : 0}|${tag}`;

    relMatrix.multiplyMatrices(invRoot, obj.matrixWorld);
    const baked = bakeGeometry(obj.geometry, relMatrix, hasUv);
    geometriesToDispose.add(obj.geometry);

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: mat, tag, hasUv, geoms: [] };
      buckets.set(key, bucket);
    }
    bucket.geoms.push(baked);
  });

  let idx = 0;
  for (const bucket of buckets.values()) {
    if (!bucket.geoms.length) continue;
    const mergedGeo =
      bucket.geoms.length === 1 ? bucket.geoms[0] : mergeGeometries(bucket.geoms, false);
    if (bucket.geoms.length > 1) {
      for (const g of bucket.geoms) g.dispose();
    }
    if (!mergedGeo) continue;
    mergedGeo.computeBoundingSphere();

    const mesh = new THREE.Mesh(mergedGeo, bucket.material);
    mesh.name = bucket.tag ? `Batch:${bucket.tag}` : `Batch:${idx}`;
    mergedRoot.add(mesh);
    idx += 1;
  }

  for (const node of keepNodes) {
    mergedRoot.add(node);
  }

  for (const g of geometriesToDispose) {
    g.dispose();
  }

  return mergedRoot;
}
