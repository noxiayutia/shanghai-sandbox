/**
 * 上海精细化建筑单体库 · 梅赛德斯-奔驰文化中心 · 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = arena）。
 */

import { createMercedesBenzArena } from '../models/mercedes-benz-arena.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'arena', create: createMercedesBenzArena });
