/**
 * 上海精细化建筑单体库 · 外白渡桥 · 场景入口
 * 数字全部来自 config/shanghai-layout.js（id = waibaidu）。
 * 桥梁局部原点 = 车行道铺装顶面中心，独立预览时按默认 groundAt 落墩。
 */

import { createWaibaiduBridge } from '../models/waibaidu-bridge.js';
import { mountPavilion } from './pavilion-viewer.js';

mountPavilion({ id: 'waibaidu', create: createWaibaiduBridge });
