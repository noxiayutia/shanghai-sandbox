/**
 * 上海精细化建筑单体库 · 上海环球金融中心 · 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = swfc）。
 */

import { createSwfc } from '../models/swfc.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'swfc', create: createSwfc });
