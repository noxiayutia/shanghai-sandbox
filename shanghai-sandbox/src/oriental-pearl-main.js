/**
 * 上海精细化建筑单体库 · 东方明珠广播电视塔 · 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = oriental-pearl）。
 */

import { createOrientalPearlTower } from '../models/oriental-pearl-tower.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'oriental-pearl', create: createOrientalPearlTower });
