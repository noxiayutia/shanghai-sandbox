/**
 * 上海精细化建筑单体库 · 上海大厦（原百老汇大厦）· 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = broadway）。
 */

import { createBroadwayMansions } from '../models/broadway-mansions.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'broadway', create: createBroadwayMansions });
