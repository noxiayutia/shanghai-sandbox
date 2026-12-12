/**
 * 上海精细化建筑单体库 · 上海中心大厦 · 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = shanghai-tower）。
 */

import { createShanghaiTower } from '../models/shanghai-tower.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'shanghai-tower', create: createShanghaiTower });
