/**
 * 上海精细化建筑单体库 · 金茂大厦 · 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = jin-mao）。
 */

import { createJinMaoTower } from '../models/jin-mao-tower.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'jin-mao', create: createJinMaoTower });
