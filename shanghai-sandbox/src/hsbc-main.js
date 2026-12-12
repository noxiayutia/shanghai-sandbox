/**
 * 上海精细化建筑单体库 · 汇丰银行大楼 · 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = hsbc）。
 */

import { createHsbcBuilding } from '../models/hsbc-building.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'hsbc', create: createHsbcBuilding });
